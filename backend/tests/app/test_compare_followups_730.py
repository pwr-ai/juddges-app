"""Follow-ups from the PR #729 review (#730): compare backend.

AC numbering follows the plan steps: AC-1 FieldKind declared once, AC-2 one
`_ensure_comparable`, AC-4 CSV `source` column, AC-5 pair export endpoint,
AC-6 no exception text in 500 bodies.
"""

from __future__ import annotations

import ast
import csv
import io
from pathlib import Path
from unittest.mock import patch

import pytest
from juddges_search.db.supabase_db import get_collections_db

import app.compare.fields as fields_module
import app.compare.service as service_module
from app.collection_pairs import get_collection_pairs_db
from app.compare.csv_export import CSV_COLUMNS, to_csv_rows
from app.compare.fields import FieldSpec
from app.compare.models import (
    CompareField,
    CompareValue,
    CoverageStat,
    ExtensionCompare,
    ExtensionJobRef,
    PairCompareResponse,
    PairSummary,
)
from app.compare.service import FACET_RPC, CompareService, FieldNotComparableError
from app.server import app
from tests.app._fakes import FakeRpcClient, FakeSupabaseClient
from tests.app.test_compare_csv import _response
from tests.app.test_compare_pair_view import (
    _MATCHING_JOBS,
    OTHER_PAIR,
    PAIR,
    PL_COL,
    S1,
    SCHEMA,
    UK_COL,
    _client,
    _pair_row,
    _StubPairsDb,
)

pytestmark = [pytest.mark.unit]

_LEAK = "PGRST secret relation x"


# --- AC-1 / AC-2: structural dedupe --------------------------------------------


def _top_level_names(module) -> set[str]:
    tree = ast.parse(Path(module.__file__).read_text())
    names: set[str] = set()
    for node in tree.body:
        if isinstance(node, ast.Assign):
            names |= {t.id for t in node.targets if isinstance(t, ast.Name)}
        elif isinstance(node, ast.AnnAssign) and isinstance(node.target, ast.Name):
            names.add(node.target.id)
        elif isinstance(node, ast.FunctionDef | ast.ClassDef):
            names.add(node.name)
    return names


def test_field_kind_is_declared_only_in_models():
    """AC-1: fields.py imports FieldKind instead of redeclaring the Literal."""
    assert "FieldKind" not in _top_level_names(fields_module)
    from app.compare import models

    assert fields_module.FieldKind is models.FieldKind


def test_service_has_a_single_ensure_helper():
    """AC-2: `_ensure_base_fields` is folded into `_ensure_comparable`."""
    names = _top_level_names(service_module)
    assert "_ensure_comparable" in names
    assert "_ensure_base_fields" not in names


def test_ensure_comparable_takes_name_source_pairs():
    """AC-2: shared helper takes (name, source) pairs; base-only, registry-only."""
    ensure = service_module._ensure_comparable
    ensure([("appeal_outcome", "base")])
    with pytest.raises(FieldNotComparableError) as exc:
        ensure([("appeal_outcome", "schema:abc"), ("keywords", "base")])
    assert exc.value.fields == ["appeal_outcome", "keywords"]


def test_compare_still_refuses_schema_sourced_spec_before_any_rpc():
    """AC-2: behaviour unchanged for compare() after the dedupe."""
    client = FakeRpcClient({FACET_RPC: []})
    spec = FieldSpec("appeal_outcome", "x", "enum", source="schema:abc")
    with pytest.raises(FieldNotComparableError):
        CompareService(client).compare({}, None, [spec])
    assert client.calls == []


def test_facet_rows_still_names_the_bad_field_without_an_rpc():
    """AC-2: behaviour unchanged for facet_rows() after the dedupe."""
    client = FakeRpcClient({FACET_RPC: []})
    with pytest.raises(FieldNotComparableError) as exc:
        CompareService(client).facet_rows({}, "keywords", None)
    assert exc.value.fields == ["keywords"]
    assert client.calls == []


# --- AC-4: CSV source column -----------------------------------------------------


