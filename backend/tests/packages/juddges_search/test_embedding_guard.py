"""Index-model guard: refuse to embed with a model other than the one the corpus was built with.

Both embedding models served through the gateway (bge-m3, harrier-oss-v1-0.6b) are
1024-dimensional, so a changed EMBEDDING_MODEL raises no dimension error: queries
would be compared against vectors from another model and search would silently
return garbage. The guard compares the configured model with the model recorded in
``public.embedding_index_metadata`` and fails loudly on a mismatch.
"""

import pytest
from juddges_search import embedding_guard
from juddges_search.embedding_guard import (
    EmbeddingModelMismatchError,
    check_model_matches,
    ensure_index_model_matches,
    normalize_model_id,
)

# Captured at import, before conftest's autouse stub replaces it for each test.
_REAL_FETCH = embedding_guard.fetch_index_model


@pytest.fixture(autouse=True)
def _fresh_guard(monkeypatch):
    """Undo the suite-wide stub from conftest and start every test uncached."""
    monkeypatch.setattr(embedding_guard, "fetch_index_model", _REAL_FETCH)
    embedding_guard.reset_cache()
    monkeypatch.delenv("EMBEDDING_ALLOW_MODEL_MISMATCH", raising=False)
    yield
    embedding_guard.reset_cache()


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("tei/BAAI/bge-m3", "tei/BAAI/bge-m3"),
        ("BAAI/bge-m3", "tei/BAAI/bge-m3"),
        ("tei/bge-m3", "tei/BAAI/bge-m3"),
        ("  tei/BAAI/bge-m3  ", "tei/BAAI/bge-m3"),
        (
            "tei-harrier/microsoft/harrier-oss-v1-0.6b",
            "tei-harrier/microsoft/harrier-oss-v1-0.6b",
        ),
    ],
)
def test_normalize_model_id_maps_legacy_names(raw, expected):
    assert normalize_model_id(raw) == expected


def test_matching_models_pass():
    check_model_matches("tei/BAAI/bge-m3", "BAAI/bge-m3")


def test_mismatch_raises_with_both_models_named():
    with pytest.raises(EmbeddingModelMismatchError) as exc:
        check_model_matches(
            "tei/BAAI/bge-m3", "tei-harrier/microsoft/harrier-oss-v1-0.6b"
        )
    message = str(exc.value)
    assert "tei/BAAI/bge-m3" in message
    assert "tei-harrier/microsoft/harrier-oss-v1-0.6b" in message
    assert "EMBEDDING_ALLOW_MODEL_MISMATCH" in message


def test_mismatch_allowed_by_explicit_override(monkeypatch):
    monkeypatch.setenv("EMBEDDING_ALLOW_MODEL_MISMATCH", "true")
    check_model_matches("tei/BAAI/bge-m3", "tei-harrier/microsoft/harrier-oss-v1-0.6b")


def test_unknown_index_model_does_not_block():
    """No metadata row (migration not applied, DB unreachable): warn, do not block."""
    check_model_matches(None, "tei/BAAI/bge-m3")


def test_ensure_fetches_once_and_caches(monkeypatch):
    calls = []

    def fake_fetch():
        calls.append(1)
        return "tei/BAAI/bge-m3"

    monkeypatch.setattr(embedding_guard, "fetch_index_model", fake_fetch)
    ensure_index_model_matches("tei/BAAI/bge-m3")
    ensure_index_model_matches("tei/BAAI/bge-m3")
    assert len(calls) == 1


def test_ensure_keeps_failing_after_a_mismatch(monkeypatch):
    """A cached mismatch must not turn into a pass on the second call."""
    monkeypatch.setattr(embedding_guard, "fetch_index_model", lambda: "tei/BAAI/bge-m3")
    for _ in range(2):
        with pytest.raises(EmbeddingModelMismatchError):
            ensure_index_model_matches("tei-harrier/microsoft/harrier-oss-v1-0.6b")


def test_fetch_without_supabase_env_returns_none(monkeypatch):
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY", raising=False)
    assert embedding_guard.fetch_index_model() is None
