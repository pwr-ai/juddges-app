"""Guard test: every migration file has its own version.

Supabase records an applied migration by the numeric prefix of its filename in
`supabase_migrations.schema_migrations`, whose primary key is that version.
Two files sharing a prefix cannot both be recorded: `db push` and the manual
psql-plus-insert route both fail on the second one. #730 and #541 landed on
main the same day, both as `20261204000001_*`.
"""

from __future__ import annotations

from collections import defaultdict
from pathlib import Path

import pytest

pytestmark = pytest.mark.unit

MIGRATIONS_DIR = Path(__file__).resolve().parents[3] / "supabase" / "migrations"


def test_migrations_dir_exists() -> None:
    assert MIGRATIONS_DIR.is_dir(), MIGRATIONS_DIR


def test_migration_versions_are_unique() -> None:
    by_version: dict[str, list[str]] = defaultdict(list)
    for path in MIGRATIONS_DIR.glob("*.sql"):
        version = path.name.split("_", 1)[0]
        by_version[version].append(path.name)

    duplicates = {v: sorted(names) for v, names in by_version.items() if len(names) > 1}
    assert not duplicates, f"migration versions used more than once: {duplicates}"
