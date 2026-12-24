// Pages come from the network when possible; hashed assets are kept so the app opens offline.
const CACHE = 'midmak-1';
self.addEventListener('install', e => { e.waitUntil((async () => {
  const c = await caches.open(CACHE), res = await fetch('./', { cache: 'no-cache' }), html = await res.clone().text();
  await c.put('./', res);
  const js = [...html.matchAll(/(?:src|href)="(\.?\/[^"]+)"/g)].map(m => m[1]);
  await Promise.all(js.map(u => c.add(u)));
  self.skipWaiting();
})()); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); caches.open(CACHE).then(c => c.put('./', k)); } return r; }).catch(() => caches.match('./')));
    return;
  }
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => {
    if (r.ok) { const k = r.clone(); caches.open(CACHE).then(c => c.put(e.request, k)); }
    return r;
  })));
});
