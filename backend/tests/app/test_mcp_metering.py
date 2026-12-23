"""Unit tests for MCP plan quotas and the per-key usage rollup.

The Lua check-and-increment itself runs against a real Redis in
`TestQuotaScriptAgainstRedis`, which is marked `integration` and skipped
unless MCP_TEST_REDIS_URL points at a throwaway Redis.
"""

from __future__ import annotations

import os
import uuid
from datetime import UTC, datetime
from typing import Any
from unittest.mock import MagicMock

import pytest
from juddges_mcp import metering, server, usage
from juddges_mcp.metering import (
    Plan,
    QuotaDecision,
    QuotaExceededError,
    UsageRollup,
    charge_call,
    counter_keys,
    day_reset,
    get_plan,
    metered,
    month_reset,
    record_tool_call,
)
from juddges_mcp.principal import reset_principal, set_principal
from juddges_mcp.scopes import MissingScopeError

FREE = Plan(code="free", name="Free", daily_call_limit=2, monthly_call_limit=10)
UNLIMITED = Plan(
    code="enterprise", name="Enterprise", daily_call_limit=None, monthly_call_limit=None
)
NOW = datetime(2026, 12, 15, 13, 30, tzinfo=UTC)
# Captured at import, before the autouse fixture replaces it with a no-op.
_REAL_WRITE_ROWS = metering._write_rows


def _principal(
    user_id: str = "user-1",
    key_id: str | None = "key-1",
    scopes: tuple[str, ...] = ("search:read", "judgments:read"),
) -> MagicMock:
    principal = MagicMock()
    principal.id = user_id
    principal.mcp_key_id = key_id
    principal.mcp_scopes = list(scopes)
    return principal


@pytest.fixture
def bound():
    token = set_principal(_principal())
    yield
    reset_principal(token)


@pytest.fixture
def quotas_on(monkeypatch):
    monkeypatch.setenv("MCP_QUOTAS_ENABLED", "true")
    monkeypatch.setenv("REDIS_HOST", "redis.test")
    monkeypatch.setattr(metering, "_now", lambda: NOW)
    monkeypatch.setattr(metering, "_last_warned", {})


class _FakeScript:
    """Stands in for the registered Lua script; records what it was sent."""

    def __init__(self, result: list[int] | Exception) -> None:
        self.result = result
        self.calls: list[dict[str, Any]] = []

    async def __call__(self, keys: list[str], args: list[int]) -> list[int]:
        self.calls.append({"keys": keys, "args": args})
        if isinstance(self.result, Exception):
            raise self.result
        return self.result


# --------------------------------------------------------------------------- #
# Windows and messages
# --------------------------------------------------------------------------- #


@pytest.mark.unit
class TestWindows:
    def test_day_resets_at_next_utc_midnight(self):
        assert day_reset(NOW) == datetime(2026, 12, 16, tzinfo=UTC)

    def test_month_resets_on_the_first_and_rolls_the_year(self):
        assert month_reset(NOW) == datetime(2027, 1, 1, tzinfo=UTC)
        assert month_reset(datetime(2026, 3, 31, 23, 59, tzinfo=UTC)) == datetime(
            2026, 4, 1, tzinfo=UTC
        )

    def test_counter_keys_are_per_user_and_calendar_window(self):
        assert counter_keys("u", NOW) == (
            "mcp:quota:u:d:20261215",
            "mcp:quota:u:m:202612",
        )


