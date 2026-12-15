"""The HTTP entrypoint mounted at /mcp.

Authentication happens here, once, before any tool runs: the Authorization
header is resolved to a principal and bound to the call's context. Tools
never see a credential, so a model cannot pass one.
"""

import asyncio
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from loguru import logger
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from app.core.auth_mcp import (
    MCP_KEY_PREFIX,
    THROTTLE_SECONDS,
    resolve_mcp_principal,
    should_record_use,
    touch_key,
)
from app.core.auth_mcp_oauth import (
    McpOAuthSettings,
    looks_like_jwt,
    oauth_settings,
    rate_limit_subject,
    resolve_oauth_principal,
    www_authenticate,
)
from app.mcp_rate_limit import (
    McpRateLimitExceeded,
    enforce_mcp_rate_limit,
    mcp_auth_failure_retry_after,
    mcp_auth_failures_exhausted,
    record_mcp_auth_failure,
)
from app.rate_limiter import get_client_ip
from juddges_mcp.principal import reset_principal, set_principal
from juddges_mcp.server import build_server

# Strong references: asyncio keeps only a weak reference to a task, so one
# created and dropped can be garbage-collected before it runs.
_key_use_tasks: set[asyncio.Task] = set()

# key id -> monotonic time a touch was last scheduled. Resolution may be served
# from a cache, whose principal carries a stale last_used_at for up to the
# cache TTL; without this, every request in that window would schedule a write.
_TOUCH_MAX_KEYS = 1024
_touch_scheduled: dict[str, float] = {}


def _key_use_finished(task: asyncio.Task) -> None:
    _key_use_tasks.discard(task)
    # Reading the outcome marks a failure as handled; otherwise asyncio logs
    # "exception was never retrieved" at garbage-collection time instead.
    if not task.cancelled() and task.exception() is not None:
        logger.warning(f"Recording MCP key use failed: {task.exception()!r}")


def _touch_due(key_id: str) -> bool:
    """True, and remembered, unless a touch for this key was scheduled lately."""
    now = time.monotonic()
    previous = _touch_scheduled.get(key_id)
    if previous is not None and now - previous < THROTTLE_SECONDS:
        return False
    if len(_touch_scheduled) >= _TOUCH_MAX_KEYS:
        _touch_scheduled.clear()
    _touch_scheduled[key_id] = now
    return True


def _record_key_use(key_id: str, last_used_at: str | None = None) -> None:
    # touch_key is a sync Supabase call, so it goes to a thread rather than
    # stalling the event loop. It is deliberately not awaited, unlike the
    # compliance write in the tools: a dropped audit entry is a compliance
    # failure, whereas a dropped last_used_at is a cosmetic timestamp, and
    # the middleware only schedules this for a key that is due a touch.
    task = asyncio.create_task(asyncio.to_thread(touch_key, key_id, last_used_at))
    _key_use_tasks.add(task)
    task.add_done_callback(_key_use_finished)


def _unauthorized(
    settings: McpOAuthSettings | None = None, error: str | None = None
) -> JSONResponse:
    # Built per request, not shared: the app's GZip middleware edits a
    # response's header list in place, so a module-level instance would
    # carry Content-Encoding: gzip into every later response.
    # SPIKE: with OAuth on (settings not None) the challenge carries the
    # RFC 9728 resource_metadata pointer that starts a connector's sign-in.
    # With it off, the header stays the plain "Bearer" it always was.
    return JSONResponse(
        {"error": "Invalid or missing MCP key"},
        status_code=401,
        headers={"WWW-Authenticate": www_authenticate(settings, error)},
    )


def _too_many_requests(message: str, retry_after: int) -> JSONResponse:
    # Per request for the same reason as _unauthorized: never share a response.
    return JSONResponse(
        {"error": message},
        status_code=429,
        headers={"Retry-After": str(max(1, retry_after))},
    )


def _unavailable() -> JSONResponse:
    return JSONResponse({"error": "MCP server is not running"}, status_code=503)


def _credential(scope: Scope) -> str | None:
    """Return the Bearer credential from an ASGI scope, or None."""
    for name, value in scope.get("headers") or []:
        if name.lower() != b"authorization":
            continue
        scheme, _, credential = value.decode("latin-1").partition(" ")
        if scheme.lower() != "bearer":
            return None
        credential = credential.strip()
        return credential or None
    return None


