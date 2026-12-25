// The two game modes with something to win (src/missions.js shows them): the ring race (where its rings stand, when one is flown through, its clock) and
// the landing challenge (its touch-down and score). And the launch complex as a flight has it (src/launchpad.js): what is solid of it, the service
// tower's arm swinging back, the steam and smoke of the launch.
#pragma once
#include "heard.h"
namespace game {
struct Race {
  static constexpr int RINGS = 12; struct Ring { V3 p, n; double passed, glow, size; }; // (glow, size: how it's drawn now: the next one pulses)
  double idx, time, done, R, count, through, over; Ring ring[RINGS]; double begun, cdT, cdNext, side; // (count, through, over: what happened in the last frame: a beat of the countdown (3 2 1 0, -1 none), a ring, the last one. side: which side of the next ring you were on; NaN: not looked at yet)
  // mode: 0 Arcade, 1 Pilot, 2 Simulator; radius: the vehicle's
  void begin(double seed, double cloud, int mode, double radius) {
    *this = {}; R = hi(mode == 0 ? 32 : mode == 1 ? 26 : 22, radius * 1.6); cdNext = 3; count = -1; side = NONE_H; // 3-2-1-GO countdown; the clock starts at GO (or as soon as you move off)
    long long s = (long long)seed * 31; const auto roll = [&] { s = s * 16807 % 2147483647; return s / 2147483647.0; }; V3 p = {0, W.rwyH + 150, -1500}; double heading = 0; // (north: -z)
    for (int i = 0; i < RINGS; i++) { // the lowest ground among a few headings: it follows valleys and canyons
      double best = INF, bh = 0, bg = 0; V3 bq = p; for (int c = -2; c <= 2; c++) {
        const double h = heading + c * 0.45 + (roll() - 0.5) * 0.2; const V3 q = {p.x + fsin(h) * -700, p.y, p.z + fcos(h) * -700}; double g = 0; for (int k = 1; k <= 4; k++) { const V3 a = p + (q - p) * (k * 0.25); g = hi(g, hi(gridAt(a.x, a.z), W.water)); }
        const double score = g + ab(c) * 20 + (hyp2(q.x, q.z) > 7000 ? 5000 : 0); if (score < best) { best = score; bh = h; bq = q; bg = g; } }
      heading = bh; bq.y = clampd(bg + 90 + roll() * 80, W.rwyH + 80, cloud - 100); ring[i].p = p = bq; }
    for (int i = 0; i < RINGS; i++) { const V3 q = ring[i].p, a = i ? ring[i - 1].p : V3{0, q.y, 0}, b = i + 1 < RINGS ? ring[i + 1].p : q + (q - a); ring[i].n = unit(V3{b.x - a.x, 0, b.z - a.z}); ring[i].glow = 1.2; ring[i].size = 1; }
  }
  void frame(const Head& h, double dt, double now) {
    count = -1; through = over = 0; if (done != 0) return; const V3 x = V(h, x);
    if (cdNext >= 0) { cdT += dt; if (cdT >= 0.6 + (3 - cdNext)) { count = cdNext; if (cdNext-- == 0) begun = 1; } } // a beat every second: 3 at 0.6 s, 2, 1, then GO
    if (h.airspeed > 5) begun = 1; if (begun != 0) time += dt; Ring* r = ring + (int)idx; const V3 to = x - r->p; const double s = dot(to, r->n);
    if (side < 0 && s >= 0 && len(to - r->n * s) < R + 2) { r->passed = 1; through = 1; if (++idx >= RINGS) { done = over = 1; return; } r++; }
    side = dot(x - r->p, r->n);
    for (int i = (int)idx; i < RINGS; i++) { const bool on = i == (int)idx; ring[i].glow = on ? 1.4 + fsin(now / 150) * 0.6 : 0.25; ring[i].size = on ? 1 : 0.8; }
  }
};
EX(rrSize) int rrSize() { return sizeof(Race); }
EX(rrNew) void rrNew(Race* R, double seed, double cloud, int mode, double radius) { R->begin(seed, cloud, mode, radius); }
EX(rrFrame) void rrFrame(Race* R, const double* d, double dt, double now) { R->frame(*(const Head*)d, dt, now); }

struct Approach {
  double done, score, vs, x, z, on, aim, crashed, over; double end, rwy; // (vs: how hard it touched down, NaN: not yet; x, z: where, as if coming from +z; on: the runway; aim: where the blocks are; over: it ended in the last frame. end: which end it comes from, +1 or -1; rwy: the runway's x)
  void begin(double e, double r) { *this = {}; end = e; rwy = r; vs = NONE_H; aim = W.rwyLen / 2 - 380; }
  static bool runway(double x, double z) { return ab(x) < W.rwyW / 2 && ab(z) < W.rwyLen / 2; }
  // hit: this frame's touch-down's speed (NaN none)
  void frame(const Head& h, double hit) {
    over = 0; if (done != 0) return; if (hit == hit && vs != vs) { vs = hit; x = h.xx - rwy; z = h.xz * end; on = runway(x, z); }
    if (vs == vs && len(V(h, v)) < 2 && h.onGround != 0) { // (stopped)
      done = over = 1; const double soft = clampd(1 - (vs - 0.6) / 3, 0, 1) * 400, line = clampd(1 - ab(x) / 18, 0, 1) * 250, spot = clampd(1 - ab(z - aim) / 500, 0, 1) * 250, stop = runway(h.xx - rwy, h.xz) ? 100 : 0; score = fl((on != 0 ? soft + line + spot + stop : soft * 0.5) * (h.sLost == 0 ? 1 : 0.3) + 0.5); return; }
    if (h.wrecked != 0) { done = over = crashed = 1; score = 0; }
  }
};
EX(apSize) int apSize() { return sizeof(Approach); }
EX(apNew) void apNew(Approach* A, double end, double rwy) { A->begin(end, rwy); }
EX(apFrame) void apFrame(Approach* A, const double* d, double hit) { A->frame(*(const Head*)d, hit); }

struct Launch {
  static constexpr double SITE = 56; static constexpr int SOLIDS = 64; // (SITE: the whole complex fits in this radius)
  struct Puff { V3 at, v; double col[3], s0, s1, life, a, drag, grav; }; struct Post { double x, z, r, y0, y1; }; // (Post: its place on the pad)
  double turn, armT, nPuff; Puff puff[12]; double x, z, cs, sn, yaw, half, top, floor, tower[4]; i32 stands, nSolid; Post solid[SOLIDS]; Dice dice; // (turn: how the arm is turned; tower: x, z, half its width, its top)
  V3 out(double lx, double y, double lz) const { return {x + lx * cs + lz * sn, y, z - lx * sn + lz * cs}; }
  // the solid thing p is in: O: its foot, how high it is, how wide
  bool hit(V3 p) const {
    const double dx = p.x - x, dz = p.z - z; if (dx * dx + dz * dz > (SITE + 8) * (SITE + 8)) return false; const double lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
    const auto is = [&](double a, double b, double y0, double y1, double r) { put(O, out(a, y0, b)); O[3] = y1 - y0; O[4] = r; return true; };
    if (stands && ab(lx - tower[0]) < tower[2] && ab(lz - tower[1]) < tower[2] && p.y > top - 1 && p.y < tower[3]) return is(tower[0], tower[1], top, tower[3], tower[2]);
    for (int k = 0; k < nSolid; k++) { const Post& s = solid[k]; if ((lx - s.x) * (lx - s.x) + (lz - s.z) * (lz - s.z) < s.r * s.r && p.y > s.y0 && p.y < s.y1) return is(s.x, s.z, s.y0, s.y1, s.r); } return false;
  }
  // lit: the engines' start has begun (the arm swings back to the tower). go: 0..1 thrust; steam and smoke billow out of the trench while the plume still reaches the pad (h: how high the vehicle is over the deck)
  void frame(double dt, double go, double h, bool lit) {
    nPuff = 0; if (!stands) return; if (lit || armT > 0) { armT = lo(1, armT + dt / 1.6); turn = -1.75 * (armT * armT * (3 - 2 * armT)); } const double k = go * hi(0, 1 - h / 70); if (k <= 0.02) return;
    for (int i = 0, n = (int)fl(k * 5 + dice.roll() + 0.5); i < n && nPuff < 12; i++) { // out of the trench's mouth, rolling along the spillway and up
      const double sp = 10 + 22 * k * dice.roll(), a = yaw + (dice.roll() - 0.5) * 1.1, g = 0.86 + dice.roll() * 0.12, up = 2 + dice.roll() * 6, life = 5 + dice.roll() * 4; puff[(int)nPuff++] = {out(0, floor + 1, half), {fsin(a) * sp, up, fcos(a) * sp}, {g, g, g}, 4, 20 + 18 * k, life, 0.8, 0.45, -0.8}; }
    for (int i = (int)fl(k * 2 + dice.roll() * 0.5 + 0.5); i > 0 && nPuff < 12; i--) { const double a = dice.roll() * 6.283185307179586, sp = 8 + 12 * k; puff[(int)nPuff++] = {out(0, top + 1, 0), {fcos(a) * sp, 1 + dice.roll() * 3, fsin(a) * sp}, {0.82, 0.81, 0.79}, 3, 14, 4, 0.6, 0.6, -0.5}; } // and out across the deck round the stand (the exhaust splashing off it)
  }
};
EX(lpSize) int lpSize() { return sizeof(Launch); }
// d: x, z, cos, sin and the angle it's turned, half its side, its top, the trench's floor; then what's solid (Post), n of them
EX(lpNew) void lpNew(Launch* L, const double* d, int n, u32 seed) { L->x = d[0]; L->z = d[1]; L->cs = d[2]; L->sn = d[3]; L->yaw = d[4]; L->half = d[5]; L->top = d[6]; L->floor = d[7]; L->nSolid = n < Launch::SOLIDS ? n : Launch::SOLIDS; memcpy(L->solid, d + 8, L->nSolid * sizeof(Launch::Post)); L->dice.s = seed ? seed : 1; }
// its stand made for a vehicle: the tower's place on the pad, half its width, its top; on: there is one
EX(lpStand) void lpStand(Launch* L, int on, double x, double z, double hw, double top) { L->stands = on; L->armT = L->turn = 0; L->tower[0] = x; L->tower[1] = z; L->tower[2] = hw; L->tower[3] = top; }
EX(lpHit) int lpHit(const Launch* L, double x, double y, double z) { return L->hit({x, y, z}); }
EX(lpFrame) void lpFrame(Launch* L, double dt, double go, double h, int lit) { L->frame(dt, go, h, lit); }
}
