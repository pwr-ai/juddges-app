"""SPIKE: OAuth 2.1 access tokens for the /mcp transport (feature-flagged, default OFF).

Design: docs/explanation/mcp-oauth-design.md. This module is the resource-
server half of MCP authorization: it publishes the protected resource
metadata (RFC 9728) that tells a client which authorization server to use,
builds the `WWW-Authenticate` challenge for a 401, and validates an access
token that authorization server issued. It never issues tokens.

Nothing here runs unless `MCP_OAUTH_ENABLED` is truthy **and** a resource
URL and an issuer are configured. With the flag off, /mcp behaves exactly as
before: MCP keys only, plain `WWW-Authenticate: Bearer`, and the well-known
endpoint answers 404.

Like app.core.auth_mcp, this exposes no FastAPI dependency: an OAuth access
token authenticates the /mcp transport and nothing else (CLAUDE.md, MCP
section). In particular it must never reach /mcp/keys, so a connector can
never mint or revoke a static key.
"""

from __future__ import annotations

import os
import threading
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlsplit

import jwt
from loguru import logger

from app.core.auth_jwt import AuthenticatedUser

_ENABLED_ENV = "MCP_OAUTH_ENABLED"
_RESOURCE_ENV = "MCP_OAUTH_RESOURCE"
_ISSUER_ENV = "MCP_OAUTH_ISSUER"
_JWKS_URL_ENV = "MCP_OAUTH_JWKS_URL"
_AUDIENCE_ENV = "MCP_OAUTH_AUDIENCE"
_ALLOWED_CLIENTS_ENV = "MCP_OAUTH_ALLOWED_CLIENT_IDS"
_SCOPES_ENV = "MCP_OAUTH_SCOPES_SUPPORTED"
_DOCS_URL_ENV = "MCP_OAUTH_RESOURCE_DOCUMENTATION"

WELL_KNOWN_PREFIX = "/.well-known/oauth-protected-resource"

# Asymmetric only. The resource server verifies against the authorization
# server's published JWKS; a shared HS256 secret would let anything holding
# SUPABASE_JWT_SECRET mint tokens, and it is the first-party session format.
_ALGORITHMS = ["RS256", "ES256"]
_REQUIRED_CLAIMS = ["exp", "iat", "iss", "aud", "sub"]
_LEEWAY_SECONDS = 30
_JWKS_LIFESPAN_SECONDS = 300

# What an OAuth grant carries today. Supabase's OAuth server only knows the
# OIDC scopes (openid, email, profile, phone), so a consented grant is mapped
# onto the one MCP scope that exists. See "Scopes" in the design doc.
DEFAULT_OAUTH_MCP_SCOPES = ("search:read",)

_TRUTHY = {"1", "true", "yes", "on"}


@dataclass(frozen=True)
class McpOAuthSettings:
    resource: str
    issuer: str
    jwks_url: str
    audience: str
    allowed_client_ids: frozenset[str]
    scopes_supported: tuple[str, ...]
    resource_documentation: str | None

    @property
    def metadata_url(self) -> str:
        return protected_resource_metadata_url(self.resource)


_misconfig_warned = False


def _csv(name: str) -> list[str]:
    return [part.strip() for part in os.getenv(name, "").split(",") if part.strip()]


