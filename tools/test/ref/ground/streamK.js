// What of a place is wanted near the camera (kern/stream.h): one grid of pieces, the camera's track, what to fetch, drop, make
// and draw next, the fades and the ground covered. A piece is its number in the grid; a level is COARSE or FINE. What
// fetches, meshes and draws is the caller's (layout/runtime.js).
import { noWorld } from '../../../../src/worldK.js'; // (the session's module: a World's own is made again while it is being built, and a place streams from before that)

export const COARSE = 1, FINE = 2, LEVEL = [null, 'coarse', 'fine'];
export class StreamK {
  // pieces: [{ ix, iz }]; reach: m from the camera (fine, load, drop) and s ahead
  constructor(size, pieces, { fine, load, drop, ahead }) {
    const X = pieces.map((c) => c.ix), Z = pieces.map((c) => c.iz), low = (A) => A.reduce((a, b) => Math.min(a, b), 0), i0 = (this.i0 = low(X)), j0 = (this.j0 = low(Z)), n = (this.n = pieces.reduce((a, c) => Math.max(a, c.ix - i0 + 1, c.iz - j0 + 1), 1));
    const E = (this.E = noWorld().E), is = new Uint8Array(n * n); for (const c of pieces) is[(c.iz - j0) * n + c.ix - i0] = 1;
    const d = E.halloc(56) >>> 0, m = E.halloc(n * n) >>> 0; new Float64Array(E.memory.buffer, d, 7).set([size, fine, load, drop, ahead, i0, j0]); new Uint8Array(E.memory.buffer, m, n * n).set(is);
    this.p = E.stNew(d, n, m) >>> 0; E.hfree(d); E.hfree(m); this.O = E.answer() >>> 0;
  }
  num(ix, iz) { const i = ix - this.i0, j = iz - this.j0, n = this.n; return i >= 0 && j >= 0 && i < n && j < n ? j * n + i : -1; }
  key(k) { return (this.i0 + (k % this.n)) + ',' + (this.j0 + Math.floor(k / this.n)); }
  list(at, n) { return n ? Array.from(new Int32Array(this.E.memory.buffer, at >>> 0, n)) : []; }
  look(x, z, t) { return !!this.p && !!this.E.stLook(this.p, x, z, t); }
  start(x, z) { if (this.p) this.E.stStart(this.p, x, z); }
  scan(drops) { const n = this.E.stScan(this.p, drops ? 1 : 0); return this.list(this.E.stOut(this.p), n); }
  // the next mesh to make: { k, lv, asked (ms) } or null
  next(sparing) { const r = this.E.stNext(this.p, sparing ? 1 : 0); return r < 0 ? null : { k: r >> 2, lv: r & 3, asked: new Float64Array(this.E.memory.buffer, this.O, 1)[0] }; }
  due(fades, t) { const n = this.E.stDue(this.p, fades ? 1 : 0, t); return this.list(this.E.stOut(this.p), n); }
  // the fades a step on: the pieces that were fading
  fade(t) { const L = this.list(this.E.stFading(this.p), this.E.stFades(this.p)); this.E.stFade(this.p, t); return L; }
  late(t) { this.E.stLate(this.p, t); const o = new Float64Array(this.E.memory.buffer, this.O, 2); return { waiting: o[0], late: o[1] }; }
  drawn(k) { return k >= 0 && !!this.p && new Uint8Array(this.E.memory.buffer, this.E.stMask(this.p) >>> 0, this.n * this.n)[k] !== 0; }
  covered(x0, z0, x1, z1) { return !!this.p && !!this.E.stCovered(this.p, x0, z0, x1, z1); }
  // the window of covered ground the shaders read: its bits into to, its corner's piece returned
  // (cells n a side, s m each: finer where there is new ground, kern/stream.h fineWindow)
  window(to) { const E = this.E, b = E.stBits(this.p) >>> 0, n = E.stCells(this.p); to.fill(0); to.set(new Uint32Array(E.memory.buffer, b, Math.ceil(n * n / 32))); return { i: E.stWin(this.p, 0), j: E.stWin(this.p, 1), n, s: E.stCell(this.p) }; }
  get version() { return !this.p ? 0 : this.E.stWin(this.p, 2); }
  get waiting() { return !this.p ? 0 : this.E.stQueue(this.p); }
  free() { if (this.p) { this.E.stFree(this.p); this.p = 0; } }
}
