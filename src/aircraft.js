// Runtime aircraft: what a vehicle is built from, what is seen of it and what happens to it. Its physics (the flight model,
// ground contact, buildings, damage and break-up: planes, helicopters, rockets, cars, bikes, boats) is compiled code,
// kern/flight.h, stepped through flightK.js: once a frame, and the events it hands back are played out here (happened()).
import * as THREE from 'three';
import { simplifyGeometry } from './meshSimplify.js';
import { batchAircraft, syncBatch, unbatchAircraft } from './acBatch.js';
import { prepInterior } from './interiorDraws.js';
import { PARTS, partInfo } from './parts.js';
import { partMatrix, partScale, partMass, partHp, scaleSurface, thrustScale, linScale, partPower, partBurn, isRocketDesign, onRoadWheels } from './design.js';
import { M } from './materials.js';
import { clamp, lerp } from './noise.js';
import { keepHeatPatch } from './sonic.js';
import { assemble, updateDetail, mergeStatic } from './planeDetail.js';
import * as FK from './flightK.js';
import { SURF } from './worldK.js';
import { detectBike } from './bike.js';
import { buildStations, showStation } from './stations.js';
import { detectBoat, boatVisuals } from './boat.js';
import { driveMode } from './drive.js';
import { bakeCabinLight, keepCabinPatch } from './cabinLight.js';

// The plane's own parts simplified to within LEAN_ERR m (meshoptimizer, meshSimplify.js) once they're assembled (spats,
// fillets, the skin blend) and merged: their detail builds are curves finer than a pixel from the chase camera (a Kestrel
// 79k -> 63k triangles drawn). Not the cockpits (seen from inside, half a metre off), rotors or a car's parts. Only the
// index changes: dents (deform) and the cabin light's bake work on the same vertices. #458
const LEAN_CATS = new Set(['engine', 'gear', 'extra', 'fuselage', 'wing', 'tail']), LEAN_ERR = 0.003;
function leanPart(obj) {
  obj.updateMatrixWorld(true); // (assembled and merged: its spats, doors and fittings with it, planeDetail.js)
  obj.traverse((o) => { if (!o.isMesh || o.isSkinnedMesh || o.userData.crew) return; const g = simplifyGeometry(o.geometry, LEAN_ERR / (o.matrixWorld.getMaxScaleOnAxis() || 1)); if (g !== o.geometry) o.geometry = g; });
}

// spaceRCS: every plane can turn in space (no RCS part needed). rocketHigh: rockets push up to 1 + rocketHigh times harder
// in the thin air above ~10 km (a generous shove towards space). Nothing changes lower down.
export const REALISM = {
  arcade: { id: 'arcade', name: 'Arcade', aeroTorque: 0, assist: 1, liftMult: 1.6, minArea: 12, stallSharp: 0, sideslipKill: 1.6, gearMult: 2.5, crashMult: 2.6, gLimit: Infinity, thrustTorque: 0, propTorque: 0, dragMult: 0.6, autoLevel: 0.9, waveMult: 0.45, spaceRCS: 1, rocketHigh: 0.5 },
  pilot: { id: 'pilot', name: 'Pilot', aeroTorque: 0.55, assist: 0.45, liftMult: 1.15, minArea: 0, stallSharp: 0.5, sideslipKill: 0.25, gearMult: 1.5, crashMult: 1.6, gLimit: 16, thrustTorque: 0.4, propTorque: 0, dragMult: 0.85, autoLevel: 0.15, waveMult: 0.75 },
  sim: { id: 'sim', name: 'Simulator', aeroTorque: 1, assist: 0, liftMult: 1, minArea: 0, stallSharp: 1, sideslipKill: 0, gearMult: 1, crashMult: 1, gLimit: 10, thrustTorque: 1, propTorque: 1, dragMult: 1, autoLevel: 0, waveMult: 1 },
};

const G = 9.81;
// ---- the atmosphere, from the runway to space ----
// Air density (kg/m³): the old exponential (a near-perfect fit to the ISA troposphere) up to 11 km, then the
// US Standard Atmosphere 1976, interpolated log-linearly: 1/14 of sea level at 20 km, 1/1000 at 48 km, ~0 above 100 km.
const RHO_UP = [[11000, 1.225 * Math.exp(-11000 / 9000)], [20000, 0.08803], [32000, 0.01322], [47000, 0.00143], [51000, 0.00086], [71000, 6.42e-5],
  [86000, 6.96e-6], [100000, 5.6e-7], [120000, 2.22e-8], [150000, 2.08e-9], [200000, 2.54e-10], [300000, 1.92e-11]].map(([h, r]) => [h, Math.log(r)]);
