# Search benchmark methodology

This explains how the search tooling measures the curated search stack, why
latency and relevance are measured by different tools, and where the numbers
it checks against come from. To run it, see
[How to benchmark search performance](../how-to/benchmark-search-performance.md).

## Three questions, three tools

Search can regress in two independent ways: it gets slower, or it returns
worse judgments. One tool cannot answer both well.

- **Latency and routing**: `backend/scripts/search_benchmark.py` calls
  `POST /documents/search` over HTTP, as the frontend does, so it includes
  auth, serialization, the query embedding and the database RPC. It knows
  nothing about which judgments are right.
- **Ranking quality**: `backend/evals/search/run_eval.py` scores the
  Meilisearch search behind `GET /api/search/documents` against a labelled
  golden set (recall@k, nDCG@k, MRR@k). It calls the service in-process, so
  its latency numbers exclude HTTP and auth. See
  [Evaluate search quality offline](../how-to/evaluate-search-quality.md).
- **Topical precision**: `backend/scripts/search_precision_judge.py` has an
  LLM judge whether each of the top-K excerpts of `/documents/search` matches
  the query's intent (#318). It needs no labels but costs OpenAI calls and
  inherits the judge's errors.

Until late 2026 the repository also had `scripts/benchmark_search.py`, a
standalone latency benchmark with its own query list and a Docker wrapper.
It duplicated the first tool with queries that no test shared, so it was
removed. Its variant comparison lives on as the `--mode`/`--alpha` flags.

## Query selection

The latency benchmark reads `backend/tests/fixtures/search_queries.yaml`.
The same file drives the integration suite
(`tests/integration/test_search_quality.py`) and the live e2e verifier, so a
query added for one is measured by all three.

The queries are chosen to exercise the **routing** of the endpoint as much
as its speed: a short two-word keyword query, a multi-term conceptual phrase,
a natural-language question, a long paragraph that cites a case signature
(and must not be routed as a case-number lookup), and a near-limit
excerpt of a cassation appeal close to the 2000-character cap. Each carries the
`query_type` it should be classified as, because a misrouted query can be
fast and still wrong.

## What is measured

Per query, the script makes one untimed warm-up call for the whole run, then
`--runs` timed calls (default 3), and records:

- the **client-side wall clock** of each call, which is what a user waits for;
- the server's own `timing_breakdown` (`embedding_ms`, `search_ms`,
  `query_type`, `vector_fallback`), which says where the time went and which
  path ran;
- the **hit count**, as a recall floor.

It reports the per-query median and p95, and p50/p95/p99 pooled over every
timed call. The median is what is checked: with three runs, one slow call
(a cold cache, a GC pause) should not fail a query. p95 and p99 are reported
for trend-watching, since one sample per query and run is too few to gate on.

## Thresholds

Each fixture entry sets its own ceilings and floors:

- `max_wall_ms`: median latency ceiling. The values (2 to 3.5 seconds)
  are deliberately loose. They are set to catch an order-of-magnitude
  regression (a lost index, an embedding call timing out) on a shared
  non-production backend, not to hold a tight SLA.
- `min_hits`: recall floor. Zero hits from a query that has matches in any
  realistic corpus means search is broken, whatever the latency.
- `expected_query_type` / `forbidden_query_type`: routing assertions.
- `vector_fallback` is always a violation: when the embedding call fails, the
  endpoint quietly answers with keyword search, and that run measured a
  different system.

### Variant targets

The benchmark can request three variants of the endpoint, and these are the
targets they were designed against (p95, server-side search on the ~6k-per-
jurisdiction curated corpus):

| Variant | Request | Target | Reasoning |
|---|---|---|---|
| Keyword | `--alpha 0.0` | < 150 ms | PostgreSQL full-text on GIN indexes, no embedding call. |
| Vector | `--alpha 1.0` | < 200 ms | One TEI embedding plus a pgvector HNSW lookup. |
| Hybrid, thinking | `--mode thinking --alpha 0.5` | < 300 ms | An LLM query rewrite, both searches and fusion. |

They are guidance for comparing variant runs, not checks the script enforces:
the enforced ceiling is the per-query `max_wall_ms`. The figures follow the
usual rule of thumb that ~100 ms feels instant and ~300 ms still feels
responsive, with more room for the variants that do more work.

## Limitations

- **No relevance.** A run that returns the wrong judgments quickly passes.
  Pair it with the eval harness for any ranking change.
- **Single client, sequential.** It measures latency at no load, not
  throughput or behaviour under concurrency.
- **Environment-bound.** Network distance, backend load and cache state all
  move the numbers. Compare runs made against the same backend, back to back.
- **Curated engine only.** The full-corpus Weaviate engine
  (`POST /search/v2`) is not covered.
