"""Unit tests for search analytics recording, autocomplete analytics, and eval export."""

from unittest.mock import MagicMock, patch

import pytest

from app.services import search_analytics as search_analytics_module
from app.services.search_analytics import (
    export_eval_queries,
    get_trending_topics,
    get_user_search_history,
    get_user_topic_clicks,
    record_search_query,
)


class TestRecordSearchQuery:
    """Test the fire-and-forget analytics recorder."""

    @patch("app.services.search_analytics.supabase_client")
    def test_inserts_row(self, mock_client):
        mock_table = MagicMock()
        mock_client.table.return_value = mock_table
        mock_table.insert.return_value = mock_table
        mock_table.execute.return_value = MagicMock(data=[{"id": 1}])

        record_search_query("contract law", hit_count=5, processing_ms=12)

        mock_client.table.assert_called_once_with("search_analytics")
        insert_arg = mock_table.insert.call_args[0][0]
        assert insert_arg["query"] == "contract law"
        assert insert_arg["hit_count"] == 5
        assert insert_arg["processing_ms"] == 12

    @patch("app.services.search_analytics.supabase_client")
    def test_inserts_topic_hits_count(self, mock_client):
        """topic_hits_count is stored alongside document hit_count."""
        mock_table = MagicMock()
        mock_client.table.return_value = mock_table
        mock_table.insert.return_value = mock_table
        mock_table.execute.return_value = MagicMock(data=[{"id": 2}])

        record_search_query(
            "narkomania", hit_count=8, processing_ms=15, topic_hits_count=3
        )

        insert_arg = mock_table.insert.call_args[0][0]
        assert insert_arg["topic_hits_count"] == 3

    @patch("app.services.search_analytics.supabase_client")
    def test_topic_hits_count_defaults_to_none(self, mock_client):
        """Omitting topic_hits_count stores NULL (backward-compatible)."""
        mock_table = MagicMock()
        mock_client.table.return_value = mock_table
        mock_table.insert.return_value = mock_table
        mock_table.execute.return_value = MagicMock(data=[{"id": 3}])

        record_search_query("tort", hit_count=4)

        insert_arg = mock_table.insert.call_args[0][0]
        assert insert_arg["topic_hits_count"] is None

    @patch("app.services.search_analytics.supabase_client")
    def test_zero_topic_hits_count_stored(self, mock_client):
        """A count of zero (topics index returned nothing) is stored explicitly."""
        mock_table = MagicMock()
        mock_client.table.return_value = mock_table
        mock_table.insert.return_value = mock_table
        mock_table.execute.return_value = MagicMock(data=[{"id": 4}])

        record_search_query("gibberish", hit_count=0, topic_hits_count=0)

        insert_arg = mock_table.insert.call_args[0][0]
        assert insert_arg["topic_hits_count"] == 0

    @patch("app.services.search_analytics.supabase_client")
    def test_inserts_user_id(self, mock_client):
        """user_id is forwarded to the insert payload when provided."""
        mock_table = MagicMock()
        mock_client.table.return_value = mock_table
        mock_table.insert.return_value = mock_table
        mock_table.execute.return_value = MagicMock(data=[{"id": 5}])

        record_search_query("nemo", hit_count=1, user_id="user-abc")

        insert_arg = mock_table.insert.call_args[0][0]
        assert insert_arg["user_id"] == "user-abc"

    @patch("app.services.search_analytics.supabase_client")
    def test_user_id_defaults_to_none(self, mock_client):
        """Omitting user_id stores NULL (anonymous traffic)."""
        mock_table = MagicMock()
        mock_client.table.return_value = mock_table
        mock_table.insert.return_value = mock_table
        mock_table.execute.return_value = MagicMock(data=[{"id": 6}])

        record_search_query("anon", hit_count=2)

        insert_arg = mock_table.insert.call_args[0][0]
        assert insert_arg["user_id"] is None

    @patch("app.services.search_analytics.supabase_client")
    def test_truncates_long_query(self, mock_client):
        mock_table = MagicMock()
        mock_client.table.return_value = mock_table
        mock_table.insert.return_value = mock_table
        mock_table.execute.return_value = MagicMock(data=[])

        long_query = "x" * 1000
        record_search_query(long_query, hit_count=0)

        insert_arg = mock_table.insert.call_args[0][0]
        assert len(insert_arg["query"]) == 500

    @patch("app.services.search_analytics.supabase_client")
    def test_inserts_guest_session_id(self, mock_client):
        """AC-2: the guest session id is stored on the row."""
        mock_table = MagicMock()
        mock_client.table.return_value = mock_table
        mock_table.insert.return_value = mock_table
        mock_table.execute.return_value = MagicMock(data=[{"id": 1}])

        record_search_query("vat", hit_count=1, guest_session_id="sess-1")

        insert_arg = mock_table.insert.call_args[0][0]
        assert insert_arg["guest_session_id"] == "sess-1"

    @patch("app.services.search_analytics.supabase_client")
    def test_guest_session_id_defaults_to_none(self, mock_client):
        """AC-2: omitting it stores NULL (backward-compatible)."""
        mock_table = MagicMock()
        mock_client.table.return_value = mock_table
        mock_table.insert.return_value = mock_table
        mock_table.execute.return_value = MagicMock(data=[{"id": 1}])

        record_search_query("vat", hit_count=1)

        insert_arg = mock_table.insert.call_args[0][0]
        assert insert_arg["guest_session_id"] is None

    @patch("app.services.search_analytics.supabase_client", None)
    def test_noop_without_supabase(self):
        # Should not raise
        record_search_query("test", hit_count=0)

    @patch("app.services.search_analytics.supabase_client")
    def test_swallows_exceptions(self, mock_client):
        mock_client.table.side_effect = RuntimeError("db down")
        # Should not raise
        record_search_query("test", hit_count=0)


