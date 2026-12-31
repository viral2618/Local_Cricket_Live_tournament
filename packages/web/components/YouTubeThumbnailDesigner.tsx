'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { savePngImage } from '@/lib/saveImage';

export type YtThumbTemplate =
  | 'retro-poster'
  | 'broadcast-clash'
  | 'neon-turf'
  | 'royal-gold'
  | 'minimal-live';

interface Palette {
  id: string;
  name: string;
  primary: string;
  secondary: string;
  accent: string;
  paper: string;
  ink: string;
}

const PALETTES: Palette[] = [
  { id: 'default', name: 'Original', primary: '', secondary: '', accent: '', paper: '', ink: '' },
  { id: 'royal-blue', name: 'Royal Blue', primary: '#1349c9', secondary: '#0b1e4d', accent: '#facc15', paper: '#f2eee5', ink: '#1349c9' },
  { id: 'crimson-gold', name: 'Crimson Gold', primary: '#c81e1e', secondary: '#1a1228', accent: '#fbbf24', paper: '#f6efe6', ink: '#b91c1c' },
  { id: 'turf-green', name: 'Turf Green', primary: '#15803d', secondary: '#081b12', accent: '#bef264', paper: '#f1f2ea', ink: '#166534' },
  { id: 'midnight-volt', name: 'Midnight Volt', primary: '#2563eb', secondary: '#090d16', accent: '#d9f900', paper: '#f3f4f6', ink: '#1d4ed8' },
  { id: 'sunset-orange', name: 'Sunset Orange', primary: '#ea580c', secondary: '#17131a', accent: '#fde047', paper: '#f7f0e6', ink: '#c2410c' },
];

const TEMPLATES: Array<{
  id: YtThumbTemplate;
  label: string;
  hint: string;
  swatch: [string, string, string];
}> = [
  { id: 'retro-poster', label: 'Retro Poster', hint: 'Vintage blue & cream matchday poster', swatch: ['#f2eee5', '#1349c9', '#93c5fd'] },
  { id: 'broadcast-clash', label: 'Broadcast Clash', hint: 'Diagonal TV sports split', swatch: ['#0b1224', '#e11d48', '#facc15'] },
  { id: 'neon-turf', label: 'Neon Turf', hint: 'Floodlit night box cricket', swatch: ['#061a12', '#16a34a', '#d9f900'] },
  { id: 'royal-gold', label: 'Royal Gold', hint: 'Tournament final crest', swatch: ['#0c1222', '#1e3a8a', '#f59e0b'] },
  { id: 'minimal-live', label: 'Clean Live', hint: 'Bold mobile-readable split', swatch: ['#111827', '#2563eb', '#ef4444'] },
];

const W = 1280;
const H = 720;
const DISPLAY_FONT = '"Anton", "Barlow Condensed", "Impact", "Arial Black", sans-serif';
const SERIF_FONT = '"Playfair Display", "Georgia", "Times New Roman", serif';
const BODY_FONT = '"Figtree", "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';

interface ThumbFields {
  teamA: string;
  teamB: string;
  badge: string;
  subtitle: string;
  tagline: string;
  venueDate: string;
  showLive: boolean;
  bgOpacity: number;
}

function parseMatchTeams(rawTitle: string): { teamA: string; teamB: string } {
  const clean = (rawTitle || '').trim();
  if (!clean) return { teamA: 'TEAM A', teamB: 'TEAM B' };
  const parts = clean.split(/\s+(?:vs\.?|v\/s|v)\s+/i);
  if (parts.length >= 2) {
    return {
      teamA: parts[0].trim().slice(0, 18).toUpperCase() || 'TEAM A',
      teamB: parts.slice(1).join(' ').replace(/\s*[-|·].*$/, '').trim().slice(0, 18).toUpperCase() || 'TEAM B',
    };
  }
  return { teamA: clean.slice(0, 16).toUpperCase(), teamB: 'LIVE XI' };
}

