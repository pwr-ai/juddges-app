import re
from typing import Any, Literal

from juddges_search.models import DocumentChunk, LegalDocument
from juddges_search.retrieval.config import (
    OPTIMIZED_CHUNK_ALPHA,
    OPTIMIZED_CHUNK_DOCS_LIMIT,
    OPTIMIZED_CHUNK_FETCH_LIMIT,
)
from pydantic import BaseModel, Field, field_validator

from app.models.common import PaginationMetadata


class SearchChunksRequest(BaseModel):
    """Request for chunk-based document search."""

    query: str = Field(
        description="Search query string",
        examples=["podatek VAT", "interpretacja podatkowa"],
    )
    limit_docs: int = Field(
        default=OPTIMIZED_CHUNK_DOCS_LIMIT,
        ge=1,
        le=100,
        description="Number of unique documents to return (via their best chunks). Max 100.",
    )
    alpha: float = Field(
        default=OPTIMIZED_CHUNK_ALPHA,
        ge=0.0,
        le=1.0,
        description="Hybrid search balance: 0.0=pure BM25 (keyword), 0.5=hybrid (balanced), 1.0=pure vector (semantic).",
        examples=[0.0, 0.5, 0.7, 1.0],
    )
    languages: list[str] | None = Field(
        default=None,
        description="Language codes to filter by. Accepts 'pl', 'en', or 'uk' (normalized to 'en'). Note: 'uk' = United Kingdom (English), not Ukraine.",
        examples=[["pl"], ["en"], ["uk"], ["pl", "en"]],
    )
    segment_types: list[str] | None = Field(
        default=None,
        description="Segment types to filter by (e.g., 'uzasadnienie', 'sentencja').",
        examples=[["uzasadnienie"], ["sentencja", "uzasadnienie"]],
    )
    fetch_full_documents: bool = Field(
        default=False,
        description="Whether to fetch full document objects in addition to chunks",
    )
    limit_chunks: int = Field(
        default=OPTIMIZED_CHUNK_FETCH_LIMIT,
        ge=100,
        le=5000,
        description="Number of raw chunks to fetch for Python GroupBy. Higher=better quality but slower.",
        examples=[150, 500, 1000],
    )
    mode: Literal["rabbit", "thinking"] = Field(
        default="rabbit",
        description="Search mode: 'rabbit' (fast hybrid search) or 'thinking' (enhanced with AI query rewriting)",
        examples=["rabbit", "thinking"],
    )
    api_version: Literal["enhanced", "legacy"] = Field(
        default="enhanced",
        description="Search implementation: 'enhanced' (default, parallel queries + RRF fusion) or 'legacy' (simple sequential search)",
    )
    offset: int = Field(
        default=0,
        ge=0,
        le=10000,
        description="Offset for pagination (0-indexed). Max 10000 to prevent performance issues.",
        examples=[0, 10, 20, 50],
    )
    include_count: bool = Field(
        default=True,
        description="Whether to include estimated total count on first request. Set to False for subsequent load-more requests.",
    )
    result_view: Literal["card", "full"] = Field(
        default="card",
        description="Payload size selector: 'card' returns a trimmed ~10-field "
        "card-friendly document (default, fastest), 'full' returns the legacy "
        "complete LegalDocument payload.",
    )

    # NEW FILTER FIELDS FOR ENHANCED FILTERING
    jurisdictions: list[str] | None = Field(
        default=None,
        description="Filter by jurisdictions (PL, UK)",
        examples=[["PL"], ["UK"], ["PL", "UK"]],
    )
    court_names: list[str] | None = Field(
        default=None, description="Filter by specific court names"
    )
    court_levels: list[str] | None = Field(
        default=None,
        description="Filter by court hierarchy level",
        examples=[["Supreme Court"], ["Appeal Court"]],
    )
    case_types: list[str] | None = Field(
        default=None,
        description="Filter by case type",
        examples=[["Criminal"], ["Civil"]],
    )
    decision_types: list[str] | None = Field(
        default=None,
        description="Filter by decision type",
        examples=[["Judgment"], ["Order"]],
    )
    outcomes: list[str] | None = Field(
        default=None,
        description="Filter by case outcome",
        examples=[["Granted"], ["Dismissed"]],
    )
    keywords: list[str] | None = Field(
        default=None, description="Filter by keywords (OR logic)"
    )
    legal_topics: list[str] | None = Field(
        default=None, description="Filter by legal topics (OR logic)"
    )
    cited_legislation: list[str] | None = Field(
        default=None, description="Filter by cited legislation"
    )
    date_from: str | None = Field(
        default=None,
        description="Filter decisions from this date (inclusive, ISO format YYYY-MM-DD)",
    )
    date_to: str | None = Field(
        default=None,
        description="Filter decisions until this date (inclusive, ISO format YYYY-MM-DD)",
    )
    facets: list[str] | None = Field(
        default=None,
        max_length=20,
        description=(
            "Meilisearch facets to compute on this search. Each name must be "
            "in the index'''s filterableAttributes. Used by the frontend "
            "tag-array autocomplete to surface per-value counts."
        ),
    )
    facet_query: str | None = Field(
        default=None,
        description=(
            "Optional substring filter on facet values (Meilisearch "
            "`facetQuery`). Narrows the returned facetDistribution to values "
            "that match this prefix/substring."
        ),
    )

    @field_validator("facets")
    @classmethod
    def validate_facet_names(cls, v: list[str] | None) -> list[str] | None:
        if v is not None:
            bad = [n for n in v if not re.fullmatch(r"[a-z0-9_]+", n)]
            if bad:
                raise ValueError(f"invalid facet name(s): {bad}")
        return v

    @field_validator("languages")
    @classmethod
    def validate_languages_field(cls, v: list[str] | None) -> list[str] | None:
        from app.utils.validators import validate_languages

        return validate_languages(v)

    @field_validator("segment_types")
    @classmethod
    def validate_segment_types_field(cls, v: list[str] | None) -> list[str] | None:
        # This assumes a validator exists for segment_types.
        # If not, it should be created in app.utils.validators
        # For now, we will just return the value.
        # from app.utils.validators import validate_segment_types
        # return validate_segment_types(v)
        return v


