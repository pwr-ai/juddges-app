"""Characterization tests for the hand-rolled `limits` budgets (LLM and MCP).

Written before folding ``app/llm_rate_limit.py`` and ``app/mcp_rate_limit.py``
onto the shared budget factory in ``app/rate_limiter.py`` (prune plan B6), and
deliberately black-box: they touch only the public functions those modules
export, never a module-level limiter or helper, so the same file passes
unchanged before and after the refactor. They pin what a caller can observe:

- the limits and their env overrides (read on every call, defaults unchanged),
- the keys (per client via ``get_client_ip``, per MCP key, per IP for rejected
  MCP keys, the IP gate inert unless ``TRUSTED_PROXY`` is truthy),
- bucket separation (LLM, MCP per-key and MCP rejected-key never share counts),
- the 429 body and the Retry-After values,
- the behaviour with Redis down: the same limits keep being enforced against a
  process-local counter, neither failing open nor closed.

Every test uses fresh identifiers, so the process-wide memory storage cannot
leak budget between tests.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import textwrap
import uuid
from pathlib import Path

import pytest
from fastapi import Depends, FastAPI, HTTPException
from fastapi.testclient import TestClient
from starlette.requests import Request

from app.llm_rate_limit import DEFAULT_LLM_RATE_LIMIT, enforce_llm_rate_limit
from app.mcp_rate_limit import (
    DEFAULT_MCP_IP_RATE_LIMIT,
    DEFAULT_MCP_RATE_LIMIT,
    McpRateLimitExceeded,
    enforce_mcp_rate_limit,
    mcp_auth_failure_retry_after,
    mcp_auth_failures_exhausted,
    record_mcp_auth_failure,
)

BACKEND_ROOT = Path(__file__).resolve().parents[2]

LLM_429_DETAIL = {
    "code": "LLM_RATE_LIMIT_EXCEEDED",
    "message": (
        "Too many AI requests. This limit protects the shared "
        "research budget — please try again later."
    ),
}


def _fresh() -> str:
    return uuid.uuid4().hex


def _request(client_host: str, headers: dict[str, str] | None = None) -> Request:
    """A real Starlette request, so ``get_client_ip`` runs unmocked."""
    raw_headers = [
        (k.lower().encode("latin-1"), v.encode("latin-1"))
        for k, v in (headers or {}).items()
    ]
    return Request(
        {
            "type": "http",
            "method": "POST",
            "path": "/chat/invoke",
            "headers": raw_headers,
            "client": (client_host, 12345),
            "query_string": b"",
        }
    )


@pytest.fixture(autouse=True)
def _clean_env(monkeypatch):
    for name in (
        "LLM_RATE_LIMIT",
        "MCP_RATE_LIMIT",
        "MCP_IP_RATE_LIMIT",
        "TRUSTED_PROXY",
    ):
        monkeypatch.delenv(name, raising=False)


# --------------------------------------------------------------------------- #
# LLM budget
# --------------------------------------------------------------------------- #


@pytest.mark.unit
class TestLlmBudget:
    def test_default_is_twenty_per_hour(self):
        assert DEFAULT_LLM_RATE_LIMIT == "20/hour"
        request = _request(_fresh())
        for _ in range(20):
            enforce_llm_rate_limit(request)
        with pytest.raises(HTTPException):
            enforce_llm_rate_limit(request)

    def test_429_detail_and_no_retry_after_header(self, monkeypatch):
        monkeypatch.setenv("LLM_RATE_LIMIT", "1/hour")
        request = _request(_fresh())
        enforce_llm_rate_limit(request)
        with pytest.raises(HTTPException) as exc:
            enforce_llm_rate_limit(request)
        assert exc.value.status_code == 429
        assert exc.value.detail == LLM_429_DETAIL
        assert exc.value.headers is None

    def test_env_override_is_read_per_call(self, monkeypatch):
        request = _request(_fresh())
        monkeypatch.setenv("LLM_RATE_LIMIT", "1/hour")
        enforce_llm_rate_limit(request)
        with pytest.raises(HTTPException):
            enforce_llm_rate_limit(request)
        monkeypatch.setenv("LLM_RATE_LIMIT", "3/hour")
        enforce_llm_rate_limit(request)

    def test_keyed_per_socket_address(self, monkeypatch):
        monkeypatch.setenv("LLM_RATE_LIMIT", "1/hour")
        enforce_llm_rate_limit(_request(_fresh()))
        enforce_llm_rate_limit(_request(_fresh()))

    def test_keyed_per_verified_bff_identity(self, monkeypatch):
        monkeypatch.setenv("LLM_RATE_LIMIT", "1/hour")
        monkeypatch.setenv("BACKEND_API_KEY", "characterization-key")
        host = _fresh()
        user_a = {
            "X-API-Key": "characterization-key",
            "X-RateLimit-Identity": _fresh() + _fresh(),
        }
        user_b = {
            "X-API-Key": "characterization-key",
            "X-RateLimit-Identity": _fresh() + _fresh(),
        }
        enforce_llm_rate_limit(_request(host, user_a))
        enforce_llm_rate_limit(_request(host, user_b))
        with pytest.raises(HTTPException):
            enforce_llm_rate_limit(_request(host, user_a))

    def test_forwarded_for_only_counts_behind_a_trusted_proxy(self, monkeypatch):
        monkeypatch.setenv("LLM_RATE_LIMIT", "1/hour")
        proxy = _fresh()
        client_a = {"X-Forwarded-For": "198.51.100.1, 10.0.0.1"}
        client_b = {"X-Forwarded-For": "198.51.100.2, 10.0.0.1"}

        # Untrusted: the header is ignored, both clients share the proxy's bucket.
        enforce_llm_rate_limit(_request(proxy, client_a))
        with pytest.raises(HTTPException):
            enforce_llm_rate_limit(_request(proxy, client_b))

    def test_trusted_proxy_keys_on_leftmost_forwarded_address(self, monkeypatch):
        monkeypatch.setenv("LLM_RATE_LIMIT", "1/hour")
        monkeypatch.setenv("TRUSTED_PROXY", "true")
        proxy = _fresh()
        # get_client_ip does not validate X-Forwarded-For, so opaque strings
        # stand in for addresses and keep this test's buckets its own.
        first, second = _fresh(), _fresh()
        enforce_llm_rate_limit(
            _request(proxy, {"X-Forwarded-For": f"{first}, 10.0.0.1"})
        )
        enforce_llm_rate_limit(
            _request(proxy, {"X-Forwarded-For": f"{second}, 10.0.0.1"})
        )
        with pytest.raises(HTTPException):
            enforce_llm_rate_limit(_request(_fresh(), {"X-Forwarded-For": first}))

    def test_429_as_rendered_by_fastapi(self, monkeypatch):
        monkeypatch.setenv("LLM_RATE_LIMIT", "1/hour")
        app = FastAPI()

        @app.post("/probe", dependencies=[Depends(enforce_llm_rate_limit)])
        def probe() -> dict:
            return {"ok": True}

        # TestClient's socket address is fixed ("testclient"); a fresh trusted
        # X-Forwarded-For keeps this test's bucket its own.
        monkeypatch.setenv("TRUSTED_PROXY", "true")
        headers = {"X-Forwarded-For": _fresh()}
        with TestClient(app) as client:
            assert client.post("/probe", headers=headers).status_code == 200
            response = client.post("/probe", headers=headers)
        assert response.status_code == 429
        assert response.json() == {"detail": LLM_429_DETAIL}
        assert "retry-after" not in response.headers


# --------------------------------------------------------------------------- #
# MCP per-key budget
# --------------------------------------------------------------------------- #


@pytest.mark.unit
class TestMcpKeyBudget:
    def test_default_is_120_per_hour(self):
        assert DEFAULT_MCP_RATE_LIMIT == "120/hour"
        key = _fresh()
        for _ in range(120):
            enforce_mcp_rate_limit(key)
        with pytest.raises(McpRateLimitExceeded) as exc:
            enforce_mcp_rate_limit(key)
        assert exc.value.retry_after == 3600
        assert str(exc.value) == (
            "MCP rate limit exceeded for this key (limit: 120/hour). "
            "Wait for the window to roll over and try again."
        )

    def test_env_override_sets_limit_message_and_retry_after(self, monkeypatch):
        monkeypatch.setenv("MCP_RATE_LIMIT", "2/minute")
        key = _fresh()
        enforce_mcp_rate_limit(key)
        enforce_mcp_rate_limit(key)
        with pytest.raises(McpRateLimitExceeded) as exc:
            enforce_mcp_rate_limit(key)
        assert exc.value.retry_after == 60
        assert "(limit: 2/minute)" in str(exc.value)
        assert isinstance(exc.value, RuntimeError)

    def test_keys_are_independent(self, monkeypatch):
        monkeypatch.setenv("MCP_RATE_LIMIT", "1/minute")
        enforce_mcp_rate_limit(_fresh())
        enforce_mcp_rate_limit(_fresh())

    def test_not_gated_on_trusted_proxy(self, monkeypatch):
        monkeypatch.setenv("MCP_RATE_LIMIT", "1/minute")
        key = _fresh()
        enforce_mcp_rate_limit(key)
        with pytest.raises(McpRateLimitExceeded):
            enforce_mcp_rate_limit(key)


# --------------------------------------------------------------------------- #
# MCP rejected-key budget per IP
# --------------------------------------------------------------------------- #


@pytest.mark.unit
class TestMcpAuthFailureBudget:
    def test_default_is_twenty_per_minute(self, monkeypatch):
        assert DEFAULT_MCP_IP_RATE_LIMIT == "20/minute"
        monkeypatch.setenv("TRUSTED_PROXY", "true")
        ip = _fresh()
        for _ in range(19):
            record_mcp_auth_failure(ip)
        assert mcp_auth_failures_exhausted(ip) is False
        record_mcp_auth_failure(ip)
        assert mcp_auth_failures_exhausted(ip) is True
        assert mcp_auth_failure_retry_after() == 60

    def test_retry_after_follows_env(self, monkeypatch):
        monkeypatch.setenv("MCP_IP_RATE_LIMIT", "3/hour")
        assert mcp_auth_failure_retry_after() == 3600

    @pytest.mark.parametrize("value", ["1", "true", "yes", "TRUE", " Yes "])
    def test_enforced_for_truthy_trusted_proxy(self, monkeypatch, value):
        monkeypatch.setenv("TRUSTED_PROXY", value)
        monkeypatch.setenv("MCP_IP_RATE_LIMIT", "1/minute")
        ip = _fresh()
        record_mcp_auth_failure(ip)
        assert mcp_auth_failures_exhausted(ip) is True

    @pytest.mark.parametrize("value", [None, "", "0", "false", "no", "on"])
    def test_inert_without_trusted_proxy(self, monkeypatch, value):
        if value is not None:
            monkeypatch.setenv("TRUSTED_PROXY", value)
        monkeypatch.setenv("MCP_IP_RATE_LIMIT", "1/minute")
        ip = _fresh()
        for _ in range(3):
            record_mcp_auth_failure(ip)
        assert mcp_auth_failures_exhausted(ip) is False
        # Nothing was charged while untrusted.
        monkeypatch.setenv("TRUSTED_PROXY", "true")
        assert mcp_auth_failures_exhausted(ip) is False

    def test_checking_does_not_consume(self, monkeypatch):
        monkeypatch.setenv("TRUSTED_PROXY", "true")
        monkeypatch.setenv("MCP_IP_RATE_LIMIT", "1/minute")
        ip = _fresh()
        for _ in range(5):
            assert mcp_auth_failures_exhausted(ip) is False
        record_mcp_auth_failure(ip)
        assert mcp_auth_failures_exhausted(ip) is True


# --------------------------------------------------------------------------- #
# Bucket separation
# --------------------------------------------------------------------------- #


@pytest.mark.unit
class TestBucketsNeverBleed:
    def test_same_identifier_across_all_three_budgets(self, monkeypatch):
        """One string used as an LLM client, an MCP key id and an MCP client IP
        must be charged in three separate buckets."""
        monkeypatch.setenv("TRUSTED_PROXY", "true")
        monkeypatch.setenv("LLM_RATE_LIMIT", "1/hour")
        monkeypatch.setenv("MCP_RATE_LIMIT", "1/hour")
        monkeypatch.setenv("MCP_IP_RATE_LIMIT", "1/hour")
        ident = _fresh()

        enforce_llm_rate_limit(_request("unused", {"X-Forwarded-For": ident}))
        enforce_mcp_rate_limit(ident)
        assert mcp_auth_failures_exhausted(ident) is False
        record_mcp_auth_failure(ident)

        with pytest.raises(HTTPException):
            enforce_llm_rate_limit(_request("unused", {"X-Forwarded-For": ident}))
        with pytest.raises(McpRateLimitExceeded):
            enforce_mcp_rate_limit(ident)
        assert mcp_auth_failures_exhausted(ident) is True

    def test_rejected_keys_do_not_spend_a_key_budget(self, monkeypatch):
        monkeypatch.setenv("TRUSTED_PROXY", "true")
        monkeypatch.setenv("MCP_IP_RATE_LIMIT", "1/hour")
        monkeypatch.setenv("MCP_RATE_LIMIT", "1/hour")
        ident = _fresh()
        record_mcp_auth_failure(ident)
        assert mcp_auth_failures_exhausted(ident) is True
        enforce_mcp_rate_limit(ident)  # still has its one call


# --------------------------------------------------------------------------- #
# Redis down
# --------------------------------------------------------------------------- #

_REDIS_DOWN_SCRIPT = textwrap.dedent(
    """
    import json
    from fastapi import HTTPException
    from starlette.requests import Request

    from app.llm_rate_limit import enforce_llm_rate_limit
    from app.mcp_rate_limit import (
        McpRateLimitExceeded,
        enforce_mcp_rate_limit,
        mcp_auth_failure_retry_after,
        mcp_auth_failures_exhausted,
        record_mcp_auth_failure,
    )

    def request(host):
        return Request({"type": "http", "method": "POST", "path": "/",
                        "headers": [], "client": (host, 1), "query_string": b""})

    out = {}

    llm = []
    for _ in range(3):
        try:
            enforce_llm_rate_limit(request("192.0.2.1"))
            llm.append("ok")
        except HTTPException as e:
            llm.append([e.status_code, e.detail["code"]])
    out["llm"] = llm
    enforce_llm_rate_limit(request("192.0.2.2"))  # another client: own bucket

    mcp = []
    for _ in range(3):
        try:
            enforce_mcp_rate_limit("key-a")
            mcp.append("ok")
        except McpRateLimitExceeded as e:
            mcp.append(["429", e.retry_after])
    out["mcp"] = mcp

    ip = []
    for _ in range(3):
        ip.append(mcp_auth_failures_exhausted("192.0.2.9"))
        record_mcp_auth_failure("192.0.2.9")
    out["ip"] = ip
    out["ip_retry_after"] = mcp_auth_failure_retry_after()

    # One identifier through all three budgets, all at the same limit, on the
    # one process-local fallback store: as on a shared Redis, only the bucket
    # names keep the counters apart.
    shared = "192.0.2.50"
    bleed = []
    for _ in range(2):
        enforce_llm_rate_limit(request(shared))
        bleed.append("llm")
        enforce_mcp_rate_limit(shared)
        bleed.append("mcp")
        bleed.append(mcp_auth_failures_exhausted(shared))
        record_mcp_auth_failure(shared)
    bleed.append(mcp_auth_failures_exhausted(shared))
    out["bleed"] = bleed

    print(json.dumps(out))
    """
)


@pytest.mark.unit
def test_redis_down_keeps_enforcing_the_same_limits():
    """With storage unreachable every budget degrades to a process-local
    counter that enforces the same limit: no exception escapes (not fail
    closed) and the limit still bites (not fail open)."""
    env = {
        **os.environ,
        # Nothing listens on port 1: every storage call raises ConnectionError.
        "RATE_LIMIT_STORAGE_URI": "redis://127.0.0.1:1",
        "LLM_RATE_LIMIT": "2/minute",
        "MCP_RATE_LIMIT": "2/minute",
        "MCP_IP_RATE_LIMIT": "2/minute",
        "TRUSTED_PROXY": "true",
    }
    result = subprocess.run(  # noqa: S603 - fixed argv, test-only
        [sys.executable, "-c", _REDIS_DOWN_SCRIPT],
        cwd=BACKEND_ROOT,
        env=env,
        capture_output=True,
        text=True,
        timeout=120,
        check=False,
    )
    assert result.returncode == 0, result.stderr[-4000:]
    out = json.loads(result.stdout.strip().splitlines()[-1])
    assert out["llm"] == ["ok", "ok", [429, "LLM_RATE_LIMIT_EXCEEDED"]]
    assert out["mcp"] == ["ok", "ok", ["429", 60]]
    assert out["ip"] == [False, False, True]
    assert out["ip_retry_after"] == 60
    assert out["bleed"] == ["llm", "mcp", False, "llm", "mcp", False, True]
