// The wind tunnel as it runs, the page's side of kern/tunnelRun.h: its numbers where they lie (in, out, by their names there), its buttons, and a frame.
import * as FK from './flightK.js';
import { noWorld } from './worldK.js';
import { put } from './worksK.js';

export const OP = Object.fromEntries('SETUP CAMERA SLIDE ZERO FLAPS AIR MODE SWEEP CLEAR PIVOT NUDGE ROTATE PAN DOLLY RECORD SAY AGAIN'.split(' ').map((k, i) => [k, i])); // (its O_*)
export const AIR = ['sim', 'pilot', 'arcade'];
const left = new FinalizationRegistry(({ E, p }) => E.tunFree(p));
let AT = null, SIZE = 0; // (where each number is: its place and how many)
function names(E) {
  const b = new Uint8Array(E.memory.buffer), p = E.tunNames() >>> 0; let e = p; while (b[e]) e++; AT = {};
  for (const s of String.fromCharCode(...b.subarray(p, e)).trim().split(' ')) { const [k, n] = s.split(':'); AT[k] = [SIZE, n ? +n : 0]; SIZE += n ? +n : 1; }
}
// a plain object over some of the numbers: keys: { its name here: theirs }, kinds: how one reads and is written
function view(K, keys, kinds = {}) {
  const o = {};
  for (const [js, k] of Object.entries(keys)) { const [read, write] = kinds[js] || [(v) => v, (v) => v]; Object.defineProperty(o, js, { get: () => read(K.d[AT[k][0]]), set: (v) => { K.d[AT[k][0]] = write(v); }, enumerable: true }); }
  return o;
}
const same = (s) => Object.fromEntries(s.split(' ').map((k) => [k, k])), BOOL = [(v) => v !== 0, (v) => (v ? 1 : 0)];

export class TunnelK {
  constructor() {
    const E = (this.E = noWorld().E); this.p = E.tunNew() >>> 0; left.register(this, { E, p: this.p }); if (!AT) names(E);
    // the numbers by name (scalars), and the arrays
    const n = (this.n = {}); for (const [k, [at, len]] of Object.entries(AT)) Object.defineProperty(n, k, len ? { get: () => this.d.subarray(at, at + len) } : { get: () => this.d[at], set: (v) => { this.d[at] = v; } });
    this.st = view(this, same('V aoa beta elev ail rud flaps pivot mode air'), { pivot: BOOL, air: [(v) => AIR[v], (v) => AIR.indexOf(v)] });
    this.piv = view(this, same('th ps thd psd held'), { held: BOOL });
    this.perf = view(this, { ema: 'ema', slowT: 'slowT', fastT: 'fastT', frac: 'frac', frames: 'frames', msSum: 'msSum', worst: 'worst', n: 'timed' }); this.perf.cpu = 0;
  }
  get d() { const b = this.E.memory.buffer; return b === this.b ? this._d : ((this.b = b), (this._d = new Float64Array(b, this.E.tunNums(this.p) >>> 0, SIZE))); }
  do(op, a = 0, b = 0, c = 0) { this.E.tunDo(this.p, OP[op], a, b, c); }
  get movers() { return this.E.tunMovers(this.p) >>> 0; } // (what of the room moves: kern/shed.h RoomMoves)
  // over the border (way: the link's, link.js): it's open: text: its name and what the record of it says; a frame, and what the screen is told of it; a press by a tool's hand
  open(way, text, flaps, mass) { const { E } = this; E.areset(); const at = put(E, new TextEncoder().encode(`${text}\0`)); this.way = way; E.wnOpen(way.p, this.p, at, flaps ? 1 : 0, mass); }
  shut() { if (this.way) this.E.wnShut(this.way.p); this.way = null; }
  press(op, a = 0, b = 0, c = 0) { if (this.way) this.E.wnPress(this.way.p, this.p, OP[op], a, b, c); else this.do(op, a, b, c); }
  // a frame on the vehicle ac (its flaps and controls set), flow: the smoke's (0: none)
  frame(ac, flow, dt, now, budget) { FK.inTunnel(ac, this.st.flaps, (E, p, n) => (this.way ? E.wnFrame(this.way.p, this.p, p, n, flow, dt, now, budget) : E.tunFrame(this.p, p, n, flow, dt, now, budget))); }
  // parts of one, for what has no screen: what: 0 the analysis, 1 the sums dt s on, 2 the gauges, verdicts and tips
  part(ac, what, dt = 0, now = 0) { FK.inTunnel(ac, this.st.flaps, (E, p, n) => E.tunPart(this.p, p, n, what, dt, now)); }
  chart(mass, w, h) { const at = this.E.tunChart(this.p, mass, w, h) >>> 0, B = this.E.memory.buffer, n = new Float64Array(B, at, 15)[14]; return new Float64Array(B, at, 15 + n * 2); }
  curve() { return new Float64Array(this.E.memory.buffer, this.E.tunCurve(this.p) >>> 0, 91); } // (lift, kg, each half degree from -10; NaN: none)
  rake(flow) { const at = this.E.tunRake(flow) >>> 0, B = this.E.memory.buffer, n = new Float64Array(B, at, 1)[0]; return new Float64Array(B, at + 8, n * 5); }
  // ten numbers a lifting strip, as the last step left them (kern/flight.h aero's probe): the checks
  strips(n) { return new Float64Array(this.E.memory.buffer, this.E.tunStrips(this.p) >>> 0, n * 10); }
}
