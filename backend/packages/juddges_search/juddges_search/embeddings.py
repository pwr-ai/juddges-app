"""Shared embedding client for juddges_search retrieval paths.

Delegates to the same BGE-M3 TEI (Text Embeddings Inference) server as
backend/app/embedding_providers.py so that query embeddings share the
vector space of already-ingested documents in Supabase.

Historically this module loaded `sdadas/mmlw-roberta-large` locally via
SentenceTransformer. That produced embeddings in a DIFFERENT vector
space than the ingested BGE-M3 corpus, silently breaking cosine
similarity. Anything calling `embed_texts` now hits the same TEI host
as the main backend.

Configuration:
    EMBEDDING_API_BASE_URL  — OpenAI-compatible gateway (Bifrost), e.g.
                              https://bifrost.lab.augustyniak.ai/v1; preferred.
                              When set, requests go to {base}/embeddings.
    EMBEDDING_API_KEY       — gateway key (Bifrost virtual key), sent as Bearer
    EMBEDDING_MODEL         — gateway model id with provider prefix, default
                              tei/BAAI/bge-m3 (e.g. tei-harrier/microsoft/
                              harrier-oss-v1-0.6b). A model with a different
                              vector space needs the corpus re-embedded.
    EMBEDDING_QUERY_PREFIX  — instruction prepended by embed_query() only
    TEI_EMBEDDING_URL       — direct TEI URL, used when no gateway is set
    TRANSFORMERS_INFERENCE_URL — legacy fallback (deprecated)
    TEI_VERIFY_SSL          — default "true"; "false" for self-signed dev
    TEI_TIMEOUT_SECONDS     — per-request timeout, default 10
    EMBEDDING_DIMENSION     — expected dim, default 1024 (BGE-M3)
    EMBEDDING_ALLOW_MODEL_MISMATCH — see juddges_search.embedding_guard

Every call checks the configured model against the model the index was built
with (juddges_search.embedding_guard) and raises EmbeddingModelMismatchError
on a mismatch. Gateway requests carry ``x-bf-disable-content-logging: true`` so
Bifrost keeps the texts and vectors out of its log store.
"""

from __future__ import annotations

import os
from functools import lru_cache

import httpx
from loguru import logger

from juddges_search.embedding_guard import ensure_index_model_matches


class VectorName:
    """Available vector names for semantic search.

    These vector names are used to specify which vector embedding to use for semantic search:
    - BASE: Default vector for general search
    - DEV: Vector for development/testing
    - FAST: Optimized vector for speed over accuracy
    """

    BASE = "base"
    DEV = "dev"
    FAST = "fast"


EMBEDDING_MODEL = os.getenv("EMBEDDING_MODEL", "BAAI/bge-m3")
EMBEDDING_DIMENSION = int(os.getenv("EMBEDDING_DIMENSION", "1024"))


DEFAULT_GATEWAY_MODEL = "tei/BAAI/bge-m3"

# Bifrost: keep request/response content (texts, vectors) out of its log store.
GATEWAY_HEADERS = {"x-bf-disable-content-logging": "true"}


def _gateway_url() -> str:
    return (os.getenv("EMBEDDING_API_BASE_URL") or "").strip().rstrip("/")


def _gateway_model() -> str:
    model = (os.getenv("EMBEDDING_MODEL") or "").strip() or DEFAULT_GATEWAY_MODEL
    # Bare legacy value from before the gateway: map to the TEI provider.
    return DEFAULT_GATEWAY_MODEL if model == "BAAI/bge-m3" else model


def _base_url() -> str:
    url = (_gateway_url() or os.getenv("TEI_EMBEDDING_URL") or os.getenv("TRANSFORMERS_INFERENCE_URL") or "").rstrip(
        "/"
    )
    if not url:
        raise RuntimeError(
            "EMBEDDING_API_BASE_URL (gateway) or TEI_EMBEDDING_URL (or legacy "
            "TRANSFORMERS_INFERENCE_URL) must be set for "
            "juddges_search.embeddings.embed_texts to work"
        )
    return url


def _verify_ssl() -> bool:
    return os.getenv("TEI_VERIFY_SSL", "true").lower() not in ("false", "0", "no")


def _timeout() -> float:
    return float(os.getenv("TEI_TIMEOUT_SECONDS", "10"))


@lru_cache(maxsize=1)
def _client() -> httpx.Client:
    url = _base_url()
    headers = {}
    if _gateway_url():
        headers.update(GATEWAY_HEADERS)
        transport = f"gateway model={_gateway_model()}"
        api_key = os.getenv("EMBEDDING_API_KEY", "")
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"
    else:
        transport = "direct TEI"
    logger.info(f"juddges_search.embeddings: client configured {url} ({transport}, verify_ssl={_verify_ssl()})")
    return httpx.Client(base_url=url, timeout=_timeout(), verify=_verify_ssl(), headers=headers)


def embed_texts(docs: str | list[str]) -> list[float] | list[list[float]]:
    """Embed text(s) via the shared TEI BGE-M3 server.

    Args:
        docs: single text or list of texts.

    Returns:
        For a single str: a 1024-dim list[float].
        For a list: list[list[float]] in input order.
    """
    ensure_index_model_matches(_gateway_model() if _gateway_url() else os.getenv("EMBEDDING_MODEL", EMBEDDING_MODEL))
    client = _client()
    is_single = isinstance(docs, str)
    texts = [docs] if is_single else list(docs)
    if _gateway_url():
        model = _gateway_model()
        resp = client.post("/embeddings", json={"model": model, "input": texts, "encoding_format": "float"})
        resp.raise_for_status()
        rows = sorted(resp.json().get("data") or [], key=lambda row: row["index"])
        data = [row["embedding"] for row in rows]
    else:
        model = EMBEDDING_MODEL
        resp = client.post("/embed", json={"inputs": docs if is_single else texts})
        resp.raise_for_status()
        data = resp.json()
        # TEI returns [[...]] for both single and batch; normalize defensively.
        if data and isinstance(data[0], float):
            data = [data]
    for row in data:
        if len(row) != EMBEDDING_DIMENSION:
            raise ValueError(f"Embedder returned dim={len(row)}, expected {EMBEDDING_DIMENSION} (model={model})")
    return data[0] if is_single else data


def embed_query(query: str) -> list[float]:
    """Embed a search query, prepending EMBEDDING_QUERY_PREFIX.

    Instruction-tuned embedders (e.g. harrier-oss-v1) expect an instruction
    before queries but not before documents. Empty by default (BGE-M3).
    """
    return embed_texts(os.getenv("EMBEDDING_QUERY_PREFIX", "") + query)


def close_client() -> None:
    """Close and drop the cached sync TEI client (call on shutdown).

    Safe to call when no client was ever created — the lru_cache is simply
    cleared so a later call rebuilds a fresh client.
    """
    cached = _client.cache_info()
    if cached.currsize:
        try:
            _client().close()
        except Exception as e:  # shutdown best-effort
            logger.warning(f"Error closing juddges_search TEI client: {e}")
    _client.cache_clear()


# Kept for backward compatibility — some call sites want the "model".
# Returns a no-op sentinel; callers should only use embed_texts().
def get_embedding_model():
    """Deprecated shim. Callers should use embed_texts() directly."""
    logger.warning("get_embedding_model() is deprecated; juddges_search now uses a remote TEI server. Returning None.")
