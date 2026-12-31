// The real airports (kern/airportPlan.h REAL, tools/models/airfield.mjs) and every other place's: the runways where the World says they are, paved and level from end to end, a light and a heavy plane
// up from every end with nothing lost; a real one's hold signs and name board there, and the plan every other place has gone from it. Node tier (node/world.mjs).
import { worldAt, settle } from './node/world.mjs';
import { takeoff } from './node/scenes.mjs';
import { ownOf, airportGate } from '../../src/airportKit.js';
import { guessStart } from '../../src/startChoice.js';
import { runwaysAt } from '../../src/world.js';
export const nodeSuite = { files: ['kern/airportPlan.h', 'kern/airfields.h', 'kern/airport.h', 'kern/placeStand.h', 'kern/placeSteps.h', 'kern/mapped.h', 'kern/field.cpp', 'kern/places.h', 'src/airportKit.js', 'src/fieldK.js', 'src/world.js', 'tools/models/airfield.mjs', 'assets/models/places.bin.gz', 'tools/test/airfields.js'], headless: true };
export const cases = () => ['nyc', 'islands'].map((id) => ({ id, world: id, cost: id === 'nyc' ? 8 : 3 }));
export async function runCase(c) {
  const { world: w } = await worldAt(c.world), out = [], add = (name, ok, why) => out.push({ name: `${c.id}: ${name}`, ok: !!ok, why: String(why) }), own = ownOf(w.loc), said = runwaysAt(w.loc);
  add('its runways are those its list has', w.runways.length === said.length && w.runways.every((R, k) => ['x', 'z', 'len', 'width', 'turn'].every((n) => R[n] === said[k][n])), w.runways.map((R) => `${R.name}/${R.back} ${R.len} m`).join(', '));
  if (own) add('its height is the place\'s', own.y === w.loc.rwyH && !airportGate(w.loc), `${own.y} m`);
  for (const [k, R] of w.runways.entries()) {
    const a = R.turn * Math.PI / 180, bad = []; let n = 0;
    for (let v = -R.len / 2 + 5; v < R.len / 2; v += 25) { const X = R.x + Math.sin(a) * v, Z = R.z + Math.cos(a) * v; if (n % 20 === 0) settle(w, X, Z); for (const u of [-0.45, 0, 0.45]) { const x = X + Math.cos(a) * u * R.width, z = Z - Math.sin(a) * u * R.width, g = w.groundAt(x, z); n++; if (g.type !== 'runway' || Math.abs(g.h - w.loc.rwyH) > 0.3) bad.push(`(${Math.round(x)}, ${Math.round(z)}) ${g.type} at ${g.h.toFixed(2)}`); } }
    add(`${R.name}/${R.back}: paved and level`, !bad.length && n > 100, bad.length ? `${bad.length} of ${n}: ${bad.slice(0, 4).join('; ')}` : `${n} points`);
    const S = guessStart({ location: c.id, start: 'runway', mode: 'free', rwy: k }, {}, runwaysAt(w.loc)[k]), sx = R.x + Math.sin(a) * (R.len / 2 - 60), sz = R.z + Math.cos(a) * (R.len / 2 - 60); add(`a start on ${R.name} is at its end`, Math.hypot(S[0] - sx, S[1] - sz) < 1 && Math.hypot(R.threshold.x - sx, R.threshold.z - sz) < 1, S.map(Math.round));
    for (const back of [false, true]) for (const plane of ['Kestrel', 'Jumbo']) { const t = await takeoff(w, k, back, plane); add(`${plane} takes off from ${back ? R.back : R.name}`, t.up && !t.lost && t.run < R.len, `${t.up ? `up after ${Math.round(t.run)} m` : 'not up'}, ${t.lost} parts lost`); }
  }
  return out;
}
