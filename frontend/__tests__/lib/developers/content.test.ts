/** @jest-environment node */

/**
 * The /developers page sells the MCP server, so its copy must not drift from
 * what the server does. These checks pin it to docs/reference/mcp-tools.md and
 * to the no-invented-prices rule for the placeholder plans.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  FAQ,
  GENERIC_CONNECTION,
  MCP_ENDPOINT,
  MCP_KEYS_HREF,
  PLANS,
  QUICKSTARTS,
  TOOLS,
} from '@/lib/developers/content';

const TOOLS_REFERENCE = readFileSync(
  join(process.cwd(), '..', 'docs', 'reference', 'mcp-tools.md'),
  'utf8',
);
const SETUP_GUIDE = readFileSync(
  join(process.cwd(), '..', 'docs', 'how-to', 'mcp-server.md'),
  'utf8',
);

describe('developers page content', () => {
  it('lists exactly the tools documented in the MCP tools reference', () => {
    const documented = [...TOOLS_REFERENCE.matchAll(/^## `([a-z_]+)`$/gm)].map((m) => m[1]);
    expect(documented.length).toBeGreaterThan(0);
    expect(TOOLS.map((t) => t.name).sort()).toEqual([...documented].sort());
  });

  it('uses the production MCP host named in the setup guide', () => {
    expect(MCP_ENDPOINT).toMatch(/^https:\/\/[^/]+\/mcp$/);
    const host = new URL(MCP_ENDPOINT).host;
    expect(SETUP_GUIDE).toContain(host);
  });

  it.each(QUICKSTARTS.map((q) => [q.client, q] as const))(
    '%s quickstart sends the key as a Bearer token to the endpoint',
    (_client, quickstart) => {
      expect(quickstart.code).toContain(MCP_ENDPOINT);
      expect(quickstart.code).toMatch(/Authorization/);
      expect(quickstart.code).toMatch(/Bearer/);
      // Never a realistic-looking key in a snippet.
      expect(quickstart.code).not.toMatch(/jdg_mcp_[A-Za-z0-9]{8,}/);
    },
  );

  it('covers the four clients the page promises', () => {
    expect(QUICKSTARTS.map((q) => q.id)).toEqual([
      'claude-code',
      'claude-desktop',
      'cursor',
      'elevenlabs',
    ]);
    expect(GENERIC_CONNECTION).toContain(MCP_ENDPOINT);
  });

  it('plans carry no prices', () => {
    const text = JSON.stringify(PLANS);
    expect(text).not.toMatch(/[$€£]|\bPLN\b|\bEUR\b|\bUSD\b|zł|\/\s*month|per month/i);
    expect(PLANS.map((p) => p.name)).toEqual(['Free', 'Pro', 'Enterprise']);
  });

  it('sends the free plan to the MCP keys section of settings', () => {
    expect(MCP_KEYS_HREF).toBe('/settings#mcp-access');
    expect(PLANS[0].cta.href).toBe(MCP_KEYS_HREF);
  });

  it('quotes the documented default rate limit', () => {
    expect(SETUP_GUIDE).toMatch(/MCP_RATE_LIMIT`, default `120\/hour`/);
    expect(FAQ.some((f) => f.answer.includes('120 requests per hour'))).toBe(true);
  });
});
