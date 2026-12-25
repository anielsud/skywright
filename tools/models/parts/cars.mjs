// Cars and trucks, the heli cabin and the rocket stage. (index.mjs: how these become models.)
import * as THREE from 'three';
import { profileR } from '../../../src/capsule.js';
import { capsuleCouch, capsuleLayout, glassDisc, loop, revolveXY, winD } from './capsule.mjs';
import { Rig, cornerGeometry, cornerLinks } from './carRig.mjs';
import { M } from '../../../src/materials.js';
import { PARTS, revolve, riseOf, smoothProfile } from '../../../src/parts.js';
import { gearLeg } from './gears.mjs';
import { Bag, V, bar, clipGeometry, pipe, ringLoft, seatGeo, shell, tube } from '../../../src/partDetail.js';
import { PM } from '../../../src/planeMaterials.js';
import { CORNERS, heliCrewBay } from '../../../src/vehicleParts.js';
import { chaikin, superLoft } from './common.mjs';
import { lampRect, secAt, topY } from './cabs.mjs';
import { cabinLining, knobby, liner, rimPaint, tubePaint } from '../../../src/partMaterials.js';

export const MODELS = {};

// Cut the layout's windows into a body's skin (the skin mesh: g's glazed mesh, else its biggest), glaze and frame them,
// and line the cabin behind them. A window the body's own builder already cut (no skin left inside it) is left alone.
function capsuleWindows(g, prof, seat) {
  const L = capsuleLayout(prof, seat); g.userData.capsuleSeat = seat; // (CapsuleView finds the crewed body by this)
  let skin = null, most = 0;
  g.traverse((o) => { if (!o.isMesh || o.material?.side === THREE.BackSide) return; const n = o.geometry.attributes.position.count; if (o.userData.openOk) { if (!skin?.userData.openOk) skin = o; } else if (!skin?.userData.openOk && n > most) { most = n; skin = o; } });
  if (!skin) return L;
  const P = skin.geometry.attributes.position, v = new THREE.Vector3();
  const n = P.count, az = new Float64Array(n), rr = new Float64Array(n), zz = new Float64Array(n); for (let i = 0; i < n; i++) { v.fromBufferAttribute(P, i); az[i] = Math.atan2(v.y, v.x); rr[i] = Math.hypot(v.x, v.y); zz[i] = v.z; }
  const todo = L.wins.filter((w) => { for (let i = 0; i < n; i++) if (Math.abs(zz[i] - w.z) < w.r && winD(w, az[i], zz[i], rr[i]) < -0.03) return true; return false; });
  if (!todo.length) return L;
  const d = new Float32Array(n);
  for (let i = 0; i < n; i++) { let m = Infinity; for (const w of todo) if (Math.abs(zz[i] - w.z) - w.r < m + 1e-6) m = Math.min(m, winD(w, az[i], zz[i], rr[i])); d[i] = m; } // (no nearer than its distance along z)
  const cut = clipGeometry(skin.geometry, d);
  if (cut) { skin.geometry.dispose(); skin.geometry = cut; skin.userData.openOk = 'capsule windows: glazed'; }
  const b = new Bag();
  for (const w of todo) {
    g.add(new THREE.Mesh(glassDisc(prof, w, w.r + 0.03, -0.03), PM.canopy(0x1d2a33)));
    b.add(pipe(loop(prof, w, w.r + 0.02, 0.008), 0.03, 8, 80), M.darkMetal());
  }
  // the dark cabin wall behind windows that the body's own lining doesn't reach (a skin is one-sided: through the glass
  // you'd see out of the far side)
  const zs = todo.map((w) => w.z), z0 = Math.min(...zs) - 0.4, z1 = Math.max(...zs) + 0.4, pts = [];
  for (let z = z0; z <= z1 + 1e-6; z += 0.05) pts.push([z, profileR(prof, z) - 0.04]);
  b.add(revolveXY(pts, 48), liner());
  b.to(g);
  return L;
}

