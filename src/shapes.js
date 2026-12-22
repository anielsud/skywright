// The shape makers' inner loops over plain typed arrays (#642: partDetail.js built every fan, cut and loft in growing
// lists of numbers and Vector3s, copied into float arrays at the end). Each gives the lists' own numbers to the bit
// (tools/test/shapes.js keeps the list versions and compares).
import * as THREE from 'three';
import { mergeGeometries as three } from '../vendor/addons/BufferGeometryUtils.js';

const F32 = (a, w) => new THREE.BufferAttribute(a, w);
// an index as setIndex(list) makes it: 16 bits while every number in it fits
export function indexAttr(I) { let m = 0; for (let i = 0; i < I.length; i++) if (I[i] > m) m = I[i]; return F32(m >= 65535 ? (I instanceof Uint32Array ? I : new Uint32Array(I)) : new Uint16Array(I), 1); }
const triOf = (g) => { if (g.index) return g.index.array; const n = g.attributes.position.count, I = new Uint32Array(n); for (let i = 0; i < n; i++) I[i] = i; return I; };

// a geometry cut by a value a vertex (< 0: cut away), or null when nothing is
export function clip(geo, val) {
  let any = false; for (let i = 0; i < val.length; i++) if (val[i] < 0) { any = true; break; }
  if (!any) return null;
  const idx = triOf(geo), names = Object.keys(geo.attributes), src = names.map((k) => geo.attributes[k]), n0 = geo.attributes.position.count;
  const head = new Int32Array(n0).fill(-1), next = [], hi = [], ca = [], cb = [], out = new Uint32Array(idx.length * 2), poly = new Uint32Array(4); let m = 0;
  const cut = (a, b) => { // the vertex on the edge a-b (once an edge: a list per lower corner)
    const lo = a < b ? a : b, h = a < b ? b : a; for (let k = head[lo]; k >= 0; k = next[k]) if (hi[k] === h) return n0 + k;
    const k = ca.length; ca.push(a); cb.push(b); hi.push(h); next.push(head[lo]); head[lo] = k; return n0 + k;
  };
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i], b = idx[i + 1], c = idx[i + 2], A = val[a] < 0, B = val[b] < 0, C = val[c] < 0;
    if (!A && !B && !C) { out[m++] = a; out[m++] = b; out[m++] = c; continue; }
    if (A && B && C) continue;
    let p = 0; if (!A) poly[p++] = a; if (A !== B) poly[p++] = cut(a, b); if (!B) poly[p++] = b; if (B !== C) poly[p++] = cut(b, c); if (!C) poly[p++] = c; if (C !== A) poly[p++] = cut(c, a);
    for (let k = 1; k < p - 1; k++) { out[m++] = poly[0]; out[m++] = poly[k]; out[m++] = poly[k + 1]; }
  }
  const g = new THREE.BufferGeometry(), nc = ca.length;
  names.forEach((name, j) => {
    const S = src[j].array, s = src[j].itemSize, L = S.length, d = new Float32Array(L + nc * s), nrm = name === 'normal'; d.set(S);
    for (let k = 0; k < nc; k++) {
      const a = ca[k], b = cb[k], t = val[a] / (val[a] - val[b]), o = L + k * s;
      if (nrm) { const p = a * 3, q = b * 3, x = S[p] + (S[q] - S[p]) * t, y = S[p + 1] + (S[q + 1] - S[p + 1]) * t, z = S[p + 2] + (S[q + 2] - S[p + 2]) * t, l = Math.hypot(x, y, z) || 1; d[o] = x / l; d[o + 1] = y / l; d[o + 2] = z / l; }
      else for (let c = 0; c < s; c++) d[o + c] = S[a * s + c] + (S[b * s + c] - S[a * s + c]) * t;
    }
    g.setAttribute(name, F32(d, s));
  });
  g.setIndex(indexAttr(out.subarray(0, m))); return g;
}

