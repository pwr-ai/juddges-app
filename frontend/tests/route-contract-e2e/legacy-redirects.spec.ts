import { expect, test } from '@playwright/test';

import {
  ADAPTER_BASE_URL,
  APP_BASE_URL,
  expectNoUnexpectedStubRequests,
} from './synthetic-session';

/**
 * Retired routes (prune plan Batch B, item B7).
 *
 * `/statistics` became the statistics view of the extracted-data search and
 * `/dataset-comparison` became a section of the public `/use-cases` page. Both
 * old URLs are bookmarked and indexed, so they answer with a permanent (308)
 * redirect from `next.config.ts` rather than a 404. The redirect runs before
 * middleware: the auth gate applies to the destination only.
 */
test.describe('legacy route redirects', () => {
  test.beforeEach(async ({ context, request }) => {
    await context.clearCookies();
    const response = await request.post(`${ADAPTER_BASE_URL}/__route-contract/reset`);
    expect(response.status()).toBe(204);
  });

  test.afterEach(async ({ request }) => {
    await expectNoUnexpectedStubRequests(request);
  });

  test('/statistics redirects permanently to the extractions statistics view', async ({
    request,
  }) => {
    const response = await request.get(`${APP_BASE_URL}/statistics`, { maxRedirects: 0 });
    expect(response.status()).toBe(308);
    expect(response.headers()['location']).toBe('/search/extractions?view=stats');
  });

  test('/statistics keeps the incoming query string', async ({ request }) => {
    const response = await request.get(`${APP_BASE_URL}/statistics?utm_source=mail`, {
      maxRedirects: 0,
    });
    expect(response.status()).toBe(308);
    const location = new URL(response.headers()['location'], APP_BASE_URL);
    expect(location.pathname).toBe('/search/extractions');
    expect(location.searchParams.get('view')).toBe('stats');
    expect(location.searchParams.get('utm_source')).toBe('mail');
  });

  test('/dataset-comparison redirects permanently to the /use-cases section', async ({
    request,
  }) => {
    const response = await request.get(`${APP_BASE_URL}/dataset-comparison`, {
      maxRedirects: 0,
    });
    expect(response.status()).toBe(308);
    expect(response.headers()['location']).toBe('/use-cases#dataset-comparison');
  });

  test('a signed-out visitor following /dataset-comparison lands on the comparison', async ({
    page,
  }) => {
    const response = await page.goto('/dataset-comparison');
    expect(response?.status()).toBe(200);
    await expect(page).toHaveURL(/\/use-cases#dataset-comparison$/);

    const main = page.getByRole('main');
    await expect(main.getByRole('heading', { level: 1, name: 'Use Cases' })).toBeVisible();
    // #1036 Registry redesign renamed the section heading to "UK and Polish datasets compared" (DatasetComparisonSection.tsx).
    await expect(
      main.getByRole('heading', { level: 2, name: /UK and Polish datasets compared/i }),
    ).toBeVisible();
    await expect(main.getByRole('heading', { level: 2, name: 'Methodology' })).toBeVisible();
  });
});
