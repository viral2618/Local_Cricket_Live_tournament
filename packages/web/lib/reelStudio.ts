import {
  Highlight,
  ClipPaddingMode,
  getHighlightWindow,
  getYtThumbUrl,
  formatClipRange,
} from './highlightClip';

export type ReelPresetId =
  | 'icymi_poster'
  | 'hype_drop'
  | 'fast_beat'
  | 'cinematic'
  | 'clean_broadcast';

export type ReelDurationTarget = 15 | 30 | 45;

export interface ReelPreset {
  id: ReelPresetId;
  name: string;
  tagline: string;
  bpm: number;
  clipDurationSec: number;
  introDurationSec: number;
  outroDurationSec: number;
  accent: string;
  secondary: string;
  bgBase: string;
  bgTop: string;
  gradeOverlay: string;
  textColor: string;
  captionBg: string;
  transition: 'flash' | 'whip' | 'fade' | 'punch';
  grain: number; // 0..1
  vignette: number; // 0..1
  letterbox: boolean;
  zoomAmount: number;
  fontWeightLabel: string;
}

export const REEL_PRESETS: ReelPreset[] = [
  {
    id: 'icymi_poster',
    name: 'ICYMI Poster',
    tagline: 'Editorial yellow type · film grain · sky grade',
    bpm: 112,
    clipDurationSec: 2.8,
    introDurationSec: 1.5,
    outroDurationSec: 1.5,
    accent: '#F5EE4B',
    secondary: '#F8F9FA',
    bgBase: '#131C26',
    bgTop: '#6C8FA3',
    gradeOverlay: 'rgba(130, 165, 190, 0.24)',
    textColor: '#F5EE4B',
    captionBg: 'rgba(10, 16, 24, 0.68)',
    transition: 'whip',
    grain: 0.16,
    vignette: 0.34,
    letterbox: false,
    zoomAmount: 0.11,
    fontWeightLabel: 'EDITORIAL',
  },
  {
    id: 'hype_drop',
    name: 'Hype Drop',
    tagline: 'Punch-zoom · flash cuts · 808 bass drop',
    bpm: 128,
    clipDurationSec: 2.3,
    introDurationSec: 1.2,
    outroDurationSec: 1.4,
    accent: '#E8A838',
    secondary: '#FFFFFF',
    bgBase: '#070A12',
    bgTop: '#1E2438',
    gradeOverlay: 'rgba(232, 168, 56, 0.10)',
    textColor: '#FFFFFF',
    captionBg: 'rgba(7, 10, 18, 0.82)',
    transition: 'flash',
    grain: 0.08,
    vignette: 0.45,
    letterbox: false,
    zoomAmount: 0.16,
    fontWeightLabel: 'HIGH ENERGY',
  },
  {
    id: 'fast_beat',
    name: 'Beat-Cut 124',
    tagline: 'Rapid 1.9s cuts synced to 124 BPM kick',
    bpm: 124,
    clipDurationSec: 1.9,
    introDurationSec: 1.0,
    outroDurationSec: 1.3,
    accent: '#2ED573',
    secondary: '#FFFFFF',
    bgBase: '#060D0A',
    bgTop: '#0F2B1D',
    gradeOverlay: 'rgba(46, 213, 115, 0.08)',
    textColor: '#FFFFFF',
    captionBg: 'rgba(6, 13, 10, 0.84)',
    transition: 'punch',
    grain: 0.06,
    vignette: 0.4,
    letterbox: false,
    zoomAmount: 0.19,
    fontWeightLabel: 'RAPID CUT',
  },
  {
    id: 'cinematic',
    name: 'Cinema Dusk',
    tagline: 'Slow drift · warm dusk · letterbox drama',
    bpm: 92,
    clipDurationSec: 3.6,
    introDurationSec: 1.6,
    outroDurationSec: 1.7,
    accent: '#F0B35E',
    secondary: '#EDE6D6',
    bgBase: '#0D0A09',
    bgTop: '#2B1F1C',
    gradeOverlay: 'rgba(218, 138, 60, 0.14)',
    textColor: '#EDE6D6',
    captionBg: 'rgba(13, 10, 9, 0.72)',
    transition: 'fade',
    grain: 0.13,
    vignette: 0.58,
    letterbox: true,
    zoomAmount: 0.08,
    fontWeightLabel: 'SLOW-MO',
  },
  {
    id: 'clean_broadcast',
    name: 'Broadcast Pro',
    tagline: 'Crisp scorebug · TV-grade transitions',
    bpm: 108,
    clipDurationSec: 3.0,
    introDurationSec: 1.3,
    outroDurationSec: 1.4,
    accent: '#38BDF8',
    secondary: '#FFFFFF',
    bgBase: '#0A0F1A',
    bgTop: '#16243D',
    gradeOverlay: 'rgba(56, 189, 248, 0.07)',
    textColor: '#FFFFFF',
    captionBg: 'rgba(10, 15, 26, 0.86)',
    transition: 'fade',
    grain: 0.03,
    vignette: 0.32,
    letterbox: false,
    zoomAmount: 0.06,
    fontWeightLabel: 'PRO TV',
  },
];

export function getReelPreset(id: ReelPresetId): ReelPreset {
  return REEL_PRESETS.find((p) => p.id === id) || REEL_PRESETS[0];
}

export interface ReelClipItem {
  highlight: Highlight;
  selected: boolean;
  score: number;
  trimMode: ClipPaddingMode;
  durationSec: number; // Reel cut duration (in-reel screen time, typically 1.8 - 4.0s)
  caption: string;
}

export interface ReelOptions {
  presetId: ReelPresetId;
  hookLine1: string;
  hookLine2: string;
  ctaLine: string;
  matchTitle: string;
  matchUrl?: string;
  venue?: string;
  showCaptions: boolean;
  showScorebug: boolean;
  showTransitions: boolean;
  showAudioBars: boolean;
  audioEnabled: boolean;
  targetDurationSec: ReelDurationTarget;
}

