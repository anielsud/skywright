// You in the air without a vehicle: falling free, under your parachute, and afloat where you came down in water. Always wearing the parachute: jump out of anything (step.h LEAP), or step off
// something high (afoot.h). The feet are the walker's own (people.h Foot), so whoever lands is simply on foot again.
//   free     the body's drag holds it at FLAT m/s lying flat, at DIVE head down; it also slows what the vehicle gave it. The stick: forward dives, back slows, to the side turns
//   chute    opened by the button at any height, by itself at `height()` over what is below (ground, water, a roof): as low as it can and still be gentle. It opens within PULL m/s2, HARD by itself. The stick: to
//            the side turns, forward is faster and steeper, back slows; held back at the end it flares: nearly level for a while, then it sinks again until let go
//   afloat   the head above the water; the stick paddles, and where it is shallow you stand up
//   poses    the joints worked out from the body's own lengths (as it stands), for people.h bonesOf to lay the bones along
#pragma once
#include "people.h"
namespace game {
struct Sky {
  enum { ON_FOOT, FALLING, OPEN, AFLOAT }; enum { NOTHING, LANDED, ROUGH, SPLASH, STANDS, OPENED }; // (how you are; what a step came to)
  static constexpr double FLAT = 55, DIVE = 80, SLOW = 48, AUTO = 60, PULL = 22, HARD = 30, FILL = 0.18, HIGH = 25, DEEP = 1.15, CLIMB = 1.6, FOLD = 1.8;
  double how, t, open, turn, dive, flare, brake, over; // (t: s in this state; open: how full the parachute is; turn: -1..1, to the right; dive: -1..1; flare: what's left of it, 1 to 0; brake; over: how high it is over what's below)
  double hard, fold, pitch, roll, sway, fast; // (hard: it opened by itself; fast: swimming hard; fold: s till the parachute on the ground is gone; pitch, roll: the body's)
  V3 at; Qt q; double wide, tall; // (the parachute as it is drawn: where its lines meet, how it is turned, how much of its width and height is there. wide 0: none)
  double mix[4]; V3 J0[NJ]; double had; // (how much of each pose; the body as it stands, about its hips and facing -z; had: worked out)

  bool up() const { return how == FALLING || how == OPEN; }
  // what is below: the ground, water, what is built, or a roof
  static At under(V3 x, double reach) { At g = envUnder({x.x, x.y + 0.75, x.z}, DOWN, reach); if (g.built) g.h = x.y + 0.75 - g.d; roofed(g, x.x, x.z, x.y, roundAt(x.x, x.z, 1, 0)); return g; }
  // how high it opens by itself, falling at v: room to fill, to slow down, and a moment under it
  static double height(double v) { return hi(AUTO, v * FILL + v * v / (2 * HARD) + 4); }
  void begin(int h) { how = h; t = 0; if (h == FALLING) { open = turn = dive = brake = hard = fold = wide = 0; flare = 1; pitch = roll = 0; } }
  void pull(bool itself) { begin(OPEN); hard = itself; open = 0; }

