// The vehicle's paint bake, today's layout and the chase view's lists as JavaScript said them, before kern/vehicle.cpp (src/vehicleK.js) did: what it
// makes is held against this (vehiclek.js, simplifyk.js). opts as there; opts.key: the hangar's light as a function of a place (keyOf).
import * as THREE from 'three';
import { simplifyJS } from '../../../src/simplified.js';
import { LEAN } from '../../../src/gfx/layers/vehicleLean.js';
import { harvest, leanMap, paletteOf, real0, texMatrix, IDENT, VEH_LOD } from '../../../src/gfx/layers/vehicle.js';
// the hangar's light (gfx/layers/hangar.js keyFalloff's record) at a place
export const keyOf = (K) => (x, y, z) => { const lx = K[0] - x, ly = K[1] - y, lz = K[2] - z, d2 = Math.max(lx * lx + ly * ly + lz * lz, 0.01), id = 1 / Math.sqrt(d2), t = Math.min(1, Math.max(0, (-(lx * K[3] + ly * K[4] + lz * K[5]) * id - K[6]) / Math.max(1e-6, K[7] - K[6]))); return Math.min(1.5, (((K[8] * t * t * (3 - 2 * t)) / d2) * K[9] + K[10]) / K[11]); };
const _q = new THREE.Quaternion(), _z = new THREE.Vector3(0, 0, 1), _n = new THREE.Vector3();
export function layoutRef(g, ranges, opts) {
  const A = g.attributes, n = ranges.reduce((s, r) => s + r.vc, 0);
  const pos = new Float32Array(n * 3), tan = new Int16Array(n * 4), uv0 = new Float32Array(n * 2), uv1 = new Float32Array(n * 2), cu = new Float32Array(n * 20);
  const get = (a, i, k, d) => (a ? (k < a.itemSize ? a.getComponent(i, k) : d) : d);
  let o = 0, ri = 0;
  for (const r of ranges) {
    const lm = opts.key ? opts.mats[ri] : null, vm = opts.liv && !A.livPos && opts.livM ? opts.livM[ri] : null; ri++;
    for (let j = 0; j < r.vc; j++, o++) {
      const i = r.vs + j;
      pos[o * 3] = A.position.getX(i); pos[o * 3 + 1] = A.position.getY(i); pos[o * 3 + 2] = A.position.getZ(i);
      if (A.normal) _n.fromBufferAttribute(A.normal, i).normalize(); else _n.set(0, 0, 1);
      if (_n.z < -0.99999) _q.set(1, 0, 0, 0); else _q.setFromUnitVectors(_z, _n); // (the shortest arc from +Z: CONVENTIONS.md)
      if (_q.w < 0) _q.set(-_q.x, -_q.y, -_q.z, -_q.w);
      tan[o * 4] = Math.round(_q.x * 32767); tan[o * 4 + 1] = Math.round(_q.y * 32767); tan[o * 4 + 2] = Math.round(_q.z * 32767); tan[o * 4 + 3] = Math.round(_q.w * 32767);
      if (A.uv) { uv0[o * 2] = A.uv.getX(i); uv0[o * 2 + 1] = A.uv.getY(i); }
      const u1 = A.uv1 || A.uv; if (u1) { uv1[o * 2] = u1.getX(i); uv1[o * 2 + 1] = u1.getY(i); }
      const c = o * 20;
      cu[c] = get(A.color, i, 0, 1); cu[c + 1] = get(A.color, i, 1, 1); cu[c + 2] = get(A.color, i, 2, 1); cu[c + 3] = r.part;
      if (lm) { const x = pos[o * 3], y = pos[o * 3 + 1], z = pos[o * 3 + 2], k = opts.key(lm[0] * x + lm[4] * y + lm[8] * z + lm[12], lm[1] * x + lm[5] * y + lm[9] * z + lm[13], lm[2] * x + lm[6] * y + lm[10] * z + lm[14]); cu[c] *= k; cu[c + 1] *= k; cu[c + 2] *= k; }
      cu[c + 4] = A.pvRM ? A.pvRM.getX(i) : -1; cu[c + 5] = A.pvRM ? A.pvRM.getY(i) : 0;
      cu[c + 6] = A.livMaskA ? A.livMaskA.getX(i) : A.relK ? A.relK.getX(i) : opts.partK; cu[c + 7] = 0;
      cu[c + 8] = get(A.cabinLight, i, 0, 1); cu[c + 9] = get(A.cabinLight, i, 1, 0); cu[c + 10] = get(A.cabinLight, i, 2, 1); cu[c + 11] = get(A.cabinLight, i, 3, 0);
      cu[c + 12] = get(A.cabinSun, i, 0, 1); cu[c + 13] = get(A.cabinSun, i, 1, 0); cu[c + 14] = get(A.cabinSun, i, 2, 0); cu[c + 15] = get(A.cabinSun, i, 3, 0);
      /* (a livery's frame is its livPos; a geometry without one: its position through opts.livM, the range's batch matrix
         (build below), else GL's default (0, 0, 0), as Classic reads; the relief's frame is the position) */
      const F = opts.liv ? A.livPos : A.position; if (F) { cu[c + 16] = F.getX(i); cu[c + 17] = F.getY(i); cu[c + 18] = F.getZ(i); }
      else if (vm) { const x = pos[o * 3], y = pos[o * 3 + 1], z = pos[o * 3 + 2]; cu[c + 16] = vm[0] * x + vm[4] * y + vm[8] * z + vm[12]; cu[c + 17] = vm[1] * x + vm[5] * y + vm[9] * z + vm[13]; cu[c + 18] = vm[2] * x + vm[6] * y + vm[10] * z + vm[14]; }
      cu[c + 19] = 0;
    }
  }
  return { buffers: [pos, tan, uv0, uv1, cu], n };
}
export function indicesRef(g, ranges, n) {
  const ix = g.index, total = ranges.reduce((s, r) => s + (ix ? r.ic : r.vc), 0), I = n > 65535 ? new Uint32Array(total) : new Uint16Array(total);
  let o = 0, base = 0;
  for (const r of ranges) {
    if (ix) { let lo = Infinity; for (let k = 0; k < r.ic; k++) lo = Math.min(lo, ix.getX(r.is + k)); const off = lo >= r.vs ? r.vs : 0; for (let k = 0; k < r.ic; k++) I[o++] = ix.getX(r.is + k) - off + base; }
    else for (let k = 0; k < r.vc; k++) I[o++] = base + k;
    base += r.vc;
  }
  return I;
}

