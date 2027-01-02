'use strict';
// Бой: солдаты, пути, приставные лестницы, стрельба, захват башни. Без графики, поэтому проверяется и без браузера.
const Battle = (() => {
  // ---- то, что легко менять
  // десять волн. men: отряды по 10 (s мечники, p копейщики, a лучники, h конница), машины перечислены по одной
  // armor: во сколько раз крепче люди врага. Так поздние волны сильнее без лишних солдат на экране
  const WAVES = [
    { men: 'spsaps', engines: [], from: 'W' },
    { men: 'spsapas', engines: [], from: 'S' },
    { men: 'spsapsaps', engines: ['ram'], from: 'E' },
    { men: 'spsapsapsp', engines: ['ram', 'catapult'], from: 'W' },
    { men: 'spsapsapspa', engines: ['ram', 'ballista'], from: 'S' },
    { men: 'spsapsapsah', engines: ['ram', 'catapult', 'ballista', 'sow'], from: 'WE' },
    { men: 'spsapsapsxsx', engines: ['ram', 'catapult', 'trebuchet'], from: 'SW' },
    { men: 'kpsakpsxspshk', engines: ['ram', 'catapult', 'ballista', 'trebuchet', 'sow'], from: 'ES' },
    { men: 'kpsakpxsaksphxc', engines: ['ram', 'catapult', 'belfry', 'ballista', 'trebuchet'], armor: 1.1, from: 'WSE' },
    { men: 'kpskaskxpkaspxpahcc', engines: ['ram', 'catapult', 'belfry', 'ballista', 'catapult', 'trebuchet', 'sow'], armor: 1.2, from: 'SWEN' }
  ];
  const LETTER = { s: 'sword', p: 'spear', a: 'archer', h: 'horse', x: 'xbow', k: 'knight', c: 'heavy' };
  // после десятой волны идут без конца. Людей прибавляется только до MOST отрядов, чтобы игра не тормозила,
  // дальше простые отряды сменяются лучшими; every: раз в сколько волн прибавляется машина, tough: насколько крепче люди с каждой волной
  // после десятой волны враг крепче, чем дальше, тем быстрее. men: прибавка к здоровью людей, умножается на квадрат числа волн сверх десяти, hit: к их удару и tools: к прочности машин за каждую волну
  const STERN = { from: 10, men: .003, hit: .015, tools: .04 }, stern = k => 1 + Math.max(0, wave - STERN.from) * STERN[k];
  const ENDLESS = { most: 22, better: 1, every: 2, tools: ['belfry', 'trebuchet', 'catapult', 'ram', 'ballista'], machines: 10, tough: .04, from: ['WSE', 'ES', 'SWEN', 'SW', 'WE'], keep: { p: 3 }, swap: ['sk', 'ax', 'sk', 'pk', 'ax', 'hc'], add: 'kxpc' };
  const later = [];
  function force(n) {
    if (n <= WAVES.length) return WAVES[n - 1]; if (later[n]) return later[n];
    const E = ENDLESS, last = WAVES[WAVES.length - 1], men = [...last.men], engines = last.engines.slice(), more = n - WAVES.length; let turn = 0;
    for (let i = 0; i < more; i++) {
      if (men.length < E.most) men.push(E.add[i % E.add.length]);
      for (let k = 0; k < E.better; k++) for (let t = 0; t < E.swap.length; t++) { const [a, b] = E.swap[turn++ % E.swap.length], at = men.indexOf(a); if (at < 0 || men.filter(m => m === a).length <= (E.keep[a] || 0)) continue; men[at] = b; break; }
      if (i % E.every === 0 && engines.length < E.machines) engines.push(E.tools[(i / E.every) % E.tools.length]);
    }
    return later[n] = { men: men.join(''), engines, armor: last.armor + E.tough * more + STERN.men * more * more, from: E.from[(more - 1) % E.from.length] };
  }
  // награда растёт с волной. Добыча с поля: золото за каждую разбитую или брошенную машину врага, доспехи убитых рыцарей и тяжёлых всадников
  const PRIZE = 15, LOOT = { ram: 15, sow: 15, belfry: 35, catapult: 25, ballista: 20, trebuchet: 40, knight: 1, heavy: 2 }; let spoils = null, sold = 0;      // sold: выручка за излишки камня и дерева
  // за саму победу платят немного, к четвёртой волне награда доходит до MOST и больше не растёт. Остальное держится на хозяйстве
  const MOST = 210, reward = n => Math.min(MOST, C.REWARD + Math.max(0, n - 1) * PRIZE);
  // войско после победы: сколько отрядов, сколько прокормило хозяйство, доплата за лишних, выручка за лишнюю еду и сколько ещё полей нужно
  function feed(squads_) { const F = C.FARM, can = C.larder(), lack = Math.max(0, squads_ - can); return { squads: squads_, can, lack, pay: lack * F.meal, sold: Math.min(F.feast, Math.max(0, Math.min(can - F.store, can - squads_)) * F.spare), fields: Math.ceil(lack / (C.count('Ж') ? F.milled : F.ration)) }; }
  function plunder() {
    const tools = engines.filter(e => e.dead), mail = men.filter(m => m.team && m.dead && LOOT[m.kind]), sum = l => l.reduce((s, o) => s + LOOT[o.kind], 0);
    const food = feed(squads.filter(q => ours(q) && q.men.some(m => !m.dead)).length); return { food, reward: Math.round(reward(wave) * (gloom ? ROYAL.pay : 1)), tools: tools.length, mail: mail.length + stripped, loot: Math.round((sum(tools) + sum(mail) + spoil_) / 2) };
  }
  // from: с каких сторон приходит враг: W запад, S юг, E восток, N север. Север только тогда, когда идут отовсюду
  // sides: где враг собирается: у дороги, по которой пришёл; face: куда смотрит. Приходят вместе с картой
  // ---- планы врага. Перед каждой волной с пятой он выбирает один, и войско собирает под него: по нему план и можно угадать до боя.
  // siege: много машин, пехота ждёт пролома; storm: машин почти нет, лестницы сразу со всех сторон; thrust: таран, катапульты и лучшие отряды бьют в одно место;
  // feint: часть войска шумит с одной стороны, главные силы приходят с другой; mine: роют под стену, остальные отвлекают
  // Врагов при этом не больше, чем в волне без плана: лишняя машина приходит вместо отряда. from: с какой волны; hold: сколько секунд пехота ждёт пролома, late: насколько позже выступают главные силы
  // mind: память врага. w: охота выбрать каждый план, last: прошлый план, key: для какой волны выбран now, flop: прошлый план провалился. Остановленный бой памяти не меняет
  const PLANS = { siege: { from: 5, hold: 210 }, storm: { from: 5, hold: 150 }, thrust: { from: 5, hold: 150 }, feint: { from: 6, late: 32 }, mine: { from: 7, hold: 230 } }, fresh = () => ({ w: {}, last: '', now: '', key: 0, flop: false, run: 0, shown: false });      // run: сколько боёв с несколькими приступами выиграно подряд, shown: осадная башня уже приезжала, как бы ни был укреплён замок
  let mind = fresh(), armies = new Map(), scheme = null;
  const wish = p => (mind.w[p] ?? 1) * (p === mind.last && mind.flop ? .3 : 1);
  function decide() {
    if (mind.key === wave) return mind.now; mind.key = wave; mind.now = ''; const list = Object.keys(PLANS).filter(p => wave >= PLANS[p].from && (p !== 'mine' || digSpots().length > 3)); if (!wave || !list.length) return '';
    let n = rnd() * list.reduce((q, p) => q + wish(p), 0); mind.now = list[list.length - 1]; for (const p of list) if ((n -= wish(p)) <= 0) { mind.now = p; break; } return mind.now;
  }
  // каждая третья победа подряд в боях с несколькими приступами приносит бонус, каждый следующий больше. Поражение начинает счёт заново
  const STREAK = { every: 3, gold: 400, more: 100 }; let prize = null;
  function streak(won) {
    prize = null; if (!won) { mind.run = 0; return; } if (bouts < 2) return; mind.run++; const k = Math.floor(mind.run / STREAK.every), full = mind.run % STREAK.every === 0;
    prize = { gold: full ? STREAK.gold + (k - 1) * STREAK.more : 0, left: STREAK.every - mind.run % STREAK.every, next: STREAK.gold + k * STREAK.more };
  }
  // бой кончился: чем больше враг добился, тем охотнее повторит этот план; что провалилось, на время откладывает
  function learn(won) {
    if (!mind.now || mind.key !== wave) return; const ours = men.filter(m => !m.team), lost = ours.length ? ours.filter(m => m.dead).length / ours.length : 0, holes = C.cells.reduce((q, k, c) => q + ('wtg'.includes(k) && C.ruin(c) ? 1 : 0), 0), good = won ? Math.min(1, lost * .8 + Math.min(1, holes / 4) * .3) : 1;
    for (const p in PLANS) { const v = mind.w[p] ?? 1; mind.w[p] = +(p === mind.now ? clamp(v * (.4 + 1.6 * good), .15, 3) : v + (1 - v) * .15).toFixed(3); } mind.last = mind.now; mind.flop = good < .35; mind.key = 0;
  }
  const TRAIN = ['catapult', 'catapult', 'ballista', 'catapult', 'trebuchet', 'ram', 'catapult', 'trebuchet', 'ballista', 'catapult'];
  const TOWERS = 5;      // с какой волны с войском идёт осадная башня
  // войско волны n под выбранный план p
  function army(n = wave, p = mind.now) {
    const base = force(n); if (!p) return base; const key = n + p; if (armies.has(key)) return armies.get(key);
    const men = [...base.men], had = base.engines.length, drop = k => { for (let i = 0; i < k && men.length > 6; i++) { let at = -1; for (const c of 'spa') { at = men.lastIndexOf(c); if (at >= 0) break; } if (at < 0) return; men.splice(at, 1); } }, grow = k => { for (let i = 0; i < k && men.length < ENDLESS.most; i++) men.push(n > 9 && i % 2 ? 'k' : 'sp'[i % 2]); };
    const best = l => l.map((c, i) => [c, i]).sort((a, b) => 'kcshpxa'.indexOf(a[0]) - 'kcshpxa'.indexOf(b[0]) || a[1] - b[1]).map(q => q[0]); let out;
    if (p === 'siege') { const e = TRAIN.slice(0, Math.min(ENDLESS.machines, Math.max(4, had + 2))).filter(k => k !== 'trebuchet' || n > 5); drop(e.length - had); out = { men, engines: e, from: base.from.slice(0, 2) }; }
    if (p === 'storm') { const e = [...(n > 6 ? ['belfry'] : []), ...(n > 8 ? ['ballista'] : [])]; grow(had); out = { men, engines: e, from: n > 9 ? 'WSEN' : 'WSE', boards: 5 }; }
    if (p === 'thrust') { const e = ['ram', 'catapult', 'catapult', 'ram', n > 7 ? 'belfry' : 'ballista', 'catapult', 'ballista', 'catapult', 'ram', 'catapult'].slice(0, Math.max(3, Math.min(had, 8))); drop(e.length - had); out = { men: best(men), engines: e, from: base.from[0], boards: 3 }; }
    if (p === 'feint') { const a = base.from[0], b = { W: 'E', E: 'W', S: 'W', N: 'S' }[a], few = Math.ceil(men.length * .35), order = best(men), loud = order.splice(-few); out = { men: [...loud, ...order], engines: base.engines.filter(k => k !== 'sow'), from: a + b, loud: few, boards: 4 }; }
    if (p === 'mine') { const e = ['sow', 'ballista', ...(n > 8 ? ['catapult', 'sow'] : []), ...(n > 11 ? ['ballista', 'catapult'] : []), ...(n > 16 ? ['sow', 'ram'] : [])]; grow(Math.min(2, had - e.length)); drop(e.length - had); out = { men: best(men), engines: e, from: base.from.slice(0, 2), boards: 3 }; }
    if (n >= TOWERS && !out.engines.includes('belfry')) { const e = out.engines, i = Math.max(e.lastIndexOf('catapult'), e.lastIndexOf('ballista')); if (i < 0) e.push('belfry'); else e[i] = 'belfry'; }
    if (n >= RAMS.must && p !== 'mine' && !out.engines.includes('ram')) { const e = out.engines, i = e.lastIndexOf('catapult'); if (i < 1) e.unshift('ram'); else { e.splice(i, 1); e.unshift('ram'); } }
    if (n >= RAMS.pair && p !== 'mine' && out.engines.filter(k => k === 'ram').length < 2 && out.engines.length < ENDLESS.machines) out.engines.splice(2, 0, 'ram');
    if (n >= WATCH.from && out.engines.some(k => k === 'catapult' || k === 'trebuchet')) { const want = n < WATCH.two ? 4 : 5; for (let k = out.men.filter(c => c === 'p').length; k < want; k++) { const at = out.men.lastIndexOf('s'); if (at < 0) break; out.men[at] = 'p'; } }
    out.armor = base.armor; out.men = [...out.men].join(''); armies.set(key, out); return out;
  }
  // ---- приступы. Дальние волны бьют несколько раз подряд: прежний приступ выдохся, по дороге подходит следующий. Награда одна, в конце
  // two, three: с какой волны их два и три; more: сколько людей приводит каждый следующий против первого; over: во сколько раз врага за весь бой больше, чем защитников,
  // step: насколько это растёт с волной, top: предел; spent: какая доля приступа должна остаться, чтобы пошёл новый; wait: и не позже чем через столько секунд;
  // pause: сколько секунд от сигнала до первых людей; field: столько врагов на поле самое большее; tools: машин в подкреплении; pay: прибавка к награде за каждый лишний приступ
  const RAIDS = { two: 8, three: 12, more: .45, over: 1.1, step: .08, top: 1.8, spent: .3, wait: 200, pause: 7, gap: 2.8, cart: 8, field: 220, tools: 3, pay: .25, bodies: 170 };
  // с волны from приступы идут всё плотнее, к волне full почти без паузы: новый выходит, пока прежний ещё дерётся
  const TIDE = { from: 14, full: 24, spent: .8, wait: 55, pause: 3, gap: 1.5 }, tide = () => wave < TIDE.from ? 0 : clamp((wave - TIDE.from + 3) / (TIDE.full - TIDE.from + 3), 0, 1), flow = k => RAIDS[k] + (TIDE[k] - RAIDS[k]) * tide();
  let bout = 1, bouts = 1, boutAt = 0, waves_ = [], column = [], brought = 0, stripped = 0;
  const raidsOf = n => n < RAIDS.two ? 1 : n < RAIDS.three ? 2 : 3;
  // перед боем: сколько всего придёт. Чем больше войско игрока, тем больше и врага, но не меньше, чем положено волне
  function summon() {
    bout = 1; boutAt = 0; witAt = 0; spoil_ = 0; column = []; stripped = 0; waves_ = []; bouts = wave ? raidsOf(wave) : 1; spoilt = 0; grief = false; brought = men.filter(m => m.team && !m.court).length; if (bouts < 2) return;
    const F = army(), ours = men.filter(m => !m.team).length, k = clamp(RAIDS.over + (wave - RAIDS.two) * RAIDS.step, RAIDS.over, RAIDS.top), base = F.men.length, all = Math.max(base * RAIDS.more * (bouts - 1), ours * k / RULES.men - base), each = clamp(Math.round(all / (bouts - 1)), 4, ENDLESS.most);
    const good = [...F.men].sort((a, b) => 'kcshpxa'.indexOf(a) - 'kcshpxa'.indexOf(b)); for (let t = 2; t <= bouts; t++) waves_.push(Array.from({ length: each }, (_, i) => t === bouts && i % 3 === 0 ? good[(i / 3 | 0) % Math.min(good.length, 6)] : F.men[(i * 7 + t * 3) % base]));
  }
  // пора ли звать следующий приступ
  function relay(weary) {
    if (bout >= bouts || column.length) return false; const left = foot.length, next = waves_[bout - 1]; if (!(weary || left <= Math.max(RULES.few, brought * flow('spent')) || clock - boutAt > flow('wait'))) return false;
    const live = men.reduce((n, m) => n + (m.team && !m.dead ? 1 : 0), 0); if (!weary && !tide() && live + next.length * RULES.men > RAIDS.field) return false;
    bout++; boutAt = clock; sought = false; fell = 0; turned = turned.slice(-2); for (const e of Object.values(sides)) e.wide = null; if (!squads.some(q => q.rally)) taken2 = []; stillAt = clock; stillKey = ''; aloneAt = weakAt = -1; brought = left + next.length * RULES.men; events.push({ raid: bout, of: bouts, men: next.join('') });
    const from = FROM(), at = from.map(() => clock + flow('pause')), F = army(), foot_ = next.filter(k => k !== 'h' && k !== 'c'), ride = next.filter(k => k === 'h' || k === 'c'), room = Math.max(0, Math.min(RAIDS.tools, ENDLESS.machines - engines.filter(e => !e.dead).length, engines.filter(e => e.dead).length));
    const carts = F.engines.filter(k => k === 'ram' || k === 'catapult' || k === 'ballista').sort((a, b) => (a === 'ram' ? 0 : 1) - (b === 'ram' ? 0 : 1)).slice(0, room), list = [...foot_.slice(0, 2), ...carts, ...foot_.slice(2), ...ride], ships = crews(foot_.length); let nth = 0;
    list.forEach((k, i) => { const j = i % from.length, cart = k.length > 1; at[j] += cart ? RAIDS.cart * .5 : 0; column.push({ at: at[j], side: from[j], kind: k, cart, ship: ships > 0 && foot_.includes(k) && sails(nth++, ships, foot_.length) }); at[j] += cart ? RAIDS.cart * .5 : flow('gap'); }); column.sort((a, b) => a.at - b.at);
    // старые тела убирают, чтобы игра не тормозила; доспехи с них уже сосчитаны
    const old = men.filter(m => m.team && m.dead).sort((a, b) => a.dead - b.dead), n = old.length - RAIDS.bodies; if (n > 0) { const gone_ = new Set(old.slice(0, n)); for (const m of gone_) stripped += LOOT[m.kind] ? 1 : 0, spoil_ += LOOT[m.kind] || 0; men = men.filter(m => !gone_.has(m)); for (const q of squads) if (q.team) q.men = q.men.filter(m => !gone_.has(m)); squads = squads.filter(q => !q.team || q.men.length); }
    return true;
  }
  let spoil_ = 0, spoilt = 0;      // spoilt: золото за короля врага
  // подходят по дороге колонной: отряд за отрядом, машины между ними
  function arrive() {
    for (let i = 0; i < column.length; i++) {
      const o = column[i]; if (o.at > clock) break; if (!o.cart && wave >= WIT.from) { o.full = men.reduce((n, m) => n + (m.team && !m.dead ? 1 : 0), 0) + RULES.men > RAIDS.field; if (o.full) { for (const p of column) if (!p.cart) p.full = true; o.at = clock + 1; break; } } const e = o.side, X = cx(e.n), Y = cy(e.n), c = Math.cos(e.face), h = Math.sin(e.face);
      if (o.ship) { const b = shores()[0]; if (b) { const q = launch(LETTER[o.kind], e, b), z = scheme && scheme.spot; q.raid = 0; q.start = clock; q.planAt = clock + .2; q.told = -1; q.van = null; if (z && scheme.p === 'thrust') q.zone = [...z, 1.4]; for (const m of q.men) { m.hp *= army().armor || 1; m.rocks = ROCK.count; m.load = true; } column.splice(i--, 1); continue; } o.tries = (o.tries || 0) + 1; if (o.tries < 25) { o.at = clock + 1; continue; } }
      if (o.cart) { const t = tool(o.kind, e, X, Y, e.n); const bad = engines.find(q => !q.gone && overlap(t, X, Y, q) > -.8); if (bad) { o.tries = (o.tries || 0) + 1; o.at = clock + 1; if (bad.dead && lost(bad)) clearAway(bad); else if (o.tries > 25) column.splice(i--, 1); continue; } engines.push(t); t.z = groundZ(X, Y); t.rest = Math.min(t.R.rest, 3); crewOf(t); }
      else {
        const kind = LETTER[o.kind], s = []; for (let k = 0; k < RULES.men; k++) { const a = rides(kind) ? 1.7 - Math.floor(k / 5) * 3.4 : .8 - Math.floor(k / 5) * 1.6, b = (k % 5 - 2) * (rides(kind) ? 1.9 : 1.3), x = X + c * a - h * b, y = Y + h * a + c * b, g = cellOf(x, y); s.push(g >= 0 && walk(g, rides(kind) ? 2 : true) ? [x, y, g] : [X + (rnd() - .5) * 2, Y + (rnd() - .5) * 2, e.n]); }
        const q = makeSquad(1, kind, s), z = scheme && scheme.spot; q.camp = e; q.raid = 0; q.start = clock; q.planAt = clock + .2; q.told = -1; q.van = null; if (z && scheme.p === 'thrust') q.zone = [...z, 1.4]; for (const m of q.men) { m.face = m.want = e.face; m.hp *= army().armor || 1; m.rocks = ROCK.count; m.load = true; }
        if (rides(kind)) { const [x, y, n] = pitch(e, glade(e, 2), 11); q.men.forEach((m, k) => { const a = 1.7 - Math.floor(k / 5) * 3.4, b = (k % 5 - 2) * 1.9, u = x + c * a - h * b, v = y + h * a + c * b, g = cellOf(u, v); m.home = g >= 0 && walk(g, 2) ? [u, v, g] : [x, y, n]; }); }      // конница ждёт в стороне от дороги
        if (afoot(q) && wave >= WIT.from) { nest(q); q.rallyAt = clock; }
        if (afoot(q)) outfit(q, X, Y, e.face);
      }
      column.splice(i--, 1);
    }
  }
  // ---- штаб пешего врага. У отряда всегда одно дело (duty). Меняет дело только assign (до боя расставляет muster, дорогу машине поручает staff), а шаг внутри дела (куда лезть, что рубить, что жечь) только setTask.
  // Остальные правила сами отряд не трогают: они предлагают дело, а ради чего можно бросить нынешнее, сказано в LEAVE.
  // special: лагерь короля, диверсанты, внутри башни или лодки, набег, расчистка дороги башне; regroup: отошли и собираются; brace: строй против конницы; post: охрана машины; escort: идут за тараном;
  // work: готовят дорогу машине; wait: ждут пролома; raze: маленький замок; breach: уже внутри или идут в пролом; assault: приступ, к флагу
  const LEAVE = { regroup: 'assault escort wait work', brace: 'assault escort', post: 'assault', escort: 'assault', raze: 'assault', breach: 'assault wait', assault: 'assault regroup brace post escort wait raze breach work' };
  const atWork = q => [road, track, felling].some(o => o && o.q === q);
  function duty(q) {
    if (q.court || q.sly || q.aboard || q.sail || q.raid > 0 || digging(q)) return 'special'; if (q.rally) return 'regroup'; if (q.watch) return q.watch.brace ? 'brace' : q.post_ ? 'post' : 'escort'; if (atWork(q)) return 'work';
    return q.hold ? 'wait' : q.fort || q.task && q.task.sack ? 'raze' : q.van || q.inside ? 'breach' : 'assault';
  }
  // от новых забот, кроме потерь, конницы рядом и пролома, отряд первые CALM секунд отмахивается: иначе мечется между двумя правилами
  const CALM = 5, URGENT = 'regroup brace breach assault', may = (q, to) => LEAVE[to].split(' ').includes(duty(q)) && !(clock - q.dutyAt < CALM && !URGENT.includes(to));
  function setTask(q, t) { for (const [k, s] of claims) if (s === q) claims.delete(k); q.task = t; }
  // шаг окончен или потерял смысл: штаб скоро даст новый
  function replan(q, after = 0) { setTask(q, null); q.planAt = Math.min(q.planAt, clock + after); }
  // drop: что бросают из ноши, after: через сколько секунд выбирают, куда идти, wait: после сбора ждут пролома
  function assign(q, to, { drop = '', after = 0, e = null, f = null, own = false, brief = false, wait = false } = {}) {
    q.dutyAt = clock; setTask(q, null); if (drop && q.board) release(q.board); if (drop === 'all' && q.ladder) release(q.ladder);
    q.rally = q.watch = q.fort = q.van = null; q.own = q.brief = q.post_ = false; q.hold = wait;
    if (to === 'regroup') { nest(q); q.own = own; q.brief = brief; q.rallyAt = clock; }
    else if (to === 'raze') { q.fort = f; q.planAt = clock + after; }
    else if (to === 'breach') { q.van = e; q.planAt = clock + after; }
    else if (to === 'assault') q.planAt = clock + after;
    else { q.watch = e; q.post_ = to === 'post'; q.watchAt = clock; }
  }
  // Управление боем, в одном порядке для всех. Кто выше, тот и прав
  function command() {
    // 1. общие правила: большие потери без толку, значит отходят и меняют место; цель не стоит людей, бросают; стена или ворота открыты, идут туда
    rallying(); recoil(); rethink(); runForts(); if (scheme) unleash();
    // 2. по роду войск: копейщики против конницы и у машин, остальные за тараном; у каждого отряда там своё место. Стрелки: think и linger, конница: scout и ride2
    sentry(); if (clock > (nookAt || 0)) { nookAt = clock + 1; nooks(); }
    // 3. по месту: один отряд за шаг смотрит, где он (под стеной, на стене, во дворе), и выбирает, куда лезть, что рубить или жечь
    for (const q of squads) if (q.team && !rides(q.kind) && clock > q.planAt && !q.aboard && !q.rally && !q.sly && !q.watch && !q.court) {
      q.planAt = clock + 6 + rnd() * 3; const t = q.task, l = t && !t.go && ladders.get(key(t.g, t.t));
      if (l && l.ready < 1 && l.hands || l && l.ready >= 1 && clock < (q.climbAt || 0) + 20 && q.men.some(m => !m.dead && m.node < CELLS && m.over !== key(t.g, t.t))) continue;      // уже ставят лестницу или лезут по ней
      q.climbAt = clock; plan(q); break;
    }
  }
  // ---- дальние волны идут не россыпью. Подошедший приступ собирается у дороги, куда стрелы не долетают, и трогается весь разом: дальние раньше, ближние позже.
  // Захлебнулся (осталось меньше broke, на стенах никого, пролома нет), и впереди ещё приступ: уцелевшие отходят и идут снова вместе с ним. Кому пока нет дела, ждёт не под стеной, а поодаль.
  // from: с какой волны враг так умеет, wait: дольше стольких секунд не собираются, off: ближе стольких метров к стенам без дела не стоят, spread: на сколько секунд разводят выход
  const WIT = { from: 8, wait: 80, broke: .5, least: 45, off: 43, spread: 30 }; let witAt = 0;
  const nest = q => { const l = q.camp.wide || (q.camp.wide = glade(q.camp, true)), [x, y, n] = pitch(q.camp, l, 8), c = Math.cos(q.camp.face), h = Math.sin(q.camp.face); q.rally = { x, y, n, c, h }; };
  function toNest(m, dt, v) {
    const r = m.q.rally, i = m.q.men.indexOf(m), a = .8 - Math.floor(i / 5) * 1.6, b = (i % 5 - 2) * 1.3, x = r.x + r.c * a - r.h * b, y = r.y + r.h * a + r.c * b;
    if (sub(m, x, y) < .5) { m.want = m.q.camp.face; cheer(m, dt); } else if (sub(m, x, y) < 6 && clear(m, x, y)) steer(m, x, y, dt, v); else if (field(r.n, true).dist[m.node] < 1e8) follow(m, field(r.n, true), dt, v); else assign(m.q, 'assault');
  }
  // без дела под стеной не стоят. t.t: стена или ров, у которых отряду пока нечего делать
  const NIGH_SHOT = { archer: 8, xbow: 16 };      // лучники подходят ближе: снизу вверх лук бьёт недалеко
  function linger(m, g, t, dt, v) {
    const L = hyp(m.x - cx(t), m.y - cy(t)), far = shoots(m.kind) ? NIGH_SHOT[m.kind] : WIT.off; if (L > far) follow(m, field(g, true), dt, v); else if (far > 20 && L < far - 7 && m.q.camp && field(m.q.camp.n, true).dist[m.node] < 1e8) follow(m, field(m.q.camp.n, true), dt, v); else m.want = Math.atan2(cy(t) - m.y, cx(t) - m.x);
  }
  function rallying() {
    if (clock < witAt || wave < WIT.from) return; witAt = clock + 1; const X = cx(keep) + 2, Y = cy(keep) + 2, alive_ = q => q.men.some(m => !m.dead), all = squads.filter(q => q.team && afoot(q) && alive_(q)), l = all.filter(q => q.rally && !q.own);
    if (l.length) {
      stillAt = clock; const full = column.every(o => o.cart || o.full), lead = q => q.men.find(m => !m.dead), there = l.every(q => { const m = lead(q); return hyp(m.x - q.rally.x, m.y - q.rally.y) < 9; });
      if (full && there && (l.length > 3 || !column.length) || clock - l[0].rallyAt > (l[0].brief ? TURN.wait : WIT.wait)) { const T = l.map(q => { const m = lead(q); return hyp(m.x - X, m.y - Y) / STAT[q.kind].speed; }), last = Math.max(...T); l.forEach((q, i) => { assign(q, 'assault', { after: .2 + i * .1, wait: q.hold }); q.start = clock + Math.min(WIT.spread, last - T[i]) + i % 3 * .6; for (const m of q.men) m.load = true; }); events.push({ surge: true }); }
      return;
    }
    const left = foot.length; if (bout >= bouts || column.length || clock - boutAt < WIT.least || left > brought * WIT.broke || scheme && !scheme.free && all.some(q => q.hold)) return;
    if (foot.some(m => m.node >= CELLS || m.leg) || decks || C.cells.some((k, c) => 'wtg'.includes(k) && C.ruin(c))) return;
    taken2 = []; for (const q of all) if (!q.aboard) assign(q, 'regroup', { drop: 'all' }); relay(true);
  }
  // Полегла рота (dead человек) в одном месте и без успеха: стена, под которой она легла, до конца боя в немилости, и те, кто туда шёл, выбирают другое место.
  // Полегло ещё больше (much): уцелевшие отходят, собираются и бьют с другой стороны, а если другой нет, ждут пролома от машин. Успех: пролом, открытые ворота, бой наверху.
  // span: за сколько секунд считают павших, area: на скольких метрах, rest: сколько секунд между переменами, marks: сколько мест запоминают, times: сколько раз за бой отходят, wait: сбор не дольше, price: насколько не хотят туда
  const TURN = { from: 5, back: 8, span: 25, area: 11, dead: 10, much: 18, part: .16, rest: [18, 50], marks: 4, times: 2, left: .3, wait: 40, price: 45, near: 15 }; let turnAt = 0, fell = 0, turned = [], recoilAt = 0, nookAt = 0;
  function rethink() {
    if (clock < turnAt || wave < TURN.from || keep < 0) return; turnAt = clock + 1; if (inroad() || foot.filter(m => m.node >= CELLS).length > 4 || scheme && ruins() > scheme.holes) return;
    const l = men.filter(m => m.team && m.dead && !m.learnt && clock - m.dead < TURN.span && !rides(m.kind) && !m.court && !m.q.sly && m.node < CELLS); if (l.length < TURN.dead) return;
    let bad = []; for (const a of l) { const c = l.filter(b => sub(a, b.x, b.y) < TURN.area); if (c.length > bad.length) bad = c; } if (bad.length < TURN.dead) return;
    const x = bad.reduce((n, m) => n + m.x, 0) / bad.length, y = bad.reduce((n, m) => n + m.y, 0) / bad.length, X = cx(keep) + 2, Y = cy(keep) + 2, a = Math.atan2(y - Y, x - X), far = (t, u, v) => hyp(t[0] - u, t[1] - v), wall = plots('wtg').map(c => [cx(own(c)), cy(own(c))]).sort((p, q) => far(p, x, y) - far(q, x, y))[0], spot = wall && far(wall, x, y) < 35 ? wall : [x, y];
    const fresh_ = turned.every(t => far(t, ...spot) > TURN.near * .6), flee_ = wave >= TURN.back && fell < TURN.times && bad.length >= Math.max(TURN.much, brought * TURN.part) && foot.length > Math.max(25, brought * TURN.left); if (!flee_ && !fresh_) return;
    if (fresh_ && turned.length < TURN.marks) turned.push(spot); for (const m of flee_ ? l : bad) m.learnt = true; turnAt = clock + TURN.rest[+flee_];
    const go = squads.filter(q => q.team && afoot(q) && alive(q) && may(q, 'regroup') && !q.men.some(m => !m.dead && (m.leg || m.node >= CELLS)));
    if (!flee_) { for (const q of go) if (q.zone && far(q.zone, ...spot) < TURN.near) q.zone = null; const l = go.filter(q => !q.hold && q.task && (q.task.t >= 0 ? q.task.t : q.task.w) >= 0 && far([cx(q.task.t >= 0 ? q.task.t : q.task.w), cy(q.task.t >= 0 ? q.task.t : q.task.w)], ...spot) < TURN.near); l.forEach((q, i) => replan(q, i * .1)); if (l.length) events.push({ turn: true }); return; }
    fell++; let z = null; for (const k of [3.14, 2, -2]) { z = softSpot(X + Math.cos(a + k) * 60, Y + Math.sin(a + k) * 60, spot); if (z && turned.every(t => far(t, ...z) > 22)) break; z = null; }
    const guns = !z && engines.some(e => !e.dead && (e.kind === 'catapult' || e.kind === 'trebuchet')); if (scheme && guns) { scheme.p = 'siege'; scheme.free = false; }
    taken2 = []; for (const q of go) { q.zone = z && [...z, 1]; assign(q, 'regroup', { drop: 'all', brief: true, wait: guns }); } events.push({ turn: true, back: true });
  }
  // Отряд под стеной теряет людей, а войти некуда: сам уходит из-под стрел, держа свою лестницу, сходится с такими же остатками и пробует в другом месте. Кто-то из своих уже внутри или на стене: не отходит. Открытые ворота сами по себе не успех: под ними ложатся так же.
  // dead: сколько павших за span секунд, part: и какая доля отряда, near: ближе стольких метров к стене, times: сколько раз за бой, rest: сколько стоит в сборе, wait: не дольше, full: до скольких пополняется, hold: столько своих внутри или на стене, и это уже успех
  const inroad = () => { const out = outside(); return capture > 0 || decks > 0 || foot.filter(m => m.node >= CELLS || !out[m.node] && kinds[m.node] !== 'o').length >= RECOIL.hold; };
  const RECOIL = { from: 3, dead: 4, part: .4, span: 60, near: 45, times: 2, rest: 6, wait: 50, full: 10, hold: 8 };
  function recoil() {
    if (wave < RECOIL.from || keep < 0 || clock < recoilAt) return; recoilAt = clock + .5; const open_ = inroad();
    for (const q of squads) {
      if (!q.team || !afoot(q)) continue; const on = q.men.filter(m => !m.dead), lead = on[0]; if (!lead) continue;
      if (q.rally) {
        if (!q.own) continue; if (sub(lead, q.rally.x, q.rally.y) > 9) q.restAt = clock + RECOIL.rest; if (!open_ && clock < q.restAt && clock < q.rallyAt + RECOIL.wait) continue;
        if (on.length < 6) for (const o of squads) if (o !== q && o.own && o.rally && o.kind === q.kind && !o.sail && o.camp === q.camp && on.length + alive(o) <= RECOIL.full) { const l = o.men.filter(m => !m.dead); if (!l.length || sub(l[0], q.rally.x, q.rally.y) > 16) continue; if (o.ladder && !q.ladder) { const e = o.ladder; release(e); e.q = q; q.ladder = e; } else if (o.ladder) release(o.ladder); o.men = o.men.filter(m => m.dead); for (const m of l) { m.q = q; q.men.push(m); } q.fled = Math.max(q.fled, o.fled); break; }
        assign(q, 'assault', { wait: q.hold }); for (const m of q.men) m.load = true; continue;
      }
      if (open_ || q.fled >= RECOIL.times || !may(q, 'regroup') || !q.camp || lead.node < CELLS && vacant.some(f => f.regs.has(f.id[lead.node]))) continue;      // во дворе маленького замка или по дороге туда: не отходит
      const lost = q.men.filter(m => m.dead && m.dead > Math.max(clock - RECOIL.span, q.backAt || 0)).length; if (lost < RECOIL.dead || lost < (lost + on.length) * RECOIL.part || on.some(m => m.leg || m.node >= CELLS)) continue;
      const wall = plots('wtg').reduce((d, c) => Math.min(d, hyp(cx(own(c)) - lead.x, cy(own(c)) - lead.y)), 1e9); if (wall > RECOIL.near) continue;
      if (squads.every(o => !o.fled)) events.push({ turn: true, squad: true }); q.shun = [lead.x, lead.y]; q.zone = null; assign(q, 'regroup', { drop: 'board', own: true, wait: q.hold }); q.fled = (q.fled || 0) + 1; q.restAt = clock + RECOIL.rest; q.backAt = clock;
    }
  }
  // место, куда отряд тянет план: чем дальше оттуда, тем неохотнее туда лезут
  const tug = (q, x, y, bare) => (q.shun && hyp(x - q.shun[0], y - q.shun[1]) < TURN.near ? TURN.price : 0) + (q.team ? turned.reduce((n, t) => n + (hyp(x - t[0], y - t[1]) < TURN.near ? TURN.price : 0), 0) : 0) + (bare ? 0 : (q.prize && free_(king) ? Math.min(20, hyp(x - king.x, y - king.y) * .5) : 0) + (q.zone ? Math.max(0, hyp(x - q.zone[0], y - q.zone[1]) - 7) * q.zone[2] : 0));
  // слабое место со стороны (x, y): ворота, если они там есть, иначе ближняя стена без башен рядом и с малой охраной
  function softSpot(x, y, away) {
    let best = null, d = 1e9; const X = cx(keep) + 2, Y = cy(keep) + 2, a = Math.atan2(y - Y, x - X); const on = men.filter(m => !m.team && !m.dead && m.node >= CELLS);
    for (const c of aims('wg')) { const g = own(c), u = cx(g), v = cy(g), w = Math.atan2(v - Y, u - X) - a, off = Math.abs(Math.atan2(Math.sin(w), Math.cos(w))); if (off > 1.3 || !DIR.some(o => { const n = near(g, o); return n >= 0 && !TOP[kinds[n]] && hyp(cx(n) - X, cy(n) - Y) > hyp(u - X, v - Y); })) continue; let q = hyp(u - x, v - y) * .6 + off * 9 - (kinds[g] === 'g' ? 9 : 0) + (C.high(c) ? 8 : 0) + (C.talus(c) ? 4 : 0) + rnd() * 5; for (const m of on) if (hyp(m.x - u, m.y - v) < 9) q += .8; if (away && hyp(u - away[0], v - away[1]) < 26) q += 40; if (q < d) { d = q; best = [u, v]; } }
    return best;
  }
  // перед самым боем, замок уже достроен: кому куда и когда
  function muster(foes) {
    scheme = null; for (const q of foes) { q.zone = null; q.hold = false; } const p = mind.now; if (!wave || !p || keep < 0) return; const F = army(), P = PLANS[p], from = FROM(), foot = foes.filter(q => !q.raid && !q.sly && !q.court), X = cx(keep) + 2, Y = cy(keep) + 2, S = scheme = { p, holes: 0, free: false, spot: null }; if (!from.length) return;
    if (p === 'siege') for (const q of foot) if (!rides(q.kind)) q.hold = true;
    if (p === 'storm') { const walls = aims('wtg').map(c => [cx(own(c)), cy(own(c))]), n = foot.filter(q => !rides(q.kind)).length; let i = 0; for (const q of [...foot].sort((a, b) => Math.atan2(a.men[0].y - Y, a.men[0].x - X) - Math.atan2(b.men[0].y - Y, b.men[0].x - X))) { if (rides(q.kind)) continue; const w = i++ / n * 6.283 - 3.14; let z = null, d = 1e9; for (const [x, y] of walls) { const a = Math.atan2(y - Y, x - X) - w, o = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) * 30 - hyp(x - X, y - Y) * .2; if (o < d) { d = o; z = [x, y, .8]; } } q.zone = z; } }
    if (p === 'thrust') { S.spot = softSpot(from[0].x, from[0].y); if (S.spot) for (const q of foot) q.zone = [...S.spot, 1.4]; }
    if (p === 'feint' && from.length > 1) { const a = softSpot(from[0].x, from[0].y), b = softSpot(from[1].x, from[1].y, a); S.spot = a; for (const q of foot) { const loud = q.camp === from[0], z = loud ? a : b; if (z) q.zone = [...z, 1.3]; if (!loud) q.start += P.late; } }
    if (p === 'mine') { const e = engines.find(e => e.kind === 'sow'); if (!e) return; const a = aimSow(e); if (!a) return; S.spot = null; const z = softSpot(2 * X - cx(a.t), 2 * Y - cy(a.t), [cx(a.t), cy(a.t)]), walk = foot.filter(q => !rides(q.kind)); walk.forEach((q, i) => { if (i < walk.length * .55) q.hold = true; else if (z) q.zone = [...z, .7]; }); }
    // едет осадная башня: в прорыве за ней идут все, в штурме два отряда, остальные лезут по лестницам
    if ((p === 'storm' || p === 'thrust') && engines.some(e => e.kind === 'belfry' && aimBelfry(e, true))) { const e = engines.find(e => e.kind === 'belfry'), far = q => hyp(q.men[0].x - e.x, q.men[0].y - e.y), l = foot.filter(q => !rides(q.kind) && (p === 'thrust' || !shoots(q.kind))).sort((a, b) => far(a) - far(b)); for (const q of l.slice(0, p === 'thrust' ? 3 : 2)) { q.hold = true; if (p === 'storm') q.zone = null; } }
    S.holes = ruins(); S.gates = gaping();
  }
  const gaping = () => C.cells.reduce((q, k, c) => q + (k === 'g' && (openGate(c) || C.ruin(c)) && !idle.has(own(c)) ? 1 : 0), 0);
  const ruins = () => C.cells.reduce((q, k, c) => q + ('wt'.includes(k) && C.ruin(c) && !idle.has(own(c)) ? 1 : 0), 0);
  // те, кто ждёт пролома, идут, когда он есть, когда ломать больше некому или когда ждать надоело
  function unleash() {
    const S = scheme; if (!S || S.free || !squads.some(q => q.hold)) return; const tools = engines.filter(e => !e.dead && (S.p === 'mine' ? e.kind === 'sow' : S.p === 'storm' || S.p === 'thrust' ? e.kind === 'belfry' || S.p === 'thrust' && e.kind === 'ram' : e.kind === 'catapult' || e.kind === 'trebuchet' || e.kind === 'ram')), hole = ruins() > S.holes || decks > 0 || gaping() > S.gates;
    if (!hole && tools.length && clock < PLANS[S.p].hold) { for (const q of squads) if (q.hold) q.start = clock + 1; stillAt = clock; return; }
    S.free = true; S.t = clock; squads.filter(q => q.hold).forEach((q, i) => { if (duty(q) === 'wait') assign(q, 'assault', { after: i * .07 }); else q.hold = false; q.start = clock + 1 + i * .4; }); events.push({ surge: true });
  }
  let sides = {}; // под самыми стенами враг не собирается: если вход ближе NIGH метров к замку, приходит с других сторон
  const NIGH = 42; let shy = new Set(); const FROM = () => { const l = (wave ? army().from : RULES.from).split('').map(k => sides[k]).filter(Boolean); if (!shy.size) return l; const a = l.filter(e => !shy.has(e)); if (a.length) return a; const b = Object.values(sides).filter(e => !shy.has(e)); return b.length ? b.slice(0, 1) : l; };
  const shun = () => { shy = new Set(Object.values(sides).filter(e => walls.some(g => hyp(cx(g) - e.x, cy(g) - e.y) < NIGH))); };
  // где в поле встаёт катапульта: перед каждым боем, и при повторе волны, в новом месте. fought: сколько боёв уже было
  // места чередуются: то с одной стороны поля, то с другой
  let fought = 0;
  let wave = 0;                           // 0: волны не заданы, враг из RULES.enemy и RULES.engines (так удобно проверкам)
  const RULES = {
    showSide: true,                       // враг стоит на виду ещё до боя
    seekWeak: 1,                          // 1: враг лезет, где меньше защитников; 0: просто где ближе
    from: 'W',                            // откуда он приходит, если волны не заданы
    enemy: ['sword', 'spear', 'sword', 'archer', 'spear', 'sword', 'archer', 'spear', 'sword', 'horse'],
    riders: { look: 1.2, row: 14, spear: 8 },     // конница врага: где ждёт, как часто ищет добычу, насколько неохотно идёт на строй и на копейщиков (метры)
    men: 10,
    mortal: true,                         // павшие в выигранном бою не возвращаются, замену нанимают за золото
    price: { archer: 60, sword: 50, spear: 40, horse: 100, xbow: 70, knight: 100, heavy: 160 },
    // машины врага. hit: урон постройке за удар, rest: секунд между ударами, arrow и blade: какая доля урона от стрел и мечей проходит
    // катапульта: tower: какую долю урона получают башни и ворота, knock: как часто камень сбивает стоящих наверху, wound: сколько здоровья отнимает
    engines: {
      ram: { hp: 1100, speed: 1.15, hit: 26, rest: 3.2, arrow: .08, blade: .3, crew: 6 },
      // навес на колёсах, под ним роют подкоп. dig: метров в секунду, set: сколько секунд ставят, prop: сколько горит крепь перед обвалом, cells: с какого расстояния роют
      // осадная башня: катят солдаты, внутри едет отряд. first и then: сколько секунд горит первый раз (сырые шкуры) и потом, torch: как часто удар вылазки поджигает, reach: до стены какой высоты достаёт, deck: высота мостика, tall во сколько раз башня выше обычной: её строят под стену, fit: на сколько можно ошибиться, off: где встаёт от середины стены, down: сколько опускают мостик, up: сколько лезут наверх, cover: доля стрел, которая достаёт тех, кто идёт за башней, gap: через сколько выходит следующий, steep: подъём на клетку, load: сколько ждёт своих, shy: насколько неохотно по ней стреляют лучники
      belfry: { hp: 700, speed: 1, arrow: .03, blade: .4, crew: 8, size: [2.6, 2.4], first: 8, then: 16, torch: .05, reach: [4.3, 8.1], bold: [11.4, 1.9], fit: .8, deck: 5.65, off: [1.2, 5.1], down: 3.5, up: 2, gap: .45, cover: .2, steep: 1.3, load: 12, shy: 30, kill: .25, fall: .5 },
      sow: { hp: 420, speed: .95, arrow: .12, blade: .5, crew: 6, dig: .3, set: 6, prop: 12, cells: [5, 6, 7], talus: .6 },
      catapult: { hp: 400, speed: .9, hit: 45, rest: 9, range: 44, miss: .2, tower: .5, knock: .35, wound: 40, arrow: .2, blade: .35, crew: 3 },
      // большой арбалет сбивает людей со стен, самим стенам не вредит. near: ближе не стреляет, seek: на каком расстоянии от людей на стене встаёт
      ballista: { hp: 260, speed: 1, hit: 100, rest: 16, through: 2, range: 36, seek: 31, near: 8, arrow: .2, blade: .5, crew: 3, size: [1.8, 1.4] },
      // требушет собран на месте и не ездит: ставят его там, откуда он достаёт до стен, бьёт сильнее катапульты и очень редко
      trebuchet: { hp: 380, speed: 0, hit: 95, rest: 38, first: 24, range: 80, stand: 42, near: 20, miss: .3, tower: .5, arrow: .1, blade: .35, crew: 5, size: [3.4, 2.4], wide: [2.4, 1.6] }
    },
    get big() { return BIG; }, get bolt() { return BOLT; }, get topple() { return TOPPLE; }, get rock() { return ROCK; }, get tower() { return TOWER; }, get gate() { return GATE; }, get ditch() { return DITCH; }, get tar() { return TAR; }, get horse() { return HORSE; }, get heavy() { return HEAVY; }, get armor() { return ARMOR; }, get last() { return LAST; }, get aid() { return AID; }, get xbow() { return XBOW; }, get treb() { return TREB; }, get shell() { return SHELL; }, get melee() { return MELEE; }, get row() { return ROW; },
    few: 5,                               // если пехоты и лучников у врага осталось не больше, он бежит
    fall: .5                              // какую долю здоровья теряют те, кто стоял на рухнувшей стене
  };
  const KINDS = ['archer', 'sword', 'spear', 'horse', 'xbow', 'knight', 'heavy', 'king'], shoots = k => k === 'archer' || k === 'xbow', rides = k => k === 'horse' || k === 'heavy';      // порядок не менять: по нему отряды хранятся в сохранении
  const STAT = {
    archer: { hp: 60, hit: 14, rest: 1.2, reach: 1.5, speed: 2 },
    sword: { hp: 110, hit: 30, rest: 1.1, reach: 1.6, speed: 2 },
    spear: { hp: 90, hit: 25, rest: 1.25, reach: 2.3, speed: 1.95 },
    horse: { hp: 150, hit: 40, rest: 1.2, reach: 2.3, speed: 5 },
    xbow: { hp: 65, hit: 14, rest: 1.2, reach: 1.5, speed: 1.9 },
    knight: { hp: 170, hit: 40, rest: 1.2, reach: 1.7, speed: 1.55 },
    heavy: { hp: 210, hit: 50, rest: 1.3, reach: 2.4, speed: 4.6 },
    king: { hp: 420, hit: 46, rest: 1.1, reach: 1.8, speed: 1.9 }
  };
  // опыт отряда игрока: за выигранную волну +1. from: сколько волн нужно, hit: сила удара и меткость, hp: стойкость
  const RANK = [{ from: 0, hit: 1, hp: 1 }, { from: 2, hit: 1.12, hp: 1.15 }, { from: 5, hit: 1.25, hp: 1.3 }], TOP_XP = 6;
  // страх: новички, потеряв долю loss, могут отбежать к башне с флагом на away секунд. near: рядом с ветеранами (метры) бегут реже
  const FEAR = { loss: .5, chance: .6, calm: .2, near: 10, away: 14 };
  // король. guards: сколько с ним телохранителей (первый несёт знамя); r: круг храбрости в метрах, в нём все дерутся как ветераны и никто не бежит; one: больше такой доли здоровья за один удар не теряет;
  // near и many: в плен берут, когда рядом столько врагов; hands: сколько ведут пленного, walk: с какой скоростью, back: с какой долей здоровья отбит; see: с какого расстояния враг его замечает, часть войска, что идёт на него, и не больше top отрядов;
  // flee: сколько секунд бегут, когда его не стало; hit, loss и chance: насколько после гибели слабее удар и пугливее люди; pay: доля награды, out: сколько волн без короля; price: выкуп, доля награды за волну
  const ROYAL = { guards: 4, r: 16, one: .55, near: 4, many: 2, hands: 6, walk: 1.5, back: .4, see: 60, part: .25, top: 3, flee: 16, hit: .85, loss: .3, chance: .85, pay: .5, out: 2, price: .5 };
  // клич короля, раз за бой: рядом с ним дрогнул или потерял половину отряд, а враг ближе see метров. hit: во сколько раз сильнее бьют в круге, time: сколько секунд
  const CRY = { hit: 1.25, time: 20, see: 30 };
  const rankOf = xp => xp >= RANK[2].from ? 2 : xp >= RANK[1].from ? 1 : 0;
  // конница: vsSpear: урон по копейщикам; engine: урон машинам; bow: какая доля стрел опасна
  // Рассыпанных она топчет на скаку (trample: во сколько раз сильнее обычного удара), о плотный строй останавливается:
  // inRow: её урон по строю, byRow и bySpear: урон от солдат и копейщиков в строю, byLoose: от копейщиков врассыпную
  const HORSE = { trample: 2.6, inRow: .45, byRow: 2.1, bySpear: 3, byLoose: 1.3, vsSpear: .6, engine: 1.8, notice: 14, leash: 22 };
  // строй: солдат в строю, если рядом (ближе near метров) не меньше mates товарищей из его отряда
  const ROW = { near: 2.2, mates: 3 };
  // набег: пока главные силы идут на замок, часть врагов жжёт хозяйство за стенами. work: сколько человеко-секунд поджигать одну постройку, reach: как близко подходят,
  // squads: сколько отрядов пехоты уходит на набег, many: с какого числа отрядов таких два, stops: сколько построек сожжёт один отряд
  const MUSTER = 15;                      // дольше стольких секунд никого не ждут
  // двор. arm: во сколько раз кузница усиливает удар и здоровье войска; heal: какую долю павших поднимает лазарет; horse: насколько конюшня удешевляет конницу; drill: опыт обученных новичков
  // колодец. far: на сколько метров хватает, near: как близко солдаты к огню, hands: сколько тушат, douse: сколько секунд огня снимает за секунду каждый
  // blaze: сколько секунд горит подожжённый дом, burn: сколько прочности в секунду, stone: удар камня требушета; within: как близко постройка, чтобы прорвавшийся отряд свернул её жечь
  const COURT = { arm: 1.06, ore: .06, water: .06, heal: .35, horse: .2, drill: 2, far: 28, near: 10, hands: 5, douse: .9, blaze: 14, burn: 4.5, stone: 45, within: 30, aim: 2 };
  const NEED = kind => kind === 'knight' || kind === 'xbow' ? 'J' : rides(kind) ? 'O' : null, house = k => { const c = C.cells.indexOf(k); return c >= 0 && !C.ruin(c) ? c : -1; }, barred_ = kind => { const k = NEED(kind); return k && house(k) < 0 ? k : null; }, coach = kind => rides(kind) ? 'O' : 'J';
  let forged = 1;                         // во сколько раз кузница усилила войско в этом бою
  const RAID = { work: 60, reach: 5.5, squads: 1, many: 9, stops: 2 };
  // пехота против пехоты. На открытой земле копейщики в строю бьют сильнее (row) и спереди почти неуязвимы (front), сбоку и сзади открыты (flank), врассыпную слабы (loose);
  // в тесноте, то есть на стенах, башнях, ступенях, в воротах и узких проходах, длинное копьё мешает (cramped), а меч хорош (blade)
  const MELEE = { row: 1.6, front: .6, flank: 1.4, loose: .8, cramped: .75, blade: 1.25 };
  // приставную лестницу опрокидывают: сколько защитников нужно у её верха и как близко, за сколько секунд (каждый лезущий добавляет weight),
  // какую долю здоровья теряет упавший, сколько секунд лежит, через сколько лестницу поднимут снова
  const TOPPLE = { men: 3, near: 3.4, time: 2, weight: .15, load: 2, hurt: 1.2, down: 1.6, again: 8, crush: .4 };
  // range: сколько метров по ровному месту, high: сколько метров добавляет каждый метр высоты, не выше top
  const BOW = { range: 13, high: .6, top: 10, hit: 40, rest: 2.2 };
  // арбалет: бьёт вдвое дальше и сильнее лука, но заряжают его в несколько раз дольше. Заряженный стреляет и в упор, в рукопашной не перезарядить (cock: сколько ещё взводить)
  const XBOW = { range: 26, high: .5, hit: 85, rest: 9 }, shotOf = m => m.kind === 'xbow' ? XBOW : BOW;
  // доспех: какая доля урона проходит. bow: стрелы, xbow: болты вблизи и издали (ближе near, дальше far метров), blade: мечи и копья лёгкой пехоты.
  // камни, смола, огонь, большие арбалеты, рыцари и тяжёлая конница бьют в полную силу. У тяжёлой конницы лошадь укрыта хуже всадника
  const ARMOR = { knight: { bow: .2, xbow: [1, .5], blade: .65 }, heavy: { bow: .3, xbow: [1, .7], blade: .75 }, king: { bow: .06, xbow: [.75, .35], blade: .45, mail: .7 }, near: 8, far: 32 };
  // тяжёлая конница: на скаку сбивает и тех, кто стоит плотно, кроме копейщиков; stand: на месте бьёт слабее, soft: и сама уязвимее
  const HEAVY = { stand: .7, soft: 1.3 };
  // башня: range: во сколько раз дальше бьют с неё лучники; flank: насколько сильнее бьют вдоль стены, по лезущим и тем, кто у её подножия не дальше side метров;
  // cover: какая доля стрел врага попадает в тех, кто на башне
  const TOWER = { range: 1.15, flank: 1.6, side: 16, cover: .5 };
  // створки ворот: сколько прочности снимает один удар пехотинца, сколько рубят разом, насколько охотно враг идёт их рубить (больше число, меньше охоты)
  // stone: сколько створкам от камня катапульты
  // поднятый мост: cut: сколько секунд трое стягивают его крюками с берега, crew: сколько солдат враг посылает к нему
  // башня с флагом, последняя оборона. work: сколько человеко-секунд рубить дверь, hands: сколько людей к ней помещается, gap: лестница внутри узкая, входят по одному раз в столько секунд,
  // flag: за сколько секунд снимают флаг, когда наверху не осталось защитников
  let hole = [];                          // стену башни пробили не там, где дверь: через пролом тоже входят
  const LAST = { work: 240, hands: 6, gap: 1.6, flag: 7 }; let oak = 1, entry = false, inAt = 0, doorAt = -99, atDoor = 0, queue = 0;
  // ворота изнутри: враг, попавший в замок, снимает засов. bar, grate, winch: человеко-секунд на засов, решётку и мост, hands: сколько работает разом, few: ради скольких снаружи стоит открывать
  const INNER = { bar: 5, grate: 7, winch: 5, hands: 4, few: 4, men: 2, far: 140 }, unbarred = new Set(), openGate = c => C.opened(c) || unbarred.has(c);
  const GATE = { chop: .4, stone: 50, hands: 6, cost: 45, cut: 8, crew: 14 };
  // ров никто не переходит вброд. fill: насколько враг не любит засыпать клетку рва (больше число, меньше охоты), load: какую часть рва, из 100, засыпает одна ноша,
  // walk: за сколько метров от рва берут следующую ношу, pick: сколько секунд её набирают;
  // boards: сколько отрядов приносят мостики, lay: за сколько секунд его кладут, carry: насколько медленнее с ним идут, plank: охота класть мостик
  // roof: какая доля урона стрелы проходит сквозь мостик, который несут над головой; shy: насколько неохотно лучники целят в тех, кто под ним
  const DITCH = { fill: 60, load: 2.5, walk: 13, pick: 1.5, boards: 2, lay: 3, slide: 1.2, carry: .7, plank: 14, roof: .25, shy: 15 };
  // коридор: враг, у которого стены стоят с двух противоположных сторон, щитом не закроется. hit: во сколько раз сильнее стрелы и камни,
  // ladder: насколько неохотнее враг ставит там лестницу, slow: во сколько раз дольше её поднимает
  const TRAP = { hit: 2.2, ladder: 25, slow: 2 };
  // камни: пехота на стенах сама бросает их в тех, кто прямо под стеной. count: запас на солдата, rest: секунд между бросками, engine: доля урона по машинам
  const ROCK = { near: 4.6, count: 6, rest: 4.5, hit: 45, miss: .25, engine: .3 };
  // смола горит: fire: сколько секунд огонь держится на земле, heat: урон в секунду тем, кто в нём, wood: урон в секунду загоревшемуся тарану, catch: сколько он горит
  // котёл: сколько своих нужно рядом и как близко, сколько врагов внизу считать толпой, на сколько метров достаёт смола, урон людям и тарану
  const TAR = { men: 2, near: 4.6, crowd: 5, reach: 2.8, burn: 80, ram: 130, time: 1.6, fire: 9, heat: 24, wood: 25, catch: 8 };
  // большой арбалет, стрела. speed: метров в секунду, through: сколько человек пробивает, less: какая доля удара остаётся после каждого, deep и wide: как далеко и как близко к полёту стрелы достаёт,
  // cover и teeth: какая доля стрел врага находит тех, кто на башне и за зубцами стены
  // арбалет игрока. range и tower: дальность со стены и с башни, hit: удар по людям, wood: по машинам, men и near: сколько своих нужно рядом и как близко, один заряжает вдвое дольше
  const BOLT = { speed: 42, through: 3, less: .8, deep: 8, wide: .75, spread: .45, cover: .4, teeth: .7 };
  const BIG = { range: 38, tower: 43, close: 5, rest: 6, hit: 130, wood: 40, men: 2, near: 4.6, size: [1.8, 1.4],
    // чем его ломают: chop: сколько человеко-секунд рубить, axes: сколько врагов берётся, reach: с какого расстояния подходят, guard: ближе стоят наши, значит, не до того;
    // stone, shell, fire, bolt: шанс, что попадание камня катапульты, требушета, огня или большой стрелы сломает
    chop: 24, axes: 3, reach: 7, guard: 5, stone: .08, shell: .3, fire: .5, bolt: .08 };
  // требушет игрока и снаряды обеих сторон. near: ближе не стреляет, first: когда первый выстрел, off: разброс в метрах, wood: урон машине камнем, man и area: урон людям и как далеко
  const TREB = { hp: 380, rest: 20, first: 6, range: 80, near: 28, off: 1.8, wood: 170, man: 110, area: 2.6, blade: .35, arrow: .1, crew: 5, chop: 3, crowd: 6, size: [3.4, 2.4], wide: [2.4, 1.6] };
  // огненный снаряд: r и life: пятно и сколько горит, splash: урон людям от вспышки, leaf: урон створкам, rope: какую часть канатов моста пережигает, reach: как далеко загораются мостики, лестницы и ноша
  const SHELL = { r: 2.7, life: 7, splash: 45, leaf: 45, rope: .34, reach: 3.4 };
  // пролом в стене. far: с какого пути бегут к нему ближние отряды, squads: сколько отрядов, calm: враг дальше стольких метров, значит, есть время заваливать дыру,
  // work: сколько человеко-секунд складывать завал, hp: прочность завала (у стены 675), chop: сколько снимает удар пехотинца, hands: сколько рубят разом, cost: охота рубить (больше число, меньше охоты),
  // ram: во сколько раз сильнее обычного бьёт в него таран, torch: шанс, что ударивший подожжёт, burn: сколько прочности в секунду съедает огонь, best: сколько лучших отрядов враг бросает в пролом
  const GAP = { far: 36, squads: 3, calm: 15, work: 170, hp: 170, chop: 1, hands: 5, cost: 40, ram: 1.6, torch: .012, burn: 7, best: 2 };
  // частокол и колья. cost: охота рубить целый частокол (больше число, меньше охоты), chop: сколько снимает удар пехотинца, hands: сколько рубят разом, ram: во сколько раз сильнее обычного бьёт таран,
  // torch: шанс, что ударивший подожжёт, burn: сколько прочности в секунду съедает огонь, fire: сколько секунд горит, slow: какая доля скорости остаётся в кольях, wear: сколько прочности в секунду снимает каждый, кто сквозь них лезет
  const HOUSE = { cost: 45, rubble: 1.6, slow: .55, blind: 25 };      // здание на пути: cost: насколько враг не любит через него идти, rubble и slow: руины проходимы, но медленно, blind: катапульты реже бьют в стену, за которой здание
  let rubble = new Set();
  const GLADE = { cost: 20, hp: 60, near: 5, room: 30 };      // просека: сколько работы в клетке леса, near: ближе скольких метров к стене дорога уже дошла до замка
  const FENCE = { cost: 50, chop: 1, pull: 2.5, hands: 8, ram: 2.4, torch: .015, burn: 7, fire: 13, slow: .4, wear: .5, step: 3 };      // step: насколько пешим дороже идти по кольям: есть проход рядом, идут в него
  // навес на стене. rock: во сколько раз сильнее камень, прямо вниз, miss: промахи, rest: пауза между бросками, spare: расход запаса, cover: какая доля стрел врага находит тех, кто под навесом,
  // down: меткость стрелков по тем, кто у подножия (ближе foot метров), ladder: насколько неохотнее враг ставит там лестницу, slow: во сколько раз дольше, wall: какая доля камня катапульты достаётся стене, burn: горит, прочности в секунду
  const HOARD = { rock: 2, miss: .06, rest: .5, spare: .4, cover: .4, down: 1.4, foot: 9, ladder: 16, slow: 1.7, wall: .6, burn: 9, fire: 12 };
  // решётка: какая доля удара до неё доходит: топора, камня, огня
  const BARS = { chop: .6, stone: .5, fire: .15 };
  let woods = [], alight = new Map();     // woods: клетки частокола и кольев; alight: что деревянное горит, клетка карты -> сколько секунд ещё
  const roofed = n => n >= CELLS && kinds[n - CELLS] === 'w' && C.fit(plot(n)) > 0;
  // высокая стена, скос, калитка. rise: насколько выше обычной, ladder и slow: насколько неохотнее и дольше ставят лестницу, ram: какая доля удара тарана доходит.
  // калитка: see: с какого расстояния её замечают, hp: сколько ударов держит, cost: насколько неохотно её рубят
  const HIGH = { rise: 3, slow: 1.3 }, TALUS = { ram: .5, ladder: 12, slow: 1.8 }, WICKET = { see: 9, hp: 160, cost: 45, near: 22 };
  let wickets = new Map(), wickAt = 0;      // клетка стены -> { g, d: направление внутрь, inn, shut, hp, burn, seen: враг её заметил }
  let gaps = new Map(), gapAt = 0;        // клетка -> { g, d: направление внутрь, inn: клетка за проломом, at: когда пробит, logs: 0..1 сколько сложено, shut: завален, hp, burn }
  const C = Castle, N = C.N, ALL = N * C.H;
  const TOP = { w: 5.2, g: 7.6, o: 7.6, t: 8.5, K: 12.6, k: 12.6 };
  const DIR = [[1, 0], [0, 1], [-1, 0], [0, -1]], AROUND = [...DIR, [1, 1], [-1, 1], [-1, -1], [1, -1]];
  let W = 0, H = 0, CELLS = 0, OX = 0, OY = 0, open = '', groundZ = () => 0, dark = () => 1;
  let engines = [], stones = [], puffs = [], events = [], heard = [];     // машины, летящие камни, пыль, что сломалось с прошлого кадра
  let squads = [], men = [], ladders = new Map(), arrows = [], mode = 'peace', clock = 0, capture = 0, capturers = 0, result = null, stamp = 0, endAt = 0;
  function hyp(a, b, c) { return Math.sqrt(c === undefined ? a * a + b * b : a * a + b * b + c * c); }      // в разы быстрее Math.hypot, а зовут его десятки тысяч раз за кадр
  const rnd = Math.random, clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  // ---- клетки: номер n < CELLS это земля, n + CELLS верх постройки в той же клетке
  let kinds = [], tops = [], slow = [], keep = -1, doors = new Set();
  const cx = n => OX + (n % CELLS % W + .5) * 4, cy = n => OY + (Math.floor(n % CELLS / W) + .5) * 4;
  const cellOf = (x, y) => { const i = Math.floor((x - OX) / 4), j = Math.floor((y - OY) / 4); return i < 0 || j < 0 || i >= W || j >= H ? -1 : j * W + i; };
  const own = c => (Math.floor(c / N) + (C.Y0 - OY) / 4) * W + c % N + (C.X0 - OX) / 4;      // клетка замка -> клетка карты
  const plot = n => { n %= CELLS; const i = n % W - (C.X0 - OX) / 4, j = Math.floor(n / W) - (C.Y0 - OY) / 4; return C.inside(i, j) ? j * N + i : -1; };
  const near = (n, d) => { const g = n % CELLS, i = g % W + d[0], j = Math.floor(g / W) + d[1]; return i < 0 || j < 0 || i >= W || j >= H ? -1 : j * W + i; };
  // ---- подъёмные мосты: у ворот, перед которыми ров в одну клетку. up: 0 опущен, 1 поднят
  let bridges = new Map();
  // planks: переносные мостики, уложенные через ров, клетка -> { d }; gear: мостики и лестницы врага, которые несут или уронили
  let planks = new Map(), gear = [], axe = false, fill = false, dig = false;         // dig: считаем путь так, будто ров можно засыпать
  const bridged = g => bridges.has(g), wet = g => kinds[g] === 'm' && !(bridged(g) && bridges.get(g).up < .15) && !planks.has(g);
  function layBridges() {
    const old = bridges; bridges = new Map();
    C.cells.forEach((k, c) => {
      if (k !== 'g') return; const t = own(c);
      for (const s of C.turn(c) === 1 ? [1, 3] : [0, 2]) { const g = near(t, DIR[s]), b = g < 0 ? -1 : near(g, DIR[s]); if (g < 0 || kinds[g] !== 'm' || b < 0 || !walk(b, false) || kinds[b] === 'm') continue; const o = old.get(g); if (C.ruin(c) && !(o && o.cut)) continue; bridges.set(g, { g, t, d: DIR[s], up: o ? o.up : 0, cut: !!(o && o.cut), rope: o ? o.rope : 0, hands: 0, low: !!o && o.low }); }
    });
  }
  // в бою мост поднят. Его опускают, только когда к нему подошёл отряд, который игрок ведёт через ворота, и враг не у самого моста.
  // Пока свои на мосту или отряд разделён рвом, мост держат опущенным: никто не застревает
  function runBridges(dt, war) {
    for (const b of bridges.values()) {
      if (b.up > .12 && !b.cut) for (const m of men) if (m.dead && !m.sunk && cellOf(m.x, m.y) === b.g) { m.sunk = true; m.land = zb(b.g) - 1.6; }      // тела с поднятого моста падают в ров
      // враг зацепил мост крюками на шестах и стянул его вниз: мост больше не поднимается
      const low = b.up < .15; if (war && low !== b.low) { b.low = low; ladderStamp++; toGoal = null; }     // по опущенному мосту враг может ворваться
      b.pull = b.hands > 0; if (b.hands) { b.rope += dt * Math.min(b.hands, 3) / 3 / GATE.cut; b.hands = 0; } if (b.rope >= 1 || b.hands) { b.hands = 0; if (b.rope >= 1 && !b.cut) { b.cut = true; ladderStamp++; toGoal = null; dust(cx(b.g), cy(b.g), topG(b.t), 8, 1.4); for (const q of squads) if (q.team) q.planAt = Math.min(q.planAt, clock + 2 * rnd()); for (const e of engines) e.look = 0; } }
      if (b.cut) { b.up = Math.max(0, b.up - dt / .6); continue; }
      const x = cx(b.g), y = cy(b.g); let foe = 1e9, mine = false, on = false; b.held = false;
      if (war) { for (const m of men) { if (m.dead || m.hide > 0) continue; const L = hyp(m.x - x, m.y - y); if (m.node === b.g) { on = true; if (!m.team) b.held = true; } if (m.team) foe = Math.min(foe, L); else if (L < 9 && crossing(m, b)) { mine = true; if (L < 5 || m.q.men.some(o => !o.dead && o.march && (o.x - x) * b.d[0] + (o.y - y) * b.d[1] > 0 !== (m.x - x) * b.d[0] + (m.y - y) * b.d[1] > 0)) b.held = true; } } for (const e of engines) if (!e.dead) foe = Math.min(foe, hyp(e.x - x, e.y - y) - 4); }
      if (war && foe > 16 && folk.some(p => p.run && !p.gone && hyp(p.x - x, p.y - y) < 60)) mine = true;      // мост ждёт бегущих крестьян, пока враг далеко
      const raise = war && !b.held && !(mine && foe > 5);
      const up = raise && !on; b.up = clamp(b.up + (up ? dt : -dt) / 1.8, 0, 1);
    }
  }
  // идёт ли солдат через этот мост: по приказу или домой
  function crossing(m, b) { if (m.leg || m.node >= CELLS || !m.march) return false; const f = field(m.home[2], legsOf(m)); for (let n = m.node, i = 0; n >= 0 && i < 5; i++, n = f.next[n]) if (n === b.g) return true; return false; }
  const tall = g => g >= 0 && !!TOP[kinds[g]], trapped = n => n < CELLS && (tall(near(n, DIR[0])) && tall(near(n, DIR[2])) || tall(near(n, DIR[1])) && tall(near(n, DIR[3])));
  const topG = g => groundZ(cx(g), cy(g)) + .3, down = g => bridged(g) && bridges.get(g).cut;
  const isKeep = n => kinds[n % CELLS] === 'K' || kinds[n % CELLS] === 'k';
  // foe: false наши, 0 наша конница (только земля, ворота и мост), true враг, 2 машина на колёсах (ни ров, ни лестницы). r: обломки, по ним проходят все
  // лес: пешие и свои конные проходят, хоть и медленнее, машины и конница врага нет. Дом обходят все, по полю ходят
  let dodge = null;                       // клетки, занятые другими машинами, пока ищем объезд
  const pass = (g, foe) => (open[g] === '0' || open[g] === '3') && !(foe === 2 && (C.wood(plot(g)) && !axe || dodge && dodge.has(g)));
  const walk = (g, foe) => { const k = kinds[g]; return pass(g, foe) && (k === '.' || k === 'r' || k === 'o' || k === 'w' && wickets.has(g) && (foe === false || foe === true && !wickets.get(g).shut) || k === 'm' && (down(g) || foe === 2 && (steep || fill) && dig && !bridged(g) || foe !== 2 && (foe !== true && bridged(g) || foe === true && (dig || bridged(g) && bridges.get(g).up < .15) || foe !== 0 && planks.has(g))) || k === 'H' && dig && foe === true || k === 'i' && dig && (foe === true || foe === 2) || k === 'y' && (dig || foe !== 0 && foe !== 2) || (foe === 0 ? k === 'g' : foe !== 2 && (k === 's' || !foe && k === 'g'))); };
  const side = kind => rides(kind) ? 0 : false, legsOf = m => m.team === 1 ? rides(m.kind) ? 2 : true : side(m.kind), afoot = q => !shoots(q.kind) && !rides(q.kind) && !q.sail && !q.sly && !q.court;
  const zb = g => C.base(plot(g)), topZ = n => tops[n % CELLS];      // zb: высота, на которой стоит постройка
  const headOf = g => { const p = plot(g); return near(g, DIR[C.turn(p)]); };      // стена, к которой ведёт лестница
  const key = (g, t) => g + '|' + t % CELLS;

  const rise = g => kinds[g] === 'w' && C.high(plot(g)) ? HIGH.rise : 0, stairTop = g => 5.2 + rise(g);      // stairTop: на какую высоту стены ведёт лестница
  function setWickets() {
    const old = wickets; wickets = new Map(); if (keep < 0) return;
    C.cells.forEach((k, c) => {
      if (k !== 'w') return; const a = C.wicket(c); if (a < 0) return; const g = own(c), was = old.get(g), X = cx(keep) + 2 - cx(g), Y = cy(keep) + 2 - cy(g), d = a ? [0, Y < 0 ? -1 : 1] : [X < 0 ? -1 : 1, 0];
      wickets.set(g, was && mode === 'battle' ? was : { g, d, inn: near(g, d), shut: true, hp: WICKET.hp, burn: 0, seen: false, wicket: true });
    });
  }
  // враг замечает калитку, только если стоит рядом с ней снаружи или видит вблизи, как из неё выходят
  function runWickets(foes, mine) {
    if (clock < wickAt) return; wickAt = clock + .7;
    for (const o of wickets.values()) if (o.shut && !o.seen) {
      const x = cx(o.g) - o.d[0] * 3, y = cy(o.g) - o.d[1] * 3, used = mine.some(m => m.node < CELLS && hyp(m.x - x, m.y - y) < 3.5), far = used ? WICKET.near : WICKET.see;
      if (!foes.some(e => !(e.hide > 0) && e.node < CELLS && !e.leg && (e.x - cx(o.g)) * o.d[0] + (e.y - cy(o.g)) * o.d[1] < -1 && hyp(e.x - x, e.y - y) < far && rnd() < (used ? .5 : .3))) continue;
      o.seen = true; events.push({ spied: o.g });
    }
  }
  function survey() {                     // замок изменился
    stamp++; kinds = Array(CELLS).fill('.'); keep = -1; doors = new Set(); fields.clear();
    C.cells.forEach((k, c) => { kinds[own(c)] = 'Ff'.includes(k) ? '.' : 'CcLlZzANnVvJjOo'.includes(k) ? C.ruin(C.rootOf(c)) ? 'r' : 'H' : C.ruin(c) ? 'r' : k === 'g' && openGate(c) ? 'o' : k; if (k === 'K') keep = own(c); }); rubble = new Set(); C.cells.forEach((k, c) => { if (kinds[own(c)] === 'r' && 'CcLlZzANnVvJjOo'.includes(k)) rubble.add(own(c)); }); for (const o of gaps.values()) if (o.shut) kinds[o.g] = 'b';
    woods = []; kinds.forEach((k, g) => { if (k === 'i' || k === 'y') woods.push(g); }); tops = kinds.map((k, g) => TOP[k] ? zb(g) + TOP[k] + rise(g) : 0); setWickets(); layBridges(); setPots(); if (keep < 0) return;
    const round = [], left = [];
    for (const n of [keep, keep + 1, keep + W, keep + W + 1]) for (const d of DIR) { const g = near(n, d); if (g < 0 || isKeep(g)) continue; if (walk(g, false)) { round.push(g + '>' + n); if (d[0] < 0) left.push(g + '>' + n); } }
    doors = new Set((left.length ? left : round).concat(hole));        // дверь нарисована слева, другие стороны только если она загорожена
  }
  // цена шага a -> b; 0 если нельзя. foe: враг, climb: можно приставить новую лестницу
  let held = new Set();                   // башни, в которых стоят наши: врагу по верху через них хода нет
  function holdTowers() { const now = new Set(); for (const m of men) if (!m.team && !m.dead && !m.leg && !m.march && m.node >= CELLS && kinds[m.node - CELLS] === 't') now.add(m.node - CELLS); if (now.size !== held.size || [...now].some(g => !held.has(g))) { held = now; ladderStamp++; } }
  // на мост и мостик заходят только с концов, сбоку нельзя
  const along = (g, a, b) => { const p = kinds[g] === 'w' && wickets.get(g), o = p || planks.get(g) || bridges.get(g); if (!o || !p && kinds[g] !== 'm') return true; const i = b % W - a % W, j = Math.floor(b / W) - Math.floor(a / W); return o.d[0] ? !j : !i; };
  const dry = g => down(g) || planks.has(g) || bridged(g) && bridges.get(g).up < .15;      // через ров здесь уже можно пройти
  function step(a, b, foe, climb) { if (rails.size && rails.has(a * CELLS + b)) return 0;
    const ua = a >= CELLS, ub = b >= CELLS, ga = ua ? a - CELLS : a, gb = ub ? b - CELLS : b;
    if (decks && ub && !ua) { const l = ladders.get(key(a, gb)); if (l && l.deck) return foe === true ? 8 : 0; }
    if (steep && Math.abs(groundZ(cx(ga), cy(ga)) - groundZ(cx(gb), cy(gb))) > RULES.engines.belfry.steep * steep * (Math.abs(ga % W - gb % W) && Math.abs(ga - gb) > 1 && Math.abs(ga - gb) !== W ? 1.4 : 1)) return 0;
    if (!ub && !walk(gb, foe) && !isKeep(gb) || !ua && !walk(ga, foe) && !isKeep(ga)) return 0;
    if (foe === 0 && (ua || ub)) return 0;
    if (ga === gb) return isKeep(ga) && (!foe || foe === true && entry) ? 14 : 0;
    const di = Math.abs(ga % W - gb % W), dj = Math.abs(Math.floor(ga / W) - Math.floor(gb / W));
    if (!ua && !ub) {
      if (isKeep(ga) || isKeep(gb)) return foe && !(foe === true && entry) ? 0 : isKeep(ga) && isKeep(gb) ? 4 * (di + dj < 2) : doors.has(ga + '>' + gb) || doors.has(gb + '>' + ga) ? 5 : 0;
      if (!walk(ga, foe) || !walk(gb, foe)) return 0;
      if (!along(ga, ga, gb) || !along(gb, ga, gb)) return 0;
      if (di && dj && !(walk(gb - gb % W + ga % W, foe) && walk(ga - ga % W + gb % W, foe))) return 0;
      if (kinds[ga] === 's' && (headOf(ga) === gb || di && dj) || kinds[gb] === 's' && (headOf(gb) === ga || di && dj)) return 0;
      return (di && dj ? 5.7 : 4) * (1 + (kinds[gb] === 'r' ? rubble.has(gb) ? HOUSE.rubble : .8 : 0) + slow[gb] + (C.wood(plot(gb)) ? .5 : 0) + (axe && foe === 2 && C.wood(plot(gb)) ? GLADE.cost : 0) + (kinds[gb] === 'y' ? foe === true ? FENCE.step : 1.3 : 0) + (foe === true && risky && risky[gb] ? FORT.wary : 0) + (foe && fires.length && fires.some(f => f.node === gb && f.t < f.life) ? 4 : 0)) + (dig && kinds[gb] === 'm' && !dry(gb) ? DITCH.fill * (1 - C.filled(plot(gb))) : 0) + (dig && (kinds[gb] === 'i' || kinds[gb] === 'y' && foe === 2) ? FENCE.cost * (1 - C.wood_(plot(gb))) : 0) + (kinds[gb] === 'H' ? HOUSE.cost : 0);
    }
    if (di + dj !== 1 || foe === 2) return 0;
    if (ua && ub) { if (!TOP[kinds[ga]] || !TOP[kinds[gb]] || isKeep(ga) !== isKeep(gb) || foe && held.has(gb) || Math.abs(zb(ga) - zb(gb)) > 2) return 0; return 4 + Math.abs(topZ(a) - topZ(b)) * 2; }
    if (ua && !ub && isKeep(gb)) return foe === true && entry && doors.has(a + '>' + gb) ? 6 : 0;      // пролом со стены прямо в башню
    const g = ua ? gb : ga, t = ua ? ga : gb;
    if (!TOP[kinds[t]] || isKeep(t)) return 0;
    if (kinds[g] === 's' && headOf(g) === t && (kinds[t] === 'w' || kinds[t] === 't' || kinds[t] === 'g' || kinds[t] === 'o')) return 10;
    if (!foe || !walk(g, true) || !ua && kinds[g] === 'H') return 0;
    const l = ladders.get(key(g, t)); const back = ua && foe === true && outA && outA[g] ? FORT.back : 0;      // со стены обратно в поле, только если другого пути нет
    if (l && l.ready >= 1 && !l.fall) return 12 + back;
    if (ua) return kinds[g] === 'm' ? 0 : back + 26 + (kinds[g] === 'H' ? HOUSE.cost : 0);     // спуститься внутрь: лестницу перекидывают через стену
    const high = topZ(t) - groundZ(cx(g), cy(g)); if (high > 11) return 0;      // такой длинной лестницы нет
    return climb ? 30 + (C.talus(plot(t)) ? TALUS.ladder : 0) + (trapped(g) ? TRAP.ladder : 0) + (high - 5.2) * 5 + (kinds[g] === 'm' ? 8 : 0) + (faced(g, t) ? HOARD.ladder : 0) : 0;
  }
  // смотрит ли навес стены t в сторону клетки g
  const faced = (g, t) => kinds[t] === 'w' && !!(C.fit(plot(t)) >> DIR.findIndex(d => near(t, d) === g) & 1);
  // Куда и почём можно шагнуть из клетки, в бою запоминаем до следующей перемены в замке: иначе каждая заливка считает шаги заново.
  // Только для обычных путей. Когда ищут, где засыпать ров, рубить лес или объехать соседа, всё считается каждый раз
  const roads = new Map(); let roadsAt = '', roadsOf = null;
  const plain = (foe, climb, back) => {
    if (mode === 'peace' || climb || dig || axe || fill || steep || dodge) return null;
    const at = ladderStamp + '|' + stamp + '|' + mode + entry + decks + (keep >= 0); if (at !== roadsAt || roadsOf !== kinds) { roads.clear(); roadsAt = at; roadsOf = kinds; }
    const k = (foe === 2 ? 'w' : foe ? 'f' : foe === 0 ? 'h' : 'o') + (back ? 1 : 0); let l = roads.get(k); if (!l) roads.set(k, l = Array(CELLS * 2).fill(null)); return l;
  };
  function ways(n, foe, back) {
    const l = [], up = n >= CELLS, go = b => { const c = back ? step(b, n, foe, false) : step(n, b, foe, false); if (c) l.push(b, c); };
    if (decks && foe === true) for (const q of ladders.values()) if (q.deck) { if (back ? n === q.t : n === q.g) go(back ? q.g : q.t); }
    for (let k = 0; k < (up ? 4 : 8); k++) { const g = near(n, AROUND[k]); if (g < 0) continue; if (k < 4 || !up) go(g); if (k < 4 && TOP[kinds[g]]) go(g + CELLS); }
    if (isKeep(n)) go(up ? n - CELLS : n + CELLS);
    return l;
  }
  // заливка от клеток from: back = true даёт next, куда идти, чтобы прийти к from
  let outA = null;
  function flood(from, foe, climb, back) {
    outA = foe === true && keep >= 0 && mode !== 'peace' ? cached('out', outside) : null;
    const size = CELLS * 2, dist = new Float64Array(size).fill(1e9), next = new Int32Array(size).fill(-1); let len = 0;
    const push = (d, n) => { let i = len++; while (i) { const p = i - 1 >> 1; if (heapD[p] <= d) break; heapD[i] = heapD[p]; heapN[i] = heapN[p]; i = p; } heapD[i] = d; heapN[i] = n; };
    const known = plain(foe, climb, back); for (const n of from) { dist[n] = 0; push(0, n); }
    while (len) {
      const d = heapD[0], n = heapN[0], x = heapD[--len], xn = heapN[len];
      let i = 0; for (;;) { let c = 2 * i + 1; if (c >= len) break; if (c + 1 < len && heapD[c + 1] < heapD[c]) c++; if (heapD[c] >= x) break; heapD[i] = heapD[c]; heapN[i] = heapN[c]; i = c; } heapD[i] = x; heapN[i] = xn;
      if (d > dist[n]) continue;
      if (known) { const l = known[n] || (known[n] = ways(n, foe, back)); for (let k = 0; k < l.length; k += 2) { const b = l[k], c = d + l[k + 1]; if (c < dist[b] && !(avert && avert[b])) { dist[b] = c; next[b] = n; push(c, b); } } continue; }
      const go = b => { if (dist[b] <= d || avert && avert[b]) return; const c = back ? step(b, n, foe, climb) : step(n, b, foe, climb); if (c && d + c < dist[b]) { dist[b] = d + c; next[b] = n; push(d + c, b); } };
      const up = n >= CELLS;
      if (decks && foe === true) for (const l of ladders.values()) if (l.deck) { if (back ? n === l.t : n === l.g) go(back ? l.g : l.t); }
      for (let k = 0; k < (up ? 4 : 8); k++) { const g = near(n, AROUND[k]); if (g < 0) continue; if (k < 4 || !up) go(g); if (k < 4 && TOP[kinds[g]]) go(g + CELLS); }
      if (isKeep(n)) go(up ? n - CELLS : n + CELLS);
    }
    return { dist, next, aim: new Int32Array(size).fill(-2) };
  }
  let avert = null;                          // клетки, которые этот путь обходит
  const heapD = new Float64Array(40000), heapN = new Int32Array(40000);
  const fields = new Map();
  // пути до прежних перемен больше не нужны; если целей очень много, забываем самый старый путь, а не все сразу
  let fieldsAt = -1; const room = () => { if (fieldsAt !== ladderStamp) { fields.clear(); fieldsAt = ladderStamp; } if (fields.size >= 160) fields.delete(fields.keys().next().value); };
  const field = (goal, foe) => { const k = goal + (foe === 2 ? 'w' : foe ? 'f' : foe === 0 ? 'h' : 'o') + ladderStamp; let f = fields.get(k); if (!f) { room(); fields.set(k, f = flood([goal], foe, false, true)); } return f; };
  let ladderStamp = 0;
  const flagCells = () => { const out = []; for (const n of [keep, keep + 1, keep + W, keep + W + 1]) for (const d of DIR) { const g = near(n, d); if (g < 0 || isKeep(g)) continue; if (walk(g, true)) out.push(g); else if (TOP[kinds[g]]) out.push(g + CELLS); } return out; };
  // враг идёт к двери башни, даже если стена башни ближе: иначе у башни в ряду стен он мечется между стеной и дверью
  const flagField = foe => { const k = 'flag' + foe + ladderStamp; let f = fields.get(k); if (!f) { f = flood(foe ? flagCells() : flagCells().filter(n => n >= CELLS ? foe !== 0 : walk(n, foe)), foe, false, true); if (foe === true && porch().length) { const p = flood(porch(), true, false, true); for (let n = 0; n < f.dist.length; n++) if (p.dist[n] < 1e8) { f.dist[n] = p.dist[n]; f.next[n] = p.next[n]; } } fields.set(k, f); } return f; };

  const cached = (k, make) => { k += ladderStamp; let f = fields.get(k); if (!f) fields.set(k, f = make()); return f; };
  const roofField = foe => cached('roof' + foe, () => flood([keep, keep + 1, keep + W, keep + W + 1].map(n => n + CELLS), foe, false, true));
  const porch = () => [...new Set([...doors].map(k => +k.split('>')[0]))].filter(g => walk(g, true)), porchField = () => cached('porch', () => flood(porch(), true, false, true));
  // кто ждёт своей очереди у башни, не стоит столбом: переминается и потрясает оружием
  function cheer(m, dt) { if (!(m.act > 0) && rnd() < dt * .3) { m.act = .6; m.struck = true; m.bow = false; } }
  function mill(m, r, dt, v) {
    if (clock > (m.millAt || 0)) { m.millAt = clock + 2.5 + rnd() * 4; m.mill = [(rnd() - .5) * 2.6, (rnd() - .5) * 2.6]; }
    const x = cx(keep) + 2, y = cy(keep) + 2, nx = clamp(m.x, x - r, x + r) + (m.mill ? m.mill[0] : 0), ny = clamp(m.y, y - r, y + r) + (m.mill ? m.mill[1] : 0); if (sub(m, nx, ny) > .4 && m.mill) { steer(m, nx, ny, dt, v * .5); if (sub(m, clamp(m.x, x - r, x + r), clamp(m.y, y - r, y + r)) < .4 && rnd() < dt) m.mill = null; }
    m.want = Math.atan2(y - m.y, x - m.x); cheer(m, dt);
  }
  // враг у башни с флагом: рубит дверь, потом входит по одному и дерётся наверху. true: занят этим
  function storm(m, f, dt, s) {
    if (entry && isKeep(m.node)) {
      const r = roofField(true); if (r.dist[m.node] > 0) { follow(m, r, dt, s.speed); return true; }
      steer(m, cx(keep) + 2 + m.side * .8, cy(keep) + 2 + m.back * .6, dt, s.speed); capturers++; return true;
    }
    if (f.dist[m.node] > 6.5 || m.node >= CELLS && f.dist[m.node] > 0) return false;
    const d = entry ? roofField(true) : porchField(), far = d.dist[m.node], hx = cx(keep) + 2, hy = cy(keep) + 2, step = entry ? d.next[m.node] : -1;
    if (entry && step >= 0 && isKeep(step)) { queue++; if (clock > inAt) { inAt = clock + LAST.gap; follow(m, d, dt, s.speed); } else { m.want = Math.atan2(cy(step) - m.y, cx(step) - m.x); cheer(m, dt); } return true; }
    if (!entry && (far === 0 || far > 1e8)) {      // у двери; если к ней не подойти, рубят стену там, куда дошли
      m.want = Math.atan2(hy - m.y, hx - m.x); if (atDoor++ < LAST.hands) { doorAt = clock; oak -= dt * (m.kind === 'knight' ? 1.4 : 1) / LAST.work; if (m.rest <= 0) { m.rest = s.rest * (.9 + rnd() * .3); m.act = .6; m.struck = true; m.bow = false; } }
      if (oak <= 0) { entry = true; if (far > 1e8) { let n = m.node, k; for (let i = 0; i < 4 && n >= 0 && !(k = DIR.map(d => near(n % CELLS, d)).filter(g => g >= 0 && isKeep(g))[0]); i++) n = f.next[n]; if (k !== undefined && n >= 0) { hole = [n + '>' + k]; survey(); } } ladderStamp++; toGoal = null; events.push({ stormed: true }); dust(m.x, m.y, m.z + 1.5, 8, 1.4); }
      const nx = clamp(m.x, hx - 4.6, hx + 4.6), ny = clamp(m.y, hy - 4.6, hy + 4.6); if (sub(m, nx, ny) > .4) steer(m, nx, ny, dt, s.speed * .6); return true;
    }
    if (far < 1e8 && queue < 9) { queue++; follow(m, d, dt, s.speed); return true; }
    const nx = clamp(m.x, hx - 7, hx + 7), ny = clamp(m.y, hy - 7, hy + 7); if (sub(m, nx, ny) > .4) { m.want = Math.atan2(hy - m.y, hx - m.x); steer(m, nx, ny, dt, s.speed); } else mill(m, 5.6, dt, s.speed); return true;
  }
  let inKeep = 0;                         // сколько врагов уже внутри башни
  const alarm = () => clock - doorAt < 3 || inKeep > 0 || capture > .02;

  // можно ли пройти по прямой, не меняя уровня
  function clear(m, x, y) {
    const L = hyp(x - m.x, y - m.y), n = Math.ceil(L / .9), up = m.node >= CELLS, z = up ? topZ(m.node) : 0; let was = -1;
    const ok = g => up ? TOP[kinds[g]] && topZ(g) === z && isKeep(g) === isKeep(m.node) : walk(g, legsOf(m)) && kinds[g] !== 's' && !(kinds[g] === 'm' && (planks.has(g) || !(m.team !== 1 && bridged(g) || dry(g))));
    for (let i = 1; i <= n; i++) {
      const g = cellOf(m.x + (x - m.x) * i / n, m.y + (y - m.y) * i / n); if (g === was) continue; if (g < 0 || !ok(g)) return false;
      const o = was < 0 ? m.node % CELLS : was; was = g; if (o === g) continue; if (!up && rails.size && rails.has(o * CELLS + g)) return false;
      const a = Math.floor(o / W) * W + g % W, b = Math.floor(g / W) * W + o % W; if (a !== o && b !== o && !(ok(a) && ok(b))) return false;      // между двумя рогатками, что сошлись углами, не проскочить
    }
    return true;
  }
  // без приказа отряд не выходит за ворота и на мост: он остаётся с той стороны, где его место
  function inside(m, x, y) {
    if (m.node >= CELLS) return true; const h = m.home[2] % CELLS, n = Math.ceil(hyp(x - m.x, y - m.y) / .9); let gate = -1;
    for (let i = 0; i <= n; i++) {
      const g = cellOf(m.x + (x - m.x) * i / n, m.y + (y - m.y) * i / n); if (g < 0 || g === h) continue; if (kinds[g] === 'm') return false;
      if ('go'.includes(kinds[g]) || wickets.has(g)) { gate = g; continue; } if (gate < 0) continue;
      const a = (wickets.has(gate) ? wickets.get(gate).d[1] : C.turn(plot(gate)) === 1) ? cy : cx; if ((a(g) - a(gate)) * (a(h) - a(gate)) < 0) return false;
    }
    return true;
  }
  function aim(f, n, m) {                    // самая дальняя клетка пути, видная по прямой: идём к ней, а не ступеньками
    if (f.aim[n] !== -2) return f.aim[n];
    let best = f.next[n], c = best; const from = { x: cx(n), y: cy(n), node: n, team: 1 }, rider = m && rides(m.kind) ? { ...from, team: m.team, kind: m.kind } : null;      // коню рогатка не дорога, а пеший через неё пролезет
    for (let k = 0; k < 9 && c >= 0 && c < CELLS && kinds[c] !== 's' && (kinds[c] !== 'm' || down(c)); k++) { if (!clear(from, cx(c), cy(c)) || rider && !clear(rider, cx(c), cy(c))) break; best = c; c = f.next[c]; }
    return f.aim[n] = best;
  }

  // ---- места для отряда
  function spots(n, kind) {
    const x = cx(n), y = cy(n);
    if (n < CELLS && C.treb(plot(n)) >= 0) return [];
    if (rides(kind)) return [[-1, -1], [1, 1], [1, -1], [-1, 1]].map(([a, b]) => [x + a, y + b, n]);
    if (n < CELLS) { const o = []; for (const b of [0, -1.25, 1.25]) for (const a of [0, -1.25, 1.25]) o.push([x + a, y + b, n]); return o; }
    const big = C.cells[plot(n)] && (C.pot(plot(n)) === 2 || C.pot(plot(n)) === 4); if (big) return (kinds[n - CELLS] === 't' ? [[1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]] : [[1.2, -1.2], [-1.2, 1.2]]).map(([a, b]) => [x + a, y + b, n]);      // арбалет занимает середину
    const k = kinds[n - CELLS], q = k === 't' ? [[0, 0], [1, .9], [-1, .9], [1, -.9], [-1, -.9]] : k === 'w' || k === 'g' || k === 'o' ? [[-.75, -.75], [.75, .75], [-.75, .75], [.75, -.75]] : [[-.9, -.9], [.9, .9], [-.9, .9], [.9, -.9]];
    return q.map(([a, b]) => [x + a, y + b, n]);
  }
  // занято только место живого: где защитник погиб, может встать другой
  const taken = skip => { const s = new Set(); for (const q of squads) if (!q.team && q !== skip) for (const m of q.men) if (!m.dead) { const p = m.home; s.add(p[0].toFixed(1) + ',' + p[1].toFixed(1) + (p[2] >= CELLS)); s.add((rides(q.kind) ? 'h' : 'i') + p[2]); } return s; };
  // c: клетка замка, а меньше нуля клетка карты за сеткой: -1 - номер
  // отряд на лестнице: шестеро на ступенях, остальные внизу перед ней. top: стена, куда они поднимутся на место погибших
  const RUN = 4.45, STEPS = [[1.75, .5], [1.75, -.5], [.55, .5], [.55, -.5], [-.65, .5], [-.65, -.5]];
  const slope = (u, h) => (u + 1.95) / RUN * h;
  function onStairs(g, reach, used, kind, need) {
    if (rides(kind)) return { why: T('Конница на лестницу не поднимается') };
    if (reach && !(reach.dist[g] < 1e9)) return { why: T('К этой лестнице не пройти') };
    const d = DIR[C.turn(plot(g))], t = near(g, d), top = t >= 0 && TOP[kinds[t]] && !isKeep(t) ? t + CELLS : -1; if (top < 0) return { why: T('Лестница никуда не ведёт: стены рядом с ней нет') };
    const out = STEPS.slice(0, need).map(([u, v]) => [cx(g) + d[0] * u - d[1] * v, cy(g) + d[1] * u + d[0] * v, g, zb(t) + slope(u, stairTop(t))]);
    if (out.some(p => used.has(p[0].toFixed(1) + ',' + p[1].toFixed(1) + false))) return { why: T('На этой лестнице уже стоит отряд') };
    if (need > out.length) { const all = new Set(used), rest = need - out.length; let f = null; for (const o of [[-d[0], -d[1]], [d[1], d[0]], [-d[1], -d[0]]]) { const b = near(g, o); if (b < 0 || !'.r'.includes(kinds[b]) || !step(g, b, false)) continue; f = placeFor(plot(b) >= 0 ? plot(b) : -1 - b, reach, all, kind, rest); if (!f.why) break; } if (!f || f.why) return { why: T('Перед лестницей нет места для отряда') }; out.push(...f.spots); }
    return { spots: out, node: g, heir: true, top: above(top) };
  }
  // участок стены, до которого по верху можно дойти от клетки top
  function above(top) { const list = [top], seen = new Set(list); for (let i = 0; i < list.length && list.length < 16; i++) for (const d of DIR) { const b = near(list[i], d); if (b < 0) continue; const m = b + CELLS; if (!seen.has(m) && step(list[i], m, false)) { seen.add(m); list.push(m); } } return list; }
  // need: сколько солдат ставим; some: на стену можно встать и не всем, сколько влезет
  function placeFor(c, reach, used = taken(), kind, need = RULES.men, some = false) {
    const g = c < 0 ? -1 - c : own(c), up = !!TOP[kinds[g]], start = up ? g + CELLS : g, seen = new Set([start]), list = [start], out = [];
    if (kinds[g] === 's') return onStairs(g, reach, used, kind, need);
    const mounted = rides(kind), way = side(kind); if (mounted && up) return { why: T('Конница на стены не поднимается') };
    if (mode === 'peace' && !up && c >= 0 && C.site(c)) return { why: C.site(c).replace(T('стройте'), T('встаньте')) };
    if (!up && c >= 0 && C.treb(c) >= 0) return { why: T('Здесь стоит требушет') };
    if (!up && !(walk(g, way) && '.r'.includes(kinds[g]))) return { why: kinds[g] === 'm' ? T('Во рву отряд не поставить') : T('Здесь отряд не поставить') };
    if (reach && !(reach.dist[start] < 1e9)) return { why: up ? mode === 'battle' ? T('Наверх нет пути: рядом нет целой лестницы') : T('Сюда не подняться. Поставьте рядом со стеной лестницу') : mounted ? T('Коннице сюда не проехать: нужны ворота, а через ров мост') : T('Сюда от башни с флагом не пройти') };
    for (let i = 0; i < list.length && list.length < 16 && out.length < need; i++) {
      if (used.has((mounted ? 'i' : 'h') + list[i])) { if (!i) return { why: T('Здесь уже стоит другой отряд') }; } else for (const p of spots(list[i], kind)) if (out.length < need && !used.has(p[0].toFixed(1) + ',' + p[1].toFixed(1) + up)) out.push(p);
      for (const d of DIR) { const b = near(list[i], d); if (b < 0) continue; const m = up ? b + CELLS : b; if (seen.has(m) || c >= 0 && plot(b) < 0 || !step(list[i], m, way) || !up && !'.r'.includes(kinds[b])) continue; seen.add(m); list.push(m); }
    }
    if (out.length < need && !(up && some)) return { why: up ? T('Мало места: отряду из 10 нужно три свободные клетки стены подряд') : T('Здесь уже тесно') };
    return { spots: out, node: start, top: up ? list : null, tight: out.length < need };
  }

  // ---- отряды
  function makeSquad(team, kind, spots) {
    const q = { team, kind, spots, xp: 0, rank: 0, men: [], u: 0, v: 0, ox: 0, oy: 0, task: null, planAt: 0, ladder: null, board: null };
    spots.forEach((p, i) => {
      const s = STAT[kind], m = { q, team, kind, x: p[0], y: p[1], z: 0, node: p[2], home: p, hp: s.hp, dead: 0, fell: 0, leg: null, act: 0, brave: false, bound: false, ward: false, look: null, rest: rnd() * 2, struck: true, foe: null, far: null, think: rnd() * .4,
        face: 0, dir: 0, phase: rnd(), go: 0, side: (i % 5 - 2) * 1.05, back: Math.floor(i / 5) * 1.5, wait: 0, size: (.95 + rnd() * .1) * (kind === 'heavy' ? 1.19 : 1), tone: .86 + rnd() * .26, lit: 1, u: 0, v: 0, d: 0, frame: 0, fast: .94 + rnd() * .12 };
      if (p[3]) m.perch = p; m.z = floor(m); q.men.push(m); men.push(m);
    });
    squads.push(q); return q;
  }
  // ---- король: один, бесплатный, выходит из башни с флагом сам и встаёт туда, куда поставил игрок. Хранится отдельно от войска
  // cell: его место; out: сколько волн его ещё нет после гибели; held: он в плену, и столько стоит выкуп
  let crown = { cell: -1, out: 0, held: 0 }, king = null, gloom = false, fate = '', royalAt = 0, kept = 0, call = null;      // kept: сколько отрядов король удержал от бегства, call: где и когда прозвучал клич
  const royal = () => squads.find(q => q.royal) || null, ours = q => !q.team && !q.royal, crew_ = 1 + ROYAL.guards;
  function throne() {                     // поставить короля, если он есть и ему есть откуда выйти
    if (mode !== 'peace') return; let q = royal(); if (q && (keep < 0 || crown.out || crown.held)) { drop(q); q = null; } king = q ? q.men[0] : null; if (q || keep < 0 || crown.out || crown.held) return;
    const from = crown.cell >= 0 ? crown.cell : C.cells.indexOf('K'), f = settleNear(Math.max(0, from), taken(), 'king', crew_, crown.cell < 0); if (!f) return;
    q = makeSquad(0, 'king', front(f.p.spots.slice(0, crew_))); q.royal = true; q.spots = front(f.p.spots); q.cell = f.c; q.xp = TOP_XP; q.rank = 2;
    q.men.forEach((m, i) => { if (i) { m.kind = 'knight'; if (i === 1) m.look = 'banner'; } else king = m; m.hp = STAT[m.kind].hp * RANK[2].hp; m.face = outward(m); });
  }
  // король стоит с той стороны, что ближе к зрителю: телохранители его не заслоняют
  const front = l => l.slice().sort((a, b) => a[0] + a[1] - b[0] - b[1]);
  const ransomOf = n => Math.max(60, Math.round(reward(n) * ROYAL.price / 10) * 10);
  function ransom() { if (!crown.held) return null; if (C.gold < crown.held) return T`Не хватает ${crown.held - C.gold} золота`; C.pay(crown.held); crown.held = 0; throne(); return null; }
  const free_ = k => k && !k.dead && !k.bound && !(k.hide > 0) && men.includes(k), near_ = (k, R, test) => { let n = 0; for (const m of men) if (!m.dead && !(m.hide > 0) && test(m) && Math.abs(m.z - k.z) < 3 && sub(m, k.x, k.y) < R) n++; return n; };
  // король погиб или схвачен: все, кто был в круге, бегут к башне с флагом, и ветераны тоже
  function panic(k) { for (const q of squads) if (!q.team && !q.back) { const on = q.men.filter(m => !m.dead && m !== k); if (on.length && on.filter(m => sub(m, k.x, k.y) < ROYAL.r).length * 2 >= on.length) flee(q, ROYAL.flee); } for (const m of men) m.brave = false; }
  function seize(k, by) {
    k.bound = true; k.hp = 1; k.act = 0; k.foe = k.far = null; k.march = false; k.serve = 0; fate = 'bound'; events.push({ seized: true }); const q = k.q; q.men = q.men.filter(m => m !== k); by.ward = true; k.by = by.q; hear('cry', k.x, k.y); panic(k);
    q.back = null; if (q.men.some(m => !m.dead)) { q.hunt = null; if (typeof send(q, by.q) === 'string') send(q, plot(k.node % CELLS)); }      // телохранители бросаются отбивать
  }
  function rescue(k) {
    k.bound = false; k.hp = STAT.king.hp * RANK[2].hp * ROYAL.back; for (const m of men) m.ward = false; fate = ''; const q = k.q; q.men.unshift(k); if (!squads.includes(q)) squads.push(q); q.hunt = null; k.home = [k.x, k.y, k.node]; k.perch = null; k.out = undefined; events.push({ freed: true });
    const c = plot(k.node % CELLS); if (c >= 0) { const r = send(q, c); if (typeof r === 'string') for (const m of q.men) if (!m.dead) order(m, m.home); }
  }
  // стоит ли рядом с королём хотя бы половина отряда; до боя тоже, чтобы было видно, кому он поможет
  const bold = q => { const k = mode === 'battle' ? king : royal() && royal().men[0], on = k && !q.royal && free_(k) ? q.men.filter(m => !m.dead) : []; return on.length > 0 && on.filter(m => sub(m, k.x, k.y) < ROYAL.r).length * 2 >= on.length; }, loud = () => !!call && clock - call.at < CRY.time;
  function shout(k, near) { call = { x: k.x, y: k.y, at: clock }; if (!(k.act > 0)) { k.act = .6; k.struck = true; k.bow = false; } for (const q of near) if (q.back) { const c = q.back.c; q.back = null; send(q, c); } events.push({ call: true }); }
  // раз в полсекунды: кто в круге, кто из врагов идёт на короля, кто ведёт пленного
  function runRoyal(live, foes) {
    const k = king; if (!k || fate === 'dead' || fate === 'away') return; const on = free_(k); for (const m of live) m.brave = on && sub(m, k.x, k.y) < ROYAL.r;
    if (k.bound) {
      let n = 0; for (const m of foes) if (m.ward) { if (sub(m, k.x, k.y) > 14) m.ward = false; else n++; }
      if (n < ROYAL.hands) for (const m of foes.filter(m => !m.ward && !(m.hide > 0) && !m.leg && !m.bear && !m.push && !shoots(m.kind) && Math.abs(m.z - k.z) < 3 && sub(m, k.x, k.y) < 9).sort((a, b) => sub(a, k.x, k.y) - sub(b, k.x, k.y))) { if (n++ >= ROYAL.hands) break; m.ward = true; }
      if (!near_(k, 7, m => m.team && !shoots(m.kind)) || !near_(k, 3.5, m => m.ward) && near_(k, 4, m => !m.team && m !== k)) rescue(k); return;
    }
    if (!on) return; if (!call && foes.some(m => !(m.hide > 0) && sub(m, k.x, k.y) < CRY.see)) { const near = squads.filter(q => !q.team && bold(q)); if (near.some(q => q.back || q.men.filter(m => !m.dead).length * 2 <= q.men.length)) shout(k, near); }
    const all = squads.filter(q => q.team && !q.raid && !q.hold && !q.aboard && !shoots(q.kind) && q.men.some(m => !m.dead) && !(road && road.q === q) && !(track && track.q === q) && !(felling && felling.q === q)), way_ = q => { const m = q.men.find(m => !m.dead); return sub(m, k.x, k.y); };
    const top = clamp(Math.round(all.length * ROYAL.part), 1, ROYAL.top), rate = q => (q.kind === 'knight' || q.kind === 'heavy' ? -40 : q.kind === 'horse' ? -30 : 0) + (q.prize ? -12 : 0) + way_(q), pick = all.filter(q => way_(q) < ROYAL.see + (q.prize ? 15 : 0)).sort((a, b) => rate(a) - rate(b)).slice(0, top);
    for (const q of all) { const was = q.prize; q.prize = pick.includes(q); if (q.prize && !was && !q.ladder) q.planAt = Math.min(q.planAt, clock + .3); }
  }
  // отряд, который охотится на короля: идёт прямо к нему, если есть дорога, а если нет, лезет на стену поближе к нему (tug)
  function kingPlan(q, lead) { if (!q.prize || !free_(king) || king.node % CELLS < 0) return false; const f = field(king.node, true); if (!(f.dist[lead.node] < 1e8)) return false; setTask(q, { king: true }); return true; }
  function toKing(m, dt, v) { const k = king, L = sub(m, k.x, k.y); if (L < 1.4 && Math.abs(m.z - k.z) < 2) return; if (L < 9 && Math.abs(m.z - k.z) < 2 && !m.perch && clear(m, k.x, k.y)) { steer(m, k.x, k.y, dt, v); return; } const f = field(k.node, legsOf(m)); if (f.dist[m.node] < 1e8 && m.node !== k.node) follow(m, f, dt, v); else if (m.node === k.node) steer(m, k.x, k.y, dt, v); }
  // конвой держится вокруг пленного, а он идёт к лагерю врага, пока рядом есть кому вести
  function lead_(m, dt, v) { const k = king, i = m.side > 0 ? 1 : -1, c = Math.cos(k.face), s = Math.sin(k.face), x = k.x + c * (m.back - .9) - s * i * 1.1, y = k.y + s * (m.back - .9) + c * i * 1.1; if (sub(m, k.x, k.y) > 4 || m.node >= CELLS) { toKing(m, dt, v * 1.3); return; } if (sub(m, x, y) > .5) steer(m, x, y, dt, Math.min(v, ROYAL.walk * 1.5)); }
  function walkAway(k, dt) {
    k.go = 0; k.act = 0; const s = k.by.camp || FROM()[0]; if (!s || !(s.n >= 0)) return; if (!near_(k, 3.6, m => m.ward && !(m.act > 0))) return;
    if (k.node === s.n || hyp(k.x - cx(s.n), k.y - cy(s.n)) < 7) { fate = 'away'; k.hide = 1e9; men = men.filter(m => m !== k); for (const m of men) m.ward = false; for (const q of squads) if (q.team) { q.prize = false; q.planAt = Math.min(q.planAt, clock + rnd()); } events.push({ away: true }); return; }
    const f = field(s.n, true); if (f.dist[k.node] < 1e8) follow(k, f, dt, ROYAL.walk);
  }
  const skill = m => (m.brave ? RANK[2].hit : RANK[m.q.rank].hit) * (gloom && !m.team ? ROYAL.hit : 1) * (m.brave && loud() ? CRY.hit : 1);
  function school(q, xp) { q.xp = xp; q.rank = rankOf(xp); for (const m of q.men) m.hp = STAT[q.kind].hp * RANK[q.rank].hp; return q; }
  const floor = m => m.perch ? m.perch[3] : m.node >= CELLS ? topZ(m.node) : groundAt(m.x, m.y, m.node);
  const groundAt = (x, y, g) => kinds[g] === 'm' ? wet(g) ? zb(g) - 1.75 : planks.has(g) ? zb(g) + .3 : zb(bridges.get(g).t) + .12 : kinds[g] === 'r' ? zb(g) + .7 * clamp((2 - Math.max(Math.abs(x - cx(g)), Math.abs(y - cy(g)))) / .9, 0, 1) : groundZ(x, y);
  function outward(m) {                   // куда смотреть в покое: наружу от башни с флагом, а на земле в сторону врага
    if (m.node >= CELLS && keep >= 0 && !isKeep(m.node)) { const n = m.node % CELLS, open = DIR.filter(d => { const b = near(n, d); return b < 0 || !TOP[kinds[b]]; }), X = cx(n) - cx(keep) - 2, Y = cy(n) - cy(keep) - 2; if (open.length) { const d = open.sort((a, b) => b[0] * X + b[1] * Y - a[0] * X - a[1] * Y)[0]; return Math.atan2(d[1], d[0]); } }
    const e = threat(m.x, m.y); return Math.atan2(e.y - m.y, e.x - m.x);
  }
  // ближняя из сторон, откуда сейчас ждут врага
  const threat = (x, y) => FROM().reduce((a, b) => !a || hyp(b.x - x, b.y - y) < hyp(a.x - x, a.y - y) ? b : a, null) || { x: x - 1, y };
  const drop = q => { squads = squads.filter(s => s !== q); men = men.filter(m => m.q !== q); };
  // Место у дороги: клетки вокруг въезда, от ближних к дальним, куда враг может дойти и где ничего не построено
  function glade(side, legs) {
    const f = flood([side.n], legs, false, false), out = []; for (let g = 0; g < CELLS; g++) if (f.dist[g] < 60 && kinds[g] === '.' && open[g] === '0' && !C.wood(plot(g)) && C.cells[plot(g)] === '.') out.push(g);
    return out.sort((a, b) => f.dist[a] - f.dist[b]);
  }
  // лагерь ставят на сухом: 2 вода под ногами, 1 вода рядом. Карты без этой пометки прежние
  let marsh = ''; const damp = g => +(marsh[plot(g)] || 0);
  // собираться под самыми стенами нельзя: с башни достанут ещё в лагере. safe: дальше стольких метров от замка
  const SAFE = 62; let walls = []; const tooNear = (x, y) => { let d = SAFE; for (const g of walls) { const L = hyp(cx(g) - x, cy(g) - y); if (L < d) d = L; } return (SAFE - d) * 3; };
  // свободное место не ближе room метров от занятых; wide: сколько ещё места нужно вокруг
  function pitch(side, cells, room, test) {
    const c = Math.cos(side.face), s = Math.sin(side.face); let best = null, d = 1e9;
    for (const g of cells) { const x = cx(g), y = cy(g); if (taken2.some(t => hyp(t[0] - x, t[1] - y) < (t[2] + room) / 2) || test && !test(x, y)) continue; const a = (x - side.x) * c + (y - side.y) * s, b = (y - side.y) * c - (x - side.x) * s, w = Math.max(0, a) * 1.1 + Math.max(0, -a) * 3 + Math.abs(b) * .8 + tooNear(x, y) + damp(g) * 14 + (mouth(x, y) ? 40 : 0); if (w < d) { d = w; best = g; } }
    const g = best === null ? side.n : best; taken2.push([cx(g), cy(g), room]); return [cx(g), cy(g), g];
  }
  let taken2 = [];
  // ---- лодки: на карте с песчаными берегами часть пехоты плывёт. berths: места у берега, у каждого путь по воде и куда выходить. Нет таких мест, нет и лодок
  // from: с какой волны, share: какая часть пехоты плывёт, most: сколько лодок за приступ, v: скорость, room: расстояние между лодками, step: через сколько секунд выпрыгивает следующий, leap: сколько длится прыжок
  const SHIP = { from: 2, share: .34, most: 6, v: 2.7, room: 10, z: -.35, step: .32, leap: 1.5, seat: [1.25, .46], off: 4.4 };
  let berths = [], boats = [], hail = false;
  const moor = list => (berths = (list || []).flatMap((p, k) => p.berths.map((b, i) => { const way = [b.path[0]], len = [0]; for (const q of b.path.slice(1)) { const o = way[way.length - 1], L = hyp(q[0] - o[0], q[1] - o[1]); if (L > .3) { way.push(q); len.push(len[len.length - 1] + L); } } return { k, i, way, len, face: b.dir * Math.PI / 4, out: b.out, s0: Math.min(i * SHIP.room, len[len.length - 1] * .5) }; })), boats = []);
  // берег годится, если на нём ничего не построено и с него есть куда идти. Чередуются, чтобы одну сторону не закрывать навсегда
  function shores() { const free_ = b => { const g = b.g = cellOf(...b.out); return g >= 0 && kinds[g] === '.' && walk(g, true) && DIR.some(d => { const n = near(g, d); return n >= 0 && walk(n, true); }) && !boats.some(o => o.b === b && o.state !== 'home') && !boats.some(o => o.b.k === b.k && o.state === 'out'); }, n = Math.max(1, ...berths.map(b => b.k + 1)); return berths.filter(free_).sort((a, b) => a.i - b.i || (a.k + fought) % n - (b.k + fought) % n); }
  const crews = n => wave >= SHIP.from && berths.length && n > 1 ? Math.min(SHIP.most, shores().length, Math.max(1, Math.round(n * SHIP.share))) : 0, sails = (i, n, all) => Math.floor((i + 1) * n / all) > Math.floor(i * n / all);
  function launch(kind, e, b) {
    boats = boats.filter(o => o.b !== b); const o = { kind: 'boat', b, s: b.s0, state: 'wait', load: null, crew: [], at: 0, x: 0, y: 0, z: SHIP.z, face: 0, dir: 0, pic: 3, row: rnd() }; glide(o); o.face = o.want; const g = Math.max(0, cellOf(o.x, o.y));
    const q = makeSquad(1, kind, Array.from({ length: RULES.men }, () => [o.x, o.y, g])); q.camp = e; q.sail = q.aboard = o; o.load = q; q.men.forEach((m, k) => { m.sail = { k, t: 0 }; }); boats.push(o); seats(o); return q;
  }
  function glide(o) { const { way, len } = o.b, L = len[len.length - 1]; let i = 1; while (i < len.length - 1 && len[i] < o.s) i++; const a = way[i - 1], b = way[i], t = clamp((o.s - len[i - 1]) / (len[i] - len[i - 1] || 1), 0, 1); o.x = a[0] + (b[0] - a[0]) * t; o.y = a[1] + (b[1] - a[1]) * t; o.want = o.state !== 'out' && L - o.s < 5 ? o.b.face : Math.atan2(b[1] - a[1], b[0] - a[0]) + (o.state === 'out' ? Math.PI : 0); }
  const seatOf = (o, k) => { const a = (2 - Math.floor(k / 2)) * SHIP.seat[0], b = (k % 2 ? 1 : -1) * SHIP.seat[1], c = Math.cos(o.face), h = Math.sin(o.face); return [o.x + c * a - h * b, o.y + h * a + c * b]; };
  function seats(o) {
    const g = cellOf(o.x, o.y); if (o.load) for (const m of o.load.men) if (!m.dead && m.sail && !m.sail.t) { [m.x, m.y] = seatOf(o, m.sail.k); m.z = o.z + .12; if (g >= 0) m.node = g; m.want = o.face; m.act = 0; m.foe = null; }
    if (o.state === 'out' || o.state === 'home') { if (!o.crew.length) o.crew = [4, 5].map(k => ({ k, size: 1, tone: 1, lit: 1, team: 1 })); for (const m of o.crew) { [m.x, m.y] = seatOf(o, m.k); m.z = o.z + .12; m.frame = (4 * 8 + o.dir) * 9 + 8; } } else o.crew.length = 0;
  }
  // лестница и мостик ждут отряд на берегу: их везли с собой
  const outfit = (q, X, Y, face) => { const c = Math.cos(face), h = Math.sin(face), put = (kind, a) => { const x = X + c * a, y = Y + h * a, g = { kind, x, y, z: groundZ(x, y) + .12, h: .12, face, owner: q, q, crew: [], up: false, lay: 0, hold: 0, pause: 0 }; gear.push(g); q[kind] = g; }; put('ladder', 1.4); if (C.cells.some((k, c) => k === 'm' && !C.ruin(c)) && gear.filter(g => g.kind === 'board' && g.q).length < (army().boards || DITCH.boards)) put('board', 3); };
  function runBoats(dt) {
    const war = mode === 'battle' && !result, same = (o, f) => boats.some(p => p !== o && p.b.k === o.b.k && f(p));
    for (const o of boats) {
      const L = o.b.len[o.b.len.length - 1], q = o.load, was = o.s; if (q && !q.men.some(m => !m.dead && m.sail)) { if (o.state === 'land' && q.men.some(m => !m.dead)) { q.aboard = q.sail = null; q.hold = false; q.start = clock; q.planAt = clock + .2; if (afoot(q)) outfit(q, ...o.b.out, o.b.face); o.state = 'stay'; o.at = clock + 3; } else { q.aboard = q.sail = null; o.state = 'lost'; } o.load = null; }
      if (o.state === 'wait' && war && !(q && (q.hold || clock < q.start)) && !same(o, p => p.state === 'out' || p.state === 'in' && p.s > o.s - 2 && p.s < o.s + SHIP.room)) { o.state = 'in'; if (!hail) { hail = true; events.push({ boats: true }); } }
      if (o.state === 'in') { if (!same(o, p => p.state === 'in' && p.s > o.s && p.s < o.s + SHIP.room * .85)) o.s = Math.min(L, o.s + SHIP.v * dt * clamp((L - o.s) / 4, .35, 1)); if (o.s >= L) { o.state = 'land'; o.at = clock + .5; } }
      if (o.state === 'stay' && clock > o.at && !same(o, p => p.state === 'in' || p.state === 'land') || o.state === 'wait' && result) o.state = o.load ? 'wait' : 'out';
      if (o.state === 'out') { o.s -= SHIP.v * dt; if (o.s <= o.b.s0) { o.s = o.b.s0; o.state = 'home'; } }
      if (o.state === 'lost') { o.s -= .5 * dt; if (o.s <= o.b.s0) { o.s = o.b.s0; o.state = 'home'; } }
      glide(o); if (o.state !== 'home' && o.state !== 'lost') { const d = Math.atan2(Math.sin(o.want - o.face), Math.cos(o.want - o.face)); o.face += clamp(d, -dt * 1.1, dt * 1.1); } const off = ((o.face / (Math.PI / 4) - o.dir + 4) % 8 + 8) % 8 - 4; if (Math.abs(off) > .6) o.dir = (Math.round(o.face / (Math.PI / 4)) % 8 + 8) % 8;
      if (Math.abs(o.s - was) > 1e-4 && o.state !== 'lost') { o.row = (o.row + dt * .62) % 1; o.pic = [3, 0, 1, 2][Math.floor(o.row * 4)]; } else o.pic = 3; seats(o);
      if (o.state === 'land' && q) for (const m of q.men) if (!m.dead && m.sail) {      // выпрыгивают по одному через нос на песок
        if (!m.sail.t) { if (clock < o.at + m.sail.k * SHIP.step) continue; const c = Math.cos(o.b.face), h = Math.sin(o.b.face), a = 1.2 - Math.floor(m.sail.k / 5) * 1.5, b = (m.sail.k % 5 - 2) * 1.1; m.sail.t = clock; m.sail.a = [o.x + c * 3.2, o.y + h * 3.2]; m.sail.b = [o.b.out[0] + c * a - h * b, o.b.out[1] + h * a + c * b]; }
        const t = Math.min(1, (clock - m.sail.t) / SHIP.leap), [x, y] = m.sail.a, [u, v] = m.sail.b; m.x = x + (u - x) * t; m.y = y + (v - y) * t; m.want = o.b.face; m.z = Math.max(SHIP.z - .3, groundZ(m.x, m.y)) + Math.max(0, .9 - t * 3); const g = cellOf(m.x, m.y); if (g >= 0) m.node = g;
        if (t >= 1) { m.sail = null; if (!(g >= 0 && walk(g, true))) { m.node = o.b.g; m.x = cx(m.node) + (rnd() - .5) * 2; m.y = cy(m.node) + (rnd() - .5) * 2; } m.z = floor(m); }
      }
    }
  }
  function camp() {
    decide(); boats = []; gear = []; taken2 = []; walls = []; C.cells.forEach((k, c) => { if ('tKgw'.includes(k)) walls.push(own(c)); }); shun(); const from = FROM(); if (!from.length) { engines = []; return; } for (const e of from) e.n = cellOf(e.x, e.y);
    for (const q of squads.filter(q => q.team)) drop(q);
    const room = from.map(e => [glade(e, true), glade(e, 2)]);
    engineCamp(from);
    const F = wave ? army() : {}, kin = wave ? [...F.men].slice(0, lordly(wave) ? RAIDS.field / RULES.men - 2 : 99).map(k => LETTER[k]) : RULES.enemy; let foot_ = 0, riders = 0; const feet = kin.filter(k => !rides(k)).length, ships = crews(feet), quay = ships ? shores() : []; kin.forEach(kind => {
      const nth = foot_ + riders, i = F.loud && from.length > 1 ? +(nth >= F.loud) : (rides(kind) ? riders : foot_) % from.length; if (rides(kind)) riders++; else foot_++; const e = from[i]; if (!rides(kind) && ships && sails(foot_ - 1, ships, feet)) { const q = launch(kind, e, quay.shift()); for (const m of q.men) m.hp *= F.armor || 1; return; } const [X, Y, n] = pitch(e, room[i][+rides(kind)], rides(kind) ? 11 : 8), c = Math.cos(e.face), h = Math.sin(e.face), s = [], at = (a, b) => [X + c * a - h * b, Y + h * a + c * b];
      for (let k = 0; k < RULES.men; k++) { const [x, y] = rides(kind) ? at(1.7 - Math.floor(k / 5) * 3.4, (k % 5 - 2) * 1.9) : at(.8 - Math.floor(k / 5) * 1.6 + (rnd() - .5) * .3, (k % 5 - 2) * 1.3 + (rnd() - .5) * .3), g = cellOf(x, y); s.push(g >= 0 && walk(g, rides(kind) ? 2 : true) ? [x, y, g] : [X + (rnd() - .5) * 2, Y + (rnd() - .5) * 2, n]); }
      const q = makeSquad(1, kind, s); q.camp = e; for (const m of q.men) { m.face = m.want = e.face; if (wave) m.hp *= F.armor || 1; } if (!afoot(q)) return;
      // лестница есть у каждого отряда пехоты, мостики у первых: в лагере они лежат перед отрядом, несущие выходят первыми
      const put = (kind, [x, y]) => gear.push({ kind, x, y, z: groundZ(x, y) + .12, h: .12, face: e.face, owner: q, q: null, crew: [], up: false, lay: 0, hold: 0, pause: 0 });
      put('ladder', at(4.6, 0)); if (gear.filter(o => o.kind === 'board').length < (F.boards || DITCH.boards)) put('board', at(4.2, 2.6));
    }); picket(); hood(); encamp();
  }
  // ---- машины врага: таран впереди, катапульта перед каждым боем в новом месте, требушет подальше от замка
  // откуда машинам есть дорога: лес может запереть их на краю карты. Тогда они выезжают с другой стороны, лучше с той, откуда идёт пехота
  // место для требушета: не дальше r метров от стен, но вне выстрела арбалетчиков
  const outOf = (r, x, y) => { if (!walls.length) return 0; const L = Math.min(...walls.map(g => hyp(cx(g) - x, cy(g) - y))); return (Math.max(0, L - r) + perilAt(x, y)) * 20; };
  // машину ставят на просторе: каждая занятая клетка вокруг (дерево, вода, край) всё равно что SNUG лишних метров
  const SNUG = 2.5;
  function engineCamp(from0) {
    const all = Object.values(sides).filter(e => !shy.has(e) || shy.size === Object.keys(sides).length), free = new Map(); let most = 0;
    for (const e of all) { if (e.n === undefined) e.n = cellOf(e.x, e.y); const rm = glade(e, 2), f = rm.length ? flood([rm[0]], 2, false, false).dist : [], n = f.reduce((q, d) => q + (d < 1e8 ? 1 : 0), 0); free.set(e, [rm, n]); most = Math.max(most, n); }
    const good = l => l.filter(e => free.get(e)[1] > most * .5), ring = nigh(), gets = e => { const rm = free.get(e)[0]; if (!rm.length) return false; dig = fill = true; const f = flood([rm[0]], 2, false, false); dig = fill = false; return ring.some(g => f.dist[g] < 1e8); };
    // сначала те стороны, откуда есть проезд к замку. Если вход слишком близко к стенам, машины встают поодаль от него
    const away = () => Object.values(sides).filter(e => !all.includes(e)).filter(e => { if (e.n === undefined) e.n = cellOf(e.x, e.y); const rm = glade(e, 2).filter(g => !walls.some(w => hyp(cx(w) - cx(g), cy(w) - cy(g)) < WIT.off + 2)); free.set(e, [rm, rm.length]); return rm.length > GLADE.room && gets(e); });
    let from = ring.length ? [() => good(from0).filter(gets), () => good(all).filter(gets), away].reduce((l, f) => l.length ? l : f(), []) : []; locked = !!ring.length && !from.length; if (!from.length) from = [good(from0), good(all), from0].find(l => l.length); const room = from.map(e => [null, free.get(e)[0]]);
    const sap = digSpots().length > 0; const roads = [], tower = (bold, lean) => docks(null, bold).some(o => from.some((e, i) => lane(o, roads[i + lean * 9] || (roads[i + lean * 9] = cleared(e.n, lean)), true)));
    // один раз башня приезжает к любому замку: не смотрит на скос и высокие стены, а если иначе никак, то и на крутой подъём
    const could = tower(false, 1), show = mind.shown || !wave ? 0 : could || tower(true, 1) ? 1 : tower(true, 2) ? 2 : 0; let first = true; engines = (wave ? army().engines : Object.keys(RULES.engines)).filter(k => k !== 'sow' || sap).map(k => { if (k !== 'belfry') return k; const it = first && show || could; first = false; return it ? k : 'catapult'; }).map((kind, i) => {
      const R = RULES.engines[kind], k = wave && mind.now === 'feint' ? 0 : i % from.length, e = from[k], c = Math.cos(e.face), s = Math.sin(e.face), across = (x, y) => (y - e.y) * c - (x - e.x) * s, ahead = (x, y) => (x - e.x) * c + (y - e.y) * s, F = fought + i;
      const want = kind === 'belfry' ? [11, i % 2 ? 12 : -12] : kind === 'sow' ? [10, i % 2 ? 9 : -9] : kind === 'ram' ? [12, 0] : kind === 'catapult' ? [8 + F % 3 * 5, (F % 2 ? -1 : 1) * (13 + F % 4 * 4)] : kind === 'ballista' ? [9, i % 2 ? 15 : -15] : [2, i % 2 ? 16 : -16]; let best = null, d = 1e9;
      for (const g of room[k][1]) { const x = cx(g), y = cy(g); if (taken2.some(t => hyp(t[0] - x, t[1] - y) < 8.5)) continue; const w = hyp(ahead(x, y) - want[0], across(x, y) - want[1]) + damp(g) * 12 + (mouth(x, y) ? 30 : 0) + (25 - airy(g)) * SNUG + (R.speed ? 0 : outOf(R.stand, x, y)); if (w < d) { d = w; best = g; } }
      const g = best === null ? e.n : best, at = [cx(g), cy(g)]; taken2.push([...at, 9]);
      return tool(kind, e, at[0], at[1], g); }); for (const e of engines) if (e.R.first) e.rest = e.R.first;
    { const e = engines.find(e => e.kind === 'belfry'); if (e && show) { e.show = true; e.lean = show; } } for (const e of engines) { e.z = groundZ(e.x, e.y); if (e.kind === 'belfry') build(e); crewOf(e); }
  }
  // дальние волны: катапульты и требушеты бросают чаще. from и full: с какой волны это начинается и когда в полную силу, rest: во столько раз короче перезарядка,
  // pack: сколько машин бьют в одну стену. Камень издали слабее: power у самой безопасной черты и у предела дальности
  const FURY = { from: 5, full: 13, rest: .6, pack: 4, power: [1.2, .8] };
  // таран. calm: до этой волны он слабее, soft: во столько раз; must: с какой волны он идёт при любом плане, кроме подкопа, pair: с какой их два; far: пока дорогу к воротам готовят, ждёт не ближе стольких метров
  const RAMS = { calm: 5, soft: .55, must: 6, pair: 11, far: 48 }, mild = kind => kind === 'ram' && wave < RAMS.calm ? RAMS.soft : 1;
  const keen = kind => { const R = RULES.engines[kind], k = kind === 'catapult' || kind === 'trebuchet' ? clamp((wave - FURY.from) / (FURY.full - FURY.from), 0, 1) : 0, q = 1 - k * (1 - FURY.rest); return { ...R, hp: R.hp * stern('tools') * mild(kind), ...(R.hit ? { hit: R.hit * mild(kind) } : {}), rest: R.rest * q, ...(R.first ? { first: R.first * q } : {}) }; };
  // докуда достают арбалетчики со стен и башен: ближе катапульты и требушеты не встают, их достают только большие арбалеты. Число: сколько метров не хватает до безопасного места
  const perilAt = (x, y) => { let n = 0; const z = groundZ(x, y); for (const g of walls) { const t = kinds[g] === 't'; if (!TOP[kinds[g]]) continue; const L = hyp(cx(g) - x, cy(g) - y); if (L > 42) continue; const r = (XBOW.range + clamp(topZ(g) - z, 0, BOW.top) * XBOW.high) * (t ? TOWER.range : 1) + 1.5; if (r - L > n) n = r - L; } return n; };
  const peril = () => cached('peril', () => { walls = []; C.cells.forEach((k, c) => { if ('tKgw'.includes(k) && !C.ruin(c)) walls.push(own(c)); }); return Float32Array.from({ length: CELLS }, (_, g) => kinds[g] === '.' ? perilAt(cx(g), cy(g)) : 0); });
  function tool(kind, e, x, y, g) { return { engine: true, team: 1, kind, R: keen(kind), side: e, flame: false, swing: 0, x, y, z: 0, node: g, hp: RULES.engines[kind].hp * stern('tools') * mild(kind), dead: 0, left: 1, face: e.face, dir: 0, pic: kind === 'catapult' ? 5 : 0, roll: 0, rest: kind === 'catapult' ? 4 : RULES.engines[kind].rest, go: 0, aim: null, look: 0, u: 0, v: 0, ox: 0, oy: 0, lit: 1, crew: [] }; }
  // прислуга только видна: сколько её осталось, столько прочности у машины
  function crewOf(e) {
    const n0 = e.dead ? 0 : Math.ceil(e.R.crew * e.hp / e.R.hp), n = e.dug >= 0 ? Math.min(2, n0) : n0, c = Math.cos(e.face), s = Math.sin(e.face); e.crew.length = Math.min(e.crew.length, n);
    for (let i = 0; i < n; i++) { const big = e.kind === 'ballista', huge = e.kind === 'trebuchet', a = e.kind === 'belfry' ? [-3.3, -3.3, -3.1, -3.1, -1, -1, 1, 1][i] * e.tall : huge ? [-4.6, -4.4, -3.4, .2, -1.2][i] : e.dug >= 0 ? [-4.1, -4.4][i] : e.kind === 'ram' || e.kind === 'sow' ? -2.9 + (i >> 1) * 1.4 : (big ? [-2.3, -2.2, -.2] : [-4.6, -4.3, -2.6])[i], b = e.kind === 'belfry' ? [.6, -.6, 1.8, -1.8, 3.2, -3.2, 3.2, -3.2][i] * e.tall : huge ? [.9, -1, 2.6, 3.2, -3.2][i] : e.dug >= 0 ? [.9, -.7][i] : e.kind === 'ram' || e.kind === 'sow' ? (i % 2 ? 2.5 : -2.5) : (big ? [.8, -.9, 1.9] : [1.4, -1.5, 2.7])[i], m = e.crew[i] || (e.crew[i] = { size: 1, tone: .9 + i % 3 * .1, lit: 1 }); m.x = e.x + a * c - b * s; m.y = e.y + a * s + b * c; m.z = groundZ(m.x, m.y); m.team = e.team; m.frame = ((e.team ? 4 : 1) * 8 + e.dir) * 9 + (e.go > .05 ? Math.floor(clock * 6 + i * 3) % 8 : 8); }
  }
  const BOX = [3.7, 1.8], boxOf = e => e.size || e.R.size || BOX, boxGap = (m, e) => { const B = boxOf(e), c = Math.cos(e.face), s = Math.sin(e.face), x = m.x - e.x, y = m.y - e.y; return hyp(Math.max(Math.abs(x * c + y * s) - B[0], 0), Math.max(Math.abs(y * c - x * s) - B[1], 0)); };
  const gap = (m, e) => e.engine ? boxGap(m, e) : Math.max(0, hyp(e.x - m.x, e.y - m.y) - (m.node >= CELLS && e.node >= CELLS && door(m, e) ? 2.7 : 0));
  const aims = kinds_ => idle.size ? plots(kinds_).filter(c => !idle.has(own(c))) : plots(kinds_);
  const plots = kinds_ => { const o = []; C.cells.forEach((k, c) => { if (kinds_.includes(k) && !C.ruin(c)) o.push(c); }); return o; };
  const dust = (x, y, z, n, r) => { for (let i = 0; i < n; i++) { const w = rnd() * 6.3; puffs.push({ x: x + Math.cos(w) * r * .5, y: y + Math.sin(w) * r * .5, z: z + rnd() * r * .4, vx: Math.cos(w) * r * .5, vy: Math.sin(w) * r * .5, vz: .5 + rnd() * r * .4, r: r * (.5 + rnd() * .5), t: 0, life: 1 + rnd() * 1.3 }); } };
  let climb = .6;                         // насколько подъём замедляет машины, у каждой карты своё
  function wheel(e, x, y, dt, back) {           // true: доехал
    if (!back && clock < e.mid) { if (!wheel(e, cx(e.node), cy(e.node), dt, true)) return false; e.mid = 0; }
    const L = hyp(x - e.x, y - e.y); if (L < .15) return true;
    if (!turn(e, Math.atan2(y - e.y, x - e.x), dt)) return false;
    const up = groundZ(e.x + (x - e.x) / L, e.y + (y - e.y) / L) - groundZ(e.x, e.y), k = Math.min(L, e.R.speed * clamp(1 - up * climb, .35, 1.1) * dt);
    if (!back && !walk(cellOf(e.x + (x - e.x) / L * k, e.y + (y - e.y) / L * k), 2)) { e.mid = clock + 6; e.foot = clock + 15; wheel(e, cx(e.node), cy(e.node), dt, true); return false; }     // угол рва, дерево или постройка: сначала на середину клетки, а дальше (foot) от клетки к клетке, не срезая
    if (!result && jammed(e, e.x + (x - e.x) / L * k, e.y + (y - e.y) / L * k, dt)) return false;
    e.x += (x - e.x) / L * k; e.y += (y - e.y) / L * k; e.go = k / dt; e.roll += k; if (open[e.node] === '3') ford(e); const g = cellOf(e.x, e.y); if (g >= 0 && walk(g, 2)) e.node = g; return false;
  }
  function turn(e, w, dt) { const d = Math.atan2(Math.sin(w - e.face), Math.cos(w - e.face)); e.face += clamp(d, -dt * .8, dt * .8); if (Math.abs(d) > .1) e.go = Math.max(e.go, .2); return Math.abs(d) < .35; }
  const gateway = n => n >= 0 && kinds[n] === 'g';
  function drive(e, goal, dt) {
    const tall = e.kind === 'belfry', n = e.node; if (n === goal) return wheel(e, cx(goal), cy(goal), dt);
    // вертится на месте и не едет: 12 секунд поворотов без пути, значит, надо проехать впритирку
    if (e.sx === undefined || hyp(e.x - e.sx, e.y - e.sy) > 1.5) { e.sx = e.x; e.sy = e.y; e.spin = 0; } else if (!e.stay && (e.spin += dt) > 12) { e.spin = 0; e.push = clock + 9; }
    const by = !(clock < e.push) && !(e.deep > clock) && detour(e, goal, tall); if (by) { wheel(e, cx(by), cy(by), dt); return false; }
    const f = tall ? cached('belfry' + goal + '/' + (e.lean || 1), () => slopes(goal, true, e.lean)) : field(goal, 2); if (f.next[n] < 0) return false; const a = tall ? f.next[f.next[n]] >= 0 && f.next[n] * 2 - n === f.next[f.next[n]] ? f.next[f.next[n]] : f.next[n] : gateway(n) || gateway(f.next[n]) || gateway(f.next[f.next[n]]) || e.foot > clock ? f.next[n] : aim(f, n); wheel(e, cx(a), cy(a), dt); return false;
  }
  // ---- машины не въезжают друг в друга: стоящую объезжают, едущую пропускают, обломки оттаскивают с дороги
  // насколько машина a, стоя в точке x, y, заходит в машину b; меньше нуля: столько между ними места
  function overlap(a, x, y, b, bx = b.x, by = b.y, bw = b.face, aw = a.face) {
    const dx = bx - x, dy = by - y; if (dx * dx + dy * dy > 150) return -9; const A = boxOf(a), B = boxOf(b), t = Math.cos(aw - bw), u = Math.abs(t), v = Math.sqrt(Math.max(0, 1 - t * t)), c = Math.cos(aw), s = Math.sin(aw), p = Math.cos(bw), q = Math.sin(bw);
    return Math.min(A[0] + B[0] * u + B[1] * v - Math.abs(dx * c + dy * s), A[1] + B[0] * v + B[1] * u - Math.abs(dy * c - dx * s), B[0] + A[0] * u + A[1] * v - Math.abs(dx * p + dy * q), B[1] + A[0] * v + A[1] * u - Math.abs(dy * p - dx * q));
  }
  const RANKS = ['trebuchet', 'ram', 'belfry', 'sow', 'catapult', 'ballista'], senior = (a, b) => (RANKS.indexOf(a.kind) - RANKS.indexOf(b.kind) || engines.indexOf(a) - engines.indexOf(b)) < 0;
  const parked = o => !o.gone && (!!o.dead || o.stay > 1), lost = o => !!o.dead && !(o.scar >= 0 || o.dug >= 0), light = (o, e) => !o.dead && !fixed(o) && (o.stay > 1 || senior(e, o) && e.jam > 3);
  function jammed(e, x, y, dt) {
    if (clock < e.leave) return true;      // из лагеря выезжают по очереди, а не все разом
    if (queue_(e, x, y)) { e.held = (e.held || 0) + dt; return true; } if (e.held > 0 && lane1(e.node)) e.held = 0;
    let bad = null; for (const o of engines) if (o !== e && !o.gone) { const pad = clock < e.push ? -1.3 : o.dead || senior(e, o) || parked(o) ? .2 : 1.2, d = overlap(e, x, y, o) + pad; if (d > 0 && d > overlap(e, e.x, e.y, o) + pad + 1e-6 && (!bad || o.dead < bad.dead)) bad = o; }
    if (!bad) { e.jam = Math.max(0, (e.jam || 0) - dt * .5); return false; }
    // та, что впереди, едет туда же: пусть отъедет
    const along = !bad.dead && !bad.stay && Math.cos(bad.face - e.face) > .3 && (bad.x - e.x) * Math.cos(e.face) + (bad.y - e.y) * Math.sin(e.face) > 0; e.jam = (e.jam || 0) + dt; if (along && e.jam < 90) return true;
    if (e.jam > (bad.dead ? 8 : 45) || !bad.dead && overlap(e, e.x, e.y, bad) > .7) return false;      // разойтись негде: лучше протиснуться, чем стоять до конца боя
    if (e.jam > .8 && (lost(bad) || light(bad, e))) {
      if (!heave(e, bad, dt)) { if (!bad.dead && e.jam > 8) yieldTo(e, bad); if (!bad.dead) sidle(e, bad, dt) || back(e, bad, dt); else if (!bad.quit && e.jam > 4) clearAway(bad); }      // в узком месте обломки разбирают
    } else if (e.jam > 1.5 && !bad.dead && (!senior(e, bad) || fixed(bad))) { if (!fixed(bad) || !sidle(e, bad, dt)) back(e, bad, dt); }
    return true;
  }
  function clearAway(o) { o.gone = true; hear('crack', o.x, o.y, .7); dust(o.x, o.y, o.z + .6, 9, 2); o.x = o.y = -9999; }
  const spare_ = (o, X, Y, skip) => !engines.some(q => q !== o && q !== skip && !q.gone && overlap(o, X, Y, q) > Math.max(0, overlap(o, o.x, o.y, q)));
  // всё-таки сцепились: ту, что полегче, оттаскивают
  const fixed = o => o.kind === 'trebuchet' || o.dug >= 0 || o.scar >= 0 || o.dock > 0 || o.kind === 'ram' && !o.dead && o.stay > 1 && !!o.aim && !o.aim.wait && !o.aim.spare;
  function untangle(dt) {
    for (let i = 0; i < engines.length; i++) for (let j = 0; j < i; j++) {
      const a = engines[i], b = engines[j]; if (a.gone || b.gone || a.dead && b.dead) continue; const in_ = overlap(a, a.x, a.y, b); if (in_ < .25) continue; if (in_ > .7) a.deep = b.deep = clock + 1; let [o, e] = a.dead || !b.dead && senior(b, a) ? [a, b] : [b, a]; if (fixed(o)) [o, e] = [e, o]; if (fixed(o) || !o.dead && !o.stay && !(o.spin > 6)) continue;      // едущая уедет сама, не мешаем ей
      const w = Math.atan2(o.y - e.y, o.x - e.x), jam = e.jam || 0; heave({ x: e.x, y: e.y, face: w + Math.PI / 2, kind: e.kind, R: e.R, size: e.size, jam: 0 }, o, dt, e); e.jam = jam;
    }
  }
  // сколько углов и боков машины задевает стены, если она встанет в X, Y
  const bump = (e, X, Y) => { const [a, b] = boxOf(e), c = Math.cos(e.face), s = Math.sin(e.face); let n = 0; for (const i of [-1, 0, 1]) for (const j of [-1, 1]) { const g = cellOf(X + c * a * i - s * b * j, Y + s * a * i + c * b * j); if (g >= 0 && TOP[kinds[g]]) n++; } return n; };
  // машину, что стоит на дороге, откатывают вбок: и разбитую, и катапульту, которая загородила путь тарану
  function heave(e, o, dt, real = e) {
    const c = Math.cos(e.face), s = Math.sin(e.face), b = (o.y - e.y) * c - (o.x - e.x) * s;
    const k = b < 0 ? -1 : 1, v = dt * 1.1, q = .7071; for (const [i, j] of [[0, k], [q, k * q], [0, -k], [1, 0], [q, -k * q], [-q, k * q], [-q, -k * q]]) {      // вбок, наискось, а если тесно, то вперёд
      const dx = i * c - j * s, dy = i * s + j * c, X = o.x + dx * v, Y = o.y + dy * v, g = cellOf(X + dx * 1.5, Y + dy * 1.5), n = cellOf(X, Y); if (g < 0 || !walk(g, 2) || n < 0 || !walk(n, 2) || !spare_(o, X, Y, real) || bump(o, X, Y) > bump(o, o.x, o.y) || overlap(o, X, Y, e) > Math.max(.2, overlap(o, o.x, o.y, e))) continue;
      o.x = X; o.y = Y; o.node = n; o.z = groundZ(X, Y); o.roll += v; e.jam = Math.min(e.jam, 3); return true;
    }
    return false;
  }
  // катапульта или арбалет заперли узкую дорогу: снимаются с места и встают дальше, на просторе
  function yieldTo(e, o) {
    if (o.kind !== 'catapult' && o.kind !== 'ballista' || !o.aim || !o.aim.near || clock < (o.asked || 0)) return; o.asked = clock + 25; const from = flood([o.node], 2, false, false), his = flood([e.node], 2, false, false).dist, t = o.aim.t; let d = 1e8, s = -1;
    for (let g = 0; g < CELLS; g++) if (from.dist[g] < d && from.dist[g] < his[g] && kinds[g] === '.' && hyp(cx(g) - o.x, cy(g) - o.y) > 9 && hyp(cx(g) - e.x, cy(g) - e.y) > 11 && (t === undefined || hyp(cx(g) - cx(t), cy(g) - cy(t)) < o.R.range) && !spoken(o, g, 9) && wide(g)) { d = from.dist[g]; s = g; }
    if (s >= 0) { o.aim.stop = s; o.aim.near = false; }
  }
  // соседу некуда подвинуться: сама объезжает его боком
  function sidle(e, o, dt) { const jam = e.jam, ok = heave({ x: o.x, y: o.y, face: e.face, kind: o.kind, R: o.R, size: o.size, jam: 0 }, e, dt, o); e.jam = Math.min(jam, 12); if (!ok) e.jam = jam; return ok; }
  // две машины сошлись нос к носу: младшая сдаёт назад
  function back(e, o, dt) {
    const v = dt * e.R.speed * .6, X = e.x - Math.cos(e.face) * v, Y = e.y - Math.sin(e.face) * v, g = cellOf(X, Y); if (g < 0 || !walk(g, 2) || overlap(e, X, Y, o) > overlap(e, e.x, e.y, o) || !spare_(e, X, Y, o)) return;
    e.x = X; e.y = Y; e.node = g; e.roll += v; e.go = v / dt;
  }
  // куда ехать, если на дороге к клетке goal стоит другая машина; null: дорога свободна или объезда нет
  // дороги разным машинам считают в разные шаги, пока своя прежняя не старше полутора секунд: иначе все разом, и кадр проваливается
  const routes = new WeakMap(); let routedAt = -1;
  function detour(e, goal, tall) {
    const l = engines.filter(o => o !== e && parked(o)); if (!l.length) return null;
    const name = 'dodge' + (tall ? 'b' + (e.lean || 1) + '/' : '') + goal + l.map(o => engines.indexOf(o) + ':' + o.node + ':' + o.dir).join(), past = routes.get(e), wait = !fields.has(name + ladderStamp) && routedAt === clock && past && past.goal === goal && clock - past.at < 1.5 && past.at <= clock;
    const f = wait ? past.f : cached(name, () => { routedAt = clock;
      const set = new Set(); for (const o of l) for (let i = -3; i < 4; i++) for (let j = -3; j < 4; j++) { const g = near(o.node, [i, j]); if (g >= 0 && g !== goal && boxGap({ x: cx(g), y: cy(g) }, o) < (tall ? 3 : 2.4)) set.add(g); }
      dodge = set; const f = tall ? slopes(goal, true, e.lean) : flood([goal], 2, false, true); dodge = null; f.set = set; return f;
    });
    if (!wait) routes.set(e, { goal, f, at: clock });
    const n = e.node; if (f.next[n] < 0) { for (const d of AROUND) { const g = near(n, d); if (f.set.has(n) && g >= 0 && walk(near(n, [d[0], 0]), 2) !== false && walk(near(n, [0, d[1]]), 2) !== false && f.dist[g] < 1e8 && walk(g, 2) && !l.some(o => overlap(e, cx(g), cy(g), o) > overlap(e, e.x, e.y, o) + .1 && overlap(e, cx(g), cy(g), o) > 0)) return g; } return null; }
    if (tall || e.foot > clock) return f.next[n]; if (f.aim[n] !== -2) return f.aim[n];
    let best = f.next[n], c = best; const from = { x: cx(n), y: cy(n), node: n, team: 1 };
    for (let k = 0; k < 9 && c >= 0 && c < CELLS && (kinds[c] !== 'm' || down(c)); k++) { if (!clear(from, cx(c), cy(c)) || k && l.some(o => { for (let t = .1; t <= 1; t += .1) if (boxGap({ x: from.x + (cx(c) - from.x) * t, y: from.y + (cy(c) - from.y) * t }, o) < 2.1) return true; return false; })) break; best = c; c = f.next[c]; }
    return f.aim[n] = best;
  }
  // простор: можно ли тут встать надолго и не запереть дорогу остальным. Просека в лесу и подъём между камней для стоянки не годятся
  // встань машина сюда, останется ли рядом проезд: клетки вокруг неё должны быть связаны между собой в обход
  function passable(g) {
    const on = new Set(); for (let i = -4; i < 5; i++) for (let j = -4; j < 5; j++) if (Math.abs(i) > 1 || Math.abs(j) > 1) { const b = near(g, [i, j]); if (b >= 0 && walk(b, 2)) on.add(b); }
    let most = 0; const all = on.size; for (const a of on) { on.delete(a); const list = [a]; for (let k = 0; k < list.length; k++) for (const d of DIR) { const b = near(list[k], d); if (on.delete(b)) list.push(b); } most = Math.max(most, list.length); }
    return most > all * .85;
  }
  // у въезда на мост никто надолго не встаёт: ни машина, ни отряд, ни конница
  const mouth = (x, y) => cross.length > 0 && !!spanAt(x, y, 11);
  const airy = g => { let n = 0; for (let i = -2; i < 3; i++) for (let j = -2; j < 3; j++) { const b = near(g, [i, j]); if (b >= 0 && walk(b, 2)) n++; } return n; }, wide = g => airy(g) > 15 && !mouth(cx(g), cy(g)) && passable(g), lane1 = g => airy(g) < 16;
  // узкая дорога, как мост на одну телегу: пока по ней едут навстречу или впереди уже двое, остальные ждут на просторе
  function queue_(e, x, y) {
    if (e.held > 60) return false; const g = cellOf(x + Math.cos(e.face) * 5, y + Math.sin(e.face) * 5); if (g < 0 || !lane1(g) || lane1(e.node)) return false; let n = 0;
    for (const o of engines) if (o !== e && !o.dead && !o.gone && o.R.speed && !fixed(o) && hyp(o.x - e.x, o.y - e.y) < 28 && (o.x - e.x) * Math.cos(e.face) + (o.y - e.y) * Math.sin(e.face) > 0 && lane1(o.node)) n += !(o.stay > 1) && Math.cos(o.face - e.face) < -.3 ? 2 : 1;
    return n > 1;
  }
  // занято ли место g другой машиной: той, что там стоит, или той, что туда едет
  const spoken = (e, g, r) => engines.some(o => { if (o === e || o.gone) return false; const s = !o.dead && o.aim && o.aim.stop !== undefined && !o.aim.near ? o.aim.stop : -1; return hyp(cx(g) - o.x, cy(g) - o.y) < (o.dead ? 7 : r) && (s < 0 || o.stay > 1) || s >= 0 && hyp(cx(g) - cx(s), cy(g) - cy(s)) < r; });
  const canCut = () => { for (const b of bridges.values()) if (!b.cut && kinds[b.t] === 'g' && squads.some(q => q.team && afoot(q) && q.men.some(m => !m.dead))) return true; return false; };
  // дорога тарану: какие клетки рва перед воротами засыпать или какой мост стянуть. Готовит её отдельный отряд, погибнет он, пойдёт следующий
  // track: такая же дорога для осадной башни. Ров под неё засыпают сразу несколько отрядов из тех, кто ждёт её мостика
  let road = null, track = null;
  // лес запер машины: пехота прорубает к замку просеку в одну клетку, самую короткую
  let locked = false, felling = null; const trunk = new Map();
  const nigh = () => { const o = [], out = outside(); dig = fill = true; for (let g = 0; g < CELLS; g++) if (out[g] && walk(g, 2) && walls.some(w => hyp(cx(w) - cx(g), cy(w) - cy(g)) < GLADE.near)) o.push(g); dig = fill = false; return o; };
  function breakOut() {
    const ring = nigh(), l = engines.filter(e => !e.dead && e.R.speed); for (const e of l.filter(e => e.kind === 'belfry').concat(l)) {
      dig = axe = fill = true; const f = e.kind === 'belfry' ? slopes(e.node, false, e.lean) : flood([e.node], 2, false, false); dig = axe = fill = false; let end = -1, d = 1e8; for (const g of ring) if (f.dist[g] < d) { d = f.dist[g]; end = g; } if (end < 0) continue;
      const way = [end], list = []; while (f.next[way[0]] >= 0) way.unshift(f.next[way[0]]);
      for (let k = 1; k < way.length; k++) for (const [g, d] of across(way[k - 1], way[k])) if (C.wood(plot(g)) && !list.some(q => q.w === g)) list.push({ w: g, d });
      return list.length ? list : null;
    }
    return null;
  }
  function aimGlade(was) {
    if (!locked) return null; const list = was ? was.list : breakOut(); while (list && list.length && !C.wood(plot(list[0].w))) list.shift();
    if (!list || !list.length || was && clock - was.since > 120) { locked = false; ladderStamp++; for (const e of engines) e.look = 0; return null; }
    const r = staff({ ...list[0], list, siege: true, q: null }, was); if (!r) { locked = false; return null; }
    r.sign = [r.w, Math.round((trunk.get(r.w) || 0) / 6), squads.indexOf(r.q || r.more[0])].join(); r.since = was && was.sign === r.sign ? was.since : clock; return r;
  }
  function chopAt(g, n) { if (!C.wood(plot(g))) return; const h = (trunk.get(g) || 0) + n; trunk.set(g, h); if (h < GLADE.hp) return; C.axe(plot(g)); hear('crack', cx(g), cy(g), .8); dust(cx(g), cy(g), groundZ(cx(g), cy(g)) + 1, 8, 1.6); events.push({ fell: true, c: plot(g) }); ladderStamp++; toGoal = null; towerAt = 0; }
  function aimRoad() { const a = road, b = track; road = null; ramRoad(); road = staff(road, a); felling = aimGlade(felling); track = felling ? null : staff(belfryRoad(b), b); if (track) { const q = track.q || track.more[0]; track.sign = [track.w, Math.round((snag(track.w) ? kinds[track.w] === 'm' ? C.filled(plot(track.w)) : C.wood_(plot(track.w)) : 1) * 20), squads.indexOf(q)].join(); track.since = b && b.sign === track.sign ? b.since : clock; } }
  // есть кому расчищать, и дело движется. Иначе башне ждать нечего
  const clearing = () => !!track && !!(track.q || track.more.length) && clock - track.since < 120;
  function staff(r, was) {
    if (!r) return null; r.bridge = bridged(r.w); r.g = near(r.w, [-r.d[0], -r.d[1]]); if (r.g < 0) return null;
    const fit = q => q && q.team && afoot(q) && !q.aboard && q.men.some(m => !m.dead), far = q => { const m = q.men.find(m => !m.dead); return hyp(m.x - cx(r.g), m.y - cy(r.g)) + (m.node >= CELLS || m.leg ? 40 : 0); }, wake = q => { q.planAt = Math.min(q.planAt, clock); }, same = !!was && was.w === r.w; r.more = [];
    if (r.siege) { const all = squads.filter(q => q.hold && !q.watch && fit(q)); r.more = was ? was.more.filter(q => all.includes(q)) : []; if (!r.more.length) r.more = all.sort((a, b) => far(a) - far(b)).slice(0, 3); for (const q of r.more) if (!same || !was.more.includes(q)) wake(q); if (r.more.length) return r; }
    // отряд прежний, если жив, иначе ближайший, лучше без мостика
    const free = q => fit(q) && !(r.siege && road && road.q === q); if (was && free(was.q) && (alive(was.q) > 2 || !squads.some(q => q !== was.q && free(q) && alive(q) > 4))) r.q = was.q;
    else { let d = 1e9; for (const q of squads) if (free(q)) { const L = far(q) + (q.board ? 25 : 0) + (q.post_ && q.watch ? 80 : 0) + (alive(q) < 4 ? 20 : 0) + (r.siege ? (shoots(q.kind) ? 60 : 0) + (q.raid ? 60 : 0) : 0); if (L < d) { d = L; r.q = q; } } }
    if (r.q) { r.q.hold = r.q.post_ = false; r.q.watch = null; if (!r.siege && r.q.ladder) release(r.q.ladder); if (r.siege) r.q.rally = null; if (!(same && was.q === r.q)) wake(r.q); } return r;
  }
  const digging = q => !!track && track.more.includes(q) || !!felling && felling.more.includes(q);
  function ramRoad() {
    const e = engines.find(e => e.kind === 'ram' && !e.dead); if (!e || !squads.some(q => q.team && afoot(q) && q.men.some(m => !m.dead))) return;
    const from = flood([e.node], 2, false, false); let best = 1e8;
    const gates = aims('g'); if (gates.some(c => openGate(c))) return;      // проход уже есть
    for (const c of gates.length ? gates : aims('w')) for (const s of !gates.length ? [0, 1, 2, 3] : C.turn(c) === 1 ? [1, 3] : [0, 2]) {      // нет ворот: засыпают ров у стены, чтобы таран бил в неё
      const t = own(c), d = DIR[s], list = []; let g = near(t, d), n = 1, cost = 0;
      for (; g >= 0 && n < 9; n++, g = near(g, d)) { if (kinds[g] === 'm' && !down(g)) { list.push(g); cost += bridged(g) ? 12 : 45 * (1 - C.filled(plot(g))); } else if (!walk(g, 2)) { cost = 1e9; break; } else if (n > 2 && from.dist[g] < 1e8) break; }
      if (g < 0 || n >= 9 || !(from.dist[g] < 1e8) || !list.length && n < 3) continue; cost += from.dist[g]; if (cost < best) { best = cost; road = { w: list.pop(), c, t, d: [-d[0], -d[1]], q: null }; }
    }
    if (road && road.w === undefined) road = null;
  }
  const loadAt = (w, g, from, camp0) => { let s = g, d = 1e9; for (let i = 0; i < CELLS; i++) { const L = Math.abs(hyp(cx(i) - cx(w), cy(i) - cy(w)) - DITCH.walk); if (L < 3 && from.dist[i] < 1e8 && kinds[i] === '.') { const s0 = camp0 || threat(cx(w), cy(w)), k = hyp(cx(i) - s0.x, cy(i) - s0.y); if (k < d) { d = k; s = i; } } } return s; };
  const stand = a => { const far = a.wait ? 10 : a.fence ? 5.8 : 7.1; return [cx(a.t) - a.d[0] * far, cy(a.t) - a.d[1] * far, Math.atan2(a.d[1], a.d[0])]; };
  // где встанут у стен другие тараны, башни и навесы подкопа; free_at: не помешает ли им машина e в точке x, y
  const berth = o => o.kind === 'ram' ? stand(o.aim) : o.kind === 'belfry' ? [o.aim.x, o.aim.y, Math.atan2(o.aim.d[1], o.aim.d[0])] : [cx(o.aim.g), cy(o.aim.g), Math.atan2(o.aim.d[1], o.aim.d[0])];
  const posts_ = e => engines.filter(o => o !== e && !o.dead && (o.kind === 'ram' || o.kind === 'belfry' || o.kind === 'sow') && o.aim && !o.aim.spare).map(o => [o, ...berth(o)]);
  const roomy = (e, l, [x, y, w]) => !l.some(p => overlap(e, x, y, p[0], p[1], p[2], p[3], w) > -.6);
  // у каждого тарана своё место. Второй берёт другие ворота, нет их, бьёт в стену неподалёку, а если и к ней не подъехать, ждёт в запасе и сменит первого
  // проход к башне с флагом уже есть: таран своё сделал, в проём не лезет, а люди бросают его и идут в бой
  function aimRam(e) {
    if (flagField(true).dist[e.node] < 1e8) return null;
    const l = posts_(e); if (!l.length) return ramAt(e, null);
    const fits = a => roomy(e, l, stand(a)), any = ramAt(e, null); if (!any) return null; const a = fits(any) ? any : ramAt(e, fits); if (a && fits(a)) return a;
    const from = flood([e.node], 2, false, false); let best = null, d = 1e8;
    const [X, Y] = stand(any); for (const c of aims('w')) for (const q of DIR) { const t = own(c), g = near(t, [-q[0], -q[1]]), b = g < 0 ? -1 : near(g, [-q[0], -q[1]]); if (b < 0 || !(from.dist[b] < 1e8) || !(from.dist[g] < 1e8) || hyp(cx(t) - X, cy(t) - Y) > 34) continue; const o = { c, t, g, stop: b, d: q }, k = from.dist[g] + (C.talus(c) ? 20 : 0) + (C.high(c) ? 8 : 0) - C.cracks(c) * 3; if (k < d && outside()[g] && fits(o)) { d = k; best = o; } }
    if (best) return best; if (e.aim && e.aim.spare && from.dist[e.aim.stop] < 1e8 && !spoken(e, e.aim.stop, 6)) return e.aim; let s = -1; d = 1e8;
    for (let g = 0; g < CELLS; g++) if (from.dist[g] < 1e8 && kinds[g] === '.') { const L = hyp(cx(g) - X, cy(g) - Y); if (L < 16) continue; const k = Math.abs(L - 24) * 2 + from.dist[g] * .5; if (k < d && !spoken(e, g, 9) && wide(g)) { d = k; s = g; } }
    return { spare: true, stop: s < 0 ? e.node : s };
  }
  function ramAt(e, fits) {               // ворота, к которым можно подъехать посуху, а если их нет, ближняя стена
    const from = flood([e.node], 2, false, false), best = { cost: 1e8 };
    const look = (c, sides) => { const t = own(c); for (const s of sides) { const g = near(t, DIR[s]); const b = g < 0 ? -1 : near(g, DIR[s]); if (b >= 0 && from.dist[b] < 1e8 && from.dist[g] < best.cost && (!fits || fits({ t, d: [-DIR[s][0], -DIR[s][1]] }))) Object.assign(best, { cost: from.dist[g], c, t, g, stop: b, d: [-DIR[s][0], -DIR[s][1]] }); } };
    for (const c of aims('g')) if (!openGate(c)) look(c, C.turn(c) === 1 ? [1, 3] : [0, 2]);
    for (const o of gaps.values()) if (o.shut) { const g = near(o.g, [-o.d[0], -o.d[1]]), b = near(g, [-o.d[0], -o.d[1]]); if (b >= 0 && from.dist[b] < 1e8 && from.dist[g] < best.cost) Object.assign(best, { cost: from.dist[g], c: plot(o.g), t: o.g, g, stop: b, d: o.d, logs: o }); }
    if (best.cost >= 1e8 && road) { const b = near(road.g, [-road.d[0], -road.d[1]]); if (b >= 0 && from.dist[b] < 1e8) return { wait: true, c: road.c, t: road.w, stop: b, d: road.d }; }      // ждёт у самого рва, рядом с теми, кто готовит дорогу
    if (best.cost >= 1e8 && woods.length) {      // дорогу к воротам закрыл частокол или колья: сначала проламывает их, там, где путь короче
      dig = true; const to = new Set(), add = g => { if (g >= 0 && walk(g, 2)) { to.add(g); return true; } return false; };
      if (road) add(near(road.g, [-road.d[0], -road.d[1]])); else for (const c of aims('g')) for (const s of C.turn(c) === 1 ? [1, 3] : [0, 2]) for (let g = near(own(c), DIR[s]), n = 0; n < 5 && g >= 0 && !add(g) && kinds[g] === 'm'; n++) g = near(g, DIR[s]);
      if (!to.size) for (const g of flagCells()) add(g); const way = to.size ? flood([...to], 2, false, true) : null; dig = false;
      if (way) for (let n = e.node, i = 0; n >= 0 && i < 400; n = way.next[n], i++) if (kinds[n] === 'i' || kinds[n] === 'y') { look(plot(n), [0, 1, 2, 3]); if (best.cost < 1e8) { best.fence = true; return best; } break; }
    }
    if (best.cost >= 1e8 && (road || canCut())) return null;       // мост поднят: таран ждёт, пока пехота его опустит
    if (best.cost >= 1e8 && !flagCells().some(g => from.dist[g] < 1e8)) for (const c of aims('wt')) look(c, [0, 1, 2, 3]);
    return best.cost < 1e8 ? best : null;
  }
  function aimCatapult(e) {               // слабое место стены: без башен рядом, мало защитников наверху, не слишком далеко
    const at = c => [cx(own(c)), cy(own(c))], far = c => hyp(at(c)[0] - e.x, at(c)[1] - e.y); let best = null, cost = 1e9;
    // как в истории: сначала стена, чтобы сделать пролом; по башням, только если стен не осталось
    const by = c => { const t = own(c); for (const d of AROUND) { const g = near(t, d); if (g >= 0 && 'tgoKk'.includes(kinds[g]) && kinds[g] !== '.') return 9; } return 0; };
    const blind = c => DIR.some(d => { const g = near(own(c), d); return g >= 0 && kinds[g] === 'H'; }) ? HOUSE.blind : 0, guard = c => { const [x, y] = at(c); let n = 0; for (const m of men) if (!m.team && !m.dead && m.node >= CELLS && Math.abs(m.x - x) < 6 && Math.abs(m.y - y) < 6) n++; return Math.min(n, 12) * .8; };
    const holes = C.cells.map((k, c) => c).filter(c => 'wgt'.includes(C.cells[c]) && C.ruin(c)).map(at).concat(engines.filter(o => o !== e && (o.kind === 'catapult' || o.kind === 'belfry') && !o.dead && o.aim).map(o => at(o.aim.c)));      // рядом с проломом и с целью второй катапульты бить незачем
    const S = scheme, pal = S && (S.p === 'siege' || S.p === 'thrust') && !S.free && ruins() <= S.holes ? engines.find(o => o !== e && !o.dead && (o.kind === 'catapult' || o.kind === 'trebuchet') && o.aim && C.cells[o.aim.c] === 'w' && !C.ruin(o.aim.c)) : null;
    // бьют вместе в одну стену, пока она не рухнет
    const pals = c => { if (wave < FURY.from && !pal) return 0; let n = 0; for (const o of engines) if (o !== e && !o.dead && (o.kind === 'catapult' || o.kind === 'trebuchet') && o.aim && (o.aim.a || o.aim).c === c) n++; return n && n < FURY.pack && C.cells[c] === 'w' ? -60 : 0; };
    const torn = c => { const [x, y] = at(c); return holes.some(h => hyp(h[0] - x, h[1] - y) < 11) ? 16 : 0; };
    for (const list of ['w', 'gt']) { for (const c of aims(list)) { const q = far(c) * .8 + by(c) + blind(c) + guard(c) + (pals(c) || (pal ? 0 : torn(c))) + (S && S.spot ? hyp(at(c)[0] - S.spot[0], at(c)[1] - S.spot[1]) * 1.2 : 0) + (C.high(c) ? 6 : 0) - C.cracks(c) * 2; if (q < cost) { cost = q; best = c; } } if (best !== null) break; }
    if (best === null) return null; const t = own(best), a = { c: best, t, stop: e.node };
    if (ledge.length && e.kind === 'catapult' && e.up !== false) {      // каждую вторую вкатывают на скалу
      if (e.up === undefined) e.up = engines.filter(o => o.kind === 'catapult').indexOf(e) % 2 === 0; const low = groundZ(cx(t), cy(t)); let d = LEDGE.gun, s = -1; if (e.up) { const from = flood([e.node], 2, false, false); for (let g = 0; g < CELLS; g++) if (from.dist[g] < d && kinds[g] === '.' && groundZ(cx(g), cy(g)) > low + LEDGE.high && hyp(cx(g) - cx(t), cy(g) - cy(t)) < e.R.range && !(peril()[g] > 0) && !spoken(e, g, 10)) { d = from.dist[g]; s = g; } }
      if (s >= 0) { a.stop = s; a.near = s === e.node; return a; }
    }
    if (!e.R.speed) return far(best) > e.R.range ? null : a;
    // встаёт ближе к стене, но там, куда не достают арбалетчики; если такого места нет, то где меньше достают
    const bad = peril(); if (far(best) > e.R.range || bad[e.node] > 0 || !wide(e.node)) {
      const from = flood([e.node], 2, false, false); let d = 1e8; for (const roomy of [true, false]) { for (let g = 0; g < CELLS; g++) { if (!(from.dist[g] < 1e8) || kinds[g] !== '.' && g !== e.node) continue; const L = hyp(cx(g) - cx(t), cy(g) - cy(t)); if (L >= e.R.range) continue; const w = from.dist[g] + L * 2 + bad[g] * 40; if (w < d && !spoken(e, g, 10) && (!roomy || wide(g))) { d = w; a.stop = g; } } if (d < 1e8) break; }
      if (d >= 1e8 && far(best) > e.R.range) return null;
    }
    a.near = a.stop === e.node; return a;
  }
  const gone = e => e.aim.spare ? false : e.aim.logs ? !e.aim.logs.shut : C.ruin(e.aim.c) || e.kind === 'ram' && openGate(e.aim.c);
  // со стены, которая вот-вот рухнет, сыплются камешки
  let crumble = 0;
  function shed(dt) { if ((crumble -= dt) > 0) return; crumble = .5; for (const c of plots('wgt')) if (C.cracks(c) === 3 && rnd() < .5) { const g = own(c), d = DIR[rnd() * 4 | 0]; dust(cx(g) + d[0] * 1.7, cy(g) + d[1] * 1.7, zb(g) + 1 + rnd() * 3.5, 1, .8); } }
  // ---- большие арбалеты. Цель та, где стрела заденет больше людей; mate: свои, чтобы искать среди чужих
  // сколько человек стоит вдоль полёта: первая цель и те, кто за ней
  function inLine(x, y, tx, ty, tz, team, list) {
    const L = hyp(tx - x, ty - y) || 1, c = (tx - x) / L, s = (ty - y) / L, out = [];
    for (const m of list) if (m.team !== team && !m.dead && !(m.hide > 0)) { const a = (m.x - x) * c + (m.y - y) * s - L, b = Math.abs((m.y - y) * c - (m.x - x) * s); if (a > -2.5 && a < BOLT.deep && b < BOLT.wide && Math.abs(m.z - tz) < 1.6) out.push([a, m]); }
    return out.sort((a, b) => a[0] - b[0]);
  }
  function pick(b, team, range, near) {
    const list = men.filter(m => m.team !== team && !m.dead && !(m.hide > 0)), from = { x: b.x, y: b.y, z: b.z, node: b.node }; let best = null, top = 0;
    const ok = e => { const L = hyp(e.x - b.x, e.y - b.y); return L < range && L > near ? L : 0; };
    if (!team) for (const e of engines) { const L = !e.dead && ok(e); if (L) { const w = (e.kind === 'ballista' ? 2.95 : e.kind === 'catapult' ? 2.4 : e.dug >= 0 ? 2.7 : 1.3) - L * .005; if (w > top && sees(from, e)) { top = w; best = e; } } }
    for (let i = 0; i < 24 && list.length; i++) {
      const e = list[rnd() * list.length | 0], L = ok(e); if (!L) continue; let w = Math.min(BOLT.through, inLine(b.x, b.y, e.x, e.y, e.z, team, list).length) - L * .01 + (rides(e.kind) ? 1 : 0);
      if (team) { if (e.node >= CELLS) { w += 1; if (kinds[e.node - CELLS] === 't') w -= .7; } if (bows.some(o => !o.dead && sub(e, o.x, o.y) < 3)) w += 1.2; }
      if (w > top && !(e.leg && e.leg.lad) && sees(from, e)) { top = w; best = e; }
    }
    return best;
  }
  function bolt(b, e, team, hit) {
    const L = hyp(e.x - b.x, e.y - b.y), T = L / BOLT.speed + .05, lead = e.engine ? 0 : T, X = e.x + (e.vx || 0) * lead, Y = e.y + (e.vy || 0) * lead, off = e.engine ? 0 : (rnd() + rnd() - 1) * BOLT.spread * (.5 + L / 40), c = (X - b.x) / L, s = (Y - b.y) / L;
    arrows.push({ a: [b.x + c * 1.4, b.y + s * 1.4, b.z + 1.75], b: [X - s * off, Y + c * off, e.z + (e.engine ? 1.3 : 1)], t: 0, T, bend: L * .035, big: { team, hit, x: b.x, y: b.y, e: e.engine ? e : null } }); b.rest = b.wait; b.shot = clock; b.target = null; hear('bolt', b.x, b.y);
  }
  function pierce(a) {
    const o = a.big, [x, y, z] = a.b; if (o.e) { if (!o.e.dead) hurt(o.e, BIG.wood / o.e.R.blade); return; } if (o.team) jolt(x, y, z - 1, 2.6, BIG.bolt);
    let left = o.team ? RULES.engines.ballista.through : BOLT.through, d = o.hit * (.85 + rnd() * .3); for (const [, m] of inLine(o.x, o.y, x, y, z - 1, o.team, men)) { if (!left) break; if (o.team && m.node >= CELLS && rnd() > (kinds[m.node - CELLS] === 't' ? BOLT.cover : BOLT.teeth)) continue; hurt(m, d); d *= BOLT.less; left--; }
  }
  // навести и выстрелить: общая часть для своих и чужих
  function serve(b, team, range, near, hit, dt) {
    b.rest -= dt; const e = b.target; if (e && (e.dead || e.hide > 0 || hyp(e.x - b.x, e.y - b.y) > range + 3)) b.target = null;
    if (b.rest < 2.5 && (b.look -= dt) < 0) { b.look = .5; b.target = pick(b, team, range, near) || null; }
    if (b.target) { const w = Math.atan2(b.target.y - b.y, b.target.x - b.x), ready = turn(b, w, dt * 1.4); if (ready && b.rest <= 0 && Math.abs(Math.atan2(Math.sin(w - b.face), Math.cos(w - b.face))) < .05) bolt(b, b.target, team, hit); }
    return !!b.target;
  }
  const facing = e => { const off = ((e.face / (Math.PI / 4) - e.dir + 4) % 8 + 8) % 8 - 4; if (Math.abs(off) > .6) e.dir = (Math.round(e.face / (Math.PI / 4)) % 8 + 8) % 8; };
  function runBig(e, dt) {
    if (e.dead) { e.pic = 2; return; } e.node0 = e.node; e.wait = e.R.rest;
    if (mode === 'battle' && !result) {
      if (!e.aim || e.idle > 7) { e.idle = 0; e.aim = aimBig(e); }
      if (!e.aim) e.go = 0; else if (!e.aim.near) e.aim.near = drive(e, e.aim.stop, dt); else if (serve(e, 1, e.R.range, e.R.near, e.R.hit, dt)) e.idle = 0; else e.idle = (e.idle || 0) + dt;
    } else if (result === 'win') wheel(e, e.x - 10, e.y, dt);
    e.z = groundZ(e.x, e.y); e.pic = e.shot && e.rest > 2.5 ? 1 : 0; facing(e);
  }
  // встаёт там, откуда достаёт до людей на стене, поодаль от других машин; если стрелять не в кого, подъезжает к другим
  function aimBig(e) {
    const from = flood([e.node], 2, false, false), up = new Map(); for (const m of men) if (!m.team && !m.dead) { const n = m.node >= CELLS ? 2 : .3, k = m.node % CELLS; up.set(k, (up.get(k) || 0) + n); } if (!up.size) return null;
    let best = null, cost = 1e8; const was = e.aim && e.aim.stop;
    for (let g = 0; g < CELLS; g++) {
      if (!(from.dist[g] < 1e8) || kinds[g] !== '.' || g === was) continue; let n = 0, near = 1e9; for (const [k, v] of up) { const L = hyp(cx(k) - cx(g), cy(k) - cy(g)); near = Math.min(near, L); if (L < e.R.range - 2) n += v; } if (!n || near < e.R.seek * .85) continue;
      if (spoken(e, g, 9)) continue; const w = from.dist[g] - Math.min(n, 12) * 2 + (wide(g) ? 0 : 60); if (w < cost) { cost = w; best = { stop: g }; }
    }
    return best;
  }
  // свои: стоят на башне или на стене, обслуживают их двое солдат рядом
  let bows = [];
  function setBows() {
    const old = bows; bows = [];
    C.cells.forEach((k, c) => { const v = C.pot(c); if (v !== 2 && v !== 4) return; const n = own(c), was = old.find(b => b.n === n); if (was) { was.z = topZ(n); was.dead = v === 4; bows.push(was); return; } const b = { bow: true, kind: 'ballista', n, node: n + CELLS, x: cx(n), y: cy(n), z: topZ(n), face: 0, dir: 0, pic: 0, rest: 2, wait: BIG.rest, look: rnd() * .4, target: null, shot: 0, go: 0, crew: 0, wear: 0, dead: v === 4 }; b.face = b.out = outward({ node: b.node, x: b.x, y: b.y, home: [b.x, b.y, b.node] }); facing(b); bows.push(b); });
  }
  // арбалет сломан: до конца боя он молчит, после победы его чинят, после поражения он снова цел
  const hear = (k, x, y, vol = 1) => { if (heard.length < 40) heard.push([k, x, y, vol]); };      // что слышно, играет game.js
  function snap(b) { hear('crack', b.x, b.y, .8); b.dead = true; b.crew = 0; b.target = null; C.snap(plot(b.n)); dust(b.x, b.y, b.z + 1, 6, 1.3); events.push({ snapped: true }); }
  const jolt = (x, y, z, r, p) => { for (const b of bows) if (!b.dead && Math.abs(b.z - z) < 2.5 && sub(b, x, y) < r && rnd() < p) snap(b); };
  // враг залез к арбалету, а наших рядом нет: рубит
  function hack(b, dt) {
    let near = null; for (const m of men) { if (m.dead || m.leg || m.hide > 0 || m.node < CELLS || Math.abs(m.z - b.z) > 1.5) continue; const L = sub(m, b.x, b.y); if (!m.team) { if (L < BIG.guard) return; } else if (L < BIG.reach && !shoots(m.kind) && !(m.down > 0) && !(m.foe && !m.foe.dead)) (near = near || []).push([L, m]); }
    if (!near) return; near.sort((p, q) => p[0] - q[0]); for (const [L, m] of near.slice(0, BIG.axes)) { m.hack = b; m.hackAt = clock + .2; if (L < 2.4) b.wear += dt / BIG.chop; }
    if (b.wear >= 1) snap(b);
  }
  function runBows(dt, war) {
    for (const b of bows) {
      b.crew = 0; if (b.dead) { b.pic = 2; if (mode === 'peace') b.face = b.out; facing(b); continue; } if (war) hack(b, dt); if (war && !b.dead) {
        const hands = []; for (const m of men) if (!m.team && !m.dead && !m.leg && !m.march && !(m.hide > 0) && m.node >= CELLS && Math.abs(m.z - b.z) < 1.5 && sub(m, b.x, b.y) < BIG.near && !(m.foe && !m.foe.dead && gap(m, m.foe) < STAT[m.kind].reach + .3)) hands.push([sub(m, b.x, b.y) + (m.serve > clock ? -2 : shoots(m.kind) ? 1 : 0), m]);
        if (hands.length) { b.crew = Math.min(hands.length, BIG.men); hands.sort((p, q) => p[0] - q[0]); for (let i = 0; i < b.crew; i++) hands[i][1].serve = clock + .3; serve(b, 0, kinds[b.n] === 't' ? BIG.tower : BIG.range, BIG.close, BIG.hit, b.crew < BIG.men ? dt / 2 : dt); }      // один справляется вдвое медленнее
      } else if (mode === 'peace') { b.rest = 2; b.shot = 0; b.wear = 0; b.target = null; b.face = b.out; }
      b.pic = b.shot && b.rest > 2.5 ? 1 : 0; facing(b);
    }
  }
  // ---- требушеты: чередуют камень и огонь, чем стрелять, решает расчёт
  let trebs = [];
  const machines = () => trebs.length ? engines.concat(trebs) : engines;
  function setTrebs() {
    const old = trebs; trebs = [];
    C.cells.forEach((k, c) => { if (C.pot(c) !== 3) return; const n = own(c), was = old.find(e => e.c === c && !e.dead), x = cx(n) + 2, y = cy(n) + 2; if (was) { trebs.push(was); return; } const t0 = threat(x, y), w = Math.atan2(t0.y - y, t0.x - x), e = { engine: true, mine: true, team: 0, kind: 'trebuchet', c, R: TREB, x, y, z: groundZ(x, y), node: cellOf(x, y), hp: TREB.hp, dead: 0, face: w, out: w, dir: 0, pic: 0, roll: 0, go: 0, rest: TREB.first, swing: 0, flame: false, lit: 1, crew: [] }; e.dir = (Math.round(w / (Math.PI / 4)) % 8 + 8) % 8; crewOf(e); trebs.push(e); });
    for (const e of old) if (e.dead && mode === 'battle') trebs.push(e);
  }
  const ground = (x, y) => { const g = cellOf(x, y); return g < 0 ? 0 : TOP[kinds[g]] ? topZ(g) : groundZ(x, y); };
  // самая густая толпа чужих, до которой достаёт; flight: сколько лететь, чтобы взять упреждение
  function crowd(e, least) {
    const list = men.filter(m => m.team !== e.team && !m.dead && !m.leg && !(m.hide > 0)), slow = Math.max(1, Math.floor(list.length / 40)); let best = null;
    for (let i = Math.floor(rnd() * slow); i < list.length; i += slow) { const m = list[i], L = sub(m, e.x, e.y); if (L < e.R.near || L > e.R.range) continue; let n = 0, vx = 0, vy = 0; for (const o of list) if (Math.abs(o.x - m.x) < 2.6 && Math.abs(o.y - m.y) < 2.6 && Math.abs(o.z - m.z) < 2) { n++; vx += o.vx || 0; vy += o.vy || 0; } if (n >= least && (!best || n > best.n)) best = { n, x: m.x + vx / n * L / 19, y: m.y + vy / n * L / 19 }; }
    return best;
  }
  function aimTreb(e) {
    const far = o => hyp(o.x - e.x, o.y - e.y), ok = o => { const L = far(o); return L > e.R.near && L < e.R.range; };
    if (!e.team) {                          // свой: сначала машины врага, а когда их нет, толпа
      const w = { trebuchet: 4, catapult: 3.4, ballista: 2.6, ram: 2.2, sow: 3, belfry: 5 }; let best = null, top = 0; if (e.flame) { const q = crowd(e, TREB.crowd); if (q && !men.some(m => !m.team && !m.dead && sub(m, q.x, q.y) < 5)) return q; } for (const o of engines) if (!o.dead && ok(o)) { const v = w[o.kind] + (o.go > .05 ? -1.5 : 0) + (1 - o.hp / o.R.hp); if (v > top) { top = v; best = o; } }
      if (best) return { x: best.x, y: best.y, e: best }; const q = crowd(e, TREB.crowd); return q && !men.some(m => !m.team && !m.dead && sub(m, q.x, q.y) < 5) ? q : null;
    }
    if (e.flame) {                          // огонь: по машине игрока, по мосту и створкам, по людям на стене и во дворе
      const own_ = trebs.find(o => !o.dead && ok(o)), q = crowd(e, 3), g = aims('g').find(c => !openGate(c) && ok({ x: cx(own(c)), y: cy(own(c)) })); const list = []; if (own_) list.push([4, own_]); if (q) list.push([Math.min(q.n, 6), q]); if (g !== undefined) { const t = own(g), b = [...bridges.values()].find(b => b.t === t && !b.cut); list.push([3.5, b ? { x: cx(b.g), y: cy(b.g), gate: true } : { x: cx(t) + (e.x - cx(t)) / far({ x: cx(t), y: cy(t) }) * 2.6, y: cy(t) + (e.y - cy(t)) / far({ x: cx(t), y: cy(t) }) * 2.6 }]); }
      const roofs = aims('w').filter(c => C.fit(c) && !alight.has(own(c)) && ok({ x: cx(own(c)), y: cy(own(c)) })); if (roofs.length) { const g = own(roofs[rnd() * roofs.length | 0]); list.push([3, { x: cx(g), y: cy(g) }]); }
      const yards = flammable().filter(c => !blaze.has(c) && ok({ x: heart(c)[0], y: heart(c)[1] })); if (yards.length) { const [x, y] = heart(yards[rnd() * yards.length | 0]); list.push([COURT.aim, { x, y }]); }
      for (let i = list.length - 1; i >= 0; i--) if (men.filter(m => m.team && !m.dead && sub(m, list[i][1].x, list[i][1].y) < 4).length > 3) list.splice(i, 1);      // по своим не бьёт
      if (list.length) { let sum = list.reduce((s, q) => s + q[0], 0) * rnd(); for (const [w, q] of list) if ((sum -= w) <= 0) return q; }
    }
    const a = aimCatapult(e); return a ? { x: cx(a.t), y: cy(a.t), a } : null;
  }
  function hurl(e) {
    hear('hurl', e.x, e.y, 1.2);
    const q = e.aim, fire = e.flame && !q.a, a0 = [e.x + Math.cos(e.face) * 1.5, e.y + Math.sin(e.face) * 1.5, e.z + 12.5], L = hyp(q.x - e.x, q.y - e.y), T = L / 19 + .4; e.flame = !e.flame;
    if (q.a && !fire) { const miss = rnd() < e.R.miss, k = miss ? 3.5 + rnd() * 4 : 1.9, x = q.x + (e.x - q.x) / L * k + (rnd() - .5) * 2, y = q.y + (e.y - q.y) / L * k + (rnd() - .5) * 2; stones.push({ a: a0, b: [x, y, miss ? ground(x, y) : zb(q.a.t) + 1.5 + rnd() * 3], t: 0, T, bend: L * .2, c: miss ? -1 : q.a.c, hit: e.R.hit, size: .72, shell: { team: e.team, by: e } }); return; }
    const w = rnd() * 6.3, r = TREB.off * (rnd() + rnd()) * .7, x = q.x + Math.cos(w) * r, y = q.y + Math.sin(w) * r; stones.push({ a: a0, b: [x, y, ground(x, y)], t: 0, T, bend: L * .2, c: -1, size: fire ? .6 : .72, fire, shell: { team: e.team, by: e } });
  }
  function runTreb(e, dt) {
    if (e.dead) { e.pic = 3; return; } const war = mode === 'battle' && !result;
    if (e.swing > 0) { e.swing -= dt; e.pic = 1; if (e.swing <= 0) { hurl(e); e.shot = true; e.rest = e.R.rest; } return; }
    if (war) {
      e.rest -= dt; if (!e.team) { let n = 0; for (const m of foot) if (m.node < CELLS && Math.abs(m.x - e.x) < 14 && Math.abs(m.y - e.y) < 14 && boxGap(m, e) < 1.6) n++; if (n) hurt(e, Math.min(n, 6) * TREB.chop * dt / e.R.blade); if (e.dead) return; }      // враг во дворе рубит машину
      if (e.rest < 6 && (e.look = (e.look || 0) - dt) < 0) { e.look = 1.5; e.aim = aimTreb(e); }
      if (e.aim && e.rest < 6) { const w = Math.atan2(e.aim.y - e.y, e.aim.x - e.x), d = Math.atan2(Math.sin(w - e.face), Math.cos(w - e.face)); e.face += clamp(d, -dt * .3, dt * .3); if (e.rest <= 0 && Math.abs(d) < .1) e.swing = .32; }
    } else if (mode === 'peace' && e.mine) { e.rest = TREB.first; e.shot = false; e.face = e.out; }
    e.pic = e.shot && e.rest > e.R.rest * .45 ? 2 : 0; facing(e);
  }
  // снаряд упал: камень давит людей и ломает машины, огонь поджигает землю и всё деревянное
  function impact(a) {
    hear(a.fire ? 'flame' : 'stone', a.b[0], a.b[1], a.fire ? 1 : .7); const [x, y, z] = a.b, g = cellOf(x, y); if (!a.fire) {
      jolt(x, y, z, 2.4, BIG.shell); dust(x, y, z, 9, 1.8); for (const m of men) if (!m.dead && Math.abs(m.z - z) < 2.5 && sub(m, x, y) < TREB.area) { m.down = Math.max(m.down || 0, 1); m.act = 0; hurt(m, TREB.man * (.7 + rnd() * .6)); } for (const w of woods.slice()) if (hyp(cx(w) - x, cy(w) - y) < 2.8) hew(w, 60); for (const c of farmsLeft()) if (C.YARD.includes(C.cells[c]) && edgeTo({ x, y }, c) < .8) { const r = C.hit(c, COURT.stone); if (r === 2) gutted(c); else if (r) events.push({ c }); }
      for (const e of machines()) if (!e.dead && e !== a.shell.by && Math.abs(e.z - z) < 3 && boxGap({ x, y }, e) < 1) hurt(e, TREB.wood * (.8 + rnd() * .4) / e.R.blade); return;
    }
    for (let i = 0; i < 9; i++) { const w = rnd() * 6.3; puffs.push({ fire: true, x: x + Math.cos(w) * .8, y: y + Math.sin(w) * .8, z: z + rnd() * 1.2, vx: Math.cos(w) * 3, vy: Math.sin(w) * 3, vz: 2 + rnd() * 3, r: 1 + rnd() * .9, t: 0, life: .5 + rnd() * .4 }); }
    for (let i = 0; i < 4; i++) smoke(x + rnd() - .5, y + rnd() - .5, z + 1.5, 1.5);
    for (const m of men) if (!m.dead && Math.abs(m.z - z) < 2.5 && sub(m, x, y) < SHELL.r) hurt(m, SHELL.splash * (.7 + rnd() * .6));
    jolt(x, y, z, SHELL.r, BIG.fire); fires.push({ x, y, z: z + .05, r: SHELL.r, t: 0, life: SHELL.life, node: g, top: TOP[kinds[g]] ? true : false }); ladderStamp++; for (const c of flammable()) if (edgeTo({ x, y }, c) < 1.6) blaze.set(c, COURT.blaze); kindleAt(x, y, SHELL.r); for (const c of plots('w')) if (C.fit(c) && hyp(cx(own(c)) - x, cy(own(c)) - y) < SHELL.r + 1.6 && Math.abs(topZ(own(c)) - z) < 4) alight.set(own(c), HOARD.fire);
    for (const c of plots('g')) { const t = own(c); if (hyp(cx(t) - x, cy(t) - y) > 5.6) continue; const b = [...bridges.values()].find(b => b.t === t && !b.cut && b.up > .5); if (b) { b.rope += SHELL.rope; for (let i = 0; i < 3; i++) smoke(cx(t) + b.d[0] * 2, cy(t) + b.d[1] * 2, zb(t) + 1.5 + i, 1.2); } else batter(c, SHELL.leaf, BARS.fire); }
    for (const [w] of [...planks]) if (hyp(cx(w) - x, cy(w) - y) < SHELL.reach && !men.some(m => !m.dead && m.node === w)) { planks.delete(w); toGoal = null; for (const q of squads) if (q.team) q.planAt = Math.min(q.planAt, clock + rnd()); }
    for (const [k, l] of [...ladders]) if (!l.busy && !l.deck && hyp(l.foot[0] - x, l.foot[1] - y) < SHELL.reach) { ladders.delete(k); claims.delete(k); ladderStamp++; }
    for (const o of [...gear]) if (!o.up && hyp(o.x - x, o.y - y) < SHELL.reach) { for (const m of o.crew) if (m.bear === o) m.bear = null; release(o); gear = gear.filter(e => e !== o); }
  }
  // ломать тарану больше нечего, проход открыт: люди бросают его, берутся за мечи и идут со всеми
  function quit(e) {
    const spots = e.crew.map(m => [m.x, m.y, cellOf(m.x, m.y)]).map(p => p[2] >= 0 && walk(p[2], true) && flagField(true).dist[p[2]] < 1e8 ? p : [cx(e.node), cy(e.node), e.node]); e.dead = clock || 1; e.quit = [-1, 0, 1].some(i => [-1, 0, 1].some(j => { const g = cellOf(e.x + i * 4, e.y + j * 4); return g < 0 || !walk(g, true); })) ? 2 : 1;      // 2: стоит в узком месте, люди протискиваются мимо
    if (!spots.length) return; const q = makeSquad(1, 'sword', spots), o = squads.find(o => o.team && o !== q && afoot(o)); q.camp = o && o.camp; q.start = clock; for (const m of q.men) m.face = m.want = e.face;
  }
  function runEngine(e, dt) {
    e.stay = e.go > .05 ? 0 : (e.stay || 0) + dt; e.go = 0; if (e.kind === 'ballista') return runBig(e, dt); if (e.kind === 'trebuchet') return runTreb(e, dt); if (e.kind === 'sow') return runSow(e, dt); if (e.kind === 'belfry') return runBelfry(e, dt); if (e.dead) { e.pic = e.quit ? 0 : e.kind === 'ram' ? 4 : 9; return; }
    if (mode === 'battle' && !result) {
      if ((e.look -= dt) < 0 || e.aim && gone(e)) { if (!e.aim || e.aim.wait || e.aim.spare || gone(e)) e.aim = e.kind === 'ram' ? aimRam(e) : aimCatapult(e); e.look = 3; }
      const a = e.aim;
      if (e.kind === 'ram') {
        if (a || !(flagField(true).dist[e.node] < 1e8)) e.idle = 0; else if ((e.idle = (e.idle || 0) + dt) > 2.5) return quit(e);
        let there = false;
        if (a && (a.wait || a.spare) && road && hyp(e.x - cx(road.t), e.y - cy(road.t)) < RAMS.far) { /* ров ещё не засыпан: стоит поодаль от стрел */ } else if (a && a.spare) drive(e, a.stop, dt); else if (a) { const [X, Y] = stand(a); there = hyp(X - e.x, Y - e.y) < .3; if (!there) { if (e.node === a.stop) wheel(e, X, Y, dt); else drive(e, a.stop, dt); } else if (!turn(e, Math.atan2(a.d[1], a.d[0]), dt)) there = false; }
        if (a && (a.wait || a.spare)) there = false; if (there) { e.rest -= dt; if (e.rest <= 0) { e.rest = e.R.rest; hear('ram', cx(a.t), cy(a.t), a.fence ? .6 : 1); if (a.logs) hitLogs(a.logs, e.R.hit * GAP.ram); else if (a.fence) hew(a.t, e.R.hit * FENCE.ram); else if (C.cells[a.c] === 'g') batter(a.c, e.R.hit); else smash(a.c, e.R.hit * (C.talus(a.c) ? TALUS.ram : 1)); dust(cx(a.t) - a.d[0] * 2, cy(a.t) - a.d[1] * 2, zb(a.t) + 1.2, 3, .9); } } else e.rest = Math.min(e.R.rest - .4, Math.max(e.rest, 1.5));
        e.pic = there && e.rest < 1 ? 2 : there && e.rest > e.R.rest - .35 ? 3 : Math.floor(e.roll / .25) % 2;
      } else {
        if (a && (a.near || (a.near = drive(e, a.stop, dt))) && turn(e, Math.atan2(cy(a.t) - e.y, cx(a.t) - e.x), dt)) { e.rest -= dt; if (e.rest <= 0) { e.rest = e.R.rest; shoot(e, a); } } else e.rest = Math.max(e.rest, 2);
        const q = e.R.rest - e.rest; e.pic = q < .12 && e.shot ? 7 : q < 2.2 && e.shot ? 8 : q < 3.4 && e.shot ? 7 : 5 + Math.floor(e.roll / .4) % 2;
      }
    } else if (result === 'win') wheel(e, e.x - 10, e.y, dt);
    e.z = groundZ(e.x, e.y); const off = ((e.face / (Math.PI / 4) - e.dir + 4) % 8 + 8) % 8 - 4; if (Math.abs(off) > .6) e.dir = (Math.round(e.face / (Math.PI / 4)) % 8 + 8) % 8;
  }
  // камень катапульты: башне и воротам вдвое меньше, стоящих наверху может ранить и сбить
  // камень в ворота разбивает и створки, если их не прикрывает поднятый мост
  function split(c) { const t = own(c); if (kinds[t] === 'g' && ![...bridges.values()].some(b => b.t === t && !b.cut && b.up > .5)) batter(c, GATE.stone, BARS.stone); }
  function crash(a) {
    hear('stone', a.b[0], a.b[1]);
    const g = own(a.c), R = RULES.engines.catapult, k = C.cells[a.c];
    for (const m of men) if (!m.dead && !m.team && !m.leg && m.node === g + CELLS && rnd() < R.knock) { m.down = 1.2; m.act = 0; hurt(m, R.wound * (.6 + rnd() * .8)); }
    jolt(cx(g), cy(g), topZ(g), 1, a.hit > 60 ? BIG.shell : BIG.stone); const roof = roofed(g + CELLS); smash(a.c, a.hit * (k === 'w' ? roof ? HOARD.wall : 1 : R.tower)); if (roof && !C.ruin(a.c)) crushFit(a.c, a.hit); if (k === 'g') split(a.c);
  }
  function shoot(e, a) {
    hear('hurl', e.x, e.y); e.shot = true; const miss = rnd() < e.R.miss, dx = e.x - cx(a.t), dy = e.y - cy(a.t), L = hyp(dx, dy), k = miss ? 4 + rnd() * 5 : 1.9, x = cx(a.t) + dx / L * k + (rnd() - .5) * 2, y = cy(a.t) + dy / L * k + (rnd() - .5) * 2;
    stones.push({ a: [e.x + Math.cos(e.face), e.y + Math.sin(e.face), e.z + 7.5], b: [x, y, miss ? groundZ(x, y) : zb(a.t) + 1.5 + rnd() * 3], t: 0, T: L / 21, bend: L * .24, c: miss ? -1 : a.c, hit: e.R.hit * clamp(FURY.power[0] - (L - 35) / (e.R.range - 35) * (FURY.power[0] - FURY.power[1]), FURY.power[1], FURY.power[0]) });
  }
  // удар по створкам. Выбиты: проход открыт, башня над ними стоит
  // ворота открылись: отряды под стеной бросают лестницы и бегут туда. Кто уже лезет, долезет
  const RUSH = 45;      // на сколько метров крюка ради открытых ворот согласны
  function rush() { for (const q of squads) if (q.team && !q.fort && !q.sly && afoot(q) && !(q.watch && (q.post_ || q.watch.brace)) && q.men.some(m => !m.dead && m.node < CELLS && !m.leg && !ahead(m.node))) { if (q.ladder) release(q.ladder); if (q.task && q.task.t >= 0 && q.task.unbar === undefined) setTask(q, null); q.hold = false; q.planAt = clock + rnd() * .8; } }
  function batter(c, n, hard = 1) { const r = C.hitLeaf(c, n, hard); if (r > 1) hear('crack', cx(own(c)), cy(own(c)), 1.2); if (r === 3) { events.push({ grate: c }); dust(cx(own(c)), cy(own(c)), topG(own(c)) + 1, 9, 1.4); } if (r !== 2) return; events.push({ c, leaf: true }); survey(); ladderStamp++; toGoal = null; dust(cx(own(c)), cy(own(c)), topG(own(c)) + 1, 9, 1.4); rush(); }
  // удар по частоколу или кольям; рухнуло: проход открыт
  function hew(g, n) { if (kinds[g] !== 'i' && kinds[g] !== 'y') return; const c = plot(g); if (C.hit(c, n) !== 2) return; hear('crack', cx(g), cy(g), .6); alight.delete(g); events.push({ fell: true, c }); dust(cx(g), cy(g), zb(g) + .8, 7, 1.2); survey(); ladderStamp++; toGoal = null; if (track && track.w === g) towerAt = 0; for (const q of squads) if (q.team) { if (q.task && q.task.hew === g) setTask(q, null); q.planAt = Math.min(q.planAt, clock + rnd() * .5); } for (const e of engines) if (e.kind === 'ram') e.look = 0; }
  // навес сломан или сгорел
  function crushFit(c, n) { if (!C.hitFit(c, n)) return; const g = own(c); hear('crack', cx(g), cy(g)); alight.delete(g); events.push({ fell: true, c, roof: true }); ladderStamp++; toGoal = null; dust(cx(g), cy(g), topZ(g) + .5, 10, 1.6); }
  function kindleAt(x, y, r) { for (const g of woods) if (!alight.has(g) && hyp(cx(g) - x, cy(g) - y) < r + 1.6) alight.set(g, FENCE.fire); }
  function runWoods(dt) {
    if (woods.length) for (const f of fires) if (f.t < f.life && !f.top) kindleAt(f.x, f.y, f.r - .8);
    for (const [g, t] of alight) { if (t <= 0) { alight.delete(g); continue; } alight.set(g, t - dt); const roof = kinds[g] === 'w'; if (rnd() < dt * 3) smoke(cx(g) + (rnd() - .5) * 2, cy(g) + (rnd() - .5) * 2, zb(g) + (roof ? 8 + rise(g) : 1.8), 1.2); if (roof) crushFit(plot(g), HOARD.burn * dt); else hew(g, FENCE.burn * dt); }
  }
  // ---- подкоп: навес ставят в нескольких клетках от стены и роют к ней ход. Вода, скала и голый камень не пускают
  // откуда и куда можно рыть: { c, t: стена, d: внутрь, g: где встать, L: сколько метров рыть }
  function digSpots() {
    const o = []; if (keep < 0 || C.crag) return o; const out = outside();
    for (const c of aims('wt')) {
      if (C.hard(c)) continue;
      const t = own(c); for (const d of DIR) {
        const inn = near(t, d); if (inn < 0 || out[inn] || kinds[inn] === 'm' || TOP[kinds[inn]] && !isKeep(inn)) continue; let g = t;
        for (let n = 1; n <= 7; n++) {
          g = near(g, [-d[0], -d[1]]); if (g < 0 || !out[g] || !'.iyr'.includes(kinds[g]) || open[g] !== '0' || C.rocky(plot(g)) || C.hard(plot(g)) || Math.abs(groundZ(cx(g), cy(g)) - zb(t)) > 5) break;
          if (RULES.engines.sow.cells.includes(n) && kinds[g] === '.' && walk(g, 2)) o.push({ c, t, d, g, L: n * 4 - 5 });
        }
      }
    }
    return o;
  }
  function aimSow(e) {
    const from = flood([e.node], 2, false, false), busy_ = posts_(e); let best = null, cost = 1e8;
    for (const o of digSpots()) {
      if (!(from.dist[o.g] < 1e8) || engines.some(q => q !== e && !q.dead && q.aim && (q.kind === 'sow' && q.aim.c === o.c || q.aim.stop !== undefined && q.dug >= 0 && hyp(cx(q.aim.stop) - cx(o.g), cy(q.aim.stop) - cy(o.g)) < 9))) continue;
      if (!roomy(e, busy_, [cx(o.g), cy(o.g), Math.atan2(o.d[1], o.d[0])])) continue; const x = cx(o.t), y = cy(o.t); let n = 0; for (const m of men) if (!m.team && !m.dead && hyp(m.x - x, m.y - y) < 12) n++;
      const q = from.dist[o.g] + o.L * .8 + n * .7 + (C.talus(o.c) ? 25 : 0) - (kinds[o.t] === 't' ? 6 : 0) - C.cracks(o.c) * 3; if (q < cost) { cost = q; best = { ...o, stop: o.g }; }
    }
    return best;
  }
  function runSow(e, dt) {
    if (e.dead) { e.pic = e.quit ? 0 : 2; if (e.dug >= 0 && !e.over) { e.over = true; if (!e.quit) events.push({ sapEnd: true }); } return; }
    if (mode === 'battle' && !result) {
      if (e.aim && C.ruin(e.aim.c)) { e.aim = null; if (e.dug >= 0) { e.over = true; e.scar = e.dug; e.dug = undefined; return quit(e); } }
      if ((e.look -= dt) < 0 && !(e.dug >= 0)) { e.look = 4; if (!e.aim || C.ruin(e.aim.c) || !walk(e.aim.g, 2)) e.aim = aimSow(e); }
      const a = e.aim; if (!a) { if (felling) e.idle = 0; else if ((e.idle = (e.idle || 0) + dt) > 3) return quit(e); } else {
        e.idle = 0;
        if (!(e.dug >= 0)) { if ((a.stop === e.node ? wheel(e, cx(a.g), cy(a.g), dt) : drive(e, a.stop, dt)) && turn(e, Math.atan2(a.d[1], a.d[0]), dt)) { e.dug = 0; e.set = e.R.set; e.trail = a; events.push({ sap: true }); } }
        else if (e.set > 0) e.set -= dt;
        else if (e.dug < a.L) {
          e.dug = Math.min(a.L, e.dug + e.R.dig * dt * (.35 + .65 * e.hp / e.R.hp) * (C.talus(a.c) ? e.R.talus : 1)); if ((e.pick = (e.pick || 0) - dt) < 0) { e.pick = 1.7; dust(e.x - a.d[0] * 4, e.y - a.d[1] * 4, e.z + .4, 1, .7); }
          if (e.dug >= a.L) { e.prop = e.R.prop; events.push({ sapFire: true }); }
        } else {      // крепь горит, дым идёт у подножия
          e.prop -= dt; if (rnd() < dt * 9) smoke(cx(a.t) - a.d[0] * 2.3 + (rnd() - .5) * 2.4 * (a.d[1] ? 1 : .4), cy(a.t) - a.d[1] * 2.3 + (rnd() - .5) * 2.4 * (a.d[0] ? 1 : .4), zb(a.t) + .4, 1.5);
          if (e.prop <= 0) { e.over = true; smash(a.c, 1e5); e.scar = e.dug; e.dug = undefined; return quit(e); }
        }
      }
    } else if (result === 'win') wheel(e, e.x - 10, e.y, dt);
    e.pic = Math.floor(e.roll / .25) % 2; e.z = groundZ(e.x, e.y); const off = ((e.face / (Math.PI / 4) - e.dir + 4) % 8 + 8) % 8 - 4; if (Math.abs(off) > .6) e.dir = (Math.round(e.face / (Math.PI / 4)) % 8 + 8) % 8;
  }
  // ---- осадная башня: её катят к стене, опускают мостик, и пехота выходит прямо на стену
  let steep = 0, decks = 0;           // decks: сколько мостиков опущено
  const slopes = (n, back, lean = 1) => { steep = lean; const f = flood([n], 2, false, !!back); steep = 0; return f; };      // куда башня проедет: круче steep не поднимется
  // стены, до которых она достаёт: { c, t: стена, d: внутрь, g: клетка у стены, stop: где стоять, x, y }
  function docks(e, bold = e && e.show) {
    const o = [], out = outside(), E = RULES.engines.belfry; if (keep < 0) return o;
    for (const c of aims('w')) {
      const t = own(c); if (!bold && (C.high(c) || C.talus(c)) || wickets.has(t)) continue;
      for (const d of DIR) {
        const g = near(t, [-d[0], -d[1]]), stop = g < 0 ? -1 : near(g, [-d[0], -d[1]]); if (stop < 0 || !out[g] || !out[stop]) continue;
        const k = e && e.tall, h0 = topZ(t) - groundZ(cx(stop) + d[0] * 1.5, cy(stop) + d[1] * 1.5), off = E.off[0] + E.off[1] * (k || h0 / E.deck), x = cx(t) - d[0] * off, y = cy(t) - d[1] * off, h = topZ(t) - groundZ(x, y); if (h > E.reach[0] && h < (bold ? E.bold[0] : E.reach[1]) && (!k || Math.abs(h - E.deck * k) < E.fit)) o.push({ c, t, d, g, stop, x, y, h });
      }
    }
    return o;
  }
  // дорога, если пехота расчистит её: частокол срубит, колья выдернет, ров засыплет
  const cleared = (n, lean) => { dig = true; axe = locked; const f = slopes(n, false, lean); dig = axe = false; return f; }, snag = g => kinds[g] === 'i' || kinds[g] === 'y' || kinds[g] === 'm' && !down(g);
  // дорога от поля к стене: последние клетки прямо к ней. way: все клетки от башни до стены
  function lane(o, from, dug) {
    if (dug && !(from.dist[o.stop] < 1e8)) return null; const way = [];
    let g = o.g, cost = 0, stop = false; for (let n = 1; n < 9 && g >= 0; n++, g = near(g, [-o.d[0], -o.d[1]])) {
      way.unshift(g); if (snag(g)) { if (!dug || bridged(g)) return null; stop = true; cost += kinds[g] === 'm' ? 45 * (1 - C.filled(plot(g))) : FENCE.cost * (1 - C.wood_(plot(g))); }
      else if (!walk(g, 2) || kinds[g] !== '.' && !'miy'.includes(C.cells[plot(g)])) return null;      // засыпанный ров, срубленный частокол и выдернутые колья уже дорога
      else if (n > 2 && from.dist[g] < 1e8) { if (dug) for (let b = from.next[g]; b >= 0; b = from.next[b]) way.unshift(b); return { way, cost: cost + from.dist[g] }; }
    }
    return null;
  }
  // что мешает башне первым: { w: клетка, d: с какой стороны к ней подходят, wait: где башне ждать }. Наискосок ей нужны свободными и соседние клетки
  const across = (a, b) => { const i = b % W - a % W, j = Math.floor(b / W) - Math.floor(a / W); return i && j ? [[near(a, [i, 0]), [i, 0]], [near(a, [0, j]), [0, j]], [b, [0, j]]] : [[b, [i, j]]]; };
  function firstSnag(way) {
    for (let k = 1; k < way.length; k++) {
      const hit = across(way[k - 1], way[k]).find(p => snag(p[0]));
      if (!hit) continue; let wait = -1; for (let n = k - 4; n >= 0 && wait < 0; n--) if (!walls.some(g => hyp(cx(g) - cx(way[n]), cy(g) - cy(way[n])) < WIT.off + 2) && wide(way[n])) wait = way[n];
      return { w: hit[0], d: hit[1], wait };
    }
    return null;
  }
  const wary = (x, y) => { let n = 0; for (const m of men) if (!m.team && !m.dead && hyp(m.x - x, m.y - y) < 9) n++; return n * .7; };
  function aimBelfry(e, dug) {            // dug: можно ли считать ров засыпанным, тогда это выбор дороги
    const from = dug ? cleared(e.node, e.lean) : slopes(e.node, false, e.lean), home = flagField(true), S = scheme && scheme.spot, busy_ = posts_(e); let best = null, cost = 1e8;
    for (const o of docks(e)) {
      if (vain(home, o.g, o.t) || engines.some(q => q !== e && !q.dead && q.aim && q.kind === 'belfry' && hyp(q.aim.x - o.x, q.aim.y - o.y) < 9) || !roomy(e, busy_, [o.x, o.y, Math.atan2(o.d[1], o.d[0])])) continue; const l = lane(o, from, dug); if (!l || !(from.dist[o.stop] < 1e8)) continue;
      const q = l.cost + wary(cx(o.t), cy(o.t)) + (home.dist[o.t + CELLS] < 1e8 ? home.dist[o.t + CELLS] * .25 : 30) + (roofed(o.t + CELLS) ? 10 : 0) + (C.high(o.c) ? 60 : 0) + (C.talus(o.c) ? 30 : 0) + (S ? hyp(cx(o.t) - S[0], cy(o.t) - S[1]) : 0) + (dug && dug.t === o.t ? -30 : 0);
      if (q < cost) { cost = q; best = { ...o, way: l.way, go: l.cost }; }
    }
    return best;
  }
  function belfryRoad(was) {
    for (const e of engines) if (e.kind === 'belfry' && !e.dead && !e.dock && !e.aim) { if (!was && aimBelfry(e)) continue; if (was && was.siege === e && snag(was.w) && !C.ruin(was.c) && clock - was.since < 60) return { w: was.w, d: was.d, wait: was.wait, c: was.c, t: was.t, siege: e, q: null }; const a = aimBelfry(e, was && was.siege === e ? was : true), s = a && firstSnag(a.way); if (s) return { ...s, c: a.c, t: a.t, siege: e, q: null }; } return null;
  }
  // башню строят под высоту той стены, к которой её повезут
  function build(e) { e.tall = 0; const a = aimBelfry(e, true); e.tall = a ? clamp(a.h / e.R.deck, .8, e.show ? e.R.bold[1] : 1.3) : 1; e.size = e.R.size.map(v => v * Math.min(e.tall, 1.3)); }
  // перед боем: лучший отряд пехоты с той же стороны забирается внутрь
  function aboard() {
    decks = 0; for (const q of squads) q.aboard = q.sail || null;
    for (const e of engines) if (e.kind === 'belfry') {
      build(e);       e.load = null; let best = null, d = 1e9; for (const q of squads) if (q.team && VAN[q.kind] && !q.raid && !q.aboard) { const L = hyp(q.men[0].x - e.x, q.men[0].y - e.y) - VAN[q.kind] * 12; if (L < d) { d = L; best = q; } }
      if (!best) continue; e.load = best; best.aboard = e; best.hold = false; best.start = 0; for (const o of gear) if (o.q === best) release(o);
    }
  }
  const rear = (e, k = 3.7 * e.tall) => [e.x - Math.cos(e.face) * k, e.y - Math.sin(e.face) * k];
  function boardUp(m, e, dt, v) { const [x, y] = rear(e), n = cellOf(x, y); if (sub(m, x, y) < 2.2 || clock > e.R.load) { m.hide = 1e9; m.foe = null; m.act = 0; return; } if (sub(m, x, y) < 9 || n < 0 || !(field(n, true).dist[m.node] < 1e8)) steer(m, x, y, dt, v * 1.2); else follow(m, field(n, true), dt, v * 1.2); }
  // кто ждёт мостика, идёт за башней следом
  function escort(m, dt, v) {
    const e = scheme && (scheme.p === 'storm' || scheme.p === 'thrust') && engines.find(e => e.kind === 'belfry' && !e.dead && e.aim); if (!e) return; const k = m.q.nook || { back: 7, w: 0 }, [x, y] = rear(e, 7 + m.back * 2), n = cellOf(x, y), c = Math.cos(e.face), s = Math.sin(e.face), w = m.side * 3 + k.w; if (n < 0 || !walk(n, true)) return;
    if (sub(m, e.x, e.y) < 22) m.shade = clock + .5; if (sub(m, x, y) > 8) { if (field(n, true).dist[m.node] < 1e8) follow(m, field(n, true), dt, v); } else if (sub(m, x - s * w, y + c * w) > 1.5) steer(m, x - s * w, y + c * w, dt, v * .8); else m.want = e.face;
  }
  // ---- охрана машин. Копейщики стоят у катапульт и требушетов и выходят навстречу коннице; часть пехоты идёт за тараном и ждёт, пока он выбьет ворота.
  // from: с какой волны, до волны two машины стерегут три отряда копейщиков, потом четыре: один у тарана, остальные у камнемётов; near: сколько метров от машины до строя, wide: на сколько метров один отряд прикрывает машины,
  // see: с какого расстояния встают лицом к коннице; party: какая доля пехоты идёт за тараном, wait: не дольше стольких секунд; few: столько пехоты вне охраны, иначе охрана тоже идёт на приступ
  const WATCH = { from: 5, two: 8, near: 4.5, wide: 24, see: 60, party: .7, wait: 210, few: 12, spike: .9, mates: 2, firm: .55, alarm: 32, calm: 46, step: 2.2, leash: 28 }; let watchAt = 0;
  const thrower = e => e.kind === 'catapult' || e.kind === 'trebuchet';
  const watchers = n => wave < WATCH.from ? 0 : Math.min(n, wave < WATCH.two ? 3 : 4), prime = () => [...engines.filter(e => !e.dead && e.kind === 'ram').slice(0, 1), ...engines.filter(e => !e.dead && thrower(e))];
  // уже в лагере копейщики стоят у своих машин
  function picket() {
    const guns = prime(), l = squads.filter(q => q.team && q.kind === 'spear' && !q.sail && !q.court); if (keep < 0) return;
    for (let i = 0; i < Math.min(watchers(guns.length), l.length); i++) { const e = guns[i], q = l[i], a = Math.atan2(e.y - cy(keep) - 2, e.x - cx(keep) - 2), c = Math.cos(a), s = Math.sin(a), at = q.men.map((_, k) => { const f = WATCH.near + 1 - Math.floor(k / 5) * 1.5, w = (k % 5 - 2) * 1.3, x = e.x + c * f - s * w, y = e.y + s * f + c * w, g = cellOf(x, y); return g >= 0 && walk(g, true) && !wet(g) ? [x, y, g] : [cx(e.node) + (k % 5 - 2) * .7, cy(e.node) + (k > 4 ? .8 : -.8), e.node]; }); q.watch = e; q.post_ = true; q.watchAt = 0; gear = gear.filter(o => o.owner !== q); q.men.forEach((m, k) => { [m.x, m.y, m.node] = at[k]; m.home = [...at[k]]; m.z = floor(m); m.face = m.want = a + Math.PI; }); }
  }
  function sentry() {
    if (wave < WATCH.from || clock < watchAt) return; watchAt = clock + 1; const out = outside(), free = q => assign(q, 'assault', { after: rnd(), wait: q.hold }), guns = prime(), ram = engines.find(e => e.kind === 'ram' && !e.dead && !e.quit && e.aim && !e.aim.spare), shut = !gaping() && scheme && 'thrust siege feint'.includes(scheme.p);
    const fit = (q, to) => q.team && afoot(q) && may(q, to) && !q.prize && alive(q) >= 5 && q.men.every(m => m.dead || m.node < CELLS && !m.leg && out[m.node]);
    for (const q of squads) if (q.watch) { const e = q.watch; if (e.brace) { if (alive(q) < 3 || !men.some(m => !m.team && !m.dead && rides(m.kind) && out[m.node] && sub(m, e.x, e.y) < WATCH.calm)) free(q); continue; } if (alive(q) < 3 || e.quit || e.dead && !(q.post_ && (q.watch = guns.find(g => sub(g, e.x, e.y) < WATCH.wide * 2))) && !(!q.post_ && shut && ram && (q.watch = ram)) || !q.post_ && !e.dead && (!shut || clock > q.watchAt + WATCH.wait || road && road.q === q)) free(q); }
    const guard = squads.filter(q => q.post_ && q.watch), rest = squads.reduce((n, q) => n + (q.team && !q.watch && afoot(q) ? alive(q) : 0), 0);
    if (rest < WATCH.few && !column.length && bout >= bouts) { for (const q of guard) free(q); } else {
      let need = watchers(guns.length) - guard.length;
      while (need-- > 0) { const bare = guns.filter(e => !guard.some(q => q.watch === e)); let best = null, e0 = null, d = 70; for (const q of squads) if (q.kind === 'spear' && fit(q, 'post')) { const [x, y] = heartOf(q); for (const e of bare) { const L = sub(e, x, y); if (L < d) { d = L; best = q; e0 = e; } } }
        if (!best) break; assign(best, 'post', { drop: 'all', e: e0 }); guard.push(best); }
    }
    if (ram && shut) for (const q of squads) if (q.offer === undefined && fit(q, 'escort')) { q.offer = 1; let all = 0, on = 0; for (const o of squads) if (o.team && afoot(o) && alive(o) && !o.post_) { all++; on += o.watch ? 1 : 0; } if (on + 1 <= all * WATCH.party) assign(q, 'escort', { e: ram }); }
    const riders = men.filter(m => !m.team && !m.dead && rides(m.kind) && out[m.node]), X = cx(keep) + 2, Y = cy(keep) + 2;
    // конница рядом: свободные копейщики бросают ношу, встают строем и идут на неё
    if (riders.length) for (const q of squads) if (q.kind === 'spear' && fit(q, 'brace')) { const [x, y] = heartOf(q); if (!riders.some(m => sub(m, x, y) < WATCH.alarm)) continue; const g = cellOf(x, y); if (g < 0 || !walk(g, true) || wet(g)) continue; assign(q, 'brace', { drop: 'all', e: { brace: true, x, y, x0: x, y0: y } }); }
    for (const q of squads) if (q.watch) {
      let e = q.watch; if (e.brace) { let who = null, d = 1e9; for (const m of riders) { const L = sub(m, e.x, e.y); if (L < d) { d = L; who = m; } } if (!who) continue; const a = Math.atan2(who.y - e.y, who.x - e.x), k = Math.min(WATCH.step, Math.max(0, d - 3)), x = e.x + Math.cos(a) * k, y = e.y + Math.sin(a) * k, g = cellOf(x, y); if (g >= 0 && walk(g, true) && out[g] && !wet(g) && hyp(x - e.x0, y - e.y0) < WATCH.leash) { e.x = x; e.y = y; } q.spot = [e.x, e.y, cellOf(e.x, e.y), a, true]; continue; } if (!q.post_) { q.spot = null; continue; } let who = null, d = WATCH.see; for (const g of guns) if (sub(g, e.x, e.y) < WATCH.wide) for (const m of riders) { const L = sub(m, g.x, g.y); if (L < d) { d = L; who = m; e = g; } }
      const t = who ? [who.x, who.y] : [2 * e.x - X, 2 * e.y - Y], a = Math.atan2(t[1] - e.y, t[0] - e.x); let at = null; for (const k of [0, .6, -.6, 1.2, -1.2, 2, -2, 3.1]) { const x = e.x + Math.cos(a + k) * WATCH.near, y = e.y + Math.sin(a + k) * WATCH.near, g = cellOf(x, y); if (g >= 0 && walk(g, true) && out[g] && !wet(g)) { at = [x, y, g]; break; } }
      q.spot = at && [...at, a, !!who];
    }
  }
  // Отряды, что идут за одной машиной, не сбиваются в кучу: у каждого своё место сзади, по три в ряд, с промежутками. Иначе один камень накрывает всех
  const NOOK = { side: 9, deep: 9 };
  function nooks() {
    const used = new Map(), out = outside(), free = (e, back, w) => { const [x, y] = rear(e, back), g = cellOf(x - Math.sin(e.face) * w, y + Math.cos(e.face) * w); return g >= 0 && walk(g, true) && out[g] && !wet(g); };
    const tower = scheme && (scheme.p === 'storm' || scheme.p === 'thrust') && engines.find(e => e.kind === 'belfry' && !e.dead && e.aim);
    for (const fresh of [false, true]) for (const q of squads) {
      const e = q.watch ? !q.post_ && !q.watch.brace && q.watch : q.hold && tower; if (!q.team || !afoot(q) || !e || !alive(q)) { q.nook = null; continue; } if (!!(q.nook && q.nook.e === e) === fresh) continue;
      let set = used.get(e); if (!set) used.set(e, set = new Set()); let k = q.nook && q.nook.e === e ? q.nook.k : 0; while (set.has(k)) k++; set.add(k);
      const back = 7 + Math.floor(k / 3) * NOOK.deep, w = [0, NOOK.side, -NOOK.side][k % 3], f = [1, .6, .3].find(f => free(e, back + 1, w * f)) || 0; q.nook = { e, k, back, w: w * f };
    }
  }
  function onWatch(m, dt, v) {
    const q = m.q, e = q.watch; let k = 0; for (const o of q.men) { if (o === m) break; if (!o.dead) k++; } let x, y, n, a, run = 1; const lane = (k % 5 - 2) * 1.3, deep = Math.floor(k / 5) * 1.5;
    if (q.spot) { [x, y, n, a, run] = q.spot; if (q.post_ && sub(m, e.x, e.y) < 10) m.shade = clock + .5; run = run ? 1.5 : 1.1; const c = Math.cos(a), s = Math.sin(a); x -= c * deep + s * lane; y -= s * deep - c * lane; }
    else {
      const s = q.nook || { back: 7, w: 0 }; a = e.face; [x, y] = rear(e, s.back + deep); x -= Math.sin(a) * (lane + s.w); y += Math.cos(a) * (lane + s.w); n = cellOf(x, y); run = 1.2; if (sub(m, e.x, e.y) < 22 + s.back) m.shade = clock + .5;
      // до своего места далеко или дорогу что-то загородило: общей дорогой за машиной
      if (sub(m, x, y) > 9 && !(sub(m, x, y) < 18 && n >= 0 && walk(n, true) && clear(m, x, y))) { const [u, w] = rear(e, 7), g = cellOf(u, w); if (g >= 0 && walk(g, true) && sub(m, u, w) > 5 && field(g, true).dist[m.node] < 1e8) follow(m, field(g, true), dt, v * run); return; }
    }
    if (n < 0 || !walk(n, true)) return; if (sub(m, x, y) > 9 && q.spot) { const f = field(n, true); if (f.dist[m.node] < 1e8) follow(m, f, dt, v * run); } else {      // машина едет: идут рядом ровным шагом и смотрят, куда едут. Встала: подравнялись и повернулись, с места из-за мелочи не сходят
      const L = sub(m, x, y), rolls = e && !(e.stay > 1) && !(run > 1.2 && q.spot); m.there = L < (rolls ? .15 : .5) || m.there && !rolls && L < 1.2;
      if (!m.there) steer(m, x, y, dt, rolls ? Math.min(v * run, Math.max(.4, L * 1.5)) : v * run); if (rolls && L < 2.5) m.want = e.face; else if (m.there) m.want = q.spot && !q.spot[4] ? a + Math.PI : a;
    }
  }
  // ---- король врага. С волны from через every волн он приезжает смотреть на осаду и сидит в лагере у шатра. Стерегут его рыцари и копейщики.
  // Убит: gold и more за каждую волну после from сразу в добычу, войско бьёт слабее (hit), каждый третий отряд из следующих приступов не приходит (less), и бежит оно раньше.
  // hp: здоровье, one: какую долю теряет за один удар, notice: с какого расстояния охрана идёт навстречу, leash: и как далеко от шатра, off: ближе стольких метров к постройкам лагерь не ставят, shot: дальше стольких метров стрелки по лагерю не бьют, best: лучшее расстояние от замка
  const COURT_ = { from: 10, every: 2, gold: 450, more: 30, top: 900, hp: 620, one: .4, hit: .8, less: 3, notice: 13, leash: 20, off: 58, best: 88, shot: 30 }; let lair = null, grief = false;
  const lordly = n => n >= COURT_.from && (n - COURT_.from) % COURT_.every === 0, bounty = n => Math.min(COURT_.top, COURT_.gold + (n - COURT_.from) * COURT_.more);
  // предметы лагеря: картинка, вправо по экрану, к зрителю, насколько широк
  const TENTS = [[0, 0, 0, 4], [1, -9.5, 1.5, 2.6], [2, 9, -2.5, 2.4], [1, -4, -9, 2.6], [3, 7.5, 6.5, 1.3]];
  function encamp() {
    lair = null; if (!lordly(wave) || keep < 0) return; const from = FROM(), X = cx(keep) + 2, Y = cy(keep) + 2; if (!from.length) return; const f = flood([from[0].n], true, false, false), mine = []; C.cells.forEach((k, c) => { if (k !== '.') mine.push(own(c)); });
    const fine = g => g >= 0 && walk(g, true) && kinds[g] === '.' && !wet(g) && !C.wood(plot(g)) && f.dist[g] < 1e8, busy = engines.map(e => [e.x, e.y, 13]).concat(squads.filter(q => q.team && !q.sail).map(q => [...heartOf(q), 11])); let best = null, d = 1e9;
    // дорога, по которой враг идёт к замку: шатёр на ней не ставят
    const lane_ = new Uint8Array(CELLS); for (const e of Object.values(sides)) { if (e.n === undefined) e.n = cellOf(e.x, e.y); if (e.n < 0) continue; const w = flood([e.n], 2, false, false); let end = -1, m = 1e9; for (let g = 0; g < CELLS; g++) if (w.dist[g] < 1e8) { const L = hyp(cx(g) - X, cy(g) - Y); if (L < m) { m = L; end = g; } } for (let g = end, i = 0; g >= 0 && i < 400; g = w.next[g], i++) lane_[g] = 1; }
    const tread = (g, k) => { for (let a = -k; a <= k; a++) for (let b = -k; b <= k; b++) { const n = g + b * W + a; if (n >= 0 && n < CELLS && lane_[n]) return true; } return false; };
    for (let g = 0; g < CELLS; g++) {
      if (!fine(g)) continue; const x = cx(g), y = cy(g), i = g % W, j = Math.floor(g / W); if (i < 4 || j < 4 || i > W - 5 || j > W - 5) continue; const z = groundZ(x, y); let bad = 0, core = true;
      for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) { const n = g + b * W + a, ok = fine(n) && Math.abs(groundZ(cx(n), cy(n)) - z) < 1.6; if (!ok) { bad++; if (Math.abs(a) < 2 && Math.abs(b) < 2) core = false; } } if (!core || bad > 20) continue;
      let near_ = 1e9; for (const c of mine) { const L = hyp(cx(c) - x, cy(c) - y); if (L < near_) near_ = L; } if (near_ < 26) continue;
      let w = bad * 2.2 + Math.max(0, COURT_.off - near_) * 5 + Math.abs(hyp(x - X, y - Y) - COURT_.best) * .5 + damp(g) * 14 + (tread(g, 1) ? 90 : tread(g, 2) ? 30 : 0); for (const [u, v, r] of busy) w += Math.max(0, r + 9 - hyp(x - u, y - v)) * 2.5; if (w < d) { d = w; best = g; }
    }
    if (best === null) return; const x0 = cx(best), y0 = cy(best), h = Math.SQRT1_2, put = (a, b) => [x0 + a * h - b * h, y0 - a * h - b * h], ok = ([x, y]) => fine(cellOf(x, y)) && !tread(cellOf(x, y), 0);
    const items = TENTS.map(([pic, a, b, wide]) => { const [x, y] = put(a, b); return { tent: true, pic, x, y, z: groundZ(x, y), wide, lit: 1 }; }).filter((t, i) => !i || ok([t.x, t.y]));
    const face = Math.atan2(Y - y0, X - x0), spot = (x, y) => { const g = cellOf(x, y); return fine(g) && !items.some(t => hyp(t.x - x, t.y - y) < t.wide + .3) ? [x, y, g] : null; }, seat = spot(...put(1.6, 6)) || spot(...put(0, 6)) || spot(...put(5.5, 0)) || spot(...put(-5.5, 0)) || [x0, y0, best];
    lair = { x: x0, y: y0, n: best, items, face, seat, gold: bounty(wave), dead: 0, m: null }; const camp = from[0], guard = (kind, at) => { const q = makeSquad(1, kind, at); q.court = lair; q.camp = camp; q.raid = 0; q.men.forEach((m, i) => { m.post = at[i]; m.court = true; m.face = m.want = face; m.hp *= army().armor || 1; }); return q; };
    // рыцари вокруг короля, копейщики рядами между шатром и замком
    const ring = [seat]; for (let k = 0; ring.length < RULES.men && k < 60; k++) { const a = face + (k % 2 ? 1 : -1) * (.75 + Math.floor(k / 2) % 6 * .42), R = 3.3 + (k / 12 | 0) * 1.4, p = spot(seat[0] + Math.cos(a) * R, seat[1] + Math.sin(a) * R); if (p && !ring.some(o => hyp(o[0] - p[0], o[1] - p[1]) < 1.1)) ring.push(p); }
    while (ring.length < RULES.men) ring.push([seat[0] + (rnd() - .5) * 3, seat[1] + (rnd() - .5) * 3, seat[2]]); const q = guard('knight', ring), lord = q.men[0]; q.mask = 'lord'; lord.look = 'lord'; lord.lord = true; lord.hp = COURT_.hp * (army().armor || 1); lord.full = lord.hp; lord.size = 1.04; lair.m = lord; lair.q = q;
    const c = Math.cos(face), s = Math.sin(face), rows = Array.from({ length: RULES.men }, (_, k) => { const a = 12.5 - Math.floor(k / 5) * 1.5, b = (k % 5 - 2) * 1.3; return spot(x0 + c * a - s * b, y0 + s * a + c * b) || [seat[0] + c * (4 + k % 2) - s * (k - 4.5) * .8, seat[1] + s * (4 + k % 2) + c * (k - 4.5) * .8, seat[2]]; }); guard('spear', rows);
  }
  // охрана стоит на местах; отбилась и возвращается. Копейщики поворачиваются строем к тому, кто идёт
  function courtStep(m, dt, v) {
    const [x, y, n] = m.post, L = sub(m, x, y); if (L > 9) { const f = field(n, true); if (f.dist[m.node] < 1e8) follow(m, f, dt, v); } else if (L > .4) steer(m, x, y, dt, v); else m.want = m.q.look_ ?? m.q.court.face;
  }
  function runLair(ours) {
    if (!lair || clock < (lair.at || 0)) return; lair.at = clock + .5; let who = null, d = 45; for (const m of ours) { const L = sub(m, lair.x, lair.y); if (L < d) { d = L; who = m; } } for (const q of squads) if (q.court) { const h = heartOf(q); q.look_ = who && alive(q) ? Math.atan2(who.y - h[1], who.x - h[0]) : undefined; } if (who && !lair.told) { lair.told = true; events.push({ courtSeen: true }); }
  }
  // палатки обходят
  function tents(m) { for (const t of lair.items) { const x = m.x - t.x, y = m.y - t.y, L = hyp(x, y); if (L < t.wide) { const k = Math.min(.35, t.wide - L); if (L > .01) shift(m, x / L * k - y / L * k * .5, y / L * k + x / L * k * .5); } } }
  function regicide(e) {
    lair.dead = clock; grief = true; spoilt += lair.gold; events.push({ lord: lair.gold }); waves_ = waves_.map((l, i) => i < bout - 1 ? l : l.filter((_, k) => k % COURT_.less < COURT_.less - 1));
    for (const q of squads) if (q.court) { q.court = null; for (const m of q.men) { m.court = false; m.post = null; } q.start = clock; q.planAt = clock + .3; }
  }
  // человек выпал из башни или с мостика
  function spill(m, e, harm) {
    const w = rnd() * 6.3, r = 1 + rnd() * 2.6, x = e.x + Math.cos(w) * r, y = e.y + Math.sin(w) * r, g = cellOf(x, y), ok = g >= 0 && walk(g, true) && !wet(g); m.hide = 0; m.leg = null; m.foe = null; m.act = 0; m.x = ok ? x : cx(e.node); m.y = ok ? y : cy(e.node); m.node = ok ? g : e.node; m.z = floor(m); m.px = m.py = undefined;
    if (harm) { m.down = 1.6; hurt(m, rnd() < e.R.kill ? 1e4 : STAT[m.kind].hp * e.R.fall * (.6 + rnd() * .8)); }
  }
  function unload(e, harm) {
    const l = e.deck; if (e.load) { e.load.aboard = null; e.load.planAt = clock + .5; for (const m of e.load.men) if (!m.dead && m.hide > 1e6) spill(m, e, harm); e.load = null; }
    if (!l) return; e.deck = null; e.dock = 0; decks--; ladders.delete(key(l.g, l.t - CELLS)); ladderStamp++; toGoal = null; for (const m of men) if (!m.dead && m.leg && m.leg.deck === l) spill(m, e, harm);
    for (const q of squads) if (q.team && q.task && q.task.g === l.g && q.task.t === l.t - CELLS) replan(q, rnd() * .5);
  }
  // из дверцы наверху по мостику на стену
  function exit(m, e, wait) {
    const l = e.deck, [a, b] = l.d, v = m.side * .7, X = e.x - b * v, Y = e.y + a * v, k = e.tall, z = e.z + e.R.deck * k, zt = topZ(l.t); m.hide = wait; m.x = X + a * 1.2 * k; m.y = Y + b * 1.2 * k; m.z = z; m.node = l.g; m.want = m.face = Math.atan2(b, a); m.hx = a; m.hy = b; m.foe = null; m.act = 0; m.px = m.py = undefined;
    legs(m, [[X + a * 2 * k, Y + b * 2 * k, z], [cx(l.t) - a * 1.5 - b * v, cy(l.t) - b * 1.5 + a * v, zt], [cx(l.t) - a * .3 - b * v, cy(l.t) - b * .3 + a * v, zt]], l.t, 1.9); m.leg.deck = l;
  }
  function useDeck(m, l, dt, v) {
    m.shade = clock + .3;     const [x, y] = l.foot; if (sub(m, x, y) > 1.6) { steer(m, x, y, dt, v); return; } if (clock < l.last + l.deck.R.gap || men.filter(o => o.team && !o.dead && o.node === l.t && !o.leg).length > 5) return; l.last = clock; exit(m, l.deck, l.deck.R.up);
  }
  const ignite = e => { e.burn = e.charred ? e.R.then : e.R.first; e.charred = true; hear('flame', e.x, e.y); };
  function runBelfry(e, dt) {
    if (e.dead) { e.pic = e.quit ? 0 : 4; return; }
    if (mode === 'battle' && !result) {
      const L = e.load, a = e.aim; if (L) { for (const m of L.men) if (m.hide > 1e6 && !m.dead) { m.x = e.x; m.y = e.y; m.z = e.z; m.node = e.node; } if (L.men.every(m => m.dead)) e.load = null; }
      if (e.dock > 0) {
        if (C.ruin(a.c)) { unload(e); e.dock = 0; e.aim = null; e.look = 0; }
        else if (e.dock < 1) {
          e.dock = Math.min(1, e.dock + dt / e.R.down); if (e.dock === 1) {
            const [x, y] = rear(e), g = cellOf(x, y), l = e.deck = { deck: e, g, t: a.t + CELLS, d: a.d, foot: [x, y, groundZ(x, y)], top: [cx(a.t) - a.d[0] * 1.5, cy(a.t) - a.d[1] * 1.5, topZ(a.t) + 1.1], mix: 1, ready: 1, from: 0, push: 0, last: clock, busy: 0, idle: 0, slow: 1 };
            ladders.set(key(g, a.t), l); decks++; ladderStamp++; toGoal = null; hear('crack', x, y, .7); dust(l.top[0], l.top[1], l.top[2] - 1, 5, .9); events.push({ deck: true });
            if (e.load) { let i = 0; const q = e.load; e.load = null; q.aboard = null; setTask(q, null); q.planAt = clock + 9; for (const m of q.men) if (!m.dead) exit(m, e, .2 + i++ * e.R.gap); l.last = clock + i * e.R.gap; }
            for (const q of squads) if (q.team && !q.hold) q.planAt = Math.min(q.planAt, clock + 1 + rnd() * 2);
          }
        }
      } else if (!(L && clock < e.R.load + .1 && L.men.some(m => !m.dead && !(m.hide > 0)))) {
        if ((e.look -= dt) < 0) { e.look = 3; if (!a || C.ruin(a.c) || !walk(a.g, 2)) e.aim = aimBelfry(e); }
        const b = e.aim; if (b) { e.idle = 0; if (e.node === b.stop || hyp(b.x - e.x, b.y - e.y) < 3 ? wheel(e, b.x, b.y, dt) : drive(e, b.stop, dt) && false) if (turn(e, Math.atan2(b.d[1], b.d[0]), dt) && Math.abs(Math.sin(Math.atan2(b.d[1], b.d[0]) - e.face)) < .04) { e.dock = 1e-3; e.go = 0; } }
        else if (felling) e.idle = 0;
        else if (clearing()) { e.idle = 0; if (track.siege === e && track.wait >= 0 && e.node !== track.wait) drive(e, track.wait, dt); }      // подъезжает и ждёт вдали от стрел, пока ей расчистят дорогу
        else if ((e.idle = (e.idle || 0) + dt) > 6 && track && !track.q && !track.more.length && e.load) { unload(e); e.idle = 0; }      // расчищать больше некому: выходят те, кто внутри
        else if (e.idle > 20) { unload(e); return quit(e); }
      }
    } else if (result) { if (e.load) unload(e); if (result === 'win' && !e.dock) wheel(e, e.x - 10, e.y, dt); }
    e.pic = e.dock >= 1 ? 3 : e.dock > .35 ? 2 : Math.floor(e.roll / .3) % 2; e.z = groundZ(e.x, e.y); facing(e);
  }
  // ---- пролом
  // стена в клетке g падает: между чем она стояла. Пролом это дыра с воли внутрь, а упавшая посреди двора стена не в счёт
  function outside() {
    const out = new Uint8Array(CELLS), next = []; for (const s of FROM()) { const n = cellOf(s.x, s.y); if (n >= 0) { out[n] = 1; next.push(n); } }
    while (next.length) { const n = next.pop(); for (const d of DIR) { const b = near(n, d); if (b < 0 || out[b] || gaps.has(b) || TOP[kinds[b]] || kinds[b] === 's' || kinds[b] === 'b') continue; if (kinds[b] !== 'm' && kinds[b] !== 'i' && !walk(b, true)) continue; out[b] = 1; next.push(b); } }
    return out;
  }
  function breach(g, out = outside()) {
    let best = null, far = 1e9; for (const d of DIR) { const inn = near(g, d), o = near(g, [-d[0], -d[1]]); if (inn < 0 || o < 0 || out[inn] || !out[o] || !walk(inn, false) || kinds[inn] === 'm') continue; const L = hyp(cx(inn) - cx(keep) - 2, cy(inn) - cy(keep) - 2); if (L < far) { far = L; best = { g, d, inn, at: clock, logs: 0, shut: false, hp: 0, burn: 0 }; } }
    return best;
  }
  // ---- скала над замком. Замок внизу: стрелки врага занимают кромку обрыва и бьют сверху, туда же вкатывают каждую вторую катапульту
  // high: насколько кромка выше земли у башни с флагом, share: какая доля отрядов стрелков туда идёт, reach: с какого расстояния кромка годится
  const LEDGE = { high: 5, share: .7, reach: 27, near: 17, gun: 330 }; let rimAt = [], ledge = [];
  function overlook() {
    ledge = []; if (!rimAt.length || keep < 0) return; const low = groundZ(cx(keep) + 2, cy(keep) + 2), out = outside(), mine = []; C.cells.forEach((k, c) => { if ('wtgKk'.includes(k) && !C.ruin(c)) mine.push(own(c)); });
    ledge = rimAt.map(([x, y]) => cellOf(x, y)).filter(g => g >= 0 && out[g] && walk(g, true) && groundZ(cx(g), cy(g)) > low + LEDGE.high && mine.some(t => hyp(cx(t) - cx(g), cy(t) - cy(g)) < LEDGE.reach)); if (ledge.length) for (const q of squads) if (q.team && shoots(q.kind)) q.hold = false;
  }
  function ledgePlan(q, lead) {
    if (!shoots(q.kind) || !ledge.length || lead.node >= CELLS) return false; const all = squads.filter(o => o.team && shoots(o.kind) && o.men.some(m => !m.dead)), up = all.filter(o => o !== q && o.task && o.task.ledge !== undefined); if (!(q.task && q.task.ledge !== undefined) && up.length >= Math.ceil(all.length * LEDGE.share)) return false;
    const f = flood([lead.node], true, false, false), guns = men.filter(m => !m.team && !m.dead); let best = -1, d = 1e8;
    for (const g of ledge) { if (!(f.dist[g] < 1e8) || !walk(g, true) || q.kind === 'archer' && !plots('wtgKk').some(c => hyp(cx(own(c)) - cx(g), cy(own(c)) - cy(g)) < LEDGE.near) || up.some(o => hyp(cx(o.task.ledge) - cx(g), cy(o.task.ledge) - cy(g)) < 5)) continue; let n = 0; for (const m of guns) if (hyp(m.x - cx(g), m.y - cy(g)) < (q.kind === 'archer' ? LEDGE.near : LEDGE.reach)) n++; const w = f.dist[g] * .4 - Math.min(n, 40) + (q.task && q.task.ledge === g ? -12 : 0); if (w < d) { d = w; best = g; } }
    if (best < 0) return false; setTask(q, { ledge: best }); return true;
  }
  function toLedge(m, dt, v) { const g = m.q.task.ledge, i = m.q.men.indexOf(m), x = cx(g) + (i % 4 - 1.5) * .95, y = cy(g) + (Math.floor(i / 4) - 1) * .95; if (sub(m, x, y) < .4) return; if (m.node === g || sub(m, x, y) < 5 && clear(m, x, y)) steer(m, x, y, dt, v); else { const f = field(g, true); if (f.dist[m.node] < 1e8) follow(m, f, dt, v); } }
  const VAN = { knight: 3, sword: 2, spear: 1 };
  function opened_(o) {
    gaps.set(o.g, o); gapAt = 0; events.push({ gap: o.g });
    // кто упал вместе со стеной, отходит от дыры внутрь, чтобы не стоять перед копейщиками
    for (const m of men) if (!m.team && !m.dead && m.home[2] === o.g) { const X = cx(o.g) + o.d[0] * 7.5 + (rnd() - .5) * 5 * (o.d[1] ? 1 : .5), Y = cy(o.g) + o.d[1] * 7.5 + (rnd() - .5) * 5 * (o.d[0] ? 1 : .5), n = cellOf(X, Y); m.home = n >= 0 && walk(n, false) && kinds[n] !== 's' ? [X, Y, n] : [cx(o.inn) + (rnd() - .5) * 2.6, cy(o.inn) + (rnd() - .5) * 2.6, o.inn]; m.out = undefined; m.march = true; }
  }
  // враг бросает в пролом лучших: рыцарей, потом мечников, кто цел и ближе
  function rally(o) {
    const list = squads.filter(q => q.team && VAN[q.kind] && (rides(q.kind) ? !q.van : may(q, 'breach')) && clock > q.start && alive(q) >= 4 && q.men.every(m => m.dead || m.node < CELLS && !m.leg));
    const score = q => { const m = q.men.find(m => !m.dead); return VAN[q.kind] * 30 - sub(m, cx(o.g), cy(o.g)); };
    for (const q of list.sort((a, b) => score(b) - score(a)).slice(0, GAP.best)) { if (rides(q.kind)) { q.van = o; q.planAt = clock + rnd() * .3; } else assign(q, 'breach', { e: o, after: rnd() * .3 }); for (const m of q.men) m.past = false; for (const g of gear) if (g.q === q) { for (const m of g.crew) m.bear = null; release(g); } }
  }
  // места у пролома: копейщики в два ряда прямо за дырой, остальные за ними. Нет копейщиков: впереди остальные
  function posts(o, list) {
    const [a, b] = o.d, X = cx(o.g), Y = cy(o.g), all = list.flatMap(q => q.men.filter(m => !m.dead)), first = all.filter(m => m.kind === 'spear'), rest = all.filter(m => m.kind !== 'spear'), used = [];
    const row = (k, wide, step, far) => { const u = far + Math.floor(k / wide) * .95, v = (k % wide - (wide - 1) / 2) * step; return [X + a * u - b * v, Y + b * u + a * v]; };
    const put = (m, p) => { const g = cellOf(p[0], p[1]); m.slot = g >= 0 && walk(g, false) && kinds[g] !== 's' && g !== o.g ? [p[0], p[1], g] : [cx(o.inn) + m.side * 1.4, cy(o.inn) + m.back, o.inn]; used.push(m); };
    first.forEach((m, i) => put(m, row(i, 5, .95, 3))); const from = 3 + Math.ceil(first.length / 5) * .95 + (first.length ? .7 : 0); rest.forEach((m, i) => put(m, first.length ? row(i, 6, 1.1, from) : row(i, 5, 1, from)));
  }
  const leaveGap = q => { q.gap = null; for (const m of q.men) m.slot = null; };
  function runGaps(dt, mine, foes) {
    for (const o of gaps.values()) if (o.burn > 0) { o.burn -= dt; hitLogs(o, GAP.burn * dt); }
    for (const o of gaps.values()) if (o.shut && !(o.burn > 0) && fires.some(f => f.t < f.life && hyp(f.x - cx(o.g), f.y - cy(o.g)) < f.r + 1.6)) o.burn = 14;
    if (clock > gapAt) {
      gapAt = clock + .5; const taken_ = new Set();
      for (const o of [...gaps.values()].sort((a, b) => b.at - a.at)) {
        const X = cx(o.g), Y = cy(o.g); const way = field(o.shut ? near(o.g, [-o.d[0], -o.d[1]]) : o.inn, true); if (!o.shut && !o.sent && !idle.has(o.g) && squads.some(q => q.team && VAN[q.kind] && q.men.some(m => !m.dead && m.node < CELLS && way.dist[m.node] < 1e8))) { o.sent = true; rally(o); }
        o.foe = foes.reduce((n, e) => n + (!(e.hide > 0) && !e.leg && e.node < CELLS && !shoots(e.kind) && way.dist[e.node] < GAP.calm + 3), 0) + engines.filter(e => !e.dead && e.kind === 'ram' && hyp(e.x - X, e.y - Y) < GAP.calm).length;
        const need = o.foe ? GAP.squads : o.shut ? 1 : 2, near_ = m => hyp(m.x - X, m.y - Y) < GAP.calm + 3;
        const list = squads.filter(q => {
          if (q.team || q.royal || shoots(q.kind) || rides(q.kind) || q.hunt || q.back || taken_.has(q) || (q.told || -1) > o.at || q.aid !== undefined) return false; const on = q.men.filter(m => !m.dead && !(m.hide > 0)); if (on.length < 2 || on.some(m => m.march || isKeep(m.node) || m.leg && !m.slot)) return false; if (q.gap === o) return true; if (q.gap) return false;
          if (on.some(m => m.foe && !m.foe.dead)) return false; const h = on[0].home, up = h[2] >= CELLS; return !foes.some(e => !(rides(e.kind) && up) && !near_(e) && (up || !e.leg && e.node < CELLS && (!court || court.has(e.node))) && Math.abs(e.x - h[0]) < AID.post && Math.abs(e.y - h[1]) < AID.post) && !(up && [...ladders.values()].some(l => hyp(l.top[0] - h[0], l.top[1] - h[1]) < AID.post));
        }).map(q => { const m = q.men.find(m => !m.dead && !m.leg) || q.men.find(m => !m.dead); return [m.leg ? 0 : field(o.inn, false).dist[m.node], q]; }).filter(t => t[0] < GAP.far || t[1].gap === o).sort((a, b) => key_(a, o) - key_(b, o)).slice(0, need).map(t => t[1]);
        for (const q of list) taken_.add(q); const was = squads.filter(q => q.gap === o), same = was.length === list.length && list.every(q => q.gap === o), n = list.reduce((s, q) => s + alive(q), 0); if (!same || n !== o.n) { for (const q of was) if (!list.includes(q)) leaveGap(q); for (const q of list) q.gap = o; posts(o, list); o.n = n; }
      }
    }
    // враг далеко, свои на местах: таскают брёвна и складывают завал
    for (const o of gaps.values()) if (!o.shut && !o.foe && !men.some(m => !m.dead && m.node === o.g && !m.slot)) {
      let hands = 0; for (const m of mine) if (m.q.gap === o && m.slot && !(m.foe && !m.foe.dead) && sub(m, m.slot[0], m.slot[1]) < 1.2) hands++;
      if (!hands) continue; o.logs += dt * Math.min(hands, 16) / GAP.work; if (o.logs >= 1) { o.logs = 1; o.shut = true; for (const m of mine) if (m.node === o.g) { m.node = o.inn; m.x += o.d[0] * Math.max(0, 2.2 - (m.x - X_(o)) * o.d[0]) ; m.y += o.d[1] * Math.max(0, 2.2 - (m.y - Y_(o)) * o.d[1]); } o.hp = GAP.hp; o.burn = 0; changed(); events.push({ logs: o.g }); }
    }
  }
  const X_ = o => cx(o.g), Y_ = o => cy(o.g);
  const key_ = (t, o) => t[0] - (t[1].gap === o ? 8 : 0) - (t[1].kind === 'spear' ? 10 : 0) + (t[1].cell >= 0 && TOP[C.cells[t[1].cell]] ? 8 : 0);
  function changed() { survey(); ladderStamp++; toGoal = null; for (const q of squads) if (q.team) q.planAt = Math.min(q.planAt, clock + rnd() * .5); for (const e of engines) if (e.kind === 'ram') e.look = 0; }
  function hitLogs(o, n) { if (!o.shut) return; o.hp -= n; if (o.hp > 0) return; o.shut = false; if (o.wicket) { hear('crack', cx(o.g), cy(o.g)); dust(cx(o.g) - o.d[0] * 2, cy(o.g) - o.d[1] * 2, zb(o.g) + 1, 7, 1.2); events.push({ spiedOut: o.g }); survey(); ladderStamp++; toGoal = null; for (const q of squads) if (q.team) q.planAt = Math.min(q.planAt, clock + rnd()); return; } o.logs = 0; o.burn = 0; dust(cx(o.g), cy(o.g), groundZ(cx(o.g), cy(o.g)) + 1, 10, 1.8); changed(); events.push({ logsOut: o.g }); o.sent = false; }
  // стоит на своём месте у пролома или работает
  function holdGap(m, dt, v) {
    const o = m.q.gap, p = m.slot; if (!o) { m.slot = null; return; } if (m.perch) { climbDown(m, v); return; }
    if (m.node !== p[2] && !(m.node < CELLS && sub(m, p[0], p[1]) < 9 && clear(m, p[0], p[1]))) { const f = field(p[2], false); if (f.dist[m.node] < 1e8) follow(m, f, dt, v * 1.25); return; }
    const L = sub(m, p[0], p[1]); if (L > .2) steer(m, p[0], p[1], dt, L > 2 ? v * 1.25 : v); if (L > .6) return; m.want = Math.atan2(-o.d[1], -o.d[0]);
    if (!o.shut && !o.foe) m.q.busy = true; if (!o.shut && !o.foe && L < .6 && rnd() < dt * .9 && !(m.act > 0)) { m.act = .6; m.struck = true; m.bow = false; }
  }
  function smash(c, n) {
    const r = C.hit(c, n); if (!r) return; if (r === 1) { events.push({ c }); return; }
    const g = own(c), top = g + CELLS, was = topZ(g), hole_ = mode === 'battle' && !result ? breach(g) : null; events.push({ c, fell: true }); hear('fall', cx(g), cy(g)); survey(); ladderStamp++; dust(cx(g), cy(g), zb(g) + 1, 16, 2.6);
    for (const [k, l] of ladders) if (l.t === top) { l.ready = 0; l.over = false; l.mix = 1; loosen(k, l); claims.delete(k); }
    for (const q of squads) if (q.team) { q.planAt = Math.min(q.planAt, clock + rnd() * .5); if (q.task && q.task.t === g) setTask(q, null); } else for (const p of q.spots) if (p[2] === top) p[2] = g;
    for (const m of men) {                // кто стоял наверху, падает вместе со стеной
      if (m.dead || !(m.node === top || m.leg && (m.leg.to === top || cellOf(m.x, m.y) === g))) continue;
      if (m.leg && m.leg.lad) m.leg.lad.busy--; m.leg = null; const h = cellOf(m.x, m.y), high = m.z > zb(g) + 2.5;
      if (h !== g && walk(h, m.team === 1)) m.node = h; else if (h !== g && TOP[kinds[h]] && !isKeep(h) && Math.abs(m.z - topZ(h)) < 1.5) m.node = h + CELLS; else { m.node = g; m.x = clamp(m.x, cx(g) - 1.6, cx(g) + 1.6); m.y = clamp(m.y, cy(g) - 1.6, cy(g) + 1.6); }
      m.out = undefined; if (high && m.node < CELLS) hurt(m, STAT[m.kind].hp * RULES.fall); if (m.dead) m.fell = was;
    }
    if (hole_) opened_(hole_);
  }
  function hire(kind, c) {
    if (keep < 0) return T('Сначала поставьте башню с флагом: солдаты выходят из неё');
    const no = barred_(kind); if (no) return no === 'J' ? T('Рыцарям и арбалетчикам нужна казарма, целая. Она на вкладке «Двор»') : T('Коннице нужна конюшня, целая. Она на вкладке «Двор»');
    if (C.gold < fee(kind)) return T`Не хватает ${fee(kind) - C.gold} золота`;
    const p = placeFor(c, reachOf(kind), taken(), kind); if (p.why) return p.why;
    C.pay(fee(kind)); const q = makeSquad(0, kind, p.spots); q.cell = c; if (house(coach(kind)) >= 0) { school(q, COURT.drill); q.fresh = coach(kind); }      // обучены в казарме или в конюшне
    q.men.forEach((m, i) => { m.x = cx(keep) + .5; m.y = cy(keep) + 1; m.node = keep; m.perch = null; m.z = zb(keep); m.hide = i * .45; m.march = true; });
    return null;
  }
  // куда может встать отряд: новый (squad = null) выходит из башни с флагом, стоящий идёт оттуда, где он сейчас
  // squad: отряд или вид войска, которого ещё нет
  function reachOf(squad) { if (squad && squad.men) { const m = squad.men.find(m => !m.dead && !m.leg) || squad.men.find(m => !m.dead); return m && flood([m.node], side(squad.kind), false, false); } return keep < 0 ? null : flood([keep], side(squad), false, false); }
  const alive = q => q.men.reduce((n, m) => n + !m.dead, 0);
  const whom = q => q && q.men ? [q.kind, mode === 'battle' ? alive(q) : q.royal ? q.men.length : RULES.men, mode === 'battle'] : [q];
  // кому не хватило места на стене, ждут внизу у лестницы, по которой туда поднимаются
  function below(q, p, n) {
    const r = reachOf(q), used = taken(q), good = g => g >= 0 && g < CELLS && '.r'.includes(kinds[g]); let g = p.node; while (g >= 0 && !good(g)) g = r.next[g];
    if (g < 0) { let d = 1e9; for (let k = 0; k < CELLS; k++) if (good(k) && r.dist[k] < d) { d = r.dist[k]; g = k; } }
    if (g < 0) return null; const f = placeFor(plot(g) >= 0 ? plot(g) : -1 - g, null, used, q.kind, n); return f.why ? Array.from({ length: n }, () => [cx(g) + (rnd() - .5) * 2.4, cy(g) + (rnd() - .5) * 2.4, g]) : f.spots;
  }
  // наследники: отряд на лестнице сменяет только погибших на стене, свободные места не занимает
  const heirs = (q, p) => { q.want = p.top; q.heir = !!p.heir; q.aim = p.node; };
  function order(m, p) { m.home = p; m.out = undefined; m.dash = null; m.free = clock + 1.5; m.march = !m.dead; m.foe = m.far = null; m.act = 0; }
  // наверху освободилось место: туда поднимается тот, кто ждёт внизу
  function relieve() {
    let used = null;
    for (const q of squads) if (q.want) {
      const wait = q.men.filter(m => !m.dead && m.home[2] < CELLS && !m.leg); if (!wait.length) { if (!q.men.some(m => !m.dead && m.home[2] < CELLS)) q.want = null; continue; }
      used = used || taken(); const fallen = q.heir ? new Set(men.filter(m => m.dead && !m.team && m.home[2] >= CELLS).map(m => m.home[0].toFixed(1) + ',' + m.home[1].toFixed(1) + true)) : null;
      for (const n of q.want) if (TOP[kinds[n - CELLS]]) for (const p of spots(n, q.kind)) { const k = p[0].toFixed(1) + ',' + p[1].toFixed(1) + true; if (!wait.length || used.has(k) || fallen && !fallen.has(k) || !(field(n, legsOf(wait[0])).dist[wait[0].node] < 1e8)) continue; used.add(k); if (!q.heir) { if (q.spots[0][2] < CELLS) q.spots = []; q.spots.push(p); } const m = wait.shift(), was = m.home; order(m, p); const next = was[3] && wait.filter(o => !o.home[3]).pop(); if (next) order(next, was); }
    }
  }
  function preview(c, squad) {
    const r = reachOf(squad); if (!r) return { why: T('Сначала поставьте башню с флагом: солдаты выходят из неё') };
    const p = placeFor(c, r, taken(squad), ...whom(squad)); if (p.why && squad && squad.men) p.why = p.why.replace(T('Сюда от башни с флагом не пройти'), T('Отряду сюда не пройти')); return p;
  }
  function places(squad) { const r = reachOf(squad), used = taken(squad), out = []; out.tight = new Set(); if (r) for (let c = 0; c < ALL; c++) { const p = placeFor(c, r, used, ...whom(squad)); if (p.why) continue; out.push(c); if (p.tight) out.tight.add(c); } return out; }
  function beside(e, q) { const m = q.men.find(m => !m.dead) || e; let best = -1 - e.node, d = 1e9; for (const o of AROUND) { const g = near(e.node, o); if (g < 0 || !walk(g, side(q.kind)) || kinds[g] !== '.') continue; const L = hyp(cx(g) - m.x, cy(g) - m.y); if (L < d) { d = L; const c = plot(g); best = c >= 0 ? c : -1 - g; } } return best; }
  // приказ: отряд идёт на новое место; если по дороге нападут, отбивается и идёт дальше
  // цель приказа: машина или любой солдат отряда, на который послали
  const prey = (m, e) => !!m.q.hunt && (m.q.hunt === e || m.q.hunt === e.q);
  // клетка у отряда врага: рядом с тем из его солдат, до кого ближе и куда можно дойти
  function catchUp(t, q) {
    const a = q.men.find(m => !m.dead); let r = null;
    for (const m of t.men.filter(m => !m.dead && !m.leg).sort((x, y) => sub(x, a.x, a.y) - sub(y, a.x, a.y)).filter((m, i) => i % 3 === 0)) for (const n of [m.node, ...AROUND.map(o => near(m.node % CELLS, o))]) { const c = n < 0 ? -1 : plot(n % CELLS); if (c < 0) continue; const p = preview(c, q); if (!p.why) return c; r = r || p.why; }
    return -1;
  }
  const heartOf = t => { let x = 0, y = 0, n = 0; for (const m of t.men) if (!m.dead) { x += m.x; y += m.y; n++; } return [x / n, y / n]; };
  function send(q, c) {                   // c: клетка, машина или отряд врага
    if (c.men && shoots(q.kind)) { q.mark = c; return { aim: true }; }      // стрелки не гонятся, а бьют по цели, когда достанут
    const e = c.engine || c.men ? c : null; if (e) c = e.men ? catchUp(e, q) : beside(e, q); const p = c < 0 ? { why: 1 } : preview(c, q); if (!p.why) { if (!e) q.post = null; else if (!q.hunt) q.post = q.cell; q.mark = null; } if (p.why) return e || c < 0 ? T('Отряду туда не пройти: нужны ворота в стене') : p.why; if (q.royal && p.spots.length) p.spots = front(p.spots); q.back = null; q.told = clock; if (q.gap) leaveGap(q); q.hunt = e; if (e) q.seen = e.men ? heartOf(e) : [e.x, e.y];
    const on = q.men.filter(m => !m.dead), rest = on.length - p.spots.length, low = mode === 'battle' && rest > 0 ? below(q, p, rest) : null;
    q.spots = p.spots.length ? p.spots : low || p.spots; q.cell = c; if (q.royal && mode === 'peace') crown.cell = c; q.want = null; if (low || p.heir) heirs(q, p); (mode === 'battle' ? on : q.men).forEach((m, i) => order(m, p.spots[i] || low && low[i - p.spots.length] || m.home));
    return low ? { up: p.spots.length, wait: rest } : null;
  }
  // новички дрогнули: отбегают к башне с флагом и потом сами возвращаются. Приказ игрока это отменяет
  function fear() {
    for (const q of squads) {
      if (q.team) continue; const on = q.men.filter(m => !m.dead); if (!on.length) { q.back = null; continue; }
      if (q.back) { if (clock > q.back.at) { const c = q.back.c; q.back = null; send(q, c); } continue; }
      if (rides(q.kind) || q.royal || q.rank && !(gloom && q.rank < 2) || q.shook || on.some(m => isKeep(m.node)) || on.length < 2 || on.length > q.men.length * (1 - (gloom ? ROYAL.loss : FEAR.loss))) continue; q.shook = true;
      const m = on[0], calm = squads.some(o => !o.team && o.rank === 2 && o.men.some(k => !k.dead && Math.abs(k.z - m.z) < 4 && sub(k, m.x, m.y) < FEAR.near)); if (rnd() > (gloom ? ROYAL.chance : calm ? FEAR.calm : FEAR.chance)) continue; if (bold(q)) { kept++; events.push({ kept: q }); continue; }
      if (flee(q, FEAR.away)) events.push({ fear: q });
    }
  }
  function flee(q, time) {
    const on = q.men.filter(m => !m.dead && !m.bound), m = on[0], K = keep, far = c => hyp(cx(own(c)) - cx(K) - 2, cy(own(c)) - cy(K) - 2); if (!m || on.some(m => isKeep(m.node)) || m.node < CELLS && hyp(m.x - cx(K) - 2, m.y - cy(K) - 2) < 12) return false;
    const from = q.cell, hunt = q.hunt, to = C.cells.map((k, c) => c).filter(c => C.cells[c] === '.' && far(c) < 18).sort((a, b) => far(a) - far(b)).find(c => !preview(c, q).why); if (to === undefined || typeof send(q, to) === 'string') return false;
    q.back = { c: hunt ? to : from, at: clock + time }; return true;
  }
  // клетки замка list изменились: отряды с них встают заново, а если места нет, уходят и золото возвращается
  function resettle(list) {
    const hit = new Set(list.map(own)); let moved = 0, lost = 0; const home = m => { [m.x, m.y, m.node] = m.home; m.perch = m.home[3] ? m.home : null; m.leg = null; m.march = false; m.hide = 0; m.out = undefined; m.z = floor(m); };
    for (const q of squads.filter(q => !q.team)) {
      if (q.spots.some(p => hit.has(p[2] % CELLS))) {
        const f = settleNear(q.cell, taken(q), q.kind, q.royal ? crew_ : undefined); if (!f) { if (q.royal) drop(q); else { dismiss(q); lost++; } continue; }
        if (f.c !== q.cell) moved++; q.cell = f.c; if (q.royal) crown.cell = f.c; q.spots = q.royal ? front(f.p.spots) : f.p.spots; q.men.forEach((m, i) => { m.home = q.spots[i]; home(m); });
      } else for (const m of q.men) if (hit.has(m.node % CELLS) || hit.has(cellOf(m.x, m.y)) || m.leg && hit.has(m.leg.to % CELLS)) home(m);
    }
    throne(); return { moved, lost };
  }
  function settleNear(c, used, kind, need, off) {      // off: не на самой клетке c, а рядом, и на земле
    const L = n => hyp(n % N - c % N, (n / N | 0) - (c / N | 0));
    for (const n of C.cells.map((_, n) => n).sort((a, b) => L(a) - L(b))) { if (off && C.cells[n] !== '.') continue; const p = placeFor(n, null, used, kind, need); if (!p.why) return { c: n, p }; }
    return null;
  }
  const fee = kind => Math.round(RULES.price[kind] * (rides(kind) && C.farms('O') ? 1 - COURT.horse : 1)), bill = (kind, n) => Math.floor(fee(kind) * n / RULES.men);      // цена отряда и цена нескольких солдат
  // кузница снаряжает замену павшим, пополнение с ней дешевле; fed: сколько солдат в отряде пришло по этой цене, за них и вернётся меньше
  const share = () => C.farms('Z') ? 1 - C.ARMS : 1, supply = (kind, n) => Math.ceil(fee(kind) * share() * n / RULES.men - 1e-6), worth_ = q => Math.max(0, Math.floor(fee(q.kind) * (q.men.length - C.ARMS * Math.min(q.fed || 0, q.men.length)) / RULES.men));
  function dismiss(q) { drop(q); C.pay(-worth_(q)); }
  // отпущенные игроком отряды: до боя их можно вернуть за те же деньги вместе с опытом
  let freed = [];
  function letGo(q) { if (q.royal) { crown.cell = -1; drop(q); throne(); return; } freed.push({ kind: q.kind, cell: q.cell, n: q.men.length, xp: q.xp || 0, paid: worth_(q), spots: q.spots, fed: q.fed || 0, fresh: q.fresh }); dismiss(q); }
  const goneAt = c => freed.findLast(o => o.spots.some(p => p[2] % CELLS === own(c))) || null;
  function revive(o) {
    if (C.gold < o.paid) return T`Не хватает ${o.paid - C.gold} золота, чтобы вернуть отряд`;
    const f = settleNear(o.cell, taken(), o.kind); if (!f) return T('Отряду негде встать');
    C.pay(o.paid); freed.splice(freed.indexOf(o), 1); const no = barred_(o.kind) && o.fresh; if (no) { freed.push(o); C.pay(-o.paid); return no === 'J' ? T('Рыцарям и арбалетчикам нужна казарма, целая. Она на вкладке «Двор»') : T('Коннице нужна конюшня, целая. Она на вкладке «Двор»'); } Object.assign(seat(o.kind, f, o.n, o.xp), { fed: o.fed, fresh: o.fresh }); return null;
  }
  function seat(kind, f, n, xp) { const q = makeSquad(0, kind, f.p.spots.slice(0, n)); q.spots = f.p.spots; q.cell = f.c; school(q, xp); for (const m of q.men) m.face = outward(m); return q; }
  const saveGone = () => freed.map(o => [KINDS.indexOf(o.kind), o.cell, o.n, o.xp, o.paid, o.fed || 0, ' JO'.indexOf(o.fresh || ' ')]);
  function loadGone(list) {
    freed = []; if (Array.isArray(list)) for (const e of list) { if (!Array.isArray(e) || !KINDS[e[0]] || !(e[1] >= 0 && e[1] < ALL)) continue; const f = settleNear(e[1], new Set(), KINDS[e[0]]), num = (v, a, b) => clamp(Math.round(v) || 0, a, b);
      if (f) freed.push({ kind: KINDS[e[0]], cell: e[1], n: num(e[2], 1, RULES.men), xp: num(e[3], 0, TOP_XP), paid: num(e[4], 0, 1e4), fed: num(e[5], 0, RULES.men), fresh: 'JO'[num(e[6], 0, 2) - 1], spots: f.p.spots }); }
  }
  // после победы в отрядах остались уцелевшие: сколько стоит вернуть остальных и само пополнение, на сколько хватит золота
  const short = () => squads.reduce((s, q) => s + (q.team || q.royal || barred_(q.kind) ? 0 : supply(q.kind, RULES.men - q.men.length)), 0);
  const waiting = () => [...new Set(squads.filter(q => ours(q) && q.men.length < RULES.men && barred_(q.kind)).map(q => barred_(q.kind)))];      // каких построек не хватает, чтобы пополнить отряды
  // новички учатся у выживших: уцелело большинство, опыт прежний, половина: чуть меньше, двое-трое: ступень ниже
  const mixed = (xp, left) => left >= 6 ? xp : left >= 4 ? Math.max(0, xp - 1) : RANK[Math.max(0, rankOf(xp) - 1)].from;
  let raised = [0, 0, 0];                 // сколько отрядов поднялось на ступень после победы
  function refill() {
    let came = 0; for (const q of squads.filter(ours)) {
      if (barred_(q.kind)) continue; const n = Math.min(RULES.men - q.men.length, Math.floor(C.gold * RULES.men / (fee(q.kind) * share()))); if (n <= 0) continue;
      const f = settleNear(q.cell, taken(q), q.kind); if (!f) continue;
      C.pay(supply(q.kind, n)); drop(q); const o = makeSquad(0, q.kind, f.p.spots.slice(0, q.men.length + n)); o.spots = f.p.spots; o.cell = f.c; school(o, Math.max(mixed(q.xp, q.men.length), house(coach(q.kind)) >= 0 ? COURT.drill : 0)); o.fed = Math.min(RULES.men, (q.fed || 0) + (share() < 1 ? n : 0)); if (q.fresh) o.fresh = q.fresh; for (const m of o.men) m.face = outward(m); came += n;
    }
    return came;
  }
  const busy = c => { const g = own(c); return squads.some(q => !q.team && q.spots.some(p => p[2] % CELLS === g)); };
  let before = null;                      // расстановка перед боем: после него всё возвращается к ней
  const save = () => before || squads.filter(ours).map(q => [KINDS.indexOf(q.kind), q.cell, ...(q.fed || q.fresh ? [q.men.length, q.xp || 0, q.fed || 0, ' JO'.indexOf(q.fresh || ' ')] : q.xp ? [q.men.length, q.xp] : q.men.length < RULES.men ? [q.men.length] : [])]);
  function load(list) {
    freed = []; for (const q of squads.filter(q => !q.team)) drop(q);
    if (Array.isArray(list)) for (const e of list) { if (!Array.isArray(e) || !KINDS[e[0]] || !(e[1] >= 0 && e[1] < ALL)) continue; const f = settleNear(e[1], taken(), KINDS[e[0]]);       // место рухнуло или занято: встаём на ближайшее свободное
      const n = clamp(Math.round(e[2]) || RULES.men, 1, RULES.men); if (!f) C.pay(-bill(KINDS[e[0]], n)); else Object.assign(seat(KINDS[e[0]], f, n, clamp(Math.round(e[3]) || 0, 0, TOP_XP)), { fed: clamp(Math.round(e[4]) || 0, 0, n), fresh: 'JO'[Math.round(e[5]) - 1] }); }
    throne();
  }
  function peace() {                      // всё как перед боем: павшие снова в строю
    const s = save(), back = C.thaw(false); bridges = new Map(); planks = new Map(); gear = []; before = null; forged = 1; blaze = new Map(); stones = []; puffs = []; fires = []; embers = []; events = []; gaps = new Map(); wickets = new Map(); unbarred.clear(); alight = new Map(); for (const q of squads) leaveGap(q); mode = 'peace'; pots = []; trebs = []; result = null; capture = 0; entry = false; hole = []; oak = 1; inKeep = 0; doorAt = -99; ladders.clear(); decks = 0; arrows = []; ladderStamp++; survey(); load(s); if (RULES.showSide) camp(); else { engines = []; for (const q of squads.filter(q => q.team)) drop(q); }
    return back;
  }
  function begin() {
    if (keep < 0) return T('Сначала поставьте башню с флагом: её и надо защитить');
    throne(); if (!squads.some(ours)) return T('Наймите хотя бы один отряд: выберите «Войско»');
    if (!squads.some(q => q.team)) camp();
    before = save(); freed = []; unbarred.clear(); turning = null; squads.filter(ours).forEach((q, i) => { q.no = i; }); king = royal() ? royal().men[0] : null; gloom = false; fate = ''; royalAt = 0; kept = 0; call = null; if (king) crown.cell = royal().cell; sold = C.market(); C.freeze(); mode = 'battle'; forged = house('Z') >= 0 ? COURT.arm + (house('C') >= 0 ? COURT.ore : 0) + (house('Ж') >= 0 ? COURT.water : 0) : 1;      // своя руда из каменоломни и вода для мехов и молота
    healed = 0; if (forged > 1) for (const m of men) if (!m.team) m.hp *= forged; blaze = new Map(); torch = 0; for (const q of squads) if (!q.team && kinds[own(Math.max(0, q.cell))] === 's' && q.cell >= 0) { const g = own(q.cell); heirs(q, { heir: true, node: g, top: above(headOf(g) + CELLS) }); } for (const b of bridges.values()) b.cut = false, b.rope = 0; for (const m of men) { m.rocks = ROCK.count; m.load = true; } planks = new Map();
    hood();
    const moat = C.cells.some((k, c) => k === 'm' && !C.ruin(c)); for (const o of gear) if (o.owner && (o.kind === 'ladder' || moat)) { o.q = o.owner; o.q[o.kind] = o; } clock = 0; hail = false; wickAt = watchAt = gapAt = dreadAt = turnAt = fell = recoilAt = nookAt = 0; turned = []; dread = null; routAt = 5; aloneAt = weakAt = -1; stillAt = 0; stillKey = ''; ladders.clear(); decks = 0; oak = 1; entry = false; inAt = inKeep = 0; doorAt = -99; fearAt = aidAt = 0; court = courtyard(); alight = new Map(); gaps = new Map(); for (const q of squads) { q.aid = undefined; q.lookAt = 0; q.told = -1; q.van = null; leaveGap(q); } capture = 0; result = null; endAt = 0; claims.clear(); again.clear(); road = track = felling = null; trunk.clear(); aimRoad(); toGoal = null;
    forts = []; vacant = []; idle = new Set(); risky = null; riskyKey = ''; sought = false; fortAt = 0; arson.clear(); embers = []; raiders = squads.filter(q => q.team); for (const q of raiders) q.raid = 0; if (raiders[0] && nearFarm(raiders[0].men[0], true, 1e8)) { const f = raiders.filter(q => !q.sail && !q.sly && !q.court && !shoots(q.kind) && !rides(q.kind) && q.kind !== 'knight'); for (const q of f.slice(-(raiders.length >= RAID.many ? 2 : 1) * RAID.squads)) q.raid = RAID.stops; }
    // выступают по общему сигналу так, чтобы подойти к замку вместе: кому дальше, тот выходит раньше. Набег не ждёт никого
    { const X = cx(keep) + 2, Y = cy(keep) + 2, foes = squads.filter(q => q.team), T = foes.map(q => rides(q.kind) ? 0 : hyp(q.men[0].x - X, q.men[0].y - Y) / STAT[q.kind].speed), last = Math.max(0, ...T); foes.forEach((q, i) => { q.planAt = .1 + i * .07; q.start = rides(q.kind) ? 0 : q.raid ? .5 : Math.min(MUSTER, last - T[i]) + i % 3 * .8; }); goalF(); findForts(); survey_(); muster(foes); aboard(); summon(); overlook(); [...engines].filter(e => e.R.speed).sort((a, b) => senior(a, b) ? -1 : 1).forEach((e, i) => { e.leave = i * 5; }); }
    return null;
  }

  // ---- ворота изнутри
  // куски земли, разделённые постройками: по ним видно, стоит ли враг за воротами или уже внутри
  const wards = () => cached('ward', () => { const id = new Int16Array(CELLS).fill(-1), free = g => (kinds[g] === '.' && open[g] !== '1') || kinds[g] === 's'; let n = 0; for (let g = 0; g < CELLS; g++) if (id[g] < 0 && free(g)) { const list = [g]; id[g] = n; for (let i = 0; i < list.length; i++) for (const d of DIR) { const b = near(list[i], d); if (b >= 0 && id[b] < 0 && free(b)) { id[b] = n; list.push(b); } } n++; } return id; });
  let turning = null;                       // какие ворота сейчас открывают изнутри и сколько уже сделано
  function innerPlan(q, lead) {
    if (shoots(q.kind) || alive(q) < INNER.men) return false; const old = q.task && q.task.unbar; if (old === undefined && squads.some(o => o !== q && o.team && o.task && o.task.unbar !== undefined && alive(o) >= INNER.men)) return false;
    const id = wards(); let best = null, from = null, d0 = INNER.far;
    for (const c of plots('g')) {
      if (openGate(c)) continue; const t = own(c), two = (C.turn(c) === 1 ? [1, 3] : [0, 2]).map(s => near(t, DIR[s])); if (two.some(g => g < 0)) continue; const X = cx(keep) + 2, Y = cy(keep) + 2, far = g => hyp(cx(g) - X, cy(g) - Y); two.sort((a, b) => far(a) - far(b)); const [inn, out] = two; if (!walk(inn, true) || id[inn] < 0 || id[inn] === id[out]) continue;
      if (!from) from = flood([lead.node], true, false, false); const L = from.dist[inn]; if (!(L < d0) || lead.node < CELLS && id[lead.node] >= 0 && id[lead.node] !== id[inn]) continue;
      if (men.reduce((n, m) => n + (m.team === 1 && !m.dead && m.node < CELLS && id[m.node] !== id[inn] ? 1 : 0), 0) < INNER.few) continue; d0 = L; best = { unbar: c, g: inn, t, d: [Math.sign(cx(t) - cx(inn)), Math.sign(cy(t) - cy(inn))] };
    }
    if (!best) return false; if (!turning || turning.c !== best.unbar) { turning = { c: best.unbar, done: 0 }; events.push({ winch: best.unbar }); } setTask(q, best); return true;
  }
  function unbar(m, q, t, dt, s) {
    if (openGate(t.unbar) || C.ruin(t.unbar) || !turning || turning.c !== t.unbar) return replan(q);
    const X = cx(t.t) - t.d[0] * 2.8 - t.d[1] * m.side * .7, Y = cy(t.t) - t.d[1] * 2.8 + t.d[0] * m.side * .7, f = field(t.g, true);
    if (m.node !== t.g && f.dist[m.node] < 1e8) { follow(m, f, dt, s.speed * 1.15); return; } if (m.node !== t.g) { const k = flagField(true); if (k.dist[m.node] < 1e8) follow(m, k, dt, s.speed); return; }
    if (sub(m, X, Y) > 1.4) steer(m, X, Y, dt, s.speed); m.want = Math.atan2(t.d[1], t.d[0]); if (sub(m, X, Y) > 2.4 || q.men.filter(o => !o.dead && o.node === t.g).indexOf(m) >= INNER.hands) return;
    if (m.rest <= 0) { m.rest = s.rest; m.act = .6; m.struck = true; m.bow = false; } turning.done += dt; const b = [...bridges.values()].find(b => b.t === t.t && !b.cut);
    if (turning.done < INNER.bar + (C.bar(t.unbar) ? INNER.grate : 0) + (b ? INNER.winch : 0)) return;
    unbarred.add(t.unbar); if (b) { b.cut = true; b.rope = 1; } turning = null; setTask(q, null); events.push({ unbar: t.unbar }); changed(); rush();
  }

  // ---- диверсанты: отряд с мечами в тёмных плащах. Пока идёт приступ, лезут по камням без верёвок туда, где нет охраны, спускаются во двор и открывают ворота изнутри
  // from: с какой волны, every: в какую по счёту приходят, few: сколько их в первый раз, дальше каждый раз на одного больше, wait: когда выходят из лагеря, lurk: за сколько метров до скалы, вне глаз стрелков, залегают и ждут разгара боя, heat: пока столько своих (и part от живых) не сойдётся с защитниками вплотную, spent: или не поляжет такая доля войска, late: дольше стольких секунд не ждут, rise: какой высоты скала годится, wide: сколько клеток она занимает, top: предел вместе со стеной;
  // toss: сколько секунд высматривают путь, up и run: метров в секунду вверх и вдоль, gap: через сколько лезет следующий, ropes: во сколько рядов лезут; guard: ближе стольких метров наверху охрана, fear: насколько она отпугивает;
  // cut: за сколько человеко-секунд сбрасывают со скалы целый ряд, near: с какого расстояния, fall: урон упавшему, hit: во сколько раз больнее стрела и камень тому, кто висит, notice: на кого отвлекаются, seen: тёмные плащи стрелки замечают только с такого расстояния
  const FORT = { way: 20, base: .3, bow: .012, top: .85, each: 7, part: .34, few: 3, back: 120, sack: 240, loot: 70, toll: .1, least: 8, wary: 6, shot: 24 };
  const SLY = { from: 5, every: 2, few: 5, wait: 28, lurk: 26, heat: 10, part: .2, spent: .35, late: 150, rise: 3.4, wide: 4, top: 21, toss: 1, up: 1.15, run: 1.7, gap: 2.2, ropes: 3, guard: 11, fear: 6, cut: 4, near: 4.2, fall: 70, hit: 1.6, notice: 2.4, reach: 110, seen: 13 };
  const slyWave = () => wave >= SLY.from && (wave - SLY.from) % SLY.every === 0;
  // где можно влезть: a подножие, t верх (земля или стена на краю скалы), g и c ворота, которые откроют
  function crags(from) {
    const id = wards(), doors_ = [];
    for (const c of plots('g')) { if (openGate(c)) continue; const t = own(c), two = (C.turn(c) === 1 ? [1, 3] : [0, 2]).map(s => near(t, DIR[s])); if (two.some(g => g < 0)) continue; const X = cx(keep) + 2, Y = cy(keep) + 2, far = g => hyp(cx(g) - X, cy(g) - Y); two.sort((a, b) => far(a) - far(b)); const [inn, out] = two; if (walk(inn, true) && id[inn] >= 0 && id[inn] !== id[out]) doors_.push({ c, t, g: inn, id: id[inn], f: field(inn, true) }); }
    const l = []; if (!doors_.length) return l; const land = n => open[n] === '0' || open[n] === '3';
    for (let a = 0; a < CELLS; a++) {
      if (kinds[a] !== '.' || !walk(a, true) || from && !(from.dist[a] < 1e8)) continue; const z = groundZ(cx(a), cy(a));
      for (const d of AROUND) for (let k = 1, b = a; k <= SLY.wide; k++) {
        b = near(b, d); if (b < 0) break; if (!land(b)) { if (groundZ(cx(b), cy(b)) < z - .8) break; continue; } if (k < 2) break;
        const h = groundZ(cx(b), cy(b)) - z, wall = TOP[kinds[b]] && !isKeep(b), t = wall ? b + CELLS : b; if (h < SLY.rise || !wall && !walk(b, true) || (wall ? topZ(b) - z : h) > SLY.top) break;
        for (const o of doors_) if (id[a] !== o.id && o.f.dist[t] < SLY.reach) l.push({ a, t, h, d, k, gate: o.c, cost: (from ? from.dist[a] * .5 : 0) + o.f.dist[t] + h * 2 }); break;
      }
    }
    return l;
  }
  const watch = r => men.reduce((n, m) => n + (!m.team && !m.dead && !(m.hide > 0) && hyp(m.x - cx(r.t), m.y - cy(r.t)) < SLY.guard && m.z > groundZ(cx(r.a), cy(r.a)) + SLY.rise - 1 ? 1 : 0), 0);
  function pickCrag(q, not) { const m = q.men.find(m => !m.dead && !m.cling); if (!m) return null; let best = null, d = 1e9; for (const r of crags(flood([m.node % CELLS], true, false, false))) { if (not && not.includes(r.a)) continue; const w = r.cost + watch(r) * SLY.fear; if (w < d) { d = w; best = r; } } return best; }
  // перед боем один из отрядов врага становится диверсантами, если есть куда лезть
  function hood() {
    const was = squads.find(q => q.team && q.sly); if (!wave || keep < 0 || !slyWave()) return; const all = was ? [was] : squads.filter(q => q.team && afoot(q)).sort((a, b) => (a.kind === 'sword' ? 0 : a.kind === 'spear' ? 1 : 2) - (b.kind === 'sword' ? 0 : b.kind === 'spear' ? 1 : 2)); if (!was && all.length < 3) return;
    const q = all[0], r = pickCrag(q); if (!r) { if (was) { was.sly = null; was.mask = null; for (const m of was.men) m.look = null; outfit(was, was.men[0].x, was.men[0].y, was.men[0].face); } return; }
    q.sly = { state: 'wait', r, ropes: [], at: 0, tries: [], again: 0 }; if (was) return; q.mask = 'sly'; q.kind = 'sword'; for (const m of q.men) { m.hp *= STAT.sword.hp / STAT[m.kind].hp; m.kind = 'sword'; m.look = 'sly'; } gear = gear.filter(o => o.owner !== q);
    const extra = new Set(q.men.slice(Math.min(RULES.men, SLY.few + Math.floor((wave - SLY.from) / SLY.every)))); q.men = q.men.filter(m => !extra.has(m)); men = men.filter(m => !extra.has(m));
  }
  // путь одного ряда по камням: от подножия до края, а если на краю стена, то и на неё; чуть петляет, как удобнее руке
  function rope(r, n) {
    const [i, j] = r.d, L = hyp(i, j), dx = i / L, dy = j / L, off = (n - (SLY.ropes - 1) / 2) * 1.5, A = [cx(r.a) + dx * 1.2 - dy * off, cy(r.a) + dy * 1.2 + dx * off], up = r.t >= CELLS, b = r.t % CELLS, end = up ? 2.1 : -.4, far = hyp(cx(b) - cx(r.a), cy(b) - cy(r.a)) - 1.2 - end, pts = [], len = [0], N_ = Math.max(4, Math.ceil(far / .5));
    for (let k = 0; k <= N_; k++) { const e = Math.sin(k * .9 + n * 2.3) * .28 * Math.min(1, k / 2, (N_ - k) / 2), x = A[0] + dx * far * k / N_ - dy * e, y = A[1] + dy * far * k / N_ + dx * e; pts.push([x, y, Math.max(groundZ(x, y), k ? pts[k - 1][2] : -9)]); } if (up) { const p = pts[N_]; pts.push([p[0], p[1], topZ(b) + .2]); pts.push([p[0] + dx * 1.5, p[1] + dy * 1.5, topZ(b)]); }
    for (let k = 1; k < pts.length; k++) { const p = pts[k], o = pts[k - 1], h = hyp(p[0] - o[0], p[1] - o[1]), v = Math.abs(p[2] - o[2]); len.push(len[k - 1] + h / SLY.run + v / SLY.up); }      // len: за сколько секунд сюда долезают
    const steep = pts.map((_, k) => { const p = pts[Math.max(0, k - 2)], o = pts[Math.min(pts.length - 1, k + 1)]; return Math.abs(o[2] - p[2]) > .45 * hyp(o[0] - p[0], o[1] - p[1]); });      // где круто, лезут, а по ровному идут
    return { pts, len, steep, all: len[len.length - 1], cut: 0, gone: false, next: clock + SLY.toss + n * 2 % 3 * .75, t: 0, want: Math.atan2(dy, dx) };
  }
  function tumble(m) { const o = m.cling; m.cling = null; if (!o) return; const p = o.w.pts[0]; m.x = p[0] + (rnd() - .5) * 1.4; m.y = p[1] + (rnd() - .5) * 1.4; m.node = o.r.a; }
  function hang(m, dt) {
    const o = m.cling, w = o.w; if (w.gone) { const h = m.z; tumble(m); m.down = 1.2; m.z = h; hurt(m, SLY.fall * clamp((h - w.pts[0][2]) / 5, .3, 2) * (.7 + rnd() * .6)); return; }
    o.s += dt; m.go = .5; m.act = 0; m.foe = null; m.want = w.want; let k = 1; while (k < w.len.length - 1 && w.len[k] < o.s) k++; o.steep = w.steep[k]; const u = clamp((o.s - w.len[k - 1]) / (w.len[k] - w.len[k - 1] || 1), 0, 1), a = w.pts[k - 1], b = w.pts[k]; m.x = a[0] + (b[0] - a[0]) * u; m.y = a[1] + (b[1] - a[1]) * u; m.z = a[2] + (b[2] - a[2]) * u;
    if (o.s < w.all) return; const g = o.r.t % CELLS; m.cling = null; m.over = true; m.node = TOP[kinds[g]] ? g + CELLS : walk(g, true) ? g : o.r.a; if (m.node === o.r.a) { m.x = cx(m.node); m.y = cy(m.node); } m.z = floor(m);
  }
  function endSly(q) { q.sly.ropes = []; q.sly = null; assign(q, 'assault', { after: .1 }); q.start = clock; }
  // разгар боя: пехота уже на лестницах, на стенах или рубится, и лучникам не до скал
  function heated(q) {
    if (clock > SLY.late) return true; let hot = 0, all = 0, lost = 0;
    for (const m of men) if (m.team && m.q !== q && !m.court && !shoots(m.kind)) { all++; if (m.dead) lost++; else if (m.leg || m.node >= CELLS || m.foe && !m.foe.dead && gap(m, m.foe) < 2.5) hot++; }
    return hot >= Math.max(SLY.heat, (all - lost) * SLY.part) || lost > all * SLY.spent;
  }
  function runSly(q, dt) {
    const S = q.sly, on = q.men.filter(m => !m.dead); if (!on.length) { S.ropes = []; return; } const r = S.r, hung = on.filter(m => m.cling), over = on.filter(m => m.over), low = on.filter(m => !m.cling && !m.over);
    if (openGate(r.gate) || C.ruin(r.gate) || C.cells[r.gate] !== 'g') { if (!hung.length) endSly(q); return; }
    if (S.state === 'wait') { if (clock > SLY.wait) S.state = 'go'; return; }
    if (!S.hot && clock > (S.look || 0)) { S.look = clock + 1; S.hot = heated(q); }
    if (S.state === 'go') { if (!low.length) { endSly(q); return; } if (!S.hot) return;
      const near_ = low.filter(m => sub(m, cx(r.a), cy(r.a)) < 5.5); if (!near_.length) { S.at = 0; if (!(field(r.a, true).dist[low[0].node] < 1e8)) { const n = pickCrag(q); if (n) S.r = n; else endSly(q); } return; }
      if (!S.at) { S.at = clock; if (watch(r) > 2 && S.tries.length < 2) { S.tries.push(r.a); const n = pickCrag(q, S.tries); if (n && watch(n) < watch(r)) { S.r = n; S.at = 0; return; } } }
      if (near_.length < low.length * .7 && clock - S.at < 12) return; S.state = 'climb'; S.ropes = Array.from({ length: SLY.ropes }, (_, n) => rope(r, n)); events.push({ rope: true, x: cx(r.t), y: cy(r.t) }); return;
    }
    const top = r.t % CELLS, z = S.ropes.length ? S.ropes[0].pts[S.ropes[0].pts.length - 1][2] : 0;
    const guards = men.filter(m => !m.team && !m.dead && !m.leg && !(m.hide > 0) && !(m.foe && !m.foe.dead && !m.foe.cling && gap(m, m.foe) < 2.5) && Math.abs(m.z - z) < 2 && sub(m, cx(top), cy(top)) < SLY.near);
    for (const w of S.ropes) if (!w.gone) {
      w.t += dt; if (w.t < SLY.toss) continue; const n = S.ropes.indexOf(w); if (guards.length && hung.some(m => m.cling.w === w && m.cling.s > w.all * .3)) { w.cut += dt * Math.min(guards.length, 6) / SLY.ropes; for (const m of guards) if (m.rest <= 0) { m.rest = 1.1; m.act = .6; m.struck = true; m.bow = false; } if (w.cut > SLY.cut) { w.gone = true; continue; } }
      if (clock < w.next) continue; const m = low.filter(m => !m.cling && !(m.down > 0) && sub(m, w.pts[0][0], w.pts[0][1]) < 5).sort((a, b) => sub(a, w.pts[0][0], w.pts[0][1]) - sub(b, w.pts[0][0], w.pts[0][1]))[0]; if (m) { m.cling = { w, r, s: 0, n }; w.next = clock + SLY.gap; }
    }
    if (hung.length || !S.last) S.last = clock;      // никто не лезет 12 секунд: застряли у подножия, не ждут вечно
    if (!hung.length && (!low.length || clock - S.last > 12 || S.ropes.every(w => w.gone))) {      // все наверху, или всех сбросили: тогда ещё одна попытка в другом месте, а потом они обычный отряд
      if (over.length >= INNER.men) S.state = 'gate'; else if (S.again++ < 1) { S.tries.push(r.a); const n = pickCrag(q, S.tries); if (n) { S.r = n; S.ropes = []; S.at = 0; S.last = 0; S.state = 'go'; } else endSly(q); } else endSly(q); if (!q.sly) return;
    }
    if (over.length >= INNER.men && !(q.task && q.task.unbar === r.gate)) {
      const t = own(r.gate), two = (C.turn(r.gate) === 1 ? [1, 3] : [0, 2]).map(s => near(t, DIR[s])), X = cx(keep) + 2, Y = cy(keep) + 2; two.sort((a, b) => hyp(cx(a) - X, cy(a) - Y) - hyp(cx(b) - X, cy(b) - Y)); const inn = two[0];
      if (!(field(inn, true).dist[over[0].node] < 1e8)) { if (!hung.length) endSly(q); return; } setTask(q, { unbar: r.gate, g: inn, t, d: [Math.sign(cx(t) - cx(inn)), Math.sign(cy(t) - cy(inn))] }); if (!turning || turning.c !== r.gate) { turning = { c: r.gate, done: 0 }; events.push({ winch: r.gate }); }
    }
  }
  function slyStep(m, dt, s) {
    const q = m.q, S = q.sly, r = S.r;
    if (m.over) { if (q.task && q.task.unbar !== undefined) unbar(m, q, q.task, dt, s); return; }
    if (S.state === 'wait') return; if (S.state === 'gate') { m.want = Math.atan2(r.d[1], r.d[0]); return; }
    if (!S.hot && sub(m, cx(r.a), cy(r.a)) < SLY.lurk) { m.want = Math.atan2(cy(r.a) - m.y, cx(r.a) - m.x); return; }
    if (m.node !== r.a && sub(m, cx(r.a), cy(r.a)) > 4.5) { follow(m, field(r.a, true), dt, s.speed * 1.15); return; }
    const i = q.men.indexOf(m), L = hyp(...r.d), dx = r.d[0] / L, dy = r.d[1] / L, a = 1.1 - Math.floor(i / 3) * .9, b = (i % 3 - 1) * 1.15; steer(m, cx(r.a) + dx * a - dy * b, cy(r.a) + dy * a + dx * b, dt, s.speed); m.want = Math.atan2(dy, dx);
  }

  // ---- решения врага
  let fearAt = 0; const claims = new Map(); let toGoal = null, goalStamp = -1;
  const logsTask = o => ({ logs: o.g, g: near(o.g, [-o.d[0], -o.d[1]]), t: o.g, d: o.d });
  // зря лезть: со стены t дорога к флагу спускается на ту же землю, с которой на неё влезли (стена или башня стоит отдельно от замка)
  function vain(f, g, t) {
    const id = wards(); if (!(id[g] >= 0)) return false; f.land = f.land || new Map(); let w = f.land.get(t);
    if (w === undefined) { let n = t + CELLS; for (let i = 0; i < 400 && n >= CELLS && !isKeep(n % CELLS); i++) n = f.next[n]; w = n >= 0 && n < CELLS && !isKeep(n) ? n : -1; f.land.set(t, w); }
    return w >= 0 && id[w] === id[g];
  }
  // за стеной ли эта клетка и ведёт ли с неё дорога к флагу, не выходя обратно в поле
  function ahead(n) {
    const f = toGoal, out = f && cached('out', outside); if (!f || n % CELLS !== n && !(f.dist[n] < 1e8) || n < CELLS && out[n]) return false; f.on = f.on || new Map(); let ok = f.on.get(n);
    if (ok === undefined) { ok = f.dist[n] < 1e8; let b = n; for (let i = 0; ok && i < 400 && f.next[b] >= 0; i++) { b = f.next[b]; if (b < CELLS && out[b]) ok = false; } f.on.set(n, ok); } return ok;
  }
  // уже во дворе, а отряд ещё снаружи у стены: назад к нему не лезет, идёт к флагу
  const within = (m, t) => { if (t && m.over && t.g >= 0 && t.g < CELLS && t.t >= 0 && m.over === key(t.g, t.t)) { m.q.planAt = Math.min(m.q.planAt, clock + 1); return true; }      // уже перелез тут и спустился: по кругу не лезет, идёт дальше
    if (!t || t.go || m.q.fort || !(t.g >= 0) || t.g >= CELLS || m.node >= CELLS || t.unbar !== undefined || t.king || t.ledge !== undefined || t.cut !== undefined || t.burn !== undefined || !cached('out', outside)[t.g] || !ahead(m.node)) return false; m.q.planAt = Math.min(m.q.planAt, clock + 1); return true; };
  // отряд разделила стена: кто уже внутри, дальше воюет сам, своим отрядом
  function part(q) {
    if (q.fort || q.sly || q.sail || q.aboard || q.rally || q.hold || rides(q.kind)) return; const on = q.men.filter(m => !m.dead), inn = on.filter(m => !m.leg && !m.bear && !m.push && !m.hack && !m.ward && ahead(m.node)); if (!inn.length || on.length - inn.length < 1 || !on.some(m => m.node < CELLS && !m.leg && !ahead(m.node))) return;
    let o = squads.find(o => o !== q && o.team && o.inside && o.kind === q.kind && alive(o) && alive(o) + inn.length <= RULES.men);
    if (!o) { o = { ...q, men: [], task: null, ladder: null, board: null, van: null, prize: false, raid: 0, inside: true, placed: false }; squads.push(o); } o.planAt = Math.min(o.planAt, clock + .3); for (const m of inn) { m.q = o; o.men.push(m); } q.men = q.men.filter(m => !inn.includes(m));
  }
  // ---- маленький замок в стороне от главного: свои стены, свой гарнизон, башни с флагом нет. Если он у дороги врага, часть войска иногда берёт его
  // way: ближе стольких метров к дороге, base и bow: вероятность нападения и сколько к ней добавляет каждый стрелок, each: один отряд на стольких защитников, part: какую долю отрядов отвлекают, back: насколько не хочется слезать со стены обратно в поле, toll и least: потеряли у него такую долю приступа, но не меньше стольких: бросают и идут к флагу, wary: насколько дороже потом дорога под его стенами, ближе shot метров
  let forts = [], forting = null, fortAt = 0, sought = false;
  // пустой маленький замок: ни солдат, ни орудий, башни с флагом нет. Его стены врагу не нужны, а вот хозяйство внутри один-два отряда жгут
  let vacant = [], idle = new Set();
  const manned = f => garrison(f).length > 0 || trebs.some(o => !o.dead && f.cells.includes(own(o.c))),
    stock = f => farmsLeft().filter(c => f.regs.has(f.id[own(c)]) || f.yard.has(c)),
    round_ = c => { const o = [], i0 = own(c), [nx, ny] = half(c).map(v => v / 2); for (let j = -1; j <= ny; j++) for (let i = -1; i <= nx; i++) { const g = i0 + i + j * W; if (g >= 0 && g < CELLS && (i0 % W) + i >= 0 && (i0 % W) + i < W && walk(g, true)) o.push(g); } return o; },
    wants_ = f => f.sack ? stock(f).flatMap(round_) : garrison(f).map(m => m.node);
  function findForts() {
    vacant = []; if (keep < 0 || !wave) return; const id = wards().slice(), out = outside(), wild = new Set(), comp = new Int16Array(CELLS).fill(-1), all = []; for (let g = 0; g < CELLS; g++) if (out[g] && id[g] >= 0) wild.add(id[g]);
    for (const s of [...FROM().map(e => cellOf(e.x, e.y)), ...berths.map(b => cellOf(...b.out))]) if (s >= 0 && id[s] >= 0) wild.add(id[s]);
    const solid = g => TOP[kinds[g]] || kinds[g] === 'o';
    for (let g = 0; g < CELLS; g++) if (comp[g] < 0 && solid(g)) { const l = [g], regs = new Set(); comp[g] = all.length; for (let i = 0; i < l.length; i++) for (const d of AROUND) { const b = near(l[i], d); if (b < 0) continue; if (solid(b)) { if (comp[b] < 0) { comp[b] = all.length; l.push(b); } } else if (id[b] >= 0 && !wild.has(id[b])) regs.add(id[b]); } all.push({ n: all.length, cells: l, regs }); }
    const main = new Set([comp[keep]]), mine = new Set(all[comp[keep]].regs); for (let more = true; more;) { more = false; for (const f of all) if (!main.has(f.n) && [...f.regs].some(r => mine.has(r))) { main.add(f.n); for (const r of f.regs) mine.add(r); more = true; } }
    const road_ = []; for (const e of FROM()) for (let n = cellOf(e.x, e.y), i = 0; n >= 0 && i < 400; n = toGoal.next[n], i++) road_.push(n % CELLS);
    for (const f of all) {
      if (main.has(f.n)) continue; f.id = id; f.comp = comp; f.yard = new Set(farmsLeft().filter(c => round_(c).some(g => f.regs.has(id[g])))); vacant.push(f); f.way = f.cells.some(c => road_.some(b => hyp(cx(c) - cx(b), cy(c) - cy(b)) < FORT.way));
    }
  }
  const garrison = f => men.filter(m => !m.team && !m.dead && !(m.hide > 0) && m.kind !== 'king' && (m.node >= CELLS ? f.comp[m.node - CELLS] === f.n : f.regs.has(f.id[m.node])));
  // какие замки с гарнизоном берут в этот приступ
  function rollForts() { for (const f of vacant) { const g = garrison(f); if (g.length < FORT.few || !f.way || f.spent || f.left === bout || forts.includes(f)) continue; f.sent = 0; f.rich = stock(f).length > 0; f.till = clock + FORT.sack; if (rnd() < Math.min(FORT.top, FORT.base + FORT.bow * g.filter(m => shoots(m.kind)).length)) forts.push(f); } }
  function fortField(f, climb) {
    return cached('fort' + f.n + climb + Math.floor(clock / 2) + '_', () => { const to = new Set(); for (const n of wants_(f)) { to.add(n); if (n >= CELLS) for (const d of DIR) { const b = near(n - CELLS, d); if (b >= 0 && TOP[kinds[b]] && !isKeep(b)) to.add(b + CELLS); } } if (climb) dig = true; const r = flood([...to], true, climb, true); dig = false; return r; });
  }
  // дорога под стрелами замка, который бросили, пешим дороже: обходят, где можно
  let risky = null, riskyKey = '';
  function beware() {
    const l = vacant.filter(f => shunned(f) && manned(f)), k = l.map(f => f.n).join(); if (k === riskyKey) return; riskyKey = k; ladderStamp++; risky = l.length ? new Uint8Array(CELLS) : null;
    for (const f of l) for (let g = 0; g < CELLS; g++) if (!risky[g] && f.cells.some(c => hyp(cx(c) - cx(g), cy(c) - cy(g)) < FORT.shot)) risky[g] = 1;
  }
  function runForts() { if (!sought) { sought = true; rollForts(); sackers(); fortAt = clock + 1; } if (!vacant.length || clock < fortAt) return; fortAt = clock + 1; tally(); beware(); survey_(); for (const f of forts) if (f.sack ? !stock(f).length || !idle.has(f.cells[0]) || clock > f.till : !garrison(f).length || clock > f.till || f.rich && !stock(f).length) { f.done = f.spent = true;      // хозяйство сожжено: остаток гарнизона на дальней стене войско не держит, цель флаг
       f.sack = false; for (const q of squads) if (q.fort === f) assign(q, 'assault', { after: rnd() * .5 }); } forts = forts.filter(f => !f.done); }
  // сколько людей стоил маленький замок за этот приступ. Дороже предела: бросают все разом и до следующего приступа туда не ходят
  function tally() {
    for (const m of men) if (m.team && m.dead && !m.told) { m.told = true; for (const f of vacant) { const mine = m.q && (m.q.fort === f || m.q.task && m.q.task.sack === f.n + 1); if (f.cells.some(c => hyp(cx(c) - m.x, cy(c) - m.y) < (mine ? 40 : 14))) { if (f.bout !== bout) { f.bout = bout; f.cost = 0; } f.cost++; break; } } }
    for (const f of vacant) if (f.bout === bout && f.left !== bout && f.cost > Math.max(FORT.least, brought * FORT.toll) && manned(f)) { f.left = bout; f.done = true; for (const q of squads) if (q.fort === f || q.task && q.task.sack === f.n + 1) assign(q, 'assault', { after: rnd() * .5 }); for (const e of engines) if (e.aim && e.aim.c >= 0 && !e.dock && !e.deck && !(e.dug >= 0) && f.cells.includes(own(e.aim.c))) { e.aim = null; e.look = 0; } forts = forts.filter(o => o !== f); goalStamp = -1; }
  }
  const shunned = f => f.spent || f.left === bout;
  function survey_() { idle = new Set(); for (const f of vacant) if (shunned(f) || !manned(f)) for (const c of f.cells) idle.add(c); }
  // кто пойдёт жечь хозяйство в пустом замке: один отряд, у большого войска два. Остальные идут к главному
  function sackers() {
    const all = squads.filter(q => q.team), free = all.filter(q => afoot(q) && !shoots(q.kind) && q.kind !== 'knight' && alive(q) >= 5 && ['assault', 'wait'].includes(duty(q)) && !q.board), l = vacant.filter(f => !shunned(f) && idle.has(f.cells[0]) && stock(f).length);
    for (let k = all.length >= RAID.many ? 2 : 1; k > 0 && l.length && free.length > 1; k--) { const f = l[k % l.length], x = cx(f.cells[0]), y = cy(f.cells[0]); free.sort((a, b) => sub(a.men[0], x, y) - sub(b.men[0], x, y)); if (!forts.includes(f)) { f.sack = true; f.done = false; f.till = clock + FORT.sack; forts.push(f); } const q = free.shift(); assign(q, 'raze', { f }); q.zone = null; }
  }
  // кто уже внутри пустого замка, жжёт ближнюю постройку, остальные ещё лезут
  function loot(m, q, f) {
    if (m.leg || !(f.dist[m.node] < 1e8)) return null; if (m.loot && !C.ruin(m.loot.burn)) return m.loot; m.loot = null; let d = 1e8;
    for (const c of stock(q.fort)) for (const g of round_(c)) { const L = hyp(cx(g) - m.x, cy(g) - m.y); if (L < d && field(g, true).dist[m.node] < 1e8) { d = L; m.loot = { burn: c, g, d: [1, 0] }; } } return m.loot;
  }
  // дорога во двор маленького замка открыта, а внутри хозяйство: до двух отрядов идут его жечь, даже если гарнизон ещё жив
  function raze(q) {
    const old = q.task && q.task.sack; if (old && !C.ruin(q.task.burn)) return true; if (!vacant.length || !afoot(q) || shoots(q.kind) || alive(q) < 3 || q.prize || !may(q, 'raze')) return false;
    const lead = q.men.find(m => !m.dead && !m.leg && m.node < CELLS); if (!lead) return false; let from = null, best = null, d = FORT.loot;
    for (const f of vacant) {
      const l = f.left === bout ? [] : stock(f); if (!l.length || squads.filter(o => o !== q && o.team && alive(o) && o.task && o.task.sack === f.n + 1).length >= 2) continue; from = from || flood([lead.node], true, false, false);
      for (const c of l) for (const g of round_(c)) if (from.dist[g] < d) { d = from.dist[g]; best = { burn: c, g, d: [1, 0], sack: f.n + 1 }; }
    }
    if (!best) return false; setTask(q, best); return true;
  }
  function fortFor(q) {
    if (q.fort) return q.fort; if (!forts.length || !afoot(q) || !may(q, 'raze') || q.prize || q.board || alive(q) < 5 || q.men.some(m => !m.dead && m.node >= CELLS)) return null;
    const foot_ = squads.filter(o => o.team && afoot(o) && alive(o)); for (const f of forts) { if (f.sack) continue; const n = clamp(Math.ceil(garrison(f).length / FORT.each), 1, Math.max(1, Math.floor(foot_.length * FORT.part))); if (f.sent < n * 2 && foot_.filter(o => o.fort === f).length < n) { f.sent++; return q.fort = f; } } return null;
  }
  // маленький замок дорогу к главному не закрывает: через его стены к главному не лезут, обходят. Иначе все копятся у чужой лестницы
  function bypass() {
    let mask = null; if (vacant.length) { const reach = flood(FROM().map(e => cellOf(e.x, e.y)).filter(g => g >= 0), true, false, false), main = walls.filter(g => !vacant.some(f => f.cells.includes(g))), open_ = main.some(w => { for (let i = -3; i < 4; i++) for (let j = -3; j < 4; j++) { const g = near(w, [i, j]); if (g >= 0 && reach.dist[g] < 1e8) return true; } return false; }); if (open_) { mask = new Uint8Array(CELLS * 2); for (const f of vacant) for (const c of f.cells) mask[c + CELLS] = 1; } }
    return mask;
  }
  function goalF() { if (goalStamp !== ladderStamp || !toGoal) { const f = flagCells(); avert = bypass(); dig = true; toGoal = flood(f, true, true, true); dig = false; avert = null; goalStamp = ladderStamp; } }
  function plan(q) {
    goalF(); part(q); if (raze(q)) return; const f = fortFor(q); if (!f) return plan_(q); const was = toGoal; toGoal = fortField(f, true); forting = f; plan_(q); forting = null; if (goalStamp === ladderStamp) toGoal = was; else toGoal = null;
  }
  // Ров засыпают и частокол рубят не везде, а в нескольких местах, всем миром. most: сколько проходов в одной преграде, storm: в общем штурме, round: крюк короче стольких метров к готовому проходу лучше нового, crew и axes: сколько отрядов на одно место во рву и у частокола
  const PASS = { most: 2, storm: 3, round: 60, crew: 3, axes: 2 };
  // ответ: можно ли отряду начинать проход в клетке w. Можно рядом с уже начатым или готовым, а новый, только пока их мало. Считают те, до которых отряду есть дорога
  function passages(q, from) {
    const far = (a, b) => Math.max(Math.abs(a % W - b % W), Math.abs(Math.floor(a / W) - Math.floor(b / W))), type = g => C.cells[plot(g)], l = [], add = g => { if (g >= 0 && 'mi'.includes(type(g)) && DIR.some(d => { const n = near(g, d); return n >= 0 && from.dist[n] < 1e8; })) l.push(g); };
    for (const o of squads) if (o !== q && o.team && o.task && !o.task.board && !o.task.tree && !o.task.cover && !o.task.wait && alive(o)) add(o.task.hew !== undefined ? o.task.hew : o.task.w >= 0 ? o.task.w : -1);
    C.cells.forEach((k, c) => { if ('mi'.includes(k) && C.ruin(c)) add(own(c)); });
    const sets = { m: [], i: [] }; for (const g of l) { const n = sets[type(g)], k = n.filter(s => s.some(a => far(a, g) < 2)); if (!k.length) n.push([g]); else { k[0].push(g); for (const s of k.slice(1)) { k[0].push(...s); n.splice(n.indexOf(s), 1); } } }
    const most = scheme && scheme.p === 'storm' ? PASS.storm : PASS.most; return w => {
      for (const d of [[1, 0], [0, 1]]) { const a = near(w, d), b = near(w, [-d[0], -d[1]]); if (a >= 0 && b >= 0 && from.dist[a] < 1e8 && from.dist[b] < 1e8 && Math.abs(from.dist[a] - from.dist[b]) < PASS.round) return false; }      // на ту сторону уже есть дорога
      const n = sets[type(w)]; return !n || n.length < most || n.some(s => s.some(a => far(a, w) < 2));
    };
  }
  function plan_(q) {                      // куда отряду лезть: ближняя и хуже защищённая стена или открытый проход
    const lead = q.men.find(m => !m.dead && !m.leg) || q.men.find(m => !m.dead); if (!lead) return;
    if (!forting) { if (q.raid && raidPlan(q, lead)) return; if (yardPlan(q, lead)) return;
    if (innerPlan(q, lead)) return; if (kingPlan(q, lead)) return; if (ledgePlan(q, lead)) return; }
    if (q.van) { const o = q.van; if (gaps.get(o.g) !== o || idle.has(o.g) || lead.node >= CELLS || !o.shut && !(flagField(true).dist[lead.node] < 1e8) || !(field(near(o.g, [-o.d[0], -o.d[1]]), true).dist[lead.node] < 1e8)) q.van = null; else return setTask(q, o.shut ? logsTask(o) : { go: true }); }
    const way = road && road.q === q ? road : track && track.q === q ? track : felling && felling.q === q ? felling : digging(q) ? track || felling : null, from0 = way && !q.men.every(m => m.dead || m.node >= CELLS || m.leg) ? flood([way.g], true, false, false) : null;
    if (from0 && from0.dist[lead.node] < 1e8) {
      return setTask(q, way.list || kinds[way.w] === 'i' || kinds[way.w] === 'y' ? { hew: way.w, g: way.g, t: way.w, d: way.d, road: true, tree: !!way.list } : way.bridge ? { cut: way.w, at: way.g, g: way.w, t: way.t, d: way.d, road: true } : { w: way.w, g: way.g, d: way.d, s: loadAt(way.w, way.g, from0, q.camp), board: null, cover: false, road: true });
    }
    const from = flood([lead.node], true, false, false), best = { cost: 1e9 }, loose = gear.filter(o => o.kind === 'ladder' && !o.q && from.dist[cellOf(o.x, o.y)] < 1e8); let alt = null, altCost = 1e9;
    for (const g of forting ? wants_(forting) : flagCells()) if (from.dist[g] + 6 < best.cost) { let bad = 0; if (!forting && (turned.length || q.shun)) for (let n = g, i = 0; n >= 0 && i < 400; n = from.next[n], i++) if (n < CELLS) bad = Math.max(bad, tug(q, cx(n), cy(n), true)); const cost = from.dist[g] + 6 + bad; if (cost < best.cost) { best.cost = cost; best.go = true; } }
    if (best.go && !forting && gaping()) best.cost -= RUSH;
    const guards = men.filter(m => !m.team && !m.dead);
    for (let g = 0; g < CELLS; g++) {
      if (from.dist[g] > 1e8 || !walk(g, true) || kinds[g] === 's' || kinds[g] === 'o' || bridged(g)) continue;
      for (const d of DIR) {
        const t = near(g, d); if (t < 0 || !TOP[kinds[t]] || isKeep(t) || !forting && idle.has(t)) continue;
        const k = key(g, t); let cost = from.dist[g] + step(g, t + CELLS, true, true) + toGoal.dist[t + CELLS]; if (cost > best.cost + 1 || !step(g, t + CELLS, true, true) || vain(toGoal, g, t)) continue;
        // лестницы из воздуха не берутся: своя, уже приставленная сюда или та, что лежит на земле
        let fetch = null; if (!q.ladder && !ladders.has(k)) { let far = 1e9; for (const o of loose) { const L = from.dist[cellOf(o.x, o.y)] + hyp(o.x - cx(g), o.y - cy(g)); if (L < far) { far = L; fetch = o; } } if (!fetch) { if (cost < altCost) { altCost = cost; alt = { g, t, d, wait: true }; } continue; } cost += Math.max(0, far - from.dist[g]); }
        for (const [o, s] of claims) if (s !== q && s.men.some(m => !m.dead)) { const e = +o.split('|')[0]; const far = Math.max(Math.abs(e % W - g % W), Math.abs(Math.floor(e / W) - Math.floor(g / W))); cost += o === k ? 60 : scheme && scheme.p === 'thrust' ? far < 2 ? 5 : 0 : far < 2 ? 16 : far < 3 ? 6 : 0; }
        if (RULES.seekWeak) { let w = 0; const x = cx(t), y = cy(t); for (const m of guards) { const r = hyp(m.x - x, m.y - y); if (shoots(m.kind) ? r < 18 : r < 7) w += shoots(m.kind) ? .5 : 1.2; } cost += w * RULES.seekWeak; } cost += tug(q, cx(t), cy(t));
        if (cost < best.cost) { best.cost = cost; best.go = false; best.chop = null; best.w = undefined; best.hew = undefined; best.g = g; best.t = t; best.d = d; best.fetch = fetch; }
      }
    }
    // мостик осадной башни: лестница не нужна, и места хватит всем
    if (decks) for (const l of ladders.values()) if (l.deck && from.dist[l.g] < 1e8 && toGoal.dist[l.t] < 1e8 && !vain(toGoal, l.g, l.t - CELLS)) { let cost = from.dist[l.g] + 8 + toGoal.dist[l.t] + tug(q, cx(l.t - CELLS), cy(l.t - CELLS)) * .5 - 25 + 14 * squads.filter(o => o !== q && o.team && o.task && o.task.g === l.g && o.task.t === l.t - CELLS && o.men.some(m => !m.dead && m.node < CELLS && !m.leg)).length; if (cost < best.cost) Object.assign(best, { cost, go: false, chop: null, w: undefined, hew: undefined, fetch: null, g: l.g, t: l.t - CELLS, d: l.d }); }
    // ров: засыпать его или положить мостик. Дальше считаем так же: ближе, слабее защищено, короче путь к башне с флагом
    const foot_ = !shoots(q.kind) || !squads.some(o => o.team && afoot(o) && o.men.some(m => !m.dead)), lost = q.board || gear.filter(o => o.kind === 'board' && !o.q && from.dist[cellOf(o.x, o.y)] < 1e8);
    const open_ = passages(q, from);
    for (let w = 0; w < CELLS; w++) {
      if (kinds[w] !== 'm' || bridged(w) || dry(w) || toGoal.dist[w] > 1e8) continue;
      let extra = 0, crew = 0; const may_ = open_(w); for (const o of squads) if (o !== q && o.task && o.task.w >= 0 && !shoots(o.kind) && o.men.some(m => !m.dead)) { const far = Math.max(Math.abs(o.task.w % W - w % W), Math.abs(Math.floor(o.task.w / W) - Math.floor(w / W))); if (!far) extra += crew++ ? crew > PASS.crew ? 25 : 0 : -14; else if (far < 2) extra += 12; }
      if (q.task && q.task.w === w) extra -= 15; extra += tug(q, cx(w), cy(w));
      if (RULES.seekWeak) for (const m of guards) { const r = hyp(m.x - cx(w), m.y - cy(w)); if (shoots(m.kind) ? r < 18 : r < 7) extra += (shoots(m.kind) ? .5 : 1.2) * RULES.seekWeak; }
      for (const d of DIR) {
        const g = near(w, d); if (g < 0 || from.dist[g] > 1e8 || !walk(g, true) || TOP[kinds[g]]) continue; const over = near(w, [-d[0], -d[1]]), narrow = over >= 0 && !(kinds[over] === 'm' && !dry(over)), base = extra + toGoal.dist[w];
        const fill = from.dist[g] + base + DITCH.fill * (1 - C.filled(plot(w))); if (may_ && fill < best.cost) Object.assign(best, { cost: fill, go: false, chop: null, hew: undefined, w, g, t: -1, board: null });
        if (narrow && foot_) for (const o of q.board ? [q.board] : lost) { const cost = (q.board ? from.dist[g] : from.dist[cellOf(o.x, o.y)] + hyp(o.x - cx(g), o.y - cy(g))) + base + DITCH.plank; if (cost < best.cost) Object.assign(best, { cost, go: false, chop: null, hew: undefined, w, g, t: -1, board: o }); }
      }
    }
    // частокол: прорубить. Ворот в нём нет, а есть проход, туда и пойдут
    for (const w of woods) {
      if (kinds[w] !== 'i' || toGoal.dist[w] > 1e8 || !open_(w)) continue; let crew = 0, extra = FENCE.cost * (1 - C.wood_(plot(w))) + (alight.has(w) ? -10 : 0) + (shoots(q.kind) ? 60 : 0) - (q.task && q.task.hew === w ? 10 : 0); if (toGoal.dist[w] + extra > best.cost) continue;
      for (const o of squads) if (o !== q && o.team && o.task && o.task.hew !== undefined && alive(o)) { const far = Math.max(Math.abs(o.task.hew % W - w % W), Math.abs(Math.floor(o.task.hew / W) - Math.floor(w / W))); extra += !far ? crew++ ? crew > PASS.axes ? 18 : 0 : -10 : far < 2 ? 6 : 0; }
      if (RULES.seekWeak) for (const m of guards) { const r = hyp(m.x - cx(w), m.y - cy(w)); if (shoots(m.kind) ? r < 18 : r < 7) extra += (shoots(m.kind) ? .5 : 1.2) * RULES.seekWeak; }
      for (const d of DIR) { const g = near(w, d); if (g < 0 || from.dist[g] > 1e8 || !walk(g, true) || kinds[g] === 's') continue; const cost = from.dist[g] + toGoal.dist[w] + extra; if (cost < best.cost) Object.assign(best, { cost, go: false, chop: null, w: undefined, board: null, hew: w, g, t: w, d: [-d[0], -d[1]] }); }
    }
    // мост поднят: один отряд идёт стянуть его крюками, стоя на своём берегу
    if (!shoots(q.kind) && !best.go) for (const b of bridges.values()) if (!b.cut && !(q.shun && hyp(cx(b.g) - q.shun[0], cy(b.g) - q.shun[1]) < TURN.near) && 'go'.includes(kinds[b.t]) && from.dist[near(b.g, b.d)] < 1e8 && squads.reduce((n, o) => n + (o !== q && o.team && o.task && o.task.cut === b.g ? o.men.filter(m => !m.dead).length : 0), 0) < GATE.crew) {
      return setTask(q, { cut: b.g, at: near(b.g, b.d), g: b.g, t: b.t, d: [-b.d[0], -b.d[1]] });
    }
    if (!shoots(q.kind)) for (const c of plots('g')) { if (openGate(c) || !forting && idle.has(own(c))) continue; const eager = !engines.some(e => e.kind === 'ram' && !e.dead) && [...bridges.values()].some(b => b.cut && b.t === own(c)) && !squads.some(o => o !== q && o.team && o.task && o.task.chop === c && o.men.some(m => !m.dead)) ? 70 : 0;      // таран разбит, мост опущен: один отряд идёт рубить створки, хоть это и долго
      const t = own(c);
      for (const s of C.turn(c) === 1 ? [1, 3] : [0, 2]) {
        const g = near(t, DIR[s]), inn = near(t, DIR[(s + 2) % 4]); if (g < 0 || inn < 0 || from.dist[g] > 1e8 || !walk(g, true) || kinds[g] === 'm' && !dry(g) || !walk(inn, true)) continue;
        let cost = from.dist[g] + GATE.cost * (1 - C.wear(c)) + 4 + toGoal.dist[inn] - eager; if (cost > best.cost) continue;
        const o = claims.get(key(g, t)); if (o && o !== q && o.men.some(m => !m.dead)) cost += 45; if (q.task && q.task.chop !== undefined && q.task.t === t) cost -= 8;
        if (RULES.seekWeak) { let w = 0; for (const m of guards) { const r = hyp(m.x - cx(t), m.y - cy(t)); if (shoots(m.kind) ? r < 18 : r < 7) w += shoots(m.kind) ? .5 : 1.2; } cost += w * RULES.seekWeak; } cost += tug(q, cx(t), cy(t));
        if (cost < best.cost) Object.assign(best, { cost, go: false, w: undefined, hew: undefined, chop: c, g, t, d: [-DIR[s][0], -DIR[s][1]] });
      }
    }
    if (!shoots(q.kind)) for (const o of [...gaps.values(), ...wickets.values()]) if (o.shut && (!o.wicket || o.seen)) {      // калитку и завал в проломе прорубить легче, чем стену или ворота
      const g = near(o.g, [-o.d[0], -o.d[1]]); if (!(from.dist[g] < 1e8)) continue; let cost = from.dist[g] + (o.wicket ? WICKET.cost * o.hp / WICKET.hp : GAP.cost * o.hp / GAP.hp) + 4 + toGoal.dist[o.inn] + 12 * squads.filter(s => s !== q && s.team && s.task && s.task.logs === o.g && alive(s)).length - (q.task && q.task.logs === o.g ? 8 : 0);
      if (RULES.seekWeak) { let w = 0; for (const m of guards) { const r = hyp(m.x - cx(o.g), m.y - cy(o.g)); if (shoots(m.kind) ? r < 18 : r < 7) w += shoots(m.kind) ? .5 : 1.2; } cost += w * RULES.seekWeak; }
      if (cost < best.cost) Object.assign(best, { cost, go: false, w: undefined, logs: o });
      else continue;
    }
    // путь загородило здание: его жгут, стоя рядом, в проломе или на стене над ним
    if (!shoots(q.kind)) for (let w = 0; w < CELLS; w++) {
      if (kinds[w] !== 'H' || !(toGoal.dist[w] < 1e8)) continue;
      for (const d of DIR) { let g = near(w, d); if (g < 0 || kinds[g] === 'H') continue; if (TOP[kinds[g]] && !isKeep(g)) g += CELLS; if (!(from.dist[g] < 1e8) || g < CELLS && !walk(g, true)) continue; const c = C.rootOf(plot(w)), cost = from.dist[g] + toGoal.dist[w] + HOUSE.cost + 25 * squads.filter(o => o !== q && o.team && o.task && o.task.burn === c && alive(o)).length; if (cost < best.cost) { best.cost = cost; best.house = { burn: c, g, d: [-d[0], -d[1]] }; } }
    }
    if (best.house) return setTask(q, best.house);
    if (best.logs) return setTask(q, logsTask(best.logs));
    if (best.hew !== undefined && !best.go) return setTask(q, shoots(q.kind) ? { g: best.g, t: best.t, d: best.d, wait: true } : { hew: best.hew, g: best.g, t: best.t, d: best.d });
    if (best.cost > 1e8) return setTask(q, alt || { go: true });
    if (best.w >= 0 && !best.go) {
      // ношу берут позади, подальше от стен: на клетке ближе к лагерю
      const s = loadAt(best.w, best.g, from, q.camp);
      const d0 = [Math.sign(cx(best.w) - cx(best.g)), Math.sign(cy(best.w) - cy(best.g))]; return setTask(q, { w: best.w, g: best.g, d: d0, s, board: best.board, cover: !foot_ });
    }
    if (best.go) return setTask(q, { go: true }); setTask(q, { g: best.g, t: best.t, d: best.d, fetch: best.chop != null ? null : best.fetch }); if (!(ladders.get(key(best.g, best.t)) || {}).deck) claims.set(key(best.g, best.t), q); if (best.chop != null) q.task.chop = best.chop;
  }
  // ---- набег на хозяйство за стенами
  const arson = new Map(); let embers = [];
  const farmsLeft = () => C.cells.map((k, c) => c).filter(c => C.cells[c] !== '.' && C.HUTS.includes(C.cells[c]) && !C.ruin(c)), half = c => C.half(c), heart = c => { const [x, y] = half(c); return [cx(own(c)) - 2 + x, cy(own(c)) - 2 + y]; };
  const edgeTo = (m, c) => { const [x, y] = heart(c), h = half(c); return hyp(Math.max(Math.abs(m.x - x) - h[0], 0), Math.max(Math.abs(m.y - y) - h[1], 0)); };
  function nearFarm(lead, legs, far) {      // ближайшая постройка, до которой можно дойти: сама постройка и клетка рядом с ней
    const from = flood([lead.node], legs, false, false); let best = null, d = far;
    for (const c of farmsLeft()) { const i0 = own(c), [nx, ny] = half(c).map(v => v / 2); for (let j = -1; j <= ny; j++) for (let i = -1; i <= nx; i++) { const g = i0 + i + j * W; if (g < 0 || g >= CELLS || (i0 % W) + i < 0 || (i0 % W) + i >= W) continue; const L = from.dist[g] + (raiders.some(q => q.team && q.task && q.task.burn === c && q !== lead.q) ? 60 : 0); if (L < d && walk(g, legs)) { d = L; best = { c, g }; } } }
    return best;
  }
  let raiders = [];
  function raidPlan(q, lead) {
    if (q.task && q.task.burn !== undefined && !C.ruin(q.task.burn)) return true;
    const t = q.raid-- > 0 ? nearFarm(lead, true, 140) : null; if (!t) { q.raid = 0; return false; }
    setTask(q, { burn: t.c, g: t.g, d: [1, 0] }); return true;
  }
  function kindle(m, c, dt) {               // поджигает; true: уже горит
    const v = (arson.get(c) || 0) + dt / RAID.work; arson.set(c, v); const [x, y] = heart(c); m.want = Math.atan2(y - m.y, x - m.x); if (m.rest <= 0) { m.rest = 1.3; m.act = .6; m.struck = true; m.bow = false; if (rnd() < .3) smoke(x + (rnd() - .5) * half(c)[0], y + (rnd() - .5) * half(c)[1], groundZ(x, y) + 1, .7); }
    if (v < 1 || C.ruin(c)) return C.ruin(c);
    C.hit(c, 1e6); gutted(c); return true;
  }
  function gutted(c) {                      // постройка сгорела или рухнула
    const [x, y] = heart(c), h = half(c); blaze.delete(c); events.push({ fell: true, c, burned: C.cells[c] }); for (let i = 0; i < 5; i++) { const X = x + (i % 2 - .5) * h[0], Y = y + ((i >> 1) - .5) * h[1]; if (i < 4) fires.push({ x: X, y: Y, z: groundZ(X, Y) + .05, r: 2.4, t: 0, life: 9 + rnd() * 5, node: cellOf(X, Y) }); } survey(); ladderStamp++; toGoal = null; embers.push({ x, y, z: groundZ(x, y) + 1.5, r: Math.max(...h), t: 45 });
    for (const q of squads) if (q.team && q.task && q.task.burn === c) replan(q, .5 + rnd());
  }
  // ---- двор: пожары от снарядов, колодец, прорвавшийся враг
  let blaze = new Map(), healed = 0, torch = 0;      // blaze: горящий дом -> сколько секунд ещё; healed: сколько павших поднял лазарет; torch: когда прорвавшийся отряд снова может свернуть к дому
  const flammable = () => farmsLeft().filter(c => C.YARD.includes(C.cells[c]) && C.cells[c] !== 'A');
  function runCourt(dt) {
    for (const [c, t] of blaze) {
      if (t <= 0 || C.ruin(c)) { blaze.delete(c); continue; } blaze.set(c, t - dt); const [x, y] = heart(c), h = half(c);
      if (rnd() < dt * 6) smoke(x + (rnd() - .5) * 2 * h[0], y + (rnd() - .5) * 2 * h[1], groundZ(x, y) + 3 + rnd(), 1.4); if (rnd() < dt * 9) puffs.push({ fire: true, x: x + (rnd() - .5) * 1.7 * h[0], y: y + (rnd() - .5) * 1.7 * h[1], z: groundZ(x, y) + 2.2 + rnd() * 1.4, vx: 0, vy: 0, vz: 1.2, r: .7 + rnd() * .6, t: 0, life: .5 + rnd() * .3 });
      const r = C.hit(c, COURT.burn * dt); if (r === 2) gutted(c); else if (r) events.push({ c });
    }
    const w = house('A'); if (w < 0) return; const [X, Y] = heart(w), on = (x, y) => hyp(x - X, y - Y) < COURT.far; let crew = null;
    // кто свободен рядом с огнём, льёт воду. Ответ: на сколько секунд убавить огонь
    const pour = (x, y, z) => {
      crew = crew || men.filter(m => !m.team && !m.dead && !m.leg && !m.march && !(m.hide > 0) && !(m.act > 0) && !(m.foe && !m.foe.dead) && !rides(m.kind)); let n = 0;
      for (const m of crew) { if (n >= COURT.hands) break; if (Math.abs(m.z - z) > 11 || sub(m, x, y) > COURT.near) continue; n++; m.want = Math.atan2(y - m.y, x - m.x); if (rnd() < dt * 1.3) { const L = sub(m, x, y) || 1, k = Math.min(1, 1.6 / L); puffs.push({ water: true, x: m.x + (x - m.x) * k, y: m.y + (y - m.y) * k, z: m.z + 1.5, vx: (x - m.x) * .8, vy: (y - m.y) * .8, vz: .4 + (z - m.z) * .5, r: .5, t: 0, life: .9 }); } }
      return n * COURT.douse * dt;
    };
    for (const f of fires) if (f.t < f.life && on(f.x, f.y)) { const d = pour(f.x, f.y, f.z); if (d) { if (f.t + d >= f.life) ladderStamp++; f.t += d; } }
    for (const [g, t] of alight) if (on(cx(g), cy(g))) { const d = pour(cx(g), cy(g), kinds[g] === 'w' ? topZ(g) : zb(g)); if (d) alight.set(g, t - d); }
    for (const [c, t] of blaze) { const [x, y] = heart(c); if (on(x, y)) { const d = pour(x, y, groundZ(x, y)); if (d) blaze.set(c, t - d); } }
  }
  // отряд, который уже внутри стен, сворачивает поджечь дом рядом. Один отряд за раз, остальные идут к башне
  function yardPlan(q, lead) {
    if (q.task && q.task.burn !== undefined && !C.ruin(q.task.burn)) return true; if (shoots(q.kind) || lead.node >= CELLS || clock < torch || alive(q) < 3 || !flammable().length || outside()[lead.node] || squads.some(o => o !== q && o.team && o.task && o.task.burn !== undefined && alive(o))) return false;
    const t = nearFarm(lead, true, COURT.within); if (!t) return false; torch = clock + 25; setTask(q, { burn: t.c, g: t.g, d: [1, 0] }); return true;
  }
  // ров изменился: все решают заново
  function crossed(w) { survey(); ladderStamp++; if (track && track.w === w) towerAt = 0; toGoal = null; dust(cx(w), cy(w), zb(w) + .3, 6, 1.4); for (const q of squads) if (q.team) q.planAt = Math.min(q.planAt, clock + rnd()); for (const e of engines) e.look = 0; }
  // солдат у рва: несёт ношу, бросает, идёт за следующей; или кладёт мостик вместе с товарищами
  function ditch(m, q, t, dt, v) {
    if (kinds[t.w] !== 'm' || planks.has(t.w)) return replan(q);
    const o = t.board, lx = -t.d[1] * m.side * .7, ly = t.d[0] * m.side * .7, X = cx(t.w) - t.d[0] * (2.6 + (t.board ? m.back * .8 : 0)) + lx, Y = cy(t.w) - t.d[1] * (2.6 + (t.board ? m.back * .8 : 0)) + ly;
    const go = (g, x, y, r) => { if (m.node !== g && sub(m, x, y) > 4.5) { follow(m, field(g, true), dt, v); return false; } return steer(m, x, y, dt, v) || sub(m, x, y) < r; };
    if (t.cover) { if (hyp(m.x - cx(t.w), m.y - cy(t.w)) > NIGH_SHOT[m.kind]) follow(m, field(t.g, true), dt, v); else m.want = Math.atan2(t.d[1], t.d[0]); return; }      // стрелки прикрывают с берега
    if (o && o.q && o.q !== q) return replan(q);
    if (o && !o.q) { fetchIt(m, o, dt, v); return; }
    if (o && !o.near && trail(m, o, t.g, dt, v)) return;
    if (o) { if (o.lead === m) { const x = cx(t.w) - t.d[0] * 2.6 - lx * 0, y = cy(t.w) - t.d[1] * 2.6; if (go(t.g, x, y, .5)) { m.want = Math.atan2(t.d[1], t.d[0]); o.near = true; } } else go(t.g, X - t.d[0] * 4.6, Y - t.d[1] * 4.6, .9); return; }
    if (m.load) { if (!go(t.g, X, Y, .7)) return; m.want = Math.atan2(t.d[1], t.d[0]); m.load = false; m.act = .5; m.struck = true; m.bow = false; if (C.hit(plot(t.w), DITCH.load) === 2) crossed(t.w); return; }
    if (go(t.s, cx(t.s) + m.side * .8, cy(t.s) + m.back - .8, 1.2)) { m.pick = (m.pick || 0) + dt; if (m.pick > DITCH.pick) { m.pick = 0; m.load = true; } }
  }
  // отряд идёт следом за своей ношей. Кто впереди, тот уступает ей дорогу; лежит на земле, все собираются вокруг. true: солдат ждёт ношу
  function trail(m, o, g, dt, v) {
    if (!o || !o.q || !o.lead || m.bear === o || cross.length && spanAt(m.x, m.y, 8)) return false; const L = sub(m, o.x, o.y), c = cellOf(o.x, o.y), f = field(g, true);
    if (L < 8 ? (m.x - o.x) * Math.cos(o.lead.want) + (m.y - o.y) * Math.sin(o.lead.want) < -2.6 && o.up : f.dist[m.node] > (c < 0 ? 1e8 : f.dist[c])) return false;
    if (o.up) { if (L < 8) follow(m, f, dt, v * .4); else m.want = Math.atan2(o.y - m.y, o.x - m.x); return true; }
    if (L < 4.5) m.want = Math.atan2(o.y - m.y, o.x - m.x); else if (L < 9 && clear(m, o.x, o.y)) steer(m, o.x, o.y, dt, v); else if (c >= 0 && field(c, true).dist[m.node] < 1e8) follow(m, field(c, true), dt, v); else return false;
    return true;
  }
  function fetchIt(m, o, dt, v) { if (sub(m, o.x, o.y) < 1.8) { o.hold++; m.want = Math.atan2(o.y - m.y, o.x - m.x); } else if (sub(m, o.x, o.y) < 5) steer(m, o.x, o.y, dt, v); else follow(m, field(cellOf(o.x, o.y), true), dt, v); }
  // ноша врага: мостик несут над головой четверо, лестницу двое на плече. Держит её только тот, кто стоит на своём месте под ней
  const HOLD = { board: { slots: [[1.5, -.5], [1.5, .5], [-1.5, -.5], [-1.5, .5]], high: 1.9, turn: 1.1 }, ladder: { slots: [[2, .34], [-2, .34]], high: 1.5, turn: .8 } };
  function release(o) { if (o.q) o.q[o.kind] = null; o.q = null; o.up = false; o.crew = []; o.lead = null; o.lay = 0; o.hold = 0; }
  // рядом стена или вода, с лишней ношей дальше не пройти
  function byWalls(m) { const i = m.node % W, j = Math.floor(m.node / W); for (let a = -3; a < 4; a++) for (let b = -3; b < 4; b++) if (i + a >= 0 && i + a < W && j + b >= 0 && j + b < H) { const g = (j + b) * W + i + a; if (TOP[kinds[g]] || kinds[g] === 'm' && !dry(g)) return true; } return false; }
  const lies = o => { const g = cellOf(o.x, o.y); return g < 0 ? o.z : wet(g) ? zb(g) - .3 : groundAt(o.x, o.y, g); };
  function needed(o) {
    const t = o.q.task; if (!t) return true; if (o.kind === 'board') return t.board === o; if (t.go || t.w >= 0 || t.cut !== undefined || t.chop != null || t.hew !== undefined || t.wait) return false; return !ladders.has(key(t.g, t.t));
  }
  const few = q => q.men.reduce((n, m) => n + !m.dead, 0) < 2;      // последний из отряда тащит лестницу один
  function runGear(dt) {
    for (const m of men) if (m.team) { m.roof = false; m.bear = null; }
    for (const o of gear) {
      const q = o.q, K = HOLD[o.kind];
      if (!q) {
        if (o.hold) { const s = squads.find(s => (o.hold > 1 || o.kind === 'ladder' && few(s)) && s.task && !s[o.kind] && (s.task.board === o || s.task.fetch === o) && s.men.some(m => !m.dead && sub(m, o.x, o.y) < 2)); if (s) { o.q = s; s[o.kind] = o; if (o.kind === 'board') s.planAt = clock; else s.task.fetch = null; } }
        o.hold = 0; o.h = Math.max(.12, o.h - dt * 4); o.z = lies(o) + o.h; o.show = null; continue;
      }
      const lone = o.kind === 'ladder' && few(q), least = lone ? 1 : 2, able = m => !m.dead && !m.leg && m.node < CELLS && !m.bear, slots = lone ? [[.6, .34]] : K.slots, n = slots.length; o.crew = o.crew.filter(m => able(m) && sub(m, o.x, o.y) < 9);
      if (o.crew.length < n) for (const m of q.men.filter(m => able(m) && !o.crew.includes(m)).sort((a, b) => sub(a, o.x, o.y) - sub(b, o.x, o.y))) { if (o.crew.length >= n) break; o.crew.push(m); }
      if (o.crew.length < least) { release(o); continue; }
      const lead = o.lead = o.crew[0]; if (!needed(o) && byWalls(lead)) { release(o); continue; }
      for (const m of o.crew) m.bear = o;
      const busy = m => m.foe && !m.foe.dead && m.act > 0 || m.down > 0, fighting = busy(lead) || o.crew.filter(busy).length > 1, laying = o.kind === 'board' && q.task && q.task.board === o && o.near;
      if (o.up) {
        const back = o.kind === 'ladder' && o.crew[1]; const w = back ? Math.atan2(lead.y - back.y, lead.x - back.x) : laying ? Math.atan2(q.task.d[1], q.task.d[0]) : lead.go > .2 ? lead.want : o.face, a = Math.atan2(Math.sin(w - o.face), Math.cos(w - o.face)); o.face += clamp(a, -dt * K.turn * (back ? 4 : 1), dt * K.turn * (back ? 4 : 1));
      }
      if (!o.up && o.pause > 3) { o.x += (lead.x - o.x) * Math.min(1, dt * 2); o.y += (lead.y - o.y) * Math.min(1, dt * 2); }      // к ноше с двух сторон не подойти, например на броде: первый подтаскивает её к себе
      const fx = Math.cos(o.face), fy = Math.sin(o.face), pt = (u, v) => [o.x + fx * u - fy * v, o.y + fy * u + fx * v], free = p => { const g = cellOf(...p); return g >= 0 && walk(g, true) && !wet(g); }, at = ([u, v]) => { for (const f of [1, .55, .2]) for (const e of [v, 0, -v]) { const p = pt(u * f, e * f); if (free(p)) return p; } return pt(u, v); }, loose = (o.up ? .9 : .5) + Math.min(o.pause, 5) * .2; let there = 0;
      if (o.up) { const [u, v] = slots[0], x = lead.x - fx * u + fy * v - o.x, y = lead.y - fy * u - fx * v - o.y, L = hyp(x, y), k = L > 0 ? Math.min(1, dt * 3.4 / L) : 0; o.x += x * k; o.y += y * k; }
      o.crew.forEach((m, i) => {
        const pair = o.kind === 'ladder' && o.up && i === 1, D = hyp(lead.x - m.x, lead.y - m.y) || 1, [x, y] = pair ? [lead.x + (m.x - lead.x) * 4 / D, lead.y + (m.y - lead.y) * 4 / D] : at(slots[i]), L = sub(m, x, y); if (L < loose + (pair ? .4 : 0)) there++; if (busy(m) || o.up && m === lead) return;
        if (L > 5) { follow(m, field(cellOf(x, y), true), dt, 2.6); return; } const k = L > .02 ? Math.min(1, dt * 3.4 / L) : 0, x0 = m.x, y0 = m.y; shift(m, (x - m.x) * k, (y - m.y) * k); const v = hyp(m.x - x0, m.y - y0) / dt; m.go = Math.max(m.go, v); m.want = L < .5 || !o.up && L < 1 ? o.face : Math.atan2(y - m.y, x - m.x); if (L < .5 && o.up) m.phase = lead.phase;
      });
      if (!o.up) { if (there >= o.crew.length && !fighting) o.up = true; } else if (there < least || fighting) o.up = false;
      o.pause = there < o.crew.length ? o.pause + dt : 0; o.halt = o.pause > .3 && o.pause < 4;
      const high = o.up ? K.high : .12; o.h += clamp(high - o.h, -dt * 4, dt * 3); o.z = (o.up ? o.crew.reduce((s, m) => s + m.z, 0) / o.crew.length : lies(o)) + o.h; o.show = null;
      if (o.kind === 'board' && o.up && o.h > 1.2 && o.lay < DITCH.slide) for (const m of q.men) if (!m.dead && !m.leg) { const x = m.x - o.x, y = m.y - o.y; if (Math.abs(x * fx + y * fy) < 2.9 && Math.abs(y * fx - x * fy) < .9) m.roof = true; }
      if (o.kind !== 'board') continue;
      if (!laying || !o.up) { o.near = false; o.lay = Math.max(0, o.lay - dt); continue; }
      // с берега выдвигают вперёд, и он ложится поперёк рва
      const t = q.task; o.near = false; o.lay += dt; const e = clamp((o.lay - DITCH.slide) / (DITCH.lay - DITCH.slide), 0, 1), z = zb(t.w) + .25; if (e > 0) o.show = { x: o.x + (cx(t.w) - o.x) * e, y: o.y + (cy(t.w) - o.y) * e, z: o.z + (z - o.z) * e * e, face: o.face };
      if (o.lay < DITCH.lay) continue;
      for (const m of q.men) { m.roof = false; m.bear = null; } release(o); o.done = true; planks.set(t.w, { d: t.d, stuck: o.stuck, face: o.face }); crossed(t.w);
    }
    if (gear.some(o => o.done)) gear = gear.filter(o => !o.done);
  }
  // лестницу кладут у стены и поднимают с земли
  const ends = o => { const c = Math.cos(o.face) * 3.2, s = Math.sin(o.face) * 3.2; return [[o.x + c, o.y + s, o.z], [o.x - c, o.y - s, o.z]]; };
  function lean(o, g, t) { const l = ladderAt(g, t); l.from0 = ends(o); l.mix = 0; if (o.q) for (const m of o.crew) m.bear = null; release(o); gear = gear.filter(e => e !== o); return l; }
  // концы лестницы: низ и верх. ready: 0 лежит от стены, 1 приставлена
  function rungs(l) {
    const f = l.foot, t = l.top, h = hyp(t[0] - f[0], t[1] - f[1]), z = t[2] - f[2], L = hyp(h, z), end = Math.atan2(z, h), k = l.ready * l.ready * (3 - 2 * l.ready), mix = (p, q, e) => p.map((v, i) => v + (q[i] - v) * e);
    if (l.over) { const e = l.ready, a = mix(l.from0[0], f, k), b = mix(l.from0[1], t, k), up = Math.sin(Math.PI * e) * 2.5; a[2] += up; b[2] += up; return [a, b]; }
    const a = Math.PI - (Math.PI - end) * k, b = [f[0] + l.d[0] * Math.cos(a) * L, f[1] + l.d[1] * Math.cos(a) * L, f[2] + .25 + Math.sin(a) * L];
    return l.mix < 1 ? [mix(l.from0[0], f, l.mix), mix(l.from0[1], b, l.mix)] : [f, b];
  }
  // спуститься внутрь: перекидывают через стену свободную лестницу, которая стоит или лежит рядом
  function haul(g, t) {
    let best = null, d = 26; const x = cx(t), y = cy(t);
    for (const o of gear) if (o.kind === 'ladder' && !o.q && hyp(o.x - x, o.y - y) < d) { d = hyp(o.x - x, o.y - y); best = o; }
    for (const [k, l] of ladders) { if (l.deck || l.fall || l.busy || l.hands || l.over || l.ready > 0 && l.ready < 1 || clock - l.last < 2.5 || men.some(m => m.team && !m.dead && m.node < CELLS && sub(m, l.foot[0], l.foot[1]) < 4)) continue; const L = hyp(l.top[0] - x, l.top[1] - y); if (L < d) { d = L; best = k; } }
    if (!best) return null; let from; if (typeof best === 'string') { from = rungs(ladders.get(best)); ladders.delete(best); claims.delete(best); ladderStamp++; } else { from = ends(best); gear = gear.filter(o => o !== best); }
    const l = ladderAt(g, t); l.from0 = from; l.over = true; l.mix = 1; return l;
  }
  // лежит у стены и никому не нужна: любой отряд может её взять
  function loosen(k, l) { const [a, b] = rungs(l), x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2; ladders.delete(k); if (cellOf(x, y) < 0) return; const o = { kind: 'ladder', x, y, z: 0, h: .12, face: Math.atan2(a[1] - b[1], a[0] - b[0]), owner: null, q: null, crew: [], up: false, lay: 0, hold: 0, pause: 0 }; if (!walk(cellOf(x, y), true)) { o.x = l.foot[0]; o.y = l.foot[1]; } o.z = lies(o) + .12; gear.push(o); }
  // защитники у верха лестницы, не занятые врагом, отталкивают её; кто лез, падает
  const again = new Map();
  function topple(dt) {
    for (const m of men) if (m.push) m.push = null;
    for (const [k, l] of ladders) {
      if (l.deck) continue; if (l.fall) { l.ready -= dt * (.6 + (1 - l.ready) * 3); if (l.ready <= 0) { l.ready = 0; l.fall = false; l.push = 0; l.busy = 0; l.from = clock + TOPPLE.again; l.idle = 0; again.set(k, l.from); dust(l.foot[0] - l.d[0] * 3, l.foot[1] - l.d[1] * 3, l.foot[2], 5, .9); } continue; }
      if (l.ready < 1) { l.idle = l.hands || l.ready > 0 ? 0 : (l.idle || 0) + dt; if (l.idle > 8) loosen(k, l); continue; } const near = [];
      for (const m of men) if (!m.team && !m.dead && !m.leg && !m.march && !(m.hide > 0) && m.node >= CELLS && Math.abs(m.z - l.top[2]) < 2.2 && sub(m, l.top[0], l.top[1]) < TOPPLE.near && !(m.foe && !m.foe.dead && gap(m, m.foe) < STAT[m.kind].reach + .3)) near.push(m);
      if (near.length < TOPPLE.men) { l.push = Math.max(0, l.push - dt * .15); continue; }
      near.sort((a, b) => (shoots(a.kind)) - (shoots(b.kind))); for (const m of near.slice(0, TOPPLE.men)) if (!shoots(m.kind) || !m.far) { m.push = l; m.q.busy = true; }     // остальные стреляют дальше
      l.push += dt / TOPPLE.time / (1 + l.busy * TOPPLE.weight); if (l.push < 1 || l.busy < TOPPLE.load) continue;     // ждут, пока на лестнице соберутся, чтобы упало больше
      l.fall = true; l.hands = 0; ladderStamp++;
      for (const m of men) if (m.leg && m.leg.lad === l) {
        const h = clamp((m.z - l.foot[2]) / (l.top[2] - l.foot[2]), 0, 1), x = l.foot[0] - l.d[0] * (.4 + h * 2.5), y = l.foot[1] - l.d[1] * (.4 + h * 2.5), c = cellOf(x, y), ok = c >= 0 && walk(c, true);
        m.leg = null; m.node = l.g; if (ok) { m.x = x; m.y = y; m.node = c; } else { m.x = l.foot[0]; m.y = l.foot[1]; } m.down = TOPPLE.down; m.act = 0; m.foe = null; const z = m.z; hurt(m, STAT[m.kind].hp * TOPPLE.hurt * (.4 + h)); if (m.dead) { m.fell = z; m.land = floor(m); }
      }
      for (const m of men) if (m.team && !m.dead && !m.leg && !(m.down > 0) && m.node < CELLS) { const x = m.x - l.foot[0], y = m.y - l.foot[1], a = -(x * l.d[0] + y * l.d[1]); if (a > -.5 && a < 6 && Math.abs(x * l.d[1] - y * l.d[0]) < .9) { m.down = 1; hurt(m, STAT[m.kind].hp * TOPPLE.crush); } }     // лестница падает на тех, кто ждал внизу
      l.busy = 0;
    }
  }
  // ---- огонь на земле. Враг в него не лезет и выбегает из него, таран загорается
  let fires = [];
  const burning = (x, y, z) => { for (const f of fires) if (f.t < f.life && !(z !== undefined ? Math.abs(z - f.z) > 2 : f.top) && Math.abs(x - f.x) < f.r && Math.abs(y - f.y) < f.r && hyp(x - f.x, y - f.y) < f.r) return f; return null; };
  function runFires(dt) {
    for (const e of embers) if (e.t > 0) { e.t -= dt; if (rnd() < dt * 2.5) smoke(e.x + (rnd() - .5) * e.r, e.y + (rnd() - .5) * e.r, e.z, 1.3); }
    for (const e of machines()) if (e.burn > 0) { e.burn -= dt; if (!e.dead) hurt(e, TAR.wood * dt / e.R.blade); if (rnd() < dt * 3) smoke(e.x, e.y, e.z + 2.6, 1); if (e.kind === 'belfry' && !e.dead) { if (rnd() < dt * 16) { const u = (rnd() - .5) * 3.6, w = (rnd() - .5) * 3.6; puffs.push({ fire: true, x: e.x + u, y: e.y + w, z: e.z + 1 + rnd() * 6, vx: .3, vy: 0, vz: 1.5 + rnd() * 1.5, r: .8 + rnd() * .8, t: 0, life: .5 + rnd() * .4 }); } if (rnd() < dt * 5) smoke(e.x, e.y, e.z + 7, 1.6); } }
    if (!fires.length) return;
    for (const f of fires) {
      const was = f.t; f.t += dt; if (was < f.life && f.t >= f.life) ladderStamp++; if (f.t > f.life) continue;
      if (rnd() < dt * 5) smoke(f.x + (rnd() - .5) * f.r, f.y + (rnd() - .5) * f.r, f.z + 1.2, 1.1);
      for (const m of men) if (!m.dead && !(m.hide > 0) && m.z < f.z + 2 && (!f.top || m.z > f.z - 2) && Math.abs(m.x - f.x) < f.r && Math.abs(m.y - f.y) < f.r && sub(m, f.x, f.y) < f.r) hurt(m, TAR.heat * dt);
      for (const e of machines()) if (!e.dead && !(e.burn > 0) && (!e.charred || e.kind === 'belfry') && boxGap(f, e) < 1) { if (e.kind === 'belfry') ignite(e); else { e.burn = TAR.catch; e.charred = true; } }
    }
    if (fires.some(f => f.t > f.life + 8)) fires = fires.filter(f => f.t <= f.life + 8);
  }
  const smoke = (x, y, z, r) => puffs.push({ dark: true, x, y, z, vx: .5 + rnd() * .4, vy: -.2 + rnd() * .3, vz: 1.6 + rnd() * .8, r: r * (.8 + rnd() * .5), t: 0, life: 2 + rnd() });
  // ---- котлы со смолой: солдаты рядом выливают их сами, когда внизу толпа или таран. Одного хватает на один раз за бой
  let pots = [];
  function setPots() {
    const old = pots; pots = [];
    setTrebs(); setBows(); C.cells.forEach((k, c) => { if (C.pot(c) !== 1) return; const n = own(c), was = mode === 'battle' && old.find(p => p.n === n); pots.push(was || { prop: true, n, x: cx(n), y: cy(n), z: topZ(n), full: true, pour: 0, frame: 992, size: 1, tone: 1, lit: 1, look: rnd() * .3 }); });
  }
  function runPots(dt, war) {
    for (const p of pots) {
      p.lit = 1; if (p.pour > 0) {
        const was = p.pour, d = DIR[p.side]; p.pour -= dt; p.frame = 993 + p.side;
        if (was > TAR.time * .6 && p.pour <= TAR.time * .6) {
          for (const m of men) if (m.team && !m.dead && Math.abs(m.x - p.to[0]) < TAR.reach && Math.abs(m.y - p.to[1]) < TAR.reach && sub(m, ...p.to) < TAR.reach && m.z < p.z - 1.5) hurt(m, TAR.burn * (.6 + rnd() * .6));
          for (const e of engines) if (!e.dead && boxGap({ x: p.to[0], y: p.to[1] }, e) < 1.5) hurt(e, TAR.ram / e.R.blade);
          fires.push({ x: p.to[0], y: p.to[1], z: groundAt(p.to[0], p.to[1], cellOf(...p.to)), r: TAR.reach, t: 0, life: TAR.fire, node: cellOf(...p.to) }); ladderStamp++;
        }
        if (p.pour <= 0) { p.full = false; p.frame = 997; } continue;
      }
      if (!war || !p.full || (p.look -= dt) > 0) continue; p.look = .25;
      const hands_ = []; let help = 0; for (const m of men) if (!m.team && !m.dead && !m.leg && !m.march && !(m.hide > 0) && m.node >= CELLS && Math.abs(m.z - p.z) < 1.5 && sub(m, p.x, p.y) < TAR.near && !(m.foe && !m.foe.dead && gap(m, m.foe) < STAT[m.kind].reach + .3)) { help++; hands_.push(m.q); }
      if (help < TAR.men) continue;
      let best = 0, side = -1, to = null;
      DIR.forEach((d, i) => {
        const g = near(p.n, d); if (g < 0 || TOP[kinds[g]]) return; const x = p.x + d[0] * 3.3, y = p.y + d[1] * 3.3; let n = 0;
        for (const m of men) if (m.team && !m.dead && m.z < p.z - 1.5 && sub(m, x, y) < TAR.reach) n++;
        for (const e of engines) if (!e.dead && (e.kind === 'ram' || e.kind === 'belfry') && boxGap({ x, y }, e) < 1) n += TAR.crowd;
        if (n > best) { best = n; side = i; to = [x, y]; }
      });
      if (best < TAR.crowd) continue;
      Object.assign(p, { side, to, pour: TAR.time }); for (const q of hands_) q.busy = true; hear('tar', p.x, p.y); const d = DIR[side], z = groundZ(...to);
      for (let i = 0; i < 48; i++) { const a = (rnd() - .5) * 1, b = (rnd() - .5) * 3.6, q = (rnd() - .35) * 2.6; arrows.push({ a: [p.x + d[0] * 1.9 + d[1] * a, p.y + d[1] * 1.9 + d[0] * a, p.z + .9], b: [to[0] + d[0] * q + d[1] * b, to[1] + d[1] * q + d[0] * b, z], t: -i * .02, T: .5, bend: .5, tar: .3 + rnd() * .25 }); }
    }
  }
  function ladderAt(g, t) {
    const k = key(g, t); let l = ladders.get(k); if (l) return l;
    const dx = cx(t) - cx(g), dy = cy(t) - cy(g), a = Math.abs(dx) + Math.abs(dy), d = [dx / a, dy / a], kind = kinds[t], out = kind === 't' ? 2.5 : kind === 'g' || kind === 'o' ? 2.15 : 1.5, x = cx(t) - d[0] * out, y = cy(t) - d[1] * out;
    const base = [x - d[0] * 1.35, y - d[1] * 1.35], zt = topZ(t) + 1.1; let z = groundAt(base[0], base[1], g);
    l = { g, t: t + CELLS, d, mix: 1, over: false, idle: 0, foot: [...base, z], top: [x, y, zt], ready: 0, from: again.get(k) || 0, push: 0, last: -9, busy: 0, slow: (kinds[g] === 'm' && !again.has(k) ? 4 : trapped(g) ? 2.6 * TRAP.slow : 2.6) * (faced(g, t) ? HOARD.slow : 1) * (C.talus(plot(t)) ? TALUS.slow : 1) * (rise(t) ? HIGH.slow : 1) };
    ladders.set(k, l); return l;
  }

  // ---- движение
  const sub = (m, x, y) => hyp(m.x - x, m.y - y);
  function steer(m, x, y, dt, v) {
    if (m.jam) v *= .08;      // вплотную впереди свой, и идёт туда же: ждёт за ним, а не налезает сверху
    const dx = x - m.x, dy = y - m.y, L = hyp(dx, dy); if (L < .04) return true;
    if (!m.team && bridges.size && !wet(m.node)) { const n = cellOf(m.x + dx / L * 2, m.y + dy / L * 2); if (n >= 0 && bridged(n) && wet(n)) { m.want = Math.atan2(dy, dx); return false; } }      // ждёт, пока опустят мост
    const g = m.node < CELLS; let s = v * m.fast;
    if (g) { const ahead = groundZ(m.x + dx / L, m.y + dy / L) - groundZ(m.x, m.y); s *= clamp(1 - ahead * .55, .4, 1.1); if (wet(m.node)) s *= .28; else if (kinds[m.node] === 'y') { s *= FENCE.slow; if (m.team && mode === 'battle') hew(m.node, FENCE.wear * dt); } else if (rubble.has(m.node)) s *= HOUSE.slow; else if (C.wood(plot(m.node))) s *= rides(m.kind) ? .5 : .75; }
    if (g && fires.length && !m.perch && !burning(m.x, m.y, m.z) && burning(m.x + dx / L, m.y + dy / L, m.z)) { m.want = Math.atan2(dy, dx); return false; }      // пережидает огонь
    const k = Math.min(L, s * dt); shift(m, dx / L * k, dy / L * k); m.go = Math.max(m.go, k / dt); m.want = Math.atan2(dy, dx); return L < .12;
  }
  // мост и броды узкие: по ним идут посередине, а не по воде. cross: середина переправы вдоль экрана (r) и вглубь (d), w: её половина длины, half: половина ширины
  let cross = []; const rails = new Set();      // rails: с настила вбок через перила не съехать (пары соседних клеток)
  // мост или брод рядом с точкой: q сам переход, a вдоль него от середины, e поперёк. more: насколько дальше его концов смотреть
  function spanAt(x, y, more) { const r = (x - y) * Math.SQRT1_2 + 7.07, d = (x + y) * Math.SQRT1_2 + .8; for (const q of cross) if (Math.abs(r - q.r) < q.w + more && Math.abs(d - q.d) < 7) return { q, a: r - q.r, e: d - q.d }; return null; }
  const onDeck = (x, y) => { const s = cross.length && spanAt(x, y, 0); return !!s && Math.abs(s.e) <= s.q.half; };
  // ведёт ли дорога f из клетки n через мост и в какую сторону
  function over(f, n) {
    const was = (f.over || (f.over = new Map())).get(n); if (was !== undefined) return was; let c = n, q = null, a0 = 0, out = null;
    const at = g => (cx(g) - cy(g)) * Math.SQRT1_2 + 7.07, deck = open[n] === '3';
    for (let k = 0; k < 24 && c >= 0 && c < CELLS; k++, c = f.next[c]) {
      if (!q) { const s = open[c] === '3' && spanAt(cx(c), cy(c), 1); if (s) { q = s.q; a0 = at(n) - q.r; } else if (k > 4) break; else continue; }
      const a = at(c) - q.r; if (Math.abs(a - a0) > 2.5 && (deck || a * a0 < 0)) out = { q, dir: Math.sign(a - a0) };      // дорога лишь задела въезд: это не переправа
      if (open[c] !== '3') { const d = f.next[c]; if (d >= 0 && d < CELLS && open[d] === '3') continue; if (deck && Math.abs(a) > q.w - 3) out = { q, dir: Math.sign(a) }; break; }
    }
    f.over.set(n, out); return out;
  }
  // по мосту идут рядами во всю ширину, каждый по своей полосе. Ответ: куда шагать, или null, если мост уже позади или ещё далеко
  function file(m, f) {
    const o = over(f, m.node); if (!o) return null; const { q, dir } = o, a = ((m.x - m.y) * Math.SQRT1_2 + 7.07 - q.r) * dir; if (a > q.w + 1) return null;
    const A = (a < -q.w - 1 ? 1 - q.w : a + 4) * dir, e = clamp(m.side / 2.1, -1, 1) * (q.half - .35), R = (q.r + A - 7.07) / Math.SQRT1_2, D = (q.d + e - .8) / Math.SQRT1_2, x = (R + D) / 2, y = (D - R) / 2;
    return a > -q.w && a < q.w - 4 && Math.abs((m.x + m.y) * Math.SQRT1_2 + .8 - q.d) <= q.half || clear(m, x, y) ? [x, y] : null;      // сбоку от настила по прямой не протиснуться
  }
  // lim: не дальше стольких метров за раз, чтобы стоящих мимо моста сдвигало плавно
  function ford(o, lim = 9) {
    const r = (o.x - o.y) * Math.SQRT1_2 + 7.07, d = (o.x + o.y) * Math.SQRT1_2 + .8;
    for (const q of cross) { const a = Math.abs(r - q.r), e = d - q.d, room = q.half + Math.max(0, a - q.w) * 1.2; if (room > 5.5 || Math.abs(e) <= room || Math.abs(e) > 8) continue; const k = clamp((clamp(e, -room, room) - e) * Math.SQRT1_2, -lim, lim); o.x += k; o.y += k; return; }
  }
  function shift(m, a, b) {               // сдвиг с учётом стен и краёв
    if (m.perch) return; const up = m.node >= CELLS, ok = (x, y) => {
      const g = cellOf(x, y); if (g < 0) return false;
      if (!up && g !== m.node) { const h = m.node, a = Math.floor(h / W) * W + g % W, b = Math.floor(g / W) * W + h % W; if (a !== h && b !== h && !onDeck(x, y) && !walk(a, legsOf(m)) && !walk(b, legsOf(m))) return false; }      // между углами рогаток не протиснуться
      if (!up) return g === m.node || walk(g, legsOf(m)) && !(wet(g) && !wet(m.node)) || onDeck(x, y);      // на поднятый мост не вступить
      const n = m.node - CELLS;
      for (const d of DIR) { const o = (x - cx(n)) * d[0] + (y - cy(n)) * d[1]; if (o > 1.2 && a * d[0] + b * d[1] > 0) { const b2 = near(n, d); if (b2 < 0 || !TOP[kinds[b2]] || topZ(b2) !== topZ(n) || isKeep(b2) !== isKeep(n)) return false; } }
      return !!TOP[kinds[g]];
    };
    if (ok(m.x + a, m.y + b)) { m.x += a; m.y += b; } else if (ok(m.x + a, m.y)) m.x += a; else if (ok(m.x, m.y + b)) m.y += b; else return; if (!up && open[m.node] === '3') ford(m);
    const g = cellOf(m.x, m.y); if (g >= 0 && (up || walk(g, legsOf(m)))) m.node = up ? g + CELLS : g;
  }
  function legs(m, pts, to, v, lad) { m.leg = { pts, i: 0, to, v, lad }; if (lad) lad.busy++; }
  function ride(m, dt) {                  // заданный отрезок: ступени, приставная лестница, проход внутри башни
    const l = m.leg; let left = l.v * dt; m.go = Math.max(m.go, .5);
    while (left > 0 && l.i < l.pts.length) {
      const p = l.pts[l.i], dx = p[0] - m.x, dy = p[1] - m.y, dz = p[2] - m.z, L = hyp(dx, dy, dz);
      if (hyp(dx, dy) > .05) m.want = Math.atan2(dy, dx);
      if (L <= left) { m.x = p[0]; m.y = p[1]; m.z = p[2]; l.i++; left -= L; } else { m.x += dx / L * left; m.y += dy / L * left; m.z += dz / L * left; left = 0; }
    }
    if (l.lad) m.want = Math.atan2(l.lad.d[1], l.lad.d[0]);
    if (l.i >= l.pts.length) { m.node = l.to; if (l.lad) l.lad.busy--; m.perch = l.perch || null; m.leg = null; }
  }
  // один шаг по полю путей; true: пришёл
  // стоящую на дороге машину обходят заранее, иначе отряд с ношей упирается в неё
  function round(m, dx, dy, L) {
    if (trapped(m.node)) return null;
    for (const e of machines()) if (!e.dead) {
      const x = e.x - m.x, y = e.y - m.y, a = x * dx + y * dy, b = x * -dy + y * dx, w = (m.bear ? 5.2 : 4.2) - (e.kind === 'ballista' ? 1.4 : 0); if (a < -1 || a > 9 || a > L + 2 || Math.abs(b) > w - .4) continue;
      for (const s of b > 0 ? [-1, 1] : [1, -1]) { const X = e.x - dy * s * w, Y = e.y + dx * s * w, g = cellOf(X, Y); if (g < 0 || !walk(g, true) || kinds[g] === 'm') continue; return a < .5 ? [m.x + dx * 3 - dy * s * .5, m.y + dy * 3 + dx * s * .5] : [X, Y]; }
    }
    return null;
  }
  function follow(m, f, dt, v) {
    const n = m.node, b = f.next[n]; if (m.perch && b !== headOf(n) + CELLS) { climbDown(m, v); return false; } if (b < 0) return f.dist[n] === 0;
    const up = n >= CELLS, ub = b >= CELLS, gb = b % CELLS;
    if (up && !ub && isKeep(b) && !isKeep(n)) { legs(m, [[(cx(n) + cx(b)) / 2, (cy(n) + cy(b)) / 2, topZ(n)], [cx(b) + .5, cy(b) + 1, zb(b)]], b, v); return false; }
    if (!up && !ub) {
      if (isKeep(n) || isKeep(b)) { legs(m, [[cx(b) + (isKeep(b) ? .5 : m.side * .4), cy(b) + (isKeep(b) ? 1 : m.side * .4), isKeep(b) ? zb(b) : groundZ(cx(b), cy(b))]], b, v); return false; }
      if (cross.length) { const p = file(m, f); if (p) { steer(m, p[0], p[1], dt, v); return false; } }
      const a = aim(f, n, m), X = cx(a), Y = cy(a), L = hyp(X - m.x, Y - m.y) || 1;
      if (kinds[b] === 's') { const d = DIR[C.turn(plot(b))]; steer(m, cx(b) - d[0] * 1.95, cy(b) - d[1] * 1.95, dt, v); return false; }
      const w = a === b ? .35 : clamp(L / 16, .35, 1), px = -(Y - m.y) / L * m.side * w, py = (X - m.x) / L * m.side * w;
      const wx = X + px - m.x, wy = Y + py - m.y, wl = hyp(wx, wy) || 1, side = kinds[n] !== 'm' ? cellOf(m.x + wx / wl * .7, m.y + wy / wl * .7) : n;
      const bad = g => g !== n && g !== b && (g < 0 || a !== b && kinds[g] === 'm' || !walk(g, legsOf(m)));
      if (bad(side) || kinds[n] !== 'm' && bad(cellOf(m.x + wx / wl * .3, m.y + wy / wl * .3))) { const t = side >= 0 && kinds[side] === 'm' || clear(m, cx(b), cy(b)) ? b : n; steer(m, cx(t), cy(t), dt, v); return false; }      // срезать угол через чужой мостик нельзя: шагнёт на него и вернётся, и так без конца. Упёрся своей полосой в рогатку или угол: идёт ровно по клеткам, а если и так не видно, сперва на середину своей
      const by = round(m, wx / wl, wy / wl, wl); if (by && clear(m, by[0], by[1])) { steer(m, by[0], by[1], dt, v); return false; }
      steer(m, X + px, Y + py, dt, v); return false;
    }
    if (up && ub) {
      const za = topZ(n), zt = topZ(b), s = m.side * .3;
      if (za !== zt && (rise(n % CELLS) || rise(gb)) && Math.min(za - zb(n), zt - zb(b)) > 7) { legs(m, [[cx(n), cy(n), za], [cx(b), cy(b), zt]], b, v); return false; }
      if (za !== zt) { const w = zb(n) + 5.2, u = zb(b) + 5.2, q = [[cx(n), cy(n), za]]; if (za !== w) q.push([cx(n), cy(n), w]); q.push([cx(b), cy(b), u]); if (zt !== u) q.push([cx(b), cy(b), zt]); legs(m, q, b, v); return false; }
      steer(m, cx(b) + s, cy(b) + s, dt, v); return false;
    }
    if (n % CELLS === gb) { legs(m, [[cx(gb) + .5, cy(gb) + 1, ub ? topZ(gb) : zb(gb)]], b, 2.4); return false; }
    const g = up ? gb : n, t = (up ? n : b) % CELLS;
    if (kinds[g] === 's' && headOf(g) === t) {
      const Z = zb(t), hh = stairTop(t), d = DIR[C.turn(plot(g))], foot = [cx(g) - d[0] * 1.95, cy(g) - d[1] * 1.95, Z], head = [cx(g) + d[0] * 2.5, cy(g) + d[1] * 2.5, Z + hh], off = m.side * .28;
      for (const p of [foot, head]) { p[0] += -d[1] * off; p[1] += d[0] * off; }
      const lift = topZ(t) - Z - hh > .1 ? [[cx(t), cy(t), Z + hh], [cx(t), cy(t), topZ(t)]] : [], inn = [cx(t) - d[0] * .7 - d[1] * off, cy(t) - d[1] * .7 + d[0] * off, Z + hh];
      if (m.team && men.some(o => o.perch && !o.dead && o.node === g)) { const p = up ? head : foot; if (sub(m, p[0], p[1]) > .2) steer(m, p[0], p[1], dt, v); return false; }      // на ступенях стоят наши: не пройти, пока их не перебьют
      if (m.perch) { m.perch = null; legs(m, [head, inn, ...lift], b, v * .75); return false; }
      if (!up) { if (sub(m, foot[0], foot[1]) > 1.1) { steer(m, foot[0], foot[1], dt, v); return false; } legs(m, [foot, head, inn, ...lift], b, v * .75); }
      else { if (!lift.length && sub(m, head[0], head[1]) > 2.6) { steer(m, head[0], head[1], dt, v); return false; } legs(m, [...lift.reverse(), head, foot], b, v * .85); }
      return false;
    }
    const l = ladders.get(key(g, t)) || (clock > (m.q.haul || 0) ? (m.q.haul = clock + 1, haul(g, t)) : null); if (l) useLadder(m, l, up, dt, v); return false;
  }
  // на ступени и с них
  function perchAt(m, dt, v) {
    const p = m.home, d = DIR[C.turn(plot(p[2]))], v0 = (p[0] - cx(p[2])) * -d[1] + (p[1] - cy(p[2])) * d[0], f = [cx(p[2]) - d[0] * 1.95 - d[1] * v0, cy(p[2]) - d[1] * 1.95 + d[0] * v0, zb(headOf(p[2]))];
    if (sub(m, f[0], f[1]) > .6) { steer(m, f[0], f[1], dt, v); return; } legs(m, [f, [p[0], p[1], p[3]]], p[2], v * .75); m.leg.perch = p;
  }
  function climbDown(m, v) { const g = m.node, d = DIR[C.turn(plot(g))], a = (m.x - cx(g)) * -d[1] + (m.y - cy(g)) * d[0]; m.perch = null; legs(m, [[cx(g) - d[0] * 1.95 - d[1] * a, cy(g) - d[1] * 1.95 + d[0] * a, zb(headOf(g))]], g, v * .85); }
  function useLadder(m, l, down, dt, v) {
    const p = down ? [l.top[0] + l.d[0] * .55, l.top[1] + l.d[1] * .55] : [l.foot[0] - l.d[0] * .3, l.foot[1] - l.d[1] * .3], far = sub(m, p[0], p[1]);
    if (l.deck) return useDeck(m, l, dt, v); if (far > .75) steer(m, p[0] - l.d[1] * m.side * (far > 3 ? .5 : 0), p[1] + l.d[0] * m.side * (far > 3 ? .5 : 0), dt, v);
    if (l.fall) return; if (l.ready < 1) { if (far < 3 && clock > l.from) l.hands = (l.hands || 0) + 1; return; }
    if (far < 1.3 && clock - l.last > 1.25 && (l.busy === 0 || l.way === down)) {
      l.last = clock; l.way = down;
      const over = [l.top[0] + l.d[0] * .8, l.top[1] + l.d[1] * .8, l.top[2] - 1.1], up = [l.top[0], l.top[1], l.top[2] - .75];
      legs(m, down ? [up, l.foot, [l.foot[0] - l.d[0] * 1.2, l.foot[1] - l.d[1] * 1.2, l.foot[2]]] : [l.foot, up, over], down ? l.g : l.t, 1.35, l);
    }
  }

  // ---- бой
  // дверь из башни на стену: бьются через неё, хотя пол башни выше
  const door = (a, b) => { if (a.engine || b.engine || a.node < CELLS || b.node < CELLS || a.node === b.node || (kinds[a.node - CELLS] === 't') === (kinds[b.node - CELLS] === 't')) return false; const d = Math.abs(a.node - b.node); return d === W || d === 1; };
  const level = (a, b) => Math.abs(a.z - b.z) < (a.perch || b.perch ? 2.4 : 1.9) || a.team !== b.team && !a.leg && !b.leg && door(a, b);
  const tight = m => m.node >= CELLS || !!m.leg || 'gso'.includes(kinds[m.node]) || trapped(m.node);
  function press2(m, e) {                 // во сколько раз сильнее или слабее удар пехотинца по пехотинцу
    if (tight(m) || tight(e)) return m.kind === 'sword' || m.kind === 'knight' ? MELEE.blade : m.kind === 'spear' && !(e.leg && e.leg.lad) ? MELEE.cramped : 1;
    let k = m.kind === 'spear' ? m.row ? MELEE.row : MELEE.loose : 1; if (e.kind === 'spear' && e.row) k *= Math.cos(e.face) * (m.x - e.x) + Math.sin(e.face) * (m.y - e.y) > .5 * sub(e, m.x, m.y) ? MELEE.front : MELEE.flank; return k;
  }
  // опыт за бой получают только отряды, которые в нём поработали (q.busy): дрались, стреляли, бросали камни, лили смолу, сталкивали лестницы, заваливали пролом
  function strike(m, e) {
    m.q.busy = true;
    const s = STAT[m.kind]; let d = s.hit * (m.team ? grief ? COURT_.hit : 1 : forged) * skill(m) * (.7 + rnd() * .6); if (!e.engine && !rides(m.kind) && !rides(e.kind)) d *= press2(m, e);
    if (m.kind === 'spear' && e.leg && e.leg.lad) d *= 1.6; if (rides(e.kind) && m.kind === 'spear') d *= m.row ? HORSE.bySpear : HORSE.byLoose; else if (rides(e.kind) && m.row) d *= HORSE.byRow;
    if (ARMOR[e.kind] && !ARMOR[m.kind]) d *= ARMOR[e.kind].blade; else if (e.kind === 'king') d *= ARMOR.king.mail; if (m.kind === 'heavy' && !(m.pace > 2.4) && !rides(e.kind)) d *= HEAVY.stand; if (e.kind === 'heavy' && !(e.pace > 2.4) && !rides(m.kind)) d *= HEAVY.soft;
    if (rides(m.kind)) { if (e.row) d *= HORSE.inRow; if (e.kind === 'spear') d *= HORSE.vsSpear * (e.row && e.q.watch ? WATCH.firm : 1); if (e.engine) d *= HORSE.engine; }
    if (e.leg && e.leg.lad) d *= 1.3; if (e.kind === 'spear' && shoots(m.kind)) d *= .8;
    hear(e.engine || e.kind === 'archer' ? 'thud' : (heard.length + clock * 20 | 0) % 3 ? 'sword' : 'shield', m.x, m.y); if (rnd() < .78) hurt(e, d, false, m); if (e.kind === 'belfry' && !m.team && !e.dead && !(e.burn > 0) && rnd() < e.R.torch) ignite(e);      // вылазка бросает под неё факелы
  }
  function hurt(e, d, bow, by) {           // by: кто ударил, если это рукопашная
    if (e.dead || e.bound) return; if (!e.team) d *= stern('hit'); if (e.cling) d *= SLY.hit;
    if (e.engine) { e.hp -= d * (bow ? e.R.arrow : e.R.blade); if (e.hp <= 0) { e.dead = clock; e.left = 0; e.burn = 0; dust(e.x, e.y, e.z + 1, 6, 1.6); if (e.mine) C.wreck(e.c); if (e.kind === 'belfry') { unload(e, true); hear('crack', e.x, e.y, 1.2); dust(e.x, e.y, e.z + 4, 14, 2.4); events.push({ toppled: true }); } } return; }
    if (e.brave && e.q.rank < 2) d *= RANK[e.q.rank].hp / RANK[2].hp;      // рядом с королём и новичок стоек
    if (e.kind === 'king') { d = Math.min(d, STAT.king.hp * RANK[2].hp * ROYAL.one); if (by && e.hp <= d && mode === 'battle' && !result) { if (near_(e, ROYAL.near, m => m.team) >= ROYAL.many) seize(e, by); else e.hp = Math.min(e.hp, 1); return; } }
    if (e.lord) d = Math.min(d, e.full * COURT_.one);
    e.hp -= d; if (e.hp > 0) return; if (e.lord && lair && mode === 'battle') regicide(e); if (e.kind === 'king') { fate = 'dead'; gloom = true; events.push({ slain: true }); } hear('cry', e.x, e.y); e.dead = clock || .01; e.act = 0; if (e.leg && e.leg.lad) { e.leg.lad.busy--; e.fell = e.z; const g = e.leg.lad.foot; e.x = g[0] - e.leg.lad.d[0] * .9 + rnd() - .5; e.y = g[1] - e.leg.lad.d[1] * .9 + rnd() - .5; e.land = g[2]; } else if (e.cling) { tumble(e); e.fell = e.z; e.land = groundZ(e.x, e.y); } else e.land = e.z; e.leg = null; if (e.kind === 'king') panic(e); if (e.sail) { e.sail = null; e.hide = 1e9; dust(e.x, e.y, SHIP.z, 3, .5); } }
  // створки выбиты, решётка опущена: сквозь неё стреляют вдоль прохода
  function through(g, m, e, t) { if (kinds[g] !== 'g' || !C.barred(plot(g)) || m.node >= CELLS || e.node >= CELLS) return false; const x = m.x + (e.x - m.x) * t - cx(g), y = m.y + (e.y - m.y) * t - cy(g); return Math.abs(C.turn(plot(g)) === 1 ? x : y) < 1.4; }
  function sees(m, e) {                    // стена между стрелком и целью мешает, если стрела не проходит над ней
    const L = hyp(e.x - m.x, e.y - m.y), n = Math.ceil(L / 1.6), a = m.node % CELLS, b = e.node % CELLS, z0 = m.z + 1.9, z1 = e.z + 1.3;
    for (let i = 1; i < n; i++) { const t = i / n, g = cellOf(m.x + (e.x - m.x) * t, m.y + (e.y - m.y) * t); if (g < 0 || g === a || g === b || !TOP[kinds[g]] || isKeep(g) && isKeep(a) && m.node >= CELLS || through(g, m, e, t)) continue; if (topZ(g) + .5 > z0 + (z1 - z0) * t + L * .55 * t * (1 - t)) return false; }
    return true;
  }
  // враг лезет на соседнюю с башней стену или стоит у её подножия
  function underWall(m, e) {
    if (hyp(e.x - m.x, e.y - m.y) > TOWER.side) return false; if (e.leg && e.leg.lad) return true; if (e.node >= CELLS) return false;
    for (const d of DIR) { const g = near(e.node, d); if (g >= 0 && 'wgo'.includes(kinds[g]) && Math.abs((cx(g) - e.x) * d[0] + (cy(g) - e.y) * d[1]) < 5) return true; } return false;
  }
  function loose(m, e) {
    m.q.busy = true;
    const L = hyp(e.x - m.x, e.y - m.y, e.z - m.z), bolt = m.kind === 'xbow', A = ARMOR[e.kind], far = clamp((L - ARMOR.near) / (ARMOR.far - ARMOR.near), 0, 1), T = L / (bolt ? 34 : 24) + .1, atop = m.node >= CELLS && !m.team && kinds[m.node - CELLS] === 't', flank = atop && !e.engine && L < TOWER.side + 6 && underWall(m, e); let p = .74 - (atop ? L / TOWER.range : L) * .009;
    if (e.node >= CELLS && !(e.leg && e.leg.lad)) p *= kinds[e.node - CELLS] === 't' && !e.team ? .5 * TOWER.cover : .5; if (!shoots(e.kind)) p *= .8; if (kinds[e.node] === 'm' || kinds[e.node] === 'y') p *= 1.2; if (!e.team && roofed(e.node)) p *= HOARD.cover; if (!m.team && roofed(m.node) && L < HOARD.foot + 5 && hyp(e.x - m.x, e.y - m.y) < HOARD.foot) p *= HOARD.down; p *= skill(m); if (e.shade > clock) p *= RULES.engines.belfry.cover;
    hear('bow', m.x, m.y); const hit = rnd() < p, r = hit ? 0 : .7 + rnd() * 1.3, w = rnd() * 6.3;
    arrows.push({ a: [m.x, m.y, m.z + 1.9], b: [e.x + Math.cos(w) * r, e.y + Math.sin(w) * r, e.z + (hit ? e.roof ? 2 : 1.2 : 0)], t: 0, T, bend: L * (bolt ? .06 : .13), e: hit ? e : null, bolt: !!bolt, dmg: shotOf(m).hit * (m.team ? 1 : forged) * (!A ? 1 : bolt ? A.xbow[0] + (A.xbow[1] - A.xbow[0]) * far : A.bow) * (flank ? TOWER.flank : 1) * (!m.team && trapped(e.node) ? TRAP.hit : 1) * (.75 + rnd() * .5) });
  }
  // стрела застряла в крыше тарана или в мостике и едет вместе с ними; в катапульту и под мостик не падает
  function stickTo(a) {
    const [x, y] = a.b, over = (o, L, S) => { const c = Math.cos(o.face), s = Math.sin(o.face), u = (x - o.x) * c + (y - o.y) * s, v = (y - o.y) * c - (x - o.x) * s; return Math.abs(u) < L && Math.abs(v) < S ? [u, v] : null; };
    let on = null, at = null; for (const e of engines) if (!e.dead && Math.abs(a.b[2] - e.z) < 2.5) { at = a.e === e ? [(rnd() - .5) * 4.6, (rnd() - .5) * 2.4] : over(e, boxOf(e)[0] - .7, boxOf(e)[1] - .2); if (at) { on = e; break; } }
    if (!on) for (const o of gear) if (o.up && Math.abs(a.b[2] - o.z) < 2.6 && (at = over(o, 2.8, .75))) { on = o; break; }
    if (!on) return; if (!a.e) a.t = 99; if (on.kind === 'catapult' || on.kind === 'ballista' || on.kind === 'trebuchet' || on.kind === 'belfry' || on.kind === 'ladder') return;
    const w = Math.atan2(a.b[1] - a.a[1], a.b[0] - a.a[0]) - on.face; (on.stuck = on.stuck || []).push([...at, w]); if (on.stuck.length > 26) on.stuck.shift();
  }
  function toss(m, e) {                    // камень со стены
    m.q.busy = true;
    const roof = roofed(m.node); m.rocks -= roof ? HOARD.spare : 1; const miss = rnd() < (roof ? HOARD.miss : ROCK.miss), a = Math.atan2(e.y - m.y, e.x - m.x), L = Math.max(1.6, e.engine ? gap(m, e) + 1 : sub(e, m.x, m.y)), r = miss ? .8 + rnd() : 0, w = rnd() * 6.3, x = m.x + Math.cos(a) * L + Math.cos(w) * r, y = m.y + Math.sin(a) * L + Math.sin(w) * r;
    stones.push({ a: [m.x + Math.cos(a) * .6, m.y + Math.sin(a) * .6, m.z + 1.9], b: [x, y, e.engine ? e.z + 2 : e.z + (miss ? 0 : 1)], t: 0, T: Math.max(.35, Math.sqrt((m.z + 1.9 - e.z) / 5)), bend: .35, c: -1, r: .24, e: miss ? null : e, dmg: ROCK.hit * (roof ? HOARD.rock : 1) * (trapped(e.node) ? TRAP.hit : 1) * (.7 + rnd() * .6) });
  }
  // у пролома держат место: бьют тех, кто лезет в дыру или уже внутри, а наружу за врагом не бегут
  const post_ = (m, e) => { const o = m.q.gap; return !!o && (e.x - cx(o.g)) * o.d[0] + (e.y - cy(o.g)) * o.d[1] > -1.6 && sub(e, m.slot[0], m.slot[1]) < (m.kind === 'spear' ? 4.5 : 8); };
  function think(m, foes) {
    { let n = 0; for (const o of m.q.men) if (o !== m && !o.dead && !o.leg && !(o.down > 0) && Math.abs(o.x - m.x) < ROW.near && Math.abs(o.y - m.y) < ROW.near && sub(o, m.x, m.y) < ROW.near) n++; m.row = n >= (m.q.watch && m.kind === 'spear' ? WATCH.mates : ROW.mates); }
    // стрелки врага первым делом бьют по тем, кто стоит в поле перед стенами: они открыты. Но только если до них и так достают
    const field_ = m.team && shoots(m.kind) ? cached('out', outside) : null, bare = e => !!field_ && !e.engine && e.node < CELLS && field_[e.node];
    m.foe = m.far = null; let best = 1e9, far = 1e9; const s = STAT[m.kind], bow = shoots(m.kind), hold = m.team === 0, up = m.node >= CELLS, atop = up && hold && kinds[m.node - CELLS] === 't';
    const mounted = rides(m.kind), notice = mounted ? HORSE.notice : hold ? up ? 6 : 11 : m.court ? COURT_.notice : m.q.watch ? 8 : 5.5, list = [];
    for (const e of foes) {
      if (e.dead || e.hide > 0 || e.bound || bow && m.team && e.node >= CELLS && idle.has(e.node - CELLS)) continue; let L = gap(m, e); if (mounted && m.team && m.q.shy && L > s.reach + .5 && dread[e.node]) continue; const mark = e.kind === 'king' && m.q.prize;
      if (L < (mark ? 9 : notice) && L - (mark ? 3 : 0) < best && level(m, e)) {
        if (L < s.reach + .3 || !m.perch && !m.bear && !e.leg && !bow && (m.kind !== 'king' || prey(m, e)) && (!hold || (m.slot ? post_(m, e) : hyp(e.x - m.home[0], e.y - m.home[1]) < (up ? 9 : mounted ? HORSE.leash : 14)) || m.help || m.aid || prey(m, e)) && clear(m, e.x, e.y) && (!hold || m.march || m.slot || prey(m, e) || inside(m, e.x, e.y))) { best = L - (mark ? 3 : 0); m.foe = e; }
      }
      if (bow && !(e.team && e.q && (e.q.sly && L > SLY.seen || e.court && L > COURT_.shot))) { const r = (shotOf(m).range + clamp(m.z - e.z, -4, BOW.top) * shotOf(m).high) * (atop ? TOWER.range : 1); if (L < r && (L > 2 || m.kind === 'xbow')) list.push([L + (e.leg && e.leg.lad ? -8 : 0) + (e.roof ? DITCH.shy : e.kind === 'belfry' ? e.R.shy : 0) - (m.q.mark && m.q.mark === e.q || bare(e) ? 60 : 0) + (ARMOR[e.kind] ? m.kind === 'xbow' ? -12 : 9 : 0) + rnd() * 6, e]); }
    }
    if (bow && m.serve > clock) { if (best > 2.4) m.foe = null; }      // занят большим арбалетом
    else if (m.foe && best < 2.4 && m.kind === 'xbow' && !(m.cock > 0)) { m.far = m.foe; m.foe = null; }      // болт уже на тетиве: в упор
    else if (bow && !(m.foe && best < 2.4)) { m.foe = null; list.sort((a, b) => a[0] - b[0]); for (let i = 0, k = 0; i < list.length && k < 8; i++) if (k < 5 || !bare(list[i][1])) if (k++, sees(m, list[i][1])) { m.far = list[i][1]; break; } }
    if (hold && up && !bow && m.kind !== 'king' && !m.foe && !m.aid && !m.slot && m.rocks > 0 && !(m.serve > clock)) {
      let d = ROCK.near;
      for (const e of foes) if (!e.dead && !(e.hide > 0) && m.z - e.z > 2 && !(e.down > 0) && (!e.engine || e.kind === 'ram')) { const L = e.engine ? gap(m, e) : sub(e, m.x, m.y); if (L < d) { d = L; m.far = e; } }
    }
    if (!m.far) m.idle = (m.idle || 0) + .35; else m.idle = 0;
  }
  // конница на скаку: топчет рассыпанных и едет дальше, о строй останавливается. true: дальше решать не нужно
  function gallop(m, dt) {
    const s = STAT[m.kind], ram = m.kind === 'heavy' && !tight(m) && !bridged(m.node), c = Math.cos(m.want ?? m.face), a = Math.sin(m.want ?? m.face); let wall = null, near = s.reach;
    m.hoof = (m.hoof || 0) - dt;
    if (!(clock < m.free)) for (const e of m.team ? yard : throng) {
      if (e.dead || e.leg || Math.abs(e.x - m.x) > 3 || Math.abs(e.y - m.y) > 3 || !level(m, e)) continue; const x = e.x - m.x, y = e.y - m.y, L = hyp(x, y), ahead = x * c + y * a;
      if (e.row && !(ram && e.kind !== 'spear' && m.pace > 2.4)) { if (L < near && ahead > L * .5) { near = L; wall = e; } }
      else if (L < 1.7 && ahead > -.4 && m.pace > 2.4 && m.hoof <= 0) { m.hoof = .22; m.swing = .4; m.q.busy = true; if (rnd() < (e.row ? .5 : .85)) { hurt(e, s.hit * HORSE.trample * (.7 + rnd() * .6) * (ARMOR[e.kind] ? .3 : 1), false, m); if (!e.dead && !(e.row && ARMOR[e.kind])) e.down = Math.max(e.down || 0, .7); } else if (!e.dead && !e.row) e.down = Math.max(e.down || 0, .7); }
    }
    // на полном скаку в строй копейщиков: конь сам налетает на копья
    if (wall && wall.kind === 'spear' && m.pace > 2.4 && m.hoof <= 0) { m.hoof = .6; wall.act = Math.max(wall.act, .3); hurt(m, STAT.spear.hit * HORSE.bySpear * WATCH.spike * (.7 + rnd() * .6), false, wall); if (m.dead) return true; }
    if (wall) { m.dash = null; m.foe = wall; return false; }
    const e = m.foe; if (e && !e.dead && rides(e.kind) && gap(m, e) < s.reach + 1) { m.dash = null; return false; } if (m.march && !(e && prey(m, e))) { m.dash = null; if (m.act > 0) m.act = 0; return null; }
    if (!m.dash && e && !e.dead && !e.engine && !rides(e.kind) && !(e.row && (m.kind !== 'heavy' || e.kind === 'spear')) && !(m.act > 0)) { const x = e.x - m.x, y = e.y - m.y, L = hyp(x, y) || 1; let k = 6; while (k > 0 && !clear(m, e.x + x / L * k, e.y + y / L * k)) k -= 2; if (k > 0) m.dash = { x: e.x + x / L * k, y: e.y + y / L * k, t: (L + k) / s.speed * 1.5 + .4 }; }
    if (!m.dash) return false; if ((m.dash.t -= dt) < 0 || steer(m, m.dash.x, m.dash.y, dt, s.speed) || sub(m, m.dash.x, m.dash.y) < .6) m.dash = null; return true;
  }
  // конница врага: пока никто не вышел из замка, жжёт хозяйство, а сожгла всё, ждёт в стороне; вышедших ловит, рассыпанных и лучников охотнее, чем строй и копейщиков.
  // Когда путь внутрь открыт (ворота выбиты, ров перейдён), врывается туда. На стены и лестницы не лезет, машины и пехоту не объезжает, а сама флаг не берёт
  // Наскочила на строй копейщиков и потеряла lose всадников: отходит на off метров от стен или к своему королю. Потом строй обходит (ближе keep метров не подъезжает),
  // ищет других, а на копейщиков бросается снова, только когда их связала пехота или строй рассыпался
  const SHY = { lose: 2, keep: 8, near: 7, off: 44, run: 14, busy: 8 }; let dread = null, dreadAt = 0, dreadKey = '', dreadNo = 0, rows = [];
  function fearRows() {
    if (clock < dreadAt) return; dreadAt = clock + 1; rows = []; const set = new Set();
    for (const q of squads) if (!q.team && q.kind === 'spear') {
      const on = q.men.filter(m => !m.dead && m.row && m.node < CELLS); if (on.length < 4) continue; rows.push(...on);
      if (foot.filter(e => on.some(m => Math.abs(e.x - m.x) < 3 && Math.abs(e.y - m.y) < 3)).length > 2) q.pressed = clock + SHY.busy; if (q.pressed > clock) continue;
      const [x, y] = heartOf(q); for (let c = 0; c < CELLS; c++) if (Math.abs(cx(c) - x) < 16 && Math.abs(cy(c) - y) < 16 && on.some(m => sub(m, cx(c), cy(c)) < SHY.keep)) set.add(c);
    }
    const k = [...set].join(); if (k !== dreadKey || !dread) { dreadKey = k; dreadNo++; dread = new Uint8Array(CELLS * 2); for (const c of set) dread[c] = 1; }
  }
  const back_ = m => { let x = 0, y = 0; for (const e of rows) if (!e.dead) { const L = sub(m, e.x, e.y) || .1; if (L < SHY.keep + 1) { x += (m.x - e.x) / L / L; y += (m.y - e.y) / L / L; } } const L = hyp(x, y); return L ? [x / L, y / L] : null; };      // прочь от ближних копий
  const clearOf = m => { if (!dread[m.node]) return [m.node]; const b = back_(m) || [0, 0], l = []; for (let c = 0; c < CELLS; c++) if (!dread[c] && walk(c, 2)) { const x = cx(c) - m.x, y = cy(c) - m.y, L = hyp(x, y); if (L < 24 && x * b[0] + y * b[1] > L * .4) l.push([L, c]); } l.sort((a, b) => a[0] - b[0]); return l.length ? l.slice(0, 3).map(q => q[1]) : [m.node]; };
  const aside = n => cached('mimo' + dreadNo + ',' + n + ',', () => { avert = dread; const f = flood([n], 2, false, true); avert = null; return f; });
  function wince(q) {
    const on = q.men.filter(m => !m.dead); if (!on.length) return; if (!rows.some(e => !e.dead && on.some(m => sub(m, e.x, e.y) < SHY.near))) { if (!(q.run > clock)) q.base = on.length; return; }
    if (q.run > clock || !((q.base ??= on.length) - on.length >= SHY.lose)) return; q.shy = true; q.base = on.length; q.run = clock + SHY.run; q.spot = null; q.scout = 0; for (const m of on) { m.dash = m.foe = null; m.act = 0; }
  }
  function muster_(q, from) {               // где собраться: у своего короля, стеречь его от вылазки, а без него поближе, но вне стрел
    const yes = [], camp = lair && !lair.dead; for (let c = 0; c < CELLS; c++) if (from.dist[c] < 1e8 && !dread[c]) yes.push(c);
    const stay = plots('wtgK').map(own), off = c => stay.reduce((d, g) => Math.min(d, hyp(cx(g) - cx(c), cy(g) - cy(c))), 99), cost = camp ? c => Math.abs(sub(lair, cx(c), cy(c)) - 13) + from.dist[c] * .02 : c => Math.max(0, SHY.off - off(c)) * 6 + from.dist[c] * .5 + C.tilt(plot(c)) * 6;
    let best = 1e9, n = q.men[0].home[2]; for (const c of yes) { const w = cost(c); if (w < best) { best = w; n = c; } } return { n, x: cx(n), y: cy(n) };
  }
  function scout(q) {
    const lead = q.men.find(m => !m.dead); q.goal = null; if (!lead) return; let x = 0, y = 0, n = 0; for (const m of q.men) if (!m.dead) { x += m.x; y += m.y; n++; } x /= n; y /= n;
    if (q.shy) avert = dread; const from = flood(q.shy ? clearOf(lead) : [lead.node], 2, false, false); avert = null; let best = 1e8;
    if (!(q.run > clock)) for (const m of yard.concat(men.filter(m => !m.team && !m.dead && rides(m.kind)))) if (from.dist[m.node] < 1e8 && !(q.shy && dread[m.node])) { const w = hyp(m.x - x, m.y - y) + (m.row ? RULES.riders.row : 0) + (m.kind === 'spear' ? RULES.riders.spear : 0) - (q.prize && m.kind === 'king' ? 45 : 0); if (w < best) { best = w; q.goal = { n: m.node, m }; } }
    if (!q.goal && !(q.run > clock)) for (const g of flagCells()) if (from.dist[g] < best && !(q.shy && dread[g])) { best = from.dist[g]; q.goal = { n: g }; }
    if (!q.goal && !(q.run > clock)) { const t = nearFarm(lead, 2, 170); if (t && !(q.shy && !(from.dist[t.g] < 1e8))) q.goal = { n: t.g, burn: t.c }; }
    if (!q.goal && q.shy) { if (!q.spot || dread[q.spot.n]) q.spot = muster_(q, from); q.goal = { n: q.spot.n, spot: true }; if (q.run > clock && hyp(x - q.spot.x, y - q.spot.y) < 6) q.run = 0; }
  }
  function ride2(m, dt, v) {
    if (m.q.run > clock) { const b = back_(m), x = m.x, y = m.y; if (b && clear(m, x + b[0] * 2.5, y + b[1] * 2.5)) { steer(m, x + b[0] * 5, y + b[1] * 5, dt, v); if (hyp(m.x - x, m.y - y) > dt * v * .3) return; } }
    const a = m.q.goal, n = a ? a.n : m.home[2]; if (a && a.burn !== undefined && !C.ruin(a.burn) && edgeTo(m, a.burn) < RAID.reach) { kindle(m, a.burn, dt); return; } const k = a && a.spot ? m.q.men.indexOf(m) : 0, near = a && a.spot ? [m.q.spot.x + (k % 5 - 2) * 1.9, m.q.spot.y + Math.floor(k / 5) * 3.4 - 1.7] : a && a.m && !a.m.dead ? [a.m.x, a.m.y] : a ? [cx(n) + m.side * 1.6, cy(n) + m.back] : m.home; const off = sub(m, near[0], near[1]); m.there = off < (a && !a.spot ? 1.5 : .5) || m.there && off < 1.7; if (m.there) { if (!a && !m.team) m.want = 0; else if (a && a.spot) m.want = Math.atan2(cy(keep) - m.y, cx(keep) - m.x); return; }
    // цель в двух шагах, а рогатка или угол не пускают: напрямик больше не тычется, а едет дорогой в объезд (m.wend: до какого часа). Дороги к цели нет: назад, к своим
    let f = m.q.shy ? aside(n) : field(n, 2); if (!(f.dist[m.node] < 1e8)) f = field(n, 2); const L = sub(m, near[0], near[1]), x = m.x, y = m.y;
    if ((m.node === n || L < 9 && !(clock < m.wend) && f.dist[m.node] < L * 1.5 + 8) && clear(m, near[0], near[1])) { steer(m, near[0], near[1], dt, v); if (m.node !== n && hyp(m.x - x, m.y - y) < v * dt * .1) m.wend = clock + 1.5; return; }
    if (L < 9 && !(clock < m.wend)) m.wend = clock + .8; if (!(f.dist[m.node] < 1e8)) f = field(m.home[2], 2); if (f.dist[m.node] < 1e8) follow(m, f, dt, v);
  }
  // отряд с приказом пробивается: бьёт только того, кто закрыл дорогу, теснит его и идёт дальше
  function way(m) { if (m.node >= CELLS || m.leg) return null; const f = field(m.home[2], legsOf(m)), same = m.node === m.home[2]; if (!same && !(f.next[m.node] >= 0)) return null; const a = same ? -1 : aim(f, m.node, m), x = (same ? m.home[0] : cx(a)) - m.x, y = (same ? m.home[1] : cy(a)) - m.y, L = hyp(x, y); return L < .3 ? null : [x / L, y / L]; }
  function shove(m, e, d) { if (e.engine || e.leg || e.dead || e.node >= CELLS || rnd() > .6) return; const k = e.row ? .5 : .9; shift(e, d[0] * k, d[1] * k); e.act = 0; e.rest = Math.max(e.rest, .5); }
  function fight(m, dt) {                 // true: занят боем
    if (m.team && m.q.run > clock && rides(m.kind)) { m.act = 0; m.dash = m.foe = null; return false; }      // отходит, не отвечая
    const s = STAT[m.kind], d = m.march && !m.team && !m.q.hunt && !(rides(m.kind) && m.foe && rides(m.foe.kind)) ? way(m) : null; let row = false;
    if (m.ward && !(m.act > 0) && !(m.foe && !m.foe.dead && gap(m, m.foe) < 4)) return false;      // ведёт пленного, далеко не отходит
    if (rides(m.kind) && !m.ward) { const g = gallop(m, dt); if (g !== false) return !!g; row = m.foe && m.foe.row; }
    if (m.act > 0) {
      m.act -= dt; m.go = 0; const e = m.foe || m.far;
      if (!m.struck && m.act < .32) { m.struck = true; if (m.bow) { if (m.far && !m.far.dead) loose(m, m.far); } else if (!m.foe && m.far && !m.far.dead) toss(m, m.far); else if (m.foe && !m.foe.dead && gap(m, m.foe) < s.reach + .6) { strike(m, m.foe); if (d) shove(m, m.foe, d); } }
      if (d) steer(m, m.x + d[0], m.y + d[1], dt, s.speed * .4);
      if (e) m.want = Math.atan2(e.y - m.y, e.x - m.x); return true;
    }
    const e = m.foe;
    if (e && !e.dead) {
      const L = gap(m, e); if (d && (L > s.reach || (e.x - m.x) * d[0] + (e.y - m.y) * d[1] < .35 * L)) return false; if (m.march && !row && L > (rides(e.kind) && rides(m.kind) ? 4 : 2.8) && !prey(m, e)) return false; m.want = Math.atan2(e.y - m.y, e.x - m.x);
      if (L > s.reach && m.q.watch && m.row && rides(e.kind) && e.pace > 2.4) return !(m.q.spot && sub(m, m.q.spot[0], m.q.spot[1]) > 5);      // строй ждёт скачущих на месте
      if (L > s.reach) { if (shoots(m.kind) || m.perch || m.bear || m.ward && L > 4 || m.kind === 'king' && !prey(m, e)) return false; steer(m, e.x, e.y, dt, s.speed); return true; }
      if (m.rest <= 0) { m.act = .6; m.struck = false; m.bow = false; m.rest = s.rest * (.85 + rnd() * .3); } else if (d) steer(m, m.x + d[0], m.y + d[1], dt, s.speed * .4); return true;
    }
    if (m.team && m.far && cross.length && spanAt(m.x, m.y, 8)) return false;      // на мосту и у въезда враг стрелять не встаёт, чтобы не запереть остальных
    if (m.far && !m.far.dead && !m.march) { m.want = Math.atan2(m.far.y - m.y, m.far.x - m.x); if (m.rest <= 0 && !(m.cock > 0)) { m.bow = shoots(m.kind); m.act = m.bow ? .9 : .7; m.struck = false; m.rest = (m.bow ? shotOf(m) : ROCK).rest * (!m.bow && roofed(m.node) ? HOARD.rest : 1) * (.8 + rnd() * .4); if (m.kind === 'xbow') { m.cock = m.rest; m.rest = 1.2; } } return true; }
    return false;
  }
  function press(dt) {
    for (const m of men) if (!m.dead && !m.leg && bridged(m.node) && !wet(m.node)) { const b = bridges.get(m.node), a = (m.x - cx(b.g)) * -b.d[1] + (m.y - cy(b.g)) * b.d[0], k = a - clamp(a, -1.1, 1.1); if (k) shift(m, b.d[1] * k * Math.min(1, dt * 8), -b.d[0] * k * Math.min(1, dt * 8)); }     // по мосту идут посередине                    // солдаты не стоят друг на друге
    if (planks.size) for (const m of men) if (!m.dead && !m.leg && planks.has(m.node)) { const d = planks.get(m.node).d, a = (m.x - cx(m.node)) * -d[1] + (m.y - cy(m.node)) * d[0], k = a - clamp(a, -.45, .45); if (k) shift(m, d[1] * k * Math.min(1, dt * 8), -d[0] * k * Math.min(1, dt * 8)); }      // мостик узкий
    const grid = new Map(), k = (x, y) => Math.floor(x / 1.2) * 4096 + Math.floor(y / 1.2), live = [];
    for (const m of men) if (!m.dead && !m.leg && !(m.hide > 0) && !m.sail && !m.cling) { live.push(m); const q = k(m.x, m.y), a = grid.get(q); if (a) a.push(m); else grid.set(q, [m]); }
    const machs = machines().filter(e => !e.dead || e.quit === 1);
    for (const m of live) {
      let px = 0, py = 0, jam = false; const keen = m.team && m.node < CELLS && !m.bear && !m.push && !rides(m.kind), hx = keen ? Math.cos(m.want) : 0, hy = keen ? Math.sin(m.want) : 0, i = Math.floor(m.x / 1.2), j = Math.floor(m.y / 1.2);
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const c = grid.get((i + a) * 4096 + j + b); if (c) for (const e of c) if (e !== m && Math.abs(e.z - m.z) < 1.5 && !(m.team !== e.team && (rides(m.kind) ? !e.row : rides(e.kind)))) { const dx = m.x - e.x, dy = m.y - e.y, L = hyp(dx, dy), r = m.node >= CELLS ? .72 : rides(m.kind) && rides(e.kind) ? 1.7 : rides(m.kind) || rides(e.kind) ? 1.15 : .85; if (L < r) { const w = L < .01 ? rnd() * 6.3 : Math.atan2(dy, dx), f = (r - L) * (L < .5 ? 4 - 6 * L : 1);      // стоящего вплотную отталкивает сильнее, иначе в толпе толчки с разных сторон гасят друг друга
        px += Math.cos(w) * f; py += Math.sin(w) * f; if (keen && !jam && m.team === e.team && !e.bear && L < r * .8 && -dx * hx - dy * hy > L * .5 && Math.cos(e.want) * hx + Math.sin(e.want) * hy > .3) jam = true; } } }
      m.jam = jam;
      if (px || py) { const L = hyp(px, py), c = Math.min(L, .6) * Math.min(1, dt * 6) / L; shift(m, px * c, py * c); }
      if (m.node < CELLS && kinds[m.node] !== 'r' && machs.length && !trapped(m.node)) for (const e of machs) if (Math.abs(m.x - e.x) < 5 && Math.abs(m.y - e.y) < 5) {     // в узком проходе протискиваются мимо тарана
        const c = Math.cos(e.face), s = Math.sin(e.face), x = (m.x - e.x) * c + (m.y - e.y) * s, y = (m.y - e.y) * c - (m.x - e.x) * s, own = m.team ? .8 : 0, a = (e.R.wide || boxOf(e))[0] + .3 - own - Math.abs(x), b = (e.R.wide || boxOf(e))[1] + .3 - own - Math.abs(y); if (a <= 0 || b <= 0) continue;
        if (m.bear && (m.bear.lead !== m || !m.bear.up)) continue; const k = Math.min(1, dt * 8), X = a < b ? Math.sign(x || 1) * a * k : 0, Y = a < b ? 0 : Math.sign(y || 1) * b * k; shift(m, X * c - Y * s, X * s + Y * c); if (m.team && rides(m.kind) && !(m.foe && !m.foe.dead) && sub(m, m.home[0], m.home[1]) < 5) m.home = [m.x, m.y, m.node];
      }
    }
  }
  const leaves = new Map();                // ворота -> насколько распахнуты створки
  function swing(dt) {
    for (const c of leaves.keys()) if (C.cells[c] !== 'g' || C.ruin(c)) leaves.delete(c);
    C.cells.forEach((k, c) => {
      if (k !== 'g' || C.ruin(c)) return; const t = own(c), x = cx(t), y = cy(t); let on = false;
      if (unbarred.has(c)) on = true; else if (!openGate(c)) for (const m of men) if (!m.team && !m.dead && m.node < CELLS && !(m.hide > 0) && Math.abs(m.x - x) < 5 && Math.abs(m.y - y) < 5 && (m.go > .2 || m.node === t)) { on = true; break; }
      const l = leaves.get(c) || { c, x, y, side: C.turn(c) === 1, a: 0 }; l.a = clamp(l.a + (on ? dt : -dt) * 1.6, 0, 1); l.broken = C.leafOut(c); l.bar = C.bar(c); l.wear = C.leafWear(c); leaves.set(c, l);
    });
  }
  // враг прорвался: свободные отряды рядом сами идут на него, а потом возвращаются. far: не дальше стольких метров пути, extra: сколько своих посылать на одного врага,
  // post: у своего места враг ближе стольких метров, значит, отряд занят и не уходит
  const AID = { far: 56, extra: 1.6, post: 13, near: 8, look: .6 }; let aidAt = 0, court = null;
  function courtyard() {                  // клетки внутри стен; null: замок не замкнут
    const seen = new Set(), next = []; for (const n of [keep, keep + 1, keep + W, keep + W + 1]) for (const d of DIR) { const g = near(n, d); if (g >= 0 && '.sry'.includes(kinds[g]) && !seen.has(g)) { seen.add(g); next.push(g); } }
    while (next.length) { const n = next.pop(); if (seen.size > 260) return null; for (const d of DIR) { const g = near(n, d); if (g < 0) return null; if ('.sry'.includes(kinds[g]) && !seen.has(g)) { seen.add(g); next.push(g); } } }
    return seen;
  }
  function neighbours(mine, foes) {
    const kx = cx(keep) + 2, ky = cy(keep) + 2, worth = m => STAT[m.kind].hp / 100, broke = foes.filter(e => !(e.hide > 0) && !e.leg && !e.cling && (e.node >= CELLS || (court ? court.has(e.node) : Math.abs(e.x - kx) < 14 && Math.abs(e.y - ky) < 14)));
    const busy = new Set(); if (broke.length && !alarm()) {
      const free = squads.filter(q => {
        if (q.team || q.royal || q.hunt || q.back || q.gap || shoots(q.kind)) return false; const on = q.men.filter(m => !m.dead && !(m.hide > 0)); if (!on.length || on.some(m => m.march || m.leg && !m.aid)) return false;
        if (q.aid === undefined && on.some(m => m.foe && !m.foe.dead)) return false; const h = on[0].home; return !foes.some(e => !broke.includes(e) && !(rides(e.kind) && h[2] >= CELLS) && Math.abs(e.x - h[0]) < AID.post && Math.abs(e.y - h[1]) < AID.post);
      });
      const left = broke.slice(); for (let i = 0; i < 3 && left.length && free.length; i++) {
        const a = left[0], pack = left.filter(e => sub(e, a.x, a.y) < AID.near && Math.abs(e.z - a.z) < 3); for (const e of pack) left.splice(left.indexOf(e), 1);
        let need = pack.reduce((s, e) => s + worth(e), 0) * AID.extra; for (const m of mine) if (!m.aid && !shoots(m.kind) && sub(m, a.x, a.y) < AID.near && Math.abs(m.z - a.z) < 3) need -= worth(m);
        const near = free.map(q => { const m = q.men.find(m => !m.dead && !m.leg); if (!m) return [q.aid === undefined ? 1e9 : 1, q]; return [field(a.node, legsOf(m)).dist[m.node] - (q.aid !== undefined ? 6 : 0), q]; }).filter(t => t[0] < AID.far).sort((x, y) => x[0] - y[0]);
        for (const [, q] of near) { if (need <= 0) break; q.aid = a.node; busy.add(q); free.splice(free.indexOf(q), 1); for (const m of q.men) if (!m.dead) { need -= worth(m); m.aid = true; } }
      }
    }
    for (const q of squads) if (q.aid !== undefined && !busy.has(q)) { q.aid = undefined; for (const m of q.men) m.aid = false; }
  }
  // враг бежит с поля. alone: остались одни стрелки и помочь им нечем (машины дают им tools секунд), а к башне с флагом не пройти или защитников вдвое больше; still: столько секунд никто ничего не добился
  const ROUT = { alone: 20, tools: 75, still: 45, many: 2, few: .2, tired: .3, weak: 45, over: 3, long: 330 }; let weakAt = -1, routAt = 0, aloneAt = -1, stillAt = 0, stillKey = '';
  function hopeless() {
    if (clock < routAt) { return false; } routAt = clock + 1; const f = flagField(true), tools = engines.some(e => !e.dead && e.kind !== 'ballista');
    if (foot.every(m => shoots(m.kind)) && capture < .1) { if (aloneAt < 0) aloneAt = clock; } else aloneAt = -1;
    // что изменилось за секунду: погибшие, урон замку, лестницы, мостики, завалы и где враг
    let x = 0, y = 0; for (const m of foot) { x += m.x; y += m.y; } const n = foot.length || 1, key = [men.reduce((s, m) => s + !!m.dead, 0), Math.round(C.wounds()), ladders.size, planks.size, Math.round(x / n / 3), Math.round(y / n / 3), Math.round(capture * 20), Math.round(oak * 20), engines.reduce((n, e) => n + (e.kind === 'belfry' && !e.dead ? Math.round(e.x + e.y + e.hp / 9) : 0), 0)].join();
    if (key !== stillKey) { stillKey = key; stillAt = clock; }
    const on = men.reduce((s, m) => s + (!m.team && !m.dead), 0), all = bout > 1 ? brought : men.reduce((s, m) => s + (m.team === 1 && !m.court && !rides(m.kind)), 0);
    if (foot.length < all * (grief ? .35 : squads.some(q => q.fled) ? ROUT.tired : ROUT.few) && on >= foot.length * ROUT.over && capture < .1) { if (weakAt < 0) weakAt = clock; } else weakAt = -1;      // от войска осталась пятая часть, а защитников втрое больше
    const out = weakAt >= 0 && clock - weakAt > ROUT.weak || aloneAt >= 0 && clock - aloneAt > (tools ? ROUT.tools : ROUT.alone) && (on >= foot.length * ROUT.many || !foot.some(m => f.dist[m.node] < 1e8)) || clock - stillAt > ROUT.still && clock - boutAt > 120 || clock - boutAt > ROUT.long && foot.length < all * ROUT.few && capture < .1;
    return out;
  }
  function step1(dt) {
    clock += dt;
    const live = [men.filter(m => !m.dead && !m.team), men.filter(m => !m.dead && m.team)], war = mode === 'battle' && !result, prey = live[1].concat(engines.filter(e => !e.dead));
    // послан на врага: идёт за ним, а когда цели больше нет, возвращается на своё место
    for (const q of squads) if (q.post != null && !q.hunt && war && clock > (q.lookAt || 0)) { q.lookAt = clock + 1; if (!q.men.some(m => !m.dead)) q.post = null; else { send(q, q.post); } }
    for (const q of squads) if (q.mark && q.mark.men.every(m => m.dead)) q.mark = null;
    for (const q of squads) if (q.hunt) {
      const e = q.hunt, gone = e.men ? e.men.every(m => m.dead) : e.dead; if (gone) { q.hunt = null; continue; }
      if (clock < (q.lookAt || 0)) continue; q.lookAt = clock + .7; const [x, y] = e.men ? heartOf(e) : [e.x, e.y]; if (hyp(x - q.seen[0], y - q.seen[1]) > 5 && q.men.some(m => !m.dead)) send(q, e);
    }
    if (war) command(); if (war) for (const q of squads) if (q.team && rides(q.kind)) { fearRows(); if (clock > (q.eye || 0)) { q.eye = clock + .3; wince(q); } if (clock > (q.scout || 0)) { q.scout = clock + RULES.riders.look; scout(q); } }
    if (war) runLair(live[0]); 
    if (war && clock > aidAt) { aidAt = clock + AID.look; neighbours(live[0], live[1]); }
    if (war && clock > royalAt) { royalAt = clock + .5; runRoyal(live[0], live[1]); }
    if (war && (woods.length || alight.size)) runWoods(dt);
    if (war && wickets.size) runWickets(live[1], live[0]);
    if (war && gaps.size) runGaps(dt, live[0], live[1]);
    if (war && gear.length) runGear(dt);
    if (war) for (const q of squads) if (q.sly) runSly(q, dt);
    for (const l of ladders.values()) l.hands = 0;
    if (boats.length) runBoats(dt);
    capturers = atDoor = queue = 0; inKeep = 0; if (entry && war) for (const m of live[1]) if (isKeep(m.node)) inKeep++; foot = war ? live[1].filter(m => !rides(m.kind) && !m.court) : []; throng = lair && !lair.dead ? live[1].filter(m => !rides(m.kind)) : foot; yard = war ? live[0].filter(m => !rides(m.kind) && m.node < CELLS && !(m.hide > 0) && !m.bound) : [];
    for (const m of men) {
      if (m.dead) continue;
      m.go = 0; m.rest -= dt; if (m.cock > 0 && !(m.foe && !m.foe.dead) && !(m.down > 0)) m.cock -= dt; const s = m.team && m.q.board ? { ...STAT[m.kind], speed: STAT[m.kind].speed * DITCH.carry } : STAT[m.kind];
      if (m.hide > 0) { m.hide -= dt; continue; }
      if (m.sail || m.team && m.q.sail) continue; if (m.cling) { hang(m, dt); continue; }
      if (war && (m.think -= dt) < 0) { m.think = .3 + rnd() * .1; think(m, m.team ? live[0] : prey); }
      if (m.down > 0) { m.down -= dt; m.z = Math.max(floor(m), m.z - dt * 9); continue; }
      if (m.leg) { ride(m, dt); continue; }
      if (m.bound) { if (war) walkAway(m, dt); if (!m.leg) m.z = floor(m); continue; }
      if (m.team && war && road && road.q === m.q) m.shade = clock + .3;      // дорогу тарану готовят под щитами
      if (m.push && war) { m.want = Math.atan2(-m.push.d[1], -m.push.d[0]); m.bow = false; m.struck = true; m.act = m.act > dt ? m.act - dt : .6; continue; }
      if (result) { if (result === 'win' && m.team) { const s = m.q.camp; if (s && field(s.n, legsOf(m)).dist[m.node] < 1e8 && m.node !== s.n) follow(m, field(s.n, legsOf(m)), dt, 3); } m.act = Math.max(0, m.act - dt); if (!m.act) m.act = 0; if (result === 'lost' && m.team && !rides(m.kind)) cheer(m, dt * 1.6); m.z = floor(m); continue; }
      if (fires.length && !m.perch) { const f = burning(m.x, m.y, m.z); if (f) { const L = sub(m, f.x, f.y) || 1, was = [m.x, m.y]; m.act = 0; steer(m, m.x + (m.x - f.x) / L * 3 - (L < .3 ? 2 : 0), m.y + (m.y - f.y) / L * 3, dt, s.speed * 1.3); if (hyp(m.x - was[0], m.y - was[1]) < dt * .3) steer(m, m.x + (m.node < CELLS && m.team ? -3 : m.side * 3), m.y + m.side, dt, s.speed * 1.3); m.z = floor(m); continue; } }
      if (m.team && m.q.sly && m.foe && !(m.act > 0) && gap(m, m.foe) > SLY.notice) m.foe = null;
      if (m.court && m.foe && !(m.act > 0) && gap(m, m.foe) > 2.5 && (m.lord || sub(m.foe, m.q.court.x, m.q.court.y) > COURT_.leash)) m.foe = null;
      if (war && fight(m, dt)) { m.z = floor(m); continue; }
      if (m.bear && (m.bear.lead !== m || !m.bear.up || m.bear.halt)) { m.z = floor(m); continue; }      // держится под ношей
      if (m.ward && war && king && king.bound) { lead_(m, dt, rides(m.kind) ? 2.4 : s.speed); if (!m.leg) m.z = floor(m); continue; }
      if (m.team && rides(m.kind)) { if (war) ride2(m, dt, s.speed); }
      else if (m.team) {
        if (m.court) { if (war) courtStep(m, dt, s.speed); }
        else if (war && m.q.sly) slyStep(m, dt, s);
        else if (war && m.q.rally && m.node < CELLS && !m.q.aboard) toNest(m, dt, s.speed * 1.15);
        else if (war && m.q.watch && m.node < CELLS && clock > .5) onWatch(m, dt, s.speed);
        else if (war && m.q.hold && clock > .5 && !digging(m.q)) escort(m, dt, s.speed);
        else if (war && (clock > m.q.start || digging(m.q))) {
          if (m.node >= CELLS) { const t = m.q.task; if (!m.top && t && !t.go && t.t >= 0 && t.g < CELLS && m.node === t.t + CELLS) m.top = key(t.g, t.t); } else if (m.top && !m.leg) { m.over = m.top; m.top = null; }
          const q = m.q, f = q.fort ? fortField(q.fort, false) : flagField(true), t = within(m, q.task) ? null : q.fort && q.fort.sack && loot(m, q, f) || q.task;
          if (q.aboard) boardUp(m, q.aboard, dt, s.speed);
          else if (m.hack && m.hackAt > clock && !m.hack.dead) {
            const b = m.hack, a = Math.atan2(m.y - b.y, m.x - b.x); if (sub(m, b.x, b.y) > 1.9) steer(m, b.x + Math.cos(a) * 1.7, b.y + Math.sin(a) * 1.7, dt, s.speed); m.want = Math.atan2(b.y - m.y, b.x - m.x);
            if (m.rest <= 0 && sub(m, b.x, b.y) < 2.4) { m.rest = s.rest * (.9 + rnd() * .3); m.act = .6; m.struck = true; m.bow = false; }
          } else if (t && t.unbar !== undefined && !m.leg) unbar(m, q, t, dt, s);
          else if (t && t.king && free_(king)) toKing(m, dt, s.speed);
          else if (t && t.ledge !== undefined) toLedge(m, dt, s.speed);
          else if (!q.fort && storm(m, f, dt, s)) { /* у башни с флагом */ }
          else if (t && t.cut !== undefined && m.node < CELLS) {
            const b = bridges.get(t.cut);
            if (!b || b.cut) replan(q);
            else if (m.node !== t.at) follow(m, field(t.at, true), dt, s.speed);
            else if (!steer(m, cx(b.g) + b.d[0] * (2.9 + m.back * .7) - b.d[1] * m.side * .8, cy(b.g) + b.d[1] * (2.9 + m.back * .7) + b.d[0] * m.side * .8, dt, s.speed) && sub(m, cx(b.g), cy(b.g)) > 5) { /* ещё подходит */ }
            else { m.go = 0; b.hands++; m.want = Math.atan2(-b.d[1], -b.d[0]); if (m.rest <= 0) { m.rest = s.rest; m.act = .6; m.struck = true; m.bow = false; } }
          }
          else if (t && t.burn !== undefined && (m.node < CELLS || t.g >= CELLS)) { if (C.ruin(t.burn)) replan(q); else if (edgeTo(m, t.burn) < RAID.reach * .6 + m.back * .5 || t.g >= CELLS && m.node === t.g) kindle(m, t.burn, dt); else if (field(t.g, true).dist[m.node] > 0) follow(m, field(t.g, true), dt, s.speed); else steer(m, ...heart(t.burn), dt, s.speed); }
          else if (t && t.w >= 0 && m.node < CELLS) ditch(m, q, t, dt, s.speed);
          else if (t && t.logs !== undefined && m.node < CELLS) {
            const o = gaps.get(t.logs) || wickets.get(t.logs), X = cx(t.t) - t.d[0] * 2.7 - t.d[1] * m.side * .9, Y = cy(t.t) - t.d[1] * 2.7 + t.d[0] * m.side * .9;
            if (!o || !o.shut) q.planAt = Math.min(q.planAt, clock); else if (sub(m, X, Y) > 9 && m.node !== t.g) follow(m, field(t.g, true), dt, s.speed);
            else if ((m.x - cx(t.t)) * -t.d[0] + (m.y - cy(t.t)) * -t.d[1] > 3.9) steer(m, X, Y, dt, s.speed);
            else { m.want = Math.atan2(t.d[1], t.d[0]); if (m.rest <= 0 && q.men.filter(o => !o.dead).indexOf(m) < GAP.hands) { m.rest = s.rest * (.9 + rnd() * .3); m.act = .6; m.struck = true; m.bow = false; if (rnd() < GAP.torch) o.burn = 14; hitLogs(o, GAP.chop * (m.kind === 'knight' ? 1.4 : 1)); } }
          }
          else if (t && t.hew !== undefined && m.node < CELLS) {
            const v = m.side * .75, X = cx(t.t) - t.d[0] * 2.5 - t.d[1] * v, Y = cy(t.t) - t.d[1] * 2.5 + t.d[0] * v;
            if (t.tree ? !C.wood(plot(t.hew)) : kinds[t.hew] !== 'i' && !(t.road && kinds[t.hew] === 'y')) replan(q); else if (sub(m, X, Y) > 9 && m.node !== t.g) follow(m, field(t.g, true), dt, s.speed);
            else if ((m.x - cx(t.t)) * -t.d[0] + (m.y - cy(t.t)) * -t.d[1] > 3.7 || m.node !== t.g && field(t.g, true).dist[m.node] < 1e8 && sub(m, X, Y) > 2) { if (!steer(m, X, Y, dt, s.speed) && !(m.go > .1)) follow(m, field(t.g, true), dt, s.speed); }
            else { m.want = Math.atan2(t.d[1], t.d[0]); if (m.rest <= 0 && q.men.filter(o => !o.dead).indexOf(m) < FENCE.hands) { m.rest = s.rest * (.9 + rnd() * .3); m.act = .6; m.struck = true; m.bow = false; if (kinds[t.hew] === 'i' && rnd() < FENCE.torch && !alight.has(t.hew)) alight.set(t.hew, FENCE.fire); if (t.tree) chopAt(t.hew, m.kind === 'knight' ? 1.4 : 1); else hew(t.hew, (kinds[t.hew] === 'y' ? FENCE.pull : FENCE.chop) * (m.kind === 'knight' ? 1.4 : 1)); } }
          }
          else if (t && t.chop !== undefined && m.node < CELLS) {
            const X = cx(t.t) - t.d[0] * 2.7 - t.d[1] * m.side * .55, Y = cy(t.t) - t.d[1] * 2.7 + t.d[0] * m.side * .55, L = sub(m, X, Y);
            if (C.ruin(t.chop) || openGate(t.chop)) q.planAt = Math.min(q.planAt, clock); else if (L > 9 && m.node !== t.g) follow(m, field(t.g, true), dt, s.speed);
            else if ((m.x - cx(t.t)) * -t.d[0] + (m.y - cy(t.t)) * -t.d[1] > 3.9) steer(m, X, Y, dt, s.speed);
            else { m.want = Math.atan2(t.d[1], t.d[0]); if (m.rest <= 0 && q.men.filter(o => !o.dead).indexOf(m) < GATE.hands) { m.rest = s.rest * (.9 + rnd() * .3); m.act = .6; m.struck = true; m.bow = false; batter(t.chop, GATE.chop, BARS.chop); } }
          }
          else if (t && !t.go && m.node < CELLS) {
            const l = ladders.get(key(t.g, t.t)), near = m.node === t.g || l && sub(m, l.foot[0], l.foot[1]) < 3.2;
            if (t.wait) linger(m, t.g, t.t, dt, s.speed);
            else if (l) { if (near) useLadder(m, l, false, dt, s.speed); else follow(m, field(t.g, true), dt, s.speed); }
            else if (t.fetch && t.fetch.q !== q) { if (t.fetch.q || !gear.includes(t.fetch)) replan(q); else fetchIt(m, t.fetch, dt, s.speed); }
            else if (!q.ladder) replan(q);
            else if (!(near && sub(m, q.ladder.x, q.ladder.y) < 9) && trail(m, q.ladder, t.g, dt, s.speed)) { /* ждёт свою лестницу */ }
            else if (!near) follow(m, field(t.g, true), dt, s.speed);
            else if (m.bear === q.ladder) lean(q.ladder, t.g, t.t); else if (q.ladder.lead && sub(m, q.ladder.x, q.ladder.y) < 4) m.want = Math.atan2(t.d[1], t.d[0]);
          } else if (q.van && !q.van.shut && m.node < CELLS && !m.past && field(q.van.inn, true).dist[m.node] < 1e8) { if (sub(m, cx(q.van.inn), cy(q.van.inn)) < 3) m.past = true; else follow(m, field(q.van.inn, true), dt, s.speed * 1.15); }
          else if (f.dist[m.node] < 1e8) follow(m, f, dt, s.speed); else if (t && !t.go) follow(m, field(t.g, true), dt, s.speed);
        }
      } else {
        m.help = war && !m.march && alarm() && !m.q.royal && !shoots(m.kind) && !(m.node >= CELLS && isKeep(m.node));
        if (m.help) { const f = inKeep && !rides(m.kind) ? roofField(false) : flagField(legsOf(m)); if (f.dist[m.node] < 1e8) follow(m, f, dt, s.speed * 1.2); }
        else if (war && m.slot && !m.march) holdGap(m, dt, s.speed);
        else if (war && m.aid && !m.march && field(m.q.aid, legsOf(m)).dist[m.node] < 1e8) { if (m.perch) climbDown(m, s.speed); else if (m.node !== m.q.aid) follow(m, field(m.q.aid, legsOf(m)), dt, s.speed * 1.2); }
        else if (m.home[3] && m.node === m.home[2]) { if (m.perch === m.home) { m.march = false; m.want = m.out ?? (m.out = Math.atan2(...DIR[C.turn(plot(m.node))].slice().reverse())); } else if (m.perch) climbDown(m, s.speed); else perchAt(m, dt, s.speed); }
        else if (m.perch && m.node === m.home[2]) climbDown(m, s.speed);
        else if (m.node === m.home[2]) { if (m.march && sub(m, m.home[0], m.home[1]) < .5) m.march = false; if (sub(m, m.home[0], m.home[1]) > .15) steer(m, m.home[0], m.home[1], dt, s.speed); else m.want = m.out ?? (m.out = outward(m)); }
        else { const f = field(m.home[2], legsOf(m)); if (f.dist[m.node] < 1e8) follow(m, f, dt, s.speed); else m.march = false; }
      }
      if (!m.leg) m.z = floor(m);
    }
    for (const l of ladders.values()) { if (l.mix < 1) l.mix = Math.min(1, l.mix + dt * 1.4); if (l.ready < 1 && !l.hands && !l.fall && !l.over) l.ready = Math.max(0, l.ready - dt * .5); if (l.ready >= 1) l.over = false; }
    for (const l of ladders.values()) if (l.ready < 1 && l.hands && !l.fall && !(l.mix < 1)) { l.ready += dt * Math.min(l.hands, 4) / 4 / l.slow; if (l.ready >= 1) { l.ready = 1; ladderStamp++; } }
    for (const e of engines) runEngine(e, dt); if (war && engines.length > 1) untangle(dt); for (const e of trebs) runTreb(e, dt); if (war) shed(dt);
    runBridges(dt, war); if (war) { topple(dt); } if (war && (towerAt -= dt) < 0) { towerAt = .5; aimRoad(); holdTowers(); relieve(); } runPots(dt, war); runBows(dt, war); swing(dt);
    for (const a of stones) { a.t += dt; if (a.fire && a.t < a.T && rnd() < dt * 26) { const t = a.t / a.T; smoke(...[0, 1, 2].map(i => a.a[i] + (a.b[i] - a.a[i]) * t + (i > 1 ? a.bend * 4 * t * (1 - t) : 0)), 1.7); const p = puffs[puffs.length - 1]; p.pale = true; p.vz *= .4; p.life += 1; } if (a.t >= a.T && a.shell && a.c < 0) { a.done = true; if (war || result) impact(a); } else if (a.t >= a.T && a.r) { a.done = true; hear(a.e ? 'shield' : 'thud', a.b[0], a.b[1]); if (a.e) hurt(a.e, a.e.engine ? a.dmg * ROCK.engine / a.e.R.blade : a.dmg); dust(...a.b, 2, .45); } else if (a.t >= a.T) { a.done = true; dust(...a.b, 6, a.c < 0 ? 1.1 : 1.5); if (a.c >= 0 && war) crash(a); else if (war && !a.r) { const g = cellOf(a.b[0], a.b[1]); if (kinds[g] === 'g') split(plot(g)); } } } if (stones.length) stones = stones.filter(a => !a.done);
    for (const p of puffs) { p.t += dt; const k = Math.exp(-p.t * 2) * dt; p.x += p.vx * k * 2; p.y += p.vy * k * 2; p.z += p.vz * dt * .6; } if (puffs.length) puffs = puffs.filter(p => p.t < p.life);
    runFires(dt); if (war) runCourt(dt);
    press(dt); if (cross.length) for (const m of men) if (!m.dead && m.node < CELLS && open[m.node] === '3' && !m.sail && !m.leg) ford(m, dt * 2); if (lair) for (const m of men) if (!m.dead && m.node < CELLS && Math.abs(m.x - lair.x) < 18 && Math.abs(m.y - lair.y) < 18) tents(m);
    for (const a of arrows) { a.t += dt; if (!a.done && a.t >= a.T) { a.done = true; if (a.big) { if (war) pierce(a); a.e = a.big.e; } else if (!a.tar) { stickTo(a); hear('thud', a.b[0], a.b[1], a.e ? .8 : .5); } if (a.e && !a.big) hurt(a.e, a.e.roof ? a.dmg * DITCH.roof : a.dmg, true); } } if (arrows.length) arrows = arrows.filter(a => a.t < a.T + (a.e || a.tar ? 0 : 3));
    if (!war) return;
    if (clock > fearAt) { fearAt = clock + 1; fear(); }
    if (capturers && live[0].some(m => isKeep(m.node) && !(m.hide > 0))) capturers = 0;      // пока в башне жив хоть один защитник, флаг не снять
    capture = clamp(capture + (capturers ? dt / LAST.flag : -dt * .1), 0, 1);
    const foes = foot.length;      // без пехоты конница уходит
    if (capture >= 1) result = 'lost'; else if (column.length) { arrive(); if (foes <= RULES.few && clock - boutAt > 60 && column.every(o => o.cart)) column = []; } else if (bout < bouts) relay(hopeless()); else if (foes <= RULES.few && capture < .3 || clock - boutAt > 600) result = 'win'; else if (hopeless()) { result = 'win'; events.push({ rout: true }); } if (result) { streak(result === 'win'); if (engines.some(e => e.show && (!e.quit || e.dock > 0))) mind.shown = true; learn(result === 'win'); }
    if (result) endAt = clock; if (result === 'win') { raised = [0, 0, 0]; C.thaw(true); if (fate === 'bound') rescue(king); if (fate === 'dead') crown.out = ROYAL.out; else if (fate === 'away') crown.held = ransomOf(wave); else if (crown.out) crown.out--; spoils = plunder(); C.gather(); spoils.food.pay = Math.min(spoils.food.pay, C.gold + spoils.reward + spoils.loot); spoils.lord = spoilt; C.pay(spoils.food.pay - spoilt - spoils.reward - spoils.loot - spoils.food.sold - (prize ? prize.gold : 0)); const nurse = house('N') >= 0; let part = 0; healed = 0;      // лазарет поднимает часть павших, они возвращаются в свои отряды
      if (RULES.mortal) before = before.map((e, i) => { let n = men.filter(m => !m.team && !m.dead && m.q.no === i).length; if (nurse) { const dead = Math.max(0, (e[2] || RULES.men) - n); part += dead * COURT.heal; const back = Math.min(dead, Math.round(part)); part -= back; healed += back; n += back; } const xp = Math.min((e[3] || 0) + (squads.some(q => !q.team && q.no === i && q.busy) ? 1 : 0), TOP_XP); if (n && rankOf(xp) > rankOf(e[3] || 0)) raised[rankOf(xp)]++; return n ? [e[0], e[1], n, xp, Math.min(e[4] || 0, n), 0] : null; }).filter(Boolean); }
  }
  // кадры: пехота 0..863, конница с 864: у каждой стороны 9 кадров хода, потом 7 боя
  const LATE = { xbow: 1008, knight: 1168, heavy: 1328, king: 1648, banner: 1776, sly: 1976, lord: 2136 }, BOUND = 1904;      // новые войска в листе: на каждую сторону 16 кадров подряд (шаг 8, покой, удар 4, падение 3), потом по 4 кадра лестницы
  const walkOf = (team, kind, dir) => LATE[kind] ? LATE[kind] + dir * 16 : kind === 'horse' ? 864 + dir * 9 : ((team * 3 + KINDS.indexOf(kind)) * 8 + dir) * 9, actOf = (team, kind, dir) => LATE[kind] ? LATE[kind] + dir * 16 + 9 : kind === 'horse' ? 936 + dir * 7 : 432 + ((team * 3 + KINDS.indexOf(kind)) * 8 + dir) * 7;
  // павшие ложатся рядом, а не в одну кучу, и на стене не свисают за край
  function bury(m) {
    const up = m.z > groundZ(m.x, m.y) + 2.5, g = cellOf(m.x, m.y); if (g < 0) return [m.x, m.y]; const X = cx(g) + (up ? .5 : 0), Y = cy(g) + (up ? .5 : 0), o = planks.get(g), a = up ? .7 : o ? o.d[0] ? 1.8 : .7 : 1.9, b = up ? .7 : o ? o.d[1] ? 1.8 : .7 : 1.9, near = men.filter(e => e.grave && Math.abs(e.x - m.x) < 5 && Math.abs(e.y - m.y) < 5 && Math.abs(e.land - m.land) < 1.5);
    let best = null, far = -1; for (let i = 0; i < 14; i++) { const r = i ? .3 + i * .13 : 0, w = i * 2.4 + m.phase * 6, x = clamp(m.x + Math.cos(w) * r, X - a, X + a), y = clamp(m.y + Math.sin(w) * r, Y - b, Y + b), d = near.reduce((s, e) => Math.min(s, hyp(e.grave[0] - x, e.grave[1] - y)), 1); if (d > far + .05) { far = d; best = [x, y]; } if (d >= .9) break; }
    return best;
  }
  function pose(m, dt) {                  // какой кадр показать
    if (m.dead) { if (!m.grave) m.grave = bury(m); const G = m.grave, gx = G[0] - m.x, gy = G[1] - m.y, gl = hyp(gx, gy); if (gl > .02) { const k = Math.min(1, dt * 2.6 / gl); m.x += gx * k; m.y += gy * k; } const t = clock - m.dead; m.frame = actOf(m.team, m.look || m.kind, m.dir) + 4 + Math.min(2, Math.floor(t / .16)); if (m.z > m.land) m.z = Math.max(m.land, m.z - dt * 9); return; }
    // шаг и поворот по тому, как солдат на самом деле сдвинулся: в толкучке он стоит, а не мелькает
    const a = m.want ?? m.face, vx = (m.x - (m.px ?? m.x)) / dt, vy = (m.y - (m.py ?? m.y)) / dt, jump = hyp(vx, vy) > 14, e = Math.min(1, dt * 6), z = Math.min(1, dt * (m.act > 0 ? 14 : rides(m.kind) ? 9 : 6)); m.px = m.x; m.py = m.y;
    if (!jump) { m.vx = (m.vx || 0) + (vx - (m.vx || 0)) * e; m.vy = (m.vy || 0) + (vy - (m.vy || 0)) * e; } if (rides(m.kind)) m.trot = (m.trot || 0) + (m.go - (m.trot || 0)) * Math.min(1, dt * 7); const pace = rides(m.kind) ? m.trot : hyp(m.vx || 0, m.vy || 0); m.walks = pace > (m.walks ? .25 : .5);
    m.hx = (m.hx ?? Math.cos(a)) + (Math.cos(a) - (m.hx ?? Math.cos(a))) * z; m.hy = (m.hy ?? Math.sin(a)) + (Math.sin(a) - (m.hy ?? Math.sin(a))) * z;
    let w = hyp(m.hx, m.hy) > .4 ? Math.atan2(m.hy, m.hx) : m.face, q = w / (Math.PI / 4), off = ((q - m.dir + 4) % 8 + 8) % 8 - 4; if (m.spin > 0) m.spin -= dt; if (Math.abs(off) > .72 && (Math.abs(off) > 1.6 || !(m.spin > 0))) { m.dir = ((Math.round(q)) % 8 + 8) % 8; m.spin = .3; } m.face = w;      // на соседнюю сторону поворачивает с запасом и не чаще раза в .3 с: в толкучке рисунок не мелькает
    if (m.down > 0) { m.frame = actOf(m.team, m.look || m.kind, m.dir) + (m.down > .5 ? 6 : 4); return; }
    const kind = KINDS.indexOf(m.kind), base = m.bound ? BOUND + m.dir * 9 : walkOf(m.team, m.look || m.kind, m.dir); if (rides(m.kind)) { m.pace = m.go; if (m.swing > 0) m.swing -= dt; }
    if ((m.leg && m.leg.lad || m.cling && m.cling.steep) && m.team) { const K = m.look === 'sly' ? 'sly' : m.kind; m.phase = (m.phase + dt * 1.1) % 1; m.frame = (LATE[K] ? LATE[K] + 128 + m.dir * 4 : 768 + (kind * 8 + m.dir) * 4) + Math.floor(m.phase * 4); }
    else if (m.act > 0) m.frame = actOf(m.team, m.look || m.kind, m.dir) + (m.bow ? m.act > .7 ? m.kind === 'xbow' ? 1 : 0 : m.act > .32 ? 1 : m.act > .15 ? 2 : 3 : m.act > .45 ? 0 : m.act > .32 ? 1 : m.act > .12 ? 2 : 3);
    else if (m.swing > .1) m.frame = actOf(m.team, m.look || m.kind, m.dir) + (m.swing > .25 ? 1 : 2);
    else if (m.walks && !(m.sail && !m.sail.t)) { m.phase = (m.phase + pace * dt / (rides(m.kind) ? 4.6 : 1.42)) % 1; m.frame = base + Math.floor(m.phase * 8); m.still = 0; }
    else if ((m.still = (m.still || 0) + dt) > .12 || !rides(m.kind)) m.frame = m.cock > .8 && !m.leg && !(m.foe && !m.foe.dead) ? base + 9 : base + 8;      // арбалетчик упирает арбалет в землю и взводит
  }
  let skip = 0, foot = [], throng = [], yard = [], towerAt = 0;
  // ---- крестьяне на полях: до боя работают, с началом боя бегут в замок. Только видны, на бой не влияют
  // most: сколько всего, each: на поле; frame: первый их кадр в листе солдат
  const FOLK = { most: 24, each: 3, frame: 1456, run: 3.1, walk: 1.2 }; let folk = [], folkAt = 0;
  function runFolk(dt) {
    if (mode === 'peace' && (folkAt -= dt) < 0) {
      folkAt = .5; folk = folk.filter(p => !p.run && C.cells[p.c] === 'F' && !C.ruin(p.c));
      C.cells.forEach((k, c) => { if (k !== 'F' || C.ruin(c)) return; for (let i = folk.filter(p => p.c === c).length; i < FOLK.each && folk.length < FOLK.most; i++) { const p = { c, prop: true, team: 0, who: (i + c) % 3 ? 0 : 1, dir: Math.floor(rnd() * 8), phase: rnd(), t: rnd() * 9, size: 1, tone: 1, lit: 1, go: null, gone: false }; [p.x, p.y] = patch(c); folk.push(p); } });
    }
    for (const p of folk) if (!p.gone) {
      if (mode === 'battle' && !p.run) { p.run = true; p.node = cellOf(p.x, p.y); p.path = field(keep, false); if (!(p.path.dist[p.node] < 1e8)) { p.gone = true; continue; } p.go = null; }
      if (p.run && !p.go) { const n = p.path.next[p.node]; if (n < 0 || n >= CELLS || 'wgstK'.includes(kinds[p.node])) { p.gone = true; continue; } p.node = n; p.go = [cx(n) + (rnd() - .5) * 1.6, cy(n) + (rnd() - .5) * 1.6]; if (bridged(n) || kinds[n] === 'g') p.go = [cx(n), cy(n)]; }
      if (!p.run && !p.go && (p.t -= dt) < 0) { p.t = 6 + rnd() * 9; p.go = patch(p.c); }
      if (p.go) { const x = p.go[0] - p.x, y = p.go[1] - p.y, L = hyp(x, y), v = p.run ? FOLK.run : FOLK.walk, k = Math.min(1, v * dt / (L || 1)); p.x += x * k; p.y += y * k; if (L > .05) p.dir = (Math.round(Math.atan2(y, x) / (Math.PI / 4)) + 8) % 8; p.phase = (p.phase + v * dt / 1.35) % 1; p.frame = FOLK.frame + p.who * 96 + p.dir * 12 + Math.floor(p.phase * 8); if (L < .15) p.go = null; }
      else if (!p.run) { p.phase = (p.phase + dt / 1.9) % 1; const f = p.phase; p.frame = FOLK.frame + p.who * 96 + p.dir * 12 + 8 + (f < .3 ? 0 : f < .5 ? 1 : f < .62 ? 2 : 3); }
      p.z = groundZ(p.x, p.y) + .02; if ((p.look = (p.look || 0) - dt) < 0) { p.look = .4; p.lit = +dark(p.x, p.y, p.z); }
    }
  }
  const patch = c => [cx(own(c)) + 4 + (rnd() - .5) * 8.5, cy(own(c)) + 4 + (rnd() - .5) * 8.5];
  function tick(dt) {
    runFolk(dt); step1(dt); skip++; for (const e of engines) crewOf(e); for (const e of trebs) crewOf(e);
    men.forEach((m, i) => { pose(m, dt); if ((i + skip) % 8 === 0) m.sun = dark(m.x, m.y, m.z); m.lit += ((m.sun ?? 1) - m.lit) * Math.min(1, dt * 6); });
  }
  // бой целиком: игру свернули, и телефон может её закрыть. Новую переменную боя дописывать в обе строки, пути и другие запасы считаются заново
  const pack = () => ({ spoils, sold, mind, armies, scheme, prize, bout, bouts, boutAt, waves_, column, brought, stripped, spoil_, spoilt, witAt, turnAt, recoilAt, nookAt, fell, turned, sides, shy, fought, wave, forged, hole, oak, entry, inAt, doorAt, atDoor, queue, rubble, woods, alight, wickets, wickAt, gaps, gapAt, engines, stones, puffs, events, heard, squads, men, ladders, arrows, mode, clock, capture, capturers, result, stamp, endAt, kinds, tops, keep, doors, bridges, planks, gear, held, ladderStamp, inKeep, crown, king, gloom, fate, royalAt, kept, call, walls, taken2, berths, boats, hail, road, track, locked, felling, crumble, bows, trebs, steep, decks, watchAt, lair, grief, ledge, freed, raised, before, turning, fearAt, forts, fortAt, sought, vacant, idle, embers, raiders, blaze, healed, torch, fires, pots, dread, dreadAt, dreadKey, dreadNo, rows, aidAt, court, weakAt, routAt, aloneAt, stillAt, stillKey, skip, foot, throng, yard, towerAt, folk, folkAt, sets: { unbarred, trunk, claims, arson, again, leaves } });
  const unpack = o => { ({ spoils, sold, mind, armies, scheme, prize, bout, bouts, boutAt, waves_, column, brought, stripped, spoil_, spoilt, witAt, turnAt, recoilAt, nookAt, fell, turned, sides, shy, fought, wave, forged, hole, oak, entry, inAt, doorAt, atDoor, queue, rubble, woods, alight, wickets, wickAt, gaps, gapAt, engines, stones, puffs, events, heard, squads, men, ladders, arrows, mode, clock, capture, capturers, result, stamp, endAt, kinds, tops, keep, doors, bridges, planks, gear, held, ladderStamp, inKeep, crown, king, gloom, fate, royalAt, kept, call, walls, taken2, berths, boats, hail, road, track, locked, felling, crumble, bows, trebs, steep, decks, watchAt, lair, grief, ledge, freed, raised, before, turning, fearAt, forts, fortAt, sought, vacant, idle, embers, raiders, blaze, healed, torch, fires, pots, dread, dreadAt, dreadKey, dreadNo, rows, aidAt, court, weakAt, routAt, aloneAt, stillAt, stillKey, skip, foot, throng, yard, towerAt, folk, folkAt } = o); const to = { unbarred, trunk, claims, arson, again, leaves }; for (const k in to) { to[k].clear(); for (const e of o.sets[k]) to[k] instanceof Map ? to[k].set(...e) : to[k].add(e); } fields.clear(); roadsAt = ''; roadsOf = null; toGoal = null; goalStamp = -1; ladderStamp++; };
  return {
    pack, unpack, ROYAL, CRY, bold, loud, get kept() { return kept; }, get call() { return call; }, get king() { return king; }, get fate() { return fate; }, get gloom() { return gloom; }, ransom, throne, royal, get crown() { return crown; }, set crown(v) { const n = (x, a, b) => clamp(Math.round(x) || 0, a, b); crown = { cell: v && v[0] >= 0 ? n(v[0], 0, ALL - 1) : -1, out: v ? n(v[1], 0, 9) : 0, held: v ? n(v[2], 0, 1e5) : 0 }; }, saveCrown: () => [crown.cell, crown.out, crown.held],
    COURT, NEED, house, barred: barred_, waiting, supply, get debt() { return RULES.mortal && before ? before.reduce((s, e) => s + (barred_(KINDS[e[0]]) ? 0 : supply(KINDS[e[0]], RULES.men - (e[2] || RULES.men))), 0) : 0; }, get healed() { return healed; }, get blaze() { return blaze; }, get forged() { return forged; }, fresh: k => squads.some(q => !q.team && q.fresh === k),
    get lair() { return lair; }, COURT_, lordly, flagF: () => flagField(true), porch, get doorsAt() { return doors; }, porchF: porchField, roofF: () => roofField(true), RULES, RAID, fee, bill, FROM, threat, get embers() { return embers; }, get alight() { return alight; }, FENCE, HOARD, BARS, get folk() { return folk.filter(p => !p.gone && p.frame); }, KINDS, rides, walkOf, tick, survey, flood, hire, dismiss, letGo, revive, goneAt, saveGone, loadGone, get gone() { return freed; }, short, refill, resettle, at: c => squads.find(q => !q.team && q.men.some(m => !m.dead) && q.spots.some(p => p[2] % CELLS === own(c))), preview, places, send, busy, save, load, peace, begin, camp,
    init(land, gz, shade) { groundZ = gz; dark = shade; climb = land.climb || .6; C.init(land, gz); const g = land.go; W = g.w; H = g.h; OX = g.x; OY = g.y; sides = {}; for (const e of land.entries || []) sides[e.id] = e; cross = land.cross || []; rimAt = land.rim || []; moor(land.landings); marsh = land.marsh || ''; CELLS = W * H; open = [...g.map].map((k, n) => { const q = k === '3' && spanAt(cx(n), cy(n), 0); return q && Math.abs(q.e) > q.q.half + 2 ? '1' : k; }).join('');      // клетки сбоку от настила не дорога: с них стаскивает на мост, и по ним без конца ходили туда-сюда
      rails.clear(); for (let n = 0; n < CELLS; n++) if (open[n] === '3') for (const d of AROUND) { const b = near(n, d), s = b >= 0 && spanAt((cx(n) + cx(b)) / 2, (cy(n) + cy(b)) / 2, -1.5); if (s && Math.abs(s.e) > s.q.half) rails.add(n * CELLS + b).add(b * CELLS + n); }
      slow = [...open].map((_, n) => { const x = cx(n), y = cy(n); return clamp(Math.max(Math.abs(gz(x + 2, y) - gz(x - 2, y)), Math.abs(gz(x, y + 2) - gz(x, y - 2))) * .25, 0, 1.5); }); survey(); },
    wound: (m, d) => hurt(m, d), grab: (k, m) => seize(k, m), crash: c => smash(c, 1e4), WAVES, force, reward, feed, LOOT, get sold() { return sold; }, get spoils() { return spoils; }, get prize() { return prize; }, LETTER, RANK, FEAR, get raised() { return raised; }, get fought() { return fought; }, set fought(n) { fought = n; }, get wave() { return wave; }, set wave(n) { wave = n; }, army, PLANS, get scheme() { return scheme; }, get mind() { return mind; }, set mind(m) { mind = fresh(); if (m && typeof m === 'object') { for (const p in PLANS) if (m.w && m.w[p] > 0) mind.w[p] = clamp(+m.w[p], .15, 3); if (PLANS[m.last]) mind.last = m.last; if (PLANS[m.now] || m.now === '') { mind.now = m.now; mind.key = +m.key || 0; } mind.flop = !!m.flop; mind.run = Math.max(0, Math.floor(+m.run) || 0); mind.shown = !!m.shown; } },
    get squads() { return squads; }, get men() { return men; }, get ladders() { return ladders; }, get arrows() { return arrows; },
    get mode() { return mode; }, get result() { return result; }, get since() { return result ? clock - endAt : 0; }, get clock() { return clock; }, get capture() { return capture; }, get stand() { return { door: entry ? 1 : 1 - oak, entry, inside: inKeep, now: alarm() }; },
    get ledge() { return ledge; }, get raid() { return { n: bout, of: bouts, coming: column.length }; }, RAIDS, raidsOf,
    count: team => men.reduce((s, m) => s + (m.team === team && !m.dead), 0),
    get cells() { return CELLS; }, topAt: n => (TOP[kinds[n % CELLS]] || 0) + rise(n % CELLS), topZ, zb,
    plotOf: plot, own, cellOf, inGrid: g => plot(g) >= 0, get engines() { return engines; }, get ropes() { const l = []; for (const q of squads) if (q.sly) for (const w of q.sly.ropes) if (!w.gone) l.push(w); return l; }, SLY, crags, FORT, get forts() { return forts; }, get boats() { return boats; }, get berths() { return berths; }, get bridges() { return bridges; }, get planks() { return planks; }, get gear() { return gear; }, get gaps() { return gaps; }, get wickets() { return wickets; }, digs: digSpots, docks, aimBelfry, firstSnag, cleared, lane, gzz: (x, y) => groundZ(x, y), perilOf: g => peril()[g], get decks() { return decks; }, GAP, get road() { return road; }, get track() { return track; }, get felling() { return felling; }, get locked() { return locked; }, get boards() { return gear.filter(o => o.kind === 'board'); }, rungs, ends, cx, cy, get stones() { return stones; }, get pots() { return pots; }, get bows() { return bows; }, get trebs() { return trebs; }, outward, get leaves() { return leaves; }, get puffs() { return puffs; }, get fires() { return fires; }, news() { const e = events; events = []; return e; }, heard() { const h = heard; heard = []; return h; },
    stairAt: (c, a, b) => { const g = own(c); if (kinds[g] !== 's') return null; const d = DIR[C.turn(c)], u = (a - cx(g)) * d[0] + (b - cy(g)) * d[1]; const h = stairTop(near(g, d)); return zb(near(g, d)) + clamp(slope(u, h), 0, h); }, stairDir: c => DIR[C.turn(c)], topOf: c => { const k = C.cells[c]; return C.ruin(c) ? 1 : (TOP[k] || 0) + (C.high(c) ? HIGH.rise : 0); }
  };
})();
