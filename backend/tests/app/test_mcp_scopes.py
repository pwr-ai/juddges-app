"""Unit tests for MCP scope enforcement (`juddges_mcp.scopes`)."""

from __future__ import annotations

from types import SimpleNamespace
from typing import TYPE_CHECKING, Any
from unittest.mock import MagicMock, patch

import pytest
from juddges_mcp import scopes, usage
from juddges_mcp.principal import (
    MissingPrincipalError,
    reset_principal,
    set_principal,
)
from juddges_mcp.scopes import (
    DEFAULT_KEY_SCOPES,
    JUDGMENTS_READ,
    KNOWN_SCOPES,
    SEARCH_READ,
    TOOL_SCOPES,
    MissingScopeError,
    check_tool_scope,
    normalize_scopes,
    principal_scopes,
    required_scope,
    scoped,
)
from juddges_mcp.server import build_server
from mcp.server.fastmcp.exceptions import ToolError

if TYPE_CHECKING:
    from app.core.auth_jwt import AuthenticatedUser


def _principal(scope_list: Any) -> SimpleNamespace:
    return SimpleNamespace(id="user-1", mcp_key_id="key-1", mcp_scopes=scope_list)


class _Bound:
    """Bind a principal for the duration of a `with` block."""

    def __init__(self, principal: Any) -> None:
        self.principal = principal

    def __enter__(self):
        self.token = set_principal(self.principal)
        return self.principal

    def __exit__(self, *exc):
        reset_principal(self.token)


@pytest.mark.unit
class TestScopeModel:
    def test_every_registered_scope_is_known(self):
        assert set(TOOL_SCOPES.values()) <= KNOWN_SCOPES

    def test_default_key_scopes_cover_every_tool(self):
        assert set(TOOL_SCOPES.values()) <= set(DEFAULT_KEY_SCOPES)
        assert set(DEFAULT_KEY_SCOPES) <= KNOWN_SCOPES

    def test_tool_mapping(self):
        assert required_scope("search_judgments") == SEARCH_READ
        assert required_scope("get_judgment") == JUDGMENTS_READ
        assert required_scope("get_extracted_fields") == JUDGMENTS_READ
        assert required_scope("drop_tables") is None

    def test_registry_is_read_only(self):
        with pytest.raises(TypeError):
            TOOL_SCOPES["drop_tables"] = SEARCH_READ  # type: ignore[index]

    async def test_every_served_tool_has_a_registry_entry(self):
        """A tool registered without an entry would ship permanently denied."""
        served = {tool.name for tool in await build_server().list_tools()}
        assert served == set(TOOL_SCOPES)


@pytest.mark.unit
class TestNormalizeScopes:
    def test_dedupes_and_orders_canonically(self):
        assert normalize_scopes([JUDGMENTS_READ, SEARCH_READ, JUDGMENTS_READ]) == [
            SEARCH_READ,
            JUDGMENTS_READ,
        ]

    def test_unknown_scope_raises_naming_it(self):
        with pytest.raises(ValueError, match="admin:all"):
            normalize_scopes([SEARCH_READ, "admin:all"])


@pytest.mark.unit
class TestPrincipalScopes:
    @pytest.mark.parametrize(
        "raw",
        [None, "search:read", 42, {"search:read": True}],
    )
    def test_anything_but_a_collection_is_no_scopes(self, raw):
        assert principal_scopes(_principal(raw)) == frozenset()

    def test_missing_attribute_is_no_scopes(self):
        assert principal_scopes(SimpleNamespace(id="u")) == frozenset()

    def test_mock_attribute_is_no_scopes(self):
        # MagicMock invents attributes; that must never read as a grant.
        assert principal_scopes(MagicMock(id="u")) == frozenset()

    def test_non_strings_are_ignored(self):
        assert principal_scopes(_principal([SEARCH_READ, 1, None])) == {SEARCH_READ}


