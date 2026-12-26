// Node suite: New York's collision boxes in C++ (kern/solids.h, src/solidsK.js) against the JavaScript grid they were ported from
// (tools/test/ref/cityGrid.js), from the same builds' answers: the tall groups' as the World made them, and some low tiles'.
import { inParts } from '../../src/setback.js';
import { WorldK } from '../../src/worldK.js';
import { oldCity } from './cityLook.js';
import { mulberry32 } from '../../src/noise.js';
export const nodeSuite = { files: ['kern/solids.h', 'kern/game.cpp', 'src/solidsK.js', 'src/numPack.js', 'tools/test/cityLook.js', 'tools/test/ref/realCity.js', 'tools/test/ref/cityGrid.js', 'tools/test/solidsk.js'], headless: true };
export const cases = () => [{ id: 'nyc', world: 'nyc', cost: 4 }];
export async function runCase(c) {
  const out = [], add = (name, ok, why) => out.push({ name: `${c.id}: ${name}`, ok: !!ok, why: String(why) });
  const { worldAt } = await import('./node/world.mjs'), { SolidsK } = await import('../../src/solidsK.js'), { Grid } = await import('./ref/cityGrid.js'), { world: W } = await worldAt('nyc'), city = await oldCity(W);
  const near = [...city.tiles.values()].filter((t) => !t.low && t.nLow > 100).sort((a, b) => Math.hypot(a.i - 20, a.j - 20) - Math.hypot(b.i - 20, b.j - 20)).slice(0, 4), had = new Set(city.grid.tapes);
  for (const t of near) city.buildLowStep(t, Infinity); const lows = city.grid.tapes.filter((T) => T && !had.has(T)), talls = city.grid.tapes.filter((T) => T && T.of.tile === null);
  const states = new Map(), back = []; const A = new Grid(), B = new SolidsK({ parts: (e, lz, t) => { e.lz = lz; e.lzT = t; }, restore: (e) => back.push(e.dk), damaged: () => states.values() }), of = (T) => ({ writer: (w) => w, tile: T.of.tile });
  const as = (e) => JSON.stringify([[...e], e.solid, e.tile ?? null, e.parts, e.lz, e.lz && (e.lzT ?? null), e.below, e.through, e.passage, e.fixed, e.dk, e.look, e.type, e.rng]), pairs = []; let tA = 0, tB = 0, n = 0;
  for (const T of [...talls, ...lows]) { const t0 = performance.now(), a = A.take(T, T.of.tile), t1 = performance.now(), b = B.take(T, of(T)); tA += t1 - t0; tB += performance.now() - t1; n += a.length; a.forEach((e, i) => pairs.push([e, b[i]])); if (a.length !== b.length) add('as many boxes', false, `${a.length}, now ${b.length}`); }
  const R = mulberry32(5), some = pairs.filter(() => R() < 0.4); let bad = some.find(([a, k]) => as(a) !== as(B.entry(k)));
  add('the same entries', n > 2000 && lows.length === near.length && B.size === n && !bad, bad ? `${as(bad[0]).slice(0, 200)}, now ${as(B.entry(bad[1])).slice(0, 200)}` : `${some.length} of ${n} looked at; ${tA.toFixed(1)} ms to take them in, now ${tB.toFixed(1)}`);
  const H = WorldK.of(W).hits, asked = () => { const n = H.at(p0, false); return n < 2 ? null : H.K.o[1]; }, p0 = { x: 0, y: 0, z: 0 }; Object.defineProperty(H, 'grid', { value: B, configurable: true }); /* (what stands in this World is these boxes, till the end of the test) */
  const boxes = (L, x, z, r) => L.flatMap((e) => (e.parts || [{ x: e[0], z: e[2], ux: e[5], uz: e[6], hl: e[7], hw: e[8] }]).filter((q) => !e.parts || (q.x - x) ** 2 + (q.z - z) ** 2 <= (r + Math.hypot(q.hl, q.hw)) ** 2).map((q) => [q.x, q.z, q.ux, q.uz, q.hl, q.hw, e[1], e[1] + e[3], as(e)].join()));
  const same = (what) => {
    let hits = 0, wrong = '', cnt = 0; const key = (e) => (e ? as(e) : null);
    for (let q = 0; q < 6000; q++) { const e = pairs[Math.floor(R() * pairs.length)][0], p = { x: e[0] + (R() - 0.5) * 60, y: e[1] + R() * (e[3] + 6), z: e[2] + (R() - 0.5) * 60 }, a = A.hit(p, inParts), n = (Object.assign(p0, p), asked()); if (n !== null && n >= 1 << 28) continue; /* (a landmark's: it is asked first) */ const b = n === null || n < 0 ? null : B.entry(n); if (a) hits++; if (key(a) !== key(b)) wrong ||= `hit at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`;
      if (q % 20) continue; const r = 2 + R() * 60; { const a = boxes(A.walls(p.x, p.z, r), p.x, p.z, r), b = H.walls(p.x, p.z, r).filter((q) => q.id < 1 << 28).map((q) => [q.x, q.z, q.ux, q.uz, q.hl, q.hw, q.y0, q.y1, as(q.e)].join()); cnt += a.length; if (a.length !== b.length || a.some((e, i) => e !== b[i])) wrong ||= `walls ${p.x.toFixed(1)}, ${p.z.toFixed(1)}, ${r.toFixed(1)}: ${a.length}, now ${b.length}`; }
      const i = Math.floor(p.x / 50), j = Math.floor(p.z / 50); if (A.any(i, j) !== B.any(i, j)) wrong ||= `any ${i}, ${j}`; if (e.dk && A.find(e[0], e[2], e.dk)) { const k = B.find(e[0], e[2], e.dk); if (k < 0 || key(A.find(e[0], e[2], e.dk)) !== key(B.entry(k))) wrong ||= `find ${e.dk}`; } }
    add(what, !wrong && hits > 500 && cnt > 500, wrong || `${hits} hits, ${cnt} near`);
  };
  same('the same buildings hit, near and in the way');
  const L = lows[0], gone = L.of.tile, cut = pairs.filter(([e]) => e.dk && e.tile === gone).slice(0, 30); for (const [a, k] of cut) { a[3] *= 0.4; B.entry(k)[3] = a[3]; states.set(a.dk, { dk: a.dk, ob: { x: a[0], z: a[2] } }); } same('...some of them cut down');
  const old = B.entry(cut[0][1]); A.drop(gone); B.drop(gone); for (let q = pairs.length - 1; q >= 0; q--) if (pairs[q][0].tile === gone) pairs.splice(q, 1); same('...a tile gone');
  old[3] = 1; /* (nothing: it is no longer there) */ const a = A.take(L, gone), b = B.take(L, of(L)); a.forEach((e, i) => pairs.push([e, b[i]])); same('...and back');
  add('damage put back on those that had any, and no others', cut.length > 5 && back.length === cut.length && cut.every(([e]) => back.includes(e.dk)), `${back.length} of ${cut.length}`);
  const k = b.find((q, i) => a[i].dk && B.at[q] === undefined), r = [{}, 1, 2], r2 = [{}, 3, 4]; B.more(k, r); B.more(k, r2); B.less(k, r); const e = B.entry(k); add('vertices found later are the building\'s', e.rng.includes(r2) && !e.rng.includes(r), `${e.rng.length} runs`);
  B.free(); add('nothing after it is freed', H.walls(b.length ? a[0][0] : 0, a[0][2], 5).every((q) => q.id >= 1 << 28) && !B.take(L, of(L)).length, 'none'); delete H.grid; H.look(); for (const t of near) city.dropLow(t); return out;
}
