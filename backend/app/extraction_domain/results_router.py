"""Extraction result export, base-schema extraction, filtering, and facets routes."""

from __future__ import annotations

import json
from datetime import UTC, datetime
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Path, Query
from juddges_search.info_extraction import BaseSchemaExtractor
from loguru import logger
from pydantic import ValidationError

from app.core.auth_jwt import AuthenticatedUser, get_current_user
from app.extraction_domain.aggregate_fields import (
    AGGREGABLE_FIELDS,
    FieldNotAggregableError,
    validate_fields,
)
from app.extraction_domain.base_schema_promote import promote_to_typed_columns
from app.extraction_domain.job_results_store import RESULTS_TABLE, iter_job_results
from app.extraction_domain.nl_filter_generator import generate_base_schema_filter
from app.extraction_domain.shared import supabase
from app.models import (
    AggregateRequest,
    AggregateResponse,
    BaseSchemaDefinitionResponse,
    BaseSchemaExtractionRequest,
    BaseSchemaExtractionResponse,
    BaseSchemaExtractionResult,
    ExtractedDataFilterRequest,
    FacetCount,
    FacetCountsResponse,
    FilterFieldConfig,
    FilterOptionsResponse,
    HistogramBucket,
    NLFilterRequest,
    NLFilterResponse,
    NumericHistogramResponse,
)
from app.services.search_analytics import record_search_query

router = APIRouter()

# get_extracted_facet_counts caps its result at 200 values; keep the
# per-jurisdiction path consistent with it.
FACET_VALUE_LIMIT = 200


