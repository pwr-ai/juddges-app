"""Issue #145: Celery broker and result-backend calls in the extraction
handlers must not run on the event loop.

Detection: every fake Celery call records ``asyncio.get_running_loop()``
success. That call succeeds only on the event-loop thread, so a recorded
``True`` means the blocking call ran on the loop; in a worker thread it raises
RuntimeError and the call is recorded as ``False``.
"""

from __future__ import annotations

import asyncio
from unittest.mock import MagicMock, patch

import pytest

from tests.app.conftest import _install_jwt_user_override
from tests.app.test_extraction_jobs_router import (
    _BEARER_HEADERS,
    _GET_JOB_ID,
    _USER_001,
    _owned_job_store,
    _submit_job_store,
)

pytestmark = pytest.mark.unit

_SCHEMA = {"field": {"type": "string", "description": "test", "required": True}}


def _on_event_loop() -> bool:
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return False
    return True


class Recorder:
    def __init__(self) -> None:
        self.calls: list[tuple[str, bool]] = []

    def record(self, label: str) -> None:
        self.calls.append((label, _on_event_loop()))

    def assert_off_loop(self, *expected: str) -> None:
        seen = {label for label, _ in self.calls}
        assert set(expected) <= seen, f"expected {expected}, saw {self.calls}"
        on_loop = [label for label, flag in self.calls if flag]
        assert not on_loop, f"ran on the event loop: {on_loop}"


def _fake_result(rec: Recorder, *, state, info, ready=False, failed=False, get=None):
    """An AsyncResult double whose backend reads record where they ran."""

    def prop(label, value):
        def _get(self):
            rec.record(label)
            return value

        return property(_get)

    def method(label, value):
        def _call(self, *a, **k):
            rec.record(label)
            return value

        return _call

    cls = type(
        "FakeAsyncResult",
        (),
        {
            "state": prop("state", state),
            "info": prop("info", info),
            "ready": method("ready", ready),
            "failed": method("failed", failed),
            "get": method("get", get),
        },
    )
    return cls()


class TestGetJobOffLoop:
    async def test_in_progress_reads_backend_off_loop(self, client, valid_api_headers):
        _install_jwt_user_override(_USER_001)
        rec = Recorder()
        result = _fake_result(rec, state="STARTED", info={"completed_documents": 2})
        store = _owned_job_store(
            {"job_id": _GET_JOB_ID, "user_id": _USER_001, "status": "STARTED"}
        )
        with (
            patch("app.extraction_domain.jobs_router.AsyncResult", return_value=result),
            patch(
                "app.extraction_domain.jobs_router.update_job_status_in_supabase",
                return_value=True,
            ),
            patch("app.extraction_domain.jobs_router.supabase", store),
        ):
            response = await client.get(
                f"/extractions/{_GET_JOB_ID}",
                headers={**valid_api_headers, **_BEARER_HEADERS},
            )
        assert response.status_code == 200
        assert response.json()["status"] == "IN_PROGRESS"
        rec.assert_off_loop("state", "info", "ready")

    async def test_completed_fetches_results_off_loop(self, client, valid_api_headers):
        _install_jwt_user_override(_USER_001)
        rec = Recorder()
        result = _fake_result(
            rec,
            state="SUCCESS",
            info=[],
            ready=True,
            failed=False,
            get=[
                {
                    "collection_id": "col-1",
                    "document_id": "d1",
                    "status": "completed",
                    "created_at": "2026-01-01T00:00:00Z",
                    "updated_at": "2026-01-01T00:00:00Z",
                    "extracted_data": {},
                }
            ],
        )
        store = _owned_job_store(
            {"job_id": _GET_JOB_ID, "user_id": _USER_001, "status": "STARTED"}
        )
        with (
            patch("app.extraction_domain.jobs_router.AsyncResult", return_value=result),
            patch(
                "app.extraction_domain.jobs_router.update_job_status_in_supabase",
                return_value=True,
            ),
            patch("app.extraction_domain.jobs_router.supabase", store),
        ):
            response = await client.get(
                f"/extractions/{_GET_JOB_ID}",
                headers={**valid_api_headers, **_BEARER_HEADERS},
            )
        assert response.status_code == 200
        rec.assert_off_loop("state", "ready", "failed", "get")

    async def test_pending_recovery_runs_off_loop(self, client, valid_api_headers):
        """The PENDING branch resolves (and may resubmit) off the loop."""
        _install_jwt_user_override(_USER_001)
        rec = Recorder()
        result = _fake_result(rec, state="PENDING", info=None)
        store = _owned_job_store(
            {"job_id": _GET_JOB_ID, "user_id": _USER_001, "status": "PENDING"}
        )

        def resolve(job_id, *a, **k):
            rec.record("resolve_pending")
            from app.extraction_domain.jobs_router import _pending_batch_response

            return _pending_batch_response(job_id)

        with (
            patch("app.extraction_domain.jobs_router.AsyncResult", return_value=result),
            patch(
                "app.extraction_domain.jobs_router._resolve_pending_job",
                side_effect=resolve,
            ),
            patch("app.extraction_domain.jobs_router.supabase", store),
        ):
            response = await client.get(
                f"/extractions/{_GET_JOB_ID}",
                headers={**valid_api_headers, **_BEARER_HEADERS},
            )
        assert response.status_code == 200
        rec.assert_off_loop("state", "info", "resolve_pending")


