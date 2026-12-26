// The towns' houses as they are drawn (kern/homes.h; the layer gfx/layers/towns.js): a chunk's pieces taken where they were packed (kern/placeTowns.h).
import { Lasting } from './lastingK.js';
export class HomesK extends Lasting {
  // those the World's towns are drawn by (kern/placeTowns.h)
  static at(E, p) { const H = new HomesK(); H.E = E; H.p = p; return H; }
  end() { this.E.hmFree(this.p); }
  left() { this.E.hmLeave(this.p, 1); }
  get stats() { const g = (q) => this.E.hmGet(this.p, q, 0); return { uploads: g(3), uploadBytes: g(4), ranges: g(5), rangeBytes: g(6) }; }
}
