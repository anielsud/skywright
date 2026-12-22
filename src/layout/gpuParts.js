// The last step of a layout chunk's meshing, done where it's meshed (a worker): what draw.js works out, turned into the very arrays the
// page hands the GPU, so a chunk's arrival costs the page no per-vertex work (before, runtime.js and gfx/layers/layout.js cut, ordered
// and joined them there). kern/layout.cpp does the whole job in compiled code (layoutK.js); this is the same step in JavaScript, for a
// chunk that one leaves to it (fine points not baked) and for the comparison of the two (tools/test/layoutkern.js).
//   gpuParts(m, d, level): d (draw.js drawBuffers, its carriageway's markings as records, roadRecords.js), changed in place:
//     surf: + box, pc: its cull pieces a group [[{ offset, count, sq, box }]] (pieces.js; sq: the square of the ground it's over)
//     parts[*]: + box, vAt, cut (fine tarmac and pavement: the index holds two levels), pc: [near 0, near 1, far 0, far 1] pieces
//     wall: the retaining walls' { pos, nrm, uv, idx } | null;  box: water's, wall's, each of the rails'
import { pieces, morton } from '../gfx/layers/pieces.js';

export const SPLIT_LEN = 6; // (m: a fine chunk's pavements and carriageway, lit per vertex, in edges of at most this near the camera)
export const SQ_FINE = 125, SQ_BLOCK = 250; // (m: the squares of the ground a chunk's triangles are sent in: a fine one's, a coarse one's)
export const SEG_N = 13; // (walls.js SEG_N: numbers a wall segment)

export function boxOf(P) { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let v = 0; v + 2 < P.length; v += 3) for (let q = 0; q < 3; q++) { const x = P[v + q]; if (x < b[q]) b[q] = x; if (x > b[q + 3]) b[q + 3] = x; } return b; }
function boxIdx(idx, P, o, n) { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let i = o; i < o + n; i++) { const v = idx[i] * 3; for (let q = 0; q < 3; q++) { const x = P[v + q]; if (x < b[q]) b[q] = x; if (x > b[q + 3]) b[q + 3] = x; } } return [b[0] - 0.5, b[1] - 0.5, b[2] - 0.5, b[3] + 0.5, b[4] + 0.5, b[5] + 0.5]; }
/* (#642 ground adopt) long triangles cut by longest-edge bisection to edges of at most len m, so the Gouraud sheen of a low sun follows
   the per-pixel one (every attribute is linear over a triangle and a midpoint takes the mean: nothing else in the picture moves).
   attrs [[array, size]] (each array replaced by the longer one), idx, ranges [s0, e0 (= s1), e1, ...] of idx: each range's triangles
   cut in order; returns { idx, ends: each range's end in the new index } */
export function splitLong(attrs, idx, ranges, len) {
  const size = attrs.map((a) => a[1]), out = attrs.map((a) => Array.from(a[0]));
  const mid = new Map(), L2 = len * len, I = [], ends = []; let nv = out[0].length / 3;
  const midOf = (a, b) => { const k = a < b ? a * 4294967296 + b : b * 4294967296 + a; let m = mid.get(k); if (m !== undefined) return m;
    m = nv++; for (let q = 0; q < out.length; q++) { const s = size[q], A = out[q]; for (let c = 0; c < s; c++) A[m * s + c] = (A[a * s + c] + A[b * s + c]) / 2; } mid.set(k, m); return m; };
  const d2 = (a, b) => { const X = out[0]; return (X[a * 3] - X[b * 3]) ** 2 + (X[a * 3 + 1] - X[b * 3 + 1]) ** 2 + (X[a * 3 + 2] - X[b * 3 + 2]) ** 2; };
  for (let r = 0; r + 1 < ranges.length; r++) {
    for (let t = ranges[r]; t + 2 < ranges[r + 1] + 1; t += 3) {
      const st = [idx[t], idx[t + 1], idx[t + 2]];
      while (st.length) { const c = st.pop(), b = st.pop(), a = st.pop(), ab = d2(a, b), bc = d2(b, c), ca = d2(c, a);
        if (ab <= L2 && bc <= L2 && ca <= L2) { I.push(a, b, c); continue; }
        if (ab >= bc && ab >= ca) { const m = midOf(a, b); st.push(a, m, c, m, b, c); }
        else if (bc >= ca) { const m = midOf(b, c); st.push(b, m, a, m, c, a); }
        else { const m = midOf(c, a); st.push(c, m, b, m, a, b); } }
    }
    ends.push(I.length);
  }
  for (let q = 0; q < attrs.length; q++) attrs[q][0] = Float32Array.from(out[q]);
  return { idx: nv > 65535 ? Uint32Array.from(I) : Uint16Array.from(I), ends };
}
/* (the pieces of idx's ranges, each with its square, a lone one with its box too) */
const sq = (idx, P, ranges, size) => { const R = pieces(idx, P, ranges, size); for (const L of R) for (const q of L) { q.box ||= boxIdx(idx, P, q.offset, q.count); const a = idx[q.offset] * 3, b = idx[q.offset + 1] * 3, c = idx[q.offset + 2] * 3; q.sq = [Math.floor((P[a] + P[b] + P[c]) / (3 * size)), Math.floor((P[a + 2] + P[b + 2] + P[c + 2]) / (3 * size))]; } return R; };
/* (#642 lod-far) the two levels of a fine part: its triangles in squares (the far level), then each square's cut (the near level, the same
   boxes); the index [near ranges, far ranges] over the same vertices */