@router.get(
    "/{job_id}/export",
    summary="Export extraction results",
    description="Export extraction results as CSV or Excel file. Returns file as download.",
)
async def export_extraction_results(
    job_id: str = Path(..., description="Extraction job ID"),
    format: str = Query("xlsx", description="Export format: 'xlsx' or 'csv'"),
    user: AuthenticatedUser = Depends(get_current_user),
):
    """
    Export extraction results to CSV or Excel format.

    **Path Parameters:**
    - **job_id**: The ID of the extraction job to export

    **Query Parameters:**
    - **format**: Export format ('xlsx' or 'csv', default: 'xlsx')

    **Authorization:**
    - Requires Authorization: Bearer <JWT>
    - Only the job owner can export results

    **Returns:**
    - File download with extraction results
    - Each row represents a document
    - Columns are flattened schema fields
    """
    user_id = user.id
    from io import BytesIO

    import pandas as pd
    from fastapi.responses import StreamingResponse

    # Validate format
    format = format.lower()
    if format not in ("xlsx", "csv"):
        raise HTTPException(
            status_code=400,
            detail={
                "error": "Invalid Format",
                "message": "Export format must be 'xlsx' or 'csv'",
                "code": "INVALID_FORMAT",
            },
        )

    if not supabase:
        raise HTTPException(
            status_code=503,
            detail={
                "error": "Service Unavailable",
                "message": "Database service is unavailable",
                "code": "DATABASE_UNAVAILABLE",
            },
        )

    try:
        # Fetch job data from Supabase
        job_response = (
            supabase.table("extraction_jobs")
            .select("job_id, user_id, collection_id, schema_id, status")
            .eq("job_id", job_id)
            .single()
            .execute()
        )

        if not job_response.data:
            raise HTTPException(
                status_code=404,
                detail={
                    "error": "Job Not Found",
                    "message": f"Extraction job '{job_id}' was not found",
                    "code": "JOB_NOT_FOUND",
                },
            )

        job_data = job_response.data

        # Verify ownership
        if job_data.get("user_id") != user_id:
            raise HTTPException(
                status_code=403,
                detail={
                    "error": "Access Denied",
                    "message": "You do not have permission to export this job",
                    "code": "ACCESS_DENIED",
                },
            )

        # Page completed results straight from extraction_job_results; the
        # job row's `results` JSONB is never selected (corpus jobs: ~15 MB).
        results = list(iter_job_results(supabase, job_id, bucket="completed"))

        if not results:
            has_any = (
                supabase.table(RESULTS_TABLE)
                .select("position")
                .eq("job_id", job_id)
                .limit(1)
                .execute()
                .data
            )
            if not has_any:
                raise HTTPException(
                    status_code=400,
                    detail={
                        "error": "No Results",
                        "message": "This job has no results to export",
                        "code": "NO_RESULTS",
                    },
                )

        # Fetch collection and schema names for filename
        collection_name = "extraction"
        schema_name = ""

        if job_data.get("collection_id"):
            try:
                col_response = (
                    supabase.table("collections")
                    .select("name")
                    .eq("id", job_data["collection_id"])
                    .single()
                    .execute()
                )
                if col_response.data:
                    collection_name = col_response.data.get("name", "extraction")
            except Exception as e:
                logger.warning(f"Failed during extraction result processing: {e}")

        if job_data.get("schema_id"):
            try:
                schema_response = (
                    supabase.table("extraction_schemas")
                    .select("name")
                    .eq("id", job_data["schema_id"])
                    .single()
                    .execute()
                )
                if schema_response.data:
                    schema_name = schema_response.data.get("name", "")
            except Exception as e:
                logger.warning(f"Failed during extraction result post-processing: {e}")

        # Filter completed results and flatten data
        rows = []
        for result in results:
            status = str(result.get("status", "")).lower()
            # Include completed, success, and partially_completed documents
            if status not in ("completed", "success", "partially_completed"):
                continue

            extracted_data = result.get("extracted_data", {})
            if not extracted_data:
                continue

            # Start with metadata
            row = {
                "document_id": result.get("document_id", ""),
                "status": result.get("status", ""),
                "completed_at": result.get("completed_at", ""),
            }

            # Flatten nested extracted_data
            def flatten_dict(d: dict, parent_key: str = "") -> dict:
                items = {}
                for k, v in d.items():
                    new_key = f"{parent_key}.{k}" if parent_key else k
                    if isinstance(v, dict):
                        items.update(flatten_dict(v, new_key))
                    elif isinstance(v, list):
                        # Convert lists to JSON string or comma-separated for simple values
                        if v and isinstance(v[0], dict):
                            items[new_key] = json.dumps(v, ensure_ascii=False)
                        else:
                            items[new_key] = ", ".join(str(x) for x in v)
                    else:
                        items[new_key] = v
                return items

            flattened = flatten_dict(extracted_data)
            row.update(flattened)
            rows.append(row)

        if not rows:
            raise HTTPException(
                status_code=400,
                detail={
                    "error": "No Completed Results",
                    "message": "No completed results with data available to export",
                    "code": "NO_COMPLETED_RESULTS",
                },
            )

        # Create DataFrame
        df = pd.DataFrame(rows)

        # Reorder columns: document_id, status, completed_at first, then alphabetically
        priority_cols = ["document_id", "status", "completed_at"]
        other_cols = sorted([c for c in df.columns if c not in priority_cols])
        ordered_cols = [c for c in priority_cols if c in df.columns] + other_cols
        df = df[ordered_cols]

        # Generate filename
        safe_collection = "".join(
            c if c.isalnum() or c in ("-", "_") else "-" for c in collection_name
        )
        safe_schema = (
            "".join(c if c.isalnum() or c in ("-", "_") else "-" for c in schema_name)
            if schema_name
            else ""
        )
        date_str = datetime.now(UTC).strftime("%Y-%m-%d")

        filename_parts = [p for p in [safe_collection, safe_schema, date_str] if p]
        filename = "_".join(filename_parts)

        # Create file in memory
        output = BytesIO()

        if format == "xlsx":
            # Excel export
            with pd.ExcelWriter(output, engine="openpyxl") as writer:
                sheet_name = (schema_name or "Results")[:31]  # Excel 31 char limit
                df.to_excel(writer, sheet_name=sheet_name, index=False)

            output.seek(0)
            media_type = (
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            )
            filename_ext = f"{filename}.xlsx"
        else:
            # CSV export with UTF-8 BOM for Excel compatibility
            csv_content = df.to_csv(index=False)
            output.write(b"\xef\xbb\xbf")  # UTF-8 BOM
            output.write(csv_content.encode("utf-8"))

            output.seek(0)
            media_type = "text/csv; charset=utf-8"
            filename_ext = f"{filename}.csv"

        logger.info(
            f"Exporting job {job_id} as {format}: {len(rows)} rows, filename={filename_ext}"
        )

        return StreamingResponse(
            output,
            media_type=media_type,
            headers={
                "Content-Disposition": f'attachment; filename="{filename_ext}"',
                "X-Rows-Count": str(len(rows)),
            },
        )

    except HTTPException:
        raise
    except Exception as e:
        logger.opt(exception=e).error("Error exporting job {}.", job_id)
        raise HTTPException(
            status_code=500,
            detail={
                "error": "Export Failed",
                "message": "Failed to export results.",
                "code": "EXPORT_FAILED",
            },
        )


