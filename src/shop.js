// A vehicle built in compiled code (kern/build/): the page's side of it. The stored parts are opened once into the works (their table, then each shape's numbers
// when a part with it is first wanted); a vehicle is a number, asked by that number.
import { works, put } from './worksK.js';
import { REST } from './liveDisplays.js';
import { PARTS } from './parts.js';
import { CATS, Paints } from './paints.js';
import { fighterGlassLine } from './partDetail.js';
import { TC } from './supersonicParts.js';

const SIGNALS = Object.keys(REST), numbersOf = (S) => Float64Array.from(SIGNALS, (k) => +S[k] || 0);

// what each part is, as kern/build/defs.h Def has it (NaN: not said)
const DEF = (id, d, word) => { const n = (v) => (v === undefined || v === null ? NaN : +v), y = (v) => (v ? 1 : 0), w = d.wing, g = d.gear; return [word.get(id) ?? -1, CATS.indexOf(d.cat), y(d.attach === 'fin'), n(d.frontal), n(d.ramp?.z0), n(d.ramp?.z1), n(d.ramp?.door), ...(d.eye || [NaN, NaN, NaN]), y(d.allMoving), y(d.mudFlaps), y(d.axles === 'solid' || d.axle === 'solid'), y(d.smoke), d.light === 'nav' ? 1 : d.light ? 2 : 0, y(d.engine),
  y(w), n(w?.span), n(w?.root), n(w?.tip), n(w?.sweep), n(w?.dihedral), n(w?.thick), n(w?.camber), n(w?.hinge), n(w?.ar), y(w?.planform === 'ellipse'), y(w?.flaps), y(w?.slats), w?.strips?.length || 0, y(g), n(g?.len), n(g?.r), y(g?.retract), g?.wheels || 0, y(g?.float), y(g?.skid), y(g?.steer), n(g?.flen), n(g?.clen), n(g?.cr), y(g?.drive)]; };

// F: { table: its bytes, words: every name in it, bytes(at, n): that many of the file's own (partModels.js) }
const SHOPS = new WeakMap();
// what makes a vehicle of its parts, in order
export const STEPS = ['vehicleJoin', 'vehicleFit', 'vehicleClear'];
export class Shop {
  // the works' own (one a memory: its parts, paints and pictures are kept there)
  static of(F) { const E = works(); let S = SHOPS.get(E); if (!S) SHOPS.set(E, (S = new Shop(F()))); return S; }
  constructor(F) { const E = (this.E = works()); this.F = F; this.word = new Map(F.words.map((w, i) => [w, i])); const p = E.halloc(F.table.length) >>> 0; new Uint8Array(E.memory.buffer, p, F.table.length).set(F.table); if (!E.modelOpen(p)) throw new Error('not a table of parts'); E.areset(); E.liveRest(put(E, numbersOf(REST)), SIGNALS.length, SIGNALS.indexOf('pitch'), SIGNALS.indexOf('roll'));
    const D = Object.entries(PARTS).flatMap(([id, d]) => { if (d.cat && !CATS.includes(d.cat)) throw new Error(`no kind ${d.cat}`); return DEF(id, d, this.word); }), n = Object.keys(PARTS).length, z = E.defsGiven(put(E, Float64Array.from(D)), n); if (z !== D.length / n * 8) throw new Error(`a part's definition is ${z} bytes, not ${D.length / n * 8}`);
    const G = fighterGlassLine().flat(); E.linesGiven(put(E, Float64Array.from(G)), G.length / 2); const along = (f) => put(E, Float64Array.from({ length: 602 }, (_, i) => { const z = TC.z0 + (TC.z1 - TC.z0) * ((i >> 1) / 300); return i & 1 ? f(z) : z; })); E.tandemGiven(along(TC.w), along(TC.h), 301); this.paints = new Paints(E, F.words); }
  // a part's shapes there, fetched if they aren't
  ready(id, detail, colour) {
    const E = this.E, w = this.word.get(id) ?? -1; E.areset(); const q = E.modelWants(w, detail) >>> 0, [n, at] = new Uint32Array(E.memory.buffer, q, 2); if (!n) return this.painted(w, detail, colour);
    const L = new Int32Array(E.memory.buffer, at, n * 3).slice(), P = Uint32Array.from({ length: n }, (_, k) => put(E, this.F.bytes(L[k * 3 + 1], L[k * 3 + 2]))); E.modelGiven(w, detail, put(E, L), put(E, P), n); return this.painted(w, detail, colour);
  }
  painted(w, detail, colour) { this.E.areset(); this.E.partPaints(w, detail, colour); this.paints.take(); return w; }
  vehicle() { return this.E.vehicleNew() >>> 0; }
  part(V, id, detail, colour, { pos = [0, 0, 0], quat = [0, 0, 0, 1], scale = [1, 1, 1] } = {}, parent = -1, mirror = false) { const E = this.E, w = this.ready(id, detail, colour); E.areset(); const k = E.vehiclePart(V, w, detail, colour, put(E, Float64Array.of(...pos, ...quat, ...scale)), parent, mirror ? 1 : 0); if (k < 0) throw new Error(`no model of part ${id}`); return k; }
  // a design's parts, each where it goes, and all that joins them; quick: a slider is being dragged, full: its small pieces too
  build(parts, { detail = 2, quick = false, full = true, steps = STEPS.length } = {}) { const V = this.vehicle(), E = this.E; for (const p of parts) if (!this.F.has(p.id)) this.E.vehicleGap(V); else this.part(V, p.id, detail, p.color, p, p.parent ?? -1, p.mirror); const step = (f) => { E.areset(); E[f](V, quick ? 1 : 0, full ? 1 : 0); this.paints.take(); }; for (const f of STEPS.slice(0, steps)) step(f); return V; }
  // its needles, a frame on: S as liveDisplays.js signals() has them
  live(V, S, dt) { const E = this.E; E.areset(); E.liveStep(V, put(E, numbersOf(S)), dt); }
  // (what's in it, for tests: a copy of its records)
  see(V, what) { const E = this.E; E.areset(); const q = E.aalloc(8) >>> 0, p = E.vehicleSee(V, what, q) >>> 0, n = new Int32Array(E.memory.buffer, q, 1)[0], z = E.vehicleSizes(what); return { n, z, b: E.memory.buffer.slice(p, p + n * z) }; }
  end(V) { this.E.vehicleEnd(V); }
}
