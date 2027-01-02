'use strict';
{
// ---------------------------------------------------------------- мир и камера
// Карта нарисована заранее. Мировые оси x, y лежат на земле, z вверх.
// Экранные «метры» карты: u вправо, v вниз, начало в левом верхнем углу карты.
const PX = 35.2, MAPW = 160, MAPH = 3072 / PX;      // пикселей картинки на метр, размер карты
const S2 = Math.SQRT1_2, SIN = Math.sin(38 * Math.PI / 180), COS = Math.cos(38 * Math.PI / 180);
const C0 = { r: -10 * S2, up: SIN * -10 * S2 + COS * 5 };
const toU = (x, y) => (x - y) * S2 - C0.r + MAPW / 2;
const toV = (x, y, z) => MAPH / 2 - (SIN * (x + y) * S2 + COS * z - C0.up);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
const $ = id => document.getElementById(id);

const GROUND = null;                                 // высота точки пути берётся из карты высот

const view = $('view'), marks = $('marks');
// холст лежит внутри слоя, который ловит касания: после сна телефона холст берётся новый, а касания остаются
let pic = null;
const wipe = () => {
  const c = pic, g = G; pic = G = null; if (!c) return;      // память видеокарты отдаём сразу и явно, не дожидаясь уборки браузера
  if (g && !gl.isContextLost()) for (const t of [...Object.values(g).flat(), ...Object.values(g.spare).flat(), ...[...g.tiles.values()].flatMap(t => [t.clean, t.baked])]) if (t instanceof WebGLTexture) gl.deleteTexture(t);
  const e = gl && gl.getExtension('WEBGL_lose_context'); if (e && !gl.isContextLost()) e.loseContext(); c.width = c.height = 1; c.remove();
};
function easel() {
  wipe();
  const c = pic = document.createElement('canvas'); view.prepend(c);
  c.addEventListener('webglcontextlost', e => { e.preventDefault(); if (c === pic) G = null; }); c.addEventListener('webglcontextrestored', () => { if (c === pic) revive(); });
}
let gl, cssW = 1, cssH = 1, dpr = 1, minZ = 1, maxZ = 1;
const cam = { u: toU(-4, 12), v: toV(-4, 12, 6), z: 0 };   // z: CSS-пикселей на метр

function limit() {
  cam.z = clamp(cam.z, minZ, maxZ);
  const hw = cssW / 2 / cam.z, hh = cssH / 2 / cam.z;
  // карту можно увести из-под боковых меню, чтобы строить у самого края
  cam.u = clamp(cam.u, hw - edge.l / cam.z, MAPW - hw + edge.r / cam.z); cam.v = clamp(cam.v, hh - edge.t / cam.z, MAPH - hh);
}
let quality = 1, big = false;
// телефон лежит горизонтально: меню по бокам, карта между ними
const edge = { l: 0, r: 0, t: 0, wide: false };
function sides() {
  edge.wide = cssW >= cssH * 1.1; const war = document.body.classList.contains('war');
  if (edge.set !== edge.wide) { edge.set = edge.wide; if (edge.wide) { $('purse').append($('again')); $('top').append($('fight')); } else { $('line').prepend($('again')); $('line').append($('fight')); } }
  edge.t = edge.wide ? 0 : Math.max(8, SAFE.t) + 56; edge.l = edge.wide ? $('top').offsetWidth : 0; edge.r = edge.wide ? war ? $('war').offsetWidth + 8 : $('panel').offsetWidth : 0;
}
// вид до поворота телефона: повернули обратно, ничего не сдвинув, и он тот же
let held0 = null;
function resize() {
  const first = cam.z === 0, w0 = cssW, h0 = cssH;
  cssW = Math.max(1, view.clientWidth); cssH = Math.max(1, view.clientHeight);
  // 2.5 точки на пиксель: на экране с плотностью 3 разницы не видно, а рисовать на треть меньше
  dpr = Math.min(window.devicePixelRatio || 1, 2.5) * quality;
  const w = Math.round(cssW * dpr), h = Math.round(cssH * dpr); if (pic && (pic.width !== w || pic.height !== h)) { pic.width = w; pic.height = h; }
  minZ = Math.max(cssW / MAPW, cssH / MAPH);
  maxZ = Math.max(minZ * 3.4, 50 / (window.devicePixelRatio || 1));
  // компьютер и планшет: даже когда видна вся карта, солдат крупнее, чем на телефоне вблизи. Человечков там не прячем
  big = minZ >= 7 && Math.min(cssW, cssH) >= 560; document.body.classList.toggle('big', big);
  if (first) cam.z = minZ * 1.7; sides();
  if (first || w0 === cssW && h0 === cssH) { limit(); return; }
  const o = held0, same = o && o.u === cam.u && o.v === cam.v && o.z === cam.z, want = same ? o.want : { u: cam.u, v: cam.v, z: cam.z };
  Object.assign(cam, want); limit(); held0 = { u: cam.u, v: cam.v, z: cam.z, want };
}

// ---------------------------------------------------------------- загрузка
let done = 0, total = 0;
function progress(n) { done += n; $('bar').firstChild.style.transform = `scaleX(${clamp(done / total, 0, 1)})`; }
async function blob(name) {
  for (let t = 0; ; t++) {
    try {
      return await unpack(name);
    } catch (e) { if (t > 2) throw e; await new Promise(f => setTimeout(f, 500 * (t + 1))); }
  }
}
async function image(b) {
  const im = new Image(), url = URL.createObjectURL(b);
  im.src = url;
  try { await im.decode(); } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  return im;
}
const bitmap = b => window.createImageBitmap ? createImageBitmap(b).catch(() => image(b)) : image(b);

// ---------------------------------------------------------------- отряды
let land;
function groundZ(x, y) {
  const fx = clamp(x - land.x0, 0, land.w - 1.001), fy = clamp(y - land.y0, 0, land.h - 1.001);
  const i = fx | 0, j = fy | 0, a = fx - i, b = fy - j, k = j * land.w + i, z = land.z;
  return ((z[k] * (1 - a) + z[k + 1] * a) * (1 - b) + (z[k + land.w] * (1 - a) + z[k + land.w + 1] * a) * b) / 20;
}
function sunlit(x, y) {
  const i = Math.round(x - land.x0), j = Math.round(y - land.y0);
  return i < 0 || j < 0 || i >= land.w || j >= land.h ? 1 : +(land.lit[j * land.w + i] === '1');
}
const dark = (x, y, z) => (z > groundZ(x, y) + 1 || sunlit(x, y)) && Castle.shade(x, y, z);
// ---------------------------------------------------------------- звук: чем ближе камера, тем громче бой
const ear = () => [cssW / 2 / cam.z, .3 + .7 * Math.min(1, Math.max(0, Math.log(cam.z / minZ) / Math.log(4)))];
const LOUD = typeof Sound !== 'undefined';   // без sound.js игра идёт молча, кнопки нет
const TROOPS = LOUD && true;                   // звук при выборе отряда и приказе. Убрать только его: false вместо true
const BIRDS = .04; let humAt = 0, met = false, fray = -99;                    // met: в этом бою враг уже дошёл до обороны
function sounds() {
  const list = Battle.heard(); if (!LOUD || !Sound.on) return;
  if (Battle.mode !== 'battle') { if (Math.abs(clock - humAt) > .25) { humAt = clock; Sound.hum('~crowd', 0); Sound.hum('~clash', 0); Sound.hum('~birds', BIRDS); } return; }      // мирное время: тихие птицы
  const [R, near] = ear(); if (list.length) fray = clock;      // бьются или стреляют: птицы едва слышны (в рубке молчат) и возвращаются, когда шесть секунд тихо
  if (!met && list.some(l => l[0] === 'sword' || l[0] === 'shield' || l[0] === 'bow')) { met = true; Sound.play('call', .5, .4); }      // приступ начался
  if (Math.abs(clock - humAt) > .25) { humAt = clock; roar(R, near); }
  for (const [k, x, y, vol] of list) { const u = toU(x, y) - cam.u, v = toV(x, y, groundZ(x, y)) - cam.v; Sound.play(k === 'crack' && vol > 1 ? 'stone' : k, Math.hypot(u, v) / R, u / R, near, Math.min(1, vol)); }      // выбитые ворота грохочут, как камень
}
// гул боя: голоса войска и далёкая рубка. Голоса только вместе с рубкой: на марше одни они звучали как мычание. Издали слышен целиком, вблизи тем громче, чем ближе рубка к середине экрана
function roar(R, near) {
  let crowd = 0, clash = 0; const walkers = []; if (!Battle.result) for (const m of Battle.men) {
    if (m.dead || m.hide > 0) continue; const fights = m.foe && m.act > 0; if (m.team && m.walks && !fights) walkers.push(m); if (!m.team && !fights) continue;
    const u = toU(m.x, m.y) - cam.u, v = toV(m.x, m.y, 0) - cam.v, k = 1 / (1 + (u * u + v * v) / (R * R) * .5); crowd += k * (fights ? 2 : 1); if (fights) clash += k;
  }
  const heat = Math.min(1, clash / 6);
  Sound.hum('~birds', heat ? 0 : BIRDS * (clock - fray < 6 ? .3 : .8)); Sound.hum('~crowd', heat * .34 * Math.sqrt(Math.min(1, crowd / 90)) * (.65 + .35 * near)); Sound.hum('~clash', .34 * Math.sqrt(Math.min(1, clash / 26)) * (.6 + .4 * near)); tramp(walkers, heat, R, near);
}
// враг идёт, а схватки ещё нет: птицы, скрип едущих машин, латы, изредка команда голосом или рожком издали. Всё вразнобой, без петли
const pacing = { seen: -9 }, spots = new WeakMap();
function tramp(walkers, heat, R, near) {
  const some = a => a[Math.random() * a.length | 0], soon = (a, b) => clock + a + Math.random() * (b - a), at = (k, m, vol, far = 1) => { const u = toU(m.x, m.y) - cam.u, v = toV(m.x, m.y, 0) - cam.v; Sound.play(k, Math.hypot(u, v) / R * far, u / R, near, vol); };
  const rolls = Battle.engines.filter(e => { const p = spots.get(e), go = p && !e.dead && !e.gone && Math.hypot(e.x - p[0], e.y - p[1]) > .03; spots.set(e, [e.x, e.y]); return go && e.team !== 0; });
  if (heat > .5 || !walkers.length && !rolls.length) return;
  if (clock - pacing.seen > 6) { pacing.creak = soon(1, 3); pacing.mail = soon(.5, 2); pacing.order = soon(9, 16); pacing.sign = soon(24, 45); } pacing.seen = clock;
  const calm = 1 - heat;
  if (clock > pacing.creak) { if (rolls.length) at('creak', some(rolls), calm); pacing.creak = soon(1.8, 6); }
  if (!walkers.length) return;
  if (clock > pacing.mail) { at('mail', some(walkers), calm * Math.min(1, .45 + walkers.length / 60)); pacing.mail = soon(.7, 3.2); }
  if (heat || walkers.length < 5) return;
  if (clock > pacing.order) { at('order', some(walkers), 1, .5); pacing.order = soon(18, 38); pacing.sign = Math.max(pacing.sign, clock + 7); }
  else if (clock > pacing.sign) { at('sign', some(walkers), 1, .5); pacing.sign = soon(45, 80); pacing.order = Math.max(pacing.order, clock + 7); }
}
function setSound(on) { Sound.turn(on); $('sound').setAttribute('aria-pressed', on); }
// шаг боя и места солдат на экране
function march(dt) {
  Battle.tick(dt); sounds();
  for (const e of Battle.news()) if (e.lord) note(T`Король врага убит! Его войско пало духом, а вам ${e.lord} золота после победы`, 6500); else if (e.turn) note(e.squad ? T('Отряд врага потерял многих под стеной и отходит') : e.back ? T('Враг понял, что здесь его бьют. Он отходит и ударит иначе') : T('Враг потерял здесь отряд и ищет другое место'), 5000); else if (e.courtSeen) note(T('Лагерь короля врага рядом. Его стерегут рыцари и копейщики'), 4500); else if (e.rope) note(T('Диверсанты лезут по скале! Они откроют ворота изнутри'), 5000); else if (e.gap !== undefined) note(T('Стена пробита. Ближние отряды бегут к пролому'), 3500); else if (e.raid) { if (LOUD) Sound.play('call', .5, .4); plate(T`<b>Приступ ${e.raid} из ${e.of}</b><span>${troops_([...e.men].map(k => Battle.LETTER[k]))}</span>`); hudAt = ''; } else if (e.boats) note(T('Часть пехоты плывёт на лодках. Она высадится на песчаном берегу'), 4500); else if (e.rout) note(T('Враг понял, что замок не взять, и бежит с поля'), 4000); else if (e.winch !== undefined) note(T('Враг внутри и бежит открывать ворота. Остановите его'), 4000); else if (e.unbar !== undefined) note(T('Враг открыл ворота изнутри'), 4500); else if (e.sap) note(T('Враг поставил навес и роет подкоп под стену. Остановит вылазка'), 5000); else if (e.sapFire) note(T('Подкоп дошёл до стены, враг жжёт подпорки. Сейчас она рухнет'), 5000); else if (e.deck) note(T('Осадная башня у стены, мостик опущен. Враг выходит прямо на стену'), 5000); else if (e.toppled) note(T('Осадная башня врага рухнула'), 3500); else if (e.sapEnd) note(T('Навес разбит, подкоп остановлен'), 3500); else if (e.spied !== undefined) note(T('Враг заметил калитку и будет её рубить'), 3500); else if (e.spiedOut !== undefined) note(T('Враг выломал калитку'), 3500); else if (e.grate !== undefined) note(T('Створки выбиты, решётка держит'), 3500); else if (e.logs !== undefined) note(T('Пролом завалили брёвнами'), 3000); else if (e.logsOut !== undefined) note(T('Завал разбит, пролом открыт'), 3000); else if (e.burned) { burnt.add(e.c); rebuilt([e.c]); const what = Castle.KINDS[e.burned].name.toLowerCase(); note(e.burned === 'A' ? T('Враг разрушил колодец. После боя можно построить заново') : T`Враг сжёг: ${what}. После боя можно построить заново`, 4000); } else if (e.snapped) note(T('Ваш большой арбалет сломан'), 3500); else if (e.stormed) note(T('Дверь башни выбита. Лестница узкая, враг входит по одному'), 4000); else if (e.seized) note(T('Король в плену! Враг ведёт его к лагерю. Перебейте конвой, и он свободен'), 6000); else if (e.freed) note(T('Король отбит и снова с вами'), 4500); else if (e.away) note(T('Короля увели. После победы за него попросят выкуп'), 5000); else if (e.slain) note(T('Король погиб! Люди рядом бегут, остальные пали духом'), 6000); else if (e.kept) { crownOver(e.kept); if (Battle.kept === 1) note(T`${NAME[e.kept.kind]} хотели бежать, но король рядом, и они остались`, 5000); } else if (e.call) { if (LOUD) Sound.play('call', .5, .4); note(T`Король кричит боевой клич! Отряды рядом с ним ${Battle.CRY.time} секунд бьют сильнее`, 5500); } else if (e.fear) note(T`${NAME[e.fear.kind]} дрогнули: это новички, и половина погибла. Отбегут к башне и вернутся сами`, 5000); else if (e.fell) { rebuilt([e.c]); if (e.roof) note(T('Галерея на стене разрушена'), 2500); } else if (!e.leaf) cracked(e.c);
  for (const e of Battle.engines.concat(Battle.trebs)) {
    e.d = e.x + e.y; e.mu = toU(e.x, e.y); e.mv = toV(e.x, e.y, e.z); e.u = e.mu; e.v = e.mv - 3;
    for (const m of e.crew) { m.u = toU(m.x, m.y); m.v = toV(m.x, m.y, m.z); m.d = m.x + m.y; }
  }
  for (const e of Battle.boats) { e.mu = toU(e.x, e.y); e.mv = toV(e.x, e.y, e.z); e.d = e.x + e.y; for (const m of e.crew) { m.u = toU(m.x, m.y); m.v = toV(m.x, m.y, m.z); m.d = m.x + m.y; } }
  for (const b of Battle.bows) { b.d = b.x + b.y; b.mu = toU(b.x, b.y); b.mv = toV(b.x, b.y, b.z); }
  for (const p of Battle.pots) { p.u = toU(p.x, p.y); p.v = toV(p.x, p.y, p.z); p.d = p.x + p.y; }
  for (const p of Battle.folk) { p.u = toU(p.x, p.y); p.v = toV(p.x, p.y, p.z); p.d = p.x + p.y; }
  for (const m of Battle.men) { m.u = toU(m.x, m.y); m.v = toV(m.x, m.y, flat ? groundZ(m.x, m.y) : m.z); m.d = m.x + m.y; }
  for (const q of Battle.squads) {
    // значок стоит над серединой отряда, а у растянувшегося над одним из солдат
    const live = q.men.filter(m => !m.dead && !(m.hide > 0)); q.left = live.length; if (!live.length) continue;
    const c = live[live.length >> 1]; let u = 0, v = 0;
    for (const m of live) { u += m.u / live.length; v += m.v / live.length; }
    if (Math.hypot(u - c.u, v - c.v) > 5) { u = c.u; v = c.v; }
    if (q.placed) { const k = Math.min(1, dt * 5); q.u += (u - q.u) * k; q.v += (v - q.v) * k; } else { q.u = u; q.v = v; q.placed = true; }
  }
}

// ---------------------------------------------------------------- рисование
const TILE_VS = `#version 300 es
uniform vec4 box,cam;uniform vec4 tex;out vec2 uv,mp;
void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1);mp=box.xy+box.zw*c;uv=tex.xy+tex.zw*c;gl_Position=vec4((mp.x-cam.x)*cam.z,(cam.y-mp.y)*cam.w,0,1);}`;
const TILE_FS = `#version 300 es
precision highp float;uniform sampler2D img,hgt;uniform float time;uniform vec2 size;uniform float wet;in vec2 uv,mp;out vec4 o;
void main(){vec3 c=texture(img,uv).rgb;
if(wet>0.){float h=texture(hgt,mp/size).r*255.;if(h<1.5){float river=step(h,.5);
 vec2 q=vec2(mp.x*.80+mp.y*.6,mp.y*1.3-mp.x*.62);float t=time*mix(.35,1.,river);
 float a=sin(q.x*1.1-t*1.5+sin(q.y*2.3+t*.6)*1.4)+sin(q.x*2.7-t*2.3+q.y*3.1+sin(q.x*.7)*2.)*.8+sin(q.y*5.3+t*1.1+q.x*.9)*.5;
 c*=1.+a*mix(.012,.035,river);c+=vec3(.55,.66,.68)*smoothstep(1.75,2.3,a)*mix(.03,.13,river);}}
o=vec4(c,1);}`;
const MAN_VS = `#version 300 es
layout(location=0) in vec4 a;layout(location=1) in vec4 b;layout(location=2) in vec4 fit;uniform vec4 cam;uniform float shade;uniform sampler2D hgt,img;out vec2 uv,mp;out vec3 hz;out vec2 tone;flat out float who,red;
float over(float up){float h=texelFetch(hgt,ivec2(clamp((a.xy-vec2(0.,up*.788))*35.2,vec2(0),vec2(5631.,3071.))),0).r*255.;return step(a.z+up+.45,(h-2.)/8.-3.);}
const vec2 CELL=vec2(128.,160.)/35.2;const float FOOT=.85;
void main(){vec2 c=mix(fit.xy,fit.zw,vec2(gl_VertexID&1,gl_VertexID>>1));float f=abs(b.x)-1.;vec2 org=vec2(mod(f,2048.),floor(f/2048.))*2.;      // b.x: где кадр в листе, со знаком минус: синее стало красным
vec2 l=vec2((c.x-.5)*CELL.x,(1.-c.y)*CELL.y-FOOT)*b.y;vec2 p;float h=l.y/.788;
if(shade>.5){p=a.xy+vec2(l.x*.8+h*1.131,-h*.548-l.x*.2);hz=vec3(a.z,0.,0.);}
else{p=a.xy+vec2(l.x,-l.y);hz=vec3(a.z+h,-h,a.z);}
mp=p;who=a.w>.5&&a.w<2.5&&over(1.9)+over(1.2)<1.5?0.:a.w;red=b.x<0.?1.:0.;tone=vec2(b.z,b.w);uv=(org+(c-fit.xy)*vec2(128.,160.))/vec2(textureSize(img,0));gl_Position=vec4((p.x-cam.x)*cam.z,(cam.y-p.y)*cam.w,0,1);}`;
const MAN_FS = `#version 300 es
precision highp float;uniform sampler2D img,hgt,clean;uniform float shade,fade,fine,xray;uniform vec2 size;in vec2 uv,mp;in vec3 hz;in vec2 tone;flat in float who,red;out vec4 o;
float seen(vec2 p){float h=texelFetch(hgt,ivec2(clamp(p,vec2(0),vec2(textureSize(hgt,0))-1.)),0).r*255.;h=h<.5?-.9:h<1.5?6.:(h-2.)/8.-3.;
 return shade>.5?step(h,hz.x+.7)*step(hz.x-1.3,h):step(h,hz.x+.45);}
void main(){vec4 c=texture(img,uv,shade>.5?1.:-.4);if(c.a<.02)discard;
if(red>.5)c.rgb=mix(c.rgb,vec3(c.b*1.05,c.g*.42,c.r*.45),smoothstep(.03,.13,(c.b-c.r)/c.a));
vec2 s=vec2(textureSize(hgt,0)),q=mp/size*s-.5,f=fract(q),i=floor(q)+.5;
float v=fine<.5||shade>.5?seen(floor(q+.5)+.5)*fade:mix(mix(seen(i),seen(i+vec2(1,0)),f.x),mix(seen(i+vec2(0,1)),seen(i+vec2(1,1)),f.x),f.y)*fade;
// ноги и тень павшего на стене не свисают поверх каменной кладки
if(who<.5&&(shade>.5||hz.y>.12)){float h=(texelFetch(hgt,ivec2(q+.5),0).r*255.-2.)/8.-3.,b=(texelFetch(clean,ivec2(q+.5),0).r*255.-2.)/8.-3.;if(h>b+.4&&h<(shade>.5?hz.x-.35:hz.z-.16))discard;}
if(shade>.5)o=vec4(0,0,0,c.a*v*.58*tone.y);
else{float sel=step(5.,tone.x);vec3 k=c.rgb*(tone.x-10.*sel)*mix(vec3(.52,.56,.64),vec3(1),tone.y);if(who>2.5)k=mix(k,vec3(.93,.97,1.)*c.a,.62);if(sel>.5)k=mix(k*1.25,vec3(1.,.8,.2)*c.a,.32+.6*(1.-smoothstep(.55,.92,texture(img,uv,2.2).a)));o=vec4(k,c.a)*v;
// закрытый постройкой солдат виден контуром сквозь камень; деревья и склоны прячут его по-прежнему
float hid=fade-v;if(who>.5&&hid>.01&&(xray>.5||who>2.5)){float h=(texelFetch(hgt,ivec2(q),0).r*255.-2.)/8.-3.,b=(texelFetch(clean,ivec2(q),0).r*255.-2.)/8.-3.;
 if(h>b+.4){
  float a=smoothstep(.25,.7,c.a),e=a*(1.-smoothstep(.55,.92,texture(img,uv,2.6).a));vec3 t=who>2.5?vec3(.95,.98,1.):who>1.5?vec3(1.,.27,.16):sel>.5?vec3(1.,.8,.2):vec3(.30,.62,1.);
  o+=vec4(t,1)*max(a*.16,e*.8)*hid;}}}}`;
// таран и катапульта: картинка вместе со своей тенью
const ENG_VS = `#version 300 es
uniform vec4 box,cam,tex;uniform vec2 foot;out vec2 uv,mp;out float z;
void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1);mp=box.xy+box.zw*c;uv=tex.xy+tex.zw*c;z=foot.x+max(0.,foot.y-mp.y)/.788;gl_Position=vec4((mp.x-cam.x)*cam.z,(cam.y-mp.y)*cam.w,0,1);}`;
const ENG_FS = `#version 300 es
precision highp float;uniform sampler2D img,hgt;uniform float fade;in vec2 uv,mp;in float z;out vec4 o;
void main(){vec4 c=texture(img,uv);if(c.a<.01)discard;float h=texelFetch(hgt,ivec2(mp*35.2),0).r*255.;h=h<.5?-.9:h<1.5?6.:(h-2.)/8.-3.;if(h>z+.6)discard;o=c*fade;}`;
// приставные лестницы и стрелы: полоски из двух треугольников. a: место на карте и высота, b: поперёк, вдоль в метрах, что это
const BAR_VS = `#version 300 es
layout(location=0) in vec3 a;layout(location=1) in vec3 b;uniform vec4 cam;out vec2 mp;out vec3 q;out float z;void main(){mp=a.xy;z=a.z;q=b;gl_Position=vec4((a.x-cam.x)*cam.z,(cam.y-a.y)*cam.w,0,1);}`;
// круг храбрости короля: штрихи по земле
function ring(add, x, y, R = Battle.ROYAL.r) { const n = 44, at = a => { const X = x + Math.cos(a) * R, Y = y + Math.sin(a) * R; return [X, Y, groundZ(X, Y) + .12]; }; for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = a + 6.2832 / n * .62; add(at(a), at(b), Math.cos((a + b) / 2), Math.sin((a + b) / 2), Math.max(.4, 2.6 / cam.z), 2.15); } }
const BAR_FS = `#version 300 es
precision highp float;uniform sampler2D hgt;uniform float fade;in vec2 mp;in vec3 q;in float z;out vec4 o;
float fh(vec2 p,float n){p.y=mod(p.y,n);return fract(sin(dot(p,vec2(12.9,78.2)))*437.5);}
float fn(vec2 p,float n){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return mix(mix(fh(i,n),fh(i+vec2(1,0),n),f.x),mix(fh(i+vec2(0,1),n),fh(i+vec2(1,1),n),f.x),f.y);}
void main(){float h=texelFetch(hgt,ivec2(mp*35.2),0).r*255.;h=h<.5?-.9:h<1.5?6.:(h-2.)/8.-3.;if(h>z+.5)discard;
if(q.z>29.5){float K=floor(q.z)-30.,x=abs(q.x-.5)*2.,y=q.y,w=max(fwidth(q.x)*2.,.001),v=max(fwidth(y),.001),big=step(1.5,K),dead=step(.2,fract(q.z)),bolt=step(.5,K);
float s=max(mix(.2,.34,big),w*.95),a=(1.-smoothstep(s-w*.5,s+w*.5,x))*step(y,.93);vec3 c=mix(vec3(.26,.175,.095),vec3(.74,.56,.34),clamp(.75-(q.x-.5)*2.8,0.,1.));if(big>.5)c*=1.-.45*smoothstep(.02,.0,abs(abs(y-.55)-.1)-.012);
float t=mix(.27,.21,bolt),f=(1.-smoothstep(.92-w,.92,x))*smoothstep(.0,v*1.5,y-(1.-x)*-.0-x*.05)*(1.-smoothstep(t-v,t+v,y+x*.07));vec3 p=mix(vec3(.93,.89,.78),vec3(.62,.55,.44),step(.5,fract(y*26.+x*.9))*.55);p=mix(p,vec3(.72,.12,.07),smoothstep(t-.075,t-.065,y));float far=smoothstep(.35,.7,w);c=mix(c,p,f*max(step(s,x+.0001),far));a=max(a,f);
float hb=mix(.80,.84,bolt)-far*.06,hw=(1.-y)/(1.-hb),hd=step(hb,y)*(1.-dead)*(1.-smoothstep(max(hw*mix(.72,.80,big),w*1.1)-w*.8,max(hw*mix(.72,.80,big),w*1.1),x));c=mix(c,mix(vec3(.26,.27,.30),vec3(.80,.83,.88),clamp(.62-(q.x-.5)*2.2,0.,1.)),hd);a=max(a*(1.-step(hb,y)*(1.-dead)),hd);if(dead>.5)a*=step(y,.88);o=vec4(c,1)*a;return;}
if(q.z>23.9){float f=fract(q.z);if(q.z<25.){vec2 e=abs(q.xy-.5)*2.;float n=sin(mp.x*9.)*sin(mp.y*11.)*.08+sin(mp.x*3.1+mp.y*2.3)*.1,a=1.-smoothstep(.78,1.,max(e.x,e.y)+n);o=vec4(vec3(.27,.20,.125)*(1.+n*1.6)*a,a);return;}
float x=abs(q.x-.5)*2.,st=.75+.25*sin(q.x*42.+sin(q.y*9.)*1.5),t=smoothstep(.03,0.,abs(abs(q.y-.5)-.24)-.012),a=1.-smoothstep(.86,1.,x);vec3 c=mix(vec3(.25,.18,.10),vec3(.46,.35,.20),f)*st*(1.1-.55*x*x);c=mix(c,vec3(.16,.11,.07),t*.8);o=vec4(c*a,a);return;}
if(q.z>19.5){float K=floor(q.z),f=fract(q.z);vec2 e=(q.xy-.5)*2.;float d=length(e);
if(K<20.5){float y=q.y,v=fn(vec2(q.x*3.+1.,y*2.-f*4.),4.)*.62+fn(vec2(q.x*7.,y*4.-f*8.),8.)*.38,b=smoothstep(.34,0.,y),h=v*1.5*(1.-e.x*e.x)+.12-y*1.05-e.x*e.x*(.45+b*.9)-b*b*.75,a=smoothstep(.0,.3,h),t=clamp(h*1.35,0.,1.);vec3 c=mix(vec3(.55,.07,.01),vec3(.98,.40,.05),smoothstep(.08,.5,t));c=mix(c,vec3(1.,.80,.36),smoothstep(.55,.95,t));o=vec4(c*a*.9,a*.42);return;}
if(K<21.5){float r=d+.13*sin(atan(e.y,e.x)*5.+2.)+.07*sin(atan(e.y,e.x)*11.),a=1.-smoothstep(.6,1.,r);o=vec4(vec3(1.,.36,.06)*a*(1.-r*.6)*f*.9+vec3(.05,.04,.035)*a*.7,a*.72);return;}
if(K<22.5){float a=smoothstep(1.,.05,d)*f*.9;o=vec4(vec3(.16,.145,.13)*a,a);return;}
float a=(1.-smoothstep(.2,1.,d))*(f<.01?1.:f);o=vec4(mix(vec3(.75,.16,.02),vec3(1.,.62,.18),a*a)*a,a*.8);return;}
if(q.z>9.5){float k=floor(q.z+.5)-10.;vec2 e=(q.xy-.5)*2.;if(k>8.5){float d=length(e);o=vec4(.05,.035,.025,1)*(1.-smoothstep(.75,1.,d));return;}
if(k>6.5){vec2 w=fwidth(q.xy);float side=step(.2,abs(e.x)*.5+.02),n=fract(q.y*5.),rung=step(.3,n)*step(n,.7);vec3 c=mix(vec3(.13,.09,.05),vec3(1.,.80,.42),max(step(.32,abs(e.x)*.5)*step(abs(e.x)*.5,.44),rung*step(abs(e.x)*.5,.38)));o=vec4(c,1)*(k>7.5?.45:1.);return;}
float foe=step(1.5,k)*step(k,3.5),top=mod(k,2.),d=foe>.5?(abs(e.x)+abs(e.y))*.98:length(e)*1.12;if(k>5.5)d=max(abs(e.x),abs(e.y));float w=fwidth(d);
vec3 c=k>5.5?vec3(.50,.09,.05):foe>.5?vec3(.90,.19,.11):k>3.5?vec3(1.,.80,.16):vec3(.18,.46,.96);c=mix(c,top>.5?vec3(1.,.98,.92):vec3(.07,.06,.05),smoothstep(-w,w,d-(top>.5?.56:.76)));if(top>.5)c=mix(c,vec3(.07,.06,.05),smoothstep(-w,w,d-.9));
o=vec4(c,1)*(1.-smoothstep(1.-w,1.,d));return;}
if(q.z>8.&&q.z<9.){float x=(q.x-.5)*2.,w=min(fwidth(x)*1.2,.6),a=1.-smoothstep(1.-w,1.,abs(x)),r=sqrt(max(0.,1.-x*x)),g=sin(x*9.+sin(q.y*2.3)*1.2)*.07+sin(x*21.+q.y*1.1)*.05;vec3 c=mix(vec3(.21,.145,.085),vec3(.66,.49,.30),clamp(r*.62-x*.30+.12,0.,1.))*(1.+g);c=mix(c,vec3(.70,.55,.36),smoothstep(.22,.1,q.y)*.55);o=vec4(c*fract(q.z)*1.35*a,a);return;}
if(q.z>6.99){float n=q.y/.36,i=floor(n),f=fract(n),v=fract(sin(i*12.9)*43.7),k=fwidth(n),l=smoothstep(0.,.09+k,f)*smoothstep(0.,.09+k,1.-f),e=smoothstep(.06,.09,min(q.x,1.-q.x));
 vec3 c=mix(vec3(.33,.235,.14),vec3(.50,.375,.24),v)*(.9+.12*sin(q.x*31.+v*40.));c*=mix(.42,1.,l);c=mix(vec3(.23,.16,.095),c,e);float s=step(abs(fract(q.y/1.9)-.5),.05);c=mix(c,vec3(.17,.165,.16),s*.85);o=vec4(c*fract(q.z)*1.15,1);return;}
if(q.z>5.5){float d=length(q.xy-.5)*2.,a=smoothstep(1.,.05,d)*fract(q.z)*.8;o=vec4(.60,.55,.47,1)*a;return;}
if(q.z>4.5){vec2 k=(q.xy-.5)*2.;float d=length(k),w=fwidth(d),a=1.-smoothstep(.9-w,.9,d+.08*sin(atan(k.y,k.x)*5.));o=vec4(vec3(.55,.52,.47)*(.62-.3*k.x+.35*k.y),1)*a;return;}
if(q.z>2.5){float d=length(q.xy-.5)*2.,w=fwidth(d),a=smoothstep(.62-w,.62+w,d)*(1.-smoothstep(1.-w,1.,d));o=vec4(q.z>3.5?vec3(.72,.9,1.):vec3(1.,.84,.32),1)*a*.95;return;}
if(q.z>1.5){vec2 e=min(q.xy,1.-q.xy),w=fwidth(q.xy);float l=1.-min(smoothstep(.012,.012+w.x*1.5,e.x),smoothstep(.012,.012+w.y*1.5,e.y));float t=fract(q.z);vec3 c=t>.25?vec3(1.,.42,.10):t>.1?vec3(1.,.80,.16):vec3(.55,.98,.28);o=vec4(c,1)*mix(.36,.95,l);return;}
if(q.z>.5){o=vec4(.16,.12,.08,1)*fade;return;}
float w=fwidth(q.x),r=smoothstep(.30-w,.30+w,abs(q.x-.5)),e=1.-smoothstep(.5-w,.5,abs(q.x-.5)),y=abs(fract(q.y/.42)-.5)*.42,k=fwidth(q.y),s=1.-smoothstep(.055-k*.5,.055+k,y),a=max(r*e,s*step(abs(q.x-.5),.42));
vec3 c=mix(vec3(.36,.25,.15),vec3(.56,.42,.27),clamp((q.x-.2)*1.3,0.,1.));c*=.86+.2*sin(q.y*5.+q.x*3.);o=vec4(c,1)*a*fade;}`;
// ---- постройки. Они впечатываются в куски карты один раз, когда что-то изменилось,
// поэтому в каждом кадре рисуются те же готовые картинки, что и без замка.
const WORLD = `#version 300 es
precision highp float;precision highp int;
uniform sampler2D top,hgt,base,clean;uniform float roof;const vec2 GRID=vec2(${Castle.X0}.,${Castle.Y0}.),ORG=GRID-${Castle.M}.,SPAN=vec2(${Castle.S / 8}.,${Castle.SH / 8}.);
// zg: высота площадки под клеткой, от неё отсчитан вид сверху top
float zg(vec2 p){return texelFetch(base,clamp(ivec2(floor((p-GRID)/4.)),ivec2(0),ivec2(${Castle.N - 1},${Castle.H - 1})),0).r*255.-20.;}
float dec(float c){c*=255.;return c<.5?-.9:c<1.5?6.:(c-2.)/8.-3.;}
vec2 topAt(vec2 p){vec2 q=(p-ORG)/SPAN;if(q.x<0.||q.y<0.||q.x>1.||q.y>1.)return vec2(0);vec2 t=texture(top,q).rg;return vec2(t.r*15.94,t.g*2.55);}
vec2 ground(vec2 P,float z){vec2 m=P/35.2;float r=m.x-80.-7.07107,d=(43.63636-m.y-.41260-.788011*z)/.615661;return vec2(r+d,d-r)*.70710678;}
float sun(vec3 p,float t0){float s=1.;for(float t=t0;t<22.;t+=.24){float h=p.z+.7*t;vec2 q=p.xy+t*vec2(-1.,.12);if(h>roof||q.x<ORG.x+4.)break;
 float o=topAt(q).r;if(o>0.){float w=.12+t*.03;s=min(s,1.-smoothstep(-w,w,o+zg(q)-h));if(s<.01)return 0.;}}return s;}
float leafy(vec2 p){float n=texelFetch(top,clamp(ivec2((p-ORG)*8.),ivec2(0),ivec2(SPAN*8.)-1),0).r*255.;return mod(floor(n+.5),2.)>.5?.3:1.;}
float open(vec3 p){float a=0.;for(int i=0;i<8;i++){float k=float(i)*.7854+.3;vec2 e=vec2(cos(k),sin(k));for(int j=1;j<3;j++){float r=float(j)*.85;vec2 q=p.xy+e*r;float o=topAt(q).r;if(o>0.)a+=clamp((o+zg(q)-p.z)/(r*1.6),0.,1.)*leafy(q);}}return 1.-.62*a/16.*1.6;}
float land(vec2 P){return dec(texelFetch(clean,ivec2(clamp(P,vec2(0),vec2(5631.,3071.))),0).r);}
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){return noise(p)*.5+noise(p*2.1+7.)*.27+noise(p*4.3+3.)*.15+noise(p*8.7)*.08;}
float bank(vec2 p){float d=topAt(p).g,g=zg(p);return d<=0.?g:g-2.*smoothstep(.1,1.25,d+(fbm(p*1.3)-.5)*.55+(noise(p*.42)-.5)*.75-.2);}
// луч взгляда входит в ров на уровне земли и упирается в воду или в откос; w: 1 вода, 2 откос, 0 нет рва
vec3 ditch(vec2 P,out float w){float z=land(P);vec2 a=ground(P,z);float g=zg(a);w=0.;if(topAt(a).g<=0.||bank(a)>g-.12||abs(z-g)>2.)return vec3(a,z);
 vec2 p=a;float z0=z;for(int i=0;i<70;i++){z-=.05;p=a+(z0-z)*vec2(.90506);float l=zg(p)-1.;if(z<=l){w=1.;return vec3(p,z);}if(bank(p)>=z){w=2.;return vec3(p,z);}}
 w=1.;return vec3(p,z);}`;
