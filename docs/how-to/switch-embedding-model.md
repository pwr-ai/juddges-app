# Switch the embedding model (Bifrost gateway)

The backend embeds documents and search queries through the homelab Bifrost gateway, an
OpenAI-compatible `/v1/embeddings` endpoint in front of the TEI servers. The model is chosen by
one variable, `EMBEDDING_MODEL`, so switching models needs no code change. OpenAI embedding models
are not used.

## Configuration

| Variable | Example | Purpose |
|---|---|---|
| `EMBEDDING_API_BASE_URL` | `http://bifrost:4000/v1` | Gateway base URL. When set, the gateway is used. Production containers on `data_stack_network` use the internal address; the dev stack and laptops use `https://bifrost.lab.augustyniak.ai/v1`. |
| `EMBEDDING_API_KEY` | (Bifrost virtual key) | Sent as `Authorization: Bearer`. Bifrost rejects requests without a key (`401`). |
| `EMBEDDING_MODEL` | `tei/BAAI/bge-m3` | Gateway model id: `<bifrost provider>/<model>`. The bare legacy value `BAAI/bge-m3` maps to `tei/BAAI/bge-m3`. |
| `EMBEDDING_QUERY_PREFIX` | empty | Instruction prepended to search queries only, never to documents. |
| `TEI_VERIFY_SSL`, `TEI_TIMEOUT_SECONDS` | `true`, `10` | TLS check and timeout, for the gateway and for direct TEI. |
| `EMBEDDING_ALLOW_MODEL_MISMATCH` | empty | `true` lets the backend embed with a model other than the index's. Only while re-embedding. |
| `TEI_EMBEDDING_URL` | empty | Direct TEI fallback, used only when `EMBEDDING_API_BASE_URL` is empty. Internal address: `http://tei:8080` (BGE-M3). |

Models available on the gateway:

| `EMBEDDING_MODEL` | Dim | `EMBEDDING_QUERY_PREFIX` |
|---|---|---|
| `tei/BAAI/bge-m3` | 1024 | empty |
| `tei-harrier/microsoft/harrier-oss-v1-0.6b` | 1024 | `Instruct: Retrieve relevant passages that answer the query\nQuery: ` |

The gateway serves BGE-M3 with the same vectors as direct TEI (cosine 1.000000 on sample texts),
so moving from `TEI_EMBEDDING_URL` to the gateway with `tei/BAAI/bge-m3` needs no re-embedding.

Gateway requests send `x-bf-disable-content-logging: true`, so Bifrost logs only the model, token
count, latency and status, not the texts or vectors. Bifrost does not export TEI embedding requests
to Langfuse at all.

## Index-model guard

The model the corpus was built with is recorded in `public.embedding_index_metadata`
(row `index_name = 'judgments'`, migration `20261220000001`). On the first embedding call each
process reads that row and compares it with `EMBEDDING_MODEL` (`BAAI/bge-m3`, `tei/bge-m3` and
`tei/BAAI/bge-m3` count as the same model). On a mismatch:

- every embedding call raises `EmbeddingModelMismatchError`; nothing is sent to the gateway;
- the search API answers `503 {"error": "embedding_model_mismatch"}` instead of quietly falling back
  to keyword-only results;
- the backend logs `Vector search disabled: ...` at startup. Non-search features keep working.

If the row cannot be read (migration not applied, Supabase unreachable) the guard logs a warning
and does not block. After changing the row, restart the backend and workers: the value is read once
per process.

## Move from direct TEI to the gateway

1. Get a Bifrost virtual key for this app (`BIFROST_VK_JUDDGES` in the data_stack `.env`).
2. In the backend `.env` set `EMBEDDING_API_BASE_URL`, `EMBEDDING_API_KEY` and
   `EMBEDDING_MODEL=tei/BAAI/bge-m3`. Leave `TEI_EMBEDDING_URL` as is until the gateway works.
3. Apply migration `20261220000001_create_embedding_index_metadata.sql` (seeds `tei/BAAI/bge-m3`).
4. Recreate the backend, worker, beat and maintenance containers.
5. Check the startup log for `TEI provider configured: http://bifrost:4000/v1 (gateway model=tei/BAAI/bge-m3`
   (no `Vector search disabled`) and run a semantic search.
6. Clear `TEI_EMBEDDING_URL`, or point it at `http://tei:8080` if you want a direct fallback
   configuration ready (it is used only when `EMBEDDING_API_BASE_URL` is empty).

## Switch to a different model

Both models output 1024 dimensions, so nothing fails if you only change `EMBEDDING_MODEL`. Search
would then compare vectors from two different spaces and return wrong results. Re-embed first:

1. Re-embed every stored vector (Supabase `judgments.embedding`, `document_chunks.embedding`,
   Meilisearch `_vectors`) with the new model into new columns or a copy, while production keeps
   reading the old ones. The re-embedding job runs with the new `EMBEDDING_MODEL` and
   `EMBEDDING_ALLOW_MODEL_MISMATCH=true`; production keeps both unset.
2. Compare retrieval quality on the evaluation set (`docs/how-to/evaluate-search-quality.md`).
3. In one change window: switch the read path, set `EMBEDDING_MODEL` and `EMBEDDING_QUERY_PREFIX`,
   update the metadata row, restart backend and workers:

   ```sql
   UPDATE public.embedding_index_metadata
      SET model = 'tei-harrier/microsoft/harrier-oss-v1-0.6b', updated_at = now()
    WHERE index_name = 'judgments';
   ```
4. The query cache is keyed by the model (`<model>:query`), so no stale vectors are served after the
   switch.

Cosine scores differ between models (Harrier scores unrelated sentences around 0.59, BGE-M3 around
0.35), so re-check every similarity threshold after a switch.
