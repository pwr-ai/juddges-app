"""Per-client budget for the LangServe LLM routes.

LangServe registers /qa, /chat and /enhance_query through ``add_routes``,
which exposes no route function for ``@limiter.limit`` to decorate. These
three endpoints, plus ``POST /schema-generator/test`` (which calls
``enforce_llm_rate_limit`` in-handler), are the only ones in the backend that
call ChatOpenAI on every request, so they get an explicit budget check instead.

The budget is a ``Budget`` from ``app.rate_limiter``: it uses the same
``limits`` storage URI as the rest of the app, so a Redis-backed deployment
shares one counter across processes, and it is keyed by ``get_client_ip``.
"""

from __future__ import annotations

from app.rate_limiter import Budget, make_budget_dependency

DEFAULT_LLM_RATE_LIMIT = "20/hour"

LLM_BUDGET = Budget(
    bucket="llm", env_var="LLM_RATE_LIMIT", default=DEFAULT_LLM_RATE_LIMIT
)

# Charge one LLM call against the caller's budget, or reject with 429.
enforce_llm_rate_limit = make_budget_dependency(
    LLM_BUDGET,
    detail={
        "code": "LLM_RATE_LIMIT_EXCEEDED",
        "message": (
            "Too many AI requests. This limit protects the shared "
            "research budget — please try again later."
        ),
    },
)