const AREA_VS = `#version 300 es
uniform vec4 box,win;uniform vec4 tex;out vec2 P,uv;
void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1);P=box.xy+box.zw*c;uv=tex.xy+tex.zw*c;gl_Position=vec4((P-win.xy)/win.zw*2.-1.,0,1);}`;
const COPY_FS = `#version 300 es
precision highp float;uniform sampler2D img;in vec2 uv;out vec4 o;void main(){o=texture(img,uv);}`;
// вода рва на холме помечена кодом 1 (там она блестит), в других местах записана её настоящая высота
const DITCH_H_FS = WORLD + `in vec2 P;out vec4 o;void main(){float w;vec3 p=ditch(P,w);if(w<.5)discard;o=vec4(w<1.5&&zg(p.xy)>=6.?1./255.:(floor((p.z+3.)*8.+.5)+2.)/255.);}`;
const PART_H_FS = `#version 300 es
precision highp float;uniform sampler2D info;uniform float rise;in vec2 uv;out vec4 o;void main(){float z=texture(info,uv).r*255.;if(z<1.)discard;o=vec4((z+rise)/255.);}`;
const GROUND_FS = WORLD + `uniform sampler2D img;uniform float moat;in vec2 P,uv;out vec4 o;
vec3 look(vec2 P,vec3 c){float w;vec3 p=ditch(P,w);
if(w>.5){float d=topAt(p.xy).g;vec2 e=vec2(.35,0);vec2 g=vec2(bank(p.xy+e)-bank(p.xy-e),bank(p.xy+e.yx)-bank(p.xy-e.yx))/.7;float s=sun(p,.2);
 for(float t=.2;t<3.5;t+=.2)s=min(s,smoothstep(-.25,.15,p.z+.7*t-bank(p.xy+t*vec2(-1.,.12))));
 if(w<1.5){float k=smoothstep(.75,2.3,d);vec3 wc=mix(vec3(.27,.26,.175),vec3(.15,.195,.175),k);wc*=.9+.25*fbm(p.xy*.7);c=wc*mix(.62,1.,s);}
 else{vec3 n=normalize(vec3(-g,1.));float l=max(dot(n,normalize(vec3(-1.,.12,.7))),0.);float m=fbm(p.xy*2.4+p.z*.7),q=fbm(vec2(dot(p.xy,vec2(.7,-.7))*3.,p.z*1.2));
  vec3 b=mix(vec3(.40,.315,.215),vec3(.66,.555,.42),m*.6+q*.45);float top_=smoothstep(zg(p.xy)-.5,zg(p.xy)-.05,p.z+(m-.5)*.8);b=mix(b,c*1.02,top_*.85);
  c=b*mix(vec3(.46,.50,.58),vec3(1.06,1.03,.98),clamp(l*1.25,0.,1.)*s)*mix(.72,1.,smoothstep(-1.,-.4,p.z-zg(p.xy)));}
}else{float s=sun(p,.15);c*=mix(vec3(.40,.46,.56),vec3(1),s)*max(open(p),.42);
}
return c;}
void main(){vec3 c=texture(img,uv).rgb;vec2 a=ground(P,land(P));bool near=false;if(moat>.5)for(int i=0;i<4;i++)near=near||topAt(a+vec2(i<2?-.5:.5,i%2<1?-.5:.5)).g>0.;
vec3 r=near?(look(P+vec2(-.3,-.12),c)+look(P+vec2(.12,-.3),c)+look(P+vec2(.3,.12),c)+look(P+vec2(-.12,.3),c))*.25:look(P,c);o=vec4(r,1);}`;
const PART_FS = WORLD + `uniform sampler2D img,info;uniform ivec2 slot;uniform float hurt,rise,foot;in vec2 P,uv;out vec4 o;
// трещины: граница между ячейками неровной сетки, k: сколько их
vec2 cell(vec2 p){vec2 i=floor(p),f=fract(p);float a=9.,b=9.;for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 g=vec2(x,y),h=vec2(hash(i+g+.5),hash(i+g+17.3));float d=length(g+h-f);if(d<a){b=a;a=d;}else b=min(b,d);}return vec2(a,b-a);}
vec3 crack(vec3 c,vec2 p,float k){vec2 w=p+vec2(fbm(p*1.7),fbm(p*1.7+9.))*.9;float patchy=smoothstep(.62-.24*k,.74-.24*k,fbm(p*.55+3.)+.12),d=cell(w*.62).y,e=cell(w*1.5+4.).y,t=.022+.03*k;
 float big=1.-smoothstep(t*.5,t*1.4,d),thin=(1.-smoothstep(t*.4,t*1.3,e))*patchy;float rim=smoothstep(t*1.2,t*2.,d)*(1.-smoothstep(t*2.,t*4.,d));
 float hole=smoothstep(.30,.24,cell(p*vec2(1.5,2.1)+8.).x)*step(.80-.14*k,noise(p*.9+20.));
 return c*(1.-.6*max(big*mix(.75,1.,patchy),thin))*(1.+.12*rim)*(1.-.5*hole)*(1.-.07*k);}
void main(){vec4 c=texture(img,uv);if(c.a<.02)discard;vec2 q=texelFetch(info,ivec2(P)+slot,0).rg*255.;float ZG=(rise/8.)-3.,z=ZG;
if(q.r>=1.){float code=q.r+rise,have=texelFetch(hgt,ivec2(P),0).r*255.;if(code<have-2.5)discard;z=(code-2.)/8.-3.;}
vec3 p=vec3(ground(P,z),z);float s=sun(p,1.4);vec3 k=mix(vec3(q.g/255.)*vec3(.94,.99,1.08),vec3(1),s);float a=mix(.82,1.,smoothstep(foot,foot+1.1,z));vec3 f=c.rgb/c.a;f*=vec3(.93,.895,.83)*(.84+.2*smoothstep(vec3(.25),vec3(.85),f));if(hurt>0.&&p.z>ZG+.1)f=crack(f,P/35.2,hurt);o=vec4(f*c.a*k*a,c.a);}`;
// примерка: то, что ещё не построено, рисуется поверх карты в каждом кадре
const GHOST_VS = `#version 300 es
uniform vec4 box,cam,tex;out vec2 mp,uv;void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1);mp=box.xy+box.zw*c;uv=tex.xy+tex.zw*c;gl_Position=vec4((mp.x-cam.x)*cam.z,(cam.y-mp.y)*cam.w,0,1);}`;
const GHOST_FS = `#version 300 es
precision highp float;uniform sampler2D img,info,hgt;uniform float tone,rise;in vec2 mp,uv;out vec4 o;
void main(){vec4 c=texture(img,uv);c.rgb*=vec3(.9,.87,.81);float z=texture(info,uv).r*255.;if(c.a<.02||z<1.)discard;float h=texelFetch(hgt,ivec2(mp*35.2),0).r*255.;
float a=z+rise<h-4.?.22:.88;vec3 k=mix(c.rgb,c.a*(tone>.5?vec3(1.,.93,.66):vec3(1.,.32,.22)),tone>.5?.22:.5);o=vec4(k,c.a)*a;}`;
const GRID_VS = `#version 300 es
layout(location=0) in vec4 a;layout(location=1) in float z;uniform vec4 cam;out vec2 g,mp;out float up;void main(){g=a.xy;up=z;mp=a.zw;gl_Position=vec4((mp.x-cam.x)*cam.z,(cam.y-mp.y)*cam.w,0,1);}`;
// сетка из мелких треугольников, лежащая на земле со всеми склонами
function gridMesh() {
  const C = Castle, out = [], put = (i, j) => { const x = C.X0 + i * C.CELL, y = C.Y0 + j * C.CELL, z = groundZ(x, y); out.push(i, j, toU(x, y), toV(x, y, z), z); };
  for (let c = 0; c < C.N * C.H; c++) if (!C.shut(c)) for (let k = 0; k < 4; k++) { const i = c % C.N + (k & 1) / 2, j = Math.floor(c / C.N) + (k >> 1) / 2; for (const [a, b] of [[0, 0], [.5, 0], [0, .5], [.5, 0], [.5, .5], [0, .5]]) put(i + a, j + b); }
  return new Float32Array(out);
}
// план замка сверху: картинка, нарисованная на обычном холсте, лежит на земле вместо сетки
const SHEET_FS = `#version 300 es
precision highp float;uniform sampler2D img,clean;in vec2 g,mp;in float up;out vec4 o;
// землю за скалой не видно: там остаются только сами постройки, бледные
void main(){o=texture(img,g/vec2(${Castle.N}.,${Castle.H}.));if(texelFetch(clean,ivec2(mp*35.2),0).r*255.>(up+3.)*8.+8.)o*=o.a>.9?.45:0.;}`;
const GRID_FS = `#version 300 es
precision highp float;uniform sampler2D cells,hgt,clean;in vec2 g,mp;in float up;out vec4 o;
void main(){if(texelFetch(clean,ivec2(mp*35.2),0).r*255.>(up+3.)*8.+8.)discard;float h=texelFetch(hgt,ivec2(mp*35.2),0).r*255.;float hid=h>texelFetch(clean,ivec2(mp*35.2),0).r*255.+4.?.12:1.;float k=floor(texelFetch(cells,ivec2(clamp(g,vec2(0),vec2(${Castle.N - 1}.,${Castle.H - 1}.))),0).r*255.+.5);
vec2 f=min(fract(g),1.-fract(g)),w=fwidth(g);float l=1.-min(smoothstep(w.x*.4,w.x*1.6,f.x),smoothstep(w.y*.4,w.y*1.6,f.y));
vec4 c=vec4(1.,.97,.85,l*.26);if(k==1.)c=vec4(1.,.35,.2,max(l*.3,.10));if(k==2.)c=vec4(1.,.86,.4,max(l,.34));if(k==3.)c=vec4(.35,.68,.95,max(l,.55));if(k==4.)c=vec4(1.,.25,.15,max(l,.5));
if(k==5.)discard;if(k==6.)c=vec4(.60,.98,.34,max(l*.8,.24));if(k==7.){float s=abs(fract((g.x+g.y)*2.)-.5)*2.,sw=fwidth(g.x+g.y)*2.;float q=smoothstep(.62-sw,.62+sw,s);c=mix(vec4(.16,.13,.11,.38),vec4(1.,.62,.36,.8),q);}if(k<1.5||k>5.5)c.a*=hid;o=vec4(c.rgb,1)*c.a;}`;
function program(vs, fs) {
  const p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h);
    if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(h));
    gl.attachShader(p, h);
  }
  gl.linkProgram(p);
  return new Proxy({ p }, { get: (o, k) => k in o ? o[k] : (o[k] = gl.getUniformLocation(p, k)) });
}
function texture(src, filter, format) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  if (format) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, src);
  else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter === gl.NEAREST ? filter : gl.LINEAR);
  return t;
}
const files = {};                       // скачанные картинки, по имени
let G = null;                           // всё, что живёт на видеокарте
const inst = new Float32Array(900 * 12);
const bars = new Float32Array(1100 * 36);
const target = (w, h, one) => {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, one ? gl.R8 : gl.RGBA8, w, h);
  for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, one ? gl.NEAREST : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, one ? gl.NEAREST : gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  return t;
};
const into = (tex, w, h) => { gl.bindFramebuffer(gl.FRAMEBUFFER, G.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); gl.viewport(0, 0, w, h); };
const bind = (unit, tex) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); };
const quad = () => gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
// часть карты, где стоят постройки, в пикселях подробной картинки
const BUILT = { x: 0, y: 0, w: 5632, h: 3072 }, SHADE = { x0: 0, y0: 0, x1: 5632, y1: 3072 };      // строить можно на всей карте
async function setupGL() {
  gl = pic.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('webgl2');
  const g = { tile: program(TILE_VS, TILE_FS), man: program(MAN_VS, MAN_FS), bar: program(BAR_VS, BAR_FS), eng: program(ENG_VS, ENG_FS), barVao: gl.createVertexArray(), barBuf: gl.createBuffer(), ditchH: program(AREA_VS, DITCH_H_FS), partH: program(AREA_VS, PART_H_FS), copy: program(AREA_VS, COPY_FS), ground: program(AREA_VS, GROUND_FS), part: program(AREA_VS, PART_FS),
    ghost: program(GHOST_VS, GHOST_FS), grid: program(GRID_VS, GRID_FS), sheet: program(GRID_VS, SHEET_FS), sheetTex: gl.createTexture(), fbo: gl.createFramebuffer(), tiles: new Map(), spare: {}, job: null, empty: gl.createVertexArray(), vao: gl.createVertexArray(), buf: gl.createBuffer() };
  const basePic = await bitmap(files.base);
  if (gl.getParameter(gl.MAX_TEXTURE_SIZE) < 5632) throw new Error('webgl2');
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  // картинки по одной: все сразу распакованные занимают больше 400 МБ, и телефон закрывает игру. data: не цвет, а числа, rg: по два на точку
  const put = async (name, data, rg) => {
    const p = await image(files[name]); gl.activeTexture(gl.TEXTURE0); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !data); const t = texture(p, data ? gl.NEAREST : gl.LINEAR_MIPMAP_LINEAR, data && !rg);
    if (rg) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, gl.RG, gl.UNSIGNED_BYTE, p); if (!data) gl.generateMipmap(gl.TEXTURE_2D); t.size = [p.naturalWidth, p.naturalHeight]; p.src = ''; return t;
  };
  g.hgt = await put('height', true); g.men = await put('soldiers');
  for (const [k, n] of [['engines', 'engines'], ['bal', 'ballista'], ['treb', 'trebuchet'], ['sow', 'sow'], ['belfry', 'belfry'], ['wheel', 'wheel'], ['boat', 'lodka'], ['lager', 'lager']]) { g[k] = await put(n); g[k === 'engines' ? 'engSize' : k + 'Size'] = g[k].size; }
  g.img = []; g.info = []; g.size = []; for (const n of ['parts', 'keep', 'ruins', 'forest', 'farm', 'works', 'high', 'yard', 'mill']) { const t = await put(n); g.img.push(t); g.size.push(t.size); g.info.push(await put(n + '-z', true, true)); }
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  g.top = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, g.top);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RG8, Castle.S, Castle.SH);
  for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  g.cells = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, g.cells); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, Castle.N, Castle.H);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  g.bases = target(Castle.N, Castle.H, true);
  g.gridVao = gl.createVertexArray(); g.gridBuf = gl.createBuffer(); netting(g); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 20, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 20, 16);
  gl.bindVertexArray(g.vao); gl.bindBuffer(gl.ARRAY_BUFFER, g.buf); gl.bufferData(gl.ARRAY_BUFFER, inst.byteLength, gl.DYNAMIC_DRAW);
  for (const i of [0, 1, 2]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16); gl.vertexAttribDivisor(i, 1); }
  gl.bindVertexArray(g.barVao); gl.bindBuffer(gl.ARRAY_BUFFER, g.barBuf); gl.bufferData(gl.ARRAY_BUFFER, bars.byteLength, gl.DYNAMIC_DRAW);
  for (const i of [0, 1]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12); }
  gl.bindVertexArray(null);
  G = g;
  spread(basePic);
  bind(0, g.sheetTex); for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  loadSheet();
  prime(); stood = null; rebuilt();
}
const netting = g => { const mesh = gridMesh(); g.gridN = mesh.length / 5; gl.bindVertexArray(g.gridVao); gl.bindBuffer(gl.ARRAY_BUFFER, g.gridBuf); gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW); };
function spread(basePic) {
  // нетронутая копия высот площадки: из неё высоты восстанавливаются перед каждой перерисовкой
  into(G.hgt, 1, 1); G.clean = target(BUILT.w, BUILT.h, true); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, BUILT.x, BUILT.y, BUILT.w, BUILT.h);
  G.base = addTile(2, 0, 0, basePic); G.plan = G.sheetKey = '';
}
// другая карта: меняются только земля и её высоты, рисунки людей и построек остаются на видеокарте
async function swapLand() {
  const g = G, [h, basePic] = await Promise.all([image(files.height), bitmap(files.base)]); if (g !== G) return;
  drop(); for (const t of g.tiles.values()) { gl.deleteTexture(t.clean); if (t.baked) gl.deleteTexture(t.baked); } for (const l of Object.values(g.spare)) for (const t of l) gl.deleteTexture(t); g.tiles.clear(); g.spare = {}; gl.deleteTexture(g.hgt); gl.deleteTexture(g.clean);
  gl.activeTexture(gl.TEXTURE0); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); g.hgt = texture(h, gl.NEAREST, true); netting(g); gl.bindVertexArray(null); spread(basePic); fading = []; stood = null; rebuilt();
}
// Куски карты: 0 подробный, 1 вдвое мельче. Все лежат в памяти видеокарты с самой загрузки,
// поэтому при сдвиге и приближении ничего не распаковывается и не перерисовывается.
const LV = [{ cols: 11, rows: 6, size: 512 / PX }, { cols: 6, rows: 3, size: 1024 / PX }];
let frameNo = 0;
const setWin = (p, x, y, w, h) => { gl.useProgram(p.p); gl.uniform4f(p.win, x, y, w, h); };
const spotPx = q => { q.px = Math.round(toU(q.x, q.y) * PX) - q.img.ax; q.py = Math.round(toV(q.x, q.y, q.z) * PX) - q.img.ay; };      // где картинка лежит на карте
function setPart(T, q) {
  const n = q.img.n ?? (q.img.keep ? 1 : q.img.ruin ? 2 : 0), [w, h] = G.size[n], i = q.img;
  gl.uniform4f(T.tex, i.x / w, i.y / h, i.w / w, i.h / h);
  spotPx(q);
  gl.uniform2i(T.slot, i.x - q.px, i.y - q.py); gl.uniform1f(T.rise, (q.z + 3) * 8);
  return n;
}
const FULL = [BUILT.x, BUILT.y, BUILT.x + BUILT.w, BUILT.y + BUILT.h];
let built = [], roof = 0;                // roof: высота самой высокой крыши с запасом на мягкий край тени
function bakeHeights(r) {
  built = Castle.parts(); roof = built.reduce((m, q) => Math.max(m, q.z + ({ K: 14.6, t: 10.4, g: 9.5, h: 9.2, i: 3.2, y: 2, tree: q.img.h_m }[q.k] || 7.1) + (q.k === 'w' && q.img.n ? 3 : 0)), -20) + .8;
  bind(2, G.top); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, Castle.S, Castle.SH, gl.RG, gl.UNSIGNED_BYTE, Castle.rebuildTop());
  bind(4, G.bases); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, Castle.N, Castle.H, gl.RED, gl.UNSIGNED_BYTE, Castle.bases);
  const B = BUILT; gl.bindVertexArray(G.empty); gl.disable(gl.BLEND);
  into(G.hgt, 5632, 3072); gl.enable(gl.SCISSOR_TEST); gl.scissor(r[0], r[1], r[2] - r[0], r[3] - r[1]);
  const whole = p => { setWin(p, 0, 0, 5632, 3072); gl.uniform4f(p.box, B.x, B.y, B.w, B.h); gl.uniform4f(p.tex, 0, 0, 1, 1); };
  whole(G.copy); gl.uniform1i(G.copy.img, 0); bind(0, G.clean); quad();
  if (Castle.has('m')) {
    // высоты сейчас и цель, и источник, поэтому ров сверяется с нетронутой копией
    const D = G.ditchH; whole(D); gl.uniform1i(D.top, 2); gl.uniform1i(D.hgt, 0); gl.uniform1i(D.clean, 0); gl.uniform1i(D.base, 4); quad();
  }
  gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE);
  const T = G.partH; setWin(T, 0, 0, 5632, 3072); gl.uniform1i(T.info, 0);
  for (const q of built) { spotPx(q); if (q.px > r[2] || q.py > r[3] || q.px + q.img.w < r[0] || q.py + q.img.h < r[1]) continue; const n = setPart(T, q); bind(0, G.info[n]); gl.uniform4f(T.box, q.px, q.py, q.img.w, q.img.h); quad(); }
  gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}
const empty = () => !built.length && !Castle.has('m');
const touches = (x, y, w, h) => x < SHADE.x1 && x + w > SHADE.x0 && y < SHADE.y1 && y + h > SHADE.y0;
// чистая картинка src превращается в кусок карты с постройками, тенями и рвом; r: какую часть куска рисуем, в его пикселях
function bake(src, tex, t, r) {
  const { w, h, X, Y, m } = t;
  gl.bindVertexArray(G.empty); gl.disable(gl.BLEND); into(tex, w, h); gl.enable(gl.SCISSOR_TEST); gl.scissor(r[0], r[1], r[2] - r[0], r[3] - r[1]);
  const A = G.ground; setWin(A, X, Y, w * m, h * m); gl.uniform1i(A.img, 0); gl.uniform1f(A.moat, Castle.has('m') ? 1 : 0); gl.uniform1i(A.hgt, 1); gl.uniform1i(A.top, 2); gl.uniform1i(A.base, 4); gl.uniform1i(A.clean, 5); bind(4, G.bases); bind(5, G.clean); gl.uniform1f(A.roof, roof);
  bind(0, src); bind(1, G.hgt); bind(2, G.top);
  gl.uniform4f(A.box, X, Y, w * m, h * m); gl.uniform4f(A.tex, 0, 0, 1, 1); quad();
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const T = G.part; setWin(T, X, Y, w * m, h * m); gl.uniform1i(T.img, 0); gl.uniform1i(T.hgt, 1); gl.uniform1i(T.top, 2); gl.uniform1i(T.base, 4); gl.uniform1i(T.clean, 5); gl.uniform1i(T.info, 3); gl.uniform1f(T.roof, roof);
  for (const q of built) {
    if (q.px > X + r[2] * m || q.py > Y + r[3] * m || q.px + q.img.w < X + r[0] * m || q.py + q.img.h < Y + r[1] * m) continue; const n = setPart(T, q);
    bind(0, G.img[n]); bind(3, G.info[n]); gl.uniform1f(T.hurt, q.hurt || 0); gl.uniform1f(T.foot, q.foot); gl.uniform4f(T.box, q.px, q.py, q.img.w, q.img.h); quad();
  }
  gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.activeTexture(gl.TEXTURE0);
}
function copy(src, tex, w, h) {
  gl.bindVertexArray(G.empty); gl.disable(gl.BLEND); into(tex, w, h); const p = G.copy; setWin(p, 0, 0, w, h);
  gl.uniform4f(p.box, 0, 0, w, h); gl.uniform4f(p.tex, 0, 0, 1, 1); gl.uniform1i(p.img, 0); bind(0, src); quad(); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}
