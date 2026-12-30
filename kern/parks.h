// The stunt park, the canyon jump and the water park, driven through: what pushes, guides and catches a vehicle in them, and what is said of it (src/stuntPark.js, evelJump.js and
// waterPark.js put them in the World; tools/models/parks builds their models and says where everything in them is).
// Each stands in a frame of its own: x along it, z across, y up. A vehicle is moved on by them after its own step, a call a step.
//   stunt park   a course of four lanes and four banked turns (sitePlans.h): boost pads, the loop, jumps, a wall ride. Nothing here steers a vehicle, slows it or holds it on: what it does on the course is the
//                course's shape, its tyres and its driver. In the air the stick turns it over (Stunt::air_); let go, and in Arcade and Pilot it comes level with its flight for the landing
//   canyon jump  a run-up with a rocket strip, the ramp, the flight, the landing ramp, a run-out with a brake parachute
//   water park   ramps with a boost strip before them, a hoop, a slalom, a waterfall
#pragma once
#include "flight.h"
namespace game {
// what is said of a drive through them: these follow the vehicle's own events (V_*, flight.h)
enum { P_BOOST = V_PLANESTEER + 1, P_AIR, P_LOOP, P_TRY, P_OVER, P_JUMPED, P_CHUTE, P_STOPPED, P_MEGA, P_DOWN, P_PUSHED, P_HOOP, P_FALLS, P_SLALOM, P_TRICK, P_FIRE };
static const V3 UPW = {0, 1, 0};
static inline Qt evened(Qt q) { const double l = sq(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w), k = l > 0 ? 1 / l : 0; return l > 0 ? Qt{q.x * k, q.y * k, q.z * k, q.w * k} : Qt{0, 0, 0, 1}; }
// from a towards b, t of the way round
static Qt slerp(Qt a, Qt b, double t) {
  if (t <= 0) return a; if (t >= 1) return b; double c = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w; if (c < 0) { b = {-b.x, -b.y, -b.z, -b.w}; c = -c; } if (c >= 1) return a;
  const double s2 = 1 - c * c; double p = 1 - t, r = t; if (s2 > 2.220446049250313e-16) { const double s = sq(s2), h = jatan2(s, c); p = fsin((1 - t) * h) / s; r = fsin(t * h) / s; }
  return evened({a.x * p + b.x * r, a.y * p + b.y * r, a.z * p + b.z * r, a.w * p + b.w * r});
}
static inline Qt facing(V3 f, V3 up) { return turnOf(cross(f, up), up, f * -1); } // (nose along f)
static inline V3 upright(V3 f) { return unit(UPW + f * -f.y); } // (the way up that goes with it, wings level)
struct Ride { // the vehicle, while it's pushed about
  Head& h; V3 x, v, w; Qt q; Ride(Head& H) : h(H), x(V(H, x)), v(V(H, v)), w(V(H, w)), q{H.qx, H.qy, H.qz, H.qw} {}
  void keep() { h.xx = x.x; h.xy = x.y; h.xz = x.z; h.vx = v.x; h.vy = v.y; h.vz = v.z; h.wx = w.x; h.wy = w.y; h.wz = w.z; h.qx = q.x; h.qy = q.y; h.qz = q.z; h.qw = q.w; }
  V3 fwd() const { return rot({0, 0, -1}, q); } V3 up() const { return rot(UPW, q); } bool on() const { return h.onGround != 0; } bool car() const { return h.isCar != 0; } bool bike() const { return h.isBike != 0; }
  void turn(V3 axis, double a) { const Qt t = turnAbout(axis, a); q = evened(mul(t, q)); v = rot(v, t); } // (it and the way it goes, together: no slip for the tyres to fight)
  void level(V3 f, double k, double damp) { q = evened(slerp(q, facing(f, upright(f)), lo(1, k))); w = w * hi(0, 1 - damp); }
};
struct Boost { V3 a, t, r; double L, w, target, push, add; i32 cap, exact, rumble, msg; double glow; };
struct Place {
  V3 O; double cs, sn; Boost* B; i32 nB, pad;
  V3 L(V3 p) const { const double dx = p.x - O.x, dz = p.z - O.z; return {dx * cs - dz * sn, p.y - O.y, dx * sn + dz * cs}; } V3 Ld(V3 d) const { return {d.x * cs - d.z * sn, d.y, d.x * sn + d.z * cs}; }
  V3 G(V3 p) const { return O + Gd(p); } V3 Gd(V3 d) const { return {d.x * cs + d.z * sn, d.y, d.z * cs - d.x * sn}; } // (its own frame's point, way -> the world's)
  void cool(double dt) { for (int k = 0; k < nB; k++) B[k].glow *= fexp(-dt * 3); }
  void boosts(Ride& A, double dt, V3 fwd) {
    for (int k = 0; k < nB; k++) {
      Boost& b = B[k]; const V3 d = A.x - b.a; const double s = dot(d, b.t); if (s < 0 || s > b.L || ab(dot(d, b.r)) > b.w || ab(d.y) > 3 || dot(fwd, b.t) < 0.7) continue; const double v = dot(A.v, fwd);
      const auto go = [&](double p) { A.v = A.v + fwd * lo(b.target - v, p * dt); if (b.glow < 0.2) ev(P_BOOST).a[0] = b.msg; b.glow = 1; };
      if (b.add != 0) { if (v < b.target) go(b.add); continue; } // (a steady push on top of your own speed, up to a ceiling: the faster you come in, the faster you go out)
      if (v < b.target && !b.rumble) go(b.push); else if (b.cap && v > b.target + (b.exact ? 0 : 1)) A.v = A.v + fwd * -lo(v - b.target - (b.exact ? 0 : 1), (b.exact ? 30 : 12) * dt); // (too fast for what's next: it holds you back)
    }
  }
};

// ---- the stunt park
struct Stunt : Place {
  struct Rail { V3 p, t, b, n; };
  // padx, padz: how far its ground reaches; the wall ride (its turn's middle bx, bz, how round: bR, its wall's reach: rimA); the bus jump: from its lip jx0 to the end of its landing jx1, at z = jz, the ring's middle (rx, ry), how round: rR
  double padx, padz, bx, bz, bR, rimA, jx0, jx1, jz, rx, ry, rR; i32 nR, top; Rail* R; // (R: the loop's deck, along its middle; top: which is its highest)
  double air, flip, spin; V3 was; double rose; i32 upside, bowlIn, at, high; // (rose: how fast it was going up as it left the ground)
  // (air: how long it's been up; flip, spin: how far it has turned over and round since; was: where it was; at: which of the loop's places it's at, or -1; high: fell off something high, not off a jump)
  struct { i32 on, maxI; double t, entry, top, least, g, off, offT, lost, pen; } go; // (a go at the loop)
  void reset() { air = flip = spin = 0; upside = bowlIn = 0; at = -1; go.on = 0; cool(1e3); }
  bool inside(V3 l, double m) const { return ab(l.x) < padx + m && ab(l.z) < padz + m; }
  void drive(Ride& A, double dt) {
    const V3 here = L(A.x); if (!A.car() || A.h.dead != 0 || !inside(here, 20)) { air = 0; at = -1; return; }
    const V3 up = A.up(), fwd = A.fwd(); near(here);
    if (A.on()) {
      boosts(A, dt, fwd); if (air > 0.35) down(up); air = flip = spin = 0;
      { const double x = here.x - bx, z = here.z - bz, r = hyp2(x, z); bowlIn = x < 2 && r > bR - 9 && r < bR + rimA + 2; }
      if (up.y < -0.6 && A.h.hasStunt != 0) upside = 1; if (upside && up.y > 0.8) { upside = 0; ev(P_LOOP); } // (on the wheels, upside down: in the loop)
    } else {
      if (air == 0) { was = here; rose = A.v.y; } air += dt; if (air > 3) upside = 0; const double f = A.w.x * dt, y = A.w.y * dt; flip += f; spin += y; airborne(A, dt);
      if (was.x > rx && here.x <= rx && ab(here.z - jz) < rR && hyp2(here.z - jz, here.y - ry) < rR) ev(P_FIRE); // (through the ring of fire)
      was = here;
    }
    track(A, dt);
  }
  // down again: how long it was up, and what it did there
  void down(V3 up) {
    if (up.y < 0.5) return; const double turns = ab(flip) / (2 * PI), round = ab(spin) / (2 * PI); const int n = (int)(turns + 0.35), m = (int)(round * 2 + 0.3); // (on its wheels: what it hasn't quite finished turning, the landing does)
    if (air > 1) { Ev& e = ev(P_AIR); e.a[0] = air; e.a[1] = -1; }
    if (n || m > 0) { Ev& e = ev(P_TRICK); e.a[0] = n; e.a[1] = flip > 0; e.a[2] = m * 180; e.a[3] = air; }
  }
  // In the air: the stick turns it over, back (pulled) or forward (pushed), and round. Let go, in Arcade and Pilot, it comes level with its flight, the nose a touch up: down on its wheels. A turn begun is finished first
  // The wheel, on an ordinary jump, only straightens it for the landing; on one of a second and a half and more it spins it, as fast as it is held over
  static constexpr double LONG = 7;
  void airborne(Ride& A, double dt) {
    if (air < 0.12) return; Head& h = A.h; const double p = h.pitch, r = h.roll; const bool held = ab(p) > 0.25 || ab(r) > 0.25;
    if (held) { const double k = lo(1, 7 * dt); A.w.x += (p * 6.2 - A.w.x) * k; const double turn = r * (rose > LONG ? 0.5 + 4.5 * ab(r) : 0.5); A.w.y += (-turn - A.w.y) * k; A.w.z *= 1 - lo(1, 5 * dt); return; }
    if (h.assist <= 0) return; const double s = sq(A.v.x * A.v.x + A.v.z * A.v.z); if (s < 4) return; const V3 up = A.up(), f = A.fwd();
    if (up.y < 0.35 && ab(A.w.x) > 1) { A.w.x += (sgn(A.w.x) * 6.2 - A.w.x) * lo(1, 7 * dt); return; } // (over on its back: it goes on round)
    const double a = clampd(jatan2(A.v.y, s) * 0.5, -0.5, 0.5) + 0.05; V3 to = {f.x, 0, f.z}; const double l = len(to); if (l < 0.1) return; to = to * (1 / l); const double c = dot(to, V3{A.v.x, 0, A.v.z}) / s, way = c > 0 ? 1 : -1; // (level the way it points: straightening it is the driver's)
    A.level({to.x * fcos(a), fsin(a) * way, to.z * fcos(a)}, 4 * dt, 6 * dt);
  }
  // which of the loop's places it's at (within 5 m of its deck's middle)
  void near(V3 p) { int b = -1; double bd = 25; const int i0 = at < 0 ? 0 : (int)hi(0, at - 8), i1 = at < 0 ? nR : (int)lo(nR, at + 9); for (int i = i0; i < i1; i++) { const V3 e = R[i].p - p; const double d = dot(e, e); if (d < bd) { bd = d; b = i; } } at = b; }
  // Which feature a vehicle at p is at, for the numbers kept (o: the feature (0 none: outside; loop, loop_entry, bus_jump, wall_ride, ramp, track), x, z in the park, how far round the loop)
  void where(V3 p, double* o) const {
    const V3 l = L(p); o[0] = o[1] = o[2] = o[3] = 0; if (!inside(l, 20)) return; o[1] = jround(l.x); o[2] = jround(l.z);
    int b = -1; double bd = 36; for (int i = 0; i < nR; i++) { const V3 e = R[i].p - l; const double d = dot(e, e); if (d < bd) { bd = d; b = i; } } if (b >= 0) { o[0] = b < 4 ? 2 : 1; o[3] = (double)b / (nR - 1); return; }
    if (l.x <= jx0 + 14 && l.x >= jx1 && ab(l.z - jz) < 12) { o[0] = 3; return; } const double x = l.x - bx, r = hyp2(x, l.z - bz); o[0] = x < 0 && r > bR - 2 && r < bR + rimA + 6 ? 4 : l.y > 0.8 ? 5 : 6;
  }
  // One go at the loop, for the numbers kept of it: how far round, the speeds, the g, time off the deck, and how it ended
  void track(Ride& A, double dt) {
    const Head& h = A.h; const bool on = A.on() && at >= 0 && A.h.hasStunt != 0; const double v = len(A.v);
    if (!go.on) { if (on && at < top - 30 && dot(Ld(A.v), R[at].t) > 2) go = {1, at, 0, v, __builtin_nan(""), v, ab(h.g), 0, 0, h.sLost, h.deepPens}; return; }
    go.t += dt; go.g = hi(go.g, ab(h.g)); if (on) { if (at > go.maxI) go.maxI = at; go.least = lo(go.least, v); if (go.top != go.top && at >= top) go.top = v; } if (!A.on()) { go.off += dt; go.offT += dt; } else go.off = 0;
    const int how = h.dead != 0 ? 0 : go.maxI >= nR - 4 ? 1 : go.off > 0.5 ? 2 : on && at < go.maxI - 10 ? 3 : A.on() && at < 0 ? 4 : go.t > 12 ? 5 : -1; if (how < 0) return; go.on = 0;
    Ev& e = ev(P_TRY); const double a[11] = {(double)how, (double)go.maxI / (nR - 1), go.entry, go.top, go.least, v, go.g, go.offT, go.t, h.sLost - go.lost, h.deepPens - go.pen}; memcpy(e.a, a, sizeof a); e.a[11] = A.up().y;
  }
};

// ---- the canyon jump
struct Leap : Place {
  enum { IDLE, RUN, AIR, LANDED, DONE, RESCUE }; enum { NONE, BRAKE, GENTLE };
  double runStart, runEnd, ramp0, gap, yB, xT, v0, HK, TH, LIP, RL, landEnd; // (its flight: planned speed v0 off a lip HK up at angle TH; down at xT; the landing ramp's curve, RL round, to landEnd)
  i32 phase, chute, peak, pad3; double open, chuteT, x0, vy, k, vz;
  void reset() { phase = IDLE; chute = NONE; open = chuteT = 0; seen = 0; }
  // the flight from the lip at speed v: its height, and how steep it is, at x
  double flyY(double v, double x) const { const double c = fcos(TH), a = x - LIP; return HK + a * ftan(TH) - GR * a * a / (2 * v * v * c * c); } double slope(double v, double x) const { const double c = fcos(TH); return ftan(TH) - GR * (x - LIP) / (v * v * c * c); }
  double landY(double x) const { if (x <= xT) return flyY(v0, x) - 0.35 - 0.012 * (xT - x) * (xT - x); const double a = x - landEnd; return yB + RL - sq(hi(0, RL * RL - a * a)); } // (just under the flight to the touchdown point, then curving down to the run-out)
  double under(double x) const { return x < landEnd ? landY(x) : yB; }
  void drive(Ride& A, double dt) {
    const V3 p = L(A.x); if (!A.car() || A.h.dead != 0 || p.x < runStart - 60 || p.x > runEnd + 60 || ab(p.z) > 400) { if (phase != IDLE) { phase = IDLE; chute = NONE; } parachute(A, dt); return; }
    const V3 fwd = A.fwd(), vl = Ld(A.v); const bool run = p.x < LIP + 1 && p.x > runStart - 5 && ab(p.z) < 12, out = p.x > gap && p.x < runEnd + 5 && ab(p.z) < 14;
    if (A.on()) {
      boosts(A, dt, fwd);
      if (phase == AIR) { if (out && p.y > yB - 3) { phase = LANDED; chute = BRAKE; open = 0; ev(P_JUMPED).a[0] = p.x - x0; } else phase = DONE; } else if (phase == RESCUE) { phase = DONE; chuteT = 1.5; }
      if (run && phase != LANDED) phase = RUN;
      if (phase == LANDED) { // the brake parachute: down to a crawl on the run-out (harder when a big jump came down far along it; more than any engine can push against)
        const double s = len(A.v), room = hi(8, runEnd - 25 - p.x), dec = hi(22, s * s / (2 * room)); if (const V3 to = A.v * (1 / hi(s, 1)); s > 3 && A.fwd().y < to.y - 0.08) A.level(to, 4 * dt, 5 * dt); /* (it pulls at the tail: the brakes stamped on don't tip it over its nose) */ if (s > 5) A.v = A.v * (hi(5, s - dec * dt) / s); else if (chute == BRAKE) { chute = NONE; phase = DONE; ev(P_STOPPED); }
      }
    } else {
      if (phase == RUN && p.x > LIP - 6 && vl.x > 5) { phase = AIR; x0 = p.x; vy = vl.y; peak = 0; k = len(vl) / v0; vz = vl.z; } // (k: the launch speed against the plan's)
      if (phase == AIR) { if (!peak && vy > 0 && vl.y <= 0) { peak = 1; ev(P_OVER); } vy = vl.y; if (p.y < lo(0, yB) - 30) { phase = RESCUE; chute = GENTLE; open = 0; ev(P_CHUTE); } else guide(A, dt, p, vl); }
      if (phase == RESCUE) down(A, dt);
    }
    parachute(A, dt);
  }
  // In the air. At the planned speed or too slow by up to a quarter: carried on and up (the air holds a car back) onto the planned flight, never to either side (at up to 7 m/s²); slower than that it falls short. Too fast: it flies on, as far as it goes. Coming down
  // over the far side it is caught softly, and it is kept level and pointed the way it flies
  static constexpr double SLOW = 0.75;
  void guide(Ride& A, double dt, V3 p, V3 vl) {
    const bool far = p.x > gap + 3; const double h = far ? p.y - under(p.x) : INF;
    if (k > SLOW && k < 1.1 && p.x < xT - 2) { const double most = 7 * dt, vx = v0 * fcos(TH), up = slope(v0, p.x) * vx + 1.5 * (flyY(v0, p.x) + 0.9 - p.y); const V3 d = {hi(0, vx - vl.x), hi(0, up - vl.y), 0}; const double m = len(d); A.v = A.v + Gd(d * (m > most ? most / m : 1)); }
    if (far && vl.y < 0 && h < 25) { const double ok = (under(p.x + 1) - under(p.x - 1)) / 2 * vl.x - (3 + 0.8 * hi(0, h)); if (vl.y < ok) A.v.y += (ok - vl.y) * lo(1, 5 * dt); }
    A.v = A.v + Gd({0, 0, clampd(vz - vl.z, -5 * dt, 5 * dt)}); A.level(unit(A.v), 3 * dt, 6 * dt); // (no wind takes it off the line it left the ramp on: that is yours)
  }
  // the rescue parachute: down gently (7 m/s), level; its pull holds the fall against gravity too
  static void down(Ride& A, double dt) {
    if (A.v.y < -7) A.v.y = lo(-7, A.v.y + (-7 - A.v.y) * lo(1, 3 * dt) + GR * dt); const double c = hi(0, 1 - 0.7 * dt); A.v.x *= c; A.v.z *= c; V3 f = A.fwd(); f.y = 0; if (dot(f, f) < 1e-4) f = {0, 0, -1}; A.level(unit(f), 2 * dt, 4 * dt);
  }
  // where the parachute's drawn (O: seen, its place, where it looks, how big)
  V3 cAt, cTo; double cBig; i32 seen, pad4;
  void parachute(Ride& A, double dt) {
    if (chuteT > 0) { chuteT -= dt; if (chuteT <= 0) chute = NONE; } seen = chute != NONE && A.h.dead == 0; if (!seen) { open = 0; return; } open = lo(1, open + dt * 2.5); cBig = (0.25 + 0.75 * open) * (chute == BRAKE ? 1 : 2);
    const V3 v = dot(A.v, A.v) > 1 ? unit(A.v) : A.fwd(); if (chute == BRAKE) { cAt = A.x + v * -1.6; cTo = cAt + v * -10 + V3{0, 1.2, 0}; } else { cAt = A.x + V3{0, 0.6, 0}; cTo = cAt + V3{0, 10, 0}; }
  }
};

// ---- the water park
struct Water : Place {
  struct Ramp { double x0, xb, z, w, mega; }; struct Strip { double x0, x1, z, w, target, push; }; struct Gate { double x, zc, half; }; struct Hoop { double x, z, yc, R; }; struct Fall { double x, z, w, h; };
  double x0, x1, z0, z1; i32 nr, ns, ng, nh, nf, pad5; Ramp* R; Strip* S; Gate* G_; Hoop* H; Fall* F;
  i32 in, ramp, gate, hits, peak, pad6; double air, maxY, boost, stuck; V3 prev;
  void reset() { in = 0; }
  // A boat (or anything afloat): the boost strip and the ramps; held level in the air; a stranded one pushed back in; big air, splashdowns, the hoop, the slalom and the waterfall told
  void drive(Ride& A, double dt, bool floats) {
    const V3 p = L(A.x); if (A.h.dead != 0 || !(p.x > x0 - 40 && p.x < x1 + 40 && p.z > z0 - 40 && p.z < z1 + 40)) { in = 0; return; } if (A.h.isBoat == 0 && !floats) return;
    if (!in) { in = 1; ramp = -1; gate = -1; hits = peak = 0; air = maxY = boost = stuck = 0; prev = p; }
    const V3 vl = Ld(A.v), fwd = A.fwd(); const double wet = A.h.isBoat != 0 ? A.h.oWet : A.on() ? 1 : 0; const bool on = A.on(), dry = wet < 0.01; int r = -1; for (int k = nr; k-- > 0;) if (p.x > R[k].x0 - 1 && p.x < R[k].xb + 1 && ab(p.z - R[k].z) < R[k].w + 1.5 && p.y > -2) r = k;
    for (int k = 0; k < ns; k++) { const Strip& Z = S[k]; if (!on || p.x < Z.x0 || p.x > Z.x1 || ab(p.z - Z.z) > Z.w || Ld(fwd).x < 0.7) continue; const double v = dot(A.v, fwd); if (v < Z.target) { A.v = A.v + fwd * lo(Z.target - v, Z.push * dt); if (boost <= 0) ev(P_BOOST).a[0] = -1; boost = 1.5; } } // (up to its speed, along the way you're pointing)
    boost -= dt; if (on && dry && r >= 0) { ramp = r; air = 0; maxY = p.y; peak = 0; }
    if (!on && dry) { air += dt; maxY = hi(maxY, p.y); if (ramp >= 0) { if (A.h.isBoat != 0 && A.h.assist > 0) hold(A, dt); if (R[ramp].mega != 0 && !peak && vl.y <= 0 && air > 0.3) { peak = 1; ev(P_MEGA); } } }
    else if (!dry) { // back in the water
      if (ramp >= 0 && air > 0.5) { Ev& e = ev(P_AIR); e.a[0] = air; e.a[1] = hi(0, maxY); if (air > 0.9) { Ev& d = ev(P_DOWN); put(d.a, {A.x.x, O.y + 0.2, A.x.z}); d.a[3] = lo(14, 4 + air * 4); d.a[4] = A.up().y > 0.7; } } air = 0; ramp = -1; peak = 0;
    }
    stuck = on && dry && len(A.v) < 1.5 && p.y > -0.5 ? stuck + dt : 0; if (stuck > 1.5) { A.v = A.v + unit(V3{fwd.x, 0, fwd.z}) * 5; A.v.y += 1.5; stuck = 0; ev(P_PUSHED); } // (stranded high and dry: slid back in, the way it points)
    const auto over = [&](double x) { return (prev.x < x) != (p.x < x); }; const auto at = [&](double x) { const double d = p.x - prev.x; return prev + (p - prev) * ((x - prev.x) / (d != 0 ? d : 1e-6)); };
    for (int k = 0; k < nh; k++) if (over(H[k].x)) { const V3 c = at(H[k].x); if (hyp2(c.z - H[k].z, c.y - H[k].yc) < H[k].R - 0.3) ev(P_HOOP).a[0] = dry; }
    for (int k = 0; k < nf; k++) if (over(F[k].x)) { const V3 c = at(F[k].x); if (ab(c.z - F[k].z) < F[k].w && c.y < F[k].h) { Ev& e = ev(P_FALLS); put(e.a, A.x); for (int j = -1; j <= 1; j++) put(e.a + 6 + j * 3, G({F[k].x, 0.3, c.z + j * 2})); } }
    for (int k = 0; k < ng; k++) { if (!(prev.x < G_[k].x && p.x >= G_[k].x)) continue; const bool ok = ab(at(G_[k].x).z - G_[k].zc) < G_[k].half; if (k == 0) { gate = 1; hits = ok; continue; } if (gate != k) continue; gate = k + 1; hits += ok; if (k == ng - 1) { Ev& e = ev(P_SLALOM); e.a[0] = hits; e.a[1] = ng; } } // (going down the lane; into the slalom: counting)
    prev = p;
  }
  // off a ramp: level with the flight path, the nose a touch up, wings level, its spin damped: down flat on its hull
  static void hold(Ride& A, double dt) { const double s = sq(A.v.x * A.v.x + A.v.z * A.v.z); if (s < 4 || A.up().y < 0) return; const double a = clampd(jatan2(A.v.y, s) * 0.4, -0.3, 0.3) + 0.06; A.level({A.v.x / s * fcos(a), fsin(a), A.v.z / s * fcos(a)}, 3 * A.h.assist * dt, 6 * dt); }
};

// ---- a World's parks
struct Parks {
  Stunt* stunt; Leap* leap; Water* water; double kid; Row<char> says; // (kid: which vehicle was driven last: another starts afresh; says: what each boost pad says, by its msg, a 0 after each)
  void reset() { if (stunt) stunt->reset(); if (leap) leap->reset(); if (water) water->reset(); }
  // which: 1 the stunt park and the canyon jump, 2 the water park
  void drive(const Vehicle& A, double dt, int which, double id) {
    if (id != kid) { kid = id; if (stunt) { stunt->bowlIn = 0; stunt->air = 0; stunt->at = -1; } if (water) water->reset(); } Ride r(A.h);
    if (which & 1) { if (stunt) { stunt->cool(dt); stunt->drive(r, dt); } if (leap) { leap->cool(dt); leap->drive(r, dt); } } if (which & 2 && water) { bool f = false; for (int k = 0; k < A.nw; k++) f |= A.Wh[k].flt != 0; water->drive(r, dt, f); } r.keep();
  }
};
template <class T> static T* placed(const double* O, const double* b, int nb) { T* p = (T*)halloc(sizeof(T)); memset((void*)p, 0, sizeof(T)); p->O = get(O); p->cs = O[3]; p->sn = O[4]; p->nB = nb; p->B = (Boost*)halloc(nb * sizeof(Boost) + 8); for (int k = 0; k < nb; k++, b += 18) p->B[k] = {get(b), get(b + 3), get(b + 6), b[9], b[10], b[11], b[12], b[13], (i32)b[14], (i32)b[15], (i32)b[16], (i32)b[17], 0}; return p; }
template <class T> static T* rows(const double*& d, int n) { T* p = (T*)halloc(n * sizeof(T) + 8); memcpy((void*)p, d, n * sizeof(T)); d += n * sizeof(T) / 8; return p; }
EX(pkNew) Parks* pkNew() { Parks* P = (Parks*)halloc(sizeof(Parks)); memset((void*)P, 0, sizeof(Parks)); return P; }
// O: its origin's place and its turn (cos, sin); b: its boost pads, 18 numbers each; d: its own numbers, as they stand in its struct
EX(pkStunt) void pkStunt(Parks* P, const double* O, const double* b, int nb, const double* d, int nR, int top) { Stunt* s = P->stunt = placed<Stunt>(O, b, nb); memcpy(&s->padx, d, 12 * 8); d += 12; s->nR = nR; s->top = top; s->R = rows<Stunt::Rail>(d, nR); s->reset(); OFFLIMITS = {1, s->O.x, s->O.z, s->cs, s->sn, s->padx + 4, s->padz + 4}; }
EX(pkLeap) void pkLeap(Parks* P, const double* O, const double* b, int nb, const double* d) { Leap* l = P->leap = placed<Leap>(O, b, nb); memcpy(&l->runStart, d, 12 * 8); l->reset(); }
EX(pkWater) void pkWater(Parks* P, const double* O, const double* d, const i32* n) { Water* w = P->water = placed<Water>(O, 0, 0); memcpy(&w->x0, d, 32); memcpy(&w->nr, n, 20); d += 4; w->R = rows<Water::Ramp>(d, w->nr); w->S = rows<Water::Strip>(d, w->ns); w->G_ = rows<Water::Gate>(d, w->ng); w->H = rows<Water::Hoop>(d, w->nh); w->F = rows<Water::Fall>(d, w->nf); }
EX(pkSays) const char* pkSays(const game::Parks* P, int k) { const char* s = P->says.p; while (k--) while (*s++) asm volatile(""); return s; } // (what boost pad k says; the asm: or it becomes a call to strlen, which there is none of)
EX(pkEnd) void pkEnd(Parks* P) { if (P->stunt) { OFFLIMITS.on = 0; hfree(P->stunt->B); hfree(P->stunt->R); hfree(P->stunt); } if (P->leap) { hfree(P->leap->B); hfree(P->leap); } if (Water* w = P->water) { hfree(w->B); hfree(w->R); hfree(w->S); hfree(w->G_); hfree(w->H); hfree(w->F); hfree(w); } hfree(P->says.p); hfree(P); }
EX(pkWhere) void pkWhere(const Parks* P, double x, double y, double z) { if (P->stunt) P->stunt->where({x, y, z}, FL.O); else FL.O[0] = 0; }
EX(pkPhase) void pkPhase(Parks* P, int phase) { if (P->leap) P->leap->phase = phase; }
EX(pkReset) void pkReset(Parks* P) { P->reset(); }
EX(pkDrive) int pkDrive(Parks* P, double* d, const i32* n, double dt, int which, double id) { FL.nEv = FL.nOff = FL.nBits = 0; P->drive(vehicleAt(d, n), dt, which, id); return FL.nEv; }
// (tests: the parachute put somewhere)
EX(pkHang) void pkHang(Parks* P, const double* d) { Leap* l = P->leap; l->seen = d[0] != 0; l->cAt = {d[1], d[2], d[3]}; l->cTo = {d[4], d[5], d[6]}; l->cBig = d[7]; }
// what the page keeps note of: the canyon jump's phase; its parachute (seen, where, looking where, how big); which of the loop's rails it's at
EX(pkAt) void pkAt(const Parks* P) { const Leap* l = P->leap; FL.O[0] = l ? l->phase : 0; FL.O[1] = l && l->seen; if (l) { put(FL.O + 2, l->cAt); put(FL.O + 5, l->cTo); FL.O[8] = l->cBig; } FL.O[9] = P->stunt ? P->stunt->at : -1; }
}
