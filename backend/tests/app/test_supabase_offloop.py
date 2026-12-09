"""
Issue #145: sync Supabase calls in async handlers must not run on the event loop.

Detection: the fake query builder's ``execute()`` calls
``asyncio.get_running_loop()``. It succeeds only on the event-loop thread, so a
successful call is recorded as ``on_loop=True``. In a worker thread it raises
RuntimeError and the call is recorded as ``on_loop=False``.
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

from app import dashboard as dashboard_module
from app.core.auth_jwt import AuthenticatedUser, get_optional_user
from app.server import app

API_HEADERS = {"X-API-Key": "test-api-key-12345"}


def _on_event_loop() -> bool:
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return False
    return True


class Recorder:
    """Collects on_loop flags for every offloadable call."""

    def __init__(self) -> None:
        self.calls: list[tuple[str, bool]] = []

    def record(self, label: str) -> None:
        self.calls.append((label, _on_event_loop()))

    def assert_all_off_loop(self, min_calls: int = 1) -> None:
        assert len(self.calls) >= min_calls, f"expected >= {min_calls}: {self.calls}"
        on_loop = [c for c, flag in self.calls if flag]
        assert not on_loop, f"ran on the event loop: {on_loop}"


class FakeBuilder:
    def __init__(self, rec: Recorder, table: str, responses: dict) -> None:
        self._rec = rec
        self._table = table
        self._responses = responses
        self._op = "select"

    def _chain(self, *a, **k):
        return self

    select = eq = order = limit = _chain

    def insert(self, *a, **k):
        self._op = "insert"
        return self

    def update(self, *a, **k):
        self._op = "update"
        return self

    def execute(self):
        self._rec.record(f"{self._table}.{self._op}")
        resp = self._responses.get((self._table, self._op), [])
        if isinstance(resp, Exception):
            raise resp
        if isinstance(resp, SimpleNamespace):
            return resp
        return SimpleNamespace(data=resp, count=None)


class FakeClient:
    def __init__(self, rec: Recorder, responses: dict) -> None:
        self._rec = rec
        self._responses = responses

    def table(self, name: str) -> FakeBuilder:
        return FakeBuilder(self._rec, name, self._responses)


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


@pytest.fixture
async def http():
    limiter = getattr(app.state, "limiter", None)
    if limiter is not None:
        limiter.enabled = False
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as ac:
        yield ac
    app.dependency_overrides.pop(get_optional_user, None)
    if limiter is not None:
        limiter.enabled = True


@pytest.fixture
def rec() -> Recorder:
    return Recorder()


def _user() -> AuthenticatedUser:
    return AuthenticatedUser(
        user_data={"id": "u-1", "email": "u@example.com", "role": "authenticated"},
        access_token="tok",
    )


def _login(monkeypatch, rec: Recorder, responses: dict) -> None:
    user = _user()

    async def _dep():
        return user

    app.dependency_overrides[get_optional_user] = _dep

    def _factory(u):
        rec.record("get_user_db_client")
        return FakeClient(rec, responses)

    monkeypatch.setattr("app.feedback.get_user_db_client", _factory)


def _anon(monkeypatch, rec: Recorder, responses: dict) -> None:
    async def _dep():
        return None

    app.dependency_overrides[get_optional_user] = _dep
    monkeypatch.setattr(
        "app.core.auth_jwt.get_admin_supabase_client",
        lambda: FakeClient(rec, responses),
    )


SEARCH_BODY = {
    "document_id": "doc-1",
    "search_query": "contract law",
    "rating": "relevant",
}
FEATURE_BODY = {
    "feedback_type": "feature_request",
    "feature_name": "search",
    "title": "Better filters",
    "description": "Please add more filters",
}
FEATURE_ROW = {
    "id": "f-1",
    "user_id": "u-9",
    "feedback_type": "feature_request",
    "feature_name": "search",
    "title": "T",
    "description": "D",
    "priority": "low",
    "status": "open",
    "upvotes": 2,
    "created_at": "2026-01-01T00:00:00Z",
}


# ---------------------------------------------------------------- feedback.py


@pytest.mark.anyio
@pytest.mark.unit
async def test_ac1_search_feedback_insert_off_loop(http, rec, monkeypatch):
    """AC-1: search feedback insert runs off the event loop."""
    _anon(monkeypatch, rec, {("search_feedback", "insert"): [{"id": "fb-1"}]})
    r = await http.post("/api/feedback/search", json=SEARCH_BODY)
    assert r.status_code == 200
    assert r.json()["status"] == "success"
    assert r.json()["feedback_id"] == "fb-1"
    rec.assert_all_off_loop()


@pytest.mark.anyio
@pytest.mark.unit
async def test_ac1_feature_feedback_insert_and_user_client_off_loop(
    http, rec, monkeypatch
):
    """AC-1: feature insert and per-user client factory run off the loop."""
    _login(monkeypatch, rec, {("feature_requests", "insert"): [{"id": "f-1"}]})
    r = await http.post("/api/feedback/feature", json=FEATURE_BODY)
    assert r.status_code == 200
    assert r.json()["status"] == "success"
    labels = [c for c, _ in rec.calls]
    assert "get_user_db_client" in labels
    assert "feature_requests.insert" in labels
    rec.assert_all_off_loop(min_calls=2)


@pytest.mark.anyio
@pytest.mark.unit
async def test_ac1_search_summary_off_loop(http, rec, monkeypatch):
    """AC-1: summary select runs off the loop; counts unchanged."""
    rows = [
        {"rating": "relevant", "created_at": "t1"},
        {"rating": "not_relevant", "created_at": "t2"},
        {"rating": "relevant", "created_at": "t3"},
    ]
    _anon(monkeypatch, rec, {("search_feedback", "select"): rows})
    r = await http.get("/api/feedback/search/summary")
    assert r.status_code == 200
    body = r.json()
    assert body["total_feedback"] == 3
    assert body["positive_count"] == 2
    assert body["negative_count"] == 1
    rec.assert_all_off_loop()


@pytest.mark.anyio
@pytest.mark.unit
async def test_ac1_recent_feature_feedback_off_loop(http, rec, monkeypatch):
    """AC-1: recent select runs off the loop; response sanitized."""
    _anon(monkeypatch, rec, {("feature_requests", "select"): [FEATURE_ROW]})
    r = await http.get("/api/feedback/feature/recent")
    assert r.status_code == 200
    body = r.json()
    assert body["count"] == 1
    assert "user_id" not in body["feedback"][0]
    rec.assert_all_off_loop()


@pytest.mark.anyio
@pytest.mark.unit
async def test_ac1_upvote_select_and_update_off_loop(http, rec, monkeypatch):
    """AC-1: upvote select and update both run off the loop."""
    _anon(
        monkeypatch,
        rec,
        {
            ("feature_requests", "select"): [{"upvotes": 2}],
            ("feature_requests", "update"): [{"upvotes": 3}],
        },
    )
    r = await http.post("/api/feedback/feature/f-1/upvote")
    assert r.status_code == 200
    assert r.json()["upvotes"] == 3
    rec.assert_all_off_loop(min_calls=2)


_USER_CLIENT_CASES = [
    ("post", "/api/feedback/search", SEARCH_BODY, ("search_feedback", "insert")),
    ("post", "/api/feedback/feature", FEATURE_BODY, ("feature_requests", "insert")),
    ("get", "/api/feedback/search/summary", None, ("search_feedback", "select")),
    ("get", "/api/feedback/feature/recent", None, ("feature_requests", "select")),
]


@pytest.mark.anyio
@pytest.mark.unit
@pytest.mark.parametrize("method,path,body,key", _USER_CLIENT_CASES)
async def test_ac2_user_client_factory_off_loop(
    http, rec, monkeypatch, method, path, body, key
):
    """AC-2: get_user_db_client (blocking auth.set_session) runs off the loop."""
    _login(monkeypatch, rec, {key: [{"id": "x"}]})
    if method == "post":
        await http.post(path, json=body)
    else:
        await http.get(path)
    factory_calls = [flag for c, flag in rec.calls if c == "get_user_db_client"]
    assert factory_calls, "factory not called"
    assert not any(factory_calls), "get_user_db_client ran on the event loop"


@pytest.mark.anyio
@pytest.mark.unit
async def test_ac3_feedback_error_parity(http, rec, monkeypatch):
    """AC-3: error handling unchanged (failed status; 404 on missing row)."""
    _anon(
        monkeypatch,
        rec,
        {("search_feedback", "insert"): RuntimeError("db down")},
    )
    r = await http.post("/api/feedback/search", json=SEARCH_BODY)
    assert r.status_code == 200
    assert r.json()["status"] == "failed"
    rec.assert_all_off_loop()

    rec2 = Recorder()
    _anon(monkeypatch, rec2, {("feature_requests", "select"): []})
    r = await http.post("/api/feedback/feature/missing/upvote")
    assert r.status_code == 404
    rec2.assert_all_off_loop()


# --------------------------------------------------------------- dashboard.py


@pytest.fixture
def dash(monkeypatch, rec):
    monkeypatch.setattr(dashboard_module, "REDIS_AVAILABLE", False)
    dashboard_module._clear_stats_cache()
    yield rec
    dashboard_module._clear_stats_cache()


def _patch_dashboard(monkeypatch, rec, responses):
    monkeypatch.setattr(dashboard_module, "supabase", FakeClient(rec, responses))


@pytest.mark.anyio
@pytest.mark.unit
async def test_ac1_dashboard_stats_precomputed_off_loop(http, dash, monkeypatch):
    """AC-1: precomputed stats select runs off the loop."""
    rows = [
        {"stat_key": "total_judgments", "stat_value": 42, "computed_at": "t"},
        {
            "stat_key": "judgments_by_jurisdiction",
            "stat_value": {"PL": 30, "UK": 12},
            "computed_at": "t",
        },
    ]
    _patch_dashboard(
        monkeypatch, dash, {("dashboard_precomputed_stats", "select"): rows}
    )
    r = await http.get("/dashboard/stats", headers=API_HEADERS)
    assert r.status_code == 200
    assert r.json()["total_judgments"] == 42
    assert r.json()["jurisdictions"] == {"PL": 30, "UK": 12}
    dash.assert_all_off_loop()


@pytest.mark.anyio
@pytest.mark.unit
async def test_ac1_dashboard_fallback_counts_off_loop(http, dash, monkeypatch):
    """AC-1: fallback path runs all 3 count queries off the loop."""
    _patch_dashboard(
        monkeypatch,
        dash,
        {
            ("dashboard_precomputed_stats", "select"): [],
            ("judgments", "select"): SimpleNamespace(data=[], count=7),
        },
    )
    r = await http.get("/dashboard/stats", headers=API_HEADERS)
    assert r.status_code == 200
    assert r.json()["total_judgments"] == 7
    dash.assert_all_off_loop(min_calls=4)


@pytest.mark.anyio
@pytest.mark.unit
async def test_ac1_dashboard_health_off_loop(http, dash, monkeypatch):
    """AC-1: health checks run both queries off the loop."""
    _patch_dashboard(
        monkeypatch,
        dash,
        {
            ("dashboard_precomputed_stats", "select"): [
                {"stat_key": "k", "computed_at": "t"}
            ],
            ("judgments", "select"): SimpleNamespace(data=[], count=5),
        },
    )
    r = await http.get("/dashboard/health", headers=API_HEADERS)
    assert r.status_code == 200
    assert r.json()["status"] == "healthy"
    assert r.json()["total_judgments_in_db"] == 5
    dash.assert_all_off_loop(min_calls=2)
