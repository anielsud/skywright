// Motorbike parts (the Bike tab): two frames with their bodywork, fork wheels that steer on telescopic forks, swingarm
// wheels on a monoshock, two engines. They register into PARTS like parts.js's own (same fields, same
// build(color, { detail }) contract), so the hangar, physics and save codes treat them like any other part. Physics:
// the wheels are ordinary car wheels (one ray each, straight down from the part's origin); two of them in line on the
// centreline make the vehicle a bike (bike.js). Visual: the wheel parts carry their own moving rig (poseBikeWheel below,
// run from planeDetail.updateDetail): the fork turns about its raked steering head and its lower legs slide up the
// outer tubes as the wheel rises; the swingarm swings about its pivot and the shock squeezes. Their mounts (steering
// stem, swingarm pivot, shock top, engine and exhaust hangers) are feet that carDetail.js carries to whatever the kid
// bolted them under, so a bike built from any parts holds together. The rider is crew.js's ('bars' seats).
import * as THREE from 'three';
import { PARTS, def } from './parts.js';
import { M } from './materials.js';
import { PM } from './planeMaterials.js';
import { V, bar, tube, pipe, Bag } from './partDetail.js';
import { superLoft, chaikin } from './vehicleParts.js';
import * as CK from './cabKit.js';
import { anod, glass, plastic, rubber, seatMat } from './partMaterials.js';

export const BLACK = 0x17181b;

// ---------- geometry helpers ----------
// A flat shape drawn in the side view ([[z, y], ...]) and given a thickness across the bike, centred on x.
export function side(pts, x, depth, bevel = 0.006) {
  const sh = new THREE.Shape(); pts.forEach(([z, y], i) => (i ? sh.lineTo(z, y) : sh.moveTo(z, y)));
  const g = new THREE.ExtrudeGeometry(sh, { depth: Math.max(0.002, depth - 2 * bevel), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 6 });
  g.translate(0, 0, -Math.max(0.002, depth - 2 * bevel) / 2); g.rotateY(-Math.PI / 2); g.translate(x, 0, 0);
  return g;
}
export const xCyl = (r, x0, x1, y = 0, z = 0, segs = 16) => { const g = new THREE.CylinderGeometry(r, r, Math.abs(x1 - x0), segs); g.rotateZ(Math.PI / 2); g.translate((x0 + x1) / 2, y, z); return g; };
export const box = (sx, sy, sz, x, y, z) => { const g = new THREE.BoxGeometry(sx, sy, sz); g.translate(x, y, z); return g; };
// group g placed at `from`, its +Y pointing at `to`
export const _up = V(0, 1, 0);
function aim(g, from, to) { g.position.copy(from); const d = to.clone().sub(from); const L = d.length(); if (L > 1e-6) g.quaternion.setFromUnitVectors(_up, d.divideScalar(L)); return L; }

// ---------- wheels ----------

// ---------- the front wheel: telescopic fork that steers ----------
export const _qs = new THREE.Quaternion(), _z = V(0, 0, 1);

// ---------- the rear wheel: swingarm on a monoshock ----------

// ---------- engines ----------

