"""Unit tests for the GDPR erasure flow end to end (#506).

submit (subject) -> process (operator) -> data gone, plus the subject's own
status listing. A MagicMock chain would only prove that calls were made, so a
small in-memory stand-in for the Supabase client is used: rows really are
deleted or rewritten, and the assertions look at what is left in the tables.

No database is required.
"""

import contextlib
import itertools
from types import SimpleNamespace
from unittest.mock import patch

import pytest
from httpx import ASGITransport, AsyncClient
from supabase_auth.errors import AuthApiError

from app.core.auth_jwt import AuthenticatedUser, get_current_user, require_admin

pytestmark = pytest.mark.unit

SUBJECT = "11111111-1111-4111-8111-111111111111"
OTHER = "22222222-2222-4222-8222-222222222222"
ADMIN = "33333333-3333-4333-8333-333333333333"


class _Result:
    def __init__(self, data):
        self.data = data


class _Query:
    def __init__(self, store, name):
        self._store = store
        self._name = name
        self._op = "select"
        self._payload = None
        self._filters = []
        self._order = None
        self._limit = None

    def select(self, columns="*", *_a, **_k):
        self._op = "select"
        self._store.selects.append((self._name, columns))
        return self

    def insert(self, row):
        self._op, self._payload = "insert", row
        return self

    def update(self, payload):
        self._op, self._payload = "update", payload
        return self

    def delete(self):
        self._op = "delete"
        return self

    def eq(self, column, value):
        self._filters.append((column, value))
        return self

    def neq(self, column, value):
        self._neq = [*getattr(self, "_neq", []), (column, value)]
        return self

    def in_(self, column, values):
        self._in = [*getattr(self, "_in", []), (column, list(values))]
        return self

    def is_(self, column, value):
        self._filters.append((column, None if value in (None, "null") else value))
        return self

    def order(self, column, desc=False):
        self._order = (column, desc)
        return self

    def limit(self, n):
        self._limit = n
        return self

    def _matches(self, row):
        return (
            all(row.get(c) == v for c, v in self._filters)
            and all(row.get(c) != v for c, v in getattr(self, "_neq", []))
            and all(row.get(c) in vs for c, vs in getattr(self, "_in", []))
        )

    def execute(self):
        rows = self._store.tables.setdefault(self._name, [])
        if self._op == "insert":
            row = {"id": f"req-{next(self._store.ids)}", **self._payload}
            rows.append(row)
            return _Result([dict(row)])
        matched = [r for r in rows if self._matches(r)]
        if self._op == "delete":
            if self._name in self._store.fail_delete_tables:
                raise RuntimeError(f"simulated failure deleting from {self._name}")
            self._store.log.append(("delete", self._name))
            self._store.tables[self._name] = [r for r in rows if r not in matched]
            return _Result([dict(r) for r in matched])
        if self._op == "update":
            if (
                self._payload.get("status") == "completed"
                and self._store.fail_completion_once
            ):
                self._store.fail_completion_once = False
                raise RuntimeError("simulated failure writing the completed state")
            for r in matched:
                r.update(self._payload)
            return _Result([dict(r) for r in matched])
        if self._order:
            col, desc = self._order
            matched.sort(key=lambda r: r.get(col) or "", reverse=desc)
        if self._limit is not None:
            matched = matched[: self._limit]
        return _Result([dict(r) for r in matched])


class _AuthAdmin:
    """`client.auth.admin.delete_user`, like the real GoTrue admin client."""

    def __init__(self, store):
        self._store = store

    def delete_user(self, user_id, should_soft_delete=False):
        store = self._store
        store.log.append(("auth", user_id, should_soft_delete))
        store.auth_calls.append((user_id, should_soft_delete))
        if store.auth_error is not None:
            raise store.auth_error
        if user_id not in store.auth_users:
            raise AuthApiError("User not found", 404, "user_not_found")
        store.auth_users.discard(user_id)
        # data_deletion_requests.user_id is ON DELETE SET NULL.
        for row in store.tables.get("data_deletion_requests", []):
            if row.get("user_id") == user_id:
                row["user_id"] = None


