"""Shared fixtures for the MCP conformance tests (HTTP and stdio).

Imported by `test_mcp_conformance.py` in-process and by `_mcp_stdio_server.py`
in the spawned stdio subprocess, so both transports see the same fake corpus.
Everything here is mocked at the boundary: the key resolver and the search
function. The MCP server, its wrappers (scope, usage) and the tools run for
real.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from types import SimpleNamespace
from typing import Any

from juddges_search.models import DocumentChunk, DocumentType, LegalDocument

from app.models import SearchChunksRequest, SearchChunksResponse

GOOD_KEY = "jdg_mcp_conformance_good"
"""The only key the mocked resolver accepts."""

PRINCIPAL_ID = "user-conformance"
KEY_ID = "key-conformance"

HIT_ID = "doc-conformance-1"

REFERENCE_DOC = (
    Path(__file__).resolve().parents[3] / "docs" / "reference" / "mcp-tools.md"
)


def make_principal(scopes: list[str]) -> SimpleNamespace:
    """A resolved MCP principal holding `scopes`.

    A plain namespace, not a MagicMock: an unset attribute must raise rather
    than conjure a truthy mock, or the fail-closed scope check is not tested.
    `mcp_last_used_at` far in the future means "used just now", so the
    transport never schedules a last_used_at write.
    """
    return SimpleNamespace(
        id=PRINCIPAL_ID,
        mcp_key_id=KEY_ID,
        mcp_scopes=list(scopes),
        mcp_last_used_at="2999-01-01T00:00:00+00:00",
    )


def resolver_for(scopes: list[str]):
    """A stand-in for `resolve_mcp_principal`: GOOD_KEY resolves, nothing else."""
    principal = make_principal(scopes)

    def resolve(credential: str) -> SimpleNamespace | None:
        return principal if credential == GOOD_KEY else None

    return resolve


async def fake_search(request: SearchChunksRequest) -> SearchChunksResponse:
    """A stand-in for `run_document_search` returning one ranked hit."""
    chunk = DocumentChunk(
        document_id=HIT_ID,
        chunk_id=1,
        chunk_text=f"<mark>{request.query}</mark> należy się zstępnym",
        chunk_type="summary",
        combined_score=0.9,
    )
    document = LegalDocument(
        document_id=HIT_ID,
        document_type=DocumentType.JUDGMENT,
        country="PL",
        full_text="Pełny tekst orzeczenia.",
        court_name="Sąd Najwyższy",
        document_number="III CZP 1/20",
        date_issued=datetime(2020, 5, 4, 12, 0),
        source_url="https://example.test/doc-conformance-1",
    )
    return SearchChunksResponse(
        chunks=[chunk], documents=[document], total_chunks=1, unique_documents=1
    )


# --- docs/reference/mcp-tools.md parsing -------------------------------------

_TOOL_HEADING = re.compile(r"^## `(?P<name>[a-z_]+)`\s*$")
_CODE = re.compile(r"`([^`]+)`")


@dataclass(frozen=True)
class DocumentedTool:
    """What the reference doc promises about one tool."""

    name: str
    arguments: dict[str, tuple[str, bool]]
    """argument -> (documented type, required)."""
    fields: tuple[str, ...]
    """Field names from the section's `| Field |` tables, in order."""
    body: str


def _tables(lines: list[str]) -> list[list[list[str]]]:
    """Every markdown table in `lines`, as rows of stripped cells (no divider)."""
    tables: list[list[list[str]]] = []
    current: list[list[str]] = []
    for line in [*lines, ""]:
        if line.startswith("|"):
            cells = [cell.strip() for cell in line.strip().strip("|").split("|")]
            if not all(set(cell) <= {"-", ":"} for cell in cells):
                current.append(cells)
        elif current:
            tables.append(current)
            current = []
    return tables


def _unquote(cell: str) -> str:
    match = _CODE.fullmatch(cell)
    return match.group(1) if match else cell


def parse_reference_doc(text: str | None = None) -> dict[str, Any]:
    """Parse the reference doc into what the conformance tests compare.

    Returns `protocol` (the documented protocol revision), `summary`
    (tool -> row of the "Tool summary" table, keyed by header) and `tools`
    (tool -> DocumentedTool).
    """
    text = text if text is not None else REFERENCE_DOC.read_text(encoding="utf-8")
    lines = text.splitlines()

    protocol_match = re.search(r"Protocol revision: `([0-9-]+)`", text)
    protocol = protocol_match.group(1) if protocol_match else None

    summary: dict[str, dict[str, str]] = {}
    for table in _tables(lines):
        header = table[0]
        if header[0] == "Tool" and "Title" in header:
            for row in table[1:]:
                summary[_unquote(row[0])] = {
                    key: _unquote(value) for key, value in zip(header, row, strict=True)
                }

    sections: dict[str, list[str]] = {}
    current_name: str | None = None
    for line in lines:
        heading = _TOOL_HEADING.match(line)
        if heading:
            current_name = heading.group("name")
            sections[current_name] = []
        elif line.startswith("## "):
            current_name = None
        elif current_name is not None:
            sections[current_name].append(line)

    tools: dict[str, DocumentedTool] = {}
    for name, body in sections.items():
        arguments: dict[str, tuple[str, bool]] = {}
        fields: list[str] = []
        for table in _tables(body):
            header = table[0]
            if header[0] == "Argument":
                for row in table[1:]:
                    arguments[_unquote(row[0])] = (row[1], row[2] == "required")
            elif header[0] == "Field":
                fields.extend(_unquote(row[0]) for row in table[1:])
        tools[name] = DocumentedTool(
            name=name,
            arguments=arguments,
            fields=tuple(fields),
            body="\n".join(body),
        )
    return {"protocol": protocol, "summary": summary, "tools": tools}


def documented_citation_fields(tools: dict[str, DocumentedTool]) -> tuple[str, ...]:
    """The citation fields `get_judgment` names in prose, in order."""
    match = re.search(
        r"citation fields ((?:`[a-z_]+`(?:, | and |, and )?)+)",
        tools["get_judgment"].body,
    )
    assert match, "get_judgment section no longer lists its citation fields"
    return tuple(_CODE.findall(match.group(1)))
