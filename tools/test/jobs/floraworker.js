// Flora's cells in the stream pool (flora.js fw, src/floraWork.js) are the page's: the n cells nearest the aircraft, each dense and
// sparse, made on the page (over its own ground) and in a stream worker of the check's own (the game's have their streaming to do),
// given what the game's are given (fwInit), compared byte for byte; and grass cells. Also: the game makes its flora lanes (a real
// place, cross-origin isolated) and still has them at the end (a throw puts the cells back on the page for good, with only a
// warning). Real time (the worker's reply): a second or so.
import { WorldK } from '../../../src/worldK.js';
import { groundMessage } from '../../../src/pool.js';
import { hashArrays } from './bld-hash.js';

export async function floraWorkerCheck(T, n = 12) {
  const W = T.F.world, F = W.flora;
  const on = !!F?.fw(); if (!T.check('flora has its stream pool lanes', on, on ? '' : JSON.stringify({ iso: crossOriginIsolated, real: !!W.real, towns: W.net?.towns?.length, fields: W.net?.fields?.length, roads: !!W.roadHash, hh: !!W.ground?.Hh, hhShared: W.ground?.Hh?.buffer instanceof SharedArrayBuffer, fwL: F.fwL }))) return;
  const ac = T.F.ac.x, fit = [...F.cells.values()].filter((c) => F.fwFits(c)).sort((a, b) => a.d - b.d || (a.key < b.key ? -1 : 1));
  const cells = [...fit.slice(0, n), ...fit.filter((c) => F.tileOf(c) && c.n > 0).slice(0, 8)]; // (and a few past the core with trees, on built outer tiles: the worker's copies of their heights)
  if (!T.check('cells near the aircraft a worker may make', cells.length > 0)) return;
  const w = new Worker(new URL('../../../src/streamWorker.js', import.meta.url), { type: 'module' });
  const send = (m) => new Promise((res) => { w.onmessage = (e) => res(e.data); w.postMessage({ ...m, k: 'flora', g: 0 }); });
  // (the flight paused while the check's worker works: no streaming meanwhile, so nothing of the game's own is built in
  // the real-time frames it waits through; under load they were a few hundred, and its stalls came up in this step)
  const out = [], wasPaused = T.F.paused; T.F.paused = true;
  try {
    w.postMessage({ ...F.fwInit(), k: 'flora', g: 0 }); // (the ground: the worker's one, as the game's workers get it, outer tiles too)
    for (const dense of [true, false]) {
      // (the page's cells and the worker's ground in the same task: a chunk going active between them would differ)
      const page = cells.map((c) => F.grown().cell(WorldK.of(W), c, dense, F.extra.get(c.key), F.exFar.get(c.key), F.tileOf(c))); w.postMessage(groundMessage(W));
      const r = await send({ type: 'cells', id: 1, cells: cells.map((c) => ({ k: c.k, ci: c.ci, cj: c.cj, d: c.d, dense, only: !!c.only, extra: F.extra.get(c.key) || null, exFar: F.exFar.get(c.key) ?? null })) }); /* (as flora.js fwSend) */
      if (r.err) { T.check('the flora worker ran', false, r.err); return; }
      let same = 0, back = 0; const bad = [];
      r.outs.forEach((o, i) => {
        if (o.page) { back++; return; }
        const f = o, p = page[i];
        const a = `${p.n} ${p.nBase} ${p.nRest} ${hashArrays([p.data, p.id])}`, b = `${f.n} ${f.nBase} ${f.nRest} ${hashArrays([f.data, f.id])}`;
        if (a === b) same++; else if (bad.length < 3) bad.push(`${cells[i].key}: page ${a} / worker ${b}`);
      });
      T.check(`${dense ? 'dense' : 'sparse'} cells: the worker's == the page's`, !bad.length && same + back === cells.length, bad.join('; '));
      T.check(`${dense ? 'dense' : 'sparse'} cells: none of the core's handed back to the page`, r.outs.every((o, i) => !o.page || F.tileOf(cells[i])), r.outs.filter((o) => o.page).length + ' handed back');
      out.push(`${dense ? 'dense' : 'sparse'} ${same}/${cells.length}${back ? ` (${back} back to the page)` : ''}`);
    }
    // grass (GroundCover): the cells round the aircraft, every array's bytes
    const G = F.cover;
    if (!G?.P) out.push('no grass at this quality');
    else {
      const gs = []; const ci0 = Math.floor(ac.x / 16), cj0 = Math.floor(ac.z / 16);
      for (let i = -3; i < 3; i++) for (let j = -2; j < 2; j++) if (G.gwFits(ci0 + i, cj0 + j)) gs.push([ci0 + i, cj0 + j]);
      const pg = gs.map(([ci, cj]) => { const o = G.genIn(ci, cj); return F.grown().tufts(WorldK.of(W), ci, cj, o.cc, o.F); }); w.postMessage(groundMessage(W)); // (the page's first, with the worker's ground, in one task)
      const r = await send({ type: 'tufts', id: 2, cells: gs.map(([ci, cj]) => { const o = G.genIn(ci, cj); return { k: 0, ci, cj, cc: o.cc, F: o.F }; }) });
      if (r.err) { T.check('the flora worker ran (grass)', false, r.err); return; }
      let same = 0, back = 0, tufts = 0; const bad = [];
      r.outs.forEach((o, q) => {
        if (o.page) { back++; return; }
        const p = pg[q], f = o, K = ['g', 'e', 'f', 'b'];
        const a = K.map((k) => `${k} ${p[k].length} ${hashArrays([p[k]])}`).join(' '), b = K.map((k) => `${k} ${f[k].length} ${hashArrays([f[k]])}`).join(' ');
        tufts += (p.g.length + p.e.length + p.f.length) / 12;
        if (a === b) same++; else if (bad.length < 2) bad.push(`${o.ci}, ${o.cj}: page ${a} / worker ${b}`);
      });
      T.check('grass cells: the worker\'s == the page\'s', gs.length > 0 && !bad.length && same + back === gs.length, gs.length ? bad.join('; ') : 'no cell inside the core near the aircraft');
      T.check('grass cells: none handed back to the page', back === 0, back ? `${back} handed back` : '');
      out.push(`grass ${same}/${gs.length} (${tufts} tufts)`);
    }
  } finally { w.terminate(); T.F.paused = wasPaused; }
  const alive = !!F.fwL; T.check('the game\'s flora lanes still there', alive, alive ? '' : 'they failed: its cells are made on the page');
  return `${cells.length} cells, ${cells.filter((c) => F.tileOf(c)).length} past the core with ${cells.filter((c) => F.tileOf(c)).reduce((a, c) => a + c.n, 0)} trees (nearest ${Math.round(cells[0].d)} m, ${Math.round(Math.hypot(cells[0].ci * 275 - ac.x, cells[0].cj * 275 - ac.z))} m off): ${out.join(', ')}`;
}
