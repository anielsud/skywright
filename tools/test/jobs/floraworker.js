// Flora's cells in the stream pool (#404 step 5: flora.js fw, src/floraWork.js) make a cell's trees byte for byte as the
// page does (floraGen.js genCellData): the n cells nearest the aircraft that a worker may make (fwFits), each dense and
// sparse, made on the page and in a stream worker of the check's own (the game's have their streaming to do), given what
// the game's are given (fwInit) and filtered as the game's are (fwFilter: Flora's bare mask, the real rivers), compared:
// the instances' bytes, their count, nBase, the height range. Also: the game makes its flora lanes (a real place, cross-
// origin isolated) and still has them at the end (a throw puts the cells back on the page for good, with only a warning).
// Real time (the worker's reply): a second or so.
import { genCellData } from '../../../src/floraGen.js';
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
    w.postMessage({ ...F.fwInit()[0], k: 'flora', g: 0 }); // (the ground: the worker's one, as the game's workers get it, outer tiles too)
    for (const dense of [true, false]) {
      // (the page's cells and the worker's ground in the same task: a chunk going active between them would differ)
      const page = cells.map((c) => genCellData(W, F, c, dense)); w.postMessage(groundMessage(W));
      const r = await send({ type: 'cells', id: 1, cells: cells.map((c) => ({ ci: c.ci, cj: c.cj, key: c.key, d: c.d, dense, only: !!c.only, extra: F.extra.get(c.key) || null, exFar: F.exFar.get(c.key) ?? null })) }); /* (as flora.js fwSend) */
      if (r.err) { T.check('the flora worker ran', false, r.err); return; }
      let same = 0, back = 0; const bad = [];
      r.outs.forEach((o, i) => {
        if (o.page) { back++; return; }
        const f = F.fwFilter(o), p = page[i];
        const a = `${p.n} ${p.nBase} ${p.y0} ${p.y1} ${hashArrays([p.data])}`, b = `${f.n} ${f.nBase} ${f.y0} ${f.y1} ${hashArrays([f.data])}`;
        if (a === b) same++; else if (bad.length < 3) bad.push(`${o.key}: page ${a} / worker ${b}`);
      });
      T.check(`${dense ? 'dense' : 'sparse'} cells: the worker's == the page's`, !bad.length && same + back === cells.length, bad.join('; '));
      T.check(`${dense ? 'dense' : 'sparse'} cells: none of the core's handed back to the page`, r.outs.every((o, i) => !o.page || F.tileOf(cells[i])), r.outs.filter((o) => o.page).length + ' handed back');
      out.push(`${dense ? 'dense' : 'sparse'} ${same}/${cells.length}${back ? ` (${back} back to the page)` : ''}`);
    }
    // grass (GroundCover: the same grassCell): the cells round the aircraft, the page's gen against the worker's tufts with
    // the page's own tests applied (fwFilter), every array's bytes
    const G = F.cover;
    if (!G?.P) out.push('no grass at this quality');
    else {
      const gs = []; const ci0 = Math.floor(ac.x / 16), cj0 = Math.floor(ac.z / 16);
      for (let i = -3; i < 3; i++) for (let j = -2; j < 2; j++) if (G.gwFits(ci0 + i, cj0 + j)) gs.push([ci0 + i, cj0 + j]);
      const pg = gs.map(([ci, cj]) => G.gen(ci, cj)); w.postMessage(groundMessage(W)); // (the page's first, with the worker's ground, in one task)
      const r = await send({ type: 'tufts', id: 2, cells: gs.map(([ci, cj]) => { const o = G.genIn(ci, cj, false); return { key: ci + ',' + cj, ci, cj, cc: o.cc, F: o.F }; }) });
      if (r.err) { T.check('the flora worker ran (grass)', false, r.err); return; }
      let same = 0, back = 0, tufts = 0; const bad = [];
      r.outs.forEach((o, q) => {
        if (o.page) { back++; return; }
        const p = pg[q], f = G.fwFilter(o), K = ['g', 'gc', 'e', 'ec', 'f', 'fc'];
        const a = K.map((k) => `${k} ${p[k].length} ${hashArrays([p[k]])}`).join(' '), b = K.map((k) => `${k} ${f[k].length} ${hashArrays([f[k]])}`).join(' ');
        tufts += p.g.length / 16 + p.e.length / 16 + p.f.length / 16;
        if (a === b) same++; else if (bad.length < 2) bad.push(`${o.key}: page ${a} / worker ${b}`);
      });
      T.check('grass cells: the worker\'s == the page\'s', gs.length > 0 && !bad.length && same + back === gs.length, gs.length ? bad.join('; ') : 'no cell inside the core near the aircraft');
      T.check('grass cells: none handed back to the page', back === 0, back ? `${back} handed back` : '');
      out.push(`grass ${same}/${gs.length} (${tufts} tufts)`);
    }
  } finally { w.terminate(); T.F.paused = wasPaused; }
  const alive = !!F.fwL; T.check('the game\'s flora lanes still there', alive, alive ? '' : 'they failed: its cells are made on the page');
  return `${cells.length} cells, ${cells.filter((c) => F.tileOf(c)).length} past the core with ${cells.filter((c) => F.tileOf(c)).reduce((a, c) => a + c.n, 0)} trees (nearest ${Math.round(cells[0].d)} m, ${Math.round(Math.hypot(cells[0].ci * 275 - ac.x, cells[0].cj * 275 - ac.z))} m off): ${out.join(', ')}`;
}
