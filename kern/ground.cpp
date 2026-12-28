// The ground's module (src/groundK.js calls it): many heights a call.
// in: build.cpp (the stream workers') and game.cpp (the page's)
#include "mem.h"
#include "ground.h"
#include "squaresAsk.h"
#ifndef IN_GAME
#include "jobGround.h"
#endif
#include "simd.h"
#include "pack.h"
EX(groundAt) Ground* groundAt() { return &GND; }
// all of it out, for another place's (its arrays are the caller's to free: src/groundK.js)
EX(groundDrop) void groundDrop() { GND.N = 0; GND.H = GND.Hh = GND.L = GND.t = 0; squares::forget(); }
// d: half, step, hStep, cst; n: N, hR, cR; the grids (0: none)
EX(groundSet) void groundSet(const double* d, const i32* n, const float* H, const float* Hh, const float* L, const float* t) { GND.half = d[0]; GND.step = d[1]; GND.hStep = d[2]; GND.cst = d[3]; GND.N = n[0]; GND.hR = n[1]; GND.cR = n[2]; GND.H = H; GND.Hh = Hh; GND.L = L; GND.t = t; }
// n points (x, z pairs) -> their heights; mode 0 sampleGrid, 1 sampleToday, 2 meshH, 3 sampleCoarse. NaN: none here
EX(heights) void heights(const double* P, int n, double* o, int mode) {
  if (mode == 0) for (int k = 0; k < n; k++) o[k] = sampleGrid(GND, P[k * 2], P[k * 2 + 1]);
  else if (mode == 1) for (int k = 0; k < n; k++) o[k] = sampleToday(GND, P[k * 2], P[k * 2 + 1]);
  else if (mode == 2) for (int k = 0; k < n; k++) o[k] = meshH(GND, P[k * 2], P[k * 2 + 1]);
  else for (int k = 0; k < n; k++) o[k] = sampleCoarse(GND, P[k * 2], P[k * 2 + 1]);
}

#ifndef IN_GAME
#include "woods.h"
#endif
