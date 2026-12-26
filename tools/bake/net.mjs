// The network alone (net.bin.gz), worked out again and written, when the heights it stands on changed but nothing the
// layout's tiles are baked on did (sea_heights.py): refused if a road inside a tile with a baked file comes out elsewhere
// or at another height, which takes a whole bake (all.mjs).
//   node --max-old-space-size=8000 --import ./tools/test/node/setup.mjs tools/bake/net.mjs nyc
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
process.env.SKY_NETBAKE = '0'; globalThis.SKY_NETBAKE = false;
const id = process.argv[2] || 'nyc', dir = new URL(`../../assets/real/${id}/`, import.meta.url), file = new URL('net.bin.gz', dir);
await import('./layout.mjs'); const { worldAt } = await import('../test/node/world.mjs'), { decodeNet } = await import('./netFile.mjs'), { keep } = await import('./stamps.mjs');
const was = decodeNet(new Uint8Array(gunzipSync(readFileSync(file)))).roads, bytes = (await worldAt(id)).world.netBytes; if (!bytes) throw new Error('no network worked out');
const now = decodeNet(bytes).roads, ix = JSON.parse(readFileSync(new URL('layout/index.json', dir))), S = ix.size, baked = new Set(ix.chunks.map((c) => c.ix + ',' + c.iz)); let roads = 0, bad = was.length !== now.length ? 1 : 0;
if (!bad) for (let i = 0; i < was.length; i++) {
  const p = was[i].pts, q = now[i].pts; let any = p.length !== q.length;
  for (let k = 0; k < p.length && k < q.length; k++) if (p[k].x !== q[k].x || p[k].z !== q[k].z || Math.abs(p[k].y - q[k].y) > 1e-4) { any = true; if (baked.has(Math.floor(p[k].x / S) + ',' + Math.floor(p[k].z / S))) bad++; }
  if (any) roads++;
}
if (bad) { console.error(`${id}: ${bad} points of roads in the layout's tiles differ: bake it whole (all.mjs ${id})`); process.exit(1); }
writeFileSync(file, gzipSync(bytes, { level: 9 })); keep(); console.log(`${id}: ${roads} of ${now.length} roads differ, none in a baked tile: net.bin.gz written`); process.exit(0);
