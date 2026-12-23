// Bike frames, forks, swingarms and engines. (index.mjs: how these become models.)
import * as THREE from 'three';
import { DIRT_F, DIRT_R, SPORT_F, SPORT_R, _up, _z, box, xCyl } from '../../../src/bikeParts.js';
import { poseBikeWheel } from '../bikePose.mjs';
import { BLACK, DIRT_T, headTube, side } from './sportbike.mjs';
import { M } from '../../../src/materials.js';
import { Bag, V, bar, pipe, tube } from '../../../src/partDetail.js';
import { PM } from '../../../src/planeMaterials.js';
import { tubeOf } from '../../../src/tubeFast.js';
import { chaikin, superLoft } from './common.mjs';
import { anod, framePaint, gold, plastic, rubber, seatMat } from '../../../src/partMaterials.js';

export const MODELS = {};

// a band following a side-view curve: the curve [[z, y], ...] is its top edge, t its thickness (downwards / inwards)
function band(curve, t) {
  const top = curve.map(([z, y]) => [z, y]), n = curve.length, bot = [];
  for (let i = n - 1; i >= 0; i--) {
    const a = curve[Math.max(0, i - 1)], b = curve[Math.min(n - 1, i + 1)], dz = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dz, dy) || 1;
    bot.push([curve[i][0] + (dy / l) * t, curve[i][1] - (dz / l) * t]);
  }
  return [...top, ...bot];
}

// a closed lathe about the X axis: profile [[radius, x], ...] (the last point joins the first)
function lathe(profile, segs = 32) {
  const pts = profile.concat([profile[0]]).map(([r, x]) => new THREE.Vector2(r, x));
  const g = new THREE.LatheGeometry(pts, segs); g.rotateZ(-Math.PI / 2); return g;
}

// a rounded slab in the XZ plane (clamps, plates): a stadium from x0 to x1, half-depth hz, thickness t, centred at y
function stadium(x0, x1, hz, t, y = 0) {
  const sh = new THREE.Shape(); sh.absarc(x1, 0, hz, -Math.PI / 2, Math.PI / 2, false); sh.absarc(x0, 0, hz, Math.PI / 2, Math.PI * 1.5, false);
  const g = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false, curveSegments: 8 }); g.rotateX(Math.PI / 2); g.translate(0, y + t / 2, 0); return g;
}

// a coil spring along +Y from 0 to L (wire radius w, coil radius R)
function coil(R, L, w, turns) {
  const N = Math.round(turns * 14), pts = [];
  for (let k = 0; k <= N; k++) { const t = k / N, a = t * turns * Math.PI * 2; pts.push(V(Math.cos(a) * R, w + t * (L - 2 * w), Math.sin(a) * R)); }
  return pipe(pts, w, 6, N);
}