// Knobby tyre around X: a lathe of the tyre section with staggered tread blocks (and shoulder lugs) pushed out.
// lugs (monster tyres): deep chevron paddle lugs, as deep as a tenth of the radius, cut down into the carcass so their
// tops stay at the rolling radius. Still one lathe: the tread costs no extra meshes or draw calls.
function knobbyTyre(r, w, { blocks = 18, rim = 0.6, knob = 0.045, closed = false, lugs = false } = {}) {
  if (lugs) knob = Math.max(knob, r * 0.1);
  const sink = lugs ? knob * 0.65 : 0, skew = lugs ? 0.55 : 0;
  const NA = blocks * (lugs ? 12 : 8), prof = [];
  const ri = r * rim, sh = Math.min(r * 0.18, w * 0.3); // inner (bead) radius, shoulder rounding
  // section from the left bead round the tread to the right bead: [x, rho, tread?]
  for (let i = 0; i <= 4; i++) { const t = i / 4; prof.push([-w / 2 + 0.01 * Math.sin(t * Math.PI), ri + (r - sh - ri) * t, 0]); }
  for (let i = 1; i <= 4; i++) { const a = (i / 4) * Math.PI / 2; prof.push([-w / 2 + sh - Math.cos(a) * sh, r - sh + Math.sin(a) * sh, i >= 2 ? 1 : 0.5]); }
  for (let i = 1; i < 6; i++) prof.push([-w / 2 + sh + (w - 2 * sh) * (i / 6), r, 1]);
  for (let i = 0; i <= 4; i++) { const a = (i / 4) * Math.PI / 2; prof.push([w / 2 - sh + Math.sin(a) * sh, r - sh + Math.cos(a) * sh, i <= 2 ? 1 : 0.5]); }
  for (let i = 1; i <= 4; i++) { const t = i / 4; prof.push([w / 2 - 0.01 * Math.sin(t * Math.PI), r - sh - (r - sh - ri) * t, 0]); }
  const pos = [], uv = [], idx = [], NP = prof.length;
  for (let a = 0; a <= NA; a++) {
    const ph = (a / NA) * Math.PI * 2;
    for (let j = 0; j < NP; j++) {
      const [x, rho0, tr] = prof[j], side = x > 0 ? 1 : 0, rho = tr ? rho0 - sink * (tr === 1 ? 1 : 0.6) : rho0;
      const u = (a / NA) * blocks * 2 + 0.5 + skew * Math.abs(x) / w, cell = Math.floor(u) % (blocks * 2), sub = u % 1; // (skewed: chevrons)
      // block pattern: alternating left / right blocks, wide shoulder lugs every other block
      const onBlock = sub > 0.12 && sub < 0.88 && ((cell + side) % 2 === 0 ? Math.abs(x) > w * 0.04 : Math.abs(x) > w * 0.3);
      const lug = tr === 0.5 && (cell + side) % 2 === 0 && sub > 0.15 && sub < 0.85;
      const k = tr === 1 ? (onBlock ? knob : 0) : lug ? knob * 0.7 : 0;
      pos.push(x * (1 + (tr ? k * 0.4 : 0)), Math.cos(ph) * (rho + k), Math.sin(ph) * (rho + k)); uv.push(a / NA, j / (NP - 1));
    }
  }
  for (let a = 0; a < NA; a++) for (let j = 0; j < NP - 1; j++) { const i0 = a * NP + j, i1 = (a + 1) * NP + j; idx.push(i0, i1, i0 + 1, i1, i1 + 1, i0 + 1); }
  // detail: the bead seat closes the section (the tyre was an open lathe: from the inner side you looked through it)
  if (closed) for (let a = 0; a < NA; a++) { const i0 = a * NP + NP - 1, i1 = (a + 1) * NP + NP - 1, j0 = a * NP, j1 = (a + 1) * NP; idx.push(i0, i1, j0, i1, j1, j0); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// Beadlock rim: barrel, a bolted ring on the outer face, six spokes and a hub cap (outer face towards +X).
function beadlockRim(r, w, color, lv, seat = 0.62) {
  const b = new Bag(), paint = rimPaint(color), steel = M.steel(), dark = M.darkMetal(), rr = r * seat;
  const barrel = new THREE.CylinderGeometry(rr, rr, w * (lv ? 0.99 : 0.86), 28, 1, true); barrel.rotateZ(Math.PI / 2); b.add(lv ? shell(barrel, r * 0.03) : barrel, dark); // (detail: out to the tyre's beads)
  if (lv) { // the inner side: the rim's back face dished in, a hub with studs where the axle comes in, and a brake rotor and caliper
    const back = new THREE.CylinderGeometry(rr * 0.97, rr * 0.97, 0.02, 28); back.rotateZ(Math.PI / 2); back.translate(-w * 0.2, 0, 0); b.add(back, dark);
    const hubIn = new THREE.CylinderGeometry(rr * 0.24, rr * 0.3, w * 0.18, 16); hubIn.rotateZ(Math.PI / 2); hubIn.translate(-w * 0.3, 0, 0); b.add(hubIn, paint);
    const rotor = new THREE.CylinderGeometry(rr * 0.62, rr * 0.62, 0.025, 28); rotor.rotateZ(Math.PI / 2); rotor.translate(-w * 0.33, 0, 0); b.add(rotor, steel);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, s = new THREE.CylinderGeometry(r * 0.02, r * 0.02, w * 0.1, 6); s.rotateZ(Math.PI / 2); s.translate(-w * 0.36, Math.cos(a) * rr * 0.18, Math.sin(a) * rr * 0.18); b.add(s, M.chrome()); }
  }
  const ring = new THREE.TorusGeometry(rr * 0.97, r * 0.05, 8, 32); ring.rotateY(Math.PI / 2); ring.translate(w * 0.4, 0, 0); b.add(ring, paint);
  const face = new THREE.CylinderGeometry(rr * (lv ? 0.99 : 0.92), rr * (lv ? 0.99 : 0.92), 0.02, 28); face.rotateZ(Math.PI / 2); face.translate(w * 0.18, 0, 0); b.add(face, dark); // (detail: out to the barrel)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    b.add(bar(V(w * 0.32, c * rr * 0.22, s * rr * 0.22), V(w * 0.36, c * rr * 0.9, s * rr * 0.9), r * 0.11, r * 0.06), paint);
  }
  const hub = new THREE.CylinderGeometry(rr * 0.28, rr * 0.34, w * 0.2, 16); hub.rotateZ(-Math.PI / 2); hub.translate(w * 0.36, 0, 0); b.add(hub, paint);
  const cap = new THREE.CylinderGeometry(rr * 0.12, rr * 0.12, w * 0.08, 12); cap.rotateZ(Math.PI / 2); cap.translate(w * 0.48, 0, 0); b.add(cap, M.chrome());
  if (lv) for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, bolt = new THREE.CylinderGeometry(r * 0.018, r * 0.018, 0.03, 6); bolt.rotateZ(Math.PI / 2); bolt.translate(w * 0.43, Math.cos(a) * rr * 0.97, Math.sin(a) * rr * 0.97); b.add(bolt, steel); }
  return b;
}