export interface ReelSegment {
  kind: 'intro' | 'clip' | 'outro';
  startSec: number;
  endSec: number;
  durationSec: number;
  clipIndex?: number;
  clip?: ReelClipItem;
}

export interface ReelTimeline {
  segments: ReelSegment[];
  totalDurationSec: number;
  activeClips: ReelClipItem[];
}

const BASE_IMPACT: Record<string, number> = {
  W: 100,
  '6': 96,
  '4': 72,
  NB: 28,
  WD: 22,
};

export function scoreHighlightMoment(
  h: Highlight,
  index: number,
  total: number,
  seenBatters: Set<string>,
  seenTypes: Map<string, number>
): number {
  let score = BASE_IMPACT[h.type] ?? 50;

  // Late-match / clutch bonus (last 35% of moments)
  if (total > 1) {
    const progress = index / (total - 1);
    score += Math.round(progress * 22);
  }

  // Prefer clips that have a valid YouTube video id (real footage & thumbnail)
  if (h.ytVideoId && /^[A-Za-z0-9_-]{11}$/.test(h.ytVideoId.trim())) {
    score += 14;
  }

  // Reward batter variety for dynamic IG pacing
  const batterKey = (h.batter || '').trim().toLowerCase();
  if (batterKey && !seenBatters.has(batterKey)) {
    score += 8;
    seenBatters.add(batterKey);
  }

  // Slight balance so reel isn't all one event type when variety exists
  const countOfType = seenTypes.get(h.type) ?? 0;
  if (countOfType === 0) score += 6;
  else if (countOfType >= 3) score -= 5;
  seenTypes.set(h.type, countOfType + 1);

  return score;
}

export function buildAutoCaption(h: Highlight): string {
  const name = (h.batter || '').trim();
  switch (h.type) {
    case '6':
      return name ? `${name.toUpperCase()} GOES MASSIVE!` : 'OUT OF THE PARK!';
    case 'W':
      return name ? `BIG BREAKTHROUGH · ${name.toUpperCase()}` : 'TIMBER! WICKET!';
    case '4':
      return name ? `${name.toUpperCase()} FINDS THE GAP` : 'CRACKING FOUR!';
    case 'NB':
      return 'NO BALL · FREE HIT!';
    case 'WD':
      return 'EXTRA PRESSURE!';
    default:
      return (h.label || 'BIG MOMENT').toUpperCase();
  }
}

/**
 * Ranks every highlight in a match and builds the initial auto-curated
 * "Best Moments" reel list using the trending IG hook structure:
 * highest-scoring moment opens right after the hook intro card.
 */
export function curateBestMoments(
  highlights: Highlight[],
  presetId: ReelPresetId,
  targetDurationSec: ReelDurationTarget = 30
): ReelClipItem[] {
  if (!highlights.length) return [];

  const preset = getReelPreset(presetId);
  const seenBatters = new Set<string>();
  const seenTypes = new Map<string, number>();

  const scored = highlights.map((h, i) => ({
    highlight: h,
    score: scoreHighlightMoment(h, i, highlights.length, seenBatters, seenTypes),
    originalIndex: i,
  }));

  // Sort by moment score descending to pick the strongest plays
  const ranked = scored.slice().sort((a, b) => b.score - a.score || b.originalIndex - a.originalIndex);

  const usableBudget = Math.max(
    preset.clipDurationSec * 2,
    targetDurationSec - preset.introDurationSec - preset.outroDurationSec
  );
  const maxClips = Math.max(1, Math.min(ranked.length, Math.round(usableBudget / preset.clipDurationSec)));

  const pickedIds = new Set(ranked.slice(0, maxClips).map((r) => r.highlight.id));

  // Keep hook clip (#1 best moment) FIRST, remaining selected clips follow in match-flow order
  const bestClip = ranked[0];
  const ordered: ReelClipItem[] = [];

  ordered.push({
    highlight: bestClip.highlight,
    selected: true,
    score: bestClip.score,
    trimMode: 'standard',
    durationSec: preset.clipDurationSec,
    caption: buildAutoCaption(bestClip.highlight),
  });

  // Remaining selected clips in chronological match order
  for (const r of scored) {
    if (r.highlight.id === bestClip.highlight.id) continue;
    if (pickedIds.has(r.highlight.id)) {
      ordered.push({
        highlight: r.highlight,
        selected: true,
        score: r.score,
        trimMode: 'standard',
        durationSec: preset.clipDurationSec,
        caption: buildAutoCaption(r.highlight),
      });
    }
  }

  // Append unselected clips after so user can easily toggle them in
  for (const r of ranked) {
    if (pickedIds.has(r.highlight.id)) continue;
    ordered.push({
      highlight: r.highlight,
      selected: false,
      score: r.score,
      trimMode: 'standard',
      durationSec: preset.clipDurationSec,
      caption: buildAutoCaption(r.highlight),
    });
  }

  return ordered;
}

export function getClipScreenDuration(
  basePresetSec: number,
  trimMode: ClipPaddingMode
): number {
  if (trimMode === 'tight') return Math.max(1.4, Number((basePresetSec * 0.78).toFixed(2)));
  if (trimMode === 'extended') return Math.min(5.0, Number((basePresetSec * 1.32).toFixed(2)));
  return basePresetSec;
}

export function buildReelTimeline(
  items: ReelClipItem[],
  preset: ReelPreset
): ReelTimeline {
  const activeClips = items.filter((i) => i.selected);
  const segments: ReelSegment[] = [];
  let cursor = 0;

  segments.push({
    kind: 'intro',
    startSec: cursor,
    endSec: cursor + preset.introDurationSec,
    durationSec: preset.introDurationSec,
  });
  cursor += preset.introDurationSec;

  activeClips.forEach((clip, idx) => {
    const dur = Math.max(1.2, clip.durationSec || preset.clipDurationSec);
    segments.push({
      kind: 'clip',
      startSec: cursor,
      endSec: cursor + dur,
      durationSec: dur,
      clipIndex: idx,
      clip,
    });
    cursor += dur;
  });

  segments.push({
    kind: 'outro',
    startSec: cursor,
    endSec: cursor + preset.outroDurationSec,
    durationSec: preset.outroDurationSec,
  });
  cursor += preset.outroDurationSec;

  return { segments, totalDurationSec: cursor, activeClips };
}

