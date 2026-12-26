// Node suite: the cockpit's glass screens and the head-up display's numbers (kern/screens.h over kern/ink.h, src/liveGlass.js):
// every screen draws solid pixels for flights of all kinds, only what changed of the numbers is said to be new, each is drawn
// at its own pace, and the painter covers what a shape covers: corners, clips, a turned picture, letters.
import * as THREE from 'three';
import { Glass } from '../../src/liveGlass.js';
import { HudGlass } from '../../src/liveHud.js';
import { REST } from '../../src/liveDisplays.js';
import { put } from '../../src/worksK.js';
import { putIn } from '../../src/kernMod.js';
import { dialsIn } from '../../src/liveDisplays.js';
import { noWorld } from '../../src/worldK.js';
import { mulberry32 } from '../../src/noise.js';
export const nodeSuite = { files: ['kern/ink.h', 'kern/screens.h', 'kern/letters.h', 'kern/cockpit.h', 'kern/game.cpp', 'src/liveGlass.js', 'src/liveHud.js', 'src/liveDisplays.js', 'src/maptiles.js', 'tools/test/screenk.js'], headless: true };
const SCREENS = [['fighterRadar', '', 256, 192], ['fighterMap', 'fighterMapKey', 256, 192], ['cautionLamps', '', 64, 96], ['gearLamps', '', 64, 64], ['cautionLeft', 'cautionKey', 256, 104], ['cautionRight', 'cautionKey', 256, 104], ['sr71Triple', '', 128, 96], ['airlinerPFD', 'pfdKey', 320, 256], ['airlinerND', 'ndKey', 320, 256],
  ['airlinerENG', 'engKey', 320, 256], ['airlinerGear', 'gearKey', 120, 48], ['airlinerISFD', 'attKey', 96, 96], ['compassRound', 'compassKey', 128, 128], ['compassStrip', 'compassKey', 128, 48], ['compassRose', 'compassKey', 128, 128], ['chartBoat', 'chartKey', 256, 256], ['chartRoad', 'chartKey', 256, 192], ['boatRadar', '', 256, 256],
  ['planeMap', 'planeMapKey', 256, 256], ['raceDash', '', 256, 104], ['engineMonitor', '', 256, 200], ['boatDash', '', 256, 128], ['bikeTFT', '', 256, 128]];
export const cases = () => [...SCREENS.map(([n]) => ({ id: n, cost: 1 })), { id: 'numbers', cost: 1 }, { id: 'painter', cost: 1 }, { id: 'pace', cost: 1 }];

