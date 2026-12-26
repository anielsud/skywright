// The ground the game stands on, asked about many points a call: src/ground.js Ground.sampleGrid (sampleToday, cityAt,
// triAt, sampleCoarse, layoutAt), layout/mesh.js physAt and roadgrade.js RoadSurface q / over, the same operations in the
// same order on doubles, so the same bits. It holds its own copy of the grids and the road index (src/groundK.js puts them
// in once) and of the layout chunks asked about.
#pragma once
#include "mem.h"
#include "squares.h"
#include "parts.h"

// ---- the road surface
static const double R_FILL = 0.6, R_CUT = 0.9, R_VERGE = 1.5, R_BLEND = 3, R_MINOR_RANK = 1e7, R_MINOR_EDGE = 1.5, R_CITY_TOP = 0.18, R_PAVE_RAMP = 2, R_CITY_BAND = 12, R_SLAB = 4.5 - 1.5, R_SLAB_FALL = 0.23, R_STREET = 3.5 - 1.5;
// a junction's box: bb, level height, flags; its polygon (nb points: x, z), which edges are open, the edges' heights; its
// triangles over its own points
struct JBox { double bb[4], y; i32 flat, nb, nt, pad; const double *box, *ey, *hy, *vtx; const u8* open; const i32* tris; };
struct Roads {
  double half, S, cell, B; i32 nC, nseg, njb; const float* seg; const i32 *start, *ids; const u8 *cs, *sf;
  JBox* jb; i32 *jk, *js, *jl; u32 jm; // (cell -> its boxes: open addressing, js: start and end in jl)
  // the last query's answer
  int k, surf, nIn, nOut; double y, e, gx, gz, In[40], Out[32];
};
static double eAt_t; static int eAt; static bool eIn;
static double edgeDist(const double* P, int n, double x, double z) {
  double d2 = INF; bool c = false;
  for (int i = 0, j = n - 1; i < n; j = i++) {
    double ax = P[j * 2], az = P[j * 2 + 1], bx = P[i * 2], bz = P[i * 2 + 1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz; if (L2 == 0) L2 = 1;
    double t = hi(0, lo(1, ((x - ax) * dx + (z - az) * dz) / L2)), px = ax + dx * t - x, pz = az + dz * t - z, e = px * px + pz * pz; if (e < d2) { d2 = e; eAt = j; eAt_t = t; }
    if ((bz > z) != (az > z) && x < (ax - bx) * (z - bz) / (az - bz) + bx) c = !c;
  }
  eIn = c; return sq(d2);
}
static double bGx, bGz;
static bool boxAt(const JBox& B, double x, double z, double& out) {
  const double *V = B.vtx, *Y = B.hy; const i32* T = B.tris;
  for (int t = 0; t < B.nt; t += 3) {
    const double *a = V + T[t] * 2, *b = V + T[t + 1] * 2, *c = V + T[t + 2] * 2; double ax = a[0], az = a[1], bx = b[0], bz = b[1], cx = c[0], cz = c[1];
    double den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (ab(den) < 1e-12) continue;
    double wa = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / den, wb = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / den, wc = 1 - wa - wb;
    if (wa < -1e-6 || wb < -1e-6 || wc < -1e-6) continue;
    double ya = Y[T[t]], yb = Y[T[t + 1]], yc = Y[T[t + 2]]; if (B.flat) { bGx = bGz = 0; out = ya; return true; }
    double ux = bx - ax, uz = bz - az, uy = yb - ya, vx = cx - ax, vz = cz - az, vy = yc - ya, dd = ux * vz - uz * vx; if (dd == 0) dd = 1e-9;
    bGx = (uy * vz - uz * vy) / dd; bGz = (ux * vy - uy * vx) / dd; out = ya * wa + yb * wb + yc * wc; return true;
  }
  return false;
}
static inline void rInside(Roads& R, double rank, double e, double y, double gx, double gz) {
  double* A = R.In; int k = 0; while (k < R.nIn && A[k * 5] != rank) k++;
  if (k < R.nIn) { if (e >= A[k * 5 + 1]) return; } else { if (k >= 8) return; R.nIn++; }
  A += k * 5; A[0] = rank; A[1] = e; A[2] = y; A[3] = gx; A[4] = gz;
}
static inline void rNear(Roads& R, double rank, double e, double y, double sl) {
  double* A = R.Out; int k = 0; while (k < R.nOut && A[k * 4] != rank) k++;
  if (k < R.nOut) { if (e >= A[k * 4 + 1]) return; } else { if (k >= 8) return; R.nOut++; }
  A += k * 4; A[0] = rank; A[1] = e; A[2] = y; A[3] = sl;
}
static void rBlend(Roads& R) {
  const double* A = R.In; int n = R.nIn, ord[8]; for (int k = 0; k < n; k++) ord[k] = k;
  for (int a = 1; a < n; a++) { int v = ord[a], b = a - 1; while (b >= 0 && A[ord[b] * 5] < A[v * 5]) { ord[b + 1] = ord[b]; b--; } ord[b + 1] = v; }
  const double* q = A + ord[0] * 5; double y = q[2], gx = q[3], gz = q[4], prev = q[0];
  for (int a = 1; a < n; a++) { q = A + ord[a] * 5; double w = smooth(0, prev >= R_MINOR_RANK && q[0] < R_MINOR_RANK ? R_VERGE : R_BLEND, -q[1]); prev = q[0]; y += (q[2] - y) * w; gx += (q[3] - gx) * w; gz += (q[4] - gz) * w; }
  R.y = y; R.gx = gx; R.gz = gz;
}
// RoadSurface.q on the ground (decks: the page's own, one point at a time)
static bool rQ(Roads& R, double x, double z) {
  double C = R.cell, fi = fl((x + R.half) / C), fj = fl((z + R.half) / C); int nC = R.nC; if (!(fi >= 0 && fj >= 0 && fi < nC && fj < nC)) return false;
  int c = (int)fj * nC + (int)fi, a = R.start[c], b = R.start[c + 1], j0 = 0, j1 = 0;
  if (R.jm) { u32 i = ((u32)c * 2654435761u) & (R.jm - 1); while (R.jk[i] >= 0) { if (R.jk[i] == c) { j0 = R.js[i * 2]; j1 = R.js[i * 2 + 1]; break; } i = (i + 1) & (R.jm - 1); } }
  if (a == b && j0 == j1) return false;
  R.nIn = R.nOut = 0; R.surf = 0; double best = R.S; bool hit = false;
  for (int q = j0; q < j1; q++) {
    const JBox& B = R.jb[R.jl[q]]; if (x < B.bb[0] - R_VERGE || x > B.bb[2] + R_VERGE || z < B.bb[1] - R_VERGE || z > B.bb[3] + R_VERGE) continue;
    double d = edgeDist(B.box, B.nb, x, z); bool inB = eIn; int at = eAt; if (!inB && (d > R_VERGE || B.open[at])) continue;
    double e = inB ? -d - R_VERGE : d - R_VERGE, yy = 0, gx = 0, gz = 0; bool have = false;
    if (inB) { if (B.flat) { yy = B.y; have = yy == yy; } else have = boxAt(B, x, z, yy) && yy == yy; }
    if (!have) yy = B.ey[at] + (B.ey[(at + 1) % B.nb] - B.ey[at]) * eAt_t; else if (!B.flat) { gx = bGx; gz = bGz; }
    rInside(R, -1, inB ? -R_BLEND - d : -R_BLEND * (1 - d / R_VERGE), yy, gx, gz);
    if (e < best) { best = e; hit = true; R.y = yy; R.e = e; R.gx = gx; R.gz = gz; }
  }
  for (int k = a; k < b; k++) {
    int id = R.ids[k]; const float* S = R.seg + id * 9; if ((int)S[7] & 1) continue;
    double ax = S[0], az = S[1], dx = (double)S[2] - ax, dz = (double)S[3] - az, L2 = dx * dx + dz * dz; if (L2 == 0) L2 = 1;
    double t = clampd(((x - ax) * dx + (z - az) * dz) / L2, 0, 1), px = ax + dx * t - x, pz = az + dz * t - z, e = sq(px * px + pz * pz) - S[6];
    if (e >= R_CITY_BAND && e >= best) continue; // (too far to count for anything below)
    double dy = (double)S[5] - (double)S[4], yy = S[4] + dy * t; bool minor = R.sf[id] & 4;
    if (e < 0) rInside(R, S[8] + (minor ? R_MINOR_RANK : 0), e, yy, dy * dx / L2, dy * dz / L2);
    else if (e < R_CITY_BAND && R.cs[id]) rNear(R, S[8], e, yy, R.cs[id] == 2 ? R_SLAB : R_STREET);
    double eb = e > 0 && minor ? e + R_MINOR_EDGE : e;
    if (eb < best) { best = eb; hit = true; R.k = id; R.surf = R.sf[id] & 3; R.y = yy; R.e = e; R.gx = dy * dx / L2; R.gz = dy * dz / L2; }
  }
  if (R.nIn > 1) rBlend(R);
  return hit;
}
static double rOver(const Roads& R, double base) {
  double e = R.e; if (e <= 0) return R.y;
  double c = clampd(base, R.y - R_FILL * e, R.y + R_CUT * hi(0, e - R.B)), h = c + (base - c) * smooth(R.S * 0.6, R.S, e);
  if (!R.cs[R.k]) return h;
  double sw = 0, sp = 0, sk = 0, cap = INF, floor = -INF;
  for (int i = 0; i < R.nOut; i++) {
    const double* A = R.Out + i * 4; double ei = A[1], yi = A[2], sl = A[3], d = base - yi - R_CITY_TOP, w = (1 - smooth(R_CITY_BAND * 0.6, R_CITY_BAND, ei)) / ((ei + 0.5) * (ei + 0.5)), ramp = yi + R_CITY_TOP * smooth(0, R_PAVE_RAMP, ei);
    sw += w; sp += w * (ramp + d * smooth(R_PAVE_RAMP, R_CITY_BAND, ei)); sk += w * (1 - smooth(0.8, 1.6, ab(d)));
    if (ei < R_SLAB + 1) cap = lo(cap, yi + R_CITY_TOP + 50 * smooth(R_SLAB, R_SLAB + 1, ei));
    if (ei < R_CITY_BAND) floor = hi(floor, ei < sl ? ramp : yi + R_CITY_TOP - R_SLAB_FALL * (ei - sl));
  }
  if (sw < 1e-9) return h + (base - h) * (1 - smooth(0.8, 1.6, ab(base - R.y - R_CITY_TOP)));
  double r = hi(h + (sp / sw - h) * (sk / sw), floor); return r < cap ? r : cap;
}

// ---- a layout chunk's surface (mesh.js physAt): its triangles in cells of 4 m; lq, lk: the triangle found last, asked first
struct Chunk { double x0, z0; i32 nc, lq, lk, pad; const float *pos, *phys; const u32 *idx, *start, *list; const u8* tk; };
static inline bool physTri(const Chunk& C, u32 q, double x, double z, double& h) {
  const u32* I = C.idx + q * 3; const float *A = C.pos + I[0] * 3, *B = C.pos + I[1] * 3, *D = C.pos + I[2] * 3;
  double ax = A[0], az = A[2], bx = B[0], bz = B[2], cx = D[0], cz = D[2], d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (d == 0) return false;
  double l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d; if (l1 < -1e-7) return false;
  double l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, l3 = 1 - l1 - l2; if (l2 < -1e-7 || l3 < -1e-7) return false;
  h = l1 * C.phys[I[0]] + l2 * C.phys[I[1]] + l3 * C.phys[I[2]]; return h == h;
}
static bool physAt(Chunk& C, double x, double z, double& h) {
  double fx = (x - C.x0) / 4, fz = (z - C.z0) / 4; if (!(fx >= 0 && fz >= 0 && fx < C.nc && fz < C.nc)) return false;
  int k = (int)fz * C.nc + (int)fx; if (C.lk == k && physTri(C, C.lq, x, z, h)) return true;
  for (u32 s = C.start[k], e = C.start[k + 1]; s < e; s++) if (physTri(C, C.list[s], x, z, h)) { C.lq = C.list[s]; C.lk = k; return true; }
  return false;
}

// ---- the ground: the grids, a city's open ground, the roads, the chunks in (a small table)
struct Ground {
  double half, step, hStep, lsize, cst; i32 N, hR, cR, nch; const float *H, *Hh, *L, *t; Roads* rs;
  i32 cix[256], ciz[256]; Chunk* ch[256];
  Chunk* last; double li = 1e300, lj = 1e300; // (the chunk last asked for, and its square)
};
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
  if (G.Hh) { double fx = (x + G.half) / G.hStep, fz = (z + G.half) / G.hStep; int R = G.hR; if (fx >= 0 && fz >= 0 && fx < R && fz < R) { double h = cityAt(G, x, z, triAt(G.Hh, R + 1, fx, fz)); return G.rs && rQ(*G.rs, x, z) ? rOver(*G.rs, h) : h; } }
  return sampleCoarse(G, x, z);
}
OF_PLACE(Ground, theGround)
#define GND ::theGround()
#ifdef IN_JOBS
static Chunk* jobChunk(double i, double j); // (jobGround.h: the chunks a stream worker has been told of)
#else
static inline Chunk* jobChunk(double, double) { return 0; }
#endif
static double sampleGrid(const Ground& G, double x, double z) {
  if (MAP.on) { double h; int k; if (squares::land(x, z, h, k)) return h; if (squares::here(x, z)) return sampleToday(G, x, z); }
  if (G.lsize != 0) { double i = fl(x / G.lsize), j = fl(z / G.lsize); if (i != GND.li || j != GND.lj) { GND.last = 0; for (int q = 0; q < G.nch; q++) if (G.cix[q] == i && G.ciz[q] == j) { GND.last = G.ch[q]; break; } if (!GND.last) { Chunk* c = jobChunk(i, j); GND.last = c; } GND.li = i; GND.lj = j; }
    double h; if (GND.last && physAt(*GND.last, x, z, h)) return h; }
  return sampleToday(G, x, z);
}
