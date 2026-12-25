// The natural ground in compiled code (kern/field.cpp): World.rawHeight and RealData.height a whole grid a call, the
// layout's lattices, the terrain's bake from them, and all the land past the core map (OuterK: kern/outer.h). The place's height grids,
// its photos and what is streamed of both (geostream.js) are moved into the module's memory (the page's own arrays become views of it: no second copy). Without WebAssembly each function runs its JavaScript,
// which gives the same bits (tools/test/field.js).
import { WASM } from '../vendor/kern/field.js';
import { KMOD, instance, putIn } from './kernMod.js';
import { LEVEL_PARTS, LEVEL_BOX, INFIELD } from './airportGround.js';

const BAND = 5000, LIFT = 100; // (realworld.js's: its text is the network bake's key, so they aren't exported from it)
const PLACES = new WeakMap(); // RealData -> its Field (null: no compiled code here)
class Field {
  constructor(D, E) {
    this.D = D; this.E = E; const F = D.fine; this.p = E.halloc(512) >>> 0;
    this.hi = putIn(E, D.hi.H); this.far = putIn(E, D.far.H);
    if (F) { const B = F.B, nb = Math.ceil(F.n / B), ks = [...F.blocks.keys()], ix = new Int32Array(nb * nb).fill(-1), W = new Int16Array(ks.length * B * B); ks.forEach((k, i) => { ix[Math.floor(k / 65536) * nb + (k % 65536)] = i; W.set(F.blocks.get(k), i * B * B); }); this.fine = { ks, nb, ix: putIn(E, ix), W: putIn(E, W) }; }
    const P = [D.hiPx, D.farPx]; this.px = P.map((p) => putIn(E, p.d)); this.ph = E.halloc(80) >>> 0; this.geo = D.stream ? E.geoNew() >>> 0 : 0; this.views();
    P.forEach((p, i) => { new Float64Array(this.b, this.ph + i * 32, 3).set([p.x0, p.z0, p.size]); new Int32Array(this.b, this.ph + i * 32 + 24, 2).set([this.px[i], p.n]); });
    if (this.geo) { this.held = new Map(); const S = (D.stream.store = { put: (k, d) => this.keep(k, d), drop: (k) => { E.geoDrop(this.geo, k); E.hfree(this.held.get(k)?.p || 0); this.held.delete(k); }, used: (k) => E.geoUsed(this.geo, k) }); for (const [k, t] of D.stream.tiles) t.d = S.put(k, t.d) || t.d; this.views(true); }
  }
  // a streamed tile's numbers, in the module (its table full: null, the page keeps them)
  keep(k, d) { const { E } = this; if (this.held.has(k)) this.D.stream.store.drop(k); const p = putIn(E, d); if (!E.geoPut(this.geo, k, p)) { E.hfree(p); return null; } const h = { p, T: d.constructor, n: d.length }; this.held.set(k, h); this.views(); return new h.T(this.b, p, h.n); }
  // the page's views of the grids, made again when the memory has grown (which drops the old ones)
  views(all = false) {
    const b = this.E.memory.buffer; if (b === this.b && !all) return; this.b = b; const { D } = this, F = D.fine;
    D.hi.H = new Float32Array(b, this.hi, D.hi.n * D.hi.n); D.far.H = new Float32Array(b, this.far, D.far.n * D.far.n);
    D.hiPx.d = new Uint8ClampedArray(b, this.px[0], D.hiPx.n ** 2 * 4); D.farPx.d = new Uint8ClampedArray(b, this.px[1], D.farPx.n ** 2 * 4);
    if (this.held) for (const [k, h] of this.held) { const t = D.stream.tiles.get(k); if (t) t.d = new h.T(b, h.p, h.n); }
    if (F) this.fine.ks.forEach((k, i) => F.blocks.set(k, new Int16Array(b, this.fine.W + i * F.B * F.B * 2, F.B * F.B)));
  }
  // after a call: the views, and what it wanted of the streamed ground and went without (geostream.js: made again when it comes)
  done() { this.views(); const n = this.geo && this.E.geoMissed(this.geo); if (!n) return; const p = this.E.geoMiss(this.geo) >>> 0, f = new Float64Array(this.b, p, n * 5), k = new Int32Array(this.b, p, n * 10); for (let i = 0; i < n; i++) this.D.stream.noteBox(k[i * 10 + 8], f[i * 5], f[i * 5 + 1], f[i * 5 + 2], f[i * 5 + 3]); }
  // the streamed ground's own numbers, as they are now (its tint comes with the first photos)
  geoNow() { if (!this.geo) return; const S = this.D.stream; new Float64Array(this.b, this.geo, 13).set([S.lat0, S.lon0, S.cs, S.sn, S.kx, S.kz, ...S.tint, S.fb.h, ...S.fb.c]); new Int32Array(this.b, this.geo + 104, 2).set([S.clock, 10]); }
  room(n) { const p = this.E.halloc(n) >>> 0; this.views(); return p; }
  // the place's record (field.cpp Place), for World w (null: the bare heights)
  place(w) {
    const { D, E } = this, F = D.fine, pads = w?.stuntPlan?.pads || [], gate = w?.gate, parts = LEVEL_PARTS.flat(), t = this.room((parts.length + pads.length * 9) * 8 + 8);
    const f = new Float64Array(this.b, t, parts.length + pads.length * 9); f.set(parts); pads.forEach((P, i) => f.set([P.x, P.z, P.c, P.s, P.hx, P.hz, P.h, P.blend, P.fill || 0], parts.length + i * 9));
    const d = new Float64Array(this.b, this.p, 36), n = new Int32Array(this.b, this.p, 72); let o = 0;
    for (const [G, at] of [[D.hi, this.hi], [D.far, this.far]]) { d.set([G.x0, G.z0, G.sp, G.size], o); n[(o + 4) * 2] = at; n[(o + 4) * 2 + 1] = G.n; o += 6; } /* (hi: 0-5, far: 6-11) */
    if (F) { d.set([F.x0, F.z0, F.sp, F.q], 12); n.set([this.fine.W, this.fine.ix, F.n, F.B, this.fine.nb, 1], 32); } else n.set([0, 0, 0, 1, 0, 0], 32); /* (12-18) */
    d.set([w?.loc.rwyH ?? 0, w?.loc.padBlend || 700, LEVEL_BOX, INFIELD.x1, gate?.x ?? 0, gate?.z ?? 0], 19); n.set([t, t + parts.length * 8, parts.length / 4, pads.length, gate ? 1 : 0, 0], 50); /* (19-27) */
    d.set([D.edge, BAND, D.lift ? D.wl + LIFT : -Infinity, D.gainS, D.wl], 28); n.set([this.geo, this.ph], 66); this.geoNow(); return t;
  }
}
export function fieldOf(D) {
  if (!D?.hi?.H) return null; let F = PLACES.get(D); if (F !== undefined) return F;
  const E = instance('field', WASM); F = E ? new Field(D, E) : null; PLACES.set(D, F); return F;
}
// heights at (x0 + (i0 + i) * sx, z0 + (j0 + j) * sz), ni x nj, rows of z, into out (a Float32Array). raw: World.height's (as the
// streamed tiles take them), else World.rawHeight's; snap: World.shoreSnap; keep [a, b): columns and rows a..b-1 left alone
export function heightGrid(w, out, { x0, z0, sx, sz = sx, i0 = 0, j0 = 0, ni, nj, raw = false, snap = false, keep = null }) {
  const F = fieldOf(w.real), at = (i, j) => { const x = x0 + (i0 + i) * sx, z = z0 + (j0 + j) * sz, h = raw ? w.height(x, z) : w.rawHeight(x, z); return snap ? w.shoreSnap(h) : h; }, held = (i, j) => keep && i >= keep[0] && i < keep[1] && j >= keep[0] && j < keep[1];
  if (!F) { for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) if (!held(i, j)) out[j * ni + i] = at(i, j); return out; }
  const { E } = F, n = ni * nj, o = F.room(n * 4), t = F.place(w); if (keep) new Float32Array(F.b, o, n).set(out);
  E.grid(F.p, x0, z0, sx, sz, i0, j0, ni, nj, raw ? 0 : 1, snap ? w.waterLevel : NaN, keep ? keep[0] : 0, keep ? keep[1] : 0, o); F.done();
  out.set(new Float32Array(F.b, o, n)); E.hfree(t); E.hfree(o);
  return out;
}
// World.rawHeight at points (P: x, z pairs), as it gives them (doubles)
export function rawHeights(w, P) {
  const n = P.length >> 1, F = fieldOf(w.real), H = new Float64Array(n), js = (k) => { H[k] = w.rawHeight(P[k * 2], P[k * 2 + 1]); }; if (!F || !n) { for (let k = 0; k < n; k++) js(k); return H; }
  const { E } = F, p = F.room(n * 24), o = p + n * 16, t = F.place(w); new Float64Array(F.b, p, n * 2).set(P); E.points(F.p, p, n, o); F.done(); H.set(new Float64Array(F.b, o, n)); E.hfree(t); E.hfree(p); return H;
}
// layout/rules.js latticeHeights: the hi grid's points of a chunk's lattice, then the measured ground's residuals between them
export function latticeK(w, grid, lat, js) {
  const F = fieldOf(w.real); if (!F) return js(w, grid, lat);
  const f = grid.f || 0, nf = f ? (lat.ni - 1) * f + 1 : 0, mf = f ? (lat.nj - 1) * f + 1 : 0, o = lat.ni * lat.nj, G = new Float32Array(o + nf * mf), R = w.real.fine;
  heightGrid(w, G.subarray(0, o), { x0: grid.x0, z0: grid.z0, sx: grid.sp, i0: lat.i0, j0: lat.j0, ni: lat.ni, nj: lat.nj, snap: true });
  if (f) { const p = F.room(nf * mf * 4), t = F.place(w); F.E.fineGrid(F.p, R.x0, R.z0, R.sp, lat.i0 * f, lat.j0 * f, nf, mf, p); F.views(); G.set(new Float32Array(F.b, p, nf * mf), o); F.E.hfree(t); F.E.hfree(p); }
  return G;
}

