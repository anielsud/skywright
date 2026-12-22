// The natural ground in compiled code (kern/field.cpp): World.rawHeight and RealData.height a whole grid a call, the
// layout's lattices, and the terrain's bake from them. The place's height grids are moved into the module's memory the first
// time (RealData's own arrays become views of it: no second copy). Without WebAssembly each function runs its JavaScript,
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
    this.views();
  }
  // the page's views of the grids, made again when the memory has grown (which drops the old ones)
  views() {
    const b = this.E.memory.buffer; if (b === this.b) return; this.b = b; const { D } = this, F = D.fine;
    D.hi.H = new Float32Array(b, this.hi, D.hi.n * D.hi.n); D.far.H = new Float32Array(b, this.far, D.far.n * D.far.n);
    if (this.px) { D.hiPx.d = new Uint8ClampedArray(b, this.px[0], D.hiPx.n ** 2 * 4); D.farPx.d = new Uint8ClampedArray(b, this.px[1], D.farPx.n ** 2 * 4); }
    if (F) this.fine.ks.forEach((k, i) => F.blocks.set(k, new Int16Array(b, this.fine.W + i * F.B * F.B * 2, F.B * F.B)));
  }
  // the place's photos, in the module from when their colours are first asked for (the page's arrays views of them, as the grids)
  photos() {
    if (!this.px) { const { E, D } = this, P = [D.hiPx, D.farPx]; this.px = P.map((p) => putIn(E, p.d)); this.ph = E.halloc(80) >>> 0; this.b = null; this.views(); P.forEach((p, i) => { new Float64Array(this.b, this.ph + i * 32, 3).set([p.x0, p.z0, p.size]); new Int32Array(this.b, this.ph + i * 32 + 24, 2).set([this.px[i], p.n]); }); }
    return this.ph;
  }
  room(n) { const p = this.E.halloc(n) >>> 0; this.views(); return p; }
  // the place's record (field.cpp Place), for World w (null: the bare heights)
  place(w) {
    const { D, E } = this, F = D.fine, pads = w?.stuntPlan?.pads || [], gate = w?.gate, parts = LEVEL_PARTS.flat(), t = this.room((parts.length + pads.length * 9) * 8 + 8);
    const f = new Float64Array(this.b, t, parts.length + pads.length * 9); f.set(parts); pads.forEach((P, i) => f.set([P.x, P.z, P.c, P.s, P.hx, P.hz, P.h, P.blend, P.fill || 0], parts.length + i * 9));
    const d = new Float64Array(this.b, this.p, 32), n = new Int32Array(this.b, this.p, 64); let o = 0;
    for (const [G, at] of [[D.hi, this.hi], [D.far, this.far]]) { d.set([G.x0, G.z0, G.sp, G.size], o); n[(o + 4) * 2] = at; n[(o + 4) * 2 + 1] = G.n; o += 6; } /* (hi: 0-5, far: 6-11) */
    if (F) { d.set([F.x0, F.z0, F.sp, F.q], 12); n.set([this.fine.W, this.fine.ix, F.n, F.B, this.fine.nb, 1], 32); } else n.set([0, 0, 0, 1, 0, 0], 32); /* (12-18) */
    d.set([w?.loc.rwyH ?? 0, w?.loc.padBlend || 700, LEVEL_BOX, INFIELD.x1, gate?.x ?? 0, gate?.z ?? 0], 19); n.set([t, t + parts.length * 8, parts.length / 4, pads.length, gate ? 1 : 0, 0], 50); /* (19-27) */
    d.set([D.edge, BAND, D.lift ? D.wl + LIFT : -Infinity], 28); return t;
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
  const miss = E.grid(F.p, x0, z0, sx, sz, i0, j0, ni, nj, raw ? 0 : 1, snap ? w.waterLevel : NaN, keep ? keep[0] : 0, keep ? keep[1] : 0, o); F.views();
  out.set(new Float32Array(F.b, o, n)); E.hfree(t); E.hfree(o);
  if (miss) for (let j = 0, k = 0; j < nj; j++) for (let i = 0; i < ni; i++, k++) if (out[k] !== out[k] && !held(i, j)) out[k] = at(i, j);
  return out;
}
// the ground's colour (RealData.color, sRGB 0..1) at (x0 + i * st, z0 + j * st), three numbers a point; null: no compiled code here
export function colourGrid(w, x0, z0, st, ni, nj) {
  const D = w.real, F = fieldOf(D); if (!F) return null; const n = ni * nj * 3, ph = F.photos(), t = F.place(w), o = F.room(n * 8), miss = F.E.colours(F.p, ph, D.gainS, x0, z0, st, ni, nj, o); F.views();
  const C = new Float64Array(F.b, o, n).slice(); F.E.hfree(o); F.E.hfree(t);
  if (miss) { const c = { r: 0, g: 0, b: 0, setRGB(r, g, b) { this.r = r; this.g = g; this.b = b; return this; }, lerp(q, a) { this.r += (q.r - this.r) * a; this.g += (q.g - this.g) * a; this.b += (q.b - this.b) * a; return this; } }; for (let k = 0; k < n; k += 3) if (C[k] !== C[k]) { const q = k / 3; D.color(x0 + (q % ni) * st, z0 + Math.floor(q / ni) * st, c); C[k] = c.r; C[k + 1] = c.g; C[k + 2] = c.b; } }
  return C;
}
// the far land's cells (farfield.js: L of { i, j, segs }, T m a side): each one's { H, C }, its heights with a point more all round
// (World.height's) and its colours (RealData.color's); NaN: that point is the page's to work out
export function cellGrids(w, L, T) {
  const F = fieldOf(w.real); if (!F) return L.map(() => null); let nh = 0, nc = 0; for (const c of L) { nh += (c.segs + 3) ** 2; nc += (c.segs + 1) ** 2 * 3; }
  const ph = F.photos(), t = F.place(w), o = F.room(nc * 8 + nh * 4 + L.length * 12), h = o + nc * 8, q = h + nh * 4; new Int32Array(F.b, q, L.length * 3).set(L.flatMap((c) => [c.i, c.j, c.segs])); F.E.cells(F.p, ph, w.real.gainS, T, q, L.length, h, o); F.views();
  const H = new Float32Array(F.b, h, nh).slice(), C = new Float64Array(F.b, o, nc).slice(); F.E.hfree(o); F.E.hfree(t); nh = nc = 0;
  return L.map((c) => { const a = nh, b = nc; nh += (c.segs + 3) ** 2; nc += (c.segs + 1) ** 2 * 3; return { H: H.subarray(a, nh), C: C.subarray(b, nc) }; });
}
// World.rawHeight at points (P: x, z pairs), as it gives them (doubles)
export function rawHeights(w, P) {
  const n = P.length >> 1, F = fieldOf(w.real), H = new Float64Array(n), js = (k) => { H[k] = w.rawHeight(P[k * 2], P[k * 2 + 1]); }; if (!F || !n) { for (let k = 0; k < n; k++) js(k); return H; }
  const { E } = F, p = F.room(n * 24), o = p + n * 16, t = F.place(w); new Float64Array(F.b, p, n * 2).set(P); const miss = E.points(F.p, p, n, o); F.views(); H.set(new Float64Array(F.b, o, n)); E.hfree(t); E.hfree(p);
  if (miss) for (let k = 0; k < n; k++) if (H[k] !== H[k]) js(k); return H;
}
// layout/rules.js latticeHeights: the hi grid's points of a chunk's lattice, then the measured ground's residuals between them
export function latticeK(w, grid, lat, js) {
  const F = fieldOf(w.real); if (!F) return js(w, grid, lat);
  const f = grid.f || 0, nf = f ? (lat.ni - 1) * f + 1 : 0, mf = f ? (lat.nj - 1) * f + 1 : 0, o = lat.ni * lat.nj, G = new Float32Array(o + nf * mf), R = w.real.fine;
  heightGrid(w, G.subarray(0, o), { x0: grid.x0, z0: grid.z0, sx: grid.sp, i0: lat.i0, j0: lat.j0, ni: lat.ni, nj: lat.nj, snap: true });
  if (f) { const p = F.room(nf * mf * 4), t = F.place(w); F.E.fineGrid(F.p, R.x0, R.z0, R.sp, lat.i0 * f, lat.j0 * f, nf, mf, p); F.views(); G.set(new Float32Array(F.b, p, nf * mf), o); F.E.hfree(t); F.E.hfree(p); }
  return G;
}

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
