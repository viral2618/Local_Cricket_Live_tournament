import { drawRankTierCrestOnCanvas, getPlayerRankTier, type RankTierInfo } from './playerBadges';

export type CareerCardStyle =
  | 'statcard'
  | 'wrapped-obsidian'
  | 'wrapped-cosmic'
  | 'wrapped-halo'
  | 'wrapped-noir'
  | 'wrapped-phantom'
  | 'solar-eclipse'
  | 'podium'
  | 'potm'
  | 'oneofkind'
  | 'notorious';

export type CardPhotoMode = 'no-photo' | 'photo' | 'any';

export interface CardTemplateMeta {
  id: CareerCardStyle;
  label: string;
  priceInr: number;
  tagline: string;
  premium: boolean;
  photoMode: CardPhotoMode;
}

export const CARD_TEMPLATES: CardTemplateMeta[] = [
  { id: 'statcard', label: 'Pro Stat', priceInr: 0, tagline: 'Studio Grade', premium: false, photoMode: 'any' },
  { id: 'wrapped-obsidian', label: 'Obsidian Wrap', priceInr: 0, tagline: 'No-Pic Dark Spine', premium: false, photoMode: 'no-photo' },
  { id: 'wrapped-cosmic', label: 'Cosmic Wrap', priceInr: 0, tagline: 'No-Pic Indigo Spine', premium: false, photoMode: 'no-photo' },
  { id: 'wrapped-halo', label: 'Stardust Halo', priceInr: 0, tagline: 'Photo Chrome Ring', premium: false, photoMode: 'photo' },
  { id: 'wrapped-noir', label: 'Noir Chrome', priceInr: 0, tagline: 'Photo Jet Black', premium: false, photoMode: 'photo' },
  { id: 'wrapped-phantom', label: 'Phantom Chrome', priceInr: 0, tagline: 'Photo Mask Spec', premium: false, photoMode: 'photo' },
  { id: 'solar-eclipse', label: 'Solar Eclipse', priceInr: 0, tagline: 'Career Corona', premium: false, photoMode: 'no-photo' },
  { id: 'podium', label: 'Podium', priceInr: 10, tagline: 'Broadcast Halftone', premium: true, photoMode: 'any' },
  { id: 'potm', label: 'Spotlight', priceInr: 10, tagline: 'Poster Ribbon', premium: true, photoMode: 'any' },
  { id: 'oneofkind', label: 'One Of A Kind', priceInr: 20, tagline: '1-of-1 Collector', premium: true, photoMode: 'any' },
  { id: 'notorious', label: 'Notorious', priceInr: 50, tagline: 'Newsprint Legend', premium: true, photoMode: 'any' },
];

export interface CareerCardPlayer {
  name: string;
  city: string;
  matches: number;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  wickets: number;
  strikeRate: number;
  economy: number;
  bestScore: number;
  impactScore: number;
  claimed?: boolean;
  claimStatus?: 'unclaimed' | 'pending' | 'verified';
  rank?: number;
  teamName?: string | null;
}

export interface CareerCardRenderOptions {
  style?: CareerCardStyle;
  photoUrl?: string | null;
  rank?: number;
  statLabel?: string;
  statValue?: string;
  originUrl?: string;
  customTitle?: string;
  customQuote?: string;
  lockedPreview?: boolean;
  priceInr?: number;
}

function normalizeCardStat(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function sanitizeCardPlayer(raw: CareerCardPlayer): CareerCardPlayer {
  return {
    ...raw,
    name: String(raw?.name || '').trim() || 'Player',
    city: String(raw?.city || '').trim() || 'Local Ground',
    matches: Math.round(normalizeCardStat(raw?.matches)),
    runs: Math.round(normalizeCardStat(raw?.runs)),
    balls: Math.round(normalizeCardStat(raw?.balls)),
    fours: Math.round(normalizeCardStat(raw?.fours)),
    sixes: Math.round(normalizeCardStat(raw?.sixes)),
    wickets: Math.round(normalizeCardStat(raw?.wickets)),
    strikeRate: normalizeCardStat(raw?.strikeRate),
    economy: normalizeCardStat(raw?.economy),
    bestScore: Math.round(normalizeCardStat(raw?.bestScore)),
    impactScore: Math.round(normalizeCardStat(raw?.impactScore)),
    rank: raw?.rank && Number.isFinite(raw.rank) && raw.rank > 0 ? Math.floor(raw.rank) : undefined,
  };
}

/** Computes a balanced 50–99 FIFA/IPL-style Overall Rating from real turf cricket stats. */
export function computePlayerOvr(player: CareerCardPlayer): number {
  const p = sanitizeCardPlayer(player);
  const matches = Math.max(1, p.matches || 1);
  const runsPerMatch = p.runs / matches;
  const wktsPerMatch = p.wickets / matches;
  const sixesPerMatch = p.sixes / matches;
  const srBonus = p.balls >= 6 ? Math.min(12, Math.max(0, (p.strikeRate - 95) / 8)) : 0;
  const econBonus =
    p.economy > 0
      ? Math.min(10, Math.max(-4, (9.5 - p.economy) * 1.8))
      : 0;
  const raw =
    54 +
    Math.min(20, runsPerMatch * 0.62) +
    Math.min(16, wktsPerMatch * 6.5) +
    Math.min(7, sixesPerMatch * 2.2) +
    srBonus +
    econBonus +
    Math.min(5, Math.sqrt(Math.max(0, Number(player.impactScore) || 0)) * 0.28);
  return Math.max(50, Math.min(99, Math.round(raw)));
}

export function getPlayerRoleTitle(player: CareerCardPlayer): string {
  const runs = Number(player.runs) || 0;
  const wkts = Number(player.wickets) || 0;
  const sixes = Number(player.sixes) || 0;
  const sr = Number(player.strikeRate) || 0;
  if (runs >= 35 && wkts >= 2) return 'All-Rounder';
  if (sixes >= 4) return 'Six Machine';
  if (wkts >= 3 && runs < 60) return 'Strike Bowler';
  if (sr >= 145 && runs >= 20) return 'Power Hitter';
  if (runs >= 30) return 'Run Machine';
  if (wkts >= 1) return 'Wicket Taker';
  return 'Turf Star';
}

const DISPLAY_FONT = '"Anton", "Barlow Condensed", "Impact", "Arial Black", sans-serif';
const BODY_FONT = '"Plus Jakarta Sans", "DM Sans", system-ui, -apple-system, sans-serif';
const SERIF_FONT = 'Georgia, "Times New Roman", serif';

interface RankTheme {
  primary: string;
  deep: string;
  bar3: [string, string, string];
  textOnAccent: string;
}

function getRankTheme(rank?: number): RankTheme {
  if (rank === 1) {
    return { primary: '#00D2B2', deep: '#024E45', bar3: ['#00D2B2', '#0A1926', '#F3C53A'], textOnAccent: '#031917' };
  }
  if (rank === 2) {
    return { primary: '#00C2D1', deep: '#054454', bar3: ['#00C2D1', '#0B1A2A', '#E2E8F0'], textOnAccent: '#041920' };
  }
  if (rank === 3) {
    return { primary: '#E8002D', deep: '#4E0414', bar3: ['#E8002D', '#101018', '#FACC15'], textOnAccent: '#FFFFFF' };
  }
  if (rank === 4) {
    return { primary: '#FF8000', deep: '#522600', bar3: ['#FF8000', '#121826', '#38BDF8'], textOnAccent: '#140A00' };
  }
  if (rank === 5) {
    return { primary: '#4755FF', deep: '#171C66', bar3: ['#4755FF', '#0E1226', '#E11D48'], textOnAccent: '#FFFFFF' };
  }
  return { primary: '#2563EB', deep: '#0C2054', bar3: ['#2563EB', '#0E172A', '#F3C53A'], textOnAccent: '#FFFFFF' };
}

function splitName(fullName: string): { first: string; last: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { first: '', last: 'PLAYER' };
  if (parts.length === 1) return { first: '', last: parts[0].toUpperCase() };
  return {
    first: parts.slice(0, -1).join(' '),
    last: parts[parts.length - 1].toUpperCase(),
  };
}

function getInitials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => s[0].toUpperCase())
      .join('') || 'GC'
  );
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

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width <= maxWidth) {
      cur = test;
    } else {
      if (cur) lines.push(cur);
      cur = w;
      if (lines.length >= maxLines) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  return lines;
}

function drawRoundedBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.closePath();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  focusY = 0.22
) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;
  const scale = Math.max(w / iw, h / ih);
  const sw = w / scale;
  const sh = h / scale;
  const sx = (iw - sw) / 2;
  const sy = Math.max(0, Math.min(ih - sh, (ih - sh) * focusY));
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function drawOvrPill(
  ctx: CanvasRenderingContext2D,
  ovr: number,
  x: number,
  y: number,
  bg: string,
  fg: string,
  border?: string
) {
  ctx.save();
  drawRoundedBox(ctx, x, y, 128, 62, 16);
  ctx.fillStyle = bg;
  ctx.fill();
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.fillStyle = fg;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `800 18px ${BODY_FONT}`;
  ctx.fillText('OVR', x + 16, y + 32);
  ctx.font = `900 36px ${DISPLAY_FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText(String(ovr), x + 112, y + 33);
  ctx.restore();
}

function drawSilhouetteAvatar(
  ctx: CanvasRenderingContext2D,
  initials: string,
  x: number,
  y: number,
  w: number,
  h: number,
  accent: string,
  darkBg = true
) {
  const cx = x + w / 2;
  const headR = Math.min(w, h) * 0.165;
  const headY = y + h * 0.31;

  ctx.save();
  ctx.fillStyle = darkBg ? 'rgba(8, 14, 26, 0.72)' : 'rgba(15, 23, 42, 0.85)';
  ctx.beginPath();
  ctx.ellipse(cx, y + h * 0.96, w * 0.42, h * 0.39, 0, Math.PI, Math.PI * 2);
  ctx.lineTo(cx + w * 0.42, y + h);
  ctx.lineTo(cx - w * 0.42, y + h);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = accent;
  ctx.lineWidth = Math.max(5, w * 0.012);
  ctx.beginPath();
  ctx.arc(cx, y + h * 0.57, headR * 0.85, 0.2 * Math.PI, 0.8 * Math.PI);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, headY, headR, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.globalAlpha = 0.92;
  ctx.font = `900 ${Math.round(Math.min(w, h) * 0.17)}px ${DISPLAY_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(initials, cx, y + h * 0.74);
  ctx.restore();
}

function drawHalftoneVertical(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string
) {
  ctx.save();
  ctx.fillStyle = color;
  const step = 18;
  for (let py = y + 8; py < y + h; py += step) {
    const t = Math.max(0, Math.min(1, (py - y) / h));
    const r = Math.max(1.2, t * 7.2);
    for (let px = x + 8; px < x + w; px += step) {
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawSparkle(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, fill = '#FFFDF7') {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.quadraticCurveTo(cx, cy, cx + r, cy);
  ctx.quadraticCurveTo(cx, cy, cx, cy + r);
  ctx.quadraticCurveTo(cx, cy, cx - r, cy);
  ctx.quadraticCurveTo(cx, cy, cx, cy - r);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = '#181C24';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
}

function drawLockedWatermark(ctx: CanvasRenderingContext2D, W: number, H: number, priceInr: number) {
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(-0.42);
  const label = `GULLYCAST LOCKED PREVIEW · ₹${priceInr} TO UNLOCK`;
  ctx.font = `900 28px ${BODY_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let y = -H; y <= H; y += 165) {
    for (let x = -W; x <= W; x += 620) {
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillText(label, x + 2, y + 2);
      ctx.fillStyle = 'rgba(255,255,255,0.24)';
      ctx.fillText(label, x, y);
    }
  }
  ctx.restore();
}

function drawPodiumCard(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  player: CareerCardPlayer,
  img: HTMLImageElement | null,
  rank: number,
  statLabel: string,
  statValue: string,
  originUrl: string
) {
  const theme = getRankTheme(rank);
  const { first, last } = splitName(player.name);
  const initials = getInitials(player.name);
  const ovr = computePlayerOvr(player);

  ctx.fillStyle = '#07090D';
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = 'rgba(255,255,255,0.68)';
  ctx.font = `800 26px ${BODY_FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('GULLYCAST  ·  LEADERBOARD CARD', 54, 72);

  ctx.fillStyle = theme.primary;
  ctx.font = `800 24px ${BODY_FONT}`;
  ctx.textAlign = 'right';
  const badge =
    player.claimStatus === 'verified' || player.claimed
      ? 'VERIFIED PLAYER'
      : player.claimStatus === 'pending'
        ? 'PENDING APPROVAL'
        : 'MATCH RECORD';
  ctx.fillText(badge, W - 54, 72);

  const px = 48;
  const py = 104;
  const pw = W - 96;
  const ph = H - 270;

  ctx.save();
  drawRoundedBox(ctx, px, py, pw, ph, 24);
  ctx.clip();

  const grad = ctx.createLinearGradient(px, py, px, py + ph);
  grad.addColorStop(0, '#07090D');
  grad.addColorStop(0.28, theme.deep);
  grad.addColorStop(0.62, theme.primary);
  grad.addColorStop(1, theme.primary);
  ctx.fillStyle = grad;
  ctx.fillRect(px, py, pw, ph);

  drawHalftoneVertical(ctx, px, py, pw, ph * 0.56, theme.primary);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `italic 900 390px ${DISPLAY_FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(String(rank), px + 30, py + 2);

  drawOvrPill(ctx, ovr, px + pw - 160, py + 28, 'rgba(7,9,13,0.85)', '#FFFFFF', theme.primary);

  if (img) {
    ctx.save();
    drawRoundedBox(ctx, px + pw * 0.16, py + 84, pw * 0.68, ph * 0.67, 26);
    ctx.clip();
    drawCoverImage(ctx, img, px + pw * 0.16, py + 84, pw * 0.68, ph * 0.67, 0.2);
    ctx.restore();

    const legFade = ctx.createLinearGradient(0, py + ph * 0.56, 0, py + ph * 0.96);
    legFade.addColorStop(0, 'rgba(0,0,0,0)');
    legFade.addColorStop(0.65, theme.primary);
    legFade.addColorStop(1, theme.primary);
    ctx.fillStyle = legFade;
    ctx.fillRect(px, py + ph * 0.56, pw, ph * 0.44);
  } else {
    drawSilhouetteAvatar(ctx, initials, px + pw * 0.1, py + 110, pw * 0.8, ph * 0.65, '#FFFFFF', true);
    const legFade = ctx.createLinearGradient(0, py + ph * 0.68, 0, py + ph * 0.96);
    legFade.addColorStop(0, 'rgba(0,0,0,0)');
    legFade.addColorStop(1, theme.primary);
    ctx.fillStyle = legFade;
    ctx.fillRect(px, py + ph * 0.68, pw, ph * 0.32);
  }

  const lastSize = fitText(ctx, last, pw - 90, 178, 68, DISPLAY_FONT, '900', true);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.font = `italic 900 ${lastSize}px ${DISPLAY_FONT}`;
  ctx.fillText(last, px + pw / 2 + 6, py + ph - 78);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `italic 900 ${lastSize}px ${DISPLAY_FONT}`;
  ctx.fillText(last, px + pw / 2, py + ph - 84);

  ctx.fillStyle = theme.textOnAccent;
  ctx.font = `800 32px ${BODY_FONT}`;
  ctx.fillText(`${first ? first.toUpperCase() + ' ' : ''}${last}  ·  ${(player.city || 'LOCAL GROUND').toUpperCase()}`, px + pw / 2, py + ph - 32);

  ctx.restore();

  const sy = H - 140;
  const cols = [
    { label: statLabel.toUpperCase(), val: statValue, hi: true },
    { label: 'RUNS', val: String(player.runs) },
    { label: 'SIXES', val: String(player.sixes) },
    { label: 'WKTS', val: String(player.wickets) },
    { label: 'OVR', val: String(ovr) },
  ];
  const cw = (W - 96) / cols.length;
  cols.forEach((c, i) => {
    const cx = 48 + i * cw;
    ctx.fillStyle = c.hi ? theme.primary : '#111621';
    drawRoundedBox(ctx, cx + 4, sy, cw - 8, 92, 12);
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = c.hi ? theme.textOnAccent : 'rgba(255,255,255,0.58)';
    ctx.font = `800 18px ${BODY_FONT}`;
    ctx.fillText(c.label, cx + cw / 2, sy + 30);

    ctx.fillStyle = c.hi ? theme.textOnAccent : '#FFFFFF';
    ctx.font = `900 40px ${DISPLAY_FONT}`;
    ctx.fillText(c.val, cx + cw / 2, sy + 76);
  });

  ctx.fillStyle = 'rgba(255,255,255,0.48)';
  ctx.font = `600 18px ${BODY_FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(`${originUrl.replace(/^https?:\/\//, '')}/leaderboard`, W / 2, H - 18);
}

function drawPotmCard(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  player: CareerCardPlayer,
  img: HTMLImageElement | null,
  rank: number,
  statLabel: string,
  statValue: string,
  originUrl: string
) {
  const theme = getRankTheme(rank);
  const { first, last } = splitName(player.name);
  const fullUpper = (first ? `${first} ${last}` : last).toUpperCase();
  const initials = getInitials(player.name);
  const ovr = computePlayerOvr(player);

  ctx.fillStyle = '#181E2B';
  ctx.fillRect(0, 0, W, H);

  const cx = 64;
  const cy = 64;
  const cw = W - 128;
  const ch = H - 128;
  const ribbonW = 156;

  ctx.save();
  drawRoundedBox(ctx, cx, cy, cw, ch, 56);
  ctx.clip();

  const bgGrad = ctx.createLinearGradient(cx, cy, cx + cw, cy + ch);
  bgGrad.addColorStop(0, '#101622');
  bgGrad.addColorStop(1, '#1E293B');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(cx, cy, cw, ch);

  if (img) {
    drawCoverImage(ctx, img, cx, cy, cw - ribbonW + 24, ch, 0.22);
    const vig = ctx.createLinearGradient(0, cy + ch * 0.65, 0, cy + ch);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(6,10,18,0.88)');
    ctx.fillStyle = vig;
    ctx.fillRect(cx, cy + ch * 0.65, cw - ribbonW + 24, ch * 0.35);
  } else {
    drawSilhouetteAvatar(ctx, initials, cx + 40, cy + 160, cw - ribbonW - 60, ch - 260, theme.primary, true);
  }

  ctx.fillStyle = '#090D16';
  ctx.beginPath();
  ctx.moveTo(cx + cw - ribbonW - 14, cy);
  ctx.lineTo(cx + cw, cy);
  ctx.lineTo(cx + cw, cy + ch);
  ctx.lineTo(cx + cw - ribbonW - 14, cy + ch);
  ctx.closePath();
  ctx.fill();

  const ribbonGrad = ctx.createLinearGradient(cx + cw - ribbonW, cy, cx + cw, cy + ch);
  ribbonGrad.addColorStop(0, '#0B101B');
  ribbonGrad.addColorStop(0.55, theme.deep);
  ribbonGrad.addColorStop(1, theme.primary);
  ctx.fillStyle = ribbonGrad;
  ctx.fillRect(cx + cw - ribbonW, cy, ribbonW, ch);

  ctx.fillStyle = theme.primary;
  ctx.beginPath();
  ctx.moveTo(cx + cw - ribbonW - 86, cy + ch);
  ctx.quadraticCurveTo(cx + cw - ribbonW - 10, cy + ch - 4, cx + cw - ribbonW, cy + ch - 96);
  ctx.lineTo(cx + cw, cy + ch - 96);
  ctx.lineTo(cx + cw, cy + ch);
  ctx.closePath();
  ctx.fill();

  ctx.save();
  ctx.translate(cx + cw - ribbonW / 2, cy + 72);
  ctx.rotate(Math.PI / 2);
  const vSize = fitText(ctx, fullUpper, ch - 310, 74, 34, DISPLAY_FONT, '900');
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `900 ${vSize}px ${DISPLAY_FONT}`;
  ctx.fillText(fullUpper, 0, 2);
  ctx.restore();

  const badgeX = cx + cw - ribbonW / 2;
  const badgeY = cy + ch - 118;
  ctx.beginPath();
  ctx.arc(badgeX, badgeY, 56, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = theme.primary;
  ctx.stroke();
  ctx.fillStyle = '#0B101B';
  ctx.font = `900 42px ${DISPLAY_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`#${rank}`, badgeX, badgeY + 2);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = theme.primary;
  ctx.font = `800 24px ${BODY_FONT}`;
  ctx.fillText(`PLAYER OF THE MONTH  ·  ${(player.city || 'LOCAL GROUND').toUpperCase()}`, cx + 48, cy + ch - 134);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `900 108px ${DISPLAY_FONT}`;
  ctx.fillText(statValue, cx + 48, cy + ch - 46);

  const valW = ctx.measureText(statValue).width;
  ctx.fillStyle = 'rgba(255,255,255,0.78)';
  ctx.font = `800 24px ${BODY_FONT}`;
  ctx.fillText(statLabel.toUpperCase(), cx + 64 + valW, cy + ch - 82);
  ctx.fillStyle = 'rgba(255,255,255,0.62)';
  ctx.font = `700 22px ${BODY_FONT}`;
  ctx.fillText(`${player.runs}R · ${player.sixes}×6 · ${player.wickets}W`, cx + 64 + valW, cy + ch - 48);

  ctx.fillStyle = 'rgba(255,255,255,0.86)';
  ctx.font = `800 22px ${BODY_FONT}`;
  ctx.fillText('GULLYCAST', cx + 48, cy + 56);

  drawOvrPill(ctx, ovr, cx + 48, cy + 80, 'rgba(9,13,22,0.84)', '#FFFFFF', theme.primary);

  ctx.restore();

  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 3;
  drawRoundedBox(ctx, cx, cy, cw, ch, 56);
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,255,255,0.42)';
  ctx.font = `600 18px ${BODY_FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(`${originUrl.replace(/^https?:\/\//, '')}/leaderboard`, W / 2, H - 22);
}

function drawStatCard(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  player: CareerCardPlayer,
  img: HTMLImageElement | null,
  rank: number,
  statLabel: string,
  statValue: string,
  originUrl: string
) {
  const theme = getRankTheme(rank);
  const initials = getInitials(player.name);
  const ovr = computePlayerOvr(player);

  ctx.fillStyle = '#0A0D12';
  ctx.fillRect(0, 0, W, H);

  const cx = 76;
  const cy = 62;
  const cw = W - 152;
  const ch = H - 140;

  ctx.fillStyle = '#FFFFFF';
  drawRoundedBox(ctx, cx, cy, cw, ch, 46);
  ctx.fill();

  const pad = 44;
  const imgX = cx + pad;
  const imgY = cy + pad;
  const imgW = cw - pad * 2;
  const imgH = 700;

  ctx.save();
  drawRoundedBox(ctx, imgX, imgY, imgW, imgH, 30);
  ctx.clip();

  const photoBg = ctx.createLinearGradient(imgX, imgY, imgX + imgW, imgY + imgH);
  photoBg.addColorStop(0, '#0F172A');
  photoBg.addColorStop(1, theme.deep);
  ctx.fillStyle = photoBg;
  ctx.fillRect(imgX, imgY, imgW, imgH);

  if (img) {
    drawCoverImage(ctx, img, imgX, imgY, imgW, imgH, 0.18);
  } else {
    drawSilhouetteAvatar(ctx, initials, imgX + 40, imgY + 60, imgW - 80, imgH - 60, theme.primary, true);
  }

  ctx.fillStyle = theme.primary;
  drawRoundedBox(ctx, imgX + 26, imgY + 26, 134, 54, 14);
  ctx.fill();
  ctx.fillStyle = theme.textOnAccent;
  ctx.font = `900 30px ${DISPLAY_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`RANK #${rank}`, imgX + 93, imgY + 54);

  drawOvrPill(ctx, ovr, imgX + imgW - 154, imgY + 24, '#0B0F19', '#FFFFFF', theme.primary);
  ctx.restore();

  const tx = cx + pad + 6;
  const nameY = imgY + imgH + 92;
  const nameSize = fitText(ctx, player.name.toUpperCase(), imgW - 12, 74, 34, DISPLAY_FONT, '900');
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#0F172A';
  ctx.font = `900 ${nameSize}px ${DISPLAY_FONT}`;
  ctx.fillText(player.name.toUpperCase(), tx, nameY);

  ctx.fillStyle = '#64748B';
  ctx.font = `700 30px ${BODY_FONT}`;
  ctx.fillText(
    `${(player.teamName || player.city || 'LOCAL GROUND').toUpperCase()}  ·  ${player.matches} ${player.matches === 1 ? 'MATCH' : 'MATCHES'}`,
    tx,
    nameY + 46
  );

  ctx.fillStyle = '#0B0F19';
  ctx.font = `900 176px ${DISPLAY_FONT}`;
  ctx.fillText(statValue, tx, nameY + 224);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#475569';
  ctx.font = `800 24px ${BODY_FONT}`;
  ctx.fillText(statLabel.toUpperCase(), cx + cw - pad, nameY + 132);
  ctx.fillStyle = '#94A3B8';
  ctx.font = `700 22px ${BODY_FONT}`;
  ctx.fillText(`${player.runs}R · ${player.sixes}×6 · ${player.wickets}W`, cx + cw - pad, nameY + 168);

  const barW = 42;
  const barH = 26;
  const bxStart = cx + cw - pad - barW * 3;
  const by = nameY + 194;
  theme.bar3.forEach((hex, idx) => {
    ctx.fillStyle = hex;
    ctx.fillRect(bxStart + idx * barW, by, barW, barH);
  });

  ctx.fillStyle = 'rgba(255,255,255,0.52)';
  ctx.textAlign = 'center';
  ctx.font = `700 20px ${BODY_FONT}`;
  ctx.fillText(`GULLYCAST VERIFIED STATS  ·  ${originUrl.replace(/^https?:\/\//, '')}/leaderboard`, W / 2, H - 26);
}

/**
 * Draws subtle analog cotton/newsprint grain flecks so premium cards feel like real tactile print stock.
 */
function drawPaperGrain(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  density = 1800,
  lightAlpha = 0.055,
  darkAlpha = 0.05
) {
  ctx.save();
  let seed = 48271;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < density; i++) {
    const gx = x + rnd() * w;
    const gy = y + rnd() * h;
    const sz = rnd() > 0.85 ? 2.2 : 1.2;
    ctx.fillStyle = rnd() > 0.5 ? `rgba(255,255,255,${lightAlpha})` : `rgba(20,18,14,${darkAlpha})`;
    ctx.fillRect(gx, gy, sz, sz);
  }
  ctx.restore();
}

/**
 * Draws a crisp retro UPC-style barcode strip for collector authenticity.
 */
function drawBarcode(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  codeText: string
) {
  ctx.save();
  ctx.fillStyle = color;
  let cx = x;
  let i = 0;
  while (cx < x + w - 2) {
    const barW = ((i * 7 + 3) % 4 === 0) ? 4 : ((i * 5 + 1) % 3 === 0 ? 2 : 1.4);
    const gap = ((i * 3 + 2) % 3 === 0) ? 3 : 2;
    ctx.fillRect(cx, y, Math.min(barW, x + w - cx), h);
    cx += barW + gap;
    i++;
  }
  ctx.font = `700 13px ${BODY_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(codeText, x + w / 2, y + h + 4);
  ctx.restore();
}

/**
 * Super-Premium Card 4 (₹20): "ONE OF A KIND" Retro Comic Collectible Trading Card
 * Collector print aesthetic: stacked comic deck, teal beveled frame, cotton grain, sunburst + halftone corner dots,
 * 3D extruded orange title with glossy highlight, holographic OVR seal, diagonal role ribbon, 4-stat bar & 1-OF-1 cricket ball seal.
 */
function drawOneOfKindCard(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  player: CareerCardPlayer,
  img: HTMLImageElement | null,
  rank: number,
  originUrl: string,
  customTitle?: string,
  customQuote?: string
) {
  const ovr = computePlayerOvr(player);
  const role = getPlayerRoleTitle(player);
  const initials = getInitials(player.name);
  const headline = (customTitle?.trim() || 'ONE OF A KIND').toUpperCase().slice(0, 18);
  const quote =
    customQuote?.trim() ||
    `RARE, FEARLESS & VERIFIED. ${player.runs} RUNS · ${player.sixes} SIXES · ${player.wickets} WKTS.`;
  const serial = `GC-${String(rank).padStart(3, '0')}/001`;

  // Warm studio desk backdrop with subtle radial spotlight
  const bgGrad = ctx.createRadialGradient(W * 0.5, H * 0.42, 80, W * 0.5, H * 0.5, H * 0.72);
  bgGrad.addColorStop(0, '#F6F2E8');
  bgGrad.addColorStop(0.68, '#EAE4D6');
  bgGrad.addColorStop(1, '#D7CEBC');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);
  drawPaperGrain(ctx, 0, 0, W, H, 2200, 0.04, 0.04);

  // Stacked collector cards fanning out behind main upright slab
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(-0.048);
  ctx.shadowColor = 'rgba(20,24,31,0.34)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 18;
  drawRoundedBox(ctx, -448, -592, 896, 1184, 54);
  ctx.fillStyle = '#243150';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#12151C';
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(0.036);
  ctx.shadowColor = 'rgba(20,24,31,0.28)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 12;
  drawRoundedBox(ctx, -448, -592, 896, 1184, 54);
  ctx.fillStyle = '#E66824';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#12151C';
  ctx.stroke();
  ctx.restore();

  // Main upright teal beveled collector frame
  const fx = 86;
  const fy = 72;
  const fw = W - 172;
  const fh = H - 144;
  ctx.save();
  ctx.shadowColor = 'rgba(18,22,29,0.45)';
  ctx.shadowBlur = 42;
  ctx.shadowOffsetY = 20;
  drawRoundedBox(ctx, fx, fy, fw, fh, 54);
  const frameGrad = ctx.createLinearGradient(fx, fy, fx + fw, fy + fh);
  frameGrad.addColorStop(0, '#459B92');
  frameGrad.addColorStop(0.5, '#2E7871');
  frameGrad.addColorStop(1, '#235B56');
  ctx.fillStyle = frameGrad;
  ctx.fill();
  ctx.restore();

  drawRoundedBox(ctx, fx, fy, fw, fh, 54);
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#12151C';
  ctx.stroke();

  // Subtle metallic inner bevel line on teal frame
  drawRoundedBox(ctx, fx + 12, fy + 12, fw - 24, fh - 24, 44);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(255,250,235,0.42)';
  ctx.stroke();

  // Inner cream cotton card sheet
  const pad = 40;
  const ix = fx + pad;
  const iy = fy + pad;
  const iw = fw - pad * 2;
  const ih = fh - pad * 2;

  ctx.save();
  drawRoundedBox(ctx, ix, iy, iw, ih, 36);
  ctx.clip();

  const sheetGrad = ctx.createLinearGradient(ix, iy, ix, iy + ih);
  sheetGrad.addColorStop(0, '#FAF6EC');
  sheetGrad.addColorStop(1, '#EDE7D7');
  ctx.fillStyle = sheetGrad;
  ctx.fillRect(ix, iy, iw, ih);

  // Vintage sunburst rays radiating behind portrait
  const rayCx = ix + iw * 0.52;
  const rayCy = iy + ih * 0.56;
  const rayCount = 18;
  for (let i = 0; i < rayCount; i++) {
    const a1 = (i / rayCount) * Math.PI * 2;
    const a2 = ((i + 0.48) / rayCount) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(rayCx, rayCy);
    ctx.lineTo(rayCx + Math.cos(a1) * 1400, rayCy + Math.sin(a1) * 1400);
    ctx.lineTo(rayCx + Math.cos(a2) * 1400, rayCy + Math.sin(a2) * 1400);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? 'rgba(54,130,123,0.14)' : 'rgba(230,111,39,0.06)';
    ctx.fill();
  }

  // Retro comic Ben-Day dot clusters in top-right and bottom-left corners
  ctx.fillStyle = 'rgba(20,24,31,0.11)';
  for (let row = 0; row < 7; row++) {
    for (let col = 0; col < 10; col++) {
      const r = Math.max(0.8, 3.6 - (row + col) * 0.28);
      if (r > 0.9) {
        ctx.beginPath();
        ctx.arc(ix + iw - 28 - col * 18, iy + 96 + row * 18, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(ix + 28 + col * 18, iy + ih - 148 - row * 18, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  drawPaperGrain(ctx, ix, iy, iw, ih, 2600, 0.05, 0.055);

  // Top editorial strip + 4 collector swatches
  ctx.fillStyle = '#12151C';
  ctx.font = `900 18px ${BODY_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText("★  THE 'UNIQUE' EDITION  ·  LIMITED PRINT  ★", ix + iw / 2 + 12, iy + 46);

  const dots = ['#E66824', '#F2B705', '#2E7871', '#FFFFFF'];
  dots.forEach((col, i) => {
    const dx = ix + iw - 134 + i * 29;
    const dy = iy + 46;
    ctx.beginPath();
    ctx.arc(dx, dy, 12.5, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#12151C';
    ctx.stroke();
  });

  // Thin double divider under header
  ctx.strokeStyle = '#12151C';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(ix + 36, iy + 78);
  ctx.lineTo(ix + iw - 36, iy + 78);
  ctx.stroke();

  // Player identity kicker
  ctx.fillStyle = '#12151C';
  ctx.font = `900 28px ${BODY_FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(`${player.name.toUpperCase()}  ·  RANK #${rank}`, ix + iw / 2 + 24, iy + 128);

  // Giant 3D extruded orange block title with specular cream edge
  const titleSize = fitText(ctx, headline, iw - 86, 134, 58, DISPLAY_FONT, '900', false);
  const titleX = ix + iw / 2;
  const titleY = iy + 258;
  ctx.font = `900 ${titleSize}px ${DISPLAY_FONT}`;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'center';
  for (let depth = 18; depth >= 2; depth -= 2) {
    ctx.fillStyle = depth > 12 ? '#0F1218' : '#1E2430';
    ctx.fillText(headline, titleX + depth * 0.42, titleY + depth);
  }
  ctx.lineWidth = 12;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#12151C';
  ctx.strokeText(headline, titleX, titleY);

  const titleGrad = ctx.createLinearGradient(0, titleY - titleSize * 0.85, 0, titleY);
  titleGrad.addColorStop(0, '#FFA336');
  titleGrad.addColorStop(0.55, '#EB6420');
  titleGrad.addColorStop(1, '#C94112');
  ctx.fillStyle = titleGrad;
  ctx.fillText(headline, titleX, titleY);

  // Specular top inner keyline
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255,248,220,0.68)';
  ctx.strokeText(headline, titleX, titleY - 1);

  drawSparkle(ctx, ix + 68, iy + 188, 22);
  drawSparkle(ctx, ix + iw - 68, iy + 188, 24);
  drawSparkle(ctx, ix + iw - 96, iy + 234, 12);

  // Dynamic teal comet sweep behind portrait medallion
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(ix - 20, iy + 590);
  ctx.quadraticCurveTo(ix + iw * 0.46, iy + 400, ix + iw + 30, iy + 700);
  ctx.lineTo(ix + iw + 30, iy + 900);
  ctx.quadraticCurveTo(ix + iw * 0.48, iy + 610, ix - 20, iy + 780);
  ctx.closePath();
  const sweepGrad = ctx.createLinearGradient(ix, iy + 460, ix + iw, iy + 820);
  sweepGrad.addColorStop(0, '#2A716A');
  sweepGrad.addColorStop(0.5, '#469C93');
  sweepGrad.addColorStop(1, '#1F544F');
  ctx.fillStyle = sweepGrad;
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#12151C';
  ctx.stroke();
  ctx.restore();

  // Comic hero portrait medallion with layered offset shadow + crisp border
  const portSize = 398;
  const portX = ix + iw / 2 - portSize / 2;
  const portY = iy + 304;

  // Hard comic ink offset card behind portrait
  drawRoundedBox(ctx, portX + 16, portY + 16, portSize, portSize, 46);
  ctx.fillStyle = '#12151C';
  ctx.fill();

  // Accent amber corner backing peeking top-left
  drawRoundedBox(ctx, portX - 8, portY - 8, portSize, portSize, 46);
  ctx.fillStyle = '#F2B705';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#12151C';
  ctx.stroke();

  ctx.save();
  drawRoundedBox(ctx, portX, portY, portSize, portSize, 44);
  ctx.clip();
  const pBg = ctx.createLinearGradient(portX, portY, portX + portSize, portY + portSize);
  pBg.addColorStop(0, '#F5DEC2');
  pBg.addColorStop(1, '#E0B991');
  ctx.fillStyle = pBg;
  ctx.fillRect(portX, portY, portSize, portSize);
  if (img) {
    ctx.save();
    ctx.filter = 'contrast(112%) saturate(112%)';
    drawCoverImage(ctx, img, portX, portY, portSize, portSize, 0.16);
    ctx.restore();
    // Subtle warm comic vignette & gloss highlight
    const sheen = ctx.createLinearGradient(portX, portY, portX, portY + portSize);
    sheen.addColorStop(0, 'rgba(255,220,170,0.16)');
    sheen.addColorStop(0.55, 'rgba(0,0,0,0)');
    sheen.addColorStop(1, 'rgba(18,21,28,0.42)');
    ctx.fillStyle = sheen;
    ctx.fillRect(portX, portY, portSize, portSize);
  } else {
    drawSilhouetteAvatar(ctx, initials, portX + 20, portY + 26, portSize - 40, portSize - 26, '#EB6420', false);
  }

  // Diagonal comic role ribbon crossing bottom-left corner of portrait
  ctx.save();
  ctx.translate(portX + 94, portY + portSize - 38);
  ctx.rotate(-0.14);
  drawRoundedBox(ctx, -118, -22, 236, 44, 10);
  ctx.fillStyle = '#12151C';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#F2B705';
  ctx.stroke();
  ctx.fillStyle = '#FAF6EC';
  ctx.font = `900 18px ${DISPLAY_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(role.toUpperCase(), 0, 1);
  ctx.restore();
  ctx.restore();

  drawRoundedBox(ctx, portX, portY, portSize, portSize, 44);
  ctx.lineWidth = 9;
  ctx.strokeStyle = '#12151C';
  ctx.stroke();

  // Subtle corner frame shine
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(portX + 40, portY + 11);
  ctx.lineTo(portX + portSize * 0.65, portY + 11);
  ctx.stroke();

  // 4-Stat Collector Grid Panel
  const gridX = ix + 40;
  const gridY = iy + 742;
  const gridW = iw - 80;
  const gridH = 112;
  drawRoundedBox(ctx, gridX + 6, gridY + 6, gridW, gridH, 22);
  ctx.fillStyle = '#12151C';
  ctx.fill();
  drawRoundedBox(ctx, gridX, gridY, gridW, gridH, 22);
  ctx.fillStyle = '#FFFDF7';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#12151C';
  ctx.stroke();

  const stats4 = [
    { label: 'RUNS', value: String(player.runs) },
    { label: 'SIXES', value: String(player.sixes) },
    { label: 'WKTS', value: String(player.wickets) },
    { label: 'SR', value: player.strikeRate.toFixed(0) },
  ];
  const cellW = gridW / 4;
  stats4.forEach((s, i) => {
    const cx = gridX + cellW * i + cellW / 2;
    if (i > 0) {
      ctx.strokeStyle = 'rgba(18,21,28,0.18)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(gridX + cellW * i, gridY + 18);
      ctx.lineTo(gridX + cellW * i, gridY + gridH - 18);
      ctx.stroke();
    }
    ctx.fillStyle = '#E66824';
    ctx.font = `900 46px ${DISPLAY_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(s.value, cx, gridY + 64);
    ctx.fillStyle = '#12151C';
    ctx.font = `900 16px ${BODY_FONT}`;
    ctx.fillText(s.label, cx, gridY + 90);
  });

  // Editorial collector tagline box
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#1E2430';
  ctx.font = `800 19px ${BODY_FONT}`;
  const bioLines = wrapLines(ctx, quote.toUpperCase(), iw - 120, 2);
  bioLines.forEach((line, idx) => {
    ctx.fillText(line, ix + iw / 2, iy + 894 + idx * 25);
  });

  // Top-left holographic iridescent sunburst OVR seal
  const sealX = ix + 98;
  const sealY = iy + 114;
  ctx.save();
  ctx.shadowColor = 'rgba(18,21,28,0.32)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 6;
  ctx.beginPath();
  const spikes = 24;
  for (let i = 0; i < spikes * 2; i++) {
    const rad = i % 2 === 0 ? 74 : 62;
    const ang = (i / (spikes * 2)) * Math.PI * 2;
    const sx = sealX + Math.cos(ang) * rad;
    const sy = sealY + Math.sin(ang) * rad;
    if (i === 0) ctx.moveTo(sx, sy);
    else ctx.lineTo(sx, sy);
  }
  ctx.closePath();
  const holo = ctx.createLinearGradient(sealX - 74, sealY - 74, sealX + 74, sealY + 74);
  holo.addColorStop(0, '#FDE047');
  holo.addColorStop(0.28, '#F9A8D4');
  holo.addColorStop(0.55, '#67E8F9');
  holo.addColorStop(0.82, '#A7F3D0');
  holo.addColorStop(1, '#FDBA74');
  ctx.fillStyle = holo;
  ctx.fill();
  ctx.restore();

  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const rad = i % 2 === 0 ? 74 : 62;
    const ang = (i / (spikes * 2)) * Math.PI * 2;
    const sx = sealX + Math.cos(ang) * rad;
    const sy = sealY + Math.sin(ang) * rad;
    if (i === 0) ctx.moveTo(sx, sy);
    else ctx.lineTo(sx, sy);
  }
  ctx.closePath();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#12151C';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(sealX, sealY, 47, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.62)';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(18,21,28,0.45)';
  ctx.stroke();
  ctx.fillStyle = '#12151C';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 15px ${BODY_FONT}`;
  ctx.fillText('OVR', sealX, sealY - 21);
  ctx.font = `900 44px ${DISPLAY_FONT}`;
  ctx.fillText(String(ovr), sealX, sealY + 11);

  // Bottom capsule banner with serial & city
  const pillY = iy + ih - 116;
  const pillX = ix + 92;
  const pillW = iw - 232;
  const pillH = 68;
  drawRoundedBox(ctx, pillX + 4, pillY + 5, pillW, pillH, 34);
  ctx.fillStyle = '#12151C';
  ctx.fill();
  drawRoundedBox(ctx, pillX, pillY, pillW, pillH, 34);
  ctx.fillStyle = '#FFFDF7';
  ctx.fill();
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = '#12151C';
  ctx.stroke();

  ctx.fillStyle = '#12151C';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 20px ${BODY_FONT}`;
  ctx.fillText(
    `${serial}  ·  ${(player.teamName || player.city || 'LOCAL TURF').toUpperCase()}  ·  ${player.matches} MATCHES`,
    pillX + pillW / 2,
    pillY + pillH / 2 + 1
  );

  // Two teal comic pill ticks bottom-left
  for (let b = 0; b < 2; b++) {
    drawRoundedBox(ctx, ix + 34 + b * 22, pillY + 8, 13, 52, 6);
    ctx.fillStyle = b === 0 ? '#2E7871' : '#E66824';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#12151C';
    ctx.stroke();
  }

  // Bottom-right embossed 1-OF-1 stitched cricket ball seal
  const ballX = ix + iw - 84;
  const ballY = pillY + 34;
  ctx.save();
  ctx.shadowColor = 'rgba(18,21,28,0.4)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 6;
  ctx.beginPath();
  ctx.arc(ballX, ballY, 64, 0, Math.PI * 2);
  const ballGrad = ctx.createRadialGradient(ballX - 20, ballY - 22, 8, ballX, ballY, 66);
  ballGrad.addColorStop(0, '#FF9E3A');
  ballGrad.addColorStop(0.65, '#E6641F');
  ballGrad.addColorStop(1, '#B33B10');
  ctx.fillStyle = ballGrad;
  ctx.fill();
  ctx.restore();

  ctx.beginPath();
  ctx.arc(ballX, ballY, 64, 0, Math.PI * 2);
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#12151C';
  ctx.stroke();

  // Dashed cricket ball seam curves
  ctx.save();
  ctx.setLineDash([7, 5]);
  ctx.strokeStyle = '#FFF5D6';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(ballX - 28, ballY, 54, -0.78, 0.78);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(ballX + 28, ballY, 54, Math.PI - 0.78, Math.PI + 0.78);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.translate(ballX, ballY);
  ctx.rotate(-0.18);
  ctx.fillStyle = '#12151C';
  ctx.font = `900 30px ${DISPLAY_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('1 OF 1', 1, 2);
  ctx.fillStyle = '#FFFDF5';
  ctx.fillText('1 OF 1', 0, 0);
  ctx.restore();

  ctx.restore();

  // Inner cream card outline
  drawRoundedBox(ctx, ix, iy, iw, ih, 36);
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#12151C';
  ctx.stroke();

  ctx.fillStyle = '#12151C';
  ctx.font = `800 19px ${BODY_FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(`GULLYCAST COLLECTOR SERIES  ·  ${originUrl.replace(/^https?:\/\//, '')}`, W / 2, H - 22);
}

/**
 * Super-Premium Card 5 (₹50): "THE NOTORIOUS" Torn-Newsprint Legend Poster
 * Collector print aesthetic: aged broadsheet paper stock + hairline masthead, serif 4-stat ledger,
 * multi-layer jagged torn newsprint strip with white fibrous lip & sepia halftone close-up,
 * italic serif "The" + towering crimson headline with off-white keyline & deep ink shadow,
 * rim-lit foreground portrait cutout with crop marks + gold/crimson VERIFIED LEGEND foil stamp,
 * editorial dossier specs + italic pull-quote, heritage accent bar, barcode & bold crimson GULLYCAST wordmark.
 */
function drawNotoriousCard(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  player: CareerCardPlayer,
  img: HTMLImageElement | null,
  rank: number,
  originUrl: string,
  customTitle?: string,
  customQuote?: string
) {
  const ovr = computePlayerOvr(player);
  const { first, last } = splitName(player.name);
  const initials = getInitials(player.name);
  const headline = (customTitle?.trim() || last || 'NOTORIOUS').toUpperCase().slice(0, 16);
  const quote =
    customQuote?.trim() ||
    'I fear no bowler. Step on the pitch, it\'s a fair game.';
  const editionNo = `#${String(rank).padStart(3, '0')}-LEGEND`;

  // Aged newsprint studio frame backdrop
  const outerGrad = ctx.createLinearGradient(0, 0, W, H);
  outerGrad.addColorStop(0, '#BFBAB0');
  outerGrad.addColorStop(0.5, '#D1CCC2');
  outerGrad.addColorStop(1, '#ADA79C');
  ctx.fillStyle = outerGrad;
  ctx.fillRect(0, 0, W, H);

  // Inner broadsheet poster sheet with soft deckle shadow
  const sx = 46;
  const sy = 44;
  const sw = W - 92;
  const sh = H - 88;

  ctx.save();
  ctx.shadowColor = 'rgba(12,12,14,0.42)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 14;
  ctx.fillStyle = '#EFECE3';
  ctx.fillRect(sx, sy, sw, sh);
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.rect(sx, sy, sw, sh);
  ctx.clip();

  // Warm broadsheet paper tone gradient + subtle crease line
  const paperGrad = ctx.createRadialGradient(W * 0.5, H * 0.44, 60, W * 0.5, H * 0.5, H * 0.68);
  paperGrad.addColorStop(0, '#F6F3EB');
  paperGrad.addColorStop(0.72, '#ECE8DC');
  paperGrad.addColorStop(1, '#DFD9C9');
  ctx.fillStyle = paperGrad;
  ctx.fillRect(sx, sy, sw, sh);

  // Halftone newspaper dot texture strongest along outer margins
  ctx.fillStyle = 'rgba(22, 20, 18, 0.13)';
  const step = 13;
  for (let py = sy; py < sy + sh; py += step) {
    const vy = Math.abs(py - (sy + sh / 2)) / (sh * 0.5);
    for (let px = sx + ((py / step) % 2) * (step / 2); px < sx + sw; px += step) {
      const vx = Math.abs(px - (sx + sw / 2)) / (sw * 0.5);
      const r = 0.7 + Math.min(1, (vx * 0.6 + vy * 0.6)) * 1.35;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  drawPaperGrain(ctx, sx, sy, sw, sh, 2800, 0.055, 0.06);

  // Subtle vertical newspaper fold crease down the center
  const foldGrad = ctx.createLinearGradient(sx + sw / 2 - 14, 0, sx + sw / 2 + 14, 0);
  foldGrad.addColorStop(0, 'rgba(0,0,0,0)');
  foldGrad.addColorStop(0.48, 'rgba(0,0,0,0.045)');
  foldGrad.addColorStop(0.52, 'rgba(255,255,255,0.22)');
  foldGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = foldGrad;
  ctx.fillRect(sx + sw / 2 - 14, sy, 28, sh);

  // Broadsheet double-rule masthead strip
  ctx.strokeStyle = '#141417';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(sx + 24, sy + 20);
  ctx.lineTo(sx + sw - 24, sy + 20);
  ctx.stroke();
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(sx + 24, sy + 26);
  ctx.lineTo(sx + sw - 24, sy + 26);
  ctx.stroke();

  ctx.fillStyle = '#141417';
  ctx.font = `900 15px ${BODY_FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('THE GULLYCAST CHRONICLE', sx + 28, sy + 42);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#C9141C';
  ctx.fillText('★  LEGEND EDITION  ★', sx + sw / 2, sy + 42);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#141417';
  ctx.fillText(`RANK #${rank}  ·  ${editionNo}`, sx + sw - 28, sy + 42);

  ctx.strokeStyle = '#141417';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(sx + 24, sy + 58);
  ctx.lineTo(sx + sw - 24, sy + 58);
  ctx.stroke();

  // Top 4-column editorial serif stat ledger with vertical hairline rules
  const topStats = [
    { val: String(player.matches).padStart(2, '0'), label: 'MATCHES' },
    { val: String(player.runs).padStart(2, '0'), label: 'TOTAL RUNS' },
    { val: String(player.sixes).padStart(2, '0'), label: 'MAX SIXES' },
    { val: String(player.wickets).padStart(2, '0'), label: 'WICKETS' },
  ];
  const colW = (sw - 48) / 4;
  topStats.forEach((st, i) => {
    const cx = sx + 24 + colW * i + colW / 2;
    if (i > 0) {
      ctx.strokeStyle = 'rgba(20,20,23,0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(sx + 24 + colW * i, sy + 70);
      ctx.lineTo(sx + 24 + colW * i, sy + 136);
      ctx.stroke();
    }
    ctx.fillStyle = '#141417';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `900 46px ${SERIF_FONT}`;
    ctx.fillText(st.val, cx, sy + 112);
    ctx.font = `800 13px ${BODY_FONT}`;
    ctx.fillStyle = '#3B3935';
    ctx.fillText(st.label, cx, sy + 132);
  });

  ctx.strokeStyle = '#141417';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(sx + 24, sy + 146);
  ctx.lineTo(sx + sw - 24, sy + 146);
  ctx.stroke();

  // Build reusable jagged torn-paper edge points
  const tearTopY = sy + 216;
  const tearBotY = sy + 568;
  const segs = 28;
  const topEdge: Array<[number, number]> = [];
  const botEdge: Array<[number, number]> = [];
  for (let i = 0; i <= segs; i++) {
    const x = sx - 4 + ((sw + 8) * i) / segs;
    const tj = Math.sin(i * 2.1) * 7 + (((i * 29) % 15) - 7);
    const bj = Math.cos(i * 1.9) * 8 + (((i * 31) % 17) - 8);
    topEdge.push([x, tearTopY + tj]);
    botEdge.push([x, tearBotY + bj]);
  }

  // Layer 1: Fibrous off-white torn newsprint lip peeking out above and below the tear
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(topEdge[0][0], topEdge[0][1] - 11);
  for (let i = 1; i < topEdge.length; i++) {
    ctx.lineTo(topEdge[i][0], topEdge[i][1] - 9 + (((i * 13) % 7) - 3));
  }
  for (let i = botEdge.length - 1; i >= 0; i--) {
    ctx.lineTo(botEdge[i][0], botEdge[i][1] + 10 + (((i * 11) % 7) - 3));
  }
  ctx.closePath();
  ctx.shadowColor = 'rgba(0,0,0,0.42)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 9;
  ctx.fillStyle = '#F9F6EE';
  ctx.fill();
  ctx.restore();

  // Layer 2: Dramatic sepia/halftone close-up banner clipped cleanly inside torn paper
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(topEdge[0][0], topEdge[0][1]);
  for (let i = 1; i < topEdge.length; i++) ctx.lineTo(topEdge[i][0], topEdge[i][1]);
  for (let i = botEdge.length - 1; i >= 0; i--) ctx.lineTo(botEdge[i][0], botEdge[i][1]);
  ctx.closePath();
  ctx.clip();

  const bandGrad = ctx.createLinearGradient(sx, tearTopY, sx + sw, tearBotY);
  bandGrad.addColorStop(0, '#231C16');
  bandGrad.addColorStop(0.5, '#3D2E22');
  bandGrad.addColorStop(1, '#1A1410');
  ctx.fillStyle = bandGrad;
  ctx.fillRect(sx, tearTopY - 24, sw, tearBotY - tearTopY + 48);

  if (img) {
    ctx.save();
    ctx.filter = 'grayscale(78%) contrast(142%) sepia(38%) brightness(74%)';
    drawCoverImage(ctx, img, sx, tearTopY - 40, sw, 460, 0.22);
    ctx.restore();
  } else {
    drawHalftoneVertical(ctx, sx, tearTopY, sw, tearBotY - tearTopY, 'rgba(235,198,148,0.28)');
  }

  // Dramatic vignette & newsprint halftone grain over torn photo strip
  const bandVig = ctx.createRadialGradient(sx + sw / 2, (tearTopY + tearBotY) / 2, 120, sx + sw / 2, (tearTopY + tearBotY) / 2, sw * 0.62);
  bandVig.addColorStop(0, 'rgba(0,0,0,0.08)');
  bandVig.addColorStop(1, 'rgba(10,8,6,0.68)');
  ctx.fillStyle = bandVig;
  ctx.fillRect(sx, tearTopY - 24, sw, tearBotY - tearTopY + 48);

  ctx.fillStyle = 'rgba(12,10,8,0.28)';
  for (let py = tearTopY - 12; py < tearBotY + 12; py += 9) {
    for (let px = sx; px < sx + sw; px += 9) {
      ctx.fillRect(px, py, 2.5, 2.5);
    }
  }
  ctx.restore();

  // Italic serif "The" kicker + towering crimson poster headline with keyline & ink depth
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `italic 900 76px ${SERIF_FONT}`;
  ctx.lineWidth = 8;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#F6F3EB';
  ctx.strokeText('The', sx + sw / 2, sy + 206);
  ctx.fillStyle = '#141417';
  ctx.fillText('The', sx + sw / 2, sy + 206);

  const mainTitleSize = fitText(ctx, headline, sw - 52, 192, 74, DISPLAY_FONT, '900', false);
  const htX = sx + sw / 2;
  const htY = sy + 354;
  ctx.font = `900 ${mainTitleSize}px ${DISPLAY_FONT}`;

  // Deep stacked ink shadow
  for (let d = 10; d >= 2; d -= 2) {
    ctx.fillStyle = 'rgba(10,10,12,0.55)';
    ctx.fillText(headline, htX + d * 0.6, htY + d);
  }
  // Thin off-white editorial keyline so crimson pops violently over torn banner
  ctx.lineWidth = 10;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#F8F4EA';
  ctx.strokeText(headline, htX, htY);

  const redGrad = ctx.createLinearGradient(0, htY - mainTitleSize * 0.85, 0, htY);
  redGrad.addColorStop(0, '#FF3239');
  redGrad.addColorStop(0.55, '#DF121B');
  redGrad.addColorStop(1, '#9E0B12');
  ctx.fillStyle = redGrad;
  ctx.fillText(headline, htX, htY);

  // Elevated foreground portrait cutout bursting forward from torn edge
  const fgW = 486;
  const fgH = 594;
  const fgX = sx + sw / 2 - fgW / 2;
  const fgY = sy + 402;

  // Hard crimson offset accent slab + deep studio shadow behind portrait
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.48)';
  ctx.shadowBlur = 38;
  ctx.shadowOffsetY = 18;
  drawRoundedBox(ctx, fgX + 10, fgY + 10, fgW, fgH, 24);
  ctx.fillStyle = '#B9121A';
  ctx.fill();
  ctx.restore();

  ctx.save();
  drawRoundedBox(ctx, fgX, fgY, fgW, fgH, 24);
  ctx.clip();
  const fgBg = ctx.createLinearGradient(fgX, fgY, fgX + fgW, fgY + fgH);
  fgBg.addColorStop(0, '#1B1F27');
  fgBg.addColorStop(1, '#0E1015');
  ctx.fillStyle = fgBg;
  ctx.fillRect(fgX, fgY, fgW, fgH);

  if (img) {
    ctx.save();
    ctx.filter = 'contrast(120%) saturate(110%) brightness(102%)';
    drawCoverImage(ctx, img, fgX, fgY, fgW, fgH, 0.14);
    ctx.restore();
    // Subtle crimson studio rim light on left/right edges
    const rimL = ctx.createLinearGradient(fgX, 0, fgX + 74, 0);
    rimL.addColorStop(0, 'rgba(235,28,36,0.34)');
    rimL.addColorStop(1, 'rgba(235,28,36,0)');
    ctx.fillStyle = rimL;
    ctx.fillRect(fgX, fgY, 74, fgH);

    const rimR = ctx.createLinearGradient(fgX + fgW - 60, 0, fgX + fgW, 0);
    rimR.addColorStop(0, 'rgba(245,180,60,0)');
    rimR.addColorStop(1, 'rgba(245,180,60,0.22)');
    ctx.fillStyle = rimR;
    ctx.fillRect(fgX + fgW - 60, fgY, 60, fgH);

    const fade = ctx.createLinearGradient(0, fgY + fgH * 0.62, 0, fgY + fgH);
    fade.addColorStop(0, 'rgba(0,0,0,0)');
    fade.addColorStop(1, 'rgba(10,11,14,0.92)');
    ctx.fillStyle = fade;
    ctx.fillRect(fgX, fgY + fgH * 0.62, fgW, fgH * 0.38);
  } else {
    drawSilhouetteAvatar(ctx, initials, fgX + 30, fgY + 60, fgW - 60, fgH - 60, '#EB1C24', true);
  }

  // Name plate inside lower edge of foreground portrait
  const subName = `${first ? first.toUpperCase() + ' ' : ''}${last}`.trim();
  const nSize = fitText(ctx, subName, fgW - 44, 48, 26, DISPLAY_FONT, '900');
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `900 ${nSize}px ${DISPLAY_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(subName, fgX + fgW / 2, fgY + fgH - 42);
  ctx.fillStyle = '#FF3840';
  ctx.font = `900 16px ${BODY_FONT}`;
  ctx.fillText(
    `${(player.teamName || player.city || 'LOCAL GROUND').toUpperCase()}  ·  ${getPlayerRoleTitle(player).toUpperCase()}`,
    fgX + fgW / 2,
    fgY + fgH - 16
  );
  ctx.restore();

  // Crisp double frame around portrait cutout
  drawRoundedBox(ctx, fgX, fgY, fgW, fgH, 24);
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#141417';
  ctx.stroke();
  drawRoundedBox(ctx, fgX + 7, fgY + 7, fgW - 14, fgH - 14, 18);
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(248,244,234,0.52)';
  ctx.stroke();

  // Editorial printer crop marks around portrait corners
  ctx.strokeStyle = '#141417';
  ctx.lineWidth = 2.2;
  const cm = 18;
  const padM = 12;
  // Top-left & Top-right
  ctx.beginPath();
  ctx.moveTo(fgX - padM, fgY + cm); ctx.lineTo(fgX - padM, fgY - padM); ctx.lineTo(fgX + cm, fgY - padM);
  ctx.moveTo(fgX + fgW - cm, fgY - padM); ctx.lineTo(fgX + fgW + padM, fgY - padM); ctx.lineTo(fgX + fgW + padM, fgY + cm);
  ctx.stroke();

  // Gold & crimson VERIFIED LEGEND foil stamp overlapping portrait top-right corner
  const stX = fgX + fgW - 18;
  const stY = fgY + 26;
  ctx.save();
  ctx.translate(stX, stY);
  ctx.rotate(0.22);
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 6;
  ctx.beginPath();
  ctx.arc(0, 0, 56, 0, Math.PI * 2);
  const foil = ctx.createLinearGradient(-56, -56, 56, 56);
  foil.addColorStop(0, '#FDE68A');
  foil.addColorStop(0.5, '#D97706');
  foil.addColorStop(1, '#92400E');
  ctx.fillStyle = foil;
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(stX, stY);
  ctx.rotate(0.22);
  ctx.beginPath();
  ctx.arc(0, 0, 56, 0, Math.PI * 2);
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = '#141417';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 47, 0, Math.PI * 2);
  ctx.fillStyle = '#9E0B12';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#FDE68A';
  ctx.stroke();
  ctx.fillStyle = '#FEF3C7';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 11px ${BODY_FONT}`;
  ctx.fillText('VERIFIED', 0, -18);
  ctx.font = `900 28px ${DISPLAY_FONT}`;
  ctx.fillText(`#${rank}`, 0, 3);
  ctx.font = `900 10px ${BODY_FONT}`;
  ctx.fillText('LEGEND', 0, 22);
  ctx.restore();

  // Horizontal broadsheet rule separating poster from footer dossier
  ctx.strokeStyle = '#141417';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(sx + 24, sy + sh - 226);
  ctx.lineTo(sx + sw - 24, sy + sh - 226);
  ctx.stroke();

  // Bottom-left editorial dossier specs + retro barcode
  const specX = sx + 28;
  const specY = sy + sh - 182;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#C9141C';
  ctx.font = `900 13px ${BODY_FONT}`;
  ctx.fillText('CAREER DOSSIER', specX, specY - 18);

  ctx.fillStyle = '#141417';
  ctx.font = `900 32px ${SERIF_FONT}`;
  ctx.fillText(`OVR : ${ovr}`, specX, specY + 18);
  ctx.fillText(`Best : ${player.bestScore}*`, specX, specY + 56);
  ctx.font = `900 24px ${SERIF_FONT}`;
  ctx.fillText(`SR ${player.strikeRate.toFixed(0)}  ·  Ec ${player.economy.toFixed(1)}`, specX, specY + 90);

  drawBarcode(ctx, specX, sy + sh - 74, 210, 38, '#141417', editionNo);

  // Vertical hairline separating specs & quote
  ctx.strokeStyle = 'rgba(20,20,23,0.28)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(sx + sw * 0.45, sy + sh - 214);
  ctx.lineTo(sx + sw * 0.45, sy + sh - 18);
  ctx.stroke();

  // Bottom-right editorial pull-quote with giant crimson opening mark
  const qX = sx + sw * 0.48;
  const qMaxW = sw * 0.49;
  ctx.fillStyle = '#D9121B';
  ctx.font = `900 66px ${SERIF_FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('“', qX - 6, sy + sh - 168);

  ctx.fillStyle = '#141417';
  ctx.font = `italic 900 25px ${SERIF_FONT}`;
  const qLines = wrapLines(ctx, quote, qMaxW - 36, 3);
  qLines.forEach((line, idx) => {
    ctx.fillText(line, qX + 28, sy + sh - 186 + idx * 30);
  });

  // Heritage tri-color accent bar (emerald · ivory · saffron) with crisp border
  const barY = sy + sh - 96;
  const barH = 22;
  ctx.fillStyle = '#009A49';
  ctx.fillRect(qX + 2, barY, 72, barH);
  ctx.fillStyle = '#FFFDF7';
  ctx.fillRect(qX + 74, barY, 72, barH);
  ctx.fillStyle = '#FF7900';
  ctx.fillRect(qX + 146, barY, 72, barH);
  ctx.strokeStyle = '#141417';
  ctx.lineWidth = 2;
  ctx.strokeRect(qX + 2, barY, 216, barH);

  // Towering crimson GULLYCAST wordmark bottom-right
  ctx.fillStyle = '#141417';
  ctx.font = `italic 900 68px ${DISPLAY_FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('GULLYCAST', qX + 4, sy + sh - 16);
  ctx.fillStyle = '#E1131C';
  ctx.fillText('GULLYCAST', qX, sy + sh - 20);

  ctx.restore();

  // Outer poster ink border
  ctx.strokeStyle = '#141417';
  ctx.lineWidth = 4;
  ctx.strokeRect(sx, sy, sw, sh);

  ctx.fillStyle = 'rgba(20,21,25,0.62)';
  ctx.font = `700 17px ${BODY_FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(`${originUrl.replace(/^https?:\/\//, '')}/leaderboard  ·  AUTHENTIC COLLECTOR PRINT`, W / 2, H - 15);
}

// ── Wrapped Collector Helpers & 6 Exact-Replica Card Renderers ──

function seededRandom(seed: number): () => number {
  let s = seed | 0 || 1337;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function drawStardustSpeckles(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  count: number,
  seed: number
) {
  const rand = seededRandom(seed);
  ctx.save();
  for (let i = 0; i < count; i++) {
    const px = x + rand() * w;
    const py = y + rand() * h;
    const alpha = 0.14 + rand() * 0.56;
    const size = 1.1 + rand() * 2.2;
    ctx.fillStyle = color;
    ctx.globalAlpha = alpha;
    if (i % 7 === 0) {
      // Tiny crisp 4-point micro star speckle
      ctx.fillRect(px - size * 1.2, py - 0.6, size * 2.4, 1.2);
      ctx.fillRect(px - 0.6, py - size * 1.2, 1.2, size * 2.4);
    } else {
      ctx.beginPath();
      ctx.arc(px, py, size * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** Photorealistic 3D beveled liquid-chrome 4-point star flare (elongated vertical blades, 4-facet metallic reflection + lens glint). */
function drawChromeSparkle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  tiltRad = 0,
  verticalStretch = 1.24
) {
  const rx = r * 0.84;
  const ry = r * verticalStretch;
  const pinch = r * 0.14;

  const traceStar = (sx: number, sy: number, px: number) => {
    ctx.beginPath();
    ctx.moveTo(0, -sy);
    ctx.quadraticCurveTo(px, -px * 1.15, sx, 0);
    ctx.quadraticCurveTo(px, px * 1.15, 0, sy);
    ctx.quadraticCurveTo(-px, px * 1.15, -sx, 0);
    ctx.quadraticCurveTo(-px, -px * 1.15, 0, -sy);
    ctx.closePath();
  };

  ctx.save();
  ctx.translate(cx, cy);
  if (tiltRad) ctx.rotate(tiltRad);

  // 1) Soft studio ambient glow behind the star
  const halo = ctx.createRadialGradient(0, 0, r * 0.04, 0, 0, r * 1.05);
  halo.addColorStop(0, 'rgba(186, 230, 253, 0.55)');
  halo.addColorStop(0.32, 'rgba(56, 189, 248, 0.24)');
  halo.addColorStop(0.68, 'rgba(29, 78, 216, 0.08)');
  halo.addColorStop(1, 'rgba(29, 78, 216, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.05, 0, Math.PI * 2);
  ctx.fill();

  // 2) Subtle floating contact shadow underneath for genuine 3D lift
  ctx.save();
  ctx.translate(r * 0.04, r * 0.08);
  traceStar(rx * 0.98, ry * 0.98, pinch);
  ctx.fillStyle = 'rgba(2, 6, 23, 0.38)';
  ctx.fill();
  ctx.restore();

  // 3) Outer metallic dark-chrome base silhouette
  traceStar(rx, ry, pinch);
  const baseChrome = ctx.createLinearGradient(-rx, -ry, rx, ry);
  baseChrome.addColorStop(0, '#E2E8F0');
  baseChrome.addColorStop(0.28, '#38BDF8');
  baseChrome.addColorStop(0.54, '#0B245B');
  baseChrome.addColorStop(0.76, '#D97706');
  baseChrome.addColorStop(1, '#F8FAFC');
  ctx.fillStyle = baseChrome;
  ctx.fill();

  // 4) Four individual beveled 3D facets meeting cleanly at the center crest
  // Top-left facet (bright icy silver -> sky cyan sky reflection)
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -ry);
  ctx.quadraticCurveTo(-pinch, -pinch * 1.15, -rx, 0);
  ctx.closePath();
  const fTL = ctx.createLinearGradient(-rx * 0.7, -ry * 0.85, 0, 0);
  fTL.addColorStop(0, '#FFFFFF');
  fTL.addColorStop(0.45, '#BAE6FD');
  fTL.addColorStop(0.78, '#0284C7');
  fTL.addColorStop(1, '#0F172A');
  ctx.fillStyle = fTL;
  ctx.fill();

  // Top-right facet (deep cobalt blue -> steel teal horizon band)
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -ry);
  ctx.quadraticCurveTo(pinch, -pinch * 1.15, rx, 0);
  ctx.closePath();
  const fTR = ctx.createLinearGradient(0, -ry * 0.9, rx * 0.8, 0);
  fTR.addColorStop(0, '#E0F2FE');
  fTR.addColorStop(0.32, '#0369A1');
  fTR.addColorStop(0.7, '#0A1E46');
  fTR.addColorStop(1, '#38BDF8');
  ctx.fillStyle = fTR;
  ctx.fill();

  // Bottom-left facet (warm liquid silver -> molten amber-copper ground reflection)
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-rx, 0);
  ctx.quadraticCurveTo(-pinch, pinch * 1.15, 0, ry);
  ctx.closePath();
  const fBL = ctx.createLinearGradient(-rx * 0.8, 0, 0, ry * 0.9);
  fBL.addColorStop(0, '#F1F5F9');
  fBL.addColorStop(0.38, '#64748B');
  fBL.addColorStop(0.72, '#D97706');
  fBL.addColorStop(1, '#FEF3C7');
  ctx.fillStyle = fBL;
  ctx.fill();

  // Bottom-right facet (electric sapphire -> obsidian chrome -> razor white edge)
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(rx, 0);
  ctx.quadraticCurveTo(pinch, pinch * 1.15, 0, ry);
  ctx.closePath();
  const fBR = ctx.createLinearGradient(rx * 0.8, 0, 0, ry * 0.95);
  fBR.addColorStop(0, '#FFFFFF');
  fBR.addColorStop(0.3, '#0EA5E9');
  fBR.addColorStop(0.68, '#08142C');
  fBR.addColorStop(1, '#60A5FA');
  ctx.fillStyle = fBR;
  ctx.fill();

  // 5) Crisp central beveled ridge creases (light silver + dark hairline contrast)
  ctx.lineWidth = Math.max(0.9, r * 0.025);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.beginPath();
  ctx.moveTo(0, -ry * 0.94);
  ctx.lineTo(0, 0);
  ctx.lineTo(-rx * 0.94, 0);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(12, 74, 110, 0.62)';
  ctx.beginPath();
  ctx.moveTo(0, ry * 0.94);
  ctx.lineTo(0, 0);
  ctx.lineTo(rx * 0.94, 0);
  ctx.stroke();

  // 6) Razor-thin silver specular outer rim
  traceStar(rx, ry, pinch);
  const rimGrad = ctx.createLinearGradient(-rx, -ry, rx, ry);
  rimGrad.addColorStop(0, 'rgba(255,255,255,0.95)');
  rimGrad.addColorStop(0.35, 'rgba(125,211,252,0.72)');
  rimGrad.addColorStop(0.7, 'rgba(254,240,138,0.68)');
  rimGrad.addColorStop(1, 'rgba(255,255,255,0.92)');
  ctx.strokeStyle = rimGrad;
  ctx.lineWidth = Math.max(1.1, r * 0.03);
  ctx.stroke();

  // 7) Intense core white anamorphic glint cross
  const coreGlow = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.max(3, r * 0.28));
  coreGlow.addColorStop(0, 'rgba(255,255,255,1)');
  coreGlow.addColorStop(0.35, 'rgba(224,242,254,0.85)');
  coreGlow.addColorStop(1, 'rgba(56,189,248,0)');
  ctx.fillStyle = coreGlow;
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(3, r * 0.28), 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(1.5, r * 0.075), 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawCurvedSpineCardPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  curveSide: 'right' | 'left'
) {
  const cutW = w * 0.36;
  const cutH = h * 0.31;
  ctx.beginPath();
  if (curveSide === 'right') {
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - cutW, y);
    ctx.bezierCurveTo(x + w - cutW * 0.14, y, x + w, y + cutH * 0.18, x + w, y + cutH);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
  } else {
    ctx.moveTo(x + cutW, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + cutH);
    ctx.bezierCurveTo(x, y + cutH * 0.18, x + cutW * 0.14, y, x + cutW, y);
  }
  ctx.closePath();
}

/** Crisp geometric GullyCast "G" circular monogram emblem (replaces any wave icon). */
function drawGullyGEmblem(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  bg: string,
  fg: string
) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = bg;
  ctx.fill();

  const strokeW = Math.max(2.6, radius * 0.27);
  const gR = radius * 0.5;
  ctx.strokeStyle = fg;
  ctx.lineWidth = strokeW;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';

  // Bold circular "G" opening cleanly at upper-right
  ctx.beginPath();
  ctx.arc(cx, cy, gR, 0.04 * Math.PI, 1.76 * Math.PI, false);
  ctx.stroke();

  // Sharp horizontal crossbar completing the GullyCast "G"
  ctx.beginPath();
  ctx.moveTo(cx - gR * 0.04, cy + gR * 0.04);
  ctx.lineTo(cx + gR + strokeW * 0.44, cy + gR * 0.04);
  ctx.stroke();

  ctx.restore();
}

function drawVerticalRibbonSpine(
  ctx: CanvasRenderingContext2D,
  spineX: number,
  spineY: number,
  topW: number,
  narrowW: number,
  spineH: number,
  side: 'left' | 'right',
  stops: [string, string, string],
  inkColor: string,
  scoreValue: string,
  labelTop = 'GULLY2026',
  ordinalRankLabel?: string,
  alpha = 1
) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const spineGrad = ctx.createLinearGradient(0, spineY, 0, spineY + spineH);
  spineGrad.addColorStop(0, stops[0]);
  spineGrad.addColorStop(0.5, stops[1]);
  spineGrad.addColorStop(1, stops[2]);
  ctx.fillStyle = spineGrad;

  // Wider upper tab curving smoothly inward via S-curve to a sleeker lower strip
  const shoulderStartY = spineY + spineH * 0.34;
  const shoulderEndY = spineY + spineH * 0.43;
  ctx.beginPath();
  if (side === 'left') {
    ctx.moveTo(spineX, spineY);
    ctx.lineTo(spineX + topW, spineY);
    ctx.lineTo(spineX + topW, shoulderStartY);
    ctx.bezierCurveTo(
      spineX + topW,
      shoulderStartY + (shoulderEndY - shoulderStartY) * 0.52,
      spineX + narrowW,
      shoulderStartY + (shoulderEndY - shoulderStartY) * 0.48,
      spineX + narrowW,
      shoulderEndY
    );
    ctx.lineTo(spineX + narrowW, spineY + spineH);
    ctx.lineTo(spineX, spineY + spineH);
  } else {
    const rightEdge = spineX + topW;
    ctx.moveTo(spineX, spineY);
    ctx.lineTo(rightEdge, spineY);
    ctx.lineTo(rightEdge, spineY + spineH);
    ctx.lineTo(rightEdge - narrowW, spineY + spineH);
    ctx.lineTo(rightEdge - narrowW, shoulderEndY);
    ctx.bezierCurveTo(
      rightEdge - narrowW,
      shoulderStartY + (shoulderEndY - shoulderStartY) * 0.48,
      spineX,
      shoulderStartY + (shoulderEndY - shoulderStartY) * 0.52,
      spineX,
      shoulderStartY
    );
  }
  ctx.closePath();
  ctx.fill();

  const topCenterX = side === 'left' ? spineX + topW * 0.52 : spineX + topW * 0.48;
  const botCenterX = side === 'left' ? spineX + narrowW * 0.5 : spineX + topW - narrowW * 0.5;

  // Bold GullyCast "G" circular logo at top of spine
  drawGullyGEmblem(ctx, topCenterX, spineY + 56, 25, inkColor, stops[0]);

  // Giant ultra-condensed vertical masthead along upper tab
  const topMaxSpan = Math.max(120, shoulderStartY - spineY - 102);
  ctx.save();
  ctx.translate(topCenterX, spineY + 96);
  ctx.rotate(Math.PI / 2);
  ctx.fillStyle = inkColor;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `900 46px ${DISPLAY_FONT}`;
  ctx.fillText(labelTop, 0, 0, topMaxSpan);
  ctx.restore();

  // Subtle tracked vertical player rank label in lower strip
  ctx.save();
  ctx.translate(botCenterX, spineY + spineH * 0.65);
  ctx.rotate(Math.PI / 2);
  ctx.fillStyle = inkColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 17px ${BODY_FONT}`;
  ctx.fillText(ordinalRankLabel || 'TOP PLAYER', 0, 0, spineH * 0.3);
  ctx.restore();

  // Crisp hairline separator across lower strip above bottom impact number
  ctx.strokeStyle = inkColor;
  ctx.globalAlpha = 0.24 * alpha;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(botCenterX - narrowW * 0.24, spineY + spineH - 134);
  ctx.lineTo(botCenterX + narrowW * 0.24, spineY + spineH - 134);
  ctx.stroke();
  ctx.globalAlpha = alpha;

  ctx.save();
  ctx.translate(botCenterX, spineY + spineH - 66);
  ctx.rotate(Math.PI / 2);
  ctx.fillStyle = inkColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 24px ${BODY_FONT}`;
  ctx.fillText(scoreValue, 0, 0, 108);
  ctx.restore();

  ctx.restore();
}

function safeCardNum(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function drawNoPhotoWrappedCard(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  player: CareerCardPlayer,
  rank: number,
  originUrl: string,
  variant: 'obsidian' | 'cosmic'
) {
  const impact = Math.round(safeCardNum(player.impactScore));
  const runs = Math.round(safeCardNum(player.runs));
  const matches = Math.round(safeCardNum(player.matches));
  const safeName = (player.name || '').trim() || 'Player';
  const safeCity = (player.city || '').trim() || 'Local';
  const tier: RankTierInfo = getPlayerRankTier(impact);
  const isObsidian = variant === 'obsidian';

  // Outer studio ambient backdrop
  const bg = ctx.createRadialGradient(W * 0.5, H * 0.26, 40, W * 0.5, H * 0.5, H * 0.85);
  if (isObsidian) {
    bg.addColorStop(0, '#2B2050');
    bg.addColorStop(0.45, '#13121B');
    bg.addColorStop(1, '#08090D');
  } else {
    bg.addColorStop(0, '#32304C');
    bg.addColorStop(0.55, '#1D1D25');
    bg.addColorStop(1, '#121318');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  if (isObsidian) {
    const botGlow = ctx.createRadialGradient(W * 0.72, H * 0.94, 30, W * 0.72, H * 0.94, W * 0.55);
    botGlow.addColorStop(0, 'rgba(99, 102, 241, 0.28)');
    botGlow.addColorStop(1, 'rgba(9, 10, 15, 0)');
    ctx.fillStyle = botGlow;
    ctx.fillRect(0, 0, W, H);
  }
  drawStardustSpeckles(ctx, 20, 20, W - 40, H - 40, '#FFFFFF', 140, rank * 37 + 11);

  // Centered top rank headline
  ctx.fillStyle = '#9D9AE8';
  ctx.font = isObsidian ? `900 42px ${BODY_FONT}` : `600 42px ${BODY_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(isObsidian ? `Nº ${rank}` : `N.º ${rank}`, W / 2, 92);

  // Single standalone centered card (zero peeking card behind it)
  const cw = 788;
  const ch = 1024;
  const cx = (W - cw) / 2;
  const cy = 168;
  const radius = 38;

  // Clean soft ambient drop shadow
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.62)';
  ctx.shadowBlur = 46;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 22;
  drawCurvedSpineCardPath(ctx, cx, cy, cw, ch, radius, 'right');
  ctx.fillStyle = isObsidian ? '#0D0E10' : '#5856C4';
  ctx.fill();
  ctx.restore();

  // Clip main foreground card
  ctx.save();
  drawCurvedSpineCardPath(ctx, cx, cy, cw, ch, radius, 'right');
  ctx.clip();

  if (isObsidian) {
    ctx.fillStyle = '#0D0E10';
    ctx.fillRect(cx, cy, cw, ch);
    // Warm golden stardust diagonal shimmer matching obsidian reference card
    drawStardustSpeckles(ctx, cx + 80, cy + 40, cw - 90, ch - 80, '#E8C563', 520, rank * 97 + runs);
    drawStardustSpeckles(ctx, cx + 100, cy + 280, cw - 200, 420, '#FBE294', 240, rank * 53 + impact);
  } else {
    // Rich periwinkle-indigo -> royal violet atmospheric gradient matching cosmic reference card
    const bodyGrad = ctx.createRadialGradient(cx + cw * 0.72, cy + ch * 0.16, 40, cx + cw * 0.42, cy + ch * 0.56, cw * 1.15);
    bodyGrad.addColorStop(0, '#7B82D4');
    bodyGrad.addColorStop(0.38, '#5E58C6');
    bodyGrad.addColorStop(0.76, '#5D48C4');
    bodyGrad.addColorStop(1, '#4946AE');
    ctx.fillStyle = bodyGrad;
    ctx.fillRect(cx, cy, cw, ch);
    drawStardustSpeckles(ctx, cx + 80, cy + 160, cw - 120, ch - 260, '#F1F5F9', 420, rank * 83 + impact);
  }

  // Seamless left vertical gradient ribbon spine with S-curve pinch
  const topSpineW = 122;
  const botSpineW = 84;
  drawVerticalRibbonSpine(
    ctx,
    cx,
    cy,
    topSpineW,
    botSpineW,
    ch,
    'left',
    isObsidian ? ['#FBD87F', '#8DB8EE', '#7CA63B'] : ['#9197DD', '#887AD1', '#97C0AF'],
    '#0C0E14',
    String(impact),
    'GULLY2026',
    `TOP PLAYER Nº${rank}`,
    isObsidian ? 1 : 0.88
  );

  // Main Right Content Column
  const rx = cx + topSpineW + 40;
  const rw = cw - topSpineW - 84;

  // Giant bold Player Name (clean tight headline; auto-splits long multi-word names)
  const nameWords = safeName.split(/\s+/).filter(Boolean);
  let nameLine1 = safeName;
  let nameLine2 = '';
  const shouldTwoLine = nameWords.length >= 2 && (!isObsidian || safeName.length > 14);
  if (shouldTwoLine) {
    nameLine1 = nameWords.slice(0, Math.ceil(nameWords.length / 2)).join(' ');
    nameLine2 = nameWords.slice(Math.ceil(nameWords.length / 2)).join(' ');
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  if (nameLine2) {
    const face = isObsidian ? DISPLAY_FONT : BODY_FONT;
    const wt = isObsidian ? '900' : '600';
    const nSize = Math.min(
      fitText(ctx, nameLine1, rw, 98, 34, face, wt),
      fitText(ctx, nameLine2, rw, 98, 34, face, wt)
    );
    ctx.font = `${wt} ${nSize}px ${face}`;
    ctx.fillText(nameLine1, rx, cy + 256, rw);
    ctx.fillText(nameLine2, rx, cy + 356, rw);
  } else {
    const face = isObsidian ? DISPLAY_FONT : BODY_FONT;
    const wt = isObsidian ? '900' : '600';
    const nSize = fitText(ctx, nameLine1, rw, 112, 34, face, wt);
    ctx.font = `${wt} ${nSize}px ${face}`;
    ctx.fillText(nameLine1, rx, cy + 322, rw);
  }

  // Crisp thin horizontal rule
  const divY = cy + 448;
  ctx.strokeStyle = 'rgba(255,255,255,0.72)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(rx, divY);
  ctx.lineTo(cx + cw - 46, divY);
  ctx.stroke();

  // Clean 2×2 Stat Grid matching exact reference spacing
  const col2X = rx + rw * 0.54;
  const col1MaxW = rw * 0.5 - 12;
  const col2MaxW = rw * 0.46;
  const row1Y = divY + 60;
  const row2Y = divY + 226;

  const drawStatCell = (sx: number, sy: number, maxW: number, label: string, val: string, subVal?: string) => {
    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    ctx.font = `700 16px ${BODY_FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(label, sx, sy, maxW);

    const valWeight = isObsidian ? '800' : '600';
    const valFitW = subVal ? maxW * 0.64 : maxW;
    const valSize = fitText(ctx, val, valFitW, 56, 28, BODY_FONT, valWeight);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `${valWeight} ${valSize}px ${BODY_FONT}`;
    ctx.fillText(val, sx, sy + 64, valFitW);
    if (subVal) {
      const vw = Math.min(valFitW, ctx.measureText(val).width);
      ctx.fillStyle = 'rgba(255,255,255,0.76)';
      ctx.font = `600 ${Math.min(30, Math.round(valSize * 0.58))}px ${BODY_FONT}`;
      ctx.fillText(subVal, sx + vw + 4, sy + 62, Math.max(40, maxW - vw - 4));
    }
  };

  drawStatCell(rx, row1Y, col1MaxW, 'HOME GROUND', safeCity.slice(0, 14));
  drawStatCell(col2X, row1Y, col2MaxW, 'MATCHES PLAYED', String(matches));
  drawStatCell(rx, row2Y, col1MaxW, 'RUNS SCORED', String(runs));
  drawStatCell(
    col2X,
    row2Y,
    col2MaxW,
    'IMPACT POWER',
    String(impact),
    tier.nextPoints ? `/${tier.nextPoints}` : '/MAX'
  );

  // Minimal bottom corner: small crisp Rank Tier Crest logo only (no achievement clutter)
  const footY = cy + ch - 178;
  const thumbSize = 114;
  drawRoundedBox(ctx, rx, footY, thumbSize, thumbSize, 10);
  ctx.fillStyle = isObsidian ? '#16181F' : '#0A0B10';
  ctx.fill();
  // Brushed silver metallic rim on small tier thumbnail
  drawRoundedBox(ctx, rx, footY, thumbSize, thumbSize, 10);
  const thumbRim = ctx.createLinearGradient(rx, footY, rx + thumbSize, footY + thumbSize);
  thumbRim.addColorStop(0, 'rgba(255,255,255,0.62)');
  thumbRim.addColorStop(0.42, 'rgba(148,163,184,0.22)');
  thumbRim.addColorStop(0.78, 'rgba(226,232,240,0.48)');
  thumbRim.addColorStop(1, 'rgba(255,255,255,0.68)');
  ctx.strokeStyle = thumbRim;
  ctx.lineWidth = 2.2;
  ctx.stroke();

  drawRankTierCrestOnCanvas(ctx, tier, rx + thumbSize / 2, footY + thumbSize / 2, 34);

  // Subtle single-line tier label beside small emblem
  const metaX = rx + thumbSize + 24;
  const metaMaxW = Math.max(120, rw - thumbSize - 24);
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.font = `700 15px ${BODY_FONT}`;
  ctx.fillText('RANK TIER', metaX, footY + 46, metaMaxW);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `${isObsidian ? '800' : '600'} 32px ${BODY_FONT}`;
  ctx.fillText(tier.label, metaX, footY + 86, metaMaxW);

  ctx.restore();

  // Crisp multi-stop machined silver perimeter bevel highlight
  drawCurvedSpineCardPath(ctx, cx, cy, cw, ch, radius, 'right');
  const cardRim = ctx.createLinearGradient(cx, cy, cx + cw, cy + ch);
  cardRim.addColorStop(0, isObsidian ? 'rgba(255,255,255,0.44)' : 'rgba(255,255,255,0.58)');
  cardRim.addColorStop(0.28, 'rgba(203,213,225,0.16)');
  cardRim.addColorStop(0.55, 'rgba(255,255,255,0.08)');
  cardRim.addColorStop(0.84, 'rgba(226,232,240,0.34)');
  cardRim.addColorStop(1, 'rgba(255,255,255,0.48)');
  ctx.strokeStyle = cardRim;
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Subtle micro site footer
  ctx.fillStyle = 'rgba(255,255,255,0.36)';
  ctx.font = `600 17px ${BODY_FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(originUrl.replace(/^https?:\/\//, ''), W / 2, H - 52);
}

/** Photorealistic 3D liquid-titanium & cobalt-chrome Phantom half-mask with sculpted cheekbones, brow ridge, metallic thickness edge & recessed eye cutouts. */
function drawChromeMaskEmblem(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale: number, rot: number) {
  const traceMask = (ox = 0, oy = 0) => {
    ctx.beginPath();
    // Swept domed forehead
    ctx.moveTo(ox, oy - 68);
    ctx.bezierCurveTo(ox + 32, oy - 68, ox + 58, oy - 48, ox + 64, oy - 14);
    // Right temple sweeping down to flared cheek wing
    ctx.bezierCurveTo(ox + 68, oy + 14, ox + 62, oy + 46, ox + 46, oy + 72);
    // Deep scalloped right cheek cutout sweeping up to sharp nose bridge arch
    ctx.bezierCurveTo(ox + 34, oy + 42, ox + 20, oy + 16, ox + 4, oy + 16);
    ctx.lineTo(ox - 4, oy + 16);
    // Scalloped left cheek arch down to left pointed wing
    ctx.bezierCurveTo(ox - 20, oy + 16, ox - 34, oy + 42, ox - 46, oy + 72);
    // Left cheek curving up over temple back to forehead dome
    ctx.bezierCurveTo(ox - 62, oy + 46, ox - 68, oy + 14, ox - 64, oy - 14);
    ctx.bezierCurveTo(ox - 58, oy - 48, ox - 32, oy - 68, ox, oy - 68);
    ctx.closePath();
  };

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  ctx.scale(scale, scale);

  // 1) Deep floating cast shadow on card beneath mask
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetX = 6;
  ctx.shadowOffsetY = 14;
  traceMask(0, 0);
  ctx.fillStyle = '#030712';
  ctx.fill();
  ctx.restore();

  // 2) Extruded 3D metallic edge thickness shell shifted down-right
  traceMask(3.5, 4.5);
  const edgeShell = ctx.createLinearGradient(-56, -48, 56, 66);
  edgeShell.addColorStop(0, '#0F172A');
  edgeShell.addColorStop(0.5, '#0284C7');
  edgeShell.addColorStop(1, '#F59E0B');
  ctx.fillStyle = edgeShell;
  ctx.fill();

  // 3) Main sculpted mask clipped so internal studio reflections stay razor crisp
  ctx.save();
  traceMask(0, 0);
  ctx.clip();

  // Base liquid-cobalt mirror body
  const bodyGrad = ctx.createLinearGradient(-64, -68, 62, 68);
  bodyGrad.addColorStop(0, '#0B132B');
  bodyGrad.addColorStop(0.18, '#1E3A8A');
  bodyGrad.addColorStop(0.38, '#0284C7');
  bodyGrad.addColorStop(0.54, '#050C1D');
  bodyGrad.addColorStop(0.74, '#1D4ED8');
  bodyGrad.addColorStop(0.9, '#38BDF8');
  bodyGrad.addColorStop(1, '#0F172A');
  ctx.fillStyle = bodyGrad;
  ctx.fillRect(-76, -78, 152, 160);

  // Overhead studio softbox dome reflection (silver -> cyan -> hot white crown)
  const crownGlow = ctx.createRadialGradient(-18, -42, 4, -8, -32, 62);
  crownGlow.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
  crownGlow.addColorStop(0.26, 'rgba(186, 230, 253, 0.85)');
  crownGlow.addColorStop(0.54, 'rgba(56, 189, 248, 0.42)');
  crownGlow.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = crownGlow;
  ctx.fillRect(-76, -78, 152, 110);

  // Warm gold-horizon bounce reflection sweeping along right crown/temple
  const warmBounce = ctx.createRadialGradient(28, -36, 4, 24, -22, 48);
  warmBounce.addColorStop(0, 'rgba(254, 240, 138, 0.72)');
  warmBounce.addColorStop(0.38, 'rgba(56, 189, 248, 0.35)');
  warmBounce.addColorStop(1, 'rgba(29, 78, 216, 0)');
  ctx.fillStyle = warmBounce;
  ctx.fillRect(-10, -76, 86, 96);

  // Deep shadow crease dividing forehead dome and eye plane
  ctx.fillStyle = 'rgba(2, 6, 23, 0.56)';
  ctx.beginPath();
  ctx.ellipse(-28, -14, 28, 15, 0.24, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(28, -14, 28, 15, -0.24, 0, Math.PI * 2);
  ctx.fill();

  // Sculpted high cheekbones (bright electric azure + icy white mirror sweep)
  const leftCheek = ctx.createLinearGradient(-60, -2, -16, 48);
  leftCheek.addColorStop(0, '#FFFFFF');
  leftCheek.addColorStop(0.35, '#38BDF8');
  leftCheek.addColorStop(0.76, '#1E40AF');
  leftCheek.addColorStop(1, '#020617');
  ctx.fillStyle = leftCheek;
  ctx.beginPath();
  ctx.moveTo(-62, -2);
  ctx.bezierCurveTo(-48, 8, -28, 8, -14, 4);
  ctx.bezierCurveTo(-24, 28, -38, 48, -46, 70);
  ctx.bezierCurveTo(-58, 44, -64, 22, -62, -2);
  ctx.closePath();
  ctx.fill();

  const rightCheek = ctx.createLinearGradient(14, 4, 62, 54);
  rightCheek.addColorStop(0, '#0F172A');
  rightCheek.addColorStop(0.34, '#2563EB');
  rightCheek.addColorStop(0.72, '#7DD3FC');
  rightCheek.addColorStop(1, '#FDE68A');
  ctx.fillStyle = rightCheek;
  ctx.beginPath();
  ctx.moveTo(62, -2);
  ctx.bezierCurveTo(48, 8, 28, 8, 14, 4);
  ctx.bezierCurveTo(24, 28, 38, 48, 46, 70);
  ctx.bezierCurveTo(58, 44, 64, 22, 62, -2);
  ctx.closePath();
  ctx.fill();

  // Razor-sharp sculpted central nose bridge specular ridge
  const noseGrad = ctx.createLinearGradient(-10, -26, 10, 16);
  noseGrad.addColorStop(0, 'rgba(255,255,255,0.95)');
  noseGrad.addColorStop(0.42, 'rgba(125,211,252,0.8)');
  noseGrad.addColorStop(0.58, 'rgba(15,23,42,0.9)');
  noseGrad.addColorStop(1, 'rgba(56,189,248,0.45)');
  ctx.fillStyle = noseGrad;
  ctx.beginPath();
  ctx.moveTo(0, -32);
  ctx.lineTo(10, 12);
  ctx.lineTo(0, 18);
  ctx.lineTo(-10, 12);
  ctx.closePath();
  ctx.fill();

  // Crisp glossy specular brow arcs catching overhead light
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-48, -24);
  ctx.quadraticCurveTo(-26, -34, -8, -18);
  ctx.moveTo(8, -18);
  ctx.quadraticCurveTo(26, -34, 48, -24);
  ctx.stroke();

  // 4) Recessed beveled 3D eye sockets + crisp almond cutouts + lower-lid catchlights
  const drawEyeCutout = (ex: number, ey: number, angle: number) => {
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(angle);

    // Outer recessed bevel shadow
    ctx.beginPath();
    ctx.moveTo(-19, 1);
    ctx.quadraticCurveTo(-4, -12, 17, -4);
    ctx.quadraticCurveTo(4, 11, -19, 1);
    ctx.closePath();
    ctx.fillStyle = 'rgba(2, 6, 23, 0.9)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Inner dark void eye slot
    ctx.beginPath();
    ctx.moveTo(-16, 0.5);
    ctx.quadraticCurveTo(-3, -9.5, 14, -3);
    ctx.quadraticCurveTo(3, 8.5, -16, 0.5);
    ctx.closePath();
    ctx.fillStyle = '#03050A';
    ctx.fill();

    // Razor-thin silver catchlight along lower inner eyelid edge
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.82)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-11, 3);
    ctx.quadraticCurveTo(1, 7.2, 11, -0.5);
    ctx.stroke();
    ctx.restore();
  };

  drawEyeCutout(-26, -12, 0.28);
  drawEyeCutout(26, -12, -0.28);

  // Subtle curved glossy horizontal specular strip across top crown
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.68)';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(-36, -50);
  ctx.quadraticCurveTo(-6, -64, 24, -52);
  ctx.stroke();

  ctx.restore();

  // 5) Crisp Fresnel metallic silver-to-azure-to-gold outer rim highlight
  traceMask(0, 0);
  const rimGrad = ctx.createLinearGradient(-64, -64, 58, 70);
  rimGrad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  rimGrad.addColorStop(0.32, 'rgba(125, 211, 252, 0.85)');
  rimGrad.addColorStop(0.68, 'rgba(29, 78, 216, 0.72)');
  rimGrad.addColorStop(1, 'rgba(254, 240, 138, 0.92)');
  ctx.strokeStyle = rimGrad;
  ctx.lineWidth = 2.4;
  ctx.stroke();

  ctx.restore();
}

function drawPhotoWrappedCard(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  player: CareerCardPlayer,
  img: HTMLImageElement | null,
  rank: number,
  originUrl: string,
  variant: 'halo' | 'noir' | 'phantom'
) {
  const impact = Math.round(safeCardNum(player.impactScore));
  const runs = Math.round(safeCardNum(player.runs));
  const sixes = Math.round(safeCardNum(player.sixes));
  const wickets = Math.round(safeCardNum(player.wickets));
  const matches = Math.round(safeCardNum(player.matches));
  const strikeRate = safeCardNum(player.strikeRate);
  const safeName = (player.name || '').trim() || 'Player';
  const tier: RankTierInfo = getPlayerRankTier(impact);
  const initials = getInitials(safeName);
  const isHalo = variant === 'halo';
  const isPhantom = variant === 'phantom';

  // Outer studio frame
  const bg = ctx.createRadialGradient(W * 0.5, H * 0.35, 60, W * 0.5, H * 0.5, H * 0.85);
  if (isHalo) {
    bg.addColorStop(0, '#252340');
    bg.addColorStop(0.55, '#13141C');
    bg.addColorStop(1, '#090A10');
  } else {
    bg.addColorStop(0, '#261C46');
    bg.addColorStop(0.5, '#101118');
    bg.addColorStop(1, '#07080C');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  if (isPhantom) {
    const botGlow = ctx.createRadialGradient(W * 0.82, H * 0.94, 30, W * 0.82, H * 0.94, W * 0.55);
    botGlow.addColorStop(0, 'rgba(245, 198, 92, 0.24)');
    botGlow.addColorStop(1, 'rgba(9, 10, 15, 0)');
    ctx.fillStyle = botGlow;
    ctx.fillRect(0, 0, W, H);
  }
  drawStardustSpeckles(ctx, 30, 30, W - 60, H - 60, '#CBD5E1', 260, rank * 71 + 19);

  // Header Typography
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (isHalo) {
    ctx.fillStyle = '#9D9AE8';
    ctx.font = `900 44px ${BODY_FONT}`;
    ctx.fillText(`Nº ${rank}`, W / 2, 98);
  } else {
    ctx.fillStyle = '#AEA9F0';
    ctx.font = `900 50px ${BODY_FONT}`;
    ctx.fillText(rank === 1 ? 'Your top player' : `Ground Rank #${rank}`, W / 2, 82);
    ctx.fillStyle = 'rgba(255,255,255,0.84)';
    ctx.font = `600 24px ${BODY_FONT}`;
    ctx.fillText(
      `You scored ${runs} runs & ${wickets} wickets`,
      W / 2,
      132,
      W - 108
    );
    ctx.fillText(
      `across ${matches} matches this season.`,
      W / 2,
      162,
      W - 108
    );
  }

  const cw = 784;
  const ch = 996;
  const cx = (W - cw) / 2;
  const cy = isHalo ? 182 : 212;
  const radius = 38;

  // Drop shadow behind card
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.66)';
  ctx.shadowBlur = 46;
  ctx.shadowOffsetY = 20;
  drawCurvedSpineCardPath(ctx, cx, cy, cw, ch, radius, 'left');
  ctx.fillStyle = '#0A0B0F';
  ctx.fill();
  ctx.restore();

  // Clip main foreground card (sweeping top-left curve + RIGHT vertical spine)
  ctx.save();
  drawCurvedSpineCardPath(ctx, cx, cy, cw, ch, radius, 'left');
  ctx.clip();

  if (isHalo) {
    const haloGrad = ctx.createLinearGradient(cx + 80, cy, cx + cw * 0.55, cy + ch);
    haloGrad.addColorStop(0, '#FCE7AF');
    haloGrad.addColorStop(0.28, '#9FA3E8');
    haloGrad.addColorStop(0.64, '#5658C8');
    haloGrad.addColorStop(1, '#4C3FB5');
    ctx.fillStyle = haloGrad;
    ctx.fillRect(cx, cy, cw, ch);
    drawStardustSpeckles(ctx, cx + 20, cy + 440, cw - 120, ch - 460, '#FFFFFF', 260, rank * 51 + 7);
  } else {
    ctx.fillStyle = isPhantom ? '#090A0C' : '#0B0C0E';
    ctx.fillRect(cx, cy, cw, ch);
    if (isPhantom) {
      drawStardustSpeckles(ctx, cx + 20, cy + 120, cw - 130, ch - 180, '#F1F5F9', 360, rank * 41 + 9);
    }
  }

  // Right vertical gradient spine with S-curve pinch
  const topSpineW = 120;
  const botSpineW = 84;
  const spineStops: [string, string, string] = isHalo
    ? ['#FBEAC2', '#A4A4E6', '#B5DFCF']
    : isPhantom
      ? ['#8177E6', '#9FC8F5', '#F9D078']
      : ['#8A80E8', '#B2C8F2', '#C9ECF0'];

  drawVerticalRibbonSpine(
    ctx,
    cx + cw - topSpineW,
    cy,
    topSpineW,
    botSpineW,
    ch,
    'right',
    spineStops,
    '#0C0E14',
    String(impact),
    'GULLY2026',
    `#${rank} TOP PLAYER`,
    isHalo ? 0.9 : 1
  );

  // Centered Circular Metallic-Ringed Portrait
  const pDiam = 424;
  const pR = pDiam / 2;
  const pCx = cx + (cw - topSpineW) * 0.5 + 8;
  const pCy = cy + 278;

  ctx.save();
  ctx.beginPath();
  ctx.arc(pCx, pCy, pR, 0, Math.PI * 2);
  ctx.clip();

  if (img) {
    drawCoverImage(ctx, img, pCx - pR, pCy - pR, pDiam, pDiam, 0.16);
  } else {
    ctx.fillStyle = isHalo ? '#F8FAFC' : '#131620';
    ctx.fillRect(pCx - pR, pCy - pR, pDiam, pDiam);

    if (isHalo) {
      // Faceted 3D electric double-bolt emblem with specular bevels & soft disc shadow
      ctx.save();
      ctx.shadowColor = 'rgba(2, 132, 199, 0.34)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 10;

      const boltGradL = ctx.createLinearGradient(pCx - 115, pCy - 72, pCx + 24, pCy + 48);
      boltGradL.addColorStop(0, '#7DD3FC');
      boltGradL.addColorStop(0.35, '#0EA5E9');
      boltGradL.addColorStop(0.75, '#0284C7');
      boltGradL.addColorStop(1, '#1E40AF');
      ctx.fillStyle = boltGradL;
      ctx.beginPath();
      ctx.moveTo(pCx - 112, pCy - 20);
      ctx.lineTo(pCx - 10, pCy - 66);
      ctx.lineTo(pCx - 28, pCy + 2);
      ctx.lineTo(pCx + 20, pCy - 14);
      ctx.lineTo(pCx - 56, pCy + 44);
      ctx.lineTo(pCx - 22, pCy + 4);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.9)';
      ctx.lineWidth = 2;
      ctx.stroke();

      const boltGradR = ctx.createLinearGradient(pCx - 10, pCy - 14, pCx + 114, pCy + 66);
      boltGradR.addColorStop(0, '#E0F2FE');
      boltGradR.addColorStop(0.32, '#38BDF8');
      boltGradR.addColorStop(0.7, '#0284C7');
      boltGradR.addColorStop(1, '#1D4ED8');
      ctx.fillStyle = boltGradR;
      ctx.beginPath();
      ctx.moveTo(pCx + 10, pCy - 12);
      ctx.lineTo(pCx + 114, pCy - 58);
      ctx.lineTo(pCx + 42, pCy + 14);
      ctx.lineTo(pCx + 86, pCy + 66);
      ctx.lineTo(pCx - 10, pCy + 18);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    } else {
      drawGullyGEmblem(ctx, pCx, pCy - 24, 72, '#1F2433', '#A7B5F8');
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.font = `900 42px ${DISPLAY_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(initials, pCx, pCy + 104);
    }
  }
  ctx.restore();

  // Multi-layered machined brushed-silver metallic portrait bezel ring
  // 1) Outer subtle ambient shadow lifting metal ring off the card
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.52)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.65)';
  ctx.lineWidth = 11.5;
  ctx.beginPath();
  ctx.arc(pCx, pCy, pR + 1, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // 2) Wide brushed chrome band with alternating light/dark cylindrical reflections
  const silverBand = ctx.createLinearGradient(pCx - pR, pCy - pR, pCx + pR, pCy + pR);
  silverBand.addColorStop(0, '#FFFFFF');
  silverBand.addColorStop(0.16, '#CBD5E1');
  silverBand.addColorStop(0.32, '#475569');
  silverBand.addColorStop(0.48, '#FFFFFF');
  silverBand.addColorStop(0.64, '#94A3B8');
  silverBand.addColorStop(0.79, '#334155');
  silverBand.addColorStop(0.92, '#E2E8F0');
  silverBand.addColorStop(1, '#FFFFFF');
  ctx.strokeStyle = silverBand;
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.arc(pCx, pCy, pR, 0, Math.PI * 2);
  ctx.stroke();

  // 3) Inner recessed bevel shadow lip separating metal bezel from photo
  ctx.strokeStyle = 'rgba(2, 6, 23, 0.55)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(pCx, pCy, pR - 4.4, 0, Math.PI * 2);
  ctx.stroke();

  // 4) Razor-sharp Fresnel bright white specular glints on opposing arcs
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(pCx, pCy, pR + 2.8, Math.PI * 1.06, Math.PI * 1.62);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(pCx, pCy, pR + 2.6, Math.PI * 0.14, Math.PI * 0.44);
  ctx.stroke();
  ctx.restore();

  // Bold Condensed Player Name below portrait
  const contentX = cx + 48;
  const contentMaxW = cw - topSpineW - 86;
  const nameY = cy + 656;
  const nSize = fitText(ctx, safeName, contentMaxW, 102, 34, DISPLAY_FONT, '900');

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  if (isHalo) {
    ctx.fillStyle = '#FFFFFF';
  } else if (isPhantom) {
    const nGrad = ctx.createLinearGradient(contentX, 0, contentX + contentMaxW, 0);
    nGrad.addColorStop(0, '#FFFFFF');
    nGrad.addColorStop(0.58, '#E2E8F0');
    nGrad.addColorStop(1, '#DDD6FE');
    ctx.fillStyle = nGrad;
  } else {
    ctx.fillStyle = '#B3ACF2';
  }
  ctx.font = `900 ${nSize}px ${DISPLAY_FONT}`;
  ctx.fillText(safeName, contentX, nameY, contentMaxW);

  // Crisp thin horizontal rule
  const divY = cy + 728;
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(contentX, divY);
  ctx.lineTo(cx + cw - topSpineW - 38, divY);
  ctx.stroke();

  // Clean 2-column bottom stats (NO loud achievement pill banner)
  const c2X = contentX + contentMaxW * 0.44;
  const col1MaxW = contentMaxW * 0.41;
  const col2MaxW = Math.max(120, cx + cw - topSpineW - 102 - c2X);
  const statLabelY = divY + 56;
  const statValY = divY + 128;

  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.font = `800 17px ${BODY_FONT}`;
  ctx.fillText(isHalo ? 'RUNS · SIXES' : 'STRIKE RATE', contentX, statLabelY, col1MaxW);
  ctx.fillText(isHalo ? 'WORLD RANK' : 'IMPACT PTS', c2X, statLabelY, col2MaxW);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `900 58px ${BODY_FONT}`;
  ctx.fillText(isHalo ? `${runs} · ${sixes}` : `${strikeRate.toFixed(0)}`, contentX, statValY, col1MaxW);
  ctx.fillText(isHalo ? `#${rank}` : impact.toLocaleString(), c2X, statValY, col2MaxW);

  // Small clean Rank Tier logo emblem only (no achievement badge text/pill)
  drawRankTierCrestOnCanvas(ctx, tier, cx + cw - topSpineW - 56, divY + 104, 24);

  ctx.restore();

  // Crisp multi-stop metallic silver outer rim highlight
  drawCurvedSpineCardPath(ctx, cx, cy, cw, ch, radius, 'left');
  const cardRim = ctx.createLinearGradient(cx, cy, cx + cw, cy + ch);
  cardRim.addColorStop(0, 'rgba(255,255,255,0.52)');
  cardRim.addColorStop(0.26, 'rgba(203,213,225,0.18)');
  cardRim.addColorStop(0.55, 'rgba(255,255,255,0.09)');
  cardRim.addColorStop(0.84, 'rgba(226,232,240,0.36)');
  cardRim.addColorStop(1, 'rgba(255,255,255,0.52)');
  ctx.strokeStyle = cardRim;
  ctx.lineWidth = 2.2;
  ctx.stroke();

  if (isPhantom) {
    // Signature sculpted 3D cobalt-chrome Phantom masks overlapping exact reference corners
    drawChromeMaskEmblem(ctx, cx + cw - 166, cy + 72, 1.02, 0.28);
    drawChromeMaskEmblem(ctx, cx + 46, cy + 412, 1.08, -0.34);
    drawChromeMaskEmblem(ctx, cx + cw - 172, cy + ch - 76, 1.04, 0.26);
    // Crisp supporting elongated chrome stars framing the masks
    drawChromeSparkle(ctx, cx + cw - 208, cy + 28, 34, -0.06, 1.28);
    drawChromeSparkle(ctx, cx + 68, cy + 318, 28, 0.08, 1.22);
    drawChromeSparkle(ctx, pCx - 42, cy + 768, 30, -0.04, 1.3);
    drawChromeSparkle(ctx, cx + 44, cy + ch - 118, 26, 0.05, 1.24);
    drawChromeSparkle(ctx, W - 78, cy + 382, 22, -0.05, 1.22);
    drawChromeSparkle(ctx, 84, cy + 92, 20, 0.06, 1.2);
  } else {
    // Photorealistic elongated 3D chrome star flares matching Halo / Noir reference cards
    drawChromeSparkle(ctx, cx + cw - 122, cy + 46, 54, -0.03, 1.34);
    drawChromeSparkle(ctx, cx + 68, cy + 394, 58, 0.02, 1.32);
    drawChromeSparkle(ctx, cx + cw - 124, cy + ch - 42, 60, -0.02, 1.36);
    // Twin satellite sparkles beside portrait ring
    drawChromeSparkle(ctx, cx + 132, cy + 318, 28, -0.06, 1.26);
    drawChromeSparkle(ctx, cx + 150, cy + 344, 18, 0.08, 1.2);
    // Sharp micro glint above player name & near silver ring edge
    drawChromeSparkle(ctx, pCx + 44, cy + 544, 30, 0.04, 1.3);
    drawChromeSparkle(ctx, pCx + 154, cy + 128, 24, -0.05, 1.26);
    // Outer ambient micro stars floating around frame
    drawChromeSparkle(ctx, 74, cy + 124, 20, 0.05, 1.24);
    drawChromeSparkle(ctx, W - 72, cy + 360, 24, -0.04, 1.28);
    drawChromeSparkle(ctx, 96, cy + ch - 110, 26, 0.04, 1.26);
  }

  ctx.fillStyle = 'rgba(255,255,255,0.36)';
  ctx.font = `600 17px ${BODY_FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(originUrl.replace(/^https?:\/\//, ''), W / 2, H - 48);
}

function drawSolarEclipseCard(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  player: CareerCardPlayer,
  rank: number,
  originUrl: string
) {
  const impact = Math.round(safeCardNum(player.impactScore));
  const safeName = (player.name || '').trim() || 'Player';
  const tier: RankTierInfo = getPlayerRankTier(impact);

  // Full-bleed fiery crimson -> tangerine -> warm gold diagonal solar aura
  ctx.fillStyle = '#160A07';
  ctx.fillRect(0, 0, W, H);

  const glowTR = ctx.createRadialGradient(W * 0.88, H * 0.14, 40, W * 0.72, H * 0.34, W * 0.96);
  glowTR.addColorStop(0, '#F7C652');
  glowTR.addColorStop(0.28, '#F96B16');
  glowTR.addColorStop(0.62, '#DF1F0D');
  glowTR.addColorStop(1, 'rgba(22,10,7,0)');
  ctx.fillStyle = glowTR;
  ctx.fillRect(0, 0, W, H);

  const glowBL = ctx.createRadialGradient(W * 0.14, H * 0.84, 50, W * 0.3, H * 0.7, W * 0.9);
  glowBL.addColorStop(0, '#F5B53B');
  glowBL.addColorStop(0.32, '#FA6D14');
  glowBL.addColorStop(0.64, '#E0210E');
  glowBL.addColorStop(1, 'rgba(22,10,7,0)');
  ctx.fillStyle = glowBL;
  ctx.fillRect(0, 0, W, H);

  const coronaRim = ctx.createRadialGradient(W * 0.5, H * 0.5, W * 0.22, W * 0.5, H * 0.5, W * 0.54);
  coronaRim.addColorStop(0, 'rgba(0,0,0,0)');
  coronaRim.addColorStop(0.55, 'rgba(255,95,20,0.44)');
  coronaRim.addColorStop(1, 'rgba(255,190,65,0)');
  ctx.fillStyle = coronaRim;
  ctx.fillRect(0, 0, W, H);

  // Soft feathered matte-black eclipse oval center
  ctx.save();
  ctx.translate(W / 2, H / 2 - 12);
  ctx.scale(1, 1.34);
  const eclipseGrad = ctx.createRadialGradient(0, 0, 200, 0, 0, 362);
  eclipseGrad.addColorStop(0, '#130D0B');
  eclipseGrad.addColorStop(0.75, '#150E0B');
  eclipseGrad.addColorStop(0.91, 'rgba(21,14,11,0.72)');
  eclipseGrad.addColorStop(1, 'rgba(21,14,11,0)');
  ctx.fillStyle = eclipseGrad;
  ctx.beginPath();
  ctx.arc(0, 0, 362, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Tactile fine film grain matching reference poster
  drawStardustSpeckles(ctx, 0, 0, W, H, '#FFFDF7', 420, rank * 131 + impact);

  // Minimal Center Eclipse Typography
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const nameSize = fitText(ctx, safeName, 480, 38, 24, BODY_FONT, '700');
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = `700 ${nameSize}px ${BODY_FONT}`;
  ctx.fillText(safeName, W / 2, H / 2 - 166, 480);

  const bigNum = impact.toLocaleString();
  const numSize = fitText(ctx, bigNum, 580, 182, 72, BODY_FONT, '900');
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `900 ${numSize}px ${BODY_FONT}`;
  ctx.fillText(bigNum, W / 2, H / 2 - 8, 580);

  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.font = `700 32px ${BODY_FONT}`;
  ctx.fillText('impact points this season', W / 2, H / 2 + 128, 520);

  // Small clean rank tier logo tucked subtly below caption
  drawRankTierCrestOnCanvas(ctx, tier, W / 2, H / 2 + 216, 26);

  // Bottom corners: crisp white circular GullyCast "G" emblem (no wave icon) + stacked year/brand
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  drawGullyGEmblem(ctx, 88, H - 78, 32, '#FFFFFF', '#D91F0E');
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 26px ${BODY_FONT}`;
  ctx.fillText('2026', 136, H - 82);
  ctx.fillText('GullyCast', 136, H - 52);

  ctx.textAlign = 'right';
  ctx.font = `800 38px ${BODY_FONT}`;
  ctx.fillText(`Rank #${rank}`, W - 56, H - 62);
  ctx.font = `600 17px ${BODY_FONT}`;
  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.fillText(originUrl.replace(/^https?:\/\//, ''), W - 56, H - 34);
}

function renderCardOnCanvas(
  canvas: HTMLCanvasElement,
  rawPlayer: CareerCardPlayer,
  img: HTMLImageElement | null,
  options: CareerCardRenderOptions = {}
): void {
  const W = 1080;
  const H = 1350;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  const player = sanitizeCardPlayer(rawPlayer);
  const style = options.style || 'statcard';
  const rank = Math.max(1, Math.floor(normalizeCardStat(options.rank ?? player.rank) || 1));
  const statLabel = options.statLabel || 'IMPACT SCORE';
  const statValue = options.statValue || String(player.impactScore);
  const originUrl = options.originUrl || 'gullycast.app';

  if (style === 'wrapped-obsidian') {
    drawNoPhotoWrappedCard(ctx, W, H, player, rank, originUrl, 'obsidian');
  } else if (style === 'wrapped-cosmic') {
    drawNoPhotoWrappedCard(ctx, W, H, player, rank, originUrl, 'cosmic');
  } else if (style === 'wrapped-halo') {
    drawPhotoWrappedCard(ctx, W, H, player, img, rank, originUrl, 'halo');
  } else if (style === 'wrapped-noir') {
    drawPhotoWrappedCard(ctx, W, H, player, img, rank, originUrl, 'noir');
  } else if (style === 'wrapped-phantom') {
    drawPhotoWrappedCard(ctx, W, H, player, img, rank, originUrl, 'phantom');
  } else if (style === 'solar-eclipse') {
    drawSolarEclipseCard(ctx, W, H, player, rank, originUrl);
  } else if (style === 'potm') {
    drawPotmCard(ctx, W, H, player, img, rank, statLabel, statValue, originUrl);
  } else if (style === 'statcard') {
    drawStatCard(ctx, W, H, player, img, rank, statLabel, statValue, originUrl);
  } else if (style === 'oneofkind') {
    drawOneOfKindCard(ctx, W, H, player, img, rank, originUrl, options.customTitle, options.customQuote);
  } else if (style === 'notorious') {
    drawNotoriousCard(ctx, W, H, player, img, rank, originUrl, options.customTitle, options.customQuote);
  } else {
    drawPodiumCard(ctx, W, H, player, img, rank, statLabel, statValue, originUrl);
  }

  if (options.lockedPreview) {
    const metaPrice = CARD_TEMPLATES.find((t) => t.id === style)?.priceInr || 10;
    drawLockedWatermark(ctx, W, H, options.priceInr || metaPrice);
  }
}

function drawCareerCard(
  player: CareerCardPlayer,
  img: HTMLImageElement | null,
  options: CareerCardRenderOptions = {}
): string {
  const canvas = document.createElement('canvas');
  renderCardOnCanvas(canvas, player, img, options);
  return canvas.toDataURL('image/png');
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export function renderCareerCardDataUrl(
  player: CareerCardPlayer,
  originUrl = 'gullycast.app',
  options?: Omit<CareerCardRenderOptions, 'originUrl' | 'photoUrl'>
): string {
  return drawCareerCard(player, null, { ...options, originUrl });
}

export async function renderCareerCardAsync(
  player: CareerCardPlayer,
  options: CareerCardRenderOptions = {}
): Promise<string> {
  const img = options.photoUrl ? await loadImage(options.photoUrl) : null;
  return drawCareerCard(player, img, options);
}

/** Draws directly onto a DOM canvas (used for protected locked previews without exposing a clean PNG data URL). */
export async function renderCareerCardToCanvasAsync(
  canvas: HTMLCanvasElement,
  player: CareerCardPlayer,
  options: CareerCardRenderOptions = {}
): Promise<void> {
  const img = options.photoUrl ? await loadImage(options.photoUrl) : null;
  renderCardOnCanvas(canvas, player, img, options);
}
