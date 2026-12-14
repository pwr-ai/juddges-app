# Environment Configuration Strategy

This document explains the environment file strategy used in the Juddges App.

## File Structure

The project uses a **simple two-file strategy** for environment configuration:

### 1. `.env.example` (COMMITTED)
- **Purpose**: Template showing all available environment variables
- **Tracked**: YES - committed to git
- **Contains**: Variable names with NO actual values (or example values)
- **Usage**: Reference for developers to create their own `.env` file

### 2. `.env` (GITIGNORED)
- **Purpose**: Contains all actual configuration values
- **Tracked**: NO - gitignored (never commit this file)
- **Contains**: All actual values including secrets, API keys, and configuration
- **Usage**: Your working configuration file used by Docker Compose and the application

## Getting Started

### For New Developers

1. **Copy the template**:
   ```bash
   cp .env.example .env
   ```

2. **Edit `.env`** with your actual values:
   - Add your Supabase URL and keys
   - Add your OpenAI API key
   - Add database URLs
   - Set port numbers (or keep defaults)
   - Add any other required configuration

3. **Start services**:
   ```bash
   # Development
   docker compose -f docker-compose.dev.yml up -d

   # Production
   docker compose up -d
   ```

   Dev and prod can run side by side on one host. Each file pins its own
   Compose project name (`juddges-dev` / `juddges-app`) with a top-level
   `name:`, so their containers, `ps`, `logs` and `--remove-orphans` never
   touch each other. Do not set `COMPOSE_PROJECT_NAME` in `.env`: both files
   read it, and it outranks `name:`, collapsing the two stacks into one project.

### For Production Deployment

1. Copy `.env.example` to `.env` on your production server
2. Fill in production credentials in `.env`
3. Ensure `.env` has appropriate file permissions (e.g., `chmod 600 .env`)
4. Start services with `docker compose up -d`

## What Goes Where?

### `.env.example` (Committed - Template)
Contains variable names and example/documentation values:
- `SUPABASE_URL=your_supabase_url_here`
- `OPENAI_API_KEY=sk-...`
- `PORT=3007`
- `ENABLE_CHAT=true`

**Important**: Never put real secrets in `.env.example`!

### `.env` (Gitignored - Actual Values)
Contains your real configuration:
- Supabase URL and keys (actual values)
- OpenAI API key (actual value)
- Database passwords (actual values)
- Port numbers (your preferences)
- Feature flags (your settings)
- All other configuration

## Docker Compose Integration

Both `docker-compose.yml` and `docker-compose.dev.yml` load `.env`:

```yaml
services:
  frontend:
    env_file:
      - .env
```

If `.env` doesn't exist, Docker Compose will fail with an error. You must create it from `.env.example`.

## Frontend runtime configuration (`NEXT_PUBLIC_*`)

Next.js inlines every static `process.env.NEXT_PUBLIC_*` reference at build
time, and statically prerendered pages ship that value inside their HTML. For
a Docker image that would mean the Supabase URL and anon key are frozen at
`docker build` and cannot be changed by `docker compose` without a rebuild.

The frontend therefore treats `NEXT_PUBLIC_API_BASE_URL`,
`NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` as **runtime**
configuration:

| Piece | Role |
|---|---|
| `frontend/lib/env/server.ts` | Server-side reader. Uses computed lookups (`process.env[name]`), which Next.js never inlines, so the running container's env wins. Falls back to `SUPABASE_URL` / `SUPABASE_ANON_KEY` / `BACKEND_URL`. |
| `GET /runtime-env.js` (`frontend/app/runtime-env.js/route.ts`) | `force-dynamic`, `Cache-Control: no-store`. Serves the same values as a script that merges into `window.__env`. |
| `frontend/app/layout.tsx` | Inlines a baseline `window.__env` and then loads `/runtime-env.js` synchronously in `<head>`, before any React code. |
| `frontend/lib/env/client.ts` | Browser reader: `window.__env` first, `process.env` fallback. |
| `frontend/docker-entrypoint.sh` | Exports the three variables (`SUPABASE_URL` / `SUPABASE_ANON_KEY` accepted as aliases) and **exits 1** when the Supabase pair is missing, so a misconfigured container fails at start instead of serving a broken UI. Nothing in `.next` is patched. |
| `frontend/lib/supabase/client.ts` | Throws a named `Supabase browser configuration is missing: …` error pointing at `/runtime-env.js` instead of the generic `@supabase/ssr` message. |

