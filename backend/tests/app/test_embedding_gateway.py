"""Gateway (OpenAI-compatible /v1/embeddings, e.g. Bifrost) transport for embeddings.

When EMBEDDING_API_BASE_URL is set, both embedding clients call
``POST {base}/embeddings`` with ``{"model": EMBEDDING_MODEL, "input": [...]}``
instead of TEI's native ``/embed``. Switching the model is one env change.
"""

import json
from unittest.mock import AsyncMock, patch

import httpx
import pytest

from app.embedding_providers import (
    EmbeddingModelConfig,
    EmbeddingProviderType,
    TEIEmbeddingProvider,
)

DIM = 1024
GATEWAY_ENV = {
    "EMBEDDING_API_BASE_URL": "http://gateway.local/v1",
    "EMBEDDING_API_KEY": "sk-test",
    "EMBEDDING_MODEL": "tei/BAAI/bge-m3",
}


def _config() -> EmbeddingModelConfig:
    return EmbeddingModelConfig(
        provider=EmbeddingProviderType.TEI, model_name="BAAI/bge-m3", dimensions=DIM
    )


def _openai_response(n: int, dim: int = DIM, reverse: bool = False) -> dict:
    rows = [
        {"object": "embedding", "index": i, "embedding": [float(i)] * dim}
        for i in range(n)
    ]
    if reverse:
        rows = list(reversed(rows))
    return {"object": "list", "data": rows, "model": "tei/BAAI/bge-m3"}


class _Recorder:
    def __init__(self, dim: int = DIM, reverse: bool = False):
        self.requests: list[httpx.Request] = []
        self.dim = dim
        self.reverse = reverse

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        body = json.loads(request.content)
        return httpx.Response(
            200, json=_openai_response(len(body["input"]), self.dim, self.reverse)
        )


_RealAsyncClient = httpx.AsyncClient


def _gateway_provider(
    recorder: _Recorder, monkeypatch, env: dict | None = None
) -> TEIEmbeddingProvider:
    """Build a gateway-mode provider whose real client talks to a mock transport."""
    for key in (
        "TEI_EMBEDDING_URL",
        "TRANSFORMERS_INFERENCE_URL",
        "EMBEDDING_QUERY_PREFIX",
    ):
        monkeypatch.delenv(key, raising=False)
    for key, value in (env or GATEWAY_ENV).items():
        monkeypatch.setenv(key, value)
    provider = TEIEmbeddingProvider(_config())
    monkeypatch.setattr(
        httpx,
        "AsyncClient",
        lambda **kw: _RealAsyncClient(transport=httpx.MockTransport(recorder), **kw),
    )
    return provider


class TestAppProviderGateway:
    def test_gateway_mode_does_not_need_tei_url(self):
        with patch.dict("os.environ", GATEWAY_ENV, clear=True):
            provider = TEIEmbeddingProvider(_config())
        assert provider.uses_gateway is True
        assert provider.effective_model == "tei/BAAI/bge-m3"

    def test_gateway_default_model_is_bge_m3(self):
        env = {k: v for k, v in GATEWAY_ENV.items() if k != "EMBEDDING_MODEL"}
        with patch.dict("os.environ", env, clear=True):
            provider = TEIEmbeddingProvider(_config())
        assert provider.effective_model == "tei/BAAI/bge-m3"

    def test_legacy_bare_model_name_maps_to_tei_provider(self):
        env = {**GATEWAY_ENV, "EMBEDDING_MODEL": "BAAI/bge-m3"}
        with patch.dict("os.environ", env, clear=True):
            provider = TEIEmbeddingProvider(_config())
        assert provider.effective_model == "tei/BAAI/bge-m3"

    def test_direct_tei_mode_keeps_registry_id(self):
        with patch.dict(
            "os.environ", {"TEI_EMBEDDING_URL": "http://tei.local"}, clear=True
        ):
            provider = TEIEmbeddingProvider(_config())
        assert provider.uses_gateway is False
        assert provider.effective_model == "tei/bge-m3"

    async def test_posts_openai_payload_with_bearer_key(self, monkeypatch):
        recorder = _Recorder()
        provider = _gateway_provider(recorder, monkeypatch)
        vectors = await provider.embed_texts(["a", "b"])

        assert len(vectors) == 2
        req = recorder.requests[0]
        assert str(req.url) == "http://gateway.local/v1/embeddings"
        assert req.headers["Authorization"] == "Bearer sk-test"
        assert json.loads(req.content) == {
            "model": "tei/BAAI/bge-m3",
            "input": ["a", "b"],
            "encoding_format": "float",
        }

    async def test_single_text_is_sent_as_list(self, monkeypatch):
        recorder = _Recorder()
        provider = _gateway_provider(recorder, monkeypatch)
        vec = await provider.embed_text("only")
        assert len(vec) == DIM
        assert json.loads(recorder.requests[0].content)["input"] == ["only"]

    async def test_vectors_are_ordered_by_index(self, monkeypatch):
        provider = _gateway_provider(_Recorder(reverse=True), monkeypatch)
        vectors = await provider.embed_texts(["a", "b", "c"])
        assert [v[0] for v in vectors] == [0.0, 1.0, 2.0]

    async def test_dimension_mismatch_raises(self, monkeypatch):
        provider = _gateway_provider(_Recorder(dim=768), monkeypatch)
        with pytest.raises(ValueError, match="expected 1024"):
            await provider.embed_texts(["a"])

    async def test_embed_query_prepends_prefix(self, monkeypatch):
        recorder = _Recorder()
        env = {**GATEWAY_ENV, "EMBEDDING_QUERY_PREFIX": "Instruct: find\nQuery: "}
        provider = _gateway_provider(recorder, monkeypatch, env)
        await provider.embed_query("kredyt frankowy")
        await provider.embed_text("dokument")
        inputs = [json.loads(r.content)["input"] for r in recorder.requests]
        assert inputs == [["Instruct: find\nQuery: kredyt frankowy"], ["dokument"]]

    async def test_embed_query_without_prefix_is_plain(self, monkeypatch):
        recorder = _Recorder()
        provider = _gateway_provider(recorder, monkeypatch)
        await provider.embed_query("q")
        assert json.loads(recorder.requests[0].content)["input"] == ["q"]


