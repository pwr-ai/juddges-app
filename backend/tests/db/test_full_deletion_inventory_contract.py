"""`full_deletion` erases the whole account, against the real schema (#963).

Two guards on one contract:

1. Coverage. Every column that links a row to a user - an FK to `auth.users`, or
   any base-table column named `user_id` - must be classified in
   `FULL_DELETION_INVENTORY` as "delete" (erased explicitly, before the Auth
   user) or "keep" (with a written reason). A migration that adds a user-owned
   table fails here instead of silently leaving personal data behind.
2. Behaviour. The REAL `RetentionService.process_deletion_request` runs against
   a psycopg-backed stand-in for the Supabase client, so the FK actions
   (CASCADE / SET NULL / NO ACTION on `research_sessions`) are exercised by
   Postgres rather than assumed by a mock.

`FULL_DELETION_INVENTORY` and `REVIEWED_ATTRIBUTION_COLUMNS` do not exist yet;
the tests fail on that missing symbol until the service is implemented.
"""

from __future__ import annotations

import datetime as dt
import uuid
from typing import Any

import pytest

pytestmark = pytest.mark.db

ADMIN = "00000000-0000-0000-0000-00000000ad01"
LEGACY_DATA_TYPES = [
    "audit_logs",
    "analytics",
    "feedback",
    "search_queries",
    "user_consent",
]
ATTRIBUTION_RE = r"(user|owner|author|created_by|processed_by|email|shared_with)"


def _svc():
    """The module under test; symbols are read lazily so each test fails on
    the missing attribute rather than the whole file on import."""
    import app.services.retention_service as module

    return module


# --------------------------------------------------------------------------- #
# psycopg-backed Supabase stand-in
# --------------------------------------------------------------------------- #


class _Result:
    def __init__(self, data):
        self.data = data


def _plain(value: Any) -> Any:
    """What PostgREST would hand back: JSON-ish scalars."""
    if isinstance(value, uuid.UUID):
        return str(value)
    if isinstance(value, dt.datetime | dt.date):
        return value.isoformat()
    return value


