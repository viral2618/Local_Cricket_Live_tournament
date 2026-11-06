/* Gullycast notification demo shooter.
   Shoots both notification demos into test-results/notification-demo/.
   Run: node shoot-notifications.cjs   (static file:// pages, no server needed) */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, 'test-results', 'notification-demo');

/* catalog page: menu buttons in list order */
const TYPES = [
  'quick-toast', 'status-strip', 'undo-snackbar', 'confirm-dialog', 'permission-ask',
  'push-banner', 'rich-notification', 'app-icon-badge', 'lock-stack',
  'live-activity', 'time-sensitive', 'silent-update',
];
/* long-running types: badge counts 1..3, live activity walks 6 balls */
const EXTRA_WAIT = { 7: 5200, 9: 6500, 10: 0, 11: 2300 };

/* platforms page */
const PLATS = ['ios', 'android', 'mac', 'web'];
const EVENTS = ['wicket', 'six', 'soon', 'chal'];

(async () => {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 1560, height: 1000 },
    deviceScaleFactor: 2,
  });
  const fonts = () => page.evaluate(() => document.fonts.ready);

  /* ---- page 1: every notification type, phone + spec ---- */
  await page.goto('file:///' + path.join(__dirname, 'notification-types.html').replace(/\\/g, '/'));
  await fonts();
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/catalog-00-full.png`, fullPage: true });
  for (let i = 0; i < TYPES.length; i++) {
    await page.locator(`#menu button[data-i="${i}"]`).click();
    await page.waitForTimeout(2400 + (EXTRA_WAIT[i] || 0));
    await page.locator('.right').screenshot({ path: `${OUT}/catalog-${String(i + 1).padStart(2, '0')}-${TYPES[i]}.png` });
  }

  /* ---- page 2: one event on each platform ---- */
  await page.goto('file:///' + path.join(__dirname, 'notification-platforms.html').replace(/\\/g, '/'));
  await fonts();
  await page.waitForTimeout(1400);   // auto wicket on load bloomed already
  await page.screenshot({ path: `${OUT}/platforms-00-full.png`, fullPage: true });
  for (const p of PLATS) {
    await page.locator(`#plat button[data-p="${p}"]`).click();
    await page.waitForTimeout(300);
    for (const e of EVENTS) {
      await page.locator(`#ev button[data-e="${e}"]`).click();
      const shot = p === 'ios' ? 900 : p === 'web' ? 700 : 800;
      await page.waitForTimeout(shot);
      await page.locator('.stage').screenshot({ path: `${OUT}/plat-${p}-${e}.png` });
    }
  }

  console.log('Saved to', OUT);
  await browser.close();
})();
