// The flight's cameras, as the page has them: which view, which seat (stations.js), and the fingers and mouse that turn it. Where the eye is and which way it looks: kern/cameras.h.
import * as THREE from 'three';
import { clamp } from './noise.js';
import { stationEye } from './stations.js';
import { WorldK, noWorld } from './worldK.js';
import { lent } from './flightK.js';
import { walked } from './peopleK.js';

export const CAM_MODES = ['chase', 'cockpit', 'orbit', 'tower', 'flyby'];
const _se = new THREE.Vector3(), IN = 22, OUT = 16, LIVE = 1, FLY = 2, WALKING = 32, WAYS = ['chase', 'cockpit', 'orbit', 'tower', 'flyby'], WALK = 5; // (cameras.h Eye::In, Out; what it forgets; its views)
const liveStations = (ac) => ac.stations.filter((s) => !s.part || s.part.alive);
// the station chosen per vehicle, for this session (kept over the app's own reloads too, e.g. after an update)
const stationKey = (ac) => (ac.design?.name || 'custom') + ':' + (ac.design?.parts?.map((p) => p.id).join(',') || '');
const chosen = {
  get(k) { try { return sessionStorage.getItem('skywright.station.' + k) ?? mem.get(k); } catch { return mem.get(k); } },
  set(k, v) { if (mem.get(k) === v) return; mem.set(k, v); try { sessionStorage.setItem('skywright.station.' + k, v); } catch { /* private mode: memory only */ } },
};
const mem = new Map();
const CAM_NAMES = { chase: 'Chase cam', cockpit: 'Cockpit', orbit: 'Orbit (drag to look)', tower: 'Tower cam', flyby: 'Fly-by' };

