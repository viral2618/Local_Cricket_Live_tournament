'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { savePngImage } from '@/lib/saveImage';

export type BannerFormat = '16x9' | 'strip';

export type BannerCategory = 'all' | 'strips' | 'tickets' | 'offers' | 'cups' | 'sports';

export type BannerTemplate =
  // Image 1: 5 angled broadcast strips
  | 'zeus-blue'
  | 'freedom-orange'
  | 'pay-green'
  | 'crimson-energy'
  | 'orochi-halftone'
  // Image 2: 4 brutalist ticket / cyber strips
  | 'module-orange'
  | 'telemetry-dark'
  | 'polymer-grid'
  | 'boarding-gate'
  // Image 3: 3 promo price offer cards
  | 'promo-red'
  | 'promo-sage'
  | 'promo-holo'
  // Image 4: 5 esports tournament cup banners
  | 'cup-sand'
  | 'cup-lime'
  | 'cup-cream'
  | 'cup-purple'
  | 'cup-volt'
  // Latest 3 sports broadcast cards
  | 'podium'
  | 'potm'
  | 'statcard';

interface Palette {
  id: string;
  name: string;
  primary: string;
  secondary: string;
  accent: string;
}

const PALETTES: Palette[] = [
  { id: 'default', name: 'Original', primary: '', secondary: '', accent: '' },
  { id: 'volt-blue', name: 'Electric Blue', primary: '#1e88e5', secondary: '#142b5e', accent: '#facc15' },
  { id: 'signal-orange', name: 'Signal Orange', primary: '#ff5a1f', secondary: '#121316', accent: '#f4f4f5' },
  { id: 'turf-green', name: 'Turf Green', primary: '#16a34a', secondary: '#0d1f14', accent: '#facc15' },
  { id: 'crimson-gold', name: 'Crimson Gold', primary: '#dc2626', secondary: '#1f1b3a', accent: '#fbbf24' },
  { id: 'acid-lime', name: 'Acid Lime', primary: '#a3e635', secondary: '#18181b', accent: '#ffffff' },
  { id: 'royal-violet', name: 'Royal Violet', primary: '#6d28d9', secondary: '#1e1b4b', accent: '#22d3ee' },
];

interface TemplateMeta {
  id: BannerTemplate;
  category: Exclude<BannerCategory, 'all'>;
  label: string;
  swatch: [string, string, string];
}

const CATEGORIES: { id: BannerCategory; label: string }[] = [
  { id: 'all', label: 'All (20)' },
  { id: 'strips', label: 'Strips (5)' },
  { id: 'tickets', label: 'Tickets (4)' },
  { id: 'offers', label: 'Offers (3)' },
  { id: 'cups', label: 'Cups (5)' },
  { id: 'sports', label: 'Sports (3)' },
];

const TEMPLATES: TemplateMeta[] = [
  // Image 1 — 5 angled broadcast strips
  { id: 'zeus-blue', category: 'strips', label: 'Zeus Blue', swatch: ['#1e88e5', '#1b356e', '#2d3138'] },
  { id: 'freedom-orange', category: 'strips', label: 'Freedom', swatch: ['#e8eaec', '#ff6b2b', '#17191c'] },
  { id: 'pay-green', category: 'strips', label: 'Pay Green', swatch: ['#1fa855', '#f1f3f4', '#1b1d21'] },
  { id: 'crimson-energy', category: 'strips', label: 'Crimson', swatch: ['#d91624', '#facc15', '#2a224d'] },
  { id: 'orochi-halftone', category: 'strips', label: 'Orochi Dots', swatch: ['#d8dadf', '#dc2626', '#2ec486'] },
  // Image 2 — 4 brutalist tech tickets
  { id: 'module-orange', category: 'tickets', label: 'Module 012', swatch: ['#ff5e14', '#111214', '#ff5e14'] },
  { id: 'telemetry-dark', category: 'tickets', label: 'Telemetry', swatch: ['#141517', '#ff5e14', '#ffffff'] },
  { id: 'polymer-grid', category: 'tickets', label: 'Grid 50', swatch: ['#f3f3ef', '#111214', '#ff5e14'] },
  { id: 'boarding-gate', category: 'tickets', label: 'Gate Pass', swatch: ['#f4f4f2', '#ff5e14', '#141517'] },
  // Image 3 — 3 promo offer cards
  { id: 'promo-red', category: 'offers', label: 'Red Special', swatch: ['#d6001c', '#f5f6f8', '#1e2478'] },
  { id: 'promo-sage', category: 'offers', label: 'Sage Orange', swatch: ['#3c5a4d', '#f4f4f0', '#f97316'] },
  { id: 'promo-holo', category: 'offers', label: 'Holo Mixed', swatch: ['#c4b5fd', '#7dd3fc', '#6ee7b7'] },
  // Image 4 — 5 esports tournament cup banners
  { id: 'cup-sand', category: 'cups', label: 'Sand Lock', swatch: ['#e6dacb', '#1c1917', '#3b82f6'] },
  { id: 'cup-lime', category: 'cups', label: 'Lime World', swatch: ['#b6ea2c', '#18181b', '#22c55e'] },
  { id: 'cup-cream', category: 'cups', label: 'Cream Cup', swatch: ['#f5e6d8', '#ea580c', '#0f766e'] },
  { id: 'cup-purple', category: 'cups', label: 'Series GG', swatch: ['#1d1135', '#7c3aed', '#f8fafc'] },
  { id: 'cup-volt', category: 'cups', label: 'Double Volt', swatch: ['#e5e7eb', '#d9f900', '#18181b'] },
  // Latest 3 sports broadcast cards
  { id: 'podium', category: 'sports', label: 'Top Podium', swatch: ['#00d2b2', '#06090e', '#e8002d'] },
  { id: 'potm', category: 'sports', label: 'Spotlight', swatch: ['#101828', '#e8002d', '#ffffff'] },
  { id: 'statcard', category: 'sports', label: 'Stat Card', swatch: ['#ffffff', '#0b0f19', '#facc15'] },
];

const DISPLAY_FONT = '"Anton", "Barlow Condensed", "Impact", "Arial Black", sans-serif';
const BODY_FONT = '"Plus Jakarta Sans", "DM Sans", system-ui, -apple-system, sans-serif';

function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  startSize: number,
  minSize: number,
  font: string,
  weight = '900',
  italic = false,
): number {
  let size = startSize;
  const content = text.trim() || ' ';
  while (size > minSize) {
    ctx.font = `${italic ? 'italic ' : ''}${weight} ${size}px ${font}`;
    if (ctx.measureText(content).width <= maxWidth) break;
    size -= 2;
  }
  return size;
}

function drawBarcode(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  ctx.fillStyle = color;
  let cx = x;
  let seed = 17;
  while (cx < x + w - 2) {
    seed = (seed * 31 + 7) % 100;
    const bw = (seed % 4) + 1.5;
    const gap = ((seed >> 2) % 3) + 1.5;
    if (cx + bw <= x + w) ctx.fillRect(cx, y, bw, h);
    cx += bw + gap;
  }
}

function drawGrid(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, step: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let gx = x; gx <= x + w; gx += step) {
    ctx.moveTo(gx, y);
    ctx.lineTo(gx, y + h);
  }
  for (let gy = y; gy <= y + h; gy += step) {
    ctx.moveTo(x, gy);
    ctx.lineTo(x + w, gy);
  }
  ctx.stroke();
  ctx.restore();
}