// Motorcycle tyre about X: a round crown (the section is nearly a half-ellipse) from bead to bead, closed at the bead
// seat (it sits on the rim). Knobby: staggered blocks stand out of the crown and shoulders.
function bikeTyre(r, w, h, { knobby = false, blocks = 30, segs = 0 } = {}) {
  const ri = r - h, prof = [], NA = segs || (knobby ? blocks * 8 : 72), kn = knobby ? Math.min(0.016, h * 0.16) : 0;
  const c = r - h * 0.55, ay = h * 0.55, wb = w * 0.62;
  for (let i = 0; i <= 3; i++) { const t = i / 3; prof.push([-wb / 2 - (w - wb) / 2 * t, ri + (c - ri) * t, 0]); } // sidewall up
  for (let i = 1; i <= 15; i++) { const a = -Math.PI / 2 + (i / 16) * Math.PI; prof.push([Math.sin(a) * w / 2, c + Math.cos(a) * ay, Math.abs(a) < 1.15 ? 1 : 0.5]); }
  for (let i = 0; i <= 3; i++) { const t = i / 3; prof.push([w / 2 - (w - wb) / 2 * t, c + (ri - c) * t, 0]); } // down to the right bead
  const NP = prof.length, pos = [], idx = [];
  for (let a = 0; a <= NA; a++) {
    const ph = (a / NA) * Math.PI * 2;
    for (let j = 0; j < NP; j++) {
      const [x, rho, tr] = prof[j];
      let k = 0;
      if (kn && tr) { const u = (a / NA) * blocks * 2 + (x > 0 ? 0.5 : 0), cell = Math.floor(u), sub = u % 1, onB = sub > 0.18 && sub < 0.82 && (cell % 2 === 0 ? Math.abs(x) > w * 0.06 : Math.abs(x) < w * 0.3); k = onB ? kn * (tr === 1 ? 1 : 0.8) : 0; }
      pos.push(x * (1 + k * 2), Math.cos(ph) * (rho + k), Math.sin(ph) * (rho + k));
    }
  }
  for (let a = 0; a < NA; a++) for (let j = 0; j < NP - 1; j++) { const i0 = a * NP + j, i1 = (a + 1) * NP + j; idx.push(i0, i1, i0 + 1, i1, i1 + 1, i0 + 1); }
  for (let a = 0; a < NA; a++) { const i0 = a * NP + NP - 1, i1 = (a + 1) * NP + NP - 1, j0 = a * NP, j1 = (a + 1) * NP; idx.push(i0, i1, j0, i1, j1, j0); } // bead seat
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// The spinning wheel (about X, at the origin): tyre on its rim, spokes or cast arms, hub, brake disc(s), rear sprocket.
// o: { r, w, h, knobby, spokes, discs: [x...], discR, sprocket: x | null, rimC }
function wheelSpin(o, lv) {
  const b = new Bag(), ri = o.r - o.h, wr = o.w * 0.62, hubW = o.hubW || 0.12;
  b.add(bikeTyre(o.r, o.w, o.h, { knobby: o.knobby && lv, segs: lv ? 0 : 24 }), rubber());
  const rimM = o.spokes ? anod(o.rimC ?? 0x1a1a1c) : framePaint(o.rimC ?? 0x1a1a1c);
  b.add(lathe([[ri, -wr / 2], [ri, wr / 2], [ri - 0.012, wr / 2 + 0.004], [ri - 0.022, wr * 0.25], [ri - 0.03, 0], [ri - 0.022, -wr * 0.25], [ri - 0.012, -wr / 2 - 0.004]], lv ? 48 : 20), rimM);
  b.add(lathe([[0.012, -hubW / 2], [0.05, -hubW / 2], [0.055, -hubW * 0.4], [0.042, -hubW * 0.2], [0.04, hubW * 0.2], [0.055, hubW * 0.4], [0.05, hubW / 2], [0.012, hubW / 2]], 20), o.spokes ? M.aluminum() : rimM);
  if (lv) {
    if (o.spokes) for (let i = 0; i < 32; i++) { // tangentially laced, alternate flanges
      const sx = i % 2 ? 1 : -1, a = (i / 32) * Math.PI * 2, a2 = a + sx * 0.32, rh = 0.052, rr = ri - 0.026;
      b.add(bar(V(sx * hubW * 0.4, Math.cos(a) * rh, Math.sin(a) * rh), V(sx * wr * 0.12, Math.cos(a2) * rr, Math.sin(a2) * rr), 0.0045, 0.0045, true, 4), M.steel());
    }
    else for (let i = 0; i < 5; i++) for (const k of [-1, 1]) { // cast: five split spokes
      const a = (i / 5) * Math.PI * 2, a2 = a + k * 0.12, rh = 0.045;
      b.add(bar(V(0, Math.cos(a) * rh, Math.sin(a) * rh), V(0, Math.cos(a2) * (ri - 0.022), Math.sin(a2) * (ri - 0.022)), 0.022, 0.016), rimM);
    }
    for (const x of o.discs || []) { // a wave-edged disc on a carrier bolted to the hub
      const R = o.discR;
      const d = new THREE.CylinderGeometry(R, R, 0.005, 36); d.rotateZ(Math.PI / 2); d.translate(x, 0, 0); b.add(d, M.steel());
      const car = new THREE.CylinderGeometry(R * 0.6, R * 0.6, 0.009, 24); car.rotateZ(Math.PI / 2); car.translate(x, 0, 0); b.add(car, anod(0x2b2d31));
      b.add(xCyl(0.045, x, Math.sign(x) * hubW * 0.35), anod(0x2b2d31));
      for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; b.add(xCyl(0.007, x - 0.006, x + 0.006, Math.cos(a) * R * 0.5, Math.sin(a) * R * 0.5, 6), M.chrome()); }
    }
    if (o.sprocket != null) { // rear sprocket on the left, teeth all round
      const R = o.sprR, sh = new THREE.Shape(), T = 44;
      for (let k = 0; k <= T * 2; k++) { const a = (k / (T * 2)) * Math.PI * 2, rr = k % 2 ? R : R - 0.008; k ? sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : sh.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
      const sp = new THREE.ExtrudeGeometry(sh, { depth: 0.006, bevelEnabled: false }); sp.rotateY(Math.PI / 2); sp.translate(o.sprocket - 0.003, 0, 0); b.add(sp, anod(0xe8601c));
      b.add(xCyl(0.05, o.sprocket, -hubW * 0.35), anod(0x2b2d31));
    }
  }
  return b;
}

// Origin: the physics wheel's top (the wheel ray goes straight down from here, len to the axle with the fork fully out).
// The steering head is raked back: the top clamp is Lf up the steering axis from the axle. Built at full extension.
// o: { r, w, h, len, Lf, rake, fx (leg spacing / 2), ro, rin (outer / inner tube radius), Hc (clamp spacing), outerL,
//      bars: 'mx' | 'clip', fender: 'high' | 'hug', plate, discs, discR, spokes, knobby }
function forkWheel(o, color, lv) {
  const g = new THREE.Group(), strut = new THREE.Group(); g.add(strut);
  const ca = Math.cos(o.rake), sa = Math.sin(o.rake), T = V(0, -o.len + o.Lf * ca, o.Lf * sa), rakeQ = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), o.rake);
  const steer = new THREE.Group(); steer.position.copy(T); steer.quaternion.copy(rakeQ); g.add(steer);
  const slide = new THREE.Group(); slide.position.y = -o.Lf; steer.add(slide);
  const spin = new THREE.Group(); slide.add(spin);
  const sB = new Bag(), lB = new Bag(), dark = anod(0x2b2d31), alu = M.aluminum(), paint = PM.carPaint(color, 'satin');
  const fx = o.fx, Hc = o.Hc, cl = anod(o.clampC ?? 0xd0d3d8);
  // clamps, steerer, outer tubes with their caps (all steer)
  sB.add(stadium(-fx, fx, o.ro + 0.014, 0.028, -0.014), cl);
  sB.add(stadium(-fx, fx, o.ro + 0.018, 0.042, -Hc), cl);
  sB.add(new THREE.CylinderGeometry(0.022, 0.022, Hc + 0.01, 14).translate(0, -Hc / 2, 0), M.steel()); // steerer
  sB.add(new THREE.CylinderGeometry(0.02, 0.026, 0.02, 14).translate(0, 0.008, 0), M.chrome()); // stem nut
  for (const sx of [-1, 1]) {
    sB.add(new THREE.CylinderGeometry(o.ro, o.ro, o.outerL, lv ? 18 : 10).translate(sx * fx, 0.012 - o.outerL / 2, 0), anod(o.tubeC ?? 0x1c1d20));
    sB.add(new THREE.CylinderGeometry(o.ro * 0.8, o.ro * 0.8, 0.02, 12).translate(sx * fx, 0.02, 0), cl); // fork caps
    if (lv) sB.add(new THREE.CylinderGeometry(o.ro * 1.04, o.ro * 1.04, 0.035, 18).translate(sx * fx, 0.012 - o.outerL + 0.02, 0), dark); // seal holders
  }
  // handlebars
  let grips;
  if (o.bars === 'mx') {
    const bp = [V(-0.4, 0.115, 0.1), V(-0.27, 0.088, 0.065), V(-0.1, 0.075, 0.04), V(0.1, 0.075, 0.04), V(0.27, 0.088, 0.065), V(0.4, 0.115, 0.1)];
    sB.add(pipe(bp, 0.013, 8, 40), anod(0x2b2d31));
    for (const sx of [-1, 1]) sB.add(bar(V(sx * 0.045, -0.002, 0.03), V(sx * 0.045, 0.085, 0.04), 0.03, 0.03, true, 10), dark); // bar clamps
    if (lv) sB.add(box(0.2, 0.035, 0.04, 0, 0.1, 0.04), plastic(0x15161a)); // crossbar pad
    grips = [bp[0].clone().lerp(bp[1], 0.4), bp[5].clone().lerp(bp[4], 0.4)];
    for (const [a, c] of [[bp[0], bp[1]], [bp[5], bp[4]]]) sB.add(bar(a.clone().lerp(c, -0.04), a.clone().lerp(c, 0.8), 0.036, 0.036, true, 10), plastic(0x15161a));
  } else { // clip-ons under the top clamp
    grips = [];
    for (const sx of [-1, 1]) {
      const a = V(sx * fx, -0.045, 0), c = V(sx * 0.32, -0.09, 0.12);
      sB.add(new THREE.CylinderGeometry(o.ro + 0.01, o.ro + 0.01, 0.04, 14).translate(sx * fx, -0.045, 0), dark);
      sB.add(bar(a, c, 0.024, 0.024, true, 10), dark);
      const gs = a.clone().lerp(c, 0.58); sB.add(bar(gs, c.clone().lerp(a, -0.06), 0.036, 0.036, true, 10), plastic(0x15161a)); grips.push(gs.clone().lerp(c, 0.55));
    }
    grips.sort((p, q) => p.x - q.x);
  }
  if (lv) for (const [k, gp] of grips.entries()) { // levers: brake on the right, clutch on the left, with their perches
    const sx = k ? 1 : -1, root = gp.clone().lerp(V(0, gp.y, gp.z), 0.28);
    sB.add(new THREE.CylinderGeometry(0.02, 0.02, 0.035, 10).rotateZ(Math.PI / 2).translate(root.x, root.y, root.z), dark);
    sB.add(bar(root.clone().add(V(0, 0, -0.01)), root.clone().add(V(sx * 0.13, -0.005, -0.06)), 0.012, 0.006), alu);
    if (k) sB.add(box(0.045, 0.03, 0.035, root.x - 0.01, root.y + 0.025, root.z + 0.005), dark); // master cylinder
  }
  // dirt: the high fender under the bottom clamp and the number plate in front of the bars
  if (o.fender === 'high') {
    const z0 = -0.42, curve = []; for (let i = 0; i <= 10; i++) { const t = i / 10, z = z0 + t * 0.7; curve.push([z, -Hc - 0.024 - 0.1 * ((z + 0.05) / 0.4) ** 2]); }
    sB.add(side(band(curve, 0.014), 0, 0.13, 0.004), paint);
    sB.add(box(0.07, 0.03, 0.06, 0, -Hc - 0.03, -0.03), paint); // mounting boss against the clamp
  }
  if (o.plate) {
    const sh = new THREE.Shape(); sh.absellipse(0, 0, 0.15, 0.13, 0, Math.PI * 2, false); const pl = new THREE.ExtrudeGeometry(sh, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.004, bevelSegments: 1, curveSegments: 20 });
    pl.rotateX(-0.12); pl.translate(0, -0.04, -o.ro - 0.05); sB.add(pl, PM.carPaint(0xf2f2ee)); // a white plate for the race number
    for (const sx of [-1, 1]) sB.add(bar(V(sx * 0.06, -0.012, -o.ro - 0.042), V(sx * 0.06, -0.012, -0.004), 0.018, 0.02), paint); // tabs to the top clamp
    if (lv) digits(sB, '21', V(0, -0.035, -o.ro - 0.058), 0.12);
  }
  // lower legs (slide with the wheel): inner tubes, axle lugs, axle, caliper, guards or a hugger fender
  const inL = o.Lf - (o.outerL - 0.012) + o.overlap;
  for (const sx of [-1, 1]) {
    lB.add(new THREE.CylinderGeometry(o.rin, o.rin, inL, lv ? 16 : 8).translate(sx * fx, inL / 2, 0), o.tubeIn === 'gold' ? gold() : M.chrome());
    lB.add(box(0.05, 0.11, 0.07, sx * fx, 0.02, 0.005), anod(o.lugC ?? 0x1c1d20)); // axle lug
    if (o.fender === 'high' && lv) lB.add(side([[-0.035, 0.07], [-0.03, 0.36], [0.0, 0.38], [0.012, 0.3], [0.01, 0.07]], sx * (fx + o.rin * 0.25), 0.03, 0.004), paint); // fork guards
  }
  lB.add(xCyl(0.012, -fx - 0.03, fx + 0.03), M.steel()); // axle
  for (const [k, x] of (o.discs || []).entries()) { // calipers astride the discs
    const sx = Math.sign(x) || -1, a = o.discR - 0.02, y = a * 0.55, z = a * 0.82;
    lB.add(box(0.045, 0.1, 0.055, x + sx * 0.004, y, z), M.paint(0xc8102e, 'gloss'));
    lB.add(bar(V(x + sx * 0.01, y, z), V(sx * fx, 0.02, 0.02), 0.02, 0.03), dark);
    void k;
  }
  if (o.fender === 'hug') { // a hugger over the tyre on the lower legs
    const R = o.r + 0.035, curve = []; for (let i = 0; i <= 12; i++) { const a = -0.95 + (i / 12) * 1.75; curve.push([-Math.sin(a) * R, Math.cos(a) * R]); }
    const fw = 2 * (fx - o.rin - 0.006); lB.add(side(band(curve, 0.012), 0, fw, 0.003), paint);
    for (const sx of [-1, 1]) lB.add(box(o.rin + 0.016, 0.03, 0.07, sx * (fx - o.rin / 2 - 0.004), R - 0.008, 0), dark); // tabs to the legs
  }
  sB.to(steer); lB.to(slide);
  wheelSpin(o, lv).to(spin);
  // the stem carried up to whatever the fork hangs from (the frame's head tube, or anything a kid bolted it under)
  const a = V(0, ca, sa), stem = T.clone().addScaledVector(a, -Hc + 0.021);
  g.userData.feet = lv ? [{ p: stem.toArray(), d: a.toArray(), r: 0.022, kind: 'rod', mat: M.steel(), on: 'any', back: 0.05, reach: 1.2 }] : undefined;
  const proxy = new THREE.Group(); proxy.add(new THREE.Group()); proxy.position.y = -o.len; // aircraft.js writes the wheel's travel, steering and spin here
  Object.assign(g.userData, { strut, wheels: proxy, steer: true, bikeWheel: 'front', rigid: [steer, slide, spin], grips: grips.map((p) => ({ o: steer, p })), axleHalf: fx + 0.03, bike: { steer, slide, spin, rakeQ, ca, Lf: o.Lf } });
  return g;
}

