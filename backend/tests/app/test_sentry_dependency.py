"""sentry-sdk must ship in the prod image (#194).

The backend Dockerfile runs ``uv sync --frozen --no-dev`` with no ``--extra``,
so an SDK that lives only in an optional extra is absent in prod and
``init_sentry()`` silently takes its ImportError branch.
"""

import importlib.util
import re
import tomllib
from pathlib import Path

import pytest

pytestmark = pytest.mark.unit

PYPROJECT = Path(__file__).resolve().parents[2] / "pyproject.toml"


def _names(specs: list[str]) -> set[str]:
    return {re.split(r"[\[<>=!~ ;]", s, maxsplit=1)[0].lower() for s in specs}


def test_sentry_sdk_is_core_dependency():
    """AC-1: sentry-sdk in [project].dependencies, not only an extra."""
    data = tomllib.loads(PYPROJECT.read_text())
    assert "sentry-sdk" in _names(data["project"]["dependencies"])


def test_observability_extra_removed():
    """AC-1: the observability extra is gone (sentry-sdk moved to core)."""
    data = tomllib.loads(PYPROJECT.read_text())
    extras = data["project"].get("optional-dependencies", {})
    assert "observability" not in extras


def test_sentry_sdk_importable_in_test_env():
    """AC-1: the real SDK is installed in the default environment."""
    assert importlib.util.find_spec("sentry_sdk") is not None
