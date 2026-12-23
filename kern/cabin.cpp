// The cabin light bake (src/cabinLight.js says what it is and why; src/cabinK.js puts a vehicle's meshes in and takes the answers
// out): how much sky, display glow and lamp light reaches each vertex of a crewed part's inside and of its crew. The numbers are
// those of the JavaScript it replaced (tools/test/ref/cabinLight.js, tools/test/cabink.js).
//   plan   each mesh's box, each crewed part's interior and the region round it; which meshes matter to it, and how
//   bake   by crewed part: voxels, air, surface points, rays, then the values per vertex
// The voxels: a byte each (how many marks, 255 at most) with a border one voxel wide that stops every walk, so a ray looks at
// one byte a step and nothing else. The air: a bit a voxel, in rows along x, so a flood takes a run at a time.
// optimise: -O2
// calls: kept
#include "interior.h"
// A build runs this once, and a browser swaps its quick first build of a function for the optimised one only between calls: so
// each long loop goes through many short calls of what is in it (runs: `step` at a time)
#define HOT __attribute__((noinline))
template <class F> HOT static void hot(const F& f, int a, int b) { f(a, b); }
template <class F> static inline void runs(int n, int step, const F& f) { for (int a = 0; a < n; a += step) hot(f, a, n - a < step ? n : a + step); }

static const double MAX_VOX = 6e5, MIN_H = 0.02; // voxels per interior (their size grows to fit: ~4 cm for an airliner's deck, ~2.5 cm for a bubble)
static const double REACH = 0.6, FAR = 6;        // metres round the interior voxelised finely; and coarsely, out to this far (rays that get further out are free)
static const double CELL = 1.0 / 3;              // surface points closer than 3 voxels, facing the same way, share one sample
static const double BOUNCE_MIN = 0.06, BOUNCE = 1.0; // light coming back off the interior's own surfaces (more, the more open the interior is)
// ... except in a deep, enclosed deck (a part that says userData.cabinDeep: an airliner's flight deck, a narrow band of
// windows round a big room): little light gets in to bounce there, and the photos show it dark round bright windows.
// It keeps only DEEP of the floor (the share that comes with its own openness stays).
static const double DEEP = 0.25;
static const double OPEN_K = 0.6;    // an open cockpit (no interior: a speedboat's, a pontoon's) is darkened this much of what the bake finds
static const double LAMP_FILL = 0.7; // the lamps' light bounced round the deck: this much of their mean

// ---- what the page puts in (cabinK.js writes these: numbers first, then addresses, then whole numbers)
enum { SOLID = 1, CLEAR = 2, LITM = 4, CREW = 8, NEARM = 16, BACK = 32, DOUBLE = 64 }; // a mesh: opaque, see-through, takes light, a crew's, only shown up close, the sides its material shows
enum { GLOWS = 1, LIT_IN = 2, WORN = 4 }; // plan's answer: its glow is wanted; its normals; its normals and skin
struct Mesh {
  double M[16], inv[16], box[6], nm[9], glow, tm[6]; // to the vehicle's space and back; its own box (out); its normals' matrix; its radiance, its picture's placing
  const float *pos, *nrm, *uv; const u32* ix; const u16* si; const float* sw; const i32* bones; const float* lum; u16* L; i8* S; u16* Lm; // (L, S, Lm: the answers, 0 none)
  i32 n, ni, pad, flags, nb, who, tw, th, ws, wt, need; // (who: the crewed part whose crew it is; tw, th, ws, wt: the picture's size and how it wraps)
};
struct Lamp { double p[3], d[3], c0, c1, k, r2, aimed, pad; };
struct Owner {
  double P[16], bx[8], seat[6], near, h, avg; // part to vehicle; its interior's box (Interior's margin and slack after it); the space round its seats; how far its air reaches
  const double *rec, *seeds; const Lamp* lamps;
  i32 nrec, nseeds, nlamps, deep, seated, samples, probes, state, leak, pad; // (state: 0 nothing baked, 1 an interior, 2 only seats)
};
struct Job { double lampMax; Mesh* m; Owner* o; const float* dirs; const double* bones; i32 nm, no, nd, nbones; };

