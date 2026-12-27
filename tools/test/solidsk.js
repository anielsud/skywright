// Node suite: New York's collision boxes as the game has them (kern/solids.h, cityHost.h solidsIn): the tall groups' as the World made them and some low tiles', brought in by flying to them. A point
// in a box hits it, a box cut down is no longer hit above its new top, a tile let go of takes its boxes with it, and one brought in again has the damage put back on it.
import { WorldK } from '../../src/worldK.js';
import { stepping } from '../../src/stepClock.js';
import { away, bring, middle } from './cityLook.js';
import { mulberry32 } from '../../src/noise.js';
export const nodeSuite = { files: ['kern/solids.h', 'kern/cityHost.h', 'kern/cityStream.h', 'kern/wreck.h', 'src/solidsK.js', 'src/worldK.js', 'tools/test/cityLook.js', 'tools/test/solidsk.js'], headless: true };
export const cases = () => [{ id: 'nyc', world: 'nyc', cost: 4 }];
export async function runCase(c) {
  const out = [], add = (name, ok, why) => out.push({ name: `${c.id}: ${name}`, ok: !!ok, why: String(why) });
  const { worldAt } = await import('./node/world.mjs'), { world: W } = await worldAt('nyc'), C = W.towns.city, H = WorldK.of(W).hits, D = W.destruct, T = C.city.hdr.tiles;
  const cached = new Set(Object.keys(C.grid.at)), all = () => { const [L] = C.grid.values(); return L; }, talls = new Set(all()); /* (what stands as the World was made: they stay) */
  const near = [...T.keys()].filter((k) => T[k][4] > 100).sort((a, b) => Math.hypot(T[a][0] - 20, T[a][1] - 20) - Math.hypot(T[b][0] - 20, T[b][1] - 20)).slice(0, 4);
  for (const k of near) bring(C, k, stepping);
  const got = all(), lows = got.filter((e) => !talls.has(e)), p = { x: 0, y: 0, z: 0 };
  add('every box taken in, finite', got.length > 2000 && lows.length > 500 && got.every((e) => [e[0], e[1], e[2], e[3]].every(Number.isFinite) && e[3] >= 0), `${got.length} boxes, ${lows.length} of them of the low tiles brought in`);
  const at = (e, f) => { Object.assign(p, { x: e[0], y: e[1] + e[3] * f, z: e[2] }); return H.building(p); };
  const R = mulberry32(5), plain = got.filter((e) => e.dk && !e.parts && e[3] > 4 && R() < 0.4), hit = plain.filter((e) => at(e, 0.9));
  add('a point in a building hits one', plain.length > 500 && hit.length > plain.length * 0.9, `${hit.length} of ${plain.length}`);
  add('...and one far above the city hits none', plain.every((e) => { Object.assign(p, { x: e[0], y: 3000, z: e[2] }); return !H.building(p); }), 'none');
  // some of one tile's buildings cut down to four tenths, by a blow's own cut (kern/wreck.h): the marks and the heights are the game's
  const tile = lows.find((e) => e.dk).tile, k = near.find((n) => `${T[n][0]},${T[n][1]}` === tile), cut = [...new Map(lows.filter((e) => e.dk && e.tile === tile && !e.through && e[3] > 8).map((e) => [e.dk, e])).values()].slice(0, 30);
  const high = cut.filter((e) => at(e, 0.9)?.dk === e.dk), was = new Map(cut.map((e) => [e.dk, { x: e[0], z: e[2], mid: e[1] + e[3] * 0.9 }])), tops = new Map(), stood = new Map(lows.filter((e) => e.dk && e.tile === tile).map((e) => [e.dk + ' ' + e[0] + ' ' + e[2], e[3]])); D.here(); /* (stood: every height of the tile's as it was) */
  for (const e of cut) { const B = D.get(e); if (!B) continue; D.cut(B, D.state(B).y0 + e[3] * 0.4, 2); /* (a jagged top of 2 m: solid to 1 m under the cut, as it is put back, kern/wreck.h height) */ tops.set(e.dk, C.grid.entry(e.k)[3]); }
  const above = () => high.filter((e) => { const w = was.get(e.dk); Object.assign(p, { x: w.x, y: w.mid, z: w.z }); return H.building(p)?.dk === e.dk; });
  add('a building cut down is not hit above its new top', high.length > 5 && !above().length, `${above().length} of ${high.length}`);
  const [x, z] = middle(C, k), count = () => all().filter((e) => e.tile === tile).length, size = count(), found = () => cut.filter((e) => C.grid.find(was.get(e.dk).x, was.get(e.dk).z, e.dk) >= 0).length;
  away(C, stepping); add('a tile let go of takes its boxes', size > 100 && !count() && !found(), `${size} before, ${count()} left`);
  bring(C, k, stepping); add('...brought in again, as many', count() === size, `${count()}, was ${size}; tile (${Math.round(x)}, ${Math.round(z)})`);
  const back = cut.filter((e) => { const w = was.get(e.dk), j = C.grid.find(w.x, w.z, e.dk); return j >= 0 && Math.abs(C.grid.entry(j)[3] - tops.get(e.dk)) < 0.05; });
  const others = all().filter((e) => e.tile === tile && e.dk && !was.has(e.dk)), moved = others.filter((e) => e[3] !== stood.get(e.dk + ' ' + e[0] + ' ' + e[2]) || D.has(e.dk));
  add('damage put back on those that had any, and no others', tops.size === cut.length && back.length === cut.length && !above().length && others.length > 50 && !moved.length, `${back.length} of ${cut.length}; ${moved.length} of ${others.length} others changed`);
  D.reset(); away(C, stepping); for (const k of Object.keys(C.grid.at)) if (!cached.has(k)) delete C.grid.at[k]; /* (the page's entries made here forgotten: the World is other suites' too, and hitsk tells a tile's new boxes by those not yet made) */ return out;
}
