"""
Unit tests for app.core.auth_jwt module.

Tests JWT authentication, admin client initialization, user authentication,
and authorization checks.
"""

import os
import time
from unittest.mock import MagicMock, patch

import jwt as pyjwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from jwt.algorithms import ECAlgorithm

from app.core.auth_jwt import (
    AuthenticatedUser,
    get_admin_supabase_client,
    get_current_user,
    get_optional_user,
    get_user_db_client,
    get_user_supabase_client,
    require_admin,
)

SUPABASE_URL = "https://test.supabase.co"
JWKS_ENV = {
    "SUPABASE_URL": SUPABASE_URL,
    "NEXT_PUBLIC_SUPABASE_ANON_KEY": "anon-key",
}


def _claims(exp_offset: int = 3600) -> dict:
    now = int(time.time())
    return {
        "sub": "user-abc",
        "role": "authenticated",
        "aud": "authenticated",
        "exp": now + exp_offset,
        "iat": now,
    }


def _hs256_token(secret: str = "unknown-secret-at-least-32-bytes-long") -> str:  # noqa: S107
    return pyjwt.encode(_claims(), secret, algorithm="HS256")


def _ec_jwk(private_key, kid: str) -> dict:
    jwk = ECAlgorithm.to_jwk(private_key.public_key(), as_dict=True)
    jwk.update({"kid": kid, "alg": "ES256", "use": "sig"})
    return jwk


@pytest.fixture(autouse=True)
def _reset_jwks_clients():
    import app.core.auth_jwt as mod

    mod._jwks_clients.clear()
    yield
    mod._jwks_clients.clear()


# ===== AuthenticatedUser model tests =====


@pytest.mark.unit
class TestAuthenticatedUser:
    """Tests for the AuthenticatedUser class."""

    def _make_user_data(self, **overrides):
        base = {
            "id": "user-123",
            "email": "user@example.com",
            "role": "authenticated",
            "aud": "authenticated",
            "exp": 9999999999,
            "iat": 1000000000,
            "sub": "user-123",
            "user_metadata": {"name": "Test User"},
            "app_metadata": {},
        }
        base.update(overrides)
        return base

    def test_basic_initialization(self):
        data = self._make_user_data()
        user = AuthenticatedUser(data, access_token="tok-abc")

        assert user.id == "user-123"
        assert user.email == "user@example.com"
        assert user.role == "authenticated"
        assert user.raw_token == "tok-abc"  # noqa: S105
        assert user.sub == "user-123"

    def test_defaults_for_missing_fields(self):
        user = AuthenticatedUser({"id": "x"}, access_token="t")
        assert user.role == "authenticated"
        assert user.aud == ""
        assert user.exp == 0
        assert user.iat == 0
        assert user.sub == "x"  # defaults to id
        assert user.user_metadata == {}
        assert user.app_metadata == {}

    def test_repr(self):
        data = self._make_user_data()
        user = AuthenticatedUser(data, access_token="t")
        r = repr(user)
        assert "user-123" in r
        assert "user@example.com" in r

    def test_has_role(self):
        data = self._make_user_data(role="service_role")
        user = AuthenticatedUser(data, access_token="t")
        assert user.has_role("service_role") is True
        assert user.has_role("authenticated") is False

    def test_is_admin_service_role(self):
        data = self._make_user_data(role="service_role")
        user = AuthenticatedUser(data, access_token="t")
        assert user.is_admin() is True

    def test_is_admin_app_metadata_flag(self):
        data = self._make_user_data(
            role="authenticated", app_metadata={"is_admin": True}
        )
        user = AuthenticatedUser(data, access_token="t")
        assert user.is_admin() is True

    def test_not_admin(self):
        data = self._make_user_data(role="authenticated", app_metadata={})
        user = AuthenticatedUser(data, access_token="t")
        assert user.is_admin() is False


# ===== get_admin_supabase_client tests =====


