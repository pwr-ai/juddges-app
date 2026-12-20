"""Refuse to embed with a model other than the one the search index was built with.

Every model served through the embedding gateway (bge-m3, harrier-oss-v1-0.6b)
returns 1024-dimensional vectors, so changing EMBEDDING_MODEL raises no dimension
error. Queries would be compared against vectors from another model and search
would silently return near-random results. The guard compares the configured model
with the model recorded for the corpus in ``public.embedding_index_metadata``
(row ``index_name = 'judgments'``; Supabase judgments, document chunks and the
Meilisearch vectors are all built from it) and raises on a mismatch.

Configuration:
    EMBEDDING_ALLOW_MODEL_MISMATCH — "true" to embed anyway, only while the
        corpus is being re-embedded with the new model. Update the metadata row
        and unset the flag once the re-index is done.

An unknown index model (metadata table missing, Supabase unreachable, no service
credentials) logs a warning and does not block: the guard protects against a
wrong model, it must not take search down when it cannot read the record.
"""

from __future__ import annotations

import os
import threading

from loguru import logger

INDEX_NAME = "judgments"
METADATA_TABLE = "embedding_index_metadata"
OVERRIDE_ENV = "EMBEDDING_ALLOW_MODEL_MISMATCH"

# Names the same model went by before the gateway: the bare TEI model id
# (EMBEDDING_MODEL) and the provider registry id (EMBEDDING_MODEL_ID).
_ALIASES = {
    "BAAI/bge-m3": "tei/BAAI/bge-m3",
    "tei/bge-m3": "tei/BAAI/bge-m3",
}


class EmbeddingModelMismatchError(RuntimeError):
    """The configured embedding model differs from the model of the stored index."""


def normalize_model_id(model: str) -> str:
    """Canonical gateway id (``<provider>/<model>``) for comparing model names."""
    model = model.strip()
    return _ALIASES.get(model, model)


def _override_enabled() -> bool:
    return os.getenv(OVERRIDE_ENV, "").strip().lower() in ("1", "true", "yes")


def check_model_matches(index_model: str | None, configured_model: str) -> None:
    """Raise EmbeddingModelMismatchError unless both name the same model."""
    configured = normalize_model_id(configured_model)
    if index_model is None:
        logger.warning(
            f"Embedding index model unknown ({METADATA_TABLE} row '{INDEX_NAME}' not "
            f"readable); cannot verify EMBEDDING_MODEL={configured}"
        )
        return
    indexed = normalize_model_id(index_model)
    if indexed == configured:
        return
    message = (
        f"Embedding model mismatch: the '{INDEX_NAME}' index was built with {indexed}, "
        f"but EMBEDDING_MODEL is {configured}. Vector search would compare vectors from "
        f"two different models. Re-embed the corpus and update {METADATA_TABLE}, or set "
        f"{OVERRIDE_ENV}=true only while re-indexing."
    )
    if _override_enabled():
        logger.warning(f"{message} Continuing because {OVERRIDE_ENV} is set.")
        return
    raise EmbeddingModelMismatchError(message)


def fetch_index_model() -> str | None:
    """Model recorded for the corpus in Supabase, or None when it cannot be read."""
    url = os.getenv("SUPABASE_URL", "").strip()
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not url or not key:
        return None
    try:
        from supabase import create_client

        response = (
            create_client(url, key)
            .table(METADATA_TABLE)
            .select("model")
            .eq("index_name", INDEX_NAME)
            .limit(1)
            .execute()
        )
    except Exception as exc:  # table missing, network, auth: report, do not block
        logger.warning(f"Could not read {METADATA_TABLE}: {exc}")
        return None
    rows = response.data or []
    return rows[0]["model"] if rows else None


_lock = threading.Lock()
_index_model: str | None = None
_fetched = False


def ensure_index_model_matches(configured_model: str) -> None:
    """Check the configured model against the index; the index model is read once per process."""
    global _index_model, _fetched
    with _lock:
        if not _fetched:
            _index_model = fetch_index_model()
            _fetched = True
        index_model = _index_model
    check_model_matches(index_model, configured_model)


def reset_cache() -> None:
    """Forget the cached index model (tests, or after updating the metadata row)."""
    global _index_model, _fetched
    with _lock:
        _index_model = None
        _fetched = False
