// Node suite: threeFast.js's vertex normals, bounds and transforms are three's own, every bit, on every mesh of a preset
// and on the odd cases (a corner used twice, an empty geometry, a point without area, a mirroring matrix).
import * as THREE from 'three';
import { ORIG, floatsOf } from '../../src/threeFast.js';
import { Bundle } from '../../src/bundle.js';
import { shapeOf } from '../../src/gather.js';
import { objects } from './objects.js';
import { Aircraft, REALISM } from '../../src/aircraft.js';
export const nodeSuite = { files: ['src/threeFast.js', 'src/bundle.js', 'vendor/three.module.min.js', 'tools/test/threefast.js'] };
export function cases({ presets }) { return [{ id: 'odd shapes' }, ...['Kestrel'].filter((n) => presets.some((p) => p.name === n)).map((id) => ({ id, cost: 2 }))]; }
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i] || (v !== v && b[i] !== b[i]));
export function runCase(c, { presets }) {
  const L = [], bad = [];
  if (c.id === 'odd shapes') {
    const g = (p, ix) => { const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); if (ix) G.setIndex(ix); return G; };
    L.push(g([0, 0, 0, 1, 0, 0, 0, 1, 0], [0, 1, 1, 0, 1, 2]), g([]), g([1, 1, 1, 1, 1, 1, 1, 1, 1]), g([0, 0, 0, 1, 0, 0, 0, 1, 0, 9, 9, 9], [0, 1, 2]), new THREE.TorusKnotGeometry(3, 1, 60, 9), new THREE.SphereGeometry(2).toNonIndexed());
  } else { const d = presets.find((q) => q.name === c.id), { root } = objects(d), ac = new Aircraft(structuredClone(d), REALISM.pilot); for (const q of ac.built.crew) root.add(q.root); root.updateMatrixWorld(true); let posed = 0; root.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh) L.push(o.geometry); if (!o.isSkinnedMesh) return; posed++; o.boundingBox = null; o.computeBoundingBox(); const b = o.boundingBox.clone(); ORIG.skinBox.call(o); if (!o.boundingBox.equals(b)) bad.push('a posed figure\'s box'); }); if (!posed) bad.push('no figure'); }
  if (c.id === 'odd shapes') { /* (every kind of attribute, read a number at a time and all at once) */
    for (const T of [Float32Array, Uint8Array, Uint8ClampedArray, Int8Array, Uint16Array, Int16Array, Uint32Array, Int32Array]) for (const nm of [false, true]) for (const il of [false, true]) for (const k of [2, 3, 4]) {
      if (nm && T === Uint8ClampedArray) continue; /* (three has no such) */
      const w = 3, st = 5, n = 40, raw = T.from({ length: n * st + 8 }, (_, i) => (i % 7 === 0 ? -128 : i % 5 === 0 ? 2147483647 : (i * 7919) % 251 - (T.name.startsWith('U') ? 0 : 120))); if (T === Int16Array) raw[3] = -32768; if (T === Int32Array) raw[4] = -2147483648;
      const a = il ? new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(raw, st), w, 1, nm) : new THREE.BufferAttribute(raw, w, nm), m = il ? n - 1 : n;
      if (!same(floatsOf(a, k, m), Float32Array.from({ length: m * k }, (_, i) => a.getComponent((i / k) | 0, i % k)))) bad.push(`floatsOf ${T.name}${nm ? ' normalized' : ''}${il ? ' interleaved' : ''} ${k}`); }
  }
  const M = new THREE.Matrix4().compose(new THREE.Vector3(3, -2, 0.7), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, 1.2, -0.8)), new THREE.Vector3(-1.3, 0.8, 2)), Nm = new THREE.Matrix3().getNormalMatrix(M);
  for (const g of L) {
    const a = g.clone(), b = ORIG.clone.call(g); if (a.type !== g.type || JSON.stringify(Object.keys(a.parameters || {})) !== JSON.stringify(Object.keys(g.parameters || {})) || !same(a.attributes.position.array, b.attributes.position.array) || !!a.index !== !!b.index || (a.index && !same(a.index.array, b.index.array))) bad.push('clone'); a.computeVertexNormals(); ORIG.normals.call(b); if (!same(a.attributes.normal.array, b.attributes.normal.array)) bad.push('normals');
    for (const [k, f] of [['boundingBox', 'box'], ['boundingSphere', 'sphere']]) { a[k] = b[k] = null; if (!a.attributes.position.count) continue; f === 'box' ? a.computeBoundingBox() : a.computeBoundingSphere(); ORIG[f].call(b); if (!a[k].equals(b[k])) bad.push(k); }
    a.attributes.position.applyMatrix4(M); ORIG.matrix.call(b.attributes.position, M); if (!same(a.attributes.position.array, b.attributes.position.array)) bad.push('applyMatrix4');
    a.attributes.normal.applyNormalMatrix(Nm); ORIG.normalMatrix.call(b.attributes.normal, Nm); if (!same(a.attributes.normal.array, b.attributes.normal.array)) bad.push('applyNormalMatrix');
  }
  for (const ix of [true, false]) { // a Bundle of them (src/bundle.js): the arrays and places three's own batch of them has, a box round every corner (three's: round those the triangles use)
    const T = L.filter((g) => g.attributes.position.count && !!g.index === ix && g.attributes.position.array instanceof Float32Array).map((g) => { const o = new THREE.BufferGeometry(); o.setAttribute('position', g.attributes.position); if (g.index) o.setIndex(g.index); return o; }); if (!T.length) continue;
    const mine = new Bundle(null, T.map(shapeOf), T.map((_, i) => i)), its = new THREE.BatchedMesh(T.length, T.reduce((s, g) => s + g.attributes.position.count, 0), ix ? T.reduce((s, g) => s + g.index.count, 0) : undefined); for (const g of T) its.addGeometry(g);
    const b = new THREE.Box3(); if (!same(mine.geometry.attributes.position.array, its.geometry.attributes.position.array) || (ix && !same(Uint32Array.from(mine.geometry.index.array), Uint32Array.from(its.geometry.index.array))) || its._geometryInfo.some((q, i) => { const s = mine.shapes[i]; return s.vs !== q.vertexStart || s.vc !== q.vertexCount || (ix && (s.is !== q.indexStart || s.ic !== q.indexCount || !mine.box(i, b).containsBox(its.getBoundingBoxAt(i, new THREE.Box3())))); })) bad.push('a bundle');
  }
  return [{ name: `${c.id}: the fast vertex helpers are three's, every bit`, ok: L.length > 0 && !bad.length, why: bad.length ? `${bad.length} differ: ${[...new Set(bad)].join(', ')}` : `${L.length} geometries` }];
}
