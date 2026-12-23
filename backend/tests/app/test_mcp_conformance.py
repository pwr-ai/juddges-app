"""MCP conformance and contract tests, driven by the SDK's own client.

Unlike test_mcp_http_transport.py, which posts hand-written JSON-RPC, every
test here speaks MCP through `mcp.ClientSession`, the client real integrators
use, so a server change that breaks the protocol for them fails here:

- HTTP: the production FastAPI `app`, with `/mcp` mounted after the router
  loop exactly as deployed, served in-process over `httpx.ASGITransport` to
  the SDK's streamable-HTTP client. Only the key resolver and the search
  function are mocked.
- stdio: the stdio entrypoint spawned as a subprocess
  (`tests/app/_mcp_stdio_server.py`) with the same boundaries mocked, driven
  by the SDK's stdio client.

`tools/list` is checked against docs/reference/mcp-tools.md (names, titles,
arguments, annotations, scopes, structured result fields), so the reference
cannot drift from what clients are served.

No live service is needed; these run in the "Backend Unit Tests" check.
"""

from __future__ import annotations

import json
import os
import sys
from contextlib import asynccontextmanager
from pathlib import Path
from typing import TYPE_CHECKING, Any
from unittest.mock import patch

import anyio
import httpx
import pytest
from juddges_mcp.http import mcp_mount
from juddges_mcp.scopes import JUDGMENTS_READ, SEARCH_READ, TOOL_SCOPES
from juddges_mcp.server import INSTRUCTIONS, TOOLS
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from mcp.client.streamable_http import streamable_http_client
from mcp.types import (
    LATEST_PROTOCOL_VERSION,
    CallToolResult,
    InitializeResult,
    Tool,
)

from app.server import app as real_app
from tests.app._mcp_conformance import (
    GOOD_KEY,
    HIT_ID,
    documented_citation_fields,
    fake_search,
    parse_reference_doc,
    resolver_for,
)
from tests.app._mcp_stdio_server import SCOPES_ENV_VAR

if TYPE_CHECKING:
    from collections.abc import AsyncIterator

BASE_URL = "http://testserver"
MCP_URL = f"{BASE_URL}/mcp"
ALL_SCOPES = [SEARCH_READ, JUDGMENTS_READ]
# Generous: the first call in a process builds the app; a hang must still fail.
STEP_TIMEOUT_S = 30
STDIO_TIMEOUT_S = 120
BACKEND_DIR = Path(__file__).resolve().parents[2]

# Documented argument type -> JSON Schema type in the advertised inputSchema.
_DOC_TYPES = {"string": "string", "integer": "integer", "boolean": "boolean"}


# --- fixtures -----------------------------------------------------------------


@pytest.fixture(autouse=True)
def _fresh_sse_exit_event():
    """sse-starlette binds one process-global exit Event to the first loop that
    serves SSE; each test runs on its own loop. See test_mcp_http_transport."""
    from sse_starlette.sse import AppStatus

    AppStatus.should_exit_event = None
    yield
    AppStatus.should_exit_event = None


@pytest.fixture(autouse=True)
def _isolated_side_effects():
    """Fresh in-memory rate limiters, and no key-use or analytics writes."""
    from limits.storage import MemoryStorage
    from limits.strategies import MovingWindowRateLimiter

    from app.mcp_rate_limit import MCP_AUTH_FAIL_BUDGET, MCP_KEY_BUDGET

    with (
        patch.object(
            MCP_KEY_BUDGET, "limiter", MovingWindowRateLimiter(MemoryStorage())
        ),
        patch.object(
            MCP_AUTH_FAIL_BUDGET, "limiter", MovingWindowRateLimiter(MemoryStorage())
        ),
        patch(
            "app.rate_limiter._fallback_limiter",
            MovingWindowRateLimiter(MemoryStorage()),
        ),
        patch("juddges_mcp.http.touch_key"),
        patch("juddges_mcp.usage.emit_app_event_in_background"),
    ):
        yield


@asynccontextmanager
async def _mcp_running() -> AsyncIterator[None]:
    """Run the production mount's session manager, as the app lifespan does.

    httpx.ASGITransport sends no lifespan events, so the app's own lifespan
    (Supabase, Meilisearch, ...) never starts; only the MCP part is entered.
    """
    async with mcp_mount.lifespan():
        yield


