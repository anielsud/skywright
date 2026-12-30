// Node suite: a street start at each of a place's streets with something to see (kern/places.h sights; ways.h start, landStart.js): there is a lane there, near where the table says, that leads at it; a car stands on it, whole, and drives off down it.
import { settle, envOf, worldAt } from './node/world.mjs';
import * as S from './node/scenes.mjs';
import { LOCATIONS } from '../../src/page/lists.js';
import { BEST_HOUR, bestHour } from '../../src/page/words.js';
export const nodeSuite = { files: ['kern/places.h', 'kern/ways.h', 'kern/outing.h', 'src/landStart.js', 'src/page/lists.js', 'src/page/words.js', 'tools/page/lists.mjs'], headless: true };
export const cases = () => ['nyc', 'lauterbrunnen', 'canyon', 'islands'].map((world) => ({ id: world, world, cost: 4 }));
export async function runCase({ world: id }) {
  const { world: w } = await worldAt(id), env = envOf(w), out = [], L = w.loc.sights || []; out.push({ name: `${id}: the page's list of them is the game's`, ok: L.length > 1 && L.every((s, k) => s[0] === LOCATIONS[id].sights?.[k]) && L.length === LOCATIONS[id].sights?.length, why: `${L.length}` });
  { /* the hour a flight starts at: the place's best, till the player chooses one, kept from one place to the next; a flight saved before that: 10 was nobody's choice, any other was */
    const at = (c) => { const r = bestHour(c); return r === c.time ? r : NaN; }, best = BEST_HOUR[id], fresh = { location: id, time: 10 }, chosen = { location: id, time: 21, hourSet: true }, moved = { location: 'elsewhere', time: 10 }; at(moved); moved.location = id;
    out.push({ name: `${id}: starts at the place's best hour, or the one chosen`, ok: best > 15 && best < 17.5 && best % 0.25 === 0 && at(fresh) === best && at(chosen) === 21 && at(moved) === best && at({ location: id, time: 14 }) === 14 && at({ location: id, time: 10, hourSet: true }) === 10, why: `${best}` });
  }
  for (let k = 0; k < L.length; k++) {
    const [name, x, z, tx, tz] = L[k]; settle(w, x, z); w.roadStarts?.delete(k); const s = w.landStart('road', k), off = Math.hypot(s.pos.x - x, s.pos.z - z); settle(w, s.pos.x, s.pos.z);
    const a = Math.atan2(-(tx - s.pos.x), -(tz - s.pos.z)) - s.heading, deg = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) * 180 / Math.PI, ac = S.make('Dune Buggy', 'arcade'); ac.spawn(env, s.pos, s.heading, { on: s.on }); const y = ac.x.y;
    S.steps(ac, env, 3.5, { controls: () => ({ throttle: 0.6 }) }); const went = Math.hypot(ac.x.x - s.pos.x, ac.x.z - s.pos.z), ok = s.found && s.msg === name && off < 60 && deg < 65 && went > 15 && Math.abs(ac.x.y - y) < 4 && y - s.on < 2 && ac.up.y > 0.9 && !ac.damaged;
    out.push({ name: `${id}: a start at ${name}`, ok, why: `${s.found ? '' : 'no lane, '}${off.toFixed()} m from the table's spot, ${deg.toFixed()} degrees off it, went ${went.toFixed()} m${ac.damaged ? ', damaged' : ''}` }); ac.end();
  }
  settle.clear(w); return out;
}
