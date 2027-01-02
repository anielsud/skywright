// The file of the fitted buildings (src/cityFits.js, kern/cityFit.h) taken apart building by building and put together again, for the tool that adds to one: fits_keep.mjs.
import { pack } from './pieces.mjs';

export const FCN = 13, PLAIN = 16384, LOOK = 32768, LOOK_LEN = 14, WALLS = 128, SHOPS = 11, ROOM = 12, NONE = { m: 1, c: [Buffer.from([1, 0]), ...Array(FCN - 1).fill(Buffer.alloc(0))], bad: 0, none: true }; // (NONE: looked at, nothing to say)
const bitsOf = (m) => ({ g: m & 2, cut: m & 4, over: m & 8, cap: m & 32, floor: m & 64, base: m & 2048, walls: m & 128, box: m & 4096, walk: m & 8192, look: m & LOOK });
// tile i's: { m: its mask, c: its bytes of each column } a building, null where the file says nothing of it; none at all where it has nothing of the tile
export function split(F, i) {
  const a = F.at[i], b = F.at[i + 1]; if (a === b) return []; F.P.need(a, b); const n = (new DataView(F.P.out.buffer, F.P.out.byteOffset + a, 4).getUint32(0, true)) >> 1; const B = Buffer.from(F.P.out.buffer, F.P.out.byteOffset + a, b - a), at = []; let o = FCN * 4; for (let c = 0; c < FCN; c++) { at.push(o); o += B.readUInt32LE(c * 4); } if (o !== B.length) throw new Error(`tile ${i}: broken`); const out = [];
  for (let k = 0; k < n; k++) {
    const was = at.slice(), u8 = (c) => B[at[c]++], line = (c) => { const m = B.readUInt16LE(at[c]); at[c] += 2 + (m ? 8 + (m - 1) * 4 : 0); }, lines = (c) => { for (let q = u8(c); q > 0; q--) line(c); }, m = B.readUInt16LE(at[0]); at[0] += 2; const h = bitsOf(m); let W = null, nw = 0;
    if (h.g) at[1] += 4; if (h.cut) { line(2); lines(2); } if (h.over) { at[3] += 4; lines(3); lines(3); const q = u8(3); at[3] += q * 12; } if (h.cap) at[4] += 2; if (h.floor) at[5]++; if (h.base) at[6] += 4;
    if (h.walls) { nw = B.readUInt16LE(at[7]); W = B.subarray(at[7] + 2, at[7] + 2 + ((nw + 7) >> 3)); at[7] += 2 + W.length; } if (h.box) { const q = u8(8); at[8] += q * 14; } if (h.walk) for (let e = 0; e < nw; e++) if ((W[e >> 3] >> (e & 7)) & 1) { const q = u8(9); at[9] += q < 2 ? q : 2 * q - 2; }
    if (h.look) at[10] += LOOK_LEN;
    if (h.walls) { const q = u8(SHOPS); if (q > 2) at[SHOPS] += (q - 2) * 3; if (u8(ROOM) === 2) for (let e = 0; e < nw; e++) at[ROOM] += (W[e >> 3] >> (e & 7)) & 1; }
    out.push(m ? { m, c: at.map((e, c) => B.subarray(was[c], e)) } : null);
  }
  let end = FCN * 4; for (let c = 0; c < FCN; c++) { end += B.readUInt32LE(c * 4); if (at[c] !== end) throw new Error(`tile ${i}: column ${c} left over`); } return out;
}
export const joined = (L) => { const cols = Array.from({ length: FCN }, (_, c) => Buffer.concat(L.map((e) => (e ? e.c[c] : c ? NONE.c[1] : Buffer.alloc(2))))), h = Buffer.alloc(FCN * 4); cols.forEach((c, k) => h.writeUInt32LE(c.length, k * 4)); return L.some(Boolean) ? Buffer.concat([h, ...cols]) : Buffer.alloc(0); };
// the whole file, packed: hdr: the header it had, parts: the tiles', tiles: three numbers each (src/cityFits.js)
export function fitsBytes(hdr, parts, tiles) {
  let head = JSON.stringify({ ...hdr, tiles }); head += ' '.repeat(3 - ((head.length + 3) % 4)); const h8 = Buffer.alloc(8); h8.write('SKBF'); h8.writeUInt32LE(head.length, 4);
  const cuts = []; let a = 8 + head.length; for (const p of parts) { cuts.push(a); a += p.length; } return pack(Buffer.concat([h8, Buffer.from(head), ...parts]), cuts);
}
