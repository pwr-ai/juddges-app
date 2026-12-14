"""Search API endpoints."""

from __future__ import annotations

import os
import re
import secrets
from typing import Any

import httpx
from fastapi import (
    APIRouter,
    BackgroundTasks,
    Cookie,
    Depends,
    HTTPException,
    Query,
    Request,
    Response,
)
from loguru import logger
from pydantic import BaseModel, Field

from app.auth import verify_api_key
from app.core.auth_jwt import AuthenticatedUser, get_current_user, get_optional_user
from app.errors import SearchUnavailableError
from app.guest_sessions import (
    GUEST_SEARCH_LIMIT,
    SESSION_EXPIRY_HOURS,
    charge_guest_search,
    guest_limit_exceeded_error,
    open_guest_search_quota,
)
from app.judgments_pkg.query_attribute_parser import (
    build_meili_filter,
    parse_query_attributes,
)
from app.rate_limiter import limiter
from app.services.audit_service import AuditService
from app.services.search import (
    MeiliSearchService,
    SearchMode,
    SuggestionHit,
    TopicHit,
)
from app.services.search_analytics import (
    clear_user_search_history,
    export_eval_queries,
    get_popular_queries,
    get_trending_topics,
    get_user_search_history,
    get_user_topic_clicks,
    get_zero_result_queries,
    record_search_query,
    record_topic_click,
)
from app.services.search_db_fallback import (
    db_documents_search,
    parse_meili_filter_for_db,
)
from app.services.suggestions_config import SUGGESTION_CATEGORIES

router = APIRouter(prefix="/api/search", tags=["Search"])

# Rate limit for admin analytics endpoints (configurable via env)
SEARCH_ANALYTICS_RATE_LIMIT = os.getenv("SEARCH_ANALYTICS_RATE_LIMIT", "30/minute")
# Rate limit for autocomplete endpoint (configurable via env)
AUTOCOMPLETE_RATE_LIMIT = os.getenv("AUTOCOMPLETE_RATE_LIMIT", "60/minute")
# Rate limit for topic-click endpoint (configurable via env)
TOPIC_CLICK_RATE_LIMIT = os.getenv("TOPIC_CLICK_RATE_LIMIT", "30/minute")
# Rate limit for corpus-suggestion endpoint (configurable via env)
SUGGEST_RATE_LIMIT = os.getenv("SUGGEST_RATE_LIMIT", "60/minute")
# Rate limit for the anonymous-reachable document search (configurable via env)
SEARCH_DOCUMENTS_RATE_LIMIT = os.getenv("SEARCH_DOCUMENTS_RATE_LIMIT", "60/minute")
# Optional secondary key that gates the eval-queries export endpoint.
# When set, only callers presenting this exact key may access the endpoint.
# When unset, any valid BACKEND_API_KEY is accepted.
RESEARCHER_API_KEY = os.getenv("RESEARCHER_API_KEY")


class AutocompleteResponse(BaseModel):
    """Autocomplete response payload — topic chips from the Meilisearch
    ``topics`` index.

    Judgment-document suggestions were retired in favour of routing topic
    clicks to a full search.  If the topics index is unavailable,
    ``topic_hits`` is an empty list.
    """

    topic_hits: list[TopicHit] = Field(default_factory=list)
    query: str
    processingTimeMs: int | None = None
    estimatedTotalHits: int | None = None


class SuggestResponse(BaseModel):
    """Corpus-derived autocomplete suggestions (issue #153).

    Phrase-level hits from the Meilisearch ``suggestions`` index, mined from the
    PL + EN judgment corpus.  ``suggestion_hits`` is an empty list when the
    suggestions index is unavailable (graceful fallback for the frontend).
    """

    suggestion_hits: list[SuggestionHit] = Field(default_factory=list)
    query: str
    processingTimeMs: int | None = None
    estimatedTotalHits: int | None = None


class DocumentPagination(BaseModel):
    offset: int
    limit: int
    loaded_count: int
    estimated_total: int | None = None
    has_more: bool
    next_offset: int | None = None