# =============================================================================
# BASE SCHEMA EXTRACTION ENDPOINTS
# =============================================================================


@router.post(
    "/base-schema",
    response_model=BaseSchemaExtractionResponse,
    summary="Extract using universal base schema",
    description="Extract structured data from legal documents using the universal base schema with jurisdiction detection.",
)
async def extract_with_base_schema(
    request: BaseSchemaExtractionRequest,
    _user: AuthenticatedUser = Depends(get_current_user),
) -> BaseSchemaExtractionResponse:
    """
    Extract structured data from legal documents using the universal base schema.

    **Authorization:** Requires ``Authorization: Bearer <JWT>``.  This endpoint
    writes back to shared ``judgments`` rows (``base_raw_extraction``,
    ``base_extraction_status``, typed columns), so caller identity must be
    established before mutations occur.

    This endpoint:
    1. Automatically detects document jurisdiction (EN_UK, PL, etc.)
    2. Applies jurisdiction-specific field mappings
    3. Extracts all 50+ fields defined in the base schema
    4. Stores extracted data in the extracted_data JSONB column

    The extracted data can then be used for faceted filtering and search.
    """
    from juddges_search.llms import resolve_model_name
    from langchain_openai import ChatOpenAI

    results: list[BaseSchemaExtractionResult] = []
    successful = 0
    failed = 0

    # Initialize extractor with specified model
    model = ChatOpenAI(model=resolve_model_name(request.llm_name), temperature=0)
    extractor = BaseSchemaExtractor(model=model)

    if not supabase:
        raise HTTPException(
            status_code=503,
            detail={
                "error": "Database Unavailable",
                "message": "Database connection not available.",
                "code": "DATABASE_UNAVAILABLE",
            },
        )

    for doc_id in request.document_ids:
        try:
            # Fetch document from Supabase
            doc_response = (
                supabase.table("judgments")
                .select("id, full_text, jurisdiction, court_name")
                .eq("id", doc_id)
                .maybe_single()
                .execute()
            )
            doc = doc_response.data if doc_response else None
            if not doc:
                results.append(
                    BaseSchemaExtractionResult(
                        document_id=doc_id,
                        jurisdiction="unknown",
                        status="failed",
                        error_message=f"Document not found: {doc_id}",
                    )
                )
                failed += 1
                continue

            # Extract full text
            full_text = doc.get("full_text", "")
            if not full_text:
                results.append(
                    BaseSchemaExtractionResult(
                        document_id=doc_id,
                        jurisdiction="unknown",
                        status="failed",
                        error_message="Document has no text content",
                    )
                )
                failed += 1
                continue

            # Perform extraction
            jurisdiction_override = request.jurisdiction_override  # type: ignore
            jurisdiction = doc.get("jurisdiction")
            language_hint = (
                "pl" if jurisdiction == "PL" else "en" if jurisdiction == "UK" else None
            )
            extracted_data, jurisdiction = await extractor.extract(
                document_text=full_text,
                language=language_hint,
                court_name=doc.get("court_name"),
                jurisdiction_override=jurisdiction_override,
                additional_instructions=request.additional_instructions,
            )

            # Validate extraction
            _is_valid, validation_errors = extractor.validate_extraction(extracted_data)

            # Store in Supabase
            if supabase:
                try:
                    update_payload = {
                        "base_raw_extraction": extracted_data,
                        "base_extraction_status": "completed",
                        "base_extraction_model": request.llm_name,
                        "base_extraction_error": None,
                        "base_extracted_at": datetime.now(UTC).isoformat(),
                        **promote_to_typed_columns(extracted_data),
                    }
                    supabase.table("judgments").update(update_payload).eq(
                        "id", doc_id
                    ).execute()
                except Exception as e:
                    logger.warning(f"Failed to store extracted data for {doc_id}: {e}")

            results.append(
                BaseSchemaExtractionResult(
                    document_id=doc_id,
                    jurisdiction=jurisdiction,
                    status="completed",
                    extracted_data=extracted_data,
                    validation_errors=validation_errors if validation_errors else None,
                )
            )
            successful += 1

        except Exception as e:
            logger.opt(exception=e).error("Failed to extract from document {}.", doc_id)
            results.append(
                BaseSchemaExtractionResult(
                    document_id=doc_id,
                    jurisdiction="unknown",
                    status="failed",
                    error_message=str(e),
                )
            )
            failed += 1

    return BaseSchemaExtractionResponse(
        results=results,
        total_documents=len(request.document_ids),
        successful_extractions=successful,
        failed_extractions=failed,
    )


