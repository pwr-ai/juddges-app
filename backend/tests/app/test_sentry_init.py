"""init_sentry() wiring (#194). sentry_sdk.init is spied, never run for real:
a real init installs process-global integrations that leak across the suite."""

import pytest

import app.sentry as sentry_mod
from app.sentry import _scrub_event, init_sentry

pytestmark = pytest.mark.unit

DSN = "https://public@example.invalid/1"


@pytest.fixture
def spy(monkeypatch):
    import sentry_sdk

    calls: list[dict] = []
    monkeypatch.setattr(sentry_sdk, "init", lambda **kw: calls.append(kw))
    for k in (
        "SENTRY_DSN",
        "SENTRY_RELEASE",
        "GIT_SHA",
        "APP_VERSION",
        "SENTRY_TRACES_SAMPLE_RATE",
    ):
        monkeypatch.delenv(k, raising=False)
    return calls


def test_no_dsn_never_inits(spy):
    """AC-5"""
    init_sentry()
    assert spy == []


def test_defaults_and_hardening(spy, monkeypatch):
    """AC-1 AC-4 AC-5"""
    from sentry_sdk.integrations.celery import CeleryIntegration

    monkeypatch.setenv("SENTRY_DSN", DSN)
    monkeypatch.setenv("APP_VERSION", "9.9.9")
    init_sentry()
    assert len(spy) == 1
    kw = spy[0]
    assert kw["send_default_pii"] is False
    assert kw["include_local_variables"] is False
    assert kw["before_send"] is _scrub_event
    assert kw["traces_sample_rate"] == 0.1
    assert kw["sample_rate"] == 1.0
    assert kw["release"] == "prod-v9.9.9"
    assert any(isinstance(i, CeleryIntegration) for i in kw["integrations"])


def test_traces_sample_rate_env(spy, monkeypatch):
    """AC-5"""
    monkeypatch.setenv("SENTRY_DSN", DSN)
    monkeypatch.setenv("SENTRY_TRACES_SAMPLE_RATE", "0.5")
    init_sentry()
    assert spy[0]["traces_sample_rate"] == 0.5


def test_module_exposes_release_resolver():
    """AC-4"""
    assert hasattr(sentry_mod, "_resolve_release")
