// The natural ground (realworld.js RealData.height, with netWork.js rawHeight's airport, gate road and stunt pads levelled) a
// whole grid a call, and the terrain's own bake from such grids (world.js bakeMaps: normals and ambient occlusion;
// bakeShadowsGen). The place's height grids live here (fieldK.js: the page reads them as views of this memory, no second copy).
// Every operation on doubles is the JavaScript's, in its order: the same bits (tools/test/field.js).
#include "geo.h"

struct Sq { double x0, z0, sp, size; const float* H; i32 n, pad; };
struct Fine { double x0, z0, sp, q; const i16* W; const i32* ix; i32 n, B, nb, on; }; // (ix: a block's number by [bj * nb + bi], -1 none; nb: blocks a side)
struct Pad { double x, z, c, s, hx, hz, h, blend, fill; };
struct Lev { double rwyH, blend, box, x1, gx, gz; const double* parts; const Pad* pads; i32 nParts, nPads, gate, pad; }; // (parts: airportGround.js LEVEL_PARTS; x1: INFIELD.x1; gate: whether gx, gz are one)
struct Photo { double x0, z0, size; const u8* d; i32 n; };
struct Place { Sq hi, far; Fine fine; Lev lev; double edge, band, liftTo, gain, wl; Geo* geo; const Photo* ph; }; // (liftTo: heights under this outside hi are lifted off the lake unless the photos show water; -Infinity none. ph: hi's photo, far's)

static inline double fineNode(const Fine& F, int I, int J) {
  if (I < 0 || J < 0 || I >= F.n || J >= F.n) return 0;
  int bi = I / F.B, bj = J / F.B, k = F.ix[bj * F.nb + bi]; return k < 0 ? 0 : F.W[(k * F.B + J - bj * F.B) * F.B + I - bi * F.B] * F.q;
}
struct FAx { double u; int i; };
static FAx fineAx(double x, double x0, double sp) { double f = (x - x0) / sp, r = jround(f); if (ab(f - r) < 1e-6) f = r; double i = fl(f); return { f - i, (int)i }; }
static inline double fineAt(const Fine& F, const FAx& X, const FAx& Z) {
  int i = X.i, j = Z.i; double u = X.u, v = Z.u, a = fineNode(F, i, j), b = u ? fineNode(F, i + 1, j) : 0, c = v ? fineNode(F, i, j + 1) : 0, d = u && v ? fineNode(F, i + 1, j + 1) : 0;
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}
struct Ax { double u; int i; };
static Ax sqAx(double x, double x0, const Sq& G) { double f = clampd((x - x0) / G.sp, 0, G.n - 1.0001); int i = (int)f; return { f - i, i }; }
static inline double sample(const Sq& G, const Ax& X, const Ax& Z) {
  int n = G.n; const float* k = G.H + Z.i * n + X.i; double u = X.u, v = Z.u;
  return (k[0] * (1 - u) + k[1] * u) * (1 - v) + (k[n] * (1 - u) + k[n + 1] * u) * v;
}
static double levelled(const Lev& L, double x, double z, double h) {
  double d = INF;
  if (ab(x) < L.box + L.blend && ab(z) < L.box + L.blend) for (int k = 0; k < L.nParts; k++) { const double* p = L.parts + k * 4; double dx = hi(0, hi(p[0] - x, x - p[1])), dz = hi(0, hi(p[2] - z, z - p[3])), e = hyp2(dx, dz); if (e < d) d = e; }
  double t = smooth(0, L.blend, d), a = L.rwyH + (h - L.rwyH) * t;
  if (L.gate && !(x < L.x1 - 60 || x > L.gx + 70)) { double w = hi(0, lo(1, (26 - ab(z - L.gz)) / 12)) * hi(0, lo(1, (L.gx + 70 - x) / 50)), s = w * w * (3 - 2 * w); a = a + (L.rwyH - a) * s; }
  for (int q = 0; q < L.nPads; q++) { const Pad& P = L.pads[q]; double ex = x - P.x, ez = z - P.z, u = ex * P.c - ez * P.s, v = ex * P.s + ez * P.c, dx = hi(0, ab(u) - P.hx), dz = hi(0, ab(v) - P.hz);
    if (dx >= P.blend || dz >= P.blend) continue; double k = 1 - smooth(0, P.blend, hyp2(dx, dz)); if (P.fill) k *= 1 - smooth(P.fill, P.fill * 2, P.h - a); a = a + (P.h - a) * k; }
  return a;
}
static inline double shore(double wl, double h) { return h < wl ? lo(h, wl - 0.5) : hi(h, wl + 0.3); } // (netWork.js shoreSnap)

