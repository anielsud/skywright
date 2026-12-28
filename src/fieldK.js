// The natural ground in compiled code (kern/field.cpp, over a place's own data, kern/placeData.h): World.rawHeight and RealData.height a whole grid a call, the
// layout's lattices, the terrain's bake from them, and all the land past the core map (OuterK: kern/outer.h). All of it lies in the game's
// own memory (worldK.js landE): a place's grids and photographs (realworld.js RealData), what is streamed of both past them (geostream.js), and what is made of them here.
import { putIn } from './kernMod.js';
import { landE } from './worldK.js';
import { STEP } from './stepClock.js';

// that share, as the module takes it: ms, or under the test stepper (stepClock.js) units of work
export const share = (ms, units) => (STEP.on ? [0, units] : [ms, 0]);
// a place's ground, of its data D (RealData): where the module has it, what a World levels told to it first
export class Field {
  constructor(D) { this.D = D; this.E = D.E; this.p = D.E.pdLand(D.p) >>> 0; }
  // the module's memory as it is now (it is another buffer whenever it has grown)
  get b() { return this.E.memory.buffer; }
  room(n) { const p = this.E.halloc(n) >>> 0; return p; }
  // what World w levels: the airport, its landside road, its stunt sites' pads (null: nothing)
  place(w) {
    const pads = w?.stuntPlan?.pads || [], { E } = this; if (pads.length > 12) throw new Error(`${pads.length} levelled pads: the ground has room for 12 (kern/field.cpp Lev)`);
    const t = new Float64Array(E.memory.buffer, E.levelPads(this.p) >>> 0, pads.length * 9); pads.forEach((P, i) => t.set([P.x, P.z, P.c, P.s, P.hx, P.hz, P.h, P.blend, P.fill || 0], i * 9)); E.placeLevel(this.p, w?.loc.rwyH ?? 0, w?.loc.padBlend || 700, w?.gate ? 1 : 0, pads.length); this.of = w; this.plan = w?.stuntPlan;
  }
}
export const fieldOf = (D) => D?.F || null;
// the ground anywhere a point at a time, for a World's own module to call (kern/outer.h Here): { E, p }, or null: a World with no real place
const HERE = new WeakMap(); // (a World's: { E, p })
export function hereOf(w) {
  let h = HERE.get(w); if (h) return h; const F = fieldOf(w.real); if (!F) return null; const { E } = F, own = w.building?.is._here; if (!own) F.place(w);
  h = { E, p: own || E.hereNew(F.p) >>> 0, own }; HERE.set(w, h); return h;
}
export function hereGone(w) { const h = HERE.get(w); if (h) { HERE.delete(w); if (!h.own) h.E.hereFree(h.p); /* (own: its build's, kern/place.h plOpen: it goes with that) */ } }
// heights at (x0 + (i0 + i) * sx, z0 + (j0 + j) * sz), ni x nj, rows of z, into out (a Float32Array). raw: World.height's (as the
// streamed tiles take them), else World.rawHeight's; snap: World.shoreSnap; keep [a, b): columns and rows a..b-1 left alone
export function heightGrid(w, out, { x0, z0, sx, sz = sx, i0 = 0, j0 = 0, ni, nj, raw = false, snap = false, keep = null }) {
  const F = fieldOf(w.real), { E } = F, n = ni * nj, o = F.room(n * 4); F.place(w); if (keep) new Float32Array(F.b, o, n).set(out);
  E.grid(F.p, x0, z0, sx, sz, i0, j0, ni, nj, raw ? 0 : 1, snap ? w.waterLevel : NaN, keep ? keep[0] : 0, keep ? keep[1] : 0, o);
  out.set(new Float32Array(F.b, o, n)); E.hfree(o); return out;
}
// World.rawHeight at a point: the place's height with the airport, its landside road and the stunt sites levelled
export function rawHeight(w, x, z) { const F = fieldOf(w.real); if (F.of !== w || F.plan !== w.stuntPlan) F.place(w); return F.E.pdRaw(F.p, x, z); }
// layout/rules.js latticeHeights, compiled: the hi grid's points of a chunk's lattice, then the measured ground's residuals between them
export function latticeK(w, grid, lat) {
  const F = fieldOf(w.real); if (!F) throw new Error(`${w.loc.id}: no heights from assets/real/${w.loc.id}/`);
  const f = grid.f || 0, n = lat.ni * lat.nj + (f ? ((lat.ni - 1) * f + 1) * ((lat.nj - 1) * f + 1) : 0), R = f ? w.real.fine : null, p = F.room(n * 4); F.place(w);
  F.E.latticeGrid(F.p, grid.x0, grid.z0, grid.sp, lat.i0, lat.j0, lat.ni, lat.nj, w.waterLevel, f, R?.x0 || 0, R?.z0 || 0, R?.sp || 0, p);
  const G = new Float32Array(F.b, p, n).slice(); F.E.hfree(p); return G;
}

