"""Sentry error tracking initialization for the backend.

Initializes Sentry SDK when SENTRY_DSN is set. No-op when unset, so
development and tests are not affected. The same ``init_sentry()`` is called by
both the FastAPI server (``app.server``) and the Celery worker/beat bootstrap
(``app.workers``), so task exceptions land in Sentry too — not just request-path
errors. The ``CeleryIntegration`` auto-captures failures in tasks when the SDK
is initialized inside a worker process.

Tags each event with:
- service=backend
- environment (from PYTHON_ENV, default "development")
- release (see ``_resolve_release``: SENTRY_RELEASE, else ``prod-v<APP_VERSION>``
  baked into the prod image, else GIT_SHA; empty values count as unset)

``sentry-sdk`` is a core dependency (not an optional extra), so the prod image
always contains it.

PII scrubbing (``before_send`` -> ``_scrub_event``) is **allowlist-based**, not
denylist: only a small set of safe request headers survive; everything else
(``Authorization``, ``Cookie``, query strings, request bodies, user
email/IP/username) is dropped, and email addresses are redacted from messages,
exception values and breadcrumb messages.
Stack-frame local variables are dropped wholesale (they can hold bearer keys).
This keeps ``send_default_pii`` effectively off even if upstream defaults change.
"""

from __future__ import annotations

import os
import re
from typing import TYPE_CHECKING, Any

from loguru import logger

if TYPE_CHECKING:
    from collections.abc import Mapping

# Request headers that are safe to keep on a Sentry event. Everything not in
# this allowlist (Authorization, Cookie, X-Api-Key, ...) is dropped.
_SAFE_HEADERS = frozenset(
    {
        "accept",
        "accept-encoding",
        "accept-language",
        "content-length",
        "content-type",
        "host",
        "referer",
        "user-agent",
    }
)

# Fields scrubbed from event["user"] — we keep only a stable id for grouping.
_USER_PII_FIELDS = ("email", "ip_address", "username")

_EMAIL_RE = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")
_REDACTED = "[Filtered]"


def _resolve_release(env: Mapping[str, str]) -> str | None:
    """Pick the Sentry release: SENTRY_RELEASE > prod-v<APP_VERSION> > GIT_SHA.

    Values are stripped and empty strings count as unset (``.env`` files ship
    empty ``SENTRY_RELEASE=`` lines).
    """

    def _get(key: str) -> str:
        return (env.get(key) or "").strip()

    explicit = _get("SENTRY_RELEASE")
    if explicit:
        return explicit
    version = _get("APP_VERSION")
    if version and version != "unknown":
        return version if version.startswith("prod-v") else f"prod-v{version}"
    return _get("GIT_SHA") or None


def init_sentry() -> None:
    """Initialize Sentry SDK. Skips silently when SENTRY_DSN is not set."""
    dsn = os.getenv("SENTRY_DSN", "").strip()
    if not dsn:
        logger.debug("SENTRY_DSN not set — Sentry error tracking disabled")
        return

    try:
        import sentry_sdk
        from sentry_sdk.integrations.celery import CeleryIntegration
        from sentry_sdk.integrations.fastapi import FastApiIntegration
        from sentry_sdk.integrations.logging import LoggingIntegration
        from sentry_sdk.integrations.starlette import StarletteIntegration

        environment = os.getenv("PYTHON_ENV", "development")
        # Prefer the deploy tag (prod-v<semver>) so issues group per release;
        # fall back to the commit SHA when running outside a tagged build.
        release = _resolve_release(os.environ)

        sentry_sdk.init(
            dsn=dsn,
            environment=environment,
            release=release,
            # Never let the SDK attach PII by default; _scrub_event is the
            # belt-and-suspenders allowlist on top of this.
            send_default_pii=False,
            # Frame locals are NOT covered by send_default_pii. A middleware
            # frame (e.g. McpAuthMiddleware) can hold a live, non-expiring
            # bearer credential in a local, so never attach them. _scrub_event
            # also strips frame vars in case this is ever flipped back.
            include_local_variables=False,
            # Keep trace sampling low to avoid budget blow-up
            traces_sample_rate=float(os.getenv("SENTRY_TRACES_SAMPLE_RATE", "0.1")),
            # Capture 100% of errors (only traces are sampled)
            sample_rate=1.0,
            integrations=[
                StarletteIntegration(transaction_style="endpoint"),
                FastApiIntegration(transaction_style="endpoint"),
                # Auto-captures exceptions raised in Celery tasks (worker + beat).
                CeleryIntegration(),
                LoggingIntegration(
                    level=None,  # disable log-record breadcrumbs
                    event_level=None,  # do NOT auto-send logs as Sentry events
                ),
            ],
            # Tag service + scrub PII on every event before it leaves the process.
            before_send=_scrub_event,
        )
        logger.info(
            f"Sentry initialized (env={environment}, "
            f"release={release or 'unset'}, traces={sentry_sdk.get_client().options.get('traces_sample_rate', 0.1)})"
        )
    except ImportError:
        logger.warning(
            "sentry-sdk not installed — Sentry error tracking disabled. "
            "Install with: pip install 'sentry-sdk[fastapi]'"
        )
    except Exception as e:
        # Never crash the app because of Sentry init failure
        logger.warning(f"Sentry initialization failed (non-fatal): {e}")


