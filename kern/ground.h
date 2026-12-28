// The ground the game stands on, asked about many points a call: src/ground.js Ground.sampleGrid (sampleToday, cityAt,
// triAt, sampleCoarse), the same operations in the same order on doubles, so the same bits. It holds its own copy of the grids
// (src/groundK.js puts them in once); the squares' own surface is squares.h's.
#pragma once
#include "mem.h"
#include "squares.h"
#include "parts.h"

// ---- the ground: the grids, a city's open ground
struct Ground { double half, step, hStep, cst; i32 N, hR, cR; const float *H, *Hh, *L, *t; };
static inline double triAt(const float* H, int W, double fx, double fz) {
  double fi = fl(fx), fj = fl(fz), u = fx - fi, v = fz - fj; const float* p = H + (int)fj * W + (int)fi; double b = p[W], d = p[1];
  if (u + v <= 1) { double a = p[0]; return a + (d - a) * u + (b - a) * v; }
  double c = p[W + 1]; return c + (b - c) * (1 - u) + (d - c) * (1 - v);
}
static inline double cityAt(const Ground& G, double x, double z, double h) {
  if (!G.L) return h; double fx = (x + G.half) / G.cst, fz = (z + G.half) / G.cst; if (!(fx >= 0 && fz >= 0 && fx < G.cR && fz < G.cR)) return h;
  double fi = fl(fx), fj = fl(fz), u = fx - fi, v = fz - fj; int W = G.cR + 1, k = (int)fj * W + (int)fi; const float* T = G.t + k;
  double a = (1 - u) * (1 - v), b = u * (1 - v), c = (1 - u) * v, d = u * v, t = T[0] * a + T[1] * b + T[W] * c + T[W + 1] * d; if (t <= 0) return h;
  const float* L = G.L + k; double l = L[0] * a + L[1] * b + L[W] * c + L[W + 1] * d; return h + (l - h) * t;
}
static const double NONE_H = __builtin_nan("");
static inline double sampleCoarse(const Ground& G, double x, double z) {
  double fx = (x + G.half) / G.step, fz = (z + G.half) / G.step; if (!(fx >= 0 && fz >= 0 && fx < G.N && fz < G.N)) return NONE_H; return triAt(G.H, G.N + 1, fx, fz);
}
static inline double meshH(const Ground& G, double x, double z) {
  double fx = (x + G.half) / G.hStep, fz = (z + G.half) / G.hStep; int R = G.hR; return fx >= 0 && fz >= 0 && fx < R && fz < R ? triAt(G.Hh, R + 1, fx, fz) : sampleCoarse(G, x, z);
}
static double sampleToday(const Ground& G, double x, double z) {
  if (G.Hh) { double fx = (x + G.half) / G.hStep, fz = (z + G.half) / G.hStep; int R = G.hR; if (fx >= 0 && fz >= 0 && fx < R && fz < R) return cityAt(G, x, z, triAt(G.Hh, R + 1, fx, fz)); }
  return sampleCoarse(G, x, z);
}
OF_PLACE(Ground, theGround)
#define GND ::theGround()
static double sampleGrid(const Ground& G, double x, double z) { double h; int k; return MAP.on && squares::land(x, z, h, k) ? h : sampleToday(G, x, z); }