@pytest.mark.unit
class TestQuotaExceededMessage:
    def test_names_plan_limit_reset_and_contact(self, monkeypatch):
        monkeypatch.setenv("MCP_UPGRADE_CONTACT", "sales@example.test")
        message = str(QuotaExceededError(FREE, "day", NOW))
        assert "'free' plan" in message
        assert "2 tool calls per day" in message
        assert "2026-12-16T00:00:00Z" in message
        assert "sales@example.test" in message
        assert "upgrade" in message

    def test_monthly_window(self, monkeypatch):
        monkeypatch.delenv("MCP_UPGRADE_CONTACT", raising=False)
        monkeypatch.setenv("NEXT_PUBLIC_SITE_URL", "https://site.test/")
        error = QuotaExceededError(FREE, "month", NOW)
        assert error.limit == 10
        assert error.resets_at == datetime(2027, 1, 1, tzinfo=UTC)
        assert "per calendar month" in str(error)
        assert "https://site.test/contact" in str(error)

    def test_contact_has_a_default(self, monkeypatch):
        monkeypatch.delenv("MCP_UPGRADE_CONTACT", raising=False)
        monkeypatch.delenv("NEXT_PUBLIC_SITE_URL", raising=False)
        assert "Contact" in metering.upgrade_contact()

    def test_is_a_permission_error(self):
        # FastMCP turns any exception into a tool error; PermissionError keeps
        # it in the same family as MissingScopeError.
        assert issubclass(QuotaExceededError, PermissionError)


# --------------------------------------------------------------------------- #
# Plan lookup
# --------------------------------------------------------------------------- #


@pytest.mark.unit
class TestGetPlan:
    def test_caches_the_plan(self, monkeypatch):
        fetch = MagicMock(return_value=FREE)
        monkeypatch.setattr(metering, "_fetch_plan", fetch)
        assert get_plan("u") == FREE
        assert get_plan("u") == FREE
        assert fetch.call_count == 1

    def test_cache_can_be_disabled(self, monkeypatch):
        monkeypatch.setenv("MCP_PLAN_CACHE_SECONDS", "0")
        fetch = MagicMock(return_value=FREE)
        monkeypatch.setattr(metering, "_fetch_plan", fetch)
        get_plan("u")
        get_plan("u")
        assert fetch.call_count == 2

    def test_failure_reuses_a_stale_plan(self, monkeypatch):
        monkeypatch.setattr(metering, "_fetch_plan", MagicMock(return_value=FREE))
        get_plan("u")
        # Expire the entry, then make the database fail.
        metering._plan_cache["u"] = (FREE, 0.0)
        monkeypatch.setattr(
            metering, "_fetch_plan", MagicMock(side_effect=RuntimeError("db down"))
        )
        assert get_plan("u") == FREE

    def test_failure_with_nothing_cached_fails_open(self, monkeypatch):
        monkeypatch.setattr(
            metering, "_fetch_plan", MagicMock(side_effect=RuntimeError("db down"))
        )
        assert get_plan("u") is None

    def test_missing_plan_row_fails_open(self, monkeypatch):
        monkeypatch.setattr(metering, "_fetch_plan", MagicMock(return_value=None))
        assert get_plan("u") is None

    def test_fetch_maps_the_rpc_row(self, monkeypatch):
        admin = MagicMock()
        admin.rpc.return_value.execute.return_value.data = [
            {
                "plan_code": "pro",
                "plan_name": "Pro",
                "daily_call_limit": 5,
                "monthly_call_limit": None,
            }
        ]
        monkeypatch.setattr(
            "app.core.auth_jwt.get_admin_supabase_client", lambda: admin
        )
        assert metering._fetch_plan("u") == Plan("pro", "Pro", 5, None)
        admin.rpc.assert_called_once_with("mcp_effective_plan", {"p_user_id": "u"})


# --------------------------------------------------------------------------- #
# charge_call
# --------------------------------------------------------------------------- #


