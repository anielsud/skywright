// The compiled geometry kernels (kern/mesh.cpp, built by kern/build.sh into vendor/kern/mesh.js), called with plain arrays. Every thread
// that imports this has its own instance and memory (a worker, the page, Node), started at the first call, at once: no
// fetch, nothing to wait for. Without WebAssembly (or SIMD) each call runs its JavaScript twin, which gives the same bits
// (tools/test/kern.js holds the two together over New York's buildings).
import { WASM } from '../vendor/kern/mesh.js';

let E, H = 0; // (the instance's exports; null: none here. H: its free memory's start)
export const KERN = { on: true }; // (tests: off runs the twins)
function start() {
  try { const s = atob(WASM), b = new Uint8Array(s.length); for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i); E = new WebAssembly.Instance(new WebAssembly.Module(b)).exports; H = E.heap(); } catch (e) { E = null; console.warn('[kern] the JavaScript twins:', e?.message || e); }
}
export const kernels = () => { if (!KERN.on) return null; if (E === undefined) start(); return E; };
// room for n bytes at the free memory's start (views made after it: growing the memory drops the old ones)
const room = (n) => { const k = H + n - E.memory.buffer.byteLength; if (k > 0) E.memory.grow(Math.ceil(k / 65536)); return E.memory.buffer; };
const up = (o) => (o + 15) & ~15;

// a footprint's rings into memory at H, flat (x, z); their counts after them
function rings(P, holes) {
  let n = P.length; for (const h of holes) n += h.length;
  const nr = 1 + holes.length, c = H + n * 16, x = up(c + nr * 4), f = x + n * 8 + 16, b = room(n * 24 + nr * 4 + 256), D = new Float64Array(b, H, n * 2), C = new Int32Array(b, c, nr); let o = 0;
  const put = (R, i) => { C[i] = R.length; for (let k = 0; k < R.length; k++) { D[o++] = R[k][0]; D[o++] = R[k][1]; } };
  put(P, 0); for (let i = 0; i < holes.length; i++) put(holes[i], i + 1);
  return { b, nr, c, x, f: (f + 7) & ~7 };
}
export function obb(P) {
  if (!kernels()) return obbJS(P);
  const n = P.length, f = H + n * 16, b = room(n * 16 + 64), D = new Float64Array(b, H, n * 2); for (let k = 0; k < n; k++) { D[k * 2] = P[k][0]; D[k * 2 + 1] = P[k][1]; }
  if (!E.obb(H, n, f)) return null; const o = new Float64Array(b, f, 7); return { cx: o[0], cz: o[1], ux: o[2], uz: o[3], hl: o[4], hw: o[5], ar: o[6] };
}
export function obbJS(P) {
  let best = null;
  const n = P.length, step = Math.max(1, Math.floor(n / 24));
  for (let k = 0; k < n; k += step) {
    const a = P[k], c = P[(k + 1) % n], ex = c[0] - a[0], ez = c[1] - a[1], L = Math.hypot(ex, ez); if (L < 0.5) continue;
    const ux = ex / L, uz = ez / L;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const p of P) { const u = p[0] * ux + p[1] * uz, v = -p[0] * uz + p[1] * ux; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
    const ar = (u1 - u0) * (v1 - v0);
    if (!best || ar < best.ar) best = { ar, ux, uz, u0, u1, v0, v1 };
  }
  if (!best) return null;
  let { ux, uz } = best, hl = (best.u1 - best.u0) / 2, hw = (best.v1 - best.v0) / 2;
  const um = (best.u0 + best.u1) / 2, vm = (best.v0 + best.v1) / 2;
  const cx = um * ux - vm * uz, cz = um * uz + vm * ux;
  if (hw > hl) { [hl, hw] = [hw, hl]; [ux, uz] = [-uz, ux]; }
  return { cx, cz, ux, uz, hl, hw, ar: best.ar };
}
// (occlusion.js inscribedBox: P, holes, b = obb(P), shrink; js: its twin)
export function inscribed(P, holes, b, shrink, js) {
  if (b.hw - shrink < 1.5) return null;
  if (!kernels()) return js(P, holes, b, shrink);
  const r = rings(P, holes), F = new Float64Array(r.b, r.f, 11); F[0] = b.cx; F[1] = b.cz; F[2] = b.ux; F[3] = b.uz; F[4] = b.hl; F[5] = b.hw; F[6] = shrink;
  if (!E.inscribed(H, r.c, r.nr, r.f, r.x, r.f + 56)) return null;
  return { cx: F[7], cz: F[8], ux: b.ux, uz: b.uz, hl: F[9], hw: F[10] };
}
// (src/gfx/quats.js quats, int8 to int8; js: its twin)
export function quats8(N, n, js) {
  if (!kernels()) return js(N, 0, n, new Int8Array(n * 4));
  const o = up(H + n * 3 + 4), b = room(n * 7 + 64); new Int8Array(b, H, n * 3).set(n * 3 === N.length ? N : N.subarray(0, n * 3)); E.quats8(H, n, o); return new Int8Array(b, o, n * 4).slice();
}

