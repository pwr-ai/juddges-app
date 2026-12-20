# Guest access

What a signed-out visitor can do, and the limits that apply.

Introduced by issue #510. Before it, `/search`, `/chat`, `/documents/*` and
`/history` all returned `307 → /auth/login`, so a visitor could not see a single
judgment without creating an account and confirming an email.

## What is open

The corpus is public court rulings, so reading it requires no identity.

| Surface | Anonymous | Notes |
|---|---|---|
| `/` landing, `/about`, `/blog`, … | yes | unchanged |
| `/changelog`, `/changelog/<version>`, `/changelog/feed.xml` | yes | release notes are public product information (#578) |
| `/status` | yes | data comes from `GET /api/health/status`, the BFF that adds the backend API key server-side |
| `/search` | yes | curated engine only (text and hybrid modes); metered, see below. The full-corpus engine is locked for guests |
| `/documents/<id>` | yes | full judgment detail page |
| `GET /api/search/documents` | yes | the metered endpoint |
| `GET /api/search/suggest`, `/autocomplete` | yes | typeahead |
| `GET /api/documents/<id>/{metadata,similar,html}` | yes | what the detail page fetches |
| `POST /api/events` | yes | so guest activity is attributable |

## What stays behind auth

Anything that carries identity or spends real money per call:

- Collections, saved searches, `/history`, extraction, schemas, `/chat`
- `/search/extractions` — note `/search` is allowlisted **exactly**, so this
  deeper path is unaffected
- Semantic chunk search (`POST /api/documents/search`, `/api/documents/batch`)
- `GET /api/search/analytics/history`, `GET /api/search/topics/my-clicks`
- The full-corpus engine (#867): `POST /api/search/v2`,
  `GET /api/search/v2/judgments/<id>` and the `/judgments/full/<id>` page

The single source of truth is `isPublicRequest()` in
`frontend/lib/supabase/public-route-policy.ts`. Adding a route to that
allowlist is the whole act of making it public — every gate downstream reads
from it.

## The anonymous search limit

Two independent limits sit on `GET /api/search/documents`. They answer
different questions and neither replaces the other:

| Limit | Keyed on | Purpose | Returns |
|---|---|---|---|
| Guest allowance | `guest_session_id` cookie | product nudge toward sign-up | `429` with a JSON `detail` carrying `upgrade_url` |
| Per-IP limiter | client address (`app/rate_limiter.py`) | backstop against scripted abuse | `429` with slowapi's plain `Rate limit exceeded` |

### The guest allowance

**5 free searches per guest session, over 24 hours.** A nudge appears with 2
left; the 6th search returns `429`.

| Constant | Value | Defined in |
|---|---|---|
| `GUEST_SEARCH_LIMIT` | 5 | `backend/app/guest_sessions.py` |
| `SESSION_EXPIRY_HOURS` | 24 | `backend/app/guest_sessions.py` |
| `UPGRADE_WARNING_THRESHOLD` | 2 | `backend/app/guest_sessions.py` |

### How it is counted

The counter is authoritative on the backend, in Redis (`db=1`), keyed by an
HttpOnly `guest_session_id` cookie:

1. `GET /api/search/documents` reaches the Next.js BFF, which forwards the
   visitor's `guest_session_id` cookie to the backend.
2. The backend resolves or mints a session, and refuses with `429` if the
   allowance is spent — **before** touching Meilisearch.
3. On a successful search it charges one, then returns
   `X-Guest-Session-Id`, `X-Guest-Search-Limit` and
   `X-Guest-Searches-Remaining`.
4. The BFF re-issues the session as an HttpOnly cookie on the app's own origin
   (the backend's own `Set-Cookie` is for a different host and would be
   dropped) and passes the counts through for the sign-up prompt.

A search is charged only after one returns, so a Meilisearch failure never
costs the visitor part of their allowance.

### What it is not

This is friction, not an access-control boundary. It is keyed on a cookie the
visitor can clear, and clearing it grants a fresh allowance. That is accepted:
the data behind it is public either way. It is the per-IP limiter below, not
this counter, that stands between the corpus and a script.

### The per-IP limiter

`GET /api/search/documents` carries `@limiter.limit(SEARCH_DOCUMENTS_RATE_LIMIT)`
— **60 requests per minute** by default, overridable with the
`SEARCH_DOCUMENTS_RATE_LIMIT` env var. It applies to every caller, signed in or
not, and it is checked before the guest allowance.

This was **not** true before issue #565. `DEFAULT_RATE_LIMITS`
(`100/minute, 1000/hour`) in `backend/app/rate_limiter.py` reads like a global
floor, but slowapi only applies default limits through `SlowAPIMiddleware`,
which was not registered at the time. Between #561 and #565, `documents_search`
therefore had no limit at all. **Adding a route to the public allowlist does not
give it a rate limit; the `@limiter.limit` decorator does.**

`SlowAPIMiddleware` is registered now, but on the pinned FastAPI it only matches
routes registered directly on `app` (LangServe chains, `/docs`); every
`include_router`-mounted route is invisible to it (#574). Those routes are
covered by the app-wide `enforce_default_rate_limits` dependency, which charges
`DEFAULT_RATE_LIMITS` after routing, skips routes the middleware already charged,
routes with their own `@limiter.limit`, and `@limiter.exempt` routes. It is
**off by default** — `RATE_LIMIT_ROUTER_BACKSTOP=true` turns it on. Leave it off
until every BFF route forwards `X-RateLimit-Identity`: until then most proxied
traffic keys on the frontend container's address, and a 100/minute ceiling on
that single bucket would 429 the whole pilot at once.

#### Whose bucket a request lands in

The limiter's key comes from `get_client_ip` (`backend/app/rate_limiter.py`),
first match wins:

| Caller | Key | Trusted because |
|---|---|---|
| Signed-in, via the BFF | `user:<sha256(user id)>` from `X-RateLimit-Identity` | arrives with a matching `X-API-Key` |
| Signed-out, via the BFF | the visitor's address from `X-RateLimit-Client-IP` (IPv6 bucketed per `/64`) | arrives with a matching `X-API-Key` |
| Direct, `TRUSTED_PROXY=true` | leftmost `X-Forwarded-For`, else `X-Real-IP` | the gateway overwrites both |
| Anything else | socket address | — |

The search BFFs (`frontend/app/api/search/{documents,suggest,autocomplete}/route.ts`)
send `X-RateLimit-Client-IP` through `withClientIp` in
`frontend/app/api/_lib/client-ip.ts`. It reads the leftmost `X-Forwarded-For`
entry **only when the frontend container has `TRUSTED_PROXY=true`** — the same
paired contract as the backend, since that entry is the visitor only while the
gateway overwrites the header. `X-Real-IP` is never read on this side: Caddy
passes a client-supplied value through. A malformed value is dropped rather
than forwarded, and the backend validates it again, so neither side can be
used to mint arbitrary limiter keys. The guest cookie is never a key: the
visitor chooses it.

With `TRUSTED_PROXY` unset (the template default) the BFF sends nothing and
every signed-out visitor shares the frontend container's bucket — one script
can then 429 search for every guest. That was the state before this fix
(issue #565); production runs with the flag set in the shared `.env`, which
both the backend and frontend containers load.

One known gap remains, tracked on #565: cookieless anonymous searches still
mint one Redis hash each. The per-visitor limit now bounds how fast one
visitor can do that, but the sessions are not minted lazily at charge time.

### Semantic search stays behind sign-in

`semantic_ratio` is a query param, but the handler clamps it to `0` whenever
there is no authenticated user (`backend/app/api/search.py`). Any value above 0
embeds the query on the TEI GPU service, which costs real money per call — so
an anonymous caller cannot opt into it with `?semantic_ratio=1`. Signed-in
callers get the value they asked for.

### When Redis is down

The guest allowance **fails open**: search keeps working, unmetered, and a
warning is logged. An outage in the free-search counter must not take down
reading of public court rulings. The allowance is also inert when `REDIS_HOST`
is unset, which is what keeps it out of the way in unit tests.

The per-IP limiter does not fail open. When its storage is unreachable slowapi
marks the backend dead and switches to a process-local counter seeded with
`DEFAULT_RATE_LIMITS` — so the limit survives a Redis outage, but each backend
replica then counts on its own and the route's own 60/minute is replaced by the
fallback's 100/minute. Unit tests pin `RATE_LIMIT_STORAGE_URI=memory://` so they
exercise the configured limit rather than that fallback.

The budgets that cannot use `@limiter.limit` behave the same way but keep their
own limit. They are `Budget` instances from `backend/app/rate_limiter.py`, each
with its own bucket name and env var, read on every call:

| Budget | Bucket | Env var (default) | Keyed on | Defined in |
|---|---|---|---|---|
| LangServe LLM routes, `POST /schema-generator/test` | `llm` | `LLM_RATE_LIMIT` (`20/hour`) | `get_client_ip` | `app/llm_rate_limit.py` |
| MCP, per key | `mcp` | `MCP_RATE_LIMIT` (`120/hour`) | MCP key id | `app/mcp_rate_limit.py` |
| MCP, rejected keys per IP (only with `TRUSTED_PROXY=true`) | `mcp-auth-fail` | `MCP_IP_RATE_LIMIT` (`20/minute`) | `get_client_ip` | `app/mcp_rate_limit.py` |

On a storage error each one falls back to one shared process-local counter
(`hit_with_fallback` / `test_with_fallback`) that enforces the **same** limit,
so a Redis outage neither fails open nor closed; each replica then counts on its
own. A new budget of this kind should be a `Budget`, and one charged once per
request a `make_budget_dependency(...)`, rather than another hand-built
`limits` limiter. `backend/tests/app/test_rate_budget_characterization.py` pins
the limits, keys, 429 bodies and Redis-down behaviour of the three above.

## Guest identity and sign-up stitching

Guest activity is recorded against `guest_session_id` in `app_events`
(`backend/app/api/events.py` reads it from the payload or the cookie). The
envelope carries the same field after login, so pre-signup and post-signup
activity can be joined.

Anonymous `GET /api/search/documents` calls that are charged against the guest
quota also write the cookie session id to `search_analytics.guest_session_id`
(migration `20261127000002`; nullable `text`, partial index on non-null values).
Signed-in callers and sessions whose quota is not enforced (Redis down) store
`NULL`.

`POST /api/guest/convert` re-keys that history to the account:

- The cookie and the verified JWT user are checked first; a mismatch returns 403
  before any database write.
- Rows with `guest_session_id = <session> AND user_id IS NULL` get `user_id` set
  to the verified user and `guest_session_id` cleared, so the cookie id does not
  stay next to the account. The re-key runs even when the 24h Redis session has
  expired, because the rows outlive it.
- The Redis session is deleted only after the re-key commits. If the re-key
  fails the response is `failed` and the session stays, so the call can be
  retried. If only the Redis delete fails, the committed count is still
  reported and the cleanup failure is logged.
- `searches_migrated` is the number of rows actually updated, not the Redis
  `searches_used` counter. Zero rows is `success` with `searches_migrated = 0`
  and a message that claims no migration. `session_not_found` means neither a
  Redis session nor any row existed.

Limits:

- The analytics insert runs as a background task after the response. A convert
  call that lands before it finishes misses that last search; it stays unowned.
- No frontend caller of `/api/guest/convert` exists yet, so guests do not see
  pre-signup searches in `/history` until sign-up calls it.
- Retention: `RetentionConfig.ANALYTICS_DATA` (730 days, `retention_service.py`)
  is the declared period for these rows and is shown to users, but no job
  enforces it for `search_analytics`. Enforcement is tracked in #193 and deletion
  in #506. Until then an unconverted guest row keeps the cookie session id. The
  retention PII scrub also nulls `guest_session_id`.