@pytest.mark.unit
class TestChargeCall:
    async def test_kill_switch_serves_unmetered(self, quotas_on, monkeypatch):
        monkeypatch.setenv("MCP_QUOTAS_ENABLED", "false")
        plan = MagicMock()
        monkeypatch.setattr(metering, "get_plan", plan)
        decision = await charge_call("u")
        assert decision == QuotaDecision(allowed=True, enforced=False)
        plan.assert_not_called()

    async def test_without_redis_serves_unmetered(self, quotas_on, monkeypatch):
        monkeypatch.setenv("REDIS_HOST", "")
        decision = await charge_call("u")
        assert decision.allowed and not decision.enforced

    async def test_without_a_plan_serves_unmetered(self, quotas_on, monkeypatch):
        monkeypatch.setattr(metering, "get_plan", lambda _u: None)
        decision = await charge_call("u")
        assert decision.allowed and not decision.enforced

    async def test_sends_limits_and_ttls_to_the_script(self, quotas_on, monkeypatch):
        script = _FakeScript([1, 1, 1, 0])
        monkeypatch.setattr(metering, "get_plan", lambda _u: FREE)
        monkeypatch.setattr(metering, "_quota_script", lambda: script)
        decision = await charge_call("u")
        assert decision == QuotaDecision(
            allowed=True, enforced=True, plan=FREE, day_used=1, month_used=1
        )
        [call] = script.calls
        assert call["keys"] == ["mcp:quota:u:d:20261215", "mcp:quota:u:m:202612"]
        assert call["args"][:2] == [2, 10]

    async def test_unlimited_is_minus_one(self, quotas_on, monkeypatch):
        script = _FakeScript([1, 7, 70, 0])
        monkeypatch.setattr(metering, "get_plan", lambda _u: UNLIMITED)
        monkeypatch.setattr(metering, "_quota_script", lambda: script)
        await charge_call("u")
        assert script.calls[0]["args"][:2] == [-1, -1]

    @pytest.mark.parametrize(("code", "window"), [(1, "day"), (2, "month")])
    async def test_rejection_names_the_window(
        self, quotas_on, monkeypatch, code, window
    ):
        monkeypatch.setattr(metering, "get_plan", lambda _u: FREE)
        monkeypatch.setattr(
            metering, "_quota_script", lambda: _FakeScript([0, 2, 2, code])
        )
        decision = await charge_call("u")
        assert not decision.allowed
        assert decision.enforced
        assert decision.exceeded == window

    async def test_redis_error_fails_open_and_warns(self, quotas_on, monkeypatch):
        monkeypatch.setattr(metering, "get_plan", lambda _u: FREE)
        monkeypatch.setattr(
            metering, "_quota_script", lambda: _FakeScript(ConnectionError("down"))
        )
        warned: list[str] = []
        monkeypatch.setattr(metering.logger, "warning", warned.append)
        decision = await charge_call("u")
        assert decision.allowed and not decision.enforced
        assert decision.plan == FREE
        assert any("unmetered" in w for w in warned)

    async def test_warnings_are_rate_limited(self, quotas_on, monkeypatch):
        monkeypatch.setattr(metering, "get_plan", lambda _u: FREE)
        monkeypatch.setattr(
            metering, "_quota_script", lambda: _FakeScript(ConnectionError("down"))
        )
        warned: list[str] = []
        monkeypatch.setattr(metering.logger, "warning", warned.append)
        for _ in range(5):
            await charge_call("u")
        assert len(warned) == 1


# --------------------------------------------------------------------------- #
# metered
# --------------------------------------------------------------------------- #


@pytest.mark.unit
class TestMetered:
    async def test_over_quota_raises_and_skips_the_tool(self, bound, monkeypatch):
        async def deny(_user_id):
            return QuotaDecision(
                allowed=False, enforced=True, plan=FREE, day_used=2, exceeded="day"
            )

        monkeypatch.setattr(metering, "charge_call", deny)
        tool = MagicMock()

        async def search_judgments() -> list:
            tool()
            return []

        with pytest.raises(QuotaExceededError, match="'free' plan"):
            await metered(search_judgments)()
        tool.assert_not_called()

    async def test_within_quota_runs_the_tool(self, bound, monkeypatch):
        charged: list[str] = []

        async def allow(user_id):
            charged.append(user_id)
            return QuotaDecision(allowed=True, enforced=True, plan=FREE)

        monkeypatch.setattr(metering, "charge_call", allow)

        async def search_judgments() -> list:
            return [1]

        assert await metered(search_judgments)() == [1]
        assert charged == ["user-1"]

    async def test_no_principal_charges_nothing(self, monkeypatch):
        charge = MagicMock()
        monkeypatch.setattr(metering, "charge_call", charge)

        async def search_judgments() -> str:
            return "ran"

        assert await metered(search_judgments)() == "ran"
        charge.assert_not_called()

    def test_keeps_the_tool_signature(self):
        async def search_judgments(query: str, limit: int = 5) -> list:
            """Doc."""
            return []

        wrapped = metered(search_judgments)
        assert wrapped.__name__ == "search_judgments"
        assert wrapped.__doc__ == "Doc."
        assert wrapped.__wrapped__ is search_judgments


