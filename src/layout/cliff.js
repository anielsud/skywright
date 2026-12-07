// Cliff detail (#565, #594's follow-up): a place's fine cliff heights (tools/realworld/cliffs.py: cliff.bin.gz, USGS 3DEP
// (swissALTI3D at Lauterbrunnen, #597) on a sp / 8 = 2.44 m lattice, only where the ground is steep and away from roads, rails and pads, faded to 0 round
// it) added to the layout's chunks: their heights lifted by it, and more points where it bends, so the walls get real
// ledges and sheer faces near the camera, today's mesh further off. Pure (no three.js, no World): the stream workers
// run meshCliff (layoutWork.js), the page slices each chunk's part of the asset (cliffJob) and adds the chunks the
// cliffs reach past the layout's extent as ground-only ones (runtime.js). Not in MESH_CODE: the bake's fine points are
// used as they are, the cliff's own are added to them here (so no place's baked layout changes with this file).
//
// Levels (Settings > Cliff detail, CLIFF.level; Auto: Low at Low, Full above; #584's per-feature knob):
//  0 Off   today's mesh.
//  1 Low   the fine level (within FINE_D, 900 m) to 4.88 m where the rock bends; the coarse level lifted only.
//  2 Full  the fine level to 2.44 m; the coarse level (to LOAD_D, 2.5 km) to 9.77 m.
// A point at spacing s (9.77, 4.88, 2.44 m: 4, 2, 1 lattice steps) is kept where the cliff's height there is more than
// TOL[level] off the 2s lattice's bilinear (a wavelet's detail): points go where the ledges are, not on smooth slopes.
// Physics reads the fine mesh (runtime.js physAt), so it stands on what's drawn near the camera at every level.
// On the layout's outer edge (edgeH: today's terrain's heights) the lift fades to 0 over EDGE_FADE m, so the two meet.
import Delaunator from '../../vendor/layout/delaunator.js';
import Constrainautor from '../../vendor/layout/constrainautor.mjs';
import { meshChunk, latticeOf } from './mesh.js';
import { latticeGround } from './rules.js';
import { unpackMesh, pointsFrom } from './meshPack.js';
import { KIND } from './format.js';

export const CLIFF = { level: 'auto' }; // (main.js: settings.cliffDetail)
// the level a World of this tier gets: 0 off, 1 low, 2 full
export const cliffLevel = (tier, set = CLIFF.level) => (set === 'auto' || set == null ? (tier === 'low' ? 1 : 2) : Math.max(0, Math.min(2, +set || 0)));
const EDGE_FADE = 40, CLEAR = 0.45; // (m; a new point's clearance from the chunk's own points, in spacings)
// per level (1 low, 2 full) and mesh level: the finest spacing (lattice steps) and the detail it must show (m)
const PLAN = { 1: { fine: [2, 0.8], coarse: null }, 2: { fine: [1, 0.6], coarse: [4, 1.0] } }; // (a 500 m wall chunk, fine: ~1.8k tris without, Low ~8k, Full ~20k; coarse: ~1k, Full ~2.6k)

