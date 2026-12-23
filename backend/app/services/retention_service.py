"""
Data Retention Service Module

Manages data retention policies and cleanup operations for GDPR compliance.
Implements configurable retention periods for different data types.

This service provides:
- Scheduled cleanup jobs
- Data archival before deletion
- User data export (GDPR right to data portability)
- GDPR right to erasure (data deletion)

Author: Juddges Backend Team
Date: 2025-10-12
"""

import asyncio
import hashlib
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi import HTTPException
from loguru import logger
from supabase import Client
from supabase_auth.errors import AuthApiError

from app.core.auth_jwt import get_admin_supabase_client


class DeletionRequestNotFoundError(LookupError):
    """No data_deletion_requests row has the given id."""


class DeletionRequestAlreadyCompletedError(RuntimeError):
    """The request is completed; re-running it would delete against a stale id."""


class SelfDeletionNotAllowedError(RuntimeError):
    """An admin may not erase their own account through the queue."""


# Every column that links a row to a user: each FK to auth.users, plus every
# public base-table column named `user_id`. Key = (table, column), value =
# (action, reason). "delete" rows are erased explicitly, in dict order, before
# the Auth user is deleted (children before parents; research_sessions has a
# NO ACTION FK to auth.users and would block the Auth delete). "keep" rows
# survive: the FK to auth.users is ON DELETE SET NULL, which detaches them.
# backend/tests/db/test_full_deletion_inventory_contract.py compares this to
# the migrated schema, so a new user-owned table fails CI until it is listed.
FULL_DELETION_INVENTORY: dict[tuple[str, str], tuple[str, str]] = {
    ("audit_logs", "user_id"): ("delete", "personal activity trail"),
    ("app_events", "user_id"): ("delete", "personal analytics events"),
    ("search_feedback", "user_id"): ("delete", "personal feedback"),
    ("feature_requests", "user_id"): ("delete", "personal feedback"),
    ("document_feedback", "user_id"): ("delete", "personal feedback"),
    ("message_feedback", "user_id"): ("delete", "personal feedback"),
    ("search_analytics", "user_id"): ("delete", "personal search queries"),
    ("search_topic_clicks", "user_id"): ("delete", "personal click history"),
    ("user_consent", "user_id"): ("delete", "personal consent record"),
    ("research_sessions", "user_id"): (
        "delete",
        "NO ACTION FK to auth.users: must go before the Auth user",
    ),
    ("messages", "user_id"): ("delete", "personal chat content"),
    ("chats", "user_id"): ("delete", "personal chat content"),
    ("collection_pairs", "user_id"): ("delete", "personal collections"),
    ("extraction_jobs", "user_id"): ("delete", "personal extraction jobs"),
    ("collections", "user_id"): ("delete", "personal collections"),
    ("saved_searches", "user_id"): ("delete", "personal saved searches"),
    ("schema_fields", "user_id"): ("delete", "fields of the user's own schemas"),
    ("extraction_schemas", "user_id"): ("delete", "the user's own schemas"),
    ("email_alert_subscriptions", "user_id"): ("delete", "personal subscriptions"),
    ("notifications", "user_id"): ("delete", "personal notifications"),
    ("blog_likes", "user_id"): ("delete", "personal reactions"),
    ("blog_bookmarks", "user_id"): ("delete", "personal bookmarks"),
    # Usage before keys: its (key_id, user_id) FK points at mcp_api_keys.
    # Erased with the account: invoice from it BEFORE processing an erasure
    # (docs/how-to/manage-mcp-plans.md); issued invoices live in accounting.
    ("mcp_usage_daily", "user_id"): ("delete", "personal MCP usage records"),
    ("mcp_user_plans", "user_id"): ("delete", "personal plan assignment"),
    ("mcp_api_keys", "user_id"): ("delete", "personal credentials"),
    ("profiles", "id"): ("delete", "the account profile"),
    ("blog_posts", "author_id"): (
        "keep",
        "published editorial content; authorship is detached (SET NULL)",
    ),
    ("publications", "user_id"): (
        "keep",
        "public research listing; the creator stamp is detached (SET NULL)",
    ),
    ("schema_versions", "user_id"): (
        "keep",
        "history of schemas that may belong to others; detached (SET NULL). "
        "Versions of the subject's own schemas cascade with extraction_schemas",
    ),
    ("data_deletion_requests", "user_id"): (
        "keep",
        "the erasure record itself, kept as evidence of compliance "
        "(GDPR Art. 5(2)); user_id is nulled by the FK",
    ),
}