// race numbers as seven-segment bars (front plates: read from the front)
const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };

function digits(b, str, c, h) {
  const w = h * 0.55, t = h * 0.16, gap = w * 0.35, n = str.length, x0 = -(n * w + (n - 1) * gap) / 2;
  [...str].forEach((ch, i) => {
    const xc = -(x0 + i * (w + gap) + w / 2), segs = SEG[ch] || '', S = { a: [0, h / 2, w, t], d: [0, -h / 2, w, t], g: [0, 0, w, t], f: [w / 2, h / 4, t, h / 2], b: [-w / 2, h / 4, t, h / 2], e: [w / 2, -h / 4, t, h / 2], c: [-w / 2, -h / 4, t, h / 2] };
    for (const s of segs) { const [dx, dy, sx, sy] = S[s], m = box(sx, sy, 0.006, xc + dx, dy, 0); m.rotateX(-0.12); m.translate(c.x, c.y, c.z); b.add(m, plastic(0x111214)); }
  });
}

// Origin: the physics wheel's top, straight above the axle. The swingarm pivots at P (part-local) and its axle end
// follows the wheel up and down (an arc: the axle moves back a little as it rises). The shock runs from a top mount
// (on the frame, through a foot) to a lug on the arm, and squeezes as the arm rises; the chain runs from the gearbox
// sprocket at the pivot to the rear sprocket. o: { r, w, h, len, P: [y, z], ax (arm half-spacing), aw, ah (beam size),
// shockTop: [y, z], shockLug: [y, s], knobby, spokes, discs, discR, sprocket, sprR, armC }
function swingWheel(o, color, lv) {
  const g = new THREE.Group(), strut = new THREE.Group(); g.add(strut);
  const P = V(0, o.P[0], o.P[1]), A0 = V(0, -o.len, 0), La = P.distanceTo(A0);
  const arm = new THREE.Group(); g.add(arm); arm.position.copy(P); arm.quaternion.setFromUnitVectors(_z, A0.clone().sub(P).normalize()); // (+Z along the arm, +Y up)
  const hub = new THREE.Group(); hub.position.set(0, 0, La); arm.add(hub);
  const spin = new THREE.Group(); hub.add(spin);
  const aB = new Bag(), sB = new Bag(), dark = anod(0x2b2d31), armM = o.armC === 'alu' ? M.aluminum() : anod(o.armC ?? 0x2b2d31);
  // the arm: two beams round the tyre, a cross brace near the pivot, the pivot tube, axle blocks, chain slider
  for (const sx of [-1, 1]) {
    aB.add(box(o.aw, o.ah, La + 0.06, sx * o.ax, 0, La / 2 - 0.01), armM);
    aB.add(box(o.aw + 0.012, o.ah * 0.8, 0.06, sx * o.ax, 0, La + 0.005), dark); // axle blocks / adjusters
  }
  aB.add(box(2 * o.ax, o.ah * 0.9, 0.1, 0, 0, 0.1), armM); // cross brace
  aB.add(xCyl(0.03, -o.ax - o.aw / 2, o.ax + o.aw / 2, 0, 0, 16), armM); // pivot tube
  aB.add(xCyl(0.012, -o.ax - o.aw / 2 - 0.012, o.ax + o.aw / 2 + 0.012, 0, La), M.steel()); // axle
  const lug = V(0, o.ah * 0.45 + 0.025, o.shockLug[1]);
  aB.add(box(0.05, 0.05, 0.05, 0, o.ah * 0.45, o.shockLug[1]), dark); // shock lug on the brace
  if (lv) aB.add(box(0.012, 0.03, La * 0.55, -o.ax + o.aw / 2 + 0.006, o.ah * 0.5, La * 0.3), plastic(0x15161a)); // chain slider
  // brake caliper over the disc on the right, with its hanger to the beam
  for (const x of o.discs || []) { const a = o.discR - 0.02; aB.add(box(0.045, 0.08, 0.05, x, a * 0.5, La - a * 0.85), M.paint(0x2b2d31, 'gloss')); aB.add(bar(V(x, a * 0.5, La - a * 0.85), V(o.ax, 0, La - 0.03), 0.025, 0.02), dark); }
  // the chain: gearbox sprocket at the pivot, a loop round both sprockets on the left
  if (lv && o.sprocket != null) {
    const x = o.sprocket, rf = 0.045, rr = o.sprR, pts = [];
    for (let k = 0; k <= 10; k++) { const a = -Math.PI / 2 + (k / 10) * Math.PI; pts.push(V(x, Math.sin(a) * rr, La + Math.cos(a) * rr)); }
    for (let k = 0; k <= 10; k++) { const a = Math.PI / 2 + (k / 10) * Math.PI; pts.push(V(x, Math.sin(a) * rf, Math.cos(a) * rf)); }
    aB.add(tubeOf(new THREE.CatmullRomCurve3(pts, true), 120, 0.007, 5, true), M.darkMetal());
    aB.add(xCyl(rf - 0.004, x - 0.004, x + 0.004), anod(0x2b2d31)); aB.add(xCyl(0.02, x, -o.ax + o.aw / 2), dark);
  }
  // the shock: body and reservoir from the top mount, chrome shaft from the lug, the spring between them
  const top = V(0, o.shockTop[0], o.shockTop[1]), body = new THREE.Group(), shaft = new THREE.Group(), spring = new THREE.Group();
  g.add(body, shaft, spring);
  const lugAt = () => { arm.updateMatrix(); return lug.clone().applyMatrix4(arm.matrix); };
  const L0 = top.distanceTo(lugAt()), bL = L0 * 0.55, rb = 0.028;
  const bB = new Bag(), hB = new Bag(), pB = new Bag();
  bB.add(new THREE.CylinderGeometry(rb, rb, bL, 16).translate(0, bL / 2, 0), anod(0xe8601c)); // body (adjusters in orange)
  bB.add(new THREE.CylinderGeometry(rb * 1.5, rb * 1.5, 0.018, 16).translate(0, bL * 0.25, 0), dark); // spring top perch
  bB.add(xCyl(0.018, -0.03, 0.03, 0, 0, 10), dark); // top eye
  if (lv) { bB.add(new THREE.CylinderGeometry(rb * 0.75, rb * 0.75, bL * 0.7, 12).translate(-rb * 1.9, bL * 0.4, 0), anod(o.resC ?? 0x2b2d31)); bB.add(bar(V(-rb * 0.9, bL * 0.1, 0), V(-rb * 1.4, bL * 0.12, 0), 0.02, 0.02, true, 8), dark); }
  hB.add(new THREE.CylinderGeometry(rb * 0.42, rb * 0.42, L0 * 0.62, 12).translate(0, L0 * 0.31, 0), M.chrome());
  hB.add(new THREE.CylinderGeometry(rb * 1.5, rb * 1.5, 0.018, 16).translate(0, 0.03, 0), dark); // bottom perch
  hB.add(xCyl(0.018, -0.03, 0.03, 0, 0, 10), dark); // bottom eye
  const sL = L0 - bL * 0.25 - 0.048; pB.add(coil(rb * 1.3, sL, 0.0075, 6.5), M.paint(o.springC ?? 0xf2b705, 'gloss'));
  aB.to(arm); bB.to(body); hB.to(shaft); pB.to(spring);
  // mounts carried to the frame: the shock's top eye up, the pivot bolt's ends forwards and up
  sB.add(xCyl(0.014, -o.ax - o.aw / 2 - 0.02, o.ax + o.aw / 2 + 0.02, P.y, P.z), M.steel()); // pivot bolt
  sB.add(box(0.06, 0.035, 0.035, 0, top.y + 0.0, top.z), dark); // shock top clevis
  sB.to(strut);
  wheelSpin(o, lv).to(spin);
  const proxy = new THREE.Group(); proxy.add(new THREE.Group()); proxy.position.y = -o.len;
  Object.assign(g.userData, { strut, wheels: proxy, steer: false, bikeWheel: 'rear', rigid: [arm, spin, body, shaft, spring], axleHalf: o.ax + o.aw / 2 + 0.012, bike: { arm, spin, body, shaft, spring, lug, top, py: P.y, La, len: o.len, bL, sL } });
  poseBikeWheel(g.userData, { comp: 0, steer: 0, spin: 0 });
  if (lv) g.userData.feet = [
    { p: [0, top.y + 0.017, top.z], d: [0, 1, 0], r: 0.016, kind: 'sq', mat: dark, on: 'any', back: 0.02, reach: 0.8 },
    ...[-1, 1].map((sx) => ({ p: [sx * o.pfx, P.y, P.z], d: [0, 0.6, -0.8], r: 0.02, kind: 'sq', mat: dark, on: 'any', back: 0.03, reach: 0.8 })),
  ];
  return g;
}