class TestExportEvalQueries:
    """Test the eval query export function."""

    @pytest.mark.anyio
    @patch("app.services.search_analytics.supabase_client", None)
    async def test_returns_empty_without_supabase(self):
        result = await export_eval_queries()
        assert result["queries"] == []
        assert "error" in result["metadata"]

    @pytest.mark.anyio
    @patch("app.services.search_analytics.supabase_client")
    async def test_exports_from_rpc(self, mock_client):
        """Test that export_eval_queries uses the RPC and returns deduped queries."""
        mock_rpc = MagicMock()
        mock_client.rpc.return_value = mock_rpc
        mock_rpc.execute.return_value = MagicMock(
            data=[
                {
                    "query": "contract law",
                    "search_count": 10,
                    "avg_hits": 5.2,
                    "avg_processing_ms": 120.0,
                },
                {
                    "query": "tort liability",
                    "search_count": 3,
                    "avg_hits": 8.0,
                    "avg_processing_ms": 95.0,
                },
            ]
        )

        # Mock feedback table returning empty
        mock_table = MagicMock()
        mock_client.table.return_value = mock_table
        mock_select = MagicMock()
        mock_table.select.return_value = mock_select
        mock_gte = MagicMock()
        mock_select.gte.return_value = mock_gte
        mock_order = MagicMock()
        mock_gte.order.return_value = mock_order
        mock_order.limit.return_value = mock_order
        mock_order.execute.return_value = MagicMock(data=[])

        result = await export_eval_queries(days=7, min_frequency=1)

        assert len(result["queries"]) == 2
        assert result["queries"][0]["query"] == "contract law"
        assert result["queries"][0]["query_source"] == "user_logs"
        assert result["queries"][0]["frequency"] == 10
        assert result["queries"][0]["has_ground_truth"] is False
        assert result["metadata"]["total_queries"] == 2
        assert result["metadata"]["unlabeled_queries"] == 2

    @pytest.mark.anyio
    @patch("app.services.search_analytics.supabase_client")
    async def test_merges_feedback_labels(self, mock_client):
        """Test that feedback labels are attached to matching queries."""
        mock_rpc = MagicMock()
        mock_client.rpc.return_value = mock_rpc
        mock_rpc.execute.return_value = MagicMock(
            data=[
                {
                    "query": "contract law",
                    "search_count": 5,
                    "avg_hits": 3.0,
                    "avg_processing_ms": 100.0,
                },
            ]
        )

        # Mock feedback table
        mock_table = MagicMock()
        mock_client.table.return_value = mock_table
        mock_select = MagicMock()
        mock_table.select.return_value = mock_select
        mock_gte = MagicMock()
        mock_select.gte.return_value = mock_gte
        mock_order = MagicMock()
        mock_gte.order.return_value = mock_order
        mock_order.limit.return_value = mock_order
        mock_order.execute.return_value = MagicMock(
            data=[
                {
                    "search_query": "contract law",
                    "document_id": "doc-123",
                    "rating": "relevant",
                    "result_position": 1,
                    "reason": "exact match",
                },
                {
                    "search_query": "employment dispute",
                    "document_id": "doc-456",
                    "rating": "not_relevant",
                    "result_position": 3,
                    "reason": None,
                },
            ]
        )

        result = await export_eval_queries(days=30)

        # "contract law" from logs + has feedback
        contract = next(q for q in result["queries"] if q["query"] == "contract law")
        assert contract["has_ground_truth"] is True
        assert len(contract["relevance_labels"]) == 1
        assert contract["relevance_labels"][0]["rating"] == "relevant"

        # "employment dispute" from feedback only
        employment = next(
            q for q in result["queries"] if "employment" in q["query"].lower()
        )
        assert employment["query_source"] == "feedback_rated"
        assert employment["has_ground_truth"] is True
        assert employment["frequency"] == 0

        assert result["metadata"]["labeled_queries"] == 2
        assert result["metadata"]["source_breakdown"]["feedback_rated"] == 1

    @pytest.mark.anyio
    @patch("app.services.search_analytics.supabase_client")
    async def test_deduplicates_case_insensitive(self, mock_client):
        """Test that queries are deduped case-insensitively."""
        mock_rpc = MagicMock()
        mock_client.rpc.return_value = mock_rpc
        mock_rpc.execute.return_value = MagicMock(
            data=[
                {
                    "query": "Contract Law",
                    "search_count": 3,
                    "avg_hits": 2.0,
                    "avg_processing_ms": 50.0,
                },
                {
                    "query": "contract law",
                    "search_count": 5,
                    "avg_hits": 3.0,
                    "avg_processing_ms": 60.0,
                },
            ]
        )

        # No feedback
        mock_table = MagicMock()
        mock_client.table.return_value = mock_table
        mock_select = MagicMock()
        mock_table.select.return_value = mock_select
        mock_gte = MagicMock()
        mock_select.gte.return_value = mock_gte
        mock_order = MagicMock()
        mock_gte.order.return_value = mock_order
        mock_order.limit.return_value = mock_order
        mock_order.execute.return_value = MagicMock(data=[])

        result = await export_eval_queries()

        # Only one query after dedup (first one wins)
        assert len(result["queries"]) == 1
        assert result["queries"][0]["query"] == "Contract Law"

    @pytest.mark.anyio
    @patch("app.services.search_analytics.supabase_client")
    async def test_skip_feedback_when_disabled(self, mock_client):
        """Test include_feedback=False skips the feedback fetch."""
        mock_rpc = MagicMock()
        mock_client.rpc.return_value = mock_rpc
        mock_rpc.execute.return_value = MagicMock(
            data=[
                {
                    "query": "test",
                    "search_count": 1,
                    "avg_hits": 1.0,
                    "avg_processing_ms": 10.0,
                },
            ]
        )

        result = await export_eval_queries(include_feedback=False)

        # Should NOT call .table("search_feedback")
        mock_client.table.assert_not_called()
        assert len(result["queries"]) == 1
        assert result["queries"][0]["has_ground_truth"] is False

    @pytest.mark.anyio
    @patch("app.services.search_analytics.supabase_client")
    async def test_min_frequency_filter(self, mock_client):
        """Test that min_frequency filters out low-frequency queries."""
        mock_rpc = MagicMock()
        mock_client.rpc.return_value = mock_rpc
        mock_rpc.execute.return_value = MagicMock(
            data=[
                {
                    "query": "popular",
                    "search_count": 10,
                    "avg_hits": 5.0,
                    "avg_processing_ms": 50.0,
                },
                {
                    "query": "rare",
                    "search_count": 1,
                    "avg_hits": 1.0,
                    "avg_processing_ms": 20.0,
                },
            ]
        )

        result = await export_eval_queries(min_frequency=5, include_feedback=False)

        assert len(result["queries"]) == 1
        assert result["queries"][0]["query"] == "popular"


