# Run live end-to-end verification

This guide shows how to verify the whole search stack works against a **real
running backend and a real Supabase corpus** — not mocks, not unit tests. Use
it after a deploy, before a release, or whenever you need to confirm that
search, embeddings, Meilisearch, document retrieval and the supporting
endpoints actually work together on live data.

The engine lives at `backend/tests/e2e_live/` and is **read-only by design**
(only `GET` and read-only search/rewrite `POST`s), so it is safe to point at
production.

## What it checks

23 checks across 9 features, all against the live backend:

| Feature | Checks |
|---|---|
| `search` | 5 representative Polish legal queries (from `tests/fixtures/search_queries.yaml`) asserting recall (`min_hits`), a live embedding path (`vector_fallback=false`, `embedding_ms>0`) and query-type routing; plus offset pagination and `case_number` routing |
| `documents` | search → fetch the returned `document_id` from Supabase (the real round-trip proof), metadata, similar docs, facets, embedding coverage |
| `health` | `/health`, `/health/status`, `/health/dependencies` |
| `autocomplete` | topic autocomplete + topics metadata |
| `rewrite` | LLM query rewrite + structured filter extraction |
| `meili` | Meilisearch keyword and hybrid (`semantic_ratio=0.5`) search |
| `validation` | a >2000-char query is rejected with `400` |
| `auth` | a request missing `X-API-Key` is blocked (`401/403`) |
| `mcp` | `search_judgments` over `POST /mcp` for `zachowek` returns hits that each carry an `id` and `case_number` and a snippet of at most 600 characters. Skipped unless `JUDDGES_MCP_KEY` is set (see Prerequisites) |

The 5 `search` queries come from the same fixture file that powers
`backend/scripts/search_benchmark.py` and the pytest integration suite, so the three
stay in sync.

## Prerequisites

- A running backend (local dev on `:8004`, or a deployed URL) wired to real
  Supabase + Meilisearch + TEI embeddings.
- `BACKEND_API_KEY` — every `/documents/*` and `/api/search/*` endpoint is
  auth-gated. The repo-root `.env` is loaded automatically, or pass `--key`.
- Optional: `JUDDGES_MCP_KEY` — an MCP key generated in Settings > MCP access
  (see [Connect an AI client to the Juddges MCP server](mcp-server.md)). The
  `mcp` check authenticates to `/mcp` with it rather than with
  `BACKEND_API_KEY`, and is reported as skipped when it is absent. The check
  counts against that key's `MCP_RATE_LIMIT` budget and is otherwise read-only.

## Run it

```bash
cd backend

# All checks against local dev (defaults to http://localhost:8004)
uv run poe e2e-live

# Against a deployed environment
uv run poe e2e-live --url https://your-backend.example.com

# A subset by feature, and write a machine-readable report
uv run poe e2e-live --only search,documents --json e2e-report.json

# List every check without running, or show help
uv run poe e2e-live --list
uv run poe e2e-live --help
```

You can also invoke the module directly: `python -m tests.e2e_live ...`.

### Flags

| Flag | Default | Meaning |
|---|---|---|
| `--url` | `BENCHMARK_API_URL` / `JUDDGES_BENCHMARK_API_URL` / `http://localhost:8004` | Backend base URL |
| `--key` | `BACKEND_API_KEY` env | API key for the gated endpoints |
| `--only` | all | Comma-separated feature filter (e.g. `search,health`) |
| `--limit-docs` | `50` | Page size sent to `/documents/search` |
| `--json` | — | Also write a JSON report to this path |
| `--list` / `--help` | — | List cases / show usage and exit |

### Exit codes

- `0` — all checks passed (skips are allowed, e.g. when the corpus is too small
  to paginate).
- `1` — at least one check failed or errored.
- `2` — configuration error (missing API key, no cases matched `--only`).

## Reading the output

Each check prints a live line and a final grouped table. The most important
signals:

- **`vector_fallback`** must be `false` on the search checks. `true` means the
  TEI embedding server failed and you are silently getting keyword-only
  results — the single most important thing to watch.
- **`documents/roundtrip`** passing proves a `document_id` returned by search
  resolves to a real Supabase row (a `404` here means a Meili↔Supabase id
  mismatch).
- **`documents/embedding_coverage`** surfaces how much of the corpus is actually
  embedded.

## Run it as a gated pytest (CI / nightly)

A pytest bridge drives the same cases but is **skipped unless `RUN_E2E_LIVE=1`**,
so normal unit CI stays hermetic:

```bash
RUN_E2E_LIVE=1 BACKEND_API_KEY=... \
  JUDDGES_BENCHMARK_API_URL=http://localhost:8004 \
  uv run pytest -v -m e2e tests/e2e_live/test_e2e_live.py
```

## Browser suite (nightly, Playwright)

The `.github/workflows/e2e-live.yml` workflow ("E2E Live (Nightly)") runs the
Playwright `chromium` project (`frontend/tests/e2e/`, no `webServer`) against an
already-deployed app. It is **not** a required check and is never added to
branch protection.

**Triggers.** Manual `workflow_dispatch` (optional `base_url`, `backend_url`,
`grep` inputs) and a 03:00 UTC cron. Scheduled runs stay inert until the repo
variable `E2E_LIVE_NIGHTLY` is `true`: dispatch manually and triage first.

**Configuration (repo admin).**

- Variables: `E2E_BASE_URL`, `E2E_BACKEND_BASE_URL`, `E2E_LIVE_NIGHTLY`.
- Secrets: `TEST_USER_EMAIL`, `TEST_USER_PASSWORD`; optional `BACKEND_API_KEY`
  (the `api/` specs fail without it).

A preflight job skips the run with a warning when anything is missing.

**Constraints.**

- Both URLs must be reachable from GitHub runners.
- The frontend must use the Supabase project where the test user exists.
- Use a dedicated non-admin test user: the suite writes collections.
- `api/` specs call `/chat/invoke` and spend LLM tokens.

**Dispatch.**

```bash
gh workflow run e2e-live.yml -f base_url=https://app.example -f backend_url=https://api.example
```

**Output.** The HTML report is uploaded on every run as artifact
`e2e-live-playwright-report` (14 days). The repo is public, so traces are off
and nothing else is uploaded; `loginViaUI` sets the password via `evaluate` so
it does not appear in report step titles.

**First-run triage.** For each failing spec decide test, app or environment
cause. Mark environment-caused failures `test.fixme` with an issue link, then
set `E2E_LIVE_NIGHTLY=true`.

**Local equivalent.**

```bash
cd frontend && CI=1 E2E_BASE_URL=... E2E_BACKEND_BASE_URL=... \
  TEST_USER_EMAIL=... TEST_USER_PASSWORD=... \
  npx playwright test --project=chromium --trace=off
```

## Related

- `docs/how-to/benchmark-search-performance.md` — latency/recall benchmarking
- `.github/workflows/search-integration.yml` — nightly search integration workflow
- `backend/tests/integration/` — narrower live integration tests (search
  quality, pgvector contract, RLS policies)
