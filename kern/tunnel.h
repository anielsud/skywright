// The wind tunnel's sums (src/tunnelK.js, src/windTunnel.js): a vehicle on a sting in the wind, by the very forces it flies by (flight.h aero).
//   step    what the air does to it as it stands; set free on its sting, it swings: pitch about the sting's cross axis, yaw about the vertical, by the
//           air's moments alone (as much of them as the realism lets a flight feel), a little friction in the bearing, no roll
//   study   the angle its wings stall at, and whether it swings back to the wind: how its lift and its moments change with the angle
// The wind blows along +z; the vehicle's numbers are a copy of them, its own to change.
#pragma once
#include "play.h"
#include "flow.h"

namespace game {
struct Tunnel {
  double wind, aoa, beta, free, held, wingArea, span, th, ps, thd, psd; // (told: m/s; degrees; metres; and the swing: radians, and a second. src/tunnelK.js has the same list)
  double F[3], T[3], Fw[3], q[4], mach, stallFrac, stalled, stallAt, liftMax, margin, pitchStiff, yawStiff, stallSharp; // (answered: the force and the moment in the body's axes; the force in the tunnel's; stallAt, margin: NaN, none)
  double* strips; i32 n, room; // (10 numbers a strip: flight.h aero's probe)
  static constexpr double RAD = 0.017453292519943295, FROM = -10, TO = 35;

  static Qt turned(double pitch, double yaw) { const double a = fsin(pitch / 2), b = fcos(pitch / 2), c = fsin(yaw / 2), e = fcos(yaw / 2); return {a * e, b * c, -a * c, b * e}; }
  static double wrap(double a) { return jatan2(fsin(a), fcos(a)); }
  // the air at V on it at attitude u, turning at w (its own axes)
  struct Load { V3 F, T; };
  static Load load(Flight& f, Qt u, double V, V3 w, double* probe = 0) { Load o = {}; f.w = w; const V3 v = rot({0, 0, -V}, inv(u)); const double s = len(v); f.aero(v, s, airDensity(0), s / speedOfSound(0), cl1(f.h.cePitch), o.F, o.T, probe); return o; }
  static Flight& calm(Flight& f) { f.h.cePitch = f.h.pitch; f.h.ceRoll = f.h.roll; f.h.ceYaw = f.h.yaw; f.h.trim = 0; return f; }
  V3 turning(Qt u) const { V3 w = rot({0, psd, 0}, inv(u)); w.x += thd; return w; }

