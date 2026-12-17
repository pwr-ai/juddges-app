"""Unit tests for the find_similar_judgments, get_judgment_by_case_number and
get_cited_legislation MCP tools, and the shared services they reuse.

Fixtures read only columns the production select-lists carry, so a test cannot
pass against a key the database never returns.
"""

from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi import HTTPException
from juddges_mcp.principal import (
    MissingPrincipalError,
    reset_principal,
    set_principal,
)
from juddges_mcp.tools import related
from juddges_mcp.tools.judgment import (
    MAX_CITED_LEGISLATION,
    JudgmentNotFoundError,
    get_cited_legislation,
)
from juddges_mcp.tools.related import (
    SimilarityUnavailableError,
    find_similar_judgments,
    get_judgment_by_case_number,
)
from juddges_mcp.tools.search import ToolInputError
from juddges_search.db.documents_db import (
    _JUDGMENT_CITATION_COLS,
    _JUDGMENT_COLS,
    _JUDGMENT_LIST_COLS,
    SupabaseVectorDB,
)

from app.models import SimilarDocumentResult, SimilarDocumentsResponse
from app.services.audit_service import AuditService


def _columns(projection: str) -> set[str]:
    return {c.strip() for c in projection.split(",")}


SEED = "11111111-1111-1111-1111-111111111111"
NEIGHBOUR_A = "22222222-2222-2222-2222-222222222222"
NEIGHBOUR_B = "33333333-3333-3333-3333-333333333333"

RELATED_DB = "juddges_mcp.tools.related.get_vector_db"
SIMILAR = "juddges_mcp.tools.related.get_similar_to_document"
JUDGMENT_DB = "juddges_mcp.tools.judgment.get_vector_db"


@pytest.fixture
def principal():
    token = set_principal(MagicMock(id="user-123"))
    try:
        yield
    finally:
        reset_principal(token)


@pytest.fixture
def audit():
    with patch.object(
        AuditService, "log_document_access", autospec=True, return_value="a-1"
    ) as log:
        yield log


# --- find_similar_judgments ---------------------------------------------------


def _similar(*items: SimilarDocumentResult) -> SimilarDocumentsResponse:
    return SimilarDocumentsResponse(
        query_document_id=SEED,
        similar_documents=list(items),
        total_found=len(items),
    )


def _item(doc_id: str, score: float, **extra) -> SimilarDocumentResult:
    return SimilarDocumentResult(
        document_id=doc_id,
        db_id=doc_id,
        similarity_score=score,
        title=extra.get("title"),
        document_type="judgment",
        date_issued=extra.get("date_issued", "2021-06-01"),
        document_number=extra.get("case_number", "I ACa 1/21"),
        country=extra.get("country", "PL"),
    )


def _list_row(doc_id: str, **overrides) -> dict:
    """A row from the list projection `get_documents_by_ids` returns."""
    invented = set(overrides) - _columns(_JUDGMENT_LIST_COLS)
    assert not invented, f"fixture invents columns: {invented}"
    row = {
        "id": doc_id,
        "court_name": "Sąd Apelacyjny w Krakowie",
        "source_url": f"https://example.test/{doc_id}",
        "summary": "Streszczenie wydawcy.",
    }
    row.update(overrides)
    return row


def _db_with_rows(rows: list[dict]) -> MagicMock:
    db = MagicMock()
    db.get_documents_by_ids = AsyncMock(return_value=rows)
    return db


