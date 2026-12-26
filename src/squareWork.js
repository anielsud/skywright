// A square of the new ground opened (kern/squares.h), on a stream worker (streamWorker.js) or in place (Node): its file's bytes in, one block
// out, which the page's module and every worker's hold as it is.
// In: { a, c, far (2: its ways, 3: its parts), sea (the bake has no water of its own), z (the file) }. Out: { a, c, far, b: the block } or { a, c, far, err }.
import { build } from './buildK.js';
import { gunzipNow } from './gunzip.js';
import { putIn, outOf } from './kernMod.js';

const WHY = ['', 'cut short', 'its corners are broken', 'its triangles are broken', 'a kind of ground this game does not know', 'its kerbs or lines are broken'];
export function openSquare(z, a, c, far, sea) {
  const E = build(); if (!E) throw new Error('no WebAssembly here'); const u = gunzipNow(z); E.areset(); const p = putIn(E, u, E.aalloc), h = E.squareOpen(p, u.length, a, c, far ? 1 : 0, sea ? 1 : 0) >>> 0;
  if (!h) { const e = E.squareErr(); throw new Error(WHY[e & 255] + ((e & 255) === 4 ? ` (${e >> 8})` : '')); }
  return outOf(E, Uint8Array, h, new Uint32Array(E.memory.buffer, h, 2)[1]);
}
// what drives and walks on it (kern/ways.h): its file's bytes in, one block out
const WAY_WHY = ['', 'cut short', 'its header is broken', 'a format this game does not know', 'it is another square', 'an array is missing', 'an array is of the wrong type or length', 'it leads to something that is not there', 'its points are broken'];
export function openWays(z, a, c) {
  const E = build(); if (!E) throw new Error('no WebAssembly here'); const u = gunzipNow(z); E.areset(); const p = putIn(E, u, E.aalloc), h = E.wayOpen(p, u.length, a, c) >>> 0;
  if (!h) { const b = new Uint8Array(E.memory.buffer), q = E.wayErrAt() >>> 0; let e = q; while (b[e]) e++; const at = String.fromCharCode(...b.subarray(q, e)); throw new Error(WAY_WHY[E.wayErr()] + (at ? ` (${at})` : '')); }
  return outOf(E, Uint8Array, h, new Uint32Array(E.memory.buffer, h, 2)[1]);
}
// what stands on it, one by one (kern/parts.h): its file's bytes in, one block out. names: how many parts the index names
const PART_WHY = ['', 'cut short', 'not a file of parts', 'it is another square', 'a part the index does not name', 'its counts are broken'];
export function openParts(z, a, c, names) {
  const E = build(); if (!E) throw new Error('no WebAssembly here'); const u = gunzipNow(z); E.areset(); const p = putIn(E, u, E.aalloc), h = E.partOpen(p, u.length, a, c, names) >>> 0; if (!h) throw new Error(PART_WHY[E.partErr()]); return outOf(E, Uint8Array, h, new Uint32Array(E.memory.buffer, h, 2)[1]);
}
export const squareWorker = () => (m) => {
  if (m.type === 'forget') return null; const { a, c, far } = m;
  try { const b = far === 3 ? openParts(new Uint8Array(m.z), a, c, m.names) : far === 2 ? openWays(new Uint8Array(m.z), a, c) : openSquare(new Uint8Array(m.z), a, c, far, m.sea); return [{ type: 'square', a, c, far, b }, [b.buffer]]; } catch (e) { return [{ type: 'square', a, c, far, err: String(e?.message || e) }, []]; }
};
