const CACHE_NAME = 'monicascook-standalone-v52';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/styles.css',
  '/styles.css?v=52',
  '/app.js',
  '/app.js?v=52',
  '/national-features.js',
  '/national-features.js?v=52',
  '/national-features.css',
  '/national-features.css?v=52',
  '/manifest.json',
  '/icon-192.svg',
  '/icons/icon-32.png',
  '/icons/icon-180.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/banners/banner-pizza.jpg',
  '/banners/banner-jollof.jpg',
  '/banners/banner-catering.jpg',
  '/banners/banner-toprated.jpg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => Promise.all(STATIC_ASSETS.map((asset) => cache.add(asset).catch(() => null))))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.postMessage({ type: 'MC_OPEN_VIEW', view: targetUrl });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow('/');
      }
    })
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.pathname.startsWith('/.netlify/')) return;
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request))
  );
});