function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  startSize: number,
  minSize: number,
  font: string,
  weight = '900',
  italic = false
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

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawCoverImage(ctx: CanvasRenderingContext2D, img: HTMLImageElement, alpha: number) {
  ctx.save();
  ctx.globalAlpha = Math.max(0.05, Math.min(1, alpha));
  const imgRatio = img.width / img.height;
  const canvasRatio = W / H;
  let dw = W;
  let dh = H;
  let dx = 0;
  let dy = 0;
  if (imgRatio > canvasRatio) {
    dh = H;
    dw = H * imgRatio;
    dx = (W - dw) / 2;
  } else {
    dw = W;
    dh = W / imgRatio;
    dy = (H - dh) / 2;
  }
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.restore();
}

function drawPaperGrain(ctx: CanvasRenderingContext2D) {
  ctx.save();
  // Subtle deterministic speckle for authentic vintage poster print feel
  ctx.fillStyle = 'rgba(19, 41, 84, 0.035)';
  for (let i = 0; i < 650; i++) {
    const x = (i * 197 + 43) % W;
    const y = (i * 313 + 71) % H;
    const s = (i % 3 === 0) ? 2.2 : 1.2;
    ctx.fillRect(x, y, s, s);
  }
  ctx.restore();
}

function drawCricketHelmet(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  flipX: boolean,
  color: string,
  paperColor: string
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(flipX ? -scale : scale, scale);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 4.5;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Dome shell
  ctx.beginPath();
  ctx.arc(0, -18, 72, Math.PI * 0.96, Math.PI * 2.08);
  ctx.lineTo(80, 12);
  ctx.quadraticCurveTo(60, 26, 20, 20);
  ctx.lineTo(-56, 22);
  ctx.quadraticCurveTo(-78, 8, -72, -18);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.stroke();

  // Cream highlight band on shell
  ctx.beginPath();
  ctx.arc(-8, -22, 52, Math.PI * 1.12, Math.PI * 1.62);
  ctx.strokeStyle = paperColor;
  ctx.lineWidth = 6;
  ctx.stroke();

  // Peak visor
  ctx.beginPath();
  ctx.moveTo(46, -2);
  ctx.quadraticCurveTo(96, -2, 118, 12);
  ctx.quadraticCurveTo(92, 24, 34, 16);
  ctx.closePath();
  ctx.fillStyle = paperColor;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = color;
  ctx.stroke();

  // Ear flap
  ctx.beginPath();
  ctx.moveTo(-42, 4);
  ctx.lineTo(-14, 4);
  ctx.lineTo(-6, 54);
  ctx.quadraticCurveTo(-24, 62, -46, 50);
  ctx.closePath();
  ctx.fillStyle = paperColor;
  ctx.fill();
  ctx.stroke();

  // Face grill bars
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  for (let i = 0; i < 4; i++) {
    const gy = 18 + i * 14;
    ctx.beginPath();
    ctx.moveTo(10, gy);
    ctx.quadraticCurveTo(68, gy + 12, 92 - i * 4, gy - 4);
    ctx.stroke();
  }
  // Vertical grill supports
  ctx.beginPath();
  ctx.moveTo(32, 14);
  ctx.lineTo(36, 62);
  ctx.moveTo(64, 16);
  ctx.lineTo(62, 58);
  ctx.stroke();
  // Chin guard rim
  ctx.beginPath();
  ctx.moveTo(-8, 52);
  ctx.quadraticCurveTo(38, 72, 82, 52);
  ctx.lineWidth = 5;
  ctx.stroke();

  ctx.restore();
}

function drawFlyingBail(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  scale: number,
  color: string,
  paperColor: string
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  ctx.fillStyle = paperColor;
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;

  // Body
  drawRoundedRect(ctx, -46, -11, 92, 22, 10);
  ctx.fill();
  ctx.stroke();
  // Turned rings
  ctx.beginPath();
  ctx.moveTo(-26, -10);
  ctx.lineTo(-26, 10);
  ctx.moveTo(-12, -11);
  ctx.lineTo(-12, 11);
  ctx.moveTo(12, -11);
  ctx.lineTo(12, 11);
  ctx.moveTo(26, -10);
  ctx.lineTo(26, 10);
  ctx.stroke();
  // Side pegs
  ctx.fillStyle = color;
  ctx.fillRect(-58, -5, 13, 10);
  ctx.fillRect(45, -5, 13, 10);
  ctx.restore();
}

