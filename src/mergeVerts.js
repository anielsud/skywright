// three's mergeVertices (vendor/addons/BufferGeometryUtils.js) through the compiled module (kern/vehicle.cpp weld): the same
// geometry, every value and index (tools/test/mergeverts.js). three's makes a string of each vertex's numbers and looks it
// up; here they're compared as numbers. What it can't take (morphs, interleaved or odd arrays, no compiled code) goes to three's.
import * as THREE from 'three';
import { mergeVertices as three } from '../vendor/addons/BufferGeometryUtils.js';
import { weldK } from './vehicleK.js';

export function mergeVertices(g, tolerance = 1e-4) {
  const names = Object.keys(g.attributes), A = names.map((k) => g.attributes[k]), ix = g.index, nv = g.attributes.position.count, n = ix ? ix.count : nv;
  if (!n || Object.keys(g.morphAttributes).length || A.some((a) => a.isInterleavedBufferAttribute || a.count !== nv || a.itemSize > 4 || !(a.array instanceof Float32Array)) || (ix && !(ix.array instanceof Uint16Array || ix.array instanceof Uint32Array))) return three(g, tolerance);
  tolerance = Math.max(tolerance, Number.EPSILON); const mul = 10 ** Math.log10(1 / tolerance), R = weldK(A, ix, n, nv, mul, tolerance * 0.5 * mul); if (!R) return three(g, tolerance);
  const out = new THREE.BufferGeometry(), F = R.first, m = F.length; out.name = g.name; out.userData = g.userData; for (const q of g.groups) out.addGroup(q.start, q.count, q.materialIndex);
  A.forEach((a, k) => { const w = a.itemSize, s = a.array, d = new Float32Array(m * w); for (let v = 0, o = 0; v < m; v++) { const i = F[v] * w; for (let c = 0; c < w; c++) d[o++] = s[i + c]; } out.setAttribute(names[k], new a.constructor(d, w, a.normalized)); });
  if (g.boundingBox) out.boundingBox = g.boundingBox.clone(); if (g.boundingSphere) out.boundingSphere = g.boundingSphere.clone(); out.drawRange.start = g.drawRange.start; out.drawRange.count = g.drawRange.count;
  let top = 0; for (let i = 0; i < n; i++) if (R.remap[i] > top) top = R.remap[i]; out.setIndex(new THREE.BufferAttribute(top >= 65535 ? R.remap : Uint16Array.from(R.remap), 1)); return out;
}
