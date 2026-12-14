// Stage 7 prototype (area B): area B's chunks built in the Node World at every quality tier (tools/test/node/world.mjs
// nodeWorld), each chunk's fine mesh with its surface file applied as the game's worker does (layout/layoutWork.js:
// meshChunk, applySurface, drawBuffers, railBuffers, mergeRails), and what reaches the near rails' mesh (the paint).
//   node --import ./tools/test/node/setup.mjs tools/proto/stage7/tiers.mjs OUT.json -12,-5 -12,-6 -11,-5 -11,-6
import { writeFileSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { nodeWorld } from '../../test/node/world.mjs';
import { meshChunk } from '../../../src/layout/mesh.js';
import { unpackMesh } from '../../../src/layout/meshPack.js';
import { applySurface, mergeRails } from '../../../src/layout/surface.js';
import { drawBuffers, railBuffers } from '../../../src/layout/draw.js';

const [OUT, ...CH] = process.argv.slice(2), ROOT = new URL('../../../', import.meta.url).pathname, res = {};
for (const q of ['low', 'medium', 'high', 'ultra']) {
  const t0 = performance.now(), { world: w } = await nodeWorld('nyc', q), L = w.layout, r = { tier: w.qName ?? q, chunks: {} };
  for (const k of CH) {
    const [ix, iz] = k.split(',').map(Number), h = L.heightAt((ix + 0.5) * 500, (iz + 0.5) * 500), c = L.chunks.get(k), e = L.index.get(k);
    const { grid, G } = L.lattice(c.L), m = meshChunk(c.L, grid, G, 'fine', L.edgeH(c)), sx = e.sf ? applySurface(m, unpackMesh(gunzipSync(readFileSync(ROOT + L.dir + e.sf))), { L: c.L, grid, G }) : null;
    const d = drawBuffers(m, w.waterLevel ?? null); d.rails = mergeRails(railBuffers(c.L, m), sx);
    const tar = d.parts.tarmac, M = tar ? tar.attrs.aM1[0] : null; let marked = 0; if (M) for (let v = 0; v < M.length; v += 4) if (M[v + 2] > 0) marked++; /* (aM1.z: the first line's half width: > 0 where the shader paints) */
    r.chunks[k] = { heightAtCentre: +h.toFixed(2), sf: e.sf || null, whole: c.m.fine?.surfStats?.whole || 0, paintTris: d.rails?.idx?.paint ? d.rails.idx.paint.length / 3 : 0, paintCol: !!d.rails?.col?.paint,
      tarmacCorners: tar ? tar.pos.length / 3 : 0, tarmacCornersShaderMarked: marked, railKeys: d.rails ? Object.keys(d.rails.pos) : [] };
  }
  r.s = +((performance.now() - t0) / 1000).toFixed(1); res[q] = r; console.log(JSON.stringify(r)); w.dispose?.();
}
writeFileSync(OUT, JSON.stringify(res, null, 1));
process.exit(0);