class DocumentSearchResponse(BaseModel):
    """Paginated document search response (Meilisearch-backed text mode).

    ``search_mode`` indicates which ranking strategy was used:

    - ``"keyword"`` — pure keyword search (``semantic_ratio == 0``).
    - ``"hybrid"`` — hybrid semantic+keyword search ran successfully.
    - ``"keyword_fallback"`` — hybrid was requested but Meilisearch returned
      4xx (e.g. the ``bge-m3`` embedder is not registered); the response
      contains keyword results only.  Ops should treat this as an ops alert.
    - ``"db_fallback"`` — Meilisearch was unavailable; results come from
      Postgres (no facet counts, keyword-only for guests).  Ops alert.
    """

    documents: list[dict[str, Any]] = Field(default_factory=list)
    query: str
    query_time_ms: int | None = None
    pagination: DocumentPagination
    total_count: int | None = None
    search_mode: SearchMode = "keyword"
    # Structured attributes extracted from the raw query when
    # ``parse_attributes=true``. ``None`` when parsing is disabled or matched
    # nothing — base-search responses are unchanged.
    parsed_attributes: dict[str, Any] | None = None
    # Present only when ``facets`` were requested: attribute -> value -> count.
    facetDistribution: dict[str, dict[str, int]] | None = None
    facetStats: dict[str, dict[str, float]] | None = None


def _parsed_attributes_dict(parsed: Any) -> dict[str, Any]:
    """Serialise the non-None parsed attributes for the response/analytics."""
    fields = (
        "court",
        "jurisdiction",
        "year",
        "date_from",
        "date_to",
        "case_number",
        "case_number_prefix",
        "judge",
    )
    return {f: getattr(parsed, f) for f in fields if getattr(parsed, f) is not None}


class TopicClickEvent(BaseModel):
    """Request body for the topic-click analytics endpoint."""

    topic_id: str = Field(..., max_length=200)
    query: str = Field(..., max_length=500)  # the autocomplete query the user had typed
    jurisdiction: str | None = Field(None, max_length=64)  # if a filter was active


class TopicsMetaResponse(BaseModel):
    """Metadata about the Meilisearch topics index.

    Fields are ``None`` until ``scripts/generate_search_topics.py`` has run
    at least once and written ``generated_at`` / ``corpus_snapshot`` onto index
    documents.
    """

    total_concepts: int
    generated_at: str | None  # ISO timestamp from the most-recent doc
    corpus_snapshot: int | None  # criminal-judgment count at generation time
    jurisdictions: list[str]  # distinct jurisdictions in the index


# Process-lifetime singleton, set by the app lifespan (#180). Sharing one
# instance means one reused httpx connection pool across requests instead of a
# fresh client + TLS handshake per call. ``None`` until the lifespan runs (e.g.
# in unit tests that drive routes without startup), where we fall back to a
# per-request ``from_env()`` so behaviour is unchanged.
_search_service_singleton: MeiliSearchService | None = None


def set_search_service_singleton(service: MeiliSearchService | None) -> None:
    """Install (or clear) the shared search-service singleton. Called by lifespan."""
    global _search_service_singleton
    _search_service_singleton = service


def get_search_service() -> MeiliSearchService:
    """Dependency for the search service — shared singleton, else a fresh instance."""
    if _search_service_singleton is not None:
        return _search_service_singleton
    return MeiliSearchService.from_env()