@asynccontextmanager
async def http_session(
    key: str | None = GOOD_KEY, scopes: list[str] | None = None
) -> AsyncIterator[tuple[ClientSession, InitializeResult]]:
    """An initialized SDK client session against the production app's /mcp."""
    headers = {"Authorization": f"Bearer {key}"} if key else {}
    resolver = resolver_for(ALL_SCOPES if scopes is None else scopes)
    with (
        patch("juddges_mcp.http.resolve_mcp_principal", side_effect=resolver),
        patch("juddges_mcp.tools.search.run_document_search", new=fake_search),
    ):
        async with (
            _mcp_running(),
            httpx.AsyncClient(
                transport=httpx.ASGITransport(app=real_app),
                base_url=BASE_URL,
                headers=headers,
            ) as client,
            streamable_http_client(MCP_URL, http_client=client) as (read, write, _),
            ClientSession(read, write) as session,
        ):
            with anyio.fail_after(STEP_TIMEOUT_S):
                init = await session.initialize()
            yield session, init


def _stdio_params(scopes: list[str]) -> StdioServerParameters:
    env = dict(os.environ)
    env["JUDDGES_MCP_KEY"] = GOOD_KEY
    env[SCOPES_ENV_VAR] = ",".join(scopes)
    return StdioServerParameters(
        command=sys.executable,
        args=["-m", "tests.app._mcp_stdio_server"],
        env=env,
        cwd=str(BACKEND_DIR),
    )


# --- helpers ------------------------------------------------------------------


def _json_types(schema: dict[str, Any]) -> set[str]:
    """Non-null JSON types a property accepts (`type` or `anyOf`)."""
    if "type" in schema:
        types = schema["type"]
        found = {types} if isinstance(types, str) else set(types)
    else:
        found = {t for option in schema.get("anyOf", []) for t in _json_types(option)}
    return found - {"null"}


def _resolve_ref(schema: dict[str, Any], node: dict[str, Any]) -> dict[str, Any]:
    ref = node.get("$ref")
    if not ref:
        return node
    return schema["$defs"][ref.rsplit("/", 1)[-1]]


def _output_fields(tool: Tool) -> tuple[str, ...]:
    """Top-level fields of one structured result (one hit, for lists)."""
    schema = tool.outputSchema
    assert schema is not None, f"{tool.name} advertises no outputSchema"
    properties = schema["properties"]
    if set(properties) == {"result"} and properties["result"].get("type") == "array":
        item = _resolve_ref(schema, properties["result"]["items"])
        return tuple(item["properties"])
    return tuple(properties)


def _returns_list(tool: Tool) -> bool:
    """True when the structured result is a wrapped list (`{"result": [...]}`)."""
    properties = (tool.outputSchema or {}).get("properties", {})
    return set(properties) == {"result"} and (
        properties["result"].get("type") == "array"
    )


def _tool_error_text(result: CallToolResult) -> str:
    assert result.isError is True, result
    assert result.structuredContent is None, result
    return result.content[0].text  # type: ignore[union-attr]


def _assert_search_result(result: CallToolResult) -> None:
    """A successful search carries both the legacy text and structured content."""
    assert result.isError is False, result
    assert result.structuredContent is not None
    hits = result.structuredContent["result"]
    assert [hit["id"] for hit in hits] == [HIT_ID]
    assert hits[0]["court"] == "Sąd Najwyższy"
    assert hits[0]["snippet_source"] == "summary"
    assert "<mark>" not in hits[0]["snippet"]
    # Backwards compatibility: pre-2025-06-18 clients read only the text
    # content, one JSON text block per hit, equal to the structured hit.
    assert [json.loads(block.text) for block in result.content] == hits  # type: ignore[union-attr]


# --- the reference doc --------------------------------------------------------


@pytest.fixture(scope="module")
def reference() -> dict[str, Any]:
    return parse_reference_doc()


@pytest.mark.unit
class TestReferenceDocParses:
    """Guards the parser, so a reworded doc cannot make the contract vacuous."""

    def test_every_registered_tool_has_a_section_and_a_summary_row(self, reference):
        names = {spec.name for spec in TOOLS}
        assert set(reference["tools"]) == names
        assert set(reference["summary"]) == names
        for tool in reference["tools"].values():
            assert tool.arguments, f"no argument table parsed for {tool.name}"
            assert tool.fields, f"no field table parsed for {tool.name}"

    def test_the_documented_protocol_is_the_sdk_latest(self, reference):
        assert reference["protocol"] == LATEST_PROTOCOL_VERSION


# --- HTTP ---------------------------------------------------------------------