class FakeSupabase:
    def __init__(self, tables):
        self.tables = tables
        self.ids = itertools.count(1)
        self.log = []  # ordered ("delete", table) / ("auth", id, soft) events
        self.auth_calls = []
        self.selects = []  # (table, column list) of every select
        self.fail_delete_tables = set()
        self.auth_users = {SUBJECT, OTHER}
        self.auth_error = None
        self.fail_completion_once = False
        self.auth = SimpleNamespace(admin=_AuthAdmin(self))

    def table(self, name):
        return _Query(self, name)


def _seed():
    def rows(user):
        return [
            {"id": f"{user}-1", "user_id": user},
            {"id": f"{user}-2", "user_id": user},
        ]

    return {
        "audit_logs": rows(SUBJECT) + rows(OTHER),
        "app_events": rows(SUBJECT) + rows(OTHER),
        "search_feedback": rows(SUBJECT) + rows(OTHER),
        "feature_requests": rows(SUBJECT) + rows(OTHER),
        "search_analytics": rows(SUBJECT) + rows(OTHER),
        "user_consent": rows(SUBJECT) + rows(OTHER),
    }


def _user(user_id):
    return AuthenticatedUser(
        {"id": user_id, "email": f"{user_id}@test.com", "role": "authenticated"},
        access_token="tok",
    )


@pytest.fixture
def fake():
    return FakeSupabase(_seed())


@contextlib.contextmanager
def _wire(fake):
    from app.server import app

    current = {"id": SUBJECT}

    async def _current_user():
        return _user(current["id"])

    async def _admin():
        return AuthenticatedUser(
            {"id": ADMIN, "email": "a@test.com", "role": "service_role"},
            access_token="admin-token",
        )

    app.dependency_overrides[get_current_user] = _current_user
    app.dependency_overrides[require_admin] = _admin
    with (
        patch(
            "app.services.retention_service.get_admin_supabase_client",
            return_value=fake,
        ),
        patch("app.api.admin.get_admin_supabase_client", return_value=fake),
        patch(
            "app.api.legal.get_admin_supabase_client", return_value=fake, create=True
        ),
        patch("app.api.admin.log_audit_background"),
    ):
        yield app, current
    app.dependency_overrides.clear()


@pytest.fixture
def app_with(fake):
    with _wire(fake) as wired:
        yield wired


def _client(app):
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://test")


def _ids(fake, table, user):
    return [r["id"] for r in fake.tables[table] if r["user_id"] == user]


class TestSubmitProcessDataGone:
    @pytest.mark.asyncio
    async def test_full_deletion_removes_subject_rows_and_spares_others(
        self, app_with, fake
    ):
        app, _ = app_with
        async with _client(app) as c:
            submitted = await c.post(
                "/api/legal/data-deletion", json={"request_type": "full_deletion"}
            )
            assert submitted.status_code == 200
            request_id = submitted.json()["request_id"]

            # Submitting must not delete anything: processing is a human step.
            assert len(_ids(fake, "audit_logs", SUBJECT)) == 2

            processed = await c.post(
                f"/api/admin/data-deletion-requests/{request_id}/process"
            )
            assert processed.status_code == 200

        for table in _seed():
            assert _ids(fake, table, SUBJECT) == [], table
            assert len(_ids(fake, table, OTHER)) == 2, table

    @pytest.mark.asyncio
    async def test_anonymization_keeps_rows_but_detaches_the_user(self, app_with, fake):
        app, _ = app_with
        async with _client(app) as c:
            submitted = await c.post(
                "/api/legal/data-deletion",
                json={
                    "request_type": "anonymization",
                    "data_types": ["audit_logs", "search_queries"],
                },
            )
            request_id = submitted.json()["request_id"]
            await c.post(f"/api/admin/data-deletion-requests/{request_id}/process")

        assert _ids(fake, "audit_logs", SUBJECT) == []
        assert len(fake.tables["audit_logs"]) == 4  # rows retained
        assert len(_ids(fake, "audit_logs", OTHER)) == 2
        # data types not named in the request are untouched
        assert len(_ids(fake, "app_events", SUBJECT)) == 2

    @pytest.mark.asyncio
    async def test_partial_deletion_only_touches_named_types(self, app_with, fake):
        app, _ = app_with
        async with _client(app) as c:
            submitted = await c.post(
                "/api/legal/data-deletion",
                json={"request_type": "partial_deletion", "data_types": ["feedback"]},
            )
            request_id = submitted.json()["request_id"]
            await c.post(f"/api/admin/data-deletion-requests/{request_id}/process")

        assert _ids(fake, "search_feedback", SUBJECT) == []
        assert _ids(fake, "feature_requests", SUBJECT) == []
        assert len(_ids(fake, "audit_logs", SUBJECT)) == 2