export function airDensity(h) {
  if (!(h > 11000)) return 1.225 * Math.exp(-Math.max(0, h || 0) / 9000);
  const T = RHO_UP; let i = 1; while (i < T.length - 1 && h > T[i][0]) i++;
  const [h0, l0] = T[i - 1], [h1, l1] = T[i];
  return Math.exp(l0 + (l1 - l0) * (h - h0) / (h1 - h0)); // (extrapolates the last layer above 300 km)
}
// ISA air temperature (K): -6.5 °C per km up to the tropopause at 11 km, -56.5 °C to 20 km, warmer in the ozone layer
// (stratopause ~0 °C at 47-51 km), coldest at the mesopause (86 km, -86 °C). The hot, near-empty thermosphere above is left out.
const T_UP = [[11000, 216.65], [20000, 216.65], [32000, 228.65], [47000, 270.65], [51000, 270.65], [71000, 214.65], [86000, 186.95]];
export function airTemp(h) {
  if (!(h > 11000)) return 288.15 - 0.0065 * clamp(h || 0, 0, 11000);
  let i = 1; while (i < T_UP.length && h > T_UP[i][0]) i++;
  if (i >= T_UP.length) return T_UP[T_UP.length - 1][1];
  const [h0, t0] = T_UP[i - 1], [h1, t1] = T_UP[i];
  return t0 + (t1 - t0) * (h - h0) / (h1 - h0);
}
// speed of sound (m/s): 340 at sea level, 295 above 11 km
export const speedOfSound = (h) => 20.05 * Math.sqrt(airTemp(h));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
// ---------------- Debris ----------------
export class Debris {
  constructor(objs, x, v, wW, mass, hullWorld, opts = {}) {
    this.group = new THREE.Group(); this.group.position.copy(x);
    this.group.name = 'F.ac.root'; /* (the owner name of the New layer that draws the pieces, src/gfx/layers/vehicle.js: the renderer tools match by it) */
    for (const o of objs) { o.updateMatrixWorld(true); const m = o.matrixWorld.clone(); this.group.add(o); m.premultiply(new THREE.Matrix4().makeTranslation(-x.x, -x.y, -x.z)); m.decompose(o.position, o.quaternion, o.scale); }
    this.x = x.clone(); this.v = v.clone(); this.wW = wW.clone(); this.q = new THREE.Quaternion();
    this.mass = Math.max(5, mass);
    this.hull = hullWorld.map((p) => p.clone().sub(x));
    let rr = 0.5; for (const p of this.hull) rr = Math.max(rr, p.length()); this.radius = rr;
   
    this.sleep = 0; this.burning = opts.burning || 0; this.smoking = opts.smoking || 0; this.age = 0; this.name = opts.name || '';
  }
  step(dt, env) {
    if (this.sleep > 2) return;
    this.age += dt;
    FK.pieceStep(this, dt, env, env.onDebrisHit && ((p, speed, type) => env.onDebrisHit(this, p, speed, { type })));
    this.group.position.copy(this.x); this.group.quaternion.copy(this.q);
  }
}

