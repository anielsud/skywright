// What the bakes' and the tests' own builder (src/cityBuild.js) puts among the solids, an answer in JavaScript's own arrays (src/solidsK.js: the game's, whose answers are C++'s).
// What's solid in a city (kern/solids.h): its buildings' boxes by the 50 m square, in the session's module. A box is its number;
// what runs into them asks kern/hits.h. The
// entry the page knows it by (an array: x, foot, z, height, radius, ux, uz, hl, hw, and its .parts, .dk,
// .rng, .look...) is made from the build's answer when something first touches that building, not when its tile comes in.
import { noWorld } from '../../src/worldK.js';
import { valueAt } from '../../src/numPack.js';
import { putIn } from '../../src/kernMod.js';

const KEYS = [[], ['b', 'y0', 'y1', 'tile', 'p'], ['cx', 'cz', 'ux', 'uz', 'hl', 'hw'], ['x', 'z', 'ux', 'uz', 'hl', 'hw'], ['x', 'z', 'ux', 'uz', 'hl', 'hw', 'fit'], ['cell', 'col', 'rcol', 'glass'], ['cx', 'cz', 'ux', 'uz']]; // (a city's build's lists: kern/cityOut.h, the first of its k_)
const BOX_KEYS = ['parts', 'below', 'through', 'passage', 'fixed', 'dk', 'look', 'type', 'lz', 'lzT', 're', 'rng'], NAMES = ['waterTower', 'M', 'b:0', 't:0', 'box', 'tank']; // (a box's own: kern/cityBuild.h O_*, a bit each; the names in one, before its tiles')
const NONE = 0, code = (key) => { if (!key) return NONE; const q = key.indexOf(','); return ((+key.slice(0, q) + 16384) << 15) + (+key.slice(q + 1) + 16384); }; // (a tile's 'i,j' as a number)
const RE = 1024; // (kern/cityBuild.h O_re: a building damaged before is, again)
export class TakenSolids {
  // o: { E: another module than the session's, p: one there already; parts(e, lz, tile): boxes of its own, worked out when first asked for; back(tape): an answer's boxes are in: those of its buildings that were damaged before, as they were left }
  constructor(o) { this.o = o; const E = (this.E = o.E || noWorld().E); this.p = o.p || E.soNew() >>> 0; this.at = []; this.tapes = []; }
  free() { if (this.p) { this.E.soFree(this.p); this.p = 0; } this.at = []; this.tapes = []; }
  list(n) { return n > 0 ? Array.from(new Int32Array(this.E.memory.buffer, this.E.soOut(this.p) >>> 0, n)) : []; }
  get size() { return this.p ? this.E.soCount(this.p, 0) : 0; }
  // a build's boxes in (ops: { n, s, k, m }, numPack.js; of: { tile, id: what its buildings' vertices are known by: kern/cityStream.h Tape }). The numbers are kept there till the last of its boxes has gone -> their numbers, in its order
  take(ops, of) {
    if (!this.p) return []; const { E } = this, { n, s, k, m } = ops, first = k.length - m.length, a = E.halloc(n.byteLength) >>> 0; new Float64Array(E.memory.buffer, a, n.length).set(n);
    const q = E.halloc(4 * (s.length + m.length) + 2 * k.length + 8) >>> 0; new Int32Array(E.memory.buffer, q, s.length).set(s.map((t) => (/^-?\d+,-?\d+$/.test(t) ? code(t) : 0))); new Int32Array(E.memory.buffer, q + s.length * 4, m.length).set(m); new Uint16Array(E.memory.buffer, q + (s.length + m.length) * 4, k.length).set(k.map((x) => x.length));
    let t = 0; while (this.tapes[t]) t++; const c = E.soTake(this.p, a, t, q, q + (s.length + m.length) * 4, q + s.length * 4, first, k.length, m.length, of.id ?? -1); E.hfree(q); if (c < 0) throw new Error('solids: not a build\'s boxes');
    const ks = this.list(c); if (!c) return ks; const { p } = this, N = n.length; this.tapes[t] = { get n() { return new Float64Array(E.memory.buffer, new Uint32Array(E.memory.buffer, E.soTold(p, t) >>> 0, 1)[0], N); }, s, k, m, of, left: c };
    if (m.some((x) => x & RE)) this.o.back(t); return ks;
  }
  // a city's build's boxes in: its numbers, which keys each box has (masks) and its tiles' names (kern/cityStream.h solid)
  build(n, masks, tiles, of) { return this.take({ n, s: [...NAMES, ...tiles], k: [...KEYS, ...masks.map((m) => BOX_KEYS.filter((_, i) => m & (1 << i)))], m: masks }, of); }
  // one made here (e: its entry)
  add(e, tile) { e.of = this; e.k = this.p ? this.E.soAdd(this.p, e[0], e[2], e[5], e[6], e[7], e[8], e[1], e[1] + e[3], code(tile), -1, 0) : -1; this.at[e.k] = e; return this.live(e); }
  // its building and whether it has boxes of its own, known now
  name(e, odd) { if (e.of === this && this.at[e.k] === e) this.E.soName(this.p, e.k, e.dk ? +e.dk.slice(1) : -1, odd ? 1 : 0); }
  drop(tile) { for (const k of this.list(this.p ? this.E.soDrop(this.p, code(tile)) : 0)) { const e = this.at[k]; if (e) Object.defineProperty(e, 3, { value: e[3], writable: true, configurable: true, enumerable: true }); const t = this.E.soTape(this.p, k); if (t >= 0 && !--this.tapes[t].left) this.tapes[t] = null; this.at[k] = undefined; } }
  entry(k) {
    let e = this.at[k]; if (e) return e; const T = this.tapes[this.E.soTape(this.p, k)], { b, y0, y1, tile, p } = valueAt(T, this.E.soPlace(this.p, k));
    e = this.at[k] = [b.cx, y0, b.cz, y1 - y0, Math.hypot(b.hl, b.hw), b.ux, b.uz, b.hl, b.hw]; e.solid = true; e.tile = tile; e.of = this; e.k = k;
    if (p.parts) e.parts = p.parts; if (p.lz) this.o.parts(e, p.lz, p.lzT || T.of.tile); for (const q of ['below', 'through', 'passage', 'fixed', 'dk', 'look', 'type']) if (p[q] !== undefined) e[q] = p[q];
    if (p.rng) e.rng = p.rng; /* (whose, the first, how many: kern/touch.h) */ return this.live(e);
  }
  dk(k) { return this.E.soDk(this.p, k); }
  // an entry's height is as it stands now (kern/hits.h lower): read where it is kept, for as long as its tile is in
  live(e) { let h = e[3]; const on = () => this.p && this.at[e.k] === e; Object.defineProperty(e, 3, { configurable: true, enumerable: true, get: () => (on() ? this.E.soHigh(this.p, e.k) : h), set: (v) => { h = v; if (on()) this.E.soSet(this.p, e.k, v); } }); return e; }
  // a building's own boxes handed over (kern/hits.h asks for them once; again when there are better ones: setback.js Refiner)
  give(e) {
    if (!this.p || this.at[e.k] !== e) return; const P = e.parts, late = Object.getOwnPropertyDescriptor(e, 'parts')?.get, n = P?.length || 0; /* (still worked out when asked: these are for now) */
    const { E } = this, p = putIn(E, Float64Array.from(n ? P.flatMap((q) => [q.x, q.z, q.ux, q.uz, q.hl, q.hw]) : [0])); E.soParts(this.p, e.k, p, n, late ? 0 : 1); E.hfree(p);
  }
  find(x, z, dk) { return this.p ? this.E.soFind(this.p, x, z, +dk.slice(1)) : -1; }
  any(i, j) { return !!this.p && this.E.soHere(this.p, i, j) > 0; }
  *values() { const n = this.p ? this.E.soCount(this.p, 1) : 0, L = []; for (let k = 0; k < n; k++) if (this.E.soOn(this.p, k)) L.push(this.entry(k)); yield L; } // (every one, made: tools and tests)
}
