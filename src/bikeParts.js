// Motorbike parts (the Bike tab): two frames with their bodywork, fork wheels that steer on telescopic forks, swingarm
// wheels on a monoshock, two engines. They register into PARTS like parts.js's own (same fields, same
// build(color, { detail }) contract), so the hangar, physics and save codes treat them like any other part. Physics:
// the wheels are ordinary car wheels (one ray each, straight down from the part's origin); two of them in line on the
// centreline make the vehicle a bike (bike.js). Visual: the wheel parts carry their own moving rig (poseBikeWheel below,
// run from planeDetail.updateDetail): the fork turns about its raked steering head and its lower legs slide up the
// outer tubes as the wheel rises; the swingarm swings about its pivot and the shock squeezes. Their mounts (steering
// stem, swingarm pivot, shock top, engine and exhaust hangers) are feet that kern/fittings.h carries to whatever the kid
// bolted them under, so a bike built from any parts holds together. The rider is crew.js's ('bars' seats).
import * as THREE from 'three';
import { PARTS, def } from './parts.js';
import { M } from './materials.js';
import { V, bar, Bag } from './partDetail.js';
import { anod, rubber } from './partMaterials.js';

// ---------- geometry helpers ----------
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

// ---------- the parts ----------
// Stock geometry (shared with design.js's presets): fork and swingarm wheels for each kind of bike.
export const DIRT_F = { r: 0.37, w: 0.09, h: 0.1, len: 0.32, Lf: 0.92, rake: 0.47, fx: 0.105, ro: 0.03, rin: 0.024, Hc: 0.17, outerL: 0.58, overlap: 0.24, bars: 'mx', fender: 'high', plate: true, discs: [-0.062], discR: 0.135, spokes: true, knobby: true, tubeIn: 'gold', lugC: 0x1c1d20, clampC: 0xe8601c, rimC: 0x1a1a1c };
export const DIRT_R = { r: 0.35, w: 0.12, h: 0.1, len: 0.32, P: [-0.08, -0.58], ax: 0.1, aw: 0.035, ah: 0.07, pfx: 0.135, shockTop: [0.36, -0.62], shockLug: [0, 0.12], spokes: true, knobby: true, discs: [0.065], discR: 0.11, sprocket: -0.072, sprR: 0.1, armC: 'alu', rimC: 0x1a1a1c };
export const SPORT_F = { r: 0.31, w: 0.12, h: 0.085, len: 0.22, Lf: 0.72, rake: 0.42, fx: 0.105, ro: 0.032, rin: 0.025, Hc: 0.14, outerL: 0.44, overlap: 0.2, bars: 'clip', fender: 'hug', discs: [-0.07, 0.07], discR: 0.155, spokes: false, knobby: false, tubeIn: 'gold', lugC: 0x15161a, clampC: 0x2b2d31, rimC: 0x15161a, tubeC: 0x15161a };
export const SPORT_R = { r: 0.32, w: 0.19, h: 0.1, len: 0.22, P: [-0.02, -0.56], ax: 0.155, aw: 0.04, ah: 0.09, pfx: 0.172, shockTop: [0.25, -0.58], shockLug: [0, 0.13], spokes: false, knobby: false, discs: [0.085], discR: 0.11, sprocket: -0.12, sprR: 0.1, armC: 'alu', rimC: 0x15161a, hubW: 0.2, springC: 0xc8102e };
// where the stock frames put their head tubes: the stock fork's top clamp at full extension (fork part at FORK_AT)
export const DIRT_AT = { fork: [0, -0.2, -0.74], rear: [0, -0.22, 0.74], engine: [0, -0.32, -0.07] };
export const SPORT_AT = { fork: [0, -0.18, -0.7], rear: [0, -0.17, 0.7], engine: [0, -0.24, -0.08] };

def({ id: 'b_dirt', cat: 'bike', name: 'Dirt Bike Frame', desc: 'Motocross frame with tank, seat, shrouds and a high fender. Add a fork wheel in front, a swingarm wheel behind and an engine.', mass: 150, hp: 900, color: 0xe8601c, stand: 'box', riderDrag: 0.55 });
def({ id: 'b_sport', cat: 'bike', name: 'Sport Bike Frame', desc: 'Racing frame with a full fairing, a screen and a tail. Add a road fork wheel, a road swingarm wheel and the four-cylinder engine.', mass: 185, hp: 1100, color: 0x1d4e89, stand: 'paddock', riderDrag: 0.36 });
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