class _Query:
    def __init__(self, client: PgSupabase, table: str):
        self._client = client
        self._table = table
        self._op = "select"
        self._columns = "*"
        self._payload: dict[str, Any] = {}
        self._filters: list[tuple[str, str, Any]] = []
        self._order: tuple[str, bool] | None = None
        self._limit: int | None = None

    def select(self, columns: str = "*", *_a, **_k):
        self._op, self._columns = "select", columns
        return self

    def insert(self, row: dict[str, Any]):
        self._op, self._payload = "insert", row
        return self

    def update(self, payload: dict[str, Any]):
        self._op, self._payload = "update", payload
        return self

    def delete(self):
        self._op = "delete"
        return self

    def eq(self, column: str, value: Any):
        self._filters.append(("eq", column, value))
        return self

    def neq(self, column: str, value: Any):
        self._filters.append(("neq", column, value))
        return self

    def in_(self, column: str, values: list[Any]):
        self._filters.append(("in", column, list(values)))
        return self

    def is_(self, column: str, value: Any):
        self._filters.append(("is", column, value))
        return self

    def order(self, column: str, desc: bool = False):
        self._order = (column, desc)
        return self

    def limit(self, n: int):
        self._limit = n
        return self

    def _where(self):
        from psycopg import sql

        parts, params = [], []
        for kind, column, value in self._filters:
            ident = sql.Identifier(column)
            if kind == "eq":
                parts.append(sql.SQL("{} = %s").format(ident))
                params.append(value)
            elif kind == "neq":
                parts.append(sql.SQL("{} <> %s").format(ident))
                params.append(value)
            elif kind == "in":
                parts.append(sql.SQL("{} = ANY(%s)").format(ident))
                params.append(value)
            else:  # is_ (null / true / false)
                parts.append(
                    sql.SQL("{} IS NULL").format(ident)
                    if value in (None, "null")
                    else sql.SQL("{} IS %s").format(ident)
                )
                if value not in (None, "null"):
                    params.append(value)
        if not parts:
            return sql.SQL(""), params
        return sql.SQL(" WHERE ") + sql.SQL(" AND ").join(parts), params

    def _adapt(self, column: str, value: Any) -> Any:
        from psycopg.types.json import Jsonb

        if isinstance(value, dict | list) and column in self._client.json_columns(
            self._table
        ):
            return Jsonb(value)
        return value

    def execute(self):
        from psycopg import sql
        from psycopg.rows import dict_row

        table = sql.Identifier("public", self._table)
        where, where_params = self._where()
        params: list[Any] = []

        if self._op == "select":
            cols = (
                sql.SQL("*")
                if self._columns.strip() == "*"
                else sql.SQL(", ").join(
                    sql.Identifier(c.strip()) for c in self._columns.split(",")
                )
            )
            query = sql.SQL("SELECT {} FROM {}").format(cols, table) + where
            params = where_params
            if self._order:
                column, desc = self._order
                query += sql.SQL(" ORDER BY {} {}").format(
                    sql.Identifier(column), sql.SQL("DESC" if desc else "ASC")
                )
            if self._limit is not None:
                query += sql.SQL(" LIMIT {}").format(sql.Literal(self._limit))
        elif self._op == "insert":
            keys = list(self._payload)
            query = sql.SQL("INSERT INTO {} ({}) VALUES ({}) RETURNING *").format(
                table,
                sql.SQL(", ").join(sql.Identifier(k) for k in keys),
                sql.SQL(", ").join(sql.Placeholder() for _ in keys),
            )
            params = [self._adapt(k, self._payload[k]) for k in keys]
        elif self._op == "update":
            keys = list(self._payload)
            query = (
                sql.SQL("UPDATE {} SET {}").format(
                    table,
                    sql.SQL(", ").join(
                        sql.SQL("{} = %s").format(sql.Identifier(k)) for k in keys
                    ),
                )
                + where
                + sql.SQL(" RETURNING *")
            )
            params = [self._adapt(k, self._payload[k]) for k in keys] + where_params
        else:  # delete
            query = (
                sql.SQL("DELETE FROM {}").format(table)
                + where
                + sql.SQL(" RETURNING *")
            )
            params = where_params

        # DB errors (FK violations, CHECKs, missing columns) propagate untouched.
        with self._client.conn.cursor(row_factory=dict_row) as cur:
            cur.execute(query, params)
            rows = cur.fetchall() if cur.description else []
        return _Result([{k: _plain(v) for k, v in r.items()} for r in rows])


class _AuthAdmin:
    def __init__(self, client: PgSupabase):
        self._client = client

    def delete_user(self, user_id: str, should_soft_delete: bool = False):
        self._client.auth_calls.append((user_id, should_soft_delete))
        with self._client.conn.cursor() as cur:
            cur.execute("DELETE FROM auth.users WHERE id = %s", (user_id,))


class _Auth:
    def __init__(self, client: PgSupabase):
        self.admin = _AuthAdmin(client)


class PgSupabase:
    """`.table(t).select/insert/update/delete().eq().execute()` over psycopg."""

    def __init__(self, conn):
        self.conn = conn
        self.auth_calls: list[tuple[str, bool]] = []
        self.auth = _Auth(self)
        self._json_cols: dict[str, set[str]] = {}

    def json_columns(self, table: str) -> set[str]:
        if table not in self._json_cols:
            with self.conn.cursor() as cur:
                cur.execute(
                    "SELECT column_name FROM information_schema.columns "
                    "WHERE table_schema = 'public' AND table_name = %s "
                    "AND data_type IN ('json', 'jsonb')",
                    (table,),
                )
                self._json_cols[table] = {r[0] for r in cur.fetchall()}
        return self._json_cols[table]

    def table(self, name: str) -> _Query:
        return _Query(self, name)


# --------------------------------------------------------------------------- #
# Schema discovery
# --------------------------------------------------------------------------- #


def _fetch(conn, sql_text: str, params: tuple = ()):
    with conn.cursor() as cur:
        cur.execute(sql_text, params)
        return cur.fetchall()


