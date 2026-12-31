// Unified Gullycast PWA + Web Push Service Worker (root scope '/')
// Handles offline navigation fallback, idempotent deduplication, rich per-event
// native OS notifications (background/closed), single lightweight foreground forwarding,
// and safe notification tap deep-linking.

const EVENT_TEMPLATES = {
  six: {
    icon: '/notifications/six-icon.png',
    image: '/notifications/six-banner.png',
    badge: '/icon-192.png',
    tag: 'gc-six',
    vibrate: [120, 60, 120, 60, 240],
    cta: 'Watch Six Live',
    requireInteraction: false,
  },
  four: {
    icon: '/notifications/four-icon.png',
    image: '/notifications/four-banner.png',
    badge: '/icon-192.png',
    tag: 'gc-four',
    vibrate: [120, 60, 180],
    cta: 'Follow Over',
    requireInteraction: false,
  },
  wicket: {
    icon: '/notifications/wicket-icon.png',
    image: '/notifications/wicket-banner.png',
    badge: '/icon-192.png',
    tag: 'gc-wicket',
    vibrate: [260, 90, 260, 90, 260],
    cta: 'Watch Replay',
    requireInteraction: false,
  },
  match_started: {
    icon: '/notifications/match_started-icon.png',
    image: '/notifications/match_started-banner.png',
    badge: '/icon-192.png',
    tag: 'gc-match',
    vibrate: [180, 90, 180],
    cta: 'Watch Live',
    requireInteraction: true,
  },
  match_ended: {
    icon: '/notifications/match_ended-icon.png',
    image: '/notifications/match_ended-banner.png',
    badge: '/icon-192.png',
    tag: 'gc-result',
    vibrate: [180, 90, 180],
    cta: 'View Scorecard',
    requireInteraction: false,
  },
  upcoming_reminder: {
    icon: '/notifications/upcoming_reminder-icon.png',
    image: '/notifications/upcoming_reminder-banner.png',
    badge: '/icon-192.png',
    tag: 'gc-reminder',
    vibrate: [100, 80, 100],
    cta: 'Open Match',
    requireInteraction: false,
  },
  special_moment: {
    icon: '/notifications/special_moment-icon.png',
    image: '/notifications/special_moment-banner.png',
    badge: '/icon-192.png',
    tag: 'gc-moment',
    vibrate: [160, 70, 160],
    cta: 'See Moment',
    requireInteraction: false,
  },
  custom: {
    icon: '/notifications/custom-icon.png',
    image: '/notifications/custom-banner.png',
    badge: '/icon-192.png',
    tag: 'gc-custom',
    vibrate: [120, 60, 120],
    cta: 'Open Arena',
    requireInteraction: false,
  },
};

// Bounded in-SW idempotency cache prevents retries or duplicate pushes from showing twice
const DEDUPE_TTL_MS = 60_000;
const DEDUPE_MAX = 120;
const recentEventIds = new Map();

function markAndCheckDuplicate(eventId) {
  if (!eventId) return false;
  const now = Date.now();
  const prev = recentEventIds.get(eventId);
  if (prev && now - prev < DEDUPE_TTL_MS) {
    return true;
  }
  recentEventIds.set(eventId, now);
  if (recentEventIds.size > DEDUPE_MAX) {
    for (const [k, ts] of recentEventIds) {
      if (now - ts >= DEDUPE_TTL_MS || recentEventIds.size > DEDUPE_MAX) {
        recentEventIds.delete(k);
      }
      if (recentEventIds.size <= DEDUPE_MAX - 20) break;
    }
  }
  return false;
}

