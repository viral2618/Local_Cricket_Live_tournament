// Free (₹0) ephemeral YouTube Live thumbnail overlay service (20 rotating stadium/player templates)
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { getRedis } from '../notifications/redis';
import { emitToMatch } from './socketHub';

const YT_THUMB_WIDTH = 1280;
const YT_THUMB_HEIGHT = 720;
const YT_MAX_BYTES = 1_950_000; // YouTube hard cap is 2 MB
const TEMPLATE_REDIS_KEY = 'gc:yt:thumb-template:v1';
const TEMPLATE_MAX_INPUT_BYTES = 6 * 1024 * 1024;
const ALLOWED_TEMPLATE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const TEMPLATE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);

// Resolve bundled template directory safely whether running from src/ (dev) or dist/ (prod)
function resolveTemplatesDir(): string {
  const candidates = [
    path.resolve(__dirname, '../../assets/yt-templates'),
    path.resolve(process.cwd(), 'packages/api/assets/yt-templates'),
    path.resolve(process.cwd(), 'assets/yt-templates'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) return dir;
  }
  return candidates[0];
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
  accentPrimary: string;
  accentSecondary: string;
  accentTextOnBadge: string;
  badgeFill: string;
  ringHome: string;
  ringAway: string;
  liveDot: string;
  footerTint: string;
}

