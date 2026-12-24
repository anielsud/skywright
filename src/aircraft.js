// Runtime aircraft: what a vehicle is built from, what is seen of it and what happens to it. Its physics (the flight model,
// ground contact, buildings, damage and break-up: planes, helicopters, rockets, cars, bikes, boats) is compiled code,
// kern/flight.h, stepped through flightK.js: once a frame, and the events it hands back are played out here (happened()).
import * as THREE from 'three';
import { PARTS, partInfo } from './parts.js';
import { partMatrix, partScale, partMass, partHp, scaleSurface, thrustScale, linScale, partPower, partBurn, isRocketDesign, onRoadWheels } from './design.js';
import { clamp, lerp } from './noise.js';
import { Built, SOLO } from './built.js';
import { pose } from './aboard.js';
import { heatOf } from './sonic.js';
import * as FK from './flightK.js';
import { SURF } from './worldK.js';
import { detectBike } from './bike.js';
import { buildStations, showStation } from './stations.js';
import { detectBoat } from './boat.js';
import { driveMode } from './drive.js';

// Its outside simplified to within LEAN_ERR m (the detail builds are curves finer than a pixel from the chase camera: a Kestrel 79k -> 63k triangles drawn), but not its cockpits (seen from
// inside, half a metre off), rotors or a car's parts (kern/build/drawn.h). #458
const LEAN_ERR = 0.003;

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
// What came off a vehicle, all in one piece: its physics, and a place in the world (group) its parts lie on; they're still drawn as the vehicle's own (built.js).
export class Debris {
  constructor(built, parts, x, v, wW, mass, hullWorld, opts = {}) {
    this.built = built; this.parts = new Set(parts); this.group = new THREE.Group(); this.group.position.copy(x); this.group.updateMatrixWorld(true); built?.apart(parts, this.group);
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
  // gone from the world, its parts with it
  drop() { this.group.parent?.remove(this.group); this.built?.lost(this.parts); this.parts.clear(); }
}

// ---------------- Aircraft ----------------
// Tests of physics only (tools/test/node, suites with nodeSuite.headless): skip all that is only seen (built.js). Nothing the simulation reads comes from either. Never on in the game.
export const HEADLESS = { on: false };
export class Aircraft {
  constructor(design, realism = REALISM.pilot) {
    FK.fly(Aircraft); this._f = FK.head(); this._o = 0; /* (its numbers, airspeed, onGround, mass, ...: flightK.js) */ this.design = design; this.R = realism;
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
    const m = new THREE.Matrix4();
    design.parts.forEach((p, i) => {
      const d = PARTS[p.id]; if (!d) return;
      const info = partInfo(p.id);
      partMatrix(p, m);
      // m may carry scale (resized bodies): keep a pure rotation and the scaled bbox size for inertia/drag
      const turn = new THREE.Quaternion(); m.decompose(new THREE.Vector3(), turn, new THREE.Vector3()); const rot = new THREE.Matrix4().makeRotationFromQuaternion(turn), size = info.size.clone().multiply(new THREE.Vector3(...partScale(p)));
      const part = new FK.Part({ i, p, d, m: m.clone(), rot, size, alive: true, hp: partHp(p), dmg: 0, mass: partMass(p), info, scorched: false,
        center: info.centroid.clone().applyMatrix4(m), surfaces: [], engine: null, gear: null, hull: [], dragA: null, name: d.name });
      for (const s0 of info.surfaces) {
        const s = scaleSurface(s0, partScale(p));
        const sv = new FK.Surf({ pos: new THREE.Vector3(...s.pos).applyMatrix4(m), n: new THREE.Vector3(...s.n).transformDirection(m), f: new THREE.Vector3(...s.f).transformDirection(m),
          s: new THREE.Vector3(...s.s).transformDirection(m), area: s.area, ar: s.ar, role: s.role, chord: s.chord, cl0: (d.wing?.camber || 0) * 9,
          part });
        sv.isDelta = (d.wing?.ar || 9) < 2.6;
        part.surfaces.push(sv);
      }
      if (d.engine) {
        const e = d.engine, ts = thrustScale(p) * partPower(p);
        part.engine = new FK.Engine({ ...e, thrust: e.thrust * ts, ab: e.ab ? e.ab * ts : 0, pos: info.center.clone().applyMatrix4(m), dir: new THREE.Vector3(0, e.type === 'rotor' ? 1 : 0, e.type === 'rotor' ? 0 : -1).transformDirection(m), spool: 0, rpm: 0, thrustNow: 0,
          burn: partBurn(p), burning: false, spinDir: p.mirror ? -1 : 1, angle: 0, smokeT: 0 });
      }
      if (d.gear) {
        const gi = d.gear, ls = linScale(p); // ls: resized gear (wheel/strut sizes are in metres, the mesh is in part-local units)
        const wheels = [];
        if (gi.float) for (const dz of [-gi.flen * 0.32, gi.flen * 0.32, 0]) wheels.push(new FK.Wheel({ top: new THREE.Vector3(0, 0, dz).applyMatrix4(m), dir: new THREE.Vector3(0, -1, 0).transformDirection(m), len: (gi.clen ?? 1.0) * ls, r: (gi.cr ?? 0.3) * ls, ls, steer: false, brake: false, float: true }));
        else wheels.push(new FK.Wheel({ top: new THREE.Vector3(0, 0, 0).applyMatrix4(m), dir: new THREE.Vector3(0, -1, 0).transformDirection(m), len: gi.len * ls, r: gi.r * ls, ls, steer: gi.steer, brake: gi.brake, drive: !!gi.drive, ...(gi.grip ? { grip: gi.grip } : {}) }));
        part.gear = { ...gi, wheels };
      }
      if (d.smoke) part.smoke = { pos: new THREE.Vector3(0, 0, info.box.max.z).applyMatrix4(m), color: new THREE.Color(p.color) };
      if (d.light) {
        part.light = { type: d.light, pos: info.center.clone().applyMatrix4(m) };
        if (d.light === 'nav') { const x = part.light.pos.x; part.light.color = x < -0.5 ? 0xff2020 : x > 0.5 ? 0x20ff40 : 0xffffff; }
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
    // all that is seen of it: its meshes, its people, the light in its cabins, all that moves on it (built.js)
    this.heat = heatOf(this); this.built = HEADLESS.on ? null : new Built(design, { ac: this, heat: this.heat, err: LEAN_ERR }); this.root = this.built?.root || new THREE.Group();
    if (this.built) for (const p of this.parts) if (p.light?.type === 'nav') for (const q of this.built.of(p.i, SOLO.BULB)) q.mesh.material.color.setHex(p.light.color).multiplyScalar(6);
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
        case 'deform': this.deform(p, at(a), at(a, 3), a[6]); break;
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
    this.built?.scorch(p.i);
    if (p.engine) this.emit('msg', { text: `${p.name} damaged!`, bad: true });
  }

  // Fixed as new (on foot, main.js repair): every broken-off part back where it was (taken back from
  // the debris it's in, wherever that lies), the dents knocked out, the scorch cleaned off, the damage gone. Not once it's a wreck
  // (dead: the flight's over). Returns how many parts came back.
  repair() {
    if (this.dead) return 0;
    let back = 0;
    for (const p of this.parts) {
      if (!p.alive) {
        p.alive = true; back++; p.debris?.parts.delete(p.i); p.debris = null;
        if (p.gear) for (const w of p.gear.wheels) { w.comp = 0; w.contact = false; }
      }
      p.dmg = 0; p.scorched = false; this.built?.mend(p.i);
    }
    this.wrecked = false; this.dented = false; this.wallBox = null; this.root.updateMatrixWorld(true);
    this.updateMass(); this.hasEngine = this.parts.some((p) => p.alive && p.engine); this.hasRCS = this.parts.some((p) => p.alive && (p.d.rcs || p.engine?.type === 'rocket'));
    return back;
  }
  // anything to fix: a part off, damaged or dented
  get damaged() { return !this.dead && (this.parts.some((p) => !p.alive || p.dmg > 0 || p.scorched) || !!this.dented); }

  // a knock on part p at a point of it, that way (both in the vehicle's own space); never on its people or what they hold
  deform(p, at, way, amount) { if (amount < 0.01) return; this.built?.dent(p.i, at, way, amount); this.dented = true; }

  // i: the part's place in the design; it goes with every part it carries (the core: everything comes apart)
  breakPart(i, why) { const k = this.parts.findIndex((p) => p.i === i); if (k >= 0 && this.parts[k].alive) this.happened(FK.breakOff(this, k, why)); }

  // parts L (indices in this.parts) came off, the vehicle as it was then in a (kern/flight.h detach): they lie on a
  // piece of debris from now on
  detach(L, why, a) {
    const hull = [], X = new THREE.Vector3(a[3], a[4], a[5]), Q = new THREE.Quaternion(a[6], a[7], a[8], a[9]), V = new THREE.Vector3(a[10], a[11], a[12]), W = new THREE.Vector3(a[13], a[14], a[15]), com = new THREE.Vector3(a[16], a[17], a[18]);
    const world = (b) => b.clone().sub(com).applyQuaternion(Q).add(X); let mass = 0; const c = new THREE.Vector3(); let burning = 0; const names = [];
    for (const k of L) {
      const p = this.parts[k]; this.stats.partsLost++;
      mass += p.mass; c.addScaledVector(world(p.center), p.mass); names.push(p.name);
      for (const h of p.hull) hull.push(world(h));
      if (p.gear) for (const w of p.gear.wheels) hull.push(world(w.top.clone().add(new THREE.Vector3(0, -(w.len + w.r), 0))), world(w.top));
      if (p.engine && (p.engine.spoolT > 0.2 || why === 'wreck')) burning = Math.max(burning, p.engine.type === 'jet' || p.engine.type === 'rocket' ? 1 : 0.6);
    }
    c.divideScalar(mass);
    if (!hull.length) hull.push(c.clone());
    const v = W.clone().cross(c.clone().sub(X)).add(V).add(new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 2, (Math.random() - 0.5) * 3));
    const wW = W.clone().add(new THREE.Vector3((Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4));
    this.root.quaternion.copy(Q); this.root.position.copy(com).negate().applyQuaternion(Q).add(X); this.root.updateMatrixWorld(true); // (the vehicle where it was: its parts keep their places in the world)
    const deb = new Debris(this.built, L.map((k) => this.parts[k].i), c, v, wW, mass, hull, { burning: why === 'wreck' && burning ? burning : burning * 0.5, smoking: 1, name: names[0] });
    for (const k of L) this.parts[k].debris = deb;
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
    const B = this.built; if (!B) return;
    for (const p of this.parts) {
      if (!p.alive) continue; const e = p.engine;
      if (e) for (const q of B.of(p.i, SOLO.FLAME)) {
        const on = e.type === 'rocket' ? (e.burning ? 1 : 0) : e.abOn ? 1 : 0, core = B.of(p.i, SOLO.CORE)[0], m = q.mesh.material;
        const flick = 0.85 + Math.random() * 0.3;
        m.opacity = lerp(m.opacity, on * 0.75 * flick, Math.min(1, dt * 10));
        (q.scale ||= new THREE.Vector3()).set(1, 0.8 + on * 0.3 * flick, 1); q.seen = m.opacity > 0.02;
        if (core) { core.mesh.material.opacity = lerp(core.mesh.material.opacity, on * 0.9 * flick, Math.min(1, dt * 10)); core.seen = q.seen; }
      }
      if (p.light?.type === 'nav') for (const q of B.of(p.i, SOLO.BULB)) q.seen = p.light.color !== 0xffffff || (this.time % 1.2) < 0.08; // (a white one: a strobe)
    }
    B.step(dt); pose(B, this, dt);
  }
  // done with: its numbers in the works given back
  end() { this.built?.end(); }

  // Cockpit views (stations.js): one per seat, built from the assembled meshes the first time they are asked for.
  get stations() { return this._stations || (this._stations = buildStations(this)); }
  // first person at station st (null = outside): that seat's figure loses its head and torso, the rest stays
  setCockpitView(st) { if (this._stations || st) showStation(this.stations, st || null, this.built); }
  // things the camera / audio / HUD want
  get forward() { return new THREE.Vector3(0, 0, -1).applyQuaternion(this.q); }
  get up() { return new THREE.Vector3(0, 1, 0).applyQuaternion(this.q); }
  eyePoint() { const st = this.stations.find((s) => !s.part || s.part.alive) || this.stations[0]; return st ? st.eye.clone() : this.com.clone(); }
}