@router.post(
    "/base-schema/filter",
    summary="Filter documents by extracted data",
    description="Filter documents using extracted_data fields with faceted filtering and text search.",
)
async def filter_by_extracted_data(
    request: ExtractedDataFilterRequest,
    # Auth decision (issue #250, Part 3): this endpoint reads corpus-wide
    # extracted data — no per-user rows are exposed.  The BFF already gates
    # access via verify_api_key, and the frontend enforces login before
    # reaching these endpoints.  Adding get_current_user here would be low-cost
    # consistency, but is intentionally deferred until a user-scoped filter is
    # required.  `collection_ids` is rejected below instead: that key is
    # RLS-gated on `list_extracted_filter_matches` (SECURITY INVOKER), and this
    # endpoint calls it with the service-role client, so honouring the key here
    # would let any caller probe membership of any collection. Re-evaluate both
    # the auth deferral and this rejection if per-user judgment collections are
    # introduced.
):
    """
    Filter documents by extracted_data fields.

    Supports:
    - Faceted filtering on enum fields (e.g., appellant, appeal_outcome)
    - Full-text search on text fields (e.g., case_name, offender_representative_name)
    - Array containment queries (e.g., keywords, convict_offences)
    - Range queries on numeric fields (e.g., num_victims, case_number)
    """
    if "collection_ids" in request.filters:
        raise HTTPException(
            status_code=400,
            detail={
                "error": "Filter Not Allowed",
                "message": (
                    "The 'collection_ids' filter is not allowed on this endpoint. "
                    "Use POST /collections/from-filter, which authenticates the "
                    "caller and verifies collection ownership."
                ),
                "code": "COLLECTION_IDS_NOT_ALLOWED",
            },
        )

    if not supabase:
        raise HTTPException(
            status_code=503,
            detail={
                "error": "Database Unavailable",
                "message": "Database connection not available.",
                "code": "DATABASE_UNAVAILABLE",
            },
        )

    try:
        # Call the stored function for filtering
        response = supabase.rpc(
            "filter_documents_by_extracted_data",
            {
                "p_filters": request.filters,
                "p_text_query": request.text_query,
                "p_limit": request.limit,
                "p_offset": request.offset,
            },
        ).execute()

        if response.data:
            documents = response.data
            total_count = documents[0].get("total_count", 0) if documents else 0
            return {
                "documents": documents,
                "total_count": total_count,
                "limit": request.limit,
                "offset": request.offset,
                "has_more": len(documents) == request.limit,
            }
        return {
            "documents": [],
            "total_count": 0,
            "limit": request.limit,
            "offset": request.offset,
            "has_more": False,
        }

    except Exception as e:
        logger.exception(f"Failed to filter documents: {e}")
        raise HTTPException(
            status_code=500,
            detail={
                "error": "Filter Failed",
                "message": "Failed to filter documents.",
                "code": "FILTER_FAILED",
            },
        )


