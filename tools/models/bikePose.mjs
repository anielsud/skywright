// A bike's wheel part posed by hand: as its model is made (parts/bikes.mjs), and as the tests hold kern/craft.h to it. In the game
// kern/craft.h does this (D_FORK, D_ARM).
import * as THREE from 'three';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), _up = V(0, 1, 0), _z = V(0, 0, 1), _qs = new THREE.Quaternion();
// group g placed at `from`, its +Y pointing at `to`
function aim(g, from, to) { g.position.copy(from); const d = to.clone().sub(from); const L = d.length(); if (L > 1e-6) g.quaternion.setFromUnitVectors(_up, d.divideScalar(L)); return L; }
// one wheel part (its userData) posed: st { comp, steer, spin } in the part's units
const _ca = V(), _cb = V(), _cd = V();
export function poseBikeWheel(u, st) {
  const k = u.bike;
  if (u.bikeWheel === 'front') { // the fork: turned about its raked stem, the lower legs slid up it
    k.steer.quaternion.copy(k.rakeQ).multiply(_qs.setFromAxisAngle(_up, st.steer)); k.slide.position.set(0, -k.Lf + Math.max(0, st.comp) / k.ca, 0); k.spin.rotation.x = st.spin; return;
  }
  // the swingarm swung to the axle's height, the shock between its lug and its top mount
  const dy = -k.len + Math.max(0, st.comp) - k.py, dz = Math.sqrt(Math.max(1e-6, k.La * k.La - dy * dy)); k.arm.quaternion.setFromUnitVectors(_z, _cd.set(0, dy, dz).normalize()); k.spin.rotation.x = st.spin;
  k.arm.updateMatrix(); const B = _cb.copy(k.lug).applyMatrix4(k.arm.matrix);
  const L = aim(k.body, k.top, B); aim(k.shaft, B, k.top); aim(k.spring, k.top, B); k.spring.position.addScaledVector(_ca.copy(B).sub(k.top).normalize(), k.bL * 0.25 + 0.009);
  k.spring.scale.set(1, Math.max(0.3, (L - k.bL * 0.25 - 0.03 - 0.018) / k.sL), 1);
}
