// The reference for the suite `peersk`: the other players' snapshot buffer and the sender of our own state, as they were in src/remote.js and src/net.js before kern/peers.h.
import * as THREE from 'three';
export const PLAYER_COLORS = ['#ff5fa2', '#4fd1ff', '#7dff6a', '#ff8a3d', '#b48cff', '#ffffff'];
const DELAY = 120; // ms of buffering
const MAX_EXTRAP = 300; // ms: keep coasting along the last velocity for this long, then hold
const lerp = (a, b, t) => a + (b - a) * t;

// Snapshot wire format (arrays keep payloads small):
// ['s', id, t, x, y, z, qx, qy, qz, qw, vx, vy, vz, throttle, pitch, roll, yaw, flaps, flags]
// flags: 1 = gear down, 2 = smoke on, 4 = rocket burning
export const FLAG = { gear: 1, smoke: 2, rocket: 4 };
const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000;
export function packState(id, ac) {
  const rocket = ac.parts.some((p) => p.alive && p.engine?.burning);
  return ['s', id, Math.round(performance.now()), r1(ac.x.x), r1(ac.x.y), r1(ac.x.z), r3(ac.q.x), r3(ac.q.y), r3(ac.q.z), r3(ac.q.w),
    r1(ac.v.x), r1(ac.v.y), r1(ac.v.z), r2(ac.ctl.throttle), r2(ac.ctl.pitch), r2(ac.ctl.roll), r2(ac.ctl.yaw), ac.flaps,
    (ac.gearDown ? FLAG.gear : 0) | (ac.smokeOn ? FLAG.smoke : 0) | (rocket ? FLAG.rocket : 0)];
}
export function unpackState(a) {
  return { t: a[2], x: new THREE.Vector3(a[3], a[4], a[5]), q: new THREE.Quaternion(a[6], a[7], a[8], a[9]).normalize(), v: new THREE.Vector3(a[10], a[11], a[12]),
    throttle: a[13], pitch: a[14], roll: a[15], yaw: a[16], flaps: a[17] | 0, flags: a[18] | 0 };
}

// Buffer of snapshots for one player. Kept on the player record so it survives (re)building the plane.
export class SnapBuffer {
  constructor() { this.snaps = []; this.off = null; }
  push(s) {
    const now = performance.now();
    // clock offset between our clock and the sender's: the smallest observed (receive - send) delay
    // is the best estimate (jitter only ever adds delay); creep upwards slowly so drift can't stick.
    const o = now - s.t;
    if (this.off === null || o < this.off || o - this.off > 2000) this.off = o; else this.off += 0.02;
    if (this.snaps.length && s.t <= this.snaps.at(-1).t) return; // out of order / duplicate
    this.snaps.push(s);
    if (this.snaps.length > 40) this.snaps.shift();
  }
  clear() { this.snaps.length = 0; this.off = null; }
  // interpolated state at render time (sender clock); null if nothing yet
  sample(out) {
    const S = this.snaps; if (!S.length) return null;
    const rt = performance.now() - this.off - DELAY;
    let i = S.length - 1;
    while (i > 0 && S[i - 1].t > rt) i--;
    const b = S[i], a = S[i - 1];
    if (a && a.t <= rt && rt <= b.t) {
      const k = (rt - a.t) / Math.max(1, b.t - a.t);
      out.x.lerpVectors(a.x, b.x, k); out.q.slerpQuaternions(a.q, b.q, k); out.v.lerpVectors(a.v, b.v, k);
      out.src = k < 0.5 ? a : b;
      for (const key of ['throttle', 'pitch', 'roll', 'yaw']) out[key] = lerp(a[key], b[key], k);
    } else if (rt > b.t) { // ran out of snapshots: extrapolate briefly
      const ex = Math.min(rt - b.t, MAX_EXTRAP) / 1000;
      out.x.copy(b.x).addScaledVector(b.v, ex); out.q.copy(b.q); out.v.copy(b.v); out.src = b;
      for (const key of ['throttle', 'pitch', 'roll', 'yaw']) out[key] = b[key];
    } else { // render time is before our oldest snapshot (just joined)
      out.x.copy(b.x); out.q.copy(b.q); out.v.copy(b.v); out.src = b;
      for (const key of ['throttle', 'pitch', 'roll', 'yaw']) out[key] = b[key];
    }
    out.flaps = out.src.flaps; out.flags = out.src.flags;
    out.age = performance.now() - this.off - b.t;
    return out;
  }
}

// (net.js update: what of our own vehicle went, and when)
export const SEND_DT = 1 / 15;
export class Sender {
  constructor() { this.sendT = 0; }
  update(dt, id, ac, send) { this.sendT += dt; if (this.sendT >= SEND_DT) { this.sendT %= SEND_DT; if (!ac.dead) send(packState(id, ac)); } }
}
