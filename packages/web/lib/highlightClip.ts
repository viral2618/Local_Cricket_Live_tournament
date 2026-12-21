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
  '6': { pre: 7, post: 7 },  // 14s
  '4': { pre: 6, post: 6 },  // 12s
  'W': { pre: 7, post: 9 },  // 16s
  'NB': { pre: 5, post: 5 }, // 10s
  'WD': { pre: 5, post: 5 }, // 10s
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
  const base = BASE_WINDOWS[h.type] || { pre: 6, post: 6 };
  const delta = mode === 'tight' ? -2 : mode === 'extended' ? 4 : 0;
  const pre = Math.max(3, base.pre + delta);
  const post = Math.max(4, base.post + delta);
  const startSec = Math.max(0, safeYt - pre);
  const durationSec = Math.min(60, pre + post);
  return { startSec, endSec: startSec + durationSec, durationSec };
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