// Off-road corner: knobby tyre on a beadlock rim, coil-over shock (body on the strut, shaft and spring ride with the
// wheel) and A-arms out to an inboard pivot. Same contract as parts.js gearLeg: origin = strut top, userData.strut /
// .wheels (children spin about X) / .steer / .wheelsFixed (follows the wheel without spinning).
function offroadCorner({ r, w, len, color, steer, lv, arm = 0.55, blocks = 18, lugs = false, tread = 'knobby' }) {
  if (lv) return cornerDetail({ r, w, len, color, steer, arm, blocks, lugs, tread });
  const g = new THREE.Group(), strut = new THREE.Group(), wheels = new THREE.Group(), fixed = new THREE.Group();
  wheels.position.y = -len; fixed.position.y = -len;
  const sB = new Bag(), fB = new Bag(), steel = M.steel(), chrome = M.chrome(), dark = M.darkMetal(), arms = tubePaint(0x26272b);
  const xi = -(w / 2 + r * 0.22); // shock line, just inboard of the tyre
  // shock body (on the chassis) and reservoir
  const body = new THREE.CylinderGeometry(r * 0.09, r * 0.09, len * 0.55, 12); body.translate(xi, -len * 0.27, 0); sB.add(body, M.paint(color, 'metal'));
  const cap = new THREE.CylinderGeometry(r * 0.12, r * 0.12, 0.05, 12); cap.translate(xi, -0.02, 0); sB.add(cap, dark);
  const res = new THREE.CylinderGeometry(r * 0.06, r * 0.06, len * 0.35, 10); res.translate(xi - r * 0.16, -len * 0.18, r * 0.06); sB.add(res, M.paint(color, 'metal'));
  // shaft + spring ride with the wheel
  const shaft = new THREE.CylinderGeometry(r * 0.04, r * 0.04, len * 0.7, 8); shaft.translate(xi, len * 0.35 + r * 0.1, 0); fB.add(shaft, chrome);
  const coil = []; for (let k = 0; k <= 48; k++) { const a = k * 0.85; coil.push(V(xi + Math.cos(a) * r * 0.13, r * 0.15 + (k / 48) * len * 0.62, Math.sin(a) * r * 0.13)); }
  fB.add(tube(coil, r * 0.022, 5, 120), M.paint(0xf2b705, 'gloss'));
  // knuckle and A-arms (upper and lower wishbones to an inboard pivot)
  const kn = new THREE.BoxGeometry(r * 0.16, r * 0.55, r * 0.22); kn.translate(-w * 0.32, 0, 0); fB.add(kn, dark);
  for (const [y, zz] of [[r * 0.24, r * 0.5], [-r * 0.18, r * 0.62]]) for (const sz of [-1, 1]) fB.add(bar(V(-w * 0.32, y, 0), V(-w / 2 - arm, y + r * 0.05, sz * zz), r * 0.07, r * 0.07, true, 8), arms);
  // chassis brackets carrying the arms' inboard pivots up to the mount (the pivots hung in the air under the body)
  if (lv) for (const sz of [-1, 1]) { const xp = -w / 2 - arm, zp = sz * r * 0.56; sB.add(bar(V(xp, -len - r * 0.2, zp), V(xp, 0.02, zp * 0.85), r * 0.13, r * 0.06), dark); sB.add(bar(V(xp, -len + r * 0.3, zp), V(xi, -0.02, 0), r * 0.06, r * 0.06, true, 6), dark); }
  const axle = new THREE.CylinderGeometry(r * 0.05, r * 0.05, w * 0.6, 8); axle.rotateZ(Math.PI / 2); axle.translate(-w * 0.2, 0, 0); fB.add(axle, steel);
  // the spinning wheel: tyre + rim
  const wh = new THREE.Group(); const tb = new Bag(); tb.add(knobbyTyre(r, w, { blocks, closed: !!lv, lugs: lugs && !!lv }), knobby()); tb.to(wh); beadlockRim(r, w, color, lv).to(wh);
  wheels.add(wh);
  sB.to(strut); fB.to(fixed); strut.add(fixed); strut.add(wheels); g.add(strut);
  g.userData.strut = strut; g.userData.wheels = wheels; g.userData.steer = steer; g.userData.wheelsFixed = fixed;
  return g;
}

