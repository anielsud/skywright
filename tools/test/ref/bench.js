// The design and its editing as they were in JavaScript (src/design.js, src/hangar.js before kern/bench.h): what tools/test/bench.js holds the compiled ones to.
import * as THREE from 'three';
import { PARTS, partInfo } from '../../../src/parts.js';
import { bikeLayout } from './bike.js';
import { partMass, scaleSurface } from './scale.js';
import { boatLayout } from './boat.js';
import { partMatrix, partScale, partPower, thrustScale, mirroredOf, newPart, cloneDesign, sizeAxes } from '../../../src/design.js';
const ROUND_EXTRAS = new Set(['x_nosecone', 'x_tailcone', 'x_tank']);
// ---------- symmetry ----------
// A part can have symmetric copies: Mirror (2) reflects it across the centreline (x = 0, the copy carries the mirror
// flag); 3 and 4 copy it round the vehicle's long axis (radial symmetry: rocket fins, boosters and engines, an X tail).
// The copies are ordinary parts (physics, analyze() and save codes see each one on its own), and they are linked only
// by where they sit, as mirrored pairs always were, so old designs and share codes need nothing new.
export const SYM_MODES = [0, 2, 3, 4]; // off, mirror, 3-way, 4-way
// The long axis radial copies turn about: parallel to z through the centreline (x = 0) at the height of the root body's
// centre (a rocket's or fuselage's middle).
export function symAxis(design) {
  const r = design.parts[0]; if (!r || !PARTS[r.id]) return [0, 0];
  return [0, partInfo(r.id).center.clone().applyMatrix4(partMatrix(r)).y];
}
const _zAxis = new THREE.Vector3(0, 0, 1);
// p turned by ang (radians) about the long axis
export function rotatedOf(p, ang, axis = [0, 0]) {
  const c = Math.cos(ang), s = Math.sin(ang), dx = p.pos[0] - axis[0], dy = p.pos[1] - axis[1];
  const q = new THREE.Quaternion().setFromAxisAngle(_zAxis, ang).multiply(new THREE.Quaternion(...p.quat));
  const m = { ...p, pos: [+(axis[0] + dx * c - dy * s).toFixed(4), +(axis[1] + dx * s + dy * c).toFixed(4), p.pos[2]], quat: [q.x, q.y, q.z, q.w] };
  if (p.scale) m.scale = [...p.scale];
  return m;
}
// The other n - 1 copies of p for symmetry n (each a function of the edited original, so edits can be passed on)
export function symMakers(n, axis) {
  if (n === 2) return [(p) => mirroredOf(p)];
  if (n < 2) return [];
  return Array.from({ length: n - 1 }, (_, k) => (p) => rotatedOf(p, ((k + 1) * 2 * Math.PI) / n, axis));
}
// distance of a part from the long axis (an on-axis part gets no radial copies; an on-centreline one no mirror twin)
export const offAxis = (p, n, axis) => (n === 2 ? Math.abs(p.pos[0]) : Math.hypot(p.pos[0] - axis[0], p.pos[1] - axis[1]));
// round parts (bodies, round extras, engines but car motors and rotors) look the same turned about their own long axis
const roundPart = (id) => { const d = PARTS[id]; return d.cat === 'fuselage' || ROUND_EXTRAS.has(id) || (!!d.engine && !['drive', 'rotor', 'tailrotor'].includes(d.engine.type)); };
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion();
// does part b sit exactly where a's copy c is? (same part, same place, turned the same way, same size; a round part
// may be spun differently about its own axis, as the stock Rocket's boosters are)
export function sameSpot(c, b) {
  if (!b || b.id !== c.id || !!b.mirror !== !!c.mirror) return false;
  if (Math.hypot(b.pos[0] - c.pos[0], b.pos[1] - c.pos[1], b.pos[2] - c.pos[2]) > 0.02) return false;
  const sb = b.scale || [1, 1, 1], sc = c.scale || [1, 1, 1];
  if (!sb.every((v, k) => Math.abs(v - sc[k]) < 0.01)) return false;
  _qa.set(...c.quat); _qb.set(...b.quat);
  if (Math.abs(_qa.dot(_qb)) > 0.9995) return true;
  if (!roundPart(c.id) || Math.abs(sb[0] - sb[1]) > 0.01) return false;
  const d = _qa.invert().multiply(_qb); // b relative to c, in c's frame: a pure spin about local z?
  return Math.hypot(d.x, d.y) < 0.012;
}

// Subtree (indices) rooted at i
export function subtree(parts, i) {
  const out = [i];
  for (let k = 0; k < out.length; k++) parts.forEach((p, j) => { if (p.parent === out[k] && !out.includes(j)) out.push(j); });
  return out;
}

