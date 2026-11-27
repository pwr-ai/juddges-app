"""search_analytics.guest_session_id (issue #563).

A guest's searches are stored with their cookie session id so that
``/api/guest/convert`` can hand them to the account the guest registers.
"""

from __future__ import annotations

import uuid

import pytest

pytestmark = pytest.mark.db

INDEX = "idx_search_analytics_guest_session_id"


def test_guest_session_id_column_is_nullable_text(conn):
    """AC-1."""
    with conn.cursor() as cur:
        cur.execute(
            "SELECT data_type, is_nullable FROM information_schema.columns "
            "WHERE table_schema = 'public' AND table_name = 'search_analytics' "
            "AND column_name = 'guest_session_id'"
        )
        row = cur.fetchone()

    assert row is not None, "search_analytics.guest_session_id does not exist"
    assert row == ("text", "YES")


def test_partial_index_exists(conn):
    """AC-1."""
    with conn.cursor() as cur:
        cur.execute(
            "SELECT indexdef FROM pg_indexes "
            "WHERE schemaname = 'public' AND tablename = 'search_analytics' "
            "AND indexname = %s",
            (INDEX,),
        )
        row = cur.fetchone()

    assert row is not None, f"{INDEX} does not exist"
    assert "guest_session_id IS NOT NULL" in row[0]


def test_rekey_update_only_touches_unowned_rows(conn):
    """AC-3: the re-key statement and its effect on history visibility."""
    session_id = f"sess-{uuid.uuid4()}"
    owner = str(uuid.uuid4())
    other_owner = str(uuid.uuid4())

    with conn.cursor() as cur:
        cur.execute(
            "INSERT INTO public.search_analytics (query, hit_count, guest_session_id) "
            "VALUES ('guest query', 1, %s)",
            (session_id,),
        )
        cur.execute(
            "INSERT INTO public.search_analytics "
            "(query, hit_count, guest_session_id, user_id) "
            "VALUES ('owned query', 1, %s, %s::uuid)",
            (session_id, other_owner),
        )
        cur.execute(
            "UPDATE public.search_analytics "
            "SET user_id = %s::uuid, guest_session_id = NULL "
            "WHERE guest_session_id = %s AND user_id IS NULL",
            (owner, session_id),
        )
        assert cur.rowcount == 1

        cur.execute(
            "SELECT query FROM public.get_user_search_history(%s::uuid, 30, 100)",
            (owner,),
        )
        assert cur.fetchall() == [("guest query",)]

        # The already-owned row keeps its owner and its session id untouched.
        cur.execute(
            "SELECT user_id::text, guest_session_id FROM public.search_analytics "
            "WHERE query = 'owned query' AND user_id = %s::uuid",
            (other_owner,),
        )
        assert cur.fetchall() == [(other_owner, session_id)]
