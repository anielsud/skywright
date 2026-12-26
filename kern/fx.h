// The flight's particles (src/effects.js is the page's side): smoke and fire, a ring of starts each. A particle's motion has fixed
// laws, so its start is all that is kept: the vertex stage works out where it is from that and the clock (gfx/materials/fx_low.mat).
// What an explosion, a splash, a burning engine is made of is here, so that a falling building's dust costs no calls out.
#pragma once
#include "flight.h"
namespace game {
static inline double jig(double a) { return (rnd() - 0.5) * 2 * a; } // (either side of 0, up to a)
static const int FXN = 20; // (numbers a start: fx_low.mat's five texels)
struct Puffs {
  float* R; i32 cap, head, used, spawns; double t, end, wx, wz; // (head: where the next goes; used: how many of the ring have been; spawns: how many begun in all; end: when the last dies)
  void make(int n) { memset(this, 0, sizeof *this); cap = n; R = (float*)halloc(n * FXN * 4); memset(R, 0, n * FXN * 4); }
  void add(double x, double y, double z, double vx, double vy, double vz, double life, double s0, double s1, double r, double g, double b, double a, double drag = 0.5, double grav = 0) {
    const int i = head; const double v[FXN] = {x, y, z, t, vx, vy, vz, life, wx, wz, drag, grav, r, g, b, a, s0, s1, rnd() * 6.28, (rnd() - 0.5) * 1.2}; float* q = R + i * FXN; for (int k = 0; k < FXN; k++) q[k] = (float)v[k];
    if (i + 1 > used) used = i + 1; head = (i + 1) % cap; end = hi(end, t + life); spawns++;
  }
};
enum { FX_TRAIL, FX_ENGINE, FX_FLAME, FX_BURN, FX_SPARKS, FX_DUST, FX_SPRAY, FX_SPLASH, FX_TIRE, FX_FEATHERS, FX_LEAVES, FX_EXPLODE };
struct Wake; struct Rush; struct Sonic; // (trails.h, sonic.h)
struct Fx {
  Puffs smoke, fire; Wake* wake; Rush* rush; Row<Sonic*> sonics; /* (a boat's, a rocket's, or 0; one a vehicle that can go fast, the other players' too) */ struct { V3 p; double t, k; i32 on; } boom; // (boom: the light of the last explosion: where, how old, how strong (1: one of power 1): flash.h draws it on the ground)
  const Puffs& pool(int k) const { return k ? fire : smoke; }
  static constexpr double FLASH = 1.2; // (s: how long it lasts)
  double glow() const { return boom.on ? hi(0, 1 - boom.t / FLASH) : 0; }
  static double j(double s) { return (rnd() - 0.5) * s; }
  void trail(V3 p, V3 c, double size) { smoke.add(p.x + j(0.3), p.y + j(0.3), p.z + j(0.3), j(1), j(1), j(1), 9, 1.2 * size, 9 * size, c.x, c.y, c.z, 0.75, 0.3, -0.05); }
  void engine(V3 p, V3 v, double dark) { smoke.add(p.x, p.y, p.z, v.x * 0.3 + j(1), v.y * 0.3 + 1, v.z * 0.3 + j(1), 4, 0.8, 7, dark, dark, dark, 0.55, 0.8, -0.8); }
  void flame(V3 p, V3 v, double size) { fire.add(p.x + j(size), p.y + j(size), p.z + j(size), v.x + j(2), v.y + 2 + rnd() * 3, v.z + j(2), 0.5 + rnd() * 0.5, size * 1.5, size * 0.4, 1, 0.45 + rnd() * 0.2, 0.12, 0.9, 1.5, -2); }
  void burn(V3 p, double k) {
    if (rnd() < k * 0.9) flame(p, {0, 0, 0}, 1.2 * k);
    if (rnd() < k * 0.6) smoke.add(p.x + j(2), p.y + 2, p.z + j(2), j(1), 4 + rnd() * 3, j(1), 8, 2, 16, 0.08, 0.08, 0.08, 0.7, 0.3, -0.4);
  }
  void sparks(V3 p, V3 v, int n) { while (n-- > 0) fire.add(p.x, p.y, p.z, v.x * 0.6 + j(14), rnd() * 6, v.z * 0.6 + j(14), 0.3 + rnd() * 0.6, 0.25, 0.05, 1, 0.75, 0.35, 1, 0.5, 9.8); }
  // kind: 0 earth, 1 sand, 2 snow, 3 rock
  void dust(V3 p, V3 v, int kind, int n) { static const double K[4][3] = {{0.55, 0.5, 0.38}, {0.78, 0.6, 0.42}, {0.95, 0.96, 1}, {0.55, 0.52, 0.5}}; const double* c = K[kind & 3];
    while (n-- > 0) smoke.add(p.x + j(1), p.y + 0.3, p.z + j(1), v.x * 0.2 + j(3), 1 + rnd() * 2, v.z * 0.2 + j(3), 2.5, 1, 6, c[0], c[1], c[2], 0.5, 1.2, -0.2); }
  void spray(V3 p, double speed) { const double n = lo(12, 2 + speed * 0.2); for (int i = 0; i < n; i++) smoke.add(p.x, p.y + 0.2, p.z, j(speed * 0.4), 2 + rnd() * speed * 0.25, j(speed * 0.4), 1.5, 0.6, 4, 0.95, 0.97, 1, 0.7, 0.8, 7); }
  void splash(V3 p, double power) { for (int i = 0; i < 30 + power; i++) smoke.add(p.x + j(4), p.y, p.z + j(4), j(power * 0.6), 4 + rnd() * power * 0.7, j(power * 0.6), 2.5, 1, 6, 0.95, 0.97, 1, 0.8, 0.5, 9.8); }
  void tire(V3 p) { for (int i = 0; i < 6; i++) smoke.add(p.x, p.y + 0.2, p.z, j(2), 0.5 + rnd(), j(2), 2, 0.5, 4, 0.82, 0.82, 0.82, 0.55, 1.5, -0.1); }
  void feathers(V3 p) { for (int i = 0; i < 25; i++) smoke.add(p.x, p.y, p.z, j(10), j(10), j(10), 3, 0.25, 0.3, 1, 1, 1, 0.9, 2.5, 0.8); }
  void leaves(V3 p) { for (int i = 0; i < 30; i++) smoke.add(p.x, p.y, p.z, j(10), rnd() * 6, j(10), 3, 0.3, 0.4, 0.25, 0.45, 0.15, 0.95, 2, 2); }
  void explode(V3 p, double power) {
    for (int i = 0; i < 60 * power; i++) { V3 d = {j(2), rnd(), j(2)}; const double l = len(d); d = d * ((4 + rnd() * 14 * power) / (l > 1e-9 ? l : 1)); fire.add(p.x, p.y + 1, p.z, d.x, d.y, d.z, 0.6 + rnd() * 0.9, 3 * power, 7 * power, 1, 0.55 + rnd() * 0.3, 0.15, 1, 2.2, -1); }
    for (int i = 0; i < 40 * power; i++) smoke.add(p.x + j(6), p.y + 2 + rnd() * 4, p.z + j(6), j(8), 3 + rnd() * 8, j(8), 6 + rnd() * 6, 4, 22 * power, 0.12, 0.11, 0.1, 0.75, 0.8, -0.6);
    sparks(p, {0, 0, 0}, 40); boom = {{p.x, p.y + 3, p.z}, 0, hi(power, boom.k * glow()), 1};
  }
};
EX(fxNew) Fx* fxNew(int smoke, int fire) { Fx* F = (Fx*)halloc(sizeof(Fx)); memset(F, 0, sizeof *F); F->smoke.make(smoke); F->fire.make(fire); return F; }
EX(fxEnd) void fxEnd(Fx* F) { hfree(F->smoke.R); hfree(F->fire.R); hfree(F->wake); hfree(F->rush); for (int i = 0; i < F->sonics.n; i++) hfree(F->sonics.p[i]); hfree(F->sonics.p); hfree(F); }
EX(fxAdd) void fxAdd(Fx* F, int fire, double x, double y, double z, double vx, double vy, double vz, double life, double s0, double s1, double r, double g, double b, double a, double drag, double grav) { (fire ? F->fire : F->smoke).add(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, drag, grav); }
// one of the effects at p: v how it goes (a trail: its colour), a and k its numbers (size, power, speed, how many; dust: its kind)
EX(fxDo) void fxDo(Fx* F, int what, double x, double y, double z, double vx, double vy, double vz, double a, int k) {
  const V3 p = {x, y, z}, v = {vx, vy, vz};
  switch (what) { case FX_TRAIL: return F->trail(p, v, a); case FX_ENGINE: return F->engine(p, v, a); case FX_FLAME: return F->flame(p, v, a); case FX_BURN: return F->burn(p, a); case FX_SPARKS: return F->sparks(p, v, (int)a); case FX_DUST: return F->dust(p, v, k, (int)a);
    case FX_SPRAY: return F->spray(p, a); case FX_SPLASH: return F->splash(p, a); case FX_TIRE: return F->tire(p); case FX_FEATHERS: return F->feathers(p); case FX_LEAVES: return F->leaves(p); case FX_EXPLODE: return F->explode(p, a); }
}
EX(fxStep) void fxStep(Fx* F, double dt, double wx, double wz) { Puffs* P = &F->smoke; for (int k = 0; k < 2; k++, P = &F->fire) { P->t += dt; P->wx = wx; P->wz = wz; } auto& b = F->boom; if (b.on && (b.t += dt) > Fx::FLASH) b.on = 0; }
// a pool: O: its ring, how many of it are in use, where the next goes, its clock, when its last dies, how many there have been
EX(fxAt) void fxAt(const Fx* F, int fire) { const Puffs& P = F->pool(fire); FL.O[0] = (double)(uptr)P.R; FL.O[1] = P.used; FL.O[2] = P.head; FL.O[3] = P.t; FL.O[4] = P.end; FL.O[5] = P.spawns; }
EX(fxSeed) void fxSeed(u32 s) { FL.seed = s; } // (tests: whose chances these are)
}
