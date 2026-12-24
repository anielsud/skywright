// Shapes gathered into one: each placed, mirrored, doubled or thinned out as it's joined, in one pass from where it lies (kern/vehicle.cpp gather;
// what it makes stays in the works: worksK.js). A vehicle's pieces that share a material (bundle.js), those that move together (planeDetail.js
// mergeStatic), a parked model's (traffic.js).
//
// A shape here is { A, ix, two, turn, mirror, thin, m, nm }:
//   A       its attributes by name: each a BufferAttribute, or one value for every vertex of it (same)
//   ix      its index, if it has one
//   two     joined twice, the second time facing the other way (its winding reversed, its normals negated)
//   turn    its winding reversed
//   mirror  its x negated (with turn: what a mirrored mesh shows, its place then without the mirror)
//   thin    only the vertices its corners use
//   m, nm   its place and its normals' (elements of a Matrix4 and a Matrix3), or as it lies
import * as THREE from 'three';
import { works, put, attr, nums, Lying, KIND } from './worksK.js';

// one value for every vertex (c: as it reads, so 0 to 1 where the attribute is a normalized one); like: an attribute it's to be stored as
export const same = (c, like) => ({ c, itemSize: like?.itemSize ?? c.length, array: like ? { constructor: like.array.constructor } : FLOATS, normalized: like?.normalized ?? false });
const FLOATS = { constructor: Float32Array }, KINDS = { position: 1, normal: 2, cabinSun: 3 }, NONE = [0, 0, 0, 0];
export const shapeOf = (g) => ({ A: g.attributes, ix: g.index });

// -> { geometry, shapes: where each lies in it: first vertex and how many, first corner and how many, lent: some of its arrays are the shape's own }
export function gather(L) {
  const E = works(), np = L.length, names = Object.keys(L[0].A), one = np === 1 && !['two', 'mirror', 'turn', 'thin', 'm'].some((k) => L[0][k]); E.areset();
  const rec = L.flatMap((q) => { const nv = q.A.position.count, x = put(E, q.ix); return [x, q.ix ? q.ix.array.BYTES_PER_ELEMENT : 0, q.ix ? q.ix.count : nv, nv, (q.two ? 1 : 0) | (q.turn ? 2 : 0) | (q.mirror ? 4 : 0) | (q.thin ? 8 : 0), q.m ? nums(E, q.m) : 0, q.nm ? nums(E, q.nm) : 0, 0, 0, 0, 0, 0]; });
  const P = put(E, Int32Array.from(rec)), out = new THREE.BufferGeometry(); let lent = false, points = 0;
  const G = E.gather(P, np) >>> 0, [nv, ni, ix] = new Uint32Array(E.memory.buffer, G, 3), R = new Int32Array(E.memory.buffer, P, np * 12), shapes = L.map((q, i) => { const t = q.two ? 2 : 1; return { vs: R[i * 12 + 7], vc: R[i * 12 + 9] * t, is: R[i * 12 + 8], ic: R[i * 12 + 2] * t }; });
  if (one && L[0].ix) { out.setIndex(L[0].ix); E.hfree(ix); lent = true; } else out.setIndex(new Lying(E, nv > 65535 ? Uint32Array : Uint16Array, ix, ni, 1));
  for (const k of ['position', ...names.filter((n) => n !== 'position')]) {
    const S = L.map((q) => q.A[k]), a = S.find(Boolean), z = a.itemSize, kind = KINDS[k] || 0; if (one && !a.c) { out.setAttribute(k, a); lent = true; continue; }
    // (stored as they all are; as floats where they aren't alike, or are placed)
    const T = kind < 3 && kind && L.some((q) => q.m) || S.some((b) => !b || b.isInterleavedBufferAttribute || b.array.constructor !== a.array.constructor || b.itemSize !== z || b.normalized !== a.normalized) || !KIND.has(a.array.constructor) ? Float32Array : a.array.constructor, norm = T !== Float32Array && a.normalized;
    const F = new Float32Array(np * 8), I = new Int32Array(F.buffer); S.forEach((b, i) => { I.set(b && !b.c ? attr(E, b) : NONE, i * 8); if (b?.c) F.set(b.c, i * 8 + 4); }); const s = put(E, F); if (kind === 1) points = s;
    out.setAttribute(k, new Lying(E, T, E.strand(P, np, s, points, nv, z, kind, KIND.get(T), norm ? 1 : 0) >>> 0, nv * z, z, norm));
  }
  return { geometry: out, shapes, lent };
}

// a palette's colours as a shape's own, per vertex (acBatch.js paletteOf: its maps, its material): { color, pvRM }, or null where a triangle spans two of its texels
let LIN = null;
export function dyed(A, ix, uv, m, P) {
  const E = works(), nv = A.position.count; E.areset(); LIN ||= Float64Array.from({ length: 256 }, (_, b) => { const x = b / 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); // (an sRGB texel as the GPU decodes it)
  const u = put(E, Int32Array.from(attr(E, uv))), x = put(E, ix), t = put(E, Int32Array.from([P.map, P.roughnessMap, P.metalnessMap].flatMap((p) => (p ? [put(E, p.d), p.W, p.H, p.t.flipY ? 1 : 0, p.t.colorSpace === THREE.SRGBColorSpace ? 1 : 0] : [0, 0, 0, 0, 0]))));
  const o = E.palette(u, nv, x, ix ? ix.array.BYTES_PER_ELEMENT : 0, ix ? ix.count : nv, t, put(E, LIN), nums(E, [m.color.r, m.color.g, m.color.b, m.roughness, m.metalness])) >>> 0; if (!o) return null;
  const [c, r] = new Uint32Array(E.memory.buffer, o, 2); return { color: new Lying(E, Float32Array, c, nv * 3, 3), pvRM: new Lying(E, Float32Array, r, nv * 2, 2) };
}
