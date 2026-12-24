// A square of the new ground opened (kern/squares.h), on a stream worker (streamWorker.js) or in place (Node): its file's bytes in, one block
// out, which the page's module and every worker's hold as it is.
// In: { a, c, far, sea (the bake has no water of its own), z (the file) }. Out: { a, c, far, b: the block } or { a, c, far, err }.
import { build } from './buildK.js';
import { gunzipNow } from './gunzip.js';
import { putIn, outOf } from './kernMod.js';

const WHY = ['', 'cut short', 'its corners are broken', 'its triangles are broken', 'a kind of ground this game does not know', 'its kerbs or lines are broken'];
export function openSquare(z, a, c, far, sea) {
  const E = build(); if (!E) throw new Error('no WebAssembly here'); const u = gunzipNow(z); E.areset(); const p = putIn(E, u, E.aalloc), h = E.squareOpen(p, u.length, a, c, far ? 1 : 0, sea ? 1 : 0) >>> 0;
  if (!h) { const e = E.squareErr(); throw new Error(WHY[e & 255] + ((e & 255) === 4 ? ` (${e >> 8})` : '')); }
  return outOf(E, Uint8Array, h, new Uint32Array(E.memory.buffer, h, 2)[1]);
}
export const squareWorker = () => (m) => {
  if (m.type === 'forget') return null; const { a, c, far } = m;
  try { const b = openSquare(new Uint8Array(m.z), a, c, far, m.sea); return [{ type: 'square', a, c, far, b }, [b.buffer]]; } catch (e) { return [{ type: 'square', a, c, far, err: String(e?.message || e) }, []]; }
};
