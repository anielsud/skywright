// A worker of tools/bake/lanes.mjs (#603 step 5): a layout chunk's fine mesh, as the game's workers make it (from the
// bake's points where the game would use them: meshPack.js, runtime.js bakedOk), and the physics height on it
// (mesh.js physAt, what Layout.heightAt gives) at each of the lane samples given.
// A job: { ix, iz, buf (the chunk's bytes, ungzipped), pm (its baked points, ungzipped, or null), G, edgeH, xz (Float32Array
// x, z, ...) } -> { ix, iz, h (Float32Array: NaN off the mesh) }.
import { parentPort } from 'node:worker_threads';
import { decodeLayout } from '../../src/layout/format.js';
import { meshChunk, physIndex, physAt } from '../../src/layout/mesh.js';
import { unpackMesh, pointsFrom } from '../../src/layout/meshPack.js';
import { applySurface } from '../../src/layout/surface.js';

parentPort.on('message', ({ jobs, grid }) => {
  const out = [];
  for (const { ix, iz, buf, pm, sf, G, edgeH, xz, y0, deck } of jobs) {
    const L = decodeLayout(buf), m = meshChunk(L, grid, G, 'fine', edgeH, pm ? { pts: pointsFrom(unpackMesh(pm)) } : {}); if (sf) applySurface(m, unpackMesh(sf), { L, grid, G }); /* (stage 8b prototype: a whole-chunk surface) */
    const P = physIndex(L, m), h = new Float32Array(xz.length / 2);
    for (let i = 0; i < h.length; i++) h[i] = physAt(L, m, P, xz[i * 2], xz[i * 2 + 1]);
    if (deck && m.deckS) { const D = physIndex(L, m.deckS); for (let i = 0; i < h.length; i++) { const hd = physAt(L, m.deckS, D, xz[i * 2], xz[i * 2 + 1]); if (hd === hd && hd <= y0[i] + 1.5 && hd >= y0[i] - 3) h[i] = hd; } } /* (stage 6 prototype: a measured deck over the point, for a lane not well below it: World.groundAt's rule) */
    out.push({ ix, iz, h });
  }
  parentPort.postMessage(out);
});