// ---------- frames and bodywork ----------
// Frame-local: forward -Z, up +Y; the head tube lies on the stock fork's steering axis. Seats are declared for crew.js
// ('bars': hands on the fork's grips, feet on the pegs). The frame's mass includes its rider's.
export function headTube(b, T, a, Hc, m) {
  const p0 = T.clone().addScaledVector(a, -Hc + 0.024), p1 = T.clone().addScaledVector(a, -0.032);
  b.add(bar(p0, p1, 0.068, 0.068, true, 18), m);
  return [p0, p1];
}
function sportFrame(c, lv) {
  const g = new THREE.Group(), b = new Bag(), alu = M.aluminum(), paint = PM.carPaint(c, 'satin'), blk = plastic(BLACK), dark = anod(0x2b2d31);
  const rake = SPORT_F.rake, a = V(0, Math.cos(rake), Math.sin(rake)), T = SPORT_T;
  const [h0, h1] = headTube(b, T, a, SPORT_F.Hc, alu);
  for (const sx of [-1, 1]) { // twin aluminium spars round the engine to the pivot
    b.add(superLoft([{ z: -0.42, hw: 0.04, top: 0.24, bot: 0.12, n: 6 }, { z: -0.2, hw: 0.04, top: 0.21, bot: 0.06, n: 6 }, { z: 0.02, hw: 0.04, top: 0.12, bot: -0.02, n: 6 }, { z: 0.13, hw: 0.04, top: 0.01, bot: -0.27, n: 6 }].map((s) => ({ ...s, hw: 0.025 })), 12, !!lv).translate(sx * 0.155, 0, 0), alu);
    b.add(bar(h1.clone().lerp(h0, 0.5), V(sx * 0.155, 0.18, -0.41), 0.05, 0.08), alu); // head stock gussets
    b.add(box(0.02, 0.15, 0.12, sx * 0.172, -0.19, 0.14), alu); // pivot plates
    b.add(side([[0.12, -0.13], [0.3, -0.19], [0.32, -0.25], [0.12, -0.27]], sx * 0.185, 0.012, 0.003), alu); // rearset hangers
    b.add(bar(V(sx * 0.19, -0.215, 0.27), V(sx * 0.27, -0.215, 0.27), 0.022, 0.022, true, 10), dark); // pegs
    b.add(tb3(sx), dark);
  }
  function tb3(sx) { return (lv ? pipe : tube)([V(sx * 0.155, 0.08, 0.0), V(sx * 0.1, 0.17, 0.4), V(sx * 0.07, 0.22, 0.75)], 0.012, 8, 20); } // subframe
  b.add(xCyl(0.012, -0.15, 0.15, 0.1, 0.12), dark); // shock top cross member
  // bodywork: the nose with its headlights and screen, the side panels and belly pan, tank, seat, tail
  const nose = chaikin([{ z: -0.9, hw: 0.04, top: 0.22, bot: 0.15, n: 2.5 }, { z: -0.84, hw: 0.15, top: 0.31, bot: 0.15, n: 3 }, { z: -0.7, hw: 0.24, top: 0.38, bot: 0.15, n: 3.5 }, { z: -0.54, hw: 0.29, top: 0.41, bot: 0.12, n: 4 }, { z: -0.44, hw: 0.29, top: 0.39, bot: 0.02, n: 4 }], 2);
  b.add(superLoft(nose, lv ? 36 : 14, !!lv), paint);
  for (const sx of [-1, 1]) b.add(side([[-0.44, 0.08], [-0.4, -0.1], [-0.32, -0.27], [-0.1, -0.31], [0.15, -0.27], [0.12, -0.05], [0.02, 0.06], [-0.25, 0.1]], sx * 0.215, 0.02), paint); // side panels, set in behind the front cowl where the rider's knees go (clear of the road at full lean)
  b.add(superLoft([{ z: -0.27, hw: 0.2, top: -0.22, bot: -0.46, n: 2.2 }, { z: 0.13, hw: 0.2, top: -0.22, bot: -0.43, n: 2.2 }], 20, !!lv), paint); // belly pan, meeting the side panels
  if (lv) for (const sx of [-1, 1]) { const vent = side([[-0.3, -0.06], [-0.12, -0.12], [-0.12, -0.16], [-0.3, -0.12]], sx * 0.226, 0.004, 0.001); b.add(vent, blk); }
  const tank = chaikin([{ z: -0.34, hw: 0.1, top: 0.3, bot: 0.15, n: 3 }, { z: -0.26, hw: 0.17, top: 0.36, bot: 0.1, n: 3.5 }, { z: -0.1, hw: 0.18, top: 0.355, bot: 0.08, n: 4 }, { z: 0.05, hw: 0.13, top: 0.27, bot: 0.1, n: 3.5 }], 1);
  const saddle = chaikin([{ z: 0.0, hw: 0.11, top: 0.235, bot: 0.12, n: 3 }, { z: 0.12, hw: 0.13, top: 0.215, bot: 0.11, n: 4 }, { z: 0.36, hw: 0.11, top: 0.235, bot: 0.12, n: 4 }], 1);
  b.add(superLoft(tank, lv ? 28 : 12, !!lv), paint); // tank
  b.add(superLoft(saddle, 20, !!lv), seatMat());
  b.add(superLoft(chaikin([{ z: 0.3, hw: 0.13, top: 0.25, bot: 0.06, n: 3.5 }, { z: 0.55, hw: 0.11, top: 0.33, bot: 0.14, n: 3.5 }, { z: 0.82, hw: 0.06, top: 0.37, bot: 0.24, n: 3 }, { z: 0.88, hw: 0.03, top: 0.35, bot: 0.27, n: 2.5 }], 1), lv ? 28 : 12, !!lv), paint); // tail
  if (lv) {
    const scr = superLoft(chaikin([{ z: -0.66, hw: 0.17, top: 0.39, bot: 0.36, n: 2.4 }, { z: -0.56, hw: 0.2, top: 0.5, bot: 0.4, n: 2.6 }, { z: -0.47, hw: 0.19, top: 0.52, bot: 0.38, n: 2.6 }], 1), 24, true);
    b.add(scr, glass()); // the screen
    { // the TFT dash under the screen, ahead of the top clamp on a bracket off the nose: revs, speed, gear (live: liveDisplays.js)
      const lp = CK.livePanel(), m = CK.faceM(V(0, 0.445, -0.505), V(0, 0.62, 0.78));
      CK.screen(b, b, m, 0.11, 0.055, 'engine', { d: 0.022, border: 0.008, housing: dark, fittings: false, live: { panel: lp, draw: CK.bikeTFT, px: [256, 128] } }); // (in the bike's dark anodising: one more draw call, the display)
      b.add(bar(V(0, 0.395, -0.51), V(0, 0.43, -0.505), 0.014, 0.02, true, 6), dark); lp.to(g); }
    for (const sx of [-1, 1]) { // twin headlights in the nose, mirrors on stalks
      const l = new THREE.SphereGeometry(0.06, 16, 10); l.scale(1.3, 0.55, 0.5); l.rotateX(-Math.PI / 2 - 0.35); l.translate(sx * 0.1, 0.25, -0.8); b.add(l, M.light(0xfff4dd));
      b.add(bar(V(sx * 0.27, 0.36, -0.5), V(sx * 0.33, 0.42, -0.47), 0.012, 0.012, true, 6), dark);
      const mr = new THREE.SphereGeometry(0.05, 12, 8); mr.scale(1, 0.55, 0.45); mr.translate(sx * 0.35, 0.43, -0.47); b.add(mr, paint);
    }
    const tl = superLoft([{ z: 0.87, hw: 0.05, top: 0.33, bot: 0.29, n: 3 }, { z: 0.895, hw: 0.04, top: 0.325, bot: 0.295, n: 3 }], 12, true); b.add(tl, M.light(0xff2010));
    b.add(box(0.12, 0.012, 0.16, 0, 0.17, 0.92), blk); b.add(box(0.11, 0.008, 0.07, 0, 0.17, 1.0), M.paint(0xf2f2ee, 'matte')); // number plate hanger
    b.add(bar(V(0, 0.27, 0.86), V(0, 0.17, 0.9), 0.04, 0.02), blk);
  }
  b.to(g);
  // the rider (crew.js rideGeometry): on the saddle, knees gripping the tank above the side panels (their outer faces
  // as a box), feet on the rearsets, reaching over the nose to the clip-ons
  const panels = [{ z: -0.44, hw: 0.226, top: 0.08, bot: -0.08, n: 10 }, { z: -0.32, hw: 0.226, top: 0.095, bot: -0.27, n: 10 }, { z: -0.1, hw: 0.226, top: 0.09, bot: -0.31, n: 10 }, { z: 0.02, hw: 0.226, top: 0.06, bot: -0.3, n: 10 }, { z: 0.12, hw: 0.226, top: -0.05, bot: -0.28, n: 10 }];
  g.userData.seats = [{ p: [0, 0.225, 0.2], s: 1, ctl: 'bars', rider: 'sport', pegs: [[-0.24, -0.205, 0.27], [0.24, -0.205, 0.27]], ground: -0.62, saddle, around: [tank, panels, nose], knees: 'grip', lean: 0.95,
    legs: { hip: 1.15, knee: 1.2 }, hz0: 0.08 }]; // (a racing crouch on rearsets: hips back on the seat, legs folded tight, knees to the tank)
  return g;
}

