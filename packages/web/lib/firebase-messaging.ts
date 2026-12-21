import { initializeApp, getApps } from 'firebase/app';
import { getMessaging, getToken, deleteToken, onMessage, isSupported, Messaging } from 'firebase/messaging';

function cleanEnv(raw?: string): string {
  if (!raw) return '';
  return raw.trim().replace(/^["']|["']$/g, '').replace(/[\r\n]/g, '').trim();
}

const firebaseConfig = {
  apiKey: cleanEnv(process.env.NEXT_PUBLIC_FIREBASE_API_KEY),
  authDomain: cleanEnv(process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN),
  projectId: cleanEnv(process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID),
  storageBucket: cleanEnv(process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET),
  messagingSenderId: cleanEnv(process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID),
  appId: cleanEnv(process.env.NEXT_PUBLIC_FIREBASE_APP_ID),
};

const VAPID_KEY = cleanEnv(process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY);

function getFirebaseApp() {
  if (getApps().length > 0) return getApps()[0];
  return initializeApp(firebaseConfig);
}

let messaging: Messaging | null = null;
let supportedChecked = false;
let isBrowserSupported = false;

export async function getFirebaseMessaging(): Promise<Messaging | null> {
  if (typeof window === 'undefined') return null;
  if (!firebaseConfig.apiKey || !firebaseConfig.projectId || !firebaseConfig.appId) return null;
  if (!supportedChecked) {
    supportedChecked = true;
    try {
      isBrowserSupported = await isSupported();
    } catch {
      isBrowserSupported = false;
    }
  }
  if (!isBrowserSupported) return null;
  if (!messaging) {
    try {
      messaging = getMessaging(getFirebaseApp());
    } catch {
      console.warn('[FCM] getMessaging not supported in this browser/environment');
      messaging = null;
    }
  }
  return messaging;
}

function base64UrlToUint8Array(base64Url: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function arrayBufferToBase64Url(buf: ArrayBuffer | null): string {
  if (!buf) return '';
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

// Use the ONE unified root PWA Service Worker (/sw.js on scope '/') for Web Push.
// Also clean up any legacy /firebase-cloud-messaging-push-scope registration and report
// whether we migrated so callers know to bind a fresh subscription.
async function getUnifiedPushServiceWorker(): Promise<{
  reg?: ServiceWorkerRegistration;
  migratedLegacy: boolean;
}> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return { migratedLegacy: false };
  }
  let migratedLegacy = false;
  try {
    const existing = await navigator.serviceWorker.getRegistrations();
    for (const r of existing) {
      const scriptUrl = r.active?.scriptURL || r.installing?.scriptURL || r.waiting?.scriptURL || '';
      if (scriptUrl.includes('firebase-messaging-sw.js') || r.scope.includes('firebase-cloud-messaging-push-scope')) {
        const unreg = await r.unregister().catch(() => false);
        if (unreg) migratedLegacy = true;
      }
    }

    const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    reg.update().catch(() => {});

    if (!reg.active) {
      const worker = reg.installing || reg.waiting;
      if (worker) {
        await new Promise<void>((resolve) => {
          const timeout = window.setTimeout(resolve, 4000);
          worker.addEventListener('statechange', () => {
            if (worker.state === 'activated' || worker.state === 'redundant') {
              window.clearTimeout(timeout);
              resolve();
            }
          });
        });
      }
    }
    return { reg, migratedLegacy };
  } catch (e: any) {
    console.error('[FCM] Unified /sw.js registration failed:', e?.message || e);
    return { migratedLegacy };
  }
}

// Direct Web Push -> Firebase Installations -> FCM Registration REST fallback.
// Completely bypasses corrupted IndexedDB state in @firebase/installations & @firebase/messaging
// and guarantees a genuine FCM token bound directly to root /sw.js's PushSubscription.
async function subscribeDirectlyViaFcmRest(
  swReg: ServiceWorkerRegistration,
  forceNewSub: boolean
): Promise<{ token?: string; error?: string }> {
  if (!swReg.pushManager) {
    return { error: 'PushManager is unavailable in this browser context.' };
  }

  let sub = await swReg.pushManager.getSubscription().catch(() => null);
  if (sub && forceNewSub) {
    await sub.unsubscribe().catch(() => {});
    sub = null;
  }
  if (!sub) {
    try {
      sub = await swReg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: base64UrlToUint8Array(VAPID_KEY),
      });
    } catch (e: any) {
      return {
        error: `Browser PushManager subscribe failed: ${e?.message || e}. If you use Brave, enable "Use Google services for push messaging" in settings.`,
      };
    }
  }

  const endpoint = sub.endpoint;
  const p256dh = arrayBufferToBase64Url(sub.getKey('p256dh'));
  const auth = arrayBufferToBase64Url(sub.getKey('auth'));
  if (!endpoint || !p256dh || !auth) {
    return { error: 'Browser returned an incomplete PushSubscription (missing endpoint/p256dh/auth).' };
  }

  // Step 1: Fresh Firebase Installation auth token (no stale IndexedDB cache)
  const fisRes = await fetch(
    `https://firebaseinstallations.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/installations`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'x-goog-api-key': firebaseConfig.apiKey,
      },
      body: JSON.stringify({
        appId: firebaseConfig.appId,
        authVersion: 'FIS_v2',
        sdkVersion: 'w:0.6.13',
      }),
    }
  );
  const fisJson = await fisRes.json().catch(() => ({}));
  const fisToken = fisJson?.authToken?.token as string | undefined;
  if (!fisRes.ok || !fisToken) {
    const fisMsg = fisJson?.error?.message || `HTTP ${fisRes.status}`;
    return {
      error: `Firebase Installations failed (${fisRes.status}): ${fisMsg} [project=${firebaseConfig.projectId}, key=${firebaseConfig.apiKey.slice(0, 10)}…, appId=${firebaseConfig.appId.slice(0, 16)}…]`,
    };
  }

  // Step 2: Register Web Push subscription with FCM Registrations API
  const fcmRes = await fetch(
    `https://fcmregistrations.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/registrations`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'x-goog-api-key': firebaseConfig.apiKey,
        'x-goog-firebase-installations-auth': `FIS ${fisToken}`,
      },
      body: JSON.stringify({
        web: {
          endpoint,
          auth,
          p256dh,
          applicationPubKey: VAPID_KEY,
        },
      }),
    }
  );
  const fcmJson = await fcmRes.json().catch(() => ({}));
  if (!fcmRes.ok || !fcmJson?.token) {
    const fcmMsg = fcmJson?.error?.message || `HTTP ${fcmRes.status}`;
    let epHost = 'unknown';
    try { epHost = new URL(endpoint).host; } catch {}
    return {
      error: `FCM Registration failed (${fcmRes.status}): ${fcmMsg} [project=${firebaseConfig.projectId}, key=${firebaseConfig.apiKey.slice(0, 10)}…, vapid=${VAPID_KEY.slice(0, 8)}…, pushHost=${epHost}]`,
    };
  }

  return { token: String(fcmJson.token) };
}