@pytest.mark.unit
class TestGetAdminSupabaseClient:
    def setup_method(self):
        # Reset the global singleton before each test
        import app.core.auth_jwt as mod

        mod._admin_supabase_client = None

    def teardown_method(self):
        # Reset after the last test too — otherwise the MagicMock cached by
        # `test_creates_client_once` leaks into unrelated tests (e.g.,
        # require_admin checks in test_authorization_boundaries.py see a mock
        # client and accept any auth).
        import app.core.auth_jwt as mod

        mod._admin_supabase_client = None

    def test_raises_when_env_vars_missing(self):
        with patch.dict(os.environ, {}, clear=True):
            # Remove the vars
            os.environ.pop("SUPABASE_URL", None)
            os.environ.pop("SUPABASE_SERVICE_ROLE_KEY", None)
            with pytest.raises(ValueError, match="SUPABASE_URL"):
                get_admin_supabase_client()

    @patch("app.core.auth_jwt.create_client")
    def test_creates_client_once(self, mock_create):
        mock_client = MagicMock()
        mock_create.return_value = mock_client

        with patch.dict(
            os.environ,
            {
                "SUPABASE_URL": "https://test.supabase.co",
                "SUPABASE_SERVICE_ROLE_KEY": "svc-key",
            },
        ):
            result1 = get_admin_supabase_client()
            result2 = get_admin_supabase_client()

        # Should only create once (singleton)
        assert mock_create.call_count == 1
        assert result1 is result2


# ===== get_user_supabase_client tests =====


