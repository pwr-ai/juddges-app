"""``/api/guest/convert`` re-keys the guest's search history (issue #563).

AC-3: rows are re-keyed to the verified user BEFORE the Redis session is
deleted, and the response reports the real updated-row count.
AC-4: a failed re-key keeps the session and reports ``failed``.
AC-5: zero migrated rows is ``success`` with an honest message.
"""

from __future__ import annotations

import pytest

from app import guest_sessions
from app.core.auth_jwt import AuthenticatedUser, get_current_user

pytestmark = pytest.mark.unit

SESSION_ID = "sess-1"
SESSION_KEY = f"guest:session:{SESSION_ID}"
USER_ID = "11111111-1111-1111-1111-111111111111"
EMAIL = "new@example.com"


class FakeRedis:
    def __init__(self, *, delete_fails: bool = False) -> None:
        self.hashes: dict[str, dict[str, str]] = {}
        self.delete_fails = delete_fails

    async def exists(self, key: str) -> int:
        return int(key in self.hashes)

    async def hgetall(self, key: str) -> dict[str, str]:
        return dict(self.hashes.get(key, {}))

    async def delete(self, key: str) -> int:
        if self.delete_fails:
            raise ConnectionError("redis delete failed")
        return int(self.hashes.pop(key, None) is not None)


@pytest.fixture
def fake_redis(monkeypatch: pytest.MonkeyPatch) -> FakeRedis:
    client = FakeRedis()
    monkeypatch.setattr(guest_sessions, "get_redis_client", lambda: client)
    return client


@pytest.fixture
async def convert_client(valid_api_headers):
    from httpx import ASGITransport, AsyncClient

    from app.server import app

    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(
        user_data={"id": USER_ID, "email": EMAIL, "role": "authenticated"},
        access_token="test-bearer-token",
    )
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app),
            base_url="http://test",
            headers=dict(valid_api_headers),
        ) as ac:
            ac.cookies.set("guest_session_id", SESSION_ID)
            yield ac
    finally:
        app.dependency_overrides.clear()


def _body(**overrides: str) -> dict[str, str]:
    return {"session_id": SESSION_ID, "user_id": USER_ID, "email": EMAIL, **overrides}


def _stub_helper(monkeypatch, *, returns: int | None = None, raises=None):
    """Replace the re-key helper; returns the list of recorded calls."""
    calls: list[tuple[str, str]] = []

    async def stub(session_id: str, user_id: str) -> int:
        calls.append((session_id, user_id))
        if raises is not None:
            raise raises
        return returns

    monkeypatch.setattr(guest_sessions, "migrate_guest_searches", stub)
    return calls


async def test_convert_rekeys_then_deletes_session(
    convert_client, fake_redis, monkeypatch
):
    """AC-3: the session is still in Redis while the re-key runs."""
    fake_redis.hashes[SESSION_KEY] = {"searches_used": "3"}
    present_during_call: list[bool] = []

    async def stub(session_id: str, user_id: str) -> int:
        present_during_call.append(SESSION_KEY in fake_redis.hashes)
        assert (session_id, user_id) == (SESSION_ID, USER_ID)
        return 3

    monkeypatch.setattr(guest_sessions, "migrate_guest_searches", stub)

    response = await convert_client.post("/api/guest/convert", json=_body())

    body = response.json()
    assert response.status_code == 200
    assert body["status"] == "success"
    assert body["searches_migrated"] == 3
    assert "3" in body["message"]
    assert present_during_call == [True]
    assert SESSION_KEY not in fake_redis.hashes


async def test_convert_reports_real_count_not_counter(
    convert_client, fake_redis, monkeypatch
):
    """AC-3: searches_migrated is the updated-row count, not Redis searches_used."""
    fake_redis.hashes[SESSION_KEY] = {"searches_used": "5"}
    _stub_helper(monkeypatch, returns=2)

    body = (await convert_client.post("/api/guest/convert", json=_body())).json()

    assert body["searches_migrated"] == 2


async def test_convert_zero_rows_is_honest(convert_client, fake_redis, monkeypatch):
    """AC-5: nothing migrated -> success, 0, and no claim of a migration."""
    fake_redis.hashes[SESSION_KEY] = {"searches_used": "4"}
    _stub_helper(monkeypatch, returns=0)

    body = (await convert_client.post("/api/guest/convert", json=_body())).json()

    assert body["status"] == "success"
    assert body["searches_migrated"] == 0
    assert "Migrated" not in body["message"]
    assert "4" not in body["message"]


async def test_convert_failure_keeps_session(convert_client, fake_redis, monkeypatch):
    """AC-4: a failed re-key must not destroy the only retry handle."""
    fake_redis.hashes[SESSION_KEY] = {"searches_used": "3"}
    _stub_helper(monkeypatch, raises=RuntimeError("db down"))

    body = (await convert_client.post("/api/guest/convert", json=_body())).json()

    assert body["status"] == "failed"
    assert body["searches_migrated"] == 0
    assert SESSION_KEY in fake_redis.hashes


async def test_convert_rekeys_even_when_redis_session_expired(
    convert_client, fake_redis, monkeypatch
):
    """AC-3: rows outlive the 24h Redis session, so re-key regardless of it."""
    calls = _stub_helper(monkeypatch, returns=2)

    body = (await convert_client.post("/api/guest/convert", json=_body())).json()

    assert calls == [(SESSION_ID, USER_ID)]
    assert body["status"] == "success"
    assert body["searches_migrated"] == 2


async def test_convert_missing_session_and_no_rows_is_session_not_found(
    convert_client, fake_redis, monkeypatch
):
    """AC-5: not found only when there is neither a session nor any row."""
    _stub_helper(monkeypatch, returns=0)

    body = (await convert_client.post("/api/guest/convert", json=_body())).json()

    assert body["status"] == "session_not_found"
    assert body["searches_migrated"] == 0


async def test_convert_reports_committed_count_when_redis_delete_fails(
    convert_client, monkeypatch
):
    """AC-3: the re-key is committed; a cleanup failure must not say 'failed'."""
    client = FakeRedis(delete_fails=True)
    client.hashes[SESSION_KEY] = {"searches_used": "3"}
    monkeypatch.setattr(guest_sessions, "get_redis_client", lambda: client)
    _stub_helper(monkeypatch, returns=3)

    body = (await convert_client.post("/api/guest/convert", json=_body())).json()

    assert body["status"] == "success"
    assert body["searches_migrated"] == 3


async def test_mismatched_cookie_never_touches_the_db(
    convert_client, fake_redis, monkeypatch
):
    """AC-3: the cookie and identity guards run before any DB write."""
    calls = _stub_helper(monkeypatch, returns=1)

    wrong_session = await convert_client.post(
        "/api/guest/convert", json=_body(session_id="someone-elses-session")
    )
    wrong_user = await convert_client.post(
        "/api/guest/convert", json=_body(user_id="22222222-2222-2222-2222-222222222222")
    )

    assert wrong_session.status_code == 403
    assert wrong_user.status_code == 403
    assert calls == []
