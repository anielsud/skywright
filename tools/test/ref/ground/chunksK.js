// The baked layout's chunks as they are drawn, the page's side of kern/chunks.h, which has all of it: each chunk's blocks (put in once, as its worker made them: layoutWork.js), the squares of
// coarse chunks, the skirts, the water, what is drawn when a chunk is shown, changes level or goes. The Layout says which (runtime.js); the drawing (gfx/layers/layout.js) comes with a
// flight and goes with it (meet, leave); the walls and railways go on to kern/lining.h. What is left here: handing on the records a call left, and today's heights where a skirt is to
// stand, which are in the World's own module: asked for and told in one go, after the call that wanted them.
import { putIn } from '../../../../src/kernMod.js';
import { WorldK } from '../../../../src/worldK.js';
import { TODAY } from '../../../../src/groundK.js';
import { show, DRAWN } from '../../../../src/showK.js';

const PIERS = 71; // (kern/chunkBlock.h CB_PIERS)
const byte = (x) => Math.max(0, Math.min(255, Math.round(x * 255))), bytes = (m) => [m.color.r, m.color.g, m.color.b, m.metalness].map(byte);

export class ChunksK {
  // sk: the streaming whose chunks these are (streamK.js); lit: a place with cliff detail; moved(): the ground covered is another
  constructor(w, sk, lit, moved) { this.w = w; this.sk = sk; this.E = sk.E; this.moved = moved; this.p = this.E.chNew(sk.p, lit ? 1 : 0) >>> 0; this.ver = sk.version; this.K = null; this.lin = 0; this.inFlight = () => false; }
  // the materials made: the sleepers' and the rails' colour and metalness go with each corner; cliffs: the ground of a chunk with cliff detail has its own
  open({ sleeper, steel }, cliffs) { const E = this.E; E.areset(); E.chOpen(this.p, putIn(E, Uint8Array.from([...bytes(sleeper), ...bytes(steel)]), E.aalloc), cliffs ? 1 : 0); this.lin = E.chLining(this.p) >>> 0; }
  // what a call left done: its records on to the renderer, the skirts it wants, the shaders' copy of what is covered
  after(sent) {
    const E = this.E; if (sent) { this.K.pen.send(); E.chSent(); } this.wanted(E.chWants(this.p), this.sk.version);
  }
  wanted(n, ver) {
    const E = this.E; if (n) { const T = WorldK.of(this.w).heights(new Float64Array(E.memory.buffer, E.chAt(this.p) >>> 0, n * 2).slice(), TODAY); E.areset(); E.chTold(this.p, putIn(E, T, E.aalloc)); }
    if (ver !== this.ver) { this.ver = ver; this.moved(); }
  }
  // a chunk's block at a level (B: an ArrayBuffer, its walls and railways last: those aren't kept with it)
  put(k, lv, B, cliff) { const E = this.E, n = kept(B), p = E.halloc(n) >>> 0; new Uint8Array(E.memory.buffer, p, n).set(new Uint8Array(B, 0, n)); E.chPut(this.p, k, lv, p, cliff ? 1 : 0); }
  // a fine block's walls and railways, a bridge's piers down to the ground as it is now, the layout's own with it
  works(k, B, walls) {
    const E = this.E, a = kept(B), n = B.byteLength - a, [at, np] = new Int32Array(B, PIERS * 8, 2); if (n <= 0) return; const P = np ? new Float64Array(B, at, np) : [], g = Float64Array.from({ length: np / 6 }, (_, i) => this.w.sampleGrid(P[i * 6], P[i * 6 + 1]));
    E.areset(); const t = putIn(E, new Uint8Array(B, a, n), E.aalloc), q = np ? putIn(E, g, E.aalloc) : 0; E.chWorks(this.p, k, t, q, walls ? 1 : 0);
  }
  // drawn at a level, or at another (0: none) where that isn't in (hold: its first drawing not before all of it can be seen); the level it is drawn at then
  show(k, lv, other, hold, fade) { this.after(this.E.chShow(this.p, k, lv, other, hold ? 1 : 0, fade ? 1 : 0)); return this.E.chShown(this.p, k); }
  drop(k) { this.after(this.E.chDrop(this.p, k)); }
  // what is to be laid together again: the next square that may be (-1: none), and it done; the skirts
  get busy() { return this.E.chBusy(this.p); }
  due(now) { return this.E.chDue(this.p, now); }
  join(square, now) { this.after(this.E.chJoin(this.p, square, now)); }
  hemsDue(now) { return !!this.E.chHemsDue(this.p, now); }
  hems(now) { this.after(this.E.chHems(this.p, now)); }
  // the drawing (K: landK.js), all that is drawn already with it at once; inFlight(): the flight is shown, its loading screen gone
  meet(K, inFlight) { this.leave(this.K); if (!this.p) return; this.K = K; this.inFlight = inFlight; this.E.chMeet(this.p, K.p); this.line = show().line(DRAWN.chunks, this.E, this.p, K.pen, K.pen.ctx.def); this.line.done = (out) => this.wanted(out[0], out[1]); for (let i = 0; i >= 0;) { i = this.E.chCatch(this.p, i); this.after(true); } }
  leave(K) { if (!K || this.K !== K) return; this.K = null; this.line?.end(); this.line = null; this.inFlight = () => false; if (this.p) { this.E.chLeave(this.p); this.after(false); } }
  frame(on, paving) { const K = this.K; if (!K || !this.p) return; K.frame(on, paving, this.line); }
  get drawn() { return this.p ? this.E.chCount(this.p) : 0; }
  get lining() { return this.p ? this.lin : 0; } // (made by open)
  free() { if (this.p) this.E.chFree(this.p); this.p = 0; }
}
const kept = (B) => Math.min(B.byteLength, new Int32Array(B, new Int32Array(B, 0, 1)[0], 1)[0]);
