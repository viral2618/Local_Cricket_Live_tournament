const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const assetsDir = path.join(__dirname, 'assets');
if (!fs.existsSync(assetsDir)) fs.mkdirSync(assetsDir);

// SVG logo — lightning bolt + CricLive
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#1f1b18"/>
      <stop offset="100%" stop-color="#1e1b4b"/>
    </linearGradient>
    <linearGradient id="bolt" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#e8bc6a"/>
      <stop offset="100%" stop-color="#c2703c"/>
    </linearGradient>
  </defs>
  <rect width="1024" height="1024" rx="180" fill="url(#bg)"/>
  <circle cx="512" cy="430" r="270" fill="none" stroke="#4f8a5b" stroke-width="16" opacity="0.25"/>
  <circle cx="512" cy="430" r="200" fill="none" stroke="#4f8a5b" stroke-width="6" opacity="0.15"/>
  <polygon points="570,160 430,470 535,470 460,720 630,390 515,390" fill="url(#bolt)"/>
  <text x="200" y="870" font-family="Arial Black, Arial" font-weight="900" font-size="130" fill="white" letter-spacing="-3">Cric</text>
  <text x="530" y="870" font-family="Arial Black, Arial" font-weight="900" font-size="130" fill="#4f8a5b" letter-spacing="-3">Live</text>
</svg>`;

const svgBuf = Buffer.from(svg);

async function generate() {
  // icon.png 1024x1024
  await sharp(svgBuf).resize(1024, 1024).png().toFile(path.join(assetsDir, 'icon.png'));
  console.log('icon.png done');

  // adaptive-icon.png 1024x1024
  await sharp(svgBuf).resize(1024, 1024).png().toFile(path.join(assetsDir, 'adaptive-icon.png'));
  console.log('adaptive-icon.png done');

  // splash.png 1284x2778 (iPhone 14 Pro Max size)
  const splashSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1284" height="2778" viewBox="0 0 1284 2778">
    <rect width="1284" height="2778" fill="#1f1b18"/>
    <circle cx="642" cy="1300" r="320" fill="none" stroke="#4f8a5b" stroke-width="16" opacity="0.2"/>
    <polygon points="700,1020 540,1340 660,1340 580,1600 760,1280 630,1280" fill="#e8bc6a"/>
    <text x="350" y="1720" font-family="Arial Black, Arial" font-weight="900" font-size="160" fill="white" letter-spacing="-3">Cric</text>
    <text x="700" y="1720" font-family="Arial Black, Arial" font-weight="900" font-size="160" fill="#4f8a5b" letter-spacing="-3">Live</text>
  </svg>`;
  await sharp(Buffer.from(splashSvg)).resize(1284, 2778).png().toFile(path.join(assetsDir, 'splash.png'));
  console.log('splash.png done');

  // favicon 48x48
  await sharp(svgBuf).resize(48, 48).png().toFile(path.join(assetsDir, 'favicon.png'));
  console.log('favicon.png done');
}

generate().catch(console.error);