// Кусок помнит чистую картинку clean и, если рядом стоит замок, готовую baked.
// dirty: часть, которую надо перерисовать после стройки.
function addTile(l, x, y, b) {
  const m = 1 << l, edge = l < 2 ? m : 0, X = x * 512 * m - edge, Y = y * 512 * m - edge, w = b.width, h = b.height;
  gl.activeTexture(gl.TEXTURE0);
  const t = { l, x, y, m, X, Y, w, h, clean: texture(b, gl.LINEAR), baked: null, dirty: null, near: touches(X, Y, w * m, h * m), river: l > 1 || land.wet[l][y * LV[l].cols + x] === '1', wet: true, seen: 0 };
  if (b.close) b.close();
  G.tiles.set(`m${l}-${x}-${y}`, t); return t;
}
async function loadTiles(step) {
  const g = G, names = []; LV.forEach((L, l) => { for (let y = 0; y < L.rows; y++) for (let x = 0; x < L.cols; x++) if (files[`m${l}-${x}-${y}`]) names.push([l, x, y]); });
  const small = target(4, 4);
  const worker = async () => {
    while (names.length && g === G) {
      const [l, x, y] = names.shift(), b = await bitmap(files[`m${l}-${x}-${y}`]).catch(() => null);
      if (g !== G) return;
      // первая отрисовка сразу, чтобы видеокарта приняла картинку сейчас, а не посреди игры
      if (b) { const t = addTile(l, x, y, b); copy(t.clean, small, 4, 4); if (t.near && !empty()) mark(FULL_SHADE, t); wetness(t); }
      step(); await new Promise(f => setTimeout(f, 0));
    }
  };
  await Promise.all([worker(), worker(), worker()]); if (g === G) gl.deleteTexture(small);
}
const FULL_SHADE = [SHADE.x0, SHADE.y0, SHADE.x1, SHADE.y1];
function mark(r, t) {
  const a = Math.max(0, Math.floor((r[0] - t.X) / t.m) - 1), b = Math.max(0, Math.floor((r[1] - t.Y) / t.m) - 1), c = Math.min(t.w, Math.ceil((r[2] - t.X) / t.m) + 1), d = Math.min(t.h, Math.ceil((r[3] - t.Y) / t.m) + 1);
  if (!t.near || a >= c || b >= d) return;
  const o = t.dirty; t.dirty = o ? [Math.min(o[0], a), Math.min(o[1], b), Math.max(o[2], c), Math.max(o[3], d)] : [a, b, c, d];
  if (G.job && G.job.t === t) drop();
}
// запасные картинки кусков лежат по размерам: крайние куски мелкого слоя вдвое уже остальных, и чужая картинка растянулась бы
const pile = t => { const k = t.w + 'x' + t.h; return G.spare[k] || (G.spare[k] = []); }, retire = (t, tex) => { if (t.l < 2) pile(t).push(tex); else gl.deleteTexture(tex); };
const drop = () => { if (G.job) { retire(G.job.t, G.job.out); G.job = null; } };
const cellBox = c => { const i = c % Castle.N, j = Math.floor(c / Castle.N), x = Castle.X0 + (i + .5) * Castle.CELL, y = Castle.Y0 + (j + .5) * Castle.CELL, u = toU(x, y) * PX, v = toV(x, y, Castle.base(c)) * PX; return [u - 300, v - ('w.'.includes(Castle.cells[c]) ? 330 : 190), u + 300, v + 225]; };
let moats = [];
const wetness = t => { t.wet = t.river || moats.some(r => r[0] < t.X + t.w * t.m && r[2] > t.X && r[1] < t.Y + t.h * t.m && r[3] > t.Y); };
// cells: какие клетки изменились; без них перерисовывается вся площадка
let stood = null;
function rebuilt(cells) {
  version++; const now = Castle.cells.map((k, c) => k === '.' && !Castle.felled[c] ? -1 : c).filter(c => c >= 0);
  if (!cells) cells = stood ? [...new Set(now.concat(stood))] : null; stood = now; if (cells && !cells.length) return;
  let low = FULL, wides = [FULL_SHADE];
  if (cells) {
    wides = []; const all = [1e9, 1e9, -1e9, -1e9]; let r; const grow = b => { r[0] = Math.min(r[0], b[0]); r[1] = Math.min(r[1], b[1]); r[2] = Math.max(r[2], b[2]); r[3] = Math.max(r[3], b[3]); };
    const N = Castle.N, near = (a, b) => Math.abs(a % N - b % N) < 2 && Math.abs(Math.floor(a / N) - Math.floor(b / N)) < 2;
    const all0 = Castle.parts(); all0.forEach(spotPx);
    for (const c of cells) {      // каждая клетка отдельно: замок и далёкое поле не тянут за собой всё, что между ними
      r = [1e9, 1e9, -1e9, -1e9]; grow(cellBox(c)); for (const t of Castle.trees[c]) { const u = toU(t.x, t.y) * PX, v = toV(t.x, t.y, t.z) * PX; grow([u - 165, v - 405, u + 165, v + 65]); } for (const q of all0) if (near(c, q.c)) grow([q.px, q.py, q.px + q.img.w, q.py + q.img.h]);
      // тень тянется от постройки вправо и немного вниз по экрану, не дальше 22 метров
      wides.push([r[0] - 40, r[1] - 40, r[2] + 22 * .792 * PX + 40, r[3] + 22 * .168 * PX + 40]); all[0] = Math.min(all[0], r[0]); all[1] = Math.min(all[1], r[1]); all[2] = Math.max(all[2], r[2]); all[3] = Math.max(all[3], r[3]);
    }
    low = [Math.max(FULL[0], Math.floor(all[0])), Math.max(FULL[1], Math.floor(all[1])), Math.min(FULL[2], Math.ceil(all[2])), Math.min(FULL[3], Math.ceil(all[3]))];
  }
  bakeHeights(low);
  moats = []; Castle.cells.forEach((k, c) => { if (k === 'm') moats.push(cellBox(c)); });
  for (const t of G.tiles.values()) {
    wetness(t);
    if (!empty()) for (const w of wides) mark(w, t);
    else { if (G.job && G.job.t === t) drop(); if (t.baked) retire(t, t.baked); t.baked = t.dirty = null; }
  }
}
// на постройке появились трещины: высоты прежние, поэтому перерисовывается только её картинка
function cracked(c) {
  built = Castle.parts(); for (const q of built) if (q.c === c) {
  const i = q.img, x = Math.round(toU(q.x, q.y) * PX) - i.ax, y = Math.round(toV(q.x, q.y, q.z) * PX) - i.ay; for (const t of G.tiles.values()) mark([x, y, x + i.w, y + i.h], t); }
}
// Перерисовка кусков после стройки, понемногу в каждом кадре: budget пикселей. Сначала то, что на экране.
// Кусок собирается в стороне и подменяется целиком, когда готов.
function work(budget) {
  while (budget > 0) {
    let J = G.job;
    if (!J) {
      let t = null, best = 1e9;
      for (const q of G.tiles.values()) if (q.dirty) { const d = (frameNo - q.seen < 3 ? 0 : 1e4) + Math.hypot(q.X + q.w * q.m / 2 - cam.u * PX, q.Y + q.h * q.m / 2 - cam.v * PX); if (d < best) { best = d; t = q; } }
      if (!t) return false;
      const out = t.l < 2 && pile(t).pop() || target(t.w, t.h); copy(t.baked || t.clean, out, t.w, t.h);
      J = G.job = { t, out, y: t.dirty[1] };
    }
    const { t, out } = J, [a, , c, d] = t.dirty, rows = Math.max(4, Math.ceil(budget / (c - a))), y = Math.min(d, J.y + rows);
    bake(t.clean, out, t, [a, J.y, c, y]); budget -= (y - J.y) * (c - a); J.y = y;
    if (y >= d) { if (t.baked) retire(t, t.baked); t.baked = out; t.dirty = null; G.job = null; }
  }
  return true;
}
// Каждую программу видеокарта готовит при первом использовании, это заметная заминка. Делаем это под заставкой.
function prime() {
  const t = G.base, out = target(t.w, t.h), fake = { x: 0, y: 0, z: 7, foot: 7, img: { x: 0, y: 0, w: 224, h: 324, ax: 112, ay: 261 } }, dot = [0, 0, 4, 4];
  built = [fake, { ...fake, img: { ...fake.img, keep: true } }, { ...fake, hurt: 1, img: { ...fake.img, ruin: true } }]; roof = 1; bake(t.clean, out, t, [0, 0, t.w, 1]); gl.deleteTexture(out);
  gl.enable(gl.SCISSOR_TEST); gl.scissor(...dot); into(G.hgt, 5632, 3072); gl.bindVertexArray(G.empty);
  for (const p of [G.ditchH, G.partH]) { setWin(p, 0, 0, 5632, 3072); gl.uniform4f(p.box, 0, 0, 0, 0); gl.uniform1i(p.top, 2); gl.uniform1i(p.info, 3); gl.uniform1i(p.base, 4); bind(0, G.clean); quad(); }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); bind(1, G.hgt); bind(2, G.cells); bind(3, G.info[0]); bind(0, G.img[0]);
  for (const p of [G.grid, G.sheet, G.ghost, G.eng]) { gl.useProgram(p.p); gl.uniform4f(p.cam, 80, 43, .01, .01); gl.uniform1i(p.hgt, 1); gl.uniform1i(p.cells, 2); gl.uniform1i(p.info, 3); gl.uniform1i(p.clean, 5); if (p === G.ghost) gl.uniform4f(p.box, 0, 0, 160, 87); quad(); }
  gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST); gl.activeTexture(gl.TEXTURE0); built = [];
}
let version = 0, waitTiles = 0;
function drawMap(now) {
  const T = G.tile, sx = 2 * cam.z / cssW, sy = 2 * cam.z / cssH;
  gl.useProgram(T.p); gl.bindVertexArray(G.empty); gl.disable(gl.BLEND);
  gl.uniform4f(T.cam, cam.u, cam.v, sx, sy); gl.uniform1i(T.img, 0); gl.uniform1i(T.hgt, 1); gl.uniform2f(T.size, MAPW, MAPH); gl.uniform1f(T.time, now);
  bind(5, G.clean); bind(1, G.hgt); gl.activeTexture(gl.TEXTURE0);
  const need = cam.z * dpr / PX, hw = cssW / 2 / cam.z, hh = cssH / 2 / cam.z;
  const layer = l => {
    const L = LV[l], out = []; let full = true;
    for (let y = Math.max(0, Math.floor((cam.v - hh) / L.size)); y < L.rows && y * L.size < cam.v + hh; y++)
      for (let x = Math.max(0, Math.floor((cam.u - hw) / L.size)); x < L.cols && x * L.size < cam.u + hw; x++) {
        const t = G.tiles.get(`m${l}-${x}-${y}`); if (t) out.push(t); else full = false;
      }
    return { out, full };
  };
  waitTiles = 0;
  const plan = [];
  if (need > .28) { const l = need > .72 ? 0 : 1, a = layer(l); plan.unshift(a); if (!a.full && !l) plan.unshift(layer(1)); }
  if (!plan.some(p => p.full)) plan.unshift({ out: [G.base] });
  for (const p of plan) for (const t of p.out) {
    t.seen = frameNo; if (t.dirty) waitTiles++;
    const m = t.m, e = t.l < 2 ? 1 : 0; gl.uniform1f(T.wet, (flat ? t.river : t.wet) ? 1 : 0); gl.bindTexture(gl.TEXTURE_2D, !flat && t.baked || t.clean);
    gl.uniform4f(T.box, (t.X + e * m) / PX, (t.Y + e * m) / PX, (t.w - 2 * e) * m / PX, (t.h - 2 * e) * m / PX);
    gl.uniform4f(T.tex, e / t.w, e / t.h, 1 - 2 * e / t.w, 1 - 2 * e / t.h); quad();
  }
}
// ---- режим «План»: flat. Стены не рисуются, на земле лежит схема
let flat = false; const sheet = document.createElement('canvas'), SQ = 96, FINE = .5; sheet.width = Castle.N * SQ * FINE; sheet.height = Castle.H * SQ * FINE;
function loadSheet() { bind(0, G.sheetTex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, sheet); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.generateMipmap(gl.TEXTURE_2D); }
// край, дальше которого никто не пройдёт: у обрыва коричневая линия с зубцами, у воды синяя. Стена, доведённая до линии, закрывает проход. Стрелки на склоне смотрят вверх
function relief(x) {
  const C = Castle, N = C.N, H = SQ / 2, walk = (i, j) => C.inside(i, j) && !C.shut(j * N + i); x.save(); x.lineCap = 'round';
  C.cells.forEach((k, c) => {
    const i = c % N, j = Math.floor(c / N); if (!walk(i, j)) return; const X = C.X0 + (i + .5) * 4, Y = C.Y0 + (j + .5) * 4;
    [[1, 0], [0, 1], [-1, 0], [0, -1]].forEach(([a, b]) => {
      if (walk(i + a, j + b) || !C.inside(i + a, j + b)) return; const steep = C.tilt((j + b) * N + i + a) > 2.6, wet = !steep && Math.min(groundZ(X + a * 4, Y + b * 4), groundZ(X + a * 6, Y + b * 6)) < 0; if (!wet && !steep) return;
      x.save(); x.translate(i * SQ + H, j * SQ + H); x.rotate(Math.atan2(b, a)); for (const [w, q] of [[17, 'rgba(255,240,205,.85)'], [10, wet ? '#2c6a9c' : '#6b2a12']]) { x.strokeStyle = q; x.lineWidth = w; x.beginPath(); x.moveTo(H - 9, -H); x.lineTo(H - 9, H); if (!wet) for (let t = -32; t < 40; t += 32) { x.moveTo(H - 9, t); x.lineTo(H - 27, t); } x.stroke(); } x.restore();
    });
    const u = (groundZ(X + 1.9, Y) - groundZ(X - 1.9, Y)) / 3.8, v = (groundZ(X, Y + 1.9) - groundZ(X, Y - 1.9)) / 3.8; if (k !== '.' || Math.hypot(u, v) < .28) return;
    x.save(); x.translate(i * SQ + H, j * SQ + H); x.rotate(Math.atan2(v, u)); for (const [w, q] of [[13, 'rgba(42,32,22,.7)'], [6, '#ffe9b8']]) { x.strokeStyle = q; x.lineWidth = w; x.beginPath(); for (const t of [-12, 10]) { x.moveTo(t - 8, -18); x.lineTo(t + 10, 0); x.lineTo(t - 8, 18); } x.stroke(); } x.restore();
  }); x.restore();
}
// голый камень, где ров не выкопать: россыпь серых плит, а пока выбирают место для рва, ещё и штриховка
function stones(x, dig) {
  const C = Castle, N = C.N; x.save(); x.lineWidth = 4;
  C.cells.forEach((k, c) => {
    if (!C.hard(c) || k !== '.' || C.plan.has(c)) return; const i = c % N * SQ, j = Math.floor(c / N) * SQ, r = n => { const v = Math.sin(c * 12.99 + n * 78.23) * 43758.55; return v - Math.floor(v); };
    x.fillStyle = 'rgba(214,206,190,.30)'; x.fillRect(i, j, SQ, SQ);
    if (dig) { x.save(); x.beginPath(); x.rect(i, j, SQ, SQ); x.clip(); x.fillStyle = 'rgba(40,30,24,.34)'; x.fillRect(i, j, SQ, SQ); x.strokeStyle = 'rgba(255,158,92,.85)'; x.lineWidth = 9; x.beginPath(); for (let t = SQ / 4; t < SQ * 2; t += SQ / 2) { x.moveTo(i + t, j); x.lineTo(i + t - SQ, j + SQ); } x.stroke(); x.restore(); return; }
    x.fillStyle = '#b9b1a1'; x.strokeStyle = '#4b4438'; for (const [a, b, q] of [[.27, .28, 17], [.72, .36, 13], [.42, .74, 14], [.82, .80, 9]]) { const X = i + (a + (r(a) - .5) * .14) * SQ, Y = j + (b + (r(b) - .5) * .14) * SQ; x.beginPath(); for (let n = 0; n < 5; n++) { const w = n * 1.257 + r(a + b), R = q * (.8 + r(n + q) * .45); x.lineTo(X + Math.cos(w) * R, Y + Math.sin(w) * R); } x.closePath(); x.fill(); x.stroke(); }
  }); x.restore();
}
function drawSheet() {
  const C = Castle, N = C.N, war = Battle.mode === 'battle', x = sheet.getContext('2d'), poor = C.cost() > C.gold, INK = '#2a2016', H = SQ / 2;
  x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, sheet.width, sheet.height); x.scale(FINE, FINE);
  // земля, где можно строить, чуть затемнена, везде одинаково: темнота не должна казаться склоном
  const green = new Set(fits); x.lineWidth = 2;
  // полоса у края карты заштрихована: там строить нельзя
  C.cells.forEach((k, c) => { if (!C.rim(c)) return; const i = c % N * SQ, j = Math.floor(c / N) * SQ; x.save(); x.beginPath(); x.rect(i, j, SQ, SQ); x.clip(); x.fillStyle = 'rgba(70,22,10,.22)'; x.fillRect(i, j, SQ, SQ); x.strokeStyle = 'rgba(255,214,170,.42)'; x.lineWidth = 7; x.beginPath(); for (let t = SQ / 8; t < SQ; t += SQ / 4) { x.moveTo(i, j + t); x.lineTo(i + SQ, j + t); } x.stroke(); x.restore(); });
  C.cells.forEach((k, c) => { if (C.site(c)) return; const i = c % N * SQ, j = Math.floor(c / N) * SQ; x.fillStyle = 'rgba(24,20,12,.26)'; x.fillRect(i, j, SQ, SQ); x.strokeStyle = 'rgba(255,247,217,.24)'; x.strokeRect(i, j, SQ, SQ); if (green.has(c) && !Battle.topOf(c)) { x.fillStyle = 'rgba(150,240,80,.36)'; x.strokeStyle = 'rgba(200,255,120,.75)'; x.lineWidth = 3; x.fillRect(i + 3, j + 3, SQ - 6, SQ - 6); x.strokeRect(i + 4, j + 4, SQ - 8, SQ - 8); x.lineWidth = 2; } });
  stones(x, 'mF'.includes(C.tool || '-')); relief(x);
  const dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]], kind = (i, j) => { if (!C.inside(i, j)) return '.'; const p = C.plan.get(j * N + i); return p ? p.k : C.cells[j * N + i]; }, turn = c => { const p = C.plan.get(c); return p ? p.d : C.turn(c); };
  const join = (i, j, s) => { const k = kind(i, j); return 'wtKk'.includes(k) && k !== '.' || k === 'g' && (s % 2 === 0) === (turn(j * N + i) === 1); };
  const upright = () => x.transform(.71, -.71, -1.05, -1.05, 0, 0);       // чтобы знак на лежащей схеме смотрел на игрока
  const rubble = c => C.ruin(c) && !C.plan.has(c);
  const each = f => { for (let c = 0; c < C.cells.length; c++) { const i = c % N, j = Math.floor(c / N), k = kind(i, j); if (k !== '.' && !Castle.SMALL.includes(k) || k === '.' && (C.treb(c) === c && !C.plan.has(c) || C.plan.has(c) && C.plan.get(c).pot === 3)) { x.save(); x.translate(i * SQ + H, j * SQ + H); f(k, i, j, c); x.restore(); } } };
  const box = (a, b, w, h) => { x.beginPath(); x.rect(a, b, w, h); x.fill(); x.stroke(); };
  // лес: кроны сверху, на вырубке пни
  C.trees.forEach((list, c) => { if (!list.length) return; if (C.wood(c)) for (const t of list) { x.beginPath(); x.arc((t.x - C.X0) / 4 * SQ, (t.y - C.Y0) / 4 * SQ, 34, 0, 7); x.fillStyle = 'rgba(38,66,26,.72)'; x.fill(); x.strokeStyle = 'rgba(16,30,10,.8)'; x.lineWidth = 3; x.stroke(); } else if (C.cells[c] === '.') { x.beginPath(); x.arc(c % N * SQ + H, Math.floor(c / N) * SQ + H, 8, 0, 7); x.fillStyle = '#b08a55'; x.fill(); } });
  // всё, что легло на землю до этого места, чуть прозрачно, а постройки ниже нет: так за скалой остаются видны только они
  x.globalCompositeOperation = 'destination-out'; x.fillStyle = 'rgba(0,0,0,.14)'; x.fillRect(0, 0, N * SQ, C.H * SQ); x.globalCompositeOperation = 'source-over';
  each(k => { if (k === 'm') { x.fillStyle = '#3d7fb4'; x.fillRect(-H, -H, SQ, SQ); x.strokeStyle = 'rgba(210,235,255,.55)'; x.lineWidth = 4; for (const y of [-20, 12]) { x.beginPath(); x.moveTo(-30, y); x.quadraticCurveTo(-15, y - 14, 0, y); x.quadraticCurveTo(15, y + 14, 30, y); x.stroke(); } } });
  each((k, i, j, c) => { if (k !== 'm' || !C.filled(c) || C.plan.has(c)) return; const q = 6 + 42 * C.filled(c); x.fillStyle = '#7a5b34'; x.beginPath(); x.ellipse(0, 0, q, q, 0, 0, 7); if (C.ruin(c)) x.rect(-H, -H, SQ, SQ); x.fill(); x.strokeStyle = '#4c361d'; x.lineWidth = 5; for (let n = 0; n < 5; n++) if (C.ruin(c) || n < 3) { x.beginPath(); x.moveTo(-28 + n * 12, -20 + n % 2 * 18); x.lineTo(-10 + n * 10, -2 + n % 3 * 12); x.stroke(); } });
  for (const b of Battle.bridges.values()) { const i = (Battle.cx(b.g) - C.X0) / 4, j = (Battle.cy(b.g) - C.Y0) / 4; x.save(); x.translate(i * SQ, j * SQ); x.fillStyle = '#8a5f34'; x.strokeStyle = INK; x.lineWidth = 3; if (b.up > .5) { const [a, d] = b.d; box(a ? -a * (H - 9) - 9 : -32, d ? -d * (H - 9) - 9 : -32, a ? 18 : 64, d ? 18 : 64); x.restore(); continue; } if (b.d[0]) x.rotate(Math.PI / 2); for (let q = -H; q < H; q += 16) box(-32, q, 64, 16); x.restore(); }
  // сначала тёмная обводка стен, потом заливка: соседние клетки сливаются в одну линию
  for (const [w, color] of [[31, INK], [25, '#ded3b8']]) each((k, i, j, c) => { if (k !== 'w' && k !== 'g' && k !== 't' || rubble(c)) return; x.fillStyle = color; if (k !== 't') x.fillRect(-w, -w, 2 * w, 2 * w); dirs.forEach(([a, b], s) => { if (!join(i + a, j + b, s) || k === 'g' && (s % 2 === 0) !== (turn(c) === 1)) return; x.fillRect(a > 0 ? 0 : a < 0 ? -H - 1 : -w, b > 0 ? 0 : b < 0 ? -H - 1 : -w, a ? H + 1 : 2 * w, b ? H + 1 : 2 * w); }); });
  each((k, i, j, c) => {
    x.strokeStyle = INK; x.lineWidth = 6;
    if (C.treb(c) === c || C.plan.has(c) && C.plan.get(c).pot === 3) { x.save(); x.translate(H, H); x.fillStyle = '#b08a55'; box(-74, -74, 148, 148); upright(); for (const [w, q] of [[17, INK], [8, '#ffe2a8']]) { x.strokeStyle = q; x.lineWidth = w; x.lineCap = 'round'; x.beginPath(); x.moveTo(-34, 36); x.lineTo(0, -6); x.lineTo(34, 36); x.moveTo(-40, 18); x.lineTo(32, -36); x.stroke(); } x.fillStyle = INK; x.beginPath(); x.arc(36, -38, 13, 0, 7); x.fill(); x.lineCap = 'butt'; x.restore(); return; }
    if (rubble(c) && k === 'm') return;
    if ('CLF'.includes(k)) {
      const n = C.SIZE[k], h = n * H, burnt = rubble(c); x.translate(h - H, h - H); x.fillStyle = burnt ? '#57493b' : k === 'F' ? '#c9a640' : k === 'C' ? '#b3aa98' : '#a97b46'; box(-h + 8, -h + 8, 2 * h - 16, 2 * h - 16);
      if (k === 'F') { x.strokeStyle = burnt ? '#33291f' : '#8b6d20'; x.lineWidth = 5; for (let q = -h + 32; q < h - 16; q += 26) { x.beginPath(); x.moveTo(-h + 16, q); x.lineTo(h - 16, q); x.stroke(); } return; }
      upright(); x.fillStyle = burnt ? '#8d8678' : '#f6ead0'; x.lineWidth = 5; if (k === 'C') { box(-36, 2, 32, 24); box(2, 2, 32, 24); box(-17, -26, 32, 24); } else for (const [a, b] of [[-22, 14], [18, 14], [-2, -18]]) { x.beginPath(); x.arc(a, b, 19, 0, 7); x.fill(); x.stroke(); x.beginPath(); x.arc(a, b, 8, 0, 7); x.stroke(); } return;
    }
    if (C.YARD.includes(k)) {      // двор: дом по своей длине и знак, что это
      const burnt = rubble(c), [hx, hy] = C.half(c, k, turn(c)).map(v => v / 4 * SQ); x.translate(hx - H, hy - H); x.fillStyle = burnt ? '#57493b' : { Z: '#8d7b6c', A: '#b3aa98', N: '#8f9bab', V: '#c3a25a', J: '#a5523c', O: '#a97b46', Ж: '#6f93ad' }[k];
      if (k === 'A') { x.beginPath(); x.arc(0, 0, 36, 0, 7); x.fill(); x.stroke(); x.fillStyle = burnt ? '#33291f' : '#3d7fb4'; x.beginPath(); x.arc(0, 0, 19, 0, 7); x.fill(); x.stroke(); return; }
      box(-hx + 7, -hy + 7, 2 * hx - 14, 2 * hy - 14); x.lineWidth = 4; x.beginPath(); if (hx > hy) { x.moveTo(-hx + 7, 0); x.lineTo(hx - 7, 0); } else { x.moveTo(0, -hy + 7); x.lineTo(0, hy - 7); } x.stroke();
      upright(); x.lineCap = x.lineJoin = 'round'; const mark = () => { x.beginPath(); if (k === 'Z') { x.moveTo(-24, -12); x.lineTo(24, -12); x.moveTo(-6, -12); x.lineTo(-6, 14); x.moveTo(8, -12); x.lineTo(8, 14); x.moveTo(-18, 16); x.lineTo(20, 16); } else if (k === 'Ж') { x.arc(0, 0, 22, 0, 7); for (let a = 0; a < 3.1; a += 1.05) { x.moveTo(-28 * Math.cos(a), -28 * Math.sin(a)); x.lineTo(28 * Math.cos(a), 28 * Math.sin(a)); } } else if (k === 'N') { x.moveTo(0, -26); x.lineTo(0, 24); x.moveTo(-16, -10); x.lineTo(16, -10); } else if (k === 'V') { x.moveTo(0, 24); x.lineTo(0, -24); for (const y of [-14, 0, 14]) { x.moveTo(-15, y - 9); x.lineTo(0, y); x.lineTo(15, y - 9); } } else if (k === 'J') { x.moveTo(-20, 22); x.lineTo(20, -24); x.moveTo(20, 22); x.lineTo(-20, -24); x.moveTo(-22, 8); x.lineTo(-8, 22); x.moveTo(22, 8); x.lineTo(8, 22); } else { x.moveTo(-15, 22); x.quadraticCurveTo(-26, -24, 0, -24); x.quadraticCurveTo(26, -24, 15, 22); } x.stroke(); };
      for (const [w, q] of [[15, INK], [7, burnt ? '#a89c84' : '#fff3d2']]) { x.lineWidth = w; x.strokeStyle = q; mark(); } x.lineCap = 'butt'; x.lineJoin = 'miter'; if (C.mendPrice(c) && !C.plan.has(c)) { x.strokeStyle = '#d8691a'; x.lineWidth = 7; x.beginPath(); x.moveTo(-32, -30); x.lineTo(-14, -10); x.lineTo(-24, 8); x.lineTo(6, 34); x.stroke(); } return;
    }
    if (rubble(c)) { x.lineWidth = 3; for (let q = 0; q < 11; q++) { const a = q * 2.4, r = 8 + q * 3; x.fillStyle = q % 2 ? '#a89c84' : '#cfc3a6'; box(Math.cos(a) * r - 9, Math.sin(a) * r - 8, 13 + q % 3 * 4, 12 + q % 2 * 5); } return; }
    if (k === 'i') { let f = 0; dirs.forEach(([a, b], s) => { const q = kind(i + a, j + b); if (q !== '.' && 'iwtgKk'.includes(q)) f |= 1 << s; }); f = f || 10; if (!(f & f - 1)) f |= f > 2 ? f >> 2 : f << 2; for (const [w, q] of [[20, INK], [11, '#c08a4c']]) { x.strokeStyle = q; x.lineWidth = w; x.beginPath(); dirs.forEach(([a, b], s) => { if (f >> s & 1) { x.moveTo(0, 0); x.lineTo(a * H, b * H); } }); x.stroke(); } x.fillStyle = INK; dirs.forEach(([a, b], s) => { if (f >> s & 1) for (const t of [.25, .75]) { x.beginPath(); x.arc(a * H * t, b * H * t, 4, 0, 7); x.fill(); } }); }
    if (k === 'y') { const [a, b] = dirs[turn(c)]; for (const [w, q] of [[13, INK], [6, '#d9a566']]) { x.strokeStyle = q; x.lineWidth = w; x.lineCap = 'round'; x.beginPath(); for (const t of [-28, 0, 28]) { x.moveTo(-a * 24 + b * t, -b * 24 + a * t); x.lineTo(a * 24 + b * t, b * 24 + a * t); } x.stroke(); } x.lineCap = 'butt'; x.strokeStyle = INK; x.lineWidth = 6; }
    const plus = k === 'w' || k === 't' ? turn(c) : 0;
    if (plus & 4) { x.strokeStyle = '#8c7a58'; x.lineWidth = 7; if (k === 't') { x.beginPath(); x.arc(0, 0, 46, 0, 7); x.stroke(); } else dirs.forEach(([a, b], s) => { if (join(i + a, j + b, s)) return; x.beginPath(); for (const t of [-32, -11, 11, 32]) { x.moveTo(a * 28 + b * t, b * 28 + a * t); x.lineTo(a * 45 + b * t, b * 45 + a * t); } x.stroke(); }); x.strokeStyle = INK; x.lineWidth = 6; }
    if (plus & 1 && k === 'w') { x.fillStyle = '#a3906a'; x.fillRect(-13, -13, 26, 26); dirs.forEach(([a, b], s) => { if (join(i + a, j + b, s)) x.fillRect(a > 0 ? 0 : a < 0 ? -H - 1 : -13, b > 0 ? 0 : b < 0 ? -H - 1 : -13, a ? H + 1 : 26, b ? H + 1 : 26); }); }
    if (plus & 2 && k === 'w') { const y = [1, 3].some(s => join(i + dirs[s][0], j + dirs[s][1], s)); x.fillStyle = '#8a4f22'; x.lineWidth = 4; if (y) box(-31, -11, 62, 22); else box(-11, -31, 22, 62); x.lineWidth = 6; }
    const fit = C.plan.has(c) ? C.plan.get(c).fit || 0 : C.fit(c); if (fit && k === 'w') { x.fillStyle = '#a8733d'; x.lineWidth = 4; dirs.forEach(([a, b], s) => { if (fit >> s & 1) box(a ? a * 39 - 9 : -H, b ? b * 39 - 9 : -H, a ? 18 : SQ, b ? 18 : SQ); }); x.lineWidth = 6; }
    if (k === 't') { x.fillStyle = '#f0e6cb'; x.beginPath(); x.arc(0, 0, 42, 0, 7); x.fill(); x.stroke(); x.fillStyle = '#b9a988'; x.beginPath(); x.arc(0, 0, 22, 0, 7); x.fill(); }
    if (k === 'g') { if (turn(c) !== 1) x.rotate(Math.PI / 2); x.fillStyle = '#c9b88f'; box(-42, -38, 84, 76); if (!C.leafOut(c) || C.plan.has(c) && !C.plan.get(c).fit) { x.fillStyle = '#8a4f22'; box(-20, -38, 40, 76); } else { x.fillStyle = 'rgba(40,30,18,.75)'; x.fillRect(-20, -38, 40, 76); } if (fit) { x.strokeStyle = '#f2dcae'; x.lineWidth = 5; x.beginPath(); for (const t of [-24, 0, 24]) { x.moveTo(-20, t); x.lineTo(20, t); } for (const t of [-10, 10]) { x.moveTo(t, -38); x.lineTo(t, 38); } x.stroke(); x.strokeStyle = INK; x.lineWidth = 6; } }
    if (k === 's') { x.rotate(turn(c) * Math.PI / 2); x.lineWidth = 4; for (let q = 0; q < 5; q++) { x.fillStyle = `hsl(38 45% ${34 + q * 9}%)`; box(-44 + q * 18, -24, 18, 48); } }
    if (k === 'K') { x.translate(H, H); x.fillStyle = '#d9c48e'; box(-82, -82, 164, 164); x.fillStyle = '#c2ab74'; box(-52, -52, 104, 104); x.fillStyle = '#2458b8'; x.lineWidth = 5; upright(); x.beginPath(); x.moveTo(-18, 30); x.lineTo(-18, -32); x.lineTo(30, -17); x.lineTo(-18, 0); x.closePath(); x.fill(); x.stroke(); }
    if (C.pot(c) === 2 || C.pot(c) === 4 || C.plan.has(c) && C.plan.get(c).pot === 2) { upright(); for (const [w, q] of [[15, INK], [7, C.pot(c) === 4 ? '#ff7a5e' : '#ffd98a']]) { x.strokeStyle = q; x.lineWidth = w; x.lineCap = 'round'; x.beginPath(); x.moveTo(-22, 2); x.quadraticCurveTo(0, -26, 22, 2); x.moveTo(0, 24); x.lineTo(0, -28); x.stroke(); } x.lineCap = 'butt'; }
    else if (C.pot(c) || C.plan.has(c) && C.plan.get(c).pot) { const b = war && Battle.pots.find(p => p.n === Battle.own(c)), full = !b || b.full; x.fillStyle = full ? '#1c1a1a' : '#8d8678'; x.strokeStyle = full ? '#ff9a3c' : INK; x.lineWidth = 6; x.beginPath(); x.arc(0, 0, 18, 0, 7); x.fill(); x.stroke(); }
    if (k !== 'm' && C.mendPrice(c) && !C.plan.has(c)) { x.strokeStyle = '#d8691a'; x.lineWidth = 7; x.beginPath(); x.moveTo(-26, -34); x.lineTo(-2, -10); x.lineTo(-12, 8); x.lineTo(22, 34); x.stroke(); }
  });
  // куда можно послать на стену: зелёное, а где на всех мест не хватит, жёлтое
  for (const c of fits) if (Battle.topOf(c) > 1 || C.cells[c] === 's') { x.fillStyle = tight.has(c) ? 'rgba(255,196,40,.62)' : 'rgba(110,215,50,.62)'; x.strokeStyle = tight.has(c) ? '#a86a00' : '#2f8a12'; x.lineWidth = 5; box(c % N * SQ + 7, Math.floor(c / N) * SQ + 7, SQ - 14, SQ - 14); }
  // работы после боя: красный крест и пунктир это снесённое старое, зелёная галочка починенное
  for (let c = 0; c < C.cells.length; c++) {
    if (war || !C.razed(c) && !C.mended(c)) continue;
    x.save(); x.translate(c % N * SQ + H, Math.floor(c / N) * SQ + H); x.lineCap = 'round';
    if (C.razed(c)) { x.strokeStyle = '#ff4a33'; x.lineWidth = 6; x.setLineDash([12, 11]); x.strokeRect(-41, -41, 82, 82); x.setLineDash([]); if (C.cells[c] === '.') { x.lineWidth = 9; x.beginPath(); x.moveTo(-20, -20); x.lineTo(20, 20); x.moveTo(20, -20); x.lineTo(-20, 20); x.stroke(); } }
    else { upright(); for (const [w, color] of [[16, INK], [9, '#5fd04a']]) { x.strokeStyle = color; x.lineWidth = w; x.beginPath(); x.moveTo(-18, 2); x.lineTo(-5, 14); x.lineTo(20, -14); x.stroke(); } }
    x.restore();
  }
  // хозяйство: сколько золота приносит камень и дерево, сколько отрядов кормят поле и амбар
  if (!war) { const g = C.goods(), F = C.FARM; x.font = '700 40px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
    each((k, i, j, c) => { if (!'CLFV'.includes(k) || C.plan.has(c) || C.ruin(c)) return; const [hx, hy] = C.SIZE[k] > 1 ? [C.SIZE[k] * H, C.SIZE[k] * H] : C.half(c, k, turn(c)).map(v => v / 4 * SQ), s = k in g ? '+' + Math.round(g[k] / C.count(k)) : T`еда ${k === 'V' ? F.barn : C.count('Ж') ? F.milled : F.ration}`; x.translate(hx - H, hy - H); upright(); const y = k === 'F' ? 0 : 52; x.lineWidth = 9; x.strokeStyle = INK; x.strokeText(s, 0, y); x.fillStyle = k in g ? '#ffd75e' : '#fff3d2'; x.fillText(s, 0, y); }); x.lineJoin = 'miter'; }
  C.plan.forEach((p, c) => { x.fillStyle = poor ? 'rgba(235,50,25,.42)' : 'rgba(255,205,70,.36)'; x.strokeStyle = poor ? '#ff5233' : '#ffd75e'; x.lineWidth = 6; if (Castle.SMALL.includes(p.k)) return; const q = p.pot === 3 ? 2 : C.SIZE[p.k] || 1, [w, h] = p.pot !== 3 && p.k !== '.' && C.LONG.includes(p.k) ? p.d ? [1, 2] : [2, 1] : [q, q]; box(c % N * SQ + 4, Math.floor(c / N) * SQ + 4, SQ * w - 8, SQ * h - 8); });
  const dot = (p, fill, line) => { x.fillStyle = fill; x.strokeStyle = line; x.lineWidth = 3; x.beginPath(); x.arc((p[0] - C.X0) / 4 * SQ, (p[1] - C.Y0) / 4 * SQ, 9, 0, 7); x.fill(); x.stroke(); };
  if (!war) for (const q of Battle.squads) if (!q.team) for (const p of q.spots) dot(p, q === chosen ? '#ffd23f' : '#2f74f0', '#f7f3e6');
  if (army && order === 'x') for (const o of Battle.gone) if (!Battle.busy(o.cell)) for (const p of o.spots) dot(p, 'rgba(47,116,240,.25)', '#f7f3e6');
  if (spot) for (const p of spot.spots) dot(p, '#fff', '#2458b8');
}
// контуры солдат сквозь стены: выбор игрока помнит браузер
let xray = true; try { xray = localStorage.getItem('zamok-xray') !== '0'; } catch (e) { /* без памяти браузера контуры включены */ }
function setXray(on) { xray = on; $('xray').setAttribute('aria-pressed', on); try { localStorage.setItem('zamok-xray', on ? '1' : '0'); } catch (e) { /* выбор проживёт до закрытия страницы */ } }
// значки стоят вместо человечков, а не рядом с ними
const instead = () => marksOn && !(big && !flat);
function setFlat(on) { flat = on; document.body.classList.toggle('flat', on); $('scheme').setAttribute('aria-pressed', on); if (G) G.sheetKey = ''; showPlan(); }
// сетка и примерка
let ghosts = [], fading = [];                       // уже оплачено, но куски карты ещё перерисовываются
function drawPlan() {
  const C = Castle, sx = 2 * cam.z / cssW, sy = 2 * cam.z / cssH;
  if (fading.length && version && !waitTiles && frameNo > fading.since + 2) fading = [];
  if (flat) {
    fading = []; const key = version + (C.tool === 'm' ? 'm|' : '|') + C.gold + JSON.stringify([...C.plan]) + '|' + fitsNo + (spot ? spot.c : '') + order + Battle.gone.length + Battle.squads.map(q => q.team ? '' : q.cell + q.kind + (q === chosen)) + Battle.bridges.size + Battle.bows.map(b => b.n + '' + !!b.dead) + '/' + Battle.trebs.map(e => e.c + '' + !e.dead) + '/' + Battle.pots.map(p => p.n + '' + p.full) + Battle.mode + (Battle.mode === 'battle' ? [...Battle.bridges.values()].map(b => b.up > .5) + C.cells.map((k, c) => C.ruin(c) ? 2 : k === 'm' ? Math.ceil(C.filled(c) * 8) : C.opened(c) ? 3 : C.leafOut(c) ? 4 : C.mendPrice(c) ? 1 : 0).join('') : '');
    if (key !== G.sheetKey) { G.sheetKey = key; drawSheet(); loadSheet(); }
    gl.bindVertexArray(G.empty); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); bind(1, G.hgt); bind(0, G.sheetTex);
    const T = G.sheet; gl.useProgram(T.p); gl.uniform4f(T.cam, cam.u, cam.v, sx, sy); gl.uniform1i(T.img, 0); gl.uniform1i(T.clean, 5); bind(5, G.clean); gl.bindVertexArray(G.gridVao); gl.drawArrays(gl.TRIANGLES, 0, G.gridN); return;
  }
  if (!C.tool && !order && !fading.length && !fits.length) return;
  gl.bindVertexArray(G.empty); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); bind(1, G.hgt);
  const poor = C.cost() > C.gold;
  if (C.tool || order || fits.length) {
    const key = version + C.tool + order + poor + fitsNo + '|' + JSON.stringify([...C.plan]);
    if (key !== G.plan) {
    G.plan = key; ghosts = C.parts(true);
    const a = new Uint8Array(C.N * C.H), works = C.tool || order === 'x'; C.cells.forEach((k, i) => { a[i] = k === '.' ? works && !C.shut(i) && (C.tool && C.tool !== 'fix' ? C.tool === 'a' ? C.choppable(i) : C.fitsAt(i, C.tool) : !C.site(i, null)) ? 0 : 'mF'.includes(C.tool || '-') && C.hard(i) && !C.site(i, null) ? 7 : 5 : works ? 1 : 5; }); for (const c of fits) if (!Battle.topOf(c)) a[c] = 6; C.plan.forEach((p, i) => { for (const q of p.pot === 3 ? [i, i + 1, i + C.N, i + C.N + 1] : [i]) a[q] = poor ? 4 : p.k === 'm' ? 3 : 2; });
    bind(2, G.cells); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, C.N, C.H, gl.RED, gl.UNSIGNED_BYTE, a);
    }
    bind(2, G.cells);
    const T = G.grid; gl.useProgram(T.p); gl.uniform4f(T.cam, cam.u, cam.v, sx, sy); gl.uniform1i(T.cells, 2); gl.uniform1i(T.hgt, 1); gl.uniform1i(T.clean, 5); bind(5, G.clean); gl.bindVertexArray(G.gridVao); gl.drawArrays(gl.TRIANGLES, 0, G.gridN); gl.bindVertexArray(G.empty);
  }
  const T = G.ghost; gl.useProgram(T.p); gl.uniform4f(T.cam, cam.u, cam.v, sx, sy); gl.uniform1i(T.img, 0); gl.uniform1i(T.hgt, 1); gl.uniform1i(T.info, 3);
  for (const list of [fading, C.tool ? ghosts : []]) {
    gl.uniform1f(T.tone, poor ? 0 : 1);
    for (const q of list) { const n = setPart(T, q); bind(0, G.img[n]); bind(3, G.info[n]); gl.uniform4f(T.box, q.px / PX, q.py / PX, q.img.w / PX, q.img.h / PX); quad(); }
  }
  gl.activeTexture(gl.TEXTURE0);
}
let drawn = 0;
let ghosts10 = [];
// силуэты: где встанет отряд, пока игрок выбирает место
function shades() {
  const out = [], put = (kind, p, dir) => { const x = p[0], y = p[1], z = p[3] || (p[2] >= Battle.cells ? Battle.topZ(p[2]) : groundZ(x, y)); out.push({ x, y, u: toU(x, y), v: toV(x, y, z), z, d: x + y, frame: Battle.walkOf(0, kind, dir) + 8, size: kind === 'heavy' ? 1.19 : 1, tone: 1.25, lit: 1 }); };
  Castle.plan.forEach((p, c) => { if (p.pot === 1) { const n = Battle.own(c), x = Battle.cx(n), y = Battle.cy(n), z = Battle.topZ(n); out.push({ x, y, u: toU(x, y), v: toV(x, y, z), z, d: x + y, frame: 992, size: 1, tone: 1.25, lit: 1 }); } });
  if (army && order === 'x') for (const o of Battle.gone) if (!Battle.busy(o.cell)) o.spots.slice(0, o.n).forEach(p => put(o.kind, p, 4));
  if (spot) for (const p of spot.spots) put(chosen ? chosen.kind : order, p, 4);
  return out;
}
function ghostBows() { const out = []; Castle.plan.forEach((p, c) => { if (p.pot === 3) { const n = Battle.own(c), x = Battle.cx(n) + 2, y = Battle.cy(n) + 2, z = groundZ(x, y), T = Battle.threat(x, y), w = Math.atan2(T.y - y, T.x - x); out.push({ kind: 'trebuchet', pic: 0, dir: (Math.round(w / (Math.PI / 4)) % 8 + 8) % 8, z, mu: toU(x, y), mv: toV(x, y, z) }); } if (p.pot !== 2) return; const n = Battle.own(c), x = Battle.cx(n), y = Battle.cy(n), z = Battle.topZ(n), w = Battle.outward({ node: n + Battle.cells, x, y, home: [x, y, n + Battle.cells] }); out.push({ kind: 'ballista', pic: 0, dir: (Math.round(w / (Math.PI / 4)) % 8 + 8) % 8, z, mu: toU(x, y), mv: toV(x, y, z) }); }); return out; }
function drawMen(fade, list) {
  const ghost = !!list; if (!ghost) list = Battle.engines.concat(Battle.boats, flat ? [] : Battle.trebs).reduce((a, e) => e.crew.length ? a.concat(e.crew) : a, flat ? Battle.men.filter(m => m.team) : Battle.men.concat(Battle.pots, Battle.folk));
  const hw = cssW / 2 / cam.z + 4, hh = cssH / 2 / cam.z + 4, near = [];
  if (!ghost) drawn = 0;
  if (fade <= .01 || !list.length) return;
  for (const m of list) if (!(m.hide > 0) && Math.abs(m.u - cam.u) < hw && Math.abs(m.v - cam.v) < hh) near.push(m);
  near.sort((a, b) => (b.dead ? 1 : 0) - (a.dead ? 1 : 0) || b.d - a.d); if (near.length > 900) near.splice(0, near.length - 900); const many = near.length; if (!ghost) drawn = many;
  let o = 0;
  for (const m of near) {
    inst[o] = m.u; inst[o + 1] = m.v; inst[o + 2] = m.cling ? m.z + 2.8 : m.z; inst[o + 3] = ghost ? 3 : m.dead || m.prop ? 0 : m.team === 0 ? 1 : 2; const f = m.frame, A = land.men, place = 1 + A[f * 6 + 4] / 2 + A[f * 6 + 5] * 1024; inst[o + 4] = m.team === 1 && f > 863 && (f < 992 || f > 1007) ? -place : place; inst[o + 5] = m.size; inst[o + 6] = m.tone + (chosen && m.q === chosen && !m.dead ? 10 : 0); inst[o + 7] = m.lit;
    // рисуем только ту часть клетки, где есть фигура: пустые края дорого стоят, когда солдаты крупные
    for (let k = 0; k < 4; k++) inst[o + 8 + k] = A[f * 6 + k] / (k % 2 ? 160 : 128);
    o += 12;
  }
  if (!many) { if (!ghost) for (const e of things()) thing(e, fade); return; }
  const M = G.man; gl.useProgram(M.p); gl.bindVertexArray(G.vao); gl.bindBuffer(gl.ARRAY_BUFFER, G.buf);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, inst, 0, many * 12);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindTexture(gl.TEXTURE_2D, G.men);
  gl.uniform4f(M.cam, cam.u, cam.v, 2 * cam.z / cssW, 2 * cam.z / cssH); gl.uniform1i(M.img, 0); gl.uniform1i(M.hgt, 1); gl.uniform1i(M.clean, 5); gl.uniform2f(M.size, MAPW, MAPH); gl.uniform1f(M.fade, fade); gl.uniform1f(M.xray, xray ? 1 : 0); gl.uniform1f(M.fine, cam.z * dpr / PX > 1.05 ? 1 : 0);   // мягкий край у стен нужен только вблизи
  if (!ghost) { gl.uniform1f(M.shade, 1); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, many); }
  gl.uniform1f(M.shade, 0);
  // машины рисуются между теми, кто за ними, и теми, кто перед ними
  let from = 0; const run = to => { if (to <= from) return; gl.useProgram(M.p); gl.bindVertexArray(G.vao); gl.bindBuffer(gl.ARRAY_BUFFER, G.buf); gl.bindTexture(gl.TEXTURE_2D, G.men); for (const i of [0, 1, 2]) gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, from * 48 + i * 16); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, to - from); from = to; };
  if (!ghost) for (const e of things().sort((a, b) => b.d - a.d)) { let k = from; while (k < many && (near[k].dead || near[k].d > e.d)) k++; run(k); thing(e, fade); }
  run(many); if (!ghost) { gl.bindVertexArray(G.vao); gl.bindBuffer(gl.ARRAY_BUFFER, G.buf); } if (!ghost) for (const i of [0, 1, 2]) gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16);
}

