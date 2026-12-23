// Hulls, outboards, inboards and the water cannon. (index.mjs: how these become models.)
import * as THREE from 'three';
import { CANNON, IB, OB, WORK, dense, st, stationAt } from '../../../src/boatParts.js';
import { WHITE, hullSkin } from './speedboat.mjs';
import { M } from '../../../src/materials.js';
import { Bag, V, bar, pipe, ringLoft, seatGeo } from '../../../src/partDetail.js';
import { brassM, bronzeM, gel, nonSkid, vinyl } from '../../../src/partMaterials.js';

export const MODELS = {};

const rubberM = () => M.rubber();

// Jet ski: a short planing hull with footwells either side of a saddle, a hood with handlebars.
const SKI = dense([
  st(-1.6, 0.42, 0.0, 0.42, 0.0, 0.62, 0.62, 0.0), st(-1.35, 0.1, 0.3, 0.26, 0.38, 0.62, 0.62, 0.05), st(-0.9, -0.06, 0.48, 0.13, 0.56, 0.6, 0.6, 0.06),
  st(-0.35, -0.12, 0.54, 0.09, 0.6, 0.56, 0.56, 0.08), st(-0.25, -0.12, 0.55, 0.09, 0.6, 0.56, 0.3, 0.1), st(1.15, -0.13, 0.55, 0.07, 0.59, 0.52, 0.3, 0.1),
  st(1.25, -0.13, 0.55, 0.07, 0.59, 0.52, 0.48, 0.1), st(1.6, -0.12, 0.53, 0.08, 0.57, 0.5, 0.48, 0.1),
]);

function jetSkiHull(c, lv) {
  const g = new THREE.Group();
  hullSkin(g, SKI, { bottom: 0x2b2d31, stripe: WHITE, side: c, deck: WHITE, floor: 0x2b2d31 });
  const b = new Bag(), paint = gel(c);
  // the saddle: a raised spine down the middle, the seat on top of it
  { const spine = new THREE.BoxGeometry(0.42, 0.42, 1.55); spine.translate(0, 0.5, 0.48); b.add(spine, paint);
    const seat = new THREE.CapsuleGeometry(0.2, 1.2, 6, 14); seat.rotateX(Math.PI / 2); seat.scale(1, 0.55, 1); seat.translate(0, 0.74, 0.5); b.add(seat, vinyl(0x15161a)); }
  // hood over the bow, steering column and handlebars
  { const hood = new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2); hood.scale(0.42, 0.3, 0.75); hood.translate(0, 0.56, -0.62); b.add(hood, paint);
    const hb = new THREE.CircleGeometry(1, 24); hb.rotateX(Math.PI / 2); hb.scale(0.42, 1, 0.75); hb.translate(0, 0.56, -0.62); b.add(hb, paint); // (its underside, on the deck)
    const col = bar(V(0, 0.75, -0.36), V(0, 1.01, -0.245), 0.09, 0.09, true, 10); b.add(col, M.black());
    b.add(bar(V(-0.34, 1.0, -0.24), V(0.34, 1.0, -0.24), 0.035, 0.035, true, 8), M.darkMetal());
    for (const sx of [1, -1]) b.add(bar(V(sx * 0.26, 1.0, -0.24), V(sx * 0.37, 1.0, -0.24), 0.045, 0.045, true, 8), rubberM());
    const glass = new THREE.BoxGeometry(0.4, 0.14, 0.03); glass.rotateX(-0.6); glass.translate(0, 0.86, -0.42); b.add(glass, M.black()); }
  if (lv) { // grab handle behind the seat, sponsons
    b.add(pipe([V(-0.16, 0.69, 1.2), V(-0.16, 0.8, 1.27), V(0.16, 0.8, 1.27), V(0.16, 0.69, 1.2)], 0.016, 6, 24), M.darkMetal()); // (its feet in the saddle)
    for (const sx of [1, -1]) { const sp = new THREE.BoxGeometry(0.05, 0.06, 0.5); sp.translate(sx * 0.565, 0.1, 1.15); b.add(sp, M.black()); }
  }
  b.to(g);
  // ridden like a motorbike (crew.js 'bars'): feet in the footwells, hands on the handlebar grips
  // the rider (crew.js rideGeometry): astride the saddle (the capsule's sections), knees beside the hood (the half
  // ellipsoid's sections) and the saddle's spine
  const ell = (zs, c, a, rx, ry, y) => zs.map((z) => { const f = Math.sqrt(Math.max(0.01, 1 - ((z - c) / a) ** 2)); return { z, hw: rx * f, top: y + ry * f, bot: y - ry * f, n: 2 }; });
  const saddle = [...ell([-0.3, -0.25, -0.18, -0.1], -0.1, 0.2, 0.2, 0.11, 0.74), ...ell([1.1, 1.18, 1.25, 1.3], 1.1, 0.2, 0.2, 0.11, 0.74)];
  const hood = ell([-1.36, -1.25, -1.1, -0.9, -0.62, -0.4, -0.2, -0.05, 0.12], -0.62, 0.75, 0.42, 0.3, 0.56), spine = [{ z: -0.295, hw: 0.21, top: 0.71, bot: 0.29, n: 10 }, { z: 1.255, hw: 0.21, top: 0.71, bot: 0.29, n: 10 }];
  g.userData.seats = [{ p: [0, 0.82, 0.32], s: 1, ctl: 'bars', rider: 'boat', pegs: [[-0.36, 0.33, 0.04], [0.36, 0.33, 0.04]], ground: 0.3, saddle, around: [hood, spine] }];
  g.userData.grips = [{ o: g, p: V(-0.33, 1.0, -0.24) }, { o: g, p: V(0.33, 1.0, -0.24) }];
  return g;
}

