/* GullyCast promo film renderer — stamps the 44s HTML film into 24fps frames.
   Output: %TEMP%\opencode\promo-frames\f_0000.jpg … f_1055.jpg

   Usage:
     node render-promo.cjs                 (render all 1056 frames)
     node render-promo.cjs 600 640         (dry-run / resume a range, end exclusive)
   Encode afterwards with the publishable ffmpeg:
     ffmpeg -y -framerate 24 -i <frames>\f_%04d.jpg -c:v libx264 -crf 18
            -preset medium -pix_fmt yuv420p -movflags +faststart -an <out>.mp4
*/
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const fps = 24, dur = 44_000, width = 1920, height = 1080;
const total = (dur / 1000) * fps; // 1056 frames, f in [0, total)
const from = Math.max(0, Number(process.argv[2] || 0));
const to = Math.min(total, Number(process.argv[3] || total));

const filmPath = path.resolve('packages/web/public/promo/index.html');
const url = 'file:///' + filmPath.replace(/\\/g, '/') + '?f=';
const outDir = path.join('C:/Users/Acer/AppData/Local/Temp/opencode', 'promo-frames');

(async () => {
  fs.mkdirSync(outDir, { recursive: true });

  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();

  const t0 = Date.now();
  for (let f = from; f < to; f++) {
    const file = path.join(outDir, `f_${String(f).padStart(4, '0')}.jpg`);
    if (fs.existsSync(file) && fs.statSync(file).size > 4000) continue; // resume support
    await page.goto(url + f, { waitUntil: 'load' });
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(
        Array.from(document.images).map((im) =>
          im.complete && im.naturalWidth > 0
            ? Promise.resolve()
            : new Promise((r) => {
                im.addEventListener('load', () => r(), { once: true });
                im.addEventListener('error', () => r(), { once: true });
              })
        )
      );
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    });
    await page.screenshot({ path: file, type: 'jpeg', quality: 95 });
    if ((f - from) % 64 === 0) {
      const done = f - from + 1, rate = done / ((Date.now() - t0) / 1000);
      const eta = (to - f - 1) / (rate || 1);
      console.log(`[f=${f}] ${done}/${to - from} frames · ${rate.toFixed(1)}/s · eta ${Math.round(eta)}s`);
    }
  }

  await browser.close();
  console.log(`DONE ${from}..${to - 1} → ${outDir}`);
})().catch((e) => { console.error(e); process.exit(1); });
