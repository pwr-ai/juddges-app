"""
Schema Generator Chat API - Frontend-compatible endpoints.

This module provides chat-based endpoints that match the frontend's expectations,
bridging the gap between the frontend schema-chat page and the backend's
schema generation functionality.

Security: all endpoints require a valid Supabase Bearer JWT.  Session keys are
namespaced by user_id so two callers with colliding session UUIDs cannot
cross-contaminate each other's in-progress schemas.  When a request tries to
resume a session that belongs to a different user, the endpoint returns 404
(not 403) to avoid leaking session existence to unauthenticated or cross-user
probing.
"""

import os
import uuid
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request, status
from juddges_search.chains.schema_generation import generate_schema
from juddges_search.info_extraction.extractor import InformationExtractor
from juddges_search.info_extraction.oai_schema_validation import (
    OaiSchemaValidationError,
)
from juddges_search.info_extraction.schema_utils import (
    SchemaProcessingError,
    prepare_schema_from_db,
)
from juddges_search.llms import get_llm
from juddges_search.models import DocumentType
from langgraph.types import Command
from loguru import logger
from pydantic import BaseModel, ConfigDict, Field

from app.core.auth_jwt import AuthenticatedUser, get_current_user

# Import standardized error handling
from app.errors import (
    AppException,
    DatabaseError,
    ErrorCode,
    GenerationTimeoutError,
    RateLimitError,
)
from app.extraction_domain.shared import _convert_simplified_schema
from app.llm_rate_limit import enforce_llm_rate_limit

# Import from schemas module to reuse session management
from app.schemas_pkg import _generation_sessions
from app.schemas_pkg.schematize_agent import (
    JuddgesSchemaGenerator,
    build_initial_state,
    build_schema_generator,
    confidence_from_assessment,
    graph_config,
    state_to_response,
)

router = APIRouter(prefix="/schema-generator", tags=["schema-generator-chat"])

# Each test document is one synchronous LLM call, so the batch stays small.
MAX_SCHEMA_TEST_DOCUMENTS = 5
_SCHEMA_TEST_LLM_NAME = "gpt-5-mini"
_SCHEMA_TEST_CONTEXT = (
    "Test extraction of the user's schema fields from a court judgment"
)


def _normalize_test_schema(raw: dict[str, Any]) -> dict[str, Any]:
    """Coerce the accepted schema shapes into the DB-row format.

    Accepts a DB row ``{name, description, text}``, an OpenAI structured-output
    schema ``{name, schema, ...}``, a legacy ``{schema: {...}}`` wrapper, a JSON
    Schema ``{type: object, properties}`` or a bare field map (full or simplified).
    """
    if all(k in raw for k in ("name", "description", "text")):
        return raw
    if "name" in raw and "schema" in raw:
        return raw
    fields = raw["schema"] if isinstance(raw.get("schema"), dict) else raw
    fields = _convert_simplified_schema(fields)
    description = raw.get("description")
    return {
        "name": "schema_test",
        "description": description if isinstance(description, str) else "",
        "text": fields,
    }


# ============================================================================
# Request/Response Models for Frontend Compatibility
# ============================================================================


class ConversationMessage(BaseModel):
    """Message in conversation history."""

    model_config = ConfigDict(protected_namespaces=())

    role: str = Field(description="Message role: 'user' or 'assistant'")
    content: str = Field(description="Message content")
    schema_state: dict[str, Any] | None = Field(
        default=None, description="Schema state at this message"
    )


class SchemaChatRequest(BaseModel):
    """Request model matching frontend schema-chat page expectations."""

    model_config = ConfigDict(use_enum_values=True)

    message: str = Field(
        description="User's message",
        min_length=1,
    )
    collection_id: str | None = Field(
        default=None, description="Collection ID for context"
    )
    conversation_history: list[ConversationMessage] = Field(
        default_factory=list, description="Previous messages in conversation"
    )
    current_schema: dict[str, Any] | None = Field(
        default=None, description="Current schema being refined"
    )
    session_id: str | None = Field(
        default=None, description="Existing session ID for continuation"
    )
    agent_id: str | None = Field(
        default=None, description="Legacy agent ID (backward compatibility)"
    )
    document_type: str = Field(
        default="judgment", description="Document type for schema generation"
    )
    mode: str = Field(
        default="rabbit", description="Agent mode: 'rabbit' or 'thinking'"
    )