// машины и то, что несут на руках, рисуются в общем порядке с людьми
const ROOF = 3;
// колесо мельницы: стоит в реке и крутится, пока мельница цела. Полный круг за шесть секунд, лопатка сменяет лопатку, поэтому кадров всего восемь
function millWheel() { const m = Castle.mill(); if (!m || m.x === undefined) return null; const z = Castle.RIVER; return { kind: 'wheel', dir: 0, pic: (m.s % 2 ? 0 : 8) + Math.floor(performance.now() / 1000 * 11) % 8, z, mu: toU(m.x, m.y), mv: toV(m.x, m.y, z), d: m.x + m.y }; }
function things() {
  const hw = cssW / 2 / cam.z + 12, hh = cssH / 2 / cam.z + 12, out = Battle.engines.concat(flat ? [] : Battle.bows, flat ? [] : Battle.trebs).filter(e => Math.abs(e.mu - cam.u) < hw && Math.abs(e.mv - cam.v) < hh);
  for (const o of Battle.gear) if (o.h >= .6 && Math.abs(toU(o.x, o.y) - cam.u) < hw && Math.abs(toV(o.x, o.y, o.z) - cam.v) < hh) out.push({ o, d: o.x + o.y - 2.2 });
  for (const o of Battle.boats) if (land.boatPx && Math.abs(o.mu - cam.u) < hw && Math.abs(o.mv - cam.v) < hh) out.push({ boat: o, d: o.d + 7 }, { boat: o, d: o.d - 7, near: 4 });      // люди сидят между дальним и ближним бортом
  if (Battle.lair) for (const t of Battle.lair.items) { const mu = toU(t.x, t.y), mv = toV(t.x, t.y, t.z); if (Math.abs(mu - cam.u) < hw && Math.abs(mv - cam.v) < hh) out.push({ kind: 'tent', dir: 0, pic: t.pic, z: t.z, mu, mv, d: t.x + t.y }); }
  const w = flat ? null : millWheel(); if (w && Math.abs(w.mu - cam.u) < hw && Math.abs(w.mv - cam.v) < hh) out.push(w);
  if (!flat) for (const o of Battle.gaps.values()) { const x = Battle.cx(o.g), y = Battle.cy(o.g); if (o.logs > .02 && Math.abs(toU(x, y) - cam.u) < hw && Math.abs(toV(x, y, 0) - cam.v) < hh + 8) out.push({ gap: o, d: x + y - .6 }); } return out;
}
function thing(e, fade) { if (e.boat) { const o = e.boat; drawEngine({ kind: 'boat', dir: o.dir, pic: o.pic + (e.near || 0), z: o.z, mu: o.mu, mv: o.mv }, fade); return; } if (e.gap) { if (fade > .35) drawBars(fade, 6, e.gap); return; } if (e.o) { if (fade > .35) drawBars(fade, 5, e.o); return; } drawEngine(e, fade); if (e.stuck && !e.dead && fade > .35) drawBars(fade, 5, e); }
function drawEngine(e, fade) {
  const n = { ballista: 'bal', trebuchet: 'treb', sow: 'sow', belfry: 'belfry', boat: 'boat', wheel: 'wheel', tent: 'lager' }[e.kind] || 'eng', f = n === 'wheel' ? Castle.WHEEL[e.pic] : land[n][e.dir * { bal: 3, treb: 4, sow: 3, belfry: 5, boat: 8, eng: 10, lager: 4 }[n] + e.pic], T = G.eng, [w, h] = G[n + 'Size'], K = (n === 'wheel' ? PX : land[n + 'Px']) / (e.tall || 1); if (!f) return;
  gl.useProgram(T.p); gl.bindVertexArray(G.empty); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindTexture(gl.TEXTURE_2D, n === 'eng' ? G.engines : G[n]);
  gl.uniform4f(T.cam, cam.u, cam.v, 2 * cam.z / cssW, 2 * cam.z / cssH); gl.uniform1i(T.img, 0); gl.uniform1i(T.hgt, 1); gl.uniform1f(T.fade, fade); gl.uniform2f(T.foot, e.z, e.mv);
  gl.uniform4f(T.box, e.mu - f[4] / K, e.mv - f[5] / K, f[2] / K, f[3] / K); gl.uniform4f(T.tex, f[0] / w, f[1] / h, f[2] / w, f[3] / h); quad();
}
function drawBars(fade, what, one) {
  if (fade <= .01 && what < 2) return;
  let n = 0;
  // полоска от точки a до b, шириной w поперёк направления (px, py)
  const add = (a, b, px, py, w, kind, pz = 0) => {
    if (n >= 1099) return; const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const at = (p, s) => [toU(p[0] + px * w * s, p[1] + py * w * s), toV(p[0] + px * w * s, p[1] + py * w * s, p[2] + pz * w * s), what === 4 ? 99 : p[2] + pz * w * s + (what === 6 ? .6 : 0)];   // на плане стены ничего не закрывают
    const e = kind > 1 && kind < 7 || kind > 9 ? 1 : L, v = [[...at(a, -.5), 0, 0, kind], [...at(a, .5), 1, 0, kind], [...at(b, -.5), 0, e, kind], [...at(b, .5), 1, e, kind]];
    [0, 1, 2, 1, 3, 2].forEach((i, k) => bars.set(v[i], (n * 6 + k) * 6)); n++;
  };
  const ladder = (a, b) => { const x = b[0] - a[0], y = b[1] - a[1], L = Math.hypot(x, y); add(a, b, L > .05 ? -y / L : S2, L > .05 ? x / L : -S2, .8, 0); };
  const board = (x, y, z, c, s) => { add([x - c * 2.9, y - s * 2.9, z - .2], [x + c * 2.9, y + s * 2.9, z - .2], -s, c, 1.55, 7.3); add([x - c * 2.9, y - s * 2.9, z], [x + c * 2.9, y + s * 2.9, z], -s, c, 1.5, 7.9); };
  // стрелы, застрявшие в мостике или в крыше тарана; с дальнего ската их не видно
  const stuck = (o, x, y, face, top) => { const c = Math.cos(face), s = Math.sin(face); for (const [u, v, w] of o.stuck || []) { if (o.engine && (c - s) * v > .1) continue; const X = x + c * u - s * v, Y = y + s * u + c * v, Z = top(v), a = w + face; shaft([X, Y, Z], [Math.cos(a) * .55, Math.sin(a) * .55, -.6], 0, true); } };
  // стрела: древко, наконечник, оперение. Полоска всегда повёрнута к зрителю, поэтому видна и тогда, когда летит вдоль экрана. size: длина в метрах, наименьшая длина в точках, ширина от длины
  const SHAFT = [[1.45, 17, .21], [1.15, 14, .26], [2.2, 24, .21]];
  const shaft = (p, d, k, dead) => {
    const [len, dot, wide] = SHAFT[k], L = Math.max(len, dot / cam.z), M = Math.hypot(...d) || 1, a = d.map((v, i) => p[i] - v / M * L), u = toU(p[0], p[1]) - toU(a[0], a[1]), v = toV(...p) - toV(...a), l = Math.hypot(u, v) || 1;
    add(a, p, -v / l * S2, v / l * S2, Math.max(len, dot / cam.z) * wide, 30 + k + (dead ? .4 : 0), -u / l / COS);
  };
  const flight = a => {
    const at = t => [a.a[0] + (a.b[0] - a.a[0]) * t, a.a[1] + (a.b[1] - a.a[1]) * t, a.a[2] + (a.b[2] - a.a[2]) * t + a.bend * 4 * t * (1 - t)], t = Math.min(1, a.t / a.T), p = at(t), o = at(t - .04), d = [p[0] - o[0], p[1] - o[1], p[2] - o[2]];
    if (!a.tar) { shaft(p, d, a.big ? 2 : a.bolt ? 1 : 0, a.done); return; } const k = 1.9 / (Math.hypot(...d) || 1); add([p[0] - d[0] * k, p[1] - d[1] * k, p[2] - d[2] * k], p, .7071, -.7071, a.tar * 1.9, 23);
  };
  if (what === 5) {
    if (one.engine) stuck(one, one.x, one.y, one.face, v => one.z + ROOF - Math.abs(v) * .75);
    else if (one.kind === 'ladder') ladder(...Battle.ends(one)); else { const o = one.show || one; board(o.x, o.y, o.z, Math.cos(o.face), Math.sin(o.face)); stuck(one, o.x, o.y, o.face, () => o.z); }
  } else if (what === 6) {
    // завал в проломе: брёвна поперёк дыры, растут снизу вверх, и заострённые колья наружу; разбитый оседает
    const [dx, dy] = one.d, x = Battle.cx(one.g), y = Battle.cy(one.g), z = groundZ(x, y), k = one.logs, sag = one.shut ? .72 + .28 * one.hp / Battle.GAP.hp : 1, list = [];
    const h = (i, v) => { const q = Math.sin(one.g * 12.9 + i * 78.2 + v * 37.7) * 437.5; return q - Math.floor(q) - .5; }, P = (u, v, w) => [x + dx * u - dy * v, y + dy * u + dx * v, z + w * sag], dark = one.burn > 0 ? .35 : 0;
    const log = (a, b, w, tone) => { const p = P(...a), q = P(...b), X = toU(q[0], q[1]) - toU(p[0], p[1]), Y = toV(q[0], q[1], q[2]) - toV(p[0], p[1], p[2]), L = Math.hypot(X, Y) || 1; list.push([p, q, w, tone - dark, p[0] + p[1] + q[0] + q[1] - (p[2] + q[2]) * .8, -Y / L]); };
    for (let i = 0, n = Math.ceil(k * 26); i < n; i++) { const r = Math.floor(i / 5), u = (i % 5 - 2) * .5 * (1 - r * .16) + h(i, 1) * .25, e = 1.75 + h(i, 2) * .5, t = h(i, 3) * .5; log([u - t * .5, -e, .45 + r * .5 + h(i, 4) * .4], [u + t * .5, e, .45 + r * .5 + h(i, 5) * .4], .6 + h(i, 6) * .16, .62 + h(i, 7) * .5); }
    for (let i = 0, n = Math.floor(Math.max(0, k - .35) / .65 * 7); i < n; i++) { const v = (i - 3) * .55 + h(i, 8) * .3; log([.9, v + h(i, 9) * .5, .25], [-1.9 + h(i, 10) * .4, v, 2.3 + h(i, 11) * .6], .3, .85 + h(i, 12) * .2); }
    list.sort((a, b) => b[4] - a[4]); for (const [p, q, w, t] of list) { const c = clamp(t, .12, .96), X = q[0] - p[0], Y = q[1] - p[1], L = Math.hypot(X, Y) || 1, across = Math.abs(X - Y) / L > .5; add([p[0], p[1], p[2] - .05], [q[0], q[1], q[2] - .05], across ? 0 : S2, across ? 0 : -S2, w * 1.22, 8 + c * .3, across ? 1 : 0); add(p, q, across ? 0 : S2, across ? 0 : -S2, w, 8 + c, across ? 1 : 0); }
  } else if (what === 3) {
    // створки ворот в глубине арки; выбитые лежат обломками перед ней
    for (const l of Battle.leaves.values()) {
      const z = groundZ(l.x, l.y), P = (a, b) => l.side ? [l.x + a, l.y - 1 + b] : [l.x - 1 + b, l.y + a];     // a поперёк прохода, b в глубину
      if (l.bar) {      // решётка перед створками: опущена, пока через ворота не идут свои
const up = smooth(0, 1, l.a) * 2.9, R = 1.2, H = 1.85, deep = -.5; for (let i = 0; i < 6; i++) { const a = -.8 + i * .37, p = P(a, deep), top = H + Math.sqrt(R * R - a * a); if (up < top) add([...p, z + up], [...p, z + top], S2, -S2, .15, 7.78); } for (let h = .35; h + up < H + R - .1; h += .5) { const e = Math.max(0, up + h - H), w = Math.sqrt(R * R - e * e), p = P(-Math.min(w, .86), deep - .04), q = P(w, deep - .04); add([...p, z + up + h], [...q, z + up + h], 0, 0, .13, 7.9, 1); }
      }
      if (l.broken) { for (const [a, b, da, db, w] of [[-.9, -2.2, .9, .5, .3], [.3, -1.9, 1.1, -.4, .28], [-.2, -2.9, .5, .9, .26], [.9, -3.1, -.9, .3, .3]]) { const p = P(a, b), q = P(a + da, b + db), L = Math.hypot(da, db); add([...p, z + .15], [...q, z + .3], -(q[1] - p[1]) / L, (q[0] - p[0]) / L, w, 7.62); } continue; }
      const w = smooth(0, 1, l.a) * 1.45; for (const s of [-1, 1]) { const p = P(s * 1.3, 0), q = P(s * (1.3 - 1.32 * Math.cos(w)), Math.sin(w) * 1.32); add([...p, z + 1.75], [...q, z + 1.75], 0, 0, 3.6, 7 + clamp(.8 - .3 * l.wear - (s > 0 ? .08 : 0), .3, .98), 1); }
    }
    // подкоп: вздутая земля над ходом от навеса к стене и куча вынутой земли за навесом
    for (const e of Battle.engines) if (e.trail && (e.dug || e.scar) > 0) {
      const a = e.trail, x0 = Battle.cx(a.g), y0 = Battle.cy(a.g), h = (i, v) => { const q = Math.sin(a.g * 12.9 + i * 78.2 + v * 37.7) * 437.5; return q - Math.floor(q) - .5; }, dug = e.dug || e.scar, end = 2.6 + dug;
      const heap = (u, v, r, i) => { const x = x0 + a.d[0] * u - a.d[1] * v, y = y0 + a.d[1] * u + a.d[0] * v, z = groundZ(x, y) + .1, w = h(i, 5) * 6.3, c = Math.cos(w) * r, t = Math.sin(w) * r; add([x - c, y - t, z], [x + c, y + t, z], -t / r, c / r, r * 2, 24.5); };
      for (let u = 2.6, i = 0; u < end; u += .8, i++) heap(u, h(i, 1) * .5, .85 + h(i, 2) * .4, i);
      for (let i = 0, n = Math.min(9, 1 + dug / 2); i < n; i++) heap(-5 - h(i, 3) * 1.6, h(i, 4) * 3.4, .8 + h(i, 6) * .5, 60 + i);
    }
    // засыпанный ров: вязанки хвороста и земля, снизу вверх; остаются и после боя, пока ров не расчистят
    const hw = cssW / 2 / cam.z + 6, hh = cssH / 2 / cam.z + 6;
    for (let c = 0; c < Castle.cells.length; c++) {
      const k = Castle.filled(c); if (!k) continue; const g = Battle.own(c), x = Battle.cx(g), y = Battle.cy(g), z = Castle.base(c); if (Math.abs(toU(x, y) - cam.u) > hw || Math.abs(toV(x, y, z) - cam.v) > hh) continue;
      if (k > .5) add([x - 2.3, y, z - 1.5 + 1.6 * k], [x + 2.3, y, z - 1.5 + 1.6 * k], 0, 1, 4.6, 24.5);
      for (let i = 0, n = Math.ceil(k * 22); i < n; i++) {
        const h = v => { const q = Math.sin(c * 12.9 + i * 78.2 + v * 37.7) * 437.5; return q - Math.floor(q) - .5; }, w = h(1) * 6.3, L = 1 + h(2) * .5, X = x + h(3) * 3.1, Y = y + h(4) * 3.1, top = z - 1.5 + 1.75 * i / 22 + (i > 16 ? .2 : 0);
        add([X - Math.cos(w) * L, Y - Math.sin(w) * L, top], [X + Math.cos(w) * L, Y + Math.sin(w) * L, top + h(5) * .3], -Math.sin(w), Math.cos(w), .42 + h(6) * .16, 25 + .5 + h(7) * .8);
      }
    }
    // переносные мостики: уложенные, на руках и брошенные
    for (const [g, o] of Battle.planks) board(Battle.cx(g), Battle.cy(g), Battle.zb(g) + .25, o.d[0], o.d[1]), stuck(o, Battle.cx(g), Battle.cy(g), o.face, () => Battle.zb(g) + .25);
    // выжженная и горящая земля под стеной
    for (const f of Battle.fires) { const k = f.t < f.life ? Math.min(1, f.t * 2.5, (f.life - f.t) / 2.5) : 0, r = f.r * (f.t > f.life ? Math.max(.05, 1 - (f.t - f.life) / 8) : 1) * 1.1; add([f.x - r, f.y, f.z + .06], [f.x + r, f.y, f.z + .06], 0, 1, r * 2, 21 + .97 * k * (.85 + .1 * Math.sin(clock * 11))); }
    for (const o of Battle.gear) if (o.h < .6) { if (o.kind === 'ladder') ladder(...Battle.ends(o)); else { board(o.x, o.y, o.z, Math.cos(o.face), Math.sin(o.face)); stuck(o, o.x, o.y, o.face, () => o.z); } }
    for (const b of Battle.bridges.values()) {
      const [dx, dy] = b.d, a = smooth(0, 1, b.up) * 1.54, x = Battle.cx(b.t) + dx * 2.08, y = Battle.cy(b.t) + dy * 2.08, c = Math.cos(a) * 4.55, h = Math.sin(a) * 4.55, z = Battle.zb(b.t) + .1, end = [x + dx * c, y + dy * c, z + h];
      if (c > .6) add([x + .5, y, z - .6], [x + dx * c + .5, y + dy * c, z - .6], -dy, dx, 3, 1);
      const light = b.up < .02 ? .99 : .99 - .35 * Math.sin(a) * (dx > 0 || dy > 0 ? 1.4 : .6);
      add([x, y, z - .2], [end[0], end[1], end[2] - .2 * Math.cos(a)], -dy, dx, 3.1, 7.3); add([x, y, z], end, -dy, dx, 3.1, 7 + clamp(light, .2, .99));
      if (!b.cut) for (const s of [-1.45, 1.45]) add([x - dx * .05 - dy * s, y - dy * .05 + dx * s, z + 4.9], [end[0] - dx * .3 * Math.cos(a) - dy * s, end[1] - dy * .3 * Math.cos(a) + dx * s, end[2] + .05], S2, -S2, .09, 1);
    }
    for (const l of Battle.ladders.values()) if (!l.deck) ladder(...Battle.rungs(l));
    for (const a of Battle.arrows) if (a.done && !a.tar && a.t < a.T + 3) flight(a);
  } else if (what === 4) {
    // план в бою: круг это свой, ромб враг, белая кайма значит «на стене»
    const r = Math.max(.62, 4.5 / cam.z), low = (x, y) => groundZ(x, y), sign = (x, y, r, kind) => { const z = low(x, y); add([x, y, z - r / COS], [x, y, z + r / COS], S2, -S2, r * 2, kind); };
    for (const l of Battle.ladders.values()) { const f = l.foot, t = l.top, z = low(f[0], f[1]), k = Math.max(1.3, 9 / cam.z); add([f[0] - l.d[0] * .8, f[1] - l.d[1] * .8, z], [t[0] + l.d[0] * .8, t[1] + l.d[1] * .8, z], -l.d[1], l.d[0], k, l.ready < 1 ? 18 : 17); }
    for (const [g, o] of Battle.planks) add([Battle.cx(g) - o.d[0] * 2.4, Battle.cy(g) - o.d[1] * 2.4, 0].map((v, i) => i < 2 ? v : low(Battle.cx(g), Battle.cy(g))), [Battle.cx(g) + o.d[0] * 2.4, Battle.cy(g) + o.d[1] * 2.4, low(Battle.cx(g), Battle.cy(g))], -o.d[1], o.d[0], 1.7, 7.9);
    for (const o of Battle.gear) { const p = o.show || o, c = Math.cos(p.face), s = Math.sin(p.face), z = low(p.x, p.y), L = Math.max(3.2, 11 / cam.z); add([p.x - c * L, p.y - s * L, z], [p.x + c * L, p.y + s * L, z], -s, c, Math.max(1.5, 8 / cam.z), o.kind === 'board' ? 7.9 : 17); }
    for (const o of Battle.gaps.values()) if (o.logs > .02) { const x = Battle.cx(o.g), y = Battle.cy(o.g), z = low(x, y); for (const [a, b, c, d] of [[-1.7, -1.7, 1.7, 1.7], [-1.7, 1.7, 1.7, -1.7], [-1.8, 0, 1.8, 0]]) add([x + a, y + b, z], [x + c, y + d, z], -(d - b) / Math.hypot(c - a, d - b), (c - a) / Math.hypot(c - a, d - b), .7 * Math.max(.3, o.logs), o.burn > 0 ? 7.5 : 7.9); }
    for (const e of Battle.engines) if (!e.dead) sign(e.x, e.y, Math.max(1.7, 9 / cam.z), 16);
    drawn = 0;
    for (const m of [...Battle.men].sort((a, b) => b.team - a.team || (b.q === chosen ? 0 : 1) - (a.q === chosen ? 0 : 1))) {
      if (m.dead || m.hide > 0) continue; const up = m.z - low(m.x, m.y) > 2 ? 1 : 0; drawn++;
      sign(m.x, m.y, r * (up ? 1.25 : Battle.rides(m.kind) ? 1.45 : 1), 10 + up + (m.team ? 2 : m.q === chosen ? 4 : 0));
    }
    for (const a of Battle.stones) { const t = Math.min(1, a.t / a.T); sign(a.a[0] + (a.b[0] - a.a[0]) * t, a.a[1] + (a.b[1] - a.a[1]) * t, a.r || Math.max(a.size || .6, 4 / cam.z), 5); }
    for (const f of Battle.fires) if (f.t < f.life) add([f.x - f.r, f.y, f.z], [f.x + f.r, f.y, f.z], 0, 1, f.r * 2, 21.95);
    for (const p of Battle.puffs) if (!p.dark && !p.fire) sign(p.x, p.y, p.r * (.5 + .8 * p.t / p.life), 6 + .95 * Math.min(1, p.t * 8) * (1 - p.t / p.life));
  } else if (!what) {
    if (Battle.mode === 'battle') for (const q of Battle.squads) if (q.team && q.task && q.task.w >= 0 && !q.task.board && !q.task.cover) for (const m of q.men) if (m.load && !m.dead && !m.leg) { const c = Math.cos(m.face), s = Math.sin(m.face); add([m.x - c * .1 + s * .75, m.y - s * .1 - c * .75, m.z + 1.55], [m.x - c * .1 - s * .75, m.y - s * .1 + c * .75, m.z + 1.65], .35, -.35, .8, 25.7); }
    // крюками на шестах стягивают поднятый мост
    for (const b of Battle.bridges.values()) if (b.pull && !b.cut) {
      const [dx, dy] = b.d, a = smooth(0, 1, b.up) * 1.54, x = Battle.cx(b.t) + dx * 2.08, y = Battle.cy(b.t) + dy * 2.08, z = Battle.zb(b.t) + .1, jerk = Math.sin(clock * 5) * .12;
      for (const s of [-1, 0, 1]) { const S = s * 1.1, tip = [x + dx * (Math.cos(a) * 4.4 + .15) - dy * S, y + dy * (Math.cos(a) * 4.4 + .15) + dx * S, z + Math.sin(a) * (4.2 - Math.abs(s) * .5)], h = [Battle.cx(b.g) + dx * (3 + jerk) - dy * s * .9, Battle.cy(b.g) + dy * (3 + jerk) + dx * s * .9, z + 1.2]; add(h, tip, S2, -S2, .11, 1); add(tip, [tip[0] - dx * .1, tip[1] - dy * .1, tip[2] - .45], S2, -S2, .16, 1); }
    }
  } else if (what === 2) {
    // куда можно поставить отряд и кто сейчас выделен
    for (const c of fits) if (Castle.cells[c] === 's') { const n = Battle.own(c), x = Battle.cx(n), y = Battle.cy(n), d = Battle.stairDir(c), at = u => [x + d[0] * u, y + d[1] * u, Battle.stairAt(c, x + d[0] * u, y + d[1] * u) + .35]; add(at(-1.9), at(1.95), -d[1], d[0], 2.3, 2); } else if (Battle.topOf(c)) { const x = Castle.X0 + (c % Castle.N + .5) * 4, y = Castle.Y0 + (Math.floor(c / Castle.N) + .5) * 4, z = Battle.topZ(c) + .05; add([x - 1.85, y, z], [x + 1.85, y, z], 0, 1, 3.7, tight.has(c) ? 2.15 : 2); }
    // до боя: какие постройки остались повреждёнными
    if (Battle.mode !== 'battle' && !fits.length) for (const c of Castle.damaged()) if (!Castle.plan.has(c)) { const g = Battle.own(c), moat = Castle.cells[c] === 'm', ruin = Castle.ruin(c), x = Battle.cx(g), y = Battle.cy(g), z = moat ? Castle.base(c) + .1 : ruin ? groundZ(x, y) + .8 : Battle.topZ(g) + .06; add([x - 1.75, y, z], [x + 1.75, y, z], 0, 1, 3.5, 2.3); }
    for (const g of ghosts10) add([g.x - .62, g.y, g.z + .05], [g.x + .62, g.y, g.z + .05], 0, 1, 1.24, 4);
    if (chosen && chosen.royal) { const k = chosen.men[0], p = spot ? spot.spots[0] : k && [k.x, k.y]; if (p) ring(add, p[0], p[1]); }
    { const k = cryNow(); if (k >= 0) for (const d of [0, .18]) if (k > d) ring(add, Battle.call.x, Battle.call.y, Battle.ROYAL.r * Math.min(1, (k - d) / (1 - d))); }      // клич короля: кольцо расходится один раз
    if (chosen) for (const m of chosen.men) if (!m.dead && !(m.hide > 0) && !m.leg) { const r = Battle.rides(m.kind) ? 1.15 : .62; add([m.x - r, m.y, m.z + .05], [m.x + r, m.y, m.z + .05], 0, 1, r * 2, 3); }
  } else {
    const flame = (x, y, z, w, h, i) => add([x, y, z - .15], [x, y, z + h * (.85 + .15 * Math.sin(clock * 9 + i * 2.1))], S2, -S2, w, 20 + (clock * .9 + i * .37) % 1 * .98);
    // горящий снаряд: пламя вокруг и язык позади
    const burnBall = (a, t) => { for (let i = 0; i < 4; i++) { const q = Math.max(0, t - i * .012), at = d => a.a[d] + (a.b[d] - a.a[d]) * q + (d > 1 ? a.bend * 4 * q * (1 - q) : 0); ball(at(0), at(1), at(2), 1.5 - i * .28, 23.85 - i * .15); } const x = a.a[0] + (a.b[0] - a.a[0]) * t, y = a.a[1] + (a.b[1] - a.a[1]) * t, z = a.a[2] + (a.b[2] - a.a[2]) * t + a.bend * 4 * t * (1 - t); flame(x, y, z - .6, 2, 2.6, 3); };
    const ball = (x, y, z, r, kind) => add([x, y, z - r / COS], [x, y, z + r / COS], S2, -S2, r * 2, kind);
    for (const a of Battle.stones) { const t = Math.min(1, a.t / a.T); ball(a.a[0] + (a.b[0] - a.a[0]) * t, a.a[1] + (a.b[1] - a.a[1]) * t, a.a[2] + (a.b[2] - a.a[2]) * t + a.bend * 4 * t * (1 - t), a.r || a.size || .5, 5); if (a.fire) burnBall(a, t); }
    for (const p of Battle.puffs) if (p.fire) ball(p.x, p.y, p.z, p.r * (.7 + 1.6 * p.t / p.life), 23 + .85 * (1 - p.t / p.life)); else ball(p.x, p.y, p.z, p.r * (.5 + (p.dark ? 1.3 : .8) * p.t / p.life), (p.dark && !p.pale ? 22 : 6) + .95 * Math.min(1, p.t * (p.dark ? 3 : 8)) * (1 - p.t / p.life));
    for (const f of Battle.fires) { const k = f.t < f.life ? Math.min(1, f.t * 2.5, (f.life - f.t) / 2.5) : 0; for (let i = 0; i < 7 && k > .02; i++) { const a = i * 2.4, r = f.r * .8 * Math.sqrt(i / 7); flame(f.x + Math.cos(a) * r, f.y + Math.sin(a) * r, f.z, 2.2 + i % 3 * .3, (3.5 + i % 4 * .4 - r * .5) * k, i); } }
    for (const o of Battle.gaps.values()) if (o.burn > 0) { const k = Math.min(1, o.burn / 2, (14.4 - o.burn) / 2), x = Battle.cx(o.g), y = Battle.cy(o.g), z = groundZ(x, y); for (let i = 0; i < 6; i++) { const v = (i - 2.5) * .62; flame(x - o.d[1] * v + o.d[0] * (i % 2 - .5) * .7, y + o.d[0] * v + o.d[1] * (i % 2 - .5) * .7, z + .5 + i % 3 * .5, 1.7, (2.6 + i % 3 * .5) * k, i + 5); } }
    for (const [g, t] of Battle.alight) { const w = Castle.fit(Battle.plotOf(g)), x = Battle.cx(g), y = Battle.cy(g), roof = Battle.topAt(g) > 1, k = Math.min(1, t / 2); for (let i = 0; i < 6; i++) { let X = x + (i % 3 - 1) * 1.2, Y = y + (i % 2 - .5) * 1.6; if (roof) { const s = [0, 1, 2, 3].filter(s => w >> s & 1), d = [[1, 0], [0, 1], [-1, 0], [0, -1]][s[i % s.length] || 0], v = ((i >> 1) - 1) * 1.3; X = x + d[0] * 2.2 - d[1] * v; Y = y + d[1] * 2.2 + d[0] * v; } flame(X, Y, roof ? Battle.topZ(g) + .3 : groundZ(x, y) + .5, 1.6, (2.4 + i % 3 * .4) * k, i + 5); } }
    for (const e of Battle.engines.concat(Battle.trebs)) if (e.burn > 0) { const k = Math.min(1, e.burn / 2) , c = Math.cos(e.face), s = Math.sin(e.face); for (let i = 0; i < 4; i++) { const a = -2.4 + i * 1.6, b = i % 2 ? .6 : -.5; flame(e.x + a * c - b * s, e.y + a * s + b * c, e.z + 1.7, 2.1, (2.8 + i % 3 * .4) * k, i + 3); } }
    for (const a of Battle.arrows) if (a.t >= 0 && !(a.done && !a.tar)) flight(a);
  }
  if (!n) return;
  const B = G.bar; gl.useProgram(B.p); gl.bindVertexArray(G.barVao); gl.bindBuffer(gl.ARRAY_BUFFER, G.barBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, bars, 0, n * 36);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); bind(1, G.hgt); gl.activeTexture(gl.TEXTURE0);
  gl.uniform4f(B.cam, cam.u, cam.v, 2 * cam.z / cssW, 2 * cam.z / cssH); gl.uniform1i(B.hgt, 1); gl.uniform1f(B.fade, fade); gl.drawArrays(gl.TRIANGLES, 0, n * 6);
}

