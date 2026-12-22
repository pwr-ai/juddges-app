# CLAUDE.md

Guidance for Claude Code working in this repository.

## Project Overview

Juddges App is an AI-powered judicial decision search and analysis platform for Polish and UK court judgments, built for legal case-law research with semantic search.

**Stack:**
- Frontend: Next.js 15 (App Router), React 19, Tailwind 4, Zustand, React Query
- Backend: FastAPI (Python 3.12+), Celery + Redis
- Data: Supabase (PostgreSQL + pgvector), Supabase Auth
- AI/ML: LangChain, OpenAI, Langfuse

## Repository Layout

Monorepo:
- `frontend/` — Next.js 15 app (App Router)
- `backend/` — FastAPI app; reusable sub-packages under `backend/packages/`
- `supabase/migrations/` — schema and search functions
- `scripts/` — ingestion + production build/deploy scripts
- `docs/` — Diátaxis-organized docs (`tutorials/`, `how-to/`, `reference/`, `explanation/`)

## Running Locally

Source-of-truth for commands: `frontend/package.json` scripts and `backend/pyproject.toml` `[tool.poe.tasks]`. Use `npm run <task>` or `uv run poe <task>`.

Dependencies are pinned by committed lockfiles: `backend/uv.lock` and `frontend/package-lock.json`. The backend is a uv workspace (uv 0.13.1, pinned in `backend/Dockerfile`, CI and the release script; install from https://docs.astral.sh/uv/getting-started/installation/). When changing backend deps, run `uv add <pkg>` (or edit `backend/pyproject.toml` and run `uv lock`), and commit both files — CI installs with `uv sync --locked` and fails if the lock is out of sync (`uv lock --check` verifies locally). `uv.lock` is exempt from the pre-commit large-file check. See [`docs/contributing/CONTRIBUTING.md`](docs/contributing/CONTRIBUTING.md#managing-dependencies) for upgrades and the workspace layout.

On the frontend, `npm run deps:check` compares `node_modules/.package-lock.json` (what npm actually installed) against `package-lock.json` and fails naming the drifted packages. It runs automatically before `npm run dev` and as the first step of `npm run validate`. A stale local install is invisible otherwise — CI uses `npm ci`, so it stays green while local type errors and test results diverge (see #360). The fix it prints is always `npm ci`.

Most-used:
```bash
# Frontend
cd frontend && npm run dev           # Dev server on :3026 (Turbopack)
npm run validate                     # Lint + type checks

# Backend
cd backend && uv sync && uv run uvicorn app.server:app --reload --port 8004
uv run poe check-all                 # Lint + format check + tests

# Docker
docker compose -f docker-compose.dev.yml up --build   # dev with hot reload
docker compose up -d                                  # prod (local build)
```

## Ports (different in dev vs prod)

- Frontend: **3026** dev / **3006** prod
- Backend: **8004** dev / **8002** prod
- Backend docs: `http://localhost:8004/docs` (Swagger), `/redoc`

## Architecture Notes

### Backend sub-packages (`backend/packages/`)
- `juddges_search` — RAG search (LangChain + Supabase pgvector), chat/QA chains. Imported as `from juddges_search.chains.chat import chat_chain`.
- `juddges_mcp` — read-only MCP server (`search_judgments`, `get_judgment_by_case_number`, `find_similar_judgments`, `get_judgment`, `get_extracted_fields`, `get_cited_legislation`) over the curated judgment corpus (Supabase; the Weaviate full corpus has no MCP tool), served over HTTP at `/mcp` and over stdio for local development.

Both are uv workspace members (`[tool.uv.workspace]` in `backend/pyproject.toml`), installed editable into the one backend environment by `uv sync`.

Agentic schema generation (backend `/schemas/generate*`; the frontend proxy `/api/schema-generator/chat` forwards there) is not a workspace package: it uses the PyPI package `schematize` (pinned in `backend/pyproject.toml`) through the adapter `backend/app/schemas_pkg/schematize_agent.py` (interrupt-based graph that ends after data-grounded refinement, Supabase chunk retriever, `SchemaFields` <-> JSON Schema converters).

### MCP server (`juddges_mcp`)
- The tools in `juddges_mcp/tools/` are transport-agnostic and must stay that way: they read the caller from `juddges_mcp.principal` and never take a credential argument. Authentication belongs to the transport (`juddges_mcp/http.py`, `juddges_mcp/stdio.py`).
- `/mcp` is a mounted sub-app (`app.mount("/mcp", mcp_mount)`), deliberately **outside** `API_KEY_PROTECTED_ROUTERS`: its credential is a per-user MCP key, not `BACKEND_API_KEY`. Mount it after the router loop, or it swallows `/mcp/keys`.
- Keys live in `mcp_api_keys` (sha256 hash only; plaintext shown once). Key management (`/mcp/keys`) depends on a Supabase JWT, never on an MCP key, so an MCP key can never mint or revoke keys.
- Key `scopes` **are enforced** per tool call: `juddges_mcp/scopes.py` holds the vocabulary (`KNOWN_SCOPES`, `DEFAULT_KEY_SCOPES`) and the tool -> scope registry (`TOOL_SCOPES`); `server.py` wraps every tool as `instrumented(scoped(metered(tool)))`. A tool missing from `TOOL_SCOPES` is denied to every key (fail closed), so a new tool needs a registry entry, and a tool that writes needs a new scope (not a read scope) that default keys do not get. `POST /mcp/keys` validates an optional `scopes` list against `KNOWN_SCOPES`.
- Plan quotas and usage metering live in `juddges_mcp/metering.py`, hooked in at the same registration point (`metered` for the quota; `usage.instrumented` calls `record_tool_call` for the `mcp_usage_daily` rollup -- keep it one instrumentation path). Quotas are per **user** (all keys), counted in Redis by one atomic Lua check-and-increment, and **fail open** when Redis or the plan lookup is unavailable (warning logged); `MCP_QUOTAS_ENABLED=false` is the kill switch. Plans (`mcp_plans`, `mcp_user_plans`) are set by hand by the operator; `GET /mcp/usage` depends on a Supabase JWT like `/mcp/keys`. A new user-owned MCP table must also go into `FULL_DELETION_INVENTORY`. See [`docs/how-to/manage-mcp-plans.md`](docs/how-to/manage-mcp-plans.md).
- Tools are registered only through `TOOLS` in `juddges_mcp/server.py` (`ToolSpec`: title + `ToolAnnotations`, registered with `structured_output=True`, so every tool has an `outputSchema`). `backend/tests/app/test_mcp_conformance.py` drives the server with the SDK's real client over streamable HTTP and stdio and compares `tools/list` with `docs/reference/mcp-tools.md` (names, arguments, annotations, scopes, result fields): change the doc in the same PR as a tool. Checklist: [`docs/how-to/mcp-server.md`](docs/how-to/mcp-server.md#8-add-a-new-tool-developers). Post-deploy check: `uv run poe mcp-smoke <url>/mcp`.
- `MCP_IP_RATE_LIMIT` is only enforced when `TRUSTED_PROXY=true`, which is a **paired** setting: the leftmost `X-Forwarded-For` entry is the real client only while the proxy overwrites that header. Production sets the flag and pairs it with `header_up X-Forwarded-For {remote_host}` (plus the same for `X-Real-IP`) on the `juddges-api` site in the caddy-local gateway, which lives in the `data_stack` repo (`docker/infra/caddy-local/public-domains.caddyfile`) -- do not remove one half without the other. Caddy v2.9.1 happens to replace a client-supplied `X-Forwarded-For` by default and only appends once `trusted_proxies` is configured, so the `header_up` is belt-and-braces rather than the only thing standing between us and spoofed IPs; [`docs/how-to/mcp-server.md`](docs/how-to/mcp-server.md) has the measurements. See also [`docs/reference/mcp-tools.md`](docs/reference/mcp-tools.md).

### Search engines and vector search
`/search` has two engines, picked by the switch above the query input and kept in `?engine=full|curated` ("Polish native" / "Comparative" in the UI; rule and rationale: [`docs/explanation/search-engines.md`](docs/explanation/search-engines.md)):
- **Full corpus (`full`, default for signed-in users)** — Weaviate v2, ~2.69M Polish judgments (pl-court + NSA), ~30.7M chunks; hybrid on `JudgmentChunks` + MaxP. `backend/app/search_v2/` serves `POST /search/v2` (filters: `court_type`, `date_from`/`date_to`; no `source` — it is not on the chunk collection) and `GET /search/v2/judgments/{judgment_id:path}` (full text; NSA ids contain `/`). Configured by `WEAVIATE_V2_*` (503 when unset), signed-in users only; results without a `judgments` row open `/judgments/full/[judgmentId]` (auth-gated). Its embeddings (`mmlw-retrieval-e5-large`, own TEI) are separate from the pgvector path below. Ops: [`docs/how-to/enable-search-v2.md`](docs/how-to/enable-search-v2.md).
- **Curated set (`curated`, guests and curated-only features)** — the ~6k PL + ~6k EN judgments with LLM extractions, collections and facets, served by Supabase + Meilisearch as described below.

The curated set uses **Supabase pgvector** (`vector(1024)` columns on `judgments` and `document_chunks`, HNSW index — BGE-M3 dimension; the `document_chunks` index is over `embedding::halfvec(1024)`, so chunk queries must `ORDER BY` that same cast to hit it; `EMBEDDER_DIMENSIONS` in `backend/app/services/meilisearch_embeddings.py` is the single source of truth, guarded by `backend/tests/app/test_embedding_dimension_contract.py`). Query embeddings come from the TEI service at `TEI_EMBEDDING_URL` (`juddges_search.embeddings`). The model is fixed at deploy time (`EMBEDDING_MODEL_ID`): `/embeddings/*` is read-only and there is deliberately no set-active or test endpoint, because a different query model against the stored BGE-M3 vectors breaks similarity silently. Changing models means re-embedding the corpus.

Curated search caching: query vectors are cached only in `app.embedding_cache` (keyed by model; do not stack a text-only cache on it). Result caches live only in `app.search_cache`: two layers (`response`, `rows`), one key function (`make_key`, which always adds engine, embedding model and `audience`). Search passes `PUBLIC_AUDIENCE` because every row is public-read; anything per-user or role-gated must pass `user:<uid>` / `role:<role>` before it ships. See [`docs/explanation/search-caching.md`](docs/explanation/search-caching.md).

### FastAPI server (`backend/app/server.py`)
Router-per-domain (`documents.py`, `collections.py`, `analytics.py`, `feedback.py`, …) registered with URL prefixes. LangServe exposes LangChain chains as HTTP endpoints. Celery handles async work; tasks live in `backend/app/workers.py`.

### Frontend state
- Zustand for UI/global state
- React Query (`@tanstack/react-query`) for server state, fetching, caching
- Radix UI primitives + custom components; TipTap for rich-text annotations

### Frontend design system — *Registry*

Full spec: [`docs/reference/DESIGN.md`](docs/reference/DESIGN.md) (the
"Registry" section at the top wins; the Editorial Jurisprudence / PWr
sections below it are archive). Character: exact, sober, archival — a court
registry and a law library. Colour lives in the judgment text and the charts,
not in the chrome. Signature: the case number in mono, the same everywhere.

Shared primitives (`PageHeader`, `Headline`, `Citation`, …) live in
`frontend/components/editorial/` (barrel `@/components/editorial`); reuse
them for new surfaces. Canonical tokens live in `frontend/app/globals.css`; use the semantic
utilities:

| Role | Utility | Value |
|---|---|---|
| Page / card | `bg-background` / `bg-card` | `#F8F8F9` / `#FFFFFF` |
| Raised (inputs, hover rows) | `bg-muted` | `#F1F1F3` |
| Hairline / strong divider | `border-border` / `border-input` | `#E4E4E7` / `#C8C8CE` |
| Text: primary / secondary / muted | `text-foreground` / `text-ink-soft` / `text-ink-muted` | `#18181B` / `#52525B` / `#6B6B74` |
| Accent (law-library green) | `bg-primary`, `text-primary` | `#2E5A4B` |
| Accent tint (selection, active nav) | `bg-selection` | `#E7EEEA` |
| Brass (citation markers only) | `text-gold-text`, `border-gold` | `#765C26`, `#A8874A` |
| Destructive | `text-destructive` | `#B3261E` |

Legacy names (`oxblood`/`pwr-red`, `parchment`, `ink`, `rule`, …) still
resolve to the new values; do not add new uses — move a line to the semantic
name when you touch it.

Rules in brief: graphite neutrals, no beige/cream fills; accent only for the
primary action, the selection and at most one key figure; `rounded-md`
controls, `rounded-lg` cards; Geist for UI, Newsreader (`font-display`) only
for the page `h1` and landing headline, Geist Mono only for case numbers,
citations, IDs and code; weights 400/500, sentence case, no uppercase
tracked labels; lucide icons at `size-4`, never coloured; no glassmorphism,
gradients or coloured icon tiles; copy without em dashes, exclamation marks
or hype, PL and EN changed together.

### Database
PostgreSQL via Supabase. Main schema: `supabase/migrations/20260209000001_create_judgments_table.sql` and follow-on migrations. The `judgments` table has full-text (GIN) and semantic (pgvector HNSW) indexes — combine for hybrid search.

## Branching & Release Flow

**Current mode: main-only (solo developer).** `develop` is paused; all work targets `main` directly until further notice.

- **`main`** is the only active branch. Feature/fix branches start from `main` and PR back into `main`. Production images are built **manually** from a clean `main` via `scripts/build_and_push_prod.sh`.
- When helping with branching commands, default to creating new branches from `main` (e.g. `git switch -c feat/foo origin/main`).
- Branch protection on `main` requires CI green on seven checks: `Backend Lint`, `Backend Unit Tests`, `Frontend Lint`, `Frontend Unit Tests`, `Frontend E2E Smoke (UI-only)`, `Database Contract`, `Frontend Route Contract (Chromium)`. Use those names exactly — they are the context strings branch protection matches.
- Required checks are **strict**: a PR must be up to date with `main` before it can merge, so the checks re-run against the merged content. This is what catches a semantic conflict between two PRs that were each green on their own. Expect to `git merge origin/main` into a branch that has sat for a while and wait for a second run.
- The "1 approving review" requirement was lifted while solo — re-add it before adding contributors.
- Merge with `gh pr merge <n> --merge --delete-branch`. Squash and rebase merges are **disabled repo-side**, so `--squash` fails: every PR lands as a merge commit, which keeps the branch as its own lane in the graph and makes `git log --first-parent main` read one line per PR. `gh pr merge --admin` is only for when an unrelated, non-required check is red (e.g. transient infra).
- To wait out CI and merge unattended: `./scripts/merge_pr_when_green.sh <n>` for our own PRs (merges `main` in while behind), `./scripts/merge_dependabot_prs.sh <n>...` for Dependabot (asks `@dependabot rebase` instead of pushing). Both count a skipped required check as passed, as branch protection does.
- Releasing: tag a clean `main` and run `./scripts/build_and_push_prod.sh` (or pass `minor` / explicit version). The script bumps version, builds + pushes images, tags `prod-vX.Y.Z`. No release PR is needed in main-only mode.
- `develop` branch still exists but is dormant. Do **not** open new PRs against it; if you find one, repoint to `main`. Re-enable two-branch flow only when more contributors join.

## Production Deploy

Docker images live on Docker Hub as `${DOCKER_USERNAME}/juddges-{frontend,backend}`.

- Two images built; `backend-worker` and `backend-beat` reuse `juddges-backend` with different commands.
- Required services (deploy script health-checks): `frontend`, `backend`, `meilisearch`, `backend-worker`, `backend-beat`.
- `docker-compose.yml` declares both `image:` (Hub pulls) and `build:` (local builds).
- Image tag controlled by `JUDDGES_IMAGE_TAG` (default `latest`).

**Versioning:** annotated git tags `prod-v<semver>` (e.g. `prod-v0.1.3`) are the source of truth. `scripts/build_and_push_prod.sh` reads the latest, auto-bumps, syncs `VERSION` / `backend/pyproject.toml` / `frontend/package.json` / `.env.example`, builds + pushes, then tags.

```bash
./scripts/build_and_push_prod.sh           # patch bump
./scripts/build_and_push_prod.sh minor     # minor bump
./scripts/build_and_push_prod.sh 2.1.0     # explicit version
./scripts/deploy_prod.sh                   # deploy :latest
./scripts/deploy_prod.sh --yes             # deploy :latest, non-interactive
./scripts/deploy_prod.sh --rollback        # roll back
```

> Docker images are built **manually** via these scripts — not in GitHub Actions.

## Environment

Required `.env` keys:
- `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (service role: backend only)
- `OPENAI_API_KEY`, `BACKEND_API_KEY`
- `DATABASE_URL` (PostgreSQL — used by the persistent checkpointer)

Optional: `LANGFUSE_*` (observability), `REDIS_*` (Celery + guest sessions), `TEI_EMBEDDING_URL` (BGE-M3 query embeddings; semantic search fails without it).

## Testing

- Backend: `pytest`. Mark tests with `@pytest.mark.unit` or `@pytest.mark.integration`. Integration tests need real services (DB, Redis, OpenAI).
- Frontend: Jest (unit) + Playwright (E2E).

## Finishing a frontend change

A `Stop` hook (`.claude/settings.json` → `scripts/verify-frontend-evidence.sh
--check`) refuses to end a turn while `frontend/` differs from `origin/main`
and no evidence marker matches the current diff hash. Produce the marker with
the **frontend-verify** skill (`bash scripts/verify-frontend-evidence.sh
--record`): it builds with the route-contract env, runs
`npm run test:e2e:route-contract`, and seals
`frontend/test-results/.last-verify.json` only if the suite is green. Any later
edit under `frontend/` re-arms the gate. `SKIP_FRONTEND_VERIFY=1` disables the
check for sessions that cannot run the suite — say so in the reply when used.

## Agent browser verification (MCP)

`.mcp.json` registers a project-scoped `playwright` MCP server
(`@playwright/mcp`, pinned; `--headless --isolated`). It runs locally next to
the dev server, so an agent can drive the real UI before claiming a
frontend change is done. The Claude-in-Chrome extension is **not** a
substitute: it runs on a remote machine and cannot reach `localhost`.

- **When:** any change under `frontend/` that alters what a user sees or
  clicks. Start the dev server (`cd frontend && npm run dev`, `:3026`) and
  drive the changed flow via the `playwright` tools (`browser_navigate`,
  `browser_snapshot`, `browser_click`, …). The default mode reads the
  accessibility tree, not screenshots — assert on roles and names, the same
  locators the specs use.
- **Not a gate:** a manual pass through MCP is evidence for the PR
  description; it does not replace a route-contract spec
  (`frontend/tests/route-contract-e2e/`) for a flow that must stay green on
  every PR — that is what the Stop hook above checks. Turn a repeated
  exploration into a spec.
- **Why `--isolated`:** the profile lives in memory, so cookies and
  localStorage from one run never leak into the next and nothing is written
  to disk. Two sessions in two worktrees can run it concurrently (verified
  with two servers in parallel).
- **Signed-in flows:** pass `--storage-state=<file>` (see `STORAGE_STATE` in
  `frontend/tests/e2e/auth.setup.ts`) when the flow is behind the login wall
  on the dev server. The route-contract stub's synthetic session is only for
  the `:3006` standalone build, not for `:3026`.
- **Origins:** `--allowed-origins` is deliberately not set. The browser
  Supabase client calls the project's Supabase origin directly, so a
  localhost-only allowlist would break every signed-in flow. Do not follow
  external links during verification; the dev server is the target.

## Playwright test agents (planner / generator / healer)

`.mcp.json` also registers `playwright-test`
(`npx playwright run-test-mcp-server --config
frontend/playwright.route-contract.config.ts`), a second, distinct MCP
server from the `playwright` browser-verification one above — it drives the
test runner, not a bare browser, and is pinned to the route-contract config
so exploration targets the deterministic stub app on `:3006`, not the live
suite behind real Supabase creds (#575). `.claude/agents/playwright-test-{planner,generator,healer}.md`
were generated by `npx playwright init-agents --loop=claude` (see
`frontend/specs/README.md` for planner output, `frontend/tests/route-contract-e2e/seed.spec.ts`
for the generator's seed). Invoke them as subagents to turn an exploration
into a spec under `frontend/tests/route-contract-e2e/`, or to attempt a fix
on a failing one.

**Hard rule, no exceptions:** every spec the generator writes and every
patch the healer produces goes through review — a human or a second agent
reading the diff — before it merges; neither is ever auto-merged. A healer
patch that changes a locator, wait, or assertion without explaining *why the
UI changed* is rejected outright — a passing patch with no explanation can
be hiding a real regression instead of a stale selector.

## Code Quality

- Backend: Ruff (format + lint).
- Frontend: ESLint + Next.js config; TypeScript strict mode.
- Conventional commits. **Do not** add Claude/co-author footers to commit messages.

## Legacy Code

A few areas may still carry old terminology: generic "documents" naming where `judgments` is now canonical. Prefer `judgments`-based naming when extending.
