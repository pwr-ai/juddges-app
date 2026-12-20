"""Redis-backed result caches for the curated document search.

One module, one Redis client, one key function, one security contract for
both result layers of ``run_document_search`` (``app/judgments_pkg/search.py``):

``response`` layer
    The assembled :class:`SearchChunksResponse` (post-rerank, post-payload,
    post-``estimated_total``), keyed by the request. A hit skips the whole
    pipeline. Not used in ``mode="thinking"``: the LLM query rewrite is
    non-deterministic, so a cached response would freeze one rewrite.

``rows`` layer
    The raw ``search_judgments_hybrid`` RPC rows (pre-rerank), keyed by the
    exact RPC parameters, query vector included. A hit skips only the RPC.

Why two layers -- the inner one is NOT shadowed by the outer one:

- ``mode="thinking"`` bypasses the response layer entirely; the rows layer is
  the only cache those requests have.
- The response key includes fields that do not change the RPC call
  (``result_view``, ``include_count``, the raw ``query`` and ``alpha`` before
  routing/analysis). Requests that differ only there miss the response layer
  and can still hit the rows layer.

``cache_stats()`` counts hits and misses per layer so the inner layer's value
can be measured in production before anyone deletes it (see
``docs/explanation/search-caching.md``).

SECURITY CONTRACT
-----------------
Every key is built by :func:`make_key` and contains, besides the
layer-specific fields:

- ``engine``   -- which search engine produced the result (``curated``);
- ``model``    -- the active embedding model id, so a model switch never
  serves results ranked with the previous model's vectors;
- ``audience`` -- who may see the result. Today every row returned by
  ``search_judgments_hybrid`` is public-read under RLS, so callers pass
  :data:`PUBLIC_AUDIENCE` and guests, signed-in users and MCP keys share
  entries. A path that returns anything per-user or role-gated (bookmarks,
  owned uploads, premium fields, a table losing its public-read policy)
  MUST pass ``user:<uid>`` or ``role:<role>`` here BEFORE it ships: a cache
  hit bypasses the Supabase RPC, which is where RLS is evaluated, so
  tightening RLS alone does not tighten what the cache serves.

The layer-specific fields must cover everything that changes the result:
the response layer projects every :class:`SearchChunksRequest` field that the
pipeline reads (``RESPONSE_KEY_FIELDS``; ``RESPONSE_KEY_IGNORED`` lists the
rest, and a unit test fails if a new request field is in neither); the rows
layer hashes the full RPC parameter dict.

DB index allocation (avoid collisions):
- 1 -> guest_sessions, MCP quota counters
- 2 -> embedding_cache, schema_generation
- 3 -> rate limiter (reserved)
- 4 -> search result caches (this module; ``SEARCH_CACHE_REDIS_DB``)

Fail-soft: any Redis or (de)serialisation error is logged and treated as a
miss; search never fails because of this module.
"""

from __future__ import annotations

import hashlib
import json
import os
import threading
from collections import Counter
from typing import TYPE_CHECKING, Any

from loguru import logger

from app.config import settings

if TYPE_CHECKING:
    from collections.abc import Mapping

    from app.models import SearchChunksRequest, SearchChunksResponse


LAYER_RESPONSE = "response"
LAYER_ROWS = "rows"
_LAYERS = (LAYER_RESPONSE, LAYER_ROWS)

ENGINE = "curated"
PUBLIC_AUDIENCE = "public"

# Bump the version when the key shape changes; old entries then simply expire.
_CACHE_PREFIX = "search:v2"
_CACHE_DB = int(os.getenv("SEARCH_CACHE_REDIS_DB", "4"))

# Every SearchChunksRequest field the non-facets pipeline reads. Field order
# does not matter (the payload is serialised with sort_keys).
RESPONSE_KEY_FIELDS: tuple[str, ...] = (
    "query",
    "alpha",
    "languages",
    "mode",
    "jurisdictions",
    "court_names",
    "court_levels",
    "case_types",
    "decision_types",
    "outcomes",
    "keywords",
    "legal_topics",
    "cited_legislation",
    "date_from",
    "date_to",
    "offset",
    "limit_docs",
    "result_view",
    "include_count",
)

