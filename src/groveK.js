// The trees and the grass round the camera, kept in compiled code (kern/grove.h, in the session's module: worldK.js noWorld): which
// cells there are and what to make next (flora.js makes them), what is drawn of them, as the renderer's own records and blocks
// (gfx/layers/flora.js sends them on), and what runs into them.
// What draw() and list() give are views of the module's memory: good until the next call into it.
import { noWorld } from './worldK.js';
import { putIn } from './kernMod.js';
import { CELL, STRIDE, TUFT } from './woodsK.js';

export const BLOCKS = 1024; // (chunks' numbers from here on are the far blocks': kern/grove.h num, L1 * L1)
export const MOST = 32767; // records a draw (kern/grove.h, gfx.js MAX_INSTANCES)
const DRAW = 26, SUBS = 12; // (a Draw's words, kern/grove.h: a, b, c, n, m, nb, rec, blk, sub x 12, box x 6)
const M = { E: null, buf: null, at: 0, o: null };
const start = () => { if (!M.E) { M.E = noWorld().E; M.at = M.E.answer() >>> 0; } return M.E; };
const O = () => { const b = M.E.memory.buffer; if (b !== M.buf) { M.buf = b; M.o = new Float64Array(b, M.at, 8); } return M.o; };
const tmp = (A) => putIn(M.E, A, M.E.aalloc);
const boxOf = (f, k) => ({ center: [(f[k] + f[k + 3]) / 2, (f[k + 1] + f[k + 4]) / 2, (f[k + 2] + f[k + 5]) / 2], half: [(f[k + 3] - f[k]) / 2, (f[k + 4] - f[k + 1]) / 2, (f[k + 5] - f[k + 2]) / 2] });
// w: a record's numbers. part(s): its s-th draw of at most MOST records: { n, rec, blocks (8 words each: gfx.js instanceBlocksRaw), nb }
function draw(p, w) {
  const b = M.E.memory.buffer, i = new Int32Array(b, p, DRAW).slice(), f = new Float32Array(b, p, DRAW), n = i[3], nb = i[5], rec = i[6] >>> 0, blk = i[7] >>> 0, at = (q, k) => new Float32Array(M.E.memory.buffer, q, k); /* (made as each is read: the memory may have grown since) */
  return { a: i[0], b: i[1], c: i[2], n, m: i[4], box: boxOf(f, 20), get rec() { return at(rec, n * w); }, get blocks() { return nb ? at(blk, nb * 8) : null; }, nb,
    part(s) { const a = s * MOST, k = Math.max(0, Math.min(MOST, n - a)), from = i[8 + s], to = s + 1 < SUBS ? i[9 + s] : nb; return { n: k, get rec() { return at(rec + a * w * 4, k * w); }, nb: to - from, get blocks() { return at(blk + from * 32, (to - from) * 8); } }; } };
}
const draws = (n, w) => { const p = O()[0]; return Array.from({ length: n }, (_, k) => draw(p + k * DRAW * 4, w)); };
const list = (n) => (n > 0 ? Int32Array.from(new Int32Array(M.E.memory.buffer, O()[0], n)) : []);

