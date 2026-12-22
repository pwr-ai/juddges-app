import { expect, test } from '@playwright/test';

import {
  ADAPTER_BASE_URL,
  type AdapterRequest,
  expectNoUnexpectedStubRequests,
} from './synthetic-session';

/**
 * #578: /changelog (with its version pages and RSS feed) and /status are public
 * pages. A signed-out visitor must get the page itself, not the login wall, and
 * /status must load its data through the app's own BFF (`/api/health/status`),
 * never by calling the backend from the browser.
 */
test.describe('public changelog and status (signed out)', () => {
  test.beforeEach(async ({ context, request }) => {
    await context.clearCookies();
    const response = await request.post(`${ADAPTER_BASE_URL}/__route-contract/reset`);
    expect(response.status()).toBe(204);
  });

  test.afterEach(async ({ request }) => {
    await expectNoUnexpectedStubRequests(request);
  });

  test('guest: /changelog lists releases and opens one', async ({ page }) => {
    const response = await page.goto('/changelog');
    expect(response?.status()).toBe(200);
    await expect(page).toHaveURL(/\/changelog$/);
    await expect(page.getByRole('heading', { name: 'Changelog', exact: true })).toBeVisible();

    const releases = page.locator('main a[href^="/changelog/v"]');
    await expect(releases.first()).toBeVisible();
    const href = await releases.first().getAttribute('href');

    await releases.first().click();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    await expect(page.getByRole('heading', { level: 1, name: /prod-v/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /All releases/ })).toBeVisible();
  });

  test('guest: /changelog/feed.xml serves the RSS feed, not a redirect', async ({ request }) => {
    const response = await request.get('/changelog/feed.xml', { maxRedirects: 0 });
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('xml');
    const body = await response.text();
    expect(body).toContain('<rss');
    expect(body).toContain('<item>');
  });

  test('guest: footer links the public changelog', async ({ page }) => {
    await page.goto('/');
    const footer = page.getByRole('contentinfo');
    await footer.locator('a[href="/changelog"]').click();
    await expect(page).toHaveURL(/\/changelog$/);
    await expect(page.getByRole('heading', { name: 'Changelog', exact: true })).toBeVisible();
  });

  test('guest: /status loads service health through the BFF', async ({ page, request }) => {
    const enabled = await request.post(`${ADAPTER_BASE_URL}/__route-contract/health-status`);
    expect(enabled.status()).toBe(204);

    const response = await page.goto('/status');
    expect(response?.status()).toBe(200);
    await expect(page).toHaveURL(/\/status$/);
    await expect(page.getByRole('heading', { level: 1, name: 'System Status' })).toBeVisible();
    // #1036 Registry redesign renamed the "Overall System Status" heading to sentence-case "Overall status".
    await expect(page.getByRole('heading', { name: 'Overall status' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Critical Services' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'postgresql' })).toBeVisible();
    await expect(page.getByText('Failed to Load Status')).toHaveCount(0);

    // The stub answers 200 only with the server-side API key, so this request
    // came from the Next route handler, not from the visitor's browser.
    const log = await request.get(`${ADAPTER_BASE_URL}/__route-contract/requests`);
    const { requests } = (await log.json()) as { requests: AdapterRequest[] };
    expect(requests.some((r) => r.method === 'GET' && r.path === '/health/status')).toBe(true);
  });
});
