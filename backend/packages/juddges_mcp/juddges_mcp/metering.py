"""Per-user plan quotas and the durable per-key usage rollup for MCP tools.

Two halves, both hooked in at tool registration (`juddges_mcp/server.py`),
never in the tools themselves:

Quota (hot path). `metered(tool)` charges one call against the caller's
plan before the tool runs. The plan comes from Postgres
(`mcp_effective_plan`, cached in-process for `MCP_PLAN_CACHE_SECONDS`); the
counters live in Redis, one per user per UTC day and one per user per UTC
calendar month, so a quota spans all of a user's keys. Check-and-increment is
a single Lua script: atomic across workers, one round trip, and a call over
the limit is rejected *without* being counted, so the counter never exceeds
the limit. Over the limit, the tool raises `QuotaExceededError`, which FastMCP
returns to the client as a tool error naming the limit, the reset time and how
to upgrade.

Failure mode: fail OPEN. When Redis is not configured or unreachable, or the
plan cannot be read, the call is served unmetered and a warning is logged (at
most once per `_WARN_INTERVAL_SECONDS` per cause). Blocking a paying customer
because a counter store blinked is worse than a few unmetered calls; the
per-key rate limit (`app/mcp_rate_limit.py`) still bounds abuse, and the
Postgres rollup below still records every call for invoicing.

Rollup (off the hot path). `record_tool_call` is called by
`juddges_mcp.usage.instrumented` after every call (the single instrumentation
path) and adds one to an in-memory counter keyed by (user, key, UTC day,
tool). At most every `MCP_USAGE_FLUSH_SECONDS`, or once the buffer holds
`_FLUSH_MAX_KEYS` keys, the next call hands the batch to a one-thread pool
that upserts it through `mcp_record_usage`. A failed write puts the batch back
(bounded by `_MAX_BUFFERED_KEYS`), so a Postgres blip delays rows instead of
dropping them. Shutdown flushes what is left (`flush_usage_now`). A hard crash
loses at most one flush window of one worker.

Reconciliation. Redis counters decide quotas; `mcp_usage_daily` is the record
for invoicing. They count the same calls from different places and are never
synced: Redis does not count calls it rejected or calls served while it was
down, and the rollup can lose one window on a crash. `GET /mcp/usage` shows
the Redis counters when it can (what enforcement sees) and falls back to the
rollup. See docs/how-to/manage-mcp-plans.md.
"""

from __future__ import annotations

import asyncio
import functools
import os
import threading
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from typing import TYPE_CHECKING, Any, Literal

from loguru import logger

from juddges_mcp.principal import MissingPrincipalError, get_principal

if TYPE_CHECKING:
    from collections.abc import Awaitable, Callable

# --------------------------------------------------------------------------- #
# Configuration
# --------------------------------------------------------------------------- #

DEFAULT_PLAN_CACHE_SECONDS = 60
DEFAULT_FLUSH_SECONDS = 30
_FLUSH_MAX_KEYS = 500
_MAX_BUFFERED_KEYS = 20_000
_WARN_INTERVAL_SECONDS = 60
_DAY_TTL_SECONDS = 2 * 24 * 3600
_MONTH_TTL_SECONDS = 32 * 24 * 3600
_REDIS_TIMEOUT_SECONDS = 0.25
_KEY_NS = "mcp:quota"


def _env_seconds(name: str, default: int) -> int:
    try:
        return max(0, int(os.getenv(name, default)))
    except ValueError:
        return default


def quotas_enabled() -> bool:
    """Kill switch: MCP_QUOTAS_ENABLED=false serves every call unmetered.

    Read per call so an operator can lift quotas during an incident with an
    env change and restart, no deploy. The usage rollup keeps recording.
    """
    return os.getenv("MCP_QUOTAS_ENABLED", "true").strip().lower() not in {
        "0",
        "false",
        "no",
        "off",
    }