export function generateIgCaption(
  options: ReelOptions,
  activeClips: ReelClipItem[]
): string {
  const sixes = activeClips.filter((c) => c.highlight.type === '6').length;
  const fours = activeClips.filter((c) => c.highlight.type === '4').length;
  const wickets = activeClips.filter((c) => c.highlight.type === 'W').length;

  const statBits: string[] = [];
  if (sixes > 0) statBits.push(`${sixes} SIX${sixes > 1 ? 'ES' : ''}`);
  if (fours > 0) statBits.push(`${fours} FOUR${fours > 1 ? 'S' : ''}`);
  if (wickets > 0) statBits.push(`${wickets} WICKET${wickets > 1 ? 'S' : ''}`);

  const lines = [
    `${options.hookLine1} ${options.hookLine2}`.trim() + ' 🔥',
    '',
    `${options.matchTitle}${options.venue ? ` · ${options.venue}` : ''}`,
    statBits.length > 0 ? `Top Moments: ${statBits.join(' · ')}` : 'Best moments from the match.',
  ];

  const top3 = activeClips.slice(0, 3);
  if (top3.length > 0) {
    lines.push('');
    top3.forEach((c) => {
      const win = getHighlightWindow(c.highlight, c.trimMode);
      const tag = c.highlight.type === '6' ? '6️⃣' : c.highlight.type === 'W' ? '🎯' : '4️⃣';
      lines.push(`${tag} ${c.highlight.label}${c.highlight.batter ? ` — ${c.highlight.batter}` : ''} (${formatClipRange(win.startSec, win.endSec)})`);
    });
  }

  lines.push('');
  lines.push(`${options.ctaLine} · Edited on GullyCast`);
  if (options.matchUrl) {
    lines.push(`Watch full match & scoreboard: ${options.matchUrl}`);
  }
  lines.push('#GullyCast #CricketReels #GullyCricket #CricketHighlights #Sixers #MatchMoments #ReelsIndia #ViralCricket');
  return lines.join('\n');
}

// ── Event Badge Palette ──────────────────────────────────────────────
function getEventColors(type: string, preset: ReelPreset): { bg: string; fg: string; label: string } {
  switch (type) {
    case '6':
      return { bg: preset.id === 'icymi_poster' ? '#F5EE4B' : '#E8A838', fg: '#090C12', label: 'SIX!' };
    case 'W':
      return { bg: '#EF4444', fg: '#FFFFFF', label: 'WICKET!' };
    case '4':
      return { bg: '#22C55E', fg: '#06120B', label: 'FOUR!' };
    case 'NB':
      return { bg: '#F97316', fg: '#0B0C10', label: 'NO BALL' };
    default:
      return { bg: '#CBD5E1', fg: '#0B0C10', label: 'WIDE' };
  }
}

// ── Image Loading Cache (safe crossOrigin with fallback) ────────────
const thumbCache = new Map<string, HTMLImageElement | null>();

export async function preloadReelThumbnails(highlights: Highlight[]): Promise<Map<string, HTMLImageElement | null>> {
  const uniqueIds = Array.from(
    new Set(highlights.map((h) => h.ytVideoId?.trim()).filter((id): id is string => Boolean(id)))
  );

  await Promise.all(
    uniqueIds.map(
      (vid) =>
        new Promise<void>((resolve) => {
          if (thumbCache.has(vid)) {
            resolve();
            return;
          }
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.referrerPolicy = 'no-referrer';
          const timer = window.setTimeout(() => {
            thumbCache.set(vid, null);
            resolve();
          }, 4000);
          img.onload = () => {
            window.clearTimeout(timer);
            thumbCache.set(vid, img);
            resolve();
          };
          img.onerror = () => {
            // Try mqdefault fallback once
            if (!img.dataset.fb) {
              img.dataset.fb = '1';
              img.src = getYtThumbUrl(vid, 'mqdefault');
              return;
            }
            window.clearTimeout(timer);
            thumbCache.set(vid, null);
            resolve();
          };
          img.src = getYtThumbUrl(vid, 'hqdefault');
        })
    )
  );

  return thumbCache;
}

// ── Procedural Film Grain Pattern (cached per offscreen canvas) ──────
let cachedGrainCanvas: HTMLCanvasElement | null = null;
function getGrainCanvas(): HTMLCanvasElement {
  if (cachedGrainCanvas) return cachedGrainCanvas;
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 160;
  const ctx = c.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(c.width, c.height);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.floor(Math.random() * 255);
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 28;
    }
    ctx.putImageData(img, 0, 0);
  }
  cachedGrainCanvas = c;
  return c;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines: string[] = [];
  let cur = words[0];
  for (let i = 1; i < words.length; i++) {
    const next = `${cur} ${words[i]}`;
    if (ctx.measureText(next).width <= maxWidth) {
      cur = next;
    } else {
      lines.push(cur);
      cur = words[i];
      if (lines.length === maxLines - 1) break;
    }
  }
  if (lines.length < maxLines) lines.push(cur);
  return lines;
}