/**
 * Inspects actual background RGB & brightness so overlay text/accents ALWAYS contrast strongly
 * and never blend into the photo (e.g. cyan on red/orange sunsets, electric gold on blue/cool skies).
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
  const warmth = r - b; // positive = warm red/orange/sunset, negative = cool blue/cyan
  const isBright = lum > 110;
  const isVeryDark = lum < 55;

  const scrimTopOpacity = isBright ? 0.56 : isVeryDark ? 0.28 : 0.44;
  const scrimMidOpacity = isBright ? 0.64 : isVeryDark ? 0.40 : 0.54;
  const scrimBottomOpacity = isBright ? 0.88 : 0.84;

  if (warmth > 16) {
    // Warm red / orange / sunset photo -> crisp ICE CYAN + EMERALD (never orange/red text!)
    return {
      label: 'ice-cyan',
      scrimTopOpacity,
      scrimMidOpacity,
      scrimBottomOpacity,
      accentPrimary: '#22d3ee',
      accentSecondary: '#34d399',
      accentTextOnBadge: '#04131c',
      badgeFill: '#22d3ee',
      ringHome: '#22d3ee',
      ringAway: '#34d399',
      liveDot: '#ff3b5c',
      footerTint: '#030812',
    };
  }

  if (b - r > 12 || g - r > 14) {
    // Cool blue / mountain / green photo -> crisp ELECTRIC GOLD + CORAL-FREE WHITE
    return {
      label: 'electric-gold',
      scrimTopOpacity,
      scrimMidOpacity,
      scrimBottomOpacity,
      accentPrimary: '#facc15',
      accentSecondary: '#38bdf8',
      accentTextOnBadge: '#111004',
      badgeFill: '#facc15',
      ringHome: '#facc15',
      ringAway: '#f4f4f5',
      liveDot: '#ff3b5c',
      footerTint: '#040a16',
    };
  }

  // Neutral / cloudy / daylight -> high-energy ELECTRIC LIME-GOLD + ICE CYAN
  return {
    label: 'gold-cyan',
    scrimTopOpacity,
    scrimMidOpacity,
    scrimBottomOpacity,
    accentPrimary: '#fde047',
    accentSecondary: '#22d3ee',
    accentTextOnBadge: '#09090b',
    badgeFill: '#fde047',
    ringHome: '#22d3ee',
    ringAway: '#fde047',
    liveDot: '#ff3b5c',
    footerTint: '#050814',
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
    teamHome: m?.[1]?.trim() || String(title || 'TEAM A').trim().slice(0, 26),
    teamAway: m?.[2]?.trim() || '',
  };
}

function teamInitials(name: string): string {
  const words = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'GC';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0] || ''}${words[1][0] || ''}`.toUpperCase();
}

function fitFontSize(text: string, maxPx: number, minPx: number, maxCharsForMax: number): number {
  const len = Math.max(1, text.trim().length);
  if (len <= maxCharsForMax) return maxPx;
  const scaled = Math.round((maxPx * maxCharsForMax) / len);
  return Math.max(minPx, Math.min(maxPx, scaled));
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

    const size = 166;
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

function buildBroadcastOverlaySvg(meta: {
  homeName: string;
  awayName: string;
  hasAway: boolean;
  hasHomeLogo: boolean;
  hasAwayLogo: boolean;
  venue: string;
  dateStr: string;
  formatLabel: string;
  palette: AdaptivePalette;
}): Buffer {
  const { homeName, awayName, hasAway, hasHomeLogo, hasAwayLogo, venue, dateStr, formatLabel, palette } = meta;
  const homeUpper = homeName.toUpperCase().slice(0, 22);
  const awayUpper = awayName.toUpperCase().slice(0, 22);
  const homeFont = fitFontSize(homeUpper, hasAway ? 58 : 76, 30, hasAway ? 10 : 14);
  const awayFont = fitFontSize(awayUpper, 58, 30, 10);
  const badgeRight = escapeXml((formatLabel || 'GULLYCAST LIVE').toUpperCase().slice(0, 26));
  const venueSafe = escapeXml((venue || 'LIVE CRICKET GROUND').toUpperCase().slice(0, 40));
  const dateSafe = escapeXml(dateStr);
  const footerLine = dateSafe ? `${venueSafe}  •  ${dateSafe}` : venueSafe;

  const matchupMarkup = hasAway
    ? `
    <!-- Soft dark broadcast plate behind team matchup for 100% readability on any photo -->
    <rect x="46" y="168" width="1188" height="368" rx="28" fill="#030712" fill-opacity="0.48" stroke="#ffffff" stroke-opacity="0.16" stroke-width="2"/>

    <!-- Home Logo / Monogram Crest -->
    <circle cx="300" cy="306" r="96" fill="#040814" fill-opacity="0.92" stroke="${palette.ringHome}" stroke-width="7" filter="url(#shadow)"/>
    ${
      hasHomeLogo
        ? ''
        : `<text x="300" y="330" text-anchor="middle" font-family="Liberation Sans Narrow, DejaVu Sans, sans-serif" font-weight="700" font-size="72" fill="#ffffff" letter-spacing="2">${escapeXml(teamInitials(homeName))}</text>`
    }
    <text x="300" y="482" text-anchor="middle" font-family="Liberation Sans Narrow, DejaVu Sans, sans-serif" font-weight="700" font-size="${homeFont}" fill="#ffffff" stroke="#020617" stroke-width="6" paint-order="stroke" letter-spacing="1.5" filter="url(#textShadow)">${escapeXml(homeUpper)}</text>

    <!-- Center VS Shield -->
    <g filter="url(#shadow)">
      <circle cx="640" cy="306" r="56" fill="${palette.badgeFill}" stroke="#020617" stroke-width="7"/>
      <text x="640" y="326" text-anchor="middle" font-family="Liberation Sans Narrow, DejaVu Sans, sans-serif" font-weight="700" font-size="54" fill="${palette.accentTextOnBadge}" letter-spacing="1">VS</text>
    </g>

    <!-- Away Logo / Monogram Crest -->
    <circle cx="980" cy="306" r="96" fill="#040814" fill-opacity="0.92" stroke="${palette.ringAway}" stroke-width="7" filter="url(#shadow)"/>
    ${
      hasAwayLogo
        ? ''
        : `<text x="980" y="330" text-anchor="middle" font-family="Liberation Sans Narrow, DejaVu Sans, sans-serif" font-weight="700" font-size="72" fill="#ffffff" letter-spacing="2">${escapeXml(teamInitials(awayName))}</text>`
    }
    <text x="980" y="482" text-anchor="middle" font-family="Liberation Sans Narrow, DejaVu Sans, sans-serif" font-weight="700" font-size="${awayFont}" fill="#ffffff" stroke="#020617" stroke-width="6" paint-order="stroke" letter-spacing="1.5" filter="url(#textShadow)">${escapeXml(awayUpper)}</text>
    `
    : `
    <rect x="140" y="168" width="1000" height="368" rx="28" fill="#030712" fill-opacity="0.52" stroke="#ffffff" stroke-opacity="0.16" stroke-width="2"/>
    <circle cx="640" cy="296" r="96" fill="#040814" fill-opacity="0.92" stroke="${palette.ringHome}" stroke-width="7" filter="url(#shadow)"/>
    ${
      hasHomeLogo
        ? ''
        : `<text x="640" y="320" text-anchor="middle" font-family="Liberation Sans Narrow, DejaVu Sans, sans-serif" font-weight="700" font-size="72" fill="#ffffff">${escapeXml(teamInitials(homeName))}</text>`
    }
    <text x="640" y="480" text-anchor="middle" font-family="Liberation Sans Narrow, DejaVu Sans, sans-serif" font-weight="700" font-size="${homeFont}" fill="#ffffff" stroke="#020617" stroke-width="6" paint-order="stroke" letter-spacing="1.5" filter="url(#textShadow)">${escapeXml(homeUpper)}</text>
    `;

  const svg = `
<svg width="${YT_THUMB_WIDTH}" height="${YT_THUMB_HEIGHT}" viewBox="0 0 ${YT_THUMB_WIDTH} ${YT_THUMB_HEIGHT}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="scrimV" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#020617" stop-opacity="${palette.scrimTopOpacity}"/>
      <stop offset="50%" stop-color="#020617" stop-opacity="${palette.scrimMidOpacity}"/>
      <stop offset="100%" stop-color="#020617" stop-opacity="${palette.scrimBottomOpacity}"/>
    </linearGradient>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="8" stdDeviation="10" flood-color="#000000" flood-opacity="0.7"/>
    </filter>
    <filter id="textShadow" x="-15%" y="-20%" width="130%" height="150%">
      <feDropShadow dx="0" dy="4" stdDeviation="5" flood-color="#000000" flood-opacity="0.9"/>
    </filter>
  </defs>

  <!-- Adaptive full-frame readability scrim -->
  <rect width="1280" height="720" fill="url(#scrimV)"/>

  <!-- Subtle adaptive accent corner strips -->
  <rect x="0" y="0" width="1280" height="6" fill="${palette.accentPrimary}"/>

  <!-- Top-left LIVE MATCH Pill (obsidian glass + crimson live dot — pops even over red sunset sky!) -->
  <g filter="url(#shadow)">
    <rect x="46" y="42" width="276" height="58" rx="29" fill="#030712" fill-opacity="0.92" stroke="#ffffff" stroke-opacity="0.9" stroke-width="2.5"/>
    <circle cx="82" cy="71" r="11" fill="${palette.liveDot}"/>
    <text x="108" y="81" font-family="Liberation Sans Narrow, DejaVu Sans, sans-serif" font-weight="700" font-size="30" fill="#ffffff" letter-spacing="1.6">LIVE MATCH</text>
  </g>

  <!-- Top-right Format / Overs Pill (adaptive high-contrast accent border) -->
  <g filter="url(#shadow)">
    <rect x="892" y="42" width="342" height="58" rx="14" fill="#030712" fill-opacity="0.90" stroke="${palette.accentPrimary}" stroke-width="3"/>
    <text x="1063" y="80" text-anchor="middle" font-family="Liberation Sans Narrow, DejaVu Sans, sans-serif" font-weight="700" font-size="27" fill="${palette.accentPrimary}" letter-spacing="1.4">${badgeRight}</text>
  </g>

  ${matchupMarkup}

  <!-- Bottom Broadcast Strip -->
  <rect x="0" y="618" width="1280" height="102" fill="${palette.footerTint}" fill-opacity="0.94"/>
  <rect x="0" y="618" width="1280" height="5" fill="${palette.accentPrimary}"/>
  <text x="48" y="680" font-family="Liberation Sans Narrow, DejaVu Sans, sans-serif" font-weight="700" font-size="31" fill="#f8fafc" letter-spacing="1">${footerLine}</text>
  <text x="1232" y="680" text-anchor="end" font-family="Liberation Sans Narrow, DejaVu Sans, sans-serif" font-weight="700" font-size="32" fill="${palette.accentPrimary}" letter-spacing="2.4">GULLYCAST</text>
</svg>`;
  return Buffer.from(svg);
}

/**
 * Generates a crisp 1280x720 YouTube-compliant JPEG purely in memory (never saved to disk/DB/Cloudinary).
 * Automatically picks a random bundled stadium template (or user's uploaded override) and adapts text/accent colors for max contrast.
 */
