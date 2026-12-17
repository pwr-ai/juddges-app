"""Assemble the MCP server from the transport-agnostic tools."""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any

from mcp.server.fastmcp import FastMCP
from mcp.server.transport_security import TransportSecuritySettings
from mcp.types import ToolAnnotations

from juddges_mcp.metering import metered
from juddges_mcp.scopes import scoped
from juddges_mcp.tools.judgment import (
    get_cited_legislation,
    get_extracted_fields,
    get_judgment,
)
from juddges_mcp.tools.related import (
    find_similar_judgments,
    get_judgment_by_case_number,
)
from juddges_mcp.tools.search import search_judgments
from juddges_mcp.usage import instrumented

INSTRUCTIONS = (
    "Search Polish and UK court judgments in the Juddges corpus. "
    "Use search_judgments to find candidates — it returns citations and "
    "snippets. When the user gives a docket (case number / sygnatura), call "
    "get_judgment_by_case_number instead of searching. find_similar_judgments "
    "returns the judgments closest in content to one you already have. Call "
    "get_judgment for the full text of one judgment, get_extracted_fields for "
    "its structured base-schema values, and get_cited_legislation for the "
    "legislation it cites. Always "
    "quote the court, case number and date when citing a judgment. Snippets "
    "are search excerpts, often derived from a summary: never present one as "
    "the court's words; only get_judgment's full_text is verbatim."
)


@dataclass(frozen=True)
class ToolSpec:
    """One registered tool: its coroutine plus the annotations a client sees.

    `annotations.title` is required and doubles as the tool's display name
    (`Tool.title`, protocol 2025-06-18+); older clients read it from the
    annotations. Annotations are hints for a client's UI and confirmation
    policy, not a security boundary: scopes (`juddges_mcp.scopes`) are.
    """

    fn: Callable[..., Awaitable[Any]]
    annotations: ToolAnnotations

    def __post_init__(self) -> None:
        if not self.annotations.title:
            raise ValueError(f"MCP tool {self.name} needs annotations.title")

    @property
    def name(self) -> str:
        return self.fn.__name__

    @property
    def title(self) -> str:
        return self.annotations.title or self.name


def read_only(title: str, *, idempotent: bool = True) -> ToolAnnotations:
    """Annotations for a tool that reads the Juddges corpus and changes nothing.

    `openWorldHint=False`: the tools reach only the closed Juddges corpus, never
    arbitrary external entities (the web, a third-party API chosen by the
    caller). `destructiveHint` is only meaningful when `readOnlyHint` is false;
    it is set explicitly so no client falls back to the spec's default (true).
    """
    return ToolAnnotations(
        title=title,
        readOnlyHint=True,
        destructiveHint=False,
        idempotentHint=idempotent,
        openWorldHint=False,
    )


# The tool registry. Adding a tool means adding a row here AND a
# `juddges_mcp.scopes.TOOL_SCOPES` entry (see docs/how-to/mcp-server.md,
# "Add a new tool"); tests/app/test_mcp_conformance.py checks both, plus the
# reference doc, through a real MCP client.
TOOLS: tuple[ToolSpec, ...] = (
    ToolSpec(search_judgments, read_only("Search judgments")),
    ToolSpec(get_judgment, read_only("Get judgment text")),
    ToolSpec(get_extracted_fields, read_only("Get extracted fields")),
    ToolSpec(get_judgment_by_case_number, read_only("Look up by case number")),
    ToolSpec(find_similar_judgments, read_only("Find similar judgments")),
    ToolSpec(get_cited_legislation, read_only("Get cited legislation")),
)


def build_server() -> FastMCP:
    """Return a FastMCP server with every tool in `TOOLS` registered."""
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
    for spec in TOOLS:
        # structured_output=True: registration fails unless the return
        # annotation yields an outputSchema, so a tool cannot silently ship
        # without one. FastMCP still emits the JSON text content alongside
        # structuredContent, so clients older than 2025-06-18 are unaffected.
        server.tool(
            title=spec.title,
            annotations=spec.annotations,
            structured_output=True,
        )(_register(spec.fn))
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
