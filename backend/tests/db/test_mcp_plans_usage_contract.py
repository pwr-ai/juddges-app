"""MCP plans, plan assignment and the usage rollup behave as metering assumes.

`juddges_mcp.metering` reads a user's limits through `mcp_effective_plan` and
writes batched usage through `mcp_record_usage`; `GET /mcp/usage` and the
operator's invoice SQL read `mcp_usage_daily`. All of it is service-role only.
"""

from __future__ import annotations

import json
import uuid

import psycopg.errors
import pytest

from tests.db.conftest import (
    MIGRATIONS_DIR,
    SCRATCH_DB,
    _database_url,
    _psql,
    _with_database,
)

pytestmark = pytest.mark.db

MIGRATION = MIGRATIONS_DIR / "20261216000001_create_mcp_plans_and_usage.sql"
TABLES = ("mcp_plans", "mcp_user_plans", "mcp_usage_daily")


def _exec(conn, sql: str, params: tuple = ()):
    with conn.cursor() as cur:
        cur.execute(sql, params)
        return cur.fetchall() if cur.description else []


def _key(conn, user_id: str) -> str:
    key_id = str(uuid.uuid4())
    _exec(
        conn,
        "INSERT INTO public.mcp_api_keys (id, user_id, token_hash, prefix) "
        "VALUES (%s, %s, %s, 'jdg_mcp_test0000')",
        (key_id, user_id, uuid.uuid4().hex),
    )
    return key_id


def _record(conn, rows: list[dict]) -> int:
    [(affected,)] = _exec(
        conn, "SELECT public.mcp_record_usage(%s::jsonb)", (json.dumps(rows),)
    )
    return affected


def _usage(conn, user_id: str) -> list[tuple]:
    return _exec(
        conn,
        "SELECT key_id::text, day::text, tool, calls, errors "
        "FROM public.mcp_usage_daily WHERE user_id = %s ORDER BY day, tool",
        (user_id,),
    )


@pytest.fixture
def user(make_user):
    return make_user(str(uuid.uuid4()))


@pytest.fixture
def other(make_user):
    return make_user(str(uuid.uuid4()))


def test_migration_file_exists() -> None:
    assert MIGRATION.exists(), f"{MIGRATION.name} is missing"


def test_migration_is_rerunnable_and_keeps_operator_limits(conn, migrated_database):
    _exec(conn, "UPDATE public.mcp_plans SET daily_call_limit = 7 WHERE code = 'pro'")
    try:
        result = _psql(_with_database(_database_url(), SCRATCH_DB), sql_file=MIGRATION)
        assert result.returncode == 0, result.stderr
        assert _exec(
            conn, "SELECT daily_call_limit FROM public.mcp_plans WHERE code = 'pro'"
        ) == [(7,)]
    finally:
        _exec(
            conn,
            "UPDATE public.mcp_plans SET daily_call_limit = 2000 WHERE code = 'pro'",
        )


def test_seeded_plans_exist_and_enterprise_is_unlimited(conn) -> None:
    rows = {
        code: (daily, monthly)
        for code, daily, monthly in _exec(
            conn,
            "SELECT code, daily_call_limit, monthly_call_limit FROM public.mcp_plans",
        )
    }
    assert {"free", "pro", "enterprise"} <= set(rows)
    assert rows["enterprise"] == (None, None)
    assert all(v is not None for v in rows["free"])


def test_user_without_assignment_gets_free(conn, user) -> None:
    [(code, name, daily, monthly)] = _exec(
        conn, "SELECT * FROM public.mcp_effective_plan(%s)", (user,)
    )
    assert code == "free"
    assert name
    assert daily is not None and monthly is not None


def test_assignment_changes_the_effective_plan(conn, user) -> None:
    _exec(
        conn,
        "INSERT INTO public.mcp_user_plans (user_id, plan_code) VALUES (%s, 'enterprise')",
        (user,),
    )
    [(code, _name, daily, monthly)] = _exec(
        conn, "SELECT * FROM public.mcp_effective_plan(%s)", (user,)
    )
    assert (code, daily, monthly) == ("enterprise", None, None)


def test_unknown_plan_code_is_rejected(conn, user) -> None:
    with pytest.raises(psycopg.errors.ForeignKeyViolation):
        _exec(
            conn,
            "INSERT INTO public.mcp_user_plans (user_id, plan_code) VALUES (%s, 'gold')",
            (user,),
        )


def test_assigned_plan_cannot_be_deleted(conn, user) -> None:
    _exec(
        conn,
        "INSERT INTO public.mcp_user_plans (user_id, plan_code) VALUES (%s, 'pro')",
        (user,),
    )
    with pytest.raises(psycopg.errors.ForeignKeyViolation):
        _exec(conn, "DELETE FROM public.mcp_plans WHERE code = 'pro'")


