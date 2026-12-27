// What goes about in a place, as src/traffic.js and src/moversK.js once put it there in JavaScript: kern/abroad.h is held to it (tools/test/moversk.js). Each: the numbers the module has of it.
import * as THREE from 'three';
import { mulberry32 } from '../../../src/noise.js';

export function goesAbout(world) {
  const r = mulberry32(world.loc.seed + 5), W = world, gull = W.loc.id === 'islands', flocks = [], birds = [], boats = [];
  for (let k = 0; k < 7; k++) {
    const x = (r() - 0.5) * 7000, z = (r() - 0.5) * 7000, y = Math.max(W.heightAt(x, z), W.waterLevel) + 60 + r() * 220; flocks.push([x, y, z, r() * 6.28, r() * 100, gull ? 1 : 0, k * 20, k * 20 + 20]);
    for (let b = 0; b < 20; b++) birds.push([x + (r() - 0.5) * 30, y + (r() - 0.5) * 10, z + (r() - 0.5) * 30, 0, 0, 0, r() * 6.28, 1]);
  }
  if (W.loc.boats) for (let i = 0; i < 8; i++) {
    let x, z, tries = 0; do { x = (r() - 0.5) * 12000; z = (r() - 0.5) * 12000; tries++; } while ((W.heightAt(x, z) > -8 || W.waterParks?.inside(x, z, 700)) && tries < 200);
    boats.push([x, z, 150 + r() * 300, r() * 6.28, (0.02 + r() * 0.03) * (r() < 0.5 ? 1 : -1), x, W.waterLevel, z, 0, 0, 0, i % 3 === 0 ? 1 : 0]);
  }
  const h = W.loc.rwyH + 320, pts = [[-700, -1400], [-700, 1400], [-450, 1900], [0, 2050], [450, 1900], [700, 1400], [700, -1400], [450, -1900], [0, -2050], [-450, -1900]].map(([x, z]) => new THREE.Vector3(x - 600, h, z));
  const curve = new THREE.CatmullRomCurve3(pts, true); curve.arcLengthDivisions = 2000; const lap = [], f = new THREE.Vector3(), g = new THREE.Vector3(), q = new THREE.Quaternion(), roll = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), N = new THREE.Vector3(0, 0, -1), at = (u) => curve.getPointAt(u % 1);
  for (let k = 0; k < 1024; k++) { const u = k / 1024, p = at(u), a = at(u + 0.004), b = at(u + 0.012); f.copy(a).sub(p).normalize(); g.copy(b).sub(a).normalize(); const turn = f.z * g.x - f.x * g.z; q.setFromUnitVectors(N, f).multiply(roll.setFromAxisAngle(Z, Math.max(-0.6, Math.min(0.6, turn * 25)))); lap.push([p.x, p.y, p.z, q.x, q.y, q.z, q.w]); }
  return { flocks, birds, boats, lap };
}
