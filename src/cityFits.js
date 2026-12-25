// New York's buildings fitted to its new streets (the squares, squares.js): what each is cut or moved to, stands on, starts its shop fronts at,
// keeps of its walls for a street ... worked out by the city's bake, so that nothing of it is at load. Only handed over here, a city
// tile's at a time beside that tile's records (realCity.js recsMsg): what it says is read by the builder (kern/cityFit.h). A building it says
// nothing of (no new square there) is built as before.
//   file      <squares' folder>/buildings.gz, put there by tools/bake/fits.mjs, asked for by the index's b (its hash). Packed in pieces (gunzip.js Pieces):
//             its header, then a tile's part each: 'SKBF', u32 header length, JSON { v, city, n: buildings, sq: the squares it is of, tiles:
//             [bytes, 1: all its low buildings are in it | 2: all its tall ones, its records' hash] in city.bin's order }, the parts
//   farcity.bin.gz beside it is the far layer (farCity.js) of these same buildings (tools/bake/farcity.mjs), where the index has its hash (far)
//   squares there without it, or with another city's or another bake's, fail the place's loading: never old streets' buildings on the new ones
import { Pieces } from './gunzip.js';
import { hashBytes } from './layout/setbacks.js';
import { siteBytes } from './packs.js';

export const FITS_V = 3, LOW = 1, TALL = 2;
export class CityFits {
  constructor(z, at = 'buildings.gz') {
    this.name = at; const P = (this.P = Pieces.of(z)); if (!P) this.bad('not a packed file of buildings'); P.need(0, 8); const B = P.out, tag = String.fromCharCode(...B.subarray(0, 4)); if (tag !== 'SKBF') this.bad(`not a file of buildings (${tag})`);
    const hl = new DataView(B.buffer).getUint32(4, true); P.need(0, 8 + hl); const H = (this.hdr = JSON.parse(new TextDecoder().decode(B.subarray(8, 8 + hl)))); if (H.v !== FITS_V) this.bad(`format ${H.v}, this game reads ${FITS_V}`);
    const n = H.tiles.length / 3; this.at = new Float64Array(n + 1); this.at[0] = 8 + hl; for (let i = 0; i < n; i++) this.at[i + 1] = this.at[i] + H.tiles[i * 3]; if (this.at[n] !== B.length) this.bad(`${B.length} bytes, not ${this.at[n]}`); this.ok = new Uint8Array(n);
  }
  bad(why) { throw new Error(`${this.name}: ${why}`); }
  // is it of these squares (squares.json)?
  covers(index) { const S = new Set(); for (let i = 0, q = this.hdr.sq; i < q.length; i += 2) S.add(q[i] + ',' + q[i + 1]); let no = 0; for (let i = 0, q = index.n; i < q.length; i += 2) if (!S.has(q[i] + ',' + q[i + 1])) no++; if (no) this.bad(`${no} squares it is not of: put it in place again (tools/bake/fits.mjs)`); return this; }
  // is it of this city (city.bin's header)? Its records are held to it tile by tile, as they are wanted
  of(H) { const n = H.tiles.reduce((s, t) => s + t[3] + t[4], 0); if (n !== this.hdr.n || H.tiles.length !== this.ok.length) this.bad(`made for a city of ${this.hdr.n} buildings, this one has ${n}`); return this; }
  // are all of tile i's low (tall) buildings in it: none of today's streets wanted for them?
  all(i, which) { return (this.hdr.tiles[i * 3 + 1] & which) !== 0; }
  // tile i's part (its records, words: of the city it was made for); null: nothing there
  tile(i, words) {
    const a = this.at[i], b = this.at[i + 1]; if (a === b) return null;
    if (!this.ok[i]) { const h = hashBytes(new Uint8Array(words.buffer, words.byteOffset, words.byteLength)); if (h !== this.hdr.tiles[i * 3 + 2]) this.bad(`made for another city.bin (tile ${i})`); this.ok[i] = 1; this.P.need(a, b); }
    return this.P.out.slice(a, b);
  }
}
// with a place's index (squares.js loadSquares' answer, or null): the squares' buildings, fetched and looked at
export async function withFits(Q) {
  if (!Q?.index.n.length) return Q; const at = Q.dir + 'buildings.gz'; if (!Q.index.b) throw new Error(`${at}: the index names none (tools/bake/fits.mjs, then squares_index.mjs)`);
  let z; try { z = await siteBytes(`${at}?v=${Q.index.b}`); } catch (e) { throw new Error(`${at}: ${e?.message || e}`); } Q.fits = new CityFits(new Uint8Array(z), at).covers(Q.index); if (Q.index.far) Q.fits.far = `${Q.dir}farcity.bin.gz?v=${Q.index.far}`; return Q;
}
