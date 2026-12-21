import crypto from 'crypto';
import admin from 'firebase-admin';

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

const EVENT_COLORS: Record<string, string> = {
  wicket: '#e8452c',
  six: '#5fc48a',
  four: '#f3c53a',
  match_started: '#5fc48a',
  match_ended: '#f3c53a',
  upcoming_reminder: '#f3c53a',
  special_moment: '#a78bd8',
  custom: '#f3c53a',
};

export function buildFcmMulticastPayload(
  tokens: string[],
  title: string,
  body: string,
  data: Record<string, string>
): admin.messaging.MulticastMessage {
  const safeUrl =
    typeof data?.url === 'string' && data.url.startsWith('/') && !data.url.startsWith('//')
      ? data.url
      : '/';

  const payloadData: Record<string, string> = {};
  for (const [k, v] of Object.entries({ ...data, title, body, url: safeUrl })) {
    if (v !== undefined && v !== null) {
      payloadData[k] = String(v);
    }
  }

  const eventType = EVENT_COLORS[payloadData.type] ? payloadData.type : 'match_started';
  const androidColor = EVENT_COLORS[eventType];
  const androidTag = payloadData.tag || `gc-${eventType}`;

  // FCM HTTP v1 strictly requires webpush.fcm_options.link to be a full https:// URL.
  // Passing a relative path like '/alerts' makes FCM reject the ENTIRE message with
  // INVALID_ARGUMENT! Only include fcmOptions.link when we have a real https:// origin;
  // root /sw.js notificationclick already opens data.url relative to self.location.origin.
  const httpsLink = resolveHttpsLink(safeUrl);
  const bannerUrl = resolveHttpsLink(`/notifications/${eventType}-banner.png`);

  return {
    tokens,
    data: payloadData,
    webpush: {
      headers: {
        Urgency: 'high',
        TTL: '86400',
      },
      ...(httpsLink ? { fcmOptions: { link: httpsLink } } : {}),
    },
    android: {
      priority: 'high',
      notification: {
        title,
        body,
        sound: 'default',
        color: androidColor,
        tag: androidTag,
        ...(bannerUrl ? { imageUrl: bannerUrl } : {}),
      },
    },
    apns: {
      headers: { 'apns-priority': '10' },
      payload: { aps: { alert: { title, body }, sound: 'default', badge: 1 } },
    },
  };
}

async function sendChunkDetailed(
  chunk: string[],
  title: string,
  body: string,
  data: Record<string, string>
): Promise<PushDeliveryResult> {
  try {
    const message = buildFcmMulticastPayload(chunk, title, body, data);
    const response = await admin.messaging().sendEachForMulticast(message);

    const stale: string[] = [];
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
        if (isStale) stale.push(chunk[i]);
      }
    });

    if (failed > 0) {
      console.warn('[FCM] token failures:', JSON.stringify(errorCounts), errors.join(' | '));
    }
    console.log(`[FCM] ${delivered}/${chunk.length} delivered (${failed} failed, ${stale.length} stale)`);
    return { delivered, failed, stale, errors };
  } catch (e: any) {
    const errMsg = e?.message || 'sendEachForMulticast failed';
    console.error('[FCM] sendEachForMulticast error:', errMsg);
    return { delivered: 0, failed: chunk.length, stale: [], errors: [errMsg] };
  }
}

export async function sendPushToTokensDetailed(
  tokens: string[],
  title: string,
  body: string,
  data?: Record<string, string>
): Promise<PushDeliveryResult> {
  if (!initialized) {
    const msg = initError || 'Firebase Admin is not initialized';
    console.error('[FCM] Not initialized:', msg);
    return { delivered: 0, failed: tokens.length, stale: [], errors: [msg] };
  }
  if (tokens.length === 0) {
    return { delivered: 0, failed: 0, stale: [], errors: [] };
  }

  console.log(`[FCM] Sending "${title}" to ${tokens.length} token(s)`);

  const chunks: string[][] = [];
  for (let i = 0; i < tokens.length; i += FCM_CHUNK_SIZE) {
    chunks.push(tokens.slice(i, i + FCM_CHUNK_SIZE));
  }

  const agg: PushDeliveryResult = { delivered: 0, failed: 0, stale: [], errors: [] };

  for (let i = 0; i < chunks.length; i += FCM_CONCURRENCY) {
    const batch = chunks.slice(i, i + FCM_CONCURRENCY);
    const results = await Promise.all(
      batch.map((chunk) => sendChunkDetailed(chunk, title, body, data || {}))
    );
    for (const r of results) {
      agg.delivered += r.delivered;
      agg.failed += r.failed;
      agg.stale.push(...r.stale);
      for (const err of r.errors) {
        if (!agg.errors.includes(err) && agg.errors.length < 5) agg.errors.push(err);
      }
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

  const allStale: string[] = [];
  let totalSent = 0;
  let totalDelivered = 0;

  for await (const page of tokenPageGenerator) {
    if (page.length === 0) continue;
    totalSent += page.length;
    const res = await sendPushToTokensDetailed(page, title, body, data);
    totalDelivered += res.delivered;
    allStale.push(...res.stale);
  }

  console.log(`[FCM] Total streamed: ${totalDelivered}/${totalSent} delivered`);
  return allStale;
}
