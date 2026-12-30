'use strict';
// Игра как отдельное приложение: отступы под вырез экрана, работа без интернета, спокойное обновление
window.SAFE = { t: 0, b: 0 };
// картинки лежат по многу в одном файле. Просят одну: качаются сразу все файлы той же карты
const unpack = (() => {
  const held = new Map(), early = new Set(), group = p => p.replace(/-\d+\.pack$/, ''), all = [...new Set(Object.values(PACKS).map(q => q[0]))];
  // самый первый запуск: карта скачана ещё без запаса, кладём её туда, когда он готов
  const sw = navigator.serviceWorker; if (sw && !sw.controller) sw.addEventListener('controllerchange', () => { for (const p of early) fetch(p).then(r => r.blob()).catch(() => {}); early.clear(); }, { once: true });
  const open = p => {
    if (sw && !sw.controller) early.add(p);
    let h = held.get(p);
    if (!h || h.bad) {
      h = { left: new Set(Object.keys(PACKS).filter(n => PACKS[n][0] === p)) };
      h.job = fetch(p).then(r => { if (!r.ok) throw new Error(p + ' ' + r.status); return r.blob(); }); h.job.catch(() => { h.bad = true; }); held.set(p, h);
    }
    return h;
  };
  return async name => {
    const [p, from, size] = PACKS[name], mine = all.filter(q => group(q) === group(p));
    if (!mine.some(q => held.has(q))) mine.forEach(open);
    const h = open(p), b = (await h.job).slice(from, from + size, name.endsWith('.json') ? 'application/json' : 'image/webp');
    h.left.delete(name); if (!h.left.size && held.get(p) === h) held.delete(p);      // всё разобрали: память не держим
    return b;
  };
})();
(() => {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding:calc(env(safe-area-inset-top) + var(--haze,0px)) 0 env(safe-area-inset-bottom)';
  document.body.append(probe);
  const measure = () => { const s = getComputedStyle(probe); SAFE.t = parseFloat(s.paddingTop) || 0; SAFE.b = parseFloat(s.paddingBottom) || 0; };
  measure(); addEventListener('resize', measure); addEventListener('orientationchange', measure);

  const load = document.getElementById('load'), sw = navigator.serviceWorker;
  let reg = null, asked = false, going = false;
  // новая версия включается только на экране выбора карты: замок уже записан, бой прервать нельзя
  function renew() {
    if (going || !reg || !reg.waiting || !sw.controller || !load.classList.contains('pick')) return;
    going = true; sw.addEventListener('controllerchange', () => location.reload(), { once: true }); reg.waiting.postMessage('go');
  }
  async function enlist() {
    if (asked || !sw) return; asked = true;
    try {
      reg = await sw.register('sw.js'); renew();
      reg.addEventListener('updatefound', () => { const w = reg.installing; if (w) w.addEventListener('statechange', renew); });
      document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    } catch (e) { /* без него игра работает, только нужен интернет */ }
  }
  // в первый раз сначала загружается сама игра, а запас для работы без интернета потом
  const seen = () => {
    if (load.classList.contains('off') && !asked) { enlist(); if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); }
    renew();
  };
  new MutationObserver(seen).observe(load, { attributes: true, attributeFilter: ['class'] });
  if (sw && sw.controller) enlist();
})();
