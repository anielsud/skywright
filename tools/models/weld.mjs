// A shape with each of its points kept once (alike in every attribute, to the last bit), and an index.
import { Buffer } from 'node:buffer';
import * as THREE from 'three';
export function weld(g) {
  const A = Object.values(g.attributes), n = A[0].count, seen = new Map(), idx = new Uint32Array(n), first = [];
  for (let i = 0; i < n; i++) { let k = ''; for (const a of A) k += Buffer.from(a.array.buffer, a.array.byteOffset + i * a.itemSize * 4, a.itemSize * 4).toString('latin1'); let at = seen.get(k); if (at === undefined) { seen.set(k, (at = first.length)); first.push(i); } idx[i] = at; }
  const o = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(g.attributes)) { const z = a.itemSize, v = new Float32Array(first.length * z); first.forEach((i, j) => { for (let c = 0; c < z; c++) v[j * z + c] = a.array[i * z + c]; }); o.setAttribute(k, new THREE.BufferAttribute(v, z)); }
  o.setIndex(new THREE.BufferAttribute(first.length > 65535 ? idx : Uint16Array.from(idx), 1)); return o;
}
