const { chromium } = require('playwright');
const dir = 'C:/Users/Acer/AppData/Local/Temp/opencode';
(async () => {
  const b = await chromium.launch();
  const page = await b.newPage({ viewport: { width: 1024, height: 900 } });
  page.on('dialog', d => d.dismiss().catch(() => {}));
  await page.goto('http://localhost:3001/home', { waitUntil: 'networkidle' }).catch(() => {});
  await page.waitForTimeout(2000).catch(() => {});
  const gotIt = page.getByRole('button', { name: /got it/i });
  if (await gotIt.count().catch(() => 0)) {
    await gotIt.first().click({ timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(700).catch(() => {});
  }
  const shots = [[360, 'm-360'], [1024, 'd-1024'], [1440, 'f-1440']];
  for (const [w, n] of shots) {
    await page.setViewportSize({ width: w, height: 900 }).catch(() => {});
    await page.waitForTimeout(600).catch(() => {});
    // scroll through so Reveal sections fire, then back to top
    await page.evaluate(async () => {
      const h = document.body.scrollHeight;
      for (let y = 0; y <= h; y += 500) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 90)); }
      window.scrollTo(0, 0);
    }).catch(() => {});
    await page.waitForTimeout(900).catch(() => {});
    await page.screenshot({ path: `${dir}/home-new-${n}.png`, fullPage: true }).catch(() => {});
  }
  await b.close();
})();
