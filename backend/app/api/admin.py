"""
Admin API Endpoints

Provides admin-only endpoints for the admin panel UI.
All endpoints require admin role via the require_admin dependency.

Author: Juddges Backend Team
Date: 2026-02-23
"""

import asyncio
from datetime import UTC, datetime, timedelta
from typing import Any, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from loguru import logger
from pydantic import BaseModel, Field

from app.core.auth_jwt import (
    AuthenticatedUser,
    get_admin_supabase_client,
    require_admin,
)
from app.services.audit_service import log_audit_background
from app.services.retention_service import (
    DeletionRequestAlreadyCompletedError,
    DeletionRequestNotFoundError,
    RetentionService,
    SelfDeletionNotAllowedError,
)

router = APIRouter(prefix="/api/admin", tags=["Admin"])


# ===== Response Models =====


class PlatformStats(BaseModel):
    """Platform-wide overview statistics."""

    total_users: int = Field(description="Total registered users")
    total_documents: int = Field(description="Total documents in the platform")
    searches_today: int = Field(description="Number of searches performed today")
    active_sessions_24h: int = Field(description="Unique sessions active in last 24h")
    documents_added_this_week: int = Field(
        description="Documents added in the last 7 days"
    )


class UserListItem(BaseModel):
    """Single user entry in the admin user list."""

    id: str
    email: str | None = None
    created_at: str | None = None
    last_sign_in_at: str | None = None
    email_confirmed_at: str | None = None
    app_metadata: dict[str, Any] = Field(default_factory=dict)


class UserListResponse(BaseModel):
    """Paginated list of users."""

    users: list[UserListItem]
    page: int
    per_page: int
    total: int | None = None


class ActivityLogEntry(BaseModel):
    """Single activity log entry from the audit_logs table."""

    id: str
    user_id: str | None = None
    action_type: str | None = None
    created_at: str | None = None
    resource_type: str | None = None
    resource_id: str | None = None
    session_id: str | None = None


class SearchQueryEntry(BaseModel):
    """Single search query entry."""

    id: str
    user_id: str | None = None
    session_id: str | None = None
    query: str | None = None
    result_count: int | None = None
    # `search_analytics.filters` is a text column holding the filter
    # expression that was applied (e.g. `jurisdiction = "PL"`), not a JSON
    # object.
    filters: str | None = None
    duration_ms: int | None = None
    created_at: str | None = None


class SearchQueriesResponse(BaseModel):
    """Paginated search query response."""

    queries: list[SearchQueryEntry] = Field(default_factory=list)
    total: int = 0
    page: int = 1
    limit: int = 50


class DocumentStats(BaseModel):
    """Aggregated document statistics."""

    total: int = Field(default=0, description="Total number of documents")
    by_type: dict[str, int] = Field(default_factory=dict)
    by_country: dict[str, int] = Field(default_factory=dict)
    by_language: dict[str, int] = Field(default_factory=dict)
    added_this_week: int = Field(
        default=0, description="Documents added in the last 7 days"
    )


class ServiceHealthEntry(BaseModel):
    """Health status of a single service."""

    name: str
    status: str
    message: str | None = None
    error: str | None = None
    response_time_ms: float | None = None


class SystemHealthResponse(BaseModel):
    """Health status of all platform services."""

    status: str = "healthy"
    services: dict[str, ServiceHealthEntry] = Field(default_factory=dict)
    checked_at: str = ""


class ContentStats(BaseModel):
    """Blog/content statistics."""

    total_posts: int = 0
    published: int = 0
    drafts: int = 0
    total_views: int = 0


class IngestionStartRequest(BaseModel):
    """Parameters for triggering a background judgment-ingestion job (#104)."""

    polish: int = Field(default=0, ge=0, description="Polish judgments to ingest")
    uk: int = Field(default=0, ge=0, description="UK judgments to ingest")
    skip_polish: bool = Field(default=False, description="Skip Polish ingestion")
    skip_uk: bool = Field(default=False, description="Skip UK ingestion")
    no_embeddings: bool = Field(default=False, description="Skip generating embeddings")
    resume: bool = Field(default=False, description="Resume from last checkpoint")
    batch_size: int = Field(
        default=50, ge=1, le=1000, description="Documents per batch"
    )