struct V3 { double x, y, z; };
struct Box { double a[3] = {INF, INF, INF}, b[3] = {-INF, -INF, -INF};
  void add(double x, double y, double z) { a[0] = lo(a[0], x); a[1] = lo(a[1], y); a[2] = lo(a[2], z); b[0] = hi(b[0], x); b[1] = hi(b[1], y); b[2] = hi(b[2], z); }
  bool none() const { return b[0] < a[0] || b[1] < a[1] || b[2] < a[2]; }
  Box grown(double r) const { Box o = *this; for (int k = 0; k < 3; k++) { o.a[k] -= r; o.b[k] += r; } return o; }
  Box in(const Box& c) const { Box o; for (int k = 0; k < 3; k++) { o.a[k] = hi(a[k], c.a[k]); o.b[k] = lo(b[k], c.b[k]); } return o; }
  bool meets(const Box& c) const { return c.b[0] >= a[0] && c.a[0] <= b[0] && c.b[1] >= a[1] && c.a[1] <= b[1] && c.b[2] >= a[2] && c.a[2] <= b[2]; }
  bool has(double x, double y, double z) const { return x >= a[0] && x <= b[0] && y >= a[1] && y <= b[1] && z >= a[2] && z <= b[2]; }
  double vol() const { return (b[0] - a[0]) * (b[1] - a[1]) * (b[2] - a[2]); }
};
static inline V3 put(const double* e, double x, double y, double z) { const double w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]); return { (e[0] * x + e[4] * y + e[8] * z + e[12]) * w, (e[1] * x + e[5] * y + e[9] * z + e[13]) * w, (e[2] * x + e[6] * y + e[10] * z + e[14]) * w }; }
static Box moved(const Box& s, const double* e) { Box o; if (s.none()) return o; for (int i = 0; i < 8; i++) { const V3 p = put(e, i & 4 ? s.b[0] : s.a[0], i & 2 ? s.b[1] : s.a[1], i & 1 ? s.b[2] : s.a[2]); o.add(p.x, p.y, p.z); } return o; }
// Math.cbrt, x > 0 (V8's is FreeBSD's: Copyright (C) 1993 by Sun Microsystems, Inc. All rights reserved. Developed at SunPro, a Sun
// Microsystems, Inc. business. Permission to use, copy, modify, and distribute this software is freely granted, provided that this notice is preserved.)
static double cbrt1(double x) {
  auto bits = [](double v) { u64 u; __builtin_memcpy(&u, &v, 8); return u; }; auto of = [](u64 u) { double v; __builtin_memcpy(&v, &u, 8); return v; };
  double t = of((u64)((u32)(bits(x) >> 32) / 3 + 715094163u) << 32), r = (t * t) * (t / x);
  t = t * ((1.87595182427177009643 + r * (-1.88497979543377169875 + r * 1.621429720105354466140)) + ((r * r) * r) * (-0.758397934778766047437 + r * 0.145996192886612446982));
  t = of((bits(t) + 0x80000000ull) & 0xffffffffc0000000ull); const double s = t * t, w = t + t; r = x / s; r = (r - t) / (w + r); return t + t * r;
}
static inline double step01(double a, double b, double x) { const double t = lo(1, hi(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

// ---- the plan
struct Region { Box ib, fine, coarse, near; bool open, on; }; // (vehicle space: the interior, what is voxelised finely and coarsely, where its surfaces are looked for)
static Region* R; static Box* rb; // (each crewed part's; each mesh's box)
EX(job) Job* job() { areset(); return azero<Job>(1); } // (first: everything after it goes in the arena)
EX(sizes) int sizes(int k) { return k == 0 ? sizeof(Mesh) : k == 1 ? __builtin_offsetof(Mesh, pos) : k == 2 ? __builtin_offsetof(Mesh, n) : k == 3 ? sizeof(Owner) : k == 4 ? __builtin_offsetof(Owner, rec) : __builtin_offsetof(Owner, nrec); }
// The interior's extent in part space: where its depth is positive, on a coarse grid over the part's bounds
static Box extent(const Interior& I) {
  const int S = 18; Box B, o; double d[3]; for (int k = 0; k < 3; k++) { B.a[k] = I.bx[k]; B.b[k] = I.bx[k + 3]; d[k] = B.b[k] - B.a[k]; }
  for (int i = 0; i <= S; i++) for (int j = 0; j <= S; j++) for (int k = 0; k <= S; k++) { const double x = B.a[0] + (d[0] * i) / S, y = B.a[1] + (d[1] * j) / S, z = B.a[2] + (d[2] * k) / S; if (!o.has(x, y, z) && depthAt(I, x, y, z) > 0) o.add(x, y, z); } // (one inside what is already found tells nothing)
  if (o.none()) return o; for (int k = 0; k < 3; k++) { const double e = d[k] * (1.0 / S); o.a[k] -= e; o.b[k] += e; } return o.in(B);
}
HOT static Box boxOf(const float* p, int n) {
  if (!n) return Box(); v128_t a = wasm_f32x4_splat(__builtin_inff()), b = wasm_f32x4_splat(-__builtin_inff()); int i = 0;
  for (; i + 1 < n; i++) { const v128_t v = wasm_v128_load(p + i * 3); a = wasm_f32x4_pmin(a, v); b = wasm_f32x4_pmax(b, v); } // (four numbers read, three used: the last point apart)
  Box o; o.add(wasm_f32x4_extract_lane(a, 0), wasm_f32x4_extract_lane(a, 1), wasm_f32x4_extract_lane(a, 2)); if (n > 1) o.add(wasm_f32x4_extract_lane(b, 0), wasm_f32x4_extract_lane(b, 1), wasm_f32x4_extract_lane(b, 2)); else o = Box();
  o.add(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); return o;
}
EX(plan) void plan(Job* J) {
  R = azero<Region>(J->no + 1); rb = anew<Box>(J->nm + 1); Box V;
  for (int i = 0; i < J->nm; i++) { Mesh& m = J->m[i]; const Box b = boxOf(m.pos, m.n); for (int k = 0; k < 3; k++) { m.box[k] = b.a[k]; m.box[k + 3] = b.b[k]; } rb[i] = moved(b, m.M); if ((m.flags & SOLID) && !b.none()) { V.add(rb[i].a[0], rb[i].a[1], rb[i].a[2]); V.add(rb[i].b[0], rb[i].b[1], rb[i].b[2]); } } // (one cut away whole has no box)
  V = V.grown(0.05);
  for (int j = 0; j < J->no; j++) {
    Owner& o = J->o[j]; Region& r = R[j]; r = Region(); Box ib;
    if (o.nrec) { Interior I; memcpy(I.bx, o.bx, sizeof o.bx); I.d = o.rec; I.n = o.nrec; const double* d = o.rec; for (int k = (int)*d++; k > 0; k--) for (int n = (int)*d++; n > 0; n--) { if ((int)d[0] == WELL) sectionRoom((int)d[8]); d += 2 + (int)d[1]; } ib = extent(I); }
    if (ib.none()) { if (!o.seated) continue; r.open = true; for (int k = 0; k < 3; k++) { ib.a[k] = o.seat[k]; ib.b[k] = o.seat[k + 3]; } } // (an open boat's cockpit: lit as it is, only less so)
    r.ib = moved(ib, o.P); r.fine = r.ib.grown(REACH).in(V); if (r.fine.none()) continue; r.on = true; r.coarse = r.fine.grown(FAR).in(V); r.near = r.ib.grown(o.near + 0.05);
    for (int i = 0; i < J->nm; i++) { Mesh& m = J->m[i]; if ((m.flags & SOLID) && rb[i].meets(r.fine)) m.need |= GLOWS; if ((m.flags & LITM) && rb[i].meets(r.near)) { if (!(m.flags & CREW)) m.need |= LIT_IN; else if (m.who == j) m.need |= WORN; } }
  }
}

// ---- the voxels
struct Grid { double o[3], h; int n[3], sx, sxy, size; u8* occ; float* e; // (both with the border; e: the radiance put in each voxel, -1 on the border)
  int at(int x, int y, int z) const { return x + 1 + sx * (y + 1) + sxy * (z + 1); }
  bool in(int x, int y, int z) const { return (u32)x < (u32)n[0] && (u32)y < (u32)n[1] && (u32)z < (u32)n[2]; }
};
static Grid gridOver(const Box& b, double h, bool glow) {
  Grid G; G.h = h; for (int k = 0; k < 3; k++) { G.o[k] = b.a[k]; G.n[k] = (int)__builtin_ceil((b.b[k] - b.a[k]) / h) + 1; }
  G.sx = G.n[0] + 2; G.sxy = G.sx * (G.n[1] + 2); G.size = G.sxy * (G.n[2] + 2); G.occ = azero<u8>(G.size + 16); G.e = glow ? azero<float>(G.size) : 0; return G;
}
HOT static void border(Grid& G, u8 v) {
  const int nx = G.sx, ny = G.n[1] + 2, nz = G.n[2] + 2; auto row = [&](int i, int n, int s) { for (int k = 0; k < n; k++, i += s) { G.occ[i] = v; if (G.e) G.e[i] = -1; } };
  for (int z = 0; z < nz; z++) { if (z == 0 || z == nz - 1) { row(z * G.sxy, G.sxy, 1); continue; } row(z * G.sxy, nx, 1); row(z * G.sxy + (ny - 1) * nx, nx, 1); row(z * G.sxy, ny, nx); row(z * G.sxy + nx - 1, ny, nx); }
}
// what a mesh's picture gives at a place on it (mode: 1 repeats, 2 mirrored, 0 held at its edges; wt's 4: upside down)
static inline double mod2(double x) { return x - __builtin_trunc(x * 0.5) * 2; }
static inline double wrapped(double x, int mode) { return mode == 1 ? x - fl(x) : mode == 2 ? 1 - ab(1 - mod2(mod2(x) + 2)) : lo(1, hi(0, x)); }
static double lumAt(const Mesh& m, double u, double v) {
  const double* t = m.tm; double x = wrapped(t[0] * u + t[2] * v + t[4], m.ws), y = wrapped(t[1] * u + t[3] * v + t[5], m.wt & 3); if (m.wt & 4) y = 1 - y;
  return m.lum[(int)lo(m.th - 1, fl(y * m.th)) * m.tw + (int)lo(m.tw - 1, fl(x * m.tw))];
}
static inline v128_t two(double a, double b) { return wasm_f64x2_make(a, b); }
// a triangle's points S to a side, row by row, S < FEW: how far along its two edges (i / S, j / S), and the same two points at a
// time in single precision, each twice (for the skin's two sides); made as they are first wanted
static const int FEW = 32; struct Spots { double* at; float* two; int n; }; static Spots spots[FEW];
static const Spots& spotsOf(int S) {
  Spots& t = spots[S]; if (t.n) return t; const int n = (S + 1) * (S + 2) / 2; t.at = (double*)halloc(n * 16); t.two = (float*)halloc((n + 1) * 16); int k = 0;
  for (int i = 0; i <= S; i++) for (int j = 0; i + j <= S; j++, k++) { t.at[k * 2] = (double)i / S; t.at[k * 2 + 1] = (double)j / S; float* f = t.two + (k >> 1) * 8 + (k & 1) * 2; f[0] = f[1] = (float)t.at[k * 2]; f[4] = f[5] = (float)t.at[k * 2 + 1]; }
  t.n = n; return t;
}
#ifndef __wasm__ // (what kern/simd.h hasn't)
static inline v128_t wasm_i32x4_trunc_sat_f32x4(v128_t a) { const w_f4 v = (w_f4)a; return wasm_i32x4_make(w_sat(v[0]), w_sat(v[1]), w_sat(v[2]), w_sat(v[3])); }
static inline v128_t wasm_f32x4_convert_i32x4(v128_t a) { return (v128_t)__builtin_convertvector((w_i4)a, w_f4); }
static inline v128_t wasm_f32x4_abs(v128_t a) { return (v128_t)__builtin_elementwise_abs((w_f4)a); }
#endif
// Triangles t0 .. t1 of a mesh marked in the grid: points at most half a voxel apart over each triangle, a third of a voxel
// either side of it (so a ray can't slip between the voxels of a thin skin); lit: its radiance put there too
HOT static void marks(const Grid& G, const Mesh& m, const float* P, bool lit, int from, int to) {
  const u32* ix = m.ix; const double ih = 1 / G.h, ox = G.o[0], oy = G.o[1], oz = G.o[2]; const int nx = G.n[0], ny = G.n[1], nz = G.n[2]; u8* occ = G.occ; float* E = G.e;
  auto one = [&](int v) { if (E && E[v] > 0) occ[v] += occ[v] != 255; else occ[v] = 1; }; // (how many matters only where something glows; elsewhere a plain store: no waiting for the last one to the same voxel)
  const v128_t sx = wasm_i32x4_splat(G.sx), sxy = wasm_i32x4_splat(G.sxy), o1 = wasm_i32x4_splat(1), nx1 = wasm_i32x4_splat(nx), ny1 = wasm_i32x4_splat(ny), nz1 = wasm_i32x4_splat(nz);
  for (int t = from; t < to; t++) {
    const u32 a = ix ? ix[t * 3] : t * 3, b = ix ? ix[t * 3 + 1] : t * 3 + 1, c = ix ? ix[t * 3 + 2] : t * 3 + 2;
    const double ax = (P[a * 3] - ox) * ih, ay = (P[a * 3 + 1] - oy) * ih, az = (P[a * 3 + 2] - oz) * ih, bx = (P[b * 3] - ox) * ih, by = (P[b * 3 + 1] - oy) * ih, bz = (P[b * 3 + 2] - oz) * ih, cx = (P[c * 3] - ox) * ih, cy = (P[c * 3 + 1] - oy) * ih, cz = (P[c * 3 + 2] - oz) * ih;
    const double x0 = lo(lo(ax, bx), cx), x1 = hi(hi(ax, bx), cx), y0 = lo(lo(ay, by), cy), y1 = hi(hi(ay, by), cy), z0 = lo(lo(az, bz), cz), z1 = hi(hi(az, bz), cz);
    if (x1 < -1 || y1 < -1 || z1 < -1 || x0 > nx || y0 > ny || z0 > nz) continue;
    const double ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az, wx = cx - bx, wy = cy - by, wz = cz - bz;
    double fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx; const double f2 = sq(fx * fx + fy * fy + fz * fz), k = 0.33 / (f2 == 0 ? 1 : f2); fx *= k; fy *= k; fz *= k;
    double L = 2 * sq(hi(hi(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz), wx * wx + wy * wy + wz * wz)); if (ab(L - __builtin_rint(L)) < 1e-9) L = 2 * hi(hi(hyp3(ux, uy, uz), hyp3(vx, vy, vz)), hyp3(wx, wy, wz)); // (on the brink of one point more: as Math.hypot rounds it)
    const int S = (int)hi(1, __builtin_ceil(L)); const bool inside = x0 >= 1 && y0 >= 1 && z0 >= 1 && x1 < nx - 1 && y1 < ny - 1 && z1 < nz - 1;
    // the voxels of the point at s, r, one each side of the skin (-1: off the grid)
    auto exact = [&](double s, double r, int& v0, int& v1) { const double px = ax + ux * s + vx * r, py = ay + uy * s + vy * r, pz = az + uz * s + vz * r; const int X = (int)fl(px - fx), Y = (int)fl(py - fy), Z = (int)fl(pz - fz), x = (int)fl(px + fx), y = (int)fl(py + fy), z = (int)fl(pz + fz); v0 = G.in(X, Y, Z) ? G.at(X, Y, Z) : -1; v1 = G.in(x, y, z) ? G.at(x, y, z) : -1; };
    auto alone = [&](double s, double r) { int v0, v1; exact(s, r, v0, v1); if (v0 >= 0) one(v0); if (v1 >= 0) one(v1); };
    // two points at a time, both sides at once, in single precision (s, r: s0 s0 s1 s1, r0 r0 r1 r1). false: one is too near a voxel's face for that to be sure of its side
    const v128_t side = wasm_f32x4_make(-1, 1, -1, 1), half = wasm_f32x4_splat(0.5f), sure = wasm_f32x4_splat(0.5f - 1.0f / 1024); auto all = [](double v) { return wasm_f32x4_splat((float)v); }; auto off = [&](double a, double f) { return wasm_f32x4_add(all(a + 1), wasm_f32x4_mul(all(f), side)); }; // (+ 1: the border's row is 0)
    const v128_t X = off(ax, fx), Y = off(ay, fy), Z = off(az, fz), UX = all(ux), UY = all(uy), UZ = all(uz), VX = all(vx), VY = all(vy), VZ = all(vz);
    const bool fits = lo(lo(x0, y0), z0) > -1000 && hi(hi(x1, y1), z1) < 1000; // (single precision is off by less than 1 / 3000 of a voxel there, `sure` leaves 1 / 1024)
    auto pair = [&](v128_t s, v128_t r) __attribute__((always_inline)) {
      auto put = [&](v128_t a, v128_t u, v128_t v) { return wasm_f32x4_add(wasm_f32x4_add(a, wasm_f32x4_mul(u, s)), wasm_f32x4_mul(v, r)); }; auto edge = [&](v128_t p, v128_t n) { return wasm_f32x4_abs(wasm_f32x4_sub(wasm_f32x4_sub(p, wasm_f32x4_convert_i32x4(n)), half)); }; // (how far from its voxel's middle)
      const v128_t px = put(X, UX, VX), py = put(Y, UY, VY), pz = put(Z, UZ, VZ), A = wasm_i32x4_trunc_sat_f32x4(px), B = wasm_i32x4_trunc_sat_f32x4(py), C = wasm_i32x4_trunc_sat_f32x4(pz);
      if (wasm_v128_any_true(wasm_f32x4_gt(wasm_f32x4_pmax(wasm_f32x4_pmax(edge(px, A), edge(py, B)), edge(pz, C)), sure))) return false;
      const v128_t id = wasm_i32x4_add(A, wasm_i32x4_add(wasm_i32x4_mul(B, sx), wasm_i32x4_mul(C, sxy))); const int v0 = wasm_i32x4_extract_lane(id, 0), v1 = wasm_i32x4_extract_lane(id, 1), v2 = wasm_i32x4_extract_lane(id, 2), v3 = wasm_i32x4_extract_lane(id, 3);
      if (!inside) { const u32 m = wasm_i32x4_bitmask(wasm_v128_or(wasm_v128_or(wasm_v128_or(wasm_i32x4_sub(A, o1), wasm_i32x4_sub(nx1, A)), wasm_v128_or(wasm_i32x4_sub(B, o1), wasm_i32x4_sub(ny1, B))), wasm_v128_or(wasm_i32x4_sub(C, o1), wasm_i32x4_sub(nz1, C)))); // (off the grid)
        if (m) { if (!(m & 1)) one(v0); if (!(m & 2)) one(v1); if (!(m & 4)) one(v2); if (!(m & 8)) one(v3); return true; } }
      one(v0); one(v1); one(v2); one(v3); return true;
    };
    if (!lit && S < FEW && (inside || S < 6)) { // (nearly all: one run over its points, no rows to begin and end)
      const Spots& T = spotsOf(S); const double* q = T.at; int k = 0; for (; k + 1 < T.n; k += 2) if (!pair(wasm_v128_load(T.two + k * 4), wasm_v128_load(T.two + k * 4 + 4))) { alone(q[k * 2], q[k * 2 + 1]); alone(q[k * 2 + 2], q[k * 2 + 3]); } if (k < T.n) alone(q[k * 2], q[k * 2 + 1]);
      continue;
    }
    const double inS = 1.0 / S; const float iS = (float)inS;
    for (int i = 0; i <= S; i++) {
      const double s = (double)i / S; int j = 0, e = S - i;
      if (!inside && S > 4) { // (only the stretch of each row that is near the grid)
        double r0 = 0, r1 = e; auto cut = [&](double q, double v, int n) { v *= inS; if (ab(v) < 1e-9) { if (q < -1 || q > n + 1) r1 = -9; return; } const double k = 1 / v, A = (-1 - q) * k, B = (n + 1 - q) * k; r0 = hi(r0, lo(A, B)); r1 = lo(r1, hi(A, B)); };
        cut(ax + ux * s, vx, nx); cut(ay + uy * s, vy, ny); cut(az + uz * s, vz, nz); if (r1 < r0 - 2) continue; j = (int)hi(0, r0 - 1); e = (int)lo(e, r1 + 2);
      }
      if (!lit) { const v128_t s4 = all(s); for (; j < e; j += 2) { const float r = j * iS, q = r + iS; if (!fits || !pair(s4, wasm_f32x4_make(r, r, q, q))) { alone(s, (double)j / S); alone(s, (double)(j + 1) / S); } } if (j == e) alone(s, (double)j / S); continue; }
      for (; j <= e; j++) {
        const double r = (double)j / S; int v0, v1; exact(s, r, v0, v1);
        double g = m.glow; if (m.lum && m.uv) { const double q = 1 - s - r; const float* U = m.uv; g *= lumAt(m, U[a * 2] * q + U[b * 2] * s + U[c * 2] * r, U[a * 2 + 1] * q + U[b * 2 + 1] * s + U[c * 2 + 1] * r); }
        if (v0 >= 0) { occ[v0] += occ[v0] != 255; E[v0] = (float)(E[v0] + g); } if (v1 >= 0) { occ[v1] += occ[v1] != 255; E[v1] = (float)(E[v1] + g); }
      }
    }
  }
}
static void voxelise(const Grid& G, const Mesh& m, const float* P, bool lit) { const int nt = (m.ix ? m.ni : m.n) / 3; for (int a = 0; a < nt; a += 256) marks(G, m, P, lit, a, nt - a < 256 ? nt : a + 256); }

// ---- the air: rows of bits (the grid's own numbering, border and all)
struct Bits { int w, ny, nz, nr; u64* p; }; // (w: words a row)
static Bits bitsFor(const Grid& G) { Bits B; B.w = (G.sx + 63) >> 6; B.ny = G.n[1] + 2; B.nz = G.n[2] + 2; B.nr = B.ny * B.nz; B.p = azero<u64>(B.nr * B.w + 1); return B; } // (a word over: a look at a row's end reads the next)
static inline bool bit(const Bits& B, int x, int y, int z) { return B.p[(z * B.ny + y) * B.w + (x >> 6)] >> (x & 63) & 1; }
static inline void setBit(Bits& B, int x, int y, int z) { B.p[(z * B.ny + y) * B.w + (x >> 6)] |= 1ull << (x & 63); }
// a row of n bytes as bits, 1 where there's anything (and past its end)
HOT static void packed(const u8* c, int n, u64* out, int w) { for (int k = 0; k < w; k++, n -= 64) { const int m = n < 64 ? n : 64; u64 v = 0; for (int b = 0; b < m; b += 8) { u64 x; __builtin_memcpy(&x, c + k * 64 + b, 8); x = (((x & 0x7f7f7f7f7f7f7f7full) + 0x7f7f7f7f7f7f7f7full) | x) & 0x8080808080808080ull; v |= ((x >> 7) * 0x0102040810204080ull >> 56) << b; } out[k] = m < 64 ? v | ~0ull << m : v; } }
// any of the bits x0 .. x1, y0 .. y1, z0 .. z1 (the grid's numbers without the border, held to it)
HOT static bool anyIn(const Bits& B, const Grid& G, int x0, int x1, int y0, int y1, int z0, int z1) {
  if (x0 < 0) x0 = 0; if (y0 < 0) y0 = 0; if (z0 < 0) z0 = 0; if (x1 >= G.n[0]) x1 = G.n[0] - 1; if (y1 >= G.n[1]) y1 = G.n[1] - 1; if (z1 >= G.n[2]) z1 = G.n[2] - 1; if (x1 < x0) return false;
  const int k = (x0 + 1) >> 6, s = (x0 + 1) & 63; const u64 m = (1ull << (x1 - x0 + 1)) - 1; u64 r = 0;
  for (int z = z0; z <= z1; z++) { const u64* q = B.p + ((z + 1) * B.ny + y0 + 1) * B.w + k; for (int y = y0; y <= y1; y++, q += B.w) r |= q[0] >> s | (s ? q[1] << (64 - s) : 0); if (r & m) return true; }
  return false;
}
// Flood `room` from the bits set in `air` (6-connected): a row at a time, each run of room the new bits touch filled at once
static void flood(const Bits& room, Bits& air) {
  const int w = room.w, nr = room.nr; u64 *pend = air.p, *a = azero<u64>(nr * w + 1); i32* st = anew<i32>(nr); u8* on = azero<u8>(nr); int n = 0; const int nb[4] = { -1, 1, -room.ny, room.ny };
  for (int r = 0; r < nr; r++) { u64 v = 0; for (int k = 0; k < w; k++) v |= pend[r * w + k]; if (v) { st[n++] = r; on[r] = 1; } }
  u64* f = anew<u64>(w); auto row = [&](int r, int) {
    on[r] = 0; u64 *P = pend + r * w, *A = a + r * w; const u64* M = room.p + r * w; u64 c = 0;
    for (int k = 0; k < w; k++) { u64 g = (P[k] | c) & M[k], p = M[k]; P[k] = 0; g |= p & g << 1; p &= p << 1; g |= p & g << 2; p &= p << 2; g |= p & g << 4; p &= p << 4; g |= p & g << 8; p &= p << 8; g |= p & g << 16; p &= p << 16; g |= p & g << 32; f[k] = g; c = g >> 63; }
    c = 0; for (int k = w - 1; k >= 0; k--) { u64 g = f[k] | (c & M[k]), p = M[k]; g |= p & g >> 1; p &= p >> 1; g |= p & g >> 2; p &= p >> 2; g |= p & g >> 4; p &= p >> 4; g |= p & g >> 8; p &= p >> 8; g |= p & g >> 16; p &= p >> 16; g |= p & g >> 32; f[k] = g & ~A[k]; A[k] |= g; c = g << 63; }
    for (int j = 0; j < 4; j++) { const int q = r + nb[j]; if (q < 0 || q >= nr) continue; const u64* Q = room.p + q * w; u64 any = 0; for (int k = 0; k < w; k++) { const u64 v = f[k] & Q[k] & ~a[q * w + k]; pend[q * w + k] |= v; any |= v; } if (any && !on[q]) { on[q] = 1; st[n++] = q; } }
  };
  while (n) hot(row, st[--n], 0);
  air.p = a;
}

// ---- the rays
struct Dir { double d[3], t[3]; int pos[3], f[3], c[3]; }; // (a direction, the way between two voxel faces along it, the step to the next voxel, finely and coarsely)
static Dir* D; static int ND;
static void dirsFor(const Job* J, const Grid& G, const Grid& C) {
  ND = J->nd; D = anew<Dir>(ND); const int g[3] = { 1, G.sx, G.sxy }, c[3] = { 1, C.sx, C.sxy };
  for (int i = 0; i < ND; i++) for (int k = 0; k < 3; k++) { const double d = J->dirs[i * 3 + k]; D[i].d[k] = d; D[i].t[k] = ab(1 / (d == 0 ? 1e-9 : d)); D[i].pos[k] = d > 0; D[i].f[k] = d > 0 ? g[k] : -g[k]; D[i].c[k] = d > 0 ? c[k] : -c[k]; }
}
// Walk from (x, y, z) (voxels) to the first voxel that isn't empty, the border's included; t: how far. What is met in the first
// `skip` voxels doesn't count (the surface's own, when it leaves from just off it), but for the border
static inline int walk(const Grid& G, const Dir& d, const int* s, double x, double y, double z, double skip, double& T) {
  const double fx = fl(x), fy = fl(y), fz = fl(z); T = 0; if (!(fx >= 0 && fy >= 0 && fz >= 0 && fx < G.n[0] && fy < G.n[1] && fz < G.n[2])) return 0; // (0: a corner of the border)
  int i = G.at((int)fx, (int)fy, (int)fz); const double dx = d.t[0], dy = d.t[1], dz = d.t[2]; double tx = (d.pos[0] ? fx + 1 - x : x - fx) * dx, ty = (d.pos[1] ? fy + 1 - y : y - fy) * dy, tz = (d.pos[2] ? fz + 1 - z : z - fz) * dz, t = 0;
  const u8* occ = G.occ; const int sx = s[0], sy = s[1], sz = s[2];
  auto on = [&] { const bool a = tx < ty, X = a & (tx < tz), Y = !a & (ty < tz); t = X ? tx : Y ? ty : tz; i += X ? sx : Y ? sy : sz; tx += X ? dx : 0; ty += Y ? dy : 0; tz += (X | Y) ? 0 : dz; }; // (no branches: which way is next can't be guessed)
  while (t < skip) { if (occ[i] == 255 && G.e[i] < 0) { T = t; return i; } on(); }
  while (!occ[i]) on();
  T = t; return i;
}
struct Rays { Grid G, C; double hk, cx, cy, cz;
  // 1 open, 0 closed; glow: what it gives where it stops on something close
  bool open(const Dir& d, double x, double y, double z, double skip, double& glow) const {
    double t; const int i = walk(G, d, d.f, x, y, z, skip, t); if (G.e[i] >= 0) { glow = (double)G.e[i] / G.occ[i]; return false; }
    t += 1 / hk; glow = 0; double u; const int c = walk(C, d, d.c, (x + d.d[0] * t) * hk + cx, (y + d.d[1] * t) * hk + cy, (z + d.d[2] * t) * hk + cz, 0, u); return C.occ[c] == 255;
  }
};

// ---- a crewed part's surface points
struct Pt { double x, y, z, m[3]; };
struct Out { float *L, *S, *Lm; i32 on, lamps; }; // (a mesh's values, merged over the interiors, the darker, the brighter glow: visibility and glow, front and back; the fit; the lamps)
struct LampAt { double x, y, z, e; };
static inline V3 normalOf(const Mesh& m, int i) { const float* N = m.nrm; if (!N) return { 0, 1, 0 }; const double x = N[i * 3], y = N[i * 3 + 1], z = N[i * 3 + 2], *e = m.nm, X = e[0] * x + e[3] * y + e[6] * z, Y = e[1] * x + e[4] * y + e[7] * z, Z = e[2] * x + e[5] * y + e[8] * z, l = sq(X * X + Y * Y + Z * Z), k = 1 / (l == 0 ? 1 : l); return { X * k, Y * k, Z * k }; }
// lamps that reach a point: which way, and the irradiance face-on
HOT static int lampsAt(const Grid& G, const Owner& o, const Lamp* L, double x, double y, double z, LampAt* out) {
  int n = 0; for (int l = 0; l < o.nlamps; l++) {
    const Lamp& q = L[l]; const double dx = q.p[0] - x, dy = q.p[1] - y, dz = q.p[2] - z, dd = sq(dx * dx + dy * dy + dz * dz), dv = dd == 0 ? 1 : dd, lx = dx / dv, ly = dy / dv, lz = dz / dv, f = q.aimed ? step01(q.c0, q.c1, -(lx * q.d[0] + ly * q.d[1] + lz * q.d[2])) : 1;
    if (f <= 0) continue; const int st = (int)__builtin_ceil(dd * 2); bool clear = true; // (a clear line to it: a look every half voxel, the ends' own voxels skipped)
    for (int i = 3; i < st - 3; i++) { const double t = (double)i / st; const int X = (int)fl(x + dx * t), Y = (int)fl(y + dy * t), Z = (int)fl(z + dz * t); if (G.in(X, Y, Z) && G.occ[G.at(X, Y, Z)]) { clear = false; break; } }
    if (!clear) continue; const double dm = dv * G.h; out[n++] = { lx, ly, lz, (q.k * f) / (dm * dm + q.r2) };
  }
  return n;
}
static inline u16 to16(double v) { return (u16)(u32)((v >= 1 ? 1 : v) * 65535 + 0.5); }
// the fit turned into the mesh's own frame (rotation only, its length kept): the shader turns the sun into it
static inline void fitTo(const double* e, const float* F, i8* S) {
  const double bx = F[1], by = F[2], bz = F[3]; const d2 xy = at2(e) * bx + at2(e + 4) * by + at2(e + 8) * bz; const double z = e[2] * bx + e[6] * by + e[10] * bz, l1 = xy[0] * xy[0] + xy[1] * xy[1] + z * z, k = l1 == 0 ? 0 : sq((bx * bx + by * by + bz * bz) / l1);
  const d2 top = { 127, 127 }, half = { 0.5, 0.5 }; auto to8 = [&](d2 v) { return __builtin_wasm_pmax_f64x2(-top, __builtin_wasm_pmin_f64x2(top, __builtin_wasm_floor_f64x2(v * 127.0 + half))); }; // (Math.round)
  const d2 a = to8(d2{ (double)F[0], xy[0] * k / 2 }), b = to8(d2{ xy[1] * k / 2, z * k / 2 }); S[0] = (i8)(int)a[0]; S[1] = (i8)(int)a[1]; S[2] = (i8)(int)b[0]; S[3] = (i8)(int)b[1];
}

static void bakeOne(Job* J, int who, const float* const* P, Out* out) {
  Owner& o = J->o[who]; const Region& r = R[who]; const bool open = r.open; if (!r.on) return;
  // 1. voxels: the interior's surroundings finely; the vehicle further out coarsely, so rays that leave the surroundings (aft
  // down a fuselage) are still stopped
  const double h = hi(MIN_H, cbrt1(r.fine.vol() / MAX_VOX)); Rays Y; Y.G = gridOver(r.fine, h, true); Y.C = gridOver(r.coarse, hi(0.15, cbrt1(r.coarse.vol() / 6e5)), false); Grid &G = Y.G, &C = Y.C;
  const int nx = G.n[0], ny = G.n[1], nz = G.n[2];
  for (int i = 0; i < J->nm; i++) { const Mesh& m = J->m[i]; if ((m.flags & SOLID) && m.glow > 0 && rb[i].meets(r.fine)) voxelise(G, m, P[i], true); } // (what glows first: the voxels where the rest are counted)
  for (int i = 0; i < J->nm; i++) { const Mesh& m = J->m[i]; if (!(m.flags & SOLID)) continue;
    if (!(m.glow > 0) && rb[i].meets(r.fine)) voxelise(G, m, P[i], false);
    if (!(m.flags & NEARM) && rb[i].meets(r.coarse)) voxelise(C, m, P[i], false);
  }
  Grid glass = G; glass.occ = azero<u8>(G.size + 16); glass.e = 0; for (int i = 0; i < J->nm; i++) if ((J->m[i].flags & CLEAR) && rb[i].meets(r.fine)) voxelise(glass, J->m[i], P[i], false);
  border(G, 255); border(C, 255); // (255 coarsely is only ever the border: how a ray knows it got out)
  // 2. the cabin's air: the empty voxels joined to the crew's places, not through glass (flooded out from the seats). It
  // fills the region unless it leaks out of it (an open cockpit: its air is the sky), then only near the interior. And the
  // air outside, flooded in from the region's faces: a surface facing that is the outside, whatever is near.
  Bits space = bitsFor(G), air, outside; outside.p = 0; bool leak = true; const int gw = space.w;
  { u64* c = anew<u64>(gw); for (int q = 0; q < space.nr; q++) { u64* v = space.p + q * gw; packed(G.occ + q * G.sx, G.sx, v, gw); packed(glass.occ + q * G.sx, G.sx, c, gw); for (int k = 0; k < gw; k++) v[k] = ~(v[k] | c[k]); } }
  auto held = [&](const int* a, const int* b) { Bits B = space; B.p = azero<u64>(B.nr * gw + 1); for (int z = a[2]; z <= b[2]; z++) for (int y = a[1]; y <= b[1]; y++) for (int k = 0; k < gw; k++) { const int x0 = hi(a[0] + 1 - k * 64, 0), x1 = lo(b[0] + 1 - k * 64, 63); if (x0 > x1) continue; const int q = ((z + 1) * B.ny + y + 1) * gw + k; B.p[q] = space.p[q] & (~0ull << x0) & (~0ull >> (63 - x1)); } return B; }; // (the empty voxels a .. b)
  const Box B = r.ib.grown(o.near);
  if (open) { int a[3], b[3]; for (int k = 0; k < 3; k++) { a[k] = G.n[k]; b[k] = -1; for (int i = 0; i < G.n[k]; i++) { const double c = G.o[k] + (i + 0.5) * h; if (c >= B.a[k] && c <= B.b[k]) { if (i < a[k]) a[k] = i; b[k] = i; } } } air = held(a, b); }
  else {
    Vec<i32> seed; // (where the crew sit, each moved to the nearest empty voxel)
    for (int i = 0; i < (o.nseeds ? o.nseeds : 1); i++) { const double* s = o.seeds + i * 3; int p[3]; for (int k = 0; k < 3; k++) p[k] = (int)fl(((o.nseeds ? s[k] : (r.ib.a[k] + r.ib.b[k]) * 0.5) - G.o[k]) / h);
      [&] { for (int q = 0; q < 6; q++) for (int x = p[0] - q; x <= p[0] + q; x++) for (int y = p[1] - q; y <= p[1] + q; y++) for (int z = p[2] - q; z <= p[2] + q; z++) if (G.in(x, y, z) && !G.occ[G.at(x, y, z)]) { seed.push(x); seed.push(y); seed.push(z); return; } }(); }
    auto fill = [&](const Box& in) { int a[3], b[3]; for (int k = 0; k < 3; k++) { a[k] = (int)hi(0, fl((in.a[k] - G.o[k]) / h)); b[k] = (int)lo(G.n[k] - 1, fl((in.b[k] - G.o[k]) / h)); for (int i = k; i < seed.n; i += 3) { if (seed[i] < a[k]) a[k] = seed[i]; if (seed[i] > b[k]) b[k] = seed[i]; } }
      Bits room = held(a, b), A = space; A.p = azero<u64>(A.nr * gw + 1); for (int i = 0; i < seed.n; i += 3) { setBit(A, seed[i] + 1, seed[i + 1] + 1, seed[i + 2] + 1); setBit(room, seed[i] + 1, seed[i + 1] + 1, seed[i + 2] + 1); } flood(room, A); return A; };
    auto leaks = [&](const Bits& A) { if (anyIn(A, G, 0, 0, 0, ny - 1, 0, nz - 1) || anyIn(A, G, nx - 1, nx - 1, 0, ny - 1, 0, nz - 1)) return true; auto row = [&](int y, int z) { const u64* q = A.p + ((z + 1) * A.ny + y + 1) * gw; for (int k = 0; k < gw; k++) if (q[k]) return true; return false; }; for (int z = 0; z < nz; z++) if (row(0, z) || row(ny - 1, z)) return true; for (int y = 0; y < ny; y++) if (row(y, 0) || row(y, nz - 1)) return true; return false; };
    air = fill(r.fine); leak = leaks(air); if (leak) { air = fill(B); leak = leaks(air); } // (held near the interior it seldom reaches the region's faces: the outside then counts as for a closed cabin)
    if (!leak) { outside = space; outside.p = azero<u64>(space.nr * gw + 1); for (int z = 1; z <= nz; z++) for (int y = 1; y <= ny; y++) { const int q = (z * space.ny + y) * gw; if (y == 1 || y == ny || z == 1 || z == nz) memcpy(outside.p + q, space.p + q, gw * 8); else { if (bit(space, 1, y, z)) setBit(outside, 1, y, z); if (bit(space, nx, y, z)) setBit(outside, nx, y, z); } } flood(space, outside); }
  }
  // 3. the interior's surface points: per vertex and face side, deduplicated per 3-voxel cell and normal direction
  Vec<Pt> sp; IMap cells, doubt; cells.init(8192); struct Take { int m; i32* sid; }; Vec<Take> recv; const double c13 = CELL;
  auto pointOf = [&](const Mesh& m, const float* p, int i, double sg, Pt& q) { q.x = (p[i * 3] - G.o[0]) / h; q.y = (p[i * 3 + 1] - G.o[1]) / h; q.z = (p[i * 3 + 2] - G.o[2]) / h; const V3 n = normalOf(m, i); q.m[0] = (float)n.x * sg; q.m[1] = (float)n.y * sg; q.m[2] = (float)n.z * sg;
    return (((i64)fl(q.x * c13) * 2048 + (i64)fl(q.y * c13)) * 2048 + (i64)fl(q.z * c13)) * 128 + ((i64)jround(q.m[0] * 2) + 2) * 25 + ((i64)jround(q.m[1] * 2) + 2) * 5 + ((i64)jround(q.m[2] * 2) + 2); };
  auto near = [&](const Bits& A, const Pt& q, double k, int s) { const int x = (int)fl(q.x + q.m[0] * k), y = (int)fl(q.y + q.m[1] * k), z = (int)fl(q.z + q.m[2] * k); return anyIn(A, G, x - s, x + s, y - s, y + s, z - s, z + s); };
  // does it face the cabin's air: just off it, or a little further out with some slack sideways (a corner of a box among other
  // furniture), or any air within 4 voxels. -2: it faces the outside; -1: neither
  auto kindOf = [&](const Pt& q) { if (outside.p && (near(outside, q, 1.2, 0) || near(outside, q, 2, 0))) return -2; return near(air, q, 1.2, 0) || near(air, q, 2, 1) || near(air, q, 3, 1) || near(air, q, 4.5, 1) || near(air, q, 0, 4) ? 0 : -1; };
  for (int i = 0; i < J->nm; i++) {
    const Mesh& m = J->m[i]; if (!(m.need & LIT_IN) || !rb[i].meets(r.near)) continue; const int n = m.n, k0 = m.flags & BACK ? 1 : 0, k1 = m.flags & (BACK | DOUBLE) ? 2 : 1; const float* p = P[i];
    // (sid per vertex and side: a sample, or -1 not the cabin's, -2 faces the outside, -3 out of reach)
    i32* sid = anew<i32>(n * 2); for (int q = 0; q < n * 2; q++) sid[q] = -3; bool any = false;
    runs(n, 512, [&](int v0, int v1) { for (int v = v0; v < v1; v++) { if (!r.near.has(p[v * 3], p[v * 3 + 1], p[v * 3 + 2])) continue;
      for (int k = k0; k < k1; k++) { Pt q; const i64 key = pointOf(m, p, v, k ? -1 : 1, q); int s = cells.get(key); if (s < 0) { s = kindOf(q); if (!s) { s = sp.n; sp.push(q); } cells.set(key, s + 3); } else s -= 3; sid[v * 2 + k] = s; if (s >= 0) any = true; } } });
    if (!any) continue;
    // a vertex in doubt that shares a triangle with the cabin's is the cabin's too (a big panel's corner tucked into the skin
    // would otherwise light the whole triangle as if it were outside): marked by the first pass's only, no chains
    const int nt = (m.ix ? m.ni : n) / 3; auto corner = [&](int c) { return m.ix ? m.ix[c] : (u32)c; }; i32* s0 = anew<i32>(n * 2); memcpy(s0, sid, n * 8);
    runs(nt, 512, [&](int t0, int t1) { for (int t = t0; t < t1; t++) { const u32 c[3] = { corner(t * 3), corner(t * 3 + 1), corner(t * 3 + 2) };
      for (int k = k0; k < k1; k++) { if (s0[c[0] * 2 + k] < 0 && s0[c[1] * 2 + k] < 0 && s0[c[2] * 2 + k] < 0) continue; for (int e = 0; e < 3; e++) { i32& s = sid[c[e] * 2 + k]; if (s != -1) continue; Pt q; const i64 key = pointOf(m, p, c[e], k ? -1 : 1, q); int d = doubt.get(key); if (d < 0) { d = sp.n; sp.push(q); doubt.set(key, d); } s = d; } } } });
    recv.push({ i, sid });
  }
  // 4. from each a fixed set of rays, marched through the fine grid, then on through the coarse one
  const int NS = sp.n; const double KD = 3.0 / J->nd; Y.hk = h / C.h; Y.cx = (G.o[0] - C.o[0]) / C.h; Y.cy = (G.o[1] - C.o[1]) / C.h; Y.cz = (G.o[2] - C.o[2]) / C.h; dirsFor(J, G, C);
  float *vis = anew<float>(NS + 1), *glow = anew<float>(NS + 1), *fit = anew<float>(NS * 4 + 4); double avg = 0;
  runs(NS, 1, [&](int s, int) {
    const Pt& q = sp[s]; const double ox = q.x + q.m[0] * 0.8, oy = q.y + q.m[1] * 0.8, oz = q.z + q.m[2] * 0.8; double wsum = 0, wv = 0, wg = 0, va = 0, f[3] = {0, 0, 0}, b[3] = {0, 0, 0}; int front = 0; // (just off the surface, and its own voxels round there skipped)
    for (int k = 0; k < ND; k++) { const Dir& d = D[k]; const double c = d.d[0] * q.m[0] + d.d[1] * q.m[1] + d.d[2] * q.m[2]; if (c <= 0.05) { for (int e = 0; e < 3; e++) b[e] += d.d[e]; continue; }
      double g; wsum += c; front++; if (Y.open(d, ox, oy, oz, 1.2, g)) { wv += c; va++; for (int e = 0; e < 3; e++) f[e] += d.d[e]; } else wg += c * g; }
    vis[s] = (float)(wsum ? wv / wsum : 1); glow[s] = (float)(wsum ? wg / wsum : 0); avg += vis[s];
    const double mean = front ? va / front : 1; fit[s * 4] = (float)mean; for (int e = 0; e < 3; e++) fit[s * 4 + 1 + e] = (float)(KD * (f[e] + mean * b[e])); // (which directions are open, as a + b.d over the whole sphere: the back half taken as the front's mean)
  });
  avg = NS ? avg / NS : 0;
  // the deck's own lamps (lit at night): their irradiance at each sample, shadowed through the fine voxels, and a share of
  // their mean everywhere for the light they bounce round the deck
  const bool lamps = o.nlamps > 0; float* lampE = 0; double fill = 0; Lamp* LM = anew<Lamp>(o.nlamps + 1); LampAt* la = anew<LampAt>(o.nlamps + 1); for (int l = 0; l < o.nlamps; l++) { LM[l] = o.lamps[l]; for (int k = 0; k < 3; k++) LM[l].p[k] = (LM[l].p[k] - G.o[k]) / h; }
  if (lamps) { lampE = anew<float>(NS + 1); for (int s = 0; s < NS; s++) { const Pt& q = sp[s]; const int n = lampsAt(G, o, LM, q.x + q.m[0] * 0.8, q.y + q.m[1] * 0.8, q.z + q.m[2] * 0.8, la); double E = 0; for (int j = 0; j < n; j++) E += hi(0, la[j].x * q.m[0] + la[j].y * q.m[1] + la[j].z * q.m[2]) * la[j].e; lampE[s] = (float)E; fill += E; }
    fill = NS ? (LAMP_FILL * fill) / NS : 0; for (int s = 0; s < NS; s++) lampE[s] = (float)(lampE[s] + fill); }
  // a little light back off the interior's own surfaces, in proportion to how open it is
  const double bounce = lo(0.3, BOUNCE_MIN * (o.deep && !open ? DEEP : 1) + BOUNCE * avg); auto lift = [&](double v) { return open ? 1 - OPEN_K * (1 - v) * (1 - bounce) : v + (1 - v) * bounce; };
  for (int s = 0; s < NS; s++) vis[s] = (float)lift(vis[s]);
  // the crew: a probe at each bone (where it is now), all round; each vertex takes its bones' probes, seen along its normal
  double* probe = anew<double>(J->nbones * 6 + 6); u8* probed = azero<u8>(J->nbones + 1); LampAt* bl = anew<LampAt>(J->nbones * o.nlamps + 1); i32* nbl = azero<i32>(J->nbones + 1); o.probes = 0;
  for (int i = 0; i < J->nm; i++) {
    Mesh& m = J->m[i]; if (!(m.need & WORN) || m.who != who) continue;
    for (int j = 0; j < m.nb; j++) { const int b = m.bones[j]; if (probed[b]) continue; probed[b] = 1; o.probes++; const double* p = J->bones + b * 3; double x = (p[0] - G.o[0]) / h, y = (p[1] - G.o[1]) / h, z = (p[2] - G.o[2]) / h;
      if (lamps) nbl[b] = lampsAt(G, o, LM, x, y, z, bl + b * o.nlamps);
      { const int X = (int)fl(x), Q = (int)fl(y), Z = (int)fl(z); if (G.in(X, Q, Z) && G.occ[G.at(X, Q, Z)]) for (int e = 1; e < 5; e++) if (!G.in(X, Q + e, Z) || !G.occ[G.at(X, Q + e, Z)]) { y += e; break; } } // (a hip in the cushion: from just over it; one outside the voxels is in none)
      double va = 0, f[3] = {0, 0, 0}, gl = 0; for (int k = 0; k < ND; k++) { double g; if (Y.open(D[k], x, y, z, 0, g)) { va++; for (int e = 0; e < 3; e++) f[e] += D[k].d[e]; } else gl += g; }
      double* q = probe + b * 6; q[0] = va / ND; q[1] = KD * f[0]; q[2] = KD * f[1]; q[3] = KD * f[2]; q[4] = gl / ND; q[5] = 0; }
    runs(m.n, 512, [&](int v0, int v1) { for (int v = v0; v < v1; v++) {
      d2 A = { 0, 0 }, B2 = { 0, 0 }, C2 = { 0, 0 }; const u16* si = m.si + v * 4; const float* sw = m.sw + v * 4;
      for (int j = 0; j < 4; j++) { const double w = sw[j]; if (w == 0 || si[j] >= m.nb) continue; const double* q = probe + m.bones[si[j]] * 6; const d2 W = { w, w }; A += W * at2(q); B2 += W * at2(q + 2); C2 += W * at2(q + 4); }
      const V3 nv = normalOf(m, v); // (the rest pose's normal: near enough for light this soft)
      const float F[4] = { (float)A[0], (float)A[1], (float)B2[0], (float)B2[1] };
      const float see = (float)lift((float)lo(1, hi(0, A[0] + (2.0 / 3) * (A[1] * nv.x + B2[0] * nv.y + B2[1] * nv.z)))); // (V(d) = a + b.d, averaged over the normal's hemisphere)
      u16* L = m.L + v * 4; L[0] = L[2] = to16(see); L[1] = L[3] = to16((float)C2[0] * 0.25); fitTo(m.inv, F, m.S + v * 4);
      if (lamps) { double E = fill; for (int j = 0; j < 4; j++) { const double w = sw[j]; if (w == 0 || si[j] >= m.nb) continue; const int b = m.bones[si[j]]; const LampAt* q = bl + b * o.nlamps; for (int e = 0; e < nbl[b]; e++) E += w * hi(0, q[e].x * nv.x + q[e].y * nv.y + q[e].z * nv.z) * q[e].e; } m.Lm[v * 2] = m.Lm[v * 2 + 1] = to16((float)E / J->lampMax); }
    } });
    out[i].on = 1; out[i].lamps = lamps;
  }
  for (int e = 0; e < recv.n; e++) {
    const int i = recv[e].m, n = J->m[i].n, main = J->m[i].flags & BACK ? 1 : 0; const i32* sid = recv[e].sid; Out& q = out[i];
    if (!q.on) { q.on = 1; for (int v = 0; v < n; v++) { q.L[v * 4] = q.L[v * 4 + 2] = 1; q.S[v * 4] = 1; } } if (lamps) q.lamps = 1;
    runs(n, 512, [&](int v0, int v1) { for (int v = v0; v < v1; v++) for (int k = 0; k < 2; k++) { const int s = sid[v * 2 + k]; if (s < 0) continue; float* L = q.L + v * 4 + k * 2; if (vis[s] < L[0]) L[0] = vis[s]; if (glow[s] > L[1]) L[1] = glow[s];
      if (lamps && lampE[s] > q.Lm[v * 2 + k]) q.Lm[v * 2 + k] = lampE[s]; if (k == main) for (int e = 0; e < 4; e++) q.S[v * 4 + e] = fit[s * 4 + e]; } });
  }
  o.samples = NS; o.h = h; o.avg = avg; o.leak = leak; o.state = open ? 2 : 1;
}
EX(bake) void bake(Job* J) {
  const int nm = J->nm; const float** P = azero<const float*>(nm + 1); Out* out = azero<Out>(nm + 1);
  for (int i = 0; i < nm; i++) { // (every mesh that has a say, in the vehicle's space; room for the answers)
    Mesh& m = J->m[i]; bool say = m.need & LIT_IN; for (int j = 0; j < J->no && !say; j++) say = R[j].on && (((m.flags & SOLID) && rb[i].meets(R[j].coarse)) || ((m.flags & CLEAR) && rb[i].meets(R[j].fine)));
    if (say) { float* p = anew<float>(m.n * 3); P[i] = p; runs(m.n, 1024, [&m, p](int v0, int v1) { for (int v = v0; v < v1; v++) { const V3 q = put(m.M, m.pos[v * 3], m.pos[v * 3 + 1], m.pos[v * 3 + 2]); p[v * 3] = (float)q.x; p[v * 3 + 1] = (float)q.y; p[v * 3 + 2] = (float)q.z; } }); }
    if (m.need & LIT_IN) { out[i].L = azero<float>(m.n * 4); out[i].S = azero<float>(m.n * 4); out[i].Lm = azero<float>(m.n * 2); }
    if (m.need & (LIT_IN | WORN)) { m.L = anew<u16>(m.n * 4); m.S = anew<i8>(m.n * 4); m.Lm = anew<u16>(m.n * 2); }
  }
  for (int j = 0; j < J->no; j++) { Slab* s = aCur; const uptr at = aAt, end = aEnd; bakeOne(J, j, P, out); aCur = s; aAt = at; aEnd = end; } // (one's voxels where the last one's were)
  for (int i = 0; i < nm; i++) {
    Mesh& m = J->m[i]; const Out& q = out[i]; if (!q.on) { m.L = 0; continue; } if (!q.lamps) m.Lm = 0; if (!q.L) continue; const int only = m.flags & DOUBLE ? -1 : m.flags & BACK ? 1 : 0;
    runs(m.n, 512, [&](int v0, int v1) { for (int v = v0; v < v1; v++) { for (int k = 0; k < 2; k++) { const int kk = only >= 0 ? only : k; const float* L = q.L + v * 4 + kk * 2; m.L[v * 4 + k * 2] = to16(L[0]); m.L[v * 4 + k * 2 + 1] = to16(L[1] * 0.25); if (q.lamps) m.Lm[v * 2 + k] = to16(q.Lm[v * 2 + kk] / J->lampMax); } fitTo(m.inv, q.S + v * 4, m.S + v * 4); } });
  }
}
