// A whole-chunk measured surface (stage 8b prototype, area B: tools/proto/stage8/tile_tin.py, pack.mjs): it replaces the
// chunk's whole fine mesh, behind the mesh's own interface (pos, nrm, phys, nat, idx, tk, ang, rib), so physics (physAt,
// heightAt, kindAt), the workers, the crowd, trees and rails read it as they read today's mesh. File (packed, meshPack.js):
//   { v: 2, whole: 1, ix, iz, g: { x, z (uint16 cm from the chunk's corner), y (int16 cm), idx, kind (a triangle: KINDS),
//     faces (6 a face: a, b of the higher side, b, a of the lower, kind, a corner of the lower side's triangle) },
//     rim: { i (vertex), y (float32 m) } the outer rim's exact heights (today's mesh's: the unmeasured neighbour meets it) }
// Kept from today's mesh: the decks' and tubes' carriageway ribbons (today's decks stay; their ends are tied in the file)
// and the portals. Dropped: today's ground, streets, walls (the measured ground has the cut's slope).
// Drawn: roadbed with today's tarmac and its markings (the carriageway markings worked out exactly as mesh.js does, from
// the network's lines and mouths: lane lines, centre lines, crosswalks, stop bars; a roadbed triangle with no street near
// it goes to the surface as alley: no markings arrays carried); sidewalk and median with today's pavement material,
// their slabs and granite kerb band laid along the nearest kerb face (uv: metres out from the kerb, along it); lots and
// terrain as today's ground; rail bed as ballast; vertical faces between ground kinds as ground.
// Not in MESH_CODE: today's meshing is untouched (the marking block below is a copy of mesh.js meshChunk's, lines 256-307
// at the time of writing: a real PR would move it into a shared function, which is a MESH_CODE edit).
import { KIND } from './format.js';
import { MARK, MARK_K, MARK_S, GORE, latticeOf } from './mesh.js';
import { makeRules, latticeGround, painted, zebra } from './rules.js';
import { gores } from './outline.js';

export const WKINDS = ['roadbed', 'sidewalk', 'median', 'park', 'bike', 'buffer', 'shoulder', 'gore', 'deck', 'deckwalk', 'lower', 'fill', 'rail'];
const RB = 0, WALKK = new Set([1, 2]), FILL = 11, RAIL = 12, LOWER = 10;
const tkW = (k) => (k === FILL ? KIND.ground : k === RAIL ? KIND.ballast : k === LOWER ? KIND.lip : WALKK.has(k) ? KIND.pave : KIND.tarmac);