class IngestionStartResponse(BaseModel):
    """Response returned after submitting an ingestion job."""

    task_id: str = Field(description="Celery task id; poll status with it")
    status: str = "PENDING"


class IngestionStatusResponse(BaseModel):
    """Current state of an ingestion job (progress, result, errors)."""

    task_id: str
    state: str = Field(description="Celery task state, e.g. PENDING/PROGRESS/SUCCESS")
    progress: dict[str, Any] | None = Field(
        default=None, description="Progress meta while running (processed/total/ETA)"
    )
    result: dict[str, Any] | None = Field(
        default=None, description="Final summary once completed"
    )
    error: str | None = Field(default=None, description="Error message if failed")


class DeletionRequestItem(BaseModel):
    """One GDPR erasure request in the operator queue (#506)."""

    id: str
    user_id: str | None = None
    request_type: str
    data_types: list[str] = Field(default_factory=list)
    status: str
    created_at: str | None = None
    started_at: str | None = None
    completed_at: str | None = None
    processed_by: str | None = None
    deletion_summary: dict[str, Any] = Field(default_factory=dict)
    error_message: str | None = None


class DeletionRequestListResponse(BaseModel):
    """Erasure requests awaiting an operator, oldest first."""

    requests: list[DeletionRequestItem]
    total: int


class DeletionRequestProcessResponse(BaseModel):
    """Outcome of carrying out one erasure request."""

    status: str
    request_id: str
    deletion_summary: dict[str, Any] = Field(default_factory=dict)
    timestamp: str


# ===== Endpoints =====