// the chase view's index for a batch (VEH_LOD): each part's triangles simplified to within err m in the vehicle's frame
// (err over the part's scale in its own), numbered as indicesOf numbers them (each range's vertices after the last's)
export function lodRef(g, ranges, n, scales, err) {
  const ix = g.index, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, out = []; let base = 0, total = 0;
  const raw = [[P, 3], [N, 3], [U, 2]].every(([a, w]) => !a || (a.array instanceof Float32Array && !a.isInterleavedBufferAttribute && a.itemSize === w)); /* (plain floats: read from the arrays) */
  const wt = [VEH_LOD.nw, VEH_LOD.nw, VEH_LOD.nw, VEH_LOD.uw, VEH_LOD.uw], flags = VEH_LOD.seams ? ['ErrorAbsolute', 'Permissive'] : ['ErrorAbsolute'];
  for (let k = 0; k < ranges.length; k++) {
    const r = ranges[k];
    if (!ix || r.ic < 48) { const m = ix ? r.ic : r.vc, L = new Uint32Array(m); /* (small or unindexed: as it is) */
      if (ix) { let lo = Infinity; for (let j = 0; j < r.ic; j++) lo = Math.min(lo, ix.getX(r.is + j)); const off = lo >= r.vs ? r.vs : 0; for (let j = 0; j < r.ic; j++) L[j] = ix.getX(r.is + j) - off + base; }
      else for (let j = 0; j < r.vc; j++) L[j] = base + j;
      out.push(L); total += m; base += r.vc; continue; }
    let lo = Infinity; for (let j = 0; j < r.ic; j++) lo = Math.min(lo, ix.getX(r.is + j)); const off = lo >= r.vs ? r.vs : 0;
    const L = new Uint32Array(r.ic); for (let j = 0; j < r.ic; j++) L[j] = ix.getX(r.is + j) - off;
    const pos = new Float32Array(r.vc * 3), at = new Float32Array(r.vc * 5);
    if (raw) { pos.set(P.array.subarray(r.vs * 3, (r.vs + r.vc) * 3)); const n = N?.array, u = U?.array; for (let v = 0, s3 = r.vs * 3, s2 = r.vs * 2, q = 0; v < r.vc; v++, s3 += 3, s2 += 2, q += 5) { if (n) { at[q] = n[s3]; at[q + 1] = n[s3 + 1]; at[q + 2] = n[s3 + 2]; } if (u) { at[q + 3] = u[s2]; at[q + 4] = u[s2 + 1]; } } }
    else for (let v = 0; v < r.vc; v++) { const s0 = r.vs + v; pos[v * 3] = P.getX(s0); pos[v * 3 + 1] = P.getY(s0); pos[v * 3 + 2] = P.getZ(s0);
      if (N) { at[v * 5] = N.getX(s0); at[v * 5 + 1] = N.getY(s0); at[v * 5 + 2] = N.getZ(s0); } if (U) { at[v * 5 + 3] = U.getX(s0); at[v * 5 + 4] = U.getY(s0); } }
    let S = simplifyJS(L, pos, at, 5, wt, err / (scales[k] || 1), flags);
    if (!S.length) S = L; /* (a part simplified away: kept whole, never a hole) */
    const O = new Uint32Array(S.length); for (let j = 0; j < S.length; j++) O[j] = S[j] + base;
    out.push(O); total += O.length; base += r.vc;
  }
  const I = n > 65535 ? new Uint32Array(total) : new Uint16Array(total); let o = 0; for (const L of out) { I.set(L, o); o += L.length; }
  I.counts = out.map((L) => L.length / 3); /* (each range's triangles: the lean bake's runs) */
  return I;
}
/* what a palette multiplies each vertex's colour (3) and roughness and metalness (2) by: its texel there, as three samples it
   (v up, flipY rows from the top) */
