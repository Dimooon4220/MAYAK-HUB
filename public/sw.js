const CACHE = 'mayak-shell-brand-v3';
const SHELL = ["/club-media.js", '/', '/styles.css', '/court.svg', '/icon.svg', '/mayak-logo.webp', '/icon-192.png', '/icon-512.png', '/manifest.webmanifest', '/firebase-config.local.js', '/src/app.js', '/src/firebase.js', '/src/spark-store.js', '/src/validation.js', '/src/roles.js', '/src/groups.js', '/src/player.js', '/src/parent.js', '/src/coach.js'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)));
  self.skipWaiting();
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('mayak-shell-') && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || !SHELL.includes(url.pathname)) return;
  // Cache only public application files and the public Firebase web configuration.
  event.respondWith(fetch(event.request).then(async response => {
    if (response.ok) {
      const cache = await caches.open(CACHE);
      await cache.put(event.request, response.clone());
    }
    return response;
  }).catch(() => caches.match(event.request)));
});
