import crypto from 'crypto';
import admin from 'firebase-admin';
import { getNotificationTemplate } from './templates';
import { normalizeTokenList } from './redis';

let initialized = false;
let initError: string | null = null;

function normalizePrivateKey(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let key = raw.trim();
  if (!key) return null;

  if (
    (key.startsWith('"') && key.endsWith('"')) ||
    (key.startsWith("'") && key.endsWith("'"))
  ) {
    key = key.slice(1, -1).trim();
  }

  key = key
    .replace(/\\\\r\\\\n/g, '\n')
    .replace(/\\\\n/g, '\n')
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\n')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  const match = key.match(
    /(-----BEGIN (?:RSA )?PRIVATE KEY-----)([\s\S]*?)(-----END (?:RSA )?PRIVATE KEY-----)/
  );
  if (!match) return null;

  const [, header, body, footer] = match;
  const cleanedBody = body.replace(/\s+/g, '');
  if (!cleanedBody) return null;

  const wrappedBody = cleanedBody.match(/.{1,64}/g)?.join('\n') || cleanedBody;
  return `${header}\n${wrappedBody}\n${footer}\n`;
}

function parseServiceAccount(raw: string): (admin.ServiceAccount & { private_key?: string }) | null {
  let text = raw.trim();
  if (!text) return null;

  if (text.startsWith("'") && text.endsWith("'")) {
    text = text.slice(1, -1).trim();
  }

  let parsed: unknown = null;
  try {
    parsed = JSON.parse(text);
    if (typeof parsed === 'string') {
      parsed = JSON.parse(parsed);
    }
  } catch {
    if (!text.startsWith('{')) {
      try {
        const decoded = Buffer.from(text, 'base64').toString('utf8').trim();
        parsed = JSON.parse(decoded);
      } catch {
        return null;
      }
    } else {
      return null;
    }
  }

  if (!parsed || typeof parsed !== 'object') return null;
  const account = parsed as Record<string, unknown>;
  const normalizedKey = normalizePrivateKey(account.private_key ?? account.privateKey);
  if (!normalizedKey) return null;

  return {
    ...(account as admin.ServiceAccount),
    private_key: normalizedKey,
  };
}

export function isFirebaseReady(): boolean {
  return initialized;
}

export function getFirebaseInitError(): string | null {
  return initError;
}

export function initFirebase() {
  if (initialized) return;
  const serviceAccountRaw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!serviceAccountRaw) {
    initError = 'FIREBASE_SERVICE_ACCOUNT_JSON env var is not set on the API server.';
    console.warn('[FCM] FIREBASE_SERVICE_ACCOUNT_JSON not set — push notifications disabled');
    return;
  }

  const serviceAccount = parseServiceAccount(serviceAccountRaw);
  if (!serviceAccount?.private_key) {
    initError = 'FIREBASE_SERVICE_ACCOUNT_JSON has invalid JSON or missing private_key.';
    console.warn('[FCM] Invalid FIREBASE_SERVICE_ACCOUNT_JSON format or private key — push notifications disabled');
    return;
  }

  try {
    crypto.createPrivateKey(serviceAccount.private_key);
  } catch {
    initError = 'Could not decode Firebase private_key PEM in FIREBASE_SERVICE_ACCOUNT_JSON.';
    console.warn('[FCM] Could not decode Firebase private key (check FIREBASE_SERVICE_ACCOUNT_JSON) — push notifications disabled');
    return;
  }

  try {
    if (admin.apps.length === 0) {
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
      });
    }
    initialized = true;
    initError = null;
    console.log('[FCM] Firebase Admin initialized');
  } catch (e: any) {
    initError = e?.message || 'Firebase Admin initializeApp failed';
    console.warn('[FCM] Init skipped:', initError);
  }
}

export interface PushDeliveryResult {
  delivered: number;
  failed: number;
  stale: string[];
  errors: string[];
}

const FCM_CHUNK_SIZE = 500;
const FCM_CONCURRENCY = 10;

function resolveHttpsLink(safeRelativePath: string): string | null {
  const candidates = [
    process.env.WEB_URL,
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.APP_URL,
  ];
  for (const raw of candidates) {
    const base = (raw || '').trim().replace(/\/+$/, '');
    if (
      /^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(base) &&
      !/yourdomain\.com|your-api\.up\.railway\.app/i.test(base)
    ) {
      return `${base}${safeRelativePath}`;
    }
  }
  return null;
}

function sanitizeRelativeUrl(raw?: string): string {
  if (typeof raw !== 'string') return '/';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return '/';
  return trimmed;
}

