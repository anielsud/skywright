// The far city's file (farcity.bin.gz) as it is stored: the words the game makes its meshes of (tools/bake/farcity.mjs), each piece turned into columns that zip small.
// kern/farPack.h turns them back as a piece is opened, to the very same words; unpacked here is only what farRounded has made of a box.
//   a number is a column of its low bytes, then one of its high ones (unless said: one byte); steps: from the one before, the sign in the lowest bit
//   boxes   21 bytes: x, z (25 cm; steps), half width, half length (25 cm), angle (its high 8 bits: 256 steps a quarter turn; the low 6), ground (steps), base, top (1/4 m),
//           wall colour (its place in the header's wall, the commonest first), roof (green, and red less half the green), blue less half the green (1 byte)
//   relief  tops, 9 bytes: cells passed over since the last (none, mostly), width, depth (1 byte each), height (steps), roof as a box's; then walls, 5 bytes, in the order of
//           the walk along the tops' edges: length less the walk's (1 byte, signed as steps are), height where nothing stands beside it, colour (0: as that cell's last wall; else its place in wall, from 1)
import { FAR_PACK, farPieces, reliefGrid } from '../../src/farCity.js';

const QUARTER = 16384, FINE = 64, ENDS = 0.05; // (the angle's units, 1/10430 rad, a quarter turn; the coarsest step, 256 a quarter turn; how far (m) rounding it may move a box's corner)
// a box as the file has it: x, z (from its tile's middle) and half sizes to 25 cm, never to nothing; its angle within a quarter turn (its two sides changed over for each quarter it was turned),
// in steps of 1/256 of one, or as many times finer as keeps the corners of a long one within ENDS -> [x, z, half width, half length (1/8 m, even), angle (1/10430 rad)]
export function farRounded(x, z, hw, hl, turn) {
  let step = FINE; const r = Math.hypot(hw, hl); while (step > 1 && (r * step) / 2 / 10430 > ENDS) step /= 2;
  const q = Math.floor(turn / (Math.PI / 2)); let a = Math.round(((turn - (q * Math.PI) / 2) * 10430) / step) * step, over = q & 1; if (a >= QUARTER) { a = 0; over ^= 1; }
  const c = (v) => Math.round(v * 4) * 2, w = Math.max(2, c(hw)), l = Math.max(2, c(hl)); return [c(x), c(z), over ? l : w, over ? w : l, a];
}
// where a point is on a curve that fills the square of 2^13 cells a side round the middle (Hilbert's): boxes near each other come after each other
export function along(x, z) {
  let u = x + 4096, v = z + 4096, d = 0; for (let s = 4096; s; s >>= 1) { const a = u & s ? 1 : 0, b = v & s ? 1 : 0; d = d * 4 + ((3 * a) ^ b); if (!b) { if (a) { u = 8191 - u; v = 8191 - v; } [u, v] = [v, u]; } } return d;
}
const zig = (v) => (v << 1) ^ (v >> 31), blue = (c) => ((c & 31) - ((c >> 6) & 31)) & 31, roof = (c) => ((c >> 5) & 63) | ((((c >> 11) & 31) - ((c >> 6) & 31)) & 31) << 8;
// columns: [bytes a number (1 or 2), its values]
function columns(L) {
  const out = Buffer.alloc(L.reduce((s, [b, V]) => s + b * V.length, 0)); let o = 0;
  for (const [b, V] of L) { const n = V.length; for (let i = 0; i < n; i++) { const v = V[i]; if (!(v >= 0 && v < 256 ** b)) throw new Error(`${v} in a column of ${b} bytes`); out[o + i] = v & 255; if (b > 1) out[o + n + i] = v >> 8; } o += b * n; } return out;
}
const steps = (V, anew = []) => V.map((v, i) => zig(v - (i && !anew.includes(i) ? V[i - 1] : 0)));
function boxes(w, of, place) {
  const n = w.length / 10, col = (k) => Array.from({ length: n }, (_, i) => w[i * 10 + k]), even = (V) => V.map((v) => { if (v & 1) throw new Error(`a box not rounded: ${v}`); return v / 2; }), at = of.map((_, c) => of.slice(0, c).reduce((a, b) => a + b, 0)), a = col(4), r = col(9).map((c) => c & 65535);
  return columns([[2, steps(even(col(0)), at)], [2, steps(even(col(1)), at)], [2, even(col(2))], [2, even(col(3))], [1, a.map((v) => v >> 6)], [1, a.map((v) => v & 63)], [2, steps(col(5), at)], [2, col(6).map((v) => v & 65535)], [2, col(7).map((v) => v & 65535)], [2, col(8).map((c) => place.get(c & 65535))], [2, r.map(roof)], [1, r.map(blue)]]);
}
function relief(w, nT, nW, side, hq, place) {
  const NONE = -32768, M = side + 2, G = new Int16Array(M * M).fill(NONE), seen = new Uint16Array(M * M), T = Array.from({ length: nT }, (_, i) => w.subarray(i * 6, i * 6 + 6)), skip = [], N = [], Y = [], K = []; let k = 0;
  for (const [i, j, a, d, y] of T) { let s = 0; for (; k < j * side + i; k++) if (G[(Math.floor(k / side) + 1) * M + (k % side) + 1] === NONE) s++; skip.push(s); for (let b = 0; b < d; b++) for (let q = 0; q < a; q++) G[(j + b + 1) * M + i + q + 1] = y; }
  let q = nT * 6; [[1, M, 1], [-1, M, 1], [M, 1, M], [-M, 1, M]].forEach(([by, step, rows], f) => { for (let a = 0; a < side; a++) for (let b = 0; b < side;) {
    const c = M + 1 + a * rows + b * step, y = G[c], y0 = G[c + by]; if (y === NONE || y0 >= y) { b++; continue; } let n = 1; while (b + n < side && G[c + n * step] === y && G[c + n * step + by] === y0) n++;
    const [wf, wi, wj, wn, w0, w1, col] = w.subarray(q, q + 7), at = place.get(col & 65535) + 1; q += 7; if (wf !== f || wi !== (f < 2 ? a : b) || wj !== (f < 2 ? b : a) || w1 !== y || (y0 !== NONE && w0 !== y0)) throw new Error('a wall that is not on the walk along the tops');
    N.push(zig(wn - n)); Y.push(y0 !== NONE ? 0 : (y - w0) / hq); K.push(seen[c] === at ? 0 : at); seen[c] = at; b += wn;
  } }); if (N.length !== nW || Y.some((v) => v % 1)) throw new Error('walls the walk along the tops does not pass');
  const r = T.map((t) => t[5] & 65535); return columns([[2, skip], [1, T.map((t) => t[2])], [1, T.map((t) => t[3])], [2, steps(T.map((t) => t[4] / hq))], [2, r.map(roof)], [1, r.map(blue)], [1, N], [2, Y], [2, K]]);
}
// hdr: the file's header (tiles, relief: where in W each one's words start); W: its words, boxes as farRounded has them -> the file, before it is zipped a piece at a time (pieces.mjs farCuts, pack)
export function farFile(hdr, W) {
  const n = new Map(), seen = (c) => n.set(c & 65535, (n.get(c & 65535) || 0) + 1), L = farPieces(hdr); let o = 0; for (const p of L) { if (p.of) for (let i = o; i < o + p.words; i += 10) seen(W[i + 8]); o += p.words; } if (o !== W.length) throw new Error(`${W.length} words, the header tells of ${o}`);
  const wall = [...n].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([c]) => c), place = new Map(wall.map((c, i) => [c, i])); let hb = Buffer.from(JSON.stringify({ ...hdr, v: FAR_PACK.v, wall })); hb = Buffer.concat([hb, Buffer.alloc((4 - (hb.length % 4)) % 4, 32)]);
  const head = Buffer.alloc(8); head.write(FAR_PACK.tag, 0); head.writeUInt32LE(hb.length, 4); o = 0;
  return Buffer.concat([head, hb, ...L.map((p) => { const w = W.subarray(o, (o += p.words)), b = p.of ? boxes(w, p.of, place) : relief(w, p.rg[4], p.rg[5], ...reliefGrid(hdr, p.rg[0]), place); if (b.length !== p.size) throw new Error('a piece of another size than its header says'); return b; })]);
}
