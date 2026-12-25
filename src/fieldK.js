// The natural ground in compiled code (kern/field.cpp): World.rawHeight and RealData.height a whole grid a call, the
// layout's lattices, the terrain's bake from them, and all the land past the core map (OuterK: kern/outer.h). The place's height grids,
// its photos are moved into the module's memory (the page's own arrays become views of it: no second copy); what is streamed of both comes
// straight into it (geostream.js: the same instance). Without WebAssembly each function runs its JavaScript,
// which gives the same bits (tools/test/field.js).
import { WASM } from '../vendor/kern/field.js';
import { KMOD, instance, always, putIn } from './kernMod.js';
import { STEP } from './stepClock.js';
import { LEVEL_PARTS, LEVEL_BOX, INFIELD } from './airportGround.js';

const BAND = 5000, LIFT = 100; // (realworld.js's: its text is the network bake's key, so they aren't exported from it)
// what the module asks of the page: the time, for a frame's share of work (kern/geo.h Budget)
export const CLOCK = { env: { clock: () => performance.now() } };
// that share, as the module takes it: ms, or under the test stepper (stepClock.js) units of work
export const share = (ms, units) => (STEP.on ? [0, units] : [ms, 0]);
const PLACES = new WeakMap(); // RealData -> its Field (null: no compiled code here)
class Field {
  constructor(D, E) {
    this.D = D; this.E = E; const F = D.fine; this.p = E.halloc(512) >>> 0;
    this.hi = putIn(E, D.hi.H); this.far = putIn(E, D.far.H);
    if (F) { const B = F.B, nb = Math.ceil(F.n / B), ks = [...F.blocks.keys()], ix = new Int32Array(nb * nb).fill(-1), W = new Int16Array(ks.length * B * B); ks.forEach((k, i) => { ix[Math.floor(k / 65536) * nb + (k % 65536)] = i; W.set(F.blocks.get(k), i * B * B); }); this.fine = { ks, nb, ix: putIn(E, ix), W: putIn(E, W) }; }
    const P = [D.hiPx, D.farPx]; this.px = P.map((p) => putIn(E, p.d)); this.ph = E.halloc(80) >>> 0; this.geo = D.stream?.p || 0; this.views();
    P.forEach((p, i) => { new Float64Array(this.b, this.ph + i * 32, 3).set([p.x0, p.z0, p.size]); new Int32Array(this.b, this.ph + i * 32 + 24, 2).set([this.px[i], p.n]); });
    if (this.geo) D.stream.moved = () => this.views();
  }
  // the page's views of the grids, made again when the memory has grown (which drops the old ones)
  views() {
    const b = this.E.memory.buffer; if (b === this.b) return; this.b = b; const { D } = this, F = D.fine;
    D.hi.H = new Float32Array(b, this.hi, D.hi.n * D.hi.n); D.far.H = new Float32Array(b, this.far, D.far.n * D.far.n);
    D.hiPx.d = new Uint8ClampedArray(b, this.px[0], D.hiPx.n ** 2 * 4); D.farPx.d = new Uint8ClampedArray(b, this.px[1], D.farPx.n ** 2 * 4);
    if (F) this.fine.ks.forEach((k, i) => F.blocks.set(k, new Int16Array(b, this.fine.W + i * F.B * F.B * 2, F.B * F.B)));
  }
  room(n) { const p = this.E.halloc(n) >>> 0; this.views(); return p; }
  // the place's record (field.cpp Place), for World w (null: the bare heights)
  place(w) {
    const { D, E } = this, F = D.fine, pads = w?.stuntPlan?.pads || [], gate = w?.gate, parts = LEVEL_PARTS.flat(), t = this.room((parts.length + pads.length * 9) * 8 + 8);
    const f = new Float64Array(this.b, t, parts.length + pads.length * 9); f.set(parts); pads.forEach((P, i) => f.set([P.x, P.z, P.c, P.s, P.hx, P.hz, P.h, P.blend, P.fill || 0], parts.length + i * 9));
    const d = new Float64Array(this.b, this.p, 36), n = new Int32Array(this.b, this.p, 72); let o = 0;
    for (const [G, at] of [[D.hi, this.hi], [D.far, this.far]]) { d.set([G.x0, G.z0, G.sp, G.size], o); n[(o + 4) * 2] = at; n[(o + 4) * 2 + 1] = G.n; o += 6; } /* (hi: 0-5, far: 6-11) */
    if (F) { d.set([F.x0, F.z0, F.sp, F.q], 12); n.set([this.fine.W, this.fine.ix, F.n, F.B, this.fine.nb, 1], 32); } else n.set([0, 0, 0, 1, 0, 0], 32); /* (12-18) */
    d.set([w?.loc.rwyH ?? 0, w?.loc.padBlend || 700, LEVEL_BOX, INFIELD.x1, gate?.x ?? 0, gate?.z ?? 0], 19); n.set([t, t + parts.length * 8, parts.length / 4, pads.length, gate ? 1 : 0, 0], 50); /* (19-27) */
    d.set([D.edge, BAND, D.lift ? D.wl + LIFT : -Infinity, D.gainS, D.wl], 28); n.set([this.geo, this.ph], 66); return t;
  }
}
export function fieldOf(D) {
  if (!D?.hi?.H) return null; let F = PLACES.get(D); if (F !== undefined) return F;
  const E = !D.stream ? instance('field', WASM, CLOCK) : KMOD.on ? D.stream.E : null; F = E ? new Field(D, E) : null; PLACES.set(D, F); return F;
}
// the ground anywhere a point at a time, for a World's own module to call (kern/outer.h Here): { E, p }, or null: no compiled code here
const HERE = new WeakMap(); // (a World's: { E, p, t: its levelled places' table })
export function hereOf(w) {
  let h = HERE.get(w); if (h) return h; const F = w.real ? fieldOf(w.real) : null; if (!F) return null; const { E } = F, t = F.place(w);
  h = { E, t, p: E.hereNew(F.p) >>> 0 }; F.views(); HERE.set(w, h); return h;
}
export function hereGone(w) { const h = HERE.get(w); if (h) { HERE.delete(w); h.E.hereFree(h.p); h.E.hfree(h.t); } }
// heights at (x0 + (i0 + i) * sx, z0 + (j0 + j) * sz), ni x nj, rows of z, into out (a Float32Array). raw: World.height's (as the
// streamed tiles take them), else World.rawHeight's; snap: World.shoreSnap; keep [a, b): columns and rows a..b-1 left alone
export function heightGrid(w, out, { x0, z0, sx, sz = sx, i0 = 0, j0 = 0, ni, nj, raw = false, snap = false, keep = null }) {
  const F = fieldOf(w.real), at = (i, j) => { const x = x0 + (i0 + i) * sx, z = z0 + (j0 + j) * sz, h = raw ? w.height(x, z) : w.rawHeight(x, z); return snap ? w.shoreSnap(h) : h; }, held = (i, j) => keep && i >= keep[0] && i < keep[1] && j >= keep[0] && j < keep[1];
  if (!F) { for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) if (!held(i, j)) out[j * ni + i] = at(i, j); return out; }
  const { E } = F, n = ni * nj, o = F.room(n * 4), t = F.place(w); if (keep) new Float32Array(F.b, o, n).set(out);
  E.grid(F.p, x0, z0, sx, sz, i0, j0, ni, nj, raw ? 0 : 1, snap ? w.waterLevel : NaN, keep ? keep[0] : 0, keep ? keep[1] : 0, o); F.views();
  out.set(new Float32Array(F.b, o, n)); E.hfree(t); E.hfree(o);
  return out;
}
// World.rawHeight at points (P: x, z pairs), as it gives them (doubles)
export function rawHeights(w, P) {
  const n = P.length >> 1, F = fieldOf(w.real), H = new Float64Array(n), js = (k) => { H[k] = w.rawHeight(P[k * 2], P[k * 2 + 1]); }; if (!F || !n) { for (let k = 0; k < n; k++) js(k); return H; }
  const { E } = F, p = F.room(n * 24), o = p + n * 16, t = F.place(w); new Float64Array(F.b, p, n * 2).set(P); E.points(F.p, p, n, o); F.views(); H.set(new Float64Array(F.b, o, n)); E.hfree(t); E.hfree(p); return H;
}
// layout/rules.js latticeHeights: the hi grid's points of a chunk's lattice, then the measured ground's residuals between them
export function latticeK(w, grid, lat, js) {
  const F = fieldOf(w.real); if (!F) return js(w, grid, lat);
  const f = grid.f || 0, n = lat.ni * lat.nj + (f ? ((lat.ni - 1) * f + 1) * ((lat.nj - 1) * f + 1) : 0), R = f ? w.real.fine : null, p = F.room(n * 4), t = F.place(w);
  F.E.latticeGrid(F.p, grid.x0, grid.z0, grid.sp, lat.i0, lat.j0, lat.ni, lat.nj, w.waterLevel, f, R?.x0 || 0, R?.z0 || 0, R?.sp || 0, p); F.views();
  const G = new Float32Array(F.b, p, n).slice(); F.E.hfree(t); F.E.hfree(p); return G;
}

