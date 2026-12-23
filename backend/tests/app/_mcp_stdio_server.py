"""The stdio MCP entrypoint with its boundaries mocked, for conformance tests.

Spawned by `test_mcp_conformance.py` as `python -m tests.app._mcp_stdio_server`
(cwd: backend/). It patches only what touches live services, then runs the
real `juddges_mcp.stdio.main()`:

- `resolve_mcp_principal` (Supabase key lookup) accepts `GOOD_KEY` with the
  scopes in `JUDDGES_MCP_TEST_SCOPES` (comma-separated);
- `run_document_search` (pgvector/TEI) returns the shared fake hit;
- `emit_app_event_in_background` (Supabase analytics write) is a no-op.

stdout carries the JSON-RPC frames, so nothing here may print.
"""

from __future__ import annotations

import os
from unittest.mock import patch

from tests.app._mcp_conformance import fake_search, resolver_for

SCOPES_ENV_VAR = "JUDDGES_MCP_TEST_SCOPES"


def main() -> None:
    scopes = [s for s in os.environ.get(SCOPES_ENV_VAR, "").split(",") if s]
    import juddges_mcp.stdio as stdio

    with (
        patch.object(stdio, "resolve_mcp_principal", resolver_for(scopes)),
        patch("juddges_mcp.tools.search.run_document_search", new=fake_search),
        patch("juddges_mcp.usage.emit_app_event_in_background"),
    ):
        stdio.main()


if __name__ == "__main__":
    main()