# Columns that look like a user reference (user|owner|author|created_by|
# processed_by|email|shared_with) but are not inventory keys, each reviewed.
REVIEWED_ATTRIBUTION_COLUMNS: dict[tuple[str, str], str] = {
    ("audit_logs", "user_agent"): "browser string on a row that is deleted anyway",
    ("contact_submissions", "user_agent"): (
        "browser string; contact submissions have no account link"
    ),
    ("contact_submissions", "email"): (
        "no account link; handled by the contact flow, not account erasure"
    ),
    ("data_deletion_requests", "processed_by"): (
        "the admin who processed the request, not the subject"
    ),
    ("document_versions", "created_by"): (
        "free-text attribution on public judgment versions; no account link"
    ),
    ("schema_fields", "created_by"): (
        "free-text attribution; the subject's own rows are deleted via user_id"
    ),
    ("feature_requests", "user_email"): "column of a row that is deleted anyway",
    ("search_feedback", "user_email"): "column of a row that is deleted anyway",
    ("profiles", "email"): "column of a row that is deleted anyway",
    ("publications", "authors"): (
        "public author names of a publication, not an account reference"
    ),
    ("saved_searches", "shared_with"): (
        "recipients on the owner's saved search, which is deleted with the owner"
    ),
}

AUTH_USER_NOT_FOUND_CODE = "user_not_found"


class RetentionConfig:
    """
    Configuration for data retention periods.

    These retention periods are based on legal requirements (GDPR, tax law)
    and can be customized per data type.
    """

    # Retention periods in days
    AUDIT_LOGS = 2555  # 7 years (legal requirement)
    USER_DATA = 1095  # 3 years after last activity
    CHAT_HISTORY = 365  # 1 year (configurable by user)
    ANALYTICS_DATA = 730  # 2 years
    FEEDBACK_DATA = 1095  # 3 years
    TEMPORARY_ANALYSIS = 90  # 90 days
    SESSION_DATA = 30  # 30 days

    @staticmethod
    def get_retention_period(data_type: str) -> int:
        """
        Get retention period for a specific data type.

        Args:
            data_type: Type of data

        Returns:
            Retention period in days
        """
        mapping = {
            "audit_logs": RetentionConfig.AUDIT_LOGS,
            "user_data": RetentionConfig.USER_DATA,
            "chat_history": RetentionConfig.CHAT_HISTORY,
            "analytics": RetentionConfig.ANALYTICS_DATA,
            "feedback": RetentionConfig.FEEDBACK_DATA,
            "temporary_data": RetentionConfig.TEMPORARY_ANALYSIS,
            "session_data": RetentionConfig.SESSION_DATA,
        }
        return mapping.get(data_type, RetentionConfig.USER_DATA)