class TestGetUserSearchHistory:
    """Tests for the per-user history RPC consumer."""

    @pytest.mark.anyio
    @patch("app.services.search_analytics.supabase_client", None)
    async def test_returns_empty_without_supabase(self):
        result = await get_user_search_history(user_id="u-1")
        assert result == []

    @pytest.mark.anyio
    @patch("app.services.search_analytics.supabase_client")
    async def test_passes_args_to_rpc(self, mock_client):
        mock_rpc = MagicMock()
        mock_client.rpc.return_value = mock_rpc
        mock_rpc.execute.return_value = MagicMock(
            data=[
                {
                    "query": "vat fraud",
                    "hit_count": 12,
                    "topic_hits_count": 3,
                    "processing_ms": 45,
                    "filters": None,
                    "created_at": "2026-05-13T08:00:00+00:00",
                }
            ]
        )

        rows = await get_user_search_history(user_id="u-1", days=14, limit=25)

        mock_client.rpc.assert_called_once_with(
            "get_user_search_history",
            {"p_user_id": "u-1", "days_back": 14, "max_results": 25},
        )
        assert rows[0]["query"] == "vat fraud"

    @pytest.mark.anyio
    @patch("app.services.search_analytics.supabase_client")
    async def test_swallows_rpc_errors(self, mock_client):
        mock_client.rpc.side_effect = RuntimeError("db down")
        result = await get_user_search_history(user_id="u-1")
        assert result == []