class SchemaChatResponse(BaseModel):
    """Response model matching frontend expectations."""

    model_config = ConfigDict(protected_namespaces=())

    message: str = Field(description="AI's response message")
    schema_definition: dict[str, Any] | None = Field(
        default=None, description="Generated or refined schema", alias="schema"
    )
    session_id: str = Field(description="Session ID for future requests")
    agent_id: str | None = Field(
        default=None, description="Agent ID (backward compatibility)"
    )
    confidence: float | None = Field(
        default=None, description="Confidence score (0.0-1.0)"
    )
    refinement_rounds: int = Field(
        default=0, description="Number of refinement iterations"
    )
    data_refinement_rounds: int = Field(
        default=0, description="Number of data refinement iterations"
    )
    needs_refinement: bool = Field(
        default=False, description="Whether schema needs further refinement"
    )


class SchemaTestRequest(BaseModel):
    """Request model for schema testing."""

    model_config = ConfigDict(protected_namespaces=())

    schema_definition: dict[str, Any] = Field(
        description="Schema to test", alias="schema"
    )
    collection_id: str = Field(description="Collection ID to test against")
    document_ids: list[str] = Field(description="Document IDs to test with")


class SchemaTestResult(BaseModel):
    """Test result for a single document."""

    document_id: str
    success: bool
    extracted_data: dict[str, Any] | None = None
    error: str | None = None
    execution_time: float


class SchemaTestResponse(BaseModel):
    """Response model for schema testing."""

    results: list[SchemaTestResult]
    statistics: dict[str, Any]


class SimpleSchemaGenerationRequest(BaseModel):
    """Request model for simple single-shot schema generation."""

    model_config = ConfigDict(protected_namespaces=())

    message: str = Field(
        description="Natural language description or structured specification of extraction needs",
        min_length=1,
    )
    schema_name: str = Field(
        default="InformationExtraction",
        description="Name for the generated schema",
        min_length=1,
        max_length=100,
    )
    schema_description: str | None = Field(
        default=None,
        description="Optional description for the schema",
        max_length=500,
    )
    existing_fields: list[dict[str, Any]] | None = Field(
        default=None,
        description="Existing fields to preserve/extend",
    )
    extraction_instructions: str | None = Field(
        default=None,
        description="User-provided extraction context and instructions",
        max_length=5000,
    )
    session_id: str | None = Field(
        default=None,
        description="Session ID (for frontend compatibility)",
    )
    collection_id: str | None = Field(
        default=None,
        description="Collection ID for context (optional)",
    )


class SimpleSchemaGenerationResponse(BaseModel):
    """Response model for simple schema generation."""

    model_config = ConfigDict(protected_namespaces=())

    message: str = Field(description="Human-readable response message")
    schema_definition: dict[str, Any] = Field(
        description="Generated JSON Schema", alias="schema"
    )
    session_id: str | None = Field(
        default=None, description="Session ID (for frontend compatibility)"
    )
    field_count: int = Field(description="Number of fields in generated schema")
    success: bool = Field(description="Whether generation succeeded")
    generated_prompt: str = Field(
        description="Full prompt used for generation (for storage)"
    )
    new_fields: list[str] = Field(
        default_factory=list,
        description="List of field names that were AI-generated (new)",
    )
    existing_field_count: int = Field(
        default=0, description="Number of preserved existing fields"
    )
    new_field_count: int = Field(
        default=0, description="Number of newly generated fields"
    )


# ============================================================================
# Helper Functions
# ============================================================================


def _namespaced_key(user_id: str, session_id: str) -> str:
    """
    Build a user-scoped session cache key.

    Namespacing prevents two users with the same client-generated session UUID
    from sharing an agent instance or checkpointer thread.
    """
    return f"{user_id}:{session_id}"


def get_or_create_agent(
    session_id: str,
    user_id: str,
    document_type: DocumentType,
    request: Request,
) -> JuddgesSchemaGenerator:
    """
    Get existing agent or create new one for the session.

    The in-memory cache key is namespaced by user_id so two users with the same
    session_id never share an agent.  The LangGraph thread_id passed to the
    checkpointer uses the same namespaced key, so persistent state is also
    fully isolated.

    Args:
        session_id: Client-supplied session identifier (may collide across users)
        user_id: Authenticated user's ID (from JWT)
        document_type: Type of document for schema generation
        request: FastAPI request object (for app.state.checkpointer)

    Returns:
        JuddgesSchemaGenerator instance scoped to this user's session
    """
    cache_key = _namespaced_key(user_id, session_id)

    if cache_key in _generation_sessions:
        logger.info(
            f"Reusing existing generation agent for session: {session_id} "
            f"(user: {user_id})"
        )
        return _generation_sessions[cache_key][0]

    logger.info(
        f"Creating new generation agent for session: {session_id} (user: {user_id})"
    )
    agent = build_schema_generator(request.app.state.checkpointer)

    _generation_sessions[cache_key] = (agent, datetime.now(UTC))
    return agent


