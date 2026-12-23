# How to benchmark search performance

This guide shows how to measure the latency of the curated search API
(`POST /documents/search`) with `backend/scripts/search_benchmark.py`, the
benchmark CI runs, and which other tool to reach for when the question is
relevance rather than speed.

## Pick the tool for the question

| Question | Tool | Measures | Runs against |
|---|---|---|---|
| Is `/documents/search` fast enough, and does it still route and recall? | `backend/scripts/search_benchmark.py` (`poe bench-search`) | wall-clock median and p50/p95/p99, hit counts against `min_hits`, `query_type` routing, embedding fallback | a live backend over HTTP |
| Did my ranking change make results better or worse? | `backend/evals/search/run_eval.py` (`poe eval-search`), see [Evaluate search quality offline](evaluate-search-quality.md) | recall@k, nDCG@k, MRR@k per search mode against a labelled golden set, plus p50/p95 | Meilisearch + TEI in-process (`GET /api/search/documents`), never production |
| Are the top-K excerpts on topic? | `backend/scripts/search_precision_judge.py` (`poe bench-search-judge`) | LLM-judged precision@K, hit counts | a live backend over HTTP, plus OpenAI |

The latency benchmark has no relevance labels: a fast run that returns the
wrong judgments passes it. Use the eval harness before and after any change
to ranking (fusion, hybrid ratio, embedder, chunking, `hnsw.ef_search`), and
this benchmark for anything that can move latency or query routing.

The full-corpus Weaviate engine (`POST /search/v2`) is not covered by any of
the three.

## Prerequisites

- A backend running and wired to Supabase and TEI (development `:8004` by
  default, or any non-production URL).
- `BACKEND_API_KEY` exported, or passed as `--api-key`.
- The backend environment: `cd backend && uv sync`, or the dev container.

## Run the benchmark

From `backend/`:

```bash
uv run poe bench-search
# same thing, with flags
uv run python scripts/search_benchmark.py --api-url http://localhost:8004 --runs 5 \
  --output benchmark-results.json
```

Or inside the dev container, which bind-mounts `./backend` at `/app`:

```bash
docker compose -f docker-compose.dev.yml exec backend-dev \
  python scripts/search_benchmark.py --runs 5 --output /tmp/benchmark-results.json
```

The queries come from `backend/tests/fixtures/search_queries.yaml`, the same
file the integration suite (`tests/integration/test_search_quality.py`) and
the live e2e verifier use. Each entry can set `min_hits`, `max_wall_ms`,
`expected_query_type` and `forbidden_query_type`.

### Flags

| Flag | Default | Meaning |
|---|---|---|
| `--api-url URL` | `$BENCHMARK_API_URL` or `http://localhost:8004` | Backend base URL. |
| `--api-key KEY` | `$BACKEND_API_KEY` | Sent as `X-API-Key`. Required. |
| `--runs N` | `3` | Timed calls per query. The median is checked against `max_wall_ms`; every run feeds the percentiles. |
| `--mode rabbit\|thinking` | server default (`rabbit`) | Search mode. `thinking` adds LLM query rewriting. |
| `--thinking` | off | Shorthand for `--mode thinking`. |
| `--alpha X` | server default | Hybrid balance: `0.0` keyword only, `1.0` vector only. |
| `--fixtures PATH` | the committed YAML | Another query file in the same format. |
| `--output PATH` | — | Write the run as JSON ([schema](../reference/benchmark-results-schema.md)). |
| `--no-warmup` | off | Skip the one untimed warm-up call. |
| `--limit N` | `50` | Sent as `limit`, which the endpoint ignores. Kept for compatibility. |

Exit codes: `0` every query met its thresholds, `1` at least one violation,
`2` no API key or a bad flag.

## Compare search variants

Run once per variant against the same backend and compare the summaries:

```bash
uv run python scripts/search_benchmark.py --alpha 0.0 --output keyword.json
uv run python scripts/search_benchmark.py --alpha 1.0 --output vector.json
uv run python scripts/search_benchmark.py --mode thinking --alpha 0.5 --output hybrid-thinking.json
```

The fixture thresholds were set for the default request. A keyword-only or
vector-only run can miss a `min_hits` floor or an `expected_query_type` that
the default run meets, so read the violations of a variant run as a
comparison, not as a regression. The latency targets per variant and their
rationale are in [Search benchmark methodology](../explanation/search-benchmark-methodology.md).

## Read the output

```
Benchmark: http://localhost:8004  runs=3  mode=default  alpha=default  queries=5
  [OK] Q1_short               chars=   25 hits= 12 type=mixed  wall=   410ms p95=   455ms emb=   35ms search=   300ms fallback=False
  ...

Latency over 15 runs: p50=520ms p95=1310ms p99=1480ms

All queries met their thresholds.
```

- `wall` is the median of a query's runs and `p95` its 95th percentile.
- `emb` and `search` come from the response's `timing_breakdown` (last run).
- `fallback=True` means the embedding call failed and the endpoint fell back
  to keyword search. It is always a violation: the row measured the wrong
  path.
- The `Latency over N runs` line pools every timed run of every query.

## In CI

`.github/workflows/search-integration.yml` (manual dispatch) runs the
benchmark against a target URL with `--runs` from the dispatch input, uploads
`backend/benchmark-results.json` as the `search-benchmark-results` artifact,
and fails the job on any violation. The `Backend Unit Tests` job only checks
that `scripts/search_benchmark.py --help` runs, and
`backend/tests/scripts/test_search_benchmark_script.py` pins the request it
sends and the thresholds it applies.

## Troubleshooting

- **`ERROR: BACKEND_API_KEY …`, exit 2**: export the key or pass `--api-key`.
- **`HTTP 401/403` on every row**: the key does not match the backend's
  `BACKEND_API_KEY`.
- **`fallback=True` on every row**: TEI is down or `TEI_EMBEDDING_URL` is
  wrong; check `curl -H "X-API-Key: $BACKEND_API_KEY" http://localhost:8004/health/status`.
- **Noisy medians**: raise `--runs`, and run on an otherwise idle backend.

## Related

- [Evaluate search quality offline](evaluate-search-quality.md): relevance
  metrics per search mode.
- [Benchmark results schema](../reference/benchmark-results-schema.md): the
  `--output` JSON.
- [Search benchmark methodology](../explanation/search-benchmark-methodology.md):
  why the queries, the statistics and the targets are what they are.