@pytest.mark.unit
class TestFindSimilarJudgments:
    async def test_returns_hits_in_service_order_enriched_with_court(self, principal):
        response = _similar(
            _item(NEIGHBOUR_A, 0.91, title="A"), _item(NEIGHBOUR_B, 0.72)
        )
        db = _db_with_rows(
            # PostgREST order differs from rank order; the tool must keep rank.
            [_list_row(NEIGHBOUR_B, summary=None), _list_row(NEIGHBOUR_A)]
        )
        with (
            patch(SIMILAR, AsyncMock(return_value=response)) as service,
            patch(RELATED_DB, return_value=db),
        ):
            hits = await find_similar_judgments(id=SEED, limit=2)

        service.assert_awaited_once_with(document_id=SEED, top_k=2)
        db.get_documents_by_ids.assert_awaited_once_with(
            [NEIGHBOUR_A, NEIGHBOUR_B], include_full_text=False
        )
        assert [h.id for h in hits] == [NEIGHBOUR_A, NEIGHBOUR_B]
        first = hits[0]
        assert first.court == "Sąd Apelacyjny w Krakowie"
        assert first.case_number == "I ACa 1/21"
        assert first.judgment_date == "2021-06-01"
        assert first.jurisdiction == "PL"
        assert first.url == f"https://example.test/{NEIGHBOUR_A}"
        assert first.score == 0.91
        assert first.snippet == "Streszczenie wydawcy."
        assert first.snippet_source == "summary"

    async def test_snippet_falls_back_to_title_then_nothing(self, principal):
        response = _similar(
            _item(NEIGHBOUR_A, 0.9, title="Wyrok w sprawie X"),
            _item(NEIGHBOUR_B, 0.8, title=None),
        )
        db = _db_with_rows(
            [
                _list_row(NEIGHBOUR_A, summary=None),
                _list_row(NEIGHBOUR_B, summary=""),
            ]
        )
        with (
            patch(SIMILAR, AsyncMock(return_value=response)),
            patch(RELATED_DB, return_value=db),
        ):
            hits = await find_similar_judgments(id=SEED)

        assert (hits[0].snippet, hits[0].snippet_source) == (
            "Wyrok w sprawie X",
            "title",
        )
        assert (hits[1].snippet, hits[1].snippet_source) == ("", "unknown")
        # Never presented as the court's words.
        assert all(h.snippet_source != "judgment_text" for h in hits)

    async def test_summary_snippet_is_capped(self, principal):
        response = _similar(_item(NEIGHBOUR_A, 0.9))
        db = _db_with_rows([_list_row(NEIGHBOUR_A, summary="x" * 5000)])
        with (
            patch(SIMILAR, AsyncMock(return_value=response)),
            patch(RELATED_DB, return_value=db),
        ):
            hits = await find_similar_judgments(id=SEED)
        assert len(hits[0].snippet) == related.SNIPPET_CHARS

    async def test_enrichment_failure_still_returns_hits(self, principal):
        # get_documents_by_ids swallows its own errors into [].
        response = _similar(_item(NEIGHBOUR_A, 0.9, title="T"))
        with (
            patch(SIMILAR, AsyncMock(return_value=response)),
            patch(RELATED_DB, return_value=_db_with_rows([])),
        ):
            hits = await find_similar_judgments(id=SEED)
        assert [h.id for h in hits] == [NEIGHBOUR_A]
        assert hits[0].court is None and hits[0].url is None
        assert hits[0].snippet_source == "title"

    async def test_no_neighbours_skips_the_enrichment_read(self, principal):
        db = _db_with_rows([])
        with (
            patch(SIMILAR, AsyncMock(return_value=_similar())),
            patch(RELATED_DB, return_value=db),
        ):
            assert await find_similar_judgments(id=SEED) == []
        db.get_documents_by_ids.assert_not_called()

    @pytest.mark.parametrize(
        ("status", "detail", "error", "message"),
        [
            (404, "Document x not found", JudgmentNotFoundError, "No judgment with id"),
            (
                400,
                "Document has no content to generate embedding",
                ToolInputError,
                "no content to generate embedding",
            ),
            (
                500,
                "Error finding similar documents.",
                SimilarityUnavailableError,
                "Similarity search failed. Try again later.",
            ),
        ],
    )
    async def test_service_errors_become_tool_errors(
        self, principal, status, detail, error, message
    ):
        failing = AsyncMock(side_effect=HTTPException(status, detail=detail))
        with patch(SIMILAR, failing), pytest.raises(error, match=message):
            await find_similar_judgments(id=SEED)

    @pytest.mark.parametrize("limit", [0, 26, True, "5"])
    async def test_bad_limit_is_rejected_before_the_service(self, principal, limit):
        service = AsyncMock()
        with patch(SIMILAR, service), pytest.raises(ToolInputError, match="limit"):
            await find_similar_judgments(id=SEED, limit=limit)
        service.assert_not_called()

    @pytest.mark.parametrize("bad_id", ["", "a b", "../x", 5])
    async def test_bad_id_is_rejected_before_the_service(self, principal, bad_id):
        service = AsyncMock()
        with patch(SIMILAR, service), pytest.raises(ToolInputError):
            await find_similar_judgments(id=bad_id)
        service.assert_not_called()

    async def test_requires_a_principal(self):
        with pytest.raises(MissingPrincipalError):
            await find_similar_judgments(id=SEED)


