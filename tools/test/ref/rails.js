// The railways' meshes as the page's JavaScript made them before they were compiled (src/realBuildings.js buildRails at that
// time): what tools/test/roadkern.js holds kern/roads.h railJob to. list: osm.rails -> Map('i,j' of a 2 km square -> its arrays)
const RAIL_COARSE = 5;
export function refRails(list, W) {
  const CELL = 2000, cells = new Map();
    const cellOf = (x, z) => { const k = Math.floor(x / CELL) + ',' + Math.floor(z / CELL); let c = cells.get(k); if (!c) cells.set(k, (c = { pos: grow(Float32Array), idx: grow(Uint32Array), steel: grow(Float32Array), sIdx: grow(Uint32Array), cPos: grow(Float32Array), cIdx: grow(Uint32Array) })); return c; };
    // ys given: the heights to use (the steel rails reuse their bed's: below); returns the heights it used
    const ribbon = (pts, br, width, lift, which, ys) => {
      // (a bridge: straight between its ends' ground, so only the ends are sampled)
      if (!ys && br) { const a = W.sampleGrid(pts[0][0], pts[0][1]), b = W.sampleGrid(pts.at(-1)[0], pts.at(-1)[1]); ys = pts.map((_, i) => a + (b - a) * (i / (pts.length - 1)) + 1); }
      else if (!ys) ys = pts.map((p) => W.sampleGrid(p[0], p[1]));
      // runs of points in one square (consecutive runs share their boundary point, so the ribbon stays closed)
      let i0 = 0;
      while (i0 < pts.length - 1) {
        const c = cellOf(pts[i0][0], pts[i0][1]), k0 = Math.floor(pts[i0][0] / CELL), m0 = Math.floor(pts[i0][1] / CELL);
        let i1 = i0 + 1; while (i1 < pts.length - 1 && Math.floor(pts[i1][0] / CELL) === k0 && Math.floor(pts[i1][1] / CELL) === m0) i1++;
        // the ballast twice: every point, and every RAIL_COARSE-th (and the run's ends) for the squares far away
        for (const step of which ? [1] : [1, RAIL_COARSE]) {
          const out = which ? c.steel : step > 1 ? c.cPos : c.pos, oi = which ? c.sIdx : step > 1 ? c.cIdx : c.idx, o = out.n / 3;
          let n = 0;
          for (let i = i0; i <= i1; i = i < i1 && i + step > i1 ? i1 : i + step) {
            const p = pts[i], a = pts[Math.max(0, i - step)], b = pts[Math.min(pts.length - 1, i + step)], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1;
            const nx = -dz / L * width / 2, nz = dx / L * width / 2;
            out.push(p[0] - nx, ys[i] + lift, p[1] - nz, p[0] + nx, ys[i] + lift, p[1] + nz);
            if (n++) { const k = o + (n - 2) * 2; oi.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } // (counter-clockwise from above: facing up)
            if (i === i1) break;
          }
        }
        i0 = i1;
      }
      return ys;
    };
    for (const [, br, flat, , tun] of list) {
      if (tun) continue;
      const raw = []; for (let k = 0; k < flat.length; k += 2) raw.push([flat[k], flat[k + 1]]);
      const pts = densify(raw, 6);
      if (pts.length < 2) continue;
      const ys = ribbon(pts, br, 3.6, 0.25, 0);
      for (const s of [-0.55, 0.55]) ribbon(offset(pts, s), br, 0.14, 0.45, 1, ys);
    }
  return cells;
}
// a growing typed array: push(6 values), the first n are written (a rail mesh's millions of numbers without a JS
// array's boxing and the copy into a typed one after; the same float32 rounding)
function grow(T) {
  return {
    a: new T(4096), n: 0,
    push(p, q, r, s, t, u) { if (this.n + 6 > this.a.length) { const b = new T(this.a.length * 2); b.set(this.a); this.a = b; } const a = this.a, n = this.n; a[n] = p; a[n + 1] = q; a[n + 2] = r; a[n + 3] = s; a[n + 4] = t; a[n + 5] = u; this.n = n + 6; },
  };
}
// three's computeVertexNormals (indexed) on the arrays: the same sums in the same order, stored as float32 at the same
// points, so byte for byte the same normals, without its per-vertex Vector3/attribute calls (~10x faster on New York's
// 1.4M rail vertices)
export function vertexNormals(P, I) {
  const N = new Float32Array(P.length);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, bx = P[b], by = P[b + 1], bz = P[b + 2];
    const cx = P[c] - bx, cy = P[c + 1] - by, cz = P[c + 2] - bz, ax = P[a] - bx, ay = P[a + 1] - by, az = P[a + 2] - bz;
    const x = cy * az - cz * ay, y = cz * ax - cx * az, z = cx * ay - cy * ax;
    // (all three read before any is written, as three does: a repeated vertex sums the same)
    const a0 = N[a] + x, a1 = N[a + 1] + y, a2 = N[a + 2] + z, b0 = N[b] + x, b1 = N[b + 1] + y, b2 = N[b + 2] + z, c0 = N[c] + x, c1 = N[c + 1] + y, c2 = N[c + 2] + z;
    N[a] = a0; N[a + 1] = a1; N[a + 2] = a2; N[b] = b0; N[b + 1] = b1; N[b + 2] = b2; N[c] = c0; N[c + 1] = c1; N[c + 2] = c2;
  }
  for (let k = 0; k < N.length; k += 3) { const x = N[k], y = N[k + 1], z = N[k + 2], s = 1 / (Math.sqrt(x * x + y * y + z * z) || 1); N[k] = x * s; N[k + 1] = y * s; N[k + 2] = z * s; }
  return N;
}
function densify(pts, step) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(L / step);
    for (let k = 1; k <= n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
  }
  return out;
}
function offset(pts, s) {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1;
    return [p[0] - dz / L * s, p[1] + dx / L * s];
  });
}