class TestListOwnDeletionRequests:
    @pytest.mark.asyncio
    async def test_returns_only_the_callers_requests_with_status(self, app_with, fake):
        app, current = app_with
        async with _client(app) as c:
            mine = (
                await c.post(
                    "/api/legal/data-deletion", json={"request_type": "full_deletion"}
                )
            ).json()["request_id"]
            current["id"] = OTHER
            await c.post(
                "/api/legal/data-deletion", json={"request_type": "full_deletion"}
            )
            current["id"] = SUBJECT

            before = await c.get("/api/legal/data-deletion-requests")
            assert before.status_code == 200
            body = before.json()["requests"]
            assert [r["id"] for r in body] == [mine]
            assert body[0]["status"] == "pending"

            await c.post(f"/api/admin/data-deletion-requests/{mine}/process")
            # A processed full_deletion removes the Auth account, and the FK
            # (ON DELETE SET NULL) detaches the request row from the subject:
            # there is no longer anyone to list it for.
            after = (await c.get("/api/legal/data-deletion-requests")).json()[
                "requests"
            ]
            assert after == []

    @pytest.mark.asyncio
    async def test_lists_a_processed_partial_request_as_completed(self, app_with, fake):
        app, _ = app_with
        async with _client(app) as c:
            rid = (
                await c.post(
                    "/api/legal/data-deletion",
                    json={
                        "request_type": "partial_deletion",
                        "data_types": ["feedback"],
                    },
                )
            ).json()["request_id"]
            await c.post(f"/api/admin/data-deletion-requests/{rid}/process")
            after = (await c.get("/api/legal/data-deletion-requests")).json()[
                "requests"
            ]
            assert after[0]["id"] == rid
            assert after[0]["status"] == "completed"
            assert after[0]["completed_at"]

    @pytest.mark.asyncio
    async def test_does_not_expose_internal_fields(self, app_with, fake):
        app, _ = app_with
        async with _client(app) as c:
            rid = (
                await c.post(
                    "/api/legal/data-deletion", json={"request_type": "full_deletion"}
                )
            ).json()["request_id"]
            fake.table("data_deletion_requests").update(
                {
                    "status": "failed",
                    "error_message": "postgres://secret@db",
                    "processed_by": ADMIN,
                }
            ).eq("id", rid).execute()
            body = (await c.get("/api/legal/data-deletion-requests")).json()[
                "requests"
            ][0]

        assert body["status"] == "failed"
        assert "error_message" not in body
        assert "processed_by" not in body
        assert "user_id" not in body

    @pytest.mark.asyncio
    async def test_is_not_publicly_cacheable(self, app_with):
        app, _ = app_with
        async with _client(app) as c:
            response = await c.get("/api/legal/data-deletion-requests")
        assert "public" not in response.headers.get("cache-control", "")


