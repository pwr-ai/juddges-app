-- MCP scope enforcement (wave 3): split read access into two scopes.
--
-- Until now every key carried '{search:read}' and nothing read it. The backend
-- now enforces one scope per tool (juddges_mcp/scopes.py, TOOL_SCOPES):
--
--   search:read     search_judgments
--   judgments:read  get_judgment, get_extracted_fields
--
-- Existing keys were issued to call all three tools, so they must keep doing
-- so: every key holding search:read gains judgments:read. Revoked and expired
-- keys are included -- they cannot authenticate anyway, and leaving them
-- behind would make the table's scope history depend on key state.
--
-- New keys default to both read scopes, matching DEFAULT_KEY_SCOPES in code
-- (the API always writes the column explicitly; the default covers a direct
-- service-role insert).
--
-- Order of rollout: apply this BEFORE deploying the enforcing backend. The
-- old backend ignores scopes, so this migration is safe to run first; the
-- reverse order makes get_judgment / get_extracted_fields fail with a scope
-- error for existing keys until it runs (fail closed, never open).
--
-- Re-runnable: the WHERE clause skips keys that already hold the scope.

UPDATE public.mcp_api_keys
SET    scopes = array_append(scopes, 'judgments:read')
WHERE  'search:read' = ANY (scopes)
  AND  NOT ('judgments:read' = ANY (scopes));

ALTER TABLE public.mcp_api_keys
    ALTER COLUMN scopes SET DEFAULT '{search:read,judgments:read}';

COMMENT ON COLUMN public.mcp_api_keys.scopes IS
    'Scopes this key grants. Enforced per MCP tool call by the backend '
    '(juddges_mcp/scopes.py: search:read -> search_judgments; judgments:read '
    '-> get_judgment, get_extracted_fields). Validated against the known set '
    'by POST /mcp/keys; no CHECK constraint, so adding a scope needs no '
    'migration. A tool without a registered scope is denied to every key.';
