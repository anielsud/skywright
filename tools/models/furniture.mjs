// New York's street furniture (src/crowd.js, gfx/layers/furniture.js), kept in assets/models/places.bin.gz (bake.mjs): the bench, the hydrant, the litter basket.
import * as THREE from 'three';
import { mergeGeometries } from '../../vendor/addons/BufferGeometryUtils.js';
import { weld } from './weld.mjs';

const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const coloured = (g, hex) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
// a park bench facing +z (the person sitting at its middle): New York's Central Park "settee", slats on cast-iron ends, seat 0.45 m
function bench() {
  const W = 1.8, wood = 0x6b4a2e, iron = 0x26282b, G = [];
  for (let k = 0; k < 3; k++) G.push(coloured(box(W, 0.035, 0.1, 0, 0.44, -0.12 + k * 0.12), wood));
  for (let k = 0; k < 2; k++) G.push(coloured(box(W, 0.09, 0.03, 0, 0.6 + k * 0.14, -0.27 - k * 0.03).rotateX(0), wood));
  for (const x of [-W / 2 + 0.08, W / 2 - 0.08]) { G.push(coloured(box(0.05, 0.44, 0.06, x, 0.22, 0.12), iron), coloured(box(0.05, 0.85, 0.06, x, 0.42, -0.25), iron), coloured(box(0.05, 0.04, 0.42, x, 0.42, -0.05), iron)); }
  return mergeGeometries(G);
}
// a fire hydrant (NYC's: red-silver body, two side nozzles), 0.8 m
function hydrant() {
  const red = 0xa82a22, G = [coloured(new THREE.CylinderGeometry(0.13, 0.15, 0.08, 8).translate(0, 0.04, 0), red), coloured(new THREE.CylinderGeometry(0.1, 0.11, 0.55, 8).translate(0, 0.35, 0), red), coloured(new THREE.CylinderGeometry(0.06, 0.11, 0.14, 8).translate(0, 0.69, 0), 0xb8b8b4)];
  G.push(coloured(new THREE.CylinderGeometry(0.045, 0.045, 0.34, 6).rotateZ(Math.PI / 2).translate(0, 0.48, 0), red));
  return mergeGeometries(G);
}
// a litter basket (NYC's green mesh can), 0.85 m
function bin() {
  return mergeGeometries([coloured(new THREE.CylinderGeometry(0.29, 0.25, 0.8, 10, 1, true).translate(0, 0.4, 0), 0x2f5a3a), coloured(new THREE.CylinderGeometry(0.29, 0.29, 0.05, 10).translate(0, 0.82, 0), 0x223f2a)]);
}
export const furniture = () => [bench(), hydrant(), bin()].map(weld);
