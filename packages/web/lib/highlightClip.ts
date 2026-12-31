export type HighlightType = '4' | '6' | 'W' | 'NB' | 'WD';

export interface Highlight {
  id: string;
  type: HighlightType;
  label: string;
  ytVideoId: string;
  ytSeconds: number;
  batter: string;
  created_at?: string;
  startSec?: number;
  endSec?: number;
  durationSec?: number;
}

export interface HighlightPackage {
  matchId: string;
  matchStatus: string;
  ready: boolean;
  totalCaptured: number;
  counts: {
    sixes: number;
    fours: number;
    wickets: number;
    extras: number;
    playableClips: number;
    totalDurationSec: number;
  };
  highlights: Highlight[];
}

export type ClipPaddingMode = 'tight' | 'standard' | 'extended';

const BASE_WINDOWS: Record<string, { pre: number; post: number }> = {
  '6': { pre: 5, post: 5 },  // 10s
  '4': { pre: 4, post: 4 },  // 8s
  'W': { pre: 5, post: 5 },  // 10s
  'NB': { pre: 3, post: 3 }, // 6s
  'WD': { pre: 3, post: 3 }, // 6s
};

export function getHighlightWindow(
  h: Pick<Highlight, 'type' | 'ytSeconds' | 'startSec' | 'endSec'>,
  mode: ClipPaddingMode = 'standard'
): { startSec: number; endSec: number; durationSec: number } {
  const hasServerWindow =
    typeof h.startSec === 'number' &&
    typeof h.endSec === 'number' &&
    Number.isFinite(h.startSec) &&
    Number.isFinite(h.endSec) &&
    h.endSec > h.startSec;

  if (mode === 'standard' && hasServerWindow) {
    const startSec = Math.max(0, Math.floor(h.startSec!));
    const endSec = Math.min(startSec + 60, Math.ceil(h.endSec!));
    return { startSec, endSec, durationSec: Math.max(1, endSec - startSec) };
  }

  const safeYt = Math.max(0, Math.floor(Number(h.ytSeconds) || 0));
  const base = BASE_WINDOWS[h.type] || { pre: 4, post: 4 };
  const delta = mode === 'tight' ? -1 : mode === 'extended' ? 3 : 0;
  const pre = Math.max(2, base.pre + delta);
  const post = Math.max(3, base.post + delta);
  const startSec = Math.max(0, safeYt - pre);
  const durationSec = Math.min(60, pre + post);
  return { startSec, endSec: startSec + durationSec, durationSec };
}

/**
 * Clamps a highlight window into a YouTube video's actual duration when a live/PRISM
 * stream clock drifted past the recorded VOD length (prevents false "unavailable" errors).
 */
export function clampWindowToDuration(
  startSec: number,
  endSec: number,
  rawDuration: number
): { startSec: number; endSec: number; durationSec: number; clamped: boolean } {
  const baseStart = Math.max(0, Math.floor(startSec));
  const baseEnd = Math.max(baseStart + 2, Math.ceil(endSec));
  const targetLen = Math.max(3, Math.min(20, baseEnd - baseStart));
  if (!Number.isFinite(rawDuration) || rawDuration <= 2) {
    return { startSec: baseStart, endSec: baseEnd, durationSec: baseEnd - baseStart, clamped: false };
  }
  const safeDur = Math.max(2, rawDuration - 0.3);
  if (baseStart >= safeDur - 1.5) {
    const effStart = Math.max(0, Math.floor(safeDur - targetLen));
    const effEnd = Math.max(effStart + 1.5, safeDur);
    return { startSec: effStart, endSec: effEnd, durationSec: Math.max(1, effEnd - effStart), clamped: true };
  }
  if (baseEnd > safeDur) {
    const effEnd = Math.max(baseStart + 1.5, safeDur);
    return { startSec: baseStart, endSec: effEnd, durationSec: Math.max(1, effEnd - baseStart), clamped: true };
  }
  return { startSec: baseStart, endSec: baseEnd, durationSec: baseEnd - baseStart, clamped: false };
}

const LIVE_DVR_CEILINGS: Array<{ target: number; tol: number }> = [
  { target: 3600, tol: 20 },  // 1h YouTube Live DVR window
  { target: 7200, tol: 20 },  // 2h DVR window
  { target: 14400, tol: 30 }, // 4h DVR window
  { target: 43200, tol: 45 }, // 12h YouTube Live DVR cap
];

