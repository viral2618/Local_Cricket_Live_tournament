// Free (₹0) ephemeral YouTube Live thumbnail overlay service — retro arched slab-serif poster style over 20 rotating templates
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import opentype, { type Font } from 'opentype.js';
import { getRedis } from '../notifications/redis';
import { emitToMatch } from './socketHub';

const YT_THUMB_WIDTH = 1280;
const YT_THUMB_HEIGHT = 720;
const YT_MAX_BYTES = 1_950_000; // YouTube hard cap is 2 MB
const TEMPLATE_REDIS_KEY = 'gc:yt:thumb-template:v1';
const TEMPLATE_MAX_INPUT_BYTES = 6 * 1024 * 1024;
const ALLOWED_TEMPLATE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const TEMPLATE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);

function resolveAssetDir(sub: string): string {
  const candidates = [
    path.resolve(__dirname, `../../assets/${sub}`),
    path.resolve(process.cwd(), `packages/api/assets/${sub}`),
    path.resolve(process.cwd(), `assets/${sub}`),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) return dir;
  }
  return candidates[0];
}

function resolveTemplatesDir(): string {
  return resolveAssetDir('yt-templates');
}

function resolveFontsDir(): string {
  return resolveAssetDir('fonts');
}

// Cache loaded retro poster TTF fonts in RAM once for blazing ~80ms thumbnail rendering
let slabFontCache: Font | null | undefined;
let subFontCache: Font | null | undefined;

function getSlabFont(): Font | null {
  if (slabFontCache !== undefined) return slabFontCache;
  const dir = resolveFontsDir();
  const candidates = ['AlfaSlabOne-Regular.ttf', 'Bevan-Regular.ttf'];
  for (const file of candidates) {
    const full = path.join(dir, file);
    if (fs.existsSync(full)) {
      try {
        const buf = fs.readFileSync(full);
        slabFontCache = opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
        return slabFontCache;
      } catch {}
    }
  }
  slabFontCache = null;
  return null;
}

function getSubFont(): Font | null {
  if (subFontCache !== undefined) return subFontCache;
  const dir = resolveFontsDir();
  const candidates = ['Bevan-Regular.ttf', 'AlfaSlabOne-Regular.ttf'];
  for (const file of candidates) {
    const full = path.join(dir, file);
    if (fs.existsSync(full)) {
      try {
        const buf = fs.readFileSync(full);
        subFontCache = opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
        return subFontCache;
      } catch {}
    }
  }
  subFontCache = null;
  return null;
}

let memoryTemplateBuf: Buffer | null = null;
let lastRandomFile = '';

export interface MatchThumbnailMeta {
  title: string;
  teamHome?: string;
  teamAway?: string;
  venue?: string;
  matchDate?: string;
  formatLabel?: string;
  teamLogoHome?: string | null;
  teamLogoAway?: string | null;
}

export type ThumbnailUploadStatus = 'queued' | 'applied' | 'skipped' | 'failed';

export interface ThumbnailUploadResult {
  status: ThumbnailUploadStatus;
  message: string;
  usedCustomTemplate?: boolean;
  templateName?: string;
  accentLabel?: string;
  updatedAt?: string;
}

const jobStatusMap = new Map<string, ThumbnailUploadResult>();
const MAX_STATUS_ENTRIES = 100;

function recordJobStatus(broadcastId: string, result: ThumbnailUploadResult) {
  if (jobStatusMap.size >= MAX_STATUS_ENTRIES) {
    const oldestKey = jobStatusMap.keys().next().value;
    if (oldestKey) jobStatusMap.delete(oldestKey);
  }
  jobStatusMap.set(broadcastId, { ...result, updatedAt: new Date().toISOString() });
}

export function getThumbnailJobStatus(broadcastId: string): ThumbnailUploadResult | null {
  return jobStatusMap.get(broadcastId) || null;
}

export function listBuiltInTemplateFiles(): string[] {
  const dir = resolveTemplatesDir();
  if (!fs.existsSync(dir)) return [];
  try {
    return fs
      .readdirSync(dir)
      .filter((f) => TEMPLATE_EXTS.has(path.extname(f).toLowerCase()))
      .sort();
  } catch {
    return [];
  }
}

function pickRandomTemplateBuffer(): { buffer: Buffer; name: string } | null {
  const dir = resolveTemplatesDir();
  const files = listBuiltInTemplateFiles();
  if (files.length === 0) return null;
  let pool = files;
  if (files.length > 1 && lastRandomFile) {
    pool = files.filter((f) => f !== lastRandomFile);
  }
  const chosen = pool[Math.floor(Math.random() * pool.length)];
  lastRandomFile = chosen;
  try {
    return {
      buffer: fs.readFileSync(path.join(dir, chosen)),
      name: chosen,
    };
  } catch {
    return null;
  }
}

interface AdaptivePalette {
  label: string;
  scrimTopOpacity: number;
  scrimMidOpacity: number;
  scrimBottomOpacity: number;
  inkFill: string;        // Primary bold poster headline fill (always ultra-readable warm cream/white)
  inkStroke: string;      // Heavy dark outline behind letters
  accentPrimary: string;  // Bails, VS highlight, stumps, frame accents
  accentSecondary: string;
  badgeText: string;
  liveDot: string;
  tintRgb: string;
}

