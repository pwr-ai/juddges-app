"""
Embedding provider for legal document search.

This codebase standardizes on BAAI/bge-m3 (1024-dim) served via a remote
Text Embeddings Inference (TEI) server. All other providers (OpenAI,
Cohere, local FlagEmbedding, SentenceTransformer) have been removed so
the backend container stays light and search queries always share the
same vector space as the ingested corpus in Supabase.

Two transports reach the TEI server:

* Gateway (preferred): when EMBEDDING_API_BASE_URL is set, requests go to an
  OpenAI-compatible ``/embeddings`` endpoint (the homelab Bifrost gateway)
  with ``model=EMBEDDING_MODEL`` (e.g. ``tei/BAAI/bge-m3``) and
  ``Authorization: Bearer $EMBEDDING_API_KEY``. Switching the model is one
  env change, but a model with a different vector space needs the corpus
  re-embedded first.
* Direct TEI (fallback): native ``/embed`` on TEI_EMBEDDING_URL.

Every request first checks the configured model against the model the index
was built with (juddges_search.embedding_guard) and raises
EmbeddingModelMismatchError on a mismatch. Gateway requests carry
``x-bf-disable-content-logging: true`` so Bifrost keeps texts and vectors out
of its log store.
"""

import os
from abc import ABC, abstractmethod
from enum import Enum

from juddges_search.embedding_guard import (
    EmbeddingModelMismatchError,
    ensure_index_model_matches,
)
from juddges_search.embeddings import GATEWAY_HEADERS
from loguru import logger
from pydantic import BaseModel, Field


class EmbeddingProviderType(str, Enum):
    """Supported embedding provider types."""

    TEI = "tei"


class EmbeddingModelConfig(BaseModel):
    """Configuration for an embedding model."""

    provider: EmbeddingProviderType = Field(description="Embedding provider type")
    model_name: str = Field(description="Model identifier (e.g., 'BAAI/bge-m3')")
    dimensions: int = Field(description="Output embedding dimensions")
    max_input_length: int = Field(
        default=8192, description="Maximum input text length in characters"
    )
    description: str = Field(default="", description="Human-readable description")
    is_default: bool = Field(
        default=False, description="Whether this is the default model"
    )


AVAILABLE_MODELS: dict[str, EmbeddingModelConfig] = {
    "tei/bge-m3": EmbeddingModelConfig(
        provider=EmbeddingProviderType.TEI,
        model_name="BAAI/bge-m3",
        dimensions=1024,
        max_input_length=8192,
        description="BGE-M3 via remote Text Embeddings Inference server - 1024-dim multilingual dense embeddings",
        is_default=True,
    ),
}


class BaseEmbeddingProvider(ABC):
    """Abstract base class for embedding providers."""

    def __init__(self, config: EmbeddingModelConfig):
        self.config = config

    @abstractmethod
    async def embed_text(self, text: str) -> list[float]:
        """Generate embedding for a single text."""
        ...

    @abstractmethod
    async def embed_texts(self, texts: list[str]) -> list[list[float]]:
        """Generate embeddings for multiple texts."""
        ...

    @property
    def effective_model(self) -> str:
        """Identifier of the model that actually produces the vectors.

        Used as the embedding-cache namespace so a model switch never
        serves vectors from the previous model.
        """
        return self.config.model_name

    async def embed_query(self, text: str) -> list[float]:
        """Embed a search query, prepending EMBEDDING_QUERY_PREFIX.

        Instruction-tuned embedders (e.g. harrier-oss-v1) expect an
        instruction before queries but not before documents. Empty by
        default, which is right for BGE-M3.
        """
        return await self.embed_text(query_prefix() + text)

    def _truncate_text(self, text: str) -> str:
        """Truncate text to max input length (character-based)."""
        if len(text) > self.config.max_input_length:
            logger.warning(
                f"{self.__class__.__name__}: truncating input "
                f"{len(text)} → {self.config.max_input_length} chars "
                f"(model={self.config.model_name})"
            )
            return text[: self.config.max_input_length]
        return text


DEFAULT_GATEWAY_MODEL = "tei/BAAI/bge-m3"


def gateway_base_url() -> str:
    """OpenAI-compatible embeddings base URL (e.g. Bifrost ``.../v1``), or ''."""
    return (os.getenv("EMBEDDING_API_BASE_URL") or "").strip().rstrip("/")


LEGACY_MODEL_NAME = "BAAI/bge-m3"