def upgrade_contact() -> str:
    """Where an over-quota caller is told to go to upgrade."""
    explicit = os.getenv("MCP_UPGRADE_CONTACT", "").strip()
    if explicit:
        return explicit
    site = os.getenv("NEXT_PUBLIC_SITE_URL", "").strip().rstrip("/")
    if site:
        return f"{site}/contact"
    return "the Juddges team through the Contact page"


# --------------------------------------------------------------------------- #
# Rate-limited warnings (fail-open must be visible, not noisy)
# --------------------------------------------------------------------------- #

_last_warned: dict[str, float] = {}


def _warn(cause: str, message: str) -> None:
    now = time.monotonic()
    last = _last_warned.get(cause)
    if last is not None and now - last < _WARN_INTERVAL_SECONDS:
        return
    _last_warned[cause] = now
    logger.warning(message)


# --------------------------------------------------------------------------- #
# Plans
# --------------------------------------------------------------------------- #


@dataclass(frozen=True)
class Plan:
    """A user's effective plan. A None limit means unlimited."""

    code: str
    name: str
    daily_call_limit: int | None
    monthly_call_limit: int | None


_plan_cache: dict[str, tuple[Plan, float]] = {}
_PLAN_CACHE_MAX = 4096


def _fetch_plan(user_id: str) -> Plan | None:
    """Read the user's effective plan from Postgres (sync; call off the loop)."""
    from app.core.auth_jwt import get_admin_supabase_client

    response = (
        get_admin_supabase_client()
        .rpc("mcp_effective_plan", {"p_user_id": user_id})
        .execute()
    )
    rows = response.data or []
    if not rows:
        return None
    row = rows[0]
    return Plan(
        code=row["plan_code"],
        name=row.get("plan_name") or row["plan_code"],
        daily_call_limit=row.get("daily_call_limit"),
        monthly_call_limit=row.get("monthly_call_limit"),
    )


def get_plan(user_id: str) -> Plan | None:
    """The user's plan, cached; None when it cannot be determined.

    On a read failure the last cached plan is reused even if stale, so a
    Postgres blip does not briefly lift every quota. With nothing cached the
    caller fails open.
    """
    now = time.monotonic()
    cached = _plan_cache.get(user_id)
    if cached is not None and cached[1] > now:
        return cached[0]
    try:
        plan = _fetch_plan(user_id)
    except Exception as exc:
        _warn("plan", f"MCP plan lookup failed, quotas fail open: {exc}")
        return cached[0] if cached else None
    if plan is None:
        _warn(
            "plan-missing",
            "mcp_effective_plan returned no row (is the 'free' plan missing from "
            "mcp_plans?); MCP quotas fail open",
        )
        return None
    ttl = _env_seconds("MCP_PLAN_CACHE_SECONDS", DEFAULT_PLAN_CACHE_SECONDS)
    if ttl:
        if len(_plan_cache) >= _PLAN_CACHE_MAX:
            _plan_cache.clear()
        _plan_cache[user_id] = (plan, now + ttl)
    return plan


def clear_plan_cache() -> None:
    _plan_cache.clear()


# --------------------------------------------------------------------------- #
# Windows
# --------------------------------------------------------------------------- #


def _now() -> datetime:
    return datetime.now(UTC)


def day_reset(now: datetime) -> datetime:
    """Start of the next UTC day."""
    return datetime(now.year, now.month, now.day, tzinfo=UTC) + timedelta(days=1)


def month_reset(now: datetime) -> datetime:
    """Start of the next UTC calendar month."""
    if now.month == 12:
        return datetime(now.year + 1, 1, 1, tzinfo=UTC)
    return datetime(now.year, now.month + 1, 1, tzinfo=UTC)


def counter_keys(user_id: str, now: datetime) -> tuple[str, str]:
    """The Redis keys for the user's current day and month counters."""
    return (
        f"{_KEY_NS}:{user_id}:d:{now:%Y%m%d}",
        f"{_KEY_NS}:{user_id}:m:{now:%Y%m}",
    )


