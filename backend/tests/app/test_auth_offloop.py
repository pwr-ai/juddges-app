"""
Issue #145: the Supabase Auth round trips in get_current_user and the invite
redemption handler must not run on the event loop.

Detection: each fake calls ``asyncio.get_running_loop()``. It succeeds only on
the event-loop thread, so a successful call is recorded as on-loop. In a worker
thread it raises RuntimeError and the call is recorded as off-loop.
"""

from __future__ import annotations

import asyncio
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from fastapi.testclient import TestClient

from app.core.auth_jwt import get_current_user


def _on_event_loop() -> bool:
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return False
    return True


class Recorder:
    def __init__(self) -> None:
        self.calls: list[tuple[str, bool]] = []

    def record(self, label: str) -> None:
        self.calls.append((label, _on_event_loop()))

    def assert_all_off_loop(self, min_calls: int = 1) -> None:
        assert len(self.calls) >= min_calls, f"expected >= {min_calls}: {self.calls}"
        on_loop = [c for c, flag in self.calls if flag]
        assert not on_loop, f"ran on the event loop: {on_loop}"


def _creds(token: str) -> HTTPAuthorizationCredentials:
    return HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)


def _auth_client(rec: Recorder, response=None, error: Exception | None = None):
    def get_user(token):
        rec.record("get_user")
        if error is not None:
            raise error
        return response

    client = MagicMock()
    client.auth.get_user.side_effect = get_user
    return client


@pytest.mark.unit
class TestGetCurrentUserOffLoop:
    async def test_success_off_loop(self):
        rec = Recorder()
        user = MagicMock()
        user.model_dump.return_value = {"id": "u1", "email": "a@b.com"}
        client = _auth_client(rec, response=SimpleNamespace(user=user))
        with patch("app.core.auth_jwt.get_admin_supabase_client", return_value=client):
            result = await get_current_user(_creds("valid"))
        assert result.id == "u1"
        assert result.email == "a@b.com"
        client.auth.get_user.assert_called_once_with("valid")
        rec.assert_all_off_loop()

    async def test_invalid_token_401_off_loop(self):
        rec = Recorder()
        client = _auth_client(rec, response=None)
        with (
            patch("app.core.auth_jwt.get_admin_supabase_client", return_value=client),
            pytest.raises(HTTPException) as exc_info,
        ):
            await get_current_user(_creds("bad"))
        assert exc_info.value.status_code == 401
        assert exc_info.value.detail == "Invalid authentication token"
        rec.assert_all_off_loop()

    async def test_exception_401_off_loop(self):
        rec = Recorder()
        client = _auth_client(rec, error=RuntimeError("network down"))
        with (
            patch("app.core.auth_jwt.get_admin_supabase_client", return_value=client),
            pytest.raises(HTTPException) as exc_info,
        ):
            await get_current_user(_creds("tok"))
        assert exc_info.value.status_code == 401
        assert exc_info.value.detail == "Failed to authenticate"
        rec.assert_all_off_loop()


@pytest.mark.unit
def test_invite_redeem_supabase_calls_off_loop(monkeypatch):
    from fastapi import FastAPI

    from app.api import invites
    from app.rate_limiter import limiter

    rec = Recorder()
    supabase = MagicMock()

    def rpc_execute():
        rec.record("rpc.execute")
        return MagicMock(data=True)

    def create_user(attrs):
        rec.record("create_user")
        return MagicMock()

    supabase.rpc.return_value.execute.side_effect = rpc_execute
    supabase.auth.admin.create_user.side_effect = create_user
    monkeypatch.setattr(invites, "get_supabase_client", lambda: supabase)

    app = FastAPI()
    app.state.limiter = limiter
    app.include_router(invites.router)

    response = TestClient(app).post(
        "/auth/invites/redeem",
        json={
            "code": "PILOT-2026",
            "email": "offloop@example.org",
            "password": "correct horse battery",
        },
    )

    assert response.status_code == 201
    rec.assert_all_off_loop(min_calls=2)
