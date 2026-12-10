import { test } from '@TestFixture';

test.describe('BK-439: Validate ATC Library access', () => {
  test('BK-439: should redirect to login when an unauthenticated visitor opens the ATC Library', { tag: ['@critical', '@security'] }, async ({ ui }) => {
    await ui.atcLibrary.expectAnonymousRedirectToLogin();
  });
});
