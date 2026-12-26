// The JavaScript kern/outer.h was ported from: src/tiles.js's outer tiles (build, World.bakeMaps, updateWaterDepth) and src/farfield.js
// (rebuild, buildCell, writeMask), a point at a time from World.height, RealData.waterAt and World.baseColor. W: a World.
import * as THREE from 'three';
import { toHalfFloat } from '../../../src/math3.js';
import { sampleTile } from '../../../src/ground.js';
import { clamp } from '../../../src/noise.js';

const inCore = (i, j) => i >= -2 && i <= 1 && j >= -2 && j <= 1;
export function bakeRef(W, Hp, R, pad, x0, z0, st, colour = true) {
  const n1 = R + 1, PW = n1 + 2 * pad, cs = W.size / W.coreK / W.q.bake, r1 = Math.max(1, Math.round(2 * cs / st)), r2 = Math.max(1, Math.round(10 * cs / st)), alb = new Uint8Array(n1 * n1 * 4), nor = new Uint8Array(n1 * n1 * 4), c = new THREE.Color(), n = new THREE.Vector3();
  const blur = (src, r) => { const a = new Float32Array(PW * PW), b = new Float32Array(PW * PW), M = PW - 1;
    for (let j = 0; j < PW; j++) { let acc = 0; for (let i = -r; i <= r; i++) acc += src[j * PW + Math.min(M, Math.max(0, i))]; for (let i = 0; i < PW; i++) { a[j * PW + i] = acc / (2 * r + 1); acc += src[j * PW + Math.min(M, i + r + 1)] - src[j * PW + Math.max(0, i - r)]; } }
    for (let i = 0; i < PW; i++) { let acc = 0; for (let j = -r; j <= r; j++) acc += a[Math.min(M, Math.max(0, j)) * PW + i]; for (let j = 0; j < PW; j++) { b[j * PW + i] = acc / (2 * r + 1); acc += a[Math.min(M, j + r + 1) * PW + i] - a[Math.max(0, j - r) * PW + i]; } } return b; };
  const b1 = blur(Hp, r1), b2 = blur(Hp, r2);
  for (let j = 0; j <= R; j++) for (let i = 0; i <= R; i++) { const k = j * n1 + i, p = (j + pad) * PW + i + pad, h = Hp[p];
    n.set(Hp[p - 1] - Hp[p + 1], 2 * st, Hp[p - PW] - Hp[p + PW]).normalize(); nor[k * 4] = (n.x * 0.5 + 0.5) * 255; nor[k * 4 + 1] = (n.y * 0.5 + 0.5) * 255; nor[k * 4 + 2] = (n.z * 0.5 + 0.5) * 255;
    if (colour) W.baseColor(x0 + i * st, z0 + j * st, h, 1 - n.y, c); else c.setRGB(0, 0, 0); const ao = clamp(1 - Math.max(0, b1[p] - h) * 0.04 - Math.max(0, b2[p] - h) * 0.006, 0.35, 1);
    alb[k * 4] = Math.min(255, c.r * 255); alb[k * 4 + 1] = Math.min(255, c.g * 255); alb[k * 4 + 2] = Math.min(255, c.b * 255); alb[k * 4 + 3] = ao * 255; }
  return { alb, nor };
}
export function tileRef(W, i, j, lod, texR) {
  const T = W.size / 4, x0 = i * T, z0 = j * T, R = texR / lod, st = T / R, segs = R / 2, n = segs + 1, H = new Float32Array(n * n), at = (x, z) => W.shoreSnap(W.height(x, z)), rv = W.real.riverHash?.size ? W.real : null; let any = false, low = Infinity, cut = 0;
  for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) { const x = x0 + a * 2 * st, z = z0 + b * 2 * st, k = b * n + a; H[k] = at(x, z); const rw = rv && rv.waterAt(x, z, 2 * st); if (rw != null && H[k] > rw - 1) { H[k] = rw - 1; cut++; } if (H[k] > W.waterLevel + 0.5) any = true; if (H[k] < low) low = H[k]; }
  const t = { i, j, lod, segs, n, H, x0, z0, st: 2 * st, land: low > W.waterLevel + 20, cut, maps: null }; if (!any) return t;
  const pad = Math.max(1, Math.round(10 * (W.size / W.coreK / W.q.bake) / st)) + 1 /* (as wide as the World's own) */, PW = R + 1 + 2 * pad, Hp = new Float32Array(PW * PW); for (let b = 0; b < PW; b++) for (let a = 0; a < PW; a++) Hp[b * PW + a] = at(x0 + (a - pad) * st, z0 + (b - pad) * st); for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) Hp[(b * 2 + pad) * PW + a * 2 + pad] = H[b * n + a];
  t.maps = bakeRef(W, Hp, R, pad, x0, z0, st); return t;
}
export function tileMeshRef(H, n, x0, z0, st) {
  const pos = [], idx = [], at = (e, m) => (e === 0 ? m : e === 1 ? (n - 1) * n + m : e === 2 ? m * n : m * n + n - 1); for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) pos.push(x0 + a * st, H[b * n + a], z0 + b * st); for (let e = 0; e < 4; e++) for (let m = 0; m < n; m++) { const k = at(e, m) * 3; pos.push(pos[k], pos[k + 1] - 60, pos[k + 2]); }
  for (let b = 0; b < n - 1; b++) for (let a = 0; a < n - 1; a++) { const A = b * n + a, B = A + n; idx.push(A, B, A + 1, B, B + 1, A + 1); } for (let e = 0; e < 4; e++) for (let m = 0; m < n - 1; m++) { const t0 = at(e, m), t1 = at(e, m + 1), s0 = n * n + e * n + m, s1 = s0 + 1; idx.push(t0, s0, t1, t1, s0, s1, t0, t1, s0, t1, s1, s0); } return { P: Float32Array.from(pos), I: Uint16Array.from(idx) };
}
// the far land round (x, z), its reach R tiles: its cells in the order they are drawn, each { i, j, segs, sec, pos, nrm, col, land }
export function farRef(W, x, z, R) {
  const T = W.size / 4, cx = x / T, cz = z / T, L = []; for (let i = Math.floor(cx - R); i <= Math.ceil(cx + R); i++) for (let j = Math.floor(cz - R); j <= Math.ceil(cz + R); j++) { const d = Math.hypot(i + 0.5 - cx, j + 0.5 - cz); if (inCore(i, j) || d > R || d < 2.5) continue; L.push({ i, j, d, segs: d <= 7.5 ? 8 : d <= 13 ? 4 : 2, sec: Math.min(63, Math.floor(((Math.atan2(j + 0.5 - cz, i + 0.5 - cx) / (2 * Math.PI)) + 1) % 1 * 64)) }); }
  L.sort((a, b) => a.d - b.d); L.sort((a, b) => a.sec - b.sec); return L;
}
export function cellRef(W, { i, j, segs }) {
  const T = W.size / 4, st = T / segs, n = segs + 1, P = n + 2, x0 = i * T, z0 = j * T, wl = W.waterLevel, RD = W.real, nv = n * n + 4 * n, H = new Float32Array(P * P), pos = new Float32Array(nv * 3), nrm = new Int8Array(nv * 4), col = new Uint8Array(nv * 4), c = new THREE.Color(), nn = new THREE.Vector3(); let land = true; RD.zMax = segs >= 4 ? 8 : 6;
  for (let k = 0; k < H.length; k++) H[k] = W.height(x0 + (k % P - 1) * st, z0 + (Math.floor(k / P) - 1) * st);
  for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) { const k = b * n + a, p = (b + 1) * P + a + 1, h = H[p], X = x0 + a * st, Z = z0 + b * st; nn.set(H[p - 1] - H[p + 1], 2 * st, H[p - P] - H[p + P]).normalize(); RD.color(X, Z, c); c.convertSRGBToLinear();
    pos.set([X, h < wl ? Math.min(h, wl - 100) : h, Z], k * 3); if (h < wl + 20) land = false; nrm.set([Math.round(nn.x * 127), Math.round(nn.y * 127), Math.round(nn.z * 127)], k * 4); col.set([c.r, c.g, c.b].map((v) => Math.min(255, Math.round(v * 255))), k * 4); }
  const drop = st * 0.5 + 100; [(m) => m, (m) => (n - 1) * n + m, (m) => m * n, (m) => m * n + n - 1].forEach((f, e) => { for (let m = 0; m < n; m++) { const s = f(m), k = n * n + e * n + m; pos.set([pos[s * 3], pos[s * 3 + 1] - drop, pos[s * 3 + 2]], k * 3); for (let q = 0; q < 4; q++) { nrm[k * 4 + q] = nrm[s * 4 + q]; col[k * 4 + q] = col[s * 4 + q]; } } });
  RD.zMax = 10; return { pos, nrm, col, land };
}
export function indexRef(segs) {
  const n = segs + 1, idx = []; for (let b = 0; b < segs; b++) for (let a = 0; a < segs; a++) { const A = b * n + a, B = (b + 1) * n + a; idx.push(A, B, A + 1, B, B + 1, A + 1); }
  [(m) => m, (m) => (n - 1) * n + m, (m) => m * n, (m) => m * n + n - 1].forEach((f, e) => { const base = n * n + e * n; for (let m = 0; m < n - 1; m++) { const t0 = f(m), t1 = f(m + 1), s0 = base + m, s1 = s0 + 1; idx.push(t0, s0, t1, t1, s0, s1, t0, t1, s0, t1, s1, s0); } }); return idx;
}
// the sea floor's texel at (x, z): the core's coarse grid, else the tile there, else the place's height
export function seaRef(W, tiles, x, z) { const G = W.ground, T = W.size / 4, fx = (x + G.half) / G.step, fz = (z + G.half) / G.step; const t = tiles.get(Math.floor(x / T) + ',' + Math.floor(z / T)); return toHalfFloat((fx >= 0 && fz >= 0 && fx < G.N && fz < G.N ? G.sampleCoarse(x, z) : t ? sampleTile(t, x, z) : W.height(x, z)) - W.waterLevel); }
export { inCore };
