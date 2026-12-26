// A road tile's meshes (kern/roads.h through the stream workers' door, kern/jobs.cpp) come out of a worker byte for byte as they do on the page: the
// roads of the few road tiles nearest the aircraft (up to n each, with their bridges and tubes), made on the page, in the
// World's own module (roadsK.js made), and in a stream worker of the check's own (the game's have their streaming to do) that is given the
// ground as the game's are (pool.js groundJobs: shared memory, the layout's chunks, the outer tiles, the new roads' squares) and must ask for none of it. Compared material by material: every
// attribute's bytes, the indices'. Each tile's ground (the baked layout's chunks under its roads) in first, as streaming waits
// for it. Also: the game's road workers are there (a throw in one puts the tiles on the page for good, with only a warning)
// and have the ground. Real time: ~1 s.
import { hashArrays } from '../hash.js';
import { ownWorker } from './ownWorker.js';
import { answerOf } from '../node/roadblock.mjs';
import { putIn, outOf } from '../../../src/kernMod.js';

const parts = (g) => [...g.attrs.map(([k, a, z]) => `${g.key}.${k} ${a.length / z}x${z} ${hashArrays([a])}`), `${g.key}.index ${g.index.length} ${hashArrays([Uint32Array.from(g.index)])}`];
const all = (r) => [...r.geos, ...r.structs].flatMap(parts);

export async function roadWorkerCheck(T, nTiles = 3, nRoads = 80) {
  const heights = (Q) => { const { E } = W.kern, n = Q.length / 3; E.areset(); const q = putIn(E, Q, E.aalloc), o = E.aalloc(n * 8) >>> 0; E.roadHeights(q, n, o); return outOf(E, Float64Array, o, n); }; // (the page's own, of a worker's points: x, z, what: kern/roads.h asks)
  const W = T.F.world, U = W.roadGroup?.userData, rw = !!U?.working; if (!T.check('the roads have their worker', rw, rw ? '' : U ? 'none' : 'no road group')) return;
  const ac = T.F.ac.x, d = (t) => Math.hypot(t.x - ac.x, t.z - ac.z), net = W.net, LY = W.layout, shared = !!crossOriginIsolated;
  const tiles = U.tiles.filter((t) => t.roads.length).sort((a, b) => d(a) - d(b)).slice(0, nTiles), out = [], w = ownWorker('road');
  try {
    for (const t of tiles) {
      const ks = t.roads.slice(0, nRoads), st = ks.filter((k) => net.roads[k].bridge?.some(Boolean) || net.roads[k].tube?.some(Boolean));
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity; for (const k of ks) for (const p of net.roads[k].pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
      if (LY) await T.until(() => LY.readyIn(x0 - 80, z0 - 80, x1 + 80, z1 + 80), { what: `road tile ${t.key}'s layout ground in` });
      const page = all(answerOf('tile', U.made(ks, st)));
      if (shared) w.ground(W); // (the ground as the page has it now, as the game's workers are sent it and told of each chunk and square)
      const B = U.packed(ks, st); let r = await w.send({ type: 'tile', id: 1, B }), asked = 0, past = 0;
      while (r.ask) { const P = r.ask, h = heights(P); for (let k = 0; k < h.length; k++) { asked++; if (Math.max(Math.abs(P[k * 3]), Math.abs(P[k * 3 + 1])) >= W.ground.half) past++; } r = await w.send({ type: 'heights', id: 1, h }); }
      if (r.err) { T.check('the road worker ran', false, r.err); return; }
      const wk = all(answerOf('tile', r.B)), k = page.findIndex((s, i) => s !== wk[i]);
      T.check(`road tile ${t.key} (${ks.length} roads): the worker's == the page's`, k < 0 && page.length === wk.length, k >= 0 ? `page ${page[k]} / worker ${wk[k]}` : page.length !== wk.length ? `${page.length} vs ${wk.length} parts` : '');
      if (shared) T.check(`road tile ${t.key}: the worker read its ground itself (no heights asked, but past the core)`, asked === past, asked ? `${asked} asked, ${past} of them past the core` : '');
      out.push(`${t.key} ${ks.length} roads, ${page.length} parts`);
    }
  } finally { w.end(); }
  const alive = U.working; T.check('the game\'s road workers still there', alive, alive ? '' : 'one failed: the tiles are built on the page');
  if (shared) T.check('the game\'s road workers have the ground', U.grounded, U.grounded ? '' : 'not sent: they ask the page for every height');
  return out.join('; ');
}
