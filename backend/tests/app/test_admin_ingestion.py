"""Unit tests for the admin ingestion endpoints (#104).

Auth and the Celery task are mocked so no broker is required.
"""

import asyncio
from unittest.mock import MagicMock, PropertyMock, patch

import pytest
from httpx import ASGITransport, AsyncClient

from app.core.auth_jwt import AuthenticatedUser, require_admin

pytestmark = pytest.mark.unit


def _make_admin_user():
    return AuthenticatedUser(
        {"id": "admin-1", "email": "admin@test.com", "role": "service_role"},
        access_token="admin-token",
    )


@pytest.fixture
def admin_app():
    from app.server import app

    async def mock_require_admin():
        return _make_admin_user()

    app.dependency_overrides[require_admin] = mock_require_admin
    yield app
    app.dependency_overrides.clear()


async def _client(app):
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://test")


class TestStartIngestion:
    @patch("app.tasks.ingestion.ingest_judgments_task")
    async def test_submits_task_and_returns_id(self, mock_task, admin_app):
        mock_task.delay.return_value = MagicMock(id="task-123")
        async with await _client(admin_app) as client:
            resp = await client.post(
                "/api/admin/ingestion/start", json={"polish": 100, "uk": 50}
            )
        assert resp.status_code == 200
        body = resp.json()
        assert body["task_id"] == "task-123"
        assert body["status"] == "PENDING"
        mock_task.delay.assert_called_once()
        _, kwargs = mock_task.delay.call_args
        assert kwargs["polish"] == 100
        assert kwargs["uk"] == 50

    async def test_rejects_zero_sample_sizes(self, admin_app):
        async with await _client(admin_app) as client:
            resp = await client.post(
                "/api/admin/ingestion/start", json={"polish": 0, "uk": 0}
            )
        assert resp.status_code == 400

    async def test_rejects_skip_both(self, admin_app):
        async with await _client(admin_app) as client:
            resp = await client.post(
                "/api/admin/ingestion/start",
                json={"polish": 10, "skip_polish": True, "skip_uk": True},
            )
        assert resp.status_code == 400

    @patch("app.tasks.ingestion.ingest_judgments_task")
    async def test_broker_failure_returns_503(self, mock_task, admin_app):
        mock_task.delay.side_effect = OSError("broker down")
        async with await _client(admin_app) as client:
            resp = await client.post("/api/admin/ingestion/start", json={"polish": 10})
        assert resp.status_code == 503


class TestIngestionStatus:
    @patch("app.workers.celery_app")
    @patch("celery.result.AsyncResult")
    async def test_progress_state(self, mock_async_result, _app, admin_app):
        result = MagicMock()
        result.state = "PROGRESS"
        result.info = {"completed": 5, "total": 10, "processed": 5}
        mock_async_result.return_value = result

        async with await _client(admin_app) as client:
            resp = await client.get(
                "/api/admin/ingestion/status", params={"task_id": "t1"}
            )
        assert resp.status_code == 200
        body = resp.json()
        assert body["state"] == "PROGRESS"
        assert body["progress"]["completed"] == 5
        assert body["result"] is None

    @patch("app.workers.celery_app")
    @patch("celery.result.AsyncResult")
    async def test_success_state(self, mock_async_result, _app, admin_app):
        result = MagicMock()
        result.state = "SUCCESS"
        result.info = {"status": "completed", "total_ingested": 42}
        mock_async_result.return_value = result

        async with await _client(admin_app) as client:
            resp = await client.get(
                "/api/admin/ingestion/status", params={"task_id": "t1"}
            )
        body = resp.json()
        assert body["state"] == "SUCCESS"
        assert body["result"]["total_ingested"] == 42

    @patch("app.workers.celery_app")
    @patch("celery.result.AsyncResult")
    async def test_failure_state(self, mock_async_result, _app, admin_app):
        result = MagicMock()
        result.state = "FAILURE"
        result.info = ValueError("boom")
        mock_async_result.return_value = result

        async with await _client(admin_app) as client:
            resp = await client.get(
                "/api/admin/ingestion/status", params={"task_id": "t1"}
            )
        body = resp.json()
        assert body["state"] == "FAILURE"
        assert "boom" in body["error"]


def _on_event_loop() -> bool:
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return False
    return True


class TestIngestionOffLoop:
    """#145: broker and result-backend I/O must not run on the event loop.

    The fakes call ``asyncio.get_running_loop()``, which succeeds only on the
    event-loop thread, so each recorded flag says where the call ran.
    """

    @patch("app.tasks.ingestion.ingest_judgments_task")
    async def test_start_submits_off_loop(self, mock_task, admin_app):
        calls: list[bool] = []

        def delay(**kwargs):
            calls.append(_on_event_loop())
            return MagicMock(id="task-off")

        mock_task.delay.side_effect = delay
        async with await _client(admin_app) as client:
            resp = await client.post("/api/admin/ingestion/start", json={"polish": 10})
        assert resp.status_code == 200
        assert resp.json()["task_id"] == "task-off"
        assert calls == [False]

    @patch("app.workers.celery_app")
    @patch("celery.result.AsyncResult")
    async def test_status_reads_backend_off_loop(
        self, mock_async_result, _app, admin_app
    ):
        calls: list[tuple[str, bool]] = []

        def reader(label, value):
            def _get():
                calls.append((label, _on_event_loop()))
                return value

            return PropertyMock(side_effect=_get)

        result_cls = type("FakeResult", (), {})
        result_cls.state = reader("state", "SUCCESS")
        result_cls.info = reader("info", {"total_ingested": 3})
        mock_async_result.return_value = result_cls()

        async with await _client(admin_app) as client:
            resp = await client.get(
                "/api/admin/ingestion/status", params={"task_id": "t1"}
            )
        assert resp.status_code == 200
        assert resp.json()["result"]["total_ingested"] == 3
        assert {label for label, _ in calls} == {"state", "info"}
        assert not [label for label, on_loop in calls if on_loop], calls