def oauth_settings() -> McpOAuthSettings | None:
    """Return the OAuth settings, or None when OAuth on /mcp is off.

    Read from the environment on every call (cheap) so tests and a config
    reload see the current values. A flag that is on with the resource or the
    issuer missing counts as off, with one warning: failing closed keeps MCP
    keys working, and a half-configured resource server would advertise an
    authorization server it cannot validate tokens from.
    """
    global _misconfig_warned
    if os.getenv(_ENABLED_ENV, "").strip().lower() not in _TRUTHY:
        return None

    resource = os.getenv(_RESOURCE_ENV, "").strip().rstrip("/")
    issuer = os.getenv(_ISSUER_ENV, "").strip().rstrip("/")
    if not issuer:
        supabase_url = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
        issuer = f"{supabase_url}/auth/v1" if supabase_url else ""
    if not resource or not issuer or not _is_https_or_local(resource):
        if not _misconfig_warned:
            _misconfig_warned = True
            logger.warning(
                f"{_ENABLED_ENV} is set but {_RESOURCE_ENV} (an absolute https URL) "
                f"or the issuer ({_ISSUER_ENV} / SUPABASE_URL) is missing; "
                "OAuth on /mcp stays OFF, MCP keys are unaffected"
            )
        return None

    return McpOAuthSettings(
        resource=resource,
        issuer=issuer,
        jwks_url=os.getenv(_JWKS_URL_ENV, "").strip()
        or f"{issuer}/.well-known/jwks.json",
        # RFC 8707 audience binding: by default a token is only accepted when
        # it was issued for this exact resource.
        audience=os.getenv(_AUDIENCE_ENV, "").strip() or resource,
        allowed_client_ids=frozenset(_csv(_ALLOWED_CLIENTS_ENV)),
        scopes_supported=tuple(_csv(_SCOPES_ENV)),
        resource_documentation=os.getenv(_DOCS_URL_ENV, "").strip() or None,
    )


def _is_https_or_local(url: str) -> bool:
    parts = urlsplit(url)
    if parts.fragment or not parts.netloc:
        return False
    if parts.scheme == "https":
        return True
    # Plain http only for local development against a local Supabase.
    return parts.scheme == "http" and parts.hostname in {"localhost", "127.0.0.1"}


def protected_resource_metadata_url(resource: str) -> str:
    """RFC 9728 section 3.1: insert the well-known segment before the path.

    `https://api.example.com/mcp` -> `https://api.example.com/.well-known/
    oauth-protected-resource/mcp`.
    """
    parts = urlsplit(resource)
    path = parts.path.rstrip("/")
    return f"{parts.scheme}://{parts.netloc}{WELL_KNOWN_PREFIX}{path}"


def well_known_paths(settings: McpOAuthSettings) -> set[str]:
    """Paths on this host that serve the metadata document.

    The path-suffixed form is what RFC 9728 and the MCP spec point clients at
    first; the root form is the spec's fallback and what some clients probe.
    """
    suffix = urlsplit(settings.resource).path.rstrip("/")
    return {WELL_KNOWN_PREFIX, f"{WELL_KNOWN_PREFIX}{suffix}"}


def protected_resource_metadata(settings: McpOAuthSettings) -> dict[str, Any]:
    """The RFC 9728 document for /mcp."""
    document: dict[str, Any] = {
        "resource": settings.resource,
        # Claude uses only the first entry and never falls back: keep one.
        "authorization_servers": [settings.issuer],
        "bearer_methods_supported": ["header"],
        "resource_name": "Juddges judgment search (MCP)",
    }
    # Omitted unless configured: a client requests every advertised scope from
    # the authorization server, and Supabase rejects a scope it does not know.
    if settings.scopes_supported:
        document["scopes_supported"] = list(settings.scopes_supported)
    if settings.resource_documentation:
        document["resource_documentation"] = settings.resource_documentation
    return document


def www_authenticate(
    settings: McpOAuthSettings | None, error: str | None = None
) -> str:
    """The challenge for a 401 (RFC 6750 section 3, RFC 9728 section 5.1)."""
    if settings is None:
        return "Bearer"
    params = [f'resource_metadata="{settings.metadata_url}"']
    if settings.scopes_supported:
        params.append(f'scope="{" ".join(settings.scopes_supported)}"')
    if error:
        params.append(f'error="{error}"')
    return "Bearer " + ", ".join(params)


def looks_like_jwt(credential: str) -> bool:
    """Cheap shape test so an obviously wrong credential costs no JWKS work."""
    segments = credential.split(".")
    return len(segments) == 3 and all(segments)