export function buildFcmMulticastPayload(
  tokens: string[],
  title: string,
  body: string,
  data: Record<string, string>
): admin.messaging.MulticastMessage {
  const safeUrl = sanitizeRelativeUrl(data?.url);
  const tpl = getNotificationTemplate(data?.type);
  const eventId = data?.eventId || data?.notificationId || data?.tag || `gc-${tpl.type}-${Date.now()}`;
  const tag = data?.tag || eventId;

  const payloadData: Record<string, string> = {};
  for (const [k, v] of Object.entries({
    ...data,
    type: tpl.type,
    title,
    body,
    url: safeUrl,
    eventId,
    notificationId: eventId,
    tag,
    channelId: tpl.channelId,
    cta: tpl.cta,
    icon: tpl.iconPath,
    image: tpl.bannerPath,
  })) {
    if (v !== undefined && v !== null) {
      payloadData[k] = String(v);
    }
  }

  // FCM HTTP v1 strictly requires webpush.fcm_options.link to be a full https:// URL.
  // Passing a relative path causes INVALID_ARGUMENT. Root /sw.js handles data.url safely.
  // Web Push intentionally omits `webpush.notification` so /sw.js renders exactly ONE
  // custom per-event notification (no browser auto-banner duplicate).
  const httpsLink = resolveHttpsLink(safeUrl);
  const bannerUrl = resolveHttpsLink(tpl.bannerPath);

  return {
    tokens,
    data: payloadData,
    webpush: {
      headers: {
        Urgency: tpl.priority === 'high' ? 'high' : 'normal',
        TTL: '86400',
      },
      ...(httpsLink ? { fcmOptions: { link: httpsLink } } : {}),
    },
    android: {
      priority: tpl.priority === 'high' ? 'high' : 'normal',
      collapseKey: tag,
      notification: {
        title,
        body,
        sound: 'default',
        color: tpl.color,
        tag,
        channelId: tpl.channelId,
        visibility: 'public',
        ticker: `${tpl.label}: ${title}`,
        defaultVibrateTimings: false,
        vibrateTimingsMillis: tpl.vibrateMs,
        ...(bannerUrl ? { imageUrl: bannerUrl } : {}),
      },
    },
    apns: {
      headers: {
        'apns-priority': tpl.priority === 'high' ? '10' : '5',
        'apns-collapse-id': tag.slice(0, 64),
      },
      payload: {
        aps: {
          alert: { title, body },
          sound: 'default',
          badge: 1,
          'mutable-content': 1,
          category: tpl.iosCategory,
          'thread-id': data?.matchId ? `match-${data.matchId}` : tpl.channelId,
        },
      },
      ...(bannerUrl ? { fcmOptions: { imageUrl: bannerUrl } } : {}),
    },
  };
}

export interface ChunkDetailedResult extends PushDeliveryResult {
  retryable: string[];
}

async function sendChunkDetailed(
  chunk: string[],
  title: string,
  body: string,
  data: Record<string, string>
): Promise<ChunkDetailedResult> {
  try {
    const message = buildFcmMulticastPayload(chunk, title, body, data);
    const response = await admin.messaging().sendEachForMulticast(message);

    const stale: string[] = [];
    const retryable: string[] = [];
    const errors: string[] = [];
    const errorCounts: Record<string, number> = {};
    let delivered = 0;
    let failed = 0;

    response.responses.forEach((r, i) => {
      if (r.success) {
        delivered++;
      } else {
        failed++;
        const code = r.error?.code || 'unknown';
        const rawMsg = r.error?.message || 'FCM rejected message';
        errorCounts[code] = (errorCounts[code] || 0) + 1;
        const summary = `${code}: ${rawMsg}`;
        if (!errors.includes(summary) && errors.length < 5) {
          errors.push(summary);
        }
        const msg = rawMsg.toLowerCase();
        const isStale =
          code === 'messaging/registration-token-not-registered' ||
          code === 'messaging/mismatched-credential' ||
          (code === 'messaging/invalid-argument' && msg.includes('registration token'));
        const isTransient =
          code === 'messaging/internal-error' ||
          code === 'messaging/server-unavailable' ||
          code === 'messaging/quota-exceeded';
        if (isStale) stale.push(chunk[i]);
        else if (isTransient) retryable.push(chunk[i]);
      }
    });

    if (failed > 0) {
      console.warn('[FCM] token failures:', JSON.stringify(errorCounts), errors.join(' | '));
    }
    console.log(`[FCM] ${delivered}/${chunk.length} delivered (${failed} failed, ${stale.length} stale, ${retryable.length} retryable)`);
    return { delivered, failed, stale, retryable, errors };
  } catch (e: any) {
    const errMsg = e?.message || 'sendEachForMulticast failed';
    console.error('[FCM] sendEachForMulticast error:', errMsg);
    return { delivered: 0, failed: chunk.length, stale: [], retryable: chunk, errors: [errMsg] };
  }
}

