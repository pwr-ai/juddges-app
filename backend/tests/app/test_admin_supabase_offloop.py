"""
Issue #145: sync Supabase calls in admin.py async handlers must not run on the
event loop.

Detection: the fake query builder's ``execute()`` (and the auth admin
``list_users``) call ``asyncio.get_running_loop()``. It succeeds only on the
event-loop thread, so a successful call is recorded as ``on_loop=True``. In a
worker thread it raises RuntimeError and the call is recorded as
``on_loop=False``.
"""

from __future__ import annotations

import asyncio
import os
from types import SimpleNamespace

import pytest
from httpx import ASGITransport, AsyncClient

os.environ.setdefault("BACKEND_API_KEY", "test-api-key-12345")
os.environ.setdefault("SUPABASE_URL", "http://test-supabase.local")
os.environ.setdefault("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key")
os.environ.setdefault("SUPABASE_ANON_KEY", "test-anon-key")
os.environ.setdefault("OPENAI_API_KEY", "test-openai-key")
os.environ.setdefault("DATABASE_URL", "postgresql://test:test@localhost:5432/test")

from app.core.auth_jwt import require_admin
from app.server import app

API_HEADERS = {"X-API-Key": "test-api-key-12345"}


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


class FakeBuilder:
    def __init__(self, rec: Recorder, label: str, responses: dict) -> None:
        self._rec = rec
        self._label = label
        self._responses = responses

    def _chain(self, *a, **k):
        return self

    select = eq = gte = order = limit = range = _chain

    @property
    def not_(self):
        return self

    def is_(self, *a, **k):
        return self

    def execute(self):
        self._rec.record(self._label)
        data = self._responses.get(self._label, [])
        return SimpleNamespace(data=data, count=7)


class FakeAuthAdmin:
    def __init__(self, rec: Recorder) -> None:
        self._rec = rec

    def list_users(self, page: int = 1, per_page: int = 50):
        self._rec.record("auth.list_users")
        return []


class FakeClient:
    def __init__(self, rec: Recorder, responses: dict | None = None) -> None:
        self._rec = rec
        self._responses = responses or {}
        self.auth = SimpleNamespace(admin=FakeAuthAdmin(rec))

    def table(self, name: str) -> FakeBuilder:
        return FakeBuilder(self._rec, name, self._responses)

    def rpc(self, name: str, params: dict | None = None) -> FakeBuilder:
        return FakeBuilder(self._rec, f"rpc:{name}", self._responses)


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


@pytest.fixture
async def http(monkeypatch):
    admin = SimpleNamespace(id="admin-1", email="admin@example.com")

    async def _dep():
        return admin

    app.dependency_overrides[require_admin] = _dep
    limiter = getattr(app.state, "limiter", None)
    if limiter is not None:
        limiter.enabled = False
    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://test",
        headers=API_HEADERS,
    ) as ac:
        yield ac
    app.dependency_overrides.pop(require_admin, None)
    if limiter is not None:
        limiter.enabled = True


@pytest.fixture
def rec(monkeypatch) -> Recorder:
    return Recorder()


def _patch_client(monkeypatch, rec: Recorder, responses: dict | None = None) -> None:
    monkeypatch.setattr(
        "app.api.admin.get_admin_supabase_client",
        lambda: FakeClient(rec, responses),
    )


@pytest.mark.anyio
@pytest.mark.unit
async def test_stats_off_loop(http, rec, monkeypatch):
    _patch_client(monkeypatch, rec)
    r = await http.get("/api/admin/stats")
    assert r.status_code == 200
    rec.assert_all_off_loop(min_calls=5)


@pytest.mark.anyio
@pytest.mark.unit
async def test_users_off_loop(http, rec, monkeypatch):
    _patch_client(monkeypatch, rec)
    r = await http.get("/api/admin/users")
    assert r.status_code == 200
    rec.assert_all_off_loop(min_calls=1)


@pytest.mark.anyio
@pytest.mark.unit
async def test_activity_off_loop(http, rec, monkeypatch):
    _patch_client(monkeypatch, rec)
    r = await http.get("/api/admin/activity")
    assert r.status_code == 200
    rec.assert_all_off_loop(min_calls=1)


@pytest.mark.anyio
@pytest.mark.unit
async def test_search_queries_off_loop(http, rec, monkeypatch):
    _patch_client(monkeypatch, rec)
    r = await http.get("/api/admin/search-queries")
    assert r.status_code == 200
    assert r.json()["total"] == 7
    rec.assert_all_off_loop(min_calls=2)


@pytest.mark.anyio
@pytest.mark.unit
async def test_document_stats_off_loop(http, rec, monkeypatch):
    _patch_client(monkeypatch, rec)
    r = await http.get("/api/admin/documents/stats")
    assert r.status_code == 200
    rec.assert_all_off_loop(min_calls=4)


@pytest.mark.anyio
@pytest.mark.unit
async def test_content_stats_off_loop(http, rec, monkeypatch):
    _patch_client(monkeypatch, rec)
    r = await http.get("/api/admin/content/stats")
    assert r.status_code == 200
    rec.assert_all_off_loop(min_calls=4)


@pytest.mark.anyio
@pytest.mark.unit
async def test_list_deletion_requests_off_loop(http, rec, monkeypatch):
    _patch_client(monkeypatch, rec)
    r = await http.get("/api/admin/data-deletion-requests")
    assert r.status_code == 200
    rec.assert_all_off_loop(min_calls=1)