function drawStumpsAndBall(
  ctx: CanvasRenderingContext2D,
  cx: number,
  bottomY: number,
  color: string,
  paperColor: string,
  ballAccent?: string
) {
  ctx.save();

  // Vintage stadium tiers behind stumps
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.2;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, bottomY + 260, 560, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, bottomY + 260, 520, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();
  for (let i = -5; i <= 5; i++) {
    const a = Math.PI * 1.5 + i * 0.1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 518, bottomY + 260 + Math.sin(a) * 518);
    ctx.lineTo(cx + Math.cos(a) * 562, bottomY + 260 + Math.sin(a) * 562);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // 3 stumps (slightly fanned for drama)
  const stumps = [
    { x: cx - 102, y: bottomY - 196, angle: -0.075 },
    { x: cx, y: bottomY - 212, angle: 0 },
    { x: cx + 102, y: bottomY - 194, angle: 0.085 },
  ];
  for (const s of stumps) {
    ctx.save();
    ctx.translate(s.x, bottomY);
    ctx.rotate(s.angle);
    ctx.fillStyle = color;
    ctx.strokeStyle = paperColor;
    ctx.lineWidth = 4;
    drawRoundedRect(ctx, -18, -(bottomY - s.y), 36, bottomY - s.y + 30, 8);
    ctx.fill();
    ctx.stroke();
    // Stump groove highlight
    ctx.fillStyle = paperColor;
    ctx.globalAlpha = 0.32;
    ctx.fillRect(-10, -(bottomY - s.y) + 28, 6, 130);
    ctx.globalAlpha = 1;
    // Top cap ring
    ctx.fillStyle = paperColor;
    ctx.beginPath();
    ctx.ellipse(0, -(bottomY - s.y) + 8, 16, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }

  // Cricket ball in foreground with stitched seam
  const ballY = bottomY - 82;
  const r = 46;
  ctx.save();
  ctx.translate(cx, ballY);
  // Subtle halo ring so ball pops cleanly against middle stump
  ctx.beginPath();
  ctx.arc(0, 0, r + 5, 0, Math.PI * 2);
  ctx.fillStyle = paperColor;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = ballAccent || paperColor;
  ctx.fill();
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = color;
  ctx.stroke();

  // Curved stitched seam
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.arc(14, 0, 42, Math.PI * 0.62, Math.PI * 1.38);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(24, 0, 42, Math.PI * 0.62, Math.PI * 1.38);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  ctx.restore();
}

function drawArchedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  font: string,
  color: string,
  archDrop: number
) {
  const chars = [...text];
  if (!chars.length) return;
  ctx.save();
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const widths = chars.map((c) => ctx.measureText(c).width + 2);
  const totalW = widths.reduce((a, b) => a + b, 0);
  let cursor = -totalW / 2;

  for (let i = 0; i < chars.length; i++) {
    const w = widths[i];
    const mid = cursor + w / 2;
    const norm = totalW > 0 ? mid / (totalW / 2) : 0; // -1..1
    const dy = norm * norm * archDrop;
    const angle = norm * 0.14 * (archDrop / 32);
    ctx.save();
    ctx.translate(cx + mid, cy + dy);
    ctx.rotate(angle);
    ctx.fillText(chars[i], 0, 0);
    ctx.restore();
    cursor += w;
  }
  ctx.restore();
}

