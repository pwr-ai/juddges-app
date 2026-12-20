import asyncio
import os
import warnings
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import RedirectResponse
from juddges_mcp.http import mcp_mount
from juddges_search.chains.chat import chat_chain
from juddges_search.chains.enhance_query import enhance_query_chain
from juddges_search.chains.qa import chain
from juddges_search.embedding_guard import EmbeddingModelMismatchError
from langgraph.checkpoint.memory import MemorySaver
from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
from langserve import add_routes
from loguru import logger
from psycopg.rows import dict_row
from psycopg_pool import AsyncConnectionPool

# Rate limiting imports
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware

# Import admin router (JWT + require_admin auth, no API key dependency)
from app.api.admin import router as admin_router

# Import audit trail and compliance routers
from app.api.audit import router as audit_router
from app.api.blog import router as blog_router
from app.api.consent import router as consent_router
from app.api.events import router as events_router
from app.api.invites import router as invites_router
from app.api.legal import router as legal_router
from app.api.schema_generator import router as schema_generator_router
from app.api.search import router as search_router
from app.argumentation import router as argumentation_router
from app.auth import verify_api_key
from app.collection_pairs import router as collection_pairs_router
from app.collections import router as collections_router
from app.collections_from_filter import router as collections_from_filter_router
from app.compare.router import router as compare_router
from app.core.private_database import PRIVATE_DATABASE_OPTIONS
from app.dashboard import router as dashboard_router
from app.embedding_providers import embedding_model_mismatch_handler
from app.embeddings_api import router as embeddings_router
from app.example_questions import router as example_questions_router
from app.extraction import router as extraction_router
from app.feedback import router as feedback_router

# Import Day 1 feature routers
from app.guest_sessions import router as guest_sessions_router

# Import health check router
from app.health import router as health_router
from app.judge_fingerprint import router as judge_fingerprint_router
from app.judgments_pkg import router as documents_router

# Import LangChain cache setup
from app.langchain_cache import setup_langchain_cache
from app.llm_errors import register_llm_error_handlers
from app.llm_rate_limit import enforce_llm_rate_limit
from app.mcp_keys import router as mcp_keys_router
from app.mcp_usage import router as mcp_usage_router
from app.precedents import router as precedents_router
from app.publications import router as publications_router
from app.rate_limiter import (
    DEFAULT_RATE_LIMITS,
    RATE_LIMIT_STORAGE_URI,
    enforce_default_rate_limits,
    limiter,
)
from app.reasoning_lines import router as reasoning_lines_router
from app.schemas_pkg import router as schemas_router
from app.search_v2 import router as search_v2_router
from app.services.route_rollup import RouteRollupMiddleware
from app.services.route_rollup import rollup as route_rollup
from app.summarization import router as summarization_router
from app.topic_modeling import router as topic_modeling_router

# Suppress SSL ResourceWarnings from httpx/supabase/langchain clients
warnings.filterwarnings("ignore", category=ResourceWarning, message=".*ssl.SSLSocket.*")

# Initialize Sentry error tracking early so startup errors are captured.
# No-op when SENTRY_DSN is not set.
from app.sentry import init_sentry  # noqa: E402

init_sentry()