@router.get("/autocomplete", response_model=AutocompleteResponse)
@limiter.limit(AUTOCOMPLETE_RATE_LIMIT)
async def autocomplete(
    request: Request,
    response: Response,
    background_tasks: BackgroundTasks,
    q: str = Query(..., min_length=1, max_length=500, description="Search query"),
    limit: int = Query(10, ge=1, le=50, description="Maximum number of hits"),
    filters: str | None = Query(
        None, description="Optional Meilisearch filter expression"
    ),
    search_service: MeiliSearchService = Depends(get_search_service),
    user: AuthenticatedUser | None = Depends(get_optional_user),
) -> AutocompleteResponse:
    """Return autocomplete suggestions from Meilisearch."""
    query = q.strip()
    if not query:
        raise HTTPException(status_code=400, detail="Query cannot be empty")

    if not search_service.configured:
        raise HTTPException(status_code=503, detail="Meilisearch is not configured")

    try:
        result = await search_service.autocomplete(
            query=query, limit=limit, filters=filters
        )
    except Exception as exc:
        raise HTTPException(
            status_code=502, detail=f"Autocomplete service error: {exc}"
        ) from exc

    raw_topic_hits = result.get("topic_hits", [])
    processing_ms = result.get("processingTimeMs")

    # Coerce raw topic dicts into TopicHit models (malformed hits are skipped).
    topic_hits: list[TopicHit] = []
    for raw in raw_topic_hits:
        try:
            topic_hits.append(TopicHit.model_validate(raw))
        except Exception as exc:
            logger.debug(
                "Skipping malformed topic hit: {} ({})", raw, type(exc).__name__
            )

    # Record analytics in background (fire-and-forget). ``hit_count`` reflects
    # how many topic chips the user saw — there are no separate judgment hits
    # in the autocomplete path anymore.
    background_tasks.add_task(
        record_search_query,
        query=query,
        hit_count=len(topic_hits),
        processing_ms=processing_ms,
        filters=filters,
        topic_hits_count=len(topic_hits),
        user_id=user.id if user else None,
    )

    return AutocompleteResponse(
        topic_hits=topic_hits,
        query=result.get("query", query),
        processingTimeMs=processing_ms,
        estimatedTotalHits=result.get("estimatedTotalHits"),
    )


@router.get("/suggest", response_model=SuggestResponse)
@limiter.limit(SUGGEST_RATE_LIMIT)
async def suggest(
    request: Request,
    response: Response,
    q: str = Query(..., min_length=1, max_length=500, description="Search query"),
    limit: int = Query(8, ge=1, le=25, description="Maximum number of suggestions"),
    language: str | None = Query(
        None, description="Filter by suggestion language ('pl' or 'en')"
    ),
    category: str | None = Query(
        None,
        description=(
            "Filter by suggestion category (keyword, legal_topic, legislation, "
            "court, judge, phrase, query)"
        ),
    ),
    search_service: MeiliSearchService = Depends(get_search_service),
) -> SuggestResponse:
    """Return corpus-derived phrase-level autocomplete suggestions (issue #153).

    Surfaces the *language of legal practice* — legal terms, doctrines, court
    names, judge names, statute names — mined from the PL + EN judgment corpus.
    Falls back to an empty list (HTTP 200) when the ``suggestions`` index is
    unavailable so the frontend can degrade to today's behaviour rather than
    showing an error.
    """
    query = q.strip()
    if not query:
        raise HTTPException(status_code=400, detail="Query cannot be empty")

    lang = (language or "").strip().lower() or None
    if lang is not None and lang not in ("pl", "en"):
        raise HTTPException(status_code=422, detail="language must be 'pl' or 'en'")

    cat = (category or "").strip().lower() or None
    if cat is not None and cat not in SUGGESTION_CATEGORIES:
        raise HTTPException(
            status_code=422,
            detail=f"category must be one of {', '.join(SUGGESTION_CATEGORIES)}",
        )

    if not search_service.configured:
        # Graceful fallback rather than 503: the frontend treats an empty list
        # as "no corpus suggestions" and shows its own popular-search chips.
        return SuggestResponse(suggestion_hits=[], query=query)

    try:
        result = await search_service.suggest(
            query=query, limit=limit, language=lang, category=cat
        )
    except Exception as exc:
        logger.warning("suggest_endpoint_error — returning empty hits: {}", str(exc))
        return SuggestResponse(suggestion_hits=[], query=query)

    suggestion_hits: list[SuggestionHit] = []
    for raw in result.get("suggestion_hits", []):
        try:
            suggestion_hits.append(SuggestionHit.model_validate(raw))
        except Exception as exc:
            logger.debug(
                "Skipping malformed suggestion hit: {} ({})",
                raw,
                type(exc).__name__,
            )

    return SuggestResponse(
        suggestion_hits=suggestion_hits,
        query=result.get("query", query),
        processingTimeMs=result.get("processingTimeMs"),
        estimatedTotalHits=result.get("estimatedTotalHits"),
    )


MAX_FACETS = 20
_FACET_NAME_RE = re.compile(r"^[a-z0-9_]+$")