@pytest.mark.unit
class TestCheckToolScope:
    def test_allowed(self):
        with _Bound(_principal([SEARCH_READ])):
            check_tool_scope("search_judgments")

    def test_denied_names_the_missing_scope(self):
        with _Bound(_principal([SEARCH_READ])), pytest.raises(MissingScopeError) as e:
            check_tool_scope("get_judgment")
        assert e.value.scope == JUDGMENTS_READ
        assert "judgments:read" in str(e.value)
        assert "get_judgment" in str(e.value)

    def test_unknown_tool_is_denied_even_with_every_scope(self):
        with (
            _Bound(_principal(sorted(KNOWN_SCOPES))),
            pytest.raises(MissingScopeError) as e,
        ):
            check_tool_scope("drop_tables")
        assert e.value.scope is None

    def test_no_principal_is_denied(self):
        with pytest.raises(MissingPrincipalError):
            check_tool_scope("search_judgments")

    def test_empty_scopes_are_denied(self):
        with _Bound(_principal([])), pytest.raises(MissingScopeError):
            check_tool_scope("search_judgments")


@pytest.mark.unit
class TestScopedDecorator:
    async def test_allowed_call_runs_the_tool(self):
        async def search_judgments(query: str) -> list[str]:
            return [query]

        with _Bound(_principal([SEARCH_READ])):
            assert await scoped(search_judgments)(query="q") == ["q"]

    async def test_denied_call_never_runs_the_tool(self):
        body = MagicMock()

        async def get_judgment(id: str) -> dict:
            body()
            return {}

        with _Bound(_principal([SEARCH_READ])), pytest.raises(MissingScopeError):
            await scoped(get_judgment)(id="j-1")
        body.assert_not_called()

    async def test_unregistered_tool_is_always_denied(self):
        body = MagicMock()

        async def delete_everything() -> None:
            body()

        wrapped = scoped(delete_everything)
        with (
            _Bound(_principal(sorted(KNOWN_SCOPES))),
            pytest.raises(MissingScopeError),
        ):
            await wrapped()
        body.assert_not_called()

    def test_wrapping_keeps_the_name_and_doc(self):
        async def search_judgments(query: str) -> list[str]:
            """Docstring."""
            return []

        wrapped = scoped(search_judgments)
        assert wrapped.__name__ == "search_judgments"
        assert wrapped.__doc__ == "Docstring."
        assert wrapped.__wrapped__ is search_judgments


@pytest.mark.unit
class TestThroughTheServer:
    """`build_server` is what both transports run; call tools through it."""

    async def test_denied_call_is_a_tool_error_with_the_scope_message(self):
        server = build_server()
        with (
            _Bound(_principal([SEARCH_READ])),
            patch("juddges_mcp.tools.judgment.get_vector_db") as db,
            pytest.raises(ToolError, match="judgments:read"),
        ):
            await server.call_tool("get_extracted_fields", {"id": "j-1"})
        db.assert_not_called()

    async def test_allowed_call_reaches_the_tool_body(self):
        from app.models import SearchChunksResponse

        seen: dict[str, Any] = {}

        async def fake_search(request):
            seen["query"] = request.query
            return SearchChunksResponse(
                chunks=[], documents=[], total_chunks=0, unique_documents=0
            )

        server = build_server()
        with (
            _Bound(_principal([SEARCH_READ])),
            patch("juddges_mcp.tools.search.run_document_search", new=fake_search),
        ):
            await server.call_tool("search_judgments", {"query": "zachowek"})
        assert seen["query"] == "zachowek"

    async def test_denial_is_recorded_as_a_usage_event(self, monkeypatch):
        events: list[dict[str, Any]] = []
        monkeypatch.setattr(
            usage,
            "emit_app_event_in_background",
            lambda name, **kw: events.append({"name": name, **kw}),
        )
        server = build_server()
        with _Bound(_principal([SEARCH_READ])), pytest.raises(ToolError):
            await server.call_tool("get_judgment", {"id": "j-1"})
        [event] = events
        assert event["properties"]["tool"] == "get_judgment"
        assert event["properties"]["outcome"] == "MissingScopeError"