// A mesh in the kernels' memory while its boxes are worked out: P its positions (int16 xyz), I its indices (uint16 or
// uint32), F another list over the same vertices or null. One at a time: the next, or any call above, takes its place.
// Runs (R): per building [start, count, start, count] in a list.
export class MeshK {
  constructor(P, I, F = null) {
    this.P = P; this.I = I; this.F = F; this.k = !!kernels(); if (!this.k) return;
    this.p = H; this.i = up(H + P.byteLength); this.f = up(this.i + I.byteLength); this.o = up(this.f + (F ? F.byteLength : 0)); this.w = I.BYTES_PER_ELEMENT;
    const b = room(this.o - H + 65536); new Int16Array(b, this.p, P.length).set(P); new I.constructor(b, this.i, I.length).set(I); if (F) new F.constructor(b, this.f, F.length).set(F);
  }
  runs(R, out) { const o = up(this.o + R.byteLength), b = room(o - H + out + 64); new Uint32Array(b, this.o, R.length).set(R); return [b, o]; }
  // the box of the list's [s, s + n), of the first n vertices, of vertices [a, a + n): [x0, y0, z0, x1, y1, z1]
  box(s, n) { if (!this.k) return boxJS(this.P, this.I, s, n); E.boxOf(this.p, this.i, this.w, s, n, this.o); return [...new Float64Array(E.memory.buffer, this.o, 6)]; }
  vbox(a, n) { if (!this.k) return vboxJS(this.P, a, n); E.posBox(this.p + a * 6, n, this.o); return [...new Float64Array(E.memory.buffer, this.o, 6)]; }
  // occlusion.js binBounds over the list's [s, s + n) in k x k columns: its boxes, flat (js: its twin)
  bins(s, n, k, js) { if (!this.k) return js(this.P, this.I.subarray(s, s + n), n, k); const b = room(this.o - H + k * k * 48 + 64), m = E.binBounds(this.p, this.i, this.w, s, n, k, this.o); return new Float64Array(b, this.o, m * 6).slice(); }
  // each building's box over its two runs of the list from s, 6 a building
  boxes(R, s = 0) {
    const nb = R.length / 4; if (this.k) { const [b, o] = this.runs(R, nb * 48); E.partBoxes(this.p, this.i, this.w, s, this.o, nb, o); return new Float64Array(b, o, nb * 6).slice(); }
    const out = new Float64Array(nb * 6); for (let q = 0; q < nb; q++) { const a = boxJS(this.P, this.I, s + R[q * 4], R[q * 4 + 1]), c = boxJS(this.P, this.I, s + R[q * 4 + 2], R[q * 4 + 3]); for (let e = 0; e < 3; e++) { out[q * 6 + e] = Math.min(a[e], c[e]); out[q * 6 + 3 + e] = Math.max(a[e + 3], c[e + 3]); } } return out;
  }
  // each building's lowest and highest vertex over its two runs (far: of F), 2 a building (none: 0xffffffff, 0)
  spans(R, far = false) {
    const nb = R.length / 4, L = far ? this.F : this.I; if (this.k) { const [b, o] = this.runs(R, nb * 8); E.spans(far ? this.f : this.i, L.BYTES_PER_ELEMENT, this.o, nb, o); return new Uint32Array(b, o, nb * 2).slice(); }
    const out = new Uint32Array(nb * 2); for (let q = 0; q < nb; q++) { let a = 0xffffffff, c = 0; for (const e of [0, 2]) for (let i = R[q * 4 + e], z = i + R[q * 4 + e + 1]; i < z; i++) { const v = L[i]; if (v < a) a = v; if (v > c) c = v; } out[q * 2] = a; out[q * 2 + 1] = c; } return out;
  }
}
function boxJS(P, I, s, n) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let q = s; q < s + n; q++) { const v = I[q] * 3, x = P[v], y = P[v + 1], z = P[v + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  return [x0, y0, z0, x1, y1, z1];
}
function vboxJS(P, a, n) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let v = a * 3; v < (a + n) * 3; v += 3) { const x = P[v], y = P[v + 1], z = P[v + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  return [x0, y0, z0, x1, y1, z1];
}
