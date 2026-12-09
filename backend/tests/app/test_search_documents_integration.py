"""API integration tests for document search using in-process fakes only."""

from typing import Any

import pytest

from app.server import app

pytestmark = pytest.mark.unit


@pytest.fixture(autouse=True)
def _clear_overrides():
    yield
    app.dependency_overrides.clear()


async def test_documents_search_falls_back_when_meilisearch_not_configured(
    authenticated_client,
    monkeypatch,
):
    """AC-1: an unconfigured Meilisearch degrades to Postgres, not a 503."""
    import app.api.search as search_mod

    for env in (
        "MEILISEARCH_URL",
        "MEILISEARCH_INTERNAL_URL",
        "MEILISEARCH_SEARCH_KEY",
        "MEILISEARCH_API_KEY",
        "MEILISEARCH_ADMIN_KEY",
        "MEILI_MASTER_KEY",
    ):
        monkeypatch.delenv(env, raising=False)

    async def fake_db(*_a: Any, **_k: Any) -> dict[str, Any]:
        return {
            "hits": [{"id": "db-1"}],
            "query": "vat",
            "processingTimeMs": 1,
            "estimatedTotalHits": 1,
            "search_mode": "db_fallback",
        }

    # raising=False: the import is added by the fallback implementation.
    monkeypatch.setattr(search_mod, "db_documents_search", fake_db, raising=False)

    response = await authenticated_client.get(
        "/api/search/documents", params={"q": "vat"}
    )

    assert response.status_code == 200
    assert response.json()["search_mode"] == "db_fallback"


async def test_documents_search_returns_pagination_metadata(authenticated_client):
    from app.api.search import get_search_service

    class FakeSearchService:
        configured = True

        async def documents_search(
            self,
            query: str,
            limit: int = 10,
            offset: int = 0,
            filters: str | None = None,
            semantic_ratio: float = 0.6,
        ) -> dict[str, Any]:
            assert query == "appeal"
            assert limit == 5
            assert offset == 0
            assert filters == "base_num_victims >= 1"
            return {
                "hits": [
                    {"id": f"doc-{i}", "title": f"Doc {i}", "jurisdiction": "UK"}
                    for i in range(5)
                ],
                "query": query,
                "processingTimeMs": 12,
                "estimatedTotalHits": 42,
            }

    app.dependency_overrides[get_search_service] = lambda: FakeSearchService()

    response = await authenticated_client.get(
        "/api/search/documents",
        params={
            "q": "appeal",
            "limit": 5,
            "offset": 0,
            "filters": "base_num_victims >= 1",
        },
    )

    assert response.status_code == 200
    payload = response.json()
    assert len(payload["documents"]) == 5
    assert payload["query_time_ms"] == 12
    assert payload["total_count"] == 42
    pagination = payload["pagination"]
    assert pagination["offset"] == 0
    assert pagination["limit"] == 5
    assert pagination["loaded_count"] == 5
    assert pagination["estimated_total"] == 42
    assert pagination["has_more"] is True
    assert pagination["next_offset"] == 5


async def test_documents_search_signals_no_more_pages(authenticated_client):
    from app.api.search import get_search_service

    class FakeSearchService:
        configured = True

        async def documents_search(
            self,
            query: str,
            limit: int = 10,
            offset: int = 0,
            filters: str | None = None,
            semantic_ratio: float = 0.6,
        ) -> dict[str, Any]:
            return {
                "hits": [{"id": "doc-1"}],
                "query": query,
                "processingTimeMs": 3,
                "estimatedTotalHits": 1,
            }

    app.dependency_overrides[get_search_service] = lambda: FakeSearchService()

    response = await authenticated_client.get(
        "/api/search/documents", params={"q": "appeal"}
    )

    payload = response.json()
    pagination = payload["pagination"]
    assert pagination["has_more"] is False
    assert pagination["next_offset"] is None


async def test_documents_search_backend_failure_is_typed_503_without_leak(
    authenticated_client, monkeypatch
):
    """AC-1: Meilisearch failure with Postgres also down is a typed 503.

    The exception text used to be echoed in a 502; it must not reach the client.
    """
    import app.api.search as search_mod
    from app.api.search import get_search_service

    class FakeSearchService:
        configured = True

        async def documents_search(
            self,
            query: str,
            limit: int = 10,
            offset: int = 0,
            filters: str | None = None,
            semantic_ratio: float = 0.6,
        ) -> dict[str, Any]:
            raise RuntimeError("upstream timeout")

    async def db_down(*_a: Any, **_k: Any) -> dict[str, Any]:
        raise RuntimeError("db down")

    monkeypatch.setattr(search_mod, "db_documents_search", db_down, raising=False)
    app.dependency_overrides[get_search_service] = lambda: FakeSearchService()

    response = await authenticated_client.get(
        "/api/search/documents", params={"q": "appeal"}
    )

    assert response.status_code == 503
    assert response.json()["detail"]["code"] == "SEARCH_UNAVAILABLE"
    assert "upstream timeout" not in response.text


async def test_documents_search_accepts_empty_query(authenticated_client):
    """Match-all (no `q`) should be allowed for browse-by-filter use cases."""
    from app.api.search import get_search_service

    class FakeSearchService:
        configured = True

        async def documents_search(
            self,
            query: str,
            limit: int = 10,
            offset: int = 0,
            filters: str | None = None,
            semantic_ratio: float = 0.6,
        ) -> dict[str, Any]:
            assert query == ""
            return {
                "hits": [{"id": "doc-1"}],
                "query": "",
                "processingTimeMs": 1,
                "estimatedTotalHits": 100,
            }

    app.dependency_overrides[get_search_service] = lambda: FakeSearchService()

    response = await authenticated_client.get("/api/search/documents", params={"q": ""})

    assert response.status_code == 200
    assert response.json()["pagination"]["estimated_total"] == 100