// Pontoon: two aluminium tubes under a carpeted deck with a fence, couches round the edge and a helm console.
const TUBE = [[-3.55, 0], [-3.4, 0.16], [-3.15, 0.27], [-2.8, 0.32], [-2.3, 0.34], [3.15, 0.34], [3.3, 0.3], [3.4, 0]];

function revolveZ(prof, segs = 24) {
  const pts = prof.map(([z, r]) => new THREE.Vector2(Math.max(1e-3, r), z));
  const geo = new THREE.LatheGeometry(pts, segs); geo.rotateX(Math.PI / 2); // lathe axis y -> z (nose at -z)
  return geo;
}

function pontoonHull(c, lv) {
  const g = new THREE.Group(), alu = M.aluminum(), b = new Bag();
  for (const sx of [1, -1]) { const t = new THREE.Mesh(revolveZ(TUBE, 28), alu); t.position.x = sx * 1.05; t.userData.hull = true; g.add(t); }
  { const deck = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.22, 6.5), nonSkid(0x5a6670)); deck.position.set(0, 0.42, 0); deck.userData.hull = true; g.add(deck); } // (sits 1 cm into the tubes)
  // fence: posts, a top rail and painted panels, with a gate at the bow
  const panel = gel(c), y0 = 0.53, y1 = 1.28;
  const ring = [V(-1.25, 0, -2.6), V(-1.25, 0, 3.1), V(1.25, 0, 3.1), V(1.25, 0, -2.6)];
  for (let k = 0; k < 3; k++) {
    const a = ring[k], e = ring[k + 1], L = a.distanceTo(e), n = Math.max(1, Math.round(L / 1.6));
    for (let i = 0; i <= n; i++) { const p = a.clone().lerp(e, i / n); b.add(bar(V(p.x, y0 - 0.01, p.z), V(p.x, y1, p.z), 0.045, 0.045, true, 8), alu); }
    const pn = new THREE.BoxGeometry(Math.abs(e.x - a.x) || 0.03, y1 - y0 - 0.2, Math.abs(e.z - a.z) || 0.03); pn.translate((a.x + e.x) / 2, (y0 + y1) / 2 - 0.05, (a.z + e.z) / 2); b.add(pn, panel);
    b.add(bar(V(a.x, y1, a.z), V(e.x, y1, e.z), 0.05, 0.05, true, 8), alu);
  }
  for (const sx of [1, -1]) { // the bow: short fence returns either side of the gate
    b.add(bar(V(sx * 1.25, y1, -2.6), V(sx * 0.45, y1, -2.6), 0.05, 0.05, true, 8), alu); b.add(bar(V(sx * 0.45, y0 - 0.01, -2.6), V(sx * 0.45, y1, -2.6), 0.045, 0.045, true, 8), alu);
    const pn = new THREE.BoxGeometry(0.8, y1 - y0 - 0.2, 0.03); pn.translate(sx * 0.85, (y0 + y1) / 2 - 0.05, -2.6); b.add(pn, panel);
  }
  // couches along the sides and across the stern, the helm console and its seat
  const cush = vinyl(WHITE), trim = vinyl(0x1d4e89);
  // (the starboard couch starts behind the helm seat, which would otherwise stand in it)
  for (const sx of [1, -1]) { const z0 = sx > 0 ? 0.05 : -0.7, L = 2.5 - z0; const s = new THREE.BoxGeometry(0.55, 0.38, L); s.translate(sx * 0.92, 0.72, z0 + L / 2); b.add(s, cush); const bk = new THREE.BoxGeometry(0.14, 0.4, L); bk.translate(sx * 1.16, 1.1, z0 + L / 2); b.add(bk, trim); }
  { const s = new THREE.BoxGeometry(1.3, 0.38, 0.55); s.translate(0, 0.72, 2.75); b.add(s, cush); }
  { const con = new THREE.BoxGeometry(0.6, 0.72, 0.55); con.translate(0.85, 0.89, -1.4); b.add(con, gel(WHITE)); const dash = new THREE.BoxGeometry(0.56, 0.04, 0.3); dash.rotateX(-0.3); dash.translate(0.85, 1.26, -1.3); b.add(dash, M.black());
    const ped = new THREE.CylinderGeometry(0.07, 0.1, 0.36, 12); ped.translate(0.85, 0.71, -0.3); b.add(ped, M.chrome()); const s = seatGeo(0.5, 0.55, 0.46, 0.2); s.translate(0.85, 0.89, -0.15); b.add(s, cush); }
  if (lv) { // bimini top on two hoops
    const top = new THREE.BoxGeometry(2.3, 0.03, 2.2); top.translate(0, 2.12, -0.6); b.add(top, vinyl(0x1d4e89));
    for (const z of [-1.6, 0.4]) b.add(pipe([V(-1.25, y1 - 0.02, z), V(-1.2, 1.9, z), V(-0.9, 2.11, z), V(0.9, 2.11, z), V(1.2, 1.9, z), V(1.25, y1 - 0.02, z)], 0.022, 6, 40), alu);
  }
  b.to(g);
  g.userData.seats = [{ p: [0.85, 0.94, -0.28], s: 1, fit: { at: [0.85, 0.89, -0.15], dims: [0.5, 0.55, 0.46, 0.2], floor: 0.53 }, helm: { col: [0, 0.4, -0.5], tilt: 0.45 } }]; // (fit: the helm seat's seatGeo, feet on the deck; the wheel on the console's back face)
  return g;
}

