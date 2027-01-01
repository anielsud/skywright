// What grows (src/woodsK.js calls it): a 275 m cell's trees, bushes, logs and stones, and a 16 m cell's grass. Each cell is a
// fixed sequence of candidates from its own random numbers, so it comes out the same whichever thread makes it and however often.
// In the ground's module (the stream workers) and in the game's (the page): the same code over the ground each has.
// How a cell is made, so that it costs what grows there and not what might:
//  - a candidate's numbers are drawn by their place in the sequence (rndAt): one that fails uses its first three, not all seven
//  - the forest, its clumps and the ground's slope come from a grid over the cell (13 x 13 points near, 5 x 5 far), the exact
//    height only for what grows
//  - a biome's species densities are worked out together, their common terms once (GROWS); the plant's looks (models, colours)
//    are src/floraBiome.js's, in the same order
// Nothing grows on a plaza or a stunt site, at the marina, in a mapped river or (in a city) off its parks: noneAt, here too.
#pragma once
#include "ground.h"
#include "noise.h"
#include "mapped.h"
#include "tile.h"
#include "fmath.h"
#ifdef IN_GAME
#include "world.h"
#endif
namespace woods {
enum { STRIDE = 7 }; // (a plant: x, y, z, scale, variant, yaw, and its share: 0 seen as far as there are any, more: its place among the cell's candidates, 0 to 1, less than 0: only near. grove.h far())
static const double CELL = 275, OPEN_C = 450, FINE_R = 3000; // (src/floraGen.js)
enum { CITY, ALPINE, ISLANDS, RIM, DESERT };
enum { G_DENSE = 1, G_ROCK = 2, G_ALIGN = 4, G_UNDER = 8 }; // (only in a dense cell; stones; turned along the forest's edge; a bush or sapling)
struct Kind { i32 at, flags, var, nVar; }; // (at: its place in its biome's list; its variants: nVar from var)
// the parts of the place's big tables (all its road points; its mapped forests) that a cell can reach, sent with it, or in the page's own module all of them: road cells ni x nj from
// (i0, j0), their points (x, z, half width) from start[c]; the forests' values, wi x wj from (a0, b0)
struct Part { i32 i0, j0, ni, nj, a0, b0, wi, wj; const i32* start; const float* d; const u8* cover; } static P;
struct Set {
  double wl, snow, hOff, hMul, hWl, roadC, cx, cz, csize, per, straw[3], gSnow; u32 seed; i32 biome, sharp, base, cand, nKind, nKeep, nTown, cn, desert, nNone, parks;
  Kind K[16]; const double *keep, *town, *none; Noise* noise; Part all; const u8* own; // (all: the big tables, whole, where they have been put in: woodsTables; own: its forests, if they are not the World's. none: rectangles where nothing grows: x, z, cos, sin, from, to along, from, to across; parks: nothing off the cover map's green)
};
OF_PLACE(Set, theWoods) // (woodsSet)
#define WDS ::woods::theWoods()
struct Tile { double x0, z0, st; i32 n, segs; const float* H; } static T; // (the outer tile the cell is on, when it's past the core)
static bool missing; // (something was asked of ground this module hasn't got: the page makes the cell)

// ---- what it reads
static double tileAt(double x, double z) { return tileHeight(T.H, T.x0, T.z0, T.st, T.segs, T.n, x, z); }
#ifdef IN_GAME
static double past(double x, double z) { return game::m_outside(x, z); }
#else
static double past(double, double) { missing = true; return 0; }
#endif
static __attribute__((noinline)) double offCore(double x, double z) {
  const double w = T.H ? T.segs * T.st : 0; if (T.H && x >= T.x0 && x <= T.x0 + w && z >= T.z0 && z <= T.z0 + w) return tileAt(x, z);
  const double e = GND.half - 1e-6, a = clampd(x, -GND.half, e), b = clampd(z, -GND.half, e); if (ab(a - x) < 0.01 && ab(b - z) < 0.01) { const double h = sampleToday(GND, a, b); if (h == h) return h; } // (the core's own edge)
  return past(x, z);
}
static double heightAt(double x, double z) {
#ifdef IN_GAME
  double q; int kind; if (MAP.on && squares::land(x, z, q, kind)) return q; double h = sampleToday(GND, x, z);
#else
  double h = sampleGrid(GND, x, z);
#endif
  return h == h ? h : offCore(x, z);
}
// the squares' surface there (squares.h); -1: none
static int surfAt(double x, double z) { double q; int k; return squares::here(x, z) && squares::land(x, z, q, k) ? k : -1; }
// is there a bridge or a ramp over a tree standing here, its crown too, lower than one grows? (the new ground's: squares.h)
static bool decked(double x, double z, double h) {
  if (!MAP.on) return false; const double T = 20, R = 3.5, D[5][2] = {{0, 0}, {R, 0}, {-R, 0}, {0, R}, {0, -R}}; for (const double* d : D) { const double a = x + d[0], b = z + d[1]; if (squares::top(a, b) > h + 2.5 && squares::over(a, b, h + 2) < h + T) return true; } return false;
}
static inline bool paved(int k) { return k >= 2 && k != 255; }
static inline bool roadway(int k) { return k == 2 || k == 3 || k == 8 || k == 9 || k == 10; } // (tarmac, a kerb, an alley, a portal's lip, ballast: not the pavement, where a street tree's pit is)
static bool nearRoad(double x, double z, double d) { // (ground.js nearRoadIn)
  const double C = WDS.roadC; const int cx = (int)fl(x / C) - P.i0, cz = (int)fl(z / C) - P.j0, R = (int)__builtin_ceil(d / C);
  for (int j = cz - R < 0 ? 0 : cz - R, j1 = cz + R < P.nj ? cz + R : P.nj - 1; j <= j1; j++) { const int a = cx - R < 0 ? 0 : cx - R, b = cx + R < P.ni ? cx + R : P.ni - 1; if (a > b) return false; // (a row's cells one after another)
    for (const float *p = P.d + P.start[j * P.ni + a] * 3, *e = P.d + P.start[j * P.ni + b + 1] * 3; p < e; p += 3) { const double u = p[0] - x, v = p[1] - z, r = d + p[2]; if (u * u + v * v < r * r) return true; } }
  return false;
}
// within d of a road's tarmac: of a city's new ground's own where that is, not the old net's points (elsewhere the new ground was made of that net's roads: its tracks and paths too)
static bool byRoad(double x, double z, double d) {
  if (!MAP.on || squares::oldNet(x, z)) return P.ni && P.start[P.ni * P.nj] && nearRoad(x, z, d);
  static const double Q[13][2] = {{0, 0}, {1, 0}, {0, 1}, {-1, 0}, {0, -1}, {.7071, .7071}, {-.7071, .7071}, {.7071, -.7071}, {-.7071, -.7071}, {.5, 0}, {0, .5}, {-.5, 0}, {0, -.5}}; for (const double* q : Q) if (roadway(surfAt(x + q[0] * d, z + q[1] * d))) return true; return false;
}
// what covers a mapped place there: 0 bare (a city: paved), 1 no trees, 2.. forest; -1: past the map, or a place without
static int coverAt(double x, double z) { if (!WDS.cn) return -1; const double i = fl((x - WDS.cx) / WDS.csize * WDS.cn), j = fl((z - WDS.cz) / WDS.csize * WDS.cn); if (!(i >= 0 && j >= 0 && i < WDS.cn && j < WDS.cn)) return -1;
  const int a = (int)i - P.a0, b = (int)j - P.b0; return a >= 0 && b >= 0 && a < P.wi && b < P.wj ? P.cover[b * P.wi + a] : 0; }
static double forestAt(double x, double z) { // (the mapped forests; past them, or at a place without, noise)
  const int v = coverAt(x, z); return v < 0 ? smooth(-0.02, 0.18, WDS.noise->fbm(x / 260 + 7, z / 260, 3)) : v <= 1 ? 0 : (v - 1) / 254.0;
}
static bool keptClear(double x, double z, double m) { if (MAPD.real) { bool own = false; plan::each(MAPD.real, [&](const plan::Real& R, int) { own = own || plan::taken(R, x, z); }); return own || plan::within(x, z, m, 4, MAPD.real); } for (const double *p = WDS.keep, *e = p + WDS.nKeep * 4; p < e; p += 4) if (x > p[0] - m && x < p[1] + m && z > p[2] - m && z < p[3] + m) return true; return false; }
// nothing at all grows here; bank: m either side of a mapped river
static bool noneAt(double x, double z, double bank) {
  for (const double *p = WDS.none, *e = p + WDS.nNone * 8; p < e; p += 8) { const double dx = x - p[0], dz = z - p[1], u = dx * p[2] - dz * p[3], v = dx * p[3] + dz * p[2]; if (u > p[4] && u < p[5] && v > p[6] && v < p[7]) return true; }
  return mapped::plazaAt(x, z) >= 0 || (WDS.parks && coverAt(x, z) == 0) || mapped::byRiver(x, z, bank);
}
// the airfield's paving, the streets' and a city's paved lots: what World.groundAt calls 'runway' (kern/world.h), for the grass
static bool pavingAt(double x, double z) { return surfAt(x, z) >= 2 || mapped::airfield(x, z); }

// ---- which species grow where: the chance per candidate of each of a biome's, in src/floraBiome.js's order. h: altitude (a real
// place's mapped onto the biome's), s slope, F forest 0..1, C canopy clumping, E forest edge, wl height above the water, open
// 1 - F, riv: a river bank
struct Env { double h, s, F, C, E, wl, open, riv; };
static inline double upTo(double a, double b, double x) { return 1 - smooth(a, b, x); }
static void city(const Env& e, double* d) {
  const double ok = upTo(0.35, 0.55, e.s), FC = e.F * e.C;
  d[0] = (FC * 0.35 + e.E * 0.06) * ok; d[1] = e.F * (0.12 + e.C * 0.25) * ok; d[2] = (FC * 0.3 + e.E * 0.05) * ok; d[3] = e.F * 0.15 * ok;
  d[4] = (e.E * 0.15 + e.F * 0.06 + e.open * 0.002) * ok; d[5] = (e.E * 0.1 + e.F * 0.02 + e.open * 0.002) * ok;
  d[6] = (0.03 + e.E * 0.4 + e.F * 0.08) * ok; d[7] = e.E * 0.12 * ok; d[8] = e.E * 0.22 * ok; d[9] = FC * 0.25 * ok;
}
// (mixed broadleaf in the valley -> spruce -> larch -> krummholz -> rock and snow. Mown meadows have next to nothing on them, a sheer wall no loose stones)
static void alpine(const Env& e, double* d) {
  const double sn = WDS.snow, tl = sn - 170, h = e.h, FC = e.F * e.C, k35 = upTo(0.3, 0.5, e.s), k25 = upTo(0.25, 0.4, e.s), k46 = upTo(0.4, 0.6, e.s), k45 = upTo(0.45, 0.65, e.s), low = smooth(200, 450, h), snow = upTo(sn - 100, sn, h);
  d[0] = FC * 0.75 * upTo(tl - 420, tl - 180, h) * (0.55 + 0.45 * low) * k35;
  d[1] = FC * 0.35 * upTo(tl - 520, tl - 300, h) * (0.4 + 0.6 * low) * k35;
  d[2] = (e.E * 0.55 + e.F * (1 - e.C) * 0.25) * upTo(tl - 250, tl - 80, h) * k35;
  d[3] = (e.F * 0.35 + 0.02) * (smooth(tl - 520, tl - 380, h) * upTo(tl - 120, tl, h)) * k45;
  d[4] = (0.1 + e.F * 0.4) * (smooth(tl - 240, tl - 120, h) * upTo(tl + 20, tl + 110, h)) * upTo(0.5, 0.7, e.s);
  d[5] = (FC * 0.55 + e.open * 0.006 + 0.5 * e.riv) * upTo(380, 600, h) * k25;
  d[6] = (e.E * 0.15 + 0.002 + 0.2 * e.riv) * upTo(550, 800, h) * k25;
  d[7] = (0.002 + e.E * 0.2 + e.F * 0.05 + 0.2 * e.riv) * snow * k46;
  d[8] = (0.002 + e.E * 0.12 + 0.12 * (smooth(tl - 500, tl - 300, h) * upTo(tl + 60, tl + 160, h))) * snow * k45;
  d[9] = FC * 0.02 * upTo(tl - 200, tl, h) * k35;
  d[10] = (0.002 + e.F * 0.005) * (smooth(300, 500, h) * upTo(tl - 50, tl + 50, h));
  d[11] = (0.0006 + 0.2 * smooth(0.22, 0.45, e.s) * upTo(0.45, 0.6, e.s) + 0.12 * smooth(sn - 500, sn - 200, h) * upTo(0.45, 0.6, e.s) + e.F * 0.015) * upTo(sn - 120, sn + 40, h);
}
static void islands(const Env& e, double* d) {
  const double w = e.wl, k46 = upTo(0.45, 0.65, e.s), k57 = upTo(0.5, 0.7, e.s), beach = smooth(1.5, 4, w);
  d[0] = (0.75 * smooth(0.4, 1.5, w) * upTo(14, 40, w) * (0.35 + 0.65 * e.C) + e.F * 0.6 * smooth(0.4, 1.2, w) * upTo(8, 20, w) + e.F * 0.1 * upTo(40, 90, w) + e.open * 0.01) * upTo(0.3, 0.5, e.s);
  d[1] = (e.F * (0.3 + 0.35 * e.C) + 0.01) * smooth(6, 16, w) * k46; d[2] = (e.F * (0.2 + 0.25 * e.C) + 0.01) * smooth(3, 10, w) * k46;
  d[3] = (0.22 * smooth(0.8, 2, w) * upTo(10, 30, w) + e.F * 0.04) * upTo(0.35, 0.55, e.s); d[4] = (e.E * 0.5 + e.F * 0.25 + 0.01) * smooth(4, 10, w) * k46;
  d[5] = (0.1 + e.E * 0.45 + e.F * 0.1) * beach * k57; d[6] = (0.02 + e.E * 0.15) * beach * k57; d[7] = 0.008 + 0.25 * smooth(0.3, 0.55, e.s);
}
static void rim(const Env& e, double* d) {
  const double h = e.h, k = upTo(0.35, 0.55, e.s), k6 = upTo(0.35, 0.6, e.s), t = 0.4 + 0.6 * e.C, up = smooth(1500, 1700, h);
  d[0] = e.F * (0.3 + 0.7 * e.C) * 0.85 * smooth(1950, 2150, h) * upTo(0.3, 0.5, e.s); d[1] = (0.01 + e.F * 0.28 * t) * (smooth(1150, 1350, h) * upTo(2150, 2400, h)) * k;
  d[2] = (0.005 + e.F * 0.22 * t) * (up * upTo(2150, 2400, h)) * k; d[3] = e.F * 0.3 * (up * upTo(2250, 2450, h)) * k;
  d[4] = (0.04 + 0.15 * e.F) * k6; d[5] = (0.03 + 0.1 * e.F) * k6 + (0.36 + 0.24 * e.C) * upTo(1550, 1800, h) * upTo(0.45, 0.8, e.s); /* (below the rim: blackbrush all over the shelves and the slopes that hold soil, #892) */ d[6] = 0.003 * smooth(1900, 2100, h); d[7] = 0.003 + 0.05 * smooth(0.3, 0.6, e.s);
}
static void desert(const Env& e, double* d) {
  const double f = upTo(0.22, 0.38, e.s), k = upTo(0.3, 0.45, e.s), k2 = upTo(0.25, 0.4, e.s);
  d[0] = 0.05 * f * (1 - e.riv); d[1] = (0.03 + e.F * 0.3 * (0.4 + 0.6 * e.C)) * k; d[2] = e.F * 0.12 * k; d[3] = 0.4 * k2; d[4] = 0.006 * f; d[5] = (0.9 * e.riv + 0.004 * e.open) * k2; d[6] = 0.05 + 0.3 * smooth(0.2, 0.5, e.s);
}
typedef void (*Grow)(const Env&, double*);
static const Grow GROWS[5] = {city, alpine, islands, rim, desert};
static const i32 NGROW[5] = {10, 12, 8, 8, 7}; // (floraBiome.js checks its lists against these)

// ---- a cell
// (a city's park trees, S.sharp: the first OPEN_C candidates, all of Low's, plant the whole park, lawns and edges included; the
// extra ones the higher tiers have only fill the woods (trees where the photo is dense, and there only in the canopy's clumps, so
// the glades between them stay as open as Low has them) and the edges round them (bushes and saplings). Inside New York City the
// density is the canopy's true share, told apart by its cover values: there without the noise's clearings)
static bool trueShare(double F) { const int v = (int)jround(F * 254) + 1; if (v == 254) return true; for (int k = 1; k < 16; k++) if ((int)fl(1.5 + k / 16.0 * 254) + 1 == v) return true; return false; }
static u32 hash2(int i, int j, u32 s) { return (u32)i * 73856093u ^ (u32)j * 19349663u ^ s * 83492791u; }
static double wrap(double a) { const double b = 6.283, bh = 6.28299999237060546875, q = __builtin_trunc(a / b), r = (a - bh * q) - (b - bh) * q; return ab(r) >= b ? 0 : r; } // (a % 6.283)
struct Out { Vec<float> d; int n, nBase, nRest; float share; } static O;
static inline void put(double x, double y, double z, double sc, int var, double yaw) { float* p = O.d.add(STRIDE); p[6] = O.share; p[0] = x; p[1] = y; p[2] = z; p[3] = sc; p[4] = var; p[5] = yaw; O.n++; }
// its fixed trees (x, z, scale, variant each): anywhere but on a road's surface or under a bridge
static void fixedOnes(const double* X, int a, int b) { for (const double *p = X + a * 4, *e = X + b * 4; p < e; p += 4) if (!roadway(surfAt(p[0], p[1]))) if (const double h = heightAt(p[0], p[1]); !decked(p[0], p[1], h)) put(p[0], h - 0.2, p[1], p[2], (int)p[3], wrap(p[0] * 1.7 + p[1])); }
// how many candidates a cell of a level has: its far ones, twice as many a level, all of them
static int upTo_(int level) { const i64 n = (i64)WDS.base << level; return n < WDS.cand ? (int)n : WDS.cand; }
// of a cell's nFar fixed trees seen from afar the first few are there to the end, the next ones each less far, as its own trees are (their shares: grove.h falls): how many, and which share the k-th has
static int ends(int nFar) { return (nFar + 3) / 4; }
static float shareOf(int k, int nFar) { const int e = ends(nFar); return k < e ? 0 : (float)(k - e + 1) / (nFar - e); }
static void cell(int ci, int cj, int level, bool only, double dist, const double* X, int nX, int nFar) {
  const double x0 = ci * CELL, z0 = cj * CELL, wl = WDS.wl; const bool dense = level > 0; const int nC = only ? 0 : upTo_(level), nK = WDS.nKind; const u32 seed = hash2(ci, cj, WDS.seed); const Noise& N = *WDS.noise;
  O = {}; int nBase = 0, nF = ends(nFar); fixedOnes(X, 0, nF); const float most = level ? (float)upTo_(level) / WDS.cand + 1e-6f : 0; const auto fixed = [&](float to) { for (; nF < nFar && (O.share = shareOf(nF, nFar)) <= to; nF++) fixedOnes(X, nF, nF + 1); }; // (the shares go up along the cell: thin)
  if (nC) {
    double town[64 * 3]; int nT = 0; for (int t = 0; t < WDS.nTown && nT < 64; t++) { const double *w = WDS.town + t * 3, r = CELL / 2 + 360 * w[2] + 400; if (ab(w[0] - x0 - CELL / 2) < r && ab(w[1] - z0 - CELL / 2) < r) { town[nT * 3] = w[0]; town[nT * 3 + 1] = w[1]; town[nT * 3 + 2] = (360 * w[2]) * (360 * w[2]); nT++; } }
    bool airport = false; for (const double *p = WDS.keep, *e = p + WDS.nKeep * 4; p < e; p += 4) if (x0 + CELL > p[0] - 10 && x0 < p[1] + 10 && z0 + CELL > p[2] - 10 && z0 < p[3] + 10) airport = true;
    // the grid: height, forest, the clumps of trees and small clearings inside it (30-80 m)
    const int gn = dense || dist < FINE_R ? 12 : 4, M = gn + 1; const double st = CELL / gn; float gh[169], gF[169], gC[169];
    for (int j = 0; j < M; j++) for (int i = 0; i < M; i++) { const double x = x0 + i * st, z = z0 + j * st; const int k = j * M + i; gh[k] = heightAt(x, z); gF[k] = WDS.sharp ? 0 : forestAt(x, z); gC[k] = smooth(-0.45, 0.15, N.n2(x / 70 + 31, z / 70) + 0.5 * N.n2(x / 23, z / 23 + 17)); }
    const Grow grow = GROWS[WDS.biome]; double all[16], dens[16]; Env e;
    for (int i = 0; i < nC; i++) {
      if (i == WDS.base) nBase = O.n;
      const float share = i < WDS.base ? 0 : (float)((i + 1.0) / WDS.cand); if (share) fixed(share); O.share = share;
      const u32 at = i * 7; const double fx = rndAt(seed, at), fz = rndAt(seed, at + 1), x = x0 + fx * CELL, z = z0 + fz * CELL, gx = fx * gn, gz = fz * gn; const int ix = gx >= gn - 1 ? gn - 1 : (int)gx, iz = gz >= gn - 1 ? gn - 1 : (int)gz, k0 = iz * M + ix; const double tx = gx - ix, tz = gz - iz;
      auto mix = [&](const float* A) { return (A[k0] * (1 - tx) + A[k0 + 1] * tx) * (1 - tz) + (A[k0 + M] * (1 - tx) + A[k0 + M + 1] * tx) * tz; };
      const double hg = mix(gh); if (hg < wl + 0.5) continue;
      if (airport && keptClear(x, z, 5)) continue;
      bool in = false; for (int t = 0; t < nT * 3; t += 3) { const double a = town[t] - x, b = town[t + 1] - z; if (a * a + b * b < town[t + 2]) { in = true; break; } } if (in) continue;
      const float* q = gh + k0; const double dx = (((double)q[1] - q[0]) * (1 - tz) + ((double)q[M + 1] - q[M]) * tz) / st, dz = (((double)q[M] - q[0]) * (1 - tx) + ((double)q[M + 1] - q[1]) * tx) / st;
      e.h = (hg - WDS.hOff) * WDS.hMul; e.wl = hg - wl + WDS.hWl; e.s = 1 - 1 / sq(1 + dx * dx + dz * dz); e.F = WDS.sharp ? forestAt(x, z) : mix(gF); e.C = mix(gC); e.E = e.F * (1 - e.F) * 4 * (0.5 + 0.5 * (1 - e.C)); e.open = 1 - e.F; e.riv = upTo(1.5, 9, e.wl);
      grow(e, all); const bool sparse = i < WDS.base; double tot = 0; for (int k = 0; k < nK; k++) { const Kind& K = WDS.K[k]; tot += dens[k] = (K.flags & G_DENSE) && sparse ? 0 : hi(0, all[K.at]); }
      if (WDS.sharp && i >= OPEN_C) {
        const double wT = smooth(0.55, 0.85, e.F) * (trueShare(e.F) ? 1 : smooth(0.5, 0.9, e.C)), wE = smooth(0.25, 0.55, e.F); tot = 0; for (int k = 0; k < nK; k++) tot += dens[k] *= WDS.K[k].flags & G_UNDER ? wE : wT; }
      const double u = rndAt(seed, at + 2); if (u >= lo(1, tot)) continue;
      if (byRoad(x, z, 11)) continue;
      const double h = heightAt(x, z); if (h < wl + 0.7) continue;
      if (paved(surfAt(x, z)) || noneAt((float)x, (float)z, 16)) continue; // (where it's drawn)
      const double u2 = rndAt(seed, at + 3), u3 = rndAt(seed, at + 4), u4 = rndAt(seed, at + 5); double yaw = rndAt(seed, at + 6) * 3.141592653589793 * 2, t = u2 * tot; int k = 0; while (k < nK - 1 && (t -= dens[k]) > 0) k++;
      const Kind& K = WDS.K[k]; const int v = (int)(u3 * K.nVar); if (!(K.flags & G_ROCK) && decked(x, z, h)) continue;
      if (K.flags & G_ROCK) { // (a few smaller stones round the bigger ones)
        const double sc = 1.0 + u4 * u4 * 5; put(x, h - e.s * sc * 0.6, z, sc, K.var + v, yaw);
        for (int g = 0, n = (int)(u4 * 7) % 4; g < n; g++) { const double p = g * 0.37 + u, r = u2 + g * 0.29, a = yaw * 3 + g * 2.1, l = sc * (1.2 + (p - fl(p)) * 1.4), xx = x + fcos(a) * l, zz = z + fsin(a) * l, s2 = sc * (0.25 + (r - fl(r)) * 0.3); put(xx, heightAt(xx, zz) - e.s * s2 * 0.6, zz, s2, K.var + (v + g + 1) % K.nVar, yaw + g); }
      } else {
        if (K.flags & G_ALIGN) { const double f = forestAt(x, z), a = forestAt(x + 7, z) - f, b = forestAt(x, z + 7) - f; if (a * a + b * b > 1e-6) yaw = jatan2(-a, -b); } // (a hedge: across the forest's gradient; its length is its x)
        put(x, h - 0.2 - e.s * 1.5, z, (0.78 + u4 * 0.4) * (0.86 + 0.14 * e.F), K.var + v, yaw); // (a little smaller in the open and at the forest's edge)
      }
    }
  }
  if (nC <= WDS.base) nBase = O.n; fixed(most); O.nBase = nBase; const int b = O.n; O.share = -1; if (dense) fixedOnes(X, nFar, nX); O.nRest = O.n - b; // (the near-only fixed trees, last)
}

// ---- 16 m of grass: tufts, flowers (or scrub, in a desert) and ferns, each as the renderer's record (place, height, its turn's cos and sin by its width, colour), and a box a kind. cc: the ground's colour, HUES
// by HUES over it
struct Tufts { Vec<float> r; float box[6]; } static B[3];
static const int LONG = 3; // (coverAt: grass nobody mows: New York's empty lots, tools/bake/emptylots.py)
static const int MOWN = 2; // (coverAt: grass kept short, with no flowers in it: beside the race circuit, tools/bake/racetrack.py clear)
static const int HUES = 5; // (the ground's colour is given at this many places along a cell's side: every 4 m)
static const double SPREAD = 0.8, ART = 0.4; // (m: how far a patch reaches out over what is beside it; how light its picture is on average: tools/flora/turf.py MEAN)
static void grass(int ci, int cj, const double* cc) {
  const double CS = 16, x0 = ci * CS, z0 = cj * CS, wl = WDS.wl; const u32 seed = hash2(ci, cj, 977); const Noise& N = *WDS.noise; const bool dry = WDS.desert, city = WDS.parks, alps = WDS.biome == 1, /* (the mountains' meadows are mown and grazed: short, and the ground's own green) */ road = P.ni && P.start[P.ni * P.nj], field = ab(x0 - 140) < 800 && ab(z0) < 1500; const double F = forestAt(x0 + CS / 2, z0 + CS / 2); for (Tufts& b : B) { b = {}; for (int q = 0; q < 3; q++) { b.box[q] = 1e30f; b.box[q + 3] = -1e30f; } }
  const int side = (int)jround(__builtin_sqrt(CS * CS * WDS.per * (dry ? 0.5 : 1))); /* (one in each square of a grid, anywhere in it: at random over the cell they left holes) */
  for (int i = 0, n = side * side; i < n; i++) {
    const u32 at = i * 4; const double fx = rndAt(seed, at), fz = rndAt(seed, at + 1), u = rndAt(seed, at + 2), gx = (i % side + fx) / side, gz = (i / side + fz) / side, x = x0 + gx * CS, z = z0 + gz * CS, cl = N.n2(x / 7.3 + 3, z / 7.3) * 0.6 + N.n2(x / 2.1, z / 2.1) * 0.4; // (dense patches and thin bits)
    if (u < smooth(0.1, -0.6, cl) * (alps ? 0.04 : city ? 0.15 : 0.4)) continue;
    const double h = heightAt(x, z); if (h < wl + 0.6 || h > WDS.gSnow + 40) continue;
    const double sx = heightAt(x + 3, z) - h, sz = heightAt(x, z + 3) - h; if (1 - 3 / hyp3(sx, 3, sz) > 0.42) continue;
    if (sx * sx + sz * sz > 2 && (ab(heightAt(x + 1, z) - h - sx / 3) > 0.4 || ab(heightAt(x, z + 1) - h - sz / 3) > 0.4)) continue; /* (a wall in between, and no slope: a patch laid along that would stick out of it) */
    bool wall = false; for (double r = 1; r > 0.4; r -= 0.5) wall = wall || ab(heightAt(x - r, z) + heightAt(x + r, z) - 2 * h) > 0.7 || ab(heightAt(x, z - r) + heightAt(x, z + r) - 2 * h) > 0.7; if (wall) continue; /* (nor on a wall, or right behind its parapet: the blades would come through it) */
    if ((road && (!MAP.on || squares::oldNet(x, z)) && nearRoad(x, z, 4)) || noneAt((float)x, (float)z, 10) || (field && !MAPD.real && pavingAt((float)x, (float)z)) || (MAPD.real && keptClear(x, z, 0))) continue; /* (a real airport's grass is mown) */
    if (MAP.on && squares::here(x, z) && (paved(surfAt(x, z)) || paved(surfAt(x + SPREAD, z)) || paved(surfAt(x - SPREAD, z)) || paved(surfAt(x, z + SPREAD)) || paved(surfAt(x, z - SPREAD)))) continue; // (the new ground's roads and walks aren't where the old ones are)
    const int land = coverAt(x + (u - 0.5) * 9, z + (fx - 0.5) * 9); const bool mown = land == MOWN || (field && ab(x - 80) < 330 && ab(z) < 1000), /* (inside the airfield's fence, about) */ lot = city && land == LONG;
    const double u2 = rndAt(seed, at + 3), sa = dry ? 0.55 : mown && !city && !alps ? 0.03 : /* (the islands' airfield: one green, with no straw in it, #1032) */ alps ? 0.1 * u2 : 0.12 + 0.3 * smooth(0.1, 0.6, cl) * u2, ms = 0.85 + u * 0.3; double c[3];
    const double hx = gx * (HUES - 1), hz = gz * (HUES - 1); const int gi = (int)lo(hx, HUES - 2), gj = (int)lo(hz, HUES - 2); const double *c0 = cc + (gj * HUES + gi) * 3, *c1 = c0 + HUES * 3;
    for (int q = 0; q < 3; q++) { double a = c0[q], b = c1[q]; a += (c0[3 + q] - a) * (hx - gi); b += (c1[3 + q] - b) * (hx - gi); a += (b - a) * (hz - gj); a *= ms; c[q] = a + (WDS.straw[q] - a) * sa; }
    const bool fern = !dry && !city && F > 0.45 && u2 < 0.12 + 0.25 * F, /* (none in New York: a park's lawn has no ferns) */ wood = city && F > 0.2 && F < 0.6 && cl > 0.3, extra = !fern && !mown && (dry ? u2 < 0.3 : !city || lot || wood); /* (long grass: a meadow's, an empty lot's, in the thick places under a park's trees) */
    const bool bush = dry && extra; if (bush) { const double sage = u2 / 0.3, k = 0.78 + u * 0.4; c[0] = k * (1 - 0.06 * sage); c[1] = k * (0.96 + 0.1 * sage); c[2] = k * (0.84 + 0.4 * sage); } /* (the Canyon's bushes have colours of their own, blackbrush to sagebrush, not the red ground's) */
    else if (!fern) for (double& v : c) v *= (city ? 0.66 : mown && !alps && !dry ? 0.86 : 0.72) / ART; /* (a patch is as light and as green as the ground it is on) */
    if (fern) for (double& v : c) v = 0.42 + u * 0.28; /* (they stand in the trees' shade: lighter, they shone) */
    /* (how wide, how tall: a lawn's a hand high, longer where nobody mows: under a park's trees, in a meadow's thick places) */
    const double wild = smooth(0.1, 0.55, cl), k = fern ? 0.55 + u * 0.45 : dry ? (extra ? 0.6 + u * 0.8 : 0.45 + u * 0.35) : extra ? 1.6 + u * 0.4 : 1.25 + u * 0.4, a = u2 * 40, cs = fcos(a) * k, sn = fsin(a) * k; Tufts& b = B[fern ? 2 : extra ? 1 : 0];
    const double tall = (0.8 + fx * 0.4) * (fern ? k * 0.85 : dry ? (extra ? k : 0.42) : !extra ? (city && !mown ? 0.11 : 0.08) : lot ? 0.5 + 0.4 * wild : wood ? 0.3 + 0.2 * wild : alps ? 0.5 + 0.25 * wild : 0.38 + 0.4 * wild), far = hi(k, tall) + 0.3; float* m = b.r.add(12);
    const auto lie = [](double s) { return fl(lo(hi(s / 9 + 0.5, 0), 1) * 255 + 0.5); }; /* (its slope each way, in 255ths of 3: the shader lays it along the ground) */
    const double v[12] = {x, h - 0.02, z, tall, cs, sn, c[0], c[1], c[2], -(1 + lie(sx) * 256 + lie(sz) + (fern || (dry && extra) ? 65536 : 0)), mown ? 0.6 : 0, -lo(1, 0.62 + 0.8 * tall) * (mown && !city ? (dry ? 0.35 : 0.01) : 1) * (0.3 + 0.7 * (fx * 61 - fl(fx * 61)))} /* (the last: how far off it is seen, of the grass's reach: each tuft its own, so that grass thins out with distance and has no edge, #1052; an airfield's has its blades near by and no strips past them: a hand high and seen from above, each was a star on a smooth lawn, #1032) */, lo_[3] = {far, 0.3 + k, far}; for (int q = 0; q < 12; q++) m[q] = v[q]; for (int q = 0; q < 3; q++) { const float a = v[q] - lo_[q], e = v[q] + far; if (a < b.box[q]) b.box[q] = a; if (e > b.box[q + 3]) b.box[q + 3] = e; }
  }
}

// the place's. d: water, snowline, altitude's offset, factor, above water; road cells' size; the mapped forests' x0, z0, size; grass a m2, its straw, its
// snowline; the rectangles kept clear (x0, x1, z0, z1), the towns (x, z, size), the rectangles where nothing grows (Set.none). n: seed, biome, sharp, base, cand, kinds, rectangles, towns, forests' side, desert, bare rectangles, parks only; the kinds
EX(woodsSet) void woodsSet(const double* d, const i32* n) {
  hfree((void*)WDS.keep); hfree(WDS.noise); hfree((void*)WDS.all.start); hfree((void*)WDS.all.d); hfree((void*)WDS.own); WDS = {}; double* v[] = {&WDS.wl, &WDS.snow, &WDS.hOff, &WDS.hMul, &WDS.hWl, &WDS.roadC, &WDS.cx, &WDS.cz, &WDS.csize, &WDS.per, WDS.straw, WDS.straw + 1, WDS.straw + 2, &WDS.gSnow}; for (double* p : v) *p = *d++;
  i32* w[] = {(i32*)&WDS.seed, &WDS.biome, &WDS.sharp, &WDS.base, &WDS.cand, &WDS.nKind, &WDS.nKeep, &WDS.nTown, &WDS.cn, &WDS.desert, &WDS.nNone, &WDS.parks}; for (i32* p : w) *p = *n++; memcpy(WDS.K, n, WDS.nKind * sizeof(Kind));
  const int m = WDS.nKeep * 4 + WDS.nTown * 3 + WDS.nNone * 8; double* k = (double*)halloc(m * 8 + 8); memcpy(k, d, m * 8); WDS.keep = k; WDS.town = k + WDS.nKeep * 4; WDS.none = WDS.town + WDS.nTown * 3; WDS.noise = (Noise*)halloc(sizeof(Noise)); *WDS.noise = Noise(WDS.seed);
}
// its two big tables, kept (halloc's) till it is another place: n: the first road cell's i, j, cells a side; the forests as they are at the place, cn a side (woodsSet), 0: the World's own, if it has any
EX(woodsTables) void woodsTables(const i32* n, const i32* start, const float* d, const u8* cover) {
  WDS.own = cover;
#ifdef IN_GAME
  if (!cover && WDS.cn == game::theWorld().cn) cover = game::theWorld().cover;
#endif
  const i32 m = cover ? WDS.cn : 0; WDS.all = {n[0], n[1], n[2], n[3], 0, 0, m, m, start, d, cover};
}
EX(woodsKinds) int woodsKinds(int biome) { return NGROW[biome]; }
static void begin(const i32* n, const i32* start, const float* rd, const u8* cover, const double* t, const float* H) { memcpy(&P, n, 32); P.start = start; P.d = rd; P.cover = cover; T = {}; if (H) T = {t[0], t[1], t[2], (i32)t[3], (i32)t[4], H}; missing = false; }
// a cell's trees. n: its part of the tables (Part), i, j, 1 dense | 2 only its fixed ones | 4 x its level, how many fixed ones, of them in the far layer too; X: those; t, H: the outer
// tile it's on (x0, z0, step, points and squares a side), or none. The instances (x, y, z, scale, variant, yaw, share), -1: it needs ground that isn't here. at: where they
// are, how many are in the far layer, how many near-only
EX(woodsCell) int woodsCell(const i32* n, double dist, const double* X, const i32* start, const float* rd, const u8* cover, const double* t, const float* H, iptr* at) {
  begin(n, start, rd, cover, t, H); n += 8; cell(n[0], n[1], n[2] & 1 ? 30 : n[2] >> 2, n[2] & 2, dist, X, n[3], n[4]); at[0] = (iptr)O.d.p; at[1] = O.nBase; at[2] = O.nRest; return missing ? -1 : O.n; }
// a grass cell: at: where each kind's records and box are, and how many. 0: it needs ground that isn't here
EX(grassCell) int grassCell(const i32* n, const double* cc, const i32* start, const float* rd, const u8* cover, iptr* at) { begin(n, start, rd, cover, 0, 0); grass(n[8], n[9], cc); for (int k = 0; k < 3; k++) { at[k * 3] = (iptr)B[k].r.p; at[k * 3 + 1] = (iptr)B[k].box; at[k * 3 + 2] = B[k].r.n / 12; } return !missing; }
// the same over the place's own tables (woodsTables): how: 1 dense | 2 only its fixed ones | 4 x its level (upTo_)
EX(woodsMake) int woodsMake(int ci, int cj, double dist, int how, const double* X, int nX, int nFar, const double* t, const float* H, iptr* at) {
  P = WDS.all; T = {}; if (H) T = {t[0], t[1], t[2], (i32)t[3], (i32)t[4], H}; missing = false; cell(ci, cj, how & 1 ? 30 : how >> 2, how & 2, dist, X, nX, nFar); P = {}; at[0] = (iptr)O.d.p; at[1] = O.nBase; at[2] = O.nRest; return missing ? -1 : O.n; } // (P: nothing here points into a place once it is done)
EX(grassMake) int grassMake(int ci, int cj, const double* cc, iptr* at) { P = WDS.all; T = {}; missing = false; grass(ci, cj, cc); P = {}; for (int k = 0; k < 3; k++) { at[k * 3] = (iptr)B[k].r.p; at[k * 3 + 1] = (iptr)B[k].box; at[k * 3 + 2] = B[k].r.n / 12; } return !missing; }
}
