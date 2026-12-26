// The towns outside a city, the page's side of kern/placeTowns.h, where a place's mapped buildings and piers are built and drawn: those round the start with the World, then a chunk when the camera comes
// within reach of it or something runs into it. Here: a building's entry, what destruction.js and the walls know it by (solidsK.js), made when something first touches it, and its own boxes.
import * as THREE from 'three';
import { WorldK } from './worldK.js';
import { SolidsK } from './solidsK.js';
import { HomesK } from './homesK.js';
import { FACADE_CUT } from './cityShared.js';
import { footBoxes, fitBox, fillBare, lazyParts, Refiner, SETBACK, WORK, workSince } from './setback.js';
import { VERGE } from './roadgrade.js';
import { colsOf } from './netCols.js';
import { across, putIn } from './kernMod.js';
import { mulberry32 } from './noise.js';
import { textAt } from './placeK.js';

const REC = 40, [KEEP, WHOLE] = [1, 2]; // (numbers a building's record has; kern/placeTowns.h TOWN_*)
const GLASS = 1, THROUGH = 2, IRR = 4, WET = 8, CHALET = 16, STONES = 32, TAGGED = 64, PORCH = 128, STEEPLE = 256; // (kern/village.h RF_*)
const WALL0 = [0.686, 0.631, 0.552], ROOF0 = [0.144, 0.127, 0.117]; // (what one with no wall or no roof of its own is taken to be made of)
// a building's own random sequence, seeded from where its middle is (to half a metre); kern/village.h rngOf
export const buildingRng = (seed, x, z) => mulberry32((Math.imul(Math.round(x * 2), 73856093) ^ Math.imul(Math.round(z * 2), 19349663) ^ Math.imul(seed, 83492791)) >>> 0);

