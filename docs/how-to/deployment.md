# Deployment Guide

Complete guide for setting up, developing, building, releasing, and deploying Juddges App using Docker.

---

## Table of Contents

1. [Prerequisites](#1-prerequisites)
2. [Initial Setup](#2-initial-setup)
3. [Development (Local with Hot Reload)](#3-development-local-with-hot-reload)
4. [Local Build & Deploy](#4-local-build-deploy)
5. [Versioned Releases (SemVer)](#5-versioned-releases-semver)
6. [Production Deployment (Registry Images)](#6-production-deployment-registry-images)
7. [Rollback](#7-rollback)
8. [Monitoring & Troubleshooting](#8-monitoring-troubleshooting)
9. [Script Reference](#9-script-reference)

---

## 1. Prerequisites

| Tool | Version | Check |
|------|---------|-------|
| Docker | 24+ | `docker --version` |
| Docker Compose | v2+ | `docker compose version` |
| Git | 2.30+ | `git --version` |
| Docker Hub account | — | `docker login` |

Server requirements for production:
- 8 GB RAM minimum (16 GB recommended — backend alone reserves 12 GB)
- 4 CPU cores minimum (backend reserves 4)
- 30 GB disk space

---

## 2. Initial Setup

### Clone and configure

```bash
git clone <repository-url>
cd juddges-app

# Create environment file from template
cp .env.example .env
```

### Edit `.env` with your credentials

At minimum, set:

```bash
# Supabase (database + auth + vector search)
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

# LLM
OPENAI_API_KEY=sk-...

# Backend auth
BACKEND_API_KEY=your-backend-api-key

# Docker Hub (for build & deploy scripts)
DOCKER_USERNAME=your-dockerhub-username
DOCKER_TOKEN=your-dockerhub-access-token
```

### Verify Docker is working

```bash
docker compose config --quiet && echo "Config OK"
```

---

## 3. Development (Local with Hot Reload)

Use the dev helper script with `docker-compose.dev.yml`.

```bash
# Start dev environment
./scripts/deploy_dev.sh start
```

### Dev ports

| Service | URL |
|---------|-----|
| Frontend | http://localhost:3007 |
| Backend API | http://localhost:8004 |
| API Docs (Swagger) | http://localhost:8004/docs |

### Common dev commands

```bash
./scripts/deploy_dev.sh stop       # Stop all services
./scripts/deploy_dev.sh restart    # Restart all services
./scripts/deploy_dev.sh logs-f     # Follow logs
./scripts/deploy_dev.sh status     # Show container status
./scripts/deploy_dev.sh rebuild    # Rebuild images from scratch
./scripts/deploy_dev.sh shell-be   # Shell into backend container
./scripts/deploy_dev.sh shell-fe   # Shell into frontend container
./scripts/deploy_dev.sh test-be    # Run backend tests (pytest)
./scripts/deploy_dev.sh test-fe    # Run frontend tests (jest)
./scripts/deploy_dev.sh clean      # Remove containers and volumes
```

### Hot reload behavior

- **Backend**: Python source mounted at `/app`, Uvicorn runs with auto-reload
- **Frontend**: `frontend/` mounted at `/app`, Next.js dev server handles HMR
- **Worker**: Celery worker shares the backend volume mount
- Dependency or Dockerfile changes require `./scripts/deploy_dev.sh rebuild`

### Running dev next to production

Dev and prod can run on the same host at the same time:

- **Separate Compose projects.** `docker-compose.dev.yml` pins `name: juddges-dev`
  and `docker-compose.yml` pins `name: juddges-app`, so `ps`, `logs`, `down` and
  `--remove-orphans` on one never reach the other. `COMPOSE_PROJECT_NAME` must
  not be set in `.env` or the shell: it outranks `name:` and collapses both stacks
  into one project. `deploy_dev.sh` refuses to run when it detects that.
- **Separate infrastructure.** Dev has its own Redis, Meilisearch, volumes and
  network (`juddges-app-dev-network`), and does not join `data_stack_network`, so
  Caddy never exposes it.
- **Shared Supabase.** Both stacks read the same `.env`, so dev reads and writes
  production data.
- **No beat in dev.** Because the database is shared, the dev worker runs without
  `--beat`: a dev beat would fire the whole `beat_schedule` a second time
  (duplicate `digest.send` mails, double maintenance runs). Scheduled work runs
  only in prod's `backend-beat`; queue a task by hand from the dev worker when
  you need one.

---

## 4. Local Build & Deploy

For a production-like local build without version bumps or registry pushes:

```bash
docker compose up -d --build
```

### Building the frontend image by hand

`/changelog` reads the repo-root `release-notes/` directory, which is outside the frontend build context (`./frontend`). The production target therefore needs it as a named build context, and the build fails without it (#879):

```bash
docker build --target production \
  --build-context release-notes=./release-notes \
  -t juddges-frontend:local frontend
```

`docker compose build` and `scripts/build_and_push_prod.sh` already pass it (`additional_contexts` / `--build-context`). Development-target builds do not need it.

### Local production ports

| Service | Port | Notes |
|---------|------|-------|
| Frontend | 3006 (exposed internally) | Accessed via nginx-proxy or `docker compose exec` |
| Backend API | 8002 (exposed internally) | Same |
| Backend Worker | — | No port (Celery process) |

> **Note**: Production compose uses `expose` instead of `ports` because services sit behind nginx-proxy. For direct access during local testing, temporarily switch `expose` to `ports` or use `docker compose exec`.

---

## 5. Versioned Releases (SemVer)

> **Important**: Releases are cut from `main` only. Before running this script, the work to be released must already be merged from `develop` into `main` via a release PR (`release: vX.Y.Z`). See [Section 13 — CI/CD Pipeline](#13-cicd-pipeline) for the full branching flow.

The release flow is handled by `scripts/build_and_push_prod.sh`. It performs version bumping, file sync, Docker build + push, and git tagging in a single interactive script.

### Usage

```bash
git checkout main && git pull                  # always run from clean main
./scripts/build_and_push_prod.sh              # Auto-increment patch (0.0.2 -> 0.0.3)
./scripts/build_and_push_prod.sh patch         # Same as above
./scripts/build_and_push_prod.sh minor         # Increment minor (0.0.3 -> 0.1.0)
./scripts/build_and_push_prod.sh major         # Increment major (0.1.0 -> 1.0.0)
./scripts/build_and_push_prod.sh 2.1.0         # Use explicit version
```

### What the script does

1. Fetches `origin/main` and tags, and **refuses to run** unless `HEAD` is exactly `origin/main` with a clean working tree. The images are built from the release commit, so anything else would ship code `main` never had.
2. Reads the latest `prod-v*` git tag to determine current version (legacy `v*` fallback), calculates the next one, and refuses a version whose tag already exists
3. Confirms with the user before proceeding (skipped with `--yes`)
4. Loads `.env`, then the optional gitignored `.env.release` on top of it, and **refuses** a frontend `NEXT_PUBLIC_*` build arg that points at `localhost` / `127.x` / `0.0.0.0` / `[::1]` (#578); then logs into Docker Hub. Missing credentials or a dev URL fail before anything is public. Put release-only overrides (e.g. a different Supabase project) in `.env.release` rather than editing your dev `.env`. `NEXT_PUBLIC_API_BASE_URL` is not a build arg at all: it is runtime-only.
5. **Syncs version** across all project files (see table below) and generates release notes
6. Commits them as `release: prod-v<version>` and **pushes that commit to `main` before building**. If the push is rejected (`main` moved since step 1), the commit is undone locally and the script exits without building or pushing anything — pull and run it again.
7. Builds and pushes two Docker images from that commit (tagged with version + `latest`):
   - `<username>/juddges-frontend:<version>`
   - `<username>/juddges-backend:<version>`
   The frontend image build itself fails if its browser-facing output (client chunks, prerendered HTML/RSC) contains a local origin (`frontend/scripts/assert-no-local-origins.js`, run in the Dockerfile builder stage). For an image that never leaves your machine, `--build-arg ALLOW_LOCAL_ORIGINS=1` skips it.
8. Creates and pushes the annotated tag `prod-v<version>` last, so a tag only exists once its images are on Docker Hub

Why this order: image builds take minutes, and other PRs merge into `main` meanwhile. When the commit was pushed *after* the build, a moved `main` rejected it after the images were already public, leaving images with no tag and no release commit on `main` (prod-v1.5.23 and prod-v1.5.24 both hit this).

If a build fails after step 6, `main` carries the version bump without a tag. Rerun with the explicit version (`./scripts/build_and_push_prod.sh <version>`): the version files are already in place, so it skips the commit and goes straight to building and tagging.

### Version files kept in sync

| File | Field | Example |
|------|-------|---------|
| `VERSION` | Plain text | `1.2.3` |
| `backend/pyproject.toml` | `[project] version = "..."` | `version = "1.2.3"` |
| `backend/uv.lock` | Re-locked with `uv lock` (pinned uv 0.13.1, in a container) — the lock records the root project version, so CI's `uv sync --locked` would fail without it; dependency pins are unchanged | `version = "1.2.3"` under `name = "juddges"` |
| `frontend/package.json` | `"version": "..."` | `"version": "1.2.3"` |
| `.env.example` | `JUDDGES_IMAGE_TAG` comment | `# JUDDGES_IMAGE_TAG=1.2.3` |

### Docker images

The backend image is shared by two services:
- `backend` — runs the FastAPI API server
- `backend-worker` — runs `celery -A app.workers worker` (same image, different command)

The backend image bakes the release version in as `APP_VERSION` (a build arg the
build script sets), so `GET /health` and `/health/healthz` report it, e.g.
`"version":"1.2.3"`. Before pushing, `scripts/smoke_test_images.sh` refuses an
image whose `/health` reports a version other than the tag being released. An
image built without the arg (e.g. a local `docker compose up --build`) reports
`"unknown"`; a runtime `APP_VERSION` env var overrides the baked value.

---

## 6. Production Deployment (Registry Images)

After a versioned release, deploy on any server by pulling images from Docker Hub.

### First-time server setup

```bash
git clone <repository-url>
cd juddges-app
cp .env.example .env
# Edit .env with production credentials
```

### Deploy with the deploy script

```bash
./scripts/deploy_prod.sh              # Deploy :latest
./scripts/deploy_prod.sh 0.2.0        # Deploy specific version
./scripts/deploy_prod.sh --status     # Show running containers
./scripts/deploy_prod.sh --yes        # Non-interactive (skip confirmations)
./scripts/deploy_prod.sh -y --rollback  # Non-interactive rollback
```

`--yes` / `-y` mirrors the same flag on `build_and_push_prod.sh`. Without it the script
asks `Deploy v<tag>? [y/N]`, and `read` fails outright when there is no stdin — under
`set -e` the script then exits 1 before pulling anything. Use `--yes` whenever the deploy
runs from CI, a cron job, or a backgrounded shell.

### What the deploy script does

1. Loads `.env` for `DOCKER_USERNAME`
2. Pulls both images at the specified tag
3. Stops existing containers gracefully (30s timeout)
4. Starts services with `JUDDGES_IMAGE_TAG` set to the target version
5. Waits up to 120s until every required service is `healthy` (or `running`, for a service without a healthcheck). A container still in `health: starting` does not count, so the post-deploy probes below no longer fire while gunicorn is booting.
6. Logs the deployment to `.deploy-history`

### Manual deployment (without the script)

```bash
export JUDDGES_IMAGE_TAG=1.2.3
docker compose pull
docker compose up -d
```

### Deploy with SSL (nginx-proxy)

For HTTPS with automatic Let's Encrypt certificates, set in `.env`:

```bash
VIRTUAL_HOST_FRONTEND=app.yourdomain.com
VIRTUAL_PORT_FRONTEND=3006
VIRTUAL_HOST_BACKEND=api.yourdomain.com
VIRTUAL_PORT_BACKEND=8002
LETSENCRYPT_EMAIL=you@example.com
```

The production `docker-compose.yml` already includes `VIRTUAL_HOST`, `VIRTUAL_PORT`, and `LETSENCRYPT_*` environment variables. Requires the `nginx-router_proxy-tier` external Docker network from [nginx-proxy](https://github.com/nginx-proxy/nginx-proxy).

### Verify deployment

```bash
# Service status
docker compose ps

# Health checks (run inside the containers: prod publishes no host ports,
# so a host-side curl to localhost:3006/8002 may reach an unrelated process)
docker compose exec backend python -c "import urllib.request; print(urllib.request.urlopen('http://localhost:8002/health/healthz').status)"
docker compose exec frontend node -e "require('http').get('http://127.0.0.1:3006/', (r) => { console.log(r.statusCode); process.exit(r.statusCode === 200 ? 0 : 1) })"
```

---

## 7. Rollback

### Using the deploy script

```bash
./scripts/deploy_prod.sh --rollback
```

This reads `.deploy-history` to find the previous version and redeploys it (with confirmation).

### Manual rollback to a specific version

```bash
./scripts/deploy_prod.sh 1.2.2
```

### Roll back from a broken local build

```bash
docker compose down
docker compose up -d --build
```

### Revert a git release

```bash
# Revert the release commit
git revert HEAD

# Delete the tag locally and remotely
git tag -d v1.2.3
git push origin :refs/tags/v1.2.3
```

---

## 8. Monitoring & Troubleshooting

### View logs

```bash
# All services
docker compose logs -f

# Specific service
docker compose logs -f backend
docker compose logs -f frontend
docker compose logs -f backend-worker

# Last 100 lines
docker compose logs --tail=100 backend
```

### Restart services

```bash
# All
docker compose restart

# Single service
docker compose restart backend
```

### Check resource usage

```bash
docker stats --no-stream
```

### Common issues

| Problem | Diagnosis | Fix |
|---------|-----------|-----|
| Service won't start | `docker compose logs <service>` | Check `.env` vars, rebuild |
| Health check failing | `docker compose ps`, then `docker compose logs <service>` | Wait for `start_period` (40-60s), check dependencies |
| Out of disk space | `docker system df` | `docker system prune -f` |
| Image pull fails | `docker login` | Re-authenticate with Docker Hub |
| Port conflict | `lsof -i :8004` | Change port in `.env` or stop conflicting process |
| Frontend can't reach backend | Check `NEXT_PUBLIC_API_BASE_URL` | Ensure it points to the correct backend URL |
| Browser shows `@supabase/ssr: Your project's URL and API key are required` | `curl -s https://<frontend>/runtime-env.js` is missing the Supabase values | Set `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` in `.env` and restart the frontend container; no rebuild needed (see [environment-configuration.md](../reference/environment-configuration.md#frontend-runtime-configuration-next_public)) |
| Celery worker not processing | `docker compose logs backend-worker` | Check Redis connection, restart worker |

### Docker cleanup

```bash
# Remove stopped containers
docker container prune -f

# Remove unused images
docker image prune -f

# Remove unused volumes (careful — deletes data!)
docker volume prune -f

# Remove everything unused
docker system prune -f --volumes
```

---

## 9. Script Reference

| Script | Purpose | When to use |
|--------|---------|-------------|
| `./scripts/deploy_dev.sh` | Development environment with hot reload (project `juddges-dev`) | Day-to-day development, also next to prod |
| `./scripts/build_and_push_prod.sh` | SemVer release: version sync, Docker build + push, git tag | Releasing a new version |
| `./scripts/deploy_prod.sh` | Pull from Docker Hub and deploy on production host | Deploying to production |

### Release decision tree

```
Need to release a new version?
  |
  +--> Yes --> ./scripts/build_and_push_prod.sh
  |             |
  |             +--> Syncs version files
  |             +--> Builds + pushes Docker images
  |             +--> Creates git tag
  |             +--> Then deploy: ./scripts/deploy_prod.sh <version>
  |
  +--> No, just test production build locally --> docker compose up -d --build
  |
  +--> No, just developing --> ./scripts/deploy_dev.sh start
```

### Environment overview

| Environment | Compose file | Images from | Frontend | Backend | Worker |
|-------------|-------------|-------------|----------|---------|--------|
| Development | `docker-compose.dev.yml` | Local build + hot reload | :3007 | :8004 | (no port) |
| Production (local build) | `docker-compose.yml` | Local `docker compose build` | :3006* | :8002* | (no port) |
| Production (registry) | `docker-compose.yml` | Docker Hub | :3006* | :8002* | (no port) |

\* Production ports are `expose`d internally (behind nginx-proxy), not mapped to the host by default.

---

## 10. Architecture Overview

```
┌──────────────────────────────────────────────────────────┐
│                    Production Host                        │
│                                                          │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  │
│  │   Frontend   │  │   Backend    │  │  Meilisearch  │  │
│  │  (Next.js)   │  │  (FastAPI)   │  │   (Search)    │  │
│  │  Port: 3006  │  │  Port: 8002  │  │  Port: 7700   │  │
│  └──────┬───────┘  └──────┬───────┘  └──────────────┘  │
│         │                  │                             │
│         │          ┌───────┴───────┐                     │
│         │          │               │                     │
│         │   ┌──────▼──────┐ ┌─────▼──────┐             │
│         │   │   Worker    │ │   Beat     │             │
│         │   │  (Celery)   │ │ (Scheduler)│             │
│         │   └─────────────┘ └────────────┘             │
│         │                                               │
│  ┌──────▼───────────────────────────────────────────┐  │
│  │              Docker Network (app-network)         │  │
│  └──────────────────────────────────────────────────┘  │
│                                                          │
│  External Services:                                      │
│  - Supabase (PostgreSQL + Auth + pgvector)              │
│  - Redis (Celery broker)                                │
│  - OpenAI API (embeddings + LLM)                        │
│  - Cohere API (reranking, optional)                     │
│  - Langfuse (observability, optional)                   │
└──────────────────────────────────────────────────────────┘
```

### Service Summary

| Service | Image | Port | Purpose |
|---------|-------|------|---------|
| `frontend` | `juddges-frontend` | 3006 | Next.js standalone server |
| `backend` | `juddges-backend` | 8002 | FastAPI under Gunicorn (worker count below) |
| `backend-worker` | `juddges-backend` (shared) | — | Celery async task worker |
| `backend-beat` | `juddges-backend` (shared) | — | Celery periodic task scheduler |
| `meilisearch` | `getmeili/meilisearch:v1.13` | 7700 | Autocomplete search engine |

---

## 11. Health Checks

All production services include health checks:

| Service | Check | Interval | Timeout | Retries | Start Period |
|---------|-------|----------|---------|---------|--------------|
| Frontend | HTTP GET `127.0.0.1:3006` | 30s | 10s | 3 | 40s |
| Backend | HTTP GET `/health/healthz` | 30s | 10s | 3 | 40s |
| Worker | `celery inspect ping` | 60s | 30s | 3 | 60s |
| Meilisearch | HTTP GET `/health` | 30s | 5s | 3 | — |

```bash
# All services
docker compose ps

# Specific service health
docker inspect --format='{{.State.Health.Status}}' juddges-app-backend-1

# Health check logs
docker inspect --format='{{range .State.Health.Log}}{{.Output}}{{end}}' juddges-app-backend-1
```

### Backend Health Endpoints

| Endpoint | Auth | Purpose |
|----------|------|---------|
| `GET /health/healthz` | None | Basic liveness (used by Docker) |
| `GET /health/status` | API Key | Detailed status with service checks |
| `POST /health/status/invalidate` | API Key | Drop the status cache (and the LLM probe cache) |

`/health/status` checks redis, postgresql (critical), supabase, celery,
langfuse, meilisearch and **`llm`** (optional). The `llm` probe calls the
token-free `GET {base_url}/models` with `OPENAI_API_KEY` against every endpoint
the backend's LLM resolvers use: OpenAI (`get_llm()`) and, when set,
`LLM_BASE_URL` (`get_default_llm()`). It reports:

| `services.llm.status` | Meaning |
|---|---|
| `healthy` | Every endpoint accepted the key |
| `unhealthy` | Key missing or rejected (401/403, e.g. `invalid_project`), or an endpoint is unreachable (e.g. `LLM_BASE_URL=http://localhost:11434/v1` inside a container) |
| `degraded` | 429 (rate limit / `insufficient_quota`) or another unexpected HTTP status |

`services.llm.metadata.targets` has the per-endpoint `endpoint` (scheme, host
and port only -- URL userinfo, path and query are stripped), `http_status`,
`error_code` and `detail`; the key itself is never included. An unhealthy LLM
makes the overall status `degraded`, not `unhealthy` -- search keeps working
without it -- so read `services.llm` rather than the top-level status. The
probe result is cached for `LLM_HEALTH_CACHE_TTL_SECONDS` (default `300`) when
healthy and for `LLM_HEALTH_FAILURE_CACHE_TTL_SECONDS` (default `30`) when not;
after rotating the key, call `POST /health/status/invalidate` to re-probe now.

```bash
curl -s -H "X-API-Key: $BACKEND_API_KEY" http://localhost:8002/health/status | jq '.services.llm'
```

The release script (`scripts/build_and_push_prod.sh`) uses the same key for
release notes. If that call fails it prints a warning pointing here and falls
back to notes built from commit subjects (`generate_release_notes.py --no-llm`)
rather than aborting the release.
The generator runs through `uv run --script`, which installs its inline
dependencies (`openai`, `pydantic`), so the release host needs `uv` on `PATH`;
the script checks for it before bumping any version file.

---

## 12. Resource Limits

### Production Defaults

| Service | CPU Limit | Memory Limit | CPU Reserved | Memory Reserved |
|---------|-----------|--------------|-------------|-----------------|
| Frontend | 1 | 2 GB | 0.5 | 1 GB |
| Backend | 8 | 16 GB | 4 | 12 GB |
| Worker | 2 | 4 GB | 1 | 2 GB |
| Beat | 0.5 | 512 MB | 0.25 | 256 MB |

### Backend Worker Configuration

```
Workers:           GUNICORN_WORKERS, else min((2 * CPU limit) + 1, GUNICORN_MAX_WORKERS=8)
Timeout:           120 seconds
Graceful timeout:  30 seconds
Keep-alive:        5 seconds
Max requests:      1000 per worker (with 50 jitter)
```

The entrypoint is `backend/docker/start-gunicorn.sh`. When `GUNICORN_WORKERS`
is unset, the CPU count comes from the container's cgroup quota (the compose
`cpus: '8'` limit), not `nproc` -- `nproc` reports every host core and spawned
97 workers on a 48-core host (#547). The result is capped at
`GUNICORN_MAX_WORKERS` (default 8); an explicit `GUNICORN_WORKERS` is used
as-is. The log line `start-gunicorn: starting with N workers` records the
resolved value.

---

## 13. CI/CD Pipeline

### GitHub Actions Workflow

**File:** `.github/workflows/ci.yml`

```
Push to develop/main or PR
          │
          ├─── backend-lint (Ruff format + lint)
          ├─── backend-test (pytest -m unit)
          ├─── frontend-lint (ESLint)
          ├─── frontend-test (Jest)
          └─── docker-build (validate production build)
                    │
                    │ All pass
                    ▼
          ┌─────────────────┐
          │  Push to develop │──→ deploy-dev (tag: dev-latest)
          └─────────────────┘
          ┌─────────────────┐
          │  Push prod-v* tag│──→ deploy-prod (tag: version + latest)
          └─────────────────┘
```

### Branching Model

Two long-lived branches:

- **`main`** — production. Only release PRs (from `develop`) and `hotfix/*` PRs land here. Production images are built **only** when a `prod-v*` tag is pushed (and tags should always be cut from `main`).
- **`develop`** — integration. All in-progress feature work lands here. A push to `develop` triggers `deploy-dev`, which publishes `dev-latest` images to Docker Hub (no production impact).

Short-lived branches:

- `feature/<name>`, `fix/<name>` — branch from `develop`, PR back into `develop`.
- `hotfix/<name>` — branch from `main`, PR back into `main`. After release, back-merge `main` → `develop` so the fix isn't lost on the next release.

> **Never open a feature PR directly against `main`.** Branch protection on `main` should be configured to enforce this; see the project root README for the canonical flow.

### Release Flow

```bash
# 1. Open a PR from develop → main titled "release: vX.Y.Z" and merge it via GitHub.
#    All feature/fix work that should ship in this release must already be in develop.

# 2. Build, tag, and push from a clean main:
git checkout main && git pull
./scripts/build_and_push_prod.sh                # creates prod-vX.Y.Z tag

# 3. Pushing the prod-v* tag (the script offers to do this) triggers
#    the deploy-prod CI job, which builds versioned + :latest images.
git push origin prod-vX.Y.Z                     # if you didn't push from the script

# 4. On the production host:
./scripts/deploy_prod.sh                        # pulls :latest and restarts containers
```

### Hotfix Flow

```bash
# 1. Branch from main:
git checkout main && git pull
git checkout -b hotfix/<short-name>

# 2. Fix, commit, open a PR into main, merge.

# 3. Cut a patch release exactly as in the Release Flow above
#    (./scripts/build_and_push_prod.sh, deploy_prod.sh on the host).

# 4. Back-merge main → develop so the hotfix is included in the next release:
git checkout develop && git pull
git merge main && git push
```

---

## 14. Observability

### Langfuse Integration (Optional)

LLM call observability via Langfuse, on iff real `LANGFUSE_PUBLIC_KEY` /
`LANGFUSE_SECRET_KEY` are set and `ENABLE_LANGFUSE` is not `false`. Setup,
semantics and verification: [Self-hosted Langfuse](self-hosted-langfuse.md).

### Service Labels

Services carry `com.juddges.*` labels for identification:

```yaml
labels:
  - "com.juddges.service=application"
  - "com.juddges.service.type=frontend"
```

Watchtower auto-update labels (`com.centurylinklabs.watchtower.enable`) were removed
on 2026-09-08. Images here are built and deployed manually via
`scripts/build_and_push_prod.sh` and `scripts/deploy_prod.sh`, so Watchtower added no
value — and it actively broke deploys: when it recreated `juddges-frontend` or
`juddges-backend` after a Docker Hub push, the new containers lost their
`com.docker.compose.project` and `com.docker.compose.service` labels. `docker compose
down` could then no longer see them, and the next `docker compose up` aborted with
`Conflict. The container name "/juddges-frontend" is already in use` — after compose had
already torn down Meilisearch, Redis and the Celery containers, leaving the stack down.

The host Watchtower runs with `--label-enable`, so it only touches containers that opt
in. Removing the label is sufficient to exclude the stack entirely.

If a deploy ever fails on that name conflict again, confirm the cause with
`docker inspect <container-id> --format '{{json .Config.Labels}}'` (an empty compose
project label means Watchtower recreated it), then run
`docker rm -f juddges-frontend juddges-backend` and redeploy.

---

## Related Documentation

- [Architecture Overview](../architecture/ARCHITECTURE.md)
- [Search Architecture](../architecture/SEARCH_ARCHITECTURE.md)
- [Developer Onboarding](../getting-started/DEVELOPER_ONBOARDING.md)
- [API Reference](../api/API_REFERENCE.md)

## LLM provider (Bifrost)

Production reaches OpenAI models through the Bifrost gateway (`data_stack`
repo, `docs/how-to/bifrost-gateway.md`), which serves them from the Azure
EU data-zone deployments. The backend needs no code for it: the OpenAI SDK and
`ChatOpenAI` read the gateway from the environment.

| Variable | Value |
|---|---|
| `OPENAI_BASE_URL` | `https://bifrost.lab.augustyniak.ai/v1` (`get_llm()` and every direct `ChatOpenAI`) |
| `LLM_BASE_URL` | the same (`get_default_llm()`, the extraction worker) |
| `OPENAI_API_KEY` | the Bifrost virtual key `juddges-prod` (`BIFROST_VK_JUDDGES_PROD` in the `data_stack` `.env`) |

The key allows only the Azure `DataZoneStandard` OpenAI deployments
(`gpt-6.2-sol`, `gpt-6.2-astra`, `gpt-6.1-terra`, `gpt-6-luna`, `gpt-5.5`,
`gpt-5.4-mini`, `gpt-5-mini`) and has a 300 USD monthly budget on team
`juddges`. Once the budget is spent, Bifrost rejects every LLM call until the
monthly reset. A model name outside that list fails with
`could not auto resolve a provider`; `resolve_model_name()` already maps the
retired `gpt-5`, `gpt-5-mini` and `gpt-5-nano` names to deployed models. Add a
new model to the key's `allowed_models` in `data_stack` before setting it in
`LLM_NAME` or `LLM_MINI_NAME`.

The prod `.env` keeps the direct OpenAI key as `OPENAI_DIRECT_API_KEY`, which
no code reads. To roll back, put that key back in `OPENAI_API_KEY`, remove both
base URLs, and recreate `backend`, `backend-worker`, `backend-beat` and
`backend-worker-maintenance`. Check the switch with `/health/status`: in
`services.llm.metadata.targets` the endpoint must be
`https://bifrost.lab.augustyniak.ai`.