function drawHalftone(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  step: number,
  color: string,
  mode: 'down' | 'right' | 'uniform' = 'down',
  maxR = 6,
) {
  ctx.save();
  ctx.fillStyle = color;
  for (let py = y + step * 0.5; py < y + h; py += step) {
    for (let px = x + step * 0.5; px < x + w; px += step) {
      let t = 0.7;
      if (mode === 'down') t = Math.max(0.15, Math.min(1, (py - y) / h));
      if (mode === 'right') t = Math.max(0.15, Math.min(1, (px - x) / w));
      ctx.beginPath();
      ctx.arc(px, py, t * maxR, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawCrosshair(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, r * 0.14);
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.65, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - r, cy);
  ctx.lineTo(cx + r, cy);
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx, cy + r);
  ctx.stroke();
  ctx.restore();
}

function drawLogoBox(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  fallbackText: string,
  x: number,
  y: number,
  size: number,
  bgColor: string,
  inkColor: string,
  radius = 16,
) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, size, size, radius);
  ctx.fillStyle = bgColor;
  ctx.fill();
  ctx.clip();

  if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
    const pad = size * 0.1;
    const scale = Math.min((size - pad * 2) / img.naturalWidth, (size - pad * 2) / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    ctx.drawImage(img, x + (size - dw) / 2, y + (size - dh) / 2, dw, dh);
  } else {
    const initials = (fallbackText.trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2) || 'GC').toUpperCase();
    ctx.fillStyle = inkColor;
    ctx.font = `900 ${Math.round(size * 0.4)}px ${DISPLAY_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials, x + size / 2, y + size / 2 + 2);
  }
  ctx.restore();
}

function drawSlantedPoly(ctx: CanvasRenderingContext2D, x0: number, x1: number, slant: number, H: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x0, 0);
  ctx.lineTo(x1, 0);
  ctx.lineTo(x1 + slant, H);
  ctx.lineTo(x0 + slant, H);
  ctx.closePath();
  ctx.fill();
}

function drawWaveform(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, stroke: string, fill: string) {
  const pts = [0.88, 0.72, 0.56, 0.64, 0.28, 0.12, 0.48, 0.34, 0.58, 0.22, 0.68, 0.86];
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  pts.forEach((p, i) => {
    ctx.lineTo(x + (i / (pts.length - 1)) * w, y + p * h);
  });
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();

  ctx.beginPath();
  pts.forEach((p, i) => {
    const px = x + (i / (pts.length - 1)) * w;
    const py = y + p * h;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
}

function pick(override: string, fallback: string) {
  return override || fallback;
}

function drawPromoMenuCard(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  isStrip: boolean,
  sName: string,
  hLine: string,
  oText: string,
  cText: string,
  logoImg: HTMLImageElement | null,
  cfg: { frame: string; priceBox: string; priceInk: string; ribbon: string; ribbonInk: string; holo?: boolean },
) {
  ctx.fillStyle = '#090a0d';
  ctx.fillRect(0, 0, W, H);

  const pad = isStrip ? 20 : 40;
  const tileSize = isStrip ? H - pad * 2 : 392;
  const lx = pad;
  const ly = isStrip ? pad : 66;

  // Left rotating-border white square frame + bold color center
  ctx.fillStyle = '#f2f3f5';
  ctx.beginPath();
  ctx.roundRect(lx, ly, tileSize, tileSize, 26);
  ctx.fill();

  const innerPad = isStrip ? 24 : 38;
  ctx.fillStyle = cfg.frame;
  ctx.beginPath();
  ctx.roundRect(lx + innerPad, ly + innerPad, tileSize - innerPad * 2, tileSize - innerPad * 2, 18);
  ctx.fill();

  const ls = tileSize - innerPad * 2 - (isStrip ? 24 : 52);
  drawLogoBox(
    ctx,
    logoImg,
    sName,
    lx + (tileSize - ls) / 2,
    ly + (tileSize - ls) / 2,
    ls,
    '#ffffff',
    cfg.frame,
    18,
  );

  if (!isStrip) {
    ctx.fillStyle = '#111827';
    ctx.font = `800 13px ${BODY_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('MATCHDAY SPECIAL  •  OFFICIAL PARTNER', lx + tileSize / 2, ly + 26);
    ctx.fillText('LIMITED OVER OFFER  •  GULLYCAST LIVE', lx + tileSize / 2, ly + tileSize - 14);
  }

  // Right white / holographic rounded offer box
  const rx = lx + tileSize + (isStrip ? 20 : 34);
  const rw = W - rx - pad;
  const rh = tileSize;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(rx, ly, rw, rh, 26);
  ctx.clip();

  if (cfg.holo) {
    const hg = ctx.createLinearGradient(rx, ly, rx + rw, ly + rh);
    hg.addColorStop(0, '#c4b5fd');
    hg.addColorStop(0.32, '#f5f3ff');
    hg.addColorStop(0.65, '#bae6fd');
    hg.addColorStop(1, '#a7f3d0');
    ctx.fillStyle = hg;
  } else {
    ctx.fillStyle = '#f5f6f8';
  }
  ctx.fillRect(rx, ly, rw, rh);

  // Header brand title + crosshair icon
  const sSize = fitText(ctx, sName, rw - (isStrip ? 108 : 132), isStrip ? 56 : 86, 28, DISPLAY_FONT, '900');
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#0f172a';
  ctx.font = `900 ${sSize}px ${DISPLAY_FONT}`;
  ctx.fillText(sName, rx + 30, ly + (isStrip ? 64 : 96));

  drawCrosshair(ctx, rx + rw - (isStrip ? 48 : 60), ly + (isStrip ? 48 : 68), isStrip ? 22 : 30, cfg.holo ? '#1e293b' : cfg.priceBox);

  // Two signature rounded pill tags
  if (!isStrip) {
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ['GULLYCAST', 'SPECIAL'].forEach((tag, i) => {
      const tx = rx + 30 + i * 162;
      ctx.beginPath();
      ctx.roundRect(tx, ly + 122, 148, 36, 18);
      ctx.stroke();
      ctx.fillStyle = '#0f172a';
      ctx.font = `800 16px ${BODY_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tag, tx + 74, ly + 141);
    });
  }

  // Left inner price-detail color block
  const bx = rx + 30;
  const by = isStrip ? ly + 96 : ly + 186;
  const bw = Math.round(rw * 0.44);
  const bh = isStrip ? 94 : 122;
  ctx.fillStyle = cfg.priceBox;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 12);
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = cfg.priceInk;
  ctx.font = `800 ${isStrip ? 18 : 23}px ${BODY_FONT}`;
  ctx.fillText(hLine.slice(0, 24), bx + 18, by + (isStrip ? 38 : 48), bw - 34);
  ctx.globalAlpha = 0.86;
  ctx.font = `700 ${isStrip ? 15 : 20}px ${BODY_FONT}`;
  ctx.fillText(cText.slice(0, 28), bx + 18, by + (isStrip ? 70 : 86), bw - 34);
  ctx.globalAlpha = 1;

  // Giant bold numeral price / offer on right
  const oSize = fitText(ctx, oText, rw - bw - 82, isStrip ? 84 : 152, 34, DISPLAY_FONT, '900');
  ctx.fillStyle = cfg.holo ? '#0f172a' : cfg.frame;
  ctx.font = `900 ${oSize}px ${DISPLAY_FONT}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText(oText, rx + rw - 30, by + bh / 2 + 4);

  // Bottom solid ribbon bar inside card
  const ribH = isStrip ? 42 : 58;
  ctx.fillStyle = cfg.ribbon;
  ctx.fillRect(rx, ly + rh - ribH, rw, ribH);
  ctx.fillStyle = cfg.ribbonInk;
  ctx.font = `800 ${isStrip ? 17 : 22}px ${BODY_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('MATCHDAY EXCLUSIVE  ·  SHOW THIS SCREEN AT STORE', rx + rw / 2, ly + rh - ribH / 2 + 1);
  ctx.restore();

  if (!isStrip) {
    // Bottom dark info footer bar outside cards
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 28px ${BODY_FONT}`;
    ctx.fillText(cText, pad, H - 78);
    ctx.fillStyle = 'rgba(255,255,255,0.58)';
    ctx.font = `600 20px ${BODY_FONT}`;
    ctx.fillText('Live Local Cricket Broadcast Sponsor · Powered by GullyCast', pad, H - 40);

    // Decorative mini QR frame on bottom right
    const qr = 84;
    const qx = W - pad - qr;
    const qy = H - pad - qr - 6;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(qx, qy, qr, qr);
    ctx.fillStyle = '#111827';
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 6; j++) {
        if ((i + j * 3 + i * j) % 2 === 0 || (i < 2 && j < 2) || (i > 3 && j < 2) || (i < 2 && j > 3)) {
          ctx.fillRect(qx + 8 + i * 11.5, qy + 8 + j * 11.5, 9, 9);
        }
      }
    }
  }
}