// ---------------- Aircraft ----------------
// Tests of physics only (tools/test/node, suites with nodeSuite.headless): skip the purely visual detail, i.e. the
// assembly pass (fillets, pylons, doors, the crew and the cabin light) and its per-frame update (crew posing, gear
// doors, slats). Nothing the simulation reads comes from either. Never on in the game.
export const HEADLESS = { on: false };
export class Aircraft {
  constructor(design, realism = REALISM.pilot) {
    FK.fly(Aircraft); this._f = FK.head(); this._o = 0; /* (its numbers, airspeed, onGround, mass, ...: flightK.js) */ this.design = design; this.R = realism;
    this.root = new THREE.Group();
    this.parts = [];
    this.events = [];
    this.flaps = 0; this.trim = 0; this.gearDown = true; this.gearT = 1; this.smokeOn = false; this.brake = 0;
    this.ctl = { pitch: 0, roll: 0, yaw: 0, throttle: 0, rev: 0, hand: 0 }; // rev/hand: a car's brake-then-reverse pedal and handbrake
    this.x = new THREE.Vector3(); this.v = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.w = new THREE.Vector3();
    this.wW = new THREE.Vector3();
    this.stats = { maxSpeed: 0, maxAlt: 0, maxG: 1, time: 0, airTime: 0, landings: 0, bestLanding: null, partsLost: 0, distance: 0 };
    // (crash diagnostics for analytics, main.js flight_end / part_lost: diag below)
    // this.cause is set just before a hit, a scrape, a hard landing, an over-G or a wall/tree/bird blow damages a part, so a
    // part that breaks off says why (the 'debris' event carries it)
    this.cause = null;
    this.g = 1;
    this.landingLight = null;
    const m = new THREE.Matrix4();
    design.parts.forEach((p, i) => {
      const d = PARTS[p.id]; if (!d) return;
      const info = partInfo(p.id);
      const obj = d.build(p.color, { detail: 2 });
      partMatrix(p, m); m.decompose(obj.position, obj.quaternion, obj.scale);
      obj.traverse((o) => { if (o.isMesh) { o.castShadow = !o.material.transparent && !o.userData.noShadow; o.receiveShadow = !o.material.transparent; } }); // (noShadow: a part's own say, e.g. the landing light's reflector inside its can)
      this.root.add(obj);
      // m may carry scale (resized bodies): keep a pure rotation and the scaled bbox size for inertia/drag
      const rot = new THREE.Matrix4().makeRotationFromQuaternion(obj.quaternion), size = info.size.clone().multiply(new THREE.Vector3(...partScale(p)));
      const part = new FK.Part({ i, p, d, obj, m: m.clone(), rot, size, alive: true, hp: partHp(p), dmg: 0, mass: partMass(p), info, scorched: false,
        center: info.centroid.clone().applyMatrix4(m), surfaces: [], engine: null, gear: null, hull: [], dragA: null, name: d.name });
      const ctrlObjs = obj.userData.controls || (obj.children[0]?.userData?.controls) || [];
      for (const s0 of info.surfaces) {
        const s = scaleSurface(s0, partScale(p));
        const sv = new FK.Surf({ pos: new THREE.Vector3(...s.pos).applyMatrix4(m), n: new THREE.Vector3(...s.n).transformDirection(m), f: new THREE.Vector3(...s.f).transformDirection(m),
          s: new THREE.Vector3(...s.s).transformDirection(m), area: s.area, ar: s.ar, role: s.role, chord: s.chord, cl0: (d.wing?.camber || 0) * 9,
          ctrlObj: null, part });
        sv.isDelta = (d.wing?.ar || 9) < 2.6;
        part.surfaces.push(sv);
      }
      ctrlObjs.forEach((c) => { if (part.surfaces[c.strip]) part.surfaces[c.strip].ctrlObj = c.obj; });
      if (d.engine) {
        const e = d.engine, ts = thrustScale(p) * partPower(p);
        part.engine = new FK.Engine({ ...e, thrust: e.thrust * ts, ab: e.ab ? e.ab * ts : 0, pos: info.center.clone().applyMatrix4(m), dir: new THREE.Vector3(0, e.type === 'rotor' ? 1 : 0, e.type === 'rotor' ? 0 : -1).transformDirection(m), spool: 0, rpm: 0, thrustNow: 0,
          burn: partBurn(p), burning: false, prop: obj.userData.prop, fan: obj.userData.fan, flame: obj.userData.flame, flameCore: obj.userData.flameCore, spinDir: p.mirror ? -1 : 1, angle: 0, smokeT: 0 });
      }
      if (d.gear) {
        const gi = d.gear, ls = linScale(p); // ls: resized gear (wheel/strut sizes are in metres, the mesh is in part-local units)
        const wheels = [];
        if (gi.float) for (const dz of [-gi.flen * 0.32, gi.flen * 0.32, 0]) wheels.push(new FK.Wheel({ top: new THREE.Vector3(0, 0, dz).applyMatrix4(m), dir: new THREE.Vector3(0, -1, 0).transformDirection(m), len: (gi.clen ?? 1.0) * ls, r: (gi.cr ?? 0.3) * ls, ls, steer: false, brake: false, float: true }));
        else wheels.push(new FK.Wheel({ top: new THREE.Vector3(0, 0, 0).applyMatrix4(m), dir: new THREE.Vector3(0, -1, 0).transformDirection(m), len: gi.len * ls, r: gi.r * ls, ls, steer: gi.steer, brake: gi.brake, drive: !!gi.drive, ...(gi.grip ? { grip: gi.grip } : {}) }));
        part.gear = { ...gi, wheels, strut: obj.userData.strut, wheelObj: obj.userData.wheels };
      }
      if (d.smoke) part.smoke = { pos: new THREE.Vector3(0, 0, info.box.max.z).applyMatrix4(m), color: new THREE.Color(p.color) };
      if (d.light) {
        part.light = { type: d.light, pos: info.center.clone().applyMatrix4(m), bulb: obj.userData.bulb };
        if (d.light === 'nav' && part.light.bulb) {
          const x = part.light.pos.x; part.light.color = x < -0.5 ? 0xff2020 : x > 0.5 ? 0x20ff40 : 0xffffff;
          part.light.bulb.material.color.setHex(part.light.color).multiplyScalar(6);
        }
        if (d.light === 'landing' && !this.landingLight) {
          const sl = new THREE.SpotLight(0xfff2dd, 0, 450, 0.35, 0.5, 1.2); sl.position.copy(part.light.pos);
          const tgt = new THREE.Object3D(); tgt.position.copy(part.light.pos).add(new THREE.Vector3(0, -0.25, -1).transformDirection(m)); this.root.add(tgt); sl.target = tgt;
          this.root.add(sl); this.landingLight = sl; part.light.spot = sl;
        }
      }
      if (d.eye) part.eye = new THREE.Vector3(...d.eye).applyMatrix4(m);
      // hull points (excluding gear: wheels handle that)
      if (!d.gear) for (const h of info.hull) part.hull.push(h.clone().applyMatrix4(m));
      // body drag areas
      const sz = size;
      if (!d.wing) {
        const cd = d.cat === 'gear' ? [0.6, 0.6, 0.7] : d.cat === 'fuselage' || d.cat === 'cockpit' ? [0.5, 0.6, 0.06] : [0.5, 0.5, 0.18];
        const ax = sz.y * sz.z * 0.75, ay = sz.x * sz.z * 0.75, az = sz.x * sz.y * 0.785 * (d.frontal ?? 1); // frontal: the share of the box's front a part really shows the air (an open inlet swallows the rest)
        // rotate area box into body frame roughly (use abs of rotation matrix)
        const e = rot.elements;
        const A = [ax * cd[0], ay * cd[1], az * cd[2]];
        part.dragA = new THREE.Vector3(
          Math.abs(e[0]) * A[0] + Math.abs(e[4]) * A[1] + Math.abs(e[8]) * A[2],
          Math.abs(e[1]) * A[0] + Math.abs(e[5]) * A[1] + Math.abs(e[9]) * A[2],
          Math.abs(e[2]) * A[0] + Math.abs(e[6]) * A[1] + Math.abs(e[10]) * A[2]);
      }
      this.parts.push(part);
    });
    if (!HEADLESS.on) { const objs = []; for (const p of this.parts) objs[p.i] = p.obj; assemble(design, objs, this.root); try { this.cabin = bakeCabinLight(objs, this.root); } catch (e) { console.warn('cabinLight', e); } mergeStatic(objs, this.root); for (const p of this.parts) if (LEAN_CATS.has(p.d.cat)) leanPart(p.obj); } // fillets, pylons, doors, skin furniture (visual only); light into the cockpits and cabins only through their glass (cabinLight.js: baked on the same meshes as the hangar's copy, so its saved bake applies, no second bake); then one mesh per material per part (the cabin light's values merge with them)
    this.hasEngine = this.parts.some((p) => p.engine);
    this.hasRetract = this.parts.some((p) => p.gear?.retract);
    this.hasSmoke = this.parts.some((p) => p.smoke);
    this.hasAB = this.parts.some((p) => p.engine?.ab);
    this.isHeli = this.parts.some((p) => p.engine?.type === 'rotor');
    this.isCar = this.parts.some((p) => p.engine?.type === 'drive') || onRoadWheels(design); // (car/bike wheels and no wings: a land vehicle whatever drives it, design.js)
    this.motorCount = this.parts.filter((p) => p.engine?.type === 'drive').length;
    // Rockets (any build with a rocket body) steer like rockets: see rocketControls(). A mixed build (rocket body + main
    // wings) blends between the rocket and plane schemes by rocketK (1 = rocket); a pure rocket is always 1.
    this.isRocket = isRocketDesign(design) && !this.isHeli && !this.isCar;
    this.rocketPure = this.isRocket && !this.parts.some((p) => p.d.cat === 'wing');
    this.rocketK = this.rocketPure ? 1 : 0; this.viewQ = null; // viewQ: the camera's world rotation (main.js)
    this.hasRCS = this.parts.some((p) => p.d.rcs || p.engine?.type === 'rocket'); // little gas jets (or the rockets' own) turn you in space
    this.rho = airDensity(0); this.airFx = 1;
    FK.join(this); this.updateMass(true);
    this.initialMass = this.mass;
    this.wheelbase = 2.5; this.cornerG = 6; this.rollG = 8; this.steerGeometry();
    { const b = this.isCar && detectBike(this); this.bike = b ? new FK.Bike(this, b) : null; } this.isBike = !!this.bike; // two in-line wheels on the centreline (bike.js): its rider balances it
    { const b = detectBoat(this); if (b) b.cols = b.cols.map((c) => new FK.Col({ ...c, wl: null })); this.boat = b ? new FK.Boat(this, b) : null; } this.isBoat = !!this.boat; // a boat hull (boat.js): it floats
    this.D = this.isCar && !this.isBike ? driveMode(realism) : null; // a car's driving mode (drive.js): Easy, Racer or Pro
    let r = 1; for (const p of this.parts) for (const h of p.hull) r = Math.max(r, h.distanceTo(this.com)); for (const p of this.parts) if (p.gear) r = Math.max(r, p.gear.wheels[0].top.distanceTo(this.com) + p.gear.wheels[0].len + 0.5);
    this.radius = r; FK.join(this); // (with its bike's or boat's numbers, and the wheels' steering)
  }