@router.post(
    "/base-schema/aggregate",
    response_model=AggregateResponse,
    summary="Aggregate extracted data over a cohort",
    description=(
        "Per-field distributions (categorical / numeric / year) over the judgments "
        "matching the filters, optionally over a seeded random sample. Login required."
    ),
)
async def aggregate_extracted_data(
    request: AggregateRequest,
    user: AuthenticatedUser = Depends(
        get_current_user
    ),  # gate only; the cohort is corpus-wide
):
    # Same rationale as filter_by_extracted_data: the RPC is SECURITY INVOKER and
    # we call it with the service-role client, so `collection_ids` would let any
    # signed-in caller probe any collection's membership. #685 owns lifting this.
    if "collection_ids" in request.filters:
        raise HTTPException(
            status_code=400,
            detail={
                "error": "Filter Not Allowed",
                "message": (
                    "The 'collection_ids' filter is not allowed on this endpoint. "
                    "Use POST /collections/from-filter, which authenticates the "
                    "caller and verifies collection ownership."
                ),
                "code": "COLLECTION_IDS_NOT_ALLOWED",
            },
        )
    try:
        fields = validate_fields(request.fields)
    except FieldNotAggregableError as exc:
        raise HTTPException(
            status_code=422,
            detail={
                "error": "Invalid Fields",
                "message": str(exc),
                "code": "FIELD_NOT_AGGREGABLE",
                "invalid_fields": exc.invalid,
                "aggregable_fields": sorted(AGGREGABLE_FIELDS),
            },
        ) from exc
    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail={
                "error": "Invalid Fields",
                "message": str(exc),
                "code": "FIELD_NOT_AGGREGABLE",
            },
        ) from exc
    if not supabase:
        raise HTTPException(
            status_code=503,
            detail={
                "error": "Database Unavailable",
                "message": "Database connection not available.",
                "code": "DATABASE_UNAVAILABLE",
            },
        )
    try:
        response = supabase.rpc(
            "aggregate_extracted_data",
            {
                "p_filters": request.filters,
                "p_text_query": request.text_query,
                "p_fields": fields,
                "p_sample_size": request.sample_size,
                "p_seed": request.seed,
                "p_top_n": request.top_n,
            },
        ).execute()
    except Exception as exc:  # supabase-py raises APIError on RPC failure
        logger.exception("aggregate_extracted_data failed")
        raise HTTPException(
            status_code=500,
            detail={
                "error": "Aggregation Failed",
                "message": "The statistics could not be computed.",
                "code": "AGGREGATE_FAILED",
            },
        ) from exc
    payload = response.data
    # A JSONB-returning function comes back as the value itself; some client
    # versions wrap scalar results in a one-element list.
    if isinstance(payload, list):
        payload = payload[0] if payload else None
    if not isinstance(payload, dict):
        raise HTTPException(
            status_code=500,
            detail={
                "error": "Aggregation Failed",
                "message": "Unexpected response from the database.",
                "code": "AGGREGATE_FAILED",
            },
        )
    try:
        return AggregateResponse.model_validate(payload)
    except ValidationError as exc:
        logger.exception("aggregate_extracted_data returned an unexpected shape")
        raise HTTPException(
            status_code=500,
            detail={
                "error": "Aggregation Failed",
                "message": "Unexpected response from the database.",
                "code": "AGGREGATE_FAILED",
            },
        ) from exc


