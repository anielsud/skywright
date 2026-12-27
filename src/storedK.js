// A place's stored files as C++ has opened them (kern/placeOpen.h, placeNet.h: in the memory of the place's data, for as long as that is there), for the JavaScript that reads them. Every one was
// checked as the place loaded: here are only views, made again whenever the memory has grown.
import { textAt } from './placeK.js';
import { NetK } from './netK.js';
import { netOf } from './netCols.js';
import { heldPlace } from './worldK.js';
import { Bridges, bridgesFile } from './bridges.js';

// a file's header, as text (0 the city's, 1 the setbacks', 2 the bridges', 3 the layout's index, 4 the squares', 5 the far city's); null: the place has none
export function headOf(E, p, q) { E.areset(); const n = E.aalloc(8) >>> 0, a = E.poText(p, q, n) >>> 0; return a ? textAt(E, a, new Uint32Array(E.memory.buffer, n, 1)[0]) : null; }
const spans = (E, p) => new Uint32Array(E.memory.buffer, E.poAt(p) >>> 0, 6);

// a city's buildings: hdr, its header; u, s: its words, unsigned and signed, those that need(a, b) asked for (a tile's are opened when it is first wanted); U, S: every one
export class CityFile {
  static of(E, p, file) { const t = headOf(E, p, 0); return t ? new CityFile(E, p, file, JSON.parse(t)) : null; }
  constructor(E, p, file, hdr) { Object.assign(this, { E, p, file, hdr, n: spans(E, p)[1] }); }
  need(a, b) { if (!this.E.poNeed(this.p, 0, a, b)) throw new Error(`${this.file}: damaged`); }
  end(a) { return this.E.poEnd(this.p, a); }
  get u() { const b = this.E.memory.buffer; if (this.b !== b) { const at = spans(this.E, this.p)[0]; this.b = b; this.words = [new Uint16Array(b, at, this.n), new Int16Array(b, at, this.n)]; } return this.words[0]; }
  get s() { return this.u && this.words[1]; }
  get U() { this.need(0, this.n); return this.u; }
  get S() { this.need(0, this.n); return this.s; }
}
// the baked setbacks: their header (n: tall buildings, nk: lines kept, S: how far back)
export class SetbacksFile {
  static of(E, p) { const t = headOf(E, p, 1); return t ? new SetbacksFile(E, p, JSON.parse(t)) : null; }
  constructor(E, p, H) { Object.assign(this, H); this.E = E; this.p = p; }
  // the file as it is unpacked (a copy; tools, tests: setbackTapes.js reads it)
  get bytes() { const [, , a, n] = spans(this.E, this.p); return new Uint8Array(this.E.memory.buffer, a, n).slice(); }
}
export class BridgesFile {
  static of(E, p, quality, at) {
    const t = headOf(E, p, 2); if (!t) return null; const file = at(bridgesFile(quality));
    return new Bridges(JSON.parse(t), (T, o, n) => { if (!E.poNeed(p, 1, o, o + n * T.BYTES_PER_ELEMENT)) throw new Error(`${file}: damaged`); return new T(E.memory.buffer, spans(E, p)[4] + o, n); }, quality);
  }
}
// the roads: each World's are its own (it changes what it took), opened again for the next
export class Net {
  static of(E, p, file) { return E.poHasRoads(p) & 1 ? new Net(E, p, file) : null; }
  constructor(E, p, file) { this.E = E; this.p = p; this.file = file; }
  get first() { return (this.E.poHasRoads(this.p) & 2) !== 0; } // (whether a World's are ready: the first one's, opened as the place loaded)
  // (for the bakes and the tests: a World's are taken by its build, kern/placeSteps.h roadsIn)
  take() { const q = this.E.poRoads(this.p) >>> 0; if (!q) throw new Error(`${this.file}: ${textAt(this.E, this.E.poWhy(this.p))}`); return this.taken(q); }
  // those in place q, as objects
  taken(q) { return netOf(NetK.of(heldPlace(q)), this.file); }
}
// what a start has besides (kern/placeExtra.h). The new ground's squares: their index, and the folder they are in
export function squaresOf(E, p, dir) { const t = headOf(E, p, 4), index = t ? { p: [], off: [], ...JSON.parse(t) } : null; return index && !(index.bed && !index.n.length && !index.m?.length) ? { index, dir: dir + textAt(E, E.poDir(p)) } : null; } // (a place whose squares aren't made yet keeps its old ground)
// the far city: its file's header (its words are read where they lie, kern/cityStream.h)
export class FarFile { static of(E, p) { const t = headOf(E, p, 5); return t ? { hdr: JSON.parse(t) } : null; } }
// the cliffs' fine heights: their numbers, where their cells and heights lie, and the chunks (size: m a side) they reach into, by the first cell that does
export class CliffFile {
  static of(E, p, size = 500) { const at = E.poCliff(p) >>> 0; return at ? new CliffFile(E, new Float64Array(E.memory.buffer, at, 9), size) : null; }
  constructor(E, [x0, z0, sp, f, q, sub, n, K, D], size) {
    Object.assign(this, { E, x0, z0, sp, f, q, sub, n, K, D, size, chunks: new Set() }); const C = new Int32Array(E.memory.buffer, K, n * 2);
    for (let c = 0; c < n; c++) { const x = x0 + C[c * 2] * sp, z = z0 + C[c * 2 + 1] * sp; for (let ix = Math.floor((x - f) / size); ix <= Math.floor((x + sp + f) / size); ix++) for (let iz = Math.floor((z - f) / size); iz <= Math.floor((z + sp + f) / size); iz++) this.chunks.add(ix + ',' + iz); }
  }
}