// the carriageway markings for the triangles with tk tarmac (mesh.js meshChunk's block, verbatim below)
export function markCarriageway(L, R, X, Y, Z, nrm, idx, tk, rib) {
  const nt = tk.length, fine = true, JN = L.net.junctions;
  const mouths = new Map(), mouthsOf = (ri) => { let M = mouths.get(ri); if (M) return M; M = []; const r = L.net.runs[ri];
    for (let s = 0; s + 1 < r.h.length; s++) { const ax = r.pts[s * 2], az = r.pts[s * 2 + 1], dx = r.pts[s * 2 + 2] - ax, dz = r.pts[s * 2 + 3] - az, l = Math.hypot(dx, dz); if (l < 1e-3) continue; const ux = dx / l, uz = dz / l;
      for (const J of JN) { if (J.lx) continue; const fx = ax - J.x, fz = az - J.z; if (Math.abs(fx) > l + J.r || Math.abs(fz) > l + J.r) continue; const b = fx * ux + fz * uz, disc = b * b - (fx * fx + fz * fz - J.r * J.r); if (disc <= 0) continue;
        for (const sg of [-1, 1]) { const t = -b + sg * Math.sqrt(disc); if (t >= 0 && t < l) M.push([r.s[s] + t, sg, ax + ux * t, az + uz * t, ux, uz]); } } }
    mouths.set(ri, M); return M; };
  const segD2 = (x, z, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-12, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)); return Math.hypot(x - ax - dx * t, z - az - dz * t); };
  const triD = ([a, b, c], x, z) => { const s1 = (X[b] - X[a]) * (z - Z[a]) - (Z[b] - Z[a]) * (x - X[a]), s2 = (X[c] - X[b]) * (z - Z[b]) - (Z[c] - Z[b]) * (x - X[b]), s3 = (X[a] - X[c]) * (z - Z[c]) - (Z[a] - Z[c]) * (x - X[c]);
    return (s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0) ? 0 : Math.min(segD2(x, z, X[a], Z[a], X[b], Z[b]), segD2(x, z, X[b], Z[b], X[c], Z[c]), segD2(x, z, X[c], Z[c], X[a], Z[a])); }; // (a point's distance from a triangle, 0 in it)
  const street = (r) => !r.minor;
  const laneBits = (ri, ln) => Math.min(15, ln.lanes) + (ln.oneway ? 16 : 0) + (painted(L.net.runs[ri], L.city) ? 32 : 0) + (zebra(L.net.runs[ri], L.city) ? 64 : 0);
  const PICK = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5], [0.8, 0.1, 0.1], [0.1, 0.8, 0.1], [0.1, 0.1, 0.8], [1 / 3, 1 / 3, 1 / 3]];
  const SAMPLE = [[0.9, 0.05, 0.05], [0.05, 0.9, 0.05], [0.05, 0.05, 0.9], [0.6, 0.2, 0.2], [0.2, 0.6, 0.2], [0.2, 0.2, 0.6], [0.45, 0.45, 0.1], [0.1, 0.45, 0.45], [0.45, 0.1, 0.45], [1 / 3, 1 / 3, 1 / 3]];
  const GO = fine ? gores(L.net) : [], goreAt = (vs) => { let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const v of vs) { x0 = Math.min(x0, X[v]); x1 = Math.max(x1, X[v]); z0 = Math.min(z0, Z[v]); z1 = Math.max(z1, Z[v]); }
    for (const g of GO) { let gx0 = Infinity, gx1 = -Infinity, gz0 = Infinity, gz1 = -Infinity; for (const [x, z] of g.ring) { gx0 = Math.min(gx0, x); gx1 = Math.max(gx1, x); gz0 = Math.min(gz0, z); gz1 = Math.max(gz1, z); } if (gx1 < x0 - 0.5 || gx0 > x1 + 0.5 || gz1 < z0 - 0.5 || gz0 > z1 + 0.5) continue;
      const inW = (x, z) => { const u = (x - g.x) * g.ux + (z - g.z) * g.uz, v = g.ux * (z - g.z) - g.uz * (x - g.x); return u > -0.3 && u < g.len + 0.3 && Math.abs(v) < g.k * Math.max(0, u) + 0.3; };
      if (SAMPLE.some(([a, b, c]) => inW(a * X[vs[0]] + b * X[vs[1]] + c * X[vs[2]], a * Z[vs[0]] + b * Z[vs[1]] + c * Z[vs[2]])) || vs.some((v) => inW(X[v], Z[v])) || g.ring.some(([x, z]) => triD(vs, x, z) === 0))
        return { ri: g.a, ln: { ax: g.x, az: g.z, dx: g.ux, dz: g.uz, u0: 0, hw: g.k }, ms: [], lane: GORE, lo: 0, hi: g.len }; }
    return null; };
  if (fine) for (let q = 0; q < nt; q++) { if (tk[q] !== KIND.tarmac) continue; const vs = [idx[q * 3], idx[q * 3 + 1], idx[q * 3 + 2]], cx = (X[vs[0]] + X[vs[1]] + X[vs[2]]) / 3, cz = (Z[vs[0]] + Z[vs[1]] + Z[vs[2]]) / 3;
    // (the streets' lines nearest a few points inside it, by how many: the first MARK_K)
    // (a street's line there: a bend's two segments are two, the nearer taken per fragment as across a bend's bisector;
    // its stations along one straight segment are one)
    const lineOf = (ri, q) => { const r = L.net.runs[ri], ax = r.pts[q * 2], az = r.pts[q * 2 + 1], dx = r.pts[q * 2 + 2] - ax, dz = r.pts[q * 2 + 3] - az, l = Math.hypot(dx, dz); return l < 1e-3 ? null : { ax, az, dx: dx / l, dz: dz / l, u0: r.s[q], hw: r.hw, lanes: r.lanes, oneway: r.oneway, l }; };
    const lkey = (ri, ln) => ri + ':' + Math.round(ln.dx * 1e4) + ':' + Math.round(ln.dz * 1e4) + ':' + Math.round((ln.dx * ln.az - ln.dz * ln.ax) * 100);
    const votes = new Map(), vote = (ri, q, si, n) => { const ln = lineOf(ri, q); if (!ln) return; const lk = lkey(ri, ln), w = votes.get(lk) || votes.set(lk, [ri, 0, si, ln, q]).get(lk); w[1] += n; };
    SAMPLE.forEach(([a, b, c], si) => { const x = a * X[vs[0]] + b * X[vs[1]] + c * X[vs[2]], z = a * Z[vs[0]] + b * Z[vs[1]] + c * Z[vs[2]], cv = R.covering(x, z);
      // (the nearest street's line two votes; every other whose carriageway covers the point one: two overlapping without
      // a junction both candidates, so a crossing's band can be held by its street)
      if (!cv.length) { const n = R.nearest(x, z, street); if (n) vote(n.ri, n.s, si, 2); return; } let bq = 0; for (let q = 3; q < cv.length; q += 3) if (cv[q + 2] < cv[bq + 2]) bq = q;
      for (let q = 0; q < cv.length; q += 3) vote(cv[q], cv[q + 1], si + (q === bq ? 0 : 0.5), q === bq ? 2 : 1); });
    // (and each voted line's street's segments either side of it, unvoted: a gentle bend in the triangle that no point
    // fell beside)
    for (const [ri, , , , s0] of [...votes.values()]) { const r = L.net.runs[ri];
      for (const q of [s0 - 1, s0 + 1]) { if (q < 0 || q + 1 >= r.h.length) continue; const ax = r.pts[q * 2], az = r.pts[q * 2 + 1], dx = r.pts[q * 2 + 2] - ax, dz = r.pts[q * 2 + 3] - az, l = Math.hypot(dx, dz); if (l < 1e-3 || triD(vs, ax + dx / 2, az + dz / 2) > l / 2 + r.hw) continue;
        const nl = lineOf(ri, q), lk = lkey(ri, nl); if (!votes.has(lk)) votes.set(lk, [ri, 0, SAMPLE.length + q, nl, q]); } }
    const msOf = new Map(); // (a street's mouths, the same for each of its lines in the triangle: the first's, the most voted)
    const cands = [...votes.values()].sort((a, b) => b[1] - a[1] || a[2] - b[2]).slice(0, MARK_K).map(([ri, nv, , ln, q0]) => {
      // (the line's stretch along it: its segment and those in line with it either side, as stations split a straight)
      const r = L.net.runs[ri], k0 = lkey(ri, ln); let qa = q0, qb = q0; while (qa > 0) { const l2 = lineOf(ri, qa - 1); if (!l2 || lkey(ri, l2) !== k0) break; qa--; } while (qb + 2 < r.h.length) { const l2 = lineOf(ri, qb + 1); if (!l2 || lkey(ri, l2) !== k0) break; qb++; }
      // (its four mouths along this line (one round a bend or across it measures its distance the wrong way): those nearest
      // the most of a few points in the triangle and its corners, then the nearest it)
      const M0 = mouthsOf(ri), M1 = M0.filter((M) => Math.abs(M[4] * ln.dx + M[5] * ln.dz) > 0.7 && Math.abs(ln.dx * (M[3] - ln.az) - ln.dz * (M[2] - ln.ax)) < ln.hw + 5), MS = M1.length ? M1 : M0, mv = MS.map((M) => [0, triD(vs, M[2], M[3]), M]); if (MS.length > 4) for (const [a, b, c] of PICK) { const x = a * X[vs[0]] + b * X[vs[1]] + c * X[vs[2]], z = a * Z[vs[0]] + b * Z[vs[1]] + c * Z[vs[2]]; let bi = 0, bd = Infinity; MS.forEach((M, i) => { const d = Math.hypot(M[2] - x, M[3] - z); if (d < bd) { bd = d; bi = i; } }); mv[bi][0]--; }
      const ms = msOf.get(ri) || msOf.set(ri, mv.sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, 4).map((m) => m[2])).get(ri);
      return { ri, ln, ms, lane: laneBits(ri, ln) + (nv ? 128 : 0), lo: r.s[qa], hi: r.s[qb + 1] }; }).filter(Boolean); // (128: a line nearest somewhere in it, not only a bend's neighbour: only it holds a crossing's band, runtime.js mScore)
    /* (by a gore (#603 step 3b, outline.js gores): its wedge as one more line, lane bits GORE: along its bisector from its tip, across it, its
       half width a metre along as hw, its length as its stretch; the material paints it where a fragment is in the wedge, runtime.js roadMat) */
    const gq = GO.length ? goreAt(vs) : null; if (gq) { if (cands.length >= MARK_K) cands.length = MARK_K - 1; cands.push(gq); }
    const first = cands[0];
    vs.forEach((v) => { const x = X[v], z = Z[v], rv = rib.kind.length, m = rib.mark.subarray(rv * MARK, rv * MARK + MARK); rib.pos.push(x, Y[v], z); rib.nrm.push(nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2]);
      cands.forEach((c, i) => { const { ln, ms } = c, o = i * MARK_S, dj = ms.map((M) => M[1] * ((x - M[2]) * M[4] + (z - M[3]) * M[5])); m[o] = ln.u0 + (x - ln.ax) * ln.dx + (z - ln.az) * ln.dz; m[o + 1] = ln.dx * (z - ln.az) - ln.dz * (x - ln.ax);
        for (let k = 0; k < 4; k++) m[o + 2 + k] = dj.length ? dj[Math.min(k, dj.length - 1)] : 99; m[o + 6] = ln.hw; m[o + 7] = c.lane; m[MARK_K * MARK_S + i * 2] = c.lo; m[MARK_K * MARK_S + i * 2 + 1] = c.hi; });
      cands.forEach((c, i) => { rib.mid[rv * MARK_K + i] = c.ri; }); rib.road.push(m[0], m[1], first ? first.ln.hw : 0, [m[2], m[3], m[4], m[5]].reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a))); rib.lane.push(first ? first.lane : 0); rib.kind.push(KIND.tarmac); rib.id.push(first ? first.ri : 0xffffffff); }); }
}

