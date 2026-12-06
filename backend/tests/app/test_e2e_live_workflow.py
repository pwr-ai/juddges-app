"""Contract tests for the nightly live browser-suite workflow (issue #696).

Static checks on `.github/workflows/e2e-live.yml` and on the login helper that
the workflow's public HTML report depends on. Note: ci.yml path filters do not
include the workflow file, so a PR editing only the workflow will not re-run
this test.
"""

import json
from pathlib import Path

import pytest
import yaml

pytestmark = pytest.mark.unit

REPO_ROOT = Path(__file__).resolve().parents[3]
WORKFLOW = REPO_ROOT / ".github" / "workflows" / "e2e-live.yml"
REAL_AUTH = REPO_ROOT / "frontend" / "tests" / "e2e" / "helpers" / "real-auth.ts"
DOC = REPO_ROOT / "docs" / "how-to" / "run-live-e2e-verification.md"

REQUIRED_CHECKS = {
    "Backend Lint",
    "Backend Unit Tests",
    "Frontend Lint",
    "Frontend Unit Tests",
    "Frontend E2E Smoke (UI-only)",
    "Database Contract",
    "Frontend Route Contract (Chromium)",
}


def _wf() -> dict:
    assert WORKFLOW.exists(), f"{WORKFLOW} missing"
    return yaml.safe_load(WORKFLOW.read_text())


def _triggers(wf: dict) -> dict:
    # PyYAML parses the bare `on:` key as boolean True.
    return wf.get("on", wf.get(True))


def _jobs(wf: dict) -> dict:
    return wf["jobs"]


def _preflight(wf: dict) -> dict:
    jobs = _jobs(wf)
    assert "preflight" in jobs, "preflight job missing"
    return jobs["preflight"]


def _e2e_job(wf: dict) -> dict:
    jobs = _jobs(wf)
    assert "e2e" in jobs, "e2e job missing"
    return jobs["e2e"]


def _steps(job: dict) -> list[dict]:
    return job.get("steps", [])


def _run_step(wf: dict) -> dict:
    for step in _steps(_e2e_job(wf)):
        if "playwright test" in step.get("run", ""):
            return step
    pytest.fail("no step runs `playwright test`")


def _uploads(wf: dict) -> list[dict]:
    return [
        s
        for job in _jobs(wf).values()
        for s in _steps(job)
        if str(s.get("uses", "")).startswith("actions/upload-artifact")
    ]


def test_triggers_are_schedule_and_dispatch_only():
    """AC-1: workflow exists, runs on cron + workflow_dispatch only."""
    wf = _wf()
    triggers = _triggers(wf)
    assert set(triggers) == {"schedule", "workflow_dispatch"}
    assert triggers["schedule"][0]["cron"]
    for forbidden in ("pull_request", "pull_request_target", "push"):
        assert forbidden not in triggers


def test_dispatch_inputs_present():
    """AC-1: manual dispatch can override URLs and filter specs."""
    inputs = _triggers(_wf())["workflow_dispatch"]["inputs"]
    assert {"base_url", "backend_url", "grep"} <= set(inputs)


def test_not_a_required_check():
    """AC-2: no job collides with a branch-protection required context."""
    jobs = _jobs(_wf())
    names = set(jobs) | {j.get("name") for j in jobs.values()}
    assert not (names & REQUIRED_CHECKS)


def test_preflight_gates_e2e_on_secrets():
    """AC-1: preflight checks secrets/vars; e2e needs it and reads its output."""
    wf = _wf()
    pre = _preflight(wf)
    blob = json.dumps(pre)
    for key in (
        "TEST_USER_EMAIL",
        "TEST_USER_PASSWORD",
        "E2E_BASE_URL",
        "E2E_BACKEND_BASE_URL",
    ):
        assert key in blob, f"preflight does not reference {key}"
    e2e = _e2e_job(wf)
    needs = e2e["needs"]
    assert "preflight" in ([needs] if isinstance(needs, str) else needs)
    assert "needs.preflight.outputs" in e2e["if"]