export class GroveK {
  // looks: a variant { R, H, bR, bY, hit, small } each; reach: m the cells go to; lo, near, models: flora.js TIER's; tile: an outer tile's side, 0 none
  constructor(looks, { reach, lo, near, models = 0, tile = 0 }) {
    const E = start(); let N = 64; while (N < (2 * reach * 1.05) / CELL + 4) N *= 2; const L = new ArrayBuffer(looks.length * 24), f = new Float32Array(L), i = new Int32Array(L);
    looks.forEach((l, k) => { f.set([l.R, l.H, l.bR, l.bY], k * 6); i[k * 6 + 4] = l.hit ? 1 : 0; i[k * 6 + 5] = l.small ? 1 : 0; }); E.areset();
    this.p = E.grNew(tmp(Int32Array.of(N, looks.length, models, Math.round(tile / CELL))), tmp(new Uint8Array(L)), lo, near) >>> 0; this.cut = lo; this.nModels = 0;
  }
  free() { if (this.p) M.E.grFree(this.p); this.p = 0; }
  // ---- the cells
  // at: 'i,j' of every cell with street trees
  street(at) { const K = [...at].map((k) => k.split(',').map(Number)); if (!K.length) return; let i0 = Infinity, j0 = Infinity, i1 = -Infinity, j1 = -Infinity; for (const [i, j] of K) { i0 = Math.min(i0, i); j0 = Math.min(j0, j); i1 = Math.max(i1, i); j1 = Math.max(j1, j); }
    const w = Math.max(i1 - i0, j1 - j0) + 1, A = new Uint8Array(w * w); for (const [i, j] of K) A[(i - i0) * w + j - j0] = 1; M.E.areset(); M.E.grStreet(this.p, tmp(A), i0, j0, w); }
  // an outer tile (ground.js sampleTile's) in, or gone
  tile(t, on) { M.E.areset(); M.E.grTile(this.p, t.i, t.j, t.x0, t.z0, t.st, t.segs, t.n, on ? tmp(t.H) : 0); }
  plan(x, z, dense, far, street) { M.E.grPlan(this.p, x, z, dense, far, street); }
  redo(x0, z0, x1, z1) { M.E.grRedo(this.p, x0, z0, x1, z1); }
  clear() { M.E.grClear(this.p); }
  cellAt(k) { const o = O(); return { k, ci: o[0], cj: o[1], key: o[0] + ',' + o[1], d: o[2], dense: !!o[3], only: !!o[4], no: !!o[5] }; }
  // the next to make; null: none; undefined: again (some only moved with their ground)
  next() { const k = M.E.grNext(this.p); return k >= 0 ? this.cellAt(k) : k === -1 ? null : undefined; }
  sent(k, job) { M.E.grSent(this.p, k, job); }
  back(k, job = 0, no = false) { M.E.grBack(this.p, k, job, no ? 1 : 0); }
  backAll() { M.E.grBackAll(this.p); }
  // its plants (woodsK.js): false: not wanted, or not like that any more
  put(k, job, r, dense, only) { M.E.areset(); return !!M.E.grPut(this.p, k, job, tmp(r.data), r.n, r.nBase, r.nRest, dense ? 1 : 0, only ? 1 : 0); }
  // cells still to make within d m; busy: a chunk still to draw again
  left(d = Infinity) { return M.E.grLeft(this.p, d); }
  get busy() { return !!M.E.grBusy(this.p); }
  // ---- what to draw, from here on
  look(c, lo) { M.E.grLook(this.p, c.x, c.y, c.z, lo); }
  fresh() { M.E.grFresh(this.p); }
  // the models: a set a variant (a) and detail (b: 1 the near one), 12 numbers a record; null: as they were
  models() { const n = M.E.grModels(this.p); if (n < 0) return null; this.cut = O()[1]; const L = draws(n, 12); this.nModels = L.reduce((t, d) => t + d.n, 0); return L; }
  // the nearer pictures: a set a square (a, b; c: which of its own), 8 numbers a record; null: as they were
  stands() { const n = M.E.grStands(this.p); return n < 0 ? null : draws(n, 8); }
  // the next changed chunk { k, d: what it draws now }, or null. gone() first: the chunks not drawn any more
  lump() { const k = M.E.grLump(this.p), p = O()[0]; return k < 0 ? null : { k, get d() { return draw(p, 8); } }; }
  gone() { return list(M.E.grGone(this.p)); }
  // the chunks to show otherwise now that the camera has moved; lumpIs: how many of a chunk's records, and whether at all
  place() { return list(M.E.grPlace(this.p)); }
  lumpIs(k) { M.E.grLumpIs(this.p, k); const o = O(); return { n: o[0], on: !!o[1] }; }
  // ---- what runs into them
  // the first tree at or after the k-th of the cell at (x, z) that (x, y, z) is in: its number; its place, height and reach into o; -1 none
  hit(x, y, z, k, o) { const q = M.E.grHit(this.p, x, y, z, k); if (q >= 0) { const a = O(); for (let i = 0; i < 5; i++) o[i] = a[i]; } return q; }
  trunks(x, z, r) { const n = M.E.grTrunks(this.p, x, z, r); return n ? new Float64Array(M.E.memory.buffer, O()[0], n * 8) : []; }
  stats(x = 0, z = 0, D = -1, dense = -1) { M.E.grStats(this.p, x, z, D, dense); const o = O(); return { late: o[0], thin: o[1], cells: o[2], trees: o[3], chunks: o[4], impostors: o[5] }; }
  // (the tests and the diagnostics: every cell there is, its plants copied out)
  *cells() { for (let q = 0, k; (k = M.E.grCell(this.p, q)) >= 0; q++) { const c = this.cellAt(k); M.E.grCellN(this.p, k); const o = O(); yield Object.assign(c, { wantDense: c.dense, dense: !!o[4], n: o[1], nBase: o[2], nRest: o[3], data: o[0] ? new Float32Array(M.E.memory.buffer, o[0], o[1] * STRIDE).slice() : null }); } }
}

// The grass: 16 m cells. size: records a page of each kind; subs: pages a draw
export class LawnK {
  constructor(size, subs) { const E = start(); E.areset(); this.size = size; this.subs = subs; this.p = E.lwNew(tmp(Int32Array.from(size)), tmp(Int32Array.from(subs))) >>> 0; this.dirty = false; }
  free() { if (this.p) M.E.lwFree(this.p); this.p = 0; }
  clear() { M.E.lwClear(this.p); }
  // the cells wanted within R of (x, z), nearest first; dirty: what's drawn has changed (blocks)
  look(x, z, R) { const n = M.E.lwLook(this.p, x, z, R); this.dirty = !!O()[1]; return list(n); }
  cell(k) { M.E.lwCell(this.p, k); const o = O(); return { k, ci: o[0], cj: o[1], no: !!o[2] }; }
  sent(k, job) { M.E.lwSent(this.p, k, job); }
  back(k, job, no) { M.E.lwBack(this.p, k, job, no ? 1 : 0); }
  backAll() { M.E.lwBackAll(this.p); }
  // a cell's (woodsK.js tufts): what of it goes where: [kind, page, from, how many] each; null: not wanted any more
  put(k, job, r) { M.E.areset(); const n = M.E.lwPut(this.p, k, job, tmp(Int32Array.of(r.g.length / TUFT, r.e.length / TUFT, r.f.length / TUFT)), tmp(r.b)); if (n < 0) return null; this.dirty = true; return list(n * 4); }
  // what is drawn of a kind now: { n, box, subs: [{ nb, blocks }] a draw }
  blocks(k) { M.E.lwBlocks(this.p, k); if (k === 2) this.dirty = false; const p = O()[0], b = M.E.memory.buffer, i = new Int32Array(b, p, DRAW), blk = i[7] >>> 0;
    return { n: i[3], box: boxOf(new Float32Array(b, p, DRAW), 20), subs: Array.from({ length: i[4] }, (_, s) => { const from = i[8 + s], nb = (s + 1 < SUBS ? i[9 + s] : i[5]) - from; return { nb, get blocks() { return new Float32Array(M.E.memory.buffer, blk + from * 32, nb * 8); } }; }) }; }
}