# --------------------------------------------------------------------------- #
# Registration layering (server._register)
# --------------------------------------------------------------------------- #


@pytest.mark.unit
class TestRegistrationLayering:
    @pytest.fixture
    def events(self, monkeypatch) -> list[dict[str, Any]]:
        calls: list[dict[str, Any]] = []
        monkeypatch.setattr(
            usage,
            "emit_app_event_in_background",
            lambda name, **kw: calls.append({"event_name": name, **kw}),
        )
        return calls

    def _tool(self):
        async def search_judgments() -> list:
            return [1, 2]

        return server._register(search_judgments)

    async def test_scope_denial_spends_no_quota_and_is_an_error(
        self, events, monkeypatch
    ):
        charge = MagicMock()
        monkeypatch.setattr(metering, "charge_call", charge)
        token = set_principal(_principal(scopes=("judgments:read",)))
        try:
            with pytest.raises(MissingScopeError):
                await self._tool()()
        finally:
            reset_principal(token)
        charge.assert_not_called()
        [row] = metering.rollup.drain()
        assert (row["calls"], row["errors"]) == (1, 1)

    async def test_over_quota_is_recorded_as_an_error(self, events, monkeypatch):
        async def deny(_user_id):
            return QuotaDecision(
                allowed=False, enforced=True, plan=FREE, month_used=10, exceeded="month"
            )

        monkeypatch.setattr(metering, "charge_call", deny)
        token = set_principal(_principal())
        try:
            with pytest.raises(QuotaExceededError):
                await self._tool()()
        finally:
            reset_principal(token)
        assert events[0]["properties"]["outcome"] == "QuotaExceededError"
        [row] = metering.rollup.drain()
        assert row == {
            "user_id": "user-1",
            "key_id": "key-1",
            "day": metering._now().date().isoformat(),
            "tool": "search_judgments",
            "calls": 1,
            "errors": 1,
        }

    async def test_success_is_counted_once(self, events, monkeypatch):
        async def allow(_user_id):
            return QuotaDecision(allowed=True, enforced=True, plan=FREE)

        monkeypatch.setattr(metering, "charge_call", allow)
        token = set_principal(_principal())
        try:
            assert await self._tool()() == [1, 2]
            assert await self._tool()() == [1, 2]
        finally:
            reset_principal(token)
        [row] = metering.rollup.drain()
        assert (row["calls"], row["errors"]) == (2, 0)
        assert [e["properties"]["outcome"] for e in events] == ["ok", "ok"]


# --------------------------------------------------------------------------- #
# Rollup
# --------------------------------------------------------------------------- #