function workHull(c, lv) {
  const g = new THREE.Group();
  hullSkin(g, WORK, { bottom: 0x8a2a22, stripe: WHITE, side: c, deck: WHITE, floor: 0x7a7f86 });
  const b = new Bag(), rub = rubberM();
  { const pts = []; for (let k = 0; k <= 48; k++) { const s = stationAt(WORK, -4.95 + 9.9 * (k / 48)); pts.push(V(s.hg + 0.02, s.ys - 0.25, s.z)); }
    for (const sx of [1, -1]) b.add(pipe(pts.map((p) => V(p.x * sx, p.y, p.z)), 0.11, 8, 140), rub); }
  { const pud = new THREE.CapsuleGeometry(0.28, 0.9, 6, 14); pud.rotateZ(Math.PI / 2); pud.translate(0, 1.55, -5.0); b.add(pud, rub); }
  { const st2 = stationAt(WORK, 4.9), stern = new THREE.CapsuleGeometry(0.16, 2.6, 6, 12); stern.rotateZ(Math.PI / 2); stern.translate(0, st2.ys - 0.3, 5.02); b.add(stern, rub); }
  if (lv) for (const [sx, z] of [[1, -3.6], [-1, -3.6], [1, 4.3], [-1, 4.3]]) { // bitts on the deck
    const s = stationAt(WORK, z), y = s.yd - 0.01; for (const dz of [-0.15, 0.15]) { const p = new THREE.CylinderGeometry(0.07, 0.07, 0.35, 10); p.translate(sx * (s.hg - 0.45), y + 0.175, z + dz); b.add(p, M.darkMetal()); }
  }
  b.to(g);
  return g;
}

