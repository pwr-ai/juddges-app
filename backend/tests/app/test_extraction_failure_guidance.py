"""Extraction timeouts/disconnects end FAILED with retry guidance (#539).

AC-4. ``app.extraction_domain.failure_guidance`` does not exist yet (module to
be created); it is imported inside the tests.
"""

from __future__ import annotations

import importlib
from unittest.mock import MagicMock

import httpx
import openai
import pytest
from celery.exceptions import SoftTimeLimitExceeded

pytestmark = pytest.mark.unit


def _g():
    return importlib.import_module("app.extraction_domain.failure_guidance")


def _quota_error() -> openai.RateLimitError:
    request = httpx.Request("POST", "https://api.openai.com/v1/x")
    body = {"code": "insufficient_quota"}
    return openai.RateLimitError(
        "quota", response=httpx.Response(429, request=request, json=body), body=body
    )


def test_ac4_soft_time_limit_is_retryable_with_fewer_documents_hint():
    c = _g().classify_extraction_failure(SoftTimeLimitExceeded())
    assert c.retryable is True
    assert "fewer documents" in _g().format_failure_message(c)


def test_ac4_connection_error_mentions_lost_connection_and_saved_progress():
    c = _g().classify_extraction_failure(ConnectionError("redis gone"))
    assert c.retryable is True
    msg = _g().format_failure_message(c).lower()
    assert "lost its connection" in msg
    assert "retry the job" in msg


def test_ac4_openai_quota_is_not_retryable():
    c = _g().classify_extraction_failure(_quota_error())
    assert c.retryable is False
    assert "quota" in _g().format_failure_message(c).lower()


@pytest.mark.parametrize("info", ["SoftTimeLimitExceeded()", None, {"exc_type": "X"}])
def test_ac4_str_dict_none_info_never_raises(info):
    c = _g().classify_extraction_failure(info)
    assert _g().format_failure_message(c)


def test_ac4_soft_limit_text_info_is_matched_by_type_name():
    c = _g().classify_extraction_failure("SoftTimeLimitExceeded(300)")
    assert c.retryable is True


def test_ac4_unknown_error_is_not_retryable():
    assert _g().classify_extraction_failure(KeyError("x")).retryable is False


def test_ac4_handle_failed_task_stores_guidance(monkeypatch):
    # The package re-exports an APIRouter under the same name; use the module.
    jobs_router = importlib.import_module("app.extraction_domain.jobs_router")

    stored = MagicMock()
    monkeypatch.setattr(jobs_router, "update_job_status_in_supabase", stored)
    task_result = MagicMock()
    task_result.failed.return_value = True
    task_result.info = SoftTimeLimitExceeded()

    jobs_router._handle_failed_task(task_result, "FAILURE", "job-1")

    message = stored.call_args.kwargs["error_message"]
    assert "fewer documents" in message


def test_ac4_reaper_message_keeps_counts_and_adds_guidance(monkeypatch):
    from app.tasks import maintenance
    from tests.app.test_extraction_job_lifecycle import FakeSupabase

    fake = FakeSupabase(
        results={
            "select": [
                [
                    {
                        "job_id": "dead-job",
                        "completed_documents": 4,
                        "total_documents": 10,
                        "attempts": 2,
                    }
                ]
            ]
        }
    )
    monkeypatch.setattr("app.core.supabase.supabase_client", fake)

    maintenance.reap_stale_extraction_jobs.apply()

    message = fake.first("update")["payload"]["error_message"]
    assert "Worker stopped reporting after 4 of 10" in message
    assert "retry" in message.lower()


# ---- worker task -----------------------------------------------------------


def _resolved(value):
    async def _coro():
        return value

    return _coro()


def _run(monkeypatch, extractor_effect, *, retries=0, docs_effect=None, n_docs=3):
    from app import workers
    from app.models import DocumentExtractionRequest

    ids = [f"d{i}" for i in range(1, n_docs + 1)]

    def _docs(requested):
        if docs_effect is not None:
            raise docs_effect
        return _resolved(
            [
                type("Doc", (), {"full_text": f"t-{i}", "document_id": i})()
                for i in requested
            ]
        )

    extractor = MagicMock()
    extractor.extract_information_with_structured_output.side_effect = extractor_effect
    writes: list[dict] = []
    monkeypatch.setattr(workers, "get_documents_by_id", _docs)
    monkeypatch.setattr(workers, "get_llm", MagicMock())
    monkeypatch.setattr(workers, "prepare_schema_from_db", MagicMock())
    monkeypatch.setattr(
        workers, "InformationExtractor", MagicMock(return_value=extractor)
    )
    monkeypatch.setattr(workers, "_claim_job", lambda *a, **k: None)
    monkeypatch.setattr(workers, "_load_completed_results", lambda _j: [])
    monkeypatch.setattr(workers, "_fetch_job_results_from_supabase", lambda _j: [])
    monkeypatch.setattr(workers, "_cancellation_requested", lambda _j: False)
    monkeypatch.setattr(
        workers, "_update_job_results_in_supabase", lambda **kw: writes.append(kw)
    )
    request = DocumentExtractionRequest(
        collection_id="c",
        document_ids=ids,
        extraction_context="ctx",
        user_schema={"type": "object", "description": "d", "required": []},
        prompt_id="p",
    )
    task = workers.extract_information_from_documents_task
    return task, request, extractor, writes, retries


def test_ac4_soft_timeout_aborts_loop_and_writes_failure_with_guidance(
    monkeypatch, celery_eager
):
    def _extract(_payload):
        async def _boom():
            raise SoftTimeLimitExceeded()

        return _boom()

    task, request, extractor, writes, _ = _run(monkeypatch, _extract)
    task.apply(kwargs={"request": request})

    assert extractor.extract_information_with_structured_output.call_count == 1, (
        "a soft timeout must abort the loop, not be recorded as one document failure"
    )
    final = writes[-1]
    assert final["status"] == "FAILURE"
    assert "fewer documents" in final["error_message"]


def test_ac4_exhausted_transient_retries_write_failure_before_reraising(
    monkeypatch, celery_eager
):
    task, request, _, writes, _ = _run(
        monkeypatch, None, docs_effect=ConnectionError("redis gone")
    )
    with pytest.raises(ConnectionError):
        task.apply(kwargs={"request": request}, retries=3)

    failures = [w for w in writes if w.get("status") == "FAILURE"]
    assert len(failures) == 1
    assert "retry" in failures[0]["error_message"].lower()


def test_ac4_transient_error_with_retries_left_writes_no_failure(
    monkeypatch, celery_eager
):
    from celery.exceptions import Retry

    task, request, _, writes, _ = _run(
        monkeypatch, None, docs_effect=ConnectionError("redis gone")
    )
    with pytest.raises(Retry):
        task.apply(kwargs={"request": request}, retries=0)

    assert [w for w in writes if w.get("status") == "FAILURE"] == []