function drawProceduralStadium(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  preset: ReelPreset,
  t: number,
  seed: number
) {
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, preset.bgTop);
  sky.addColorStop(0.55, preset.bgBase);
  sky.addColorStop(1, '#04060A');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Subtle floodlight beams
  ctx.save();
  const beamAlpha = 0.14 + Math.sin(t * 2 + seed) * 0.03;
  const beamL = ctx.createRadialGradient(w * 0.12, h * 0.14, 10, w * 0.25, h * 0.45, w * 0.9);
  beamL.addColorStop(0, `rgba(255, 250, 225, ${beamAlpha})`);
  beamL.addColorStop(1, 'rgba(255, 250, 225, 0)');
  ctx.fillStyle = beamL;
  ctx.fillRect(0, 0, w, h);

  const beamR = ctx.createRadialGradient(w * 0.88, h * 0.12, 10, w * 0.72, h * 0.42, w * 0.85);
  beamR.addColorStop(0, `rgba(220, 240, 255, ${beamAlpha * 0.85})`);
  beamR.addColorStop(1, 'rgba(220, 240, 255, 0)');
  ctx.fillStyle = beamR;
  ctx.fillRect(0, 0, w, h);

  // Minimalist stadium turf horizon & pitch lines
  const turfY = h * 0.68;
  const turf = ctx.createLinearGradient(0, turfY, 0, h);
  turf.addColorStop(0, preset.id === 'icymi_poster' ? 'rgba(65, 92, 74, 0.55)' : 'rgba(24, 58, 38, 0.6)');
  turf.addColorStop(1, 'rgba(5, 9, 8, 0.92)');
  ctx.fillStyle = turf;
  ctx.fillRect(0, turfY, w, h - turfY);

  // Perspective pitch strip
  ctx.beginPath();
  ctx.moveTo(w * 0.44, turfY);
  ctx.lineTo(w * 0.56, turfY);
  ctx.lineTo(w * 0.72, h);
  ctx.lineTo(w * 0.28, h);
  ctx.closePath();
  ctx.fillStyle = 'rgba(210, 190, 150, 0.14)';
  ctx.fill();

  // Dynamic glowing seam ball arc
  const arcX = w * (0.2 + ((t * 0.45 + seed * 0.17) % 0.65));
  const arcP = (arcX - w * 0.2) / (w * 0.65);
  const arcY = h * 0.64 - Math.sin(arcP * Math.PI) * h * 0.34;
  ctx.strokeStyle = preset.accent;
  ctx.lineWidth = Math.max(2, w * 0.004);
  ctx.globalAlpha = 0.28;
  ctx.beginPath();
  ctx.moveTo(w * 0.18, h * 0.64);
  ctx.quadraticCurveTo(w * 0.5, h * 0.18, w * 0.84, h * 0.6);
  ctx.stroke();

  ctx.globalAlpha = 0.9;
  ctx.fillStyle = preset.accent;
  ctx.beginPath();
  ctx.arc(arcX, arcY, Math.max(5, w * 0.014), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  w: number,
  h: number,
  zoom: number,
  panX: number,
  panY: number
) {
  const imgAspect = img.naturalWidth / Math.max(1, img.naturalHeight);
  const boxAspect = w / Math.max(1, h);
  let drawW = w;
  let drawH = h;
  if (imgAspect > boxAspect) {
    drawH = h * zoom;
    drawW = drawH * imgAspect;
  } else {
    drawW = w * zoom;
    drawH = drawW / imgAspect;
  }
  const x = (w - drawW) / 2 + panX * w;
  const y = (h - drawH) / 2 + panY * h;
  ctx.drawImage(img, x, y, drawW, drawH);
}

function easeOutCubic(x: number): number {
  return 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
}