/**
 * Detects YouTube Live DVR window ceilings (e.g., 3600s / 1:00:00 or 43200s / 12:00:00)
 * that embed players report as `duration` instead of actual elapsed stream length.
 */
export function isLikelyLiveDvrCeiling(
  durationSec: number,
  currentSec?: number | null,
  expectedElapsedSec?: number | null
): boolean {
  if (!Number.isFinite(durationSec) || durationSec < 1800) return false;
  const matchesStandardCap = LIVE_DVR_CEILINGS.some(
    ({ target, tol }) => Math.abs(durationSec - target) <= tol
  );
  if (matchesStandardCap) {
    if (typeof expectedElapsedSec === 'number' && Number.isFinite(expectedElapsedSec)) {
      return expectedElapsedSec < durationSec - 300;
    }
    if (typeof currentSec === 'number' && Number.isFinite(currentSec) && currentSec >= 0) {
      return currentSec < durationSec - 300;
    }
    return true;
  }
  if (
    typeof expectedElapsedSec === 'number' &&
    Number.isFinite(expectedElapsedSec) &&
    expectedElapsedSec < durationSec - 300
  ) {
    return true;
  }
  return false;
}

export function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return (h > 0 ? `${h}:` : '') + `${String(m).padStart(h > 0 ? 2 : 1, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  if (safe < 60) return `0:${String(safe).padStart(2, '0')}`;
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

export function formatClipRange(startSec: number, endSec: number): string {
  return `${formatTime(startSec)} – ${formatTime(endSec)}`;
}

export function getYtThumbUrl(ytVideoId: string, quality: 'hqdefault' | 'mqdefault' | 'sddefault' = 'hqdefault'): string {
  return `https://i.ytimg.com/vi/${ytVideoId}/${quality}.jpg`;
}

export function buildClipDownloadUrl(apiBase: string, rawUrl: string, fallbackWatchUrl: string): string {
  if (!rawUrl) return fallbackWatchUrl;
  if (rawUrl.startsWith('http://') || rawUrl.startsWith('https://')) return rawUrl;
  return `${apiBase}${rawUrl}`;
}

export function buildClipEmbedUrl(
  ytVideoId: string,
  startSec: number,
  endSec: number,
  opts: { muted?: boolean; autoplay?: boolean; controls?: boolean; origin?: string } = {}
): string {
  const safeStart = Math.max(0, Math.floor(startSec));
  const safeEnd = Math.max(safeStart + 2, Math.ceil(endSec));
  const params = new URLSearchParams({
    start: String(safeStart),
    end: String(safeEnd),
    autoplay: opts.autoplay === false ? '0' : '1',
    mute: opts.muted ? '1' : '0',
    controls: opts.controls ? '1' : '0',
    disablekb: '1',
    fs: '0',
    cc_load_policy: '0',
    iv_load_policy: '3',
    modestbranding: '1',
    playsinline: '1',
    rel: '0',
    enablejsapi: '1',
  });
  if (opts.origin) {
    params.set('origin', opts.origin);
    params.set('widget_referrer', opts.origin);
  }
  return `https://www.youtube.com/embed/${ytVideoId}?${params.toString()}`;
}

export function isTimeInClipWindow(
  rawTime: number,
  startSec: number,
  endSec: number,
  startTol = 1.5,
  endTol = 0.6
): boolean {
  return Number.isFinite(rawTime) && rawTime >= Math.max(0, startSec - startTol) && rawTime <= endSec + endTol;
}

let ytApiPromise: Promise<boolean> | null = null;

export function ensureYouTubeIframeApi(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  const w = window as any;
  if (w.YT?.Player) return Promise.resolve(true);
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<boolean>((resolve) => {
    const prev = w.onYouTubeIframeAPIReady;
    let settled = false;
    const done = (ok: boolean) => {
      if (settled) return;
      settled = true;
      resolve(ok);
    };

    w.onYouTubeIframeAPIReady = () => {
      try { prev?.(); } catch {}
      done(true);
    };

    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    if (!existing) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      tag.onerror = () => done(false);
      document.head.appendChild(tag);
    }

    const poll = window.setInterval(() => {
      if (w.YT?.Player) {
        window.clearInterval(poll);
        done(true);
      }
    }, 150);

    window.setTimeout(() => {
      window.clearInterval(poll);
      done(Boolean(w.YT?.Player));
    }, 8000);
  });

  return ytApiPromise;
}
