-- MCP plans, per-user plan assignment and a durable daily usage rollup
-- (wave 3: MCP as a B2B product, sold by invoice).
--
-- Three tables, all service-role only (same lockdown as mcp_api_keys):
--
--   mcp_plans        one row per plan (free / pro / enterprise). Limits are
--                    calls per UTC day and per UTC calendar month; NULL means
--                    unlimited. Edited by hand by the operator.
--   mcp_user_plans   the plan a USER (account) is on. Quotas apply across all
--                    of a user's keys. No row means the 'free' plan.
--   mcp_usage_daily  calls and errors per (user, key, UTC day, tool). Written
--                    in batches by the backend (juddges_mcp/metering.py) off
--                    the request path; the source for invoicing.
--
-- Enforcement does not read mcp_usage_daily: the hot path keeps atomic Redis
-- counters per user per day/month. See docs/how-to/manage-mcp-plans.md for
-- how the two reconcile.
--
-- Two RPCs, EXECUTE granted to service_role only:
--   mcp_effective_plan(p_user_id)  the caller's plan with its limits
--   mcp_record_usage(p_rows)       batched upsert into mcp_usage_daily

-- --------------------------------------------------------------------------
-- Plans
-- --------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.mcp_plans (
    code                TEXT PRIMARY KEY
                        CHECK (code ~ '^[a-z][a-z0-9_-]{0,31}$'),
    name                TEXT NOT NULL,
    daily_call_limit    INTEGER CHECK (daily_call_limit IS NULL OR daily_call_limit >= 0),
    monthly_call_limit  INTEGER CHECK (monthly_call_limit IS NULL OR monthly_call_limit >= 0),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.mcp_plans IS
    'MCP plans and their call limits. Service-role only. Set by hand by the '
    'operator (docs/how-to/manage-mcp-plans.md); there is no payment flow.';
COMMENT ON COLUMN public.mcp_plans.daily_call_limit IS
    'Max MCP tool calls per user per UTC day, across all of the user''s keys. '
    'NULL = unlimited.';
COMMENT ON COLUMN public.mcp_plans.monthly_call_limit IS
    'Max MCP tool calls per user per UTC calendar month, across all of the '
    'user''s keys. NULL = unlimited.';

-- PLACEHOLDER LIMITS. These numbers are not a commercial decision: they exist
-- so the free default is bounded from day one. The operator must set the real
-- limits (UPDATE public.mcp_plans ...) before selling a plan. ON CONFLICT DO
-- NOTHING so re-running this file never overwrites limits the operator set.
INSERT INTO public.mcp_plans (code, name, daily_call_limit, monthly_call_limit)
VALUES
    ('free',       'Free (placeholder limits)',       100,   1000),
    ('pro',        'Pro (placeholder limits)',       2000,  40000),
    ('enterprise', 'Enterprise (placeholder limits)', NULL,   NULL)
ON CONFLICT (code) DO NOTHING;

-- --------------------------------------------------------------------------
-- Plan assignment per user
-- --------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.mcp_user_plans (
    user_id      UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    -- RESTRICT: a plan still assigned to someone cannot be deleted. ON UPDATE
    -- CASCADE lets the operator rename a plan code in one statement.
    plan_code    TEXT NOT NULL DEFAULT 'free'
                 REFERENCES public.mcp_plans(code) ON UPDATE CASCADE ON DELETE RESTRICT,
    notes        TEXT,
    assigned_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS mcp_user_plans_plan_code_idx
    ON public.mcp_user_plans (plan_code);

COMMENT ON TABLE public.mcp_user_plans IS
    'The MCP plan each account is on. No row = ''free''. Service-role only; '
    'set by the operator by hand (e.g. after an invoice is paid).';
COMMENT ON COLUMN public.mcp_user_plans.notes IS
    'Free-text operator note, e.g. the contract or invoice reference.';

-- --------------------------------------------------------------------------
-- Durable usage rollup
-- --------------------------------------------------------------------------

-- A composite FK (key_id, user_id) -> mcp_api_keys(id, user_id) guarantees a
-- usage row can never attribute one user's key to another user. It needs a
-- matching unique constraint; id is already unique, so this costs one index.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'mcp_api_keys_id_user_id_key'
          AND conrelid = 'public.mcp_api_keys'::regclass
    ) THEN
        ALTER TABLE public.mcp_api_keys
            ADD CONSTRAINT mcp_api_keys_id_user_id_key UNIQUE (id, user_id);
    END IF;
END
$$;

CREATE TABLE IF NOT EXISTS public.mcp_usage_daily (
    -- Surrogate id: tooling that addresses rows by a single column (the GDPR
    -- deletion contract) needs one. The upsert target is the natural key below.
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    key_id      UUID NOT NULL,
    day         DATE NOT NULL DEFAULT ((now() AT TIME ZONE 'UTC')::date),
    tool        TEXT NOT NULL CHECK (length(tool) BETWEEN 1 AND 100),
    calls       BIGINT NOT NULL DEFAULT 0 CHECK (calls >= 0),
    errors      BIGINT NOT NULL DEFAULT 0 CHECK (errors >= 0),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT mcp_usage_daily_errors_le_calls CHECK (errors <= calls),
    CONSTRAINT mcp_usage_daily_natural_key UNIQUE (user_id, key_id, day, tool),
    CONSTRAINT mcp_usage_daily_key_fk FOREIGN KEY (key_id, user_id)
        REFERENCES public.mcp_api_keys (id, user_id) ON DELETE CASCADE
);

-- Invoice and dashboard reads filter by user then day; the natural-key index
-- leads with user_id but has key_id before day, so add a (user_id, day) one.
CREATE INDEX IF NOT EXISTS mcp_usage_daily_user_day_idx
    ON public.mcp_usage_daily (user_id, day);
CREATE INDEX IF NOT EXISTS mcp_usage_daily_day_idx
    ON public.mcp_usage_daily (day);

COMMENT ON TABLE public.mcp_usage_daily IS
    'MCP tool calls per (user, key, UTC day, tool), written in batches by the '
    'backend via mcp_record_usage. calls counts every tool call that reached '
    'the server with a valid key, including rejected ones; errors counts the '
    'calls that ended in an error (bad input, scope denial, over quota, '
    'server error). Billable calls = calls - errors. Service-role only.';

-- --------------------------------------------------------------------------
-- RPCs
-- --------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.mcp_effective_plan(p_user_id UUID)
RETURNS TABLE (
    plan_code           TEXT,
    plan_name           TEXT,
    daily_call_limit    INTEGER,
    monthly_call_limit  INTEGER
)
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
    SELECT p.code, p.name, p.daily_call_limit, p.monthly_call_limit
    FROM public.mcp_plans p
    WHERE p.code = COALESCE(
        (SELECT up.plan_code FROM public.mcp_user_plans up
         WHERE up.user_id = p_user_id),
        'free'
    );
$$;

COMMENT ON FUNCTION public.mcp_effective_plan(UUID) IS
    'The plan and limits that apply to a user: their mcp_user_plans row, or '
    '''free'' when they have none. Returns no row only if that plan code is '
    'missing from mcp_plans (the backend then fails open and logs an error).';

CREATE OR REPLACE FUNCTION public.mcp_record_usage(p_rows JSONB)
RETURNS INTEGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
    affected INTEGER;
BEGIN
    -- Rows whose key no longer belongs to the user (the account was erased
    -- while a batch was buffered) are skipped rather than failing the whole
    -- batch on the FK: one deleted account must not wedge everyone's metering.
    INSERT INTO public.mcp_usage_daily AS u (user_id, key_id, day, tool, calls, errors)
    SELECT r.user_id, r.key_id, r.day, r.tool,
           sum(r.calls), sum(LEAST(r.errors, r.calls))
    FROM jsonb_to_recordset(COALESCE(p_rows, '[]'::jsonb))
         AS r(user_id UUID, key_id UUID, day DATE, tool TEXT, calls BIGINT, errors BIGINT)
    WHERE r.calls > 0
      AND r.errors >= 0
      AND EXISTS (
          SELECT 1 FROM public.mcp_api_keys k
          WHERE k.id = r.key_id AND k.user_id = r.user_id
      )
    GROUP BY r.user_id, r.key_id, r.day, r.tool
    ON CONFLICT ON CONSTRAINT mcp_usage_daily_natural_key DO UPDATE
        SET calls      = u.calls + EXCLUDED.calls,
            errors     = u.errors + EXCLUDED.errors,
            updated_at = now();
    GET DIAGNOSTICS affected = ROW_COUNT;
    RETURN affected;
END;
$$;

COMMENT ON FUNCTION public.mcp_record_usage(JSONB) IS
    'Batched, additive upsert into mcp_usage_daily. p_rows is a JSON array of '
    '{user_id, key_id, day, tool, calls, errors}; duplicates in one batch are '
    'summed. Returns the number of rows inserted or updated.';

-- --------------------------------------------------------------------------
-- Lockdown: service role only
-- --------------------------------------------------------------------------

-- RLS with zero policies denies anon and authenticated; the explicit REVOKE is
-- belt-and-braces against a later blanket GRANT (see
-- 20261020000001_create_mcp_api_keys.sql). A user reads their own usage only
-- through the backend GET /mcp/usage, never through PostgREST.
ALTER TABLE public.mcp_plans       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mcp_user_plans  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mcp_usage_daily ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.mcp_plans       FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.mcp_user_plans  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.mcp_usage_daily FROM PUBLIC, anon, authenticated;
GRANT  ALL ON public.mcp_plans       TO service_role;
GRANT  ALL ON public.mcp_user_plans  TO service_role;
GRANT  ALL ON public.mcp_usage_daily TO service_role;

-- Functions are executable by PUBLIC by default; revoke that explicitly.
REVOKE ALL ON FUNCTION public.mcp_effective_plan(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mcp_record_usage(JSONB)  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mcp_effective_plan(UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.mcp_record_usage(JSONB)  TO service_role;