class TestSubmitValidation:
    @pytest.mark.asyncio
    @pytest.mark.parametrize("request_type", ["anonymization", "partial_deletion"])
    @pytest.mark.parametrize("payload", [{}, {"data_types": []}, {"data_types": None}])
    async def test_rejects_non_full_request_without_data_types(
        self, app_with, fake, request_type, payload
    ):
        app, _ = app_with
        async with _client(app) as c:
            response = await c.post(
                "/api/legal/data-deletion",
                json={"request_type": request_type, **payload},
            )

        assert response.status_code == 422
        assert fake.tables.get("data_deletion_requests", []) == []

    @pytest.mark.asyncio
    async def test_rejects_unknown_data_types(self, app_with, fake):
        app, _ = app_with
        async with _client(app) as c:
            response = await c.post(
                "/api/legal/data-deletion",
                json={
                    "request_type": "partial_deletion",
                    "data_types": ["feedback", "bogus"],
                },
            )

        assert response.status_code == 422
        assert fake.tables.get("data_deletion_requests", []) == []

    @pytest.mark.asyncio
    async def test_full_deletion_without_data_types_still_defaults_to_all(
        self, app_with, fake
    ):
        app, _ = app_with
        async with _client(app) as c:
            response = await c.post(
                "/api/legal/data-deletion", json={"request_type": "full_deletion"}
            )

        assert response.status_code == 200


class TestProcessorRefusesEmptyRequests:
    @pytest.mark.asyncio
    async def test_empty_data_types_is_failed_not_completed(self, app_with, fake):
        """A legacy or hand-inserted row must not be reported as erased."""
        app, _ = app_with
        fake.tables["data_deletion_requests"] = [
            {
                "id": "legacy-1",
                "user_id": SUBJECT,
                "request_type": "anonymization",
                "data_types": [],
                "status": "pending",
            }
        ]
        async with _client(app) as c:
            response = await c.post(
                "/api/admin/data-deletion-requests/legacy-1/process"
            )

        assert response.status_code == 500
        row = fake.tables["data_deletion_requests"][0]
        assert row["status"] == "failed"
        assert "data_types" in row["error_message"]
        assert len(_ids(fake, "audit_logs", SUBJECT)) == 2


# --------------------------------------------------------------------------- #
# full_deletion erases the account (#963)
# --------------------------------------------------------------------------- #

# Every table full_deletion must empty for the subject, with the column that
# holds the owner. Mirrors the "delete" entries of FULL_DELETION_INVENTORY (a
# test below ties the two together) but is spelled out here so the behaviour
# tests do not depend on the constant existing.
OWNED = {
    "audit_logs": "user_id",
    "app_events": "user_id",
    "search_feedback": "user_id",
    "feature_requests": "user_id",
    "document_feedback": "user_id",
    "message_feedback": "user_id",
    "search_analytics": "user_id",
    "search_topic_clicks": "user_id",
    "user_consent": "user_id",
    "research_sessions": "user_id",
    "messages": "user_id",
    "chats": "user_id",
    "collection_pairs": "user_id",
    "collections": "user_id",
    "extraction_jobs": "user_id",
    "saved_searches": "user_id",
    "schema_fields": "user_id",
    "extraction_schemas": "user_id",
    "email_alert_subscriptions": "user_id",
    "notifications": "user_id",
    "blog_likes": "user_id",
    "blog_bookmarks": "user_id",
    "mcp_usage_daily": "user_id",
    "mcp_user_plans": "user_id",
    "mcp_api_keys": "user_id",
    "profiles": "id",
}


def _seed_owned():
    tables = {}
    for table, column in OWNED.items():
        tables[table] = [
            {"id": f"{table}-{user[:2]}-{n}", column: user}
            for user in (SUBJECT, OTHER)
            for n in (1, 2)
        ]
    return tables


def _add_request(
    fake,
    request_id,
    user_id=SUBJECT,
    request_type="full_deletion",
    data_types=None,
    status="pending",
    summary=None,
):
    fake.tables.setdefault("data_deletion_requests", []).append(
        {
            "id": request_id,
            "user_id": user_id,
            "request_type": request_type,
            "data_types": data_types if data_types is not None else [],
            "status": status,
            "deletion_summary": summary if summary is not None else {},
        }
    )


def _request(fake, request_id):
    return next(
        r for r in fake.tables["data_deletion_requests"] if r["id"] == request_id
    )


def _held(fake, table, user):
    column = OWNED[table]
    return [r for r in fake.tables.get(table, []) if r.get(column) == user]


def _assert_subject_erased_and_other_spared(fake):
    for table in OWNED:
        assert _held(fake, table, SUBJECT) == [], table
        assert len(_held(fake, table, OTHER)) == 2, table


