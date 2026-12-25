export type CareerCardStyle = 'podium' | 'potm' | 'statcard' | 'oneofkind' | 'notorious';

export interface CardTemplateMeta {
  id: CareerCardStyle;
  label: string;
  priceInr: number;
  tagline: string;
  premium: boolean;
}

export const CARD_TEMPLATES: CardTemplateMeta[] = [
  { id: 'statcard', label: 'Pro Stat', priceInr: 0, tagline: 'Studio Grade', premium: false },
  { id: 'podium', label: 'Podium', priceInr: 10, tagline: 'Broadcast Halftone', premium: true },
  { id: 'potm', label: 'Spotlight', priceInr: 10, tagline: 'Poster Ribbon', premium: true },
  { id: 'oneofkind', label: 'One Of A Kind', priceInr: 20, tagline: '1-of-1 Collector', premium: true },
  { id: 'notorious', label: 'Notorious', priceInr: 50, tagline: 'Newsprint Legend', premium: true },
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
  teamName?: string;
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

/** Computes a balanced 50–99 FIFA/IPL-style Overall Rating from real turf cricket stats. */
export function computePlayerOvr(player: CareerCardPlayer): number {
  const matches = Math.max(1, Number(player.matches) || 1);
  const runsPerMatch = (Number(player.runs) || 0) / matches;
  const wktsPerMatch = (Number(player.wickets) || 0) / matches;
  const sixesPerMatch = (Number(player.sixes) || 0) / matches;
  const srBonus = player.balls >= 6 ? Math.min(12, Math.max(0, ((Number(player.strikeRate) || 0) - 95) / 8)) : 0;
  const econBonus =
    player.economy > 0
      ? Math.min(10, Math.max(-4, (9.5 - Number(player.economy)) * 1.8))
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

function renderCardOnCanvas(
  canvas: HTMLCanvasElement,
  player: CareerCardPlayer,
  img: HTMLImageElement | null,
  options: CareerCardRenderOptions = {}
): void {
  const W = 1080;
  const H = 1350;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  const style = options.style || 'podium';
  const rank = Math.max(1, options.rank || player.rank || 1);
  const statLabel = options.statLabel || 'IMPACT SCORE';
  const statValue = options.statValue || String(player.impactScore);
  const originUrl = options.originUrl || 'gullycast.app';

  if (style === 'potm') {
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