def gateway_model() -> str:
    """Gateway model id with provider prefix, e.g. ``tei/BAAI/bge-m3``.

    The bare legacy value ``BAAI/bge-m3`` (EMBEDDING_MODEL before the gateway
    existed) maps to ``tei/BAAI/bge-m3`` so an old .env keeps working.
    """
    model = (os.getenv("EMBEDDING_MODEL") or "").strip() or DEFAULT_GATEWAY_MODEL
    if model == LEGACY_MODEL_NAME:
        logger.warning(
            f"EMBEDDING_MODEL={LEGACY_MODEL_NAME} has no gateway provider prefix; "
            f"using {DEFAULT_GATEWAY_MODEL}"
        )
        return DEFAULT_GATEWAY_MODEL
    return model


def query_prefix() -> str:
    """Instruction prepended to search queries only (EMBEDDING_QUERY_PREFIX)."""
    return os.getenv("EMBEDDING_QUERY_PREFIX", "")


def parse_openai_embeddings(body: dict) -> list[list[float]]:
    """Return vectors from an OpenAI ``/embeddings`` response in input order."""
    rows = sorted(body.get("data") or [], key=lambda row: row["index"])
    return [row["embedding"] for row in rows]


class TEIEmbeddingProvider(BaseEmbeddingProvider):
    """HTTP client for a remote Text Embeddings Inference (TEI) server.

    TEI (https://github.com/huggingface/text-embeddings-inference) hosts models
    like BAAI/bge-m3 behind a simple HTTP API. Keeps the backend container
    lightweight (no local model, no FlagEmbedding) and lets several services
    share one warm GPU-backed embedder.

    URL comes from EMBEDDING_API_BASE_URL (OpenAI-compatible gateway such as
    Bifrost, preferred), else TEI_EMBEDDING_URL (direct TEI) or
    TRANSFORMERS_INFERENCE_URL (legacy fallback). TLS verification is controlled by TEI_VERIFY_SSL
    (default true; set to false for internal CAs / self-signed dev hosts).
    """

    def __init__(self, config: EmbeddingModelConfig):
        super().__init__(config)
        self._model_id = "tei/bge-m3"
        self._gateway_url = gateway_base_url()
        self._api_key = os.getenv("EMBEDDING_API_KEY", "")
        self._gateway_model = gateway_model()
        self._base_url = (
            self._gateway_url
            or os.getenv("TEI_EMBEDDING_URL")
            or os.getenv("TRANSFORMERS_INFERENCE_URL")
            or ""
        ).rstrip("/")
        if not self._base_url:
            raise ValueError(
                "EMBEDDING_API_BASE_URL (gateway) or TEI_EMBEDDING_URL "
                "(or legacy TRANSFORMERS_INFERENCE_URL) must be set to use "
                "the TEI embedding provider"
            )
        self._timeout = float(os.getenv("TEI_TIMEOUT_SECONDS", "10"))
        self._verify_ssl = os.getenv("TEI_VERIFY_SSL", "true").lower() not in (
            "false",
            "0",
            "no",
        )
        self._client = None
        transport = (
            f"gateway model={self._gateway_model}"
            if self.uses_gateway
            else "direct TEI"
        )
        logger.info(
            f"TEI provider configured: {self._base_url} ({transport}, "
            f"dim={config.dimensions}, verify_ssl={self._verify_ssl})"
        )

    @property
    def uses_gateway(self) -> bool:
        return bool(self._gateway_url)

    @property
    def effective_model(self) -> str:
        return self._gateway_model if self.uses_gateway else self._model_id

    def _get_client(self):
        import httpx

        if self._client is None:
            headers = {}
            if self.uses_gateway:
                headers.update(GATEWAY_HEADERS)
                if self._api_key:
                    headers["Authorization"] = f"Bearer {self._api_key}"
            self._client = httpx.AsyncClient(
                base_url=self._base_url,
                timeout=self._timeout,
                verify=self._verify_ssl,
                headers=headers,
            )
        return self._client

    async def aclose(self) -> None:
        """Close the cached httpx client (call on application shutdown)."""
        if self._client is not None:
            await self._client.aclose()
            self._client = None

    async def embed_text(self, text: str) -> list[float]:
        result = await self.embed_texts([text])
        return result[0]

    async def embed_texts(self, texts: list[str]) -> list[list[float]]:
        ensure_index_model_matches(self.effective_model)
        texts = [self._truncate_text(t) for t in texts]
        client = self._get_client()
        if self.uses_gateway:
            response = await client.post(
                "/embeddings",
                json={
                    "model": self._gateway_model,
                    "input": texts,
                    "encoding_format": "float",
                },
            )
            response.raise_for_status()
            data = parse_openai_embeddings(response.json())
        else:
            payload = {"inputs": texts if len(texts) > 1 else texts[0]}
            response = await client.post("/embed", json=payload)
            response.raise_for_status()
            data = response.json()
            # TEI returns [[...]] for both single and batch; normalize defensively.
            if data and isinstance(data[0], float):
                data = [data]
        for row in data:
            if len(row) != self.config.dimensions:
                raise ValueError(
                    f"TEI returned dim={len(row)}, expected {self.config.dimensions}"
                )
        return data


