"""
Read-only API endpoints describing the embedding model.

Provides:
- List the configured embedding models
- Get the active embedding model

There is deliberately no endpoint to switch or "test" models at runtime.
The ``judgments.embedding`` and ``document_chunks.embedding`` columns are
fixed at ``vector(1024)`` and hold BGE-M3 vectors; switching the query
model without re-embedding the corpus makes cosine similarity meaningless.
The model is chosen by ``EMBEDDING_MODEL_ID`` at deploy time.
"""

from fastapi import APIRouter
from pydantic import BaseModel

from app.embedding_providers import (
    get_default_model_id,
    get_model_config,
    list_available_models,
)

router = APIRouter(prefix="/embeddings", tags=["embeddings"])


class EmbeddingModelsResponse(BaseModel):
    """Response listing all available embedding models."""

    models: list[dict]
    active_model_id: str


@router.get(
    "/models",
    response_model=EmbeddingModelsResponse,
    summary="List available embedding models",
)
async def list_models():
    """List models for API-key-authenticated read-only callers."""
    models = list_available_models()
    active_id = get_default_model_id()
    return EmbeddingModelsResponse(models=models, active_model_id=active_id)


@router.get("/models/active", summary="Get the currently active embedding model")
async def get_active_model():
    """Get the active model for API-key-authenticated read-only callers."""
    model_id = get_default_model_id()
    config = get_model_config(model_id)
    return {
        "model_id": model_id,
        "provider": config.provider.value,
        "model_name": config.model_name,
        "dimensions": config.dimensions,
        "description": config.description,
    }
