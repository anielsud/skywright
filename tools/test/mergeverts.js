// Node suite: src/mergeVerts.js (kern/vehicle.cpp weld) makes three's mergeVertices' geometry, every value and index, on parts'
// meshes, indexed and not, at a fine and a coarse tolerance; and what it leaves to three's comes out as three's.
import * as THREE from 'three';
import { mergeVertices as three } from '../../vendor/addons/BufferGeometryUtils.js';
import { mergeVertices } from '../../src/mergeVerts.js';
import { PARTS } from '../../src/parts.js';
export const nodeSuite = { files: ['src/mergeVerts.js', 'src/vehicleK.js', 'kern/vehicle.cpp', 'vendor/kern/works.js', 'kern/works.cpp', 'src/worksK.js', 'vendor/addons/BufferGeometryUtils.js', 'tools/test/mergeverts.js'] };
export const cases = () => [{ id: 'odd shapes' }, { id: 'parts', cost: 2 }];
const same = (a, b) => a.length === b.length && a.constructor === b.constructor && a.every((v, i) => Object.is(v, b[i]));
export function runCase(c) {
  const L = [], bad = [];
  if (c.id === 'odd shapes') {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1e9, -1e9, 3e7, NaN, 0, -0, 0, 0, 0, 1e9, -1e9, 3e7, -1e-5, 1e-5, 4e-5], 3)); L.push(g);
    const m = new THREE.SphereGeometry(1, 8, 6); m.morphAttributes.position = [m.attributes.position.clone()]; const u = new THREE.BoxGeometry().toNonIndexed(); u.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(36 * 3), 3, true)); L.push(m, u, new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([], 3)), new THREE.TorusKnotGeometry(3, 1, 120, 12).toNonIndexed());
  } else Object.keys(PARTS).filter((_, i) => i % 9 === 0).forEach((id) => PARTS[id].build(PARTS[id].color).traverse((m) => { if (m.isMesh && m.geometry.attributes.position.count) L.push(m.geometry, ...(m.geometry.index ? [m.geometry.toNonIndexed()] : [])); }));
  for (const g of L) for (const t of [1e-4, 1e-2]) { const a = three(g, t), b = mergeVertices(g, t); if (!same(a.index.array, b.index.array)) bad.push('index'); if (Object.keys(a.attributes).join() !== Object.keys(b.attributes).join()) bad.push('names'); else for (const k in a.attributes) if (!same(a.attributes[k].array, b.attributes[k].array)) bad.push(k); }
  return [{ name: `${c.id}: vertices joined as three's mergeVertices`, ok: L.length > 0 && !bad.length, why: bad.length ? `${bad.length} differ: ${[...new Set(bad)].join(', ')}` : `${L.length} geometries` }];
}