function palFactors(pal, A, ranges) {
  const n = ranges.reduce((s, r) => s + r.vc, 0), C = new Float64Array(n * 3).fill(1), R = new Float64Array(n * 2).fill(1), q = pal[Object.keys(pal)[0]].t.channel === 1 ? A.uv1 || A.uv : A.uv;
  const U = new Float64Array(n * 2); if (q) { const w = q.itemSize, F = q.array instanceof Float32Array && !q.isInterleavedBufferAttribute && !q.normalized ? q.array : null; let o = 0; for (const r of ranges) for (let i = r.vs; i < r.vs + r.vc; i++) { U[o++] = F ? F[i * w] : q.getX(i); U[o++] = F ? F[i * w + 1] : q.getY(i); } }
  /* (each texel's numbers worked out once: 64 at most) */
  const lay = (p, out, nc, f) => { const { W, H, d } = p, T = new Float64Array(W * H * nc), flip = p.t.flipY; for (let k = 0; k < W * H; k++) f(T, k * nc, d, k * 4);
    for (let i = 0; i < n; i++) { const x = Math.min(W - 1, Math.max(0, Math.floor(U[i * 2] * W))), y = Math.min(H - 1, Math.max(0, Math.floor(U[i * 2 + 1] * H))), k = ((flip ? H - 1 - y : y) * W + x) * nc; out(i, T, k); } };
  if (pal.map) { const lin = pal.map.t.colorSpace === THREE.SRGBColorSpace; lay(pal.map, (i, T, k) => { C[i * 3] = T[k]; C[i * 3 + 1] = T[k + 1]; C[i * 3 + 2] = T[k + 2]; }, 3, (T, o, d, k) => { for (let c = 0; c < 3; c++) T[o + c] = lin ? sLin(d[k + c]) : d[k + c] / 255; }); }
  if (pal.roughnessMap) lay(pal.roughnessMap, (i, T, k) => { R[i * 2] = T[k]; }, 1, (T, o, d, k) => { T[o] = d[k + 1] / 255; });
  if (pal.metalnessMap) lay(pal.metalnessMap, (i, T, k) => { R[i * 2 + 1] = T[k]; }, 1, (T, o, d, k) => { T[o] = d[k + 2] / 255; });
  return { C, R };
}
const sLin = (b) => { const x = b / 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
/* the bake's source vertices for a geometry's ranges (numbered as layout numbers them: each range's after the last's).
   opts: mats (the hangar's light: range k's world-from-geometry matrix), light, livM (a livery batch without livPos:
   range k's batch matrix), skinM (range k's world-from-geometry matrix: the skin's uv1 scaled by the part's size) */
function leanSource(m, g, ranges, opts) {
  const A = g.attributes, { U, f } = harvest(m), n = ranges.reduce((s, r) => s + r.vc, 0);
  const src = { n, P: new Array(n * 3), N: new Array(n * 3), T: new Array(n * 2), L: new Array(n * 3).fill(0), C: new Array(n * 3), R: new Array(n * 2), part: new Array(n), mask: new Array(n) };
  const pal0 = paletteOf(m), pal = pal0 && palFactors(pal0, A, ranges), t = pal ? null : leanMap(m, opts.kind), aoT = t ? texMatrix(t) : IDENT, ch1 = t?.channel === 1, u1 = A.uv1 || A.uv, mask0 = U.livMask?.value ?? 0;
  const r0 = m.roughness ?? 1, m0 = m.metalness ?? 0;
  const wm = opts.win ? real0(m.map) : opts.kind === 'lean_skin_r' ? real0(m.roughnessMap) : null, wT = wm ? texMatrix(wm) : null, T2 = wm ? (src.T2 = new Array(n * 2)) : null; /* (the windows' uv: the map's channel and transform, unscaled) */
  /* (the cabin light, cabinLight.js: a corner whose light (1, 0, 1, 0) or sun (1, 0, 0, 0, while the sun bake is on) is not
     the default is inside the cabin; its triangles stay on today's program) */
  const cab = f.cabin && (A.cabinLight || A.cabinSun) ? (src.cab = new Array(n).fill(0)) : null, sun = !!U.uCabinSunBake?.value;
  let o = 0, ri = 0;
  for (const r of ranges) {
    const lm = opts.key ? opts.mats[ri] : null, vm = f.livery && !A.livPos && opts.livM ? opts.livM[ri] : null, sm = opts.skinM?.[ri];
    const su = f.skinUv && sm ? Math.hypot(sm[8], sm[9], sm[10]) : 1, sv = f.skinUv && sm ? Math.hypot(sm[0], sm[1], sm[2]) : 1; ri++;
    for (let j = 0; j < r.vc; j++, o++) {
      const i = r.vs + j, x = A.position.getX(i), y = A.position.getY(i), z = A.position.getZ(i);
      src.P[o * 3] = x; src.P[o * 3 + 1] = y; src.P[o * 3 + 2] = z;
      if (A.normal) _n.fromBufferAttribute(A.normal, i).normalize(); else _n.set(0, 0, 1);
      src.N[o * 3] = _n.x; src.N[o * 3 + 1] = _n.y; src.N[o * 3 + 2] = _n.z;
      let u = 0, v = 0; if (ch1) { if (u1) { u = u1.getX(i) * su; v = u1.getY(i) * sv; } } else if (A.uv) { u = A.uv.getX(i); v = A.uv.getY(i); }
      src.T[o * 2] = aoT[0] * u + aoT[3] * v + aoT[6]; src.T[o * 2 + 1] = aoT[1] * u + aoT[4] * v + aoT[7];
      if (T2) { let a = 0, b = 0; const q = wm.channel === 1 ? u1 : A.uv; if (q) { a = q.getX(i); b = q.getY(i); } T2[o * 2] = wT[0] * a + wT[3] * b + wT[6]; T2[o * 2 + 1] = wT[1] * a + wT[4] * b + wT[7]; }
      let k = 1; if (lm) k = opts.key(lm[0] * x + lm[4] * y + lm[8] * z + lm[12], lm[1] * x + lm[5] * y + lm[9] * z + lm[13], lm[2] * x + lm[6] * y + lm[10] * z + lm[14]);
      const C = A.color; src.C[o * 3] = (C ? C.getX(i) : 1) * k; src.C[o * 3 + 1] = (C && C.itemSize > 1 ? C.getY(i) : 1) * k; src.C[o * 3 + 2] = (C && C.itemSize > 2 ? C.getZ(i) : 1) * k;
      const pv = A.pvRM && A.pvRM.getX(i) >= 0; src.R[o * 2] = pv ? A.pvRM.getX(i) : r0; src.R[o * 2 + 1] = pv ? A.pvRM.getY(i) : m0;
      if (pal) { for (let c = 0; c < 3; c++) src.C[o * 3 + c] *= pal.C[o * 3 + c]; src.R[o * 2] *= pal.R[o * 2]; src.R[o * 2 + 1] *= pal.R[o * 2 + 1]; }
      src.part[o] = r.part; src.mask[o] = A.livMaskA ? Math.round(A.livMaskA.getX(i)) : mask0;
      if (cab) { const cl = A.cabinLight, cs = A.cabinSun; cab[o] = (cl && (cl.getX(i) !== 1 || cl.getY(i) !== 0 || cl.getZ(i) !== 1 || cl.getW(i) !== 0)) || (sun && cs && (cs.getX(i) !== 1 || cs.getY(i) !== 0 || cs.getZ(i) !== 0 || cs.getW(i) !== 0)) ? 1 : 0; }
      if (f.livery) { if (A.livPos) { src.L[o * 3] = A.livPos.getX(i); src.L[o * 3 + 1] = A.livPos.getY(i); src.L[o * 3 + 2] = A.livPos.getZ(i); }
        else if (vm) { src.L[o * 3] = vm[0] * x + vm[4] * y + vm[8] * z + vm[12]; src.L[o * 3 + 1] = vm[1] * x + vm[5] * y + vm[9] * z + vm[13]; src.L[o * 3 + 2] = vm[2] * x + vm[6] * y + vm[10] * z + vm[14]; } }
    }
  }
  return src;
}
export function paintRef(m, g, ranges, full, lod, opts) {
  const { U, f } = harvest(m), kind = opts.kind, win = kind.endsWith('_w'), c = m.color || new THREE.Color(1, 1, 1), glass = kind === 'lean_glass' || kind === 'lean_decal' || kind === 'lean_unlit';
  const mat = { diffuse: [c.r, c.g, c.b], cc: m.isMeshPhysicalMaterial ? m.clearcoat || 0 : 0, w: glass ? m.opacity ?? 1 : U.uGrime?.value ?? 0, many: opts.many, sub: opts.sub }, nLay = f.livery ? U.livN?.value ?? 0 : 0;
  return bake(leanSource(m, g, ranges, { ...opts, win }), mat, f.livery ? { layers: layersOf(U.livData.value.image.data, nLay) } : null, full, lod, opts.rt);
}
/* a layout cut down to the vertices some index lists use (the fallback triangles' mesh: #642 vehicles rest), the lists
   numbered again */
export function compactRef(lay, lists) {
  const n = lay.n, map = new Int32Array(n).fill(-1); let m = 0;
  for (const l of lists) for (let k = 0; k < l.length; k++) if (map[l[k]] < 0) map[l[k]] = m++;
  const buffers = lay.buffers.map((b) => { const w = b.length / n, o = new b.constructor(m * w); for (let i = 0; i < n; i++) { const j = map[i]; if (j >= 0) for (let c = 0; c < w; c++) o[j * w + c] = b[i * w + c]; } return o; });
  return { lay: { ...lay, buffers, n: m }, lists: lists.map((l) => Uint32Array.from(l, (v) => map[v])) };
}

/* ---- the bake ---- */
const EPS = 1e-6;
/* one layer's record (liveries.js compile: 6 RGBA32F texels a row) */
export function layersOf(data, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const r = (k) => [0, 1, 2, 3].map((c) => data[(i * 6 + k) * 4 + c]);
    const t0 = r(0), t1 = r(1), A = r(2), B = r(3), bmin = r(4), bmax = r(5);
    out.push({ t0, t1, A, B, bmin, bmax, type: Math.round(t0[0]), fl: Math.round(t0[1]), proj: Math.round(t0[2]) });
  }
  return out;
}