export interface PushRegisterResult {
  ok: boolean;
  reason?: string;
  token?: string;
  linkedUser?: boolean;
  savedToDb?: boolean;
}

let inflightRegister: Promise<PushRegisterResult> | null = null;

export async function registerDevicePush(
  authToken?: string,
  matchId?: string,
  options?: { forceRefresh?: boolean }
): Promise<PushRegisterResult> {
  if (!options?.forceRefresh && inflightRegister) {
    return inflightRegister;
  }
  const run = registerDevicePushInternal(authToken, matchId, options).finally(() => {
    if (inflightRegister === run) inflightRegister = null;
  });
  inflightRegister = run;
  return run;
}

async function registerDevicePushInternal(
  authToken?: string,
  matchId?: string,
  options?: { forceRefresh?: boolean }
): Promise<PushRegisterResult> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return {
      ok: false,
      reason: 'Notifications are not supported in this browser. On iPhone, install Gullycast to your Home Screen first.',
    };
  }

  if (!firebaseConfig.apiKey || !firebaseConfig.projectId || !firebaseConfig.appId || !firebaseConfig.messagingSenderId) {
    return {
      ok: false,
      reason: 'Firebase web environment variables (NEXT_PUBLIC_FIREBASE_*) are missing in this deployment.',
    };
  }

  if (!VAPID_KEY || VAPID_KEY.length < 65 || !VAPID_KEY.startsWith('B')) {
    return {
      ok: false,
      reason: `NEXT_PUBLIC_FIREBASE_VAPID_KEY is missing or malformed in this deployment (len=${VAPID_KEY.length}). Copy the Web Push certificate Key Pair from Firebase Console → Project Settings → Cloud Messaging into Vercel Environment Variables and redeploy.`,
    };
  }

  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }
  if (permission !== 'granted') {
    return {
      ok: false,
      reason: 'Notification permission was denied. Enable notifications in your browser or phone settings.',
    };
  }

  const { reg: swReg, migratedLegacy } = await getUnifiedPushServiceWorker();
  if (!swReg) {
    return { ok: false, reason: 'Could not register the PWA push service worker on this device.' };
  }

  try {
    let token: string | null = null;
    const msg = await getFirebaseMessaging();

    // Try standard Firebase SDK path first (unless forcing refresh after legacy migration)
    if (msg && !options?.forceRefresh && !migratedLegacy) {
      try {
        const existingSub = swReg.pushManager ? await swReg.pushManager.getSubscription().catch(() => null) : null;
        if (existingSub) {
          token = await getToken(msg, {
            vapidKey: VAPID_KEY,
            serviceWorkerRegistration: swReg,
          });
        }
      } catch (sdkErr: any) {
        console.warn('[FCM] SDK getToken failed, switching to direct FCM registration:', sdkErr?.code || sdkErr?.message);
        token = null;
      }
    }

    // Direct Web Push + Firebase Installations + FCM REST path:
    // immune to stale IndexedDB installations/messaging cache and guaranteed to bind to root /sw.js.
    if (!token) {
      if (msg && (options?.forceRefresh || migratedLegacy)) {
        await deleteToken(msg).catch(() => {});
      }
      const direct = await subscribeDirectlyViaFcmRest(swReg, Boolean(options?.forceRefresh || migratedLegacy));
      if (!direct.token) {
        return {
          ok: false,
          reason: direct.error || 'Could not obtain a push token on this device.',
        };
      }
      token = direct.token;
    }

    const activeSub = swReg.pushManager ? await swReg.pushManager.getSubscription().catch(() => null) : null;
    if (!activeSub) {
      return {
        ok: false,
        reason: 'Browser did not attach a Web Push subscription to /sw.js. Close and reopen the PWA, then tap Enable Push again.',
      };
    }

    const apiUrl = cleanEnv(process.env.NEXT_PUBLIC_API_URL);
    const res = await fetch(`${apiUrl}/api/notifications/subscribe`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: JSON.stringify({ token, matchId }),
    });
    if (!res.ok) {
      return { ok: false, reason: `Server rejected token registration (${res.status}).` };
    }
    const data = await res.json().catch(() => ({}));
    if (authToken && data?.dbError) {
      return {
        ok: false,
        reason: `Device subscribed, but saving to server database failed: ${data.dbError}`,
      };
    }
    return {
      ok: true,
      token,
      linkedUser: Boolean(data?.linkedUser),
      savedToDb: Boolean(data?.savedToDb),
    };
  } catch (e: any) {
    if (e?.code === 'messaging/invalid-vapid-key') {
      return { ok: false, reason: 'Invalid Firebase VAPID key configured on this site.' };
    }
    if (e?.code === 'messaging/permission-blocked') {
      return { ok: false, reason: 'Notification permission is blocked in browser settings.' };
    }
    return { ok: false, reason: e?.message || 'Failed to register device for push alerts.' };
  }
}