export class CameraRig {
  constructor(camera, dom) {
    this.cam = camera; this.mode = 'chase';
    this.look = { yaw: 0, pitch: 0, dist: 1 }; this.dragging = false;
    this.vel = new THREE.Vector3(); this.K = null; this.p = 0; this.forgets = 0; this.shaken = 0; this.walkSide = 0; this.heading = 0;
    let last = null, pinch = null;
    const pts = new Map();
    dom.addEventListener('pointerdown', (e) => { pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); last = { x: e.clientX, y: e.clientY }; this.dragging = true; this.lastDrag = performance.now(); });
    dom.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) {
        const [a, b] = [...pts.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch) this.look.dist = clamp(this.look.dist * (pinch / d), 0.35, 6); pinch = d; return;
      }
      if (!last) return;
      this.look.yaw -= (e.clientX - last.x) * 0.006; this.look.pitch = clamp(this.look.pitch + (e.clientY - last.y) * 0.005, -1.3, 1.3);
      last = { x: e.clientX, y: e.clientY }; this.lastDrag = performance.now();
    });
    const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; if (!pts.size) { this.dragging = false; last = null; } };
    dom.addEventListener('pointerup', up); dom.addEventListener('pointercancel', up);
    dom.addEventListener('wheel', (e) => { this.look.dist = clamp(this.look.dist * (1 + e.deltaY * 0.001), 0.35, 6); e.preventDefault(); }, { passive: false });
  }
  // The camera button: chase → cockpit (every station in turn, starting from the one last chosen) → orbit → …
  next(ac) {
    const st = ac && !ac.dead ? liveStations(ac) : [];
    if (this.mode === 'cockpit' && this.stVisited < st.length - 1) {
      const k = st.indexOf(this.curStation(ac));
      this.station = ac.stations.indexOf(st[(k + 1) % st.length]); this.stVisited++; this.stDwell = 0;
      this.look.yaw = 0; this.look.pitch = 0;
      return CAM_NAMES.cockpit;
    }
    if (this.mode === 'cockpit') this.look.dist = 1; // (the cockpit's zoom is not the chase distance)
    this.mode = CAM_MODES[(CAM_MODES.indexOf(this.mode) + 1) % CAM_MODES.length]; this.look.yaw = 0; this.look.pitch = 0; this.forget(FLY);
    if (this.mode === 'cockpit') this.enterCockpit(ac);
    return CAM_NAMES[this.mode];
  }
  set(mode, ac) { this.mode = mode; this.forget(FLY); if (mode === 'cockpit') this.enterCockpit(ac); }
  // into the cockpit view: at the station chosen last time for this vehicle (this session), else the pilot's seat
  enterCockpit(ac) {
    this.stVisited = 0; this.stDwell = 0; this.station = 0; this.look.dist = 1;
    if (!ac) return;
    const want = chosen.get(stationKey(ac)), list = ac.stations, k = list.findIndex((s) => s.name === want && (!s.part || s.part.alive));
    this.station = k >= 0 ? k : Math.max(0, list.indexOf(liveStations(ac)[0]));
  }
  // the station in use (skipping seats whose part has broken off)
  curStation(ac) {
    const list = ac.stations; let st = list[this.station];
    if (!st || (st.part && !st.part.alive)) { st = liveStations(ac)[0] || null; this.station = Math.max(0, list.indexOf(st)); }
    return st;
  }
  stationName(ac) { return ac && !ac.dead ? this.curStation(ac)?.name || '' : ''; }
  shake(a) { this.shaken = Math.min(2, this.shaken + a); }
  forget(what) { this.forgets |= what; }
  // a new flight, or back in the vehicle: straight to its place, not gliding there; the same on foot
  fresh() { this.forget(LIVE); }
  onFoot() { this.forget(WALKING); Object.assign(this.look, { yaw: 0, pitch: 0, dist: 1 }); }

  // the module's part, in the World's: what the page knows goes in,
  put(world, dt, { gameDt = dt, focus = null, st = null, eye = null } = {}) {
    const K = world.ground ? WorldK.of(world) : noWorld(), E = K.E, cam = this.cam; if (this.K !== K) { this.free(); this.K = K; this.E = E; this.p = E.rigNew() >>> 0; }
    if (this.forgets) { E.rigForget(this.p, this.forgets); this.forgets = 0; } if (this.shaken) { E.rigShake(this.p, this.shaken); this.shaken = 0; }
    const held = this.dragging ? 2 : performance.now() - (this.lastDrag || 0) <= 2500 ? 1 : 0, L = this.look, I = new Float64Array(E.memory.buffer, E.rigIn(this.p) >>> 0, IN);
    I.set([dt, gameDt, held, L.yaw, L.pitch, L.dist, focus ? 1 : 0, cam.fov, cam.aspect, this.walkSide || 0, eye?.x ?? 0, eye?.y ?? 0, eye?.z ?? 0, st?.q.x ?? 0, st?.q.y ?? 0, st?.q.z ?? 0, st?.q.w ?? 1, st ? st.near : 0.2, world.loc.rwyH, focus?.x ?? 0, focus?.y ?? 0, focus?.z ?? 0]);
  }
  // and three's camera is set from what it says
  take() {
    const E = this.E, cam = this.cam, L = this.look, O = new Float64Array(E.memory.buffer, E.rigOut(this.p) >>> 0, OUT); cam.position.set(O[0], O[1], O[2]); cam.quaternion.set(O[3], O[4], O[5], O[6]); cam.fov = O[7]; cam.updateProjectionMatrix(); L.yaw = O[9]; L.pitch = O[10]; this.vel.set(O[11], O[12], O[13]); this.heading = O[15]; return O;
  }
  // round the flight's frame, which moves it (kern/round.h): before() -> which way it looks (rigLook); after(). focus: a spot to look at instead of the vehicle (the biggest piece of a wreck); gameDt: the game time the vehicle was stepped this frame; foot: over the shoulder of whoever is on foot instead; told: the frame knows the seat itself (kern/aboard.h), and puts the eye where its sitter's are
  before(dt, ac, world, focus, gameDt = dt, told = false, foot = false) {
    if (foot) { this.put(world, dt); return WALK; } const inside = this.mode === 'cockpit' && !focus, st = inside ? this.curStation(ac) : null, eye = inside ? (st ? (told ? st.eye : stationEye(st, _se)) : ac.com) : null; this.put(world, dt, { gameDt, focus, st, eye }); return WAYS.indexOf(this.mode);
  }
  after(dt, ac, focus, foot = false) {
    if (foot) { this.take(); this.cam.userData.cockpit = false; return; } const inside = this.mode === 'cockpit' && !focus, st = inside ? this.curStation(ac) : null, O = this.take(); this.cam.userData.cockpit = inside; if (inside) this.near = O[8];
    if (st) { this.stDwell = (this.stDwell || 0) + dt; if (this.stDwell > 3) chosen.set(stationKey(ac), st.name); } // (the seat remembered for this vehicle once it has been used for a few seconds)
  }
  // both, and the move between them (the tests, the tools)
  update(dt, ac, world, focus, gameDt = dt) { const way = this.before(dt, ac, world, focus, gameDt), E = this.E; lent(ac, this.K, (d, n) => E.rigLook(this.p, way, d, n)); this.after(dt, ac, focus); }
  // on foot, outside a flight's frame (the tests); walkSide: 0..1, how far the stick is held to the side (in one it's the walker's: kern/afoot.h)
  updateWalk(dt, w, world, env, ac = null) { this.put(world, dt); walked(this.p, w, env, world, ac, 4.2 * clamp(this.look.dist, 0.5, 3) + 2); this.take(); this.cam.userData.cockpit = false; }
  get walkYaw() { return this.heading; } set walkYaw(v) { this.heading = v; if (this.p) new Float64Array(this.E.memory.buffer, this.E.rigOut(this.p) >>> 0, OUT)[15] = v; } /* (set: turned to face another way, by the tests) */
  walkYawNow() { return this.heading + this.look.yaw; } // (the camera's heading, which turns the stick into the world)
  free() { if (this.p) this.E.rigEnd(this.p); this.p = 0; this.K = null; }
}