def format_response_message(agent_state: dict[str, Any]) -> str:
    """
    Format the agent state into a user-friendly message.

    Args:
        agent_state: The agent state response

    Returns:
        Formatted message for the user
    """
    # Check for assessment results
    if agent_state.get("merged_data_assessment"):
        assessment = agent_state["merged_data_assessment"]
        message_parts = []

        if assessment.get("summary"):
            message_parts.append(assessment["summary"])

        if assessment.get("confidence"):
            message_parts.append(f"Confidence: {assessment['confidence']}")

        if assessment.get("main_issues"):
            message_parts.append(
                "\nMain issues:\n"
                + "\n".join(f"- {s}" for s in assessment["main_issues"])
            )

        if assessment.get("priority_areas"):
            message_parts.append(
                "\nPriority areas:\n"
                + "\n".join(f"- {s}" for s in assessment["priority_areas"])
            )

        if message_parts:
            return "\n".join(message_parts)

    # Check if we have a problem definition (initial response)
    if agent_state.get("problem_definition"):
        return agent_state["problem_definition"]

    # Check for user feedback prompt
    if agent_state.get("problem_help"):
        return agent_state["problem_help"]

    # Default message with schema info
    if agent_state.get("current_schema"):
        schema_fields = len(agent_state["current_schema"].get("properties", {}))
        return f"Generated schema with {schema_fields} fields. Review the schema and provide feedback for refinement."

    return "Schema generated successfully. Please review and provide feedback."


# ============================================================================
# API Endpoints
# ============================================================================