// ---------------------------------------------------------------- значки отрядов
const GLYPH = {
  king: '<path d="M10 33V14l6.500 7L22 10l5.500 11 6.500-7v19z" fill="#ffd75e" stroke="#2a1a08" stroke-width="1.500"/><path d="M10 37.500h24" stroke="#ffd75e" stroke-width="3.200"/><circle cx="22" cy="27" r="2.200" fill="#b3261c" stroke="none"/>',
  xbow: '<path d="M9 21c5-9 21-9 26 0" stroke-width="3"/><path d="M9 21l13 7 13-7" stroke-width="1.300"/><path d="M22 41V10" stroke-width="3.200"/><path d="M22 5l3.500 7h-7z" fill="#fff4d8" stroke="none"/>',
  knight: '<path d="M12 37V20c0-8 5-12 10-12s10 4 10 12v17l-10 4z" fill="#fff4d8" stroke-width="1"/><path d="M14.500 21.500h15" stroke="#2a1a08" stroke-width="3" stroke-linecap="butt"/><path d="M22 24v13M17.500 28v5M26.500 28v5" stroke="#2a1a08" stroke-width="1.500"/><path d="M22 8c1-3 5-4 8-2" stroke-width="2.600"/>',
  heavy: '<path d="M11 41c0-9 4-11 4-16l-5 3-3-5 8-8 2-5 4 4c9 2 11 10 11 27z" fill="#fff4d8" stroke-width="1.500"/><path d="M14 17l8 4-3 6M20 27l9-3M18 34l12-3" stroke="#2a1a08" stroke-width="1.700"/><path d="M36 41V8" stroke-width="2.200"/><path d="M36 4l3 7h-6z" fill="#fff4d8" stroke="none"/>',
  horse: '<path d="M13 39c0-9 3-12 3-17l-5 3-3-5 8-9 2-5 4 4c9 2 13 10 13 29z" fill="#fff4d8" stroke-width="1.500"/><circle cx="18.500" cy="16" r="1.400" fill="#1f4c96" stroke="none"/>',
  archer: '<path d="M15 12c13 4 13 20 0 25"/><path d="M15 12v25" stroke-width="1.3"/><path d="M10 24.500h21m-5-4 5 4-5 4"/>',
  sword: '<path d="M22 9l3 4v17h-6V13z" fill="#fff4d8" stroke-width="1"/><path d="M14.500 31h15M22 31v8" stroke-width="3.200"/>',
  ram: '<path d="M9 21l13-8 13 8" /><path d="M8 28h24"  stroke-width="4"/><path d="M32 24l6 4-6 4z" fill="#fff4d8"/><circle cx="15" cy="36" r="3"/><circle cx="28" cy="36" r="3"/>',
  catapult: '<path d="M9 33h26M13 33l9-9 7 9M20 31l12-19"/><circle cx="33" cy="12" r="3.500" fill="#fff4d8" stroke="none"/><circle cx="14" cy="38" r="2.600"/><circle cx="30" cy="38" r="2.600"/>',
  ballista: '<path d="M8 24q14-17 28 0L22 32z"/><path d="M22 42V9m-4 5 4-5 4 5"/>',
  trebuchet: '<path d="M12 40l10-18 10 18M9 32l23-20"/><path d="M7 28h7v8H7z" fill="#fff4d8" stroke="none"/><circle cx="34" cy="11" r="3.300" fill="#fff4d8" stroke="none"/>',
  belfry: '<path d="M14 40V13h16v27z" fill="#fff4d8" stroke-width="1.500"/><path d="M14 13V8h4v3h2.500V8h3v3H26V8h4v5" fill="#fff4d8" stroke-width="1.500"/><path d="M14 22h16M14 31h16M30 14l7 6" stroke="#2a1a08" stroke-width="2"/><circle cx="16" cy="42" r="2.600"/><circle cx="28" cy="42" r="2.600"/>',
  lord: '<path d="M10 33V14l6.500 7L22 10l5.500 11 6.500-7v19z" fill="#ffd75e" stroke="#2a1a08" stroke-width="1.500"/><path d="M10 37.500h24" stroke="#ffd75e" stroke-width="3.200"/>',
  sly: '<g transform="rotate(38 22 25)"><path d="M22 5l4.500 6v17h-9V11z" fill="#fff4d8" stroke="none"/><path d="M12.500 29h19" stroke-width="4"/><path d="M22 30v9" stroke="#e0483a" stroke-width="4.500"/></g>',
  sow: '<path d="M7 25l15-13 15 13" stroke-width="3.200"/><path d="M11 25v11M33 25v11"/><path d="M17 37l8-9M22 25.500q4 0 6 5" stroke-width="2.200"/>',
  spear: '<path d="M22 19v23"/><path d="M22 7l5 8-5 6-5-6z" fill="#fff4d8" stroke-width="1"/>'
};
const NAME = texts({ lord: 'Король врага', archer: 'Лучники', sword: 'Мечники', spear: 'Копейщики', horse: 'Конница', xbow: 'Арбалетчики', knight: 'Рыцари', heavy: 'Тяжёлая конница', ram: 'Таран', catapult: 'Катапульта', ballista: 'Большой арбалет', trebuchet: 'Требушет', belfry: 'Осадная башня', sow: 'Навес', sly: 'Диверсанты', king: 'Король' });
const signs = () => [...Battle.squads, ...Battle.engines];
const marked = new Map();                // отряд -> его значок
function syncMarks() {
  const all = signs();
  for (const q of all) if (!marked.has(q)) {
    const b = document.createElement('div'); b.className = 'mark'; b.title = NAME[q.mask || q.kind]; b.innerHTML = badge(q.team, GLYPH[q.mask || q.kind], q.men && !q.team ? dots(q.rank, 22, 46, 12, 5) : ''); marked.set(q, b); marks.append(b);
  }
  const alive = new Set(all);
  for (const [q, b] of marked) { if (!alive.has(q)) { b.remove(); marked.delete(q); } else { const off = !q.left; if (b.hidden !== off) b.hidden = off; b.classList.toggle('sel', q === chosen); if (!q.team && q.men && q.kind !== 'king') { const g = Battle.bold(q); b.classList.toggle('gild', g); b.classList.toggle('loud', g && Battle.loud()); } } }
}
// опыт отряда точками: одна у новичков, две у бывалых, три у ветеранов
const SKILL = texts(['Новички', 'Бывалые', 'Ветераны']), dots = (rank, x, y, gap, r) => Array.from({ length: rank + 1 }, (_, i) => `<circle cx="${x + (i - rank / 2) * gap}" cy="${y}" r="${r}" fill="#ffd75e" stroke="#2a1a08" stroke-width="${r * .45}"/>`).join('');
const badge = (team, glyph, more = '') => `<svg viewBox="0 0 44 52" fill="none" stroke="#fff4d8" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6.500q18-4 36 0v22q0 15-18 24Q4 43.500 4 28.500z" fill="#0007" stroke="#0004" stroke-width="4"/><path d="M4 4q18-4 36 0v22q0 15-18 24Q4 41 4 26z" fill="${glyph === GLYPH.sly ? '#1d1a24' : team ? '#a3261a' : '#1f4c96'}" stroke="${glyph === GLYPH.sly ? '#e0483a' : '#e9c873'}" stroke-width="2.400"/>${glyph}${more}</svg>`;
// красный знак у края экрана: с какой стороны стоит враг, пока его самого не видно
const posts = [];                         // по знаку на каждую сторону, откуда ждут врага
function drawSide() {
  const on = Battle.mode === 'peace' && Battle.RULES.showSide, from = on ? Battle.FROM() : [];
  while (posts.length < from.length) { const b = document.createElement('button'), q = { el: b, at: '', c: null }; b.type = 'button'; b.className = 'side'; b.hidden = true; b.setAttribute('aria-label', T('Показать врага')); b.innerHTML = badge(1, GLYPH.sword) + '<i></i>'; b.onclick = () => fly({ u: toU(q.c.x, q.c.y), v: toV(q.c.x, q.c.y, 2) }); posts.push(q); $('panel').before(b); }
  posts.forEach((q, n) => {
    const e = q.el, c = q.c = from[n]; if (!c) { if (!e.hidden) e.hidden = true; return; }
    const x = (toU(c.x, c.y) - cam.u) * cam.z + cssW / 2, y = (toV(c.x, c.y, groundZ(c.x, c.y)) - cam.v) * cam.z + cssH / 2;
    const show = x < edge.l || y < (edge.wide ? 0 : 40) || x > cssW - edge.r || y > cssH - (edge.wide ? 0 : 90); if (e.hidden === show) e.hidden = !show; if (!show) return;
    const X = clamp(x, edge.l + 34, cssW - edge.r - 34), Y = edge.wide ? clamp(y, 56, cssH - 34) : clamp(y, 86 + SAFE.t, cssH - 232 - SAFE.b), at = `translate(${Math.round(X)}px,${Math.round(Y)}px)`;
    if (at !== q.at) { e.style.transform = q.at = at; e.lastChild.style.transform = `rotate(${Math.atan2(y - Y, x - X).toFixed(2)}rad) translateX(27px)`; }
  });
}
// вблизи, где значков нет, над выбранным отрядом всё равно висит его значок
let picked = null;
function drawPicked() {
  const q = chosen && chosen.left && (!marksOn || +marks.style.opacity < .5) ? chosen : null;
  if (picked && picked.q !== q) { picked.el.remove(); picked = null; } if (!q) return;
  if (!picked) { picked = { q, el: document.createElement('div') }; picked.el.className = 'mark sel'; picked.el.innerHTML = badge(0, GLYPH[q.kind], dots(q.rank, 22, 46, 12, 5)); $('goals').append(picked.el); }
  picked.el.style.transform = `translate3d(${((q.u - cam.u) * cam.z + cssW / 2).toFixed(1)}px,${((q.v - (flat ? 0 : 2.6) - cam.v) * cam.z + cssH / 2).toFixed(1)}px,0)`;
}
// король удержал отряд от бегства: над отрядом ненадолго поднимается корона
const crowns = new Map();
function crownOver(q) { const el = document.createElement('div'); el.className = 'kept'; el.innerHTML = `<svg viewBox="0 0 44 44">${GLYPH.king}</svg>`; $('goals').append(el); if (crowns.has(q)) crowns.get(q).el.remove(); crowns.set(q, { el, t: clock }); }
function drawCrowns() {
  for (const [q, c] of crowns) {
    if (clock - c.t > 4 || !q.left || Battle.mode !== 'battle') { c.el.remove(); crowns.delete(q); continue; }
    const on = marksOn && +marks.style.opacity >= .5 && q.sx !== undefined, x = on ? q.sx + q.ox : (q.u - cam.u) * cam.z + cssW / 2, y = on ? q.sy + q.oy - (flat ? 34 : 46) : (q.v - 2.2 - cam.v) * cam.z + cssH / 2;
    c.el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
  }
}
const cryNow = () => { const c = Battle.mode === 'battle' && Battle.call, k = c ? (Battle.clock - c.at) / 1.6 : -1; return k >= 0 && k < 1 ? k : -1; };
// над пленным королём красный щит с короной: видно, куда его ведут
let captive = null;
function drawCaptive() {
  const k = Battle.mode === 'battle' && Battle.king, on = k && k.bound && Battle.fate === 'bound'; if (captive) captive.hidden = !on; if (!on) return;
  if (!captive) { captive = document.createElement('div'); captive.className = 'mark sel'; captive.innerHTML = badge(1, GLYPH.king); $('goals').append(captive); }
  captive.style.transform = `translate3d(${((k.u - cam.u) * cam.z + cssW / 2).toFixed(1)}px,${((k.v - (flat ? 0 : 3.2) - cam.v) * cam.z + cssH / 2).toFixed(1)}px,0)`;
}
// флаг стоит там, куда послан отряд, пока тот не дошёл
const flags = new Map();
function drawFlags() {
  drawPicked(); drawCaptive(); drawCrowns(); trail(); const goes = q => q.men.some(m => m.march && !m.dead) || q.hunt && q.left;
  for (const [q, f] of flags) if (!Battle.squads.includes(q) || !goes(q)) { f.el.remove(); flags.delete(q); }
  for (const q of Battle.squads) {
    if (q.team || !goes(q)) continue;
    let f = flags.get(q); if (!f) { f = { el: document.createElement('div'), at: '' }; f.el.className = 'goal'; f.el.innerHTML = '<svg viewBox="0 0 34 46"><ellipse cx="7" cy="43" rx="6" ry="2.500" fill="#0006"/><path d="M7 43V3" stroke="#3a2712" stroke-width="3.600" stroke-linecap="round"/><path d="M8 4q7-3 12 0t12 0l-5 8 5 8q-6 3-12 0t-12 0z" fill="#2458b8" stroke="#f0d27c" stroke-width="1.800" stroke-linejoin="round"/>' + dots(q.rank, 19, 12, 7, 2.6) + '</svg>'; flags.set(q, f); $('goals').append(f.el); }
    let u = 0, v = 0; for (const p of q.want ? [[Battle.cx(q.aim % Battle.cells), Battle.cy(q.aim % Battle.cells), q.aim]] : q.spots) { u += toU(p[0], p[1]) / (q.want ? 1 : q.spots.length); v += toV(p[0], p[1], !flat && p[2] >= Battle.cells ? Battle.topZ(p[2]) : groundZ(p[0], p[1])) / (q.want ? 1 : q.spots.length); }
    if (q.hunt && q.hunt.u !== undefined) { u = q.hunt.mu ?? q.hunt.u; v = q.hunt.mv ?? q.hunt.v; }      // послан на врага: флаг едет вместе с целью
    f.x = (u - cam.u) * cam.z + cssW / 2; f.y = (v - cam.v) * cam.z + cssH / 2; const at = `translate3d(${f.x.toFixed(1)}px,${f.y.toFixed(1)}px,0)`; if (at !== f.at) f.el.style.transform = f.at = at;
    f.el.classList.toggle('sel', q === chosen);
  }
}
const flagAt = (x, y) => { for (const [q, f] of flags) if (Math.abs(x - f.x - 7) < 22 && Math.abs(y - f.y + 20) < 26) return q; return null; };
let marksOn = null;
function drawMarks(show) {
  const on = show > .02;
  if (on !== marksOn) { marks.style.display = on ? '' : 'none'; marksOn = on; }
  if (!on) return;
  syncMarks(); const seen = show > .98 ? '1' : show.toFixed(2); if (marks.style.opacity !== seen) marks.style.opacity = seen; const squads = signs().filter(q => q.left);
  for (const q of squads) { q.sx = (q.u - cam.u) * cam.z + cssW / 2; q.sy = (q.v - (big && !flat ? 2.2 : 0) - cam.v) * cam.z + cssH / 2; q.px = q.py = 0; }
  // соседние значки мягко раздвигаются, чтобы не закрывать друг друга
  for (let i = 0; i < squads.length; i++) for (let j = i + 1; j < squads.length; j++) {
    const a = squads[i], c = squads[j], dx = c.sx + c.ox - a.sx - a.ox, dy = c.sy + c.oy - a.sy - a.oy, ax = 38 - Math.abs(dx), ay = 44 - Math.abs(dy);
    if (ax <= 0 || ay <= 0) continue;
    if (ax < ay) { const k = ax * .1 * (dx < 0 ? -1 : 1); a.px -= k; c.px += k; } else { const k = ay * .1 * (dy < 0 ? -1 : 1); a.py -= k; c.py += k; }
  }
  for (const q of squads) {
    q.ox = q.ox * .985 + q.px; q.oy = q.oy * .985 + q.py;
    marked.get(q).style.transform = `translate3d(${(q.sx + q.ox).toFixed(1)}px,${(q.sy + q.oy).toFixed(1)}px,0)`;
  }
}
function markAt(x, y) {
  if (!marksOn || +marks.style.opacity < .5) return null;
  // под пальцем бывает несколько значков: берём ближний, а свой или чужой, смотря кого сейчас ищут
  let best = null, d = 1e9; const foe = chosen && Battle.mode === 'battle';
  for (const q of signs()) if (q.left && q.sx !== undefined) { const a = Math.abs(x - q.sx - q.ox), b = Math.abs(y - (q.sy + q.oy - 26)); if (a > 27 || b > 31 ) continue;
    const L = Math.hypot(a, b) + (!!q.team === !!foe ? 0 : 14); if (L < d) { d = L; best = q; } }
  return best;
}