/**
 * Picks high-contrast retro poster ink colors based on real background RGB & luminance
 * so the headline, bails, stumps & venue tag NEVER blend into any sunset, blue sky, or player photo.
 */
async function chooseAdaptivePalette(bgBuffer: Buffer): Promise<AdaptivePalette> {
  let r = 40;
  let g = 45;
  let b = 60;
  try {
    const stats = await sharp(bgBuffer)
      .resize(128, 72, { fit: 'cover' })
      .stats();
    r = stats.channels[0]?.mean ?? r;
    g = stats.channels[1]?.mean ?? g;
    b = stats.channels[2]?.mean ?? b;
  } catch {}

  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  const warmth = r - b;
  const isBright = lum > 115;
  const isVeryDark = lum < 60;

  // Lighter, punchier scrim so the real stadium/player photo clearly shines behind the poster typography
  const scrimTopOpacity = isBright ? 0.50 : isVeryDark ? 0.22 : 0.34;
  const scrimMidOpacity = isBright ? 0.56 : isVeryDark ? 0.28 : 0.40;
  const scrimBottomOpacity = isBright ? 0.78 : isVeryDark ? 0.62 : 0.70;

  if (warmth > 16) {
    // Warm red / orange / sunset -> crisp cream + ICE CYAN ink accents
    return {
      label: 'ice-cyan',
      scrimTopOpacity,
      scrimMidOpacity,
      scrimBottomOpacity,
      inkFill: '#fff9ed',
      inkStroke: '#040b16',
      accentPrimary: '#22d3ee',
      accentSecondary: '#34d399',
      badgeText: '#03131c',
      liveDot: '#ff3b5c',
      tintRgb: '#030814',
    };
  }

  if (b - r > 12 || g - r > 14) {
    // Cool blue / mountain / green -> crisp cream + ELECTRIC GOLD ink accents
    return {
      label: 'electric-gold',
      scrimTopOpacity,
      scrimMidOpacity,
      scrimBottomOpacity,
      inkFill: '#fffdf5',
      inkStroke: '#050914',
      accentPrimary: '#facc15',
      accentSecondary: '#38bdf8',
      badgeText: '#141002',
      liveDot: '#ff3b5c',
      tintRgb: '#040916',
    };
  }

  // Neutral / cloudy / moody -> crisp cream + BOLD ROYAL-GOLD & CYAN accents
  return {
    label: 'gold-cyan',
    scrimTopOpacity,
    scrimMidOpacity,
    scrimBottomOpacity,
    inkFill: '#fff8ea',
    inkStroke: '#05070f',
    accentPrimary: '#fde047',
    accentSecondary: '#22d3ee',
    badgeText: '#110e02',
    liveDot: '#ff3b5c',
    tintRgb: '#050812',
  };
}

function escapeXml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function parseTeamsFromTitle(title: string): { teamHome: string; teamAway: string } {
  const m = String(title || '').match(/^(.+?)\s+vs\.?\s+(.+?)(?:\s*[-–|,]|$)/i);
  return {
    teamHome: m?.[1]?.trim() || String(title || 'TEAM A').trim().slice(0, 22),
    teamAway: m?.[2]?.trim() || '',
  };
}

function toInitials(name: string): string {
  const words = name.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return words.map((w) => w[0]).join('').slice(0, 3).toUpperCase();
  }
  return name.slice(0, 3).toUpperCase();
}

/**
 * Keeps matchup lockups balanced & punchy (e.g. "IND vs PAK", "MS vs RC", "TITANS vs WARRIORS")
 * so the headline matches the exact tight symmetry of the reference poster.
 */
function formatPosterTeamPair(rawHome: string, rawAway: string): { homeLabel: string; awayLabel: string } {
  const cleanHome = String(rawHome || '').trim().toUpperCase().replace(/[^A-Z0-9\s.'-]/g, '') || 'TEAM';
  const cleanAway = String(rawAway || '').trim().toUpperCase().replace(/[^A-Z0-9\s.'-]/g, '');
  if (!cleanAway) {
    return { homeLabel: cleanHome.length <= 12 ? cleanHome : toInitials(cleanHome), awayLabel: '' };
  }
  // Both already concise single words or short codes -> keep full!
  if (cleanHome.length <= 9 && cleanAway.length <= 9 && !cleanHome.includes(' ') && !cleanAway.includes(' ')) {
    return { homeLabel: cleanHome, awayLabel: cleanAway };
  }
  // Otherwise, use ultra-punchy symmetric initials (like "IND vs PAK" / "MS vs RC")
  return { homeLabel: toInitials(cleanHome), awayLabel: toInitials(cleanAway) };
}

function formatShortDate(raw?: string): string {
  if (!raw) {
    return new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }).toUpperCase();
  }
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }).toUpperCase();
}

