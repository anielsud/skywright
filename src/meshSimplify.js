// A mesh's geometry simplified until its surface would move by up to `err` metres (meshoptimizer's edge collapse,
// normals weighed in so creases keep their shape), the same way crewLod.js thins a crew figure (#458). Its vertices
// are kept (welded first when it has no index: mergeVertices joins only vertices alike in every attribute, so uv
// and normal seams stay seams); only the index is new, every attribute is the source's.
import * as THREE from 'three';
import { MeshoptSimplifier } from '../vendor/addons/meshopt_simplifier.module.js';
import { view } from './worksK.js';
import { simplifyMesh } from './simplified.js';
import { mergeVertices } from './mergeVerts.js';

await MeshoptSimplifier.ready;

// g: a BufferGeometry with a position (itemSize 3); returns g itself when nothing would go, else a new geometry
export function simplifyGeometry(g, err) {
  if (g.morphAttributes?.position?.length || g.groups.length > 1) return g; // (morphs and material groups: as they are)
  const src = g.index ? g : mergeVertices(g), P = src.attributes.position, N = src.attributes.normal, n = P.count;
  if (P.itemSize !== 3 || n < 64) return g;
  const pos = P.array instanceof Float32Array && !P.isInterleavedBufferAttribute ? P : Float32Array.from({ length: n * 3 }, (_, k) => P.getComponent(Math.floor(k / 3), k % 3));
  let ix;
  if (N) {
    const plain = N.array instanceof Float32Array && !N.isInterleavedBufferAttribute, attr = plain ? N : new Float32Array(n * 3); if (!plain) for (let i = 0; i < n; i++) { attr[i * 3] = N.getX(i); attr[i * 3 + 1] = N.getY(i); attr[i * 3 + 2] = N.getZ(i); }
    ix = simplifyMesh(new Uint32Array(src.index.array), pos, attr, 3, [0.02, 0.02, 0.02], err, ['ErrorAbsolute']);
  } else [ix] = MeshoptSimplifier.simplify(new Uint32Array(src.index.array), view(pos), 3, 0, err, ['ErrorAbsolute']);
  if (ix.length >= src.index.count * 0.95) return g; // (next to nothing saved: the source, no second copy)
  const r = new THREE.BufferGeometry();
  for (const k of Object.keys(src.attributes)) r.setAttribute(k, src.attributes[k]);
  r.setIndex(new THREE.BufferAttribute(n > 65535 ? ix.slice() : Uint16Array.from(ix), 1));
  return r;
}