@router.get("/stats", response_model=PlatformStats)
async def get_platform_stats(
    admin: AuthenticatedUser = Depends(require_admin),
) -> PlatformStats:
    """
    Get platform-wide overview statistics.

    Returns aggregate counts for users, documents, searches, and active sessions.
    Individual sub-queries fail gracefully, returning zero on error.
    """
    client = get_admin_supabase_client()
    today_start = datetime.now(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
    last_24h = datetime.now(UTC) - timedelta(hours=24)
    last_week = datetime.now(UTC) - timedelta(days=7)

    # Total users via Supabase Auth Admin API
    # NOTE: gotrue-py does not expose a direct count endpoint. We paginate
    # through pages of users until we get an incomplete page or hit a safety
    # limit. If the limit is reached, a warning is logged because the count
    # may be an undercount.
    _USER_PAGE_SIZE = 1000
    _MAX_PAGES = 20  # Safety limit: up to 20,000 users before warning
    total_users = 0
    try:
        page = 1
        while page <= _MAX_PAGES:
            users_response = await asyncio.to_thread(
                client.auth.admin.list_users, page=page, per_page=_USER_PAGE_SIZE
            )
            if isinstance(users_response, list):
                batch_size = len(users_response)
            else:
                # Some gotrue-py versions return an object with .users attribute
                users_list = getattr(users_response, "users", users_response)
                batch_size = len(users_list) if users_list else 0

            total_users += batch_size

            # If we got fewer than a full page, we have reached the end
            if batch_size < _USER_PAGE_SIZE:
                break
            page += 1
        else:
            # Reached safety limit -- count may be truncated
            logger.warning(
                f"Admin stats: user count reached pagination limit "
                f"({_MAX_PAGES} pages x {_USER_PAGE_SIZE}). "
                f"Reported count ({total_users}) may be an undercount."
            )
    except Exception as e:
        # Broad catch: gotrue-py auth admin API may raise arbitrary exceptions
        # depending on version and network conditions.
        logger.warning(f"Admin stats: could not fetch user count: {e}")

    # Total documents
    total_documents = 0
    try:
        docs_response = await asyncio.to_thread(
            client.table("judgments").select("id", count="exact").execute
        )
        total_documents = docs_response.count or 0
    except Exception as e:
        logger.warning(f"Admin stats: could not fetch document count: {e}")

    # Searches today
    searches_today = 0
    try:
        searches_response = await asyncio.to_thread(
            client.table("search_analytics")
            .select("id", count="exact")
            .gte("created_at", today_start.isoformat())
            .execute
        )
        searches_today = searches_response.count or 0
    except Exception as e:
        logger.warning(f"Admin stats: could not fetch searches_today: {e}")

    # Active sessions in last 24h (distinct session_id in app_events table)
    active_sessions_24h = 0
    try:
        events_response = await asyncio.to_thread(
            client.table("app_events")
            .select("session_id")
            .gte("created_at", last_24h.isoformat())
            .not_.is_("session_id", "null")
            .execute
        )
        if events_response.data:
            active_sessions_24h = len(
                {
                    row["session_id"]
                    for row in events_response.data
                    if row.get("session_id")
                }
            )
    except Exception as e:
        logger.warning(f"Admin stats: could not fetch active sessions: {e}")

    # Documents added this week
    documents_added_this_week = 0
    try:
        recent_response = await asyncio.to_thread(
            client.table("judgments")
            .select("id", count="exact")
            .gte("created_at", last_week.isoformat())
            .execute
        )
        documents_added_this_week = recent_response.count or 0
    except Exception as e:
        logger.warning(f"Admin stats: could not fetch documents_added_this_week: {e}")

    logger.info(
        f"Admin stats fetched by {admin.email}: "
        f"users={total_users}, docs={total_documents}, "
        f"searches_today={searches_today}"
    )

    return PlatformStats(
        total_users=total_users,
        total_documents=total_documents,
        searches_today=searches_today,
        active_sessions_24h=active_sessions_24h,
        documents_added_this_week=documents_added_this_week,
    )


@router.get("/users", response_model=UserListResponse)
async def list_users(
    page: int = Query(default=1, ge=1, description="Page number (1-based)"),
    per_page: int = Query(default=20, ge=1, le=100, description="Users per page"),
    admin: AuthenticatedUser = Depends(require_admin),
) -> UserListResponse:
    """
    List all platform users with pagination.

    Uses the Supabase Auth Admin API, which bypasses RLS.
    Returns user id, email, created_at, last_sign_in_at, email_confirmed_at
    (None while the address is unconfirmed), and app_metadata.
    """
    client = get_admin_supabase_client()

    try:
        users_response = await asyncio.to_thread(
            client.auth.admin.list_users, page=page, per_page=per_page
        )

        # gotrue-py may return a plain list or an object depending on version
        if isinstance(users_response, list):
            raw_users = users_response
        else:
            raw_users = getattr(users_response, "users", users_response) or []

        users: list[UserListItem] = []
        for u in raw_users:
            # Each user may be a dict or a model instance
            if hasattr(u, "model_dump"):
                u_dict = u.model_dump()
            elif hasattr(u, "__dict__"):
                u_dict = u.__dict__
            else:
                u_dict = dict(u)

            confirmed_at = u_dict.get("email_confirmed_at") or u_dict.get(
                "confirmed_at"
            )

            users.append(
                UserListItem(
                    id=str(u_dict.get("id", "")),
                    email=u_dict.get("email"),
                    created_at=str(u_dict.get("created_at", "")) or None,
                    last_sign_in_at=str(u_dict.get("last_sign_in_at", "")) or None,
                    email_confirmed_at=(
                        confirmed_at.isoformat()
                        if isinstance(confirmed_at, datetime)
                        else str(confirmed_at)
                        if confirmed_at
                        else None
                    ),
                    app_metadata=u_dict.get("app_metadata") or {},
                )
            )

        logger.info(
            f"Admin user list fetched by {admin.email}: page={page}, count={len(users)}"
        )

        return UserListResponse(users=users, page=page, per_page=per_page)

    except HTTPException:
        raise
    except Exception as e:
        # Broad catch: gotrue-py list_users raises arbitrary exceptions across
        # versions; no stable base exception class is exposed publicly.
        logger.exception(f"Admin list_users failed: {e}")
        raise HTTPException(
            status_code=500,
            detail="Failed to retrieve user list from auth provider.",
        )


@router.get("/activity", response_model=list[ActivityLogEntry])
async def get_recent_activity(
    limit: int = Query(
        default=20, ge=1, le=100, description="Number of entries to return"
    ),
    admin: AuthenticatedUser = Depends(require_admin),
) -> list[ActivityLogEntry]:
    """
    Get recent platform-wide activity from the audit_logs table.

    Returns all users' activity ordered by most recent first.
    """
    client = get_admin_supabase_client()

    try:
        response = await asyncio.to_thread(
            client.table("audit_logs")
            .select(
                "id, user_id, action_type, created_at, resource_type, resource_id, session_id"
            )
            .order("created_at", desc=True)
            .limit(limit)
            .execute
        )

        entries: list[ActivityLogEntry] = []
        for row in response.data or []:
            entries.append(
                ActivityLogEntry(
                    id=str(row.get("id", "")),
                    user_id=row.get("user_id"),
                    action_type=row.get("action_type"),
                    created_at=row.get("created_at"),
                    resource_type=row.get("resource_type"),
                    resource_id=row.get("resource_id"),
                    session_id=row.get("session_id"),
                )
            )

        logger.info(f"Admin activity fetched by {admin.email}: {len(entries)} entries")
        return entries

    except HTTPException:
        raise
    except Exception as e:
        logger.exception(f"Admin get_recent_activity failed: {e}")
        raise HTTPException(
            status_code=500,
            detail="Failed to retrieve activity log from database.",
        )


@router.get("/search-queries", response_model=SearchQueriesResponse)
async def get_search_queries(
    limit: int = Query(
        default=50, ge=1, le=200, description="Number of queries to return"
    ),
    page: int = Query(default=1, ge=1, description="Page number (1-based)"),
    admin: AuthenticatedUser = Depends(require_admin),
) -> SearchQueriesResponse:
    """
    Get recent search queries across all users.

    Returns queries ordered by most recent first with optional pagination.
    """
    client = get_admin_supabase_client()
    offset = (page - 1) * limit

    # Get total count
    total = 0
    try:
        count_response = await asyncio.to_thread(
            client.table("search_analytics").select("id", count="exact").execute
        )
        total = count_response.count or 0
    except Exception as e:
        logger.warning(f"Admin search queries count failed: {e}")

    try:
        response = await asyncio.to_thread(
            client.table("search_analytics")
            # `search_analytics` names these columns differently, so alias them
            # back to the response-model field names. It has no `session_id`
            # column, so `SearchQueryEntry.session_id` stays None.
            .select(
                "id, user_id, query, result_count:hit_count, "
                "filters, duration_ms:processing_ms, created_at"
            )
            .order("created_at", desc=True)
            .range(offset, offset + limit - 1)
            .execute
        )

        entries: list[SearchQueryEntry] = []
        for row in response.data or []:
            entries.append(
                SearchQueryEntry(
                    id=str(row.get("id", "")),
                    user_id=row.get("user_id"),
                    session_id=row.get("session_id"),
                    query=row.get("query"),
                    result_count=row.get("result_count"),
                    filters=row.get("filters"),
                    duration_ms=row.get("duration_ms"),
                    created_at=row.get("created_at"),
                )
            )

        logger.info(
            f"Admin search queries fetched by {admin.email}: page={page}, count={len(entries)}"
        )
        return SearchQueriesResponse(
            queries=entries, total=total, page=page, limit=limit
        )

    except HTTPException:
        raise
    except Exception as e:
        logger.exception(f"Admin get_search_queries failed: {e}")
        raise HTTPException(
            status_code=500,
            detail="Failed to retrieve search queries from database.",
        )


@router.get("/documents/stats", response_model=DocumentStats)
async def get_document_stats(
    admin: AuthenticatedUser = Depends(require_admin),
) -> DocumentStats:
    """
    Get document statistics grouped by type, country, and language.

    Queries the doc_type_stats pre-computed table for type counts, and
    judgments for country/language breakdowns and recent additions.
    """
    client = get_admin_supabase_client()
    last_week = datetime.now(UTC) - timedelta(days=7)

    # Total documents
    total = 0
    try:
        total_response = await asyncio.to_thread(
            client.table("judgments").select("id", count="exact").execute
        )
        total = total_response.count or 0
    except Exception as e:
        logger.warning(f"Admin doc stats: could not fetch total: {e}")

    # Counts by type from doc_type_stats (return as dict)
    by_type: dict[str, int] = {}
    try:
        stats_response = await asyncio.to_thread(
            client.table("doc_type_stats").select("doc_type, count").execute
        )
        for row in stats_response.data or []:
            doc_type = row.get("doc_type", "unknown")
            if doc_type != "TOTAL":
                by_type[doc_type] = row.get("count", 0)
    except Exception as e:
        logger.warning(f"Admin doc stats: could not fetch doc_type_stats: {e}")

    # Country / language breakdown: aggregated in SQL over the whole table.
    # Selecting rows through PostgREST would silently cap at 1000 rows.
    by_country: dict[str, int] = {}
    by_language: dict[str, int] = {}
    try:
        # `judgments.jurisdiction` (PL/UK) is the country dimension; language
        # lives in metadata JSONB (no scalar column).
        breakdown_response = await asyncio.to_thread(
            client.rpc("get_admin_document_breakdown", {}).execute
        )
        for row in breakdown_response.data or []:
            key = row.get("key") or "unknown"
            target = by_country if row.get("dimension") == "country" else by_language
            target[key] = target.get(key, 0) + int(row.get("doc_count") or 0)
    except Exception as e:
        logger.warning(f"Admin doc stats: could not fetch country/language: {e}")

    # Recent additions
    added_this_week = 0
    try:
        recent_response = await asyncio.to_thread(
            client.table("judgments")
            .select("id", count="exact")
            .gte("created_at", last_week.isoformat())
            .execute
        )
        added_this_week = recent_response.count or 0
    except Exception as e:
        logger.warning(f"Admin doc stats: could not fetch added_this_week: {e}")

    logger.info(f"Admin document stats fetched by {admin.email}")

    return DocumentStats(
        total=total,
        by_type=by_type,
        by_country=by_country,
        by_language=by_language,
        added_this_week=added_this_week,
    )


@router.get("/system/health", response_model=SystemHealthResponse)
async def get_system_health(
    admin: AuthenticatedUser = Depends(require_admin),
) -> SystemHealthResponse:
    """
    Get health status of all platform subsystems.

    Delegates to the shared check_all_services() function used by the
    public health endpoint, and returns results in a structured format.
    """
    # Lazy import to avoid module-level circular import chain through
    # app.health.__init__ -> app.health.router -> app.auth
    from app.health.checks import check_all_services

    try:
        services_health = await check_all_services()
    except HTTPException:
        raise
    except Exception as e:
        # check_all_services() itself raising means the health-probe machinery
        # is broken — we cannot report meaningful service status, so surface a
        # 500 rather than a falsely-healthy empty response.
        logger.exception(f"Admin system health check failed: {e}")
        raise HTTPException(
            status_code=500,
            detail="Health check probe failed; service status is unavailable.",
        )

    services: dict[str, ServiceHealthEntry] = {}
    for name, health in services_health.items():
        if hasattr(health, "model_dump"):
            h = health.model_dump()
        elif hasattr(health, "__dict__"):
            h = health.__dict__
        else:
            h = dict(health)

        raw_status = h.get("status", "unknown")
        # ServiceStatus is a str enum; .value gives "healthy", "degraded", etc.
        status_str = (
            raw_status.value if hasattr(raw_status, "value") else str(raw_status)
        )
        services[name] = ServiceHealthEntry(
            name=h.get("name", name),
            status=status_str,
            message=h.get("message"),
            error=h.get("error"),
            response_time_ms=h.get("response_time_ms"),
        )

    # Derive overall status from individual services
    statuses = {s.status for s in services.values()}
    if "unhealthy" in statuses:
        overall_status = "unhealthy"
    elif "degraded" in statuses:
        overall_status = "degraded"
    else:
        overall_status = "healthy"

    logger.info(
        f"Admin system health fetched by {admin.email}: {len(services)} services"
    )

    return SystemHealthResponse(
        status=overall_status,
        services=services,
        checked_at=datetime.now(UTC).isoformat(),
    )


@router.get("/content/stats", response_model=ContentStats)
async def get_content_stats(
    admin: AuthenticatedUser = Depends(require_admin),
) -> ContentStats:
    """
    Get blog/content statistics.

    Returns total posts, published count, draft count, and total views
    aggregated from the blog_posts table.
    """
    client = get_admin_supabase_client()

    total_posts = 0
    published_count = 0
    draft_count = 0
    total_views = 0

    try:
        # Total posts
        total_response = await asyncio.to_thread(
            client.table("blog_posts").select("id", count="exact").execute
        )
        total_posts = total_response.count or 0
    except Exception as e:
        logger.warning(f"Admin content stats: could not fetch total_posts: {e}")

    try:
        # Published posts
        pub_response = await asyncio.to_thread(
            client.table("blog_posts")
            .select("id", count="exact")
            .eq("status", "published")
            .execute
        )
        published_count = pub_response.count or 0
    except Exception as e:
        logger.warning(f"Admin content stats: could not fetch published_count: {e}")

    try:
        # Draft posts
        draft_response = await asyncio.to_thread(
            client.table("blog_posts")
            .select("id", count="exact")
            .eq("status", "draft")
            .execute
        )
        draft_count = draft_response.count or 0
    except Exception as e:
        logger.warning(f"Admin content stats: could not fetch draft_count: {e}")

    try:
        # Total views (sum of views column)
        views_response = await asyncio.to_thread(
            client.table("blog_posts").select("views").execute
        )
        total_views = sum(row.get("views", 0) or 0 for row in views_response.data or [])
    except Exception as e:
        logger.warning(f"Admin content stats: could not fetch total_views: {e}")

    logger.info(
        f"Admin content stats fetched by {admin.email}: "
        f"total={total_posts}, published={published_count}, draft={draft_count}, views={total_views}"
    )

    return ContentStats(
        total_posts=total_posts,
        published=published_count,
        drafts=draft_count,
        total_views=total_views,
    )


@router.post("/ingestion/start", response_model=IngestionStartResponse)
async def start_ingestion(
    payload: IngestionStartRequest,
    background_tasks: BackgroundTasks,
    admin: AuthenticatedUser = Depends(require_admin),
) -> IngestionStartResponse:
    """Submit a background judgment-ingestion job to Celery (#104).

    Returns a ``task_id`` that can be polled via ``GET /ingestion/status``.
    Replaces the previously-blocking ``scripts/ingest_judgments.py`` run.
    """
    if payload.skip_polish and payload.skip_uk:
        raise HTTPException(
            status_code=400, detail="Cannot skip both Polish and UK ingestion."
        )
    if payload.polish <= 0 and payload.uk <= 0:
        raise HTTPException(
            status_code=400,
            detail="Provide a positive 'polish' or 'uk' sample size.",
        )

    # Lazy import keeps the heavy Celery/datasets import chain off module load.
    from app.tasks.ingestion import ingest_judgments_task

    try:
        # Publishing to the broker is blocking network I/O: keep it off the loop.
        task = await asyncio.to_thread(
            ingest_judgments_task.delay,
            polish=payload.polish,
            uk=payload.uk,
            skip_polish=payload.skip_polish,
            skip_uk=payload.skip_uk,
            no_embeddings=payload.no_embeddings,
            resume=payload.resume,
            batch_size=payload.batch_size,
        )
    except Exception as e:
        logger.exception(f"Failed to submit ingestion task: {e}")
        raise HTTPException(
            status_code=503,
            detail="Failed to submit ingestion job to the task queue.",
        )

    logger.info(
        f"Ingestion job {task.id} submitted by {admin.email}: "
        f"polish={payload.polish}, uk={payload.uk}"
    )
    # Compliance audit trail (issue #559): a privileged action that changes the
    # corpus every other user then searches.
    log_audit_background(
        background_tasks,
        user_id=admin.id,
        action_type="admin_ingestion_started",
        input_data=payload.model_dump(),
        resource_type="ingestion_job",
        resource_id=task.id,
    )
    return IngestionStartResponse(task_id=task.id, status="PENDING")


@router.get("/ingestion/status", response_model=IngestionStatusResponse)
async def get_ingestion_status(
    task_id: str = Query(description="Celery task id returned by /ingestion/start"),
    admin: AuthenticatedUser = Depends(require_admin),
) -> IngestionStatusResponse:
    """Return the progress / result of an ingestion job (#104)."""
    from celery.result import AsyncResult

    from app.workers import celery_app

    def _read_result() -> tuple[str, Any]:
        # `state` and `info` each query the result backend (blocking I/O).
        result = AsyncResult(id=task_id, app=celery_app)
        return result.state, result.info

    state, info = await asyncio.to_thread(_read_result)

    progress: dict[str, Any] | None = None
    final_result: dict[str, Any] | None = None
    error: str | None = None

    if state == "PROGRESS" and isinstance(info, dict):
        progress = info
    elif state == "SUCCESS":
        final_result = info if isinstance(info, dict) else {"result": info}
    elif state == "FAILURE":
        error = str(info) if info is not None else "Unknown error"

    return IngestionStatusResponse(
        task_id=task_id,
        state=state,
        progress=progress,
        result=final_result,
        error=error,
    )


@router.get("/data-deletion-requests", response_model=DeletionRequestListResponse)
async def list_data_deletion_requests(
    status: Literal["pending", "in_progress", "completed", "failed", "all"] = Query(
        "pending", description="Filter by status; 'all' returns every request"
    ),
    limit: int = Query(100, ge=1, le=500),
    admin: AuthenticatedUser = Depends(require_admin),
) -> DeletionRequestListResponse:
    """List GDPR erasure requests, oldest first (#506).

    Defaults to `pending` because that is the operator's outstanding work.
    """
    client = get_admin_supabase_client()

    query = client.table("data_deletion_requests").select(
        "id, user_id, request_type, data_types, status, created_at, started_at, "
        "completed_at, processed_by, deletion_summary, error_message"
    )
    if status != "all":
        query = query.eq("status", status)

    result = await asyncio.to_thread(
        query.order("created_at", desc=False).limit(limit).execute
    )
    rows = result.data or []

    return DeletionRequestListResponse(
        requests=[DeletionRequestItem(**row) for row in rows],
        total=len(rows),
    )


@router.post(
    "/data-deletion-requests/{request_id}/process",
    response_model=DeletionRequestProcessResponse,
)
async def process_data_deletion_request(
    request_id: str,
    background_tasks: BackgroundTasks,
    admin: AuthenticatedUser = Depends(require_admin),
) -> DeletionRequestProcessResponse:
    """Carry out a recorded erasure request (#506).

    `RetentionService.process_deletion_request` has always been able to do this;
    until now nothing called it, so requests accumulated unprocessed while the
    subject had been told in writing they would be handled within 30 days.
    """
    try:
        result = await RetentionService.process_deletion_request(
            request_id=request_id, processed_by=admin.id
        )
    except DeletionRequestNotFoundError as e:
        logger.warning(f"Deletion request {request_id} not found: {e}")
        raise HTTPException(
            status_code=404, detail=f"Deletion request {request_id} not found"
        ) from e
    except DeletionRequestAlreadyCompletedError as e:
        logger.warning(f"Deletion request {request_id} already completed: {e}")
        raise HTTPException(
            status_code=409,
            detail=f"Deletion request {request_id} is already completed",
        ) from e
    except SelfDeletionNotAllowedError as e:
        logger.warning(f"Admin attempted to erase own account via {request_id}: {e}")
        raise HTTPException(
            status_code=400,
            detail="An admin cannot process a deletion request for their own account",
        ) from e
    except Exception as e:
        # The service already marked the request failed and recorded the cause.
        # Do not echo it: it can carry connection strings and internal hostnames.
        logger.error(f"Failed to process deletion request {request_id}: {e}")
        raise HTTPException(
            status_code=500, detail="Failed to process deletion request"
        ) from e

    # Compliance audit trail (issue #559): an admin acting irreversibly on
    # another person's data is the single event a regulator is most likely to
    # ask about, and the erasure itself destroys the subject's own record of it.
    log_audit_background(
        background_tasks,
        user_id=admin.id,
        action_type="admin_data_deletion_processed",
        input_data={"request_id": request_id},
        output_data={"status": result["status"]},
        resource_type="data_deletion_request",
        resource_id=request_id,
    )

    return DeletionRequestProcessResponse(
        status=result["status"],
        request_id=result["request_id"],
        deletion_summary=result["deletion_summary"],
        timestamp=result["timestamp"],
    )


logger.info("Admin API module initialized")