static Ax pxAx(double x, double x0, const Photo& P) { const double f = clampd((x - x0) / P.size * P.n - 0.5, 0, P.n - 1.001); const int i = (int)f; return { f - i, i }; }
static inline void pixel(const Photo& P, const Ax& X, const Ax& Z, double g, double* c) {
  const u8 *k = P.d + (Z.i * P.n + X.i) * 4, *l = k + P.n * 4; const double u = X.u, v = Z.u;
  for (int o = 0; o < 3; o++) c[o] = lo(1, ((k[o] * (1 - u) + k[4 + o] * u) * (1 - v) + (l[o] * (1 - u) + l[4 + o] * u) * v) / 255 * g);
}
// what is past the detailed square: the coarse one, fading into what is streamed over its last `band` metres. ef: how far inside the coarse one
static inline void farColour(const Place* P, double x, double z, double ef, double* c) {
  const Photo& F = P->ph[1]; if (ef >= P->band || !P->geo) { pixel(F, pxAx(x, F.x0, F), pxAx(z, F.z0, F), P->gain, c); return; }
  P->geo->colour(x, z, P->gain, c); if (ef <= 0) return; double p[3]; pixel(F, pxAx(x, F.x0, F), pxAx(z, F.z0, F), P->gain, p); const double t = smooth(0, P->band, ef); for (int o = 0; o < 3; o++) c[o] += (p[o] - c[o]) * t;
}
static inline double farHeight(const Place* P, double x, double z, double ef) { const Sq& F = P->far; if (ef >= P->band || !P->geo) return sample(F, sqAx(x, F.x0, F), sqAx(z, F.z0, F)); const double s = P->geo->height(x, z); return ef <= 0 ? s : s + (sample(F, sqAx(x, F.x0, F), sqAx(z, F.z0, F)) - s) * smooth(0, P->band, ef); }
static inline double inside(const Sq& G, double x, double z) { return lo(lo(x - G.x0, G.x0 + G.size - x), lo(z - G.z0, G.z0 + G.size - z)); }
// how much a colour looks like open water, and the ground by a lake lifted off its level where it doesn't (realworld.js wetness, lifted; e: outside hi, < 0)
static double wetness(const double* c) { const double L = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11; return smooth(1.3, 1.5, c[2] / (c[0] + 0.01)) * smooth(0.84, 0.9, c[2] / (c[1] + 0.01)) * (1 - smooth(0.42, 0.56, L)); }
static double lifted(const Place* P, double x, double z, double h, double e, double ef) {
  constexpr double LIFT = 100, LEAST = 25, EDGE = 1500; const double k = LIFT - LEAST, up = P->wl + LEAST + k * fexp((h - P->wl - LIFT) / k); double c[3]; farColour(P, x, z, ef, c); return h + (up - h) * (smooth(0, EDGE, -e) * (1 - wetness(c)));
}
// World.height at a point: the place's ground as it lies (nothing levelled)
static double heightAt(const Place* P, double x, double z) {
  const Sq& H = P->hi; const Fine& R = P->fine; const double e = inside(H, x, z); auto hiAt = [&] { return sample(H, sqAx(x, H.x0, H), sqAx(z, H.z0, H)) + (R.on ? fineAt(R, fineAx(x, R.x0, R.sp), fineAx(z, R.z0, R.sp)) : 0); };
  if (e >= P->edge) return hiAt(); const double ef = inside(P->far, x, z), f = farHeight(P, x, z, ef); return e > 0 ? f + (hiAt() - f) * smooth(0, P->edge, e) : f < P->liftTo ? lifted(P, x, z, f, e, ef) : f;
}

