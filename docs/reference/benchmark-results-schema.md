# Search benchmark results schema

The JSON that `backend/scripts/search_benchmark.py --output PATH` writes. CI
uploads it as the `search-benchmark-results` artifact
(`backend/benchmark-results.json`). How to produce it:
[How to benchmark search performance](../how-to/benchmark-search-performance.md).

## Example

```json
{
  "api_url": "http://localhost:8004",
  "runs": 3,
  "thinking": false,
  "mode": null,
  "alpha": null,
  "summary": {
    "samples": 15,
    "wall_ms_p50": 520.4,
    "wall_ms_p95": 1310.0,
    "wall_ms_p99": 1480.2
  },
  "results": [
    {
      "id": "Q1_short",
      "chars": 25,
      "query_type": "mixed",
      "hits": 12,
      "wall_ms_runs": [455.1, 410.3, 398.7],
      "embedding_ms": 35.0,
      "search_ms": 300.0,
      "vector_fallback": false,
      "fallback_used": false,
      "error": null
    }
  ],
  "violations": []
}
```

## Top-level fields

| Field | Type | Description |
|---|---|---|
| `api_url` | string | Backend base URL the run targeted (`--api-url`). |
| `runs` | integer | Timed calls per query (`--runs`). |
| `thinking` | boolean | `true` when the run requested `mode: "thinking"`. Kept from before `mode` existed. |
| `mode` | string \| null | `"rabbit"` or `"thinking"` as requested; `null` = not sent, the server default (`rabbit`) applied. |
| `alpha` | number \| null | Hybrid balance as requested (`0.0` keyword .. `1.0` vector); `null` = not sent, the server default applied. |
| `summary` | object | Latency percentiles pooled over every timed run of every query. |
| `results` | array | One entry per fixture query, in fixture order. |
| `violations` | array of strings | Every threshold breach; empty means the run passed (exit code `0`). |

## `summary`

| Field | Type | Description |
|---|---|---|
| `samples` | integer | Number of timed calls pooled (queries x runs, minus failed calls). |
| `wall_ms_p50` | number | Median wall-clock latency, ms. |
| `wall_ms_p95` | number | 95th percentile, ms. |
| `wall_ms_p99` | number | 99th percentile, ms. |

Percentiles use linear interpolation between closest ranks (numpy's default).
With few samples, p99 is close to the maximum.

## `results[]`

| Field | Type | Description |
|---|---|---|
| `id` | string | Fixture id from `backend/tests/fixtures/search_queries.yaml`. |
| `chars` | integer | Query length after whitespace is collapsed. |
| `query_type` | string \| null | `timing_breakdown.query_type` of the last successful call: how the endpoint routed the query. |
| `hits` | integer | Number of `chunks` in the last successful response. |
| `wall_ms_runs` | array of numbers | Client-side wall-clock time of each timed call, ms. |
| `embedding_ms` | number | `timing_breakdown.embedding_ms` of the last call. |
| `search_ms` | number | `timing_breakdown.search_ms` of the last call. |
| `vector_fallback` | boolean | The embedding failed and the endpoint searched by keyword. Always a violation. |
| `fallback_used` | boolean | `timing_breakdown.fallback_used` of the last call. |
| `error` | string \| null | First failed call (`HTTP <status>: <body>` or exception), after which the query's runs stop. |

## `violations[]` messages

Each string starts with the query id. The checks, from the fixture entry:

| Fixture key | Message |
|---|---|
| — (call failed) | `<id>: error — <error>` (no other check runs for that query) |
| `min_hits` | `<id>: <hits> hits < min_hits=<n>` |
| `max_wall_ms` | `<id>: median <ms>ms > max_wall_ms=<n>` |
| `expected_query_type` | `<id>: query_type=<actual> != expected <expected>` |
| `forbidden_query_type` | `<id>: query_type=<type> is forbidden (regression)` |
| — (`vector_fallback`) | `<id>: vector_fallback=true (embedding unhealthy)` |