// ---- the land past the core map (kern/outer.h), of World w: a slice at a time, by tiles.js. far: the far land's reach, tiles
export class OuterK {
  constructor(w, texR, far) {
    const F = (this.F = fieldOf(w.real)), E = (this.E = F.E), G = w.ground, L = [], P = w.real.rivers || []; for (const Q of P) for (let i = 0; i + 1 < Q.length; i++) { const a = Q[i], b = Q[i + 1]; L.push(a.x, a.z, a.h, a.w, b.x, b.z, b.h, b.w); }
    this.p = E.ouNew() >>> 0; this.at = E.halloc(32) >>> 0; const t = F.place(w), H = putIn(E, G.H instanceof Float32Array ? G.H : Float32Array.from(G.H)), R = L.length ? putIn(E, Float64Array.from(L)) : 0, d = putIn(E, Float64Array.of(w.size / 4, w.waterLevel, w.size / w.coreK / w.q.bake, texR, far, G.N, G.half, G.step));
    E.ouSet(this.p, F.p, d, H, R, L.length / 8); E.hfree(d); E.hfree(t); this.w = w; E.hereTiles(hereOf(w).p, this.p); F.views();
  }
  i32(p, n) { return new Int32Array(this.F.b, p >>> 0, n); }
  // which tiles went ([i, j] each)
  look(x, z) { const n = this.E.ouLook(this.p, x, z); return n ? Array.from({ length: n }, ((a) => (_, k) => [a[k * 2], a[k * 2 + 1]])(this.i32(this.E.ouGone(this.p), n * 2))) : NONE; }
  left() { return this.E.ouLeft(this.p); }
  better(x0, z0, x1, z1, now) { this.E.ouBetter(this.p, x0, z0, x1, z1, now); }
  // this frame's share (ms; units: the test stepper's), then slices while it lasts, up to a tile finished (2) or the sea floor's map (3); 0: none
  budget(ms, units) { this.E.ouBudget(this.p, ...share(ms, units)); }
  run(x, z) { const r = this.E.ouRun(this.p, x, z); this.F.views(); return r; }
  slice(x, z) { const r = this.E.ouSlice(this.p, x, z); this.F.views(); return r; }
  // whether the trees are to be told of the tiles
  treesDue(c) { return !!this.E.ouTrees(this.p, c.x, c.y, c.z); }
  // the tile just finished: its heights the page's own (posted to the workers, read by the physics), its maps where they lie, good till the next slice
  tile() { const [i, j, lod, segs, n, land, any, H, alb, nor] = this.i32(this.E.ouTile(this.p), 11), T = segs * 2 + 1, m = (p) => new Uint8Array(this.F.b, p >>> 0, T * T * 4); return { i, j, lod, segs, n, land: !!land, H: new Float32Array(this.F.b, H >>> 0, n * n).slice(), maps: any ? { alb: m(alb), nor: m(nor), TW: T } : null }; }
  // the sea floor's map into out: its corner and side
  sea(out) { const p = this.E.ouSea(this.p, this.at) >>> 0; out.set(new Uint16Array(this.F.b, p, out.length)); return new Float64Array(this.F.b, this.at, 3); }
  far(x, z, now) { const r = this.E.ouFar(this.p, x, z, now); this.F.views(); return r; }
  farSlice() { const r = this.E.ouFarSlice(this.p); this.F.views(); return r; }
  farRun() { const r = this.E.ouFarRun(this.p); this.F.views(); return r; }
  // the far land's mesh, where it lies (taken: let go)
  mesh() { const [n, ni, pos, nrm, col, cel, idx, sec] = this.i32(this.E.ouFarMesh(this.p), 8), v = (T, p, k) => new T(this.F.b, p >>> 0, k); return { n, pos: v(Float32Array, pos, n * 3), nrm: v(Int8Array, nrm, n * 4), col: v(Uint8Array, col, n * 4), cell: v(Int16Array, cel, n * 2), idx: v(Uint32Array, idx, ni), sec: v(Uint8Array, sec, 64 * 56) }; }
  taken() { this.E.ouFarTaken(this.p); }
  // its mask into out, if it has changed: the corner's square
  mask(out) { if (!this.E.ouMask(this.p, this.at)) return null; const [i, j, , p] = this.i32(this.at, 4); out.set(new Uint8Array(this.F.b, p >>> 0, out.length)); return [i, j]; }
  reach(r) { this.E.ouReach(this.p, r); }
  free() { const h = HERE.get(this.w); if (h) this.E.hereTiles(h.p, 0); this.E.ouFree(this.p); this.E.hfree(this.at); this.p = 0; }
}
const NONE = [];

