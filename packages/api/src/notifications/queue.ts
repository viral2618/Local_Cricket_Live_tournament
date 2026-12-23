import crypto from 'crypto';
import {
  getTokensForMatch,
  streamAllTokens,
  removeStaleTokens,
  checkAndSetThrottle,
  claimEventOnce,
} from './redis';
import { sendPushToTokens, sendPushInPages } from './fcm';
import { getNotificationTemplate, safeMatchUrl, type NotificationEventType } from './templates';

export type NotificationJobData =
  | { type: 'match_started'; matchId: string; matchTitle: string; eventId?: string }
  | { type: 'match_ended'; matchId: string; matchTitle: string; score?: string; eventId?: string }
  | {
      type: 'wicket';
      matchId: string;
      matchTitle: string;
      batter: string;
      score: string;
      overs?: number | string;
      bowler?: string;
      seq?: number;
      eventId?: string;
    }
  | {
      type: 'six';
      matchId: string;
      matchTitle: string;
      batter: string;
      score?: string;
      overs?: number | string;
      seq?: number;
      eventId?: string;
    }
  | {
      type: 'four';
      matchId: string;
      matchTitle: string;
      batter: string;
      score?: string;
      overs?: number | string;
      seq?: number;
      eventId?: string;
    }
  | {
      type: 'special_moment';
      matchId: string;
      matchTitle: string;
      title: string;
      body: string;
      seq?: number;
      eventId?: string;
    }
  | {
      type: 'upcoming_reminder';
      matchId: string;
      matchTitle: string;
      minutesLeft: number;
      eventId?: string;
    };

// Targeting strategy:
// GLOBAL -> match_started, match_ended, upcoming_reminder -> streamed to all users page by page
// MATCH  -> wicket, six, four, special_moment             -> match subscribers (deduped)
const GLOBAL_TYPES = new Set<NotificationEventType>([
  'match_started',
  'match_ended',
  'upcoming_reminder',
]);

// Throttle windows prevent notification spam bursts per match:
// - Ordinary 4s/6s are no longer pushed from score:update, and direct callers are strictly capped.
// - Wickets allow at most 1 ordinary alert every 90s (hat-trick / 5-for still fire as special_moment).
// - Special moments (50/100, milestones, hat-tricks, boundary bursts) allow at most 1 every 2 min.
const THROTTLE_SECONDS: Partial<Record<NotificationEventType, number>> = {
  wicket: 90,
  six: 180,
  four: 300,
  special_moment: 120,
};

// Idempotency TTLs prevent duplicate delivery from retries, PATCH+score race, or double-taps
const DEDUPE_TTL_SECONDS: Record<NotificationEventType, number> = {
  match_started: 120,
  match_ended: 120,
  upcoming_reminder: 300,
  wicket: 180,
  six: 180,
  four: 180,
  special_moment: 180,
  custom: 60,
};

function fmtOvers(overs?: number | string): string {
  if (overs === undefined || overs === null || overs === '') return '';
  return ` after ${overs} ov`;
}

function buildEventId(job: NotificationJobData): string {
  if (job.eventId && job.eventId.trim()) return job.eventId.trim().slice(0, 120);
  const m = job.matchId || 'global';
  switch (job.type) {
    case 'match_started':
    case 'match_ended':
      // Deduplicate match lifecycle transitions within the TTL window
      return `gc-${job.type}-${m}`;
    case 'upcoming_reminder':
      return `gc-upcoming-${m}-${job.minutesLeft}`;
    case 'wicket':
      return `gc-wicket-${m}-${job.seq ?? job.score}`;
    case 'six':
    case 'four':
      return `gc-${job.type}-${m}-${job.seq ?? `${job.score || ''}-${job.overs || ''}`}`;
    case 'special_moment':
      return `gc-moment-${m}-${job.seq ?? crypto.createHash('sha1').update(`${job.title}:${job.body}`).digest('hex').slice(0, 10)}`;
  }
}

