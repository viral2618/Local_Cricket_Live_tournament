import crypto from 'crypto';
import admin from 'firebase-admin';

let initialized = false;

function normalizePrivateKey(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let key = raw.trim();
  if (!key) return null;

  // Strip accidental wrapping quotes from env-var paste
  if (
    (key.startsWith('"') && key.endsWith('"')) ||
    (key.startsWith("'") && key.endsWith("'"))
  ) {
    key = key.slice(1, -1).trim();
  }

  // Collapse double-escaped and literal \n / \r sequences into real newlines
  key = key
    .replace(/\\\\r\\\\n/g, '\n')
    .replace(/\\\\n/g, '\n')
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\n')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  // Re-wrap PEM header, 64-char base64 body lines, and footer cleanly for OpenSSL 3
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

function parseServiceAccount(raw: string): admin.ServiceAccount & { private_key?: string } | null {
  let text = raw.trim();
  if (!text) return null;

  // Support single-quoted raw env values
  if (text.startsWith("'") && text.endsWith("'")) {
    text = text.slice(1, -1).trim();
  }

  // Try direct JSON parse (handles double-stringified JSON too)
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(text);
    if (typeof parsed === 'string') {
      parsed = JSON.parse(parsed);
    }
  } catch {
    // Support base64-encoded service account JSON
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

export function initFirebase() {
  if (initialized) return;
  const serviceAccountRaw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!serviceAccountRaw) {
    console.warn('[FCM] FIREBASE_SERVICE_ACCOUNT_JSON not set — push notifications disabled');
    return;
  }

  const serviceAccount = parseServiceAccount(serviceAccountRaw);
  if (!serviceAccount?.private_key) {
    console.warn('[FCM] Invalid FIREBASE_SERVICE_ACCOUNT_JSON format or private key — push notifications disabled');
    return;
  }

  try {
    // Pre-validate with OpenSSL 3 before calling firebase-admin
    crypto.createPrivateKey(serviceAccount.private_key);
  } catch {
    console.warn('[FCM] Could not decode Firebase private key (check FIREBASE_SERVICE_ACCOUNT_JSON) — push notifications disabled');
    return;
  }

  try {
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
    });
    initialized = true;
    console.log('[FCM] Firebase Admin initialized');
  } catch (e: any) {
    console.warn('[FCM] Init skipped:', e?.message || e);
  }
}

const FCM_CHUNK_SIZE = 500;       // FCM multicast limit
const FCM_CONCURRENCY = 10;       // parallel FCM calls at a time — safe for FCM rate limits

async function sendChunk(
  chunk: string[],
  title: string,
  body: string,
  data: Record<string, string>
): Promise<string[]> {
  try {
    const safeUrl =
      typeof data?.url === 'string' && data.url.startsWith('/') && !data.url.startsWith('//')
        ? data.url
        : '/';
    // Carry title & body inside `data` as well and send high-urgency WebPush headers
    // so Android Doze & iOS Safari Web Push wake root /sw.js immediately in the background
    // and render one clean OS notification via showNotification() with zero duplicates.
    const payloadData: Record<string, string> = {
      ...data,
      title,
      body,
      url: safeUrl,
    };

    const response = await admin.messaging().sendEachForMulticast({
      tokens: chunk,
      data: payloadData,
      webpush: {
        headers: {
          Urgency: 'high',
          TTL: '86400',
        },
        fcmOptions: { link: safeUrl },
      },
      android: { priority: 'high', notification: { title, body, sound: 'default' } },
      apns: {
        headers: { 'apns-priority': '10' },
        payload: { aps: { alert: { title, body }, sound: 'default', badge: 1 } },
      },
    });

    const stale: string[] = [];
    const errorCounts: Record<string, number> = {};
    response.responses.forEach((r, i) => {
      if (!r.success) {
        const code = r.error?.code || 'unknown';
        errorCounts[code] = (errorCounts[code] || 0) + 1;
        // Purge: device tokens revoked by FCM, or malformed/junk tokens
        // (invalid-argument with a token-level message — NOT payload-level errors)
        const msg = (r.error?.message || '').toLowerCase();
        const isStale =
          code === 'messaging/registration-token-not-registered' ||
          (code === 'messaging/invalid-argument' && msg.includes('registration token'));
        if (isStale) stale.push(chunk[i]);
      }
    });
    if (Object.keys(errorCounts).length > 0) {
      console.warn('[FCM] token failures:', JSON.stringify(errorCounts));
    }
    const sent = response.responses.filter((r) => r.success).length;
    console.log(`[FCM] ${sent}/${chunk.length} delivered`);
    return stale;
  } catch (e: any) {
    console.error('[FCM] sendEachForMulticast error:', e.message);
    return [];
  }
}

// Sends to tokens in chunks of 500, with FCM_CONCURRENCY parallel calls.
// Never loads all tokens at once — caller should pass tokens in pages via sendPushInPages.
export async function sendPushToTokens(
  tokens: string[],
  title: string,
  body: string,
  data?: Record<string, string>
): Promise<string[]> {
  if (!initialized) { console.error('[FCM] Not initialized'); return []; }
  if (tokens.length === 0) return [];

  console.log(`[FCM] Sending "${title}" to ${tokens.length} token(s)`);

  const chunks: string[][] = [];
  for (let i = 0; i < tokens.length; i += FCM_CHUNK_SIZE) {
    chunks.push(tokens.slice(i, i + FCM_CHUNK_SIZE));
  }

  const allStale: string[] = [];

  // Process chunks in concurrent batches of FCM_CONCURRENCY
  for (let i = 0; i < chunks.length; i += FCM_CONCURRENCY) {
    const batch = chunks.slice(i, i + FCM_CONCURRENCY);
    const results = await Promise.all(
      batch.map((chunk) => sendChunk(chunk, title, body, data || {}))
    );
    results.forEach((stale) => allStale.push(...stale));
  }

  return allStale;
}

// Streaming send — reads tokens page by page from a generator, never holds all in RAM.
// Use this for global sends (match_started etc.) where token count can be 1M+.
export async function sendPushInPages(
  tokenPageGenerator: AsyncGenerator<string[]>,
  title: string,
  body: string,
  data?: Record<string, string>
): Promise<string[]> {
  if (!initialized) { console.error('[FCM] Not initialized'); return []; }

  const allStale: string[] = [];
  let totalSent = 0;

  for await (const page of tokenPageGenerator) {
    if (page.length === 0) continue;
    totalSent += page.length;
    const stale = await sendPushToTokens(page, title, body, data);
    allStale.push(...stale);
  }

  console.log(`[FCM] Total streamed: ${totalSent} tokens`);
  return allStale;
}