  // dt of it, the feet F: sx, sy: the stick; button: the parachute's -> what came of it
  int step(Foot& F, double dt, double sx, double sy, bool button, const Body* B, Crowd* C, double ct) {
    t += dt; const double e = 1 - fexp(-dt * 5); turn += (sx - turn) * e; dive += (sy - dive) * e; int did = NOTHING;
    if (how == AFLOAT) return swim(F, dt, sx, sy, B, C, ct);
    const At g = under(F.x, 600); over = F.x.y - g.h; F.gh = g.h; F.gn = g.n; F.gt = g.type;
    if (how == FALLING && (button || (F.v.y < -3 && over < height(-F.v.y)) || (t > 0.5 && over < AUTO))) { pull(!button); did = OPENED; }
    const int n = (int)clampd(__builtin_ceil(len(F.v) * dt / 0.3), 1, 64); const double h = dt / n;
    for (int k = 0; k < n; k++) {
      if (how == FALLING) free(F, h); else sail(F, h); const double was = F.x.y; F.x = F.x + F.v * h; const Round R = roundAt(F.x.x, F.x.z, 1.3, B); collide(F, R, 0, ct);
      At q = envUnder({F.x.x, hi(was, F.x.y) + 0.75, F.x.z}, DOWN, 3); if (q.built) q.h = hi(was, F.x.y) + 0.75 - q.d; roofed(q, F.x.x, F.x.z, hi(was, F.x.y), R); if (F.x.y > q.h) continue;
      F.gh = q.h; F.gn = q.n; F.gt = q.type; over = 0; if (how == OPEN) fold = FOLD; F.onGround = 0;
      if (q.type == T_WATER) { F.x.y = q.h - DEEP; F.v = {F.v.x * 0.2, 0, F.v.z * 0.2}; begin(AFLOAT); return SPLASH; }
      const bool rough = -F.v.y > 6.5 || hyp2(F.v.x, F.v.z) > 13.5 || q.n.y < SLOPE; F.x.y = q.h; F.onGround = 1; F.air = 0; how = ON_FOOT; t = 0; return rough ? ROUGH : LANDED;
    }
    F.onGround = 0; F.air = 1; return did;
  }
  // falling free: the air's drag against how it wants to go. (Worked out exactly for a step: it is let go at up to 300 m/s)
  void free(Foot& F, double h) {
    F.head -= turn * 1.5 * h; const double top = dive > 0 ? FLAT + (DIVE - FLAT) * dive : FLAT + (FLAT - SLOW) * dive, along = dive > 0 ? 8 + 10 * dive : 8 + 11 * dive; const V3 f = {-fsin(F.head), 0, -fcos(F.head)}; const double sp = hi(len(F.v), 12), k = 9.81 * sp / (top * top), s = fexp(-k * h);
    F.v.x = f.x * along + (F.v.x - f.x * along) * s; F.v.z = f.z * along + (F.v.z - f.z * along) * s; F.v.y = F.v.y * s - 9.81 * h;
  }
  // under the parachute: pulled towards how it glides, no harder than it opens
  void sail(Foot& F, double h) {
    open = lo(1, open + h / FILL * (open < 0.3 ? 0.8 : 1)); const double b = brake += (hi(0, -dive) - brake) * (1 - fexp(-h * 8)), fast = hi(0, dive); if (b > 0.35 && open >= 1 && t > 2) flare = hi(0, flare - h / 2.6); else if (b < 0.2) flare = lo(1, flare + h / 3);
    F.head -= turn * (0.95 - 0.3 * b) * h; const double u = 9 + 4 * fast - 5.5 * b, w = 4.6 + 3.2 * fast + 0.9 * b, sink = w + (0.9 - w) * smooth(lo(1, b * 1.4)) * smooth(lo(1, flare * 4)); const V3 f = {-fsin(F.head), 0, -fcos(F.head)}, to = f * u + V3{0, -sink - 1.5 * turn * turn, 0}, d = to - F.v; const double l = len(d), most = (hard != 0 ? HARD : PULL) * open * open;
    if (l > 1e-9) F.v = F.v + d * (lo(l, lo(most, l * 3.2) * h) / l); F.v.y -= 9.81 * (1 - open) * h;
  }
  static double smooth(double q) { return q * q * (3 - 2 * q); }
  int swim(Foot& F, double dt, double sx, double sy, const Body* B, Crowd* C, double ct) {
    F.head -= turn * 1.6 * dt; const V3 f = {-fsin(F.head), 0, -fcos(F.head)}, to = f * (dive > 0 ? dive * (fast != 0 ? 3 : 1.8) : dive * 0.6); const double e = 1 - fexp(-dt * 1.5); F.v.x += (to.x - F.v.x) * e; F.v.z += (to.z - F.v.z) * e; F.v.y = 0; const V3 x0 = F.x; F.x.x += F.v.x * dt; F.x.z += F.v.z * dt; collide(F, roundAt(F.x.x, F.x.z, 1.3, B), C, ct);
    const double top = x0.y + DEEP; const At g = below(F.x.x, F.x.z, top); if (g.type != T_WATER) { if (g.h < top + CLIMB && g.n.y >= SLOPE) { F.x.y = g.h; F.v = {0, 0, 0}; F.gh = g.h; F.gn = g.n; F.gt = g.type; F.onGround = 1; F.air = 0; how = ON_FOOT; t = 0; return STANDS; } F.x = x0; F.v = {0, 0, 0}; F.blocked++; return NOTHING; }
    F.gh = g.h; F.gt = g.type; F.onGround = 0; F.x.y += (g.h - DEEP + 0.05 * fsin(t * 1.7) - F.x.y) * (1 - fexp(-dt * 3)); return NOTHING;
  }

