"""
Security tests for app.api.schema_generator Bearer-JWT auth contract.

Covers:
  (a) both endpoints (/test, /simple) reject requests without a valid Bearer
      token with 401/403.
  (b) per-user isolation on /simple: two users sending the same client
      session_id each get their own generate_schema call.

Design notes
------------
* Auth is bypassed by overriding the JWT dependency so no real Supabase
  round-trip happens.
"""

from unittest.mock import MagicMock, patch

import pytest
from httpx import ASGITransport, AsyncClient

from app.core.auth_jwt import AuthenticatedUser
from app.core.auth_jwt import get_current_user as jwt_get_current_user
from app.server import app

pytestmark = [pytest.mark.anyio, pytest.mark.unit, pytest.mark.security]


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------


@pytest.fixture
def api_headers() -> dict[str, str]:
    """Minimal headers that satisfy the API-key middleware layer."""
    return {"X-API-Key": "test-api-key-12345"}


@pytest.fixture
def user_a() -> AuthenticatedUser:
    return AuthenticatedUser(
        user_data={
            "id": "user-aaa-111",
            "email": "user-a@example.com",
            "role": "authenticated",
        },
        access_token="token-a",
    )


@pytest.fixture
def user_b() -> AuthenticatedUser:
    return AuthenticatedUser(
        user_data={
            "id": "user-bbb-222",
            "email": "user-b@example.com",
            "role": "authenticated",
        },
        access_token="token-b",
    )


@pytest.fixture
async def client() -> AsyncClient:
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac


def _install_user(user: AuthenticatedUser) -> None:
    """Override JWT dep to return *user* without hitting Supabase."""

    async def _resolver() -> AuthenticatedUser:
        return user

    app.dependency_overrides[jwt_get_current_user] = _resolver


def _clear_user() -> None:
    app.dependency_overrides.pop(jwt_get_current_user, None)


# ---------------------------------------------------------------------------
# (a) Unauthenticated requests are rejected
# ---------------------------------------------------------------------------


class TestSchemaGeneratorRequiresAuth:
    """Both endpoints must return 401/403 when no Bearer token is supplied."""

    async def test_test_rejects_no_auth(
        self, client: AsyncClient, api_headers: dict[str, str]
    ) -> None:
        response = await client.post(
            "/schema-generator/test",
            json={
                "schema": {"type": "object", "properties": {}},
                "collection_id": "col-1",
                "document_ids": ["doc-1"],
            },
            headers=api_headers,
        )
        assert response.status_code in (401, 403), (
            f"/schema-generator/test accepted unauthenticated request; "
            f"got {response.status_code}"
        )

    async def test_simple_rejects_no_auth(
        self, client: AsyncClient, api_headers: dict[str, str]
    ) -> None:
        response = await client.post(
            "/schema-generator/simple",
            json={"message": "extract contract parties"},
            headers=api_headers,
        )
        assert response.status_code in (401, 403), (
            f"/schema-generator/simple accepted unauthenticated request; "
            f"got {response.status_code}"
        )

    async def test_simple_rejects_no_api_key_either(self, client: AsyncClient) -> None:
        """Even with a (fake) Bearer header, missing X-API-Key returns 401/403."""
        response = await client.post(
            "/schema-generator/simple",
            json={"message": "extract"},
            headers={"Authorization": "Bearer fake-token"},
        )
        # API-key middleware fires first; the exact code is 401 or 403.
        assert response.status_code in (401, 403)


# ---------------------------------------------------------------------------
# (b) Session isolation — user B cannot hijack user A's session
# ---------------------------------------------------------------------------


class TestSchemaGeneratorSessionIsolation:
    """
    /simple is stateless: a second user that submits the same *session_id*
    gets their own generate_schema call, never another user's result.
    """

    @patch("app.api.schema_generator.generate_schema")
    async def test_simple_user_a_sees_their_own_response(
        self,
        mock_gen: MagicMock,
        client: AsyncClient,
        api_headers: dict[str, str],
        user_a: AuthenticatedUser,
    ) -> None:
        mock_gen.return_value = {
            "schema": {
                "type": "object",
                "properties": {"field_a": {"type": "string"}},
            },
            "generated_prompt": "prompt for user A",
            "new_fields": ["field_a"],
            "existing_field_count": 0,
            "new_field_count": 1,
        }

        _install_user(user_a)
        try:
            response = await client.post(
                "/schema-generator/simple",
                json={
                    "message": "extract user A data",
                    "session_id": "shared-session-id",
                },
                headers={**api_headers, "Authorization": "Bearer token-a"},
            )
        finally:
            _clear_user()

        assert response.status_code == 200
        data = response.json()
        assert data["success"] is True
        assert "field_a" in data["new_fields"]

    @patch("app.api.schema_generator.generate_schema")
    async def test_simple_user_b_gets_their_own_call(
        self,
        mock_gen: MagicMock,
        client: AsyncClient,
        api_headers: dict[str, str],
        user_b: AuthenticatedUser,
    ) -> None:
        """User B uses the same session_id but gets a separate generate_schema call."""
        mock_gen.return_value = {
            "schema": {
                "type": "object",
                "properties": {"field_b": {"type": "string"}},
            },
            "generated_prompt": "prompt for user B",
            "new_fields": ["field_b"],
            "existing_field_count": 0,
            "new_field_count": 1,
        }

        _install_user(user_b)
        try:
            response = await client.post(
                "/schema-generator/simple",
                json={
                    "message": "extract user B data",
                    "session_id": "shared-session-id",
                },
                headers={**api_headers, "Authorization": "Bearer token-b"},
            )
        finally:
            _clear_user()

        assert response.status_code == 200
        data = response.json()
        assert data["success"] is True
        # User B's call returned user B's schema — not user A's cached agent
        assert "field_b" in data["new_fields"]
        # generate_schema was called (not served from user A's cached agent)
        mock_gen.assert_called_once()
