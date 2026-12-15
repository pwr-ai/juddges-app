"""SPIKE: OAuth 2.1 on /mcp behind MCP_OAUTH_ENABLED (default OFF).

Covers the three PoC pieces from docs/explanation/mcp-oauth-design.md:
the RFC 9728 metadata endpoint, the WWW-Authenticate challenge on 401, and
access-token validation in the transport. Tokens are signed with a throwaway
EC key; the JWKS fetch is replaced by a stub, so nothing touches the network.
"""

import time
from contextlib import asynccontextmanager
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import FastAPI
from fastapi.testclient import TestClient
from juddges_mcp import usage
from juddges_mcp.http import McpMount
from juddges_mcp.principal import reset_principal, set_principal

from app.core import auth_mcp_oauth as oauth
from app.mcp_oauth_metadata import router as metadata_router

RESOURCE = "https://api.example.test/mcp"
ISSUER = "https://project.supabase.example/auth/v1"
METADATA_URL = "https://api.example.test/.well-known/oauth-protected-resource/mcp"
PING = {"jsonrpc": "2.0", "method": "ping", "id": 1}

_PRIVATE_KEY = ec.generate_private_key(ec.SECP256R1())
_OTHER_KEY = ec.generate_private_key(ec.SECP256R1())


def _token(
    *,
    key=_PRIVATE_KEY,
    algorithm: str = "ES256",
    drop: tuple[str, ...] = (),
    **overrides,
) -> str:
    now = int(time.time())
    claims = {
        "iss": ISSUER,
        "aud": [RESOURCE, "authenticated"],
        "sub": "user-oauth-1",
        "email": "lawyer@example.test",
        "role": "authenticated",
        "client_id": "client-claude",
        "iat": now,
        "exp": now + 3600,
    }
    claims.update(overrides)
    for name in drop:
        claims.pop(name, None)
    return jwt.encode(claims, key, algorithm=algorithm)


@pytest.fixture
def oauth_on(monkeypatch):
    monkeypatch.setenv("MCP_OAUTH_ENABLED", "true")
    monkeypatch.setenv("MCP_OAUTH_RESOURCE", RESOURCE)
    monkeypatch.setenv("MCP_OAUTH_ISSUER", ISSUER)
    for name in (
        "MCP_OAUTH_AUDIENCE",
        "MCP_OAUTH_ALLOWED_CLIENT_IDS",
        "MCP_OAUTH_SCOPES_SUPPORTED",
        "MCP_OAUTH_JWKS_URL",
    ):
        monkeypatch.delenv(name, raising=False)
    return oauth.oauth_settings()


@pytest.fixture(autouse=True)
def oauth_off_by_default(monkeypatch):
    monkeypatch.delenv("MCP_OAUTH_ENABLED", raising=False)


@pytest.fixture(autouse=True)
def stub_jwks():
    """Serve the test key as the issuer's only JWKS entry."""
    client = MagicMock()
    client.get_signing_key_from_jwt.return_value = SimpleNamespace(
        key=_PRIVATE_KEY.public_key()
    )
    with patch.object(oauth, "_jwks_client", return_value=client):
        yield client


@pytest.fixture(autouse=True)
def _isolated_transport_state():
    from limits.storage import MemoryStorage
    from limits.strategies import MovingWindowRateLimiter
    from sse_starlette.sse import AppStatus

    AppStatus.should_exit_event = None
    with (
        patch("juddges_mcp.http.touch_key"),
        patch("app.mcp_rate_limit._limiter", MovingWindowRateLimiter(MemoryStorage())),
        patch(
            "app.rate_limiter._fallback_limiter",
            MovingWindowRateLimiter(MemoryStorage()),
        ),
    ):
        yield
    AppStatus.should_exit_event = None


@pytest.fixture
def client():
    mount = McpMount()

    @asynccontextmanager
    async def lifespan(_app):
        async with mount.lifespan():
            yield

    app = FastAPI(lifespan=lifespan)
    app.include_router(metadata_router)
    app.mount("/mcp", mount)
    with TestClient(app) as test_client:
        yield test_client


