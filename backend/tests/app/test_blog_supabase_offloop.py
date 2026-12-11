"""
Issue #145: sync Supabase calls in blog.py async handlers must not run on the
event loop.

Detection: the fake query builder's ``execute()`` calls
``asyncio.get_running_loop()``. It succeeds only on the event-loop thread, so a
successful call is recorded as ``on_loop=True``. In a worker thread it raises
RuntimeError and the call is recorded as ``on_loop=False``.
"""

from __future__ import annotations

import asyncio
import os
from types import SimpleNamespace

import pytest
from httpx import ASGITransport, AsyncClient
from supabase import PostgrestAPIError

os.environ.setdefault("BACKEND_API_KEY", "test-api-key-12345")
os.environ.setdefault("SUPABASE_URL", "http://test-supabase.local")
os.environ.setdefault("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key")
os.environ.setdefault("SUPABASE_ANON_KEY", "test-anon-key")
os.environ.setdefault("OPENAI_API_KEY", "test-openai-key")
os.environ.setdefault("DATABASE_URL", "postgresql://test:test@localhost:5432/test")

from app.core.auth_jwt import get_current_user, require_admin
from app.server import app

API_HEADERS = {"X-API-Key": "test-api-key-12345"}
TS = "2026-01-01T00:00:00+00:00"


def _on_event_loop() -> bool:
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return False
    return True


class Recorder:
    def __init__(self) -> None:
        self.calls: list[tuple[str, bool]] = []

    def record(self, label: str) -> None:
        self.calls.append((label, _on_event_loop()))

    def assert_all_off_loop(self, min_calls: int = 1) -> None:
        assert len(self.calls) >= min_calls, f"expected >= {min_calls}: {self.calls}"
        on_loop = [c for c, flag in self.calls if flag]
        assert not on_loop, f"ran on the event loop: {on_loop}"


class FakeBuilder:
    """Chainable builder; response keyed by (table, op), may be a callable."""

    def __init__(self, rec: Recorder, table: str, responses: dict) -> None:
        self._rec = rec
        self._table = table
        self._responses = responses
        self.op = "select"
        self.single_mode = False

    def _chain(self, *a, **k):
        return self

    select = eq = neq = is_ = or_ = order = limit = range = in_ = _chain

    def single(self):
        self.single_mode = True
        return self

    maybe_single = single

    def insert(self, *a, **k):
        self.op = "insert"
        return self

    def update(self, *a, **k):
        self.op = "update"
        return self

    def delete(self, *a, **k):
        self.op = "delete"
        return self

    def execute(self):
        self._rec.record(f"{self._table}.{self.op}")
        resp = self._responses.get((self._table, self.op), [])
        if callable(resp):
            resp = resp(self)
        if isinstance(resp, SimpleNamespace):
            return resp
        return SimpleNamespace(data=resp, count=None)


class FakeClient:
    def __init__(self, rec: Recorder, responses: dict) -> None:
        self._rec = rec
        self._responses = responses

    def table(self, name: str) -> FakeBuilder:
        return FakeBuilder(self._rec, name, self._responses)

    def rpc(self, name: str, params: dict | None = None) -> FakeBuilder:
        b = FakeBuilder(self._rec, f"rpc:{name}", self._responses)
        b.op = "rpc"
        return b


class FakeUser:
    id = "u-1"
    email = "u-1@example.com"

    def __init__(self, admin: bool = False) -> None:
        self._admin = admin

    def is_admin(self) -> bool:
        return self._admin


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


@pytest.fixture
async def http():
    limiter = getattr(app.state, "limiter", None)
    if limiter is not None:
        limiter.enabled = False
    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://test",
        headers=API_HEADERS,
    ) as ac:
        yield ac
    app.dependency_overrides.pop(get_current_user, None)
    app.dependency_overrides.pop(require_admin, None)
    if limiter is not None:
        limiter.enabled = True


@pytest.fixture
def rec() -> Recorder:
    return Recorder()


def _setup(monkeypatch, rec: Recorder, responses: dict, *, admin: bool = False):
    user = FakeUser(admin=admin)

    async def _dep():
        return user

    app.dependency_overrides[get_current_user] = _dep
    app.dependency_overrides[require_admin] = _dep
    monkeypatch.setattr(
        "app.api.blog.get_admin_supabase_client",
        lambda: FakeClient(rec, responses),
    )


