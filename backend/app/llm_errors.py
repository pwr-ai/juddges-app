"""Map OpenAI rate-limit / quota errors to typed, user-friendly responses (#539)."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

import openai
from fastapi.responses import JSONResponse

from app.errors import AppException, ErrorCode

if TYPE_CHECKING:
    from fastapi import FastAPI, Request

_MAX_DEPTH = 8


def _error_code(exc: openai.RateLimitError) -> str | None:
    code = getattr(exc, "code", None)
    if isinstance(code, str):
        return code
    body = getattr(exc, "body", None)
    if isinstance(body, dict):
        inner = body.get("error")
        if isinstance(inner, dict) and isinstance(inner.get("code"), str):
            return inner["code"]
        if isinstance(body.get("code"), str):
            return body["code"]
    return None


def _retry_after(exc: openai.RateLimitError) -> int | None:
    response = getattr(exc, "response", None)
    raw = response.headers.get("retry-after") if response is not None else None
    try:
        return int(float(raw)) if raw is not None else None
    except (TypeError, ValueError):
        return None


def _classify_rate_limit(exc: openai.RateLimitError) -> AppException:
    if _error_code(exc) == "insufficient_quota":
        return AppException(
            message=(
                "The AI service is temporarily unavailable (usage limit "
                "reached). Please try again later."
            ),
            code=ErrorCode.LLM_QUOTA_EXCEEDED,
            status_code=503,
        )
    retry_after = _retry_after(exc)
    return AppException(
        message="The AI service is busy right now. Please wait a minute and try again.",
        code=ErrorCode.LLM_RATE_LIMITED,
        status_code=429,
        details={"retry_after_seconds": retry_after}
        if retry_after is not None
        else None,
    )


def classify_llm_error(exc: BaseException) -> AppException | None:
    """Classify ``exc`` (walking its cause/context chain) or return ``None``."""
    seen: set[int] = set()
    current: BaseException | None = exc
    for _ in range(_MAX_DEPTH):
        if current is None or id(current) in seen:
            return None
        seen.add(id(current))
        if isinstance(current, openai.RateLimitError):
            return _classify_rate_limit(current)
        current = current.__cause__ or current.__context__
    return None


def register_llm_error_handlers(app: FastAPI) -> None:
    """Turn uncaught ``openai.RateLimitError`` into a typed JSON response."""

    async def _handler(_request: Request, exc: Exception) -> JSONResponse:
        classified = classify_llm_error(exc)
        assert classified is not None  # handler is bound to RateLimitError
        headers: dict[str, Any] = {}
        retry_after = (classified.details or {}).get("retry_after_seconds")
        if retry_after is not None:
            headers["Retry-After"] = str(retry_after)
        return JSONResponse(
            {"detail": classified.detail},
            status_code=classified.status_code,
            headers=headers,
        )

    app.add_exception_handler(openai.RateLimitError, _handler)
