"""OpenAI rate-limit / quota errors become typed, friendly responses (#539).

AC-2. ``app.llm_errors`` does not exist yet (module to be created), so it is
imported inside the tests; the ModuleNotFoundError is the expected RED.
"""

from __future__ import annotations

import importlib

import httpx
import openai
import pytest

pytestmark = pytest.mark.unit


def _llm():
    return importlib.import_module("app.llm_errors")


def _rate_limit(body, headers: dict[str, str] | None = None) -> openai.RateLimitError:
    request = httpx.Request("POST", "https://api.openai.com/v1/chat/completions")
    response = httpx.Response(429, request=request, headers=headers or {}, json=body)
    return openai.RateLimitError("rate limited", response=response, body=body)


def _code(exc) -> str:
    return str(getattr(exc.code, "value", exc.code))


def test_ac2_rate_limit_maps_to_429_with_retry_after():
    exc = _rate_limit({"code": "rate_limit_exceeded"}, {"retry-after": "20"})
    classified = _llm().classify_llm_error(exc)
    assert classified is not None
    assert classified.status_code == 429
    assert _code(classified) == "LLM_RATE_LIMITED"
    assert classified.details["retry_after_seconds"] == 20


@pytest.mark.parametrize(
    "body",
    [{"code": "insufficient_quota"}, {"error": {"code": "insufficient_quota"}}],
)
def test_ac2_insufficient_quota_maps_to_503(body):
    classified = _llm().classify_llm_error(_rate_limit(body))
    assert classified is not None
    assert classified.status_code == 503
    assert _code(classified) == "LLM_QUOTA_EXCEEDED"


def test_ac2_wrapped_error_is_classified():
    rle = _rate_limit({"code": "rate_limit_exceeded"})
    try:
        try:
            raise rle
        except openai.RateLimitError as inner:
            raise RuntimeError("chain failed") from inner
    except RuntimeError as wrapped:
        classified = _llm().classify_llm_error(wrapped)
    assert classified is not None
    assert _code(classified) == "LLM_RATE_LIMITED"


def test_ac2_unrelated_error_is_not_classified():
    assert _llm().classify_llm_error(ValueError("nope")) is None


@pytest.mark.anyio
async def test_ac2_registered_handler_returns_typed_429_with_retry_after_header():
    from fastapi import FastAPI

    app = FastAPI()
    _llm().register_llm_error_handlers(app)

    @app.get("/boom")
    async def boom():
        raise _rate_limit({"code": "rate_limit_exceeded"}, {"retry-after": "20"})

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://t"
    ) as ac:
        resp = await ac.get("/boom")

    assert resp.status_code == 429
    assert resp.json()["detail"]["code"] == "LLM_RATE_LIMITED"
    assert resp.headers["retry-after"] == "20"


def test_ac2_server_registers_the_openai_rate_limit_handler():
    from app.server import app

    assert openai.RateLimitError in app.exception_handlers
