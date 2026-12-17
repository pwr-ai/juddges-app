"""
Pytest fixtures for FastAPI integration tests.
"""

import os
from collections.abc import AsyncGenerator
from typing import Any

import pytest
from httpx import ASGITransport, AsyncClient

# Set test environment variables before importing app.
# BACKEND_API_KEY must be deterministic for auth tests because app auth caches it at import time.
os.environ["BACKEND_API_KEY"] = "test-api-key-12345"
os.environ.setdefault("SUPABASE_URL", "http://test-supabase.local")
os.environ.setdefault("NEXT_PUBLIC_SUPABASE_URL", "http://test-supabase.local")
os.environ.setdefault("NEXT_PUBLIC_SUPABASE_URL", "http://test-supabase.local")
os.environ.setdefault("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key")
os.environ.setdefault("SUPABASE_ANON_KEY", "test-anon-key")
os.environ.setdefault("OPENAI_API_KEY", "test-openai-key")
os.environ.setdefault("DATABASE_URL", "postgresql://test:test@localhost:5432/test")
os.environ.setdefault("REDIS_HOST", "localhost")
os.environ.setdefault("REDIS_PORT", "6379")
# Unit tests run without a Redis server. Left to derive its storage from
# REDIS_HOST, the SlowAPI limiter marks the backend dead on the first request
# and silently swaps every per-route limit for the in-memory *fallback* limits,
# so a test that enables the limiter would assert against DEFAULT_RATE_LIMITS
# rather than the route's own. Pinning memory:// keeps the configured limit the
# one under test.
os.environ.setdefault("RATE_LIMIT_STORAGE_URI", "memory://")

from app.auth import verify_api_key
from app.core.auth_jwt import AuthenticatedUser
from app.core.auth_jwt import get_current_user as jwt_get_current_user
from app.server import app


def _install_jwt_user_override(user_id: str) -> None:
    """Override the Supabase Bearer dep (``app.core.auth_jwt.get_current_user``)
    for tests that do not carry a real Supabase JWT.

    Routers migrated to Bearer JWT (/collections, /extractions,
    /publications) all resolve through this single dependency, so one override
    covers them all.
    """

    async def _resolver() -> AuthenticatedUser:
        return AuthenticatedUser(
            user_data={
                "id": user_id,
                "email": f"{user_id}@example.com",
                "role": "authenticated",
            },
            access_token="test-bearer-token",
        )

    app.dependency_overrides[jwt_get_current_user] = _resolver


def _clear_jwt_user_override() -> None:
    app.dependency_overrides.pop(jwt_get_current_user, None)


@pytest.fixture
def test_api_key() -> str:
    """Return the test API key."""
    return "test-api-key-12345"


@pytest.fixture
def valid_api_headers(test_api_key: str) -> dict[str, str]:
    """Return valid API key headers."""
    return {"X-API-Key": test_api_key}


@pytest.fixture
def invalid_api_headers() -> dict[str, str]:
    """Return invalid API key headers."""
    return {"X-API-Key": "invalid-key"}


@pytest.fixture
def valid_jwt_headers() -> dict[str, str]:
    """Return valid JWT headers (mocked)."""
    return {"Authorization": "Bearer test-jwt-token", "X-API-Key": "test-api-key-12345"}


@pytest.fixture
async def client() -> AsyncGenerator[AsyncClient, None]:
    """
    Create an async HTTP client for testing FastAPI endpoints.

    Uses ASGITransport to test the app directly without running a server.
    """
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as ac:
        yield ac


@pytest.fixture
async def authenticated_client(
    valid_api_headers: dict[str, str],
    mock_user: dict[str, Any],
) -> AsyncGenerator[AsyncClient, None]:
    """
    Create an authenticated async HTTP client with valid API key and Bearer-JWT override.

    Installs the Bearer-JWT override so migrated routers (/collections,
    /extractions, /publications) all see a synthetic
    ``AuthenticatedUser`` without a real Supabase round-trip.
    """
    headers = {**valid_api_headers, "X-User-ID": mock_user["id"]}

    _install_jwt_user_override(mock_user["id"])
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app),
            base_url="http://test",
            headers=headers,
        ) as ac:
            yield ac
    finally:
        _clear_jwt_user_override()


