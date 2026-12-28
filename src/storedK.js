// A place's stored files as C++ has opened them (kern/placeOpen.h: in the memory of the place's data, for as long as that is there), for the JavaScript that reads them. Every one was
// checked as the place loaded: here are only views, made again whenever the memory has grown.
import { textAt } from './placeK.js';
import { Bridges, bridgesFile } from './bridges.js';

// a file's header, as text (0 the city's, 1 the bridges', 2 the squares', 3 the far city's); null: the place has none
export function headOf(E, p, q) { E.areset(); const n = E.aalloc(8) >>> 0, a = E.poText(p, q, n) >>> 0; return a ? textAt(E, a, new Uint32Array(E.memory.buffer, n, 1)[0]) : null; }
const spans = (E, p) => new Uint32Array(E.memory.buffer, E.poAt(p) >>> 0, 4);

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
export class BridgesFile {
  static of(E, p, quality, at) {
    const t = headOf(E, p, 1); if (!t) return null; const file = at(bridgesFile(quality));
    return new Bridges(JSON.parse(t), (T, o, n) => { if (!E.poNeed(p, 1, o, o + n * T.BYTES_PER_ELEMENT)) throw new Error(`${file}: damaged`); return new T(E.memory.buffer, spans(E, p)[2] + o, n); }, quality);
  }
}
// what a start has besides (kern/placeExtra.h). The new ground's squares: their index, and the folder they are in
export function squaresOf(E, p, dir) { const t = headOf(E, p, 2), index = t ? { p: [], off: [], ...JSON.parse(t) } : null; return index && !(index.bed && !index.n.length && !index.m?.length) ? { index, dir: dir + textAt(E, E.poDir(p)) } : null; }
// the far city: its file's header (its words are read where they lie, kern/cityStream.h)
export class FarFile { static of(E, p) { const t = headOf(E, p, 3); return t ? { hdr: JSON.parse(t) } : null; } }
