"""Database operations for legal document retrieval and vector search."""

import re
from typing import Any

from fastapi import HTTPException
from loguru import logger
from supabase import PostgrestAPIError, StorageException

from ._base import SupabaseClientMixin

# ---------------------------------------------------------------------------
# Column projection constants
# Real columns from public.judgments. The `embedding` column is deliberately
# excluded here — it's ~6KB per row and callers that need the vector use the
# chunk-search RPC path instead.
# ---------------------------------------------------------------------------
_JUDGMENT_COLS = (
    "id, case_number, jurisdiction, court_name, court_level, "
    "decision_date, publication_date, title, summary, full_text, "
    "judges, case_type, decision_type, outcome, keywords, legal_topics, "
    "cited_legislation, metadata, source_dataset, source_id, source_url, "
    "created_at, updated_at, "
    # Base-schema extraction fields (typed columns on judgments). Surfaced so
    # the document metadata endpoint can render Number of Victims, Appellant,
    # Appeal Outcome, etc. on the document page.
    "base_extraction_status, base_extraction_model, base_extracted_at, "
    "base_keywords, base_neutral_citation_number, base_case_number, "
    "base_date_of_appeal_court_judgment, base_appeal_court_judges_names, "
    "base_case_name, base_offender_representative_name, "
    "base_crown_attorney_general_representative_name, base_conv_court_names, "
    "base_convict_plea_dates, base_convict_offences, base_acquit_offences, "
    "base_did_offender_confess, base_plea_point, base_remand_decision, "
    "base_remand_custody_time, base_sent_court_name, base_sentences_received, "
    "base_sentence_serve, base_what_ancilliary_orders, base_offender_gender, "
    "base_offender_age_offence, base_offender_job_offence, "
    "base_offender_home_offence, base_offender_mental_offence, "
    "base_offender_intox_offence, base_offender_victim_relationship, "
    "base_victim_type, base_num_victims, base_victim_gender, "
    "base_victim_age_offence, base_victim_job_offence, base_victim_home_offence, "
    "base_victim_mental_offence, base_victim_intox_offence, "
    "base_pros_evid_type_trial, base_def_evid_type_trial, base_pre_sent_report, "
    "base_agg_fact_sent, base_mit_fact_sent, base_vic_impact_statement, "
    "base_appellant, base_co_def_acc_num, base_appeal_against, "
    "base_appeal_ground, base_sent_guide_which, base_appeal_outcome, "
    "base_reason_quash_conv, base_reason_sent_excessive, "
    "base_reason_sent_lenient, base_reason_dismiss, "
    "base_extraction_error, base_schema_key, base_schema_version, "
    # Structural-segmentation (Pass 1) typed columns. Raw JSONB
    # (structure_raw_extraction) is intentionally NOT selected — the export
    # surface exposes typed columns only (issue #198 non-goal).
    "structure_extraction_status, structure_extraction_model, "
    "structure_extracted_at, structure_section_count, structure_confidence, "
    "structure_case_identification_summary, structure_facts_summary, "
    "structure_operative_part_summary, structure_court_analysis_summary, "
    "structure_conclusion_summary, "
    # Deep-analysis (Pass 2) typed columns. Raw JSONB (deep_analysis_raw) is
    # likewise excluded.
    "deep_analysis_status, deep_analysis_model, deep_analysed_at, "
    "deep_complexity_score, deep_factual_complexity, deep_legal_complexity, "
    "deep_reasoning_quality_score, deep_legal_domains, deep_reasoning_patterns, "
    "deep_judicial_tone, deep_precedential_value, deep_research_value, "
    "deep_text_quality, deep_analysis_confidence"
)

# Slim projection for list / sample responses (map dots, batch cards). Drops
# `full_text` (often 50–100 KB/row) and the large `base_*` extraction block —
# neither is rendered on a list/card. Callers that need the body or extracted
# fields hit the detail endpoint, which uses the full `_JUDGMENT_COLS`.
_JUDGMENT_LIST_COLS = (
    "id, case_number, jurisdiction, court_name, court_level, "
    "decision_date, publication_date, title, summary, "
    "judges, case_type, decision_type, outcome, keywords, legal_topics, "
    "cited_legislation, metadata, source_dataset, source_id, source_url, "
    "created_at, updated_at"
)

