// Flora's cells in the stream pool (#404 step 5: flora.js fw, src/floraWork.js) make a cell's trees byte for byte as the
// page does (floraGen.js genCellData): the n cells nearest the aircraft that a worker may make (fwFits), each dense and
// sparse, made on the page and in a stream worker of the check's own (the game's have their streaming to do), given what
// the game's are given (fwInit) and filtered as the game's are (fwFilter: Flora's bare mask, the real rivers), compared:
// the instances' bytes, their count, nBase, the height range. Also: the game makes its flora lanes (a real place, cross-
// origin isolated) and still has them at the end (a throw puts the cells back on the page for good, with only a warning).
// Real time (the worker's reply): a second or so.
import { genCellData } from '../../../src/floraGen.js';
import { hashArrays } from './bld-hash.js';

export async function floraWorkerCheck(T, n = 12) {
  const W = T.F.world, F = W.flora;
  const on = !!F?.fw(); if (!T.check('flora has its stream pool lanes', on, on ? '' : JSON.stringify({ iso: crossOriginIsolated, real: !!W.real, towns: W.net?.towns?.length, fields: W.net?.fields?.length, roads: !!W.roadHash, hh: !!W.ground?.Hh, hhShared: W.ground?.Hh?.buffer instanceof SharedArrayBuffer, fwL: F.fwL }))) return;
  const ac = T.F.ac.x, cells = [...F.cells.values()].filter((c) => F.fwFits(c)).sort((a, b) => a.d - b.d || (a.key < b.key ? -1 : 1)).slice(0, n);
  if (!T.check('cells near the aircraft a worker may make', cells.length > 0)) return;
  const w = new Worker(new URL('../../../src/streamWorker.js', import.meta.url), { type: 'module' });
  const send = (m) => new Promise((res) => { w.onmessage = (e) => res(e.data); w.postMessage({ ...m, k: 'flora', g: 0 }); });
  const out = [];
  try {
    for (const m of F.fwInit()) w.postMessage({ ...m, k: 'flora', g: 0 });
    for (const dense of [true, false]) {
      const page = cells.map((c) => genCellData(W, F, c, dense));
      const r = await send({ type: 'cells', id: 1, cells: cells.map((c) => ({ ci: c.ci, cj: c.cj, key: c.key, d: c.d, dense, extra: F.extra.get(c.key) || null })) });
      if (r.err) { T.check('the flora worker ran', false, r.err); return; }
      let same = 0, back = 0; const bad = [];
      r.outs.forEach((o, i) => {
        if (o.page) { back++; return; }
        const f = F.fwFilter(o), p = page[i];
        const a = `${p.n} ${p.nBase} ${p.y0} ${p.y1} ${hashArrays([p.data])}`, b = `${f.n} ${f.nBase} ${f.y0} ${f.y1} ${hashArrays([f.data])}`;
        if (a === b) same++; else if (bad.length < 3) bad.push(`${o.key}: page ${a} / worker ${b}`);
      });
      T.check(`${dense ? 'dense' : 'sparse'} cells: the worker's == the page's`, !bad.length && same + back === cells.length, bad.join('; '));
      T.check(`${dense ? 'dense' : 'sparse'} cells: none handed back to the page (all inside the core)`, back === 0, back ? `${back} handed back` : '');
      out.push(`${dense ? 'dense' : 'sparse'} ${same}/${cells.length}`);
    }
  } finally { w.terminate(); }
  const alive = !!F.fwL; T.check('the game\'s flora lanes still there', alive, alive ? '' : 'they failed: its cells are made on the page');
  return `${cells.length} cells (nearest ${Math.round(cells[0].d)} m, ${Math.round(Math.hypot(cells[0].ci * 275 - ac.x, cells[0].cj * 275 - ac.z))} m off): ${out.join(', ')}`;
}
