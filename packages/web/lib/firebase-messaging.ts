import { initializeApp, getApps } from 'firebase/app';
import { getMessaging, getToken, onMessage, Messaging } from 'firebase/messaging';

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

export function getFirebaseMessaging(): Messaging | null {
  if (typeof window === 'undefined') return null;
  if (!process.env.NEXT_PUBLIC_FIREBASE_API_KEY) return null;
  if (!messaging) messaging = getMessaging(getFirebaseApp());
  return messaging;
}

// Wait for a SW to reach 'activated' state
function waitForActivation(sw: ServiceWorker): Promise<void> {
  return new Promise((resolve) => {
    if (sw.state === 'activated') return resolve();
    sw.addEventListener('statechange', function handler() {
      if (sw.state === 'activated') {
        sw.removeEventListener('statechange', handler);
        resolve();
      }
    });
  });
}

// Get or register the firebase-messaging-sw.js and wait until it's active
async function getFCMServiceWorker(): Promise<ServiceWorkerRegistration | undefined> {
  try {
    // Check if already registered
    const regs = await navigator.serviceWorker.getRegistrations();
    const existing = regs.find((r) =>
      (r.active || r.waiting || r.installing)?.scriptURL.includes('firebase-messaging-sw.js')
    );

    if (existing) {
      const sw = existing.active || existing.waiting || existing.installing;
      if (sw && sw.state !== 'activated') await waitForActivation(sw);
      console.log('[FCM] Using existing SW registration');
      return existing;
    }

    // Register fresh
    console.log('[FCM] Registering firebase-messaging-sw.js');
    const reg = await navigator.serviceWorker.register('/firebase-messaging-sw.js', { scope: '/' });
    const sw = reg.active || reg.waiting || reg.installing;
    if (sw && sw.state !== 'activated') await waitForActivation(sw);

    console.log('[FCM] SW registered and activated');
    return reg;
  } catch (e: any) {
    console.error('[FCM] SW registration failed:', e.message);
    return undefined;
  }
}

export async function requestNotificationPermission(matchId?: string, authToken?: string): Promise<string | null> {
  const msg = getFirebaseMessaging();
  if (!msg) {
    console.error('[FCM] Messaging not initialized — check NEXT_PUBLIC_FIREBASE_API_KEY');
    return null;
  }

  const permission = await Notification.requestPermission();
  console.log('[FCM] Notification permission:', permission);
  if (permission !== 'granted') return null;

  const swReg = await getFCMServiceWorker();

  try {
    const token = await getToken(msg, {
      vapidKey: process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY,
      serviceWorkerRegistration: swReg,
    });

    if (!token) {
      console.error('[FCM] getToken returned empty — check VAPID key and SW');
      return null;
    }

    console.log('[FCM] Got token:', token.slice(0, 20) + '...');

    const apiUrl = process.env.NEXT_PUBLIC_API_URL || '';
    const res = await fetch(`${apiUrl}/api/notifications/subscribe`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: JSON.stringify({ token, matchId }),
    });
    console.log('[FCM] Subscribe response:', res.status);

    return token;
  } catch (e: any) {
    console.error('[FCM] getToken failed:', e.message);
    return null;
  }
}

export function onForegroundMessage(callback: (payload: any) => void) {
  const msg = getFirebaseMessaging();
  if (!msg) return () => {};
  return onMessage(msg, (payload) => {
    console.log('[FCM] Foreground message received:', payload.notification?.title);
    callback(payload);
  });
}

export async function deleteNotificationToken(authToken: string): Promise<void> {
  try {
    const msg = getFirebaseMessaging();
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