class TestCancelJobOffLoop:
    async def test_cancel_reads_state_and_revokes_off_loop(
        self, client, valid_api_headers
    ):
        _install_jwt_user_override(_USER_001)
        rec = Recorder()
        result = _fake_result(rec, state="STARTED", info={"some": "info"})
        celery = MagicMock()
        celery.control.revoke.side_effect = lambda *a, **k: rec.record("revoke")
        with (
            patch("app.extraction_domain.jobs_router.AsyncResult", return_value=result),
            patch("app.extraction_domain.jobs_router.celery_app", celery),
        ):
            response = await client.delete(
                "/extractions/job-789",
                headers={**valid_api_headers, **_BEARER_HEADERS},
            )
        assert response.status_code == 200
        assert response.json()["status"] == "cancelled"
        rec.assert_off_loop("state", "ready", "revoke")


class TestSubmitOffLoop:
    async def test_create_job_enqueues_off_loop(
        self, client, valid_api_headers, override_user_auth
    ):
        """POST /extractions: the whole submit path, down to apply_async."""
        override_user_auth("user-1")
        rec = Recorder()
        task = MagicMock()
        task.apply_async.side_effect = lambda *a, **k: rec.record("apply_async")
        with (
            patch(
                "app.extraction_domain.shared.extract_information_from_documents_task",
                task,
            ),
            patch("app.extraction_domain.shared.supabase", _submit_job_store()),
            patch(
                "app.extraction_domain.jobs_router._fetch_schema_from_db",
                return_value=_SCHEMA,
            ),
        ):
            response = await client.post(
                "/extractions",
                json={
                    "collection_id": "col-1",
                    "schema_id": "550e8400-e29b-41d4-a716-446655440000",
                    "document_ids": ["doc-1"],
                    "extraction_context": "Extract legal info",
                },
                headers={**valid_api_headers, **_BEARER_HEADERS},
            )
        assert response.status_code == 202
        rec.assert_off_loop("apply_async")

    async def test_create_db_job_submits_off_loop(
        self, client, valid_api_headers, override_user_auth
    ):
        override_user_auth("user-1")
        rec = Recorder()

        def submit(*a, **k):
            rec.record("submit")
            return "task-db-1"

        with (
            patch(
                "app.extraction_domain.jobs_router._fetch_schema_from_db",
                return_value={"name": "S", "description": "d", "text": _SCHEMA},
            ),
            patch(
                "app.extraction_domain.jobs_router._submit_extraction_task",
                side_effect=submit,
            ),
        ):
            response = await client.post(
                "/extractions/db",
                json={
                    "collection_id": "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
                    "schema_id": "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
                    "document_ids": ["eeeeeeee-eeee-4eee-8eee-eeeeeeeee001"],
                    "extraction_context": "Extract structured contract data",
                    "language": "pl",
                },
                headers={**valid_api_headers, **_BEARER_HEADERS},
            )
        assert response.status_code == 202
        assert response.json()["job_id"] == "task-db-1"
        rec.assert_off_loop("submit")

    async def test_bulk_submits_off_loop(
        self, client, valid_api_headers, override_user_auth
    ):
        override_user_auth("user-1")
        rec = Recorder()

        def submit(*a, **k):
            rec.record("submit")
            return "task-bulk-1"

        with (
            patch("app.extraction_domain.jobs_router.supabase", MagicMock()),
            patch(
                "app.extraction_domain.jobs_router._check_supabase_available",
                return_value=None,
            ),
            patch(
                "app.extraction_domain.jobs_router._fetch_schema_from_db",
                return_value={"name": "S", **_SCHEMA},
            ),
            patch(
                "app.extraction_domain.jobs_router._submit_extraction_task",
                side_effect=submit,
            ),
        ):
            response = await client.post(
                "/extractions/bulk",
                json={
                    "collection_id": "col-1",
                    "schema_ids": ["550e8400-e29b-41d4-a716-446655440000"],
                    "document_ids": ["doc-1"],
                },
                headers={**valid_api_headers, **_BEARER_HEADERS},
            )
        assert response.status_code == 202, response.text
        rec.assert_off_loop("submit")


class TestCancelAudit:
    """The audit entry moved out of the threaded body; it must still be
    queued only after a successful revoke."""

    @pytest.mark.parametrize(
        ("state", "info", "ready", "expected_status", "audits"),
        [
            ("STARTED", {"some": "info"}, False, "cancelled", 1),
            ("PENDING", None, False, "not_found", 0),
            ("SUCCESS", [], True, "already_completed", 0),
        ],
    )
    async def test_audit_only_on_cancelled(
        self, client, valid_api_headers, state, info, ready, expected_status, audits
    ):
        _install_jwt_user_override(_USER_001)
        result = _fake_result(Recorder(), state=state, info=info, ready=ready)
        with (
            patch("app.extraction_domain.jobs_router.AsyncResult", return_value=result),
            patch("app.extraction_domain.jobs_router.celery_app", MagicMock()),
            patch("app.extraction_domain.jobs_router._audit_extraction_job") as audit,
        ):
            response = await client.delete(
                "/extractions/job-789",
                headers={**valid_api_headers, **_BEARER_HEADERS},
            )
        assert response.status_code == 200
        assert response.json()["status"] == expected_status
        assert audit.call_count == audits
        if audits:
            assert audit.call_args.kwargs == {
                "user_id": _USER_001,
                "action_type": "extraction_job_cancelled",
                "job_id": "job-789",
            }
