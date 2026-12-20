// A chunk's carriageway turned from the game's per-vertex markings coordinates (aM0..aM9, mesh.js rib.mark, MARK = 40
// floats a corner) into one record id per vertex and a record table per mesh: what the render core's road material reads
// (gfx/materials/road_low.mat, form d; the layout and the exact reductions: gfx/materials/CONVENTIONS.md "Roads"; the
// reference conversion, written against an exported snapshot: gfx/test/materials/tools/road_records.py). New mode only
// (#642 P3): the worker does it after draw.js (layoutWork.js, asked by runtime.js pump), so no file whose text keys a
// bake (mesh.js, MESH_CODE) changes, and the main thread pays nothing. Pure: no three.js, no World.
//
// Per carriageway triangle and line slot i (of MARK_K = 4): hw, lane, lo, hi are constant over it (corner 0's), and
// u, v (along, across the line) and dj0..dj3 (past each of its 4 mouths) are straight-line functions of world x, z, fitted
// from the 3 corners. Fits shared by many triangles (one street line, one mouth) are found by prediction (a triangle's
// corners within TOL of a known function's values join it; else it starts one), then each function is refitted over
// every corner that uses it (least squares), so neighbouring triangles get the same record and their corners stay welded.
// Then the reduced record of each triangle (the exact reductions: a line that cannot win dropped, a stretch the triangle
// lies inside opened, a line whose nearest mouth is one mouth everywhere in it kept with only that mouth and lane + 512),
// deduplicated. Record 0 is the empty record (no line): an alley's triangles, added to the tarmac on the main thread
// (runtime.js alleyIntoTarmac) with their attributes zero-filled, read it, as they read aM all 0 in Classic.
//
// Out: { pos, nrm, idx, vAt, attrs: { rid: [Float32Array, 1] }, rec: { table (RGBA32F, rows top first), w, h, n }, st: {
// tris, vIn, vOut, records, area: { v, d, lines3, mouths2 } (m2, xz), ms } }: a vertex per (game vertex, record), the
// corners of triangles of one record still shared; idx holds the record path's triangles (form d) first, the
// variables-only ones from vAt on (the alleys runtime.js appends read record 0: variables only too).
export const TEX = 20, RPR = 102; // (texels a record; records a row: 2040 texels, under GLES 3.0's minimum width of 2048)
const ZEBRA_IN = 0.5, ZEBRA_OUT = 3.5, ONE_MOUTH = 512, BIG = 1e9, TOL = 1e-3;
const SPLIT_ROUNDS = 2, SPLIT_MIN = 1; /* (the mesh split below: at most 2 rounds, no piece under 1 m2 cut; more rounds cost triangles: #642) */