@router.post("/chat", response_model=SchemaChatResponse)
async def schema_chat(
    params: SchemaChatRequest,
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, Any]:
    """
    Process conversational messages for schema generation.

    This endpoint provides a chat-based interface for creating and refining
    extraction schemas. It maintains conversation state across requests using
    session IDs scoped to the authenticated user.

    Args:
        params: Chat request with message and context
        request: FastAPI request object
        user: Authenticated user (from Bearer JWT)

    Returns:
        Chat response with AI message and schema state

    Example:
        ```
        POST /api/schema-generator/chat
        {
            "message": "I need to extract drug information from court documents",
            "collection_id": "drug-cases",
            "document_type": "judgment",
            "mode": "rabbit"
        }
        ```
    """
    try:
        # Determine session ID (use existing or create new)
        session_id = params.session_id or params.agent_id or str(uuid.uuid4())

        # The cache key and LangGraph thread_id are both namespaced by user_id
        # to prevent cross-user session access even when session UUIDs collide.
        thread_id = _namespaced_key(user.id, session_id)

        logger.info(
            f"Processing schema chat request for session: {session_id}, "
            f"user: {user.id}, mode: {params.mode}, "
            f"message length: {len(params.message)}"
        )

        # Get or create agent (scoped to this user)
        agent = get_or_create_agent(
            session_id=session_id,
            user_id=user.id,
            document_type=DocumentType(params.document_type),
            request=request,
        )

        # Determine if this is initial message or refinement
        is_initial = params.session_id is None and params.agent_id is None

        if is_initial:
            # Initial message - create new agent state
            logger.info(
                f"Creating new schema generation session: {session_id} "
                f"(user: {user.id})"
            )

            initial_state = build_initial_state(params.message, params.current_schema)

            try:
                response = state_to_response(
                    await agent.graph.ainvoke(
                        input=initial_state,
                        config=graph_config(thread_id),
                    )
                )
            except Exception as e:
                logger.exception(
                    f"Agent graph invocation failed for session {session_id} "
                    f"(user: {user.id}): {e}"
                )
                # Clean up failed session from in-memory agent store.
                _generation_sessions.pop(thread_id, None)

                # Provide user-friendly error based on exception type
                error_str = str(e).lower()
                if "rate limit" in error_str:
                    raise RateLimitError(
                        "AI service rate limit reached. Please try again in a few moments."
                    ).to_http_exception()
                if "timeout" in error_str:
                    raise GenerationTimeoutError(
                        "Schema generation timed out. Please try with a shorter prompt or try again later."
                    ).to_http_exception()
                if "checkpointer" in error_str or "database" in error_str:
                    raise DatabaseError(
                        "Session storage service temporarily unavailable. Please try again later."
                    ).to_http_exception()
                raise AppException(
                    message=f"Failed to generate schema: {e!s}",
                    code=ErrorCode.INTERNAL_ERROR,
                    status_code=500,
                ).to_http_exception()
        else:
            # Continuation - use existing session with user feedback
            logger.info(f"Refining existing session: {session_id} (user: {user.id})")

            try:
                response = state_to_response(
                    await agent.graph.ainvoke(
                        Command(resume=params.message),
                        config=graph_config(thread_id),
                    )
                )
            except Exception as e:
                logger.exception(
                    f"Agent graph refinement failed for session {session_id} "
                    f"(user: {user.id}): {e}"
                )

                # Provide user-friendly error based on exception type
                error_str = str(e).lower()
                if "rate limit" in error_str:
                    raise RateLimitError(
                        "AI service rate limit reached. Please try again in a few moments."
                    ).to_http_exception()
                if "timeout" in error_str:
                    raise GenerationTimeoutError(
                        "Schema refinement timed out. Please try with a shorter message or try again later."
                    ).to_http_exception()
                if "checkpointer" in error_str or "database" in error_str:
                    raise DatabaseError(
                        "Session storage service temporarily unavailable. Please try again later."
                    ).to_http_exception()
                raise AppException(
                    message=f"Failed to refine schema: {e!s}",
                    code=ErrorCode.INTERNAL_ERROR,
                    status_code=500,
                ).to_http_exception()

        # Extract response data
        confidence = confidence_from_assessment(response.get("merged_data_assessment"))

        refinement_rounds = response.get("refinement_rounds", 0)
        data_refinement_rounds = response.get("data_refinement_rounds", 0)
        current_schema = response.get("current_schema")

        # Check if schema needs refinement
        needs_refinement = bool(
            (response.get("merged_data_assessment") or {}).get("needs_refinement")
        )

        # Format response message
        message = format_response_message(response)

        logger.info(
            f"Schema chat response generated - session: {session_id}, "
            f"user: {user.id}, confidence: {confidence}, "
            f"refinement_rounds: {refinement_rounds}"
        )

        return {
            "message": message,
            "schema": current_schema,
            "session_id": session_id,
            "agent_id": session_id,  # Backward compatibility
            "confidence": confidence,
            "refinement_rounds": refinement_rounds,
            "data_refinement_rounds": data_refinement_rounds,
            "needs_refinement": needs_refinement,
        }

    except HTTPException:
        # Re-raise HTTP exceptions (properly formatted errors from above)
        raise
    except AppException as e:
        # Re-raise our standardized exceptions
        raise e.to_http_exception()
    except Exception as e:
        logger.exception(f"Unexpected error in schema chat request: {e}")
        raise AppException(
            message="An unexpected error occurred. Please try again or contact support if the problem persists.",
            code=ErrorCode.INTERNAL_ERROR,
        ).to_http_exception()


