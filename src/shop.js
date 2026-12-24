// A vehicle built in compiled code (kern/build/): the page's side of it. The stored parts are opened once into the works (their table, then each shape's numbers
// when a part with it is first wanted); a vehicle is a number, asked by that number.
import { works, put } from './worksK.js';
import { REST } from './liveDisplays.js';

const SIGNALS = Object.keys(REST), numbersOf = (S) => Float64Array.from(SIGNALS, (k) => +S[k] || 0);

// F: { table: its bytes, words: every name in it, bytes(at, n): that many of the file's own (partModels.js) }
export class Shop {
  constructor(F) { const E = (this.E = works()); this.F = F; this.word = new Map(F.words.map((w, i) => [w, i])); const p = E.halloc(F.table.length) >>> 0; new Uint8Array(E.memory.buffer, p, F.table.length).set(F.table); if (!E.modelOpen(p)) throw new Error('not a table of parts'); E.areset(); E.liveRest(put(E, numbersOf(REST)), SIGNALS.length, SIGNALS.indexOf('pitch'), SIGNALS.indexOf('roll')); }
  // a part's shapes there, fetched if they aren't
  ready(id, detail) {
    const E = this.E, w = this.word.get(id) ?? -1; E.areset(); const q = E.modelWants(w, detail) >>> 0, [n, at] = new Uint32Array(E.memory.buffer, q, 2); if (!n) return w;
    const L = new Int32Array(E.memory.buffer, at, n * 3).slice(), P = Uint32Array.from({ length: n }, (_, k) => put(E, this.F.bytes(L[k * 3 + 1], L[k * 3 + 2]))); E.modelGiven(w, detail, put(E, L), put(E, P), n); return w;
  }
  vehicle() { return this.E.vehicleNew() >>> 0; }
  part(V, id, detail, colour, M) { const E = this.E, w = this.ready(id, detail); E.areset(); const k = E.vehiclePart(V, w, detail, colour, put(E, Float64Array.from(M))); if (k < 0) throw new Error(`no model of part ${id}`); return k; }
  // its needles, a frame on: S as liveDisplays.js signals() has them
  live(V, S, dt) { const E = this.E; E.areset(); E.liveStep(V, put(E, numbersOf(S)), dt); }
  // (what's in it, for tests: a copy of its records)
  see(V, what) { const E = this.E; E.areset(); const q = E.aalloc(8) >>> 0, p = E.vehicleSee(V, what, q) >>> 0, n = new Int32Array(E.memory.buffer, q, 1)[0], z = E.vehicleSizes(what); return { n, z, b: E.memory.buffer.slice(p, p + n * z) }; }
  end(V) { this.E.vehicleEnd(V); }
}
