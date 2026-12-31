// Driving a train (#232): the one you ride is yours as soon as you push ahead up front. Only how fast it goes is yours: it keeps to its rails, to what its line's curves allow, stops before their end, and stays behind the train before it (a red signal); those behind it wait.
//   take   it is driven from now on, from where its timetable has it
//   drive  a step of it. u: 1 all the power there is, -1 the brakes, 0 it rolls on
// Left standing, it stays till nobody is near it (trainsDraw.h); then it runs by its timetable again.
#pragma once
#include "trains.h"
namespace game { namespace trains {
struct Drive {
  static constexpr double POWER = .9, BRAKES = 1.2, DRAG = .025, KEEPS = .85, STOPPED = .12; enum { NOTHING, STOPS, RED, SOON }; // (KEEPS: what it reckons its brakes are good for, before a curve or a red signal, m/s2)
  static bool drives(const Trains& T, int leg, double run) { return T.mine.on && T.mine.leg == leg && T.after(T.L[leg], run) == 0; }
  static void take(const Trains& T, double clock, int leg, int which) {
    const Leg& l = T.L[leg]; Mine& M = T.mine; const double now = fl((clock - l.first) / l.every), t = clock - l.first - (now - which) * l.every; double top = 0; for (u32 k = 0; k + 1 < l.nT; k++) top = hi(top, l.dt[k] / 10.0);
    memset((void*)&M, 0, sizeof M); M.leg = leg; M.run = now - which; M.s = l.front(t); M.v = hi(0, l.speed(t)); M.top = hi(top * 1.2, 8); M.mark = -1; M.on = M.held = true; lies(T);
  }
  // where its cars are
  static void lies(const Trains& T) {
    Mine& M = T.mine; const Leg& l = T.L[M.leg]; const Made& m = MADE[l.kind]; double u = 0; M.n = lo(m.leads + m.cars, 32); for (int j = 0; j < M.n; j++) { const int q = l.back ? m.leads + m.cars - 1 - j : j; const double w = LOOK[q < m.leads ? m.lead : m.car].len; const V3 a = l.at(M.s - u - w * .15), b = l.at(M.s - u - w * .85), d = unit(V3{a.x - b.x, 0, a.z - b.z}); M.at[j] = (a + b) * .5; M.way[j] = d; M.len[j] = (float)w; u += w; }
  }
  // as fast as the track bends allows there: 1 m/s2 sideways, as the timetables have it
  static double bend(const Leg& l, double s, double top) { const V3 a = l.at(s - 25), b = l.at(s), c = l.at(s + 25), e = unit(V3{b.x - a.x, 0, b.z - a.z}), g = unit(V3{c.x - b.x, 0, c.z - b.z}); const double k = ab(e.x * g.z - e.z * g.x) / 25; return clampd(sq(1 / hi(k, 1e-5)), 5, top); }
  static double at(double v, double a) { return sq(v * v + 2 * KEEPS * a); } /* (sq: the square root. As fast as it may go a m before a place it must take at v) */
  static int drive(const Trains& T, double clock, double dt, double u) {
    Mine& M = T.mine; const Leg& l = T.L[M.leg]; const double v0 = M.v, far = M.v * M.v / (2 * KEEPS) + 60; u = clampd(u, -1, 1);
    M.v += dt * (u > .1 ? u * POWER * hi(0, 1 - M.v * M.v / (M.top * M.top * 1.1)) : u < -.1 ? u * BRAKES : -DRAG); if (u <= .1 && M.v < .05) M.v = 0;
    double most = lo(M.top, at(0, hi(0, l.len - M.s - 1))); for (double a = 0; a < far && M.s + a < l.len; a += 15) most = lo(most, at(bend(l, M.s + a, M.top), a));
    // the nearest car on the way ahead, whoever's it is
    double gap = INF; const V3 nose = l.at(M.s); T.near(clock, nose, far + 90, [&](int, int, int, int make, u32, V3 p, V3 d, bool, bool, double) {
      if (M.over(p, -.5)) return; const double w = LOOK[make].len / 2; const V3 way = unit(V3{d.x, 0, d.z}); for (double a = 4; a < far + 80 && a < gap; a += 9) { const V3 e = l.at(M.s + a) - p; if (ab(e.y) < 3 && ab(e.x * way.z - e.z * way.x) < 1.7 && ab(e.x * way.x + e.z * way.z) < w + 4.5) { gap = a; return; } } });
    const double stops = sq(2 * KEEPS * hi(0, gap - 45)); most = lo(most, stops); const bool was = M.red; M.red = stops < 1.5; if (M.v > most) M.v = hi(most, M.v - 2 * dt); M.v = hi(0, M.v); M.s = lo(M.s + M.v * dt, l.len); if (M.s >= l.len) M.v = 0; lies(T);
    int did = M.red && !was ? RED : NOTHING; for (int k = 0; k < l.stops; k++) { const double e = l.stop[k] / 10.0 - M.s; if (v0 >= STOPPED && M.v < STOPPED && ab(e) < 40) { did = STOPS; M.mark = ab(e); } else if (e > 0 && e < 400 && e + M.v * dt >= 400 && did == NOTHING) { did = SOON; M.mark = e; } } return did;
  }
};
} }
// (for the tests) what: 0 drive the train nearest x, y, z, 1 a step of dt with u, 2 let go of it -> did; o: on, how far along, m/s, a red signal, how far from the mark, the leg, which train, its line's length
EX(trainsDrive) int trainsDrive(int what, double clock, double x, double y, double z, double* o) {
  using namespace game; const trains::Trains* T = trains::here(); if (!T) return -1; int did = 0; trains::Mine& M = T->mine; if (what == 0) { int leg = -1, which = 0; double best = INF; T->near(clock, {x, y, z}, 60, [&](int l, int k, int, int, u32, V3 p, V3, bool, bool, double) { const V3 e = p - V3{x, y, z}; if (dot(e, e) < best) { best = dot(e, e); leg = l; which = k; } }); if (leg < 0) return -1; trains::Drive::take(*T, clock, leg, which); } else if (what == 1) did = trains::Drive::drive(*T, clock, x, y); else M.on = M.held = false;
  o[0] = M.on; o[1] = M.s; o[2] = M.v; o[3] = M.red; o[4] = M.mark; o[5] = M.leg; o[6] = M.run; o[7] = M.on ? T->L[M.leg].len : 0; return did;
}