  // ---- how it looks. J: the joints standing (in the world), turn: which way they face
  void body(const V3* J, double way) { const Qt b = turnAbout({0, 1, 0}, -way); for (int i = 0; i < NJ; i++) J0[i] = rot(J[i] - J[PELVIS], b); had = 1; }
  // a limb's ways, right side: arm, forearm, thigh, shin, foot (x out to the side, y to the head, z to the back)
  struct Limbs { V3 d[5]; }; static constexpr int POSES = 4;
  static const Limbs& pose(int k) {
    static const Limbs P[POSES] = {
      {{{0.92, 0.12, 0.3}, {0.3, 0.85, 0.35}, {0.32, -0.95, 0.18}, {0.12, -0.62, 0.78}, {0, -0.75, 0.66}}}, // (flat: arms and legs out, bent up behind it by the air)
      {{{0.34, -0.93, 0.12}, {0.2, -0.98, 0.1}, {0.1, -1, 0.04}, {0.05, -1, 0.1}, {0, -1, 0.1}}}, // (diving: arms back along its sides)
      {{{0.42, 0.72, -0.35}, {-0.05, 1, 0.05}, {0.1, -0.93, -0.36}, {0.02, -0.97, 0.22}, {0, -0.55, -0.83}}}, // (hanging: hands up at the lines)
      {{{0.85, -0.2, -0.45}, {0.55, 0.1, -0.83}, {0.2, -0.94, -0.28}, {0.05, -0.88, 0.47}, {0, -0.9, -0.3}}}}; // (afloat)
    return P[k];
  }
  // the joints as it is now, its feet at x, facing `way` -> P. dt: how far to ease towards it
  void posed(V3* P, V3 x, double way, double dt) {
    const double e = 1 - fexp(-dt * 7), dv = clampd(dive, 0, 1); double want[POSES] = {}; if (how == FALLING) { want[1] = dv; want[0] = 1 - dv; } else if (how == AFLOAT) want[3] = 1; else want[2] = 1; double sum = 0; for (int k = 0; k < POSES; k++) sum += mix[k]; for (int k = 0; k < POSES; k++) mix[k] += (want[k] - mix[k]) * (sum > 0.5 ? e : 1);
    const double lie = how == FALLING ? -1.38 - 0.85 * dv + 0.25 * hi(0, -dive) : how == AFLOAT ? -0.12 : 0.1 * open * brake - 0.12, bank = how == FALLING ? turn * 0.55 : 0; pitch += (lie - pitch) * e; roll += (bank - roll) * e; const Qt face = turnAbout({0, 1, 0}, way), lean = how == OPEN ? turnAbout({0, 0, 1}, -0.5 * turn) : Qt{0, 0, 0, 1}, r = mul(face, mul(lean, mul(turnAbout({1, 0, 0}, pitch), turnAbout({0, 1, 0}, roll))));
    const V3 hips = x + V3{0, J0[PELVIS].y - J0[ANR].y + 0.08, 0}; static const u8 CORE[] = {PELVIS, NECK, HEAD_, SHR, SHL, HIPR, HIPL}, ARM[2][3] = {{SHR, ELR, WRR}, {SHL, ELL, WRL}}, LEG[2][4] = {{HIPR, KNR, ANR, TOER}, {HIPL, KNL, ANL, TOEL}}; V3 L[NJ]; for (int i : CORE) L[i] = J0[i]; const double wave = fsin(t * 6) * 0.03, kick = how == AFLOAT ? fsin(t * 5) * 0.25 : how == FALLING ? wave : 0, pulls = how == OPEN ? brake : 0;
    for (int s = 0; s < 2; s++) {
      const double m = s ? -1 : 1, one = how == OPEN ? clampd(pulls + hi(0, turn * m) * 0.8, 0, 1) : 0; V3 d[5]; for (int j = 0; j < 5; j++) { V3 v = {0, 0, 0}; for (int k = 0; k < POSES; k++) v = v + pose(k).d[j] * mix[k]; d[j] = v; } d[0] = d[0] + (V3{0.62, -0.35, -0.35} - d[0]) * one; d[1] = d[1] + (V3{0.02, 0.8, -0.5} - d[1]) * one; d[0].y += wave * m; d[3].z += kick * m;
      for (V3& v : d) { v.x *= m; v = unit(v); } const auto far = [&](int a, int b) { return len(J0[a] - J0[b]); }; const u8 *A = ARM[s], *G = LEG[s]; L[A[1]] = L[A[0]] + d[0] * far(A[0], A[1]); L[A[2]] = L[A[1]] + d[1] * far(A[1], A[2]); L[G[1]] = L[G[0]] + d[2] * far(G[0], G[1]); L[G[2]] = L[G[1]] + d[3] * far(G[1], G[2]); L[G[3]] = L[G[2]] + d[4] * far(G[2], G[3]);
    }
    for (int i = 0; i < NJ; i++) P[i] = hips + rot(L[i], r);
    if (how == OPEN) { q = mul(face, mul(turnAbout({0, 0, 1}, -0.5 * turn), turnAbout({1, 0, 0}, 0.12 * brake - 0.1 * hi(0, dive)))); at = (P[SHR] + P[SHL]) * 0.5; wide = 0.12 + 0.88 * smooth(open); tall = 0.35 + 0.65 * smooth(lo(1, open * 1.6)); }
  }
  // the parachute once you are down: it falls ahead of you (behind, it would be right before the camera) and lies there a moment
  void folds(double dt, V3 feet) { if (!(fold > 0)) return; fold -= dt; if (fold <= 0) { fold = wide = 0; return; } const double u = 1 - fold / FOLD; q = mul(q, turnAbout({1, 0, 0}, dt * -0.95)); wide = lo(1, 1.15 - u); tall = 1 - 0.55 * u; at = {feet.x, at.y - dt * 1.1, feet.z}; /* (its lines are still on you: you run on a few steps) */ }
};
}
