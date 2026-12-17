// Owner-requested local visual baseline: no TMS TC behind it, so it deliberately carries no @atc key.
import { test } from '@TestFixture';

test.describe('Visual: login page layout', () => {
  test('should match the login layout baseline when visited unauthenticated', async ({ ui }) => {
    await ui.login.goto();
    await ui.login.expectLayoutBaseline('login-layout');
  });
});