function outboard(c, lv) {
  const g = new THREE.Group(), b = new Bag(), sw = new THREE.Group(), sb = new Bag(), paint = gel(c), black = M.black();
  // clamp bracket on the transom (stays put)
  { const br = new THREE.BoxGeometry(0.26, 0.34, 0.36); br.translate(0, -0.08, OB.pivotZ / 2 - 0.02); b.add(br, black);
    const lip = new THREE.BoxGeometry(0.3, 0.06, 0.16); lip.translate(0, 0.07, 0.04); b.add(lip, black); }
  sw.position.z = OB.pivotZ; // the swivelling motor, built about its steering axis
  const loc = (x, y, z) => V(x, y, z - OB.pivotZ);
  if (lv) { // a moulded cowling: rounded nose towards the boat, widest near the back, a flatter top; the black lower cowl
    // below the parting line, vent slots at the back of the top and a stripe decal down each side
    const loft = (z0, z1, wF, hTop, hBot, n, N = 18, S = 28) => { const rings = [];
      for (let k = 0; k <= N; k++) { const t = k / N, z = z0 + (z1 - z0) * t, w = wF(t), top = hTop(t), bot = hBot(t), cy = (top + bot) / 2, hh = (top - bot) / 2, ring = [];
        for (let i = 0; i < S; i++) { const a2 = (i / S) * Math.PI * 2, ca = Math.cos(a2), sa = Math.sin(a2); ring.push(V(Math.sign(ca) * Math.abs(ca) ** (2 / n) * w, cy + Math.sign(sa) * Math.abs(sa) ** (2 / (sa > 0 ? n * 1.3 : n)) * hh, z - OB.pivotZ)); }
        rings.push(ring); } return ringLoft(rings, true, true); };
    const wUp = (t) => 0.235 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + t * 0.94)), 0.45) * (0.82 + 0.18 * t);
    sb.add(loft(0.02, 0.84, wUp, (t) => 0.75 - 0.07 * (1 - t) ** 2, () => 0.24, 2.6), paint); // top cowl
    sb.add(loft(0.08, 0.78, (t) => wUp(t) * 0.86, () => 0.26, () => -0.02, 2.4), black); // lower cowl
    for (const sx of [1, -1]) {
      for (let k = 0; k < 3; k++) { const v = new THREE.BoxGeometry(0.012, 0.018, 0.1); v.rotateZ(sx * 0.5); v.translate(sx * 0.13, 0.7, 0.58 + k * 0.045 - OB.pivotZ); sb.add(v, black); } // vents
      // stripe decal, laid on the top cowl 1.5 mm proud of it (the same superellipse as its loft): it was a flat strip at
      // a fixed width, standing off the cowl where it narrows towards both ends
      { const pos = [], idx = [], Z = 14, xAt = (t, y) => { const top = 0.75 - 0.07 * (1 - t) ** 2, bot = 0.24, cy = (top + bot) / 2, hh = (top - bot) / 2, d = (y - cy) / hh, sa = Math.min(1, Math.abs(d) ** ((d > 0 ? 2.6 * 1.3 : 2.6) / 2)); return Math.sqrt(1 - sa * sa) ** (2 / 2.6) * wUp(t) + 0.0015; };
        for (let j = 0; j <= Z; j++) { const z = 0.25 + 0.5 * (j / Z), t = (z - 0.02) / 0.82; for (const y of [0.435, 0.485]) pos.push(sx * xAt(t, y), y, z - OB.pivotZ); if (j) { const a = (j - 1) * 2; if (sx > 0) idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); else idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
        const dec = new THREE.BufferGeometry(); dec.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); dec.setIndex(idx); dec.computeVertexNormals(); sb.add(dec, gel(0xf2f2ee)); }
    }
  } else { const cowl = new THREE.CapsuleGeometry(0.24, 0.32, 6, 16); cowl.rotateX(Math.PI / 2); cowl.scale(0.95, 1.25, 1); cowl.translate(0, 0.42, 0.42 - OB.pivotZ); sb.add(cowl, paint);
    const cap = new THREE.BoxGeometry(0.36, 0.08, 0.5); cap.translate(0, 0.73, 0.44 - OB.pivotZ); sb.add(cap, black);
    const neck = new THREE.BoxGeometry(0.3, 0.3, 0.36); neck.translate(0, 0.08, 0.4 - OB.pivotZ); sb.add(neck, black); }
  { // the leg: a streamlined column from under the cowling to the gearcase, an anti-ventilation plate, the torpedo and skeg
    const leg = new THREE.CylinderGeometry(0.11, 0.08, 1.36, 12); leg.scale(0.6, 1, 1.6); leg.translate(0, -0.53, 0.44 - OB.pivotZ); sb.add(leg, black); // (down into the gearcase)
    const plate = new THREE.BoxGeometry(0.42, 0.025, 0.42); plate.translate(0, -0.92, 0.44 - OB.pivotZ); sb.add(plate, black);
    const torp = new THREE.CapsuleGeometry(0.075, 0.42, 6, 12); torp.rotateX(Math.PI / 2); torp.translate(0, OB.prop[1], 0.45 - OB.pivotZ); sb.add(torp, black);
    const skeg = bar(loc(0, OB.prop[1] - 0.05, 0.42), loc(0, OB.prop[1] - 0.26, 0.5), 0.02, 0.12); sb.add(skeg, black); }
  sb.to(sw);
  const prop = screw(0.2, 3, M.steel()); prop.position.set(0, OB.prop[1], OB.prop[2] - 0.01 - OB.pivotZ); sw.add(prop);
  g.add(sw); b.to(g);
  g.userData.strut = sw; g.userData.fan = prop;
  return g;
}