class TestGenerateEmbedding:
    async def test_query_uses_prefix_and_effective_model_cache_key(self):
        from app.judgments_pkg import utils

        provider = AsyncMock()
        provider.config = _config()
        provider.effective_model = "tei-harrier/microsoft/harrier-oss-v1-0.6b"
        provider.embed_query.return_value = [0.1] * DIM

        cache_get = AsyncMock(return_value=None)
        cache_set = AsyncMock()
        with (
            patch(
                "app.embedding_providers.get_embedding_provider", return_value=provider
            ),
            patch("app.embedding_cache.get", cache_get),
            patch("app.embedding_cache.set", cache_set),
        ):
            vec = await utils.generate_embedding("q", is_query=True)

        assert vec == [0.1] * DIM
        provider.embed_query.assert_awaited_once_with("q")
        provider.embed_text.assert_not_called()
        model_key = cache_get.await_args.args[0]
        assert model_key == "tei-harrier/microsoft/harrier-oss-v1-0.6b:query"
        assert cache_set.await_args.args[0] == model_key

    async def test_document_uses_embed_text(self):
        from app.judgments_pkg import utils

        provider = AsyncMock()
        provider.config = _config()
        provider.effective_model = "tei/BAAI/bge-m3"
        provider.embed_text.return_value = [0.2] * DIM

        cache_get = AsyncMock(return_value=None)
        with (
            patch(
                "app.embedding_providers.get_embedding_provider", return_value=provider
            ),
            patch("app.embedding_cache.get", cache_get),
            patch("app.embedding_cache.set", AsyncMock()),
        ):
            await utils.generate_embedding("doc")

        provider.embed_text.assert_awaited_once_with("doc")
        provider.embed_query.assert_not_called()
        assert cache_get.await_args.args[0] == "tei/BAAI/bge-m3"


class TestJuddgesSearchGateway:
    @pytest.fixture
    def gateway(self, monkeypatch):
        from juddges_search import embeddings

        for key, value in GATEWAY_ENV.items():
            monkeypatch.setenv(key, value)
        monkeypatch.delenv("TEI_EMBEDDING_URL", raising=False)
        monkeypatch.delenv("EMBEDDING_QUERY_PREFIX", raising=False)
        recorder = _Recorder()
        real_client = httpx.Client
        monkeypatch.setattr(
            embeddings.httpx,
            "Client",
            lambda **kw: real_client(transport=httpx.MockTransport(recorder), **kw),
        )
        embeddings.close_client()
        yield embeddings, recorder
        embeddings.close_client()

    def test_single_text_returns_flat_vector(self, gateway):
        embeddings, recorder = gateway
        vec = embeddings.embed_texts("a")
        assert len(vec) == DIM and isinstance(vec[0], float)
        req = recorder.requests[0]
        assert str(req.url) == "http://gateway.local/v1/embeddings"
        assert req.headers["Authorization"] == "Bearer sk-test"
        assert json.loads(req.content)["model"] == "tei/BAAI/bge-m3"
        assert json.loads(req.content)["input"] == ["a"]

    def test_legacy_bare_model_name_maps_to_tei_provider(self, gateway, monkeypatch):
        embeddings, recorder = gateway
        monkeypatch.setenv("EMBEDDING_MODEL", "BAAI/bge-m3")
        embeddings.embed_texts("a")
        assert json.loads(recorder.requests[0].content)["model"] == "tei/BAAI/bge-m3"

    def test_batch_returns_list_of_vectors(self, gateway):
        embeddings, _ = gateway
        vectors = embeddings.embed_texts(["a", "b"])
        assert len(vectors) == 2

    def test_embed_query_prepends_prefix(self, gateway, monkeypatch):
        embeddings, recorder = gateway
        monkeypatch.setenv("EMBEDDING_QUERY_PREFIX", "Query: ")
        embeddings.embed_query("x")
        assert json.loads(recorder.requests[0].content)["input"] == ["Query: x"]