// ---------------------------------------------------------------- управление
const touch = new Map(); let glide = { x: 0, y: 0 }, flight = null, lastTap = { t: 0, x: 0, y: 0 }, moved = 0, lastMove = 0;
let stroke = null;                      // ведение стены или рва пальцем
const pan = (dx, dy) => { cam.u -= dx / cam.z; cam.v -= dy / cam.z; limit(); };
function zoomAt(k, x, y) {
  const px = x - cssW / 2, py = y - cssH / 2, u = cam.u + px / cam.z, v = cam.v + py / cam.z;
  cam.z = clamp(cam.z * k, minZ, maxZ); cam.u = u - px / cam.z; cam.v = v - py / cam.z; limit();
}
// клетка под пальцем: на высоте z или, если её нет, там, где взгляд упирается в землю
function spotAt(x, y, z) {
  const u = cam.u + (x - cssW / 2) / cam.z, v = cam.v + (y - cssH / 2) / cam.z, r = u - MAPW / 2 + C0.r; let a = 0, b = 0, h = 0;
  const at = h => { const d = (MAPH / 2 - v + C0.up - COS * h) / SIN; a = (r + d) * S2; b = (d - r) * S2; }; if (z !== undefined) { at(z); return [a, b]; }
  // взгляд идёт сверху вниз до первой земли: у края скалы это площадка, а не то, что за ней
  let lo = -4; for (h = 14; h > lo; h -= .3) { at(h); if (groundZ(a, b) >= h) { lo = h; break; } }
  for (let hi = lo + .3, k = 6; k; k--) { h = (lo + hi) / 2; at(h); if (groundZ(a, b) >= h) lo = h; else hi = h; } at(lo);
  return [a, b];
}
function cellAt(x, y, z) { const [a, b] = spotAt(x, y, z); return [Math.floor((a - Castle.X0) / Castle.CELL), Math.floor((b - Castle.Y0) / Castle.CELL)]; }
// клетка под пальцем с учётом высоты: по стене можно нажать и сверху, и сбоку
// постройка, оказавшаяся за скалой (так можно было построить раньше), видна только на плане, бледной. А «Убрать» на плане прощает небольшой промах
function hiddenAt(x, y) {
  const C = Castle; for (let c = 0; c < C.cells.length; c++) if (C.cells[c] !== '.' && (order === 'x' || C.veil(c))) { const n = Battle.own(c), X = Battle.cx(n), Y = Battle.cy(n); if (Math.hypot((toU(X, Y) - cam.u) * cam.z + cssW / 2 - x, (toV(X, Y, groundZ(X, Y)) - cam.v) * cam.z + cssH / 2 - y) < Math.max(12, cam.z * 1.6)) return [c % C.N, Math.floor(c / C.N)]; }
  return null;
}
function pickCell(x, y) {
  if (flat) { const p = cellAt(x, y); return Castle.inside(...p) && Castle.cells[p[1] * Castle.N + p[0]] !== '.' ? p : hiddenAt(x, y) || p; }
  for (let h = Math.ceil(roof) + 1; h > -3; h -= .4) { const [i, j] = cellAt(x, y, h), c = j * Castle.N + i; if (Castle.inside(i, j) && Castle.cells[c] === 's' && Battle.stairAt(c, ...spotAt(x, y, h)) >= h) return [i, j]; if (Castle.inside(i, j) && Battle.topOf(c) && Castle.base(c) + Battle.topOf(c) >= h) return [i, j]; }
  return cellAt(x, y);
}
const manAt = (x, y, best = 30) => { let q = null; for (const m of Battle.men) if (!m.team && !m.dead) { const d = Math.hypot((m.u - cam.u) * cam.z + cssW / 2 - x, (m.v - .9 - cam.v) * cam.z + cssH / 2 - y); if (d < best) { best = d; q = m.q; } } return q; };
const foeAt = (x, y) => { let q = null, best = Math.max(28, cam.z * 1.6); for (const m of Battle.men) if (m.team && !m.dead) { const d = Math.hypot((m.u - cam.u) * cam.z + cssW / 2 - x, (m.v - .9 - cam.v) * cam.z + cssH / 2 - y); if (d < best) { best = d; q = m.q; } } return q; };
let grab = null;                        // свой отряд, на который опустился палец: пока палец поднимали, отряд мог уйти
const engineAt = (x, y) => Battle.engines.find(e => !e.dead && Math.hypot((e.mu - cam.u) * cam.z + cssW / 2 - x, (e.mv - 1.6 - cam.v) * cam.z + cssH / 2 - y) < Math.max(26, 3.2 * cam.z));
function fly(q) { flight = { q, t: 0, u: cam.u, v: cam.v, z: cam.z, to: minZ * 2.3 }; glide = { x: 0, y: 0 }; }
// мышью часто нажимают на ходу: короткое нажатие с небольшим сдвигом это нажатие, а не сдвиг карты. ms: короче скольких миллисекунд, far: ближе скольких точек, slack: на столько можно сдвинуть при любом нажатии
const CLICK = { ms: 300, far: 30, slack: 10 }; let press = null;
const hand = on => view.classList.toggle('drag', on);      // рука видна, только пока карту тянут
// Телефон иногда не сообщает, что палец убрали (системный жест, сон, поворот). Забытый палец превращал сдвиг в щипок, поэтому лишние забываем:
// когда опустился первый палец, когда на экране не осталось ни одного и когда игра ушла с экрана
function letAll() { if (!touch.size) return; touch.clear(); press = null; glide = { x: 0, y: 0 }; hand(false); if (stroke) { Castle.restore(stroke.base); stroke = null; showPlan(); } }
for (const n of ['touchend', 'touchcancel']) window.addEventListener(n, e => { if (!e.touches.length) letAll(); });
for (const [o, n] of [[window, 'blur'], [window, 'pagehide'], [window, 'orientationchange'], [document, 'visibilitychange']]) o.addEventListener(n, letAll);
view.addEventListener('pointerdown', e => {
  if (e.isPrimary) letAll();
  press = e.pointerType === 'mouse' && !touch.size ? { t: e.timeStamp, x: e.clientX, y: e.clientY, u: cam.u, v: cam.v, far: 0 } : null;
  view.setPointerCapture(e.pointerId); touch.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
  glide = { x: 0, y: 0 }; flight = null; if (touch.size === 1) { moved = 0; grab = null; if (Battle.mode === 'battle' && !chosen) { const q = markAt(e.clientX, e.clientY); grab = q ? q.team ? null : q : instead() && !flat ? null : manAt(e.clientX, e.clientY, 44); } } else { moved = 99; if (stroke) { Castle.restore(stroke.base); stroke = null; showPlan(); } } hideNote();
  // одним пальцем по холму ведём полосу, двумя (или мимо холма, или правой кнопкой мыши) двигаем карту
  if (touch.size === 1 && !e.button && Castle.tool && Castle.tool !== 'fix' && Castle.KINDS[Castle.tool].line) { const [i, j] = cellAt(e.clientX, e.clientY); if (Castle.inside(i, j) && (Castle.tool === 'a' ? Castle.choppable(j * Castle.N + i) : Castle.tool === 'h' ? Castle.cells[j * Castle.N + i] === 'w' : 'ue'.includes(Castle.tool) ? typeof Castle.whim(j * Castle.N + i, Castle.tool) !== 'string' : !Castle.site(j * Castle.N + i))) stroke = { i, j, base: new Map(Castle.plan), at: '' }; }
});
view.addEventListener('pointermove', e => {
  const p = touch.get(e.pointerId); if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  // нажатие это или сдвиг карты, решает расстояние от места нажатия: дрожь мыши и пальца не накапливается
  const gone = Math.hypot(e.clientX - p.x0, e.clientY - p.y0); if (press) press.far = Math.max(press.far, gone);
  if (touch.size === 1) moved = Math.max(moved, gone / (e.pointerType === 'mouse' ? CLICK.slack : 12) * 9);
  if (touch.size === 1 && stroke) {
    const [a, b] = cellAt(e.clientX, e.clientY), i = clamp(a, 0, Castle.N - 1), j = clamp(b, 0, Castle.H - 1);
    if (moved >= 9 && stroke.at !== i + ',' + j) { stroke.at = i + ',' + j; const [a, b] = stroke.was || [stroke.i, stroke.j]; stroke.was = [i, j]; if (Castle.tool === 'a' ? Castle.chop(a, b, i, j) : Castle.line(stroke.base, stroke.i, stroke.j, i, j)) hideNote(); else note(Castle.tool === 'a' && !Castle.axesLeft() ? Castle.lumber() : T('Дальше не хватает золота. Сначала уберите что-нибудь'), 3500); showPlan(); }
  } else if (touch.size === 1) {
    if (moved < 9) { p.x = e.clientX; p.y = e.clientY; return; } if (press) hand(true); pan(dx, dy);
    const dt = Math.max(4, e.timeStamp - lastMove), w = Math.min(1, dt / 40);
    glide.x += (dx / dt * 1000 - glide.x) * w; glide.y += (dy / dt * 1000 - glide.y) * w; lastMove = e.timeStamp;
  } else if (touch.size === 2) {
    const o = [...touch].find(([id]) => id !== e.pointerId)[1];
    const d0 = Math.hypot(p.x - o.x, p.y - o.y), d1 = Math.hypot(e.clientX - o.x, e.clientY - o.y);
    pan(dx / 2, dy / 2);
    if (d0 > 8 && d1 > 8) zoomAt(d1 / d0, (e.clientX + o.x) / 2, (e.clientY + o.y) / 2);
  }
  p.x = e.clientX; p.y = e.clientY;
});
const lift = e => {
  if (!touch.delete(e.pointerId)) return; hand(false); let X = e.clientX, Y = e.clientY;
  if (press && !stroke && !touch.size && e.type === 'pointerup' && moved >= 9 && e.timeStamp - press.t < CLICK.ms && press.far < CLICK.far) { cam.u = press.u; cam.v = press.v; limit(); glide = { x: 0, y: 0 }; moved = 0; X = press.x; Y = press.y; }
  if (stroke) { const { base, at } = stroke; stroke = null; if (moved >= 9) { if (e.type === 'pointercancel' && at) Castle.restore(base); showPlan(); return; } }
  if (touch.size || e.type === 'pointercancel') { glide = { x: 0, y: 0 }; return; }
  if (e.timeStamp - lastMove > 70 || moved > 98 && moved < 100) glide = { x: 0, y: 0 };
  if (moved < 9 && !Castle.tool && e.type === 'pointerup' && (!e.button || e.button === 2) && tapField(X, Y, e.pointerType === 'mouse', e.button === 2 || e.ctrlKey && e.pointerType === 'mouse')) { lastTap.t = 0; return; }
  if (moved < 9 && Castle.tool && e.type === 'pointerup' && !e.button) {
    const [i, j] = Castle.tool === 'fix' || 'pbd'.includes(Castle.tool) ? pickCell(X, Y) : cellAt(X, Y), q = markAt(X, Y); if (q && q.team) { fly(q); return; }
    if (Castle.tool === 'fix' && Castle.inside(i, j) && Castle.undoMend(j * Castle.N + i)) { const c = [j * Castle.N + i]; Battle.survey(); rebuilt(c); note(told(Battle.resettle(c)) || T('Починка отменена, золото вернулось'), 3500); store(); showPlan(); return; }
    const why = Castle.tap(i, j); if (why) note(why, 3000); showPlan(); return;
  }
  if (moved < 9 && !e.button) {
    const q = markAt(X, Y); if (q) { fly(q); return; }
    if (e.pointerType !== 'mouse' && e.timeStamp - lastTap.t < 320 && Math.hypot(X - lastTap.x, Y - lastTap.y) < 34) {
      const near = cam.z > maxZ * .8, px = X - cssW / 2, py = Y - cssH / 2;
      flight = { t: 0, u: cam.u, v: cam.v, z: cam.z, to: near ? minZ * 1.7 : Math.min(maxZ, cam.z * 1.9), pu: cam.u + px / cam.z, pv: cam.v + py / cam.z, px, py };
      lastTap.t = 0;
    } else lastTap = { t: e.timeStamp, x: X, y: Y };
  }
};
for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) view.addEventListener(n, lift);
window.addEventListener('wheel', e => {
  e.preventDefault(); flight = null; hideNote();
  zoomAt(Math.exp(-clamp(e.deltaY * (e.deltaMode ? 30 : 1), -240, 240) * (e.ctrlKey ? .01 : .0016)), e.clientX, e.clientY);
}, { passive: false });
for (const n of ['gesturestart', 'gesturechange', 'touchmove', 'contextmenu', 'dblclick']) document.addEventListener(n, e => { if (n !== 'touchmove' || !e.target.closest('#tools, #guide-list')) e.preventDefault(); }, { passive: false });
const keys = new Set();
window.addEventListener('keydown', e => {
  if (e.key.startsWith('Arrow')) { keys.add(e.key); flight = null; e.preventDefault(); }
  if (e.key === '+' || e.key === '=') zoomAt(1.2, cssW / 2, cssH / 2);
  if (e.key === 'Escape') { if (!$('guide').hidden) closeGuide(); else if (!$('leave').hidden) $('leave').hidden = true; else if (!$('sure').hidden) $('sure').hidden = true; else if (Castle.plan.size) { Castle.clearPlan(); showPlan(); } else if (Castle.tool) choose(Castle.tool); else if (spot) { spot = null; showPlan(); } else if (chosen) select(null); else if (order) choose(order); }
  if (e.key === 'Enter' && e.target === view && Castle.plan.size && Castle.cost() <= Castle.gold) build();
  if (e.key === '-') zoomAt(1 / 1.2, cssW / 2, cssH / 2);
});
window.addEventListener('keyup', e => keys.delete(e.key));
window.addEventListener('blur', () => keys.clear());
function steer(dt) {
  if (!touch.size && (glide.x || glide.y)) {
    pan(glide.x * dt, glide.y * dt); const k = Math.exp(-dt * 4.2); glide.x *= k; glide.y *= k;
    if (Math.hypot(glide.x, glide.y) < 8) glide = { x: 0, y: 0 };
  }
  const k = 700 * dt, on = n => keys.has('Arrow' + n) ? k : 0;
  if (keys.size) pan(on('Left') - on('Right'), on('Up') - on('Down'));
  if (flight) {
    const f = flight; f.t = Math.min(1, f.t + dt / .7); const e = f.t * f.t * (3 - 2 * f.t);
    cam.z = f.z * Math.pow(f.to / f.z, e);
    if (f.q) { cam.u = f.u + (f.q.u - f.u) * e; cam.v = f.v + (f.q.v - f.v) * e; } else { cam.u = f.pu - f.px / cam.z; cam.v = f.pv - f.py / cam.z; }
    limit(); if (f.t === 1) flight = null;
  }
}