// ---------- the parts ----------
// Stock geometry (shared with design.js's presets): fork and swingarm wheels for each kind of bike.
export const DIRT_F = { r: 0.37, w: 0.09, h: 0.1, len: 0.32, Lf: 0.92, rake: 0.47, fx: 0.105, ro: 0.03, rin: 0.024, Hc: 0.17, outerL: 0.58, overlap: 0.24, bars: 'mx', fender: 'high', plate: true, discs: [-0.062], discR: 0.135, spokes: true, knobby: true, tubeIn: 'gold', lugC: 0x1c1d20, clampC: 0xe8601c, rimC: 0x1a1a1c };
export const DIRT_R = { r: 0.35, w: 0.12, h: 0.1, len: 0.32, P: [-0.08, -0.58], ax: 0.1, aw: 0.035, ah: 0.07, pfx: 0.135, shockTop: [0.36, -0.62], shockLug: [0, 0.12], spokes: true, knobby: true, discs: [0.065], discR: 0.11, sprocket: -0.072, sprR: 0.1, armC: 'alu', rimC: 0x1a1a1c };
export const SPORT_F = { r: 0.31, w: 0.12, h: 0.085, len: 0.22, Lf: 0.72, rake: 0.42, fx: 0.105, ro: 0.032, rin: 0.025, Hc: 0.14, outerL: 0.44, overlap: 0.2, bars: 'clip', fender: 'hug', discs: [-0.07, 0.07], discR: 0.155, spokes: false, knobby: false, tubeIn: 'gold', lugC: 0x15161a, clampC: 0x2b2d31, rimC: 0x15161a, tubeC: 0x15161a };
export const SPORT_R = { r: 0.32, w: 0.19, h: 0.1, len: 0.22, P: [-0.02, -0.56], ax: 0.155, aw: 0.04, ah: 0.09, pfx: 0.172, shockTop: [0.25, -0.58], shockLug: [0, 0.13], spokes: false, knobby: false, discs: [0.085], discR: 0.11, sprocket: -0.12, sprR: 0.1, armC: 'alu', rimC: 0x15161a, hubW: 0.2, springC: 0xc8102e };
// where the stock frames put their head tubes: the stock fork's top clamp at full extension (fork part at FORK_AT)
export const DIRT_AT = { fork: [0, -0.2, -0.74], rear: [0, -0.22, 0.74], engine: [0, -0.32, -0.07] };
export const SPORT_AT = { fork: [0, -0.18, -0.7], rear: [0, -0.17, 0.7], engine: [0, -0.24, -0.08] };
const topClamp = (F, at) => V(at[0], at[1] - F.len + F.Lf * Math.cos(F.rake), at[2] + F.Lf * Math.sin(F.rake));
export const DIRT_T = topClamp(DIRT_F, DIRT_AT.fork), SPORT_T = topClamp(SPORT_F, SPORT_AT.fork);

