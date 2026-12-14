"""HTTP contract tests for reasoning-line routes (#225)."""

from collections.abc import Generator
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.core.auth_jwt import AuthenticatedUser
from app.core.auth_jwt import get_current_user as jwt_get_current_user
from app.server import app

pytestmark = [pytest.mark.unit, pytest.mark.api]

_API_KEY = "test-api-key-12345"


class _FakeQuery:
    def __init__(self, rows: list[dict]):
        self._rows = rows

    def select(self, *_args, **_kwargs):
        return self

    def eq(self, column: str, value: object):
        if (column == "id" and value == "dag") or (
            column == "id" and value == "non-existent-line"
        ):
            self._rows = []
        elif column == "status":
            self._rows = [r for r in self._rows if r.get("status") == value]
        return self

    def order(self, *_args, **_kwargs):
        return self

    def range(self, *_args, **_kwargs):
        return self

    def single(self):
        return self

    def execute(self):
        return SimpleNamespace(data=self._rows)


class _FakeVectorDb:
    def __init__(self):
        self.client = self

    def table(self, name: str) -> _FakeQuery:
        rows = {
            "reasoning_lines": [
                {
                    "id": "line-1",
                    "label": "VAT deduction",
                    "legal_question": "Can VAT be deducted for company cars?",
                    "status": "active",
                    "case_count": 2,
                    "coherence_score": 0.9,
                    "date_range_start": "2023-01-01",
                    "date_range_end": "2024-01-01",
                    "keywords": ["VAT"],
                    "legal_bases": ["Art 86 ust 1 ustawy o VAT"],
                    "created_at": "2024-01-01T00:00:00Z",
                }
            ],
            "reasoning_line_events": [],
            "reasoning_line_members": [],
        }
        return _FakeQuery(rows.get(name, []))


class _FailingVectorDb:
    def __init__(self):
        self.client = self

    def table(self, _name: str):
        raise RuntimeError("database unavailable")


@pytest.fixture
def reasoning_client() -> Generator[TestClient, None, None]:
    async def _authenticated_user() -> AuthenticatedUser:
        return AuthenticatedUser(
            user_data={
                "id": "reader-1",
                "email": "reader@example.com",
                "role": "authenticated",
            },
            access_token="test-bearer-token",
        )

    app.dependency_overrides[jwt_get_current_user] = _authenticated_user
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.pop(jwt_get_current_user, None)


