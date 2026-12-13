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
  for (const { ix, iz, buf, pm, sf, G, edgeH, xz } of jobs) {
    const L = decodeLayout(buf), m = meshChunk(L, grid, G, 'fine', edgeH, pm ? { pts: pointsFrom(unpackMesh(pm)) } : {}); if (sf) applySurface(m, unpackMesh(sf), { L, grid, G }); /* (stage 8b prototype: a whole-chunk surface) */
    const P = physIndex(L, m), h = new Float32Array(xz.length / 2);
    for (let i = 0; i < h.length; i++) h[i] = physAt(L, m, P, xz[i * 2], xz[i * 2 + 1]);
    out.push({ ix, iz, h });
  }
  parentPort.postMessage(out);
});