_PROVIDER_CLASSES = {
    EmbeddingProviderType.TEI: TEIEmbeddingProvider,
}

# Singleton provider cache
_active_provider: BaseEmbeddingProvider | None = None
_active_model_id: str | None = None


def get_model_config(model_id: str) -> EmbeddingModelConfig:
    """Get configuration for a specific model."""
    if model_id not in AVAILABLE_MODELS:
        raise ValueError(
            f"Unknown model: {model_id}. Available: {list(AVAILABLE_MODELS.keys())}"
        )
    return AVAILABLE_MODELS[model_id]


def get_default_model_id() -> str:
    """Get the ID of the default embedding model."""
    active_model = os.getenv("EMBEDDING_MODEL_ID", "")
    if active_model and active_model in AVAILABLE_MODELS:
        return active_model

    for model_id, config in AVAILABLE_MODELS.items():
        if config.is_default:
            return model_id
    return "tei/bge-m3"


def get_embedding_provider(model_id: str | None = None) -> BaseEmbeddingProvider:
    """Get the embedding provider for a given model (or the default).

    Uses a singleton pattern - the provider is cached and reused.
    """
    global _active_provider, _active_model_id

    if model_id is None:
        model_id = get_default_model_id()

    if _active_provider is not None and _active_model_id == model_id:
        return _active_provider

    config = get_model_config(model_id)
    provider_class = _PROVIDER_CLASSES.get(config.provider)
    if provider_class is None:
        raise ValueError(f"No provider implementation for: {config.provider}")

    logger.info(f"Initializing embedding provider: {model_id} ({config.provider})")
    _active_provider = provider_class(config)
    _active_model_id = model_id
    return _active_provider


def list_available_models() -> list[dict]:
    """List all available embedding models with their configurations."""
    default_model_id = get_default_model_id()
    models = []
    for model_id, config in AVAILABLE_MODELS.items():
        model_dict = config.model_dump()
        model_dict["id"] = model_id
        model_dict["is_active"] = model_id == default_model_id
        # Direct TEI needs no key; the gateway needs EMBEDDING_API_KEY.
        model_dict["api_key_configured"] = not gateway_base_url() or bool(
            os.getenv("EMBEDDING_API_KEY")
        )
        models.append(model_dict)
    return models


async def close_active_provider() -> None:
    """Close the cached embedding provider's httpx client, if any.

    Intended for the FastAPI lifespan shutdown hook so the reused TEI
    connection pool is released cleanly on exit.
    """
    global _active_provider, _active_model_id
    if _active_provider is not None and hasattr(_active_provider, "aclose"):
        try:
            await _active_provider.aclose()
        except Exception as e:  # shutdown best-effort
            logger.warning(f"Error closing embedding provider client: {e}")
    _active_provider = None
    _active_model_id = None


def set_active_model(model_id: str) -> EmbeddingModelConfig:
    """Set the active embedding model. Returns the model config."""
    global _active_provider, _active_model_id

    config = get_model_config(model_id)

    _active_provider = None
    _active_model_id = None
    os.environ["EMBEDDING_MODEL_ID"] = model_id

    logger.info(f"Active embedding model set to: {model_id}")
    return config


async def embedding_model_mismatch_handler(request, exc: EmbeddingModelMismatchError):
    """Answer 503 with the reason when the embedding model does not match the index.

    Registered on the FastAPI app. A wrong model is a deployment error: the
    caller gets an explicit failure instead of keyword-only results that look
    like a working semantic search.
    """
    from fastapi.responses import JSONResponse

    return JSONResponse(
        status_code=503,
        content={"error": "embedding_model_mismatch", "detail": str(exc)},
    )
