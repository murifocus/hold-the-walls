// Звук. Живые записи (CC0, список в game/zvuk-zhivoy/istochniki.md) лежат в одном файле zvuki.mp3, здесь только места в нём.
// Играет сам браузер отдельно от рисования, поэтому на кадры звук почти не влияет. Файл собирает zvuk-zhivoy/rabochee/sprite.py.
const Sound = (() => {
  // распаковываем в 32 кГц: на треть меньше памяти телефона
  // звук: [начало, длина] каждого варианта; с волной ~ непрерывный гул
  const AT = { sword: [[0.2501,0.3284],[0.6685,0.3543],[1.1128,0.3238],[1.5266,0.3283],[1.9449,0.3246],[2.3594,0.5876],[3.037,0.326],[3.453,0.3397],[3.8827,0.36],[4.3327,0.6],[5.0226,0.3807],[5.4934,0.3478],[5.9311,0.3264],[6.3475,0.5487]], shield: [[6.9862,0.5145],[7.5908,0.5027],[8.1835,0.4387],[8.7122,0.5172],[9.3194,0.5173]], thud: [[9.9266,0.5146],[10.5312,0.5027],[11.124,0.4387]], cry: [[11.6527,2.5777],[14.3204,2.3341],[16.7445,1.7696],[18.6042,1.8937],[20.5879,2.0712],[22.7491,2.6],[25.4391,1.5563],[27.0854,1.5844],[28.7598,2.5613],[31.4111,1.6448],[33.1458,2.3822],[35.618,2.6],[38.308,1.4951],[39.8932,1.7276],[41.7107,2.1061]], stone: [[43.9068,2.2882],[46.2849,2.9863],[49.3612,2.5327],[51.9839,2.4902],[54.5641,2.3266]], fall: [[56.9807,5.8189]], hurl: [[62.8895,0.8682]], bow: [[63.8477,0.3789],[64.3167,0.3651],[64.7718,0.4675],[65.3293,0.5492],[65.9684,1.0]], crack: [[67.0584,0.3906],[67.5391,0.4939],[68.123,0.4121]], ram: [[68.625,1.3],[70.015,1.3],[71.405,1.294]], flame: [[72.789,2.6]], horn: [[75.479,5.0255]], call: [[80.5945,3.8678]], lay: [[84.5523,0.4999],[85.1422,0.7075],[85.9397,0.7291],[86.7588,0.7075],[87.5563,0.4712],[88.1176,0.7115]], wood: [[88.919,0.9155],[89.9245,0.9311],[90.9456,0.866],[91.9016,1.394],[93.3856,1.4]], dig: [[94.8755,0.6852],[95.6507,0.8045],[96.5452,1.4]], tree: [[98.0352,1.9732],[100.0985,1.2515]], anvil: [[101.44,1.6]], coin: [[103.13,0.2941],[103.5141,0.5203],[104.1244,0.4363],[104.6506,1.3]], gear: [[106.0406,0.3504],[106.481,0.3203],[106.8913,0.6365]], trot: [[107.6178,1.0001],[108.7079,1.1334]], aye: [[109.9312,1.7241],[111.7454,1.7058],[113.5411,1.7026]], '~birds': [[115.4337,26.0]], '~crowd': [[141.7237,15.0]], '~clash': [[157.0137,14.0]], creak: [[171.2037,2.1495],[173.4432,1.096],[174.6293,1.4966],[176.2159,1.1379],[177.4438,1.0084],[178.5422,1.8403],[180.4725,1.5557],[182.1182,1.6982]], mail: [[183.9064,0.4156],[184.412,0.4441],[184.9461,0.4183],[185.4544,0.4563],[186.0008,0.3861],[186.4769,0.3057],[186.8726,0.6061],[187.5687,0.7172],[188.3759,0.8]], order: [[189.2659,1.9565],[191.3124,1.7706],[193.173,2.058],[195.321,1.9702],[197.3812,2.4]], sign: [[199.8712,2.3432],[202.3044,2.2846],[204.679,2.4563]] };
  // громкость, наименьший промежуток между двумя такими звуками, как далеко слышно (1: до края экрана). Крики редкие: так просил Alex
  const HOW = { sword: [.52, .1, .9], shield: [.44, .16, .9], thud: [.13, .22, .8], cry: [.24, 2.4, .9], stone: [.85, .25, 1.6], fall: [1.15, .5, 2], hurl: [.34, .4, 1.8], bow: [.1, .13, .9], bolt: [.3, .3, 1.2], crack: [.4, .3, 1.2], ram: [.6, .4, 1.4], flame: [.4, .5, 1.1], tar: [.45, .5, 1.1], horn: [.3, 8, 9], call: [.27, 8, 9],
    // стройка: негромко, один звук подряд не повторяется
    lay: [.1, .16, 9], wood: [.08, .3, 9], dig: [.09, .3, 9], tree: [.1, .5, 9], anvil: [.045, .5, 9], coin: [.07, .15, 9],
    // марш до схватки: скрип машин, латы, редкая команда голосом и рожком. Тихо, вразнобой
    creak: [.15, .8, 1.5], mail: [.09, .35, 1.3], order: [.09, 12, 9], sign: [.07, 30, 9],
    // отряд: выбран, получил приказ. Возглас не чаще раза в шесть секунд
    gear: [.075, .4, 9], trot: [.1, 1, 9], aye: [.1, 6, 9] }, LIKE = { bolt: 'hurl', tar: 'flame' }, MOST = 16;
  let ctx = null, out = null, end = null, dull = null, buf = null, lead = 0, load = null, ends = [], on = true, idle = 0, stale = false, beat = null; const last = {}, said = {}, hums = {};      // said: какой вариант звучал последним, подряд он не повторяется
  try { on = localStorage.getItem('zamok-sound') !== '0'; } catch (e) { /* памяти браузера нет: звук включён */ }
  // iPhone разрешает звук только после нажатия, а после звонка или другой вкладки его надо разбудить снова
  function wake(e) {
    if (!on || document.hidden) return;
    // iPhone после сворачивания или звонка говорит «звук идёт», а сам молчит. Поэтому первое касание после возвращения открывает звук заново, и так же, если часы звука стоят дольше секунды
    const now = performance.now(), tap = e && (!navigator.userActivation || navigator.userActivation.isActive);
    if (tap && ctx) { if (stale || beat && now - beat[0] > 1000 && ctx.currentTime === beat[1]) renew(); else if (!beat || now - beat[0] > 1000) beat = [now, ctx.currentTime]; }
    if (!ctx) {
      const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
      try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch (e) { /* старый браузер */ }      // своя музыка не прерывается, бесшумный режим телефона слушается
      ctx = new A(); const c = ctx.createDynamicsCompressor(); c.threshold.value = -16; c.ratio.value = 4; c.attack.value = .004; c.release.value = .22; out = ctx.createGain(); out.gain.value = 3.2; end = ctx.createWaveShaper(); end.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 1.25) / 1.0); out.connect(c); c.connect(end); end.connect(ctx.destination);      // громко, но без хрипа: пики мягко прижаты
      dull = ctx.createBiquadFilter(); dull.type = 'lowpass'; dull.frequency.value = 3200; dull.connect(out);      // далёкое звучит глуше
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    if (!load) load = fetch('zvuki.mp3').then(r => { if (!r.ok) throw r.status; return r.arrayBuffer(); }).then(b => new Promise((ok, no) => { let D = ctx; try { D = new OfflineAudioContext(1, 1, 32000); } catch (e) { /* разберёт как есть */ } D.decodeAudioData(b, ok, no); })).then(b => {
      const d = b.getChannelData(0), n = b.sampleRate * .24; let i = 0; while (i < n && Math.abs(d[i]) < .3) i++; lead = i < n ? i / b.sampleRate : .1; buf = b;      // щелчок в начале файла: разные браузеры добавляют разную паузу
    }).catch(() => { load = null; });
  }
  for (const e of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(e, wake, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) { stale = true; ctx.suspend().catch(() => {}); } else wake(); });
  const ready = () => on && buf && ctx && ctx.state === 'running';
  function pan(node, side, to) { if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-.8, Math.min(.8, side * .75)); node.connect(p); node = p; } node.connect(to); return node; }
  // k: что, far: расстояние от середины экрана (1: край), side: слева -1, справа 1, near: приближение 0..1
  function play(k, far = 0, side = 0, near = 1, vol = 1, wait = 0) {
    if (!HOW[k] || !ready()) return; const [loud, gap, wide] = HOW[k], t = ctx.currentTime + wait; ends = ends.filter(e => e > ctx.currentTime); if (ends.length >= MOST && loud < .8 && wide < 9 || t - (last[k] ?? -99) < gap) return;
    const g = loud * vol * (.3 + .7 * near) / (1 + (far / wide) ** 2 * 1.4); if (g < .012) return; last[k] = k === 'cry' ? t + Math.random() * 2 : t;
    const v = AT[LIKE[k] || k]; let n = Math.random() * v.length | 0; if (v.length > 1 && n === said[k]) n = (n + 1 + (Math.random() * (v.length - 1) | 0)) % v.length; said[k] = n; const [a, d] = v[n], s = ctx.createBufferSource(), G = ctx.createGain(); s.buffer = buf; s.playbackRate.value = k === 'horn' || k === 'call' ? 1 : .92 + Math.random() * .16; G.gain.value = g * (.75 + Math.random() * .25);
    s.connect(G); const tip = pan(G, side, far > .6 && wide < 9 ? dull : out); ends.push(t + d / s.playbackRate.value); s.onended = () => { s.disconnect(); G.disconnect(); tip.disconnect(); }; s.start(t, lead + a, d);
  }
  // непрерывный гул боя: v громкость, side сторона. Игра зовёт его каждые четверть секунды; замолчала (меню, конец боя), и он стихает
  function hum(k, v) {
    let h = hums[k]; if (!ready()) return; if (v < .004) { if (h) hush(k); return; }
    if (!h) {
      const G = ctx.createGain(), [a, d] = AT[k][0]; G.gain.value = 0; G.connect(out);
      h = hums[k] = { G, src: (k === '~crowd' ? [[.88, -.7, 3], [.76, .7, 9]] : [[1, 0, Math.random() * 9]]).map(([r, side, from]) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.loopStart = lead + a; s.loopEnd = lead + a + d; s.playbackRate.value = r; const p = pan(s, side, G); s.start(0, lead + a + from); return [s, p]; }) };
    }
    h.v = v; h.G.gain.setTargetAtTime(v, ctx.currentTime, .6); clearTimeout(idle); idle = setTimeout(() => Object.keys(hums).forEach(hush), 900);
  }
  function hush(k) { const h = hums[k]; delete hums[k]; h.G.gain.setTargetAtTime(0, ctx.currentTime, .4); setTimeout(() => { for (const [s, p] of h.src) { try { s.stop(); } catch (e) { /* уже стоит */ } s.disconnect(); p.disconnect(); } h.G.disconnect(); }, 2500); }
  // стройка: какие работы и на скольких клетках. Полоса стены звучит несколькими ударами, а не одним на клетку
  function make(kinds, cells) { let at = 0; const n = Math.min(4, 1 + cells / 3 | 0); for (const k of kinds) for (let i = 0; i < (k === 'lay' ? n : 1); i++) { play(k, 0, Math.random() * .6 - .3, 1, 1, at); at += .3 + Math.random() * .12; } }
  // прежний звук закрываем, новый откроет касание
  function renew() { if (!ctx) return; ctx.close().catch(() => {}); ctx = null; stale = false; beat = null; ends = []; clearTimeout(idle); for (const o of [last, hums]) for (const k in o) delete o[k]; }
  function turn(v) { on = v; try { localStorage.setItem('zamok-sound', on ? '1' : '0'); } catch (e) { /* выбор проживёт до закрытия страницы */ } if (on) wake(); else if (ctx) ctx.suspend().catch(() => {}); }
  return { play, hum, make, turn, renew, HOW, get on() { return on; }, get state() { return [ctx && ctx.state, !!buf, +lead.toFixed(4), ends.filter(e => ctx && e > ctx.currentTime).length, Object.keys(hums).map(k => k + hums[k].v.toFixed(3)).join()]; }, get ctx() { return ctx; }, get out() { return out; }, get end() { return end; } };
})();
