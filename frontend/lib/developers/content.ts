/**
 * Copy and configuration snippets for the public /developers page.
 *
 * Every factual claim here is taken from `docs/reference/mcp-tools.md` and
 * `docs/how-to/mcp-server.md`; `__tests__/lib/developers/content.test.ts`
 * fails when the tool list drifts from the reference. Do not add a capability
 * here that the MCP server does not have.
 */

/** Public origin of the backend that mounts the MCP server (docs/how-to/mcp-server.md). */
export const MCP_ENDPOINT = "https://juddges-api.augustyniak.ai/mcp";

/** Where a signed-in user generates a key: Settings > MCP access (default tab). */
export const MCP_KEYS_HREF = "/settings#mcp-access";

export const CONTACT_HREF = "/contact";

const DOCS_BASE = "https://github.com/pwr-ai/juddges-app/blob/main/docs";
export const TOOLS_REFERENCE_URL = `${DOCS_BASE}/reference/mcp-tools.md`;
export const SETUP_GUIDE_URL = `${DOCS_BASE}/how-to/mcp-server.md`;

/** Placeholder shown in every snippet; real keys start with `jdg_mcp_`. */
export const KEY_PLACEHOLDER = "jdg_mcp_<your key>";

export interface ValueProp {
  title: string;
  body: string;
}

export const VALUE_PROPS: ValueProp[] = [
  {
    title: "Polish and UK case law",
    body: "Polish and England & Wales court judgments from the curated JuDDGES corpus, behind one interface. Ask in Polish or English.",
  },
  {
    title: "Semantic and keyword search",
    body: "Hybrid search matches by meaning and by keyword, with jurisdiction, court and date filters.",
  },
  {
    title: "Citations you can check",
    body: "Every hit carries the court, case number, date and source URL. Snippets are labelled with where their words come from; only the full text is verbatim.",
  },
  {
    title: "Read-only and safe",
    body: "Six read-only tools. Per-user keys are stored only as a hash, shown once and revocable. Usage analytics never record your query text.",
  },
];

export interface ToolSummary {
  name:
    | "search_judgments"
    | "get_judgment"
    | "get_extracted_fields"
    | "get_judgment_by_case_number"
    | "find_similar_judgments"
    | "get_cited_legislation";
  summary: string;
}

export const TOOLS: ToolSummary[] = [
  {
    name: "search_judgments",
    summary:
      "Search Polish and UK judgments by meaning and keyword. Filter by jurisdiction, court and date range; returns up to 25 citations with short snippets.",
  },
  {
    name: "get_judgment",
    summary:
      "Fetch one judgment's verbatim full text, or a named section: summary, case identification, facts, court analysis, operative part or conclusion.",
  },
  {
    name: "get_extracted_fields",
    summary:
      "Read the structured fields already extracted for one judgment. Stored, machine-extracted values only; it never runs an extraction.",
  },
  {
    name: "get_judgment_by_case_number",
    summary:
      "Look up judgments by their exact case number (sygnatura), optionally narrowed by court and jurisdiction. Returns citations only.",
  },
  {
    name: "find_similar_judgments",
    summary:
      "Find the judgments closest in content to one judgment you already have, to build a line of case law from it. Returns citations and snippets.",
  },
  {
    name: "get_cited_legislation",
    summary:
      "List the legislation one judgment cites: its legal bases, as stored machine-extracted values.",
  },
];

export interface Quickstart {
  id: string;
  client: string;
  where: string;
  language: "bash" | "json" | "text";
  code: string;
  notes: string[];
}

export const QUICKSTARTS: Quickstart[] = [
  {
    id: "claude-code",
    client: "Claude Code",
    where: "Run once in your terminal, with your key exported as JUDDGES_MCP_KEY.",
    language: "bash",
    code: [
      `claude mcp add --transport http juddges ${MCP_ENDPOINT} \\`,
      '  --header "Authorization: Bearer $JUDDGES_MCP_KEY"',
    ].join("\n"),
    notes: [
      "The shell expands the variable when you run the command, so the key ends up in your Claude Code configuration. Keep that file out of version control.",
    ],
  },
  {
    id: "claude-desktop",
    client: "Claude Desktop",
    where: "Add to claude_desktop_config.json (Settings, Developer, Edit config), then restart the app.",
    language: "json",
    code: [
      "{",
      '  "mcpServers": {',
      '    "juddges": {',
      '      "command": "npx",',
      '      "args": [',
      '        "-y",',
      '        "mcp-remote",',
      `        "${MCP_ENDPOINT}",`,
      '        "--header",',
      '        "Authorization:${AUTH_HEADER}"',
      "      ],",
      '      "env": {',
      `        "AUTH_HEADER": "Bearer ${KEY_PLACEHOLDER}"`,
      "      }",
      "    }",
      "  }",
      "}",
    ].join("\n"),
    notes: [
      "This bridges the hosted HTTP server through the open-source mcp-remote package, so it needs Node.js. The header is passed through an environment variable to keep the space in \"Bearer …\" intact.",
    ],
  },
  {
    id: "cursor",
    client: "Cursor",
    where: "Add to ~/.cursor/mcp.json (all projects) or .cursor/mcp.json (one project).",
    language: "json",
    code: [
      "{",
      '  "mcpServers": {',
      '    "juddges": {',
      `      "url": "${MCP_ENDPOINT}",`,
      '      "headers": {',
      '        "Authorization": "Bearer ${env:JUDDGES_MCP_KEY}"',
      "      }",
      "    }",
      "  }",
      "}",
    ].join("\n"),
    notes: [
      "${env:JUDDGES_MCP_KEY} reads the key from your environment, so the file can be shared without the secret.",
    ],
  },
  {
    id: "elevenlabs",
    client: "ElevenLabs",
    where: "In your agent's settings, add a custom MCP server with these values.",
    language: "text",
    code: [
      "Server type:  Streamable HTTP",
      `Server URL:   ${MCP_ENDPOINT}`,
      `HTTP header:  Authorization = Bearer ${KEY_PLACEHOLDER}`,
    ].join("\n"),
    notes: [
      "Field names differ between ElevenLabs versions; what matters is the URL, the Streamable HTTP transport and the Authorization header. Store the key as a secret if your workspace offers it.",
    ],
  },
];

