import admin from 'firebase-admin';

let initialized = false;

export function initFirebase() {
  if (initialized) return;
  const serviceAccountEnv = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!serviceAccountEnv) {
    console.warn('[FCM] FIREBASE_SERVICE_ACCOUNT_JSON not set — push notifications disabled');
    return;
  }
  try {
    let serviceAccount: any;
    try {
      serviceAccount = JSON.parse(serviceAccountEnv);
    } catch {
      serviceAccount = JSON.parse(serviceAccountEnv.replace(/\\n/g, '\n'));
    }
    if (!serviceAccount?.client_email) {
      console.warn('[FCM] Service account missing client_email property — push notifications disabled');
      return;
    }
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
    });
    initialized = true;
    console.log('[FCM] Firebase Admin initialized');
  } catch (e: any) {
    console.error('[FCM] Init failed:', e.message);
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
    const response = await admin.messaging().sendEachForMulticast({
      tokens: chunk,
      data,
      notification: { title, body },
      webpush: {
        notification: { title, body, icon: '/favicon.svg', badge: '/favicon.svg' },
        fcmOptions: { link: data?.url || '/' },
      },
      android: { priority: 'high', notification: { sound: 'default' } },
      apns: { payload: { aps: { sound: 'default', badge: 1 } } },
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