function easeOutBack(x: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const t = Math.max(0, Math.min(1, x));
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

/**
 * Renders one crisp 9:16 vertical frame of the IG Reel at `timeSec`.
 * Works identically for live preview canvas and 1080×1920 MediaRecorder export.
 */
export function renderReelFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeSec: number,
  timeline: ReelTimeline,
  options: ReelOptions,
  thumbs: Map<string, HTMLImageElement | null>
) {
  const preset = getReelPreset(options.presetId);
  const s = width / 1080; // design space scale factor (1080x1920 baseline)
  const total = Math.max(0.1, timeline.totalDurationSec);
  const clamped = Math.max(0, Math.min(total - 0.001, timeSec));

  // Locate active segment
  const seg =
    timeline.segments.find((sg) => clamped >= sg.startSec && clamped < sg.endSec) ||
    timeline.segments[timeline.segments.length - 1];

  const localT = clamped - seg.startSec;
  const prog = Math.max(0, Math.min(1, localT / Math.max(0.05, seg.durationSec)));

  // Beat pulse (0..1 decaying hit on every beat)
  const beatDur = 60 / preset.bpm;
  const beatPhase = (clamped % beatDur) / beatDur;
  const beatPulse = Math.pow(1 - beatPhase, 3.2);

  // Clear base
  ctx.fillStyle = preset.bgBase;
  ctx.fillRect(0, 0, width, height);

  if (seg.kind === 'intro') {
    const heroThumb = timeline.activeClips[0]?.highlight.ytVideoId
      ? thumbs.get(timeline.activeClips[0].highlight.ytVideoId)
      : null;

    if (heroThumb) {
      ctx.save();
      const z = 1.08 + prog * 0.08;
      drawCoverImage(ctx, heroThumb, width, height, z, 0, -0.02);
      ctx.restore();
    } else {
      drawProceduralStadium(ctx, width, height, preset, clamped, 1);
    }

    // Editorial wash / scrim
    ctx.fillStyle = preset.gradeOverlay;
    ctx.fillRect(0, 0, width, height);
    const scrim = ctx.createLinearGradient(0, 0, 0, height);
    scrim.addColorStop(0, preset.id === 'icymi_poster' ? 'rgba(42, 62, 78, 0.55)' : 'rgba(4, 7, 14, 0.62)');
    scrim.addColorStop(0.5, preset.id === 'icymi_poster' ? 'rgba(20, 34, 48, 0.38)' : 'rgba(4, 7, 14, 0.42)');
    scrim.addColorStop(1, 'rgba(4, 7, 14, 0.88)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, width, height);

    // Top kicker
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = `700 ${Math.round(30 * s)}px "Barlow Condensed", system-ui, sans-serif`;
    ctx.fillStyle = preset.secondary;
    ctx.globalAlpha = easeOutCubic(prog * 3.2);
    ctx.fillText('GULLYCAST PRESENTS · MATCH REEL', width / 2, 190 * s);
    ctx.restore();

    // Big stacked editorial hook typography (reference poster inspired!)
    const hook1 = (options.hookLine1 || 'IN CASE YOU').toUpperCase();
    const hook2 = (options.hookLine2 || 'MISSED IT').toUpperCase();
    const enter1 = easeOutBack(Math.min(1, prog * 2.8));
    const enter2 = easeOutBack(Math.min(1, Math.max(0, (prog - 0.14) * 2.8)));

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Line 1
    ctx.save();
    ctx.translate(width / 2, height * 0.41 + (1 - enter1) * 80 * s);
    const sc1 = 0.88 + enter1 * 0.12 + beatPulse * 0.025;
    ctx.scale(sc1, sc1);
    ctx.font = `900 ${Math.round(136 * s)}px "Anton", "Barlow Condensed", Impact, sans-serif`;
    ctx.fillStyle = preset.id === 'icymi_poster' ? preset.accent : '#FFFFFF';
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 24 * s;
    ctx.fillText(hook1, 0, 0, width - 90 * s);
    ctx.restore();

    // Line 2
    ctx.save();
    ctx.translate(width / 2, height * 0.505 + (1 - enter2) * 80 * s);
    const sc2 = 0.88 + enter2 * 0.12 + beatPulse * 0.03;
    ctx.scale(sc2, sc2);
    ctx.font = `900 ${Math.round(156 * s)}px "Anton", "Barlow Condensed", Impact, sans-serif`;
    ctx.fillStyle = preset.accent;
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 28 * s;
    ctx.fillText(hook2, 0, 0, width - 90 * s);
    ctx.restore();

    // Match title pill-free lower editorial line
    ctx.globalAlpha = easeOutCubic(Math.max(0, (prog - 0.25) * 3));
    ctx.font = `700 ${Math.round(42 * s)}px "Barlow Condensed", system-ui, sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(options.matchTitle.toUpperCase(), width / 2, height * 0.78, width - 110 * s);

    ctx.font = `600 ${Math.round(28 * s)}px "Barlow Condensed", system-ui, sans-serif`;
    ctx.fillStyle = preset.accent;
    const summaryText = `${timeline.activeClips.length} BEST MOMENTS${options.venue ? ` · ${options.venue.toUpperCase()}` : ''}`;
    ctx.fillText(summaryText, width / 2, height * 0.825, width - 120 * s);
    ctx.restore();
  } else if (seg.kind === 'clip' && seg.clip) {
    const clip = seg.clip;
    const h = clip.highlight;
    const idx = seg.clipIndex ?? 0;
    const ev = getEventColors(h.type, preset);
    const win = getHighlightWindow(h, clip.trimMode);
    const img = h.ytVideoId ? thumbs.get(h.ytVideoId) : null;

    // Punch zoom + Ken Burns drift + beat bounce
    const entryPunch = options.showTransitions ? Math.max(0, 1 - prog * 6) * 0.08 : 0;
    const beatBounce = preset.id === 'fast_beat' || preset.id === 'hype_drop' ? beatPulse * 0.032 : beatPulse * 0.01;
    const zoom = 1.06 + prog * preset.zoomAmount + entryPunch + beatBounce;
    const panDir = idx % 2 === 0 ? 1 : -1;
    const panX = panDir * (prog - 0.5) * 0.035;
    const panY = (prog - 0.5) * 0.018;

    ctx.save();
    if (img) {
      drawCoverImage(ctx, img, width, height, zoom, panX, panY);
    } else {
      drawProceduralStadium(ctx, width, height, preset, clamped, idx + 3);
    }
    ctx.restore();

    // Grade tint & readability scrims
    ctx.fillStyle = preset.gradeOverlay;
    ctx.fillRect(0, 0, width, height);

    const topScrim = ctx.createLinearGradient(0, 0, 0, height * 0.34);
    topScrim.addColorStop(0, 'rgba(0,0,0,0.72)');
    topScrim.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = topScrim;
    ctx.fillRect(0, 0, width, height * 0.34);

    const botScrim = ctx.createLinearGradient(0, height * 0.48, 0, height);
    botScrim.addColorStop(0, 'rgba(0,0,0,0)');
    botScrim.addColorStop(0.65, 'rgba(0,0,0,0.68)');
    botScrim.addColorStop(1, 'rgba(0,0,0,0.92)');
    ctx.fillStyle = botScrim;
    ctx.fillRect(0, height * 0.48, width, height * 0.52);

    // Optional Scorebug (top)
    if (options.showScorebug) {
      ctx.save();
      const barY = preset.letterbox ? 175 * s : 112 * s;
      drawRoundedRect(ctx, 56 * s, barY, width - 112 * s, 82 * s, 16 * s);
      ctx.fillStyle = preset.captionBg;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = Math.max(1, 2 * s);
      ctx.stroke();

      // Match title
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 ${Math.round(30 * s)}px "Barlow Condensed", system-ui, sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(options.matchTitle.toUpperCase(), 86 * s, barY + 41 * s, width - 350 * s);

      // Clip counter
      ctx.fillStyle = preset.accent;
      ctx.textAlign = 'right';
      ctx.font = `800 ${Math.round(30 * s)}px "Barlow Condensed", system-ui, sans-serif`;
      ctx.fillText(
        `${String(idx + 1).padStart(2, '0')} / ${String(timeline.activeClips.length).padStart(2, '0')}`,
        width - 86 * s,
        barY + 41 * s
      );
      ctx.restore();
    }

    // Center-upper Giant Event Slam ("SIX!", "WICKET!", "FOUR!")
    if (preset.id === 'icymi_poster') {
      // Bold editorial yellow stacked stamp behind bottom-center action
      const enter = easeOutBack(Math.min(1, prog * 3.8));
      ctx.save();
      ctx.translate(width / 2, height * 0.625 + (1 - enter) * 44 * s);
      ctx.scale(0.92 + enter * 0.08 + beatPulse * 0.02, 0.92 + enter * 0.08 + beatPulse * 0.02);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 ${Math.round(210 * s)}px "Anton", "Barlow Condensed", Impact, sans-serif`;
      ctx.fillStyle = preset.accent;
      ctx.shadowColor = 'rgba(0,0,0,0.48)';
      ctx.shadowBlur = 32 * s;
      ctx.fillText(ev.label, 0, 0);
      ctx.restore();
    } else {
      const slam = easeOutBack(Math.min(1, prog * 4.5));
      ctx.save();
      const bx = 56 * s;
      const by = height * 0.645;
      ctx.translate(bx, by);
      ctx.scale(0.84 + slam * 0.16 + beatPulse * 0.025, 0.84 + slam * 0.16 + beatPulse * 0.025);
      ctx.font = `900 ${Math.round(52 * s)}px "Anton", "Barlow Condensed", Impact, sans-serif`;
      const tw = ctx.measureText(ev.label).width;
      drawRoundedRect(ctx, 0, 0, tw + 52 * s, 82 * s, 12 * s);
      ctx.fillStyle = ev.bg;
      ctx.fill();
      ctx.fillStyle = ev.fg;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(ev.label, 26 * s, 43 * s);
      ctx.restore();
    }

    // Kinetic Captions (lower-third)
    if (options.showCaptions) {
      const enterCap = easeOutCubic(Math.min(1, prog * 4.2));
      ctx.save();
      ctx.globalAlpha = enterCap;
      const slideY = (1 - enterCap) * 32 * s;
      const captionText = (clip.caption || h.label).toUpperCase();

      ctx.font = `900 ${Math.round(78 * s)}px "Barlow Condensed", "Anton", sans-serif`;
      const lines = wrapTextLines(ctx, captionText, width - 120 * s, 2);
      const startY = (preset.letterbox ? height * 0.725 : height * 0.735) + slideY;

      lines.forEach((line, li) => {
        ctx.textAlign = preset.id === 'icymi_poster' ? 'center' : 'left';
        const tx = preset.id === 'icymi_poster' ? width / 2 : 56 * s;
        ctx.fillStyle = '#FFFFFF';
        ctx.shadowColor = 'rgba(0,0,0,0.82)';
        ctx.shadowBlur = 18 * s;
        ctx.fillText(line, tx, startY + li * 80 * s, width - 112 * s);
      });

      // Sub-metadata (timestamp + event label)
      ctx.shadowBlur = 0;
      ctx.font = `600 ${Math.round(30 * s)}px "Barlow Condensed", system-ui, sans-serif`;
      ctx.fillStyle = preset.accent;
      const meta = `${h.label.toUpperCase()}  ·  CLIP ${formatClipRange(win.startSec, win.endSec)}`;
      ctx.textAlign = preset.id === 'icymi_poster' ? 'center' : 'left';
      ctx.fillText(meta, preset.id === 'icymi_poster' ? width / 2 : 56 * s, startY + lines.length * 80 * s + 18 * s, width - 112 * s);
      ctx.restore();
    }

    // Impact Flash / Whip transition at cut start
    if (options.showTransitions && localT < 0.22) {
      const f = 1 - localT / 0.22;
      if (preset.transition === 'flash' || preset.transition === 'punch') {
        ctx.fillStyle = `rgba(255,255,255,${f * 0.65})`;
        ctx.fillRect(0, 0, width, height);
      } else if (preset.transition === 'whip') {
        ctx.fillStyle = preset.accent;
        ctx.globalAlpha = f * 0.35;
        ctx.fillRect(0, 0, width * f, height);
        ctx.globalAlpha = 1;
      } else if (preset.transition === 'fade') {
        ctx.fillStyle = `rgba(0,0,0,${f * 0.7})`;
        ctx.fillRect(0, 0, width, height);
      }
    }
  } else {
    // OUTRO CTA CARD
    drawProceduralStadium(ctx, width, height, preset, clamped, 9);
    const scrim = ctx.createLinearGradient(0, 0, 0, height);
    scrim.addColorStop(0, 'rgba(6,10,18,0.65)');
    scrim.addColorStop(1, 'rgba(4,6,10,0.92)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, width, height);

    const sixes = timeline.activeClips.filter((c) => c.highlight.type === '6').length;
    const fours = timeline.activeClips.filter((c) => c.highlight.type === '4').length;
    const wickets = timeline.activeClips.filter((c) => c.highlight.type === 'W').length;

    const enter = easeOutBack(Math.min(1, prog * 3));
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.font = `700 ${Math.round(30 * s)}px "Barlow Condensed", system-ui, sans-serif`;
    ctx.fillStyle = preset.accent;
    ctx.fillText('MATCH REEL COMPLETE', width / 2, height * 0.34);

    ctx.save();
    ctx.translate(width / 2, height * 0.44);
    ctx.scale(0.9 + enter * 0.1, 0.9 + enter * 0.1);
    ctx.font = `900 ${Math.round(108 * s)}px "Anton", "Barlow Condensed", Impact, sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText((options.ctaLine || 'FOLLOW FOR MORE').toUpperCase(), 0, 0, width - 100 * s);
    ctx.restore();

    // Compact stat row
    const stats = [
      { n: sixes, l: 'SIXES' },
      { n: fours, l: 'FOURS' },
      { n: wickets, l: 'WICKETS' },
    ];
    const colW = 240 * s;
    const startX = width / 2 - colW;
    stats.forEach((st, i) => {
      const cx = startX + i * colW;
      ctx.font = `900 ${Math.round(86 * s)}px "Anton", "Barlow Condensed", sans-serif`;
      ctx.fillStyle = preset.accent;
      ctx.fillText(String(st.n), cx, height * 0.59);
      ctx.font = `700 ${Math.round(24 * s)}px "Barlow Condensed", system-ui, sans-serif`;
      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.fillText(st.l, cx, height * 0.64);
    });

    ctx.font = `700 ${Math.round(34 * s)}px "Barlow Condensed", system-ui, sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(options.matchTitle.toUpperCase(), width / 2, height * 0.78, width - 120 * s);

    ctx.font = `800 ${Math.round(26 * s)}px "Barlow Condensed", system-ui, sans-serif`;
    ctx.fillStyle = preset.accent;
    const footerBrand = options.matchUrl
      ? options.matchUrl.replace(/^https?:\/\//, '').slice(0, 48)
      : 'GULLYCAST · WATCH LIVE & HIGHLIGHTS';
    ctx.fillText(footerBrand, width / 2, height * 0.835, width - 110 * s);
    ctx.restore();
  }

  // Optional Cinematic Letterbox Bars
  if (preset.letterbox) {
    const barH = Math.round(height * 0.065);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, width, barH);
    ctx.fillRect(0, height - barH, width, barH);
  }

  // Vignette
  if (preset.vignette > 0) {
    const v = ctx.createRadialGradient(width / 2, height / 2, width * 0.28, width / 2, height / 2, height * 0.66);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, `rgba(0,0,0,${preset.vignette})`);
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, width, height);
  }

  // Film Grain
  if (preset.grain > 0) {
    ctx.save();
    ctx.globalAlpha = preset.grain;
    const gc = getGrainCanvas();
    const ox = Math.floor((clamped * 37) % gc.width);
    const oy = Math.floor((clamped * 53) % gc.height);
    const pat = ctx.createPattern(gc, 'repeat');
    if (pat) {
      ctx.translate(-ox, -oy);
      ctx.fillStyle = pat;
      ctx.fillRect(ox, oy, width, height);
    }
    ctx.restore();
  }

  // Audio-reactive Bottom Waveform Visualizer + Brand Watermark
  if (options.showAudioBars) {
    const bars = 24;
    const barAreaW = 280 * s;
    const bx0 = width - 56 * s - barAreaW;
    const by0 = height - (preset.letterbox ? 148 * s : 92 * s);
    ctx.save();
    ctx.fillStyle = preset.accent;
    for (let i = 0; i < bars; i++) {
      const wave =
        Math.abs(Math.sin(clamped * 9.5 + i * 0.65)) * 0.55 +
        beatPulse * 0.45 * (0.4 + Math.abs(Math.cos(i * 1.1)));
      const bh = Math.max(4 * s, wave * 34 * s);
      drawRoundedRect(ctx, bx0 + i * (barAreaW / bars), by0 - bh / 2, 6 * s, bh, 3 * s);
      ctx.fill();
    }
    ctx.restore();
  }

  // Subtle corner watermark + watch attribution
  ctx.save();
  ctx.font = `800 ${Math.round(24 * s)}px "Barlow Condensed", system-ui, sans-serif`;
  ctx.fillStyle = 'rgba(255,255,255,0.78)';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const wmY = height - (preset.letterbox ? 148 * s : 92 * s);
  ctx.fillText('GULLYCAST · FREE CRICKET LIVE', 56 * s, wmY - 12 * s);
  ctx.font = `600 ${Math.round(18 * s)}px "Barlow Condensed", system-ui, sans-serif`;
  ctx.fillStyle = 'rgba(255,255,255,0.58)';
  const shortLink = options.matchUrl ? options.matchUrl.replace(/^https?:\/\//, '').split('?')[0].slice(0, 42) : 'gullycast.app';
  ctx.fillText(shortLink, 56 * s, wmY + 14 * s);
  ctx.restore();

  // Top IG-style segmented progress bar
  const segCount = Math.max(1, timeline.segments.length);
  const gap = 8 * s;
  const barW = (width - 112 * s - gap * (segCount - 1)) / segCount;
  const py = 54 * s;
  timeline.segments.forEach((sg, i) => {
    const px = 56 * s + i * (barW + gap);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    drawRoundedRect(ctx, px, py, barW, 6 * s, 3 * s);
    ctx.fill();
    const fill =
      clamped >= sg.endSec
        ? 1
        : clamped <= sg.startSec
          ? 0
          : (clamped - sg.startSec) / Math.max(0.05, sg.durationSec);
    if (fill > 0) {
      ctx.fillStyle = preset.accent;
      drawRoundedRect(ctx, px, py, barW * fill, 6 * s, 3 * s);
      ctx.fill();
    }
  });
}

