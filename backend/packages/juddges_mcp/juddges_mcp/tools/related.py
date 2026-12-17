"""The find_similar_judgments and get_judgment_by_case_number MCP tools.

Both return citations, never a judgment's body, and both read the curated
corpus (the Supabase `judgments` table) that the other tools read, so every id
they return works with `get_judgment` / `get_extracted_fields`:

- `find_similar_judgments` reuses the `GET /documents/{id}/similar` service
  (`app.judgments_pkg.similarity.get_similar_to_document`): the seed's stored
  pgvector embedding against `search_judgments_by_embedding`. Its hits have
  the `search_judgments` hit shape (`JudgmentHit`), so an agent handles one
  list type.
- `get_judgment_by_case_number` is an exact docket lookup on
  `judgments.case_number` (`SupabaseVectorDB.find_documents_by_case_number`).
  It is deliberately not fuzzy: a near match on a docket is a different case.

Neither reaches the full corpus (Weaviate, `/search/v2`): that index has no
pgvector embedding per judgment and no MCP surface yet.
"""

import re
from typing import Any

from fastapi import HTTPException
from juddges_search.db.supabase_db import get_vector_db
from loguru import logger
from pydantic import BaseModel, Field

from app.judgments_pkg.similarity import get_similar_to_document
from juddges_mcp.principal import get_principal
from juddges_mcp.tools.judgment import JudgmentNotFoundError, _iso_date, _validate_id
from juddges_mcp.tools.search import (
    SNIPPET_CHARS,
    JudgmentHit,
    SnippetSource,
    ToolInputError,
    _normalise_court,
    _normalise_jurisdiction,
    _validate_limit,
)

DEFAULT_SIMILAR_LIMIT = 10
DEFAULT_CASE_NUMBER_LIMIT = 10
MAX_CASE_NUMBER_CHARS = 100

_WHITESPACE = re.compile(r"\s+")


class SimilarityUnavailableError(RuntimeError):
    """The similarity backend failed. Surfaces to the client as a tool error."""


class CaseNumberMatch(BaseModel):
    """One judgment filed under the requested docket."""

    id: str
    court: str | None = None
    case_number: str | None = None
    judgment_date: str | None = Field(default=None, description="ISO date.")
    jurisdiction: str | None = None
    url: str | None = Field(default=None, description="Source URL.")
    title: str | None = None
    decision_type: str | None = Field(
        default=None, description="For example 'Judgment', 'Order', 'Ruling'."
    )


# --- find_similar_judgments ---------------------------------------------------


def _similar_snippet(
    row: dict[str, Any] | None, title: str | None
) -> tuple[str, SnippetSource]:
    """The publisher summary when there is one, else the title, else nothing."""
    summary = (row or {}).get("summary")
    if summary:
        return str(summary)[:SNIPPET_CHARS], "summary"
    if title:
        return title[:SNIPPET_CHARS], "title"
    return "", "unknown"


async def _neighbours(document_id: str, limit: int):
    """Call the shared similarity service; map its HTTP errors to tool errors."""
    try:
        return await get_similar_to_document(document_id=document_id, top_k=limit)
    except HTTPException as e:
        if e.status_code == 404:
            raise JudgmentNotFoundError(f"No judgment with id {document_id!r}") from e
        if e.status_code == 400:
            raise ToolInputError(str(e.detail)) from e
        # The service already logged the cause; never echo database detail.
        raise SimilarityUnavailableError(
            "Similarity search failed. Try again later."
        ) from e


