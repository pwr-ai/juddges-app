from typing import Any, Literal

from pydantic import BaseModel, Field, model_validator


class BaseSchemaExtractionRequest(BaseModel):
    """Request for extracting data using the universal base legal schema."""

    document_ids: list[str] = Field(
        description="List of document IDs to extract from",
        min_length=1,
    )
    jurisdiction_override: Literal["en_uk", "en_us", "pl"] | None = Field(
        default=None,
        description="Override automatic jurisdiction detection",
    )
    additional_instructions: str | None = Field(
        default=None,
        description="Additional extraction instructions",
    )
    llm_name: Literal["gpt-5-nano", "gpt-5-mini", "gpt-5"] = Field(
        default="gpt-5-mini",
        description="LLM model to use for extraction",
    )


class BaseSchemaExtractionResult(BaseModel):
    """Result of base schema extraction for a single document."""

    document_id: str
    jurisdiction: str
    status: str  # completed, failed
    extracted_data: dict[str, Any] | None = None
    validation_errors: list[str] | None = None
    error_message: str | None = None


class BaseSchemaExtractionResponse(BaseModel):
    """Response for base schema extraction."""

    results: list[BaseSchemaExtractionResult]
    total_documents: int
    successful_extractions: int
    failed_extractions: int


class ExtractedDataFilterRequest(BaseModel):
    """Request for filtering documents by extracted_data fields."""

    filters: dict[str, Any] = Field(
        default_factory=dict,
        description="Filter criteria as field -> value or field -> [values] mapping",
    )
    text_query: str | None = Field(
        default=None,
        description="Full-text search query across text fields",
    )
    limit: int = Field(
        default=50,
        ge=1,
        le=200,
        description="Maximum number of results",
    )
    offset: int = Field(
        default=0,
        ge=0,
        description="Pagination offset",
    )


class AggregateRequest(BaseModel):
    """Request for POST /extractions/base-schema/aggregate (#707)."""

    filters: dict[str, Any] = Field(
        default_factory=dict,
        description="Same shape as ExtractedDataFilterRequest.filters (list_extracted_filter_matches keys)",
    )
    text_query: str | None = Field(
        default=None, description="Full-text query across text fields"
    )
    fields: list[str] | None = Field(
        default=None,
        description="Fields to aggregate; null = the default set. Must be aggregable (see aggregate_fields.py).",
    )
    sample_size: int | None = Field(
        default=None,
        ge=1,
        le=20000,
        description="Seeded random sample size; null = whole cohort",
    )
    seed: int | None = Field(
        default=None,
        ge=-(2**31),
        le=2**31 - 1,
        description="Required when sample_size is set",
    )
    top_n: int = Field(
        default=20,
        ge=1,
        le=100,
        description="Values kept per categorical field; the rest fold into 'other'",
    )

    @model_validator(mode="after")
    def _seed_required_with_sample(self) -> "AggregateRequest":
        if self.sample_size is not None and self.seed is None:
            raise ValueError("seed is required when sample_size is set")
        return self


class AggregateResponse(BaseModel):
    """Response for POST /extractions/base-schema/aggregate — mirrors the RPC's JSONB."""

    total: int
    sample_n: int
    seed: int | None = None
    fields: dict[str, dict[str, Any]]


class NLFilterRequest(BaseModel):
    """Request for translating a natural-language question into base-schema filters."""

    query: str = Field(
        ...,
        min_length=1,
        description="Plain-language question to translate into structured filters",
    )


class NLFilterResponse(BaseModel):
    """Translated filter payload, matching the body shape of the filter endpoint."""

    filters: dict[str, Any] = Field(
        default_factory=dict,
        description="Structured filters in the JSONB shape accepted by the RPC",
    )
    text_query: str | None = Field(
        default=None,
        description="Free-text query split out from the structured filters",
    )


class FacetCount(BaseModel):
    """Count for a single facet value."""

    value: str
    count: int


class FacetCountsResponse(BaseModel):
    """Response for facet counts query."""

    field: str
    counts: list[FacetCount]
    total: int


class HistogramBucket(BaseModel):
    """A single equal-width bucket of a numeric distribution."""

    bucket_lo: float
    bucket_hi: float
    count: int


class NumericHistogramResponse(BaseModel):
    """Distribution histogram for a numeric extracted-data field."""

    field: str
    buckets: list[HistogramBucket]
    total: int


class FilterFieldConfig(BaseModel):
    """Configuration for a filter field."""

    field: str
    type: str  # string, number, boolean, array
    filter_type: str  # facet, text_search, range, array_contains
    label: str
    order: int
    description: str
    enum_values: list[str] | None = None


class FilterOptionsResponse(BaseModel):
    """Response for filter options query."""

    fields: list[FilterFieldConfig]


class BaseSchemaDefinitionResponse(BaseModel):
    """Response containing localized base schema definitions for UI display."""

    schema_key: str
    default_locale: Literal["en", "pl"] = "en"
    available_locales: list[Literal["en", "pl"]]
    schemas: dict[str, dict[str, Any]]
