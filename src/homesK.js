// The towns' houses as they are drawn (kern/homes.h; the layer gfx/layers/towns.js): a chunk's pieces handed over where they were packed
// (villageK.js), in the same module.
import { Lasting } from './lastingK.js';
const TIERS = ['low', 'medium', 'high', 'ultra'], N = 18;
export class HomesK extends Lasting {
  constructor(E, tier) { super('homes'); this.E = E; this.p = E.hmNew(Math.max(0, TIERS.indexOf(tier))) >>> 0; this.t = E.halloc(N * 8) >>> 0; }
  end() { this.E.hmFree(this.p); this.E.hfree(this.t); }
  left(over) { this.E.hmLeave(this.p, over); }
  casts(on) { this.E.hmCast(this.p, on ? 1 : 0); }
  pic(k, id) { this.E.hmPic(this.p, k, id); }
  chunk() { return this.E.hmChunk(this.p); }
  take(c, piece) { this.E.hmTake(this.p, c, piece); }
  // a chunk all in: { x, z: its middle, r: round it }, null: nothing in it
  done(c) { const { E, p } = this; return E.hmDone(p, c) ? { x: E.hmGet(p, 0, c), z: E.hmGet(p, 1, c), r: E.hmGet(p, 2, c) } : null; }
  flag(c, first, n, val) { if (this.live) this.E.hmFlag(this.p, c, first, n, val); }
  shift(c, first, n, dy) { if (this.live) this.E.hmShift(this.p, c, first, n, dy); }
  // a drawn frame of it asked for; or only what streams, now
  frame(numbers, drawn) { if (drawn) { this.line.v.set(numbers); this.line.go(true); return; } new Float64Array(this.E.memory.buffer, this.t, N).set(numbers); this.E.hmFrame(this.p, this.t, 0); this.pen.send(); }
  get stats() { const g = (q) => this.E.hmGet(this.p, q, 0); return { uploads: g(3), uploadBytes: g(4), ranges: g(5), rangeBytes: g(6) }; }
}
