// Legacy FCM worker fallback — mirrors root /sw.js native push handling without external CDN imports.
// New registrations bind directly to /sw.js on root scope '/'.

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

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

function safeRelativeUrl(raw) {
  if (typeof raw !== 'string') return '/';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return '/';
  return trimmed;
}

self.addEventListener('push', (event) => {
  let payload = {};
  if (event.data) {
    try { payload = event.data.json(); } catch { payload = { notification: { title: 'Gullycast', body: event.data.text() } }; }
  }
  const data = payload.data || {};
  const notif = payload.notification || {};
  const type = data.type || 'match_started';
  const tpl = EVENT_TEMPLATES[type] || EVENT_TEMPLATES.match_started;
  const title = notif.title || data.title || 'Gullycast';
  const body = notif.body || data.body || 'Tap to open live cricket updates.';
  const url = safeRelativeUrl(data.url || '/');
  const tag = data.tag || tpl.tag;

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: tpl.icon,
      badge: tpl.badge,
      tag,
      renotify: true,
      vibrate: tpl.vibrate,
      data: { url, type },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = new URL(safeRelativeUrl(event.notification.data && event.notification.data.url), self.location.origin).href;
  event.waitUntil(self.clients.openWindow(targetUrl));
});
