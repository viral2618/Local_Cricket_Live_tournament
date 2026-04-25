self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(clients.claim()));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // Never intercept FCM service worker or Firebase scripts
  if (url.pathname.includes('firebase-messaging-sw')) return;
  if (url.hostname.includes('firebaseapp.com')) return;
  if (url.hostname.includes('googleapis.com')) return;
  // Never cache JS chunks — let browser handle them fresh
  if (url.pathname.startsWith('/_next/static/chunks/')) return;
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).catch(() => new Response('Offline', { status: 503 })));
});
