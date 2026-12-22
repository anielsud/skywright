// The vehicle builder's ray casts through compiled code (kern/rays.cpp): each geometry's triangles handed over once, at its first
// cast, and dropped with it. null without it (planeDetail.js cast has the JavaScript).
import { WASM } from '../vendor/kern/rays.js';
import { KMOD, instance } from './kernMod.js';

let E, io = null, buf = null; const GEO = new WeakMap(), gone = globalThis.FinalizationRegistry ? new FinalizationRegistry((h) => E.drop(h)) : null;
const mod = () => { if (!KMOD.on || !gone) return null; if (E === undefined) E = instance('rays', WASM); return E; };
function handle(g) {
  let h = GEO.get(g); if (h !== undefined) return h; const P = g.attributes.position, ix = g.index?.array, n = (ix ? ix.length : P.count) / 3;
  if (!(P.array instanceof Float32Array) || P.isInterleavedBufferAttribute || P.itemSize !== 3 || (ix && !(ix instanceof Uint16Array || ix instanceof Uint32Array)) || n % 1) { GEO.set(g, 0); return 0; }
  const p = E.halloc(P.array.byteLength) >>> 0, i = ix ? E.halloc(ix.byteLength) >>> 0 : 0; new Float32Array(E.memory.buffer, p, P.array.length).set(P.array); if (ix) new ix.constructor(E.memory.buffer, i, ix.length).set(ix);
  h = E.add(p, i, ix ? ix.BYTES_PER_ELEMENT : 0, n) >>> 0; if (i) E.hfree(i); E.hfree(p); GEO.set(g, h); gone.register(g, h); return h;
}
// the nearest hit of geometry g nearer than best (ray: in its mesh's frame; W: the mesh's world matrix's elements; from: the
// ray's origin in the world): undefined (no compiled code for it), null (none), or the shared numbers: [..., 32: point x, y, z,
// 35: world x, y, z, 38: distance], its triangle in rayTri.t
export const rayTri = { t: 0 };
export function hitK(g, ray, W, from, cull, best) {
  if (!mod()) return undefined; const h = handle(g); if (!h) return undefined;
  if (buf !== E.memory.buffer) { buf = E.memory.buffer; io = new Float64Array(buf, E.room() >>> 0, 64); }
  const o = ray.origin, d = ray.direction; io[0] = o.x; io[1] = o.y; io[2] = o.z; io[3] = d.x; io[4] = d.y; io[5] = d.z; io.set(W, 6); io[22] = from.x; io[23] = from.y; io[24] = from.z;
  const t = E.hit(h, cull ? 1 : 0, best); if (t < 0) return null; rayTri.t = t; return io;
}
