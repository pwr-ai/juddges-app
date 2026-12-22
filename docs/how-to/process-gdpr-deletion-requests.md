# Process GDPR deletion requests

Users can ask for their data to be deleted or anonymized from
**Settings → Data & Privacy**. A request is only recorded on submit; nothing is
deleted until an administrator processes it. The user is told in writing that
this happens within 30 days, so the queue has to be worked.

## What a request does

| Type | Effect |
|---|---|
| `full_deletion` | Erases the account: every row the user owns (see below), then the Supabase Auth user (hard delete). Stored `data_types` are ignored, so older queued requests get the same full erasure. |
| `anonymization` | Keeps the rows but replaces `user_id` with a one-way hash; clears `ip_address`/`user_agent` on `audit_logs`; redacts the query text in `search_analytics`. `user_consent` is not anonymizable. |
| `partial_deletion` | Deletes only the data types the user selected. |

## What `full_deletion` erases

The inventory is `FULL_DELETION_INVENTORY` in
`backend/app/services/retention_service.py`. Rows are deleted explicitly, in
that order, before the Auth user is deleted:

- Deleted: `audit_logs`, `app_events`, `search_feedback`, `feature_requests`,
  `search_analytics`, `search_topic_clicks`, `user_consent`, `research_sessions`,
  `messages`, `chats`, `collection_pairs`, `extraction_jobs`, `collections`,
  `saved_searches`, `schema_fields`, `extraction_schemas`,
  `email_alert_subscriptions`, `notifications`, `blog_likes`, `blog_bookmarks`,
  `mcp_usage_daily`, `mcp_user_plans`, `mcp_api_keys`, `profiles`.
  MCP usage is erased with the account: if the user is on a paid MCP plan, run
  the invoice report in [Manage MCP plans and usage](manage-mcp-plans.md)
  before processing the request.
- Kept, user reference set to NULL by the FK when the Auth user goes:
  `blog_posts.author_id`, `publications.user_id`, `schema_versions.user_id`.
  Published content stays, without attribution.
- Kept as the receipt: the `data_deletion_requests` row itself. Its `user_id`
  becomes NULL and `deletion_summary` lists the per-table counts and `auth_user`.

A DB contract test fails when a migration adds a user-linked column that is not
in the inventory. Out of scope: Langfuse traces, Sentry events, Redis keys.

## Retry and guards

- Failure at any step marks the request `failed`; **Process** retries it. The
  Auth user is deleted only after every owned table was erased. If the Auth
  user is already gone ("user not found"), that counts as success.
- While a request runs, `deletion_summary.subject_user_id` stores the subject,
  because the FK nulls `user_id` once the Auth user is deleted. The final write
  replaces it.
- The subject's other `pending`/`failed` requests are closed as `completed`
  with `{"superseded_by": "<id>"}`.
- Processing a `completed` request returns **409**. An admin processing a
  request about their own account gets **400**. An unknown id gets **404**.
  Anything else is **500** with the cause in `error_message` and the log.

## Operator flow

1. Sign in as an admin and open **Admin → Data deletion** (`/admin/data-deletion`).
   The page lists pending requests, oldest first. The status filter also shows
   `in_progress`, `failed`, `completed` or all.
2. Press **Process** on a request and confirm. This calls
   `POST /api/admin/data-deletion-requests/{request_id}/process`, which runs
   `RetentionService.process_deletion_request`. It is irreversible.
3. The row becomes `completed`, or `failed` if the processor raised. A `failed`
   request keeps its **Process** button so it can be retried; the cause is in
   `data_deletion_requests.error_message` and the backend log, and is not shown
   to the subject.
4. Each processing is written to the audit trail as `admin_data_deletion_processed`.

The requester sees the status (pending, in progress, completed, failed) in
their own list on the same settings page. No email is sent.

## API

| Endpoint | Caller | Purpose |
|---|---|---|
| `POST /api/legal/data-deletion` | signed-in user | Record a request. |
| `GET /api/legal/data-deletion-requests` | signed-in user | The caller's own requests: `id`, `request_type`, `data_types`, `status`, `created_at`, `completed_at`. |
| `GET /api/admin/data-deletion-requests?status=` | admin | Queue, oldest first. |
| `POST /api/admin/data-deletion-requests/{id}/process` | admin | Carry out one request. |

The browser reaches these through Next.js routes (`/api/legal/data-deletion`,
`/api/admin/data-deletion-requests`) that add the backend key.

Tests: `backend/tests/app/test_data_deletion_flow.py` runs submit, process and
"data gone" against an in-memory Supabase stand-in.