POST_ROW = {
    "id": "p-1",
    "slug": "hello",
    "title": "Hello",
    "excerpt": "Ex",
    "content": "body",
    "featured_image": None,
    "author_id": "u-1",
    "category": "Research",
    "status": "draft",
    "published_at": None,
    "created_at": TS,
    "updated_at": TS,
    "read_time": 1,
    "views": 2,
    "likes_count": 3,
    "ai_summary": None,
}
PROFILE = {"id": "u-1", "full_name": "Ann", "email": "a@x.io", "avatar_url": None}
CARD = {
    "id": "p-1",
    "slug": "hello",
    "title": "Hello",
    "excerpt": "Ex",
    "featured_image": None,
    "author": {"id": "u-1", "name": "Ann", "title": "Researcher"},
    "category": "Research",
    "tags": ["a"],
    "status": "published",
    "published_at": TS,
    "created_at": TS,
    "updated_at": TS,
    "read_time": 1,
    "views": 2,
    "likes_count": 3,
    "ai_summary": None,
}


def _posts(b: FakeBuilder):
    """blog_posts select: single -> row, list (slug uniqueness) -> empty."""
    return POST_ROW if b.single_mode else []


@pytest.mark.anyio
@pytest.mark.unit
async def test_ac1_public_list_rpc_off_loop(http, rec, monkeypatch):
    """AC-1: GET /blog/posts rpc runs off the event loop."""
    _setup(
        monkeypatch,
        rec,
        {("rpc:list_public_blog_posts", "rpc"): {"total": 1, "data": [CARD]}},
    )
    r = await http.get("/blog/posts")
    assert r.status_code == 200
    rec.assert_all_off_loop(min_calls=1)


@pytest.mark.anyio
@pytest.mark.unit
async def test_ac2_public_get_rpc_off_loop(http, rec, monkeypatch):
    """AC-2: GET /blog/posts/{slug} rpc runs off the event loop."""
    payload = {**CARD, "content": "body", "related_posts": []}
    _setup(monkeypatch, rec, {("rpc:get_public_blog_post", "rpc"): payload})
    r = await http.get("/blog/posts/hello")
    assert r.status_code == 200
    rec.assert_all_off_loop(min_calls=1)


@pytest.mark.anyio
@pytest.mark.unit
async def test_ac3_categories_off_loop(http, rec, monkeypatch):
    """AC-3: GET /blog/categories runs all queries off the event loop."""
    cats = [{"id": "c-1", "name": "Research", "description": "d", "created_at": TS}]
    _setup(
        monkeypatch,
        rec,
        {
            ("blog_categories", "select"): cats,
            ("blog_posts", "select"): SimpleNamespace(data=[], count=4),
        },
    )
    r = await http.get("/blog/categories")
    assert r.status_code == 200
    assert r.json()["data"][0]["post_count"] == 4
    rec.assert_all_off_loop(min_calls=2)


@pytest.mark.anyio
@pytest.mark.unit
async def test_ac4_toggle_like_off_loop(http, rec, monkeypatch):
    """AC-4: POST /blog/posts/{slug}/like runs all queries off the loop."""
    _setup(
        monkeypatch,
        rec,
        {
            ("blog_posts", "select"): {"id": "p-1", "likes_count": 4},
            ("blog_likes", "select"): [],
        },
    )
    r = await http.post("/blog/posts/hello/like")
    assert r.status_code == 200
    assert r.json()["liked"] is True
    rec.assert_all_off_loop(min_calls=4)


@pytest.mark.anyio
@pytest.mark.unit
async def test_ac4_toggle_unlike_off_loop(http, rec, monkeypatch):
    """AC-4: unlike branch (delete) runs off the event loop."""
    _setup(
        monkeypatch,
        rec,
        {
            ("blog_posts", "select"): {"id": "p-1", "likes_count": 2},
            ("blog_likes", "select"): [{"id": "l-1"}],
        },
    )
    r = await http.post("/blog/posts/hello/like")
    assert r.status_code == 200
    assert r.json()["liked"] is False
    rec.assert_all_off_loop(min_calls=4)


@pytest.mark.anyio
@pytest.mark.unit
async def test_ac5_toggle_bookmark_off_loop(http, rec, monkeypatch):
    """AC-5: POST /blog/posts/{slug}/bookmark runs off the event loop."""
    _setup(
        monkeypatch,
        rec,
        {
            ("blog_posts", "select"): {"id": "p-1"},
            ("blog_bookmarks", "select"): [],
        },
    )
    r = await http.post("/blog/posts/hello/bookmark")
    assert r.status_code == 200
    assert r.json()["bookmarked"] is True
    rec.assert_all_off_loop(min_calls=3)


@pytest.mark.anyio
@pytest.mark.unit
async def test_ac6_bookmarks_list_off_loop(http, rec, monkeypatch):
    """AC-6: GET /blog/bookmarks runs off the event loop."""
    _setup(
        monkeypatch,
        rec,
        {
            ("blog_bookmarks", "select"): [
                {"created_at": TS, "blog_posts": POST_ROW},
            ]
        },
    )
    r = await http.get("/blog/bookmarks")
    assert r.status_code == 200
    assert len(r.json()["data"]) == 1
    rec.assert_all_off_loop(min_calls=1)