@pytest.mark.unit
class TestGetUserSupabaseClient:
    def test_raises_when_env_vars_missing(self):
        with patch.dict(os.environ, {}, clear=True):
            os.environ.pop("SUPABASE_URL", None)
            os.environ.pop("NEXT_PUBLIC_SUPABASE_ANON_KEY", None)
            with pytest.raises(ValueError, match="SUPABASE_URL"):
                get_user_supabase_client("some-token")

    @patch("app.core.auth_jwt.create_client")
    def test_creates_client_with_token(self, mock_create):
        mock_client = MagicMock()
        mock_create.return_value = mock_client

        env = {
            "SUPABASE_URL": "https://test.supabase.co",
            "NEXT_PUBLIC_SUPABASE_ANON_KEY": "anon-key",
        }
        with patch.dict(os.environ, env):
            os.environ.pop("SUPABASE_JWT_SECRET", None)
            token = _hs256_token()
            result = get_user_supabase_client(token)

        mock_client.auth.set_session.assert_called_once_with(token, "")
        assert result is mock_client

    @patch("app.core.auth_jwt.create_client")
    def test_passes_refresh_token_when_provided(self, mock_create):
        mock_client = MagicMock()
        mock_create.return_value = mock_client

        env = {
            "SUPABASE_URL": "https://test.supabase.co",
            "NEXT_PUBLIC_SUPABASE_ANON_KEY": "anon-key",
        }
        with patch.dict(os.environ, env):
            os.environ.pop("SUPABASE_JWT_SECRET", None)
            token = _hs256_token()
            result = get_user_supabase_client(token, refresh_token="ref-tok")

        mock_client.auth.set_session.assert_called_once_with(token, "ref-tok")
        assert result is mock_client

    def test_secret_unset_skips_verification_and_does_not_raise(self):
        """When SUPABASE_JWT_SECRET is absent, verification is skipped — no exception."""
        import app.core.auth_jwt as mod

        env = {
            "SUPABASE_URL": "https://test.supabase.co",
            "NEXT_PUBLIC_SUPABASE_ANON_KEY": "anon-key",
        }
        with (
            patch.dict(os.environ, env),
            patch.object(mod, "create_client", return_value=MagicMock()),
        ):
            os.environ.pop("SUPABASE_JWT_SECRET", None)
            # Signed with a key the backend does not know — must NOT raise
            # when the secret is unset (HS256 is only verified with a secret).
            get_user_supabase_client(_hs256_token())  # should not raise

    def test_secret_empty_string_skips_verification(self):
        """An empty-string SUPABASE_JWT_SECRET must skip verification (truthiness
        guard), not 401 every valid token with an empty signing key."""
        import app.core.auth_jwt as mod

        env = {
            "SUPABASE_URL": "https://test.supabase.co",
            "NEXT_PUBLIC_SUPABASE_ANON_KEY": "anon-key",
            "SUPABASE_JWT_SECRET": "",
        }
        with (
            patch.dict(os.environ, env),
            patch.object(mod, "create_client", return_value=MagicMock()),
        ):
            # Empty secret must behave like "unset" — no signature check, no raise.
            get_user_supabase_client(_hs256_token())  # should not raise

    def test_secret_set_valid_token_succeeds(self):
        """When SUPABASE_JWT_SECRET is set and token is valid, client is returned."""
        import time

        import jwt as pyjwt

        import app.core.auth_jwt as mod

        secret = "test-secret-for-unit-tests"  # noqa: S105
        payload = {
            "sub": "user-abc",
            "role": "authenticated",
            "aud": "authenticated",
            "exp": int(time.time()) + 3600,
            "iat": int(time.time()),
        }
        token = pyjwt.encode(payload, secret, algorithm="HS256")

        env = {
            "SUPABASE_URL": "https://test.supabase.co",
            "NEXT_PUBLIC_SUPABASE_ANON_KEY": "anon-key",
            "SUPABASE_JWT_SECRET": secret,
        }
        mock_client = MagicMock()
        with (
            patch.dict(os.environ, env),
            patch.object(mod, "create_client", return_value=mock_client),
        ):
            result = get_user_supabase_client(token)

        assert result is mock_client

    def test_secret_set_invalid_token_raises_401(self):
        """When SUPABASE_JWT_SECRET is set and signature is wrong, raises HTTP 401."""
        import time

        import jwt as pyjwt

        import app.core.auth_jwt as mod

        real_secret = "real-secret"  # noqa: S105
        wrong_secret = "wrong-secret"  # noqa: S105
        payload = {
            "sub": "user-abc",
            "role": "authenticated",
            "aud": "authenticated",
            "exp": int(time.time()) + 3600,
            "iat": int(time.time()),
        }
        # Sign with real_secret but verify against wrong_secret — should fail
        token = pyjwt.encode(payload, real_secret, algorithm="HS256")

        env = {
            "SUPABASE_URL": "https://test.supabase.co",
            "NEXT_PUBLIC_SUPABASE_ANON_KEY": "anon-key",
            "SUPABASE_JWT_SECRET": wrong_secret,
        }
        with (
            patch.dict(os.environ, env),
            patch.object(mod, "create_client", return_value=MagicMock()),
            pytest.raises(HTTPException) as exc_info,
        ):
            get_user_supabase_client(token)

        assert exc_info.value.status_code == 401
        assert "Invalid token signature" in exc_info.value.detail

    def test_secret_set_expired_token_raises_401(self):
        """When SUPABASE_JWT_SECRET is set and token is expired, raises HTTP 401."""
        import time

        import jwt as pyjwt

        import app.core.auth_jwt as mod

        secret = "test-secret-for-unit-tests"  # noqa: S105
        payload = {
            "sub": "user-abc",
            "role": "authenticated",
            "aud": "authenticated",
            "exp": int(time.time()) - 3600,  # expired 1 hour ago
            "iat": int(time.time()) - 7200,
        }
        token = pyjwt.encode(payload, secret, algorithm="HS256")

        env = {
            "SUPABASE_URL": "https://test.supabase.co",
            "NEXT_PUBLIC_SUPABASE_ANON_KEY": "anon-key",
            "SUPABASE_JWT_SECRET": secret,
        }
        with (
            patch.dict(os.environ, env),
            patch.object(mod, "create_client", return_value=MagicMock()),
            pytest.raises(HTTPException) as exc_info,
        ):
            get_user_supabase_client(token)

        assert exc_info.value.status_code == 401
        assert "Invalid token signature" in exc_info.value.detail


# ===== JWKS (asymmetric) verification tests =====