@pytest.mark.unit
class TestHttpConformance:
    async def test_initialize_handshake(self):
        async with http_session() as (_, init):
            pass
        assert init.protocolVersion == LATEST_PROTOCOL_VERSION
        assert init.serverInfo.name == "juddges"
        assert init.instructions == INSTRUCTIONS
        assert init.capabilities.tools is not None

    async def test_ping(self):
        async with http_session() as (session, _):
            with anyio.fail_after(STEP_TIMEOUT_S):
                await session.send_ping()

    async def test_tools_list_matches_the_reference_doc(self, reference):
        async with http_session() as (session, _):
            with anyio.fail_after(STEP_TIMEOUT_S):
                listed = (await session.list_tools()).tools
        _assert_tools_match_reference(listed, reference)

    async def test_search_call_returns_structured_and_text_content(self):
        async with http_session() as (session, _):
            with anyio.fail_after(STEP_TIMEOUT_S):
                result = await session.call_tool(
                    "search_judgments", {"query": "zachowek", "limit": 3}
                )
        _assert_search_result(result)

    async def test_invalid_arguments_are_a_tool_error(self):
        async with http_session() as (session, _):
            with anyio.fail_after(STEP_TIMEOUT_S):
                result = await session.call_tool(
                    "search_judgments", {"query": "zachowek", "limit": 99}
                )
        assert "limit must be between 1 and 25" in _tool_error_text(result)

    async def test_scope_denial_is_a_tool_error(self):
        async with http_session(scopes=[SEARCH_READ]) as (session, _):
            with (
                patch("juddges_mcp.tools.judgment.get_vector_db") as db,
                anyio.fail_after(STEP_TIMEOUT_S),
            ):
                result = await session.call_tool("get_judgment", {"id": "j-1"})
        text = _tool_error_text(result)
        assert "'judgments:read' scope required by get_judgment" in text
        db.assert_not_called()

    async def test_get_judgment_structured_content_matches_its_schema(self):
        row = {
            "id": "j-1",
            "court_name": "Sąd Najwyższy",
            "case_number": "III CZP 1/20",
            "decision_date": "2020-05-04",
            "jurisdiction": "PL",
            "source_url": "https://example.test/j-1",
            "full_text": "Sąd Najwyższy postanowił...",
        }

        async def get_document_by_id(_id):
            return row

        async with http_session() as (session, _):
            with (
                patch("juddges_mcp.tools.judgment.get_vector_db") as db,
                patch("juddges_mcp.tools.judgment.AuditService.log_document_access"),
                anyio.fail_after(STEP_TIMEOUT_S),
            ):
                db.return_value.get_document_by_id = get_document_by_id
                tools = {t.name: t for t in (await session.list_tools()).tools}
                result = await session.call_tool("get_judgment", {"id": "j-1"})

        assert result.isError is False, result
        structured = result.structuredContent
        assert structured is not None
        assert set(structured) == set(_output_fields(tools["get_judgment"]))
        assert structured["text"] == row["full_text"]
        assert structured["generated"] is False
        # The legacy text block is the same object, serialized.
        assert json.loads(result.content[0].text) == structured  # type: ignore[union-attr]

    async def test_case_number_lookup_structured_content_matches_its_schema(self):
        row = {
            "id": "j-1",
            "case_number": "II AKa 123/19",
            "jurisdiction": "PL",
            "court_name": "Sąd Apelacyjny w Krakowie",
            "decision_date": "2019-11-05",
            "title": "Wyrok",
            "decision_type": "Judgment",
            "source_url": "https://example.test/j-1",
        }

        async def find_documents_by_case_number(*_args, **_kwargs):
            return [row]

        async with http_session() as (session, _):
            with (
                patch("juddges_mcp.tools.related.get_vector_db") as db,
                anyio.fail_after(STEP_TIMEOUT_S),
            ):
                db.return_value.find_documents_by_case_number = (
                    find_documents_by_case_number
                )
                tools = {t.name: t for t in (await session.list_tools()).tools}
                result = await session.call_tool(
                    "get_judgment_by_case_number", {"case_number": "II AKa 123/19"}
                )

        assert result.isError is False, result
        matches = result.structuredContent["result"]  # type: ignore[index]
        assert [m["id"] for m in matches] == ["j-1"]
        assert set(matches[0]) == set(
            _output_fields(tools["get_judgment_by_case_number"])
        )
        assert [json.loads(b.text) for b in result.content] == matches  # type: ignore[union-attr]

    async def test_similar_judgments_scope_and_structured_content(self):
        from app.models import SimilarDocumentResult, SimilarDocumentsResponse

        async def similar(document_id, top_k):
            return SimilarDocumentsResponse(
                query_document_id=document_id,
                similar_documents=[
                    SimilarDocumentResult(
                        document_id="j-2",
                        db_id="j-2",
                        similarity_score=0.83,
                        document_number="I ACa 1/21",
                        country="PL",
                    )
                ],
                total_found=1,
            )

        async def get_documents_by_ids(_ids, include_full_text=True):
            return [{"id": "j-2", "court_name": "SA", "summary": "Streszczenie"}]

        # A judgments:read-only key cannot find similar judgments: it is a
        # search:read tool.
        async with http_session(scopes=[JUDGMENTS_READ]) as (session, _):
            with anyio.fail_after(STEP_TIMEOUT_S):
                denied = await session.call_tool(
                    "find_similar_judgments", {"id": "j-1"}
                )
        assert "'search:read' scope required by find_similar_judgments" in (
            _tool_error_text(denied)
        )

        async with http_session() as (session, _):
            with (
                patch("juddges_mcp.tools.related.get_similar_to_document", similar),
                patch("juddges_mcp.tools.related.get_vector_db") as db,
                anyio.fail_after(STEP_TIMEOUT_S),
            ):
                db.return_value.get_documents_by_ids = get_documents_by_ids
                result = await session.call_tool(
                    "find_similar_judgments", {"id": "j-1", "limit": 5}
                )

        assert result.isError is False, result
        hits = result.structuredContent["result"]  # type: ignore[index]
        assert [(h["id"], h["court"], h["snippet_source"]) for h in hits] == [
            ("j-2", "SA", "summary")
        ]

    async def test_missing_key_is_401_at_http_level(self):
        async with (
            _mcp_running(),
            httpx.AsyncClient(
                transport=httpx.ASGITransport(app=real_app), base_url=BASE_URL
            ) as client,
        ):
            response = await client.post(
                "/mcp/",
                json={"jsonrpc": "2.0", "id": 1, "method": "ping"},
                headers={"Accept": "application/json, text/event-stream"},
            )
        assert response.status_code == 401
        assert response.headers["WWW-Authenticate"] == "Bearer"

    @pytest.mark.parametrize("key", ["jdg_mcp_revoked", "not-an-mcp-key", None])
    async def test_sdk_client_with_a_bad_key_fails_with_401(self, key):
        """The SDK client surfaces the transport's 401; initialize never succeeds."""
        with pytest.raises(BaseException) as caught:
            async with http_session(key=key):
                pytest.fail("initialize succeeded with a bad key")
        assert _status_codes(caught.value) == {401}