@pytest.mark.unit
class TestSettings:
    def test_off_by_default(self):
        assert oauth.oauth_settings() is None

    def test_flag_without_resource_stays_off(self, monkeypatch):
        monkeypatch.setenv("MCP_OAUTH_ENABLED", "true")
        monkeypatch.delenv("MCP_OAUTH_RESOURCE", raising=False)
        assert oauth.oauth_settings() is None

    def test_plain_http_resource_off_localhost_stays_off(self, monkeypatch):
        monkeypatch.setenv("MCP_OAUTH_ENABLED", "true")
        monkeypatch.setenv("MCP_OAUTH_RESOURCE", "http://api.example.test/mcp")
        monkeypatch.setenv("MCP_OAUTH_ISSUER", ISSUER)
        assert oauth.oauth_settings() is None

    def test_issuer_defaults_to_supabase_auth(self, monkeypatch):
        monkeypatch.setenv("MCP_OAUTH_ENABLED", "1")
        monkeypatch.setenv("MCP_OAUTH_RESOURCE", RESOURCE + "/")
        monkeypatch.delenv("MCP_OAUTH_ISSUER", raising=False)
        monkeypatch.setenv("SUPABASE_URL", "https://abc.supabase.co/")
        settings = oauth.oauth_settings()
        assert settings.issuer == "https://abc.supabase.co/auth/v1"
        assert (
            settings.jwks_url == "https://abc.supabase.co/auth/v1/.well-known/jwks.json"
        )
        # Trailing slash dropped (spec: prefer the form without it); the
        # audience defaults to the resource for RFC 8707 binding.
        assert settings.resource == RESOURCE
        assert settings.audience == RESOURCE

    def test_metadata_url_inserts_well_known_before_path(self):
        assert oauth.protected_resource_metadata_url(RESOURCE) == METADATA_URL
        assert (
            oauth.protected_resource_metadata_url("https://api.example.test")
            == "https://api.example.test/.well-known/oauth-protected-resource"
        )


@pytest.mark.unit
class TestProtectedResourceMetadata:
    def test_404_when_flag_off(self, client):
        response = client.get("/.well-known/oauth-protected-resource/mcp")
        assert response.status_code == 404

    @pytest.mark.parametrize(
        "path",
        [
            "/.well-known/oauth-protected-resource/mcp",
            "/.well-known/oauth-protected-resource",
        ],
    )
    def test_document_served_at_suffixed_and_root_paths(self, client, oauth_on, path):
        response = client.get(path)
        assert response.status_code == 200
        body = response.json()
        assert body["resource"] == RESOURCE
        assert body["authorization_servers"] == [ISSUER]
        assert body["bearer_methods_supported"] == ["header"]
        # Not advertised unless configured: Supabase rejects unknown scopes.
        assert "scopes_supported" not in body

    def test_other_resource_paths_are_404(self, client, oauth_on):
        response = client.get("/.well-known/oauth-protected-resource/other")
        assert response.status_code == 404

    def test_scopes_advertised_only_when_configured(
        self, client, oauth_on, monkeypatch
    ):
        monkeypatch.setenv("MCP_OAUTH_SCOPES_SUPPORTED", "search:read")
        body = client.get("/.well-known/oauth-protected-resource/mcp").json()
        assert body["scopes_supported"] == ["search:read"]


@pytest.mark.unit
class TestChallenge:
    def test_flag_off_keeps_plain_bearer(self, client):
        response = client.post("/mcp", json=PING)
        assert response.status_code == 401
        assert response.headers["www-authenticate"] == "Bearer"
        assert response.json() == {"error": "Invalid or missing MCP key"}

    def test_flag_on_points_at_metadata(self, client, oauth_on):
        response = client.post("/mcp", json=PING)
        assert response.status_code == 401
        assert (
            response.headers["www-authenticate"]
            == f'Bearer resource_metadata="{METADATA_URL}"'
        )

    def test_rejected_key_also_carries_pointer(self, client, oauth_on):
        with patch("juddges_mcp.http.resolve_mcp_principal", return_value=None):
            response = client.post(
                "/mcp", json=PING, headers={"Authorization": "Bearer jdg_mcp_bad"}
            )
        assert response.status_code == 401
        assert "resource_metadata=" in response.headers["www-authenticate"]