class TestGatewayKeepsContentOutOfLogs:
    """Bifrost stores and traces request bodies unless told not to (data_stack #535)."""

    async def test_app_provider_sends_disable_content_logging(self, monkeypatch):
        recorder = _Recorder()
        provider = _gateway_provider(recorder, monkeypatch)
        await provider.embed_texts(["a"])
        assert recorder.requests[0].headers["x-bf-disable-content-logging"] == "true"

    def test_direct_tei_has_no_gateway_header(self):
        with patch.dict(
            "os.environ", {"TEI_EMBEDDING_URL": "http://tei.local"}, clear=True
        ):
            provider = TEIEmbeddingProvider(_config())
            client = provider._get_client()
        assert "x-bf-disable-content-logging" not in client.headers

    def test_juddges_search_sends_disable_content_logging(self, monkeypatch):
        from juddges_search import embeddings

        for key, value in GATEWAY_ENV.items():
            monkeypatch.setenv(key, value)
        recorder = _Recorder()
        real_client = httpx.Client
        monkeypatch.setattr(
            embeddings.httpx,
            "Client",
            lambda **kw: real_client(transport=httpx.MockTransport(recorder), **kw),
        )
        embeddings.close_client()
        try:
            embeddings.embed_texts("a")
        finally:
            embeddings.close_client()
        assert recorder.requests[0].headers["x-bf-disable-content-logging"] == "true"


