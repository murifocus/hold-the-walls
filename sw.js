'use strict';
// Все файлы игры лежат на устройстве. Имя записи включает отпечаток файла: при обновлении качается только изменившееся
const FILES = {
"app.js": "f912c41a39e4861c",
"battle.js": "1706aebff8335db9",
"castle.js": "8f0e3fa6d337d943",
"game.js": "bb40ed0a21aff212",
"gild-cloth.webp": "65b47cd7b96a4311",
"gild-corner.webp": "26438f1c05454337",
"gild-dark.webp": "a4dc5d1f6688f7de",
"gild-flourish.webp": "dc8531c73afafd82",
"gild-frame.webp": "5def7ab356b0d540",
"gild-gold.webp": "88f49bc4aaa6fe43",
"gild-red.webp": "498feb6b2dd0cd22",
"gild-rope.webp": "64001a6a8a4c7779",
"holm-00.pack": "2aa9282cefadb9d6",
"holm-01.pack": "3bb1d3f6b0369dd8",
"holm-02.pack": "bac8ac555c9bfee4",
"icon-180.png": "bc979585e4d6bf8f",
"icon-192.png": "e7a943e6738dfe97",
"icon-512.png": "3ee5fa5f947e3e60",
"index.html": "1a27ab27e0719828",
"les-00.pack": "419b2073948175ae",
"les-01.pack": "9126c3dccfaebf1b",
"les-02.pack": "8494eaceab67c63c",
"les-03.pack": "50d8e7269a2b45a9",
"main-00.pack": "dae26208aa49d1c1",
"main-01.pack": "659df7b876bf839c",
"main-02.pack": "33e6d8543ff6040e",
"main-03.pack": "ba67878468199707",
"main-04.pack": "5102d1a8748cbc6d",
"main-05.pack": "8067642663356a83",
"main-06.pack": "1fdf480f67d717d0",
"manifest.webmanifest": "3c02a117ba7c21d1",
"map-holm-wide.webp": "3998fded1401dc97",
"map-holm.webp": "813547cb8b6a89d5",
"map-les-wide.webp": "3f283be3260c102b",
"map-les.webp": "c5a728cf76a6057a",
"map-skala-wide.webp": "74543bb41566fdbe",
"map-skala.webp": "4d6f89f7fc768e5f",
"packs.js": "37ade3415f9188a7",
"skala-00.pack": "c33333546185c0b6",
"skala-01.pack": "0e53fbe720085235",
"skala-02.pack": "d91b96e8f2744997",
"texts.js": "638a74d5c976e53f",
"title-en.woff2": "aab9ff2ff8f0c75a",
"title.woff2": "f1c89b708407343b"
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
