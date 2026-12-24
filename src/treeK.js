// A vehicle's tree of pieces handed to the works (kern/tree.cpp): its objects as nodes, each after what it's on, and their meshes, whose shapes are read
// where they lie. What a job makes of it stays there, as shapes of the works' own (worksK.js Lying).
import * as THREE from 'three';
import { works, put, attr, Lying } from './worksK.js';

export const RIGID = 1, STOP = 2, SEEN = 4; // (kern/tree.cpp)
const NAMES = ['position', 'normal', 'uv', 'uv1', 'cabinLight', 'cabinSun', 'cabinLamp'], TYPES = [Float32Array, Uint8Array, Int8Array, Uint16Array, Int16Array]; // (both in the compiled code's order)

// all under `roots` (their world places up to date) in one: say(o) -> its bits (RIGID, STOP, SEEN); leaf(o) -> { paint, kit } of a mesh, or null: not one to be merged.
// Then every rigid one's meshes joined, one for each paint: -> [{ on: the object, of: its first mesh, geometry }], and the meshes that went into them
export function merged(roots, say, leaf, spots) {
  const E = works(), N = [], T = [], L = [], from = []; E.areset();
  const add = (o, up) => { const how = say(o), i = N.length, d = how & STOP || !(how & SEEN) ? null : leaf(o); N.push(o); T.push(up, how, d ? from.length : -1, 0); if (d) { from.push(o); const g = d.g, ix = g.index, A = g.attributes; L.push(i, d.paint, d.kit, put(E, ix), ix ? ix.array.BYTES_PER_ELEMENT : 0, ix ? ix.count : A.position.count, A.position.count, 0, ...NAMES.flatMap((k) => attr(E, A[k]))); } for (const c of o.children) add(c, i); };
  for (const o of roots) add(o, -1);
  const W = new Float64Array(N.length * 16); N.forEach((o, i) => W.set(o.matrixWorld.elements, i * 16));
  const l = put(E, Int32Array.from(L)), q = E.merge(put(E, Int32Array.from(T)), N.length, put(E, W), l, from.length, put(E, Float32Array.from(spots))) >>> 0, [n, at] = new Uint32Array(E.memory.buffer, q, 2), z = 5 + NAMES.length * 4, I = new Uint32Array(E.memory.buffer, at, n * z).slice(), took = new Int32Array(E.memory.buffer, l, L.length);
  const gone = from.filter((_, i) => took[i * (L.length / from.length) + 7]);
  return { gone, made: Array.from({ length: n }, (_, j) => { const [on, of, nv, ni, ix, ...a] = I.subarray(j * z, j * z + z), g = new THREE.BufferGeometry(); g.setIndex(new Lying(E, nv > 65535 ? Uint32Array : Uint16Array, ix, ni, 1));
    NAMES.forEach((k, i) => { const [p, w, type, norm] = a.slice(i * 4, i * 4 + 4); if (p) g.setAttribute(k, new Lying(E, TYPES[type], p, nv * w, w, !!norm)); }); return { on: N[on], of: from[of], geometry: g }; }) };
}
