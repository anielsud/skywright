// The greenhouse nose and the lights. (index.mjs: how these become models.)
import * as THREE from 'three';
import { M } from '../../../src/materials.js';
import { Bag, V, bar, pipe } from '../../../src/partDetail.js';
import { smoothPts } from './common.mjs';
import { revolve } from '../../../src/parts.js';
import { PM, lightGeometry } from '../../../src/planeMaterials.js';
import { cap } from '../../../src/shapes.js';
import { tubeOf } from '../../../src/tubeFast.js';
import { landLensMat, leatherMat, mirrorMat, navLensMat } from '../../../src/partMaterials.js';

export const MODELS = {};

// Greenhouse nose (ck_glassnose detail): the same dome as the plain part (radius 0.7 at the base ring, 0.98 long, looking
// forward along -z), glazed with real canopy glass and framed like a bomber's nose: meridian frames from the base ring to a
// nose ring and two hoops across them, so the glass reads as panes (the plain part's rings floated in the air), and a
// ball-mounted gun in the nose ring. Inside, behind the glass: a floor, the bomb aimer's cushion, a bombsight, an ammunition
// box and the gun's breech; a bulkhead closes the back. A hidden skirt behind the base is shown and trimmed by kern/build/joins.h
// when the nose is seated on a body.
function glassNoseBuild(color) {
  const g = new THREE.Group(), b = new Bag(), nb = new Bag(), paint = PM.skin(color), R = 0.7, L = 0.98, dark = M.darkMetal(), tint = 0x2f4656;
  const P = (psi, phi, t = 0) => V((R + t) * Math.sin(psi) * Math.cos(phi), (R + t) * Math.sin(psi) * Math.sin(phi), -(L + t) * Math.cos(psi));
  const dome = new THREE.SphereGeometry(1, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2); dome.rotateX(-Math.PI / 2); dome.scale(R, R, L);
  g.add(new THREE.Mesh(dome, PM.canopy(tint)));
  const skirt = new THREE.CylinderGeometry(1, 1, 0.5, 48, 1, true); skirt.rotateX(Math.PI / 2); skirt.scale(R, R, 1); skirt.translate(0, 0, 0.25);
  const sk = new THREE.Mesh(skirt, PM.canopy(tint)); sk.visible = false; sk.userData.glassSkirt = true; g.add(sk);
  const psiTip = 0.3, NR = 10, fr = 0.017;
  for (let k = 0; k < NR; k++) { // meridian frames, base ring to nose ring
    const phi = (k / NR) * Math.PI * 2 + Math.PI / 2, pts = [];
    for (let i = 0; i <= 10; i++) pts.push(P(psiTip + (Math.PI / 2 - psiTip) * (i / 10), phi, fr * 0.6));
    b.add(pipe(pts, fr, 6, 30), paint);
  }
  for (const [psi, r] of [[0.95, 0.014], [1.3, 0.014], [Math.PI / 2, 0.03], [psiTip, 0.024]]) { // hoops, base ring, nose ring
    const pts = []; for (let i = 0; i < 40; i++) pts.push(P(psi, (i / 40) * Math.PI * 2, r * 0.6));
    b.add(tubeOf(new THREE.CatmullRomCurve3(pts, true), 80, r, 6, true), paint);
  }
  // ball mount and gun in the nose ring
  const zt = -L * Math.cos(psiTip), ball = new THREE.SphereGeometry(0.13, 20, 14); ball.scale(1, 1, 0.8); ball.translate(0, 0, zt - 0.02); b.add(ball, dark);
  const gd = V(0, -0.12, -1).normalize(), g0 = V(0, -0.01, zt - 0.1);
  b.add(bar(g0, g0.clone().addScaledVector(gd, 0.62), 0.032, 0.032, true, 10), M.black()); // barrel
  nb.add(bar(g0.clone().addScaledVector(gd, 0.04), g0.clone().addScaledVector(gd, 0.3), 0.06, 0.06, true, 12), dark); // cooling jacket
  nb.add(bar(g0.clone().addScaledVector(gd, 0.58), g0.clone().addScaledVector(gd, 0.66), 0.05, 0.05, true, 10), dark); // flash hider
  const breech = new THREE.BoxGeometry(0.09, 0.1, 0.26); breech.translate(0, 0.0, zt + 0.2); b.add(breech, M.black());
  nb.add(bar(V(-0.07, -0.02, zt + 0.34), V(0.07, -0.02, zt + 0.34), 0.03, 0.03, true, 8), M.black()); // spade grips
  // the bomb aimer's station: floor, cushion, bombsight with its eyepiece, an ammunition box; bulkhead at the back
  const floor = new THREE.BoxGeometry(0.8, 0.03, 0.62); floor.translate(0, -0.41, -0.25); b.add(floor, M.paint(0x3a3d42, 'matte'));
  const cush = new THREE.CapsuleGeometry(0.1, 0.32, 4, 10); cush.rotateX(Math.PI / 2); cush.scale(1.3, 0.45, 1); cush.translate(0.12, -0.37, -0.12); b.add(cush, leatherMat());
  const sight = new THREE.BoxGeometry(0.13, 0.16, 0.14); sight.translate(-0.16, -0.31, -0.5); b.add(sight, M.paint(0x2b3a2a, 'matte'));
  const eye = new THREE.CylinderGeometry(0.022, 0.03, 0.12, 10); eye.rotateX(-0.6); eye.translate(-0.16, -0.19, -0.44); nb.add(eye, M.black());
  const ammo = new THREE.BoxGeometry(0.16, 0.13, 0.2); ammo.translate(0.22, -0.33, -0.48); b.add(ammo, M.paint(0x4b5320, 'matte'));
  const bulk = new THREE.CircleGeometry(R * 0.985, 40); bulk.rotateY(Math.PI); bulk.translate(0, 0, 0.004); b.add(bulk, M.paint(0x2e3136, 'matte'));
  b.to(g); nb.to(g, true);
  return g;
}