// affine functions of world x, z shared by many triangles (kind 2: a line, (u, v) = (cu + dx x + dz z, cv - dz x + dx z);
// kind 1: a mouth, dj = c + gx x + gz z)
class Fits {
  constructor(line) { this.line = line; this.p = []; this.cells = new Map(); this.acc = []; }
  cell(p) { return this.line ? Math.round(p[2] * 200) + ',' + Math.round(p[3] * 200) + ',' + Math.round(p[1] / 2) + ',' + Math.round(p[0] / 2) : Math.round(p[1] * 200) + ',' + Math.round(p[2] * 200) + ',' + Math.round(p[0] / 2); }
  // the largest miss of function q at the corners (X, Z: 3 each) against their values (A: u or dj, B: v)
  miss(q, X, Z, A, B) {
    const p = this.p[q]; let e = 0;
    for (let k = 0; k < 3; k++) {
      if (this.line) { e = Math.max(e, Math.abs(p[0] + p[2] * X[k] + p[3] * Z[k] - A[k]), Math.abs(p[1] - p[3] * X[k] + p[2] * Z[k] - B[k])); }
      else e = Math.max(e, Math.abs(p[0] + p[1] * X[k] + p[2] * Z[k] - A[k]));
    }
    return e;
  }
  // the function for a triangle's own fit est, its corners and values: a known one that fits them, else a new one
  find(est, X, Z, A, B, hint) {
    if (hint >= 0 && this.miss(hint, X, Z, A, B) < TOL) return hint;
    const k = this.cell(est), L = this.cells.get(k);
    if (L) for (const q of L) if (this.miss(q, X, Z, A, B) < TOL) return q;
    // (a neighbouring cell: the estimate near a cell's edge)
    const parts = k.split(',').map(Number), n = parts.length;
    for (let m = 1; m < 3 ** n; m++) { let c = m, s = ''; for (let i = 0; i < n; i++) { s += (i ? ',' : '') + (parts[i] + (c % 3 === 2 ? -1 : c % 3)); c = Math.floor(c / 3); }
      const M = this.cells.get(s); if (M) for (const q of M) if (this.miss(q, X, Z, A, B) < TOL) return q; }
    const q = this.p.length; this.p.push(est); if (L) L.push(q); else this.cells.set(k, [q]); return q;
  }
  // a corner's values added to function q's least squares (about the chunk's origin o: well conditioned)
  add(q, x, z, a, b) {
    let s = this.acc[q]; if (!s) s = this.acc[q] = new Float64Array(this.line ? 11 : 9);
    if (this.line) { /* u = a0 + dx X + dz Z, v = b0 - dz X + dx Z: sums for the 4x4 normal equations in (a0, b0, dx, dz) */
      s[0]++; s[1] += x; s[2] += z; s[3] += x * x + z * z; s[4] += a; s[5] += b; s[6] += a * x + b * z; s[7] += a * z - b * x; }
    else { s[0]++; s[1] += x; s[2] += z; s[3] += x * x; s[4] += x * z; s[5] += z * z; s[6] += a; s[7] += a * x; s[8] += a * z; }
  }
  // every function refitted over its corners, and moved to world coordinates (a fit that fails: its first, moved)
  refit(ox, oz) {
    for (let q = 0; q < this.p.length; q++) { const s = this.acc[q], p = this.p[q], n = s ? s[0] : 0; let w = null;
      if (this.line) {
        /* normal equations: [n 0 Sx Sz; 0 n Sz -Sx; Sx Sz S2 0; Sz -Sx 0 S2] [a b dx dz] = [Sa Sb Sax+Sbz Saz-Sbx] */
        const Sx = s ? s[1] : 0, Sz = s ? s[2] : 0, S2 = s ? s[3] : 0, D = n * S2 - Sx * Sx - Sz * Sz;
        if (n >= 3 && Math.abs(D) > 1e-9) { let dx = (n * s[6] - Sx * s[4] - Sz * s[5]) / D, dz = (n * s[7] - Sz * s[4] + Sx * s[5]) / D; const l = Math.hypot(dx, dz);
          if (l > 0) { dx /= l; dz /= l; w = [(s[4] - dx * Sx - dz * Sz) / n, (s[5] + dz * Sx - dx * Sz) / n, dx, dz]; } }
        const [a, b, dx, dz] = w || p; this.p[q] = [a - dx * ox - dz * oz, b + dz * ox - dx * oz, dx, dz];
      } else {
        /* [n Sx Sz; Sx Sxx Sxz; Sz Sxz Szz] [c gx gz] = [Sa Sax Saz] */
        if (n >= 3) { w = solve3([[n, s[1], s[2], s[6]], [s[1], s[3], s[4], s[7]], [s[2], s[4], s[5], s[8]]]); if (w && Math.hypot(w[1], w[2]) < 1e-4) w = [s[6] / n, 0, 0]; }
        const [c, gx, gz] = w || p; this.p[q] = [c - gx * ox - gz * oz, gx, gz];
      }
    }
  }
}
function solve3(m) {
  for (let i = 0; i < 3; i++) { let b = i; for (let r = i + 1; r < 3; r++) if (Math.abs(m[r][i]) > Math.abs(m[b][i])) b = r; [m[i], m[b]] = [m[b], m[i]]; if (Math.abs(m[i][i]) < 1e-12) return null;
    for (let r = 0; r < 3; r++) if (r !== i) { const f = m[r][i] / m[i][i]; for (let c = i; c < 4; c++) m[r][c] -= f * m[i][c]; } }
  return [m[0][3] / m[0][0], m[1][3] / m[1][1], m[2][3] / m[2][2]];
}

