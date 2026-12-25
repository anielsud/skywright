// A struct of the game module's that lasts (kern/heard.h, missions.h, cockpit.h): room for it, a view of its numbers, and the way over into
// the World's new module when that one's made again (worldK.js of). It's made of plain numbers; what it points at is put back by moved.
// Given back by end(), or once nothing holds it.
import { WorldK } from './worldK.js';

const left = new FinalizationRegistry(({ E, p }) => { if (p) E.hfree(p); });
// p, on E's heap, is given back once nothing holds `it`
export const owned = (it, E, p) => { left.register(it, { E, p }); return p; };

export class KeptK {
  // K: a World's (WorldK) or noWorld()'s; n: how many bytes; moved(K): it lies in another module now
  constructor(K, n, moved) { this.K = K; this.n = n; this.moved = moved; this.own = { E: K.E, p: 0 }; this.p = this.own.p = K.E.blank(n) >>> 0; left.register(this, this.own); }
  get E() { return this.K.E; }
  // in the module that has this World's ground now
  in(world) {
    const K = WorldK.of(world); if (K === this.K) return this; const was = this.E, b = new Uint8Array(was.memory.buffer, this.p, this.n).slice(), p = this.p;
    this.K = K; this.own.E = K.E; this.p = this.own.p = K.E.blank(this.n) >>> 0; new Uint8Array(K.E.memory.buffer, this.p, this.n).set(b); was.hfree(p); this.moved?.(K); return this;
  }
  // its first n numbers, as they are now (a view: not to be held over a call)
  view(n) { const b = this.E.memory.buffer; if (b !== this.b || this.at !== this.p || this.v.length !== n) { this.b = b; this.at = this.p; this.v = new Float64Array(b, this.p, n); } return this.v; }
  end() { if (this.p) this.E.hfree(this.p); this.p = this.own.p = 0; }
}
