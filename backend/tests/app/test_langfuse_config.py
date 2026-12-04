"""Langfuse enable switch and placeholder-key handling (#923).

ENABLE_LANGFUSE=false must fully disable tracing; placeholder or missing keys
must skip setup with one warning per reason instead of a 401 loop.
"""

import importlib
from unittest import mock

import pytest
from loguru import logger

PLACEHOLDER_PK = "pk-your-public-key"
PLACEHOLDER_SK = "sk-your-secret-key"


@pytest.fixture(autouse=True)
def clean_langfuse_state(monkeypatch):
    monkeypatch.delenv("ENABLE_LANGFUSE", raising=False)
    monkeypatch.delenv("LANGFUSE_PUBLIC_KEY", raising=False)
    monkeypatch.delenv("LANGFUSE_SECRET_KEY", raising=False)
    monkeypatch.delenv("LANGFUSE_HOST", raising=False)
    monkeypatch.delenv("LANGFUSE_BASE_URL", raising=False)
    try:
        from juddges_search import langfuse_config

        langfuse_config._logged.clear()
    except ImportError:
        pass  # module does not exist yet (RED)
    yield
    monkeypatch.delenv("ENABLE_LANGFUSE", raising=False)
    monkeypatch.delenv("LANGFUSE_PUBLIC_KEY", raising=False)
    monkeypatch.delenv("LANGFUSE_SECRET_KEY", raising=False)
    from juddges_search.chains import callbacks

    importlib.reload(callbacks)
    from app import search_telemetry

    search_telemetry._langfuse_checked = False
    search_telemetry._langfuse_client = None
    try:
        from juddges_search import langfuse_config

        langfuse_config._logged.clear()
    except ImportError:
        pass


@pytest.fixture
def logs():
    messages: list[str] = []
    sink_id = logger.add(lambda m: messages.append(str(m)), level="INFO")
    yield messages
    logger.remove(sink_id)


def _keys(monkeypatch, pk="pk-lf-x", sk="sk-lf-x"):
    monkeypatch.setenv("LANGFUSE_PUBLIC_KEY", pk)
    monkeypatch.setenv("LANGFUSE_SECRET_KEY", sk)


def _enabled():
    from juddges_search.langfuse_config import langfuse_enabled

    return langfuse_enabled()


# --- predicate ---------------------------------------------------------------


@pytest.mark.unit
def test_enabled_with_real_keys_and_flag_unset(monkeypatch):
    # AC-3
    _keys(monkeypatch)
    assert _enabled() is True


@pytest.mark.unit
def test_enabled_with_lf_prefixed_real_looking_keys(monkeypatch):
    # AC-3
    _keys(monkeypatch, "pk-lf-abc", "sk-lf-abc")
    assert _enabled() is True


@pytest.mark.unit
@pytest.mark.parametrize("value", ["false", "0", "no", "off", "FALSE", " false "])
def test_disabled_when_flag_false(monkeypatch, value):
    # AC-1
    _keys(monkeypatch)
    monkeypatch.setenv("ENABLE_LANGFUSE", value)
    assert _enabled() is False


@pytest.mark.unit
def test_flag_true_with_real_keys_enabled(monkeypatch):
    # AC-3
    _keys(monkeypatch)
    monkeypatch.setenv("ENABLE_LANGFUSE", "true")
    assert _enabled() is True


@pytest.mark.unit
def test_flag_true_without_keys_is_disabled():
    # AC-2
    import os

    os.environ["ENABLE_LANGFUSE"] = "true"
    try:
        assert _enabled() is False
    finally:
        os.environ.pop("ENABLE_LANGFUSE", None)


@pytest.mark.unit
@pytest.mark.parametrize(
    "pk,sk",
    [("", ""), ("pk-lf-x", ""), ("", "sk-lf-x"), ("   ", "   "), ("pk-lf-x", "  ")],
)
def test_missing_empty_or_whitespace_keys_disabled(monkeypatch, pk, sk):
    # AC-2
    _keys(monkeypatch, pk, sk)
    assert _enabled() is False


@pytest.mark.unit
@pytest.mark.parametrize(
    "pk,sk",
    [
        (PLACEHOLDER_PK, "sk-lf-x"),
        ("pk-lf-x", PLACEHOLDER_SK),
        (PLACEHOLDER_PK, PLACEHOLDER_SK),
        ("  PK-Your-Public-Key  ", "sk-lf-x"),
    ],
)
def test_placeholder_keys_disabled(monkeypatch, pk, sk):
    # AC-2
    _keys(monkeypatch, pk, sk)
    assert _enabled() is False


