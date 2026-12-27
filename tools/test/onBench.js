// The workbench by hand, for tests: a design on the bench (kern/bench.h), each edit made straight to it, with no session, camera or vehicle round it. The game's own is the hangar's session (kern/yard.h).
import * as THREE from 'three';
import { mod, put, partsIn, partsOut, lookOut } from '../../src/bench.js';
import { number } from '../../src/benchWords.js';
const nums = (E, p, n) => new Float64Array(E.memory.buffer, p >>> 0, n), ints = (E, p, n) => new Int32Array(E.memory.buffer, p >>> 0, n);

export class Bench {
  constructor() { this.design = { name: 'My Vehicle', parts: [] }; this.on = false; this.back = this.fwd = this.ver = 0; this._sel = -1; this._sym = 2; }
  // (begun when it's first asked for anything: the page makes its hangar before there's a memory for the module to live in, main.js boot)
  mod() { if (!this.on) { this.on = true; mod().benchNew(); this.load(this.design); } return mod(); }
  // its design read again, once something was done to it
  read() { const E = this.mod(), [p, n, sel, sym, back, fwd, ver] = ints(E, E.benchState(), 7); this.back = back; this.fwd = fwd; this.ver = ver; this._sel = sel; this._sym = sym; this.design.parts = partsOut(E, p, n); return true; }
  load(design) { this.design = design; const E = this.mod(); E.benchLoad(partsIn(E, design.parts), design.parts.length, design.vertical ? 1 : 0); this.read(); }
  get sel() { return this._sel; }
  set sel(i) { this.mod().benchChoose((this._sel = i ?? -1)); }
  chose(i) { this._sel = i; } // (it was chosen in there: kern/hangar.h)
  get sym() { return this._sym; }
  set sym(n) { this.mod().benchSym((this._sym = n)); }
  // fn(E, put) -> whether it did anything
  do(fn) { const E = this.mod(); return fn(E, (A) => put(E, A)) ? this.read() : false; }
  undo() { return this.do((E) => E.benchBack(0)); }
  redo() { return this.do((E) => E.benchBack(1)); }
  stats() { const E = this.mod(); return lookOut(E, E.benchNow()); }
  // the symmetric set part i is in: { sym: 2 mirrored, 3 or 4 round the long axis; copies: which parts }
  set(i) { const E = this.mod(), [sym, n, ...j] = ints(E, E.benchSet(i), 5); return { sym, copies: j.slice(0, n) }; }
  angles() { const E = this.mod(); return [...nums(E, E.benchAngles(), 3)]; }
  allows(n) { return this.mod().benchAllows(n) !== 0; }
  move(pos, first) { return this.do((E, P) => E.benchMove(P(pos), first)); }
  turn(quat, first) { return this.do((E, P) => E.benchTurn(P(quat), first)); }
  spin(quat, axis, deg, stood, first) { return this.do((E, P) => E.benchSpin(P(quat), axis, deg, P(stood), first)); }
  tune(burn, v, stock, first) { return this.do((E) => E.benchTune(burn, v, stock, first)); }
  size(axes, v, first) { return this.do((E) => E.benchSize(axes.reduce((m, k) => m | (1 << k), 0), v, first)); }
  flip() { return this.do((E) => E.benchFlip()); }
  paint(c) { return this.do((E) => E.benchPaint(c)); }
  align(axis, all, stood) { return this.do((E, P) => E.benchAlign(axis, all, P(stood))); }
  cut() { return this.do((E) => E.benchCut()); }
  clear() { return this.do((E) => { E.benchClear(); return 1; }); }
  // at: { p, n, part } (the design's space), or null: the first part
  place(id, at) { return this.do((E, P) => E.benchPlace(number(id), at ? P(at.p.toArray()) : 0, at ? P(at.n.toArray()) : 0, at ? at.part : -1)); }
  apply(n) { const did = this.do((E) => E.benchApply(n)); this.read(); return did; }
  // the vehicle was built as the design is now; and what's moved since: [[part, how it moved (a Matrix4)]], or null when more than that changed
  built() { this.mod().benchBuilt(); }
  moved(one = -1) { const E = this.mod(), p = E.benchMoved(one) >>> 0; if (!p) return null; const n = nums(E, p, 1)[0], D = nums(E, p + 8, n * 13); return Array.from({ length: n }, (_, i) => { const m = D.subarray(i * 13 + 1, i * 13 + 13); return [D[i * 13], new THREE.Matrix4().set(...m, 0, 0, 0, 1)]; }); }
  // the control check (kern/bench.h check)
  aim(again) { this.mod().checkAim(again); }
  play() { this.mod().checkPlay(); }
  key(flaps) { this.mod().checkKey(flaps); }
  step(dt, held) { const E = this.mod(), p = E.checkStep(dt, held) >>> 0, [moving, pitch, yaw, roll, flaps, n] = nums(E, p, 6); return { moving: moving !== 0, pitch, yaw, roll, flaps, deltas: nums(E, p + 48, n) }; }
}
