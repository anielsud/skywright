// A vehicle in the game, as the page has it: what's seen of it, what's heard and said of it, and what broke off. What it weighs, how it
// flies, drives, rides or floats is compiled code: kern/made.h makes its numbers of the design, kern/flight.h moves them on, once a frame
// (flightK.js), and the events it hands back are played out here (happened()).
import * as THREE from 'three';
import { PARTS, partInfo } from './parts.js';
import { partMatrix } from './design.js';
import { Built, SOLO } from './built.js';
import { pose } from './aboard.js';
import { heatOf } from './sonic.js';
import * as FK from './flightK.js';
import { SURF, noWorld } from './worldK.js';
import { buildStations, showStation } from './stations.js';

// Its outside simplified to within LEAN_ERR m (the detail builds are curves finer than a pixel from the chase camera: a Kestrel 79k -> 63k triangles drawn), but not its cockpits (seen from
// inside, half a metre off), rotors or a car's parts (kern/build/drawn.h). #458
const LEAN_ERR = 0.003;

// how real it is (the numbers: kern/made.h REAL, DRIVE, RIDE)
export const REALISM = { arcade: { id: 'arcade', name: 'Arcade' }, pilot: { id: 'pilot', name: 'Pilot' }, sim: { id: 'sim', name: 'Simulator' } };
// the air at a height: its density (kg/m³), the speed of sound (m/s) (kern/flight.h)
export const airDensity = (h) => noWorld().E.airAt(h, 0), speedOfSound = (h) => noWorld().E.airAt(h, 1);
// ---------------- Debris ----------------
// What came off a vehicle, all in one piece: its physics, and a place in the world (group) its parts lie on; they're still drawn as the vehicle's own (built.js).
export class Debris {
  // hull: its points about its middle, three numbers each; radius: how far they reach
  constructor(built, parts, x, v, wW, mass, hull, radius, { burning = 0, name = '' } = {}) {
    this.built = built; this.parts = new Set(parts); this.group = new THREE.Group(); this.group.position.copy(x); this.group.updateMatrixWorld(true); built?.apart(parts, this.group);
    this.x = x; this.v = v; this.wW = wW; this.q = new THREE.Quaternion(); this.mass = Math.max(5, mass); this.hull = hull; this.radius = radius;
    this.sleep = 0; this.burning = burning; this.smoking = 1; this.age = 0; this.name = name;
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
// Tests of physics only (tools/test/node, suites with nodeSuite.headless): skip all that is only seen (built.js). Nothing the simulation reads comes from it. Never on in the game.
export const HEADLESS = { on: false };
// a part of it: its numbers (flightK.js Part), and what the design says it is. i: which of the design's parts
class Part extends FK.Part {
  constructor(ac, k, i, at) {
    super(ac._b, k); const p = ac.design.parts[i], d = PARTS[p.id], f = ac._b; this.i = i; this.p = p; this.d = d; this.name = d.name; this.debris = null;
    this.surfaces = partInfo(p.id).surfaces.map((s) => Object.assign(new FK.Surf(f, at.s++, s), { part: this })); this.engine = d.engine ? new FK.Engine(f, at.e++, d.engine) : null;
    this.gear = d.gear ? { ...d.gear, wheels: Array.from({ length: d.gear.float ? 3 : 1 }, () => new FK.Wheel(f, at.w++)) } : null;
    if (d.smoke) this.smoke = { pos: new THREE.Vector3(0, 0, this.info.box.max.z).applyMatrix4(this.m), color: new THREE.Color(p.color) };
    if (d.light) { const x = this.info.center.clone().applyMatrix4(this.m).x; this.light = { type: d.light, color: x < -0.5 ? 0xff2020 : x > 0.5 ? 0x20ff40 : 0xffffff }; }
  }
  get info() { return partInfo(this.p.id); }
  get m() { return (this._m ||= partMatrix(this.p)); }
}
export class Aircraft {
  constructor(design, realism = REALISM.pilot) {
    FK.fly(Aircraft); this.design = design; this._R = realism; const rows = FK.make(this, design, realism); // (its numbers, airspeed, onGround, mass, ...: flightK.js)
    this.events = []; this.smokeOn = false; this.ctl = { pitch: 0, roll: 0, yaw: 0, throttle: 0, rev: 0, hand: 0 }; // rev/hand: a car's brake-then-reverse pedal and handbrake
    this.x = new THREE.Vector3(); this.v = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.w = new THREE.Vector3(); this.wW = new THREE.Vector3(); this.viewQ = null; // (viewQ: the camera's turn in the world, main.js)
    const at = { s: 0, e: 0, w: 0 }; this.parts = Array.from(rows, (i, k) => new Part(this, k, i, at)); this.stats = new FK.Stats(this); this.hasSmoke = this.parts.some((p) => p.smoke);
    this.bike = this.isBike ? new FK.Bike(this) : null; this.boat = this.isBoat ? new FK.Boat(this) : null;
    // all that is seen of it: its meshes, its people, the light in its cabins, all that moves on it (built.js)
    this.heat = heatOf(this); this.built = HEADLESS.on ? null : new Built(design, { ac: this, heat: this.heat, err: LEAN_ERR }); this.root = this.built?.root || new THREE.Group();
    if (this.built) for (const p of this.parts) if (p.light?.type === 'nav') for (const q of this.built.of(p.i, SOLO.BULB)) q.colour = new THREE.Color(p.light.color).multiplyScalar(6).toArray();
  }
  get R() { return this._R; }
  set R(r) { this._R = r; FK.real(this, r); }

  alive() { return this.parts.filter((p) => p.alive); }

  // wheels on a structure: the surface they stand on (null: none)
  get stuntUp() { return FK.standing(this); }
  get I() { return FK.inertia(this); }
  get lastAccel() { return FK.lastAccel(this); }
  // signs the physics misbehaved (main.js flight_end)
  get diag() { return FK.diag(this); }

  // Place on ground (or in the air) at world pos with heading (rad, 0 = -Z)
  spawn(env, pos, heading, { air = false, speed = 0, alt = 0, pitch = 0 } = {}) { FK.spawn(this, env, pos.x, pos.z, heading, pitch, air, alt, speed); this.syncVisual(); }
  // resting where it stands (in contact), not dropped onto it
  rest(env) { FK.rest(this, env); this.syncVisual(); }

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
    this.wallsNear(dtFrame, env); this.happened(FK.step(this, dtFrame, env, this.walls)); this.seen(dtFrame);
  }
  // a car's: the buildings it could meet in the next dtFrame; down in a tunnel, under them, the tunnel's walls instead (#228)
  wallsNear(dtFrame, env) {
    if (this.isCar && !this.dead) {
      const R = this.radius + this.v.length() * dtFrame + 2, under = env.under ? env.under(this.x.x, this.x.y, this.x.z) : this.x.y < env.maxGround(this.x.x, this.x.z) - 3;
      this.walls = under ? (env.tunnelWalls ? env.tunnelWalls(this.x.x, this.x.z, R, this.walls || []) : null) : env.walls ? env.walls(this.x.x, this.x.z, R, this.walls || []) : null;
    }
  }

  // Steering angle (rad, + = left) of the reference front wheel; steerAngle(w) gives one wheel its own angle.
  steerAngle(w = null) { return FK.steerAngle(this, w); }
  // The air's forces on the airframe at a state the caller sets up (the wind tunnel): air velocity in the body frame, altitude
  // (air density and speed of sound), flap notch (0-3), the controls and trim as they are; the very sums a step flies by.
  // Added to F and Taero (body frame, about com); probe: an array that gets one entry per lifting strip.
  aeroAt(vAirB, alt, flaps, F, Taero, probe = null) { return FK.aeroAt(this, vAirB, alt, flaps, F, Taero, probe); }
  substep(dt, env) { this.happened(FK.substep(this, dt, env)); } // (one small step alone: tests)
  // the box of each of its parts (hull, and tyres), the vehicle's own space: six numbers a part, its low corner and its high one
  boxes(tyres = true) { return FK.boxes(this, tyres); }
  // the box round all of it, or what's still on
  extent(tyres = true, all = false) {
    const B = this.boxes(tyres), o = new THREE.Box3(), b = new THREE.Box3(); this.parts.forEach((p, k) => { if (all || p.alive) o.union(b.set(b.min.fromArray(B, k * 6), b.max.fromArray(B, k * 6 + 3))); }); return o;
  }

  // ---- what the physics says happened, in order (kern/flight.h V_*): messages, sounds and sparks (events, main.js plays
  // them), dents, scorch, and the parts that broke off made into debris
  happened(list) {
    const at = (a, i = 0) => new THREE.Vector3(a[i], a[i + 1], a[i + 2]), msg = (text, bad) => this.emit('msg', bad ? { text, bad } : { text });
    for (const { kind, part, a, off, hull } of list) {
      const p = this.parts[part];
      switch (kind) {
        case 'touch': this.emit('touch', { pos: at(a), speed: a[3], water: !!a[4], float: !!a[5] }); break;
        case 'spray': this.emit('spray', { pos: at(a), speed: a[3] }); break;
        case 'skid': case 'dust': case 'scrape': case 'impact': this.emit(kind, { pos: at(a), speed: a[3], surf: SURF[a[4]] }); break;
        case 'landing': this.emit('landing', { vs: a[0], onWheels: true }); break;
        case 'wall': { const e = this.walls[a[0]].e; if (e) this.wallT.set(e, a[8]); this.emit('wall', { e, pos: at(a, 1), speed: a[4], n: at(a, 5) }); break; }
        case 'collapse': msg(`Hard landing! ${p.name} collapsed`, true); break;
        case 'ignition': msg('Rocket ignition!'); this.emit('rocket', {}); break;
        case 'burnout': msg('Rocket burnt out'); break;
        case 'flameout': msg('Flameout! The air is too thin for jet engines', true); break;
        case 'strain': msg(`${p.name} is straining! Ease off!`, true); this.emit('strain', { part: p.i }); break;
        case 'overg': msg(`Over-G! ${p.name} snapped!`, true); break;
        case 'deform': this.deform(p, at(a), at(a, 3), a[6]); break;
        case 'scorch': this.scorch(p); break;
        case 'detach': this.detach(off, FK.WHY[a[0]], a, hull); break;
        case 'wreck': this.emit('wreck', { pos: at(a), speed: a[3] }); this.onBreak?.(0); break;
        case 'upright': msg('Back on your wheels!'); break;
        case 'afloat': msg('Back the right way up!'); break;
        case 'rocketsteer': msg('Rocket steering: stick points the nose'); break;
        case 'planesteer': msg('Plane steering: stick banks'); break;
      }
    }
  }

  // p: a part; amount: against its hp (past it, it breaks off with all it carries)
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
    for (const p of this.parts) { if (!p.alive) { p.debris?.parts.delete(p.i); p.debris = null; } this.built?.mend(p.i); }
    this.dented = false; this.root.updateMatrixWorld(true); const back = FK.mend(this);
    return back;
  }
  // anything to fix: a part off, damaged or dented
  get damaged() { return !this.dead && (this.parts.some((p) => !p.alive || p.dmg > 0 || p.scorched) || !!this.dented); }

