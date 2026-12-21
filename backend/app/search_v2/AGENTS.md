# search_v2

Rules for the full-corpus engine. The curated set, pgvector and caching rules are in the root `CLAUDE.md`.

- **Full corpus (`full`, default for signed-in users)** — Weaviate v2, ~2.69M Polish judgments (pl-court + NSA), ~30.7M chunks; hybrid on `JudgmentChunks` + MaxP. `backend/app/search_v2/` serves `POST /search/v2` (filters: `court_type`, `date_from`/`date_to`; no `source` — it is not on the chunk collection) and `GET /search/v2/judgments/{judgment_id:path}` (full text; NSA ids contain `/`). Configured by `WEAVIATE_V2_*` (503 when unset), signed-in users only; results without a `judgments` row open `/judgments/full/[judgmentId]` (auth-gated). Its embeddings (`mmlw-retrieval-e5-large`, own TEI) are separate from the curated pgvector path. Ops: [`docs/how-to/enable-search-v2.md`](../../../docs/how-to/enable-search-v2.md).
