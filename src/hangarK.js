// The hangar's session (kern/yard.h, border/hangar.h) for what of the game is still JavaScript: the vehicle built and drawn (hangar.js). What there is to show is read out of it (one, all, to), its frame is
// stepped, which vehicle was built is told it. The same session the page works through the link (yard.js); do(): the tools' way to do as the page does (window.__sky.hangar).
import { mod, partsOut, lookOut } from './bench.js';
import { put } from './worksK.js';

export const BUILD = 0, MOVE = 1; // (kern/yard.h Ask)
export const DRAW = 1, WHOLE = 64, FOOT = 128, QUICK = 1, LIT = 2, REFIT = 4; // (kern/hangar.h: what comes of a frame, of its being built; how to build)
const IN = ['on', 'holding', 'dots', 'flies', 'posed'], OUT = { at: 3, q: 4, near: 1, aspect: 1, mid: 3, minD: 1, maxD: 1, core: 3, R: 1, y: 1, up: 1, ray: 3, along: 3, chosen: 1, ghost: 1, gAt: 3, gQ: 4, flip: 1, clear: 1, box: 1, bMid: 3, bSize: 3,
  dots: 1, com: 3, col: 3, push: 4, lifts: 1, pushes: 1, length: 1, foot: 6, stands: 1, pitch: 1, yaw: 1, roll: 1, flaps: 1, turns: 1, placing: 1 }; // (kern/hangar.h In, Out)
export const FROM = {}; export let nOut = 0; for (const k in OUT) { FROM[k] = nOut; nOut += OUT[k]; } const TO = Object.fromEntries(IN.map((k, i) => [k, i])), enc = new TextEncoder(), dec = new TextDecoder();
// a vehicle's people (built.js): their figures, whose part each is of, where each is in it (kern/yard.h Body)
const crewOf = (B) => { const L = B.crew.filter((c) => c.root.visible); return [Float64Array.from(L.flatMap((c) => [c.who.p, c.part, ...c.root.matrix.elements])), L.length]; };

export class HangarK {
  // way: the link's (link.js), once it's open
  constructor(way) {
    const E = (this.E = way.E); mod(); /* (what each part is, first) */ this.line = way.p; this.mem = E.memory; this.p = E.hgOf(this.line) >>> 0; if (E.hgSizes(0) !== IN.length || E.hgSizes(1) !== nOut) throw new Error('kern/hangar.h and hangarK.js differ');
    this.i = E.hgAt(this.p, 0) >>> 0; this.o = E.hgAt(this.p, 1) >>> 0; this.does = new Map(this.text(E.hgNames() >>> 0).trim().split('|')[4].trim().split(' ').map((k, i) => [k, i + 1]));
  }
  look() { /* (reading is no call into the module) */ const b = this.mem.buffer; if (b !== this.b) { this.b = b; this.I = new Float64Array(b, this.i, IN.length); this.O = new Float64Array(b, this.o, nOut); } return this; }
  text(p) { const b = new Uint8Array(this.mem.buffer); let q = p; while (b[q]) q++; return dec.decode(b.slice(p, q)); }
  tell(k, v) { this.look().I[TO[k]] = +v; }
  told(k) { return this.look().I[TO[k]]; }
  one(k) { return this.look().O[FROM[k]]; }
  all(k) { const a = FROM[k]; return this.look().O.subarray(a, a + OUT[k]); } // (not to be held on to)
  to(k, v) { return v.fromArray(this.look().O, FROM[k]); } // (into a Vector3 or a Quaternion)

  // the session: { parts: how many, sel, sym, back, fwd, ver, loads, names, placing }; its design (a new object); what it amounts to
  state() { const [at, parts, sel, sym, back, fwd, ver, loads, names, placing, words, name] = new Int32Array(this.mem.buffer, this.E.hgState(this.p) >>> 0, 12); return { at, parts, sel, sym, back, fwd, ver, loads, names, placing, words, name }; }
  design(S = this.state()) { const d = S.words ? JSON.parse(this.text(S.words >>> 0) || '{}') : { name: 'My Vehicle', parts: [] }; if (S.names) d.name = this.text(S.name >>> 0); d.parts = partsOut(this.E, S.at, S.parts); return d; }
  stats() { const E = mod(); return lookOut(E, E.benchNow()); }
  // what the page does, by its name (border/hangar.h)
  do(what, nums = [], text = '') {
    const E = this.E, n = this.does.get(what), t = enc.encode(text), p = E.halloc(nums.length * 8 + t.length + 8) >>> 0; if (!n) throw new Error(`the hangar has no ${what}`);
    new Float64Array(this.mem.buffer, p, nums.length).set(nums); const q = p + nums.length * 8; new Uint8Array(this.mem.buffer, q, t.length).set(t); try { E.hgDo(this.line, n, p, nums.length, q, t.length); } finally { E.hfree(p); }
  }
  open(on) { this.E.hgOpen(this.p, on ? 1 : 0); }
  aspect(a) { this.E.hgAspect(this.p, a); }
  hour() { return this.E.hgWhen(this.p); }
  // it was built (B: built.js), and is on a stand with this box, or none: how it stands is worked out there
  is(B, stand) { const E = this.E, [C, n] = crewOf(B), c = put(E, C); return E.hgIs(this.p, B.shop.E.nth, B.V, c, n, stand ? put(E, Float64Array.of(...stand.min.toArray(), ...stand.max.toArray())) : 0); }
  people(B) { const E = this.E, [C, n] = crewOf(B); E.hgPeople(this.p, put(E, C), n); }
  later(at) { this.E.hgLater(this.p, at); }
  last(now) { this.E.hgLast(this.p, now); }
  from(at, mid) { const E = this.E; E.hgFrom(this.p, put(E, Float64Array.from([...at, ...mid]))); }
  step(dt) { return this.E.hgStep(this.line, dt); }
  // B, on the bench, a frame on: the control check's surfaces, its people's hands (kern/parked.h)
  park(B, dt) { const S = B.vessel; B.root.updateMatrixWorld(true); S.root(B.root.matrixWorld); this.E.areset(); this.E.parkStep(this.p, S.p, B.aboard?.p || 0, dt || 0); B.follow(); }
}