/* a layer over a triangle (corners p0, p1, p2 in livPos; n its unit normal there):
   { s: 0 } paints nothing; { s: 1, c, k } one colour c at coverage k all over; { s: 2 } varies inside it */
const OFF = { s: 0 }, EDGE = { s: 2 };
function overTri(l, p3, n) {
  const fold = (l.fl & 1) !== 0;
  if (fold) { const sx = p3.map((p) => Math.sign(p[0])); if (sx.some((s) => s > 0) && sx.some((s) => s < 0)) return boxMiss(l, p3.map((p) => [Math.abs(p[0]), p[1], p[2]])) ? OFF : EDGE; }
  const q = fold ? p3.map((p) => [Math.abs(p[0]), p[1], p[2]]) : p3;
  if (boxMiss(l, q)) return OFF;
  if (q.some((x) => x.some((v, k) => v < l.bmin[k] || v > l.bmax[k]))) return EDGE; /* (the box's own side crosses it) */
  const { A, B, t0, t1 } = l, proj = l.proj;
  if (l.type === 1) {
    const g = Math.hypot(A[0], A[1], A[2]), vs = q.map((x) => x[0] * A[0] + x[1] * A[1] + x[2] * A[2] + A[3]);
    const wave = Math.abs(t0[3]), w = B[3] + 1e-4 * g + EPS;
    let lo = Math.min(...vs) - wave, hi = Math.max(...vs) + wave;
    if (B[2] > 0) { const P = B[2]; if (hi - lo >= P * 0.5) return EDGE; const s = P * Math.floor(lo / P); lo -= s; hi -= s; if (hi >= P - w || lo <= w) return EDGE; }
    const cross = (e) => lo <= e + w && hi >= e - w;
    if (cross(B[0]) || cross(B[1])) return EDGE;
    const m = (lo + hi) / 2; return m >= B[0] && m <= B[1] ? { s: 1, c: t1.slice(0, 3), k: Math.min(1, Math.max(0, t1[3])) } : OFF;
  }
  if (l.type === 2) {
    if (proj === 3) return EDGE;
    const cell = q.map((x) => { const uv = proj === 0 ? [x[2], x[1]] : proj === 1 ? [x[0], x[2]] : [x[0], x[1]]; return [Math.floor((uv[0] - A[1]) / A[0]), Math.floor((uv[1] - A[2]) / A[0])]; });
    if (cell.some((c) => c[0] !== cell[0][0] || c[1] !== cell[0][1])) return EDGE;
    const par = (((cell[0][0] + cell[0][1]) % 2) + 2) % 2;
    return { s: 1, c: par < 0.5 ? t1.slice(0, 3) : B.slice(0, 3), k: Math.min(1, Math.max(0, t1[3])) };
  }
  const lo = [0, 1, 2].map((k) => Math.min(q[0][k], q[1][k], q[2][k])), hi = [0, 1, 2].map((k) => Math.max(q[0][k], q[1][k], q[2][k]));
  if (l.type === 3) {
    const u0 = (lo[2] - A[0]) / A[1], u1 = (hi[2] - A[0]) / A[1], w0 = proj === 0 ? (lo[1] - A[2]) / A[3] : lo[0] / A[3], w1 = proj === 0 ? (hi[1] - A[2]) / A[3] : hi[0] / A[3];
    return Math.max(u0, u1) > -0.03 && Math.min(u0, u1) < 1.01 && Math.max(w0, w1) > -1.16 && Math.min(w0, w1) < 1.16 ? EDGE : OFF;
  }
  if (l.type === 4) {
    const face = Math.abs(proj === 0 ? n[0] : proj === 1 ? n[1] : n[2]); if (face <= 0.15 - 1e-3) return OFF;
    const ax = proj === 0 ? [2, 1] : proj === 1 ? [0, 2] : [0, 1], hs = [Math.abs(A[2]) / 2, Math.abs(A[3]) / 2];
    const c = [A[0], A[1]];
    return hi[ax[0]] >= c[0] - hs[0] - EPS && lo[ax[0]] <= c[0] + hs[0] + EPS && hi[ax[1]] >= c[1] - hs[1] - EPS && lo[ax[1]] <= c[1] + hs[1] + EPS ? EDGE : OFF;
  }
  return OFF;
}
function boxMiss(l, q) { for (let k = 0; k < 3; k++) { const a = Math.min(q[0][k], q[1][k], q[2][k]), b = Math.max(q[0][k], q[1][k], q[2][k]); if (b < l.bmin[k] || a > l.bmax[k]) return true; } return false; }

