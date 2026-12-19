// Unified Gullycast PWA + Web Push Service Worker (root scope '/')
// Handles navigation offline fallback, real background FCM Web Push banners,
// foreground Dynamic Island forwarding, and notification tap deep-linking.

const EVENT_TEMPLATES = {
  six:               { icon: '/icon-192.png', badge: '/icon-192.png', tag: 'gc-six',      vibrate: [100, 50, 100, 50, 300] },
  four:              { icon: '/icon-192.png', badge: '/icon-192.png', tag: 'gc-four',     vibrate: [100, 50, 200] },
  wicket:            { icon: '/icon-192.png', badge: '/icon-192.png', tag: 'gc-wicket',   vibrate: [300, 100, 300, 100, 300] },
  match_started:     { icon: '/icon-192.png', badge: '/icon-192.png', tag: 'gc-match',    vibrate: [200, 100, 200] },
  match_ended:       { icon: '/icon-192.png', badge: '/icon-192.png', tag: 'gc-result',   vibrate: [200, 100, 200] },
  upcoming_reminder: { icon: '/icon-192.png', badge: '/icon-192.png', tag: 'gc-reminder', vibrate: [100, 100, 100] },
  special_moment:    { icon: '/icon-192.png', badge: '/icon-192.png', tag: 'gc-moment',   vibrate: [150, 60, 150] },
  custom:            { icon: '/icon-192.png', badge: '/icon-192.png', tag: 'gc-custom',   vibrate: [120, 60, 120] },
};

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  // Let Next.js RSC navigations, chunks, APIs, sockets, and Firebase bypass SW
  // directly so mobile iOS/Android route transitions never wait on a SW proxy hop.
  if (event.request.mode !== 'navigate') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    fetch(event.request).catch(
      () =>
        new Response('Offline — check your connection.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        }),
    ),
  );
});

function parsePushPayload(event) {
  if (!event.data) return {};
  try {
    return event.data.json();
  } catch {
    try {
      return { notification: { title: 'Gullycast', body: event.data.text() } };
    } catch {
      return {};
    }
  }
}

function safeRelativeUrl(raw) {
  if (typeof raw !== 'string') return '/';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return '/';
  return trimmed;
}

self.addEventListener('push', (event) => {
  const payload = parsePushPayload(event);
  const data = payload.data || {};
  const notif = payload.notification || {};

  const type = data.type || 'match_started';
  const tpl = EVENT_TEMPLATES[type] || EVENT_TEMPLATES.match_started;
  const title = notif.title || data.title || 'Gullycast';
  const body = notif.body || data.body || 'Tap to open live cricket updates.';
  const url = safeRelativeUrl(data.url || (payload.fcmOptions && payload.fcmOptions.link) || '/');
  const tag = data.tag || tpl.tag;
  const forceSystemBanner = data.forceSystemBanner === '1';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      const focusedClients = clientList.filter(
        (c) => c.visibilityState === 'visible' && c.focused,
      );

      // Forward to any open PWA window so in-app Dynamic Island animates smoothly
      for (const client of clientList) {
        try {
          client.postMessage({
            type: 'GC_PUSH_MESSAGE',
            payload: {
              notification: { title, body },
              data: { ...data, type, title, body, url, tag },
            },
          });
        } catch {
          // ignore closed client
        }
      }

      // If app is in background, minimized, closed, or screen is locked (or forced),
      // ALWAYS show a real OS / PWA notification banner (required by iOS & Android Web Push).
      if (focusedClients.length === 0 || forceSystemBanner) {
        return self.registration.showNotification(title, {
          body,
          icon: tpl.icon,
          badge: tpl.badge,
          tag,
          renotify: true,
          vibrate: tpl.vibrate,
          data: { url, type },
          requireInteraction: type === 'match_started' || type === 'match_ended',
          actions: [
            { action: 'open', title: '\u25b6 Watch Live' },
            { action: 'dismiss', title: 'Dismiss' },
          ],
        });
      }
      return undefined;
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action === 'dismiss') return;
  const targetPath = safeRelativeUrl(event.notification.data && event.notification.data.url);
  const targetFullUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          if ('navigate' in client) {
            return client.navigate(targetFullUrl).then((navigated) => (navigated || client).focus()).catch(() => client.focus());
          }
          return client.focus();
        }
      }
      return self.clients.openWindow(targetFullUrl);
    }),
  );
});
