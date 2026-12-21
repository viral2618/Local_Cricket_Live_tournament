// Legacy FCM worker fallback — mirrors root /sw.js native push handling without external CDN imports.
// New registrations bind directly to /sw.js on root scope '/'.

const EVENT_TEMPLATES = {
  six:               { icon: '/notifications/six-icon.png',               image: '/notifications/six-banner.png',               badge: '/icon-192.png', tag: 'gc-six',      vibrate: [100, 50, 100, 50, 300], cta: 'Watch Six Live' },
  four:              { icon: '/notifications/four-icon.png',              image: '/notifications/four-banner.png',              badge: '/icon-192.png', tag: 'gc-four',     vibrate: [100, 50, 200],          cta: 'Follow Over' },
  wicket:            { icon: '/notifications/wicket-icon.png',            image: '/notifications/wicket-banner.png',            badge: '/icon-192.png', tag: 'gc-wicket',   vibrate: [300, 100, 300, 100, 300], cta: 'Watch Replay' },
  match_started:     { icon: '/notifications/match_started-icon.png',     image: '/notifications/match_started-banner.png',     badge: '/icon-192.png', tag: 'gc-match',    vibrate: [200, 100, 200],         cta: '\u25b6 Watch Live' },
  match_ended:       { icon: '/notifications/match_ended-icon.png',       image: '/notifications/match_ended-banner.png',       badge: '/icon-192.png', tag: 'gc-result',   vibrate: [200, 100, 200],         cta: 'View Scorecard' },
  upcoming_reminder: { icon: '/notifications/upcoming_reminder-icon.png', image: '/notifications/upcoming_reminder-banner.png', badge: '/icon-192.png', tag: 'gc-reminder', vibrate: [100, 100, 100],         cta: 'Open Match' },
  special_moment:    { icon: '/notifications/special_moment-icon.png',    image: '/notifications/special_moment-banner.png',    badge: '/icon-192.png', tag: 'gc-moment',   vibrate: [150, 60, 150],          cta: 'See Moment' },
  custom:            { icon: '/notifications/custom-icon.png',            image: '/notifications/custom-banner.png',            badge: '/icon-192.png', tag: 'gc-custom',   vibrate: [120, 60, 120],          cta: 'Open Arena' },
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
  const type = EVENT_TEMPLATES[data.type] ? data.type : 'match_started';
  const tpl = EVENT_TEMPLATES[type];
  const title = notif.title || data.title || 'Gullycast';
  const body = notif.body || data.body || 'Tap to open live cricket updates.';
  const url = safeRelativeUrl(data.url || '/');
  const tag = data.tag || `${tpl.tag}-${Date.now()}`;

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: tpl.icon,
      image: tpl.image,
      badge: tpl.badge,
      tag,
      renotify: true,
      vibrate: tpl.vibrate,
      data: { url, type },
      actions: [
        { action: 'open', title: tpl.cta },
        { action: 'dismiss', title: 'Dismiss' },
      ],
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action === 'dismiss') return;
  const targetUrl = new URL(safeRelativeUrl(event.notification.data && event.notification.data.url), self.location.origin).href;
  event.waitUntil(self.clients.openWindow(targetUrl));
});