def _status_codes(exc: BaseException) -> set[int]:
    """HTTP status codes of every HTTPStatusError nested in `exc`."""
    if isinstance(exc, httpx.HTTPStatusError):
        return {exc.response.status_code}
    if isinstance(exc, BaseExceptionGroup):
        return {code for inner in exc.exceptions for code in _status_codes(inner)}
    return set()


def _assert_tools_match_reference(listed: list[Tool], reference: dict[str, Any]):
    """The served tool list equals the documented one, field by field."""
    documented = reference["tools"]
    summary = reference["summary"]
    citation = documented_citation_fields(documented)

    assert [t.name for t in listed] == [spec.name for spec in TOOLS]
    assert {t.name for t in listed} == set(documented) == set(TOOL_SCOPES)

    for tool in listed:
        doc = documented[tool.name]
        row = summary[tool.name]
        annotations = tool.annotations
        assert annotations is not None, f"{tool.name} has no annotations"

        # Display name and annotation hints.
        assert tool.title == row["Title"] == annotations.title
        for hint in (
            "readOnlyHint",
            "destructiveHint",
            "idempotentHint",
            "openWorldHint",
        ):
            served = getattr(annotations, hint)
            assert served is not None, f"{tool.name}.{hint} is unset"
            assert json.dumps(served) == row[hint], (tool.name, hint)
        assert row["Scope"] == TOOL_SCOPES[tool.name]
        # Every current tool is a pure read; a write tool must change this
        # test on purpose (and the scope model, see CLAUDE.md).
        assert annotations.readOnlyHint is True

        # Arguments: names, types and required-ness.
        properties = tool.inputSchema["properties"]
        assert set(properties) == set(doc.arguments), tool.name
        assert set(tool.inputSchema.get("required", [])) == {
            name for name, (_, required) in doc.arguments.items() if required
        }, tool.name
        for name, (doc_type, _) in doc.arguments.items():
            assert _json_types(properties[name]) == {_DOC_TYPES[doc_type]}, (
                tool.name,
                name,
            )

        # Structured result fields. A tool returning a list documents every
        # item field in its `| Field |` table; a tool returning one judgment
        # object names the shared citation fields in prose ("the citation
        # fields ... plus") and tables only what it adds.
        expected_fields = doc.fields if _returns_list(tool) else citation + doc.fields
        assert set(_output_fields(tool)) == set(expected_fields), tool.name


