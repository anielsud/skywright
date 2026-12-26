// The cockpit's live displays as the page ran them before kern/displays.h (liveDisplays.js Signals and updateLive, liveGlass.js Glass.update and about, liveHud.js's hook): the reference for
// tools/test/displaysk.js and roundk.js. Each works on a vehicle's own glasses and head-up displays, as it did.
import * as THREE from 'three';
import { MOTORS } from '../../../src/motorSound.js';
import { noWorld } from '../../../src/worldK.js';
import { KeptK } from '../../../src/keptK.js';
import { feltIn } from '../../../src/aboard.js';
import { lent } from '../../../src/flightK.js';
import { putIn } from '../../../src/kernMod.js';
import { put } from '../../../src/worksK.js';
import { SOLO } from '../../../src/solo.js';
import { REST, dialNames, dialsIn } from '../../../src/liveDisplays.js';

export class Signals {
  constructor(ac, K = noWorld()) {
    const { E } = K, S = (this.S = new KeptK(K, E.cpSize())), rest = Object.values(REST); this.env = null; const N = (this.names = dialNames(E)); N.forEach((k, i) => Object.defineProperty(this, k, { get() { return this.S.view(N.length)[i]; } }));
    E.areset(); E.cpBegin(S.p, putIn(E, Float64Array.from(rest), E.aalloc), rest.length); this.kinds = Int8Array.from(ac.parts.filter((p) => p.engine), (p) => MOTORS.indexOf(p.engine.sound));
  }
  step(ac, ctx, dt) {
    this.env = ctx; const W = ctx.world, { E, K, p } = W ? this.S.in(W) : this.S, f = feltIn(ac); E.areset(); const kinds = putIn(E, this.kinds, E.aalloc);
    lent(ac, K, (d, n) => E.cpFrame(p, d, n, kinds, dt, f ? f.x : 0, f ? f.y : 1, f ? f.z : 0, ctx.wheelV ?? NaN, W?.loc?.north || 0, (ctx.stallWarn !== false ? 1 : 0) | (ctx.metric ? 2 : 0) | (W ? 4 : 0) | (f ? 8 : 0))); return this;
  }
  lies(E) { return E.memory.buffer === this.S.E.memory.buffer ? this.S.p : 0; }
}
const LOOKS_DOWN = new Set(['fighterMap', 'airlinerND', 'chartBoat', 'chartRoad', 'boatRadar', 'planeMap']), LOOKS_ROUND = new Set(['fighterRadar', 'fighterMap', 'airlinerND', 'boatRadar']); // (those that show the ground, and who's about)
const letters = new TextEncoder(), hue = new THREE.Color();
export function about(env) {
  const D = [], N = [], tr = env?.traffic, one = (p, kind, ground = 0, col = 0, name = '') => { const b = letters.encode(name); D.push(p.x, p.y, p.z, kind, ground, col, N.length, b.length); N.push(...b); };
  if (tr?.pattern) one(tr.pattern.pos, 0); if (tr?.heli) one(tr.heli.pos, 1);
  for (const p of env?.net?.players?.values?.() || []) { const a = p.remote?.ac; if (a && !a.dead) one(a.x, 2, a.isCar || a.isBoat || a.onGround ? 1 : 0, hue.set(p.color || '#ffd23a').getHex(), p.name || 'Player'); }
  return { D, N };
}
const lie = (E, S) => S.lies?.(E) || dialsIn(E, S);
// a panel's screens due (S: a Signals, or numbers named as REST's, with env: what its screens look at), a frame on
export function update(G, S, dt, rate = 1) {
  const { E, own } = G; if (!own.p) return; const has = (L) => G.screens.some((s) => L.has(s.draw)); E.areset(); const env = S.env, W = env?.world, V = has(LOOKS_DOWN) && W?.mapTiles?.view?.(S.x, S.z), map = V ? put(E, Uint8Array.from(V.px)) : 0, who = has(LOOKS_ROUND) ? about(env) : { D: [], N: [] }, a = E.aalloc(56) >>> 0, deep = G.screens.some((s) => s.draw === 'chartBoat') && W ? W.waterLevel - W.heightAt(S.x, S.z) : NaN;
  const dials = lie(E, S), D = put(E, Float64Array.from(who.D)), N = put(E, Uint8Array.from(who.N)), out = E.aalloc(G.screens.length * 4 + 4) >>> 0, B = E.memory.buffer; new Int32Array(B, a, 3).set([map, V ? V.n : 0, who.D.length / 8]); new Float64Array(B, a + 16, 4).set([V ? V.x0 : 0, V ? V.z0 : 0, V ? V.span : 0, deep]); new Uint32Array(B, a + 48, 2).set([D, N]);
  const n = E.panesStep(own.p, dials, a, dt, rate, out); if (!n) return; const { width } = G.tex.image; for (const k of new Int32Array(E.memory.buffer, out, n)) { const s = G.screens[k]; G.tex.userData.rects.push([0, s.y, width, s.py]); } G.tex.needsUpdate = true;
}
// a head-up display's numbers written; the display, a frame on
export function write(g, S) { const { E, p } = g.numbers; E.areset(); E.figuresStep(p, lie(E, S), E.aalloc(48)); }
// what of a head-up display's numbers is new since this was last asked (as the renderer takes it, kern/hud.h): [x, y, wide, high] each
export function taken({ E, p }) { const I = new Int32Array(E.memory.buffer, E.figuresNews(p) >>> 0, 12), L = [0, 4, 8].map((k) => [...I.subarray(k, k + 4)]).filter((r) => r[2]); I.fill(0); return L; }
const T = new WeakMap(); export function look(g, S, dt) { const q = g.says; q[0] = S.north || 0; q[1] = S.fpmAz; q[2] = S.fpmEl; q[3] = S.gearDown && S.gearMove === 0 && S.hasRetract ? 1 : 0; let t = (T.get(g) ?? 1e9) + dt; if (t >= 1 / 10) { t = 0; write(g, S); } T.set(g, t); }
// a vehicle's, B: what is drawn of it (Built). ctx: { dt, cockpit, world, wheelV, stallWarn, metric, traffic, net, rate }
export class Shown {
  constructor(ac, B) { this.S = new Signals(ac); this.B = B; }
  update(ac, ctx) {
    if (!ctx.cockpit || !ac || ac.dead || !this.B.hasLive) return; const dt = Math.min(0.1, Math.max(0, ctx.dt || 0)), { S, B } = this; S.step(ac, ctx, dt); B.shop.live(B.V, Float64Array.from(Object.keys(REST), (k) => S[k]), dt);
    for (const g of B.panels) update(g, S, dt, ctx.rate ?? 1); for (const q of B.solos) if (q.what === SOLO.HUD) look(q.mesh, S, dt);
  }
  end() { this.S.S.end(); }
}
// all of it as it is now: what its glasses and head-up displays show, and which parts were said to be new since this was last asked
export function shown(B, whole = true) {
  const huds = B.solos.filter((q) => q.what === SOLO.HUD).map((q) => q.mesh), sum = (A) => { let h = 2166136261; const n = A.length >> 2, w = new Uint32Array(A.buffer, A.byteOffset, n); for (let i = 0; i < n; i++) h = Math.imul(h ^ w[i], 16777619); return h >>> 0; }, out = { rects: B.panels.map((g) => JSON.stringify(g.tex.userData.rects.splice(0))), news: huds.map((h) => JSON.stringify(taken(h.numbers))), says: huds.flatMap((h) => [...h.says]) };
  if (whole) { out.pictures = B.panels.map((g) => sum(g.tex.image.data)); out.numbers = huds.map((h) => { const { E, p } = h.numbers; return sum(new Uint8Array(E.memory.buffer, E.figuresPicture(p) >>> 0, 512 * 512)); }); out.needles = needles(B); } return out;
}
// (each panel's needles as they lie: the works' own list of what is live)
function needles(B) { const S = B.shop, N = S.see(B.V, 0), I = new Int32Array(N.b), H = S.see(B.V, 1), U = new Uint32Array(H.b); return B.solos.filter((q) => q.what === SOLO.LIVE).map((q) => { const s = (I[(q.node * N.z) / 4 + 55] * H.z) / 4; return Array.from(new Float32Array(S.E.memory.buffer, U[s], U[s + 9] * 3)); }); }