# --------------------------------------------------------------------------- #
# Redis
# --------------------------------------------------------------------------- #

# KEYS[1] day counter, KEYS[2] month counter.
# ARGV[1] daily limit, ARGV[2] monthly limit (-1 = unlimited),
# ARGV[3] day TTL, ARGV[4] month TTL.
# Returns {allowed, day_used, month_used, exceeded} where exceeded is
# 0 none, 1 day, 2 month. A rejected call is not counted.
QUOTA_LUA = """
local d = tonumber(redis.call('GET', KEYS[1]) or '0')
local m = tonumber(redis.call('GET', KEYS[2]) or '0')
local dl = tonumber(ARGV[1])
local ml = tonumber(ARGV[2])
if dl >= 0 and d >= dl then return {0, d, m, 1} end
if ml >= 0 and m >= ml then return {0, d, m, 2} end
d = redis.call('INCR', KEYS[1])
redis.call('EXPIRE', KEYS[1], tonumber(ARGV[3]))
m = redis.call('INCR', KEYS[2])
redis.call('EXPIRE', KEYS[2], tonumber(ARGV[4]))
return {1, d, m, 0}
"""

_redis_state: dict[str, Any] = {}


def redis_configured() -> bool:
    """True when a Redis host is set; mirrors `guest_quota_configured`."""
    return bool(os.getenv("REDIS_HOST", "").strip())


def _redis() -> Any:
    """The async Redis client for the running loop, created on first use.

    Keyed on the loop: a redis.asyncio connection belongs to the loop that
    opened it, and tests (and stdio) may run more than one loop per process.
    """
    import redis.asyncio as aioredis

    from app.core.redis_policy import async_retry

    loop = asyncio.get_running_loop()
    if _redis_state.get("loop") is not loop:
        client = aioredis.Redis(
            host=os.getenv("REDIS_HOST", "localhost"),
            port=int(os.getenv("REDIS_PORT", "6379")),
            password=os.getenv("REDIS_AUTH") or None,
            db=int(os.getenv("MCP_QUOTA_REDIS_DB", "1")),
            decode_responses=True,
            socket_timeout=_REDIS_TIMEOUT_SECONDS,
            socket_connect_timeout=_REDIS_TIMEOUT_SECONDS,
            retry=async_retry(),
        )
        _redis_state.update(
            loop=loop, client=client, script=client.register_script(QUOTA_LUA)
        )
    return _redis_state["client"]


def _quota_script() -> Any:
    _redis()
    return _redis_state["script"]


# --------------------------------------------------------------------------- #
# Quota check
# --------------------------------------------------------------------------- #

Window = Literal["day", "month"]


@dataclass(frozen=True)
class QuotaDecision:
    allowed: bool
    enforced: bool
    plan: Plan | None = None
    day_used: int | None = None
    month_used: int | None = None
    exceeded: Window | None = None


_UNENFORCED = QuotaDecision(allowed=True, enforced=False)


class QuotaExceededError(PermissionError):
    """The caller's plan quota is spent. Its message is what the client reads."""

    def __init__(self, plan: Plan, window: Window, now: datetime) -> None:
        self.plan = plan
        self.window = window
        if window == "day":
            limit = plan.daily_call_limit
            period = "per day"
            self.resets_at = day_reset(now)
        else:
            limit = plan.monthly_call_limit
            period = "per calendar month"
            self.resets_at = month_reset(now)
        self.limit = limit
        super().__init__(
            f"MCP quota exceeded: your '{plan.code}' plan allows {limit} tool "
            f"calls {period} (UTC), shared by all your keys. It resets at "
            f"{self.resets_at:%Y-%m-%dT%H:%M:%SZ}. To raise the limit, contact "
            f"{upgrade_contact()} to upgrade your plan."
        )


def _limit_arg(limit: int | None) -> int:
    return -1 if limit is None else int(limit)


