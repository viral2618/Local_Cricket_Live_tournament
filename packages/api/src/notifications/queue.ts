import { getTokensForMatch, streamAllTokens, removeStaleTokens, checkAndSetThrottle } from './redis';
import { sendPushToTokens, sendPushInPages } from './fcm';

export type NotificationJobData =
  | { type: 'match_started'; matchId: string; matchTitle: string }
  | { type: 'match_ended'; matchId: string; matchTitle: string }
  | { type: 'wicket'; matchId: string; matchTitle: string; batter: string; score: string }
  | { type: 'six'; matchId: string; matchTitle: string; batter: string }
  | { type: 'four'; matchId: string; matchTitle: string; batter: string }
  | { type: 'special_moment'; matchId: string; matchTitle: string; title: string; body: string }
  | { type: 'upcoming_reminder'; matchId: string; matchTitle: string; minutesLeft: number };

// ── Notification targeting strategy ──
// GLOBAL → match_started, match_ended, upcoming_reminder → streamed to all users page by page
// MATCH  → wicket, special_moment                        → only users subscribed to that match
const GLOBAL_TYPES = new Set<NotificationJobData['type']>(['match_started', 'match_ended', 'upcoming_reminder']);

// ── Throttle: special_moment max 1 per match per 60s to avoid spam ──
const THROTTLE_SECONDS: Partial<Record<NotificationJobData['type'], number>> = {
  special_moment: 60,
};

function buildMessage(job: NotificationJobData): { title: string; body: string; url: string } {
  /* Copy style: plain sentences, no emoji — the wicket is the only event
     that earns an exclamation mark. Wording stays identical on the phone
     notification and the in-app island. */
  switch (job.type) {
    case 'match_started':
      return { title: 'Match started', body: job.matchTitle, url: `/match/${job.matchId}` };
    case 'match_ended':
      return { title: 'Match ended', body: job.matchTitle, url: `/match/${job.matchId}` };
    case 'wicket':
      return { title: `Wicket! ${job.batter} is out`, body: `${job.matchTitle} — ${job.score}`, url: `/match/${job.matchId}` };
    case 'six':
      return { title: `Six! ${job.batter}`, body: job.matchTitle, url: `/match/${job.matchId}` };
    case 'four':
      return { title: `Four! ${job.batter}`, body: job.matchTitle, url: `/match/${job.matchId}` };
    case 'special_moment':
      return { title: job.title, body: job.body, url: `/match/${job.matchId}` };
    case 'upcoming_reminder':
      return { title: `Your match starts in ${job.minutesLeft} minutes`, body: job.matchTitle, url: `/match/${job.matchId}` };
  }
}

async function processNotification(data: NotificationJobData) {
  const matchId = 'matchId' in data ? data.matchId : '';

  const ttl = THROTTLE_SECONDS[data.type];
  if (ttl && matchId) {
    const throttled = await checkAndSetThrottle(`${data.type}:${matchId}`, ttl);
    if (throttled) {
      console.log(`[Notification] Throttled "${data.type}" for match ${matchId}`);
      return;
    }
  }

  const { title, body, url } = buildMessage(data);
  const fcmData = { type: data.type, matchId, url };

  if (GLOBAL_TYPES.has(data.type)) {
    const stale = await sendPushInPages(streamAllTokens(), title, body, fcmData);
    if (stale.length > 0) removeStaleTokens(stale).catch(() => {});
    console.log(`[Notification] Global send complete for "${title}"`);
  } else {
    const tokens = await getTokensForMatch(matchId);
    if (tokens.length === 0) return;
    const stale = await sendPushToTokens(tokens, title, body, fcmData);
    if (stale.length > 0) removeStaleTokens(stale).catch(() => {});
    console.log(`[Notification] Sent "${title}" to ${tokens.length} match subscribers`);
  }
}

// No-op — kept so index.ts import doesn't break
export function initNotificationQueue(): void {}

export async function enqueueNotification(data: NotificationJobData): Promise<void> {
  processNotification(data).catch((e) => console.error('[Notification] Failed:', e.message));
}
