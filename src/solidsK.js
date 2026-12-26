// What's solid in a city or a place's towns (kern/solids.h), looked at from the page: its buildings' boxes lie in the module, each is its number there, and what runs into them asks kern/hits.h. The entry the page
// knows one by (an array: x, foot, z, height, radius, ux, uz, hl, hw, and its .parts, .dk, .rng, .look...) is read out of its build's answer, which stays there as long as its tile does, when something asks for it.
import { valueAt } from './numPack.js';

const KEYS = [[], ['b', 'y0', 'y1', 'tile', 'p'], ['cx', 'cz', 'ux', 'uz', 'hl', 'hw'], ['x', 'z', 'ux', 'uz', 'hl', 'hw'], ['x', 'z', 'ux', 'uz', 'hl', 'hw', 'fit'], ['cell', 'col', 'rcol', 'glass'], ['cx', 'cz', 'ux', 'uz']]; // (a city's build's lists: kern/cityOut.h, the first of its k_)
const BOX_KEYS = ['parts', 'below', 'through', 'passage', 'fixed', 'dk', 'look', 'type', 'lz', 'lzT', 're', 'rng'], NAMES = ['waterTower', 'M', 'b:0', 't:0', 'box', 'tank']; // (a box's own: kern/cityBuild.h O_*, a bit each; the names in one, before its tiles')
const tileOf = (c) => (c >> 15) - 16384 + ',' + ((c & 32767) - 16384);
export class SolidsK {
  // E: the module's functions as of the World it stands in (its irregular buildings' own boxes are kept off that World's streets); p: kern/solids.h Solids, there already
  constructor(E, p) { this.E = E; this.p = p; this.at = []; this.told = []; }
  free() { this.p = 0; this.at = []; this.told = []; }
  get size() { return this.p ? this.E.soCount(this.p, 0) : 0; }
  // the answer building k is written in, as numPack.js reads one
  reply(k) {
    const { E } = this, M = E.memory.buffer, t = E.soTape(this.p, k), [a, , masks, codes, , plain, , name, ns, , nm] = new Int32Array(M, E.soTold(this.p, t) >>> 0, 11), T = this.told[t]; if (T?.name === name && T.a === a) return T;
    return (this.told[t] = { a, name, get n() { return new Float64Array(E.memory.buffer, a >>> 0); }, s: [...NAMES, ...Array.from(new Int32Array(M, codes >>> 0, ns).subarray(NAMES.length), tileOf)], k: [...KEYS.slice(0, plain), ...Array.from(new Int32Array(M, masks >>> 0, nm), (m) => BOX_KEYS.filter((_, i) => m & (1 << i)))] });
  }
  entry(k) {
    const { E } = this, no = E.soNo(this.p, k); let e = this.at[k]; if (e?.no === no) return e; const { b, y0, y1, tile, p } = valueAt(this.reply(k), E.soPlace(this.p, k));
    e = this.at[k] = [b.cx, y0, b.cz, y1 - y0, Math.hypot(b.hl, b.hw), b.ux, b.uz, b.hl, b.hw]; e.tile = tile; this.own(e, k, no);
    if (p.parts) e.parts = p.parts; if (p.lz) this.odd(e); for (const q of ['below', 'through', 'passage', 'fixed', 'dk', 'look', 'type']) if (p[q] !== undefined) e[q] = p[q];
    if (p.rng) e.rng = p.rng; /* (whose, the first, how many: kern/touch.h) */ return this.live(e);
  }
  own(e, k, no) { e.solid = true; e.of = this; e.k = k; Object.defineProperty(e, 'no', { value: no }); }
  stands(e) { return !!this.p && this.E.soOn(this.p, e.k) !== 0 && this.E.soNo(this.p, e.k) === e.no; }
  // an irregular building's own boxes, as well as they are known now (kern/finer.h works them out as they are asked for); none: it is as its box
  odd(e) {
    Object.defineProperty(e, 'parts', { configurable: true, enumerable: true, get: () => {
      if (!this.stands(e)) return undefined; const { E } = this, n = E.fnBoxes(this.p, e.k); if (!n) return undefined; const a = new Float64Array(E.memory.buffer, E.fnAt(this.p, e.k) >>> 0, n * 6);
      return Array.from({ length: n }, (_, i) => { const [x, z, ux, uz, hl, hw] = a.subarray(i * 6, i * 6 + 6); return { x, z, ux, uz, hl, hw }; }); } });
  }
  dk(k) { return this.E.soDk(this.p, k); }
  // an entry's height is as it stands now (kern/hits.h lower): read where it is kept, for as long as its tile is in
  live(e) { let h = e[3]; Object.defineProperty(e, 3, { configurable: true, enumerable: true, get: () => (this.stands(e) ? (h = this.E.soHigh(this.p, e.k)) : h), set: (v) => { h = v; if (this.stands(e)) this.E.soSet(this.p, e.k, v); } }); return e; }
  find(x, z, dk) { return this.p ? this.E.soFind(this.p, x, z, +dk.slice(1)) : -1; }
  any(i, j) { return !!this.p && this.E.soHere(this.p, i, j) > 0; }
  *values() { const n = this.p ? this.E.soCount(this.p, 1) : 0, L = []; for (let k = 0; k < n; k++) if (this.E.soOn(this.p, k)) L.push(this.entry(k)); yield L; } // (every one, made: tools and tests)
}
// how many irregular buildings had their boxes worked out, how many boxes that came to, the most of one; work: the most any one took (tools/test/setbacks.js); waiting: big ones still being cut into squares (kern/finer.h)
export function finerSay(E) { const [irr, boxes, max, cells, verts, walls, n, big, pieces, waiting, moved] = new Float64Array(E.memory.buffer, E.fnSay() >>> 0, 11); return { irr, boxes, max, work: { cells, verts, walls, boxes: n, big: !!big }, pieces, waiting, moved }; }