// Landing light (x_landlight detail): a tapered, painted can with a chrome bezel, a polished parabolic reflector bowl, a
// glowing lamp in its focus behind a little shield, and a clear domed cover glass; two mounting lugs. Lens faces -z.
function landLightBuild(color) {
  const g = new THREE.Group(), b = new Bag(), nb = new Bag(), R = 0.112;
  const can = new THREE.Mesh(revolve([[-0.072, R + 0.004], [-0.066, 0.124], [0.03, 0.118], [0.07, 0.095], [0.08, 0.05], [0.082, 0]], { segs: 32 }), PM.skin(color));
  can.userData.openOk = 'front: the reflector bowl and bezel fill it'; g.add(can);
  b.add(revolve(smoothPts([[-0.07, R], [-0.05, R * 0.82], [-0.03, R * 0.56], [-0.012, R * 0.28], [-0.004, 0.012]], 12), { segs: 32 }), mirrorMat());
  const bez = new THREE.TorusGeometry(R + 0.006, 0.011, 8, 36); bez.translate(0, 0, -0.072); b.add(bez, M.chrome());
  const lampG = new THREE.SphereGeometry(0.026, 14, 10); lampG.scale(1, 1, 1.3); lampG.translate(0, 0, -0.03);
  const lamp = new THREE.Mesh(lightGeometry(lampG, 2), PM.light()); lamp.userData.planeLight = true; lamp.userData.cosmetic = true; lamp.castShadow = false; g.add(lamp);
  const sh = new THREE.CylinderGeometry(0.03, 0.03, 0.012, 14); sh.rotateX(Math.PI / 2); sh.translate(0, 0, -0.06); nb.add(sh, M.chrome()); // bulb shield
  const rs = 0.3, th = Math.asin((R + 0.004) / rs), cap = new THREE.SphereGeometry(rs, 32, 4, 0, Math.PI * 2, 0, th); cap.rotateX(-Math.PI / 2); cap.translate(0, 0, -0.072 + rs * Math.cos(th));
  const glass = new THREE.Mesh(cap, landLensMat()); glass.userData.cosmetic = true; glass.castShadow = false; g.add(glass);
  for (const sx of [-1, 1]) { const lug = new THREE.BoxGeometry(0.02, 0.05, 0.06); lug.translate(sx * 0.06, 0.11, 0.03); nb.add(lug, M.darkMetal()); }
  b.to(g); nb.to(g, true);
  g.traverse((o) => { if (o.isMesh && o.material === mirrorMat()) { o.castShadow = false; o.userData.noShadow = true; } }); // (the reflector bowl is inside the can: its shadow falls within the can's)
  return g;
}

