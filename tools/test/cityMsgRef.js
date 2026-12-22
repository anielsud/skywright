// cityRef.js's replies, packed: a writer's arrays, a cell's roof furniture, the collision boxes, the stats.
import { pack } from '../../src/numPack.js';

// a writer's arrays as far as written, and what's needed to carry on drawing with them (tr: their buffers, transferred)
export function packWriter(M, tr, extra = {}) {
  const n = M.n, o = { ...extra, cx: M.cx, cz: M.cz, n, ni: M.ni, lni: M.lni, late: M.late, seed: M.seed, yg: M.yg, top: M.top,
    pos: M.pos.slice(0, n * 3), nor: M.nor.slice(0, n * 3), uv: M.uv.slice(0, n * 2), col: M.col.slice(0, n * 3), atl: M.atl.slice(0, n * 4), idx: M.idx.slice(0, M.ni), lidx: M.lidx.slice(0, M.lni) };
  tr.push(o.pos.buffer, o.nor.buffer, o.uv.buffer, o.col.buffer, o.atl.buffer, o.idx.buffer, o.lidx.buffer);
  if (M.sh) { o.sh = M.sh.slice(0, n); o.cutN = M.cutN; tr.push(o.sh.buffer); } /* (New mode's wall cut: cityBuild.js MeshW.cutWall) */
  if (M.rd) o.rd = M.rd; // (its buildings' relief, as building() kept it: realCity.js relStream)
  if (M.fidx) { o.fidx = M.fidx.slice(0, M.fni); o.fni = M.fni; o.fr = M.fr; o.farQuads = M.farQuads; o.farVerts = M.farVerts; o.flv = M.flv; o.cutR = []; o.fq = []; tr.push(o.fidx.buffer); } /* (#642 lod-far: the far stream, cityBuild.js FAR_WALLS) */
  return o;
}
// a cell's roof furniture writers ({ cx, cz, box, tank })
export function packFurn(fw, tr) {
  const one = (K) => { const n = K.n, f = { kind: K.kind, n, mx: K.mx.slice(0, n * 16), fi: K.fi.slice(0, n * 4), ca: K.ca.slice(0, n * 3), cb: K.cb.slice(0, n * 3), fl: K.fl.slice(0, n), ex: K.ex.slice(0, n * 6) }; tr.push(f.mx.buffer, f.fi.buffer, f.ca.buffer, f.cb.buffer, f.fl.buffer, f.ex.buffer); return f; };
  return { cx: fw.cx, cz: fw.cz, box: one(fw.box), tank: one(fw.tank) };
}
// the collision boxes as made (ops: { t: its entry, b, y0, y1, tile }), each entry's own values; a range's writer by the
// name name(writer) gives it, packed (numPack.js: the page's opsIn makes them again, in this order, some a frame)
export const OP_KEYS = ['parts', 'below', 'through', 'passage', 'fixed', 'dk', 'look', 'type', 'lz', 'lzT', 're'];
export function packOps(ops, name, tr) {
  return pack(ops.map(({ t: e, b, y0, y1, tile }) => {
    const p = {}; for (const k of OP_KEYS) if (e[k] !== undefined) p[k] = e[k];
    if (e.rng) p.rng = e.rng.map(([h, s, n]) => [name(h), s, n]);
    return { b, y0, y1, tile, p };
  }), tr);
}
// what a job's build counted (the page adds them up: realCity.js statsIn)
export function packStats(C, ov = false) {
  const RS = C.roofStats;
  return { setbacks: C.setbacks, footStats: C.footStats, roofStats: { ...RS, cols: [...RS.cols] }, gf: C.gf, grounded: C.grounded, nested: C.nested, kiosks: C.kiosks, passages: C.passages, ...(ov ? { ovStats: C.ovStats } : {}) };
}