  void swing(Flight& f, double dt) {
    if (held) { thd = psd = 0; return; }
    const double qd = 0.5 * airDensity(0) * wind * wind; const int k = (int)hi(1, __builtin_ceil(dt * 240 * clampd(sq(qd / 150000), 1, 4))); const double h = lo(dt, 0.05) / k, *I = f.I.m;
    for (int i = 0; i < k; i++) {
      const Qt u = turned(th, ps); const V3 M = rot(load(f, u, wind, turning(u)).T * f.h.aeroTorque, u); const double c = fcos(th), s = fsin(th);
      thd = clampd(thd + (dot(M, rot({1, 0, 0}, u)) / I[0] - 0.35 * thd) * h, -9, 9); psd = clampd(psd + (M.y / (I[4] * c * c + I[8] * s * s) - 0.35 * psd) * h, -9, 9); th += thd * h; ps += psd * h;
    }
    if (ab(ps) > 4 * PI) ps = wrap(ps); if (ab(th) > 4 * PI) th = wrap(th);
  }
  void step(Flight& f, double dt) {
    calm(f); if (free && dt > 0) swing(f, dt);
    if (room < f.A.ns) { hfree(strips); room = f.A.ns; strips = (double*)halloc(room * 80); } n = f.A.ns; memset(strips, 0, n * 80);
    const Qt u = free ? turned(th, ps) : turned(aoa * RAD, beta * RAD); const Load o = load(f, u, wind, free ? turning(u) : V3{0, 0, 0}, strips); put(F, o.F); put(T, o.T); put(Fw, rot(o.F, u)); q[0] = u.x; q[1] = u.y; q[2] = u.z; q[3] = u.w;
    // stalled: a third or more of the main wing's area past its stall angle (in Arcade air the lift never drops, so nothing stalls)
    double all = 0, lost = 0; for (int i = 0; i < f.A.np; i++) { const Part& p = f.A.P[i]; if (p.alive && p.wing) for (int k = p.s0; k < p.s1; k++) if (const Surf& s = f.A.S[k]; ab(s.ny) > 0.6) { all += s.area; if (strips[k * 10 + 2] && ab(strips[k * 10]) < 1.5) lost += s.area; } }
    stallFrac = all > 0 ? lost / all : 0; stallSharp = f.h.stallSharp; stalled = stallSharp > 0 && wind > 8 && stallFrac > 0.33; mach = wind / speedOfSound(0);
  }
  void study(Flight& f) {
    calm(f); const V3 still = {0, 0, 0};
    // the stall: the first peak in lift with the lift falling away after it (on a jet the body's own push at very high angles can climb again later: that
    // isn't the wing)
    double best = -INF, at = 0; stallAt = NONE_H;
    for (double a = FROM; a <= TO + 10; a += 0.5) { const Qt u = turned(a * RAD, beta * RAD); const double L = rot(load(f, u, wind, still).F, u).y; if (L > best) { best = L; at = a; } else if (best > 0.1 * f.h.mass * GR && L < best * 0.97) { if (wingArea > 0.5) stallAt = at; break; } }
    liftMax = best;
    // how the moments change with angle: a degree either side
    const double V = hi(wind, 25), a0 = clampd(free ? 2 : aoa, -4, 10); double lift; auto moment = [&](double a, double b) { const Qt u = turned(a * RAD, b * RAD); const Load o = load(f, u, V, still); lift = rot(o.F, u).y; return o.T * f.h.aeroTorque; };
    const double up = moment(a0 + 1, 0).x, Lu = lift, down = moment(a0 - 1, 0).x, Ld = lift, right = moment(a0, 1).y, left = moment(a0, -1).y, dM = (up - down) / (2 * RAD), dL = (Lu - Ld) / (2 * RAD), dN = (right - left) / (2 * RAD);
    const double qd = 0.5 * airDensity(0) * V * V, chord = wingArea > 0 ? sq(wingArea / 7) : 1, area = hi(1, wingArea);
    margin = dL > qd * 0.05 ? -dM / (dL * chord) : NONE_H; pitchStiff = -dM / (qd * area * chord); yawStiff = -dN / (qd * area * hi(1, span)); // (margin: in chords; all: + swings back to the wind)
  }
  // what of it the smoke goes by (five numbers a strip: there, its lift, stalled, its angle, and with its flap or rudder)
  void smoke(Flow& s) const { areset(); double* o = (double*)aalloc(hi(1, n) * 40); for (int k = 0; k < n; k++) { const double* p = strips + k * 10; double* e = o + k * 5; e[0] = 1; e[1] = p[3]; e[2] = p[2]; e[3] = p[0]; e[4] = p[1]; } s.state({q[0], q[1], q[2], q[3]}, mach, o, airDensity(0) * wind * wind, stallSharp > 0); }
};
EX(tunNew) Tunnel* tunNew() { Tunnel* t = (Tunnel*)halloc(sizeof(Tunnel)); memset((void*)t, 0, sizeof *t); return t; }
EX(tunFree) void tunFree(Tunnel* t) { hfree(t->strips); hfree(t); }
EX(tunStep) void tunStep(Tunnel* t, double* d, const i32* n, double dt) { Vehicle A = fresh(d, n); Flight f(A); t->step(f, dt); }
EX(tunStudy) void tunStudy(Tunnel* t, double* d, const i32* n) { Vehicle A = fresh(d, n); Flight f(A); t->study(f); }
EX(tunSmoke) void tunSmoke(Tunnel* t, Flow* s) { t->smoke(*s); }
EX(tunStrips) double* tunStrips(Tunnel* t) { return t->strips; }
}
