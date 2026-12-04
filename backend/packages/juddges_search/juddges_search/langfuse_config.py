"""Single decision point for "is Langfuse tracing on?" (#923).

Tracing is on iff ``ENABLE_LANGFUSE`` is not an explicit false value AND both
``LANGFUSE_PUBLIC_KEY`` and ``LANGFUSE_SECRET_KEY`` are set to real values.
Placeholder keys copied from ``.env.example`` count as unset, so a fresh
deployment does not hammer Langfuse with requests that can only return 401.
Each skip reason is logged once per process.
"""

import os

from loguru import logger

_PLACEHOLDER_PREFIXES = ("pk-your", "sk-your")
_FALSE = {"false", "0", "no", "off"}

_logged: set[str] = set()


def _skip(reason: str, message: str, level: str = "WARNING") -> bool:
    """Log ``message`` once per ``reason`` and return False."""
    if reason not in _logged:
        _logged.add(reason)
        logger.log(level, message)
    return False


def langfuse_host() -> str | None:
    """Langfuse host with the SDK's precedence: LANGFUSE_BASE_URL, then LANGFUSE_HOST."""
    return os.getenv("LANGFUSE_BASE_URL", "").strip() or os.getenv("LANGFUSE_HOST", "").strip() or None


def langfuse_flag_disabled() -> bool:
    """True when ENABLE_LANGFUSE is explicitly set to a false value."""
    return os.getenv("ENABLE_LANGFUSE", "").strip().lower() in _FALSE


def langfuse_enabled() -> bool:
    """Return True when Langfuse tracing should be set up."""
    if langfuse_flag_disabled():
        return _skip(
            "flag",
            "Langfuse tracing disabled by ENABLE_LANGFUSE=false.",
            "INFO",
        )

    public_key = os.getenv("LANGFUSE_PUBLIC_KEY", "").strip()
    secret_key = os.getenv("LANGFUSE_SECRET_KEY", "").strip()
    if not public_key or not secret_key:
        return _skip(
            "missing",
            "Langfuse credentials not found. Skipping Langfuse setup.",
        )

    if public_key.lower().startswith(_PLACEHOLDER_PREFIXES[0]) or (
        secret_key.lower().startswith(_PLACEHOLDER_PREFIXES[1])
    ):
        return _skip(
            "placeholder",
            "Langfuse keys are placeholder values from .env.example. "
            "Skipping Langfuse setup; set real keys to enable tracing.",
        )
    return True
