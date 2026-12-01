// Twin carriageways (#358): a road's two directions mapped as two one-way ways side by side. Each is given its class's full
// width (a highway's 10.5 m), so where they run 6-8 m apart their strips overlap by metres, and two ways at their own heights
// (a hillside's) share one surface: no height suits both. Each is narrowed to fit beside its twin: at most half the two
// centre lines' separation, less half a MEDIAN, along the stretch they run together (the median separation over it, so
// where they close in to a junction doesn't set it); never under MIN_HW, never wider than it was. The layout's seams then
// part them (rules.js), each its own height
export const MEDIAN = 0.5, MIN_HW = 2, TWIN_COS = 0.87, TWIN_STEP = 4;

// roads: the World's (world.js net.roads, pts [{x, z}], width, oneway). Narrows widths in place; returns how many
export function twinWidths(roads) {
  const C = 25, grid = new Map(), key = (i, j) => i * 100003 + j, ways = roads.filter((r) => r.oneway && !r.minor && r.kind !== 'rail' && r.pts?.length >= 2);
  ways.forEach((r, ri) => { const P = r.pts; for (let k = 0; k + 1 < P.length; k++) { const a = P[k], b = P[k + 1], w = r.width / 2 + 2;
    for (let i = Math.floor((Math.min(a.x, b.x) - w) / C); i <= Math.floor((Math.max(a.x, b.x) + w) / C); i++) for (let j = Math.floor((Math.min(a.z, b.z) - w) / C); j <= Math.floor((Math.max(a.z, b.z) + w) / C); j++) (grid.get(key(i, j)) || grid.set(key(i, j), []).get(key(i, j))).push([ri, k]); } });
  const sep = ways.map(() => new Map()); // (per way: its twin -> the separations sampled along it)
  ways.forEach((A, ai) => { const P = A.pts;
    for (let k = 0; k + 1 < P.length; k++) { const a = P[k], b = P[k + 1], l = Math.hypot(b.x - a.x, b.z - a.z); if (l < 0.1) continue; const ux = (b.x - a.x) / l, uz = (b.z - a.z) / l;
      for (let u = TWIN_STEP / 2; u < l; u += TWIN_STEP) { const x = a.x + ux * u, z = a.z + uz * u, best = new Map();
        for (const [bi, q] of grid.get(key(Math.floor(x / C), Math.floor(z / C))) || []) { if (bi === ai) continue; const B = ways[bi], c = B.pts[q], e = B.pts[q + 1], dx = e.x - c.x, dz = e.z - c.z, L2 = dx * dx + dz * dz || 1e-9, L = Math.sqrt(L2);
          if ((ux * dx + uz * dz) / L > -TWIN_COS) continue; /* (the opposite way, along it) */ const t = Math.max(0, Math.min(1, ((x - c.x) * dx + (z - c.z) * dz) / L2)), d = Math.hypot(x - c.x - dx * t, z - c.z - dz * t);
          if (d >= (A.width + B.width) / 2 + 1) continue; /* (their strips within a metre of touching) */ const o = best.get(bi); if (o == null || d < o) best.set(bi, d); }
        for (const [bi, d] of best) (sep[ai].get(bi) || sep[ai].set(bi, []).get(bi)).push(d); } } });
  let n = 0; const hw = ways.map((r) => r.width / 2);
  ways.forEach((A, ai) => { for (const [bi, ds] of sep[ai]) { const ds2 = ds.concat(sep[bi].get(ai) || []); if (ds2.length < 3) continue; /* (together 12 m and more) */ ds2.sort((p, q) => p - q);
    const s = ds2[Math.floor(ds2.length / 2)], cap = Math.max(MIN_HW, s / 2 - MEDIAN / 2); if (cap < hw[ai]) hw[ai] = cap; } });
  ways.forEach((r, ri) => { if (hw[ri] < r.width / 2 - 1e-3) { r.width = 2 * hw[ri]; n++; } });
  return n;
}
