// Node suite: the cockpit's glass screens and the head-up display's numbers in C++ (kern/screens.h over kern/ink.h, src/liveGlass.js) against the JavaScript they were ported from
// (ref/living/liveScreens.js, ref/fxlayers/liveHudWas.js): each thing drawn (filled, stroked, written, clipped, a map laid under), where, how big and in which colour, for flights of all
// kinds; when each is drawn again; and the painter itself: how much of each pixel a shape covers, corners, dashes, clips, a turned picture, letters.
import * as THREE from 'three';
import * as WAS from './ref/living/liveScreens.js';
import { collimatedHud as hudWas } from './ref/fxlayers/liveHudWas.js';
import { Glass } from '../../src/liveGlass.js';
import { HudGlass } from '../../src/liveHud.js';
import { REST } from '../../src/liveDisplays.js';
import { noWorld } from '../../src/worldK.js';
import { mulberry32 } from '../../src/noise.js';
export const nodeSuite = { files: ['kern/ink.h', 'kern/screens.h', 'kern/letters.h', 'kern/cockpit.h', 'kern/game.cpp', 'src/liveGlass.js', 'src/liveHud.js', 'src/liveDisplays.js', 'src/maptiles.js', 'tools/test/ref/living/liveScreens.js', 'tools/test/screenk.js'], headless: true };
const SCREENS = [['fighterRadar', '', 256, 192], ['fighterMap', 'fighterMapKey', 256, 192], ['cautionLamps', '', 64, 96], ['gearLamps', '', 64, 64], ['cautionLeft', 'cautionKey', 256, 104], ['cautionRight', 'cautionKey', 256, 104], ['sr71Triple', '', 128, 96], ['airlinerPFD', 'pfdKey', 320, 256], ['airlinerND', 'ndKey', 320, 256],
  ['airlinerENG', 'engKey', 320, 256], ['airlinerGear', 'gearKey', 120, 48], ['airlinerISFD', 'attKey', 96, 96], ['compassRound', 'compassKey', 128, 128], ['compassStrip', 'compassKey', 128, 48], ['compassRose', 'compassKey', 128, 128], ['chartBoat', 'chartKey', 256, 256], ['chartRoad', 'chartKey', 256, 192], ['boatRadar', '', 256, 256],
  ['planeMap', 'planeMapKey', 256, 256], ['raceDash', '', 256, 104], ['engineMonitor', '', 256, 200], ['boatDash', '', 256, 128], ['bikeTFT', '', 256, 128]];
export const cases = () => [...SCREENS.map(([n]) => ({ id: n, cost: 1 })), { id: 'numbers', cost: 1 }, { id: 'painter', cost: 1 }, { id: 'pace', cost: 1 }];

