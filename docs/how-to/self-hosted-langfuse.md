# Self-hosted Langfuse

Send LLM traces (chat chains, extraction, search telemetry) to a self-hosted Langfuse.

## When tracing is on

`juddges_search.langfuse_config.langfuse_enabled()` is the single decision point.
Tracing is on iff:

- `ENABLE_LANGFUSE` is not `false`, `0`, `no` or `off` (unset is fine), and
- `LANGFUSE_PUBLIC_KEY` and `LANGFUSE_SECRET_KEY` are both set to real values.

Empty keys and the `pk-your-...` / `sk-your-...` placeholders from `.env.example`
are skipped with one warning per process (no 401 retry loop). `ENABLE_LANGFUSE=false`
logs one line naming the flag. `ENABLE_LANGFUSE=true` without real keys does not
enable anything. The `langfuse` entry in `/api/health/status` reports
"not configured" in all skipped cases.

Host precedence is `LANGFUSE_BASE_URL`, then `LANGFUSE_HOST`, the same as the
Langfuse SDK (helper `langfuse_host()` in `langfuse_config.py`). The health probe
and the startup log line use it too, so they check the host the SDK really sends
to. `LANGFUSE_HOST` is the documented setting; avoid setting both.

`.env` is loaded before any chain import in both the API and the Celery workers
(`app/workers.py`), so `ENABLE_LANGFUSE` from `.env` applies to extraction too.

## Operator checklist

1. In the Langfuse UI create a project named `juddges` and generate a key pair.
2. In the prod `.env` set `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY` and
   `LANGFUSE_HOST=http://langfuse-web:3000` (service `langfuse-web` on
   `data_stack_network`).
3. Set `ENABLE_LANGFUSE=true`, or delete the `ENABLE_LANGFUSE=false` line.
4. Recreate every service that reads the env:
   `docker compose up -d --force-recreate backend backend-worker backend-worker-maintenance backend-beat`
5. Verify:
   - one chat query produces a trace in the `juddges` project;
   - one extraction job produces traces;
   - `GET /api/health/status` shows `langfuse` healthy;
   - no `401` from Langfuse in the logs of `backend` **and** the workers
     (`docker compose logs backend backend-worker backend-worker-maintenance backend-beat`).

### Blocker: worker network

`backend-worker`, `backend-worker-maintenance` and `backend-beat` are only on
`app-network` in `docker-compose.yml`, so they cannot resolve `langfuse-web`.
Chat traces (backend) will work; **extraction tracing will not work until the
workers can resolve `langfuse-web`** (they must also join `data_stack_network`, or Langfuse must be reached another way). This
is an infrastructure decision for the operator; the repo does not change it.

## Troubleshooting

- **401 Unauthorized in logs**: keys belong to another project or are
  placeholders. Re-check step 1-2 and recreate the services.
- **No traces, warning "placeholder values"**: replace the `.env.example` keys.
- **No traces, log "disabled by ENABLE_LANGFUSE=false"**: apply step 3.
- **Connection errors from workers only**: see the worker network blocker.
