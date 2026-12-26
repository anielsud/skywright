// What the cockpit shows of the vehicle's state: the signals its instruments, screens and HUD follow (src/liveDisplays.js: the needles themselves are
// kern/build/live.h's), and what heavy g does to the pilot's sight (src/gvision.js).
#pragma once
#include "heard.h"
namespace game {
// in the units real instruments show: knots, feet, feet a minute, degrees a second, rpm... The first of them, in liveDisplays.js REST's order (what a needle can follow), then what only the screens read
#define DIALS(X) X(spd) X(kt) X(mph) X(kmh) X(alt) X(vs) X(hdg) X(pitch) X(roll) X(turn) X(slip) X(rpm) X(rpmK) X(thr) X(map) X(g) X(gMax) X(gMin) X(oilP) X(oilT) X(cht) X(egt) X(fuelL) X(fuelR) X(amp) \
  X(gearDown) X(gearMove) X(stall) X(running) X(off) X(brake) X(ab) X(gearNo) X(rev) X(t) X(metric) X(mach) X(fpmAz) X(fpmEl) X(north) X(flaps) X(n1) X(egtJ) X(fuelP) X(hydP) X(xmsnP) X(hasRetract) X(onGround) X(agl) X(engDmg) X(x) X(y) X(z)
struct Dials {
  DIALS(D_) double was; Motor m; i32 motor; // (was: the heading before, NaN none; motor: whose revs m has, -1 none yet)
  static constexpr double DEG = 57.29577951308232; enum { STALLWARN = 1, METRIC = 2, WORLD = 4, CREW = 8 };
  void warm(double& v, double to, double dt, double tau) { v += (to - v) * lo(1, dt / tau); }
  // kinds: each engine's voice if it's one that drives or sails (Motor::KIND), -1; f: the apparent gravity in the world (aboard.js specificForce); compass: how far the world's north is off (degrees)
  void frame(const Vehicle& A, const i8* kinds, double dt, V3 f, double wheelV, double compass, int how) {
    const Head& h = A.h; const Qt q = {h.qx, h.qy, h.qz, h.qw}; const V3 nose = rot({0, 0, -1}, q), up = rot({0, 1, 0}, q), right = rot({1, 0, 0}, q), v = V(h, v); const double fast = len(v), pi = 3.141592653589793;
    t += dt; spd = h.isCar != 0 || h.isBoat != 0 ? fast : h.airspeed; kt = spd * 1.94384; mph = spd * 2.23694; kmh = spd * 3.6; alt = h.xy * 3.28084; vs = v.y * 196.85; // (as the HUD: cars and boats over the ground)
    hdg = jatan2(nose.x, -nose.z) + compass / DEG; if (was == was && dt > 0) { double d = hdg - was; d -= 2 * pi * fl((d + pi) / (2 * pi)); turn += (d * DEG / dt - turn) * lo(1, dt * 3); } was = hdg;
    pitch = fasin(cl1(nose.y)); roll = jatan2(-right.y, up.y); slip = how & CREW ? clampd(-dot(f, right) / hi(0.3, dot(f, up)), -0.5, 0.5) : 0; // (+ nose up, + right wing down; the ball: where the apparent gravity puts it)
    // engines: a piston's or turboprop's rpm, a rotor's engine (shown as a piston heli's 2700 or so at 100 %), a jet's % rpm; cars, bikes and boats: the revs the engine sound hears (Motor)
    const Eng* drives = 0; int kind = -1, jets = 0; double spin = 0; rpm = rpmK = running = ab = engDmg = 0;
    for (int k = 0; k < A.ne; k++) {
      const Eng& e = A.En[k]; const Part& p = A.P[(int)e.part]; if (p.alive == 0) continue; if (p.hp != 0) engDmg = hi(engDmg, p.dmg / p.hp); if (e.type == E_JET || e.type == E_ROCKET) { spin += e.spoolT; jets++; } if (e.abOn != 0) ab = 1; // (engDmg: the ENGINE and ENG FIRE cautions)
      if (kinds[k] >= 0 && (e.type == E_DRIVE || h.isBoat != 0 || h.isCar != 0)) { if (!drives) { drives = &e; kind = kinds[k]; } continue; }
      if (e.type == E_PROP) { if (e.rpm > rpm) { rpm = e.rpm; rpmK = e.rpm / (e.maxRpm > 0 ? e.maxRpm : 2700); } if (e.rpm > 100) running = 1; }
      else if (e.type == E_ROTOR) { const double r = e.rpm / (e.maxRpm > 0 ? e.maxRpm : 2000) * 2700 * lo(1, e.spoolT * 1.5); if (r > rpm) { rpm = r; rpmK = r / 2700; } if (e.spoolT > 0.05) running = 1; }
      else if (e.type == E_JET) { const double r = 60 + 40 * e.spoolT; if (r * 27 > rpm) { rpm = r * 27; rpmK = r / 100; } running = 1; }
    }
    if (drives) {
      if (motor != kind) { m.begin(kind, 1); m.clock = 0; motor = kind; } m.clock += dt; const bool on = h.engineRunning != 0; const Motor::Kind& M = Motor::KIND[kind];
      if (on) m.rev(drives->spoolT, drives->vmax > 0 ? drives->vmax : 0, drives->type == E_MARINE ? drives->bite : 1, fast, wheelV, h.onGround != 0, hi(1e-3, dt)); rpm = on ? m.rpm : 0; rpmK = rpm / M.red; running = on; gearNo = !on ? 0 : h.reversing != 0 ? -1 : M.gears ? m.gear + 1 : spd > 0.5 ? 1 : 0;
    } else { gearNo = 0; if (h.engineRunning == 0) running = 0; }
    const bool run = running != 0; off = 1 - running; thr = clampd(h.throttle, 0, 1); rev = h.reversing != 0; const double amb = 29.92 * clampd(h.rho / 1.225, 0, 1.2); map = run ? lo(amb, (11 + 18 * thr) * amb / 29.92) : amb; // (manifold pressure: ambient when stopped, some 11 in at idle)
    g = h.g; if (h.onGround == 0 || t > 1) { gMax = hi(gMax, g); gMin = lo(gMin, g); }
    oilP = run ? 0.32 + 0.4 * clampd(rpmK, 0, 1) : hi(0, oilP - dt * 0.5); warm(oilT, run ? 0.5 + 0.12 * thr : 0.1, dt, 60); warm(cht, run ? 0.38 + 0.35 * thr : 0.1, dt, 25); warm(egt, run ? 0.35 + 0.4 * thr : 0.1, dt, 4);
    fuelP = run ? 0.46 + 0.04 * thr : 0; hydP = run ? 0.62 + 0.03 * rpmK : 0.04; xmsnP = 0.34 * lo(1, rpmK * 1.4) + (run ? 0.06 : 0); amp = run ? 0.58 + 0.06 * thr : 0.35; // (a helicopter's fuel, hydraulic and main gearbox oil pressures)
    gearDown = h.gearT > 0.98; gearMove = h.gearT > 0.02 && h.gearT < 0.98; stall = h.stalled != 0 && how & STALLWARN; brake = h.brake > 0.5 || h.svcBrake > 0.5 || h.hand > 0.5; metric = how & METRIC ? 1 : 0; hasRetract = h.hasRetract != 0; onGround = h.onGround != 0;
    x = h.xx; y = h.xy; z = h.xz; agl = how & WORLD ? y - hi(gridAt(x, z), WLD.water) : 1e4; mach = h.mach; north = compass; flaps = h.flaps;
    const V3 way = rot(v, inv(q)); fpmAz = fast > 3 ? jatan2(way.x, -way.z) * DEG : 0; fpmEl = fast > 3 ? jatan2(way.y, hyp2(way.x, way.z)) * DEG : 0; // the flight path in the aircraft's frame (degrees off the nose)
    n1 = jets ? (run ? 0.2 + 0.8 * spin / jets : hi(0, n1 - dt * 0.1)) : rpmK; egtJ = jets ? (run ? 0.3 + 0.55 * spin / jets + (ab != 0 ? 0.12 : 0) : 0.05) : egt; // (jets: N1 and EGT follow the spool)
  }
};
EX(cpNames) const char* cpNames() { return DIALS(S_); }
EX(cpSize) int cpSize() { return sizeof(Dials); }
// at rest (n numbers, liveDisplays.js REST): engine off, standing still, level, heading north
EX(cpBegin) void cpBegin(Dials* D, const double* rest, int n) { memcpy(D, rest, n * 8); D->was = NONE_H; D->motor = -1; }
EX(cpFrame) void cpFrame(Dials* D, double* d, const i32* n, const i8* kinds, double dt, double fx, double fy, double fz, double wheelV, double compass, int how) { D->frame(vehicleAt(d, n), kinds, dt, {fx, fy, fz}, wheelV, compass, how); }

// ---- what heavy g does to sight: a grey haze closing in from the edges (blood drained from the head), a red one pushed the other way
struct Sight {
  double grey, red, g; struct { double edge, scale, haze; } look[2]; // (look: grey's, then red's: how dark its edge ring is, how far that's closed in, how dark the whole view)
  static constexpr double RISE = 2.2, FALLS = 0.8, MOST = 0.45; // (s: seconds to build, about a second to clear; a second: even a huge g takes over two seconds to haze the whole view)
  // the level a g heads for (0-1); positive for grey, negative for red. suit: jet and space crews' squeezes the legs and belly; none helps with negative g
  static double target(double g, bool suit) { const double a = suit ? 5 : 3.5, b = suit ? 9.5 : 7; return g > a ? clampd((g - a) / (b - a), 0, 1) : g < -1.5 ? -clampd((g + 1.5) / -2, 0, 1) : 0; }
  static double go(double v, double to, double dt) { v = to > v ? v + lo((to - v) * (1 - fexp(-dt / RISE)), MOST * dt) : v + (to - v) * (1 - fexp(-dt / FALLS)); return v < 1e-3 && to == 0 ? 0 : v; }
  static double thousandth(double v) { return fl(v * 1000 + 0.5) / 1000; }
  void step(double dt, double now, bool suit, bool show) {
    g = now; if (dt > 0) { const double t = target(g, suit); grey = go(grey, hi(0, t), dt); red = go(red, hi(0, -t), dt); } static const double EDGE[2] = {0.8, 0.7}, HAZE[2] = {0.5, 0.42}; // (most opaque: the edges stack both, some 0.9 and 0.83)
    for (int k = 0; k < 2; k++) { const double L = !show ? 0 : k ? red : grey; look[k] = {thousandth(EDGE[k] * smooth(0, 0.35, L)), thousandth(1 - 0.7 * smooth(0.12, 0.85, L)), thousandth(HAZE[k] * smooth(0.55, 1, L))}; }
  }
};
EX(gvSize) int gvSize() { return sizeof(Sight); }
EX(gvTarget) double gvTarget(double g, int suit) { return Sight::target(g, suit); }
EX(gvStep) void gvStep(Sight* S, double dt, double g, int suit, int show) { S->step(dt, g, suit, show); }
// f: the apparent gravity in the world, in g; up: the seat's, in the vehicle's frame; q: how that's turned
EX(gvAlong) double gvAlong(double fx, double fy, double fz, double ux, double uy, double uz, double qx, double qy, double qz, double qw) { return dot({fx, fy, fz}, unit(rot({ux, uy, uz}, {qx, qy, qz, qw}))); }
}