// ---- the asset
// cliff.bin: 'SKC1', uint32 header length, JSON header { v, sub, sp, x0, z0, q, n }, int32 [ci, cj] per cell, int16
// [sub * sub] per cell, rows as steps, in two byte planes (tools/realworld/cliffs.py)
export function decodeCliff(bytes, size = 500) {
  if (String.fromCharCode(...bytes.subarray(0, 4)) !== 'SKC1') throw new Error('cliff.bin: bad header');
  const hl = new DataView(bytes.buffer, bytes.byteOffset).getUint32(4, true), hdr = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + hl)));
  const body = bytes.slice(8 + hl), n = hdr.n, K = new Int32Array(body.buffer, 0, n * 2), sub = hdr.sub, nv = n * sub * sub, lo = new Uint8Array(body.buffer, n * 8, nv), hi = new Uint8Array(body.buffer, n * 8 + nv, nv), D = new Int16Array(nv);
  for (let r = 0; r < nv; r += sub) { let v = 0; for (let i = r; i < r + sub; i++) { const d = (lo[i] | (hi[i] << 8)) << 16 >> 16; v = i === r ? d : v + d; D[i] = v; } } // (each row: its first value, then steps; the low bytes, then the high: cliffs.py)
  const f = hdr.sp / hdr.sub, cl = { ...hdr, f, K, D, size, chunks: new Map() };
  // each chunk's cells (a cell's lattice points reach into the chunks it touches)
  for (let c = 0; c < n; c++) { const x0 = hdr.x0 + K[c * 2] * hdr.sp, z0 = hdr.z0 + K[c * 2 + 1] * hdr.sp;
    for (let ix = Math.floor((x0 - f) / size); ix <= Math.floor((x0 + hdr.sp + f) / size); ix++) for (let iz = Math.floor((z0 - f) / size); iz <= Math.floor((z0 + hdr.sp + f) / size); iz++) { const k = ix + ',' + iz; (cl.chunks.get(k) || cl.chunks.set(k, []).get(k)).push(c); } }
  return cl;
}
const CLIFFS = new Map(); // (place id -> decoded asset, or null: none)
// the places with a cliff.bin.gz (tools/realworld/cliffs.py REGIONS; not in meta.json: that's in the network bake's key)
export const CLIFF_PLACES = new Set(['canyon', 'lauterbrunnen']); // (#597: Lauterbrunnen's from swissALTI3D 2 m)
export async function loadCliff(id) {
  if (CLIFFS.has(id)) return CLIFFS.get(id); if (!CLIFF_PLACES.has(id)) { CLIFFS.set(id, null); return null; }
  let cl = null;
  try { const r = await fetch(`assets/real/${id}/cliff.bin.gz`); if (r.ok) { const s = new Blob([await r.arrayBuffer()]).stream().pipeThrough(new DecompressionStream('gzip')); cl = decodeCliff(new Uint8Array(await new Response(s).arrayBuffer())); } }
  catch (e) { console.warn('[cliff]', e?.message || e); }
  CLIFFS.set(id, cl); return cl;
}
export const cliffFor = (id) => CLIFFS.get(id) ?? null;
// the lift at (x, z) on the page (bilinear on the asset's lattice, 0 where none): what the layout adds to its chunks
// there, for what's placed on the ground once at load and must meet the drawn walls (the waterfalls' lips and feet,
// the streams' ribbons: waterfalls.js, streams.js). Not faded at the layout's outer edge (nothing placed is near it)
export function cliffSampler(cl) {
  if (!cl) return null;
  const { sub, sp, f, x0, z0, K, D, q, n } = cl, cell = new Map(); for (let c = 0; c < n; c++) cell.set(K[c * 2] * 1e5 + K[c * 2 + 1], c);
  const at = (I, J) => { const c = cell.get(Math.floor(I / sub) * 1e5 + Math.floor(J / sub)); return c === undefined ? 0 : D[c * sub * sub + (J - Math.floor(J / sub) * sub) * sub + (I - Math.floor(I / sub) * sub)] * q; };
  return (x, z) => { const fi = (x - x0) / f, fj = (z - z0) / f, I = Math.floor(fi), J = Math.floor(fj), u = fi - I, v = fj - J;
    return (at(I, J) * (1 - u) + at(I + 1, J) * u) * (1 - v) + (at(I, J + 1) * (1 - u) + at(I + 1, J + 1) * u) * v; };
}