@pytest.mark.unit
class TestJwksVerification:
    """ES256 tokens (Supabase JWT Signing Keys) are verified against JWKS."""

    def _call(self, token: str, jwks: dict | Exception):
        import app.core.auth_jwt as mod

        fetch = (
            patch.object(pyjwt.PyJWKClient, "fetch_data", side_effect=jwks)
            if isinstance(jwks, Exception)
            else patch.object(pyjwt.PyJWKClient, "fetch_data", return_value=jwks)
        )
        mock_client = MagicMock()
        with (
            patch.dict(os.environ, JWKS_ENV),
            patch.object(mod, "create_client", return_value=mock_client),
            fetch as mock_fetch,
        ):
            os.environ.pop("SUPABASE_JWT_SECRET", None)
            return get_user_supabase_client(token), mock_client, mock_fetch

    def test_valid_es256_token_succeeds(self):
        key = ec.generate_private_key(ec.SECP256R1())
        token = pyjwt.encode(
            _claims(), key, algorithm="ES256", headers={"kid": "kid-1"}
        )

        result, mock_client, mock_fetch = self._call(
            token, {"keys": [_ec_jwk(key, "kid-1")]}
        )

        assert result is mock_client
        mock_fetch.assert_called_once()

    def test_jwks_url_is_derived_from_supabase_url(self):
        import app.core.auth_jwt as mod

        client = mod._get_jwks_client(SUPABASE_URL + "/")
        assert client.uri == f"{SUPABASE_URL}/auth/v1/.well-known/jwks.json"
        assert mod._get_jwks_client(SUPABASE_URL + "/") is client

    def test_es256_token_signed_with_other_key_raises_401(self):
        published = ec.generate_private_key(ec.SECP256R1())
        attacker = ec.generate_private_key(ec.SECP256R1())
        token = pyjwt.encode(
            _claims(), attacker, algorithm="ES256", headers={"kid": "kid-1"}
        )

        with pytest.raises(HTTPException) as exc_info:
            self._call(token, {"keys": [_ec_jwk(published, "kid-1")]})

        assert exc_info.value.status_code == 401
        assert exc_info.value.detail == "Invalid token signature"

    def test_unknown_kid_raises_401(self):
        key = ec.generate_private_key(ec.SECP256R1())
        token = pyjwt.encode(
            _claims(), key, algorithm="ES256", headers={"kid": "rotated-away"}
        )

        with pytest.raises(HTTPException) as exc_info:
            self._call(token, {"keys": [_ec_jwk(key, "kid-1")]})

        assert exc_info.value.status_code == 401

    def test_expired_es256_token_raises_401(self):
        key = ec.generate_private_key(ec.SECP256R1())
        token = pyjwt.encode(
            _claims(exp_offset=-3600), key, algorithm="ES256", headers={"kid": "k"}
        )

        with pytest.raises(HTTPException) as exc_info:
            self._call(token, {"keys": [_ec_jwk(key, "k")]})

        assert exc_info.value.status_code == 401

    def test_wrong_audience_raises_401(self):
        key = ec.generate_private_key(ec.SECP256R1())
        claims = _claims() | {"aud": "anon"}
        token = pyjwt.encode(claims, key, algorithm="ES256", headers={"kid": "k"})

        with pytest.raises(HTTPException) as exc_info:
            self._call(token, {"keys": [_ec_jwk(key, "k")]})

        assert exc_info.value.status_code == 401

    def test_jwks_unreachable_falls_back_to_upstream_validation(self):
        """A JWKS outage must not become a login outage: Supabase Auth already
        validated the token in get_current_user()."""
        key = ec.generate_private_key(ec.SECP256R1())
        token = pyjwt.encode(_claims(), key, algorithm="ES256", headers={"kid": "k"})

        result, mock_client, _ = self._call(
            token, pyjwt.PyJWKClientConnectionError("connection refused")
        )

        assert result is mock_client

    def test_alg_none_raises_401(self):
        token = pyjwt.encode(_claims(), None, algorithm="none")

        with pytest.raises(HTTPException) as exc_info:
            self._call(token, {"keys": []})

        assert exc_info.value.status_code == 401

    def test_malformed_token_raises_401(self):
        with pytest.raises(HTTPException) as exc_info:
            self._call("not-a-real-jwt", {"keys": []})

        assert exc_info.value.status_code == 401


# ===== get_current_user tests =====


