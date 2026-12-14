"""Meilisearch outage -> Postgres fallback for GET /api/search/documents (#539).

AC-1: when Meilisearch is unavailable, search falls back to Postgres without
leaking an exception, translating only the filters it can translate and
answering with a typed 503 (``SEARCH_UNAVAILABLE``) for everything else.

``app.services.search_db_fallback`` does not exist yet, so it is imported inside
the tests: a collection-time ImportError would hide the route tests in this
file, which fail on their status assertions today.
"""

from __future__ import annotations

import importlib
import uuid
from unittest.mock import AsyncMock, MagicMock

import httpx
import pytest

pytestmark = pytest.mark.unit

URL = "/api/search/documents"
FALLBACK_MODULE = "app.services.search_db_fallback"


def _fallback():
    return importlib.import_module(FALLBACK_MODULE)


# --------------------------------------------------------------------------
# parse_meili_filter_for_db
# --------------------------------------------------------------------------


def test_ac1_parse_single_jurisdiction():
    result = _fallback().parse_meili_filter_for_db('jurisdiction = "PL"')
    assert result is not None
    assert result["jurisdictions"] == ["PL"]


def test_ac1_parse_jurisdiction_or_group():
    result = _fallback().parse_meili_filter_for_db(
        '(jurisdiction = "PL" OR jurisdiction = "UK")'
    )
    assert result is not None
    assert sorted(result["jurisdictions"]) == ["PL", "UK"]


def test_ac1_parse_date_range_in_the_shape_build_meili_filter_emits():
    result = _fallback().parse_meili_filter_for_db(
        'jurisdiction = "PL" AND decision_date >= "2020-01-01" '
        'AND decision_date <= "2020-12-31"'
    )
    assert result is not None
    assert result["jurisdictions"] == ["PL"]
    assert result["date_from"] == "2020-01-01"
    assert result["date_to"] == "2020-12-31"


@pytest.mark.parametrize(
    "untranslatable",
    [
        "base_num_victims >= 1",
        'jurisdiction = "PL" AND base_year >= 2000',
        "decision_date_ts >= 1577836800",
        'NOT jurisdiction = "PL"',
        "base_year 1990 TO 2000",
        'court_name = "Sad Najwyzszy"',
    ],
)
def test_ac1_parse_returns_none_for_untranslatable_clauses(untranslatable):
    assert _fallback().parse_meili_filter_for_db(untranslatable) is None


@pytest.mark.parametrize("empty", [None, ""])
def test_ac1_parse_empty_filter_is_empty_filters_not_none(empty):
    from app.judgments_pkg.search import _empty_filters

    assert _fallback().parse_meili_filter_for_db(empty) == _empty_filters()


# --------------------------------------------------------------------------
# row_to_meili_hit
# --------------------------------------------------------------------------


def test_ac1_row_to_meili_hit_shape():
    row_id = uuid.uuid4()
    row = {
        "id": row_id,
        "title": "Wyrok",
        "jurisdiction": "PL",
        "decision_date": "2020-05-01",
        "judges": [{"name": "Anna Nowak", "role": "presiding"}, "Jan Kowalski"],
        "full_text": "very long text",
        "vector_score": 0.9,
        "text_score": 0.5,
        "combined_score": 0.7,
        "chunk_text": "chunk",
        "chunk_index": 3,
    }
    hit = _fallback().row_to_meili_hit(row)

    assert hit["id"] == str(row_id)
    assert hit["title"] == "Wyrok"
    assert hit["judges_flat"] == "Anna Nowak (presiding), Jan Kowalski"
    for dropped in (
        "full_text",
        "vector_score",
        "text_score",
        "combined_score",
        "chunk_text",
        "chunk_index",
        "_formatted",
    ):
        assert dropped not in hit


# --------------------------------------------------------------------------
# db_documents_search
# --------------------------------------------------------------------------

ROWS = [{"id": "11111111-1111-1111-1111-111111111111", "title": "T1"}]


