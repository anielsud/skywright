// A worker of tools/bake/layout.mjs (#475): each chunk's fine points (src/layout/mesh.js meshChunk's first stage, from
// the chunk's file as stored, with no edge heights of today's terrain: the game works out those chunks itself), packed
// (src/layout/meshPack.js) and gzipped: the game's workers mesh from them. Checked here: the fine mesh from them is the
// same, byte for byte, as the one worked out in full (else the bake stops).
// A job: { ix, iz, buf (the chunk's bytes, ungzipped), G (its natural ground at its lattice, as Layout.lattice) } ->
// { ix, iz, pts (gzipped packed points), mg (gHash(G)) }.
import { parentPort } from 'node:worker_threads';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { decodeLayout } from '../../src/layout/format.js';
import { meshChunk } from '../../src/layout/mesh.js';
import { packMesh, unpackMesh, pointsFrom, gHash } from '../../src/layout/meshPack.js';

const hashOf = (m) => {
  const h = createHash('sha1');
  const walk = (v) => {
    if (ArrayBuffer.isView(v)) h.update(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
    else if (v && typeof v === 'object') { for (const k of Object.keys(v).sort()) if (k !== 'stats') { h.update(k); walk(v[k]); } }
    else h.update(String(v));
  };
  walk(m); return h.digest('hex');
};
// (the first place two meshes differ, for the error)
const firstDiff = (x, y, p) => {
  if (ArrayBuffer.isView(x)) { if (x.length !== y?.length) return `${p} length ${x.length} vs ${y?.length}`; for (let i = 0; i < x.length; i++) if (!Object.is(x[i], y[i])) return `${p}[${i}] ${x[i]} vs ${y[i]}`; return null; }
  if (x && typeof x === 'object') { for (const k of Object.keys(x)) if (k !== 'stats') { const d = firstDiff(x[k], y?.[k], p + '.' + k); if (d) return d; } return null; }
  return Object.is(x, y) ? null : `${p} ${x} vs ${y}`;
};
parentPort.on('message', ({ jobs, grid }) => {
  const out = [];
  for (const { ix, iz, buf, G } of jobs) {
    const L = decodeLayout(buf), keep = {}, m = meshChunk(L, grid, G, 'fine', null, { keep }), packed = packMesh(keep.pts);
    const again = meshChunk(decodeLayout(buf), grid, G, 'fine', null, { pts: pointsFrom(unpackMesh(packed)) });
    if (hashOf(again) !== hashOf(m)) throw new Error(`meshes.mjs: ${ix},${iz}: the fine mesh from its baked points differs from the one worked out in full (${firstDiff(m, again, '')})`);
    out.push({ ix, iz, pts: gzipSync(packed, { level: 9 }), mg: gHash(G) });
  }
  parentPort.postMessage(out);
});
