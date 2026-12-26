// A place's stored fine points (src/layout/meshPack.js, in layout/ beside each chunk's file) against the ground as it is now: the game takes a chunk's points only if they were made on its own
// natural ground (kern/laying.h, W_MG), and points made on another stop a load that starts there.
//   node --import ./tools/test/node/setup.mjs tools/bake/points.mjs [place...] [--write]
// Said: the chunks whose points are of other ground, exit 1 if there are any; --write: theirs made anew (meshes.mjs, which checks them), the index with them, the old files gone. The chunks'
// own files, and all else, stay as they are. An index of other mesh code or another ground grid (its mk): the place's full bake.
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { decodeLayout } from '../../src/layout/format.js';
import { groundGrid } from '../../src/layout/rules.js';
import { MESH_CODE, meshKey, gHash } from '../../src/layout/meshPack.js';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
// (w: the place's World) -> { grid, key: whether the index's mk is today's, n, stale: [{ e: its line in the index, buf, G }] }
export function pointsOf(w) {
  const L = w.layout, dir = `${REPO}assets/real/${w.loc.id}/layout/`, ix = JSON.parse(readFileSync(dir + 'index.json', 'utf8')), grid = groundGrid(w), stale = []; let n = 0;
  for (const e of ix.chunks) { if (!e.pm) continue; n++; const b = gunzipSync(readFileSync(dir + e.file)), buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.length), { G } = L.lattice(decodeLayout(buf)); if (gHash(G) !== e.mg) stale.push({ e, buf, G }); }
  return { dir, ix, grid, key: meshKey(MESH_CODE.map((f) => readFileSync(REPO + f, 'utf8')), grid) === ix.mk, n, stale };
}
async function again({ dir, ix, grid, stale }) {
  const W = new Worker(new URL('./meshes.mjs', import.meta.url)), made = await new Promise((yes, no) => { W.on('message', yes); W.on('error', no); W.postMessage({ jobs: stale.map(({ e, buf, G }) => ({ ix: e.ix, iz: e.iz, buf, G })), grid }); }); await W.terminate();
  for (const m of made) { const { e } = stale.find((s) => s.e.ix === m.ix && s.e.iz === m.iz), b = Buffer.from(m.pts), f = `${e.file.replace(/\.bin\.gz$/, '')}.p${createHash('sha256').update(b).digest('hex').slice(0, 8)}.bin.gz`; writeFileSync(dir + f, b); if (f !== e.pm) unlinkSync(dir + e.pm); e.pm = f; e.mg = m.mg; }
  writeFileSync(dir + 'index.json', JSON.stringify(ix) + '\n'); return made.length;
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const { worldAt } = await import('../test/node/world.mjs'), args = process.argv.slice(2), ids = args.filter((a) => !a.startsWith('-')); let bad = 0;
  for (const id of ids.length ? ids : ['islands', 'lauterbrunnen', 'canyon', 'nyc']) {
    const t = performance.now(), P = pointsOf((await worldAt(id)).world), names = P.stale.map(({ e }) => `${e.ix},${e.iz}`).join(' '); console.log(`${id}: ${P.n} chunks' points, ${P.stale.length} of other ground ${names}${P.key ? '' : '; THE INDEX IS OF OTHER MESH CODE OR ANOTHER GRID: bake the place'} (${((performance.now() - t) / 1000).toFixed(1)} s)`);
    if (P.key && P.stale.length && args.includes('--write')) console.log(`  ${await again(P)} made anew`); else bad += P.stale.length + !P.key;
  }
  process.exit(bad ? 1 : 0);
}