// part: draw.js's tarmac part ({ pos, nrm, idx, attrs: { aM0..aM9: [Float32Array, 4] } }) -> the record form (above)
export function roadRecords(part, { rounds: SR = SPLIT_ROUNDS, min: SM = SPLIT_MIN } = {}) { /* (rounds, min: the split's, for tools) */
  const t0 = performance.now(), P = part.pos, nv = P.length / 3, I = part.idx, nt = I.length / 3, A = [];
  for (let a = 0; a < 10; a++) A.push(part.attrs['aM' + a][0]);
  const M = (v, f) => A[f >> 2][v * 4 + (f & 3)]; // (corner v's markings float f, 0..39: rib.mark's layout)
  // (about the mesh's first corner: the sums well conditioned)
  const ox = P[0], oz = P[2], LF = new Fits(true), MF = new Fits(false);
  const X = new Float64Array(3), Z = new Float64Array(3), U = new Float64Array(3), V = new Float64Array(3), J = new Float64Array(3), Zero = new Float64Array(3);
  // per triangle and slot: line function (-1: none), its 4 mouth functions; -2: a degenerate triangle (no pixels)
  const tl = new Int32Array(nt * 4).fill(-1), tm = new Int32Array(nt * 16), hintL = [-1, -1, -1, -1], hintM = new Int32Array(16).fill(-1);
  for (let t = 0; t < nt; t++) {
    const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2], vs = [a, b, c];
    for (let k = 0; k < 3; k++) { X[k] = P[vs[k] * 3] - ox; Z[k] = P[vs[k] * 3 + 2] - oz; }
    const e1x = X[1] - X[0], e1z = Z[1] - Z[0], e2x = X[2] - X[0], e2z = Z[2] - Z[0], det = e1x * e2z - e1z * e2x;
    if (Math.abs(det) < 1e-9) { tl[t * 4] = -2; continue; }
    for (let i = 0; i < 4; i++) {
      const o = i * 8; if (!(M(a, o + 6) > 0)) continue; // (hw 0: no line in this slot)
      for (let k = 0; k < 3; k++) { U[k] = M(vs[k], o); V[k] = M(vs[k], o + 1); }
      // u's gradient from the two edges: its direction (dx, dz); then cu, cv about the origin o
      const du1 = U[1] - U[0], du2 = U[2] - U[0]; let gx = (du1 * e2z - du2 * e1z) / det, gz = (du2 * e1x - du1 * e2x) / det; const gl = Math.hypot(gx, gz) || 1; gx /= gl; gz /= gl;
      let cu = 0, cv = 0; for (let k = 0; k < 3; k++) { cu += U[k] - gx * X[k] - gz * Z[k]; cv += V[k] + gz * X[k] - gx * Z[k]; } cu /= 3; cv /= 3;
      const lq = LF.find([cu, cv, gx, gz], X, Z, U, V, hintL[i]); hintL[i] = lq; tl[t * 4 + i] = lq;
      for (let k = 0; k < 3; k++) LF.add(lq, X[k], Z[k], U[k], V[k]);
      for (let j = 0; j < 4; j++) {
        for (let k = 0; k < 3; k++) J[k] = M(vs[k], o + 2 + j);
        const dj1 = J[1] - J[0], dj2 = J[2] - J[0]; let hx = (dj1 * e2z - dj2 * e1z) / det, hz = (dj2 * e1x - dj1 * e2x) / det;
        if (Math.hypot(hx, hz) < 1e-4) hx = hz = 0;
        let cc = 0; for (let k = 0; k < 3; k++) cc += J[k] - hx * X[k] - hz * Z[k]; cc /= 3;
        const mq = MF.find([cc, hx, hz], X, Z, J, Zero, hintM[i * 4 + j]); hintM[i * 4 + j] = mq; tm[t * 16 + i * 4 + j] = mq;
        for (let k = 0; k < 3; k++) MF.add(mq, X[k], Z[k], J[k], 0);
      }
    }
  }
  // the functions refitted over all their corners, in world coordinates; a triangle the refit misses keeps its own fit
  const L0 = LF.p.map((p) => [p[0] - p[2] * ox - p[3] * oz, p[1] + p[3] * ox - p[2] * oz, p[2], p[3]]), M0 = MF.p.map((p) => [p[0] - p[1] * ox - p[2] * oz, p[1], p[2]]);
  LF.refit(ox, oz); MF.refit(ox, oz);
  const lineAt = (q, x, z) => { const p = LF.p[q]; return [p[0] + p[2] * x + p[3] * z, p[1] - p[3] * x + p[2] * z]; }, mouthAt = (p, x, z) => p[0] + p[1] * x + p[2] * z;
  // ---- each triangle's lines, before the reductions ----
  const WX = new Float64Array(3), WZ = new Float64Array(3), acts = new Array(nt).fill(null);
  for (let t = 0; t < nt; t++) {
    if (tl[t * 4] === -2) continue;
    const vs = [I[t * 3], I[t * 3 + 1], I[t * 3 + 2]];
    for (let k = 0; k < 3; k++) { WX[k] = P[vs[k] * 3]; WZ[k] = P[vs[k] * 3 + 2]; }
    const act = [];
    for (let i = 0; i < 4; i++) { let lq = tl[t * 4 + i]; if (lq < 0) continue; const o = i * 8, a = vs[0];
      let lp = LF.p[lq]; /* (the refit, unless it misses this triangle's corners: then the triangle's first fit) */
      for (let k = 0; k < 3; k++) { const [u, v] = lineAt(lq, WX[k], WZ[k]); if (Math.abs(u - M(vs[k], o)) >= TOL * 4 || Math.abs(v - M(vs[k], o + 1)) >= TOL * 4) { lp = L0[lq]; break; } }
      const ms = []; for (let j = 0; j < 4; j++) { const mq = tm[t * 16 + i * 4 + j]; let mp = MF.p[mq];
        for (let k = 0; k < 3; k++) if (Math.abs(mouthAt(mp, WX[k], WZ[k]) - M(vs[k], o + 2 + j)) >= TOL * 4) { mp = M0[mq]; break; }
        ms.push(mp); }
      act.push({ lp, hw: M(a, o + 6), lane: M(a, o + 7), lo: M(a, 32 + 2 * i), hi: M(a, 33 + 2 * i), ms, key: lq + (lp === L0[lq] ? 'o' : ''), mk: ms.map((mp, j) => tm[t * 16 + i * 4 + j] + (mp === M0[tm[t * 16 + i * 4 + j]] ? 'o' : '')) });
    }
    acts[t] = act;
  }
  // ---- the mesh: the game's triangles, split where one's values do not fit in variables (below) ----
  /* (a triangle drawn with the variables-only program (road_low_marks_vlp) has at most two lines that can win in it, each
     with one nearest mouth, or one line; at a junction a triangle often holds three or four lines, or two where one's
     nearest mouth changes. Every value is a straight-line function of world x, z, so the same functions hold on any
     piece of a triangle, and on a smaller piece the exact reductions drop more: such a triangle is cut into four (its
     edges' midpoints), up to SPLIT_ROUNDS times while a piece is over SPLIT_MIN m2. A neighbour sharing a cut edge is cut
     at the same midpoint (into two or three), so no corner lies on another triangle's edge (no cracks) and no pixel's
     values change. The pieces' positions are rounded to float32 as made: the reductions see the corners drawn) */
  const VP = Array.from(P), VN = Array.from(part.nrm); let TV = Array.from(I), TS = []; for (let t = 0; t < nt; t++) TS.push(t);
  const canon = [], ckey = new Map(); const canonOf = (v) => { let c = canon[v]; if (c !== undefined) return c; const k = VP[v * 3] + ',' + VP[v * 3 + 1] + ',' + VP[v * 3 + 2]; c = ckey.get(k); if (c === undefined) ckey.set(k, (c = ckey.size)); return (canon[v] = c); };
  const corners = (k) => { for (let q = 0; q < 3; q++) { const v = TV[k * 3 + q]; WX[q] = VP[v * 3]; WZ[q] = VP[v * 3 + 2]; } };
  const areaOf = (k) => { corners(k); return Math.abs((WX[1] - WX[0]) * (WZ[2] - WZ[0]) - (WZ[1] - WZ[0]) * (WX[2] - WX[0])) / 2; };
  const fits = (rl) => !rl || rl.length <= 1 || (rl.length === 2 && rl[0].lane >= ONE_MOUTH && rl[1].lane >= ONE_MOUTH);
  const reduceAt = (k) => { const act = acts[TS[k]]; if (!act) return null; corners(k); return reduce(act, WX, WZ); };
  let rounds = 0;
  for (; rounds < SR; rounds++) {
    const nk = TS.length, cut = new Set(), ek = (a, b) => { const x = canonOf(a), y = canonOf(b); return x < y ? x * 4194304 + y : y * 4194304 + x; };
    for (let k = 0; k < nk; k++) if (acts[TS[k]] && !fits(reduceAt(k).rl) && areaOf(k) > SM) for (let q = 0; q < 3; q++) cut.add(ek(TV[k * 3 + q], TV[k * 3 + (q + 1) % 3]));
    if (!cut.size) break;
    const mid = new Map(), midOf = (a, b) => { const key = a < b ? a * 4194304 + b : b * 4194304 + a; let m = mid.get(key); if (m !== undefined) return m; m = VP.length / 3;
      for (let e = 0; e < 3; e++) { VP.push(Math.fround((VP[a * 3 + e] + VP[b * 3 + e]) / 2)); VN.push((VN[a * 3 + e] + VN[b * 3 + e]) / 2); } mid.set(key, m); return m; };
    const NV = [], NS = [], put = (s, a, b, c) => { NV.push(a, b, c); NS.push(s); };
    for (let k = 0; k < nk; k++) { const cs = [TV[k * 3], TV[k * 3 + 1], TV[k * 3 + 2]], s = TS[k], f = [0, 1, 2].map((q) => cut.has(ek(cs[q], cs[(q + 1) % 3]))), n = f[0] + f[1] + f[2];
      if (!n) { put(s, cs[0], cs[1], cs[2]); continue; }
      if (n === 3) { const [a, b, c] = cs, m0 = midOf(a, b), m1 = midOf(b, c), m2 = midOf(c, a); put(s, a, m0, m2); put(s, m0, b, m1); put(s, m2, m1, c); put(s, m0, m1, m2); continue; }
      const r = n === 1 ? f.indexOf(true) : (f.indexOf(false) + 1) % 3, a = cs[r], b = cs[(r + 1) % 3], c = cs[(r + 2) % 3], m0 = midOf(a, b);
      if (n === 1) { put(s, a, m0, c); put(s, m0, b, c); } else { const m1 = midOf(b, c); put(s, m0, b, m1); put(s, a, m0, m1); put(s, a, m1, c); } }
    TV = NV; TS = NS;
  }
  const nk = TS.length;
  // ---- the reduced record of each triangle, deduplicated (record 0: empty) ----
  const recs = [null], rid = new Map([['', 0]]), tr = new Int32Array(nk);
  for (let k = 0; k < nk; k++) { const R = reduceAt(k); if (!R) { tr[k] = 0; continue; }
    let r = rid.get(R.key); if (r === undefined) { r = recs.length; rid.set(R.key, r); recs.push(R.rl); } tr[k] = r; }
  // ---- each triangle's program: variables only (road_low_marks_vlp) or the record path (form d) ----
  /* (the vertex stage of road_low.mat form e puts every value the pixel needs in variables when a triangle has no line,
     one line, or two lines that each keep one mouth; the triangles that do are drawn with the variables-only program,
     which has no texel path in its fragment: on the Adreno that dormant path cost 15-19 ms a screen, #642. The rest:
     three or four live lines, or two where a line's nearest mouth changes inside the triangle) */
  const vq = new Uint8Array(nk), area = { v: 0, d: 0, lines3: 0, mouths2: 0 };
  for (let k = 0; k < nk; k++) { const rl = recs[tr[k]], ok = fits(rl), ar = areaOf(k);
    vq[k] = ok ? 1 : 0; if (ok) area.v += ar; else { area.d += ar; if (rl.length > 2) area.lines3 += ar; else area.mouths2 += ar; } }
  // ---- vertices: one per (vertex, record); the triangles of form d first, then the variables-only ones (vAt) ----
  const vmap = new Map(), src = [], rv = [], out = new Uint32Array(nk * 3); let o = 0;
  for (const want of [0, 1]) for (let k = 0; k < nk; k++) { if (vq[k] !== want) continue;
    for (let q = 0; q < 3; q++) { const v = TV[k * 3 + q], key = v * 1048576 + tr[k]; let m = vmap.get(key); if (m === undefined) { m = src.length; vmap.set(key, m); src.push(v); rv.push(tr[k]); } out[o++] = m; } }
  let vAt = 0; for (let k = 0; k < nk; k++) if (!vq[k]) vAt += 3;
  const n2 = src.length, pos = new Float32Array(n2 * 3), nrm = new Float32Array(n2 * 3), ridA = new Float32Array(rv);
  for (let m = 0; m < n2; m++) { const v = src[m]; for (let e = 0; e < 3; e++) { pos[m * 3 + e] = VP[v * 3 + e]; nrm[m * 3 + e] = VN[v * 3 + e]; } }
  const idx = n2 > 65535 ? out : Uint16Array.from(out);
  const nr = recs.length, h = Math.max(1, Math.ceil(nr / RPR)), w = Math.min(nr, RPR) * TEX, table = new Float32Array(w * h * 4);
  for (let r = 1; r < nr; r++) { const y = Math.floor(r / RPR), x0 = (r % RPR) * TEX, at = (c, v4) => table.set(v4, (y * w + x0 + c) * 4);
    recs[r].forEach((l, i) => { at(i, [l.hw, l.lane, l.lo, l.hi]); at(4 + i, l.lp); const f = []; for (const m of l.ms) f.push(m[1], m[2], m[0]); for (let q = 0; q < 3; q++) at(8 + 3 * i + q, f.slice(4 * q, 4 * q + 4)); }); }
  return { pos, nrm, idx, vAt, attrs: { rid: [ridA, 1] }, rec: { table, w, h, n: nr }, st: { tris: nt, trisOut: nk, rounds, vIn: nv, vOut: n2, records: nr, area, ms: performance.now() - t0 } };
}

