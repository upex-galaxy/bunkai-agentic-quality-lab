/**
 * KATA Architecture - Dashboard E2E Test
 *
 * Simple validation test to verify the Global Setup authentication works.
 * This test relies on the e2e-auth.setup.ts to have already logged in
 * and saved the browser session to .auth/user.json.
 *
 * If this test passes, it confirms:
 * 1. The e2e-setup project ran successfully
 * 2. Login via UI worked
 * 3. Storage state was saved and loaded correctly
 * 4. The authenticated session is valid
 */

import { expect, test } from '@TestFixture';

test.describe('BK-112: Dashboard', { tag: ['@critical'] }, () => {
  /**
   * @critical - Validates Global Setup authentication
   *
   * This test verifies that the authenticated session from e2e-setup
   * is correctly loaded and allows access to protected pages.
   */
  test('BK-112: should load dashboard with authenticated session', async ({ ui }) => {
    await ui.home.open();

    await expect(ui.home.page).not.toHaveURL(/.*\/login.*/);
    await expect(ui.home.page).toHaveTitle(/.+/);
  });

  /**
   * Validates that the test user info is accessible via API.
   * Uses the same session from the browser to verify API access.
   */
  test('BK-112: should access user info via API with session token', async ({ test: fixture }) => {
    // Use helper (not ATC) — this is a read-only verification
    const [response, userInfo] = await fixture.api.auth.getCurrentUser();

    // Test-level assertions (Bunkai /v1/me format: { user, workspaces, ... })
    expect(response.ok()).toBe(true);
    expect(response.status()).toBe(200);
    expect(userInfo.user.email).toBeDefined();
    expect(userInfo.user.id).toBeDefined();
  });
});