// Position light (x_navlight detail): a streamlined teardrop housing (half sunk into the skin it sits on) with a domed
// lens over its front half. The lens is the part's bulb: aircraft.js colours it by side in flight (red left, green right,
// white on the centreline) and blinks the white strobe; the assembly pass gives it the same colour in the hangar and
// turns the head to face the airflow whatever the part's rotation (kern/build/fitting.h). userData.navHead is the head.
function navLightBuild(color) {
  const g = new THREE.Group(), head = new THREE.Group(), b = new Bag(), yc = 0.03;
  const house = revolve(smoothPts([[-0.13, 0], [-0.115, 0.032], [-0.07, 0.056], [0.0, 0.06], [0.08, 0.042], [0.15, 0.012], [0.165, 0]], 18), { segs: 24, sy: 0.85 });
  house.translate(0, yc, 0); b.add(house, PM.skin(color));
  const base = new THREE.CylinderGeometry(0.07, 0.085, 0.03, 18); base.scale(1, 1, 1.9); base.translate(0, -0.005, 0.02); b.add(base, PM.skin(color));
  const lensG = revolve(smoothPts([[-0.142, 0], [-0.125, 0.036], [-0.08, 0.062], [-0.03, 0.068], [-0.004, 0.066]], 14).concat([[-0.003, 0]]), { segs: 24, sy: 0.85 }); lensG.translate(0, yc, 0);
  const lens = new THREE.Mesh(lensG, navLensMat().clone()); lens.castShadow = false; lens.userData.cosmetic = true; lens.userData.navLens = true; head.add(lens);
  const bulbG = new THREE.SphereGeometry(0.03, 12, 8); bulbG.scale(1, 0.85, 1.4); bulbG.translate(0, yc, -0.06);
  const bulb = new THREE.Mesh(bulbG, M.light(0xffffff).clone()); bulb.castShadow = false; head.add(bulb);
  const bez = new THREE.TorusGeometry(0.064, 0.007, 6, 28); bez.scale(1, 0.85, 1); bez.translate(0, yc, -0.004); b.add(bez, M.chrome());
  b.to(head); g.add(head);
  g.userData.bulb = bulb; g.userData.navHead = head; g.userData.navLens = lens;
  return g;
}

MODELS.ck_glassnose = (c, lv) => {
    if (lv) return glassNoseBuild(c); // detail: framed panes of real glass, a gun in the nose ring, the bomb aimer's station inside
    const g = new THREE.Group();
    const glass = new THREE.Mesh(new THREE.SphereGeometry(0.7, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), PM.canopy()); glass.rotation.x = -Math.PI / 2; glass.scale.z = 1.4; g.add(glass);
    for (let i = 0; i < 6; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.018, 6, 24, Math.PI), PM.skin(c)); r.rotation.z = (i / 6) * Math.PI; r.rotation.y = Math.PI / 2; r.scale.set(1.4, 1, 1); const h = new THREE.Group(); h.rotation.x = 0; h.add(r); g.add(h); }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.04, 8, 32), PM.skin(c)); g.add(ring);
    return g;
  };

MODELS.x_navlight = (c, lv) => { if (lv) return navLightBuild(c); // detail: a teardrop housing with a coloured lens (kern/build/fitting.h colours and aims it)
    const g = new THREE.Group(); const base = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.06, 10), PM.skin(c)); g.add(base);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), M.light(0xffffff).clone()); bulb.position.y = 0.05; g.add(bulb); g.userData.bulb = bulb; return g; };

MODELS.x_landlight = (c, lv) => { if (lv) return landLightBuild(c); // detail: bezel, reflector bowl, glowing lamp, cover glass
    const g = new THREE.Group(); const h = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.09, 0.15, 14), PM.skin(c)); h.rotation.x = Math.PI / 2; g.add(h);
    const lens = new THREE.Mesh(lightGeometry(new THREE.CircleGeometry(0.11, 14), 2), PM.light()); lens.userData.planeLight = true; lens.position.z = -0.08; lens.rotation.y = Math.PI; g.add(lens); return g; };