@router.post("/test", response_model=SchemaTestResponse)
async def test_schema(
    params: SchemaTestRequest,
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, Any]:
    """
    Test a schema against sample documents.

    This endpoint runs the schema on specified documents and returns
    extraction results and statistics.

    Args:
        params: Test request with schema and document IDs
        request: FastAPI request object
        user: Authenticated user (from Bearer JWT)

    Returns:
        Test results with success/failure statistics

    Example:
        ```
        POST /api/schema-generator/test
        {
            "schema": {...},
            "collection_id": "drug-cases",
            "document_ids": ["doc1", "doc2", "doc3"]
        }
        ```
    """
    try:
        # Cheap validation first: no DB, LLM or budget use for bad requests.
        if not params.document_ids or (
            len(params.document_ids) > MAX_SCHEMA_TEST_DOCUMENTS
        ):
            raise AppException(
                message=(
                    f"Provide between 1 and {MAX_SCHEMA_TEST_DOCUMENTS} "
                    "document_ids to test a schema."
                ),
                code=ErrorCode.VALIDATION_ERROR,
                status_code=400,
            )

        normalized_schema = _normalize_test_schema(params.schema_definition)
        prepared_by_lang: dict[str, dict[str, Any]] = {}
        try:
            prepared_by_lang["pl"] = prepare_schema_from_db(
                normalized_schema, language="pl", strict=True
            )
        except (
            SchemaProcessingError,
            OaiSchemaValidationError,
            ValueError,
            TypeError,
            KeyError,
        ) as e:
            raise AppException(
                message=f"Invalid schema: {e!s}",
                code=ErrorCode.VALIDATION_ERROR,
                status_code=400,
            )

        # Charged per request (not per document) against the shared LLM budget.
        enforce_llm_rate_limit(request)

        logger.info(
            f"Testing schema against {len(params.document_ids)} documents "
            f"in collection: {params.collection_id} (user: {user.id})"
        )

        results = []
        successful = 0
        failed = 0
        total_time = 0.0

        # Import document fetcher
        from app.utils.judgment_fetcher import get_documents_by_id

        llm = get_llm(name=_SCHEMA_TEST_LLM_NAME, base_url=os.getenv("LLM_BASE_URL"))
        extractors: dict[str, InformationExtractor] = {}

        for doc_id in params.document_ids:
            start_time = datetime.now(UTC)

            try:
                # Retrieve document from Supabase by ID
                try:
                    documents = await get_documents_by_id([doc_id])
                    document = documents[0] if documents else None
                except Exception as e:
                    logger.error(f"Database query failed for document {doc_id}: {e}")
                    raise ValueError(f"Failed to retrieve document {doc_id}: {e!s}")

                if not document:
                    raise ValueError(f"Document {doc_id} not found in collection")

                # Safely extract document text
                doc_text = getattr(document, "full_text", None) or getattr(
                    document, "content", ""
                )

                if not doc_text or not isinstance(doc_text, str):
                    raise ValueError(
                        f"Document {doc_id} has no text content or invalid text format"
                    )

                language = getattr(document, "language", None)
                if language not in ("pl", "en"):
                    language = "pl"

                try:
                    if language not in extractors:
                        if language not in prepared_by_lang:
                            prepared_by_lang[language] = prepare_schema_from_db(
                                normalized_schema, language=language, strict=True
                            )
                        extractors[language] = InformationExtractor(
                            model=llm,
                            prompt_name="info_extraction",
                            schema=prepared_by_lang[language],
                        )
                    extractor = extractors[language]
                except Exception as e:
                    logger.error(f"Failed to initialize InformationExtractor: {e}")
                    raise ValueError(f"Failed to initialize extraction engine: {e!s}")

                try:
                    extracted_data = (
                        await extractor.extract_information_with_structured_output(
                            {
                                "extraction_context": _SCHEMA_TEST_CONTEXT,
                                "additional_instructions": (
                                    InformationExtractor.get_additional_instructions(
                                        language=language
                                    )
                                ),
                                "language": language,
                                "full_text": doc_text,
                            }
                        )
                    )
                except Exception as e:
                    logger.error(f"Extraction failed for document {doc_id}: {e}")
                    raise ValueError(f"Extraction failed: {e!s}")

                execution_time = (datetime.now(UTC) - start_time).total_seconds() * 1000
                total_time += execution_time

                results.append(
                    SchemaTestResult(
                        document_id=doc_id,
                        success=True,
                        extracted_data=extracted_data,
                        error=None,
                        execution_time=execution_time,
                    ).model_dump()
                )
                successful += 1

            except ValueError as e:
                # User-friendly errors (document not found, missing content, etc.)
                execution_time = (datetime.now(UTC) - start_time).total_seconds() * 1000
                total_time += execution_time

                logger.warning(f"Document processing error for {doc_id}: {e}")

                results.append(
                    SchemaTestResult(
                        document_id=doc_id,
                        success=False,
                        extracted_data=None,
                        error=str(e),
                        execution_time=execution_time,
                    ).model_dump()
                )
                failed += 1

            except Exception as e:
                # Unexpected errors
                execution_time = (datetime.now(UTC) - start_time).total_seconds() * 1000
                total_time += execution_time

                logger.exception(
                    f"Unexpected error extracting from document {doc_id}: {e}"
                )

                results.append(
                    SchemaTestResult(
                        document_id=doc_id,
                        success=False,
                        extracted_data=None,
                        error=f"Unexpected error: {e!s}",
                        execution_time=execution_time,
                    ).model_dump()
                )
                failed += 1

        # Calculate statistics
        total = len(params.document_ids)
        success_rate = (successful / total * 100) if total > 0 else 0
        avg_time = (total_time / total) if total > 0 else 0

        statistics = {
            "total": total,
            "successful": successful,
            "failed": failed,
            "success_rate": round(success_rate, 2),
            "average_time": round(avg_time, 2),
        }

        logger.info(
            f"Schema test completed - success_rate: {success_rate}%, "
            f"avg_time: {avg_time}ms"
        )

        return {
            "results": results,
            "statistics": statistics,
        }

    except HTTPException:
        # Re-raise HTTP exceptions from inner handlers
        raise
    except AppException as e:
        # Re-raise our standardized exceptions
        raise e.to_http_exception()
    except Exception as e:
        logger.exception(f"Failed to test schema: {e}")
        raise AppException(
            message=f"Failed to test schema: {e!s}", code=ErrorCode.INTERNAL_ERROR
        ).to_http_exception()