/** Any other client: the two values that matter. */
export const GENERIC_CONNECTION = [
  `URL:     ${MCP_ENDPOINT}`,
  `Header:  Authorization: Bearer ${KEY_PLACEHOLDER}`,
].join("\n");

export interface Plan {
  name: string;
  audience: string;
  availability: string;
  features: string[];
  cta: { label: string; href: string };
}

/**
 * Placeholder tiers. No prices: commercial terms are agreed case by case and
 * invoiced, so anything beyond "contact us" would be invented.
 */
export const PLANS: Plan[] = [
  {
    name: "Free",
    audience: "Researchers and evaluation",
    availability: "Available now",
    features: [
      "Personal MCP keys from your account settings",
      "All six read-only tools",
      "Standard rate limit, 120 requests per hour per key",
    ],
    cta: { label: "Get an MCP key", href: MCP_KEYS_HREF },
  },
  {
    name: "Pro",
    audience: "Legal-tech teams building on the API",
    availability: "Pricing on request",
    features: [
      "Everything in Free",
      "Talk to us about higher limits for your workload",
      "Help with connecting your client or agent",
    ],
    cta: { label: "Contact us", href: CONTACT_HREF },
  },
  {
    name: "Enterprise",
    audience: "Law firms and integrators",
    availability: "Pricing on request",
    features: [
      "Terms agreed with your organisation",
      "Invoice billing",
      "A direct line to the team that runs the corpus",
    ],
    cta: { label: "Contact us", href: CONTACT_HREF },
  },
];

export interface FaqEntry {
  question: string;
  answer: string;
}

export const FAQ: FaqEntry[] = [
  {
    question: "Which judgments does the MCP server cover?",
    answer:
      "The curated JuDDGES set of Polish and England & Wales judgments, the same set behind the app's Comparative search and its structured extractions. The full Polish corpus available in the app's Polish native search is not exposed over MCP.",
  },
  {
    question: "What are the limits?",
    answer:
      "Each key may make 120 requests per hour by default, counted per HTTP request to the server, so protocol messages such as initialize and tools/list count too. Over budget the server answers 429 with a Retry-After header. A search returns at most 25 judgments and accepts queries up to 2,000 characters. Contact us if your workload needs more.",
  },
  {
    question: "Is a search snippet a quotation from the court?",
    answer:
      "No. A snippet is the passage the search ranked; it can be cut short, joined from two fragments, or come from a publisher summary. Each hit says where its words come from in snippet_source. Only get_judgment with section full_text returns the court's verbatim wording. The summary is supplied by the publisher, and the other sections and all extracted fields are machine-generated.",
  },
  {
    question: "What do you record about my usage?",
    answer:
      "Each tool call records the tool name, your user id, the outcome, the duration and, for searches, the number of hits. Query text and document ids are never recorded in these events. Reading a judgment through get_judgment or get_extracted_fields is audit-logged as a document view. Keys are stored only as a hash.",
  },
  {
    question: "Which clients work?",
    answer:
      "Any MCP client that speaks streamable HTTP and lets you send an Authorization header. The server is stateless, so no session is kept between requests. The quickstarts above cover Claude Code, Claude Desktop, Cursor and ElevenLabs.",
  },
  {
    question: "Can I run the server locally?",
    answer:
      "Not as an external user. The repository has a stdio entrypoint for contributors working on the server itself, but it needs the backend's own database credentials. Everyone else connects to the hosted HTTP endpoint.",
  },
  {
    question: "How do I revoke a key?",
    answer:
      "In Settings, MCP access, click the bin icon next to the key. A revoked key is refused within about 30 seconds and cannot be restored. An MCP key can never create or revoke keys; that needs a signed-in session.",
  },
];
