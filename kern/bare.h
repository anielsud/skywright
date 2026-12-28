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
//   lifts    a place's fine cliffs (tools/realworld/cliffs.py: how much higher or lower than the grid the rock is, on a lattice of sub steps a cell, only in the cells that have any). The grid's height with
//            that on it is the ground's, for all of the above: along a border the lattice's crossings are points too, those it takes to stay within EDGE_CM, whatever the level, so that every square goes on
//            fitting every other; inside, the lattice's points are looked at as the grid's are, to LIFT_CM of the level (Settings, Cliff detail). A cell with any has no crease
//   heights  whole cm; along borders even ones, so that a square whose heights are told in steps of 2 cm (Head::up: over 655 m from its lowest point to its highest) fits one that isn't
//   normals  of the heights round a point, not of the triangles: the same on both sides of a border, and near and far. Of a place that is CALM (cliffs finer than the grid, and it is green: no desert), a far
//            square's, all of its bare ground's, stored or kept as points, are the grid's own: its cliffs' are smaller than a pixel from there, and what is rock and what is grass (by the slope) would come out
//            as specks that sparkle
#pragma once
#include "squares.h"
namespace bare {
using namespace squares;
static const u32 MARK_R = 0x45524142; static const double NEAR_CM = 5, FAR_CM = 40; static const int TOLD = 101, CLOSE = 60; static const double EDGE_CM = 100, LIFT_CM[3][2] = {{0, 0}, {180, 400}, {55, 120}}; static const int LIFT_STEP[3][2] = {{0, 0}, {2, 0}, {1, 2}}; // (LIFT_CM, LIFT_STEP: at level 0 off, 1 low, 2 full, near and far: how far off a point of the lattice may be, and which of them are looked at: each so many. 0: none but the grid's own. TOLD: heights along a side beside no square, 4 m apart; CLOSE: a grid point this near a border, or a crossing this near a corner, is left out, cm)
enum { OPEN = 1, TIP = 16, FULL = 256, LEVEL = 4096, CALM = 16384 }; // (LEVEL: * the cliffs' level; a side: << x low, x high, z low, z high; a corner: << low low, high low, low high, high high. OPEN: no square beside it; TIP: one of the four round it is none; FULL: a stored one is beside it, or it is one)
struct Crease { u16 i, j; float y; }; // (a cell of this piece of the grid, by its first point; the height of its middle, m)
struct Recipe { u32 mark, bytes; i32 a, c, what, i0, j0, ni, nj, nx; double x0, z0, sp; i32 nl, sub; double q; float tip[4]; float side[4][TOLD]; float h[1]; const Crease* creases() const { return (const Crease*)(h + ni * nj); }
  const u16* cells() const { return (const u16*)(creases() + nx); } const i16* lifts() const { return (const i16*)cells() + (ni * nj + 1 & ~1); } u32 liftBytes() const { return nl ? (u32)(ni * nj + 1 & ~1) * 2 + (u32)nl * sub * sub * 2 : 0; } int level() const { return what / LEVEL & 3; } }; // (x0, z0, sp: the whole grid's first point and step, m; i0, j0, ni, nj: this piece of it; h: rows of z; then the creases, nx of them; then, with nl cells of cliffs, which of those each cell of this piece is, + 1, and each one's sub x sub steps of q m, rows of z)
static const u32 HEAD_R = __builtin_offsetof(Recipe, h);
static bool whole(const Recipe& R, u32 n) { return n >= HEAD_R && R.mark == MARK_R && R.ni > 4 && R.nj > 4 && R.ni < 2048 && R.nj < 2048 && R.nx >= 0 && R.nx < 1 << 20 && R.nl >= 0 && R.nl <= R.ni * R.nj && (!R.nl || (R.sub > 1 && R.sub <= 64 && !(R.sub & 1) && R.level() < 3)) && R.bytes == HEAD_R + (u32)R.ni * R.nj * 4 + (u32)R.nx * 8 + R.liftBytes() && R.bytes <= n && R.sp > 0; }
// the cliffs' part of it (m): a point of the lattice (counted from this piece's first), and any point (in cells from there)
static inline double liftOn(const Recipe& R, int I, int J) { if (I < 0 || J < 0) return 0; const int i = I / R.sub, j = J / R.sub; if (i >= R.ni || j >= R.nj) return 0; const u32 k = R.cells()[j * R.ni + i]; return k && k <= (u32)R.nl ? R.lifts()[((k - 1) * R.sub + (J - j * R.sub)) * R.sub + I - i * R.sub] * R.q : 0; }
static double liftAt(const Recipe& R, double fi, double fj) { if (!R.nl) return 0; const double x = fi * R.sub, z = fj * R.sub, a = fl(x), b = fl(z), u = x - a, v = z - b; const int I = (int)a, J = (int)b; return (liftOn(R, I, J) * (1 - u) + liftOn(R, I + 1, J) * u) * (1 - v) + (liftOn(R, I, J + 1) * (1 - u) + liftOn(R, I + 1, J + 1) * u) * v; }
// is the ground there the cliffs' (one of the cells that meet at it has some)?
static bool lifted(const Recipe& R, double fi, double fj) { if (!R.nl) return false; const u16* C = R.cells(); for (int e = 0; e < 4; e++) { const int i = (int)fl(fi + (e & 1 ? .01 : -.01)), j = (int)fl(fj + (e & 2 ? .01 : -.01)); if (i >= 0 && j >= 0 && i < R.ni && j < R.nj && C[j * R.ni + i]) return true; } return false; }
// the natural height (m) at a point (cm, of the world): from the whole grid's numbers, so that whoever has the points round it gets the same
static double heightAt(const Recipe& R, double X, double Z) {
  const double fx = (X * .01 - R.x0) / R.sp, fz = (Z * .01 - R.z0) / R.sp, i = fl(fx), j = fl(fz), u = fx - i, v = fz - j; const int p = (int)clampd(i - R.i0, 0, R.ni - 2), q = (int)clampd(j - R.j0, 0, R.nj - 2); const float* h = R.h + q * R.ni + p;
  return (h[0] * (1 - u) + h[1] * u) * (1 - v) + (h[R.ni] * (1 - u) + h[R.ni + 1] * u) * v + liftAt(R, fx - R.i0, fz - R.j0);
}
static inline i32 even(double m) { return 2 * (i32)jround(m * 50); }
struct At { i32 t, y; }; // (along a side, cm in the square; its height)
// no more of a line's points than it takes to stay within cm of it: the ends stay
// (fine: those of the cliffs' lattice, which may be EDGE_CM off; all: the others all stay)
static int thin(At* p, int n, double cm, const u8* fine = 0, bool all = false) {
  if (n < 3) return n; u8* keep = azero<u8>(n); struct S { int i, j; }; Vec<S> L; L.push({0, n - 1}); keep[0] = keep[n - 1] = 1; if (all) { L.n = 0; int was = 0; for (int k = 1; k < n; k++) if (k == n - 1 || !fine[k]) { keep[k] = 1; L.push({was, k}); was = k; } }
  while (L.n) { const S s = L.p[--L.n]; double d = cm; int at = -1; for (int k = s.i + 1; k < s.j; k++) { const double f = (double)(p[k].t - p[s.i].t) / (p[s.j].t - p[s.i].t), e = ab(p[k].y - (p[s.i].y + (double)(p[s.j].y - p[s.i].y) * f)) * (fine && fine[k] ? cm / EDGE_CM : 1); if (e > d) { d = e; at = k; } } if (at < 0) continue; keep[at] = 1; L.push({s.i, at}); L.push({at, s.j}); }
  int m = 0; for (int k = 0; k < n; k++) if (keep[k]) p[m++] = p[k]; return m;
}
static i32 tipOf(const Recipe& R, int k) { return even(R.what & TIP << k ? R.tip[k] : heightAt(R, (R.a + (k & 1)) * (double)SIDE_CM, (R.c + (k >> 1)) * (double)SIDE_CM)); }
// a side's points, both corners among them, in the order of t. o: room for borderMost
static int borderMost(const Recipe& R) { const int m = (R.ni > R.nj ? R.ni : R.nj) * (R.nl ? R.sub : 1); return (m > TOLD ? m : TOLD) + 2; }
static int border(const Recipe& R, int e, At* o) {
  u8* fine = R.nl ? azero<u8>(borderMost(R)) : 0; const bool ax = e < 2; const double line = ((ax ? R.a : R.c) + (e & 1)) * (double)SIDE_CM, from = (ax ? R.c : R.a) * (double)SIDE_CM; int n = 0; const int k0 = ax ? e : (e & 1) * 2, k1 = ax ? e + 2 : (e & 1) * 2 + 1; o[n++] = {0, tipOf(R, k0)};
  if (R.what & OPEN << e) for (int k = 1; k < TOLD - 1; k++) o[n++] = {k * (SIDE_CM / (TOLD - 1)), even(R.side[e][k])};
  else { const double z0 = ax ? R.z0 : R.x0; const int j0 = ax ? R.j0 : R.i0, nj = ax ? R.nj : R.ni; for (int j = j0; j < j0 + nj; j++) { const double w = jround((z0 + j * R.sp) * 100), t = w - from; if (t < CLOSE || t > SIDE_CM - CLOSE) continue; o[n++] = {(i32)t, even(ax ? heightAt(R, line, w) : heightAt(R, w, line))}; }
    if (R.nl) { /* (the lattice's crossings, the grid's among them, where a cell on either side of the border has cliffs) */ const int m = n; At* g = anew<At>(m); memcpy(g, o, (u32)m * sizeof(At)); n = 1; int k = 1; const double on = (line * .01 - (ax ? R.x0 : R.z0)) / R.sp - (ax ? R.i0 : R.j0);
      for (int j = 0; j < nj; j++) for (int q = 0; q < R.sub; q++) { const double w = jround((z0 + (j0 + j) * R.sp + q * (R.sp / R.sub)) * 100), t = w - from; const double at = j + (double)q / R.sub; if (!q) { if (k < m && g[k].t == (i32)t) { fine[n] = ax ? lifted(R, on, at) : lifted(R, at, on); o[n++] = g[k++]; } continue; } if (t < CLOSE || t > SIDE_CM - CLOSE || !(ax ? lifted(R, on, at) : lifted(R, at, on))) continue; fine[n] = 1; o[n++] = {(i32)t, even(ax ? heightAt(R, line, w) : heightAt(R, w, line))}; } } }
  o[n++] = {SIDE_CM, tipOf(R, k1)}; return R.what & FULL << e ? fine ? thin(o, n, NEAR_CM, fine, true) : n : thin(o, n, NEAR_CM, fine);
}
static void normalAt(const Recipe& R, double x, double z, i8* o) {
  const double X = R.a * (double)SIDE_CM + x, Z = R.c * (double)SIDE_CM + z, s = (lifted(R, (X * .01 - R.x0) / R.sp - R.i0, (Z * .01 - R.z0) / R.sp - R.j0) ? R.sp / R.sub : R.sp) * 100, nx = heightAt(R, X - s, Z) - heightAt(R, X + s, Z), nz = heightAt(R, X, Z - s) - heightAt(R, X, Z + s), ny = 2 * s * .01, l = 127 / hyp3(nx, ny, nz); o[0] = (i8)jround(nx * l); o[1] = (i8)jround(ny * l); o[2] = (i8)jround(nz * l);
}
// a block's bare ground given those normals: all of it, or what lies on the border
static void normals(const Recipe& R, Head& h, bool all) {
  const V* v = (const V*)((const u8*)&h + h.pos); i8* N = (i8*)&h + h.nrm; for (int k = 0; k < h.nv; k++) if (N[k * 4 + 3] == GROUND && (all || v[k].x == 0 || v[k].x == SIDE_CM || v[k].z == 0 || v[k].z == SIDE_CM)) normalAt(R, v[k].x, v[k].z, N + k * 4);
}

// a stored square's normals along its borders where the ground is finer than what the game has: told in its file's own header (gzip's extra field, 'SN': a side after another, how many, then { t cm, x, z } each, by t;
// tools/bake/ground.cpp edges), one between two of them being between theirs. false: none there
struct Lean { u16 t; i8 x, z; };
static bool leaned(const u8* z, u32 n, Head& h) {
  if (n < 24 || !(z[3] & 4) || z[12] != 'S' || z[13] != 'N') return false; const u32 l = z[14] | z[15] << 8; if (16 + l > n) return false; const u8 *p = z + 16, *end = p + l; const Lean* L[4]; int m[4]; for (int e = 0; e < 4; e++) { if (p + 2 > end) return false; m[e] = p[0] | p[1] << 8; Lean* o = anew<Lean>(m[e] + 1); p += 2; if (p + m[e] * 4 > end || m[e] < 2) return false; memcpy((void*)o, p, m[e] * 4); p += m[e] * 4; L[e] = o; }
  const V* v = (const V*)((const u8*)&h + h.pos); i8* N = (i8*)&h + h.nrm; for (int k = 0; k < h.nv; k++) { if (N[k * 4 + 3] != GROUND) continue; const int x = v[k].x, w = v[k].z, e = x == 0 ? 0 : x == SIDE_CM ? 1 : w == 0 ? 2 : w == SIDE_CM ? 3 : -1; if (e < 0) continue; const int t = e < 2 ? w : x; const Lean* q = L[e]; int a = 0, b = m[e] - 1; while (b - a > 1) { const int c = (a + b) / 2; if (q[c].t <= t) a = c; else b = c; }
    const double f = q[b].t > q[a].t ? clampd((double)(t - q[a].t) / (q[b].t - q[a].t), 0, 1) : 0, X = q[a].x + (q[b].x - q[a].x) * f, Z = q[a].z + (q[b].z - q[a].z) * f, y = __builtin_sqrt(hi(1, 127. * 127 - X * X - Z * Z)); N[k * 4] = (i8)jround(X); N[k * 4 + 1] = (i8)jround(y); N[k * 4 + 2] = (i8)jround(Z); }
  return true;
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
  const Recipe& R; Tin T; double *gx, *gz; Pt* mid; int nm = 0; const float* H; double lcm = 0; int step = 0; // (H: the grid's heights, the cliffs' on them; lcm, step: LIFT_CM and LIFT_STEP of this pass)
  // (the grid's points as they lie in the square, whole cm; the creases' middles in it)
  Ground(const Recipe& r) : R(r) {
    gx = anew<double>(R.ni); gz = anew<double>(R.nj); for (int i = 0; i < R.ni; i++) gx[i] = jround((R.x0 + (R.i0 + i) * R.sp) * 100) - R.a * (double)SIDE_CM; for (int j = 0; j < R.nj; j++) gz[j] = jround((R.z0 + (R.j0 + j) * R.sp) * 100) - R.c * (double)SIDE_CM;
    H = R.h; if (R.nl) { float* g = anew<float>(R.ni * R.nj); for (int j = 0; j < R.nj; j++) for (int i = 0; i < R.ni; i++) g[j * R.ni + i] = (float)(R.h[j * R.ni + i] + liftOn(R, i * R.sub, j * R.sub)); H = g; }
    mid = anew<Pt>(R.nx + 1); for (int k = 0; k < R.nx; k++) { const Crease& c = R.creases()[k]; if (c.i + 1 >= R.ni || c.j + 1 >= R.nj || (R.nl && R.cells()[c.j * R.ni + c.i])) continue; const Pt p = {(i32)jround((gx[c.i] + gx[c.i + 1]) / 2), (i32)jround((gz[c.j] + gz[c.j + 1]) / 2), jround(c.y * 100.)}; if (p.x >= CLOSE && p.z >= CLOSE && p.x <= SIDE_CM - CLOSE && p.z <= SIDE_CM - CLOSE) mid[nm++] = p; }
    for (int k = 0; k < 4; k++) T.p.push({k & 1 ? SIDE_CM : 0, k >> 1 ? SIDE_CM : 0, (double)tipOf(R, k)}); T.add({{0, 2, 3}, {-1, -1, 1}}); T.add({{0, 3, 1}, {0, -1, -1}});
    At* B = anew<At>(borderMost(R)); for (int e = 0; e < 4; e++) { const int m = border(R, e, B); const i32 w = e & 1 ? SIDE_CM : 0; /* (the longest stretch halved first: no fans of splinters) */ struct S { int i, j; }; Vec<S> L; L.push({0, m - 1}); for (int s = 0; s < L.n; s++) { const S g = L.p[s]; if (g.j - g.i < 2) continue; const int h = (g.i + g.j) / 2; L.push({g.i, h}); L.push({h, g.j}); const Pt P = e < 2 ? Pt{w, B[h].t, (double)B[h].y} : Pt{B[h].t, w, (double)B[h].y};
      for (i32 k = 0; k < T.t.n; k++) { const Tr& Q = T.t.p[k]; bool on = false; for (int f = 0; f < 3 && !on; f++) if (Q.n[f] < 0) { const Pt &a = T.p.p[Q.v[f]], &b = T.p.p[Q.v[(f + 1) % 3]]; const i32 a1 = e < 2 ? a.z : a.x, b1 = e < 2 ? b.z : b.x; on = (e < 2 ? a.x == w && b.x == w : a.z == w && b.z == w) && B[h].t > (a1 < b1 ? a1 : b1) && B[h].t < (a1 > b1 ? a1 : b1); } if (on) { T.put(k, P); break; } } } }
  }
  static int first(const double* g, int n, double at, double sp) { int k = (int)((at - g[0]) / sp); k = k < 0 ? 0 : k > n - 1 ? n - 1 : k; while (k && g[k - 1] >= at) k--; while (k < n && g[k] < at) k++; return k; }
  // no grid point is far off triangle k; is it off where its edges cross the grid's lines (a splinter along a border passes no grid point at all)? The worst such place is made a point
  void across(i32 k, double cm) {
    const Tr Q = T.t.p[k]; const double s = R.sp * 100, ox = R.a * (double)SIDE_CM, oz = R.c * (double)SIDE_CM; double worst = cm; Pt W = {};
    for (int e = 0; e < 3; e++) { if (Q.n[e] < 0) continue; const Pt &a = T.p.p[Q.v[e]], &b = T.p.p[Q.v[(e + 1) % 3]]; for (int ax = 0; ax < 2; ax++) { const double u0 = ax ? a.z : a.x, u1 = ax ? b.z : b.x, *g = ax ? gz : gx; const int n = ax ? R.nj : R.ni; if (ab(u1 - u0) < (nm ? 2 * CLOSE : s)) continue; /* (nm: one from the middle of a cell is over its side sooner) */ const double l = lo(u0, u1) + CLOSE, h = hi(u0, u1) - CLOSE;
      for (int i = first(g, n, l, s); i < n && g[i] <= h; i++) { const double f = (g[i] - u0) / (u1 - u0), v = ax ? a.x + (b.x - a.x) * f : a.z + (b.z - a.z) * f; if (v < CLOSE || v > SIDE_CM - CLOSE) continue; const double y = heightAt(R, ox + (ax ? v : g[i]), oz + (ax ? g[i] : v)) * 100, d = ab(y - (a.y + (b.y - a.y) * f)) * (R.nl && lifted(R, (ox + (ax ? v : g[i])) / s - R.x0 / R.sp - R.i0, (oz + (ax ? g[i] : v)) / s - R.z0 / R.sp - R.j0) ? lcm > 0 ? cm / lcm : 0 : 1); if (d > worst) { worst = d; W = {(i32)jround(ax ? v : g[i]), (i32)jround(ax ? g[i] : v), jround(y)}; } } } }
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
        const float* h = H + j * R.ni; for (int i = first(gx, R.ni, l - 1e-6, s); i < R.ni && gx[i] <= r + 1e-6; i++) { const double e = ab(h[i] * 100. - (A.y + gx_ * (gx[i] - A.x) + gz_ * (gz[j] - A.z))) * (lcm > 0 && R.nl && R.cells()[j * R.ni + i] ? cm / lcm : 1); if (e > worst) { worst = e; wi = i; wj = j; } } }
      const Pt* M = 0; for (int q = 0; q < nm; q++) { const Pt& m = mid[q]; if (m.x < x0 || m.x > x1 || m.z < z0 || m.z > z1 || side(A, B, m) < 0 || side(B, C, m) < 0 || side(C, A, m) < 0) continue; const double e = ab(m.y - (A.y + gx_ * (m.x - A.x) + gz_ * (m.z - A.z))); if (e > worst) { worst = e; M = &m; } }
      Pt L; if (step && x1 >= x0 && z1 >= z0) { /* (the cliffs' lattice, by the cells it is in) */ const int S = R.sub; const double f = s / S; const int i0 = hi(first(gx, R.ni, x0, s) - 1, 0), i1 = lo(first(gx, R.ni, x1, s), R.ni - 1), j0 = hi(first(gz, R.nj, z0, s) - 1, 0), j1 = lo(first(gz, R.nj, z1, s), R.nj - 1); const u16* C = R.cells();
        for (int j = j0; j < j1; j++) for (int q = 0; q < S; q += step) { const double z = jround(gz[j] + q * f); if (z < z0 || z > z1) continue; double l = x0, r = x1; bool out = false; for (int e = 0; e < 3; e++) { const Pt &a = *P[e], &b = *P[(e + 1) % 3]; const double dz = b.z - a.z, m = (double)(b.x - a.x) * (z - a.z); if (dz == 0) { if (m > 0) out = true; continue; } const double x = a.x + m / dz; if (dz > 0) l = hi(l, x); else r = lo(r, x); } if (out || l > r + 1e-6) continue;
          const float *h = R.h + j * R.ni, *g = h + R.ni; const double v = (double)q / S; for (int i = i0; i < i1; i++) { if (!C[j * R.ni + i] || gx[i + 1] < l || gx[i] > r) continue; for (int p = q ? 0 : step; p < S; p += step) { const double x = jround(gx[i] + p * f); if (x < l - 1e-6 || x > r + 1e-6) continue; const double u = (double)p / S, y = ((h[i] * (1 - u) + h[i + 1] * u) * (1 - v) + (g[i] * (1 - u) + g[i + 1] * u) * v + liftOn(R, i * S + p, j * S + q)) * 100, e = ab(y - (A.y + gx_ * (x - A.x) + gz_ * (z - A.z))) * (cm / lcm); if (e > worst) { worst = e; L = {(i32)x, (i32)z, jround(y)}; M = &L; } } } } }
      if (wi < 0 && !M) { across(k, cm); continue; } const Pt N = M ? *M : Pt{(i32)gx[wi], (i32)gz[wj], jround(H[wj * R.ni + wi] * 100.)}; bool out = side(A, B, N) < 0 || side(B, C, N) < 0 || side(C, A, N) < 0; for (const Pt* q : P) out |= q->x == N.x && q->z == N.z; if (out) across(k, cm); else T.put(k, N); /* (out: by the rounding to a cm: another triangle's) */
    }
    T.todo.n = 0;
  }
};
// the block of one: as squares.h open gives a stored one's
static Head* make(const Recipe& R, int far) {
  Ground G(R); const auto pass = [&](int l) { const int v = R.nl ? R.level() : 0; G.lcm = LIFT_CM[v][l]; G.step = LIFT_STEP[v][l]; G.to(l ? FAR_CM : NEAR_CM); }; pass(1); const u32 fp = (u32)G.T.p.n, ft = (u32)G.T.t.n; u32* F = anew<u32>(ft * 3); for (u32 k = 0; k < ft * 3; k++) F[k] = (u32)G.T.t.p[k / 3].v[k % 3]; if (!far) pass(0);
  const u32 np = (u32)G.T.p.n, nt = (u32)G.T.t.n, nf = far ? 0 : ft; double l = INF, h = -INF; for (u32 k = 0; k < np; k++) { l = lo(l, G.T.p.p[k].y); h = hi(h, G.T.p.p[k].y); } const i32 y0 = 2 * (i32)fl(l / 2), up = h - y0 > 65535 ? 2 : 1;
  V* P = anew<V>(np + 1); for (u32 k = 0; k < np; k++) { const Pt& p = G.T.p.p[k]; P[k] = {(u16)p.x, (u16)lo(65535, jround((p.y - y0) / up)), (u16)p.z, 0}; } u32* I = anew<u32>((nt + nf) * 3 + 3); for (u32 k = 0; k < nt * 3; k++) I[k] = (u32)G.T.t.p[k / 3].v[k % 3]; memcpy(I + nt * 3, F, nf * 12);
  Head H = {}; H.mark = MARK; H.a = R.a; H.c = R.c; H.far = far; H.nt = (i32)nt; H.nf = (i32)nf; H.y0 = y0; H.up = up; H.np = (i32)np; H.id = (i32)fp; H.bed = 1; H.lot = (i32)nt; H.flot = (i32)nf; for (int k = 1; k <= NPART; k++) { H.part[k] = (i32)nt; H.fpart[k] = (i32)nf; }
  Sew W; W.begin(P, (i32)np, 1); const float f[3] = {0, 1, 0}; for (u32 k = 0; k < np; k++) W.make((i32)k, (i32)k, GROUND, false, f); Strips S; Head* o = block(H, W, I, S); normals(R, *o, true); return o;
}
}
EX(bareMake) squares::Head* bareMake(const bare::Recipe* R, u32 n, int far) { areset(); return bare::whole(*R, n) ? bare::make(*R, far) : 0; }