def _scrub_event(event: dict, hint: dict) -> dict:
    """Tag the event and strip PII using an allowlist (Sentry ``before_send``).

    - tags ``service=backend``
    - keeps only allowlisted request headers (drops Authorization, Cookie, etc.)
    - filters cookies and query strings wholesale
    - filters user email / ip / username, keeping any stable id for grouping
    - redacts email addresses from the message and exception values
    - drops ``vars`` (local variables) from every stack frame, in exception
      and thread stacktraces, since a frame can hold a live bearer credential

    Pure function over the event dict so it is unit-testable without the SDK.
    """
    event.setdefault("tags", {})["service"] = "backend"

    request = event.get("request")
    if isinstance(request, dict):
        headers = request.get("headers")
        if isinstance(headers, dict):
            request["headers"] = {
                k: v for k, v in headers.items() if k.lower() in _SAFE_HEADERS
            }
        if request.get("cookies"):
            request["cookies"] = _REDACTED
        if request.get("query_string"):
            request["query_string"] = _REDACTED
        if request.get("data"):
            request["data"] = _REDACTED

    user = event.get("user")
    if isinstance(user, dict):
        for field in _USER_PII_FIELDS:
            if field in user:
                user[field] = _REDACTED

    if isinstance(event.get("message"), str):
        event["message"] = _EMAIL_RE.sub(_REDACTED, event["message"])

    _redact_emails_in_exceptions(event)
    _redact_emails_in_breadcrumbs(event)
    _strip_frame_vars(event)
    return event


def _strip_frame_vars(event: dict[str, Any]) -> None:
    """Remove ``vars`` from every stack frame in the event (in place).

    Defensive: event shapes vary by SDK version and integration, so anything
    unexpected is skipped rather than raised (an error in ``before_send`` would
    lose the event).
    """
    containers: list[Any] = []
    for key in ("exception", "threads"):
        section = event.get(key)
        if isinstance(section, dict):
            values = section.get("values")
            if isinstance(values, list):
                containers.extend(values)
        elif isinstance(section, list):
            containers.extend(section)
    for entry in containers:
        stacktrace = entry.get("stacktrace") if isinstance(entry, dict) else None
        frames = stacktrace.get("frames") if isinstance(stacktrace, dict) else None
        if not isinstance(frames, list):
            continue
        for frame in frames:
            if isinstance(frame, dict):
                frame.pop("vars", None)


def _redact_emails_in_exceptions(event: dict[str, Any]) -> None:
    """Redact email addresses embedded in exception messages (in place)."""
    exception = event.get("exception")
    if not isinstance(exception, dict):
        return
    for entry in exception.get("values") or []:
        value = entry.get("value") if isinstance(entry, dict) else None
        if isinstance(value, str):
            entry["value"] = _EMAIL_RE.sub(_REDACTED, value)


def _redact_emails_in_breadcrumbs(event: dict[str, Any]) -> None:
    """Redact email addresses from breadcrumb messages (in place)."""
    crumbs = event.get("breadcrumbs")
    values = crumbs.get("values") if isinstance(crumbs, dict) else crumbs
    if not isinstance(values, list):
        return
    for crumb in values:
        message = crumb.get("message") if isinstance(crumb, dict) else None
        if isinstance(message, str):
            crumb["message"] = _EMAIL_RE.sub(_REDACTED, message)


def capture_exception(exc: Exception, **extra: object) -> None:
    """Capture an exception to Sentry with optional extra context.

    No-op when Sentry is not initialized or sentry-sdk is not installed.
    """
    try:
        import sentry_sdk

        with sentry_sdk.new_scope() as scope:
            for key, value in extra.items():
                scope.set_extra(key, value)
            sentry_sdk.capture_exception(exc)
    except ImportError:
        pass
    except Exception:
        pass  # never break the app because of telemetry