_jwks_clients: dict[str, jwt.PyJWKClient] = {}
_jwks_lock = threading.Lock()


def _jwks_client(url: str) -> jwt.PyJWKClient:
    with _jwks_lock:
        client = _jwks_clients.get(url)
        if client is None:
            client = jwt.PyJWKClient(
                url, cache_keys=True, lifespan=_JWKS_LIFESPAN_SECONDS, timeout=5
            )
            _jwks_clients[url] = client
        return client


def _scopes_from_claims(claims: dict[str, Any]) -> list[str]:
    # A future authorization server (or a custom access-token hook) may put MCP
    # scopes in the token; until then every consented grant gets the default.
    raw = claims.get("mcp_scopes")
    if isinstance(raw, list) and all(isinstance(s, str) for s in raw):
        return list(raw)
    return list(DEFAULT_OAUTH_MCP_SCOPES)


def resolve_oauth_principal(
    token: str, settings: McpOAuthSettings
) -> AuthenticatedUser | None:
    """Validate an OAuth access token and return its user, or None.

    Synchronous (a JWKS fetch on a cold cache or an unknown `kid` is a network
    call); the transport runs it in a thread. Returns None, never raises, on
    every rejection path, mirroring resolve_mcp_principal.

    Checks, all fail-closed: asymmetric signature against the issuer's JWKS;
    `iss` equals the configured issuer; `aud` contains the configured audience
    (the MCP resource URL by default, RFC 8707); `exp`/`iat` present and
    current; a `client_id` claim, which only OAuth-issued tokens carry, so a
    first-party browser session token is never accepted here; and the client
    allowlist when one is configured.
    """
    try:
        signing_key = _jwks_client(settings.jwks_url).get_signing_key_from_jwt(token)
        claims = jwt.decode(
            token,
            signing_key.key,
            algorithms=_ALGORITHMS,
            audience=settings.audience,
            issuer=settings.issuer,
            leeway=_LEEWAY_SECONDS,
            options={"require": _REQUIRED_CLAIMS},
        )
    except jwt.PyJWTError as e:
        # The class name only: the message of some PyJWT errors echoes claims.
        logger.info(f"Rejected an MCP OAuth token: {type(e).__name__}")
        return None
    except Exception as e:
        # Same rule as auth_mcp: never log a traceback holding the token.
        logger.error(f"MCP OAuth token validation failed: {type(e).__name__}: {e}")
        return None

    client_id = claims.get("client_id")
    if not isinstance(client_id, str) or not client_id:
        logger.info("Rejected an MCP OAuth token without a client_id claim")
        return None
    if settings.allowed_client_ids and client_id not in settings.allowed_client_ids:
        logger.info("Rejected an MCP OAuth token from a client not on the allowlist")
        return None
    subject = claims.get("sub")
    if not isinstance(subject, str) or not subject:
        return None
    if claims.get("role", "authenticated") != "authenticated":
        # e.g. an anon or service_role token: never a user acting through MCP.
        return None

    user = AuthenticatedUser(
        {
            "id": subject,
            "sub": subject,
            "email": claims.get("email"),
            "role": "authenticated",
            "aud": "authenticated",
            "exp": claims.get("exp", 0),
            "iat": claims.get("iat", 0),
        },
        "",  # never keep the bearer token on the principal
    )
    user.mcp_scopes = _scopes_from_claims(claims)
    user.mcp_auth_method = "oauth"
    user.mcp_oauth_client_id = client_id
    # No mcp_key_id: there is no mcp_api_keys row to touch. The transport
    # charges the per-user budget instead (rate_limit_subject below).
    user.mcp_key_id = None
    return user


def rate_limit_subject(user: AuthenticatedUser) -> str:
    """The budget an OAuth caller is charged to: the user, across clients.

    Per user rather than per client: one lawyer connecting Claude, ChatGPT and
    a reconnect-happy DCR client must not get three budgets.
    """
    return f"oauth-user:{user.id}"
