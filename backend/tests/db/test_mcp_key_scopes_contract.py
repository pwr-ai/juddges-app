"""`mcp_api_keys.scopes` matches what the enforcing backend expects.

The backend maps each MCP tool to one scope (`juddges_mcp.scopes.TOOL_SCOPES`).
Keys minted before enforcement hold `{search:read}` only;
20261215000001 backfills `judgments:read` so they keep every tool, and moves
the column default to `DEFAULT_KEY_SCOPES`.
"""

from __future__ import annotations

import uuid

import pytest
from juddges_mcp.scopes import DEFAULT_KEY_SCOPES

from tests.db.conftest import (
    MIGRATIONS_DIR,
    SCRATCH_DB,
    _database_url,
    _psql,
    _with_database,
)

pytestmark = pytest.mark.db

MIGRATION = MIGRATIONS_DIR / "20261215000001_mcp_key_scopes_judgments_read.sql"


def _exec(conn, sql: str, params: tuple = ()):
    with conn.cursor() as cur:
        cur.execute(sql, params)
        return cur.fetchall() if cur.description else []


def _insert_key(conn, user_id: str, scopes: list[str] | None) -> str:
    key_id = str(uuid.uuid4())
    token_hash = uuid.uuid4().hex
    if scopes is None:
        _exec(
            conn,
            "INSERT INTO public.mcp_api_keys (id, user_id, token_hash, prefix) "
            "VALUES (%s, %s, %s, 'jdg_mcp_test0000')",
            (key_id, user_id, token_hash),
        )
    else:
        _exec(
            conn,
            "INSERT INTO public.mcp_api_keys "
            "(id, user_id, token_hash, prefix, scopes) "
            "VALUES (%s, %s, %s, 'jdg_mcp_test0000', %s)",
            (key_id, user_id, token_hash, scopes),
        )
    return key_id


def _scopes(conn, key_id: str) -> list[str]:
    [(value,)] = _exec(
        conn, "SELECT scopes FROM public.mcp_api_keys WHERE id = %s", (key_id,)
    )
    return list(value)


def _reapply(migrated_database) -> None:
    result = _psql(_with_database(_database_url(), SCRATCH_DB), sql_file=MIGRATION)
    assert result.returncode == 0, result.stderr


@pytest.fixture
def user(make_user):
    return make_user(str(uuid.uuid4()))


def test_migration_file_exists() -> None:
    assert MIGRATION.exists(), f"{MIGRATION.name} is missing"


def test_column_default_matches_the_code_default(conn, user) -> None:
    key_id = _insert_key(conn, user, None)
    assert _scopes(conn, key_id) == list(DEFAULT_KEY_SCOPES)


def test_legacy_key_gains_judgments_read_exactly_once(
    conn, user, migrated_database
) -> None:
    legacy = _insert_key(conn, user, ["search:read"])
    _reapply(migrated_database)
    _reapply(migrated_database)
    assert _scopes(conn, legacy) == ["search:read", "judgments:read"]


def test_keys_without_search_read_are_left_alone(conn, user, migrated_database) -> None:
    judgments_only = _insert_key(conn, user, ["judgments:read"])
    empty = _insert_key(conn, user, [])
    _reapply(migrated_database)
    assert _scopes(conn, judgments_only) == ["judgments:read"]
    assert _scopes(conn, empty) == []
