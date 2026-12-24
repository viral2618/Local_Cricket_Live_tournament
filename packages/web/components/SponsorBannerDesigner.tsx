'use client';

import { useEffect, useRef, useState } from 'react';

export type BannerTemplate = 'energy' | 'ticket' | 'offer' | 'cup' | 'sticker';
export type BannerFormat = '16x9' | 'strip';

interface Palette {
  id: string;
  name: string;
  primary: string;
  secondary: string;
  accent: string;
  bg: string;
  ink: string;
}

const PALETTES: Palette[] = [
  { id: 'volt-blue', name: 'Electric Blue', primary: '#1E88E5', secondary: '#142B5E', accent: '#FACC15', bg: '#0E1525', ink: '#FFFFFF' },
  { id: 'signal-orange', name: 'Signal Orange', primary: '#FF5A1F', secondary: '#121316', accent: '#F4F4F5', bg: '#121316', ink: '#FFFFFF' },
  { id: 'turf-green', name: 'Turf Green', primary: '#16A34A', secondary: '#F4F5F7', accent: '#111827', bg: '#0D1F14', ink: '#FFFFFF' },
  { id: 'crimson-gold', name: 'Crimson Gold', primary: '#DC2626', secondary: '#1F1B3A', accent: '#FBBF24', bg: '#1A0B10', ink: '#FFFFFF' },
  { id: 'acid-lime', name: 'Acid Lime', primary: '#A3E635', secondary: '#18181B', accent: '#FFFFFF', bg: '#10140A', ink: '#111827' },
  { id: 'royal-violet', name: 'Royal Violet', primary: '#6D28D9', secondary: '#1E1B4B', accent: '#22D3EE', bg: '#0F0A23', ink: '#FFFFFF' },
];

