import { initializeApp, getApps } from 'firebase/app';
import { getMessaging, getToken, deleteToken, onMessage, isSupported, Messaging } from 'firebase/messaging';

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

function getFirebaseApp() {
  if (getApps().length > 0) return getApps()[0];
  return initializeApp(firebaseConfig);
}

let messaging: Messaging | null = null;
let supportedChecked = false;
let isBrowserSupported = false;

export async function getFirebaseMessaging(): Promise<Messaging | null> {
  if (typeof window === 'undefined') return null;
  if (!process.env.NEXT_PUBLIC_FIREBASE_API_KEY) return null;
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

  const msg = await getFirebaseMessaging();
  if (!msg) {
    return {
      ok: false,
      reason: 'Push notifications are not supported in this browser or Firebase web config is missing.',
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
    // CRITICAL: Firebase Web SDK caches the old FCM token in IndexedDB even if the
    // old Service Worker was unregistered or its PushSubscription was dropped!
    // Force a fresh token whenever we migrated SWs, when /sw.js has no active
    // pushManager subscription yet, or when the user explicitly taps Re-sync.
    const existingSub = swReg.pushManager ? await swReg.pushManager.getSubscription().catch(() => null) : null;
    const mustRefresh = Boolean(options?.forceRefresh || migratedLegacy || !existingSub);
    if (mustRefresh) {
      await deleteToken(msg).catch(() => {});
      if (existingSub && options?.forceRefresh) {
        await existingSub.unsubscribe().catch(() => {});
      }
    }

    const token = await getToken(msg, {
      vapidKey: process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY,
      serviceWorkerRegistration: swReg,
    });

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

    const apiUrl = process.env.NEXT_PUBLIC_API_URL || '';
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
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || '';
    if (msg) {
      const { reg: swReg } = await getUnifiedPushServiceWorker();
      const token = await getToken(msg, {
        vapidKey: process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY,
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