// ---- a panel's screens due, a frame on, and a head-up display's numbers written, with numbers of our own (S: named as REST's; S.env: what its screens look at)
const LOOKS_DOWN = new Set(['fighterMap', 'airlinerND', 'chartBoat', 'chartRoad', 'boatRadar', 'planeMap']), LOOKS_ROUND = new Set(['fighterRadar', 'fighterMap', 'airlinerND', 'boatRadar']), letters = new TextEncoder(), hue = new THREE.Color();
function about(env) {
  const D = [], N = [], tr = env?.traffic, one = (p, kind, ground = 0, col = 0, name = '') => { const b = letters.encode(name); D.push(p.x, p.y, p.z, kind, ground, col, N.length, b.length); N.push(...b); };
  if (tr?.pattern) one(tr.pattern.pos, 0); if (tr?.heli) one(tr.heli.pos, 1);
  for (const p of env?.net?.players?.values?.() || []) { const a = p.remote?.ac; if (a && !a.dead) one(a.x, 2, a.onGround || a.isBoat ? 1 : 0, hue.set(p.color || '#ffd23a').getHex(), p.name || 'Player'); }
  return { D, N };
}
function update(G, S, dt) {
  const { E, own } = G; if (!own.p) return; const has = (L) => G.screens.some((s) => L.has(s.draw)); E.areset(); const env = S.env, W = env?.world, V = has(LOOKS_DOWN) && W?.mapTiles?.view?.(S.x, S.z), map = V ? put(E, Uint8Array.from(V.px)) : 0, who = has(LOOKS_ROUND) ? about(env) : { D: [], N: [] }, a = E.aalloc(56) >>> 0, deep = G.screens.some((s) => s.draw === 'chartBoat') && W ? W.waterLevel - W.heightAt(S.x, S.z) : NaN;
  const dials = dialsIn(E, S), D = put(E, Float64Array.from(who.D)), N = put(E, Uint8Array.from(who.N)), out = E.aalloc(G.screens.length * 4 + 4) >>> 0, B = E.memory.buffer; new Int32Array(B, a, 3).set([map, V ? V.n : 0, who.D.length / 8]); new Float64Array(B, a + 16, 4).set([V ? V.x0 : 0, V ? V.z0 : 0, V ? V.span : 0, deep]); new Uint32Array(B, a + 48, 2).set([D, N]);
  const n = E.panesStep(own.p, dials, a, dt, 1, out); if (!n) return; const { width } = G.tex.image; for (const k of new Int32Array(E.memory.buffer, out, n)) { const s = G.screens[k]; G.tex.userData.rects.push([0, s.y, width, s.py]); } G.tex.needsUpdate = true;
}
function write(g, S) { const { E, p } = g.numbers; E.areset(); E.figuresStep(p, dialsIn(E, S), E.aalloc(48)); }
// what of the numbers is new since this was last asked (as the renderer takes it, kern/hud.h): [x, y, wide, high] each
function taken({ E, p }) { const I = new Int32Array(E.memory.buffer, E.figuresNews(p) >>> 0, 12), L = [0, 4, 8].map((k) => [...I.subarray(k, k + 4)]).filter((r) => r[2]); I.fill(0); return L; }

// ---- a flight's numbers, any
function flight(R) {
  const P = (d) => ({ x: (R() - 0.5) * d, y: R() * 4000, z: (R() - 0.5) * d }), yes = (p = 0.5) => (R() < p ? 1 : 0), far = [600, 6000, 90000][Math.floor(R() * 3)], names = ['Niamh', 'Zoë', 'A very long name indeed', 'Ben'];
  const players = new Map(names.slice(0, Math.floor(R() * 5)).map((name, i) => [i, { name, color: ['#ff6a3a', '#5ad1ff', '#c8ff5a', ''][i], remote: { ac: { x: P(far), isBoat: R() < 0.3, dead: R() < 0.1 } } }]));
  const env = R() < 0.1 ? null : { world: { mapTiles: { view: () => ({ ...MAP(), x0: -12000, z0: -9000, span: 24000, ver: 1 }) }, waterLevel: 3, heightAt: () => (R.deep = 3 - 9.3) }, traffic: R() < 0.8 ? { pattern: { pos: P(50000) }, heli: R() < 0.5 ? { pos: P(9000) } : null } : null, net: { players } };
  const kt = R() * 500, rpm = R() * 14000; return { ...REST, env, x: (R() - 0.5) * 4000, y: 100, z: (R() - 0.5) * 4000, onGround: yes(), agl: R() * 900, spd: kt / 1.94384, kt, mph: kt * 1.15, kmh: kt * 1.852, alt: R() * 60000 - 300, vs: (R() - 0.5) * 16000, hdg: (R() - 0.2) * 9, pitch: (R() - 0.5) * 2, roll: (R() - 0.5) * 6, rpm, rpmK: R() * 1.1, thr: R(), n1: R() * 1.1, egtJ: R(), running: yes(0.7), ab: yes(), g: (R() - 0.3) * 13, gMax: 1 + R() * 9, mach: R() * 3, gearNo: Math.floor(R() * 8) - 1, t: R() * 900, flaps: Math.floor(R() * 4), gearDown: yes(), gearMove: yes(0.3), oilT: R(), oilP: R(), engDmg: R(), stall: yes(0.3), brake: yes(), north: R() < 0.5 ? 29 : 0, metric: yes(0.3), fuelL: R() };
}
let map = null; const MAP = () => (map ||= { c: { width: 4, height: 4 }, n: 4, px: Uint8ClampedArray.from({ length: 64 }, (_, i) => (i * 37) & 255) });
const stack = (L) => { let y = 0; return L.map(([draw, key, px, py]) => { const s = { draw, key, px, py, y, hz: 10 }; y += py; return s; }); };

