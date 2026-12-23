// Nose and tail cones, tanks, struts, pylons and the light bar. (index.mjs: how these become models.)
import * as THREE from 'three';
import { airfoil, revolve, smoothProfile } from '../../../src/parts.js';
import { M } from '../../../src/materials.js';
import { PM, lightGeometry } from '../../../src/planeMaterials.js';
import { V, Bag, bar, ringLoft } from '../../../src/partDetail.js';
import { footOf } from '../../../src/vehicleParts.js';

export const MODELS = {};

// Streamlined strut with clevis fittings at both ends.
function strutDetail(g, color) {
  for (const c of g.children.slice()) g.remove(c);
  const b = new Bag(), nb = new Bag();
  const s = new THREE.CylinderGeometry(0.04, 0.04, 1.5, 12); s.scale(0.65, 1, 1.5); b.add(s, PM.skin(color));
  for (const sy of [-1, 1]) {
    const f = new THREE.BoxGeometry(0.035, 0.12, 0.08); f.translate(0, sy * 0.78, 0); b.add(f, PM.metal('anodised'));
    const bolt = new THREE.CylinderGeometry(0.012, 0.012, 0.06, 6); bolt.rotateZ(Math.PI / 2); bolt.translate(0, sy * 0.8, 0); nb.add(bolt, M.steel());
  }
  b.to(g); nb.to(g, true);
}

// Pylon (x_pylon detail): an aerofoil-section pylon on the plain part's planform (top chord 1.7 m, bottom 0.9 m, 0.8 m
// deep, 12 cm thick) instead of a flat slab: a rounded leading edge, a root that flares out and runs forward and aft into a
// fillet where it meets the wing above, and a keel fairing with sway braces for whatever hangs below. Front -z, top y = 0.
function pylonBuild(color) {
  const g = new THREE.Group(), b = new Bag(), nb = new Bag(), paint = PM.skin(color);
  const { up, lo } = airfoil(18, 1, 0), sec = [...up.slice().reverse(), ...lo.slice(1, -1)]; // unit-thickness section: TE, upper, LE, lower
  const rings = [], N = 14;
  for (let k = 0; k <= N; k++) {
    const t = k / N, y = -0.8 * t, fl = t < 0.25 ? (1 - t / 0.25) ** 2 : 0; // root flare
    const le = -0.9 + 0.4 * t - 0.25 * fl, te = 0.8 - 0.4 * t + 0.14 * fl, ch = te - le, half = 0.06 * (1 + 1.8 * fl);
    rings.push(sec.map(([x, yy]) => V(yy * half * 2, y, le + x * ch))); // (unit thickness: |yy| peaks at 0.5)
  }
  b.add(ringLoft(rings, true, true), paint);
  const keel = new THREE.CapsuleGeometry(0.05, 0.62, 4, 10); keel.rotateX(Math.PI / 2); keel.scale(1, 0.6, 1); keel.translate(0, -0.8, -0.05); b.add(keel, paint);
  for (const z of [-0.3, 0.2]) for (const sx of [-1, 1]) nb.add(bar(V(sx * 0.04, -0.8, z), V(sx * 0.16, -0.92, z), 0.025, 0.025, true, 6), M.darkMetal());
  b.to(g); nb.to(g, true);
  return g;
}

MODELS.x_nosecone = (c, lv) => { const g = new THREE.Group(), prof = smoothProfile([[-1.6, 0], [-1.2, 0.18], [-0.5, 0.38], [0, 0.45]], lv ? 40 : 16); g.add(new THREE.Mesh(revolve(prof.concat([[0.001, 0]]), { segs: lv ? 48 : 28 }), PM.skin(c))); g.userData.tube = { prof }; return g; }; // (tube: skinBlend fairs it into a body it is bolted to; detail: rings close enough for that)
MODELS.x_tailcone = (c, lv) => { // (detail: the same lines cut into short rings, so the end it is bolted on by can be faired)
    const g = new THREE.Group(), base = [[0, 0], [0.001, 0.5], [1.0, 0.38], [2.2, 0.12], [2.4, 0]], prof = lv ? base.flatMap((q, k) => (k < 2 ? [q] : Array.from({ length: 8 }, (_, j) => { const a = base[k - 1], f = (j + 1) / 8; return [a[0] + (q[0] - a[0]) * f, a[1] + (q[1] - a[1]) * f]; }))) : base;
    g.add(new THREE.Mesh(revolve(prof, { segs: lv ? 48 : 28 }), PM.skin(c))); g.userData.tube = { prof }; return g; };