@pytest.mark.unit
class TestGetCurrentUser:
    async def test_rejects_empty_token(self):
        creds = HTTPAuthorizationCredentials(scheme="Bearer", credentials="")
        with pytest.raises(HTTPException) as exc_info:
            await get_current_user(creds)
        assert exc_info.value.status_code == 401

    @patch("app.core.auth_jwt.get_admin_supabase_client")
    async def test_rejects_invalid_token(self, mock_get_client):
        mock_client = MagicMock()
        mock_client.auth.get_user.return_value = None
        mock_get_client.return_value = mock_client

        creds = HTTPAuthorizationCredentials(scheme="Bearer", credentials="bad-token")
        with pytest.raises(HTTPException) as exc_info:
            await get_current_user(creds)
        assert exc_info.value.status_code == 401

    @patch("app.core.auth_jwt.get_admin_supabase_client")
    async def test_rejects_when_user_response_has_no_user(self, mock_get_client):
        mock_response = MagicMock()
        mock_response.user = None
        mock_client = MagicMock()
        mock_client.auth.get_user.return_value = mock_response
        mock_get_client.return_value = mock_client

        creds = HTTPAuthorizationCredentials(scheme="Bearer", credentials="tok")
        with pytest.raises(HTTPException) as exc_info:
            await get_current_user(creds)
        assert exc_info.value.status_code == 401

    @patch("app.core.auth_jwt.get_admin_supabase_client")
    async def test_success_with_model_dump(self, mock_get_client):
        mock_user = MagicMock()
        mock_user.model_dump.return_value = {
            "id": "u1",
            "email": "a@b.com",
            "role": "authenticated",
        }
        mock_response = MagicMock()
        mock_response.user = mock_user
        mock_client = MagicMock()
        mock_client.auth.get_user.return_value = mock_response
        mock_get_client.return_value = mock_client

        creds = HTTPAuthorizationCredentials(scheme="Bearer", credentials="valid-tok")
        result = await get_current_user(creds)
        assert result.id == "u1"
        assert result.email == "a@b.com"

    @patch("app.core.auth_jwt.get_admin_supabase_client")
    async def test_wraps_unexpected_exceptions(self, mock_get_client):
        mock_client = MagicMock()
        mock_client.auth.get_user.side_effect = RuntimeError("network down")
        mock_get_client.return_value = mock_client

        creds = HTTPAuthorizationCredentials(scheme="Bearer", credentials="tok")
        with pytest.raises(HTTPException) as exc_info:
            await get_current_user(creds)
        assert exc_info.value.status_code == 401
        assert exc_info.value.detail == "Failed to authenticate"
        assert "network down" not in str(exc_info.value.detail)


# ===== get_optional_user tests =====


@pytest.mark.unit
class TestGetOptionalUser:
    async def test_returns_none_without_credentials(self):
        result = await get_optional_user(None)
        assert result is None

    @patch("app.core.auth_jwt.get_admin_supabase_client")
    async def test_returns_none_on_invalid_token(self, mock_get_client):
        mock_client = MagicMock()
        mock_client.auth.get_user.return_value = None
        mock_get_client.return_value = mock_client

        creds = HTTPAuthorizationCredentials(scheme="Bearer", credentials="bad")
        result = await get_optional_user(creds)
        assert result is None


# ===== require_admin tests =====


@pytest.mark.unit
class TestRequireAdmin:
    async def test_allows_admin_user(self):
        user = AuthenticatedUser(
            {"id": "a1", "email": "admin@test.com", "role": "service_role"},
            access_token="t",
        )
        result = await require_admin(user)
        assert result is user

    async def test_rejects_non_admin(self):
        user = AuthenticatedUser(
            {"id": "u1", "email": "user@test.com", "role": "authenticated"},
            access_token="t",
        )
        with pytest.raises(HTTPException) as exc_info:
            await require_admin(user)
        assert exc_info.value.status_code == 403


# ===== get_user_db_client tests =====


@pytest.mark.unit
class TestGetUserDbClient:
    @patch("app.core.auth_jwt.get_user_supabase_client")
    def test_delegates_to_get_user_supabase_client(self, mock_get):
        mock_client = MagicMock()
        mock_get.return_value = mock_client

        user = AuthenticatedUser(
            {"id": "u1", "email": "a@b.com"}, access_token="my-tok"
        )
        result = get_user_db_client(user)
        mock_get.assert_called_once_with("my-tok")
        assert result is mock_client