def({ id: 'b_dirt', cat: 'bike', name: 'Dirt Bike Frame', desc: 'Motocross frame with tank, seat, shrouds and a high fender. Add a fork wheel in front, a swingarm wheel behind and an engine.', mass: 150, hp: 900, color: 0xe8601c, stand: 'box', riderDrag: 0.55 });
def({ id: 'b_sport', cat: 'bike', name: 'Sport Bike Frame', desc: 'Racing frame with a full fairing, a screen and a tail. Add a road fork wheel, a road swingarm wheel and the four-cylinder engine.', mass: 185, hp: 1100, color: 0x1d4e89, stand: 'paddock', riderDrag: 0.36,
  build: (c, lv) => sportFrame(c, lv) });
const forkDef = (id, name, desc, o, mass) => def({ id, cat: 'bike', name, desc, mass, hp: 700, color: o.knobby ? 0xe8601c : 0x1d4e89, attach: 'gear',
  gear: { len: o.len, r: o.r, steer: true, brake: true, drive: false, limit: o.knobby ? 11 : 8, k: 3 } });
const swingDef = (id, name, desc, o, mass) => def({ id, cat: 'bike', name, desc, mass, hp: 800, color: 0x1a1a1c, attach: 'gear',
  gear: { len: o.len, r: o.r, steer: false, brake: true, drive: true, limit: o.knobby ? 11 : 8, k: 3, grip: 1.15 } });