// ---- a canvas that only says what's drawn on it
const hex = (s) => { if (s?.stops) return hex(s.stops[0]); const m = /rgba?\(([^)]*)\)/.exec(s); if (m) { const [r, g, b, a = 1] = m[1].split(',').map(Number); return [r * 65536 + g * 256 + b, a]; } const h = s.slice(1); return [parseInt(h.length === 3 ? [...h].map((c) => c + c).join('') : h, 16), 1]; };
function teller() {
  const L = []; let m = [1, 0, 0, 0], P = [], keep = []; const c = { fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, globalAlpha: 1, font: '', textAlign: 'left' };
  const at = (x, y) => [x * m[0] - y * m[1] + m[2], x * m[1] + y * m[0] + m[3]], say = (what, col, a, wide = 0) => { const X = P.map((p) => p[0]), Y = P.map((p) => p[1]); L.push({ what, col, a, box: [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)], wide }); }, box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map((p) => at(...p));
  const own = (f) => { const was = P; f(); P = was; }, ink = (s) => { const [h, a] = hex(s); return [h, a * c.globalAlpha]; };
  Object.assign(c, {
    save() { keep.push([m.slice(), { ...c }]); }, restore() { const [q, o] = keep.pop(); m = q; for (const k of ['fillStyle', 'strokeStyle', 'lineWidth', 'globalAlpha', 'font', 'textAlign']) c[k] = o[k]; }, translate(x, y) { [m[2], m[3]] = at(x, y); }, rotate(t) { const [a, b] = m, q = Math.cos(t), s = Math.sin(t); m[0] = a * q - b * s; m[1] = b * q + a * s; },
    beginPath() { P = []; }, moveTo(x, y) { P.push(at(x, y)); }, lineTo(x, y) { P.push(at(x, y)); }, closePath() {}, rect(x, y, w, h) { P.push(...box(x, y, w, h)); }, roundRect(x, y, w, h) { P.push(...box(x, y, w, h)); }, arc(x, y, r, a0, a1) { const n = 400, w = Math.min(a1 - a0, 2 * Math.PI); for (let k = 0; k <= n; k++) { const t = a0 + (w * k) / n; P.push(at(x + Math.cos(t) * r, y + Math.sin(t) * r)); } },
    fill() { say(0, ...ink(c.fillStyle)); }, stroke() { say(1, ...ink(c.strokeStyle), c.lineWidth); }, clip() { say(3, 0, 1); }, fillRect(x, y, w, h) { own(() => { P = box(x, y, w, h); say(0, ...ink(c.fillStyle)); }); }, strokeRect(x, y, w, h) { own(() => { P = box(x, y, w, h); say(1, ...ink(c.strokeStyle), c.lineWidth); }); }, setLineDash() {},
    drawImage(i, x, y, w, h) { own(() => { P = box(x, y, w, h); say(4, 0, c.globalAlpha); }); }, createRadialGradient() { const stops = []; return { stops, addColorStop(k, s) { stops.push(s); } }; },
    measureText(s) { return { width: s.length * 6 }; }, fillText(s, x, y) { const [, size, face] = /(\d+(?:\.\d+)?)px (\w+)/.exec(c.font); const p = at(x, y); L.push({ what: 2, col: ink(c.fillStyle)[0], a: 1, box: [...p, +size, { left: 0, center: 1, right: 2 }[c.textAlign]], wide: face === 'monospace' ? 0 : 1, s: String(s) }); },
  });
  return { c, L };
}
const Z = 9 * 8 + 64, heard = (E, p) => Array.from({ length: E.inkCount() }, (_, k) => { const F = new Float64Array(E.memory.buffer, p + k * Z, 9), [what, col, a, x0, y0, x1, y1, wide, n] = F, s = what === 2 ? new TextDecoder().decode(new Uint8Array(E.memory.buffer, p + k * Z + 72, n)) : undefined; return { what, col, a, box: [x0, y0, x1, y1], wide, s }; });
const thin = (o) => (o.what === 0 ? o.box[2] - o.box[0] < 1e-6 || o.box[3] - o.box[1] < 1e-6 : o.what === 1 && o.box[2] - o.box[0] < 1e-6 && o.box[3] - o.box[1] < 1e-6), words = (o) => `${['filled', 'stroked', 'written', 'clip', 'map'][o.what]} ${o.s ?? ''} #${o.col.toString(16)} a ${o.a} at ${o.box.map((v) => +v.toFixed(2))} wide ${o.wide}`;
// each of a's is one of b's, and none of b's is left; '' or what isn't
function match(a, b) {
  const left = b.filter((o) => !thin(o)); for (const o of a) { if (thin(o)) continue; const near = o.away ? 14 : 0.12, k = left.findIndex((q) => q.what === o.what && q.col === o.col && q.s === o.s && Math.abs(q.a - o.a) < 0.01 && Math.abs(q.wide - o.wide) < 1e-6 && q.box.every((v, i) => Math.abs(v - o.box[i]) < (i < 2 || o.what !== 2 ? near : 1e-6))); if (k < 0) return `not drawn: ${words(o)}`; left.splice(k, 1); }
  return left.length ? `drawn as well: ${words(left[0])}` : '';
}