@pytest.mark.anyio
@pytest.mark.unit
async def test_ac7_admin_create_off_loop(http, rec, monkeypatch):
    """AC-7: POST /blog/admin/posts (slug check, insert, tags, author)."""
    _setup(
        monkeypatch,
        rec,
        {
            ("blog_posts", "select"): _posts,
            ("blog_posts", "insert"): [POST_ROW],
            ("blog_tags", "select"): [{"tag": "a"}],
            ("profiles", "select"): PROFILE,
        },
        admin=True,
    )
    body = {"title": "Hello", "excerpt": "Ex", "category": "Research", "tags": ["a"]}
    r = await http.post("/blog/admin/posts", json=body)
    assert r.status_code == 200
    assert r.json()["success"] is True
    rec.assert_all_off_loop(min_calls=5)


@pytest.mark.anyio
@pytest.mark.unit
async def test_ac8_admin_list_off_loop(http, rec, monkeypatch):
    """AC-8: GET /blog/admin/posts (list, count, per-post tags/author)."""
    _setup(
        monkeypatch,
        rec,
        {
            ("blog_posts", "select"): SimpleNamespace(data=[POST_ROW], count=1),
            ("blog_tags", "select"): [{"tag": "a"}],
            ("profiles", "select"): PROFILE,
        },
        admin=True,
    )
    r = await http.get("/blog/admin/posts")
    assert r.status_code == 200
    assert r.json()["pagination"]["total"] == 1
    rec.assert_all_off_loop(min_calls=4)


@pytest.mark.anyio
@pytest.mark.unit
async def test_ac9_admin_get_off_loop(http, rec, monkeypatch):
    """AC-9: GET /blog/admin/posts/{id} runs off the event loop."""
    _setup(
        monkeypatch,
        rec,
        {
            ("blog_posts", "select"): POST_ROW,
            ("blog_tags", "select"): [{"tag": "a"}],
            ("profiles", "select"): PROFILE,
        },
        admin=True,
    )
    r = await http.get("/blog/admin/posts/p-1")
    assert r.status_code == 200
    rec.assert_all_off_loop(min_calls=3)


@pytest.mark.anyio
@pytest.mark.unit
async def test_ac10_admin_update_off_loop(http, rec, monkeypatch):
    """AC-10: PUT /blog/admin/posts/{id} with slug change and tags."""
    _setup(
        monkeypatch,
        rec,
        {
            ("blog_posts", "select"): _posts,
            ("blog_posts", "update"): [POST_ROW],
            ("blog_tags", "select"): [{"tag": "b"}],
            ("blog_tags", "delete"): [],
            ("blog_tags", "insert"): [{"tag": "b"}],
            ("profiles", "select"): PROFILE,
        },
        admin=True,
    )
    body = {"title": "New", "slug": "new-slug", "tags": ["b"]}
    r = await http.put("/blog/admin/posts/p-1", json=body)
    assert r.status_code == 200
    assert r.json()["success"] is True
    rec.assert_all_off_loop(min_calls=8)


@pytest.mark.anyio
@pytest.mark.unit
async def test_ac11_admin_delete_off_loop(http, rec, monkeypatch):
    """AC-11: DELETE /blog/admin/posts/{id} runs off the event loop."""
    _setup(
        monkeypatch,
        rec,
        {("blog_posts", "select"): POST_ROW, ("blog_posts", "update"): [POST_ROW]},
        admin=True,
    )
    r = await http.delete("/blog/admin/posts/p-1")
    assert r.status_code == 200
    assert r.json()["deleted_id"] == "p-1"
    rec.assert_all_off_loop(min_calls=2)


@pytest.mark.anyio
@pytest.mark.unit
async def test_ac12_admin_stats_off_loop(http, rec, monkeypatch):
    """AC-12: GET /blog/admin/stats runs off the event loop."""
    _setup(
        monkeypatch,
        rec,
        {("blog_posts", "select"): [POST_ROW]},
        admin=True,
    )
    r = await http.get("/blog/admin/stats")
    assert r.status_code == 200
    assert r.json()["total_posts"] == 1
    rec.assert_all_off_loop(min_calls=1)


def _raise_postgrest(_builder):
    raise PostgrestAPIError({"message": "boom", "code": "XX000"})


@pytest.mark.anyio
async def test_error_in_thread_still_maps_to_500(http, rec, monkeypatch):
    """A PostgrestAPIError raised in the worker thread keeps the 500 mapping."""
    _setup(
        monkeypatch,
        rec,
        {("rpc:list_public_blog_posts", "rpc"): _raise_postgrest},
    )
    r = await http.get("/blog/posts")
    assert r.status_code == 500
    assert r.json()["detail"] == "Failed to fetch blog posts"
    rec.assert_all_off_loop(min_calls=1)