@pytest.mark.unit
class TestSimilarityServiceExcludesTheSeed:
    """`get_similar_to_document`, shared by HTTP and MCP."""

    async def test_seed_given_by_source_id_is_not_its_own_neighbour(self):
        from app.judgments_pkg.similarity import get_similar_to_document

        db = MagicMock()
        db.get_document_by_id = AsyncMock(
            return_value={"id": SEED, "embedding": [0.1, 0.2]}
        )
        db.search_by_vector = AsyncMock(
            return_value=[
                {"document_id": SEED, "similarity": 1.0},
                {"document_id": NEIGHBOUR_A, "similarity": 0.8},
            ]
        )
        with patch("app.judgments_pkg.similarity.get_vector_db", return_value=db):
            response = await get_similar_to_document(
                document_id="pl-source-id-123", top_k=5
            )
        assert [d.document_id for d in response.similar_documents] == [NEIGHBOUR_A]


# --- get_judgment_by_case_number ----------------------------------------------


def _citation_row(doc_id: str, **overrides) -> dict:
    invented = set(overrides) - _columns(_JUDGMENT_CITATION_COLS)
    assert not invented, f"fixture invents columns: {invented}"
    row = {
        "id": doc_id,
        "case_number": "II AKa 123/19",
        "jurisdiction": "PL",
        "court_name": "Sąd Apelacyjny w Krakowie",
        "decision_date": "2019-11-05",
        "title": "Wyrok",
        "decision_type": "Judgment",
        "source_url": f"https://example.test/{doc_id}",
    }
    row.update(overrides)
    return row


def _db_finding(rows: list[dict]) -> MagicMock:
    db = MagicMock()
    db.find_documents_by_case_number = AsyncMock(return_value=rows)
    return db