// ---- a flight's numbers, any
function flight(R) {
  const P = (d) => ({ x: (R() - 0.5) * d, y: R() * 4000, z: (R() - 0.5) * d }), yes = (p = 0.5) => (R() < p ? 1 : 0), far = [600, 6000, 90000][Math.floor(R() * 3)], names = ['Niamh', 'Zoë', 'A very long name indeed', 'Ben'];
  const players = new Map(names.slice(0, Math.floor(R() * 5)).map((name, i) => [i, { name, color: ['#ff6a3a', '#5ad1ff', '#c8ff5a', ''][i], remote: { ac: { x: P(far), isBoat: R() < 0.3, dead: R() < 0.1 } } }]));
  const env = R() < 0.1 ? null : { world: { mapTiles: { view: () => ({ c: MAP(), x0: -12000, z0: -9000, span: 24000, ver: 1 }) }, waterLevel: 3, heightAt: () => (R.deep = 3 - 9.3) }, traffic: R() < 0.8 ? { pattern: { pos: P(50000) }, heli: R() < 0.5 ? { pos: P(9000) } : null } : null, net: { players } };
  const kt = R() * 500, rpm = R() * 14000; return { ...REST, env, x: (R() - 0.5) * 4000, y: 100, z: (R() - 0.5) * 4000, onGround: yes(), agl: R() * 900, spd: kt / 1.94384, kt, mph: kt * 1.15, kmh: kt * 1.852, alt: R() * 60000 - 300, vs: (R() - 0.5) * 16000, hdg: (R() - 0.2) * 9, pitch: (R() - 0.5) * 2, roll: (R() - 0.5) * 6, rpm, rpmK: R() * 1.1, thr: R(), n1: R() * 1.1, egtJ: R(), running: yes(0.7), ab: yes(), g: (R() - 0.3) * 13, gMax: 1 + R() * 9, mach: R() * 3, gearNo: Math.floor(R() * 8) - 1, t: R() * 900, flaps: Math.floor(R() * 4), gearDown: yes(), gearMove: yes(0.3), oilT: R(), oilP: R(), engDmg: R(), stall: yes(0.3), brake: yes(), north: R() < 0.5 ? 29 : 0, metric: yes(0.3), fuelL: R() };
}
let map = null; const MAP = () => (map ||= { width: 4, height: 4, getContext: () => ({ getImageData: () => ({ data: Uint8ClampedArray.from({ length: 64 }, (_, i) => (i * 37) & 255) }) }) });
const stack = (L) => { let y = 0; return L.map(([draw, key, px, py]) => { const s = { draw, key, px, py, y, hz: 10 }; y += py; return s; }); };

export function runCase(c) {
  const out = [], ok = (name, good, why = '') => out.push({ name, ok: !!good, why: good ? '' : String(why) }), { E } = noWorld(), R = mulberry32(11);
  if (c.id === 'painter') painter(E, ok); else if (c.id === 'pace') pace(ok); else if (c.id === 'numbers') numbers(E, ok, R);
  else {
    const row = SCREENS.find(([n]) => n === c.id), [name, , w, h] = row, G = new Glass(0, w, h, stack([[name, '', w, h]])); let bad = '', n = 0, seen = new Set(); const p = E.inkTold(1) >>> 0;
    for (let i = 0; i < 300; i++) {
      const S = i ? flight(R) : { ...REST, onGround: 1, agl: 1e4 }, { c: t, L } = teller(); WAS[name](t, S, w, h); E.inkTold(1); G.update(S, 1); const H = heard(E, p); n += L.length; for (const o of H) seen.add(o.what);
      for (const o of L) if (o.what === 2 && / \d+(\.\d)?NM$/.test(o.s) && o.wide) o.away = 1; /* (the label beside a player past the edge: how wide it is depends on the letters) */ const e = match(L, H); if (e) bad ||= `flight ${i}: ${e}`;
    }
    E.inkTold(0); const px = G.tex.image.data; ok('each thing drawn as it was', !bad && n > 300, bad || n); ok('every pixel solid', px.every((v, i) => (i & 3) !== 3 || v === 255)); G.end();
  }
  return out;
}

