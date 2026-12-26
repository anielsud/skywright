// The flight's cameras, as the page has them: which view, which seat (stations.js), and which way it's been turned (kern/controls.h Look). Which comes next, and what is told to the eye of it: kern/step.h Perch, on whose numbers
// this stands; where the eye is and which way it looks: kern/cameras.h.
import * as THREE from 'three';
import { WorldK, noWorld } from './worldK.js';
import { putIn } from './kernMod.js';
import { blockAt } from './flightK.js';

export const CAM_MODES = ['chase', 'cockpit', 'orbit', 'tower', 'flyby'];
const OUT = 16, LIVE = 1, FLY = 2, WALKING = 32, MODE = 0, WISH = 4, ROOM = 5, FORGETS = 6, SHAKEN = 7, PERCH = 8, BERTH = 38, TURN = 1, NEAR = 2; // (cameras.h Eye::Out, what it forgets; step.h Perch, Berth, what next and enter say)
const NAMES = { chase: 'Chase cam', cockpit: 'Cockpit', orbit: 'Orbit (drag to look)', tower: 'Tower cam', flyby: 'Fly-by' };
// the station chosen per vehicle, for this session (kept over the app's own reloads too, e.g. after an update)
const stationKey = (ac) => (ac.design?.name || 'custom') + ':' + (ac.design?.parts?.map((p) => p.id).join(',') || ''), mem = new Map();
const chosen = {
  get(k) { try { return sessionStorage.getItem('skywright.station.' + k) ?? mem.get(k); } catch { return mem.get(k); } },
  set(k, v) { if (mem.get(k) === v) return; mem.set(k, v); try { sessionStorage.setItem('skywright.station.' + k, v); } catch { /* private mode: memory only */ } },
};
// a vehicle's seats as kern/step.h has them (Berths): the part each is in, its eye, and how its sitter's head moves (aboard.h Seat); 0: it has none
const seats = new WeakMap(), left = new FinalizationRegistry((p) => noWorld().E.hfree(p));
export function berthsOf(ac) {
  let p = seats.get(ac); if (p !== undefined) return p; const { E } = noWorld(), L = ac.stations, crew = ac.built?.crew || [], d = new Float64Array(1 + L.length * BERTH); d[0] = L.length;
  L.forEach((s, i) => { const r = s.eyeRest; d.set([s.part ? ac.parts.indexOf(s.part) : -1, +(s.kind === 'jet' || s.kind === 'space'), s.near, ...s.eye.toArray(), ...s.q.toArray(), s.up.x, s.up.y, s.up.z,
    s.live ? crew.findIndex((c) => c.who === s.rig) : -1, +!!s.bike, ...s.eye.toArray(), ...(r ? r.toArray() : [0, 0, 0]), Math.min(0.05 * (s.s || 1), 0.4 * (s.clear ?? s.clear0 ?? 0.05)), ...(s.live ? s.live.elements : new Array(16).fill(0))], 1 + i * BERTH); });
  p = L.length ? putIn(E, d, E.halloc) >>> 0 : 0; if (p) left.register(ac, p); seats.set(ac, p); return p;
}

export class CameraRig {
  // look: which way the view has been turned, and whether it's being: the controls' (controlsK.js look)
  constructor(camera, look = { yaw: 0, pitch: 0, dist: 1, held: 0 }) { this.cam = camera; this.look = look; this.vel = new THREE.Vector3(); this.K = null; this.p = 0; this.q = 0; this.wished = -1; }
  // its numbers in there (Perch): made when first asked for (the page makes this before there's a memory to share)
  get N() { const { E } = noWorld(); this.q ||= E.spPerch() >>> 0; const b = E.memory.buffer; if (b !== this.b) { this.b = b; this._n = new Float64Array(b, this.q, PERCH); } return this._n; }
  get mode() { return CAM_MODES[this.q ? this.N[MODE] : 0]; } set mode(v) { this.N[MODE] = CAM_MODES.indexOf(v); }
  // The camera button: chase → cockpit (every station in turn, starting from the one last chosen) → orbit → …
  next(ac) { this.N; this.wish(ac); this.turned(noWorld().E.spNext(this.q, ...this.at(ac))); return NAMES[this.mode]; }
  set(mode, ac) { this.mode = mode; this.forget(FLY); if (mode === 'cockpit') { this.wish(ac); this.turned(noWorld().E.spEnter(this.q, ...this.at(ac))); } }
  at(ac) { return ac ? [berthsOf(ac), ...blockAt(ac)] : [0, 0, 0]; }
  turned(o) { const L = this.look; if (o & TURN) L.yaw = L.pitch = 0; if (o & NEAR) L.dist = 1; }
  // the station chosen last time for this vehicle (this session), said; and what has been chosen since, kept
  wish(ac) { const want = ac && chosen.get(stationKey(ac)); this.wished = this.N[WISH] = want == null ? -1 : ac.stations.findIndex((s) => s.name === want); }
  chose(ac) { const k = this.N[WISH]; if (k === this.wished) return; this.wished = k; if (k >= 0) chosen.set(stationKey(ac), ac.stations[k].name); }
  // the station in use (skipping seats whose part has broken off)
  curStation(ac) { this.N; const p = ac && berthsOf(ac); return p ? ac.stations[noWorld().E.spSeat(this.q, p, ...blockAt(ac))] || null : null; }
  stationName(ac) { return ac && !ac.dead ? this.curStation(ac)?.name || '' : ''; }
  shake(a) { this.N[SHAKEN] = Math.min(2, this.N[SHAKEN] + a); }
  forget(what) { this.N[FORGETS] |= what; }
  // a new flight, or back in the vehicle: straight to its place, not gliding there; the same on foot
  fresh() { this.forget(LIVE); }
  onFoot() { this.forget(WALKING); Object.assign(this.look, { yaw: 0, pitch: 0, dist: 1 }); }
  // how near the seat's eye anything is (it draws from half as far)
  get near() { return this.q ? this.N[ROOM] : 0; }

  // the eye, in the place its World has in the module now
  eye(world) { const K = WorldK.of(world); if (this.K !== K) { this.free(); this.K = K; this.p = K.E.rigNew() >>> 0; this.at_ = K.E.rigOut(this.p) >>> 0; } return this.p; }
  get O() { return new Float64Array(this.K.E.memory.buffer, this.at_, OUT); }
  // three's camera set from where a step put it; foot: over the shoulder of whoever is on foot
  take(foot) { const O = this.O, cam = this.cam; cam.position.set(O[0], O[1], O[2]); cam.quaternion.set(O[3], O[4], O[5], O[6]); cam.fov = O[7]; cam.updateProjectionMatrix(); this.vel.set(O[11], O[12], O[13]); cam.userData.cockpit = !foot && this.mode === 'cockpit'; cam.userData.ladder = this.mode === 'chase' || this.mode === 'cockpit'; }
  get walkYaw() { return this.p ? this.O[15] : 0; } set walkYaw(v) { if (this.p) this.O[15] = v; } /* (set: turned to face another way, by the tests) */
  walkYawNow() { return this.walkYaw + this.look.yaw; } // (the camera's heading, which turns the stick into the world)
  free() { if (this.p) this.K.E.rigEnd(this.p); this.p = 0; this.K = null; }
}
