'use strict';
// Все файлы игры лежат на устройстве. Имя записи включает отпечаток файла: при обновлении качается только изменившееся
const FILES = {
"alegreya-sans-cyrillic-700-normal.woff2": "94f194a062df0343",
"alegreya-sans-latin-700-normal.woff2": "2c71b1491caeda4f",
"alegreya-sc-cyrillic-700-normal.woff2": "7666c74aee453c73",
"alegreya-sc-latin-700-normal.woff2": "fc22e393105e3a03",
"app.js": "f912c41a39e4861c",
"battle.js": "8694641ae8c2f74f",
"blur.js": "75b8609dd78420c3",
"castle.js": "043893e2a9759303",
"game.js": "7d07bf36b34891a8",
"holm-00.pack": "123e8e71ebe3a948",
"holm-01.pack": "037e0f22c38bd384",
"holm-02.pack": "e2776933884c4670",
"icon-180.png": "bc979585e4d6bf8f",
"icon-192.png": "e7a943e6738dfe97",
"icon-512.png": "3ee5fa5f947e3e60",
"index.html": "d50a7364bb6ba578",
"les-00.pack": "e2d8d5c3a50d3b74",
"les-01.pack": "1e03385e6aa5e04f",
"les-02.pack": "6bbe82c7103dfefb",
"main-00.pack": "0f2ddfdd8553835d",
"main-01.pack": "cdff507082538079",
"main-02.pack": "5a3dca1c8f3c4a85",
"main-03.pack": "ba985867c34083ec",
"main-04.pack": "7307e70bc8e88f52",
"main-05.pack": "bef68d05efb533d7",
"main-06.pack": "4b0fb1a00d95267e",
"manifest.webmanifest": "3c02a117ba7c21d1",
"menu-b0.webp": "cb92b0351da8a53f",
"menu-b1.webp": "b24efc56c7f394fc",
"menu-b2.webp": "4c8db688069cecbf",
"menu-land-h.webp": "4280be421a107ce8",
"menu-land-v.webp": "06a541f36f35e074",
"menu-panh.webp": "11c05bf3e76059ba",
"menu-panv.webp": "af49749be00d230f",
"menu-tag.webp": "9782819a086f33c0",
"menu-tagon.webp": "16c6f8127aa824cf",
"menu-title.webp": "00bf97c200fd0f77",
"menu.js": "31b4bc6eb6aed543",
"packs.js": "bdc2dc4f76f7e1c2",
"skala-00.pack": "02f2c55602451919",
"skala-01.pack": "64fc403050dfeb36",
"skala-02.pack": "44308475e483dade",
"texts.js": "b590abb38baf00fe"
};
const CACHE = 'hold-the-walls', ROOT = new URL('./', self.location).href, key = p => ROOT + p + '?' + FILES[p];
const hex = b => [...new Uint8Array(b)].slice(0, 8).map(x => x.toString(16).padStart(2, '0')).join('');
async function take(cache, p) {
  if (await cache.match(key(p))) return;
  for (const mode of ['default', 'reload']) {
    const r = await fetch(ROOT + p, { cache: mode }); if (!r.ok) continue;
    const data = await r.arrayBuffer();
    if (hex(await crypto.subtle.digest('SHA-256', data)) !== FILES[p]) continue;      // сайт ещё отдаёт прежний файл
    await cache.put(key(p), new Response(data, { headers: { 'Content-Type': r.headers.get('Content-Type') || '' } })); return;
  }
  throw new Error(p);
}
// оборвалось на середине: скачанное остаётся, в следующий запуск продолжится
self.addEventListener('install', e => e.waitUntil((async () => {
  const cache = await caches.open(CACHE), list = Object.keys(FILES);
  await Promise.all(Array.from({ length: 4 }, async () => { while (list.length) await take(cache, list.shift()); }));
})()));
self.addEventListener('message', e => { if (e.data === 'go') self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil((async () => {
  const cache = await caches.open(CACHE), mine = new Set(Object.keys(FILES).map(key));
  for (const q of await cache.keys()) if (!mine.has(q.url)) await cache.delete(q);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const url = e.request.url.split(/[?#]/)[0]; if (e.request.method !== 'GET' || !url.startsWith(ROOT)) return;
  const p = url.slice(ROOT.length) || 'index.html'; if (!FILES[p]) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(key(p))).then(r => r || fetch(e.request)));
});
