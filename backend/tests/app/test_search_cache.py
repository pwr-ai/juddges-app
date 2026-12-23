"""Unit tests for ``app.search_cache`` and the query-embedding path.

Pins the security contract of the one search cache module (keys cover
everything that changes a result: request/RPC fields, engine, embedding model,
audience) and that ``_generate_search_embedding`` has no cache of its own
stacked on ``app.embedding_cache`` (prune plan B1).
"""

from __future__ import annotations

import json
from typing import Any

import pytest

from app import search_cache as sc
from app.models import SearchChunksRequest, SearchChunksResponse

pytestmark = pytest.mark.unit


class FakeRedis:
    def __init__(self) -> None:
        self.store: dict[str, str] = {}
        self.ttls: dict[str, int] = {}
        self.fail = False
        self.gets = 0

    async def get(self, key: str) -> str | None:
        self.gets += 1
        if self.fail:
            raise ConnectionError("redis down")
        return self.store.get(key)

    async def set(self, key: str, value: str, ex: int | None = None) -> None:
        if self.fail:
            raise ConnectionError("redis down")
        self.store[key] = value
        self.ttls[key] = ex  # type: ignore[assignment]


@pytest.fixture
def redis(monkeypatch: pytest.MonkeyPatch) -> FakeRedis:
    fake = FakeRedis()
    monkeypatch.setattr(sc, "_client", fake)
    monkeypatch.setattr(sc.settings, "SEARCH_CACHE_ENABLED", True)
    monkeypatch.setattr(sc.settings, "SEARCH_CACHE_TTL_SECONDS", 123)
    monkeypatch.setattr(
        "app.embedding_providers.get_default_model_id", lambda: "tei/bge-m3"
    )
    sc.reset_cache_stats()
    yield fake
    sc.reset_cache_stats()


def _req(**kw: Any) -> SearchChunksRequest:
    kw.setdefault("query", "kradzież z włamaniem")
    return SearchChunksRequest(**kw)


RPC = {
    "query_embedding": [0.1, 0.2],
    "search_text": "kradzież",
    "search_language": "polish",
    "filter_jurisdictions": ["PL"],
    "result_limit": 20,
}


# ── key function ─────────────────────────────────────────────────────────────


def test_every_request_field_is_keyed_or_explicitly_ignored() -> None:
    """A new SearchChunksRequest field must be placed in exactly one list,
    or a result-changing field could silently share cache entries."""
    keyed = set(sc.RESPONSE_KEY_FIELDS)
    ignored = set(sc.RESPONSE_KEY_IGNORED)
    assert not keyed & ignored
    assert keyed | ignored == set(SearchChunksRequest.model_fields)


def test_key_is_stable_and_order_independent(redis: FakeRedis) -> None:
    a = sc.make_key(sc.LAYER_ROWS, {"x": 1, "y": [1, 2]}, audience="public")
    b = sc.make_key(sc.LAYER_ROWS, {"y": [1, 2], "x": 1}, audience="public")
    assert a == b
    assert a.startswith("search:v2:rows:")


@pytest.mark.parametrize(
    "change",
    [
        {"query": "inne pytanie"},
        {"alpha": 0.9},
        {"languages": ["en"]},
        {"mode": "thinking"},
        {"jurisdictions": ["UK"]},
        {"court_names": ["SN"]},
        {"court_levels": ["supreme"]},
        {"case_types": ["criminal"]},
        {"decision_types": ["wyrok"]},
        {"outcomes": ["dismissed"]},
        {"keywords": ["k"]},
        {"legal_topics": ["t"]},
        {"cited_legislation": ["kk"]},
        {"date_from": "2020-01-01"},
        {"date_to": "2021-01-01"},
        {"offset": 20},
        {"limit_docs": 5},
        {"result_view": "full"},
        {"include_count": False},
    ],
)
def test_response_key_changes_with_each_keyed_field(
    redis: FakeRedis, change: dict[str, Any]
) -> None:
    base = sc.make_key(
        sc.LAYER_RESPONSE, sc._response_fields(_req()), audience="public"
    )
    other = sc.make_key(
        sc.LAYER_RESPONSE, sc._response_fields(_req(**change)), audience="public"
    )
    assert base != other


@pytest.mark.parametrize(
    "change",
    [
        {"query_embedding": [0.1, 0.3]},  # different semantic query or model
        {"query_embedding": None},  # embedding failed -> text-only rows
        {"search_language": "english"},  # e.g. languages=["en"]
        {"search_text": "kradzież OR włamanie"},  # conceptual relaxation
        {"filter_jurisdictions": ["UK"]},
    ],
)
def test_rows_key_changes_with_any_rpc_param(
    redis: FakeRedis, change: dict[str, Any]
) -> None:
    """The old rows key ignored languages and the semantic query, so a PL
    result could be served for an EN request with the same keyword text."""
    base = sc.make_key(sc.LAYER_ROWS, RPC, audience="public")
    assert base != sc.make_key(sc.LAYER_ROWS, {**RPC, **change}, audience="public")


def test_key_includes_model_audience_and_layer(
    redis: FakeRedis, monkeypatch: pytest.MonkeyPatch
) -> None:
    base = sc.make_key(sc.LAYER_ROWS, RPC, audience="public")
    assert base != sc.make_key(sc.LAYER_ROWS, RPC, audience="user:abc")
    assert base != sc.make_key(sc.LAYER_RESPONSE, RPC, audience="public")
    monkeypatch.setattr(
        "app.embedding_providers.get_default_model_id", lambda: "tei/harrier"
    )
    assert base != sc.make_key(sc.LAYER_ROWS, RPC, audience="public")


