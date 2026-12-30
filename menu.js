/* Меню-карта. Картинка края целиком, поверх неё нажимаемые места и доска с кнопками.
   mapMenu({ places, T, done }) рисует места и возвращает { draw, close }.
   places() даёт [{ id, name, about, wave, best }], wave пусто, если игра на карте не начата. done({ id, anew }) вызывается один раз. */
const LANDS = {
  // w, h: середина карты в точках; bleed: запас слева, сверху, справа, снизу; top, end: полоса с местами; места: x, верх крепости, низ таблички, ширина
  tall: { img: 'menu-land-v.webp', w: 390, h: 844, bleed: [122, 40, 122, 40], top: 122, end: 646, at: { holm: [245, 146, 311, 140], skala: [292, 334, 502, 136], les: [286, 505, 643, 130], ozera: [78, 134, 250, 122], ostrov: [76, 350, 464, 126], reka: [110, 543, 650, 122] } },
  wide: { img: 'menu-land-h.webp', w: 844, h: 390, bleed: [80, 140, 80, 130], top: 62, end: 306, at: { holm: [296, 70, 235, 140], skala: [476, 143, 303, 140], les: [640, 106, 244, 130], ozera: [112, 64, 176, 122], ostrov: [112, 210, 306, 122], reka: [768, 150, 286, 122] } },
};
const landBox = (() => {
  const load = document.getElementById('load'), el = document.createElement('div'), img = new Image(); el.id = 'land'; img.alt = ''; img.draggable = false; img.decoding = 'async'; img.onload = () => img.classList.add('on'); el.append(img);
  // крупные картинки (-big) только для компьютера: есть мышь и большой экран. Телефон и планшет берут прежние
  const roomy = matchMedia('(hover: hover) and (pointer: fine)').matches && Math.min(screen.width, screen.height) >= 700; load.classList.toggle('big', roomy);
  img.onerror = () => { if (img.src.includes('-big.')) img.src = LANDS[now].img; };   /* без интернета крупной может не быть, берём обычную */ load.prepend(el);
  const board = document.createElement('div'); board.id = 'board'; board.className = 'idle'; load.append(board);
  let now = null, s = 1, ox = 0, oy = 0; const after = new Set();
  function fit() {
    const W = load.clientWidth, H = load.clientHeight; if (!W || !H) return; const kind = W > H * 1.05 ? 'wide' : 'tall', L = LANDS[kind], [bl, bt, br, bb] = L.bleed, clamp = (a, x, b) => Math.max(a, Math.min(b, x));
    load.classList.toggle('wide', kind === 'wide'); if (now !== kind) { now = kind; el.style.backgroundImage = load.style.backgroundImage = `url(${BLUR[kind]})`; img.classList.remove('on'); img.src = roomy && kind === 'wide' ? L.img.replace('.webp', '-big.webp') : L.img; if (img.complete && img.naturalWidth) img.classList.add('on'); }
    const t = kind === 'tall' ? clamp(.8, Math.min(W / 390, H / 760), 1.8) : clamp(.8, Math.min(W / 844, H / 390), 1.7), p = kind === 'tall' ? clamp(.82, Math.min(W / 390, H / 700), 1.5) : clamp(.72, Math.min(W / 844, H / 380), 1.5);
    load.style.setProperty('--t', t); load.style.setProperty('--p', p);
    // места должны стоять между названием и доской; доска спрятана, но своё место занимает всегда
    const box = load.getBoundingClientRect(), a = load.querySelector('header').getBoundingClientRect().bottom - box.top, h = board.offsetHeight || (kind === 'tall' ? 154 * p : 64 * p), b = H - h - (kind === 'tall' ? 22 : 8);
    s = Math.min(W / L.w, (b - a) / (L.end - L.top)); ox = (W - L.w * s) / 2; oy = a + (b - a - (L.end - L.top) * s) / 2 - L.top * s;
    // запаса картинки должно хватить до краёв экрана
    oy = Math.min(oy, bt * s); if (oy + (L.h + bb) * s < H) oy = Math.min(H - (L.h + bb) * s, bt * s);
    Object.assign(el.style, { left: ox - bl * s + 'px', top: oy - bt * s + 'px', width: (L.w + bl + br) * s + 'px', height: (L.h + bt + bb) * s + 'px' }); after.forEach(f => f());
  }
  new ResizeObserver(fit).observe(load);
  return { load, board, fit, after, place(b, id) { const [x, y, y1, w] = LANDS[now].at[id], k = Math.max(s, .92), W = Math.max(w * s, 134 * k); Object.assign(b.style, { left: ox + x * s - W / 2 + 'px', top: oy + y * s + 'px', width: W + 'px', height: (y1 - y) * s + 'px' }); b.style.setProperty('--k', k); } };
})();
function mapMenu({ places, T, done }) {
  const { load, board, fit, after, place } = landBox, box = document.getElementById('maps'); let picked = null, buttons = [];
  const make = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
  const waves = n => T(n % 10 === 1 && n % 100 !== 11 ? 'Рекорд: {0} волна' : n % 10 > 1 && n % 10 < 5 && (n % 100 < 11 || n % 100 > 14) ? 'Рекорд: {0} волны' : 'Рекорд: {0} волн').replace('{0}', n);
  const go = (id, anew) => { api.close(); done({ id, anew }); };
  function panel(ask) {
    const P = places().find(q => q.id === picked); board.textContent = ''; board.classList.toggle('idle', !P); for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.id === picked)); if (!P) return;
    const head = make('div'), row = make('p'), em = make('em'), press = (text, cls, f) => { const b = make('button', text, cls); b.type = 'button'; b.onclick = f; row.append(b); };
    head.append(make('b', P.name), make('i', ask ? T('Замок на этой карте пропадёт') : P.about));
    if (P.wave) em.append(make('span', T('Ваш замок, волна {0}').replace('{0}', P.wave))); else em.append(make('span', T('Пустая земля и 1000 золота'))); if (P.best) em.append(make('span', waves(P.best)));
    if (ask) { press(T('Да, заново'), 'yes', () => go(P.id, true)); press(T('Отмена'), '', () => panel()); }
    else if (P.wave) { press(T('Продолжить'), 'go', () => go(P.id, false)); press(T('Начать заново'), '', () => panel(true)); }
    else press(T('Начать'), 'go', () => go(P.id, false));
    // крестик сворачивает доску, нажатие мимо доски тоже
    const x = make('button', '', 'x'); x.type = 'button'; x.setAttribute('aria-label', T('Закрыть')); x.onclick = shut;
    board.append(head, em, row, x);
  }
  const shut = () => { picked = null; panel(); };
  const lay = () => buttons.forEach(b => place(b, b.dataset.id));
  const api = {
    draw() {
      box.textContent = ''; buttons = places().map(P => { const b = make('button', '', 'site'), tag = make('span'); b.type = 'button'; b.id = 'map-' + P.id; b.dataset.id = P.id; tag.append(make('b', P.name), P.wave ? T('Волна {0}, рекорд {1}').replace('{0}', P.wave).replace('{1}', P.best || 0) : T('Ещё не начат')); b.append(tag); b.onclick = () => { picked = P.id; panel(); }; box.append(b); return b; });
      panel(); fit(); lay();
    },
    close() { after.delete(lay); load.removeEventListener('click', off); picked = null; box.textContent = ''; buttons = []; board.textContent = ''; board.classList.add('idle'); },
  };
  const off = e => { if (picked && (e.target === load || e.target.closest('#land'))) shut(); };
  after.add(lay); load.addEventListener('click', off); api.draw(); return api;
}