// a chunk's part of the asset for its mesh job (null: no cliff there, or nothing to do at this level): the lift (m) on
// the lattice points over the chunk and one round it, and the plan
export function cliffJob(cl, ix, iz, level, lv) {
  if (!cl || !lv) return null; const cs = cl.chunks.get(ix + ',' + iz); if (!cs) return null;
  const S = cl.size, f = cl.f, sub = cl.sub, I0 = Math.floor((ix * S - cl.x0) / f) - 1, J0 = Math.floor((iz * S - cl.z0) / f) - 1, n = Math.ceil(S / f) + 3, R = new Float32Array(n * n);
  for (const c of cs) { const ci = cl.K[c * 2] * sub - I0, cj = cl.K[c * 2 + 1] * sub - J0, o = c * sub * sub;
    for (let j = 0; j < sub; j++) { const jj = cj + j; if (jj < 0 || jj >= n) continue; for (let i = 0; i < sub; i++) { const ii = ci + i; if (ii >= 0 && ii < n) R[jj * n + ii] = cl.D[o + j * sub + i] * cl.q; } } }
  return { x0: cl.x0, z0: cl.z0, f, I0, J0, n, R, plan: PLAN[lv]?.[level] ?? null };
}

// ---- in the worker
// meshChunk's mesh with the cliff: the fine level from the bake's points (or its own, worked out first) with the cliff's
// added, the coarse level triangulated again with them; every point lifted. cj: cliffJob's (null: meshChunk's as is)
export function meshCliff(L, grid, G, level, edgeH, baked, cj) {
  const pts = baked ? pointsFrom(unpackMesh(baked)) : null;
  if (!cj) return meshChunk(L, grid, G, level, edgeH, pts ? { pts } : {});
  const t0 = performance.now(), lift = liftOf(L, cj, edgeH), plan = cj.plan;
  let m, added = 0;
  if (level === 'fine' && plan) {
    let B = pts; if (!B) { const keep = {}; meshChunk(L, grid, G, 'fine', edgeH, { keep }); B = pointsFrom(keep.pts); } // (no baked points: the chunk's own, kept from a first pass)
    added = addPoints(L, cj, lift, plan, B.PX, B.PZ, (X, Z) => { B.PX.push(X); B.PZ.push(Z); B.kinds.push(0); }, B.E);
    m = meshChunk(L, grid, G, 'fine', edgeH, { pts: B });
  } else {
    m = meshChunk(L, grid, G, level, edgeH, pts ? { pts } : {});
    if (level === 'coarse' && plan) added = retri(L, grid, G, m, cj, lift, plan);
  }
  lifted(m, lift);
  m.stats.cliff = { added, ms: performance.now() - t0 - (m.stats.totalMs || 0) };
  return m;
}

// the lift at (x, z): the asset's height bilinear on its lattice, faded to 0 towards the layout's outer edge
function liftOf(L, cj, edgeH) {
  const { x0, z0, f, I0, J0, n, R } = cj, S = L.size, sides = edgeH ? ['w', 'e', 's', 'n'].filter((s) => edgeH[s]) : [], corners = edgeH?.c ? edgeH.c.map((h, k) => (h == null ? null : [L.x0 + (k & 1 ? S : 0), L.z0 + (k & 2 ? S : 0)])).filter(Boolean) : [];
  const fade = (x, z) => { let d = Infinity; for (const s of sides) d = Math.min(d, s === 'w' ? x - L.x0 : s === 'e' ? L.x0 + S - x : s === 's' ? z - L.z0 : L.z0 + S - z); for (const [cx, cz] of corners) d = Math.min(d, Math.hypot(x - cx, z - cz)); if (d >= EDGE_FADE) return 1; if (d <= 0) return 0; const t = d / EDGE_FADE; return t * t * (3 - 2 * t); };
  return (x, z) => { const fi = (x - x0) / f - I0, fj = (z - z0) / f - J0, i = Math.max(0, Math.min(n - 2, Math.floor(fi))), j = Math.max(0, Math.min(n - 2, Math.floor(fj))), u = fi - i, v = fj - j, k = j * n + i;
    const h = (R[k] * (1 - u) + R[k + 1] * u) * (1 - v) + (R[k + n] * (1 - u) + R[k + n + 1] * u) * v; return h && (sides.length || corners.length) ? h * fade(x, z) : h; };
}

