// Helicopter rotors. (index.mjs: how these become models.)
import * as THREE from 'three';
import { M } from '../../../src/materials.js';
import { V, Bag, bar, ringLoft } from '../../../src/partDetail.js';

export const MODELS = {};

// Rotor blade (same frame as the plain box: span +X from the hub, thickness Y, chord Z): symmetric section, swept tip.
function rotorBlade(R, chord, { from = 0, to = 1, grow = 0 } = {}) {
  // A real rotor blade: NACA 0012 section (leading edge forward = -Z, 25 % chord on the feathering axis), washout twist
  // of 8 degrees root to tip, a round root cuff blending into the airfoil, and a tapered, swept tip. from/to cut a span
  // range (the painted tip cap), grow puffs it out a little so it sits over the blade.
  const rings = [], N = 28, S = 28, naca = (x) => 5 * 0.12 * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4);
  for (let k = 0; k <= N; k++) {
    const t = from + (to - from) * (k / N), x = R * (0.05 + 0.945 * t);
    const tipT = Math.max(0, (t - 0.93) / 0.07), c = chord * (1 - 0.55 * tipT ** 1.3), sweep = chord * 0.35 * tipT ** 1.6;
    const cuff = 1 - THREE.MathUtils.smoothstep(t, 0.06, 0.16), tw = THREE.MathUtils.degToRad(8) * (0.75 - t);
    const ct = Math.cos(tw), st = Math.sin(tw), ring = [];
    for (let i = 0; i < S; i++) {
      const sA = i / S, xc = 0.5 * (1 - Math.cos(sA * Math.PI * 2)), up = sA < 0.5 ? 1 : -1; // 0 = leading edge, 1 = trailing edge
      let y = up * naca(Math.max(1e-4, xc)) * c * (1 + grow), z = (xc - 0.25) * c * (1 + grow) + sweep;
      const a = (i / S) * Math.PI * 2, rc = chord * 0.17; // root cuff: a round section
      y = y * (1 - cuff) + Math.sin(a) * rc * cuff; z = z * (1 - cuff) + -Math.cos(a) * rc * cuff;
      ring.push(V(x, y * ct - z * st, y * st + z * ct));
    }
    rings.push(ring);
  }
  return ringLoft(rings, true, true);
}

