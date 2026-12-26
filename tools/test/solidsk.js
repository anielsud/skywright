// Node suite: New York's collision boxes in C++ (kern/solids.h, tools/bake/takenSolids.js), from real builds' answers: the tall groups' as the World made them, and some low tiles'. A point in a
// box hits it, a box cut down is no longer hit above its new top, a tile dropped takes its boxes with it, and one taken again has the damage put back on it.
import { WorldK } from '../../src/worldK.js';
import { oldCity } from './cityLook.js';
import { mulberry32 } from '../../src/noise.js';
export const nodeSuite = { files: ['kern/solids.h', 'kern/game.cpp', 'src/solidsK.js', 'tools/bake/takenSolids.js', 'src/numPack.js', 'tools/test/cityLook.js', 'tools/test/ref/realCity.js', 'tools/test/solidsk.js'], headless: true };
export const cases = () => [{ id: 'nyc', world: 'nyc', cost: 4 }];
export async function runCase(c) {
  const out = [], add = (name, ok, why) => out.push({ name: `${c.id}: ${name}`, ok: !!ok, why: String(why) });
  const { worldAt } = await import('./node/world.mjs'), { TakenSolids } = await import('../bake/takenSolids.js'), { world: W } = await worldAt('nyc'), city = await oldCity(W);
  const near = [...city.tiles.values()].filter((t) => !t.low && t.nLow > 100).sort((a, b) => Math.hypot(a.i - 20, a.j - 20) - Math.hypot(b.i - 20, b.j - 20)).slice(0, 4), had = new Set(city.grid.tapes);
  for (const t of near) city.buildLowStep(t, Infinity); const lows = city.grid.tapes.filter((T) => T && !had.has(T)), talls = city.grid.tapes.filter((T) => T && T.of.tile === null);
  const states = new Map(), back = []; const B = new TakenSolids({ parts: (e, lz, t) => { e.lz = lz; e.lzT = t; }, back: (t) => { for (const s of states.values()) { const k = B.find(s.ob.x, s.ob.z, s.dk); if (k >= 0 && B.E.soTape(B.p, k) === t) back.push(s.dk); } } }), of = (T) => ({ id: 7, tile: T.of.tile });
  const all = []; for (const T of [...talls, ...lows]) all.push(...B.take(T, of(T)).map((k) => B.entry(k)));
  add('every box taken in, finite', all.length > 2000 && lows.length === near.length && B.size === all.length && all.every((e) => [e[0], e[1], e[2], e[3]].every(Number.isFinite) && e[3] >= 0), `${all.length} boxes, ${B.size} held`);
  const H = WorldK.of(W).hits, p = { x: 0, y: 0, z: 0 }; Object.defineProperty(H, 'grid', { value: B, configurable: true }); /* (what stands in this World is these boxes, till the end of the test) */
  const at = (e, f) => { Object.assign(p, { x: e[0], y: e[1] + e[3] * f, z: e[2] }); const n = H.at(p, false); return n < 2 ? null : H.K.o[1] >= 0 && H.K.o[1] < 1 << 28 ? B.entry(H.K.o[1]) : null; };
  const R = mulberry32(5), plain = all.filter((e) => e.dk && !e.parts && e[3] > 4 && R() < 0.4), hit = plain.filter((e) => at(e, 0.9));
  add('a point in a building hits one', plain.length > 500 && hit.length > plain.length * 0.9, `${hit.length} of ${plain.length}`);
  add('...and one far above the city hits none', plain.every((e) => !at({ 0: e[0], 1: 3000, 2: e[2], 3: 1 }, 0.5)), 'none');
  const L = lows[0], gone = L.of.tile, cut = all.filter((e) => e.dk && e.tile === gone).slice(0, 30);
  const tops = new Map(), high = cut.filter((e) => at(e, 0.9)?.dk === e.dk); for (const e of cut) { const k = B.find(e[0], e[2], e.dk), was = e[3]; B.entry(k)[3] = was * 0.4; tops.set(e, [e[0], e[1], e[2], was]); states.set(e.dk, { dk: e.dk, ob: { x: e[0], z: e[2] } }); }
  const still = high.filter((e) => at(tops.get(e), 0.9)?.dk === e.dk); add('a building cut down is not hit above its new top', high.length > 5 && !still.length, `${still.length} of ${high.length}`);
  const size = B.size; B.drop(gone); add('a tile dropped takes its boxes', cut.length > 5 && B.size < size && cut.every((e) => B.find(e[0], e[2], e.dk) < 0), `${size - B.size} gone`);
  B.take(L, of(L)); add('...taken again, as many', B.size === size, `${B.size}, was ${size}`);
  add('damage put back on those that had any, and no others', back.length === cut.length && cut.every((e) => back.includes(e.dk)), `${back.length} of ${cut.length}`);
  B.free(); add('nothing after it is freed', H.walls(cut[0][0], cut[0][2], 5).every((q) => q.id >= 1 << 28) && !B.take(L, of(L)).length, 'none'); delete H.grid; H.look(); for (const t of near) city.dropLow(t); return out;
}
