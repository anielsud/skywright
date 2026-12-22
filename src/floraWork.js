// Flora's cells in the stream pool (pool.js streamWorker.js hosts it): a cell's trees and a grass cell's tufts, made by the page's own
// code (woodsK.js, kern/woods.h) over this worker's ground (workerGround.js). floraWorker() -> handle(message) -> [reply, transfer list] or null.
//  'init'  { m: woodsK.js woodsOf }
//  'cells' { id, cells: [{ k (its slot, kern/grove.h), ci, cj, d, dense, only (its fixed trees only), extra (its fixed trees or null), exFar (how many of them are far, or null: all) }] }
//          -> { id, outs: [{ k, dense, only, data, id, n, nBase, nRest } | { k, dense, only, page: true }] } (page: it stands on ground this worker hasn't got: the page makes it)
//  'tufts' { id, cells: [{ k, ci, cj, cc, F }] } -> { id, tufts: true, outs: [{ k, ci, cj, g, e, f, b } | { k, ci, cj, page: true }] }
// The page's own tests (flora.js bare: a plaza, a stunt site; the mapped rivers) are applied there, to what comes back.
import { CELL, WoodsK } from './woodsK.js';
import { WG, tileUnder } from './workerGround.js';
import { GroundK } from './groundK.js';

export function floraWorker() {
  let S = null; const K = () => { const k = WG.G && GroundK.of(WG.G); if (!k) throw new Error('no ground here yet'); return k; };
  function cells(m) {
    const k = K(), outs = [], tr = []; for (const c of m.cells) { const r = S.cell(k, c, c.dense, c.extra, c.exFar, tileUnder((c.ci + 0.5) * CELL, (c.cj + 0.5) * CELL)), o = { k: c.k, dense: c.dense, only: !!c.only }; outs.push(r ? Object.assign(o, r) : Object.assign(o, { page: true })); if (r) tr.push(r.data.buffer, r.id.buffer); }
    return [{ id: m.id, outs }, tr];
  }
  function tufts(m) {
    const k = K(), outs = [], tr = []; for (const c of m.cells) { const r = S.tufts(k, c.ci, c.cj, c.cc, c.F); outs.push({ k: c.k, ci: c.ci, cj: c.cj, ...(r || { page: true }) }); if (r) for (const a of Object.values(r)) tr.push(a.buffer); }
    return [{ id: m.id, tufts: true, outs }, tr];
  }
  return (m) => {
    try {
      if (m.type === 'forget') { S = null; return null; } /* (its World gone, pool.js forget: the next World's init sets it again) */
      if (m.type === 'init') { S = new WoodsK(m.m); return null; }
      return m.type === 'cells' ? cells(m) : m.type === 'tufts' ? tufts(m) : null;
    } catch (err) { return [{ id: m.id, err: String(err?.stack || err) }, []]; }
  };
}