async def charge_call(user_id: str) -> QuotaDecision:
    """Check the user's quota and, if within it, count one call. Fails open."""
    if not quotas_enabled():
        return _UNENFORCED
    if not redis_configured():
        _warn("redis-unset", "REDIS_HOST is not set; MCP quotas are not enforced")
        return _UNENFORCED
    cached = _plan_cache.get(user_id)
    if cached is not None and cached[1] > time.monotonic():
        plan: Plan | None = cached[0]
    else:
        # A cache miss is a sync Supabase call: off the loop.
        plan = await asyncio.to_thread(get_plan, user_id)
    if plan is None:
        return _UNENFORCED
    now = _now()
    day_key, month_key = counter_keys(user_id, now)
    try:
        allowed, day_used, month_used, exceeded = await _quota_script()(
            keys=[day_key, month_key],
            args=[
                _limit_arg(plan.daily_call_limit),
                _limit_arg(plan.monthly_call_limit),
                _DAY_TTL_SECONDS,
                _MONTH_TTL_SECONDS,
            ],
        )
    except Exception as exc:
        _warn("redis", f"MCP quota counter unavailable, serving unmetered: {exc}")
        return QuotaDecision(allowed=True, enforced=False, plan=plan)
    window: Window | None = {1: "day", 2: "month"}.get(int(exceeded))
    return QuotaDecision(
        allowed=bool(int(allowed)),
        enforced=True,
        plan=plan,
        day_used=int(day_used),
        month_used=int(month_used),
        exceeded=window,
    )


async def read_counters(user_id: str) -> tuple[int, int] | None:
    """The user's current (day, month) Redis counters, or None if unavailable."""
    if not redis_configured():
        return None
    day_key, month_key = counter_keys(user_id, _now())
    try:
        day_raw, month_raw = await _redis().mget(day_key, month_key)
    except Exception as exc:
        _warn("redis-read", f"MCP quota counters unreadable: {exc}")
        return None
    return int(day_raw or 0), int(month_raw or 0)


def _caller() -> Any | None:
    try:
        return get_principal()
    except MissingPrincipalError:
        return None


def metered[**P, R](
    tool: Callable[P, Awaitable[R]],
) -> Callable[P, Awaitable[R]]:
    """Return `tool` wrapped to charge the caller's plan quota before each call.

    No principal means no one to charge: the call proceeds and the tool's own
    principal check (or `scoped`, which runs first) rejects it.
    """
    name = tool.__name__

    @functools.wraps(tool)
    async def wrapper(*args: P.args, **kwargs: P.kwargs) -> R:
        principal = _caller()
        user_id = getattr(principal, "id", None) if principal is not None else None
        if isinstance(user_id, str) and user_id:
            decision = await charge_call(user_id)
            if not decision.allowed and decision.plan and decision.exceeded:
                logger.info(
                    f"MCP call to {name} rejected: user {user_id} is over the "
                    f"{decision.exceeded} quota of plan {decision.plan.code!r}"
                )
                raise QuotaExceededError(decision.plan, decision.exceeded, _now())
        return await tool(*args, **kwargs)

    return wrapper


# --------------------------------------------------------------------------- #
# Durable rollup
# --------------------------------------------------------------------------- #

RollupKey = tuple[str, str, str, str]  # user_id, key_id, day (ISO), tool


