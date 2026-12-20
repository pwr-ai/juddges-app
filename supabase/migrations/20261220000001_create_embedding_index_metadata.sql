-- Which embedding model the search index was built with (#1010).
--
-- Every model behind the embedding gateway (bge-m3, harrier-oss-v1-0.6b) returns
-- 1024-dimensional vectors, so a changed EMBEDDING_MODEL raises no dimension
-- error: queries would be compared with vectors from another model and search
-- would silently return near-random results. The backend and workers read this
-- row (juddges_search.embedding_guard) and refuse to embed with any other model.
--
-- Row 'judgments' covers judgments.embedding, document_chunks.embedding and the
-- Meilisearch vectors, which are all built by the same pipeline.
--
-- After re-embedding the corpus with a new model, update the row in the same
-- change window as EMBEDDING_MODEL:
--   UPDATE public.embedding_index_metadata
--      SET model = 'tei-harrier/microsoft/harrier-oss-v1-0.6b', updated_at = now()
--    WHERE index_name = 'judgments';
--
-- Read only by the backend with the service role; no client access.
-- Idempotent: prod applies via psql by hand.

CREATE TABLE IF NOT EXISTS public.embedding_index_metadata (
    index_name text PRIMARY KEY,
    model      text NOT NULL CHECK (char_length(model) > 0),
    dimensions integer NOT NULL CHECK (dimensions > 0),
    updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.embedding_index_metadata IS
    'Embedding model each search index was built with; checked by juddges_search.embedding_guard';

ALTER TABLE public.embedding_index_metadata ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.embedding_index_metadata FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.embedding_index_metadata TO service_role;

-- The corpus in production is BAAI/bge-m3 (1024d) since the 768 -> 1024
-- migration (20260322000001); the gateway id of that model is tei/BAAI/bge-m3.
INSERT INTO public.embedding_index_metadata (index_name, model, dimensions)
VALUES ('judgments', 'tei/BAAI/bge-m3', 1024)
ON CONFLICT (index_name) DO NOTHING;
