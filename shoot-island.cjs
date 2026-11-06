const { chromium } = require('playwright');
const dir = 'C:/Users/Acer/AppData/Local/Temp/opencode';
(async () => {
  const b = await chromium.launch({ args: ['--force-color-profile=srgb'] });
  const page = await b.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('dialog', d => d.dismiss().catch(() => {}));
  await page.goto('http://localhost:3001/home', { waitUntil: 'domcontentloaded' }).catch(() => {});
  await page.waitForTimeout(4500).catch(() => {});
  const gotIt = page.getByRole('button', { name: /got it|allow|install/i });
  if (await gotIt.count().catch(() => 0)) {
    await gotIt.first().click({ timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(500).catch(() => {});
  }

  // 1. desktop notch, top of page (expanded state)
  await page.evaluate(() => window.scrollTo(0, 0)).catch(() => {});
  await page.waitForTimeout(800).catch(() => {});
  await page.screenshot({ path: `${dir}/island-d-top.png` }).catch(() => {});

  // 2. desktop notch scrolled -> compact capsule
  await page.evaluate(() => window.scrollTo(0, 900)).catch(() => {});
  await page.waitForTimeout(900).catch(() => {});
  await page.screenshot({ path: `${dir}/island-d-compact.png` }).catch(() => {});

  // 3. desktop island notification: inject the real island markup
  await page.evaluate(() => {
    document.querySelector('.gc-island-wrap')?.remove();
    const wrap = document.createElement('div');
    wrap.className = 'gc-island-wrap';
    wrap.innerHTML = `
      <a class="gc-island" data-phase="in" data-bloom="1" style="transform:none">
        <span style="display:grid;place-items:center;width:34px;height:34px;border-radius:12px;flex:0 0 auto;background:var(--gc-green-tint);color:var(--gc-green-ink)">
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4.8 19 12 7 19.2V4.8Z"/></svg>
        </span>
        <span class="min-w-0">
          <span class="block gc-island__title">Wide Warriors vs Rising Stars</span>
          <span class="gc-island__body" data-bloom="1">
            <span>Match started at Malki Ground, over 1 — watch live now.</span>
          </span>
        </span>
        <span class="gc-island__tag" aria-hidden="true">Gullycast</span>
      </a>`;
    document.body.appendChild(wrap);
  }).catch(() => {});
  await page.waitForTimeout(900).catch(() => {});
  await page.screenshot({ path: `${dir}/island-d-note.png` }).catch(() => {});

  // 4. mobile: dock + island from the top edge
  await page.setViewportSize({ width: 390, height: 844 }).catch(() => {});
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    const wrap = document.querySelector('.gc-island-wrap');
    if (wrap) { wrap.style.top = ''; wrap.style.left = ''; wrap.style.transform = ''; wrap.style.position = ''; wrap.style.removeProperty('top'); }
  }).catch(() => {});
  await page.waitForTimeout(900).catch(() => {});
  await page.screenshot({ path: `${dir}/island-m.png` }).catch(() => {});

  // 5. mobile matches page (dock active state on another tab)
  await page.goto('http://localhost:3001/matches', { waitUntil: 'domcontentloaded' }).catch(() => {});
  await page.waitForTimeout(3500).catch(() => {});
  const mk = page.getByRole('button', { name: /got it|allow|install/i });
  if (await mk.count().catch(() => 0)) { await mk.first().click({ timeout: 2500 }).catch(() => {}); }
  await page.waitForTimeout(800).catch(() => {});
  await page.screenshot({ path: `${dir}/island-m-matches.png` }).catch(() => {});

  await b.close();
})();