@pytest.mark.unit
class TestGetJudgmentByCaseNumber:
    def test_citation_projection_is_slim_and_real(self):
        cols = _columns(_JUDGMENT_CITATION_COLS)
        assert cols <= _columns(_JUDGMENT_COLS)
        assert "full_text" not in cols
        assert "embedding" not in cols

    async def test_returns_every_match(self, principal):
        rows = [
            _citation_row(NEIGHBOUR_A),
            _citation_row(NEIGHBOUR_B, court_name="Sąd Apelacyjny w Gdańsku"),
        ]
        db = _db_finding(rows)
        with patch(RELATED_DB, return_value=db):
            matches = await get_judgment_by_case_number("II AKa 123/19")

        db.find_documents_by_case_number.assert_awaited_once_with(
            "II AKa 123/19", court_name=None, jurisdiction=None, limit=10
        )
        assert [m.id for m in matches] == [NEIGHBOUR_A, NEIGHBOUR_B]
        assert matches[0].model_dump() == {
            "id": NEIGHBOUR_A,
            "court": "Sąd Apelacyjny w Krakowie",
            "case_number": "II AKa 123/19",
            "judgment_date": "2019-11-05",
            "jurisdiction": "PL",
            "url": f"https://example.test/{NEIGHBOUR_A}",
            "title": "Wyrok",
            "decision_type": "Judgment",
        }

    async def test_whitespace_is_collapsed_but_case_is_kept(self, principal):
        db = _db_finding([])
        with patch(RELATED_DB, return_value=db):
            await get_judgment_by_case_number("  II\u00a0AKa   123/19\n")
        assert db.find_documents_by_case_number.await_args.args == ("II AKa 123/19",)

    async def test_filters_are_normalised_and_passed(self, principal):
        db = _db_finding([])
        with patch(RELATED_DB, return_value=db):
            await get_judgment_by_case_number(
                "II AKa 123/19",
                court="Sąd Apelacyjny w Krakowie",
                jurisdiction=" pl ",
                limit=3,
            )
        db.find_documents_by_case_number.assert_awaited_once_with(
            "II AKa 123/19",
            court_name="Sąd Apelacyjny w Krakowie",
            jurisdiction="PL",
            limit=3,
        )

    async def test_blank_filters_mean_no_filter(self, principal):
        db = _db_finding([])
        with patch(RELATED_DB, return_value=db):
            await get_judgment_by_case_number("X 1/20", court="  ", jurisdiction="")
        kwargs = db.find_documents_by_case_number.await_args.kwargs
        assert kwargs["court_name"] is None
        assert kwargs["jurisdiction"] is None

    async def test_no_match_is_an_empty_list(self, principal):
        with patch(RELATED_DB, return_value=_db_finding([])):
            assert await get_judgment_by_case_number("III CSK 999/99") == []

    async def test_database_error_is_not_an_empty_list(self, principal):
        db = MagicMock()
        db.find_documents_by_case_number = AsyncMock(side_effect=RuntimeError("down"))
        with patch(RELATED_DB, return_value=db), pytest.raises(RuntimeError):
            await get_judgment_by_case_number("III CSK 1/20")

    @pytest.mark.parametrize(
        ("kwargs", "message"),
        [
            ({"case_number": 123}, "case_number must be a string"),
            ({"case_number": "   "}, "case_number must not be empty"),
            ({"case_number": "x" * 101}, "at most 100 characters"),
            ({"case_number": "X 1/20", "court": 5}, "court must be a string"),
            ({"case_number": "X 1/20", "jurisdiction": 5}, "jurisdiction must be"),
            ({"case_number": "X 1/20", "limit": 0}, "limit must be between"),
            ({"case_number": "X 1/20", "limit": 26}, "limit must be between"),
        ],
    )
    async def test_invalid_arguments(self, principal, kwargs, message):
        db = _db_finding([])
        with (
            patch(RELATED_DB, return_value=db),
            pytest.raises(ToolInputError, match=message),
        ):
            await get_judgment_by_case_number(**kwargs)
        db.find_documents_by_case_number.assert_not_called()

    async def test_requires_a_principal(self):
        with pytest.raises(MissingPrincipalError):
            await get_judgment_by_case_number("X 1/20")


@pytest.mark.unit
class TestFindDocumentsByCaseNumberQuery:
    """SupabaseVectorDB.find_documents_by_case_number against a mock client."""

    def _db(self, rows):
        db = SupabaseVectorDB.__new__(SupabaseVectorDB)
        client = MagicMock()
        query = MagicMock()
        # Every builder method returns the same query, so any filter chain
        # reaches `execute`; the calls are asserted below.
        query.eq.return_value = query
        query.order.return_value = query
        query.limit.return_value = query
        query.execute.return_value = MagicMock(data=rows)
        client.table.return_value.select.return_value = query
        db.client = client
        return db, client, query

    async def test_exact_match_newest_first_with_limit(self):
        db, client, query = self._db([{"id": NEIGHBOUR_A}])
        rows = await db.find_documents_by_case_number("II AKa 123/19", limit=5)

        assert rows == [{"id": NEIGHBOUR_A}]
        client.table.assert_called_with("judgments")
        client.table.return_value.select.assert_called_with(_JUDGMENT_CITATION_COLS)
        query.eq.assert_called_once_with("case_number", "II AKa 123/19")
        query.order.assert_called_once_with(
            "decision_date", desc=True, nullsfirst=False
        )
        query.limit.assert_called_once_with(5)

    async def test_optional_filters_are_exact(self):
        db, _, query = self._db([])
        await db.find_documents_by_case_number(
            "II AKa 123/19", court_name="Sąd X", jurisdiction="PL"
        )
        assert [c.args for c in query.eq.call_args_list] == [
            ("case_number", "II AKa 123/19"),
            ("court_name", "Sąd X"),
            ("jurisdiction", "PL"),
        ]

    async def test_errors_propagate(self):
        db = SupabaseVectorDB.__new__(SupabaseVectorDB)
        db.client = MagicMock()
        db.client.table.side_effect = RuntimeError("boom")
        with pytest.raises(RuntimeError):
            await db.find_documents_by_case_number("X 1/20")