// ---- the rivers', the ripples' and the cables' own shapes (kern/scenery.h; realBuildings.js), worked out once a World: an instance for each, given up with it
const sceneE = () => { const E = always('field', WASM, CLOCK); if (!E) throw new Error('no WebAssembly here'); return E; };
const got = (E, T, p, n) => new T(E.memory.buffer, p, n).slice(), room = (E, n) => E.halloc(n || 1) >>> 0;
// lists: each river's points { x, z, h, w } -> { pos, uv, nrm, idx, ball: [x, y, z, r] }
export function riverK(lists) {
  const E = sceneE(), n = lists.reduce((s, P) => s + P.length, 0), q = lists.reduce((s, P) => s + Math.max(0, P.length - 1) * 6, 0);
  const pts = putIn(E, Float64Array.from(lists.flatMap((P) => P.flatMap((p) => [p.x, p.z, p.h, p.w])))), counts = putIn(E, Int32Array.from(lists, (P) => P.length)), pos = room(E, n * 24), uv = room(E, n * 16), nrm = room(E, n * 24), idx = room(E, q * 4), ball = room(E, 32);
  E.river(pts, counts, lists.length, pos, uv, nrm, idx, ball);
  return { pos: got(E, Float32Array, pos, n * 6), uv: got(E, Float32Array, uv, n * 4), nrm: got(E, Float32Array, nrm, n * 6), idx: got(E, Uint32Array, idx, q), ball: got(E, Float64Array, ball, 4) };
}
// n waves [kx, ky, amplitude, phase] from the chance that starts at seed
export function rippleK(n, seed) { const E = sceneE(), o = room(E, n * 32); E.ripple(n, seed, o); const F = got(E, Float64Array, o, n * 4); return Array.from({ length: n }, (_, k) => [...F.subarray(k * 4, k * 4 + 4)]); }
// lines: [kind, flat x z] each; ground(x, z): the height there -> the cables' segments (x, y, z of both ends), or null: none
export function cablesK(lines, ground) {
  const most = lines.reduce((s, [, f]) => { for (let k = 0; k + 3 < f.length; k += 2) { const L = Math.hypot(f[k + 2] - f[k], f[k + 3] - f[k + 1]); if (L >= 5) s += 2 + 2 * (Math.max(4, Math.ceil(L / 40)) + 1); } return s; }, 0); if (!most) return null; // (most: points wanted, segments made at the most)
  const E = sceneE(), kind = putIn(E, Int32Array.from(lines, (l) => l[0])), len = putIn(E, Int32Array.from(lines, (l) => l[1].length)), flat = putIn(E, Float64Array.from(lines.flatMap((l) => l[1]))), at = room(E, most * 16), n = E.cables(kind, len, flat, lines.length, at, 0, 0), h = new Float64Array(n);
  { const P = got(E, Float64Array, at, n * 2); for (let k = 0; k < n; k++) h[k] = ground(P[k * 2], P[k * 2 + 1]); }
  const H = putIn(E, h), o = room(E, most * 24), segs = E.cables(kind, len, flat, lines.length, at, H, o); return segs ? got(E, Float32Array, o, segs * 6) : null;
}

