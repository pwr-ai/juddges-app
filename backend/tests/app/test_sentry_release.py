"""Release resolution for Sentry (#194): prod-v<semver> wiring."""

import pytest

from app.sentry import _resolve_release

pytestmark = pytest.mark.unit


def test_sentry_release_wins():
    """AC-4"""
    env = {"SENTRY_RELEASE": "custom", "APP_VERSION": "1.5.30", "GIT_SHA": "abc"}
    assert _resolve_release(env) == "custom"


def test_app_version_becomes_prod_tag():
    """AC-4"""
    assert _resolve_release({"APP_VERSION": "1.5.30"}) == "prod-v1.5.30"


def test_app_version_not_double_prefixed():
    """AC-4"""
    assert _resolve_release({"APP_VERSION": "prod-v1.5.30"}) == "prod-v1.5.30"


@pytest.mark.parametrize("version", ["unknown", "", "  "])
def test_unknown_or_empty_app_version_falls_to_git_sha(version):
    """AC-4"""
    env = {"APP_VERSION": version, "GIT_SHA": "abc123"}
    assert _resolve_release(env) == "abc123"


def test_nothing_set_returns_none():
    """AC-4"""
    assert _resolve_release({}) is None
    assert _resolve_release({"APP_VERSION": "unknown"}) is None


@pytest.mark.parametrize("empty", ["", "  "])
def test_empty_sentry_release_from_dotenv_falls_through(empty):
    """AC-4: `.env.example` ships `SENTRY_RELEASE=` as an empty line."""
    env = {"SENTRY_RELEASE": empty, "APP_VERSION": "2.0.0", "GIT_SHA": ""}
    assert _resolve_release(env) == "prod-v2.0.0"
