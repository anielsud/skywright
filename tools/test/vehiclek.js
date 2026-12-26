// Node suite: a vehicle's geometry in compiled code (kern/vehicle.cpp, src/vehicleK.js): a preset of each kind has a far
// stand-in, and the launch pad's kept measurements are the stock Rocket's.
import { objects } from './objects.js';
import { Built } from '../../src/built.js';
import { standFit } from '../../src/launchStand.js';
import { STOCK_FIT } from '../../src/launchpad.js';
import { analyze } from '../../src/design.js';
import { standIn } from '../../src/farLod.js';

export const nodeSuite = { files: ['src/vehicleK.js', 'src/kernMod.js', 'kern/vehicle.cpp', 'kern/mem.h', 'kern/common.h', 'vendor/kern/works.js', 'kern/works.cpp', 'src/worksK.js', 'src/farLod.js', 'src/built.js', 'tools/test/objects.js', 'src/launchStand.js', 'src/launchpad.js', 'src/parts.js', 'src/design.js', 'tools/test/vehiclek.js'] };
const KINDS = ['Kestrel', 'Centipede', 'Dune Buggy', 'Sport Bike', 'Jumbo', 'Speedboat', 'Dragonfly', 'SR-71 Blackbird']; // (every kind of vehicle)
export function cases({ presets }) { return presets.filter((d) => KINDS.includes(d.name)).map((d) => ({ id: d.name, cost: 1 })).concat({ id: 'the stock rocket', cost: 1 }); }

// the launch pad's stand is sized by the stock Rocket's kept measurements (launchpad.js STOCK_FIT): they're the built one's
function stock(presets) {
  const v = new Built(structuredClone(presets.find((d) => analyze(d).vertical)), { full: false }); v.root.rotation.x = Math.PI / 2; v.root.updateMatrixWorld(true);
  const f = standFit(v), A = { c: { x: f.c.x, z: f.c.z }, Rf: f.Rf, yRest: f.yRest, y0: f.y0, y1: f.y1, reach: f.reach }, flat = (o) => [o.c.x, o.c.z, o.Rf, o.yRest, o.y0, o.y1, o.reach], a = flat(A), b = flat(STOCK_FIT);
  return [{ name: "the launch pad's kept measurements are the stock Rocket's", ok: a.every((x, i) => Math.abs(x - b[i]) < 1e-6), why: `launchpad.js STOCK_FIT should be ${JSON.stringify(A)}` }];
}
export async function runCase(c, { presets }) {
  if (c.id === 'the stock rocket') return stock(presets);
  const { root } = objects(presets.find((d) => d.name === c.id)); root.updateMatrixWorld(true); const F = standIn(root.children, root), good = F.length > 0 && !JSON.stringify(F).includes('null');
  return [{ name: `${c.id}: it has a far stand-in, every number finite`, ok: good, why: `${F.length} faces` }];
}
