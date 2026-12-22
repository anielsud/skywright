// Node suite: threeFast.js's vertex normals, bounds and transforms are three's own, every bit, on every mesh of a preset
// and on the odd cases (a corner used twice, an empty geometry, a point without area, a mirroring matrix).
import * as THREE from 'three';
import { ORIG } from '../../src/threeFast.js';
import { buildDesign } from '../../src/hangar.js';
export const nodeSuite = { files: ['src/threeFast.js', 'vendor/three.module.min.js', 'tools/test/threefast.js'] };
export function cases({ presets }) { return [{ id: 'odd shapes' }, ...['Kestrel'].filter((n) => presets.some((p) => p.name === n)).map((id) => ({ id, cost: 2 }))]; }
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i] || (v !== v && b[i] !== b[i]));
export function runCase(c, { presets }) {
  const L = [], bad = [];
  if (c.id === 'odd shapes') {
    const g = (p, ix) => { const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); if (ix) G.setIndex(ix); return G; };
    L.push(g([0, 0, 0, 1, 0, 0, 0, 1, 0], [0, 1, 1, 0, 1, 2]), g([]), g([1, 1, 1, 1, 1, 1, 1, 1, 1]), g([0, 0, 0, 1, 0, 0, 0, 1, 0, 9, 9, 9], [0, 1, 2]), new THREE.TorusKnotGeometry(3, 1, 60, 9), new THREE.SphereGeometry(2).toNonIndexed());
  } else { const root = new THREE.Group(); buildDesign(structuredClone(presets.find((d) => d.name === c.id)), root); root.updateMatrixWorld(true); let posed = 0; root.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh) L.push(o.geometry); if (!o.isSkinnedMesh) return; posed++; o.boundingBox = null; o.computeBoundingBox(); const b = o.boundingBox.clone(); ORIG.skinBox.call(o); if (!o.boundingBox.equals(b)) bad.push('a posed figure\'s box'); }); if (!posed) bad.push('no figure'); }
  const M = new THREE.Matrix4().compose(new THREE.Vector3(3, -2, 0.7), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, 1.2, -0.8)), new THREE.Vector3(-1.3, 0.8, 2)), Nm = new THREE.Matrix3().getNormalMatrix(M);
  for (const g of L) {
    const a = g.clone(), b = ORIG.clone.call(g); if (a.type !== b.type || JSON.stringify(Object.keys(a.parameters || {})) !== JSON.stringify(Object.keys(b.parameters || {})) || !same(a.attributes.position.array, b.attributes.position.array) || !!a.index !== !!b.index || (a.index && !same(a.index.array, b.index.array))) bad.push('clone'); a.computeVertexNormals(); ORIG.normals.call(b); if (!same(a.attributes.normal.array, b.attributes.normal.array)) bad.push('normals');
    for (const [k, f] of [['boundingBox', 'box'], ['boundingSphere', 'sphere']]) { a[k] = b[k] = null; if (!a.attributes.position.count) continue; f === 'box' ? a.computeBoundingBox() : a.computeBoundingSphere(); ORIG[f].call(b); if (!a[k].equals(b[k])) bad.push(k); }
    a.attributes.position.applyMatrix4(M); ORIG.matrix.call(b.attributes.position, M); if (!same(a.attributes.position.array, b.attributes.position.array)) bad.push('applyMatrix4');
    a.attributes.normal.applyNormalMatrix(Nm); ORIG.normalMatrix.call(b.attributes.normal, Nm); if (!same(a.attributes.normal.array, b.attributes.normal.array)) bad.push('applyNormalMatrix');
  }
  return [{ name: `${c.id}: the fast vertex helpers are three's, every bit`, ok: L.length > 0 && !bad.length, why: bad.length ? `${bad.length} differ: ${[...new Set(bad)].join(', ')}` : `${L.length} geometries` }];
}
