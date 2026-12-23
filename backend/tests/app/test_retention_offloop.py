"""
Issue #145: sync Supabase calls in RetentionService async methods must not run
on the event loop.

Detection: the fake builder's ``execute()`` and the auth admin ``delete_user``
call ``asyncio.get_running_loop()``. It succeeds only on the event-loop
thread, so a successful call is recorded as on-loop. In a worker thread it
raises RuntimeError and the call is recorded as off-loop.
"""

from __future__ import annotations

import asyncio
from types import SimpleNamespace
from unittest.mock import patch

import pytest

from app.services.retention_service import (
    FULL_DELETION_INVENTORY,
    RetentionService,
)

MODULE = "app.services.retention_service"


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

    def labels(self) -> list[str]:
        return [c for c, _ in self.calls]

    def assert_all_off_loop(self, min_calls: int = 1) -> None:
        assert len(self.calls) >= min_calls, f"expected >= {min_calls}: {self.calls}"
        on_loop = [c for c, flag in self.calls if flag]
        assert not on_loop, f"ran on the event loop: {on_loop}"


class FakeBuilder:
    def __init__(self, rec: Recorder, label: str, responses: dict) -> None:
        self._rec = rec
        self._label = label
        self._responses = responses
        self._op = "rpc" if label.startswith("rpc:") else "select"

    def _op_chain(self, op: str):
        def method(*a, **k):
            self._op = op
            return self

        return method

    def __getattr__(self, name: str):
        if name in ("select", "insert", "update", "delete"):
            return self._op_chain(name)
        # eq / neq / in_ / gte / ... : chainable no-ops
        return lambda *a, **k: self

    def execute(self):
        key = (
            self._label
            if self._label.startswith("rpc:")
            else (f"{self._label}.{self._op}")
        )
        self._rec.record(key)
        return SimpleNamespace(data=self._responses.get(key, []))


class FakeAuthAdmin:
    def __init__(self, rec: Recorder) -> None:
        self._rec = rec

    def delete_user(self, user_id: str, should_soft_delete: bool = False):
        self._rec.record("auth.delete_user")


class FakeClient:
    def __init__(self, rec: Recorder, responses: dict | None = None) -> None:
        self._rec = rec
        self._responses = responses or {}
        self.auth = SimpleNamespace(admin=FakeAuthAdmin(rec))

    def table(self, name: str) -> FakeBuilder:
        return FakeBuilder(self._rec, name, self._responses)

    def rpc(self, name: str, params: dict | None = None) -> FakeBuilder:
        return FakeBuilder(self._rec, f"rpc:{name}", self._responses)


def _patched(client: FakeClient):
    return patch(f"{MODULE}.get_admin_supabase_client", return_value=client)


@pytest.mark.unit
async def test_archive_expired_audit_logs_off_loop() -> None:
    rec = Recorder()
    client = FakeClient(rec, {"rpc:archive_expired_audit_logs": 5})
    with _patched(client):
        result = await RetentionService.archive_expired_audit_logs()
    assert result["status"] == "success"
    assert result["archived_count"] == 5
    rec.assert_all_off_loop(1)


@pytest.mark.unit
async def test_export_user_data_off_loop() -> None:
    rec = Recorder()
    with _patched(FakeClient(rec)):
        result = await RetentionService.export_user_data("u1")
    assert result["status"] == "success"
    rec.assert_all_off_loop(6)


@pytest.mark.unit
async def test_request_data_deletion_off_loop() -> None:
    rec = Recorder()
    client = FakeClient(rec, {"data_deletion_requests.insert": [{"id": "r1"}]})
    with _patched(client):
        result = await RetentionService.request_data_deletion("u1")
    assert result["request_id"] == "r1"
    rec.assert_all_off_loop(1)


