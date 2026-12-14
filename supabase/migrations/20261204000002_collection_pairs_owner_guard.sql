-- =============================================================================
-- Migration: collection_pairs owner guard (#730)
-- =============================================================================
-- Both collections of a pair must belong to the pair's user_id. The FKs only
-- check existence. SECURITY INVOKER is deliberate: service_role (backend) sees
-- both rows and compares them; an `authenticated` writer cannot see a foreign
-- collection under RLS, so NOT EXISTS is true and the write is rejected.
-- Only new writes are checked; existing rows are not touched.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.tg_collection_pairs_check_owner()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.collections c
        WHERE c.id = NEW.pl_collection_id AND c.user_id = NEW.user_id
    ) THEN
        RAISE EXCEPTION 'pl_collection_id % is not owned by user %',
            NEW.pl_collection_id, NEW.user_id
            USING ERRCODE = 'check_violation';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.collections c
        WHERE c.id = NEW.uk_collection_id AND c.user_id = NEW.user_id
    ) THEN
        RAISE EXCEPTION 'uk_collection_id % is not owned by user %',
            NEW.uk_collection_id, NEW.user_id
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.tg_collection_pairs_check_owner() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_collection_pairs_check_owner ON public.collection_pairs;
CREATE TRIGGER trg_collection_pairs_check_owner
    BEFORE INSERT OR UPDATE OF user_id, pl_collection_id, uk_collection_id
    ON public.collection_pairs
    FOR EACH ROW EXECUTE FUNCTION public.tg_collection_pairs_check_owner();