forkDef('b_fork_dirt', 'Dirt Fork Wheel', 'Knobby front wheel on long-travel forks with wide bars and a number plate. It steers. Put it at the front of a bike.', DIRT_F, 16);
forkDef('b_fork_road', 'Road Fork Wheel', 'Sticky front wheel on stiff racing forks with low clip-on bars and twin brakes. It steers.', SPORT_F, 18);
swingDef('b_swing_dirt', 'Dirt Swingarm Wheel', 'Knobby back wheel on a swingarm with a big shock and a chain. The engine drives it.', DIRT_R, 18);
swingDef('b_swing_road', 'Road Swingarm Wheel', 'Fat slick back wheel on a racing swingarm with a shock. The engine drives it.', SPORT_R, 22);
// Engines: the 'drive' engine type, like the Car Engine: it pushes through the driven wheels. sound: the engine voice
// (motorSound.js: a single-cylinder thumper, a screaming inline four).
def({ id: 'b_single', cat: 'bike', name: 'Dirt Bike Engine', desc: 'Big single-cylinder thumper with a high pipe. Drives the back wheel. Full gas for a wheelie!', mass: 34, hp: 700, color: 0x2b2d31,
  engine: { type: 'drive', thrust: 2300, vmax: 44, sound: 'dirtbike', idleRpm: 1400, maxRpm: 2700, cyl: 1 } });
def({ id: 'b_four', cat: 'bike', name: 'Sport Bike Engine', desc: 'Screaming four-cylinder racing engine. Very fast!', mass: 60, hp: 900, color: 0x2b2d31,
  engine: { type: 'drive', thrust: 2700, vmax: 70, sound: 'sportbike', idleRpm: 1300, maxRpm: 2700, cyl: 4 } });