function renderBanner(
  canvas: HTMLCanvasElement,
  template: BannerTemplate,
  format: BannerFormat,
  palette: Palette,
  sponsor: string,
  headline: string,
  offer: string,
  contact: string,
  logoImg: HTMLImageElement | null,
) {
  const W = 1200;
  const H = format === 'strip' ? 320 : 675;
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const sName = (sponsor.trim() || 'YOUR BRAND').toUpperCase();
  const hLine = (headline.trim() || 'LOCAL MATCH SPONSOR').toUpperCase();
  const oText = (offer.trim() || '20% OFF').toUpperCase();
  const cText = contact.trim() || 'Visit Store · Call Now';
  const isStrip = format === 'strip';

  ctx.clearRect(0, 0, W, H);
  ctx.textBaseline = 'alphabetic';

  // ═══════════════════════════════════════════════════════════
  // IMAGE 1 — 5 EXACT-REPLICA ANGLED BROADCAST STRIPS
  // ═══════════════════════════════════════════════════════════
  if (template === 'zeus-blue') {
    const p1 = pick(palette.primary, '#1c8fe8');
    const p2 = pick(palette.secondary, '#1d366f');
    const acc = pick(palette.accent, '#d4af37');
    const slant = isStrip ? 86 : 168;

    ctx.fillStyle = '#32363d';
    ctx.fillRect(0, 0, W, H);
    drawSlantedPoly(ctx, -slant, W * 0.12, slant, H, '#d8dde3');
    drawSlantedPoly(ctx, W * 0.12, W * 0.48, slant, H, p1);
    drawSlantedPoly(ctx, W * 0.48, W * 0.78, slant, H, p2);
    drawSlantedPoly(ctx, W * 0.77, W * 0.79, slant, H, acc);

    // Subtle lightning bolts behind offer
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = isStrip ? 4 : 6;
    for (let i = 0; i < 3; i++) {
      const lx = W * 0.25 + i * (isStrip ? 32 : 44);
      const ly = H * 0.36;
      ctx.beginPath();
      ctx.moveTo(lx + 10, ly - 32);
      ctx.lineTo(lx - 8, ly + 4);
      ctx.lineTo(lx + 8, ly + 4);
      ctx.lineTo(lx - 10, ly + 38);
      ctx.stroke();
    }

    // Left vertical tag
    ctx.save();
    ctx.translate(isStrip ? 48 : 84, H * 0.52);
    ctx.rotate(0.76);
    ctx.fillStyle = '#374151';
    ctx.font = `900 ${isStrip ? 20 : 32}px ${BODY_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('SPONSOR', 0, 0);
    ctx.restore();

    const ls = isStrip ? 90 : 124;
    drawLogoBox(ctx, logoImg, sName, W * 0.15, isStrip ? (H - ls) / 2 : 68, ls, '#ffffff', p2, 16);

    const nSize = fitText(ctx, sName, 360, isStrip ? 62 : 96, 30, DISPLAY_FONT, '900');
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.font = `italic 900 ${nSize}px ${DISPLAY_FONT}`;
    ctx.fillText(sName, W * 0.51, isStrip ? H * 0.54 : H * 0.45);

    ctx.fillStyle = 'rgba(255,255,255,0.86)';
    ctx.font = `700 ${isStrip ? 18 : 26}px ${BODY_FONT}`;
    ctx.fillText(hLine, W * 0.51, isStrip ? H * 0.72 : H * 0.56, 330);

    // Ghost oversized offer numeral on right dark panel
    ctx.fillStyle = 'rgba(255,255,255,0.62)';
    const oSize = fitText(ctx, oText, 240, isStrip ? 84 : 148, 34, DISPLAY_FONT, '900', true);
    ctx.font = `italic 900 ${oSize}px ${DISPLAY_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(oText, W * 0.89, H * 0.62);

    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.textAlign = 'left';
    ctx.font = `600 ${isStrip ? 15 : 22}px ${BODY_FONT}`;
    ctx.fillText(cText, W * 0.51, H - (isStrip ? 22 : 48));
    return;
  }

  if (template === 'freedom-orange') {
    const p1 = pick(palette.primary, '#f47b20');
    const slant = isStrip ? 82 : 160;
    ctx.fillStyle = '#181a1e';
    ctx.fillRect(0, 0, W, H);
    drawSlantedPoly(ctx, -slant, W * 0.48, slant, H, '#e7e9ec');
    drawSlantedPoly(ctx, W * 0.48, W * 0.525, slant, H, p1);

    // Bold black headline left
    const nSize = fitText(ctx, sName, 440, isStrip ? 74 : 124, 34, DISPLAY_FONT, '900', true);
    ctx.fillStyle = '#111214';
    ctx.textAlign = 'left';
    ctx.font = `italic 900 ${nSize}px ${DISPLAY_FONT}`;
    ctx.fillText(sName, 54, isStrip ? 118 : 230);

    ctx.fillStyle = '#374151';
    ctx.font = `800 ${isStrip ? 20 : 30}px ${BODY_FONT}`;
    ctx.fillText(hLine, 54, isStrip ? 160 : 292, 420);

    // Three signature tag pills (black / orange / yellow)
    const pills = [
      { bg: '#111214', fg: '#ffffff', text: 'LIVE' },
      { bg: p1, fg: '#111214', text: 'SPONSOR' },
      { bg: '#facc15', fg: '#111214', text: oText.slice(0, 10) },
    ];
    let px = 54;
    const py = isStrip ? 204 : 352;
    pills.forEach((pl) => {
      ctx.font = `900 ${isStrip ? 16 : 22}px ${BODY_FONT}`;
      const pw = ctx.measureText(pl.text).width + 32;
      ctx.fillStyle = pl.bg;
      ctx.beginPath();
      ctx.roundRect(px, py, pw, isStrip ? 38 : 48, 8);
      ctx.fill();
      ctx.fillStyle = pl.fg;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pl.text, px + pw / 2, py + (isStrip ? 19 : 25));
      px += pw + 12;
    });

    // Right dark panel logo + arrow emblem
    const ls = isStrip ? 96 : 144;
    drawLogoBox(ctx, logoImg, sName, W - ls - 62, isStrip ? (H - ls) / 2 : 76, ls, 'rgba(255,255,255,0.08)', '#ffffff', 22);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const oSize = fitText(ctx, oText, 360, isStrip ? 72 : 124, 34, DISPLAY_FONT, '900', true);
    ctx.fillStyle = '#ffffff';
    ctx.font = `italic 900 ${oSize}px ${DISPLAY_FONT}`;
    ctx.fillText(oText, W * 0.56, isStrip ? 166 : 368);

    // Upward orange arrow accent
    ctx.strokeStyle = p1;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(W * 0.87, H * 0.72);
    ctx.lineTo(W * 0.87, H * 0.44);
    ctx.moveTo(W * 0.84, H * 0.51);
    ctx.lineTo(W * 0.87, H * 0.44);
    ctx.lineTo(W * 0.9, H * 0.51);
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.font = `700 ${isStrip ? 17 : 26}px ${BODY_FONT}`;
    ctx.fillText(cText, 54, H - (isStrip ? 26 : 56));
    return;
  }

  if (template === 'pay-green') {
    const p1 = pick(palette.primary, '#1eb459');
    const slant = isStrip ? 78 : 152;
    ctx.fillStyle = '#1b1d21';
    ctx.fillRect(0, 0, W, H);
    drawSlantedPoly(ctx, -slant, W * 0.54, slant, H, p1);
    drawSlantedPoly(ctx, W * 0.54, W * 0.83, slant, H, '#e5e7eb');

    // Orange ring trim around green edge
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = isStrip ? 5 : 8;
    ctx.beginPath();
    ctx.arc(W * 0.88, H * 0.5, isStrip ? 78 : 126, 0, Math.PI * 2);
    ctx.stroke();

    // Right green hex emblem + triple chevrons
    ctx.strokeStyle = p1;
    ctx.lineWidth = isStrip ? 6 : 10;
    ctx.beginPath();
    ctx.arc(W * 0.88, H * 0.5, isStrip ? 48 : 78, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#f59e0b';
    for (let i = 0; i < 3; i++) {
      const cx = W * 0.935 + i * 20;
      ctx.beginPath();
      ctx.moveTo(cx - 8, H * 0.5 - 24);
      ctx.lineTo(cx + 8, H * 0.5);
      ctx.lineTo(cx - 8, H * 0.5 + 24);
      ctx.stroke();
    }

    const ls = isStrip ? 88 : 120;
    drawLogoBox(ctx, logoImg, sName, 54, isStrip ? (H - ls) / 2 : 68, ls, '#ffffff', p1, 60);

    const nSize = fitText(ctx, sName, 440, isStrip ? 64 : 112, 30, DISPLAY_FONT, '900', true);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.font = `italic 900 ${nSize}px ${DISPLAY_FONT}`;
    ctx.fillText(sName, isStrip ? 168 : 54, isStrip ? 132 : 308);

    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = `800 ${isStrip ? 18 : 28}px ${BODY_FONT}`;
    ctx.fillText(hLine, isStrip ? 168 : 54, isStrip ? 174 : 368, 420);

    // Middle white block offer
    ctx.fillStyle = '#facc15';
    ctx.fillRect(W * 0.57, isStrip ? 56 : 162, 18, isStrip ? 38 : 52);
    ctx.fillStyle = '#111827';
    ctx.font = `800 ${isStrip ? 18 : 24}px ${BODY_FONT}`;
    ctx.fillText('MATCH OFFER', W * 0.57 + 28, isStrip ? 83 : 198);

    const oSize = fitText(ctx, oText, 240, isStrip ? 74 : 118, 32, DISPLAY_FONT, '900');
    ctx.font = `900 ${oSize}px ${DISPLAY_FONT}`;
    ctx.fillText(oText, W * 0.56, isStrip ? 188 : 350);

    ctx.fillStyle = '#111827';
    ctx.font = `700 ${isStrip ? 16 : 24}px ${BODY_FONT}`;
    ctx.fillText(cText, 54, H - (isStrip ? 22 : 58));
    return;
  }

  if (template === 'crimson-energy') {
    const p1 = pick(palette.primary, '#db1624');
    const p2 = pick(palette.secondary, '#2e2554');
    const acc = pick(palette.accent, '#facc15');
    const slant = isStrip ? 86 : 170;

    const grad = ctx.createLinearGradient(0, 0, W, 0);
    grad.addColorStop(0, p1);
    grad.addColorStop(0.55, '#b81022');
    grad.addColorStop(1, p2);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    drawSlantedPoly(ctx, -slant, 48, slant, H, acc);

    // Yellow circular seal badge
    ctx.strokeStyle = acc;
    ctx.lineWidth = isStrip ? 12 : 20;
    ctx.beginPath();
    ctx.arc(W * 0.59, H * 0.5, isStrip ? 56 : 92, 0, Math.PI * 2);
    ctx.stroke();

    const ls = isStrip ? 96 : 128;
    drawLogoBox(ctx, logoImg, sName, 118, isStrip ? (H - ls) / 2 : 76, ls, '#ffffff', p1, 16);

    const nSize = fitText(ctx, sName, 440, isStrip ? 68 : 112, 32, DISPLAY_FONT, '900', true);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.font = `italic 900 ${nSize}px ${DISPLAY_FONT}`;
    ctx.fillText(sName, isStrip ? 240 : 118, isStrip ? 132 : 332);

    ctx.fillStyle = acc;
    ctx.font = `800 ${isStrip ? 18 : 28}px ${BODY_FONT}`;
    ctx.fillText(hLine, isStrip ? 240 : 118, isStrip ? 176 : 392, 420);

    // Offer inside yellow ring
    const oSize = fitText(ctx, oText, isStrip ? 120 : 168, isStrip ? 42 : 66, 20, DISPLAY_FONT, '900');
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${oSize}px ${DISPLAY_FONT}`;
    ctx.fillText(oText, W * 0.59, H * 0.5 + 2);

    // Right energy tag
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(W - 220, H - (isStrip ? 62 : 112), 164, isStrip ? 38 : 48);
    ctx.fillStyle = '#1f2937';
    ctx.font = `900 ${isStrip ? 18 : 24}px ${BODY_FONT}`;
    ctx.fillText('ENERGY', W - 138, H - (isStrip ? 43 : 88));

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(255,255,255,0.86)';
    ctx.font = `600 ${isStrip ? 16 : 24}px ${BODY_FONT}`;
    ctx.fillText(cText, 118, H - (isStrip ? 22 : 58));
    return;
  }

  if (template === 'orochi-halftone') {
    const p1 = pick(palette.primary, '#dc2626');
    const p2 = pick(palette.secondary, '#2e2956');
    const acc = pick(palette.accent, '#2ec486');
    const slant = isStrip ? 84 : 166;

    ctx.fillStyle = '#dcdee2';
    ctx.fillRect(0, 0, W, H);
    drawSlantedPoly(ctx, W * 0.62, W * 0.72, slant, H, '#7c5cbf');
    drawSlantedPoly(ctx, W * 0.72, W + slant, slant, H, p2);
    // Red halftone top band
    drawHalftone(ctx, W * 0.14, 0, W * 0.52, isStrip ? 92 : 196, isStrip ? 18 : 24, p1, 'right', isStrip ? 5 : 8);

    // Diagonal light stripes bottom-left
    ctx.strokeStyle = 'rgba(0,0,0,0.08)';
    ctx.lineWidth = 22;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(80 + i * 86, H);
      ctx.lineTo(180 + i * 86, H * 0.58);
      ctx.stroke();
    }

    const nSize = fitText(ctx, sName, 580, isStrip ? 74 : 132, 34, DISPLAY_FONT, '900', true);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#111827';
    ctx.font = `italic 900 ${nSize}px ${DISPLAY_FONT}`;
    ctx.fillText(sName, 64, isStrip ? 186 : 362);

    ctx.fillStyle = '#374151';
    ctx.font = `800 ${isStrip ? 18 : 28}px ${BODY_FONT}`;
    ctx.fillText(hLine, 64, isStrip ? 228 : 422);

    const ls = isStrip ? 88 : 132;
    drawLogoBox(ctx, logoImg, sName, W - ls - 58, isStrip ? 32 : 76, ls, '#ffffff', p2, 22);

    const oSize = fitText(ctx, oText, 240, isStrip ? 58 : 96, 26, DISPLAY_FONT, '900', true);
    ctx.fillStyle = acc;
    ctx.font = `italic 900 ${oSize}px ${DISPLAY_FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText(oText, W - 56, isStrip ? 228 : 418);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#374151';
    ctx.font = `700 ${isStrip ? 16 : 24}px ${BODY_FONT}`;
    ctx.fillText(cText, 64, H - (isStrip ? 22 : 64));
    return;
  }

  // ═══════════════════════════════════════════════════════════
  // IMAGE 2 — 4 EXACT-REPLICA BRUTALIST TECH TICKETS
  // ═══════════════════════════════════════════════════════════
  if (template === 'module-orange') {
    const p1 = pick(palette.primary, '#ff5e14');
    ctx.fillStyle = p1;
    ctx.fillRect(0, 0, W, H);

    // Top-left giant index number
    ctx.fillStyle = '#0e0f11';
    ctx.textAlign = 'left';
    ctx.font = `900 ${isStrip ? 148 : 260}px ${DISPLAY_FONT}`;
    ctx.fillText('01', 42, isStrip ? 156 : 254);

    // Bottom-right giant counter number (offer)
    const oSize = fitText(ctx, oText, 480, isStrip ? 124 : 210, 44, DISPLAY_FONT, '900');
    ctx.textAlign = 'right';
    ctx.font = `900 ${oSize}px ${DISPLAY_FONT}`;
    ctx.fillText(oText, W - 44, H - (isStrip ? 38 : 66));

    // Middle brutalist hairline & technical spec copy
    ctx.fillStyle = 'rgba(14,15,17,0.88)';
    ctx.fillRect(42, isStrip ? 178 : 300, W - 84, 3);

    ctx.textAlign = 'left';
    const nSize = fitText(ctx, sName, 660, isStrip ? 56 : 96, 30, DISPLAY_FONT, '900');
    ctx.font = `900 ${nSize}px ${DISPLAY_FONT}`;
    ctx.fillText(sName, isStrip ? 280 : 42, isStrip ? 106 : 410);

    ctx.font = `800 ${isStrip ? 19 : 28}px ${BODY_FONT}`;
    ctx.fillText(hLine, isStrip ? 280 : 42, isStrip ? 146 : 464, 620);
    ctx.font = `700 ${isStrip ? 17 : 24}px ${BODY_FONT}`;
    ctx.fillText(`MODULE // ${cText.toUpperCase()}`, 42, H - (isStrip ? 42 : 76));

    if (logoImg) {
      drawLogoBox(ctx, logoImg, sName, W - 154, 42, 110, '#0e0f11', p1, 8);
    }
    return;
  }

  if (template === 'telemetry-dark') {
    const p1 = pick(palette.primary, '#ff5e14');
    ctx.fillStyle = '#0e0f12';
    ctx.fillRect(0, 0, W, H);
    drawGrid(ctx, 0, 0, W, H, isStrip ? 34 : 46, 'rgba(255,255,255,0.06)');

    // Crisp outer border
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 2;
    ctx.strokeRect(20, 20, W - 40, H - 40);

    // Orange waveform box
    drawWaveform(ctx, 46, isStrip ? 46 : 92, isStrip ? 240 : 380, isStrip ? 120 : 220, p1, 'rgba(255,94,20,0.38)');

    // White vertical barcode block in middle
    const bcW = isStrip ? 180 : 240;
    const bcX = isStrip ? 320 : 462;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(bcX, isStrip ? 42 : 84, bcW, H - (isStrip ? 84 : 168));
    drawBarcode(ctx, bcX + 18, isStrip ? 60 : 112, bcW - 36, H - (isStrip ? 140 : 260), '#0e0f12');
    ctx.fillStyle = '#0e0f12';
    ctx.font = `800 ${isStrip ? 12 : 16}px ${BODY_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('GULLYCAST · AD', bcX + bcW / 2, H - (isStrip ? 56 : 110));

    // Right panel typography + target reticle
    const rx = bcX + bcW + 44;
    const rw = W - rx - 48;
    ctx.textAlign = 'left';
    ctx.fillStyle = p1;
    ctx.font = `800 ${isStrip ? 16 : 22}px ${BODY_FONT}`;
    ctx.fillText('TELEMETRY SPONSOR // LIVE', rx, isStrip ? 72 : 128);

    const nSize = fitText(ctx, sName, rw, isStrip ? 58 : 88, 28, DISPLAY_FONT, '900');
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${nSize}px ${DISPLAY_FONT}`;
    ctx.fillText(sName, rx, isStrip ? 138 : 234);

    const oSize = fitText(ctx, oText, rw - 110, isStrip ? 52 : 88, 26, DISPLAY_FONT, '900');
    ctx.fillStyle = p1;
    ctx.font = `900 ${oSize}px ${DISPLAY_FONT}`;
    ctx.fillText(oText, rx, isStrip ? 202 : 346);

    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    ctx.font = `600 ${isStrip ? 17 : 24}px ${BODY_FONT}`;
    ctx.fillText(`${hLine} · ${cText}`, rx, H - (isStrip ? 48 : 108), rw);

    drawCrosshair(ctx, W - 92, isStrip ? H / 2 : 368, isStrip ? 30 : 48, p1);
    return;
  }

  if (template === 'polymer-grid') {
    const p1 = pick(palette.primary, '#ff5e14');
    ctx.fillStyle = '#f3f3ef';
    ctx.fillRect(0, 0, W, H);
    drawGrid(ctx, 0, 0, W, H, isStrip ? 26 : 34, 'rgba(17,24,39,0.12)');

    // Crisp dark top & bottom trim
    ctx.fillStyle = '#111214';
    ctx.fillRect(0, 0, W, 12);
    ctx.fillRect(0, H - 12, W, 12);

    const nSize = fitText(ctx, sName, W - 360, isStrip ? 88 : 148, 38, DISPLAY_FONT, '900');
    ctx.fillStyle = '#111214';
    ctx.textAlign = 'left';
    ctx.font = `900 ${nSize}px ${DISPLAY_FONT}`;
    ctx.fillText(sName, 48, isStrip ? 132 : 210);

    // Signature giant orange numeral on right
    const oSize = fitText(ctx, oText, 300, isStrip ? 96 : 168, 34, DISPLAY_FONT, '900');
    ctx.fillStyle = p1;
    ctx.textAlign = 'right';
    ctx.font = `900 ${oSize}px ${DISPLAY_FONT}`;
    ctx.fillText(oText, W - 48, isStrip ? 148 : 240);

    // Retro keycap accent row
    const keys = ['LIVE', 'AD', 'PROMO', 'NOW', 'VIP'];
    let kx = 48;
    const ky = isStrip ? 182 : 326;
    keys.forEach((k, i) => {
      const kw = isStrip ? 74 : 112;
      const kh = isStrip ? 56 : 84;
      ctx.fillStyle = i === 2 ? p1 : '#ffffff';
      ctx.strokeStyle = '#111214';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(kx, ky, kw, kh, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = i === 2 ? '#ffffff' : '#111214';
      ctx.font = `900 ${isStrip ? 16 : 24}px ${BODY_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(k, kx + kw / 2, ky + kh / 2);
      kx += kw + 14;
    });

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#111214';
    ctx.font = `800 ${isStrip ? 20 : 32}px ${BODY_FONT}`;
    ctx.fillText(hLine, 48, H - (isStrip ? 28 : 96));
    ctx.fillStyle = '#4b5563';
    ctx.font = `700 ${isStrip ? 16 : 24}px ${BODY_FONT}`;
    ctx.fillText(cText, 48, H - (isStrip ? 10 : 52));
    return;
  }

  if (template === 'boarding-gate') {
    const p1 = pick(palette.primary, '#ff5e14');
    ctx.fillStyle = '#121316';
    ctx.fillRect(0, 0, W, H);

    // White left boarding stub
    const wStub = Math.round(W * 0.32);
    ctx.fillStyle = '#f4f4f2';
    ctx.fillRect(24, 24, wStub, H - 48);

    // Orange middle ticket body
    const oX = 24 + wStub;
    const oW = Math.round(W * 0.43);
    ctx.fillStyle = p1;
    ctx.fillRect(oX, 24, oW, H - 48);

    // Dark telemetry screen stub on right
    const dX = oX + oW;
    const dW = W - dX - 24;
    ctx.fillStyle = '#181a1f';
    ctx.fillRect(dX, 24, dW, H - 48);

    // Perforated notches
    ctx.fillStyle = '#121316';
    ctx.beginPath();
    ctx.arc(oX, 24, 16, 0, Math.PI * 2);
    ctx.arc(oX, H - 24, 16, 0, Math.PI * 2);
    ctx.fill();

    // Stub code + logo
    ctx.fillStyle = '#111214';
    ctx.textAlign = 'left';
    ctx.font = `900 ${isStrip ? 104 : 152}px ${DISPLAY_FONT}`;
    ctx.fillText('F4', 52, isStrip ? 148 : 204);
    ctx.font = `700 ${isStrip ? 16 : 22}px ${BODY_FONT}`;
    ctx.fillText('GATE: LIVE BREAK', 52, H - (isStrip ? 42 : 72));
    if (!isStrip && logoImg) {
      drawLogoBox(ctx, logoImg, sName, 52, 260, 120, '#111214', '#ffffff', 16);
    }

    // Orange main body
    ctx.fillStyle = '#111214';
    ctx.font = `800 ${isStrip ? 16 : 22}px ${BODY_FONT}`;
    ctx.fillText('SPONSOR PASS', oX + 34, isStrip ? 74 : 96);
    const nSize = fitText(ctx, sName, oW - 64, isStrip ? 62 : 98, 28, DISPLAY_FONT, '900');
    ctx.font = `900 ${nSize}px ${DISPLAY_FONT}`;
    ctx.fillText(sName, oX + 34, isStrip ? 148 : 210);

    const oSize = fitText(ctx, oText, oW - 64, isStrip ? 62 : 112, 28, DISPLAY_FONT, '900');
    ctx.font = `900 ${oSize}px ${DISPLAY_FONT}`;
    ctx.fillText(oText, oX + 34, isStrip ? 218 : 356);

    ctx.font = `700 ${isStrip ? 17 : 26}px ${BODY_FONT}`;
    ctx.fillText(hLine, oX + 34, H - (isStrip ? 44 : 118), oW - 64);
    ctx.fillText(cText, oX + 34, H - (isStrip ? 22 : 72), oW - 64);

    // Right dark mini graph
    drawWaveform(ctx, dX + 26, isStrip ? 56 : 112, dW - 52, H - (isStrip ? 120 : 250), p1, 'rgba(255,94,20,0.34)');
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = `700 ${isStrip ? 13 : 18}px ${BODY_FONT}`;
    ctx.fillText('STATUS: LIVE', dX + 26, H - (isStrip ? 42 : 72));
    return;
  }

  // ═══════════════════════════════════════════════════════════
  // IMAGE 3 — 3 EXACT-REPLICA PROMO PRICE CARDS
  // ═══════════════════════════════════════════════════════════
  if (template === 'promo-red') {
    drawPromoMenuCard(ctx, W, H, isStrip, sName, hLine, oText, cText, logoImg, {
      frame: pick(palette.primary, '#d6001c'),
      priceBox: pick(palette.secondary, '#1e2478'),
      priceInk: '#ffffff',
      ribbon: pick(palette.primary, '#d6001c'),
      ribbonInk: '#ffffff',
    });
    return;
  }

  if (template === 'promo-sage') {
    drawPromoMenuCard(ctx, W, H, isStrip, sName, hLine, oText, cText, logoImg, {
      frame: pick(palette.primary, '#3c5a4d'),
      priceBox: pick(palette.accent, '#f97316'),
      priceInk: '#ffffff',
      ribbon: '#334e43',
      ribbonInk: '#f8fafc',
    });
    return;
  }

  if (template === 'promo-holo') {
    drawPromoMenuCard(ctx, W, H, isStrip, sName, hLine, oText, cText, logoImg, {
      frame: pick(palette.primary, '#6d28d9'),
      priceBox: '#4f46e5',
      priceInk: '#ffffff',
      ribbon: '#111827',
      ribbonInk: '#a7f3d0',
      holo: true,
    });
    return;
  }

  // ═══════════════════════════════════════════════════════════
  // IMAGE 4 — 5 EXACT-REPLICA ESPORTS TOURNAMENT CUP BANNERS
  // ═══════════════════════════════════════════════════════════
  if (template === 'cup-sand') {
    const bg = '#e7dbd0';
    const ink = pick(palette.secondary, '#1c1917');
    const acc = pick(palette.primary, '#2563eb');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Subtle graphic burst marks behind title
    ctx.fillStyle = 'rgba(0,0,0,0.06)';
    for (let i = 0; i < 10; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 140, 0);
      ctx.lineTo(i * 140 + 48, 0);
      ctx.lineTo(i * 140 - 30, H);
      ctx.lineTo(i * 140 - 78, H);
      ctx.closePath();
      ctx.fill();
    }

    // Left sponsor logo stack
    const ls = isStrip ? 88 : 122;
    drawLogoBox(ctx, logoImg, sName, 54, isStrip ? (H - ls) / 2 : 76, ls, ink, '#ffffff', 16);

    // Center skewed stacked headline
    ctx.save();
    ctx.translate(W / 2 - 20, H / 2);
    ctx.rotate(-0.04);
    const nSize = fitText(ctx, sName, 520, isStrip ? 86 : 156, 36, DISPLAY_FONT, '900');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = ink;
    ctx.lineWidth = 10;
    ctx.strokeText(sName, 0, -28);
    ctx.fillText(sName, 0, -28);

    ctx.fillStyle = ink;
    ctx.fillRect(-180, isStrip ? 30 : 66, 360, isStrip ? 42 : 58);
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${isStrip ? 20 : 28}px ${BODY_FONT}`;
    ctx.fillText(hLine.slice(0, 22), 0, isStrip ? 52 : 96);
    ctx.restore();

    // Right bold date / prize block
    ctx.textAlign = 'right';
    ctx.fillStyle = ink;
    const oSize = fitText(ctx, oText, 240, isStrip ? 62 : 96, 28, DISPLAY_FONT, '900');
    ctx.font = `900 ${oSize}px ${DISPLAY_FONT}`;
    ctx.fillText(oText, W - 54, isStrip ? 140 : 280);
    ctx.fillStyle = acc;
    ctx.font = `800 ${isStrip ? 17 : 26}px ${BODY_FONT}`;
    ctx.fillText('LIVE MATCH SPONSOR', W - 54, isStrip ? 182 : 340);
    ctx.fillStyle = '#57534e';
    ctx.font = `700 ${isStrip ? 16 : 22}px ${BODY_FONT}`;
    ctx.fillText(cText, W - 54, H - (isStrip ? 28 : 66));
    return;
  }

  if (template === 'cup-lime') {
    const p1 = pick(palette.primary, '#b9ef29');
    const p2 = pick(palette.secondary, '#18181b');
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, p1);
    grad.addColorStop(1, '#79d70f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Subtle starburst rays
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 220, 0);
      ctx.lineTo(i * 220 + 70, 0);
      ctx.lineTo(i * 220 + 210, H);
      ctx.lineTo(i * 220 + 140, H);
      ctx.closePath();
      ctx.fill();
    }

    const ls = isStrip ? 92 : 132;
    drawLogoBox(ctx, logoImg, sName, 54, (H - ls) / 2, ls, p2, p1, 20);

    // Thick 3D extruded bold title center
    const nSize = fitText(ctx, sName, 560, isStrip ? 88 : 158, 36, DISPLAY_FONT, '900');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${nSize}px ${DISPLAY_FONT}`;
    ctx.fillStyle = p2;
    ctx.fillText(sName, W / 2 + 8, H * 0.44 + 8);
    ctx.lineWidth = 10;
    ctx.strokeStyle = p2;
    ctx.strokeText(sName, W / 2, H * 0.44);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(sName, W / 2, H * 0.44);

    // Black WORLD ribbon pill
    ctx.fillStyle = p2;
    ctx.beginPath();
    ctx.roundRect(W / 2 - 200, H * 0.64, 400, isStrip ? 46 : 62, 10);
    ctx.fill();
    ctx.fillStyle = p1;
    ctx.font = `900 ${isStrip ? 20 : 28}px ${BODY_FONT}`;
    ctx.fillText(hLine.slice(0, 22), W / 2, H * 0.64 + (isStrip ? 24 : 32));

    // Right offer badge
    ctx.fillStyle = p2;
    ctx.beginPath();
    ctx.roundRect(W - 266, (H - 126) / 2, 212, 126, 16);
    ctx.fill();
    const oSize = fitText(ctx, oText, 180, 56, 22, DISPLAY_FONT, '900');
    ctx.fillStyle = p1;
    ctx.font = `900 ${oSize}px ${DISPLAY_FONT}`;
    ctx.fillText(oText, W - 160, H / 2 + 4);

    ctx.fillStyle = p2;
    ctx.font = `800 ${isStrip ? 16 : 24}px ${BODY_FONT}`;
    ctx.fillText(cText, W / 2, H - (isStrip ? 18 : 44));
    return;
  }

  if (template === 'cup-cream') {
    const p1 = pick(palette.primary, '#ea580c');
    const acc = pick(palette.accent, '#0f766e');
    ctx.fillStyle = '#f6e7da';
    ctx.fillRect(0, 0, W, H);

    // Soft wave bands
    ctx.fillStyle = 'rgba(234,88,12,0.09)';
    ctx.beginPath();
    ctx.moveTo(0, H * 0.35);
    ctx.quadraticCurveTo(W * 0.5, H * 0.1, W, H * 0.45);
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.fill();

    // Giant orange outlined center wordmark
    const nSize = fitText(ctx, sName, 640, isStrip ? 96 : 168, 40, DISPLAY_FONT, '900');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${nSize}px ${DISPLAY_FONT}`;
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#ffffff';
    ctx.strokeText(sName, W / 2, H * 0.44);
    ctx.fillStyle = p1;
    ctx.fillText(sName, W / 2, H * 0.44);

    // Teal CUP pill beneath
    ctx.fillStyle = acc;
    ctx.beginPath();
    ctx.roundRect(W / 2 - 170, H * 0.65, 340, isStrip ? 46 : 60, 30);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${isStrip ? 18 : 26}px ${BODY_FONT}`;
    ctx.fillText(hLine.slice(0, 20), W / 2, H * 0.65 + (isStrip ? 24 : 31));

    // Left schedule / contact + right prize
    ctx.textAlign = 'left';
    ctx.fillStyle = '#1f2937';
    ctx.font = `800 ${isStrip ? 20 : 28}px ${BODY_FONT}`;
    ctx.fillText(cText, 54, H / 2, 230);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#111827';
    const oSize = fitText(ctx, oText, 220, isStrip ? 64 : 108, 28, DISPLAY_FONT, '900');
    ctx.font = `900 ${oSize}px ${DISPLAY_FONT}`;
    ctx.fillText(oText, W - 54, H / 2 + 6);

    if (logoImg) {
      drawLogoBox(ctx, logoImg, sName, 54, isStrip ? 22 : 48, isStrip ? 64 : 88, '#ffffff', p1, 14);
    }
    return;
  }

  if (template === 'cup-purple') {
    const p1 = pick(palette.primary, '#7c3aed');
    const p2 = pick(palette.secondary, '#1b1136');
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#0f0a23');
    grad.addColorStop(0.55, p2);
    grad.addColorStop(1, p1);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Kinetic speed slash beams
    ctx.strokeStyle = 'rgba(196,181,253,0.22)';
    ctx.lineWidth = 4;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(W * 0.45 + i * 95, H);
      ctx.lineTo(W * 0.65 + i * 95, 0);
      ctx.stroke();
    }

    const ls = isStrip ? 88 : 124;
    drawLogoBox(ctx, logoImg, sName, 56, isStrip ? (H - ls) / 2 : 76, ls, '#ffffff', p1, 20);

    ctx.save();
    ctx.translate(isStrip ? 176 : 56, H * (isStrip ? 0.52 : 0.48));
    ctx.rotate(-0.04);
    const nSize = fitText(ctx, sName, 560, isStrip ? 76 : 138, 34, DISPLAY_FONT, '900', true);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = `italic 900 ${nSize}px ${DISPLAY_FONT}`;
    ctx.fillText(sName, 0, 0);
    ctx.restore();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#c4b5fd';
    ctx.font = `800 ${isStrip ? 19 : 30}px ${BODY_FONT}`;
    ctx.fillText(hLine, isStrip ? 176 : 56, H - (isStrip ? 42 : 118));

    // Right price/offer hero callout
    ctx.textAlign = 'right';
    ctx.fillStyle = '#22d3ee';
    ctx.font = `800 ${isStrip ? 16 : 22}px ${BODY_FONT}`;
    ctx.fillText('MATCHDAY OFFER', W - 56, H * 0.34);
    const oSize = fitText(ctx, oText, 300, isStrip ? 74 : 132, 32, DISPLAY_FONT, '900', true);
    ctx.fillStyle = '#ffffff';
    ctx.font = `italic 900 ${oSize}px ${DISPLAY_FONT}`;
    ctx.fillText(oText, W - 56, H * 0.58);

    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = `600 ${isStrip ? 16 : 24}px ${BODY_FONT}`;
    ctx.fillText(cText, W - 56, H - (isStrip ? 24 : 56));
    return;
  }

  if (template === 'cup-volt') {
    const p1 = pick(palette.primary, '#dcff12');
    const p2 = pick(palette.secondary, '#17191d');
    ctx.fillStyle = '#e6e8eb';
    ctx.fillRect(0, 0, W, H);

    // Bold neon yellow X-burst graphic across center
    ctx.strokeStyle = p1;
    ctx.lineWidth = isStrip ? 48 : 88;
    ctx.beginPath();
    ctx.moveTo(W * 0.16, 0);
    ctx.lineTo(W * 0.84, H);
    ctx.moveTo(W * 0.84, 0);
    ctx.lineTo(W * 0.16, H);
    ctx.stroke();

    // Chunky dark title
    const nSize = fitText(ctx, sName, 640, isStrip ? 96 : 168, 40, DISPLAY_FONT, '900');
    ctx.fillStyle = p2;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${nSize}px ${DISPLAY_FONT}`;
    ctx.fillText(sName, W / 2, H * 0.44);

    ctx.fillStyle = p2;
    ctx.font = `900 ${isStrip ? 22 : 34}px ${BODY_FONT}`;
    ctx.fillText(hLine, W / 2, H * 0.72);

    // Left / right minimal metadata
    ctx.textAlign = 'left';
    ctx.font = `700 ${isStrip ? 16 : 24}px ${BODY_FONT}`;
    ctx.fillText(cText, 48, H - (isStrip ? 26 : 56), 280);

    ctx.textAlign = 'right';
    const oSize = fitText(ctx, oText, 240, isStrip ? 56 : 92, 26, DISPLAY_FONT, '900');
    ctx.font = `900 ${oSize}px ${DISPLAY_FONT}`;
    ctx.fillText(oText, W - 48, H * 0.5);

    if (logoImg) {
      drawLogoBox(ctx, logoImg, sName, 48, isStrip ? 22 : 48, isStrip ? 68 : 96, '#ffffff', p2, 16);
    }
    return;
  }

  // ═══════════════════════════════════════════════════════════
  // LATEST 3 SPORTS BROADCAST CARDS
  // ═══════════════════════════════════════════════════════════
  if (template === 'podium') {
    ctx.fillStyle = '#06090e';
    ctx.fillRect(0, 0, W, H);
    const panels = [
      { x: 0, w: W * 0.34, color: '#00c2d1' },
      { x: W * 0.34, w: W * 0.36, color: pick(palette.primary, '#00d2b2') },
      { x: W * 0.7, w: W * 0.3, color: '#e8002d' },
    ];
    panels.forEach((pn) => {
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, '#06090e');
      grad.addColorStop(0.32, '#0b131e');
      grad.addColorStop(0.7, pn.color);
      grad.addColorStop(1, pn.color);
      ctx.fillStyle = grad;
      ctx.fillRect(pn.x, 0, pn.w, H);
      drawHalftone(ctx, pn.x, 0, pn.w, H * 0.65, isStrip ? 16 : 20, pn.color, 'down', isStrip ? 4.5 : 6);
    });

    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.font = `italic 900 ${isStrip ? 240 : 460}px ${DISPLAY_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('1', W * 0.52, H * 0.44);

    const ls = isStrip ? 88 : 132;
    drawLogoBox(ctx, logoImg, sName, W * 0.52 - ls / 2, isStrip ? 20 : 52, ls, '#ffffff', '#06090e', 18);

    const nSize = fitText(ctx, sName, W - 120, isStrip ? 88 : 162, 40, DISPLAY_FONT, '900', true);
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.font = `italic 900 ${nSize}px ${DISPLAY_FONT}`;
    ctx.fillText(sName, W / 2 + 6, H * (isStrip ? 0.68 : 0.61) + 6);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(sName, W / 2, H * (isStrip ? 0.68 : 0.61));

    const barH = isStrip ? 62 : 112;
    ctx.fillStyle = '#06090e';
    ctx.fillRect(0, H - barH, W, barH);
    ctx.fillStyle = pick(palette.accent, '#facc15');
    ctx.fillRect(0, H - barH, 16, barH);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${isStrip ? 24 : 36}px ${BODY_FONT}`;
    ctx.fillText(hLine, 42, H - (isStrip ? 22 : 58));
    if (!isStrip) {
      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      ctx.font = `600 24px ${BODY_FONT}`;
      ctx.fillText(cText, 42, H - 22);
    }

    const offerW = isStrip ? 250 : 320;
    ctx.fillStyle = '#e8002d';
    ctx.fillRect(W - offerW, H - barH, offerW, barH);
    const oSize = fitText(ctx, oText, offerW - 36, isStrip ? 42 : 68, 22, DISPLAY_FONT, '900');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${oSize}px ${DISPLAY_FONT}`;
    ctx.fillText(oText, W - offerW / 2, H - barH / 2 + 2);
    return;
  }

  if (template === 'potm') {
    const p1 = pick(palette.primary, '#e8002d');
    const p2 = pick(palette.secondary, '#1e293b');
    ctx.fillStyle = '#181e2b';
    ctx.fillRect(0, 0, W, H);
    const pad = isStrip ? 18 : 34;
    const cw = W - pad * 2;
    const ch = H - pad * 2;
    const ribW = isStrip ? 130 : 210;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(pad, pad, cw, ch, isStrip ? 22 : 38);
    ctx.clip();

    const bgG = ctx.createLinearGradient(pad, pad, pad + cw, pad + ch);
    bgG.addColorStop(0, '#0d1320');
    bgG.addColorStop(1, p2);
    ctx.fillStyle = bgG;
    ctx.fillRect(pad, pad, cw, ch);

    const ribG = ctx.createLinearGradient(0, pad, 0, pad + ch);
    ribG.addColorStop(0, '#080b12');
    ribG.addColorStop(0.55, '#4c0519');
    ribG.addColorStop(1, p1);
    ctx.fillStyle = ribG;
    ctx.fillRect(pad + cw - ribW, pad, ribW, ch);

    ctx.save();
    ctx.translate(pad + cw - ribW / 2, pad + (isStrip ? 20 : 44));
    ctx.rotate(Math.PI / 2);
    const vSize = fitText(ctx, sName, ch - (isStrip ? 96 : 190), isStrip ? 36 : 62, 20, DISPLAY_FONT, '900');
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${vSize}px ${DISPLAY_FONT}`;
    ctx.fillText(sName, 0, 2);
    ctx.restore();

    const bR = isStrip ? 32 : 48;
    const bX = pad + cw - ribW / 2;
    const bY = pad + ch - bR - (isStrip ? 18 : 28);
    ctx.beginPath();
    ctx.arc(bX, bY, bR, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = p1;
    ctx.stroke();
    ctx.fillStyle = '#0f172a';
    ctx.font = `900 ${isStrip ? 20 : 30}px ${DISPLAY_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('AD', bX, bY + 2);

    const ls = isStrip ? 104 : 154;
    drawLogoBox(ctx, logoImg, sName, pad + (isStrip ? 26 : 48), isStrip ? (H - ls) / 2 : pad + 48, ls, '#ffffff', p1, 22);

    const tx = isStrip ? pad + 158 : pad + 48;
    const maxW = cw - ribW - (isStrip ? 210 : 110);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    if (!isStrip) {
      ctx.fillStyle = pick(palette.accent, '#facc15');
      ctx.font = `800 24px ${BODY_FONT}`;
      ctx.fillText('OFFICIAL MATCH SPOTLIGHT', tx, pad + 266);
    }
    const nSize = fitText(ctx, sName, maxW, isStrip ? 64 : 116, 32, DISPLAY_FONT, '900');
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${nSize}px ${DISPLAY_FONT}`;
    ctx.fillText(sName, tx, isStrip ? 124 : pad + 380);
    const oSize = fitText(ctx, oText, maxW, isStrip ? 48 : 88, 26, DISPLAY_FONT, '900');
    ctx.fillStyle = p1;
    ctx.font = `900 ${oSize}px ${DISPLAY_FONT}`;
    ctx.fillText(oText, tx, isStrip ? 188 : pad + 474);
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.font = `700 ${isStrip ? 20 : 30}px ${BODY_FONT}`;
    ctx.fillText(`${hLine} · ${cText}`, tx, isStrip ? 240 : pad + 544, maxW);
    ctx.restore();
    return;
  }

  // statcard (exact replica of PFF crisp white card)
  const p1 = pick(palette.primary, '#0f172a');
  const acc = pick(palette.accent, '#facc15');
  ctx.fillStyle = '#090c12';
  ctx.fillRect(0, 0, W, H);

  const pad = isStrip ? 20 : 38;
  const cw = W - pad * 2;
  const ch = H - pad * 2;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(pad, pad, cw, ch, isStrip ? 20 : 34);
  ctx.fill();

  const tilePad = isStrip ? 18 : 34;
  const tileSize = isStrip ? ch - tilePad * 2 : 360;
  const tx = pad + tilePad;
  const ty = pad + tilePad;
  const tileH = isStrip ? tileSize : ch - tilePad * 2;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(tx, ty, tileSize, tileH, 22);
  ctx.clip();
  const tGrad = ctx.createLinearGradient(tx, ty, tx + tileSize, ty + tileH);
  tGrad.addColorStop(0, '#0f172a');
  tGrad.addColorStop(1, p1 === '#0f172a' ? '#2563eb' : p1);
  ctx.fillStyle = tGrad;
  ctx.fillRect(tx, ty, tileSize, tileH);
  const ls = isStrip ? tileSize * 0.72 : 196;
  drawLogoBox(ctx, logoImg, sName, tx + (tileSize - ls) / 2, ty + (tileH - ls) / 2, ls, '#ffffff', '#0f172a', 24);
  ctx.restore();

  const rx = tx + tileSize + (isStrip ? 32 : 48);
  const rw = pad + cw - tilePad - rx;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  if (!isStrip) {
    ctx.fillStyle = '#64748b';
    ctx.font = `800 24px ${BODY_FONT}`;
    ctx.fillText('MATCHDAY PARTNER', rx, ty + 62);
  }
  const nSize = fitText(ctx, sName, rw, isStrip ? 62 : 102, 30, DISPLAY_FONT, '900');
  ctx.fillStyle = '#0f172a';
  ctx.font = `900 ${nSize}px ${DISPLAY_FONT}`;
  ctx.fillText(sName, rx, isStrip ? ty + 78 : ty + 168);

  const subSize = fitText(ctx, hLine, rw, isStrip ? 24 : 36, 16, BODY_FONT, '700');
  ctx.fillStyle = '#64748b';
  ctx.font = `700 ${subSize}px ${BODY_FONT}`;
  ctx.fillText(hLine, rx, isStrip ? ty + 116 : ty + 224);

  const oSize = fitText(ctx, oText, rw - (isStrip ? 140 : 190), isStrip ? 88 : 196, 38, DISPLAY_FONT, '900');
  ctx.fillStyle = '#090c12';
  ctx.font = `900 ${oSize}px ${DISPLAY_FONT}`;
  ctx.fillText(oText, rx, isStrip ? ty + 206 : ty + 436);

  ctx.fillStyle = '#475569';
  ctx.font = `700 ${isStrip ? 18 : 26}px ${BODY_FONT}`;
  ctx.fillText(cText, rx, isStrip ? ty + 240 : pad + ch - tilePad - 22, rw - 170);

  const bW = isStrip ? 34 : 48;
  const bH = isStrip ? 20 : 28;
  const bStart = pad + cw - tilePad - bW * 3;
  const bY = pad + ch - tilePad - bH - (isStrip ? 8 : 16);
  [p1 === '#0f172a' ? '#2563eb' : p1, '#0f172a', acc].forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.fillRect(bStart + i * bW, bY, bW, bH);
  });
}

interface Props {
  onUseBanner: (file: File, meta: { sponsor: string; title: string; link: string }) => Promise<void> | void;
  disabled?: boolean;
}

export default function SponsorBannerDesigner({ onUseBanner, disabled = false }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [category, setCategory] = useState<BannerCategory>('all');
  const [template, setTemplate] = useState<BannerTemplate>('zeus-blue');
  const [format, setFormat] = useState<BannerFormat>('16x9');
  const [paletteId, setPaletteId] = useState<string>('default');

  const [sponsor, setSponsor] = useState('');
  const [headline, setHeadline] = useState('');
  const [offer, setOffer] = useState('');
  const [contact, setContact] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [logoImg, setLogoImg] = useState<HTMLImageElement | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const palette = PALETTES.find((p) => p.id === paletteId) || PALETTES[0];
  const visibleTemplates = useMemo(
    () => (category === 'all' ? TEMPLATES : TEMPLATES.filter((t) => t.category === category)),
    [category],
  );

  useEffect(() => {
    if (!logoUrl) {
      setLogoImg(null);
      return;
    }
    const img = new Image();
    img.onload = () => setLogoImg(img);
    img.onerror = () => setLogoImg(null);
    img.src = logoUrl;
    return () => {
      try {
        URL.revokeObjectURL(logoUrl);
      } catch {}
    };
  }, [logoUrl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    renderBanner(canvas, template, format, palette, sponsor, headline, offer, contact, logoImg);
  }, [template, format, palette, sponsor, headline, offer, contact, logoImg]);

  function handleLogoPick(e: React.ChangeEvent<HTMLInputElement>) {
    setError('');
    const file = e.target.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please pick a PNG, JPG, or WebP logo image.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Logo must be smaller than 5 MB.');
      return;
    }
    setLogoUrl(URL.createObjectURL(file));
  }

  function exportCanvasBlob(): Promise<Blob | null> {
    return new Promise((resolve) => {
      const canvas = canvasRef.current;
      if (!canvas) return resolve(null);
      canvas.toBlob((blob) => resolve(blob), 'image/png', 0.95);
    });
  }

  async function handleDownload() {
    setError('');
    const blob = await exportCanvasBlob();
    if (!blob) {
      setError('Could not create banner image. Please try again.');
      return;
    }
    const safeName = (sponsor.trim() || 'sponsor-banner').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const filename = `gullycast-${safeName}-${template}-${format}.png`;
    try {
      const result = await savePngImage(blob, filename, `${sponsor.trim() || 'Sponsor'} Banner`);
      if (result === 'shared') {
        setNotice('Tap "Save Image" in the menu to add to Photos!');
      } else if (result === 'downloaded') {
        setNotice('Banner saved! Share on WhatsApp or Instagram anytime.');
      } else if (result === 'unsupported') {
        setNotice('Could not auto-save inside this browser — try opening in Safari/Chrome.');
      }
      if (result !== 'cancelled') {
        window.setTimeout(() => setNotice(''), 4000);
      }
    } catch {
      setError('Could not save banner image. Please try again.');
    }
  }

  async function handleUseInAds() {
    setError('');
    setNotice('');
    if (disabled) {
      setError('Maximum 10 ads reached. Delete an old ad first.');
      return;
    }
    const cleanSponsor = sponsor.trim();
    const cleanTitle = headline.trim() || `${cleanSponsor || 'Sponsor'} Ad Break`;
    if (!cleanSponsor) {
      setError('Please enter a sponsor name first (Step 2).');
      return;
    }
    const cleanLink = linkUrl.trim();
    if (cleanLink && !/^https?:\/\//i.test(cleanLink)) {
      setError('Link must start with https:// (or leave it blank).');
      return;
    }
    setSubmitting(true);
    try {
      const blob = await exportCanvasBlob();
      if (!blob) throw new Error('Could not generate banner image.');
      const safeName = cleanSponsor.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'banner';
      const file = new File([blob], `${safeName}-${template}-${format}.png`, { type: 'image/png' });
      await onUseBanner(file, { sponsor: cleanSponsor, title: cleanTitle, link: cleanLink });
      setNotice('Banner added to Ads. Approve payment below to take it live.');
      window.setTimeout(() => setNotice(''), 4500);
    } catch (e: any) {
      setError(e?.message || 'Could not upload banner. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,0.95fr)] gap-5 items-start">
        {/* Live Preview */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[12px] font-semibold text-[var(--gc-text-2)]">
              Live Preview · {TEMPLATES.find((t) => t.id === template)?.label}
            </span>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--gc-sunken)] border border-[var(--gc-border)]">
              <button
                type="button"
                onClick={() => setFormat('16x9')}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  format === '16x9'
                    ? 'bg-[var(--gc-ochre)] text-[#0d111f]'
                    : 'text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
                }`}
              >
                Full Screen (16:9)
              </button>
              <button
                type="button"
                onClick={() => setFormat('strip')}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  format === 'strip'
                    ? 'bg-[var(--gc-ochre)] text-[#0d111f]'
                    : 'text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
                }`}
              >
                Wide Strip
              </button>
            </div>
          </div>

          <div className="rounded-2xl overflow-hidden border border-[var(--gc-border-strong)] bg-[#090c12] p-2 sm:p-3">
            <canvas
              ref={canvasRef}
              className="w-full h-auto block rounded-xl"
              aria-label="Live sponsor banner preview"
            />
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              disabled={submitting || disabled}
              onClick={handleUseInAds}
              className="flex-1 min-h-[46px] px-4 rounded-xl bg-[var(--gc-ochre)] hover:brightness-110 text-[#0d111f] text-sm font-bold transition-all disabled:opacity-45 cursor-pointer"
            >
              {submitting ? 'Adding to Ads…' : 'Use This Banner in Ads'}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="min-h-[46px] px-5 rounded-xl border border-[var(--gc-border-strong)] bg-[var(--gc-glass-field)] hover:bg-[var(--gc-raised)] text-[var(--gc-text)] text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              Download PNG
            </button>
          </div>

          {notice && <p className="text-[12.5px] font-semibold text-[var(--gc-green-ink)]">{notice}</p>}
          {error && <p className="text-[12.5px] font-semibold text-[var(--gc-live-ink)]">{error}</p>}
        </div>

        {/* Controls */}
        <div className="flex flex-col gap-5">
          {/* Step 1: Category Filter + 20 Exact-Replica Templates */}
          <div className="flex flex-col gap-2.5">
            <p className="text-[13px] font-bold text-[var(--gc-text)]">
              1. Pick a template (20 replicas)
            </p>

            {/* Category filter strip */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  className={`min-h-[32px] px-2.5 rounded-lg text-[11.5px] font-semibold border transition-colors cursor-pointer ${
                    category === cat.id
                      ? 'bg-[var(--gc-ochre)] border-[var(--gc-ochre)] text-[#0d111f]'
                      : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {/* Template Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-h-[250px] overflow-y-auto pr-1">
              {visibleTemplates.map((t) => {
                const active = template === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setTemplate(t.id);
                      setPaletteId('default');
                    }}
                    className={`min-h-[54px] p-2 rounded-xl border text-left flex flex-col justify-between gap-1 transition-colors cursor-pointer ${
                      active
                        ? 'border-[var(--gc-ochre)] bg-[var(--gc-ochre-tint)] text-[var(--gc-text)]'
                        : 'border-[var(--gc-border)] bg-[var(--gc-glass-field)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
                    }`}
                  >
                    <div className="flex gap-0.5">
                      {t.swatch.map((hex, i) => (
                        <span key={i} className="h-2 flex-1 rounded-sm" style={{ background: hex }} />
                      ))}
                    </div>
                    <span className="text-[11px] font-bold leading-tight truncate">{t.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Color Override Swatches */}
            <div className="flex items-center gap-2 flex-wrap pt-1">
              <span className="text-[11.5px] text-[var(--gc-text-3)]">Color:</span>
              {PALETTES.map((p) => {
                const active = paletteId === p.id;
                const bg =
                  p.id === 'default'
                    ? 'conic-gradient(#1e88e5, #ff5e14, #1eb459, #e8002d, #a3e635, #1e88e5)'
                    : `linear-gradient(135deg, ${p.primary} 55%, ${p.accent} 55%)`;
                return (
                  <button
                    key={p.id}
                    type="button"
                    title={p.name}
                    aria-label={p.name}
                    onClick={() => setPaletteId(p.id)}
                    className={`w-7 h-7 rounded-full border-2 transition-transform cursor-pointer ${
                      active ? 'border-white scale-110' : 'border-white/25 hover:scale-105'
                    }`}
                    style={{ background: bg }}
                  />
                );
              })}
            </div>
          </div>

          {/* Step 2: Sponsor Details */}
          <div className="flex flex-col gap-3">
            <p className="text-[13px] font-bold text-[var(--gc-text)]">
              2. Enter sponsor details
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                value={sponsor}
                onChange={(e) => setSponsor(e.target.value)}
                maxLength={32}
                placeholder="Sponsor Name * (e.g. Sharma Sports)"
                className="min-h-[44px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)]"
              />
              <input
                value={offer}
                onChange={(e) => setOffer(e.target.value)}
                maxLength={18}
                placeholder="Offer / Price (e.g. 20% OFF)"
                className="min-h-[44px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)]"
              />
              <input
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                maxLength={38}
                placeholder="Headline (e.g. Bats, Shoes & Jerseys)"
                className="sm:col-span-2 min-h-[44px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)]"
              />
              <input
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                maxLength={44}
                placeholder="Phone / Address (e.g. 98765 43210 · MG Road)"
                className="sm:col-span-2 min-h-[44px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)]"
              />
              <input
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                maxLength={300}
                placeholder="Website / Instagram Link (optional)"
                className="sm:col-span-2 min-h-[44px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)]"
              />
            </div>

            <div className="flex items-center gap-3 flex-wrap pt-0.5">
              <label className="inline-flex items-center justify-center min-h-[42px] px-4 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] hover:bg-[var(--gc-raised)] text-xs font-semibold text-[var(--gc-text)] cursor-pointer transition-colors">
                {logoUrl ? 'Change Logo' : 'Add Sponsor Logo (optional)'}
                <input type="file" accept="image/*" className="hidden" onChange={handleLogoPick} />
              </label>
              {logoUrl && (
                <button
                  type="button"
                  onClick={() => setLogoUrl(null)}
                  className="text-xs font-medium text-[var(--gc-text-3)] hover:text-[var(--gc-live-ink)] cursor-pointer"
                >
                  Remove logo
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