// a small open-addressed table of int triples -> their number in order of arrival
const pow2 = (n) => { let c = 16; while (c < n * 2) c *= 2; return c; };
// Boundary of a geometry: directed edges a -> b of triangles whose reverse isn't in the mesh, with positions welded to
// 0.25 mm (revolve seams and primitive caps repeat vertices): { tri, weld, nw: welded points, edges: a, b, a, b.. in
// vertex numbers }
export function openEdges(geo) {
  const P = geo.attributes.position, n = P.count, weld = new Int32Array(n), K = new Int32Array(n * 3), tri = triOf(geo); let nw = 0;
  { const cap = pow2(n), T = new Int32Array(cap).fill(-1), M = cap - 1;
    for (let i = 0; i < n; i++) {
      const x = Math.round(P.getX(i) * 4e3) | 0, y = Math.round(P.getY(i) * 4e3) | 0, z = Math.round(P.getZ(i) * 4e3) | 0;
      let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791); h = (h ^ (h >>> 15)) & M;
      for (;;) { const j = T[h]; if (j < 0) { T[h] = nw; K[nw * 3] = x; K[nw * 3 + 1] = y; K[nw * 3 + 2] = z; weld[i] = nw++; break; } if (K[j * 3] === x && K[j * 3 + 1] === y && K[j * 3 + 2] === z) { weld[i] = j; break; } h = (h + 1) & M; }
    } }
  const m = tri.length, cap = pow2(m), T = new Int32Array(cap).fill(-1), M = cap - 1, A = new Uint32Array(m), B = new Uint32Array(m), WA = new Int32Array(m), WB = new Int32Array(m); let ne = 0;
  const slot = (a, b) => { let h = Math.imul(a, 73856093) ^ Math.imul(b, 19349663); h = (h ^ (h >>> 15)) & M; for (;;) { const j = T[h]; if (j < 0 || (WA[j] === a && WB[j] === b)) return h; h = (h + 1) & M; } };
  for (let t = 0; t < m; t += 3) for (let e = 0; e < 3; e++) {
    const a = tri[t + e], b = tri[t + (e + 1) % 3], wa = weld[a], wb = weld[b]; if (wa === wb) continue;
    const h = slot(wa, wb); let j = T[h]; if (j < 0) { T[h] = j = ne++; WA[j] = wa; WB[j] = wb; } A[j] = a; B[j] = b; // (the edge again: the later corners, its first place)
  }
  const E = new Uint32Array(ne * 2); let k = 0; for (let j = 0; j < ne; j++) if (T[slot(WB[j], WA[j])] < 0) { E[k++] = A[j]; E[k++] = B[j]; }
  return { tri, weld, nw, edges: E.subarray(0, k) };
}

// every hole closed with a fan from its centre (partDetail.js capHoles)
export function cap(geo) {
  const { tri, weld, edges: E, nw } = openEdges(geo); if (!E.length) return geo;
  const par = new Int32Array(nw); for (let i = 0; i < nw; i++) par[i] = i; const find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  for (let k = 0; k < E.length; k += 2) par[find(weld[E[k]])] = find(weld[E[k + 1]]);
  const no = new Int32Array(nw).fill(-1), of = new Int32Array(E.length / 2), cnt = []; for (let k = 0; k < of.length; k++) { const r = find(weld[E[k * 2]]); if (no[r] < 0) { no[r] = cnt.length; cnt.push(0); } of[k] = no[r]; cnt[no[r]]++; }
  const n = geo.attributes.position.count, nl = cnt.length, out = new Uint32Array(tri.length + of.length * 3); out.set(tri);
  // (loop by loop, each its edges in order)
  const at = new Int32Array(nl); for (let l = 1; l < nl; l++) at[l] = at[l - 1] + cnt[l - 1];
  for (let k = 0; k < of.length; k++) { const q = tri.length + 3 * at[of[k]]++; out[q] = E[k * 2 + 1]; out[q + 1] = E[k * 2]; out[q + 2] = n + of[k]; }
  const g = new THREE.BufferGeometry();
  for (const name of Object.keys(geo.attributes)) {
    if (name === 'normal') continue; const S = geo.attributes[name].array, s = geo.attributes[name].itemSize, d = new Float32Array(S.length + nl * s), sum = new Float64Array(nl * s); d.set(S);
    for (let k = 0; k < of.length; k++) for (let q = 0; q < s; q++) sum[of[k] * s + q] += S[E[k * 2] * s + q];
    for (let l = 0; l < nl; l++) for (let q = 0; q < s; q++) d[S.length + l * s + q] = sum[l * s + q] / cnt[l];
    g.setAttribute(name, F32(d, s));
  }
  g.setIndex(indexAttr(out)); g.computeVertexNormals(); return g;
}