@pytest.fixture
def db(monkeypatch):
    """Patch the collaborators on the fallback module.

    They are patched where the fallback module looks them up, so the
    implementation must import ``_get_search_client``, ``_run_hybrid_search``
    and ``_generate_search_embedding`` into ``search_db_fallback`` directly.
    """
    mod = _fallback()
    client = MagicMock(name="supabase")
    run = AsyncMock(return_value=(list(ROWS), 1.0))
    embed = AsyncMock(return_value=([0.1] * 1024, 1.0, False))
    monkeypatch.setattr(mod, "_get_search_client", AsyncMock(return_value=client))
    monkeypatch.setattr(mod, "_run_hybrid_search", run)
    monkeypatch.setattr(mod, "_generate_search_embedding", embed)
    return MagicMock(mod=mod, client=client, run=run, embed=embed)


def _filters():
    from app.judgments_pkg.search import _empty_filters

    return _empty_filters()


@pytest.mark.anyio
async def test_ac1_db_search_forces_auto_language_and_returns_fallback_mode(db):
    result = await db.mod.db_documents_search(
        "vat", 10, 0, _filters(), allow_semantic=True, semantic_ratio=0.75
    )
    params = db.run.await_args.args[1]
    assert params["search_language"] == "auto"
    assert params["filter_jurisdictions"] is None
    assert result["search_mode"] == "db_fallback"
    assert result["query"] == "vat"
    assert len(result["hits"]) == 1


@pytest.mark.anyio
async def test_ac1_db_search_guest_is_keyword_only_and_never_embeds(db):
    await db.mod.db_documents_search(
        "vat", 10, 0, _filters(), allow_semantic=False, semantic_ratio=0.75
    )
    db.embed.assert_not_awaited()
    params = db.run.await_args.args[1]
    assert params["hybrid_alpha"] == 0
    assert params["query_embedding"] is None
    assert params["search_text"] == "vat"


@pytest.mark.anyio
async def test_ac1_db_search_signed_in_uses_embedding_and_alpha(db):
    await db.mod.db_documents_search(
        "vat", 10, 0, _filters(), allow_semantic=True, semantic_ratio=0.75
    )
    params = db.run.await_args.args[1]
    assert params["hybrid_alpha"] == 0.75
    assert params["query_embedding"] == [0.1] * 1024


@pytest.mark.anyio
async def test_ac1_db_search_embedding_outage_degrades_to_keyword(db):
    db.embed.return_value = (None, 0.0, True)
    await db.mod.db_documents_search(
        "vat", 10, 0, _filters(), allow_semantic=True, semantic_ratio=0.75
    )
    params = db.run.await_args.args[1]
    assert params["hybrid_alpha"] == 0
    assert params["query_embedding"] is None


@pytest.mark.anyio
async def test_ac1_db_search_always_sends_search_text_for_nonempty_query(db):
    await db.mod.db_documents_search(
        "vat", 10, 0, _filters(), allow_semantic=True, semantic_ratio=1.0
    )
    params = db.run.await_args.args[1]
    assert params["hybrid_alpha"] <= 0.99
    assert params["search_text"] == "vat"


@pytest.mark.anyio
async def test_ac1_db_search_empty_query_browses_judgments_by_date(db):
    # Sync ``execute`` on a chainable PostgREST stand-in.
    q = MagicMock(name="query")
    for method in ("select", "in_", "gte", "lte", "order", "range", "eq"):
        getattr(q, method).return_value = q
    q.execute.return_value = MagicMock(data=[{"id": "abc", "title": "T"}])
    db.client.table.return_value = q

    filters = _filters()
    filters["jurisdictions"] = ["PL"]
    filters["date_from"] = "2020-01-01"
    result = await db.mod.db_documents_search(
        "", 10, 20, filters, allow_semantic=True, semantic_ratio=0.6
    )

    db.run.assert_not_awaited()
    db.embed.assert_not_awaited()
    db.client.table.assert_called_with("judgments")
    q.order.assert_called_once_with("decision_date", desc=True)
    q.range.assert_called_once_with(20, 29)
    q.in_.assert_called_once_with("jurisdiction", ["PL"])
    q.gte.assert_called_once_with("decision_date", "2020-01-01")
    assert "full_text" not in q.select.call_args.args[0]
    assert result["search_mode"] == "db_fallback"
    assert result["hits"][0]["id"] == "abc"


