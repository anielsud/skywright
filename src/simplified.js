// meshoptimizer's simplification of a mesh (simplifyWithAttributes), its answer kept by what it was asked: the same parts are
// simplified again and again (a flight's plane as in the hangar, the same plane parked and in the pattern, both engines of a
// twin: more than a quarter of a New York start's triangles). The last KEEP_BYTES of answers.
import { MeshoptSimplifier } from '../vendor/addons/meshopt_simplifier.module.js';

const kept = new Map(), KEEP_BYTES = 6e6; let bytes = 0;
export const simplifyStats = { asked: 0, kept: 0 };
/* two hashes of the numbers' bits side by side (64 bits with the counts: two meshes never share a key) */
function hash(A, h) { const u = new Uint32Array(A.buffer, A.byteOffset, A.byteLength >> 2); let a = h[0], b = h[1]; for (let i = 0; i < u.length; i++) { const v = u[i]; a = Math.imul(a ^ v, 16777619); b = Math.imul(b + v, 0x9E3779B1) ^ (b >>> 15); } h[0] = a; h[1] = b; }
// ix: Uint32Array; pos: 3 numbers a vertex; attr: `stride` numbers a vertex, weighed by weights; err; flags: meshoptimizer's.
// Returns the new index (not to be changed: it is the kept one)
export function simplifyMesh(ix, pos, attr, stride, weights, err, flags) {
  const h = [0x811c9dc5 | 0, 0x1234567]; hash(ix, h); hash(pos, h); hash(attr, h);
  const key = `${ix.length},${pos.length},${h[0]},${h[1]},${err},${weights.join()},${flags.join()}`; let r = kept.get(key); simplifyStats.asked++;
  if (r) { simplifyStats.kept++; kept.delete(key); kept.set(key, r); return r; }
  [r] = MeshoptSimplifier.simplifyWithAttributes(ix, pos, 3, attr, stride, weights, null, 0, err, flags);
  kept.set(key, r); bytes += r.byteLength; for (const [k, v] of kept) { if (bytes <= KEEP_BYTES) break; kept.delete(k); bytes -= v.byteLength; }
  return r;
}
