// The road worker (roads.js tileGen, src/roadWorker.js) builds a city's road ribbons byte for byte as the page does
// (roadBuild.js roadMesher): the roads of the few road tiles nearest the aircraft (up to n roads each), built on the page
// and in a road worker of the check's own (the game's has its streaming to do), the ground it asks for answered from
// the page (World.sampleGrid), compared material by material: every attribute's bytes in order, the indices' values.
// Each tile's ground (the baked layout's chunks under its roads) in first, as streaming waits for it. Also: the game's
// road worker is there (a throw in it puts the tiles back on the page for good, with only a warning). Cross-origin
// isolated (#404) both workers are given the ground (ground.js Ground) and must ask for none of it. Real time: ~1 s.
import { hashArrays } from './bld-hash.js';

// a material's geometry, part by part (strings: the first that differs is the detail)
const parts = (key, g) => [`${key} attrs ${Object.keys(g.attributes).join(',')}`,
  ...Object.entries(g.attributes).map(([k, a]) => `${key}.${k} ${a.count}x${a.itemSize} ${hashArrays([a.array])}`),
  `${key}.index ${g.index.count} ${hashArrays([Uint32Array.from(g.index.array)])}`];

export async function roadWorkerCheck(T, nTiles = 3, nRoads = 80) {
  const W = T.F.world, U = W.roadGroup?.userData;
  const rw = !!U?.roadWorker?.(); if (!T.check('the roads have their worker', rw, rw ? '' : U ? 'none (not a city, and not cross-origin isolated?)' : 'no road group')) return;
  const ac = T.F.ac.x, d = (t) => Math.hypot(t.x - ac.x, t.z - ac.z), net = W.net, LY = W.layout;
  const tiles = U.tiles.filter((t) => t.roads.length).sort((a, b) => d(a) - d(b)).slice(0, nTiles), out = [];
  const w = new Worker(new URL('../../../src/roadWorker.js', import.meta.url), { type: 'module' });
  const shared = !!crossOriginIsolated; // (the ground's arrays in shared memory: the game sends its worker the ground, ground.js)
  const send = (m, tr) => new Promise((res) => { w.onmessage = (e) => res(e.data); w.postMessage(m, tr); });
  w.postMessage({ type: 'init', cfg: U.rwCfg });
  try {
    for (const t of tiles) {
      const ks = t.roads.slice(0, nRoads);
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity; for (const k of ks) for (const p of net.roads[k].pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
      if (LY) await T.until(() => LY.readyIn(x0 - 40, z0 - 40, x1 + 40, z1 + 40), { what: `road tile ${t.key}'s layout ground in` });
      const page = U.ribbons(ks).flatMap(([key, g]) => parts(key, g));
      if (shared) w.postMessage({ type: 'ground', data: W.ground.data(), chunks: LY ? [...LY.active.values()].map((c) => LY.physData(c)) : [] }); // (#404: the ground as the page has it now, as the game's worker is sent it and told of each chunk)
      let r = await send(U.rwMsg(ks)), rounds = 0;
      while (r.ask && rounds++ < 4) { const P = r.ask, h = new Float64Array(P.length / 2); for (let k = 0; k < h.length; k++) h[k] = W.sampleGrid(P[k * 2], P[k * 2 + 1]); r = await send({ type: 'heights', id: r.id, pts: P, h }, [P.buffer, h.buffer]); }
      if (r.err) { T.check('the road worker ran', false, r.err); return; }
      if (r.page) { T.check(`road tile ${t.key}: the worker has its ground (not handed back to the page)`, !shared, 'handed back: no baked grid under it (past the core?)'); out.push(`${t.key} handed back`); continue; }
      const wk = (r.geos || []).flatMap(([key, A]) => { const g = { attributes: Object.fromEntries(A.attrs.map(([n, a, s]) => [n, { array: a, itemSize: s, count: a.length / s }])), index: { array: A.index, count: A.index.length } }; return parts(key, g); });
      const k = page.findIndex((s, i) => s !== wk[i]);
      T.check(`road tile ${t.key} (${ks.length} roads): the worker's == the page's`, k < 0 && page.length === wk.length, k >= 0 ? `page ${page[k]} / worker ${wk[k]}` : page.length !== wk.length ? `${page.length} vs ${wk.length} parts` : '');
      if (shared) T.check(`road tile ${t.key}: the worker read its ground itself (no heights asked)`, rounds === 0, rounds ? `${rounds} round(s) of asking` : '');
      out.push(`${t.key} ${ks.length} roads, ${page.length} parts, ${rounds} round(s)`);
    }
  } finally { w.terminate(); }
  const alive = !!U.roadWorker(); T.check('the game\'s road worker still there', alive, alive ? '' : 'it failed: its tiles are built on the page');
  if (shared) T.check('the game\'s road worker has the ground', U.rwHasGround(), U.rwHasGround() ? '' : 'not sent: it asks the page for every height');
  return out.join('; ');
}
