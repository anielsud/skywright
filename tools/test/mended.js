// Node suite: a vehicle repaired is set down where it lay, whole, still and the right way up, not thrown into the air by its own wheels coming back under the ground (#886; kern/made.h setDown).
// Every kind, wrecked every way (node/scenes.mjs WRECKS): on level ground, on a slope, on the water.
import * as S from './node/scenes.mjs';
export const nodeSuite = { files: ['kern/made.h', 'kern/flight.h', 'kern/vessel.h', 'kern/play.h', 'src/aircraft.js', 'src/flightK.js', 'tools/test/node/scenes.mjs'], headless: true };
const WHERE = { flat: S.flat(), slope: S.slope(0.2), sea: S.sea() }, NAMES = ['Dune Buggy', 'Dirt Bike', 'Kestrel', 'Dragonfly', 'SR-71 Blackbird', 'Albatross', 'Speedboat'];
export const cases = () => Object.keys(WHERE).flatMap((where) => NAMES.filter((n) => where === 'sea' || n !== 'Speedboat').map((name) => ({ id: `${where} ${name}`, where, name, cost: 0.6 })));
export async function runCase({ where, name }) {
  const env = WHERE[where];
  return S.WRECKS.flatMap((how) => {
    const ac = S.wreck(S.make(name), env, how); if (ac.dead) { ac.end(); return []; }
    const f = ac.forward, way = Math.hypot(f.x, f.z) > 0.5 ? Math.atan2(f.x, f.z) : null, x = ac.x.x, z = ac.x.z; ac.repair(env); const y = ac.x.y, g = ac.forward, turned = way === null ? 0 : Math.abs(Math.atan2(Math.sin(Math.atan2(g.x, g.z) - way), Math.cos(Math.atan2(g.x, g.z) - way))), moved = Math.hypot(ac.x.x - x, ac.x.z - z);
    let up = 0, late = 0; S.steps(ac, env, 3, { controls: () => ({ hand: 1 }), each: (t) => { up = Math.max(up, ac.x.y - y); if (t > 2) late = Math.max(late, ac.v.length()); } });
    const calm = where === 'slope' && name === 'Albatross' ? 1.5 : where === 'sea' ? 4 : 0.3, ok = up < 0.1 && late < calm && (ac.up.y > 0.75 || ac.drowned) && !ac.damaged && turned < 0.05 && moved < 0.3; /* (moved: its middle, as its parts come back; the Albatross on its one row of wheels leans over to a float on a slope, as it does whole. On the sea it bobs, or goes down: water.js) */
    const why = `rises ${up.toFixed(2)} m, ${late.toFixed(2)} m/s after 2 s, up ${ac.up.y.toFixed(2)}, turned ${turned.toFixed(2)}, moved ${moved.toFixed(2)}${ac.damaged ? ', damaged' : ''}`; ac.end();
    return [{ name: `${where}: ${name}, ${how}, repaired`, ok, why }];
  });
}
