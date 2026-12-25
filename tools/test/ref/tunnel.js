// The wind tunnel's sums as src/windTunnel.js did them, before kern/tunnel.h: what those are held against, over the JavaScript vehicle (aircraft.js here).
import * as THREE from 'three';
import { airDensity, speedOfSound } from './aircraft.js';
import { clamp } from '../../../src/noise.js';
const G = 9.81, D2R = Math.PI / 180, AOA = [-10, 35], wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const _vb = new THREE.Vector3(), _w = new THREE.Vector3(), _t = new THREE.Vector3(), _ax = new THREE.Vector3(), _z = new THREE.Vector3(), _qi = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler();

export const SUMS = {
  // ---------- physics: the flight model's forces at the tunnel's state ----------
  // Aero force (body frame) into this.F and moment into this.T at attitude q, wind speed V, body rates w (rad/s).
  aero(q, V, w, probe = null) {
    const ac = this.ac, st = this.st;
    ac.ctl.pitch = st.elev; ac.ctl.roll = st.ail; ac.ctl.yaw = st.rud; ac.trim = 0;
    ac.w.copy(w);
    const vAirB = _vb.set(0, 0, -V).applyQuaternion(_qi.copy(q).invert());
    this.F.set(0, 0, 0); this.T.set(0, 0, 0);
    return ac.aeroAt(vAirB, 0, st.flaps, this.F, this.T, probe);
  },
  attitude(aoaRad, betaRad, out = this.q) { return out.setFromEuler(_e.set(aoaRad, betaRad, 0, 'YXZ')); },
  physics(dt) {
    const st = this.st, ac = this.ac, p = this.piv;
    if (this.sweep && !st.pivot) {
      st.aoa = Math.min(AOA[1], st.aoa + dt * 7);
      this.ui.querySelector('input[data-k="aoa"]').value = st.aoa;
      if (st.aoa >= AOA[1]) { this.sweep = null; this.showValues(); }
    }
    if (st.pivot && dt > 0) {
      if (p.held) { p.thd = 0; p.psd = 0; }
      else {
        // pitch about the sting's cross axis, yaw about the vertical: aero moments only (times the realism's aeroTorque,
        // as in flight), a little bearing friction, no roll
        const qd = 0.5 * airDensity(0) * st.V * st.V, n = Math.max(1, Math.ceil(dt * 240 * clamp(Math.sqrt(qd / 150000), 1, 4)));
        const h = Math.min(dt, 0.05) / n, I = ac.I.elements, Ix = I[0], Iy = I[4], Iz = I[8];
        for (let i = 0; i < n; i++) {
          const q = this.attitude(p.th, p.ps, _q2);
          const wb = _w.set(0, p.psd, 0).applyQuaternion(_qi.copy(q).invert()); wb.x += p.thd;
          this.aero(q, st.V, wb);
          const Tw = _t.copy(this.T).multiplyScalar(ac.aeroTorque).applyQuaternion(q);
          const ax = _ax.set(1, 0, 0).applyQuaternion(q), c = Math.cos(p.th), s = Math.sin(p.th);
          const thdd = Tw.dot(ax) / Ix - 0.35 * p.thd, psdd = Tw.y / (Iy * c * c + Iz * s * s) - 0.35 * p.psd;
          p.thd = clamp(p.thd + thdd * h, -9, 9); p.psd = clamp(p.psd + psdd * h, -9, 9);
          p.th += p.thd * h; p.ps += p.psd * h;
        }
      }
      if (Math.abs(p.ps) > 4 * Math.PI) p.ps = wrapPi(p.ps);
      if (Math.abs(p.th) > 4 * Math.PI) p.th = wrapPi(p.th);
    }
    // the state shown: forces at this attitude (rates included while it swings)
    const aoa = st.pivot ? p.th : st.aoa * D2R, beta = st.pivot ? p.ps : st.beta * D2R;
    const q = this.attitude(aoa, beta);
    this.probe = [];
    const wb = st.pivot ? _w.set(0, p.psd, 0).applyQuaternion(_qi.copy(q).invert()).add(_ax.set(p.thd, 0, 0)) : _w.set(0, 0, 0);
    const r = this.aero(q, st.V, wb, this.probe);
    this.maxAlpha = r.maxAlpha;
    this.Fw.copy(this.F).applyQuaternion(q);
    // stalled: a third or more of the main wing's area is past its stall angle (the flight model's per-strip verdict;
    // in Arcade air the lift never drops, so nothing stalls)
    let wa = 0, sa = 0;
    for (const e of this.probe) if (e.s.part.d.cat === 'wing' && Math.abs(e.s.n.y) > 0.6) { wa += e.s.area; if (e.stalled && Math.abs(e.a) < 1.5) sa += e.s.area; }
    this.stallFrac = wa > 0 ? sa / wa : 0;
    this.stalled = ac.stallSharp > 0 && st.V > 8 && this.stallFrac > 0.33;
    this.mach = st.V / speedOfSound(0);
    this.model.quaternion.copy(q);
    ac.w.set(0, 0, 0);
  },
  // stall angle (lift peak over the angle range) and static stability, at the current speed, controls and flaps
  analyse() {
    const st = this.st, key = `${Math.round(Math.log(st.V) * 40)}|${st.flaps}|${st.elev}|${st.ail}|${st.rud}|${st.beta}|${st.air}`;
    if (key === this.anaKey) return;
    const now = performance.now(); if (this.anaKey && now - this.anaT < 150) return; // (a slider being dragged: a few times a second is plenty)
    this.anaKey = key; this.anaT = now;
    const zero = _z.set(0, 0, 0), q = new THREE.Quaternion(), lift = (a, b) => { this.aero(this.attitude(a * D2R, b * D2R, q), st.V, zero); return this.F.clone().applyQuaternion(q); };
    // the stall: the first peak in lift with the lift falling away after it (on a jet the body's own push at very high
    // angles can climb again later; that isn't the wing)
    let best = -Infinity, at = null; this.stallAt = null;
    for (let a = AOA[0]; a <= AOA[1] + 10; a += 0.5) {
      const L = lift(a, st.beta).y;
      if (L > best) { best = L; at = a; } else if (best > 0.1 * this.ac.mass * G && L < best * 0.97) { this.stallAt = this.stats.wingArea > 0.5 ? at : null; break; }
    }
    this.liftMax = best;
    // stability: how the moments change with angle (finite differences of the same forces)
    const Vref = Math.max(st.V, 25), a0 = clamp(st.pivot ? 2 : st.aoa, -4, 10), d = 1;
    const mom = (a, b) => { this.aero(this.attitude(a * D2R, b * D2R, q), Vref, zero); return { T: this.T.clone().multiplyScalar(this.ac.aeroTorque), L: this.F.clone().applyQuaternion(q).y }; };
    const pA = mom(a0 + d, 0), pB = mom(a0 - d, 0), yA = mom(a0, d), yB = mom(a0, -d);
    const dM = (pA.T.x - pB.T.x) / (2 * d * D2R), dL = (pA.L - pB.L) / (2 * d * D2R), dN = (yA.T.y - yB.T.y) / (2 * d * D2R);
    const S = this.stats, qd = 0.5 * airDensity(0) * Vref * Vref, mac = S.wingArea > 0 ? Math.sqrt(S.wingArea / 7) : 1, span = Math.max(1, this.flow.span || 1);
    this.pitchMargin = dL > qd * 0.05 ? -dM / (dL * mac) : null; // static margin (fractions of a chord): + = stable
    this.pitchStiff = -dM / (qd * Math.max(1, S.wingArea) * mac);
    this.yawStiff = -dN / (qd * Math.max(1, S.wingArea) * span); // weathervane stiffness: + = stable
  },
};