const cat = (A, B) => { const o = new A.constructor(A.length + B.length); o.set(A); o.set(B, A.length); return o; };

// m: today's fine mesh of the chunk (ribbons on it); S: the unpacked file; ctx { L, grid, G } (the chunk, the hi grid, its
// lattice heights: makeRules as meshChunk builds it). m changed in place; returns null (no extra rail arrays)
export function applyWhole(m, S, ctx) {
  const { L, grid, G } = ctx, X0 = S.ix * 500, Z0 = S.iz * 500, g = S.g, nv = g.x.length, nt = g.kind.length, t0 = performance.now();
  const lat = latticeOf(L, grid), R = makeRules(L.net, latticeGround(grid, lat, G), !!L.city, grid.wl ?? -Infinity, [L.x0 - 30, L.z0 - 30, L.x0 + L.size + 30, L.z0 + L.size + 30]);
  // the sheet's vertices (and the rim's exact heights)
  const X = new Float64Array(nv), Y = new Float64Array(nv), Z = new Float64Array(nv);
  for (let v = 0; v < nv; v++) { X[v] = X0 + g.x[v] / 100; Z[v] = Z0 + g.z[v] / 100; Y[v] = g.y[v] / 100; }
  if (S.rim) for (let k = 0; k < S.rim.i.length; k++) Y[S.rim.i[k]] = S.rim.y[k];
  const I = Uint32Array.from(g.idx);
  // triangles wound up, smooth normals within each height class (vertices are split at kerbs already)
  const N = new Float32Array(nv * 3);
  for (let t = 0; t < nt; t++) { let a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2]; const ux = X[b] - X[a], uy = Y[b] - Y[a], uz = Z[b] - Z[a], vx = X[c] - X[a], vy = Y[c] - Y[a], vz = Z[c] - Z[a];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; if (ny < 0) { I[t * 3 + 1] = c; I[t * 3 + 2] = b; nx = -nx; ny = -ny; nz = -nz; }
    for (const v of [a, b, c]) { N[v * 3] += nx; N[v * 3 + 1] += ny; N[v * 3 + 2] += nz; } }
  for (let v = 0; v < nv; v++) { const l = Math.hypot(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]); if (l > 0) { N[v * 3] /= l; N[v * 3 + 1] /= l; N[v * 3 + 2] /= l; } else N[v * 3 + 1] = 1; }
  const tk = new Uint8Array(nt); for (let q = 0; q < nt; q++) tk[q] = tkW(g.kind[q]);
  // today's decks' and tubes' carriageway ribbons: the last block of today's rib (mesh.js: two triangles a segment with its middle in the chunk)
  const inChunk = (x, z) => x >= L.x0 && x < L.x0 + L.size && z >= L.z0 && z < L.z0 + L.size; let nDeck = 0;
  for (const r of L.net.runs) if ((r.off === 'deck' || r.off === 'tube') && r.kind !== 'rail') for (let s = 0; s + 1 < r.h.length; s++) { const l = Math.hypot(r.pts[s * 2 + 2] - r.pts[s * 2], r.pts[s * 2 + 3] - r.pts[s * 2 + 1]); if (l >= 1e-3 && inChunk((r.pts[s * 2] + r.pts[s * 2 + 2]) / 2, (r.pts[s * 2 + 1] + r.pts[s * 2 + 3]) / 2)) nDeck += 2; }
  const r0 = m.rib, nOld = r0.kind.length, d0 = nOld - nDeck * 3;
  // the roadbed's markings (tarmac triangles of the sheet)
  let nTar = 0; for (let q = 0; q < nt; q++) if (tk[q] === KIND.tarmac) nTar++;
  const rib = { pos: [], nrm: [], road: [], lane: [], kind: [], id: [], mark: new Float32Array(nTar * 3 * MARK), mid: new Uint32Array(nTar * 3 * MARK_K).fill(0xffffffff) };
  markCarriageway(L, R, X, Y, Z, N, I, tk, rib);
  // (a roadbed triangle no street's line reaches (hw 0 for every line at every corner): the surface's alley, no markings arrays)
  const keepT = []; { let o = 0; for (let q = 0; q < nt; q++) { if (tk[q] !== KIND.tarmac) continue; let any = false; for (let c = 0; c < 3 && !any; c++) for (let i = 0; i < MARK_K; i++) if (rib.mark[(o + c) * MARK + i * MARK_S + 6] > 0) { any = true; break; } if (any) keepT.push(o); else tk[q] = KIND.alley; o += 3; } }
  // the kerb lines (the walk faces' top edges) for the pavements' coordinates: a 10 m bucket grid
  const F = g.faces, segs = [], BK = new Map(), bk = (i, j) => i * 100003 + j;
  for (let f = 0; f < F.length; f += 6) { if (!WALKK.has(F[f + 4])) continue; const a = F[f], b = F[f + 1], s = segs.length; segs.push([X[a], Z[a], X[b], Z[b]]);
    for (let i = Math.floor(Math.min(X[a], X[b]) / 10); i <= Math.floor(Math.max(X[a], X[b]) / 10); i++) for (let j = Math.floor(Math.min(Z[a], Z[b]) / 10); j <= Math.floor(Math.max(Z[a], Z[b]) / 10); j++) { const k = bk(i, j); (BK.get(k) || BK.set(k, []).get(k)).push(s); } }
  const kerbNear = (x, z) => { let best = null, bd = 25; const ci = Math.floor(x / 10), cj = Math.floor(z / 10);
    for (let di = -3; di <= 3; di++) for (let dj = -3; dj <= 3; dj++) { const L2 = BK.get(bk(ci + di, cj + dj)); if (!L2) continue;
      for (const s of L2) { const [ax, az, bx, bz] = segs[s], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), d = Math.hypot(x - ax - dx * t, z - az - dz * t); if (d < bd) { bd = d; best = s; } } }
    if (best == null) return null; const [ax, az, bx, bz] = segs[best], l = Math.hypot(bx - ax, bz - az) || 1; return { d: bd, tx: (bx - ax) / l, tz: (bz - az) / l }; };
  /* (a pavement corner's coordinates, per vertex (so the triangles sharing it weld into one corner, draw.js): u its distance from
     the nearest kerb line (the slabs' joints and the granite band follow the kerb), v along that kerb's direction; no kerb within
     25 m: the world's x, z, past the band) */
  const uvAt = new Map(), uvOf = (x, z) => { const k = Math.round(x * 100) * 1e7 + Math.round(z * 100); let r = uvAt.get(k); if (r) return r; const kn = kerbNear(x, z); r = kn ? [kn.d, x * kn.tx + z * kn.tz] : [10 + (x % 1000), z]; uvAt.set(k, r); return r; };
  const out = { pos: [], nrm: [], road: [], lane: [], kind: [], id: [] }, put = (x, y, z, nx, ny, nz, u, v, k) => { out.pos.push(x, y, z); out.nrm.push(nx, ny, nz); out.road.push(v, u, 0, 99); out.lane.push(0); out.kind.push(k); out.id.push(0xffffffff); };
  const walkTri = (P3, Nn, k) => { for (let c = 0; c < 3; c++) { const [x, y, z] = P3[c], [nx, ny, nz] = Nn[c], [u, v] = k === KIND.kerb ? [0, uvOf(x, z)[1]] : uvOf(x, z); put(x, y, z, nx, ny, nz, u, v, k); } };
  for (let q = 0; q < nt; q++) { if (tk[q] !== KIND.pave) continue; const vs = [I[q * 3], I[q * 3 + 1], I[q * 3 + 2]]; walkTri(vs.map((v) => [X[v], Y[v], Z[v]]), vs.map((v) => [N[v * 3], N[v * 3 + 1], N[v * 3 + 2]]), KIND.pave); }
  // the faces: kerbs (walk kinds) as the pavement's kerb; others (lot, terrain, rail bed) as ground in the mesh
  const gf = { pos: [], nrm: [] };
  for (let f = 0; f < F.length; f += 6) { const a = F[f], b = F[f + 1], b2 = F[f + 2], a2 = F[f + 3], k = F[f + 4], o = F[f + 5];
    const ux = X[b] - X[a], uz = Z[b] - Z[a], vy = Y[a2] - Y[a]; let nx = -uz * vy, nz = ux * vy; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    let Q = [a, b, b2, a2]; if (nx * (X[o] - X[a]) + nz * (Z[o] - Z[a]) < 0) { Q = [b, a, a2, b2]; nx = -nx; nz = -nz; }
    const P4 = Q.map((v) => [X[v], Y[v], Z[v]]), NN = [[nx, 0, nz], [nx, 0, nz], [nx, 0, nz]];
    for (const T3 of [[0, 1, 2], [0, 2, 3]]) { const P3 = T3.map((i) => P4[i]); if (WALKK.has(k)) walkTri(P3, NN, KIND.kerb); else for (const p of P3) { gf.pos.push(p[0], p[1], p[2]); gf.nrm.push(nx, 0, nz); } } }
  // the new rib: the marked roadbed, the pavements and kerbs, today's deck ribbons
  const nK = keepT.length * 3, nW = out.kind.length, nD = nOld - d0, n = nK + nW + nD;
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), road = new Float32Array(n * 4), lane = new Float32Array(n), kind = new Uint8Array(n), id = new Uint32Array(n), mark = new Float32Array(n * MARK), mid = new Uint32Array(n * MARK_K).fill(0xffffffff);
  let o = 0;
  for (const s of keepT) for (let c = 0; c < 3; c++, o++) { const v = s + c; for (let e = 0; e < 3; e++) { pos[o * 3 + e] = rib.pos[v * 3 + e]; nrm[o * 3 + e] = rib.nrm[v * 3 + e]; } for (let e = 0; e < 4; e++) road[o * 4 + e] = rib.road[v * 4 + e]; lane[o] = rib.lane[v]; kind[o] = KIND.tarmac; id[o] = rib.id[v]; mark.set(rib.mark.subarray(v * MARK, v * MARK + MARK), o * MARK); mid.set(rib.mid.subarray(v * MARK_K, v * MARK_K + MARK_K), o * MARK_K); }
  for (let v = 0; v < nW; v++, o++) { for (let e = 0; e < 3; e++) { pos[o * 3 + e] = out.pos[v * 3 + e]; nrm[o * 3 + e] = out.nrm[v * 3 + e]; } for (let e = 0; e < 4; e++) road[o * 4 + e] = out.road[v * 4 + e]; kind[o] = out.kind[v]; id[o] = 0xffffffff; }
  for (let v = d0; v < nOld; v++, o++) { pos.set(r0.pos.subarray(v * 3, v * 3 + 3), o * 3); nrm.set(r0.nrm.subarray(v * 3, v * 3 + 3), o * 3); road.set(r0.road.subarray(v * 4, v * 4 + 4), o * 4); lane[o] = r0.lane[v]; kind[o] = r0.kind[v]; id[o] = r0.id[v]; mark.set(r0.mark.subarray(v * MARK, v * MARK + MARK), o * MARK); mid.set(r0.mid.subarray(v * MARK_K, v * MARK_K + MARK_K), o * MARK_K); }
  if (S.p) mark.fill(0, 0, nK * MARK); /* (stage 7 prototype: the file's own markings, S.p, are drawn: none by the shader on the sheet's roadbed) */
  m.rib = { pos, nrm, road, lane, kind, id, mark, mid };
  // the mesh: the sheet, then the ground faces (their own corners: flat normals)
  const nf = gf.pos.length / 3, P = new Float32Array((nv + nf) * 3), NR = new Float32Array((nv + nf) * 3), PH = new Float32Array(nv + nf);
  for (let v = 0; v < nv; v++) { P[v * 3] = X[v]; P[v * 3 + 1] = Y[v]; P[v * 3 + 2] = Z[v]; PH[v] = Y[v]; }
  NR.set(N); P.set(gf.pos, nv * 3); NR.set(gf.nrm, nv * 3); for (let v = 0; v < nf; v++) PH[nv + v] = gf.pos[v * 3 + 1];
  const idx = new Uint32Array(I.length + nf); idx.set(I); for (let v = 0; v < nf; v++) idx[I.length + v] = nv + v;
  const TK = new Uint8Array(nt + nf / 3); TK.set(tk); TK.fill(KIND.ground, nt);
  // the lots' paving squares along the street nearest each ground triangle (as mesh.js)
  const ang = new Float32Array(TK.length); if (L.city) for (let q = 0; q < TK.length; q++) { if (TK[q] > KIND.bank) continue; const a = idx[q * 3], b = idx[q * 3 + 1], c = idx[q * 3 + 2], nn = R.nearest((P[a * 3] + P[b * 3] + P[c * 3]) / 3, (P[a * 3 + 2] + P[b * 3 + 2] + P[c * 3 + 2]) / 3, (r) => !r.minor); if (nn) { const t = Math.atan2(nn.dz, nn.dx), h = Math.PI / 2; ang[q] = ((t % h) + h) % h; } }
  const st0 = { todayTris: m.tk.length, todayRib: nOld / 3, todayWalls: m.walls ? m.walls.length : 0 };
  m.pos = P; m.nrm = NR; m.phys = PH; m.nat = PH; m.idx = idx; m.tk = TK; m.ang = ang; m.walls = null;
  m.surfStats = { whole: 1, ...st0, tris: TK.length, sheetTris: nt, groundFaceTris: nf / 3, marked: keepT.length, alley: nTar - keepT.length, walkCorners: nW, deckRib: nD / 3, kerbSegs: segs.length, ms: +(performance.now() - t0).toFixed(1) };
  return S.p ? paintOf(S.p, X0, Z0) : null;
}