def test_csv_columns_end_with_source():
    """AC-4: `source` is appended as the last column."""
    assert CSV_COLUMNS[-1] == "source"
    assert CSV_COLUMNS[:8] == (
        "field",
        "value",
        "jurisdiction",
        "count",
        "share",
        "coverage",
        "covered",
        "total",
    )


def test_to_csv_rows_fills_source_from_the_field():
    """AC-4: base rows carry source=base."""
    rows = to_csv_rows(_response())
    assert rows and {r["source"] for r in rows} == {"base"}


def _pair_response(with_extension: bool) -> PairCompareResponse:
    base = _response()
    ext = None
    if with_extension:
        ext = ExtensionCompare(
            schema_id="abc",
            schema_name="Verdicts",
            source="schema:abc",
            jobs={
                "PL": ExtensionJobRef(job_id="j1"),
                "UK": ExtensionJobRef(job_id="j2"),
            },
            totals={"PL": 2, "UK": 1},
            fields=[
                CompareField(
                    field="verdict",
                    label="Verdict",
                    source="schema:abc",
                    kind="enum",
                    coverage={
                        "PL": CoverageStat(covered=1, total=2, ratio=0.5),
                        "UK": CoverageStat(covered=1, total=1, ratio=1.0),
                    },
                    tier="primary",
                    values=[
                        CompareValue(
                            value="guilty",
                            counts={"PL": 1, "UK": 0},
                            shares={"PL": 1.0, "UK": 0.0},
                        )
                    ],
                )
            ],
        )
    return PairCompareResponse(
        **base.model_dump(exclude={"pair"}),
        pair=PairSummary(id="p", name="n", pl_collection_id="a", uk_collection_id="b"),
        extension=ext,
        extension_reason=None if with_extension else "no_jobs",
    )


def test_pair_csv_rows_put_base_first_then_extension_with_schema_source():
    """AC-4/AC-5: pair CSV = base rows, then extension rows tagged schema:<id>."""
    from app.compare.csv_export import to_pair_csv_rows

    rows = to_pair_csv_rows(_pair_response(True))
    sources = [r["source"] for r in rows]
    assert sources == ["base", "base", "schema:abc", "schema:abc"]
    assert [r["field"] for r in rows][-2:] == ["verdict", "verdict"]
    assert [r["jurisdiction"] for r in rows][-2:] == ["PL", "UK"]
    assert [tuple(r.keys()) for r in rows] == [CSV_COLUMNS] * 4


def test_pair_csv_rows_without_extension_are_base_only():
    """AC-5: no extension -> same rows as the plain builder."""
    from app.compare.csv_export import to_pair_csv_rows

    resp = _pair_response(False)
    assert to_pair_csv_rows(resp) == to_csv_rows(resp)


# --- AC-5: GET /compare/pairs/{id}/export ----------------------------------------


@pytest.fixture
def pairs_db(mock_user):
    db = _StubPairsDb([_pair_row(mock_user["id"])])
    app.dependency_overrides[get_collection_pairs_db] = lambda: db
    try:
        yield db
    finally:
        app.dependency_overrides.pop(get_collection_pairs_db, None)


@pytest.mark.anyio
async def test_pair_export_requires_bearer_user(client, valid_api_headers, pairs_db):
    """AC-5: same auth as GET /compare/pairs/{id}."""
    response = await client.get(
        f"/compare/pairs/{PAIR}/export", headers=valid_api_headers
    )
    assert response.status_code in (401, 403)


@pytest.mark.anyio
async def test_pair_export_streams_base_and_extension_rows(
    authenticated_client, pairs_db
):
    """AC-4/AC-5: 200 text/csv, BOM, `source` header, extension rows, X-Rows-Count."""
    fake = _client(_MATCHING_JOBS)
    with patch("app.compare.router.supabase_client", fake):
        response = await authenticated_client.get(f"/compare/pairs/{PAIR}/export")
    assert response.status_code == 200, response.text
    assert response.headers["content-type"].startswith("text/csv")
    assert response.headers["content-disposition"].startswith(
        'attachment; filename="compare_pair_'
    )
    assert response.content.startswith(b"\xef\xbb\xbf")
    rows = list(csv.DictReader(io.StringIO(response.content.decode("utf-8-sig"))))
    assert list(rows[0].keys()) == list(CSV_COLUMNS)
    assert response.headers["x-rows-count"] == str(len(rows))
    assert {r["source"] for r in rows} == {"base", S1}
    assert {r["field"] for r in rows if r["source"] == S1} == {"verdict"}
    # base rows come before extension rows
    first_ext = next(i for i, r in enumerate(rows) if r["source"] == S1)
    assert all(r["source"] == "base" for r in rows[:first_ext])
    assert SCHEMA in S1


