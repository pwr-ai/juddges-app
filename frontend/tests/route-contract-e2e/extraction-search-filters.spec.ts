import { expect, test, type Locator, type Page, type APIRequestContext } from '@playwright/test';

import {
  ADAPTER_BASE_URL,
  expectNoUnexpectedStubRequests,
  setSyntheticSession,
} from './synthetic-session';

/**
 * /search/extractions list view (#583), PR-gated route-contract coverage.
 *
 * Ported from tests/e2e/search/extractions.spec.ts (dispatch-only). Requests
 * go browser -> real BFF /api/extractions/base-schema/filter -> stub, so the
 * BFF forwarding of `text_query` and `filters` is proven. The stub derives
 * total_count from the body: 320 baseline, -40 text, -30 offender_gender,
 * -10 co_def_acc_num. Rows are intentionally empty: assert only on the count
 * line, chips, URL and controls.
 */

async function resetAdapter(request: APIRequestContext): Promise<void> {
  const response = await request.post(`${ADAPTER_BASE_URL}/__route-contract/reset`);
  expect(response.status()).toBe(204);
}

function advancedDrawer(page: Page): Locator {
  return page.getByTestId('advanced-filters-drawer');
}

async function expandDrawer(page: Page): Promise<void> {
  await advancedDrawer(page).getByRole('button', { name: /^Filters/ }).click();
}

function genderFemaleCheckbox(page: Page): Locator {
  return advancedDrawer(page)
    .getByRole('group', { name: 'Gender', exact: true })
    .getByLabel('Female', { exact: true });
}

test.describe('extraction search list view contract', () => {
  test.beforeEach(async ({ context, request }) => {
    await context.clearCookies();
    await resetAdapter(request);
  });

  test.afterEach(async ({ request }) => {
    await expectNoUnexpectedStubRequests(request);
  });

  // AC-1: text + filters drive the count and serialise into the URL.
  test('AC-1 happy path: text + filters drive results and serialise to the URL', async ({
    page,
    context,
  }) => {
    await setSyntheticSession(context);
    await page.goto('/search/extractions');
    await expect(page.getByText(/320 judgments/)).toBeVisible({ timeout: 15_000 });

    await page.getByLabel('Full-text search').fill('robbery');
    await expect(page.getByText(/280 judgments/)).toBeVisible();

    await expandDrawer(page);
    await genderFemaleCheckbox(page).check();
    await expect(page.getByText(/250 judgments/)).toBeVisible();
    await expect(page.locator('text=/Gender:\\s*Gender female/')).toBeVisible();

    await page.getByLabel('Co-defendants count minimum').fill('2');
    await expect(page.getByText(/240 judgments/)).toBeVisible();

    await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe('robbery');
    await expect.poll(() => new URL(page.url()).searchParams.get('f')).toBeTruthy();
  });

  // AC-2: URL restore after navigating away and back.
  test('AC-2 URL state restoration rehydrates the UI', async ({ page, context }) => {
    await setSyntheticSession(context);
    await page.goto('/search/extractions');
    await expect(page.getByText(/320 judgments/)).toBeVisible({ timeout: 15_000 });

    await page.getByLabel('Full-text search').fill('robbery');
    await expandDrawer(page);
    await genderFemaleCheckbox(page).check();
    await page.getByLabel('Co-defendants count minimum').fill('2');
    await expect(page.getByText(/240 judgments/)).toBeVisible();

    await expect.poll(() => new URL(page.url()).searchParams.get('f')).toBeTruthy();
    const capturedUrl = page.url();
    expect(capturedUrl).toContain('q=robbery');

    await page.goto('/search/extractions');
    await page.goto(capturedUrl);

    await expect(page.getByLabel('Full-text search')).toHaveValue('robbery');
    await expect(page.locator('text=/Gender:\\s*Gender female/')).toBeVisible();
    await expect(page.getByText('Co-defendants count:', { exact: false })).toBeVisible();

    await expandDrawer(page);
    await expect(genderFemaleCheckbox(page)).toBeChecked();
    await expect(page.getByLabel('Co-defendants count minimum')).toHaveValue('2');
    await expect(page.getByText(/240 judgments/)).toBeVisible();
  });

  // AC-3: clear-all resets URL, count and text bar.
  test('AC-3 clear-all resets the URL and restores the baseline count', async ({
    page,
    context,
  }) => {
    await setSyntheticSession(context);
    await page.goto('/search/extractions');
    await expect(page.getByText(/320 judgments/)).toBeVisible({ timeout: 15_000 });

    await page.getByLabel('Full-text search').fill('robbery');
    await expandDrawer(page);
    await genderFemaleCheckbox(page).check();
    await expect(page.getByText(/250 judgments/)).toBeVisible();
    await expect.poll(() => new URL(page.url()).searchParams.get('f')).toBeTruthy();

    // exact: the empty-state "Clear all filters" button would match otherwise.
    await page.getByRole('button', { name: 'Clear all', exact: true }).click();

    await expect.poll(() => new URL(page.url()).search).toBe('');
    await expect.poll(() => new URL(page.url()).pathname).toBe('/search/extractions');
    await expect(page.getByText(/320 judgments/)).toBeVisible();
    await expect(page.getByLabel('Full-text search')).toHaveValue('');
  });
});
