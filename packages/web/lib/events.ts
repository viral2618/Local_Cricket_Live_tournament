export type EventStreamKind = 'opening' | 'champion';
export type EventStreamStatus = 'upcoming' | 'live' | 'ended';

export interface EventTeamSummary {
  id: string;
  name: string;
  shortName: string;
  logoUrl: string | null;
}

export interface EventStream {
  id: string;
  title: string;
  subtitle: string | null;
  kind: EventStreamKind;
  status: EventStreamStatus;
  youtubeVideoId: string;
  scheduledAt: string | null;
  venue: string | null;
  headline: string | null;
  winnerTeamId: string | null;
  winnerTeamName: string | null;
  winnerTeamLogo: string | null;
  /** Admin-only recoverable backup fields (never returned by public /api/events) */
  rtmpUrl?: string | null;
  streamKey?: string | null;
  createdAt: string;
  updatedAt: string;
  viewerCount?: number;
}

export interface EventChatMessage {
  id: string;
  eventId: string;
  author: string;
  text: string;
  color: string;
  createdAt: string;
}

export const EVENT_REACTION_EMOJIS = ['🏆', '🔥', '👏', '🎉', '❤️'] as const;

export const EVENT_TROPHY_ARENA_POSTER = '/posters/championship_trophy_arena.jpg';
export const EVENT_FINALS_PITCH_BANNER = '/posters/finals_pitch_banner.jpg';
export const YOUTUBE_DEFAULT_RTMP_URL = 'rtmp://a.rtmp.youtube.com/live2';

export function maskStreamKey(key: string | null | undefined): string {
  const clean = (key || '').trim();
  if (!clean) return '';
  if (clean.length <= 4) return '••••';
  return `••••-••••-${clean.slice(-4)}`;
}

export {
  buildYouTubeLiveEmbedUrl,
  formatAuctionSchedule as formatEventSchedule,
  formatChatTime,
  formatCompactCount,
  getYouTubeThumbUrl,
  getYouTubeWatchUrl,
  parseYouTubeVideoId,
  toDateTimeLocalValue,
} from './auction';

/**
 * Splits headline into two bold display lines so the Trophy Arena poster
 * renders white top line + molten gold bottom line like Image 2.
 */
export function splitArenaHeadline(raw: string | null | undefined, kind: EventStreamKind): {
  top: string;
  bottom: string;
} {
  const clean = (raw || '').trim() || (kind === 'opening' ? 'OPENING NIGHT' : 'ONE LAST BATTLE');
  const words = clean.toUpperCase().split(/\s+/).filter(Boolean);
  if (words.length <= 1) return { top: '', bottom: words[0] || 'FINALS' };
  if (words.length === 2) return { top: words[0], bottom: words[1] };
  return {
    top: words.slice(0, -1).join(' '),
    bottom: words[words.length - 1],
  };
}

export function buildEventShareUrl(id: string): string {
  if (typeof window === 'undefined') return `/events/${id}`;
  return `${window.location.origin}/events/${id}`;
}

export function getCountdownParts(targetIso: string | null | undefined, nowMs: number): {
  active: boolean;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
} | null {
  if (!targetIso) return null;
  const target = Date.parse(targetIso);
  if (!Number.isFinite(target)) return null;
  const diff = target - nowMs;
  if (diff <= 0) return { active: false, days: 0, hours: 0, minutes: 0, seconds: 0 };
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  return { active: true, days, hours, minutes, seconds };
}
