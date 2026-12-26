// A place's rivers and streams laid on its ground as ribbons, and its big waterfalls found on its cliffs (src/waterways.js: what they
// are; kern/waters.h draws them). Made once, when the place is, in the World's module: its ground is here (world.h gridAt).
//  - a stream's reach under dense forest isn't drawn: the canopy hides the real one, and over the trees' ground it read as a thin line
//    through the woods. The mapped forest averaged over ~25 m, so that its ragged edge doesn't cut the line into dashes
//  - a fall: from its known position to the steepest ground near it, up that face to its lip and down to its foot, so it meets the wall drawn
#pragma once
#include "world.h"
namespace spill { using namespace game;
// the layout's cliff detail over today's ground (src/layout/cliff.js: cells of sub x sub steps f m apart, each q m), where a level has it: the falls and streams sit on the walls drawn
struct Lift { double x0, z0, f, q; i32 n, sub; const i32* K; const i16* D; IMap at;
  double one(double I, double J) const { const double a = fl(I / sub), b = fl(J / sub); const int c = at.get((i64)a * 100000 + (i64)b); return c < 0 ? 0 : D[c * sub * sub + (int)(J - b * sub) * sub + (int)(I - a * sub)] * q; }
  double operator()(double x, double z) const { const double fi = (x - x0) / f, fj = (z - z0) / f, I = fl(fi), J = fl(fj), u = fi - I, v = fj - J; return (one(I, J) * (1 - u) + one(I + 1, J) * u) * (1 - v) + (one(I, J + 1) * (1 - u) + one(I + 1, J + 1) * u) * v; }
} static L;
static double h(double x, double z) { return L.n ? todayAt(x, z) + L(x, z) : gridAt(x, z); }
struct Made { Vec<float> pos, st, dir, puff, at; Vec<u32> idx; int nRiver; } static R; // (st: which edge, m along, the slope, half the width; or which edge, lip to foot, a number of its own, the drop)

static bool openAt(double x, double z) { double t = 0; for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) { const int v = coverAt(x + a * 12, z + b * 12); t += v <= 1 ? 0 : (v - 1) / 254.0; } return t / 9 <= 0.5; }
static void stream(double hw, const double* p, int n) {
  double* Y = anew<double>(n); for (int i = 0; i < n; i++) Y[i] = h(p[i * 2], p[i * 2 + 1]);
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

// the lip, foot and outward direction of the cliff nearest (x, z) within r m. base: half the run the walks' slope is taken over: wider on the 2 m cliff detail, whose ledges stopped a 3 m walk part way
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
  Fall s; if (!snap(f[0], f[1], f[2], f[3], L.n ? 10 : 3, s)) return;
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
// the cliff detail (n 0: none). d: x0, z0, step, metres a unit; K: its cells; D: their steps
EX(spillLift) void spillLift(const double* d, int n, int sub, const i32* K, const i16* D) { L = {d[0], d[1], d[2], d[3], n, sub, K, D, {}}; for (int c = 0; c < n; c++) L.at.set((i64)K[c * 2] * 100000 + K[c * 2 + 1], c); }
// streams: n of them, each half its width then its points (x, z) from start[k] on: rivers first (what is drawn first at a lower level); falls: n of them, 5 numbers each. -> what is drawn of them, there as long as
// the World is; o: (falls) where what was found is, how much of it
EX(spillMake) Spilt* spillMake(int falls, const double* A, const i32* start, int n, iptr* o) {
  R = {}; if (falls) for (int k = 0; k < n; k++) fall(A + k * 5, k);
  else for (int big = 1; big >= 0; big--) { for (int k = 0; k < n; k++) { const double* p = A + start[k]; const int m = (start[k + 1] - start[k] - 1) / 2; if (m > 1 && (p[0] >= 5) == (big == 1)) stream(p[0], p + 1, m); } if (big) R.nRiver = R.idx.n; }
  const auto kept = [](const auto& v) { auto* p = v.p; const u32 b = (u32)v.n * (u32)sizeof *p; p = (decltype(p))halloc(b + 4); memcpy(p, v.p, b); return p; }; const Vec<float>& e = falls ? R.puff : R.dir; o[0] = (iptr)R.at.p; o[1] = R.at.n;
  Spilt* s = (Spilt*)halloc(sizeof(Spilt)); *s = {kept(R.pos), kept(R.st), kept(e), kept(R.idx), R.pos.n / 3, e.n, R.idx.n, R.nRiver}; return s;
}
}