class McpAuthMiddleware:
    """Resolve the MCP key and bind the principal for the wrapped app."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        credential = _credential(scope)
        # SPIKE: None unless MCP_OAUTH_ENABLED and its settings are complete.
        settings = oauth_settings()
        # Principal resolution order. The two credential kinds are disjoint by
        # shape, so a credential is tried against exactly one resolver and a
        # failure never falls through to the other:
        #   1. `jdg_mcp_...`            -> static MCP key (unchanged)
        #   2. a JWT, OAuth enabled     -> OAuth access token (spike)
        #   3. anything else            -> 401 without any lookup
        is_key = bool(credential) and credential.startswith(MCP_KEY_PREFIX)
        is_oauth = (
            not is_key
            and settings is not None
            and bool(credential)
            and looks_like_jwt(credential)
        )
        # Not charged to the failure bucket: this path costs nothing to serve,
        # so counting it would only let an attacker lock their own IP out.
        if not is_key and not is_oauth:
            await _unauthorized(settings)(scope, receive, send)
            return

        client_ip = get_client_ip(Request(scope))

        # Before resolution, so an IP that has spent its rejected-key budget
        # costs no database round trip.
        if mcp_auth_failures_exhausted(client_ip):
            logger.warning("MCP auth-failure budget exhausted for a client IP")
            await _too_many_requests(
                "Too many rejected MCP keys from this address. Try again later.",
                mcp_auth_failure_retry_after(),
            )(scope, receive, send)
            return

        if is_oauth:
            # A JWKS fetch on a cold cache or unknown kid is a network call:
            # off the loop, like the key lookup. A rejected token is charged to
            # the same per-IP budget, because an unknown kid can force a fetch.
            principal = await asyncio.to_thread(
                resolve_oauth_principal, credential, settings
            )
            if principal is None:
                record_mcp_auth_failure(client_ip)
                await _unauthorized(settings, "invalid_token")(scope, receive, send)
                return
            try:
                enforce_mcp_rate_limit(rate_limit_subject(principal))
            except McpRateLimitExceeded as e:
                await _too_many_requests(str(e), e.retry_after)(scope, receive, send)
                return
            await self._serve_as(principal, scope, receive, send)
            return

        # Sync Supabase call: off the loop so it cannot stall other requests.
        principal = await asyncio.to_thread(resolve_mcp_principal, credential)
        if principal is None:
            record_mcp_auth_failure(client_ip)
            logger.warning("Rejected an unresolvable MCP key")
            await _unauthorized(settings)(scope, receive, send)
            return

        # Guarded: a principal without a key id must never turn a working
        # request into a 500. Such a principal has no per-key budget to charge
        # and is served uncharged rather than rejected: failing closed would
        # turn a missing cosmetic attribute into an outage, and resolution
        # always sets a key id for a real key.
        key_id = getattr(principal, "mcp_key_id", None)
        if key_id:
            # Before _record_key_use: a throttled caller must not also incur
            # the last_used_at write; shedding load is the point.
            try:
                enforce_mcp_rate_limit(key_id)
            except McpRateLimitExceeded as e:
                await _too_many_requests(str(e), e.retry_after)(scope, receive, send)
                return
            # Resolution already read last_used_at; a recently used key needs
            # no write and no extra query.
            last_used = getattr(principal, "mcp_last_used_at", None)
            if not isinstance(last_used, str):
                last_used = None
            if should_record_use(last_used) and _touch_due(key_id):
                _record_key_use(key_id, last_used)

        await self._serve_as(principal, scope, receive, send)

    async def _serve_as(
        self, principal, scope: Scope, receive: Receive, send: Send
    ) -> None:
        # try/finally so a failing tool cannot leave this caller's principal
        # bound for whoever the context serves next.
        token = set_principal(principal)
        try:
            await self.app(scope, receive, send)
        finally:
            reset_principal(token)


class McpMount:
    """The ASGI app mounted at /mcp, plus the lifespan that makes it serve.

    FastAPI does not run a mounted sub-app's lifespan, and the streamable-HTTP
    transport fails every request ("Task group is not initialized") until its
    session manager is running. The parent app therefore enters `lifespan()`.

    A session manager can run only once per instance, so each lifespan builds
    a fresh server. Holding one process-wide FastMCP would let the first
    startup consume it: any later startup of the same app object (a second
    TestClient, a worker reload) would then raise at startup.
    """

    def __init__(self) -> None:
        self._inner: ASGIApp | None = None
        self._authenticated = McpAuthMiddleware(self._dispatch)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        await self._authenticated(scope, receive, send)

    async def _dispatch(self, scope: Scope, receive: Receive, send: Send) -> None:
        # Behind the auth middleware on purpose: a caller without a valid key
        # learns nothing about whether the server is up.
        inner = self._inner
        if inner is None:
            logger.error("MCP request arrived while the MCP lifespan is not running")
            await _unavailable()(scope, receive, send)
            return
        await inner(scope, receive, send)

    @asynccontextmanager
    async def lifespan(self) -> AsyncIterator[None]:
        server = build_server()
        inner = server.streamable_http_app()
        async with server.session_manager.run():
            self._inner = inner
            try:
                yield
            finally:
                self._inner = None


mcp_mount = McpMount()
