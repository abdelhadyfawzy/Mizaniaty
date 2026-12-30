/* ==========================================================================
   أول الشهر — sw.js — الكاش والتحديثات

   الفكرة: كل بناء بياخد اسم كاش جديد (BUILD). لما تنزّل نسخة جديدة على Netlify:
     1) المتصفح بيلاقي إن sw.js اتغيّر، وينزّل النسخة الجديدة في الخلفية.
     2) النسخة الجديدة بتحمّل كل ملفات البناء الجديد في كاش جديد لوحده.
     3) بتشيل الكاش القديم، بتاخد الصفحة، وبتبعتلها رسالة بالبناء الجديد.
     4) الصفحة بتعمل تحديث واحد (reload) — إلا لو المستخدم بيكتب في خانة،
        فبتستنى لحد ما يسيب الخانة. بعد كده كل حاجة من البناء الجديد.
   يعني الصفحة والستايل والسكريبتات دايمًا من نفس البناء، ومفيش نص-تحديث.

   عايز تجبر التحديث؟ غيّر BUILD (أي نص جديد) — ده اللي بيخلي المتصفح
   يعرف إن فيه نسخة جديدة.
   ========================================================================== */

const BUILD = 'v17-gh-2026-12-30';
const CACHE = 'mizaniyati-' + BUILD;

const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './base.css',
  './fonts.css',
  './theme.css',
  './spheres.css',
  './merge.css',
  './extra.css',
  './lock.css',
  './dark.css',
  './app.js',
  './share.js',
  './share.css',
  './layer.js',
  './goals.js',
  './lock.js',
  './backup.js',
  './sync.js',
  './hide.js',
  './extra.js',
  './vis.js',
  './auto.js',
  './remind.js',
  './report.js',
  './noble.js',
  './react.js',
  './react-dom.js',
  './Cairo-800.woff2',
  './Tajawal-400.woff2',
  './Tajawal-700.woff2',
  './icon-32.png',
  './icon-180.png',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-192.png',
  './icon-maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(ASSETS.map((url) =>
      cache.add(new Request(url, { cache: 'reload' })).catch(() => null)));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
    const clients = await self.clients.matchAll({ type: 'window' });
    clients.forEach((client) => client.postMessage({ type: 'mz-build', build: BUILD }));
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'mz-skip-waiting') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  let url;
  try { url = new URL(request.url); } catch (e) { return; }
  // طلبات خارج الموقع (Netlify وغيره) بتسيب للشبكة زي ما هي
  if (url.origin !== self.location.origin) return;

  // فتح الصفحة: من نفس البناء المحفوظ، عشان ما يختلطش ستايل قديم بصفحة جديدة
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match('./index.html', { ignoreSearch: true });
      if (hit) return hit;
      try { return await fetch(request); }
      catch (e) { return (await cache.match('./')) || Response.error(); }
    })());
    return;
  }

  // باقي الملفات: من الكاش، ولو مش موجودة من الشبكة
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(request, { ignoreSearch: true });
    if (hit) return hit;
    try {
      const response = await fetch(request);
      if (response && response.ok && response.type === 'basic') {
        cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    } catch (e) {
      return Response.error();
    }
  })());
});