def _discovered_user_columns(conn) -> set[tuple[str, str]]:
    """FK -> auth.users columns plus every base-table column named user_id.

    Partitions are excluded: their columns mirror the partitioned parent, and
    the parent is what a query addresses.
    """
    fk = _fetch(
        conn,
        """
        SELECT c.relname, a.attname
        FROM pg_constraint k
        JOIN pg_class c ON c.oid = k.conrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        JOIN LATERAL unnest(k.conkey) AS col(attnum) ON true
        JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = col.attnum
        WHERE k.contype = 'f'
          AND k.confrelid = 'auth.users'::regclass
          AND n.nspname = 'public'
          AND NOT c.relispartition
        """,
    )
    named = _fetch(
        conn,
        """
        SELECT c.relname, a.attname
        FROM pg_attribute a
        JOIN pg_class c ON c.oid = a.attrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relkind IN ('r', 'p')
          AND NOT c.relispartition
          AND a.attname = 'user_id'
          AND a.attnum > 0 AND NOT a.attisdropped
        """,
    )
    return {(t, c) for t, c in fk} | {(t, c) for t, c in named}


def _attribution_like_columns(conn) -> set[tuple[str, str]]:
    rows = _fetch(
        conn,
        """
        SELECT c.relname, a.attname
        FROM pg_attribute a
        JOIN pg_class c ON c.oid = a.attrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relkind IN ('r', 'p')
          AND NOT c.relispartition
          AND a.attnum > 0 AND NOT a.attisdropped
          AND a.attname ~ %s
        """,
        (ATTRIBUTION_RE,),
    )
    return {(t, c) for t, c in rows}


# --------------------------------------------------------------------------- #
# Coverage (AC-1)
# --------------------------------------------------------------------------- #


def test_inventory_covers_every_user_linked_column(conn) -> None:
    """AC-1: discovered FK->auth.users + user_id columns == inventory keys."""
    inventory = _svc().FULL_DELETION_INVENTORY
    discovered = _discovered_user_columns(conn)
    keys = set(inventory)

    assert discovered - keys == set(), (
        f"user-linked columns missing from FULL_DELETION_INVENTORY: "
        f"{sorted(discovered - keys)}"
    )
    assert keys - discovered == set(), (
        f"inventory names columns that do not exist or link to no user: "
        f"{sorted(keys - discovered)}"
    )


def test_inventory_entries_are_delete_or_keep_with_a_reason() -> None:
    """AC-1: every entry has a valid action; every keep is justified."""
    inventory = _svc().FULL_DELETION_INVENTORY
    assert inventory, "inventory is empty"
    for key, (action, reason) in inventory.items():
        assert action in {"delete", "keep"}, (key, action)
        assert isinstance(reason, str) and reason.strip(), (
            f"{key} has no written reason"
        )


def test_inventory_deletes_before_the_auth_user_and_names_the_known_tables() -> None:
    """AC-1: the tables the issue names are all erased explicitly.

    research_sessions has a NO ACTION FK to auth.users, so it must be deleted
    before the Auth user or the Auth delete fails. search_topic_clicks has no
    FK at all and was never deleted.
    """
    inventory = _svc().FULL_DELETION_INVENTORY
    deleted = {t for (t, _c), (a, _r) in inventory.items() if a == "delete"}
    assert {
        "audit_logs",
        "app_events",
        "search_feedback",
        "feature_requests",
        "document_feedback",
        "message_feedback",
        "search_analytics",
        "search_topic_clicks",
        "user_consent",
        "research_sessions",
        "chats",
        "messages",
        "collections",
        "collection_pairs",
        "extraction_jobs",
        "extraction_schemas",
        "schema_fields",
        "saved_searches",
        "email_alert_subscriptions",
        "notifications",
        "blog_likes",
        "blog_bookmarks",
        "mcp_api_keys",
        "mcp_usage_daily",
        "mcp_user_plans",
        "profiles",
    } <= deleted
    kept = {t for (t, _c), (a, _r) in inventory.items() if a == "keep"}
    assert {
        "blog_posts",
        "publications",
        "schema_versions",
        "data_deletion_requests",
    } <= kept