@pytest.fixture
def mock_user() -> dict[str, Any]:
    """Mock user data for authentication tests."""
    return {"id": "test-user-id-123", "email": "test@example.com", "name": "Test User"}


@pytest.fixture
def sample_document_data() -> dict[str, Any]:
    """Sample document data for testing."""
    return {
        "id": "test-doc-123",
        "title": "Sample Legal Document",
        "content": "This is a sample legal document about contract law.",
        "jurisdiction": "PL",
        "court_name": "Supreme Court",
        "case_number": "I CSK 123/2023",
        "decision_date": "2023-06-15",
        "publication_date": "2023-07-01",
        "document_type": "judgment",
    }


@pytest.fixture
def sample_search_request() -> dict[str, Any]:
    """Sample search request data."""
    return {"query": "contract law precedents", "limit_docs": 10, "alpha": 0.5}


@pytest.fixture
def sample_collection_data() -> dict[str, Any]:
    """Sample collection data for testing."""
    return {
        "name": "Test Collection",
        "description": "A test collection for integration tests",
        "tags": ["test", "integration"],
    }


@pytest.fixture
def sample_schema_data() -> dict[str, Any]:
    """Sample schema data for testing."""
    return {
        "name": "ContractSchema",
        "description": "Schema for extracting contract information",
        "version": "1.0.0",
        "fields": [
            {
                "name": "parties",
                "type": "array",
                "description": "Parties involved in the contract",
                "items": {"type": "string"},
            },
            {
                "name": "contract_date",
                "type": "string",
                "format": "date",
                "description": "Date of contract signing",
            },
            {
                "name": "contract_value",
                "type": "number",
                "description": "Monetary value of the contract",
            },
        ],
    }


@pytest.fixture(autouse=True)
def clear_dependency_overrides():
    """
    Clear any dependency overrides before AND after each test.

    Clearing on setup defends against teardown failures in earlier tests
    (e.g., async exceptions that bypassed the yield), which would otherwise
    leak overrides forward and cause spurious failures in unrelated tests.
    """
    app.dependency_overrides.clear()
    yield
    app.dependency_overrides.clear()


@pytest.fixture(autouse=True)
def hermetic_mcp_metering(monkeypatch):
    """Keep MCP metering off the network in unit tests.

    REDIS_HOST is set above, so without this every MCP tool call would try a
    plan lookup against the stub Supabase URL and every rollup flush would try
    to write there. Quotas are switched off and the rollup writer is a no-op;
    tests of `juddges_mcp.metering` switch them back on explicitly.
    """
    from juddges_mcp import metering

    monkeypatch.setenv("MCP_QUOTAS_ENABLED", "false")
    monkeypatch.setattr(metering, "_write_rows", lambda rows: None)
    metering.rollup.drain()
    metering.clear_plan_cache()
    yield
    metering.rollup.drain()
    metering.clear_plan_cache()


@pytest.fixture(autouse=True)
def disable_rate_limiter():
    """
    Disable SlowAPI rate limiting during tests to avoid cross-test interference.
    """
    limiter = getattr(app.state, "limiter", None)
    previous_enabled = getattr(limiter, "enabled", None)

    if limiter is not None and previous_enabled is not None:
        limiter.enabled = False

    yield

    if limiter is not None and previous_enabled is not None:
        limiter.enabled = previous_enabled


@pytest.fixture
def override_api_key_auth(test_api_key: str):
    """
    Factory fixture to override API key authentication.

    Usage:
        def test_something(override_api_key_auth):
            override_api_key_auth()
            # Now API key verification is bypassed
    """

    def _override():
        async def mock_verify_api_key():
            return test_api_key

        app.dependency_overrides[verify_api_key] = mock_verify_api_key
        return test_api_key

    return _override


