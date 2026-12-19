importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging-compat.js');

const EVENT_TEMPLATES = {
  six:               { icon: '/icon-192.png', badge: '/icon-192.png', tag: 'six',      vibrate: [100, 50, 100, 50, 300] },
  four:              { icon: '/icon-192.png', badge: '/icon-192.png', tag: 'four',     vibrate: [100, 50, 200] },
  wicket:            { icon: '/icon-192.png', badge: '/icon-192.png', tag: 'wicket',   vibrate: [300, 100, 300, 100, 300] },
  match_started:     { icon: '/icon-192.png', badge: '/icon-192.png', tag: 'match',    vibrate: [200, 100, 200] },
  match_ended:       { icon: '/icon-192.png', badge: '/icon-192.png', tag: 'match',    vibrate: [200, 100, 200] },
  upcoming_reminder: { icon: '/icon-192.png', badge: '/icon-192.png', tag: 'reminder', vibrate: [100, 100, 100] },
  special_moment:    { icon: '/icon-192.png', badge: '/icon-192.png', tag: 'moment',   vibrate: [150, 60, 150] },
  custom:            { icon: '/icon-192.png', badge: '/icon-192.png', tag: 'custom',   vibrate: [120, 60, 120] },
};

// Config hardcode karo — SW background mein chalta hai, page se postMessage nahi milta
firebase.initializeApp({
  apiKey: 'AIzaSyAVDHmhTCUIwAzqYQ9wtoNyBXDzDHNibRw',
  authDomain: 'gullycast-97bde.firebaseapp.com',
  projectId: 'gullycast-97bde',
  storageBucket: 'gullycast-97bde.firebasestorage.app',
  messagingSenderId: '645359627586',
  appId: '1:645359627586:web:42278f4df5bfbe5a46ecdb',
});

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
    tag: data.tag || tpl.tag,
    vibrate: tpl.vibrate,
    data: { url: data.url || '/' },
    requireInteraction: type === 'match_started' || type === 'match_ended',
    actions: [
      { action: 'open', title: '\u25b6 Watch Live' },
      { action: 'dismiss', title: 'Dismiss' },
    ],
  });
});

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