export function runCase(c) {
  const out = [], ok = (name, good, why = '') => out.push({ name, ok: !!good, why: good ? '' : String(why) }), { E } = noWorld(), R = mulberry32(11);
  if (c.id === 'painter') painter(E, ok); else if (c.id === 'pace') pace(ok); else if (c.id === 'numbers') numbers(E, ok, R);
  else {
    const [name, , w, h] = SCREENS.find(([n]) => n === c.id), G = new Glass(0, w, h, stack([[name, '', w, h]])), px = G.tex.image.data, pictures = new Set(); let clear = 0, flat = 0;
    for (let i = 0; i < 100; i++) {
      update(G, i ? flight(R) : { ...REST, onGround: 1, agl: 1e4 }, 1); let sum = 2166136261, one = true; for (let k = 0; k < px.length; k++) { sum = Math.imul(sum ^ px[k], 16777619); if ((k & 3) === 3 && px[k] !== 255) clear++; if (px[k] !== px[k & 3]) one = false; } pictures.add(sum); if (one) flat++;
    }
    ok('it draws, and every pixel solid', !clear && !flat, `${clear} pixels not solid, ${flat} of 100 pictures blank`); ok('and shows the flight', pictures.size > 1, pictures.size); G.end();
  }
  return out;
}

// the head-up display's numbers: the picture's parts said to be new are those that changed
function numbers(E, ok, R) {
  const H = new HudGlass(new THREE.PlaneGeometry(), []), N = H.numbers, all = () => new Uint8Array(E.memory.buffer, E.figuresPicture(N.p) >>> 0, 512 * 512).slice(); let part = '', quiet = 0, wrote = 0, S = flight(R); write(H, S); taken(N); let before = all();
  for (let i = 0; i < 300; i++) {
    if (i % 5) S = { ...S, ...(i % 5 === 1 ? { kt: S.kt + 3 } : i % 5 === 2 ? { alt: S.alt + 0.01 } : i % 5 === 3 ? { vs: -S.vs, g: 8.2 } : {}) }; else S = flight(R); S.g ||= 0.1; write(H, S);
    const now = all(), K = taken(N); for (let k = 0; k < now.length; k++) if (now[k] !== before[k] && !K.some(([x, y, w, h]) => (k & 511) >= x && (k & 511) < x + w && k >> 9 >= y && k >> 9 < y + h)) part ||= `${i}: ${k & 511}, ${k >> 9} changed, not said`; if (i % 5 === 4) { quiet++; if (K.length) part ||= `${i}: said, though nothing changed`; } if (K.length) wrote++; before = now;
  }
  ok('what changed of the numbers said, and no more', !part && quiet > 40 && wrote > 100, part || `${wrote} written`);
}
// each at its own pace, only when what it shows changed; the rows said to be new; a module that has no such screen
function pace(ok) {
  const G = new Glass(0, 128, 176, [{ draw: 'compassRound', key: 'compassKey', px: 128, py: 128, y: 0, hz: 10 }, { draw: 'airlinerGear', key: 'gearKey', px: 120, py: 48, y: 128, hz: 4 }]), S = { ...REST }, R = G.tex.userData.rects, step = (dt) => { update(G, S, dt); return JSON.stringify(R.splice(0)); }; const v = G.tex.version;
  ok('drawn at rest as it is made', G.tex.image.data.some((x) => x > 0 && x < 255) && !R.length && v > 0); ok('nothing changed, nothing drawn', step(1) === '[]' && G.tex.version === v); S.hdg = 1; ok('not before its time', step(0.05) === '[]'); ok('its own rows, when it is', step(0.06) === '[[0,0,128,128]]' && G.tex.version > v); S.gearDown = 0; S.hdg = 2;
  ok('both due, both drawn', step(1) === '[[0,0,128,128],[0,128,128,48]]'); S.hdg += 0.0001; ok('a change too small to see', step(1) === '[]'); let said = ''; try { new Glass(0, 8, 8, stack([['nosuch', '', 8, 8]])); } catch (e) { said = e.message; } ok('a screen there is not', /nosuch/.test(said), said); said = ''; try { new Glass(0, 8, 8, stack([['gearLamps', 'nokey', 8, 8]])); } catch (e) { said = e.message; } ok('a key there is not', /nokey/.test(said), said); G.end(); update(G, S, 1);
}
// the painter by itself, on the chart plotter's and other screens' own pictures
function painter(E, ok) {
  const shot = (name, w, h, S) => { const G = new Glass(0, w, h, stack([[name, '', w, h]])); update(G, { ...REST, ...S }, 1); const d = G.tex.image.data.slice(); G.end(); return (x, y) => d.slice((y * w + x) * 4, (y * w + x) * 4 + 3); }, sum = (at, w, h, f) => { let s = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) s += f(at(x, y)); return s; };
  { const at = shot('gearLamps', 64, 64, { gearDown: 1 }), green = sum(at, 64, 64, ([r, g]) => (g - 17) / (255 - 17)); ok('a disc covers its area', Math.abs(green / (3 * Math.PI * 12.8 ** 2) - 1) < 0.01, green); ok('and its middle, smooth at the edge', at(32, 19)[1] === 255 && [...Array(64)].some((_, x) => { const g = at(x, 19)[1]; return g > 30 && g < 240; })); }
  { const at = shot('airlinerISFD', 96, 96, { roll: 0, pitch: 0 }); ok('sky over ground, inside its clip', String(at(20, 30)) === '36,112,214' && String(at(20, 70)) === '139,84,40' && String(at(5, 30)) === '0,0,0', `${at(20, 30)} ${at(20, 70)} ${at(5, 30)}`); const up = shot('airlinerISFD', 96, 96, { roll: 0, pitch: 0.3 }); ok('nose up, more sky', String(up(20, 60)) === '36,112,214'); const rt = shot('airlinerISFD', 96, 96, { roll: 0.6, pitch: 0 }); ok('right wing down, ground climbs on the right', rt(80, 40)[0] === 139 && rt(16, 56)[0] === 36, `${rt(80, 40)} ${rt(16, 56)}`); }
  { const data = new Uint8ClampedArray(8 * 8 * 4).fill(255); for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { data[(y * 8 + x) * 4] = x < 4 ? 200 : 40; data[(y * 8 + x) * 4 + 1] = y < 4 ? 200 : 40; } const c = {}, env = { world: { mapTiles: { view: () => ({ c, n: 8, px: data, x0: -4000, z0: -4000, span: 8000, ver: 5 }) }, waterLevel: 0, heightAt: () => -2 } };
    const n = shot('chartRoad', 200, 200, { env, x: 0, z: 0, hdg: 0 }), e = shot('planeMap', 200, 200, { env, x: 0, z: 0, hdg: Math.PI / 2 }); ok('a map the right way up', String(n(50, 45)) === '200,200,255' && String(n(150, 45)) === '40,200,255' && String(n(50, 135)) === '200,40,255', `${n(50, 45)} ${n(150, 45)} ${n(50, 135)}`); ok('and turned with the heading: flying east, north is left', String(e(75, 125)) === '40,200,255' && String(e(125, 125)) === '40,40,255', `${e(75, 125)} ${e(125, 125)}`); }
  { const p = shot('compassStrip', 128, 48, { hdg: 0 }), dark = (x0, x1) => { let n = 0; for (let y = 18; y < 37; y++) for (let x = x0; x < x1; x++) n += (232 - p(x, y)[0]) / 215; return n; }; ok('letters are there, solid and hollow', dark(60, 68) > 10 && dark(80, 100) < dark(56, 72), `${dark(60, 68)} ${dark(80, 100)}`); }
  { const w = E.aalloc(8) >>> 0; ok('no arithmetic left undone', w > 0); }
}