class UsageRollup:
    """In-memory (user, key, day, tool) -> calls/errors for one worker process."""

    def __init__(self, interval_seconds: int | None = None) -> None:
        self._interval = interval_seconds
        self._lock = threading.Lock()
        self._calls: Counter[RollupKey] = Counter()
        self._errors: Counter[RollupKey] = Counter()
        self._window_started = time.monotonic()

    @property
    def interval_seconds(self) -> int:
        if self._interval is not None:
            return self._interval
        return _env_seconds("MCP_USAGE_FLUSH_SECONDS", DEFAULT_FLUSH_SECONDS)

    def record(self, key: RollupKey, *, error: bool) -> None:
        with self._lock:
            self._calls[key] += 1
            if error:
                self._errors[key] += 1

    def due(self) -> bool:
        with self._lock:
            if not self._calls:
                return False
            if len(self._calls) >= _FLUSH_MAX_KEYS:
                return True
            return time.monotonic() - self._window_started >= self.interval_seconds

    def drain(self) -> list[dict[str, Any]]:
        """Swap the counters out and return them as `mcp_record_usage` rows."""
        with self._lock:
            calls, self._calls = self._calls, Counter()
            errors, self._errors = self._errors, Counter()
            self._window_started = time.monotonic()
        return [
            {
                "user_id": user_id,
                "key_id": key_id,
                "day": day,
                "tool": tool,
                "calls": count,
                "errors": errors.get((user_id, key_id, day, tool), 0),
            }
            for (user_id, key_id, day, tool), count in calls.items()
        ]

    def requeue(self, rows: list[dict[str, Any]]) -> None:
        """Put a batch whose write failed back, unless the buffer is full."""
        with self._lock:
            if len(self._calls) + len(rows) > _MAX_BUFFERED_KEYS:
                logger.error(
                    f"MCP usage buffer full; dropped {len(rows)} rollup rows "
                    f"({sum(r['calls'] for r in rows)} calls)"
                )
                return
            for row in rows:
                key = (row["user_id"], row["key_id"], row["day"], row["tool"])
                self._calls[key] += row["calls"]
                if row["errors"]:
                    self._errors[key] += row["errors"]

    def pending_calls(self) -> int:
        with self._lock:
            return sum(self._calls.values())


rollup = UsageRollup()

# One thread: batches are written in order and never race each other.
_executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="mcp-usage")
_flush_in_flight = threading.Event()


def _write_rows(rows: list[dict[str, Any]]) -> None:
    from app.core.auth_jwt import get_admin_supabase_client

    get_admin_supabase_client().rpc("mcp_record_usage", {"p_rows": rows}).execute()


def _flush(rows: list[dict[str, Any]], target: UsageRollup) -> None:
    try:
        _write_rows(rows)
    except Exception as exc:
        _warn("rollup", f"MCP usage rollup write failed, will retry: {exc}")
        target.requeue(rows)
    finally:
        _flush_in_flight.clear()


def flush_usage_in_background(target: UsageRollup | None = None) -> None:
    """Hand the buffered rows to the writer thread; returns at once."""
    target = target or rollup
    if _flush_in_flight.is_set():
        return
    rows = target.drain()
    if not rows:
        return
    _flush_in_flight.set()
    try:
        _executor.submit(_flush, rows, target)
    except Exception as exc:
        _flush_in_flight.clear()
        target.requeue(rows)
        logger.warning(f"Could not schedule MCP usage flush: {exc}")


def flush_usage_now(target: UsageRollup | None = None) -> None:
    """Synchronous flush for shutdown. Never raises."""
    target = target or rollup
    rows = target.drain()
    if not rows:
        return
    try:
        _write_rows(rows)
        logger.info(f"Flushed {len(rows)} MCP usage rollup rows on shutdown")
    except Exception as exc:
        logger.error(
            f"MCP usage flush on shutdown failed; {len(rows)} rows lost: {exc}"
        )


def record_tool_call(tool: str, *, error: bool) -> None:
    """Count one finished tool call for the bound principal's key. Never raises.

    Called by `juddges_mcp.usage.instrumented`. A principal without a key id
    (not an MCP-key caller) has nothing to attribute the row to and is skipped.
    """
    try:
        principal = _caller()
        if principal is None:
            return
        user_id = getattr(principal, "id", None)
        key_id = getattr(principal, "mcp_key_id", None)
        if not (isinstance(user_id, str) and isinstance(key_id, str)):
            return
        day: date = _now().date()
        rollup.record((user_id, key_id, day.isoformat(), tool), error=error)
        if rollup.due():
            flush_usage_in_background()
    except Exception as exc:  # metering must never break a tool call
        logger.debug(f"MCP usage rollup record failed: {exc}")
