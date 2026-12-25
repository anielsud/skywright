// A mapped place's railways and river as they are drawn, the page's side of kern/tracks.h (the layers: gfx/layers/towns.js): a square's meshes handed over as its worker has made them
// (realBuildings.js buildRails), into the World's module.
import * as THREE from 'three';
import { Lasting } from './lastingK.js';
import { put } from './worksK.js';
import { noWorld } from './worldK.js';
import { floatsOf } from './threeFast.js';
import { Pen } from './gfx/pen.js';
import { show, DRAWN } from './showK.js';

// how far the steel rails (14 cm wide: under a pixel beyond this) and the ballast bed (3.6 m) are drawn
const STEEL_D = { low: 600, medium: 900, high: 1500, ultra: 1500 }, BED_D = { low: 4000, medium: 6000, high: 10000, ultra: 12000 }, KIND = { steel: 1, coarse: 2 };
const look = (hex, metal, rough) => [...new THREE.Color(hex).toArray(), metal, rough];
export class TracksK extends Lasting {
  constructor(E, tier, view) { super('tracks'); this.E = E; E.areset(); this.p = E.tracksNew(STEEL_D[tier] ?? 900, Math.min(view, BED_D[tier] ?? 6000), put(E, Float32Array.from([...look(0x4e463e, 0, 1), ...look(0x8b9097, 0.8, 0.4)]))) >>> 0; this.count = 0; this.t = E.halloc(7 * 8) >>> 0; this.bits = E.halloc(64) >>> 0; }
  end() { this.E.tracksFree(this.p); this.E.hfree(this.t); this.E.hfree(this.bits); }
  left(over) { this.E.tracksLeave(this.p, over); }
  // g: a mesh as roadJobs.js hands it over: { key, attrs: [[name, numbers, a vertex]], index, box }
  take(g) { if (!this.live) return; const { E } = this, A = Object.fromEntries(g.attrs), I = g.index; E.areset(); E.tracksTake(this.p, KIND[g.key] || 0, put(E, Int32Array.of(A.position.length / 3, I.length, I.BYTES_PER_ELEMENT)), put(E, A.position), put(E, A.normal), put(E, I), put(E, Float64Array.from(g.box))); this.count++; }
  // LY: the layout (layout/runtime.js), its window of chunks drawn; or nothing; drawn: asked for with the rest of the frame, or only what streams, now
  frame(x, z, on, LY, drawn) {
    const { E, t } = this, U = LY?.U, B = U ? U.layBits.value : null, w = U?.layWin.value, D = drawn ? this.line.v : new Float64Array(E.memory.buffer, t, 7); if (B) new Uint32Array(E.memory.buffer, this.bits, 16).set(B); D[0] = x; D[1] = z; D[2] = on ? 1 : 0; if (w) { D[3] = w.x; D[4] = w.y; D[5] = w.z; D[6] = w.w; }
    if (drawn) { D[7] = this.bits; D[8] = B ? B.length : 0; D[9] = LY?.ck ? LY.sk.p : 0; D[10] = LY?.ck ? LY.ck.ver : 0; /* (kern/show.h newer) */ this.line.go(on); } else { E.penBegin(this.p); E.tracksFrame(this.p, t, this.bits, B ? B.length : 0, 0); this.pen.send(); }
  }
}
// o: its ribbon, a mesh of three's; tex, how: its ripples' picture (drawn upright: v is turned)
export class RiverK {
  constructor(ctx, M, o, tex, how) {
    const E = (this.E = noWorld().E), g = o.geometry, A = g.attributes, m = o.material, n = A.position.count, I = n > 65535 ? Uint32Array.from(g.index.array) : Uint16Array.from(g.index.array), c = m.color; this.o = o; this.p = E.riverNew() >>> 0; this.pen = new Pen(ctx, E, this.p); this.pen.mats(M); g.boundingBox || g.computeBoundingBox(); const b = g.boundingBox; o.updateMatrixWorld();
    E.penBegin(this.p); E.riverMake(this.p, put(E, Int32Array.of(n, I.length, I.BYTES_PER_ELEMENT)), put(E, floatsOf(A.position, 3)), put(E, floatsOf(A.normal, 3)), put(E, floatsOf(A.uv, 2)), put(E, I), put(E, Float32Array.of(b.min.x - 1, b.min.y - 1, b.min.z - 1, b.max.x + 1, b.max.y + 1, b.max.z + 1)), put(E, Float32Array.from(o.matrixWorld.elements)), put(E, Float32Array.of(c.r, c.g, c.b, m.metalness ?? 0, m.roughness ?? 1)), tex, how); this.pen.send(); E.atrim(); this.line = show().line(DRAWN.river, E, this.p, this.pen, ctx.def);
  }
  frame(on) { const d = this.line.v, t = this.o.material.normalMap; d[0] = t.repeat.x; d[1] = -t.repeat.y; d[2] = t.offset.x; d[3] = -t.offset.y; this.line.go(on && this.o.visible !== false); }
  end() { if (this.p) { this.line.end(); this.E.riverFree(this.p); } this.p = 0; }
}
