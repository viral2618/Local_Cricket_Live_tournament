// Legacy FCM worker fallback — mirrors root /sw.js idempotency and event-specific templates.
// New registrations bind directly to /sw.js on root scope '/'.

const EVENT_TEMPLATES = {
  six:               { icon: '/notifications/six-icon.png',               image: '/notifications/six-banner.png',               badge: '/icon-192.png', tag: 'gc-six',      vibrate: [120, 60, 120, 60, 240], cta: 'Watch Six Live' },
  four:              { icon: '/notifications/four-icon.png',              image: '/notifications/four-banner.png',              badge: '/icon-192.png', tag: 'gc-four',     vibrate: [120, 60, 180],          cta: 'Follow Over' },
  wicket:            { icon: '/notifications/wicket-icon.png',            image: '/notifications/wicket-banner.png',            badge: '/icon-192.png', tag: 'gc-wicket',   vibrate: [260, 90, 260, 90, 260], cta: 'Watch Replay' },
  match_started:     { icon: '/notifications/match_started-icon.png',     image: '/notifications/match_started-banner.png',     badge: '/icon-192.png', tag: 'gc-match',    vibrate: [180, 90, 180],          cta: 'Watch Live' },
  match_ended:       { icon: '/notifications/match_ended-icon.png',       image: '/notifications/match_ended-banner.png',       badge: '/icon-192.png', tag: 'gc-result',   vibrate: [180, 90, 180],          cta: 'View Scorecard' },
  upcoming_reminder: { icon: '/notifications/upcoming_reminder-icon.png', image: '/notifications/upcoming_reminder-banner.png', badge: '/icon-192.png', tag: 'gc-reminder', vibrate: [100, 80, 100],          cta: 'Open Match' },
  special_moment:    { icon: '/notifications/special_moment-icon.png',    image: '/notifications/special_moment-banner.png',    badge: '/icon-192.png', tag: 'gc-moment',   vibrate: [160, 70, 160],          cta: 'See Moment' },
  custom:            { icon: '/notifications/custom-icon.png',            image: '/notifications/custom-banner.png',            badge: '/icon-192.png', tag: 'gc-custom',   vibrate: [120, 60, 120],          cta: 'Open Arena' },
};

const recentEventIds = new Map();
const DEDUPE_TTL_MS = 60_000;

function isDuplicate(eventId) {
  if (!eventId) return false;
  const now = Date.now();
  const prev = recentEventIds.get(eventId);
  if (prev && now - prev < DEDUPE_TTL_MS) return true;
  recentEventIds.set(eventId, now);
  if (recentEventIds.size > 100) {
    const oldest = recentEventIds.keys().next().value;
    if (oldest) recentEventIds.delete(oldest);
  }
  return false;
}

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
  const eventId = String(data.eventId || data.notificationId || data.tag || `${tpl.tag}:${title}:${body}`).slice(0, 140);

  if (isDuplicate(eventId)) return;

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: tpl.icon,
      image: tpl.image,
      badge: tpl.badge,
      tag: eventId,
      renotify: false,
      timestamp: Date.now(),
      vibrate: tpl.vibrate,
      data: { url, type, eventId },
      actions: [
        { action: 'open', title: data.cta || tpl.cta },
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