export function removeParts(design, idxs) {
  const keep = design.parts.map((_, i) => !idxs.includes(i));
  const remap = []; let n = 0;
  design.parts.forEach((_, i) => { remap[i] = keep[i] ? n++ : -1; });
  design.parts = design.parts.filter((_, i) => keep[i]).map((p) => ({ ...p, parent: p.parent >= 0 ? remap[p.parent] : -1 }));
  // orphaned parts (parent removed) get attached to root
  design.parts.forEach((p, i) => { if (i > 0 && p.parent < 0) p.parent = 0; });
  if (design.parts[0]) design.parts[0].parent = -1;
}

// ---------- analysis ----------
const RHO = 1.225, G = 9.81;
// Rocket bodies make the whole build a rocket: it steers like one (stick = nose left/right/up/down on screen, the rudder
// rolls) and, without main wings, launches standing up.
const ROCKET_BODIES = new Set(['fus_rocket']);
export const isRocketDesign = (design) => design.parts.some((p) => ROCKET_BODIES.has(p.id));
// Car or bike wheels and no wings: it is a land vehicle (aircraft.js isCar, analyze().car) whatever else it carries,
// even with no Car/Bike Engine: no engine at all (it rolls downhill), jets or rockets (they push it along the ground),
// a boat hull (an amphibian: boat.js floats it on water). Not a rocket body (it launches standing up) or a helicopter.
export const onRoadWheels = (design) => { const ds = design.parts.map((p) => PARTS[p.id]).filter(Boolean);
  return ds.some((d) => d.gear && !d.gear.float && (d.cat === 'car' || d.cat === 'bike')) && !ds.some((d) => d.cat === 'wing' || d.engine?.type === 'rotor') && !isRocketDesign(design); };
export const launchesVertical = (design) => !!design.vertical || (isRocketDesign(design) && !design.parts.some((p) => PARTS[p.id]?.cat === 'wing'));