/* a triangle's paint: { plain: true, c } (the livery's colour over it, from the base colour), or { c (the base: the layers
   before the first that varies), rows: [layer...] (the layers from there on that paint anything) } */
export function triPaint(layers, mask, base, p3, n) {
  let c = base, rows = null;
  for (let i = 0; i < layers.length; i++) {
    if (!(mask & (1 << i))) continue;
    const r = overTri(layers[i], p3, n);
    if (r.s === 0) continue;
    if (r.s === 1 && r.k >= 1 - EPS) { c = r.c; rows = null; continue; } /* (opaque all over: what was under it is gone) */
    if (r.s === 1 && !rows) { c = [0, 1, 2].map((k) => c[k] + (r.c[k] - c[k]) * r.k); continue; }
    (rows ||= []).push(i);
  }
  return rows ? { plain: false, c, rows } : { plain: true, c };
}

/* the normal's shortest arc from +Z (CONVENTIONS.md), int16 */
function quat(nx, ny, nz, out, o) {
  let x, y, z, w;
  if (nz < -0.99999) { x = 1; y = 0; z = 0; w = 0; } else { x = -ny; y = nx; z = 0; w = 1 + nz; const s = 1 / Math.hypot(x, y, z, w); x *= s; y *= s; w *= s; }
  out[o] = Math.round(x * 32767); out[o + 1] = Math.round(y * 32767); out[o + 2] = Math.round(z * 32767); out[o + 3] = Math.round(w * 32767);
}

