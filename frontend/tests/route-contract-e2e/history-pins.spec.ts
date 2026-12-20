import { expect, test, type APIRequestContext } from '@playwright/test';

import {
  ADAPTER_BASE_URL,
  type AdapterRequest,
  expectNoUnexpectedStubRequests,
  setSyntheticSession,
} from './synthetic-session';

/**
 * `/history` pin toggle (prune plan B9, #228). Pins are rows of
 * `saved_searches` behind `/api/saved-searches`; the stub keeps them in memory,
 * so a reload proves the pin was persisted, not just held in client state.
 * The retired `/saved-searches` page redirects here.
 */

const QUERY = 'route contract pin query';
const TOGGLE = `Pin search “${QUERY}”`;

async function resetAdapter(request: APIRequestContext): Promise<void> {
  const response = await request.post(`${ADAPTER_BASE_URL}/__route-contract/reset`);
  expect(response.status()).toBe(204);
}

async function savedSearchWrites(request: APIRequestContext): Promise<AdapterRequest[]> {
  const response = await request.get(`${ADAPTER_BASE_URL}/__route-contract/requests`);
  const { requests } = (await response.json()) as { requests: AdapterRequest[] };
  return requests.filter((r) => r.path === '/rest/v1/saved_searches' && r.method !== 'GET');
}

test.describe('history pins contract', () => {
  test.beforeEach(async ({ context, request }) => {
    await context.clearCookies();
    await resetAdapter(request);
  });

  test.afterEach(async ({ request }) => {
    await expectNoUnexpectedStubRequests(request);
  });

  test('/saved-searches redirects to /history', async ({ request }) => {
    const response = await request.get('/saved-searches', { maxRedirects: 0 });
    expect(response.status()).toBe(308);
    expect(new URL(response.headers()['location'], 'http://x').pathname).toBe('/history');
  });

  test('pins a history search to the top, keeps it across a reload, then unpins it', async ({
    context,
    page,
    request,
  }) => {
    await setSyntheticSession(context);
    await page.goto('/history');

    const pinnedRegion = page.getByRole('region', { name: 'Pinned searches' });
    const rowToggle = page.getByRole('button', { name: TOGGLE });
    await expect(rowToggle).toHaveAttribute('aria-pressed', 'false');
    await expect(pinnedRegion).toHaveCount(0);

    await rowToggle.click();

    await expect(pinnedRegion).toBeVisible();
    const pinnedLink = pinnedRegion.getByRole('link', { name: QUERY, exact: true });
    await expect(pinnedLink).toHaveAttribute(
      'href',
      '/search?engine=curated&q=route+contract+pin+query&mode=thinking&lang=pl',
    );
    // Both the pinned card and the history row now report the pressed state.
    for (const toggle of await page.getByRole('button', { name: TOGGLE }).all()) {
      await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    }
    // The other history row is untouched.
    await expect(
      page.getByRole('button', { name: 'Pin search “route contract other query”' }),
    ).toHaveAttribute('aria-pressed', 'false');

    await page.reload();
    await expect(pinnedRegion.getByRole('link', { name: QUERY, exact: true })).toBeVisible();

    await pinnedRegion.getByRole('button', { name: TOGGLE }).click();
    await expect(pinnedRegion).toHaveCount(0);
    await expect(page.getByRole('button', { name: TOGGLE })).toHaveAttribute(
      'aria-pressed',
      'false',
    );

    expect((await savedSearchWrites(request)).map((r) => r.method)).toEqual(['POST', 'DELETE']);
  });
});
