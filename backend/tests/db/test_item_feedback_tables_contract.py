"""Per-surface thumbs feedback tables behave as `ItemFeedback` assumes (#541).

AC-3: chat answers and judgment views persist thumbs to `message_feedback` /
`document_feedback`, written from the browser as the `authenticated` role.
"""

from __future__ import annotations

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

MIGRATION = MIGRATIONS_DIR / "20261204000001_create_item_feedback_tables.sql"


def _exec(conn, sql: str, params: tuple = ()):
    with conn.cursor() as cur:
        cur.execute(sql, params)
        return cur.fetchall() if cur.description else []


@pytest.fixture
def user(conn, make_user):
    return make_user(str(uuid.uuid4()))


@pytest.fixture
def other(conn, make_user):
    return make_user(str(uuid.uuid4()))


@pytest.fixture
def message_id(conn, user):
    chat_id, mid = str(uuid.uuid4()), str(uuid.uuid4())
    _exec(
        conn,
        "INSERT INTO public.chats (id, user_id, title) VALUES (%s, %s, 't')",
        (chat_id, user),
    )
    _exec(
        conn,
        "INSERT INTO public.messages (id, chat_id, user_id, role, content) "
        "VALUES (%s, %s, %s, 'assistant', 'x')",
        (mid, chat_id, user),
    )
    return mid


def test_migration_file_exists() -> None:
    assert MIGRATION.exists(), f"{MIGRATION.name} is missing"


def test_owner_can_insert_update_delete_document_feedback(as_user, user) -> None:
    doc = f"/doc/{uuid.uuid4().hex[:8]}"  # NSA-style ids contain "/"
    as_user(
        user,
        "INSERT INTO public.document_feedback "
        "(id, document_id, user_id, feedback_type, comment, created_at, updated_at) "
        "VALUES (%s, %s, %s, 'liked', 'ok', now(), now())",
        (str(uuid.uuid4()), doc, user),
    )
    as_user(
        user,
        "UPDATE public.document_feedback SET feedback_type = 'disliked' "
        "WHERE document_id = %s AND user_id = %s",
        (doc, user),
    )
    rows = as_user(
        user,
        "SELECT feedback_type FROM public.document_feedback WHERE document_id = %s",
        (doc,),
    )
    assert rows == [("disliked",)]
    as_user(
        user,
        "DELETE FROM public.document_feedback WHERE document_id = %s AND user_id = %s",
        (doc, user),
    )
    assert (
        as_user(
            user,
            "SELECT 1 FROM public.document_feedback WHERE document_id = %s",
            (doc,),
        )
        == []
    )


def test_owner_can_write_message_feedback(as_user, user, message_id) -> None:
    as_user(
        user,
        "INSERT INTO public.message_feedback "
        "(id, message_id, user_id, feedback_type, comment, created_at, updated_at) "
        "VALUES (%s, %s, %s, 'disliked', NULL, now(), now())",
        (str(uuid.uuid4()), message_id, user),
    )
    assert as_user(
        user,
        "SELECT feedback_type FROM public.message_feedback WHERE message_id = %s",
        (message_id,),
    ) == [("disliked",)]


@pytest.mark.parametrize("table", ["message_feedback", "document_feedback"])
def test_cannot_insert_a_row_for_another_user(
    as_user, user, other, message_id, table
) -> None:
    col, val = (
        ("message_id", message_id)
        if table == "message_feedback"
        else ("document_id", "d1")
    )
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        as_user(
            user,
            f"INSERT INTO public.{table} (id, {col}, user_id, feedback_type) "
            "VALUES (%s, %s, %s, 'liked')",
            (str(uuid.uuid4()), val, other),
        )


@pytest.mark.parametrize("table", ["message_feedback", "document_feedback"])
def test_anon_is_denied(as_role, table) -> None:
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        as_role("anon", f"SELECT 1 FROM public.{table}")
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        as_role(
            "anon",
            f"INSERT INTO public.{table} (id, user_id, feedback_type) "
            "VALUES (gen_random_uuid(), gen_random_uuid(), 'liked')",
        )


def test_duplicate_item_user_pair_is_rejected(conn, user) -> None:
    for _ in range(2):
        try:
            _exec(
                conn,
                "INSERT INTO public.document_feedback (document_id, user_id, feedback_type) "
                "VALUES ('dup', %s, 'liked')",
                (user,),
            )
        except psycopg.errors.UniqueViolation:
            return
    pytest.fail("second (document_id, user_id) insert was accepted")


def test_invalid_feedback_type_is_rejected(conn, user) -> None:
    with pytest.raises(psycopg.errors.CheckViolation):
        _exec(
            conn,
            "INSERT INTO public.document_feedback (document_id, user_id, feedback_type) "
            "VALUES ('bad', %s, 'meh')",
            (user,),
        )


def test_comment_longer_than_2000_chars_is_rejected(conn, user) -> None:
    with pytest.raises(psycopg.errors.CheckViolation):
        _exec(
            conn,
            "INSERT INTO public.document_feedback "
            "(document_id, user_id, feedback_type, comment) "
            "VALUES ('long', %s, 'liked', %s)",
            (user, "x" * 2001),
        )


def test_migration_is_idempotent(migrated_database) -> None:
    result = _psql(_with_database(_database_url(), SCRATCH_DB), sql_file=MIGRATION)
    assert result.returncode == 0, result.stderr
