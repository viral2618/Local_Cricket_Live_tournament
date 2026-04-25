import { Queue, Worker, Job } from 'bullmq';
import { getRedis, getTokensForMatch, getAllTokens, removeStaleTokens } from './redis';
import { sendPushToTokens } from './fcm';

export type NotificationJobData =
  | { type: 'match_started'; matchId: string; matchTitle: string }
  | { type: 'match_ended'; matchId: string; matchTitle: string }
  | { type: 'wicket'; matchId: string; matchTitle: string; batter: string; score: string }
  | { type: 'six'; matchId: string; matchTitle: string; batter: string }
  | { type: 'four'; matchId: string; matchTitle: string; batter: string }
  | { type: 'upcoming_reminder'; matchId: string; matchTitle: string; minutesLeft: number };

let notificationQueue: Queue | null = null;
let notificationWorker: Worker | null = null;

function buildMessage(job: NotificationJobData): { title: string; body: string; url: string } {
  switch (job.type) {
    case 'match_started':
      return { title: '🏏 Match Started!', body: job.matchTitle, url: `/match/${job.matchId}` };
    case 'match_ended':
      return { title: '🏆 Match Ended', body: job.matchTitle, url: `/match/${job.matchId}` };
    case 'wicket':
      return { title: `🎯 WICKET! ${job.batter} is out`, body: `${job.matchTitle} — ${job.score}`, url: `/match/${job.matchId}` };
    case 'six':
      return { title: `💥 SIX by ${job.batter}!`, body: job.matchTitle, url: `/match/${job.matchId}` };
    case 'four':
      return { title: `🔥 FOUR by ${job.batter}!`, body: job.matchTitle, url: `/match/${job.matchId}` };
    case 'upcoming_reminder':
      return { title: `⏰ Match in ${job.minutesLeft} mins`, body: job.matchTitle, url: `/match/${job.matchId}` };
  }
}

async function processNotification(job: Job<NotificationJobData>) {
  const data = job.data;
  const { title, body, url } = buildMessage(data);

  const matchTokens = 'matchId' in data ? await getTokensForMatch(data.matchId) : [];
  const allTokens = await getAllTokens();

  const tokenSet = new Set([...matchTokens, ...allTokens]);
  const tokens = Array.from(tokenSet);

  if (tokens.length === 0) return;

  const stale = await sendPushToTokens(tokens, title, body, {
    type: data.type,
    matchId: 'matchId' in data ? data.matchId : '',
    url,
  });
  if (stale.length > 0) removeStaleTokens(stale).catch(() => {});

  console.log(`[NotificationWorker] Sent "${title}" to ${tokens.length} devices`);
}

// Direct send — used as fallback when Redis is unavailable
async function sendDirect(data: NotificationJobData): Promise<void> {
  const { title, body, url } = buildMessage(data);
  const matchTokens = 'matchId' in data ? await getTokensForMatch(data.matchId) : [];
  const allTokens = await getAllTokens();
  const tokens = Array.from(new Set([...matchTokens, ...allTokens]));
  if (tokens.length === 0) return;
  const stale = await sendPushToTokens(tokens, title, body, {
    type: data.type,
    matchId: 'matchId' in data ? data.matchId : '',
    url,
  });
  if (stale.length > 0) removeStaleTokens(stale).catch(() => {});
  console.log(`[FCM Direct] Sent "${title}" to ${tokens.length} devices`);
}

export function initNotificationQueue(): void {
  const redis = getRedis();
  if (!redis) return;

  notificationQueue = new Queue('notifications', {
    connection: redis,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: 100,
      removeOnFail: 50,
    },
  });

  notificationWorker = new Worker('notifications', processNotification, {
    connection: redis,
    concurrency: 5,
  });

  notificationWorker.on('failed', (job, err) => {
    console.error(`[NotificationWorker] Job ${job?.id} failed:`, err.message);
  });

  console.log('[NotificationQueue] Initialized');
}

export async function enqueueNotification(data: NotificationJobData): Promise<void> {
  // If BullMQ queue is available, use it (retries, dedup, backoff)
  if (notificationQueue) {
    try {
      await notificationQueue.add(data.type, data, {
        jobId: `${data.type}:${'matchId' in data ? data.matchId : 'global'}:${Math.floor(Date.now() / 5000)}`,
      });
      return;
    } catch (e: any) {
      console.warn('[NotificationQueue] Enqueue failed, falling back to direct send:', e.message);
    }
  }
  // Fallback: send directly via FCM without Redis
  sendDirect(data).catch((e) => console.error('[FCM Direct] Failed:', e.message));
}
