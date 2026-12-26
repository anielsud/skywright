// The ground round the camera (kern/closeup.h): the patch, the baked grid itself, and inside it the detail, the ground physics stands on every few
// metres. They are worked out and kept in the World's module; the layer that draws them (gfx/layers/terrain.js) is told where.
import { WorldK, noWorld } from './worldK.js';
import { outOf } from './kernMod.js';

// how big they are at a quality: [the patch's cells a side, [the detail's, how far apart its points are]]
export function closeSize(tier) { const E = noWorld().E, [P, D, DS] = new Float64Array(E.memory.buffer, E.cuSize(['low', 'medium', 'high', 'ultra'].indexOf(tier)) >>> 0, 3); return [P, [D, DS]]; }

// one of the two squares: shown (the camera is where it's wanted), covered (all of it lies under the layout's own ground: runtime.js coverRect)
class Square {
  constructor(of, q) { this.of = of; this.q = q; this.covered = false; }
  get shown() { return this.of.ints[this.q] !== 0; }
  get ver() { return this.of.ints[2 + this.q]; } // (counts up as it's put somewhere else)
  // its corner and its far corner: x0, z0, x1, z1
  get box() { return this.of.nums.slice(8 + this.q * 4, 12 + this.q * 4); }
  many(what) { return this.of.E.cuMany(this.of.p, this.q, what); }
  // its arrays as they lie: 0 where its points are, 1 which way they face (the patch: none, its material's own map says), 2 its triangles
  array(what) { const E = this.of.E, at = E.cuAt(this.of.p, this.q, what) >>> 0; return at ? new (what < 2 ? Float32Array : this.many(2) ? Uint32Array : Uint16Array)(E.memory.buffer, at, what < 2 ? this.many(0) * 3 : this.many(1)) : null; }
}

export class CloseUpK {
  // size: the patch's cells a side, the detail's, and how far apart its points are; none: the World's own, made with its build (kern/placeStand.h); under, inner: what the core's and the patch's materials leave out
  constructor(w, size, under, inner) { this.w = w; const B = w.building; this.own = size ? 0 : B.is._close; this.size = size || [...B.view(Int32Array, this.own + 148, 2), B.view(Float64Array, this.own + 160, 1)[0]]; this.skips = [under, inner]; this.patch = new Square(this, 0); this.detail = new Square(this, 1); this.K = null; }
  get E() { return this.K.E; }
  // in the module that has this World's ground now
  open() { const K = WorldK.of(this.w); if (K === this.K) return; this.K = K; this.p = this.own && K.E === this.w.building.E ? this.own : K.E.cuNew(...this.size, this.w.loc.city ? 1 : 0) >>> 0; }
  get view() { const b = this.E.memory.buffer; if (b !== this.b) { this.b = b; this._n = new Float64Array(b, this.p, 16); this._i = new Int32Array(b, this.p + 128, 5); } return this; }
  get nums() { return this.view._n; }
  get ints() { return this.view._i; }
  get worked() { return this.ints[4]; } // (how many heights the last move of the detail had to work out)
  update(c) { this.open(); this.E.cuStep(this.p, c.x, c.y, c.z); const n = this.nums; this.skips.forEach((s, q) => s.set(n[q * 4], n[q * 4 + 1], n[q * 4 + 2], n[q * 4 + 3])); }
  // its lattice's own points from I0, J0 on, m a side, DS apart: each one's height before the roads' rule; on: which a road's meshes cover (the checks)
  raw(DS, I0, J0, m, on) { this.open(); const E = this.E; E.areset(); const h = E.aalloc(m * m * 4) >>> 0, o = E.aalloc(m * m) >>> 0; E.cuRaw(this.p, DS, I0, J0, m, h, o); on.set(new Uint8Array(E.memory.buffer, o, m * m)); return outOf(E, Float32Array, h, m * m); }
  // put again from nothing where the camera is next (tools and tests)
  forget() { this.open(); this.E.cuForget(this.p); }
}
