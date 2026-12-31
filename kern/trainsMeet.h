// New York's trains (trains.h) meeting you: whatever you are in, and you on foot. A train is far the heavier and never gives way: you are put out of it, thrown the way it goes, and what of your vehicle it struck is hurt as by the ground at that speed.
#pragma once
#include "flight.h"
#include "trains.h"
namespace game {
enum { C_WALL = C_OVERLOAD + 1, C_BUILDING, C_TREE, C_BIRD, C_TRAIN }; // (why a part broke, after flight.h's own)
namespace trains {
struct Coach { V3 c, x, y, z, v; double h[3]; }; // (a car as a box: its middle, its own axes, half its size, how it moves)
static Coach coachOf(int make, V3 p, V3 d, double v) { const Look& K = LOOK[make]; const V3 x = unit(cross({0, 1, 0}, d)), y = cross(d, x); const double t = (K.top - RAIL) / 2; return {p + y * t, x, y, d, d * v, {K.half, t, K.len / 2}}; }
// a point that came from `from` to `to` (both as the car sees them): where into it. n: which way is out, deep: how far. Which way it came in, or if it was in it before, the shortest way
static bool into(const Coach& C, V3 from, V3 to, V3& n, double& deep) {
  const V3 ax[3] = {C.x, C.y, C.z}; double a[3], b[3], t0 = 0, t1 = 1; int in = -1; double way = 1; const V3 f = from - C.c, g = to - C.c; for (int e = 0; e < 3; e++) { a[e] = dot(f, ax[e]); b[e] = dot(g, ax[e]); }
  for (int e = 0; e < 3; e++) { const double D = b[e] - a[e], h = C.h[e]; if (ab(D) < 1e-9) { if (ab(a[e]) >= h) return false; continue; } double u = (-h - a[e]) / D, w = (h - a[e]) / D, s = -1; if (u > w) { const double q = u; u = w; w = q; s = 1; } if (u > t0) { t0 = u; in = e; way = s; } t1 = lo(t1, w); if (t0 >= t1) return false; }
  if (in < 0) { double best = INF; for (int e = 0; e < 3; e++) { const double q = C.h[e] - ab(b[e]); if (q < best) { best = q; in = e; way = b[e] < 0 ? -1 : 1; } } if (best <= 0) return false; /* (it has left it again by itself) */ }
  n = ax[in] * way; deep = C.h[in] - b[in] * way; return deep > 0;
}
// a vehicle, dt after it was last looked at -> the hardest blow, m/s (0: none), and where
static double meets(const Trains& T, double clock, Vehicle& A, double dt, V3& where) {
  Head& h = A.h; if (h.dead != 0) return 0; Flight F(A); const double fast = len(F.v) + 40, r = h.radius + 1 + fast * dt; double worst = 0; const double thr = 4.5 * h.crashMult;
  T.near(clock, F.x, r + 16, [&](int, int, int, int make, u32, V3 p, V3 d, bool, bool, double v) {
    if (h.dead != 0) return; const Coach C = coachOf(make, p, d, v); const V3 e = F.x - C.c; if (ab(dot(e, C.x)) > C.h[0] + r || ab(dot(e, C.y)) > C.h[1] + r || ab(dot(e, C.z)) > C.h[2] + r) return;
    // what of it is in the car: its outline's points, its wheels, its parts' middles, and of a car or a boat the box round it, whose sides are longer than a train is wide
    V3 n = {0, 0, 0}, at = {0, 0, 0}; double deep = 0; int many = 0; static double struck[512]; const int np = A.np < 512 ? A.np : 512; for (int i = 0; i < np; i++) struck[i] = 0;
    const auto look = [&](V3 q, int part) { V3 m; double g; const V3 u = F.velAt(q - F.x) - C.v; if (!into(C, q - u * dt, q, m, g)) return; if (part >= 0 && part < np) struck[part] = 1; if (g > deep + 0.05) { deep = g; n = m; at = q; many = 1; } else if (g > deep - 0.05 && dot(m, n) > .9) { at = at + q; many++; deep = hi(deep, g); } };
    for (int i = 0; i < A.np; i++) { const Part& P = A.P[i]; if (!P.alive) continue; look(F.at(V(P, c)), i); for (int k = P.h0; k < P.h1; k++) look(F.at(A.H[k]), i); for (int k = P.w0; k < P.w1; k++) { const Wheel& W = A.Wh[k]; look(F.at(V(W, t) + V(W, d) * W.len), i); } }
    if (h.isCar != 0 || h.isBoat != 0) { if (!F.boxed) F.makeBox(); const V3 a = F.box[0], b = F.box[7]; for (int k = 0; k < 125; k++) { const int i = k % 5, j = k / 5 % 5, l = k / 25; if (i % 4 && j % 4 && l % 4) continue; look(F.at({a.x + (b.x - a.x) * i / 4, a.y + (b.y - a.y) * j / 4, a.z + (b.z - a.z) * l / 4}), -1); } }
    if (!many) return; at = at * (1.0 / many); F.x = F.x + n * (deep + .01); const V3 a = at + n * deep - F.x + n * .01; const double vn = dot(F.velAt(a) - C.v, n); if (vn >= 0) return;
    const double j = -1.2 * vn / F.eff(a, n); F.impulse(a, n * j); V3 t = F.velAt(a) - C.v; t = t + n * -dot(t, n); const double l = len(t); if (l > 1e-3) { t = t * (1 / l); F.impulse(a, t * -lo(.4 * j, l / F.eff(a, t))); } F.w = rot(F.wW, inv(F.q)); if (-vn > worst) { worst = -vn; where = at; }
    if (-vn <= thr) return; bool any = false; for (int i = 0; i < np; i++) any |= struck[i] != 0; if (!any) { int k = -1; double bd = INF; for (int i = 0; i < np; i++) if (A.P[i].alive) { const V3 q = F.at(V(A.P[i], c)) - at; if (dot(q, q) < bd) { bd = dot(q, q); k = i; } } if (k >= 0) struck[k] = 1; }
    FL.CAUSE = {C_TRAIN, -vn, thr, 0, 0}; for (int i = 0; i < np && h.dead == 0; i++) if (struck[i] != 0 && A.P[i].alive) F.damage(i, (-vn - thr) * (-vn - thr) * 22 / (A.P[i].core ? 3 : 1)); FL.CAUSE = {};
  }); return worst;
}
// someone standing at f (tall: how far up they reach): where they are pushed to, and how the train goes -> 0 none, 1 pushed aside by one that stands, 2 knocked down
static int meets(const Trains& T, double clock, V3 f, double tall, V3& push, V3& v) {
  int hit = 0; T.near(clock, f, 20, [&](int, int, int, int make, u32, V3 p, V3 d, bool, bool, double fast) {
    if (hit == 2) return; Coach C = coachOf(make, p, d, fast); C.h[0] += .3; C.h[2] += .3; C.h[1] += tall / 2; const V3 q = f + V3{0, tall / 2, 0}; V3 n; double deep; if (!into(C, q, q, n, deep)) return; if (ab(n.y) > .7) { const double s = dot(q - C.c, C.x); n = C.x * (s < 0 ? -1 : 1); deep = C.h[0] - ab(s); } push = n * deep; v = C.v; hit = ab(fast) > 1.5 ? 2 : 1;
  }); return hit;
}
}
}
// (tests) a vehicle meeting them at a time of the clock -> the hardest blow; someone on foot -> 0, 1, 2 and o: where they are pushed to, how the train goes
EX(trainsHit) double trainsHit(double* d, const i32* n, double clock, double dt) { using namespace game; FL.nEv = FL.nOff = FL.nBits = 0; FL.CAUSE = {}; Vehicle A = vehicleAt(d, n); const trains::Trains* T = trains::here(); V3 p; return T ? trains::meets(*T, clock, A, dt, p) : -1; }
EX(trainsFoot) int trainsFoot(double clock, double x, double y, double z, double* o) { using namespace game; const trains::Trains* T = trains::here(); V3 p = {0, 0, 0}, v = {0, 0, 0}; const int r = T ? trains::meets(*T, clock, {x, y, z}, 1.7, p, v) : -1; put(o, p); put(o + 3, v); return r; }
EX(trainsStops) int trainsStops(double* o, int most) { using namespace game; const trains::Trains* T = trains::here(); int n = 0; if (T) for (int i = 0; i < T->n; i++) for (int k = 0; k < T->L[i].stops && n < most; k++) { const trains::Leg& l = T->L[i]; const V3 p = l.at(l.stop[k] / 10.0); double* q = o + n++ * 6; q[0] = i; q[1] = l.stop[k] / 10.0; put(q + 2, p); q[5] = l.kind; } return n; }
// (for the tests) the puffs of smoke of dt before that time of the clock, seen from there -> how many: where, how each moves, whether its engine stands
EX(trainsSmoke) int trainsSmoke(double clock, double dt, double x, double y, double z, double* o, int most) { using namespace game; const trains::Trains* T = trains::here(); int n = 0; if (T) trains::smoke(*T, clock, dt, {x, y, z}, [&](V3 p, V3 v, double, bool stands) { if (n == most) return; double* q = o + n++ * 7; put(q, p); put(q + 3, v); q[6] = stands; }); return n; }