@pytest.fixture
def inv_fake():
    return FakeSupabase(_seed_owned())


@pytest.fixture
def inv_app(inv_fake):
    with _wire(inv_fake) as wired:
        yield wired


async def _process(request_id, processed_by=ADMIN):
    from app.services.retention_service import RetentionService

    return await RetentionService.process_deletion_request(
        request_id=request_id, processed_by=processed_by
    )


class TestFullDeletionErasesTheAccount:
    @pytest.mark.asyncio
    async def test_empties_every_owned_table_then_deletes_the_auth_user(
        self, inv_app, inv_fake
    ):
        """AC-3, AC-4, AC-6."""
        app, _ = inv_app
        async with _client(app) as c:
            rid = (
                await c.post(
                    "/api/legal/data-deletion", json={"request_type": "full_deletion"}
                )
            ).json()["request_id"]
            processed = await c.post(f"/api/admin/data-deletion-requests/{rid}/process")
        assert processed.status_code == 200

        _assert_subject_erased_and_other_spared(inv_fake)

        # AC-4: hard-deleted through the admin API, once, as the last step.
        assert inv_fake.auth_calls == [(SUBJECT, False)]
        auth_at = inv_fake.log.index(("auth", SUBJECT, False))
        deleted_before = {t for kind, *rest in inv_fake.log[:auth_at] for t in rest[:1]}
        assert set(OWNED) <= deleted_before, (
            "tables still to be erased when the Auth user was deleted: "
            f"{sorted(set(OWNED) - deleted_before)}"
        )

        # AC-6: summary reports the account, and no subject pointer is left.
        summary = _request(inv_fake, rid)["deletion_summary"]
        assert summary.get("auth_user")
        assert "subject_user_id" not in summary
        assert _request(inv_fake, rid)["status"] == "completed"

    def test_the_test_table_list_matches_the_service_inventory(self):
        """AC-1: OWNED above is the inventory's delete set."""
        from app.services.retention_service import FULL_DELETION_INVENTORY

        delete_set = {
            (table, column)
            for (table, column), (action, _r) in FULL_DELETION_INVENTORY.items()
            if action == "delete"
        }
        assert delete_set == set(OWNED.items())

    @pytest.mark.asyncio
    async def test_ignores_a_stale_narrow_data_types_list(self, inv_app, inv_fake):
        """AC-3: queued requests carry the old five-type list."""
        _add_request(inv_fake, "legacy-1", data_types=["feedback"])
        await _process("legacy-1")

        _assert_subject_erased_and_other_spared(inv_fake)
        assert inv_fake.auth_calls == [(SUBJECT, False)]

    @pytest.mark.asyncio
    async def test_selects_deletion_summary_for_retry(self, inv_app, inv_fake):
        """AC-7: the retry path reads the stored subject from deletion_summary."""
        _add_request(inv_fake, "req-sel")
        await _process("req-sel")

        selected = [
            cols
            for table, cols in inv_fake.selects
            if table == "data_deletion_requests"
        ]
        assert any("deletion_summary" in cols for cols in selected), selected

    @pytest.mark.asyncio
    async def test_supersedes_the_subjects_other_open_requests(self, inv_app, inv_fake):
        """AC-10: duplicates would otherwise dangle with user_id NULL."""
        _add_request(inv_fake, "main-1")
        _add_request(inv_fake, "dup-pending", status="pending")
        _add_request(inv_fake, "dup-failed", status="failed")
        _add_request(inv_fake, "other-pending", user_id=OTHER, status="pending")
        await _process("main-1")

        for rid in ("dup-pending", "dup-failed"):
            row = _request(inv_fake, rid)
            assert row["status"] == "completed", rid
            assert row["deletion_summary"] == {"superseded_by": "main-1"}, rid
        assert _request(inv_fake, "other-pending")["status"] == "pending"
        assert (
            _request(inv_fake, "main-1")["deletion_summary"].get("superseded_by")
            is None
        )


