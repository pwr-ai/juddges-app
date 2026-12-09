"""The aggregable-field allowlist lives in three places (JSON, Python, SQL).
These tests pin the Python mirror to the canonical JSON so the two cannot
drift; the SQL side is pinned by tests/db/test_aggregate_contract.py."""

from __future__ import annotations

import json
import re
from pathlib import Path

import pytest

from app.extraction_domain.aggregate_fields import (
    AGGREGABLE_FIELDS,
    CORE_AGGREGATE_FIELDS,
    DEFAULT_AGGREGATE_FIELDS,
    FieldNotAggregableError,
    validate_fields,
)

pytestmark = pytest.mark.unit

CANONICAL = (
    Path(__file__).resolve().parents[3]
    / "frontend"
    / "lib"
    / "extractions"
    / "aggregable-fields.json"
)


def test_python_allowlist_equals_canonical_json() -> None:
    data = json.loads(CANONICAL.read_text(encoding="utf-8"))
    assert frozenset(data["fields"]) == AGGREGABLE_FIELDS
    assert tuple(data["default"]) == DEFAULT_AGGREGATE_FIELDS
    assert frozenset(data["core"]) == CORE_AGGREGATE_FIELDS


def test_default_set_is_a_subset_of_the_allowlist() -> None:
    assert set(DEFAULT_AGGREGATE_FIELDS) <= AGGREGABLE_FIELDS


def test_validate_fields_none_returns_default() -> None:
    assert validate_fields(None) == list(DEFAULT_AGGREGATE_FIELDS)


def test_validate_fields_keeps_order_and_dedupes() -> None:
    assert validate_fields(["court_name", "appeal_outcome", "court_name"]) == [
        "court_name",
        "appeal_outcome",
    ]


def test_validate_fields_rejects_unknown_field_by_name() -> None:
    with pytest.raises(ValueError, match="case_name"):
        validate_fields(["appeal_outcome", "case_name"])


def test_validate_fields_rejects_empty_list() -> None:
    with pytest.raises(ValueError, match="at least one"):
        validate_fields([])


# AC-8
def test_validate_fields_collects_all_bad_fields_and_lists_aggregable() -> None:
    with pytest.raises(FieldNotAggregableError) as exc:
        validate_fields(["case_name", "appeal_outcome", "full_text", "case_name"])
    assert exc.value.invalid == ["case_name", "full_text"]
    msg = str(exc.value)
    assert "'case_name'" in msg and "'full_text'" in msg
    assert "aggregable fields:" in msg and "appeal_outcome" in msg


# AC-8
def test_validate_fields_single_bad_field_keeps_singular_message() -> None:
    with pytest.raises(
        FieldNotAggregableError, match="field 'case_name' is not aggregable"
    ):
        validate_fields(["case_name"])


# AC-8
def test_field_not_aggregable_error_is_a_value_error() -> None:
    assert issubclass(FieldNotAggregableError, ValueError)


# AC-10
def test_sql_default_array_equals_python_default_in_order() -> None:
    migrations = Path(__file__).resolve().parents[3] / "supabase" / "migrations"
    defining = sorted(
        f
        for f in migrations.glob("*.sql")
        if re.search(
            r"FUNCTION\s+public\.aggregate_extracted_data",
            f.read_text(encoding="utf-8"),
        )
    )
    assert defining, "no migration defines aggregate_extracted_data"
    sql = defining[-1].read_text(encoding="utf-8")
    m = re.search(r"COALESCE\(\s*p_fields\s*,\s*ARRAY\s*\[(.*?)\]", sql, re.S)
    assert m, f"no COALESCE(p_fields, ARRAY[...]) in {defining[-1].name}"
    assert tuple(re.findall(r"'([^']+)'", m.group(1))) == DEFAULT_AGGREGATE_FIELDS
