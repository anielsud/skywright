// Stage 7 prototype (area B): the traffic with the measured lanes built at every quality tier in the Node World
// (tools/test/node/world.mjs nodeWorld): the measured lanes applied (laneMeasured.js), the cars put on them and driven,
// and none left on a lane they replaced.
//   node --import ./tools/test/node/setup.mjs tools/proto/stage7/traffictiers.mjs OUT.json
import { writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { nodeWorld } from '../../test/node/world.mjs';

const [OUT] = process.argv.slice(2), res = {};
for (const q of ['low', 'medium', 'high', 'ultra']) {
  const t0 = performance.now(), { world: w } = await nodeWorld('nyc', q), { Vehicles } = await import('../../../src/vehicles.js');
  const V = new Vehicles(new THREE.Scene(), w), G = V.graph, baked = await V.lanesReady, M = G.measured || [];
  const cam = new THREE.Vector3(-5500, 300, -2750); let placed = 0;
  for (const c of V.cars) if (!c.path.loop && M.length && V.place(c, M[Math.floor(V.r() * M.length)])) placed++;
  let onM = 0, onGone = 0, moves = 0; const n0 = new Map(V.cars.map((c) => [c, c.path]));
  for (let k = 0; k < 60 * 20; k++) { V.update(1 / 20, cam); if (k % 100 === 99) for (const c of V.cars) { if (c.path.measured) onM++; if (c.path.gone) onGone++; } }
  for (const c of V.cars) if (n0.get(c) !== c.path) moves++;
  res[q] = { tier: w.qName ?? q, bakedLanes: baked, measuredLanes: M.length, signalsAdopted: M.filter((L) => V.signals.nodes.get(L.to)?.lanes.has(L)).length, cars: V.cars.length, placed, carSightingsOnMeasured: onM, onReplacedLanes: onGone, carsThatMoved: moves, s: +((performance.now() - t0) / 1000).toFixed(1) };
  console.log(JSON.stringify(res[q])); V.dispose?.(); w.dispose?.();
}
writeFileSync(OUT, JSON.stringify(res, null, 1));
process.exit(0);
