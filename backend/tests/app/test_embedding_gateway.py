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
