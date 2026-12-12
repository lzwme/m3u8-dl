const CACHE_NAME = 'm3u8dl-shell-v1';
const APP_SHELL = ['/', '/manifest.webmanifest', '/icon-192.png', '/logo.png'];
const DYNAMIC_PREFIXES = ['/api/', '/ws', '/localplay', '/local/', '/ariang', '/m3u8-capture.user.js'];

async function precacheAppShell() {
  const cache = await caches.open(CACHE_NAME);
  const response = await fetch('/');
  if (!response.ok) throw new Error(`App shell request failed: ${response.status}`);

  const html = await response.clone().text();
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(match => match[1]);
  await cache.put('/', response);
  await cache.addAll([...APP_SHELL.filter(path => path !== '/'), ...new Set(assets)]);
}

self.addEventListener('install', event => {
  event.waitUntil(precacheAppShell());
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches
      .keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith('m3u8dl-shell-') && key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || DYNAMIC_PREFIXES.some(prefix => url.pathname.startsWith(prefix))) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(async response => {
          if (response.ok) {
            const copy = response.clone();
            await caches
              .open(CACHE_NAME)
              .then(cache => cache.put('/', copy))
              .catch(error => console.warn('[PWA] Failed to update app shell cache:', error));
          }
          return response;
        })
        .catch(async () => (await caches.match('/')) || new Response('Offline', { status: 503, statusText: 'Offline' })),
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(
      cached =>
        cached ||
        fetch(request).then(async response => {
          if (response.ok && response.type === 'basic') {
            const copy = response.clone();
            await caches
              .open(CACHE_NAME)
              .then(cache => cache.put(request, copy))
              .catch(error => console.warn('[PWA] Failed to cache static response:', error));
          }
          return response;
        }),
    ),
  );
});