// Engine-local origin: the crank. Single: a big-bore thumper leaning forward, header round the right to a high
// silencer. Four: an inline four with four headers into a collector under the sump and a short silencer on the right.
function bikeEngine({ four, color, lv }) {
  const g = new THREE.Group(), b = new Bag(), dark = anod(0x2b2d31), alu = M.aluminum(), paint = M.paint(color, 'metal');
  const hw = four ? 0.17 : 0.1, lean = four ? 0.5 : 0.2, ca = Math.cos(lean), sa = Math.sin(lean);
  const ax = V(0, ca, -sa); // cylinder axis (forward lean)
  b.add(superLoft(chaikin([{ z: -0.17, hw: hw * 0.9, top: 0.02, bot: -0.13, n: 4 }, { z: -0.1, hw, top: 0.06, bot: -0.19, n: 5 }, { z: 0.12, hw, top: 0.06, bot: -0.19, n: 5 }, { z: 0.18, hw: hw * 0.9, top: 0.02, bot: -0.13, n: 4 }], 1), lv ? 28 : 12, !!lv), alu);
  b.add(xCyl(four ? 0.1 : 0.11, hw - 0.01, hw + 0.035, -0.04, 0.03, 24), alu); // clutch cover (right)
  b.add(xCyl(0.08, -hw - 0.03, -hw + 0.01, -0.03, -0.05, 20), dark); // alternator cover (left)
  if (lv) for (const [x, r] of [[hw + 0.035, 0.07], [-hw - 0.03, 0.05]]) for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; b.add(xCyl(0.006, x - 0.005, x + 0.006, -0.035 + Math.cos(a) * r, (x > 0 ? 0.03 : -0.05) + Math.sin(a) * r, 6), M.steel()); }
  const at = (h) => V(0, 0.04, -0.02).addScaledVector(ax, h);
  const q = new THREE.Quaternion().setFromUnitVectors(_up, ax);
  const cylW = four ? 0.34 : 0.13, finN = lv ? 9 : 3;
  for (let k = 0; k < finN; k++) { // finned barrel
    const h = 0.03 + (k / (finN - 1)) * 0.17, f = four ? new THREE.BoxGeometry(cylW, 0.009, 0.13) : new THREE.CylinderGeometry(0.085, 0.085, 0.009, 24);
    f.applyQuaternion(q); f.translate(...at(h).toArray()); b.add(f, paint);
  }
  { const c = four ? new THREE.BoxGeometry(cylW - 0.03, 0.2, 0.1) : new THREE.CylinderGeometry(0.06, 0.06, 0.2, 18); c.applyQuaternion(q); c.translate(...at(0.115).toArray()); b.add(c, paint); }
  { const hd = new THREE.BoxGeometry(cylW + 0.01, 0.07, 0.14); hd.applyQuaternion(q); hd.translate(...at(0.24).toArray()); b.add(hd, alu); }
  { const cv = new THREE.BoxGeometry(cylW - 0.02, 0.045, 0.11); cv.applyQuaternion(q); cv.translate(...at(0.295).toArray()); b.add(cv, M.paint(four ? 0x15161a : 0xe8601c, 'gloss')); } // cam cover
  const n = four ? 4 : 1, xs = four ? [-0.12, -0.04, 0.04, 0.12] : [0];
  // intake behind the head (throttle bodies / carb)
  for (const x of xs) b.add(bar(at(0.22).add(V(x, 0, 0.06)), at(0.24).add(V(x, 0.03, 0.17)), 0.045, 0.045, true, 12), dark);
  // exhaust: headers from the front of the head (detail only: the plain part is what physics scrapes on the ground)
  const ex = pipe, hdrC = M.paint(four ? 0x6d6a66 : 0x7d6a55, 'metal'), mfl = four ? M.paint(0x2a2b2e, 'metal') : M.aluminum();
  const port = (x) => at(0.21).add(V(x, 0, -0.06));
  let muffA = V(), muffB = V();
  if (lv && four) {
    for (const x of xs) b.add(ex([port(x), port(x).add(V(0, -0.03, -0.04)), V(x, 0.12, -0.2), V(x * 0.8, -0.06, -0.17), V(x * 0.5, -0.2, -0.12), V(x * 0.25, -0.235, -0.02), V(0.03, -0.24, 0.1)], 0.019, 8, 30), hdrC);
    b.add(ex([V(0.0, -0.245, 0.06), V(0.04, -0.245, 0.16), V(0.16, -0.2, 0.22), V(0.255, -0.135, 0.255)], 0.032, 10, 24), hdrC);
    muffA = V(0.255, -0.13, 0.25); muffB = V(0.275, 0.0, 0.55);
  } else if (lv) {
    b.add(ex([port(0), port(0).add(V(0.0, -0.02, -0.08)), V(0.05, 0.16, -0.21), V(0.13, 0.0, -0.2), V(0.16, -0.14, -0.08), V(0.17, -0.13, 0.18), V(0.18, -0.06, 0.3)], 0.022, 8, 40), hdrC);
    muffA = V(0.18, -0.05, 0.3); muffB = V(0.19, 0.13, 0.72);
  }
  if (lv) {
    b.add(bar(muffA, muffB, four ? 0.11 : 0.1, four ? 0.11 : 0.1, true, 18), mfl);
    const tip = muffB.clone().addScaledVector(muffB.clone().sub(muffA).normalize(), 0.02);
    b.add(bar(muffB.clone().lerp(muffA, 0.02), tip, 0.045, 0.045, true, 12), M.chrome());
    b.add(bar(muffB.clone().lerp(muffA, 0.12), muffB.clone().lerp(muffA, 0.08), 0.104, 0.104, true, 18), M.chrome()); // end cap band
  }
  if (lv) { const sk = new THREE.CylinderGeometry(0.015, 0.015, 0.06, 8); sk.applyQuaternion(q); sk.translate(...at(0.3).add(V(four ? 0.0 : 0, 0.0, -0.05)).toArray()); b.add(sk, M.black()); } // plug lead
  b.to(g);
  const mid = muffA.clone().lerp(muffB, 0.55), hd = at(0.32);
  const dm = anod(0x2b2d31);
  g.userData.feet = lv ? [
    { p: [0, -0.185, 0.02], d: [0, -1, 0], r: 0.018, kind: 'sq', mat: dm, on: 'any', back: 0.02, reach: 0.9 }, // under the sump
    { p: [0, hd.y, hd.z], d: [0, 1, 0.15], r: 0.016, kind: 'sq', mat: dm, on: 'any', back: 0.02, reach: 1.0 }, // head stay
    { p: [0, 0.0, -0.17], d: [0, -0.2, -1], r: 0.016, kind: 'sq', mat: dm, on: 'any', back: 0.02, reach: 0.35 }, // front mount
    { p: [mid.x - 0.03, mid.y + 0.03, mid.z], d: [-0.35, 1, 0], r: 0.012, kind: 'rod', mat: M.steel(), on: 'any', back: 0.02, reach: 0.6 }, // silencer hanger
  ] : undefined;
  g.userData.bikeEngine = { four };
  return g;
}

