"""CRUD persistence endpoints for reasoning lines (#147 split)."""

import uuid
from datetime import UTC, datetime
from typing import Any

import numpy as np
from fastapi import APIRouter, HTTPException, Query, Request, Response
from juddges_search.db.supabase_db import get_vector_db
from loguru import logger

from app.rate_limiter import limiter

from ._fetch import fetch_all_pages, fetch_by_ids
from .constants import (
    REASONING_LINES_RATE_LIMIT,
    REASONING_LINES_READ_RATE_LIMIT,
)
from .schemas import (
    CreateReasoningLineRequest,
    ReasoningLineDetail,
    ReasoningLineMember,
    ReasoningLineSummary,
)
from .similarity import (
    _compute_cosine_similarity,
    parse_embedding,
)

router = APIRouter()


@router.post(
    "/create",
    response_model=ReasoningLineDetail,
    summary="Save a discovered cluster as a persistent reasoning line",
)
@limiter.limit(REASONING_LINES_RATE_LIMIT)
async def create_reasoning_line(
    request: Request, response: Response, body: CreateReasoningLineRequest
) -> ReasoningLineDetail:
    """
    Persist a reasoning line with its member judgments.

    Fetches embeddings for each judgment to compute the centroid (avg_embedding)
    and per-member similarity_to_centroid. Members are ordered chronologically
    by decision_date.
    """
    if not body.judgment_ids:
        raise HTTPException(status_code=400, detail="judgment_ids must not be empty")

    # Deduplicate while preserving order
    seen: set[str] = set()
    unique_ids: list[str] = []
    for jid in body.judgment_ids:
        if jid not in seen:
            seen.add(jid)
            unique_ids.append(jid)

    db = get_vector_db()

    # Fetch judgment metadata and embeddings for all requested IDs
    try:
        judgment_rows = fetch_by_ids(
            db.client,
            "judgments",
            "id, case_number, title, court_name, decision_date, embedding",
            unique_ids,
        )
    except Exception as e:
        logger.error(f"Error fetching judgments for reasoning line creation: {e}")
        raise HTTPException(
            status_code=500, detail="Failed to fetch judgments from database"
        )

    judgments_by_id: dict[str, dict[str, Any]] = {
        str(j["id"]): j for j in judgment_rows
    }

    # Validate that all requested judgments exist
    missing = [jid for jid in unique_ids if jid not in judgments_by_id]
    if missing:
        raise HTTPException(
            status_code=404,
            detail=f"Judgments not found: {missing[:10]}",  # cap error detail length
        )

    # Compute centroid from member embeddings
    embeddings_list: list[np.ndarray] = []
    for jid in unique_ids:
        emb = parse_embedding(judgments_by_id[jid].get("embedding"))
        if emb is not None:
            embeddings_list.append(np.array(emb, dtype=np.float32))

    avg_embedding: list[float] | None = None
    centroid: np.ndarray | None = None
    if embeddings_list:
        centroid = np.mean(np.array(embeddings_list), axis=0)
        avg_embedding = centroid.tolist()

    # Sort members chronologically to assign position_in_line
    def _sort_key(jid: str) -> str:
        date = judgments_by_id[jid].get("decision_date")
        # Use empty string for missing dates so they sort first
        return str(date) if date else ""

    sorted_ids = sorted(unique_ids, key=_sort_key)

    # Compute date range from sorted members
    dates = [
        str(judgments_by_id[jid]["decision_date"])
        for jid in sorted_ids
        if judgments_by_id[jid].get("decision_date")
    ]
    date_range_start = dates[0] if dates else None
    date_range_end = dates[-1] if dates else None

    # Per-member similarity to the centroid; the line's coherence is their mean
    # unless the caller supplied one (discovery does).
    similarities: dict[str, float] = {}
    for jid in sorted_ids:
        similarity = 0.0
        if centroid is not None:
            emb = parse_embedding(judgments_by_id[jid].get("embedding"))
            if emb is not None:
                similarity = _compute_cosine_similarity(
                    np.array(emb, dtype=np.float32), centroid
                )
        similarities[jid] = round(similarity, 4)

    coherence_score = body.coherence_score
    if coherence_score is None and similarities:
        coherence_score = round(sum(similarities.values()) / len(similarities), 4)

    # Embed the legal question so search / related-lines can match this line.
    # Best effort: a provider outage must not block creating the line.
    legal_question_embedding: list[float] | None = None
    try:
        from app.judgments_pkg.utils import generate_embedding

        legal_question_embedding = await generate_embedding(body.legal_question)
    except Exception as e:
        logger.warning(f"Could not embed legal question for new reasoning line: {e}")

    now = datetime.now(UTC).isoformat()
    line_id = str(uuid.uuid4())

    # Insert the reasoning line record
    line_row = {
        "id": line_id,
        "label": body.label,
        "legal_question": body.legal_question,
        "keywords": body.keywords,
        "legal_bases": body.legal_bases,
        "status": "active",
        "case_count": len(sorted_ids),
        "date_range_start": date_range_start,
        "date_range_end": date_range_end,
        "coherence_score": coherence_score,
        "created_at": now,
        "updated_at": now,
    }
    # Only include embeddings we have (pgvector expects list or null)
    if avg_embedding is not None:
        line_row["avg_embedding"] = avg_embedding
    if legal_question_embedding:
        line_row["legal_question_embedding"] = legal_question_embedding

    try:
        db.client.table("reasoning_lines").insert(line_row).execute()
    except Exception as e:
        logger.error(f"Error inserting reasoning line: {e}")
        raise HTTPException(status_code=500, detail="Failed to create reasoning line")

    # Build and insert member rows
    members: list[ReasoningLineMember] = []
    member_rows: list[dict[str, Any]] = []

    for position, jid in enumerate(sorted_ids, start=1):
        judgment = judgments_by_id[jid]
        similarity = similarities[jid]

        member_rows.append(
            {
                "reasoning_line_id": line_id,
                "judgment_id": jid,
                "position_in_line": position,
                "similarity_to_centroid": similarity,
            }
        )

        members.append(
            ReasoningLineMember(
                judgment_id=jid,
                signature=judgment.get("case_number"),
                title=judgment.get("title"),
                court_name=judgment.get("court_name"),
                decision_date=(
                    str(judgment["decision_date"])
                    if judgment.get("decision_date")
                    else None
                ),
                position_in_line=position,
                similarity_to_centroid=similarity,
            )
        )

    try:
        db.client.table("reasoning_line_members").insert(member_rows).execute()
    except Exception as e:
        logger.error(f"Error inserting reasoning line members: {e}")
        # Clean up the parent row on failure
        db.client.table("reasoning_lines").delete().eq("id", line_id).execute()
        raise HTTPException(
            status_code=500, detail="Failed to create reasoning line members"
        )

    logger.info(
        f"Created reasoning line {line_id} with {len(members)} members "
        f"(label={body.label!r})"
    )

    return ReasoningLineDetail(
        id=line_id,
        label=body.label,
        legal_question=body.legal_question,
        keywords=body.keywords,
        legal_bases=body.legal_bases,
        status="active",
        case_count=len(members),
        coherence_score=coherence_score,
        date_range_start=date_range_start,
        date_range_end=date_range_end,
        created_at=now,
        updated_at=now,
        members=members,
    )


