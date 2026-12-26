// Flora's cells in the stream pool (flora.js fw) are the page's: the n cells nearest the aircraft that are dense and that are
// sparse, made on the page (over its own ground) and in a stream worker of the check's own (the game's have their streaming to do),
// given what the game's are given, compared byte for byte; and grass cells. Also: the game makes its flora lanes (a real
// place, cross-origin isolated) and still has them at the end (a throw puts the cells back on the page for good, with only a
// warning). Real time (the worker's reply): a second or so.
import { WorldK } from '../../../src/worldK.js';
import { woodsOf } from '../../../src/woodsK.js';
import { OwnWoods } from '../woodskit.js';
import { jobOf, cellsOf, tuftsOf, fixedOf, tileOf } from '../florajobs.js';
import { ownWorker } from './ownWorker.js';
import { hashArrays } from '../hash.js';

const OWN = new OwnWoods(null);
export async function floraWorkerCheck(T, n = 12) {
  const W = T.F.world, F = W.flora;
  const on = !!F?.fw(); if (!T.check('flora has its stream pool lanes', on, on ? '' : JSON.stringify({ iso: crossOriginIsolated, real: !!W.real, towns: W.net?.towns?.length, fields: W.net?.fields?.length, roads: !!W.roadHash, hh: !!W.ground?.Hh, hhShared: W.ground?.Hh?.buffer instanceof SharedArrayBuffer, fwL: F.fwL }))) return;
  const ac = T.F.ac.x, fit = [...F.cells.values()].filter((c) => tileOf(F, c) !== undefined).sort((a, b) => a.d - b.d || (a.key < b.key ? -1 : 1));
  const near = (dense) => { const A = fit.filter((c) => c.wantDense === dense); return [...new Set([...A.slice(0, n), ...A.filter((c) => tileOf(F, c) && c.n > 0).slice(0, 8)])]; }, cells = [...near(true), ...near(false)]; // (and a few past the core with trees, on built outer tiles: the worker's copies of their heights)
  if (!T.check('cells near the aircraft a worker may make', cells.length > 0)) return;
  const w = ownWorker('flora');
  // (the flight paused while the check's worker works: no streaming meanwhile, so nothing of the game's own is built in
  // the real-time frames it waits through; under load they were a few hundred, and its stalls came up in this step)
  const out = [], wasPaused = T.F.paused; T.F.paused = true;
  try {
    w.tell({ type: 'init', m: woodsOf(F) }); // (the ground: the worker's one, as the game's workers get it, outer tiles too)
    for (const dense of [true, false]) {
      // (the page's cells and the worker's ground in the same task: a chunk going active between them would differ)
      const cells = near(dense); if (!cells.length) continue; const page = cells.map((c) => { const { X, far } = fixedOf(F, c); return OWN.cell(WorldK.of(W), c, dense, X, far, tileOf(F, c)); }); w.ground(W);
      const r = await w.send(jobOf(F, cells.map((c) => c.k))); if (r.err) { T.check('the flora worker ran', false, r.err); return; } const outs = cellsOf(cells.length, r.bufs);
      let same = 0, back = 0; const bad = [];
      outs.forEach((o, i) => {
        if (!o) { back++; return; }
        const f = o, p = page[i];
        const a = `${p.n} ${p.nBase} ${p.nRest} ${hashArrays([p.data])}`, b = `${f.n} ${f.nBase} ${f.nRest} ${hashArrays([f.data])}`;
        if (a === b) same++; else if (bad.length < 3) bad.push(`${cells[i].key}: page ${a} / worker ${b}`);
      });
      T.check(`${dense ? 'dense' : 'sparse'} cells: the worker's == the page's`, !bad.length && same + back === cells.length, bad.join('; '));
      T.check(`${dense ? 'dense' : 'sparse'} cells: none of the core's handed back to the page`, outs.every((o, i) => o || tileOf(F, cells[i])), outs.filter((o) => !o).length + ' handed back');
      out.push(`${dense ? 'dense' : 'sparse'} ${same}/${cells.length}${back ? ` (${back} back to the page)` : ''}`);
    }
    // grass (GroundCover): the cells round the aircraft, every array's bytes
    const G = F.cover;
    if (!G?.P) out.push('no grass at this quality');
    else {
      const gs = [], g = W.ground, lo = -g.half + 20, hi = -g.half + g.hR * g.hStep - 20, inside = (i) => i * 16 > lo && (i + 1) * 16 < hi, ci0 = Math.floor(ac.x / 16), cj0 = Math.floor(ac.z / 16), cc = Array.from({ length: 12 }, (_, i) => 0.05 + (i * 3 % 11) / 20);
      F.cover.lawn.look(ac.x, ac.z, F.cover.R); for (let k = 0; k < 1024; k++) { const c = F.cover.lawn.cell(k); if (Math.abs(c.ci - ci0) < 4 && Math.abs(c.cj - cj0) < 3 && inside(c.ci) && inside(c.cj)) gs.push(c); }
      const pg = gs.map((c) => OWN.tufts(WorldK.of(W), c.ci, c.cj, cc)); w.ground(W); // (the page's first, with the worker's ground, in one task)
      const r = await w.send(jobOf(F, gs.map((c) => c.k), gs.flatMap(() => cc), 2)); if (r.err) { T.check('the flora worker ran (grass)', false, r.err); return; } const outs = tuftsOf(gs.length, r.bufs);
      let same = 0, back = 0, tufts = 0; const bad = [];
      outs.forEach((o, q) => {
        if (!o) { back++; return; }
        const p = pg[q], f = o, K = ['g', 'e', 'f', 'b'];
        const a = K.map((k) => `${k} ${p[k].length} ${hashArrays([p[k]])}`).join(' '), b = K.map((k) => `${k} ${f[k].length} ${hashArrays([f[k]])}`).join(' ');
        tufts += (p.g.length + p.e.length + p.f.length) / 12;
        if (a === b) same++; else if (bad.length < 2) bad.push(`${gs[q].ci}, ${gs[q].cj}: page ${a} / worker ${b}`);
      });
      T.check('grass cells: the worker\'s == the page\'s', gs.length > 0 && !bad.length && same + back === gs.length, gs.length ? bad.join('; ') : 'no cell inside the core near the aircraft');
      T.check('grass cells: none handed back to the page', back === 0, back ? `${back} handed back` : '');
      out.push(`grass ${same}/${gs.length} (${tufts} tufts)`);
    }
  } finally { w.end(); T.F.paused = wasPaused; }
  const alive = !!F.fwL; T.check('the game\'s flora lanes still there', alive, alive ? '' : 'they failed: its cells are made on the page');
  return `${cells.length} cells, ${cells.filter((c) => tileOf(F, c)).length} past the core with ${cells.filter((c) => tileOf(F, c)).reduce((a, c) => a + c.n, 0)} trees (nearest ${Math.round(cells[0].d)} m, ${Math.round(Math.hypot(cells[0].ci * 275 - ac.x, cells[0].cj * 275 - ac.z))} m off): ${out.join(', ')}`;
}