function levels(attrs, idx, ranges) {
  const P = attrs[0][0], far = sq(idx, P, ranges, SQ_FINE), bounds = []; let end = 0;
  for (const L of far) for (const q of L) { bounds.push(q.offset); end = q.offset + q.count; } bounds.push(end);
  const S = splitLong(attrs, idx, bounds, SPLIT_LEN), nS = S.idx.length, all = new S.idx.constructor(nS + idx.length); all.set(S.idx); all.set(idx, nS); let k = 0;
  const near = far.map((F) => F.map((q) => { const a = k ? S.ends[k - 1] : 0, b = S.ends[k++]; return { offset: a, count: b - a, box: q.box, sq: q.sq }; }).filter((q) => q.count > 0));
  for (const L of far) for (const q of L) q.offset += nS;
  return { idx: all, pc: [near[0] || [], near[1] || [], far[0] || [], far[1] || []] };
}
/* (#474) a fine chunk's alleys (its surface's material 1: the tarmac's texture and colour, roadMat) drawn with its tarmac, their markings'
   record 0 (none painted), one draw not two: their triangles out of the surface's groups, onto the tarmac's arrays */
function alleyIntoTarmac(d) {
  const s = d.surf, p = d.parts.tarmac, G = s.groups, q = G.findIndex((v, k) => k % 3 === 2 && v === 1) - 2; if (!p || q < 0) return;
  const st = G[q], n = G[q + 1], map = new Map(), loc = new Uint32Array(n);
  for (let x = 0; x < n; x++) { const v = s.idx[st + x]; let m = map.get(v); if (m === undefined) map.set(v, (m = map.size)); loc[x] = m; }
  const nv0 = p.pos.length / 3, nv = nv0 + map.size, pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3); pos.set(p.pos); nrm.set(p.nrm);
  for (const [v, m] of map) for (let a = 0; a < 3; a++) { pos[(nv0 + m) * 3 + a] = s.pos[v * 3 + a]; nrm[(nv0 + m) * 3 + a] = s.nrm[v * 3 + a]; }
  const attrs = {}; for (const [a, [X, size]] of Object.entries(p.attrs)) { const Y = new X.constructor(nv * size); Y.set(X); attrs[a] = [Y, size]; }
  const idx = new (nv > 65535 ? Uint32Array : Uint16Array)(p.idx.length + n); idx.set(p.idx); for (let x = 0; x < n; x++) idx[p.idx.length + x] = loc[x] + nv0;
  d.parts.tarmac = { ...p, pos, nrm, attrs, idx }; G.splice(q, 3);
}
// the retaining walls (walls.js, segments of SEG_N): a box along each, its faces o0 and o1 out along n from the step, from its foot to its top
export function wallMesh(S) {
  const nSeg = Math.floor((S?.length || 0) / SEG_N); if (!nSeg) return null; const P = new Float32Array(nSeg * 60), N = new Float32Array(nSeg * 60), U = new Float32Array(nSeg * 40), I = new Uint32Array(nSeg * 30); let along = 0, nv = 0, ni = 0;
  const V = new Float64Array(24); /* (a segment's 8 corners: x, y, z each; iA0 iA1 iB0 iB1 oA0 oA1 oB0 oB1) */
  const put = (k, u, nx, ny, nz) => { const q = nv * 3, w = nv * 2, y = V[k * 3 + 1]; P[q] = V[k * 3]; P[q + 1] = y; P[q + 2] = V[k * 3 + 2]; N[q] = nx; N[q + 1] = ny; N[q + 2] = nz; U[w] = u; U[w + 1] = y / 3; nv++; };
  /* (a face: corners a b cc d, its normal; flipped (d cc b a, ua and ub swapped) when it faces the other way: each face's front outward; its 4 corners, indexed: #480) */
  const quad = (fl, a, b, cc, d, nx, ny, nz, ua, ub) => { const b0 = nv; if (fl) { put(d, ub, nx, ny, nz); put(cc, ua, nx, ny, nz); put(b, ua, nx, ny, nz); put(a, ub, nx, ny, nz); } else { put(a, ua, nx, ny, nz); put(b, ub, nx, ny, nz); put(cc, ub, nx, ny, nz); put(d, ua, nx, ny, nz); } I[ni++] = b0; I[ni++] = b0 + 1; I[ni++] = b0 + 2; I[ni++] = b0; I[ni++] = b0 + 2; I[ni++] = b0 + 3; };
  for (let o = 0; o + SEG_N <= S.length; o += SEG_N) { const ax = S[o], az = S[o + 1], bx = S[o + 2], bz = S[o + 3], nx = S[o + 4], nz = S[o + 5], tA = S[o + 6], fA = S[o + 7], tB = S[o + 8], fB = S[o + 9], o0 = S[o + 10], o1 = S[o + 11], l = Math.hypot(bx - ax, bz - az); if (l < 1e-3) continue;
    const ua = along / 3, ub = (along + l) / 3; along += l;
    const pt = (k, x, z, off, y) => { V[k * 3] = x + nx * off; V[k * 3 + 1] = y; V[k * 3 + 2] = z + nz * off; };
    pt(0, ax, az, o0, fA); pt(1, ax, az, o0, tA); pt(2, bx, bz, o0, fB); pt(3, bx, bz, o0, tB); pt(4, ax, az, o1, fA); pt(5, ax, az, o1, tA); pt(6, bx, bz, o1, fB); pt(7, bx, bz, o1, tB);
    const ux = (bx - ax) / l, uz = (bz - az) / l, fwd = (nx * -uz + nz * ux) > 0; /* (winding: each face's front outward) */
    quad(!fwd, 4, 6, 7, 5, nx, 0, nz, ua, ub); quad(fwd, 0, 2, 3, 1, -nx, 0, -nz, ua, ub); quad(fwd, 1, 3, 7, 5, 0, 1, 0, ua, ub); quad(!fwd, 0, 4, 5, 1, -ux, 0, -uz, ua, ub); quad(!fwd, 6, 2, 3, 7, ux, 0, uz, ua, ub); } /* (its faces, top and ends) */
  return nv ? { pos: P.slice(0, nv * 3), nrm: N.slice(0, nv * 3), uv: U.slice(0, nv * 2), idx: nv > 65535 ? I.slice(0, ni) : Uint16Array.from(I.subarray(0, ni)) } : null;
}
export function gpuParts(m, d, level) {
  const fine = level === 'fine', size = fine ? SQ_FINE : SQ_BLOCK, s = d.surf; if (fine) alleyIntoTarmac(d);
  { const rg = []; for (let q = 0; q < s.groups.length; q += 3) rg.push(s.groups[q], s.groups[q] + s.groups[q + 1]); s.pc = sq(s.idx, s.pos, rg, size); s.box = boxOf(s.pos); }
  for (const name of ['tarmac', 'walk', 'track']) { const p = d.parts[name]; if (!p) continue; const ni = p.idx.length, cut = fine && name !== 'track', ks = Object.keys(p.attrs), rg = name === 'tarmac' ? [0, p.vAt, p.vAt, ni] : [0, ni]; p.vAt = name === 'tarmac' ? p.vAt : ni;
    if (cut) { const A = [[p.pos, 3], [p.nrm, 3], ...ks.map((k) => [...p.attrs[k]])], L = levels(A, p.idx, rg); p.pos = A[0][0]; p.nrm = A[1][0]; ks.forEach((k, q) => { p.attrs[k] = A[q + 2]; }); p.idx = L.idx; p.pc = L.pc; } else { const L = sq(p.idx, p.pos, rg, size); p.pc = [L[0] || [], L[1] || [], [], []]; }
    p.cut = cut; p.box = boxOf(p.pos); }
  d.wall = fine ? wallMesh(m.walls) : null; for (const o of [d.wall, d.water]) if (o) o.box = boxOf(o.pos);
  if (d.rails) { d.rails.box = {}; for (const k in d.rails.pos) d.rails.box[k] = boxOf(d.rails.pos[k]); }
  return d;
}
/* chunks' triangles laid together by their squares (Z order over all of them, as pieces.js orders a mesh's): list [{ idx, base (its vertices'
   first in the whole), pc (its pieces) }], written into out from at; -> { end, pc: the pieces there } (a square is one chunk's: chunks are
   whole numbers of squares) */
export function lay(list, out, at) {
  const Q = []; let mx = Infinity, mz = Infinity; for (const e of list) for (const p of e.pc) { Q.push([0, e, p]); if (p.sq[0] < mx) mx = p.sq[0]; if (p.sq[1] < mz) mz = p.sq[1]; }
  for (const q of Q) q[0] = morton(q[2].sq[0] - mx, q[2].sq[1] - mz); Q.sort((a, b) => a[0] - b[0]); const pc = [];
  for (const [, e, p] of Q) { const { idx, base } = e, end = p.offset + p.count; pc.push({ offset: at, count: p.count, box: p.box }); for (let i = p.offset; i < end; i++) out[at++] = idx[i] + base; }
  return { end: at, pc };
}
