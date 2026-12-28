// A writer of the JavaScript city's (src/cityBuild.js; the game's own builder is C++: kern/cityBuild.h) whose arrays become a geometry: the bridges (bridgeLow.mjs, bridgeDetail.mjs)
import * as THREE from 'three';
import { MeshW as Writer } from '../../src/cityBuild.js';
import { cutCells } from '../../src/cityShared.js';
import { dmgAttr } from '../../src/buildings.js';

// three's BufferGeometry.computeBoundingSphere for positions P (n points, not normalised)
function sphereOf(P, n) {
  const lo = new THREE.Vector3(Infinity, Infinity, Infinity), hi = lo.clone().negate(), v = new THREE.Vector3(); for (let i = 0; i < n * 3; i += 3) { v.set(P[i], P[i + 1], P[i + 2]); lo.min(v); hi.max(v); }
  const c = n ? new THREE.Vector3((lo.x + hi.x) * 0.5, (lo.y + hi.y) * 0.5, (lo.z + hi.z) * 0.5) : new THREE.Vector3(); let m = 0; for (let i = 0; i < n * 3; i += 3) m = Math.max(m, c.distanceToSquared(v.set(P[i], P[i + 1], P[i + 2]))); return new THREE.Sphere(c, Math.sqrt(m));
}
// The writer's whole index list: the late indices (roof furniture) after the others (M.main: where they start, so a draw
// range up to it leaves them out), then the relief levels (cityBuild.js MeshW.rel), nearest-drawn last: M.re, where each
// ends, so a draw range up to re[k] draws levels 1..k
function indexList(M) {
  M.setLate(false);
  M.main = M.ni;
  if (M.lni) { M.growI(M.lni); M.idx.set(M.lidx.subarray(0, M.lni), M.ni); M.ni += M.lni; M.lni = 0; }
  M.lidx = null;
  if (M.rx) M.rel(0);
  M.re = [M.ni];
  for (let k = 0; k < 3; k++) { const n = M.rn?.[k] || 0; if (n) { M.growI(n); M.idx.set(M.rx[k].subarray(0, n), M.ni); M.ni += n; } M.re.push(M.ni); }
  M.rx = null;
  return M.idx.subarray(0, M.ni);
}
// a writer whose arrays become a mesh: positions int16 about (cx, cz) (PQ a metre)
export class MeshW extends Writer {
  geometry() {
    const I = indexList(this), g = new THREE.BufferGeometry(), n = this.n, put = (k, A, w, norm) => g.setAttribute(k, new THREE.BufferAttribute(A.slice(0, n * w), w, norm));
    put('position', this.pos, 3); put('normal', this.nor, 3, true); g.setAttribute('uv', new THREE.Float16BufferAttribute(this.uv.slice(0, n * 2), 2)); put('color', this.col, 3, true); put('atl', this.atl, 4, false); g.setAttribute('dmg', dmgAttr(n, this.dmgW)); if (cutCells(g.attributes.atl.array, n)) g.attributes.dmg.cut = true;
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? I.slice() : Uint16Array.from(I), 1)); g.boundingSphere = sphereOf(g.attributes.position.array, n); this.pos = this.nor = this.uv = this.col = this.atl = this.idx = null; return (this.geo = g);
  }
}
