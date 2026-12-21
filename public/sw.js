const CACHE = 'pff-shell-v10';
const PRECACHE = [
  '/', '/index.html', '/manifest.json',
  '/assets/founder-portrait.jpg', '/assets/look-wardrobe-styling.jpg',
  '/assets/look-soft-tailoring.jpg', '/assets/look-occasion-saree.jpg',
  '/assets/look-seasonal-knit.jpg', '/assets/look-casual-day.jpg',
  '/assets/look-festive-saree.jpg'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  const url = e.request.url;
  if (e.request.method !== 'GET' || url.includes('/api/') || url.includes('/uploads/')) return;
  // Network-first for HTML/JS/CSS so updates always appear immediately; cache-first for images
  if (url.includes('/assets/')) {
    e.respondWith(
      caches.match(e.request).then((cached) => cached || fetch(e.request).then((res) => {
        if (res && res.status === 200) {
          const clone = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, clone));
        }
        return res;
      }))
    );
    return;
  }
  e.respondWith(
    fetch(e.request).then((res) => {
      if (res && res.status === 200) {
        const clone = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, clone));
      }
      return res;
    }).catch(() => caches.match(e.request))
  );
});
