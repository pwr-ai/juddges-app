"""Database operations for collections management."""

import asyncio
from typing import Any

from fastapi import HTTPException
from loguru import logger
from supabase import PostgrestAPIError, StorageException

from ._base import SupabaseClientMixin

# Sentinel for partial-update fields the caller chose not to touch.
# `None` means "explicitly clear"; UNSET means "leave the field alone".
UNSET: Any = object()

# ---------------------------------------------------------------------------
# Column projection constants
# ---------------------------------------------------------------------------
_COLLECTIONS_COLS = "id, user_id, name, description, created_at, updated_at"
_COLLECTION_JUDGMENT_EXISTS_COLS = "collection_id, judgment_id"


class CollectionsDB(SupabaseClientMixin):
    """Database operations for collections management."""

    def __init__(self):
        self._init_client("CollectionsDB")

    async def get_user_collections(self, user_id: str) -> list[dict[str, Any]]:
        try:
            # First get all collections for the user
            response = (
                self.client.table("collections")
                .select(_COLLECTIONS_COLS)
                .eq("user_id", user_id)
                .order("created_at", desc=True)
                .execute()
            )

            if not response.data:
                return []

            collections = response.data
            collection_ids = [c["id"] for c in collections]

            # Batch-fetch all judgments for all collections in a single query
            all_docs: list[dict[str, Any]] = []
            page_size = 1000
            offset = 0

            while True:
                docs_response = (
                    self.client.table("collection_judgments")
                    .select("collection_id, judgment_id")
                    .in_("collection_id", collection_ids)
                    .range(offset, offset + page_size - 1)
                    .execute()
                )

                if not docs_response.data:
                    break

                all_docs.extend(docs_response.data)

                if len(docs_response.data) < page_size:
                    break

                offset += page_size

            # Group judgments by collection_id in Python
            docs_by_collection: dict[str, list[dict[str, Any]]] = {c["id"]: [] for c in collections}
            for doc in all_docs:
                cid = doc["collection_id"]
                if cid in docs_by_collection:
                    docs_by_collection[cid].append({"judgment_id": doc["judgment_id"]})

            for collection in collections:
                docs = docs_by_collection[collection["id"]]
                collection["collection_judgments"] = docs
                collection["document_count"] = len(docs)

            return collections
        except (PostgrestAPIError, StorageException) as e:
            logger.exception(f"Error getting user collections: {e}")
            return []

    async def find_collection(
        self, collection_id: str, user_id: str, limit: int | None = None, offset: int = 0
    ) -> dict[str, Any] | None:
        try:
            # First get the collection
            response = (
                self.client.table("collections")
                .select(_COLLECTIONS_COLS)
                .eq("id", collection_id)
                .eq("user_id", user_id)
                .execute()
            )

            if not response.data:
                return None

            collection = response.data[0]

            # Get total judgment count first
            count_response = (
                self.client.table("collection_judgments")
                .select("judgment_id", count="exact")
                .eq("collection_id", collection_id)
                .execute()
            )
            total_count = count_response.count if count_response.count is not None else len(count_response.data or [])
            collection["document_count"] = total_count

            # Fetch judgment IDs with pagination and sorting (newest first)
            if limit is not None:
                # Paginated fetch
                docs_response = (
                    self.client.table("collection_judgments")
                    .select("judgment_id, created_at")
                    .eq("collection_id", collection_id)
                    .order("created_at", desc=True)
                    .range(offset, offset + limit - 1)
                    .execute()
                )
                all_documents = docs_response.data or []
            else:
                # Fetch all judgments with pagination (for large collections)
                all_documents = []
                page_size = 1000
                current_offset = 0

                while True:
                    docs_response = (
                        self.client.table("collection_judgments")
                        .select("judgment_id, created_at")
                        .eq("collection_id", collection_id)
                        .order("created_at", desc=True)
                        .range(current_offset, current_offset + page_size - 1)
                        .execute()
                    )

                    if not docs_response.data:
                        break

                    all_documents.extend(docs_response.data)

                    if len(docs_response.data) < page_size:
                        break

                    current_offset += page_size

            collection["collection_judgments"] = all_documents
            return collection
        except (PostgrestAPIError, StorageException) as e:
            logger.exception(f"Error finding collection: {e}")
            return None

    async def get_owned_collection_ids(self, user_id: str, collection_ids: list[str]) -> set[str]:
        """Return the subset of `collection_ids` owned by `user_id`.

        Errors propagate (PostgrestAPIError/StorageException/httpx.HTTPError):
        the caller must tell "DB down" from "not owned".

        Each 100-id chunk runs in a worker thread (the supabase client is
        sync). Stops at the first chunk that misses an id: the returned set
        is then partial, which is enough for the caller's subset check to fail.
        """
        unique_ids = list(dict.fromkeys(collection_ids))
        owned: set[str] = set()
        for start in range(0, len(unique_ids), 100):
            chunk = unique_ids[start : start + 100]
            response = await asyncio.to_thread(
                lambda chunk=chunk: (
                    self.client.table("collections").select("id").in_("id", chunk).eq("user_id", user_id).execute()
                )
            )
            found = {row["id"] for row in response.data or []}
            owned |= found
            if not set(chunk) <= found:
                break
        return owned

    async def create_collection(self, user_id: str, name: str, description: str | None = None) -> dict[str, Any]:
        try:
            data = {"user_id": user_id, "name": name}
            if description:
                data["description"] = description

            response = self.client.table("collections").insert(data).execute()

            if not response.data:
                logger.error("create_collection returned no row for user {}", user_id)
                raise HTTPException(status_code=500, detail="Failed to create collection")
            return response.data[0]
        except HTTPException:
            raise
        except (PostgrestAPIError, StorageException) as e:
            self._handle_error("create_collection", e)
            return {}

    async def update_collection(
        self,
        collection_id: str,
        user_id: str,
        name: str,
        description: Any = UNSET,
    ) -> dict[str, Any]:
        try:
            update_payload: dict[str, Any] = {"name": name}
            if description is not UNSET:
                update_payload["description"] = description
            response = (
                self.client.table("collections")
                .update(update_payload)
                .eq("id", collection_id)
                .eq("user_id", user_id)
                .execute()
            )

            if not response.data:
                raise HTTPException(status_code=404, detail="Collection not found")

            return response.data[0]
        except HTTPException:
            raise
        except (PostgrestAPIError, StorageException) as e:
            self._handle_error("update_collection", e)
            return {}

    async def delete_collection(self, collection_id: str, user_id: str) -> bool:
        """Delete a collection. Join rows on `collection_judgments` cascade.

        The ON DELETE CASCADE FK on `collection_judgments.collection_id` handles
        join-row removal — a manual unscoped pre-delete would let a non-owner
        wipe another user's join rows even when the owner-scoped collections
        delete then no-ops.
        """
        try:
            response = (
                self.client.table("collections").delete().eq("id", collection_id).eq("user_id", user_id).execute()
            )
            return bool(response.data)
        except (PostgrestAPIError, StorageException) as e:
            logger.exception(f"Error deleting collection: {e}")
            return False

    async def add_document(self, collection_id: str, judgment_id: str, user_id: str) -> bool:
        """Add a judgment to a collection."""
        collection = await self.find_collection(collection_id, user_id)
        if not collection:
            raise HTTPException(status_code=404, detail="Collection not found")

        try:
            existing = (
                self.client.table("collection_judgments")
                .select(_COLLECTION_JUDGMENT_EXISTS_COLS)
                .eq("collection_id", collection_id)
                .eq("judgment_id", judgment_id)
                .execute()
            )

            if existing.data:
                logger.info(f"Judgment {judgment_id} already in collection {collection_id}")
                return True

            self.client.table("collection_judgments").insert(
                {"collection_id": collection_id, "judgment_id": judgment_id}
            ).execute()

            logger.info(f"Added judgment {judgment_id} to collection {collection_id}")
            return True

        except (PostgrestAPIError, StorageException) as e:
            error_msg = str(e).lower()
            if "duplicate" in error_msg or "already exists" in error_msg:
                return True

            logger.exception(f"Error adding judgment to collection: {e}")
            raise HTTPException(status_code=500, detail=f"Failed to add judgment: {e!s}")

    async def bulk_add_documents(self, collection_id: str, judgment_ids: list[str], user_id: str) -> dict[str, Any]:
        """Add multiple judgments to a collection in a single upsert.

        Verifies collection ownership once (not per document), then performs
        a multi-row upsert against ``collection_judgments`` with duplicate
        rows silently ignored.

        Returns a dict with keys ``added`` (list[str]) and ``failed``
        (list[dict] with ``document_id`` and ``error`` keys).
        """
        # Ownership check — done once for the whole batch.
        collection = await self.find_collection(collection_id, user_id)
        if not collection:
            raise HTTPException(status_code=404, detail="Collection not found")

        if not judgment_ids:
            return {"added": [], "failed": []}

        rows = [{"collection_id": collection_id, "judgment_id": jid} for jid in judgment_ids]

        try:
            self.client.table("collection_judgments").upsert(
                rows,
                on_conflict="collection_id,judgment_id",
                ignore_duplicates=True,
            ).execute()

            logger.info(f"Bulk-added {len(judgment_ids)} judgments to collection {collection_id}")
            return {"added": list(judgment_ids), "failed": []}

        except (PostgrestAPIError, StorageException) as e:
            logger.exception(f"Bulk upsert failed for collection {collection_id}: {e}")
            raise HTTPException(
                status_code=500,
                detail=f"Failed to bulk-add judgments: {e!s}",
            )

    async def remove_document(self, collection_id: str, judgment_id: str, user_id: str) -> bool:
        collection = await self.find_collection(collection_id, user_id)
        if not collection:
            raise HTTPException(status_code=404, detail="Collection not found")

        try:
            (
                self.client.table("collection_judgments")
                .delete()
                .eq("collection_id", collection_id)
                .eq("judgment_id", judgment_id)
                .execute()
            )

            logger.info(f"Removed judgment {judgment_id} from collection {collection_id}")
            return True

        except (PostgrestAPIError, StorageException) as e:
            logger.exception(f"Error removing judgment from collection: {e}")
            raise HTTPException(status_code=500, detail=f"Failed to remove judgment: {e!s}")

    async def get_collection_documents(self, collection_id: str, user_id: str) -> list[dict[str, Any]]:
        """Get all judgments in a collection owned by `user_id`.

        Returns 404 (collection-not-found) for any caller who is not the owner —
        we treat existence and ownership identically so non-owners can't probe
        for collection IDs.
        """
        try:
            collection_check = (
                self.client.table("collections").select("id").eq("id", collection_id).eq("user_id", user_id).execute()
            )

            if not collection_check.data:
                raise HTTPException(status_code=404, detail="Collection not found")
        except HTTPException:
            raise
        except (PostgrestAPIError, StorageException) as e:
            logger.exception(f"Error checking collection existence: {e}")
            raise HTTPException(status_code=500, detail=f"Failed to check collection: {e!s}")

        try:
            response = (
                self.client.table("collection_judgments")
                .select("judgment_id")
                .eq("collection_id", collection_id)
                .execute()
            )

            if not response.data:
                return []

            # Frontend expects `document_id` keys on the response — translate at the boundary.
            documents = []
            for item in response.data:
                judgment_id = item.get("judgment_id")
                if judgment_id:
                    documents.append(
                        {
                            "id": judgment_id,
                            "document_id": judgment_id,
                        }
                    )

            logger.info(f"Retrieved {len(documents)} judgments from collection {collection_id}")
            return documents

        except (PostgrestAPIError, StorageException) as e:
            logger.exception(f"Error getting collection judgments: {e}")
            raise HTTPException(status_code=500, detail=f"Failed to get documents: {e!s}")


# ---------------------------------------------------------------------------
# Singleton management
# ---------------------------------------------------------------------------
_collections_db: CollectionsDB | None = None


def get_collections_db() -> CollectionsDB:
    global _collections_db
    if _collections_db is None:
        try:
            _collections_db = CollectionsDB()
        except ValueError as e:
            logger.error(f"Collections database not configured: {e}")
            raise HTTPException(status_code=500, detail=f"Database configuration error: {e!s}")
    return _collections_db


def reset_collections_db():
    global _collections_db
    if _collections_db is not None:
        # Properly close the client connection
        try:
            if hasattr(_collections_db.client, "close"):
                _collections_db.client.close()
        except (PostgrestAPIError, StorageException) as e:
            logger.warning(f"Error closing Supabase client: {e}")
    _collections_db = None


__all__ = [
    "CollectionsDB",
    "get_collections_db",
    "reset_collections_db",
]