function buildMessage(job: NotificationJobData): { title: string; body: string; url: string } {
  const url = safeMatchUrl(job.matchId, job.type);
  switch (job.type) {
    case 'match_started':
      return {
        title: job.matchTitle || 'Match is LIVE',
        body: 'Toss done. Match is live now — tap to watch ball-by-ball.',
        url,
      };
    case 'match_ended':
      return {
        title: `Final Result: ${job.matchTitle}`,
        body: job.score
          ? `${job.score} — tap to view the full scorecard.`
          : 'Match finished — tap to view the complete scorecard.',
        url,
      };
    case 'wicket': {
      const ov = fmtOvers(job.overs);
      const bowlerNote = job.bowler ? ` b ${job.bowler}` : '';
      return {
        title: `Wicket! ${job.batter} is out`,
        body: `${job.batter}${bowlerNote}. ${job.matchTitle} — ${job.score}${ov}.`,
        url,
      };
    }
    case 'six': {
      const ov = fmtOvers(job.overs);
      const scorePart = job.score ? ` — ${job.score}${ov}` : '';
      return {
        title: `Six! ${job.batter} into the crowd`,
        body: `${job.matchTitle}${scorePart}`,
        url,
      };
    }
    case 'four': {
      const ov = fmtOvers(job.overs);
      const scorePart = job.score ? ` — ${job.score}${ov}` : '';
      return {
        title: `Four! ${job.batter} finds the gap`,
        body: `${job.matchTitle}${scorePart}`,
        url,
      };
    }
    case 'special_moment':
      return {
        title: job.title,
        body: job.body,
        url,
      };
    case 'upcoming_reminder':
      return {
        title: job.matchTitle || 'Match starting soon',
        body: `Starts in ${job.minutesLeft} min — tap to open the live match room.`,
        url,
      };
  }
}

async function processNotification(data: NotificationJobData) {
  const matchId = data.matchId || '';
  const eventId = buildEventId(data);
  const dedupeTtl = DEDUPE_TTL_SECONDS[data.type] ?? 120;

  // Atomic idempotency guard: guarantees one event produces at most one push batch
  const claimed = await claimEventOnce(eventId, dedupeTtl);
  if (!claimed) {
    console.log(`[Notification] Duplicate skipped [event=${eventId}]`);
    return;
  }

  const throttleTtl = THROTTLE_SECONDS[data.type];
  if (throttleTtl && matchId) {
    const throttled = await checkAndSetThrottle(`${data.type}:${matchId}`, throttleTtl);
    if (throttled) {
      console.log(`[Notification] Throttled "${data.type}" for match ${matchId}`);
      return;
    }
  }

  const tpl = getNotificationTemplate(data.type);
  const { title, body, url } = buildMessage(data);
  const fcmData: Record<string, string> = {
    type: tpl.type,
    matchId,
    url,
    eventId,
    notificationId: eventId,
    tag: eventId,
    channelId: tpl.channelId,
  };

  if (GLOBAL_TYPES.has(data.type)) {
    const stale = await sendPushInPages(streamAllTokens(), title, body, fcmData);
    if (stale.length > 0) removeStaleTokens(stale).catch(() => {});
    console.log(`[Notification] Global send complete [event=${eventId}] "${title}"`);
  } else {
    const tokens = await getTokensForMatch(matchId);
    if (tokens.length === 0) return;
    const stale = await sendPushToTokens(tokens, title, body, fcmData);
    if (stale.length > 0) removeStaleTokens(stale).catch(() => {});
    console.log(`[Notification] Sent [event=${eventId}] "${title}" to ${tokens.length} subscriber(s)`);
  }
}

// No-op — kept so index.ts import doesn't break
export function initNotificationQueue(): void {}

export async function enqueueNotification(data: NotificationJobData): Promise<void> {
  processNotification(data).catch((e) => console.error('[Notification] Failed:', e?.message || e));
}
