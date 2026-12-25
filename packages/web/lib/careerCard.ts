export type CareerCardStyle = 'podium' | 'potm' | 'statcard' | 'oneofkind' | 'notorious';

export interface CardTemplateMeta {
  id: CareerCardStyle;
  label: string;
  priceInr: number;
  tagline: string;
  premium: boolean;
}

export const CARD_TEMPLATES: CardTemplateMeta[] = [
  { id: 'podium', label: 'Podium', priceInr: 0, tagline: 'Broadcast Halftone', premium: false },
  { id: 'potm', label: 'Spotlight', priceInr: 0, tagline: 'Poster Ribbon', premium: false },
  { id: 'statcard', label: 'Pro Stat', priceInr: 0, tagline: 'Studio Grade', premium: false },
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
 * Super-Premium Card 4 (₹20): "ONE OF A KIND" Retro Comic Collectible Trading Card
 * Inspired by reference image 1 (cream paper, sunburst rays, holographic seal, extruded orange display title, 1-of-1 badge).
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

  // Warm paper studio outer background
  ctx.fillStyle = '#EFECE2';
  ctx.fillRect(0, 0, W, H);

  // Outer deck layers peeking behind main card
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(-0.045);
  drawRoundedBox(ctx, -445, -585, 890, 1170, 52);
  ctx.fillStyle = '#2B3655';
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#14181F';
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(0.032);
  drawRoundedBox(ctx, -445, -585, 890, 1170, 52);
  ctx.fillStyle = '#E66F27';
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#14181F';
  ctx.stroke();
  ctx.restore();

  // Main upright teal outer collectible frame
  const fx = 90;
  const fy = 78;
  const fw = W - 180;
  const fh = H - 156;
  drawRoundedBox(ctx, fx, fy, fw, fh, 54);
  ctx.fillStyle = '#36827B';
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#14181F';
  ctx.stroke();

  // Inner cream card sheet
  const pad = 42;
  const ix = fx + pad;
  const iy = fy + pad;
  const iw = fw - pad * 2;
  const ih = fh - pad * 2;

  ctx.save();
  drawRoundedBox(ctx, ix, iy, iw, ih, 36);
  ctx.clip();

  ctx.fillStyle = '#F5F1E6';
  ctx.fillRect(ix, iy, iw, ih);

  // Sunburst rays radiating from lower center
  const rayCx = ix + iw * 0.54;
  const rayCy = iy + ih * 0.68;
  ctx.fillStyle = '#DCE8E4';
  const rayCount = 14;
  for (let i = 0; i < rayCount; i++) {
    const a1 = (i / rayCount) * Math.PI * 2;
    const a2 = ((i + 0.48) / rayCount) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(rayCx, rayCy);
    ctx.lineTo(rayCx + Math.cos(a1) * 1400, rayCy + Math.sin(a1) * 1400);
    ctx.lineTo(rayCx + Math.cos(a2) * 1400, rayCy + Math.sin(a2) * 1400);
    ctx.closePath();
    ctx.fill();
  }

  // Top header text + 4 color swatches
  ctx.fillStyle = '#181C24';
  ctx.font = `900 22px ${BODY_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText("THE 'UNIQUE' COLLECTION", ix + iw / 2, iy + 52);

  const dots = ['#E66F27', '#EAB308', '#E9CFB4', '#FFFFFF'];
  dots.forEach((col, i) => {
    const dx = ix + iw - 144 + i * 32;
    const dy = iy + 52;
    ctx.beginPath();
    ctx.arc(dx, dy, 16, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#181C24';
    ctx.stroke();
  });

  // Comic swoosh ribbon above headline
  ctx.fillStyle = '#181C24';
  ctx.font = `900 32px ${BODY_FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(`${player.name.toUpperCase()}  ·  RANK #${rank}`, ix + iw / 2, iy + 148);

  // Giant 3D extruded orange block title (inspired directly by "KIND" in reference 1)
  const titleSize = fitText(ctx, headline, iw - 70, 126, 56, DISPLAY_FONT, '900', false);
  ctx.font = `900 ${titleSize}px ${DISPLAY_FONT}`;
  ctx.textBaseline = 'alphabetic';
  for (let depth = 16; depth >= 1; depth -= 2) {
    ctx.fillStyle = '#14181F';
    ctx.fillText(headline, ix + iw / 2 + depth * 0.45, iy + 270 + depth);
  }
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#14181F';
  ctx.strokeText(headline, ix + iw / 2, iy + 270);
  ctx.fillStyle = '#E66F27';
  ctx.fillText(headline, ix + iw / 2, iy + 270);

  drawSparkle(ctx, ix + 84, iy + 190, 22);
  drawSparkle(ctx, ix + iw - 84, iy + 190, 22);

  // Comet shooting-star teal sweep behind player medallion
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(ix + iw * 0.46, iy + 480);
  ctx.quadraticCurveTo(ix + iw * 0.78, iy + 630, ix + iw + 30, iy + ih - 80);
  ctx.lineTo(ix + iw - 140, iy + ih + 20);
  ctx.quadraticCurveTo(ix + iw * 0.56, iy + 780, ix + iw * 0.28, iy + 600);
  ctx.closePath();
  ctx.fillStyle = '#36827B';
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#14181F';
  ctx.stroke();
  ctx.restore();

  // Comic Hero Player Portrait Medallion (stylized in collectible frame!)
  const portSize = 370;
  const portX = ix + iw * 0.56 - portSize / 2;
  const portY = iy + 325;

  // Outer comic drop shadow
  drawRoundedBox(ctx, portX + 12, portY + 12, portSize, portSize, 48);
  ctx.fillStyle = '#14181F';
  ctx.fill();

  ctx.save();
  drawRoundedBox(ctx, portX, portY, portSize, portSize, 48);
  ctx.clip();
  ctx.fillStyle = '#E9CFB4';
  ctx.fillRect(portX, portY, portSize, portSize);
  if (img) {
    drawCoverImage(ctx, img, portX, portY, portSize, portSize, 0.2);
    // Warm vintage halftone overlay sheen
    const sheen = ctx.createLinearGradient(portX, portY, portX, portY + portSize);
    sheen.addColorStop(0, 'rgba(230,111,39,0.08)');
    sheen.addColorStop(1, 'rgba(20,24,31,0.34)');
    ctx.fillStyle = sheen;
    ctx.fillRect(portX, portY, portSize, portSize);
  } else {
    drawSilhouetteAvatar(ctx, initials, portX + 20, portY + 25, portSize - 40, portSize - 25, '#E66F27', false);
  }
  ctx.restore();

  drawRoundedBox(ctx, portX, portY, portSize, portSize, 48);
  ctx.lineWidth = 9;
  ctx.strokeStyle = '#14181F';
  ctx.stroke();

  // Lower-left retro editorial bio block (matches "BE YOURSELF" corner in ref 1)
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#14181F';
  ctx.font = `900 34px ${DISPLAY_FONT}`;
  ctx.fillText(role.toUpperCase(), ix + 44, iy + 756);

  ctx.fillStyle = '#2B3442';
  ctx.font = `800 20px ${BODY_FONT}`;
  const bioLines = wrapLines(ctx, quote.toUpperCase(), 320, 3);
  bioLines.forEach((line, idx) => {
    ctx.fillText(line, ix + 44, iy + 792 + idx * 27);
  });

  // Top-left holographic iridescent sunburst seal with OVR badge!
  const sealX = ix + 114;
  const sealY = iy + 106;
  ctx.save();
  ctx.beginPath();
  const spikes = 22;
  for (let i = 0; i < spikes * 2; i++) {
    const rad = i % 2 === 0 ? 78 : 66;
    const ang = (i / (spikes * 2)) * Math.PI * 2;
    const sx = sealX + Math.cos(ang) * rad;
    const sy = sealY + Math.sin(ang) * rad;
    if (i === 0) ctx.moveTo(sx, sy);
    else ctx.lineTo(sx, sy);
  }
  ctx.closePath();
  const holo = ctx.createLinearGradient(sealX - 75, sealY - 75, sealX + 75, sealY + 75);
  holo.addColorStop(0, '#FBBF24');
  holo.addColorStop(0.35, '#F472B6');
  holo.addColorStop(0.7, '#67E8F9');
  holo.addColorStop(1, '#A7F3D0');
  ctx.fillStyle = holo;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#14181F';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(sealX, sealY, 50, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.fill();
  ctx.fillStyle = '#14181F';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 16px ${BODY_FONT}`;
  ctx.fillText('OVR', sealX, sealY - 22);
  ctx.font = `900 44px ${DISPLAY_FONT}`;
  ctx.fillText(String(ovr), sealX, sealY + 12);
  ctx.restore();

  // Bottom capsule banner + 1-OF-1 cricket ball seal
  const pillX = ix + 100;
  const pillY = iy + ih - 120;
  const pillW = iw - 230;
  const pillH = 74;
  drawRoundedBox(ctx, pillX, pillY, pillW, pillH, 37);
  ctx.fillStyle = '#F5F1E6';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#14181F';
  ctx.stroke();

  ctx.fillStyle = '#14181F';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 22px ${BODY_FONT}`;
  ctx.fillText(
    `${player.runs} RUNS · SR ${player.strikeRate.toFixed(0)} · ${player.wickets} WKTS · ${(player.city || 'TURF').toUpperCase()}`,
    pillX + pillW / 2,
    pillY + pillH / 2
  );

  // Two teal pill ticks bottom-left (exact ref 1 motif)
  for (let b = 0; b < 2; b++) {
    drawRoundedBox(ctx, ix + 34 + b * 24, pillY + 10, 14, 54, 7);
    ctx.fillStyle = '#36827B';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#14181F';
    ctx.stroke();
  }

  // Bottom-right 1-OF-1 orange cricket ball seal
  const ballX = ix + iw - 86;
  const ballY = pillY + 34;
  ctx.beginPath();
  ctx.arc(ballX, ballY, 64, 0, Math.PI * 2);
  ctx.fillStyle = '#E66F27';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#14181F';
  ctx.stroke();
  // Seam curves
  ctx.beginPath();
  ctx.arc(ballX - 28, ballY, 54, -0.75, 0.75);
  ctx.strokeStyle = '#14181F';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(ballX + 28, ballY, 54, Math.PI - 0.75, Math.PI + 0.75);
  ctx.stroke();

  ctx.save();
  ctx.translate(ballX, ballY);
  ctx.rotate(-0.22);
  ctx.fillStyle = '#14181F';
  ctx.font = `900 28px ${DISPLAY_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('1 OF 1', 0, 2);
  ctx.restore();

  ctx.restore();

  // Inner cream card outline
  drawRoundedBox(ctx, ix, iy, iw, ih, 36);
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#14181F';
  ctx.stroke();

  ctx.fillStyle = '#14181F';
  ctx.font = `800 20px ${BODY_FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(`GULLYCAST  ·  ${originUrl.replace(/^https?:\/\//, '')}`, W / 2, H - 24);
}

/**
 * Super-Premium Card 5 (₹50): "THE NOTORIOUS" Torn-Newsprint Legend Poster
 * Inspired directly by reference image 2 (halftone paper, 4-stat header, torn photo band, crimson Gothic headline, fighter cutout, bottom bio + quote).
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
    '"I fear no bowler. Step on the pitch, it\'s a fair game."';

  // Newsprint poster background
  ctx.fillStyle = '#C9C6BE';
  ctx.fillRect(0, 0, W, H);

  // Inner poster sheet
  const sx = 54;
  const sy = 52;
  const sw = W - 108;
  const sh = H - 104;

  ctx.save();
  ctx.fillStyle = '#EAE8E1';
  ctx.fillRect(sx, sy, sw, sh);

  // Subtle halftone newspaper dot texture over entire poster sheet
  ctx.fillStyle = 'rgba(20, 22, 28, 0.14)';
  const step = 12;
  for (let py = sy; py < sy + sh; py += step) {
    const edgeWeight = Math.min(1, Math.max(0.25, Math.abs(py - (sy + sh / 2)) / (sh * 0.55)));
    const r = 1.1 + edgeWeight * 1.4;
    for (let px = sx + ((py / step) % 2) * (step / 2); px < sx + sw; px += step) {
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Top 4-column editorial stat strip (exact Image 2 top row)
  const topStats = [
    { val: String(player.matches).padStart(2, '0'), label: 'Matches' },
    { val: String(player.runs).padStart(2, '0'), label: 'Total Runs' },
    { val: String(player.sixes).padStart(2, '0'), label: 'Max Sixes' },
    { val: String(player.wickets).padStart(2, '0'), label: 'Wickets' },
  ];
  const colW = (sw - 40) / 4;
  topStats.forEach((st, i) => {
    const tx = sx + 20 + colW * i + colW / 2;
    ctx.fillStyle = '#141519';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `900 48px ${SERIF_FONT}`;
    ctx.fillText(st.val, tx, sy + 64);
    ctx.font = `700 22px ${SERIF_FONT}`;
    ctx.fillText(st.label, tx, sy + 96);
  });

  // Jagged torn newspaper band across upper-middle containing dramatic close-up photo
  const tearTopY = sy + 185;
  const tearBotY = sy + 520;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(sx, tearTopY + 14);
  const segs = 22;
  for (let i = 1; i <= segs; i++) {
    const x = sx + (sw * i) / segs;
    const jitter = ((i * 19) % 17) - 8;
    ctx.lineTo(x, tearTopY + jitter);
  }
  for (let i = segs; i >= 0; i--) {
    const x = sx + (sw * i) / segs;
    const jitter = ((i * 23) % 19) - 9;
    ctx.lineTo(x, tearBotY + jitter);
  }
  ctx.closePath();

  // Warm torn newsprint paper lip shadow
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = '#9D8362';
  ctx.fill();
  ctx.restore();

  ctx.clip();
  ctx.fillStyle = '#332920';
  ctx.fillRect(sx, tearTopY - 20, sw, tearBotY - tearTopY + 40);

  if (img) {
    ctx.save();
    ctx.filter = 'grayscale(70%) contrast(135%) sepia(35%) brightness(78%)';
    drawCoverImage(ctx, img, sx, tearTopY - 30, sw, 420, 0.22);
    ctx.restore();
  } else {
    drawHalftoneVertical(ctx, sx, tearTopY, sw, tearBotY - tearTopY, 'rgba(220,190,150,0.22)');
  }

  // Intense halftone shading over torn close-up
  ctx.fillStyle = 'rgba(12,10,8,0.28)';
  for (let py = tearTopY - 12; py < tearBotY + 12; py += 10) {
    for (let px = sx; px < sx + sw; px += 10) {
      ctx.fillRect(px, py, 3, 3);
    }
  }
  ctx.restore();

  // "The" blackletter kicker + massive crimson "NOTORIOUS" / player headline
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#18181B';
  ctx.font = `italic 900 72px ${SERIF_FONT}`;
  ctx.fillText('The', sx + sw / 2, sy + 188);

  const mainTitleSize = fitText(ctx, headline, sw - 56, 178, 72, DISPLAY_FONT, '900', false);
  ctx.font = `900 ${mainTitleSize}px ${DISPLAY_FONT}`;
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.fillText(headline, sx + sw / 2 + 5, sy + 332);
  ctx.fillStyle = '#EB1C24';
  ctx.fillText(headline, sx + sw / 2, sy + 326);

  // Foreground Player Cutout / Framed Sports Portrait bursting below torn edge
  const fgW = 470;
  const fgH = 590;
  const fgX = sx + sw / 2 - fgW / 2;
  const fgY = sy + 390;

  ctx.save();
  drawRoundedBox(ctx, fgX, fgY, fgW, fgH, 28);
  ctx.shadowColor = 'rgba(0,0,0,0.42)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 12;
  ctx.fillStyle = '#16181E';
  ctx.fill();
  ctx.restore();

  ctx.save();
  drawRoundedBox(ctx, fgX, fgY, fgW, fgH, 28);
  ctx.clip();
  ctx.fillStyle = '#171A21';
  ctx.fillRect(fgX, fgY, fgW, fgH);
  if (img) {
    ctx.save();
    ctx.filter = 'contrast(118%) saturate(108%)';
    drawCoverImage(ctx, img, fgX, fgY, fgW, fgH, 0.16);
    ctx.restore();
    const fade = ctx.createLinearGradient(0, fgY + fgH * 0.65, 0, fgY + fgH);
    fade.addColorStop(0, 'rgba(0,0,0,0)');
    fade.addColorStop(1, 'rgba(10,12,16,0.88)');
    ctx.fillStyle = fade;
    ctx.fillRect(fgX, fgY + fgH * 0.65, fgW, fgH * 0.35);
  } else {
    drawSilhouetteAvatar(ctx, initials, fgX + 30, fgY + 60, fgW - 60, fgH - 60, '#EB1C24', true);
  }

  // Player name plate anchored inside lower edge of foreground portrait
  const subName = `${first ? first.toUpperCase() + ' ' : ''}${last}`.trim();
  const nSize = fitText(ctx, subName, fgW - 44, 42, 24, DISPLAY_FONT, '900');
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `900 ${nSize}px ${DISPLAY_FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(subName, fgX + fgW / 2, fgY + fgH - 42);
  ctx.fillStyle = '#EB1C24';
  ctx.font = `800 18px ${BODY_FONT}`;
  ctx.fillText(`${(player.city || 'LOCAL GROUND').toUpperCase()}  ·  RANK #${rank}`, fgX + fgW / 2, fgY + fgH - 16);
  ctx.restore();

  // Thin crisp frame around foreground cutout
  drawRoundedBox(ctx, fgX, fgY, fgW, fgH, 28);
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#141519';
  ctx.stroke();

  // Bottom-left editorial specs (exact Image 2 layout: Height / Weight / Reach -> OVR / Best / SR)
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#141519';
  ctx.font = `900 34px ${SERIF_FONT}`;
  const specX = sx + 26;
  const specY = sy + sh - 134;
  ctx.fillText(`OVR : ${ovr}`, specX, specY);
  ctx.fillText(`Best : ${player.bestScore}*`, specX, specY + 46);
  ctx.fillText(`SR : ${player.strikeRate.toFixed(0)} · Ec : ${player.economy.toFixed(1)}`, specX, specY + 92);

  // Bottom-right custom fighter quote + 2-color team blocks + bold crimson GULLYCAST wordmark
  ctx.textAlign = 'left';
  ctx.fillStyle = '#141519';
  ctx.font = `italic 900 26px ${SERIF_FONT}`;
  const qLines = wrapLines(ctx, quote, 355, 3);
  const qX = sx + sw - 380;
  const qY = sy + sh - 245;
  qLines.forEach((line, idx) => {
    ctx.fillText(line, qX, qY + idx * 32);
  });

  // Two crisp solid flag/accent blocks (emerald + saffron-orange matching reference)
  ctx.fillStyle = '#009A49';
  ctx.fillRect(qX + 4, sy + sh - 140, 88, 56);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(qX + 96, sy + sh - 140, 82, 56);
  ctx.fillStyle = '#FF7900';
  ctx.fillRect(qX + 182, sy + sh - 140, 88, 56);

  // Crimson brand emblem bottom-right
  ctx.fillStyle = '#EB1C24';
  ctx.font = `italic 900 66px ${DISPLAY_FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('GULLYCAST', qX, sy + sh - 24);

  ctx.restore();

  ctx.fillStyle = 'rgba(20,21,25,0.55)';
  ctx.font = `700 18px ${BODY_FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(`${originUrl.replace(/^https?:\/\//, '')}/leaderboard`, W / 2, H - 18);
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
    drawLockedWatermark(ctx, W, H, options.priceInr || (style === 'notorious' ? 50 : 20));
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