// ---- the land past the core map (kern/outer.h), of World w: a slice at a time, by tiles.js. far: the far land's reach, tiles
export class OuterK {
  constructor(w, texR, far) {
    const F = (this.F = fieldOf(w.real)), E = (this.E = F.E), G = w.ground, L = [], P = w.real.rivers || []; for (const Q of P) for (let i = 0; i + 1 < Q.length; i++) { const a = Q[i], b = Q[i + 1]; L.push(a.x, a.z, a.h, a.w, b.x, b.z, b.h, b.w); }
    this.p = E.ouNew() >>> 0; this.at = E.halloc(32) >>> 0; const t = F.place(w), H = putIn(E, G.H instanceof Float32Array ? G.H : Float32Array.from(G.H)), R = L.length ? putIn(E, Float64Array.from(L)) : 0, d = putIn(E, Float64Array.of(w.size / 4, w.waterLevel, w.size / w.coreK / w.q.bake, texR, far, G.N, G.half, G.step));
    E.ouSet(this.p, F.p, d, H, R, L.length / 8); E.hfree(d); E.hfree(t); F.views();
  }
  i32(p, n) { return new Int32Array(this.F.b, p >>> 0, n); }
  // which tiles went ([i, j] each)
  look(x, z) { const n = this.E.ouLook(this.p, x, z); return n ? Array.from({ length: n }, ((a) => (_, k) => [a[k * 2], a[k * 2 + 1]])(this.i32(this.E.ouGone(this.p), n * 2))) : NONE; }
  left() { return this.E.ouLeft(this.p); }
  better(x0, z0, x1, z1, now) { this.E.ouBetter(this.p, x0, z0, x1, z1, now); }
  slice(x, z) { this.F.geoNow(); const r = this.E.ouSlice(this.p, x, z); this.F.done(); return r; }
  // the tile just finished: its heights the page's own (posted to the workers, read by the physics), its maps where they lie, good till the next slice
  tile() { const [i, j, lod, segs, n, land, any, H, alb, nor] = this.i32(this.E.ouTile(this.p), 11), T = segs * 2 + 1, m = (p) => new Uint8Array(this.F.b, p >>> 0, T * T * 4); return { i, j, lod, segs, n, land: !!land, H: new Float32Array(this.F.b, H >>> 0, n * n).slice(), maps: any ? { alb: m(alb), nor: m(nor), TW: T } : null }; }
  // the sea floor's map into out: its corner and side
  sea(out) { const p = this.E.ouSea(this.p, this.at) >>> 0; out.set(new Uint16Array(this.F.b, p, out.length)); return new Float64Array(this.F.b, this.at, 3); }
  far(x, z, now) { this.F.geoNow(); const r = this.E.ouFar(this.p, x, z, now); this.F.done(); return r; }
  farSlice() { const r = this.E.ouFarSlice(this.p); this.F.done(); return r; }
  // the far land's mesh, where it lies (taken: let go)
  mesh() { const [n, ni, pos, nrm, col, cel, idx, sec] = this.i32(this.E.ouFarMesh(this.p), 8), v = (T, p, k) => new T(this.F.b, p >>> 0, k); return { n, pos: v(Float32Array, pos, n * 3), nrm: v(Int8Array, nrm, n * 4), col: v(Uint8Array, col, n * 4), cell: v(Int16Array, cel, n * 2), idx: v(Uint32Array, idx, ni), sec: v(Uint8Array, sec, 64 * 56) }; }
  taken() { this.E.ouFarTaken(this.p); }
  // its mask into out, if it has changed: the corner's square
  mask(out) { if (!this.E.ouMask(this.p, this.at)) return null; const [i, j, , p] = this.i32(this.at, 4); out.set(new Uint8Array(this.F.b, p >>> 0, out.length)); return [i, j]; }
  reach(r) { this.E.ouReach(this.p, r); }
  free() { this.E.ouFree(this.p); this.E.hfree(this.at); this.p = 0; }
}
const NONE = [];

