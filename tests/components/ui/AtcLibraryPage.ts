import { expect } from '@playwright/test';
import { UiBase } from '@ui/UiBase';
import { atc } from '@utils/decorators';

export class AtcLibraryPage extends UiBase {
  @atc('BK-1443')
  async expectAnonymousRedirectToLogin(): Promise<void> {
    const browser = this.page.context().browser();
    if (!browser) {
      throw new Error('ATC Library smoke requires a browser-backed page context.');
    }

    const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    try {
      for (const path of ['/atcs', '/projects']) {
        const requestUrl = new URL(this.buildUrl(path));
        const response = await context.request.get(requestUrl.href, { maxRedirects: 0 });

        expect(response.status(), `${path} should redirect without a session`).toBe(307);
        const location = response.headers().location;
        expect(location, `${path} should send a Location header`).toBeTruthy();
        const destination = new URL(location, requestUrl);
        expect(destination.origin).toBe(requestUrl.origin);
        expect(destination.pathname).toBe('/login');
        expect(destination.searchParams.get('next')).toBe(path);
      }
    }
    finally {
      await context.close();
    }
  }
}
