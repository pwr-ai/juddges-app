"""Contract tests for the ElevenLabs voice-agent example (`examples/voice-agent/`).

The example is configuration, not code, so nothing else would notice it going
stale. These tests pin it to the live MCP server definition: the tool names
it approves and the prompt mentions must be the tools `build_server()`
registers, the sections the prompt names must exist, the prompt embedded in
`agent.json` must be the checked-in `system-prompt.txt`, the verbatim rule
must be present, and no file may carry a credential. See
docs/how-to/voice-agent.md and issue #828.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import pytest
import yaml
from juddges_mcp.server import build_server
from juddges_mcp.tools.judgment import SECTIONS

REPO_ROOT = Path(__file__).resolve().parents[3]
EXAMPLE_DIR = REPO_ROOT / "examples" / "voice-agent"
HOW_TO = REPO_ROOT / "docs" / "how-to" / "voice-agent.md"

pytestmark = pytest.mark.unit


def _json(name: str) -> dict[str, Any]:
    return json.loads((EXAMPLE_DIR / name).read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def prompt() -> str:
    return (EXAMPLE_DIR / "system-prompt.txt").read_text(encoding="utf-8")


@pytest.fixture(scope="module")
def scenarios() -> list[dict[str, Any]]:
    data = yaml.safe_load((EXAMPLE_DIR / "scenarios.yaml").read_text("utf-8"))
    return data["scenarios"]


@pytest.fixture
async def tool_names() -> set[str]:
    return {tool.name for tool in await build_server().list_tools()}


class TestToolNamesMatchServer:
    async def test_approvals_cover_exactly_the_registered_tools(self, tool_names):
        approvals = _json("tool-approvals.json")
        assert set(approvals["tools"]) == tool_names

    async def test_every_registered_tool_is_auto_approved_and_nothing_else(
        self, tool_names
    ):
        # Auto-approval is only defensible because every tool is read-only.
        # A new tool falls back to requiring approval until someone decides.
        approvals = _json("tool-approvals.json")
        assert approvals["approval_policy"] == "require_approval_per_tool"
        assert set(approvals["tools"].values()) == {"auto_approved"}
        assert approvals["any_other_tool"] == "requires_approval"

    async def test_prompt_names_every_tool(self, prompt, tool_names):
        for name in tool_names:
            assert name in prompt, f"system prompt never mentions {name}"

    async def test_prompt_names_no_unknown_tool(self, prompt, tool_names):
        mentioned = set(re.findall(r"\b(?:search|get)_[a-z_]+\b", prompt))
        assert mentioned <= tool_names, mentioned - tool_names

    async def test_scenarios_expect_only_registered_tools(self, scenarios, tool_names):
        for scenario in scenarios:
            for call in scenario.get("expect_tool_calls", []):
                assert call["tool"] in tool_names, (scenario["id"], call["tool"])


class TestPrompt:
    def test_agent_json_embeds_the_checked_in_prompt(self, prompt):
        agent = _json("agent.json")
        assert agent["conversation_config"]["agent"]["prompt"]["prompt"] == prompt

    def test_quoted_sections_exist(self, prompt):
        quoted = set(re.findall(r'"([a-z_]+)"', prompt))
        section_like = {
            q for q in quoted if q in SECTIONS or q.endswith(("_text", "_part"))
        }
        assert section_like, "prompt names no get_judgment sections"
        assert section_like <= set(SECTIONS), section_like - set(SECTIONS)

    def test_verbatim_rule_is_present(self, prompt):
        rule = prompt.split("# The verbatim rule", 1)
        assert len(rule) == 2, "verbatim rule section missing"
        body = rule[1].split("\n# ", 1)[0]
        assert "not a quotation" in body
        assert 'section "full_text"' in body
        assert "get_judgment" in body
        assert "paraphrase" in body
        assert "Never present a snippet" in body

    def test_polish_recap_repeats_the_verbatim_rule(self, prompt):
        recap = prompt.split("# Zasady w skrócie (PL)", 1)
        assert len(recap) == 2, "Polish recap missing"
        assert '"full_text"' in recap[1]
        assert "parafraza" in recap[1]

    def test_citation_and_pronunciation_guidance(self, prompt):
        assert "court, the case number and the date" in prompt
        assert "III Ca 1553/21" in prompt
        assert "łamane przez" in prompt
        assert "UKSC" in prompt


class TestMcpServerConfig:
    def test_transport_url_and_secret_reference(self):
        config = _json("mcp-server.json")["config"]
        assert config["transport"] == "STREAMABLE_HTTP"
        assert config["url"].startswith("https://")
        assert config["url"].endswith("/mcp")
        # The key is referenced as a workspace secret, never inlined.
        assert set(config["secret_token"]) == {"secret_id"}
        assert (
            config["approval_policy"] == _json("tool-approvals.json")["approval_policy"]
        )

    def test_agent_attaches_the_server(self):
        prompt_cfg = _json("agent.json")["conversation_config"]["agent"]["prompt"]
        assert prompt_cfg["mcp_server_ids"] == ["<ELEVENLABS_MCP_SERVER_ID>"]

    def test_tts_normalisation_keeps_the_source_line_exact(self, prompt):
        # `system_prompt` (the ElevenLabs default) injects an instruction to
        # write numbers and symbols out as words, which contradicts the
        # prompt's "case number and URL exactly as returned" source line and
        # puts "https colon slash slash ..." in the transcript. `elevenlabs`
        # normalises after the LLM, for the audio only.
        tts = _json("agent.json")["conversation_config"]["tts"]
        assert tts["text_normalisation_type"] == "elevenlabs"
        assert "URL exactly as the tool returned it" in prompt


class TestNoSecrets:
    # A real MCP key is `jdg_mcp_` plus 43 url-safe characters; ElevenLabs API
    # keys start with `sk_`. Placeholders such as `jdg_mcp_<your key>` and the
    # 16-character display prefix (8 secret characters) are fine.
    SECRET_PATTERNS = (
        re.compile(r"jdg_mcp_[A-Za-z0-9_\-]{20,}"),
        re.compile(r"\bsk_[A-Za-z0-9]{16,}"),
        re.compile(r"Bearer\s+(?!<|jdg_mcp_<)[A-Za-z0-9_\-]{16,}"),
    )

    @pytest.mark.parametrize(
        "path",
        [*sorted(EXAMPLE_DIR.iterdir()), HOW_TO],
        ids=lambda p: p.name,
    )
    def test_no_credentials(self, path: Path):
        text = path.read_text(encoding="utf-8")
        for pattern in self.SECRET_PATTERNS:
            assert not pattern.search(text), f"{path.name}: {pattern.pattern}"


class TestScenarios:
    def test_every_acceptance_criterion_is_covered(self, scenarios):
        ids = {s["id"] for s in scenarios}
        assert {
            "pl-query",
            "uk-query",
            "verbatim-exact-wording",
            "dedicated-key",
        } <= ids

    def test_exact_wording_scenario_requires_full_text(self, scenarios):
        scenario = next(s for s in scenarios if s["id"] == "verbatim-exact-wording")
        assert scenario["blocking"] is True
        assert {"tool": "get_judgment", "section": "full_text"} in [
            {
                "tool": c["tool"],
                "section": c.get("arguments_include", {}).get("section"),
            }
            for c in scenario["expect_tool_calls"]
        ]

    def test_jurisdiction_queries(self, scenarios):
        by_id = {s["id"]: s for s in scenarios}
        for sid, jurisdiction in (("pl-query", "PL"), ("uk-query", "UK")):
            calls = by_id[sid]["expect_tool_calls"]
            assert calls[0]["arguments_include"]["jurisdiction"] == jurisdiction


class TestHowTo:
    def test_how_to_links_resolve(self):
        text = HOW_TO.read_text(encoding="utf-8")
        links = re.findall(r"\]\(([^)#\s]+)(?:#[^)]*)?\)", text)
        local = [link for link in links if not link.startswith(("http", "mailto"))]
        assert local, "how-to has no relative links"
        for link in local:
            assert (HOW_TO.parent / link).resolve().exists(), link

    def test_how_to_references_every_example_file(self):
        text = HOW_TO.read_text(encoding="utf-8")
        for path in EXAMPLE_DIR.iterdir():
            assert path.name in text, f"how-to never mentions {path.name}"
