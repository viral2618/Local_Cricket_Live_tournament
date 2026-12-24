export type CareerCardStyle = 'podium' | 'potm' | 'statcard';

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
}

const DISPLAY_FONT = '"Anton", "Barlow Condensed", "Impact", "Arial Black", sans-serif';
const BODY_FONT = '"Plus Jakarta Sans", "DM Sans", system-ui, -apple-system, sans-serif';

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

  // Shoulders silhouette
  ctx.save();
  ctx.fillStyle = darkBg ? 'rgba(8, 14, 26, 0.72)' : 'rgba(15, 23, 42, 0.85)';
  ctx.beginPath();
  ctx.ellipse(cx, y + h * 0.96, w * 0.42, h * 0.39, 0, Math.PI, Math.PI * 2);
  ctx.lineTo(cx + w * 0.42, y + h);
  ctx.lineTo(cx - w * 0.42, y + h);
  ctx.closePath();
  ctx.fill();

  // Accent jersey collar trim
  ctx.strokeStyle = accent;
  ctx.lineWidth = Math.max(5, w * 0.012);
  ctx.beginPath();
  ctx.arc(cx, y + h * 0.57, headR * 0.85, 0.2 * Math.PI, 0.8 * Math.PI);
  ctx.stroke();

  // Head
  ctx.beginPath();
  ctx.arc(cx, headY, headR, 0, Math.PI * 2);
  ctx.fill();

  // Initials printed cleanly on chest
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

  // Obsidian backdrop
  ctx.fillStyle = '#07090D';
  ctx.fillRect(0, 0, W, H);

  // Top dark header strip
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

  // Main podium panel (exact F1 halftone look)
  const px = 48;
  const py = 104;
  const pw = W - 96;
  const ph = H - 270;

  ctx.save();
  drawRoundedBox(ctx, px, py, pw, ph, 24);
  ctx.clip();

  // Base gradient fading from dark top into rich rank color
  const grad = ctx.createLinearGradient(px, py, px, py + ph);
  grad.addColorStop(0, '#07090D');
  grad.addColorStop(0.28, theme.deep);
  grad.addColorStop(0.62, theme.primary);
  grad.addColorStop(1, theme.primary);
  ctx.fillStyle = grad;
  ctx.fillRect(px, py, pw, ph);

  // Vertical halftone dot-matrix pattern across upper 62%
  drawHalftoneVertical(ctx, px, py, pw, ph * 0.56, theme.primary);

  // Giant white rank numeral in upper-left
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `italic 900 390px ${DISPLAY_FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(String(rank), px + 30, py + 2);

  // Photo or crisp athlete silhouette centered in panel
  if (img) {
    ctx.save();
    drawRoundedBox(ctx, px + pw * 0.16, py + 84, pw * 0.68, ph * 0.67, 26);
    ctx.clip();
    drawCoverImage(ctx, img, px + pw * 0.16, py + 84, pw * 0.68, ph * 0.67, 0.2);
    ctx.restore();

    // Subtle bottom fade so bold last name pops sharply over photo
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

  // Bold slanted condensed LAST NAME at bottom of panel
  const lastSize = fitText(ctx, last, pw - 90, 178, 68, DISPLAY_FONT, '900', true);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.font = `italic 900 ${lastSize}px ${DISPLAY_FONT}`;
  ctx.fillText(last, px + pw / 2 + 6, py + ph - 78);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `italic 900 ${lastSize}px ${DISPLAY_FONT}`;
  ctx.fillText(last, px + pw / 2, py + ph - 84);

  // Full name & city subtitle directly below last name
  ctx.fillStyle = theme.textOnAccent;
  ctx.font = `800 32px ${BODY_FONT}`;
  ctx.fillText(`${first ? first.toUpperCase() + ' ' : ''}${last}  ·  ${(player.city || 'LOCAL GROUND').toUpperCase()}`, px + pw / 2, py + ph - 32);

  ctx.restore();

  // Bottom stat strip matching F1 standings rows
  const sy = H - 140;
  const cols = [
    { label: statLabel.toUpperCase(), val: statValue, hi: true },
    { label: 'RUNS', val: String(player.runs) },
    { label: 'SIXES', val: String(player.sixes) },
    { label: 'WKTS', val: String(player.wickets) },
    { label: 'SR', val: player.strikeRate.toFixed(0) },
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

  // Footer origin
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

  // Clean slate studio background (ref image_84d0783d)
  ctx.fillStyle = '#181E2B';
  ctx.fillRect(0, 0, W, H);

  // Card outer container
  const cx = 64;
  const cy = 64;
  const cw = W - 128;
  const ch = H - 128;
  const ribbonW = 156;

  ctx.save();
  drawRoundedBox(ctx, cx, cy, cw, ch, 56);
  ctx.clip();

  // Dark portrait frame
  const bgGrad = ctx.createLinearGradient(cx, cy, cx + cw, cy + ch);
  bgGrad.addColorStop(0, '#101622');
  bgGrad.addColorStop(1, '#1E293B');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(cx, cy, cw, ch);

  if (img) {
    drawCoverImage(ctx, img, cx, cy, cw - ribbonW + 24, ch, 0.22);
    // Crisp dark top & bottom vignette
    const vig = ctx.createLinearGradient(0, cy + ch * 0.65, 0, cy + ch);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(6,10,18,0.88)');
    ctx.fillStyle = vig;
    ctx.fillRect(cx, cy + ch * 0.65, cw - ribbonW + 24, ch * 0.35);
  } else {
    drawSilhouetteAvatar(ctx, initials, cx + 40, cy + 160, cw - ribbonW - 60, ch - 260, theme.primary, true);
  }

  // Signature right-edge diagonal team-color ribbon (exact image_84d0783d)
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

  // Subtle curved corner bottom-right accent sweep
  ctx.fillStyle = theme.primary;
  ctx.beginPath();
  ctx.moveTo(cx + cw - ribbonW - 86, cy + ch);
  ctx.quadraticCurveTo(cx + cw - ribbonW - 10, cy + ch - 4, cx + cw - ribbonW, cy + ch - 96);
  ctx.lineTo(cx + cw, cy + ch - 96);
  ctx.lineTo(cx + cw, cy + ch);
  ctx.closePath();
  ctx.fill();

  // Rotated vertical player name inside ribbon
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

  // Circular crest badge bottom-right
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

  // Bottom-left crisp stats pill over dark vignette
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

  // Top-left brand stamp
  ctx.fillStyle = 'rgba(255,255,255,0.86)';
  ctx.font = `800 22px ${BODY_FONT}`;
  ctx.fillText('GULLYCAST', cx + 48, cy + 56);

  ctx.restore();

  // Crisp subtle card border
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

  // Dark outer studio mat (exact image_e49dd1e3 contrast!)
  ctx.fillStyle = '#0A0D12';
  ctx.fillRect(0, 0, W, H);

  // Crisp white rounded stat card
  const cx = 76;
  const cy = 62;
  const cw = W - 152;
  const ch = H - 140;

  ctx.fillStyle = '#FFFFFF';
  drawRoundedBox(ctx, cx, cy, cw, ch, 46);
  ctx.fill();

  // Inset square/portrait photo box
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

  // Tiny rank pill top-left inside photo frame
  ctx.fillStyle = theme.primary;
  drawRoundedBox(ctx, imgX + 26, imgY + 26, 118, 54, 14);
  ctx.fill();
  ctx.fillStyle = theme.textOnAccent;
  ctx.font = `900 32px ${DISPLAY_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`RANK #${rank}`, imgX + 85, imgY + 54);
  ctx.restore();

  // Bold uppercase player name & muted team/city subtitle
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

  // Huge bold grade/stat numeral (exact image_e49dd1e3)
  ctx.fillStyle = '#0B0F19';
  ctx.font = `900 176px ${DISPLAY_FONT}`;
  ctx.fillText(statValue, tx, nameY + 224);

  // Compact secondary label above 3-bar accent
  ctx.textAlign = 'right';
  ctx.fillStyle = '#475569';
  ctx.font = `800 24px ${BODY_FONT}`;
  ctx.fillText(statLabel.toUpperCase(), cx + cw - pad, nameY + 132);
  ctx.fillStyle = '#94A3B8';
  ctx.font = `700 22px ${BODY_FONT}`;
  ctx.fillText(`${player.runs}R · ${player.sixes}×6 · ${player.wickets}W`, cx + cw - pad, nameY + 168);

  // Signature 3-bar team-color pill bottom-right (exact image_e49dd1e3)
  const barW = 42;
  const barH = 26;
  const bxStart = cx + cw - pad - barW * 3;
  const by = nameY + 194;
  theme.bar3.forEach((hex, idx) => {
    ctx.fillStyle = hex;
    ctx.fillRect(bxStart + idx * barW, by, barW, barH);
  });

  // Footer caption outside white card
  ctx.fillStyle = 'rgba(255,255,255,0.52)';
  ctx.textAlign = 'center';
  ctx.font = `700 20px ${BODY_FONT}`;
  ctx.fillText(`GULLYCAST VERIFIED STATS  ·  ${originUrl.replace(/^https?:\/\//, '')}/leaderboard`, W / 2, H - 26);
}

function drawCareerCard(
  player: CareerCardPlayer,
  img: HTMLImageElement | null,
  options: CareerCardRenderOptions = {}
): string {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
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
  } else {
    drawPodiumCard(ctx, W, H, player, img, rank, statLabel, statValue, originUrl);
  }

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