@router.post(
    "/base-schema/nl-filter",
    response_model=NLFilterResponse,
    summary="Translate a natural-language question into base-schema filters",
    description=(
        "Opt-in 'paste your question' shortcut: converts a plain-language "
        "question into the structured ``{filters, text_query}`` payload accepted "
        "by ``/base-schema/filter``. The dialog pre-fills the form for review — "
        "it never auto-runs the search."
    ),
)
async def nl_to_filter(
    request: NLFilterRequest,
    user: AuthenticatedUser = Depends(get_current_user),
) -> NLFilterResponse:
    """Translate a natural-language question into a base-schema filter payload.

    **Authorization:** Requires ``Authorization: Bearer <JWT>``.

    LLM hallucination of an unknown enum triggers a Pydantic ``ValidationError``
    in ``generate_base_schema_filter`` — surfaced here as a 422 so the caller can
    prompt the user to rephrase rather than running a poisoned query.

    Every request is logged to ``search_analytics`` (fire-and-forget) so NL → filter
    conversion can later be compared against form usage.
    """
    try:
        result = await generate_base_schema_filter(request.query)
    except ValidationError as exc:
        logger.info(
            "NL filter validation failed for query {!r}: {}", request.query, exc
        )
        raise HTTPException(
            status_code=422,
            detail={
                "error": "Translation Failed",
                "message": ("Couldn't translate that question; try simpler phrasing."),
                "code": "NL_FILTER_INVALID",
            },
        ) from exc
    except Exception as exc:
        logger.opt(exception=exc).error(
            "NL filter generation failed for query {!r}.", request.query
        )
        raise HTTPException(
            status_code=502,
            detail={
                "error": "Translation Failed",
                "message": "Couldn't translate that question; try simpler phrasing.",
                "code": "NL_FILTER_FAILED",
            },
        ) from exc

    payload = result.to_rpc_payload()

    # Telemetry (issue #141): log NL → filter requests so conversion can later be
    # compared against form usage. Fire-and-forget; never blocks the response.
    record_search_query(
        query=request.query,
        hit_count=0,
        filters=json.dumps(payload["filters"], ensure_ascii=False, default=str),
        user_id=user.id,
    )

    return NLFilterResponse(**payload)


@router.get(
    "/base-schema/facets/{field}",
    response_model=FacetCountsResponse,
    summary="Get facet counts for a field",
    description="Get value counts for a specific extracted_data field for faceted filtering.",
)
async def get_facet_counts(
    field: str = Path(description="Field name to get facet counts for"),
    jurisdiction: Literal["PL", "UK"] | None = Query(
        default=None,
        description="Restrict counts to one jurisdiction; omit for the whole corpus",
    ),
    # Auth decision (issue #250, Part 3): read-only corpus-wide aggregate; no
    # per-user data exposed.  BFF-gated.  Intentionally unauthenticated at the
    # FastAPI layer — see filter_by_extracted_data for rationale.
):
    """
    Get value counts for a specific extracted_data field.

    Returns a list of values and their occurrence counts, useful for
    building faceted filter UI components.
    """
    if not supabase:
        raise HTTPException(
            status_code=503,
            detail={
                "error": "Database Unavailable",
                "message": "Database connection not available.",
                "code": "DATABASE_UNAVAILABLE",
            },
        )

    try:
        if jurisdiction is None:
            # Corpus-wide counts (original behavior).
            response = supabase.rpc(
                "get_extracted_facet_counts", {"field_path": field}
            ).execute()
            rows = response.data or []
        else:
            # Per-jurisdiction RPC (distinct documents, same 'completed' scope).
            # It has no LIMIT and returns a value-less row for a jurisdiction
            # without data, so mirror the corpus-wide shape here.
            response = supabase.rpc(
                "get_extracted_facet_counts_by_jurisdiction",
                {
                    "p_filters": {"jurisdiction": [jurisdiction]},
                    "field_path": field,
                    "p_text_query": None,
                },
            ).execute()
            rows = sorted(
                (
                    row
                    for row in (response.data or [])
                    if row.get("jurisdiction") == jurisdiction and row.get("value")
                ),
                key=lambda row: (-row["count"], str(row["value"])),
            )[:FACET_VALUE_LIMIT]

        counts = [
            FacetCount(value=row["value"], count=row["count"])
            for row in rows
            if row.get("value")
        ]

        return FacetCountsResponse(
            field=field,
            counts=counts,
            total=sum(c.count for c in counts),
        )

    except Exception as e:
        logger.exception(f"Failed to get facet counts for {field}: {e}")
        raise HTTPException(
            status_code=500,
            detail={
                "error": "Facet Query Failed",
                "message": "Failed to get facet counts.",
                "code": "FACET_QUERY_FAILED",
            },
        )


