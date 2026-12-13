/* AppMyLife Service Worker — cache offline */
const VERSION = 'v2.3.4'; // => cache 'appmylife-app-v2.3.4'
const APP_CACHE = 'appmylife-app-' + VERSION;
const CDN_CACHE = 'appmylife-cdn-' + VERSION;

const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './css/style.css',
  './js/lunar.js',
  './js/db.js',
  './js/app.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
];
const CDN_ASSETS = ['https://cdn.tailwindcss.com/3.4.16'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const app = await caches.open(APP_CACHE);
    await app.addAll(APP_SHELL.map((u) => new Request(u, { cache: 'reload' }))); // luôn lấy bản mới nhất, bỏ qua cache HTTP
    const cdn = await caches.open(CDN_CACHE);
    await Promise.all(CDN_ASSETS.map(async (url) => {
      try {
        const res = await fetch(new Request(url, { mode: 'no-cors' }));
        await cdn.put(url, res);
      } catch (e) { /* offline lúc cài: sẽ cache ở lần sau */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('appmylife-') && k !== APP_CACHE && k !== CDN_CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

// Stale-while-revalidate: trả ngay bản cache, đồng thời cập nhật nền
async function swr(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request, { ignoreSearch: true });
  const network = fetch(request).then((res) => {
    if (res && (res.ok || res.type === 'opaque')) cache.put(request, res.clone());
    return res;
  }).catch(() => null);
  return cached || (await network) || Response.error();
}

// Network-first cho file lõi (html/js/css/json): luôn đồng bộ phiên bản giữa index.html và JS; mất mạng mới dùng cache
async function networkFirst(request, cacheName, timeoutMs = 4000) {
  const cache = await caches.open(cacheName);
  try {
    const res = await Promise.race([
      fetch(request, { cache: 'no-cache' }),
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), timeoutMs)),
    ]);
    if (res && res.ok) cache.put(request, res.clone());
    return res;
  } catch (e) {
    return (await cache.match(request, { ignoreSearch: true })) || Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (req.mode === 'navigate') {
    // Trang chính: ưu tiên mạng, mất mạng thì dùng cache
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        const cache = await caches.open(APP_CACHE);
        cache.put('./index.html', res.clone());
        return res;
      } catch (e) {
        return (await caches.match('./index.html')) || Response.error();
      }
    })());
    return;
  }

  if (url.origin === self.location.origin) {
    event.respondWith(/\.(js|css|html|json|webmanifest)$/i.test(url.pathname) ? networkFirst(req, APP_CACHE) : swr(req, APP_CACHE));
  } else if (/cdn\.tailwindcss\.com|fonts\.(googleapis|gstatic)\.com/.test(url.hostname)) {
    event.respondWith(swr(req, CDN_CACHE));
  }
});

// Bấm vào thông báo -> mở app
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (all.length) return all[0].focus();
    return self.clients.openWindow('./index.html');
  })());
});
