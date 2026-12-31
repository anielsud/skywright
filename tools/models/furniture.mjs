// What stands about on New York's sidewalks and in the Jungfrau's villages (alp.glb, tex/alpstreet.webp: street/alp.py) (kern/people.h street, lane, src/gfx/layers/furniture.js), kept in assets/models/places.bin.gz (bake.mjs): tools/models/made/street/street.glb, a shape a name, all of
// them wearing tex/street.webp. street/make.py makes both; a shape can be changed in a 3D tool instead (made/README.md).
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { readGlb } from './glb.mjs';

export function furniture() {
  const out = {};
  for (const file of ['street', 'alp']) for (const { name, mesh } of readGlb(readFileSync(new URL(`./made/street/${file}.glb`, import.meta.url)), { pictures: true }).nodes) {
    if (!mesh) continue; const { position: P, normal: N, uv: U, color: C } = mesh.geometry.attributes, I = mesh.geometry.index, n = P.count, r = (v, k) => Math.round(v * k) / k, g = new THREE.BufferGeometry();
    if (!I || !U || !C || n > 65535) throw new Error(`${file}.glb, ${name}: ${n} corners, and it needs triangles, a picture's places and colours`); const put = (k, z, f) => g.setAttribute(k, new THREE.BufferAttribute(Float32Array.from({ length: n * z }, (_, i) => f(i)), z));
    put('position', 3, (i) => r(P.array[i], 2000)); put('normal', 3, (i) => r(N.array[i], 200)); put('uv', 2, (i) => r(i % 2 ? 1 - U.array[i] : U.array[i], 8192)); /* (glb.mjs turned its rows over) */ put('color', 3, (i) => r(C.getX((i / 3) | 0), 100)); g.setIndex(new THREE.BufferAttribute(Uint16Array.from(I.array), 1)); out[name] = g;
  }
  return out;
}
