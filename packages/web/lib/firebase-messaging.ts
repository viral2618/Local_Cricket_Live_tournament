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

function hasFirebaseWebConfig(): boolean {
  return Boolean(
    firebaseConfig.apiKey &&
    firebaseConfig.projectId &&
    firebaseConfig.messagingSenderId &&
    firebaseConfig.appId
  );
}

export async function getFirebaseMessaging(): Promise<Messaging | null> {
  if (typeof window === 'undefined') return null;
  if (!hasFirebaseWebConfig()) return null;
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

// Register firebase-messaging-sw.js with config query params and wait until fully active
async function getFCMServiceWorker(): Promise<ServiceWorkerRegistration | undefined> {
  try {
    const params = new URLSearchParams();
    if (firebaseConfig.apiKey) params.set('apiKey', firebaseConfig.apiKey);
    if (firebaseConfig.authDomain) params.set('authDomain', firebaseConfig.authDomain);
    if (firebaseConfig.projectId) params.set('projectId', firebaseConfig.projectId);
    if (firebaseConfig.storageBucket) params.set('storageBucket', firebaseConfig.storageBucket);
    if (firebaseConfig.messagingSenderId) params.set('messagingSenderId', firebaseConfig.messagingSenderId);
    if (firebaseConfig.appId) params.set('appId', firebaseConfig.appId);
    const swUrl = params.toString() ? `/firebase-messaging-sw.js?${params.toString()}` : '/firebase-messaging-sw.js';
    await navigator.serviceWorker.register(swUrl, { scope: '/' });
    // navigator.serviceWorker.ready resolves only when a SW is fully activated — no race condition
    const reg = await navigator.serviceWorker.ready;
    console.log('[FCM] SW ready and active');
    return reg;
  } catch (e: any) {
    console.error('[FCM] SW registration failed:', e.message);
    return undefined;
  }
}

export async function requestNotificationPermission(matchId?: string, authToken?: string): Promise<string | null> {
  const msg = await getFirebaseMessaging();
  if (!msg) {
    console.log('[FCM] Messaging not supported or initialized in this environment');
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
    if (e?.code === 'messaging/invalid-vapid-key') {
      console.error('[FCM] Invalid VAPID key — regenerate it in Firebase Console > Project Settings > Cloud Messaging > Web Push certificates');
    } else if (e?.code === 'messaging/permission-blocked') {
      console.warn('[FCM] Notification permission blocked by user');
    } else {
      console.error('[FCM] getToken failed:', e.message);
    }
    return null;
  }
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
