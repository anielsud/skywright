// Squares of the new ground (squares.h) that hold nothing but a place's natural ground: not stored, made here, by a stream worker, of the place's own heights, which the game has anyway.
//   recipe   what a worker is sent instead of a square's file (src/squares.js recipe): the grid of natural heights over the square and a little round it (fieldK.js: the airport and pads levelled,
//            nothing within a hand of the water), what is beside each of its sides, and the old terrain's heights along those that no square is beside. A stored square of such a place
//            has one too, before its file: for its normals along its border
//   border   the points of a side, worked out from what both squares beside it know alike, so that they are the same in both, to the cm, and in each one's near and far make:
//              beside a stored square   where the grid's lines cross the border, all of them: the stored one's border was made so when it was baked (tools/bake/layout_squares.cpp)
//              between two made ones    of those the ones it takes to stay within NEAR_CM
//              beside no square         the old terrain's heights as they are here now (they are not the same at each quality)
//   make     the border's points joined (Delaunay), then the grid's point farthest off the triangle it is over put in, till none is over FAR_CM off, nor any edge where it crosses a line of the grid: the far make; and on, to NEAR_CM: the
//            near one. So the far make's points are the near one's too, and a near square's worker finds the very far make that is in, without being sent it
//   creases  a cell of the grid is two triangles, split along one diagonal or the other, which on a cliff are metres apart. The place's baked ground had each split some way, no rule to it: where it matters
//            the index says which (squares_index.mjs x), and the middle of such a cell, on that diagonal, is a point the triangles must be as near to as to the grid's own
//   heights  whole cm; along borders even ones, so that a square whose heights are told in steps of 2 cm (Head::up: over 655 m from its lowest point to its highest) fits one that isn't
//   normals  of the heights round a point, not of the triangles: the same on both sides of a border, and near and far
#pragma once
#include "squares.h"
namespace bare {
using namespace squares;
static const u32 MARK_R = 0x45524142; static const double NEAR_CM = 5, FAR_CM = 40; static const int TOLD = 101, CLOSE = 60; // (TOLD: heights along a side beside no square, 4 m apart; CLOSE: a grid point this near a border, or a crossing this near a corner, is left out, cm)
enum { OPEN = 1, TIP = 16, FULL = 256 }; // (a side: << x low, x high, z low, z high; a corner: << low low, high low, low high, high high. OPEN: no square beside it; TIP: one of the four round it is none; FULL: a stored one is beside it, or it is one)
struct Crease { u16 i, j; float y; }; // (a cell of this piece of the grid, by its first point; the height of its middle, m)
struct Recipe { u32 mark, bytes; i32 a, c, what, i0, j0, ni, nj, nx; double x0, z0, sp, spare[2]; float tip[4]; float side[4][TOLD]; float h[1]; const Crease* creases() const { return (const Crease*)(h + ni * nj); } }; // (x0, z0, sp: the whole grid's first point and step, m; i0, j0, ni, nj: this piece of it; h: rows of z; then the creases, nx of them)
static const u32 HEAD_R = __builtin_offsetof(Recipe, h);
static bool whole(const Recipe& R, u32 n) { return n >= HEAD_R && R.mark == MARK_R && R.ni > 4 && R.nj > 4 && R.ni < 2048 && R.nj < 2048 && R.nx >= 0 && R.nx < 1 << 20 && R.bytes == HEAD_R + (u32)R.ni * R.nj * 4 + (u32)R.nx * 8 && R.bytes <= n && R.sp > 0; }
// the natural height (m) at a point (cm, of the world): from the whole grid's numbers, so that whoever has the points round it gets the same
static double heightAt(const Recipe& R, double X, double Z) {
  const double fx = (X * .01 - R.x0) / R.sp, fz = (Z * .01 - R.z0) / R.sp, i = fl(fx), j = fl(fz), u = fx - i, v = fz - j; const int p = (int)clampd(i - R.i0, 0, R.ni - 2), q = (int)clampd(j - R.j0, 0, R.nj - 2); const float* h = R.h + q * R.ni + p;
  return (h[0] * (1 - u) + h[1] * u) * (1 - v) + (h[R.ni] * (1 - u) + h[R.ni + 1] * u) * v;
}
static inline i32 even(double m) { return 2 * (i32)jround(m * 50); }
struct At { i32 t, y; }; // (along a side, cm in the square; its height)
// no more of a line's points than it takes to stay within cm of it: the ends stay
static int thin(At* p, int n, double cm) {
  if (n < 3) return n; u8* keep = azero<u8>(n); struct S { int i, j; }; Vec<S> L; L.push({0, n - 1}); keep[0] = keep[n - 1] = 1;
  while (L.n) { const S s = L.p[--L.n]; double d = cm; int at = -1; for (int k = s.i + 1; k < s.j; k++) { const double f = (double)(p[k].t - p[s.i].t) / (p[s.j].t - p[s.i].t), e = ab(p[k].y - (p[s.i].y + (double)(p[s.j].y - p[s.i].y) * f)); if (e > d) { d = e; at = k; } } if (at < 0) continue; keep[at] = 1; L.push({s.i, at}); L.push({at, s.j}); }
  int m = 0; for (int k = 0; k < n; k++) if (keep[k]) p[m++] = p[k]; return m;
}
static i32 tipOf(const Recipe& R, int k) { return even(R.what & TIP << k ? R.tip[k] : heightAt(R, (R.a + (k & 1)) * (double)SIDE_CM, (R.c + (k >> 1)) * (double)SIDE_CM)); }
// a side's points, both corners among them, in the order of t. o: room for borderMost
static int borderMost(const Recipe& R) { const int m = R.ni > R.nj ? R.ni : R.nj; return (m > TOLD ? m : TOLD) + 2; }
static int border(const Recipe& R, int e, At* o) {
  const bool ax = e < 2; const double line = ((ax ? R.a : R.c) + (e & 1)) * (double)SIDE_CM, from = (ax ? R.c : R.a) * (double)SIDE_CM; int n = 0; const int k0 = ax ? e : (e & 1) * 2, k1 = ax ? e + 2 : (e & 1) * 2 + 1; o[n++] = {0, tipOf(R, k0)};
  if (R.what & OPEN << e) for (int k = 1; k < TOLD - 1; k++) o[n++] = {k * (SIDE_CM / (TOLD - 1)), even(R.side[e][k])};
  else { const double z0 = ax ? R.z0 : R.x0; const int j0 = ax ? R.j0 : R.i0, nj = ax ? R.nj : R.ni; for (int j = j0; j < j0 + nj; j++) { const double w = jround((z0 + j * R.sp) * 100), t = w - from; if (t < CLOSE || t > SIDE_CM - CLOSE) continue; o[n++] = {(i32)t, even(ax ? heightAt(R, line, w) : heightAt(R, w, line))}; } }
  o[n++] = {SIDE_CM, tipOf(R, k1)}; return R.what & FULL << e ? n : thin(o, n, NEAR_CM);
}
static void normalAt(const Recipe& R, double x, double z, i8* o) {
  const double X = R.a * (double)SIDE_CM + x, Z = R.c * (double)SIDE_CM + z, s = R.sp * 100, nx = heightAt(R, X - s, Z) - heightAt(R, X + s, Z), nz = heightAt(R, X, Z - s) - heightAt(R, X, Z + s), ny = 2 * R.sp, l = 127 / hyp3(nx, ny, nz); o[0] = (i8)jround(nx * l); o[1] = (i8)jround(ny * l); o[2] = (i8)jround(nz * l);
}
// a block's bare ground given those normals: all of it, or what lies on the border
static void normals(const Recipe& R, Head& h, bool all) {
  const V* v = (const V*)((const u8*)&h + h.pos); i8* N = (i8*)&h + h.nrm; for (int k = 0; k < h.nv; k++) if (N[k * 4 + 3] == GROUND && (all || v[k].x == 0 || v[k].x == SIDE_CM || v[k].z == 0 || v[k].z == SIDE_CM)) normalAt(R, v[k].x, v[k].z, N + k * 4);
}

// ---- the triangles: every point in cm of the square, its height too (a whole number); n: who is beside the edge from v[k] to v[k + 1], -1 nobody
struct Pt { i32 x, z; double y; }; struct Tr { i32 v[3], n[3]; };
static inline i64 side(const Pt& a, const Pt& b, const Pt& c) { return (i64)(b.z - a.z) * (c.x - a.x) - (i64)(b.x - a.x) * (c.z - a.z); } // (> 0: a, b, c go round as a face up does)
struct Tin {
  Vec<Pt> p; Vec<Tr> t; Vec<i32> todo; Vec<u8> wait; Vec<i32> flips; // (todo: triangles not looked at since they changed, first come first)
  void look(i32 k) { while (wait.n < t.n) wait.push(0); if (!wait.p[k]) { wait.p[k] = 1; todo.push(k); } }
  i32 add(const Tr& T) { t.push(T); look(t.n - 1); return t.n - 1; }
  void set(i32 k, const Tr& T) { t.p[k] = T; look(k); }
  void told(i32 k, i32 was, i32 now) { if (k < 0) return; for (int e = 0; e < 3; e++) if (t.p[k].n[e] == was) { t.p[k].n[e] = now; return; } }
  // is d inside the circle round a, b, c (which go round as a face up does)? In steps of 2 cm: whole numbers that fit
  static bool within(const Pt& a, const Pt& b, const Pt& c, const Pt& d) {
    const i64 dx = d.x >> 1, dz = d.z >> 1, ax = (a.x >> 1) - dx, az = (a.z >> 1) - dz, bx = (b.x >> 1) - dx, bz = (b.z >> 1) - dz, cx = (c.x >> 1) - dx, cz = (c.z >> 1) - dz, A = ax * ax + az * az, B = bx * bx + bz * bz, C = cx * cx + cz * cz;
    return (az * bx - ax * bz) * C + (bz * cx - bx * cz) * A + (cz * ax - cx * az) * B > 0;
  }
  // the edges opposite a new point turned while they should be
  void settle(i32 q) {
    while (flips.n) { const i32 k = flips.p[--flips.n]; Tr T = t.p[k]; int e = 0; while (e < 3 && T.v[(e + 2) % 3] != q) e++; if (e == 3) continue; const i32 o = T.n[e]; if (o < 0) continue; const Tr O = t.p[o]; int f = 0; while (f < 3 && O.n[f] != k) f++; if (f == 3) continue;
      const i32 a = T.v[e], b = T.v[(e + 1) % 3], d = O.v[(f + 2) % 3]; if (!within(p.p[a], p.p[b], p.p[q], p.p[d]) || side(p.p[q], p.p[a], p.p[d]) <= 0 || side(p.p[q], p.p[d], p.p[b]) <= 0) continue;
      const i32 nqa = T.n[(e + 2) % 3], nbq = T.n[(e + 1) % 3], nad = O.n[(f + 1) % 3], ndb = O.n[(f + 2) % 3]; set(k, {{q, a, d}, {nqa, nad, o}}); set(o, {{q, d, b}, {k, ndb, nbq}}); told(nad, o, k); told(nbq, k, o); flips.push(k); flips.push(o); }
  }
  // a point put in triangle k, or on one of its edges
  void put(i32 k, const Pt& P) {
    const i32 q = p.n; p.push(P); const Tr T = t.p[k]; for (int e = 0; e < 3; e++) if (side(p.p[T.v[e]], p.p[T.v[(e + 1) % 3]], P) == 0) {
      const i32 a = T.v[e], b = T.v[(e + 1) % 3], c = T.v[(e + 2) % 3], nbc = T.n[(e + 1) % 3], nca = T.n[(e + 2) % 3], o = T.n[e]; const i32 k2 = add({{q, b, c}, {-1, nbc, k}}); set(k, {{a, q, c}, {-1, k2, nca}}); told(nbc, k, k2); flips.push(k); flips.push(k2);
      if (o >= 0) { const Tr O = t.p[o]; int f = 0; while (O.n[f] != k) f++; const i32 d = O.v[(f + 2) % 3], nad = O.n[(f + 1) % 3], ndb = O.n[(f + 2) % 3]; /* (O goes b, a, d) */ const i32 o2 = add({{a, d, q}, {nad, o, k}}); set(o, {{b, q, d}, {k2, o2, ndb}}); told(nad, o, o2); t.p[k].n[0] = o2; t.p[k2].n[0] = o; flips.push(o); flips.push(o2); }
      settle(q); return; }
    const i32 a = T.v[0], b = T.v[1], c = T.v[2], kb = add({{b, c, q}, {T.n[1], -1, k}}), kc = add({{c, a, q}, {T.n[2], k, kb}}); t.p[kb].n[1] = kc; set(k, {{a, b, q}, {T.n[0], kb, kc}}); told(T.n[1], k, kb); told(T.n[2], k, kc); flips.push(k); flips.push(kb); flips.push(kc); settle(q);
  }
};
// the square's points and triangles, till no grid point is over cm off. Kept, it goes on from there
struct Ground {
  const Recipe& R; Tin T; double *gx, *gz; Pt* mid; int nm = 0; // (the grid's points as they lie in the square, whole cm; the creases' middles in it)
  Ground(const Recipe& r) : R(r) {
    gx = anew<double>(R.ni); gz = anew<double>(R.nj); for (int i = 0; i < R.ni; i++) gx[i] = jround((R.x0 + (R.i0 + i) * R.sp) * 100) - R.a * (double)SIDE_CM; for (int j = 0; j < R.nj; j++) gz[j] = jround((R.z0 + (R.j0 + j) * R.sp) * 100) - R.c * (double)SIDE_CM;
    mid = anew<Pt>(R.nx + 1); for (int k = 0; k < R.nx; k++) { const Crease& c = R.creases()[k]; if (c.i + 1 >= R.ni || c.j + 1 >= R.nj) continue; const Pt p = {(i32)jround((gx[c.i] + gx[c.i + 1]) / 2), (i32)jround((gz[c.j] + gz[c.j + 1]) / 2), jround(c.y * 100.)}; if (p.x >= CLOSE && p.z >= CLOSE && p.x <= SIDE_CM - CLOSE && p.z <= SIDE_CM - CLOSE) mid[nm++] = p; }
    for (int k = 0; k < 4; k++) T.p.push({k & 1 ? SIDE_CM : 0, k >> 1 ? SIDE_CM : 0, (double)tipOf(R, k)}); T.add({{0, 2, 3}, {-1, -1, 1}}); T.add({{0, 3, 1}, {0, -1, -1}});
    At* B = anew<At>(borderMost(R)); for (int e = 0; e < 4; e++) { const int m = border(R, e, B); const i32 w = e & 1 ? SIDE_CM : 0; /* (the longest stretch halved first: no fans of splinters) */ struct S { int i, j; }; Vec<S> L; L.push({0, m - 1}); for (int s = 0; s < L.n; s++) { const S g = L.p[s]; if (g.j - g.i < 2) continue; const int h = (g.i + g.j) / 2; L.push({g.i, h}); L.push({h, g.j}); const Pt P = e < 2 ? Pt{w, B[h].t, (double)B[h].y} : Pt{B[h].t, w, (double)B[h].y};
      for (i32 k = 0; k < T.t.n; k++) { const Tr& Q = T.t.p[k]; bool on = false; for (int f = 0; f < 3 && !on; f++) if (Q.n[f] < 0) { const Pt &a = T.p.p[Q.v[f]], &b = T.p.p[Q.v[(f + 1) % 3]]; const i32 a1 = e < 2 ? a.z : a.x, b1 = e < 2 ? b.z : b.x; on = (e < 2 ? a.x == w && b.x == w : a.z == w && b.z == w) && B[h].t > (a1 < b1 ? a1 : b1) && B[h].t < (a1 > b1 ? a1 : b1); } if (on) { T.put(k, P); break; } } } }
  }
  static int first(const double* g, int n, double at, double sp) { int k = (int)((at - g[0]) / sp); k = k < 0 ? 0 : k > n - 1 ? n - 1 : k; while (k && g[k - 1] >= at) k--; while (k < n && g[k] < at) k++; return k; }
  // no grid point is far off triangle k; is it off where its edges cross the grid's lines (a splinter along a border passes no grid point at all)? The worst such place is made a point
  void across(i32 k, double cm) {
    const Tr Q = T.t.p[k]; const double s = R.sp * 100, ox = R.a * (double)SIDE_CM, oz = R.c * (double)SIDE_CM; double worst = cm; Pt W = {};
    for (int e = 0; e < 3; e++) { if (Q.n[e] < 0) continue; const Pt &a = T.p.p[Q.v[e]], &b = T.p.p[Q.v[(e + 1) % 3]]; for (int ax = 0; ax < 2; ax++) { const double u0 = ax ? a.z : a.x, u1 = ax ? b.z : b.x, *g = ax ? gz : gx; const int n = ax ? R.nj : R.ni; if (ab(u1 - u0) < (nm ? 2 * CLOSE : s)) continue; /* (nm: one from the middle of a cell is over its side sooner) */ const double l = lo(u0, u1) + CLOSE, h = hi(u0, u1) - CLOSE;
      for (int i = first(g, n, l, s); i < n && g[i] <= h; i++) { const double f = (g[i] - u0) / (u1 - u0), v = ax ? a.x + (b.x - a.x) * f : a.z + (b.z - a.z) * f; if (v < CLOSE || v > SIDE_CM - CLOSE) continue; const double y = heightAt(R, ox + (ax ? v : g[i]), oz + (ax ? g[i] : v)) * 100, d = ab(y - (a.y + (b.y - a.y) * f)); if (d > worst) { worst = d; W = {(i32)jround(ax ? v : g[i]), (i32)jround(ax ? g[i] : v), jround(y)}; } } } }
    if (worst <= cm) return; const Tr O = T.t.p[k]; for (int e = 0; e < 3; e++) { const Pt &a = T.p.p[O.v[e]]; if (a.x == W.x && a.z == W.z) return; }
    /* (rounded to a cm it may lie just past the edge: then in the one beside) */ const auto in = [&](i32 t) { const Tr& q = T.t.p[t]; for (int e = 0; e < 3; e++) if (side(T.p.p[q.v[e]], T.p.p[q.v[(e + 1) % 3]], W) < 0) return false; return true; };
    i32 at = in(k) ? k : -1; for (int e = 0; e < 3 && at < 0; e++) if (O.n[e] >= 0 && in(O.n[e])) at = O.n[e]; if (at >= 0) T.put(at, W);
  }
  void to(double cm) {
    for (i32 k = 0; k < T.t.n; k++) T.look(k); const double s = R.sp * 100;
    for (int at = 0; at < T.todo.n; at++) {
      const i32 k = T.todo.p[at]; T.wait.p[k] = 0; const Tr Q = T.t.p[k]; const Pt &A = T.p.p[Q.v[0]], &B = T.p.p[Q.v[1]], &C = T.p.p[Q.v[2]]; const double d = (double)side(A, B, C), gx_ = ((double)(B.z - A.z) * (C.y - A.y) - (double)(C.z - A.z) * (B.y - A.y)) / d, gz_ = ((double)(C.x - A.x) * (B.y - A.y) - (double)(B.x - A.x) * (C.y - A.y)) / d;
      const auto least = [](double a, double b, double c) { return lo(lo(a, b), c); }; const double x0 = hi(least(A.x, B.x, C.x), CLOSE), x1 = lo(-least(-A.x, -B.x, -C.x), SIDE_CM - CLOSE), z0 = hi(least(A.z, B.z, C.z), CLOSE), z1 = lo(-least(-A.z, -B.z, -C.z), SIDE_CM - CLOSE); double worst = cm; int wi = -1, wj = -1;
      const Pt* P[3] = {&A, &B, &C}; for (int j = first(gz, R.nj, z0, s); j < R.nj && gz[j] <= z1; j++) { double l = x0, r = x1; bool out = false; /* (the row's stretch inside the triangle) */
        for (int e = 0; e < 3; e++) { const Pt &a = *P[e], &b = *P[(e + 1) % 3]; const double dz = b.z - a.z, m = (double)(b.x - a.x) * (gz[j] - a.z); if (dz == 0) { if (m > 0) out = true; continue; } const double x = a.x + m / dz; if (dz > 0) l = hi(l, x); else r = lo(r, x); } if (out || l > r + 1e-6) continue;
        const float* h = R.h + j * R.ni; for (int i = first(gx, R.ni, l - 1e-6, s); i < R.ni && gx[i] <= r + 1e-6; i++) { const double e = ab(h[i] * 100. - (A.y + gx_ * (gx[i] - A.x) + gz_ * (gz[j] - A.z))); if (e > worst) { worst = e; wi = i; wj = j; } } }
      const Pt* M = 0; for (int q = 0; q < nm; q++) { const Pt& m = mid[q]; if (m.x < x0 || m.x > x1 || m.z < z0 || m.z > z1 || side(A, B, m) < 0 || side(B, C, m) < 0 || side(C, A, m) < 0) continue; const double e = ab(m.y - (A.y + gx_ * (m.x - A.x) + gz_ * (m.z - A.z))); if (e > worst) { worst = e; M = &m; } }
      if (wi < 0 && !M) { across(k, cm); continue; } const Pt N = M ? *M : Pt{(i32)gx[wi], (i32)gz[wj], jround(R.h[wj * R.ni + wi] * 100.)}; bool out = side(A, B, N) < 0 || side(B, C, N) < 0 || side(C, A, N) < 0; for (const Pt* q : P) out |= q->x == N.x && q->z == N.z; if (out) across(k, cm); else T.put(k, N); /* (out: by the rounding to a cm: another triangle's) */
    }
    T.todo.n = 0;
  }
};
// the block of one: as squares.h open gives a stored one's
static Head* make(const Recipe& R, int far) {
  Ground G(R); G.to(FAR_CM); const u32 fp = (u32)G.T.p.n, ft = (u32)G.T.t.n; u32* F = anew<u32>(ft * 3); for (u32 k = 0; k < ft * 3; k++) F[k] = (u32)G.T.t.p[k / 3].v[k % 3]; if (!far) G.to(NEAR_CM);
  const u32 np = (u32)G.T.p.n, nt = (u32)G.T.t.n, nf = far ? 0 : ft; double l = INF, h = -INF; for (u32 k = 0; k < np; k++) { l = lo(l, G.T.p.p[k].y); h = hi(h, G.T.p.p[k].y); } const i32 y0 = 2 * (i32)fl(l / 2), up = h - y0 > 65535 ? 2 : 1;
  V* P = anew<V>(np + 1); for (u32 k = 0; k < np; k++) { const Pt& p = G.T.p.p[k]; P[k] = {(u16)p.x, (u16)lo(65535, jround((p.y - y0) / up)), (u16)p.z, 0}; } u32* I = anew<u32>((nt + nf) * 3 + 3); for (u32 k = 0; k < nt * 3; k++) I[k] = (u32)G.T.t.p[k / 3].v[k % 3]; memcpy(I + nt * 3, F, nf * 12);
  Head H = {}; H.mark = MARK; H.a = R.a; H.c = R.c; H.far = far; H.nt = (i32)nt; H.nf = (i32)nf; H.y0 = y0; H.up = up; H.np = (i32)np; H.id = (i32)fp; H.bed = 1; H.lot = (i32)nt; H.flot = (i32)nf; for (int k = 1; k <= NPART; k++) { H.part[k] = (i32)nt; H.fpart[k] = (i32)nf; }
  Sew W; W.begin(P, (i32)np, 1); const float f[3] = {0, 1, 0}; for (u32 k = 0; k < np; k++) W.make((i32)k, (i32)k, GROUND, false, f); Strips S; Head* o = block(H, W, I, S); normals(R, *o, true); return o;
}
}
EX(bareMake) squares::Head* bareMake(const bare::Recipe* R, u32 n, int far) { areset(); return bare::whole(*R, n) ? bare::make(*R, far) : 0; }