class TestUserHistoryEndpoint:
    """Tests for GET /api/search/analytics/history."""

    @pytest.mark.anyio
    async def test_requires_auth(self, client, valid_api_headers):
        """No JWT → 401/403 from get_current_user."""
        response = await client.get(
            "/api/search/analytics/history",
            headers=valid_api_headers,
        )
        assert response.status_code in (401, 403)

    @pytest.mark.anyio
    @patch("app.api.search.get_user_search_history")
    async def test_returns_history_for_authenticated_user(
        self, mock_history, client, valid_api_headers
    ):
        """Authenticated caller gets their history; user.id forwarded to service."""
        from app.core.auth_jwt import AuthenticatedUser, get_current_user
        from app.server import app

        async def fake_user():
            return AuthenticatedUser(
                {"id": "user-xyz", "email": "u@example.com", "role": "authenticated"},
                access_token="tok",
            )

        app.dependency_overrides[get_current_user] = fake_user

        async def fake_history(*, user_id, days, limit):
            assert user_id == "user-xyz"
            return [
                {
                    "query": "narkomania",
                    "hit_count": 7,
                    "topic_hits_count": 2,
                    "processing_ms": 33,
                    "filters": None,
                    "created_at": "2026-05-13T09:00:00+00:00",
                }
            ]

        mock_history.side_effect = fake_history

        try:
            response = await client.get(
                "/api/search/analytics/history?days=7&limit=10",
                headers=valid_api_headers,
            )
        finally:
            app.dependency_overrides.clear()

        assert response.status_code == 200
        body = response.json()
        assert body[0]["query"] == "narkomania"
        assert body[0]["hit_count"] == 7
        mock_history.assert_awaited_once()
        kwargs = mock_history.call_args.kwargs
        assert kwargs["user_id"] == "user-xyz"
        assert kwargs["days"] == 7
        assert kwargs["limit"] == 10

    @pytest.mark.anyio
    @patch("app.api.search.clear_user_search_history")
    async def test_delete_history_endpoint(self, mock_clear, client, valid_api_headers):
        """Authenticated caller can clear their history via DELETE."""
        from app.core.auth_jwt import AuthenticatedUser, get_current_user
        from app.server import app

        async def fake_user():
            return AuthenticatedUser(
                {"id": "user-xyz", "email": "u@example.com", "role": "authenticated"},
                access_token="tok",
            )

        app.dependency_overrides[get_current_user] = fake_user
        mock_clear.return_value = True

        try:
            response = await client.delete(
                "/api/search/analytics/history",
                headers=valid_api_headers,
            )
        finally:
            app.dependency_overrides.clear()

        assert response.status_code == 200
        assert response.json() == {"success": True}
        mock_clear.assert_awaited_once_with("user-xyz")


