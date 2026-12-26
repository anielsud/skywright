// Packed files (.gz) opened by compiled code (kern/inflate.cpp): in one go, straight into one array, at once (the browser's own
// DecompressionStream hands over 64 KB at a time, later). And files packed in pieces (tools/bake/pieces.mjs: city.bin.gz,
// farcity.bin.gz): each opened when something in it is first wanted, where it belongs in the whole.
import { WASM } from '../vendor/kern/inflate.js';
import { always, instance } from './kernMod.js';

const KEEP = 4e6; // bytes, packed and not: what more than this takes goes with its own copy of the module
let E = null;
// the module, for what else is opened there (modelPack.js): `size` bytes in and out
export const opener = (size) => (size > KEEP ? always('inflate', WASM) : (E ||= always('inflate', WASM)));
// n bytes of gzip at z into out (as long as what's in it); false: no compiled code here, or not one whole gzip of that
// as: what's in it is not yet what is wanted: { size: its bytes, put(K, from, to): made into out's by the module, false: it can't be }
function into(z, out, as = null) {
  const n = z.length, size = as ? as.size : out.length, big = n + size + (as ? out.length : 0) > KEEP, K = big ? instance('inflate', WASM) : (E ||= instance('inflate', WASM)); if (!K) return false;
  const R = K.room(), b = K.halloc(size + R) >>> 0, a = K.halloc(n + R) >>> 0; new Uint8Array(K.memory.buffer, a, n).set(z);
  let ok = K.gunzip(a, n, b, size) === size, c = b; if (ok && as) { c = K.halloc(out.length) >>> 0; ok = !!as.put(K, b, c); } if (ok) out.set(new Uint8Array(K.memory.buffer, c, out.length)); if (!big) { K.hfree(a); K.hfree(b); if (c !== b) K.hfree(c); } return ok;
}
// a file packed in pieces: its table ([bytes packed, bytes, their CRC-32] a piece), kept in the first piece's own header; null: packed whole
function table(z) { return z.length > 16 && z[3] & 4 && z[12] === 83 && z[13] === 75 ? new Uint32Array(new Uint8Array(z.subarray(16, 16 + (z[14] | (z[15] << 8)))).buffer) : null; }
// the bytes that say what's in a packed file: all of it, or of one in pieces its first piece (the table: every other's CRC-32)
export function idBytes(z) { const u = z instanceof Uint8Array ? z : new Uint8Array(z), T = table(u); return T ? u.subarray(0, T[0]) : u; }
// a file in pieces, opened: out, the whole's bytes, all 0 until asked for; need(a, b): bytes a up to b are in from now on
// (null: packed whole, or no compiled code here)
export class Pieces {
  static of(z, only = false) { const u = z instanceof Uint8Array ? z : new Uint8Array(z), T = table(u); return T && (E ||= instance('inflate', WASM)) ? new Pieces(u, T, only) : null; }
  constructor(z, T, only) { /* (only: its first piece, till it is remade) */
    const n = (this.n = T.length / 3); this.z = z; this.zAt = new Uint32Array(n + 1); this.at = new Uint32Array(n + 1); this.in = new Uint8Array(n); this.left = n;
    for (let i = 0; i < n; i++) { this.zAt[i + 1] = this.zAt[i] + T[i * 3]; this.at[i + 1] = this.at[i] + T[i * 3 + 1]; }
    this.out = new Uint8Array(this.at[only ? 1 : n]);
  }
  // every piece after the first holds something packed further: L, a piece each { size, put: as into's as, bytes: how many are made of it }. The whole is from now on what comes of them
  remade(L) {
    if (L.length !== this.n - 1 || L.some((p, i) => p.size !== this.at[i + 2] - this.at[i + 1])) throw new Error('its pieces are not those its header tells of');
    this.need(0, 1); const head = this.out; this.as = [null, ...L]; L.forEach((p, i) => { this.at[i + 2] = this.at[i + 1] + p.bytes; }); this.out = new Uint8Array(this.at[this.n]); this.out.set(head);
  }
  // (where the piece byte a is in ends)
  end(a) { let i = 1; while (i < this.n && this.at[i] <= a) i++; return this.at[i]; }
  need(a, b) {
    if (!this.left || b <= a) return; const { at } = this; let i = 0, h = this.n - 1; while (i < h) { const m = (i + h + 1) >> 1; if (at[m] <= a) i = m; else h = m - 1; }
    for (; i < this.n && at[i] < b; i++) if (!this.in[i]) { this.in[i] = 1; if (!into(this.z.subarray(this.zAt[i], this.zAt[i + 1]), this.out.subarray(at[i], at[i + 1]), this.as?.[i])) throw new Error(`piece ${i} of a packed file is broken`); if (!--this.left) this.z = null; }
  }
}
// gzip's bytes -> what's in it, a Uint8Array with a buffer of its own
export async function gunzip(z) {
  const u = z instanceof Uint8Array ? z : new Uint8Array(z), P = Pieces.of(u); if (P) { P.need(0, P.out.length); return P.out; }
  const n = u.length, size = n < 18 ? 0 : new DataView(u.buffer, u.byteOffset + n - 4, 4).getUint32(0, true), out = size && size < n * 1040 && !table(u) ? new Uint8Array(size) : null;
  return out && into(u, out) ? out : new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
// the same at once, for what can't wait; a broken file throws
export function gunzipNow(z) {
  const n = z.length, size = n < 18 || z[0] !== 31 || z[1] !== 139 ? 0 : new DataView(z.buffer, z.byteOffset + n - 4, 4).getUint32(0, true), out = size && size < n * 1040 ? new Uint8Array(size) : null;
  if (!out || !into(z, out)) throw new Error('not a whole packed file'); return out;
}
// a fetched .gz's contents (an ArrayBuffer)
export async function gunzipped(r) { if (!r.ok) throw new Error(`${r.url} ${r.status}`); return (await gunzip(await r.arrayBuffer())).buffer; }
// a record file (a 4 letter tag, uint32 header length, JSON header, then 16-bit words): { hdr, n: its words, u, s: them unsigned
// and signed, need(a, b): words a up to b are in from now on, end(a): where the piece word a is in ends; U, S: the same two with every word in }
// pieces(hdr): the words are packed further, a piece at a time (Pieces remade); such a file is always in pieces
export async function openWords(z, tag, pieces = null) {
  const P = Pieces.of(z, !!pieces); let B = P ? P.out : await gunzip(z); P?.need(0, 8);
  if (String.fromCharCode(...B.subarray(0, 4)) !== tag) throw new Error(`${tag}: bad header`);
  const hl = new DataView(B.buffer, B.byteOffset).getUint32(4, true), o = 8 + hl; P?.need(0, o); const hdr = JSON.parse(new TextDecoder().decode(B.subarray(8, o))); if (pieces) { if (!P) throw new Error('not in pieces'); P.remade(pieces(hdr)); B = P.out; } const n = (B.length - o) >> 1;
  if (o % 2) { P?.need(0, B.length); const b = new Uint8Array(B.subarray(o)).buffer; return { hdr, n, u: new Uint16Array(b, 0, n), s: new Int16Array(b, 0, n), need() {}, end() { return n; }, get U() { return this.u; }, get S() { return this.s; } }; }
  return { hdr, n, u: new Uint16Array(B.buffer, B.byteOffset + o, n), s: new Int16Array(B.buffer, B.byteOffset + o, n), need(a, b) { P?.need(o + a * 2, o + b * 2); }, end(a) { return P ? Math.min(n, Math.floor((P.end(o + a * 2) - o) / 2)) : n; }, get U() { this.need(0, n); return this.u; }, get S() { this.need(0, n); return this.s; } };
}
