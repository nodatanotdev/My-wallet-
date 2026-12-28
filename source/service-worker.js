/* MyWallet Service Worker — offline-first app shell */
// Internal shell revision; the user-facing MyWallet version remains 1.0.0.
// Bump this revision when cached shell assets change so installed PWAs receive them.
const CACHE_VERSION = 'mywallet-v1.0.0-select-smart-swipe-20261227-31';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './starfield.js',
  './viewport.js?v=20261227-31',
  './motion.js?v=20261227-27',
  './design.css?v=20261227-31',
  './selects.js?v=20261227-27',
  './local-parser.js?v=20261227-28',
  './ai-assistant.js?v=20261227-31',
  './xlsx-import.js?v=20261227-29',
  './vendor/xlsx.full.min.js?v=20261227-28',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
  './icons/mywallet-logo.png',
  './icons/mywallet-logo-transparent.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    // Bypass stale HTTP-cache entries on every SW install. The public version
    // and internal cache key stay 1.0.0; a failed offline install leaves the
    // previous complete cache untouched because addAll is atomic.
    caches.open(CACHE_VERSION)
      .then((cache) => cache.addAll(APP_SHELL.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_VERSION).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // AI API & external requests go straight to network

  // Navigations: network-first so updates arrive, cache fallback when offline.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request, { cache: 'reload' })
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put('./index.html', copy));
          }
          return response;
        })
        .catch(() => caches.match('./index.html').then((cached) => cached || caches.match('./')))
    );
    return;
  }

  // Static same-origin assets: cache-first, then network + cache.
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response && response.ok && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    })
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});