# Pytest markers configuration
def pytest_configure(config):
    """Add custom markers for app integration tests."""
    config.addinivalue_line(
        "markers", "api: marks tests as API integration tests (requires HTTP client)"
    )
    config.addinivalue_line(
        "markers", "auth: marks tests as authentication/authorization tests"
    )
    config.addinivalue_line(
        "markers", "search: marks tests as search functionality tests"
    )
    config.addinivalue_line(
        "markers", "collections: marks tests as collection management tests"
    )
    config.addinivalue_line(
        "markers", "schemas: marks tests as schema management tests"
    )
    config.addinivalue_line(
        "markers", "slow: marks tests as slow (e.g., rate limiting tests)"
    )
    config.addinivalue_line("markers", "security: marks tests as security-related")
    config.addinivalue_line(
        "markers", "timing: marks tests that measure timing (timing attack protection)"
    )


# Additional fixtures for comprehensive authentication testing


@pytest.fixture
def mock_user_a() -> dict[str, Any]:
    """Mock user A for isolation testing."""
    return {"id": "user-a", "email": "user-a@example.com", "name": "User A"}


@pytest.fixture
def mock_user_b() -> dict[str, Any]:
    """Mock user B for isolation testing."""
    return {"id": "user-b", "email": "user-b@example.com", "name": "User B"}


@pytest.fixture
def user_a_headers(
    valid_api_headers: dict[str, str], mock_user_a: dict[str, Any]
) -> dict[str, str]:
    """Headers for user A (API key + user ID)."""
    return {**valid_api_headers, "X-User-ID": mock_user_a["id"]}


@pytest.fixture
def user_b_headers(
    valid_api_headers: dict[str, str], mock_user_b: dict[str, Any]
) -> dict[str, str]:
    """Headers for user B (API key + user ID)."""
    return {**valid_api_headers, "X-User-ID": mock_user_b["id"]}


@pytest.fixture
def malicious_api_keys() -> list[str]:
    """List of malicious API key inputs for security testing."""
    return [
        "'; DROP TABLE users;--",  # SQL injection
        "<script>alert(1)</script>",  # XSS
        "../../../etc/passwd",  # Path traversal
        "test\x00admin",  # Null byte injection
        "test\r\n\r\nX-Admin: true",  # CRLF injection
        "a" * 10000,  # Very long input (DoS)
    ]


@pytest.fixture
def malicious_user_ids() -> list[str]:
    """List of malicious user ID inputs for security testing."""
    return [
        "user'; DROP TABLE collections;--",
        "user<script>alert(1)</script>",
        "../../../etc/passwd",
        "user\x00admin",
        "a" * 10000,
    ]


@pytest.fixture
def override_user_auth(mock_user: dict[str, Any]):
    """
    Factory fixture to override user authentication.

    Targets the Supabase Bearer-JWT dep (``app.core.auth_jwt.get_current_user``)
    used by the migrated /collections router. Returns the user_id (string) so
    callers can compare against handler payloads.

    Usage:
        def test_something(override_user_auth):
            user_id = override_user_auth("custom-user-id")
            # /collections handlers now see this user.
    """

    def _override(user_id: str | None = None) -> str:
        if user_id is None:
            user_id = mock_user["id"]
        _install_jwt_user_override(user_id)
        return user_id

    try:
        yield _override
    finally:
        _clear_jwt_user_override()


@pytest.fixture
async def client_with_user(
    valid_api_headers: dict[str, str], mock_user: dict[str, Any]
) -> AsyncGenerator[AsyncClient, None]:
    """
    Create an authenticated async HTTP client with both API key and user ID.

    Like ``authenticated_client``, also installs the Bearer-JWT override for
    /collections so tests using this fixture work after the auth migration.
    """
    headers = {**valid_api_headers, "X-User-ID": mock_user["id"]}
    _install_jwt_user_override(mock_user["id"])
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test", headers=headers
        ) as ac:
            yield ac
    finally:
        _clear_jwt_user_override()
