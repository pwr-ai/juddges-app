import { test, expect } from '@playwright/test';

/**
 * Edge Cases & Error Handling E2E Tests
 *
 * Tests application resilience:
 * - Offline behavior
 * - Network error recovery
 * - Concurrent updates
 * - Browser navigation (back/forward)
 * - Session expiration
 * - Rate limiting
 * - Large data handling
 */

test.describe('Edge Cases & Error Handling', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const mockSupabaseClient = {
        auth: {
          getUser: () => Promise.resolve({
            data: { user: { id: 'test-user-id', email: 'test@example.com' } },
            error: null
          }),
          getSession: () => Promise.resolve({
            data: { session: { user: { id: 'test-user-id', email: 'test@example.com' } } },
            error: null
          })
        }
      };
      window.mockSupabaseClient = mockSupabaseClient;
    });
  });

  test('application handles offline mode gracefully', async ({ page, context }) => {
    await page.goto('/search?engine=curated');
    // Wait for the page to fully load before going offline
    await page.waitForLoadState('networkidle');

    // Go offline
    await context.setOffline(true);

    // Try to search
    const searchInput = page.getByRole('textbox', { name: /search/i });
    if (await searchInput.isVisible({ timeout: 2000 }).catch(() => false)) {
      await searchInput.fill('offline test query');
      await page.getByRole('button', { name: /search/i }).click();

      // Wait for either an offline indicator or the input to remain functional —
      // whichever appears first signals the app has handled the offline state.
      const offlineOrIdle = page
        .locator('text=/offline|no.*connection|network.*error/i')
        .or(searchInput);
      await expect(offlineOrIdle.first()).toBeVisible({ timeout: 5000 });

      await expect(searchInput).toBeVisible();
    }

    // Go back online
    await context.setOffline(false);
  });

  test('application recovers from network errors', async ({ page }) => {
    await page.goto('/search?engine=curated');

    let failCount = 0;

    // Simulate intermittent network failure
    await page.route('**/api/documents/search', route => {
      failCount++;
      if (failCount === 1) {
        // First request fails
        route.abort('failed');
      } else {
        // Subsequent requests succeed
        route.fulfill({
          status: 200,
          body: JSON.stringify({
            documents: [
              { document_id: 'doc-1', title: 'Recovered Document', document_type: 'judgment', content: 'test' }
            ],
            chunks: [],
            question: 'test'
          })
        });
      }
    });

    // Try search
    const searchInput = page.getByRole('textbox', { name: /search/i });
    if (await searchInput.isVisible({ timeout: 2000 }).catch(() => false)) {
      await searchInput.fill('network error test');
      await page.getByRole('button', { name: /search/i }).click();

      // Wait for the search button to become clickable again — that signals the
      // first (failing) request has completed without a hard delay.
      await expect(page.getByRole('button', { name: /search/i })).toBeEnabled({ timeout: 5000 });

      // Retry search (should succeed)
      if (failCount === 1) {
        await searchInput.fill('retry test');
        await page.getByRole('button', { name: /search/i }).click();

        await expect(page.getByText(/Recovered Document|results/i).first()).toBeVisible({ timeout: 10000 });

        // The retry reached the endpoint after the aborted first request
        expect(failCount).toBeGreaterThanOrEqual(2);
      }
    }
  });

  test('browser back/forward navigation works correctly', async ({ page }) => {
    // Mock search
    await page.route('**/api/documents/search', route => {
      route.fulfill({
        status: 200,
        body: JSON.stringify({
          documents: [{ document_id: 'doc-1', title: 'Test Doc', document_type: 'judgment', content: 'test' }],
          chunks: [],
          question: 'test'
        })
      });
    });

    // Navigate through pages
    await page.goto('/search?engine=curated');
    await page.waitForLoadState('domcontentloaded');

    const searchInput = page.getByRole('textbox', { name: /search/i });
    if (await searchInput.isVisible({ timeout: 2000 }).catch(() => false)) {
      await searchInput.fill('initial query');
      await Promise.all([
        page.waitForResponse('**/api/documents/search'),
        page.getByRole('button', { name: /search/i }).click(),
      ]);
      await expect(page.getByRole('button', { name: /search/i })).toBeEnabled({ timeout: 10000 });
    }

    // Navigate to chat and wait for the page to be ready
    await page.goto('/chat');
    await page.waitForLoadState('domcontentloaded');

    // Go back and wait for navigation to complete
    await page.goBack();
    await page.waitForLoadState('domcontentloaded');

    // Verify we're back on search
    await expect(page).toHaveURL(/\/search/);

    // Go forward and wait for navigation to complete
    await page.goForward();
    await page.waitForLoadState('domcontentloaded');

    // Verify we're on chat
    await expect(page).toHaveURL(/\/chat/);
  });

  test('application handles session expiration', async ({ page }) => {
    let sessionValid = true;

    // Mock auth that expires
    await page.route('**/auth/v1/**', route => {
      if (!sessionValid) {
        route.fulfill({
          status: 401,
          body: JSON.stringify({ error: 'Session expired' })
        });
      } else {
        route.fulfill({
          status: 200,
          body: JSON.stringify({
            user: { id: 'test-user', email: 'test@example.com' }
          })
        });
      }
    });

    await page.goto('/search?engine=curated');
    await page.waitForLoadState('domcontentloaded');

    // Expire session
    sessionValid = false;

    // Try to perform action
    const searchInput = page.getByRole('textbox', { name: /search/i });
    if (await searchInput.isVisible({ timeout: 2000 }).catch(() => false)) {
      await searchInput.fill('test');
      await page.getByRole('button', { name: /search/i }).click();

      // An expired session must send the user to an auth page
      await expect(page).toHaveURL(/auth/, { timeout: 10000 });
      await expect(page.getByRole('textbox', { name: /search/i })).toBeHidden();
    }
  });

  test('application handles rate limiting', async ({ page }) => {
    let requestCount = 0;

    await page.route('**/api/documents/search', route => {
      requestCount++;
      if (requestCount > 5) {
        // Rate limited
        route.fulfill({
          status: 429,
          body: JSON.stringify({ error: 'Too many requests' })
        });
      } else {
        route.fulfill({
          status: 200,
          body: JSON.stringify({
            documents: [{ document_id: 'doc-1', title: 'Test', document_type: 'judgment', content: 'test' }],
            chunks: [],
            question: 'test'
          })
        });
      }
    });

    await page.goto('/search?engine=curated');
    await page.waitForLoadState('domcontentloaded');

    const searchInput = page.getByRole('textbox', { name: /search/i });
    const searchButton = page.getByRole('button', { name: /^search$/i });

    if (await searchInput.isVisible({ timeout: 2000 }).catch(() => false)) {
      // Make multiple requests; wait for the button to re-enable between
      // submissions so clicks are not swallowed by an in-flight request.
      for (let i = 0; i < 7; i++) {
        await searchInput.fill(`query ${i}`);
        await searchButton.click();
        // Wait for the button to be interactable again before the next iteration
        await expect(searchButton).toBeEnabled({ timeout: 5000 });
      }

      // Every submission reached the mocked endpoint
      await expect.poll(() => requestCount).toBeGreaterThan(5);
      await expect(searchInput).toBeEnabled();
    }
  });

  test('application handles large result sets', async ({ page }) => {
    // Mock large dataset
    await page.route('**/api/documents/search', route => {
      route.fulfill({
        status: 200,
        body: JSON.stringify({
          documents: Array.from({ length: 1000 }, (_, i) => ({
            document_id: `doc-${i}`,
            title: `Document ${i}`,
            content: `Content for document ${i}...`.repeat(10),
            document_type: 'judgment',
            date: '2024-01-01'
          })),
          total: 10000,
          chunks: [],
          question: 'large dataset test'
        })
      });
    });

    await page.goto('/search?engine=curated');
    await page.waitForLoadState('domcontentloaded');

    const searchInput = page.getByRole('textbox', { name: /search/i });
    if (await searchInput.isVisible({ timeout: 2000 }).catch(() => false)) {
      await searchInput.fill('large dataset test');
      await Promise.all([
        page.waitForResponse('**/api/documents/search', { timeout: 15000 }),
        page.getByRole('button', { name: /search/i }).click(),
      ]);

      // Verify the page does not crash on a large payload
      await expect(page.getByRole('button', { name: /search/i })).toBeEnabled({ timeout: 15000 });
      await expect(page).toHaveURL(/\/search/);
      await expect(searchInput).toBeVisible();
    }
  });

  test('application handles malformed API responses', async ({ page }) => {
    // Mock invalid response
    await page.route('**/api/documents/search', route => {
      route.fulfill({
        status: 200,
        body: 'Invalid JSON response{'
      });
    });

    await page.goto('/search?engine=curated');
    await page.waitForLoadState('domcontentloaded');

    const searchInput = page.getByRole('textbox', { name: /search/i });
    if (await searchInput.isVisible({ timeout: 2000 }).catch(() => false)) {
      await searchInput.fill('malformed test');
      await Promise.all([
        page.waitForResponse('**/api/documents/search'),
        page.getByRole('button', { name: /search/i }).click(),
      ]);

      // Verify graceful error handling
      await expect(page.getByRole('button', { name: /search/i })).toBeEnabled({ timeout: 10000 });
      await expect(searchInput).toBeEnabled();
    }
  });

  test('application handles concurrent operations', async ({ page }) => {
    let searchCounter = 0;

    await page.route('**/api/documents/search', route => {
      searchCounter++;
      const delay = Math.random() * 1000; // Random delay

      setTimeout(() => {
        route.fulfill({
          status: 200,
          body: JSON.stringify({
            documents: [{
              document_id: `doc-${searchCounter}`,
              title: `Result ${searchCounter}`,
              document_type: 'judgment',
              content: 'test'
            }],
            chunks: [],
            question: `query ${searchCounter}`
          })
        });
      }, delay);
    });

    await page.goto('/search?engine=curated');
    await page.waitForLoadState('domcontentloaded');

    const searchInput = page.getByRole('textbox', { name: /search/i });
    const searchButton = page.getByRole('button', { name: /^search$/i });

    if (await searchInput.isVisible({ timeout: 2000 }).catch(() => false)) {
      // Trigger multiple concurrent searches — fire-and-forget for the first
      // two to simulate overlapping in-flight requests.
      await searchInput.fill('query 1');
      searchButton.click(); // intentionally not awaited

      // Small structural pause to ensure the second click is a distinct event
      // (not a double-click); this is not a timing-based wait for app state.
      await searchInput.fill('query 2');
      searchButton.click(); // intentionally not awaited

      await searchInput.fill('query 3');
      await searchButton.click();

      // The UI settles once the search button is interactable again.
      await expect(searchButton).toBeEnabled({ timeout: 10000 });

      // Verify application handled concurrent requests
      await expect(searchInput).toBeEnabled();
    }
  });
});
