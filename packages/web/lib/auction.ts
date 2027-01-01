export type AuctionStreamStatus = 'upcoming' | 'live' | 'ended';

export interface AuctionTeamPlayer {
  id: string;
  name: string;
  addedAt: string;
}

export interface AuctionTeam {
  id: string;
  name: string;
  shortCode: string;
  color: string;
  players: AuctionTeamPlayer[];
  createdAt: string;
}

export const AUCTION_TEAM_COLORS = [
  '#f5b83d',
  '#2dd4bf',
  '#ef4444',
  '#60a5fa',
  '#a78bfa',
  '#34d399',
  '#f97316',
  '#f472b6',
] as const;

export interface AuctionStream {
  id: string;
  title: string;
  subtitle: string | null;
  youtubeVideoId: string;
  status: AuctionStreamStatus;
  scheduledAt: string | null;
  teams?: AuctionTeam[];
  createdAt: string;
  updatedAt: string;
  viewerCount?: number;
}

export interface AuctionChatMessage {
  id: string;
  auctionId: string;
  author: string;
  text: string;
  color: string;
  createdAt: string;
}

export function formatChatTime(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  try {
    return new Intl.DateTimeFormat(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export function formatCompactCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(Math.max(0, Math.floor(n)));
}

const YT_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

/**
 * Extracts a safe 11-char YouTube video ID from live, watch, share, embed,
 * shorts URLs, or a raw 11-character ID.
 */
export function parseYouTubeVideoId(input: string): string | null {
  const raw = (input || '').trim();
  if (!raw) return null;
  if (YT_VIDEO_ID_RE.test(raw)) return raw;

  let normalized = raw;
  if (!/^https?:\/\//i.test(normalized)) {
    normalized = `https://${normalized}`;
  }

  try {
    const url = new URL(normalized);
    const host = url.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');

    if (host === 'youtu.be') {
      const seg = url.pathname.split('/').filter(Boolean)[0] || '';
      return YT_VIDEO_ID_RE.test(seg) ? seg : null;
    }

    if (host === 'youtube.com' || host === 'youtube-nocookie.com' || host === 'music.youtube.com') {
      const v = url.searchParams.get('v');
      if (v && YT_VIDEO_ID_RE.test(v)) return v;

      const parts = url.pathname.split('/').filter(Boolean);
      if (parts.length >= 2 && ['live', 'embed', 'shorts', 'v'].includes(parts[0])) {
        return YT_VIDEO_ID_RE.test(parts[1]) ? parts[1] : null;
      }
    }

    if (host === 'studio.youtube.com') {
      const parts = url.pathname.split('/').filter(Boolean);
      if (parts.length >= 2 && parts[0] === 'video') {
        return YT_VIDEO_ID_RE.test(parts[1]) ? parts[1] : null;
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function buildYouTubeLiveEmbedUrl(
  videoId: string,
  opts?: {
    autoplay?: boolean;
    muted?: boolean;
    hideControls?: boolean;
    enableJsApi?: boolean;
    origin?: string;
    widgetReferrer?: string;
  }
): string {
  const params = new URLSearchParams({
    rel: '0',
    modestbranding: '1',
    playsinline: '1',
    iv_load_policy: '3',
    cc_load_policy: '0',
    showinfo: '0',
    vq: 'hd720',
    enablejsapi: opts?.enableJsApi ? '1' : '0',
  });
  if (opts?.hideControls) params.set('controls', '0');
  if (opts?.autoplay) params.set('autoplay', '1');
  if (opts?.muted) params.set('mute', '1');
  if (opts?.origin) params.set('origin', opts.origin);
  if (opts?.widgetReferrer) params.set('widget_referrer', opts.widgetReferrer);
  const host = opts?.enableJsApi ? 'https://www.youtube.com' : 'https://www.youtube-nocookie.com';
  return `${host}/embed/${encodeURIComponent(videoId)}?${params.toString()}`;
}

export function getYouTubeThumbUrl(
  videoId: string,
  quality: 'hqdefault' | 'mqdefault' | 'sddefault' | 'maxresdefault' = 'hqdefault'
): string {
  return `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/${quality}.jpg`;
}

export function getYouTubeWatchUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
}

export function formatAuctionSchedule(iso: string | null | undefined): string {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  try {
    return new Intl.DateTimeFormat(undefined, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export function toDateTimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