export async function showLocalTestBanner(): Promise<{ ok: boolean; reason?: string }> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { ok: false, reason: 'Notifications are not supported in this browser.' };
  }
  let perm = Notification.permission;
  if (perm === 'default') {
    perm = await Notification.requestPermission();
  }
  if (perm !== 'granted') {
    return { ok: false, reason: 'Notification permission is blocked in browser/phone settings.' };
  }
  const { reg } = await getUnifiedPushServiceWorker();
  if (!reg || !('showNotification' in reg)) {
    return { ok: false, reason: 'Service worker is not ready yet. Reload the PWA once and try again.' };
  }
  try {
    await reg.showNotification('Gullycast OS Banner Test', {
      body: 'Your phone & PWA service worker can display real notifications with the Gullycast icon!',
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: `gc-local-test-${Date.now()}`,
      data: { url: '/alerts' },
    });
    return { ok: true };
  } catch (e: any) {
    return { ok: false, reason: e?.message || 'OS blocked showNotification on this device.' };
  }
}

export async function requestNotificationPermission(matchId?: string, authToken?: string): Promise<string | null> {
  const result = await registerDevicePush(authToken, matchId);
  return result.ok ? (result.token ?? null) : null;
}

const seenForegroundEvents = new Map<string, number>();
const FG_DEDUPE_TTL_MS = 60_000;