@pytest.mark.anyio
@pytest.mark.parametrize(
    ("limit", "offset", "n_rows", "expected"),
    [(10, 0, 10, 11), (10, 0, 3, 3), (5, 10, 5, 16)],
)
async def test_ac1_db_search_estimated_total_rule(db, limit, offset, n_rows, expected):
    db.run.return_value = (
        [{"id": f"id-{i}", "title": "t"} for i in range(n_rows)],
        1.0,
    )
    result = await db.mod.db_documents_search(
        "vat", limit, offset, _filters(), allow_semantic=False, semantic_ratio=0.0
    )
    assert result["estimatedTotalHits"] == expected


# --------------------------------------------------------------------------
# Route behaviour
# --------------------------------------------------------------------------


def _outage() -> Exception:
    from app.services.search import SearchServiceError

    err = SearchServiceError("Meilisearch request failed")
    err.__cause__ = httpx.ConnectError("connection refused")
    return err


def _meili(*, configured: bool = True, error: Exception | None = None):
    from app.services.search import MeiliSearchService

    service = MagicMock(spec=MeiliSearchService)
    service.configured = configured
    service.documents_search = AsyncMock(
        side_effect=error,
        return_value={
            "hits": [{"id": "m1"}],
            "estimatedTotalHits": 1,
            "processingTimeMs": 1,
            "query": "q",
            "search_mode": "keyword",
        },
    )
    service.search = AsyncMock(
        side_effect=error,
        return_value={"hits": [], "estimatedTotalHits": 0, "facetDistribution": {}},
    )
    service.facet_distribution_for_query = AsyncMock(side_effect=error)
    return service


@pytest.fixture
def use_meili():
    from app.api.search import get_search_service
    from app.server import app

    def _install(service):
        app.dependency_overrides[get_search_service] = lambda: service
        return service

    try:
        yield _install
    finally:
        app.dependency_overrides.clear()


@pytest.fixture
def fake_db(monkeypatch):
    import app.api.search as mod

    fake = AsyncMock(
        return_value={
            "hits": [{"id": "db1", "title": "From Postgres"}],
            "query": "vat",
            "processingTimeMs": 4,
            "estimatedTotalHits": 1,
            "search_mode": "db_fallback",
        }
    )
    # raising=False: the import does not exist yet, and the failure we want is
    # the status assertion below, not an AttributeError from monkeypatch.
    monkeypatch.setattr(mod, "db_documents_search", fake, raising=False)
    return fake


@pytest.mark.anyio
async def test_ac1_meili_outage_falls_back_to_postgres(
    authenticated_client, use_meili, fake_db
):
    use_meili(_meili(error=_outage()))
    resp = await authenticated_client.get(URL, params={"q": "vat"})

    assert resp.status_code == 200
    body = resp.json()
    assert body["search_mode"] == "db_fallback"
    assert body["documents"][0]["id"] == "db1"
    assert body["facetDistribution"] is None
    assert body["facetStats"] is None
    fake_db.assert_awaited_once()


@pytest.mark.anyio
async def test_ac1_meili_not_configured_falls_back(
    authenticated_client, use_meili, fake_db
):
    use_meili(_meili(configured=False))
    resp = await authenticated_client.get(URL, params={"q": "vat"})

    assert resp.status_code == 200
    assert resp.json()["search_mode"] == "db_fallback"
    fake_db.assert_awaited_once()


@pytest.mark.anyio
async def test_ac1_meili_4xx_is_not_an_outage_and_never_falls_back(
    authenticated_client, use_meili, fake_db
):
    from app.services.search import SearchServiceError

    request = httpx.Request("POST", "http://meili/indexes/judgments/search")
    cause = httpx.HTTPStatusError(
        "secret-internal-detail",
        request=request,
        response=httpx.Response(400, request=request),
    )

    async def _raise(*_a, **_k):
        raise SearchServiceError("secret-internal-detail") from cause

    service = _meili()
    service.documents_search = AsyncMock(side_effect=_raise)
    use_meili(service)

    resp = await authenticated_client.get(URL, params={"q": "vat"})

    assert resp.status_code == 502
    assert "secret-internal-detail" not in resp.text
    fake_db.assert_not_awaited()


