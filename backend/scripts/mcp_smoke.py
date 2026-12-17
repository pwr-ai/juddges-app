"""Post-deploy smoke test for a deployed MCP endpoint.

Speaks MCP to `<url>` through the official SDK client, as an integrator's
client would, and prints a rich table of checks. Exits 0 when every check
passes, 1 otherwise, 2 on a usage error.

Usage (from backend/):

    export JUDDGES_MCP_KEY=jdg_mcp_...          # never pass it on the command line
    uv run poe mcp-smoke https://api.example.org/mcp
    # or: uv run python scripts/mcp_smoke.py https://api.example.org/mcp

The URL can also come from JUDDGES_MCP_URL. When JUDDGES_MCP_KEY is unset,
the key is prompted for without echo.

Checks:

1. a request without a key is refused with HTTP 401;
2. `initialize` succeeds and names the protocol revision;
3. `tools/list` returns tools, each with a title, annotations and an
   outputSchema;
4. `search_judgments` returns structured content (one real search on the
   deployed corpus; set MCP_SMOKE_SKIP_SEARCH=1 to skip it). The key needs
   the `search:read` scope for this check.

The search is a read, recorded as one `mcp_tool_called` event for the key's
owner and charged to the key's rate-limit budget like any call.
"""

from __future__ import annotations

import asyncio
import os
import sys
import time
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

import httpx
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client
from rich.console import Console
from rich.prompt import Prompt
from rich.table import Table

if TYPE_CHECKING:
    from collections.abc import Awaitable, Callable

KEY_ENV_VAR = "JUDDGES_MCP_KEY"
URL_ENV_VAR = "JUDDGES_MCP_URL"
SKIP_SEARCH_ENV_VAR = "MCP_SMOKE_SKIP_SEARCH"
SMOKE_QUERY = "zachowek"
TIMEOUT_S = 60.0
EXIT_OK, EXIT_FAILED, EXIT_USAGE = 0, 1, 2

console = Console(stderr=True)


@dataclass
class Check:
    name: str
    ok: bool
    detail: str
    ms: int


async def _timed(
    name: str, step: Callable[[], Awaitable[str]], checks: list[Check]
) -> bool:
    started = time.perf_counter()
    try:
        detail = await step()
        ok = True
    except Exception as exc:  # a smoke test reports, it does not crash
        detail = f"{type(exc).__name__}: {_describe(exc)}"
        ok = False
    checks.append(
        Check(name, ok, detail, round((time.perf_counter() - started) * 1000))
    )
    return ok


def _describe(exc: BaseException) -> str:
    """The innermost useful message of a (possibly grouped) exception."""
    while isinstance(exc, BaseExceptionGroup) and exc.exceptions:
        exc = exc.exceptions[0]
    if isinstance(exc, httpx.HTTPStatusError):
        return f"HTTP {exc.response.status_code}"
    return str(exc) or type(exc).__name__


def _client(
    key: str | None, transport: httpx.AsyncBaseTransport | None
) -> httpx.AsyncClient:
    headers = {"Authorization": f"Bearer {key}"} if key else {}
    return httpx.AsyncClient(headers=headers, timeout=TIMEOUT_S, transport=transport)


async def run_smoke(
    url: str,
    key: str,
    *,
    search: bool = True,
    transport: httpx.AsyncBaseTransport | None = None,
) -> list[Check]:
    """Run every check against `url`; `transport` lets tests go in-process."""
    checks: list[Check] = []

    async def unauthenticated() -> str:
        async with _client(None, transport) as client:
            response = await client.post(
                url,
                json={"jsonrpc": "2.0", "id": 0, "method": "ping"},
                headers={"Accept": "application/json, text/event-stream"},
                # .../mcp answers 307 to .../mcp/ (Starlette's mount); a 307
                # keeps the method and body, as the SDK client follows it too.
                follow_redirects=True,
            )
        if response.status_code != 401:
            raise AssertionError(f"expected 401, got {response.status_code}")
        return "401 without a key"

    await _timed("no key is refused", unauthenticated, checks)

    try:
        async with (
            _client(key, transport) as client,
            streamable_http_client(url, http_client=client) as (read, write, _),
            ClientSession(read, write) as session,
        ):
            state: dict[str, Any] = {}

            async def initialize() -> str:
                result = await asyncio.wait_for(session.initialize(), TIMEOUT_S)
                info = result.serverInfo
                return f"protocol {result.protocolVersion}, server {info.name} {info.version}"

            if not await _timed("initialize", initialize, checks):
                return checks

            async def list_tools() -> str:
                tools = (await asyncio.wait_for(session.list_tools(), TIMEOUT_S)).tools
                if not tools:
                    raise AssertionError("no tools listed")
                incomplete = [
                    t.name
                    for t in tools
                    if not t.title or t.annotations is None or t.outputSchema is None
                ]
                if incomplete:
                    raise AssertionError(
                        f"missing title/annotations/outputSchema: {', '.join(incomplete)}"
                    )
                state["tools"] = {t.name for t in tools}
                return ", ".join(sorted(state["tools"]))

            await _timed("tools/list", list_tools, checks)

            async def search_call() -> str:
                result = await asyncio.wait_for(
                    session.call_tool(
                        "search_judgments", {"query": SMOKE_QUERY, "limit": 1}
                    ),
                    TIMEOUT_S,
                )
                if result.isError:
                    raise AssertionError(
                        result.content[0].text if result.content else "tool error"
                    )  # type: ignore[union-attr]
                if result.structuredContent is None:
                    raise AssertionError("no structuredContent")
                return f"{len(result.structuredContent['result'])} hit(s)"

            if search:
                await _timed("search_judgments", search_call, checks)
    except Exception as exc:
        # A transport failure (401, 429, connection refused) tears the client's
        # task group down from outside the step that was waiting on it.
        checks.append(
            Check("MCP session", False, f"{type(exc).__name__}: {_describe(exc)}", 0)
        )

    return checks


def _report(url: str, checks: list[Check]) -> None:
    table = Table(title=f"MCP smoke: {url}")
    table.add_column("Check")
    table.add_column("Result")
    table.add_column("ms", justify="right")
    table.add_column("Detail", overflow="fold")
    for check in checks:
        result = "[green]PASS[/green]" if check.ok else "[red]FAIL[/red]"
        table.add_row(check.name, result, str(check.ms), check.detail)
    console.print(table)


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    if any(a in ("-h", "--help") for a in args) or len(args) > 1:
        console.print(__doc__)
        return EXIT_USAGE if len(args) > 1 else EXIT_OK
    url = args[0] if args else os.getenv(URL_ENV_VAR, "")
    if not url:
        console.print(f"[red]Pass the /mcp URL or set {URL_ENV_VAR}.[/red]")
        return EXIT_USAGE
    key = os.getenv(KEY_ENV_VAR) or Prompt.ask(
        "MCP key", password=True, console=console
    )
    if not key:
        console.print(f"[red]No key: set {KEY_ENV_VAR}.[/red]")
        return EXIT_USAGE

    checks = asyncio.run(
        run_smoke(url, key, search=os.getenv(SKIP_SEARCH_ENV_VAR) != "1")
    )
    _report(url, checks)
    return EXIT_OK if checks and all(c.ok for c in checks) else EXIT_FAILED


if __name__ == "__main__":
    raise SystemExit(main())