// the lattice's points worth a vertex, inside the chunk (a metre in from its edge) and clear of its points and edges (cm,
// as mesh.js gathers them): put(X, Z) each. A point at spacing s (from 4 lattice steps down to plan[0]) where the lift
// is more than plan[1] off the 2s lattice's bilinear there
function addPoints(L, cj, lift, plan, PX, PZ, put, E = null) {
  const [smin, tol] = plan, { f, I0, J0, n } = cj, M = 100, X0 = Math.round(L.x0 * 100), Z0 = Math.round(L.z0 * 100), S = Math.round(L.size * 100);
  const C = 400, grid = new Map(), cell = (X, Z) => Math.floor(X / C) * 1e6 + Math.floor(Z / C), putG = (X, Z) => { const k = cell(X, Z); (grid.get(k) || grid.set(k, []).get(k)).push(X, Z); };
  for (let i = 0; i < PX.length; i++) putG(PX[i], PZ[i]);
  const segs = new Map(); if (E) for (const [a, b] of E) { const k = cell((PX[a] + PX[b]) / 2, (PZ[a] + PZ[b]) / 2); (segs.get(k) || segs.set(k, []).get(k)).push(a, b); }
  const near = (X, Z, d) => { const r = Math.ceil(d / C); for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { const L2 = grid.get((Math.floor(X / C) + a) * 1e6 + Math.floor(Z / C) + b); if (L2) for (let q = 0; q < L2.length; q += 2) if (Math.abs(L2[q] - X) < d && Math.abs(L2[q + 1] - Z) < d) return true; } return false; };
  const nearEdge = (X, Z, d) => { if (!E) return false; for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) { const L2 = segs.get((Math.floor(X / C) + a) * 1e6 + Math.floor(Z / C) + b); if (!L2) continue; for (let q = 0; q < L2.length; q += 2) { const p = L2[q], o = L2[q + 1], dx = PX[o] - PX[p], dz = PZ[o] - PZ[p], l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((X - PX[p]) * dx + (Z - PZ[p]) * dz) / l2)); if (Math.hypot(X - PX[p] - dx * t, Z - PZ[p] - dz * t) < d) return true; } } return false; };
  const H = (I, J) => lift(cj.x0 + I * f, cj.z0 + J * f); let added = 0;
  for (let s = 4; s >= smin; s >>= 1) { const s2 = s * 2, d = Math.max(60, CLEAR * s * f * 100);
    for (let J = Math.ceil((J0 + 1) / s) * s; J < J0 + n - 1; J += s) for (let I = Math.ceil((I0 + 1) / s) * s; I < I0 + n - 1; I += s) {
      if (I % s2 === 0 && J % s2 === 0) continue; // (on the coarser lattice: its own test, or the hi grid's points)
      const X = Math.round((cj.x0 + I * f) * 100), Z = Math.round((cj.z0 + J * f) * 100); if (X <= X0 + M || Z <= Z0 + M || X >= X0 + S - M || Z >= Z0 + S - M) continue;
      const h = H(I, J); if (!h) continue;
      const Ia = Math.floor(I / s2) * s2, Ja = Math.floor(J / s2) * s2, u = (I - Ia) / s2, v = (J - Ja) / s2, b = (H(Ia, Ja) * (1 - u) + H(Ia + s2, Ja) * u) * (1 - v) + (H(Ia, Ja + s2) * (1 - u) + H(Ia + s2, Ja + s2) * u) * v;
      if (Math.abs(h - b) <= tol || near(X, Z, d) || nearEdge(X, Z, 200)) continue;
      put(X, Z); putG(X, Z); added++; } }
  return added;
}

