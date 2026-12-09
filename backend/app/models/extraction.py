from enum import Enum
from typing import Any, ClassVar, Literal

from juddges_search.chains.models import QuestionDict
from juddges_search.info_extraction.extractor import InformationExtractor
from juddges_search.models import DocumentChunk, LegalDocument
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from werkzeug.utils import secure_filename

from app.models.common import PaginationMetadata, validate_id_format


class DocumentRetrievalRequest(BaseModel):
    """Request for simplified document search (legacy endpoint - no pagination or filtering)."""

    question: str = Field(
        description="Question text",
        examples=["jakie wagi narkotykow uwazane sa za znaczne"],
    )
    mode: Literal["rabbit", "thinking"] = Field(
        description="Retrieval mode", default="rabbit"
    )


class DocumentRetrievalResponse(BaseModel):
    question: str | QuestionDict = Field(
        description="Question text or structured question input"
    )
    question_rewritten: str | QuestionDict | None = Field(
        default=None,
        description="Rewritten/enhanced question text or structured question input",
    )
    chunks: list[DocumentChunk] = Field(description="Retrieved document chunks")
    documents: list[LegalDocument] = Field(
        description="Source documents for the chunks"
    )
    pagination: PaginationMetadata | None = Field(
        default=None,
        description="Offset-based progressive-loading pagination metadata "
        "(mirrors the underlying search response).",
    )


class DocumentProcessingStatus(str, Enum):
    PENDING = "pending"
    PROCESSING = "processing"
    COMPLETED = "completed"
    FAILED = "failed"
    PARTIALLY_COMPLETED = "partially_completed"


class DocumentExtractionSubmissionResponse(BaseModel):
    model_config = ConfigDict(
        populate_by_name=True
    )  # Allows both task_id and job_id to work

    task_id: str = Field(
        ...,
        description="Job ID (also known as task_id for backward compatibility)",
        alias="job_id",
    )
    status: Literal["accepted", "rejected"]
    message: str | None = None


class SimpleExtractionRequest(BaseModel):
    collection_id: str = Field(
        min_length=1,
        max_length=255,
        description="Collection ID (alphanumeric, hyphens, underscores, dots only)",
    )
    schema_id: str | None = Field(
        default=None,
        min_length=1,
        max_length=255,
        description="Schema ID (alphanumeric, hyphens, underscores, dots only)",
    )
    document_ids: list[str] | None = Field(
        default=None,
        min_length=1,
        description="List of document IDs to extract",
    )
    extraction_context: str = Field(
        description="Context of the extraction, e.g. 'The task is to extract information from court judgments related drug abuse'"
    )
    additional_instructions: str | None = Field(
        default=None,
        description="Additional qualitative instructions for the extraction",
    )
    language: Literal["pl", "en"] = Field(
        default="pl", description="Language for extraction ('pl' or 'en')"
    )

    @field_validator("collection_id")
    @classmethod
    def validate_collection_id(cls, v: str) -> str:
        return validate_id_format(v, "collection_id")

    @field_validator("schema_id")
    @classmethod
    def validate_schema_id_format(cls, v: str | None) -> str | None:
        if v is not None:
            return validate_id_format(v, "schema_id")
        return v

    @field_validator("document_ids")
    @classmethod
    def validate_document_ids(cls, v: list[str] | None) -> list[str] | None:
        if v is not None:
            return [validate_id_format(doc_id, "document_id") for doc_id in v]
        return v