function isSafeHttpsLogoUrl(raw?: string | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      /^169\.254\./.test(host) ||
      host.includes(':')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function fetchCircularLogoBuffer(url?: string | null): Promise<Buffer | null> {
  if (!isSafeHttpsLogoUrl(url)) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 2500);
  try {
    const res = await fetch(String(url).trim(), {
      signal: ctrl.signal,
      redirect: 'error',
    });
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!ct.startsWith('image/')) return null;
    const len = Number(res.headers.get('content-length') || 0);
    if (len > 2 * 1024 * 1024) return null;
    const raw = Buffer.from(await res.arrayBuffer());
    if (raw.byteLength === 0 || raw.byteLength > 2 * 1024 * 1024) return null;

    const size = 96;
    const circleMask = Buffer.from(
      `<svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="#fff"/></svg>`
    );
    return await sharp(raw)
      .resize(size, size, { fit: 'cover' })
      .composite([{ input: circleMask, blend: 'dest-in' }])
      .png()
      .toBuffer();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Renders text as crisp vector <path> glyphs along a subtle parabolic arch using bundled TTF fonts.
 * Works 100% identically on Linux, macOS, Windows, and EC2 with zero system font dependency!
 */
function renderArchedVectorText(opts: {
  font: Font | null;
  text: string;
  fontSize: number;
  cx: number;
  cy: number;
  archHeight: number; // positive = bows upward in the center (classic sports poster arch!)
  maxWidth: number;
  fill: string;
  stroke: string;
  strokeWidth: number;
  letterSpacing?: number;
  tiltDeg?: number;
  fallbackFamily?: string;
}): string {
  const {
    font,
    text,
    cx,
    cy,
    archHeight,
    maxWidth,
    fill,
    stroke,
    strokeWidth,
    letterSpacing = 2,
    tiltDeg = 0,
  } = opts;
  let { fontSize } = opts;

  if (!text.trim()) return '';

  if (!font) {
    return `<text x="${cx}" y="${cy}" text-anchor="middle" font-family="${opts.fallbackFamily || 'Liberation Serif, DejaVu Serif, serif'}" font-weight="900" font-size="${fontSize}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" paint-order="stroke" letter-spacing="${letterSpacing}">${escapeXml(text)}</text>`;
  }

  // Measure total width & scale down smoothly so long names NEVER overflow
  const measureWidth = (fsPx: number) => {
    const glyphs = font.stringToGlyphs(text);
    const scale = fsPx / font.unitsPerEm;
    let w = 0;
    for (let i = 0; i < glyphs.length; i++) {
      const g = glyphs[i];
      w += (g.advanceWidth || font.unitsPerEm * 0.5) * scale;
      if (i < glyphs.length - 1) {
        w += font.getKerningValue(g, glyphs[i + 1]) * scale + letterSpacing;
      }
    }
    return w;
  };

  let totalW = measureWidth(fontSize);
  if (totalW > maxWidth && totalW > 0) {
    fontSize = Math.max(22, Math.floor((fontSize * maxWidth) / totalW));
    totalW = measureWidth(fontSize);
  }

  const glyphs = font.stringToGlyphs(text);
  const scale = fontSize / font.unitsPerEm;
  const startX = -totalW / 2;
  const halfSpan = Math.max(1, totalW / 2);

  // Build individual curved-and-rotated glyph paths around (0, 0)
  const parts: string[] = [];
  let cursorX = startX;
  for (let i = 0; i < glyphs.length; i++) {
    const g = glyphs[i];
    const adv = (g.advanceWidth || font.unitsPerEm * 0.5) * scale;
    const gx = cursorX + adv / 2;
    const t = Math.max(-1, Math.min(1, gx / halfSpan)); // -1 left .. 0 center .. +1 right
    // Gentle parabolic arch: center lifted by archHeight
    const gy = archHeight * t * t - archHeight * 0.35;
    // Derivative slope gives authentic curved poster angle
    const angleRad = Math.atan((2 * archHeight * t) / halfSpan);
    const angleDeg = (angleRad * 180) / Math.PI;

    const p = g.getPath(-adv / 2, fontSize * 0.32, fontSize);
    const d = p.toPathData(1);
    if (d && d.length > 2) {
      parts.push(
        `<g transform="translate(${gx.toFixed(1)}, ${gy.toFixed(1)}) rotate(${angleDeg.toFixed(2)})"><path d="${d}"/></g>`
      );
    }

    cursorX += adv;
    if (i < glyphs.length - 1) {
      cursorX += font.getKerningValue(g, glyphs[i + 1]) * scale + letterSpacing;
    }
  }

  const groupTransform = tiltDeg
    ? `translate(${cx.toFixed(1)}, ${cy.toFixed(1)}) rotate(${tiltDeg})`
    : `translate(${cx.toFixed(1)}, ${cy.toFixed(1)})`;

  return `<g transform="${groupTransform}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round" paint-order="stroke">${parts.join('')}</g>`;
}

/**
 * Renders crisp straight horizontal poster text as SVG <path> outlines using bundled font.
 */
function renderVectorLine(opts: {
  font: Font | null;
  text: string;
  fontSize: number;
  cx: number;
  cy: number;
  maxWidth: number;
  fill: string;
  stroke?: string;
  strokeWidth?: number;
  letterSpacing?: number;
  tiltDeg?: number;
}): string {
  return renderArchedVectorText({
    ...opts,
    archHeight: 0,
    stroke: opts.stroke || 'none',
    strokeWidth: opts.strokeWidth || 0,
    letterSpacing: opts.letterSpacing ?? 1.5,
  });
}

// Reusable custom template background management (generated match thumbnails are NEVER saved)
export async function saveCustomTemplateImage(buffer: Buffer, mimeType: string): Promise<{ bytes: number }> {
  if (!ALLOWED_TEMPLATE_MIMES.has(mimeType)) {
    throw new Error('Only PNG, JPG, or WebP template images are allowed.');
  }
  if (!buffer || buffer.byteLength === 0 || buffer.byteLength > TEMPLATE_MAX_INPUT_BYTES) {
    throw new Error('Template image must be smaller than 6 MB.');
  }
  const normalized = await sharp(buffer)
    .resize(YT_THUMB_WIDTH, YT_THUMB_HEIGHT, { fit: 'cover', position: 'center' })
    .jpeg({ quality: 90, mozjpeg: true })
    .toBuffer();

  memoryTemplateBuf = normalized;
  try {
    await getRedis().set(TEMPLATE_REDIS_KEY, normalized.toString('base64'));
  } catch {}
  return { bytes: normalized.byteLength };
}

export async function getCustomTemplateBuffer(): Promise<Buffer | null> {
  if (memoryTemplateBuf && memoryTemplateBuf.byteLength > 0) return memoryTemplateBuf;
  try {
    const b64 = await getRedis().get(TEMPLATE_REDIS_KEY);
    if (b64) {
      const buf = Buffer.from(b64, 'base64');
      if (buf.byteLength > 0) {
        memoryTemplateBuf = buf;
        return buf;
      }
    }
  } catch {}
  return null;
}

export async function hasCustomTemplate(): Promise<boolean> {
  const buf = await getCustomTemplateBuffer();
  return Boolean(buf && buf.byteLength > 0);
}

export async function clearCustomTemplate(): Promise<void> {
  memoryTemplateBuf = null;
  try {
    await getRedis().del(TEMPLATE_REDIS_KEY);
  } catch {}
}

function buildFallbackStadiumSvg(): Buffer {
  return Buffer.from(`
<svg width="${YT_THUMB_WIDTH}" height="${YT_THUMB_HEIGHT}" viewBox="0 0 ${YT_THUMB_WIDTH} ${YT_THUMB_HEIGHT}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#070d1c"/>
      <stop offset="50%" stop-color="#10223d"/>
      <stop offset="100%" stop-color="#061915"/>
    </linearGradient>
  </defs>
  <rect width="1280" height="720" fill="url(#bg)"/>
</svg>`);
}

/**
 * Vintage illustrated cricket bail icon matching the hand-inked poster aesthetic.
 */
function buildBailSvg(x: number, y: number, angleDeg: number, color: string, outline: string): string {
  return `
  <g transform="translate(${x}, ${y}) rotate(${angleDeg})" filter="url(#inkShadow)">
    <!-- Main bail barrel -->
    <rect x="-52" y="-11" width="104" height="22" rx="9" fill="${color}" stroke="${outline}" stroke-width="4.5"/>
    <!-- Left & right turned spigots -->
    <rect x="-74" y="-6" width="24" height="12" rx="5" fill="${color}" stroke="${outline}" stroke-width="4"/>
    <rect x="50" y="-6" width="24" height="12" rx="5" fill="${color}" stroke="${outline}" stroke-width="4"/>
    <!-- Vintage wood-ring notches -->
    <line x1="-26" y1="-10" x2="-26" y2="10" stroke="${outline}" stroke-width="3.2"/>
    <line x1="-8" y1="-10" x2="-8" y2="10" stroke="${outline}" stroke-width="3.2"/>
    <line x1="10" y1="-10" x2="10" y2="10" stroke="${outline}" stroke-width="3.2"/>
    <line x1="28" y1="-10" x2="28" y2="10" stroke="${outline}" stroke-width="3.2"/>
    <!-- Slight highlight stripe -->
    <line x1="-44" y1="-4" x2="44" y2="-4" stroke="#ffffff" stroke-opacity="0.45" stroke-width="2.2" stroke-linecap="round"/>
  </g>`;
}

/**
 * Iconic bottom stumps + stitched cricket ball vignette inspired directly by the user's reference poster.
 */
function buildBottomStumpsAndBallSvg(color: string, outline: string, ballFill: string): string {
  return `
  <g transform="translate(640, 628)" filter="url(#inkShadow)" opacity="0.96">
    <!-- Three angled hand-drawn stumps -->
    <g transform="translate(-76, 8) rotate(-8)">
      <rect x="-12" y="-92" width="24" height="145" rx="6" fill="${color}" stroke="${outline}" stroke-width="4.5"/>
      <ellipse cx="0" cy="-90" rx="12" ry="5" fill="#ffffff" fill-opacity="0.35"/>
    </g>
    <g transform="translate(0, 0)">
      <rect x="-12" y="-102" width="24" height="158" rx="6" fill="${color}" stroke="${outline}" stroke-width="4.5"/>
      <ellipse cx="0" cy="-100" rx="12" ry="5" fill="#ffffff" fill-opacity="0.35"/>
    </g>
    <g transform="translate(76, 8) rotate(8)">
      <rect x="-12" y="-92" width="24" height="145" rx="6" fill="${color}" stroke="${outline}" stroke-width="4.5"/>
      <ellipse cx="0" cy="-90" rx="12" ry="5" fill="#ffffff" fill-opacity="0.35"/>
    </g>
    <!-- Stitched cricket ball right in front of middle stump -->
    <g transform="translate(0, -24) rotate(-18)">
      <circle cx="0" cy="0" r="32" fill="${ballFill}" stroke="${outline}" stroke-width="5"/>
      <path d="M -29 -6 Q 0 -18 29 -6" fill="none" stroke="${outline}" stroke-width="3.2" stroke-dasharray="4 3"/>
      <path d="M -29 6 Q 0 -6 29 6" fill="none" stroke="${outline}" stroke-width="3.2" stroke-dasharray="4 3"/>
      <circle cx="-10" cy="-12" r="5" fill="#ffffff" fill-opacity="0.45"/>
    </g>
  </g>`;
}

function buildPosterOverlaySvg(meta: {
  homeRaw: string;
  awayRaw: string;
  hasAway: boolean;
  hasHomeLogo: boolean;
  hasAwayLogo: boolean;
  venue: string;
  dateStr: string;
  formatLabel: string;
  palette: AdaptivePalette;
}): Buffer {
  const { homeRaw, awayRaw, hasAway, hasHomeLogo, hasAwayLogo, venue, dateStr, formatLabel, palette } = meta;
  const slabFont = getSlabFont();
  const subFont = getSubFont();

  const { homeLabel, awayLabel } = formatPosterTeamPair(homeRaw, hasAway ? awayRaw : '');
  const formatText = (formatLabel || 'LIVE MATCH').toUpperCase().slice(0, 22);
  const subtitleText = hasAway ? `ON THE BIG SCREEN` : `LIVE CRICKET MATCH`;
  const venueClean = (venue || 'LIVE CRICKET GROUND').toUpperCase().slice(0, 34);
  const footerMeta = dateStr ? `${venueClean}  •  ${dateStr}` : venueClean;

  // Dynamic curved headline size — ALWAYS symmetric around "vs" just like "IND vs PAK"!
  const longestSide = Math.max(homeLabel.length, awayLabel.length);
  const mainSize = hasAway
    ? longestSide <= 2
      ? 188
      : longestSide <= 3
        ? 166
        : longestSide <= 5
          ? 136
          : longestSide <= 7
            ? 112
            : 94
    : homeLabel.length <= 8
      ? 136
      : 102;

  const vsSize = Math.round(mainSize * 0.56);

  // Measure actual glyph widths so BOTH team names hug "vs" with IDENTICAL visual gap
  const estimateTextWidth = (txt: string, px: number) => {
    if (!slabFont) return txt.length * px * 0.65;
    const gs = slabFont.stringToGlyphs(txt);
    const sc = px / slabFont.unitsPerEm;
    let w = 0;
    for (let i = 0; i < gs.length; i++) {
      w += (gs[i].advanceWidth || slabFont.unitsPerEm * 0.55) * sc;
      if (i < gs.length - 1) w += slabFont.getKerningValue(gs[i], gs[i + 1]) * sc + 3;
    }
    return Math.min(440, w);
  };
  const vsHalfW = estimateTextWidth('vs', vsSize) / 2;
  const sideGap = longestSide <= 3 ? 34 : 26;
  const homeEstW = estimateTextWidth(homeLabel, mainSize);
  const awayEstW = estimateTextWidth(awayLabel, mainSize);
  const homeX = hasAway ? Math.round(640 - vsHalfW - sideGap - homeEstW / 2) : 640;
  const awayX = hasAway ? Math.round(640 + vsHalfW + sideGap + awayEstW / 2) : 640;
  const mainY = 328;
  const maxSideW = 440;

  const headlineMarkup = hasAway
    ? `
    <!-- Retro arched slab-serif matchup headline matching reference poster -->
    <g filter="url(#inkShadow)">
      ${renderArchedVectorText({
        font: slabFont,
        text: homeLabel,
        fontSize: mainSize,
        cx: homeX,
        cy: mainY,
        archHeight: 16,
        maxWidth: maxSideW,
        fill: palette.inkFill,
        stroke: palette.inkStroke,
        strokeWidth: 16,
        letterSpacing: 3,
        tiltDeg: -6,
      })}
      ${renderVectorLine({
        font: slabFont,
        text: 'vs',
        fontSize: vsSize,
        cx: 640,
        cy: mainY + 6,
        maxWidth: 150,
        fill: palette.accentPrimary,
        stroke: palette.inkStroke,
        strokeWidth: 15,
        letterSpacing: 1,
        tiltDeg: -8,
      })}
      ${renderArchedVectorText({
        font: slabFont,
        text: awayLabel,
        fontSize: mainSize,
        cx: awayX,
        cy: mainY,
        archHeight: 16,
        maxWidth: maxSideW,
        fill: palette.inkFill,
        stroke: palette.inkStroke,
        strokeWidth: 16,
        letterSpacing: 3,
        tiltDeg: 6,
      })}
    </g>`
    : `
    <g filter="url(#inkShadow)">
      ${renderArchedVectorText({
        font: slabFont,
        text: homeLabel,
        fontSize: mainSize,
        cx: 640,
        cy: mainY,
        archHeight: 24,
        maxWidth: 980,
        fill: palette.inkFill,
        stroke: palette.inkStroke,
        strokeWidth: 16,
        letterSpacing: 3,
      })}
    </g>`;

  // Optional crisp team logo badges above the arched headline (only drawn when a team actually uploaded a logo)
  const logoRingsMarkup = `
    ${
      hasAway && hasHomeLogo
        ? `<circle cx="${homeX}" cy="166" r="54" fill="${palette.inkStroke}" fill-opacity="0.92" stroke="${palette.accentPrimary}" stroke-width="5" filter="url(#inkShadow)"/>`
        : ''
    }
    ${
      hasAway && hasAwayLogo
        ? `<circle cx="${awayX}" cy="166" r="54" fill="${palette.inkStroke}" fill-opacity="0.92" stroke="${palette.accentSecondary}" stroke-width="5" filter="url(#inkShadow)"/>`
        : ''
    }
    ${
      !hasAway && hasHomeLogo
        ? `<circle cx="640" cy="162" r="54" fill="${palette.inkStroke}" fill-opacity="0.92" stroke="${palette.accentPrimary}" stroke-width="5" filter="url(#inkShadow)"/>`
        : ''
    }`;

  // Full-name sub-line if team names were shortened for punchy poster display
  const showFullNames =
    hasAway &&
    (homeRaw.trim().toUpperCase() !== homeLabel || awayRaw.trim().toUpperCase() !== awayLabel);
  const fullSubLine = showFullNames
    ? `${homeRaw.trim().toUpperCase().slice(0, 22)}  VS  ${awayRaw.trim().toUpperCase().slice(0, 22)}`
    : '';

  const svg = `
<svg width="${YT_THUMB_WIDTH}" height="${YT_THUMB_HEIGHT}" viewBox="0 0 ${YT_THUMB_WIDTH} ${YT_THUMB_HEIGHT}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="scrimV" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="${palette.tintRgb}" stop-opacity="${palette.scrimTopOpacity}"/>
      <stop offset="48%" stop-color="${palette.tintRgb}" stop-opacity="${palette.scrimMidOpacity}"/>
      <stop offset="100%" stop-color="${palette.tintRgb}" stop-opacity="${palette.scrimBottomOpacity}"/>
    </linearGradient>
    <radialGradient id="vignette" cx="50%" cy="46%" r="65%">
      <stop offset="0%" stop-color="#000000" stop-opacity="0.06"/>
      <stop offset="100%" stop-color="#000000" stop-opacity="0.56"/>
    </radialGradient>
    <filter id="inkShadow" x="-15%" y="-15%" width="130%" height="140%">
      <feDropShadow dx="0" dy="8" stdDeviation="8" flood-color="#000000" flood-opacity="0.82"/>
    </filter>
    <filter id="softShadow" x="-15%" y="-20%" width="130%" height="150%">
      <feDropShadow dx="0" dy="4" stdDeviation="5" flood-color="#000000" flood-opacity="0.85"/>
    </filter>
  </defs>

  <!-- Adaptive readability scrim + vintage vignette -->
  <rect width="1280" height="720" fill="url(#scrimV)"/>
  <rect width="1280" height="720" fill="url(#vignette)"/>

  <!-- Vintage inner poster border frame -->
  <rect x="20" y="20" width="1240" height="680" rx="14" fill="none" stroke="${palette.accentPrimary}" stroke-opacity="0.55" stroke-width="3"/>
  <rect x="28" y="28" width="1224" height="664" rx="10" fill="none" stroke="#ffffff" stroke-opacity="0.18" stroke-width="1.5"/>

  <!-- Poster Header Bar (like reference poster partner bar: LIVE badge | brand | format) -->
  <g filter="url(#softShadow)">
    <rect x="52" y="48" width="268" height="50" rx="25" fill="${palette.inkStroke}" fill-opacity="0.90" stroke="${palette.inkFill}" stroke-opacity="0.85" stroke-width="2.5"/>
    <circle cx="80" cy="73" r="9.5" fill="${palette.liveDot}"/>
    ${renderVectorLine({
      font: subFont,
      text: 'LIVE MATCH',
      fontSize: 22,
      cx: 196,
      cy: 75,
      maxWidth: 186,
      fill: palette.inkFill,
      letterSpacing: 1.5,
    })}
  </g>

  <!-- Center thin vertical divider + GullyCast poster wordmark -->
  <g filter="url(#softShadow)" opacity="0.95">
    ${renderVectorLine({
      font: slabFont,
      text: 'GULLYCAST',
      fontSize: 26,
      cx: 640,
      cy: 75,
      maxWidth: 260,
      fill: palette.accentPrimary,
      stroke: palette.inkStroke,
      strokeWidth: 7,
      letterSpacing: 2.6,
    })}
  </g>

  <!-- Top-right Match Format Badge -->
  <g filter="url(#softShadow)">
    <rect x="952" y="48" width="276" height="50" rx="10" fill="${palette.inkStroke}" fill-opacity="0.92" stroke="${palette.accentPrimary}" stroke-width="2.8"/>
    ${renderVectorLine({
      font: subFont,
      text: formatText,
      fontSize: 22,
      cx: 1090,
      cy: 75,
      maxWidth: 244,
      fill: palette.accentPrimary,
      letterSpacing: 1.5,
    })}
  </g>

  <!-- Subtle horizontal header rule -->
  <line x1="52" y1="116" x2="1228" y2="116" stroke="#ffffff" stroke-opacity="0.24" stroke-width="1.5"/>

  ${logoRingsMarkup}

  <!-- HERO: Iconic Arched Retro Slab-Serif "TEAM A vs TEAM B" -->
  ${headlineMarkup}

  <!-- Bold Retro Poster Subtitle ("ON THE BIG SCREEN") flanked by flying cricket bails! -->
  ${buildBailSvg(194, 466, -24, palette.accentPrimary, palette.inkStroke)}
  ${buildBailSvg(1086, 466, 22, palette.accentPrimary, palette.inkStroke)}

  <g filter="url(#inkShadow)">
    ${renderVectorLine({
      font: subFont,
      text: subtitleText,
      fontSize: 42,
      cx: 640,
      cy: 454,
      maxWidth: 680,
      fill: palette.accentPrimary,
      stroke: palette.inkStroke,
      strokeWidth: 11,
      letterSpacing: 2.5,
    })}
    ${
      fullSubLine
        ? renderVectorLine({
            font: subFont,
            text: fullSubLine,
            fontSize: 24,
            cx: 640,
            cy: 500,
            maxWidth: 740,
            fill: palette.inkFill,
            stroke: palette.inkStroke,
            strokeWidth: 8,
            letterSpacing: 1.8,
          })
        : ''
    }
  </g>

  <!-- Bottom illustrated stumps + stitched cricket ball vignette -->
  ${buildBottomStumpsAndBallSvg(palette.accentPrimary, palette.inkStroke, palette.inkFill)}

  <!-- Clean Bottom Poster Strip for Venue & Date -->
  <rect x="28" y="626" width="1224" height="66" rx="8" fill="${palette.tintRgb}" fill-opacity="0.90"/>
  <line x1="28" y1="626" x2="1252" y2="626" stroke="${palette.accentPrimary}" stroke-width="3.5"/>
  <g filter="url(#softShadow)">
    ${renderVectorLine({
      font: subFont,
      text: footerMeta,
      fontSize: 27,
      cx: 640,
      cy: 660,
      maxWidth: 1120,
      fill: palette.inkFill,
      stroke: palette.inkStroke,
      strokeWidth: 6,
      letterSpacing: 1.8,
    })}
  </g>
</svg>`;
  return Buffer.from(svg);
}

/**
 * Generates a crisp 1280x720 YouTube-compliant JPEG purely in memory (never saved to disk/DB/Cloudinary).
 * Automatically picks a random bundled template (or user's uploaded override) and applies the retro arched slab-serif poster overlay.
 */
export async function generateMatchThumbnailBuffer(meta: MatchThumbnailMeta): Promise<{
  buffer: Buffer;
  usedCustomTemplate: boolean;
  templateName: string;
  accentLabel: string;
}> {
  const parsed = parseTeamsFromTitle(meta.title);
  const homeRaw = (meta.teamHome || parsed.teamHome || 'TEAM A').trim();
  const awayRaw = (meta.teamAway || parsed.teamAway || '').trim();
  const hasAway = Boolean(awayRaw);

  const [customBg, homeLogo, awayLogo] = await Promise.all([
    getCustomTemplateBuffer(),
    fetchCircularLogoBuffer(meta.teamLogoHome),
    hasAway ? fetchCircularLogoBuffer(meta.teamLogoAway) : Promise.resolve(null),
  ]);

  let baseInput: Buffer;
  let usedCustomTemplate = false;
  let templateName = 'fallback-stadium';

  if (customBg) {
    baseInput = customBg;
    usedCustomTemplate = true;
    templateName = 'custom-upload';
  } else {
    const picked = pickRandomTemplateBuffer();
    if (picked) {
      baseInput = picked.buffer;
      templateName = picked.name;
    } else {
      baseInput = buildFallbackStadiumSvg();
    }
  }

  const normalizedBase = await sharp(baseInput)
    .resize(YT_THUMB_WIDTH, YT_THUMB_HEIGHT, { fit: 'cover', position: 'center' })
    .toBuffer();

  const palette = await chooseAdaptivePalette(normalizedBase);
  const { homeLabel, awayLabel } = formatPosterTeamPair(homeRaw, hasAway ? awayRaw : '');
  const longestSide = Math.max(homeLabel.length, awayLabel.length);
  const homeX = hasAway ? (longestSide <= 3 ? 338 : 316) : 640;
  const awayX = hasAway ? (longestSide <= 3 ? 942 : 964) : 640;

  const overlaySvg = buildPosterOverlaySvg({
    homeRaw,
    awayRaw,
    hasAway,
    hasHomeLogo: Boolean(homeLogo),
    hasAwayLogo: Boolean(awayLogo),
    venue: meta.venue || '',
    dateStr: formatShortDate(meta.matchDate),
    formatLabel: meta.formatLabel || 'LIVE MATCH',
    palette,
  });

  const layers: sharp.OverlayOptions[] = [{ input: overlaySvg, top: 0, left: 0 }];
  if (hasAway) {
    if (homeLogo) layers.push({ input: homeLogo, left: homeX - 48, top: 166 - 48 });
    if (awayLogo) layers.push({ input: awayLogo, left: awayX - 48, top: 166 - 48 });
  } else if (homeLogo) {
    layers.push({ input: homeLogo, left: 640 - 48, top: 162 - 48 });
  }

  let jpegBuf: Buffer = await sharp(normalizedBase)
    .composite(layers)
    .jpeg({ quality: 88, mozjpeg: true })
    .toBuffer();

  if (jpegBuf.byteLength > YT_MAX_BYTES) {
    jpegBuf = await sharp(normalizedBase)
      .composite(layers)
      .jpeg({ quality: 76, mozjpeg: true })
      .toBuffer();
  }
  if (jpegBuf.byteLength > YT_MAX_BYTES) {
    jpegBuf = await sharp(normalizedBase)
      .composite(layers)
      .jpeg({ quality: 62 })
      .toBuffer();
  }

  return {
    buffer: jpegBuf,
    usedCustomTemplate,
    templateName,
    accentLabel: palette.label,
  };
}

/**
 * Generates an ephemeral JPEG thumbnail in RAM and uploads it straight to YouTube Data API v3.
 * Never throws — returns a clean status object.
 */
export async function generateAndUploadYouTubeThumbnail(params: {
  accessToken: string;
  broadcastId: string;
  meta: MatchThumbnailMeta;
}): Promise<ThumbnailUploadResult> {
  const { accessToken, broadcastId, meta } = params;
  if (!accessToken || !broadcastId) {
    return { status: 'skipped', message: 'Missing broadcast details for thumbnail upload.' };
  }

  const ctrl = new AbortController();
  const timeout = setTimeout(() => ctrl.abort(), 12000);
  try {
    const { buffer, usedCustomTemplate, templateName, accentLabel } = await generateMatchThumbnailBuffer(meta);
    const uploadUrl = `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(
      broadcastId
    )}&uploadType=media`;

    const res = await fetch(uploadUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'image/jpeg',
        'Content-Length': String(buffer.byteLength),
      },
      body: new Uint8Array(buffer),
      signal: ctrl.signal,
    });

    if (res.ok) {
      return {
        status: 'applied',
        usedCustomTemplate,
        templateName,
        accentLabel,
        message: 'Poster-style stadium thumbnail uploaded to YouTube (not saved).',
      };
    }

    let detail = '';
    try {
      const data: any = await res.json();
      detail = String(data?.error?.message || data?.error?.errors?.[0]?.reason || '');
    } catch {}

    if (/forbidden|not allowed|custom thumbnail|verify|phone/i.test(detail) || res.status === 403) {
      return {
        status: 'failed',
        templateName,
        accentLabel,
        message:
          'YouTube blocked custom thumbnail upload — verify your YouTube channel once with your phone number to unlock custom thumbnails.',
      };
    }

    return {
      status: 'failed',
      templateName,
      accentLabel,
      message: detail
        ? `Thumbnail upload skipped (${detail.slice(0, 90)}).`
        : `Thumbnail upload returned HTTP ${res.status}.`,
    };
  } catch (err: any) {
    const isAbort = err?.name === 'AbortError';
    return {
      status: 'failed',
      message: isAbort
        ? 'Thumbnail upload timed out — stream is still live and ready.'
        : 'Thumbnail generation skipped — stream is still live and ready.',
    };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Schedules thumbnail generation + YouTube upload as a non-blocking background task so Go Live returns immediately.
 */
export function enqueueYouTubeThumbnailJob(params: {
  accessToken: string;
  broadcastId: string;
  matchId?: string;
  meta: MatchThumbnailMeta;
}): ThumbnailUploadResult {
  const initial: ThumbnailUploadResult = {
    status: 'queued',
    message: 'Generating & uploading free thumbnail in background (not saved)…',
    updatedAt: new Date().toISOString(),
  };
  recordJobStatus(params.broadcastId, initial);

  setImmediate(() => {
    void generateAndUploadYouTubeThumbnail({
      accessToken: params.accessToken,
      broadcastId: params.broadcastId,
      meta: params.meta,
    })
      .then((res) => {
        recordJobStatus(params.broadcastId, res);
        if (params.matchId) {
          emitToMatch(params.matchId, 'youtube:thumbnail:status', {
            matchId: params.matchId,
            broadcastId: params.broadcastId,
            ...res,
          });
        }
      })
      .catch(() => {
        const failed: ThumbnailUploadResult = {
          status: 'failed',
          message: 'Background thumbnail task failed — stream is unaffected.',
        };
        recordJobStatus(params.broadcastId, failed);
        if (params.matchId) {
          emitToMatch(params.matchId, 'youtube:thumbnail:status', {
            matchId: params.matchId,
            broadcastId: params.broadcastId,
            ...failed,
          });
        }
      });
  });

  return initial;
}