def test_every_attribution_like_column_is_inventoried_or_reviewed(conn) -> None:
    """AC-2: a column that smells like a user reference was either classified
    or reviewed and explained; new ones cannot slip in unnoticed."""
    svc = _svc()
    known = set(svc.FULL_DELETION_INVENTORY) | set(svc.REVIEWED_ATTRIBUTION_COLUMNS)
    unreviewed = _attribution_like_columns(conn) - known
    assert unreviewed == set(), (
        f"columns matching {ATTRIBUTION_RE} that are in neither "
        f"FULL_DELETION_INVENTORY nor REVIEWED_ATTRIBUTION_COLUMNS: "
        f"{sorted(unreviewed)}"
    )
    for key, reason in svc.REVIEWED_ATTRIBUTION_COLUMNS.items():
        assert isinstance(reason, str) and reason.strip(), f"{key} has no reason"
        assert key not in svc.FULL_DELETION_INVENTORY, f"{key} is in both"


# --------------------------------------------------------------------------- #
# Seeding
# --------------------------------------------------------------------------- #

# Values for columns a CHECK constraint or an FK constrains; anything else that
# is NOT NULL without a default is filled generically from its type.
_OVERRIDES: dict[str, dict[str, Any]] = {
    "audit_logs": {"action_type": "test_action"},
    "search_feedback": {"rating": "relevant"},
    "feature_requests": {
        "feedback_type": "bug_report",
        "title": "A long enough title",
        "description": "A description of at least ten characters",
    },
    "message_feedback": {"feedback_type": "liked"},
    "document_feedback": {"feedback_type": "liked"},
    "research_sessions": {"mode": "guided"},
    "messages": {"role": "user"},
    "extraction_jobs": {},
    "extraction_schemas": {"type": "extraction", "category": "test"},
    "schema_versions": {"change_type": "update"},
    "publications": {
        "project": "JuDDGES",
        "status": "published",
        "type": "journal",
        "year": 2024,
    },
    "blog_posts": {"status": "published"},
}


def _required_columns(conn, table: str) -> list[tuple[str, str]]:
    return _fetch(
        conn,
        """
        SELECT a.attname, format_type(a.atttypid, a.atttypmod)
        FROM pg_attribute a
        JOIN pg_class c ON c.oid = a.attrelid
        LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
        WHERE c.relnamespace = 'public'::regnamespace AND c.relname = %s
          AND a.attnum > 0 AND NOT a.attisdropped
          AND a.attnotnull AND d.adbin IS NULL
          AND a.attidentity = '' AND a.attgenerated = ''
        """,
        (table,),
    )


def _primary_key(conn, table: str) -> str:
    rows = _fetch(
        conn,
        """
        SELECT a.attname
        FROM pg_index i
        JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
        WHERE i.indrelid = ('public.' || %s)::regclass AND i.indisprimary
        """,
        (table,),
    )
    names = [r[0] for r in rows]
    # Partitioned tables carry the partition key in the pk (app_events: id,
    # created_at); `id` alone identifies a seeded row.
    if "id" in names:
        return "id"
    assert len(names) == 1, f"{table}: no usable pk column in {names}"
    return names[0]


def _generic(table: str, column: str, type_name: str) -> Any:
    from psycopg.types.json import Jsonb

    if type_name == "text" or type_name.startswith("character"):
        return f"{table}-{column}-{uuid.uuid4().hex[:10]}"
    if type_name == "uuid":
        return str(uuid.uuid4())
    if type_name in {"jsonb", "json"}:
        return Jsonb({})
    if type_name in {"integer", "bigint", "smallint", "numeric"}:
        return 1
    if type_name == "boolean":
        return False
    if type_name.startswith("timestamp"):
        return dt.datetime.now(dt.UTC)
    if type_name.endswith("[]"):
        return []
    raise AssertionError(f"no generic value for {table}.{column} ({type_name})")


def _insert(conn, table: str, **given: Any) -> Any:
    """Insert a minimal valid row and return its primary-key value."""
    from psycopg import sql

    values = {**_OVERRIDES.get(table, {}), **given}
    for column, type_name in _required_columns(conn, table):
        values.setdefault(column, _generic(table, column, type_name))
    pk = _primary_key(conn, table)
    query = sql.SQL("INSERT INTO {} ({}) VALUES ({}) RETURNING {}").format(
        sql.Identifier("public", table),
        sql.SQL(", ").join(sql.Identifier(c) for c in values),
        sql.SQL(", ").join(sql.Placeholder() for _ in values),
        sql.Identifier(pk),
    )
    with conn.cursor() as cur:
        cur.execute(query, list(values.values()))
        return cur.fetchone()[0]


