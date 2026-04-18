self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(clients.claim()));
self.addEventListener('fetch', (e) => {
  // Never cache JS chunks — let browser handle them fresh
  const url = new URL(e.request.url);
  if (url.pathname.startsWith('/_next/static/chunks/')) return;
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).catch(() => new Response('Offline', { status: 503 })));
});
