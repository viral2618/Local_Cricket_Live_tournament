import { initializeApp, getApps } from 'firebase/app';
import { getMessaging, getToken, onMessage, isSupported, Messaging } from 'firebase/messaging';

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
    } catch (e) {
      console.warn('[FCM] getMessaging not supported in this browser/environment');
      messaging = null;
    }
  }
  return messaging;
}

const FCM_SW_SCOPE = '/firebase-cloud-messaging-push-scope';

// Register firebase-messaging-sw.js on its own dedicated scope so it never
// collides with the root PWA service worker (/sw.js on scope '/').
async function getFCMServiceWorker(): Promise<ServiceWorkerRegistration | undefined> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return undefined;
  try {
    const reg = await navigator.serviceWorker.register('/firebase-messaging-sw.js', {
      scope: FCM_SW_SCOPE,
    });
    if (reg.active) return reg;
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
    return reg;
  } catch (e: any) {
    console.error('[FCM] SW registration failed:', e?.message || e);
    return undefined;
  }
}

export interface PushRegisterResult {
  ok: boolean;
  reason?: string;
  token?: string;
  linkedUser?: boolean;
}

export async function registerDevicePush(
  authToken?: string,
  matchId?: string
): Promise<PushRegisterResult> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { ok: false, reason: 'Notifications are not supported in this browser. On iPhone, install Gullycast to your Home Screen first.' };
  }

  const msg = await getFirebaseMessaging();
  if (!msg) {
    return { ok: false, reason: 'Firebase Cloud Messaging is not supported in this browser or Firebase web config is missing.' };
  }

  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }
  if (permission !== 'granted') {
    return { ok: false, reason: 'Notification permission was denied. Enable notifications in your browser or phone settings.' };
  }

  const swReg = await getFCMServiceWorker();
  if (!swReg) {
    return { ok: false, reason: 'Could not register the push service worker on this device.' };
  }

  try {
    const token = await getToken(msg, {
      vapidKey: process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY,
      serviceWorkerRegistration: swReg,
    });

    if (!token) {
      return { ok: false, reason: 'Could not obtain a push token. Verify NEXT_PUBLIC_FIREBASE_VAPID_KEY is configured.' };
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
    return { ok: true, token, linkedUser: Boolean(data?.linkedUser) };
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

export async function requestNotificationPermission(matchId?: string, authToken?: string): Promise<string | null> {
  const result = await registerDevicePush(authToken, matchId);
  return result.ok ? (result.token ?? null) : null;
}

export async function onForegroundMessage(callback: (payload: any) => void) {
  const msg = await getFirebaseMessaging();
  if (!msg) return () => {};
  return onMessage(msg, (payload) => {
    console.log('[FCM] Foreground message received:', payload.notification?.title);
    callback(payload);
  });
}

export async function deleteNotificationToken(authToken: string): Promise<void> {
  try {
    const msg = await getFirebaseMessaging();
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || '';
    // Get current token if available
    if (msg) {
      const { deleteToken } = await import('firebase/messaging');
      const swReg = await getFCMServiceWorker();
      const { getToken: gt } = await import('firebase/messaging');
      const token = await gt(msg, {
        vapidKey: process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY,
        serviceWorkerRegistration: swReg,
      }).catch(() => null);
      if (token) {
        // Unsubscribe from backend (deletes from DB)
        await fetch(`${apiUrl}/api/notifications/unsubscribe`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
          body: JSON.stringify({ token }),
        });
        // Delete token from FCM
        await deleteToken(msg).catch(() => {});
      }
    }
    // Also call logout endpoint to wipe all tokens for this user from DB
    await fetch(`${apiUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${authToken}` },
    });
  } catch (e: any) {
    console.warn('[FCM] deleteNotificationToken failed:', e.message);
  }
}
