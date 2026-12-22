// Cull pieces for a mesh's triangles (#642 cull2: DRAW_PARTS with cull, gfx/core/drawbox.inl partsCullFrame): a range's
// triangles ordered by the square of the ground (size m) their centre is in, the squares in Z order so neighbouring
// squares are next in the index (the core joins visible neighbours into one draw), each square a piece with its box.
// Used by layout.js (the ground and streets) and roadStructures.js (a tile's bridges and tunnels).
// runs(): pieces without reordering, for a mesh whose index order means something (draw ranges by class or facing).
/* (every #642 cull2 switch's start: off with the page global __skyCull2 = false, which a tool sets before the game loads
   (tools/gfx/vertcount.py --off: the same build counted without them, on any place)) */
export const CULL2 = { on: globalThis.__skyCull2 !== false };
export const morton = (x, z) => { let k = 0; for (let b = 0; b < 12; b++) k |= (((x >> b) & 1) << (2 * b)) | (((z >> b) & 1) << (2 * b + 1)); return k >>> 0; };
// idx reordered in place within each range [s0, e0) of ranges (pairs) by the square of each triangle's centre; returns
// per range the pieces [{ offset, count, box }] in index order
export function pieces(idx, P, ranges, size) {
  const out = [];
  for (let r = 0; r + 1 < ranges.length; r += 2) {
    const s0 = ranges[r], nt = Math.floor((ranges[r + 1] - s0) / 3), L = []; out.push(L); if (nt <= 0) continue;
    const cx = new Int32Array(nt), cz = new Int32Array(nt); let mx = Infinity, mz = Infinity;
    for (let t = 0; t < nt; t++) { const a = idx[s0 + 3 * t] * 3, b = idx[s0 + 3 * t + 1] * 3, c = idx[s0 + 3 * t + 2] * 3;
      cx[t] = Math.floor((P[a] + P[b] + P[c]) / (3 * size)); cz[t] = Math.floor((P[a + 2] + P[b + 2] + P[c + 2]) / (3 * size)); if (cx[t] < mx) mx = cx[t]; if (cz[t] < mz) mz = cz[t]; }
    const key = new Uint32Array(nt), ids = new Map(); let lx = -1, lz = -1, lk = 0, ln = 0; /* (a triangle in the square of the one before it: counted with it) */
    for (let t = 0; t < nt; t++) { const x = cx[t] - mx, z = cz[t] - mz; if (x !== lx || z !== lz) { if (ln) ids.set(lk, (ids.get(lk) || 0) + ln); lx = x; lz = z; lk = morton(x, z); ln = 0; } key[t] = lk; ln++; } if (ln) ids.set(lk, (ids.get(lk) || 0) + ln);
    const ks = [...ids.keys()].sort((a, b) => a - b); if (ks.length < 2) { L.push({ offset: s0, count: nt * 3, box: null }); continue; }
    const at = new Map(); let o = 0; for (const k of ks) { at.set(k, o); o += ids.get(k); }
    const src = idx.slice(s0, s0 + nt * 3), start = new Map(at);
    let pk = -1, pj = 0; for (let t = 0; t < nt; t++) { if (key[t] !== pk) { if (pk >= 0) at.set(pk, pj); pk = key[t]; pj = at.get(pk); } const j = pj++; idx[s0 + 3 * j] = src[3 * t]; idx[s0 + 3 * j + 1] = src[3 * t + 1]; idx[s0 + 3 * j + 2] = src[3 * t + 2]; }
    for (const k of ks) { const a = start.get(k), n = ids.get(k); let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (let i = s0 + 3 * a, e = s0 + 3 * (a + n); i < e; i++) { const v = idx[i] * 3, x = P[v], y = P[v + 1], z = P[v + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
      L.push({ offset: s0 + 3 * a, count: 3 * n, box: [x0 - 0.5, y0 - 0.5, z0 - 0.5, x1 + 0.5, y1 + 0.5, z1 + 0.5] }); }
  }
  return out;
}

// the index [0, n) as pieces of k triangles in its own order (nothing moved: a draw range over it keeps its meaning), each
// with its box: P positions (stride 3 or 4, as stored), m world-from-object (column-major 16) or null
export function runs(idx, n, P, stride, k, m = null) {
  const out = [], q = 3 * k;
  for (let a = 0; a < n; a += q) {
    const e = Math.min(n, a + q), b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let i = a; i < e; i++) { const v = idx[i] * stride; for (let c = 0; c < 3; c++) { const x = P[v + c]; if (x < b[c]) b[c] = x; if (x > b[c + 3]) b[c + 3] = x; } }
    out.push({ offset: a, count: e - a, box: m ? boxTo(b, m) : b });
  }
  return out;
}
// an object box through a world-from-object matrix: the world box of its 8 corners
export function boxTo(b, m) {
  const o = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let c = 0; c < 8; c++) { const x = c & 1 ? b[3] : b[0], y = c & 2 ? b[4] : b[1], z = c & 4 ? b[5] : b[2];
    for (let r = 0; r < 3; r++) { const w = m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]; if (w < o[r]) o[r] = w; if (w > o[r + 3]) o[r + 3] = w; } }
  return [o[0] - 0.5, o[1] - 0.5, o[2] - 0.5, o[3] + 0.5, o[4] + 0.5, o[5] + 0.5];
}
