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
Read [`backend/packages/juddges_mcp/AGENTS.md`](backend/packages/juddges_mcp/AGENTS.md) before changing the MCP server, its keys, scopes, quotas or proxy settings, including from files outside that directory (`server.py`, tests, migrations). The rules that break silently:
- `/mcp` is mounted after the router loop and outside `API_KEY_PROTECTED_ROUTERS`; its credential is a per-user MCP key.
- Every tool needs an entry in `TOOL_SCOPES` (missing means denied) and a matching change in `docs/reference/mcp-tools.md` in the same PR.
- A new user-owned MCP table must go into `FULL_DELETION_INVENTORY`.
- `TRUSTED_PROXY=true` is paired with the `header_up` lines in the `data_stack` repo; never remove one half alone.

### Search engines and vector search
`/search` has two engines, picked by the switch above the query input and kept in `?engine=full|curated` ("Polish native" / "Comparative" in the UI; rule and rationale: [`docs/explanation/search-engines.md`](docs/explanation/search-engines.md)):
- **Full corpus (`full`, default for signed-in users)** — Weaviate v2, Polish judgments only, signed-in users only; served by `backend/app/search_v2/`. Its embeddings (`mmlw-retrieval-e5-large`, own TEI) are separate from the pgvector path below. Read [`backend/app/search_v2/AGENTS.md`](backend/app/search_v2/AGENTS.md) before changing it.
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

Shared primitives (`Headline`, `Citation`, `Eyebrow`, …) live in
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

## Browser verification and Playwright agents

Any change under `frontend/` that alters what a user sees or clicks must be driven in the real UI through the `playwright` MCP server (dev server on `:3026`). Specs and patches from the Playwright generator and healer agents are always reviewed before merge, never auto-merged. Full rules: [`frontend/AGENTS.md`](frontend/AGENTS.md).

## Code Quality

- Backend: Ruff (format + lint).
- Frontend: ESLint + Next.js config; TypeScript strict mode.
- Conventional commits. **Do not** add Claude/co-author footers to commit messages.

## Legacy Code

A few areas may still carry old terminology: generic "documents" naming where `judgments` is now canonical. Prefer `judgments`-based naming when extending.
