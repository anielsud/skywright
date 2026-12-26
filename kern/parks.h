// The stunt park, the canyon jump and the water park, driven through: what pushes, guides and catches a vehicle in them, and what is said of it (src/stuntPark.js, evelJump.js and
// waterPark.js put them in the World; tools/models/parks builds their models and says where everything in them is).
// Each stands in a frame of its own: x along it, z across, y up. A vehicle is moved on by them after its own step, a call a step.
//   stunt park   two straights joined by a banked turn (east) and a bowl (west), 30 m round; boost pads, kickers, the loop, the mesa jump
//   canyon jump  a run-up with a rocket strip, the ramp, the flight, the landing ramp, a run-out with a brake parachute
//   water park   ramps with a boost strip before them, a hoop, a slalom, a waterfall
// The guides are Arcade's and Pilot's (assist > 0) except the catch fences, which are fences.
#pragma once
#include "flight.h"
namespace game {
// what is said of a drive through them: these follow the vehicle's own events (V_*, flight.h)
enum { P_BOOST = V_PLANESTEER + 1, P_AIR, P_LOOP, P_TRY, P_OVER, P_JUMPED, P_CHUTE, P_STOPPED, P_MEGA, P_DOWN, P_PUSHED, P_HOOP, P_FALLS, P_SLALOM };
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
  void ease(double top, double dt) { const double s = len(v); if (s > top) v = v * (hi(top, s - 14 * dt) / s); } // (no faster than top, like a rider braking for the bend)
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
static const double RT = 30, TW = 7; // (the turns' radius, half the track's width)

// ---- the stunt park
struct Stunt : Place {
  struct Rail { V3 p, t, b, n; };
  // XS: half the straights' length; pad: how far its ground reaches; the banked turn (bank: how steep, f0: where it starts, after a fork); the bowl's lip (out from the lane, up); the mesa jump's aim
  double XS, padx, padz, bank, f0, rimA, rimY, jx0, jx1, jx, jy; i32 link, jump, nR, lead, top; Rail* R;
  double air, hold; i32 upside, bowlIn, bankIn, fork, at; // (at: which of the loop's rails it's at, or -1)
  struct { i32 on, maxI; double t, entry, top, least, g, off, offT, lost, pen; } go; // (a go at the loop)
  static constexpr double ROUND = 3.141592653589793 * 30;
  void reset() { air = hold = 0; upside = bowlIn = bankIn = fork = 0; at = -1; go.on = 0; cool(1e3); }
  bool inside(V3 l, double m) const { return ab(l.x) < padx + m && ab(l.z) < padz + m; }
  void drive(Ride& A, double dt) {
    const V3 here = L(A.x); if (!A.car() || A.h.dead != 0 || !inside(here, 20)) { air = 0; return; }
    const V3 up = A.up(), fwd = A.fwd(); rim(A, dt); berm(A, dt);
    if (A.on()) {
      boosts(A, dt, fwd); rails(A, dt); bowl(A, dt); bend(A, dt); if (air > 1) { Ev& e = ev(P_AIR); e.a[0] = air; e.a[1] = -1; } air = 0;
      if (up.y < -0.6 && A.h.hasStunt != 0) upside = 1; if (upside && up.y > 0.8) { upside = 0; ev(P_LOOP); } // (on the wheels, upside down: in the loop)
    } else { air += dt; if (air > 3) upside = 0; mesa(A, dt); if (A.bike()) flying(A, dt); }
    track(A, dt);
  }
  // Which feature a vehicle at p is at, for the numbers kept (o: the feature (0 none: outside; loop, loop_entry, mesa_jump, bowl, ramp, track), x, z in the park, how far round the loop)
  void where(V3 p, double* o) const {
    const V3 l = L(p); o[0] = o[1] = o[2] = o[3] = 0; if (!inside(l, 20)) return; o[1] = jround(l.x); o[2] = jround(l.z);
    int b = -1; double bd = 64; for (int i = 0; i < nR; i++) { const V3 e = R[i].p - l; const double d = dot(e, e); if (d < bd) { bd = d; b = i; } }
    if (b >= lead) { o[0] = 1; o[3] = (double)(b - lead) / (nR - 1 - lead); return; } if (b >= 0) { o[0] = 2; return; }
    if (jump && l.x <= jx0 + 10 && l.x >= jx1 - 10 && ab(l.z + RT) < 14) { o[0] = 3; return; }
    const double bx = l.x + XS, r = hyp2(bx, l.z); o[0] = bx < 0 && r > RT - 2 && r < RT + 18 ? 4 : l.y > 0.6 ? 5 : 6;
  }
  // Over the mesa jump's gap: nudged (6 m/s²) to come down on the middle of the landing ramp, whatever came off the lip
  void mesa(Ride& A, double dt) {
    const V3 p = L(A.x), v = Ld(A.v); if (!jump || p.x > jx0 || p.x < jx1 || ab(p.z + RT) > 12 || v.x > -5) return; const double D = v.y * v.y + 2 * GR * (p.y - jy); if (D <= 0) return; const double t = (v.y + sq(D)) / GR; if (t < 0.12) return;
    const double x = (jx - p.x) / t - v.x, z = (-RT - p.z) / t - v.z, m = sq(x * x + z * z), k = lo(1, 6 * dt / (m != 0 ? m : 1)); A.v = A.v + Gd({x * k, 0, z * k});
  }
  // A bike in the air: held level and pointed a touch above its flight path (back wheel first): no going over the bars
  static void flying(Ride& A, double dt) {
    const double s = sq(A.v.x * A.v.x + A.v.z * A.v.z); if (s < 4 || A.up().y < 0) return; const double a = clampd(jatan2(A.v.y, s) * 0.5, -0.5, 0.5) + 0.05; A.level({A.v.x / s * fcos(a), fsin(a), A.v.z / s * fcos(a)}, 5 * dt, 8 * dt);
  }
  // The loop's side rails: held to the middle of its deck and pointed along it (no steering upside down, and the loop steps a lane sideways). Whether you make it over the top is up to your speed
  void rails(Ride& A, double dt) {
    const V3 p = L(A.x); int b = -1; double bd = 49; const int i0 = at < 0 ? 0 : (int)hi(0, at - 8), i1 = at < 0 ? nR : (int)lo(nR, at + 9); // (within 7 m: the lead-in catches you anywhere across the track)
    for (int i = i0; i < i1; i++) { const V3 e = R[i].p - p; const double d = dot(e, e); if (d < bd) { bd = d; b = i; } } at = b;
    if (b < 2 || b > nR - 3 || (A.h.hasStunt == 0 && b >= lead)) return; if (b < lead && dot(A.v, Gd(R[b].t)) < 8) return; // (on the deck, only with the wheels on it; the lead-in, only when you're going for it)
    const Rail& f = R[b]; const double e = dot(p - f.p, f.b), err = fasin(cl1(dot(cross(Ld(A.fwd()), f.t), f.n))); A.turn(Gd(f.n), err * lo(1, 10 * dt)); A.x = A.x + Gd(f.b) * (-e * lo(1, 5 * dt));
  }
  // round the bowl: how much of its height it has, s metres round (lowered at its ends)
  static double wall(double s) { return smooth(0, 24, s) * (1 - smooth(ROUND - 24, ROUND, s)); }
  // The fence along the bowl's lip: what comes up the wall too fast loses its speed outwards and upwards there. Only for what came in from the bowl's side
  void rim(Ride& A, double dt) {
    const V3 p = L(A.x); const double x = p.x + XS, z = p.z, r = sq(x * x + z * z), d = r - RT; if (x > 1 || d < -TW - 2) { bowlIn = 0; return; } if (d < rimA - 3) bowlIn = 1; if (!bowlIn) return;
    const double psi = jatan2(z, x), e = wall(clampd((psi < 0 ? -PI / 2 - psi : 1.5 * PI - psi) * RT, 0, ROUND)), lip = e * rimY;
    if (A.h.assist > 0 && A.on() && d > -TW) A.ease(sq((RT + 5) * GR * (e * 1.73 + 1)), dt); // (Arcade, Pilot: no faster than the banking here can carry you round: 60 degrees half way up, and the tyres)
    if (p.y > lip + 5) return; const double k = smooth(rimA - 1, rimA, d); if (k <= 0) return; // (over the fence; riding the wall below the lip)
    const V3 out = Gd({x / r, 0, z / r}); const double vr = dot(A.v, out), f = k >= 1 ? 1 : lo(1, k * 12 * dt), back = p.y > lip + 0.3 && d > rimA - 0.6 ? -3 : 0; // (up on the rim's top: back in over the lip, not along it)
    if (vr > back) A.v = A.v + out * ((back - vr) * f); if (A.v.y > 0 && p.y > lip + 0.5 && d > rimA - 0.4) A.v.y *= 1 - f; if (d > rimA) A.x = A.x + out * (rimA - d);
  }
  // Where a car is on the east turn: along it (s, from the end of straight 1), out from the lane's middle (d), the outward and the forward ways
  struct Spot { double cx, r, d, s; V3 out, t; }; Spot spot(V3 p) const { const double cx = p.x - XS, r = sq(cx * cx + p.z * p.z); return {cx, r, r - RT, (PI / 2 - jatan2(p.z, cx)) * RT, {cx / r, 0, p.z / r}, {p.z / r, 0, -cx / r}}; }
  double steep(double s) const { return bank * smooth(f0, f0 + 32, s) * (1 - smooth(ROUND - 40, ROUND, s)); } // (banked up and down gently: a quick twist is a kicker, or drops away under you)
  // The barrier on top of the berm, as a catch fence. Only for what is riding the turn, not the link lane to the canyon jump
  void berm(Ride& A, double dt) {
    const V3 p = L(A.x); const Spot k0 = spot(p); const double d = k0.d, s = k0.s; if (k0.cx < -1 || s > ROUND + 2 || d < -TW - 3 || d > TW + 6) { bankIn = 0; return; } if (s >= f0 && d < TW - 2) bankIn = 1; if (!bankIn || s < f0) return;
    const double top_ = 2 * TW * ftan(steep(clampd(s, 0, ROUND))), edge = TW - 0.3; if (p.y > top_ + 5) return; const double k = smooth(edge - 1.5, edge, d); if (k <= 0) return; // (the vehicle's middle stops short of the barrier)
    const V3 out = Gd(k0.out); const double vr = dot(A.v, out), f = k >= 1 ? 1 : lo(1, k * 12 * dt); if (vr > 0) A.v = A.v + out * (-vr * f); if (A.v.y > 0 && p.y > top_ - 0.5) A.v.y *= 1 - f; if (d > edge) A.x = A.x + out * (edge - d);
  }
  // Round the east turn for you: nothing gets round a 30 m bend flat out by steering alone. Turned to run round it, at a line up the bank that suits its speed, no faster than the bank and the tyres
  // could carry it. Where the track forks to the canyon jump, holding the steering towards the jump (right) takes the link lane instead
  void bend(Ride& A, double dt) {
    if (!(A.h.assist > 0)) return; const V3 p = L(A.x), fwd = Ld(A.fwd()); const Spot k0 = spot(p); const double d = k0.d, s = k0.s, r = k0.r;
    if (link) {
      if (!(k0.cx > -12 && s < f0 && ab(p.z - RT) < TW + 2 && fwd.x > 0.5)) { if (k0.cx < -12 || s >= f0 + 8) fork = 0; hold = 0; } else { hold = A.h.roll > 0.3 ? hold + dt : 0; if (hold > 0.2) fork = 1; } if (fork) return;
    }
    if (k0.cx < 0 || s > ROUND || d < -TW - 2 || d > TW + 2) return; const V3 nW = A.h.hasStunt != 0 ? V(A.h, stunt) : UPW, n = Ld(nW); V3 t = k0.t; if (dot(fwd, t) < 0.3) return; // (not going round it, or the wrong way)
    const double v = len(A.v), tb = ftan(steep(s)); A.ease(sq(r * GR * (tb + 1) / hi(0.2, 1 - tb)), dt);
    // aimed along the bend, towards a line up the bank that suits the speed, back down to the middle for the exit (the bend goes on to the very end: easing off early sends you straight up the bank)
    const double late = smooth(ROUND - 50, ROUND - 30, s), line = clampd((v - 14) / 4, -2, 3) * (1 - late), end = 1 - smooth(ROUND - 3, ROUND, s); t = t + k0.out * -clampd((d - line) * 0.12, -0.3, 0.3); t = unit(t + n * -dot(t, n));
    A.turn(nW, fasin(cl1(dot(cross(fwd, t), n))) * lo(1, 4 * dt * A.h.assist / 0.45) + (A.bike() ? v / r * end * dt : 0)); // (a bike also gets the bend's own turn rate: flight.h keeps its yaw to its steering)
    const double vn = dot(A.v, nW); if (vn > 0) A.v = A.v + nW * (-vn * lo(1, 10 * dt)); // (held on the bank as it rises under you)
    const V3 fw = A.fwd(); const double vf = dot(A.v, fw); A.v = A.v + (A.v + fw * -vf + nW * -dot(A.v, nW)) * -lo(1, 6 * dt); // (no sliding wide off it)
    if (!A.bike()) { yaw(A, nW, vf / r * end, dt); flat(A, nW, fw, dt); }
  }
  static void yaw(Ride& A, V3 n, double want, double dt) { const Qt i = inv(A.q); A.w = A.w + rot(n * ((want - dot(rot(A.w, A.q), n)) * lo(1, 6 * dt)), i); }
  static void flat(Ride& A, V3 n, V3 fw, double dt) { const double e = fasin(cl1(dot(cross(A.up(), n), fw))); A.q = evened(mul(turnAbout(fw, e * lo(1, 5 * dt)), A.q)); A.w.z *= hi(0, 1 - 5 * dt); } // (no rolling over sideways, tall trucks!)
  // On the bowl's wall: turned to run round it. How high you ride is still your speed
  void bowl(Ride& A, double dt) {
    if (!(A.h.assist > 0) || A.h.hasStunt == 0 || A.h.stunty > 0.97) return; const V3 p = L(A.x); const double x = p.x + XS, z = p.z, r = sq(x * x + z * z); if (x > 0 || r < RT || r > RT + 16) return;
    const V3 nW = V(A.h, stunt), n = Ld(nW); V3 t = {z / r, 0, -x / r}; const double psi = jatan2(z, x); const bool leaving = z > 0 && psi < PI; const double out = leaving ? smooth(1.4, 0.3, psi - PI / 2) : 0; // (coming up to the exit: back down off the wall)
    const double bank_ = facos(cl1(n.y)), eq = jatan(dot(A.v, A.v) / (r * GR)); t = t + V3{-x / r, 0, -z / r} * (clampd((bank_ - eq) * 0.8, -0.3, 0.4) * (1 - out) + 0.6 * out * clampd((r - RT - 1) / 6, 0, 1)); t = unit(t + n * -dot(t, n));
    const V3 fwd = Ld(A.fwd()); if (dot(fwd, t) < 0.3) return; A.turn(nW, fasin(cl1(dot(cross(fwd, t), n))) * lo(1, 4 * dt * A.h.assist / 0.45));
    yaw(A, nW, len(A.v) / r * (1 - (leaving ? smooth(0.3, 0.05, psi - PI / 2) : 0)), dt); flat(A, nW, A.fwd(), dt); // (only let go in the last few degrees: easing off early sends a fast car up the lowered wall and over its lip)
  }
  // One go at the loop, for the numbers kept of it: how far round, the speeds, the g, time off the deck, and how it ended
  void track(Ride& A, double dt) {
    const Head& h = A.h; const bool on = A.on() && at >= lead; const double v = len(A.v);
    if (!go.on) { if (on && at < top - 30 && dot(Ld(A.v), R[at].t) > 2) go = {1, at, 0, v, __builtin_nan(""), v, ab(h.g), 0, 0, h.sLost, h.deepPens}; return; }
    go.t += dt; go.g = hi(go.g, ab(h.g)); if (on) { if (at > go.maxI) go.maxI = at; go.least = lo(go.least, v); if (go.top != go.top && at >= top) go.top = v; } if (!A.on()) { go.off += dt; go.offT += dt; } else go.off = 0;
    const int how = h.dead != 0 ? 0 : go.maxI >= nR - 4 ? 1 : go.off > 0.5 ? 2 : on && at < go.maxI - 10 ? 3 : A.on() && at < 0 ? 4 : go.t > 12 ? 5 : -1; if (how < 0) return; go.on = 0;
    Ev& e = ev(P_TRY); const double a[11] = {(double)how, (double)(go.maxI - lead) / (nR - 1 - lead), go.entry, go.top, go.least, v, go.g, go.offT, go.t, h.sLost - go.lost, h.deepPens - go.pen}; memcpy(e.a, a, sizeof a); e.a[11] = A.up().y;
  }
};

// ---- the canyon jump
struct Leap : Place {
  enum { IDLE, RUN, AIR, LANDED, DONE, RESCUE }; enum { NONE, BRAKE, GENTLE };
  double runStart, runEnd, ramp0, gap, yB, xT, v0, HK, TH, LIP, RL, landEnd; // (its flight: planned speed v0 off a lip HK up at angle TH; down at xT; the landing ramp's curve, RL round, to landEnd)
  i32 phase, chute, peak, pad3; double open, chuteT, x0, vy, k, vt;
  void reset() { phase = IDLE; chute = NONE; open = chuteT = 0; seen = 0; }
  // the flight from the lip at speed v: its height, and how steep it is, at x
  double flyY(double v, double x) const { const double c = fcos(TH), a = x - LIP; return HK + a * ftan(TH) - GR * a * a / (2 * v * v * c * c); } double slope(double v, double x) const { const double c = fcos(TH); return ftan(TH) - GR * (x - LIP) / (v * v * c * c); }
  double landY(double x) const { if (x <= xT) return flyY(v0, x) - 0.35 - 0.012 * (xT - x) * (xT - x); const double a = x - landEnd; return yB + RL - sq(hi(0, RL * RL - a * a)); } // (just under the flight to the touchdown point, then curving down to the run-out)
  double under(double x) const { return x < landEnd ? landY(x) : yB; }
  // the flight a launch is guided along: the plan's near the planned speed, a bigger one when faster, but down no further than 130 m from the run-out's end (room for the parachute) and still on the landing ramp's curve
  double speedFor(double k_) const {
    if (k_ < 1.09) return v0; const double most = lo(runEnd - 130, landEnd - 25), c = fcos(TH), b = ftan(TH); const auto lands = [&](double v) { const double a = GR / (2 * v * v * c * c); return LIP + (b + sq(b * b + 4 * a * (HK - yB))) / (2 * a); };
    double a = v0, z = k_ * v0; if (lands(z) <= most) return z; for (int i = 0; i < 40; i++) { const double m = (a + z) / 2; if (lands(m) > most) z = m; else a = m; } return a;
  }
  void drive(Ride& A, double dt) {
    const V3 p = L(A.x); if (!A.car() || A.h.dead != 0 || p.x < runStart - 60 || p.x > runEnd + 60 || ab(p.z) > 400) { if (phase != IDLE) { phase = IDLE; chute = NONE; } parachute(A, dt); return; }
    const V3 fwd = A.fwd(), fl = Ld(fwd), vl = Ld(A.v); const bool run = p.x < LIP + 1 && p.x > runStart - 5 && ab(p.z) < 12, out = p.x > gap && p.x < runEnd + 5 && ab(p.z) < 14;
    if (A.on()) {
      boosts(A, dt, fwd);
      if (phase == AIR) { if (out && p.y > yB - 3) { phase = LANDED; chute = BRAKE; open = 0; ev(P_JUMPED).a[0] = p.x - x0; } else phase = DONE; } else if (phase == RESCUE) { phase = DONE; chuteT = 1.5; }
      if (run && phase != LANDED) phase = RUN; if ((phase == RUN && run) || (phase == LANDED && out)) lane(A, dt, fl, p);
      if (phase == LANDED) { // the brake parachute: down to a crawl on the run-out (harder when a big jump came down far along it; more than any engine can push against)
        const double s = len(A.v), room = hi(8, runEnd - 25 - p.x), dec = hi(22, s * s / (2 * room)); if (s > 5) A.v = A.v * (hi(5, s - dec * dt) / s); else if (chute == BRAKE) { chute = NONE; phase = DONE; ev(P_STOPPED); }
      }
    } else {
      if (phase == RUN && p.x > LIP - 6 && vl.x > 5) { phase = AIR; x0 = p.x; vy = vl.y; peak = 0; k = len(vl) / v0; vt = speedFor(k); } // (k: the launch speed against the plan's)
      if (phase == AIR) { if (!peak && vy > 0 && vl.y <= 0) { peak = 1; ev(P_OVER); } vy = vl.y; if (p.y < lo(0, yB) - 30) { phase = RESCUE; chute = GENTLE; open = 0; ev(P_CHUTE); } else guide(A, dt, p, vl); }
      if (phase == RESCUE) down(A, dt);
    }
    parachute(A, dt);
  }
  // the rails of the run-up, the ramp and the run-out: on the run-up you pick your line, only kept on the deck and, unless you're steering, pointed down it; on the ramp and the run-out, held straight and eased to the middle
  void lane(Ride& A, double dt, V3 fl, V3 p) {
    if (fl.x < 0.5 || len(A.v) < 6) return; const bool ramp = p.x > ramp0 - 8 || p.x > gap, funnel = !ramp && p.x > ramp0 - 60, freely = !ramp && !funnel && ab(A.h.roll) > 0.15;
    A.turn(UPW, fasin(cl1(cross(fl, {1, 0, 0}).y)) * lo(1, (freely ? 0 : ramp || funnel ? 4 : 2.5) * dt));
    const double keep = ramp ? (p.x > gap ? 0 : 3.5) : 7 - 2.5 * clampd((p.x - ramp0 + 60) / 50, 0, 1), over = sgn(p.z) * hi(0, ab(p.z) - keep), c = ramp || funnel ? 6 : 2; const V3 side = Gd({0, 0, 1});
    A.x = A.x + side * (-over * lo(1, c * dt)); if (over != 0) { const double vs = dot(A.v, side); if (vs * over > 0) A.v = A.v + side * (-vs * lo(1, c * dt)); }
  }
  // In the air: nudged back onto the planned flight (7 m/s², 4.5 in Simulator: a car that missed the rocket strip still falls short), level and pointed along it. A bigger flight is only caught softly as it comes down
  void guide(Ride& A, double dt, V3 p, V3 vl) {
    const double most = (A.h.assist > 0 ? 7 : 4.5) * dt; const bool far = p.x > gap + 3; const double h = far ? p.y - under(p.x) : INF;
    if (k > 0.8 && (vt == v0 ? p.x < xT - 2 : h > 22)) { const double vx = vt * fcos(TH), up = slope(vt, p.x) * vx + 1.5 * (flyY(vt, p.x) + 0.9 - p.y); const V3 d = {vx - vl.x, up - vl.y, -0.8 * p.z - vl.z}; const double m = len(d); A.v = A.v + Gd(d * (m > most ? most / m : 1)); }
    if (vt > v0 && far && vl.y < 0 && h < 25) { const double ok = (under(p.x + 1) - under(p.x - 1)) / 2 * vl.x - (3 + 0.8 * hi(0, h)); if (vl.y < ok) A.v.y += (ok - vl.y) * lo(1, 5 * dt); }
    A.level(unit(A.v), 3 * dt, 6 * dt);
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
    if (id != kid) { kid = id; if (stunt) { stunt->bowlIn = stunt->bankIn = stunt->fork = 0; stunt->hold = 0; } if (water) water->reset(); } Ride r(A.h);
    if (which & 1) { if (stunt) { stunt->cool(dt); stunt->drive(r, dt); } if (leap) { leap->cool(dt); leap->drive(r, dt); } } if (which & 2 && water) { bool f = false; for (int k = 0; k < A.nw; k++) f |= A.Wh[k].flt != 0; water->drive(r, dt, f); } r.keep();
  }
};
template <class T> static T* placed(const double* O, const double* b, int nb) { T* p = (T*)halloc(sizeof(T)); memset((void*)p, 0, sizeof(T)); p->O = get(O); p->cs = O[3]; p->sn = O[4]; p->nB = nb; p->B = (Boost*)halloc(nb * sizeof(Boost) + 8); for (int k = 0; k < nb; k++, b += 18) p->B[k] = {get(b), get(b + 3), get(b + 6), b[9], b[10], b[11], b[12], b[13], (i32)b[14], (i32)b[15], (i32)b[16], (i32)b[17], 0}; return p; }
template <class T> static T* rows(const double*& d, int n) { T* p = (T*)halloc(n * sizeof(T) + 8); memcpy((void*)p, d, n * sizeof(T)); d += n * sizeof(T) / 8; return p; }
EX(pkNew) Parks* pkNew() { Parks* P = (Parks*)halloc(sizeof(Parks)); memset((void*)P, 0, sizeof(Parks)); return P; }
// O: its origin's place and its turn (cos, sin); b: its boost pads, 18 numbers each; d: its own numbers, as they stand in its struct
EX(pkStunt) void pkStunt(Parks* P, const double* O, const double* b, int nb, const double* d, const i32* n) { Stunt* s = P->stunt = placed<Stunt>(O, b, nb); memcpy(&s->XS, d, 11 * 8); memcpy(&s->link, n, 5 * 4); d += 11; s->R = rows<Stunt::Rail>(d, s->nR); s->reset(); }
EX(pkLeap) void pkLeap(Parks* P, const double* O, const double* b, int nb, const double* d) { Leap* l = P->leap = placed<Leap>(O, b, nb); memcpy(&l->runStart, d, 12 * 8); l->reset(); }
EX(pkWater) void pkWater(Parks* P, const double* O, const double* d, const i32* n) { Water* w = P->water = placed<Water>(O, 0, 0); memcpy(&w->x0, d, 32); memcpy(&w->nr, n, 20); d += 4; w->R = rows<Water::Ramp>(d, w->nr); w->S = rows<Water::Strip>(d, w->ns); w->G_ = rows<Water::Gate>(d, w->ng); w->H = rows<Water::Hoop>(d, w->nh); w->F = rows<Water::Fall>(d, w->nf); }
EX(pkSays) const char* pkSays(const game::Parks* P, int k) { const char* s = P->says.p; while (k--) while (*s++) asm volatile(""); return s; } // (what boost pad k says; the asm: or it becomes a call to strlen, which there is none of)
EX(pkEnd) void pkEnd(Parks* P) { if (P->stunt) { hfree(P->stunt->B); hfree(P->stunt->R); hfree(P->stunt); } if (P->leap) { hfree(P->leap->B); hfree(P->leap); } if (Water* w = P->water) { hfree(w->B); hfree(w->R); hfree(w->S); hfree(w->G_); hfree(w->H); hfree(w->F); hfree(w); } hfree(P->says.p); hfree(P); }
EX(pkWhere) void pkWhere(const Parks* P, double x, double y, double z) { if (P->stunt) P->stunt->where({x, y, z}, FL.O); else FL.O[0] = 0; }
EX(pkPhase) void pkPhase(Parks* P, int phase) { if (P->leap) P->leap->phase = phase; }
EX(pkReset) void pkReset(Parks* P) { P->reset(); }
EX(pkDrive) int pkDrive(Parks* P, double* d, const i32* n, double dt, int which, double id) { FL.nEv = FL.nOff = FL.nBits = 0; P->drive(vehicleAt(d, n), dt, which, id); return FL.nEv; }
// (tests: the parachute put somewhere)
EX(pkHang) void pkHang(Parks* P, const double* d) { Leap* l = P->leap; l->seen = d[0] != 0; l->cAt = {d[1], d[2], d[3]}; l->cTo = {d[4], d[5], d[6]}; l->cBig = d[7]; }
// what the page keeps note of: the canyon jump's phase; its parachute (seen, where, looking where, how big); which of the loop's rails it's at
EX(pkAt) void pkAt(const Parks* P) { const Leap* l = P->leap; FL.O[0] = l ? l->phase : 0; FL.O[1] = l && l->seen; if (l) { put(FL.O + 2, l->cAt); put(FL.O + 5, l->cTo); FL.O[8] = l->cBig; } FL.O[9] = P->stunt ? P->stunt->at : -1; }
}
