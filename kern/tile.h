// An outer tile's height at (x, z), triangle-interpolated as its mesh is split (ground.js sampleTile: the page's): its corner, the step and squares
// a side, points a side, heights. For the World's module and the workers' (woods.h) and the place's own (outer.h).
#pragma once
#include "fmath.h"
static double tileHeight(const float* H, double x0, double z0, double st, int segs, int n, double x, double z) {
  const double m = segs - 1e-6, fx = lo(m, hi(0, (x - x0) / st)), fz = lo(m, hi(0, (z - z0) / st)), a = fl(fx), b = fl(fz), u = fx - a, v = fz - b; const float* p = H + (int)b * n + (int)a;
  const double A = p[0], B = p[n], C = p[n + 1], D = p[1]; return u + v <= 1 ? A + (D - A) * u + (B - A) * v : C + (B - C) * (1 - u) + (D - C) * (1 - v);
}
