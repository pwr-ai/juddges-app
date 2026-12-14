"""Unit tests for the GDPR erasure flow end to end (#506).

submit (subject) -> process (operator) -> data gone, plus the subject's own
status listing. A MagicMock chain would only prove that calls were made, so a
small in-memory stand-in for the Supabase client is used: rows really are
deleted or rewritten, and the assertions look at what is left in the tables.

No database is required.
"""

import itertools
from unittest.mock import patch

import pytest
from httpx import ASGITransport, AsyncClient

from app.core.auth_jwt import AuthenticatedUser, get_current_user, require_admin

pytestmark = pytest.mark.unit

SUBJECT = "user-subject"
OTHER = "user-other"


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

    def select(self, *_a, **_k):
        self._op = "select"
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

    def order(self, column, desc=False):
        self._order = (column, desc)
        return self

    def limit(self, n):
        self._limit = n
        return self

    def _matches(self, row):
        return all(row.get(c) == v for c, v in self._filters)

    def execute(self):
        rows = self._store.tables.setdefault(self._name, [])
        if self._op == "insert":
            row = {"id": f"req-{next(self._store.ids)}", **self._payload}
            rows.append(row)
            return _Result([dict(row)])
        matched = [r for r in rows if self._matches(r)]
        if self._op == "delete":
            self._store.tables[self._name] = [r for r in rows if r not in matched]
            return _Result([dict(r) for r in matched])
        if self._op == "update":
            for r in matched:
                r.update(self._payload)
            return _Result([dict(r) for r in matched])
        if self._order:
            col, desc = self._order
            matched.sort(key=lambda r: r.get(col) or "", reverse=desc)
        if self._limit is not None:
            matched = matched[: self._limit]
        return _Result([dict(r) for r in matched])


class FakeSupabase:
    def __init__(self, tables):
        self.tables = tables
        self.ids = itertools.count(1)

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


@pytest.fixture
def app_with(fake):
    from app.server import app

    current = {"id": SUBJECT}

    async def _current_user():
        return _user(current["id"])

    async def _admin():
        return AuthenticatedUser(
            {"id": "admin-1", "email": "a@test.com", "role": "service_role"},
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
            after = (await c.get("/api/legal/data-deletion-requests")).json()[
                "requests"
            ]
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
                    "processed_by": "admin-1",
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
