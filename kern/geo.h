// The ground streamed past a place's baked squares (src/geostream.js fetches and keeps it): web-mercator tiles of heights and photos at three
// zooms, a sample taking the finest that has come. What a sample wanted and went without is noted, so that the ground made from
// something worse is made again when it comes. Its sums are geostream.js's (height, color, at, merc), in their order.
#pragma once
#include "mem.h"
#include "fmath.h"

struct GeoTile { i32 key, used; const void* d; }; // (key -1: none; heights: 256 x 256 floats; a photo: 256 x 256 x 3 bytes; used: the clock when last read)
struct Missed { double b[4]; i32 key, pad; }; // (the box of the samples that wanted it)
struct Geo {
  enum { SLOTS = 1024, MISSED = 1024 };
  double lat0, lon0, cs, sn, kx, kz, tint[3], fbh, fbc[3]; // (0-12: the page writes these; fb: where nothing has come at all)
  i32 clock, zMax, n, nMiss, memo[2]; GeoTile t[SLOTS]; Missed miss[MISSED];
  void init() { memset((void*)this, 0, sizeof *this); zMax = 10; for (GeoTile& q : t) q.key = -1; memo[0] = memo[1] = -1; }
  static u32 slot(i32 k) { return ((u32)k * 2654435761u) >> 22; }
  int at(i32 k) const { u32 i = slot(k); while (t[i].key >= 0 && t[i].key != k) i = (i + 1) & (SLOTS - 1); return t[i].key == k ? (int)i : ~(int)i; }
  bool put(i32 k, const void* d) { int i = at(k); if (i < 0) { if (n >= SLOTS - 1) return false; i = ~i; n++; } t[i] = {k, clock, d}; return true; }
  void drop(i32 k) {
    int i = at(k); if (i < 0) return; n--; memo[0] = memo[1] = -1; // (those after it in its run move up)
    for (u32 h = (u32)i, j = h;;) { t[h].key = -1; for (;;) { j = (j + 1) & (SLOTS - 1); if (t[j].key < 0) return; const u32 s = slot(t[j].key); if (((j - s) & (SLOTS - 1)) >= ((j - h) & (SLOTS - 1))) break; } t[h] = t[j]; h = j; }
  }
  const void* find(int kind, int Z, int tx, int ty) { const i32 k = ((Z * 4096 + ty) * 4096 + tx) * 2 + kind; int i = memo[kind]; if (i < 0 || t[i].key != k) { i = at(k); if (i < 0) return 0; memo[kind] = i; } t[i].used = clock; return t[i].d; }
  void missed(int kind, int Z, int tx, int ty, double x, double z) {
    const i32 k = ((Z * 4096 + ty) * 4096 + tx) * 2 + kind; int q = nMiss - 1; while (q >= 0 && miss[q].key != k) q--;
    if (q < 0) { if (nMiss < MISSED) miss[nMiss++] = {{x, z, x, z}, k, 0}; return; } double* b = miss[q].b; if (x < b[0]) b[0] = x; if (z < b[1]) b[1] = z; if (x > b[2]) b[2] = x; if (z > b[3]) b[3] = z;
  }
  void merc(double x, double z, double* o) const { const double E = x * cs - z * sn, N = -x * sn - z * cs, lat = lat0 + N * kz, lon = lon0 + E * kx, s = fsin(lat * (3.141592653589793 / 180)); o[0] = (lon + 180) / 360; o[1] = 0.5 - flog((1 + s) / (1 - s)) / (4 * 3.141592653589793); }
  // C numbers at pixel fx, fy of zoom Z, across into the tiles beside at the edges (one that isn't there: this one's edge)
  template <class S, int C> bool px(int kind, int Z, double fx, double fy, double* o) {
    const double gx = fl(fx), gy = fl(fy), u = fx - gx, v = fy - gy; const int X = (int)gx, Y = (int)gy, lx = X & 255, ly = Y & 255; const S* d = (const S*)find(kind, Z, X >> 8, Y >> 8); if (!d) return false; const S* k = d + (ly * 256 + lx) * C;
    if (lx < 255 && ly < 255) { for (int c = 0; c < C; c++) o[c] = (k[c] * (1 - u) + k[c + C] * u) * (1 - v) + (k[c + 256 * C] * (1 - u) + k[c + 257 * C] * u) * v; return true; }
    auto one = [&](int a, int b) { const S* e = (const S*)find(kind, Z, a >> 8, b >> 8); return e ? e + ((b & 255) * 256 + (a & 255)) * C : k; }; const S *b = one(X + 1, Y), *c = one(X, Y + 1), *e = one(X + 1, Y + 1);
    for (int q = 0; q < C; q++) o[q] = (k[q] * (1 - u) + b[q] * u) * (1 - v) + (c[q] * (1 - u) + e[q] * u) * v; return true;
  }
  template <class S, int C> bool finest(int kind, double x, double z, double* o) {
    double m[2]; merc(x, z, m); for (int Z = 10; Z >= 6; Z -= 2) { if (Z > zMax) continue; const double n = 256 * (double)(1 << Z), fx = m[0] * n - 0.5, fy = m[1] * n - 0.5; if (px<S, C>(kind, Z, fx, fy, o)) return true; missed(kind, Z, (int)fl(fx) >> 8, (int)fl(fy) >> 8, x, z); } return false;
  }
  double height(double x, double z) { double h; return finest<float, 1>(0, x, z, &h) ? h : fbh; }
  void colour(double x, double z, double g, double* c) { double v[3]; const bool y = finest<u8, 3>(1, x, z, v); for (int o = 0; o < 3; o++) c[o] = lo(1, y ? v[o] / 255 * tint[o] * g : fbc[o] * g); }
};