def validate_environment_variables():
    """
    Validate all required environment variables at startup.

    Raises:
        ValueError: If any required environment variable is missing
    """
    required_vars = {
        "BACKEND_API_KEY": "API key for backend authentication",
        "OPENAI_API_KEY": "OpenAI API key for LLM operations",
        "SUPABASE_URL": "Supabase project URL (for database and vector search)",
        "SUPABASE_SERVICE_ROLE_KEY": "Supabase service role key (for database operations)",
    }

    # Genuinely optional everywhere — absence is fine in dev and prod.
    optional_vars = {
        "DATABASE_URL": "PostgreSQL URL for persistent checkpointer state (falls back to in-memory)",
        "REDIS_HOST": "Redis host for guest sessions (default: localhost)",
        "REDIS_PORT": "Redis port for guest sessions (default: 6379)",
        "PYTHON_ENV": "Python environment (development/production)",
        "LANGFUSE_PUBLIC_KEY": "Langfuse public key (for observability)",
        "LANGFUSE_SECRET_KEY": "Langfuse secret key (for observability)",
        "LANGFUSE_HOST": "Langfuse host URL (for observability)",
        "MEILISEARCH_URL": "Meilisearch endpoint URL (for autocomplete search)",
        "MEILISEARCH_INDEX_NAME": "Meilisearch index name (default: judgments)",
    }

    is_production = os.getenv("PYTHON_ENV", "development").lower() == "production"
    # In dev these vars are nice-to-haves; in prod their absence is a real
    # defect, so genuinely-optional misses log at WARNING there, INFO in dev.
    optional_log = logger.warning if is_production else logger.info

    missing_required = []

    # Check hard-required variables (every environment).
    for var_name, description in required_vars.items():
        if not os.getenv(var_name):
            missing_required.append(f"  - {var_name}: {description}")
            logger.error(f"Missing required environment variable: {var_name}")
        else:
            logger.info(f"  {var_name}: configured")

    # Check genuinely-optional variables — INFO in dev, WARNING in prod.
    for var_name in optional_vars:
        if not os.getenv(var_name):
            optional_log(f"Optional environment variable not set: {var_name}")
        else:
            logger.info(f"  {var_name}: configured")

    if missing_required:
        error_msg = "Missing required environment variables:\n" + "\n".join(
            missing_required
        )
        logger.error(error_msg)
        raise ValueError(error_msg)

    # Production-required: optional in dev, but their absence in prod silently
    # masks real problems (unauthenticated Redis, a disabled LLM cache that
    # doubles OpenAI cost and adds latency, an unkeyed Meilisearch in the
    # request path). Fail fast rather than warn.
    if is_production:
        prod_errors = []
        if not os.getenv("REDIS_AUTH"):
            prod_errors.append(
                "  - REDIS_AUTH: Redis password (guest sessions run unauthenticated without it)"
            )
        if not (os.getenv("LANGCHAIN_CACHE_DATABASE_URL") or os.getenv("DATABASE_URL")):
            prod_errors.append(
                "  - LANGCHAIN_CACHE_DATABASE_URL (or DATABASE_URL): LLM cache DB "
                "(a disabled cache doubles OpenAI cost and adds latency)"
            )
        if os.getenv("MEILISEARCH_URL") and not (
            os.getenv("MEILISEARCH_SEARCH_KEY") or os.getenv("MEILISEARCH_ADMIN_KEY")
        ):
            prod_errors.append(
                "  - MEILISEARCH_SEARCH_KEY or MEILISEARCH_ADMIN_KEY: Meilisearch is "
                "wired in (MEILISEARCH_URL set) but no key is configured"
            )
        if prod_errors:
            error_msg = (
                "Missing production-required environment variables:\n"
                + "\n".join(prod_errors)
            )
            logger.error(error_msg)
            raise SystemExit(error_msg)

    logger.info("Environment variable validation completed successfully")


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Run the MCP session manager around the application lifespan.

    FastAPI does not propagate a mounted sub-app's lifespan, and the MCP
    streamable-HTTP transport fails every request until its session manager
    is running, so the parent has to own it.
    """
    async with mcp_mount.lifespan(), _app_lifespan(app):
        yield


@asynccontextmanager
async def _app_lifespan(app: FastAPI):
    """
    Manage application lifespan - startup and shutdown events.

    This handles:
    1. Environment variable validation
    2. Database connection pool setup
    3. Dataset preloading
    4. Supabase client initialization
    """
    logger.info("Starting application startup sequence...")

    # Step 1: Validate environment variables
    try:
        validate_environment_variables()
    except ValueError as e:
        logger.error(f"Environment validation failed: {e}")
        raise

    # Step 2: Setup LangChain cache
    try:
        logger.info("Setting up LangChain PostgreSQL cache...")
        setup_langchain_cache()
    except Exception as e:
        logger.error(f"Failed to setup LangChain cache: {e}")
        logger.warning("Continuing without LangChain cache")

    # Step 3: Initialize application state
    app.state.agent = None
    app.state.initial_state = None

    # Step 4: Setup LangGraph checkpointer (PostgreSQL or in-memory fallback)
    pg_url = os.environ.get("DATABASE_URL")
    pool = None
    if pg_url:
        try:
            logger.info("Setting up PostgreSQL connection pool for LangGraph...")
            # Use a single test connection first to fail fast
            import psycopg

            test_conn = await asyncio.wait_for(
                psycopg.AsyncConnection.connect(
                    pg_url,
                    autocommit=True,
                    connect_timeout=10,
                    options=PRIVATE_DATABASE_OPTIONS,
                ),
                timeout=15,
            )
            await test_conn.execute("SELECT 1")
            await test_conn.close()
            logger.info("PostgreSQL test connection succeeded")

            pool = AsyncConnectionPool(
                pg_url,
                min_size=5,
                max_size=20,
                max_idle=300,  # 5 minutes
                max_lifetime=3600,  # 1 hour
                kwargs={
                    "options": PRIVATE_DATABASE_OPTIONS,
                    "autocommit": True,  # required by saver setup
                    "row_factory": dict_row,  # saver accesses rows by name
                    "prepare_threshold": None,  # avoid _pg3_* prepared stmt collisions
                },
            )
            await pool.open()
            checkpointer = AsyncPostgresSaver(pool)
            # Supabase migrations pre-create and secure these private tables.
            # LangGraph still owns its schema upgrades and indexes; setup is
            # idempotent and only runs missing checkpoint_migrations entries.
            await checkpointer.setup()
            app.state.checkpointer = checkpointer
            logger.info(
                "LangGraph PostgreSQL checkpointer initialized (persistent, "
                "tables ready)"
            )
        except Exception as e:
            logger.warning(f"PostgreSQL connection failed: {e}")
            logger.warning("Falling back to in-memory checkpointer (non-persistent)")
            if pool:
                await pool.close()
                pool = None
            app.state.checkpointer = MemorySaver()
    else:
        logger.warning(
            "DATABASE_URL not set — using in-memory checkpointer (non-persistent)"
        )
        app.state.checkpointer = MemorySaver()

    # Step 5: Supabase client (uses shared singleton from app.core.supabase)
    logger.info(
        "Using shared Supabase client for database and vector search operations"
    )

    # Step 6: Initialize Meilisearch indexes (optional — non-blocking)
    try:
        # Process-lifetime singleton: shares one httpx connection pool across all
        # search requests (#180). Installed for the get_search_service dependency
        # and closed in the shutdown sequence below.
        from app.api.search import set_search_service_singleton
        from app.services.meilisearch_config import (
            setup_meilisearch_index,
            setup_topics_meilisearch_index,
        )
        from app.services.search import MeiliSearchService

        meili_service = MeiliSearchService.from_env()
        app.state.meili_service = meili_service
        set_search_service_singleton(meili_service)
        if meili_service.admin_configured:
            logger.info("Setting up Meilisearch judgments index...")
            await setup_meilisearch_index(meili_service)

            # Reuse the singleton's cached topics sub-service so its client is
            # torn down by the same aclose() cascade on shutdown.
            logger.info("Setting up Meilisearch topics index...")
            await setup_topics_meilisearch_index(meili_service._topics_service)
        else:
            logger.info("Meilisearch admin key not configured — skipping index setup")
    except Exception as e:
        logger.warning(f"Meilisearch index setup failed (non-fatal): {e}")

    # Step 7: Preload datasets (DISABLED - datasets are loaded on-demand)
    logger.info("Dataset preloading disabled - datasets will load on first request")

    # Step 8: Session cleanup — Redis TTL handles expiry automatically.
    # cleanup_expired_sessions() is retained as a no-op for compatibility.
    logger.info(
        "Session cleanup delegated to Redis TTL — no background sweep task needed"
    )

    # Step 9: Eagerly initialize the embedding provider so misconfiguration
    # (e.g. unreachable TEI endpoint) fails loudly at startup, not on first
    # search request. The init also logs the active provider + URL + dim,
    # which is the canonical source of truth for "which embedder is live".
    try:
        from app.embedding_providers import get_default_model_id, get_embedding_provider

        model_id = get_default_model_id()
        provider = get_embedding_provider(model_id)
        logger.info(
            f"Embedding provider ready: {model_id} "
            f"(dim={provider.config.dimensions}, "
            f"max_input={provider.config.max_input_length})"
        )
    except Exception as e:
        logger.warning(
            f"Embedding provider init failed (search will fall back to BM25): {e}"
        )
    else:
        # The model must match the one the index was built with. A mismatch
        # does not stop the app (non-search features keep working), but every
        # embedding call then raises and the search API answers 503.
        from juddges_search.embedding_guard import ensure_index_model_matches

        try:
            ensure_index_model_matches(provider.effective_model)
        except EmbeddingModelMismatchError as e:
            logger.error(f"Vector search disabled: {e}")

    logger.info("Application startup completed successfully")

    # Yield control to the application
    yield

    # Cleanup on shutdown
    logger.info("Starting application shutdown sequence...")
    # Write out the per-route counts still held in memory (api_route_rollup).
    try:
        route_rollup.flush_now()
    except Exception as e:
        logger.warning(f"Error flushing route rollup: {e}")
    if pool:
        await pool.close()
    # Release the reused embedding httpx connection pools (async TEI provider +
    # the sync juddges_search client) so shutdown doesn't leak sockets.
    try:
        from app.embedding_providers import close_active_provider

        await close_active_provider()
    except Exception as e:
        logger.warning(f"Error during embedding provider cleanup: {e}")
    try:
        from juddges_search.embeddings import close_client as close_embeddings_client

        close_embeddings_client()
    except Exception as e:
        logger.warning(f"Error during embeddings client cleanup: {e}")
    # Close the shared Meilisearch client pool (#180).
    meili_service = getattr(app.state, "meili_service", None)
    if meili_service is not None:
        try:
            await meili_service.aclose()
        except Exception as e:
            logger.warning(f"Error during Meilisearch client cleanup: {e}")
        from app.api.search import set_search_service_singleton

        set_search_service_singleton(None)
    del app.state.checkpointer
    del app.state.agent
    logger.info("Application shutdown completed successfully")


def _apply_openapi_security_contracts(openapi_schema: dict) -> dict:
    """Express conjunctive auth requirements that FastAPI renders as OR."""
    set_active_model = (
        openapi_schema.get("paths", {}).get("/embeddings/models/active", {}).get("post")
    )
    if set_active_model is not None:
        set_active_model["security"] = [
            {"APIKeyHeader": [], "HTTPBearer": []},
        ]
    return openapi_schema


def custom_openapi():
    """
    Custom OpenAPI schema generation that handles LangServe route issues.

    LangServe generates Pydantic models dynamically which can cause issues
    during OpenAPI schema generation. This function catches those errors
    and generates a valid OpenAPI schema by excluding problematic routes.
    """
    from fastapi.openapi.utils import get_openapi

    if app.openapi_schema:
        return app.openapi_schema

    try:
        openapi_schema = get_openapi(
            title=app.title,
            version=app.version,
            description=app.description,
            routes=app.routes,
        )
        app.openapi_schema = _apply_openapi_security_contracts(openapi_schema)
        return app.openapi_schema
    except Exception as e:
        logger.error(f"Failed to generate full OpenAPI schema: {e}")
        logger.warning("Generating partial OpenAPI schema without LangServe routes")

        # Filter out LangServe routes that cause issues
        filtered_routes = [
            route
            for route in app.routes
            if not any(
                path in str(getattr(route, "path", ""))
                for path in ["/qa", "/chat", "/enhance_query"]
            )
        ]

        try:
            openapi_schema = get_openapi(
                title=app.title,
                version=app.version,
                description=app.description
                + " (Note: LangServe endpoints excluded from schema)",
                routes=filtered_routes,
            )
            app.openapi_schema = _apply_openapi_security_contracts(openapi_schema)
            return app.openapi_schema
        except Exception as fallback_error:
            logger.error(
                f"Failed to generate even partial OpenAPI schema: {fallback_error}"
            )
            # Return minimal valid schema
            return {
                "openapi": "3.1.0",
                "info": {
                    "title": app.title,
                    "version": app.version,
                    "description": "OpenAPI schema generation failed. See server logs.",
                },
                "paths": {},
            }


app = FastAPI(
    lifespan=lifespan,
    title="Juddges Legal Research API",
    description="Backend API for Juddges legal research platform with intelligent search, audit trail, and legal compliance",
    version="0.3.0",
    # Charges DEFAULT_RATE_LIMITS on include_router-mounted routes, which
    # SlowAPIMiddleware cannot match (#574). Enabled by default; set
    # RATE_LIMIT_ROUTER_BACKSTOP=false only for local debugging.
    dependencies=[Depends(enforce_default_rate_limits)],
    openapi_tags=[
        {
            "name": "deprecated",
            "description": "**Deprecated endpoints** - These endpoints are deprecated and will be removed in v0.4.0. Please migrate to the recommended alternatives listed in each endpoint's documentation.",
        },
    ],
)

# Override default OpenAPI schema generation
app.openapi = custom_openapi

# Configure rate limiting
logger.info("Configuring rate limiting...")
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
app.add_exception_handler(EmbeddingModelMismatchError, embedding_model_mismatch_handler)
register_llm_error_handlers(app)
logger.info(
    f"Rate limiting enabled: {', '.join(DEFAULT_RATE_LIMITS)} (storage: {RATE_LIMIT_STORAGE_URI})"
)

# Configure CORS with environment-based origins
# In development: Allow localhost and common dev ports
# In production: Restrict to specific frontend domains
_app_env = os.getenv("APP_ENV", "").strip().lower()
_raw_origins = os.getenv("ALLOWED_ORIGINS", "").strip()
_parsed_origins = (
    [o.strip() for o in _raw_origins.split(",") if o.strip()] if _raw_origins else []
)
_default_origins = [
    "http://localhost:3000",  # Next.js development
    "http://localhost:3006",  # Frontend container
    "http://127.0.0.1:3000",
    "http://127.0.0.1:3006",
    "http://localhost:8004",  # Backend API docs
]

if _parsed_origins:
    ALLOWED_ORIGINS = _parsed_origins
elif _app_env == "production":
    # In production, refuse to fall back to permissive localhost origins.
    # An empty list effectively blocks all cross-origin requests until
    # ALLOWED_ORIGINS is correctly configured.
    logger.critical(
        "ALLOWED_ORIGINS is empty or malformed in production! "
        f"(raw value: '{_raw_origins}'). "
        "CORS will block all cross-origin requests until this is fixed."
    )
    ALLOWED_ORIGINS = []
else:
    ALLOWED_ORIGINS = _default_origins
    if _raw_origins and not _parsed_origins:
        logger.warning(
            f"ALLOWED_ORIGINS env var is set but contains no valid origins (value: '{_raw_origins}'). "
            "Falling back to default development origins."
        )

# Add production origins if set (HTTPS only for security)
if os.getenv("VIRTUAL_HOST_FRONTEND"):
    frontend_host = os.getenv("VIRTUAL_HOST_FRONTEND")
    ALLOWED_ORIGINS.append(f"https://{frontend_host}")

logger.info(f"CORS allowed origins: {ALLOWED_ORIGINS}")

# Without this, slowapi never consults default_limits at all — only
# @limiter.limit-decorated routes are enforced. On the pinned FastAPI, its
# route lookup only matches routes registered directly on `app` (the
# LangServe chains, /docs, /openapi.json); routes mounted via include_router
# — most of this API — are not matched by the middleware. Those are covered
# by the app-wide enforce_default_rate_limits dependency instead (#574). The
# backstop is enabled by default; authenticated BFF routes forward a hashed
# per-user identity where user-specific quotas are required (#565). @limiter.limit decorators are
# unaffected and enforce regardless of mounting style.
#
# Registered first (innermost) deliberately: Starlette builds the middleware
# stack in reverse registration order, so the LAST middleware added ends up
# OUTERMOST. SlowAPIMiddleware is BaseHTTPMiddleware-based and short-circuits
# a 429 without calling call_next, so if it were outermost a rate-limited
# cross-origin response would skip CORSMiddleware entirely and arrive with no
# Access-Control-Allow-Origin header — an unreadable network error for the
# caller instead of a readable 429. CORSMiddleware is added last below so it
# stays outermost and wraps every response, including 429s.
app.add_middleware(SlowAPIMiddleware)

# Per-route usage counter (api_route_rollup). Pure ASGI, just outside SlowAPI
# and inside GZip/CORS: it reads the matched route template the router leaves
# in the scope, costs one dict increment per request and flushes off the
# request path. A 429 that SlowAPI short-circuits before routing counts as
# `<unmatched>`. See app/services/route_rollup.py.
app.add_middleware(RouteRollupMiddleware)

# Add GZip compression middleware for better performance
app.add_middleware(GZipMiddleware, minimum_size=1000)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,  # Specific origins only
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    allow_headers=[
        "Content-Type",
        "Authorization",
        "X-API-Key",
        "X-User-ID",
        "X-Request-ID",
    ],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    """Add security headers to all responses to protect against common attacks."""
    response = await call_next(request)

    # X-Content-Type-Options: Prevent MIME type sniffing
    response.headers["X-Content-Type-Options"] = "nosniff"

    # X-Frame-Options: Prevent clickjacking attacks
    response.headers["X-Frame-Options"] = "DENY"

    # X-XSS-Protection: Enable browser XSS protection
    response.headers["X-XSS-Protection"] = "1; mode=block"

    # Strict-Transport-Security: Force HTTPS connections
    response.headers["Strict-Transport-Security"] = (
        "max-age=31536000; includeSubDomains"
    )

    # Referrer-Policy: Control referrer information
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"

    # Content-Security-Policy: Mitigate XSS and injection attacks.
    #
    # This header applies to the BACKEND API responses (port 8004). JSON
    # endpoints don't execute scripts in the browser, but a loose CSP still
    # weakens posture for scanners and edge-case HTML responses.
    #
    # Two profiles:
    # - /docs, /redoc, /openapi.json — FastAPI's Swagger UI/ReDoc pages use
    #   inline <script> bootstrap. Keep 'unsafe-inline' on that path only so
    #   developer tools keep working.
    # - Everything else (JSON API) — strict script-src 'self'. XSS risk on a
    #   JSON endpoint is theoretical (browsers don't execute inline scripts
    #   in application/json), but strict CSP is free defense in depth.
    #
    # Frontend CSP (Next.js hydration scripts) is a separate concern tracked
    # apart from this middleware — Next.js middleware must emit a per-request
    # nonce and this header's script-src must then include 'nonce-<…>'.
    path = request.url.path
    docs_paths = ("/docs", "/redoc", "/openapi.json")
    script_src = (
        "'self' 'unsafe-inline'"
        if any(path.startswith(p) for p in docs_paths)
        else "'self'"
    )
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; "
        f"script-src {script_src}; "
        "style-src 'self' 'unsafe-inline'; "
        "img-src 'self' blob: https: data:; "
        "font-src 'self' data:; "
        "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://api.openai.com; "
        "frame-ancestors 'none'; "
        "base-uri 'self'; "
        "form-action 'self'; "
        "upgrade-insecure-requests"
    )

    return response


# Cache-Control rules, evaluated in order — the first matching path fragment
# wins. Defined once at import time (instead of rebuilding the literal strings
# on every response) and looked up by a single pass in the middleware below.
# Order matters: the more specific "/dashboard/stats" must precede the broader
# "/dashboard/" so it keeps its longer max-age.
_CACHE_CONTROL_RULES: tuple[tuple[tuple[str, ...], str], ...] = (
    (("/dashboard/stats",), "public, max-age=14400"),  # 4 hours
    (("/dashboard/",), "public, max-age=3600"),  # 1 hour
    (("/collections",), "public, max-age=1800"),  # 30 minutes
    (
        ("/legal/dpa", "/legal/retention-policies"),
        "public, max-age=86400",  # 24 hours (legal docs rarely change)
    ),
)


@app.middleware("http")
async def add_cache_headers(request, call_next):
    """Add HTTP cache headers for static and cacheable content."""
    response = await call_next(request)

    if response.status_code >= 400:
        response.headers["Cache-Control"] = "no-store"
        return response

    path = request.url.path
    for fragments, cache_control in _CACHE_CONTROL_RULES:
        if any(fragment in path for fragment in fragments):
            response.headers["Cache-Control"] = cache_control
            break

    return response


@app.get("/")
async def redirect_root_to_docs():
    return RedirectResponse("/docs")


# ============================================================================
# Router Registration — Authentication Tiers
# ============================================================================
# PUBLIC:    health_router (/health, /health/healthz — no auth)
#            guest_sessions_router (/api/guest-sessions — public)
#            blog_router — public GET endpoints (list/get posts, categories)
#            legal_router — static legal documents (DPA, retention policies)
#            invites_router (/auth/invites/redeem — no API key; reached via
#                            the BFF, protected by its own rate limit and
#                            the invite code itself)
#
# API_KEY:   LangServe routes (/qa, /chat, /enhance_query)
#            documents_router, collections_router, publications_router
#            extraction_router, schemas_router, schema_generator_router
#            example_questions_router
#            dashboard_router, summarization_router, precedents_router
#            topic_modeling_router, argumentation_router, embeddings_router
#            search_router
#            health_router — /health/status (sub-route API key guard)
#
# USER:      blog_router — API_KEY at router level + JWT per-endpoint for
#                          write operations (like, bookmark, admin CRUD)
#
# ADMIN:     admin_router (/api/admin — require_admin on every endpoint)
#
# MIXED:     events_router    — API_KEY at router level,
#                               get_optional_user per endpoint
#            feedback_router  — no router-level auth (allows anonymous),
#                               get_optional_user per endpoint
#            audit_router     — JWT enforced per-endpoint
#            consent_router   — JWT enforced per-endpoint
# ============================================================================

# Add routes with API key protection and an explicit LLM budget.
# add_routes builds its own handlers, so @limiter.limit cannot reach them —
# the budget is enforced as a dependency instead. See app/llm_rate_limit.py.
add_routes(
    app,
    chain,
    path="/qa",
    dependencies=[Depends(verify_api_key), Depends(enforce_llm_rate_limit)],
)
add_routes(
    app,
    chat_chain,
    path="/chat",
    dependencies=[Depends(verify_api_key), Depends(enforce_llm_rate_limit)],
)

add_routes(
    app,
    enhance_query_chain,
    path="/enhance_query",
    dependencies=[Depends(verify_api_key), Depends(enforce_llm_rate_limit)],
)

# Routers protected by API key only (no extra prefix/tag overrides).
API_KEY_PROTECTED_ROUTERS = [
    documents_router,
    # literal /collections/<segment> routes must register before the /{collection_id} catch-all
    collections_from_filter_router,
    collection_pairs_router,
    collections_router,
    mcp_keys_router,
    mcp_usage_router,
    compare_router,
    publications_router,
    extraction_router,
    schemas_router,
    schema_generator_router,
    example_questions_router,
    dashboard_router,
    summarization_router,
    precedents_router,
    topic_modeling_router,
    argumentation_router,
    judge_fingerprint_router,
    embeddings_router,
    blog_router,
    search_router,
    search_v2_router,
    reasoning_lines_router,
]
for _router in API_KEY_PROTECTED_ROUTERS:
    app.include_router(_router, dependencies=[Depends(verify_api_key)])

# Include Day 1 feature routers
# Guest sessions - no API key required (public endpoint)
app.include_router(guest_sessions_router)

# Invite-gated registration - no API key dependency; nothing on this router
# verifies one. Its protection is the invite code plus its own rate limits
# (shared IP ceiling and per-email budget — see app/api/invites.py).
app.include_router(invites_router)

# App events - requires API key authentication (browser traffic goes through
# the Next.js /api/events proxy, which injects the key server-side)
app.include_router(events_router, dependencies=[Depends(verify_api_key)])

# Feedback - intentionally open (no API key) to allow anonymous feedback
# submissions from unauthenticated users. Per-endpoint auth via
# get_optional_user handles authenticated vs anonymous feedback.
app.include_router(feedback_router)

# Include audit trail and compliance routers (JWT authentication required)
# These endpoints are for authenticated users only
app.include_router(audit_router)
app.include_router(consent_router)
app.include_router(legal_router)

# Admin panel endpoints (JWT authentication via require_admin dependency)
# No verify_api_key - authentication is handled entirely by require_admin
app.include_router(admin_router)

# Health check and status monitoring
# Note: /health is public, /health/status requires API key (configured in router)
app.include_router(health_router)

# MCP server (juddges-mcp). Mounted as a sub-app, deliberately NOT in
# API_KEY_PROTECTED_ROUTERS: external AI clients do not hold the shared
# BACKEND_API_KEY, their credential is the per-user MCP key that
# McpAuthMiddleware resolves. A mounted sub-app also stays out of
# /openapi.json, so tool changes cannot trip the OpenAPI Type Drift check.
# Mounted after the router loop above: a Mount at /mcp matches every /mcp/...
# path, so registered earlier it would swallow /mcp/keys.
app.mount("/mcp", mcp_mount)

if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8000, ssl_keyfile=None, ssl_certfile=None)
