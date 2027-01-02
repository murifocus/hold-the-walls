'use strict';
// Замок по клеткам: что где стоит, сколько стоит, какую картинку рисовать. Без графики.
const Castle = (() => {
  const N = 54, H = 54, CELL = 4, X0 = -114, Y0 = -104, ALL = N * H;      // сетка накрывает всю картинку: 54 на 54 клетки по 4 метра, углы за её краем закрыты
  const STEP = 2;                                          // стены соседних клеток соединяются, если перепад высоты не больше
  // насколько неровной может быть земля под постройкой, в метрах
  const ROUGH = { w: 3, t: 3, g: 1.8, s: 1.8, m: 1.6, i: 3, y: 2.6, K: 3.2, q: 1.8, C: 2.4, L: 2.4, F: 1.9, Z: 2.8, A: 1.8, N: 2.8, V: 2.8, J: 2.8, O: 2.8, Ж: 2.6 };
  const GATE_R = 11; let entries = [];                     // дороги, по которым приходит враг: у самого края карты строить нельзя
  const WALL_H = 5.2, HIGH_H = 8.2, KEEP_H = 12.6;
  const START_GOLD = 800;
  // прочность, доля цены за полный ремонт обломков, награда за победу: пробные числа
  const HP = { w: 675, g: 420, t: 675, m: 100, i: 30, y: 40, C: 100, L: 100, F: 100, Z: 130, A: 100, N: 180, V: 100, J: 180, O: 100, Ж: 140 }, REPAIR = .5, REWARD = 180;
  // у рва прочность наоборот: сколько хвороста и земли надо, чтобы его засыпать; «обломки» рва это насыпь, починка это расчистка
  // у ворот отдельно деревянные створки: LEAF их прочность, LEAF_FIX цена новых. Урон створок лежит в дробной части hurt, тысячными долями
  const LEAF = 80, LEAF_FIX = 8;
  // навес на стене и решётка в воротах держатся на своей постройке: FIT_HP их прочность, FIT_FIX доля цены за починку сломанного
  const FIT_HP = { w: 90, g: 105 }, FIT_FIX = .5;
  const WHIM = { high: 1, door: 2, talus: 4 }, TOUGH = .7;     // что добавлено к стене или башне, хранится в turns: у них нет поворота. TOUGH: какая доля удара достаётся высокой стене
  const RAZE = .25;                                        // плата за снос того, что пережило бой, доля цены постройки
  const DIR = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const KINDS = texts({
    w: { name: 'Стена', price: 10, line: true, hint: 'Ведите стену по клеткам' },
    g: { name: 'Ворота', price: 40, hint: 'Нажмите на клетку. Ещё раз по воротам: повернуть' },
    t: { name: 'Башня', price: 50, hint: 'Нажмите на клетку. Лучники с башни бьют дальше и вдоль соседних стен' },
    m: { name: 'Ров', price: 8, line: true, hint: 'Ведите ров по клеткам. Узкий враг перейдёт по мостику, широкий ему придётся засыпать. На голом камне ров не выкопать' },
    i: { name: 'Частокол', price: 5, line: true, hint: 'Ведите по клеткам. Не пройдёт никто, ваши тоже: оставьте проход. Враг его рубит и жжёт' },
    y: { name: 'Колья', price: 3, line: true, hint: 'Ведите по клеткам. Конница и машины не пройдут, пешие продираются медленно' },
    h: { name: 'Галерея', price: 8, line: true, hint: 'Ведите по стене. Навес бережёт от стрел, камни из него падают прямо под стену. Горит. Ещё раз по навесу: на другую сторону' },
    r: { name: 'Решётка', price: 25, hint: 'Нажмите на ворота. Створки выбиты, а она ещё держит, и сквозь неё стреляют. Своих пропускает сама' },
    u: { name: 'Высокая', price: 25, line: true, hint: 'Ведите по клеткам или по готовой стене, она вырастет. С неё стреляют через головы стоящих на внешней стене' },
    d: { name: 'Калитка', price: 20, hint: 'Нажмите на прямой участок стены. Пехота выходит через неё в тыл врагу. Враг замечает калитку только вблизи и может её выломать' },
    e: { name: 'Скос', price: 8, line: true, hint: 'Ведите по стенам и башням. Таран бьёт вдвое слабее, лестницу ставить труднее, подкоп идёт медленнее' },
    p: { name: 'Котёл', price: 30, hint: 'Нажмите на стену или ворота. Смолу солдаты рядом выльют сами, когда внизу толпа или таран' },
    b: { name: 'Арбалет', price: 70, hint: 'Нажмите на башню или на стену. Стреляет сам далеко и редко, рядом нужны двое солдат. С башни бьёт дальше' },
    q: { name: 'Требушет', price: 120, hint: 'Нажмите на свободное место 2 на 2 клетки. Бьёт через стены по машинам врага, камнем и огнём, но не ближе 28 метров' },
    C: { name: 'Каменоломня', price: 60, hint: 'Нажмите на место у скалы, 2 на 2 клетки. После каждой победы даёт 100 камня: он идёт на починку и стройку вместо золота, лишний продаётся. Кузнице даёт руду. Можно ставить несколько' },
    L: { name: 'Лесорубка', price: 50, hint: 'Нажмите на место у леса, 2 на 2 клетки. После каждой победы даёт 60 дерева: оно идёт на починку и стройку вместо золота, лишнее продаётся. Лес рядом понемногу расчищают сами. Можно ставить несколько. Сразу можно вырубить 5 клеток леса, после каждой победы ещё 5' },
    a: { name: 'Вырубка', price: 2, line: true, hint: 'Проведите по лесу. Место сразу свободно, до боя вырубку можно отменить' },
    F: { name: 'Поле', price: 30, hint: 'Нажмите на ровную землю без камня, 3 на 3 клетки. Кормит 5 отрядов, с мельницей 7. Если еды не хватило, после победы за каждый лишний отряд платят 20 золота. Можно ставить несколько' },
    Z: { name: 'Кузница', price: 150, hint: 'Две клетки. Ещё раз по разметке: повернуть. В бою всё войско бьёт сильнее и живёт дольше на 6%, с целой каменоломней на 12%, ещё и с мельницей на 18%. После первого отбитого боя пополнять отряды дешевле на 40%. Нужна одна' },
    A: { name: 'Колодец', price: 40, hint: 'Одна клетка. Солдаты рядом сами тушат пожары не дальше 28 метров от колодца. Нужен один' },
    N: { name: 'Часовня', price: 120, hint: 'Часовня с лазаретом, две клетки. Ещё раз по разметке: повернуть. После победы треть павших возвращается в строй бесплатно, если часовня уцелела. Нужна одна' },
    V: { name: 'Амбар', price: 80, hint: 'Две клетки. Ещё раз по разметке: повернуть. Запас еды ещё на 6 отрядов. Нужен один' },
    J: { name: 'Казарма', price: 100, hint: 'Две клетки. Ещё раз по разметке: повернуть. Без неё не нанять рыцарей и арбалетчиков. Новая пехота и стрелки приходят уже бывалыми. Нужна одна' },
    O: { name: 'Конюшня', price: 90, hint: 'Две клетки. Ещё раз по разметке: повернуть. Без неё не нанять конницу. Всадники приходят уже бывалыми, а после первого отбитого боя стоят дешевле. Нужна одна' },
    Ж: { name: 'Мельница', price: 120, hint: 'Нажмите на берег реки, две клетки. С ней каждое поле кормит 7 отрядов вместо 5, а кузница прибавляет войску ещё 6%' },
    s: { name: 'Лестница', price: 10, hint: 'Нажмите на клетку рядом со стеной' },
    K: { name: 'С флагом', price: 0, hint: 'Башня с флагом. Нажмите на место для неё, она займёт 2 на 2 клетки' }
  });
  // хозяйство. После победы каждая целая каменоломня даёт stone камня, лесорубка wood дерева: они идут на работы вместо золота, единица за монету. sell: почём за единицу берут излишки,
  // market: больше этого за бой ни за камень, ни за дерево не выручить. Еда считается в отрядах: store кормит сам замок, ration поле, milled поле с мельницей, barn прибавляет амбар;
  // meal: сколько золота стоит прокормить лишний отряд, spare: почём уходит лишняя еда, feast: и не больше этого за бой
  // near: не дальше стольких метров от скалы или леса, clear: сколько клеток леса рубят за волну, far: как далеко от лесорубки
  // axe: сколько клеток леса можно вырубить за волну на каждую лесорубку
  const FARM = { stone: 100, wood: 60, sell: .5, market: 60, store: 8, ration: 5, milled: 7, barn: 6, meal: 20, spare: 6, feast: 40, near: 12, clear: 6, far: 34, axe: 5 };
  let stock = { C: 0, L: 0 };              // камень и дерево, которые дала последняя победа
  // постройки двора, каждая одна. LONG: те, что лежат на двух клетках, turns: 0 вдоль x, 1 вдоль y; HUTS: всё, что враг жжёт; ARMS: насколько кузница удешевляет пополнение
  const YARD = 'ZANVJOЖ', LONG = 'ZNVJOЖ', HUTS = 'CLF' + YARD, ARMS = .4;
  const SIZE = { K: 2, C: 2, L: 2, F: 3, A: 1, Z: 1, N: 1, V: 1, J: 1, O: 1, Ж: 1 }, BIG = 'KCLF' + LONG, SMALL = BIG.toLowerCase(), low1 = k => k.toLowerCase();      // большие постройки: угол записан заглавной буквой, остальные клетки строчной
  const at = (i, j) => j * N + i, inside = (i, j) => i >= 0 && j >= 0 && i < N && j < H;
  let cells = Array(ALL).fill('.'), turns = Array(ALL).fill(0), gold = START_GOLD;
  // земля в каждой клетке: level средняя высота до целого метра, low и high крайние, shut: лес, вода или обрыв
  let level = Array(ALL).fill(0), low = level, high = level, mean = level, shut = Array(ALL).fill(false), ford = [], veil = Array(ALL).fill(false);
  // rim: полоса у края карты, RIM метров, это три клетки. Строить там нельзя: край экрана не стена, враг всегда может обойти. Края карты: |r| и |d| по осям экрана
  const RIM = 12, EDGE_R = 79, EDGE_D = 69.5, rim = Array.from({ length: ALL }, (_, c) => { const x = X0 + (c % N + .5) * CELL, y = Y0 + (Math.floor(c / N) + .5) * CELL; return Math.abs((x - y) * Math.SQRT1_2 + 7.07) > EDGE_R - RIM || Math.abs((x + y) * Math.SQRT1_2 + .8) > EDGE_D - RIM; });
  // лес: какие деревья растут в клетке; felled: клетки, где его уже вырубили; rock: клетки со скалой
  let crag = false, trees = Array.from({ length: ALL }, () => []), felled = Array(ALL).fill(0), rock = '', stony = '', axed = new Map();      // axed: вырублено за золото после последней победы, клетка -> сколько заплачено
  const wood = c => trees[c].length > 0 && !felled[c];
  function init(land, gz) {
    trees = Array.from({ length: ALL }, () => []); rock = land.rock || ''; stony = land.hard || ''; crag = !!land.crag; ground = gz; banks = new Map(); entries = land.entries || []; sheets = land.sheets || { farm: [], tree: [], stump: [] };
    for (const [x, y, v] of land.trees || []) { const i = Math.floor((x - X0) / CELL), j = Math.floor((y - Y0) / CELL); if (i >= 0 && j >= 0 && i < N && j < H) trees[j * N + i].push({ x, y, v, z: gz(x, y) }); }
    level = []; low = []; high = []; mean = []; shut = []; ford = [];
    for (let c = 0; c < ALL; c++) {
      const x = X0 + c % N * CELL, y = Y0 + Math.floor(c / N) * CELL; let a = 1e9, b = -1e9, m = 0;
      for (let v = 0; v < 5; v++) for (let u = 0; u < 5; u++) { const z = gz(x + u, y + v); a = Math.min(a, z); b = Math.max(b, z); m += z / 25; }
      low.push(a); high.push(b); mean.push(m); level.push(Math.round(m)); shut.push(land.go.map[c] !== '0' && land.go.map[c] !== '3'); ford.push(land.go.map[c] === '3');
    }
    veiled(gz);
  }
  // veil: клетку не видно, её закрывает скала. Луч взгляда идёт от земли к игроку и выше: d уменьшается на COS / SIN на каждый метр высоты
  const LOOK = Math.cos(38 * Math.PI / 180) / Math.sin(38 * Math.PI / 180) * Math.SQRT1_2;
  const covered = (x, y, z, gz) => { for (let t = .6; t < 14; t += .4) if (gz(x - t * LOOK, y - t * LOOK) > z + t + .15) return true; return false; };
  function veiled(gz) { for (let c = 0; c < ALL; c++) { let n = 0; if (!shut[c]) for (let v = 0; v < 3; v++) for (let u = 0; u < 3; u++) { const x = X0 + c % N * CELL + .8 + u * 1.2, y = Y0 + Math.floor(c / N) * CELL + .8 + v * 1.2; if (covered(x, y, gz(x, y), gz)) n++; } veil[c] = n > 5; } }
  const block = (c, n) => { const o = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (c % N + i < N && c + i + j * N < ALL) o.push(c + i + j * N); return o; }, four = c => block(c, 2), area = (c, k, d = 0) => k !== '.' && LONG.includes(k) ? (d ? Math.floor(c / N) < H - 1 : c % N < N - 1) ? [c, c + (d ? N : 1)] : [c] : SIZE[k] ? block(c, SIZE[k]) : [c];
  const mid = c => [X0 + (c % N + .5) * CELL, Y0 + (Math.floor(c / N) + .5) * CELL], camp = c => { const [x, y] = mid(c); return entries.some(e => Math.hypot(e.x - x, e.y - y) < GATE_R); };
  const beside = (c, k, test) => { const [x, y] = mid(c), e = (SIZE[k] - 1) * CELL / 2; const i0 = c % N, j0 = Math.floor(c / N); for (let j = j0 - 3; j < j0 + 6; j++) for (let i = i0 - 3; i < i0 + 6; i++) if (inside(i, j) && test(at(i, j))) { const [a, b] = mid(at(i, j)); if (Math.hypot(a - x - e, b - y - e) < FARM.near) return true; } return false; };
  // мельница: где стоит колесо. s: сторона реки (0 +x, 1 +y, 2 -x, 3 -y), t: сколько метров от стены до колеса; сперва стороны, где колесо видно
  const WL = -.45, MILL_T = [4.4, 7]; let ground = null, banks = new Map();
  function shore(c, d) {
    const key = c * 2 + (d ? 1 : 0); if (banks.has(key)) return banks.get(key); let out = null; const x = X0 + c % N * CELL + (d ? 2 : 4), y = Y0 + Math.floor(c / N) * CELL + (d ? 4 : 2), l = area(c, 'Ж', d), b = baseOf(c, 'Ж', d);
    if (ground && l.length === 2 && b >= 0 && b <= 1.7) for (const s of d ? [2, 0] : [3, 1]) for (let n = 0; n < 2 && !out; n++) { const [p, q] = DIR[s]; let ok = true; for (let t = MILL_T[n] - 1.2; ok && t < MILL_T[n] + 1.3; t += .6) for (const e of [-1.6, 0, 1.6]) if (ground(x + p * (2 + t) - q * e, y + q * (2 + t) + p * e) > WL) ok = false; if (ok) out = { s, n, x: x + p * (2 + MILL_T[n]), y: y + q * (2 + MILL_T[n]) }; }
    banks.set(key, out); return out;
  }
  // угол постройки k, если нажать на клетку c; fitsAt: можно ли её там поставить
  const rootFor = (c, k) => { const n = SIZE[k] || 1, o = n > 2 ? 1 : 0; return at(Math.max(0, Math.min(c % N - o, N - n)), Math.max(0, Math.min(Math.floor(c / N) - o, H - n))); };
  const fitsAt = (c, k) => k && LONG.includes(k) ? lay(c, k).length > 0 : !site(rootFor(c, k), k);
  // как длинная постройка может лечь, если нажать на клетку c: угол и поворот
  const lay = (c, k) => { const i = c % N, j = Math.floor(c / N); return [[i, j, 0], [i, j, 1], [i - 1, j, 0], [i, j - 1, 1]].filter(([a, b, d]) => inside(a, b) && !site(at(a, b), k, d) && area(at(a, b), k, d).every(q => free(q % N, Math.floor(q / N)))); };
  // почему в клетке нельзя строить; null: можно
  function site(c, k, d = 0) {
    const list = k === 'q' ? four(c) : area(c, k, d); if (list.length < (k === 'q' ? 4 : k && LONG.includes(k) ? 2 : (SIZE[k] || 1) ** 2)) return T('Здесь край карты');
    if (list.some(q => shut[q])) return T('Здесь вода, обрыв или край карты'); if (list.some(q => ford[q])) return T('Здесь переправа, она нужна всем');
    if (list.some(q => rim[q])) return T('У самого края карты строить нельзя: там враг всегда может обойти');
    if (list.some(q => veil[q])) return T('Это место спрятано за скалой, его отсюда не видно');
    if (list.some(wood)) return T('Здесь лес. Его можно вырубить: «Двор», «Вырубка»');
    if (list.some(camp)) return T('По этой дороге приходит враг, стройте чуть дальше от края карты');
    if (k && Math.max(...list.map(q => high[q])) - Math.min(...list.map(q => low[q])) > ROUGH[k]) return k === 'w' || k === 't' ? T('Здесь слишком круто') : T('Здесь слишком круто, нужно место ровнее');
    if (k === 'm' && stony[c] === '1' && fixed.cells[c] !== 'm') return T('Здесь голый камень, ров не выкопать. Стены и башни ставить можно');
    if (k === 'F' && fixed.cells[c] !== 'F' && list.some(q => stony[q] === '1')) return T('Здесь камень, на нём ничего не вырастет. Полю нужна земля');
    if (k === 'Ж' && !shore(c, d)) return T('Мельнице нужен берег реки: колесо стоит в воде');
    if (k === 'C' && !beside(c, k, q => rock[q] === '1')) return T('Каменоломне нужна скала рядом'); if (k === 'L' && !beside(c, k, wood)) return T('Лесорубке нужен лес рядом');
    return null;
  }
  // угол большой постройки, под которой лежит клетка
  const rootOf = (c, list = cells) => { const k = list[c].toUpperCase(), n = SIZE[k]; if (SMALL.includes(list[c]) && LONG.includes(k)) { const a = list.indexOf(k); return a < 0 ? c : a; } if (!n || !(list[c] === k || SMALL.includes(list[c]))) return c; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = c - i - j * N; if (a >= 0 && c % N >= i && list[a] === k) return a; } return c; };
  const sums = (c, k, d) => { const l = area(c, k, d); return l.reduce((s, q) => s + mean[q] / l.length, 0); };
  // высота, на которой стоит постройка k; лестница стоит вровень со своей стеной
  function baseOf(c, k, d) {
    if (k === 'K') return Math.round(sums(c, k)); if (k === 'F') return Math.round(sums(c, k) * 8) / 8; if (SIZE[k]) return Math.round((sums(c, k, d) - .15) * 8) / 8;
    if (k === 's') { const i = c % N + DIR[d][0], j = Math.floor(c / N) + DIR[d][1]; if (inside(i, j) && Math.abs(level[at(i, j)] - level[c]) <= 1) return level[at(i, j)]; }
    return level[c];
  }
  const base = c => { const k = cells[c]; return k !== '.' && BIG.includes(k.toUpperCase()) && k !== 'w' ? baseOf(rootOf(c), k.toUpperCase(), turns[c]) : baseOf(c, k, turns[c]); };
  // Бой фиксирует замок: fixed это то, что стояло после последней победы. Всё, что сделано потом, это работы,
  // и золото считается по разнице между fixed и тем, что есть сейчас. Поэтому любую работу можно отменить.
  const blank = () => ({ cells: Array(ALL).fill('.'), turns: Array(ALL).fill(0), hurt: Array(ALL).fill(0), pots: Array(ALL).fill(0), fits: Array(ALL).fill(0) });
  let fixed = blank();
  let hurt = Array(ALL).fill(0), before = null;            // hurt: урон постройке; before: каким он был перед боем
  // котёл со смолой стоит на стене или на воротах, большой арбалет на стене или на башне, требушет на пустой площадке 2 на 2,
  // c её угол: pots[c] 1 котёл, 2 арбалет, 3 требушет, 4 сломанный арбалет, он ждёт починки. burnt и snapped: требушеты и арбалеты, разбитые в этом бою
  let pots = Array(ALL).fill(0);
  const BOW_FIX = 25, burnt = new Set(), snapped = new Set(), holds = (k, v) => (v === 3 ? '.' : v === 2 || v === 4 ? 'wt' : 'wg').includes(k), potOf = c => pots[c] === 3 && burnt.has(c) ? 0 : pots[c] && holds(cells[c], pots[c]) && !ruin(c) ? pots[c] === 2 && snapped.has(c) ? 4 : pots[c] : 0;
  // fits: что пристроено к постройке. У ворот 1 это решётка, у стены стороны с навесом, по биту на сторону; плюс 16: сломано и ждёт починки.
  // worn: урон в этом бою, lost: что сломано в этом бою
  let fits = Array(ALL).fill(0); const worn = new Map(), lost = new Set(), fitOf = c => fits[c] > 0 && fits[c] < 16 && !lost.has(c) && 'wg'.includes(cells[c]) && !ruin(c) ? fits[c] : 0;
  const fitCost = k => price(k === 'g' ? 'r' : 'h'), fitWork = (c, v) => { const f = fixed.fits[c], a = fitCost(fixed.cells[c]), b = fitCost(cells[c] === '.' ? fixed.cells[c] : cells[c]); if (v === f) return 0; if (f > 15 && v === f - 16) return Math.ceil(a * FIT_FIX); return (f && f < 16 ? Math.ceil(a * RAZE) : 0) + (v && v < 16 ? b : 0); };
  // какие стороны стены смотрят наружу, прочь от башни с флагом; back: наоборот, внутрь
  function outer(c, back) {
    const i = c % N, j = Math.floor(c / N), k = cells.indexOf('K'); let X = 0, Y = 0, n = 0; if (k >= 0) { X = k % N + .5; Y = Math.floor(k / N) + .5; } else { cells.forEach((q, a) => { if (q === 'w') { X += a % N; Y += Math.floor(a / N); n++; } }); X /= n || 1; Y /= n || 1; }
    let m = 0, best = -1, top = -1e9; DIR.forEach(([a, b], s) => { if ('wtgsKk'.includes(kindAt(i + a, j + b)) && kindAt(i + a, j + b) !== '.') return; const v = ((i - X) * a + (j - Y) * b) * (back ? -1 : 1); if (v > top) { top = v; best = s; } if (v > .6) m |= 1 << s; }); return m || (best < 0 ? 0 : 1 << best);
  }
  // колья остриями прочь от башни с флагом
  const facing = c => { const m = outer(c), i = c % N, j = Math.floor(c / N), k = cells.indexOf('K'); if (k < 0) return Math.max(0, [1, 2, 4, 8].findIndex(b => m & b)); const x = i - k % N - .5, y = j - Math.floor(k / N) - .5; return Math.abs(x) > Math.abs(y) ? x > 0 ? 0 : 2 : y > 0 ? 1 : 3; };
  // удар по навесу или решётке; true: сломано
  function hitFit(c, n) { const v = fitOf(c); if (!v) return false; const h = (worn.get(c) || 0) + n; worn.set(c, h); if (h < FIT_HP[cells[c]]) return false; lost.add(c); return true; }
  // угол площадки требушета, под которым лежит клетка, или -1
  const trebAt = (c, list = pots) => { for (const d of [0, 1, N, N + 1]) { const a = c - d; if (a >= 0 && a % N <= c % N && list[a] === 3) return a; } return -1; };
  let tool = null, plan = new Map();                       // plan: клетка -> { k, d }

  const extra = (c, v) => 'wt'.includes(cells[c]) && !!(turns[c] & v), highAt = (i, j, ghost) => (ghost ? kindAt(i, j) : inside(i, j) ? cells[at(i, j)] : '.') === 'w' && !!((ghost ? turnAt(i, j) : turns[at(i, j)]) & WHIM.high);
  const overStair = (i, j, d, ghost) => highAt(i + DIR[d][0], j + DIR[d][1], ghost);      // лестница ведёт на высокую стену
  // калитка: вдоль какой оси проход, -1: пройти нельзя, стена здесь поворачивает
  const wicket = (i, j, ghost) => { const s = sides(i, j, ghost).map((v, q) => v === 1 || solid(i + DIR[q][0], j + DIR[q][1], ghost)), x = s[0] || s[2], y = s[1] || s[3]; return x && y ? -1 : x ? 1 : y ? 0 : outer(at(i, j)) & 5 ? 0 : 1; };
  const solid = (i, j, ghost) => { const k = ghost ? kindAt(i, j) : inside(i, j) ? cells[at(i, j)] : 'x'; return k !== '.' && 'wtgKkscCiLlxZzANnVvJjOo'.includes(k); };
  const kindAt = (i, j) => { if (!inside(i, j)) return '.'; const p = plan.get(at(i, j)); return p ? p.k : cells[at(i, j)]; };
  const turnAt = (i, j) => { const p = plan.get(at(i, j)); return p ? p.d : turns[at(i, j)]; };
  const ruin = c => HP[cells[c]] > 0 && hurt[c] >= HP[cells[c]];         // от постройки остались обломки
  const leafOf = h => h % 1 * 1000, leafOut = c => cells[c] === 'g' && !ruin(c) && leafOf(hurt[c]) >= LEAF - .5, opened = c => leafOut(c) && !fitOf(c), barred = c => leafOut(c) && !!fitOf(c);      // створки выбиты, башня над ними стоит
  // hard: какая доля удара достаётся решётке. Ответ: 2 проход открыт, 3 створки выбиты, но решётка держит
  function hitLeaf(c, n, hard = 1) { if (cells[c] !== 'g' || ruin(c) || opened(c)) return 0; if (barred(c)) return hitFit(c, n * hard) ? 2 : 0; hurt[c] = Math.floor(hurt[c]) + Math.min(LEAF, leafOf(hurt[c]) + n) / 1000; return opened(c) ? 2 : barred(c) ? 3 : 0; }
  // насколько видны трещины: 0 цела, 1 первые, 2 глубокие, 3 вот-вот рухнет
  const cracks = c => { const h = HP[cells[c]]; if (!h || !hurt[c] || cells[c] === 'm') return 0; const k = Math.floor(hurt[c]) / h; return k >= .7 ? 3 : k >= .35 ? 2 : k > .02 ? 1 : 0; };
  const mendPrice = c => mendOf(cells[c], hurt[c], turns[c]) + (pots[c] === 4 ? BOW_FIX : 0) + (fits[c] > 15 && 'wg'.includes(cells[c]) ? Math.ceil(fitCost(cells[c]) * FIT_FIX) : 0);
  // соединяется ли постройка в клетке i, j с соседом, стоящим от неё в стороне side
  function joins(i, j, side, ghost) {
    const k = ghost ? kindAt(i, j) : inside(i, j) ? cells[at(i, j)] : '.', d = ghost ? turnAt(i, j) : inside(i, j) ? turns[at(i, j)] : 0;
    return k === 'w' || k === 't' || k === 'K' || k === 'k' || k === 'g' && (side % 2 === 0) === (d === 1);
  }
  function sides(i, j, ghost) {
    return DIR.map(([a, b], s) => {
      const x = i + a, y = j + b; if (!inside(x, y)) return 0;
      const h = (p, q) => { const c = at(p, q), k = ghost ? kindAt(p, q) : cells[c]; return !ghost || cells[c] === k ? base(c) : k === 'k' || k === 'K' ? level[c] : baseOf(c, k, turnAt(p, q)); };
      if (Math.abs(h(i, j) - h(x, y)) > STEP) return 0;
      if (joins(x, y, s, ghost)) return 1;
      const k = ghost ? kindAt(x, y) : cells[at(x, y)], d = ghost ? turnAt(x, y) : turns[at(x, y)];
      return k === 's' && (d + 2) % 4 === s ? 2 : 0;
    });
  }
  // частокол тянется к соседним клеткам, где стоит он же или стена
  const fence = (i, j, ghost) => DIR.reduce((m, [a, b], s) => { const x = i + a, y = j + b, k = ghost ? kindAt(x, y) : inside(x, y) ? cells[at(x, y)] : '.'; return k !== '.' && 'iwtgKk'.includes(k) && (ghost || k !== 'i' || !ruin(at(x, y))) ? m | 1 << s : m; }, 0);
  // место картинки в общем листе: { x, y, w, h, ax, ay }
  function sprite(k, i, j, ghost) {
    const s = sides(i, j, ghost), d = ghost ? turnAt(i, j) : turns[at(i, j)];
    let n;
    if (k === 'y') return WORKS[!ghost && ruin(at(i, j)) ? 21 : 16 + d];
    if (k === 'i') return WORKS[!ghost && ruin(at(i, j)) ? 20 : fence(i, j, ghost)];
    if (!ghost && ruin(at(i, j))) {
      n = k === 'w' ? s.reduce((a, v, q) => a * 2 + (v === 1 && !ruinAt(i + DIR[q][0], j + DIR[q][1]) ? 1 : 0), 0) : k === 't' ? 16 : 17 + d;
      return { ruin: true, x: n % 10 * 224, y: Math.floor(n / 10) * 336, w: 224, h: 336, ax: 112, ay: 261 };
    }
    if (k === 'w' && d & WHIM.high) { const q = s.map((v, a) => v === 1 && kindAt_(i, j, a, ghost) === 'w' && !highAt(i + DIR[a][0], j + DIR[a][1], ghost) ? 2 : v === 2 ? 0 : v); return HIGH[q[0] * 27 + q[1] * 9 + q[2] * 3 + q[3]]; }
    if (k === 's' && overStair(i, j, d, ghost)) return HIGH[99 + d];
    if (k === 'w') n = s[0] * 27 + s[1] * 9 + s[2] * 3 + s[3];
    else if (k === 's') n = 81 + d;
    else {
      n = k === 't' ? s.reduce((a, v) => a * 2 + (v === 1 ? 1 : 0), 0) : 16 + d;
      return { x: n * 224, y: 1668, w: 224, h: 428, ax: 112, ay: 353 };
    }
    return { x: n % 18 * 224, y: Math.floor(n / 18) * 336, w: 224, h: 324, ax: 112, ay: 261 };
  }
  const kindAt_ = (i, j, a, ghost) => { const x = i + DIR[a][0], y = j + DIR[a][1]; return ghost ? kindAt(x, y) : inside(x, y) ? cells[at(x, y)] : '.'; };
  // лист high: 81 вид высокой стены (стороны: 0 открыто, 1 такая же высота, 2 низкая стена), калитка на две оси, 15 скосов по сторонам, скос башни, 4 высокие лестницы
  const HIGH = /*HIGH*/[[759,2838,164,377,82,326],[1785,2062,177,384,82,326],[0,2452,176,384,82,326],[178,2452,199,384,107,326],[379,2452,202,384,107,326],[1468,880,211,391,106,326],[959,2452,176,383,94,326],[1072,880,189,393,94,326],[1792,0,188,436,94,326],[0,442,177,436,95,326],[1600,0,190,437,95,327],[1756,2452,190,382,95,325],[179,442,185,436,93,326],[1406,2062,189,385,93,326],[1681,880,198,391,93,325],[366,442,189,436,107,326],[1263,880,203,393,108,326],[1137,2452,202,383,108,325],[178,2838,176,380,94,330],[389,1278,189,389,94,330],[418,2062,188,387,94,330],[580,1278,211,389,119,330],[215,1671,213,388,118,330],[421,880,223,395,118,330],[430,1671,176,388,94,330],[1366,442,189,396,94,330],[608,1671,189,388,95,330],[925,2838,198,376,92,326],[1597,2062,186,385,93,326],[1341,2452,211,383,92,326],[583,2452,186,384,93,325],[771,2452,186,384,93,326],[0,1278,198,391,93,325],[1554,2452,200,383,94,325],[200,1278,187,391,94,325],[557,442,213,436,94,326],[772,442,202,414,96,304],[1325,2838,188,364,95,305],[1703,2838,215,363,96,305],[976,442,186,414,93,304],[1515,2838,186,364,93,305],[1125,2838,198,371,93,304],[0,3221,214,363,108,305],[1164,442,200,414,107,304],[216,3221,226,361,107,303],[356,2838,211,380,105,330],[793,1278,198,389,105,330],[799,1671,224,388,105,330],[1025,1671,198,388,105,330],[993,1278,198,389,105,330],[0,0,211,440,106,330],[608,2062,211,387,105,330],[646,880,198,395,105,330],[1225,1671,224,388,105,330],[0,2838,176,381,82,330],[1193,1278,189,389,82,330],[1451,1671,176,388,82,330],[1384,1278,200,389,106,330],[1586,1278,214,389,106,330],[1557,442,211,396,106,330],[1629,1671,188,388,94,330],[213,0,202,440,94,330],[417,0,188,440,94,330],[607,0,189,440,95,330],[798,0,204,440,96,330],[821,2062,189,387,95,330],[1004,0,187,440,93,330],[1193,0,201,440,93,330],[1770,442,198,396,93,330],[1396,0,202,440,108,330],[0,880,216,396,108,330],[1012,2062,202,387,108,330],[569,2838,188,379,94,330],[1802,1278,202,389,94,330],[1819,1671,189,388,94,330],[0,1671,213,389,119,330],[0,2062,226,388,118,330],[846,880,224,395,119,330],[1216,2062,188,387,94,330],[218,880,201,396,94,330],[228,2062,188,388,94,330],[142,3794,143,148,72,105],[287,3794,142,148,71,105],[431,3794,140,143,20,130],[573,3794,140,141,120,129],[715,3794,240,139,120,127],[1805,3586,141,157,120,81],[0,3586,240,206,120,130],[242,3586,161,205,140,129],[808,3586,259,203,139,127],[0,3794,140,157,20,81],[405,3586,159,205,20,129],[566,3586,240,205,120,129],[1069,3586,259,203,120,127],[1563,3586,240,169,120,81],[1102,3221,260,218,120,130],[1364,3221,260,217,140,129],[1626,3221,279,215,140,127],[1330,3586,231,197,115,124],[444,3221,163,330,74,283],[609,3221,162,329,89,283],[773,3221,162,265,89,209],[937,3221,163,265,74,209]].map(([x, y, w, h, ax, ay]) => ({ x, y, w, h, ax, ay, n: 6 }))/*END2*/;
  // скос кладут снаружи, прочь от башни с флагом, и только где рядом нет другой постройки
  const slant = (i, j, ghost) => { const m = bare(i, j, ghost); return m && (m & outer(at(i, j)) || m); };
  const bare = (i, j, ghost) => DIR.reduce((m, [a, b], s) => solid(i + a, j + b, ghost) && !'iy'.includes(kindAt_(i, j, s, ghost)) ? m : m | 1 << s, 0);
  // лист works: 16 видов частокола по соседям, колья на четыре стороны, обломки обоих, 15 навесов по сторонам
  const WORKS = /*WORKS*/[[1158,486,110,138,54,103],[1535,250,108,170,54,109],[712,486,110,139,55,104],[1461,486,110,116,56,108],[1645,250,109,147,55,112],[112,486,108,142,54,107],[1270,486,65,138,54,102],[222,486,110,142,55,107],[824,486,107,139,53,104],[1756,250,65,147,11,111],[334,486,108,141,54,105],[933,486,110,139,55,104],[1573,486,109,114,55,78],[444,486,111,140,56,104],[1045,486,111,139,56,103],[0,486,110,143,55,108],[1823,250,152,144,81,92],[557,486,153,140,69,86],[1838,486,154,113,74,82],[1684,486,152,114,83,82],[0,631,148,88,69,38],[1337,486,122,125,46,63],[1211,250,160,186,32,279],[1373,250,160,186,128,279],[952,250,257,199,129,292],[626,250,161,201,129,246],[1675,0,257,234,128,279],[0,250,181,234,149,279],[300,0,277,247,149,292],[789,250,161,201,32,246],[183,250,181,234,32,279],[1137,0,256,235,128,280],[579,0,277,247,129,292],[366,250,258,202,129,246],[1395,0,278,235,129,279],[858,0,277,236,149,280],[0,0,298,248,149,292]].map(([x, y, w, h, ax, ay]) => ({ x, y, w, h, ax, ay, n: 5 }))/*END*/;
  // лист yard: кузница, колодец, часовня, амбар, казарма, конюшня, длинные в двух поворотах; вторая половина листа обломки
  const PLACE = { Z: 0, A: 2, N: 3, V: 5, J: 7, O: 9 }, COURT = /*YARD*/[[0,0,311,310,161,222],[313,0,310,309,149,222],[533,1606,140,164,70,119],[625,0,272,302,137,209],[0,312,272,301,136,209],[627,615,313,257,157,185],[0,886,310,256,155,185],[274,312,303,274,150,188],[579,312,304,273,154,188],[312,615,313,268,152,187],[0,615,310,269,157,187],[544,1144,277,221,136,143],[0,1383,276,221,140,142],[675,1606,142,102,68,56],[274,1144,268,233,133,141],[312,886,269,239,135,146],[278,1383,262,210,135,136],[542,1383,262,210,127,135],[0,1144,272,237,136,151],[583,886,272,239,136,153],[266,1606,265,185,133,102],[0,1606,264,192,132,109]]/*END3*/.map(([x, y, w, h, ax, ay]) => ({ x, y, w, h, ax, ay, n: 7 }));
  // лист mill: дом в двух поворотах, обломки, вал со сваями: по четыре стороны на ближнее и на дальнее колесо. wheel: кадры колеса, 8 для сторон по y и 8 по x
  const MILL = /*MILL*/[[0,0,307,340,152,254],[309,0,306,339,154,253],[617,0,272,229,136,141],[0,342,272,229,136,141],[0,761,226,151,-1,207],[228,761,226,150,227,206],[586,573,204,183,227,43],[792,573,204,183,-23,43],[293,573,291,185,-1,246],[0,573,291,186,292,247],[274,342,269,222,292,42],[545,342,269,222,-23,42]]/*END4*/.map(([x, y, w, h, ax, ay]) => ({ x, y, w, h, ax, ay, n: 8 })), WHEEL = /*WHEEL*/[[0,0,166,182,83,144],[170,0,164,182,82,143],[338,186,162,180,81,144],[504,186,164,180,82,145],[338,0,166,182,83,144],[508,0,164,182,82,143],[672,186,162,180,81,144],[838,186,164,180,82,145],[0,186,165,181,82,144],[676,0,165,182,82,143],[0,371,163,180,82,144],[333,371,164,179,82,144],[169,186,165,181,83,144],[845,0,165,182,82,143],[167,371,162,180,81,144],[501,371,165,179,83,144]]/*END4*/, RIVER = -.375;
  const millAt = () => { const c = cells.indexOf('Ж'); return c < 0 || ruin(c) ? null : { c, ...shore(c, turns[c]) }; };
  const ruinAt = (i, j) => inside(i, j) && ruin(at(i, j));
  const center = (i, j, k, d = 0) => { const o = (SIZE[k] || 1) * CELL / 2; if (LONG.includes(k)) return [X0 + i * CELL + o + (d ? 0 : 2), Y0 + j * CELL + o + (d ? 2 : 0)]; return [X0 + i * CELL + o, Y0 + j * CELL + o]; };
  // всё, что рисуется картинками, от дальнего к ближнему
  // sheets: где в листах лежат постройки хозяйства, деревья и пни; их числа приходят вместе с картой
  let sheets = { farm: [], tree: [], stump: [] };
  const farmPic = (c, k, ghost) => { if (k === 'Ж') return MILL[(!ghost && ruin(c) ? 2 : 0) + ((ghost ? turnAt(c % N, Math.floor(c / N)) : turns[c]) ? 1 : 0)] || { x: 0, y: 0, w: 4, h: 4, ax: 2, ay: 2 }; if (YARD.includes(k)) return COURT[PLACE[k] + (LONG.includes(k) && (ghost ? turnAt(c % N, Math.floor(c / N)) : turns[c]) ? 1 : 0) + (!ghost && ruin(c) ? 11 : 0)] || { x: 0, y: 0, w: 4, h: 4, ax: 2, ay: 2 }; const n = k === 'C' ? 0 : k === 'L' ? 1 : 2 + (c % N + Math.floor(c / N)) % 2; return sheets.farm[n + (!ghost && ruin(c) ? 4 : 0)] || { x: 0, y: 0, w: 4, h: 4, ax: 2, ay: 2 }; };
  function grove() { const out = []; if (!sheets.tree.length) return out; for (let c = 0; c < ALL; c++) if (trees[c].length) { if (!felled[c]) for (const t of trees[c]) { const z = Math.round(t.z * 8) / 8; out.push({ c, k: 'tree', x: t.x, y: t.y, z, foot: z, hurt: 0, img: sheets.tree[t.v % sheets.tree.length] }); } else if (cells[c] === '.' && sheets.stump.length) { const [x, y] = mid(c), z = Math.round(level[c] * 8) / 8; out.push({ c, k: 'stump', x, y, z: Math.round(mean[c] * 8) / 8, foot: z, hurt: 0, img: sheets.stump[c % sheets.stump.length] }); } } return out; }
  function parts(ghost) {
    const out = ghost ? [] : grove();
    const add = (c, k) => {
      if (k === '.' || k === 'm' || SMALL.includes(k)) return;
      const i = c % N, j = Math.floor(c / N), [x, y] = center(i, j, k, ghost ? turnAt(i, j) : turns[c]);
      const z = ghost ? baseOf(c, k, turnAt(i, j)) : base(c), deep = z - Math.min(...area(c, k, ghost ? turnAt(i, j) : turns[c]).map(q => low[q]));
      // на склоне под постройкой видно каменное основание: та же картинка ниже, раньше основной
      const one = { c, k, x, y, z, foot: z, hurt: ghost || ruin(c) ? 0 : [0, .75, 1.35, 2.1][cracks(c)], img: HUTS.includes(k) ? farmPic(c, k, ghost) : k === 'K' ? { keep: true, x: 0, y: 0, w: 448, h: 832, ax: 224, ay: 708 } : sprite(k, i, j, ghost) };
      const plus = 'wt'.includes(k) && (ghost || !ruin(c)) ? ghost ? turnAt(i, j) : turns[c] : 0;
      const d = ghost || deep < .15 || k === 's' || k === 'F' ? 0 : 'CL'.includes(k) ? Math.ceil(deep * 8) / 8 : Math.min(4, Math.ceil(deep)); one.foot = z - d; if (d) out.push({ ...one, z: z - d, under: true });
      if (k === 'Ж' && (ghost || !ruin(c))) { const m = shore(c, ghost ? turnAt(i, j) : turns[c]), pier = m && { ...one, z: RIVER, foot: RIVER, hurt: 0, img: MILL[4 + m.n * 4 + m.s] }; if (pier) { if (m.s < 2) out.push(pier, one); else out.push(one, pier); return; } }
      out.push(one); const f = k !== 'w' ? 0 : ghost ? plan.get(c).fit || 0 : fitOf(c); if (f) out.push({ ...one, k: 'h', z: z + (plus & WHIM.high ? HIGH_H - WALL_H : 0), hurt: 0, img: WORKS[21 + f] });
      if (plus & WHIM.talus) { const m = slant(i, j, ghost); if (k === 't' || m) { const e = { ...one, k: 'e', hurt: 0, img: HIGH[k === 't' ? 98 : 82 + m] }; if (d) out.push({ ...e, z: z - d, under: true }); out.push(e); } }
      if (plus & WHIM.door && k === 'w') { const a = wicket(i, j, ghost); if (a >= 0) out.push({ ...one, k: 'd', hurt: 0, img: HIGH[81 + a] }); }
    };
    if (ghost) plan.forEach((p, c) => { if (!p.pot && !(p.fit && p.k === 'g')) add(c, p.k); }); else cells.forEach((k, c) => add(c, k));
    return out.sort((a, b) => (b.x + b.y) - (a.x + a.y));
  }

  // ---- вид сверху для теней и рва: 8 точек на метр, запас 4 метра по краям
  const R = 8, M = 4, S = (N * CELL + 2 * M) * R, SH = (H * CELL + 2 * M) * R, top = new Uint8Array(S * SH * 2), bases = new Uint8Array(ALL);
  let lift = 0;                                            // высота, от которой меряются все детали постройки
  // bases: высота клетки плюс 20, от неё отсчитан вид сверху; деталь, зашедшая к соседу, пересчитывается на его высоту
  function fill(x0, y0, x1, y1, h) {
    const a = Math.max(0, Math.round((x0 - X0 + M) * R)), b = Math.min(S, Math.round((x1 - X0 + M) * R));
    for (let y = Math.max(0, Math.round((y0 - Y0 + M) * R)), e = Math.min(SH, Math.round((y1 - Y0 + M) * R)); y < e; y++) {
      const j = Math.max(0, Math.min(H - 1, Math.floor((y / R - M) / CELL)));
      for (let x = a; x < b; x++) { const i = Math.max(0, Math.min(N - 1, Math.floor((x / R - M) / CELL))), v = Math.max(0, Math.min(255, Math.round((h + lift - bases[j * N + i] + 20) * 16))) & 254, p = (y * S + x) * 2; if (top[p] < v) top[p] = v; }
    }
  }
  function disc(cx, cy, r0, r1, h, teeth) {
    for (let y = -r1; y <= r1; y += 1 / R) for (let x = -r1; x <= r1; x += 1 / R) {
      const q = Math.hypot(x, y); if (q > r1 || q < r0) continue;
      if (teeth && (Math.atan2(y, x) / (2 * Math.PI) * teeth + teeth) % 1 < .42) continue;
      fill(cx + x, cy + y, cx + x + 1 / R, cy + y + 1 / R, h);
    }
  }
  function rebuildTop() {
    top.fill(0); for (let c = 0; c < ALL; c++) bases[c] = base(c) + 20;
    cells.forEach((k, c) => {
      const i = c % N, j = Math.floor(c / N); if (k === '.' || k === 'k' || k === 'm') return;
      const [x, y] = center(i, j, k, turns[c]), tall = k === 'w' && turns[c] & WHIM.high || k === 's' && overStair(i, j, turns[c]), H = tall ? HIGH_H : WALL_H; lift = base(c);
      // прямоугольник вдоль стороны s: от a до b поперёк, от p до q вдоль
      const strip = (s, a, b, p, q, h) => { const [ox, oy] = DIR[s], X = [ox * a - oy * p, ox * b - oy * q], Y = [oy * a + ox * p, oy * b + ox * q]; fill(x + Math.min(...X), y + Math.min(...Y), x + Math.max(...X), y + Math.max(...Y), h); };
      if (SMALL.includes(k) || k === 'F') return;
      if (k === 'A') { disc(x, y, 0, 1.25, ruin(c) ? .5 : 1); if (!ruin(c)) fill(x - 1.1, y - 1.6, x + 1.1, y + 1.6, 2.8); return; }
      if (LONG.includes(k)) {      // дом вдоль своей длины: коробка и конёк пониже ширины; у часовни ещё звонница, у кузницы труба
        if (k === 'Ж' && !ruin(c)) { const e = turns[c], b = (a, w, h) => e ? fill(x - w, y - a, x + w, y + a, h) : fill(x - a, y - w, x + a, y + w, h); b(3.6, 1.6, 4.6); b(3.8, 1, 5.7); b(3.8, .4, 6.4); return; }
        const d = turns[c], box = (a, b, w, h) => d ? fill(x - w, y + a, x + w, y + b, h) : fill(x + a, y - w, x + b, y + w, h), low = ruin(c), stone = 'NJЖ'.includes(k);
        box(-3.6, k === 'Z' ? .2 : 3.5, 1.55, low ? stone ? 1.4 : .9 : k === 'N' ? 3.4 : 2.9); if (low) return;
        box(-3.7, k === 'Z' ? .3 : 3.6, .75, k === 'N' ? 4.7 : k === 'Z' ? 3.4 : 4); if (k === 'N') box(-3.7, -3.2, .6, 6.8); if (k === 'Z') { box(.4, 3.9, 1.8, 2.8); if (d) fill(x + .5, y + 2.5, x + 1.5, y + 3.5, 5); else fill(x + 2.5, y + .5, x + 3.5, y + 1.5, 5); } return;
      }
      if (k === 'C' || k === 'L') { const a = k === 'C' ? 1.9 : 2.6; fill(x - a, y - 2, x + 2.6, y + 2, ruin(c) ? 1.2 : 3.4); if (!ruin(c)) fill(x - a, y - .7, x + 2.6, y + .7, 4.4); return; }
      if (k === 'i' || k === 'y') { if (ruin(c)) return; if (k === 'y') { fill(x - 1.4, y - 1.4, x + 1.4, y + 1.4, .45); return; } let f = fence(i, j) || 10; if (!(f & f - 1)) f |= f > 2 ? f >> 2 : f << 2; for (let s = 0; s < 4; s++) if (f >> s & 1) strip(s, -.32, 2, -.32, .32, 2.6); return; }
      if (ruin(c)) {
        const s = sides(i, j); disc(x, y, 0, 1.9, .5);
        s.forEach((v, a) => { if (k === 'w' && v === 1 && !ruinAt(i + DIR[a][0], j + DIR[a][1])) { strip(a, 1, 1.5, -1.3, 1.3, 1.6); strip(a, 1.5, 2, -1.4, 1.4, 3.2); } });
        return;
      }
      if (extra(c, WHIM.talus)) { const m = k === 't' ? 0 : slant(i, j); if (k === 't') disc(x, y, 2, 2.7, 1.3); for (let s = 0; s < 4; s++) if (m >> s & 1) strip(s, 1.5, 2.2, -2, 2, 1.3); }
      if (k === 'w') { const f = fitOf(c); for (let s = 0; s < 4; s++) if (f >> s & 1) { strip(s, 1.5, 2.9, -2, 2, H + 2.2); strip(s, 1, 1.5, -2, 2, H + 2.7); }
        const s = sides(i, j); fill(x - 1.5, y - 1.5, x + 1.5, y + 1.5, H);
        s.forEach((v, a) => {
          if (tall && v === 2) v = 0; if (tall && v === 1 && !highAt(i + DIR[a][0], j + DIR[a][1]) && kindAt_(i, j, a) === 'w') { strip(a, 1.5, 2, -1.5, 1.5, H); strip(a, 1.45, 2, -1.5, 1.5, H + .75); return; }
          if (v === 1) { strip(a, 1.5, 2, -1.5, 1.5, H); return; }
          const p = s[(a + 3) % 4] === 1 ? -2 : -1.5, q = s[(a + 1) % 4] === 1 ? 2 : 1.5;
          if (v === 2) { strip(a, .95, 1.5, p, -.9, H + .75); strip(a, .95, 1.5, .9, q, H + .75); return; }
          strip(a, .95, 1.5, p, q, H + .75); strip(a, .9, 1.55, -1.5, -.45, H + 1.7); strip(a, .9, 1.55, .45, 1.5, H + 1.7);
        });
      } else if (k === 't') { disc(x, y, 0, 2.12, H + 3.3); disc(x, y, 1.9, 2.5, H + 4.2); disc(x, y, 1.85, 2.55, H + 5.1, 10); }
      else if (k === 'g' || k === 'K') {
        const a = k === 'g' ? 2 : 3.8, h = k === 'g' ? H + 2.4 : KEEP_H, e = a + .3, n = k === 'g' ? 3 : 4;
        fill(x - a, y - a, x + a, y + a, h);
        for (let s = 0; s < 4; s++) { strip(s, e - .55, e, -e, e, h + .85); for (let t = 0; t < n; t++) { const u = -e + t * (2 * e - 1.15) / (n - 1); strip(s, e - .6, e, u, u + 1.15, h + 1.75); } }
      } else if (k === 's') { const d = turns[c]; for (let t = 0; t < 13; t++) strip(d, -1.92 + t * .342, -1.92 + (t + 1) * .342, -.87, .87, (t + 1) * H / 13); }
    });
    // кроны: по ним считаются тени деревьев и то, кого лес закрывает. Высота кроны нечётная, постройки чётная: под кроной просвет, и земля там светлее, чем у стены
    for (let c = 0; c < ALL; c++) if (trees[c].length && !felled[c]) for (const t of trees[c]) {
      const s = sheets.tree[t.v % (sheets.tree.length || 1)] || { h_m: 7, r_m: 2.4 }, q = s.r_m * .72, top0 = t.z + s.h_m * .9;
      for (let y = Math.round((t.y - q - Y0 + M) * R), e = Math.round((t.y + q - Y0 + M) * R); y <= e; y++) for (let x = Math.round((t.x - q - X0 + M) * R), f = Math.round((t.x + q - X0 + M) * R); x <= f; x++) {
        if (x < 0 || y < 0 || x >= S || y >= SH) continue; const a = x / R - M + X0 - t.x, b = y / R - M + Y0 - t.y, d = (a * a + b * b) / (q * q); if (d > 1) continue;
        const i = Math.max(0, Math.min(N - 1, Math.floor((x / R - M) / CELL))), j = Math.max(0, Math.min(H - 1, Math.floor((y / R - M) / CELL))), v = Math.max(0, Math.min(255, Math.round((top0 - d * s.h_m * .5 - bases[j * N + i] + 20) * 16))) | 1, p = (y * S + x) * 2; if (top[p] < v) top[p] = v;
      }
    }
    // ров: расстояние до ближайшей клетки без рва
    cells.forEach((k, c) => {
      if (k !== 'm') return;
      const i = c % N, j = Math.floor(c / N), walls = [];
      for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) if (!(inside(i + a, j + b) && cells[at(i + a, j + b)] === 'm')) walls.push([a * CELL, b * CELL]);
      for (let v = 0; v < CELL * R; v++) for (let u = 0; u < CELL * R; u++) {
        const x = (u + .5) / R, y = (v + .5) / R; let q = 2.5;
        for (const [a, b] of walls) q = Math.min(q, Math.hypot(Math.max(a - x, 0, x - a - CELL), Math.max(b - y, 0, y - b - CELL)));
        top[(((j * CELL + M) * R + v) * S + (i * CELL + M) * R + u) * 2 + 1] = 5 + q * 100;
      }
    });
    return top;
  }

  // ---- план: что игрок собирается поставить
  let busy = () => false;                                   // стоит ли на клетке отряд
  const free = (i, j) => inside(i, j) && cells[at(i, j)] === '.' && trebAt(at(i, j)) < 0 && !busy(at(i, j)) && !site(at(i, j));
  // поставить можно и поверх старой постройки, если это не башня с флагом и не то же самое; отряд на пустой земле мешает
  const over = (i, j, k) => free(i, j) || inside(i, j) && !('.A' + BIG + SMALL).includes(cells[at(i, j)]) && cells[at(i, j)] !== k;
  const sameAs = (c, k, d) => k !== '.' && k === fixed.cells[c] && (!('gs' + LONG + LONG.toLowerCase()).includes(k) || d === fixed.turns[c]);
  // добавленное к стене или башне: каждая часть стоит отдельно, снести то, что пережило бой, стоит четверть
  const partPrice = v => v === WHIM.high ? price('u') - price('w') : price(v === WHIM.door ? 'd' : 'e'), partsOf = (k, d) => !d || !'wt'.includes(k) ? 0 : [1, 2, 4].reduce((s, v) => s + (d & v ? partPrice(v) : 0), 0);
  const fallen = c => !!HP[fixed.cells[c]] && fixed.hurt[c] >= HP[fixed.cells[c]];      // разрушено в прошлых боях: убрать можно бесплатно
  const partWork = (c, k, d) => { const f = 'wt'.includes(fixed.cells[c]) ? fixed.turns[c] : 0, same = k === fixed.cells[c], b = 'wt'.includes(k) ? d : 0; return [1, 2, 4].reduce((s, v) => s + (f & v && !(same && b & v) && !fallen(c) ? Math.ceil(partPrice(v) * RAZE) : 0) + (b & v && !(same && f & v) ? partPrice(v) : 0), 0); };
  // постройка помогает, если пережила прошлый бой: поэтому цены не меняются, пока игрок строит. farms: сколько таких построек, count: сколько целых сейчас
  const farms = k => fixed.cells.reduce((n, q, c) => n + (q === k && !(fixed.hurt[c] >= HP[k])), 0), count = k => cells.reduce((n, q, c) => n + (q === k && !ruin(c)), 0);
  const STONY = 'wtgsudeANJ', WOODEN = 'pbqiyhrZVOЖ', saver = k => STONY.includes(k) ? 'C' : WOODEN.includes(k) ? 'L' : null;      // saver: чем платят за работу, камнем или деревом
  const price = k => KINDS[k].price;
  // сколько отрядов кормит замок и что дали каменоломни и лесорубки, которые дожили до конца боя
  const larder = () => FARM.store + count('F') * (count('Ж') ? FARM.milled : FARM.ration) + (count('V') ? FARM.barn : 0);
  const gather = () => { stock = { C: count('C') * FARM.stone, L: count('L') * FARM.wood }; };
  // разрушенное отстраивают по цене новой постройки, повреждённое чинят дешевле; засыпанный ров прочищают за полцены
  const mendOf = (k, h, d = 0) => HP[k] && h ? h >= HP[k] && k !== 'm' ? price(k) + partsOf(k, d) : Math.max(1, Math.ceil((price(k) + partsOf(k, d)) * REPAIR * Math.min(1, Math.floor(h) / HP[k]) + (k === 'g' ? LEAF_FIX * Math.min(1, leafOf(h) / LEAF) : 0) - 1e-6)) : 0;
  const raze = c => !KINDS[fixed.cells[c]] || fallen(c) ? 0 : Math.ceil(price(fixed.cells[c]) * RAZE);
  // котёл: новый за полную цену, снос того, что пережил бой, за четверть
  const potCost = v => price(' pbqb'[v]), potWork = (c, v) => v === fixed.pots[c] ? 0 : fixed.pots[c] === 4 && v === 2 ? BOW_FIX : (fixed.pots[c] && fixed.pots[c] !== 4 ? Math.ceil(potCost(fixed.pots[c]) * RAZE) : 0) + (v ? potCost(v) : 0);
  // все работы с прошлой победы: [камень, дерево, только золото]. Свой камень и дерево уходят первыми, чего не хватило, платят золотом; owed: сколько всего золота за эти работы
  const split = (c, k, d, h, pot, fit) => { const s = [partWork(c, k, d), potWork(c, pot) + fitWork(c, fit), 0], same = sameAs(c, k, d), v = same ? h < fixed.hurt[c] ? mendOf(k, fixed.hurt[c], fixed.turns[c]) : 0 : KINDS[k] ? price(k) : 0, m = saver(k); if (!same) s[2] += raze(c); s[m === 'C' ? 0 : m === 'L' ? 1 : 2] += v; return s; };
  const nowOf = c => cells[c] === fixed.cells[c] && turns[c] === fixed.turns[c] && hurt[c] >= fixed.hurt[c] && pots[c] === fixed.pots[c] && fits[c] === fixed.fits[c] ? null : split(c, cells[c], turns[c], hurt[c], pots[c], fits[c]);
  const thenOf = (c, p) => split(c, p.k, p.d, p.fix ? 0 : p.pot || p.fit || p.up ? hurt[c] : fixed.hurt[c], p.pot || (pots[c] && holds(p.k, pots[c]) ? p.fix && pots[c] === 4 ? 2 : pots[c] : 0), p.fit || (p.fix ? fits[c] & 15 : p.pot || p.up ? fits[c] : 0));
  const tally = () => { const s = [0, 0, 0]; for (let c = 0; c < ALL; c++) { const q = nowOf(c); if (q) for (let i = 0; i < 3; i++) s[i] += q[i]; } return s; }, owed = s => Math.max(0, s[0] - stock.C) + Math.max(0, s[1] - stock.L) + s[2];
  // сделать и заплатить: если золота не хватает, всё остаётся как было. Ответ: { sum } или { lack }
  function trade(change) {
    const a = owed(tally()), was = [cells, turns, hurt, pots, fits].map(l => l.slice()); change(); const sum = owed(tally()) - a;
    if (sum > gold) { [cells, turns, hurt, pots, fits] = was; return { lack: sum - gold }; } gold -= sum; plan = new Map(); return { sum };
  }
  // излишки камня и дерева продают, когда начинается бой. Ответ: сколько золота выручили
  const sale = n => Math.min(FARM.market, Math.floor(n * FARM.sell)), goods = () => ({ C: sale(count('C') * FARM.stone), L: sale(count('L') * FARM.wood) });      // goods: сколько золота принесут камень и дерево с одной победы, если их не потратить
  function market() { const s = tally(); let sum = 0; ['C', 'L'].forEach((k, i) => { const n = Math.max(0, stock[k] - s[i]); sum += sale(n); stock[k] -= n; }); gold += sum; return sum; }
  const razed = c => fixed.cells[c] !== '.' && !sameAs(c, cells[c], turns[c]);          // старое снесено
  const mended = c => sameAs(c, cells[c], turns[c]) && (hurt[c] < fixed.hurt[c] || fixed.pots[c] === 4 && pots[c] === 2 || fixed.fits[c] > 15 && fits[c] === fixed.fits[c] - 16);         // старое починено
  function stairTurns(i, j) {
    const ok = DIR.map(([a, b], s) => [s, inside(i + a, j + b) && cells[at(i + a, j + b)] === 'w' && !ruin(at(i + a, j + b)) && Math.abs(level[at(i + a, j + b)] - level[at(i, j)]) <= 1, free(i - a, j - b)]).filter(q => q[1]);
    return ok.sort((a, b) => b[2] - a[2]).map(q => q[0]);
  }
  const wallish = (i, j) => 'wtKk'.includes(kindAt(i, j)) && kindAt(i, j) !== '.';
  // ответ: null, если всё хорошо, иначе почему нельзя
  // дороже, чем есть золота, разметить нельзя: разметка остаётся прежней
  function tap(i, j) {
    const was = new Map([...plan].map(([c, p]) => [c, { ...p }])), why = mark(i, j), lack = cost() - gold;
    if (why || lack <= 0) return why;
    plan = was; return T`Не хватает ${lack} золота. Сначала уберите что-нибудь`;
  }
  const lumber = () => !count('L') ? T('Лес рубят лесорубы: сначала поставьте лесорубку') : T`До следующей победы больше не вырубить: по ${FARM.axe} клеток на каждую лесорубку`;
  function mark(i, j) {
    if (!tool || !inside(i, j)) return T('Здесь строить нельзя');
    let c = at(i, j); const had = plan.get(c);
    if (tool === 'fix') { c = rootOf(c); if (plan.has(c)) plan.delete(c); else if (mendPrice(c)) plan.set(c, { k: cells[c], d: turns[c], fix: true }); else return T('Здесь чинить нечего'); return null; }
    if (tool === 'a') { if (had) plan.delete(c); else if (!choppable(c)) return shut[c] ? T('Сюда не пройти') : T('Здесь нет леса'); else if (!axesLeft()) return lumber(); else plan.set(c, { k: '.', d: 0, axe: true }); return null; }
    if (tool === 'q') {
      for (const [a, p] of plan) if (p.pot === 3 && four(a).includes(c)) { plan.delete(a); return null; }
      const a = at(Math.min(i, N - 2), Math.min(j, H - 2)), no = site(a, 'q'); if (no) return no; if (four(a).some(q => trebAt(q) >= 0)) return T('Здесь уже стоит требушет');
      if (!four(a).every(q => free(q % N, Math.floor(q / N)) && ![...plan].some(([b, p]) => p.pot === 3 && four(b).includes(q)))) return T('Требушету нужно свободное место 2 на 2 клетки');
      plan.set(a, { k: '.', d: 0, pot: 3 }); return null;
    }
    if (tool === 'p' || tool === 'b') {
      if (had) { plan.delete(c); return null; }
      const v = tool === 'b' ? 2 : 1; if (!holds(cells[c], v) || ruin(c)) return v === 2 ? T('Арбалет ставится на башню или на стену') : T('Котёл ставится на стену или на ворота'); if (pots[c]) return pots[c] === 4 ? T('Арбалет здесь сломан, его можно починить') : pots[c] === 2 ? T('Здесь уже стоит арбалет') : T('Здесь уже стоит котёл');
      plan.set(c, { k: cells[c], d: turns[c], pot: v }); return null;
    }
    if (tool === 'h' || tool === 'r') {
      const k = tool === 'h' ? 'w' : 'g'; if (had && !had.fit) { plan.delete(c); return null; }
      if (had) { const f = tool === 'h' && !had.turned ? outer(c, true) & ~had.fit : 0; if (f) { had.fit = f; had.turned = true; } else plan.delete(c); return null; }
      if (cells[c] !== k || ruin(c)) return k === 'w' ? T('Галерея вешается на построенную стену') : T('Решётка ставится в построенные ворота');
      if (fits[c]) return fits[c] > 15 ? T('Здесь сломано, это можно починить') : k === 'w' ? T('Здесь уже есть галерея') : T('Здесь уже есть решётка');
      const f = k === 'g' ? 1 : outer(c); if (!f) return T('Здесь стена закрыта со всех сторон'); plan.set(c, { k, d: turns[c], fit: f }); return null;
    }
    if ('ude'.includes(tool)) { if (had) { plan.delete(c); return null; } const no = whim(c, tool); if (typeof no === 'string') return no; plan.set(c, no); return null; }
    if (tool === 'K') {
      const a = Math.min(i, N - 2), b = Math.min(j, H - 2), no = site(at(a, b), 'K'); if (no) return no;
      if (![[0, 0], [1, 0], [0, 1], [1, 1]].every(([x, y]) => over(a + x, b + y, 'K'))) return T('Башне с флагом нужно место 2 на 2 клетки');
      plan.clear(); plan.set(at(a, b), { k: 'K', d: 0 }); for (const [x, y] of [[1, 0], [0, 1], [1, 1]]) plan.set(at(a + x, b + y), { k: 'k', d: 0 });
      return null;
    }
    if (YARD.includes(tool)) {      // двор: каждая постройка одна. Ещё раз по разметке: следующий поворот, а когда повороты кончились, убрать
      if (cells.includes(tool)) return T('Такая постройка уже есть, второй не нужно');
      const old = [...plan].find(([, p]) => p.k === tool), again = !!had && !!old; plan = new Map();
      if (tool === 'A') { if (again) return null; const no = site(c, tool); if (no) return no; if (!free(i, j)) return cells[c] === '.' ? T('Здесь стоит отряд') : T('Здесь уже стоит другая постройка'); plan.set(c, { k: tool, d: 0 }); return null; }
      const from = again ? old[1].from : c, ways = lay(from, tool), n = again ? old[1].way + 1 : 0, w = ways[n];
      if (!w) { if (again) return null; return site(c, tool) || site(c, tool, 1) || T('Нужны две свободные клетки рядом'); }
      const a = at(w[0], w[1]); for (const q of area(a, tool, w[2])) plan.set(q, q === a ? { k: tool, d: w[2], way: n, from } : { k: low1(tool), d: w[2] }); return null;
    }
    if (SIZE[tool]) {      // хозяйство: ещё раз по разметке, чтобы убрать
      for (const [a, p] of plan) if (p.k === tool && area(a, tool).includes(c)) { for (const q of area(a, tool)) plan.delete(q); return null; }
      const n = SIZE[tool], a = rootFor(c, tool), no = site(a, tool), list = area(a, tool); if (no) return no;
      if (!list.every(q => free(q % N, Math.floor(q / N)) && !plan.has(q))) return T`Нужно свободное место ${n} на ${n} клетки`;
      for (const q of list) plan.set(q, { k: q === a ? tool : low1(tool), d: 0 }); return null;
    }
    const no = site(c, tool); if (no) return no;
    if (had) {
      if (tool === 'g' && !had.turned) { had.d = 1 - had.d; had.turned = true; return null; }
      if (tool === 's') { const q = stairTurns(i, j), n = q.indexOf(had.d) + 1; if (n < q.length) { had.d = q[n]; return null; } }
      plan.delete(c); return null;
    }
    if ('iy'.includes(tool) && !'.iy'.includes(cells[c])) return T('Здесь уже стоит другая постройка');
    if (!over(i, j, tool)) return cells[c] === '.' ? T('Здесь стоит отряд') : ('A' + BIG + SMALL).includes(cells[c]) ? T('Здесь уже стоит ') + KINDS[cells[c].toUpperCase()].name.toLowerCase().replace(T('с флагом'), T('башня с флагом')) : cells[c] !== tool ? T('Здесь это не поставить') : mendPrice(c) ? T('Эту постройку можно починить') : T('Здесь это уже стоит');
    let d = 0;
    if (tool === 's') { const q = stairTurns(i, j); if (!q.length) return T('Лестница ставится рядом с построенной стеной'); d = q[0]; }
    if (tool === 'g') { const ns = wallish(i, j - 1) + wallish(i, j + 1), ew = wallish(i - 1, j) + wallish(i + 1, j); d = ew > ns ? 1 : 0; }
    if (tool === 'y') d = facing(c); plan.set(c, { k: tool, d }); return null;
  }
  // высокая стена, калитка, скос: что получится в клетке, или почему нельзя
  function whim(c, t) {
    const i = c % N, j = Math.floor(c / N), k = cells[c], d = turns[c], up = v => ({ k, d: d | v, up: true });
    if (t === 'u') { if (k === 'w' && !ruin(c)) return d & WHIM.high ? T('Здесь это уже стоит') : up(WHIM.high); const no = site(c, 'w'); if (no) return no; if (k === 'w') return T('Эту постройку можно починить'); return free(i, j) ? { k: 'w', d: WHIM.high } : k === '.' ? T('Здесь стоит отряд') : T('Здесь уже стоит другая постройка'); }
    if (k !== 'w' && !(t === 'e' && k === 't') || ruin(c)) return t === 'd' ? T('Калитка делается в построенной стене') : T('Скос пристраивают к построенной стене или башне');
    if (d & (t === 'd' ? WHIM.door : WHIM.talus)) return T('Здесь это уже стоит');
    if (t === 'd') return d & WHIM.talus ? T('Здесь скос, калитку он закроет') : wicket(i, j) < 0 ? T('Калитке нужен прямой участок стены') : [1, -1].some(q => { const [a, b] = DIR[wicket(i, j)]; return kindAt(i + a * q, j + b * q) === 'm'; }) ? T('За стеной ров, выйти из калитки некуда') : up(WHIM.door);
    return d & WHIM.door ? T('Здесь калитка, скос её закроет') : k === 'w' && !slant(i, j) ? T('Здесь стена закрыта со всех сторон') : up(WHIM.talus);
  }
  const choppable = c => wood(c) && !shut[c], axesLeft = () => { let n = count('L') * FARM.axe - axed.size; plan.forEach(p => { if (p.axe) n--; }); return Math.max(0, n); };      // сколько ещё можно вырубить до следующей победы
  // вырубка ведётся пальцем свободно, по одной клетке: к размеченному добавляется путь от прошлого места до нового
  function chop(i0, j0, i1, j1) {
    const n = Math.max(Math.abs(i1 - i0), Math.abs(j1 - j0), 1); let ok = true;
    for (let q = 0; q <= n && ok; q++) { const i = Math.round(i0 + (i1 - i0) * q / n), j = Math.round(j0 + (j1 - j0) * q / n), c = at(i, j); if (!inside(i, j) || plan.has(c) || !choppable(c)) continue; if (!axesLeft() || cost() + price('a') > gold) { ok = false; break; } plan.set(c, { k: '.', d: 0, axe: true }); }
    return ok;
  }
  function line(base, i0, j0, i1, j1) {
    plan = new Map(base);
    const along = Math.abs(i1 - i0) >= Math.abs(j1 - j0), a = along ? i0 : j0, b = along ? i1 : j1;
    for (let q = a; ; q += Math.sign(b - a)) { const i = along ? q : i0, j = along ? j0 : q, c = at(i, j); if ('ue'.includes(tool)) { const p = inside(i, j) && !plan.has(c) ? whim(c, tool) : ''; if (typeof p !== 'string') { plan.set(c, p); if (cost() > gold) { plan.delete(c); return false; } } if (q === b) break; continue; } if (tool === 'h') { if (inside(i, j) && cells[c] === 'w' && !ruin(c) && !fits[c] && !plan.has(c) && outer(c)) { plan.set(c, { k: 'w', d: turns[c], fit: outer(c) }); if (cost() > gold) { plan.delete(c); return false; } } if (q === b) break; continue; } if (free(i, j) && !site(at(i, j), tool)) { plan.set(at(i, j), { k: tool, d: tool === 'y' ? facing(c) : 0 }); if (cost() > gold) { plan.delete(at(i, j)); return false; } } if (q === b) break; }
    return true;
  }
  const mendOrder = 'gtwiyFCLЖANZVJOm', after = () => { const s = tally(); plan.forEach((p, c) => { if (p.axe) { s[2] += price('a'); return; } const a = nowOf(c), b = thenOf(c, p); for (let i = 0; i < 3; i++) s[i] += b[i] - (a ? a[i] : 0); }); return s; }, cost = () => plan.size ? owed(after()) - owed(tally()) : 0;
  // сколько своего камня и дерева уйдёт на размеченное
  const own_ = () => { const a = tally(), b = after(); return Math.min(stock.C, b[0]) - Math.min(stock.C, a[0]) + Math.min(stock.L, b[1]) - Math.min(stock.L, a[1]); };
  const damaged = () => cells.map((k, c) => c).filter(mendPrice);
  // починить всё: сколько это стоит золотом и сколько всего камня и дерева нужно
  const mendPlan = () => { const was = plan; plan = new Map(damaged().map(c => [c, { k: cells[c], d: turns[c], fix: true }])); const s = [cost(), ...after()]; plan = was; return s; }, mendAll = () => mendPlan()[0];
  // наметить ремонт: сначала ворота, потом башни и стены, пока хватает золота
  function planMend() {
    plan = new Map(); const list = damaged().sort((a, b) => mendOrder.indexOf(cells[a]) - mendOrder.indexOf(cells[b]));
    for (const c of list) plan.set(c, { k: cells[c], d: turns[c], fix: true }); if (cost() <= gold) return;
    plan = new Map(); for (const c of list) { plan.set(c, { k: cells[c], d: turns[c], fix: true }); if (cost() > gold) plan.delete(c); }
  }
  // удар по постройке; ответ: 0 вид прежний, 1 новые трещины, 2 рухнула
  function hit(c, n) { if (!HP[cells[c]] || ruin(c)) return 0; if (extra(c, WHIM.high)) n *= TOUGH; const a = cracks(c); hurt[c] = hurt[c] + n >= HP[cells[c]] ? HP[cells[c]] : hurt[c] + n; return ruin(c) ? 2 : cracks(c) !== a ? 1 : 0; }
  const fix = () => { cells.forEach((k, c) => { if (!potOf(c)) pots[c] = 0; }); fixed = { pots: pots.slice(), fits: fits.slice(), cells: cells.map(k => k === 'K' || k === 'k' ? '.' : k), turns: turns.slice(), hurt: hurt.slice() }; axed.clear(); };
  // урон копится только в бою: после победы остаётся, иначе всё становится как было. Ответ: какие клетки изменились
  const freeze = () => { before = hurt.slice(); hewn = []; burnt.clear(); snapped.clear(); worn.clear(); lost.clear(); };
  // после победы лесорубка вырубает ближний лес. Ответ: какие клетки расчистили
  function fell() {
    const out = []; cells.forEach((k, a) => { if (k !== 'L' || ruin(a)) return; const [x, y] = mid(a), L = c => { const [p, q] = mid(c); return Math.hypot(p - x - 2, q - y - 2); };
      for (const c of trees.map((_, c) => c).filter(c => wood(c) && L(c) < FARM.far).sort((p, q) => L(p) - L(q)).slice(0, FARM.clear)) { felled[c] = 1; out.push(c); } });
    return out;
  }
  let hewn = []; const axeAt = c => { if (wood(c)) { felled[c] = 1; hewn.push(c); } };      // лес, который враг вырубил в этом бою: после поражения он снова на месте
  let cut = [];                           // что вырубили после последней победы
  function thaw(keep) { const was = before, out = []; before = null; if (!keep) for (const c of hewn) { felled[c] = 0; out.push(c); } hewn = []; if (was && keep) { for (const c of snapped) if (pots[c] === 2) pots[c] = 4; snapped.clear(); fits.forEach((f, c) => { if (f && f < 16 && (lost.has(c) || ruin(c))) fits[c] = f + 16; }); lost.clear(); worn.clear(); fix(); cut = fell(); out.push(...cut); } burnt.clear(); snapped.clear(); worn.clear(); for (const c of lost) if (!was || was[c] === hurt[c]) out.push(c); lost.clear(); if (!was || keep) return out; was.forEach((v, c) => { if (v !== hurt[c]) out.push(c); }); hurt = was; return out; }
  // убрать постройку, а на месте снесённой старой вернуть её такой, как была. Ответ: какие клетки изменились и сколько золота это стоило
  function remove(c) {
    if (trebAt(c) >= 0) c = trebAt(c); let k = cells[c], list = [c]; const lift = k === '.';
    if (potOf(c)) { const v = pots[c], r = trade(() => { pots[c] = 0; }); return r.lack ? r : { list: [], sum: r.sum, pot: v, at: c }; }
    if (fits[c] && 'wg'.includes(k)) { const r = trade(() => { fits[c] = 0; }); return r.lack ? r : { list: [c], sum: r.sum, fit: k, at: c }; }
    if ('wt'.includes(k) && !ruin(c) && turns[c]) { const v = [WHIM.door, WHIM.talus, WHIM.high].find(v => turns[c] & v), r = trade(() => { turns[c] &= ~v; }); return r.lack ? r : { list: [c], sum: r.sum, whim: v, at: c }; }
    if (lift && !razed(c)) { if (!axed.has(c) || busy(c)) return null; const sum = -axed.get(c); gold -= sum; axed.delete(c); felled[c] = 0; plan = new Map(); return { list: [c], sum, wood: true }; }
    if (lift) { const a = rootOf(c, fixed.cells); if (SIZE[fixed.cells[a]]) { list = area(a, fixed.cells[a], fixed.turns[a]); if (YARD.includes(fixed.cells[a]) && cells.includes(fixed.cells[a])) return { lack: 0, why: T('Такая постройка уже есть, второй не нужно') }; if (list.some(q => cells[q] !== '.' || busy(q))) return { lack: 0, why: T('На старом месте стоит другое, сначала уберите его') }; } }
    else { c = rootOf(c); k = cells[c]; if (SIZE[k]) list = area(c, k, turns[c]); }
    if (!lift && k === 'L' && !ruin(c) && axed.size > (count('L') - 1) * FARM.axe) return { lack: 0, why: T('Эта лесорубка уже вырубила лес. Сначала верните деревья') };
    const r = trade(() => { for (const q of list) { cells[q] = lift ? fixed.cells[q] : '.'; turns[q] = lift ? fixed.turns[q] : 0; hurt[q] = lift ? fixed.hurt[q] : 0; pots[q] = lift ? fixed.pots[q] : 0; fits[q] = lift ? fixed.fits[q] : 0; } });
    return r.lack ? r : { list, sum: r.sum, lift };
  }
  function undoMend(c) { c = rootOf(c); if (!mended(c)) return false; const bow = fixed.pots[c] === 4 && pots[c] === 2, fit = fixed.fits[c] > 15 && fits[c] === fixed.fits[c] - 16; trade(() => { if (fit) fits[c] = fixed.fits[c]; hurt[c] = fixed.hurt[c]; if (bow) pots[c] = 4; }); return true; }
  // тень от построек в точке: 0 тень, 1 солнце
  function shade(x, y, z) {
    for (let t = .7; t < 14; t += .7) { const a = Math.floor((x - t - X0 + M) * R), b = Math.floor((y + .12 * t - Y0 + M) * R); if (a < 0) break; if (a < S && b >= 0 && b < SH && top[(b * S + a) * 2]) { const i = Math.max(0, Math.min(N - 1, Math.floor((a / R - M) / CELL))), j = Math.max(0, Math.min(H - 1, Math.floor((b / R - M) / CELL))); if (top[(b * S + a) * 2] / 16 + bases[j * N + i] - 20 > z + .5 + .7 * t) return 0; } }
    return 1;
  }
  function commit() {
    const sum = cost(); if (!plan.size || sum > gold) return null;
    const done = [...plan.keys()]; plan.forEach((p, c) => { if (p.axe) { felled[c] = 1; axed.set(c, price('a')); return; } if (p.pot) { pots[c] = p.pot; return; } if (p.fit) { fits[c] = p.fit; return; } if (p.up) { turns[c] = p.d; return; } fits[c] = p.fix ? fits[c] & 15 : 0; if (!holds(p.k, pots[c])) pots[c] = 0; if (p.fix && pots[c] === 4) pots[c] = 2; cells[c] = p.k; turns[c] = p.d; hurt[c] = !p.fix && sameAs(c, p.k, p.d) ? fixed.hurt[c] : 0; }); gold -= sum; plan = new Map(); return done;
  }
  // замки, сохранённые на прежней площадке 12 на 12, переносятся на своё место на холме
  // раньше постройки были слабее: урон из старых записей пересчитываем на новую прочность
  const WAS = { 0: { w: 300, g: 400, t: 500 }, 2: { g: 540 } }, stronger = (s, cells, list) => { const was = WAS[s.hp || 0]; return !was || !Array.isArray(list) ? list : list.map((h, c) => was[cells[c]] && h > 0 ? h >= was[cells[c]] ? HP[cells[c]] : Math.floor(Math.floor(h) * HP[cells[c]] / was[cells[c]]) + h % 1 * (cells[c] === 'g' ? LEAF / 150 : 1) : h); };
  const fitsTo = l => l.map(v => v.toString(32)).join(''), fitsFrom = (t, k) => k.map((q, c) => { const v = typeof t === 'string' ? parseInt(t[c], 32) || 0 : 0; return q === 'w' ? v & 15 ? v : 0 : q === 'g' ? v & 1 ? v & 17 : 0 : 0; });
  let wasOld = false; const old12 = c => (Math.floor(c / 12) + 24) * N + c % 12 + 22;
  function grown(s) {
    wasOld = !!s && typeof s.cells === 'string' && s.cells.length === 144; if (!wasOld) return s;
    const str = (q, e) => { const o = Array(ALL).fill(e); [...q].forEach((v, c) => { o[old12(c)] = v; }); return o.join(''); }, arr = q => { const o = Array(ALL).fill(0); if (Array.isArray(q)) q.forEach((v, c) => { o[old12(c)] = v; }); return o; };
    const f = s.fixed && typeof s.fixed.cells === 'string' && typeof s.fixed.turns === 'string' && { cells: str(s.fixed.cells, '.'), turns: str(s.fixed.turns, 0), hurt: arr(s.fixed.hurt), pots: typeof s.fixed.pots === 'string' ? str(s.fixed.pots, 0) : undefined };
    return { ...s, cells: str(s.cells, '.'), turns: str(String(s.turns), 0), hurt: arr(s.hurt), pots: typeof s.pots === 'string' ? str(s.pots, 0) : undefined, old: typeof s.old === 'string' ? str(s.old, 0) : undefined, fixed: f || undefined };
  }
  // замок посреди боя, вместе с battle.js pack
  const pack = () => ({ stock, cells, turns, gold, level, felled, axed, fixed, hurt, before, pots, fits, plan, hewn, cut, wasOld, sets: { burnt, snapped, worn, lost } });
  const unpack = o => { ({ stock, cells, turns, gold, level, felled, axed, fixed, hurt, before, pots, fits, plan, hewn, cut, wasOld } = o); const to = { burnt, snapped, worn, lost }; for (const k in to) { to[k].clear(); for (const e of o.sets[k]) to[k] instanceof Map ? to[k].set(...e) : to[k].add(e); } };
  return {
    pack, unpack, N, H, CELL, X0, Y0, S, SH, M, init, site, chop, choppable, axesLeft, lumber, axe: axeAt, axed: c => axed.has(c) && cells[c] === '.' && trebAt(c) < 0, shut: c => shut[c], veil: c => veil[c], rim: c => rim[c] && !shut[c], tilt: c => high[c] - low[c], ford: c => ford[c], wood, rootOf: c => rootOf(c), get cut() { return cut; }, fitsAt, get trees() { return trees; }, set felledNow(q) { cut = q; }, farms, count, price, larder, gather, goods, market, own: own_, mendPlan, get stock() { return stock; }, FARM, SIZE, isNew: c => fixed.cells[c] !== cells[c], YARD, LONG, HUTS, SMALL, ARMS, heart: (c, k = cells[c], d = turns[c]) => center(c % N, Math.floor(c / N), k, d), half: (c, k = cells[c], d = turns[c]) => LONG.includes(k) ? d ? [2, 4] : [4, 2] : [(SIZE[k] || 1) * 2, (SIZE[k] || 1) * 2], area, rootOf, get felled() { return felled; }, base, baseOf, level: c => level[c], get bases() { return bases; }, old12, get wasOld() { return wasOld; }, KINDS, inside, parts, rebuildTop, tap, line, cost, commit, remove, shade, HP, REWARD, ruin, cracks, mendPrice, razed, mended, undoMend, mendAll, damaged, planMend, hit, freeze, thaw, wounds: () => hurt.reduce((s, h) => s + h, 0), pot: potOf, treb: c => { const a = trebAt(c); return a >= 0 && potOf(a) ? a : -1; }, wreck: c => burnt.add(c), snap: c => snapped.add(c), BOW_FIX, filled: c => cells[c] === 'm' ? Math.min(1, hurt[c] / HP.m) : 0, opened, barred, leafOut, hitLeaf, hitFit, fit: fitOf, bar: c => cells[c] === 'g' && (fitOf(c) || plan.has(c) && plan.get(c).fit) ? 1 : 0, frail: c => 'iy'.includes(cells[c]) && cells[c] !== '.' && !ruin(c), wood_: c => Math.min(1, hurt[c] / HP[cells[c]]), wear: c => cells[c] === 'g' ? Math.min(1, (leafOf(hurt[c]) + (fitOf(c) ? worn.get(c) || 0 : 0)) / (LEAF + (fitOf(c) ? FIT_HP.g : 0))) : 0, leafWear: c => Math.min(1, leafOf(hurt[c]) / LEAF), turn: c => turns[c], pay(n) { gold -= n; }, set busy(f) { busy = f; },
    get crag() { return crag; }, rocky: c => rock[c] === '1', hard: c => stony[c] === '1', mill: millAt, WHEEL, RIVER, saver, fallen,
    WHIM, extra, high: c => cells[c] === 'w' && !!(turns[c] & 1) && !ruin(c), talus: c => extra(c, 4) && !ruin(c), wicket: c => cells[c] === 'w' && turns[c] & 2 && !ruin(c) ? wicket(c % N, Math.floor(c / N)) : -1, whim, partPrice,
    get tool() { return tool; }, set tool(t) { tool = t; plan = new Map(); },
    get plan() { return plan; }, clearPlan() { plan = new Map(); }, restore(p) { plan = new Map(p); }, get gold() { return gold; }, get cells() { return cells; },
    has: k => cells.includes(k),
    save: () => ({ v: 1, hp: 3, map: 2, felled: (before && hewn.length ? felled.map((f, c) => hewn.includes(c) ? 0 : f) : felled).join(''), axed: [...axed], gold, stock: [stock.C, stock.L], cells: cells.join(''), turns: turns.join(''), hurt: before || hurt, pots: pots.join(''), fits: fitsTo(fits), fixed: { pots: fixed.pots.join(''), fits: fitsTo(fixed.fits), cells: fixed.cells.join(''), turns: fixed.turns.join(''), hurt: fixed.hurt } }),
    load(s) {
      s = grown(s); if (!s || s.v !== 1 || typeof s.cells !== 'string' || s.cells.length !== ALL || /[^.wgtmsiyKkCcLlFfZzANnVvJjOoЖж]/.test(s.cells) || !/^[0-7]+$/.test(s.turns) || s.turns.length !== ALL || !(s.gold >= 0)) return false;
      s = { ...s, hurt: stronger(s, s.cells, s.hurt), fixed: s.fixed && typeof s.fixed.cells === 'string' ? { ...s.fixed, hurt: stronger(s, s.fixed.cells, s.fixed.hurt) } : s.fixed };
      felled = Array(ALL).fill(0).map((_, c) => typeof s.felled === 'string' && s.felled[c] === '1' ? 1 : 0); axed = new Map(Array.isArray(s.axed) ? s.axed.filter(e => Array.isArray(e) && felled[e[0]] && e[1] >= 0 && e[1] < 100) : []); cells = [...s.cells]; turns = [...s.turns].map(Number); gold = Math.floor(s.gold); stock = { C: 0, L: 0 }; if (Array.isArray(s.stock)) ['C', 'L'].forEach((k, i) => { stock[k] = Math.max(0, Math.min(5000, Math.round(s.stock[i]) || 0)); }); before = null;
      hurt = cells.map((k, c) => HP[k] && Array.isArray(s.hurt) && s.hurt[c] > 0 ? Math.min(HP[k], +s.hurt[c]) : 0);
      const potsFrom = (t, k) => k.map((q, c) => typeof t === 'string' && '1234'.includes(t[c]) && holds(q, +t[c]) ? +t[c] : 0); pots = potsFrom(s.pots, cells); worn.clear(); lost.clear(); fits = fitsFrom(s.fits, cells);
      const f = s.fixed, old = c => typeof s.old === 'string' && s.old[c] === '1';        // old: запись прошлой версии
      fixed = blank();
      if (f && typeof f.cells === 'string' && f.cells.length === ALL && !/[^.wgtmsiyCcLlFfZzANnVvJjOoЖж]/.test(f.cells) && /^[0-7]+$/.test(f.turns) && f.turns.length === ALL && Array.isArray(f.hurt)) fixed = { cells: [...f.cells], turns: [...f.turns].map(Number), hurt: [...f.cells].map((k, c) => HP[k] && f.hurt[c] > 0 ? Math.min(HP[k], +f.hurt[c]) : 0), pots: potsFrom(f.pots, [...f.cells]), fits: fitsFrom(f.fits, [...f.cells]) };
      else cells.forEach((k, c) => { if (old(c) && !'.Kk'.includes(k)) { fixed.cells[c] = k; fixed.turns[c] = turns[c]; fixed.hurt[c] = hurt[c]; } });
      plan = new Map(); return true;
    },
    // простой замок для начала игры: ров с трёх сторон, справа его нет, это слабое место. squads: вид отряда и клетка прежней площадки 12 на 12
    START: START_GOLD, SIMPLE: { cells: '........................' + '.mmmmmm......mtwwwwt.....mw...sw.....mg.Kk.w.....mw.kk.w.....mws...w.....mtwwwwt....' + '....................................', turns: { 54: 0, 87: 2 }, big: [38], squads: [['archer', 50], ['archer', 86], ['sword', 63], ['sword', 89]] },
    reset() { felled.fill(0); axed.clear(); cells.fill('.'); turns.fill(0); hurt.fill(0); pots.fill(0); fits.fill(0); worn.clear(); lost.clear(); fixed = blank(); before = null; gold = START_GOLD; stock = { C: 0, L: 0 }; plan = new Map(); }
  };
})();