def _validate_facets(facets: list[str] | None, facet_query: str | None) -> list[str]:
    """Reject unsafe/excessive facet requests with a 422; return de-duplicated names."""
    names = list(dict.fromkeys(f.strip() for f in facets or [] if f.strip()))
    if len(names) > MAX_FACETS:
        raise HTTPException(
            status_code=422, detail=f"at most {MAX_FACETS} facets may be requested"
        )
    bad = [n for n in names if not _FACET_NAME_RE.fullmatch(n)]
    if bad:
        raise HTTPException(status_code=422, detail=f"invalid facet name(s): {bad}")
    if facet_query and not names:
        raise HTTPException(status_code=422, detail="facet_query requires facets")
    return names


def _meili_client_error(exc: BaseException) -> bool:
    """True when ``exc`` (or its cause) is an upstream 4xx, i.e. not an outage."""
    for err in (exc, exc.__cause__):
        if isinstance(err, httpx.HTTPStatusError) and err.response.status_code < 500:
            return True
    return False


async def _search_via_postgres(
    *,
    failure: Exception,
    limit: int,
    query: str,
    offset: int,
    filters: str | None,
    allow_semantic: bool,
    semantic_ratio: float,
) -> dict[str, Any]:
    """Answer from Postgres while Meilisearch is down, or raise a typed 503."""
    if limit == 0:
        raise SearchUnavailableError(reason="facets_unavailable").to_http_exception()
    parsed_filters = parse_meili_filter_for_db(filters)
    if parsed_filters is None:
        raise SearchUnavailableError(reason="untranslatable_filter").to_http_exception()
    logger.warning(
        "Meilisearch unavailable ({}); serving document search from Postgres",
        type(failure).__name__,
    )
    try:
        return await db_documents_search(
            query,
            limit,
            offset,
            parsed_filters,
            allow_semantic=allow_semantic,
            semantic_ratio=semantic_ratio,
        )
    except Exception as exc:
        logger.exception("Postgres search fallback failed")
        raise SearchUnavailableError(
            reason="backend_unavailable"
        ).to_http_exception() from exc