_VALID_STATUSES = {"active", "merged", "superseded", "dormant"}
_MAX_JUDGMENT_IDS = 100
_LIST_SELECT_FIELDS = (
    "id, label, legal_question, keywords, legal_bases, status, "
    "case_count, coherence_score, date_range_start, date_range_end, created_at"
)


def _parse_judgment_ids(raw: str | None) -> list[str]:
    """Parse a comma-separated UUID list into canonical, de-duplicated ids.

    Blank input yields ``[]``. Non-UUID entries or more than 100 distinct ids
    raise HTTP 400.
    """
    if not raw:
        return []
    ids: list[str] = []
    seen: set[str] = set()
    for part in raw.split(","):
        part = part.strip()
        if not part:
            continue
        try:
            canonical = str(uuid.UUID(part))
        except ValueError:
            raise HTTPException(
                status_code=400, detail=f"Invalid judgment id: {part!r}"
            )
        if canonical not in seen:
            seen.add(canonical)
            ids.append(canonical)
    if len(ids) > _MAX_JUDGMENT_IDS:
        raise HTTPException(
            status_code=400,
            detail=f"At most {_MAX_JUDGMENT_IDS} judgment ids are allowed",
        )
    return ids


def _to_summary(row: dict[str, Any]) -> ReasoningLineSummary:
    return ReasoningLineSummary(
        id=str(row["id"]),
        label=row["label"],
        legal_question=row["legal_question"],
        keywords=row.get("keywords") or [],
        legal_bases=row.get("legal_bases") or [],
        status=row["status"],
        case_count=row.get("case_count", 0),
        coherence_score=row.get("coherence_score"),
        date_range_start=str(row["date_range_start"])
        if row.get("date_range_start")
        else None,
        date_range_end=str(row["date_range_end"])
        if row.get("date_range_end")
        else None,
        created_at=str(row["created_at"]),
    )