/* subdivision: one level over tris (flat array of source indices, growing src), splitting the edges of the triangles mark(t)
   says (longer than min); returns { tris, par: the old index of each triangle left whole, else -1 }, or null when nothing
   splits. Midpoints by position key so both sides of a seam split alike */
function subdivide(src, tris, mark, min) {
  const P = src.P, pid = src.pid, E = 67108864, key = (a, b) => { const x = pid[a], y = pid[b]; return x < y ? x * E + y : y * E + x; };
  const len = (a, b) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
  const marked = new Set(), nt = tris.length / 3;
  for (let t = 0; t < nt; t++) { if (mark(t) !== 1) continue; const a = tris[t * 3], b = tris[t * 3 + 1], c = tris[t * 3 + 2]; if (len(a, b) > min) marked.add(key(a, b)); if (len(b, c) > min) marked.add(key(b, c)); if (len(c, a) > min) marked.add(key(c, a)); }
  for (let t = 0; t < nt; t++) { if (mark(t) !== 2) continue; const a = tris[t * 3], b = tris[t * 3 + 1], c = tris[t * 3 + 2]; marked.delete(key(a, b)); marked.delete(key(b, c)); marked.delete(key(c, a)); } /* (a fallback triangle keeps its edges whole) */
  if (!marked.size) return null;
  const mids = new Map(), mid = (a, b) => { const k = a < b ? a * E + b : b * E + a; let m = mids.get(k); if (m === undefined) { m = addMid(src, a, b, key(a, b)); mids.set(k, m); } return m; };
  const out = [], par = [], own = []; /* (own: each new triangle's parent: its range, #642 vehicles rest) */
  for (let t = 0; t < nt; t++) {
    const v0 = tris[t * 3], v1 = tris[t * 3 + 1], v2 = tris[t * 3 + 2], e0 = marked.has(key(v0, v1)), e1 = marked.has(key(v1, v2)), e2 = marked.has(key(v2, v0));
    const n = e0 + e1 + e2;
    if (!n) { out.push(v0, v1, v2); par.push(t); own.push(t); continue; }
    const v = [v0, v1, v2], e = [e0, e1, e2];
    if (n === 3) { const m0 = mid(v0, v1), m1 = mid(v1, v2), m2 = mid(v2, v0); out.push(v0, m0, m2, m0, v1, m1, m2, m1, v2, m0, m1, m2); par.push(-1, -1, -1, -1); own.push(t, t, t, t); continue; }
    if (n === 1) { const i = e.indexOf(true), a = v[i], b = v[(i + 1) % 3], c = v[(i + 2) % 3], m = mid(a, b); out.push(a, m, c, m, b, c); par.push(-1, -1); own.push(t, t); continue; }
    par.push(-1, -1, -1); own.push(t, t, t);
    const i = e.indexOf(false), a = v[(i + 1) % 3], b = v[(i + 2) % 3], c = v[i]; /* (marked: a-b and b-c; whole: c-a) */
    const m1 = mid(a, b), m2 = mid(b, c); out.push(m1, b, m2, a, m1, m2, a, m2, c);
  }
  return { tris: out, par, own };
}
/* the position ids (one per distinct position: both sides of a seam are one) */
export function positionIds(src) {
  const ids = new Map(), P = src.P, pid = (src.pid = []);
  for (let i = 0; i < src.n; i++) { const k = P[i * 3] + ',' + P[i * 3 + 1] + ',' + P[i * 3 + 2]; let v = ids.get(k); if (v === undefined) { v = ids.size; ids.set(k, v); } pid[i] = v; }
  src.pidN = ids.size; src.pidOf = new Map();
}
function addMid(src, a, b, ek) {
  const i = src.n++;
  let q = src.pidOf.get(ek); if (q === undefined) { q = src.pidN++; src.pidOf.set(ek, q); } src.pid[i] = q; /* (the same midpoint on both sides of a seam) */
  for (const [k, w] of [['P', 3], ['L', 3], ['C', 3], ['T', 2], ['R', 2], ...(src.T2 ? [['T2', 2]] : [])]) { const A = src[k]; for (let c = 0; c < w; c++) A[i * w + c] = (A[a * w + c] + A[b * w + c]) * 0.5; }
  const N = src.N; let x = N[a * 3] + N[b * 3], y = N[a * 3 + 1] + N[b * 3 + 1], z = N[a * 3 + 2] + N[b * 3 + 2]; const s = 1 / (Math.hypot(x, y, z) || 1); N[i * 3] = x * s; N[i * 3 + 1] = y * s; N[i * 3 + 2] = z * s;
  src.part[i] = src.part[a]; src.mask[i] = src.mask[a]; if (src.cab) src.cab[i] = src.cab[a] || src.cab[b];
  return i;
}