const STATIC_CACHE = 'gc-static-assets-v2';
const STATIC_CACHE_MAX = 140;
const STATIC_PREFIXES = [
  '/assets/',
  '/posters/',
  '/notifications/',
  '/logos/',
  '/splash/',
  '/_next/static/media/',
  '/_next/static/css/',
  '/_next/static/chunks/',
];
const STATIC_EXACT = new Set([
  '/icon-192.png',
  '/icon-512.png',
  '/icon-192-maskable.png',
  '/icon-512-maskable.png',
  '/apple-touch-icon.png',
  '/favicon.svg',
  '/favicon.ico',
  '/gullycast-logo.svg',
  '/gullycast-logo-admin.svg',
  '/gullycast-icon.png',
  '/gullycast-icon.webp',
  '/cricket-logo.svg',
]);

function isCacheableStaticAsset(pathname) {
  if (STATIC_EXACT.has(pathname)) return true;
  return STATIC_PREFIXES.some((p) => pathname.startsWith(p));
}

async function trimStaticCache(cache) {
  const keys = await cache.keys();
  const excess = keys.length - STATIC_CACHE_MAX;
  for (let i = 0; i < excess; i++) {
    await cache.delete(keys[i]);
  }
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((name) => name.startsWith('gc-static-assets-') && name !== STATIC_CACHE)
            .map((name) => caches.delete(name)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request).catch(
        () =>
          new Response('Offline — check your connection.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          }),
      ),
    );
    return;
  }

  if (url.pathname.startsWith('/api/')) return;
  if (!isCacheableStaticAsset(url.pathname)) return;

  event.respondWith(
    caches.open(STATIC_CACHE).then(async (cache) => {
      const cached = await cache.match(event.request);
      if (cached) return cached;
      const response = await fetch(event.request);
      if (response && response.ok && response.type === 'basic') {
        cache
          .put(event.request, response.clone())
          .then(() => trimStaticCache(cache))
          .catch(() => {});
      }
      return response;
    }),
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

  const type = EVENT_TEMPLATES[data.type] ? data.type : 'match_started';
  const tpl = EVENT_TEMPLATES[type];
  const title = notif.title || data.title || 'Gullycast';
  const body = notif.body || data.body || 'Tap to open live cricket updates.';
  const url = safeRelativeUrl(data.url || (payload.fcmOptions && payload.fcmOptions.link) || '/');
  const eventId = String(
    data.eventId || data.notificationId || data.tag || `${tpl.tag}:${title}:${body}`
  ).slice(0, 140);
  const forceSystemBanner = data.forceSystemBanner === '1';

  // Drop duplicate/retried delivery before touching OS tray or clients
  if (markAndCheckDuplicate(eventId)) {
    return;
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      const focusedClients = clientList.filter(
        (c) => c.visibilityState === 'visible' && c.focused,
      );

      const showNative = focusedClients.length === 0 || forceSystemBanner;

      if (showNative) {
        // Background, closed, or explicitly forced system banner ->
        // show ONE native OS notification with per-event icon, artwork & action buttons.
        // Do NOT also emit GC_PUSH_MESSAGE so foreground & system never double-alert.
        return self.registration.showNotification(title, {
          body,
          icon: tpl.icon,
          image: tpl.image,
          badge: tpl.badge,
          tag: eventId,
          renotify: false,
          timestamp: Date.now(),
          vibrate: tpl.vibrate,
          data: { url, type, eventId },
          requireInteraction: tpl.requireInteraction,
          actions: [
            { action: 'open', title: data.cta || tpl.cta },
            { action: 'dismiss', title: 'Dismiss' },
          ],
        });
      }

      // App is open & focused -> deliver to ONE active focused tab for a lightweight native-style alert
      const targetClient = focusedClients[0];
      if (targetClient) {
        try {
          targetClient.postMessage({
            type: 'GC_PUSH_MESSAGE',
            payload: {
              notification: { title, body },
              data: { ...data, type, title, body, url, eventId, notificationId: eventId, tag: eventId },
            },
          });
        } catch {
          // ignore closed client
        }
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
            return client
              .navigate(targetFullUrl)
              .then((navigated) => (navigated || client).focus())
              .catch(() => client.focus());
          }
          return client.focus();
        }
      }
      return self.clients.openWindow(targetFullUrl);
    }),
  );
});