class TestSyncStatus:
    """Test the sync status tracker."""

    def test_record_and_get(self):
        from app.services.sync_status import (
            get_sync_status,
            record_sync_completed,
        )

        record_sync_completed(total_synced=42)
        status = get_sync_status()

        assert status["status"] == "ok"
        assert status["total_synced"] == 42
        assert status["lag_seconds"] is not None
        assert status["lag_seconds"] < 5  # just recorded

    def test_record_failure(self):
        from app.services.sync_status import (
            get_sync_status,
            record_sync_completed,
            record_sync_failed,
        )

        record_sync_completed(total_synced=10)
        record_sync_failed("connection timeout")
        status = get_sync_status()

        assert status["last_error"] == "connection timeout"
        assert status["last_error_at"] is not None

    def test_unknown_when_never_synced(self):
        import app.services.sync_status as mod

        # Reset module state
        original = mod._last_sync
        mod._last_sync = None
        try:
            # With no Redis either, should return unknown
            with patch.object(mod, "_get_redis", return_value=None):
                status = mod.get_sync_status()
                assert status["status"] == "unknown"
        finally:
            mod._last_sync = original


class TestAnalyticsEndpointsAuth:
    """Prove that /analytics/popular, /zero-results, and /eval-queries
    require a valid API key (fixes #164)."""

    @pytest.mark.anyio
    async def test_popular_queries_requires_api_key(self, client):
        """No API key -> 403 from APIKeyHeader."""
        response = await client.get("/api/search/analytics/popular")
        assert response.status_code in (401, 403)

    @pytest.mark.anyio
    async def test_popular_queries_rejects_invalid_key(self, client):
        """Wrong API key -> 401."""
        response = await client.get(
            "/api/search/analytics/popular",
            headers={"X-API-Key": "wrong-key"},
        )
        assert response.status_code == 401

    @pytest.mark.anyio
    @patch("app.api.search.get_popular_queries")
    async def test_popular_queries_accepts_valid_key(
        self, mock_popular, client, valid_api_headers
    ):
        """Valid API key -> 200."""
        mock_popular.return_value = []
        response = await client.get(
            "/api/search/analytics/popular",
            headers=valid_api_headers,
        )
        assert response.status_code == 200

    @pytest.mark.anyio
    async def test_zero_results_requires_api_key(self, client):
        """No API key -> 403 from APIKeyHeader."""
        response = await client.get("/api/search/analytics/zero-results")
        assert response.status_code in (401, 403)

    @pytest.mark.anyio
    async def test_zero_results_rejects_invalid_key(self, client):
        """Wrong API key -> 401."""
        response = await client.get(
            "/api/search/analytics/zero-results",
            headers={"X-API-Key": "wrong-key"},
        )
        assert response.status_code == 401

    @pytest.mark.anyio
    @patch("app.api.search.get_zero_result_queries")
    async def test_zero_results_accepts_valid_key(
        self, mock_zero, client, valid_api_headers
    ):
        """Valid API key -> 200."""
        mock_zero.return_value = []
        response = await client.get(
            "/api/search/analytics/zero-results",
            headers=valid_api_headers,
        )
        assert response.status_code == 200

    @pytest.mark.anyio
    async def test_eval_queries_requires_api_key(self, client):
        """No API key -> 403 from APIKeyHeader."""
        response = await client.get("/api/search/analytics/eval-queries")
        assert response.status_code in (401, 403)

    @pytest.mark.anyio
    async def test_eval_queries_rejects_invalid_key(self, client):
        """Wrong API key -> 401."""
        response = await client.get(
            "/api/search/analytics/eval-queries",
            headers={"X-API-Key": "wrong-key"},
        )
        assert response.status_code == 401

    @pytest.mark.anyio
    @patch("app.api.search.export_eval_queries")
    async def test_eval_queries_accepts_valid_key_when_researcher_key_unset(
        self, mock_export, client, valid_api_headers, monkeypatch
    ):
        """When RESEARCHER_API_KEY is not set, any valid key works."""
        import app.api.search as search_mod

        monkeypatch.setattr(search_mod, "RESEARCHER_API_KEY", None)
        mock_export.return_value = {
            "queries": [],
            "metadata": {
                "exported_at": "2026-01-01T00:00:00Z",
                "days": 30,
                "min_frequency": 1,
                "total_queries": 0,
                "labeled_queries": 0,
                "unlabeled_queries": 0,
                "source_breakdown": {},
            },
        }
        response = await client.get(
            "/api/search/analytics/eval-queries",
            headers=valid_api_headers,
        )
        assert response.status_code == 200

    @pytest.mark.anyio
    async def test_eval_queries_rejects_non_researcher_key_when_researcher_key_set(
        self, client, valid_api_headers, monkeypatch
    ):
        """When RESEARCHER_API_KEY is set, a regular API key is rejected with 403."""
        import app.api.search as search_mod

        monkeypatch.setattr(search_mod, "RESEARCHER_API_KEY", "special-researcher-key")
        response = await client.get(
            "/api/search/analytics/eval-queries",
            headers=valid_api_headers,  # valid BACKEND_API_KEY, but NOT researcher key
        )
        assert response.status_code == 403

    @pytest.mark.anyio
    @patch("app.api.search.export_eval_queries")
    async def test_eval_queries_accepts_researcher_key_when_set(
        self, mock_export, client, monkeypatch
    ):
        """When RESEARCHER_API_KEY is set, the researcher key is accepted."""
        import app.api.search as search_mod

        researcher_key = "special-researcher-key"
        monkeypatch.setattr(search_mod, "RESEARCHER_API_KEY", researcher_key)
        mock_export.return_value = {
            "queries": [],
            "metadata": {
                "exported_at": "2026-01-01T00:00:00Z",
                "days": 30,
                "min_frequency": 1,
                "total_queries": 0,
                "labeled_queries": 0,
                "unlabeled_queries": 0,
                "source_breakdown": {},
            },
        }

        from app.auth import verify_api_key
        from app.server import app

        # Override verify_api_key to accept and return the researcher key
        async def mock_verify():
            return researcher_key

        app.dependency_overrides[verify_api_key] = mock_verify
        try:
            response = await client.get(
                "/api/search/analytics/eval-queries",
                headers={"X-API-Key": researcher_key},
            )
        finally:
            app.dependency_overrides.pop(verify_api_key, None)

        assert response.status_code == 200


