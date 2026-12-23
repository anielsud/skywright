// The towns outside a city, the page's side of kern/village.h: a place's mapped buildings and piers, a chunk made when the camera comes
// within reach of it or something first asks what's solid there (need). What's solid is kept as the city's is (solidsK.js: near, walls,
// hit, any); a building's entry, what destruction.js and the walls know it by, is made when something first touches it. A chunk's
// pieces are what src/gfx/layers/towns.js uploads: it lets go of all but the positions (moved when a layout chunk comes in: relayout).
import * as THREE from 'three';
import { WorldK } from './worldK.js';
import { SolidsK } from './solidsK.js';
import { FACADES, facade, NCELL } from './facades.js';
import { facRow, facOpts } from './cityKern.js';
import { footBoxes, fitBox, fillBare, inParts, lazyParts, Refiner, WORK, workSince } from './setback.js';
import { inAirport, KEEP_BUILDING } from './airportGround.js';
import { onMarina } from './marina.js';
import { mulberry32 } from './noise.js';

const REC = 40, SOME = 16; // (numbers a building's record has; buildings a go, between looks at the clock)
const GLASS = 1, THROUGH = 2, IRR = 4, WET = 8, CHALET = 16, STONES = 32, TAGGED = 64, PORCH = 128, STEEPLE = 256; // (kern/village.h RF_*)
const SIDE = 100; // m: how far from its chunk's square a building may reach
const flatKey = (i, j) => (i + 32768) * 65536 + (j + 32768), WALL0 = [0.686, 0.631, 0.552], ROOF0 = [0.144, 0.127, 0.117]; // (what one with no wall or no roof of its own is taken to be made of)
// a building's own random sequence, seeded from where its middle is (to half a metre); kern/village.h rngOf
export const buildingRng = (seed, x, z) => mulberry32((Math.imul(Math.round(x * 2), 73856093) ^ Math.imul(Math.round(z * 2), 19349663) ^ Math.imul(seed, 83492791)) >>> 0);

