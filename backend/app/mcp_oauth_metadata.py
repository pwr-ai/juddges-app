"""SPIKE: OAuth 2.0 Protected Resource Metadata (RFC 9728) for /mcp.

Served at the app root, not under the /mcp mount, because RFC 9728 puts the
document at `/.well-known/oauth-protected-resource[/<resource path>]` on the
resource's host. Public and unauthenticated by definition (a client reads it
before it holds any token), so it is deliberately outside
API_KEY_PROTECTED_ROUTERS.

Answers 404 unless MCP_OAUTH_ENABLED is on and configured, so with the flag
off the deployment advertises nothing. Design:
docs/explanation/mcp-oauth-design.md.
"""

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from app.core.auth_mcp_oauth import (
    WELL_KNOWN_PREFIX,
    oauth_settings,
    protected_resource_metadata,
    well_known_paths,
)

router = APIRouter(tags=["mcp"], include_in_schema=False)


def _not_found() -> JSONResponse:
    return JSONResponse({"detail": "Not Found"}, status_code=404)


@router.get(WELL_KNOWN_PREFIX)
@router.get(WELL_KNOWN_PREFIX + "/{resource_path:path}")
async def oauth_protected_resource(request: Request) -> JSONResponse:
    settings = oauth_settings()
    if settings is None:
        return _not_found()
    path = request.url.path.rstrip("/") or "/"
    if path not in well_known_paths(settings):
        return _not_found()
    return JSONResponse(
        protected_resource_metadata(settings),
        # Short: the document names the authorization server, and a stale
        # copy after a switch would send connectors to the old one.
        headers={"Cache-Control": "public, max-age=300"},
    )