@router.get("/documents", response_model=DocumentSearchResponse)
@limiter.limit(SEARCH_DOCUMENTS_RATE_LIMIT)
async def documents_search(
    request: Request,
    background_tasks: BackgroundTasks,
    response: Response,
    q: str = Query("", max_length=500, description="Search query (empty = match all)"),
    limit: int = Query(
        10,
        ge=0,
        le=100,
        description=(
            "Max documents to return. 0 is allowed only together with `facets` "
            "(facet-only call)."
        ),
    ),
    offset: int = Query(0, ge=0, description="Pagination offset"),
    filters: str | None = Query(
        None, description="Optional Meilisearch filter expression"
    ),
    facets: list[str] | None = Query(
        None,
        description=(
            f"Filterable attributes to return value counts for (repeat the "
            f"param; max {MAX_FACETS}). Adds `facetDistribution` to the response."
        ),
    ),
    facet_query: str | None = Query(
        None,
        max_length=200,
        description=(
            "Narrow the values of each requested facet to those matching this "
            "text (Meilisearch facet-search, run per facet)."
        ),
    ),
    semantic_ratio: float = Query(
        0.0,
        ge=0.0,
        le=1.0,
        description=(
            "Hybrid mix between keyword and semantic search. 0 = pure keyword "
            "(default), 1 = pure semantic. Frontend's 'hybrid' mode sends 0.75."
        ),
    ),
    parse_attributes: bool = Query(
        False,
        description=(
            "When true, parse structural attributes (court, year/date range, "
            "case number, judge, jurisdiction) out of the free-text query at "
            "request time. Filterable attributes (jurisdiction, decision_date) "
            "become Meilisearch filter clauses; the remaining text is used as "
            "the FTS query. Default false keeps base-search behaviour identical."
        ),
    ),
    search_service: MeiliSearchService = Depends(get_search_service),
    user: AuthenticatedUser | None = Depends(get_optional_user),
    guest_session_id: str | None = Cookie(None, alias="guest_session_id"),
) -> DocumentSearchResponse:
    """Paginated Meilisearch-backed document search for the /search results page.

    Serves signed-out visitors (issue #510): the corpus is public court rulings.
    Anonymous callers get a capped free allowance tracked against a guest
    session; signed-in callers are never metered here.

    Two limits apply on top of each other (issue #565). The guest allowance is
    friction — it is keyed on a cookie the visitor can clear. The per-IP
    ``@limiter.limit`` above is the actual backstop against scripted abuse, and
    it applies to every caller regardless of session.
    """
    query = q.strip()

    facet_names = _validate_facets(facets, facet_query)
    if limit == 0 and not facet_names:
        raise HTTPException(status_code=422, detail="limit must be >= 1")
    # A facet-only call (no query, no hits) is a filter-panel helper, not a
    # search: it is not charged against the guest allowance. The per-IP
    # ``@limiter.limit`` above still applies to it.
    facet_only = bool(facet_names) and limit == 0 and not query

    # Guest allowance is checked before the search runs, but only charged after
    # one returns, so an upstream failure never costs part of the allowance.
    quota = None
    if user is None and not facet_only:
        quota = await open_guest_search_quota(guest_session_id)
        if quota.limit_reached:
            raise guest_limit_exceeded_error()

    # Any ratio above 0 embeds the query on the TEI GPU service. That path costs
    # real money per call and stays behind sign-in, so an anonymous caller
    # cannot opt into it by passing ?semantic_ratio=1 (issue #565).
    effective_semantic_ratio = semantic_ratio if user is not None else 0.0

    effective_query = query
    effective_filters = filters
    parsed_attributes: dict[str, Any] | None = None

    # Opt-in query-time attribute parsing (issue #192). The parser is cheap and
    # deterministic; when it matches nothing the query/filters are untouched so
    # base-search behaviour stays byte-identical.
    if parse_attributes and query:
        parsed = parse_query_attributes(query)
        if parsed.has_attributes():
            # Filterable attributes → Meili filter; AND-combine with any
            # caller-supplied filter rather than overwriting it.
            parsed_filter = build_meili_filter(parsed)
            if parsed_filter:
                effective_filters = (
                    f"({filters}) AND ({parsed_filter})" if filters else parsed_filter
                )
            # Searchable-but-not-filterable attributes (court, case number,
            # judge) are appended to the FTS query to preserve recall.
            fts_parts = [parsed.remainder, *parsed.fts_terms()]
            effective_query = " ".join(p for p in fts_parts if p).strip()
            parsed_attributes = _parsed_attributes_dict(parsed)

    facet_distribution: dict[str, dict[str, int]] | None = None
    facet_stats: dict[str, dict[str, float]] | None = None
    result: dict[str, Any] | None = None
    meili_failure: Exception | None = None

    if not search_service.configured:
        meili_failure = RuntimeError("Meilisearch is not configured")
    elif limit == 0:
        # Facet-only: no hits are needed, so skip the document search.
        result = {"hits": [], "query": effective_query, "search_mode": "keyword"}
    else:
        try:
            result = await search_service.documents_search(
                query=effective_query,
                limit=limit,
                offset=offset,
                filters=effective_filters,
                semantic_ratio=effective_semantic_ratio,
            )
        except Exception as exc:
            meili_failure = exc

    if meili_failure is not None:
        if _meili_client_error(meili_failure):
            # A 4xx (e.g. malformed filter) is not an outage: no fallback.
            logger.error(
                "Meilisearch rejected the document search request: {}",
                type(meili_failure).__name__,
            )
            raise HTTPException(status_code=502, detail="Document search failed")
        result = await _search_via_postgres(
            failure=meili_failure,
            limit=limit,
            query=effective_query,
            offset=offset,
            filters=effective_filters,
            allow_semantic=user is not None,
            semantic_ratio=effective_semantic_ratio,
        )
    elif facet_names:
        # NOTE: facet counts are always computed in keyword mode, even when the
        # hits above used hybrid ranking (semantic_ratio > 0).
        try:
            if facet_query:
                facet_distribution = await search_service.facet_distribution_for_query(
                    facet_names,
                    facet_query,
                    query=effective_query,
                    filters=effective_filters,
                )
            else:
                facet_result = await search_service.search(
                    query=effective_query,
                    limit=0,
                    filters=effective_filters,
                    facets=facet_names,
                )
                facet_distribution = facet_result.get("facetDistribution") or {}
                facet_stats = facet_result.get("facetStats") or None
                if limit == 0:
                    result["estimatedTotalHits"] = facet_result.get(
                        "estimatedTotalHits"
                    )
                    result["processingTimeMs"] = facet_result.get("processingTimeMs")
        except Exception as exc:
            logger.warning("Meilisearch facet pass failed: {}", type(exc).__name__)
            if limit == 0:
                raise SearchUnavailableError(
                    reason="facets_unavailable"
                ).to_http_exception() from exc
            facet_distribution = None
            facet_stats = None

    hits = result.get("hits", [])
    estimated_total = result.get("estimatedTotalHits")
    processing_ms = result.get("processingTimeMs")
    loaded_count = offset + len(hits)
    has_more = bool(estimated_total is not None and loaded_count < estimated_total)
    next_offset = loaded_count if has_more else None

    if query:
        background_tasks.add_task(
            record_search_query,
            query=query,
            hit_count=len(hits),
            processing_ms=processing_ms,
            filters=filters,
            user_id=user.id if user else None,
            guest_session_id=(
                quota.session_id
                if quota is not None and quota.enforced and quota.session_id
                else None
            ),
        )

    # Compliance audit trail (issue #559). Signed-in callers only — an
    # anonymous corpus search has no accountable subject to attribute the row
    # to; see app/services/audit_service.py. Scheduled off the response path
    # like the analytics write above, and AuditService swallows its own
    # failures, so this can never fail or slow the search.
    if user is not None:
        background_tasks.add_task(
            AuditService.log_query,
            user_id=user.id,
            query=query,
            # A summary, not a copy of the hits: the corpus text is already
            # public and mirroring it would bloat a 7-year table.
            response={
                "result_count": len(hits),
                "estimated_total": estimated_total,
                "search_mode": result.get("search_mode", "keyword"),
            },
            metadata={"limit": limit, "offset": offset, "filters": filters},
            duration_ms=processing_ms,
        )

    if quota is not None and quota.enforced and quota.session_id:
        remaining = await charge_guest_search(quota.session_id)
        # The BFF reads these to seed the guest cookie and drive the sign-up
        # nudge; they stay out of the response body so the search contract is
        # identical for signed-in and signed-out callers.
        response.headers["X-Guest-Session-Id"] = quota.session_id
        response.headers["X-Guest-Search-Limit"] = str(GUEST_SEARCH_LIMIT)
        response.headers["X-Guest-Searches-Remaining"] = str(remaining)
        response.set_cookie(
            key="guest_session_id",
            value=quota.session_id,
            max_age=SESSION_EXPIRY_HOURS * 3600,
            httponly=True,
            samesite="lax",
            secure=os.getenv("PYTHON_ENV", "development") == "production",
        )

    return DocumentSearchResponse(
        documents=hits,
        query=result.get("query", query),
        query_time_ms=processing_ms,
        pagination=DocumentPagination(
            offset=offset,
            limit=limit,
            loaded_count=loaded_count,
            estimated_total=estimated_total,
            has_more=has_more,
            next_offset=next_offset,
        ),
        total_count=estimated_total,
        search_mode=result.get("search_mode", "keyword"),
        parsed_attributes=parsed_attributes,
        facetDistribution=facet_distribution,
        facetStats=facet_stats,
    )


