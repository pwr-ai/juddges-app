import { expect, test } from '@playwright/test';

import {
  ADAPTER_BASE_URL,
  APP_BASE_URL,
  expectNoUnexpectedStubRequests,
  setSyntheticSession,
} from './synthetic-session';

/**
 * Schema Studio is a panel of the schema pages (B5b of the prune plan):
 * `/schemas/new` for a blank schema, `/schemas/<id>?view=studio` for a saved
 * one. `/schema-chat`, its old route, only redirects, carrying the schema and
 * the `duplicate` / `mode` parameters over so old links keep working.
 */
const SCHEMA_ID = '20000000-0000-4000-8000-000000000001';

test.describe('schema studio panel', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test.beforeEach(async ({ context, request }) => {
    await context.clearCookies();
    const reset = await request.post(`${ADAPTER_BASE_URL}/__route-contract/reset`);
    expect(reset.status()).toBe(204);
  });

  test.afterEach(async ({ request }) => {
    await expectNoUnexpectedStubRequests(request);
  });

  test('/schema-chat redirects to the matching studio view', async ({ context }) => {
    await setSyntheticSession(context);

    const cases: [string, string][] = [
      ['/schema-chat', '/schemas/new'],
      ['/schema-chat?mode=assistant', '/schemas/new?mode=assistant'],
      [`/schema-chat?schemaId=${SCHEMA_ID}`, `/schemas/${SCHEMA_ID}?view=studio`],
      [
        `/schema-chat?schemaId=${SCHEMA_ID}&duplicate=true`,
        `/schemas/${SCHEMA_ID}?view=studio&duplicate=true`,
      ],
    ];

    for (const [from, to] of cases) {
      const response = await context.request.get(`${APP_BASE_URL}${from}`, { maxRedirects: 0 });
      expect(response.status(), from).toBe(307);
      expect(new URL(response.headers()['location'], APP_BASE_URL).toString(), from).toBe(
        `${APP_BASE_URL}${to}`,
      );
    }
  });

  test('a legacy link lands in the studio panel of the schema', async ({ context }) => {
    await setSyntheticSession(context);
    const page = await context.newPage();

    await page.goto(`/schema-chat?schemaId=${SCHEMA_ID}`);

    await expect(page).toHaveURL(`${APP_BASE_URL}/schemas/${SCHEMA_ID}?view=studio`);
    const views = page.getByRole('navigation', { name: 'Schema views' });
    await expect(views.getByRole('link', { name: 'Studio' })).toHaveAttribute('aria-current', 'page');
    // #1036 Registry redesign renamed the studio chat heading "AI Schema Generator" to "Assistant" (ChatPane.tsx).
    await expect(page.getByRole('heading', { name: 'Assistant', exact: true })).toBeVisible();
  });

  test('overview and studio switch within /schemas/<id>', async ({ context }) => {
    await setSyntheticSession(context);
    const page = await context.newPage();

    await page.goto(`/schemas/${SCHEMA_ID}`);
    const views = page.getByRole('navigation', { name: 'Schema views' });
    await expect(views.getByRole('link', { name: 'Overview' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page.getByRole('heading', { name: 'Route contract schema' })).toBeVisible();

    await views.getByRole('link', { name: 'Studio' }).click();
    await expect(page).toHaveURL(`${APP_BASE_URL}/schemas/${SCHEMA_ID}?view=studio`);
    await expect(views.getByRole('link', { name: 'Studio' })).toHaveAttribute('aria-current', 'page');
    // #1036 Registry redesign renamed the studio chat heading "AI Schema Generator" to "Assistant" (ChatPane.tsx).
    await expect(page.getByRole('heading', { name: 'Assistant', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Import Schema' })).toBeVisible();

    await views.getByRole('link', { name: 'Overview' }).click();
    await expect(page).toHaveURL(`${APP_BASE_URL}/schemas/${SCHEMA_ID}`);
    await expect(page.getByRole('heading', { name: 'Route contract schema' })).toBeVisible();
  });

  test('/schemas/new opens a blank studio, not the schema not-found page', async ({ context }) => {
    await setSyntheticSession(context);
    const page = await context.newPage();

    const response = await page.goto('/schemas/new?mode=assistant');
    expect(response?.status()).toBe(200);

    const views = page.getByRole('navigation', { name: 'Schema views' });
    await expect(views.getByRole('link', { name: 'New schema' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    // #1036 Registry redesign renamed the studio chat heading "AI Schema Generator" to "Assistant" (ChatPane.tsx).
    await expect(page.getByRole('heading', { name: 'Assistant', exact: true })).toBeVisible();
    await expect(page.getByText('Untitled Schema Project')).toBeVisible();
  });
});
