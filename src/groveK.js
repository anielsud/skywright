// The trees and the grass round the camera, kept in compiled code (in the session's module: worldK.js noWorld): which cells there are and what to
// make next (kern/grove.h; flora.js makes them), what runs into them, and how they are drawn (kern/trees.h: TreesK, the layer gfx/layers/flora.js's).
import { noWorld } from './worldK.js';
import { putIn } from './kernMod.js';
import { CELL, STRIDE, TUFT } from './woodsK.js';

const M = { E: null, buf: null, at: 0, o: null };
const start = () => { if (!M.E) { M.E = noWorld().E; M.at = M.E.answer() >>> 0; } return M.E; };
const O = () => { const b = M.E.memory.buffer; if (b !== M.buf) { M.buf = b; M.o = new Float64Array(b, M.at, 8); } return M.o; };
const tmp = (A) => putIn(M.E, A, M.E.aalloc);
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
  constructor(size, subs) { const E = start(); E.areset(); this.size = size; this.subs = subs; this.p = E.lwNew(tmp(Int32Array.from(size)), tmp(Int32Array.from(subs))) >>> 0; }
  free() { if (this.p) M.E.lwFree(this.p); this.p = 0; }
  clear() { M.E.lwClear(this.p); }
  redo(x0, z0, x1, z1) { M.E.lwRedo(this.p, x0, z0, x1, z1); }
  // the cells wanted within R of (x, z), nearest first
  look(x, z, R) { return list(M.E.lwLook(this.p, x, z, R)); }
  cell(k) { M.E.lwCell(this.p, k); const o = O(); return { k, ci: o[0], cj: o[1], no: !!o[2] }; }
  sent(k, job) { M.E.lwSent(this.p, k, job); }
  back(k, job, no) { M.E.lwBack(this.p, k, job, no ? 1 : 0); }
  backAll() { M.E.lwBackAll(this.p); }
  // a cell's (woodsK.js tufts), to be drawn; false: not wanted any more
  put(k, job, r) { M.E.areset(); const L = [r.g, r.e, r.f], A = new Float32Array(L.reduce((t, a) => t + a.length, 0)); let at = 0; for (const a of L) { A.set(a, at); at += a.length; } return !!M.E.lwPut(this.p, k, job, tmp(Int32Array.from(L, (a) => a.length / TUFT)), tmp(A), tmp(r.b)); }
}

// How they are drawn (kern/trees.h). G, L: the trees and the grass (null: none); plants: a variant { x, y, z, R (its ball), sway, stone, cast, far, near (its meshes) }
// each; meshes: the grass's three; look: { rich, detail, gx, gy, oct, cell, band } (flora.js)
export const PIC = { leaf: 0, stone: 1, stoneN: 2, shade: 3, blank: 4 };
export class TreesK {
  constructor(G, L, plants, meshes, k) {
    const E = (this.E = start()), D = new ArrayBuffer(plants.length * 36), f = new Float32Array(D), u = new Uint32Array(D); this.G = G;
    plants.forEach((q, i) => { f.set([q.x, q.y, q.z, q.R, q.sway], i * 9); u.set([q.stone ? 1 : 0, q.cast ? 1 : 0, q.far, q.near], i * 9 + 5); }); E.areset();
    this.p = E.foNew(G.p, L?.p || 0, tmp(Int32Array.of(plants.length, k.rich ? 1 : 0, k.detail ? 1 : 0, k.gx, k.gy, k.oct, k.cell)), tmp(new Uint8Array(D)), tmp(Uint32Array.from(meshes)), k.band) >>> 0; this.tufts = 0; this.captured = this.stones = false;
  }
  cover(material) { this.E.foCover(this.p, material); }
  pic(k, tex) { this.E.foPic(this.p, k, tex); }
  shade(x, z, span, on) { this.E.foShade(this.p, x, z, span, on); }
  // a frame's records written. lo: how far the models may reach (m); t: the wind's (s); R: how far the grass does; frame: the renderer's last drawn; bit: the atlas's layer
  frame(eye, lo, t, R, on, cover, frame, bit) {
    const E = this.E; E.areset(); E.foFrame(this.p, tmp(Float64Array.of(eye.x, eye.y, eye.z, lo, t, R)), on ? 1 : 0, cover ? 1 : 0, frame, bit);
    const o = O(); this.captured = !!o[0]; this.stones = !!o[1]; this.G.cut = o[2]; this.G.nModels = o[3]; this.tufts = o[4];
  }
  free() { if (this.p) this.E.foFree(this.p); this.p = 0; }
}