# ── Topic analytics + metadata endpoints ─────────────────────────────────


@router.post("/topic-click", status_code=200)
@limiter.limit(TOPIC_CLICK_RATE_LIMIT)
async def topic_click(
    request: Request,
    response: Response,
    event: TopicClickEvent,
    background_tasks: BackgroundTasks,
    user: AuthenticatedUser | None = Depends(get_optional_user),
) -> dict[str, str]:
    """Record a topic-chip click for analytics (fire-and-forget).

    The insert is scheduled as a background task so the response is returned
    immediately without blocking on the database write.  Failures are logged
    as warnings only — never surfaced to the caller.
    """
    background_tasks.add_task(
        record_topic_click,
        topic_id=event.topic_id,
        query=event.query,
        jurisdiction=event.jurisdiction,
        user_id=user.id if user else None,
    )
    return {"status": "ok"}


@router.get("/topics/meta", response_model=TopicsMetaResponse)
async def topics_meta(
    search_service: MeiliSearchService = Depends(get_search_service),
) -> TopicsMetaResponse:
    """Return metadata about the Meilisearch topics index.

    Used for debugging and the admin UI.  Returns ``total_concepts=0`` with
    all other fields ``None`` when the topics index is empty or unavailable.
    """
    if not search_service.configured:
        return TopicsMetaResponse(
            total_concepts=0,
            generated_at=None,
            corpus_snapshot=None,
            jurisdictions=[],
        )

    data = await search_service.topics_stats()
    return TopicsMetaResponse(
        total_concepts=data["total_concepts"],
        generated_at=data.get("generated_at"),
        corpus_snapshot=data.get("corpus_snapshot"),
        jurisdictions=data.get("jurisdictions", []),
    )