export async function generateMatchThumbnailBuffer(meta: MatchThumbnailMeta): Promise<{
  buffer: Buffer;
  usedCustomTemplate: boolean;
  templateName: string;
  accentLabel: string;
}> {
  const parsed = parseTeamsFromTitle(meta.title);
  const homeName = (meta.teamHome || parsed.teamHome || 'TEAM A').trim();
  const awayName = (meta.teamAway || parsed.teamAway || '').trim();
  const hasAway = Boolean(awayName);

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

  // Resize base once in RAM, inspect its real average RGB & luminance, and pick high-contrast accent colors
  const normalizedBase = await sharp(baseInput)
    .resize(YT_THUMB_WIDTH, YT_THUMB_HEIGHT, { fit: 'cover', position: 'center' })
    .toBuffer();

  const palette = await chooseAdaptivePalette(normalizedBase);
  const overlaySvg = buildBroadcastOverlaySvg({
    homeName,
    awayName,
    hasAway,
    hasHomeLogo: Boolean(homeLogo),
    hasAwayLogo: Boolean(awayLogo),
    venue: meta.venue || '',
    dateStr: formatShortDate(meta.matchDate),
    formatLabel: meta.formatLabel || 'GULLYCAST LIVE',
    palette,
  });

  const layers: sharp.OverlayOptions[] = [{ input: overlaySvg, top: 0, left: 0 }];
  if (hasAway) {
    if (homeLogo) layers.push({ input: homeLogo, left: 300 - 83, top: 306 - 83 });
    if (awayLogo) layers.push({ input: awayLogo, left: 980 - 83, top: 306 - 83 });
  } else if (homeLogo) {
    layers.push({ input: homeLogo, left: 640 - 83, top: 296 - 83 });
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
        message: 'Free stadium thumbnail uploaded to YouTube (not saved).',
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