@pytest.mark.unit
class TestTokenValidation:
    def test_valid_token_resolves_to_user(self, oauth_on):
        user = oauth.resolve_oauth_principal(_token(), oauth_on)
        assert user is not None
        assert user.id == "user-oauth-1"
        assert user.mcp_auth_method == "oauth"
        assert user.mcp_oauth_client_id == "client-claude"
        assert user.mcp_scopes == ["search:read"]
        assert user.mcp_key_id is None
        assert user.raw_token == ""  # the bearer token is never kept

    @pytest.mark.parametrize(
        "token_kwargs",
        [
            pytest.param({"aud": "authenticated"}, id="audience-not-this-resource"),
            pytest.param({"iss": "https://evil.example/auth/v1"}, id="wrong-issuer"),
            pytest.param({"exp": int(time.time()) - 3600}, id="expired"),
            pytest.param({"drop": ("client_id",)}, id="first-party-session-token"),
            pytest.param({"drop": ("exp",)}, id="no-exp"),
            pytest.param({"role": "service_role"}, id="service-role"),
            pytest.param({"key": _OTHER_KEY}, id="signed-by-another-key"),
        ],
    )
    def test_rejections(self, oauth_on, token_kwargs):
        assert oauth.resolve_oauth_principal(_token(**token_kwargs), oauth_on) is None

    def test_symmetric_token_is_rejected(self, oauth_on, stub_jwks):
        # HS256 with a guessable secret: the algorithm allowlist must refuse it
        # before any key comparison.
        stub_jwks.get_signing_key_from_jwt.return_value = SimpleNamespace(key="s" * 32)
        token = _token(key="s" * 32, algorithm="HS256")
        assert oauth.resolve_oauth_principal(token, oauth_on) is None

    def test_client_allowlist(self, oauth_on, monkeypatch):
        monkeypatch.setenv("MCP_OAUTH_ALLOWED_CLIENT_IDS", "client-chatgpt, client-x")
        settings = oauth.oauth_settings()
        assert oauth.resolve_oauth_principal(_token(), settings) is None
        allowed = _token(client_id="client-chatgpt")
        assert oauth.resolve_oauth_principal(allowed, settings) is not None

    def test_jwks_outage_rejects_without_raising(self, oauth_on, stub_jwks):
        stub_jwks.get_signing_key_from_jwt.side_effect = jwt.PyJWKClientError("down")
        assert oauth.resolve_oauth_principal(_token(), oauth_on) is None

    def test_jwt_shape_check(self):
        assert oauth.looks_like_jwt(_token())
        assert not oauth.looks_like_jwt("jdg_mcp_abc")
        assert not oauth.looks_like_jwt("a..c")


@pytest.mark.unit
class TestTransport:
    def test_flag_off_never_validates_a_jwt(self, client):
        with patch("juddges_mcp.http.resolve_oauth_principal") as resolve:
            response = client.post(
                "/mcp", json=PING, headers={"Authorization": f"Bearer {_token()}"}
            )
        assert response.status_code == 401
        resolve.assert_not_called()

    def test_valid_token_binds_principal_and_charges_user_budget(
        self, client, oauth_on
    ):
        seen = {}

        def record(user):
            seen["bound"] = user
            return set_principal(user)

        with (
            patch("juddges_mcp.http.set_principal", side_effect=record),
            patch("juddges_mcp.http.enforce_mcp_rate_limit") as enforce,
            patch("juddges_mcp.http.resolve_mcp_principal") as key_resolver,
        ):
            client.post(
                "/mcp", json=PING, headers={"Authorization": f"Bearer {_token()}"}
            )
        assert seen["bound"].id == "user-oauth-1"
        enforce.assert_called_once_with("oauth-user:user-oauth-1")
        # Disjoint resolvers: a JWT never reaches the MCP-key lookup.
        key_resolver.assert_not_called()

    def test_invalid_token_is_401_invalid_token_and_charged_to_ip(
        self, client, oauth_on
    ):
        with patch("juddges_mcp.http.record_mcp_auth_failure") as record:
            response = client.post(
                "/mcp",
                json=PING,
                headers={"Authorization": f"Bearer {_token(aud='authenticated')}"},
            )
        assert response.status_code == 401
        challenge = response.headers["www-authenticate"]
        assert f'resource_metadata="{METADATA_URL}"' in challenge
        assert 'error="invalid_token"' in challenge
        record.assert_called_once()

    def test_mcp_key_path_unchanged_with_flag_on(self, client, oauth_on):
        principal = MagicMock(id="user-123", mcp_key_id="key-1", mcp_last_used_at=None)
        with (
            patch(
                "juddges_mcp.http.resolve_mcp_principal", return_value=principal
            ) as resolve,
            patch("juddges_mcp.http.resolve_oauth_principal") as oauth_resolver,
        ):
            client.post(
                "/mcp", json=PING, headers={"Authorization": "Bearer jdg_mcp_good"}
            )
        resolve.assert_called_once_with("jdg_mcp_good")
        oauth_resolver.assert_not_called()


@pytest.mark.unit
class TestUsageAttribution:
    def test_oauth_caller_is_labelled_with_client(self, oauth_on):
        user = oauth.resolve_oauth_principal(_token(), oauth_on)
        token = set_principal(user)
        try:
            assert usage._auth_properties() == {
                "auth_method": "oauth",
                "oauth_client_id": "client-claude",
            }
        finally:
            reset_principal(token)

    def test_key_caller_is_labelled_key(self):
        token = set_principal(SimpleNamespace(id="u", mcp_key_id="k"))
        try:
            assert usage._auth_properties() == {"auth_method": "key"}
        finally:
            reset_principal(token)