// ---- the land past the core map (kern/outer.h), of World w: a slice at a time, by tiles.js. far: the far land's reach, tiles
export class OuterK {
  // own: the World's own, made with it (kern/placeRest.h tiles); 0: made here, of the page's heights
  constructor(w, texR, far, own = 0) {
    if (own) { const F = (this.F = fieldOf(w.real)), E = (this.E = F.E); this.p = own; this.at = E.halloc(32) >>> 0; this.w = w; this.water = E.ouWater(own) >>> 0; return; }
    const F = (this.F = fieldOf(w.real)), E = (this.E = F.E), G = w.ground, L = [], P = w.real.rivers || []; for (const Q of P) for (let i = 0; i + 1 < Q.length; i++) { const a = Q[i], b = Q[i + 1]; L.push(a.x, a.z, a.h, a.w, b.x, b.z, b.h, b.w); }
    this.p = E.ouNew() >>> 0; this.at = E.halloc(32) >>> 0; F.place(w); const H = putIn(E, G.H instanceof Float32Array ? G.H : Float32Array.from(G.H)), R = L.length ? putIn(E, Float64Array.from(L)) : 0, d = putIn(E, Float64Array.of(w.size / 4, w.waterLevel, w.size / w.coreK / w.q.bake, texR, far, G.N, G.half, G.step, w.loc.desert ? 1 : 0));
    E.ouSet(this.p, F.p, d, H, R, L.length / 8); E.hfree(d); this.w = w; E.hereTiles(hereOf(w).p, this.p); this.water = E.ouWater(this.p) >>> 0;
  }
  i32(p, n) { return new Int32Array(this.F.b, p >>> 0, n); }
  // which tiles went ([i, j] each)
  look(x, z) { const n = this.E.ouLook(this.p, x, z); return n ? Array.from({ length: n }, ((a) => (_, k) => [a[k * 2], a[k * 2 + 1]])(this.i32(this.E.ouGone(this.p), n * 2))) : NONE; }
  left() { return this.E.ouLeft(this.p); }
  better(x0, z0, x1, z1, now) { this.E.ouBetter(this.p, x0, z0, x1, z1, now); }
  // this frame's share (ms; units: the test stepper's), then slices while it lasts, up to a tile finished (2) or the sea floor's map (3: `water`, kern/farWater.h); 0: none
  budget(ms, units) { this.E.ouBudget(this.p, ...share(ms, units)); }
  run(x, z) { const r = this.E.ouRun(this.p, x, z); return r; }
  slice(x, z) { const r = this.E.ouSlice(this.p, x, z); return r; }
  // whether the trees are to be told of the tiles
  treesDue(c) { return !!this.E.ouTrees(this.p, c.x, c.y, c.z); }
  // the tile just finished: its heights the page's own (posted to the workers, read by the physics), its maps where they lie, good till the next slice
  tile() { const [i, j, lod, segs, n, land, any, H, alb, nor] = this.i32(this.E.ouTile(this.p), 11), T = segs * 2 + 1, m = (p) => new Uint8Array(this.F.b, p >>> 0, T * T * 4); return { i, j, lod, segs, n, land: !!land, H: new Float32Array(this.F.b, H >>> 0, n * n).slice(), maps: any ? { alb: m(alb), nor: m(nor), TW: T } : null }; }
  far(x, z, now) { const r = this.E.ouFar(this.p, x, z, now); return r; }
  farSlice() { const r = this.E.ouFarSlice(this.p); return r; }
  farRun() { const r = this.E.ouFarRun(this.p); return r; }
  // the far land's mesh, where it lies (taken: let go)
  mesh() { const [n, ni, pos, nrm, col, cel, idx, sec] = this.i32(this.E.ouFarMesh(this.p), 8), v = (T, p, k) => new T(this.F.b, p >>> 0, k); return { n, pos: v(Float32Array, pos, n * 3), nrm: v(Int8Array, nrm, n * 4), col: v(Uint8Array, col, n * 4), cell: v(Int16Array, cel, n * 2), idx: v(Uint32Array, idx, ni), sec: v(Uint8Array, sec, 64 * 56) }; }
  taken() { this.E.ouFarTaken(this.p); }
  // which squares are drawn already, or dry land all over, looked at again: its corner's square, if any changed
  mask() { return this.E.ouMask(this.p, this.at) ? [...this.i32(this.at, 2)] : null; }
  reach(r) { this.E.ouReach(this.p, r); }
  free() { const h = HERE.get(this.w); if (h) this.E.hereTiles(h.p, 0); this.E.ouFree(this.p); this.E.hfree(this.at); this.p = 0; }
}
const NONE = [];

// ---- the terrain's bake
// world.js bakeMaps' normals and occlusion: Hp's heights, blur radii r1, r2, into nor and alb (rgba8; alb's colour black)
export function bakeNormals(Hp, R, pad, st, r1, r2, nor, alb) {
  const E = landE(), h = putIn(E, Hp), n = E.halloc(nor.length) >>> 0, a = E.halloc(alb.length) >>> 0; E.maps(h, R, pad, st, r1, r2, n, a);
  nor.set(new Uint8Array(E.memory.buffer, n, nor.length)); alb.set(new Uint8Array(E.memory.buffer, a, alb.length)); E.hfree(a); E.hfree(n); E.hfree(h); E.atrim(); return true;
}
// world.js bakeShadowsGen's rows: a tracer over heights H (rows(j0, j1) -> their light, 0..255); done(): its copy of them given back
export function shadowTracer(H, R, half, hs, SR, size, dx, dz, tanE) {
  const E = landE(), h = putIn(E, H), o = E.halloc(SR * 16) >>> 0;
  return { step: 16, rows(j0, j1) { E.shadow(h, R, half, hs, SR, size, dx, dz, tanE, j0, j1, o); return new Uint8Array(E.memory.buffer, o, (j1 - j0) * SR); }, done() { E.hfree(h); E.hfree(o); } };
}