def test_record_usage_is_additive_and_sums_duplicates(conn, user) -> None:
    key = _key(conn, user)
    row = {
        "user_id": user,
        "key_id": key,
        "day": "2026-12-01",
        "tool": "search_judgments",
        "calls": 2,
        "errors": 1,
    }
    assert _record(conn, [row, {**row, "calls": 3, "errors": 0}]) == 1
    _record(conn, [{**row, "calls": 1, "errors": 1}])
    assert _usage(conn, user) == [(key, "2026-12-01", "search_judgments", 6, 2)]


def test_record_usage_skips_rows_whose_key_is_not_the_users(conn, user, other) -> None:
    mine = _key(conn, user)
    theirs = _key(conn, other)
    base = {"day": "2026-12-02", "tool": "get_judgment", "calls": 1, "errors": 0}
    affected = _record(
        conn,
        [
            {**base, "user_id": user, "key_id": mine},
            # Attributes another user's key to `user`: dropped, not an error.
            {**base, "user_id": user, "key_id": theirs},
            # A key that does not exist (account erased mid-batch): dropped.
            {**base, "user_id": user, "key_id": str(uuid.uuid4())},
        ],
    )
    assert affected == 1
    assert _usage(conn, user) == [(mine, "2026-12-02", "get_judgment", 1, 0)]
    assert _usage(conn, other) == []


def test_record_usage_clamps_errors_to_calls_and_ignores_empty_rows(conn, user):
    key = _key(conn, user)
    base = {"user_id": user, "key_id": key, "tool": "get_extracted_fields"}
    _record(
        conn,
        [
            {**base, "day": "2026-12-03", "calls": 1, "errors": 5},
            {**base, "day": "2026-12-04", "calls": 0, "errors": 0},
        ],
    )
    assert _usage(conn, user) == [(key, "2026-12-03", "get_extracted_fields", 1, 1)]
    assert _record(conn, []) == 0


def test_direct_insert_cannot_attribute_another_users_key(conn, user, other):
    theirs = _key(conn, other)
    with pytest.raises(psycopg.errors.ForeignKeyViolation):
        _exec(
            conn,
            "INSERT INTO public.mcp_usage_daily (user_id, key_id, tool, calls) "
            "VALUES (%s, %s, 'search_judgments', 1)",
            (user, theirs),
        )


def test_account_deletion_cascades(conn, make_user) -> None:
    doomed = make_user(str(uuid.uuid4()))
    key = _key(conn, doomed)
    _exec(
        conn,
        "INSERT INTO public.mcp_user_plans (user_id, plan_code) VALUES (%s, 'pro')",
        (doomed,),
    )
    _record(
        conn,
        [
            {
                "user_id": doomed,
                "key_id": key,
                "day": "2026-12-05",
                "tool": "search_judgments",
                "calls": 1,
                "errors": 0,
            }
        ],
    )
    _exec(conn, "DELETE FROM auth.users WHERE id = %s", (doomed,))
    assert _usage(conn, doomed) == []
    assert (
        _exec(conn, "SELECT 1 FROM public.mcp_user_plans WHERE user_id = %s", (doomed,))
        == []
    )


@pytest.mark.parametrize("table", TABLES)
def test_tables_have_rls_and_no_api_role_grants(conn, table) -> None:
    [(rls,)] = _exec(
        conn,
        "SELECT relrowsecurity FROM pg_class WHERE oid = %s::regclass",
        (f"public.{table}",),
    )
    assert rls
    for role in ("anon", "authenticated"):
        for privilege in ("SELECT", "INSERT", "UPDATE", "DELETE"):
            [(granted,)] = _exec(
                conn,
                "SELECT has_table_privilege(%s, %s, %s)",
                (role, f"public.{table}", privilege),
            )
            assert not granted, f"{role} has {privilege} on {table}"


@pytest.mark.parametrize("table", TABLES)
def test_api_roles_read_nothing(as_user, as_role, user, table) -> None:
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        as_user(user, f"SELECT * FROM public.{table}")
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        as_role("anon", f"SELECT * FROM public.{table}")


@pytest.mark.parametrize(
    "signature",
    ("public.mcp_effective_plan(uuid)", "public.mcp_record_usage(jsonb)"),
)
def test_rpcs_are_service_role_only(conn, signature) -> None:
    for role, expected in (
        ("anon", False),
        ("authenticated", False),
        ("service_role", True),
    ):
        [(granted,)] = _exec(
            conn,
            "SELECT has_function_privilege(%s, %s, 'EXECUTE')",
            (role, signature),
        )
        assert granted is expected, f"{role} EXECUTE {signature}: {granted}"


def test_service_role_can_meter(as_role, conn, user) -> None:
    key = _key(conn, user)
    rows = json.dumps(
        [
            {
                "user_id": user,
                "key_id": key,
                "day": "2026-12-06",
                "tool": "search_judgments",
                "calls": 1,
                "errors": 0,
            }
        ]
    )
    assert as_role("service_role", "SELECT public.mcp_record_usage(%s::jsonb)", (rows,))
    [(code, *_rest)] = as_role(
        "service_role", "SELECT * FROM public.mcp_effective_plan(%s)", (user,)
    )
    assert code == "free"