// the streets the buildings stand back from, worked out in the module from the network's columns (kern/village.h vlStreets): how many pieces
export function streetsIn(E, net) {
  if (!net?.roads?.length) return E.vlStreets(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, SETBACK); const C = colsOf(net), sets = C.props || net.roads, { R, P, K } = C, pi = C.pi || Int32Array.from(net.roads, C.props ? (r) => C.props.indexOf(r._p) : (r, k) => k); E.areset();
  const at = (f, n) => (K ? across(E, K.E, K.at[f], n * C[f].BYTES_PER_ELEMENT) : putIn(E, C[f], E.aalloc)), cols = [['start', R + 1], ['x', P], ['y', P], ['z', P], ['pf', P], ['any', R], ['jStart', R + 1], ['jj', C.jj.length]].map(([f, n]) => at(f, n));
  const own = K ? at('pi', R) : putIn(E, pi, E.aalloc), half = putIn(E, Float64Array.from(sets, (p) => (p.kind === 'rail' || p.minor ? -1 : p.width / 2 + VERGE)), E.aalloc), how = putIn(E, Uint8Array.from(sets, (p) => (p.closed ? 1 : 0)), E.aalloc);
  return E.vlStreets(R, ...cols, own, half, how, SETBACK);
}
// how the next World's are made (tools, tests): each chunk's vertices kept as they were written too (Villages.raw); no wall cut into plain pieces (cityShared.js FACADE_CUT)
export const townsHow = () => (Villages.raw ? KEEP : 0) | (FACADE_CUT.on ? 0 : WHOLE);
// a chunk built: { x, z: its middle, r: round it }. flag: a run of its vertices damaged (destruction.js setFlag)
class Built {
  constructor(V, id) { this.V = V; this.id = id; this.geo = this; [this.x, this.z, this.r] = new Float64Array(V.E.memory.buffer, V.E.vlPlace(V.v, id) >>> 0, 3); }
  flag(first, n, val) { const { V } = this; if (V.v && V.homes.live) V.E.vlFlag(V.v, this.id, first, n, val); return true; }
}
export class Villages extends SolidsK {
  static raw = false; // (tests: each chunk's vertices as they were written too, as a geometry)
  // the towns the World's build has made; those of the tools' own roads are made here
  constructor(W) {
    const { E } = WorldK.of(W); let v = E.vlTowns(0) >>> 0; if (!v) { streetsIn(E, W.net); v = E.vlTowns(1) >>> 0; if (textAt(E, E.plWhy())) throw new Error(textAt(E, E.plWhy())); } const [S, H] = new Float64Array(E.memory.buffer, E.vlParts(v) >>> 0, 2);
    super({ E, p: S }); this.v = v; this.W = W; this.homes = HomesK.at(E, H); this.kern = W.kern; this.of = []; this.footStats = { n: 0, irr: 0, boxes: 0, max: 0, ms: 0, lazy: 0, load: 0 }; this.refiner = new Refiner();
  }
  free() { this.homes.free(); if (this.v) { this.E.vlEnd(this.v); this.v = this.p = 0; } super.free(); }
  get parts() { const { E } = this, [, , n, at, open, ms, ...load] = new Float64Array(E.memory.buffer, E.vlParts(this.v) >>> 0, 10); return { built: Array.from(new Int32Array(E.memory.buffer, at, n)), open, ms, load }; }
  chunk(id) { let o = this.of[id]; if (!o) { o = this.of[id] = new Built(this, id); this.rawOf(o); } return o; }
  // those built with anything in them, in the order they were (tools, tests); m: as they were written, where that is kept
  get built() { return this.parts.built.map((id) => this.chunk(id)); }
  get stats() { const s = new Int32Array(this.E.memory.buffer, this.E.vlStats(this.v) >>> 0, 16); return { n: s[0], roof: [...s.subarray(1, 7)], tiered: s[7], balcony: s[8], porch: s[9], walk: s[10], steeple: s[11], cut: s[12], dropped: s[13], through: s[14], flat: s[15] }; }
  get work() { const w = new Float64Array(this.E.memory.buffer, this.E.vlWork() >>> 0, 4); return { index: w[0], tests: w[1], cells: w[2], verts: w[3] }; }
  // ---- building
  // the chunks within r, up to ms of work (nearest first): whether there's more
  step(x, z, r, ms = Infinity) { const more = this.v ? this.E.vlStep(this.v, x, z, r, ms) : 0; if (more < 0) throw new Error('facade programs: table full'); return more > 0; }
  wants(x, z, r) { return !!this.v && !!this.E.vlWants(this.v, x, z, r); }
  // all that could stand within r of (x, z), now: something is there
  need(x, z, r) { if (this.v) this.E.vlNeed(this.v, x, z, r); }
  all() { this.step(0, 0, 1e9); }
  // ---- what's solid
  entry(k) {
    let e = this.at[k]; if (e) return e; const { E } = this, at = (E.vlRecs(this.v) >>> 0) + k * REC * 4, f = new Float32Array(E.memory.buffer, at, REC), n = new Int32Array(E.memory.buffer, at, REC), box = (o) => ({ x: f[o], z: f[o + 1], ux: f[o + 2], uz: f[o + 3], hl: f[o + 4], hw: f[o + 5] }), F = n[32], ring = new Float64Array(E.memory.buffer, E.vlRing(this.v, k) >>> 0, n[22] * 2 + 2);
    e = this.at[k] = [f[0], f[1], f[2], f[3], f[4]]; e.solid = true; e.of = this; e.k = k; e.fp = Array.from({ length: n[22] }, (_, i) => [ring[i * 2], ring[i * 2 + 1]]); if (F & THROUGH) e.through = true; e.dk = 'r' + n[24]; e.rng = [[this.chunk(n[23]), n[19], n[20]]]; e.ob = box(5); e.src = n[24];
    if (F & IRR) boxesOf(this, e, ring[n[22] * 2], ring[n[22] * 2 + 1], !(F & THROUGH), [box(13)]);
    e.look = { cell: n[31], wall: f[25] < 0 ? WALL0 : [f[25], f[26], f[27]], roof: f[28] < 0 ? ROOF0 : [f[28], f[29], f[30]], glass: !!(F & GLASS) };
    Object.assign(e, { wet: !!(F & WET), kind: n[33], roof: n[34], rect: f[35], walls: f[36], chalet: !!(F & CHALET), pitch: f[37], rise: f[38], ridge: [f[11], f[12]], overMax: f[39], stones: !!(F & STONES), tagged: !!(F & TAGGED), porch: !!(F & PORCH), steeple: !!(F & STEEPLE) }); return this.live(e); // (what it was built as: tools/test/bldcheck.js)
  }
  // a baked layout chunk's surface came in: the buildings on it moved up or down onto it
  relayout(b) {
    if (!this.v) return; const { E } = this, n = E.vlRelay(this.v, b.x0, b.z0, b.x1, b.z1); if (!n) return; const ks = new Int32Array(E.memory.buffer, E.vlOut(this.v) >>> 0, n), dy = new Float32Array(E.memory.buffer, E.vlDy(this.v) >>> 0, n), R = new Int32Array(E.memory.buffer, E.vlRecs(this.v) >>> 0, E.vlCount(this.v, 0) * REC), D = this.W.destruct;
    for (let i = 0; i < n; i++) { const k = ks[i], o = k * REC, e = this.at[k], P = this.of[R[o + 23]]?.attributes?.position.array; if (P) for (let v = R[o + 19]; v < R[o + 19] + R[o + 20]; v++) P[v * 3 + 1] += dy[i]; if (e) { e[1] += dy[i]; const B = D?.states.get(e.dk); if (B) D.shift(B, dy[i]); } }
  }
  rawOf(o) {
    const { E } = this, p = E.vlRaw(this.v, o.id) >>> 0; if (!p) return; const u = new Uint32Array(E.memory.buffer, p, 20), [pos, uv, nor, col, atl, idx, n, , ni] = u, of = (T, p, k) => new T(E.memory.buffer, p, k).slice(), run = (k) => of(Uint32Array, u[k], u[k + 1]), g = new THREE.BufferGeometry(), A = (name, a, w, norm) => g.setAttribute(name, new THREE.BufferAttribute(a, w, norm));
    A('position', of(Float32Array, pos, n * 3), 3); A('normal', of(Int8Array, nor, n * 3), 3, true); A('uv', of(Float32Array, uv, n * 2), 2); A('color', of(Uint8Array, col, n * 3), 3, true); A('atl', of(Uint8Array, atl, n * 4), 4); A('dmg', new Uint8Array(n), 1); g.setIndex(new THREE.BufferAttribute(of(Uint32Array, idx, ni), 1)); g.userData.lv = { near: run(10), far: run(13) }; g.userData.sh = run(16);
    o.attributes = g.attributes; o.index = g.index; o.userData = g.userData; o.m = { geometry: g, position: new THREE.Vector3() };
  }
}
// an irregular building's boxes (setback.js footBoxes), each kept off the roads (fitBox) unless a road runs through it, worked out when something
// first asks for them
function boxesOf(S, e, ux, uz, fit, fallback) {
  lazyParts(e, () => {
    const FS = S.footStats, t0 = performance.now(), w0 = { ...WORK }, B = footBoxes(e.fp, [], ux, uz), roads = S.roads, dt = performance.now() - t0; FS.irr++; if (B) { FS.boxes += B.length; FS.max = Math.max(FS.max, B.length); } FS.ms += dt; if (dt > FS.lazy) FS.lazy = dt;
    const w = workSince(w0); if (w.cells + w.verts > (FS.lazyWork?.cells ?? 0) + (FS.lazyWork?.verts ?? 0)) FS.lazyWork = { ...w, walls: e.fp.length, boxes: B?.length ?? 0 }; // (the most work any one took: tools/test/setbacks.js)
    // (a huge one under FOOT.retry covered: these for now, then cut into squares a piece at a time, refiner)
    if (B?.refine) S.refiner.add(e.fp, [], ux, uz, (T) => { if (S.W.destruct?.states.has(e.dk)) return; e.parts = fit ? T.map((f) => fitBox(roads, f)) : T; S.give(e); FS.boxes += T.length; FS.max = Math.max(FS.max, T.length); });
    return B ? (fit ? fillBare(e.fp, [], ux, uz, B, (f) => fitBox(roads, f)) : B) : fallback;
  });
}