class TestFullDeletionFailureAndRetry:
    @pytest.mark.asyncio
    async def test_auth_failure_marks_failed_keeps_owned_rows_gone_and_retries(
        self, inv_app, inv_fake
    ):
        """AC-7."""
        _add_request(inv_fake, "req-1")
        inv_fake.auth_error = RuntimeError("gotrue unreachable")

        with pytest.raises(RuntimeError):
            await _process("req-1")
        assert _request(inv_fake, "req-1")["status"] == "failed"
        assert _held(inv_fake, "chats", SUBJECT) == []

        inv_fake.auth_error = None
        await _process("req-1")
        assert _request(inv_fake, "req-1")["status"] == "completed"
        assert SUBJECT not in inv_fake.auth_users
        _assert_subject_erased_and_other_spared(inv_fake)

    @pytest.mark.asyncio
    async def test_a_failing_table_delete_never_reaches_auth_and_is_retryable(
        self, inv_app, inv_fake
    ):
        """AC-7: deleting the account first would orphan the rest of the data."""
        _add_request(inv_fake, "req-1")
        inv_fake.fail_delete_tables = {"collections"}

        with pytest.raises(RuntimeError):
            await _process("req-1")
        assert inv_fake.auth_calls == []
        assert SUBJECT in inv_fake.auth_users
        assert _request(inv_fake, "req-1")["status"] == "failed"

        inv_fake.fail_delete_tables = set()
        await _process("req-1")
        assert _request(inv_fake, "req-1")["status"] == "completed"
        assert inv_fake.auth_calls == [(SUBJECT, False)]
        _assert_subject_erased_and_other_spared(inv_fake)

    @pytest.mark.asyncio
    @pytest.mark.parametrize(
        ("error", "completes"),
        [
            (AuthApiError("User not found", 404, "user_not_found"), True),
            (AuthApiError("gone", 404, None), True),
            (AuthApiError("Database error deleting user", 500, None), False),
            (AuthApiError("not found", 400, "validation_failed"), False),
        ],
    )
    async def test_auth_user_not_found_means_already_deleted(
        self, inv_app, inv_fake, error, completes
    ):
        """AC-7: only a real "user not found" counts as already deleted."""
        _add_request(inv_fake, "req-1")
        inv_fake.auth_error = error

        if completes:
            await _process("req-1")
            assert _request(inv_fake, "req-1")["status"] == "completed"
        else:
            with pytest.raises(RuntimeError):
                await _process("req-1")
            assert _request(inv_fake, "req-1")["status"] == "failed"

    @pytest.mark.asyncio
    async def test_retry_after_a_lost_completion_write_uses_the_stored_subject(
        self, inv_app, inv_fake
    ):
        """AC-7: Auth delete succeeded, FK nulled user_id, then the final write
        failed. The retry must still finish from the stored subject."""
        _add_request(inv_fake, "req-1")
        inv_fake.fail_completion_once = True

        with pytest.raises(RuntimeError):
            await _process("req-1")
        row = _request(inv_fake, "req-1")
        assert row["user_id"] is None
        assert row["status"] == "failed"
        assert row["deletion_summary"].get("subject_user_id") == SUBJECT

        await _process("req-1")
        row = _request(inv_fake, "req-1")
        assert row["status"] == "completed"
        assert "subject_user_id" not in row["deletion_summary"]
        assert inv_fake.auth_calls[-1] == (SUBJECT, False)
        _assert_subject_erased_and_other_spared(inv_fake)

    @pytest.mark.asyncio
    async def test_an_unresolvable_subject_fails_instead_of_completing(
        self, inv_app, inv_fake
    ):
        """AC-7: user_id NULL and nothing stored must not read as "erased"."""
        _add_request(inv_fake, "orphan", user_id=None)

        with pytest.raises(RuntimeError, match=r"(?i)subject"):
            await _process("orphan")
        assert _request(inv_fake, "orphan")["status"] == "failed"
        assert inv_fake.auth_calls == []
        for table in OWNED:
            assert len(_held(inv_fake, table, OTHER)) == 2, table