@pytest.mark.unit
async def test_process_full_deletion_off_loop_and_ordered() -> None:
    rec = Recorder()
    responses = {
        "data_deletion_requests.select": [
            {
                "id": "r1",
                "user_id": "u1",
                "request_type": "full_deletion",
                "data_types": [],
                "status": "pending",
                "deletion_summary": None,
            }
        ],
    }
    client = FakeClient(rec, responses)
    with _patched(client):
        result = await RetentionService.process_deletion_request("r1", "admin")

    assert result["status"] == "success"
    assert result["deletion_summary"]["auth_user"] == "deleted"
    labels = rec.labels()
    n_delete = sum(1 for v in FULL_DELETION_INVENTORY.values() if v[0] == "delete")
    assert sum(1 for label in labels if label.endswith(".delete")) >= n_delete
    # erase owned rows -> auth user -> completed status
    auth_idx = labels.index("auth.delete_user")
    assert all(
        i < auth_idx for i, label in enumerate(labels) if label.endswith(".delete")
    )
    assert labels[-1] == "data_deletion_requests.update"
    rec.assert_all_off_loop(n_delete + 4)


@pytest.mark.unit
async def test_process_full_deletion_supersedes_siblings_off_loop() -> None:
    rec = Recorder()

    class SiblingClient(FakeClient):
        def table(self, name: str) -> FakeBuilder:
            builder = super().table(name)
            if name == "data_deletion_requests":
                orig = builder.execute
                seen = {"n": 0}

                def execute():
                    res = orig()
                    if builder._op == "select":
                        seen["n"] += 1
                        res.data = (
                            [
                                {
                                    "id": "r1",
                                    "user_id": "u1",
                                    "request_type": "full_deletion",
                                    "data_types": [],
                                    "status": "pending",
                                    "deletion_summary": None,
                                }
                            ]
                            if self._first_select()
                            else [{"id": "sib"}]
                        )
                    return res

                builder.execute = execute
            return builder

        def _first_select(self) -> bool:
            n = sum(1 for lbl in rec.labels() if lbl == "data_deletion_requests.select")
            return n == 1

    with _patched(SiblingClient(rec)):
        result = await RetentionService.process_deletion_request("r1", "admin")

    assert result["status"] == "success"
    labels = rec.labels()
    # select(request), update(in_progress), select(siblings), ..., update x2
    assert labels.count("data_deletion_requests.select") == 2
    assert labels.count("data_deletion_requests.update") == 3
    rec.assert_all_off_loop(10)


@pytest.mark.unit
async def test_process_partial_deletion_off_loop() -> None:
    rec = Recorder()
    responses = {
        "data_deletion_requests.select": [
            {
                "id": "r2",
                "user_id": "u1",
                "request_type": "partial_deletion",
                "data_types": ["feedback", "analytics"],
                "status": "pending",
                "deletion_summary": None,
            }
        ],
    }
    with _patched(FakeClient(rec, responses)):
        result = await RetentionService.process_deletion_request("r2", "admin")
    assert result["status"] == "success"
    assert rec.labels().count("search_feedback.delete") == 1
    rec.assert_all_off_loop(6)


@pytest.mark.unit
async def test_process_anonymization_off_loop() -> None:
    rec = Recorder()
    responses = {
        "data_deletion_requests.select": [
            {
                "id": "r3",
                "user_id": "u1",
                "request_type": "anonymization",
                "data_types": ["audit_logs", "search_queries"],
                "status": "pending",
                "deletion_summary": None,
            }
        ],
    }
    with _patched(FakeClient(rec, responses)):
        result = await RetentionService.process_deletion_request("r3", "admin")
    assert result["status"] == "success"
    rec.assert_all_off_loop(5)


@pytest.mark.unit
async def test_failed_status_update_off_loop() -> None:
    rec = Recorder()
    responses = {
        "data_deletion_requests.select": [
            {
                "id": "r4",
                "user_id": "u1",
                "request_type": "partial_deletion",
                "data_types": ["audit_logs"],
                "status": "pending",
                "deletion_summary": None,
            }
        ],
    }
    client = FakeClient(rec, responses)

    async def boom(*a, **k):
        raise ValueError("boom")

    with (
        _patched(client),
        patch.object(RetentionService, "_delete_data", boom),
        pytest.raises(ValueError),
    ):
        await RetentionService.process_deletion_request("r4", "admin")
    # select, in_progress update, failed update
    assert rec.labels()[-1] == "data_deletion_requests.update"
    rec.assert_all_off_loop(3)
