// 인터넷이나 PC가 꺼져 있어도 이미 받은 공부는 되게 한다. (버전과 파일 목록은 서버가 채운다)
const VERSION = 'study-room-__VERSION__';
const FILES = ['__FILES__'];
const DATA = 'study-room-data';

self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(VERSION);
  await c.addAll(FILES.map(u => new Request(u, { cache: 'reload' })));
  try { const r = await fetch('/api/content', { cache: 'no-store' }); if (r.ok) await (await caches.open(DATA)).put('/api/content', r); } catch { /* 다음에 받는다 */ }
  await self.skipWaiting();
})()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== VERSION && k !== DATA) await caches.delete(k);
  await self.clients.claim();
})()));

async function content(req) {
  const c = await caches.open(DATA), old = await c.match('/api/content');
  const net = fetch(req, { cache: 'no-store' }).then(async r => { if (r.ok) await c.put('/api/content', r.clone()); return r; });
  if (!old) return net;
  const slow = new Promise(r => setTimeout(r, 2500));
  return (await Promise.race([net.catch(() => null), slow])) || old;
}

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname === '/api/content') return e.respondWith(content(e.request));
  if (!FILES.includes(u.pathname)) return;
  e.respondWith(caches.open(VERSION).then(c => c.match(u.pathname)).then(r => r || fetch(e.request)));
});
