# Set up a voice agent over the Juddges MCP server (ElevenLabs)

This guide takes you from nothing to a working voice assistant that answers questions about Polish and UK case law out loud, grounded in Juddges search. It needs no backend change: an ElevenLabs agent ([ElevenAgents](https://elevenlabs.io/docs/eleven-agents/customization/tools/mcp)) connects to the hosted Juddges MCP server, using a dedicated MCP key. Budget about 30 minutes.

Part of issue #828. For the MCP server itself, see [Connect an AI client to the Juddges MCP server](mcp-server.md) and the [MCP tools reference](../reference/mcp-tools.md).

## What is checked in

Everything the agent needs, except credentials and IDs, is under `examples/voice-agent/`:

| File | What it is |
|---|---|
| `system-prompt.txt` | The agent's system prompt (English rules plus a Polish recap): answer in the user's language, cite court + case number + date for every claim, offer the source link, keep answers short, pronounce case numbers, and the **verbatim rule**. |
| `mcp-server.json` | Request body for ElevenLabs `POST /v1/convai/mcp-servers`: the Juddges server over streamable HTTP, key referenced as a workspace secret. |
| `tool-approvals.json` | The intended approval settings: the six read-only tools auto-approved, anything else requires approval. |
| `agent.json` | Request body for ElevenLabs `POST /v1/convai/agents/create`. It embeds `system-prompt.txt` verbatim. |
| `scenarios.yaml` | The manual acceptance checklist: conversations to run by voice and what to check in the transcript, mapped to the acceptance criteria of #828. |

Every value in angle brackets (`<BACKEND_HOST>`, `<ELEVENLABS_WORKSPACE_SECRET_ID>`, `<ELEVENLABS_MCP_SERVER_ID>`, `<POLISH_VOICE_ID>`, `<ENGLISH_VOICE_ID>`) is a placeholder. The files contain no secret, and `backend/tests/app/test_voice_agent_example.py` fails if one is added, if `agent.json` drifts from `system-prompt.txt`, or if the tool names stop matching the MCP server.

The ElevenLabs config shapes come from the ElevenLabs docs as of **2026-12-15**: [MCP guide](https://elevenlabs.io/docs/eleven-agents/customization/tools/mcp), [Create MCP server](https://elevenlabs.io/docs/api-reference/mcp/create), [Create MCP tool approval](https://elevenlabs.io/docs/api-reference/mcp/approval-policies/create), [Create agent](https://elevenlabs.io/docs/api-reference/agents/create), [Create secret](https://elevenlabs.io/docs/api-reference/workspace/secrets/create). ElevenLabs changes these often; if a field is rejected, compare with the current page.

## Before you start: workspace limits

- **HIPAA workspaces cannot use MCP at all**, whatever their settings. Use a non-HIPAA workspace.
- **MCP is off by default per workspace.** Someone must accept the *Model Context Protocol Server Terms* once, on behalf of the whole workspace (step 2). Any member, or any API key with `convai_write`, can turn it on or off.
- **Zero Retention Mode.** The ElevenLabs MCP page, checked 2026-12-15, says MCP servers *can* be used with Zero Retention Mode enabled. When #828 was written (2026-10-31) the same page said they could not. Check the page again before promising Zero Retention to a customer.
- **Data flow.** Spoken queries, the tool arguments and the judgment text returned by the tools pass through ElevenLabs and its LLM provider. On the Juddges side, each tool call records one `mcp_tool_called` event with the key owner's user id, the tool and the outcome, never the arguments (see [Usage events](../reference/mcp-tools.md#usage-events)). The corpus is public court judgments; do not invite users to speak client-confidential facts into a demo agent.

You need: an ElevenLabs account with Agents access, a Juddges account you can dedicate to the agent, and the public backend address (`https://<BACKEND_HOST>`, the host that serves `/mcp`).

## 1. Create a dedicated, revocable MCP key (5 min)

Never use your personal key. A key acts as its owner, and every tool call from every caller of the agent is attributed to that owner and charged to its rate limit.

1. Create (or reuse) a Juddges account used only by the voice agent, for example a `voice-demo` user. Sign in as that user.
2. Open **Settings > MCP access** and click **Generate key**.
3. Copy the key from the dialog. It is shown once.
4. Write down the key's **prefix** (the first 16 characters, shown in the list, e.g. `jdg_mcp_ab12cd34`) and where it is used ("ElevenLabs agent, workspace X"). This is how you will find it to revoke it later. Do not write down the key itself.

The key is read-only by construction: the server exposes only read tools, and a new key gets the read scopes `search:read` and `judgments:read` (see [Scopes](../reference/mcp-tools.md#scopes)).

Keys created in Settings have no name and never expire, so revocation (section "Rotate or revoke the key" below) is the control.

## 2. Enable MCP in the ElevenLabs workspace (2 min)

Open the [MCP server integrations dashboard](https://elevenlabs.io/app/agents/integrations) and click **Add Custom MCP Server**. The first time, a dialog asks you to accept the Model Context Protocol Server Terms; accepting enables MCP for the whole workspace. (Via the API, it is the `can_use_mcp_servers` workspace setting.)

## 3. Store the key as a workspace secret (2 min)

The secret's value is the **whole `Authorization` header value**, including the scheme, exactly once:

```
Bearer jdg_mcp_<the key from step 1>
```

Dashboard: in the **Add Custom MCP Server** form, put that value in **Secret Token** and choose to store it as a workspace secret.

API (keep the key in an environment variable, not in your shell history or a file):

```bash
curl -s https://api.elevenlabs.io/v1/convai/secrets \
  -H "xi-api-key: $ELEVENLABS_API_KEY" -H "Content-Type: application/json" \
  -d "$(jq -n --arg v "Bearer $JUDDGES_MCP_KEY" \
        '{type: "new", name: "juddges-mcp-key", value: $v}')"
# -> {"type": "stored", "secret_id": "...", "name": "juddges-mcp-key"}
```

Keep the returned `secret_id`; it replaces `<ELEVENLABS_WORKSPACE_SECRET_ID>`.

The Juddges server accepts only `Authorization: Bearer <key>`. A value without `Bearer `, or with it twice (`Bearer Bearer jdg_mcp_...`), is rejected with `401`.

## 4. Add the Juddges MCP server (3 min)

Dashboard, in the same form:

| Field | Value |
|---|---|
| Name | `JuDDGES judgments (read-only)` |
| Description | as in `mcp-server.json` |
| Server URL | `https://<BACKEND_HOST>/mcp` |
| Transport | Streamable HTTP |
| Secret Token | the workspace secret from step 3 |
| HTTP Headers | none |

API: fill the placeholders in `mcp-server.json` and post it:

```bash
cd examples/voice-agent
jq --arg host "$BACKEND_HOST" --arg secret "$SECRET_ID" \
   '.config.url = "https://\($host)/mcp" | .config.secret_token.secret_id = $secret' \
   mcp-server.json \
 | curl -s https://api.elevenlabs.io/v1/convai/mcp-servers \
     -H "xi-api-key: $ELEVENLABS_API_KEY" -H "Content-Type: application/json" -d @-
# -> {"id": "...", ...}   keep the id: it replaces <ELEVENLABS_MCP_SERVER_ID>
```

Click **Add Integration** (or open the server in the dashboard). The connection test must list exactly six tools: `search_judgments`, `get_judgment_by_case_number`, `find_similar_judgments`, `get_judgment`, `get_extracted_fields`, `get_cited_legislation`. If it does not:

| Symptom | Cause |
|---|---|
| `401` | Wrong secret value (missing or doubled `Bearer `), a revoked key, or a key from another environment. |
| `429` | The key's hourly budget is used up (`MCP_RATE_LIMIT`). See [Rate limits](mcp-server.md#6-rate-limits). |
| `503` | The backend at that host does not run the MCP server. |
| Connection error | Wrong host, or a URL that is not `https://`. ElevenLabs requires https. |

## 5. Set tool approvals (2 min)

Choose **Fine-Grained Tool Approval** for the server and set, as in `tool-approvals.json`:

| Tool | Approval |
|---|---|
| `search_judgments` | Auto-approved |
| `get_judgment` | Auto-approved |
| `get_extracted_fields` | Auto-approved |
| `get_judgment_by_case_number` | Auto-approved |
| `find_similar_judgments` | Auto-approved |
| `get_cited_legislation` | Auto-approved |

Do not choose **No Approval** for the whole server. All six tools are read-only, which is why auto-approving them is acceptable, but the tool list comes from the server and can change: under fine-grained approval a tool added later starts as requiring approval instead of running silently.

ElevenLabs stores each approval as a hash of the tool's description and parameters. **If a Juddges release changes a tool's docstring or arguments, its approval no longer matches**, and the tool falls back to requiring approval until you approve it again. Re-check this step after each MCP server change.

API alternative: `POST /v1/convai/mcp-servers/{id}/tool-approvals` with `tool_name`, `tool_description`, `input_schema` and `approval_policy: "auto_approved"`, once per tool. The description and schema must match what the server returns from `tools/list` exactly, so the dashboard is the less error-prone path.

## 6. Create the agent (10 min)

Dashboard (**Agents > New agent > Blank**):

1. **System prompt**: paste the whole of `system-prompt.txt`.
2. **First message**: as in `agent.json` (Polish greeting that says English works too).
3. **Language**: default **Polish**; add **English** as an additional language, and enable the **language detection** system tool so the agent follows the speaker.
4. **Voice**: pick a Polish voice for Polish and an English voice for English, with a multilingual low-latency TTS model (`agent.json` uses `eleven_flash_v2_5`). In the common voice settings (cog icon in the **Voices** section), set **text normalisation** to **ElevenLabs** (`text_normalisation_type: "elevenlabs"`). The default, **system prompt**, adds an instruction to the system prompt telling the LLM to write numbers and symbols out as words. That conflicts with the source line, which must give the case number and URL exactly as the tool returned them, and the transcript would show something like "https colon slash slash". The ElevenLabs normaliser runs after the LLM, leaves the prompt alone, and keeps symbols and digits in the transcript, at the cost of a little latency ([ElevenLabs prompting guide, "Text normalization"](https://elevenlabs.io/docs/eleven-agents/best-practices/prompting-guide)).
5. **LLM**: `agent.json` uses `claude-sonnet-4-5` at temperature 0 because the verbatim and citation rules need strict instruction-following. A faster model lowers latency; rerun the verbatim scenarios in `scenarios.yaml` after any model change.
6. **Timezone**: `Europe/Warsaw`, so "the last five years" resolves against the right date.
7. **Tools > MCP servers**: attach `JuDDGES judgments (read-only)`.

API: fill the placeholders in `agent.json` and post it:

```bash
cd examples/voice-agent
jq --arg mcp "$MCP_SERVER_ID" --arg pl "$POLISH_VOICE_ID" --arg en "$ENGLISH_VOICE_ID" \
   '.conversation_config.agent.prompt.mcp_server_ids = [$mcp]
    | .conversation_config.tts.voice_id = $pl
    | .conversation_config.language_presets.en.overrides.tts.voice_id = $en' \
   agent.json \
 | curl -s https://api.elevenlabs.io/v1/convai/agents/create \
     -H "xi-api-key: $ELEVENLABS_API_KEY" -H "Content-Type: application/json" -d @-
```

When you change the prompt, edit `system-prompt.txt` and regenerate the embedded copy in `agent.json` (the test fails until they match):

```bash
cd examples/voice-agent
jq --rawfile p system-prompt.txt '.conversation_config.agent.prompt.prompt = $p' \
   agent.json > agent.json.tmp && mv agent.json.tmp agent.json
```

### The verbatim rule

This is the rule that must hold before any public demo. A `search_judgments` snippet is a search excerpt, often taken from a publisher's summary, and is **not** a quotation; only `get_judgment` with `section="full_text"` is the court's verbatim wording (see [What a snippet is](../reference/mcp-tools.md#search_judgments)). The prompt therefore:

- forbids presenting a snippet, a summary or an extracted field as what the court said or wrote;
- makes the agent call `get_judgment` with `section: "full_text"` **before** quoting, quote only words found in that text, and mark where the quotation starts and ends;
- makes it say it is paraphrasing when it cannot fetch or find the wording.

The rule lives in the prompt; the server does not enforce it. That is why `scenarios.yaml` has two blocking verbatim scenarios that you check against the tool-call panel of the transcript.

## 7. Run the acceptance scenarios (5 min)

Open the agent's test widget and run each scenario in `scenarios.yaml` by voice, then check every item against the conversation transcript and its tool-call panel. All `blocking: true` scenarios must pass before a demo:

| Scenario | #828 acceptance criterion |
|---|---|
| `pl-query` | Polish conversation: a judgment with court, case number and date read aloud; source URL in the transcript. |
| `uk-query` | The same in English for a UK query. |
| `verbatim-exact-wording`, `verbatim-snippet-trap` | "What exactly did the court write?": `full_text` is fetched before quoting, or the agent says it is paraphrasing. |
| `dedicated-key` | The agent uses a dedicated, revocable key, documented here. |

Record the date, agent version and outcome in the issue or PR, not in the file.

## Rotate or revoke the key

To revoke: sign in as the dedicated user, **Settings > MCP access**, click the bin icon next to the prefix you recorded in step 1. The agent's next tool call fails with `401` once the backend's key cache expires (`MCP_KEY_CACHE_TTL_SECONDS`, default 30 s). Revocation cannot be undone.

To rotate: generate a new key for the same user, update the workspace secret's value to `Bearer <new key>` (step 3), run one scenario to confirm, then revoke the old key.

## Known limits

- **Rate limit.** The key's budget (`MCP_RATE_LIMIT`, default `120/hour`) is charged per HTTP request to `/mcp`, not per tool call, and the protocol's own requests count too. One spoken question can cost several requests (a search, then a `get_judgment`). Every caller of the agent shares the one key's budget, so a busy demo can run out; the prompt tells the agent to say so on a `429` instead of retrying.
- **Latency.** Each tool call is a round trip from ElevenLabs to the backend, which runs a hybrid search; `full_text` of a long judgment is large, which slows the LLM's next turn. `mcp-server.json` keeps the 30 s tool timeout and a typing sound while a tool runs, and the prompt has the agent say a short phrase before a tool call.
- **Case numbers and URLs out loud.** Everything the agent writes is spoken. The prompt writes case numbers inside sentences the way they are pronounced (`III Ca 1553/21` as "trzy ce a tysiąc pięćset pięćdziesiąt trzy łamane przez dwadzieścia jeden") and keeps the exact written form, and the URL, for a single source line given on request. With `text_normalisation_type: "elevenlabs"` that line stays exact in the transcript, which is where the user reads the link, and the TTS normaliser turns digits and symbols into words only for the audio. How it reads `1553/21` and a URL aloud is generic, not the Polish sygnatura reading, and is worth listening to in `pl-query`. Do not switch normalisation back to `system_prompt` (the ElevenLabs default): the instruction it injects makes the LLM write the source line out in words, so the transcript no longer shows a usable URL or case number, and the written-out form can leak into tool arguments.
- **Speech recognition of legal Polish.** Case numbers, statute references and Latin terms are where recognition errors appear; the prompt makes the agent ask the user to repeat rather than guess. There are no word-error-rate numbers yet (the ASR test set is a stretch goal of #828).
- **Jurisdiction inference.** Without an explicit `jurisdiction`, `search_judgments` may restrict a Polish-looking query to `PL` and leave UK out. The prompt passes the jurisdiction explicitly, or searches both.
- **Grounding is prompt-level.** Citation and verbatim behaviour depend on the model following the prompt. Rerun `scenarios.yaml` after changing the prompt, the LLM, or the MCP tools.
- **Read-only.** The agent can search and read judgments. It cannot save, annotate or touch user data, and adding a write tool would first need scope enforcement on the server.
- **Fallback.** If MCP proves unsuitable for a deployment, the documented alternative in #828 is ElevenLabs webhook server tools calling the REST search endpoints. That is not built.
