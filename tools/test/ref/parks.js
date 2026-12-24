// The parks' driving as it was in JavaScript (src/stuntPark.js, evelJump.js, waterPark.js, stuntKit.js before kern/parks.h), its methods word for word, for tools/test/parksk.js to hold the
// compiled ones to. Each stands on a site as it is now: old.stunt(park), old.leap(evel), old.water(park).
import * as THREE from 'three';
import { clamp, smoothstep } from '../../../src/noise.js';
import { V, Y } from '../../../src/stuntKit.js';
import { RT, TW } from '../../../src/stuntPark.js';
import { HK, THETA, LIP, RL, landing } from '../../../src/evelJump.js';
import { COURSE as C } from '../../../src/waterPark.js';
const G = 9.81;
const on = (site, methods, own) => Object.assign(Object.create(site), Object.fromEntries(Object.getOwnPropertyNames(methods.prototype).filter((k) => k !== 'constructor').map((k) => [k, methods.prototype[k]])), own, { boosts: site.boosts.map((b) => ({ ...b, glow: 0 })), cool(dt) { for (const b of this.boosts) b.glow *= Math.exp(-dt * 3); } });
class Pads {
  boostPads(ac, dt, fwd, msgs) {
    for (const b of this.boosts) {
      const d = ac.x.clone().sub(b.a), s = d.dot(b.t), l = d.dot(b.r);
      if (s < 0 || s > b.L || Math.abs(l) > b.w || Math.abs(d.y) > 3) continue;
      const v = ac.v.dot(fwd);
      if (fwd.dot(b.t) < 0.7) continue;
      if (b.add) { if (v < b.target) { ac.v.addScaledVector(fwd, Math.min(b.target - v, b.add * dt)); if (!b.glow || b.glow < 0.2) msgs.push({ center: b.msg }); b.glow = 1; } continue; } // (a steady push on top of your own speed, up to a ceiling: the faster you come in, the faster you go out)
      if (v < b.target && !b.rumble) { ac.v.addScaledVector(fwd, Math.min(b.target - v, b.push * dt)); if (!b.glow || b.glow < 0.2) msgs.push({ center: b.msg }); b.glow = 1; }
      else if (b.cap && v > b.target + (b.exact ? 0 : 1)) ac.v.addScaledVector(fwd, -Math.min(v - b.target - (b.exact ? 0 : 1), (b.exact ? 30 : 12) * dt)); // too fast for what's next: it holds you back
    }
  }
}
class Stunt extends Pads {
  drive(ac, dt) {
    if (!ac.isCar || ac.dead || !this.inside(ac.x.x, ac.x.z, 20)) { this.st.air = 0; return null; }
    const st = this.st, msgs = [], up = ac.up || Y;
    const fwd = V(0, 0, -1).applyQuaternion(ac.q);
    this.rimCatch(ac, dt); this.bankCatch(ac, dt);
    if (ac.onGround) {
      this.boostPads(ac, dt, fwd, msgs);
      this.guide(ac, dt); this.bowlGuide(ac, dt); this.bankGuide(ac, dt);
      if (st.air > 1.0) msgs.push({ toast: `BIG AIR! ${st.air.toFixed(1)} s`, good: true });
      st.air = 0;
      if (up.y < -0.6 && ac.stuntUp) st.upside = true; // on the wheels, upside down: in the loop
      if (st.upside && up.y > 0.8) { st.upside = false; msgs.push({ center: 'LOOP THE LOOP!' }); }
    } else { st.air += dt; if (st.air > 3) st.upside = false; this.jumpGuide(ac, dt); if (ac.isBike) this.bikeAir(ac, dt); }
    this.loopTrack(ac, dt, msgs);
    return msgs.length ? msgs : null;
  }
  // ---- analytics ----
  // One loop_attempt per go at the loop (main.js sends { track } messages to PostHog): how far round it got (progress
  // 0-1 along the deck), the speeds in, over the top and at the slowest, the g, time off the deck, and how it ended:
  // made (reached the exit), fell_off (wheels off the deck for 0.5 s: too slow over the top, or bounced off), rolled_back,
  // left_deck (off the side), destroyed, timeout
  loopTrack(ac, dt, msgs) {
    const L = this.loopInfo, n = L.guide.length, on = ac.onGround && L.i != null && L.i >= L.lead, spd = ac.v.length();
    let A = this.la;
    if (!A) {
      if (on && L.i < L.topI - 30 && this.Ld(ac.v).dot(L.guide[L.i].t) > 2) this.la = { t: 0, entry: spd, maxI: L.i, top: null, min: spd, maxG: Math.abs(ac.g), air: 0, airT: 0, lost: ac.stats.partsLost, pen: ac.diag.deepPens, ups: 0 };
      return;
    }
    A.t += dt; A.maxG = Math.max(A.maxG, Math.abs(ac.g));
    if (on) { A.maxI = Math.max(A.maxI, L.i); A.min = Math.min(A.min, spd); if (A.top == null && L.i >= L.topI) A.top = spd; }
    if (!ac.onGround) { A.air += dt; A.airT += dt; } else A.air = 0;
    const out = ac.dead ? 'destroyed' : A.maxI >= n - 4 ? 'made' : A.air > 0.5 ? 'fell_off' : on && L.i < A.maxI - 10 ? 'rolled_back'
      : ac.onGround && L.i == null ? 'left_deck' : A.t > 12 ? 'timeout' : null;
    if (!out) return;
    this.la = null;
    const kmh = (v) => (v == null ? null : Math.round(v * 3.6));
    msgs.push({ track: { event: 'loop_attempt', props: {
      outcome: out, progress: +((A.maxI - L.lead) / (n - 1 - L.lead)).toFixed(2), entry_kmh: kmh(A.entry), top_kmh: kmh(A.top), min_kmh: kmh(A.min), exit_kmh: kmh(spd),
      max_g: +A.maxG.toFixed(1), air_s: +A.airT.toFixed(2), seconds: +A.t.toFixed(1), parts_lost: ac.stats.partsLost - A.lost, deep_pens: ac.diag.deepPens - A.pen,
      up_y: +(ac.up?.y ?? 1).toFixed(2),
    } } });
  }
  // Over the mesa jump's gap: the flight is nudged (a little: 6 m/s^2) to come down on the middle of the landing ramp,
  // whatever came off the lip (a light, quick bike flies higher and further than a buggy)
  jumpGuide(ac, dt) {
    const J = this.jumpAim, lp = this.Lp(ac.x), vl = this.Ld(ac.v);
    if (lp.x > J.x0 || lp.x < J.x1 || Math.abs(lp.z + RT) > 12 || vl.x > -5) return;
    const D = vl.y * vl.y + 2 * 9.81 * (lp.y - J.y); if (D <= 0) return;
    const t = (vl.y + Math.sqrt(D)) / 9.81; if (t < 0.12) return;
    const dvx = (J.x - lp.x) / t - vl.x, dvz = (-RT - lp.z) / t - vl.z, m = Math.hypot(dvx, dvz), k = Math.min(1, (6 * dt) / (m || 1));
    ac.v.add(this.Wd(V(dvx * k, 0, dvz * k)));
  }
  // A bike off a kicker or the mesa: held level and pointed a touch above its flight path (back wheel first), so it
  // doesn't flip over the bars when the front leaves the lip before the back (kern/flight.h levels it too, more gently)
  bikeAir(ac, dt) {
    const vh = Math.hypot(ac.v.x, ac.v.z); if (vh < 4 || ac.up.y < 0) return;
    const pitch = Math.max(-0.5, Math.min(0.5, Math.atan2(ac.v.y, vh) * 0.5)) + 0.05, f = V(ac.v.x / vh * Math.cos(pitch), Math.sin(pitch), ac.v.z / vh * Math.cos(pitch));
    const up = Y.clone().addScaledVector(f, -f.y).normalize(), q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(f.clone().cross(up), up, f.clone().negate()));
    ac.q.slerp(q, Math.min(1, 5 * dt)).normalize(); ac.w.multiplyScalar(Math.max(0, 1 - 8 * dt));
  }
  // The loop's side rails steer you: on its deck the car is held to the middle and pointed along it (a kid can't steer
  // upside down, and the loop steps a lane sideways). Only sideways and yaw: whether you make it over the top is up to
  // your speed.
  guide(ac, dt) {
    const L = this.loopInfo, F = L.guide, lp = this.Lp(ac.x), x = lp.x, y = lp.y, z = lp.z;
    let bi = -1, bd = 49; // (within 7 m: the lead-in catches you anywhere across the track)
    const i0 = L.i == null ? 0 : Math.max(0, L.i - 8), i1 = L.i == null ? F.length : Math.min(F.length, L.i + 9);
    for (let i = i0; i < i1; i++) { const p = F[i].p, d = (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; bi = i; } }
    L.i = bi < 0 ? null : bi;
    if (bi < 2 || bi > F.length - 3 || (!ac.stuntUp && bi >= L.lead)) return; // (on the deck: only with the wheels on it)
    if (bi < L.lead && ac.v.dot(this.Wd(F[bi].t)) < 8) return; // the lead-in only pulls you in when you're going for it
    // like a slot car: turn the car and its velocity together about the deck's normal towards the deck's direction, and
    // ease it back to the middle (no tyre slip, so the tyres don't fight it)
    const f = F[bi], e = (x - f.p.x) * f.b.x + (y - f.p.y) * f.b.y + (z - f.p.z) * f.b.z;
    const fwd = this.Ld(V(0, 0, -1).applyQuaternion(ac.q)), err = Math.asin(clamp(fwd.clone().cross(f.t).dot(f.n), -1, 1));
    const turn = new THREE.Quaternion().setFromAxisAngle(this.Wd(f.n), err * Math.min(1, 10 * dt));
    ac.q.premultiply(turn).normalize(); ac.v.applyQuaternion(turn);
    ac.x.addScaledVector(this.Wd(f.b), -e * Math.min(1, 5 * dt));
  }
  // The catch fence along the bowl's lip: whatever comes up the wall too fast (a motorbike flat out rides right up to
  // the lip, and the wall is lowered under you at the exit) loses its speed outwards and upwards there instead of
  // flying over the top. Every mode: it's a fence. Only for what came in from the bowl's side of it.
  rimCatch(ac, dt) {
    const B = this.bowlInfo, lp = this.Lp(ac.x), x = lp.x + this.XS, z = lp.z, r = Math.hypot(x, z), d = r - RT; // (d: out from the lane's middle)
    if (x > 1 || d < -TW - 2) { ac.bowlIn = false; return; }
    if (d < B.rimA - 3) ac.bowlIn = true;
    if (!ac.bowlIn) return;
    const psi = Math.atan2(z, x), s = clamp((psi < 0 ? -Math.PI / 2 - psi : 1.5 * Math.PI - psi) * RT, 0, B.L), lip = B.env(s) * B.rimY;
    // Arcade and Pilot: no faster than the banking here can carry you round (the wall is lowered towards the exit, and
    // what's left of it can't hold a motorbike flat out): eased off like a rider braking for the bend
    if (ac.assist > 0 && ac.onGround && d > -TW) {
      const e = B.env(s), vmax = Math.sqrt((RT + 5) * 9.81 * (e * 1.73 + 1)), v = ac.v.length(); // (banked at 60 degrees, half way up: plus the tyres' grip)
      if (v > vmax) ac.v.multiplyScalar(Math.max(vmax, v - 14 * dt) / v);
    }
    if (lp.y > lip + 5) return; // (over the fence)
    const k = smoothstep(B.rimA - 1, B.rimA, d); if (k <= 0) return; // (riding the wall below the lip: left alone)
    const rad = this.Wd(V(x / r, 0, z / r)), vr = ac.v.dot(rad), f = k >= 1 ? 1 : Math.min(1, k * 12 * dt);
    const back = lp.y > lip + 0.3 && d > B.rimA - 0.6 ? -3 : 0; // (up on the rim's top: back in over the lip, not along it)
    if (vr > back) ac.v.addScaledVector(rad, (back - vr) * f);
    if (ac.v.y > 0 && lp.y > lip + 0.5 && d > B.rimA - 0.4) ac.v.y *= 1 - f; // (no climbing up the barrier, or on over the lowered lip)
    if (d > B.rimA) ac.x.addScaledVector(rad, B.rimA - d); // (held at the fence)
  }
  // Where a car is on the east turn (park x, z): along it (s, from the end of straight 1), out from the lane's middle (d),
  // the outward and the forward directions (site frame)
  bankAt(x, z) {
    const cx = x - this.XS, r = Math.hypot(cx, z), psi = Math.atan2(z, cx);
    return { cx, r, d: r - RT, s: (Math.PI / 2 - psi) * RT, rad: V(cx / r, 0, z / r), t: V(z / r, 0, -cx / r) };
  }
  // The barrier on top of the east turn's berm, as a catch fence (every mode): what comes up the bank too fast loses its
  // speed outwards and upwards at the top instead of flying over it. Only for what is riding the turn (not the link lane
  // to the canyon jump, which runs on straight from its start).
  bankCatch(ac, dt) {
    const B = this.bankInfo, lp = this.Lp(ac.x), k0 = this.bankAt(lp.x, lp.z), { d, s } = k0;
    if (k0.cx < -1 || s > B.L + 2 || d < -TW - 3 || d > TW + 6) { ac.bankIn = false; return; }
    if (s >= B.f0 && d < TW - 2) ac.bankIn = true;
    if (!ac.bankIn || s < B.f0) return;
    const top = B.top(clamp(s, 0, B.L)), edge = TW - 0.3; // (the vehicle's middle stops short of the barrier)
    if (lp.y > top + 5) return; // (over it: too late)
    const k = smoothstep(edge - 1.5, edge, d); if (k <= 0) return;
    const rad = this.Wd(k0.rad), vr = ac.v.dot(rad), f = k >= 1 ? 1 : Math.min(1, k * 12 * dt);
    if (vr > 0) ac.v.addScaledVector(rad, -vr * f);
    if (ac.v.y > 0 && lp.y > top - 0.5) ac.v.y *= 1 - f; // (no riding up off the top)
    if (d > edge) ac.x.addScaledVector(rad, edge - d);
  }
  // Arcade and Pilot: round the east turn for you. Off the loop flat out with little steering, nothing gets round a 30 m
  // bend by steering alone (the tyres' grip, the steering's speed limit), so like the bowl: the car is turned to run
  // round it, at a line up the bank that suits its speed, no faster than the bank and the tyres could carry it (eased off
  // like a rider braking for the bend). Where the track forks to the canyon jump, holding the steering towards the jump
  // (right) takes the link lane instead.
  bankGuide(ac, dt) {
    if (!(ac.assist > 0)) return;
    const B = this.bankInfo, lp = this.Lp(ac.x), k0 = this.bankAt(lp.x, lp.z), { d, s, r } = k0;
    const fwd = this.Ld(V(0, 0, -1).applyQuaternion(ac.q));
    if (this.link) { // the fork: a held steer towards the jump (from the end of the straight on) picks the link lane
      const fork = k0.cx > -12 && s < B.f0 && Math.abs(lp.z - RT) < TW + 2 && fwd.x > 0.5;
      if (!fork) { if (k0.cx < -12 || s >= B.f0 + 8) ac.forkJump = false; ac.forkHold = 0; }
      else { ac.forkHold = ac.ctl.roll > 0.3 ? (ac.forkHold || 0) + dt : 0; if (ac.forkHold > 0.2) ac.forkJump = true; }
      if (ac.forkJump) return;
    }
    if (k0.cx < 0 || s > B.L || d < -TW - 2 || d > TW + 2) return;
    const nW = ac.stuntUp || Y, n = this.Ld(nW), t = k0.t.clone();
    if (fwd.dot(t) < 0.3) return; // (not going round it, or the wrong way)
    const v = ac.v.length(), bank = B.bank(s), mu = 1.0;
    // no faster than the bank and the tyres can carry you round
    const tb = Math.tan(bank), vmax = Math.sqrt(r * 9.81 * (tb + mu) / Math.max(0.2, 1 - mu * tb));
    if (v > vmax) ac.v.multiplyScalar(Math.max(vmax, v - 14 * dt) / v);
    // aim along the bend, towards a line up the bank that suits the speed (slow: low down, fast: higher up), and come
    // back down to the middle for the exit
    // (the bend goes on to the very end: easing off the turn early sends you straight up the bank as it flattens out)
    const late = smoothstep(B.L - 50, B.L - 30, s), dT = clamp((v - 14) / 4, -2, 3) * (1 - late), end = 1 - smoothstep(B.L - 3, B.L, s);
    t.addScaledVector(k0.rad, -clamp((d - dT) * 0.12, -0.3, 0.3));
    t.addScaledVector(n, -t.dot(n)).normalize();
    // (a bike also gets the bend's own turn rate here: kern/flight.h keeps its yaw rate to its steering, and nobody steers)
    const ff = ac.isBike ? (v / r) * end * dt : 0;
    const err = Math.asin(clamp(fwd.clone().cross(t).dot(n), -1, 1)), turn = new THREE.Quaternion().setFromAxisAngle(nW, err * Math.min(1, 4 * dt * ac.assist / 0.45) + ff);
    ac.q.premultiply(turn).normalize(); ac.v.applyQuaternion(turn);
    // held on the bank as it rises under you (no taking off from it like a kicker)
    const vn = ac.v.dot(nW); if (vn > 0) ac.v.addScaledVector(nW, -vn * Math.min(1, 10 * dt));
    // the velocity too: turned to run along the car (no sliding wide off the bank)
    const fw = V(0, 0, -1).applyQuaternion(ac.q), vf = ac.v.dot(fw), side = ac.v.clone().addScaledVector(fw, -vf).addScaledVector(nW, -ac.v.dot(nW));
    ac.v.addScaledVector(side, -Math.min(1, 6 * dt));
    // and turning at the rate the bend needs (cars: a bike keeps its own yaw rate, kern/flight.h)
    if (!ac.isBike) {
      const qi = ac.q.clone().invert(), wn = ac.w.clone().applyQuaternion(ac.q).dot(nW), want = (vf / r) * end; ac.w.add(nW.clone().multiplyScalar((want - wn) * Math.min(1, 6 * dt)).applyQuaternion(qi));
      // and kept flat on the bank (no rolling over sideways, tall trucks!)
      const up = V(0, 1, 0).applyQuaternion(ac.q), rollErr = Math.asin(clamp(up.clone().cross(nW).dot(fw), -1, 1));
      ac.q.premultiply(new THREE.Quaternion().setFromAxisAngle(fw, rollErr * Math.min(1, 5 * dt))).normalize();
      ac.w.z *= Math.max(0, 1 - 5 * dt);
    }
  }
  // Arcade and Pilot: on the bowl's wall the car is turned to run round it (the bowl is a 180-degree turn you'd have
  // to steer hard into at full speed; kids hit it flat out). How high you ride is still your speed.
  bowlGuide(ac, dt) {
    if (!(ac.assist > 0) || !ac.stuntUp || ac.stuntUp.y > 0.97) return;
    const lp = this.Lp(ac.x), x = lp.x + this.XS, z = lp.z, r = Math.hypot(x, z);
    if (x > 0 || r < RT || r > RT + 16) return;
    const nW = ac.stuntUp, n = this.Ld(nW), t = V(z / r, 0, -x / r), psi = Math.atan2(z, x); // (round from psi = -pi/2 via pi to pi/2)
    const out = z > 0 && psi < Math.PI ? smoothstep(1.4, 0.3, psi - Math.PI / 2) : 0; // coming up to the exit: back down off the wall
    // ride the wall where the banking suits your speed (slow: low down, flat out: high up), and come down for the exit
    const bank = Math.acos(clamp(n.y, -1, 1)), eq = Math.atan(ac.v.lengthSq() / (r * 9.81));
    t.addScaledVector(V(-x / r, 0, -z / r), clamp((bank - eq) * 0.8, -0.3, 0.4) * (1 - out) + 0.6 * out * clamp((r - RT - 1) / 6, 0, 1));
    t.addScaledVector(n, -t.dot(n)).normalize();
    const fwd = this.Ld(V(0, 0, -1).applyQuaternion(ac.q));
    if (fwd.dot(t) < 0.3) return; // (not going round it)
    const err = Math.asin(clamp(fwd.clone().cross(t).dot(n), -1, 1)), turn = new THREE.Quaternion().setFromAxisAngle(nW, err * Math.min(1, 4 * dt * ac.assist / 0.45));
    ac.q.premultiply(turn).normalize(); ac.v.applyQuaternion(turn);
    // turning at the rate the bend needs (and not at all as you leave it: no slide off sideways at the exit)
    // (the bend goes on to the end of the bowl: easing off the turn early sends a fast car straight up the lowered wall
    // and over its lip, so only let go in the last few degrees)
    const late = z > 0 && psi < Math.PI ? smoothstep(0.3, 0.05, psi - Math.PI / 2) : 0;
    const qi = ac.q.clone().invert(), wn = ac.w.clone().applyQuaternion(ac.q).dot(nW), want = (ac.v.length() / r) * (1 - late);
    ac.w.add(nW.clone().multiplyScalar((want - wn) * Math.min(1, 6 * dt)).applyQuaternion(qi));
    // and it keeps you flat on the wall (no tipping over sideways, tall trucks!), coming level with it as it flattens out
    const up = V(0, 1, 0).applyQuaternion(ac.q), f2 = V(0, 0, -1).applyQuaternion(ac.q), rollErr = Math.asin(clamp(up.clone().cross(nW).dot(f2), -1, 1));
    ac.q.premultiply(new THREE.Quaternion().setFromAxisAngle(f2, rollErr * Math.min(1, 5 * dt))).normalize();
    ac.w.z *= Math.max(0, 1 - 5 * dt);
  }
}
class Leap extends Pads {
  reset() { const st = this.st; if (st.phase !== 'idle') { st.phase = 'idle'; st.chute = null; } }
  drive(ac, dt) {
    const P = this.P, lp = ac.isCar && !ac.dead ? this.Lp(ac.x) : null;
    if (!lp || lp.x < P.runStart - 60 || lp.x > P.runEnd + 60 || Math.abs(lp.z) > 400) { this.reset(); this.chuteUpdate(ac, dt); return null; }
    const st = this.st, msgs = [], fwd = V(0, 0, -1).applyQuaternion(ac.q), fl = this.Ld(fwd), vl = this.Ld(ac.v);
    const onRun = lp.x < LIP + 1 && lp.x > P.runStart - 5 && Math.abs(lp.z) < 12, onOut = lp.x > P.gap && lp.x < P.runEnd + 5 && Math.abs(lp.z) < 14;
    if (ac.onGround) {
      this.boostPads(ac, dt, fwd, msgs);
      if (st.phase === 'air') { // down: on the landing ramp, or somewhere else
        if (onOut && lp.y > P.yB - 3) {
          st.phase = 'landed'; st.chute = 'brake'; st.open = 0;
          msgs.push({ center: 'YOU MADE IT!' }, { toast: `DAREDEVIL! ${Math.round(lp.x - st.x0)} m over the canyon`, good: true });
        } else st.phase = 'done';
      } else if (st.phase === 'rescue') { st.phase = 'done'; st.chuteT = 1.5; }
      if (onRun && st.phase !== 'landed') st.phase = 'run';
      if ((st.phase === 'run' && onRun) || (st.phase === 'landed' && onOut)) this.lane(ac, dt, fl, lp);
      if (st.phase === 'landed') { // the brake parachute: pulls you down to a crawl on the run-out
        const s = ac.v.length();
        const room = Math.max(8, P.runEnd - 25 - lp.x), dec = Math.max(22, (s * s) / (2 * room)); // (harder when a big jump came down far along it)
        if (s > 5) ac.v.multiplyScalar(Math.max(5, s - dec * dt) / s); // (more than any engine can push against)
        else if (st.chute === 'brake') { st.chute = null; st.phase = 'done'; msgs.push({ toast: 'Stopped by the parachute. What a jump!', good: true }); }
      }
    } else {
      if (st.phase === 'run' && lp.x > LIP - 6 && vl.x > 5) { st.phase = 'air'; st.x0 = lp.x; st.vy = vl.y; st.peak = false; st.k = vl.length() / P.v; st.vt = this.flightSpeed(st.k); } // (k: the launch speed against the plan's; vt: the flight it's guided along)
      if (st.phase === 'air') {
        if (!st.peak && st.vy > 0 && vl.y <= 0) { st.peak = true; msgs.push({ slowmo: 1.8, center: 'DAREDEVIL!' }); } // over the top: slow motion
        st.vy = vl.y;
        if (lp.y < Math.min(0, P.yB) - 30) { st.phase = 'rescue'; st.chute = 'rescue'; st.open = 0; msgs.push({ center: 'PARACHUTE!' }); }
        else this.airGuide(ac, dt, lp, vl);
      }
      if (st.phase === 'rescue') this.rescue(ac, dt);
    }
    this.chuteUpdate(ac, dt);
    return msgs.length ? msgs : null;
  }
  // the rails of the run-up, the ramp and the run-out: pointed along the lane and eased back to its middle
  // (on the run-up you pick your line, on the rocket strip or beside it: only kept on the deck and, unless you're steering,
  // pointed down it; on the ramp and the run-out, held straight and eased in to the middle)
  lane(ac, dt, fl, lp) {
    if (fl.x < 0.5 || ac.v.length() < 6) return;
    const P = this.P, ramp = lp.x > P.ramp0 - 8 || lp.x > P.gap, funnel = !ramp && lp.x > P.ramp0 - 60, steer = Math.abs(ac.ctl?.roll || 0), free = !ramp && !funnel && steer > 0.15;
    const err = Math.asin(clamp(fl.clone().cross(V(1, 0, 0)).y, -1, 1)), turn = new THREE.Quaternion().setFromAxisAngle(Y, err * Math.min(1, (free ? 0 : ramp || funnel ? 4 : 2.5) * dt));
    ac.q.premultiply(turn).normalize(); ac.v.applyQuaternion(turn);
    // kept on the deck; over the last 60 m funnelled in to the ramp (no sliding wide into its side at full speed)
    const keep = ramp ? (lp.x > P.gap ? 0 : 3.5) : 7 - 2.5 * clamp((lp.x - P.ramp0 + 60) / 50, 0, 1), over = Math.sign(lp.z) * Math.max(0, Math.abs(lp.z) - keep);
    const side = this.Wd(V(0, 0, 1)), k = ramp || funnel ? 6 : 2;
    ac.x.addScaledVector(side, -over * Math.min(1, k * dt));
    if (over !== 0) { const vs = ac.v.dot(side); if (vs * over > 0) ac.v.addScaledVector(side, -vs * Math.min(1, k * dt)); } // (and no drifting further out)
  }
  // In the air: nudge the flight back onto the planned path (its height, climb and speed at this point of the jump),
  // which comes down along the landing ramp, and keep the car level and pointed along its flight path, wheels down.
  // Limited (7 m/s^2, 4.5 in Simulator): a car that missed the rocket strip still falls short.
  // Faster than the plan (a long run-up): a free, bigger flight, only kept off the far end of the run-out and caught
  // softly as it comes down. Much slower (you rode beside the rocket strip): no help, into the canyon.
  // the flight from the lip at speed v: its height at x (in the jump's frame)
  flyY(v, x) { const c = Math.cos(THETA); return HK + (x - LIP) * Math.tan(THETA) - (G * (x - LIP) ** 2) / (2 * v * v * c * c); }
  flySlope(v, x) { const c = Math.cos(THETA); return Math.tan(THETA) - (G * (x - LIP)) / (v * v * c * c); }
  // the flight a launch is guided along: the plan's (down along the landing ramp) near the planned speed, a bigger one
  // when faster, but coming down no further than 130 m from the run-out's end (room for the parachute) and still on the
  // landing ramp's curve, 25 m short of its foot (it flies on ~10 m past the guided flight: landing past the curve, flat
  // onto the deck nose down, a monster truck rears up; how far along the curve ends depends on how far up the far rim is)
  flightSpeed(k) {
    const P = this.P; if (k < 1.09) return P.v;
    const xMax = Math.min(P.runEnd - 130, this.landEnd - 25), c = Math.cos(THETA), lands = (v) => { const a = (G / (2 * v * v * c * c)), b = Math.tan(THETA), d = HK - P.yB; return LIP + (b + Math.sqrt(b * b + 4 * a * d)) / (2 * a); };
    let lo = P.v, hi = k * P.v; if (lands(hi) <= xMax) return hi;
    for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (lands(m) > xMax) hi = m; else lo = m; }
    return lo;
  }
  airGuide(ac, dt, lp, vl) {
    const P = this.P, st = this.st, k0 = st.k ?? 1, vt = st.vt ?? P.v, lim = (ac.assist > 0 ? 7 : 4.5) * dt;
    const ys = (x) => (x < this.landEnd ? this.landY(x) : P.yB), far = lp.x > P.gap + 3, h = far ? lp.y - ys(lp.x) : Infinity;
    if (k0 > 0.8 && (vt === P.v ? lp.x < P.xT - 2 : h > 22)) {
      const vx = vt * Math.cos(THETA), vy = this.flySlope(vt, lp.x) * vx + 1.5 * (this.flyY(vt, lp.x) + 0.9 - lp.y);
      const dvx = vx - vl.x, dvy = vy - vl.y, dvz = -0.8 * lp.z - vl.z, m = Math.hypot(dvx, dvy, dvz), k = m > lim ? lim / m : 1;
      ac.v.add(this.Wd(V(dvx * k, dvy * k, dvz * k)));
    }
    // a bigger flight's soft catch: the last 25 m down onto the landing ramp or the run-out, no faster than it can take
    if (vt > P.v && far && vl.y < 0 && h < 25) {
      const sl = (ys(lp.x + 1) - ys(lp.x - 1)) / 2, ok = sl * vl.x - (3 + 0.8 * Math.max(0, h));
      if (vl.y < ok) ac.v.y += (ok - vl.y) * Math.min(1, 5 * dt);
    }
    const f = ac.v.clone().normalize(), up = Y.clone().addScaledVector(f, -f.y).normalize(), right = f.clone().cross(up);
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, f.clone().negate()));
    ac.q.slerp(q, Math.min(1, 3 * dt)).normalize(); ac.w.multiplyScalar(Math.max(0, 1 - 6 * dt));
  }
  // the rescue parachute: down gently (7 m/s), level. (Its pull holds the fall against gravity too: easing towards 7 m/s
  // alone settled where gravity's pull matched it, at 10 m/s)
  rescue(ac, dt) {
    if (ac.v.y < -7) ac.v.y = Math.min(-7, ac.v.y + (-7 - ac.v.y) * Math.min(1, 3 * dt) + G * dt);
    ac.v.x *= Math.max(0, 1 - 0.7 * dt); ac.v.z *= Math.max(0, 1 - 0.7 * dt);
    const fw = V(0, 0, -1).applyQuaternion(ac.q); fw.y = 0; if (fw.lengthSq() < 1e-4) fw.set(0, 0, -1); fw.normalize();
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(fw.clone().cross(Y), Y, fw.clone().negate()));
    ac.q.slerp(q, Math.min(1, 2 * dt)).normalize(); ac.w.multiplyScalar(Math.max(0, 1 - 4 * dt));
  }
  chuteUpdate(ac, dt) {
    const st = this.st, m = this.chute;
    if (st.chuteT > 0) { st.chuteT -= dt; if (st.chuteT <= 0) st.chute = null; }
    if (!st.chute || ac.dead) { m.visible = false; st.open = 0; return; }
    st.open = Math.min(1, st.open + dt * 2.5);
    const v = ac.v.lengthSq() > 1 ? ac.v.clone().normalize() : V(0, 0, -1).applyQuaternion(ac.q);
    if (st.chute === 'brake') { m.position.copy(ac.x).addScaledVector(v, -1.6); m.lookAt(m.position.clone().addScaledVector(v, -10).add(V(0, 1.2, 0))); m.scale.setScalar(0.25 + 0.75 * st.open); }
    else { m.position.copy(ac.x).add(V(0, 0.6, 0)); m.lookAt(m.position.clone().add(V(0, 10, 0))); m.scale.setScalar((0.25 + 0.75 * st.open) * 2); }
    m.visible = true;
  }
}
class Water {
  // Pilot); a stranded one pushed back in; big air, splashdowns, the hoop, the slalom and the waterfall told.
  drive(ac, dt) {
    if (ac.dead || !this.inside(ac.x.x, ac.x.z, 40)) { this.st.delete(ac); return null; }
    if (!ac.isBoat && !(ac._floats ??= ac.parts.some((p) => p.gear?.float))) return null;
    let st = this.st.get(ac); if (!st) this.st.set(ac, (st = { air: 0, ramp: null, maxY: 0, boost: 0, gate: -1, hits: 0, stuck: 0, prev: this.Lp(ac.x), peak: false }));
    const msgs = [], lp = this.Lp(ac.x), vl = this.Ld(ac.v), fwd = V(0, 0, -1).applyQuaternion(ac.q), wet = ac.boat ? ac.boat.wet : ac.onGround ? 1 : 0;
    const onRamp = this.ramps.find((r) => lp.x > r.x0 - 1 && lp.x < r.xb + 1 && Math.abs(lp.z - r.z) < r.w + 1.5 && lp.y > -2);
    const grounded = ac.onGround, dry = wet < 0.01;
    // the boost: up to its speed (on the strip and on up the ramp), along the way you're pointing
    for (const Z of this.zones) {
      if (!grounded || lp.x < Z.x0 || lp.x > Z.x1 || Math.abs(lp.z - Z.z) > Z.w || this.Ld(fwd).x < 0.7) continue;
      const v = ac.v.dot(fwd); if (v < Z.target) { ac.v.addScaledVector(fwd, Math.min(Z.target - v, Z.push * dt)); if (st.boost <= 0) msgs.push({ center: 'BOOST!' }); st.boost = 1.5; }
    }
    st.boost -= dt;
    if (grounded && dry && onRamp) { st.ramp = onRamp; st.air = 0; st.maxY = lp.y; st.peak = false; }
    if (!grounded && dry) { // in the air
      st.air += dt; st.maxY = Math.max(st.maxY, lp.y);
      if (st.ramp) {
        if (ac.isBoat && ac.assist > 0) this.airHold(ac, dt);
        if (st.ramp.name === 'mega' && !st.peak && vl.y <= 0 && st.air > 0.3) { st.peak = true; msgs.push({ center: 'MEGA JUMP!', slowmo: 1.3 }); }
      }
    } else if (!dry) { // back in the water
      if (st.ramp && st.air > 0.5) {
        const up = ac.up.y;
        msgs.push({ toast: `BIG AIR! ${st.air.toFixed(1)} s · ${Math.max(0, st.maxY).toFixed(1)} m up`, good: true });
        if (st.air > 0.9) msgs.push({ center: up > 0.7 ? 'SPLASHDOWN!' : 'SPLAT!', splash: ac.x.clone().setY(this.O.y + 0.2), power: Math.min(14, 4 + st.air * 4) });
      }
      st.air = 0; st.ramp = null; st.peak = false;
    }
    // stranded high and dry on a ramp or the island (its motor can't reach the water): slid back in, the way it points
    const stranded = grounded && dry && ac.v.length() < 1.5 && lp.y > -0.5;
    st.stuck = stranded ? st.stuck + dt : 0;
    if (st.stuck > 1.5) { const f = V(fwd.x, 0, fwd.z).normalize(); ac.v.addScaledVector(f, 5).y += 1.5; st.stuck = 0; msgs.push({ toast: 'Pushed back into the water!' }); }
    // crossing things: the hoop, the slalom gates, the waterfall
    const p0 = st.prev, cross = (x) => (p0.x < x) !== (lp.x < x), at = (x, k) => (p0[k] + (lp[k] - p0[k]) * ((x - p0.x) / (lp.x - p0.x || 1e-6)));
    for (const H of this.hoops) if (cross(H.x) && Math.hypot(at(H.x, 'z') - H.z, at(H.x, 'y') - H.yc) < H.R - 0.3) msgs.push({ center: dry ? 'HOOP JUMP!' : 'THROUGH THE HOOP!' });
    for (const F of this.falls) if (cross(F.x) && Math.abs(at(F.x, 'z') - F.z) < F.w && at(F.x, 'y') < F.h) {
      msgs.push({ center: 'SPLASH!', splash: ac.x.clone(), power: 9 });
      for (let k = -1; k <= 1; k++) msgs.push({ splash: this.W(V(F.x, 0.3, at(F.x, 'z') + k * 2)), power: 6 });
    }
    this.gates.forEach((G, i) => {
      if (!(p0.x < G.x && lp.x >= G.x)) return; // (going down the lane)
      const ok = Math.abs(at(G.x, 'z') - G.zc) < G.half;
      if (i === 0) { st.gate = 1; st.hits = ok ? 1 : 0; return; } // (into the slalom: counting)
      if (st.gate !== i) return;
      st.gate = i + 1; if (ok) st.hits++;
      if (i === this.gates.length - 1) msgs.push(st.hits === this.gates.length ? { center: 'PERFECT SLALOM!', toast: `Slalom: all ${st.hits} gates!`, good: true } : { toast: `Slalom: ${st.hits} of ${this.gates.length} gates` });
    });
    st.prev = lp;
    return msgs.length ? msgs : null;
  }
  // In the air off a ramp (Arcade, Pilot): eased level with the flight path, the nose a touch up, wings level, its
  // spin damped, so it comes down flat on its hull (a nose-heavy hull would dive off the lip; one hit off-centre would
  // roll). How far and how high it flies is its speed's.
  airHold(ac, dt) {
    const vh = Math.hypot(ac.v.x, ac.v.z); if (vh < 4 || ac.up.y < 0) return;
    const pitch = clamp(Math.atan2(ac.v.y, vh) * 0.4, -0.3, 0.3) + 0.06, f = V((ac.v.x / vh) * Math.cos(pitch), Math.sin(pitch), (ac.v.z / vh) * Math.cos(pitch));
    const up = Y.clone().addScaledVector(f, -f.y).normalize(), q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(f.clone().cross(up), up, f.clone().negate()));
    ac.q.slerp(q, Math.min(1, 3 * ac.assist * dt)).normalize(); ac.w.multiplyScalar(Math.max(0, 1 - 6 * dt));
  }
}
export const old = {
  stunt: (s) => on(s, Stunt, { boostPads: Pads.prototype.boostPads, st: { air: 0, upside: false }, loopInfo: { ...s.loopInfo, i: null }, la: null }),
  leap: (s) => on(s, Leap, { boostPads: Pads.prototype.boostPads, st: { phase: 'idle', chute: null, open: 0 }, chute: new THREE.Object3D() }),
  water: (s) => on(s, Water, { st: new WeakMap() }),
};
