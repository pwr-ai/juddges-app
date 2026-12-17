"""Unit tests for GET /mcp/usage."""

from __future__ import annotations

from datetime import UTC, datetime
from unittest.mock import MagicMock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from juddges_mcp import metering
from juddges_mcp.metering import Plan

from app import mcp_usage
from app.core.auth_jwt import get_current_user
from app.mcp_usage import router

NOW = datetime(2026, 12, 15, 9, 0, tzinfo=UTC)
PRO = Plan(code="pro", name="Pro", daily_call_limit=100, monthly_call_limit=2000)


class _FakeUser:
    id = "user-123"
    email = "user@example.com"
    role = "authenticated"


ROWS = [
    {
        "day": "2026-12-15",
        "key_id": "k1",
        "tool": "search_judgments",
        "calls": 5,
        "errors": 1,
    },
    {
        "day": "2026-12-15",
        "key_id": "k2",
        "tool": "get_judgment",
        "calls": 2,
        "errors": 0,
    },
    {
        "day": "2026-12-01",
        "key_id": "k1",
        "tool": "search_judgments",
        "calls": 10,
        "errors": 0,
    },
    # Last month, inside the 30-day window.
    {
        "day": "2026-11-20",
        "key_id": "k1",
        "tool": "get_judgment",
        "calls": 4,
        "errors": 2,
    },
    # Older than 30 days: read for nothing, never returned.
    {
        "day": "2026-11-10",
        "key_id": "k1",
        "tool": "get_judgment",
        "calls": 99,
        "errors": 0,
    },
]
KEYS = [
    {"id": "k1", "name": "laptop", "prefix": "jdg_mcp_Ab3xK9pQ", "revoked_at": None},
    {
        "id": "k2",
        "name": None,
        "prefix": "jdg_mcp_Zq4mW7nR",
        "revoked_at": "2026-12-10",
    },
]


def _admin(rows=ROWS, keys=KEYS):
    admin = MagicMock()
    admin.tables = {}

    def table(name):
        t = admin.tables.setdefault(name, MagicMock())
        if name == "mcp_usage_daily":
            t.select.return_value.eq.return_value.gte.return_value.order.return_value.execute.return_value.data = rows
        else:
            t.select.return_value.eq.return_value.execute.return_value.data = keys
        return t

    admin.table.side_effect = table
    return admin


@pytest.fixture
def client(monkeypatch):
    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[get_current_user] = lambda: _FakeUser()
    monkeypatch.setattr(metering, "_now", lambda: NOW)
    monkeypatch.setattr(metering, "get_plan", lambda _u: PRO)
    return TestClient(app)


def _counters(value):
    async def read(_user_id):
        return value

    return read


@pytest.mark.unit
class TestGetUsage:
    def test_returns_plan_live_counters_and_breakdowns(self, client, monkeypatch):
        admin = _admin()
        monkeypatch.setattr(mcp_usage, "get_admin_supabase_client", lambda: admin)
        monkeypatch.setattr(metering, "read_counters", _counters((8, 21)))

        body = client.get("/mcp/usage").json()

        assert body["plan"] == {
            "code": "pro",
            "name": "Pro",
            "daily_call_limit": 100,
            "monthly_call_limit": 2000,
        }
        assert body["today"] == {
            "calls": 8,
            "limit": 100,
            "resets_at": "2026-12-16T00:00:00+00:00",
        }
        assert body["month"]["calls"] == 21
        assert body["month"]["resets_at"] == "2027-01-01T00:00:00+00:00"
        assert body["counter_source"] == "redis"
        assert body["window_days"] == 30
        assert body["since"] == "2026-11-16"
        assert body["by_day"] == [
            {"day": "2026-12-15", "calls": 7, "errors": 1},
            {"day": "2026-12-01", "calls": 10, "errors": 0},
            {"day": "2026-11-20", "calls": 4, "errors": 2},
        ]
        assert body["by_tool"][0] == {
            "tool": "search_judgments",
            "calls": 15,
            "errors": 1,
        }
        assert body["by_key"] == [
            {
                "key_id": "k1",
                "name": "laptop",
                "prefix": "jdg_mcp_Ab3xK9pQ",
                "revoked": False,
                "calls": 19,
                "errors": 3,
            },
            {
                "key_id": "k2",
                "name": None,
                "prefix": "jdg_mcp_Zq4mW7nR",
                "revoked": True,
                "calls": 2,
                "errors": 0,
            },
        ]
        assert len(body["rows"]) == 4
        assert all(r["day"] >= "2026-11-16" for r in body["rows"])

    def test_is_scoped_to_the_caller(self, client, monkeypatch):
        admin = _admin()
        monkeypatch.setattr(mcp_usage, "get_admin_supabase_client", lambda: admin)
        monkeypatch.setattr(metering, "read_counters", _counters((0, 0)))
        client.get("/mcp/usage")
        assert set(admin.tables) == {"mcp_usage_daily", "mcp_api_keys"}
        # Every table read is filtered on the caller's user id.
        for table in admin.tables.values():
            table.select.return_value.eq.assert_called_once_with("user_id", "user-123")

    def test_falls_back_to_the_rollup_without_redis(self, client, monkeypatch):
        monkeypatch.setattr(mcp_usage, "get_admin_supabase_client", lambda: _admin())
        monkeypatch.setattr(metering, "read_counters", _counters(None))
        body = client.get("/mcp/usage").json()
        assert body["counter_source"] == "rollup"
        assert body["today"]["calls"] == 7
        assert body["month"]["calls"] == 17

    def test_unlimited_plan_has_null_limits(self, client, monkeypatch):
        monkeypatch.setattr(
            metering,
            "get_plan",
            lambda _u: Plan("enterprise", "Enterprise", None, None),
        )
        monkeypatch.setattr(
            mcp_usage, "get_admin_supabase_client", lambda: _admin([], [])
        )
        monkeypatch.setattr(metering, "read_counters", _counters((0, 0)))
        body = client.get("/mcp/usage").json()
        assert body["today"]["limit"] is None
        assert body["month"]["limit"] is None
        assert body["by_key"] == [] and body["rows"] == []

    def test_unknown_plan_is_503(self, client, monkeypatch):
        monkeypatch.setattr(metering, "get_plan", lambda _u: None)
        monkeypatch.setattr(mcp_usage, "get_admin_supabase_client", lambda: _admin())
        assert client.get("/mcp/usage").status_code == 503

    def test_database_failure_is_500(self, client, monkeypatch):
        broken = MagicMock()
        broken.table.side_effect = RuntimeError("db down")
        monkeypatch.setattr(mcp_usage, "get_admin_supabase_client", lambda: broken)
        response = client.get("/mcp/usage")
        assert response.status_code == 500
        assert "db down" not in response.text

    def test_requires_a_user(self):
        app = FastAPI()
        app.include_router(router)
        assert TestClient(app).get("/mcp/usage").status_code == 401


@pytest.mark.unit
class TestUsageRouterAuth:
    def test_depends_on_jwt_only(self):
        """Like /mcp/keys: a Supabase JWT, never an MCP key."""
        from tests.app.test_mcp_keys_router import _key_resolving, _reachable_calls

        routes = [r for r in router.routes if hasattr(r, "dependant")]
        assert len(routes) == 1
        reachable = _reachable_calls(routes[0].dependant)
        assert get_current_user in reachable
        assert not _key_resolving(reachable)
