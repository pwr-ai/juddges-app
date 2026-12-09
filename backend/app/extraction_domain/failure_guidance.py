"""Classify extraction failures and phrase retry guidance for users (#539)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

try:  # guarded so the module stays importable in tooling without the workers deps
    from billiard.exceptions import (
        TimeLimitExceeded as _BilliardTimeLimit,
    )
    from billiard.exceptions import (
        WorkerLostError as _WorkerLost,
    )
    from celery.exceptions import SoftTimeLimitExceeded as _SoftLimit
except Exception:  # pragma: no cover
    _BilliardTimeLimit = _WorkerLost = _SoftLimit = None  # type: ignore[assignment,misc]

try:
    import openai as _openai
except Exception:  # pragma: no cover
    _openai = None  # type: ignore[assignment]

try:
    from kombu.exceptions import OperationalError as _KombuOperationalError
except Exception:  # pragma: no cover
    _KombuOperationalError = None  # type: ignore[assignment,misc]

_TIMEOUT_MSG = (
    "The extraction took longer than the time limit. Retry with fewer documents."
)
_CONNECTION_MSG = (
    "The extraction worker lost its connection. Documents already completed "
    "were saved; retry the job to process the rest."
)
_PROVIDER_MSG = "The AI provider was unavailable after several retries. Retry later."
_QUOTA_MSG = (
    "The AI provider quota is exhausted; retrying will not help until the "
    "quota is restored."
)
_GENERIC_MSG = "The extraction failed unexpectedly."

_TIMEOUT_NAMES = ("SoftTimeLimitExceeded", "TimeLimitExceeded")
_CONNECTION_NAMES = (
    "WorkerLostError",
    "ConnectionError",
    "OperationalError",
    "TimeoutError",
)
_PROVIDER_NAMES = (
    "RateLimitError",
    "APIConnectionError",
    "APITimeoutError",
    "InternalServerError",
)


@dataclass(frozen=True)
class FailureClassification:
    message: str
    retryable: bool
    guidance: str


def _types(*candidates: Any) -> tuple[type, ...]:
    return tuple(c for c in candidates if c is not None)


def _is_quota(exc: BaseException) -> bool:
    code = getattr(exc, "code", None)
    body = getattr(exc, "body", None)
    if isinstance(body, dict):
        inner = body.get("error")
        code = code or (inner.get("code") if isinstance(inner, dict) else None)
        code = code or body.get("code")
    return code == "insufficient_quota"


def _from_exception(exc: BaseException) -> FailureClassification:
    if isinstance(exc, _types(_SoftLimit, _BilliardTimeLimit)):
        return FailureClassification("time_limit", True, _TIMEOUT_MSG)
    if (
        _openai is not None
        and isinstance(exc, _openai.RateLimitError)
        and _is_quota(exc)
    ):
        return FailureClassification("quota_exceeded", False, _QUOTA_MSG)
    if _openai is not None and isinstance(
        exc,
        _openai.RateLimitError
        | _openai.APIConnectionError
        | _openai.APITimeoutError
        | _openai.InternalServerError,
    ):
        return FailureClassification("provider_unavailable", True, _PROVIDER_MSG)
    if isinstance(
        exc,
        (
            ConnectionError,
            OSError,
            TimeoutError,
            *_types(_WorkerLost, _KombuOperationalError),
        ),
    ):
        return FailureClassification("connection_lost", True, _CONNECTION_MSG)
    return FailureClassification("unexpected_error", False, _GENERIC_MSG)


def _from_text(text: str) -> FailureClassification:
    if any(name in text for name in _TIMEOUT_NAMES):
        return FailureClassification("time_limit", True, _TIMEOUT_MSG)
    if "insufficient_quota" in text:
        return FailureClassification("quota_exceeded", False, _QUOTA_MSG)
    if any(name in text for name in _PROVIDER_NAMES):
        return FailureClassification("provider_unavailable", True, _PROVIDER_MSG)
    if any(name in text for name in _CONNECTION_NAMES):
        return FailureClassification("connection_lost", True, _CONNECTION_MSG)
    return FailureClassification("unexpected_error", False, _GENERIC_MSG)


def classify_extraction_failure(exc_or_info: Any) -> FailureClassification:
    """Classify an exception, or the str/dict/None info Celery backends store."""
    if isinstance(exc_or_info, BaseException):
        return _from_exception(exc_or_info)
    if isinstance(exc_or_info, dict):
        text = f"{exc_or_info.get('exc_type', '')} {exc_or_info.get('exc_message', '')}"
        return _from_text(text)
    if isinstance(exc_or_info, str):
        return _from_text(exc_or_info)
    return FailureClassification("unexpected_error", False, _GENERIC_MSG)


def format_failure_message(classification: FailureClassification) -> str:
    return classification.guidance