// heights at (gx + (i0 + i) * sx, gz + (j0 + j) * sz), rows of z, into out: level: the airport and pads levelled (rawHeight; else
// RealData.height), wl: snapped off this water level (NaN: not). skip: with s1 > s0, columns and rows in [s0, s1) are left as they are.
EX(grid) void grid(const Place* P, double gx, double gz, double sx, double sz, int i0, int j0, int ni, int nj, int level, double wl, int s0, int s1, float* out) {
  areset(); bool snap = wl == wl;
  double *X = anew<double>(ni), *E = anew<double>(ni), *EF = anew<double>(ni); Ax *A = anew<Ax>(ni), *B = anew<Ax>(ni); FAx* C = anew<FAx>(ni);
  const Sq &H = P->hi, &F = P->far; const Fine& R = P->fine;
  for (int i = 0; i < ni; i++) { double x = X[i] = gx + (i0 + i) * sx; E[i] = lo(x - H.x0, H.x0 + H.size - x); EF[i] = lo(x - F.x0, F.x0 + F.size - x); A[i] = sqAx(x, H.x0, H); B[i] = sqAx(x, F.x0, F); if (R.on) C[i] = fineAx(x, R.x0, R.sp); }
  for (int j = 0; j < nj; j++) {
    double z = gz + (j0 + j) * sz, ez = lo(z - H.z0, H.z0 + H.size - z), ef = lo(z - F.z0, F.z0 + F.size - z); Ax a = sqAx(z, H.z0, H), b = sqAx(z, F.z0, F); FAx c = R.on ? fineAx(z, R.z0, R.sp) : FAx{ 0, 0 };
    float* o = out + j * ni; bool in = j >= s0 && j < s1;
    for (int i = 0; i < ni; i++) {
      if (in && i >= s0 && i < s1) { i = s1 - 1; continue; }
      double e = lo(E[i], ez), h;
      if (e >= P->edge) h = sample(H, A[i], a) + (R.on ? fineAt(R, C[i], c) : 0);
      else {
        const double in2 = lo(EF[i], ef), f = in2 >= P->band ? sample(F, B[i], b) : farHeight(P, X[i], z, in2);
        if (e > 0) h = f + (sample(H, A[i], a) + (R.on ? fineAt(R, C[i], c) : 0) - f) * smooth(0, P->edge, e);
        else h = f < P->liftTo ? lifted(P, X[i], z, f, e, in2) : f;
      }
      if (level) h = levelled(P->lev, X[i], z, h);
      o[i] = (float)(snap ? shore(wl, h) : h);
    }
  }
}
// World.rawHeight at n points (x, z pairs), each as it is worked out, on doubles
EX(points) void points(const Place* P, const double* p, int n, double* o) { for (int i = 0; i < n; i++) o[i] = levelled(P->lev, p[i * 2], p[i * 2 + 1], heightAt(P, p[i * 2], p[i * 2 + 1])); }
// the fine residuals (fineGround.js fineAt) at such a grid
EX(fineGrid) void fineGrid(const Place* P, double gx, double gz, double sp, int i0, int j0, int ni, int nj, float* out) {
  areset(); const Fine& R = P->fine; FAx* C = anew<FAx>(ni); for (int i = 0; i < ni; i++) C[i] = fineAx(gx + (i0 + i) * sp, R.x0, R.sp);
  for (int j = 0; j < nj; j++) { FAx c = fineAx(gz + (j0 + j) * sp, R.z0, R.sp); for (int i = 0; i < ni; i++) out[j * ni + i] = (float)fineAt(R, C[i], c); }
}

