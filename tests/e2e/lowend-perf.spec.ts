import { expect, test } from '@playwright/test';

const MATCH_ID = '11111111-1111-4111-8111-111111111111';

test('Low-end Android CPU (6x) + Slow 3G (360x640) performance & layout check', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 640 }, reducedMotion: 'reduce' });
  await context.addInitScript(() => {
    localStorage.setItem('gc_trial_start', String(Date.now()));
    try {
      Object.defineProperty(navigator, 'deviceMemory', { get: () => 2, configurable: true });
      Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 2, configurable: true });
    } catch {}
  });
  await context.route(`**/api/streams/${MATCH_ID}*`, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await context.route(`**/api/matches/${MATCH_ID}*`, (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: MATCH_ID, title: 'LowEnd XI vs Budget XI', venue: 'Local', status: 'live', streaming_enabled: false }) }),
  );

  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    downloadThroughput: (400 * 1024) / 8,
    uploadThroughput: (200 * 1024) / 8,
    latency: 400,
  });

  const issues: string[] = [];
  const pageErrors: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));

  try {
    for (const route of ['/', '/home', '/matches', `/match/${MATCH_ID}/watch`]) {
      await page.goto(route, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.waitForSelector('main, body', { timeout: 25000 });
      const stats = await page.evaluate(() => ({
        frost: document.documentElement.dataset.frost || '',
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        sw: document.documentElement.scrollWidth,
        cw: document.documentElement.clientWidth,
        len: (document.body.innerText || '').trim().length,
      }));
      if (stats.overflow) issues.push(`${route}: overflow ${stats.sw}>${stats.cw}`);
      if (stats.len < 20) issues.push(`${route}: blank body`);
      if (stats.frost !== 'off') issues.push(`${route}: data-frost="${stats.frost}" (expected "off")`);
    }
    expect(pageErrors, `Page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    expect(issues, `Low-end issues: ${issues.join(' | ')}`).toEqual([]);
  } finally {
    await context.close();
  }
});