class TestSiblingsAndOrphanedSubjects:
    @pytest.mark.asyncio
    async def test_siblings_stay_open_when_the_auth_delete_fails(
        self, inv_app, inv_fake
    ):
        _add_request(inv_fake, "main-1")
        _add_request(inv_fake, "dup-pending", status="pending")
        inv_fake.auth_error = RuntimeError("gotrue unreachable")

        with pytest.raises(RuntimeError):
            await _process("main-1")
        sibling = _request(inv_fake, "dup-pending")
        assert sibling["status"] == "pending"
        assert sibling["deletion_summary"] == {}

    @pytest.mark.asyncio
    async def test_siblings_stay_open_when_the_completion_write_is_lost(
        self, inv_app, inv_fake
    ):
        _add_request(inv_fake, "main-1")
        _add_request(inv_fake, "dup-failed", status="failed")
        inv_fake.fail_completion_once = True

        with pytest.raises(RuntimeError):
            await _process("main-1")
        assert _request(inv_fake, "dup-failed")["status"] == "failed"

    @pytest.mark.asyncio
    @pytest.mark.parametrize("request_type", ["partial_deletion", "anonymization"])
    async def test_non_full_request_with_a_nulled_user_fails_fast(
        self, inv_app, inv_fake, request_type
    ):
        _add_request(
            inv_fake,
            "gone-1",
            user_id=None,
            request_type=request_type,
            data_types=["chats"],
        )

        with pytest.raises(RuntimeError, match="subject account no longer exists"):
            await _process("gone-1")
        assert _request(inv_fake, "gone-1")["status"] == "failed"
        assert inv_fake.log == []
        for table in OWNED:
            assert len(_held(inv_fake, table, OTHER)) == 2, table


class TestFullDeletionGuards:
    @pytest.mark.asyncio
    async def test_unknown_request_raises_not_found(self, inv_app, inv_fake):
        """AC-9."""
        from app.services import retention_service

        with pytest.raises(retention_service.DeletionRequestNotFoundError):
            await _process("nope")

    @pytest.mark.asyncio
    async def test_a_completed_request_cannot_be_processed_again(
        self, inv_app, inv_fake
    ):
        """AC-9: it would re-run deletes against an id that may be reused."""
        from app.services import retention_service

        summary = {"auth_user": "deleted"}
        _add_request(inv_fake, "done", status="completed", summary=summary)

        with pytest.raises(retention_service.DeletionRequestAlreadyCompletedError):
            await _process("done")
        assert _request(inv_fake, "done")["deletion_summary"] == summary
        assert inv_fake.auth_calls == []
        assert inv_fake.log == []

    @pytest.mark.asyncio
    async def test_an_admin_cannot_erase_their_own_account(self, inv_app, inv_fake):
        """AC-9."""
        from app.services import retention_service

        _add_request(inv_fake, "self-1", user_id=SUBJECT)

        with pytest.raises(retention_service.SelfDeletionNotAllowedError):
            await _process("self-1", processed_by=SUBJECT)
        assert inv_fake.auth_calls == []
        assert len(_held(inv_fake, "chats", SUBJECT)) == 2

    @pytest.mark.asyncio
    async def test_reprocessing_a_completed_request_is_409_over_http(
        self, inv_app, inv_fake
    ):
        """AC-9."""
        app, _ = inv_app
        _add_request(inv_fake, "done", status="completed")
        async with _client(app) as c:
            response = await c.post("/api/admin/data-deletion-requests/done/process")
        assert response.status_code == 409


class TestOtherRequestTypesNeverTouchAuth:
    @pytest.mark.asyncio
    @pytest.mark.parametrize(
        ("request_type", "data_types"),
        [("partial_deletion", ["feedback"]), ("anonymization", ["audit_logs"])],
    )
    async def test_does_not_delete_the_account(
        self, inv_app, inv_fake, request_type, data_types
    ):
        """AC-8."""
        _add_request(
            inv_fake, "req-1", request_type=request_type, data_types=data_types
        )
        await _process("req-1")

        assert inv_fake.auth_calls == []
        assert SUBJECT in inv_fake.auth_users
        assert len(_held(inv_fake, "chats", SUBJECT)) == 2
        assert _request(inv_fake, "req-1")["status"] == "completed"
