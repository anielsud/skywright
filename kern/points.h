// A square of bare ground kept as its points alone (tools/bake/ground.cpp makes the files; opened in a stream worker): the triangles are worked out again, the one way they can be from the same points put in in the same order.
//   sets     its points in three sets, each on top of those before it: A within 4 m of the survey, square to the surface, B 1.8 m, C 0.8 m (SET_CM). Low draws A far off and B near, Medium A and C (a far triangle of B is smaller than the blocks of four pixels a chip shades by: each pixel of it was paid for several times over), the others B and C. A and B are the far file, C the near one
//   places   on the lattice of a place's fine heights (sub steps to a cell of its grid, 2.44 m): a bit a place, told by how many beside it are in
//   order    of a set: the coarsest places of the lattice first, row by row; so the decoder has a triangle under each, and only how far off that a point is is told, in steps of STEP cm
//   border   bare.h's (border): the same in both squares beside it, to the cm, in every set; its normals are told too, and those of A and B, whose triangles are too big to shade by (in steps of LEAN); C's are those of the triangles round them
//   bits     an adaptive binary range coder (as LZMA's), everything whole numbers: the same on every machine
#pragma once
#include "bare.h"
namespace points {
using namespace squares; using bare::Pt; using bare::Tin; using bare::Tr;
static const u32 MARK_P = 0x31545051; static const int SETS = 3, STEP = 10, MOST = 256, LEAN = 8; 
#ifndef SETS_CM
#define SETS_CM 400, 180, 80
#endif
static const double SET_CM[SETS] = {SETS_CM}; // (MOST: places along a side, at the most)
struct File { u32 mark, id, bytes; i32 a, c, first, sets, n; i32 o[2], fine, none; double x0, z0, f; }; // (id: the far file's, in both; first, sets: which it has; n: the points of the sets before; o: the lattice's first place over the square, f: its step, m, from x0, z0; fine: put in by the game, src/squares.js: 0 draws sets A and B, 1 A and C, 2 B and C)
struct Coder { // (a: what is read or written; w: writing)
  Vec<u8>* out = 0; const u8 *p = 0, *e = 0; u32 range = 0xffffffff, code = 0, cache = 0, more = 1; u64 low = 0; bool bad = false;
  void read(const u8* b, const u8* end) { p = b; e = end; next(); for (int k = 0; k < 4; k++) code = code << 8 | next(); } u32 next() { if (p < e) return *p++; if (p++ > e + 8) bad = true; return 0; }
  void shift() { if ((u32)low < 0xff000000u || (u32)(low >> 32)) { u32 c = cache; do { out->push((u8)(c + (u32)(low >> 32))); c = 0xff; } while (--more); cache = (u32)(low >> 24) & 0xff; } more++; low = (low & 0x00ffffff) << 8; }
  void flush() { for (int k = 0; k < 5; k++) shift(); }
  int bit(u16& q, int v) { const u32 b = (range >> 12) * q; if (out ? !v : code < b) { range = b; q += (4096 - q) >> 5; v = 0; } else { if (out) low += b; else code -= b; range -= b; q -= q >> 5; v = 1; } while (range < 1u << 24) { range <<= 8; if (out) shift(); else code = code << 8 | next(); } return v; }
  int flat(int v, int n) { int r = 0; for (int k = n - 1; k >= 0; k--) { u16 h = 2048; r = r * 2 + bit(h, v >> k & 1); } return r; }
};
// a whole number, small ones most likely: how long it is, its bits (the first two told apart by length), its sign
struct Num { u16 len[24], top[24][4], sign; void begin() { for (u16& v : len) v = 2048; for (auto& t : top) for (u16& v : t) v = 2048; sign = 2048; }
  i32 tell(Coder& B, i32 v) { const u32 a = (u32)(v < 0 ? -v : v); int n = 0; if (B.out) while (n < 22 && a >> n) n++; int k = 0; while (k < 22 && B.bit(len[k], B.out ? k < n : 0)) k++; if (!k) return 0; u32 r = 1; for (int q = k - 2; q >= 0; q--) { const int b = a >> q & 1; if (q >= k - 3) r = r * 2 + (u32)B.bit(top[k][q == k - 2 ? 0 : 1 + (r & 1)], b); else r = r * 2 + (u32)B.flat(b, 1); } return B.bit(sign, v < 0) ? -(i32)r : (i32)r; } };
struct Side { i32 t, y; i8 n[2]; }; // (a border's point: along it, its height, cm; its normal's x and z, * 127: up is what is left)
struct Mesh {
  File F; Tin T; Vec<u8> has; Vec<Side> rim[4]; int ni, nj, at = 0; i32 gx[MOST], gz[MOST]; int end[SETS]; Num off[6], rimY, rimN, tilt[2]; Vec<i8> nn; u16 in[SETS][9][3], on[3];
  void begin(const File& f) { F = f; ni = nj = 0; for (int k = 0; k < MOST; k++) { const double x = jround((F.x0 + (F.o[0] + k) * F.f) * 100) - F.a * (double)SIDE_CM, z = jround((F.z0 + (F.o[1] + k) * F.f) * 100) - F.c * (double)SIDE_CM; if (x <= SIDE_CM - bare::CLOSE) { gx[k] = (i32)x; ni = k + 1; } if (z <= SIDE_CM - bare::CLOSE) { gz[k] = (i32)z; nj = k + 1; } }
    while (has.n < ni * nj) has.push(0); for (Num& h : off) h.begin(); rimY.begin(); rimN.begin(); for (Num& t : tilt) t.begin(); for (auto& a : in) for (auto& b : a) for (u16& v : b) v = 2048; for (u16& v : on) v = 2048; }
  // the triangle a point is in, from the last one
  i32 find(i32 x, i32 z) { const Pt q = {x, z, 0}; if (at >= T.t.n) at = 0; for (int s = 0; s < T.t.n * 2 + 8; s++) { const Tr& t = T.t.p[at]; int go = -1; for (int e = 0; e < 3; e++) { const int k = (e + s) % 3; if (bare::side(T.p.p[t.v[k]], T.p.p[t.v[(k + 1) % 3]], q) < 0) { go = k; break; } } if (go < 0) return at; if (t.n[go] < 0) return -1; at = t.n[go]; } return -1; }
  // the height there of what there is so far (cm, a whole number: rounded the same way everywhere)
  double over(i32 k, i32 x, i32 z) const { const Tr& t = T.t.p[k]; const Pt &a = T.p.p[t.v[0]], &b = T.p.p[t.v[1]], &c = T.p.p[t.v[2]], q = {x, z, 0}; const double d = (double)bare::side(a, b, c), u = (double)bare::side(a, b, q), v = (double)bare::side(c, a, q); return (a.y * (d - u - v) + b.y * v + c.y * u) / d; }
  void corners(const i32* y) { for (int k = 0; k < 4; k++) T.p.push({k & 1 ? SIDE_CM : 0, k >> 1 ? SIDE_CM : 0, (double)y[k]}); T.add({{0, 2, 3}, {-1, -1, 1}}); T.add({{0, 3, 1}, {0, -1, -1}}); }
  // the border's points in, the longest stretch halved first (no fans of splinters); in the order they go in, rows: which each is
  Vec<u32> which;
  void sides() { for (int k = 0; k < 4; k++) which.push(k < 2 ? (u32)(k << 16 | (k ? 0 : 0)) : (u32)((k & 1) << 16 | 0xffff)); for (int e = 0; e < 4; e++) { const Vec<Side>& R = rim[e]; struct S { int i, j; }; Vec<S> L; L.push({0, R.n - 1}); for (int s = 0; s < L.n; s++) { const S g = L.p[s]; if (g.j - g.i < 2) continue; const int h = (g.i + g.j) / 2; L.push({g.i, h}); L.push({h, g.j}); const i32 w = e & 1 ? SIDE_CM : 0, t = R.p[h].t; const Pt P = e < 2 ? Pt{w, t, (double)R.p[h].y} : Pt{t, w, (double)R.p[h].y}; const i32 k = find(P.x, P.z); if (k >= 0) { T.put(k, P); which.push((u32)(e << 16 | h)); } } } }
  // the places of a set, coarsest first: f(i, j)
  template <class G> void each(int s, const G& f) const { for (int l = 5; l >= 0; l--) { const int w = 1 << l; const auto first = [&](i32 o) { return (w - (o & w - 1)) & w - 1; }; for (int j = first(F.o[1]); j < nj; j += w) for (int i = first(F.o[0]); i < ni; i += w) if (has.p[j * ni + i] == s + 1 && (l == 5 || (F.o[0] + i | F.o[1] + j) & w)) f(i, j, l); } }
  // a border's points: whether they lie on the lattice's crossings, which; heights off the last two's line; normals off the last one's
  bool rims(Coder& B, i32* y) {
    i32 was = 0; for (int k = 0; k < 4; k++) { y[k] = was + rimY.tell(B, (y[k] - was) / 2) * 2; was = y[k]; }
    for (int e = 0; e < 4; e++) { Vec<Side>& R = rim[e]; const i32* g = e < 2 ? gz : gx; const int n = e < 2 ? nj : ni; const i32 y0 = y[e < 2 ? e : (e & 1) * 2], y1 = y[e < 2 ? e + 2 : (e & 1) * 2 + 1]; bool lat = true; if (B.out) for (int k = 1, q = 0; k + 1 < R.n; k++) { while (q < n && g[q] < R.p[k].t) q++; if (q == n || g[q] != R.p[k].t) lat = false; }
      lat = B.flat(lat, 1); if (!B.out) R.push({0, y0, {0, 0}}); int c = 1; if (lat) { int l = 0; for (int q = 0; q < n; q++) { if (g[q] < bare::CLOSE) continue; const bool v = B.bit(on[l], B.out ? c + 1 < R.n && R.p[c].t == g[q] : 0); l = v ? 0 : l < 2 ? l + 1 : 2; if (v) { if (!B.out) R.push({g[q], 0, {0, 0}}); c++; } } }
      else { const int m = B.flat(B.out ? R.n - 2 : 0, 12); for (int q = 0; q < m; q++) { const i32 t = B.flat(B.out ? R.p[c].t : 0, 16); if (!B.out) { if (t <= R.p[c - 1].t || t >= SIDE_CM) return false; R.push({t, 0, {0, 0}}); } c++; } }
      if (!B.out) R.push({SIDE_CM, y1, {0, 0}}); for (int k = 1; k + 1 < R.n; k++) { const Side &p = R.p[k - 1], &z = R.p[R.n - 1]; const double u = p.y + (double)(z.y - p.y) * (R.p[k].t - p.t) / (z.t - p.t); const i32 l = 2 * (i32)jround(u / 2); R.p[k].y = l + 2 * rimY.tell(B, (R.p[k].y - l) / 2); }
      for (int k = 0; k < R.n; k++) for (int d = 0; d < 2; d++) { const i32 l = k ? R.p[k - 1].n[d] : 0; R.p[k].n[d] = (i8)(l + rimN.tell(B, R.p[k].n[d] - l)); } if (B.bad) return false; }
    return true;
  }
  // a set's places, then their heights, each put in. H: the heights there (writing), whole STEPs off F's 0
  bool set(Coder& B, int s, const i32* H, const i8* S = 0) { // (S: their normals' x and z, in LEANs)
    for (int j = 0; j < nj; j++) for (int i = 0; i < ni; i++) { u8& h = has.p[j * ni + i]; if (h && h <= s) continue; const auto g = [&](int x, int z) { return x >= 0 && x < ni && z >= 0 && has.p[z * ni + x] != 0 && has.p[z * ni + x] <= s + 1; }; const int n = g(i - 1, j) + g(i, j - 1) + g(i - 1, j - 1) + g(i + 1, j - 1), m = g(i - 2, j) + g(i, j - 2) + g(i - 2, j - 1) + g(i + 2, j - 1) + g(i - 1, j - 2) + g(i + 1, j - 2);
      const int even = ((F.o[0] + i | F.o[1] + j) & 1 ? 0 : (F.o[0] + i | F.o[1] + j) & 7 ? 1 : 2); if (i == 0 && gx[0] < bare::CLOSE) continue; if (j == 0 && gz[0] < bare::CLOSE) continue; if (B.bit(in[s][(n > 2 ? 2 : n) * 3 + (m > 2 ? 2 : m)][even], B.out ? h == s + 1 : 0)) h = (u8)(s + 1); }
    bool ok = !B.bad; i32 last = 0; each(s, [&](int i, int j, int l) { if (!ok) return; const i32 k = find(gx[i], gz[j]); if (k < 0) { ok = false; return; } const i32 g = (i32)jround(over(k, gx[i], gz[j]) / STEP); const int c = last < 4 ? 0 : last < 12 ? 1 : 2; const i32 d = off[c + (l > 1 ? 3 : 0)].tell(B, H ? H[j * ni + i] - g : 0); last = (last + 2 * (d < 0 ? -d : d)) / 2; if (s < 2) { const Tr& t = T.t.p[k]; const Pt &a = T.p.p[t.v[0]], &b = T.p.p[t.v[1]], &q = T.p.p[t.v[2]]; const double w = (double)bare::side(a, b, q), sx = (double)(b.z - a.z) * (q.y - a.y) - (double)(q.z - a.z) * (b.y - a.y), sz = (double)(q.x - a.x) * (b.y - a.y) - (double)(b.x - a.x) * (q.y - a.y), r = -127. / LEAN / hyp3(sx, sz, w);
      const i32 p[2] = {(i32)jround(sx * r), (i32)jround(sz * r)}; for (int e = 0; e < 2; e++) nn.push((i8)(p[e] + tilt[e].tell(B, S ? S[(j * ni + i) * 2 + e] - p[e] : 0))); } T.put(k, {gx[i], gz[j], (double)(g + d) * STEP}); if (B.bad) ok = false; });
    end[s] = T.p.n; T.todo.n = 0; return ok;
  }
};
// the block of what is in, up to a set; nf: the far triangles too (a near one's): I, their corners
static Head* blockOf(const Mesh& M, int far, const u32* FI, u32 nf, u32 fp) {
  const Tin& T = M.T; const u32 np = (u32)T.p.n, nt = (u32)T.t.n; double l = INF, h = -INF; for (u32 k = 0; k < np; k++) { l = lo(l, T.p.p[k].y); h = ::hi(h, T.p.p[k].y); } const i32 y0 = 2 * (i32)fl(l / 2), up = h - y0 > 65535 ? 2 : 1;
  V* P = anew<V>(np + 1); for (u32 k = 0; k < np; k++) { const Pt& p = T.p.p[k]; P[k] = {(u16)p.x, (u16)lo(65535, jround((p.y - y0) / up)), (u16)p.z, 0}; } u32* I = anew<u32>((nt + nf) * 3 + 3); for (u32 k = 0; k < nt * 3; k++) I[k] = (u32)T.t.p[k / 3].v[k % 3]; if (nf) memcpy(I + nt * 3, FI, nf * 12);
  /* (normals: the triangles' round a point, by their size seen from above, which is what the height's slope there is on the whole) */ double* N = azero<double>(np * 2 + 2); double* W = azero<double>(np + 1); for (u32 k = 0; k < nt; k++) { const Tr& t = T.t.p[k]; const Pt &a = T.p.p[t.v[0]], &b = T.p.p[t.v[1]], &c = T.p.p[t.v[2]]; const double d = (double)bare::side(a, b, c); const double sx = (double)(b.z - a.z) * (c.y - a.y) - (double)(c.z - a.z) * (b.y - a.y), sz = (double)(c.x - a.x) * (b.y - a.y) - (double)(b.x - a.x) * (c.y - a.y); const double w = 1 / hyp3(sx, sz, d); for (int e = 0; e < 3; e++) { N[t.v[e] * 2] -= sx * w; N[t.v[e] * 2 + 1] -= sz * w; W[t.v[e]] += d * w; } }
  Head H = {}; H.mark = MARK; H.a = M.F.a; H.c = M.F.c; H.far = far; H.nt = (i32)nt; H.nf = (i32)nf; H.y0 = y0; H.up = up; H.np = (i32)np; H.id = (i32)fp; H.bed = 1; H.lot = (i32)nt; H.flot = (i32)nf; for (int k = 1; k <= NPART; k++) { H.part[k] = (i32)nt; H.fpart[k] = (i32)nf; }
  Sew S; S.begin(P, (i32)np, 1); const float f[3] = {0, 1, 0}; for (u32 k = 0; k < np; k++) S.make((i32)k, (i32)k, GROUND, false, f); Strips L; Head* o = block(H, S, I, L); i8* q = (i8*)o + o->nrm;
  for (u32 k = 0; k < np; k++) { double x = N[k * 2], z = N[k * 2 + 1], y = W[k]; const double r = 127 / hyp3(x, y, z); x *= r; y *= r; z *= r; if (k < (u32)M.which.n) { const u32 w = M.which.p[k]; const Vec<Side>& R = M.rim[w >> 16]; const Side& s = R.p[(w & 0xffff) == 0xffff ? R.n - 1 : w & 0xffff]; x = s.n[0]; z = s.n[1]; y = sq(::hi(0, 127. * 127 - x * x - z * z)); } else if (const u32 w = (k - (u32)M.which.n) * 2; w < (u32)M.nn.n) { x = clampd(M.nn.p[w] * LEAN, -127, 127); z = clampd(M.nn.p[w + 1] * LEAN, -127, 127); y = sq(::hi(0, 127. * 127 - x * x - z * z)); const double l = 127 / hyp3(x, y, z); x *= l; y *= l; z *= l; } q[k * 4] = (i8)jround(x); q[k * 4 + 1] = (i8)jround(y); q[k * 4 + 2] = (i8)jround(z); }
  return o;
}
}
namespace points {
// is that one of these files, whole? how long it is
static u32 fileAt(const u8* b, u32 n, int a, int c, File& F) { if (n < sizeof F) return 0; memcpy(&F, b, sizeof F); return F.mark == MARK_P && F.a == a && F.c == c && F.bytes <= n - sizeof F && F.f > 1.6 && F.f < 100 ? (u32)sizeof F + F.bytes : 0; }
// b: the far file, and for the fine one the near file after it. File::fine 0: A far off, B near; 1: A far off, all three near; 2: B far off, all three near. -> the block, or 0
static Head* open(const u8* b, u32 n, int a, int c, int far) {
  File F, G; const u32 m = fileAt(b, n, a, c, F); if (!m || F.first || F.sets != 2) { err = SHORT; return 0; } const bool fine = F.fine == 2, full = F.fine != 0; Mesh* M = anew<Mesh>(1); *M = Mesh{}; M->begin(F); Coder B; B.read(b + sizeof F, b + m); i32 y[4] = {}; const auto bad = [&] { err = BAD_POINTS; return (Head*)0; };
  if (!M->rims(B, y)) return bad(); M->corners(y); M->sides(); if (!M->set(B, 0, 0)) return bad(); const auto told = [&](u32& t) { t = (u32)M->T.t.n; u32* I = anew<u32>(t * 3); for (u32 k = 0; k < t * 3; k++) I[k] = (u32)M->T.t.p[k / 3].v[k % 3]; return I; };
  if (far && !fine) return blockOf(*M, 1, 0, 0, (u32)M->T.p.n); u32 nf = 0, fp = (u32)M->T.p.n; u32* I = fine ? 0 : told(nf); if (!M->set(B, 1, 0) || M->T.p.n != F.n) return bad(); if (far) return blockOf(*M, 1, 0, 0, (u32)F.n); if (!full) return blockOf(*M, 0, I, nf, fp);
  if (fine) { I = told(nf); fp = (u32)F.n; } const u32 k = fileAt(b + m, n - m, a, c, G); if (!k || G.first != 2 || G.id != F.id) { err = OTHER_FAR; return 0; } Coder C; C.read(b + m + sizeof G, b + m + k); if (!M->set(C, 2, 0)) return bad(); return blockOf(*M, 0, I, nf, fp);
}
}
