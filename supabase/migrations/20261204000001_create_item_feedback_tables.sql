-- Per-surface thumbs feedback tables (#541).
--
-- `ItemFeedback` (frontend/lib/styles/components/item-feedback.tsx) writes from
-- the browser as `authenticated` to message_feedback (chat answers) and
-- document_feedback (judgment views). Neither table was ever created, so both
-- thumbs failed with an error toast. Idempotent: prod applies via psql by hand.
--
-- document_feedback.document_id is text with no FK: it holds curated
-- `judgments` ids and full-corpus ids (NSA ids contain "/").

CREATE TABLE IF NOT EXISTS public.message_feedback (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
    user_id       uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    feedback_type text NOT NULL CHECK (feedback_type IN ('liked', 'disliked')),
    comment       text CHECK (comment IS NULL OR char_length(comment) <= 2000),
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT message_feedback_message_user_key UNIQUE (message_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_message_feedback_user_id ON public.message_feedback (user_id);

ALTER TABLE public.message_feedback ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS message_feedback_owner_select ON public.message_feedback;
CREATE POLICY message_feedback_owner_select ON public.message_feedback
    FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
DROP POLICY IF EXISTS message_feedback_owner_insert ON public.message_feedback;
CREATE POLICY message_feedback_owner_insert ON public.message_feedback
    FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
DROP POLICY IF EXISTS message_feedback_owner_update ON public.message_feedback;
CREATE POLICY message_feedback_owner_update ON public.message_feedback
    FOR UPDATE TO authenticated
    USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
DROP POLICY IF EXISTS message_feedback_owner_delete ON public.message_feedback;
CREATE POLICY message_feedback_owner_delete ON public.message_feedback
    FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

REVOKE ALL ON TABLE public.message_feedback FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.message_feedback TO authenticated;
GRANT ALL ON TABLE public.message_feedback TO service_role;

CREATE TABLE IF NOT EXISTS public.document_feedback (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id text NOT NULL,
    user_id       uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    feedback_type text NOT NULL CHECK (feedback_type IN ('liked', 'disliked')),
    comment       text CHECK (comment IS NULL OR char_length(comment) <= 2000),
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT document_feedback_document_user_key UNIQUE (document_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_document_feedback_user_id ON public.document_feedback (user_id);

ALTER TABLE public.document_feedback ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS document_feedback_owner_select ON public.document_feedback;
CREATE POLICY document_feedback_owner_select ON public.document_feedback
    FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
DROP POLICY IF EXISTS document_feedback_owner_insert ON public.document_feedback;
CREATE POLICY document_feedback_owner_insert ON public.document_feedback
    FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
DROP POLICY IF EXISTS document_feedback_owner_update ON public.document_feedback;
CREATE POLICY document_feedback_owner_update ON public.document_feedback
    FOR UPDATE TO authenticated
    USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
DROP POLICY IF EXISTS document_feedback_owner_delete ON public.document_feedback;
CREATE POLICY document_feedback_owner_delete ON public.document_feedback
    FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

REVOKE ALL ON TABLE public.document_feedback FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.document_feedback TO authenticated;
GRANT ALL ON TABLE public.document_feedback TO service_role;
