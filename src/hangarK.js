// The hangar's own work, the page's side of kern/hangar.h: the camera, the pointer, what's being put on, the marks, when to build and when to draw.
// What the player does goes in; what there is to show is read out of it (at, one, v3...), and what the page must do comes back as bits (DRAW...).
import { put } from './worksK.js';

export const DOWN = 0, MOVE = 1, UP = 2, LOST = 3; // (what a pointer did)
export const DRAW = 1, RAY = 2, CATCH = 4, PLACE = 8, MISS = 16, CHOSE = 32, WHOLE = 64, FOOT = 128; // (what comes back)
export const QUICK = 1, LIT = 2, REFIT = 4; // (how to build)
const IN = ['on', 'holding', 'dots', 'flies', 'posed'], OUT = { at: 3, q: 4, near: 1, aspect: 1, mid: 3, minD: 1, maxD: 1, core: 3, R: 1, y: 1, up: 1, ray: 3, along: 3, chosen: 1, ghost: 1, gAt: 3, gQ: 4, flip: 1, clear: 1, box: 1, bMid: 3, bSize: 3,
  dots: 1, com: 3, col: 3, push: 4, lifts: 1, pushes: 1, length: 1, foot: 6, stands: 1, pitch: 1, yaw: 1, roll: 1, flaps: 1, turns: 1 }; // (kern/hangar.h In, Out)
const FROM = {}; let nOut = 0; for (const k in OUT) { FROM[k] = nOut; nOut += OUT[k]; } const TO = Object.fromEntries(IN.map((k, i) => [k, i])), NONE = [1, 1, 1, 0, 0, 0], box6 = (b) => (b ? [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z] : NONE);

export class HangarK {
  constructor(bench) { this.bench = bench; const E = this.E; this.mem = E.memory; this.p = E.hgNew() >>> 0; if (E.hgSizes(0) !== IN.length || E.hgSizes(1) !== nOut) throw new Error('kern/hangar.h and hangarK.js differ'); this.i = E.hgAt(this.p, 0) >>> 0; this.o = E.hgAt(this.p, 1) >>> 0; }
  get E() { return this.bench.mod(); }
  look() { /* (reading is no call into the module) */ const b = this.mem.buffer; if (b !== this.b) { this.b = b; this.I = new Float64Array(b, this.i, IN.length); this.O = new Float64Array(b, this.o, nOut); } return this; }
  tell(k, v) { this.look().I[TO[k]] = +v; }
  one(k) { return this.look().O[FROM[k]]; }
  all(k) { const a = FROM[k]; return this.look().O.subarray(a, a + OUT[k]); } // (not to be held on to)
  to(k, v) { return v.fromArray(this.look().O, FROM[k]); } // (into a Vector3 or a Quaternion)

  open(on) { this.E.hgOpen(this.p, on ? 1 : 0); }
  aspect(a) { this.E.hgAspect(this.p, a); }
  // what a pointer did at x, y of a canvas w x h; button: -1 a finger; other: a key held that swaps left and right
  point(what, id, x, y, w, h, button, other, now) { return this.E.hgPoint(this.p, what, id, x, y, w, h, button, other ? 1 : 0, now); }
  // what the ray asked about met: { point, normal, part }, or null
  met(h) { return h ? this.E.hgMet(this.p, 1, h.part, h.point.x, h.point.y, h.point.z, h.normal.x, h.normal.y, h.normal.z) : this.E.hgMet(this.p, 0, -1, 0, 0, 0, 0, 0, 0); }
  wheel(d) { return this.E.hgWheel(this.p, d) !== 0; }
  key(bit, down) { this.E.hgKey(this.p, bit, down ? 1 : 0); }
  loose() { this.E.hgLoose(this.p); }
  play() { this.E.hgPlay(this.p); }
  put(id) { this.E.hgPut(this.p, id); }
  nudge(move, axis, dir, first, held, ticks) { this.E.hgNudge(this.p, move ? 1 : 0, axis, dir, first ? 1 : 0, held, ticks); }
  // the chosen part's place and turn (degrees), as shown
  read() { const E = this.E; return [...new Float64Array(E.memory.buffer, E.hgRead(this.p) >>> 0, 6)]; }
  build(full, drag, tap, now) { return this.E.hgBuild(this.p, full ? 1 : 0, drag ? 1 : 0, tap ? 1 : 0, now); }
  later(at) { this.E.hgLater(this.p, at); }
  built(own, all, stand, y, up) { const E = this.E; return E.hgBuilt(this.p, put(E, Float64Array.from([...box6(own), ...box6(all), ...box6(stand)])), y ?? NaN, up ? 1 : 0); }
  last(now) { this.E.hgLast(this.p, now); }
  shifted(now) { this.E.hgShifted(this.p, now); }
  box(b) { const E = this.E; E.hgBox(this.p, put(E, Float64Array.from(box6(b)))); }
  show(b) { const E = this.E; E.hgShow(this.p, put(E, Float64Array.from(box6(b)))); }
  from(at, mid) { const E = this.E; E.hgFrom(this.p, put(E, Float64Array.from([...at, ...mid]))); }
  step(dt, now) { return this.E.hgStep(this.p, dt, now); }
}