class TrendingTopicItem(BaseModel):
    """A single trending topic with its cross-lingual (PL/UK) click split."""

    topic_id: str
    click_count: int
    pl_count: int = 0
    uk_count: int = 0
    other_count: int = 0
    last_clicked: str | None = None


class UserTopicClickItem(BaseModel):
    """A topic the requesting user has recently explored."""

    topic_id: str
    click_count: int
    last_clicked: str | None = None
    last_query: str | None = None
    jurisdiction: str | None = None


@router.get("/topics/trending", response_model=list[TrendingTopicItem])
@limiter.limit(SEARCH_ANALYTICS_RATE_LIMIT)
async def trending_topics(
    request: Request,
    response: Response,
    days: int = Query(30, ge=1, le=365, description="Lookback window in days"),
    limit: int = Query(20, ge=1, le=100),
) -> list[TrendingTopicItem]:
    """Return the most-clicked topics over the last N days.

    Each row carries a PL/UK split so the UI can surface cross-lingual topic
    comparison. Public (no API key) — aggregate, non-attributable data only.
    """
    rows = await get_trending_topics(days=days, limit=limit)
    return [TrendingTopicItem(**r) for r in rows]


@router.get("/topics/my-clicks", response_model=list[UserTopicClickItem])
async def my_topic_clicks(
    days: int = Query(30, ge=1, le=365, description="Lookback window in days"),
    limit: int = Query(50, ge=1, le=200),
    user: AuthenticatedUser = Depends(get_current_user),
) -> list[UserTopicClickItem]:
    """Return the authenticated caller's recently-explored topics.

    Filtered server-side by the authenticated user id — never accepts a
    caller-supplied id (avoids the IDOR class of bug).
    """
    rows = await get_user_topic_clicks(user_id=user.id, days=days, limit=limit)
    return [UserTopicClickItem(**r) for r in rows]


# ── Search analytics endpoints ───────────────────────────────────────────


class PopularQueryItem(BaseModel):
    query: str
    search_count: int
    avg_hits: float | None = None
    avg_processing_ms: float | None = None


class ZeroResultQueryItem(BaseModel):
    query: str
    search_count: int
    last_searched: str | None = None


@router.get("/analytics/popular", response_model=list[PopularQueryItem])
@limiter.limit(SEARCH_ANALYTICS_RATE_LIMIT)
async def popular_queries(
    request: Request,
    response: Response,
    days: int = Query(7, ge=1, le=90, description="Lookback window in days"),
    limit: int = Query(20, ge=1, le=100),
    api_key: str = Depends(verify_api_key),
) -> list[PopularQueryItem]:
    """Return the most frequently searched queries."""
    rows = await get_popular_queries(days=days, limit=limit)
    return [PopularQueryItem(**r) for r in rows]


@router.get("/analytics/zero-results", response_model=list[ZeroResultQueryItem])
@limiter.limit(SEARCH_ANALYTICS_RATE_LIMIT)
async def zero_result_queries_endpoint(
    request: Request,
    response: Response,
    days: int = Query(7, ge=1, le=90, description="Lookback window in days"),
    limit: int = Query(20, ge=1, le=100),
    api_key: str = Depends(verify_api_key),
) -> list[ZeroResultQueryItem]:
    """Return queries that produced zero search results."""
    rows = await get_zero_result_queries(days=days, limit=limit)
    return [ZeroResultQueryItem(**r) for r in rows]