function drawLiveBadge(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.save();
  drawRoundedRect(ctx, x, y, 126, 44, 10);
  ctx.fillStyle = '#e11d48';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x + 28, y + 22, 8, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 22px ${BODY_FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('LIVE', x + 46, y + 23);
  ctx.restore();
}

function renderThumbnail(
  ctx: CanvasRenderingContext2D,
  tpl: YtThumbTemplate,
  palette: Palette,
  f: ThumbFields,
  bgImg: HTMLImageElement | null
) {
  const teamA = (f.teamA || 'TEAM A').trim().toUpperCase();
  const teamB = (f.teamB || 'TEAM B').trim().toUpperCase();
  const badge = (f.badge || '').trim().toUpperCase();
  const subtitle = (f.subtitle || '').trim().toUpperCase();
  const tagline = (f.tagline || '').trim().toUpperCase();
  const venueDate = (f.venueDate || '').trim().toUpperCase();

  ctx.clearRect(0, 0, W, H);

  if (tpl === 'retro-poster') {
    const paper = palette.paper || '#f2eee5';
    const ink = palette.ink || '#1349c9';
    const accent = palette.accent || '#1e40af';

    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, W, H);
    if (bgImg) {
      drawCoverImage(ctx, bgImg, Math.min(0.28, f.bgOpacity));
      ctx.fillStyle = 'rgba(242, 238, 229, 0.55)';
      ctx.fillRect(0, 0, W, H);
    }
    drawPaperGrain(ctx);

    // Corner cricket helmets
    drawCricketHelmet(ctx, 130, 88, 1.05, false, ink, paper);
    drawCricketHelmet(ctx, W - 130, 88, 1.05, true, ink, paper);

    // Flying bails flanking center message
    drawFlyingBail(ctx, 215, 438, -0.52, 1.05, ink, paper);
    drawFlyingBail(ctx, W - 215, 438, 0.52, 1.05, ink, paper);

    // Top badge strip
    if (badge) {
      ctx.fillStyle = ink;
      ctx.font = `800 22px ${BODY_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badge, W / 2, 74);
      ctx.fillRect(W / 2 - 140, 96, 280, 2.5);
    }

    if (f.showLive) {
      drawLiveBadge(ctx, W / 2 - 63, badge ? 112 : 66);
    }

    // Center arched TEAM A vs TEAM B
    const vsLine = `${teamA}  vs  ${teamB}`;
    const mainSize = fitText(ctx, vsLine, 980, 124, 52, DISPLAY_FONT, '900');
    drawArchedText(ctx, vsLine, W / 2, 268, `900 ${mainSize}px ${DISPLAY_FONT}`, ink, 34);

    // Subtitle: ON THE BIG SCREEN
    if (subtitle) {
      const subSize = fitText(ctx, subtitle, 760, 46, 24, SERIF_FONT, '900');
      ctx.fillStyle = ink;
      ctx.font = `900 ${subSize}px ${SERIF_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(subtitle, W / 2, 368);
    }

    // Tagline / venue line
    if (tagline || venueDate) {
      ctx.fillStyle = accent === ink ? ink : ink;
      ctx.font = `800 24px ${BODY_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tagline || venueDate, W / 2, 428);
      if (tagline && venueDate) {
        ctx.font = `700 18px ${BODY_FONT}`;
        ctx.globalAlpha = 0.85;
        ctx.fillText(venueDate, W / 2, 458);
        ctx.globalAlpha = 1;
      }
    }

    // Bottom stumps + stitched ball + stadium curve
    drawStumpsAndBall(ctx, W / 2, H + 6, ink, paper);

    // Double vintage border
    ctx.strokeStyle = ink;
    ctx.globalAlpha = 0.25;
    ctx.lineWidth = 4;
    ctx.strokeRect(18, 18, W - 36, H - 36);
    ctx.globalAlpha = 1;
    return;
  }

  if (tpl === 'broadcast-clash') {
    const primary = palette.primary || '#e11d48';
    const secondary = palette.secondary || '#0b1224';
    const accent = palette.accent || '#facc15';

    // Base dark navy
    const bgGrad = ctx.createLinearGradient(0, 0, W, H);
    bgGrad.addColorStop(0, secondary);
    bgGrad.addColorStop(1, '#04070f');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Diagonal team clash slash
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(W * 0.56, 0);
    ctx.lineTo(W, 0);
    ctx.lineTo(W, H);
    ctx.lineTo(W * 0.44, H);
    ctx.closePath();
    ctx.fillStyle = primary;
    ctx.fill();
    ctx.restore();

    if (bgImg) {
      drawCoverImage(ctx, bgImg, f.bgOpacity);
      ctx.fillStyle = 'rgba(5, 8, 18, 0.58)';
      ctx.fillRect(0, 0, W, H);
    }

    // Crisp diagonal divider beam
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(W * 0.56, 0);
    ctx.lineTo(W * 0.44, H);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.restore();

    // Top bar badges
    if (f.showLive) drawLiveBadge(ctx, 48, 42);
    if (badge) {
      ctx.font = `800 22px ${BODY_FONT}`;
      const bw = ctx.measureText(badge).width + 44;
      drawRoundedRect(ctx, W - 48 - bw, 42, bw, 44, 10);
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badge, W - 48 - bw / 2, 65);
    }

    // Left Team A
    const szA = fitText(ctx, teamA, 480, 118, 46, DISPLAY_FONT, '900', true);
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.font = `italic 900 ${szA}px ${DISPLAY_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 18;
    ctx.fillText(teamA, W * 0.25, H * 0.46);
    ctx.restore();

    // Right Team B
    const szB = fitText(ctx, teamB, 480, 118, 46, DISPLAY_FONT, '900', true);
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.font = `italic 900 ${szB}px ${DISPLAY_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 18;
    ctx.fillText(teamB, W * 0.75, H * 0.46);
    ctx.restore();

    // Center VS diamond
    ctx.save();
    ctx.translate(W / 2, H * 0.46);
    ctx.rotate(Math.PI / 4);
    drawRoundedRect(ctx, -46, -46, 92, 92, 16);
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = secondary;
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#090d16';
    ctx.font = `900 44px ${DISPLAY_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('VS', W / 2, H * 0.46 + 2);

    // Bottom info banner
    ctx.fillStyle = 'rgba(4, 7, 15, 0.86)';
    ctx.fillRect(0, H - 118, W, 118);
    ctx.fillStyle = accent;
    ctx.fillRect(0, H - 118, W, 4);
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 32px ${BODY_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(subtitle || tagline || 'WATCH LIVE BALL BY BALL', W / 2, H - 72);
    if (venueDate || (subtitle && tagline)) {
      ctx.fillStyle = accent;
      ctx.font = `700 22px ${BODY_FONT}`;
      ctx.fillText(venueDate || tagline, W / 2, H - 34);
    }
    return;
  }

  if (tpl === 'neon-turf') {
    const primary = palette.primary || '#16a34a';
    const secondary = palette.secondary || '#051710';
    const accent = palette.accent || '#d9f900';

    const rad = ctx.createRadialGradient(W / 2, H * 0.35, 80, W / 2, H / 2, W * 0.72);
    rad.addColorStop(0, primary);
    rad.addColorStop(0.55, '#0b3020');
    rad.addColorStop(1, secondary);
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, W, H);

    if (bgImg) {
      drawCoverImage(ctx, bgImg, f.bgOpacity);
      ctx.fillStyle = 'rgba(5, 23, 16, 0.62)';
      ctx.fillRect(0, 0, W, H);
    }

    // Subtle pitch grid lines
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 3;
    ctx.strokeRect(42, 42, W - 84, H - 84);
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, 220, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    if (f.showLive) drawLiveBadge(ctx, 72, 68);
    if (badge) {
      ctx.fillStyle = accent;
      ctx.font = `900 24px ${BODY_FONT}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(badge, W - 72, 90);
    }

    // Stacked matchup headline
    const sA = fitText(ctx, teamA, 1020, 128, 56, DISPLAY_FONT, '900');
    const sB = fitText(ctx, teamB, 1020, 128, 56, DISPLAY_FONT, '900');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${sA}px ${DISPLAY_FONT}`;
    ctx.fillText(teamA, W / 2, 240);

    ctx.fillStyle = accent;
    ctx.font = `900 44px ${DISPLAY_FONT}`;
    ctx.fillText('— VS —', W / 2, 336);

    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${sB}px ${DISPLAY_FONT}`;
    ctx.fillText(teamB, W / 2, 434);

    // Bottom pill strip
    const foot = [subtitle || tagline, venueDate].filter(Boolean).join('  •  ') || 'NIGHT TURF LIVE';
    ctx.font = `800 26px ${BODY_FONT}`;
    const fw = Math.min(1080, ctx.measureText(foot).width + 64);
    drawRoundedRect(ctx, W / 2 - fw / 2, 548, fw, 64, 32);
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.fillStyle = '#071911';
    ctx.fillText(foot, W / 2, 581);
    return;
  }

  if (tpl === 'royal-gold') {
    const primary = palette.primary || '#1e3a8a';
    const secondary = palette.secondary || '#090e1c';
    const accent = palette.accent || '#f59e0b';

    const g = ctx.createRadialGradient(W / 2, H * 0.25, 60, W / 2, H / 2, W * 0.72);
    g.addColorStop(0, primary);
    g.addColorStop(1, secondary);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    if (bgImg) {
      drawCoverImage(ctx, bgImg, f.bgOpacity);
      ctx.fillStyle = 'rgba(9, 14, 28, 0.68)';
      ctx.fillRect(0, 0, W, H);
    }

    // Double gold frame
    ctx.strokeStyle = accent;
    ctx.lineWidth = 6;
    ctx.strokeRect(28, 28, W - 56, H - 56);
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.6;
    ctx.strokeRect(42, 42, W - 84, H - 84);
    ctx.globalAlpha = 1;

    // Top crown/badge
    if (f.showLive) drawLiveBadge(ctx, 68, 66);
    if (badge) {
      ctx.fillStyle = accent;
      ctx.font = `900 26px ${SERIF_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badge, W / 2, 118);
    }

    const sz = fitText(ctx, `${teamA}  VS  ${teamB}`, 1080, 122, 46, DISPLAY_FONT, '900');
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${sz}px ${DISPLAY_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(245,158,11,0.35)';
    ctx.shadowBlur = 24;
    ctx.fillText(`${teamA}  VS  ${teamB}`, W / 2, 330);
    ctx.shadowBlur = 0;

    // Gold ornament rule
    ctx.fillStyle = accent;
    ctx.fillRect(W / 2 - 220, 420, 440, 4);

    if (subtitle) {
      ctx.fillStyle = accent;
      ctx.font = `800 34px ${SERIF_FONT}`;
      ctx.fillText(subtitle, W / 2, 476);
    }

    if (tagline || venueDate) {
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.font = `700 24px ${BODY_FONT}`;
      ctx.fillText([tagline, venueDate].filter(Boolean).join('  ·  '), W / 2, 560);
    }
    return;
  }

  // minimal-live
  {
    const primary = palette.primary || '#2563eb';
    const secondary = palette.secondary || '#0f172a';
    const accent = palette.accent || '#ef4444';

    ctx.fillStyle = secondary;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = primary;
    ctx.fillRect(0, 0, 28, H);
    ctx.fillRect(0, H - 14, W, 14);

    if (bgImg) {
      drawCoverImage(ctx, bgImg, f.bgOpacity);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.fillRect(0, 0, W, H);
    }

    // Subtle right decorative cricket ball silhouette
    ctx.save();
    ctx.globalAlpha = 0.08;
    ctx.beginPath();
    ctx.arc(W - 110, H / 2, 260, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();

    if (f.showLive) drawLiveBadge(ctx, 84, 72);
    if (badge) {
      ctx.fillStyle = accent;
      ctx.font = `800 24px ${BODY_FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(badge, f.showLive ? 232 : 84, 95);
    }

    const sA = fitText(ctx, teamA, 1080, 148, 56, DISPLAY_FONT, '900');
    const sB = fitText(ctx, teamB, 1080, 148, 56, DISPLAY_FONT, '900');
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${sA}px ${DISPLAY_FONT}`;
    ctx.fillText(teamA, 84, 248);

    ctx.fillStyle = '#60a5fa';
    ctx.font = `900 48px ${DISPLAY_FONT}`;
    ctx.fillText('VS', 84, 344);

    ctx.fillStyle = '#f8fafc';
    ctx.font = `900 ${sB}px ${DISPLAY_FONT}`;
    ctx.fillText(teamB, 84, 444);

    if (subtitle || tagline || venueDate) {
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.font = `700 28px ${BODY_FONT}`;
      ctx.fillText(
        [subtitle, tagline, venueDate].filter(Boolean).join('  ·  '),
        84,
        610
      );
    }
  }
}

export interface YouTubeThumbnailDesignerProps {
  defaultTitle?: string;
  busy?: boolean;
  onUseThumbnail: (blob: Blob, filename: string) => Promise<void> | void;
}

export default function YouTubeThumbnailDesigner({
  defaultTitle = '',
  busy = false,
  onUseThumbnail,
}: YouTubeThumbnailDesignerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgImgRef = useRef<HTMLImageElement | null>(null);
  const lastAutoTitleRef = useRef<string>('');

  const [template, setTemplate] = useState<YtThumbTemplate>('retro-poster');
  const [paletteId, setPaletteId] = useState<string>('default');
  const [fields, setFields] = useState<ThumbFields>(() => {
    const parsed = parseMatchTeams(defaultTitle);
    return {
      teamA: parsed.teamA,
      teamB: parsed.teamB,
      badge: 'LOCAL LEAGUE · LIVE',
      subtitle: 'ON THE BIG SCREEN',
      tagline: 'LIVE SCORE & STREAM ON GULLYCAST',
      venueDate: '',
      showLive: true,
      bgOpacity: 0.45,
    };
  });
  const [hasBgPhoto, setHasBgPhoto] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [feedback, setFeedback] = useState('');

  // Auto-sync Team A / Team B when the admin picks a different match
  useEffect(() => {
    if (!defaultTitle || defaultTitle === lastAutoTitleRef.current) return;
    lastAutoTitleRef.current = defaultTitle;
    const parsed = parseMatchTeams(defaultTitle);
    setFields((prev) => ({ ...prev, teamA: parsed.teamA, teamB: parsed.teamB }));
  }, [defaultTitle]);

  const palette = useMemo(
    () => PALETTES.find((p) => p.id === paletteId) || PALETTES[0],
    [paletteId]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let raf = 0;
    raf = requestAnimationFrame(() => {
      renderThumbnail(ctx, template, palette, fields, bgImgRef.current);
    });
    return () => cancelAnimationFrame(raf);
  }, [template, palette, fields, hasBgPhoto]);

  function handleBgFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        bgImgRef.current = img;
        setHasBgPhoto(true);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  }

  function clearBgPhoto() {
    bgImgRef.current = null;
    setHasBgPhoto(false);
  }

  async function handleUseOnGoLive() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setExporting(true);
    setFeedback('');
    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9)
      );
      if (!blob) {
        setFeedback('Could not generate thumbnail image.');
        return;
      }
      const slug = `${fields.teamA}-${fields.teamB}`
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'match-thumbnail';
      await onUseThumbnail(blob, `${slug}.jpg`);
      setFeedback('Thumbnail saved for Go Live!');
    } catch {
      setFeedback('Failed to apply thumbnail.');
    } finally {
      setExporting(false);
    }
  }

  async function handleDownload() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setFeedback('');
    const slug = `${fields.teamA}-${fields.teamB}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'youtube-thumbnail';
    const result = await savePngImage(
      canvas.toDataURL('image/png'),
      `${slug}-1280x720.png`,
      `${fields.teamA} vs ${fields.teamB}`
    );
    if (result === 'downloaded' || result === 'shared') {
      setFeedback(result === 'shared' ? 'Saved via share sheet!' : 'PNG downloaded!');
    } else if (result === 'unsupported') {
      setFeedback('Long-press the preview or use desktop to download.');
    }
  }

  const disabled = busy || exporting;

  return (
    <div className="flex flex-col gap-3">
      {/* Live 1280x720 preview */}
      <div className="overflow-hidden rounded-xl border border-[var(--gc-border)] bg-black shadow-lg">
        <canvas
          ref={canvasRef}
          width={W}
          height={H}
          className="w-full h-auto block aspect-video"
        />
      </div>

      {/* Template selector */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
        {TEMPLATES.map((t) => {
          const active = template === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTemplate(t.id)}
              title={t.hint}
              className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-left transition-colors cursor-pointer ${
                active
                  ? 'border-[var(--gc-ochre)] bg-[var(--gc-ochre-tint)] text-[var(--gc-text)]'
                  : 'border-[var(--gc-border)] bg-[var(--gc-surface)] text-[var(--gc-text-2)] hover:border-[var(--gc-border-strong)]'
              }`}
            >
              <span className="flex shrink-0 -space-x-1">
                {t.swatch.map((c, idx) => (
                  <span
                    key={idx}
                    className="w-2.5 h-2.5 rounded-full border border-black/25"
                    style={{ backgroundColor: c }}
                  />
                ))}
              </span>
              <span className="text-[10.5px] font-semibold truncate">{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Palette row */}
      <div className="flex items-center gap-1.5 flex-wrap">
        <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--gc-text-3)] mr-0.5">
          Colors:
        </span>
        {PALETTES.map((p) => {
          const active = paletteId === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => setPaletteId(p.id)}
              className={`text-[10.5px] px-2 py-1 rounded-md border font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                active
                  ? 'bg-[var(--gc-text)] text-[var(--gc-bg)] border-[var(--gc-text)]'
                  : 'bg-[var(--gc-surface)] text-[var(--gc-text-2)] border-[var(--gc-border)] hover:border-[var(--gc-border-strong)]'
              }`}
            >
              {p.primary && (
                <span
                  className="w-2.5 h-2.5 rounded-full border border-white/30"
                  style={{ background: `linear-gradient(135deg, ${p.primary}, ${p.accent})` }}
                />
              )}
              <span>{p.name}</span>
            </button>
          );
        })}
      </div>

      {/* Editable fields */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <input
          value={fields.teamA}
          onChange={(e) => setFields((s) => ({ ...s, teamA: e.target.value }))}
          placeholder="Team A (e.g. IND)"
          maxLength={22}
          className="min-h-[36px] rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] px-2.5 text-xs text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)]"
        />
        <input
          value={fields.teamB}
          onChange={(e) => setFields((s) => ({ ...s, teamB: e.target.value }))}
          placeholder="Team B (e.g. PAK)"
          maxLength={22}
          className="min-h-[36px] rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] px-2.5 text-xs text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)]"
        />
        <input
          value={fields.badge}
          onChange={(e) => setFields((s) => ({ ...s, badge: e.target.value }))}
          placeholder="Top Badge (e.g. FINAL · 8 OV)"
          maxLength={32}
          className="min-h-[36px] rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] px-2.5 text-xs text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)]"
        />
        <input
          value={fields.subtitle}
          onChange={(e) => setFields((s) => ({ ...s, subtitle: e.target.value }))}
          placeholder="Subtitle (e.g. ON THE BIG SCREEN)"
          maxLength={38}
          className="min-h-[36px] rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] px-2.5 text-xs text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)]"
        />
        <input
          value={fields.tagline}
          onChange={(e) => setFields((s) => ({ ...s, tagline: e.target.value }))}
          placeholder="Bottom Tagline"
          maxLength={48}
          className="min-h-[36px] rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] px-2.5 text-xs text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)]"
        />
        <input
          value={fields.venueDate}
          onChange={(e) => setFields((s) => ({ ...s, venueDate: e.target.value }))}
          placeholder="Venue / Time (optional)"
          maxLength={42}
          className="min-h-[36px] rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] px-2.5 text-xs text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)]"
        />
      </div>

      {/* Background photo + LIVE toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2 flex-wrap">
          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] font-semibold cursor-pointer">
            <span>{hasBgPhoto ? 'Change BG Photo' : '+ Add BG Photo'}</span>
            <input type="file" accept="image/*" className="sr-only" onChange={handleBgFile} />
          </label>
          {hasBgPhoto && (
            <>
              <input
                type="range"
                min={0.15}
                max={0.9}
                step={0.05}
                value={fields.bgOpacity}
                onChange={(e) => setFields((s) => ({ ...s, bgOpacity: Number(e.target.value) }))}
                aria-label="Background photo opacity"
                className="w-20 accent-[var(--gc-ochre)]"
              />
              <button
                type="button"
                onClick={clearBgPhoto}
                className="text-[var(--gc-live-ink)] hover:underline font-semibold cursor-pointer"
              >
                Remove BG
              </button>
            </>
          )}
        </div>
        <label className="flex items-center gap-1.5 font-semibold text-[var(--gc-text-2)] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={fields.showLive}
            onChange={(e) => setFields((s) => ({ ...s, showLive: e.target.checked }))}
            className="w-3.5 h-3.5 accent-[var(--gc-live)]"
          />
          Show LIVE badge
        </label>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={handleUseOnGoLive}
          className="flex-1 min-w-[160px] py-2 px-3 rounded-lg bg-[var(--gc-ochre)] hover:brightness-105 text-[#0d111f] text-xs font-bold transition-all disabled:opacity-50 cursor-pointer"
        >
          {disabled ? 'Saving Thumbnail…' : 'Use for Go Live'}
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={handleDownload}
          className="py-2 px-3 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] hover:border-[var(--gc-border-strong)] text-[var(--gc-text)] text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
        >
          Download PNG
        </button>
      </div>

      {feedback && (
        <p className="text-[11px] font-medium text-[var(--gc-green-ink)]">{feedback}</p>
      )}
    </div>
  );
}