def test_cron_gated_by_repo_variable():
    """AC-1: scheduled runs stay inert until E2E_LIVE_NIGHTLY=true (triage first)."""
    blob = json.dumps(_preflight(_wf()))
    assert "vars.E2E_LIVE_NIGHTLY" in blob
    assert "github.event_name" in blob


def test_runs_chromium_project_with_live_env():
    """AC-1: runs the chromium project (not route-contract) with live env."""
    step = _run_step(_wf())
    run = step["run"]
    assert "--project=chromium" in run
    assert "route-contract" not in run
    env = step.get("env", {})
    for key in (
        "E2E_BASE_URL",
        "E2E_BACKEND_BASE_URL",
        "TEST_USER_EMAIL",
        "TEST_USER_PASSWORD",
        "NEXT_PUBLIC_BASE_URL",
        "API_BASE_URL",
    ):
        assert key in env, f"run step env lacks {key}"
    for key in ("TEST_USER_EMAIL", "TEST_USER_PASSWORD"):
        assert "secrets." in str(env[key]), f"{key} must come from secrets"


def test_installs_only_chromium():
    """AC-1: browser install limited to chromium."""
    installs = [
        s["run"]
        for s in _steps(_e2e_job(_wf()))
        if "playwright install" in s.get("run", "")
    ]
    assert installs and all("chromium" in r for r in installs)


def test_html_report_uploaded_always():
    """AC-1: HTML report artifact is uploaded on every run."""
    ups = [u for u in _uploads(_wf()) if "playwright-report" in str(u["with"]["path"])]
    assert ups, "no playwright-report upload"
    assert all("always()" in str(u.get("if", "")) for u in ups)


def test_only_report_is_uploaded():
    """AC-1: nothing but the report leaves the runner (public repo)."""
    ups = _uploads(_wf())
    assert ups
    for u in ups:
        path = str(u["with"]["path"])
        assert "playwright-report" in path
        assert "test-results" not in path
        assert ".auth" not in path


def test_traces_disabled():
    """AC-1: traces off, they record the test user's session cookies."""
    assert "--trace=off" in _run_step(_wf())["run"]


def test_no_docker_builds():
    """AC-1: no Docker build/push in GHA (project policy)."""
    text = WORKFLOW.read_text()
    for needle in (
        "docker build",
        "docker compose",
        "build-push-action",
        "docker/login-action",
    ):
        assert needle not in text


def test_job_hygiene():
    """AC-1: timeout, concurrency, least-privilege permissions."""
    wf = _wf()
    assert "timeout-minutes" in _e2e_job(wf)
    assert "concurrency" in wf
    assert wf["permissions"] == {"contents": "read"}


def test_no_expression_injection_in_run_blocks():
    """AC-1: dispatch inputs reach the shell via env only."""
    for job in _jobs(_wf()).values():
        for step in _steps(job):
            run = step.get("run", "")
            assert "${{ github.event.inputs" not in run
            assert "${{ inputs." not in run


def test_no_service_role_key_in_jobs():
    """AC-1: service-role key never reaches the browser-test job."""
    assert "SUPABASE_SERVICE_ROLE_KEY" not in json.dumps(_jobs(_wf()))


def test_login_helper_does_not_put_password_in_report_steps():
    """AC-1: public HTML report must not carry the password in step titles."""
    src = REAL_AUTH.read_text()
    for needle in (
        ".fill(password",
        "pressSequentially(password",
        "keyboard.type(password",
        "keyboard.insertText(password",
    ):
        assert needle not in src, f"real-auth.ts contains {needle}"
    assert "evaluate(" in src


def test_docs_have_browser_suite_section():
    """AC-5: how-to documents the browser suite and the workflow."""
    text = DOC.read_text()
    assert "e2e-live.yml" in text
    assert "TEST_USER_EMAIL" in text
