// เก็บหน้าเว็บไว้ใช้ตอนออฟไลน์ (ไม่เก็บ /api)
const CACHE = 'at26-shell-v0.6.6';
const SHELL = ['/', '/index.html', '/app.js?v=0.6.6', '/school.js?v=0.6.6', '/check.js?v=0.6.6', '/export.js?v=0.6.6', '/good.js?v=0.6.6', '/gate.js?v=0.6.6', '/stats.js?v=0.6.6', '/myclass.js?v=0.6.6', '/office.js?v=0.6.6', '/grades.js?v=0.6.6', '/ttedit.js?v=0.6.6', '/chat.js?v=0.6.6', '/backup.js?v=0.6.6', '/heart.js?v=0.6.6', '/slip.js?v=0.6.6', '/more.js?v=0.6.6', '/extra.js?v=0.6.6', '/vendor/qrcode.mjs', '/site.html', '/style.css?v=0.6.6', '/manifest.webmanifest', '/icon.svg'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  // ลองเน็ตก่อน ถ้าไม่มีเน็ตใช้ของในเครื่อง
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) caches.open(CACHE).then((c) => c.put(e.request, res.clone()));
        return res;
      })
      .catch(() => caches.match(e.request).then((r) => r || caches.match('/index.html'))),
  );
});
