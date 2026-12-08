// Measured ground: a 1 m bare-earth DEM (USGS 3DEP; NYC's 2017 LiDAR) read in the game's frame (#603, #599). Shared by
// the road tools (tools/roads: the scorecard's truth) and the bakes. The data is fetched once per place and kept out of
// the repo, under the main checkout's .cache/dem/<place>/ (every worktree reads the same cache; SKY_DEM_CACHE=dir for
// another), in its truth/ folder: tools/roads/dem_fetch.py writes it.
//
// A cache holds DEM pieces, each <name>.json beside its Float32 rows (north first):
//   - a mosaic: { w, h, lat0, lat1, lon0, lon1, file, box }    (box: the game-frame box it was fetched for, x0 z0 x1 z1)
//   - a pack of small windows of one size: { w, h, file, tiles: [[lat0, lat1, lon0, lon1], ...] }  (tile k at k*w*h)
// A point's height is bilinear in the first piece that covers it (mosaics before windows); null where none does.
//
//   import { demGround, demPieces } from './dem.mjs';
//   const at = demGround(demPieces('nyc'), meta);   at(x, z) -> metres (the DEM's datum: the game's on NYC, #599) | null
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
// the main checkout (a worktree's .git is a file naming it), so worktrees share one cache
const mainRoot = () => { try { const g = join(REPO, '.git'); if (statSync(g).isFile()) { const m = /gitdir:\s*(.+)/.exec(readFileSync(g, 'utf8')); if (m) return m[1].trim().replace(/\/\.git\/worktrees\/.*$/, '/'); } } catch {} return REPO; };
export const demDir = (id) => (process.env.SKY_DEM_CACHE ? join(process.env.SKY_DEM_CACHE, id) : join(mainRoot(), '.cache/dem', id)) + '/truth/'; /* (truth/: only dem_fetch.py writes it, so the truth doesn't move when other tools put their own tiles beside it) */
// every piece in a place's cache (paths to their .json), mosaics first
export function demPieces(id) {
  const d = demDir(id); if (!existsSync(d)) return [];
  const all = readdirSync(d).filter((f) => f.endsWith('.json')).sort().map((f) => join(d, f)).filter((p) => { try { return !!JSON.parse(readFileSync(p, 'utf8')).file; } catch { return false; } });
  return [...all.filter((p) => !JSON.parse(readFileSync(p, 'utf8')).tiles), ...all.filter((p) => JSON.parse(readFileSync(p, 'utf8')).tiles)];
}
// (x, z) -> the DEM's height there, or null; meta: the place's meta.json (lat0, lon0, north: realworld.js toLocal inverted)
export function demGround(paths, meta) {
  const th = (meta.north || 0) * Math.PI / 180, d = Math.PI / 180, R = 6371008.8, c = Math.cos(th), s = Math.sin(th), kE = R * d * Math.cos(meta.lat0 * d), kN = R * d;
  const tiles = []; // (each: lat0, lat1, lon0, lon1, w, h, a: its rows)
  for (const p of paths) { const m = JSON.parse(readFileSync(p, 'utf8')), b = readFileSync(join(dirname(p), m.file)), all = new Float32Array(b.buffer, b.byteOffset, b.byteLength >> 2);
    if (m.tiles) m.tiles.forEach(([la0, la1, lo0, lo1], k) => tiles.push({ lat0: la0, lat1: la1, lon0: lo0, lon1: lo1, w: m.w, h: m.h, a: all.subarray(k * m.w * m.h, (k + 1) * m.w * m.h) }));
    else tiles.push({ lat0: m.lat0, lat1: m.lat1, lon0: m.lon0, lon1: m.lon1, w: m.w, h: m.h, a: all.subarray(0, m.w * m.h) }); }
  // (a bucket grid of ~100 m cells over lat/lon: each cell lists the pieces overlapping it, in order)
  const B = 0.001, cell = new Map(), ck = (la, lo) => Math.floor(la / B) * 1e6 + Math.floor(lo / B);
  tiles.forEach((t, q) => { for (let i = Math.floor(t.lat0 / B); i <= Math.floor(t.lat1 / B); i++) for (let j = Math.floor(t.lon0 / B); j <= Math.floor(t.lon1 / B); j++) { const k = i * 1e6 + j; (cell.get(k) || cell.set(k, []).get(k)).push(q); } });
  return (x, z) => {
    const zp = -z, E = c * x + s * zp, N = -s * x + c * zp, lat = meta.lat0 + N / kN, lon = meta.lon0 + E / kE;
    for (const q of cell.get(ck(lat, lon)) || []) { const m = tiles[q], u = (lon - m.lon0) / (m.lon1 - m.lon0) * m.w - 0.5, v = (m.lat1 - lat) / (m.lat1 - m.lat0) * m.h - 0.5, i = Math.floor(v), j = Math.floor(u);
      if (i < 0 || j < 0 || i >= m.h - 1 || j >= m.w - 1) continue; const fu = u - j, fv = v - i, a = m.a, k = i * m.w + j, h = (a[k] * (1 - fu) + a[k + 1] * fu) * (1 - fv) + (a[k + m.w] * (1 - fu) + a[k + m.w + 1] * fu) * fv;
      if (h === h && h > -100) return h; }
    return null;
  };
}