// ---------- per frame (planeDetail.updateDetail): every bike wheel follows its physics wheel ----------
// ac: the Aircraft (or the hangar's preview stand-in, which has no wheels moving: then the fork just follows the stick)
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
export function bikeSync(ac) {
  for (const p of ac.parts) {
    const u = p.obj?.userData; if (!p.alive || !u?.bike) continue;
    const px = u.wheels, d = PARTS[p.p?.id ?? '']?.gear;
    if (d && p.gear) poseBikeWheel(u, { comp: px.position.y + d.len, steer: px.rotation.y, spin: px.children[0]?.rotation.x || 0 });
    else poseBikeWheel(u, { comp: 0, steer: u.bikeWheel === 'front' ? clamp(-(ac.crewSteer || 0) * 0.3, -0.5, 0.5) : 0, spin: 0 });
  }
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- riders (crew.js 'bars' seats) ----------
// After the crew is seated (planeDetail.assemble): every rider gets the grips of the fork nearest its seat, so its hands
// stay on the bars as they turn. Without a fork (a kid's bike on car wheels) the hands rest on the tank.
const toRoot = (o, p, root, out = V()) => { out.copy(p); for (let x = o; x && x !== root; x = x.parent) { x.updateMatrix(); out.applyMatrix4(x.matrix); } return out; };
const chain = (o, root, out = new THREE.Matrix4()) => { out.identity(); const list = []; for (let x = o; x && x !== root; x = x.parent) list.push(x); for (let k = list.length - 1; k >= 0; k--) { list[k].updateMatrix(); out.multiply(list[k].matrix); } return out; };
export function wireRiders(objs) {
  const forks = objs.filter((o) => o?.userData.grips);
  for (const o of objs) for (const r of o?.userData.crew || []) {
    if (r.rig.ctl !== 'bars') continue;
    const root = o.parent, at = toRoot(r.root, V(), root);
    let best = null, bd = Infinity;
    for (const f of forks) { const d = toRoot(f, V(), root).distanceTo(at); if (d < bd) { bd = d; best = f; } }
    r.bars = { grips: best ? best.userData.grips : null, root };
  }
}
const _m4 = new THREE.Matrix4(), _gp = V();
const attached = (o, root) => { for (let x = o; x; x = x.parent) if (x === root) return true; return false; };
// The rider's inputs from the bike: hands on the grips (rig space), the extra lean into a turn, the tuck at speed, a
// foot down when stopped.
export function riderInput(ac, r) {
  const b = ac.bike, out = { lean: 0, bikeLean: 0, tuck: 0, foot: 0, shift: 0, hands: null };
  if (b) { out.bikeLean = b.lean; out.lean = clamp(b.lean * 0.5, -0.45, 0.45); out.tuck = b.tuck; out.shift = b.shift || 0; out.foot = ac.onGround ? 1 - clamp((Math.abs(ac.groundSpeed) - 0.4) / 1.2, 0, 1) : 0; }
  const g = r.bars?.grips; if (!g) return out;
  _m4.copy(chain(r.root, r.bars.root)).invert();
  // [left, right]; null for a grip no longer on this vehicle (its fork broke off and flew away): that hand lets go
  out.hands = g.map((h) => attached(h.o, r.bars.root) ? toRoot(h.o, h.p, r.bars.root, V()).applyMatrix4(_m4) : null);
  return out;
}

// ---------- hangar: a stand to show the bike on ----------
// Dirt frames (and any other bike) sit on a motocross box stand under the frame, the wheels just off the floor; a frame
// that asks for paddock stands (sport) gets one under each axle's ends. Sized from the built bike. Returns
// { stand (world space: add it to the scene), y (for root.position.y) } like hangar.uprightStage.
export function bikeStand(design, root) {
  root.updateMatrixWorld(true);
  const wheels = [];
  design.parts.forEach((p, i) => {
    const d = PARTS[p.id]; if (!d?.gear || d.gear.float) return;
    const o = root.children.find((c) => c.userData.partIndex === i); if (!o) return;
    const s = Math.cbrt(Math.abs(o.matrixWorld.determinant())), top = V().setFromMatrixPosition(o.matrixWorld);
    const hub = top.clone().add(V(0, -d.gear.len * s, 0)), half = o.userData.axleHalf ? o.userData.axleHalf * s : new THREE.Box3().setFromObject(o).getSize(V()).x / 2;
    wheels.push({ hub, r: d.gear.r * s, half, o });
  });
  if (wheels.length < 2) return null;
  const lift = 0.04, low = Math.min(...wheels.map((w) => w.hub.y - w.r)), y = -low + lift;
  const style = design.parts.map((p) => PARTS[p.id]?.stand).find(Boolean) || 'box';
  const st = new THREE.Group(), b = new Bag(), red = M.paint(0xc8102e, 'gloss'), steel = M.steel(), rub = rubber(), dark = anod(0x2b2d31);
  wheels.sort((a, c) => a.hub.z - c.hub.z);
  if (style === 'paddock') {
    for (const w of wheels) {
      const yA = w.hub.y + y - 0.012, z = w.hub.z, back = w === wheels[0] ? -1 : 1, zb = z + back * 0.3, x = Math.max(w.half, w.r * 0.5);
      for (const sx of [-1, 1]) {
        b.add(bar(V(sx * x, 0.04, z), V(sx * x, yA - 0.04, z), 0.035, 0.035), red); // upright under the axle end
        b.add(bar(V(sx * x, yA - 0.045, z), V(sx * x, yA + 0.002, z), 0.045, 0.06, true, 10), rub); // cup it sits in
        b.add(bar(V(sx * x, 0.045, z + back * 0.02), V(sx * x, 0.045, zb), 0.035, 0.035), red); // base rail
        b.add(xCyl(0.045, sx * x - 0.022, sx * x + 0.022, 0.045, zb, 14), rub); // roller
        b.add(bar(V(sx * x, 0.06, z + back * 0.01), V(sx * x, Math.min(yA * 0.5, 0.25), zb * 0.5 + z * 0.5), 0.022, 0.022), red); // brace
      }
      b.add(xCyl(0.02, -x, x, 0.045, zb), red); b.add(xCyl(0.018, -x, x, 0.045, z), red);
      b.add(bar(V(0, 0.045, zb), V(0, 0.5, zb + back * 0.45), 0.03, 0.03, true, 10), red); // handle
      b.add(bar(V(0, 0.5, zb + back * 0.45), V(0, 0.52, zb + back * 0.5), 0.045, 0.045, true, 10), rub);
    }
  } else { // box stand under the lowest point of the bike between its wheels
    const pts = [], v = V(), z0 = wheels[0].hub.z + wheels[0].r * 0.6, z1 = wheels.at(-1).hub.z - wheels.at(-1).r * 0.6;
    root.traverse((m) => {
      if (!m.isMesh || !m.visible || m.userData.crew || m.isSkinnedMesh || wheels.some((w) => { for (let x = m; x; x = x.parent) if (x === w.o) return true; return false; })) return;
      const a = m.geometry.attributes.position, step = Math.max(1, Math.floor(a.count / 400));
      for (let i = 0; i < a.count; i += step) { v.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld); if (Math.abs(v.x) < 0.12 && v.z > z0 && v.z < z1) pts.push(v.clone()); }
    });
    if (!pts.length) return { stand: st, y };
    const lowP = pts.reduce((a, c) => (c.y < a.y ? c : a)), H = lowP.y + y, zc = lowP.z, w = 0.3, d = 0.26;
    b.add(box(w + 0.04, 0.022, d + 0.04, 0, 0.011, zc), dark); // base
    b.add(box(w, 0.03, d, 0, H - 0.015, zc), red); // top
    b.add(box(w * 0.9, 0.012, d * 0.9, 0, H - 0.006 + 0.006, zc), rub); // rubber pad
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(bar(V(sx * w * 0.45, 0.02, zc + sz * d * 0.45), V(sx * w * 0.42, H - 0.03, zc + sz * d * 0.42), 0.03, 0.03), red);
    for (const sx of [-1, 1]) b.add(bar(V(sx * w * 0.45, 0.04, zc - d * 0.45), V(sx * w * 0.42, H - 0.04, zc + d * 0.42), 0.018, 0.018, true, 6), steel);
  }
  b.to(st); st.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return { stand: st, y };
}
