// Stage 8b prototype (area B): what the whole-chunk surface builder (tile_tin.py) needs from today's game, per chunk:
//   prep_<ix>_<iz>.json  { edges: { s, n, w, e: [[x, z, y], ...] today's fine mesh's vertices on that side of the chunk
//                          (x, z exact; y float: the drawn height), decks: today's deck and tube runs reaching the chunk
//                          ({ kind, off, hw, pts [[x, z]], h [y], ends: [{ at: 0 | n-1, x, z, y, dx, dz (out of the deck),
//                          ground: a ground road ends there }] }), rails: rail runs on the ground ({ pts, hw }) }
//   today_<ix>_<iz>.f32  today's fine mesh's physics height on a 1 m lattice, x0..x0+500 by z0..z0+500 (501 x 501, row z)
// Meshed as the game meshes the chunk (its baked fine points), the layout files as they are now (after the 8a bake).
//   node --import ./tools/test/node/setup.mjs tools/proto/stage8/prep.mjs OUTDIR -12,-5 -12,-6 ...
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeLayout } from '../../../src/layout/format.js';
import { meshChunk, latticeOf, physIndex, physAt } from '../../../src/layout/mesh.js';
import { unpackMesh, pointsFrom } from '../../../src/layout/meshPack.js';
import { groundGrid, latticeHeights } from '../../../src/layout/rules.js';
import { scopedWorld } from '../../bake/layout.mjs';

const [OUT, ...CH] = process.argv.slice(2); mkdirSync(OUT, { recursive: true });
const ROOT = new URL('../../../', import.meta.url).pathname, dir = `${ROOT}assets/real/nyc/layout/`, index = JSON.parse(readFileSync(dir + 'index.json', 'utf8'));
const w = await scopedWorld('nyc'), grid = groundGrid(w);
for (const at of CH) {
  const [IX, IZ] = at.split(',').map(Number), e = index.chunks.find((c) => c.ix === IX && c.iz === IZ);
  const buf = gunzipSync(readFileSync(dir + e.file)), L = decodeLayout(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)), G = latticeHeights(w, grid, latticeOf(L, grid));
  const pts = e.pm ? pointsFrom(unpackMesh(gunzipSync(readFileSync(dir + e.pm)))) : null, m = meshChunk(L, grid, G, 'fine', null, pts ? { pts } : {}), ix = physIndex(L, m);
  const X0 = L.x0, Z0 = L.z0, S = L.size, P = m.pos, nv = P.length / 3, used = new Uint8Array(nv); for (const v of m.idx) used[v] = 1;
  const edges = { s: [], n: [], w: [], e: [] };
  for (let v = 0; v < nv; v++) { if (!used[v]) continue; const x = P[v * 3], z = P[v * 3 + 2], y = P[v * 3 + 1]; /* (the drawn height: the neighbour draws its edge at it; a kerb is drawn 0.15 m up, its physics lower) */
    if (z === Z0) edges.s.push([x, z, y]); if (z === Z0 + S) edges.n.push([x, z, y]); if (x === X0) edges.w.push([x, z, y]); if (x === X0 + S) edges.e.push([x, z, y]); }
  edges.s.sort((a, b) => a[0] - b[0]); edges.n.sort((a, b) => a[0] - b[0]); edges.w.sort((a, b) => a[1] - b[1]); edges.e.sort((a, b) => a[1] - b[1]);
  const runs = L.net.runs, ends = []; runs.forEach((r) => { if (r.off || r.h.length < 2) return; const n = r.h.length; ends.push([r.pts[0], r.pts[1]], [r.pts[n * 2 - 2], r.pts[n * 2 - 1]]); });
  const decks = [], rails = [];
  for (const r of runs) {
    const n = r.h.length, pp = []; for (let i = 0; i < n; i++) pp.push([r.pts[i * 2], r.pts[i * 2 + 1]]);
    let bx0 = Infinity, bx1 = -Infinity, bz0 = Infinity, bz1 = -Infinity; for (const [x, z] of pp) { bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x); bz0 = Math.min(bz0, z); bz1 = Math.max(bz1, z); }
    if (bx1 < X0 - 60 || bx0 > X0 + S + 60 || bz1 < Z0 - 60 || bz0 > Z0 + S + 60) continue;
    if (r.off === 'deck' || r.off === 'tube') {
      const E = []; for (const [i, j] of [[0, 1], [n - 1, n - 2]]) { const x = pp[i][0], z = pp[i][1], l = Math.hypot(x - pp[j][0], z - pp[j][1]) || 1;
        E.push({ at: i, x, z, y: r.h[i], dx: (x - pp[j][0]) / l, dz: (z - pp[j][1]) / l, ground: ends.some(([ex, ez]) => Math.hypot(ex - x, ez - z) < 0.5) }); }
      decks.push({ kind: r.kind, off: r.off, hw: r.hw, pave: r.pave, pts: pp, h: Array.from(r.h), ends: E });
    } else if (r.kind === 'rail') rails.push({ pts: pp, hw: r.hw, h: Array.from(r.h) });
  }
  const T = new Float32Array(501 * 501); for (let j = 0; j <= 500; j++) for (let i = 0; i <= 500; i++) T[j * 501 + i] = physAt(L, m, ix, X0 + Math.min(i, 499.999), Z0 + Math.min(j, 499.999));
  let bad = 0; for (const v of T) if (!(v === v)) bad++;
  writeFileSync(`${OUT}/today_${IX}_${IZ}.f32`, Buffer.from(T.buffer));
  const lips = []; for (let q = 0; q < m.tk.length; q++) if (m.tk[q] === 9) { const t = []; for (let r = 0; r < 3; r++) { const v = m.idx[q * 3 + r]; t.push([P[v * 3], P[v * 3 + 2]]); } lips.push(t); } /* (KIND.lip: a portal's opening, no surface) */
  writeFileSync(`${OUT}/prep_${IX}_${IZ}.json`, JSON.stringify({ ix: IX, iz: IZ, file: e.file, edges, decks, rails, lips, tris: m.tk.length, portals: m.portals.length, walls: m.walls ? m.walls.length : 0 }));
  console.log(`${IX},${IZ}: ${m.tk.length} triangles; edge vertices s ${edges.s.length} n ${edges.n.length} w ${edges.w.length} e ${edges.e.length}; decks ${decks.length} (${decks.filter((d) => d.off === 'tube').length} tubes), rails ${rails.length}; portals ${m.portals.length} (lip triangles ${lips.length}); today grid NaN ${bad}`);
}
process.exit(0);
