// The wind tunnel building (src/tunnelScene.js), kept in assets/models/hangar.bin.gz (bake.mjs): a shape for each of its materials, the fan about its own axle, a desk dial's
// face and marks, and its needle.
import * as THREE from 'three';
import { mergeGeometries } from '../../vendor/addons/BufferGeometryUtils.js';
import { bar, fixNormals } from '../../src/partDetail.js';
import { FAN, SECTION, Y0 } from '../../src/tunnelScene.js';
import { weld } from './weld.mjs';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
// a quad from four corners (a, b, c, d anticlockwise seen from the side it faces)
function quad(a, b, c, d) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
  g.computeVertexNormals(); return g;
}
const box = (w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => { const g = new THREE.BoxGeometry(w, h, d); g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz); g.translate(x, y, z); return g; };
const cyl = (rt, rb, h, x, y, z, seg = 16, rx = 0, rz = 0) => { const g = new THREE.CylinderGeometry(rt, rb, h, seg); g.rotateX(rx); g.rotateZ(rz); g.translate(x, y, z); return g; };

// what is added, by material, each joined in one shape at the end
class Bag {
  b = {};
  add(g, k) { if (!g.attributes.normal) g.computeVertexNormals(); fixNormals(g); g = g.index ? g.toNonIndexed() : g; for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal') g.deleteAttribute(n); g.clearGroups(); (this.b[k] ||= []).push(g); return this; }
  shapes() { return Object.fromEntries(Object.entries(this.b).map(([k, L]) => [k, weld(mergeGeometries(L))])); }
}
export function tunnel() {
  const S = SECTION, b = new Bag();
  // ---- the hall ----
  b.add(box(90, 0.2, 110, 0, -0.1, 0), 'floor');
  b.add(box(90, 26, 110, 0, 12.8, 0), 'wall'); // (seen from inside: BackSide)
  for (let z = -40; z <= 40; z += 10) b.add(box(0.12, 0.02, 4, 18, 0.01, z), 'yellow'); // walkway lines
  b.add(box(0.12, 0.02, 90, 16, 0.01, 0), 'yellow'); b.add(box(0.12, 0.02, 90, -16, 0.01, 0), 'yellow');
  // ---- test section: floor, turntable, glass box, frames ----
  b.add(box(16, 0.3, 28, 0, -0.14, 0), 'dark');
  for (let x = -6; x <= 6; x += 2) b.add(box(0.04, 0.02, 28, x, 0.02, 0), 'frame');
  { const g = new THREE.CylinderGeometry(3, 3, 0.06, 48); g.translate(0, 0.03, 0); b.add(g, 'frame'); }
  { const g = new THREE.TorusGeometry(2.6, 0.035, 6, 64); g.rotateX(Math.PI / 2); g.translate(0, 0.07, 0); b.add(g, 'stripe'); }
  for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2; b.add(box(0.04, 0.02, k % 6 ? 0.25 : 0.6, Math.sin(a) * 2.75, 0.07, Math.cos(a) * 2.75, 0, a), 'stripe'); }
  b.add(box(0.25, 0.02, 3.5, 0, 0.02, -10), 'stripe'); // flow arrow on the floor
  { const g = new THREE.ConeGeometry(0.6, 1.2, 3); g.rotateX(Math.PI / 2); g.scale(1, 0.03, 1); g.translate(0, 0.03, -7.8); b.add(g, 'stripe'); }
  for (const z of [-14, -7, 0, 7, 14]) {
    const w = z === -14 || z === 14 ? 0.5 : 0.22;
    for (const x of [S.x0, S.x1]) b.add(box(0.35, 10.4, w, x, 5.1, z), 'frame');
    b.add(box(16.6, 0.35, w, 0, 10.15, z), 'frame');
  }
  for (const x of [S.x0, S.x1]) { b.add(box(0.4, 0.4, 28, x, 10.15, 0), 'frame'); b.add(box(0.4, 0.5, 28, x, 0.1, 0), 'frame'); }
  // light strips above the glass
  for (const x of [-5, -1.7, 1.7, 5]) { b.add(box(0.5, 0.12, 26, x, 10.55, 0), 'lamp'); b.add(box(0.8, 0.25, 26.5, x, 10.75, 0), 'frame'); }
  // ---- contraction (upstream) and honeycomb ----
  const zc = -26, X1 = 13, Y1 = 16;
  b.add(quad([S.x0, 0, S.z0], [-X1, 0, zc], [-X1, Y1, zc], [S.x0, 10, S.z0]), 'duct'); // left wall (faces in)
  b.add(quad([S.x1, 0, S.z0], [S.x1, 10, S.z0], [X1, Y1, zc], [X1, 0, zc]), 'duct');
  b.add(quad([S.x0, 10, S.z0], [-X1, Y1, zc], [X1, Y1, zc], [S.x1, 10, S.z0]), 'duct'); // roof
  b.add(quad([S.x0, 0.001, S.z0], [S.x1, 0.001, S.z0], [X1, 0.001, zc], [-X1, 0.001, zc]), 'dark');
  for (let x = -X1 + 1; x < X1; x += 1) b.add(box(0.04, Y1, 0.5, x, Y1 / 2, zc + 0.4), 'frame');
  for (let y = 1; y < Y1; y += 1) b.add(box(2 * X1, 0.04, 0.5, 0, y, zc + 0.4), 'frame');
  b.add(box(2 * X1 + 1, 0.6, 0.8, 0, Y1 + 0.3, zc + 0.4), 'yellow'); b.add(box(0.6, Y1, 0.8, -X1 - 0.3, Y1 / 2, zc + 0.4), 'yellow'); b.add(box(0.6, Y1, 0.8, X1 + 0.3, Y1 / 2, zc + 0.4), 'yellow');
  // ---- diffuser and fan (downstream) ----
  const zd = FAN.z, X2 = 9.5, Y2 = 13.5, fanY = FAN.y, fanR = 6.2;
  b.add(quad([S.x0, 0, S.z1], [S.x0, 10, S.z1], [-X2, Y2, zd], [-X2, 0, zd]), 'duct');
  b.add(quad([S.x1, 0, S.z1], [X2, 0, zd], [X2, Y2, zd], [S.x1, 10, S.z1]), 'duct');
  b.add(quad([S.x0, 10, S.z1], [S.x1, 10, S.z1], [X2, Y2, zd], [-X2, Y2, zd]), 'duct');
  b.add(quad([S.x0, 0.001, S.z1], [-X2, 0.001, zd], [X2, 0.001, zd], [S.x1, 0.001, S.z1]), 'dark');
  { // the fan wall: a square plate with a round hole for the fan
    const sh = new THREE.Shape(); sh.moveTo(-X2, 0); sh.lineTo(X2, 0); sh.lineTo(X2, Y2); sh.lineTo(-X2, Y2); sh.closePath();
    const hole = new THREE.Path(); hole.absarc(0, fanY, fanR + 0.3, 0, Math.PI * 2, true); sh.holes.push(hole);
    const g = new THREE.ShapeGeometry(sh, 48); g.translate(0, 0, zd); b.add(g, 'duct');
    const g2 = g.clone(); g2.rotateY(Math.PI); g2.translate(0, 0, 2 * zd); b.add(g2, 'duct');
  }
  { const g = new THREE.CylinderGeometry(fanR + 0.3, fanR + 0.3, 3.5, 64, 1, true); g.rotateX(Math.PI / 2); g.translate(0, fanY, zd + 1.75); b.add(g, 'duct');
    const g2 = new THREE.TorusGeometry(fanR + 0.3, 0.32, 10, 72); g2.translate(0, fanY, zd); b.add(g2, 'yellow'); }
  // grille in front of the fan
  for (const r of [1.8, 3.4, 5.0]) { const g = new THREE.TorusGeometry(r, 0.05, 6, 64); g.translate(0, fanY, zd - 0.2); b.add(g, 'steel'); }
  for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; b.add(bar(V(Math.cos(a) * 0.9, fanY + Math.sin(a) * 0.9, zd - 0.2), V(Math.cos(a) * (fanR + 0.2), fanY + Math.sin(a) * (fanR + 0.2), zd - 0.2), 0.08, 0.08, true, 6), 'steel'); }
  // motor nacelle and its struts
  b.add(cyl(1.25, 1.25, 4, 0, fanY, zd + 3.4, 32, Math.PI / 2), 'frame');
  for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI * 2 + Math.PI / 4; b.add(bar(V(Math.cos(a) * 1.2, fanY + Math.sin(a) * 1.2, zd + 3.5), V(Math.cos(a) * (fanR + 0.3), fanY + Math.sin(a) * (fanR + 0.3), zd + 3.5), 0.25, 0.25), 'frame'); }
  // ---- the sting: a streamlined strut up from the turntable to the model ----
  { const g = new THREE.CylinderGeometry(0.2, 0.26, Y0 - 0.25, 24); g.scale(0.35, 1, 1); g.translate(0, (Y0 - 0.25) / 2, 0); b.add(g, 'frame'); }
  b.add(box(1.4, 0.5, 1.4, 0, 0.3, 0), 'frame'); // the force balance at its foot
  // ---- control desk (outside the glass, on the left) ----
  const dx = -12.5, dz = 3;
  b.add(box(1.2, 1.0, 7, dx, 0.5, dz), 'desk');
  b.add(box(1.4, 0.08, 7.2, dx + 0.1, 1.04, dz), 'frame');
  b.add(box(0.12, 1.1, 7, dx - 0.35, 1.6, dz, 0, 0, -0.45), 'desk'); // slanted console
  for (let k = 0; k < 3; k++) b.add(box(0.05, 0.7, 1.6, dx + 0.0, 1.7, dz - 2.2 + k * 2.2, 0, 0, -0.45), 'screen');
  for (let k = 0; k < 14; k++) b.add(box(0.06, 0.06, 0.06, dx + 0.45, 1.1, dz - 3 + k * 0.45), k % 4 ? 'led' : 'red');
  b.add(cyl(0.3, 0.3, 0.08, dx - 1.3, 0.6, dz, 16), 'desk'); b.add(box(0.6, 0.08, 0.6, dx - 1.3, 0.65, dz), 'desk'); b.add(box(0.08, 0.7, 0.6, dx - 1.6, 1.0, dz), 'desk'); // chair
  b.add(cyl(0.04, 0.04, 0.6, dx - 1.3, 0.3, dz, 6), 'steel');
  // cable trays along the floor to the section
  b.add(box(4.2, 0.12, 0.5, dx + 2.6, 0.06, dz), 'frame');
  // ---- pillars and big posts in the hall ----
  for (const [x, z] of [[-20, -20], [-20, 20], [20, -20], [20, 20]]) b.add(box(1.2, 26, 1.2, x, 12.8, z), 'frame');
  // ---- the fan ----
  const fb = new Bag();
    fb.add(new THREE.SphereGeometry(1.2, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-Math.PI / 2), 'frame');
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2, g = new THREE.BoxGeometry(1.1, fanR - 1.2, 0.1);
      g.translate(0, (fanR - 1.2) / 2 + 1.0, 0); g.rotateY(0.45); g.rotateZ(a); fb.add(g, 'blade');
    }
  // ---- a dial on the desk: its face, rim and marks ----
  const d = new Bag(); d.add(new THREE.CircleGeometry(0.42, 40), 'dial'); d.add(new THREE.TorusGeometry(0.43, 0.03, 6, 40), 'frame');
  for (let t = 0; t <= 10; t++) { const a = -2.2 + (t / 10) * 4.4; d.add(new THREE.BoxGeometry(0.015, t % 5 ? 0.04 : 0.08, 0.005).rotateZ(-a).translate(Math.sin(a) * 0.36, Math.cos(a) * 0.36, 0.005), 'needle'); }
  const n = new Bag(); n.add(new THREE.BoxGeometry(0.03, 0.36, 0.01).translate(0, 0.16, 0.01), 'needle');
  return { hall: b.shapes(), fan: fb.shapes(), dial: d.shapes(), needle: n.shapes() };
}