// Detail corner (every car wheel: off-road, monster and road): the tyre seated on its rim, and a knuckle that steers
// with the wheel, carrying the hub, brake caliper, ball joints and steering arm. The suspension that joins it to the
// chassis moves (carRig.mjs): wishbones pivot, the coil-over squeezes, so nothing parts company when the wheel rises.
// The assembly pass (kern/fittings.h) swaps the wishbones for a solid axle where the vehicle has one and carries the
// chassis mounts up to the real body. On its own (part pictures) the corner shows its links at rest.
function cornerDetail({ r, w, len, color, steer, arm = 0.55, blocks = 18, lugs = false, tread = 'knobby' }) {
  const g = new THREE.Group(), strut = new THREE.Group(), wheels = new THREE.Group(), fixed = new THREE.Group();
  wheels.position.y = -len; fixed.position.y = -len;
  const sB = new Bag(), fB = new Bag(), nB = new Bag(), steel = M.steel(), dark = M.darkMetal(), paint = M.paint(color, 'metal');
  const c = { r, w, len, arm, strut, fixed, part: g, steer, mats: { arm: tubePaint(0x26272b), dark, shock: paint, chrome: M.chrome(), spring: M.paint(0xf2b705, 'gloss') } };
  const G = cornerGeometry(c);
  // knuckle (steers with the wheel): upright, ball joints, stub axle into the hub, caliper over the rotor, steering arm
  const kn = new THREE.BoxGeometry(r * 0.15, r * 0.56, r * 0.22); kn.translate(G.kx, r * 0.03, 0); fB.add(kn, dark);
  for (const p of [G.U, G.L]) { const bj = new THREE.SphereGeometry(r * 0.06, 10, 8); bj.translate(p.x, p.y, p.z); fB.add(bj, steel); }
  const stub = new THREE.CylinderGeometry(r * 0.07, r * 0.08, Math.abs(G.kx) - w * 0.2, 12); stub.rotateZ(Math.PI / 2); stub.translate((G.kx - w * 0.2) / 2, 0, 0); fB.add(stub, steel);
  const cal = new THREE.BoxGeometry(r * 0.09, r * 0.2, r * 0.16); cal.translate(-w * 0.31, r * 0.3, r * 0.12); fB.add(cal, M.paint(0xc8102e, 'gloss'));
  fB.add(bar(V(G.kx, r * 0.03, r * 0.1), V(G.kx, r * 0.24, r * 0.14), r * 0.05, r * 0.05), dark); // caliper bracket
  if (steer) fB.add(bar(V(G.kx, -r * 0.08, 0), V(G.kx - r * 0.06, -r * 0.1, r * 0.36), r * 0.06, r * 0.045), dark);
  // the spinning wheel: tyre (seated on the rim's bead seats) and rim
  const wh = new THREE.Group(), tb = new Bag();
  const road = tread === 'road', ty = knobbyTyre(r, w, road ? { blocks: 6, knob: 0, rim: 0.66, closed: true } /* (a smooth road tread: no lugs to draw) */ : { blocks, closed: true, lugs, rim: 0.62 });
  tb.add(ty, knobby()); tb.to(wh); beadlockRim(r, w, color, 2, road ? 0.66 : 0.62).to(wh); wheels.add(wh);
  // static on the strut: the shock's remote reservoir on its top mount
  const res = new THREE.CylinderGeometry(r * 0.06, r * 0.06, len * 0.32, 10); res.translate(G.xi - r * 0.17, -len * 0.2, r * 0.05); sB.add(res, paint);
  sB.add(bar(V(G.xi, -0.05, 0), V(G.xi - r * 0.17, -0.05, r * 0.05), r * 0.05, r * 0.05, true, 6), dark);
  sB.add(bar(V(G.xi, -len * 0.04, 0), V(G.xi - r * 0.17, -len * 0.04 - 0.02, r * 0.05), r * 0.03, r * 0.03, true, 6), M.black()); // hose
  sB.to(strut); fB.to(fixed); nB.to(fixed, true); strut.add(fixed); strut.add(wheels); g.add(strut);
  // at rest on its own: the links baked (the assembly pass removes this and rigs them to move)
  const rig = new Rig(g), { links } = cornerLinks(c), fb = new Bag(); g.updateMatrixWorld(true);
  for (const l of links) rig.link(l); rig.bake(fb); const fall = new THREE.Group(); fall.userData.rigFallback = true; fb.to(fall); g.add(fall);
  Object.assign(g.userData, { strut, wheels, steer, wheelsFixed: fixed, corner: c });
  return g;
}

function buggyTub(c, lv) {
  const g = new THREE.Group();
  const S = chaikin([
    { z: -2.2, hw: 0.4, top: -0.08, bot: -0.22, n: 3 },
    { z: -2.05, hw: 0.6, top: -0.02, bot: -0.3, n: 3.5 },
    { z: -1.5, hw: 0.72, top: 0.08, bot: -0.34, n: 4 },
    { z: -0.85, hw: 0.76, top: 0.2, bot: -0.36, n: 4.5 },
    { z: -0.45, hw: 0.78, top: 0.28, bot: -0.36, n: 5 },
    { z: 0.75, hw: 0.78, top: 0.28, bot: -0.36, n: 5 },
    { z: 1.3, hw: 0.74, top: 0.22, bot: -0.33, n: 4.5 },
    { z: 1.85, hw: 0.66, top: 0.16, bot: -0.24, n: 4 },
    { z: 2.0, hw: 0.56, top: 0.1, bot: -0.14, n: 3.5 },
  ], 2);
  // detail: caps facing out (the plain part's nose and tail were see-through) and car paint instead of riveted panels
  const skin = lv ? PM.carPaint(c) : PM.skin(c);
  g.add(new THREE.Mesh(superLoft(S, 44, !!lv), skin)); g.children[0].userData.footTarget = true;
  const scoop = superLoft(chaikin([{ z: -1.52, hw: 0.2, top: 0.24, bot: 0.06, n: 4 }, { z: -1.27, hw: 0.23, top: 0.31, bot: 0.1, n: 4 }, { z: -0.72, hw: 0.23, top: 0.38, bot: 0.2, n: 4 }, { z: -0.62, hw: 0.2, top: 0.36, bot: 0.24, n: 4 }], 1), 24, !!lv); // (ending ahead of the cockpit opening)
  g.add(new THREE.Mesh(scoop, skin)); g.children[1].userData.footTarget = true;
  const b = new Bag(), dark = M.darkMetal(), tp = tubePaint(0x1a1b1e);
  const mouth = new THREE.BoxGeometry(0.3, 0.1, 0.02); mouth.translate(0, 0.17, -1.525); b.add(mouth, M.intake());
  // front bumper / nerf bars / skid plate
  const tb = lv ? pipe : tube; // detail: closed tube ends (the plain part keeps its geometry: its volume centroid is a physics input)
  b.add(tb([V(-0.55, -0.22, -2.0), V(-0.45, -0.18, -2.32), V(0, -0.16, -2.4), V(0.45, -0.18, -2.32), V(0.55, -0.22, -2.0)], 0.045, 8, 40), tp);
  b.add(tb([V(-0.5, 0.0, -2.05), V(-0.35, 0.05, -2.3), V(0.35, 0.05, -2.3), V(0.5, 0.0, -2.05)], 0.035, 8, 30), tp);
  const skid = new THREE.BoxGeometry(0.9, 0.04, 1.2); skid.translate(0, -0.37, -1.4); b.add(skid, M.aluminum());
  for (const sx of [-1, 1]) b.add(tb([V(sx * 0.7, -0.3, -0.9), V(sx * 0.86, -0.28, -0.6), V(sx * 0.86, -0.28, 0.6), V(sx * 0.7, -0.3, 0.9)], 0.04, 8, 30), tp);
  if (lv) { // detail: the guard is one welded structure bolted to the tub: uprights from the top hoop to the bumper, and every
    // tube end, plus two bumper brackets, carried to the nose or the side it mounts on (kern/fittings.h, against the built skin)
    for (const sx of [-1, 1]) b.add(pipe([V(sx * 0.35, 0.05, -2.3), V(sx * 0.42, -0.06, -2.32), V(sx * 0.45, -0.18, -2.32)], 0.03, 8, 16), tp);
    // the tube frame the tub sits on, seen from below: two rails following the floor, cross tubes, a front hoop
    const under = (x, z) => { const sc = secAt(S, z); return 2 * ((sc.top + sc.bot) / 2) - topY(sc, x) - 0.03; };
    for (const sx of [-1, 1]) { const pts = []; for (let z = -1.85; z <= 1.76; z += 0.3) pts.push(V(sx * 0.48, under(0.48, z), z)); b.add(pipe(pts, 0.035, 8, pts.length * 6), tp); }
    for (const z of [-1.55, -0.65, 0.35, 1.35]) b.add(pipe([V(-0.48, under(0.48, z), z), V(0, under(0, z) - 0.005, z), V(0.48, under(0.48, z), z)], 0.03, 8, 12), tp);
    const self = (a, q, r) => footOf(a, q, r, tp, { on: 'self', reach: 0.6 });
    g.userData.feet = [-1, 1].flatMap((sx) => [self(V(sx * 0.5, 0, -2.05), V(sx * 0.35, 0.05, -2.3), 0.035), self(V(sx * 0.55, -0.22, -2.0), V(sx * 0.45, -0.18, -2.32), 0.045),
      { ...self(V(sx * 0.25, -0.17, -2.38), V(sx * 0.25, -0.17, -2.5), 0.03), kind: 'sq' },
      self(V(sx * 0.7, -0.3, -0.9), V(sx * 0.86, -0.28, -0.6), 0.04), self(V(sx * 0.7, -0.3, 0.9), V(sx * 0.86, -0.28, 0.6), 0.04)]);
  }
  // rear: spare-wheel-style diffuser fins and tail lights
  for (const sx of [-0.3, 0, 0.3]) b.add(bar(V(sx, -0.25, 1.7), V(sx, -0.12, 2.05), 0.03, 0.12), dark);
  b.to(g);
  if (lv) {
    const tl = new Bag(); for (const sx of [-1, 1]) lampRect(tl, sx * 0.32, 0.06, 1.99, 0.16, 0.08, 1, 0xff2010); tl.to(g, true);
  }
  return g;
}

