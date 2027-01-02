// A place's rivers and streams laid on its ground as ribbons, and its big waterfalls found on its cliffs (src/waterways.js: what they
// are; kern/placeWaters.h has them made, kern/waters.h draws them). Made once, when the place is, in the World's module: its ground is here (world.h gridAt).
//  - a stream's reach under dense forest isn't drawn: the canopy hides the real one, and over the trees' ground it read as a thin line
//    through the woods. The mapped forest averaged over ~25 m, so that its ragged edge doesn't cut the line into dashes
//  - a fall: from its known position to the steepest ground near it, up that face to its lip and down to its foot, so it meets the wall drawn
#pragma once
#include "world.h"
namespace spill { using namespace game;
static double h(double x, double z) { return gridAt(x, z); }
struct Made { Vec<float> pos, st, dir, puff, at; Vec<u32> idx; int nRiver; } static R; // (st: which edge, m along, the slope, half the width; or which edge, lip to foot, a number of its own, the drop)

static bool openAt(double x, double z) { double t = 0; for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) { const int v = coverAt(x + a * 12, z + b * 12); t += v <= 1 ? 0 : (v - 1) / 254.0; } return t / 9 <= 0.5; }
static void stream(double hw, const double* p, int n, const double* own = 0) { // (own: its points' heights, if it has them; else the ground's here)
  double* Y = anew<double>(n); for (int i = 0; i < n; i++) Y[i] = own ? own[i] : h(p[i * 2], p[i * 2 + 1]);
  const double wl = (WLD.water == WLD.water ? WLD.water : -1e4) + 0.3; double along = 0; int prev = -1;
  for (int i = 0; i < n; i++) {
    const int a = i ? i - 1 : 0, b = i + 1 < n ? i + 1 : n - 1; const double x = p[i * 2], z = p[i * 2 + 1], dx = p[b * 2] - p[a * 2], dz = p[b * 2 + 1] - p[a * 2 + 1]; double l = hyp2(dx, dz); if (l == 0) l = 1;
    if (i) along += hyp2(x - p[i * 2 - 2], z - p[i * 2 - 1]);
    const double slope = hi(0, (Y[a] - Y[b]) / l); const bool wet = Y[i] > wl && (hw >= 5 || openAt(x, z)); // (in a lake: the lake's water draws it)
    const int base = R.pos.n / 3; for (int k = -1; k <= 1; k += 2) { float* q = R.pos.add(3); q[0] = x; q[1] = Y[i] + 0.5; q[2] = z; q = R.st.add(4); q[0] = k; q[1] = along; q[2] = slope; q[3] = hw; q = R.dir.add(2); q[0] = -dz / l; q[1] = dx / l; }
    if (prev >= 0 && wet) { u32* q = R.idx.add(6); const u32 o = prev, e = base; q[0] = o; q[1] = e; q[2] = q[3] = o + 1; q[4] = e; q[5] = e + 1; }
    prev = wet ? base : -1;
  }
}