class TestIndexModelGuard:
    """Embedding with a model other than the index's must fail loudly, not degrade."""

    @pytest.fixture
    def index_is_bge_m3(self, monkeypatch):
        from juddges_search import embedding_guard

        monkeypatch.setattr(
            embedding_guard, "fetch_index_model", lambda: "tei/BAAI/bge-m3"
        )
        embedding_guard.reset_cache()

    HARRIER_ENV = {
        **GATEWAY_ENV,
        "EMBEDDING_MODEL": "tei-harrier/microsoft/harrier-oss-v1-0.6b",
    }

    async def test_app_provider_refuses_other_model(self, monkeypatch, index_is_bge_m3):
        from juddges_search.embedding_guard import EmbeddingModelMismatchError

        recorder = _Recorder()
        provider = _gateway_provider(recorder, monkeypatch, self.HARRIER_ENV)
        with pytest.raises(EmbeddingModelMismatchError):
            await provider.embed_texts(["a"])
        assert recorder.requests == []

    async def test_app_provider_allows_same_model(self, monkeypatch, index_is_bge_m3):
        provider = _gateway_provider(_Recorder(), monkeypatch)
        assert len(await provider.embed_texts(["a"])) == 1

    async def test_direct_tei_legacy_id_matches_bge_m3_index(
        self, monkeypatch, index_is_bge_m3
    ):
        with patch.dict(
            "os.environ", {"TEI_EMBEDDING_URL": "http://tei.local"}, clear=True
        ):
            provider = TEIEmbeddingProvider(_config())
        from juddges_search.embedding_guard import ensure_index_model_matches

        ensure_index_model_matches(provider.effective_model)

    async def test_override_allows_reindex(self, monkeypatch, index_is_bge_m3):
        env = {**self.HARRIER_ENV, "EMBEDDING_ALLOW_MODEL_MISMATCH": "true"}
        provider = _gateway_provider(_Recorder(), monkeypatch, env)
        assert len(await provider.embed_texts(["a"])) == 1

    async def test_generate_embedding_checks_before_cache(self, index_is_bge_m3):
        """A cached vector must not bypass the guard."""
        from juddges_search.embedding_guard import EmbeddingModelMismatchError

        from app.judgments_pkg import utils

        provider = AsyncMock()
        provider.config = _config()
        provider.effective_model = "tei-harrier/microsoft/harrier-oss-v1-0.6b"
        cache_get = AsyncMock(return_value=[0.1] * DIM)
        with (
            patch(
                "app.embedding_providers.get_embedding_provider", return_value=provider
            ),
            patch("app.embedding_cache.get", cache_get),
            pytest.raises(EmbeddingModelMismatchError),
        ):
            await utils.generate_embedding("q", is_query=True)
        cache_get.assert_not_awaited()

    def test_juddges_search_refuses_other_model(self, monkeypatch, index_is_bge_m3):
        from juddges_search import embeddings
        from juddges_search.embedding_guard import EmbeddingModelMismatchError

        for key, value in self.HARRIER_ENV.items():
            monkeypatch.setenv(key, value)
        recorder = _Recorder()
        real_client = httpx.Client
        monkeypatch.setattr(
            embeddings.httpx,
            "Client",
            lambda **kw: real_client(transport=httpx.MockTransport(recorder), **kw),
        )
        embeddings.close_client()
        try:
            with pytest.raises(EmbeddingModelMismatchError):
                embeddings.embed_texts("a")
        finally:
            embeddings.close_client()
        assert recorder.requests == []

    async def test_supabase_search_does_not_fall_back_silently(self):
        """The text-only fallback is for a broken embedder, not for a wrong model."""
        from juddges_search.embedding_guard import EmbeddingModelMismatchError

        from app.judgments_pkg import search

        with (
            patch(
                "app.services.search_cache.get_cached_embedding",
                AsyncMock(return_value=None),
            ),
            patch.object(
                search,
                "generate_embedding",
                AsyncMock(side_effect=EmbeddingModelMismatchError("mismatch")),
            ),
            pytest.raises(EmbeddingModelMismatchError),
        ):
            await search._generate_search_embedding("kredyt", 0.5)

    async def test_supabase_search_checks_before_query_cache(self, monkeypatch):
        """search_cache is keyed by query text only, so it must not answer first."""
        from juddges_search import embedding_guard
        from juddges_search.embedding_guard import EmbeddingModelMismatchError

        from app.judgments_pkg import search

        monkeypatch.setattr(
            embedding_guard, "fetch_index_model", lambda: "tei/BAAI/bge-m3"
        )
        embedding_guard.reset_cache()
        for key, value in self.HARRIER_ENV.items():
            monkeypatch.setenv(key, value)
        cached = AsyncMock(return_value=[0.1] * DIM)
        with (
            patch("app.services.search_cache.get_cached_embedding", cached),
            pytest.raises(EmbeddingModelMismatchError),
        ):
            await search._generate_search_embedding("kredyt", 0.5)
        cached.assert_not_awaited()

    async def test_meilisearch_hybrid_does_not_fall_back_silently(self):
        from juddges_search.embedding_guard import EmbeddingModelMismatchError

        from app.services import search as meili_search

        with (
            patch.object(
                meili_search,
                "embed_query",
                side_effect=EmbeddingModelMismatchError("mismatch"),
            ),
            pytest.raises(EmbeddingModelMismatchError),
        ):
            await meili_search.MeiliSearchService._embed_query("kredyt")

    async def test_meilisearch_hybrid_uses_query_prefix(self, monkeypatch):
        """Queries need EMBEDDING_QUERY_PREFIX for instruction-tuned models."""
        from app.services import search as meili_search

        seen = []
        monkeypatch.setattr(
            meili_search, "embed_query", lambda q: seen.append(q) or [0.0] * DIM
        )
        await meili_search.MeiliSearchService._embed_query("kredyt")
        assert seen == ["kredyt"]

    async def test_supabase_search_unconfigured_embedder_still_falls_back(self):
        """No embedder config is the old text-only fallback, not an error."""
        from app.judgments_pkg import search

        with (
            patch(
                "app.embedding_providers.get_embedding_provider",
                side_effect=ValueError("TEI_EMBEDDING_URL must be set"),
            ),
            patch(
                "app.services.search_cache.get_cached_embedding",
                AsyncMock(return_value=None),
            ),
            patch.object(
                search,
                "generate_embedding",
                AsyncMock(side_effect=ValueError("TEI_EMBEDDING_URL must be set")),
            ),
        ):
            vec, _, fell_back = await search._generate_search_embedding("kredyt", 0.5)
        assert vec is None and fell_back is True


class TestMismatchHandler:
    async def test_mismatch_maps_to_503_with_reason(self):
        from juddges_search.embedding_guard import EmbeddingModelMismatchError

        from app.embedding_providers import embedding_model_mismatch_handler

        response = await embedding_model_mismatch_handler(
            None, EmbeddingModelMismatchError("index tei/BAAI/bge-m3 vs harrier")
        )
        assert response.status_code == 503
        body = json.loads(response.body)
        assert body["error"] == "embedding_model_mismatch"
        assert "tei/BAAI/bge-m3" in body["detail"]

    def test_server_registers_the_handler(self):
        from juddges_search.embedding_guard import EmbeddingModelMismatchError

        from app.server import app

        assert EmbeddingModelMismatchError in app.exception_handlers