// a chunk built: { x, z: its middle, r: round it, subs: its pieces }. flag: a run of its vertices damaged (destruction.js setFlag); dirty: what the layer hasn't sent
class Built {
  constructor(id) { this.id = id; this.subs = []; this.dirty = []; this.x = this.z = this.r = 0; this.geo = this; }
  flag(first, n, val) { this.dirty.push({ first, n, val }); return true; }
  shift(first, n, dy) { const d = Math.round(dy * 16); for (const s of this.subs) { const a = Math.max(first, s.vs), b = Math.min(first + n, s.vs + s.nv); for (let v = a; v < b; v++) s.pos[(v - s.vs) * 4 + 1] += d; } if (this.attributes) { const P = this.attributes.position.array; for (let v = first; v < first + n; v++) P[v * 3 + 1] += dy; } this.dirty.push({ first, n, val: -1 }); }
}
export class Villages extends SolidsK {
  static raw = false; // (tests: each chunk's vertices as they were written too, as a geometry)
  // list, piers: osm.json's; roads: setback.js roadIndex; o: { chunkM, minA (m2: smaller ones left out), seed, style, det, whole }
  constructor(W, list, piers, roads, o) {
    super({ E: WorldK.of(W).E }); this.W = W; this.kern = W.kern; this.roads = roads; this.M = o.chunkM; this.built = []; this.todo = new Map(); this.cur = null; this.nf = -1; this.recAt = 0; const { E } = this;
    this.footStats = { n: 0, irr: 0, boxes: 0, max: 0, ms: 0, lazy: 0, load: 0 }; this.refiner = new Refiner(); this.ms = 0;
    const nB = list.length, put = (A) => { const p = E.halloc(A.byteLength + 8) >>> 0; new A.constructor(E.memory.buffer, p, A.length).set(A); return p; }; let np = 0; for (const b of list) np += b[6].length;
    const H = new Int16Array(nB * 6), S = new Uint32Array(nB + 1), P = new Int32Array(np); let q = 0; list.forEach((b, i) => { for (let k = 0; k < 6; k++) H[i * 6 + k] = Math.round(b[k] * 100); const f = b[6]; for (let k = 0; k < f.length; k++) P[q++] = Math.round(f[k] * 10); S[i + 1] = q >> 1; }); // (the bake's numbers: tenths of a metre)
    const pr = [], wide = [], pp = []; for (const [area, width, f] of piers) { let on = f.length < 4; for (let k = 0; k < f.length && !on; k += 2) on = inAirport(f[k], f[k + 1], KEEP_BUILDING); if (on) continue; pr.push(area ? 1 : 0, pp.length / 2, f.length / 2); wide.push(width); for (const v of f) pp.push(v); }
    const segs = new Float64Array(roads.segs.length * 10); roads.segs.forEach((s, i) => segs.set(s, i * 10)); const tmp = [put(Float64Array.of(this.M, W.waterLevel, o.minA, o.seed, ...o.lodges.flat())), put(Int32Array.of(o.style, W.qName === 'low' ? 1 : 0, o.det ? 1 : 0, o.lodges.length, wide.length, o.whole ? 1 : 0)), put(Int32Array.from(pr)), put(Float64Array.from(wide))];
    this.segs = put(segs); this.v = E.vlNew(put(H), put(S), put(P), nB, tmp[0], tmp[1], this.segs, roads.segs.length, roads.set ?? 0, tmp[2], tmp[3], put(Float64Array.from(pp)), this.p) >>> 0; tmp.forEach((p) => E.hfree(p));
    // (left out: what stands on the game's own airport or on the marina's patch)
    const nS = E.vlSpans(this.v), mid = new Float64Array(E.memory.buffer, E.vlMid(this.v) >>> 0, (nB + nS) * 2), off = new Uint8Array(E.memory.buffer, E.vlOff(this.v) >>> 0, nB + nS), m = W.marinaSite;
    for (let i = 0; i < nB; i++) { if (off[i]) continue; const x = mid[i * 2], z = mid[i * 2 + 1]; if (inAirport(x, z, KEEP_BUILDING)) off[i] = 1; else if (m && Math.abs(x - m.x) < 1000 && Math.abs(z - m.z) < 1000) { const f = list[i][6], R = []; for (let k = 0; k < f.length; k += 2) R.push([f[k], f[k + 1]]); if (onMarina(W, R)) off[i] = 1; } }
    const n = E.vlSort(this.v); E.vlWanted(this.v, 0, 0, 1e9); const ids = new Int32Array(E.memory.buffer, E.vlOut(this.v) >>> 0, n), at = E.vlBlocks(this.v) >>> 0, B = new Int32Array(E.memory.buffer, at, n * 5); for (const c of ids) this.todo.set(flatKey(B[c * 5], B[c * 5 + 1]), c);
  }
  free() { if (this.v) { this.E.vlFree(this.v); this.E.hfree(this.segs); this.v = 0; } super.free(); }
  get stats() { const s = new Int32Array(this.E.memory.buffer, this.E.vlStats(this.v) >>> 0, 16); return { n: s[0], roof: [...s.subarray(1, 7)], tiered: s[7], balcony: s[8], porch: s[9], walk: s[10], steeple: s[11], cut: s[12], dropped: s[13], through: s[14], flat: s[15] }; }
  get work() { const w = new Float64Array(this.E.memory.buffer, this.E.vlWork() >>> 0, 4); return { index: w[0], tests: w[1], cells: w[2], verts: w[3] }; }
  // ---- building
  // the facade programs the page has, in; those a go made, out, under the same ids
  programs(out) {
    const { E } = this; if (!out) { if (this.nf === FACADES.count) return; const L = FACADES.list(), D = new Float64Array(E.memory.buffer, E.vlFacades(L.length) >>> 0, L.length * 16); L.forEach((o, i) => facRow(o, D, i * 16)); E.vlFacades(-1); this.nf = L.length; return; }
    const n = E.vlFacadeN(); if (n === this.nf) return; if (n < 0) throw new Error('facade programs: table full'); const D = Float64Array.from(new Float64Array(E.memory.buffer, E.vlFacades(n) >>> 0, n * 16).subarray(this.nf * 16)); for (const o of facOpts(D)) if (facade(o) !== NCELL + this.nf++) throw new Error('village: a facade program out of step');
  }
  // some of the chunk being made: 1 done
  some() {
    const { E, cur } = this; if (cur.left) { this.programs(false); cur.left = E.vlRun(this.v, SOME); this.programs(true); if (!cur.left && Villages.raw) this.keepRaw(cur.o); return 0; }
    const p = E.vlPack(this.v) >>> 0; if (p) { cur.o.subs.push(pieceOf(E.memory.buffer, p)); return 0; }
    const o = cur.o, b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; this.cur = null; for (const s of o.subs) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], s.box[k]); b[k + 3] = Math.max(b[k + 3], s.box[k + 3]); }
    if (o.subs.length) { o.x = (b[0] + b[3]) / 2; o.z = (b[2] + b[5]) / 2; o.r = Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2; this.built.push(o); }
    const LY = this.W.layout?.active; if (LY?.size) for (const c of [...LY.values()]) { const L = c.L, S = this.M / 2 + 300; if (Math.abs(L.x0 + L.size / 2 - o.x) < S + L.size && Math.abs(L.z0 + L.size / 2 - o.z) < S + L.size) this.relayout({ x0: L.x0, z0: L.z0, x1: L.x0 + L.size, z1: L.z0 + L.size }); } // (chunks of the layout already in under it)
    return 1;
  }
  begin(c) { for (const [k, id] of this.todo) if (id === c) { this.todo.delete(k); break; } this.E.vlBegin(this.v, c); this.of ||= []; this.cur = { left: 1, o: (this.of[c] = new Built(c)) }; }
  finish() { const t = performance.now(); while (this.cur && !this.some()); this.ms += performance.now() - t; }
  wanted(x, z, r) { const n = this.todo.size && this.v ? this.E.vlWanted(this.v, x, z, r) : 0; return n ? new Int32Array(this.E.memory.buffer, this.E.vlOut(this.v) >>> 0, n) : []; } // (nearest first)
  // the chunks within r, up to ms of work (nearest first): whether there's more
  step(x, z, r, ms = Infinity) {
    if (!this.v) return false; const t = performance.now(); let L = null, k = 0; for (;;) { if (!this.cur) { L ||= Array.from(this.wanted(x, z, r)); if (k >= L.length) { this.ms += performance.now() - t; if (!this.todo.size && this.v) this.E.vlRest(this.v); return false; } this.begin(L[k++]); } this.some(); if (performance.now() - t >= ms) { this.ms += performance.now() - t; return true; } }
  }
  // all that could stand within r of (x, z), now: something is there
  need(x, z, r) {
    if (!this.v || (!this.todo.size && !this.cur)) return; r += SIDE; const M = this.M, i1 = Math.floor((x + r) / M), j1 = Math.floor((z + r) / M);
    for (let i = Math.floor((x - r) / M); i <= i1; i++) for (let j = Math.floor((z - r) / M); j <= j1; j++) { const c = this.todo.get(flatKey(i, j)); if (c !== undefined) { this.finish(); this.begin(c); this.finish(); } } if (this.cur) this.finish();
  }
  all() { this.step(0, 0, 1e9); }
  // ---- what's solid
  hit(p) { this.need(p.x, p.z, 0); return super.hit(p, inParts); }
  near(x, z, r) { this.need(x, z, r); return super.near(x, z, r); }
  walls(x, z, r) { this.need(x, z, r); return super.walls(x, z, r); }
  entry(k) {
    let e = this.at[k]; if (e) return e; const { E } = this, at = (E.vlRecs(this.v) >>> 0) + k * REC * 4, f = new Float32Array(E.memory.buffer, at, REC), n = new Int32Array(E.memory.buffer, at, REC), box = (o) => ({ x: f[o], z: f[o + 1], ux: f[o + 2], uz: f[o + 3], hl: f[o + 4], hw: f[o + 5] }), F = n[32], ring = new Float64Array(E.memory.buffer, E.vlRing(this.v, k) >>> 0, n[22] * 2 + 2);
    e = this.at[k] = [f[0], f[1], f[2], f[3], f[4]]; e.solid = true; e.of = this; e.k = k; e.fp = Array.from({ length: n[22] }, (_, i) => [ring[i * 2], ring[i * 2 + 1]]); if (F & THROUGH) e.through = true; e.dk = 'r' + n[24]; e.rng = [[this.of[n[23]], n[19], n[20]]]; e.ob = box(5); e.src = n[24];
    if (F & IRR) boxesOf(this, e, ring[n[22] * 2], ring[n[22] * 2 + 1], !(F & THROUGH), [box(13)]);
    e.look = { cell: n[31], wall: f[25] < 0 ? WALL0 : [f[25], f[26], f[27]], roof: f[28] < 0 ? ROOF0 : [f[28], f[29], f[30]], glass: !!(F & GLASS) };
    Object.assign(e, { wet: !!(F & WET), kind: n[33], roof: n[34], rect: f[35], walls: f[36], chalet: !!(F & CHALET), pitch: f[37], rise: f[38], ridge: [f[11], f[12]], overMax: f[39], stones: !!(F & STONES), tagged: !!(F & TAGGED), porch: !!(F & PORCH), steeple: !!(F & STEEPLE) }); return e; // (what it was built as: tools/test/bldcheck.js)
  }
  // a baked layout chunk's surface came in: the buildings on it moved up or down onto it
  relayout(b) {
    if (!this.v) return; this.finish(); const { E } = this, n = E.vlSettle(this.v, b.x0, b.z0, b.x1, b.z1); if (!n) return; const ks = new Int32Array(E.memory.buffer, E.vlOut(this.v) >>> 0, n), dy = new Float32Array(E.memory.buffer, E.vlDy(this.v) >>> 0, n), R = new Int32Array(E.memory.buffer, E.vlRecs(this.v) >>> 0, E.vlCount(this.v, 0) * REC), D = this.W.destruct;
    for (let i = 0; i < n; i++) { const k = ks[i], o = k * REC, e = this.at[k]; this.of[R[o + 23]].shift(R[o + 19], R[o + 20], dy[i]); if (e) { e[1] += dy[i]; const B = D?.states.get(e.dk); if (B) D.shift(B, dy[i]); } }
  }
  keepRaw(o) {
    const { E } = this, u = new Uint32Array(E.memory.buffer, E.vlMesh(this.v) >>> 0, 20), [pos, uv, nor, col, atl, idx, n, , ni] = u, of = (T, p, k) => new T(E.memory.buffer, p, k).slice(), run = (k) => of(Uint32Array, u[k], u[k + 1]), g = new THREE.BufferGeometry(), A = (name, a, w, norm) => g.setAttribute(name, new THREE.BufferAttribute(a, w, norm));
    if (!n) return; A('position', of(Float32Array, pos, n * 3), 3); A('normal', of(Int8Array, nor, n * 3), 3, true); A('uv', of(Float32Array, uv, n * 2), 2); A('color', of(Uint8Array, col, n * 3), 3, true); A('atl', of(Uint8Array, atl, n * 4), 4); A('dmg', new Uint8Array(n), 1); g.setIndex(new THREE.BufferAttribute(of(Uint32Array, idx, ni), 1)); g.userData.lv = { near: run(10), far: run(13) }; g.userData.sh = run(16);
    o.attributes = g.attributes; o.index = g.index; o.userData = g.userData; o.m = { geometry: g, position: new THREE.Vector3() };
  }
}
// a piece (kern/village.h Piece): bufs: the core's vertex buffers but the damage (towns.js), ix: its triangles; parts: [what's drawn whole, what's cut out], each tile's run at each level
function pieceOf(buf, p) {
  const q = new Uint32Array(buf, p, 14), d = new Float64Array(buf, p + 56, 9), [pos, tan, uv, ix, col, atl, at, vs, nv, ni, nMain, n0, n1, lv] = q, of = (T, a, n) => new T(buf, a, n).slice(), D = new Float64Array(buf, at, (n0 + n1) * 9), parts = [[], []];
  for (let k = 0; k < n0 + n1; k++) parts[k < n0 ? 0 : 1].push({ offset: D[k * 9], count: D[k * 9 + 1], level: D[k * 9 + 2], box: Array.from(D.subarray(k * 9 + 3, k * 9 + 9)) }); const P = of(Int16Array, pos, nv * 4);
  return { vs, nv, pos: P, bufs: [P, of(Int8Array, tan, nv * 4), of(Uint16Array, uv, nv * 2), of(Uint8Array, col, nv * 4), of(Uint8Array, atl, nv * 4)], ix: of(Uint16Array, ix, ni), nMain, nCut: ni - nMain, lv: !!lv, parts, box: Array.from(d.subarray(0, 6)), c: Array.from(d.subarray(6, 9)) };
}
// an irregular building's boxes (setback.js footBoxes), each kept off the roads (fitBox) unless a road runs through it, worked out when something
// first asks for them
function boxesOf(S, e, ux, uz, fit, fallback) {
  lazyParts(e, () => {
    const FS = S.footStats, t0 = performance.now(), w0 = { ...WORK }, B = footBoxes(e.fp, [], ux, uz), roads = S.roads, dt = performance.now() - t0; FS.irr++; if (B) { FS.boxes += B.length; FS.max = Math.max(FS.max, B.length); } FS.ms += dt; if (dt > FS.lazy) FS.lazy = dt;
    const w = workSince(w0); if (w.cells + w.verts > (FS.lazyWork?.cells ?? 0) + (FS.lazyWork?.verts ?? 0)) FS.lazyWork = { ...w, walls: e.fp.length, boxes: B?.length ?? 0 }; // (the most work any one took: tools/test/setbacks.js)
    // (a huge one under FOOT.retry covered: these for now, then cut into squares a piece at a time, refiner)
    if (B?.refine) S.refiner.add(e.fp, [], ux, uz, (T) => { if (S.W.destruct?.states.has(e.dk)) return; e.parts = fit ? T.map((f) => fitBox(roads, f)) : T; FS.boxes += T.length; FS.max = Math.max(FS.max, T.length); });
    return B ? (fit ? fillBare(e.fp, [], ux, uz, B, (f) => fitBox(roads, f)) : B) : fallback;
  });
}
