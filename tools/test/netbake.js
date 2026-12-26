// Node suite: each place's network bake (assets/real/<id>/net.bin.gz, tools/bake/network.mjs) is the network today's code works
// out, byte for byte (#405). The bake's key (NET_CODE) names only the files that work the network out, so an edit
// elsewhere (roads.js's meshes, world.js's drawing) doesn't stale it. This check catches what the key leaves out: code
// outside NET_CODE that changes the network (a helper it imports, the World's setup) shows here as a difference, while
// bakekeys (which compares only keys) would pass and the game would have the old roads.
// A failure: re-bake (node --import ./tools/test/node/setup.mjs tools/bake/all.mjs <place>), and add the file that
// changed the network to NET_CODE if it isn't there.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../', import.meta.url)), PLACES = ['islands', 'lauterbrunnen', 'canyon', 'nyc'];
export const nodeSuite = { files: ['src/netBake.js', 'tools/bake/network.mjs', 'tools/bake/netFile.mjs', 'tools/bake/roadnet.mjs', 'kern/airportPlan.h', 'kern/placeData.h', 'vendor/kern/field.js', 'src/netGrade.js', 'src/realworld.js', 'src/world.js', 'src/roads.js', 'src/roadgrade.js', 'src/junctions.js', 'src/stuntPark.js', 'tools/test/netbake.js'] };

export function cases() { return PLACES.map((id) => ({ id: `network bake is today's work-out: ${id}`, place: id, world: id, cost: id === 'nyc' ? 30 : 6 })); }

export async function runCase(c) {
  const id = c.place, { worldAt } = await import('./node/world.mjs'), { workOutNet } = await import('../bake/network.mjs'), { netHeader, decodeNet } = await import('../bake/netFile.mjs');
  const w = (await worldAt(id)).world, baked = new Uint8Array(gunzipSync(readFileSync(`${REPO}assets/real/${id}/net.bin.gz`))), key = netHeader(baked).key;
  const t = performance.now(), now = workOutNet(w, key).bytes, ms = performance.now() - t;
  let same = now.length === baked.length; for (let i = 0; same && i < now.length; i++) if (now[i] !== baked[i]) same = false;
  let why = `${(baked.length / 1e6).toFixed(2)} MB the same (worked out in ${(ms / 1000).toFixed(1)} s)`;
  if (!same) { // (where: the first road that differs)
    const A = decodeNet(baked).roads, B = decodeNet(now).roads, k = A.findIndex((a, q) => JSON.stringify(a) !== JSON.stringify(B[q]));
    why = `DIFFERS: ${A.length} roads baked, ${B.length} today; first differing road ${k} (${A[k]?.kind ?? B[k]?.kind}). Re-bake (tools/bake/all.mjs ${id}); if NET_CODE's files are unchanged, the change came from a file NET_CODE leaves out: add it`;
  }
  return [{ name: `${id}: network bake (net.bin.gz) is the network today's code works out`, ok: same, why }];
}