class RetentionService:
    """
    Service for managing data retention and cleanup operations.
    """

    @staticmethod
    async def archive_expired_audit_logs() -> dict[str, Any]:
        """
        Archive expired audit logs (mark for archival, don't delete).

        Audit logs are marked as archived but not deleted to maintain
        compliance with legal requirements. Actual deletion requires
        manual approval after archival.

        Returns:
            Dictionary with archival statistics
        """
        try:
            client = get_admin_supabase_client()

            # Call the database function to archive logs
            result = await asyncio.to_thread(
                client.rpc("archive_expired_audit_logs").execute
            )

            archived_count = result.data if result.data else 0

            logger.info(f"Archived {archived_count} expired audit logs")

            return {
                "status": "success",
                "archived_count": archived_count,
                "timestamp": datetime.now(UTC).isoformat(),
            }

        except Exception as e:
            logger.error(f"Failed to archive expired audit logs: {e}")
            return {
                "status": "failed",
                "error": str(e),
                "timestamp": datetime.now(UTC).isoformat(),
            }

    @staticmethod
    async def export_user_data(user_id: str, format: str = "json") -> dict[str, Any]:
        """
        Export all user data for GDPR compliance (right to data portability).

        Exports:
        - User consent records
        - Audit logs (sanitized)
        - Analytics events
        - Feedback submissions
        - Search queries

        Args:
            user_id: User identifier
            format: Export format ('json' or 'csv')

        Returns:
            Dictionary with exported data
        """
        try:
            client = get_admin_supabase_client()

            export_data = {
                "user_id": user_id,
                "export_date": datetime.now(UTC).isoformat(),
                "format": format,
            }

            # Export user consent
            consent_result = await asyncio.to_thread(
                client.table("user_consent")
                .select(
                    "user_id, professional_acknowledgment_accepted, "
                    "professional_acknowledgment_date, professional_acknowledgment_version, "
                    "terms_accepted, terms_accepted_date, terms_accepted_version, "
                    "privacy_policy_accepted, privacy_policy_accepted_date, "
                    "privacy_policy_accepted_version, data_processing_consent, "
                    "data_processing_consent_date, marketing_consent, "
                    "marketing_consent_date, created_at, updated_at"
                )
                .eq("user_id", user_id)
                .execute
            )
            export_data["consent"] = consent_result.data

            # Export audit logs (last 2 years for performance)
            two_years_ago = datetime.now(UTC) - timedelta(days=730)
            audit_result = await asyncio.to_thread(
                client.table("audit_logs")
                .select(
                    "id, action_type, created_at, resource_type, resource_id, session_id"
                )
                .eq("user_id", user_id)
                .gte("created_at", two_years_ago.isoformat())
                .execute
            )
            export_data["audit_logs"] = audit_result.data

            # Export analytics events
            events_result = await asyncio.to_thread(
                client.table("app_events")
                # `app_events` stores the payload in `properties`; alias it so
                # the export keeps its documented `event_data` key.
                .select(
                    "id, user_id, session_id, event_name, "
                    "event_data:properties, created_at"
                )
                .eq("user_id", user_id)
                .execute
            )
            export_data["events"] = events_result.data

            # Export search queries
            search_result = await asyncio.to_thread(
                client.table("search_analytics")
                # `search_analytics` has no `session_id` column.
                .select("id, user_id, query, created_at")
                .eq("user_id", user_id)
                .execute
            )
            export_data["search_queries"] = search_result.data

            # Export feedback
            feedback_result = await asyncio.to_thread(
                client.table("search_feedback")
                .select(
                    "id, user_id, document_id, search_query, rating, "
                    "reason, result_position, created_at"
                )
                .eq("user_id", user_id)
                .execute
            )
            export_data["feedback"] = feedback_result.data

            feature_feedback_result = await asyncio.to_thread(
                client.table("feature_requests")
                .select(
                    "id, user_id, feedback_type, feature_name, title, "
                    "description, priority, status, upvotes, created_at"
                )
                .eq("user_id", user_id)
                .execute
            )
            export_data["feature_requests"] = feature_feedback_result.data

            logger.info(f"Exported user data for user {user_id} (format: {format})")

            return {
                "status": "success",
                "data": export_data,
                "timestamp": datetime.now(UTC).isoformat(),
            }

        except Exception as e:
            logger.error(f"Failed to export user data for user {user_id}: {e}")
            raise

    @staticmethod
    async def request_data_deletion(
        user_id: str,
        request_type: str = "full_deletion",
        data_types: list[str] | None = None,
        reason: str | None = None,
    ) -> dict[str, Any]:
        """
        Create a data deletion request (GDPR right to erasure).

        This creates a deletion request that must be processed by an administrator.
        It does not immediately delete data to ensure proper review.

        Args:
            user_id: User identifier
            request_type: Type of deletion ('full_deletion', 'partial_deletion', 'anonymization')
            data_types: List of data types to delete (for partial deletion)
            reason: Reason for deletion request

        Returns:
            Dictionary with deletion request details
        """
        try:
            client = get_admin_supabase_client()

            # Default to all data types for full deletion
            if request_type == "full_deletion" and not data_types:
                data_types = [
                    "audit_logs",
                    "analytics",
                    "feedback",
                    "search_queries",
                    "user_consent",
                ]

            # Create deletion request
            deletion_request = {
                "user_id": user_id,
                "request_type": request_type,
                "data_types": data_types or [],
                "reason": reason,
                "status": "pending",
                "created_at": datetime.now(UTC).isoformat(),
            }

            result = await asyncio.to_thread(
                client.table("data_deletion_requests").insert(deletion_request).execute
            )

            if not result.data:
                logger.error(
                    f"Data deletion request insert returned no rows for user {user_id}"
                )
                raise HTTPException(
                    status_code=500,
                    detail="Failed to create data deletion request: no rows inserted.",
                )

            request_id = result.data[0].get("id")
            logger.info(
                f"Created data deletion request {request_id} for user {user_id} "
                f"(type: {request_type})"
            )

            return {
                "status": "success",
                "request_id": request_id,
                "message": "Data deletion request created. It will be processed within 30 days as required by GDPR.",
                "request_details": result.data[0],
                "timestamp": datetime.now(UTC).isoformat(),
            }

        except HTTPException:
            raise
        except Exception as e:
            logger.error(
                f"Failed to create data deletion request for user {user_id}: {e}"
            )
            raise

    @staticmethod
    async def process_deletion_request(
        request_id: str, processed_by: str
    ) -> dict[str, Any]:
        """
        Process a data deletion request (admin only).

        `full_deletion` erases every row in FULL_DELETION_INVENTORY and then
        the Supabase Auth account; `partial_deletion` and `anonymization` act
        on the stored `data_types` and never touch Auth.

        Args:
            request_id: Deletion request ID
            processed_by: Admin user processing the request

        Returns:
            Dictionary with processing results

        Raises:
            DeletionRequestNotFoundError: no such request.
            DeletionRequestAlreadyCompletedError: request already completed.
            SelfDeletionNotAllowedError: admin is the subject of the request.
        """
        client = get_admin_supabase_client()
        try:
            # Get the deletion request
            request_result = await asyncio.to_thread(
                client.table("data_deletion_requests")
                .select(
                    "id, user_id, request_type, data_types, status, deletion_summary"
                )
                .eq("id", request_id)
                .execute
            )

            if not request_result.data:
                raise DeletionRequestNotFoundError(
                    f"Deletion request {request_id} not found"
                )

            request = request_result.data[0]
            user_id = request["user_id"]
            request_type = request["request_type"]
            data_types = request["data_types"]

            if request.get("status") == "completed":
                raise DeletionRequestAlreadyCompletedError(
                    f"Deletion request {request_id} is already completed"
                )

            if request_type == "full_deletion":
                # user_id is nulled by the FK once the Auth user is gone, so a
                # retry reads the subject stored before the erasure started.
                stored = (request.get("deletion_summary") or {}).get("subject_user_id")
                subject = user_id or stored
                if not subject:
                    raise RuntimeError(
                        f"Deletion request {request_id}: unresolved subject "
                        "(no user_id and no stored subject_user_id)"
                    )
                if subject == processed_by:
                    raise SelfDeletionNotAllowedError(
                        "An admin cannot erase their own account"
                    )
            elif not data_types:
                # An empty list would "complete" without touching anything.
                # Fail loudly instead; the except below records it as failed.
                raise RuntimeError(
                    f"{request_type} request has no data_types; nothing to process"
                )
            elif user_id is None:
                # The FK nulls user_id once the account is erased; .eq on None
                # would match nothing and the request would read as processed.
                raise RuntimeError(
                    f"Deletion request {request_id}: subject account no longer "
                    f"exists, cannot run {request_type}"
                )

            # Update request status
            in_progress: dict[str, Any] = {
                "status": "in_progress",
                "started_at": datetime.now(UTC).isoformat(),
                "processed_by": processed_by,
            }
            if request_type == "full_deletion":
                in_progress["deletion_summary"] = {"subject_user_id": subject}
            await asyncio.to_thread(
                client.table("data_deletion_requests")
                .update(in_progress)
                .eq("id", request_id)
                .execute
            )

            deletion_summary: dict[str, Any] = {}
            sibling_ids: list[str] = []
            erased = False

            # Process deletion based on type
            if request_type == "full_deletion":
                # Collected while user_id still links; closed only after the
                # erasure succeeded.
                sibling_ids = await RetentionService._open_sibling_ids(
                    client, subject, request_id
                )
                deletion_summary.update(
                    await RetentionService._erase_owned_rows(client, subject)
                )
                deletion_summary["auth_user"] = await asyncio.to_thread(
                    RetentionService._delete_auth_user, client, subject
                )
                erased = True
                user_id = subject

            elif request_type == "anonymization":
                # Anonymize user data instead of deleting
                for data_type in data_types:
                    count = await RetentionService._anonymize_data(
                        client, user_id, data_type
                    )
                    deletion_summary[data_type] = f"anonymized {count} records"

            else:
                # Delete data (partial)
                for data_type in data_types:
                    count = await RetentionService._delete_data(
                        client, user_id, data_type
                    )
                    deletion_summary[data_type] = f"deleted {count} records"

            # Update request as completed. The summary replaces the in-progress
            # one, so no subject_user_id outlives the erasure.
            try:
                await asyncio.to_thread(
                    client.table("data_deletion_requests")
                    .update(
                        {
                            "status": "completed",
                            "completed_at": datetime.now(UTC).isoformat(),
                            "deletion_summary": deletion_summary,
                        }
                    )
                    .eq("id", request_id)
                    .execute
                )
            except Exception:
                if erased:
                    logger.error(
                        f"Deletion request {request_id}: erasure itself finished "
                        "(owned rows and Auth account are gone) but writing the "
                        "completed status failed; the request stays retryable "
                        "via its stored subject_user_id"
                    )
                raise

            if sibling_ids:
                await RetentionService._supersede_requests(
                    client, sibling_ids, request_id
                )

            logger.info(
                f"Processed deletion request {request_id} "
                f"(type: {request_type}, processed by: {processed_by})"
            )

            return {
                "status": "success",
                "request_id": request_id,
                "deletion_summary": deletion_summary,
                "timestamp": datetime.now(UTC).isoformat(),
            }

        except (
            DeletionRequestNotFoundError,
            DeletionRequestAlreadyCompletedError,
            SelfDeletionNotAllowedError,
        ):
            # Refused before anything ran: the request keeps its state.
            raise

        except Exception as e:
            logger.error(f"Failed to process deletion request {request_id}: {e}")

            # Update request as failed
            try:
                await asyncio.to_thread(
                    client.table("data_deletion_requests")
                    .update({"status": "failed", "error_message": str(e)})
                    .eq("id", request_id)
                    .execute
                )
            except Exception:
                logger.exception(
                    f"Could not record 'failed' status for deletion request "
                    f"{request_id}"
                )

            raise

    @staticmethod
    async def _open_sibling_ids(
        client: Client, subject: str, request_id: str
    ) -> list[str]:
        """Ids of the subject's other pending/failed requests.

        Must run while data_deletion_requests.user_id still links to the
        subject: once the Auth user is deleted the FK nulls it.
        """
        others = await asyncio.to_thread(
            client.table("data_deletion_requests")
            .select("id")
            .eq("user_id", subject)
            .neq("id", request_id)
            .in_("status", ["pending", "failed"])
            .execute
        )
        return [row["id"] for row in others.data or []]

    @staticmethod
    async def _supersede_requests(
        client: Client, ids: list[str], request_id: str
    ) -> None:
        """Close sibling requests by id; the finished erasure covers them.

        Best effort: the erasure is already done, so a failure here is logged
        and does not fail the primary request.
        """
        try:
            await asyncio.to_thread(
                client.table("data_deletion_requests")
                .update(
                    {
                        "status": "completed",
                        "completed_at": datetime.now(UTC).isoformat(),
                        "deletion_summary": {"superseded_by": request_id},
                    }
                )
                .in_("id", ids)
                .execute
            )
        except Exception:
            logger.exception(
                f"Deletion request {request_id} completed but superseding "
                f"siblings {ids} failed"
            )

    @staticmethod
    async def _erase_owned_rows(client: Client, user_id: str) -> dict[str, str]:
        """Delete the subject's rows from every "delete" inventory table.

        Any failure propagates, so the Auth user is never deleted while owned
        data remains.
        """
        summary: dict[str, str] = {}
        for (table, column), (action, _reason) in FULL_DELETION_INVENTORY.items():
            if action != "delete":
                continue
            result = await asyncio.to_thread(
                client.table(table).delete().eq(column, user_id).execute
            )
            count = len(result.data) if result.data else 0
            summary[table] = f"deleted {count} records"
            logger.info(f"Deleted {count} records from {table} for user {user_id}")
        return summary

    @staticmethod
    def _delete_auth_user(client: Client, user_id: str) -> str:
        """Hard-delete the Auth account; "user not found" means already gone."""
        try:
            client.auth.admin.delete_user(user_id, should_soft_delete=False)
        except AuthApiError as e:
            if e.code == AUTH_USER_NOT_FOUND_CODE or e.status == 404:
                logger.info(f"Auth user {user_id} already deleted")
                return "already deleted"
            raise RuntimeError(f"Auth user deletion failed: {e}") from e
        except Exception as e:
            raise RuntimeError(f"Auth user deletion failed: {e}") from e
        return "deleted"

    @staticmethod
    async def _delete_data(client: Client, user_id: str, data_type: str) -> int:
        """
        Delete specific data type for a user.

        Args:
            client: Supabase client
            user_id: User identifier
            data_type: Type of data to delete

        Returns:
            Number of records deleted
        """
        # Keys are the logical data types accepted by the API; values are the
        # physical table names.
        table_mapping = {
            "audit_logs": "audit_logs",
            "analytics": "app_events",
            "feedback": ["search_feedback", "feature_requests"],
            "search_queries": "search_analytics",
            "user_consent": "user_consent",
        }

        table_names = table_mapping.get(data_type)
        if not table_names:
            logger.warning(f"Unknown data type for deletion: {data_type}")
            return 0

        if isinstance(table_names, str):
            table_names = [table_names]

        total_deleted = 0
        for table_name in table_names:
            result = await asyncio.to_thread(
                client.table(table_name).delete().eq("user_id", user_id).execute
            )
            count = len(result.data) if result.data else 0
            total_deleted += count
            logger.info(f"Deleted {count} records from {table_name} for user {user_id}")

        return total_deleted

    @staticmethod
    async def _anonymize_data(client: Client, user_id: str, data_type: str) -> int:
        """
        Anonymize specific data type for a user.

        Args:
            client: Supabase client
            user_id: User identifier
            data_type: Type of data to anonymize

        Returns:
            Number of records anonymized
        """
        # Use a one-way hash so the anonymized ID cannot be reversed to the original
        anonymized_id = hashlib.sha256(user_id.encode()).hexdigest()[:16]

        # Keys are the logical data types accepted by the API; values are the
        # physical table names.
        table_mapping = {
            "audit_logs": "audit_logs",
            "analytics": "app_events",
            "feedback": ["search_feedback", "feature_requests"],
            "search_queries": "search_analytics",
        }

        # PII fields to scrub per table (beyond user_id replacement).
        # Keyed by physical table name. `search_analytics` has no
        # `ip_address` / `user_agent` columns, so only the query text and the
        # guest cookie id are scrubbed there.
        pii_scrub_fields: dict[str, dict[str, Any]] = {
            "audit_logs": {
                "ip_address": None,
                "user_agent": None,
            },
            "search_analytics": {
                "query": "[REDACTED]",
                "guest_session_id": None,
            },
        }

        table_names = table_mapping.get(data_type)
        if not table_names:
            logger.warning(f"Unknown data type for anonymization: {data_type}")
            return 0

        if isinstance(table_names, str):
            table_names = [table_names]

        total_anonymized = 0
        for table_name in table_names:
            # Build the update payload: always replace user_id, plus any PII scrub fields
            update_payload: dict[str, Any] = {"user_id": anonymized_id}
            if table_name in pii_scrub_fields:
                update_payload.update(pii_scrub_fields[table_name])

            result = await asyncio.to_thread(
                client.table(table_name)
                .update(update_payload)
                .eq("user_id", user_id)
                .execute
            )

            count = len(result.data) if result.data else 0
            total_anonymized += count
            logger.info(
                f"Anonymized {count} records in {table_name} for user {user_id}"
            )

        return total_anonymized


logger.info("Retention service module initialized")
