"""Unit tests for the embeddings API endpoints.

Tests cover:
- GET /embeddings/models - list available models
- GET /embeddings/models/active - get active model
- The removed runtime model switch (POST /embeddings/models/active) and
  POST /embeddings/test stay removed: switching the query model is unsafe
  while the stored vectors are fixed at vector(1024) BGE-M3.
"""

from unittest.mock import patch

import pytest

from app.core.auth_jwt import AuthenticatedUser, get_current_user
from app.embedding_providers import EmbeddingModelConfig, EmbeddingProviderType
from app.embeddings_api import EmbeddingModelsResponse


@pytest.fixture
def admin_user_override():
    from app.server import app

    async def _admin_user():
        return AuthenticatedUser(
            {
                "id": "admin-1",
                "email": "admin@example.com",
                "role": "authenticated",
                "app_metadata": {"is_admin": True},
            },
            access_token="admin-token",
        )

    app.dependency_overrides[get_current_user] = _admin_user
    yield
    app.dependency_overrides.pop(get_current_user, None)


# ---------------------------------------------------------------------------
# Pydantic model validation tests
# ---------------------------------------------------------------------------


@pytest.mark.unit
class TestPydanticModels:
    """Validate request/response schema construction."""

    def test_embedding_models_response(self):
        resp = EmbeddingModelsResponse(
            models=[{"id": "m1", "provider": "tei"}],
            active_model_id="m1",
        )
        assert len(resp.models) == 1


# ---------------------------------------------------------------------------
# API endpoint tests (using the ASGI test client)
# ---------------------------------------------------------------------------


_FAKE_CONFIG = EmbeddingModelConfig(
    provider=EmbeddingProviderType.TEI,
    model_name="BAAI/bge-m3",
    dimensions=1024,
    description="Test model",
)


@pytest.mark.unit
class TestListModelsEndpoint:
    """GET /embeddings/models"""

    @patch(
        "app.embeddings_api.get_default_model_id",
        return_value="tei/bge-m3",
    )
    @patch(
        "app.embeddings_api.list_available_models",
        return_value=[
            {
                "id": "tei/bge-m3",
                "provider": "tei",
                "dimensions": 1024,
            },
        ],
    )
    async def test_list_models_success(
        self, mock_list, mock_default, client, valid_api_headers
    ):
        resp = await client.get("/embeddings/models", headers=valid_api_headers)
        assert resp.status_code == 200
        data = resp.json()
        assert "models" in data
        assert data["active_model_id"] == "tei/bge-m3"
        assert len(data["models"]) == 1

    @patch("app.embeddings_api.get_default_model_id", return_value="tei/bge-m3")
    @patch("app.embeddings_api.list_available_models", return_value=[])
    async def test_list_models_empty(
        self, mock_list, mock_default, client, valid_api_headers
    ):
        resp = await client.get("/embeddings/models", headers=valid_api_headers)
        assert resp.status_code == 200
        assert resp.json()["models"] == []

    async def test_list_models_requires_auth(self, client):
        """Request without API key should be rejected."""
        resp = await client.get("/embeddings/models")
        assert resp.status_code in (401, 403)


@pytest.mark.unit
class TestGetActiveModelEndpoint:
    """GET /embeddings/models/active"""

    @patch("app.embeddings_api.get_model_config", return_value=_FAKE_CONFIG)
    @patch(
        "app.embeddings_api.get_default_model_id",
        return_value="tei/bge-m3",
    )
    async def test_get_active_model(
        self, mock_default, mock_config, client, valid_api_headers
    ):
        resp = await client.get("/embeddings/models/active", headers=valid_api_headers)
        assert resp.status_code == 200
        data = resp.json()
        assert data["model_id"] == "tei/bge-m3"
        assert data["dimensions"] == 1024
        assert data["provider"] == "tei"

    async def test_get_active_model_requires_auth(self, client):
        resp = await client.get("/embeddings/models/active")
        assert resp.status_code in (401, 403)


@pytest.mark.unit
class TestRemovedWriteEndpoints:
    """The model switch and the test endpoint are gone for every caller."""

    async def test_set_active_model_is_not_routed(
        self, client, valid_api_headers, admin_user_override
    ):
        resp = await client.post(
            "/embeddings/models/active",
            json={"model_id": "tei/bge-m3"},
            headers={**valid_api_headers, "Authorization": "Bearer admin-token"},
        )
        assert resp.status_code == 405

    async def test_test_endpoint_is_not_routed(
        self, client, valid_api_headers, admin_user_override
    ):
        resp = await client.post(
            "/embeddings/test",
            json={"text": "hello"},
            headers={**valid_api_headers, "Authorization": "Bearer admin-token"},
        )
        assert resp.status_code == 404

    def test_openapi_exposes_only_read_operations(self):
        from app.server import app

        paths = app.openapi()["paths"]
        embedding_paths = {
            p: ops for p, ops in paths.items() if p.startswith("/embeddings")
        }
        assert set(embedding_paths) == {
            "/embeddings/models",
            "/embeddings/models/active",
        }
        for ops in embedding_paths.values():
            assert set(ops) == {"get"}