// The ground's colour at such a grid (realworld.js RealData.color): the detailed photo, fading into the rest over its last 300 m; put(point, three numbers)
template <class F> static void coloursTo(const Place* P, double gx, double gz, double sp, int ni, int j0, int j1, F put) {
  const Photo& H = P->ph[0]; const Sq &h = P->hi, &f = P->far; Ax* A = anew<Ax>(ni); for (int i = 0; i < ni; i++) A[i] = pxAx(gx + i * sp, H.x0, H);
  for (int j = j0; j < j1; j++) {
    const double z = gz + j * sp, ez = lo(z - h.z0, h.z0 + h.size - z), ef = lo(z - f.z0, f.z0 + f.size - z); const Ax a = pxAx(z, H.z0, H);
    for (int i = 0; i < ni; i++) {
      double c[3]; const double x = gx + i * sp, e = lo(lo(x - h.x0, h.x0 + h.size - x), ez); if (e > 0) pixel(H, A[i], a, P->gain, c);
      if (e < 300) { double q[3]; farColour(P, x, z, lo(lo(x - f.x0, f.x0 + f.size - x), ef), q); if (e <= 0) memcpy(c, q, 24); else { const double t = 1 - e / 300; for (int o = 0; o < 3; o++) c[o] += (q[o] - c[o]) * t; } }
      put(j * ni + i, c);
    }
  }
}

// a chunk's lattice (layout/rules.js latticeHeights): the grid's ni x nj points from (i0, j0), sp apart from (gx, gz), snapped off the water at wl, then, with f, the
// measured ground's residuals f points to a step between them (fsp apart from fx, fz)
EX(latticeGrid) void latticeGrid(const Place* P, double gx, double gz, double sp, int i0, int j0, int ni, int nj, double wl, int f, double fx, double fz, double fsp, float* out) {
  grid(P, gx, gz, sp, sp, i0, j0, ni, nj, 1, wl, 0, 0, out); if (f) fineGrid(P, fx, fz, fsp, i0 * f, j0 * f, (ni - 1) * f + 1, (nj - 1) * f + 1, out + ni * nj);
}

// ---- the terrain's bake
// a separable box blur of radius r (world.js bakeMaps blur). The second pass goes row by row, a running sum a column
static void blur(const float* s, int W, int r, float* a, float* b, double* acc) {
  int M = W - 1; double d = 2 * r + 1;
  for (int j = 0; j < W; j++) { const float* q = s + j * W; float* o = a + j * W; double c = 0; for (int i = -r; i <= r; i++) c += q[i < 0 ? 0 : i > M ? M : i]; for (int i = 0; i < W; i++) { o[i] = (float)(c / d); int p = i + r + 1, m = i - r; c += (double)q[p > M ? M : p] - q[m < 0 ? 0 : m]; } }
  for (int i = 0; i < W; i++) acc[i] = 0;
  for (int j = -r; j <= r; j++) { const float* q = a + (j < 0 ? 0 : j > M ? M : j) * W; for (int i = 0; i < W; i++) acc[i] += q[i]; }
  for (int j = 0; j < W; j++) { int p = j + r + 1, m = j - r; const float *u = a + (p > M ? M : p) * W, *v = a + (m < 0 ? 0 : m) * W; float* o = b + j * W; for (int i = 0; i < W; i++) { o[i] = (float)(acc[i] / d); acc[i] += (double)u[i] - v[i]; } }
}
// Hp: heights PW = R + 1 + 2 * pad a side; nor, alb: rgba8 (alb: black, its alpha the occlusion)
EX(maps) void maps(const float* Hp, int R, int pad, double st, int r1, int r2, u8* nor, u8* alb) {
  areset(); int W = R + 1, PW = W + 2 * pad, n = PW * PW; float *a = anew<float>(n), *b1 = anew<float>(n), *b2 = anew<float>(n); double* acc = anew<double>(PW); blur(Hp, PW, r1, a, b1, acc); blur(Hp, PW, r2, a, b2, acc);
  for (int j = 0; j < W; j++) for (int i = 0; i < W; i++) {
    int k = (j * W + i) * 4, p = (j + pad) * PW + i + pad; double h = Hp[p], x = (double)Hp[p - 1] - Hp[p + 1], y = 2 * st, z = (double)Hp[p - PW] - Hp[p + PW], l = 1 / sq(x * x + y * y + z * z); x *= l; y *= l; z *= l;
    nor[k] = (u8)((x * 0.5 + 0.5) * 255); nor[k + 1] = (u8)((y * 0.5 + 0.5) * 255); nor[k + 2] = (u8)((z * 0.5 + 0.5) * 255); nor[k + 3] = 0;
    alb[k] = alb[k + 1] = alb[k + 2] = 0; alb[k + 3] = (u8)(clampd(1 - hi(0, b1[p] - h) * 0.04 - hi(0, b2[p] - h) * 0.006, 0.35, 1) * 255);
  }
}
// the terrain's shadow on itself (world.js bakeShadowsGen), rows [j0, j1) of SR: H its (R + 1)^2 heights at spacing hs
static inline double at(const float* H, int R, double half, double hs, double x, double z) {
  int W = R + 1; double fx = clampd((x + half) / hs, 0, R - 0.001), fz = clampd((z + half) / hs, 0, R - 0.001); int i = (int)fx, j = (int)fz; double u = fx - i, v = fz - j; const float* k = H + j * W + i;
  return (k[0] * (1 - u) + k[1] * u) * (1 - v) + (k[W] * (1 - u) + k[W + 1] * u) * v;
}
EX(shadow) void shadow(const float* H, int R, double half, double hs, int SR, double size, double dx, double dz, double tanE, int j0, int j1, u8* out) {
  double st = size / (SR - 1);
  for (int j = j0; j < j1; j++) for (int i = 0; i < SR; i++) {
    double x = -half + i * st, z = -half + j * st, h0 = at(H, R, half, hs, x, z) + 2, sh = 1, t = st * 0.7;
    for (int s = 0; s < 48 && t < 9000; s++) { double d = h0 + t * tanE - at(H, R, half, hs, x + dx * t, z + dz * t); sh = lo(sh, (d / t) * 14 + 0.5); if (sh <= 0) break; t += st * (0.6 + s * 0.12); }
    out[(j - j0) * SR + i] = (u8)(clampd(sh, 0, 1) * 255);
  }
}

