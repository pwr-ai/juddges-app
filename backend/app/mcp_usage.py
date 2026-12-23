"""GET /mcp/usage: the caller's MCP plan, limits and recent usage.

Like /mcp/keys, this depends on `get_current_user` (a Supabase JWT) and is
registered as a normal router before the /mcp mount, so an MCP key can never
reach it. The data comes from `mcp_effective_plan` and `mcp_usage_daily`
(service-role only) through the admin client, always filtered to the caller.

The "today" and "this month" totals are the Redis quota counters when Redis
answers (what enforcement sees), otherwise sums of the Postgres rollup, which
lags by up to one flush window (`MCP_USAGE_FLUSH_SECONDS`).
"""

from __future__ import annotations

import asyncio
from collections import defaultdict
from datetime import date, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from juddges_mcp import metering
from loguru import logger
from pydantic import BaseModel, Field

from app.core.auth_jwt import (
    AuthenticatedUser,
    get_admin_supabase_client,
    get_current_user,
)

router = APIRouter(prefix="/mcp/usage", tags=["mcp"])

WINDOW_DAYS = 30


class McpPlanInfo(BaseModel):
    code: str
    name: str
    daily_call_limit: int | None = Field(description="None = unlimited")
    monthly_call_limit: int | None = Field(description="None = unlimited")


class McpQuotaWindow(BaseModel):
    calls: int
    limit: int | None = Field(description="None = unlimited")
    resets_at: str = Field(description="ISO 8601, UTC")


class McpUsageRow(BaseModel):
    day: str
    key_id: str
    tool: str
    calls: int
    errors: int


class McpUsageByDay(BaseModel):
    day: str
    calls: int
    errors: int


class McpUsageByTool(BaseModel):
    tool: str
    calls: int
    errors: int


class McpUsageByKey(BaseModel):
    key_id: str
    name: str | None
    prefix: str | None
    revoked: bool
    calls: int
    errors: int


class McpUsageResponse(BaseModel):
    plan: McpPlanInfo
    today: McpQuotaWindow
    month: McpQuotaWindow
    counter_source: Literal["redis", "rollup"] = Field(
        description=(
            "Where today/month come from: the live Redis quota counters, or the "
            "Postgres rollup when Redis is unavailable (lags by one flush window)."
        )
    )
    window_days: int
    since: str
    by_day: list[McpUsageByDay]
    by_tool: list[McpUsageByTool]
    by_key: list[McpUsageByKey]
    rows: list[McpUsageRow]


def _read_plan(user_id: str) -> metering.Plan:
    plan = metering.get_plan(user_id)
    if plan is None:
        raise HTTPException(status_code=503, detail="MCP plan is unavailable")
    return plan


def _read_rows(user_id: str, since: date) -> list[dict]:
    response = (
        get_admin_supabase_client()
        .table("mcp_usage_daily")
        .select("day, key_id, tool, calls, errors")
        .eq("user_id", user_id)
        .gte("day", since.isoformat())
        .order("day", desc=True)
        .execute()
    )
    return response.data or []


def _read_keys(user_id: str) -> dict[str, dict]:
    response = (
        get_admin_supabase_client()
        .table("mcp_api_keys")
        .select("id, name, prefix, revoked_at")
        .eq("user_id", user_id)
        .execute()
    )
    return {row["id"]: row for row in (response.data or [])}


@router.get("", response_model=McpUsageResponse)
async def get_usage(
    user: AuthenticatedUser = Depends(get_current_user),
) -> McpUsageResponse:
    """The caller's plan, today/month against the limits, and the last 30 days."""
    now = metering._now()
    today = now.date()
    month_start = today.replace(day=1)
    window_start = today - timedelta(days=WINDOW_DAYS - 1)
    # Read from whichever is earlier so the month total can come from the
    # rollup when Redis is down, even late in a 31-day month.
    since = min(window_start, month_start)

    def _load() -> tuple[metering.Plan, list[dict], dict[str, dict]]:
        return _read_plan(user.id), _read_rows(user.id, since), _read_keys(user.id)

    try:
        # Sync Supabase calls: off the event loop.
        plan, raw_rows, keys = await asyncio.to_thread(_load)
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Failed to read MCP usage for {user.id}: {e}")
        raise HTTPException(status_code=500, detail="Could not read usage") from e

    rows = [
        McpUsageRow(
            day=str(r["day"]),
            key_id=str(r["key_id"]),
            tool=r["tool"],
            calls=int(r["calls"]),
            errors=int(r["errors"]),
        )
        for r in raw_rows
    ]
    window_rows = [r for r in rows if r.day >= window_start.isoformat()]

    day_totals: dict[str, list[int]] = defaultdict(lambda: [0, 0])
    tool_totals: dict[str, list[int]] = defaultdict(lambda: [0, 0])
    key_totals: dict[str, list[int]] = defaultdict(lambda: [0, 0])
    for r in window_rows:
        for bucket, name in (
            (day_totals, r.day),
            (tool_totals, r.tool),
            (key_totals, r.key_id),
        ):
            bucket[name][0] += r.calls
            bucket[name][1] += r.errors

    counters = await metering.read_counters(user.id)
    if counters is not None:
        today_calls, month_calls = counters
        source: Literal["redis", "rollup"] = "redis"
    else:
        # Rollup fallback. The rollup also counts calls the quota rejected
        # (Redis does not), so this is an upper bound of the quota counter.
        today_calls = sum(r.calls for r in rows if r.day == today.isoformat())
        month_calls = sum(r.calls for r in rows if r.day >= month_start.isoformat())
        source = "rollup"

    by_key = []
    for key_id, (calls, errors) in sorted(
        key_totals.items(), key=lambda item: -item[1][0]
    ):
        meta = keys.get(key_id, {})
        by_key.append(
            McpUsageByKey(
                key_id=key_id,
                name=meta.get("name"),
                prefix=meta.get("prefix"),
                revoked=bool(meta.get("revoked_at")),
                calls=calls,
                errors=errors,
            )
        )

    return McpUsageResponse(
        plan=McpPlanInfo(
            code=plan.code,
            name=plan.name,
            daily_call_limit=plan.daily_call_limit,
            monthly_call_limit=plan.monthly_call_limit,
        ),
        today=McpQuotaWindow(
            calls=today_calls,
            limit=plan.daily_call_limit,
            resets_at=metering.day_reset(now).isoformat(),
        ),
        month=McpQuotaWindow(
            calls=month_calls,
            limit=plan.monthly_call_limit,
            resets_at=metering.month_reset(now).isoformat(),
        ),
        counter_source=source,
        window_days=WINDOW_DAYS,
        since=window_start.isoformat(),
        by_day=[
            McpUsageByDay(day=d, calls=c, errors=e)
            for d, (c, e) in sorted(day_totals.items(), reverse=True)
        ],
        by_tool=[
            McpUsageByTool(tool=t, calls=c, errors=e)
            for t, (c, e) in sorted(tool_totals.items(), key=lambda i: -i[1][0])
        ],
        by_key=by_key,
        rows=window_rows,
    )