// Helicopter cabin: a body of revolution (so kern/build/fitting.h can dress it like any fuselage) with a raised tail joint.
const HELI_PROF = [[-1.05, 0.0], [-1.05, 0.62], [-0.85, 0.82], [-0.2, 0.9], [0.6, 0.86], [1.3, 0.62], [1.9, 0.36], [2.3, 0.22]];

const heliYOff = (z) => (z > 0.5 ? (z - 0.5) * 0.2 : 0);

function heliCabin(c, lv) {
  const g = new THREE.Group(), prof = smoothProfile(HELI_PROF, 40);
  if (lv) heliCabinDetail(g, prof, c); else g.add(new THREE.Mesh(revolve(prof, { sy: 1.12, sx: 0.92, yOff: heliYOff, segs: 40, cap: true }), PM.skin(c)));
  g.userData.body = { prof, sx: 0.92, sy: 1.12, rise: riseOf(prof, heliYOff) };
  // engine cowling hump on top, exhausts
  const hump = revolve(smoothProfile([[-0.2, 0], [0.0, 0.3], [0.8, 0.36], [1.5, 0.22], [1.75, 0]], 20), { segs: 24, sy: 0.7, sx: 1.1, cap: true }); hump.translate(0, 0.86, 0); g.add(new THREE.Mesh(hump, PM.skin(c)));
  const b = new Bag(); for (const sx of [-1, 1]) { const ex = new THREE.CylinderGeometry(0.08, 0.1, 0.32, 12); ex.rotateX(Math.PI / 2.6); ex.translate(sx * 0.3, 1.08, 1.45); b.add(ex, M.darkMetal()); } b.to(g);
  return g;
}