# Precedents cohort (#724): the grouping fields the "In similar cases…" block
# needs, and nothing else. Deliberately excludes `full_text` (50-100 KB/row) and
# the rest of the `base_*` block — this projection is fetched 100 rows at a time.
_JUDGMENT_COHORT_COLS = (
    "id, case_number, title, jurisdiction, court_name, decision_date, "
    "base_appeal_outcome, base_sentences_received, base_convict_offences"
)

# Precedents metadata filters (#734): the vector RPC's slim rows carry neither
# `court_name` nor the cited legislation, so `court_names` / `legal_bases`
# filters read them from `judgments` (the source of truth) in one batched select.
_JUDGMENT_FILTER_COLS = "id, court_name, cited_legislation"

# Exact case-number lookup (MCP `get_judgment_by_case_number`): the citation a
# caller needs to tell same-docket rows apart, never the body. Several rows can
# share a docket, so this is fetched as a list.
_JUDGMENT_CITATION_COLS = "id, case_number, jurisdiction, court_name, decision_date, title, decision_type, source_url"

_UUID_RE = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$",
    re.IGNORECASE,
)


def _csv_in_list(values: list[str]) -> str:
    """Render a value list for a PostgREST ``in.(...)`` filter.

    Each value is double-quoted (with embedded quotes/backslashes escaped) so
    that reserved characters — commas, parentheses, whitespace — cannot break
    out of the filter. Safe for the raw-string ``.or_()`` builder.
    """
    quoted = []
    for v in values:
        escaped = str(v).replace("\\", "\\\\").replace('"', '\\"')
        quoted.append(f'"{escaped}"')
    return ",".join(quoted)