  // a knock on part p at a point of it, that way (both in the vehicle's own space); never on its people or what they hold
  deform(p, at, way, amount) { if (amount < 0.01) return; this.built?.dent(p.i, at, way, amount); this.dented = true; }

  // i: the part's place in the design; it goes with every part it carries (the core: everything comes apart)
  breakPart(i, why) { const k = this.parts.findIndex((p) => p.i === i); if (k >= 0 && this.parts[k].alive) this.happened(FK.breakOff(this, k, why)); }

  // parts L (indices in this.parts) came off, the vehicle as it was then in a, and how the piece they make flies off (kern/flight.h detach): they lie on that
  // piece of debris from now on. hull: the piece's points
  detach(L, why, a, hull) {
    const at = (i) => new THREE.Vector3(a[i], a[i + 1], a[i + 2]), X = at(3), Q = new THREE.Quaternion(a[6], a[7], a[8], a[9]), com = at(16), names = L.map((k) => this.parts[k].name), c = at(24), v = at(27);
    this.root.quaternion.copy(Q); this.root.position.copy(com).negate().applyQuaternion(Q).add(X); this.root.updateMatrixWorld(true); // (the vehicle where it was: its parts keep their places in the world)
    const deb = new Debris(this.built, L.map((k) => this.parts[k].i), c, v, at(30), a[33], hull, a[37], { burning: a[34], name: names[0] });
    for (const k of L) this.parts[k].debris = deb;
    const how = FK.CAUSE[a[19]], cause = !how ? null : how === 'wall' ? { why: how, impact: a[20], thr: a[21] } : how === 'building' || how === 'tree' ? { why: how, impact: a[20] } : how === 'bird' ? { why: how } : how === 'overload' ? { why: how, g: a[20] } : how === 'scrape' ? { why: how, impact: a[20] } : { why: how, impact: a[20], [how === 'hit' ? 'thr' : 'limit']: a[21], surf: SURF[a[22]], stunt: !!a[23] };
    this.emit('debris', { debris: deb, why, names, ids: L.map((k) => this.parts[k].p.id), pos: c.clone(), speed: v.length(), cause });
    if (why !== 'wreck') { this.emit('msg', { text: `${names[0]} ${why === 'gear' ? 'snapped off' : 'broke off'}!`, bad: true }); this.onBreak?.(this.parts[L[0]].i); } // (onBreak: the other players told, net.js)
  }

  // another player's, a frame on: moved, turned and its controls set by them (remote.js). rocket: its rockets are lit
  mimic(dt, env, rocket) { if (this.dead) return; FK.mimic(this, dt, env, rocket); this.seen(dt); }
  // what shows of the frame just flown
  seen(dt) {
    if (this.dead) return; this.syncVisual(); const B = this.built; if (!B) return;
    for (const p of this.parts) {
      if (!p.alive) continue; const e = p.engine;
      if (e) for (const q of B.of(p.i, SOLO.FLAME)) { q.clear = e.flame; (q.scale ||= new THREE.Vector3()).set(1, 0.8 + 0.3 * e.flare, 1); q.seen = q.clear > 0.02; for (const c of B.of(p.i, SOLO.CORE)) { c.clear = e.core; c.seen = q.seen; } }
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