function dirtFrame(c, lv) {
  const g = new THREE.Group(), b = new Bag(), fr = framePaint(0xe8601c), paint = PM.carPaint(c, 'satin'), blk = plastic(BLACK), dark = anod(0x2b2d31);
  const tb = lv ? pipe : tube, rake = DIRT_F.rake, a = V(0, Math.cos(rake), Math.sin(rake)), T = DIRT_T;
  const [h0, h1] = headTube(b, T, a, DIRT_F.Hc, fr);
  // twin spars to the pivot plates, a down tube splitting into the cradle under the engine, the subframe
  for (const sx of [-1, 1]) {
    b.add(tb([h1.clone().add(V(sx * 0.02, -0.01, 0.02)), V(sx * 0.1, 0.19, -0.2), V(sx * 0.13, 0.11, -0.02), V(sx * 0.135, -0.05, 0.1), V(sx * 0.135, -0.22, 0.15)], 0.022, 8, 40), fr);
    b.add(tb([V(0, -0.2, -0.36), V(sx * 0.06, -0.33, -0.3), V(sx * 0.07, -0.5, -0.2), V(sx * 0.07, -0.525, 0.0), V(sx * 0.11, -0.47, 0.11), V(sx * 0.13, -0.37, 0.14)], 0.016, 8, 40), fr);
    b.add(tb([V(sx * 0.125, 0.09, 0.0), V(sx * 0.11, 0.17, 0.3), V(sx * 0.09, 0.2, 0.58)], 0.013, 8, 24), dark); // subframe rails
    b.add(tb([V(sx * 0.135, -0.18, 0.15), V(sx * 0.11, 0.02, 0.36), V(sx * 0.09, 0.18, 0.56)], 0.011, 8, 24), dark); // subframe stays
    b.add(box(0.022, 0.2, 0.15, sx * 0.135, -0.3, 0.155), fr); // pivot plates
    b.add(bar(V(sx * 0.13, -0.355, 0.09), V(sx * 0.255, -0.36, 0.09), 0.03, 0.025), dark); // footpeg brackets
    if (lv) for (let k = 0; k < 5; k++) b.add(box(0.06, 0.008, 0.012, sx * 0.235, -0.345, 0.07 + k * 0.011), M.steel()); // peg teeth
    b.add(box(0.05, 0.01, 0.065, sx * 0.235, -0.352, 0.09), M.steel());
  }
  b.add(tb([h0.clone().add(V(0, 0.005, -0.012)), V(0, -0.05, -0.39), V(0, -0.2, -0.36)], 0.02, 8, 20), fr); // down tube
  b.add(xCyl(0.012, -0.125, 0.125, 0.125, 0.12), dark); // shock top cross tube
  b.add(box(0.15, 0.012, 0.3, 0, -0.537, -0.08), blk); // skid plate on the cradle
  // radiators beside the down tube, shrouds over them, tank, seat, side plates, rear fender, airbox
  for (const sx of [-1, 1]) {
    b.add(box(0.15, 0.26, 0.05, sx * 0.095, 0.0, -0.3), dark);
    for (const y of [-0.08, 0.08]) b.add(bar(V(sx * 0.03, y, -0.31), V(0, y, -0.395), 0.02, 0.02), dark); // brackets to the down tube
    if (lv) for (let k = 0; k < 9; k++) b.add(box(0.13, 0.004, 0.052, sx * 0.09, -0.11 + k * 0.027, -0.3), M.aluminum());
    b.add(side([[-0.36, -0.05], [-0.4, 0.12], [-0.34, 0.26], [-0.2, 0.31], [-0.02, 0.28], [-0.06, 0.12], [-0.2, -0.1]], sx * 0.185, 0.016), paint); // shroud
    b.add(side([[0.22, 0.02], [0.3, 0.21], [0.62, 0.24], [0.6, 0.08], [0.4, -0.02]], sx * 0.135, 0.014), paint); // side number plate
  }
  const tank = chaikin([{ z: -0.26, hw: 0.06, top: 0.25, bot: 0.13, n: 3 }, { z: -0.19, hw: 0.17, top: 0.3, bot: 0.06, n: 3.5 }, { z: -0.08, hw: 0.17, top: 0.315, bot: 0.06, n: 4 }, { z: 0.04, hw: 0.12, top: 0.3, bot: 0.12, n: 3.5 }], 1);
  const saddle = chaikin([{ z: -0.1, hw: 0.08, top: 0.325, bot: 0.25, n: 3 }, { z: 0.05, hw: 0.13, top: 0.335, bot: 0.24, n: 4 }, { z: 0.45, hw: 0.11, top: 0.315, bot: 0.21, n: 4 }, { z: 0.62, hw: 0.07, top: 0.3, bot: 0.22, n: 3 }], 1);
  b.add(superLoft(tank, lv ? 28 : 12, !!lv), paint); // tank
  b.add(superLoft(saddle, lv ? 28 : 12, !!lv), seatMat());
  b.add(side(band([[0.42, 0.24], [0.6, 0.25], [0.8, 0.27], [0.98, 0.31], [1.06, 0.33]], 0.03), 0, 0.15, 0.008), paint); // rear fender
  b.add(superLoft([{ z: 0.24, hw: 0.1, top: 0.22, bot: 0.08, n: 4 }, { z: 0.42, hw: 0.09, top: 0.22, bot: 0.1, n: 4 }], 12, !!lv), blk); // airbox
  if (lv) { const tl = new THREE.BoxGeometry(0.06, 0.03, 0.02); tl.translate(0, 0.31, 1.0); b.add(tl, M.light(0xff2010)); }
  if (lv) { const cap = new THREE.CylinderGeometry(0.03, 0.03, 0.015, 14); cap.translate(0, 0.315, -0.18); b.add(cap, dark); } // fuel cap
  b.to(g);
  // the rider (crew.js rideGeometry): standing in the attack stance over the saddle, knees gripping the tank and the
  // shrouds (their outer faces, as a box round the radiators), feet on the pegs
  const shrouds = [{ z: -0.4, hw: 0.193, top: 0.22, bot: -0.08, n: 8 }, { z: -0.3, hw: 0.193, top: 0.29, bot: -0.08, n: 8 }, { z: -0.12, hw: 0.193, top: 0.3, bot: 0.0, n: 8 }, { z: -0.02, hw: 0.193, top: 0.28, bot: 0.14, n: 8 }];
  g.userData.seats = [{ p: [0, 0.33, 0.2], s: 1, ctl: 'bars', rider: 'mx', pegs: [[-0.235, -0.335, 0.085], [0.235, -0.335, 0.085]], ground: -0.8, saddle, around: [tank, shrouds], knees: 'grip', lean: 0.6,
    stance: 'attack', legs: { hip: 1.95, knee: 2.2 }, hz0: 0.08 }]; // (the attack stance: up on the pegs, knees bent ~125 degrees, hips over the pegs, leaning over the bars)
  return g;
}

MODELS.b_dirt = (c, lv) => dirtFrame(c, lv);
MODELS.b_single = (c, lv) => bikeEngine({ four: false, color: c, lv });
MODELS.b_four = (c, lv) => bikeEngine({ four: true, color: c, lv });
MODELS.b_fork_dirt = (c, lv) => forkWheel(DIRT_F, c, lv);
MODELS.b_fork_road = (c, lv) => forkWheel(SPORT_F, c, lv);
MODELS.b_swing_dirt = (c, lv) => swingWheel(DIRT_R, c, lv);
MODELS.b_swing_road = (c, lv) => swingWheel(SPORT_R, c, lv);
