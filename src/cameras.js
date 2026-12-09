// Camera modes: chase, cockpit (one view per seat, see stations.js), orbit, tower, flyby.
import * as THREE from 'three';
import { clamp } from './noise.js';
import { stationEye } from './stations.js';

export const CAM_MODES = ['chase', 'cockpit', 'orbit', 'tower', 'flyby'];
const _want = new THREE.Vector3(), _mv = new THREE.Vector3(), _off = new THREE.Vector3(), _yAxis = new THREE.Vector3(0, 1, 0);
const _lq = new THREE.Quaternion(), _le = new THREE.Euler(), _fw = new THREE.Vector3(), _se = new THREE.Vector3();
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
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.prev = new THREE.Vector3(); this.wantPrev = new THREE.Vector3();
    this.shakeAmt = 0; this.flyPos = null; this.init = false;
    this.lookAt = new THREE.Vector3();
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
    this.mode = CAM_MODES[(CAM_MODES.indexOf(this.mode) + 1) % CAM_MODES.length]; this.look.yaw = 0; this.look.pitch = 0; this.flyPos = null;
    if (this.mode === 'cockpit') this.enterCockpit(ac);
    return CAM_NAMES[this.mode];
  }
  set(mode, ac) { this.mode = mode; this.flyPos = null; if (mode === 'cockpit') this.enterCockpit(ac); }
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
  shake(a) { this.shakeAmt = Math.min(2, this.shakeAmt + a); }

  // dt: the frame's real time (the player's own look drift, shake); gameDt: the game time the vehicle was stepped this
  // frame (main.js stepFlight: at most 1/20 s, slowed in slow motion). Everything that follows the vehicle's motion
  // integrates over gameDt: over the real time a long frame (the vehicle moved only 1/20 s of it) read as the plane
  // slowing down, so the camera's lag and with it its look direction jumped on every slow frame (the tablet's judder).
  update(dt, ac, world, focusOverride, gameDt = dt) {
    const cam = this.cam; this.frame = (this.frame || 0) + 1;
    const target = focusOverride || ac.x;
    const R = Math.max(4, ac.radius);
    const k = 1 - Math.exp(-dt * 6);
    // drift look offsets back when not dragging (chase/cockpit)
    if (!this.dragging && performance.now() - (this.lastDrag || 0) > 2500 && (this.mode === 'chase' || this.mode === 'cockpit')) { this.look.yaw *= 1 - Math.min(1, dt * 1.5); this.look.pitch *= 1 - Math.min(1, dt * 1.5); }
    let fov = 60;
    const mode = focusOverride && this.mode === 'cockpit' ? 'orbit' : this.mode;
    if (mode === 'chase') {
      const fwd = ac.forward; const vdir = ac.v.lengthSq() > 25 ? ac.v.clone().normalize() : fwd;
      const dir = fwd.clone().lerp(vdir, 0.35).normalize();
      const rk = ac.isRocket ? ac.rocketK : 0;
      if (rk > 0.01) {
        // A rocket's camera follows where the nose points slowly (~1 s), so when you steer you see the nose swing away
        // from the middle of the screen and stay there for a moment against the sky and the HUD's pitch ladder, instead
        // of the view snapping round behind it at once (which read as the nose springing back to the middle).
        if (!this.rocketDir || !this.init) this.rocketDir = dir.clone();
        this.rocketDir.lerp(dir, 1 - Math.exp(-gameDt * 1.1)).normalize();
        dir.lerp(this.rocketDir, rk).normalize();
      } else this.rocketDir = null;
      const flat = new THREE.Vector3(dir.x, 0, dir.z);
      if (rk > 0.01) {
        // A rocket points (nearly) straight up, so "behind it" has no direction: hold the camera's heading and only swing
        // round as the nose tips over. (Chasing the tiny sideways lean flipped the camera about, and with it which way
        // the stick seemed to steer.) It swings round the side, never over the top: turning the old heading towards the
        // new one (a straight blend between opposite headings passed through zero and flipped the view upside down).
        const h = flat.length();
        if (!this.rocketFlat || !this.init) this.rocketFlat = h > 0.3 ? flat.clone().normalize() : new THREE.Vector3(-ac.up.x, 0, -ac.up.z).normalize();
        if (h > 1e-3) {
          const f = this.rocketFlat, tx = flat.x / h, tz = flat.z / h;
          const ang = Math.atan2(f.z * tx - f.x * tz, f.x * tx + f.z * tz); // signed turn (about +Y) from the old heading to the new
          f.applyAxisAngle(_yAxis, ang * (1 - Math.exp(-gameDt * 1.6 * h ** 4))).normalize();
        }
        flat.lerp(this.rocketFlat, rk);
      } else this.rocketFlat = null;
      if (flat.lengthSq() < 1e-4) flat.set(0, 0, -1); flat.normalize();
      const d = (ac.isBike ? 6 : R * 2.2 + 8) * this.look.dist; // (a motorbike is small: ride closer behind it)
      const off = flat.clone().multiplyScalar(-d).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.look.yaw);
      off.y = d * 0.28 + this.look.pitch * d * 0.6 - dir.y * d * 0.5;
      const want = _want.copy(target).add(off);
      if (!this.init) { this.pos.copy(want); this.init = true; }
      if (this.chaseFrame !== this.frame - 1) this.wantPrev.copy(want); // (re)entering chase: no motion history yet
      // Lag behind the wanted spot as a first-order follower, integrated exactly for a spot moving at a steady velocity
      // over the step: the offset from the plane then doesn't depend on the frame time (a plain lerp's lag shrinks on a
      // long frame and grows back on the next, which the eye reads as the plane twitching against the camera).
      const E = Math.exp(-gameDt * 5), mv = _mv.copy(want).sub(this.wantPrev), off0 = _off.copy(this.pos).sub(this.wantPrev);
      this.pos.copy(want).addScaledVector(off0, E).addScaledVector(mv, gameDt > 1e-4 ? -(1 - E) / (5 * gameDt) : -1);
      this.wantPrev.copy(want); this.chaseFrame = this.frame;
      // stay a fixed distance (avoid lag stretching at high speed)
      const rel = this.pos.clone().sub(target); rel.setLength(clamp(rel.length(), d * 0.8, d * 1.25)); this.pos.copy(target).add(rel);
      this.lookAt.copy(target).addScaledVector(dir, R * 0.6);
      cam.up.set(0, 1, 0).lerp(ac.up, 0.15 * (1 - rk)).normalize();
      fov = 60 + clamp((ac.v.length() - 60) / 6, 0, 18);
    } else if (mode === 'cockpit') {
      // from the seated figure's eyes (stations.js), turned by head look about the seat's own up and right axes
      const st = this.curStation(ac);
      const eye = st ? ac.worldPoint(stationEye(st, _se)) : ac.worldPoint(ac.com);
      this.pos.copy(eye);
      const q = ac.q.clone(); if (st) q.multiply(st.q);
      q.multiply(_lq.setFromEuler(_le.set(-this.look.pitch * 0.8, this.look.yaw, 0, 'YXZ')));
      cam.position.copy(eye); cam.quaternion.copy(q); cam.userData.cockpit = true;
      // about 90 degrees across whatever the screen's shape (a tall screen keeps a sensible height); pinch / wheel zooms
      const vf = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(45)) / Math.max(0.5, cam.aspect)));
      cam.fov = clamp(clamp(vf, 55, 78) * clamp(this.look.dist, 0.4, 1.25), 22, 80); cam.updateProjectionMatrix();
      this.near = st ? st.near : 0.2; // main.js fitNearPlane: small enough for the panel and the canopy frame round the head
      this.lookAt.copy(eye).addScaledVector(_fw.set(0, 0, -1).applyQuaternion(q), 10);
      if (st) { // remember the seat for this vehicle once it has been used for a few seconds
        this.stDwell = (this.stDwell || 0) + dt;
        if (this.stDwell > 3) chosen.set(stationKey(ac), st.name);
      }
      this.finish(dt, world, true); return;
    } else if (mode === 'orbit') {
      if (!this.dragging && focusOverride) this.look.yaw += dt * 0.15;
      const d = (R * 2.6 + 10) * this.look.dist;
      const off = new THREE.Vector3(Math.sin(this.look.yaw) * Math.cos(this.look.pitch), Math.sin(this.look.pitch) * 0.9 + 0.25, Math.cos(this.look.yaw) * Math.cos(this.look.pitch)).normalize().multiplyScalar(d);
      this.pos.copy(target).add(off); this.lookAt.copy(target); cam.up.set(0, 1, 0);
    } else if (mode === 'tower') {
      let tp = new THREE.Vector3(260, world.loc.rwyH + 34, 210);
      if (tp.distanceTo(target) > 3500) {
        if (!this.spot || this.spot.distanceTo(target) > 3500) { const f = ac.v.clone().setY(0); f.setLength(Math.min(1200, f.length() * 15 + 200)); this.spot = target.clone().add(f).add(new THREE.Vector3(120, 0, 60)); this.spot.y = Math.max(world.heightAt(this.spot.x, this.spot.z), world.waterLevel) + 6; }
        tp = this.spot;
      }
      this.pos.copy(tp); this.lookAt.copy(target); cam.up.set(0, 1, 0);
      const dist = tp.distanceTo(target);
      fov = clamp(THREE.MathUtils.radToDeg(2 * Math.atan((R * 3.5) / dist)) / this.look.dist, 4, 60);
    } else if (mode === 'flyby') {
      if (!this.flyPos || this.flyPos.distanceTo(target) > 400 + R * 10) {
        const v = ac.v.lengthSq() > 4 ? ac.v.clone() : ac.forward.multiplyScalar(5);
        const side = new THREE.Vector3(-v.z, 0, v.x).normalize().multiplyScalar(R * 3 + 12);
        this.flyPos = target.clone().addScaledVector(v, 3.5).add(side);
        this.flyPos.y += 4 + R * 0.6;
        const gh = Math.max(world.heightAt(this.flyPos.x, this.flyPos.z), world.waterLevel);
        this.flyPos.y = Math.max(this.flyPos.y, gh + 3);
      }
      this.pos.copy(this.flyPos); this.lookAt.copy(target); cam.up.set(0, 1, 0);
      fov = clamp(THREE.MathUtils.radToDeg(2 * Math.atan((R * 4) / this.pos.distanceTo(target))), 15, 65);
    }
    cam.userData.cockpit = false;
    // keep above ground
    const gh = Math.max(world.heightAt(this.pos.x, this.pos.z), world.waterLevel) + 1.2;
    if (this.pos.y < gh) this.pos.y = gh;
    cam.position.copy(this.pos);
    cam.lookAt(this.lookAt);
    cam.fov += (fov - cam.fov) * k; cam.updateProjectionMatrix();
    this.finish(dt, world, false);
  }
  // On foot (walker.js): over the shoulder, behind where the walker is going. The camera swings round behind them lazily
  // as they turn (walkSide: 0..1, how far the stick is held to the side; main.js sets it each frame), drag
  // looks round and pinch / wheel zooms as in chase, and the boom shortens so a building or a parked vehicle never
  // comes between the camera and the walker. yaw(): the camera's heading, for turning the stick into the world.
  updateWalk(dt, w, world, env, blockers = null) {
    const cam = this.cam, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    if (!this.walkInit) { this.walkYaw = w.heading; this.look.yaw = 0; this.look.pitch = 0; this.look.dist = 1; }
    if (!this.dragging && performance.now() - (this.lastDrag || 0) > 2500) { this.look.yaw *= 1 - Math.min(1, dt * 1.5); this.look.pitch *= 1 - Math.min(1, dt * 1.5); }
    // (only as far as the stick is held to the side: walking forward goes where the camera looks and nothing turns; held
    // to the side, the walker turns and the camera swings round after them. Following the heading whatever the stick
    // did, a U-turn's lagging heading dragged the camera back the old way, and the walk with it.)
    if (w.speed > 0.3 && this.walkSide > 0) this.walkYaw += wrap(w.heading - this.walkYaw) * (1 - Math.exp(-dt * 2.2 * this.walkSide));
    const yaw = this.walkYaw + this.look.yaw, pitch = clamp(0.3 + this.look.pitch * 0.7, -0.25, 1.25), d = 4.2 * clamp(this.look.dist, 0.5, 3);
    const head = _se.set(w.x.x, w.x.y + 1.55, w.x.z), want = _want.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(d).add(head);
    if (!this.walkInit) { this.pos.copy(want); this.walkInit = true; }
    this.pos.lerp(want, 1 - Math.exp(-dt * 10));
    // pull in: from the head out along the boom, stop short of the first wall box (or the vehicle) in the way
    const boxes = env.walls ? env.walls(head.x, head.z, d + 2, this.walkBoxes || (this.walkBoxes = [])) : [], P = _mv, M = 0.35;
    let t = 1;
    for (let s = 0.08; s <= 1.0001; s += 0.08) {
      P.copy(head).lerp(this.pos, s); let hit = false;
      for (const B of boxes) { if (P.y < B.y0 - 2.5 || P.y > B.y1 + M) continue; const dx = P.x - B.x, dz = P.z - B.z, u = dx * B.ux + dz * B.uz, v = -dx * B.uz + dz * B.ux; if (Math.abs(u) < B.hl + M && Math.abs(v) < B.hw + M && !(B.e && env.wallPass?.(B.e, P))) { hit = true; break; } }
      if (!hit && blockers?.(P)) hit = true;
      if (hit) { t = Math.max(0.12, s - 0.08); break; }
    }
    const camPos = _off.copy(head).lerp(this.pos, t), gh = Math.max(world.heightAt(camPos.x, camPos.z), world.waterLevel) + 0.4;
    if (camPos.y < gh) camPos.y = gh;
    cam.position.copy(camPos); this.lookAt.copy(head).add(_fw.set(0, -0.15, 0)); cam.up.set(0, 1, 0); cam.lookAt(this.lookAt);
    cam.fov += (60 - cam.fov) * (1 - Math.exp(-dt * 6)); cam.updateProjectionMatrix(); cam.userData.cockpit = false;
    this.finish(dt, world, false);
  }
  walkYawNow() { return (this.walkYaw ?? 0) + this.look.yaw; }
  finish(dt, world, cockpit) {
    const cam = this.cam;
    if (this.shakeAmt > 0.001) {
      const s = this.shakeAmt * (cockpit ? 0.02 : 0.15);
      cam.position.add(new THREE.Vector3((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s));
      cam.rotateZ((Math.random() - 0.5) * this.shakeAmt * 0.01);
      this.shakeAmt *= Math.max(0, 1 - dt * 4);
    }
    this.vel.copy(cam.position).sub(this.prev).divideScalar(Math.max(dt, 1e-3));
    if (this.vel.length() > 2000) this.vel.set(0, 0, 0);
    this.prev.copy(cam.position);
    cam.userData.focus = this.lookAt.clone();
  }
}