@pytest.mark.anyio
@pytest.mark.parametrize("pair_id", [OTHER_PAIR, "not-a-uuid"])
async def test_pair_export_404_for_foreign_unknown_or_malformed_pair(
    authenticated_client, pairs_db, pair_id
):
    """AC-5: 404 before any data read, like GET /compare/pairs/{id}."""
    fake = _client(_MATCHING_JOBS)
    with patch("app.compare.router.supabase_client", fake):
        response = await authenticated_client.get(f"/compare/pairs/{pair_id}/export")
    assert response.status_code == 404
    assert fake.calls == [] and fake.table_calls == []


@pytest.mark.anyio
async def test_pair_view_route_does_not_swallow_export(authenticated_client, pairs_db):
    """AC-5: /pairs/{id} still serves JSON while /pairs/{id}/export serves CSV."""
    fake = _client(_MATCHING_JOBS)
    with patch("app.compare.router.supabase_client", fake):
        view = await authenticated_client.get(f"/compare/pairs/{PAIR}")
        export = await authenticated_client.get(f"/compare/pairs/{PAIR}/export")
    assert view.headers["content-type"].startswith("application/json")
    assert export.headers["content-type"].startswith("text/csv")


# --- AC-6: no exception text in the compare 500 bodies --------------------------


def _boom(_params):
    raise Exception(_LEAK)


class _NoDb:
    async def get_user_collections(self, _user_id):
        return []


@pytest.fixture
def collections_db():
    app.dependency_overrides[get_collections_db] = lambda: _NoDb()
    try:
        yield
    finally:
        app.dependency_overrides.pop(get_collections_db, None)


def _assert_fixed_500(response):
    assert response.status_code == 500, response.text
    assert response.json()["detail"]["code"] == "COMPARE_FAILED"
    assert "PGRST" not in response.text
    assert "secret relation" not in response.text


@pytest.mark.anyio
async def test_facets_500_does_not_leak_exception_text(
    authenticated_client, collections_db
):
    """AC-6: POST /compare/facets."""
    fake = FakeRpcClient({FACET_RPC: _boom})
    with patch("app.compare.router.supabase_client", fake):
        response = await authenticated_client.post(
            "/compare/facets", json={"filters": {}}
        )
    _assert_fixed_500(response)


@pytest.mark.anyio
async def test_pair_view_500_does_not_leak_exception_text(
    authenticated_client, pairs_db
):
    """AC-6: GET /compare/pairs/{id}."""
    fake = FakeSupabaseClient(rpc_handlers={FACET_RPC: _boom})
    with patch("app.compare.router.supabase_client", fake):
        response = await authenticated_client.get(f"/compare/pairs/{PAIR}")
    _assert_fixed_500(response)


@pytest.mark.anyio
async def test_pair_export_500_does_not_leak_exception_text(
    authenticated_client, pairs_db
):
    """AC-6: GET /compare/pairs/{id}/export."""
    fake = FakeSupabaseClient(rpc_handlers={FACET_RPC: _boom})
    with patch("app.compare.router.supabase_client", fake):
        response = await authenticated_client.get(f"/compare/pairs/{PAIR}/export")
    _assert_fixed_500(response)


def test_pair_fixture_ids_are_consistent():
    """Guard: the shared pair row points at the collections the jobs use."""
    row = _pair_row("u")
    assert (row["pl_collection_id"], row["uk_collection_id"]) == (PL_COL, UK_COL)