# --- stdio --------------------------------------------------------------------


@asynccontextmanager
async def stdio_session(
    scopes: list[str],
) -> AsyncIterator[tuple[ClientSession, InitializeResult]]:
    async with (
        stdio_client(_stdio_params(scopes)) as (read, write),
        ClientSession(read, write) as session,
    ):
        with anyio.fail_after(STDIO_TIMEOUT_S):
            init = await session.initialize()
        yield session, init


@pytest.mark.unit
class TestStdioConformance:
    async def test_the_spawned_stdio_server_speaks_the_same_contract(self, reference):
        """One subprocess (startup costs seconds): handshake, list, call, denial.

        The key holds search:read only, so the same session shows a call that
        succeeds and a scope denial surfacing as a tool error.
        """
        async with stdio_session([SEARCH_READ]) as (session, init):
            with anyio.fail_after(STEP_TIMEOUT_S):
                listed = (await session.list_tools()).tools
                search = await session.call_tool(
                    "search_judgments", {"query": "zachowek"}
                )
                denied = await session.call_tool("get_judgment", {"id": "j-1"})

        assert init.protocolVersion == LATEST_PROTOCOL_VERSION
        assert init.serverInfo.name == "juddges"
        _assert_tools_match_reference(listed, reference)
        _assert_search_result(search)
        assert "'judgments:read' scope required by get_judgment" in _tool_error_text(
            denied
        )


# --- registry invariants (no transport) -----------------------------------------


@pytest.mark.unit
class TestToolRegistry:
    def test_every_registered_tool_has_a_scope(self):
        assert {spec.name for spec in TOOLS} == set(TOOL_SCOPES)

    def test_titles_are_unique(self):
        titles = [spec.title for spec in TOOLS]
        assert len(titles) == len(set(titles))

    def test_a_spec_without_a_title_is_rejected(self):
        from juddges_mcp.server import ToolSpec
        from mcp.types import ToolAnnotations

        async def nameless() -> dict:
            return {}

        with pytest.raises(ValueError, match=r"annotations\.title"):
            ToolSpec(nameless, ToolAnnotations(readOnlyHint=True))


# --- the operator smoke script ------------------------------------------------


def _load_smoke_module():
    import importlib.util

    path = BACKEND_DIR / "scripts" / "mcp_smoke.py"
    spec = importlib.util.spec_from_file_location("mcp_smoke", path)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    # @dataclass resolves its module through sys.modules while executing.
    sys.modules["mcp_smoke"] = module
    spec.loader.exec_module(module)
    return module


@pytest.mark.unit
class TestSmokeScript:
    """scripts/mcp_smoke.py, run against the in-process production app."""

    async def _run(self, key: str, scopes: list[str]):
        smoke = _load_smoke_module()
        with (
            patch(
                "juddges_mcp.http.resolve_mcp_principal",
                side_effect=resolver_for(scopes),
            ),
            patch("juddges_mcp.tools.search.run_document_search", new=fake_search),
        ):
            async with _mcp_running():
                return await smoke.run_smoke(
                    MCP_URL, key, transport=httpx.ASGITransport(app=real_app)
                )

    async def test_every_check_passes_against_a_healthy_server(self):
        checks = await self._run(GOOD_KEY, ALL_SCOPES)
        assert [(c.name, c.ok) for c in checks] == [
            ("no key is refused", True),
            ("initialize", True),
            ("tools/list", True),
            ("search_judgments", True),
        ], checks
        assert LATEST_PROTOCOL_VERSION in checks[1].detail

    async def test_a_bad_key_is_reported_not_raised(self):
        checks = await self._run("jdg_mcp_revoked", ALL_SCOPES)
        assert checks[0].ok is True
        assert checks[-1].ok is False
        assert "HTTP 401" in checks[-1].detail

    async def test_a_key_without_search_scope_fails_the_search_check(self):
        checks = await self._run(GOOD_KEY, [JUDGMENTS_READ])
        search = checks[-1]
        assert search.name == "search_judgments"
        assert search.ok is False
        assert "search:read" in search.detail

    def test_no_url_is_a_usage_error(self, monkeypatch):
        smoke = _load_smoke_module()
        monkeypatch.delenv(smoke.URL_ENV_VAR, raising=False)
        assert smoke.main([]) == smoke.EXIT_USAGE