const triNormal = (L, a, b, c) => {
  const ux = L[b * 3] - L[a * 3], uy = L[b * 3 + 1] - L[a * 3 + 1], uz = L[b * 3 + 2] - L[a * 3 + 2], vx = L[c * 3] - L[a * 3], vy = L[c * 3 + 1] - L[a * 3 + 1], vz = L[c * 3 + 2] - L[a * 3 + 2];
  const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, s = Math.hypot(x, y, z); return [x / (s || 1), y / (s || 1), z / (s || 1), s / 2];
};
const pt = (L, i) => [L[i * 3], L[i * 3 + 1], L[i * 3 + 2]];

/* the bake: src (above), mat { diffuse [r, g, b], rough, metal, cc, w (grime k, or the glass's opacity) }, livery
   { layers, n } or null, full / lod triangle lists in source indices (lod may be null). Returns the lean vertex buffers
   and per index list the ranges by program slot (0 plain, 1-3 the edge programs, 4 fallback: source indices, today's
   mesh), plus counts */
/* the bake run at once (the flight's build, the hangar's meshes drawn by themselves) */
export function bake(src, mat, liv, full, lod, rt) { const g = bakeSteps(src, mat, liv, full, lod, rt); let r; while (!(r = g.next()).done); return r.value; }
/* the bake in steps (the hangar's repaint: vehicle.js leanStep runs it a few ms a frame): it yields every STEP triangles */
const STEP = 2048;
/* rt (optional, #642 vehicles rest): { full, lod } the triangle count of each range in full / lod (a parked plane's, a
   boat's): the result's runs then hold per program slot each range's triangle count, in the slot's order */