  alive() { return this.parts.filter((p) => p.alive); }

  // mass, balance (com) and what each control surface steers, for the parts still on
  updateMass(initial = false) { FK.balance(this, initial); }
  get I() { return FK.inertia(this); } // (body frame, about com)
  // wheels on a structure: the surface they stand on (null: none)
  get stuntUp() { return FK.standing(this); }
  get lastAccel() { return FK.lastAccel(this); }
  // signs the physics misbehaved (main.js flight_end)
  get diag() { return FK.diag(this); }

  // Place on ground (or in the air) at world pos with heading (rad, 0 = -Z)
  spawn(env, pos, heading, { air = false, speed = 0, alt = 0, pitch = 0 } = {}) {
    this.q.setFromEuler(new THREE.Euler(pitch, heading, 0, 'YXZ'));
    this.w.set(0, 0, 0); this.wW.set(0, 0, 0);
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.q);
    this.v.copy(fwd).multiplyScalar(speed);
    if (air) { this.x.set(pos.x, alt, pos.z); this.gearDown = !this.hasRetract; this.gearT = this.gearDown ? 1 : 0; }
    else {
      let minY = Infinity;
      const pts = [];
      for (const p of this.parts) { for (const h of p.hull) pts.push(h); if (p.gear) for (const w of p.gear.wheels) pts.push(w.top.clone().addScaledVector(w.dir, w.len + w.r)); }
      for (const pt of pts) minY = Math.min(minY, pt.clone().sub(this.com).applyQuaternion(this.q).y);
      let gh = env.groundAt(pos.x, pos.z).h;
      const deck = env.surfRay?.(new THREE.Vector3(pos.x, gh + 40, pos.z), new THREE.Vector3(0, -1, 0), 40); if (deck) gh = gh + 40 - deck.t; // (on a built deck or ramp: on top of it)
      this.x.set(pos.x, gh - minY + 0.03, pos.z);
      this.gearDown = true; this.gearT = 1;
      if (this.isBoat) FK.settle(this, env); // afloat at its waterline (on land it stays where it was put)
    }
    this.syncVisual();
  }

  syncVisual() {
    this.root.quaternion.copy(this.q);
    this.root.position.copy(this.com).multiplyScalar(-1).applyQuaternion(this.q).add(this.x);
  }
  worldPoint(bodyPt, out = new THREE.Vector3()) { return out.copy(bodyPt).sub(this.com).applyQuaternion(this.q).add(this.x); }

  emit(type, data) { this.events.push({ type, ...data }); }

  setControls(c) { Object.assign(this.ctl, c); }
  toggleGear() { if (!this.hasRetract) return; if (this.onGround && this.gearDown) { this.emit('msg', { text: 'Can’t raise gear on the ground!' }); return; } this.gearDown = !this.gearDown; this.emit('gear', { down: this.gearDown }); }
  cycleFlaps() { this.flaps = (this.flaps + 1) % 4; this.emit('msg', { text: ['Flaps up', 'Flaps 10°', 'Flaps 20°', 'Flaps full'][this.flaps] }); }

  step(dtFrame, env) {
    if (this.dead) return;
    if (this.isCar) { // buildings nearby; down in a tunnel, under them, the tunnel's walls instead (#228)
      const R = this.radius + this.v.length() * dtFrame + 2, under = this.x.y < env.maxGround(this.x.x, this.x.z) - 3;
      this.walls = under ? (env.tunnelWalls ? env.tunnelWalls(this.x.x, this.x.z, R, this.walls || []) : null) : env.walls ? env.walls(this.x.x, this.x.z, R, this.walls || []) : null;
    }
    this.happened(FK.step(this, dtFrame, env, this.walls)); this.stats.time += dtFrame;
    this.updateVisuals(dtFrame, env);
  }

  // ---- car ----
  // Steering angle (rad, + = left) of the reference front wheel; steerAngle(w) gives one wheel its own angle.
  steerAngle(w = null) { return FK.steerAngle(this, w); }
  // Where the car turns about: the middle of the fixed (unsteered) wheels, or of all of them for 4-wheel steer.
  steerGeometry() {
    if (!this.isCar) return;
    const ws = []; for (const p of this.parts) if (p.gear && !p.gear.float) ws.push(...p.gear.wheels);
    const fixed = ws.filter((w) => !w.steer), base = fixed.length ? fixed : ws;
    if (!ws.length) return;
    const zp = base.reduce((a, w) => a + w.top.z, 0) / base.length, xc = ws.reduce((a, w) => a + w.top.x, 0) / ws.length;
    let L = 0; for (const w of ws) if (w.steer) { w.square = true; w.L = zp - w.top.z; w.xo = w.top.x - xc; L = Math.max(L, Math.abs(w.L)); }
    if (L < 0.3) for (const w of ws) w.square = false; // one axle only: nothing to turn about, plain steering
    this.wheelbase = Math.max(0.6, L);
    // how hard it can corner before it tips: ~3/4 of the static rollover limit (half the track over the CoM height), so a
    // low buggy corners at 0.8 g and a tall monster truck at about half that
    const half = ws.reduce((a, w) => a + Math.abs(w.top.x - xc), 0) / ws.length;
    const h = this.com.y - ws.reduce((a, w) => a + w.top.y - w.len - w.r, 0) / ws.length;
    this.cornerG = clamp(0.75 * G * half / Math.max(0.3, h), 3, 8);
    this.rollG = G * half / Math.max(0.3, h); // the static rollover limit (m/s²), unclamped: drive.js modes steer below it
  }
  // The air's forces on the airframe at a state the caller sets up (the wind tunnel): air velocity in the body frame, altitude
  // (air density and speed of sound), flap notch (0-3), the controls and trim as they are; the very sums a step flies by.
  // Added to F and Taero (body frame, about com); probe: an array that gets one entry per lifting strip.
  aeroAt(vAirB, alt, flaps, F, Taero, probe = null) { return FK.aeroAt(this, vAirB, alt, flaps, F, Taero, probe); }
  substep(dt, env) { this.happened(FK.substep(this, dt, env)); } // (one small step alone: tests)
  // the vehicle's box, body frame: every hull point and wheel of the parts still on
  bodyBox() {
    const lo = new THREE.Vector3(Infinity, Infinity, Infinity), hi = lo.clone().negate(), _p = new THREE.Vector3(), _v = new THREE.Vector3();
    for (const p of this.parts) {
      if (!p.alive) continue;
      for (const h of p.hull) { lo.min(h); hi.max(h); }
      if (p.gear) for (const w of p.gear.wheels) for (const s of [-1, 1]) { _p.copy(w.top).addScaledVector(w.dir, w.len).add(_v.set(0, s * w.r, s * w.r)); lo.min(_p); hi.max(_p); _p.copy(w.top); lo.min(_p); hi.max(_p); }
    }
    const pts = []; for (let i = 0; i < 8; i++) pts.push(new THREE.Vector3(i & 1 ? hi.x : lo.x, i & 2 ? hi.y : lo.y, i & 4 ? hi.z : lo.z));
    return { pts, n: this.alive().length, world: pts.map(() => new THREE.Vector3()) };
  }

  // ---- what the physics says happened, in order (kern/flight.h V_*): messages, sounds and sparks (events, main.js plays
  // them), dents, scorch, and the parts that broke off made into debris
  happened(list) {
    const at = (a, i = 0) => new THREE.Vector3(a[i], a[i + 1], a[i + 2]), msg = (text, bad) => this.emit('msg', bad ? { text, bad } : { text });
    for (const { kind, part, a, off } of list) {
      const p = this.parts[part];
      switch (kind) {
        case 'touch': this.emit('touch', { pos: at(a), speed: a[3], water: !!a[4], float: !!a[5] }); break;
        case 'spray': this.emit('spray', { pos: at(a), speed: a[3] }); break;
        case 'skid': case 'dust': case 'scrape': case 'impact': this.emit(kind, { pos: at(a), speed: a[3], surf: SURF[a[4]] }); break;
        case 'landing': this.stats.landings++; if (this.stats.bestLanding === null || a[0] < this.stats.bestLanding) this.stats.bestLanding = a[0]; this.emit('landing', { vs: a[0], onWheels: true }); break;
        case 'wall': { const e = this.walls[a[0]].e; if (e) this.wallT.set(e, a[8]); this.emit('wall', { e, pos: at(a, 1), speed: a[4], n: at(a, 5) }); break; }
        case 'collapse': msg(`Hard landing! ${p.name} collapsed`, true); break;
        case 'ignition': msg('Rocket ignition!'); this.emit('rocket', {}); break;
        case 'burnout': msg('Rocket burnt out'); break;
        case 'flameout': msg('Flameout! The air is too thin for jet engines', true); break;
        case 'strain': msg(`${p.name} is straining! Ease off!`, true); this.emit('strain', { part: p.i }); break;
        case 'overg': msg(`Over-G! ${p.name} snapped!`, true); break;
        case 'deform': this.root.updateMatrixWorld(true); this.deform(p, at(a).applyMatrix4(this.root.matrixWorld), at(a, 3).transformDirection(this.root.matrixWorld), a[6]); break;
        case 'scorch': this.scorch(p); break;
        case 'detach': this.detach(off, FK.WHY[a[0]], a); break;
        case 'wreck': this.emit('wreck', { pos: at(a), speed: a[3] }); this.onBreak?.(0); break;
        case 'upright': msg('Back on your wheels!'); break;
        case 'afloat': msg('Back the right way up!'); break;
        case 'rocketsteer': msg('Rocket steering: stick points the nose'); break;
        case 'planesteer': msg('Plane steering: stick banks'); break;
      }
    }
  }

  // p: a part; amount: against its hp (past it, it breaks off with all it carries). this.cause: why, if set
  damage(p, amount) { if (p.alive) this.happened(FK.damage(this, this.parts.indexOf(p), amount)); }
  scorch(p) {
    p.obj.traverse((o) => { if (o.isMesh && !o.material.transparent && o.material.color) { const old = o.material; o.userData.unscorched = old; o.material = old.clone(); keepCabinPatch(old, o.material); keepHeatPatch(old, o.material); o.material.color.multiplyScalar(0.45); if (o.material.roughness !== undefined) o.material.roughness = 0.8; if (o.material.clearcoat) o.material.clearcoat = 1e-4; } }); // (not 0: that's another shader, compiled mid-crash)
    if (p.engine) this.emit('msg', { text: `${p.name} damaged!`, bad: true });
  }

  // Fixed as new (on foot, main.js repair): every broken-off part back where it was (the same objects, taken back from
  // their debris wherever it lies), the dents knocked out, the scorch cleaned off, the damage gone. Not once it's a wreck
  // (dead: the flight's over). Returns how many parts came back.
  repair() {
    if (this.dead) return 0;
    let back = 0;
    for (const p of this.parts) {
      if (!p.alive) {
        const o = p.obj; o.parent?.remove(o); p.m.decompose(o.position, o.quaternion, o.scale); this.root.add(o); p.alive = true; back++;
        if (p.gear) for (const w of p.gear.wheels) { w.comp = 0; w.contact = false; }
      }
      p.dmg = 0;
      p.obj.traverse((o) => {
        const u = o.userData.unscorched; if (u) { o.material.dispose(); o.material = u; delete o.userData.unscorched; }
        if (o.isMesh) { for (const A of [o.geometry.attributes.position, o.geometry.attributes.normal]) if (A?.undented) { A.array.set(A.undented); A.needsUpdate = true; delete A.undented; } o.userData.dirtyNormals = false; }
      });
      p.scorched = false;
    }
    this.wrecked = false; this.dented = false; this.wallBox = null; this.root.updateMatrixWorld(true);
    this.updateMass(); this.hasEngine = this.parts.some((p) => p.alive && p.engine); this.hasRCS = this.parts.some((p) => p.alive && (p.d.rcs || p.engine?.type === 'rocket'));
    return back;
  }
  // anything to fix: a part off, damaged or dented
  get damaged() { return !this.dead && (this.parts.some((p) => !p.alive || p.dmg > 0 || p.scorched) || !!this.dented); }

  deform(p, worldPt, dirWorld, amount) {
    if (amount < 0.01) return;
    const inv = new THREE.Matrix4(), lp = new THREE.Vector3(), ld = new THREE.Vector3(), v = new THREE.Vector3();
    const radius = 0.6 + amount * 3;
    // the people aboard (and the controls they hold) never dent: a skinned body can't take a dent in its rest pose, and
    // their geometry is shared by every build of that figure (crew.js geoCache), so the dent would stay on the next
    // flight's driver after a restart
    const crew = new Set((p.obj.userData.crew || []).map((r) => r.root));
    const walk = (o, f) => { if (crew.has(o)) return; f(o); for (const c of o.children) walk(c, f); };
    walk(p.obj, (o) => {
      if (!o.isMesh || o.userData.isDisc || o.isSkinnedMesh) return;
      o.updateMatrixWorld(true);
      inv.copy(o.matrixWorld).invert();
      lp.copy(worldPt).applyMatrix4(inv);
      ld.copy(dirWorld).transformDirection(inv);
      const pos = o.geometry.attributes.position;
      for (const A of [pos, o.geometry.attributes.normal]) if (A && !A.undented) A.undented = A.array.slice(); // (as built, for repair: kept on the attribute itself, which meshes and geometries may share: a prop's blades)
      let changed = false;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        const d = v.distanceTo(lp);
        if (d > radius) continue;
        const f = (1 - d / radius) ** 2 * amount;
        v.addScaledVector(ld, f);
        v.x += (Math.random() - 0.5) * f * 0.4; v.y += (Math.random() - 0.5) * f * 0.4; v.z += (Math.random() - 0.5) * f * 0.4;
        pos.setXYZ(i, v.x, v.y, v.z); changed = true;
      }
      if (changed) { pos.needsUpdate = true; o.userData.dirtyNormals = true; }
    });
    this.normalsDirty = true; this.dented = true;
  }

  // i: the part's place in the design; it goes with every part it carries (the core: everything comes apart)
  breakPart(i, why) { const k = this.parts.findIndex((p) => p.i === i); if (k >= 0 && this.parts[k].alive) this.happened(FK.breakOff(this, k, why)); }

  // parts L (indices in this.parts) came off, the vehicle as it was then in a (kern/flight.h detach): their meshes go to a
  // piece of debris
  detach(L, why, a) {
    const objs = [], hull = [], X = new THREE.Vector3(a[3], a[4], a[5]), Q = new THREE.Quaternion(a[6], a[7], a[8], a[9]), V = new THREE.Vector3(a[10], a[11], a[12]), W = new THREE.Vector3(a[13], a[14], a[15]), com = new THREE.Vector3(a[16], a[17], a[18]);
    const world = (b) => b.clone().sub(com).applyQuaternion(Q).add(X); let mass = 0; const c = new THREE.Vector3(); let burning = 0; const names = [];
    for (const k of L) {
      const p = this.parts[k]; this.stats.partsLost++;
      objs.push(p.obj); mass += p.mass; c.addScaledVector(world(p.center), p.mass); names.push(p.name);
      for (const h of p.hull) hull.push(world(h));
      if (p.gear) for (const w of p.gear.wheels) hull.push(world(w.top.clone().add(new THREE.Vector3(0, -(w.len + w.r), 0))), world(w.top));
      if (p.engine && (p.engine.spoolT > 0.2 || why === 'wreck')) burning = Math.max(burning, p.engine.type === 'jet' || p.engine.type === 'rocket' ? 1 : 0.6);
      if (p.light?.spot) { p.light.spot.intensity = 0; }
    }
    c.divideScalar(mass);
    if (!hull.length) hull.push(c.clone());
    const v = W.clone().cross(c.clone().sub(X)).add(V).add(new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 2, (Math.random() - 0.5) * 3));
    const wW = W.clone().add(new THREE.Vector3((Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4));
    this.root.quaternion.copy(Q); this.root.position.copy(com).negate().applyQuaternion(Q).add(X); this.root.updateMatrixWorld(true); // (the vehicle where it was: Debris keeps its meshes' world places)
    const deb = new Debris(objs, c, v, wW, mass, hull, { burning: why === 'wreck' && burning ? burning : burning * 0.5, smoking: 1, name: names[0] });
    syncBatch(this.batch, true); // its meshes left the plane: they draw themselves again (now, even if the plane is gone)
    const how = FK.CAUSE[a[19]], cause = !how ? this.cause && { ...this.cause } : how === 'overload' ? { why: how, g: a[20] } : how === 'scrape' ? { why: how, impact: a[20] } : { why: how, impact: a[20], [how === 'hit' ? 'thr' : 'limit']: a[21], surf: SURF[a[22]], stunt: !!a[23] };
    this.emit('debris', { debris: deb, why, names, ids: L.map((k) => this.parts[k].p.id), pos: c.clone(), speed: v.length(), cause });
    if (why !== 'wreck') { this.emit('msg', { text: `${names[0]} ${why === 'gear' ? 'snapped off' : 'broke off'}!`, bad: true }); this.onBreak?.(this.parts[L[0]].i); } // (onBreak: the other players told, net.js)
    this.hasEngine = this.parts.some((p) => p.alive && p.engine);
  }

  updateVisuals(dt, env) {
    if (this.dead) return;
    this.syncVisual();
    // Mach number and skin temperature (also runs for remote planes, which skip substep).
    // Air hitting the skin is squeezed and heats it towards T_amb * (1 + 0.2 M²); the skin warms and cools with a lag.
    const tAmb = airTemp(this.x.y);
    this.mach = (this.airspeed || 0) / speedOfSound(this.x.y);
    if (!Number.isFinite(this.mach)) this.mach = 0;
    this.stats.maxMach = Math.max(this.stats.maxMach || 0, this.mach);
    // ...but only where there is air to squeeze: full heating below ~42 km, fading out towards space (re-entry glows at 40-60 km)
    const rho = airDensity(this.x.y), heatK = Math.min(1, Math.sqrt(rho / 0.003));
    this.rho = rho; this.airFx = smooth(1e-5, 5e-4, rho); // (sonic.js: no booms, vapour or plasma in a vacuum)
    const tSkin = tAmb * (1 + 0.2 * this.mach * this.mach * heatK);
    if (!(this.skinK > 0)) this.skinK = tAmb;
    this.skinK += (tSkin - this.skinK) * (1 - Math.exp(-dt / (tSkin > this.skinK ? 6 : 12)));
    this.skinC = this.skinK - 273.15;
    const spd = this.v.length(); this.stats.maxSpeed = Math.max(this.stats.maxSpeed, spd);
    this.stats.maxAlt = Math.max(this.stats.maxAlt, this.x.y - (env.groundHeightAtSpawn || 0));
    if (!this.onGround) { this.stats.airTime += dt; this.airTimeNow += dt; }
    this.stats.maxG = Math.max(this.stats.maxG, Math.abs(this.g));
    this.stats.distance += spd * dt;
    // gear retraction
    const tgt = this.gearDown ? 1 : 0;
    this.gearT += clamp(tgt - this.gearT, -dt / 3, dt / 3);
    for (const p of this.parts) {
      if (!p.alive) continue;
      for (const s of p.surfaces) if (s.ctrlObj) s.ctrlObj.rotation.x = lerp(s.ctrlObj.rotation.x, s.delta, Math.min(1, dt * 12));
      const e = p.engine;
      if (e) {
        if (e.prop) {
          const rps = e.type === 'prop' ? (e.rpm / 60) : e.type === 'rotor' ? e.rpm / 300 * (e.spoolT || 0) : e.type === 'tailrotor' ? e.rpm / 60 * (e.spoolT || 0) : 0;
          e.angle += rps * Math.PI * 2 * dt * e.spinDir * (e.sound === 'electric' ? 0.3 : 1);
          e.prop.userData.spinner.rotation.z = e.angle;
          const fast = e.type === 'rotor' || e.type === 'tailrotor' ? clamp((e.spoolT || 0) * 1.2 - 0.2, 0, 1) : clamp((e.rpm - 500) / 1200, 0, 1);
          e.prop.userData.disc.material.opacity = 0;
          e.prop.userData.spinner.visible = true;
          if (!e.discMat) { e.discMat = e.prop.userData.disc.material.clone(); e.prop.userData.disc.material = e.discMat; }
          e.discMat.opacity = fast * 0.14;
          e.prop.userData.spinner.children.forEach((c) => (c.visible = fast < 0.85 || Math.random() < 0.3));
        }
        if (e.fan) e.fan.rotation.z += (e.spoolT * 40 + 0.5) * dt;
        if (e.flame) {
          const on = e.type === 'rocket' ? (e.burning ? 1 : 0) : e.abOn ? 1 : 0;
          const flick = 0.85 + Math.random() * 0.3;
          e.flame.material.opacity = lerp(e.flame.material.opacity, on * 0.75 * flick, Math.min(1, dt * 10));
          e.flameCore.material.opacity = lerp(e.flameCore.material.opacity, on * 0.9 * flick, Math.min(1, dt * 10));
          e.flame.scale.set(1, 0.8 + on * 0.3 * flick, 1);
          e.flame.visible = e.flame.material.opacity > 0.02; e.flameCore.visible = e.flame.visible;
        }
      }
      if (p.gear) {
        if (p.gear.retract && p.gear.strut) this.animateRetract(p);
        const w = p.gear.wheels[0];
        if (p.gear.wheelObj && !w.float) {
          p.gear.wheelObj.position.y = (-w.len + w.comp) / w.ls;
          p.gear.wheelObj.children.forEach((c) => { if (!p.d.gear.wheels) c.rotation.x = -(w.spin || 0); });
          if (w.steer) p.gear.wheelObj.rotation.y = this.steerAngle(w) * (p.p.mirror ? -1 : 1); // (a mirrored part's local frame is flipped)
        }
      }
      if (p.light?.bulb && p.light.type === 'nav') {
        const strobe = p.light.color === 0xffffff;
        const on = strobe ? (this.time % 1.2) < 0.08 : true;
        p.light.bulb.visible = on;
      }
    }
    if (this.landingLight) this.landingLight.intensity = env.night ? 4000 : 0;
    if (!HEADLESS.on) updateDetail(this, dt); // gear doors, slats, spoilers
    if (this.isBoat) boatVisuals(this);
    if (this.normalsDirty) {
      this.normalsDirty = false;
      this.root.traverse((o) => { if (o.isMesh && o.userData.dirtyNormals) { o.geometry.computeVertexNormals(); o.userData.dirtyNormals = false; } });
    }
    // draw-call batching (acBatch.js): built on the first visual frame (after SonicFX's heat copies), then kept in sync
    if (this.batchOff !== true) {
      try {
        if (!this.batch) { try { this.interiorStats = prepInterior(this); } catch (err) { console.warn('interiorDraws', err); } this._insideView = undefined; this.batch = batchAircraft(this); } // (interior: fewer draws, its shadows only from the cockpit; interiorDraws.js)
        else syncBatch(this.batch);
      }
      catch (err) { console.warn('acBatch', err); unbatchAircraft(this.batch); this.batch = null; this.batchOff = true; }
    }
  }

  // The interior's shadows (interiorDraws.js) only while the camera is in the cockpit: from outside they fall behind the
  // glass and the skin. Called every frame; does something only when the view changes.
  setInsideView(on) {
    if (on === this._insideView) return; this._insideView = on;
    this.root.traverse((o) => { if (o.userData.innerShadow) o.castShadow = on; });
  }

  // Retractable gear folds into the body: main legs swing inwards (towards the centreline), nose/centre legs
  // forwards, and everything above the attachment point is clipped so nothing pokes through the wing.
  animateRetract(p) {
    const g = p.gear, up = 1 - this.gearT;
    if (!g.clip) {
      g.clip = new THREE.Plane();
      g.strut.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.clippingPlanes = [g.clip]; o.material.clipShadows = true; } });
      const xw = p.p.pos[0], centre = Math.abs(xw) < 0.35 || p.d.gear.steer;
      g.fold = centre ? { axis: 'x', sign: p.d.gear.steer ? 1 : -1 } : { axis: 'z', sign: -Math.sign(xw) * (p.p.mirror ? -1 : 1) };
    }
    g.strut.rotation.x = g.strut.rotation.z = 0;
    g.strut.rotation[g.fold.axis] = up * (Math.PI / 2) * g.fold.sign;
    g.strut.visible = this.gearT > 0.02;
    // clip plane at the skin: keep only what hangs below the attachment point (in world space)
    p.obj.updateMatrixWorld();
    const n = new THREE.Vector3(0, -1, 0).transformDirection(p.obj.matrixWorld), o = new THREE.Vector3(0, -0.03, 0).applyMatrix4(p.obj.matrixWorld);
    g.clip.setFromNormalAndCoplanarPoint(n, o);
    if (this.gearT > 0.999) g.clip.constant = 1e6; // fully down: no clipping
  }
  // Cockpit views (stations.js): one per seat, built from the assembled meshes the first time they are asked for.
  get stations() { return this._stations || (this._stations = buildStations(this)); }
  // first person at station st (null = outside): that seat's figure loses its head and torso, the rest stays
  setCockpitView(st) { if (this._stations || st) showStation(this.stations, st || null); }
  // things the camera / audio / HUD want
  get forward() { return new THREE.Vector3(0, 0, -1).applyQuaternion(this.q); }
  get up() { return new THREE.Vector3(0, 1, 0).applyQuaternion(this.q); }
  eyePoint() { const st = this.stations.find((s) => !s.part || s.part.alive) || this.stations[0]; return st ? st.eye.clone() : this.com.clone(); }
}