def seed_user(conn, user: str) -> dict[str, list[tuple[str, Any]]]:
    """Rows for `user` in every inventory "delete" table (and the parents and
    children they need). Returns table -> [(pk column, pk value)]."""
    seeded: dict[str, list[tuple[str, Any]]] = {}

    def add(table: str, **given: Any) -> Any:
        pk_value = _insert(conn, table, **given)
        seeded.setdefault(table, []).append((_primary_key(conn, table), pk_value))
        return pk_value

    # profiles + one app_events row already exist (auth.users triggers).
    seeded["profiles"] = [("id", user)]
    add("app_events", user_id=user, event_name="seeded")

    add("audit_logs", user_id=user)
    add("search_feedback", user_id=user)
    add("feature_requests", user_id=user)
    add("search_analytics", user_id=user)
    add("search_topic_clicks", user_id=user)
    add("user_consent", user_id=user)

    session = add("research_sessions", user_id=user)
    add("agent_checkpoints", session_id=session)

    chat = add("chats", user_id=user)
    message = add("messages", user_id=user, chat_id=chat)
    add("message_feedback", user_id=user, message_id=message)
    add("document_feedback", user_id=user)

    first = add("collections", user_id=user)
    second = add("collections", user_id=user)
    add(
        "collection_pairs",
        user_id=user,
        pl_collection_id=first,
        uk_collection_id=second,
    )
    add("extraction_jobs", user_id=user, collection_id=first)

    schema = add("extraction_schemas", user_id=user)
    add("schema_fields", user_id=user, schema_id=schema)

    add("saved_searches", user_id=user)
    add("email_alert_subscriptions", user_id=user)
    add("notifications", user_id=user)
    key = add("mcp_api_keys", user_id=user)
    add("mcp_usage_daily", user_id=user, key_id=key)
    add("mcp_user_plans", user_id=user)

    # The liked/bookmarked post is shared content with no author: it is the
    # parent of the subject's rows, not one of them, so it is not registered.
    post = _insert(conn, "blog_posts", author_id=None)
    add("blog_likes", user_id=user, post_id=post)
    add("blog_bookmarks", user_id=user, post_id=post)
    return seeded


def _exists(conn, table: str, pk_column: str, pk_value: Any) -> bool:
    from psycopg import sql

    with conn.cursor() as cur:
        cur.execute(
            sql.SQL("SELECT 1 FROM {} WHERE {}::text = %s").format(
                sql.Identifier("public", table), sql.Identifier(pk_column)
            ),
            (str(pk_value),),
        )
        return cur.fetchone() is not None


def _holders(conn, table: str, column: str, user: str) -> int:
    from psycopg import sql

    with conn.cursor() as cur:
        cur.execute(
            sql.SQL("SELECT count(*) FROM {} WHERE {}::text = %s").format(
                sql.Identifier("public", table), sql.Identifier(column)
            ),
            (user,),
        )
        return cur.fetchone()[0]


# --------------------------------------------------------------------------- #
# Behaviour (AC-3, AC-4, AC-5, AC-6)
# --------------------------------------------------------------------------- #


@pytest.fixture
def stand_in(conn):
    from unittest.mock import patch

    client = PgSupabase(conn)
    with patch(
        "app.services.retention_service.get_admin_supabase_client",
        return_value=client,
    ):
        yield client


@pytest.fixture
def people(conn, make_user):
    return make_user(str(uuid.uuid4())), make_user(str(uuid.uuid4()))


def _request_full_deletion(conn, subject: str) -> str:
    with conn.cursor() as cur:
        cur.execute(
            "INSERT INTO public.data_deletion_requests "
            "(user_id, request_type, data_types, status, created_at) "
            "VALUES (%s, 'full_deletion', %s, 'pending', now()) RETURNING id",
            (subject, LEGACY_DATA_TYPES),
        )
        return str(cur.fetchone()[0])


