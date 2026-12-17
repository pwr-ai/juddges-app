import { createRequire } from 'node:module';

import { expect, test } from '@playwright/test';

import {
  ADAPTER_BASE_URL,
  expectNoUnexpectedStubRequests,
} from './synthetic-session';

/**
 * /developers (wave 3, MCP product), route-contract coverage.
 *
 * The page sells the MCP server to developers and must be reachable without
 * an account: a signed-out visitor gets the page itself (no login redirect),
 * its key headings, the quickstarts, and the CTA that leads to the MCP keys
 * section of settings. The footer link is what makes it discoverable.
 */

const nodeRequire = createRequire(__filename);
const AXE_PATH = nodeRequire.resolve('axe-core/axe.min.js');

test.describe('developers page contract', () => {
  test.beforeEach(async ({ context, request }) => {
    await context.clearCookies();
    const response = await request.post(`${ADAPTER_BASE_URL}/__route-contract/reset`);
    expect(response.status()).toBe(204);
  });

  test.afterEach(async ({ request }) => {
    await expectNoUnexpectedStubRequests(request);
  });

  test('renders for a signed-out visitor with its headings and key CTA', async ({ page }) => {
    const response = await page.goto('/developers');
    expect(response?.status()).toBe(200);
    await expect(page).toHaveURL(/\/developers$/);
    await expect(page).toHaveTitle(/Developers/);

    const main = page.getByRole('main');
    await expect(
      main.getByRole('heading', { level: 1, name: /Polish and UK case law/i }),
    ).toBeVisible();
    for (const name of [
      'Six read-only tools',
      'Connect your client',
      'Get a key',
      'Plans and pricing',
      'Frequently asked questions',
    ]) {
      await expect(main.getByRole('heading', { level: 2, name })).toBeVisible();
    }

    for (const tool of [
      'search_judgments',
      'get_judgment',
      'get_extracted_fields',
      'get_judgment_by_case_number',
      'find_similar_judgments',
      'get_cited_legislation',
    ]) {
      await expect(main.getByRole('heading', { level: 3, name: tool, exact: true })).toBeVisible();
    }
    for (const client of ['Claude Code', 'Claude Desktop', 'Cursor', 'ElevenLabs']) {
      await expect(main.getByRole('heading', { level: 3, name: client, exact: true })).toBeVisible();
      await expect(main.getByRole('button', { name: `Copy ${client} configuration` })).toBeVisible();
    }

    const cta = main.getByRole('link', { name: 'Get an MCP key' }).first();
    await expect(cta).toBeVisible();
    await expect(cta).toHaveAttribute('href', '/settings#mcp-access');

    await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Developers' })).toHaveAttribute(
      'href',
      '/developers',
    );
  });

  test('the key CTA sends a signed-out visitor to sign in first', async ({ page }) => {
    await page.goto('/developers');
    await page.getByRole('main').getByRole('link', { name: 'Get an MCP key' }).first().click();
    await expect(page).toHaveURL(/\/auth\/login\?next=%2Fsettings/);
  });

  test('page content passes axe heading-order and colour contrast', async ({ page }) => {
    await page.goto('/developers');
    await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible();
    await page.addScriptTag({ path: AXE_PATH });
    const violations = await page.evaluate(async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const axe = (window as any).axe;
      const results = await axe.run('main', {
        runOnly: { type: 'rule', values: ['heading-order', 'color-contrast', 'scrollable-region-focusable'] },
      });
      return results.violations.map((v: { id: string; nodes: Array<{ html: string }> }) => ({
        id: v.id,
        nodes: v.nodes.map((n) => n.html.slice(0, 160)),
      }));
    });
    expect(violations).toEqual([]);
  });
});