// a wall t thick (partDetail.js shell); split: its outside and rim as group 0, its inside as group 1
export function thicken(geo, t, split) {
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const { tri, weld, edges: E, nw } = openEdges(geo), N = geo.attributes.normal, n = geo.attributes.position.count, wn = new Float32Array(nw * 3);
  for (let i = 0; i < n; i++) { const w = weld[i] * 3; wn[w] += N.getX(i); wn[w + 1] += N.getY(i); wn[w + 2] += N.getZ(i); }
  const len = new Float64Array(nw); for (let w = 0; w < nw; w++) len[w] = Math.hypot(wn[w * 3], wn[w * 3 + 1], wn[w * 3 + 2]) || 1;
  const g = new THREE.BufferGeometry();
  for (const k of Object.keys(geo.attributes)) {
    const S = geo.attributes[k].array, s = geo.attributes[k].itemSize, L = S.length, d = new Float32Array(L + n * s), pos = k === 'position', nrm = k === 'normal'; d.set(S);
    if (!pos && !nrm) d.set(S.subarray(0, n * s), L);
    else for (let i = 0; i < n; i++) { const w = weld[i], l = len[w]; for (let q = 0; q < s; q++) d[L + i * s + q] = pos ? S[i * s + q] - (wn[w * 3 + q] / l) * t : -wn[w * 3 + q] / l; }
    g.setAttribute(k, F32(d, s));
  }
  const m = tri.length, I = new Uint32Array(m * 2 + E.length * 3); I.set(tri); let q = m;
  for (let k = 0; k < E.length; k += 2) { const a = E[k], b = E[k + 1]; I[q++] = b; I[q++] = a; I[q++] = a + n; I[q++] = b; I[q++] = a + n; I[q++] = b + n; }
  const outer = q; for (let i = 0; i < m; i += 3) { I[q++] = tri[i] + n; I[q++] = tri[i + 2] + n; I[q++] = tri[i + 1] + n; }
  g.setIndex(indexAttr(I)); if (split) { g.addGroup(0, outer, 0); g.addGroup(outer, m, 1); }
  return g;
}

// closed loops joined into a skin (partDetail.js ringLoft)
export function loft(rings, capStart, capEnd) {
  const nr = rings.length, n = rings[0].length, caps = (capStart ? 1 : 0) + (capEnd ? 1 : 0), P = new Float32Array((nr * n + caps) * 3), I = new Uint32Array((nr - 1) * n * 6 + caps * n * 3); let q = 0, at = nr * n;
  for (const r of rings) for (let i = 0; i < r.length; i++) { const p = r[i]; P[q++] = p.x; P[q++] = p.y; P[q++] = p.z; }
  const ctr = (r) => { let x = 0, y = 0, z = 0; for (let i = 0; i < r.length; i++) { const p = r[i]; x += p.x; y += p.y; z += p.z; } const s = 1 / r.length; return [x * s, y * s, z * s]; };
  // (b - a) x (c - a) . d
  const side = (a, b, c, dx, dy, dz) => { const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z; return (uy * vz - uz * vy) * dx + (uz * vx - ux * vz) * dy + (ux * vy - uy * vx) * dz; };
  const k = Math.floor((nr - 1) / 2), A = rings[k][0], c0 = ctr(rings[k]), turn = side(A, rings[k][1], rings[k + 1][1], A.x - c0[0], A.y - c0[1], A.z - c0[2]) < 0; q = 0;
  for (let j = 0; j < nr - 1; j++) for (let i = 0; i < n; i++) {
    const a = j * n + i, b = j * n + ((i + 1) % n), c = b + n, d = a + n;
    I[q] = a; I[q + 1] = turn ? c : b; I[q + 2] = turn ? b : c; I[q + 3] = a; I[q + 4] = turn ? d : c; I[q + 5] = turn ? c : d; q += 6;
  }
  const end = (j, j2) => {
    const c = ctr(rings[j]), o = ctr(rings[j2]), C = { x: c[0], y: c[1], z: c[2] }, flip = side(C, rings[j][1], rings[j][0], c[0] - o[0], c[1] - o[1], c[2] - o[2]) < 0; P[at * 3] = c[0]; P[at * 3 + 1] = c[1]; P[at * 3 + 2] = c[2];
    for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + ((i + 1) % n); I[q++] = at; I[q++] = flip ? a : b; I[q++] = flip ? b : a; } at++;
  };
  if (capStart) end(0, 1); if (capEnd) end(nr - 1, nr - 2);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', F32(P, 3)); g.setIndex(indexAttr(I)); g.computeVertexNormals(); return g;
}