@pytest.mark.unit
def test_placeholder_warns_once(monkeypatch, logs):
    # AC-2
    _keys(monkeypatch, PLACEHOLDER_PK, PLACEHOLDER_SK)
    for _ in range(3):
        assert _enabled() is False
    placeholder_msgs = [m for m in logs if "placeholder" in m.lower()]
    assert len(placeholder_msgs) == 1, logs


@pytest.mark.unit
def test_missing_keys_warns_once(logs):
    # AC-2
    for _ in range(3):
        assert _enabled() is False
    assert len(logs) == 1, logs


@pytest.mark.unit
def test_flag_false_log_names_flag_once(monkeypatch, logs):
    # AC-1
    _keys(monkeypatch)
    monkeypatch.setenv("ENABLE_LANGFUSE", "false")
    for _ in range(3):
        assert _enabled() is False
    flag_msgs = [m for m in logs if "ENABLE_LANGFUSE" in m]
    assert len(flag_msgs) == 1, logs


# --- callbacks ---------------------------------------------------------------


@pytest.mark.unit
def test_callbacks_skipped_for_placeholder_keys(monkeypatch):
    # AC-2, AC-4
    from juddges_search.chains import callbacks

    _keys(monkeypatch, PLACEHOLDER_PK, PLACEHOLDER_SK)
    importlib.reload(callbacks)
    assert callbacks.langfuse_handler is None
    assert callbacks.callbacks == []


@pytest.mark.unit
def test_callbacks_skipped_when_flag_false(monkeypatch):
    # AC-1, AC-4
    from juddges_search.chains import callbacks

    _keys(monkeypatch)
    monkeypatch.setenv("ENABLE_LANGFUSE", "false")
    importlib.reload(callbacks)
    assert callbacks.langfuse_handler is None
    assert callbacks.callbacks == []


@pytest.mark.unit
def test_callbacks_built_with_real_keys_flag_unset(monkeypatch):
    # AC-3, AC-4
    from juddges_search.chains import callbacks

    _keys(monkeypatch, "pk-lf-dummy", "sk-lf-dummy")
    monkeypatch.setenv("LANGFUSE_HOST", "http://127.0.0.1:9")
    importlib.reload(callbacks)
    assert callbacks.langfuse_handler is not None
    assert callbacks.callbacks == [callbacks.langfuse_handler]


@pytest.mark.unit
def test_host_prefers_base_url_over_host(monkeypatch):
    from juddges_search.langfuse_config import langfuse_host

    assert langfuse_host() is None
    monkeypatch.setenv("LANGFUSE_HOST", "http://host.local")
    assert langfuse_host() == "http://host.local"
    monkeypatch.setenv("LANGFUSE_BASE_URL", "http://base.local")
    assert langfuse_host() == "http://base.local"


@pytest.mark.unit
def test_workers_loads_dotenv_before_juddges_search_imports():
    # Celery started directly imports app.workers first; chains/callbacks.py
    # reads ENABLE_LANGFUSE at import time, so .env must be loaded before.
    from pathlib import Path

    src = (Path(__file__).parents[2] / "app" / "workers.py").read_text()
    load_at = src.index("\nload_dotenv()")
    assert load_at < src.index("from juddges_search")


# --- search telemetry --------------------------------------------------------


def _reload_telemetry_with_spy(monkeypatch):
    import langfuse

    spy = mock.Mock()
    monkeypatch.setattr(langfuse, "get_client", spy)
    from app import search_telemetry

    importlib.reload(search_telemetry)
    search_telemetry._langfuse_checked = False
    search_telemetry._langfuse_client = None
    return search_telemetry, spy


@pytest.mark.unit
def test_search_telemetry_skips_client_for_placeholders(monkeypatch):
    # AC-2, AC-4
    _keys(monkeypatch, PLACEHOLDER_PK, PLACEHOLDER_SK)
    telemetry, spy = _reload_telemetry_with_spy(monkeypatch)
    assert telemetry._get_client() is None
    spy.assert_not_called()


@pytest.mark.unit
def test_search_telemetry_skips_client_when_flag_false(monkeypatch):
    # AC-1, AC-4
    _keys(monkeypatch)
    monkeypatch.setenv("ENABLE_LANGFUSE", "false")
    telemetry, spy = _reload_telemetry_with_spy(monkeypatch)
    assert telemetry._get_client() is None
    spy.assert_not_called()


@pytest.mark.unit
def test_search_telemetry_builds_client_with_real_keys(monkeypatch):
    # AC-3, AC-4
    _keys(monkeypatch)
    telemetry, spy = _reload_telemetry_with_spy(monkeypatch)
    assert telemetry._get_client() is spy.return_value
    spy.assert_called_once()
