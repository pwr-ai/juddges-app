import { expect, test, type APIRequestContext } from '@playwright/test';

import { ADAPTER_BASE_URL, expectNoUnexpectedStubRequests, setSyntheticSession } from './synthetic-session';

/**
 * "In similar cases…" cohort block on /precedents (#726), route-contract
 * coverage. Exercises `POST /precedents/find` through the real BFF route,
 * asserts the grouped block a user reads, and follows a bar click through to
 * the filtered ranked list.
 */

async function resetAdapter(request: APIRequestContext): Promise<void> {
  const response = await request.post(`${ADAPTER_BASE_URL}/__route-contract/reset`);
  expect(response.status()).toBe(204);
}

test.describe('precedents cohort contract', () => {
  test.beforeEach(async ({ context, request }) => {
    await context.clearCookies();
    await resetAdapter(request);
  });

  test.afterEach(async ({ request }) => {
    await expectNoUnexpectedStubRequests(request);
  });

  test('renders the grouped block and filters the ranked list on a bar click', async ({
    page,
    context,
  }) => {
    await setSyntheticSession(context);

    await page.goto('/precedents');

    await page
      .getByRole('textbox', { name: 'Fact pattern or legal question' })
      .fill('a juvenile drug appeal with three co-defendants');
    await page.getByRole('button', { name: /search for precedents/i }).click();

    const block = page.getByTestId('cohort-insights');
    await expect(block).toBeVisible();

    // 3 of the 4 cohort members were dismissed — the headline names that
    // bucket (default grouping is `appeal_outcome`, the first of
    // COHORT_GROUP_FIELDS). The stub's `dismissed` isn't a real
    // appeal_outcome enum token, so it only round-trips through
    // formatEnumOptionLabel's capitalization fallback, not prefix-stripping.
    await expect(block).toContainText('In 3 of 4 similar cases: Dismissed');

    await expect(page.getByText('R v Dismissed')).toBeVisible();
    await expect(page.getByText('R v Allowed')).toBeVisible();

    // Plotly's y-axis tick label ("dismissed") sits outside the chart's
    // interactive drag layer, so clicking it never reaches the trace's click
    // handler — even with `force`. The bar itself (the filled `<path>` in the
    // point group carrying the outside count label "3") is inside that layer
    // and does register. Located by its count text rather than index, since
    // sort order is a groupCohort implementation detail, not spec.
    //
    // This locator reaches into Plotly's internal DOM (`g.point`,
    // `data-unformatted`) and clicks with `force: true`, skipping the
    // actionability check — the only spec in this gate that does either.
    // `frontend/package.json` pins `"plotly.js-dist": "^4.1.0"`, a caret
    // range, so a lockfile refresh can move Plotly's internals without any
    // app-code change. If this spec starts failing after a dependency bump
    // with no app change, check here first.
    const dismissedBar = block
      .locator('g.point', { has: page.locator('text[data-unformatted="3"]') })
      .locator('path');
    await expect(dismissedBar).toHaveCount(1);
    await dismissedBar.click({ force: true });

    // The filter chip names the active value and how many of the 2 ranked
    // results survive it — only `p-dismissed` carries `dismissed`.
    await expect(block).toContainText('Filtered to Dismissed');
    await expect(block).toContainText('1 of 2 ranked results');

    await expect(page.getByText('R v Allowed')).toHaveCount(0);
    await expect(page.getByText('R v Dismissed')).toBeVisible();

    await block.getByRole('button', { name: /clear filter/i }).click();
    await expect(page.getByText('R v Allowed')).toBeVisible();
  });

  test('applies and clears the cohort filter with the keyboard alone (#741)', async ({
    page,
    context,
  }) => {
    await setSyntheticSession(context);

    await page.goto('/precedents');
    await page
      .getByRole('textbox', { name: 'Fact pattern or legal question' })
      .fill('a juvenile drug appeal with three co-defendants');
    await page.getByRole('button', { name: /search for precedents/i }).click();

    const block = page.getByTestId('cohort-insights');
    await expect(block).toBeVisible();

    const dismissed = block.getByRole('button', { name: 'dismissed: 3' });
    await dismissed.focus();
    await expect(dismissed).toBeFocused();
    await page.keyboard.press('Enter');

    await expect(block).toContainText('Filtered to Dismissed');
    await expect(page.getByText('R v Allowed')).toHaveCount(0);

    const clear = block.getByRole('button', { name: /clear filter/i });
    await clear.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText('R v Allowed')).toBeVisible();
  });

  test('selects ranked precedents and exposes the reasoning-lines continue link (#728)', async ({
    page,
    context,
  }) => {
    await setSyntheticSession(context);

    await page.goto('/precedents');
    // #1036 Registry redesign replaced the "Describe the fact pattern" placeholder with an "For example: ..." hint;
    // the field is now located by its accessible name (label "Fact pattern or legal question").
    await page
      .getByRole('textbox', { name: /fact pattern or legal question/i })
      .fill('a juvenile drug appeal with three co-defendants');
    await page.getByRole('button', { name: /search for precedents/i }).click();

    await page.getByRole('checkbox', { name: /select .*R v Dismissed/i }).check();
    await page.getByRole('checkbox', { name: /select .*R v Allowed/i }).check();

    await expect(page.getByText('2 selected')).toBeVisible();
    // Link builder does not UUID-filter; only the reading side does.
    await expect(page.getByRole('link', { name: /open reasoning lines/i })).toHaveAttribute(
      'href',
      '/reasoning-lines?judgments=' + encodeURIComponent('p-dismissed,p-allowed'),
    );
  });
});
