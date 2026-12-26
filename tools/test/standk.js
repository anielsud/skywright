// Node suite: a World made by its build in C++ (kern/place.h, placeStand.h) stands on the same as one told of it by the page, as the tools' Worlds are (src/worldK.js): its ground, roads, junctions,
// decks, rivers, plazas, paving and land cover, everywhere, to the bit
import { nodeWorld } from './node/world.mjs';
import { WorldK } from '../../src/worldK.js';
import { mulberry32 } from '../../src/noise.js';
export const nodeSuite = { files: ['kern/placeStand.h', 'kern/place.h', 'kern/placeSteps.h', 'kern/game.cpp', 'src/worldK.js', 'src/groundK.js', 'src/buildingK.js', 'src/world.js', 'src/mapped.js', 'tools/test/standk.js'], headless: true };
export const cases = () => [['islands', 'low', 5], ['canyon', 'medium', 8], ['lauterbrunnen', 'low', 10], ['nyc', 'low', 40]].map(([place, tier, cost]) => ({ id: `${place} ${tier}`, place, tier, cost }));

export async function runCase({ id, place, tier }) {
  const out = [], ok = (name, good, why = '') => out.push({ name: `${id}: ${name}`, ok: !!good, why: String(why) });
  const lazy = globalThis.SKY_LAYOUT_LAZY; let W; globalThis.SKY_LAYOUT_LAZY = false; try { W = (await nodeWorld(place, tier)).world; } finally { if (lazy === undefined) delete globalThis.SKY_LAYOUT_LAZY; else globalThis.SKY_LAYOUT_LAZY = lazy; }
  const own = WorldK.of(W), R = mulberry32(3), P = []; ok('its build put it in', own.E === W.building.E && W.building.is.stands);
  const near = (x, z, r) => P.push([x + (R() - 0.5) * r, z + (R() - 0.5) * r]), roads = W.net.roads; for (let k = 0; k < 4000; k++) near(0, 0, W.size * 1.05);
  for (let k = 0; k < 4000; k++) { const p = roads[(R() * roads.length) | 0].pts, q = p[(R() * p.length) | 0]; near(q.x, q.z, 40); }
  for (const J of W.net.junctions.slice(0, 1500)) near(J.x, J.z, 20); for (const A of W.net.areas.slice(0, 500)) near((A.bb[0] + A.bb[2]) / 2, (A.bb[1] + A.bb[3]) / 2, 20); for (const Q of W.real.rivers) for (const q of Q.slice(0, 300)) near(q.x, q.z, 60); for (let k = 0; k < 500; k++) near(0, 0, 2200);
  const all = (K) => P.map(([x, z], k) => { const a = K.ground(x, z, k & 1 ? Infinity : W.loc.rwyH), b = K.E.top(x, z); return [a.h, a.n.x, a.n.y, a.n.z, a.type, b].join(); }), a = all(own); W.kern = null; const b = all(WorldK.of(W));
  let bad = 0, at = ''; a.forEach((v, k) => { if (v !== b[k]) { bad++; at ||= `${P[k].map(Math.round)}: ${v} | ${b[k]}`; } }); ok('the ground and all on it, as the page tells it', !bad, `${bad} of ${P.length} differ, ${at}`); ok('of every kind', new Set(a.map((v) => v.split(',')[4])).size > 2); W.dispose(); return out;
}