@pytest.mark.unit
class TestUsageRollup:
    def test_aggregates_per_user_key_day_tool(self):
        rollup = UsageRollup(interval_seconds=3600)
        a = ("u", "k1", "2026-12-15", "search_judgments")
        b = ("u", "k2", "2026-12-15", "search_judgments")
        rollup.record(a, error=False)
        rollup.record(a, error=True)
        rollup.record(b, error=False)
        rows = sorted(rollup.drain(), key=lambda r: r["key_id"])
        assert [(r["key_id"], r["calls"], r["errors"]) for r in rows] == [
            ("k1", 2, 1),
            ("k2", 1, 0),
        ]
        assert rollup.drain() == []

    def test_due_by_time_or_size(self, monkeypatch):
        rollup = UsageRollup(interval_seconds=3600)
        assert not rollup.due()
        rollup.record(("u", "k", "d", "t"), error=False)
        assert not rollup.due()
        monkeypatch.setattr(metering, "_FLUSH_MAX_KEYS", 1)
        assert rollup.due()
        monkeypatch.setattr(metering, "_FLUSH_MAX_KEYS", 500)
        assert UsageRollup(interval_seconds=0).due() is False  # empty never due
        timed = UsageRollup(interval_seconds=0)
        timed.record(("u", "k", "d", "t"), error=False)
        assert timed.due()

    def test_interval_reads_env(self, monkeypatch):
        monkeypatch.setenv("MCP_USAGE_FLUSH_SECONDS", "7")
        assert UsageRollup().interval_seconds == 7

    def test_requeue_merges_back(self):
        rollup = UsageRollup(interval_seconds=3600)
        rollup.record(("u", "k", "d", "t"), error=True)
        rows = rollup.drain()
        rollup.record(("u", "k", "d", "t"), error=False)
        rollup.requeue(rows)
        [row] = rollup.drain()
        assert (row["calls"], row["errors"]) == (2, 1)

    def test_requeue_drops_when_full(self, monkeypatch):
        monkeypatch.setattr(metering, "_MAX_BUFFERED_KEYS", 1)
        rollup = UsageRollup(interval_seconds=3600)
        rollup.record(("u", "k", "d", "t1"), error=False)
        rollup.requeue(
            [
                {
                    "user_id": "u",
                    "key_id": "k",
                    "day": "d",
                    "tool": "t2",
                    "calls": 1,
                    "errors": 0,
                }
            ]
        )
        assert rollup.pending_calls() == 1


@pytest.mark.unit
class TestRecordToolCall:
    def test_counts_the_bound_key(self, bound):
        record_tool_call("get_judgment", error=False)
        [row] = metering.rollup.drain()
        assert (row["user_id"], row["key_id"], row["tool"]) == (
            "user-1",
            "key-1",
            "get_judgment",
        )

    def test_skips_a_principal_without_a_key_id(self):
        token = set_principal(_principal(key_id=None))
        try:
            record_tool_call("get_judgment", error=False)
        finally:
            reset_principal(token)
        assert metering.rollup.drain() == []

    def test_skips_without_a_principal(self):
        record_tool_call("get_judgment", error=True)
        assert metering.rollup.drain() == []

    def test_flushes_when_due(self, bound, monkeypatch):
        flushed = MagicMock()
        monkeypatch.setattr(metering, "flush_usage_in_background", flushed)
        monkeypatch.setattr(metering.rollup, "due", lambda: True)
        record_tool_call("get_judgment", error=False)
        flushed.assert_called_once()

    def test_never_raises(self, bound, monkeypatch):
        def boom(*_a, **_k):
            raise RuntimeError("x")

        monkeypatch.setattr(metering.rollup, "record", boom)
        record_tool_call("get_judgment", error=False)


@pytest.mark.unit
class TestFlush:
    def test_background_flush_writes_the_batch(self, monkeypatch):
        written: list[list[dict]] = []
        monkeypatch.setattr(metering, "_write_rows", written.append)
        rollup = UsageRollup(interval_seconds=3600)
        rollup.record(("u", "k", "d", "t"), error=False)
        metering.flush_usage_in_background(rollup)
        metering._executor.submit(lambda: None).result(timeout=5)
        assert written and written[0][0]["calls"] == 1
        assert rollup.pending_calls() == 0

    def test_failed_write_is_requeued(self, monkeypatch):
        def fail(_rows):
            raise RuntimeError("db down")

        monkeypatch.setattr(metering, "_write_rows", fail)
        monkeypatch.setattr(metering, "_last_warned", {})
        rollup = UsageRollup(interval_seconds=3600)
        rollup.record(("u", "k", "d", "t"), error=False)
        metering.flush_usage_in_background(rollup)
        metering._executor.submit(lambda: None).result(timeout=5)
        assert rollup.pending_calls() == 1
        assert not metering._flush_in_flight.is_set()

    def test_flush_now_never_raises(self, monkeypatch):
        def fail(_rows):
            raise RuntimeError("db down")

        monkeypatch.setattr(metering, "_write_rows", fail)
        rollup = UsageRollup(interval_seconds=3600)
        rollup.record(("u", "k", "d", "t"), error=False)
        metering.flush_usage_now(rollup)

    def test_write_rows_calls_the_rpc(self, monkeypatch):
        admin = MagicMock()
        monkeypatch.setattr(
            "app.core.auth_jwt.get_admin_supabase_client", lambda: admin
        )
        rows = [{"user_id": "u"}]
        # The autouse fixture stubs _write_rows; exercise the real one.
        _REAL_WRITE_ROWS(rows)
        admin.rpc.assert_called_once_with("mcp_record_usage", {"p_rows": rows})


