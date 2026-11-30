# Process GDPR deletion requests

Users can ask for their data to be deleted or anonymized from
**Settings → Data & Privacy**. A request is only recorded on submit; nothing is
deleted until an administrator processes it. The user is told in writing that
this happens within 30 days, so the queue has to be worked.

## What a request does

| Type | Effect |
|---|---|
| `full_deletion` | Deletes the user's rows in `audit_logs`, `app_events`, `search_feedback`, `feature_requests`, `search_analytics` and `user_consent`. |
| `anonymization` | Keeps the rows but replaces `user_id` with a one-way hash; clears `ip_address`/`user_agent` on `audit_logs`; redacts the query text in `search_analytics`. `user_consent` is not anonymizable. |
| `partial_deletion` | Deletes only the data types the user selected. |

It does **not** delete the Supabase Auth account, collections, saved schemas,
MCP keys or digest subscriptions. The settings page says so; the account itself
has to be removed separately.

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