// the coarse level again with the cliff's points (every triangle ground there, only the chunk's edge fixed: mesh.js)
function retri(L, grid, G, m, cj, lift, plan) {
  const N0 = m.pos.length / 3, PX = [], PZ = [], Y = [], nat = [];
  for (let k = 0; k < N0; k++) { PX.push(Math.round(m.pos[k * 3] * 100)); PZ.push(Math.round(m.pos[k * 3 + 2] * 100)); Y.push(m.pos[k * 3 + 1]); nat.push(m.nat ? m.nat[k] : m.pos[k * 3 + 1]); }
  const g = latticeGround(grid, latticeOf(L, grid), G), add = [];
  const added = addPoints(L, cj, lift, plan, PX.slice(), PZ.slice(), (X, Z) => add.push(X, Z));
  if (!added) return 0;
  for (let q = 0; q < add.length; q += 2) { PX.push(add[q]); PZ.push(add[q + 1]); const y = g(add[q] / 100, add[q + 1] / 100); Y.push(y); nat.push(y); }
  const N = PX.length, coords = new Float64Array(N * 2); for (let k = 0; k < N; k++) { coords[k * 2] = PX[k] / 100; coords[k * 2 + 1] = PZ[k] / 100; }
  const del = new Delaunator(coords), con = new Constrainautor(del), X0 = Math.round(L.x0 * 100), Z0 = Math.round(L.z0 * 100), S = Math.round(L.size * 100);
  for (const side of [(i) => PZ[i] === Z0, (i) => PZ[i] === Z0 + S, (i) => PX[i] === X0, (i) => PX[i] === X0 + S]) { const s = []; for (let i = 0; i < N; i++) if (side(i)) s.push(i); s.sort((a, b) => PX[a] - PX[b] || PZ[a] - PZ[b]); for (let q = 0; q + 1 < s.length; q++) try { con.constrainOne(s[q], s[q + 1]); } catch { /* (as mesh.js: kept as triangulated) */ } }
  const T = del.triangles, nt = T.length / 3, idx = new Uint32Array(nt * 3);
  for (let t = 0; t < nt; t++) { const a = T[t * 3]; let b = T[t * 3 + 1], c = T[t * 3 + 2]; if ((PZ[c] - PZ[a]) * (PX[b] - PX[a]) - (PX[c] - PX[a]) * (PZ[b] - PZ[a]) > 0) { const s = b; b = c; c = s; } idx[t * 3] = a; idx[t * 3 + 1] = b; idx[t * 3 + 2] = c; }
  const pos = new Float32Array(N * 3), phys = new Float32Array(N); for (let k = 0; k < N; k++) { pos[k * 3] = PX[k] / 100; pos[k * 3 + 1] = Y[k]; pos[k * 3 + 2] = PZ[k] / 100; phys[k] = Y[k]; }
  m.pos = pos; m.phys = phys; m.idx = idx; m.nat = Float32Array.from(nat); m.tk = new Uint8Array(nt).fill(KIND.ground); m.ang = new Float32Array(nt); m.nrm = new Float32Array(N * 3); m.stats.tris = nt; m.stats.points = N;
  return added;
}

// every point lifted (drawn, physics, the natural ground under it) and the normals worked out again (mesh.js's way)
function lifted(m, lift) {
  const P = m.pos, N = P.length / 3; let any = false;
  for (let k = 0; k < N; k++) { const h = lift(P[k * 3], P[k * 3 + 2]); if (!h) continue; any = true; P[k * 3 + 1] += h; m.phys[k] += h; if (m.nat) m.nat[k] += h; }
  if (!any && m.nrm.some((v) => v)) return;
  const nrm = new Float32Array(N * 3), I = m.idx;
  for (let q = 0; q < I.length; q += 3) { const a = I[q], b = I[q + 1], c = I[q + 2], ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; for (const v of [a, b, c]) { nrm[v * 3] += nx; nrm[v * 3 + 1] += ny; nrm[v * 3 + 2] += nz; } }
  for (let k = 0; k < N; k++) { const l = Math.hypot(nrm[k * 3], nrm[k * 3 + 1], nrm[k * 3 + 2]) || 1; nrm[k * 3] /= l; nrm[k * 3 + 1] /= l; nrm[k * 3 + 2] /= l; }
  m.nrm = nrm;
}
