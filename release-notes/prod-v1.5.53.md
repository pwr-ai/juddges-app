# prod-v1.5.53

> Release Notes for Version prod-v1.5.53

_Generated on 2026-12-18 from `prod-v1.5.52..HEAD` (11 commits)._

## Summary
This release introduces new features and enhancements, particularly in the MCP and voice agent functionalities, along with improvements for developers.

## Highlights
- Enhanced MCP features including usage metering and case-number lookup.
- New tools added for voice agents and developer resources.
- Improved testing and documentation for developers.

## New Features
- Per-key usage metering and per-user plan quotas in MCP.
- Case-number lookup and tools for similar judgments and cited legislation in MCP.
- Tool annotations and typed results added to MCP with SDK-client conformance tests.
- New ElevenLabs voice agent example available over the MCP server.
- Public /developers page created for the MCP server.

## Improvements
- Release notes generation now runs via `uv run --script` with inline dependencies.
- Voice text normalization now uses ElevenLabs instead of the system prompt.

## Developer Enhancements
- Exact matching of tool headings in tests.
- Updated tests to expect the six-tool heading on the page.

## Source Commits
- `d2ff590f` fix(release): run release notes via uv run --script with inline deps
- `ebfd6ad8` feat(voice-agent): cover the three tools added in #1008
- `173795ca` test(developers): match tool headings exactly
- `4aed9eda` test(developers): expect the six-tool heading on the page
- `34803274` fix(developers): list the three tools added in #1008
- `d04ecd78` feat(mcp): per-key usage metering and per-user plan quotas
- `7ffed86b` feat(mcp): add case-number lookup, similar judgments and cited legislation tools
- `a969c8e6` feat(mcp): tool annotations, typed results and SDK-client conformance tests
- `478752c4` fix(voice): normalise TTS text with ElevenLabs, not the system prompt
- `76764aa8` feat(voice): ElevenLabs voice agent example over the MCP server
- `3a1c8e04` feat(frontend): add public /developers page for the MCP server