// the lip, foot and outward direction of the cliff nearest (x, z) within r m. base: half the run the walks' slope is taken over
struct Fall { double tx, ty, tz, bx, by, bz, dx, dz; };
static bool snap(double x, double z, double r, double most, double base, Fall& o) {
  const double e = hi(4, base); double best = 0, X = 0, Z = 0, GX = 0, GZ = 0;
  for (double dz = -r; dz <= r; dz += 8) for (double dx = -r; dx <= r; dx += 8) {
    if (dx * dx + dz * dz > r * r) continue; const double px = x + dx, pz = z + dz, gx = (h(px + e, pz) - h(px - e, pz)) / (2 * e), gz = (h(px, pz + e) - h(px, pz - e)) / (2 * e);
    const double s = lo(hyp2(gx, gz), 2) - hyp2(dx, dz) / r * 0.6; if (s > best) { best = s; X = px; Z = pz; GX = gx; GZ = gz; } // (the nearest sheer wall: past ~63 degrees every face is as good)
  }
  if (best < 0.9) return false;
  const double l = hyp2(GX, GZ), dx = -GX / l, dz = -GZ / l; // (downhill)
  const auto slope = [&](double px, double pz) { return (h(px - dx * base, pz - dz * base) - h(px + dx * base, pz + dz * base)) / (2 * base); };
  // (with a wider base, a bench no wider than the base ahead doesn't stop the walks (down: only on to a sheer drop): a fall in steps)
  const auto over = [&](double px, double pz, double to, double min) { return slope(px, pz) > min || (base > 3 && slope(px + dx * base * 2 * to, pz + dz * base * 2 * to) > 0.55); };
  double tx = X, tz = Z, bx = X, bz = Z; for (int i = 0; i < 150 && over(tx, tz, -1, 0.55); i++) { tx -= dx * 3; tz -= dz * 3; } for (int i = 0; i < 300 && over(bx, bz, 1, 0.3); i++) { bx += dx * 3; bz += dz * 3; }
  double top = h(tx, tz); const double foot = h(bx, bz); if (top - foot < 25) return false;
  if (top - foot > most) { for (int i = 0; i < 300 && h(tx, tz) - foot > most; i++) { tx += dx * 2; tz += dz * 2; } top = h(tx, tz); } // (one seen only at its foot, out of the rock: its lowest `most` m)
  o = {tx, top, tz, bx, foot, bz, dx, dz}; return true;
}
// its ribbon, a strip in the wall's plane, its centre line from the lip to the foot: falling free where the wall is sheer, else running down
// the face 4 m off it (the 20 m ground's walls are 55-70 degree slopes: a free fall there floated 100 m in front of them); wider as it breaks up into spray
static const int SEG = 24;
static void fall(const double* f, int k) { // f: x, z, search radius, the drop shown at most, width at the lip
  Fall s; if (!snap(f[0], f[1], f[2], f[3], 3, s)) return;
  const int m = R.at.n / 10, base = R.pos.n / 3; const double seed = m * 0.37 + 0.11, drop = s.ty - s.by, sx = -s.dz, sz = s.dx;
  for (int j = 0; j <= SEG; j++) {
    const double t = (double)j / SEG, o = 2 + 6 * sq(t), cx = s.tx + (s.bx - s.tx) * t + s.dx * o, cz = s.tz + (s.bz - s.tz) * t + s.dz * o, cy = hi(s.ty + (s.by - s.ty) * t, h(cx, cz) + 4 * lo(1, t * 8)) + (j ? 0 : 1), wd = f[4] * (0.6 + 1.8 * fpow(t, 0.8));
    for (int e = -1; e <= 1; e += 2) { float* q = R.pos.add(3); q[0] = cx + sx * e * wd / 2; q[1] = cy; q[2] = cz + sz * e * wd / 2; q = R.st.add(4); q[0] = e; q[1] = t; q[2] = seed; q[3] = drop; }
    if (j < SEG) { const u32 a = base + j * 2; u32* q = R.idx.add(6); q[0] = a; q[1] = q[4] = a + 2; q[2] = q[3] = a + 1; q[5] = a + 3; }
  }
  const double r = lo(90, 18 + drop * 0.12); // (its mist: 3 puffs round its foot)
  for (int e = 0; e < 3; e++) { const double a = m * 2.1 + e * 2.09, o = r * 0.35; float* q = R.puff.add(4); q[0] = s.bx + fcos(a) * o + s.dx * r * 0.2; q[1] = s.by + r * (0.35 + 0.2 * e); q[2] = s.bz + fsin(a) * o + s.dz * r * 0.2; q[3] = r * (1 - 0.15 * e) + e * 0.001; }
  float* q = R.at.add(10); const double v[10] = {(double)k, s.tx, s.ty, s.tz, s.bx, s.by, s.bz, s.dx, s.dz, drop}; for (int e = 0; e < 10; e++) q[e] = v[e];
}
// a river in the bed that was cut for it (tools/realworld/rivers.py): n of { x, z, the water's height (-999: the ground's), half its width }. Its edges go a little way into the banks
static void bed(const double* p, int n) {
  double along = 0; for (int i = 0; i < n; i++) {
    const double *a = p + (i ? i - 1 : 0) * 4, *b = p + (i + 1 < n ? i + 1 : n - 1) * 4, *o = p + i * 4; const double dx = b[0] - a[0], dz = b[1] - a[1]; double l = hyp2(dx, dz); if (l == 0) l = 1; if (i) along += hyp2(o[0] - o[-4], o[1] - o[-3]);
    const double y = o[2] < -900 ? h(o[0], o[1]) + 0.5 : o[2]; const u32 e = R.pos.n / 3; for (int k = -1; k <= 1; k += 2) { float* q = R.pos.add(3); q[0] = o[0]; q[1] = y; q[2] = o[1]; q = R.st.add(4); q[0] = k; q[1] = along; q[2] = lo(0.5, hi(0, (a[2] - b[2]) / l)); q[3] = o[3] + 0.4; q = R.dir.add(2); q[0] = -dz / l; q[1] = dx / l; }
    if (i) { u32* q = R.idx.add(6); const u32 v[6] = {e - 2, e, e - 1, e - 1, e, e + 1}; for (int k = 0; k < 6; k++) q[k] = v[k]; }
  }
}
// streams: n of them, each half its width then its points (x, z), up to end[k] (C: the small ones with their heights, x, z, y, in their stead): rivers first (what is drawn first at a lower level); falls: n of them, 5 numbers each. What they come to is in R
static void streams(const double* A, const i32* end, int n, const double* B, const i32* bend, int nb, const double* C, const i32* cend, int nc) {
  R = {}; for (int k = 0; k < nb; k++) { const int from = k ? bend[k - 1] : 0; bed(B + from, (bend[k] - from) / 4); }
  for (int big = 1; big >= 0; big--) {
    if (big ? !nb : !nc) for (int k = 0; k < n; k++) { const int from = k ? end[k - 1] : 0, m = (end[k] - from - 1) / 2; const double* p = A + from; if (m > 1 && (p[0] >= 5) == (big == 1)) stream(p[0], p + 1, m); }
    if (big) R.nRiver = R.idx.n;
  }
  for (int k = 0; k < nc; k++) { const int from = k ? cend[k - 1] : 0, m = (cend[k] - from - 1) / 3; const double* p = C + from; if (m < 2) continue; double *q = anew<double>(m * 2), *y = anew<double>(m); for (int i = 0; i < m; i++) { q[i * 2] = p[1 + i * 3]; q[i * 2 + 1] = p[2 + i * 3]; y[i] = p[3 + i * 3]; } stream(p[0], q, m, y); }
}
static void falls(const double* A, int n) { R = {}; for (int k = 0; k < n; k++) fall(A + k * 5, k); }
}