def _list_lines_containing(
    db: Any, judgment_ids: list[str], status: str | None, limit: int, offset: int
) -> list[ReasoningLineSummary]:
    """Lines having at least one of ``judgment_ids`` as a member (newest first)."""
    member_rows = fetch_by_ids(
        db.client,
        "reasoning_line_members",
        "reasoning_line_id",
        judgment_ids,
        id_column="judgment_id",
        batch_size=25,
    )
    line_ids = list(dict.fromkeys(str(r["reasoning_line_id"]) for r in member_rows))
    if not line_ids:
        return []
    rows = fetch_by_ids(db.client, "reasoning_lines", _LIST_SELECT_FIELDS, line_ids)
    if status:
        rows = [r for r in rows if r.get("status") == status]
    rows.sort(key=lambda r: str(r.get("created_at") or ""), reverse=True)
    return [_to_summary(r) for r in rows[offset : offset + limit]]


@router.get(
    "/",
    response_model=list[ReasoningLineSummary],
    summary="List saved reasoning lines",
)
@limiter.limit(REASONING_LINES_READ_RATE_LIMIT)
async def list_reasoning_lines(
    request: Request,
    response: Response,
    status: str | None = Query(default=None, description="Filter by status"),
    limit: int = Query(default=50, ge=1, le=200, description="Max results to return"),
    offset: int = Query(default=0, ge=0, description="Offset for pagination"),
    judgment_ids: str | None = Query(
        default=None,
        description=(
            "Comma-separated judgment UUIDs; only lines with at least one of "
            "them as a member"
        ),
    ),
) -> list[ReasoningLineSummary]:
    """
    Return a paginated list of saved reasoning lines, ordered by creation date
    (newest first). Optionally filter by status and by member judgments.
    """
    if status and status not in _VALID_STATUSES:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid status filter. Must be one of: {', '.join(sorted(_VALID_STATUSES))}",
        )
    ids = _parse_judgment_ids(judgment_ids)

    db = get_vector_db()

    try:
        if ids:
            return _list_lines_containing(db, ids, status, limit, offset)

        query = db.client.table("reasoning_lines").select(_LIST_SELECT_FIELDS)
        if status:
            query = query.eq("status", status)

        response = (
            query.order("created_at", desc=True)
            .range(offset, offset + limit - 1)
            .execute()
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error listing reasoning lines: {e}")
        raise HTTPException(status_code=500, detail="Failed to list reasoning lines")

    return [_to_summary(row) for row in response.data or []]


def _load_members(db: Any, line_id: str) -> list[ReasoningLineMember]:
    """Load a line's members (ordered by position) joined with judgment metadata."""
    # Fetch members ordered by position_in_line
    member_fields = (
        "judgment_id, position_in_line, similarity_to_centroid, "
        "reasoning_pattern, outcome_direction"
    )
    try:
        member_rows = fetch_all_pages(
            lambda: (
                db.client.table("reasoning_line_members")
                .select(member_fields)
                .eq("reasoning_line_id", line_id)
                .order("position_in_line")
                .order("judgment_id")
            )
        )
    except Exception as e:
        logger.error(f"Error fetching members for reasoning line {line_id}: {e}")
        raise HTTPException(
            status_code=500, detail="Failed to fetch reasoning line members"
        )

    # Fetch judgment metadata for all members in URL-safe batches
    judgment_ids = [str(m["judgment_id"]) for m in member_rows]
    judgments_by_id: dict[str, dict[str, Any]] = {}

    if judgment_ids:
        try:
            j_rows = fetch_by_ids(
                db.client,
                "judgments",
                "id, case_number, title, court_name, decision_date",
                judgment_ids,
            )
            judgments_by_id = {str(j["id"]): j for j in j_rows}
        except Exception as e:
            logger.warning(f"Error fetching judgment details for line {line_id}: {e}")
            # Non-fatal: we still return members with available data

    members: list[ReasoningLineMember] = []
    for m in member_rows:
        jid = str(m["judgment_id"])
        judgment = judgments_by_id.get(jid, {})
        members.append(
            ReasoningLineMember(
                judgment_id=jid,
                signature=judgment.get("case_number"),
                title=judgment.get("title"),
                court_name=judgment.get("court_name"),
                decision_date=(
                    str(judgment["decision_date"])
                    if judgment.get("decision_date")
                    else None
                ),
                position_in_line=m.get("position_in_line", 0),
                similarity_to_centroid=m.get("similarity_to_centroid", 0.0),
                reasoning_pattern=m.get("reasoning_pattern"),
                outcome_direction=m.get("outcome_direction"),
            )
        )
    return members


@router.get(
    "/{line_id}",
    response_model=ReasoningLineDetail,
    summary="Get full detail of a reasoning line with all members",
)
@limiter.limit(REASONING_LINES_READ_RATE_LIMIT)
async def get_reasoning_line(
    request: Request,
    response: Response,
    line_id: str,
    include_members: bool = Query(
        default=True,
        description=(
            "Include member judgments. Pass false for large lines and load "
            "them lazily via GET /{line_id}/members."
        ),
    ),
) -> ReasoningLineDetail:
    """
    Retrieve a single reasoning line by ID, including (by default) all member
    judgments with their metadata joined from the judgments table.
    """
    db = get_vector_db()

    # Fetch the reasoning line
    line_fields = (
        "id, label, legal_question, keywords, legal_bases, status, "
        "case_count, coherence_score, date_range_start, date_range_end, "
        "created_at, updated_at"
    )
    try:
        response = (
            db.client.table("reasoning_lines")
            .select(line_fields)
            .eq("id", line_id)
            .execute()
        )
    except Exception as e:
        logger.error(f"Error fetching reasoning line {line_id}: {e}")
        raise HTTPException(status_code=500, detail="Failed to fetch reasoning line")

    rows = response.data or []
    if not rows:
        raise HTTPException(
            status_code=404, detail=f"Reasoning line {line_id} not found"
        )

    line = rows[0]

    members = _load_members(db, line_id) if include_members else []

    return ReasoningLineDetail(
        id=str(line["id"]),
        label=line["label"],
        legal_question=line["legal_question"],
        keywords=line.get("keywords") or [],
        legal_bases=line.get("legal_bases") or [],
        status=line["status"],
        case_count=line.get("case_count", 0),
        coherence_score=line.get("coherence_score"),
        date_range_start=str(line["date_range_start"])
        if line.get("date_range_start")
        else None,
        date_range_end=str(line["date_range_end"])
        if line.get("date_range_end")
        else None,
        created_at=str(line["created_at"]),
        updated_at=str(line.get("updated_at") or line["created_at"]),
        members=members,
    )


@router.get(
    "/{line_id}/members",
    response_model=list[ReasoningLineMember],
    summary="List the member judgments of a reasoning line",
)
@limiter.limit(REASONING_LINES_READ_RATE_LIMIT)
async def get_reasoning_line_members(
    request: Request, response: Response, line_id: str
) -> list[ReasoningLineMember]:
    """Return the members of a reasoning line, ordered by position in the line."""
    db = get_vector_db()

    try:
        line_response = (
            db.client.table("reasoning_lines").select("id").eq("id", line_id).execute()
        )
    except Exception as e:
        logger.error(f"Error fetching reasoning line {line_id}: {e}")
        raise HTTPException(status_code=500, detail="Failed to fetch reasoning line")

    if not (line_response.data or []):
        raise HTTPException(
            status_code=404, detail=f"Reasoning line {line_id} not found"
        )

    return _load_members(db, line_id)


@router.delete(
    "/{line_id}",
    summary="Soft-delete a reasoning line by setting status to superseded",
)
@limiter.limit(REASONING_LINES_RATE_LIMIT)
async def delete_reasoning_line(
    request: Request, response: Response, line_id: str
) -> dict[str, str]:
    """
    Soft-delete a reasoning line by setting its status to 'superseded'.
    The line and its members remain in the database for historical reference.
    """
    db = get_vector_db()

    # Verify the line exists
    try:
        response = (
            db.client.table("reasoning_lines")
            .select("id, status")
            .eq("id", line_id)
            .execute()
        )
    except Exception as e:
        logger.error(f"Error checking reasoning line {line_id} for deletion: {e}")
        raise HTTPException(status_code=500, detail="Failed to check reasoning line")

    rows = response.data or []
    if not rows:
        raise HTTPException(
            status_code=404, detail=f"Reasoning line {line_id} not found"
        )

    # Perform soft delete
    now = datetime.now(UTC).isoformat()
    try:
        db.client.table("reasoning_lines").update(
            {"status": "superseded", "updated_at": now}
        ).eq("id", line_id).execute()
    except Exception as e:
        logger.error(f"Error soft-deleting reasoning line {line_id}: {e}")
        raise HTTPException(status_code=500, detail="Failed to delete reasoning line")

    logger.info(f"Soft-deleted reasoning line {line_id} (status -> superseded)")

    return {"status": "deleted", "id": line_id}