# --- get_cited_legislation ----------------------------------------------------


def _full_row(**overrides) -> dict:
    invented = set(overrides) - _columns(_JUDGMENT_COLS)
    assert not invented, f"fixture invents columns: {invented}"
    row = {
        "id": SEED,
        "court_name": "Sąd Najwyższy",
        "case_number": "II CSK 1/20",
        "decision_date": "2020-03-01",
        "jurisdiction": "PL",
        "source_url": "https://example.test/doc-1",
        "cited_legislation": ["Kodeks cywilny art. 991", "Kodeks cywilny art. 993"],
    }
    row.update(overrides)
    return row


def _db_loading(row) -> MagicMock:
    db = MagicMock()
    db.get_document_by_id = AsyncMock(return_value=row)
    return db


@pytest.mark.unit
class TestGetCitedLegislation:
    def test_reads_a_real_column(self):
        assert "cited_legislation" in _columns(_JUDGMENT_COLS)

    async def test_returns_citation_and_entries(self, principal, audit):
        with patch(JUDGMENT_DB, return_value=_db_loading(_full_row())):
            result = await get_cited_legislation(id=SEED)
        assert result == {
            "id": SEED,
            "court": "Sąd Najwyższy",
            "case_number": "II CSK 1/20",
            "judgment_date": "2020-03-01",
            "jurisdiction": "PL",
            "url": "https://example.test/doc-1",
            "cited_legislation": [
                "Kodeks cywilny art. 991",
                "Kodeks cywilny art. 993",
            ],
            "total": 2,
            "truncated": False,
        }
        audit.assert_called_once()
        assert audit.call_args.kwargs["metadata"] == {
            "transport": "mcp",
            "tool": "get_cited_legislation",
        }

    @pytest.mark.parametrize("stored", [None, [], ["", "  ", None]])
    async def test_nothing_recorded_is_an_empty_list(self, principal, audit, stored):
        row = _full_row(cited_legislation=stored)
        with patch(JUDGMENT_DB, return_value=_db_loading(row)):
            result = await get_cited_legislation(id=SEED)
        assert result["cited_legislation"] == []
        assert result["total"] == 0
        assert result["truncated"] is False

    async def test_long_lists_are_capped_and_flagged(self, principal, audit):
        entries = [f"art. {i}" for i in range(MAX_CITED_LEGISLATION + 5)]
        row = _full_row(cited_legislation=entries)
        with patch(JUDGMENT_DB, return_value=_db_loading(row)):
            result = await get_cited_legislation(id=SEED)
        assert result["cited_legislation"] == entries[:MAX_CITED_LEGISLATION]
        assert result["total"] == MAX_CITED_LEGISLATION + 5
        assert result["truncated"] is True

    async def test_missing_judgment_is_not_audited(self, principal, audit):
        with (
            patch(JUDGMENT_DB, return_value=_db_loading(None)),
            pytest.raises(JudgmentNotFoundError, match="No judgment with id"),
        ):
            await get_cited_legislation(id=SEED)
        audit.assert_not_called()

    async def test_bad_id_never_reaches_the_database(self, principal, audit):
        db = _db_loading(_full_row())
        with patch(JUDGMENT_DB, return_value=db), pytest.raises(ToolInputError):
            await get_cited_legislation(id="bad id")
        db.get_document_by_id.assert_not_called()

    async def test_requires_a_principal(self):
        with pytest.raises(MissingPrincipalError):
            await get_cited_legislation(id=SEED)