MODELS.x_tank = (c) => { const g = new THREE.Group(); g.add(new THREE.Mesh(revolve(smoothProfile([[-1.3, 0], [-1.0, 0.2], [0, 0.3], [1.0, 0.2], [1.5, 0]], 20), { segs: 20 }), PM.skin(c)));
    for (let i = 0; i < 3; i++) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.22, 0.3), PM.skin(c)); const p = new THREE.Object3D(); p.rotation.z = i * 2.09; f.position.set(0, 0.2, 1.2); p.add(f); g.add(p); } return g; };

MODELS.x_ballast = (c) => { const g = new THREE.Group(); const b = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.25, 0.4), M.paint(c, 'metal')); g.add(b); return g; };
MODELS.x_smoke = (c) => { const g = new THREE.Group(); g.add(new THREE.Mesh(revolve(smoothProfile([[-0.5, 0], [-0.4, 0.09], [0.3, 0.1], [0.5, 0.06]], 12).concat([[0.501, 0]]), { segs: 16 }), PM.skin(c))); return g; };
MODELS.x_rcs = (c) => { const g = new THREE.Group(); g.add(new THREE.Mesh(revolve(smoothProfile([[-0.35, 0], [-0.25, 0.12], [0.25, 0.14], [0.35, 0]], 10), { segs: 16 }), PM.skin(c)));
    for (let i = 0; i < 4; i++) { const n = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.1, 8, 1, true), M.darkMetal()); const p = new THREE.Object3D(); p.rotation.z = i * Math.PI / 2; n.position.y = 0.16; p.add(n); g.add(p); }
    return g; };

MODELS.x_strut = (c, lv) => { const g = new THREE.Group(); const s = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.6, 8), PM.skin(c)); g.add(s); if (lv) strutDetail(g, c); return g; };
MODELS.x_pylon = (c, lv) => { if (lv) return pylonBuild(c); // detail: aerofoil section, root fillet, keel and sway braces
    const g = new THREE.Group(); const sh = new THREE.Shape(); sh.moveTo(-0.8, 0); sh.lineTo(0.9, 0); sh.lineTo(0.5, -0.8); sh.lineTo(-0.4, -0.8); sh.closePath();
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.12, bevelEnabled: false }); geo.rotateY(Math.PI / 2); geo.translate(-0.06, 0, 0); g.add(new THREE.Mesh(geo, PM.skin(c))); return g; };

MODELS.c_lightbar = (c, lv) => {
    const g = new THREE.Group(), b = new Bag();
    if (lv) g.userData.feet = [-1, 1].map((sx) => footOf(V(sx * 0.5, -0.12, 0.02), V(sx * 0.5, 0, 0.02), 0.02, M.darkMetal(), { on: 'any', reach: 0.8 })); // legs down to the roof or cage
    const beam = new THREE.BoxGeometry(1.1, 0.08, 0.08); b.add(beam, M.paint(c, 'matte'));
    for (const sx of [-1, 1]) b.add(bar(V(sx * 0.5, -0.12, 0.02), V(sx * 0.5, 0, 0.02), 0.04, 0.04, true, 6), M.darkMetal());
    for (let i = 0; i < 4; i++) {
      const x = -0.42 + i * 0.28, h = new THREE.CylinderGeometry(0.1, 0.085, 0.12, 16); h.rotateX(Math.PI / 2); h.translate(x, 0.11, -0.02); b.add(h, M.paint(c, 'matte'));
      const lens = new THREE.Mesh(lightGeometry(new THREE.CircleGeometry(0.088, 18), 2), PM.light()); lens.userData.planeLight = true; lens.userData.cosmetic = true; lens.castShadow = false;
      lens.position.set(x, 0.11, -0.085); lens.rotation.y = Math.PI; g.add(lens);
      const ring = new THREE.TorusGeometry(0.095, 0.012, 6, 20); ring.translate(x, 0.11, -0.082); b.add(ring, M.chrome());
    }
    b.to(g); return g;
  };
