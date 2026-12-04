import { test, expect } from '@playwright/test';
import { AuthPage } from '../page-objects/AuthPage';
import { SearchPage } from '../page-objects/SearchPage';
import { ChatPage } from '../page-objects/ChatPage';

/**
 * Authentication Flow E2E Tests
 *
 * Tests authentication functionality including:
 * - Sign in
 * - Sign up
 * - Protected route access
 * - Session persistence
 */

test.describe('Authentication Flow', () => {
  let authPage: AuthPage;
  let searchPage: SearchPage;
  let chatPage: ChatPage;

  test.beforeEach(async ({ page }) => {
    // Initialize page objects
    authPage = new AuthPage(page);
    searchPage = new SearchPage(page);
    chatPage = new ChatPage(page);
  });

  test('user can sign in with valid credentials', async ({ page }) => {
    // Mock Supabase auth sign in
    await page.route('**/auth/v1/token**', route => {
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          access_token: 'mock-access-token',
          token_type: 'bearer',
          expires_in: 3600,
          refresh_token: 'mock-refresh-token',
          user: {
            id: 'test-user-123',
            email: 'test@example.com',
            created_at: new Date().toISOString()
          }
        })
      });
    });

    // Navigate to sign in page
    await authPage.gotoSignIn();

    // Verify sign in form is visible
    await expect(authPage.emailInput).toBeVisible();
    await expect(authPage.passwordInput).toBeVisible();
    await expect(authPage.signInButton).toBeVisible();

    // Sign in
    await authPage.signIn('test@example.com', 'password123');

    // Wait for navigation away from the auth page rather than a hard delay
    await page.waitForURL(/\/(search|chat|\s*)$/, { timeout: 10000 }).catch(() => {
      // waitForURL rejects if the pattern is never matched; we verify below
    });

    // Verify redirect to app (search or chat page)
    const currentUrl = page.url();
    const redirectedToApp = currentUrl.includes('/search') || currentUrl.includes('/chat') || currentUrl.endsWith('/');

    expect(redirectedToApp).toBeTruthy();
  });

  test('user cannot access protected routes without authentication', async ({ page }) => {
    // Try to access search page without auth
    await page.goto('/search');

    // Wait for navigation to settle — either a redirect to login has occurred
    // or the page has loaded (which we then interrogate further).
    await page.waitForLoadState('domcontentloaded');

    // Should redirect to login or show login prompt
    const currentUrl = page.url();
    const onLoginPage = currentUrl.includes('/auth/login') || currentUrl.includes('/login');
    const hasLoginForm = await authPage.emailInput.isVisible({ timeout: 3000 }).catch(() => false);

    // Either redirected to login or login form is visible
    expect(onLoginPage || hasLoginForm).toBeTruthy();
  });

  test('user can sign up with a valid invite code', async ({ page }) => {
    // The sign-up form no longer calls Supabase's signup endpoint directly —
    // it redeems the invite code through the BFF route, then signs in.
    await page.route('**/api/auth/redeem-invite', route => {
      route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'created' })
      });
    });

    // A successful redemption immediately signs the user in.
    await page.route('**/auth/v1/token**', route => {
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          access_token: 'mock-access-token',
          token_type: 'bearer',
          expires_in: 3600,
          refresh_token: 'mock-refresh-token',
          user: {
            id: 'new-user-456',
            email: 'newuser@example.com',
            created_at: new Date().toISOString()
          }
        })
      });
    });

    // Navigate to sign up page
    await authPage.gotoSignUp();

    // Verify sign up form is visible. authPage.passwordInput matches
    // /password/i, which is now ambiguous on this page (it also matches the
    // repeat-password field), so check the exact "Password" field directly.
    await expect(authPage.emailInput).toBeVisible();
    await expect(page.getByLabel('Password', { exact: true })).toBeVisible();

    // Fill the invite code plus the rest of the form directly — the
    // shared signUp() helper predates the invite-code and repeat-password
    // fields and doesn't fill either.
    await page.getByLabel(/invite code/i).fill('PILOT-2026');
    await page.getByLabel('Email', { exact: true }).fill('newuser@example.com');
    await page.getByLabel('Password', { exact: true }).fill('correct horse battery');
    await page.getByLabel(/repeat password/i).fill('correct horse battery');
    await authPage.signUpButton.click();

    // A valid invite code redeems, signs the user in, and redirects home.
    // No .catch() guard: if the redirect doesn't happen, the test must fail.
    await page.waitForURL(/\/$/, { timeout: 10000 });
  });

  test('user sees error with invalid credentials', async ({ page }) => {
    // Mock auth error
    await page.route('**/auth/v1/token**', route => {
      route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({
          error: 'invalid_grant',
          error_description: 'Invalid login credentials'
        })
      });
    });

    // Navigate to sign in
    await authPage.gotoSignIn();

    // Try to sign in with invalid credentials
    await authPage.signIn('wrong@example.com', 'wrongpassword');

    // Wait for an error indicator to appear instead of sleeping
    const errorIndicator = page
      .locator('text=/invalid.*credentials|wrong.*password|error|failed/i')
      .or(page.locator('[role="alert"], .error, [class*="error"]'));
    await expect(errorIndicator.first()).toBeVisible({ timeout: 10000 });

    // Should show error message
    const hasError = await page.locator('text=/invalid.*credentials|wrong.*password|error|failed/i').isVisible({ timeout: 3000 }).catch(() => false);
    const hasErrorStyle = await page.locator('[role="alert"], .error, [class*="error"]').isVisible({ timeout: 3000 }).catch(() => false);

    expect(hasError || hasErrorStyle).toBeTruthy();
  });

  test('user can navigate between sign in and sign up', async ({ page }) => {
    await authPage.gotoSignIn();

    await page.locator('a[href="/auth/sign-up"]').first().click();
    await expect(page).toHaveURL(/\/auth\/sign-up/);
    await expect(authPage.signUpButton).toBeVisible();

    await page.locator('a[href="/auth/login"]').first().click();
    await expect(page).toHaveURL(/\/auth\/login/);
    await expect(authPage.signInButton).toBeVisible();
  });

  test('user can access forgot password', async ({ page }) => {
    await authPage.gotoSignIn();

    await page.locator('a[href="/auth/forgot-password"]').first().click();
    await expect(page).toHaveURL(/\/auth\/forgot-password/);
  });

  test('authenticated user can access search page', async ({ page }) => {
    // Mock authenticated session
    await page.addInitScript(() => {
      const mockSupabaseClient = {
        auth: {
          getUser: () => Promise.resolve({
            data: {
              user: {
                id: 'test-user-id',
                email: 'test@example.com'
              }
            },
            error: null
          }),
          getSession: () => Promise.resolve({
            data: {
              session: {
                user: {
                  id: 'test-user-id',
                  email: 'test@example.com'
                },
                access_token: 'mock-token'
              }
            },
            error: null
          })
        }
      };
      window.mockSupabaseClient = mockSupabaseClient;
    });

    // Navigate to search page
    await searchPage.goto();

    // Should be able to access search page
    await searchPage.verifyExpandedMode();

    // Verify we're not redirected to login
    expect(page.url()).toContain('/search');
  });

  test('authenticated user can access chat page', async ({ page }) => {
    // Mock authenticated session
    await page.addInitScript(() => {
      const mockSupabaseClient = {
        auth: {
          getUser: () => Promise.resolve({
            data: {
              user: {
                id: 'test-user-id',
                email: 'test@example.com'
              }
            },
            error: null
          }),
          getSession: () => Promise.resolve({
            data: {
              session: {
                user: {
                  id: 'test-user-id',
                  email: 'test@example.com'
                },
                access_token: 'mock-token'
              }
            },
            error: null
          })
        }
      };
      window.mockSupabaseClient = mockSupabaseClient;
    });

    // Navigate to chat page
    await chatPage.goto();

    // Should be able to access chat page
    await chatPage.verifyWelcomeScreen();

    // Verify we're not redirected to login
    expect(page.url()).toContain('/chat');
  });

  test('sign in form validates email format', async ({ page }) => {
    await authPage.gotoSignIn();

    // Filling the password field blurs the email field, which runs its validation.
    await authPage.emailInput.fill('invalid-email');
    await authPage.passwordInput.fill('password123');

    await expect(authPage.emailInput).toHaveAttribute('aria-invalid', 'true');
    await expect(
      page.getByRole('alert').filter({ hasText: /valid email address/i }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/auth\/login/);
  });

  test('sign up form validates password requirements', async ({ page }) => {
    await authPage.gotoSignUp();

    await authPage.emailInput.fill('test@example.com');
    await authPage.passwordInput.fill('123'); // Too short
    // Blur explicitly: clicking a button does not focus it in WebKit.
    await authPage.passwordInput.blur();

    await expect(authPage.passwordInput).toHaveAttribute('aria-invalid', 'true');
    await expect(
      page.getByRole('alert').filter({ hasText: /at least 12 characters/i }),
    ).toBeVisible();
  });
});
