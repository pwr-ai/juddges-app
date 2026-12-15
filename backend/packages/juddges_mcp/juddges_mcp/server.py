"""Assemble the MCP server from the transport-agnostic tools."""

from collections.abc import Awaitable, Callable

from mcp.server.fastmcp import FastMCP
from mcp.server.transport_security import TransportSecuritySettings

from juddges_mcp.metering import metered
from juddges_mcp.scopes import scoped
from juddges_mcp.tools.judgment import get_extracted_fields, get_judgment
from juddges_mcp.tools.search import search_judgments
from juddges_mcp.usage import instrumented

INSTRUCTIONS = (
    "Search Polish and UK court judgments in the Juddges corpus. "
    "Use search_judgments to find candidates — it returns citations and "
    "snippets. Call get_judgment for the full text of one judgment, and "
    "get_extracted_fields for its structured base-schema values. Always "
    "quote the court, case number and date when citing a judgment. Snippets "
    "are search excerpts, often derived from a summary: never present one as "
    "the court's words; only get_judgment's full_text is verbatim."
)


def build_server() -> FastMCP:
    """Return a FastMCP server with the three read-only tools registered."""
    server = FastMCP(
        name="juddges",
        instructions=INSTRUCTIONS,
        # The parent app mounts this at /mcp. Left at the default the inner
        # route is also /mcp, and the endpoint lands at /mcp/mcp.
        streamable_http_path="/",
        # No session affinity: behind a load balancer the next request of a
        # session may hit another worker, and every tool here is a pure read.
        stateless_http=True,
        # DNS rebinding threatens a server that trusts an ambient credential,
        # where a malicious page makes a victim's browser talk to a local
        # server. /mcp has none: McpAuthMiddleware rejects anything without a
        # valid jdg_mcp_ Bearer token before this app is reached, and a
        # browser page cannot obtain one. Populating allowed_hosts instead
        # would add a deployment knob that silently 421s production whenever
        # the proxy's Host header does not match.
        transport_security=TransportSecuritySettings(
            enable_dns_rebinding_protection=False
        ),
    )
    for tool in (search_judgments, get_judgment, get_extracted_fields):
        server.tool()(_register(tool))
    return server


def _register[**P, R](
    tool: Callable[P, Awaitable[R]],
) -> Callable[P, Awaitable[R]]:
    """Wrap a tool with the layers every registered tool must carry.

    From the outside in:

    - `instrumented` records one `mcp_tool_called` app event per call (tool,
      caller, outcome, duration; never the arguments) and one count in the
      per-key usage rollup (`mcp_usage_daily`), both off the call path. It is
      outermost so that denials below are recorded too, as errors.
    - `scoped` denies the call unless the principal's key holds the scope
      `juddges_mcp.scopes.TOOL_SCOPES` maps the tool to; an unregistered tool
      is always denied. It runs before `metered`, so a call the key may not
      make never spends quota.
    - `metered` charges the call against the user's plan quota
      (`juddges_mcp.metering`) and raises `QuotaExceededError` when it is
      spent; the tool itself does not run.
    """
    return instrumented(scoped(metered(tool)))