function isDuplicateForegroundEvent(payload: any): boolean {
  const data = (payload?.data || {}) as Record<string, string>;
  const title = payload?.notification?.title || data.title || '';
  const body = payload?.notification?.body || data.body || '';
  const key = String(data.eventId || data.notificationId || data.tag || `${data.type || 'match_started'}:${title}:${body}`).slice(0, 160);
  if (!key) return false;
  const now = Date.now();
  const prev = seenForegroundEvents.get(key);
  if (prev && now - prev < FG_DEDUPE_TTL_MS) return true;
  seenForegroundEvents.set(key, now);
  if (seenForegroundEvents.size > 120) {
    const oldest = seenForegroundEvents.keys().next().value;
    if (oldest) seenForegroundEvents.delete(oldest);
  }
  return false;
}

export async function onForegroundMessage(callback: (payload: any) => void) {
  if (typeof window === 'undefined') return () => {};

  const unsubs: (() => void)[] = [];
  const dispatch = (payload: any) => {
    if (isDuplicateForegroundEvent(payload)) return;
    callback(payload);
  };

  // Primary path: receive pushes forwarded by unified root /sw.js.
  // Only fall back to Firebase SDK onMessage when /sw.js is not controlling this tab,
  // preventing the exact same event from triggering two foreground handlers.
  const hasSwController = 'serviceWorker' in navigator && Boolean(navigator.serviceWorker.controller);
  if ('serviceWorker' in navigator) {
    const onSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'GC_PUSH_MESSAGE' && event.data?.payload) {
        dispatch(event.data.payload);
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    unsubs.push(() => navigator.serviceWorker.removeEventListener('message', onSwMessage));
  }

  if (!hasSwController) {
    const msg = await getFirebaseMessaging();
    if (msg) {
      const unsubFcm = onMessage(msg, (payload) => {
        dispatch(payload);
      });
      unsubs.push(unsubFcm);
    }
  }

  return () => {
    unsubs.forEach((fn) => {
      try { fn(); } catch {}
    });
  };
}

export async function deleteNotificationToken(authToken: string): Promise<void> {
  try {
    const msg = await getFirebaseMessaging();
    const apiUrl = cleanEnv(process.env.NEXT_PUBLIC_API_URL);
    if (msg) {
      const { reg: swReg } = await getUnifiedPushServiceWorker();
      const token = await getToken(msg, {
        vapidKey: VAPID_KEY,
        serviceWorkerRegistration: swReg,
      }).catch(() => null);
      if (token) {
        await fetch(`${apiUrl}/api/notifications/unsubscribe`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
          body: JSON.stringify({ token }),
        });
        await deleteToken(msg).catch(() => {});
      }
    }
    await fetch(`${apiUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${authToken}` },
    });
  } catch (e: any) {
    console.warn('[FCM] deleteNotificationToken failed:', e.message);
  }
}