class UserSearchHistoryItem(BaseModel):
    """A single row from the requesting user's search history."""

    query: str
    hit_count: int
    topic_hits_count: int | None = None
    processing_ms: int | None = None
    filters: str | None = None
    created_at: str


@router.get("/analytics/history", response_model=list[UserSearchHistoryItem])
async def user_search_history(
    days: int = Query(30, ge=1, le=365, description="Lookback window in days"),
    limit: int = Query(100, ge=1, le=500),
    user: AuthenticatedUser = Depends(get_current_user),
) -> list[UserSearchHistoryItem]:
    """Return the authenticated caller's own search history (most recent first)."""
    rows = await get_user_search_history(user_id=user.id, days=days, limit=limit)
    return [UserSearchHistoryItem(**r) for r in rows]


@router.delete("/analytics/history", response_model=dict[str, bool])
async def delete_user_search_history(
    user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, bool]:
    """Delete all search history entries for the authenticated caller."""
    success = await clear_user_search_history(user.id)
    return {"success": success}


# ── Eval query export ────────────────────────────────────────────────────


class RelevanceLabel(BaseModel):
    """A single user-provided relevance label for a query-document pair."""

    search_query: str
    document_id: str
    rating: str  # relevant | not_relevant | somewhat_relevant
    result_position: int | None = None
    reason: str | None = None


class EvalQuery(BaseModel):
    """A query from the evaluation dataset with optional ground-truth labels."""

    query: str
    query_source: str  # user_logs | feedback_rated
    frequency: int = 0
    avg_hit_count: float | None = None
    avg_processing_ms: float | None = None
    relevance_labels: list[RelevanceLabel] = Field(default_factory=list)
    has_ground_truth: bool = False


class EvalExportMetadata(BaseModel):
    """Statistics about the exported eval dataset."""

    exported_at: str
    days: int
    min_frequency: int
    total_queries: int
    labeled_queries: int
    unlabeled_queries: int
    source_breakdown: dict[str, int] = Field(default_factory=dict)


class EvalExportResponse(BaseModel):
    """Full eval query export response."""

    queries: list[EvalQuery]
    metadata: EvalExportMetadata


@router.get("/analytics/eval-queries", response_model=EvalExportResponse)
@limiter.limit(SEARCH_ANALYTICS_RATE_LIMIT)
async def eval_queries_endpoint(
    request: Request,
    response: Response,
    days: int = Query(30, ge=1, le=365, description="Lookback window in days"),
    min_frequency: int = Query(
        1, ge=1, le=100, description="Minimum query frequency to include"
    ),
    limit: int = Query(500, ge=1, le=5000, description="Maximum queries to return"),
    include_feedback: bool = Query(
        True, description="Include user relevance labels from search_feedback"
    ),
    api_key: str = Depends(verify_api_key),
) -> EvalExportResponse:
    """Export deduplicated search queries as an evaluation dataset.

    Combines user search logs (from ``search_analytics``) with user-rated
    relevance labels (from ``search_feedback``) into a single dataset
    suitable for offline search quality evaluation.

    Each query includes:
    - ``query_source``: whether it came from logs or feedback
    - ``frequency``: how often users searched this query
    - ``relevance_labels``: list of user-provided relevance ratings (if any)
    - ``has_ground_truth``: whether at least one rating exists

    When ``RESEARCHER_API_KEY`` is set in the environment, only that key is
    accepted for this endpoint (403 otherwise).  When unset, any valid
    ``BACKEND_API_KEY`` is sufficient.
    """
    if RESEARCHER_API_KEY and not secrets.compare_digest(api_key, RESEARCHER_API_KEY):
        raise HTTPException(
            status_code=403,
            detail="This endpoint requires the researcher API key.",
        )
    data = await export_eval_queries(
        days=days,
        min_frequency=min_frequency,
        limit=limit,
        include_feedback=include_feedback,
    )
    return EvalExportResponse(**data)
