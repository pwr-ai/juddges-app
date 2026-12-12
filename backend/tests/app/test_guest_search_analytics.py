"""Guest searches are recorded with their session id (issue #563, AC-2).

The id is what ``/api/guest/convert`` later uses to re-key the rows to the new
account, so it must be stored only when the quota actually minted and charged a
session, and never for a signed-in caller.
"""

from __future__ import annotations

from unittest.mock import MagicMock

import pytest

from app import guest_sessions

pytestmark = pytest.mark.unit


class FakeRedis:
    """Minimal in-memory stand-in for the hash operations guest sessions use."""

    def __init__(self, *, fail: bool = False) -> None:
        self.hashes: dict[str, dict[str, str]] = {}
        self.ttls: dict[str, int] = {}
        self.fail = fail

    def _guard(self) -> None:
        if self.fail:
            raise ConnectionError("redis unavailable")

    async def exists(self, key: str) -> int:
        self._guard()
        return int(key in self.hashes)

    async def hset(self, key, field=None, value=None, *, mapping=None) -> int:
        self._guard()
        fields = dict(mapping) if mapping else {}
        if field is not None:
            fields[field] = str(value)
        self.hashes.setdefault(key, {}).update(fields)
        return len(fields)

    async def expire(self, key: str, seconds: int) -> bool:
        self._guard()
        if key not in self.hashes:
            return False
        self.ttls[key] = seconds
        return True

    async def hgetall(self, key: str) -> dict[str, str]:
        self._guard()
        return dict(self.hashes.get(key, {}))

    async def ttl(self, key: str) -> int:
        self._guard()
        return self.ttls.get(key, -1)

    async def hincrby(self, key: str, field: str, amount: int) -> int:
        self._guard()
        bucket = self.hashes.setdefault(key, {})
        value = int(bucket.get(field, 0)) + amount
        bucket[field] = str(value)
        return value

    async def delete(self, key: str) -> int:
        self._guard()
        return int(self.hashes.pop(key, None) is not None)


class _FakeSearchService:
    configured = True

    async def documents_search(self, **kwargs: object) -> dict[str, object]:
        return {
            "hits": [{"id": "doc-1", "title": "Doc 1"}],
            "query": "vat",
            "processingTimeMs": 3,
            "estimatedTotalHits": 1,
        }


@pytest.fixture
def fake_redis(monkeypatch: pytest.MonkeyPatch) -> FakeRedis:
    client = FakeRedis()
    monkeypatch.setenv("REDIS_HOST", "redis-test")
    monkeypatch.setattr(guest_sessions, "get_redis_client", lambda: client)
    return client


@pytest.fixture
async def guest_client(valid_api_headers):
    from httpx import ASGITransport, AsyncClient

    from app.server import app

    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://test",
        headers=dict(valid_api_headers),
    ) as ac:
        yield ac


@pytest.fixture
def fake_search_service():
    from app.api.search import get_search_service
    from app.server import app

    service = _FakeSearchService()
    app.dependency_overrides[get_search_service] = lambda: service
    try:
        yield service
    finally:
        app.dependency_overrides.clear()


@pytest.fixture
def recorder(monkeypatch: pytest.MonkeyPatch) -> MagicMock:
    mock = MagicMock()
    monkeypatch.setattr("app.api.search.record_search_query", mock)
    return mock


async def test_guest_search_records_the_session_id(
    guest_client, fake_redis, fake_search_service, recorder
):
    """AC-2: a charged, enforced guest search stores the minted session id."""
    response = await guest_client.get("/api/search/documents", params={"q": "vat"})

    assert response.status_code == 200
    recorder.assert_called_once()
    kwargs = recorder.call_args.kwargs
    assert kwargs["guest_session_id"] == response.headers["X-Guest-Session-Id"]
    assert kwargs["user_id"] is None


async def test_signed_in_search_records_no_guest_session_id(
    authenticated_client, fake_redis, fake_search_service, recorder
):
    """AC-2: signed-in callers pass None, even when a guest cookie rides along."""
    from app.core.auth_jwt import AuthenticatedUser, get_optional_user
    from app.server import app

    app.dependency_overrides[get_optional_user] = lambda: AuthenticatedUser(
        user_data={"id": "user-1", "email": "u@example.com", "role": "authenticated"},
        access_token="test-bearer-token",
    )
    authenticated_client.cookies.set("guest_session_id", "stale-guest-id")

    response = await authenticated_client.get(
        "/api/search/documents", params={"q": "vat"}
    )

    assert response.status_code == 200
    recorder.assert_called_once()
    kwargs = recorder.call_args.kwargs
    assert kwargs["user_id"] == "user-1"
    assert kwargs["guest_session_id"] is None


async def test_unenforced_guest_quota_records_no_session_id(
    guest_client, fake_search_service, recorder, monkeypatch
):
    """AC-2: Redis down means no session was charged, so nothing to re-key by."""
    monkeypatch.setenv("REDIS_HOST", "redis-test")
    monkeypatch.setattr(
        guest_sessions, "get_redis_client", lambda: FakeRedis(fail=True)
    )

    response = await guest_client.get("/api/search/documents", params={"q": "vat"})

    assert response.status_code == 200
    recorder.assert_called_once()
    kwargs = recorder.call_args.kwargs
    assert kwargs["user_id"] is None
    assert kwargs["guest_session_id"] is None