// Detail cabin: no flat disc on the front. A glazed, rounded nose (glass over the top and front with a centre post and a
// framed edge, a painted chin below), a dark cabin seen through it with two seats and a console (crew.js seats the crew),
// and at the back a tapered fairing with a bolted collar where a tail boom plugs in. The whole nose (userData.noseCap)
// is put away by the assembly pass when another part covers the front (a Bubble Nose): then that is the cabin's nose.
function heliCabinDetail(g, prof, c) {
  const sx = 0.92, sy = 1.12, front = prof.findIndex(([, r]) => r > 0.5), z0 = prof[front][0], r0 = prof[front][1], [zt, rt] = prof.at(-1), yt = heliYOff(zt);
  // the skin runs on into the tail-boom fairing (one surface: it used to be a separate cone, whose first ring's normals
  // were bent along the axis by its end disc, so the joint shaded as a groove); uv as before over the cabin itself
  const geo = revolve([...prof.slice(front), [zt + 0.12, rt * 0.94], [zt + 0.3, rt * 0.8], [zt + 0.31, 0]], { sy, sx, yOff: (z) => heliYOff(Math.min(z, zt)), segs: 48, cap: false });
  { const P = geo.attributes.position, U = geo.attributes.uv; for (let i = 0; i < P.count; i++) U.setX(i, (P.getZ(i) - z0) / (zt - z0)); }
  const sk = new THREE.Mesh(geo, PM.skin(c)); sk.userData.openOk = 'glazed nose in front, boom fairing behind'; g.add(sk);
  const inner = new THREE.Mesh(geo, cabinLining(0x4a4e55, 0, 0.9)); inner.castShadow = false; g.add(inner);
  // nose: half an ellipsoid on the front ring, glass above a chin line, paint below (with a wall)
  const nose = new THREE.Group(), b = new Bag(), nb = new Bag(), rx = r0 * sx, ry = r0 * sy, L = 0.62;
  const dome = new THREE.SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2); dome.rotateX(-Math.PI / 2); dome.scale(rx, ry, L); dome.translate(0, 0, z0);
  const P = dome.attributes.position, up = new Float32Array(P.count), dn = new Float32Array(P.count);
  for (let i = 0; i < P.count; i++) { const y = P.getY(i), z = P.getZ(i), chin = -0.28 * ry - 0.35 * (z0 - z); up[i] = y - chin; dn[i] = chin - y; }
  const glass = clipGeometry(dome, up), chin = clipGeometry(dome, dn);
  if (glass) nose.add(new THREE.Mesh(glass, PM.canopy(0x1d2a33)));
  if (chin) b.add(shell(chin, 0.02), PM.skin(c));
  const ring = new THREE.TorusGeometry(1, 0.03, 8, 48); ring.scale(rx, ry, 1); ring.translate(0, 0, z0); b.add(ring, PM.skin(c));
  const post = []; for (let i = 0; i <= 12; i++) { const a = (i / 12) * Math.PI * 0.62; post.push(V(0, Math.cos(a) * ry * 1.01, z0 - Math.sin(a) * L * 1.01)); } b.add(pipe(post, 0.022, 6, 30), PM.skin(c));
  // the cabin skin's inside half-width at (y, z) (the same ellipse sections the skin is revolved from)
  const rAt = (z) => { for (let i = 1; i < prof.length; i++) if (prof[i][0] >= z) { const [za, ra] = prof[i - 1], [zb, rb] = prof[i]; return ra + (rb - ra) * ((z - za) / (zb - za || 1)); } return prof.at(-1)[1]; };
  const halfW = (y, z) => { const r = rAt(z), k = (y - heliYOff(z)) / (r * sy); return k * k >= 1 ? 0 : r * sx * Math.sqrt(1 - k * k); };
  // console: a dash across the front of the cabin, its ends on the skin (it stood free in the middle)
  { const cy = -0.3 * ry, cz = z0 + 0.12, q = new THREE.Matrix4().makeRotationX(-0.55); let w = Infinity;
    for (const sy2 of [-1, 1]) for (const sz of [-1, 1]) { const c = V(0, sy2 * 0.05, sz * 0.12).applyMatrix4(q); w = Math.min(w, halfW(cy + c.y, cz + c.z)); }
    const con = new THREE.BoxGeometry(2 * w + 0.008, 0.1, 0.24); con.applyMatrix4(q); con.translate(0, cy, cz); b.add(con, M.black()); }
  // floor: a deck from the nose ring back to the bulkhead whose edges follow the skin (a box 1.5 x the nose ring wide
  // hung in the air), the seats standing on it
  { const top = -0.498, bot = top - 0.03, z1 = z0 + 1.25, n = 14, rows = [];
    for (let k = 0; k <= n; k++) { const z = z0 + (z1 - z0) * (k / n), wt = halfW(top, z) - 0.002, wb = halfW(bot, z) - 0.002; rows.push([V(-wt, top, z), V(wt, top, z), V(wb, bot, z), V(-wb, bot, z)]); }
    b.add(ringLoft(rows, true, true), M.paint(0x2b2d31, 'matte')); }
  const seats = heliCrewBay(b, -0.498, -0.288, z0 + 0.92); // (on boxes on the deck: the seats stood on it, pan 10 cm off the floor)
  { const zb = z0 + 1.25, rb = prof.find(([z]) => z >= zb)?.[1] ?? r0, bh = new THREE.CircleGeometry(rb * 0.99, 40); bh.scale(sx, sy, 1); bh.rotateY(Math.PI); bh.translate(0, heliYOff(zb), zb); b.add(bh, M.paint(0x4a4e55, 'matte')); } // bulkhead behind the seats
  b.to(nose); nb.to(nose, true); g.add(nose);
  g.userData.noseCap = { obj: nose, front: [0, 0, z0 - L * 0.6] };
  g.userData.seats = seats; // pilot right
  // tail-boom joint: the cabin's tail tapers on into a short fairing with a bolted collar (closed if nothing plugs in)
  const cb = new Bag(), col = new THREE.TorusGeometry(rt * 0.84, 0.022, 6, 32); col.scale(sx, sy, 1); col.translate(0, yt, zt + 0.24); cb.add(col, M.darkMetal());
  for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2, bolt = new THREE.SphereGeometry(0.012, 6, 4); bolt.translate(Math.cos(a) * rt * 0.86 * sx, yt + Math.sin(a) * rt * 0.86 * sy, zt + 0.24); cb.add(bolt, M.steel()); }
  const n0 = g.children.length; cb.to(g); for (const m of g.children.slice(n0)) { m.userData.trim = 'boom collar: a bolted flange standing proud of the skin, not part of it'; m.userData.keepShape = true; }
  const whole = [...prof, [zt + 0.12, rt * 0.94], [zt + 0.3, rt * 0.8]]; g.userData.tube = { prof: whole, sx, sy, rise: riseOf(whole, (z) => heliYOff(Math.min(z, zt))) }; // the cabin with its boom fairing (kern/build/joins.h fairs a boom into it)
}