class SupabaseVectorDB(SupabaseClientMixin):
    """Database operations for vector search using pgvector.

    This class provides semantic search capabilities using Supabase's pgvector extension.
    It supports:
    - Pure vector similarity search
    - Hybrid search (vector + full-text + metadata filters)
    - Chunk-level search for RAG applications
    """

    def __init__(self):
        self._init_client("SupabaseVectorDB", postgrest_timeout=60)

    async def search_by_vector(
        self,
        query_embedding: list[float],
        match_count: int = 10,
        match_threshold: float = 0.5,
    ) -> list[dict[str, Any]]:
        """Pure vector similarity search via `search_judgments_by_embedding` RPC.

        Translates the RPC's slim shape (`id, case_number, title, summary,
        jurisdiction, decision_date, similarity`) into the legacy `document_*`
        keys callers expect, so the API contract above this layer is unchanged.
        """
        try:
            response = self.client.rpc(
                "search_judgments_by_embedding",
                {
                    "query_embedding": query_embedding,
                    "match_threshold": match_threshold,
                    "match_count": match_count,
                },
            ).execute()

            return [
                {
                    # Legacy keys callers read; mapped from the real RPC columns.
                    "document_id": row.get("id"),
                    "supabase_document_id": row.get("id"),
                    "title": row.get("title"),
                    "summary": row.get("summary"),
                    "document_type": "judgment",
                    "date_issued": row.get("decision_date"),
                    "publication_date": row.get("decision_date"),
                    "country": row.get("jurisdiction"),
                    "language": "en" if row.get("jurisdiction") == "UK" else "pl",
                    "document_number": row.get("case_number"),
                    "similarity": row.get("similarity"),
                }
                for row in (response.data or [])
            ]
        except (PostgrestAPIError, StorageException) as e:
            logger.error(f"Vector search failed: {e}")
            raise HTTPException(status_code=500, detail=f"Vector search failed: {e!s}")

    async def get_document_by_id(
        self,
        document_id: str,
        return_vectors: bool = False,
    ) -> dict[str, Any] | None:
        """Fetch a single judgment by its UUID `id` or text `source_id`.

        Returns the raw row dict (judgment column shape). Downstream callers
        translate via `_convert_judgment_to_legal_document`.

        Args:
            document_id: UUID `judgments.id` or text `source_id`.
            return_vectors: When True, includes the `embedding` column
                (~6KB/row). Use only when the caller actually needs the vector
                — e.g. similarity search seeded by an existing row.
        """
        try:
            column = "id" if _UUID_RE.match(document_id) else "source_id"
            cols = _JUDGMENT_COLS + (", embedding" if return_vectors else "")
            response = self.client.table("judgments").select(cols).eq(column, document_id).limit(1).execute()
            return response.data[0] if response.data else None
        except (PostgrestAPIError, StorageException) as e:
            logger.error(f"Failed to fetch judgment {document_id}: {e}")
            return None

    async def get_documents_by_ids(
        self,
        document_ids: list[str],
        include_full_text: bool = True,
    ) -> list[dict[str, Any]]:
        """Fetch multiple judgments by their UUIDs or source_ids.

        Callers may mix UUID `id` and text `source_id` values in one batch;
        each input is routed to the matching column. Returned rows are
        deduplicated by `judgments.id` (so a caller passing both forms for the
        same row gets it once).

        Args:
            document_ids: UUID `id` and/or text `source_id` values.
            include_full_text: When True (default) the full `_JUDGMENT_COLS`
                projection is returned, preserving the historical `/batch`
                contract. List/sample callers pass False to drop `full_text`
                (50–100 KB/row) and the large `base_*` block they never render.
        """
        if not document_ids:
            return []

        uuid_ids = [i for i in document_ids if _UUID_RE.match(i)]
        text_ids = [i for i in document_ids if not _UUID_RE.match(i)]
        cols = _JUDGMENT_COLS if include_full_text else _JUDGMENT_LIST_COLS

        # Merge the UUID-`id` and text-`source_id` lookups into a single
        # round-trip via a PostgREST OR filter (`id=in.(...),source_id=in.(...)`)
        # instead of two separate `.execute()` calls. Behaviour is identical:
        # rows are still deduplicated by `judgments.id`.
        or_clauses: list[str] = []
        if uuid_ids:
            or_clauses.append(f"id.in.({_csv_in_list(uuid_ids)})")
        if text_ids:
            or_clauses.append(f"source_id.in.({_csv_in_list(text_ids)})")

        try:
            r = self.client.table("judgments").select(cols).or_(",".join(or_clauses)).execute()
            rows_by_id: dict[str, dict[str, Any]] = {row["id"]: row for row in (r.data or [])}
            return list(rows_by_id.values())
        except (PostgrestAPIError, StorageException) as e:
            logger.error(f"Failed to fetch judgments: {e}")
            return []

    async def get_cohort_fields_by_ids(
        self,
        document_ids: list[str],
    ) -> list[dict[str, Any]]:
        """Fetch the precedents-cohort projection for a batch of judgment UUIDs.

        One round trip for the whole cohort (#724), unlike the per-candidate
        `get_document_by_id` the precedents endpoint uses for its ranked slice.
        Non-UUID values are dropped: the vector RPC returns `judgments.id`.

        Returns rows deduplicated by `judgments.id`, in PostgREST's order.
        """
        if not document_ids:
            return []

        uuid_ids = [i for i in document_ids if _UUID_RE.match(i)]
        if not uuid_ids:
            return []

        try:
            r = self.client.table("judgments").select(_JUDGMENT_COHORT_COLS).in_("id", uuid_ids).execute()
            rows_by_id: dict[str, dict[str, Any]] = {row["id"]: row for row in (r.data or [])}
            return list(rows_by_id.values())
        except (PostgrestAPIError, StorageException) as e:
            logger.error(f"Failed to fetch cohort fields: {e}")
            return []

    async def get_filter_fields_by_ids(
        self,
        document_ids: list[str],
    ) -> list[dict[str, Any]]:
        """Fetch the precedents-filter projection for a batch of judgment UUIDs (#734).

        One round trip for the whole candidate pool. Unlike the cohort lookup,
        a database error is **not** swallowed: an empty result here would make
        the caller's filter drop every candidate, which is indistinguishable
        from "nothing matched". The caller turns the error into a 503.

        Returns rows deduplicated by `judgments.id`, in PostgREST's order.
        """
        uuid_ids = [i for i in document_ids if _UUID_RE.match(i)]
        if not uuid_ids:
            return []

        r = self.client.table("judgments").select(_JUDGMENT_FILTER_COLS).in_("id", uuid_ids).execute()
        rows_by_id: dict[str, dict[str, Any]] = {row["id"]: row for row in (r.data or [])}
        return list(rows_by_id.values())

    async def get_document_by_case_number(self, case_number: str) -> dict[str, Any] | None:
        """Exact-match lookup on `judgments.case_number` (#724).

        Used to turn a docket typed into the precedents query box into a source
        document. Exact match only — `case_number` is indexed both plainly and
        with trigrams, but a fuzzy match would silently search the wrong case.

        `case_number` has no unique constraint and Polish appellate dockets
        repeat across the eleven courts of appeal, so multiple rows can match.
        Orders by `decision_date` descending before taking the top row so the
        result is deterministic rather than whatever order PostgREST happens
        to return.
        """
        try:
            r = (
                self.client.table("judgments")
                .select(_JUDGMENT_LIST_COLS)
                .eq("case_number", case_number)
                .order("decision_date", desc=True)
                .limit(1)
                .execute()
            )
            return r.data[0] if r.data else None
        except (PostgrestAPIError, StorageException) as e:
            logger.error(f"Failed to look up case_number {case_number}: {e}")
            return None

    async def find_documents_by_case_number(
        self,
        case_number: str,
        *,
        court_name: str | None = None,
        jurisdiction: str | None = None,
        limit: int = 10,
    ) -> list[dict[str, Any]]:
        """Every judgment whose `case_number` equals `case_number` exactly.

        The list sibling of `get_document_by_case_number`: Polish appellate
        dockets repeat across courts, so a caller that must not pick the wrong
        case gets all matches (newest first) and narrows with `court_name` /
        `jurisdiction`, both exact. Uses `idx_judgments_case_number`.

        Returns the slim `_JUDGMENT_CITATION_COLS` projection. A database error
        is **not** swallowed: an empty list must mean "no such docket", not
        "the lookup failed".
        """
        query = self.client.table("judgments").select(_JUDGMENT_CITATION_COLS).eq("case_number", case_number)
        if court_name is not None:
            query = query.eq("court_name", court_name)
        if jurisdiction is not None:
            query = query.eq("jurisdiction", jurisdiction)
        # nullsfirst=False: Postgres puts NULLs first in a DESC sort, and an
        # undated row must not outrank the dated decisions under the docket.
        r = query.order("decision_date", desc=True, nullsfirst=False).limit(limit).execute()
        return list(r.data or [])

    async def get_embedding_stats(self) -> dict[str, Any]:
        """Statistics about embedding coverage on `judgments`.

        Computed directly via two count queries (no `get_embedding_stats` RPC
        exists in this project's schema).
        """
        try:
            total = self.client.table("judgments").select("id", count="exact").execute()
            with_embedding = (
                self.client.table("judgments").select("id", count="exact").not_.is_("embedding", "null").execute()
            )
            total_count = total.count or 0
            covered = with_embedding.count or 0
            return {
                "total_documents": total_count,
                "with_embedding": covered,
                "without_embedding": total_count - covered,
                "coverage_pct": (covered / total_count * 100) if total_count else 0.0,
            }
        except (PostgrestAPIError, StorageException) as e:
            logger.error(f"Failed to get embedding stats: {e}")
            return {}


# ---------------------------------------------------------------------------
# Singleton management
# ---------------------------------------------------------------------------
_vector_db: SupabaseVectorDB | None = None


def get_vector_db() -> SupabaseVectorDB:
    """Get the shared SupabaseVectorDB instance for vector search operations."""
    global _vector_db
    if _vector_db is None:
        try:
            _vector_db = SupabaseVectorDB()
        except ValueError as e:
            logger.error(f"Vector database not configured: {e}")
            raise HTTPException(status_code=500, detail=f"Vector database configuration error: {e!s}")
    return _vector_db


def reset_vector_db():
    """Reset the vector database singleton."""
    global _vector_db
    if _vector_db is not None:
        try:
            if hasattr(_vector_db.client, "close"):
                _vector_db.client.close()
        except (PostgrestAPIError, StorageException) as e:
            logger.warning(f"Error closing Vector Supabase client: {e}")
    _vector_db = None


__all__ = [
    "SupabaseVectorDB",
    "get_vector_db",
    "reset_vector_db",
]
