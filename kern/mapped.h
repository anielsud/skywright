// What a place has mapped on its ground, as numbers: its rivers' surfaces (a hash of 100 m cells), its plazas (64 m cells), and the
// airfield's paving. Put in once by src/mapped.js, in the World's module (kern/world.h: what is stood on) and in each stream
// worker's (kern/woods.h: where nothing grows); each cell lists only what reaches it.
#pragma once
#include "mem.h"
#include "fmath.h"
#include "airportPlan.h"
namespace mapped {
// ---- cells of a map: (i, j) -> a run of a list (open addressing)
struct Cells {
  double size = 0; u32 m = 0; u32* key = 0; i32 *run = 0, *list = 0;
  static u32 keyOf(double i, double j) { return (u32)((i32)i + 32768) * 65536u + (u32)((i32)j + 32768); }
  u32 slot(u32 k) const { u32 h = (k * 2654435761u) & (m - 1); while (run[h * 2] >= 0 && key[h] != k) h = (h + 1) & (m - 1); return h; }
  // n things, B their boxes (x0, z0, x1, z1): counted, then listed, each cell's in their own order
  void make(double sz, const double* B, int n) {
    drop(); size = sz; int e = 0; const auto each = [&](auto f) { for (int q = 0; q < n; q++) { const double* b = B + q * 4; for (double i = fl(b[0] / sz), i1 = fl(b[2] / sz); i <= i1; i++) for (double j = fl(b[1] / sz), j1 = fl(b[3] / sz); j <= j1; j++) f(q, keyOf(i, j)); } };
    each([&](int, u32) { e++; }); if (!e) return; m = 16; while (m < (u32)e * 2) m *= 2;
    key = (u32*)halloc(m * 4); run = (i32*)halloc(m * 8); list = (i32*)halloc(e * 4); memset(run, 0xff, m * 8);
    each([&](int, u32 k) { const u32 h = slot(k); if (run[h * 2] < 0) { key[h] = k; run[h * 2] = 0; run[h * 2 + 1] = 0; } run[h * 2 + 1]++; });
    int at = 0; for (u32 h = 0; h < m; h++) if (run[h * 2] >= 0) { const int c = run[h * 2 + 1]; run[h * 2] = run[h * 2 + 1] = at; at += c; }
    each([&](int q, u32 k) { list[run[slot(k) * 2 + 1]++] = q; });
  }
  bool at(double x, double z, int& a, int& b) const { if (!m) return false; const u32 h = slot(keyOf(fl(x / size), fl(z / size))); if (run[h * 2] < 0) return false; a = run[h * 2]; b = run[h * 2 + 1]; return true; }
  void drop() { hfree(key); hfree(run); hfree(list); *this = {}; }
};
// (seg: a river's piece: x, z, height, half width at both ends; a plaza: its box, its outline from start, whether it's sand)
struct Map { Cells river, plaza; double *seg = 0, *box = 0, *ring = 0; i32 *start = 0, *sand = 0; double rwyLen = 0, rwyW = 0, rwy[8] = {}; i32 nRwy = 0, nSeg = 0, nPlaza = 0, real = 0; }; // (real: the airport is the place's own, airportPlan.h)
OF_PLACE(Map, theMap)
#define MAPD ::mapped::theMap()
// a river's piece at (x, z), m more of bank counted: how far along (0..1), how far off; false: past its bank
static inline bool onPiece(const double* s, double x, double z, double m, double& t, double& d) {
  double dx = s[4] - s[0], dz = s[5] - s[1], l2 = dx * dx + dz * dz; if (l2 == 0) l2 = 1; t = clampd(((x - s[0]) * dx + (z - s[1]) * dz) / l2, 0, 1); d = hyp2(s[0] + dx * t - x, s[1] + dz * t - z); return d < s[3] + (s[7] - s[3]) * t + m; }
// a real river's surface at (x, z); NaN: none
static double riverAt(double x, double z) {
  int a, b; double best = __builtin_nan(""), bd = 1e300, t, d; if (!MAPD.river.at(x, z, a, b)) return best;
  for (; a < b; a++) { const double* s = MAPD.seg + MAPD.river.list[a] * 8; if (onPiece(s, x, z, 0, t, d) && d < bd) { bd = d; best = s[2] + (s[6] - s[2]) * t; } } return best;
}
// in one, or within m of it (up to 20: what the cells list)
static bool byRiver(double x, double z, double m) { int a, b; double t, d; if (MAPD.river.at(x, z, a, b)) for (; a < b; a++) if (onPiece(MAPD.seg + MAPD.river.list[a] * 8, x, z, m, t, d)) return true; return false; }
static int plazaAt(double x, double z) { // (-1: none; 1: sand)
  int a, b; if (!MAPD.plaza.at(x, z, a, b)) return -1;
  for (; a < b; a++) { int p = MAPD.plaza.list[a]; const double* B = MAPD.box + p * 4; if (!(x >= B[0] && x <= B[2] && z >= B[1] && z <= B[3])) continue; const double* P = MAPD.ring + MAPD.start[p] * 2; int n = MAPD.start[p + 1] - MAPD.start[p]; bool c = false;
    for (int i = 0, j = n - 1; i < n; j = i++) { double xi = P[i * 2], zi = P[i * 2 + 1], xj = P[j * 2], zj = P[j * 2 + 1]; if ((zi > z) != (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } if (c) return MAPD.sand[p]; }
  return -1;
}
static bool airfield(double x, double z) {
  if (MAPD.real) return plan::onPaved(plan::own(MAPD.real), x, z); double az = ab(z), L = MAPD.rwyLen / 2; if (az < L + 30) for (int k = 0; k < MAPD.nRwy; k++) if (ab(x - MAPD.rwy[k]) < MAPD.rwyW / 2 + 2) return true;
  if (x > 60 && x < 100 && az < L) return true; if (x > 20 && x < 100 && (ab(z - L + 20) < 15 || ab(z + L - 20) < 15 || az < 15)) return true;
  return (x > 100 && x < 330 && az < 200) || (x > -180 && x < -20 && (ab(z - L + 20) < 11 || ab(z + L - 20) < 11 || az < 11));
}
template <class T> static T* kept(const T* p, int n) { T* o = (T*)halloc(n * sizeof(T) + 8); memcpy(o, p, n * sizeof(T)); return o; }
// d: the runways' length, width, x's; n: runways (+ 256 * real), river pieces, plazas (copied: the caller's are let go of)
EX(mappedSet) void mappedSet(const double* d, const i32* n, const double* seg, const double* box, const double* ring, const i32* start, const i32* sand) {
  MAPD.river.drop(); MAPD.plaza.drop(); hfree(MAPD.seg); hfree(MAPD.box); hfree(MAPD.ring); hfree(MAPD.start); hfree(MAPD.sand); MAPD = {};
  MAPD.rwyLen = d[0]; MAPD.rwyW = d[1]; MAPD.nRwy = n[0] & 255; MAPD.real = n[0] >> 8; MAPD.nSeg = n[1]; MAPD.nPlaza = n[2]; for (int k = 0; k < MAPD.nRwy; k++) MAPD.rwy[k] = d[2 + k];
  if (n[1]) { MAPD.seg = kept(seg, n[1] * 8); double* B = (double*)halloc(n[1] * 32); for (int q = 0; q < n[1]; q++) { const double *s = seg + q * 8, m = hi(s[3], s[7]) + 20; double* b = B + q * 4; b[0] = lo(s[0], s[4]) - m; b[1] = lo(s[1], s[5]) - m; b[2] = hi(s[0], s[4]) + m; b[3] = hi(s[1], s[5]) + m; } MAPD.river.make(100, B, n[1]); hfree(B); }
  if (n[2]) { MAPD.box = kept(box, n[2] * 4); MAPD.start = kept(start, n[2] + 1); MAPD.ring = kept(ring, start[n[2]] * 2); MAPD.sand = kept(sand, n[2]); MAPD.plaza.make(64, box, n[2]); }
}
}
