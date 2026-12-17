# Manage MCP plans and usage

MCP access is sold by invoice. There is no payment flow: the operator puts an account on a plan by hand in the database, and invoices from the usage the backend records. This guide covers assigning plans, changing limits, and reading usage for an invoice.

Everything here runs as the service role (Supabase SQL editor, or `psql` with the service-role connection). The three tables are invisible to `anon` and `authenticated`.

| Table | Holds |
|---|---|
| `mcp_plans` | One row per plan: `code`, `name`, `daily_call_limit`, `monthly_call_limit` (`NULL` = unlimited). |
| `mcp_user_plans` | The plan each account is on (`user_id`, `plan_code`, `notes`). No row means `free`. |
| `mcp_usage_daily` | `calls` and `errors` per (`user_id`, `key_id`, UTC `day`, `tool`). |

Limits are per **account**, shared by all its keys, and counted per tool call. Days and months are UTC. For what a client sees, see [Plan quotas](../reference/mcp-tools.md#plan-quotas).

## Before the first sale: set the real limits

Migration `20261216000001_create_mcp_plans_and_usage.sql` seeds three plans with **placeholder** limits so the default is bounded from day one. They are not a commercial decision. Their names end in "(placeholder limits)" until you change them:

| Code | Daily | Monthly |
|---|---|---|
| `free` | 100 | 1000 |
| `pro` | 2000 | 40000 |
| `enterprise` | unlimited | unlimited |

Set the real numbers and names:

```sql
UPDATE public.mcp_plans
SET    name = 'Pro', daily_call_limit = 5000, monthly_call_limit = 100000, updated_at = now()
WHERE  code = 'pro';
```

Re-running the migration never overwrites limits you set.

## Put an account on a plan

Find the user id from the email, then upsert the assignment:

```sql
INSERT INTO public.mcp_user_plans (user_id, plan_code, notes)
SELECT id, 'pro', 'Invoice 2026/12/007, valid to 2027-12-31'
FROM   auth.users
WHERE  email = 'counsel@lawfirm.example'
ON CONFLICT (user_id) DO UPDATE
SET    plan_code = EXCLUDED.plan_code,
       notes     = EXCLUDED.notes,
       updated_at = now();
```

Back to free: `DELETE FROM public.mcp_user_plans WHERE user_id = '<uuid>';` (or set `plan_code = 'free'`).

A custom deal is a new plan row:

```sql
INSERT INTO public.mcp_plans (code, name, daily_call_limit, monthly_call_limit)
VALUES ('lawfirm-acme', 'Acme LLP (custom)', 20000, NULL);
```

`plan_code` must exist in `mcp_plans`, and a plan that is still assigned cannot be deleted.

**When it takes effect.** The backend caches each user's plan for `MCP_PLAN_CACHE_SECONDS` (default 60) per worker, so a change applies within a minute. Raising a limit lifts a block at once (after the cache): calls already counted today stay counted, but the counter is now compared with the new limit.

## Check who is on what

```sql
SELECT u.email, COALESCE(up.plan_code, 'free') AS plan, up.notes, up.updated_at
FROM   auth.users u
JOIN   public.mcp_api_keys k ON k.user_id = u.id
LEFT JOIN public.mcp_user_plans up ON up.user_id = u.id
GROUP  BY u.email, up.plan_code, up.notes, up.updated_at
ORDER  BY plan, u.email;
```

`SELECT * FROM public.mcp_effective_plan('<uuid>');` returns exactly what the backend enforces for one user.

## Monthly invoice report

One row per account and plan for a calendar month. `calls - errors` is the billable count: errors are bad input, scope denials, over-quota rejections and server errors.

```sql
-- Set the month to invoice (first day, UTC).
WITH params AS (SELECT DATE '2026-12-01' AS month_start)
SELECT u.email,
       u.id                                   AS user_id,
       COALESCE(up.plan_code, 'free')         AS plan,
       up.notes                               AS contract,
       sum(d.calls)                           AS calls,
       sum(d.errors)                          AS errors,
       sum(d.calls - d.errors)                AS billable_calls,
       count(DISTINCT d.key_id)               AS keys_used,
       count(DISTINCT d.day)                  AS active_days
FROM   params p
JOIN   public.mcp_usage_daily d
       ON d.day >= p.month_start
      AND d.day <  (p.month_start + INTERVAL '1 month')::date
JOIN   auth.users u ON u.id = d.user_id
LEFT JOIN public.mcp_user_plans up ON up.user_id = d.user_id
GROUP  BY u.email, u.id, up.plan_code, up.notes
ORDER  BY billable_calls DESC;
```

The plan column is the plan **now**, not during the month: if you changed someone's plan mid-month, note it on the invoice. Per-key detail for one customer, e.g. to attach to the invoice:

```sql
SELECT d.day, k.prefix, k.name, d.tool, d.calls, d.errors
FROM   public.mcp_usage_daily d
JOIN   public.mcp_api_keys k ON k.id = d.key_id
WHERE  d.user_id = '<uuid>'
  AND  d.day >= DATE '2026-12-01' AND d.day < DATE '2027-01-01'
ORDER  BY d.day, k.prefix, d.tool;
```

Run the report a few minutes into the new month: each worker writes its buffered rows at most every `MCP_USAGE_FLUSH_SECONDS` (default 30 s) and on shutdown.

**Account deletion erases usage.** A GDPR full deletion removes the user's `mcp_usage_daily` and `mcp_user_plans` rows along with the account. Run the invoice report for a paying customer **before** processing their deletion request; issued invoices live in accounting, not here. See [Process GDPR deletion requests](process-gdpr-deletion-requests.md).

## How enforcement and records relate

Two independent counts of the same calls:

- **Redis counters** (`mcp:quota:<user>:d:<YYYYMMDD>` and `:m:<YYYYMM>`, in Redis DB `MCP_QUOTA_REDIS_DB`, default 1) decide quotas. One Lua script checks both limits and increments both counters atomically, so concurrent calls across workers cannot overshoot, and a rejected call is not counted. Keys expire on their own (2 days / 32 days).
- **`mcp_usage_daily`** is the record for invoicing. It also counts rejected calls (as errors).

They are never synced, and they can differ:

| Situation | Redis | Rollup |
|---|---|---|
| Over-quota call | not counted | counted, as an error |
| Redis down or not configured | not counted (calls served unmetered, warning logged) | counted |
| Postgres down | counted | buffered in memory and retried on the next flush (up to 20 000 pending rows per worker; beyond that rows are dropped with an error log) |
| Worker crash | counted | the worker's unflushed window (up to 30 s) is lost |
| Redis flushed or restarted | counters restart at 0, so the account gets a fresh allowance for the rest of the window | unaffected |

Invoice from the rollup. Use the Redis counters only to explain why someone was blocked; `GET /mcp/usage` shows them (`counter_source: "redis"`).

**Failure policy: fail open.** If Redis or the plan lookup fails, calls are served without a quota and the backend logs `MCP quota counter unavailable, serving unmetered` (or `MCP plan lookup failed, quotas fail open`) at most once a minute. Blocking paying customers because a counter store blinked is worse than a few unmetered calls; the per-key rate limit (`MCP_RATE_LIMIT`) still bounds abuse, and the rollup still records every call. If the `free` row is missing from `mcp_plans`, everyone without an assignment is unmetered and an error is logged: do not delete it.

## Settings

| Variable | Default | Effect |
|---|---|---|
| `MCP_QUOTAS_ENABLED` | `true` | `false` serves every call unmetered (incident switch). Usage is still recorded. |
| `MCP_PLAN_CACHE_SECONDS` | `60` | Per-worker plan cache; `0` reads the plan on every call. |
| `MCP_USAGE_FLUSH_SECONDS` | `30` | Max seconds between rollup writes per worker. |
| `MCP_QUOTA_REDIS_DB` | `1` | Redis database for the counters (`REDIS_HOST` / `REDIS_PORT` / `REDIS_AUTH` as for the rest of the backend). |
| `MCP_UPGRADE_CONTACT` | `<NEXT_PUBLIC_SITE_URL>/contact` | Where the over-quota message tells users to go. |

Quotas are not enforced when `REDIS_HOST` is unset.

To see the counters for a user: `redis-cli -n 1 MGET mcp:quota:<uuid>:d:20261215 mcp:quota:<uuid>:m:202612`. To give someone a fresh allowance today without changing their plan: `redis-cli -n 1 DEL mcp:quota:<uuid>:d:20261215`.
