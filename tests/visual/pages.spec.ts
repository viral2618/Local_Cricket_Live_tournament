import { expect, test } from '@playwright/test';

const PAGES = [
  { name: 'landing', path: '/' },
  { name: 'home', path: '/home' },
  { name: 'matches', path: '/matches' },
  { name: 'turfs', path: '/turfs' },
  { name: 'alerts', path: '/alerts' },
  { name: 'login', path: '/login' },
] as const;

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'mobile', width: 390, height: 844 },
] as const;

for (const viewport of VIEWPORTS) {
  test.describe(`Visual regression (${viewport.name} ${viewport.width}px)`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    for (const target of PAGES) {
      test(`${target.name} (${target.path}) matches baseline screenshot`, async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.goto(target.path, { waitUntil: 'load' });

        await page.addStyleTag({
          content: `
            *, *::before, *::after {
              animation-duration: 0s !important;
              animation-delay: 0s !important;
              transition-duration: 0s !important;
              transition-delay: 0s !important;
              caret-color: transparent !important;
            }
          `,
        });
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(400);

        await expect(page).toHaveScreenshot(`${target.name}-${viewport.name}.png`, {
          maxDiffPixelRatio: 0.02,
          animations: 'disabled',
        });
      });
    }
  });
}