const TEMPLATES: { id: BannerTemplate; label: string; hint: string; swatch: [string, string, string] }[] = [
  { id: 'energy', label: 'Energy Slash', hint: 'Angled broadcast stripes', swatch: ['#1E88E5', '#142B5E', '#FACC15'] },
  { id: 'ticket', label: 'Match Ticket', hint: 'Bold number & barcode', swatch: ['#FF5A1F', '#121316', '#F4F4F5'] },
  { id: 'offer', label: 'Offer Card', hint: 'Big price & phone bar', swatch: ['#DC2626', '#18181B', '#FBBF24'] },
  { id: 'cup', label: 'Cup Banner', hint: 'Tournament showcase', swatch: ['#A3E635', '#18181B', '#22D3EE'] },
  { id: 'sticker', label: 'Sticker Pop', hint: 'Grid & bold outline', swatch: ['#2563EB', '#111827', '#FB923C'] },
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
  weight = '700',
): number {
  let size = startSize;
  const content = text.trim() || ' ';
  while (size > minSize) {
    ctx.font = `${weight} ${size}px ${font}`;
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

function drawGrid(ctx: CanvasRenderingContext2D, w: number, h: number, step: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let gx = 0; gx <= w; gx += step) {
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, h);
  }
  for (let gy = 0; gy <= h; gy += step) {
    ctx.moveTo(0, gy);
    ctx.lineTo(w, gy);
  }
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
    const maxW = size - pad * 2;
    const maxH = size - pad * 2;
    const scale = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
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

  if (template === 'energy') {
    // Bold angled color-block broadcast stripes (ref image_129ba676)
    ctx.fillStyle = palette.secondary;
    ctx.fillRect(0, 0, W, H);

    const slash = isStrip ? 105 : 190;
    // Left primary wedge
    ctx.fillStyle = palette.primary;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(W * 0.56, 0);
    ctx.lineTo(W * 0.56 - slash, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.fill();

    // Accent razor stripe
    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.moveTo(W * 0.56, 0);
    ctx.lineTo(W * 0.59, 0);
    ctx.lineTo(W * 0.59 - slash, H);
    ctx.lineTo(W * 0.56 - slash, H);
    ctx.closePath();
    ctx.fill();

    // Dark right energy panel
    ctx.fillStyle = '#0F131C';
    ctx.beginPath();
    ctx.moveTo(W * 0.78, 0);
    ctx.lineTo(W, 0);
    ctx.lineTo(W, H);
    ctx.lineTo(W * 0.78 - slash, H);
    ctx.closePath();
    ctx.fill();

    // Diagonal decorative speed bars
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = isStrip ? 8 : 14;
    for (let i = 0; i < 4; i++) {
      const bx = W * 0.08 + i * 52;
      ctx.beginPath();
      ctx.moveTo(bx, H);
      ctx.lineTo(bx + slash * 0.6, 0);
      ctx.stroke();
    }
    ctx.restore();

    // Triple chevrons on right panel
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = isStrip ? 8 : 12;
    ctx.lineCap = 'square';
    for (let i = 0; i < 3; i++) {
      const cx = W * 0.84 + i * (isStrip ? 28 : 34);
      const cy = H * 0.5;
      const ch = isStrip ? 38 : 54;
      ctx.beginPath();
      ctx.moveTo(cx - ch * 0.45, cy - ch);
      ctx.lineTo(cx + ch * 0.35, cy);
      ctx.lineTo(cx - ch * 0.45, cy + ch);
      ctx.stroke();
    }

    // Logo badge
    const logoSize = isStrip ? 104 : 136;
    drawLogoBox(ctx, logoImg, sName, isStrip ? 38 : 56, isStrip ? (H - logoSize) / 2 : 56, logoSize, '#FFFFFF', palette.secondary, 18);

    // Kicker label
    const tx = isStrip ? 168 : 56;
    const tyKicker = isStrip ? 84 : 258;
    ctx.fillStyle = palette.accent;
    ctx.font = `800 ${isStrip ? 20 : 24}px ${BODY_FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText('OFFICIAL SPONSOR', tx, tyKicker);

    // Sponsor name
    const nameSize = fitText(ctx, sName, isStrip ? 420 : 560, isStrip ? 74 : 108, 34, DISPLAY_FONT, '900');
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 ${nameSize}px ${DISPLAY_FONT}`;
    ctx.fillText(sName, tx, tyKicker + nameSize * 0.96);

    // Headline + contact
    const subSize = fitText(ctx, hLine, isStrip ? 400 : 540, isStrip ? 28 : 40, 18, BODY_FONT, '700');
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = `700 ${subSize}px ${BODY_FONT}`;
    ctx.fillText(hLine, tx, tyKicker + nameSize * 0.96 + (isStrip ? 40 : 58));

    // Big offer stamp in middle panel
    ctx.save();
    ctx.translate(isStrip ? 790 : 880, isStrip ? H * 0.5 : H * 0.44);
    ctx.rotate(-0.07);
    const offerSize = fitText(ctx, oText, isStrip ? 240 : 310, isStrip ? 76 : 112, 34, DISPLAY_FONT, '900');
    ctx.fillStyle = palette.accent;
    ctx.font = `900 ${offerSize}px ${DISPLAY_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(oText, 0, 0);
    ctx.restore();

    // Bottom contact strip
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = `600 ${isStrip ? 18 : 24}px ${BODY_FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(cText, tx, H - (isStrip ? 26 : 56));

    // Small circular radar ring motif
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(isStrip ? 1130 : 1090, isStrip ? 56 : 96, isStrip ? 24 : 38, 0, Math.PI * 2);
    ctx.stroke();
  } else if (template === 'ticket') {
    // Brutalist match-ticket / tech-strip style (ref image_717602e5)
    ctx.fillStyle = palette.secondary === '#F4F5F7' ? '#121316' : palette.secondary;
    ctx.fillRect(0, 0, W, H);

    // Subtle grid backdrop on dark side
    drawGrid(ctx, W, H, isStrip ? 32 : 44, 'rgba(255,255,255,0.06)');

    // Bold left ticket block
    const splitX = Math.round(W * (isStrip ? 0.62 : 0.66));
    ctx.fillStyle = palette.primary;
    ctx.fillRect(isStrip ? 20 : 32, isStrip ? 20 : 32, splitX - (isStrip ? 28 : 44), H - (isStrip ? 40 : 64));

    // White ticket stub on right
    const stubX = splitX;
    const stubW = W - stubX - (isStrip ? 20 : 32);
    ctx.fillStyle = '#F7F7F5';
    ctx.fillRect(stubX, isStrip ? 20 : 32, stubW, H - (isStrip ? 40 : 64));

    // Perforated dashed tear line
    ctx.save();
    ctx.strokeStyle = '#121316';
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 10]);
    ctx.beginPath();
    ctx.moveTo(stubX, isStrip ? 32 : 52);
    ctx.lineTo(stubX, H - (isStrip ? 32 : 52));
    ctx.stroke();
    ctx.restore();

    // Left panel content
    const lx = isStrip ? 50 : 68;
    const leftTextMax = splitX - lx - 36;
    ctx.fillStyle = '#111215';
    ctx.font = `800 ${isStrip ? 18 : 22}px ${BODY_FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText('GULLYCAST · MATCH PASS SPONSOR', lx, isStrip ? 64 : 92);

    const nameSize = fitText(ctx, sName, leftTextMax, isStrip ? 84 : 132, 38, DISPLAY_FONT, '900');
    ctx.fillStyle = '#0D0E11';
    ctx.font = `900 ${nameSize}px ${DISPLAY_FONT}`;
    ctx.fillText(sName, lx, isStrip ? 150 : 244);

    // Hairline divider
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(lx, isStrip ? 172 : 284, leftTextMax, 3);

    const headSize = fitText(ctx, hLine, leftTextMax, isStrip ? 30 : 46, 20, BODY_FONT, '800');
    ctx.fillStyle = '#111215';
    ctx.font = `800 ${headSize}px ${BODY_FONT}`;
    ctx.fillText(hLine, lx, isStrip ? 216 : 350);

    // Bottom info on left
    ctx.fillStyle = '#111215';
    ctx.font = `700 ${isStrip ? 20 : 26}px ${BODY_FONT}`;
    ctx.fillText(cText, lx, H - (isStrip ? 46 : 86));

    // Right stub: Logo + massive offer numeral + barcode
    const sx = stubX + 28;
    const sw = stubW - 56;
    if (!isStrip) {
      drawLogoBox(ctx, logoImg, sName, sx, 68, 92, '#121316', '#FFFFFF', 12);
      ctx.fillStyle = '#121316';
      ctx.font = `800 18px ${BODY_FONT}`;
      ctx.textAlign = 'left';
      ctx.fillText('OFFER CODE', sx + 114, 104);
      ctx.fillStyle = palette.primary;
      ctx.font = `900 30px ${DISPLAY_FONT}`;
      ctx.fillText('LIVE BREAK', sx + 114, 144);
    }

    const offerSize = fitText(ctx, oText, sw, isStrip ? 74 : 112, 34, DISPLAY_FONT, '900');
    ctx.fillStyle = '#111215';
    ctx.font = `900 ${offerSize}px ${DISPLAY_FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(oText, sx, isStrip ? 132 : 340);

    // Crisp barcode strip
    const bcY = isStrip ? 168 : 420;
    const bcH = isStrip ? 92 : 140;
    drawBarcode(ctx, sx, bcY, sw, bcH, '#121316');

    if (!isStrip) {
      ctx.fillStyle = '#4B5563';
      ctx.font = `700 18px ${BODY_FONT}`;
      ctx.fillText('SCAN / VISIT PARTNER TODAY', sx, 598);
    }
  } else if (template === 'offer') {
    // High-contrast promo card (ref image_f2f43a65)
    ctx.fillStyle = '#090A0D';
    ctx.fillRect(0, 0, W, H);

    // Subtle top accent band
    ctx.fillStyle = palette.primary;
    ctx.fillRect(0, 0, W, isStrip ? 10 : 14);

    // Left rounded framed logo tile
    const cardPad = isStrip ? 26 : 44;
    const leftSize = isStrip ? H - cardPad * 2 - 22 : 390;
    const lx = cardPad;
    const ly = isStrip ? cardPad + 2 : 70;

    ctx.fillStyle = palette.primary;
    ctx.beginPath();
    ctx.roundRect(lx, ly, leftSize, leftSize, 26);
    ctx.fill();

    drawLogoBox(
      ctx,
      logoImg,
      sName,
      lx + (isStrip ? 16 : 36),
      ly + (isStrip ? 16 : 36),
      leftSize - (isStrip ? 32 : 72),
      '#FFFFFF',
      palette.primary,
      20,
    );

    // Right bright white promo offer box
    const rx = lx + leftSize + (isStrip ? 24 : 38);
    const rw = W - rx - cardPad;
    const ry = ly;
    const rh = leftSize;

    ctx.fillStyle = '#F6F7F9';
    ctx.beginPath();
    ctx.roundRect(rx, ry, rw, rh, 26);
    ctx.fill();

    // Inner color tag ribbon at bottom of right box
    ctx.fillStyle = palette.primary;
    ctx.beginPath();
    ctx.roundRect(rx, ry + rh - (isStrip ? 46 : 64), rw, isStrip ? 46 : 64, [0, 0, 26, 26]);
    ctx.fill();

    // Sponsor name header
    const sSize = fitText(ctx, sName, rw - 64, isStrip ? 56 : 86, 30, DISPLAY_FONT, '900');
    ctx.fillStyle = '#111827';
    ctx.font = `900 ${sSize}px ${DISPLAY_FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(sName, rx + 34, ry + (isStrip ? 62 : 96));

    // Headline label
    const hSize = fitText(ctx, hLine, rw - 64, isStrip ? 24 : 34, 16, BODY_FONT, '700');
    ctx.fillStyle = '#374151';
    ctx.font = `700 ${hSize}px ${BODY_FONT}`;
    ctx.fillText(hLine, rx + 34, ry + (isStrip ? 104 : 152));

    // Massive price/discount block
    const oSize = fitText(ctx, oText, rw - 64, isStrip ? 74 : 156, 38, DISPLAY_FONT, '900');
    ctx.fillStyle = palette.primary;
    ctx.font = `900 ${oSize}px ${DISPLAY_FONT}`;
    ctx.fillText(oText, rx + 34, ry + (isStrip ? 174 : 300));

    // Ribbon callout text
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${isStrip ? 20 : 28}px ${BODY_FONT}`;
    ctx.fillText('MATCHDAY SPECIAL · LIMITED OFFER', rx + 34, ry + rh - (isStrip ? 15 : 22));

    // Bottom full contact bar
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${isStrip ? 20 : 30}px ${BODY_FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(cText, cardPad, H - (isStrip ? 14 : 68));

    if (!isStrip) {
      ctx.fillStyle = palette.accent;
      ctx.font = `800 22px ${BODY_FONT}`;
      ctx.textAlign = 'right';
      ctx.fillText('POWERED BY GULLYCAST', W - cardPad, H - 68);
    }
  } else if (template === 'cup') {
    // Esports tournament cup banner (ref image_b5b6f122)
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, palette.primary);
    grad.addColorStop(0.55, palette.primary);
    grad.addColorStop(1, palette.accent);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Subtle diagonal burst rays
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    for (let i = 0; i < 6; i++) {
      const rx = -100 + i * 260;
      ctx.beginPath();
      ctx.moveTo(rx, 0);
      ctx.lineTo(rx + 90, 0);
      ctx.lineTo(rx + 260, H);
      ctx.lineTo(rx + 170, H);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Corner esports bracket frames
    const pad = isStrip ? 18 : 34;
    const br = isStrip ? 24 : 38;
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = isStrip ? 5 : 7;
    ctx.beginPath();
    ctx.moveTo(pad, pad + br); ctx.lineTo(pad, pad); ctx.lineTo(pad + br, pad);
    ctx.moveTo(W - pad - br, pad); ctx.lineTo(W - pad, pad); ctx.lineTo(W - pad, pad + br);
    ctx.moveTo(pad, H - pad - br); ctx.lineTo(pad, H - pad); ctx.lineTo(pad + br, H - pad);
    ctx.moveTo(W - pad - br, H - pad); ctx.lineTo(W - pad, H - pad); ctx.lineTo(W - pad, H - pad - br);
    ctx.stroke();

    // Left sponsor logo block
    const lSize = isStrip ? 108 : 138;
    drawLogoBox(ctx, logoImg, sName, pad + 26, (H - lSize) / 2, lSize, '#111827', palette.primary, 20);

    // Center bold angled display plate
    ctx.save();
    ctx.translate(W / 2, H / 2 - (isStrip ? 10 : 18));
    ctx.rotate(-0.025);
    const maxCenter = W - (isStrip ? 430 : 480);
    const titleSize = fitText(ctx, sName, maxCenter, isStrip ? 84 : 132, 36, DISPLAY_FONT, '900');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Crisp hard shadow for punch
    ctx.fillStyle = '#090D16';
    ctx.font = `900 ${titleSize}px ${DISPLAY_FONT}`;
    ctx.fillText(sName, 8, 8);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(sName, 0, 0);

    // Dark ribbon pill under headline
    const hSize = fitText(ctx, hLine, maxCenter, isStrip ? 26 : 36, 16, BODY_FONT, '900');
    ctx.font = `900 ${hSize}px ${BODY_FONT}`;
    const pillW = Math.min(maxCenter, ctx.measureText(hLine).width + 52);
    const pillH = isStrip ? 44 : 58;
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.roundRect(-pillW / 2, titleSize * 0.56, pillW, pillH, 10);
    ctx.fill();
    ctx.fillStyle = palette.primary;
    ctx.fillText(hLine, 0, titleSize * 0.56 + pillH / 2 + 1);
    ctx.restore();

    // Right offer/prize highlight block
    ctx.fillStyle = '#090D16';
    const boxW = isStrip ? 210 : 230;
    const boxH = isStrip ? 110 : 140;
    const bx = W - pad - 26 - boxW;
    const by = (H - boxH) / 2;
    ctx.beginPath();
    ctx.roundRect(bx, by, boxW, boxH, 16);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.font = `700 ${isStrip ? 14 : 16}px ${BODY_FONT}`;
    ctx.fillText('SPECIAL OFFER', bx + boxW / 2, by + (isStrip ? 32 : 42));
    const oSize = fitText(ctx, oText, boxW - 24, isStrip ? 44 : 58, 22, DISPLAY_FONT, '900');
    ctx.fillStyle = palette.primary;
    ctx.font = `900 ${oSize}px ${DISPLAY_FONT}`;
    ctx.fillText(oText, bx + boxW / 2, by + (isStrip ? 84 : 104));

    // Bottom contact line
    ctx.fillStyle = '#090D16';
    ctx.textAlign = 'center';
    ctx.font = `800 ${isStrip ? 18 : 26}px ${BODY_FONT}`;
    ctx.fillText(cText, W / 2, H - (isStrip ? 22 : 52));
  } else {
    // Sticker Pop graphic grid style (ref image_60d172ba)
    ctx.fillStyle = '#15171B';
    ctx.fillRect(0, 0, W, H);
    drawGrid(ctx, W, H, isStrip ? 36 : 48, 'rgba(255,255,255,0.07)');

    // Color swatch bar at top
    const swatches = [palette.primary, palette.accent, '#38BDF8', '#FB7185', '#A3E635'];
    const swSize = isStrip ? 16 : 22;
    swatches.forEach((col, i) => {
      ctx.fillStyle = col;
      ctx.fillRect(46 + i * (swSize + 6), isStrip ? 22 : 34, swSize, swSize);
    });

    // Scattered subtle "+" marks
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 3;
    const pts = isStrip ? [[1140, 48], [1080, 260], [60, 260]] : [[1110, 84], [1040, 580], [92, 570], [1060, 190]];
    pts.forEach(([px, py]) => {
      ctx.beginPath();
      ctx.moveTo(px - 10, py); ctx.lineTo(px + 10, py);
      ctx.moveTo(px, py - 10); ctx.lineTo(px, py + 10);
      ctx.stroke();
    });

    // Vector selection frame around main headline
    const frameW = isStrip ? 820 : 940;
    const frameH = isStrip ? 178 : 300;
    const fx = (W - frameW) / 2;
    const fy = (H - frameH) / 2 - (isStrip ? 8 : 20);

    // Floating sticker headline with thick offset outline
    const bigSize = fitText(ctx, sName, frameW - 60, isStrip ? 96 : 168, 42, DISPLAY_FONT, '900');
    ctx.save();
    ctx.translate(W / 2, fy + frameH * 0.44);
    ctx.rotate(-0.02);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${bigSize}px ${DISPLAY_FONT}`;

    // Sticker backing stroke
    ctx.lineWidth = isStrip ? 22 : 30;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = palette.primary;
    ctx.strokeText(sName, 0, 0);

    // Outer white crisp border
    ctx.lineWidth = isStrip ? 10 : 14;
    ctx.strokeStyle = '#FFFFFF';
    ctx.strokeText(sName, 0, 0);

    ctx.fillStyle = palette.primary;
    ctx.fillText(sName, 0, 0);
    ctx.restore();

    // Tilted accent sticker tag (Headline)
    ctx.save();
    ctx.translate(fx + (isStrip ? 180 : 210), fy + 6);
    ctx.rotate(-0.09);
    const kText = hLine.slice(0, 26);
    const kSize = fitText(ctx, kText, 380, isStrip ? 24 : 30, 14, BODY_FONT, '900');
    ctx.font = `900 ${kSize}px ${BODY_FONT}`;
    const kw = ctx.measureText(kText).width + 36;
    const kh = isStrip ? 38 : 48;
    ctx.fillStyle = '#0B0D12';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(-kw / 2, -kh / 2, kw, kh, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = palette.accent;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(kText, 0, 1);
    ctx.restore();

    // Bold offer pill sticker bottom-right of frame
    ctx.save();
    ctx.translate(fx + frameW - (isStrip ? 150 : 185), fy + frameH - (isStrip ? 24 : 28));
    ctx.rotate(0.05);
    const oSize = fitText(ctx, oText, 310, isStrip ? 40 : 60, 22, DISPLAY_FONT, '900');
    ctx.font = `900 ${oSize}px ${DISPLAY_FONT}`;
    const ow = Math.min(340, ctx.measureText(oText).width + 44);
    const oh = isStrip ? 56 : 76;
    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.roundRect(-ow / 2, -oh / 2, ow, oh, 14);
    ctx.fill();
    ctx.fillStyle = '#0F172A';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(oText, 0, 2);
    ctx.restore();

    // Optional mini logo bottom-left corner
    if (logoImg) {
      drawLogoBox(ctx, logoImg, sName, 36, H - (isStrip ? 84 : 112), isStrip ? 64 : 84, '#FFFFFF', palette.primary, 14);
    }

    // Contact caption
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.textAlign = 'center';
    ctx.font = `700 ${isStrip ? 19 : 28}px ${BODY_FONT}`;
    ctx.fillText(cText, W / 2, H - (isStrip ? 22 : 52));
  }
}

interface Props {
  onUseBanner: (file: File, meta: { sponsor: string; title: string; link: string }) => Promise<void> | void;
  disabled?: boolean;
}

export default function SponsorBannerDesigner({ onUseBanner, disabled = false }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [template, setTemplate] = useState<BannerTemplate>('energy');
  const [format, setFormat] = useState<BannerFormat>('16x9');
  const [paletteId, setPaletteId] = useState<string>(PALETTES[0].id);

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

  // Safely load uploaded logo blob URL into Image for canvas drawing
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

  // Re-render canvas whenever any design field changes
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
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeName = (sponsor.trim() || 'sponsor-banner').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    a.download = `gullycast-${safeName}-${format}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice('Banner downloaded! Share on WhatsApp or Instagram anytime.');
    window.setTimeout(() => setNotice(''), 3500);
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
      const file = new File([blob], `${safeName}-${format}.png`, { type: 'image/png' });
      await onUseBanner(file, {
        sponsor: cleanSponsor,
        title: cleanTitle,
        link: cleanLink,
      });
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
      {/* 2-Column split: Live Canvas Preview + Super Simple Controls */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,0.95fr)] gap-5 items-start">
        {/* Live Preview */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[12px] font-semibold text-[var(--gc-text-2)]">
              Live Preview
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

          <div className="rounded-2xl overflow-hidden border border-[var(--gc-border-strong)] bg-[#090C12] p-2 sm:p-3">
            <canvas
              ref={canvasRef}
              className="w-full h-auto block rounded-xl"
              aria-label="Live sponsor banner preview"
            />
          </div>

          {/* Primary Actions right below preview for thumb reach */}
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

          {notice && (
            <p className="text-[12.5px] font-semibold text-[var(--gc-green-ink)]">{notice}</p>
          )}
          {error && (
            <p className="text-[12.5px] font-semibold text-[var(--gc-live-ink)]">{error}</p>
          )}
        </div>

        {/* Simple 2-Step Controls */}
        <div className="flex flex-col gap-5">
          {/* Step 1: Pick Look */}
          <div className="flex flex-col gap-2.5">
            <p className="text-[13px] font-bold text-[var(--gc-text)]">
              1. Choose a style
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {TEMPLATES.map((t) => {
                const active = template === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTemplate(t.id)}
                    className={`min-h-[58px] p-2.5 rounded-xl border text-left flex flex-col justify-between gap-1.5 transition-colors cursor-pointer ${
                      active
                        ? 'border-[var(--gc-ochre)] bg-[var(--gc-ochre-tint)] text-[var(--gc-text)]'
                        : 'border-[var(--gc-border)] bg-[var(--gc-glass-field)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
                    }`}
                  >
                    <div className="flex gap-1">
                      {t.swatch.map((hex, i) => (
                        <span key={i} className="h-2 flex-1 rounded-sm" style={{ background: hex }} />
                      ))}
                    </div>
                    <span className="text-xs font-bold leading-tight truncate">{t.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Color Swatches */}
            <div className="flex items-center gap-2 flex-wrap pt-1">
              <span className="text-[11.5px] text-[var(--gc-text-3)]">Color:</span>
              {PALETTES.map((p) => {
                const active = paletteId === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    title={p.name}
                    aria-label={p.name}
                    onClick={() => setPaletteId(p.id)}
                    className={`w-8 h-8 rounded-full border-2 transition-transform cursor-pointer ${
                      active ? 'border-white scale-110' : 'border-transparent hover:scale-105'
                    }`}
                    style={{ background: `linear-gradient(135deg, ${p.primary} 55%, ${p.accent} 55%)` }}
                  />
                );
              })}
            </div>
          </div>

          {/* Step 2: Fill Details */}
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