export async function sendPushToTokensDetailed(
  tokens: string[],
  title: string,
  body: string,
  data?: Record<string, string>
): Promise<PushDeliveryResult> {
  const uniqueTokens = normalizeTokenList(tokens);
  if (!initialized) {
    const msg = initError || 'Firebase Admin is not initialized';
    console.error('[FCM] Not initialized:', msg);
    return { delivered: 0, failed: uniqueTokens.length, stale: [], errors: [msg] };
  }
  if (uniqueTokens.length === 0) {
    return { delivered: 0, failed: 0, stale: [], errors: [] };
  }

  // Ensure retries for this call reuse the exact same eventId/tag for idempotency
  const baseData: Record<string, string> = { ...(data || {}) };
  if (!baseData.eventId) {
    baseData.eventId = baseData.notificationId || baseData.tag || `gc-${baseData.type || 'match_started'}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  }
  if (!baseData.tag) baseData.tag = baseData.eventId;

  console.log(`[FCM] Sending "${title}" [event=${baseData.eventId}] to ${uniqueTokens.length} unique token(s)`);

  const chunks: string[][] = [];
  for (let i = 0; i < uniqueTokens.length; i += FCM_CHUNK_SIZE) {
    chunks.push(uniqueTokens.slice(i, i + FCM_CHUNK_SIZE));
  }

  const agg: PushDeliveryResult = { delivered: 0, failed: 0, stale: [], errors: [] };
  const retryTokens: string[] = [];

  for (let i = 0; i < chunks.length; i += FCM_CONCURRENCY) {
    const batch = chunks.slice(i, i + FCM_CONCURRENCY);
    const results = await Promise.all(
      batch.map((chunk) => sendChunkDetailed(chunk, title, body, baseData))
    );
    for (const r of results) {
      agg.delivered += r.delivered;
      agg.failed += r.failed;
      agg.stale.push(...r.stale);
      retryTokens.push(...r.retryable);
      for (const err of r.errors) {
        if (!agg.errors.includes(err) && agg.errors.length < 5) agg.errors.push(err);
      }
    }
  }

  // Single safe retry strictly for transient failures (never re-sends to delivered tokens)
  if (retryTokens.length > 0) {
    await new Promise((r) => setTimeout(r, 800));
    const retryUnique = normalizeTokenList(retryTokens);
    const retryRes = await sendChunkDetailed(retryUnique, title, body, baseData);
    agg.delivered += retryRes.delivered;
    agg.failed = Math.max(0, agg.failed - retryRes.delivered);
    agg.stale.push(...retryRes.stale);
    for (const err of retryRes.errors) {
      if (!agg.errors.includes(err) && agg.errors.length < 5) agg.errors.push(err);
    }
  }

  return agg;
}

export async function sendPushToTokens(
  tokens: string[],
  title: string,
  body: string,
  data?: Record<string, string>
): Promise<string[]> {
  const res = await sendPushToTokensDetailed(tokens, title, body, data);
  return res.stale;
}

export async function sendPushInPages(
  tokenPageGenerator: AsyncGenerator<string[]>,
  title: string,
  body: string,
  data?: Record<string, string>
): Promise<string[]> {
  if (!initialized) {
    console.error('[FCM] Not initialized');
    return [];
  }

  const baseData: Record<string, string> = { ...(data || {}) };
  if (!baseData.eventId) {
    baseData.eventId = baseData.notificationId || baseData.tag || `gc-${baseData.type || 'match_started'}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  }
  if (!baseData.tag) baseData.tag = baseData.eventId;

  const seenTokens = new Set<string>();
  const allStale: string[] = [];
  let totalSent = 0;
  let totalDelivered = 0;

  for await (const page of tokenPageGenerator) {
    const fresh = normalizeTokenList(page).filter((t) => !seenTokens.has(t));
    if (fresh.length === 0) continue;
    fresh.forEach((t) => seenTokens.add(t));
    totalSent += fresh.length;
    const res = await sendPushToTokensDetailed(fresh, title, body, baseData);
    totalDelivered += res.delivered;
    allStale.push(...res.stale);
  }

  console.log(`[FCM] Total streamed [event=${baseData.eventId}]: ${totalDelivered}/${totalSent} delivered`);
  return allStale;
}