// ── Synthesized Web Audio Beat & Impact SFX Engine ──────────────────
function createNoiseBuffer(ctx: BaseAudioContext, durSec = 0.25): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const len = Math.max(1, Math.floor(sampleRate * durSec));
  const buf = ctx.createBuffer(1, len, sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

export function scheduleReelAudio(
  ctx: AudioContext,
  dest: AudioNode,
  timeline: ReelTimeline,
  preset: ReelPreset,
  startTime: number,
  offsetSec = 0
): () => void {
  const master = ctx.createGain();
  master.gain.value = 0.42;
  master.connect(dest);

  const noiseBuf = createNoiseBuffer(ctx, 0.35);
  const beatDur = 60 / preset.bpm;
  const total = timeline.totalDurationSec;

  const scheduleKick = (when: number, strength = 1) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, when);
    osc.frequency.exponentialRampToValueAtTime(38, when + 0.14);
    g.gain.setValueAtTime(0.001, when);
    g.gain.linearRampToValueAtTime(0.65 * strength, when + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, when + 0.22);
    osc.connect(g);
    g.connect(master);
    osc.start(when);
    osc.stop(when + 0.24);
  };

  const scheduleHat = (when: number, accent = false) => {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 6500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(accent ? 0.14 : 0.075, when);
    g.gain.exponentialRampToValueAtTime(0.001, when + 0.055);
    src.connect(filter);
    filter.connect(g);
    g.connect(master);
    src.start(when);
    src.stop(when + 0.06);
  };

  const scheduleClap = (when: number) => {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1850;
    filter.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.28, when);
    g.gain.exponentialRampToValueAtTime(0.001, when + 0.13);
    src.connect(filter);
    filter.connect(g);
    g.connect(master);
    src.start(when);
    src.stop(when + 0.15);
  };

  const scheduleImpactDrop = (when: number, isSixOrWicket: boolean) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isSixOrWicket ? 190 : 140, when);
    osc.frequency.exponentialRampToValueAtTime(34, when + 0.42);
    g.gain.setValueAtTime(0.55, when);
    g.gain.exponentialRampToValueAtTime(0.001, when + 0.46);
    osc.connect(g);
    g.connect(master);
    osc.start(when);
    osc.stop(when + 0.48);

    // Quick whoosh burst
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(320, when);
    f.frequency.exponentialRampToValueAtTime(2400, when + 0.14);
    const wg = ctx.createGain();
    wg.gain.setValueAtTime(0.22, when);
    wg.gain.exponentialRampToValueAtTime(0.001, when + 0.2);
    src.connect(f);
    f.connect(wg);
    wg.connect(master);
    src.start(when);
    src.stop(when + 0.22);
  };

  // Schedule groove beats across the reel duration
  let beatIdx = Math.floor(offsetSec / beatDur);
  for (let bt = beatIdx * beatDur; bt < total; bt += beatDur, beatIdx++) {
    if (bt < offsetSec - 0.02) continue;
    const when = startTime + (bt - offsetSec);
    if (beatIdx % 2 === 0) scheduleKick(when, preset.id === 'cinematic' ? 0.55 : 0.95);
    if (beatIdx % 4 === 2 && preset.id !== 'cinematic') scheduleClap(when);
    scheduleHat(when, beatIdx % 2 === 1);
    if (preset.id === 'hype_drop' || preset.id === 'fast_beat') {
      const half = when + beatDur * 0.5;
      if (bt + beatDur * 0.5 < total) scheduleHat(half, false);
    }
  }

  // Schedule impact boom right on each highlight cut
  timeline.segments.forEach((seg) => {
    if (seg.kind === 'clip' && seg.startSec >= offsetSec - 0.02) {
      const when = startTime + (seg.startSec - offsetSec);
      const big = seg.clip?.highlight.type === '6' || seg.clip?.highlight.type === 'W';
      scheduleImpactDrop(when, big);
    }
  });

  return () => {
    try {
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setValueAtTime(0, ctx.currentTime);
      master.disconnect();
    } catch {}
  };
}

