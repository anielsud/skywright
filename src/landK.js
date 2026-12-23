// The ground's drawing, the page's side of kern/land.h: the pieces a ground layer has in the render core, in sets; which program
// each needs where it is, what is shown, and when a set is ready to take the place of what was drawn there. The meshes and
// materials are the layers' (src/gfx/layers/layout.js, tiles.js, terrain.js).
import { noWorld } from './worldK.js';

export const FINE_SET = 0, BLOCK_SET = 1, OTHER_SET = 2;
const num = (v, d = 0) => v?.value ?? d;
export class LandK {
  // sk: the streaming whose chunks these are (streamK.js), or none
  constructor(sk = null) { const E = (this.E = noWorld().E); this.p = E.laNew(sk?.p || 0) >>> 0; this.t = E.halloc(24) >>> 0; }
  box(b) { new Float32Array(this.E.memory.buffer, this.t, 6).set(b); return this.t; }
  // tubes: the tunnels' mouths near (shaders.js TUBES); Us: each place's uniforms (up to 8), in the order of the places' numbers. The pieces that need another program now
  look(tubes, Us) {
    const E = this.E, b = tubes.tubeBox.value, y = tubes.tubeY.value, F = (at, n) => new Float64Array(E.memory.buffer, at >>> 0, n);
    F(E.laMouths(this.p), 7).set([tubes.tubeN.value, b.x, b.y, b.z, b.w, y.x, y.y]);
    const P = F(E.laPlaces(this.p), Us.length * 8); Us.forEach((U, i) => { const s = U && num(U.satHiR, null), c = U && num(U.coverR, null); P.set(U ? [num(U.rockK, null)?.w ?? 0, num(U.shadowOn), s?.x ?? 0, s?.y ?? 0, s?.z ?? 0, c?.x ?? 0, c?.y ?? 0, c?.z ?? 0] : [0, 0, 0, 0, 0, 0, 0, 0], i * 8); });
    E.laLook(this.p); return this.list(3);
  }
  list(q) { const n = this.E.laCount(this.p, q); return n ? Array.from(new Int32Array(this.E.memory.buffer, this.E.laList(this.p, q) >>> 0, n)) : NONE; }
  // what a piece's program waits on (its textures in): a number; on: they are
  slot(on = false) { const k = this.E.laSlot(this.p); if (on) this.E.laOk(this.p, k, 1); return k; }
  ok(k, on) { this.E.laOk(this.p, k, on ? 1 : 0); }
  set(kind, k = 0) { return this.E.laSet(this.p, kind, k); }
  // a tile's square: hidden while the chunks drawn cover it
  square(st, x0, z0, x1, z1) { this.E.laBox(this.p, st, x0, z0, x1, z1); }
  chunks(st, L) { const E = this.E, a = E.halloc(L.length * 4 + 4) >>> 0; new Int32Array(E.memory.buffer, a, L.length).set(L); E.laChunks(this.p, st, a, L.length); E.hfree(a); }
  add(st, draw, slot, place, box) { return this.E.laAdd(this.p, st, draw, slot, place, box ? this.box(box) : this.box(ZERO)); }
  draws(i, draw) { this.E.laId(this.p, i, draw); } // (its drawable, made once its program is known)
  hide(st, on) { this.E.laHide(this.p, st, on ? 1 : 0); }
  on(i, slot) { this.E.laOn(this.p, i, slot); }
  need(i) { return this.E.laNeed(this.p, i); }
  move(i, box) { return !!this.E.laMove(this.p, i, this.box(box)); }
  // a frame: what to show and hide sent; true: something to do after it (list 1: chunks whose first drawing is in, 2: sets that go)
  step(on, g) {
    const E = this.E, n = E.laStep(this.p, on ? 1 : 0); if (n) g.visibilityRaw(new Uint32Array(E.memory.buffer, E.laList(this.p, 0) >>> 0, n)); return E.laCount(this.p, 1) + E.laCount(this.p, 2) > 0;
  }
  // drawn till what takes its place is ready: a fine chunk drawn coarse now, a block merged again
  leave(st, on = true) { this.E.laLeave(this.p, st, on ? 1 : 0); }
  retire(st) { this.E.laRetire(this.p, st); }
  ready(st) { return !!this.E.laReady(this.p, st); }
  // a chunk drawn first: told of (list 1) once what is drawn there is ready
  hold(k) { this.E.laHold(this.p, k); }
  drop(k) { this.E.laDrop(this.p, k); }
  gone(st) { this.E.laGone(this.p, st); }
  free() { if (!this.p) return; this.E.laFree(this.p); this.E.hfree(this.t); this.p = 0; }
}
const NONE = [], ZERO = [0, 0, 0, 0, 0, 0];
