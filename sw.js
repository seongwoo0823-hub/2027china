/* 파일을 고쳐 다시 올릴 때 VERSION 숫자를 올리면 모든 기기가 새 버전을 받습니다. */
const VERSION = 'sh-v7';
const CORE = ['./', 'index.html', 'style.css', 'data.js', 'photos.js', 'app.js', 'manifest.webmanifest', 'vendor/leaflet.js', 'vendor/leaflet.css', 'vendor/mqtt.min.js', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(CORE.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('sh-') && k !== VERSION && k !== 'sh-ocr' && k !== 'sh-food').map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.searchParams.has('fresh')) return; /* 강력 새로 고침은 저장본을 거치지 않습니다. */
  const big = url.pathname.includes('/ocr/') ? 'sh-ocr' : url.pathname.includes('/food/') ? 'sh-food' : '';
  e.respondWith((async () => {
    const cache = await caches.open(big || VERSION);
    const hit = await cache.match(e.request, { ignoreSearch: true });
    if (hit) return hit;
    try {
      const res = await fetch(e.request);
      if (res.ok && res.status === 200) cache.put(e.request, res.clone()).catch(() => {});
      return res;
    } catch (err) {
      if (e.request.mode === 'navigate') { const page = await cache.match('index.html'); if (page) return page; }
      throw err;
    }
  })());
});