function pickSupportedMimeType(): { mimeType: string; ext: string } {
  const candidates = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
    { mimeType: 'video/mp4', ext: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
  ];
  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: '', ext: 'webm' };
}

export async function exportReelVideo(
  timeline: ReelTimeline,
  options: ReelOptions,
  thumbs: Map<string, HTMLImageElement | null>,
  onProgress: (pct: number) => void,
  signal: AbortSignal
): Promise<{ blob: Blob; filename: string; ext: string }> {
  const width = 720;
  const height = 1280; // Crisp 9:16 vertical HD, fast and reliable on mobile & desktop
  const fps = 30;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  const preset = getReelPreset(options.presetId);
  const { mimeType, ext } = pickSupportedMimeType();

  const videoStream = canvas.captureStream(fps);
  let audioCtx: AudioContext | null = null;
  let stopAudio: (() => void) | null = null;
  const tracks = [...videoStream.getVideoTracks()];

  if (options.audioEnabled && typeof AudioContext !== 'undefined') {
    try {
      audioCtx = new AudioContext();
      if (audioCtx.state === 'suspended') await audioCtx.resume();
      const dest = audioCtx.createMediaStreamDestination();
      tracks.push(...dest.stream.getAudioTracks());
      stopAudio = scheduleReelAudio(audioCtx, dest, timeline, preset, audioCtx.currentTime + 0.05, 0);
    } catch {
      audioCtx = null;
    }
  }

  const combinedStream = new MediaStream(tracks);
  const recorder = new MediaRecorder(
    combinedStream,
    mimeType
      ? { mimeType, videoBitsPerSecond: 4_500_000 }
      : { videoBitsPerSecond: 4_500_000 }
  );

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const totalSec = Math.max(0.5, timeline.totalDurationSec);

  const blob = await new Promise<Blob>((resolve, reject) => {
    let rafId = 0;
    const abortHandler = () => {
      cancelAnimationFrame(rafId);
      try { if (recorder.state !== 'inactive') recorder.stop(); } catch {}
      stopAudio?.();
      audioCtx?.close?.().catch(() => {});
      reject(new DOMException('Export cancelled', 'AbortError'));
    };
    signal.addEventListener('abort', abortHandler, { once: true });

    recorder.onerror = (ev) => {
      cancelAnimationFrame(rafId);
      signal.removeEventListener('abort', abortHandler);
      stopAudio?.();
      audioCtx?.close?.().catch(() => {});
      reject(ev);
    };

    recorder.onstop = () => {
      signal.removeEventListener('abort', abortHandler);
      stopAudio?.();
      audioCtx?.close?.().catch(() => {});
      if (signal.aborted) return;
      resolve(new Blob(chunks, { type: mimeType || `video/${ext}` }));
    };

    recorder.start(200);
    const t0 = performance.now();

    const step = () => {
      if (signal.aborted) return;
      const elapsed = (performance.now() - t0) / 1000;
      const t = Math.min(totalSec, elapsed);
      renderReelFrame(ctx, width, height, t, timeline, options, thumbs);
      onProgress(Math.min(99, Math.round((t / totalSec) * 100)));

      if (elapsed >= totalSec) {
        onProgress(100);
        window.setTimeout(() => {
          try { if (recorder.state !== 'inactive') recorder.stop(); } catch {}
        }, 120);
        return;
      }
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
  });

  const slug = options.matchTitle.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '').slice(0, 40) || 'gullycast';
  return {
    blob,
    filename: `${slug}_${preset.id}_reel.${ext}`,
    ext,
  };
}