// the head-up display's numbers: each written as it was, when it was; the picture's parts said to be new are those that changed
function numbers(E, ok, R) {
  const make = document.createElement; const T = []; document.createElement = (k) => { const c = make.call(document, k); if (k === 'canvas') { const t = teller(); T.push(t); t.c.getImageData = (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }); c.getContext = () => t.c; } return c; }; const lp = { hook(f) { this.f = f; } }; hudWas(lp, new THREE.Group(), new THREE.PlaneGeometry()); document.createElement = make; const was = T.find((t) => t.L.some((o) => o.what === 2));
  const H = new HudGlass(new THREE.PlaneGeometry(), []), N = H.numbers, all = () => new Uint8Array(E.memory.buffer, E.figuresPicture(N.p) >>> 0, 512 * 512).slice(); N.news.length = 0; const p = E.inkTold(1) >>> 0; let bad = '', part = '', quiet = 0, S = flight(R), before = all(); lp.f(S, 1); H.write(S); was.L.length = 0; N.news.length = 0; before = all();
  for (let i = 0; i < 300; i++) {
    if (i % 5) S = { ...S, ...(i % 5 === 1 ? { kt: S.kt + 3 } : i % 5 === 2 ? { alt: S.alt + 0.01 } : i % 5 === 3 ? { vs: -S.vs, g: 8.2 } : {}) }; else S = flight(R); S.g ||= 0.1; E.inkTold(1); lp.f(S, 1); H.write(S); const black = (o) => o.what === 0 || o.what === 3, L = was.L.splice(0), e = match(L.filter((o) => !black(o)), heard(E, p).filter((o) => !black(o))); if (e) bad ||= `${i}: ${e}`; if (!L.length) quiet++;
    const now = all(), K = N.news.splice(0); for (let k = 0; k < now.length; k++) if (now[k] !== before[k] && !K.some(([x, y, w, h]) => (k & 511) >= x && (k & 511) < x + w && k >> 9 >= y && k >> 9 < y + h)) part ||= `${i}: ${k & 511}, ${k >> 9} changed, not said`; if (!L.length && K.length) part ||= `${i}: said, though nothing changed`; before = now;
  }
  E.inkTold(0); ok('each number written as it was, when it was', !bad && quiet > 40, bad || quiet); ok('what changed of it said, and no more', !part, part); E.areset(); const q = new Uint8Array(E.memory.buffer, E.figuresPart(N.p, 100, 200, 7, 5) >>> 0, 35); ok('a part of it, side by side', [...q].every((v, i) => v === before[(200 + Math.floor(i / 7)) * 512 + 100 + (i % 7)]));
}
// each at its own pace, only when what it shows changed; the rows said to be new; a module that has no such screen
function pace(ok) {
  const G = new Glass(0, 128, 176, [{ draw: 'compassRound', key: 'compassKey', px: 128, py: 128, y: 0, hz: 10 }, { draw: 'airlinerGear', key: 'gearKey', px: 120, py: 48, y: 128, hz: 4 }]), S = { ...REST }, R = G.tex.userData.rects, step = (dt) => { G.update(S, dt); return JSON.stringify(R.splice(0)); }; const v = G.tex.version;
  ok('drawn at rest as it is made', G.tex.image.data.some((x) => x > 0 && x < 255) && !R.length && v > 0); ok('nothing changed, nothing drawn', step(1) === '[]' && G.tex.version === v); S.hdg = 1; ok('not before its time', step(0.05) === '[]'); ok('its own rows, when it is', step(0.06) === '[[0,0,128,128]]' && G.tex.version > v); S.gearDown = 0; S.hdg = 2;
  ok('both due, both drawn', step(1) === '[[0,0,128,128],[0,128,128,48]]'); S.hdg += 0.0001; ok('a change too small to see', step(1) === '[]'); let said = ''; try { new Glass(0, 8, 8, stack([['nosuch', '', 8, 8]])); } catch (e) { said = e.message; } ok('a screen there is not', /nosuch/.test(said), said); said = ''; try { new Glass(0, 8, 8, stack([['gearLamps', 'nokey', 8, 8]])); } catch (e) { said = e.message; } ok('a key there is not', /nokey/.test(said), said); G.end(); G.update(S, 1);
}
// the painter by itself, on the chart plotter's and other screens' own pictures
function painter(E, ok) {
  const shot = (name, w, h, S) => { const G = new Glass(0, w, h, stack([[name, '', w, h]])); G.update({ ...REST, ...S }, 1); const d = G.tex.image.data.slice(); G.end(); return (x, y) => d.slice((y * w + x) * 4, (y * w + x) * 4 + 3); }, sum = (at, w, h, f) => { let s = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) s += f(at(x, y)); return s; };
  { const at = shot('gearLamps', 64, 64, { gearDown: 1 }), green = sum(at, 64, 64, ([r, g]) => (g - 17) / (255 - 17)); ok('a disc covers its area', Math.abs(green / (3 * Math.PI * 12.8 ** 2) - 1) < 0.01, green); ok('and its middle, smooth at the edge', at(32, 19)[1] === 255 && [...Array(64)].some((_, x) => { const g = at(x, 19)[1]; return g > 30 && g < 240; })); }
  { const at = shot('airlinerISFD', 96, 96, { roll: 0, pitch: 0 }); ok('sky over ground, inside its clip', String(at(20, 30)) === '36,112,214' && String(at(20, 70)) === '139,84,40' && String(at(5, 30)) === '0,0,0', `${at(20, 30)} ${at(20, 70)} ${at(5, 30)}`); const up = shot('airlinerISFD', 96, 96, { roll: 0, pitch: 0.3 }); ok('nose up, more sky', String(up(20, 60)) === '36,112,214'); const rt = shot('airlinerISFD', 96, 96, { roll: 0.6, pitch: 0 }); ok('right wing down, ground climbs on the right', rt(80, 40)[0] === 139 && rt(16, 56)[0] === 36, `${rt(80, 40)} ${rt(16, 56)}`); }
  { const data = new Uint8ClampedArray(8 * 8 * 4).fill(255); for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { data[(y * 8 + x) * 4] = x < 4 ? 200 : 40; data[(y * 8 + x) * 4 + 1] = y < 4 ? 200 : 40; } const c = { width: 8, getContext: () => ({ getImageData: () => ({ data }) }) }, env = { world: { mapTiles: { view: () => ({ c, x0: -4000, z0: -4000, span: 8000, ver: 5 }) }, waterLevel: 0, heightAt: () => -2 } };
    const n = shot('chartRoad', 200, 200, { env, x: 0, z: 0, hdg: 0 }), e = shot('planeMap', 200, 200, { env, x: 0, z: 0, hdg: Math.PI / 2 }); ok('a map the right way up', String(n(50, 45)) === '200,200,255' && String(n(150, 45)) === '40,200,255' && String(n(50, 135)) === '200,40,255', `${n(50, 45)} ${n(150, 45)} ${n(50, 135)}`); ok('and turned with the heading: flying east, north is left', String(e(75, 125)) === '40,200,255' && String(e(125, 125)) === '40,40,255', `${e(75, 125)} ${e(125, 125)}`); }
  { const p = shot('compassStrip', 128, 48, { hdg: 0 }), dark = (x0, x1) => { let n = 0; for (let y = 18; y < 37; y++) for (let x = x0; x < x1; x++) n += (232 - p(x, y)[0]) / 215; return n; }; ok('letters are there, solid and hollow', dark(60, 68) > 10 && dark(80, 100) < dark(56, 72), `${dark(60, 68)} ${dark(80, 100)}`); }
  { const w = E.aalloc(8) >>> 0; ok('no arithmetic left undone', w > 0); }
}