// a foot spec for kern/fittings.h: the tube end `a` (coming from `q`), radius, material
export const footOf = (a, q, r, mat, o = {}) => ({ p: a.toArray(), d: a.clone().sub(q).normalize().toArray(), r, kind: 'rod', mat, on: 'body', ...o });

// Rocket stage: a tall cylinder with an ogive nose (a body of revolution, so kern/build/fitting.h dresses it like a fuselage).
const ROCKET_PROF = [...smoothProfile([[-7.2, 0], [-6.8, 0.32], [-6.0, 0.66], [-5.0, 0.86], [-4.4, 0.9]], 20), [3.0, 0.9], [3.9, 0.9], [4.0, 0.84]];

MODELS.fus_buggy = (c, lv) => buggyTub(c, lv);
MODELS.fus_heli = (c, lv) => heliCabin(c, lv);
MODELS.c_rollcage = (c, lv) => {
    const g = new THREE.Group(), b = new Bag(), p = tubePaint(c), r = 0.042, tb = lv ? pipe : tube;
    const hoopF = [V(-0.64, 0, -0.85), V(-0.6, 0.55, -0.6), V(-0.5, 0.95, -0.32), V(0.5, 0.95, -0.32), V(0.6, 0.55, -0.6), V(0.64, 0, -0.85)];
    const hoopM = [V(-0.66, 0, 0.5), V(-0.63, 0.75, 0.47), V(-0.48, 1.0, 0.45), V(0.48, 1.0, 0.45), V(0.63, 0.75, 0.47), V(0.66, 0, 0.5)];
    b.add(tb(hoopF, r, 8, 60), p); b.add(tb(hoopM, r, 8, 60), p);
    for (const sx of [-1, 1]) {
      b.add(bar(V(sx * 0.5, 0.95, -0.32), V(sx * 0.48, 1.0, 0.45), r * 2, r * 2, true, 8), p); // roof rails
      b.add(bar(V(sx * 0.48, 1.0, 0.45), V(sx * 0.56, 0.0, 1.75), r * 2, r * 2, true, 8), p); // rear braces
      b.add(bar(V(sx * 0.64, 0.38, -0.72), V(sx * 0.65, 0.38, 0.49), r * 1.8, r * 1.8, true, 8), p); // door bars
      b.add(bar(V(sx * 0.62, 0.0, -0.85), V(sx * 0.62, 0.38, -0.72), r * 1.8, r * 1.8, true, 8), p);
    }
    b.add(bar(V(-0.62, 0.05, 0.5), V(0.48, 1.0, 0.45), r * 1.8, r * 1.8, true, 8), p); // X behind the seat
    b.add(bar(V(-0.5, 0.95, -0.32), V(0.48, 1.0, 0.45), r * 1.6, r * 1.6, true, 8), p); // roof diagonal
    b.to(g);
    // detail: every tube that ends low is carried down to the body it stands on and welded to a foot plate (kern/fittings.h)
    if (lv) g.userData.feet = [[hoopF, 0], [hoopF, 1], [hoopM, 0], [hoopM, 1]].map(([h, e]) => { const a = e ? h.at(-1) : h[0], q = e ? h.at(-2) : h[1]; return footOf(a, q, r, p); })
      .concat([-1, 1].map((sx) => footOf(V(sx * 0.56, 0.0, 1.75), V(sx * 0.48, 1.0, 0.45), r, p)));
    return g;
  };

MODELS.c_rearwing = (c, lv) => {
    const g = new THREE.Group(), b = new Bag(), skin = lv ? PM.carPaint(c) : PM.skin(c);
    const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.quadraticCurveTo(0.12, 0.07, 0.48, 0.025); sh.lineTo(0.5, 0.0); sh.quadraticCurveTo(0.2, -0.015, 0, 0);
    const blade = new THREE.ExtrudeGeometry(sh, { depth: 1.5, bevelEnabled: false }); blade.translate(0, 0, -0.75); blade.rotateY(Math.PI / 2); blade.rotateX(-0.12); blade.translate(0, 0.62, -0.2); b.add(blade, skin);
    for (const sx of [-1, 1]) {
      const ep = new THREE.BoxGeometry(0.025, 0.36, 0.62); ep.translate(sx * 0.76, 0.6, 0.02); b.add(ep, skin);
      // (detail: the struts rise into the blade's underside at mid-chord; they stopped short of it, in front)
      b.add(lv ? bar(V(sx * 0.32, 0, -0.36), V(sx * 0.32, 0.6, -0.43), 0.05, 0.16) : bar(V(sx * 0.32, 0, 0.05), V(sx * 0.32, 0.6, 0.0), 0.05, 0.16), tubePaint(0x1a1b1e));
    }
    b.to(g);
    if (lv) g.userData.feet = [-1, 1].map((sx) => footOf(V(sx * 0.32, 0.0, -0.36), V(sx * 0.32, 0.6, -0.43), 0.04, tubePaint(0x1a1b1e), { on: 'any' })); // struts down onto the deck
    return g;
  };

