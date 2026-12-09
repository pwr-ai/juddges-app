import uuid

from juddges_search.models import LegalDocument, LegalDocumentMetadata
from juddges_search.retrieval.config import (
    MAX_INVALID_UUIDS_TO_SHOW,
)
from pydantic import BaseModel, Field, field_validator

from app.config import settings
from app.models.common import validate_id_format


class SimilarDocumentsRequest(BaseModel):
    document_ids: list[str] = Field(
        description="One or more document IDs to find similar documents for",
        min_length=1,
    )
    top_k: int = Field(
        default=10,
        description="Maximum number of similar documents to return per input document",
        ge=1,
        le=100,
    )

    @field_validator("document_ids")
    @classmethod
    def validate_document_ids(cls, v: list[str]) -> list[str]:
        return [validate_id_format(doc_id, "document_id") for doc_id in v]


class SimilarDocumentResult(BaseModel):
    document_id: str = Field(description="Document ID (reference ID)")
    db_id: str = Field(description="Internal database UUID")
    similarity_score: float = Field(
        description="Similarity score (0.0 to 1.0, higher is more similar)"
    )
    title: str | None = Field(default=None, description="Document title")
    document_type: str | None = Field(default=None, description="Type of document")
    date_issued: str | None = Field(
        default=None, description="Date when document was issued"
    )
    publication_date: str | None = Field(
        default=None, description="Date when document was published"
    )
    document_number: str | None = Field(default=None, description="Document number")
    country: str | None = Field(default=None, description="Country code")
    language: str | None = Field(default=None, description="Language code")


class SimilarDocumentsResponse(BaseModel):
    query_document_id: str = Field(description="The document ID that was queried")
    similar_documents: list[SimilarDocumentResult] = Field(
        description="List of similar documents"
    )
    total_found: int = Field(description="Total number of similar documents found")


class DocumentsByUuidRequest(BaseModel):
    """Request to get documents by UUIDs."""

    document_uuids: list[str] = Field(
        description="List of document UUIDs", min_length=1, max_length=100
    )
    return_vectors: bool = Field(
        default=False, description="Whether to include vector embeddings"
    )
    include_scores: bool = Field(
        default=False, description="Whether to include scores in metadata"
    )
    return_properties: list[str] | None = Field(
        default=None,
        description="Optional list of property names to return. If None, returns all properties. "
        "Use empty list [] to return only UUIDs (lightweight). "
        "Example: ['document_id', 'title', 'summary'] returns only those fields.",
        examples=[["document_id", "title", "summary"], []],
    )

    @field_validator("document_uuids")
    @classmethod
    def validate_document_uuids_field(cls, v: list[str]) -> list[str]:
        """Validate UUID format and list length."""
        if len(v) > 100:
            raise ValueError("Maximum 100 UUIDs allowed per request")

        invalid_uuids = []
        for uuid_str in v:
            try:
                uuid.UUID(uuid_str)
            except (ValueError, TypeError):
                invalid_uuids.append(uuid_str)
        if invalid_uuids:
            raise ValueError(
                f"Invalid UUID format(s): {invalid_uuids[:MAX_INVALID_UUIDS_TO_SHOW]}"
            )
        return v


class DocumentsByUuidResponse(BaseModel):
    """Response with documents retrieved by UUIDs."""

    documents: list[LegalDocument] = Field(description="Retrieved documents")


class DocumentRequest(BaseModel):
    """Request model for retrieving a single document by ID."""

    document_id: str = Field(description="Document ID to retrieve")
    return_vectors: bool = Field(
        default=False, description="Whether to include vector embeddings"
    )
    include_base_fields: bool = Field(
        default=False,
        description=(
            "Include extracted base-schema columns (base_appellant, "
            "base_appeal_outcome, base_num_victims, …) under the response's "
            "`base_fields` key, plus structure_*/deep_* extraction columns "
            "under `extraction_fields`. Off by default to keep payloads lean."
        ),
    )


class DocumentResponse(BaseModel):
    """Response model for a single document."""

    document: LegalDocument = Field(description="The retrieved document")


class BatchDocumentsRequest(BaseModel):
    """Request model for retrieving multiple documents by IDs."""

    document_ids: list[str] = Field(description="List of document IDs to retrieve")
    return_vectors: bool = Field(
        default=False, description="Whether to include vector embeddings"
    )
    return_properties: list[str] | None = Field(
        None,
        description="Optional list of property names to return. If None, returns all properties. Use to optimize performance by fetching only needed fields.",
        max_length=settings.MAX_RETURN_PROPERTIES,
    )
    include_base_fields: bool = Field(
        default=False,
        description=(
            "Include extracted base-schema columns (base_appellant, "
            "base_appeal_outcome, base_num_victims, …) under each document's "
            "`base_fields` key, plus structure_*/deep_* extraction columns "
            "under `extraction_fields`. Off by default to keep payloads lean."
        ),
    )


class BatchDocumentsResponse(BaseModel):
    """Response model for multiple documents."""

    documents: list[LegalDocument] = Field(description="List of retrieved documents")


class SearchDocumentsRequest(BaseModel):
    """Request for document search with metadata."""

    query: str = Field(description="Search query string")
    mode: str = Field(
        default="rabbit",
        description="Search mode: 'rabbit' (fast hybrid search) or 'thinking' (enhanced with AI query rewriting)",
        examples=["rabbit", "thinking"],
    )
    alpha: float = Field(
        default=0.5,
        ge=0.0,
        le=1.0,
        description="Hybrid search balance: 0.0=pure BM25 (keyword), 1.0=pure vector (semantic). Default 0.5 (balanced).",
        examples=[0.0, 0.5, 0.7, 1.0],
    )
    languages: list[str] | None = Field(
        default=None,
        description="Language codes to filter by. Accepts 'pl', 'en', or 'uk' (normalized to 'en'). Note: 'uk' = United Kingdom (English), not Ukraine.",
        examples=[["pl"], ["en"], ["uk"], ["pl", "en"]],
    )

    @field_validator("languages")
    @classmethod
    def validate_languages_field(cls, v: list[str] | None) -> list[str] | None:
        from app.utils.validators import validate_languages

        return validate_languages(v)

    @field_validator("mode")
    @classmethod
    def validate_mode_field(cls, v: str) -> str:
        """Validate mode parameter - must be 'rabbit' or 'thinking'."""
        v_lower = v.strip().lower()
        valid_modes = {"rabbit", "thinking"}
        if v_lower not in valid_modes:
            raise ValueError(
                f"Invalid mode: '{v}'. Must be one of: 'rabbit' or 'thinking'"
            )
        return v_lower

    return_properties: list[str] | None = Field(
        default=None,
        description="Optional list of property names to return. If None, returns all properties. "
        "Use to speed up queries when only specific fields are needed. "
        "Example: ['document_id', 'title', 'summary']",
        examples=[["document_id", "title", "summary"]],
    )


class SearchDocumentsResponse(BaseModel):
    """Response for document search with metadata."""

    documents: list[LegalDocumentMetadata] = Field(
        description="Matching documents (lightweight metadata, up to 100)"
    )
    total_count: int = Field(
        description="Total count of matching documents (may be capped at 100)"
    )
    is_capped: bool = Field(
        description="True if total_count reached MAX_DOCUMENT_COUNT_LIMIT, indicating there may be more results"
    )
    query_time_ms: float | None = Field(
        default=None,
        description="Query execution time in milliseconds (core database query only)",
    )
