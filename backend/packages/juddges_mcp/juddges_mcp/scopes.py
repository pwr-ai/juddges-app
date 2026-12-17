"""MCP key scopes: the scope vocabulary, the tool -> scope registry, enforcement.

Every MCP key carries a list of scopes (`mcp_api_keys.scopes`), which the
transport attaches to the principal as `mcp_scopes`. Each tool needs exactly
one scope, looked up in `TOOL_SCOPES` by the tool's registered name.

Public names (stable; other modules and later streams build on them):

- `SEARCH_READ`, `JUDGMENTS_READ` -- the scope strings.
- `KNOWN_SCOPES` -- every scope a key may hold; the key API validates
  against it.
- `DEFAULT_KEY_SCOPES` -- what a new key gets when the caller names none:
  every read scope, so a default key can call every current tool.
- `TOOL_SCOPES` -- read-only mapping, tool name -> required scope.
- `required_scope(tool_name)` -- registry lookup, None if unregistered.
- `principal_scopes(principal)` -- the scopes a principal holds.
- `check_tool_scope(tool_name)` -- raise `MissingScopeError` unless the
  current principal may call `tool_name`.
- `scoped(tool)` -- the decorator `server.py` applies at registration.
- `MissingScopeError` -- the denial, surfaced to the client as a tool error.

Enforcement lives here, at the registration boundary, not in the tools: the
tools stay transport-agnostic and read only the principal. Because the check
reads the bound principal, HTTP (per-request binding) and stdio (one binding
for the process) are enforced by the same code path.

Everything fails closed: a tool missing from `TOOL_SCOPES`, a principal
without a usable `mcp_scopes`, and a call with no principal at all are all
denied.
"""

from __future__ import annotations

import functools
from types import MappingProxyType
from typing import TYPE_CHECKING, Any

from loguru import logger

from juddges_mcp.principal import get_principal

if TYPE_CHECKING:
    from collections.abc import Awaitable, Callable, Iterable, Mapping

SEARCH_READ = "search:read"
"""Find judgments, returning citations and snippets only: `search_judgments`,
`get_judgment_by_case_number`, `find_similar_judgments`."""

JUDGMENTS_READ = "judgments:read"
"""Read one judgment by id: full text, extracted fields, cited legislation."""

KNOWN_SCOPES: frozenset[str] = frozenset({SEARCH_READ, JUDGMENTS_READ})

# A tuple, in a fixed order, so stored and returned scope lists are stable.
DEFAULT_KEY_SCOPES: tuple[str, ...] = (SEARCH_READ, JUDGMENTS_READ)

TOOL_SCOPES: Mapping[str, str] = MappingProxyType(
    {
        "search_judgments": SEARCH_READ,
        "get_judgment_by_case_number": SEARCH_READ,
        "find_similar_judgments": SEARCH_READ,
        "get_judgment": JUDGMENTS_READ,
        "get_extracted_fields": JUDGMENTS_READ,
        "get_cited_legislation": JUDGMENTS_READ,
    }
)


class MissingScopeError(PermissionError):
    """The caller's key does not grant the scope a tool requires.

    FastMCP turns any exception a tool raises into a tool error
    (`isError: true`), so the message below is what the client reads.
    """

    def __init__(self, tool_name: str, scope: str | None) -> None:
        self.tool_name = tool_name
        self.scope = scope
        if scope is None:
            message = (
                f"Tool {tool_name} has no registered scope and is denied. "
                "This is a server configuration error."
            )
        else:
            message = (
                f"This MCP key lacks the '{scope}' scope required by "
                f"{tool_name}. Create a key that includes it."
            )
        super().__init__(message)


def required_scope(tool_name: str) -> str | None:
    """Return the scope `tool_name` requires, or None if it is unregistered."""
    return TOOL_SCOPES.get(tool_name)


def normalize_scopes(scopes: Iterable[str]) -> list[str]:
    """Deduplicate `scopes` and order them as `DEFAULT_KEY_SCOPES` lists them.

    Unknown values are not dropped silently: they raise ValueError, naming the
    unknown values and the known set, so an API caller sees what to fix.
    """
    requested = list(scopes)
    unknown = sorted({s for s in requested if s not in KNOWN_SCOPES})
    if unknown:
        raise ValueError(
            f"Unknown scope(s): {', '.join(unknown)}. "
            f"Known scopes: {', '.join(sorted(KNOWN_SCOPES))}."
        )
    order = {scope: i for i, scope in enumerate(DEFAULT_KEY_SCOPES)}
    return sorted(set(requested), key=lambda s: (order.get(s, len(order)), s))


def principal_scopes(principal: Any) -> frozenset[str]:
    """Return the scopes `principal` holds; empty when it carries none.

    Only a real collection of strings counts. Anything else (absent,
    None, a bare string, a mock attribute) yields no scopes: fail closed.
    """
    raw = getattr(principal, "mcp_scopes", None)
    if not isinstance(raw, list | tuple | set | frozenset):
        return frozenset()
    return frozenset(s for s in raw if isinstance(s, str))


def check_tool_scope(tool_name: str) -> None:
    """Raise unless the current principal may call `tool_name`.

    Raises MissingPrincipalError when no principal is bound, and
    MissingScopeError when the tool is unregistered or the scope is missing.
    """
    scope = required_scope(tool_name)
    principal = get_principal()
    if scope is None:
        logger.error(f"MCP tool {tool_name} has no registered scope; denying")
        raise MissingScopeError(tool_name, None)
    if scope not in principal_scopes(principal):
        logger.info(
            f"MCP call to {tool_name} denied: key "
            f"{getattr(principal, 'mcp_key_id', None)!r} lacks {scope!r}"
        )
        raise MissingScopeError(tool_name, scope)


def scoped[**P, R](
    tool: Callable[P, Awaitable[R]],
) -> Callable[P, Awaitable[R]]:
    """Return `tool` wrapped to check its scope before every call.

    The scope is looked up by `tool.__name__`, the name FastMCP registers the
    tool under. A tool absent from `TOOL_SCOPES` is still registered but every
    call is denied, so forgetting the registry entry cannot open a tool up.

    `functools.wraps` keeps `__name__`, `__doc__` and `__wrapped__`, so the
    name, description and input schema an agent sees are unchanged.
    """
    name = tool.__name__
    if required_scope(name) is None:
        logger.warning(
            f"MCP tool {name} is not in TOOL_SCOPES; every call will be denied"
        )

    @functools.wraps(tool)
    async def wrapper(*args: P.args, **kwargs: P.kwargs) -> R:
        check_tool_scope(name)
        return await tool(*args, **kwargs)

    return wrapper