class SearchChunksResponse(BaseModel):
    """Response for chunk-based document search."""

    chunks: list[DocumentChunk] = Field(
        description="Best matching chunks (one per unique document)"
    )
    documents: list[LegalDocument] | None = Field(
        default=None,
        description="Full document objects (only if fetch_full_documents=True)",
    )
    total_chunks: int = Field(
        description="Number of chunks returned (equals number of unique documents found)"
    )
    unique_documents: int = Field(
        description="Number of unique documents represented by the chunks"
    )
    query_time_ms: float | None = Field(
        default=None,
        description="Query execution time in milliseconds",
    )
    timing_breakdown: dict[str, float | bool | str] | None = Field(
        default=None,
        description="Detailed timing measurements (ms) for each phase of the chunk search pipeline",
    )
    pagination: PaginationMetadata | None = Field(
        default=None,
        description="Pagination metadata for progressive loading (infinite scroll support)",
    )
    enhanced_query: str | None = Field(
        default=None,
        description="AI-enhanced query text (only present when mode='thinking')",
    )
    query_enhancement_used: bool = Field(
        default=False,
        description="Whether query enhancement was applied (True for mode='thinking')",
    )
    semantic_query: str | None = Field(
        default=None,
        description="Semantic/vector-optimized query used for embedding retrieval.",
    )
    keyword_query: str | None = Field(
        default=None,
        description="Keyword/full-text optimized query used for lexical retrieval.",
    )
    inferred_filters: dict[str, Any] | None = Field(
        default=None,
        description="LLM-inferred filters applied to search when not explicitly provided by the user.",
    )
    query_analysis_source: Literal["llm", "heuristic"] | None = Field(
        default=None,
        description="Source of query analysis for thinking mode.",
    )
    facetDistribution: dict[str, dict[str, int]] | None = Field(
        default=None,
        description=(
            "Meilisearch facet counts keyed by field, then value. Populated "
            "only when the request asked for facets."
        ),
    )
    facetStats: dict[str, dict[str, float]] | None = Field(
        default=None,
        description=(
            "Meilisearch numeric facet stats (min/max) keyed by field. "
            "Populated only when the request asked for facets."
        ),
    )


class FacetOption(BaseModel):
    """A single facet option with count."""

    value: str = Field(description="The facet value (e.g., 'Criminal', 'PL')")
    count: int = Field(description="Number of documents with this value")


class FacetsResponse(BaseModel):
    """Response containing facet counts for filters."""

    facets: dict[str, list[FacetOption]] = Field(
        description="Facets grouped by type (e.g., {'case_type': [{'value': 'Criminal', 'count': 234}]})"
    )
