// The towns' houses as they are drawn (kern/homes.h; the layer gfx/layers/towns.js): a chunk's pieces handed over where they were packed
// (villageK.js), in the same module.
import { Lasting } from './lastingK.js';
const TIERS = ['low', 'medium', 'high', 'ultra'];
export class HomesK extends Lasting {
  constructor(E, tier) { super(); this.E = E; this.p = E.hmNew(Math.max(0, TIERS.indexOf(tier))) >>> 0; }
  end() { this.E.hmFree(this.p); }
  left() { this.E.hmLeave(this.p, 1); }
  chunk(block) { return this.E.hmChunk(this.p, block); } // (block: the village's number for it)
  take(c, piece) { this.E.hmTake(this.p, c, piece); }
  // a chunk all in: { x, z: its middle, r: round it }, null: nothing in it
  done(c) { const { E, p } = this; return E.hmDone(p, c) ? { x: E.hmGet(p, 0, c), z: E.hmGet(p, 1, c), r: E.hmGet(p, 2, c) } : null; }
  flag(c, first, n, val) { if (this.live) this.E.hmFlag(this.p, c, first, n, val); }
  shift(c, first, n, dy) { if (this.live) this.E.hmShift(this.p, c, first, n, dy); }
  get stats() { const g = (q) => this.E.hmGet(this.p, q, 0); return { uploads: g(3), uploadBytes: g(4), ranges: g(5), rangeBytes: g(6) }; }
}