@router.get(
    "/base-schema/histogram/{field}",
    response_model=NumericHistogramResponse,
    summary="Get the distribution histogram for a numeric field",
    description="Get equal-width bucket counts for a numeric extracted_data field, "
    "used to render range-filter distribution histograms.",
)
async def get_numeric_histogram(
    field: str = Path(description="Numeric field name to bucket"),
    bucket_count: int = Query(
        default=20, ge=1, le=100, description="Number of equal-width buckets"
    ),
    jurisdiction: Literal["PL", "UK"] | None = Query(
        default=None,
        description="Restrict the distribution to one jurisdiction; omit for the whole corpus",
    ),
    # Auth decision (issue #250, Part 3): read-only corpus-wide aggregate; no
    # per-user data exposed.  BFF-gated.  Intentionally unauthenticated at the
    # FastAPI layer — see filter_by_extracted_data for rationale.
):
    """Return the distribution of a numeric extracted field as bucket counts."""
    if not supabase:
        raise HTTPException(
            status_code=503,
            detail={
                "error": "Database Unavailable",
                "message": "Database connection not available.",
                "code": "DATABASE_UNAVAILABLE",
            },
        )

    try:
        rpc_args: dict[str, Any] = {"field": field, "bucket_count": bucket_count}
        if jurisdiction is not None:
            rpc_args["p_jurisdiction"] = jurisdiction
        response = supabase.rpc("get_numeric_field_histogram", rpc_args).execute()

        buckets = [
            HistogramBucket(
                bucket_lo=float(row["bucket_lo"]),
                bucket_hi=float(row["bucket_hi"]),
                count=int(row["cnt"]),
            )
            for row in (response.data or [])
        ]

        return NumericHistogramResponse(
            field=field,
            buckets=buckets,
            total=sum(b.count for b in buckets),
        )

    except Exception as e:
        logger.exception(f"Failed to get histogram for {field}: {e}")
        raise HTTPException(
            status_code=500,
            detail={
                "error": "Histogram Query Failed",
                "message": "Failed to get histogram.",
                "code": "HISTOGRAM_QUERY_FAILED",
            },
        )


@router.get(
    "/base-schema/definition",
    response_model=BaseSchemaDefinitionResponse,
    summary="Get localized base schema definition",
    description="Get the universal base schema in English and Polish variants for UI display.",
)
async def get_base_schema_definition(
    # Auth decision (issue #250, Part 3): returns static schema metadata only;
    # no DB access, no user data.  BFF-gated.  Intentionally unauthenticated.
) -> BaseSchemaDefinitionResponse:
    """
    Return the official base extraction schema used for judgments.

    The schema key and field names stay stable across locales; only display
    metadata (title/descriptions/enum labels) is localized.
    """
    extractor = BaseSchemaExtractor()

    return BaseSchemaDefinitionResponse(
        schema_key="universal_legal_document_base_schema",
        default_locale="en",
        available_locales=["en", "pl"],
        schemas={
            "en": extractor.get_schema_variant("en"),
            "pl": extractor.get_schema_variant("pl"),
        },
    )


@router.get(
    "/base-schema/filter-options",
    response_model=FilterOptionsResponse,
    summary="Get available filter options",
    description="Get all available filter fields with their types and configurations.",
)
async def get_filter_options(
    # Auth decision (issue #250, Part 3): returns static filter field config;
    # no DB access, no user data.  BFF-gated.  Intentionally unauthenticated.
):
    """
    Get all available filter fields for the base schema.

    Returns field configurations including:
    - Field name and type
    - Filter type (facet, text_search, range, array_contains)
    - UI label and order
    - Enum values for facet fields
    """
    extractor = BaseSchemaExtractor()
    filter_configs = extractor.get_filter_config()

    fields = [
        FilterFieldConfig(
            field=config["field"],
            type=config["type"],
            filter_type=config["filter_type"],
            label=config["label"],
            order=config["order"],
            description=config["description"],
            enum_values=config.get("enum_values"),
        )
        for config in filter_configs
    ]

    return FilterOptionsResponse(fields=fields)