# Request fields deliberately left out of the response key, with the reason.
# test_search_cache.py fails when a new request field is in neither tuple.
RESPONSE_KEY_IGNORED: dict[str, str] = {
    "segment_types": "not read by run_document_search",
    "fetch_full_documents": "not read by run_document_search",
    "limit_chunks": "not read by run_document_search",
    "api_version": "not read by run_document_search",
    "facets": "facets requests return before the cache is consulted",
    "facet_query": "facets requests return before the cache is consulted",
}

# Log a hit-rate summary at INFO every this many lookups per layer.
_STATS_LOG_EVERY = int(os.getenv("SEARCH_CACHE_STATS_LOG_EVERY", "200"))

_client = None  # lazy redis.asyncio.Redis | None
_stats: dict[str, Counter[str]] = {layer: Counter() for layer in _LAYERS}
_stats_lock = threading.Lock()


# ---------------------------------------------------------------------------
# Hit / miss counters
# ---------------------------------------------------------------------------


def _record(layer: str, outcome: str) -> None:
    """Count one cache event and emit it as a structured loguru metric."""
    with _stats_lock:
        counter = _stats[layer]
        counter[outcome] += 1
        lookups = counter["hit"] + counter["miss"]
        snapshot = dict(counter)
    logger.bind(metric="search_cache", layer=layer, outcome=outcome).debug(
        "search_cache {} {}", layer, outcome
    )
    if outcome in ("hit", "miss") and lookups % _STATS_LOG_EVERY == 0:
        hits = snapshot.get("hit", 0)
        logger.bind(metric="search_cache_summary", layer=layer, **snapshot).info(
            "search_cache {}: {} hits / {} lookups ({:.1%})",
            layer,
            hits,
            lookups,
            hits / lookups,
        )


def cache_stats() -> dict[str, dict[str, int]]:
    """Per-layer counts of ``hit``, ``miss``, ``write``, ``error`` since start."""
    with _stats_lock:
        return {layer: dict(counter) for layer, counter in _stats.items()}


def reset_cache_stats() -> None:
    """Zero the counters (tests)."""
    with _stats_lock:
        for counter in _stats.values():
            counter.clear()


# ---------------------------------------------------------------------------
# Redis client
# ---------------------------------------------------------------------------


def _enabled() -> bool:
    return bool(settings.SEARCH_CACHE_ENABLED)


def _ttl() -> int:
    return int(settings.SEARCH_CACHE_TTL_SECONDS)


def _get_client():
    """Lazily construct the Redis client. Returns ``None`` on import error."""
    global _client
    if _client is not None:
        return _client
    try:
        import redis.asyncio as redis

        from app.core.redis_policy import async_retry

        _client = redis.Redis(
            host=os.getenv("REDIS_HOST", "localhost"),
            port=int(os.getenv("REDIS_PORT", "6379")),
            password=os.getenv("REDIS_PASSWORD") or os.getenv("REDIS_AUTH") or None,
            db=_CACHE_DB,
            decode_responses=True,
            socket_connect_timeout=2,
            socket_timeout=2,
            retry=async_retry(),
        )
        logger.info(
            f"Search result cache: Redis db={_CACHE_DB} ttl={_ttl()}s "
            f"prefix={_CACHE_PREFIX}"
        )
    except Exception as exc:
        logger.warning(f"Search result cache: Redis init failed: {exc}")
        _client = None
    return _client


# ---------------------------------------------------------------------------
# The key function
# ---------------------------------------------------------------------------


def _embedding_model_id() -> str:
    try:
        from app.embedding_providers import get_default_model_id

        return get_default_model_id()
    except Exception:  # pragma: no cover - defensive, never blocks search
        return "unknown"