// Helicopter rotor: mast up from the origin, blades spinning in the horizontal plane (a disc of radius R).
// side = true builds a tail rotor instead: no mast, disc facing sideways (+X).
function rotorHead({ R, blades, chord, mast = 0, side = false, color, lv = 0 }) {
  const g = new THREE.Group();
  if (mast) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, mast, 12), M.steel()); m.position.y = mast / 2; g.add(m); }
  const spin = new THREE.Group();
  const bgeo = lv ? rotorBlade(R, chord) : new THREE.BoxGeometry(R * 0.94, Math.max(0.03, chord * 0.12), chord); if (!lv) bgeo.translate(R * 0.5, 0, 0);
  for (let b = 0; b < blades; b++) {
    const piv = new THREE.Object3D(); piv.rotation.z = (b / blades) * Math.PI * 2;
    const bl = new THREE.Mesh(bgeo, M.prop()); bl.rotation.x = Math.PI / 2 + 0.12; piv.add(bl); // flat in the disc plane, slight pitch
    if (lv) { const tip = new THREE.Mesh(rotorBlade(R, chord, { from: 0.9, to: 1, grow: 0.03 }), M.propTip()); tip.rotation.x = Math.PI / 2 + 0.12; piv.add(tip); }
    else { const tip = new THREE.Mesh(new THREE.BoxGeometry(R * 0.06, chord * 1.02, 0.05), M.propTip()); tip.position.x = R * 0.95; piv.add(tip); }
    if (lv) { // blade grip (bearing housing) on the hub arm, a pitch horn and a lead-lag damper
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(chord * 0.2, chord * 0.23, R * 0.11, 16), M.aluminum()); grip.rotation.z = -Math.PI / 2; grip.position.x = chord * 0.45 + R * 0.055; piv.add(grip);
      for (const gx of [chord * 0.5, chord * 0.5 + R * 0.1]) { const bolt = new THREE.Mesh(new THREE.CylinderGeometry(chord * 0.05, chord * 0.05, chord * 0.55, 8), M.steel()); bolt.position.set(gx, 0, 0); bolt.rotation.x = Math.PI / 2; piv.add(bolt); }
      const horn = new THREE.Mesh(new THREE.BoxGeometry(chord * 0.08, chord * 0.5, chord * 0.12), M.steel()); horn.position.set(chord * 0.6, chord * 0.32, -chord * 0.15); piv.add(horn);
      const damp = new THREE.Mesh(new THREE.CylinderGeometry(chord * 0.07, chord * 0.07, R * 0.08, 10), M.paint(0x2a2c30)); damp.rotation.z = -Math.PI / 2; damp.position.set(chord * 0.45 + R * 0.04, -chord * 0.28, 0.0); piv.add(damp);
    }
    spin.add(piv);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(chord * 0.6, chord * 0.6, chord * 0.5, lv ? 32 : 14), M.paint(color)); hub.rotation.x = Math.PI / 2; spin.add(hub);
  if (lv) { // star plate under the hub, retaining nut and a cap on top
    const star = new THREE.Mesh(new THREE.CylinderGeometry(chord * 0.85, chord * 0.85, chord * 0.12, blades * 2 > 4 ? blades * 2 : 6), M.aluminum()); star.rotation.x = Math.PI / 2; star.position.z = -chord * 0.22; spin.add(star);
    const nut = new THREE.Mesh(new THREE.CylinderGeometry(chord * 0.26, chord * 0.26, chord * 0.22, 6), M.steel()); nut.rotation.x = Math.PI / 2; nut.position.z = chord * 0.34; spin.add(nut);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(chord * 0.2, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.paint(color)); cap.rotation.x = Math.PI / 2; cap.position.z = chord * 0.45; spin.add(cap);
  }
  const disc = new THREE.Mesh(new THREE.CircleGeometry(R, 48), M.propDisc()); disc.userData.isDisc = true;
  const holder = new THREE.Group(); holder.add(spin); holder.add(disc);
  holder.userData.spinner = spin; holder.userData.disc = disc;
  if (side) holder.rotation.y = Math.PI / 2; else { holder.rotation.x = -Math.PI / 2; holder.position.y = mast; }
  g.add(holder); g.userData.prop = holder;
  if (lv) rotorDetail(g, { R, blades, chord, mast });
  return g;
}

// Helicopter rotor head: grips, pitch links, swashplate.
function rotorDetail(g, { R, blades, chord, mast }) {
  if (!mast) return;
  const b = new Bag(), nb = new Bag();
  const sw = new THREE.CylinderGeometry(chord * 0.75, chord * 0.75, 0.05, 18); sw.translate(0, mast * 0.72, 0); b.add(sw, M.steel());
  const sw2 = new THREE.CylinderGeometry(chord * 0.6, chord * 0.6, 0.04, 18); sw2.translate(0, mast * 0.78, 0); b.add(sw2, M.aluminum());
  for (let i = 0; i < blades; i++) { const a = (i / blades) * Math.PI * 2 + 0.4; nb.add(bar(V(Math.cos(a) * chord * 0.55, mast * 0.8, Math.sin(a) * chord * 0.55), V(Math.cos(a) * chord * 0.5, mast * 0.98, Math.sin(a) * chord * 0.5), 0.02, 0.02, true, 5), M.steel()); }
  b.to(g); nb.to(g, true); void R;
}

MODELS.r_main = (c, lv) => rotorHead({ R: 4.2, blades: 2, chord: 0.3, mast: 0.7, color: c, lv });
MODELS.r_main4 = (c, lv) => rotorHead({ R: 6.5, blades: 4, chord: 0.45, mast: 0.9, color: c, lv });
MODELS.r_tail = (c, lv) => rotorHead({ R: 0.75, blades: 2, chord: 0.14, side: true, color: c, lv });
