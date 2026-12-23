# Search caching

The comparative (`curated`) document search, `run_document_search` in
`backend/app/judgments_pkg/search.py`, uses two kinds of Redis cache. It
serves both `POST /documents/search` and the MCP `search_judgments` tool. The
full-corpus engine (`search_v2`) does not use either of them.

| Cache | Module | Redis DB | Key | Holds |
|---|---|---|---|---|
| Query embeddings | `app.embedding_cache` | 2 | model id, dimension, text | The query vector |
| Search results, `response` layer | `app.search_cache` | 4 | request fields, engine, model, audience | The assembled `SearchChunksResponse` |
| Search results, `rows` layer | `app.search_cache` | 4 | exact RPC params (vector included), engine, model, audience | The raw `search_judgments_hybrid` rows, before rerank |

## Query embeddings: one cache

`generate_embedding()` (`app/judgments_pkg/utils.py`) checks
`app.embedding_cache` before it calls the embedding provider. That cache is
keyed by model and dimension, so switching models misses instead of serving
the old model's vectors.

Before December 2026 there was a second, text-only cache on top of it in
`_generate_search_embedding`. Its key had no model in it, so after a model
switch it would have kept serving stale vectors for up to an hour. It was
removed, and `tests/app/test_search_cache.py` guards against it coming back.

## Search results: one module, two layers

Both result layers live in `app.search_cache`. They share one Redis client,
one key function (`make_key`), one TTL (`SEARCH_CACHE_TTL_SECONDS`, default
300 s), and one kill switch (`SEARCH_CACHE_ENABLED`).

- **response**: checked first. A hit returns the whole response, skipping
  embedding, RPC, rerank, payload build and `estimated_total`. It is skipped
  in `mode="thinking"`, because the LLM query rewrite is non-deterministic.
- **rows**: checked just before the RPC. A hit skips only the RPC.

The rows layer is kept because the response layer does not cover all of its
hits:

- thinking-mode requests never use the response layer, so the rows layer is
  their only cache;
- the response key includes fields that do not change the RPC call
  (`result_view`, `include_count`, and the raw `query` and `alpha` before
  analysis and routing). Requests that differ only in those fields miss the
  response layer but can still hit the rows layer.

To decide with data whether the rows layer is still worth keeping, look at
the hit/miss counters. Each lookup is logged at DEBUG with
`metric="search_cache"`, `layer` and `outcome` (`hit`, `miss`, `write`,
`error`). Every `SEARCH_CACHE_STATS_LOG_EVERY` lookups (default 200), each
layer logs an INFO summary with `metric="search_cache_summary"`.
`app.search_cache.cache_stats()` returns the same counts per process.

## Security contract

A cache hit bypasses the Supabase RPC, and the RPC is where RLS is
evaluated. A cache key must therefore cover everything that changes a
result, including who may see it. `make_key` always adds these fields:

- `engine`: `curated`;
- `model`: the active embedding model id;
- `audience`: who may see the entry. Today every row the RPC returns is
  public-read, so the search passes `PUBLIC_AUDIENCE`, and guests, signed-in
  users and MCP keys share entries.

Any change that makes results depend on the caller must pass
`audience="user:<uid>"` or `"role:<role>"` **before** it ships. Examples:
bookmarks, owned uploads, premium fields, or a table losing its public-read
policy. Tightening RLS alone does not tighten what the cache serves.

The layer-specific fields:

- **response**: every `SearchChunksRequest` field the pipeline reads
  (`RESPONSE_KEY_FIELDS`). The fields it does not read are listed with a
  reason in `RESPONSE_KEY_IGNORED`. A unit test fails when a new request
  field is in neither list.
- **rows**: the whole RPC parameter dict, including the query vector.
  Anything that changes the RPC call therefore changes the key: language,
  semantic query, model, filters, `ef_search`, and so on.

Bump `_CACHE_PREFIX` (`search:v2`) when the shape of a key changes. Old
entries are then never read and expire after their TTL.