@pytest.mark.anyio
async def test_ac1_generic_meili_failure_with_db_down_is_typed_503_without_leak(
    authenticated_client, use_meili, fake_db
):
    use_meili(_meili(error=RuntimeError("upstream timeout")))
    fake_db.side_effect = RuntimeError("db exploded")

    resp = await authenticated_client.get(URL, params={"q": "appeal"})

    assert resp.status_code == 503
    assert resp.json()["detail"]["code"] == "SEARCH_UNAVAILABLE"
    assert "upstream timeout" not in resp.text
    assert "db exploded" not in resp.text


@pytest.mark.anyio
async def test_ac1_untranslatable_filter_during_outage_is_503_and_not_charged(
    client, valid_api_headers, use_meili, fake_db, monkeypatch
):
    import app.api.search as mod

    use_meili(_meili(error=_outage()))
    quota = MagicMock(limit_reached=False, enforced=True, session_id="sess-1")
    monkeypatch.setattr(mod, "open_guest_search_quota", AsyncMock(return_value=quota))
    charge = AsyncMock(return_value=4)
    monkeypatch.setattr(mod, "charge_guest_search", charge)

    resp = await client.get(
        URL,
        params={"q": "vat", "filters": "base_num_victims >= 1"},
        headers=valid_api_headers,
    )

    assert resp.status_code == 503
    assert resp.json()["detail"]["code"] == "SEARCH_UNAVAILABLE"
    fake_db.assert_not_awaited()
    charge.assert_not_awaited()


@pytest.mark.anyio
async def test_ac1_guest_at_limit_gets_429_even_when_meili_is_not_configured(
    client, valid_api_headers, use_meili, fake_db, monkeypatch
):
    import app.api.search as mod

    use_meili(_meili(configured=False))
    quota = MagicMock(limit_reached=True, enforced=True, session_id="sess-1")
    monkeypatch.setattr(mod, "open_guest_search_quota", AsyncMock(return_value=quota))

    resp = await client.get(URL, params={"q": "vat"}, headers=valid_api_headers)

    assert resp.status_code == 429
    fake_db.assert_not_awaited()


@pytest.mark.anyio
async def test_ac1_guest_fallback_charges_once_and_sets_guest_headers(
    client, valid_api_headers, use_meili, fake_db, monkeypatch
):
    import app.api.search as mod

    use_meili(_meili(configured=False))
    quota = MagicMock(limit_reached=False, enforced=True, session_id="sess-1")
    monkeypatch.setattr(mod, "open_guest_search_quota", AsyncMock(return_value=quota))
    charge = AsyncMock(return_value=4)
    monkeypatch.setattr(mod, "charge_guest_search", charge)

    resp = await client.get(URL, params={"q": "vat"}, headers=valid_api_headers)

    assert resp.status_code == 200
    assert resp.json()["search_mode"] == "db_fallback"
    charge.assert_awaited_once_with("sess-1")
    assert resp.headers["X-Guest-Session-Id"] == "sess-1"
    assert resp.headers["X-Guest-Searches-Remaining"] == "4"
    # Guests stay keyword-only on the fallback path (#565 cost gate).
    assert fake_db.await_args.kwargs["allow_semantic"] is False


@pytest.mark.anyio
async def test_ac1_facet_only_call_during_outage_is_typed_503(
    authenticated_client, use_meili, fake_db
):
    use_meili(_meili(error=_outage()))
    resp = await authenticated_client.get(
        URL, params=[("limit", "0"), ("facets", "base_keywords")]
    )

    assert resp.status_code == 503
    assert resp.json()["detail"]["code"] == "SEARCH_UNAVAILABLE"
    fake_db.assert_not_awaited()


@pytest.mark.anyio
async def test_ac1_hits_ok_but_facet_pass_failing_keeps_hits(
    authenticated_client, use_meili, fake_db
):
    service = _meili()
    service.search = AsyncMock(side_effect=RuntimeError("facet boom"))
    use_meili(service)

    resp = await authenticated_client.get(
        URL, params=[("q", "vat"), ("limit", "5"), ("facets", "base_keywords")]
    )

    assert resp.status_code == 200
    body = resp.json()
    assert body["documents"][0]["id"] == "m1"
    assert body["facetDistribution"] is None
    fake_db.assert_not_awaited()