// A three-bladed propeller about z (blades twisted), hub towards -z. Group so it can spin as one.
function screw(R, n, m) {
  const g = new THREE.Group(), b = new Bag();
  const hub = new THREE.CapsuleGeometry(R * 0.28, R * 0.6, 4, 10); hub.rotateX(Math.PI / 2); b.add(hub, m);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, blade = new THREE.SphereGeometry(1, 12, 6); blade.scale(R * 0.55, R * 0.04, R * 0.32);
    blade.translate(R * 0.5, 0, 0); blade.rotateX(0.5); blade.rotateZ(a); b.add(blade, m);
  }
  b.to(g); return g;
}

function inboard(c, lv) {
  const g = new THREE.Group(), b = new Bag(), steel = M.steel(), bronze = bronzeM();
  { const flange = new THREE.BoxGeometry(0.32, 0.14, 0.7); flange.translate(0, 0.05, 0.2); b.add(flange, M.darkMetal()); // (half sunk into the hull)
    b.add(bar(V(0, 0.05, -0.2), V(0, IB.prop[1], IB.prop[2] - 0.25), 0.07, 0.07, true, 10), steel); // the shaft, out of the hull
    b.add(bar(V(0, 0.02, 0.25), V(0, IB.prop[1] + 0.02, IB.prop[2] - 0.2), 0.03, 0.12), M.darkMetal()); // shaft strut
    const brg = new THREE.CylinderGeometry(0.05, 0.05, 0.14, 10); brg.rotateX(Math.PI / 2); brg.translate(0, IB.prop[1], IB.prop[2] - 0.2); b.add(brg, M.darkMetal());
    b.add(bar(V(0, 0.06, 0.85), V(0, IB.rudder[1] + 0.25, IB.rudder[2]), 0.05, 0.05, true, 8), steel); } // rudder stock
  const prop = screw(0.26, 3, bronze); prop.position.set(0, IB.prop[1], IB.prop[2]); g.add(prop);
  const rud = new THREE.Group(); rud.position.set(0, 0, IB.rudder[2]);
  { const r = new Bag(), blade = new THREE.BoxGeometry(0.035, 0.5, 0.36); blade.translate(0, IB.rudder[1], 0.1); r.add(blade, steel); r.to(rud); }
  g.add(rud); b.to(g);
  g.userData.strut = rud; g.userData.fan = prop;
  return g;
}

function cannon(c, lv) {
  const g = new THREE.Group(), b = new Bag(), paint = gel(c), brass = brassM();
  { const ped = new THREE.CylinderGeometry(0.1, 0.16, 0.5, 14); ped.translate(0, 0.24, 0); b.add(ped, paint);
    const body = new THREE.SphereGeometry(0.15, 14, 10); body.translate(0, 0.52, 0); b.add(body, paint);
    const d = V(...CANNON.dir), tip = V(...CANNON.tip), from = V(0, 0.52, 0);
    b.add(bar(from, tip.clone().addScaledVector(d, -0.18), 0.1, 0.1, true, 12), paint);
    b.add(bar(tip.clone().addScaledVector(d, -0.2), tip, 0.075, 0.075, true, 12), brass);
    if (lv) { const wheel = new THREE.TorusGeometry(0.09, 0.012, 6, 16); wheel.rotateY(Math.PI / 2); wheel.translate(0.16, 0.52, 0); b.add(wheel, M.black()); b.add(bar(V(0.08, 0.52, 0), V(0.16, 0.52, 0), 0.02, 0.02, true, 6), M.black()); b.add(bar(V(0.16, 0.42, 0), V(0.16, 0.62, 0), 0.016, 0.016, true, 6), M.black()); b.add(bar(V(0.16, 0.52, -0.1), V(0.16, 0.52, 0.1), 0.016, 0.016, true, 6), M.black()); } } // (the hand wheel on its spokes)
  b.to(g);
  return g;
}

MODELS.h_pontoon = (c, lv) => pontoonHull(c, lv);
MODELS.h_jetski = (c, lv) => jetSkiHull(c, lv);
MODELS.h_work = (c, lv) => workHull(c, lv);
MODELS.m_outboard = (c, lv) => outboard(c, lv);
MODELS.m_inboard = (c, lv) => inboard(c, lv);
MODELS.b_cannon = (c, lv) => cannon(c, lv);
