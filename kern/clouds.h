// The cumulus: clouds of puffs in a square of sky 26 km a side that wraps round the camera. The weather
// (kern/weather.h) lays them out, lights them, hangs its thermals under them and asks whether a point is in one; a layer draws them (skies.h Cumulus)
#pragma once
#include "row.h"
#include "vec.h"
#include "noise.h"
#include "people.h"
namespace game {
struct CloudField {
  struct Cloud { double x, y, z, r, ry, base, top; i32 first, count; };
  struct Puff { float x, y, z, size, turn, sprite, through, height, alpha, base, cx, cy, cz, flat; }; // (through: the light that gets to it; height: 0 the cloud's base, 1 its top; flat: the cloud's r / ry)
  i32 cap, n, ver; Puff* p; i32* order; Row<Cloud> c; // (order: far to near as last sorted: the next sort starts from it, so puffs as far off as each other keep their places)
  static double cl1(double v) { return lo(1, hi(0, v)); }
  // how many clouds (a 70th each), a storm's, an overcast's low scud, their base (m), 0.4 to 1: fewer and bigger puffs
  void layout(u32 seed, double clouds, bool storm, bool cover, double base, double detail) {
    game::Rnd r{seed}; const int want = (int)jround(clouds * 70 * lo(1, detail + 0.2)), was = n; c.n = 0; int k = 0; const double sizeK = 1 / sq(detail);
    for (int q = 0; q < want && k < cap - 8; q++) {
      const double cx = (r() - 0.5) * 26000, cz = (r() - 0.5) * 26000, big = 0.6 + r() * 1.1 * (storm ? 1.5 : 1), R = 380 * big, H = R * (0.75 + r() * 0.5) * (storm ? 2.6 : 1) * (cover ? 0.6 : 1), cb = base + (r() - 0.5) * 80;
      Cloud C = {cx, cb + H * 0.45, cz, R * 1.1, H * 0.6, cb, cb + H, k, 0}; const int np = (int)jround((18 + 30 * big) * detail);
      for (int i = 0; i < np && k < cap; i++) { // (more puffs low down: a broad base, a narrower top)
        const double f = fpow(r(), 1.4), rad = R * sq(hi(0.04, 1 - f * f)) * sq(r()), a = r() * PI * 2, size = R * (0.95 - 0.4 * f) * (0.75 + r() * 0.5) * sizeK * (storm ? 1.15 : 1), px = cx + fcos(a) * rad * 1.3, pz = cz + fsin(a) * rad, py = cb + f * H + size * 0.18;
        Puff& P = p[k++]; P.x = (float)px; P.y = (float)py; P.z = (float)pz; P.size = (float)size; P.turn = (float)(r() * 6.283); P.sprite = (float)fl(r() * 4); P.through = 1; P.height = (float)cl1((py - cb) / H); P.alpha = (float)(0.85 + r() * 0.15); P.base = (float)cb; P.cx = (float)cx; P.cy = (float)(cb + H * 0.3); P.cz = (float)cz; P.flat = (float)(R / H);
      }
      C.count = k - C.first; c.push(C);
    }
    n = k; if (n != was) for (int i = 0; i < n; i++) order[i] = i; ver++;
  }
  // the light that gets to each puff: a line from its middle towards the light, through the others of its cloud
  void light(double dx, double dy, double dz) {
    for (int q = 0; q < c.n; q++) { const Cloud& C = c.p[q]; const double sig = 2.8 / C.r; const int e = C.first + C.count;
      for (int i = C.first; i < e; i++) { Puff& P = p[i]; const double x = P.x, y = P.y, z = P.z; double od = P.size * 0.2;
        for (int j = C.first; j < e; j++) { if (j == i) continue; const Puff& Q = p[j]; const double rr = Q.size * 0.4, ex = Q.x - x, ey = Q.y - y, ez = Q.z - z, t = ex * dx + ey * dy + ez * dz; if (t <= 0) continue; const double d2 = ex * ex + ey * ey + ez * ez - t * t; if (d2 < rr * rr) od += 2 * sq(rr * rr - d2) * 0.5; }
        P.through = (float)(0.12 + 0.88 * fexp(-od * sig)); } }
    ver++;
  }
  static double round(double v, double c) { const double S = 26000, a = v - c + S / 2; return c + around1(a, S) - S / 2; }
  void wrap(double x, double z) {
    for (int q = 0; q < c.n; q++) { Cloud& C = c.p[q]; const double nx = round(C.x, x), nz = round(C.z, z), dx = nx - C.x, dz = nz - C.z; if (dx == 0 && dz == 0) continue; C.x = nx; C.z = nz; for (int i = C.first; i < C.first + C.count; i++) { Puff& P = p[i]; P.x = (float)(P.x + dx); P.z = (float)(P.z + dz); P.cx = (float)(P.cx + dx); P.cz = (float)(P.cz + dz); } }
    ver++;
  }
  // how deep in a cloud: 0 out of them, 1 in the middle of one
  double in(double x, double y, double z) const { double b = 0; for (int q = 0; q < c.n; q++) { const Cloud& C = c.p[q]; const double d = hyp3(x - C.x, (y - C.y) * (C.r / C.ry), z - C.z); if (d < C.r) b = hi(b, 1 - d / C.r); } return b; }
  // the puffs as cloud_low.mat reads them (16 numbers each), far to near, so the lit tops and the dark bases lie over each other rightly
  float* sorted(const double* e) {
    float* key = anew<float>(n); for (int i = 0; i < n; i++) { const double x = p[i].x - e[0], y = p[i].y - e[1], z = p[i].z - e[2]; key[i] = (float)(x * x + y * y + z * z); }
    msort(order, n, [&](i32 a, i32 b) { return key[a] > key[b]; }); float* o = anew<float>(n * 16), *w = o;
    for (int k = 0; k < n; k++, w += 16) { const float* s = (const float*)&p[order[k]]; memcpy(w, s, 24); w[6] = w[7] = 0; memcpy(w + 8, s + 6, 32); } return o;
  }
};
}