// ---------------------------------------------------------------- панель стройки
// карты: у каждой свой замок в памяти браузера. dir: папка с её картинками
const MAPS = texts({ holm: { name: 'Холм у реки', about: 'Много места, враг с трёх сторон', dir: '', save: 'zamok-2' }, skala: { name: 'Скала', about: 'Замок на скале или под ней, два подъёма', dir: 'skala/', save: 'zamok-2-skala2', best: 'skala2' }, les: { name: 'Лес', about: 'Ровно, кругом лес, узкая река', dir: 'les/', save: 'zamok-2-les' }, ostrov: { name: 'Остров', about: 'Кругом вода, мост, броды и лодки', dir: 'ostrov/', save: 'zamok-2-ostrov2', best: 'ostrov2' }, ozera: { name: 'Озёра', about: 'Озёра и скалы, стены между ними', dir: 'ozera/', save: 'zamok-2-ozera2', best: 'ozera2' }, reka: { name: 'Река', about: 'Извилистая река, мосты и броды', dir: 'reka/', save: 'zamok-2-reka2', best: 'reka2' } }), LAST = 'zamok-map';
let map = 'holm'; const keep = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };      // памяти браузера может не быть
// Замок хранится только на устройстве, в памяти браузера. at: время записи, по нему из двух записей берётся свежая
let saved = false;                       // в этот запуск замок уже записан или прочитан
const parse = t => { try { return JSON.parse(t); } catch (e) { return null; } };
const state = () => ({ ...Castle.save(), squads: Battle.save(), king: Battle.saveCrown(), gone: Battle.saveGone(), wave, fought: Battle.fought, foe: Battle.mind, at: Date.now() });
function store() { saved = true; try { localStorage.setItem(MAPS[map].save, JSON.stringify(state())); localStorage.setItem(LAST, map); } catch (e) { /* без памяти браузера игра всё равно работает */ } }
// записи от свежей к старой: память браузера и то, что передала прежняя версия страницы
function saves(warm) { const own = parse(keep(MAPS[map].save)); return [own, warm].filter(Boolean).sort((a, b) => (b.at || 0) - (a.at || 0)); }
let wave = 1;                            // какая волна придёт следующей, после десятой они идут без конца
const waveOf = s => s ? clamp(Math.round(s.wave) || 1, 1, 9999) + (s.held ? 1 : 0) : 1;      // held: прежняя игра кончалась десятой волной, она уже отбита
// рекорд карты: сколько волн подряд отбито. Лежит отдельно от замка и переживает «Начать с начала»
const BEST = 'zamok-best', bests = () => parse(keep(BEST)) || {}, best = id => Math.max(Math.round(bests()[MAPS[id].best || id]) || 0, waveOf(parse(keep(MAPS[id].save))) - 1);
function record(id_, n) { const id = MAPS[id_].best || id_, was = Math.round(bests()[id]) || 0; if (n > was) try { localStorage.setItem(BEST, JSON.stringify({ ...bests(), [id]: n })); } catch (e) { /* памяти браузера нет */ } }
let fresh = false;                       // первая игра: сохранённого замка нет
function recall(s) {
  s = saves(s).find(q => Castle.load(q)) || null; if (!s) Castle.reset();      // нет ни одной: начинаем с пустой земли
  wave = waveOf(s); record(map, wave - 1); Battle.wave = wave; Battle.mind = s && s.foe; Battle.fought = s ? Math.max(0, Math.round(s.fought) || 0) : 0;
  fresh = !s; Castle.busy = Battle.busy; Battle.init(land, groundZ, dark); Battle.crown = s && s.king; Battle.load(s && s.squads && Castle.wasOld ? s.squads.map(q => [q[0], Castle.old12(q[1])]) : s && s.squads); Battle.peace(); if (s) Battle.loadGone(s.gone);
}
const word = (n, a, b, c) => { if (LANG !== 'ru') { const [one, many] = T([a, b, c].join('|')).split('|'); return n === 1 ? one : many; } const q = n % 100, r = n % 10; return q > 10 && q < 20 ? c : r === 1 ? a : r > 1 && r < 5 ? b : c; };
let asked = 0;
function showPlan() {
  const C = Castle, sum = spot ? chosen ? 0 : Battle.fee(order) : C.cost(), n = spot ? spot.spots.length : [...C.plan.values()].filter(p => !Castle.SMALL.includes(p.k)).length;
  $('help').hidden = !page_(); $('gold').textContent = C.gold; sides(); if (!noting) hideNote();
  for (const b of $('tools').children) { b.setAttribute('aria-pressed', b.dataset.k === (C.tool || order)); const K = b.dataset.k, man = K in Battle.RULES.price; b.hidden = K !== 'x' && (man !== army || !man && (K === 'a' || C.HUTS.includes(K)) !== farm); if (man || C.KINDS[K]) { const now = man ? Battle.fee(K) : C.price(K), was = man ? Battle.RULES.price[K] : C.KINDS[K].price; b.lastChild.innerHTML = now < was ? `<s>${was}</s> ${now}` : now; b.lastChild.classList.toggle('cheap', now < was); const no = man && Battle.barred(K); b.classList.toggle('locked', !!no); if (no) { b.lastChild.textContent = no === 'J' ? T('казарма') : T('конюшня'); b.lastChild.classList.remove('cheap'); } if (C.YARD.includes(K) && C.has(K)) b.hidden = true; } if (b.dataset.k === 'fill') { b.hidden = !army || !Battle.short() && !Battle.waiting().length; b.lastChild.textContent = T('всё за ') + Battle.short(); } if (K === 'king') { const c = Battle.crown; b.hidden = !army || !c.held && !c.out; b.firstChild.nextSibling.textContent = c.held ? T('Выкуп') : T('Король'); b.lastChild.textContent = c.held || T`через ${c.out}`; b.classList.toggle('locked', !c.held); } if (b.dataset.k === 'fix') { b.hidden = army || !C.damaged().length && !C.cells.some((k, c) => C.mended(c)); const all = C.damaged().length ? C.mendAll() : 0; b.lastChild.textContent = all ? T('всё за ') + all : C.damaged().length ? T('без золота') : T('готово'); } if (b.dataset.k === 'K') { if (C.has('K') && C.damaged().length) b.hidden = true; b.disabled = C.has('K'); b.lastChild.textContent = C.has('K') ? T('стоит') : T('бесплатно'); } }
  const lack = sum - C.gold, ask = $('ask');
  ask.hidden = !n; if (!n) { hold = null; return; }
  asked = performance.now(); ask.classList.toggle('busy', !!stroke);
  $('build').disabled = lack > 0; $('build').setAttribute('aria-label', spot ? chosen ? T('Перевести отряд') : T`Нанять за ${sum}` : C.tool === 'fix' ? T`Починить за ${sum}` : T`Построить за ${sum}`);
  const mine = !spot && C.plan.size ? C.own() : 0; $('sum').textContent = lack > 0 ? T`Не хватает ${lack}` : mine > 0 && sum >= 0 ? sum ? T`${sum} + ${mine} своего` : T('своего хватит') : sum < 0 ? T`вернётся ${-sum}` : sum || (C.plan.size && C.tool !== 'K' ? T('без доплаты') : spot ? T('сюда') : T('бесплатно')); if (C.tool === 'a' && !spot && lack <= 0) $('sum').textContent = T`${sum}, можно ещё ${C.axesLeft()}`; $('sum').classList.toggle('poor', lack > 0);
  // где на карте лежит разметка: рядом с ней стоят галочка и крестик
  const b = [1e9, 1e9, -1e9, -1e9], tall = flat || C.tool === 'm' ? 0 : C.tool === 'K' ? 15 : C.tool === 'q' ? 9 : C.tool === 'F' ? 2 : C.tool === 'C' || C.tool === 'L' ? 5 : C.tool === 'A' ? 3 : C.tool === 'N' ? 7 : C.LONG.includes(C.tool || ' ') ? 5 : C.tool === 't' || C.tool === 'g' || C.tool === 'p' || C.tool === 'b' || C.tool === 'u' ? 10 : 7;
  C.plan.forEach((p, c) => { const w = p.pot === 3 ? 2 : 1; for (let k = 0; k < 4; k++) {
    const x = C.X0 + (c % C.N + (k & 1) * w) * C.CELL, y = C.Y0 + (Math.floor(c / C.N) + (k >> 1) * w) * C.CELL, u = toU(x, y);
    b[0] = Math.min(b[0], u); b[1] = Math.min(b[1], toV(x, y, C.base(c) + tall)); b[2] = Math.max(b[2], u); b[3] = Math.max(b[3], toV(x, y, C.base(c)));
  } });
  if (spot) for (const [x, y, g] of spot.spots) { const z = !flat && g >= Battle.cells ? Battle.topZ(g) : groundZ(x, y), u = toU(x, y); b[0] = Math.min(b[0], u - .6); b[1] = Math.min(b[1], toV(x, y, z + (flat ? 1 : 3))); b[2] = Math.max(b[2], u + .6); b[3] = Math.max(b[3], toV(x, y, z)); }
  hold = { b, w: ask.offsetWidth, h: ask.offsetHeight, floor: edge.wide ? cssH - SAFE.b : $('tools').getBoundingClientRect().top || cssH, top: (edge.wide ? 8 : 56) + SAFE.t, at: '' }; placeAsk();
}
let hold = null;
function placeAsk() {
  if (!hold) return;
  const { b, w, h, floor, top } = hold, X = u => (u - cam.u) * cam.z + cssW / 2, Y = v => (v - cam.v) * cam.z + cssH / 2;
  const x = clamp((X(b[0]) + X(b[2])) / 2 - w / 2, edge.l + 8, cssW - edge.r - w - 8), low = Y(b[3]) + 14, high = Y(b[1]) - h - 10, end = floor - h - 8;
  const y = low <= end ? Math.max(low, top) : high >= top ? Math.min(high, end) : end, at = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
  if (at !== hold.at) $('ask').style.transform = hold.at = at;
}
let order = null, army = false, farm = false;           // order: какой отряд ставим, 'x' убираем; army: открыта вкладка «Войско»
const TELL = texts({ xbow: 'Светлые клетки подходят. Арбалетчики бьют вдвое дальше лучников и пробивают доспех, но заряжают долго. Хороши на стенах и против рыцарей', knight: 'Светлые клетки подходят. Рыцари сильнее всех в поединке, но ходят медленно. Стрелы их почти не берут', heavy: 'Светлые клетки подходят. Тяжёлая конница сносит всех с разгона, кроме плотного строя копейщиков. В тесноте и на мосту слабее', horse: 'Светлые клетки подходят. Конница стоит на земле и выезжает через ворота. Сильна в поле и против машин, копейщиков бережётся', archer: 'Светлые клетки подходят. Нажмите, куда встать лучникам: со стены они бьют дальше', sword: 'Светлые клетки подходят. Мечники лучше всех на стенах, в башнях и в воротах', spear: 'Светлые клетки подходят. Копейщики в плотном строю сильнее всех на земле, особенно против конницы', x: 'Нажмите на постройку. Отряд на земле не уйдёт, а выберется, и его можно передвинуть. Новое убирается бесплатно, снос того, что пережило бой, платный' });
function openTab(a, f = false) { army = a; farm = f; order = chosen = null; Castle.tool = null; refit(); $('tab-castle').setAttribute('aria-selected', !a && !f); $('tab-farm').setAttribute('aria-selected', f); $('tab-army').setAttribute('aria-selected', a); hideNote(); showPlan(); }
// окно «?»: что даёт каждая постройка и кто кого побеждает. Своё у каждой вкладки; убрать вкладку отсюда, и её кнопка пропадёт
const GUIDE = texts({
  castle: { title: 'От чего защищает', about: '', rows: {
    w: 'Держит пехоту. Таран и катапульты её ломают',
    g: 'Выход для своих. Слабее стены, сюда бьёт таран',
    t: 'Стрелки бьют с неё дальше и вдоль стен, солдаты в ней лучше укрыты',
    m: 'От тарана, осадной башни и подкопа, пока враг его не засыплет',
    i: 'Задерживает пехоту и конницу. Враг его рубит и жжёт',
    y: 'От конницы и машин. Пешие идут через них медленно',
    h: 'Бережёт солдат от стрел, камни из неё падают под стену. Горит',
    r: 'Держит врага, когда створки ворот уже выбиты',
    u: 'На неё труднее влезть, и с неё стреляют через внешнюю стену',
    d: 'Пехота выходит через неё врагу в тыл',
    e: 'От тарана, лестниц и подкопа',
    p: 'Горячая смола на толпу и таран под стеной',
    b: 'Сам бьёт далеко по людям и машинам. Рядом нужны двое солдат',
    q: 'Бьёт через стены по машинам врага, но не ближе 28 метров',
    s: 'По ней солдаты поднимаются на стену',
    K: 'Главная башня. Враг снимет с неё флаг, и замок потерян' } },
  army: { title: 'Кто кого побеждает', about: 'Опыт: точки на значке отряда. Две точки после 2 побед, три после 5. Удар сильнее на 12 и 25%, здоровья больше на 15 и 30%', rows: {
    archer: 'Бьют издали лёгкую пехоту, лучше со стены. Рыцарей и тяжёлую конницу почти не берут',
    xbow: 'Бьют вдвое дальше лучников и пробивают доспех рыцарей. Заряжают долго, боятся конницы',
    sword: 'Побеждают стрелков, хороши на стенах и в воротах. В поле боятся копейщиков и рыцарей',
    spear: 'В плотном строю на земле побеждают конницу и мечников. На стенах слабее, боятся рыцарей',
    knight: 'В рукопашной побеждают всех. Ходят медленно, боятся арбалетов',
    horse: 'Быстро догоняет стрелков и ломает машины. Боится копейщиков, рыцарей и тяжёлой конницы',
    heavy: 'С разгона сносит стрелков, мечников и обычную конницу. Боится копейщиков и рыцарей' } },
  farm: { title: 'Что даёт двор', about: 'Еда: замок кормит 8 отрядов. За каждый лишний отряд после победы платите 20 золота. Нанимать это не мешает', rows: {
    C: 'После победы 100 камня. Он идёт на починку и стройку вместо золота, лишний продаётся',
    L: 'После победы 60 дерева. Оно идёт на починку и стройку вместо золота, лишнее продаётся',
    F: 'Кормит 5 отрядов, с мельницей 7',
    Z: 'Войско сильнее на 6%, с каменоломней на 12%, ещё и с мельницей на 18%. После первого боя пополнять отряды дешевле на 40%',
    A: 'Солдаты рядом сами тушат пожары',
    N: 'После победы треть павших возвращается бесплатно',
    V: 'Еда ещё на 6 отрядов',
    J: 'Открывает рыцарей и арбалетчиков. Новая пехота и стрелки приходят бывалыми',
    O: 'Открывает конницу. Всадники приходят бывалыми, а после первого боя стоят дешевле на 20%',
    Ж: 'Каждое поле кормит 7 отрядов вместо 5, а кузница помогает войску сильнее' } }
});
const page_ = () => GUIDE[farm ? 'farm' : army ? 'army' : 'castle'];
function openGuide() {
  const g = page_(); $('guide-t').textContent = g.title; $('guide-about').textContent = g.about; $('guide-about').hidden = !g.about;
  $('guide-list').replaceChildren(...Object.entries(g.rows).map(([k, s]) => { const [im, name] = $('tool-' + k).children, d = document.createElement('div'), p = document.createElement('p'), b = document.createElement('b'); b.textContent = name.textContent; p.append(b, s); d.append(im.cloneNode(), p); return d; }));
  $('guide').hidden = false; $('guide-list').scrollTop = 0; $('guide-x').focus();
}
const closeGuide = () => { $('guide').hidden = true; };
// ---- отряды: chosen выделен, fits: клетки, куда можно встать, spot: место с силуэтами, ждёт ✓ или ✕
let chosen = null, fits = [], spot = null;
const troop = () => order && order !== 'x' ? order : null;
let fitsNo = 0;                         // меняется вместе со списком fits
function refit() { fitsNo++; spot = null; fits = free(); fitsAt = Battle.clock; }
let fitsAt = 0, tight = new Set();                       // tight: на стене мест на всех не хватит, остальные подождут внизу
// зелёные клетки. На земле под чужим отрядом клетка не зелёная: нажатие там выбирает этот отряд
function free() {
  if (!chosen && !troop()) return []; const list = Battle.places(chosen || troop()); tight = list.tight || new Set(); if (Battle.mode !== 'battle') return list;
  const held = new Set(); for (const q of Battle.squads) if (!q.team && q !== chosen) for (const m of q.men) if (!m.dead && m.node < Battle.cells) held.add(m.node); return list.filter(c => Battle.topOf(c) || Castle.cells[c] === 's' || !held.has(Battle.own(c)));
}
// в бою места освобождаются и пропадают, поэтому зелёные клетки считаем заново
let fitsKey = '';
function refresh() { if (!chosen || Battle.mode !== 'battle' || Battle.clock - fitsAt < 1) return; fitsAt = Battle.clock; const f = free(); const now = f.join() + '|' + [...tight]; if (now !== fitsKey) { fitsKey = now; fits = f; fitsNo++; } }
function select(q) {
  if (TROOPS && q && q !== chosen) Sound.play(Battle.rides(q.kind) ? 'trot' : 'gear');
  chosen = q; pickedAt = performance.now(); if (q) { order = null; Castle.tool = null; } refit(); showPlan();
  if (q && q.royal) note(Battle.mode === 'battle' ? T('Король. В круге никто не бежит и новички дерутся как ветераны. Раз за бой он сам поднимает людей кличем. Нажмите, куда идти') : T('Король. В круге никто не бежит и новички дерутся как ветераны. Раз за бой он сам поднимает людей кличем. Нажмите, где ему стоять'), 6000);
  else if (q) note(Battle.mode === 'battle' ? T`${NAME[q.kind]}, ${q.men.filter(m => !m.dead).length}: нажмите врага или новое место` : T`${NAME[q.kind]}, ${SKILL[q.rank].toLowerCase()}, ${q.men.filter(m => !m.dead).length} из ${Battle.RULES.men}. ` + (T('Нажмите, куда идти отряду')), 5000); else hideNote();
}
const squadAt = (x, y) => { const [i, j] = cellAt(x, y); return Castle.inside(i, j) ? Battle.at(j * Castle.N + i) : null; };
// крестик с причиной или колечко там, куда нажали: любое нажатие видно сразу
let ping = null, pingTimer = 0;
function pin(el, x, y) { el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`; }
function spark(x, y, why) {
  if (!ping) { ping = document.createElement('div'); ping.className = 'ping'; ping.innerHTML = '<i></i><b></b>'; $('goals').append(ping); }
  ping.u = cam.u + (x - cssW / 2) / cam.z; ping.v = cam.v + (y - cssH / 2) / cam.z; ping.lastChild.textContent = why || ''; ping.className = 'ping'; void ping.offsetWidth; ping.classList.add(why ? 'no' : 'yes');
  const w = why ? ping.lastChild.offsetWidth : 0; ping.lastChild.style.left = clamp(-w / 2, edge.l + 8 - x, cssW - edge.r - 8 - w - x) + 'px'; ping.classList.toggle('low', y < 130);
  clearTimeout(pingTimer); pingTimer = setTimeout(() => { ping.className = 'ping'; }, why ? 3500 : 700); pin(ping, x, y); if (why) hideNote();
}
const refuse = (x, y, why) => { spark(x, y, why); return true; };
function trail() {
  if (ping) pin(ping, (ping.u - cam.u) * cam.z + cssW / 2, (ping.v - cam.v) * cam.z + cssH / 2);
}
// ответ на приказ: отказ крестиком и словами, а если на стене мало места, сколько поднимется сейчас
function obey(x, y, r) { if (typeof r === 'string') return refuse(x, y, r); if (TROOPS) Sound.play('aye'); select(null); spark(x, y); if (r) note(r.up ? T`Наверх поместятся ${r.up}, остальные ждут у лестницы и встанут на место погибших` : T('Наверху всё занято. Отряд ждёт у лестницы и встанет на место погибших'), 5000); return true; }
const cellNum = ([i, j]) => Castle.inside(i, j) ? j * Castle.N + i : -1;
// выбранный отряд идёт в клетку c
function goTo(x, y, c) {
  if (!chosen) return true; const p = c < 0 ? { why: T('Сюда отряд не поставить') } : Battle.preview(c, chosen); if (p.why) return refuse(x, y, p.why);
  if (Battle.mode === 'battle') return obey(x, y, Battle.send(chosen, c)); hideNote(); spot = { ...p, c }; if (settle(x, y)) spark(x, y); return true;
}
// ближайший к точке солдат: [отряд, сколько до него]
function closest(x, y, team, best) { let q = null; for (const m of Battle.men) if (!!m.team === team && !m.dead && !(m.hide > 0)) { const d = Math.hypot((m.u - cam.u) * cam.z + cssW / 2 - x, (m.v - .9 - cam.v) * cam.z + cssH / 2 - y); if (d < best) { best = d; q = m.q; } } return [q, best]; }
// отряд уже выбран. Нажатие на другой свой отряд выбирает его, любое другое место это приказ. Правая кнопка мыши только приказывает
let pickedAt = 0;
function command(x, y, mouse, right) {
  const war = Battle.mode === 'battle', signsOn = marksOn && +marks.style.opacity >= .5, c = cellNum(pickCell(x, y)), ok = c >= 0 && !Battle.preview(c, chosen).why, wall = ok && (Battle.topOf(c) > 1 || Castle.cells[c] === 's');
  let own = null, foe = null, eng = null, badge = false;
  if (signsOn) {
    let d = 1e9; for (const q of signs()) if (q.left && q.sx !== undefined) { const a = Math.abs(x - q.sx - q.ox), b = Math.abs(y - (q.sy + q.oy - 26)), far = q.team && !wall, L = Math.hypot(a, b) + (q === chosen ? 6 : 0); if (a <= (far ? 27 : mouse ? 18 : 21) && b <= (far ? 31 : mouse ? 23 : 26) && L < d) { d = L; own = foe = eng = null; badge = true; if (q.engine) eng = q; else if (q.team) foe = q; else own = q; } }
  }
  if (!badge && (!signsOn || flat || big)) {
    const [a, da] = closest(x, y, false, Math.max(mouse ? 13 : 20, cam.z * (mouse ? .7 : .9))), [b, db] = closest(x, y, true, Math.max(mouse ? 18 : 28, cam.z * 1.6)); own = a; eng = engineAt(x, y) || null; if (eng && Battle.topOf(cellNum(cellAt(x, y)))) eng = null;
    if (b && (!a || a === chosen || db < da) && !wall) { foe = b; own = null; }
    if (own && eng && own === chosen) own = null;
  }
  if (!own && !foe && !eng && !right) { const q = flagAt(x, y); if (q && q !== chosen) own = q; else if (flat && !war) own = squadAt(x, y); }
  if (own === chosen && !badge && ok && !chosen.men.some(m => !m.dead && Battle.own(c) === m.node % Battle.cells)) own = null;
  if (own && !right) {
    if (own === chosen) { if (performance.now() - pickedAt > 600) { select(null); note(T('Выбор снят'), 1500); } return true; }
    select(own); return true;
  }
  if (own) return own === chosen ? refuse(x, y, T('Этот отряд уже здесь')) : goTo(x, y, wall ? c : own.cell);
  if ((foe || eng) && !war) return refuse(x, y, T('До боя врага не достать. Выберите место у замка'));
  if (foe) { const r = Battle.send(chosen, foe); if (typeof r === 'string') return refuse(x, y, r); if (TROOPS) Sound.play('aye'); const far = r && r.aim; select(null); spark(x, y); note(far ? T('Стрелки остаются на месте и бьют по этому отряду, как только достанут') : T`Отряд пошёл на врага: ${NAME[foe.mask || foe.kind].toLowerCase()}`, 3000); return true; }
  if (eng) { const r = Battle.send(chosen, eng); if (typeof r === 'string') return refuse(x, y, r); if (TROOPS) Sound.play('aye'); select(null); spark(x, y); note(T('Отряд пошёл ломать: ') + NAME[eng.kind].toLowerCase(), 3000); return true; }
  return goTo(x, y, c);
}
function tapField(x, y, mouse, right) {   // true: нажатие обработано
  if (Battle.result) return false;
  if (order === 'x') { if (right) return true; const q = markAt(x, y); if (q && q.team) fly(q); else remove(x, y); return true; }
  if (chosen) return command(x, y, mouse, right);
  const war = Battle.mode === 'battle'; if (right) return troop() ? true : refuse(x, y, T('Сначала выберите отряд левой кнопкой'));
  const sign = markAt(x, y), own = flagAt(x, y) || (sign && !sign.team) && sign || (flat && war ? manAt(x, y, 26) : flat && !order ? squadAt(x, y) : instead() ? null : manAt(x, y, order ? 17 : 44)) || grab;
  const who = troop(), c = cellNum(pickCell(x, y)), lack = who ? Battle.fee(who) - Castle.gold : 0;
  // зелёное место на стене, башне или воротах принимает новый отряд, даже если рядом стоят солдаты или висит значок
  if (who && lack <= 0 && c >= 0 && !(sign && sign.engine) && (Battle.topOf(c) > 1 || Castle.cells[c] === 's') && !Battle.preview(c, who).why) { hideNote(); spot = { ...Battle.preview(c, who), c }; showPlan(); return true; }
  if (own) { select(own); return true; }
  const eng = sign ? sign.engine && sign : instead() && !(flat && war) ? null : engineAt(x, y);
  if (eng && !sign && !order) { note(eng.kind === 'trebuchet' ? T('Требушет бьёт дальше и сильнее катапульты, но очень редко, то камнем, то огнём. Он стоит на месте') : eng.kind === 'ballista' ? T('Большой арбалет сбивает людей со стен. Против него хороши ваш арбалет на башне и вылазка') : eng.kind === 'sow' ? T('Навес: под ним роют подкоп к стене. Перебейте копателей вылазкой или сожгите навес. Ров с водой и скала подкоп не пускают') : eng.kind === 'belfry' ? T('Осадная башня: внутри едет отряд, у стены она опустит мостик. Её останавливают ров, крутой склон и высокая стена. Жгите её огнём и смолой, бейте камнями или пошлите вылазку') : eng.kind === 'ram' ? T('Таран ломает створки ворот. Через ров проедет, только если пехота опустит мост') : T('Катапульта бьёт по стенам издалека. В бою пошлите к ней отряд'), 4000); return true; }
  if (sign && sign.team) { if (mouse && war) return refuse(x, y, T('Сначала выберите свой отряд')); fly(sign); return true; }
  if (!who) return false;
  if (lack > 0) return refuse(x, y, T`Не хватает ${lack} золота. Сначала уберите что-нибудь`);
  const p = c >= 0 ? Battle.preview(c, who) : { why: T('Сюда отряд не поставить') }; if (p.why) return refuse(x, y, p.why);
  hideNote(); spot = { ...p, c }; showPlan(); return true;
}
function settle(x, y) {                   // ✓ под силуэтами. true: приказ принят
  const why = chosen ? Battle.send(chosen, spot.c) : Battle.hire(order, spot.c); if (why) { if (chosen) { spot = null; showPlan(); } if (x === undefined) note(why, 3500); else refuse(x, y, why); return false; }
  store(); if (chosen) select(null); else { if (LOUD) Sound.play('coin'); refit(); showPlan(); } return true;
}
// что стало с отрядами, под которыми изменилась постройка
const told = r => r.lost ? T('Отряду не хватило места, золото за него вернулось') : r.moved ? T('Отряд перешёл на соседнее место') : null;
function remove(x, y) {
  let why = null; const [i, j] = pickCell(x, y), c = j * Castle.N + i, stands = Castle.inside(i, j) && (Castle.cells[c] !== '.' || Castle.razed(c) || Castle.treb(c) >= 0), sign = markAt(x, y);
  // на вкладке «Замок» убираем только постройку, даже если на ней люди: отряд на земле выбирается, чтобы его передвинуть. На вкладке «Войско» отпускаем отряд
  const low = q => q.cell >= 0 && !(Battle.topOf(q.cell) > 1), firm = stands && (Castle.cells[c] !== '.' || Castle.treb(c) >= 0), q = !army && firm && !(sign && !sign.team && !sign.engine && low(sign)) ? null : sign && !sign.team && !sign.engine ? sign : flat ? squadAt(x, y) : manAt(x, y);
  if (q && !army) { select(q); return; }
  if (army && !q) {
    const o = Castle.inside(i, j) && Battle.goneAt(c); if (!o) { note(T('Здесь нет вашего отряда. Постройки убирают на вкладке «Замок»'), 3500); return; }
    const no = Battle.revive(o); if (no) refuse(x, y, no); else { store(); showPlan(); note(T('Отряд вернулся') + (o.xp ? T(' вместе с опытом') : ''), 3500); } return;
  }
  if (q && q.royal) { Battle.letGo(q); why = T('Король вернулся к башне с флагом'); store(); }
  else if (q) { Battle.letGo(q); why = T('Отряд отпущен, золото вернулось. До боя его можно вернуть: нажмите сюда ещё раз'); store(); }
  else if (!Castle.inside(i, j) || Castle.cells[c] === '.' && !Castle.razed(c) && !Castle.axed(c) && Castle.treb(c) < 0) why = T('Здесь нечего убирать');
  else {
    const top = Castle.rootOf(c), kind = Castle.cells[top]; if ('JO'.includes(kind) && kind !== '.' && Castle.isNew(top) && Battle.fresh(kind)) { note(T('Здесь только что обучили новый отряд. Сначала отпустите его'), 4000); return; }
    const r = Castle.remove(c); if (!r || r.why) { note(r ? r.why : T('Здесь стоит отряд, сначала передвиньте его'), 3500); return; } if (r.lack) { note(T`На снос не хватает ${r.lack} золота`, 3500); return; }
    Battle.survey(); if (r.list.length) rebuilt(r.list); store();
    why = r.whim ? told(Battle.resettle(r.list)) || (r.whim === 1 ? T('Стена снова обычной высоты') : r.whim === 2 ? T('Калитка заложена') : T('Скос убран')) : r.fit ? (r.fit === 'w' ? T('Галерея убрана') : T('Решётка убрана')) : r.pot ? (Battle.resettle([r.at]), r.pot === 3 ? T('Требушет убран') : r.pot === 4 ? T('Сломанный арбалет убран') : r.pot === 2 ? T('Арбалет убран') : T('Котёл убран')) : told(Battle.resettle(r.list)) || (r.wood ? T('Лес снова на месте, золото вернулось') : r.lift ? T('Старая постройка снова на месте') : Castle.razed(c) ? T('Старое снесено. Нажмите сюда ещё раз, чтобы вернуть') : null); store();
  }
  if (why) note(why, 3500); else { hideNote(); store(); } showPlan();
}
// выкуп короля: кнопка на вкладке «Войско» и в окне после победы
function ransom() {
  const c = Battle.crown; if (!c.held) { note(T`Король погиб. Наследник приедет через ${c.out} ${word(c.out, 'волну', 'волны', 'волн')}`, 4000); return; }
  const why = Battle.ransom(); note(why || T('Король свободен и снова в замке'), 4000); if (!why) store(); refit(); showPlan();
}
// сколько у игрока того, чем за это платят: своего камня и дерева, еды для войска
function dear(k) {
  const by = Castle.saver(k), n = by ? Castle.stock[by] : 0; if (k in Battle.RULES.price || 'FЖV'.includes(k)) return T`. Еды хватает на ${Castle.larder()} отр., у вас ${Battle.squads.filter(q => !q.team && !q.royal).length}`;
  return !n ? '' : by === 'C' ? T`. Свой камень: ${n}, он уйдёт первым` : T`. Своё дерево: ${n}, оно уйдёт первым`;
}
function choose(k) {
  chosen = null;
  if (k === 'king') { order = null; ransom(); return; }
  if (k === 'fill') { order = null; refit(); const n = Battle.refill(); store(); showPlan(); const need = Battle.waiting(), miss = need.length ? ' ' + (need.length > 1 ? T('Рыцарям и арбалетчикам нужна казарма, коннице конюшня') : need[0] === 'J' ? T('Рыцарям и арбалетчикам нужна казарма') : T('Коннице нужна конюшня')) + '.' : ''; note(!n && need.length && !Battle.short() ? miss.trim() : (n ? T`Пришло ${n} ${word(n, 'солдат', 'солдата', 'солдат')}.${Battle.short() ? T(' На остальных не хватает золота') : need.length ? '' : T(' Отряды снова полные')}` : T('На пополнение не хватает золота')) + miss, 4000); return; }
  if (k in Battle.RULES.price && Battle.barred(k)) { order = Castle.tool = null; refit(); showPlan(); note(Battle.barred(k) === 'J' ? T('Рыцарям и арбалетчикам нужна казарма, целая. Она на вкладке «Двор»') : T('Коннице нужна конюшня, целая. Она на вкладке «Двор»'), 5000); return; }
  if (k === 'x' || k in Battle.RULES.price) { Castle.tool = null; order = order === k ? null : k; refit(); showPlan(); if (order) note(k === 'x' && army ? T('Нажмите на отряд: он уйдёт, золото вернётся. До боя его можно вернуть вместе с опытом, нажав на то же место') : TELL[k] + (k in Battle.RULES.price ? dear(k) : ''), 6000); else hideNote(); return; }
  order = null; refit();
  Castle.tool = Castle.tool === k ? null : k;
  if (Castle.tool === 'fix') { repair(); return; }
  showPlan();
  if (Castle.tool) note(k === 'a' && !Castle.axesLeft() ? Castle.lumber() : Castle.KINDS[k].hint + (k === 'a' ? T`. Осталось клеток: ${Castle.axesLeft()}` : '') + dear(k) + (Castle.KINDS[k].line ? matchMedia('(pointer:coarse)').matches ? T('. Карту двигайте двумя пальцами') : T('. Карту двигайте правой кнопкой мыши') : ''), 6000); else hideNote();
}
// одно нажатие чинит всё, на что хватает золота; если чинить нечего или не на что, следующее нажатие по починенному отменяет починку
function repair() {
  Castle.planMend(); const sum = Castle.cost(), mine = Castle.plan.size ? Castle.own() : 0;
  if (!Castle.plan.size) { showPlan(); const back = Castle.cells.some((k, c) => Castle.mended(c)) ? T('. Нажмите на починенное, чтобы отменить') : ''; note((Castle.damaged().length ? T('На ремонт не хватает золота') : T('Всё починено')) + back, 6000); if (!back) Castle.tool = null; showPlan(); return; }
  build(); Castle.tool = null; showPlan();
  const left = Castle.damaged().length; note(left ? T`Починили на ${sum}. На остальное не хватает ${Castle.mendAll() - Castle.gold} золота` : (sum ? T`Всё починено за ${sum}` : T('Всё починено')) + (mine > 0 ? T`. Своего камня и дерева ушло ${mine}` : ''), 4000);
}
// какой работой звучит постройка: камень, дерево, лопата, топор, кузница
const WORK = k => 'mF'.includes(k) ? 'dig' : k === 'Z' ? 'anvil' : 'iyhrpbqLVJOЖ'.includes(k) ? 'wood' : 'lay';
function build() {
  const jobs = new Set([...Castle.plan.values()].filter(p => p.axe || p.k === '.' || Castle.KINDS[p.k]).map(p => p.axe ? 'tree' : WORK(p.pot || p.fit || p.up || !p.k ? Castle.tool : p.k)));
  const was = Castle.parts(true), mend = Castle.tool === 'fix', pot = 'pbq'.includes(Castle.tool), cells = Castle.commit(); if (!cells) return; if (LOUD) Sound.make(jobs, cells.length);
  if (pot) { Battle.survey(); const why = told(Battle.resettle(cells)); if (why) note(why, 3500); store(); showPlan(); return; }
  Battle.survey(); const why = told(Battle.resettle(cells)); if (why) note(why, 3500); if (mend && !Castle.damaged().length) Castle.tool = null; rebuilt(cells); fading = was; fading.since = frameNo; store();
  if (Castle.tool === 'K') Castle.tool = null;
  showPlan();
}
const CROSS = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 46 32" fill="none" stroke="#f0b49e" stroke-width="3.4" stroke-linecap="round"><path d="M14 7l18 18M32 7L14 25"/></svg>');
const PLUS = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 46 32" stroke="#3a2712" stroke-width="1.200"><path d="M8 30q0-13 9-13t9 13z" fill="#2f5fae"/><circle cx="17" cy="10" r="5.500" fill="#b9bcc0"/><path d="M33 9h4v6h6v4h-6v6h-4v-6h-6v-4h6z" fill="#ffd77e"/></svg>');
const AXE = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 46 32" stroke="#33363a" stroke-width="1.200" stroke-linejoin="round"><path d="M28 5l3 2-14 23-3-2z" fill="#a9773f" stroke="#3a2712"/><path d="M22 9l7-6 5 3 2 9q-6 2-10 7 0-6-4-13z" fill="#b9bcc0"/></svg>');
const HAMMER = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 46 32"><path d="M21 12l4 4-13 14-4-4z" fill="#a9773f" stroke="#3a2712" stroke-width="1.200"/><path d="M17 8l8-6 12 11-4 5-5-2-4 4-5-5 2-4z" fill="#b9bcc0" stroke="#33363a" stroke-width="1.200" stroke-linejoin="round"/></svg>');
function startBattle() {
  if (Castle.plan.size) { note(T('Сначала закончите разметку: ✓ построить или ✕ убрать'), 3500); return; }
  if (spot) { note(T('Сначала закончите с отрядом: ✓ поставить или ✕ убрать силуэты'), 3500); return; }
  const why = Battle.begin(); if (why) { note(why, 4000); return; } if (tips && wave > 1) endTips();
  if (LOUD) { met = false; Sound.play('horn', .5, .4); }
  Castle.tool = order = chosen = null; refit(); hideNote(); document.body.classList.add('war'); $('over').hidden = true; showPlan(); showWave();
  const from = Battle.FROM(), k = Castle.cells.findIndex(k => k === 'K'), X = Battle.cx(Battle.own(k)), Y = Battle.cy(Battle.own(k)), c = { x: from.reduce((s, e) => s + e.x / from.length, 0), y: from.reduce((s, e) => s + e.y / from.length, 0) }; flight = { q: { u: toU((c.x + 2 * X) / 3, (c.y + 2 * Y) / 3), v: toV((c.x + 2 * X) / 3, (c.y + 2 * Y) / 3, 5) }, t: 0, u: cam.u, v: cam.v, z: cam.z, to: minZ * 1.4 };
}
function backToCastle() { hideNote(); $('wave').hidden = true; chosen = null; const won = Battle.result === 'win'; const again = Battle.mode === 'battle'; if (again) Battle.fought++; Battle.wave = wave; const back = Battle.peace(), cut = again && won ? Castle.cut : []; Castle.felledNow = []; for (const c of burnt) back.push(c); for (const c of cut) back.push(c); burnt.clear(); if (back.length) rebuilt([...new Set(back)]); if (again) store(); refit(); document.body.classList.remove('war'); $('over').hidden = $('taking').hidden = true; hudAt = ''; showPlan(); if (cut.length && !Castle.damaged().length) note(T('Лесорубка расчистила место у леса: там теперь можно строить'), 5000); if (won && Castle.damaged().length) note(T('Оранжевым отмечено повреждённое. Без починки оно рухнет раньше, а по засыпанному рву враг пройдёт'), 7000); }
const burnt = new Set();                  // хозяйство, сгоревшее в этом бою
// ---- итоги победы: три группы строк «название слева, число справа», советы мелко внизу
// pay: пришло, due: отдали, cost: сколько попросят, если чинить и пополнять
const line = (name, n, kind = '', more = '') => `<li class="${kind}"><span>${name}${more ? `<small>${more}</small>` : ''}</span><b>${kind === 'pay' ? '+' : kind === 'due' ? '−' : ''}${n}</b></li>`;
const group = (name, l) => `<section><h3>${name}</h3><ul>${l.filter(Boolean).join('')}</ul></section>`;
function summary(alive, all) {
  const s = Battle.spoils, f = s.food, q = Castle.stock, b = Battle.prize, sold = Battle.sold + f.sold, rise = Battle.raised, hurt = Castle.damaged(), ditch = hurt.filter(c => Castle.cells[c] === 'm').length, bows = hurt.filter(c => Castle.pot(c) === 4), works = hurt.length - ditch - bows.filter(c => Castle.mendPrice(c) === Castle.BOW_FIX).length;
  const took = [s.tools ? `${s.tools} ${word(s.tools, 'машина', 'машины', 'машин')}` : '', s.mail ? T`доспехи с ${s.mail} ${word(s.mail, 'рыцаря', 'рыцарей', 'рыцарей')}` : ''].filter(Boolean).join(T(' и '));
  return group(T('Золото'), [line(T('Награда'), s.reward, 'pay'), s.lord && line(T('За короля врага'), s.lord, 'pay'), s.loot && line(T('Добыча'), s.loot, 'pay', took), b && b.gold && line(T('Бонус за три победы'), b.gold, 'pay'), sold && line(T('Продали излишки'), sold, 'pay'), f.lack && line(T('Еда для войска'), f.pay, 'due', T`не хватило на ${f.lack} ${word(f.lack, 'отряд', 'отряда', 'отрядов')}`)])
    + '<div>' + group(T('Войско'), [line(T('Уцелело'), T`${alive} из ${all}`), Battle.healed && line(T('Поднял лазарет'), Battle.healed), rise[1] && line(T('Стали бывалыми, отрядов'), rise[1]), rise[2] && line(T('Стали ветеранами, отрядов'), rise[2]), Battle.kept && line(T('Король удержал, отрядов'), Battle.kept), Battle.debt && line(T('Пополнить отряды'), Battle.debt, 'cost')])
    + group(T('Замок'), [q.C && line(T('Привезли камня'), q.C), q.L && line(T('Привезли дерева'), q.L), works && line(T('Повреждено построек'), works), bows.length && line(T('Сломано больших арбалетов'), bows.length), ditch && line(T('Засыпано участков рва'), ditch), hurt.length ? line(T('Починить всё'), Castle.mendAll(), 'cost') : `<li><span>${T('Всё цело')}</span></li>`]) + '</div>' + advice(s, q, b);
}
// совет про хозяйство один и только тогда, когда чего-то не хватило: сначала еда, потом камень и дерево
function advice(s, q, b) {
  const f = s.food, F = Castle.FARM, [, stone, wood] = Castle.mendPlan(), hint = (need, have, one, a) => { const n = need - have; return n >= one / 2 ? a(Math.min(n, one)) : ''; };
  const why = f.lack ? T`Ещё ${f.fields} ${word(f.fields, 'поле', 'поля', 'полей')}, и за еду платить не придётся.` : hint(stone, q.C, F.stone, n => T`Своего камня на починку мало: ещё одна каменоломня сбережёт ${n} золота.`) || hint(wood, q.L, F.wood, n => T`Своего дерева на починку мало: ещё одна лесорубка сбережёт ${n} золота.`);
  const l = [Battle.fate === 'dead' ? T('Король погиб: награда вдвое меньше, две следующие волны пройдут без него.') : '', why, b ? b.gold ? T`Следующий бонус: ${b.next} золота.` : T`До бонуса в ${b.next} золота ещё ${b.left} ${word(b.left, 'победа', 'победы', 'побед')}.` : '', beaten === Battle.WAVES.length ? T('Враг не отступится: дальше волны идут без конца, каждая сильнее прежней.') : ''].filter(Boolean);
  const held = Battle.crown.held ? `<small id="captive">${T`Король в плену, за него просят ${Battle.crown.held} золота.`}</small>` : '';
  return l.length || held ? `<footer>${held}${l.map(t => `<small>${t}</small>`).join('')}</footer>` : '';
}
let beaten = 0;                           // только что отбитая волна
let hudAt = '', paid = false;             // paid: победа уже записана в память браузера
function hud() {
  if (chosen && (!chosen.left || Battle.result)) select(null); refresh();
  if (Battle.mode !== 'battle') return;
  if (Battle.result === 'win' && !paid) { paid = true; beaten = wave++; record(map, beaten); store(); }
  if (!Battle.result) paid = false;
  const a = Battle.count(0), b = Battle.count(1), e = Battle.stand, stage = Battle.capture > .02 ? T('Враг снимает флаг') : e.inside ? T('Бой в башне с флагом') : e.now && !e.entry ? T('Враг ломает дверь башни') : e.now ? T('Дверь башни выбита') : '', c = Math.round((Battle.capture > .02 ? Battle.capture : e.entry ? 0 : e.door) * 100), key = a + '|' + b + '|' + c + stage + Battle.result; if (key === hudAt && !Battle.result) return; hudAt = key;
  $('ours').textContent = a; $('theirs').textContent = b; { const r = Battle.raid, k = r.n + '/' + r.of; if (k !== $('raids').title) { $('raids').title = k; $('raids').hidden = r.of < 2; $('raids').setAttribute('aria-label', T`Приступ ${r.n} из ${r.of}`); $('raids').innerHTML = Array.from({ length: r.of }, (_, i) => `<i class="${i + 1 < r.n ? 'past' : i + 1 === r.n ? 'now' : ''}"></i>`).join(''); } } $('taking').hidden = !stage || !!Battle.result; $('taking').lastChild.textContent = stage; $('taking').firstChild.style.transform = `scaleX(${c / 100})`;
  if (Battle.result && Battle.since > 1.6 && $('over').hidden && $('sure').hidden) {
    const won = Battle.result === 'win', all = Battle.men.filter(m => !m.team).length;
    const ten = won && beaten === Battle.WAVES.length; $('over').classList.toggle('won', won);
    $('verdict').textContent = ten ? T('Замок выстоял десять волн!') : won ? T`Волна ${beaten} отбита` : T('Враг захватил башню с флагом');
    $('story').innerHTML = won ? summary(a, all) : `<ul>${line(T('Уцелело ваших солдат'), T`${a} из ${all}`)}</ul><footer><small>${T`Перестройте замок и повторите волну ${wave}: стены, золото и отряды вернутся.`}</small></footer>`; $('story').scrollTop = 0;
    $('retry').textContent = won ? T('Вернуться в замок') : T('Переиграть'); $('restart').hidden = won; $('ransom').hidden = !won || !Battle.crown.held || Castle.gold < Battle.crown.held; $('ransom').textContent = T`Выкупить короля за ${Battle.crown.held}`; $('over').hidden = false;
  }
}
// новая игра: пустая карта или простой замок с войском на те же деньги; lose: у игрока уже есть замок, он пропадёт
const simple = () => {
  const S = Castle.SIMPLE, q = { ...S, cells: [...S.cells].map((k, c) => k === 'm' && Castle.hard(Castle.old12(c)) ? '.' : k).join('') }, turns = Array(144).fill(0); for (const c in q.turns) turns[c] = q.turns[c];
  const price = q.big.length * Castle.KINDS.b.price + [...q.cells].reduce((s, k) => s + (k === 'K' ? 0 : Castle.KINDS[k] ? Castle.KINDS[k].price : 0), 0) + q.squads.reduce((s, [k]) => s + Battle.RULES.price[k], 0);
  return { price, save: gold => ({ v: 1, gold: gold - price, cells: q.cells, turns: turns.join(''), pots: [...q.cells].map((_, c) => q.big.includes(c) ? 2 : 0).join('') }), squads: q.squads.map(([k, c]) => [Battle.KINDS.indexOf(k), Castle.old12(c)]) };
};
function askStart(lose) { hideNote(); $('lose').hidden = $('no').hidden = !lose; $('offer').textContent = T`Стены, ров, большой арбалет, ${Castle.SIMPLE.squads.length} ${word(Castle.SIMPLE.squads.length, 'отряд', 'отряда', 'отрядов')} и ещё ${Castle.START - simple().price} золота`; $('sure').hidden = false; }
function startOver(withCastle) {
  $('sure').hidden = true; record(map, wave - 1); wave = 1; Battle.mind = null; backToCastle(); Battle.crown = null; Castle.reset(); Castle.tool = order = null; Battle.load([]); Battle.peace();
  if (withCastle) { const q = simple(); Castle.load(q.save(Castle.gold)); Battle.load(q.squads); Battle.peace(); }
  refit(); fading = []; rebuilt(); store(); showPlan(); if (withCastle) note(T('Справа нет рва, это слабое место. До первого боя всё меняется бесплатно'), 9000);
}
// ---- волны: кто придёт следующим
const force = () => { const w = Battle.army(wave), out = {}; for (const c of w.men) { const k = Battle.LETTER[c]; out[k] = (out[k] || 0) + Battle.RULES.men; } for (const k of w.engines) out[k] = (out[k] || 0) + 1; return Object.entries(out); };
// кто идёт: видно только мгновение в начале атаки, потом плашка сама гаснет
const troops_ = l => { const n = {}; for (const k of l) n[k] = (n[k] || 0) + 1; return Object.entries(n).map(([k]) => badge(1, GLYPH[k])).join(''); };
function plate(html) { const e = $('wave'); e.innerHTML = html; e.hidden = false; e.style.animation = 'none'; void e.offsetWidth; e.style.animation = ''; e.onanimationend = () => { e.hidden = true; }; }
function showWave() { const n = Battle.raid.of; plate(T`<b>Волна ${wave}</b><span>${force().map(([k]) => badge(1, GLYPH[k])).join('') + (Battle.squads.some(q => q.sly) ? badge(1, GLYPH.sly) : '') + (Battle.lair ? badge(1, GLYPH.lord) : '')}</span>` + (Battle.lair ? `<small>${T`Король врага в лагере. За него ${Battle.lair.gold} золота`}</small>` : '') + (n > 1 ? `<small>${T`Приступов подряд: ${n}`}</small>` : '')); }
const icon = k => k === 'Ж' ? 'icon-mill' : 'icon-' + k;
const labels = [];                       // подписи кнопок, меняются вместе с языком
function panel() {
  const troops = ['archer', 'xbow', 'sword', 'spear', 'knight', 'horse', 'heavy'].map(k => [k, { price: Battle.RULES.price[k] }]);
  for (const [k, q] of [...Object.entries(Castle.KINDS), ['fix', { price: '' }], ...troops, ['fill', { price: '' }], ['king', { price: '' }], ['x', { price: '' }]]) {
    const b = document.createElement('button'), im = new Image(), t = document.createElement('span'), p = document.createElement('small');
    b.type = 'button'; b.dataset.k = k; b.id = 'tool-' + k; im.src = files[icon(k)] ? URL.createObjectURL(files[icon(k)]) : k === 'fix' ? HAMMER : k === 'a' ? AXE : k === 'fill' ? PLUS : CROSS; im.alt = ''; im.draggable = false; p.textContent = q.price; const label = () => { t.textContent = { heavy: T('Тяжёлая'), fix: T('Починить'), fill: T('Пополнить'), x: T('Убрать') }[k] || (Castle.KINDS[k] || { name: NAME[k] }).name; if (k === 'x') p.textContent = T('вернуть'); }; label(); labels.push(label); b.append(im, t, p);
    b.onclick = () => choose(k); $('tools').append(b);
  }
  // палец, поставивший постройку, не должен тут же нажать на появившуюся под ним кнопку
  $('ask').addEventListener('click', e => { if (performance.now() - asked < 250) { e.stopPropagation(); e.preventDefault(); } }, true);
  view.addEventListener('touchend', e => e.preventDefault(), { passive: false });
  $('build').onclick = () => { if (spot) settle(); else build(); }; $('cancel').onclick = () => { spot = null; Castle.clearPlan(); showPlan(); };
  $('again').onclick = travel;
  $('no').onclick = () => { $('sure').hidden = true; };
  $('yes').onclick = () => startOver(false); $('ready').onclick = () => startOver(true);
  $('help').onclick = openGuide; $('guide-x').onclick = closeGuide; $('guide').onclick = e => { if (e.target === $('guide')) closeGuide(); };
  // треугольник сворачивает панель до вкладок, любая вкладка открывает её; выбранная постройка при этом остаётся в руке
  const folded = $('panel').classList, tab = (a, f) => { const same = folded.contains('fold') && a === army && f === farm; folded.remove('fold'); if (!same) openTab(a, f); };
  $('fold').onclick = () => folded.add('fold');
  $('tab-castle').onclick = () => tab(false, false); $('tab-army').onclick = () => tab(true, false); $('tab-farm').onclick = () => tab(false, true);
  $('scheme').onclick = () => { setFlat(!flat); if (flat) note(Battle.mode === 'battle' ? T('Круги ваши, ромбы враги. С белой каймой те, кто на стене') : T('Строить можно прямо здесь. Коричневая линия: обрыв. Стрелки: подъём. Штриховка: край карты, там не строят'), 5000); else hideNote(); };
  setXray(xray); $('xray').onclick = () => { setXray(!xray); note(xray ? T('Солдаты видны сквозь стены') : T('Контуры сквозь стены выключены'), 2500); };
  if (LOUD) setSound(Sound.on); $('sound').onclick = () => { setSound(!Sound.on); note(Sound.on ? T('Звук включён') : T('Звук выключен'), 2500); };
  $('ransom').onclick = () => { ransom(); $('ransom').hidden = true; $('captive').style.color = '#a5ea78'; $('captive').textContent = T('Король свободен и снова в замке') + '.'; hideNote(); }; $('fight').onclick = startBattle; $('stop').onclick = $('retry').onclick = backToCastle; $('restart').onclick = () => { $('over').hidden = true; askStart(true); };
  $('panel').hidden = $('purse').hidden = $('fight').hidden = $('scheme').hidden = $('xray').hidden = false; $('sound').hidden = !LOUD; showPlan();
}

// ---------------------------------------------------------------- подсказка и счётчик
let noteTimer = 0;
function note(text, ms) { const n = $('note'); n.textContent = text; n.classList.remove('off', 'tip'); noting = true; clearTimeout(noteTimer); if (ms) noteTimer = setTimeout(hideNote, ms); }
function hideNote() { noting = false; clearTimeout(noteTimer); const n = $('note'), t = tip(); n.classList.toggle('off', !t); n.classList.toggle('tip', !!t); if (t && n.firstChild?.data !== t) { const b = document.createElement('button'); b.type = 'button'; b.textContent = '✕'; b.title = T('Больше не показывать'); b.setAttribute('aria-label', b.title); b.onclick = endTips; n.replaceChildren(t, b); } }
// подсказки в первой игре: одна строка на месте обычных сообщений, следующая появляется, когда шаг сделан. Тому, кто уже играл, их нет
const TIPS = 'zamok-tips'; let noting = false, led = false, tips = keep(TIPS) ? keep(TIPS) === 'on' : !keep(LAST) && !keep(BEST) && !Object.values(MAPS).some(m => keep(m.save));
const setTips = on => { tips = on; try { localStorage.setItem(TIPS, on ? 'on' : 'off'); } catch (e) { /* памяти браузера нет */ } }, endTips = () => { setTips(false); hideNote(); }; setTips(tips);
function tip() {
  if (!tips || !opened || away) return ''; const own = Battle.squads.filter(q => !q.team && !q.royal), n = k => Castle.count(k);
  if (Battle.mode === 'battle') { led = led || own.some(q => q.want || q.post != null || q.hunt); return led || Battle.result ? '' : T('Нажмите на свой отряд, потом туда, куда ему идти'); }
  if (wave > 1) return T('Почините стены и пополните отряды. Поля кормят войско');
  if (!n('K')) return T('Поставьте башню «С флагом». Её нельзя отдать врагу');
  if (!n('g') || n('w') < 8) return T('Окружите её стеной и оставьте ворота');
  if (!own.some(q => q.kind === 'archer' || q.kind === 'xbow')) return n('s') ? T('Наймите лучников и поставьте их на стену') : T('Поставьте у стены лестницу, чтобы лучники поднялись наверх');
  return T('Красные значки показывают, откуда придёт враг. Начинайте бой');
}
let wasTall = null;
function orient() {
  const tall = cssH > cssW * 1.1; if (tall === wasTall) return;
  if (!$('sure').hidden) { wasTall = tall; return; }
  if (wasTall === null) note(matchMedia('(pointer:coarse)').matches ? T('Двигайте карту пальцем, приближайте двумя') : T('Двигайте карту мышью, приближайте колесом'), 5000);
  wasTall = tall;
}
let secT = 0, secN = 0, secs = 0; const rates = [];
function count(dt) {
  secT += dt; secN++;
  if (secT < 1) return;
  const f = secN / secT; secT = secN = 0; sleepy(f); if (++secs < 4) return;
  rates.push(f); if (rates.length > 10) rates.shift();
  $('fps').textContent = Math.round(f); $('low').textContent = T`мин. ${Math.round(Math.min(...rates))}`;
  tune(f); vigil();
}
// Идёт бой, а игру свернули: бой записывается целиком. Если телефон за это время закроет игру, она откроется сразу здесь и продолжит
const WAR = 'zamok-war'; let war_ = false, cellar = null;
const open_ = () => new Promise((ok, no) => { const r = indexedDB.open(WAR, 1); r.onupgradeneeded = () => r.result.createObjectStore('b'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function vault(how, act) {      // запись держим открытой: когда игру сворачивают, времени мало. Телефон мог закрыть её сам, тогда открываем снова
  for (let k = 0; ; k++) try { const db = await (cellar = cellar || open_()); return await new Promise((ok, no) => { const t = db.transaction('b', how), q = act(t.objectStore('b')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); }); } catch (e) { cellar = null; if (k) throw e; }
}
const FORM = () => Object.keys(Battle.pack()).join() + Object.keys(Castle.pack()).join();
function stash() { if (Battle.mode !== 'battle' || Battle.result || away && !reviving) return; vault('readwrite', b => b.put({ form: FORM(), map, wave, burnt, cam: { u: cam.u, v: cam.v, far: cam.z / minZ }, castle: Castle.pack(), battle: Battle.pack() }, 'war')).catch(e => console.warn('бой не записан', e)); }
async function unstash() {
  const o = await vault('readonly', b => b.get('war')).catch(() => null); if (!o || o.map !== map || o.wave !== wave || o.form !== FORM()) return false;
  Castle.unpack(o.castle); Battle.unpack(o.battle); burnt.clear(); for (const c of o.burnt) burnt.add(c); Object.assign(cam, { u: o.cam.u, v: o.cam.v }); cam.z = o.cam.far * minZ; limit(); met = war_ = true; document.body.classList.add('war'); return true;
}
function inWar() { const on = Battle.mode === 'battle' && !Battle.result; if (on === war_) return; war_ = on; vault('readwrite', b => b.delete('war')).catch(() => {}); try { if (on) localStorage.setItem(WAR, map); else localStorage.removeItem(WAR); } catch (e) { /* памяти браузера нет */ } }
// пока идёт бой, экран сам не гаснет
let lamp = null;
function vigil() {
  const on = Battle.mode === 'battle' && !Battle.result; if (!navigator.wakeLock) return;
  if (on && !lamp) { lamp = {}; navigator.wakeLock.request('screen').then(l => { lamp = l; l.addEventListener('release', () => { lamp = null; }); }).catch(() => {}); }
  else if (!on && lamp) { if (lamp.release) lamp.release().catch(() => {}); lamp = null; }
}
// Мало кадров: рисуем чуть менее густо, шагами по десятой. Не помогло, значит дело не в точках, возвращаем как было.
const DENSE = [1, .9, .8, .7]; let level = 0, held = 0, tried = null, good = 0, ups = 0;
function setLevel(n) { level = n; quality = DENSE[n]; resize(); held = 2; }
function tune(f) {
  if (window.devicePixelRatio <= 1.5 || held-- > 0) return;
  held = 0; const n = rates.length, avg = (rates[n - 1] + rates[n - 2]) / 2; if (n < 2) return;
  if (tried !== null) { const was = tried; tried = null; if (avg < was * 1.03) { setLevel(level - 1); held = 30; } return; }
  if (avg < 55 && level < DENSE.length - 1) { good = 0; tried = avg; setLevel(level + 1); }
  else if (level && f > 58.5 && ups < 2) { if (++good > 20) { good = 0; ups++; setLevel(level - 1); } } else good = 0;
}

// ---------------------------------------------------------------- кадр
let last = 0, clock = 0, pace = 32e3, most = 8e4, usual = 1 / 60;
function draw() {
  const far = cam.z / minZ, near = smooth(1.18, 1.36, far), show = flat ? 1 : 1 - near, men = flat ? 0 : big ? 1 : near;
  gl.viewport(0, 0, pic.width, pic.height);
  drawMap(clock); drawPlan();
  if (flat && Battle.mode === 'battle') drawBars(1, 4); else if (flat) drawMen(big ? 1 : near); else { drawBars(1, 3); drawBars(men, 0); ghosts10 = shades(); drawBars(1, 2); drawMen(.68, ghosts10); for (const b of ghostBows()) drawEngine(b, .72); drawMen(men); drawBars(men, 1); }
  drawMarks(show); drawFlags(); drawSide(); placeAsk();
}
// Игру свернули: бой записан. Вернулись, и картинка цела: играем дальше сразу. Заново её готовим, только если телефон её отобрал
// или если после возвращения кадров четыре секунды подряд меньше DROP от прежнего (так бывает на iPhone после сна)
const DROP = .4; let doze = null;
document.addEventListener('visibilitychange', () => { if (!document.hidden) return; stash(); if (rates.length && !doze) doze = { f: rates.reduce((a, b) => a + b, 0) / rates.length, n: 0, bad: 0 }; });
function sleepy(f) { if (!doze) return; doze.bad = f < doze.f * DROP ? doze.bad + 1 : 0; if (doze.bad > 3) { doze = null; revive(); } else if (++doze.n > 20) doze = null; }
function frame(t) {
  requestAnimationFrame(frame);
  const real = Math.min(1, (t - last) / 1000 || 0), dt = Math.min(.05, real); last = t;
  if (!G || away || !$('leave').hidden) return;      // пока игра спрашивает про выход, бой стоит
  frameNo++; clock += dt; steer(dt); march(dt); hud();
  // сколько перерисовать за кадр: пока кадры идут ровно, больше, при заминке сразу меньше
  usual += (Math.min(real, .1) - usual) * .05;
  if (G.job && real > .021 && real > usual * 1.3) { most = Math.max(16e3, pace * .6); pace = Math.max(12e3, pace * .5); } else pace = Math.min(Battle.mode === 'battle' ? Math.min(most, 4e4) : most, pace * 1.15);
  if (!work(Castle.has('m') ? pace * .5 : pace)) { pace = 32e3; most = Math.min(8e4, most * 1.002); }
  if (real < 1) count(real); if (!G) return; draw(); inWar();      // счётчик может поменять размер холста, а это стирает его: рисуем после, иначе мелькает чёрный кадр
}
// вся карта и замок готовятся под заставкой, во время игры остаётся только показывать готовое
async function warm() {
  await loadTiles(() => progress(1));
  while (G && work(3e5)) await new Promise(f => setTimeout(f, 0));
  if (G) { resize(); drawMap(0); drawMen(1); }
}
let given = null;                        // что передала прежняя версия страницы
let away = true, land0 = null;           // away: на экране выбор карты или загрузка, игра стоит; land0: места рисунков, общие для всех карт
const get = async (n, dir = '') => { files[n] = await blob(dir + n + '.webp'); progress(1); };
// выбор карты. Ответ: какую выбрали
function choice() {
  $('load').classList.add('pick'); $('msg').textContent = '';
  const places = () => Object.entries(MAPS).map(([id, M]) => { const s = parse(keep(M.save)), built = s && /[^.]/.test(s.cells || ''); return { id, name: M.name, about: M.about, wave: built ? waveOf(s) : 0, best: best(id) }; });
  return new Promise(ok => {
    const menu = mapMenu({ places, T, done: r => { $('load').classList.remove('pick'); $('msg').textContent = T('Загружаю карту…'); ok(r); } });
    $('lang').onclick = () => { setLang(LANG === 'ru' ? 'en' : 'ru'); labels.forEach(f => f()); menu.draw(); };
  });
}
// загрузить карту id и поставить на неё её замок
async function enter(id, castle) {
  if (reviving) await reviving;
  map = id; const dir = MAPS[id].dir, rest = ['base', 'height']; LV.forEach((L, l) => { for (let y = 0; y < L.rows; y++) for (let x = 0; x < L.cols; x++) { rest.push(`m${l}-${x}-${y}`); delete files[`m${l}-${x}-${y}`]; } });
  total += rest.length * 2 - 2 + (dir ? 1 : 0); progress(0);
  const own = dir ? blob(dir + 'ground.json').then(b => b.text()).then(t => { progress(1); return JSON.parse(t); }) : null;
  await Promise.all([own, common, ...Array.from({ length: 8 }, async () => { while (rest.length) { const n = rest.shift(), must = n[0] !== 'm'; await get(n, dir).catch(() => get(n, dir)).catch(e => { if (must) throw e; }); } })]);
  land = own ? { ...land0, climb: 0, ...await own } : land0;
  recall(castle); if (!fresh) store(); if (G) await swapLand(); else await setupGL();
}
const forget = id => { record(id, best(id)); try { localStorage.removeItem(MAPS[id].save); } catch (e) { /* памяти браузера нет */ } };
let common = null, opened = false;
function welcome() {
  const first = !opened; opened = true; if (first) panel(); else { refit(); showPlan(); }
  away = false; guard(true); $('load').classList.add('off'); $('stat').hidden = false; orient(); if (first) requestAnimationFrame(frame); else { rates.length = 0; secs = 0; }
  if (tips) hideNote(); else if (fresh) note(T('Пустая земля и 800 золота. Начните с башни с флагом'), 6000);
}
function failed(e) {
  console.error(e); $('load').classList.remove('off', 'pick');
  $('msg').textContent = /webgl2/.test(e.message) ? T('Этот браузер не умеет рисовать карту. Обновите его или откройте страницу в другом.') : T('Карта не загрузилась. Проверьте интернет и обновите страницу.');
}
const look = () => { const [x, y] = land.view || [-4, 12]; cam.u = toU(x, y); cam.v = toV(x, y, groundZ(x, y)); cam.z = 0; held0 = null; resize(); };
// из игры к выбору карты: замок записан, на новой карте стоит её собственный
async function travel() {
  if (Battle.mode === 'battle') return; $('sure').hidden = true; if (!fresh || Castle.cells.some(k => k !== '.')) store(); hideNote(); select(null); Castle.tool = order = null; spot = null; saved = false; given = null; flight = null; glide = { x: 0, y: 0 };
  away = true; guard(false); $('load').classList.remove('off'); done = total = 0; $('bar').firstChild.style.transform = 'scaleX(0)';
  try { const { id, anew } = await choice(); if (id === map && anew) startOver(false); if (id !== map) { if (anew) forget(id); if (flat) setFlat(false); await enter(id); look(); march(.001); await warm(); } else saved = !fresh; welcome(); } catch (e) { failed(e); }
}
// Кнопка «Назад» телефона: в игре она спрашивает и ведёт к выбору карты, а не закрывает страницу. Для этого в истории браузера у игры своя запись
function guard(on) { try { if (window !== top) return; if (on) { if (history.state !== 'game') history.pushState('game', ''); } else if (history.state === 'game') history.back(); } catch (e) { /* истории нет: «Назад» работает как обычно */ } }
window.addEventListener('popstate', () => {
  if (away || history.state === 'game') return; guard(true); const L = $('leave'); if (!L.hidden) { L.hidden = true; return; }
  hideNote(); $('leave-t').textContent = T('Выйти в меню?'); L.querySelector('p').textContent = Battle.mode === 'battle' && !Battle.result ? T('Бой прервётся, замок останется как до боя') : T('Замок сохранён'); $('quit').textContent = T('Выйти'); $('stay').textContent = T('Остаться'); L.hidden = false;
});
$('stay').onclick = () => { $('leave').hidden = true; };
$('quit').onclick = () => { $('leave').hidden = true; if (Battle.mode === 'battle') backToCastle(); travel(); };
guard(false);                            // страницу перезагрузили посреди игры: теперь открыто меню
async function start(state) {
  given = state; try {
    easel(); resize(); const first = ['soldiers', 'parts', 'parts-z', 'keep', 'keep-z', 'ruins', 'ruins-z', 'engines', 'ballista', 'trebuchet', 'forest', 'forest-z', 'farm', 'farm-z', 'works', 'works-z', 'high', 'high-z', 'yard', 'yard-z', 'sow', 'belfry', 'mill', 'mill-z', 'wheel', 'lodka', 'lager', ...Object.keys(Castle.KINDS).filter(k => k !== 'a').concat(Battle.KINDS).map(icon)];
    total = first.length + 3; common = Promise.all([blob('ground.json').then(b => b.text()).then(t => { land0 = JSON.parse(t); progress(1); }), ...first.map(n => get(n))]); common.catch(() => {});
    // обновление на ходу возвращает на ту же карту, если на ней был замок, иначе в меню; адрес с #skala открывает её сразу
    const torn = keep(WAR); try { localStorage.removeItem(WAR); } catch (e) { /* памяти браузера нет */ }
    const told = state && state.castle && (state.map || 'holm') || MAPS[torn] && keep(MAPS[torn].save) && torn || location.hash.slice(1), { id, anew } = MAPS[told] ? { id: told } : await choice(); if (anew) forget(id);
    await enter(id, state && state.castle); if (state && state.castle && state.cam) { Object.assign(cam, state.cam); cam.z = state.far * minZ; limit(); } else look();
    const went = id === torn && await unstash(); if (went) { try { localStorage.setItem(WAR, map); } catch (e) { /* памяти браузера нет */ } rebuilt(); }
    march(.001); await warm(); welcome(); if (went) { refit(); showPlan(); note(T('Бой продолжается с того же места'), 5000); } else if (id === torn) note(T('Телефон закрыл игру во время боя. Замок и войско целы, начните бой снова'), 9000);
  } catch (e) { failed(e); }
}
new ResizeObserver(() => { if (G && !away) { resize(); orient(); if ($('ask').hidden === false) showPlan(); draw(); } }).observe(view);
// Телефон отобрал картинку или отдал такую, что игра ползёт. Берём новый холст и новый звук,
// рисуем карту и замок заново, а бой ждёт, пока всё не готово
let reviving = null;
const revive = () => reviving = reviving || (async () => {
  const was = away; away = true; if (!was) note(T('Загружаю карту…'));
  try {
    Sound.renew(); level = held = ups = good = 0; tried = null; quality = 1;
    for (let k = 0; k < 3; k++) {      // пока грузили, телефон мог уснуть снова: тогда ещё раз
      wipe(); while (document.hidden) await new Promise(f => document.addEventListener('visibilitychange', f, { once: true }));
      await new Promise(f => setTimeout(f, 250)); easel(); resize(); await setupGL(); await warm(); if (!gl.isContextLost()) break;      // прежняя картинка сначала освобождает память
    }
  } catch (e) { console.error(e); }
  if (!was) { away = false; hideNote(); rates.length = 0; secs = 0; } reviving = null;
})();
const hot = null;                        // на своём сайте страницу на ходу никто не меняет
// страница обновилась на ходу: новая версия получает место на карте и замок. В меню и пока игра грузится, замка ещё нет: дальше идёт то, что передали нам
if (hot && hot.snapshot) hot.snapshot(() => away ? given || {} : { map, cam: { u: cam.u, v: cam.v }, far: cam.z / minZ, castle: saved ? state() : null });
window.game = { step: march, select, pick: (x, y) => pickCell(x, y), ground: (x, y) => groundZ(x, y), get flat() { return flat; }, build, showPlan, rebuilt, toU, toV, get wait() { return waitTiles; }, get queue() { return G ? [...G.tiles.values()].filter(t => t.dirty).length : 0; }, get pace() { return pace; }, cam, startBattle, get chosen() { return chosen; }, get spot() { return spot; }, get fits() { return fits; }, get men() { return Battle.men; }, get squads() { return Battle.squads; }, get drawn() { return drawn; }, get tiles() { return G && G.tiles.size; }, limit, resize, get minZ() { return minZ; }, get maxZ() { return maxZ; } };
if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || {});
}
