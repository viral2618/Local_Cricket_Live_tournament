import { initializeApp, getApps } from 'firebase/app';
import { getInstallations, deleteInstallations } from 'firebase/installations';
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

// Use the ONE unified root PWA Service Worker (/sw.js on scope '/') for Web Push.
// Also clean up any legacy /firebase-cloud-messaging-push-scope registration and report
// whether we migrated so callers know to refresh the cached IndexedDB FCM token.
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

async function resetPushAndInstallations(msg: Messaging, swReg: ServiceWorkerRegistration) {
  await deleteToken(msg).catch(() => {});
  try {
    const inst = getInstallations(getFirebaseApp());
    await deleteInstallations(inst).catch(() => {});
  } catch {
    // ignore if installations cannot be deleted
  }
  if (swReg.pushManager) {
    const sub = await swReg.pushManager.getSubscription().catch(() => null);
    if (sub) {
      await sub.unsubscribe().catch(() => {});
    }
  }
}

export interface PushRegisterResult {
  ok: boolean;
  reason?: string;
  token?: string;
  linkedUser?: boolean;
  savedToDb?: boolean;
}

export async function registerDevicePush(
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

  const msg = await getFirebaseMessaging();
  if (!msg) {
    return {
      ok: false,
      reason: 'Push notifications are not supported in this browser.',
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
    // Clear stale IndexedDB token / mismatched PushSubscription when migrating SWs or forcing re-sync
    const existingSub = swReg.pushManager ? await swReg.pushManager.getSubscription().catch(() => null) : null;
    if (options?.forceRefresh || migratedLegacy || !existingSub) {
      await resetPushAndInstallations(msg, swReg);
    }

    let token: string | null = null;
    try {
      token = await getToken(msg, {
        vapidKey: VAPID_KEY,
        serviceWorkerRegistration: swReg,
      });
    } catch (firstErr: any) {
      // Self-heal ONCE on `messaging/token-subscribe-failed` (401 auth credential error
      // caused by stale/corrupted Firebase Installations auth token or old VAPID PushSubscription)
      const code = firstErr?.code || '';
      const message = String(firstErr?.message || '');
      if (
        code === 'messaging/token-subscribe-failed' ||
        /missing required authentication credential|token-subscribe-failed/i.test(message)
      ) {
        await resetPushAndInstallations(msg, swReg);
        token = await getToken(msg, {
          vapidKey: VAPID_KEY,
          serviceWorkerRegistration: swReg,
        });
      } else {
        throw firstErr;
      }
    }

    if (!token) {
      return { ok: false, reason: 'Could not obtain a push token. Verify NEXT_PUBLIC_FIREBASE_VAPID_KEY is configured.' };
    }

    // Confirm root /sw.js actually owns an active Web Push subscription now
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
    if (e?.code === 'messaging/token-subscribe-failed') {
      return {
        ok: false,
        reason: `FCM rejected subscription for project "${firebaseConfig.projectId}" (VAPID ${VAPID_KEY.slice(0, 8)}… len ${VAPID_KEY.length}). Check that NEXT_PUBLIC_FIREBASE_VAPID_KEY in Vercel matches Firebase Console → Cloud Messaging → Web Push certificates for "${firebaseConfig.projectId}" (and redeploy), or clear site data for this PWA.`,
      };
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

export async function onForegroundMessage(callback: (payload: any) => void) {
  if (typeof window === 'undefined') return () => {};

  const unsubs: (() => void)[] = [];

  // 1. Primary path: receive real pushes forwarded by unified root /sw.js
  if ('serviceWorker' in navigator) {
    const onSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'GC_PUSH_MESSAGE' && event.data?.payload) {
        callback(event.data.payload);
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    unsubs.push(() => navigator.serviceWorker.removeEventListener('message', onSwMessage));
  }

  // 2. Secondary fallback: Firebase SDK foreground hook (deduped by tag in consumer)
  const msg = await getFirebaseMessaging();
  if (msg) {
    const unsubFcm = onMessage(msg, (payload) => {
      callback(payload);
    });
    unsubs.push(unsubFcm);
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