def test_key_rejects_missing_audience_and_unknown_layer() -> None:
    with pytest.raises(ValueError):
        sc.make_key(sc.LAYER_ROWS, RPC, audience="")
    with pytest.raises(ValueError):
        sc.make_key("embeddings", RPC, audience="public")


# ── response layer ───────────────────────────────────────────────────────────


async def test_response_round_trip_and_counters(redis: FakeRedis) -> None:
    req = _req()
    resp = SearchChunksResponse(chunks=[], total_chunks=0, unique_documents=0)

    assert await sc.get_cached_search(req, audience="public") is None
    await sc.set_cached_search(req, resp, audience="public")
    got = await sc.get_cached_search(req, audience="public")

    assert got == resp
    assert list(redis.ttls.values()) == [123]
    assert sc.cache_stats()[sc.LAYER_RESPONSE] == {"miss": 1, "write": 1, "hit": 1}
    # A different audience never sees the public entry.
    assert await sc.get_cached_search(req, audience="user:abc") is None


async def test_thinking_mode_bypasses_response_layer(redis: FakeRedis) -> None:
    req = _req(mode="thinking")
    resp = SearchChunksResponse(chunks=[], total_chunks=0, unique_documents=0)
    await sc.set_cached_search(req, resp, audience="public")
    assert await sc.get_cached_search(req, audience="public") is None
    assert redis.store == {} and redis.gets == 0
    assert sc.cache_stats()[sc.LAYER_RESPONSE] == {}


async def test_invalid_response_entry_is_a_miss(redis: FakeRedis) -> None:
    req = _req()
    key = sc.make_key(sc.LAYER_RESPONSE, sc._response_fields(req), audience="public")
    redis.store[key] = "{not json"
    assert await sc.get_cached_search(req, audience="public") is None


# ── rows layer ───────────────────────────────────────────────────────────────


async def test_rows_round_trip_and_counters(redis: FakeRedis) -> None:
    rows = [{"id": "a", "score": 0.5}]
    assert await sc.get_cached_rows(RPC, audience="public") is None
    await sc.set_cached_rows(RPC, rows, audience="public")
    assert await sc.get_cached_rows(dict(RPC), audience="public") == rows
    assert (
        await sc.get_cached_rows(
            {**RPC, "search_language": "english"}, audience="public"
        )
        is None
    )
    assert sc.cache_stats()[sc.LAYER_ROWS] == {"miss": 2, "write": 1, "hit": 1}


async def test_rows_layer_serves_thinking_mode_requests(redis: FakeRedis) -> None:
    """Why the inner layer is kept: thinking mode has no response-layer entry,
    the rows layer is its only cache."""
    rows = [{"id": "a"}]
    await sc.set_cached_rows(RPC, rows, audience="public")
    assert await sc.get_cached_search(_req(mode="thinking"), audience="public") is None
    assert await sc.get_cached_rows(RPC, audience="public") == rows


async def test_non_list_rows_entry_is_a_miss(redis: FakeRedis) -> None:
    redis.store[sc.make_key(sc.LAYER_ROWS, RPC, audience="public")] = json.dumps(
        {"a": 1}
    )
    assert await sc.get_cached_rows(RPC, audience="public") is None


# ── fail-soft and kill switch ────────────────────────────────────────────────


async def test_redis_errors_are_misses_and_counted(redis: FakeRedis) -> None:
    redis.fail = True
    assert await sc.get_cached_rows(RPC, audience="public") is None
    await sc.set_cached_rows(RPC, [{"id": "a"}], audience="public")
    assert await sc.get_cached_search(_req(), audience="public") is None
    stats = sc.cache_stats()
    assert stats[sc.LAYER_ROWS] == {"error": 2}
    assert stats[sc.LAYER_RESPONSE] == {"error": 1}


async def test_disabled_setting_turns_off_both_layers(
    redis: FakeRedis, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(sc.settings, "SEARCH_CACHE_ENABLED", False)
    resp = SearchChunksResponse(chunks=[], total_chunks=0, unique_documents=0)
    await sc.set_cached_rows(RPC, [{"id": "a"}], audience="public")
    await sc.set_cached_search(_req(), resp, audience="public")
    assert await sc.get_cached_rows(RPC, audience="public") is None
    assert await sc.get_cached_search(_req(), audience="public") is None
    assert redis.store == {} and redis.gets == 0


# ── B1: no outer query-embedding cache ───────────────────────────────────────


async def test_search_embedding_always_comes_from_generate_embedding(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """``_generate_search_embedding`` must not keep a text-only cache of its
    own: after a model switch it would keep serving the old model's vectors.
    Repeat queries are cached inside ``generate_embedding`` by
    ``app.embedding_cache``, whose key is namespaced by model."""
    from app.judgments_pkg import search as search_mod

    dim = search_mod.JUDGMENTS_EMBEDDING_DIMENSION
    vectors = iter([[0.1] * dim, [0.2] * dim])
    calls: list[str] = []

    async def fake_generate_embedding(text: str, **_: Any) -> list[float]:
        calls.append(text)
        return next(vectors)

    monkeypatch.setattr(search_mod, "generate_embedding", fake_generate_embedding)

    first, _, fb1 = await search_mod._generate_search_embedding("umowa", 0.5)
    # "model switch": the same text now embeds differently.
    second, _, fb2 = await search_mod._generate_search_embedding("umowa", 0.5)

    assert calls == ["umowa", "umowa"]
    assert first == [0.1] * dim and second == [0.2] * dim
    assert fb1 is False and fb2 is False


def test_outer_embedding_cache_module_is_gone() -> None:
    import importlib.util

    assert importlib.util.find_spec("app.services.search_cache") is None
