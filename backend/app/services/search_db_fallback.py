"""Postgres fallback for document search when Meilisearch is unavailable (#539).

Only a small, safe subset of Meilisearch filters is translated (jurisdiction
and decision date). Anything else is reported as untranslatable so the caller
answers with a typed 503 instead of silently returning wider results.
"""

from __future__ import annotations

import re
import time
from typing import Any

from app.judgments_pkg.search import (
    _build_search_rpc_params,
    _empty_filters,
    _generate_search_embedding,
    _get_search_client,
    _run_hybrid_search,
)
from app.services.meilisearch_config import transform_judgment_for_meilisearch

_JURISDICTION_RE = re.compile(r'jurisdiction\s*=\s*"([^"]+)"')
_DATE_RE = re.compile(r'decision_date\s*(>=|<=)\s*"(\d{4}-\d{2}-\d{2})"')
_OR_SPLIT_RE = re.compile(r"\s+OR\s+")
_AND_SPLIT_RE = re.compile(r"\s+AND\s+")

_BROWSE_COLUMNS = (
    "id,case_number,jurisdiction,court_name,court_level,decision_date,"
    "publication_date,title,summary,judges,case_type,decision_type,outcome,"
    "keywords,legal_topics,cited_legislation,source_url,created_at,updated_at"
)
_MAX_ALPHA = 0.99


def _split_top_level_and(filters: str) -> list[str]:
    """Split on ``AND`` outside parentheses."""
    parts: list[str] = []
    depth = 0
    start = 0
    i = 0
    while i < len(filters):
        ch = filters[i]
        if ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
        elif depth == 0:
            m = _AND_SPLIT_RE.match(filters, i)
            if m:
                parts.append(filters[start:i])
                i = m.end()
                start = i
                continue
        i += 1
    parts.append(filters[start:])
    return [p.strip() for p in parts]


def parse_meili_filter_for_db(filters: str | None) -> dict[str, Any] | None:
    """Translate a Meilisearch filter string into the Postgres filter dict.

    Returns ``None`` when any clause cannot be translated faithfully.
    """
    result = _empty_filters()
    if not filters or not filters.strip():
        return result

    jurisdictions: list[str] = []
    for clause in _split_top_level_and(filters.strip()):
        while clause.startswith("(") and clause.endswith(")"):
            clause = clause[1:-1].strip()
        if not clause:
            return None
        date_match = _DATE_RE.fullmatch(clause)
        if date_match:
            op, value = date_match.groups()
            key = "date_from" if op == ">=" else "date_to"
            if result[key] is not None:
                return None
            result[key] = value
            continue
        alternatives = _OR_SPLIT_RE.split(clause)
        found: list[str] = []
        for alt in alternatives:
            m = _JURISDICTION_RE.fullmatch(alt.strip())
            if not m:
                return None
            found.append(m.group(1))
        jurisdictions.extend(found)

    if jurisdictions:
        result["jurisdictions"] = list(dict.fromkeys(jurisdictions))
    return result


def row_to_meili_hit(row: dict[str, Any]) -> dict[str, Any]:
    """Shape a ``judgments`` / RPC row like a Meilisearch hit."""
    hit = transform_judgment_for_meilisearch(row)
    hit.pop("full_text", None)
    return hit


async def db_documents_search(
    query: str,
    limit: int,
    offset: int,
    filters_dict: dict[str, Any],
    *,
    allow_semantic: bool,
    semantic_ratio: float,
) -> dict[str, Any]:
    """Run the document search against Postgres. Exceptions propagate."""
    client = await _get_search_client()
    start = time.perf_counter()

    if not query:
        rows = await _browse(client, limit, offset, filters_dict)
    else:
        alpha = 0.0
        embedding: list[float] | None = None
        if allow_semantic and semantic_ratio > 0:
            embedding, _ms, _fallback = await _generate_search_embedding(
                query, semantic_ratio
            )
            if embedding is not None:
                alpha = min(semantic_ratio, _MAX_ALPHA)
        params = _build_search_rpc_params(
            embedding,
            query,
            "auto",
            filters_dict,
            alpha,
            limit,
            offset,
            query_type="mixed",
        )
        rows, _ms = await _run_hybrid_search(client, params)

    hits = [row_to_meili_hit(r) for r in rows]
    return {
        "hits": hits,
        "query": query,
        "processingTimeMs": int((time.perf_counter() - start) * 1000),
        "estimatedTotalHits": offset + len(hits) + (1 if len(hits) == limit else 0),
        "search_mode": "db_fallback",
    }


async def _browse(
    client: Any, limit: int, offset: int, filters_dict: dict[str, Any]
) -> list[dict[str, Any]]:
    import asyncio

    q = client.table("judgments").select(_BROWSE_COLUMNS)
    if filters_dict.get("jurisdictions"):
        q = q.in_("jurisdiction", filters_dict["jurisdictions"])
    if filters_dict.get("date_from"):
        q = q.gte("decision_date", filters_dict["date_from"])
    if filters_dict.get("date_to"):
        q = q.lte("decision_date", filters_dict["date_to"])
    q = q.order("decision_date", desc=True).range(offset, offset + limit - 1)
    execute = q.execute
    if asyncio.iscoroutinefunction(execute):
        response = await execute()
    else:
        response = await asyncio.to_thread(execute)
    return response.data or []
