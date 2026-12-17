importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging-compat.js');

const EVENT_TEMPLATES = {
  six:               { icon: '/favicon.svg', badge: '/favicon.svg', tag: 'six',      vibrate: [100, 50, 100, 50, 300] },
  four:              { icon: '/favicon.svg', badge: '/favicon.svg', tag: 'four',     vibrate: [100, 50, 200] },
  wicket:            { icon: '/favicon.svg', badge: '/favicon.svg', tag: 'wicket',   vibrate: [300, 100, 300, 100, 300] },
  match_started:     { icon: '/favicon.svg', badge: '/favicon.svg', tag: 'match',    vibrate: [200, 100, 200] },
  match_ended:       { icon: '/favicon.svg', badge: '/favicon.svg', tag: 'match',    vibrate: [200, 100, 200] },
  upcoming_reminder: { icon: '/favicon.svg', badge: '/favicon.svg', tag: 'reminder', vibrate: [100, 100, 100] },
};

// Read Firebase config from SW registration query params if provided
const swParams = new URL(self.location.href).searchParams;
const swConfig = {
  apiKey: swParams.get('apiKey') || '',
  authDomain: swParams.get('authDomain') || '',
  projectId: swParams.get('projectId') || '',
  storageBucket: swParams.get('storageBucket') || '',
  messagingSenderId: swParams.get('messagingSenderId') || '',
  appId: swParams.get('appId') || '',
};

if (swConfig.apiKey && swConfig.projectId) {
  firebase.initializeApp(swConfig);
  const messaging = firebase.messaging();

  messaging.onBackgroundMessage((payload) => {
    console.log('[FCM SW] Background message received:', payload.notification?.title);
    const { title, body } = payload.notification || {};
    const data = payload.data || {};
    const type = data.type || 'match_started';
    const tpl = EVENT_TEMPLATES[type] || EVENT_TEMPLATES.match_started;

    self.registration.showNotification(title || 'GullyCast', {
      body: body || '',
      icon: tpl.icon,
      badge: tpl.badge,
      tag: tpl.tag,
      vibrate: tpl.vibrate,
      data: { url: data.url || '/' },
      requireInteraction: type === 'match_started' || type === 'match_ended',
      actions: [
        { action: 'open', title: '\u25b6 Watch Live' },
        { action: 'dismiss', title: 'Dismiss' },
      ],
    });
  });
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action === 'dismiss') return;
  const url = event.notification.data?.url || '/';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          client.navigate(url);
          return client.focus();
        }
      }
      return clients.openWindow(url);
    })
  );
});

self.addEventListener('install', (e) => {
  console.log('[FCM SW] Installing');
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  console.log('[FCM SW] Activated');
  e.waitUntil(clients.claim());
});
