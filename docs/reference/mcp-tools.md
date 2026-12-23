# MCP tools reference

The Juddges MCP server exposes six read-only tools. For setup, see [Connect an AI client to the Juddges MCP server](../how-to/mcp-server.md).

A tool call that fails reaches the client as a tool error (`isError: true`) whose text starts with `Error executing tool <name>: ` followed by the message quoted below.

## Protocol

Protocol revision: `2025-11-25`, the latest the pinned Python SDK (`mcp==1.30.0`) supports. The server also accepts clients that ask for `2025-06-18`, `2025-03-26` or `2024-11-05`; it answers with the revision the client requested when it supports it. Transports: streamable HTTP at `/mcp` (stateless: no session id, no server-initiated stream) and stdio for local development. The server advertises the `tools` capability only.

## Corpus

Every tool reads the **curated set**: the Polish and UK judgments in the Supabase `judgments` table (about 6k of each, with LLM extractions), the corpus behind the `curated` search engine. Every `id` a tool returns therefore works with every tool that takes an `id`. The full Polish corpus (Weaviate, `POST /search/v2`, about 2.69M judgments) has no MCP tool yet; see [Search engines](../explanation/search-engines.md).

## Tool summary

Every tool carries a display `title` and [tool annotations](https://modelcontextprotocol.io/specification/2025-11-25/server/tools#tool-annotations). Annotations are hints for a client's UI and confirmation prompts, not a security boundary: [scopes](#scopes) are.

| Tool | Title | Scope | readOnlyHint | destructiveHint | idempotentHint | openWorldHint |
|---|---|---|---|---|---|---|
| `search_judgments` | Search judgments | `search:read` | `true` | `false` | `true` | `false` |
| `get_judgment` | Get judgment text | `judgments:read` | `true` | `false` | `true` | `false` |
| `get_extracted_fields` | Get extracted fields | `judgments:read` | `true` | `false` | `true` | `false` |
| `get_judgment_by_case_number` | Look up by case number | `search:read` | `true` | `false` | `true` | `false` |
| `find_similar_judgments` | Find similar judgments | `search:read` | `true` | `false` | `true` | `false` |
| `get_cited_legislation` | Get cited legislation | `judgments:read` | `true` | `false` | `true` | `false` |

- `readOnlyHint: true`: no tool changes anything. (Each call does write an audit or usage record server-side; that is bookkeeping, not an effect the caller asked for.)
- `idempotentHint: true`: repeating a call with the same arguments has no further effect.
- `openWorldHint: false`: the tools read the closed Juddges corpus only, never the open web or a third party the caller picks.

### Structured results

Every tool declares an `outputSchema`, and a successful call returns the result twice: as `structuredContent` (validated against that schema) and, for clients older than protocol `2025-06-18`, as JSON in text content blocks.

| Tool | `structuredContent` | Text content |
|---|---|---|
| `search_judgments` | `{"result": [hit, ...]}`; the spec requires an object, so the list is wrapped | One JSON text block per hit |
| `get_judgment` | The result object | One JSON text block, the same object |
| `get_extracted_fields` | The result object | One JSON text block, the same object |
| `get_judgment_by_case_number` | `{"result": [match, ...]}` | One JSON text block per match |
| `find_similar_judgments` | `{"result": [hit, ...]}` | One JSON text block per hit |
| `get_cited_legislation` | The result object | One JSON text block, the same object |

An empty list (no hit, no match) is `{"result": []}` with no text content blocks.

A tool error carries no `structuredContent`. Nullable fields are nullable in the schema too; the schema never rejects a stored judgment that the text output would have returned.

## Authentication, scopes and identity

The tools take no credential argument. The MCP key in the `Authorization` header (or `JUDDGES_MCP_KEY` for stdio) is resolved to its owner before any tool runs, and each call acts as that user, limited to the key's [scopes](#scopes).

### Usage events

Every tool call, successful or not, records one `mcp_tool_called` row in `app_events`: the tool name, the key owner's user id, the outcome (`ok` or the exception class), the duration and, for the tools that return a list (`search_judgments`, `get_judgment_by_case_number`, `find_similar_judgments`), the number of results. The arguments (query text, document ids) are never recorded. The write runs off the call path and cannot fail a call. See [App Events Taxonomy](../explanation/event-taxonomy.md#usage-feature-ranking).

### Scopes

Every key carries a list of scopes. Each tool requires exactly one, and a call made with a key that lacks it is refused before the tool runs.

| Scope | Grants |
|---|---|
| `search:read` | `search_judgments`, `get_judgment_by_case_number`, `find_similar_judgments`: tools that find judgments and return citations and snippets, never a judgment's text |
| `judgments:read` | `get_judgment`, `get_extracted_fields`, `get_cited_legislation`: tools that read one judgment by id |

- **Default.** A key created without a `scopes` list (every key from the settings page) gets both read scopes and can call every tool.
- **Narrower keys.** `POST /mcp/keys` accepts an optional `scopes` list, for example `["search:read"]` for a key that can search, look up dockets and find similar judgments, but not read full text. Values are checked against the table above: an unknown value or an empty list is rejected with `422` and no key is created. Duplicates are collapsed, and the stored list is in the order of the table. Key management still needs a signed-in session; an MCP key cannot create keys.
- **Keys created before enforcement** held `["search:read"]` only. Migration `20261215000001_mcp_key_scopes_judgments_read.sql` added `judgments:read` to every such key, so they keep every tool.
- **Denied call.** The answer is a tool error (`isError: true`), not an HTTP error: `Error executing tool <name>: This MCP key lacks the '<scope>' scope required by <name>. Create a key that includes it.` It is recorded as an `mcp_tool_called` event with outcome `MissingScopeError`.
- **Fail closed.** A tool with no registered scope is refused for every key (`Tool <name> has no registered scope and is denied. This is a server configuration error.`), as is a call with no resolved key.
- **Listing is not filtered.** `tools/list` shows all tools to every key; the scope is checked when a tool is called.
- **stdio** enforces the same scopes as HTTP. At startup it logs a warning naming any tool the key in `JUDDGES_MCP_KEY` cannot call.

The scope vocabulary and the tool-to-scope registry live in `backend/packages/juddges_mcp/juddges_mcp/scopes.py` (`KNOWN_SCOPES`, `TOOL_SCOPES`); the `scoped` wrapper is applied to every tool where `juddges_mcp/server.py` registers it. A new tool needs a `TOOL_SCOPES` entry, or every call to it is denied.

### Plan quotas

Each account is on an MCP plan (`free` by default). A plan sets a limit on tool calls per UTC day and per UTC calendar month; either can be unlimited. The limits are shared by **all** of the account's keys. Plans are assigned by hand by the operator; see [Manage MCP plans and usage](../how-to/manage-mcp-plans.md).

- **What counts.** Every tool call that passes the scope check counts once, whatever its outcome (including bad input). A call refused for a missing scope never spends quota. Protocol traffic (`initialize`, `tools/list`) does not count toward the quota (it does count toward the per-key [rate limit](../how-to/mcp-server.md#6-rate-limits)).
- **Over quota.** The tool does not run and the answer is a tool error (`isError: true`): `Error executing tool <name>: MCP quota exceeded: your '<plan>' plan allows <limit> tool calls per day (UTC), shared by all your keys. It resets at <YYYY-MM-DDT00:00:00Z>. To raise the limit, contact <contact> to upgrade your plan.` (`per calendar month` for the monthly limit). A rejected call is not added to the quota counter. It is recorded as an `mcp_tool_called` event with outcome `QuotaExceededError` and as an error in the usage rollup.
- **Resets.** Daily at 00:00 UTC, monthly at 00:00 UTC on the 1st.
- **Contact** comes from `MCP_UPGRADE_CONTACT`, else `<NEXT_PUBLIC_SITE_URL>/contact`.
- **Fail open.** When the quota store (Redis) is not configured or unreachable, or the plan cannot be read, calls are served unmetered and the backend logs a warning (at most once a minute per cause). `MCP_QUOTAS_ENABLED=false` turns quotas off entirely. Usage is still recorded in both cases.

Order of checks for every call: scope, then quota, then the tool.

### Usage records (`mcp_usage_daily`)

Every tool call made with an MCP key also adds one to a durable rollup row per (user, key, UTC day, tool): `calls` counts every call, `errors` the ones that ended in an error (bad input, scope denial, over quota, server error). Billable calls are `calls - errors`. Rows are buffered in memory and written in batches at most every `MCP_USAGE_FLUSH_SECONDS` (default 30) off the call path; a failed write is retried with the next batch. Arguments are never recorded.

### `GET /mcp/usage`

A normal backend route (not a tool), authenticated by a **Supabase JWT** like `/mcp/keys`; an MCP key cannot call it. Returns the caller's plan and usage:

| Field | Notes |
|---|---|
| `plan` | `code`, `name`, `daily_call_limit`, `monthly_call_limit` (`null` = unlimited). |
| `today`, `month` | `calls`, `limit` (`null` = unlimited), `resets_at` (ISO 8601, UTC). |
| `counter_source` | `redis`: `today`/`month` are the live quota counters. `rollup`: Redis was unavailable and they are sums of `mcp_usage_daily`, which lag by one flush window and also include rejected calls. |
| `window_days`, `since` | `30`, and the first day included (UTC). |
| `by_day`, `by_tool` | `calls` and `errors` per day / per tool over the window. |
| `by_key` | Per key: `key_id`, `name`, `prefix`, `revoked`, `calls`, `errors`. |
| `rows` | The raw (day, key, tool) rows behind the aggregates. |

`503` when no plan can be resolved (the `free` row is missing from `mcp_plans`). The settings page (**Settings > MCP access**) shows this as a compact usage panel.

## `search_judgments`

Search Polish and UK judgments by meaning and keyword. Returns citations and snippets only; use `get_judgment` for full text.

| Argument | Type | Default | Notes |
|---|---|---|---|
| `query` | string | required | Polish or English. Must be a non-empty string after trimming; at most 2000 characters. |
| `jurisdiction` | string | none | Restrict to one jurisdiction. **When omitted, the search may infer one from the language of the query** (Polish diacritics or stopwords restrict it to `PL`) and silently leave the other jurisdiction out; to cover both, make one call per jurisdiction. The value is trimmed and upper-cased, so `pl` and `PL` both work, and a blank value means no filter. The stored values are `PL` and `UK` and the match is exact, so any other value returns no hits. |
| `court` | string | none | Restrict to one court name. Pass it exactly as a hit returned it: the match is exact and case-sensitive, and the value is not altered. A non-string is rejected (`court must be a string`); a blank value means no filter. |
| `date_from` | string | none | Earliest judgment date, ISO `YYYY-MM-DD`. |
| `date_to` | string | none | Latest judgment date, ISO `YYYY-MM-DD`. |
| `limit` | integer | `10` | Number of judgments, `1` to `25` inclusive. |

**Returns** a list of hits in rank order, one per judgment. Each hit:

| Field | Type | Notes |
|---|---|---|
| `id` | string | Pass to `get_judgment` / `get_extracted_fields`. |
| `court` | string or null | |
| `case_number` | string or null | |
| `judgment_date` | string or null | ISO date. |
| `jurisdiction` | string or null | |
| `url` | string or null | Source URL. |
| `snippet` | string | A search excerpt, at most 600 characters, with the search highlighting markup removed. **Not a quotation**: see below. |
| `snippet_source` | string | Where the snippet's words come from: `judgment_text`, `summary`, `title` or `unknown`. See below. |
| `score` | number or null | Rank score; only comparable within one result list. |

**What a snippet is.** A snippet is the passage the search ranked, not a verbatim quotation. When the match came from a publisher summary, it can be two non-contiguous fragments of that summary joined by `" ... "`. `snippet_source` says which case applies:

| `snippet_source` | Meaning |
|---|---|
| `judgment_text` | A passage cut from the judgment's own text. It can still be truncated or elided with `" ... "`. |
| `summary` | Derived from the publisher's summary. These are not the court's words. |
| `title` | The judgment's title. |
| `unknown` | Provenance not reported or not recognised; treat as not the court's words. |

Whatever the value, do not quote a snippet as the court's words. `get_judgment` with `section="full_text"` is the only verbatim source.

A client that turns results into speech or prose has to carry this rule into its own prompt; the server cannot enforce it. The voice-agent example does so, with manual checks: see [The verbatim rule](../how-to/voice-agent.md#the-verbatim-rule).

**Errors**

| Condition | Message |
|---|---|
| `query` not a string | `query must be a string` |
| `query` empty or blank | `query must not be empty` |
| `query` longer than 2000 characters | rejected by the shared search code with an HTTP 400 "too long" error |
| `court` not a string | `court must be a string` |
| `limit` not an integer (booleans count as non-integers) | `limit must be an integer` |
| `limit` outside 1 to 25 | `limit must be between 1 and 25; got <n>` |
| `date_from` / `date_to` not an ISO date | `<field> must be an ISO date (YYYY-MM-DD); got '<value>'` |
| `date_from` later than `date_to` | `date_from must not be later than date_to` |

## `get_judgment`

Fetch one judgment's text, or one named section of it.

| Argument | Type | Default | Notes |
|---|---|---|---|
| `id` | string | required | An id from `search_judgments`. Letters, digits, `-`, `_`, `.` only; at most 255 characters. |
| `section` | string | `full_text` | One of the sections below. |

| Section | Source | Provenance |
|---|---|---|
| `full_text` | the judgment text | The court's verbatim wording. The only section that may be quoted as such. |
| `summary` | publisher-supplied summary | Not verbatim, not machine-generated. |
| `case_identification` | extraction pass | Machine-generated. |
| `facts` | extraction pass | Machine-generated. |
| `court_analysis` | extraction pass | Machine-generated. |
| `operative_part` | extraction pass | Machine-generated. |
| `conclusion` | extraction pass | Machine-generated. |

**Returns** an object with the citation fields `id`, `court`, `case_number`, `judgment_date`, `jurisdiction`, `url`, plus:

| Field | Type | Notes |
|---|---|---|
| `section` | string | The section returned (`full_text` when none was requested). |
| `text` | string | The section text; empty string when there is none. |
| `chars` | integer | Length of `text`. |
| `empty` | boolean | True when the section exists but holds nothing (for example, not extracted yet). |
| `generated` | boolean | True for the machine-generated sections. It is false for **both** `full_text` and `summary`, so check `section` before treating `text` as verbatim. |

**Errors**

| Condition | Message |
|---|---|
| `id` not a string | `id must be a string` |
| `id` empty or malformed | `id cannot be empty`, or `id contains invalid characters. Only alphanumeric, hyphens, underscores, and dots are allowed`, or `id exceeds maximum length of 255 characters` |
| `section` not a string | `section must be a string` |
| unknown `section` | `Unknown section '<value>'. Available sections: full_text, summary, case_identification, facts, court_analysis, operative_part, conclusion` |
| no such judgment | `No judgment with id '<id>'` |

A successful read is recorded in the audit log as a document view with `transport: mcp`.

## `get_extracted_fields`

Fetch the structured fields already extracted for one judgment. It reads stored values only and never runs the extraction agent. The values are machine-extracted, not the court's wording.

| Argument | Type | Default | Notes |
|---|---|---|---|
| `id` | string | required | As for `get_judgment`. |

**Returns** the citation fields (as for `get_judgment`) plus:

| Field | Type | Notes |
|---|---|---|
| `extraction_status` | object | `base`, `structure` and `deep_analysis`, each `pending`, `completed` or `failed`. `pending` means not extracted yet; `completed` with few fields means extracted and little found. |
| `base_fields` | object | Base-schema values. |
| `extraction_fields` | object | Other extracted values. |

The two field objects also carry bookkeeping columns such as `base_extraction_status`, so they are never empty for a stored judgment. Do not read a status entry as a legal finding.

**Errors** are those of `get_judgment` for `id`: the same messages for a non-string, empty or malformed `id`, and `No judgment with id '<id>'` when there is none. A successful read is audit-logged like `get_judgment`.

## `get_judgment_by_case_number`

Look up judgments by their exact case number (docket, *sygnatura*). Use it instead of `search_judgments` when the user names a docket: a semantic search for a docket ranks by meaning and can return a different case first. Returns citations only.

| Argument | Type | Default | Notes |
|---|---|---|---|
| `case_number` | string | required | The docket as it is written, for example `II AKa 123/19`. Leading and trailing whitespace is removed and every run of whitespace (including a non-breaking space) becomes one space; nothing else is changed. At most 100 characters after that. |
| `court` | string | none | Restrict to one court name, exact and case-sensitive, as for `search_judgments`. A blank value means no filter. |
| `jurisdiction` | string | none | `PL` or `UK`; trimmed and upper-cased, as for `search_judgments`. A blank value means no filter. |
| `limit` | integer | `10` | Most matches to return, `1` to `25` inclusive. |

**Matching.** The comparison is exact and **case-sensitive** on `judgments.case_number` (`II AKa 1/20` does not match `II AKA 1/20`), and never fuzzy: a near match on a docket is a different case. One docket can name several judgments (Polish appellate dockets repeat across the courts of appeal, and one case can have several decisions), so the result is a list, newest `judgment_date` first (undated judgments last). Narrow it with `court` or `jurisdiction`. An empty list means no judgment in the curated set carries that exact docket; try `search_judgments` with the docket as the query.

**Returns** a list of matches. Each match:

| Field | Type | Notes |
|---|---|---|
| `id` | string | Pass to `get_judgment` and the other `id` tools. |
| `court` | string or null | |
| `case_number` | string or null | The stored docket. |
| `judgment_date` | string or null | ISO date. |
| `jurisdiction` | string or null | |
| `url` | string or null | Source URL. |
| `title` | string or null | |
| `decision_type` | string or null | For example `Judgment`, `Order`, `Ruling`, as stored. |

**Errors**

| Condition | Message |
|---|---|
| `case_number` not a string | `case_number must be a string` |
| `case_number` empty or blank | `case_number must not be empty` |
| `case_number` longer than 100 characters | `case_number must be at most 100 characters` |
| `court` not a string | `court must be a string` |
| `jurisdiction` not a string | `jurisdiction must be a string` |
| `limit` not an integer, or outside 1 to 25 | as for `search_judgments` |

A database failure is a tool error, never an empty list, so an empty list always means "no such docket".

## `find_similar_judgments`

Find the judgments closest in content to one judgment you already have: "more like this" for building a line of case law from one known judgment. Returns citations and snippets only.

| Argument | Type | Default | Notes |
|---|---|---|---|
| `id` | string | required | The seed judgment, as for `get_judgment`. |
| `limit` | integer | `10` | Number of similar judgments, `1` to `25` inclusive. |

**How it ranks.** Vector similarity (cosine) between the seed's stored embedding and every other judgment's, through the same service as `GET /documents/{id}/similar`. When the seed has no stored embedding, one is computed from its summary, title or the start of its text. Neighbours below a minimum similarity (0.3) are dropped, so fewer than `limit` hits, or none, is a normal answer. The seed itself is never returned. Similarity crosses jurisdictions: a Polish seed can return a UK judgment.

**Returns** a list of hits in descending similarity. Each hit has the `search_judgments` hit shape:

| Field | Type | Notes |
|---|---|---|
| `id` | string | Pass to `get_judgment` and the other `id` tools. |
| `court` | string or null | Null when the follow-up citation read fails; the hit is still returned. |
| `case_number` | string or null | |
| `judgment_date` | string or null | ISO date. |
| `jurisdiction` | string or null | |
| `url` | string or null | Source URL; null in the same case as `court`. |
| `snippet` | string | The publisher summary, at most 600 characters, or the title when there is no summary. **Not a quotation.** |
| `snippet_source` | string | `summary`, `title`, or `unknown` when the judgment has neither. Never `judgment_text`. |
| `score` | number or null | Cosine similarity, `0` to `1`; higher is closer. Comparable within one result list. |

**Errors**

| Condition | Message |
|---|---|
| `id` not a string, empty or malformed | as for `get_judgment` |
| `limit` not an integer, or outside 1 to 25 | as for `search_judgments` |
| no such judgment | `No judgment with id '<id>'` |
| seed has no embedding and no text to compute one | `Document has no content to generate embedding` |
| the similarity backend failed | `Similarity search failed. Try again later.` |

Like `search_judgments`, a call returns no judgment text and writes no audit-log view.

## `get_cited_legislation`

List the legislation one judgment cites: its legal bases.

| Argument | Type | Default | Notes |
|---|---|---|---|
| `id` | string | required | As for `get_judgment`. |

**Returns** the citation fields (as for `get_judgment`) plus:

| Field | Type | Notes |
|---|---|---|
| `cited_legislation` | array of strings | One entry per cited act or provision, in stored order, blank entries dropped. At most 200 entries. |
| `total` | integer | Entries recorded, before the 200-entry cap. |
| `truncated` | boolean | True when `total` exceeds the entries returned. |

**Provenance.** The entries are `judgments.cited_legislation`: metadata supplied by the source dataset at ingestion, stored as recorded. They are neither the court's verbatim wording nor machine-extracted by Juddges. **An empty list means the source recorded none**, not that the judgment cites nothing: coverage varies by source, and UK judgments usually have none. Which judgments cite a given judgment is not available: the corpus holds no judgment-to-judgment citation data.

**Errors** are those of `get_judgment` for `id`. A successful read is audit-logged like `get_judgment`.

## HTTP-level responses

| Status | When |
|---|---|
| `401` | Missing, non-Bearer, unknown, revoked or expired key. Body `{"error": "Invalid or missing MCP key"}`, header `WWW-Authenticate: Bearer`. |
| `429` | Per-key budget spent (`MCP_RATE_LIMIT`, default `120/hour`), or, only when `TRUSTED_PROXY=true`, the caller's IP has spent its rejected-key budget (`MCP_IP_RATE_LIMIT`, default `20/minute`). Carries `Retry-After`. See [Rate limits](../how-to/mcp-server.md#6-rate-limits). |
| `503` | The MCP server is not running in this process. |

Plan quotas are not HTTP errors: an over-quota call returns a tool error (see [Plan quotas](#plan-quotas)).
