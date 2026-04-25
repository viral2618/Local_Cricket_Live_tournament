import admin from 'firebase-admin';

let initialized = false;

export function initFirebase() {
  if (initialized) return;
  const serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!serviceAccount) {
    console.warn('[FCM] FIREBASE_SERVICE_ACCOUNT_JSON not set — push notifications disabled');
    return;
  }
  try {
    admin.initializeApp({
      credential: admin.credential.cert(JSON.parse(serviceAccount)),
    });
    initialized = true;
    console.log('[FCM] Firebase Admin initialized');
  } catch (e: any) {
    console.error('[FCM] Init failed:', e.message);
  }
}

export async function sendPushToTokens(
  tokens: string[],
  title: string,
  body: string,
  data?: Record<string, string>
): Promise<string[]> {  // returns stale tokens to remove
  if (!initialized) {
    console.error('[FCM] Not initialized — cannot send push');
    return [];
  }
  if (tokens.length === 0) {
    console.warn('[FCM] No tokens to send to');
    return [];
  }

  console.log(`[FCM] Sending "${title}" to ${tokens.length} token(s)`);

  const allStale: string[] = [];
  const chunks: string[][] = [];
  for (let i = 0; i < tokens.length; i += 500) chunks.push(tokens.slice(i, i + 500));

  for (const chunk of chunks) {
    try {
      const response = await admin.messaging().sendEachForMulticast({
        tokens: chunk,
        // Top-level data — available in SW as payload.data
        data: data || {},
        notification: { title, body },
        webpush: {
          notification: {
            title,
            body,
            icon: '/favicon.svg',
            badge: '/favicon.svg',
          },
          // fcmOptions.link opens this URL when notification is clicked
          fcmOptions: { link: data?.url || '/' },
        },
        android: { priority: 'high', notification: { sound: 'default' } },
        apns: { payload: { aps: { sound: 'default', badge: 1 } } },
      });

      const stale: string[] = [];
      response.responses.forEach((r, i) => {
        if (!r.success) {
          console.error(`[FCM] Token[${i}] failed: ${r.error?.code} — ${r.error?.message}`);
          if (r.error?.code === 'messaging/registration-token-not-registered') stale.push(chunk[i]);
        }
      });
      const sent = response.responses.filter((r) => r.success).length;
      console.log(`[FCM] ${sent}/${chunk.length} delivered`);
      allStale.push(...stale);
    } catch (e: any) {
      console.error('[FCM] sendEachForMulticast error:', e.message);
    }
  }
  return allStale;
}