// Zero-length normals (degenerate tips, collapsed rings) turn into NaN in the lighting shader, and bloom smears a NaN
// pixel into a black block: give them the direction away from the geometry's centre instead.
export function fixNormals(g) {
  const n = g.attributes.normal, p = g.attributes.position; if (!n) return g;
  const A = n.array instanceof Float32Array && n.itemSize === 3 && !n.isInterleavedBufferAttribute ? n.array : null; let c = null;
  for (let i = 0; i < n.count; i++) {
    if (A) { const x = A[i * 3], y = A[i * 3 + 1], z = A[i * 3 + 2], s = x * x + y * y + z * z; if (s > 1e-11 && s < Infinity) continue; }
    const l = Math.hypot(n.getX(i), n.getY(i), n.getZ(i)); if (l > 1e-6 && Number.isFinite(l)) continue;
    if (!c) { g.computeBoundingBox(); c = g.boundingBox.getCenter(new THREE.Vector3()); }
    const d = new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i)).sub(c); if (d.lengthSq() < 1e-12) d.set(0, 1, 0); d.normalize();
    n.setXYZ(i, d.x, d.y, d.z);
  }
  n.needsUpdate = true; return g;
}

const shifted = (A, k, at, I, o) => { for (let i = 0; i < k; i++) I[o + i] = A[i] + at; };
// three's mergeGeometries for plain indexed geometries that carry the same attributes; anything else goes to three's own
export function mergeGeometries(L, groups = false) {
  const names = Object.keys(L[0]?.attributes || {}), first = L[0]?.attributes;
  if (groups || !names.length || !first.position || !L.every((g) => g.index && !Object.keys(g.morphAttributes).length && Object.keys(g.attributes).length === names.length
    && names.every((k) => { const a = g.attributes[k], b = first[k]; return a && !a.isInterleavedBufferAttribute && a.array.constructor === b.array.constructor && a.itemSize === b.itemSize && a.normalized === b.normalized && a.gpuType === b.gpuType && a.array.length === a.count * a.itemSize; }))) return three(L, groups);
  const g = new THREE.BufferGeometry(); let n = 0, m = 0; for (const q of L) { n += q.attributes.position.count; m += q.index.count; }
  const I = n > 65535 ? new Uint32Array(m) : new Uint16Array(m); let o = 0, at = 0, top = 0;
  for (const q of L) { const A = q.index.array, k = A.length; if (!at) I.set(A); else shifted(A, k, at, I, o); if (n > 65535) for (let i = o; i < o + k; i++) if (I[i] > top) top = I[i]; o += k; at += q.attributes.position.count; }
  g.setIndex(F32(n > 65535 && top < 65535 ? new Uint16Array(I) : I, 1));
  for (const k of names) { const b = first[k]; let len = 0; for (const q of L) len += q.attributes[k].array.length; const d = new b.array.constructor(len); let w = 0; for (const q of L) { const a = q.attributes[k].array; d.set(a, w); w += a.length; } const A = new THREE.BufferAttribute(d, b.itemSize, b.normalized); if (b.gpuType !== undefined) A.gpuType = b.gpuType; g.setAttribute(k, A); }
  return g;
}
