// A layout chunk's measured surface (#638 step 8 prototype): the chunk's file `sf` (index.json, written by
// tools/bake/surfaceTin.mjs only for a place whose roads.json has "surface": no `sf`, nothing here runs). Packed
// (meshPack.js), gzipped: { v, ix, iz, mask, g, d, p } with
//   mask { x0, z0, nx, nz, bits, packed }  1 m cells (packed: a bit a cell, low bit first): a mesh triangle whose middle is in a set cell is cut out (holeAt)
//   g    the ground sheet: x, z (uint16 cm from the chunk's corner), y (int16 cm), idx (3 a triangle), kind (a triangle:
//        KINDS), faces (5 a face: corners a, b of one side, b, a of the other, kind: the vertical face between two height
//        classes, a kerb). Its rim is today's mesh's own points and heights: it meets the cut mesh with no crack.
//   d    the deck sheet: x, z, y, idx, kind as g; edges (3 each: a, b, 1 an edge face and a parapet | 0 a joint)
//   p    the markings: strips draped on the sheets, x, z, y, idx, col (0 white, 1 yellow) a corner
// applySurface works it into a fine mesh in the worker (layoutWork.js), before draw.js: today's triangles, ribbons and
// walls in the hole dropped, the ground sheet added to the mesh (its physics, kindAt, the crowd's pavements) and to the
// ribbons (drawn with today's tarmac and pavement materials, no markings coordinates: nothing painted by the shader),
// the deck's top to the ribbons, its underside, edges and parapets to the rail deck's concrete (draw.js railBuffers),
// the markings to the near rails' mesh (railPair: a colour a corner). The deck's physics: m.deckS (Layout.deckAt).
// Not in MESH_CODE: the baked fine points stay valid (meshing is the same; this cuts and adds after it).
import { KIND } from './format.js';
import { MARK, MARK_K } from './mesh.js';
import { SEG_N } from './walls.js';
import { applyWhole } from './surfaceWhole.js';
import { applyDeck, decodeWhole } from './surfaceDeck.js';

export const KINDS = ['roadbed', 'sidewalk', 'median', 'park', 'bike', 'buffer', 'shoulder', 'gore', 'deck', 'deckwalk', 'lower', 'fill'];
const WALK = new Set([1, 2, 9]), FILL = 11, DEPTH = 2.0, PARAPET = 0.8, PARAPET_T = 0.3;
const tkOf = (k) => (k === FILL ? KIND.ground : WALK.has(k) ? KIND.pave : KIND.tarmac);