/* (stage 7 prototype, tools/proto/stage7/addpaint.mjs: the file's markings p { dx, dz, dy (Int32 cm, each corner from the one
   before, the first from the chunk's corner and 0), idx, col (0 white, 1 yellow) a corner }: strips draped on the sheet, for
   the near rails' mesh (surface.js mergeRails, runtime.js nearRails)) */
function paintOf(p, X0, Z0) {
  const n = p.dx.length, pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), col = new Float32Array(n * 3); let x = Math.round(X0 * 100), y = 0, z = Math.round(Z0 * 100);
  for (let v = 0; v < n; v++) { x += p.dx[v]; y += p.dy[v]; z += p.dz[v]; pos[v * 3] = x / 100; pos[v * 3 + 1] = y / 100; pos[v * 3 + 2] = z / 100; nrm[v * 3 + 1] = 1; const yl = p.col[v] === 1; col[v * 3] = yl ? 0.86 : 0.9; col[v * 3 + 1] = yl ? 0.68 : 0.9; col[v * 3 + 2] = yl ? 0.2 : 0.88; }
  const idx = Uint32Array.from(p.idx);
  for (let t = 0; t < idx.length; t += 3) { const a = idx[t], b = idx[t + 1], c = idx[t + 2]; if ((pos[b * 3 + 2] - pos[a * 3 + 2]) * (pos[c * 3] - pos[a * 3]) - (pos[b * 3] - pos[a * 3]) * (pos[c * 3 + 2] - pos[a * 3 + 2]) < 0) { idx[t + 1] = c; idx[t + 2] = b; } } /* (wound up: y of (b - a) x (c - a) > 0) */
  return { deck: { pos: new Float32Array(0), nrm: new Float32Array(0), idx: new Uint32Array(0) }, paint: { pos, nrm, idx, col } };
}