def test_dag_static_route_is_not_shadowed_by_line_detail(
    reasoning_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """GET /dag must resolve to the DAG handler, never to /{line_id}."""
    fake_db = _FakeVectorDb()
    monkeypatch.setattr("app.reasoning_lines.events.get_vector_db", lambda: fake_db)
    monkeypatch.setattr("app.reasoning_lines.crud.get_vector_db", lambda: fake_db)

    response = reasoning_client.get(
        "/reasoning-lines/dag", headers={"X-API-Key": _API_KEY}
    )

    assert response.status_code == 200
    assert response.json()["statistics"]["total_nodes"] == 1


def test_dag_route_requires_backend_api_key(reasoning_client: TestClient) -> None:
    response = reasoning_client.get("/reasoning-lines/dag")

    assert response.status_code == 401


def test_dag_route_returns_stable_error_when_storage_is_unavailable(
    reasoning_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(
        "app.reasoning_lines.events.get_vector_db", lambda: _FailingVectorDb()
    )

    response = reasoning_client.get(
        "/reasoning-lines/dag", headers={"X-API-Key": _API_KEY}
    )

    assert response.status_code == 500
    assert response.json() == {"detail": "Failed to fetch reasoning lines"}


def test_list_reasoning_lines_endpoint(
    reasoning_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake_db = _FakeVectorDb()
    monkeypatch.setattr("app.reasoning_lines.crud.get_vector_db", lambda: fake_db)

    response = reasoning_client.get(
        "/reasoning-lines/", headers={"X-API-Key": _API_KEY}
    )

    assert response.status_code == 200
    items = response.json()
    assert len(items) == 1
    assert items[0]["id"] == "line-1"
    assert items[0]["label"] == "VAT deduction"


def test_list_reasoning_lines_invalid_status_filter(
    reasoning_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake_db = _FakeVectorDb()
    monkeypatch.setattr("app.reasoning_lines.crud.get_vector_db", lambda: fake_db)

    response = reasoning_client.get(
        "/reasoning-lines/?status=invalid_status", headers={"X-API-Key": _API_KEY}
    )

    assert response.status_code == 400
    assert "Invalid status filter" in response.json()["detail"]


def test_get_reasoning_line_not_found(
    reasoning_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake_db = _FakeVectorDb()
    monkeypatch.setattr("app.reasoning_lines.crud.get_vector_db", lambda: fake_db)

    response = reasoning_client.get(
        "/reasoning-lines/non-existent-line", headers={"X-API-Key": _API_KEY}
    )

    assert response.status_code == 404
    assert "not found" in response.json()["detail"].lower()


class _RecordingVectorDb(_FakeVectorDb):
    """Fake db with members + judgments that records which tables were read."""

    def __init__(self):
        super().__init__()
        self.tables: list[str] = []

    def table(self, name: str):
        self.tables.append(name)
        if name == "reasoning_line_members":
            return _FakeQuery(
                [
                    {
                        "judgment_id": "j-1",
                        "position_in_line": 1,
                        "similarity_to_centroid": 0.9,
                    }
                ]
            )
        if name == "judgments":
            return _FakeInQuery(
                [
                    {
                        "id": "j-1",
                        "case_number": "I CSK 1/23",
                        "title": "Wyrok",
                        "court_name": "SN",
                        "decision_date": "2023-01-01",
                    }
                ]
            )
        return super().table(name)


class _FakeInQuery(_FakeQuery):
    def in_(self, *_args, **_kwargs):
        return self


def test_get_reasoning_line_includes_members_by_default(
    reasoning_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake_db = _RecordingVectorDb()
    monkeypatch.setattr("app.reasoning_lines.crud.get_vector_db", lambda: fake_db)

    response = reasoning_client.get(
        "/reasoning-lines/line-1", headers={"X-API-Key": _API_KEY}
    )

    assert response.status_code == 200
    assert [m["judgment_id"] for m in response.json()["members"]] == ["j-1"]


def test_get_reasoning_line_skips_members_when_not_requested(
    reasoning_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake_db = _RecordingVectorDb()
    monkeypatch.setattr("app.reasoning_lines.crud.get_vector_db", lambda: fake_db)

    response = reasoning_client.get(
        "/reasoning-lines/line-1?include_members=false",
        headers={"X-API-Key": _API_KEY},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["members"] == []
    assert body["case_count"] == 2
    assert fake_db.tables == ["reasoning_lines"]


def test_get_reasoning_line_members_returns_joined_members(
    reasoning_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake_db = _RecordingVectorDb()
    monkeypatch.setattr("app.reasoning_lines.crud.get_vector_db", lambda: fake_db)

    response = reasoning_client.get(
        "/reasoning-lines/line-1/members", headers={"X-API-Key": _API_KEY}
    )

    assert response.status_code == 200
    members = response.json()
    assert len(members) == 1
    assert members[0]["signature"] == "I CSK 1/23"
    assert members[0]["court_name"] == "SN"


def test_get_reasoning_line_members_not_found(
    reasoning_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake_db = _RecordingVectorDb()
    monkeypatch.setattr("app.reasoning_lines.crud.get_vector_db", lambda: fake_db)

    response = reasoning_client.get(
        "/reasoning-lines/non-existent-line/members",
        headers={"X-API-Key": _API_KEY},
    )

    assert response.status_code == 404
    assert "judgments" not in fake_db.tables


# Regression for #614: the shared limiter has headers_enabled=True, so slowapi
# needs a `response: Response` parameter on every limited endpoint to write the
# X-RateLimit-* headers into. The autouse fixture disables the limiter, which
# is why the missing parameter never surfaced here while every route 500ed in
# production.
def test_rate_limit_headers_do_not_break_reasoning_routes(
    reasoning_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake_db = _FakeVectorDb()
    monkeypatch.setattr("app.reasoning_lines.events.get_vector_db", lambda: fake_db)
    monkeypatch.setattr("app.reasoning_lines.crud.get_vector_db", lambda: fake_db)

    limiter = app.state.limiter
    limiter.enabled = True
    try:
        response = reasoning_client.get(
            "/reasoning-lines/dag", headers={"X-API-Key": _API_KEY}
        )
    finally:
        limiter.enabled = False

    assert response.status_code == 200
    assert "x-ratelimit-limit" in response.headers


def test_every_limited_reasoning_route_declares_a_response_parameter() -> None:
    import inspect

    from fastapi.routing import APIRoute

    from app.reasoning_lines import (
        crud,
        discovery,
        drift,
        events,
        outcomes,
        search,
        timeline,
    )

    missing = [
        f"{module.__name__}:{route.path}"
        for module in (crud, discovery, drift, events, outcomes, search, timeline)
        for route in module.router.routes
        if isinstance(route, APIRoute)
        and "response" not in inspect.signature(route.endpoint).parameters
    ]

    assert missing == []


# ---------------------------------------------------------------------------
# #728: GET /reasoning-lines/?judgment_ids=... (precedents "Continue" actions)
# ---------------------------------------------------------------------------

_J1 = "11111111-1111-4111-8111-111111111111"
_J2 = "22222222-2222-4222-8222-222222222222"
_J3 = "33333333-3333-4333-8333-333333333333"
_J_UNUSED = "99999999-9999-4999-8999-999999999999"


class _RecordingQuery:
    """Fake query whose ``in_`` really filters rows and records the call."""

    def __init__(self, table: str, rows: list[dict], calls: list[tuple]):
        self._table = table
        self._rows = list(rows)
        self._calls = calls

    def select(self, *_args, **_kwargs):
        return self

    def in_(self, column: str, values):
        values = list(values)
        self._calls.append((self._table, column, values))
        self._rows = [r for r in self._rows if r.get(column) in values]
        return self

    def eq(self, column: str, value: object):
        self._rows = [r for r in self._rows if r.get(column) == value]
        return self

    def order(self, column: str, desc: bool = False, **_kwargs):
        self._rows = sorted(self._rows, key=lambda r: r[column], reverse=desc)
        return self

    def range(self, start: int, end: int):
        self._rows = self._rows[start : end + 1]
        return self

    def execute(self):
        return SimpleNamespace(data=self._rows)


def _line(line_id: str, created_at: str, status: str = "active") -> dict:
    return {
        "id": line_id,
        "label": f"label-{line_id}",
        "legal_question": "q?",
        "status": status,
        "case_count": 1,
        "coherence_score": 0.9,
        "date_range_start": "2023-01-01",
        "date_range_end": "2024-01-01",
        "keywords": [],
        "legal_bases": [],
        "created_at": created_at,
    }


class _FilterFakeDb:
    def __init__(self, lines: list[dict] | None = None):
        self.client = self
        self.in_calls: list[tuple] = []
        self.tables_touched: list[str] = []
        self._data = {
            "reasoning_lines": lines
            if lines is not None
            else [
                _line("line-a", "2024-01-01T00:00:00Z"),
                _line("line-b", "2024-03-01T00:00:00Z"),
                _line("line-c", "2024-02-01T00:00:00Z"),
            ],
            "reasoning_line_members": [
                {"reasoning_line_id": "line-a", "judgment_id": _J1},
                {"reasoning_line_id": "line-b", "judgment_id": _J2},
                {"reasoning_line_id": "line-b", "judgment_id": _J1},
                {"reasoning_line_id": "line-c", "judgment_id": _J3},
            ],
        }

    def table(self, name: str) -> _RecordingQuery:
        self.tables_touched.append(name)
        return _RecordingQuery(name, self._data.get(name, []), self.in_calls)


@pytest.fixture
def filter_db(monkeypatch: pytest.MonkeyPatch) -> _FilterFakeDb:
    db = _FilterFakeDb()
    monkeypatch.setattr("app.reasoning_lines.crud.get_vector_db", lambda: db)
    return db


def _get(client: TestClient, query: str):
    return client.get(f"/reasoning-lines/?{query}", headers={"X-API-Key": _API_KEY})


def test_judgment_ids_returns_only_lines_containing_them(
    reasoning_client: TestClient, filter_db: _FilterFakeDb
) -> None:
    """AC-2: only lines with at least one selected judgment as a member."""
    response = _get(reasoning_client, f"judgment_ids={_J1},{_J2}")

    assert response.status_code == 200
    # line-b (newest) then line-a; line-c holds neither judgment.
    assert [r["id"] for r in response.json()] == ["line-b", "line-a"]
    members_calls = [c for c in filter_db.in_calls if c[0] == "reasoning_line_members"]
    assert members_calls and all(c[1] == "judgment_id" for c in members_calls)


def test_judgment_ids_are_canonicalised_before_lookup(
    reasoning_client: TestClient, filter_db: _FilterFakeDb
) -> None:
    """AC-2: upper-case request ids hit the stored lower-case values."""
    response = _get(reasoning_client, f"judgment_ids={_J3.upper()}")

    assert response.status_code == 200
    assert [r["id"] for r in response.json()] == ["line-c"]
    sent = [
        v for c in filter_db.in_calls if c[0] == "reasoning_line_members" for v in c[2]
    ]
    assert sent == [_J3]


def test_judgment_ids_without_members_returns_empty_and_skips_lines_table(
    reasoning_client: TestClient, filter_db: _FilterFakeDb
) -> None:
    """AC-2: no matching members -> [] and reasoning_lines is never queried."""
    response = _get(reasoning_client, f"judgment_ids={_J_UNUSED}")

    assert response.status_code == 200
    assert response.json() == []
    assert "reasoning_lines" not in filter_db.tables_touched


def test_judgment_ids_rejects_non_uuid(
    reasoning_client: TestClient, filter_db: _FilterFakeDb
) -> None:
    """AC-2: a non-UUID id is a 400."""
    response = _get(reasoning_client, f"judgment_ids={_J1},not-a-uuid")

    assert response.status_code == 400


def test_judgment_ids_rejects_more_than_100_distinct_ids(
    reasoning_client: TestClient, filter_db: _FilterFakeDb
) -> None:
    """AC-2: 101 distinct ids is a 400; 100 is accepted."""
    ids = [f"00000000-0000-4000-8000-{i:012d}" for i in range(101)]

    too_many = _get(reasoning_client, "judgment_ids=" + ",".join(ids))
    assert too_many.status_code == 400

    ok = _get(reasoning_client, "judgment_ids=" + ",".join(ids[:100]))
    assert ok.status_code == 200


def test_judgment_ids_tolerates_duplicates_and_blank_entries(
    reasoning_client: TestClient, filter_db: _FilterFakeDb
) -> None:
    """AC-2: blanks dropped, duplicates collapsed (101 raw / 100 distinct ok)."""
    response = _get(reasoning_client, f"judgment_ids=,{_J1}, {_J1},,{_J1.upper()}")

    assert response.status_code == 200
    assert [r["id"] for r in response.json()] == ["line-b", "line-a"]
    sent = [
        v for c in filter_db.in_calls if c[0] == "reasoning_line_members" for v in c[2]
    ]
    assert sent == [_J1]


def test_blank_judgment_ids_behaves_as_absent(
    reasoning_client: TestClient, filter_db: _FilterFakeDb
) -> None:
    """AC-2: empty judgment_ids is the unfiltered list."""
    response = _get(reasoning_client, "judgment_ids=")

    assert response.status_code == 200
    assert len(response.json()) == 3
    assert filter_db.in_calls == []


def test_judgment_ids_status_filter_drops_non_matching_lines(
    reasoning_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """AC-2: status=active drops a matching dormant line."""
    db = _FilterFakeDb(
        [
            _line("line-a", "2024-01-01T00:00:00Z", status="dormant"),
            _line("line-b", "2024-03-01T00:00:00Z"),
            _line("line-c", "2024-02-01T00:00:00Z"),
        ]
    )
    monkeypatch.setattr("app.reasoning_lines.crud.get_vector_db", lambda: db)

    response = _get(reasoning_client, f"status=active&judgment_ids={_J1}")

    assert response.status_code == 200
    assert [r["id"] for r in response.json()] == ["line-b"]


def test_judgment_ids_invalid_status_is_400_before_any_db_call(
    reasoning_client: TestClient, filter_db: _FilterFakeDb
) -> None:
    """AC-2: invalid status -> 400 and no table access."""
    response = _get(reasoning_client, f"status=bogus&judgment_ids={_J1}")

    assert response.status_code == 400
    assert filter_db.tables_touched == []


def test_judgment_ids_paginates_newest_first(
    reasoning_client: TestClient, filter_db: _FilterFakeDb
) -> None:
    """AC-2: newest-first order and limit/offset on the filtered path."""
    ids = f"{_J1},{_J2},{_J3}"

    everything = _get(reasoning_client, f"judgment_ids={ids}")
    assert [r["id"] for r in everything.json()] == ["line-b", "line-c", "line-a"]

    page = _get(reasoning_client, f"judgment_ids={ids}&limit=1&offset=1")
    assert [r["id"] for r in page.json()] == ["line-c"]