@pytest.mark.unit
class TestExistingKeyCompatibility:
    """Keys minted before enforcement hold `{search:read}` only, until the
    backfill migration (20261215000001) adds `judgments:read`."""

    def _resolve(self, row_scopes: list[str]) -> AuthenticatedUser:
        from app.core import auth_mcp

        rows = MagicMock()
        rows.data = [
            {
                "id": "key-1",
                "user_id": "user-123",
                "scopes": row_scopes,
                "expires_at": None,
                "revoked_at": None,
                "last_used_at": None,
            }
        ]
        admin = MagicMock()
        admin.table.return_value.select.return_value.eq.return_value.execute.return_value = rows
        auth_mcp.clear_principal_cache()
        try:
            with patch(
                "app.core.auth_mcp.get_admin_supabase_client", return_value=admin
            ):
                user = auth_mcp.resolve_mcp_principal("jdg_mcp_existing")
        finally:
            auth_mcp.clear_principal_cache()
        assert user is not None
        return user

    def test_backfilled_legacy_key_can_call_every_tool(self):
        # What a pre-enforcement key looks like once the migration has run.
        user = self._resolve([SEARCH_READ, JUDGMENTS_READ])
        with _Bound(user):
            for tool in TOOL_SCOPES:
                check_tool_scope(tool)

    def test_unbackfilled_legacy_key_keeps_search(self):
        # Code deployed before the migration: search still works, judgment
        # reads fail closed with a clear error rather than leaking.
        user = self._resolve([SEARCH_READ])
        with _Bound(user):
            check_tool_scope("search_judgments")
            with pytest.raises(MissingScopeError):
                check_tool_scope("get_judgment")


@pytest.mark.unit
class TestStdio:
    """stdio binds the principal for the process and runs the same server, so
    the same `scoped` wrapper enforces; main() also warns about gaps."""

    def _main(self, monkeypatch, principal):
        from juddges_mcp.stdio import main
        from loguru import logger

        monkeypatch.setenv("JUDDGES_MCP_KEY", "jdg_mcp_good")
        messages: list[str] = []
        sink = logger.add(messages.append, format="{message}")
        bound: list[Any] = []
        try:
            with (
                patch(
                    "juddges_mcp.stdio.resolve_mcp_principal", return_value=principal
                ),
                patch("juddges_mcp.stdio.build_server"),
                patch("juddges_mcp.stdio.set_principal", bound.append),
            ):
                main()
        finally:
            logger.remove(sink)
        return messages, bound

    def test_partial_key_warns_naming_the_denied_tools(self, monkeypatch):
        messages, _ = self._main(monkeypatch, _principal([SEARCH_READ]))
        warning = next(m for m in messages if "lacks the scope" in m)
        assert "get_judgment" in warning
        assert "get_extracted_fields" in warning
        assert "search_judgments" not in warning

    def test_full_key_does_not_warn(self, monkeypatch):
        messages, _ = self._main(monkeypatch, _principal(list(DEFAULT_KEY_SCOPES)))
        assert not any("lacks the scope" in m for m in messages)

    async def test_stdio_style_binding_is_enforced_per_call(self):
        """Mirror stdio: one binding, then calls through the built server."""
        server = build_server()
        with (
            _Bound(_principal([JUDGMENTS_READ])),
            pytest.raises(ToolError, match="search:read"),
        ):
            await server.call_tool("search_judgments", {"query": "q"})


@pytest.mark.unit
def test_module_exports_are_stable():
    """Later wave-3 streams import these names; renaming one is a break."""
    for name in (
        "SEARCH_READ",
        "JUDGMENTS_READ",
        "KNOWN_SCOPES",
        "DEFAULT_KEY_SCOPES",
        "TOOL_SCOPES",
        "MissingScopeError",
        "required_scope",
        "normalize_scopes",
        "principal_scopes",
        "check_tool_scope",
        "scoped",
    ):
        assert hasattr(scopes, name), name