# --------------------------------------------------------------------------- #
# The Lua script, against a real Redis (opt-in)
# --------------------------------------------------------------------------- #

REDIS_URL = os.getenv("MCP_TEST_REDIS_URL", "")


@pytest.mark.integration
@pytest.mark.skipif(not REDIS_URL, reason="MCP_TEST_REDIS_URL is not set")
class TestQuotaScriptAgainstRedis:
    @pytest.fixture
    async def script(self):
        import redis.asyncio as aioredis

        client = aioredis.Redis.from_url(REDIS_URL, decode_responses=True)
        prefix = f"mcp:quota:test-{uuid.uuid4().hex}"
        keys = [f"{prefix}:d", f"{prefix}:m"]
        script = client.register_script(metering.QUOTA_LUA)

        async def run(daily: int, monthly: int) -> list[int]:
            return await script(keys=keys, args=[daily, monthly, 60, 120])

        yield run, client, keys
        await client.delete(*keys)
        await client.aclose()

    async def test_counts_until_the_daily_limit_then_rejects_without_counting(
        self, script
    ):
        run, client, keys = script
        assert await run(2, 10) == [1, 1, 1, 0]
        assert await run(2, 10) == [1, 2, 2, 0]
        assert await run(2, 10) == [0, 2, 2, 1]
        assert await run(2, 10) == [0, 2, 2, 1]
        assert await client.mget(*keys) == ["2", "2"]

    async def test_monthly_limit_applies(self, script):
        run, _client, _keys = script
        assert await run(-1, 1) == [1, 1, 1, 0]
        assert await run(-1, 1) == [0, 1, 1, 2]

    async def test_unlimited_always_counts_and_sets_ttls(self, script):
        run, client, keys = script
        for _ in range(3):
            await run(-1, -1)
        assert await client.mget(*keys) == ["3", "3"]
        assert 0 < await client.ttl(keys[0]) <= 60
        assert 60 < await client.ttl(keys[1]) <= 120

    async def test_charge_call_end_to_end(self, monkeypatch):
        from urllib.parse import urlparse

        parsed = urlparse(REDIS_URL)
        monkeypatch.setenv("MCP_QUOTAS_ENABLED", "true")
        monkeypatch.setenv("REDIS_HOST", parsed.hostname or "localhost")
        monkeypatch.setenv("REDIS_PORT", str(parsed.port or 6379))
        monkeypatch.setenv(
            "MCP_QUOTA_REDIS_DB", (parsed.path or "/0").lstrip("/") or "0"
        )
        monkeypatch.setattr(metering, "get_plan", lambda _u: FREE)
        monkeypatch.setattr(metering, "_redis_state", {})
        user = f"test-{uuid.uuid4().hex}"
        try:
            first = await charge_call(user)
            second = await charge_call(user)
            third = await charge_call(user)
            assert (first.allowed, second.allowed, third.allowed) == (True, True, False)
            assert third.exceeded == "day"
            assert await metering.read_counters(user) == (2, 2)
        finally:
            client = metering._redis()
            await client.delete(*counter_keys(user, metering._now()))
            await client.aclose()
