"""collection_pairs: both collections must belong to the pair's user (#730, AC-8).

The FKs to `collections` ignore RLS, so nothing stopped a pair from pointing at
somebody else's collection. A BEFORE INSERT/UPDATE trigger now raises
`check_violation` (23514) when either side is not owned by `NEW.user_id`.
"""

from __future__ import annotations

import uuid

import pytest

from tests.db.conftest import MIGRATIONS_DIR, _psql

pytestmark = pytest.mark.db

USER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01"
USER_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb01"
MIGRATION = MIGRATIONS_DIR / "20261204000001_collection_pairs_owner_guard.sql"
TRIGGER = "trg_collection_pairs_check_owner"


@pytest.fixture
def users(make_user):
    make_user(USER_A)
    make_user(USER_B)


def _collection(conn, owner: str) -> str:
    cid = str(uuid.uuid4())
    with conn.cursor() as cur:
        cur.execute(
            "INSERT INTO public.collections (id, user_id, name) VALUES (%s, %s, 'c')",
            (cid, owner),
        )
    return cid


_INSERT = (
    "INSERT INTO public.collection_pairs "
    "(id, user_id, name, filters, pl_collection_id, uk_collection_id) "
    "VALUES (%s, %s, 'pair', '{}'::jsonb, %s, %s)"
)


def _insert_pair(conn, owner: str, pl: str, uk: str) -> str:
    pair_id = str(uuid.uuid4())
    with conn.cursor() as cur:
        cur.execute(_INSERT, (pair_id, owner, pl, uk))
    return pair_id


def test_same_owner_pair_is_accepted(conn, users):
    """AC-8: the server-side split path (one user, two own collections) still works."""
    pair_id = _insert_pair(
        conn, USER_A, _collection(conn, USER_A), _collection(conn, USER_A)
    )
    with conn.cursor() as cur:
        cur.execute("SELECT 1 FROM public.collection_pairs WHERE id = %s", (pair_id,))
        assert cur.fetchone() is not None


@pytest.mark.parametrize("foreign_side", ["pl", "uk"])
def test_pair_pointing_at_a_foreign_collection_is_rejected(conn, users, foreign_side):
    """AC-8: either side owned by another user raises check_violation."""
    psycopg = pytest.importorskip("psycopg")
    own, foreign = _collection(conn, USER_A), _collection(conn, USER_B)
    pl, uk = (foreign, own) if foreign_side == "pl" else (own, foreign)
    with pytest.raises(psycopg.errors.CheckViolation):
        _insert_pair(conn, USER_A, pl, uk)


def test_update_to_a_foreign_collection_is_rejected(conn, users):
    """AC-8: re-pointing an existing pair at a foreign collection raises too."""
    psycopg = pytest.importorskip("psycopg")
    pair_id = _insert_pair(
        conn, USER_A, _collection(conn, USER_A), _collection(conn, USER_A)
    )
    foreign = _collection(conn, USER_B)
    with pytest.raises(psycopg.errors.CheckViolation), conn.cursor() as cur:
        cur.execute(
            "UPDATE public.collection_pairs SET uk_collection_id = %s WHERE id = %s",
            (foreign, pair_id),
        )


def test_authenticated_insert_of_a_foreign_collection_is_rejected(conn, users, as_user):
    """AC-8: a direct authenticated write cannot see the foreign row, so it raises."""
    psycopg = pytest.importorskip("psycopg")
    own, foreign = _collection(conn, USER_A), _collection(conn, USER_B)
    with pytest.raises(psycopg.errors.CheckViolation):
        as_user(USER_A, _INSERT, (str(uuid.uuid4()), USER_A, own, foreign))


def test_authenticated_insert_of_own_collections_succeeds(conn, users, as_user):
    """AC-8: the guard does not break a legitimate authenticated insert."""
    pl, uk = _collection(conn, USER_A), _collection(conn, USER_A)
    as_user(USER_A, _INSERT, (str(uuid.uuid4()), USER_A, pl, uk))


def test_migration_is_idempotent(migrated_database):
    """AC-8: re-applying the migration succeeds and leaves one trigger."""
    assert MIGRATION.exists(), f"missing migration {MIGRATION.name}"
    result = _psql(migrated_database, sql_file=MIGRATION)
    assert result.returncode == 0, result.stderr
    count = _psql(
        migrated_database,
        "-t",
        "-A",
        sql=f"SELECT count(*) FROM pg_trigger WHERE tgname = '{TRIGGER}' "
        "AND NOT tgisinternal",
    )
    assert count.stdout.strip() == "1"