// ---- the terrain's bake: its own instance, given up with its memory after
let B; const bakeE = () => (!KMOD.on ? null : B && B.memory.buffer.byteLength < 48e6 ? B : (B = instance('field', WASM, CLOCK))); // (the core's bake at High: its memory not kept for the tiles')
// world.js bakeMaps' normals and occlusion: Hp's heights, blur radii r1, r2, into nor and alb (rgba8; alb's colour black). false: not here
export function bakeNormals(Hp, R, pad, st, r1, r2, nor, alb) {
  const E = bakeE(); if (!E) return false;
  const h = putIn(E, Hp), n = E.halloc(nor.length) >>> 0, a = E.halloc(alb.length) >>> 0; E.maps(h, R, pad, st, r1, r2, n, a);
  nor.set(new Uint8Array(E.memory.buffer, n, nor.length)); alb.set(new Uint8Array(E.memory.buffer, a, alb.length)); E.hfree(a); E.hfree(n); E.hfree(h); E.atrim(); return true;
}
// world.js bakeShadowsGen's rows: a tracer over heights H (rows(j0, j1) -> their light, 0..255), or null; done() frees it
export function shadowTracer(H, R, half, hs, SR, size, dx, dz, tanE) {
  const E = instance('field', WASM, CLOCK); if (!E) return null; const h = putIn(E, H), o = E.halloc(SR * 16) >>> 0;
  return { step: 16, rows(j0, j1) { E.shadow(h, R, half, hs, SR, size, dx, dz, tanE, j0, j1, o); return new Uint8Array(E.memory.buffer, o, (j1 - j0) * SR); } };
}