# ── Topic analytics surface (issue #229) ─────────────────────────────────


class TestGetTrendingTopics:
    """Tests for the trending-topics RPC consumer."""

    @pytest.mark.anyio
    @patch("app.services.search_analytics.supabase_client", None)
    async def test_returns_empty_without_supabase(self):
        assert await get_trending_topics() == []

    @pytest.mark.anyio
    @patch("app.services.search_analytics.supabase_client")
    async def test_passes_args_to_rpc(self, mock_client):
        mock_rpc = MagicMock()
        mock_client.rpc.return_value = mock_rpc
        mock_rpc.execute.return_value = MagicMock(
            data=[
                {
                    "topic_id": "fraud",
                    "click_count": 9,
                    "pl_count": 6,
                    "uk_count": 3,
                    "other_count": 0,
                    "last_clicked": "2026-05-13T08:00:00+00:00",
                }
            ]
        )

        rows = await get_trending_topics(days=14, limit=5)

        mock_client.rpc.assert_called_once_with(
            "get_trending_topics",
            {"days_back": 14, "max_results": 5},
        )
        assert rows[0]["topic_id"] == "fraud"
        assert rows[0]["pl_count"] == 6

    @pytest.mark.anyio
    @patch("app.services.search_analytics.supabase_client")
    async def test_swallows_rpc_errors(self, mock_client):
        mock_client.rpc.side_effect = RuntimeError("db down")
        assert await get_trending_topics() == []


