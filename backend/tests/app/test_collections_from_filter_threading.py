"""`resolve_filter_ids` is a sync Supabase RPC: it must not run on the event loop (#730).

`cff.resolve_filter_ids` is replaced by a recorder of the calling thread id;
`asyncio.to_thread` itself is left alone (the ASGI test client uses it too).
"""

from __future__ import annotations

import threading

import pytest

import app.collections_from_filter as cff

# Fixtures and canned results are shared with test_collections_from_filter.py.
from tests.app import test_collections_from_filter as base

client = base.client
override_deps = base.override_deps
stub_db = base.stub_db
stub_pairs_db = base.stub_pairs_db
_HEADERS = base._HEADERS
_result = base._result
_split_result = base._split_result

pytestmark = [pytest.mark.anyio, pytest.mark.unit, pytest.mark.collections]


def _recorder(result, seen: list[int]):
    def _resolve(*_a, **_k):
        seen.append(threading.get_ident())
        return result

    return _resolve


async def test_plain_path_resolves_ids_off_the_event_loop(
    client,
    override_deps,
    monkeypatch,
):
    """AC-7: run_collection_from_filter offloads resolve_filter_ids to a thread."""
    seen: list[int] = []
    monkeypatch.setattr(cff, "resolve_filter_ids", _recorder(_result(3), seen))
    resp = await client.post(
        "/collections/from-filter", json={"name": "x", "filters": {}}, headers=_HEADERS
    )
    assert resp.status_code == 201, resp.text
    assert len(seen) == 1
    assert seen[0] != threading.get_ident()


async def test_split_path_resolves_ids_off_the_event_loop(
    client,
    override_deps,
    monkeypatch,
):
    """AC-7: _create_pair (split_by_jurisdiction) offloads resolve_filter_ids too."""
    seen: list[int] = []
    monkeypatch.setattr(cff, "resolve_filter_ids", _recorder(_split_result(2, 2), seen))
    resp = await client.post(
        "/collections/from-filter",
        json={"name": "x", "filters": {}, "split_by_jurisdiction": True},
        headers=_HEADERS,
    )
    assert resp.status_code == 201, resp.text
    assert len(seen) == 1
    assert seen[0] != threading.get_ident()