def make_key(layer: str, fields: Mapping[str, Any], *, audience: str) -> str:
    """The only cache key function. See the SECURITY CONTRACT above.

    ``fields`` must hold everything that changes the cached value; ``engine``,
    ``model`` and ``audience`` are always added here so no caller can forget
    them.
    """
    if layer not in _LAYERS:
        raise ValueError(f"unknown search cache layer: {layer!r}")
    if not audience:
        raise ValueError("search cache audience must be non-empty")
    payload = {
        "engine": ENGINE,
        "model": _embedding_model_id(),
        "audience": audience,
        "fields": dict(fields),
    }
    blob = json.dumps(payload, sort_keys=True, default=str)
    digest = hashlib.sha256(blob.encode("utf-8")).hexdigest()
    return f"{_CACHE_PREFIX}:{layer}:{digest}"


def _response_fields(request: SearchChunksRequest) -> dict[str, Any]:
    return {field: getattr(request, field, None) for field in RESPONSE_KEY_FIELDS}


# ---------------------------------------------------------------------------
# Generic get / set
# ---------------------------------------------------------------------------


async def _get_raw(layer: str, key: str) -> str | None:
    if not _enabled():
        return None
    client = _get_client()
    if client is None:
        return None
    try:
        raw = await client.get(key)
    except Exception as exc:
        logger.warning(f"Search cache {layer} GET failed (treating as miss): {exc}")
        _record(layer, "error")
        return None
    _record(layer, "miss" if raw is None else "hit")
    return raw


async def _set_raw(layer: str, key: str, value: str) -> None:
    if not _enabled():
        return
    client = _get_client()
    if client is None:
        return
    try:
        await client.set(key, value, ex=_ttl())
        _record(layer, "write")
    except Exception as exc:
        logger.warning(f"Search cache {layer} SET failed (non-fatal): {exc}")
        _record(layer, "error")


# ---------------------------------------------------------------------------
# Response layer
# ---------------------------------------------------------------------------


async def get_cached_search(
    request: SearchChunksRequest,
    *,
    audience: str,
) -> SearchChunksResponse | None:
    """Return the cached response for *request*, or ``None``.

    Always ``None`` for ``mode="thinking"``.
    """
    if request.mode == "thinking":
        return None
    raw = await _get_raw(
        LAYER_RESPONSE,
        make_key(LAYER_RESPONSE, _response_fields(request), audience=audience),
    )
    if raw is None:
        return None
    try:
        from app.models import SearchChunksResponse

        return SearchChunksResponse.model_validate_json(raw)
    except Exception as exc:
        logger.warning(f"Search cache: stale/invalid response entry, ignoring: {exc}")
        return None


async def set_cached_search(
    request: SearchChunksRequest,
    response: SearchChunksResponse,
    *,
    audience: str,
) -> None:
    """Store *response* for *request*. Best-effort, never raises."""
    if request.mode == "thinking":
        return
    await _set_raw(
        LAYER_RESPONSE,
        make_key(LAYER_RESPONSE, _response_fields(request), audience=audience),
        response.model_dump_json(),
    )


# ---------------------------------------------------------------------------
# Rows layer
# ---------------------------------------------------------------------------


async def get_cached_rows(
    rpc_params: Mapping[str, Any],
    *,
    audience: str,
) -> list[dict[str, Any]] | None:
    """Return cached RPC rows for exactly these *rpc_params*, or ``None``."""
    raw = await _get_raw(
        LAYER_ROWS, make_key(LAYER_ROWS, rpc_params, audience=audience)
    )
    if raw is None:
        return None
    try:
        rows = json.loads(raw)
    except Exception as exc:
        logger.warning(f"Search cache: invalid rows entry, ignoring: {exc}")
        return None
    return rows if isinstance(rows, list) else None


async def set_cached_rows(
    rpc_params: Mapping[str, Any],
    rows: list[dict[str, Any]],
    *,
    audience: str,
) -> None:
    """Store RPC *rows* under *rpc_params*. Best-effort, never raises."""
    try:
        value = json.dumps(rows, default=str)
    except Exception as exc:
        logger.warning(f"Search cache: rows not serialisable, skipping: {exc}")
        return
    await _set_raw(
        LAYER_ROWS, make_key(LAYER_ROWS, rpc_params, audience=audience), value
    )


async def close() -> None:
    """Close the Redis client. Safe to call when no client exists."""
    import contextlib

    global _client
    if _client is not None:
        with contextlib.suppress(Exception):
            await _client.aclose()
        _client = None
