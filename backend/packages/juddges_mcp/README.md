# juddges_mcp

This package holds the MCP tool surface for the Juddges judgment corpus.
Tools must stay transport-agnostic: they read the authenticated principal
from `juddges_mcp.principal` and never take a credential as an argument, so
the same tools can be served over any MCP transport.

See `docs/reference/mcp-tools.md` for the tool reference and
`docs/how-to/mcp-server.md` for running and connecting to the server.

Cross-cutting concerns are applied where `server.py` registers each tool, as
`instrumented(scoped(metered(tool)))`: usage events and the per-key usage
rollup (`usage.py`, `metering.py`), key scopes (`scopes.py`) and per-user plan
quotas (`metering.py`). `docs/how-to/manage-mcp-plans.md` covers plans and
invoicing.

Every tool is registered through `TOOLS` in `juddges_mcp/server.py` with a
title, tool annotations and a typed result (`outputSchema`), and needs a
`TOOL_SCOPES` entry in `juddges_mcp/scopes.py`. The checklist for adding one
is in `docs/how-to/mcp-server.md` ("Add a new tool");
`backend/tests/app/test_mcp_conformance.py` enforces it.