// a mask's cell test (mask: { x0, z0, nx, nz, bits })
export function holeTest(M) {
  const { x0, z0, nx, nz, bits } = M, packed = M.packed;
  return (x, z) => { const i = Math.floor(x - x0), j = Math.floor(z - z0); if (!(i >= 0 && j >= 0 && i < nx && j < nz)) return false; const k = j * nx + i; return packed ? (bits[k >> 3] >> (k & 7)) & 1 : bits[k] === 1; };
}
// the triangles of a mesh (pos, idx) whose middles are in the hole: a Uint8Array, 1 cut
export function cutOf(pos, idx, hole) {
  const nt = idx.length / 3, cut = new Uint8Array(nt);
  for (let q = 0; q < nt; q++) { const a = idx[q * 3] * 3, b = idx[q * 3 + 1] * 3, c = idx[q * 3 + 2] * 3; if (hole((pos[a] + pos[b] + pos[c]) / 3, (pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3)) cut[q] = 1; }
  return cut;
}
// a sheet's vertices in the world (x, y, z), from its packed cm
function verts(S, X0, Z0) { const n = S.x.length, P = new Float32Array(n * 3); for (let v = 0; v < n; v++) { P[v * 3] = (X0 + S.x[v]) / 100; P[v * 3 + 1] = S.y[v] / 100; P[v * 3 + 2] = (Z0 + S.z[v]) / 100; } return P; }
// smooth normals a vertex (its triangles' area-weighted); triangles wound up (y up) first
function upNormals(P, I) {
  const N = new Float32Array(P.length);
  for (let t = 0; t < I.length; t += 3) { let a = I[t], b = I[t + 1], c = I[t + 2]; const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; if (ny < 0) { I[t + 1] = c; I[t + 2] = b; nx = -nx; ny = -ny; nz = -nz; }
    for (const v of [I[t], I[t + 1], I[t + 2]]) { N[v * 3] += nx; N[v * 3 + 1] += ny; N[v * 3 + 2] += nz; } }
  for (let v = 0; v < N.length; v += 3) { const l = Math.hypot(N[v], N[v + 1], N[v + 2]) || 1; N[v] /= l; N[v + 1] /= l; N[v + 2] /= l; if (!(l > 0)) N[v + 1] = 1; }
  return N;
}
const cat = (A, B) => { const o = new A.constructor(A.length + B.length); o.set(A); o.set(B, A.length); return o; };

// m: a fine mesh (mesh.js meshChunk), its ribbons still on it; S: the unpacked surface file. -> { deck: { pos, nrm, idx },
// paint: { pos, nrm, idx, col } } for draw.js's rails (mergeRails); m changed in place (and m.deckS added)
export function applySurface(m, S, ctx = null) {
  if (S.whole) { decodeWhole(S); return applyDeck(m, S, ctx, applyWhole(m, S, ctx)); } /* (stage 8b prototype: a whole-chunk surface, surfaceWhole.js; stage 6's decks and walls in it, surfaceDeck.js) */
  const X0 = S.ix * 50000, Z0 = S.iz * 50000, hole = holeTest(S.mask), st = { cut: 0, ribCut: 0, wallsCut: 0 };
  // today's surface in the hole: its triangles out (the vertices stay, unused)
  { const cut = cutOf(m.pos, m.idx, hole), nt = m.tk.length; let k = 0; const idx = new Uint32Array(m.idx.length), tk = new Uint8Array(nt), ang = new Float32Array(nt);
    for (let q = 0; q < nt; q++) { if (cut[q]) { st.cut++; continue; } idx[k * 3] = m.idx[q * 3]; idx[k * 3 + 1] = m.idx[q * 3 + 1]; idx[k * 3 + 2] = m.idx[q * 3 + 2]; tk[k] = m.tk[q]; ang[k] = m.ang[q]; k++; }
    m.idx = idx.slice(0, k * 3); m.tk = tk.slice(0, k); m.ang = ang.slice(0, k); }
  // the ground sheet into the mesh (physics, kinds, the ground's draw for the fill)
  const g = S.g, gP = verts(g, X0, Z0), gI = Uint32Array.from(g.idx), gN = upNormals(gP, gI), n0 = m.pos.length / 3, gt = g.kind.length;
  m.pos = cat(m.pos, gP); m.nrm = cat(m.nrm, gN); { const y = new Float32Array(gP.length / 3); for (let v = 0; v < y.length; v++) y[v] = gP[v * 3 + 1]; m.phys = cat(m.phys, y); if (m.nat) m.nat = cat(m.nat, y); }
  { const I = new Uint32Array(gI.length); for (let i = 0; i < gI.length; i++) I[i] = gI[i] + n0; m.idx = cat(m.idx, I); const tk = new Uint8Array(gt); for (let q = 0; q < gt; q++) tk[q] = tkOf(g.kind[q]); m.tk = cat(m.tk, tk); m.ang = cat(m.ang, new Float32Array(gt)); }
  // the ribbons: today's in the hole out (and a deck's over it), the sheets' paved triangles and faces in
  const r = m.rib, nr = r.kind.length / 3, keep = [];
  for (let q = 0; q < nr; q++) { const o = q * 9, P = r.pos; if (hole((P[o] + P[o + 3] + P[o + 6]) / 3, (P[o + 2] + P[o + 5] + P[o + 8]) / 3)) { st.ribCut++; continue; } keep.push(q); }
  const add = []; /* ([x, y, z, nx, ny, nz, kind] a corner, 3 a triangle) */
  const tri = (P, N, a, b, c, kind) => { for (const v of [a, b, c]) add.push([P[v * 3], P[v * 3 + 1], P[v * 3 + 2], N[v * 3], N[v * 3 + 1], N[v * 3 + 2], kind]); };
  for (let q = 0; q < gt; q++) { const k = g.kind[q]; if (k === FILL) continue; tri(gP, gN, gI[q * 3], gI[q * 3 + 1], gI[q * 3 + 2], WALK.has(k) ? KIND.pave : KIND.tarmac); }
  const flat = (A, B, Cc, D, kind) => { /* (a quad, its own flat normal, both triangles wound so the normal faces the side the corners go round anticlockwise from) */
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = D[0] - A[0], vy = D[1] - A[1], vz = D[2] - A[2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    for (const p of [A, B, Cc, A, Cc, D]) add.push([p[0], p[1], p[2], nx, ny, nz, kind]); };
  const gv = (v) => [gP[v * 3], gP[v * 3 + 1], gP[v * 3 + 2]];
  for (let f = 0; f < g.faces.length; f += 6) { const a = gv(g.faces[f]), b = gv(g.faces[f + 1]), b2 = gv(g.faces[f + 2]), a2 = gv(g.faces[f + 3]), k = g.faces[f + 4], o = gv(g.faces[f + 5]);
    /* (the face from the higher side down to the lower, its front towards the lower side: o, a corner of the lower side's triangle) */
    const kind = WALK.has(k) ? KIND.kerb : KIND.tarmac, ux = b[0] - a[0], uz = b[2] - a[2], vy = a2[1] - a[1], nx = -uz * vy, nz = ux * vy; /* (B-A x D-A, D-A straight down) */
    if (nx * (o[0] - a[0]) + nz * (o[2] - a[2]) >= 0) flat(a, b, b2, a2, kind); else flat(b, a, a2, b2, kind); }
  // the deck sheet: its top a ribbon, its physics m.deckS, its underside, edges and parapets concrete
  const d = S.d, dP = verts(d, X0, Z0), dI = Uint32Array.from(d.idx), dN = upNormals(dP, dI), dt = d.kind.length;
  for (let q = 0; q < dt; q++) tri(dP, dN, dI[q * 3], dI[q * 3 + 1], dI[q * 3 + 2], WALK.has(d.kind[q]) ? KIND.pave : KIND.tarmac);
  { const y = new Float32Array(dP.length / 3); for (let v = 0; v < y.length; v++) y[v] = dP[v * 3 + 1]; const tk = new Uint8Array(dt); for (let q = 0; q < dt; q++) tk[q] = tkOf(d.kind[q]); m.deckS = { pos: dP, phys: y, idx: dI, tk }; }
  const C = []; /* (concrete triangles, x y z a corner) */
  const cq = (A, B, Cc, D) => { C.push(...A, ...B, ...Cc, ...A, ...Cc, ...D); };
  const dv = (v, dy = 0) => [dP[v * 3], dP[v * 3 + 1] + dy, dP[v * 3 + 2]];
  for (let q = 0; q < dt; q++) { const a = dI[q * 3], b = dI[q * 3 + 1], c = dI[q * 3 + 2]; C.push(...dv(a, -DEPTH), ...dv(c, -DEPTH), ...dv(b, -DEPTH)); } /* (the underside: the top DEPTH down, wound to face down) */
  for (let e = 0; e < d.edges.length; e += 3) { const a = d.edges[e], b = d.edges[e + 1]; if (!d.edges[e + 2]) continue;
    /* (out: away from the deck's triangle on this edge; the edge's corners in the order its triangle has them (anticlockwise from above), so the outside is to their right) */
    const A = dv(a), B = dv(b), dx = B[0] - A[0], dz = B[2] - A[2], l = Math.hypot(dx, dz) || 1; let ox = dz / l, oz = -dx / l;
    const mx = (A[0] + B[0]) / 2, mz = (A[2] + B[2]) / 2; let inside = false; for (let q = 0; q < dt && !inside; q++) { const t = [dI[q * 3], dI[q * 3 + 1], dI[q * 3 + 2]]; if (!t.includes(a) || !t.includes(b)) continue; const o = t.find((v) => v !== a && v !== b); inside = (dP[o * 3] - mx) * ox + (dP[o * 3 + 2] - mz) * oz > 0; }
    if (inside) { ox = -ox; oz = -oz; }
    const off = (p, o, dy) => [p[0] - ox * o, p[1] + dy, p[2] - oz * o];
    /* (each face once, its front the way wanted: out for the edge face and the parapet's outer face (one plane), in for its inner face, up for its top) */
    const face = (P0, P1, P2, P3, wx, wy, wz) => { const ux = P1[0] - P0[0], uy = P1[1] - P0[1], uz = P1[2] - P0[2], vx = P3[0] - P0[0], vy = P3[1] - P0[1], vz = P3[2] - P0[2]; if ((uy * vz - uz * vy) * wx + (uz * vx - ux * vz) * wy + (ux * vy - uy * vx) * wz >= 0) cq(P0, P1, P2, P3); else cq(P3, P2, P1, P0); };
    face(off(A, 0, -DEPTH), off(B, 0, -DEPTH), off(B, 0, PARAPET), off(A, 0, PARAPET), ox, 0, oz); /* ((ox, oz): out; off() goes in) */
    face(off(A, PARAPET_T, 0), off(B, PARAPET_T, 0), off(B, PARAPET_T, PARAPET), off(A, PARAPET_T, PARAPET), -ox, 0, -oz);
    face(off(A, 0, PARAPET), off(B, 0, PARAPET), off(B, PARAPET_T, PARAPET), off(A, PARAPET_T, PARAPET), 0, 1, 0); }
  // the ribbons, rebuilt: today's kept, then the added (no markings coordinates: half widths 0, nothing painted)
  { const n = keep.length * 3 + add.length, pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), road = new Float32Array(n * 4), lane = new Float32Array(n), kind = new Uint8Array(n), id = new Uint32Array(n), mark = new Float32Array(n * MARK), mid = new Uint32Array(n * MARK_K).fill(0xffffffff); let o = 0;
    for (const q of keep) for (let c = 0; c < 3; c++, o++) { const v = q * 3 + c; pos.set(r.pos.subarray(v * 3, v * 3 + 3), o * 3); nrm.set(r.nrm.subarray(v * 3, v * 3 + 3), o * 3); road.set(r.road.subarray(v * 4, v * 4 + 4), o * 4); lane[o] = r.lane[v]; kind[o] = r.kind[v]; id[o] = r.id[v]; mark.set(r.mark.subarray(v * MARK, v * MARK + MARK), o * MARK); mid.set(r.mid.subarray(v * MARK_K, v * MARK_K + MARK_K), o * MARK_K); }
    for (const [x, y, z, nx, ny, nz, k] of add) { pos[o * 3] = x; pos[o * 3 + 1] = y; pos[o * 3 + 2] = z; nrm[o * 3] = nx; nrm[o * 3 + 1] = ny; nrm[o * 3 + 2] = nz; road[o * 4] = z; road[o * 4 + 1] = x; road[o * 4 + 2] = 1e4; road[o * 4 + 3] = 99; kind[o] = k; id[o] = 0xffffffff; o++; } /* (road: uv the world's x, z (the pavement's slabs), no edge, no junction) */
    m.rib = { pos, nrm, road, lane, kind, id, mark, mid }; }
  // today's retaining walls in the hole out
  if (m.walls) { const W = m.walls, out = []; for (let o = 0; o + SEG_N <= W.length; o += SEG_N) { if (hole((W[o] + W[o + 2]) / 2, (W[o + 1] + W[o + 3]) / 2)) { st.wallsCut++; continue; } for (let k = 0; k < SEG_N; k++) out.push(W[o + k]); } m.walls = new W.constructor(out); }
  // the concrete and the markings, as railBuffers' arrays
  const cP = new Float32Array(C), cN = new Float32Array(cP.length);
  for (let t = 0; t < cP.length; t += 9) { const ux = cP[t + 3] - cP[t], uy = cP[t + 4] - cP[t + 1], uz = cP[t + 5] - cP[t + 2], vx = cP[t + 6] - cP[t], vy = cP[t + 7] - cP[t + 1], vz = cP[t + 8] - cP[t + 2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; for (let v = 0; v < 9; v += 3) { cN[t + v] = nx / l; cN[t + v + 1] = ny / l; cN[t + v + 2] = nz / l; } }
  const cI = new Uint32Array(cP.length / 3); for (let i = 0; i < cI.length; i++) cI[i] = i;
  const p = S.p, pP = verts(p, X0, Z0), pI = Uint32Array.from(p.idx), pN = upNormals(pP, pI), pC = new Float32Array(p.col.length * 3);
  for (let v = 0; v < p.col.length; v++) { const y = p.col[v] === 1; pC[v * 3] = y ? 0.86 : 0.9; pC[v * 3 + 1] = y ? 0.68 : 0.9; pC[v * 3 + 2] = y ? 0.2 : 0.88; }
  m.surfStats = { ...st, groundTris: gt, deckTris: dt, faces: g.faces.length / 6, concreteTris: cI.length / 3, paintTris: pI.length / 3 };
  return { deck: { pos: cP, nrm: cN, idx: cI }, paint: { pos: pP, nrm: pN, idx: pI, col: pC } };
}
// draw.js railBuffers' result (or null) with the surface's concrete and markings added -> the rails' arrays
export function mergeRails(rb, sx) {
  if (!sx) return rb;
  const out = rb || { pos: {}, nrm: {}, idx: {}, piers: [] };
  const put = (k, A) => { if (!A.idx.length) return; const P0 = out.pos[k]; if (!P0) { out.pos[k] = A.pos; out.nrm[k] = A.nrm; out.idx[k] = A.idx; return; } const n0 = P0.length / 3, I = new Uint32Array(out.idx[k].length + A.idx.length); I.set(out.idx[k]); for (let i = 0; i < A.idx.length; i++) I[out.idx[k].length + i] = A.idx[i] + n0; out.pos[k] = cat(P0, A.pos); out.nrm[k] = cat(out.nrm[k], A.nrm); out.idx[k] = I; };
  put('deck', sx.deck); if (sx.paint.idx.length) { out.pos.paint = sx.paint.pos; out.nrm.paint = sx.paint.nrm; out.idx.paint = sx.paint.idx; out.col = { paint: sx.paint.col }; }
  return out;
}