async def test_full_deletion_erases_the_account_against_the_real_schema(
    conn, stand_in, people
) -> None:
    """AC-3, AC-4, AC-5, AC-6: owned rows gone, Auth user gone, other users and
    keep-with-reason rows untouched or detached, the receipt survives."""
    subject, other = people
    subject_rows = seed_user(conn, subject)
    other_rows = seed_user(conn, other)

    # keep rows: SUBJECT-authored content on other people's / public things.
    other_schema = other_rows["extraction_schemas"][0][1]
    schema_version = _insert(
        conn,
        "schema_versions",
        schema_id=other_schema,
        version_number=99,
        user_id=subject,
    )
    blog_post = _insert(conn, "blog_posts", author_id=subject)
    publication = _insert(conn, "publications", user_id=subject)
    request_id = _request_full_deletion(conn, subject)

    # Seeding is sound before the contract is consulted.
    assert _exists(
        conn, "research_sessions", "id", subject_rows["research_sessions"][0][1]
    )

    inventory = _svc().FULL_DELETION_INVENTORY
    delete_tables = {t for (t, _c), (a, _r) in inventory.items() if a == "delete"}
    assert delete_tables <= set(subject_rows), (
        f"seed_user does not cover inventory tables: "
        f"{sorted(delete_tables - set(subject_rows))}"
    )

    result = await _svc().RetentionService.process_deletion_request(
        request_id=request_id, processed_by=ADMIN
    )
    assert result["status"] == "success"

    # AC-3: every explicitly-owned row of the subject is gone (not merely
    # orphaned by an FK SET NULL), and no inventory column still names them.
    for table, pks in subject_rows.items():
        for pk_column, pk_value in pks:
            assert not _exists(conn, table, pk_column, pk_value), (
                f"{table}.{pk_column}={pk_value} survived full_deletion"
            )
    for table, column in inventory:
        assert _holders(conn, table, column, subject) == 0, (table, column)

    # AC-4: the account itself is deleted, via the admin API, hard delete.
    assert stand_in.auth_calls == [(subject, False)]
    assert _fetch(conn, "SELECT 1 FROM auth.users WHERE id = %s", (subject,)) == []

    # Other users untouched.
    assert _fetch(conn, "SELECT 1 FROM auth.users WHERE id = %s", (other,)) != []
    for table, pks in other_rows.items():
        for pk_column, pk_value in pks:
            assert _exists(conn, table, pk_column, pk_value), (
                f"{table}.{pk_column}={pk_value} of ANOTHER user was removed"
            )

    # AC-5: keep-with-reason rows survive with the user column detached.
    assert _fetch(
        conn,
        "SELECT user_id FROM public.schema_versions WHERE id = %s",
        (schema_version,),
    ) == [(None,)]
    assert _fetch(
        conn, "SELECT author_id FROM public.blog_posts WHERE id = %s", (blog_post,)
    ) == [(None,)]
    assert _fetch(
        conn, "SELECT user_id FROM public.publications WHERE id = %s", (publication,)
    ) == [(None,)]

    # AC-6: the erasure record survives, completed, with no subject pointer.
    status, user_id, summary = _fetch(
        conn,
        "SELECT status, user_id, deletion_summary "
        "FROM public.data_deletion_requests WHERE id = %s",
        (request_id,),
    )[0]
    assert status == "completed"
    assert user_id is None
    assert "subject_user_id" not in summary
    assert summary.get("auth_user")


async def test_full_deletion_ignores_a_narrow_stored_data_types_list(
    conn, stand_in, people
) -> None:
    """AC-3: a queued request carrying the old five-type list still erases the
    whole inventory (research_sessions is not in that list)."""
    subject, _other = people
    rows = seed_user(conn, subject)
    request_id = _request_full_deletion(conn, subject)

    # Reaching the contract first keeps a failure here about the missing
    # behaviour, not about scaffolding.
    assert _svc().FULL_DELETION_INVENTORY
    await _svc().RetentionService.process_deletion_request(
        request_id=request_id, processed_by=ADMIN
    )

    for table in ("research_sessions", "chats", "collections", "search_topic_clicks"):
        pk_column, pk_value = rows[table][0]
        assert not _exists(conn, table, pk_column, pk_value), table