class TestGetUserTopicClicks:
    """Tests for the per-user topic-clicks RPC consumer."""

    @pytest.mark.anyio
    @patch("app.services.search_analytics.supabase_client", None)
    async def test_returns_empty_without_supabase(self):
        assert await get_user_topic_clicks(user_id="u-1") == []

    @pytest.mark.anyio
    @patch("app.services.search_analytics.supabase_client")
    async def test_passes_args_to_rpc(self, mock_client):
        mock_rpc = MagicMock()
        mock_client.rpc.return_value = mock_rpc
        mock_rpc.execute.return_value = MagicMock(
            data=[
                {
                    "topic_id": "homicide",
                    "click_count": 2,
                    "last_clicked": "2026-05-13T09:00:00+00:00",
                    "last_query": "zabójstwo",
                    "jurisdiction": "pl",
                }
            ]
        )

        rows = await get_user_topic_clicks(user_id="u-1", days=7, limit=20)

        mock_client.rpc.assert_called_once_with(
            "get_user_topic_clicks",
            {"p_user_id": "u-1", "days_back": 7, "max_results": 20},
        )
        assert rows[0]["topic_id"] == "homicide"

    @pytest.mark.anyio
    @patch("app.services.search_analytics.supabase_client")
    async def test_swallows_rpc_errors(self, mock_client):
        mock_client.rpc.side_effect = RuntimeError("db down")
        assert await get_user_topic_clicks(user_id="u-1") == []


class TestTrendingTopicsEndpoint:
    """Tests for GET /api/search/topics/trending."""

    @pytest.mark.anyio
    @patch("app.api.search.get_trending_topics")
    async def test_returns_trending(self, mock_trending, client, valid_api_headers):
        async def fake_trending(*, days, limit):
            assert days == 30 and limit == 20
            return [
                {
                    "topic_id": "fraud",
                    "click_count": 9,
                    "pl_count": 6,
                    "uk_count": 3,
                    "other_count": 0,
                    "last_clicked": "2026-05-13T08:00:00+00:00",
                }
            ]

        mock_trending.side_effect = fake_trending

        response = await client.get(
            "/api/search/topics/trending",
            headers=valid_api_headers,
        )

        assert response.status_code == 200
        body = response.json()
        assert body[0]["topic_id"] == "fraud"
        assert body[0]["uk_count"] == 3