export function analyze(design) {
  const m = new THREE.Matrix4(), com = new THREE.Vector3();
  let drivePower = 0, motors = 0, driveWheels = 0, wheels = 0; const wheelAt = [];
  let rotorLift = 0, rotors = 0, tailRotors = 0, twist = 0, rotorOff = 0; const rotorAt = new THREE.Vector3();
  let mass = 0, thrust = 0, wingArea = 0, finArea = 0, engines = 0, props = 0, jets = 0, rockets = 0, gear = 0, floats = 0, smoke = 0, marine = 0;
  const lift = new THREE.Vector3(); let liftW = 0; let latLift = 0, latThrust = 0;
  const ctrl = { pitch: 0, roll: 0, yaw: 0 };
  const items = [];
  for (const p of design.parts) {
    const d = PARTS[p.id]; if (!d) continue;
    const info = partInfo(p.id); partMatrix(p, m);
    const c = info.centroid.clone().applyMatrix4(m);
    const pm = partMass(p); mass += pm; com.addScaledVector(c, pm);
    items.push({ p, d, info, m: m.clone(), c });
  }
  if (mass > 0) com.divideScalar(mass);
  const n = new THREE.Vector3(), pos = new THREE.Vector3();
  for (const { p, d, info, m: mm } of items) {
    if (d.gear && !d.gear.float) { wheels++; if (d.gear.drive) driveWheels++; wheelAt.push({ x: mm.elements[12], z: mm.elements[14], d: d.gear }); }
    if (d.engine?.type === 'drive') { motors++; engines++; drivePower += d.engine.thrust * thrustScale(p) * partPower(p); }
    else if (d.engine?.type === 'tailrotor') tailRotors++;
    else if (d.engine?.type === 'rotor') {
      engines++; rotors++;
      const t = d.engine.thrust * thrustScale(p) * partPower(p), at = info.center.clone().applyMatrix4(mm);
      rotorLift += t; rotorAt.addScaledVector(at, t); twist += (p.mirror ? -1 : 1) * t;
    } else if (d.engine?.type === 'marine') { engines++; marine++; } // boat motors (boat.js)
    else if (d.engine) {
      engines++; if (d.engine.type === 'jet') jets++; else if (d.engine.type === 'rocket') rockets++; else props++;
      const t = (d.engine.ab || d.engine.thrust) * thrustScale(p) * partPower(p); thrust += t;
      latThrust += (info.center.clone().applyMatrix4(mm).x - com.x) * t;
    }
    if (d.gear) { gear++; if (d.gear.float && !d.gear.skid) floats++; } // skids float but are not a seaplane
    if (d.smoke) smoke++;
    for (const s0 of info.surfaces) {
      const s = scaleSurface(s0, partScale(p));
      n.set(...s.n).transformDirection(mm); pos.set(...s.pos).applyMatrix4(mm);
      const horiz = Math.abs(n.y);
      wingArea += s.area * horiz; finArea += s.area * Math.abs(n.x);
      const eff = (s.ar < 4 ? 0.7 : 1) * (pos.z > com.z + 2 ? 0.55 : 1); // tail sits in downwash
      lift.addScaledVector(pos, s.area * horiz * eff); liftW += s.area * horiz * eff;
      latLift += (pos.x - com.x) * s.area * horiz;
      const r = pos.clone().sub(com), t = r.clone().cross(n);
      ctrl.pitch += Math.abs(t.x) * s.area; ctrl.roll += Math.abs(t.z) * s.area; ctrl.yaw += Math.abs(t.y) * s.area;
    }
  }
  if (rotorLift > 0) { rotorAt.divideScalar(rotorLift); rotorOff = Math.hypot(rotorAt.x - com.x, rotorAt.z - com.z); }
  const hover = mass > 0 ? rotorLift / (mass * G) : 0, heli = rotors > 0, car = (motors > 0 || onRoadWheels(design)) && !heli;
  const grip = mass > 0 ? drivePower / (mass * G) : 0;
  const bike = car && bikeLayout(wheelAt); // two in-line wheels on the centreline: it rides like a motorbike (bike.js)
  const boat = !heli && design.parts.some((p) => PARTS[p.id]?.boatHull) ? boatLayout(design, mass, partMatrix) : null; // a boat hull: it floats (boat.js)
  const col = liftW > 0 ? lift.divideScalar(liftW) : com.clone();
  const mac = wingArea > 0 ? Math.sqrt(wingArea / 7) : 1;
  const margin = (col.z - com.z) / mac; // + = stable (lift centre behind CoM)
  const stall = wingArea > 0 ? Math.sqrt((2 * mass * G) / (RHO * wingArea * 1.4)) : Infinity;
  const tw = mass > 0 ? thrust / (mass * G) : 0;
  const rocket = isRocketDesign(design) && !heli && !car, vertical = !!design.vertical || (rocket && launchesVertical(design));
  const warnings = [];
  if (!design.parts.length) warnings.push(['info', 'Start by adding a body from the parts list.']);
  else {
    if (heli) {
      if (hover < 1.05) warnings.push(['bad', 'The rotor can’t lift this much. Use a bigger rotor, more Power, or a lighter build.']);
      else if (hover < 1.3) warnings.push(['warn', 'Only just enough rotor lift: it will be slow to climb.']);
      if (Math.abs(twist) > rotorLift * 0.2 && !tailRotors) warnings.push(['bad', 'No tail rotor: it will spin round and round! Put one at the end of the tail.']);
      if (rotorAt.y < com.y) warnings.push(['warn', 'The rotor is below the middle of the helicopter. Mount it on top.']);
      if (rotorOff > 0.4) warnings.push(['warn', 'The rotor isn’t over the middle, so it will tip. Move it over the yellow dot.']);
      if (!gear) warnings.push(['info', 'No skids: it will sit on its belly. Add Helicopter Skids from Gear.']);
      if (hover >= 1.05 && rotorAt.y >= com.y && rotorOff <= 0.4 && (tailRotors || Math.abs(twist) <= rotorLift * 0.2)) warnings.push(['good', 'Ready to hover! Throttle to the middle to hold height.']);
    }
    else if (bike) {
      if (!motors && thrust > 0) warnings.push(['info', 'Its ' + (rockets && !jets && !props ? 'rockets' : jets && !rockets && !props ? 'jets' : 'engines') + ' push it along and the wheels just roll. Add an engine from the Bike tab to drive the wheels.']);
      else if (!motors && !marine) warnings.push(['warn', 'No engine: it can only roll downhill. Add an engine from the Bike tab.']);
      else if (motors && !driveWheels) warnings.push(['bad', 'The engine needs a wheel to push on. Use a Swingarm Wheel at the back.']);
      if (!bike.front.d.steer) warnings.push(['warn', 'The front wheel doesn’t steer. Use a Fork Wheel at the front.']);
      if (motors && grip < 0.25 && driveWheels) warnings.push(['warn', 'Heavy for its engine: it will be slow. Add Power or a bigger engine.']);
      if (motors && driveWheels && bike.front.d.steer) warnings.push(['good', 'Ready to ride! Gas to go, brake to stop, steer to lean into the turns. Full gas for a wheelie!']);
    }
    else if (car) {
      if (!motors && thrust > 0) warnings.push(['info', 'Its ' + (rockets && !jets && !props ? 'rockets' : jets && !rockets && !props ? 'jets' : 'engines') + ' push it along and the wheels just roll. Add a Car Engine from the Car tab to drive the wheels.']);
      else if (!motors && !marine) warnings.push(['warn', 'No engine: it can only roll downhill. Add a Car Engine from the Car tab.']);
      else if (motors && !driveWheels) warnings.push(['bad', 'The Car Engine needs Car Wheels to push on. Add some from the Car tab.']);
      else if (wheels < 3) warnings.push(['warn', 'Fewer than 3 wheels: it will tip over. Use 4.']);
      if (driveWheels && !design.parts.some((q) => PARTS[q.id]?.gear?.steer)) warnings.push(['warn', 'Nothing steers. Use Steering Wheels at the front.']);
      if (motors && grip < 0.25 && driveWheels) warnings.push(['warn', 'Heavy for its engine: it will be slow. Add Power or another engine.']);
      if (motors && driveWheels && wheels >= 3) warnings.push(['good', 'Ready to drive! Gas to go, brake to stop (keep holding it to reverse), stick to steer.']);
    }
    else if (!engines && !boat) warnings.push(['info', 'No engines: it’s a glider. It will start in the air.']);
    // a boat hull floats it, whatever else it is: a car or bike with one is an amphibian (drives on land, floats on water)
    if (boat && !heli) {
      const amphib = car, paddle = amphib && motors > 0;
      if (boat.sinks) warnings.push(['bad', 'Too heavy for its hull: it will sink! Use a bigger hull or fewer heavy parts.']);
      if (!marine && !paddle) warnings.push(['bad', 'No motor. Add an Outboard Motor, a Prop & Rudder or a Water Jet from the Boat tab.']);
      for (const m of boat.motors) if (!m.wet) warnings.push(['warn', `The ${PARTS[m.id].name}'s propeller is out of the water. Put it at the back, down low.`]);
      if (amphib && !boat.sinks) warnings.push(['good', paddle && !marine ? 'Amphibious! It floats: in the water its wheels paddle it along slowly. Add an Outboard Motor to go faster.' : 'Amphibious! It drives on land and floats on the water.']);
      else if (marine && !boat.sinks && boat.motors.some((m) => m.wet)) warnings.push(['good', 'Ready to go boating! Gas to go, brake to slow down (keep holding it to reverse), stick to steer.']);
    }
    if (rocket && !vertical) warnings.push(['info', 'Rocket plane: it steers like a rocket when the nose is up or the rockets are burning, and like a plane when the wings carry it.']);
    const plane = !heli && !(car && wingArea < 0.5) && !vertical && !boat; // rockets launch standing up
    if (vertical && engines) warnings.push(tw > 1.1 ? ['good', 'Rocket ready! It launches standing up: full throttle, keep the nose pointing at the sky.'] : ['bad', 'Not enough thrust to lift off. Add rockets or more Power.']);
    if (plane && wingArea < 0.5) warnings.push(['bad', 'No wings. Only Arcade mode will get this off the ground.']);
    if (plane && wingArea > 0.5 && margin < -0.02) warnings.push(['bad', 'Tail-heavy: the centre of mass is behind the lift. Expect flips in Sim mode. Move wings back or add weight up front.']);
    else if (plane && margin > 0.6) warnings.push(['warn', 'Very nose-heavy. It will be hard to lift the nose. Move wings forward.']);
    if (plane && finArea < 0.4 && wingArea > 0.5) warnings.push(['warn', 'No vertical fin: it will yaw around in Pilot and Sim modes.']);
    if (plane && tw > 0 && tw < 0.18) warnings.push(['warn', 'Underpowered. Add engines or lose weight.']);
    if (plane && tw > 1.2) warnings.push(['good', 'Thrust-to-weight over 1: it can climb straight up!']);
    if (plane && !gear) warnings.push(['info', 'No landing gear: it will belly-slide on take-off. Starting in the air is easier.']);
    if (plane && (Math.abs(latLift) > wingArea * 0.4 || Math.abs(latThrust) > thrust * 0.3)) warnings.push(['warn', 'Lopsided! It will roll or yaw in Sim mode (Arcade forgives this).']);
    if (plane && stall < 40 && tw > 0.2 && margin >= -0.02 && margin <= 0.6 && finArea >= 0.4) warnings.push(['good', 'Looks flyable. Have fun!']);
  }
  return { ...(bike ? { bike: true } : {}), ...(boat ? { boat: true, marine, waterline: boat.level } : {}), car, rocket, vertical, grip, motors, driveWheels, wheels, heli, hover, rotors, tailRotors, mass, com, col, margin, stall, thrust, tw, wingArea, finArea, engines, props, jets, rockets, gear, floats, smoke, ctrl, warnings };
}