@router.post("/simple", response_model=SimpleSchemaGenerationResponse)
async def generate_schema_simple(
    params: SimpleSchemaGenerationRequest,
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, Any]:
    """
    Generate a JSON Schema from a natural language description.

    This endpoint provides a simple, single-shot approach to schema generation
    without the complexity of multi-turn conversations or agent systems.

    Args:
        params: Schema generation request with user's description
        request: FastAPI request object
        user: Authenticated user (from Bearer JWT)

    Returns:
        Generated schema with metadata

    Example:
        ```
        POST /api/schema-generator/simple
        {
            "message": "Extract party names, contract dates, and monetary amounts",
            "schema_name": "ContractExtraction",
            "extraction_instructions": "These are Polish legal contracts from 2020-2024"
        }
        ```
    """
    try:
        logger.info(
            f"Simple schema generation request - name: {params.schema_name}, "
            f"message length: {len(params.message)}, "
            f"existing_fields: {len(params.existing_fields or [])}, "
            f"instructions length: {len(params.extraction_instructions or '')}, "
            f"user: {user.id}"
        )

        # Generate schema using the simple chain
        result = await generate_schema(
            user_request=params.message,
            schema_name=params.schema_name,
            schema_description=params.schema_description,
            existing_fields=params.existing_fields,
            extraction_instructions=params.extraction_instructions,
        )

        generated_schema = result["schema"]
        generated_prompt = result["generated_prompt"]
        new_fields = result.get("new_fields", [])
        existing_field_count = result.get("existing_field_count", 0)
        new_field_count = result.get("new_field_count", 0)

        # Count total fields
        field_count = len(generated_schema.get("properties", {}))

        # Generate response message with info about new vs existing fields
        response_message = _generate_simple_response_message(
            generated_schema, field_count, new_fields, existing_field_count
        )

        logger.info(
            f"Schema generated successfully - "
            f"total: {field_count}, existing: {existing_field_count}, new: {new_field_count}"
        )

        return {
            "message": response_message,
            "schema": generated_schema,
            "session_id": params.session_id,
            "field_count": field_count,
            "success": True,
            "generated_prompt": generated_prompt,
            "new_fields": new_fields,
            "existing_field_count": existing_field_count,
            "new_field_count": new_field_count,
        }

    except ValueError as e:
        logger.warning(f"Schema generation validation error: {e}")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Schema generation failed: {e!s}",
        )
    except Exception as e:
        logger.exception(f"Schema generation error: {e}")
        raise AppException(
            message=f"Failed to generate schema: {e!s}",
            code=ErrorCode.INTERNAL_ERROR,
        ).to_http_exception()


def _generate_simple_response_message(
    schema: dict[str, Any],
    field_count: int,
    new_fields: list[str] | None = None,
    existing_field_count: int = 0,
) -> str:
    """Generate a human-readable response message describing the schema."""
    properties = schema.get("properties", {})

    # Different messages based on whether we're extending existing schema
    if existing_field_count > 0 and new_fields:
        # Extending existing schema
        new_fields_preview = ", ".join(new_fields[:5])
        if len(new_fields) > 5:
            new_fields_preview += f", and {len(new_fields) - 5} more"

        return (
            f"I've added {len(new_fields)} new field(s) to your schema: {new_fields_preview}. "
            f"Your {existing_field_count} existing field(s) have been preserved. "
            f"The new fields are marked for review - check them in the visual editor."
        )
    # New schema generation
    field_names = list(properties.keys())[:5]
    fields_preview = ", ".join(field_names)

    if field_count > 5:
        fields_preview += f", and {field_count - 5} more"

    return (
        f"I've generated an extraction schema with {field_count} field(s): "
        f"{fields_preview}. "
        f"Each field is configured for OpenAI structured output compatibility. "
        f"Review the schema and let me know if you'd like any modifications."
    )