Rules when touching this code:

- Never read `process.env.NEXT_PUBLIC_SUPABASE_URL` directly in server code.
  Go through `getSupabasePublicConfig()` / `readPublicEnv()` from
  `@/lib/env/server`.
- `/runtime-env.js` must stay reachable before login. The middleware matcher
  skips `*.js` paths and the service worker refuses to cache `no-store`
  responses; keep both invariants.
- The build args in `frontend/Dockerfile` and `scripts/build_and_push_prod.sh`
  only seed the inline baseline. An image built without them still works once
  the container has the variables.
- The inline baseline of a *prerendered* page is whatever the build had, and it
  is shipped to every visitor. Release builds therefore pass only the Supabase
  pair; `NEXT_PUBLIC_API_BASE_URL` is runtime-only (no browser code reads it;
  browser calls go through same-origin `/api/*` BFF routes). Two guards stop a
  dev value such as `http://localhost:8004` from being baked in (#578):
  `validate_public_build_env` in `scripts/build_and_push_prod.sh` (before the
  release commit) and `frontend/scripts/assert-no-local-origins.js` in the
  Dockerfile builder stage (scans `.next/static/**/*.js` and
  `.next/server/app/**/*.{html,rsc}`; `ALLOW_LOCAL_ORIGINS=1` opts out for a
  machine-local image).
- The build guard covers the build only, and only the files it scans
  (`.next/static/**/*.js`, `.next/server/app/**/*.{html,rsc}`). docker-compose
  `env_file: .env` can still inject a dev `localhost` `NEXT_PUBLIC_API_BASE_URL`
  at runtime, so deployers must set production values in `.env` as well.
- Browser code must not build backend URLs from `NEXT_PUBLIC_API_BASE_URL`;
  call the app's own `/api/...` route with a relative path instead.
- `/runtime-env.js` omits unset keys, so it never overwrites a baseline value
  with an empty string. The service worker bypasses the path explicitly
  (`RUNTIME_ENV_PATH` in `frontend/public/sw.js`).

## `CHANGELOG_DIR`

Directory of `prod-v<semver>.md` release notes read by `/changelog`, its RSS feed
and `/changelog/[version]` (`frontend/lib/changelog.ts`). Default:
`<cwd>/../release-notes`. The frontend image sets it to `/app/release-notes`
(copied from the `release-notes` build context, which the build requires; see
the deployment how-to). The pages are prerendered at build time, so the
variable matters for `next build`, not only for the running container. A missing
directory is logged once per process and `/changelog` renders empty.

## Best Practices

### DO
- ✓ Always copy from `.env.example` to `.env` when starting
- ✓ Keep `.env.example` up to date with new variables (but no real values)
- ✓ Document what each variable does in `.env.example` using comments
- ✓ Set appropriate file permissions on `.env` (e.g., `chmod 600 .env`)
- ✓ Use strong, unique values for secrets in `.env`

### DON'T
- ✗ **NEVER commit `.env` to git** (it's in .gitignore for a reason)
- ✗ Don't put real secrets or passwords in `.env.example`
- ✗ Don't share your `.env` file with others (they should create their own)
- ✗ Don't use `.env.example` directly (copy it to `.env` first)
- ✗ Don't commit any file with "env" in the name except `.env.example`

## Updating Configuration

### Adding a New Variable

When you add a new environment variable:

1. Add it to your `.env` with the actual value
2. Add it to `.env.example` with a placeholder/example value
3. Commit the `.env.example` changes (but never `.env`)
4. Document the variable in this file if it's complex

### Changing Existing Variables

Just edit your `.env` file directly. Changes take effect after restarting the services:

```bash
# Restart all services
docker compose down
docker compose up -d

# Or restart specific service
docker compose restart backend
```

## Troubleshooting

### "Environment variable not set"
- Check if the variable exists in your `.env` file
- Verify the variable name matches what the application expects
- Ensure there are no typos or extra spaces

### "Service can't connect" or "Authentication failed"
- Verify secrets in `.env` are correct (API keys, passwords, URLs)
- Check that URLs don't have trailing slashes unless required
- Ensure Supabase keys match your project

### "File not found: .env"
- You need to create `.env` from `.env.example`:
  ```bash
  cp .env.example .env
  ```
- Then edit `.env` with your actual values

### Checking Final Configuration

View the final merged configuration (useful for debugging):
```bash
docker compose config
```

## Migration from Three-File Strategy

If you previously used `.env.defaults`, `.env.local`, and `.env.secrets`:

1. **Merge all values** into a single `.env` file:
   ```bash
   # Start with defaults
   cp .env.defaults .env

   # Append local overrides (if they exist)
   cat .env.local >> .env 2>/dev/null || true

   # Append secrets (if they exist)
   cat .env.secrets >> .env 2>/dev/null || true
   ```

2. **Remove duplicate lines** from `.env` (keep the last occurrence of each variable)

3. **Clean up old files**:
   ```bash
   rm .env.defaults .env.local .env.secrets
   ```

4. **Update `.env.example`** with all variable names but no real values

5. **Test your configuration**:
   ```bash
   docker compose -f docker-compose.dev.yml config
   ```

## Security Best Practices

### File Permissions
```bash
# Lock down .env to only your user
chmod 600 .env

# Ensure .env is in .gitignore
grep -q "^\.env$" .gitignore || echo ".env" >> .gitignore
```

### Secrets Management
- Never commit `.env` to version control
- Use different `.env` files for different environments (dev, staging, prod)
- Rotate secrets regularly
- Use strong, random values for passwords and tokens
- Consider using a secrets manager (AWS Secrets Manager, HashiCorp Vault) for production

## Required vs Optional Variables (dev vs prod)

`backend/app/server.py:validate_environment_variables` enforces this matrix at
startup. `PYTHON_ENV=production` switches the stricter prod rules on.

| Variable | Dev | Prod | Notes |
|---|---|---|---|
| `BACKEND_API_KEY` | **Required** | **Required** | Missing → startup aborts (`ValueError`) in any env. |
| `OPENAI_API_KEY` | **Required** | **Required** | |
| `SUPABASE_URL` | **Required** | **Required** | |
| `SUPABASE_SERVICE_ROLE_KEY` | **Required** | **Required** | |
| `REDIS_AUTH` | Optional (silent) | **Required** | Prod startup aborts (`SystemExit`) if unset — guest sessions would run on an unauthenticated Redis. |
| `LANGCHAIN_CACHE_DATABASE_URL` | Optional (silent) | **Required\*** | \*Satisfied by `DATABASE_URL` (the cache falls back to it). Prod aborts only if *both* are unset — a disabled LLM cache doubles OpenAI cost and adds latency. |
| `MEILISEARCH_SEARCH_KEY` / `MEILISEARCH_ADMIN_KEY` | Optional (silent) | **Required if wired** | Prod aborts only when `MEILISEARCH_URL` is set but no key is configured. |
| `DATABASE_URL` | Optional | Optional | Also the default source for the LLM cache (above). Without it the checkpointer falls back to in-memory. |
| `REDIS_HOST` / `REDIS_PORT` | Optional | Optional | |
| `MEILISEARCH_URL` / `MEILISEARCH_INDEX_NAME` | Optional | Optional | |
| `LANGFUSE_PUBLIC_KEY` / `LANGFUSE_SECRET_KEY` / `LANGFUSE_HOST` | Optional | Optional | Observability only. |
| `ENABLE_LANGFUSE` | Optional | Optional | Master switch for Langfuse tracing. `false`/`0`/`no`/`off` disables it even with keys set. Unset: on iff both Langfuse keys are real (placeholders are ignored). See [Self-hosted Langfuse](../how-to/self-hosted-langfuse.md). |
| `PYTHON_ENV` | Optional | Optional | Selects dev vs prod rules above (`production` enables strict mode). |
| `GUNICORN_WORKERS` / `GUNICORN_MAX_WORKERS` | n/a | Optional | Prod image only (`backend/docker/start-gunicorn.sh`). Unset workers → `(2 * cgroup CPU limit) + 1`, capped at `GUNICORN_MAX_WORKERS` (default 8). Read by the entrypoint, not `validate_environment_variables`. |

Genuinely-optional misses log at **INFO** in dev (quiet local startup) and
**WARNING** in prod (so real gaps are visible). Production-required misses are
**fatal** — the process exits rather than silently degrading.

## Sentry

All optional; Sentry is a no-op without a DSN. Procedure:
[configure Sentry](../how-to/configure-sentry.md).

| Variable | Surface | Notes |
|---|---|---|
| `SENTRY_DSN` | backend, worker, beat, frontend server/edge | Runtime. |
| `NEXT_PUBLIC_SENTRY_DSN` | browser | Runtime, served by `/runtime-env.js`; restart, no rebuild. |
| `SENTRY_TRACES_SAMPLE_RATE` / `NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE` | server / browser | Fraction in 0-1, default `0.1`; invalid values fall back to `0.1`. |
| `SENTRY_RELEASE` | all | Optional override. Default: `prod-v<APP_VERSION>`, then `GIT_SHA`. Keep empty in prod. |
| `NEXT_PUBLIC_SENTRY_RELEASE` | browser | Optional; defaults to the server-side resolved release. |
| `SENTRY_AUTH_TOKEN` / `SENTRY_ORG` / `SENTRY_PROJECT` | release build only | Source-map upload; all three required, otherwise skipped. Token is a BuildKit secret, never a runtime variable. |

## Database connection pooling (`DATABASE_URL`)

`DATABASE_URL` is consumed by short-lived, per-request paths (LangGraph
checkpointer pool in `backend/app/server.py`, the LLM cache, health checks,
maintenance `VACUUM ANALYZE`). For that traffic pattern point it at the Supabase
**transaction pooler** (host `...pooler.supabase.com`, **port 6543**), not the
direct connection (port 5432):

```
DATABASE_URL="postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres"
```

- **Transaction mode (6543)** returns a connection to the pool after every
  transaction, so bursty request traffic doesn't exhaust Postgres backends and
  p99 latency stays flat. This is the default choice for the backend.
- **Prepared statements are unsupported in transaction mode.** The checkpointer
  pool already sets `prepare_threshold=None` (see `server.py`, kwargs on
  `AsyncConnectionPool`), so it is transaction-pooler-safe out of the box. Any
  new psycopg pool added against `DATABASE_URL` must do the same.
- **Use the session pooler (5432) only** for a client that genuinely needs
  server-side prepared statements or session-scoped state — e.g. if
  `langgraph-checkpoint-postgres` is ever run without `prepare_threshold=None`.
  Keep that on a separate URL rather than downgrading the shared `DATABASE_URL`.
- **Checkpoint tables are pre-created and locked down by a migration.**
  `20261110000001_secure_langgraph_checkpoints.sql` creates the LangGraph tables
  (`checkpoints`, `checkpoint_blobs`, `checkpoint_writes`,
  `checkpoint_migrations`), enables RLS with no policies and revokes all
  privileges from `PUBLIC`, `anon`, `authenticated` and `service_role`, so agent
  state is not reachable through PostgREST. It leaves `checkpoint_migrations`
  empty on purpose: the lifespan in `server.py` still calls
  `AsyncPostgresSaver.setup()` on every boot, which applies the migrations not
  yet recorded there (v0–9 on `langgraph-checkpoint-postgres` 3.x) and is a
  no-op afterwards. The backend connects as the owning role from `DATABASE_URL`,
  which keeps access. That role needs `CREATE` on the `public` schema, and three
  of the library's migrations use `CREATE INDEX CONCURRENTLY`. If a library
  upgrade adds a table, extend the migration (guarded by
  `backend/tests/db/test_checkpoint_privileges.py`). If `setup()` fails, startup
  logs `PostgreSQL connection failed: ...` and falls back to the in-memory
  checkpointer; sessions then survive only until the next restart.

> Verify in your deployment: the running backend's `DATABASE_URL` host contains
> `pooler.supabase.com` and the port is `6543`. If it points at `db.<ref>...:5432`
> (the direct connection), bursty traffic can exhaust connections under load.

## See Also

- `.env.example` - Complete reference of all configuration options
- `docker-compose.yml` - Production service configuration
- `docker-compose.dev.yml` - Development service configuration
- `CLAUDE.md` - Project overview and development commands
- [`seo-metadata.md`](./seo-metadata.md) - SEO/metadata; set `NEXT_PUBLIC_SITE_URL` in production for canonical/OG/sitemap URLs
