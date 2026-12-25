// Crew capsules in round bodies (visual only; physics never sees any of it). A crew that rides inside a round body (the
// Rocket Stage's capsule) has no canopy part to look out of, so the cockpit view used to sit inside a closed, dark tank.
// Plane cockpits hide the canopy part and look out through the open frame; a capsule instead swaps the whole body for a
// stored interior while you're inside it: padded walls with the same windows as outside, open to the sky and framed, an
// aft bulkhead, a seat under you and an instrument panel ahead. It and the outside windows are made by
// tools/models/parts/capsule.mjs; the body's measures say where the eye goes and where the cabin ends.
import * as THREE from 'three';
import { measuresOf, cabinOf } from './partModels.js';

// radius of a profile ([[z, r], ...], nose first) at z
export function profileR(prof, z) {
  if (z <= prof[0][0]) return prof[0][1];
  for (let i = 1; i < prof.length; i++) if (prof[i][0] >= z) { const [za, ra] = prof[i - 1], [zb, rb] = prof[i]; return ra + (rb - ra) * ((z - za) / (zb - za || 1)); }
  return prof.at(-1)[1];
}

// For a vehicle flown from inside a round body: the body part (its built object is hidden while you're in the view) and
// a first-person interior in its place. ac: the Aircraft. Returns null when there is no round crewed body.
export class CapsuleView {
  static for(ac) { // (made by stations.js for the capsule's seat: a build may have canopies as well)
    const p = ac.parts.find((q) => measuresOf(q.p.id).capsule);
    return p ? new CapsuleView(ac, p) : null;
  }
  constructor(ac, part) {
    this.ac = ac; this.part = part;
    const { prof, eye, zNose, zAft } = measuresOf(part.p.id).capsule, L = (this.L = { eye: new THREE.Vector3(...eye), zNose, zAft });
    this.root = cabinOf(part.p.id); this.root.visible = false;
    part.m.decompose(this.root.position, this.root.quaternion, this.root.scale);
    ac.built.hang(-1, this.root); // (drawn with the vehicle: layers/vehicleShow.js)
    ac.capsuleEye = L.eye.clone().applyMatrix4(part.m); // the cockpit camera sits here (cameras.js)
    // parts tucked away inside the cabin (the stock Rocket's RCS block) would float in the middle of it: hidden too
    const inv = part.m.clone().invert(), c = new THREE.Vector3();
    this.inside = ac.parts.filter((q) => { if (q === part) return false; c.copy(q.center).applyMatrix4(inv); return c.z > L.zNose && c.z < L.zAft && Math.hypot(c.x, c.y) < profileR(prof, c.z) - 0.05; });
    this.on = false;
  }
  set(on) {
    const alive = this.part.alive;
    if (!alive) { this.ac.capsuleEye = null; on = false; }
    if (on === this.on) return; this.on = on;
    this.root.visible = on; for (const q of [this.part, ...this.inside]) this.ac.built.show(q.i, !on);
  }
}
