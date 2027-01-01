'use strict';
// Все файлы игры лежат на устройстве. Имя записи включает отпечаток файла: при обновлении качается только изменившееся
const FILES = {
"alegreya-sans-cyrillic-700-normal.woff2": "94f194a062df0343",
"alegreya-sans-latin-700-normal.woff2": "2c71b1491caeda4f",
"alegreya-sc-cyrillic-700-normal.woff2": "7666c74aee453c73",
"alegreya-sc-latin-700-normal.woff2": "fc22e393105e3a03",
"app.js": "8e2d695b976f5058",
"battle.js": "fc75776fd7ab1597",
"blur.js": "f2d068157345fa28",
"castle.js": "36c92ef4f05d127b",
"game.js": "197bc85f3d63c02e",
"holm-00.pack": "123e8e71ebe3a948",
"holm-01.pack": "037e0f22c38bd384",
"holm-02.pack": "e2776933884c4670",
"icon-180.png": "bc979585e4d6bf8f",
"icon-192.png": "e7a943e6738dfe97",
"icon-512.png": "3ee5fa5f947e3e60",
"index.html": "dd8bdeee7584fc45",
"les-00.pack": "e2d8d5c3a50d3b74",
"les-01.pack": "1e03385e6aa5e04f",
"les-02.pack": "6bbe82c7103dfefb",
"main-00.pack": "0f2ddfdd8553835d",
"main-01.pack": "d323307583317894",
"main-02.pack": "5d1db28377ed2c22",
"main-03.pack": "ba985867c34083ec",
"main-04.pack": "7307e70bc8e88f52",
"main-05.pack": "47c506f9e79de806",
"main-06.pack": "4b0fb1a00d95267e",
"manifest.webmanifest": "3c02a117ba7c21d1",
"menu-b0.webp": "cb92b0351da8a53f",
"menu-b1.webp": "b24efc56c7f394fc",
"menu-b2.webp": "4c8db688069cecbf",
"menu-land-h-big.webp": "5055a0a902003fd7",
"menu-land-h.webp": "2050f6fb5aea9902",
"menu-land-tag-big.webp": "075ddeffc875d7e5",
"menu-land-tagon-big.webp": "c998f913608e1c70",
"menu-land-title-big.webp": "28ffef70ec7a83e5",
"menu-land-v.webp": "d66f3dfee4d9176d",
"menu-panh.webp": "11c05bf3e76059ba",
"menu-panv.webp": "af49749be00d230f",
"menu-tag.webp": "9782819a086f33c0",
"menu-tagon.webp": "16c6f8127aa824cf",
"menu-title.webp": "00bf97c200fd0f77",
"menu.js": "f0b3855fd06e5e99",
"more-00.pack": "ee0bf23427107a51",
"ostrov-00.pack": "f2b8b8d533752c5b",
"ostrov-01.pack": "518d17c0d6d452ab",
"ostrov-02.pack": "282c23ee886103bd",
"ozera-00.pack": "45b434cb1430d0ce",
"ozera-01.pack": "e83c50e2cf79e13a",
"ozera-02.pack": "a25787aea435e5d3",
"packs.js": "6417af9ac62fb57d",
"reka-00.pack": "32f5b862e05fad10",
"reka-01.pack": "8b3e20826da572de",
"reka-02.pack": "6c08e2280401869b",
"skala-00.pack": "02f2c55602451919",
"skala-01.pack": "64fc403050dfeb36",
"skala-02.pack": "44308475e483dade",
"sound.js": "fd18da2606da2c82",
"texts.js": "2cb168791e66fada",
"zvuki.mp3": "400847deeacb8e33"
};
const CACHE = 'hold-the-walls', ROOT = new URL('./', self.location).href, key = p => ROOT + p + '?' + FILES[p];
// карта качается, когда её выбрали, и с тех пор открывается без интернета; остальное запасается сразу
const LAZY = ["menu-land-h-big.webp", "menu-land-tag-big.webp", "menu-land-tagon-big.webp", "menu-land-title-big.webp"], land = p => LAZY.includes(p) || p.endsWith('.pack') && !/^(main|more)-/.test(p);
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
  const cache = await caches.open(CACHE), had = new Set((await cache.keys()).map(q => q.url.split('?')[0].slice(ROOT.length).replace(/-\d+\.pack$/, '')));
  const list = Object.keys(FILES).filter(p => !land(p) || had.has(p.replace(/-\d+\.pack$/, '')));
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
  e.respondWith((async () => {
    const cache = await caches.open(CACHE), r = await cache.match(key(p)); if (r) return r;
    try { await take(cache, p); return await cache.match(key(p)) || fetch(e.request); } catch (x) { return fetch(e.request); }
  })());
});