async def find_similar_judgments(
    id: str, limit: int = DEFAULT_SIMILAR_LIMIT
) -> list[JudgmentHit]:
    """Find judgments whose content is closest to one judgment you already have.

    Nearest neighbours by meaning (vector similarity on the stored embedding),
    across both jurisdictions: a Polish seed can return a UK judgment. The seed
    itself is never returned. Only neighbours above a minimum similarity are
    returned, so fewer than `limit` hits (or none) is a normal answer.

    Hits have the same shape as `search_judgments` hits. The snippet is the
    publisher summary (or the title when there is none), never the court's
    words; call `get_judgment(section="full_text")` for verbatim text.

    Args:
        id: The seed judgment id, as returned by `search_judgments`.
        limit: How many similar judgments to return (1-25).

    Returns:
        Hits in descending similarity; `score` is the cosine similarity (0-1).
    """
    principal = get_principal()
    document_id = _validate_id(id)
    limit = _validate_limit(limit)

    response = await _neighbours(document_id, limit)
    similar = response.similar_documents[:limit]

    # The vector RPC returns a slim row without the court or the source URL.
    # One batched read adds them (and the summary for the snippet); if it
    # fails the hits still come back, just with those fields null.
    rows: dict[str, dict[str, Any]] = {}
    if similar:
        fetched = await get_vector_db().get_documents_by_ids(
            [s.document_id for s in similar], include_full_text=False
        )
        rows = {str(row.get("id")): row for row in fetched}

    hits: list[JudgmentHit] = []
    for item in similar:
        row = rows.get(item.document_id)
        snippet, source = _similar_snippet(row, item.title)
        hits.append(
            JudgmentHit(
                id=item.document_id,
                court=row.get("court_name") if row else None,
                case_number=item.document_number,
                judgment_date=_iso_date(item.date_issued),
                jurisdiction=item.country,
                url=row.get("source_url") if row else None,
                snippet=snippet,
                snippet_source=source,
                score=item.similarity_score,
            )
        )

    logger.info(
        f"MCP find_similar_judgments for {principal.id}: {document_id} "
        f"-> {len(hits)} hits"
    )
    return hits


# --- get_judgment_by_case_number ----------------------------------------------


def _normalise_case_number(value: Any) -> str:
    """Trim and collapse whitespace; leave case and punctuation alone.

    Dockets are compared exactly and case-sensitively ("II AKa 1/20" and
    "II AKA 1/20" differ), but a doubled or non-breaking space pasted from a
    PDF should not turn a real docket into a miss.
    """
    if not isinstance(value, str):
        raise ToolInputError("case_number must be a string")
    normalised = _WHITESPACE.sub(" ", value).strip()
    if not normalised:
        raise ToolInputError("case_number must not be empty")
    if len(normalised) > MAX_CASE_NUMBER_CHARS:
        raise ToolInputError(
            f"case_number must be at most {MAX_CASE_NUMBER_CHARS} characters"
        )
    return normalised


def _to_match(row: dict[str, Any]) -> CaseNumberMatch:
    return CaseNumberMatch(
        id=str(row.get("id")),
        court=row.get("court_name"),
        case_number=row.get("case_number"),
        judgment_date=_iso_date(row.get("decision_date")),
        jurisdiction=row.get("jurisdiction"),
        url=row.get("source_url"),
        title=row.get("title"),
        decision_type=row.get("decision_type"),
    )


async def get_judgment_by_case_number(
    case_number: str,
    court: str | None = None,
    jurisdiction: str | None = None,
    limit: int = DEFAULT_CASE_NUMBER_LIMIT,
) -> list[CaseNumberMatch]:
    """Look up judgments by their exact case number (docket / sygnatura).

    The match is exact and case-sensitive after whitespace is collapsed, so
    pass the docket as it is written (for example "II AKa 123/19" or
    "[2023] EWCA Crim 123" as stored). It is never fuzzy: a near match is a
    different case. One docket can name several judgments (Polish appellate
    dockets repeat across courts, and one case can have several decisions), so
    the result is a list, newest first; narrow it with `court` or
    `jurisdiction`. An empty list means no judgment in the corpus carries that
    exact docket; fall back to `search_judgments` with the docket as the query.

    Args:
        case_number: The docket, exactly as written (at most 100 characters).
        court: Restrict to one court name, exactly as a result returned it.
        jurisdiction: Restrict to one jurisdiction: "PL" or "UK".
        limit: How many judgments to return at most (1-25).

    Returns:
        Citations only. Pass an `id` to `get_judgment` for the text.
    """
    principal = get_principal()
    docket = _normalise_case_number(case_number)
    court = _normalise_court(court)
    jurisdiction = _normalise_jurisdiction(jurisdiction)
    limit = _validate_limit(limit)

    rows = await get_vector_db().find_documents_by_case_number(
        docket, court_name=court, jurisdiction=jurisdiction, limit=limit
    )

    logger.info(
        f"MCP get_judgment_by_case_number for {principal.id}: {docket!r} "
        f"-> {len(rows)} matches"
    )
    return [_to_match(row) for row in rows[:limit]]