class BulkExtractionRequest(BaseModel):
    """Request for applying multiple schemas to documents simultaneously."""

    collection_id: str = Field(
        min_length=1,
        max_length=255,
        description="Collection ID (alphanumeric, hyphens, underscores, dots only)",
    )
    schema_ids: list[str] = Field(
        min_length=1,
        max_length=10,
        description="List of schema IDs to apply (max 10)",
    )
    document_ids: list[str] | None = Field(
        default=None,
        description="List of document IDs to extract (optional, uses all collection docs if not provided)",
    )
    extraction_context: str = Field(
        default="Extract structured information from legal documents using the provided schema.",
        description="Context for the extraction",
    )
    language: str = Field(
        default="pl", description="Language for extraction (e.g., 'pl', 'en')"
    )
    auto_export: bool = Field(
        default=False,
        description="Automatically export results when all jobs complete",
    )
    scheduled_at: str | None = Field(
        default=None,
        description="ISO 8601 timestamp to schedule the extraction (optional, runs immediately if not set)",
    )

    @field_validator("collection_id")
    @classmethod
    def validate_collection_id(cls, v: str) -> str:
        return validate_id_format(v, "collection_id")

    @field_validator("schema_ids")
    @classmethod
    def validate_schema_ids(cls, v: list[str]) -> list[str]:
        if len(v) > 10:
            raise ValueError("Maximum 10 schemas allowed per bulk extraction request")
        return v

    @field_validator("document_ids")
    @classmethod
    def validate_document_ids(cls, v: list[str] | None) -> list[str] | None:
        if v is not None:
            return [validate_id_format(doc_id, "document_id") for doc_id in v]
        return v


class BulkExtractionJobInfo(BaseModel):
    """Info about a single job within a bulk extraction."""

    job_id: str
    schema_id: str
    schema_name: str | None = None
    status: str


class BulkExtractionResponse(BaseModel):
    """Response for bulk extraction submission."""

    bulk_id: str = Field(description="Unique ID for this bulk extraction operation")
    status: Literal["accepted", "scheduled", "rejected"]
    jobs: list[BulkExtractionJobInfo] = Field(
        description="Individual extraction jobs created"
    )
    total_schemas: int
    total_documents: int
    auto_export: bool = False
    scheduled_at: str | None = None
    message: str | None = None


class DocumentExtractionRequest(SimpleExtractionRequest):
    SCHEMA_REQUIRED_FIELDS: ClassVar[list[str]] = [
        "type",
        "description",
        "required",
    ]

    user_schema: dict[str, Any] | None = Field(
        None, description="Schema to use for extraction"
    )
    prompt_id: str = Field(description="ID of the prompt to use for extraction")
    llm_name: Literal[
        "gpt-5-nano",
        "gpt-5-mini",
        "gpt-5",
    ] = Field(
        "gpt-5-mini",
        description="Name of the LLM to use for extraction",
    )
    language: Literal["pl", "en"] = Field(
        "pl",
        description="Language of the extraction",
    )
    llm_kwargs: dict[str, Any] = Field(
        default_factory=dict,
        description="Keyword arguments to pass to the LLM (to disable thinking in gemini pass llm_kwargs): {'extra_body': {'thinking': {'budget_tokens': 0}}})",
    )

    @field_validator("schema_id")
    @classmethod
    def validate_schema_id(cls, schema_id: str | None):
        if schema_id is not None:
            schema_id = secure_filename(schema_id)
        return schema_id

    @field_validator("prompt_id")
    @classmethod
    def validate_prompt_id(cls, prompt_id: str):
        return secure_filename(prompt_id)

    @field_validator("user_schema")
    @classmethod
    def validate_schema(cls, user_schema: dict[str, Any] | None):
        if user_schema is not None:
            InformationExtractor.prepare_oai_compatible_schema(user_schema)
        return user_schema

    @model_validator(mode="after")
    def validate_consitency_of_schema_with_schema_id(
        self,
    ) -> "DocumentExtractionRequest":
        if self.schema_id and self.user_schema:
            raise ValueError("Only one of schema_id or schema can be provided")
        if not self.schema_id and not self.user_schema:
            raise ValueError("Either schema_id or schema must be provided")
        return self


class DocumentExtractionResponse(BaseModel):
    collection_id: str
    document_id: str
    status: DocumentProcessingStatus
    created_at: str
    updated_at: str
    started_at: str | None = None
    completed_at: str | None = None
    error_message: str | None = None
    extracted_data: dict | None = None


class ExtractionJobResultCounts(BaseModel):
    completed: int
    failed: int
    other: int