export function* bakeSteps(src, mat, liv, full, lod, rt) {
  const n0 = src.n, stats = { srcTris: full.length / 3, plainArea: 0, edgeArea: 0, fallbackTris: 0, subTris: 0, trimTris: 0, trimArea: 0 };
  const base = mat.diffuse, layers = liv?.layers || null;
  const paintOf = (a, b, c) => {
    if (!layers) return { plain: true, c: base };
    const m = src.mask[a] | 0; if (!m) return { plain: true, c: base };
    const L = src.L, n = triNormal(L, a, b, c);
    return triPaint(layers, m, base, [pt(L, a), pt(L, b), pt(L, c)], n);
  };
  /* the grey of a corner's colour (an edge triangle's corners multiply after the slots: one scalar) */
  const grey = (i) => { const C = src.C, r = C[i * 3], g = C[i * 3 + 1], b = C[i * 3 + 2]; return Math.abs(r - g) < 1e-3 && Math.abs(r - b) < 1e-3 ? r : -1; };
  const classify = function* (tris, par, old) { const out = []; for (let t = 0; t < tris.length / 3; t++) { if (t % STEP === STEP - 1) yield; if (par && par[t] >= 0) { out.push(old[par[t]]); continue; } const a = tris[t * 3], b = tris[t * 3 + 1], c = tris[t * 3 + 2], p = paintOf(a, b, c);
    if (!p.plain && (grey(a) < 0 || grey(b) < 0 || grey(c) < 0)) p.fall = true;
    else if (!p.plain && p.rows.length > 3) p.fall = p.many = true; /* (split further: MANY) */
    if (src.cab && (src.cab[a] || src.cab[b] || src.cab[c])) { p.fall = true; p.many = false; } /* (inside the cabin: its light is today's program's) */
    out.push(p); } return out; };
  /* (each triangle's range: rt's counts, carried through the subdivision) */
  const rangesOf = (counts) => { const g = []; counts.forEach((c, k) => { for (let j = 0; j < c; j++) g.push(k); }); return g; };
  let tris = Array.from(full), cls = yield* classify(tris), rg = rt ? rangesOf(rt.full) : null;
  /* subdivision of the edge triangles (not in a glass or an unliveried batch); then the ones more than 3 layers cross, alone */
  const many = mat.many ?? LEAN.many, sub = mat.sub ?? LEAN.sub; /* (another layer's vehicle: 0, leanOther: a merged parked plane's skin split that far grew 10-fold; its many-layer triangles stay fallback, #642 vehicles rest) */
  if (layers && sub + many > 0 && cls.some((p) => !p.plain && (!p.fall || (p.many && many)))) { positionIds(src); yield; }
  for (let lv = 0; layers && src.pid && lv < sub + many; lv++) {
    const mark = lv < sub ? (t) => (cls[t].fall && (!cls[t].many || !many) ? 2 : cls[t].plain ? 0 : 1) : (t) => (cls[t].many ? 1 : cls[t].fall ? 2 : 0);
    if (lv >= sub && !cls.some((p) => p.many)) break;
    const r = subdivide(src, tris, mark, LEAN.subMin);
    yield; if (!r) { if (lv < sub) continue; break; } tris = r.tris; if (rg) rg = r.own.map((t) => rg[t]); cls = yield* classify(tris, r.par, cls);
  }
  stats.tris = tris.length / 3;
  /* the lean vertices: a plain copy of a source vertex (its full paint: the triangles' colour at it), an edge copy per
     (vertex, base, rows) */
  const V = { n: 0, P: [], N: [], T: [], T2: [], L: [], c0: [], c1: [], c2: [] }, plainOf = new Map(), edgeOf = new Map();
  const put = (i, c, packed) => {
    const o = V.n++; V.P.push(src.P[i * 3], src.P[i * 3 + 1], src.P[i * 3 + 2]); V.N.push(src.N[i * 3], src.N[i * 3 + 1], src.N[i * 3 + 2]); V.T.push(src.T[i * 2], src.T[i * 2 + 1]); if (src.T2) V.T2.push(src.T2[i * 2], src.T2[i * 2 + 1]);
    V.c0.push(c[0], c[1], c[2], src.part[i]); V.c1.push(src.R[i * 2], src.R[i * 2 + 1], mat.cc, mat.w); V.c2.push(src.L[i * 3], src.L[i * 3 + 1], src.L[i * 3 + 2], packed); return o;
  };
  /* (a vertex's copies: a short list per source vertex, its colours compared, no string keys: a repaint's bake is in the
     hangar's frame) */
  const plainV = (i, c) => { let l = plainOf.get(i); if (l) for (const e of l) if (e[0] === c[0] && e[1] === c[1] && e[2] === c[2]) return e[3];
    const C = src.C, o = put(i, [c[0] * C[i * 3], c[1] * C[i * 3 + 1], c[2] * C[i * 3 + 2]], 128 * 32768); if (!l) plainOf.set(i, (l = [])); l.push([c[0], c[1], c[2], o]); return o; };
  const edgeV = (i, p) => { const r = p.rows, rw = r[0] + 32 * (r[1] ?? r[0]) + 1024 * (r[2] ?? r[1] ?? r[0]), c = p.c; let l = edgeOf.get(i);
    if (l) for (const e of l) if (e[3] === rw && e[0] === c[0] && e[1] === c[1] && e[2] === c[2]) return e[4];
    const kq = Math.min(255, Math.round(grey(i) * 128)), o = put(i, c, rw + kq * 32768); if (!l) edgeOf.set(i, (l = [])); l.push([c[0], c[1], c[2], rw, o]); return o; };
  const L = src.L;
  const emit = function* (tris, cls, area, rg, nr) {
    const R = [[], [], [], [], []], C = rg ? R.map(() => new Array(nr).fill(0)) : null;
    for (let t = 0; t < tris.length / 3; t++) {
      if (t % STEP === STEP - 1) yield;
      const a = tris[t * 3], b = tris[t * 3 + 1], c = tris[t * 3 + 2], ar = area ? triNormal(L, a, b, c)[3] : 0; let p = cls[t];
      /* (a triangle more than 3 layers cross that was split: its corners are not all today's, so it takes _e3 with its first 3) */
      if (p.fall && p.many && (a >= n0 || b >= n0 || c >= n0)) { p = { plain: false, c: p.c, rows: p.rows.slice(0, 3) }; if (area) { stats.trimTris++; stats.trimArea += ar; } }
      const k = p.fall ? 4 : p.plain ? 0 : p.rows.length; if (C) C[k][rg[t]]++;
      if (p.fall) { R[4].push(a, b, c); if (area) stats.fallbackTris++; continue; }
      if (p.plain) { R[0].push(plainV(a, p.c), plainV(b, p.c), plainV(c, p.c)); if (area && src.mask[a]) stats.plainArea += ar; continue; }
      R[p.rows.length].push(edgeV(a, p), edgeV(b, p), edgeV(c, p)); if (area) stats.edgeArea += ar;
    }
    if (C) R.runs = C;
    return R;
  };
  /* (subdivided midpoints are never in today's mesh: a fallback triangle was never split, its corners are source vertices < n0) */
  const nr = rt ? rt.full.length : 0, fullR = yield* emit(tris, cls, true, rg, nr), lodR = lod ? yield* emit(Array.from(lod), yield* classify(Array.from(lod)), false, rt?.lod ? rangesOf(rt.lod) : null, nr) : null;
  yield;
  stats.subTris = stats.tris - stats.srcTris; stats.n0 = n0; stats.verts = V.n;
  /* the buffers (vehicle_lean.mat's attributes) */
  const n = V.n, pos = new Float32Array(V.P), tan = new Int16Array(n * 4), uv = new Float32Array(V.T), cu = new Float32Array(n * 12), uv2 = src.T2 ? new Float32Array(V.T2) : null; /* (T2: a second map's uv, the windows) */
  for (let i = 0; i < n; i++) { quat(V.N[i * 3], V.N[i * 3 + 1], V.N[i * 3 + 2], tan, i * 4); for (let k = 0; k < 4; k++) { cu[i * 12 + k] = V.c0[i * 4 + k]; cu[i * 12 + 4 + k] = V.c1[i * 4 + k]; cu[i * 12 + 8 + k] = V.c2[i * 4 + k]; } }
  return { buffers: [pos, tan, uv, cu, ...(uv2 ? [uv2] : [])], n, full: fullR, lod: lodR, stats };
}