export class OldBench {
  constructor() { this.designGroup = new THREE.Group(); this.sel = -1; this.symMode = 2; this.undoStack = []; this.redoStack = []; this.audio = { play() {} }; this.design = { parts: [] }; }
  rebuild() {} frame() {} moveParts() { return true; } cancelPlacing() {} preview = { playCheck() {} };
  pushUndo() { this.undoStack.push(JSON.stringify(this.design)); if (this.undoStack.length > 80) this.undoStack.shift(); this.redoStack = []; }
  undo() { if (!this.undoStack.length) return; this.redoStack.push(JSON.stringify(this.design)); this.design = JSON.parse(this.undoStack.pop()); this.sel = -1; this.rebuild(); }
  redo() { if (!this.redoStack.length) return; this.undoStack.push(JSON.stringify(this.design)); this.design = JSON.parse(this.redoStack.pop()); this.sel = -1; this.rebuild(); }
  load(design, frame = true) { this.design = cloneDesign(design); this.sel = -1; this.undoStack = []; this.redoStack = []; this.rebuild(); if (frame) this.frame(); this.preview.playCheck(); }

  get symmetry() { return this.symMode > 0; }
  set symmetry(on) { this.symMode = on ? this.symMode || 2 : 0; }
  setSymmetry(n) { if (SYM_MODES.includes(n)) this.symMode = n; }
  // The symmetric set the part belongs to: [{ j, make }] for each copy j, make(edited original) = the copy's new part.
  // Tries the selected symmetry first, then the others, and takes the first whose copies are all there, so editing an
  // existing set moves all of it (a pair of wings stays a pair while 4-way is selected for some new fins); with
  // symmetry off a part is on its own. Mirror pairs are found the way they always were (partner()).
  symGroup(i) {
    const parts = this.design.parts, p = parts[i]; if (!p || !this.symMode) return [];
    const axis = symAxis(this.design), out = {};
    for (const n of [this.symMode, ...[4, 3, 2].filter((m) => m !== this.symMode)]) {
      if (n === 2) { const j = this.partner(i); out[n] = j >= 0 ? [{ j, make: (q) => mirroredOf(q) }] : []; }
      else if (offAxis(p, n, axis) < 0.12) out[n] = [];
      else out[n] = symMakers(n, axis).map((make) => ({ j: parts.findIndex((q, j) => j !== i && sameSpot(make(p), q)), make })).filter((c) => c.j >= 0);
      if (out[n].length === n - 1) return out[n];
    }
    return out[this.symMode];
  }
  partner(i) {
    // centreline-rooted pairs (wings/tailplanes mounted at x=0) count too: the mirror flag tells the twins apart
    const p = this.design.parts[i]; if (!p) return -1;
    return this.design.parts.findIndex((q, j) => j !== i && q.id === p.id && q.mirror !== p.mirror && Math.abs(q.pos[0] + p.pos[0]) < 0.02 && Math.abs(q.pos[1] - p.pos[1]) < 0.02 && Math.abs(q.pos[2] - p.pos[2]) < 0.02);
  }
  edit(fn, undo = true) {
    if (this.sel < 0) return;
    if (undo) this.pushUndo();
    const i = this.sel, parts = this.design.parts, grp = this.symGroup(i), drag = !undo || this.holding, was = drag && shapeKeys(this.design);
    fn(parts[i]);
    for (const { j, make } of grp) { const m = make(parts[i]); m.parent = parts[j].parent; m.color = parts[i].color; parts[j] = m; }
    if (was && this.moveParts(was)) return;
    this.rebuild({ drag, tap: undo });
  }
  // Fine placement. Move/rotate take absolute values so the inspector can drive them with sliders;
  // pass undo=false for follow-up steps of one slider drag or button hold.
  setPos(axis, v, undo = true) { this.edit((p) => { p.pos[axis] = +v.toFixed(3); }, undo); }
  // Line the selected part up with its parent part or the whole vehicle: axis 0 = side to side, 1 = up and down, as
  // shown (display frame: a standing rocket's up is along it). Puts the middle of the part's box on the middle of the
  // target's box; the symmetry copies follow. A mirrored / radial set moved onto the axis it is copied about becomes
  // one part (its copies would sit inside it).
  alignSel(axis, to = 'parent') {
    const i = this.sel, parts = this.design.parts, p = parts[i]; if (!p) return false;
    // a part's own shape (not the dressing the assembly adds round it) as a box in the display frame
    const R = new THREE.Matrix4().makeRotationFromQuaternion(this.displayQuat()), m = new THREE.Matrix4(), c = new THREE.Vector3();
    const boxOf = (k, box = new THREE.Box3()) => { const q = parts[k], b = partInfo(q.id).box; partMatrix(q, m).premultiply(R);
      for (let n = 0; n < 8; n++) box.expandByPoint(c.set(n & 1 ? b.max.x : b.min.x, n & 2 ? b.max.y : b.min.y, n & 4 ? b.max.z : b.min.z).applyMatrix4(m)); return box; };
    const tb = new THREE.Box3();
    if (to === 'parent' && p.parent >= 0) boxOf(p.parent, tb); else parts.forEach((_, k) => boxOf(k, tb));
    const a = boxOf(i).getCenter(new THREE.Vector3()), b = tb.getCenter(new THREE.Vector3());
    const d = new THREE.Vector3(); d.setComponent(axis, b.getComponent(axis) - a.getComponent(axis));
    if (d.length() < 0.002) return false;
    const dd = this.toDesign(d), grp = this.symGroup(i);
    this.pushUndo();
    this.edit((q) => { q.pos = q.pos.map((v, n) => +(v + dd.getComponent(n)).toFixed(3)); }, false);
    if (grp.length) { // a mirrored / radial set moved onto the axis it is copied about would sit inside itself: keep one
      const n = grp.length + 1, ax = symAxis(this.design), mid = this.toDesign(boxOf(i).getCenter(new THREE.Vector3()));
      if ((n === 2 ? Math.abs(mid.x) : Math.hypot(mid.x - ax[0], mid.y - ax[1])) < 0.05) {
        let idxs = []; for (const { j } of grp) idxs = idxs.concat(subtree(this.design.parts, j));
        const keep = this.design.parts[i]; removeParts(this.design, [...new Set(idxs)]); this.sel = this.design.parts.indexOf(keep); this.rebuild();
      }
    }
    return true;
  }
  setPosVec(pos, undo = true) { this.edit((p) => { p.pos = pos.map((v) => +v.toFixed(3)); }, undo); }
  // The way the vehicle is shown (a vertical launcher stands nose-up): the design group's rotation. The Move and Turn
  // pads work in this display frame, so Up is up on screen whatever way the vehicle stands; positions stay stored in
  // the design frame (saved designs don't change).
  displayQuat() { return this.designGroup.quaternion.clone(); }
  toDesign(v) { return v.clone().applyQuaternion(this.displayQuat().invert()); } // a display-frame direction in the design frame
  toDisplay(v) { return v.clone().applyQuaternion(this.displayQuat()); }
  // Rotation as yaw/pitch/roll Euler degrees (order YXZ: yaw about Y, then pitch about X, then roll about Z).
  euler() {
    const p = this.design.parts[this.sel]; if (!p) return [0, 0, 0];
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion(...p.quat), 'YXZ');
    return [e.x, e.y, e.z].map((r) => +THREE.MathUtils.radToDeg(r).toFixed(1));
  }
  setEuler(deg, undo = true) {
    this.edit((p) => {
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...deg.map((d) => THREE.MathUtils.degToRad(d)), 'YXZ'));
      p.quat = [q.x, q.y, q.z, q.w];
    }, undo);
  }
  // Turn a part about the plane's own axes (0 = pitch about X, 1 = yaw about Y, 2 = roll about Z), starting from
  // a saved quaternion so a held button can apply its running total without drift or gimbal lock.
  rotateFrom(baseQuat, axis, deg, undo = true) {
    this.edit((p) => {
      const ax = this.toDesign(new THREE.Vector3(axis === 0 ? 1 : 0, axis === 1 ? 1 : 0, axis === 2 ? 1 : 0)); // (display axes)
      const q = new THREE.Quaternion().setFromAxisAngle(ax, THREE.MathUtils.degToRad(deg)).multiply(new THREE.Quaternion(...baseQuat));
      p.quat = [q.x, q.y, q.z, q.w];
    }, undo);
  }
  resetRotation() { this.edit((p) => { p.quat = [0, 0, 0, 1]; }); }
  // Part sizing. axis is a sizeSliders() key (len/dia/span/chord/size). Pass undo=false for follow-up steps of one slider drag.
  // Engine tuning (power multiplier, rocket burn seconds); a value equal to stock is stored as absent.
  setTune(key, v, stock, undo = true) { this.edit((p) => { if (Math.abs(v - stock) < 1e-6) delete p[key]; else p[key] = +v.toFixed(2); }, undo); }
  resizePart(axis, v, undo = true) {
    if (this.sel < 0) return;
    if (undo) this.pushUndo();
    const drag = !undo || this.holding, was = drag && shapeKeys(this.design);
    for (const k of [this.sel, ...this.symGroup(this.sel).map((c) => c.j)]) this.scalePart(k, axis, v);
    if (was && this.moveParts(was)) return;
    this.rebuild({ drag, tap: undo });
  }
  scalePart(i, axis, v) {
    const parts = this.design.parts, p = parts[i];
    const oldM = partMatrix(p), s = [...partScale(p)];
    for (const k of sizeAxes(p.id, axis)) s[k] = v;
    if (s.every((x) => Math.abs(x - 1) < 1e-6)) delete p.scale; else p.scale = s;
    // attached parts ride the surface: map each direct child's origin through old->new body scale, carry its subtree along rigidly
    const toNew = partMatrix(p).multiply(oldM.invert()), a = new THREE.Vector3(), b = new THREE.Vector3();
    parts.forEach((c, ci) => {
      if (c.parent !== i || ci === i) return;
      a.fromArray(c.pos); b.copy(a).applyMatrix4(toNew).sub(a);
      for (const k of subtree(parts, ci)) if (k !== i) parts[k].pos = parts[k].pos.map((x, n) => +(x + b.getComponent(n)).toFixed(4));
    });
  }
  flip() { this.edit((p) => { p.mirror = !p.mirror; }); }
  paint(color) { this.edit((p) => { p.color = color; }); this.audio.play('paint'); }
  deleteSel() {
    if (this.sel < 0) return;
    this.pushUndo();
    let idxs = subtree(this.design.parts, this.sel);
    for (const { j } of this.symGroup(this.sel)) idxs = idxs.concat(subtree(this.design.parts, j));
    if (this.sel === 0) idxs = this.design.parts.map((_, k) => k);
    removeParts(this.design, [...new Set(idxs)]);
    this.sel = -1; this.rebuild(); this.audio.play('remove');
  }
  clear() { this.pushUndo(); this.design.parts = []; this.sel = -1; this.rebuild(); }

  // compute placement transform for current part at a hit
  placement(hit) {
    const id = this.placing;
    if (!hit) return newPart(id, [0, 0, 0]);
    const p = this.designGroup.worldToLocal(hit.point.clone());
    const n = hit.normal.clone().transformDirection(this.designGroup.matrixWorld.clone().invert()); // in design space (an upright rocket stands turned)
    return placePart(id, p, n);
  }
  place(hit) {
    const id = this.placing; if (!id) return;
    this.pushUndo();
    const part = this.placement(hit);
    const parentIdx = hit ? hit.part : -1;
    part.parent = this.design.parts.length ? Math.max(0, parentIdx) : -1;
    this.design.parts.push(part);
    const i = this.design.parts.length - 1;
    this.addCopies(i, this.symMode);
    this.cancelPlacing();
    this.sel = i;
    this.rebuild();
    this.audio.play('place');
    if (this.design.parts.length === 1) this.frame();
  }
  // Add the symmetry copies of part i for symmetry n (2 mirror, 3 / 4 round the long axis). Everything attached to the
  // part (its ailerons, lights, fins on a booster) is copied with it.
  addCopies(i, n) {
    const parts = this.design.parts, part = parts[i], axis = symAxis(this.design), sub = subtree(parts, i);
    let makers = [];
    // (wings and tailplanes are rooted on the centreline: their twin is told apart by the mirror flag)
    if (n === 2 && (Math.abs(part.pos[0]) > 0.12 || (PARTS[part.id]?.attach === 'wing' && this.partner(i) < 0))) makers = [(q) => mirroredOf(q)];
    else if (n > 2 && offAxis(part, n, axis) > 0.12) makers = symMakers(n, axis);
    const par = parts[part.parent];
    for (const make of makers) {
      // the copy hangs on the matching copy of the parent when there is one (a wing's twin on its mirrored pod, fins on
      // a set of boosters), else on the same parent (fins on the core)
      const pc = par && make(par), pj = pc ? parts.findIndex((q) => sameSpot(pc, q)) : n === 2 && part.parent >= 0 ? this.partner(part.parent) : -1;
      const map = new Map();
      for (const k of sub) {
        const m = make(parts[k]);
        m.parent = k === i ? (pj >= 0 ? pj : part.parent) : map.get(parts[k].parent);
        map.set(k, parts.length); parts.push(m);
      }
    }
  }
  // 3- and 4-way symmetry only make sense round a rocket; anything else falls back to the mirror.
  symAllowed(n) { return n <= 2 || isRocketDesign(this.design); }
  // Pick a symmetry. With a part selected it also changes that part's set to the new rule: its current copies (a mirror
  // twin, or 3 / 4 round the body) go and the new ones are added. The part itself stays where it is.
  applySymmetry(n) {
    if (!SYM_MODES.includes(n) || !this.symAllowed(n)) return;
    this.symMode = n;
    let i = this.sel; if (i < 0 || !this.design.parts[i]) return;
    this.pushUndo();
    const cur = this.symMode; this.symMode = 4; const grp = this.symGroup(i); this.symMode = cur; // whatever set it is in now
    const drop = new Set(); for (const { j } of grp) for (const k of subtree(this.design.parts, j)) if (k !== i) drop.add(k);
    const before = this.design.parts[i];
    removeParts(this.design, [...drop]);
    i = this.design.parts.indexOf(this.design.parts.find((p) => p.id === before.id && sameSpot(p, before)));
    if (i < 0) { this.rebuild(); return; }
    if (n) this.addCopies(i, n);
    this.sel = i;
    this.rebuild();
  }

}
function shapeKeys() { return true; }
const _solid = new Map();
function solidBox(id) {
  if (!_solid.has(id)) { const b = new THREE.Box3().setFromPoints(partInfo(id).hull); _solid.set(id, { center: b.getCenter(new THREE.Vector3()), size: b.getSize(new THREE.Vector3()) }); }
  return _solid.get(id);
}
export function placePart(id, p, n) {
  const att = PARTS[id].attach;
  let pos, mirror = false, rot = null;
  if (att === 'wing') {
    pos = p.clone().addScaledVector(n, -0.04);
    mirror = n.x < -0.3 || (Math.abs(n.x) <= 0.3 && p.x < -0.1);
  } else if (att === 'fin') {
    pos = p.clone().addScaledVector(n, -0.04);
    // stood square to the skin round the body, in 45° steps (top 0°, an X tail 45°, sides ±90°, underneath 180°)
    if (Math.hypot(n.x, n.y) > 0.5) { const a = Math.round(THREE.MathUtils.radToDeg(Math.atan2(-n.x, n.y)) / 45) * 45; if (a) rot = [0, 0, a]; }
  } else if (att === 'gear') {
    pos = p.clone().addScaledVector(n, -0.05);
  } else {
    const { center: c, size } = solidBox(id), h = size.clone().multiplyScalar(0.5);
    const ext = Math.abs(n.x) * h.x + Math.abs(n.y) * h.y + Math.abs(n.z) * h.z;
    pos = p.clone().addScaledVector(n, ext * 0.9).sub(c);
  }
  const snap = (v) => Math.round(v * 20) / 20;
  pos.set(Math.abs(pos.x) < 0.15 ? 0 : snap(pos.x), snap(pos.y), snap(pos.z));
  return newPart(id, pos.toArray(), { mirror, rot: rot || undefined });
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, V = (x, y, z) => new THREE.Vector3(x, y, z);
export class OldCheck {
  constructor(design) { this.ctl = { pitch: 0, roll: 0, yaw: 0 }; this.flaps = 0; this.keys = new Set(); this.surfs = []; this.parts = []; this.demo = 0; this.built = { V: 1 }; design.parts.forEach((p, i) => { const d = PARTS[p.id]; if (!d) return; const surfaces = partInfo(p.id).surfaces.map((s) => ({ role: s.role, flaps: !!d.wing?.flaps, want: { pitch: 0, roll: 0, yaw: 0 }, delta: 0 })); this.surfs.push(...surfaces); this.parts.push({ i, surfaces }); }); }
  // which way each surface goes for each control, from where its part is now
  aim(design, com) {
    const m = new THREE.Matrix4(), maxs = { pitch: 1e-6, roll: 1e-6, yaw: 1e-6 };
    for (const { i, surfaces } of this.parts) {
      const p = design.parts[i]; partMatrix(p, m);
      partInfo(p.id).surfaces.forEach((s0, si) => {
        const s = scaleSurface(s0, partScale(p)), n = V(...s.n).transformDirection(m), t = V(...s.pos).applyMatrix4(m).sub(com).cross(n), tn = t.length(), sv = surfaces[si]; sv.want = { pitch: 0, roll: 0, yaw: 0 };
        if (!(tn < 0.05 || s.role === 'fixed' || s.role === 'flap')) { t.divideScalar(tn); sv.want = { pitch: t.x, yaw: -t.y, roll: -t.z }; for (const k in maxs) maxs[k] = Math.max(maxs[k], Math.abs(sv.want[k])); }
      });
    }
    for (const s of this.surfs) for (const k in maxs) { s.want[k] /= maxs[k]; if (Math.abs(s.want[k]) < 0.12) s.want[k] = 0; }
  }
  update(dt) {
    if (!this.parts?.length || !this.built.V) return false;
    dt = Math.min(0.1, Math.max(0, dt || 0));
    const c = this.ctl, K = this.keys;
    let tgt = { pitch: (K.has('ArrowDown') || K.has('s') ? 1 : 0) - (K.has('ArrowUp') || K.has('w') ? 1 : 0), roll: (K.has('ArrowRight') || K.has('d') ? 1 : 0) - (K.has('ArrowLeft') || K.has('a') ? 1 : 0), yaw: (K.has('e') ? 1 : 0) - (K.has('q') ? 1 : 0) };
    let flaps = this.flaps;
    if (this.demo > 0) { // stick right, left, back, forward, rudder right, left, flaps down and up again
      this.demo += dt; const T = [[0, 0, 0, 0], [0, 1, 0, 0], [0, -1, 0, 0], [1, 0, 0, 0], [-1, 0, 0, 0], [0, 0, 1, 0], [0, 0, -1, 0], [0, 0, 0, 3], [0, 0, 0, 0]], i = Math.floor(this.demo / 0.7);
      if (!(i >= 0 && i < T.length)) this.demo = 0; else { const [pi, ro, ya, fl] = T[i]; tgt = { pitch: pi, roll: ro, yaw: ya }; flaps = fl; }
    }
    const k = Math.min(1, dt * 6); let moving = this.demo > 0 || K.size > 0;
    for (const a of ['pitch', 'roll', 'yaw']) { c[a] = lerp(c[a], tgt[a], k); if (Math.abs(c[a] - tgt[a]) > 0.002) moving = true; }
    const flapDefl = [0, 0.18, 0.35, 0.6][flaps];
    for (const s of this.surfs) {
      const want = clamp(c.pitch * s.want.pitch + c.roll * s.want.roll + c.yaw * s.want.yaw, -1, 1) * 0.38 + (s.role === 'flap' && s.flaps ? flapDefl : 0);
      s.delta = lerp(s.delta, want, k);
      if (Math.abs(s.delta - want) > 0.002) moving = true;
    }
    this.notch = flaps; return moving;
  }
}
