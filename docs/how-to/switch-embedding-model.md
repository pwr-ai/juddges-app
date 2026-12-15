# Switch the embedding model (Bifrost gateway)

The backend embeds documents and search queries through the homelab Bifrost gateway, an
OpenAI-compatible `/v1/embeddings` endpoint in front of the TEI servers. The model is chosen by
one variable, `EMBEDDING_MODEL`, so switching models needs no code change.

## Configuration

| Variable | Example | Purpose |
|---|---|---|
| `EMBEDDING_API_BASE_URL` | `https://bifrost.lab.augustyniak.ai/v1` | Gateway base URL. When set, the gateway is used. |
| `EMBEDDING_API_KEY` | (Bifrost virtual key) | Sent as `Authorization: Bearer`. Bifrost rejects requests without a key (`401`). |
| `EMBEDDING_MODEL` | `tei/BAAI/bge-m3` | Gateway model id: `<bifrost provider>/<model>`. The bare legacy value `BAAI/bge-m3` maps to `tei/BAAI/bge-m3`. |
| `EMBEDDING_QUERY_PREFIX` | empty | Instruction prepended to search queries only, never to documents. |
| `TEI_VERIFY_SSL`, `TEI_TIMEOUT_SECONDS` | `true`, `10` | TLS check and timeout, for the gateway and for direct TEI. |
| `TEI_EMBEDDING_URL` | empty | Direct TEI fallback, used only when `EMBEDDING_API_BASE_URL` is empty. |

Models available on the gateway:

| `EMBEDDING_MODEL` | Dim | `EMBEDDING_QUERY_PREFIX` |
|---|---|---|
| `tei/BAAI/bge-m3` | 1024 | empty |
| `tei-harrier/microsoft/harrier-oss-v1-0.6b` | 1024 | `Instruct: Retrieve relevant passages that answer the query\nQuery: ` |

The gateway serves BGE-M3 with the same vectors as direct TEI (cosine 1.000000 on sample texts),
so moving from `TEI_EMBEDDING_URL` to the gateway with `tei/BAAI/bge-m3` needs no re-embedding.

## Move from direct TEI to the gateway

1. Get a Bifrost virtual key for this app (`BIFROST_VK_JUDDGES` in the data_stack `.env`).
2. In the backend `.env` set `EMBEDDING_API_BASE_URL`, `EMBEDDING_API_KEY` and
   `EMBEDDING_MODEL=tei/BAAI/bge-m3`. Leave `TEI_EMBEDDING_URL` as is until the gateway works.
3. Recreate the backend, worker, beat and maintenance containers.
4. Check the startup log for `TEI provider configured: https://bifrost.lab.augustyniak.ai/v1 (gateway model=tei/BAAI/bge-m3`
   and run a semantic search.
5. Clear `TEI_EMBEDDING_URL`.

## Switch to a different model

Both models output 1024 dimensions, so nothing fails if you only change `EMBEDDING_MODEL`. Search
would then compare vectors from two different spaces and return wrong results. Re-embed first:

1. Re-embed every stored vector (Supabase `judgments.embedding`, `document_chunks.embedding`,
   Meilisearch `_vectors`) with the new model into new columns or a copy, while production keeps
   reading the old ones.
2. Compare retrieval quality on the evaluation set (`docs/how-to/evaluate-search-quality.md`).
3. Switch `EMBEDDING_MODEL` and `EMBEDDING_QUERY_PREFIX` together with the read path.
4. The query cache is keyed by the model (`<model>:query`), so no stale vectors are served after the
   switch.

Cosine scores differ between models (Harrier scores unrelated sentences around 0.59, BGE-M3 around
0.35), so re-check every similarity threshold after a switch.