// a triangle's reduced record from its lines (before the reductions) and its corners: the exact reductions (the header):
// every line that some other line beats everywhere in the triangle dropped (not with a gore: its wedge wins inside it;
// the pixel takes the first of equal scores, so only a strict win drops one), a stretch the triangle lies inside opened,
// a line whose nearest mouth is one mouth over the triangle kept with only it. { rl, key }
function reduce(act0, WX, WZ) {
  let act = act0;
  if (act.length > 1 && !act.some((l) => l.lane >= 256)) {
    const b = act.map((l) => bounds(l, WX, WZ));
    act = act.filter((l, j) => !act.some((m, k) => k !== j && b[k][0] < b[j][1] - 1e-3));
  }
  let key = ''; const rl = [];
  for (const l of act) {
    let lo = l.lo, hi = l.hi, lane = l.lane, ms = l.ms, mk = l.mk;
    if (lane < 256) { let umin = Infinity, umax = -Infinity; for (let k = 0; k < 3; k++) { const u = l.lp[0] + l.lp[2] * WX[k] + l.lp[3] * WZ[k]; umin = Math.min(umin, u); umax = Math.max(umax, u); } if (umin >= lo && umax <= hi) { lo = -BIG; hi = BIG; } }
    const j = dominant(ms, mk, WX, WZ); if (j >= 0) { lane += ONE_MOUTH; ms = [ms[j], ms[j], ms[j], ms[j]]; mk = [mk[j], mk[j], mk[j], mk[j]]; }
    rl.push({ lp: l.lp, hw: l.hw, lane, lo, hi, ms }); key += l.key + ':' + l.hw + ':' + lane + ':' + lo + ':' + hi + ':' + mk.join('/') + '|';
  }
  return { rl, key };
}
// (max over the triangle of a line's score with no zebra bonus, a lower bound of its score anywhere in it: road_records.py
// tri_score_bounds; mScore's distance is convex, so its maximum is at a corner)
function bounds(l, WX, WZ) {
  const [cu, cv, dx, dz] = l.lp, hw = l.hw, lane = l.lane, lo = l.lo, hi = l.hi; let dmax = -Infinity, vmn = Infinity, vmx = -Infinity, vabs = Infinity, umn = Infinity, umx = -Infinity;
  for (let k = 0; k < 3; k++) { const u = cu + dx * WX[k] + dz * WZ[k], v = cv - dz * WX[k] + dx * WZ[k], ex = Math.max(0, lo - u, u - hi); dmax = Math.max(dmax, Math.sqrt(v * v + ex * ex) - hw);
    vmn = Math.min(vmn, v); vmx = Math.max(vmx, v); vabs = Math.min(vabs, Math.abs(v)); umn = Math.min(umn, u); umx = Math.max(umx, u); }
  const vmin = vmn <= 0 && 0 <= vmx ? 0 : vabs, exmin = Math.max(0, lo - umx, umn - hi), lb = Math.max(vmin, exmin) - hw;
  let bonus = false;
  if (lane >= 128 && Math.floor(lane / 64) % 2 === 1 && lb < 0) { let mn = Infinity, mx = -Infinity, amx = 0;
    for (const m of l.ms) for (let k = 0; k < 3; k++) { const d = m[0] + m[1] * WX[k] + m[2] * WZ[k]; mn = Math.min(mn, d); mx = Math.max(mx, d); amx = Math.max(amx, Math.abs(d)); }
    const loDj = mn < 0 && 0 < mx ? Math.min(mn, -amx) : mn; if (loDj < ZEBRA_OUT && mx > ZEBRA_IN) bonus = true; }
  return [dmax, bonus ? lb - 1e4 : lb];
}
// the mouth whose |dj| is the least everywhere in the triangle, or -1 (road_records.py dominant_mouth: exact when
// (dj_k - dj_j) and (dj_k + dj_j) each keep one sign at the three corners)
function dominant(ms, mk, WX, WZ) {
  const F = ms.map((m) => [0, 1, 2].map((k) => m[0] + m[1] * WX[k] + m[2] * WZ[k]));
  for (let j = 0; j < ms.length; j++) { let ok = true;
    for (let k = 0; k < ms.length && ok; k++) { if (k === j || mk[k] === mk[j]) continue; let ap = true, an = true, bp = true, bn = true;
      for (let c = 0; c < 3; c++) { const a = F[k][c] - F[j][c], b = F[k][c] + F[j][c]; if (a < 0) ap = false; if (a > 0) an = false; if (b < 0) bp = false; if (b > 0) bn = false; }
      if (!((ap && bp) || (an && bn))) ok = false; }
    if (ok) return j; }
  return -1;
}
