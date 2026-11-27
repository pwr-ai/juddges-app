-- Issue #563: remember which guest cookie session ran a search, so that
-- POST /api/guest/convert can re-key the rows to the account the guest
-- registers. Nullable: signed-in and pre-existing rows have no guest session.
-- The re-key clears the column again, so a value here means "not yet claimed".
--
-- RLS, policies and RPCs are untouched. Apply manually; not run by CI on prod.

ALTER TABLE public.search_analytics
    ADD COLUMN IF NOT EXISTS guest_session_id text;

CREATE INDEX IF NOT EXISTS idx_search_analytics_guest_session_id
    ON public.search_analytics (guest_session_id)
    WHERE guest_session_id IS NOT NULL;