// ---- the terrain's bake: its own instance, given up with its memory after
let B; const bakeE = () => (!KMOD.on ? null : B && B.memory.buffer.byteLength < 48e6 ? B : (B = instance('field', WASM))); // (the core's bake at High: its memory not kept for the tiles')
// world.js bakeMaps' normals and occlusion: Hp's heights, blur radii r1, r2, into nor and alb (rgba8; alb's colour black). false: not here
export function bakeNormals(Hp, R, pad, st, r1, r2, nor, alb) {
  const E = bakeE(); if (!E) return false;
  const h = putIn(E, Hp), n = E.halloc(nor.length) >>> 0, a = E.halloc(alb.length) >>> 0; E.maps(h, R, pad, st, r1, r2, n, a);
  nor.set(new Uint8Array(E.memory.buffer, n, nor.length)); alb.set(new Uint8Array(E.memory.buffer, a, alb.length)); E.hfree(a); E.hfree(n); E.hfree(h); E.atrim(); return true;
}
// world.js bakeShadowsGen's rows: a tracer over heights H (rows(j0, j1) -> their light, 0..255), or null; done() frees it
export function shadowTracer(H, R, half, hs, SR, size, dx, dz, tanE) {
  const E = instance('field', WASM); if (!E) return null; const h = putIn(E, H), o = E.halloc(SR * 16) >>> 0;
  return { step: 16, rows(j0, j1) { E.shadow(h, R, half, hs, SR, size, dx, dz, tanE, j0, j1, o); return new Uint8Array(E.memory.buffer, o, (j1 - j0) * SR); } };
}