class ExtractionJobResultsPage(BaseModel):
    """One page of a job's per-document results (offset/limit over the array)."""

    job_id: str
    offset: int
    limit: int
    total: int = Field(..., description="All results stored on the job")
    filtered_total: int = Field(
        ..., description="Results matching the status filter (the pager total)"
    )
    counts: ExtractionJobResultCounts
    results: list[DocumentExtractionResponse]


class BatchExtractionResponse(BaseModel):
    model_config = ConfigDict(
        populate_by_name=True
    )  # Allows both task_id and job_id to work

    task_id: str = Field(
        ...,
        description="Job ID (also known as task_id for backward compatibility)",
        alias="job_id",
    )
    status: str
    results: list[DocumentExtractionResponse] | None = None
    attempts: int | None = Field(
        default=None,
        description=(
            "How many times a worker has claimed this job. Greater than 1 means "
            "the job was interrupted and resumed rather than run once."
        ),
    )
    completed_documents: int | None = Field(
        default=None,
        description="Documents that have finished processing, from the job row.",
    )
    total_documents: int | None = Field(
        default=None,
        description="Documents the job was submitted with, from the job row.",
    )


class ExtractionJobDetailResponse(BatchExtractionResponse):
    """Single-job read (`GET /extractions/{job_id}`).

    Extends the batch-submit response with the collection and schema the job
    ran against, so a client can label the job without extra round trips. Kept
    separate so the submit contract stays as it was.
    """

    collection_id: str | None = Field(
        default=None, description="Collection the job ran against, from the job row."
    )
    collection_name: str | None = Field(
        default=None,
        description="Collection name; null when unresolved or the lookup failed.",
    )
    schema_id: str | None = Field(
        default=None, description="Extraction schema ID, from the job row."
    )
    schema_name: str | None = Field(
        default=None,
        description="Schema name; null when unresolved or the lookup failed.",
    )


class ExtractionJobSummary(BaseModel):
    """Summary information for an extraction job."""

    model_config = ConfigDict(populate_by_name=True)

    job_id: str = Field(
        ...,
        description="Job ID (also known as task_id for backward compatibility)",
        alias="task_id",
    )
    collection_id: str | None = Field(
        default=None, description="Collection ID if available"
    )
    status: str = Field(
        description="Job status (PENDING, STARTED, SUCCESS, FAILURE, RETRY, REVOKED)"
    )
    created_at: str = Field(description="Job creation timestamp (ISO 8601)")
    updated_at: str | None = Field(
        default=None, description="Last update timestamp (ISO 8601)"
    )
    started_at: str | None = Field(
        default=None, description="Job start timestamp (ISO 8601)"
    )
    completed_at: str | None = Field(
        default=None, description="Job completion timestamp (ISO 8601)"
    )
    total_documents: int | None = Field(
        default=None, description="Total number of documents to process"
    )
    completed_documents: int | None = Field(
        default=None, description="Number of completed documents"
    )
    elapsed_time_seconds: int | None = Field(
        default=None, description="Elapsed time in seconds since job started"
    )
    estimated_time_remaining_seconds: int | None = Field(
        default=None,
        description="Estimated time remaining in seconds (for in-progress jobs)",
    )
    avg_time_per_document_seconds: float | None = Field(
        default=None, description="Average processing time per document in seconds"
    )


class ListExtractionJobsResponse(BaseModel):
    """Response model for listing extraction jobs."""

    jobs: list[ExtractionJobSummary] = Field(description="List of extraction jobs")
    total: int = Field(description="Total number of jobs matching the query")
    page: int = Field(description="Current page number")
    page_size: int = Field(description="Number of items per page")


class CancelJobResponse(BaseModel):
    """Response model for job cancellation."""

    model_config = ConfigDict(populate_by_name=True)

    job_id: str = Field(..., description="Job ID that was cancelled", alias="task_id")
    status: str = Field(
        description="Cancellation status (cancelled, already_completed, not_found)"
    )
    message: str = Field(description="Human-readable status message")
