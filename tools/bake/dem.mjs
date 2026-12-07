// Measured ground for the layout's height solve (prototype, #NYC streets): a 1 m bare-earth DEM (USGS 3DEP, NYC's 2017
// LiDAR) mosaic per test area, fetched once and kept out of the repo (scratch), as Float32 rows north first plus its
// lat/lon box (<name>.json: w, h, lat0, lat1, lon0, lon1, file). SKY_DEM=a.json,b.json: the solve's natural ground is the
// DEM's where a mosaic covers the point, the hi grid's elsewhere (bake.js opts.ground).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export function demGround(paths, meta) {
  const th = (meta.north || 0) * Math.PI / 180, d = Math.PI / 180, R = 6371008.8, c = Math.cos(th), s = Math.sin(th), kE = R * d * Math.cos(meta.lat0 * d), kN = R * d;
  const M = paths.map((p) => { const m = JSON.parse(readFileSync(p, 'utf8')), b = readFileSync(join(dirname(p), m.file)); return { ...m, a: new Float32Array(b.buffer, b.byteOffset, m.w * m.h) }; });
  return (x, z) => { /* (the game frame's x, z -> lat, lon: realworld.js toLocal inverted) */
    const zp = -z, E = c * x + s * zp, N = -s * x + c * zp, lat = meta.lat0 + N / kN, lon = meta.lon0 + E / kE;
    for (const m of M) { const u = (lon - m.lon0) / (m.lon1 - m.lon0) * m.w - 0.5, v = (m.lat1 - lat) / (m.lat1 - m.lat0) * m.h - 0.5, i = Math.floor(v), j = Math.floor(u);
      if (i < 0 || j < 0 || i >= m.h - 1 || j >= m.w - 1) continue; const fu = u - j, fv = v - i, a = m.a, k = i * m.w + j, h = (a[k] * (1 - fu) + a[k + 1] * fu) * (1 - fv) + (a[k + m.w] * (1 - fu) + a[k + m.w + 1] * fu) * fv;
      if (h === h) return h; }
    return null; };
}