class TestMyTopicClicksEndpoint:
    """Tests for GET /api/search/topics/my-clicks."""

    @pytest.mark.anyio
    async def test_requires_auth(self, client, valid_api_headers):
        """No JWT → 401/403 from get_current_user."""
        response = await client.get(
            "/api/search/topics/my-clicks",
            headers=valid_api_headers,
        )
        assert response.status_code in (401, 403)

    @pytest.mark.anyio
    @patch("app.api.search.get_user_topic_clicks")
    async def test_returns_clicks_for_authenticated_user(
        self, mock_clicks, client, valid_api_headers
    ):
        """Authenticated caller gets their clicks; user.id forwarded to service."""
        from app.core.auth_jwt import AuthenticatedUser, get_current_user
        from app.server import app

        async def fake_user():
            return AuthenticatedUser(
                {"id": "user-xyz", "email": "u@example.com", "role": "authenticated"},
                access_token="tok",
            )

        app.dependency_overrides[get_current_user] = fake_user

        async def fake_clicks(*, user_id, days, limit):
            assert user_id == "user-xyz"
            return [
                {
                    "topic_id": "homicide",
                    "click_count": 2,
                    "last_clicked": "2026-05-13T09:00:00+00:00",
                    "last_query": "zabójstwo",
                    "jurisdiction": "pl",
                }
            ]

        mock_clicks.side_effect = fake_clicks

        try:
            response = await client.get(
                "/api/search/topics/my-clicks?days=7&limit=10",
                headers=valid_api_headers,
            )
        finally:
            app.dependency_overrides.clear()

        assert response.status_code == 200
        body = response.json()
        assert body[0]["topic_id"] == "homicide"
        kwargs = mock_clicks.call_args.kwargs
        assert kwargs == {"user_id": "user-xyz", "days": 7, "limit": 10}


def _rekey_chain(mock_client, result):
    """table().update().eq().is_().execute() -> result; returns the update mock."""
    update = mock_client.table.return_value.update
    update.return_value.eq.return_value.is_.return_value.execute.return_value = result
    return update


class TestMigrateGuestSearches:
    """AC-3: re-key unowned guest rows to the authenticated user."""

    @pytest.mark.anyio
    @patch("app.services.search_analytics.supabase_client")
    async def test_updates_rows_and_returns_count(self, mock_client):
        update = _rekey_chain(mock_client, MagicMock(count=2, data=None))

        migrated = await search_analytics_module.migrate_guest_searches("s1", "u1")

        assert migrated == 2
        mock_client.table.assert_called_with("search_analytics")
        payload = update.call_args[0][0]
        # Owner set, and the cookie id cleared so no stitching key lingers.
        assert payload == {"user_id": "u1", "guest_session_id": None}
        assert update.call_args.kwargs.get("count") == "exact"
        eq = update.return_value.eq
        eq.assert_called_once_with("guest_session_id", "s1")
        eq.return_value.is_.assert_called_once_with("user_id", "null")

    @pytest.mark.anyio
    @patch("app.services.search_analytics.supabase_client")
    async def test_returns_zero_when_no_rows(self, mock_client):
        _rekey_chain(mock_client, MagicMock(count=0, data=None))

        assert await search_analytics_module.migrate_guest_searches("s1", "u1") == 0

    @pytest.mark.anyio
    @patch("app.services.search_analytics.supabase_client", None)
    async def test_raises_when_client_missing(self):
        with pytest.raises(RuntimeError):
            await search_analytics_module.migrate_guest_searches("s1", "u1")

    @pytest.mark.anyio
    @patch("app.services.search_analytics.supabase_client")
    async def test_propagates_db_errors(self, mock_client):
        update = mock_client.table.return_value.update
        update.return_value.eq.return_value.is_.return_value.execute.side_effect = (
            ValueError("db down")
        )

        with pytest.raises(ValueError, match="db down"):
            await search_analytics_module.migrate_guest_searches("s1", "u1")
