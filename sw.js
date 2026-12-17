const CACHE = 'lisan-v13';
const FILES = [
  './',
  'index.html',
  'assets/styles.css',
  'assets/data.js?v=13',
  'assets/engine.js?v=13',
  'assets/app.js?v=13',
  'assets/tts.js?v=13',
];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => Promise.allSettled(FILES.map((f) => c.add(f)))));
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const req = e.request,
    url = new URL(req.url);
  const own = url.origin === location.origin;
  const lib = /(^|\.)(jsdelivr\.net|googleapis\.com|gstatic\.com)$/.test(url.hostname);
  if (req.method !== 'GET' || (!own && !lib)) return;
  e.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const saved = await cache.match(req, { ignoreVary: true });
      if (lib && saved) return saved;
      try {
        const res = await fetch(req);
        const wrong =
          /\.(js|css)$/.test(url.pathname) && (res.headers.get('content-type') || '').includes('text/html');
        if (res.ok && !wrong) cache.put(req, res.clone());
        return res;
      } catch (err) {
        if (saved) return saved;
        throw err;
      }
    })(),
  );
});