MODELS.fus_rocket = (c, lv) => {
    const g = new THREE.Group();
    g.userData.body = { prof: ROCKET_PROF, sx: 1, sy: 1, rise: null };
    const b = new Bag(); // stage rings
    for (const z of [-4.4, -1.2, 2.2]) { const r = new THREE.TorusGeometry(0.905, 0.025, 6, 40); r.translate(0, 0, z); b.add(r, M.darkMetal()); }
    if (!lv) { g.add(new THREE.Mesh(revolve(ROCKET_PROF, { segs: 40, cap: true }), PM.skin(c))); b.to(g); return g; }
    // detail: a crew porthole in the capsule section with an astronaut looking out (the Rocket had no crew at all)
    const W = { z: -3.75, r: 0.3 }, skin = revolve([...ROCKET_PROF.filter((q) => q[0] <= -4.4), ...Array.from({ length: 16 }, (_, k) => [-4.3 + k * 0.1, 0.9]), ...Array.from({ length: 6 }, (_, k) => [-2.8 + k, 0.9]), ...Array.from({ length: 9 }, (_, k) => [3.0 + k * 0.1, 0.9]), ...ROCKET_PROF.filter((q) => q[0] >= 3.9)], { segs: 64, cap: true }); // denser rings round the porthole, and towards the tail (a stage stacked on it is faired in)
    const P = skin.attributes.position, d = new Float32Array(P.count), v = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); d[i] = v.x > 0 ? Math.hypot(Math.atan2(v.y, v.x) * 0.9, v.z - W.z) - W.r : 1; }
    const cut = clipGeometry(skin, d) || skin, sk = new THREE.Mesh(cut, PM.skin(c)); sk.userData.openOk = 'porthole: glazed'; g.add(sk);
    const inner = new THREE.Mesh(revolve([[-5.0, 0.86], [-2.6, 0.88]], { segs: 32, cap: true }), cabinLining(0x3a3d42, 0, 0.9)); g.add(inner);
    // glass, frame ring and bolt circle laid on the curved skin (the porthole is a circle in arc length round the
    // tank and z, as cut above): the flat ring and bolts stood off the curve, the bolts up to 8 cm proud of it
    const Rs = 0.9, onSkin = (s, dz, rr = Rs) => V(Math.cos(s / Rs) * rr, Math.sin(s / Rs) * rr, W.z + dz); // s: arc length from +x
    const glass = new THREE.CircleGeometry(W.r + 0.03, 28), GP = glass.attributes.position;
    for (let i = 0; i < GP.count; i++) { const p = onSkin(GP.getX(i), GP.getY(i), Rs - 0.03); GP.setXYZ(i, p.x, p.y, p.z); }
    glass.computeVertexNormals(); g.add(new THREE.Mesh(glass, PM.canopy(0x1d2a33)));
    const loop = (rr, n) => Array.from({ length: n + 1 }, (_, k) => { const a = (k / n) * Math.PI * 2; return onSkin(Math.sin(a) * rr, Math.cos(a) * rr, Rs + 0.008); });
    b.add(pipe(loop(W.r + 0.02, 40), 0.035, 8, 80), M.darkMetal());
    for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2, bolt = new THREE.SphereGeometry(0.014, 6, 4), p = onSkin(Math.sin(a) * (W.r + 0.075), Math.cos(a) * (W.r + 0.075), Rs + 0.004); bolt.translate(p.x, p.y, p.z); b.add(bolt, M.steel()); }
    b.to(g);
    // more windows for the crew to look out of (capsule.js: also the first-person cabin, laid out from this seat z)
    const L = capsuleWindows(g, ROCKET_PROF, [0, 0, -3.1]);
    // the astronaut lies on their back in the launch couch (the first-person cabin's: capsuleCouch), head aft of the
    // porthole and facing the nose: with the rocket on its tail that is facing the sky, pressed into the couch by the
    // climb (they sat upright before, back to the wall, in mid-air). Couch and deck are drawn here too; the feet rest
    // in the foot restraints (crew.js's pedals) on the deck.
    const b2 = new Bag(), cc = capsuleCouch(L), st = seatGeo(...cc.dims); st.translate(...cc.at); b2.add(st, PM.seat());
    // the deck spans the cabin wall to wall (the capsule lining above: radius 0.86 at z -5 to 0.88 at -2.6), so it rests
    // on the lining at its widest; it was a 0.7 m plank, couch and all hanging in mid-cabin
    const dz0 = cc.at[2] - 0.9, dz1 = cc.at[2] + 0.1, rIn = (z) => 0.86 + ((Math.min(-2.6, Math.max(-5, z)) + 5) / 2.4) * 0.02, fy = cc.floor - 0.015;
    const hw = Math.max(...[dz0, dz1].map((z) => Math.sqrt(Math.max(0, rIn(z) ** 2 - fy * fy))));
    const deck = new THREE.BoxGeometry(2 * hw, 0.03, dz1 - dz0); deck.translate(0, fy, (dz0 + dz1) / 2); b2.add(deck, M.paint(0x3a3e45, 'matte'));
    b2.to(g);
    const p = [0, cc.at[1] + 0.108, cc.at[2] - 0.05]; // (where the hips go: the couch's declared surfaces (fit) seat the suited astronaut on the cushion and against the back, and its posture is solved there, crew.js)
    g.userData.seats = [{ p, s: 0.85, ctl: 'none', fit: { at: cc.at, dims: cc.dims, floor: cc.floor, feet: 'pedals' }, controls: { pedY: cc.floor - p[1], pedZ: -0.56 } }];
    return g;
  };

MODELS.c_offroad = (c, lv) => offroadCorner({ ...CORNERS.c_offroad, color: c, steer: false, lv });
MODELS.c_offroad_steer = (c, lv) => offroadCorner({ ...CORNERS.c_offroad_steer, color: c, steer: true, lv });
MODELS.c_bigfoot = (c, lv) => offroadCorner({ ...CORNERS.c_bigfoot, color: c, steer: true, lv });

// The plain car wheels: in detail, the same corner with a road tyre on its rim, or a monster tread, on moving suspension.
for (const [id, w, o] of [['c_wheel', 0.3, { tread: 'road', arm: 0.3 }], ['c_wheel_steer', 0.3, { tread: 'road', arm: 0.3 }], ['c_monster', 0.6, { lugs: true, blocks: 16, arm: 0.35 }]]) MODELS[id] = (c, lv) => {
  const { r, len, steer } = PARTS[id].gear; return lv ? cornerDetail({ r, w, len, color: c, steer, ...o }) : gearLeg({ len, r, w, steer, color: c });
};