#include "outer.h"
#include "minimap.h"
#include "scenery.h"

// ---- once a frame: the stream's step, and what it says has better ground now told to what was made of the worse (o: the outer tiles and far land, m: the map;
// 0: not made yet). How many tiles are to be fetched
EX(geoFrame) int geoFrame(Geo* g, double x, double z, double now, double reach, Outer* o, Minimap* m) {
  g->step(x, z, now, reach); for (int k = 0; k < g->out.nTell; k++) { const double* b = g->out.tell[k]; if (o) o->better(b[0], b[1], b[2], b[3], now); if (m) m->better(b[0], b[1], b[2], b[3]); }
  return g->out.nAsk;
}

// ---- the place's record, filled from the page's numbers (fieldK.js Field.place). ph: a photo of its two; at: where each grid and table lies, and how long
EX(photoSet) void photoSet(Photo* ph, int i, double x0, double z0, double size, const u8* d, int n) { ph[i] = {x0, z0, size, d, n}; }
// d: hi's and far's x0, z0, spacing, side; the fine residuals' x0, z0, spacing, step; the levelling (runway height, blend, box, the infield's x1, the gate's x, z);
// edge, band, what's lifted below, gain, the water's level.  at: hi's heights and points a side, far's; the fine ones' values, index, points, block, blocks a side,
// whether there are any; the levelled boxes and pads, how many of each, whether there is a gate; the stream; the photos
EX(placeSet) void placeSet(Place* P, const double* d, const i32* at) {
  auto ptr = [](i32 a) { return (uptr)(u32)a; };
  P->hi = {d[0], d[1], d[2], d[3], (const float*)ptr(at[0]), at[1], 0}; P->far = {d[4], d[5], d[6], d[7], (const float*)ptr(at[2]), at[3], 0};
  P->fine = {d[8], d[9], d[10], d[11], (const i16*)ptr(at[4]), (const i32*)ptr(at[5]), at[6], at[7], at[8], at[9]};
  P->lev = {d[12], d[13], d[14], d[15], d[16], d[17], (const double*)ptr(at[10]), (const Pad*)ptr(at[11]), at[12], at[13], at[14], 0};
  P->edge = d[18]; P->band = d[19]; P->liftTo = d[20]; P->gain = d[21]; P->wl = d[22]; P->geo = (Geo*)ptr(at[15]); P->ph = (const Photo*)ptr(at[16]);
}
EX(placeNew) Place* placeNew() { return (Place*)halloc(sizeof(Place)); }
