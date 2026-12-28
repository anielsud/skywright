// The roads by tile (src/roadsK.js is the page's side): which road, junction box and plaza is whose, what of a tile is to be made and when, its job for the
// workers (roads.h) and what came back, till the drawing has it (land.h ribbons, things.h structures and lamps).
//   tiles     squares of `side` m; a road is its first point's square's. Made nearest first while the camera's within `reach` (D), a job at a time
//   left out  a road, junction box or plaza the baked layout draws itself is not made while it does: fate() is the one place that says so. What a
//             tile left out is looked at again as the camera goes, and made once the layout no longer covers it
//   blocks    what a job gave, in one piece of the heap (roads.h packAnswer), kept till each of the two layers that draw from it has: `news`
//   lamps     a tile's posts and heads, placed as it is made, and again over a chunk of the layout that has just come in
// The network's points: whole numbers of 1 / 100 and 1 / 1000 m as the baked file has them (13 bytes a point, not 25), as numbers where they aren't such.
#pragma once
#include "world.h"
#include "row.h"
#include "jsmath.h"
#include "roads.h"
namespace game {
struct Laying; static int m_edge(double x, double z, double reach); // (laying.h: the baked layout's street nearest a place, in O: its line's nearest point, the way from it, how far off, its half width; 0: none)
static double outside(double x, double z) { return m_outside(x, z); }
static const int RD_lane = 1 << 10, RD_mountain = 1 << 11, RD_tunnel = 1 << 12; // (more of a road's flags, roads.h R_*)
struct RoadRow { double w, cls; i32 fl; u8 kind, style; i16 surf; }; // (kind: which pavement and which lift; style: roadSurface.js roadStyle)
struct RoadPlan { double side, D, SW, post, pieces, chunk, laySize, city, us, tier, flags, mapped, lampAll, pave[4], lift[4]; }; // (as src/roadsK.js gives them; lampAll: a town's streets have lamps too)
enum { ROADS, BOXES, PLAZAS };

struct RoadTiles {
  static constexpr double LAID = 2000, QUIET = 20, SCALE[3] = {100, 1000, 100}; // (LAID: how far off the layout surely draws; QUIET: m the camera goes before anything is looked at again)
  struct Left { i32 kind, i; double b[4]; };
  struct Tile { double x, z; i32 at[3], n[3]; Row<Left> left; float *poles, *heads; i32 nPole, nLamp; u8 built; }; // (at, n: its roads, junctions, plazas in `of`; nPole: the posts last placed, nLamp: those that stand)
  struct News { i32 tile, seq; u8* block; u8 who; }; // (block 0: its lamps; who: the layers still to have it)
  struct Job { i32 tile, rest; Row<i32> of[3], st; Row<u8> lean; };
  struct Placing { Row<float> p, h; i32 at; void none() { p.n = h.n = at = 0; } }; // (posts, heads; which of the tile's roads is next)
  RoadPlan P; i32 R, nP, nt; i32 *start, *q[3], *jStart, *jj; double* d[3]; u8 *pf, *any; RoadRow* rd; i32 *of[3]; Tile* t; i32* tileOf;
  i32 nSk; i32* skAt; double* sk; // (the decks' ends cut on the skew: { road, point }, its numbers)
  i32 nB, *bi, *bk, *kAt, *dAt, *tAt, *mi, *mt, *miAt; double *bd, *md; i32 *mdAt; // (the junctions: see boxes())
  i32 nA, *ai, *adAt; double* ad;
  i32 bn, ba; i32 *nodes, *arms; double* radii; // (only till the network's job is done)
  i32 i0, j0, gn, gm, nKeys, *keys; u8* grid; // (the layout's baked chunks)
  i32 *nStart, *nNear, *nIds; double* nJ; // (the network's answer: every road's junctions, the roads near each tile's bridges)
  Row<i32> todo; i32 next, seq; double cx, cz, lookX, lookZ, restX, restZ, quietX, quietZ; u8 looked, rested, quiet, finished, moved;
  Job cur; Placing mine, again_; // (the lamps being placed: of the tile being made, of one placed again)
  Row<i32> relamp; i32 reTile; Row<News> news; Row<i32> told;

  double pt(int c, int i) const { return q[c] ? q[c][i] / SCALE[c] : d[c][i]; }

  // ---- as it is told
  void open(const RoadPlan& p, int nr, int n, const i32* st, const u8* any_) { P = p; R = nr; nP = n; start = keep(st, nr + 1); any = keep(any_, nr); for (int c = 0; c < 3; c++) q[c] = (i32*)halloc(n * 4 + 4); pf = (u8*)halloc(n + 1); rd = (RoadRow*)halloc((nr + 1) * sizeof(RoadRow)); cur.tile = reTile = -1; }
  template <class T> static T* keep(const T* a, int n) { T* b = (T*)halloc(n * sizeof(T) + 8); if (n) memcpy(b, a, n * sizeof(T)); return b; }
  // n points from `at` on, their number c (x, y, z)
  void points(int c, int at, int n, const double* v) {
    if (q[c]) { int k = 0; for (; k < n; k++) { const double w = jround(v[k] * SCALE[c]); if (!(ab(w) < 2147483647.0) || w / SCALE[c] != v[k] || (v[k] == 0 && 1 / v[k] < 0)) break; q[c][at + k] = (i32)w; } if (k == n) return;
      d[c] = (double*)halloc(nP * 8 + 8); for (int i = 0; i < at; i++) d[c][i] = q[c][i] / SCALE[c]; hfree(q[c]); q[c] = 0; }
    memcpy(d[c] + at, v, n * 8);
  }
  void roads(const double* w, const i32* f) { for (int k = 0; k < R; k++) rd[k] = {w[k * 2], w[k * 2 + 1], f[k * 4], (u8)f[k * 4 + 1], (u8)f[k * 4 + 2], (i16)f[k * 4 + 3]}; }
  void junctions(int n, const i32* i, const double* dd, int ndd, const i32* ks, int nks, const i32* m, int nm, const double* dm, int ndm, const i32* tr, int ntr) {
    nB = n; bi = keep(i, n * 2); bd = keep(dd, ndd); bk = keep(ks, nks); mi = keep(m, nm); md = keep(dm, ndm); mt = keep(tr, ntr); kAt = (i32*)halloc(n * 4 + 4); dAt = (i32*)halloc(n * 4 + 4); miAt = (i32*)halloc(n * 4 + 4); mdAt = (i32*)halloc(n * 4 + 4); tAt = (i32*)halloc(n * 4 + 4);
    for (int b = 0, a = 0, e = 0, g = 0, h = 0, k = 0;; b++) { kAt[b] = a; dAt[b] = e; miAt[b] = g; mdAt[b] = h; tAt[b] = k; if (b == n) break; a += bi[b * 2 + 1]; e += 4 + bi[b * 2] * 2; const i32* M = mi + g; g += 3 + M[2]; h += 3 + M[0] * 4; for (int l = 0; l < M[2]; l++) h += M[3 + l]; k += M[1]; }
  }
  void areas(int n, const i32* i, const double* dd, int ndd) { nA = n; ai = keep(i, n * 3); ad = keep(dd, ndd); adAt = (i32*)halloc(n * 4 + 4); for (int a = 0, e = 0;; a++) { adAt[a] = e; if (a == n) break; e += 5 + ai[a * 3] * 2; } }
  // the tiles, in the order they're met: the roads', then the plazas', then the junctions'
  void tiles() {
    IMap ix; ix.init(256); Vec<double> xz; tileOf = (i32*)halloc(R * 4 + 4); i32 *ta = anew<i32>(nA + 1), *tb = anew<i32>(nB + 1); i64 lk = 0; int lt = -1;
    const auto in = [&](double x, double z) { const double i = fl(x / P.side), j = fl(z / P.side); const i64 k = ckey(i, j); if (lt >= 0 && k == lk) return lt; lk = k; lt = ix.get(k); if (lt < 0) { lt = xz.n / 2; ix.set(k, lt); xz.push(i); xz.push(j); } return lt; };
    for (int k = 0; k < R; k++) tileOf[k] = in(pt(0, start[k]), pt(2, start[k])); for (int a = 0; a < nA; a++) { const double* b = ad + adAt[a]; ta[a] = in((b[0] + b[2]) / 2, (b[1] + b[3]) / 2); } for (int b = 0; b < nB; b++) { const double* m = md + mdAt[b]; tb[b] = in(m[0], m[1]); }
    nt = xz.n / 2; t = (Tile*)halloc(nt * sizeof(Tile) + 8); memset((void*)t, 0, nt * sizeof(Tile)); for (int i = 0; i < nt; i++) { t[i].x = (xz[i * 2] + 0.5) * P.side; t[i].z = (xz[i * 2 + 1] + 0.5) * P.side; }
    const i32 *T[3] = {tileOf, tb, ta}, N[3] = {R, nB, nA}; for (int c = 0; c < 3; c++) { of[c] = (i32*)halloc(N[c] * 4 + 4); for (int k = 0; k < N[c]; k++) t[T[c][k]].n[c]++; for (int i = 0, a = 0; i < nt; i++) { t[i].at[c] = a; a += t[i].n[c]; t[i].n[c] = 0; } for (int k = 0; k < N[c]; k++) { Tile& s = t[T[c][k]]; of[c][s.at[c] + s.n[c]++] = k; } }
  }

  // ---- the layout's
  // every chunk the box touches is baked (World.layoutBox)
  bool baked(double x0, double z0, double x1, double z1) const {
    if (!grid) return false; const double S = P.laySize, a = fl(x0 / S) - i0, b = fl(x1 / S) - i0, c = fl(z0 / S) - j0, e = fl(z1 / S) - j0; if (!(a >= 0 && c >= 0 && b < gn && e < gm)) return false;
    for (int j = (int)c; j <= (int)e; j++) for (int i = (int)a; i <= (int)b; i++) if (!grid[j * gn + i]) return false; return true;
  }
  // a thing's box (a road's: out to its pavements' edges), and whether it is wholly in baked chunks (a road's every point, and the middle between two of them, too)
  bool boxOf(int kind, int i, double* b) const {
    if (kind != ROADS) { memcpy(b, kind == BOXES ? bd + dAt[i] : ad + adAt[i], 32); return baked(b[0], b[1], b[2], b[3]); }
    double x0 = INF, z0 = INF, x1 = -INF, z1 = -INF, px = 0, pz = 0; bool in = grid != 0; const double hw = rd[i].w / 2 + V_ + P.pave[rd[i].kind];
    for (int a = start[i], k = a; k < start[i + 1]; k++) { const double x = pt(0, k), z = pt(2, k); in = in && baked(x, z, x, z); if (k > a && in) { const double mx = (x + px) / 2, mz = (z + pz) / 2; in = baked(mx, mz, mx, mz); } if (x < x0) x0 = x; if (z < z0) z0 = z; if (x > x1) x1 = x; if (z > z1) z1 = z; px = x; pz = z; }
    b[0] = x0 - hw; b[1] = z0 - hw; b[2] = x1 + hw; b[3] = z1 + hw; return in && baked(b[0], b[1], b[2], b[3]);
  }
  // What becomes of a road, junction box or plaza (kind, i) with the camera where it is: made with its tile, left out till later, or never made. The one place that says so.
  // b: its box, in: wholly in baked chunks. The layout draws what is in its chunks, within LAID of the camera; on the tiers with its ground map the imagery past that has it painted in
  enum { MAKE, LATER, NEVER };
  // (all of it where the new ground's squares are, squares.h: nothing of the old roads there)
  bool overAll(int kind, int i, const double* b) const { if (!MAP.on) return false; if (kind != ROADS) return squares::covered(b[0], b[1], b[2], b[3]); for (int k = start[i]; k < start[i + 1]; k++) if (!squares::here(pt(0, k), pt(2, k))) return false; return true; }
  int fate(int kind, int i, const double* b, bool in) const {
    if (overAll(kind, i, b)) return NEVER; if (!in) return MAKE; if (P.mapped) return LATER;
    const double x = hi(ab(b[0] - cx), ab(b[2] - cx)), z = hi(ab(b[1] - cz), ab(b[3] - cz)); return x * x + z * z < LAID * LAID ? LATER : MAKE;
  }

  // ---- what to make next
  double near(int i) const { return hyp2(t[i].x - cx, t[i].z - cz) - P.side * 0.71; }
  bool still(double x, double z) const { return quiet && cur.tile < 0 && !relamp.n && reTile < 0 && (x - quietX) * (x - quietX) + (z - quietZ) * (z - quietZ) < QUIET * QUIET; }
  static bool past(double x, double z, double a, double b) { return (x - a) * (x - a) + (z - b) * (z - b) > QUIET * QUIET; }
  // a frame's start: the list again once the camera has gone on, a tile was finished, or one is wanted. What there is to do: anything
  bool look(double x, double z, double within, bool step) {
    quiet = 0; cx = x; cz = z; moved = !looked || past(x, z, lookX, lookZ) || within > 0 || step || finished; next = 0;
    if (moved) { looked = 1; lookX = x; lookZ = z; struct E { double d; i32 i; }; areset(); E* L = anew<E>(nt + 1); int n = 0; for (int i = 0; i < nt; i++) if (!t[i].built) { const double a = near(i); if (a < P.D) L[n++] = {a, i}; } msort(L, n, [](const E& a, const E& b) { return a.d < b.d; }); todo.n = 0; for (int i = 0; i < n; i++) todo.push(L[i].i); }
    if (cur.tile >= 0 || relamp.n || reTile >= 0) return true; for (int i = 0; i < todo.n; i++) if (!t[todo.p[i]].built) return true; for (int i = 0; i < nt; i++) if (t[i].left.n) return true; return false;
  }
  void job(int i, bool rest) { cur.tile = i; cur.rest = rest; for (auto& r : cur.of) r.n = 0; cur.st.n = cur.lean.n = 0; mine.none(); }
  // the next tile of the list begun; out of time (over): only one within `within`
  bool begin(bool over, double within) {
    while (next < todo.n && t[todo.p[next]].built) next++; if (next >= todo.n) return false; const int i = todo.p[next++]; if (over && near(i) > within) return false; Tile& s = t[i]; job(i, false); s.left.n = 0;
    for (int c = 0; c < 3; c++) for (int k = 0; k < s.n[c]; k++) { const int e = of[c][s.at[c] + k]; Left l = {c, e, {}}; const bool in = boxOf(c, e, l.b); const int f = fate(c, e, l.b, in); if (f == LATER) s.left.push(l); if (f != MAKE) continue; cur.of[c].push(e); if (c == ROADS) cur.lean.push(in); }
    for (int k = 0; k < s.n[ROADS]; k++) { const int e = of[ROADS][s.at[ROADS] + k]; if (any[e] & 5 && !overAll(ROADS, e, 0)) cur.st.push(e); } return true;
  }
  // else what a tile left out and is no longer to be, the first tile with any
  bool rest() {
    if (rested && !past(cx, cz, restX, restZ)) return false;
    for (int i = 0; i < nt; i++) { Row<Left>& L = t[i].left; int n = 0; for (int k = 0; k < L.n; k++) n += fate(L.p[k].kind, L.p[k].i, L.p[k].b, true) != LATER; if (!n) continue;
      job(i, true); int m = 0; for (int k = 0; k < L.n; k++) { const Left l = L.p[k]; const int f = fate(l.kind, l.i, l.b, true); if (f == LATER) L.p[m++] = l; if (f != MAKE) continue; cur.of[l.kind].push(l.i); if (l.kind == ROADS) cur.lean.push(1); } L.n = m; return true; }
    rested = 1; restX = cx; restZ = cz; return false;
  }
  // a frame's end: n tiles finished in it. Whether every one within `within` is there
  bool end(int n, double within) {
    finished = n > 0; bool more = cur.tile >= 0, all = true; for (int i = 0; i < nt; i++) { const double a = near(i); more |= t[i].left.n || (!t[i].built && a < P.D); all &= t[i].built || !(a < within); }
    if ((moved || n) && !more) { quiet = 1; quietX = cx; quietZ = cz; } return all;
  }
  bool busy() const { if (quiet) return false; if (cur.tile >= 0 || reTile >= 0 || relamp.n || !rested) return true; for (int i = 0; i < todo.n; i++) if (!t[todo.p[i]].built) return true; return false; }

  // ---- the jobs: their arrays in the arena (roads.h says what each holds), AP and AL as roadRun takes them
  static double mod97(double v) { v -= 97 * fl(v / 97); return v < 0 ? v + 97 : v >= 97 ? v - 97 : v; }
  struct Arrays { iptr p[20]; i32 n[20]; template <class T> void at(int k, const T* a, int m) { p[k] = m ? (iptr)a : 0; n[k] = m; } template <class T> void at(int k, const Vec<T>& v) { at(k, v.p, v.n); } };
  Arrays* netArrays() {
    areset(); Arrays* A = azero<Arrays>(1); double *C = anew<double>(4), *W = anew<double>(R * 3 + 1); u8* f = anew<u8>(R + 1); C[0] = P.city; C[1] = P.us; C[2] = nt; C[3] = SCALE[0];
    for (int k = 0; k < R; k++) { const RoadRow& r = rd[k]; W[k * 3] = r.w / 2; W[k * 3 + 1] = r.cls * 100 - r.w; W[k * 3 + 2] = r.w; f[k] = (u8)((r.fl & R_minor ? 1 : 0) | (r.fl & R_street && !(r.fl & RD_lane) ? 2 : 0)); }
    A->at(0, C, 4); A->at(1, start, R + 1); A->at(3, pf, nP); A->at(4, W, R * 3); A->at(5, f, R); A->at(6, tileOf, R); A->at(7, jStart, R + 1); A->at(8, jj, jStart[R] * 2); A->at(9, nodes, bn * 2); A->at(10, arms, ba * 4); A->at(11, radii, ba);
    if (q[0] && q[2]) { A->at(12, q[0], nP); A->at(13, q[2], nP); } else { double* X = anew<double>(nP * 2 + 1); for (int i = 0; i < nP; i++) { X[i * 2] = pt(0, i); X[i * 2 + 1] = pt(2, i); } A->at(2, X, nP * 2); } return A;
  }
  // ks: roads to mesh (lean: from a thinned centre line), st: whose bridges and tubes to build, js, as: junction boxes and plazas to mesh, near: the roads those bridges look at
  Arrays* tileArrays(const Row<i32>& ks, const u8* lean, const Row<i32>& st, const i32* near, int nNr, const Row<i32>& js, const Row<i32>& as) {
    if (!ks.n && !st.n && !js.n && !as.n) return 0; areset(); Arrays* A = azero<Arrays>(1); struct E { i32 k; u8 m, own, lean; }; Vec<E> L; for (int i = 0; i < ks.n; i++) L.push({ks.p[i], 1, 0, lean[i]}); for (int i = 0; i < st.n; i++) L.push({st.p[i], 0, 1, 0}); if (st.n) for (int i = 0; i < nNr; i++) L.push({near[i], 0, 0, 0});
    msort(L.p, L.n, [](const E& a, const E& b) { return a.k < b.k; }); int m = 0; for (int i = 0; i < L.n; i++) { if (m && L[m - 1].k == L[i].k) { L[m - 1].m |= L[i].m; L[m - 1].own |= L[i].own; L[m - 1].lean |= L[i].lean; } else L[m++] = L[i]; } L.n = m;
    int np = 0, nj = 0; for (int i = 0; i < m; i++) { const int k = L[i].k; np += start[k + 1] - start[k]; if (L[i].m) nj += nStart[k + 1] - nStart[k]; }
    i32* I = anew<i32>(m * 6 + 1); double *D = anew<double>(m * 5 + 1), *X = anew<double>(np * 3 + 1), *J = anew<double>(nj * 3 + 1), x0 = INF, z0 = INF, x1 = -INF, z1 = -INF; u8* F = anew<u8>(np + 1); Vec<double> S; int p = 0, j = 0;
    for (int i = 0; i < m; i++) {
      const E& e = L[i]; const int k = e.k, a = start[k], n = start[k + 1] - a; const RoadRow& r = rd[k]; int ns = 0;
      for (int c = 0; c < n; c++, p++) { const double x = X[p * 3] = pt(0, a + c), z = X[p * 3 + 2] = pt(2, a + c); X[p * 3 + 1] = pt(1, a + c); const u8 f = pf[a + c]; F[p] = (u8)((f & 1) | (f & 4) >> 1 | (f & 2) << 1); if (e.m) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; } } // (netCols.js: 1 bridge, 2 span, 4 tube; the job's: 1 bridge, 2 tube, 4 span)
      if (e.own) for (int s = 0; s < nSk; s++) if (skAt[s * 2] == k) { S.push(skAt[s * 2 + 1]); for (int g = 0; g < 3; g++) S.push(sk[s * 3 + g]); ns++; }
      const int b = nStart[k], c = e.m ? nStart[k + 1] - b : 0; for (int g = b; g < b + c; g++) { J[j++] = nJ[g * 4]; J[j++] = nJ[g * 4 + 2]; J[j++] = nJ[g * 4 + 3]; }
      const i32 O[6] = {k, n, (r.fl & (RD_lane - 1)) | (e.m ? R_mesh : 0) | (e.own ? R_struct : 0) | (e.m && e.lean ? R_lean : 0), r.surf, c, ns}; memcpy(I + i * 6, O, 24); const double V[5] = {r.w, e.m && !(r.fl & R_minor) ? (double)r.style : 0, P.pave[r.kind], P.lift[r.kind], mod97(k * 7.31)}; memcpy(D + i * 5, V, 40);
    }
    Vec<i32> Bi, Bk, Mi, Mt, Ai; Vec<double> Bd, Md, Ad; const auto cat = [](auto& v, const auto* a, int n) { if (n) memcpy(v.add(n), a, n * sizeof *a); };
    if (ks.n) for (int b = 0; b < nB; b++) { const double *B = bd + dAt[b], M = 64; if (B[0] > x1 + M || B[2] < x0 - M || B[1] > z1 + M || B[3] < z0 - M) continue; cat(Bi, bi + b * 2, 2); cat(Bd, B, dAt[b + 1] - dAt[b]); cat(Bk, bk + kAt[b], bi[b * 2 + 1]); } // (64 m: past any ribbon's reach)
    for (int i = 0; i < js.n; i++) { const int b = js.p[i]; cat(Mi, mi + miAt[b], miAt[b + 1] - miAt[b]); cat(Md, md + mdAt[b], mdAt[b + 1] - mdAt[b]); cat(Mt, mt + tAt[b], tAt[b + 1] - tAt[b]); } for (int i = 0; i < as.n; i++) { const int a = as.p[i]; cat(Ai, ai + a * 3, 3); cat(Ad, ad + adAt[a], adAt[a + 1] - adAt[a]); }
    double* C = anew<double>(7); C[0] = P.flags; C[1] = P.tier; C[2] = P.SW; C[3] = P.laySize != 0 ? P.laySize : 1; C[4] = P.post; C[5] = P.pieces; C[6] = P.chunk;
    A->at(0, C, 7); A->at(1, I, m * 6); A->at(2, D, m * 5); A->at(3, X, np * 3); A->at(4, F, np); A->at(5, J, nj * 3); A->at(6, S); A->at(7, Bi); A->at(8, Bd); A->at(9, Bk); A->at(10, Mi); A->at(11, Md); A->at(12, Mt); A->at(13, Ai); A->at(14, Ad); A->at(15, keys, nKeys * 2); return A;
  }
  // the one in hand's (0: nothing to mesh or build)
  Arrays* arrays() { const int i = cur.tile; return tileArrays(cur.of[ROADS], cur.lean.p, cur.st, nIds + nNear[i], nNear[i + 1] - nNear[i], cur.of[BOXES], cur.of[PLAZAS]); }
  // run here, on the page's own ground: its answer as a block of the heap's
  static u8* here(int kind, Arrays* A) { atHome = true; roadRun(kind, A->p, A->n, 1); atHome = false; packAnswer(kind); u8* B = (u8*)halloc(PK.bytes); packTo(B); return B; }
  // the network's answer in
  void net(u8* B) { nStart = keep(inBlock<i32>(B, 1), R + 1); nJ = keep(inBlock<double>(B, 2), countIn(B, 2)); nNear = keep(inBlock<i32>(B, 3), nt + 1); nIds = keep(inBlock<i32>(B, 4), countIn(B, 4)); hfree(B); hfree(nodes); hfree(arms); hfree(radii); hfree(jStart); hfree(jj); nodes = arms = jStart = jj = 0; radii = 0; }

  // ---- street lamps: none on highways, mountain roads, ways off the network or in tunnels, nor (but at Low, where they are few) on a town's streets or a real place's minor ones. Alternate sides, not within a junction's clearance
  void lampsOf(int k, Placing& L) {
    const RoadRow& r = rd[k]; if (r.fl & (R_highway | RD_mountain | R_minor | RD_tunnel) || (r.fl & R_street && (r.fl & R_real || !P.lampAll))) return;
    const int every = r.fl & R_street ? 4 : 6, a = start[k], n = start[k + 1] - a; double at = 0; const auto X = [&](int i) { return pt(0, a + i); }; const auto Z = [&](int i) { return pt(2, a + i); };
    for (int i = 0; i < n; i++) {
      if (i) at += hyp2(X(i) - X(i - 1), Z(i) - Z(i - 1)); if (i % every) continue; bool by = false; for (int e = nStart[k]; e < nStart[k + 1] && !by; e++) by = ab(nJ[e * 4] - at) < nJ[e * 4 + 1] + 1.5; if (by) continue;
      const int u = i ? i - 1 : 0, v = i < n - 1 ? i + 1 : n - 1; double dx = X(v) - X(u), dz = Z(v) - Z(u); const double l = sq(dx * dx + dz * dz), g = 1 / (l != 0 ? l : 1), s = (i / every) % 2 ? 1 : -1; dx *= g; dz *= g;
      const bool br = pf[a + i] & 1; const double off = br ? r.w / 2 + 0.6 : r.w / 2 + 1.5; double x = X(i) - dz * off * s, z = Z(i) + dx * off * s;
      if (!br && m_edge(x, z, off + 4) && ab(FL.O[4] - (FL.O[5] + 1.5)) > 0.5) { x = FL.O[0] + FL.O[2] * (FL.O[5] + 1.5); z = FL.O[1] + FL.O[3] * (FL.O[5] + 1.5); } // (on the baked layout: 1.5 m past its kerb)
      if (squares::brings(4, x, z) && !squares::country(x, z)) continue; // (the new roads have their own: parts.h. Out of a city what stands on them is only its railways)
      const double y = br ? pt(1, a + i) + 1 : gridAt(x, z); const float H[3] = {(float)(x + dz * 1.2 * s), (float)(y + 7), (float)(z - dx * 1.2 * s)}, Q[4] = {(float)x, (float)y, (float)z, (float)jatan2(dz * s, -dx * s)}; for (float f : H) L.h.push(f); for (float f : Q) L.p.push(f);
    }
  }
  // the next road's; false: none left
  bool lamps(int i, Placing& L) { const Tile& s = t[i]; if (L.at >= s.n[ROADS]) return false; lampsOf(of[ROADS][s.at[ROADS] + L.at++], L); return L.at < s.n[ROADS]; }
  // those placed, the tile's now
  void lit(int i, Placing& L) {
    Tile& s = t[i]; const int n = L.p.n / 4; if (!n && !s.nLamp) { L.none(); return; } hfree(s.heads); s.heads = 0; s.nLamp = n; if (n) { hfree(s.poles); s.poles = keep(L.p.p, L.p.n); s.heads = keep(L.h.p, L.h.n); s.nPole = n; } L.none();
    for (int k = 0; k < news.n; k++) if (news.p[k].tile == i && !news.p[k].block) return; news.push({i, seq++, 0, STRUCTURES});
  }
  enum { RIBBONS = 1, STRUCTURES = 2 }; // (who draws)
  // a tile's meshes as they came, before anything draws them: what changes them (their corners, index, far index, pieces and bounds; a slot of none isn't drawn) goes here, giving the block to keep
  // Over the new ground's squares (squares.h) their triangles go, made nothing of where they lie, so that what counts into the index stays right
  static u8* settle(u8* B, double x0, double z0, double x1, double z1) {
    if (!MAP.on || !squares::touches(x0, z0, x1, z1)) return B;
    for (int s = 8; s <= 80; s += 8) { const int nv = countIn(B, s) / 3; const float* P = inBlock<float>(B, s); if (!nv) continue; int left = 0;
      if (const int n = countIn(B, s + 5)) left = nv > 65535 ? squares::cut(P, (u32*)inBlock<u32>(B, s + 5), n) : squares::cut(P, (u16*)inBlock<u16>(B, s + 5), n);
      if (s >= 64) if (const int n = countIn(B, s + 3)) squares::cut(P, (u32*)inBlock<u32>(B, s + 3), n); // (a structure's far form: roads.h outSoup)
      if (!left) ((i32*)B)[s * 2 + 1] = 0; } return B;
  }
  // the job in hand done: B, its answer in the heap (0: it had none)
  void done(u8* B) {
    const int i = cur.tile; if (!cur.rest) { while (lamps(i, mine)) {} lit(i, mine); t[i].built = 1; } cur.tile = -1; if (!B) return;
    B = settle(B, t[i].x - P.side, t[i].z - P.side, t[i].x + P.side, t[i].z + P.side); u8 who = 0; for (int s = 8; s <= 80; s += 8) if (countIn(B, s)) who |= s < 64 ? RIBBONS : STRUCTURES; if (who) news.push({i, seq++, B, who}); else hfree(B);
  }
  // a chunk of the layout's surface came in over this square: the lamps of the tiles over it are to be placed again (8 m: one moved onto the kerb can cross into it)
  void over(double x0, double z0, double x1, double z1, bool now) {
    for (int i = 0; i < nt; i++) { Tile& s = t[i]; if (!s.built || !s.nPole) continue; bool in = false; for (int k = 0; k < s.nPole && !in; k++) { const float* p = s.poles + k * 4; in = p[0] > x0 - 8 && p[0] < x1 + 8 && p[2] > z0 - 8 && p[2] < z1 + 8; } if (!in) continue;
      if (now) { Placing L = {}; while (lamps(i, L)) {} lit(i, L); hfree(L.p.p); hfree(L.h.p); continue; }
      bool have = false; for (int k = 0; k < relamp.n; k++) have |= relamp.p[k] == i; if (!have) relamp.push(i); }
  }
  // a road's more of those; false: none left to do
  bool again() {
    if (reTile < 0) { if (!relamp.n) return false; reTile = relamp.p[0]; relamp.cut(0); again_.none(); }
    if (!lamps(reTile, again_)) { lit(reTile, again_); reTile = -1; } return reTile >= 0 || relamp.n;
  }

  // ---- what is there to be drawn that `who` hasn't had: rows of { tile, a block, its bytes, its posts, heads, how many }, tile by tile, a tile's in the order they came, its lamps last
  int fresh(int who) {
    told.n = 0; int n = 0; for (int k = 0; k < news.n; k++) n += (news.p[k].who & who) != 0; if (!n) return 0; areset(); News* L = anew<News>(n); n = 0; for (int k = 0; k < news.n; k++) if (news.p[k].who & who) L[n++] = news.p[k];
    msort(L, n, [](const News& a, const News& b) { return a.tile != b.tile ? a.tile < b.tile : !a.block != !b.block ? !!a.block : a.seq < b.seq; });
    for (int k = 0; k < n; k++) { const Tile& s = t[L[k].tile]; const bool l = !L[k].block; const i32 V[6] = {L[k].tile, (i32)(uptr)L[k].block, l ? 0 : (i32)((const Blk*)(L[k].block - 16))->n, l ? (i32)(uptr)s.poles : 0, l ? (i32)(uptr)s.heads : 0, l ? s.nLamp : 0}; for (i32 v : V) told.push(v); } return n;
  }
  // it has them: a block both have had goes, and a tile's heads
  void took(int who) { int m = 0; for (int k = 0; k < news.n; k++) { News& w = news.p[k]; w.who &= (u8)~who; if (w.who) { news.p[m++] = w; continue; } if (w.block) hfree(w.block); else { hfree(t[w.tile].heads); t[w.tile].heads = 0; } } news.n = m; }

  void close() {
    for (int i = 0; i < nt; i++) { hfree(t[i].left.p); hfree(t[i].poles); hfree(t[i].heads); } for (int k = 0; k < news.n; k++) hfree(news.p[k].block); for (int c = 0; c < 3; c++) { hfree(q[c]); hfree(d[c]); hfree(of[c]); hfree(cur.of[c].p); }
    void* L[] = {start, jStart, jj, pf, any, rd, t, tileOf, skAt, sk, bi, bk, kAt, dAt, tAt, mi, mt, miAt, bd, md, mdAt, ai, adAt, ad, nodes, arms, radii, keys, grid, nStart, nNear, nIds, nJ, todo.p, cur.st.p, cur.lean.p, mine.p.p, mine.h.p, again_.p.p, again_.h.p, relamp.p, news.p, told.p}; for (void* p : L) hfree(p);
  }
};

EX(rgNew) RoadTiles* rgNew(const RoadPlan* P, int R, int n, const i32* start, const u8* any) { RoadTiles* g = (RoadTiles*)halloc(sizeof(RoadTiles)); memset((void*)g, 0, sizeof *g); g->open(*P, R, n, start, any); return g; }
EX(rgPoints) void rgPoints(RoadTiles* g, int c, int at, int n, const double* v) { g->points(c, at, n, v); }
EX(rgFlags) void rgFlags(RoadTiles* g, const u8* pf) { memcpy(g->pf, pf, g->nP); }
EX(rgRoads) void rgRoads(RoadTiles* g, const double* w, const i32* f, int nSk, const i32* at, const double* sk) { g->roads(w, f); g->nSk = nSk; g->skAt = g->keep(at, nSk * 2); g->sk = g->keep(sk, nSk * 3); }
EX(rgJunctions) void rgJunctions(RoadTiles* g, int n, const i32* i, const double* d, int nd, const i32* ks, int nks, const i32* m, int nm, const double* dm, int ndm, const i32* tr, int ntr) { g->junctions(n, i, d, nd, ks, nks, m, nm, dm, ndm, tr, ntr); }
EX(rgPlazas) void rgPlazas(RoadTiles* g, int n, const i32* i, const double* d, int nd) { g->areas(n, i, d, nd); }
// the network's nodes: the points on them a road, the boxes', the boxes' arms and how far each keeps clear
EX(rgNodes) void rgNodes(RoadTiles* g, const i32* jStart, const i32* jj, int bn, const i32* nodes, int ba, const i32* arms, const double* radii) { g->jStart = g->keep(jStart, g->R + 1); g->jj = g->keep(jj, jStart[g->R] * 2); g->bn = bn; g->nodes = g->keep(nodes, bn * 2); g->ba = ba; g->arms = g->keep(arms, ba * 4); g->radii = g->keep(radii, ba); }
// the baked layout's chunks: World.layGrid's, and by their places
EX(rgLayout) void rgLayout(RoadTiles* g, int i0, int j0, int n, int m, const u8* b, const i32* keys, int nk) { g->i0 = i0; g->j0 = j0; g->gn = n; g->gm = m; g->grid = g->keep(b, n * m); g->keys = g->keep(keys, nk * 2); g->nKeys = nk; }
EX(rgTiles) int rgTiles(RoadTiles* g) { areset(); g->tiles(); return g->nt; }
EX(rgFree) void rgFree(RoadTiles* g) { g->close(); hfree(g); }
// ---- a frame (roadsK.js update)
EX(rgStill) int rgStill(RoadTiles* g, double x, double z) { return g->still(x, z); }
EX(rgLook) int rgLook(RoadTiles* g, double x, double z, double within, int step) { return g->look(x, z, within, step); }
EX(rgBegin) int rgBegin(RoadTiles* g, int over, double within) { return g->begin(over, within); }
EX(rgNear) double rgNear(RoadTiles* g) { return g->near(g->cur.tile); } // (the one in hand: how far off)
EX(rgRest) int rgRest(RoadTiles* g) { return g->rest(); }
EX(rgLamps) int rgLamps(RoadTiles* g) { return !g->cur.rest && g->lamps(g->cur.tile, g->mine); }
EX(rgDone) void rgDone(RoadTiles* g, u8* B) { g->done(B); }
EX(rgAgain) int rgAgain(RoadTiles* g) { return g->again(); }
EX(rgEnd) int rgEnd(RoadTiles* g, int n, double within) { return g->end(n, within); }
EX(rgBusy) int rgBusy(RoadTiles* g) { return g->busy(); }
EX(rgOver) void rgOver(RoadTiles* g, double x0, double z0, double x1, double z1, int now) { g->over(x0, z0, x1, z1, now); }
// ---- the jobs: to go to a worker (what to copy, roads.h PK; 0: nothing to do), or run here (its answer, a block of the heap's)
EX(rgNetOut) const void* rgNetOut(RoadTiles* g) { const RoadTiles::Arrays* A = g->netArrays(); packJob(0, A->p, A->n); return &PK; }
EX(rgNetHere) u8* rgNetHere(RoadTiles* g) { return RoadTiles::here(0, g->netArrays()); }
EX(rgNet) void rgNet(RoadTiles* g, u8* B) { g->net(B); }
// (a network without junction nodes: its junctions as roads.js findJunctions has them)
EX(rgFound) void rgFound(RoadTiles* g, const i32* start, const double* J) { hfree(g->nStart); hfree(g->nJ); g->nStart = g->keep(start, g->R + 1); g->nJ = g->keep(J, start[g->R] * 4); }
EX(rgHas) int rgHas(RoadTiles* g) { const RoadTiles::Job& c = g->cur; return c.of[0].n || c.of[1].n || c.of[2].n || c.st.n; }
EX(rgOut) const void* rgOut(RoadTiles* g) { const RoadTiles::Arrays* A = g->arrays(); if (!A) return 0; packJob(1, A->p, A->n); return &PK; }
EX(rgHere) u8* rgHere(RoadTiles* g) { RoadTiles::Arrays* A = g->arrays(); return A ? RoadTiles::here(1, A) : 0; }
// (tools and tests: any roads, structures, junction boxes and plazas as a job: L, one after another, n of each. here: run, its answer in the heap)
EX(rgAny) const void* rgAny(RoadTiles* g, const i32* L, const i32* n, int near, int here) {
  Row<i32> r[4] = {}; for (int c = 0; c < 4; c++) for (int k = 0; k < n[c]; k++) r[c].push(*L++); Row<u8> lean = {}; for (int k = 0; k < r[0].n; k++) { double b[4]; lean.push(g->boxOf(ROADS, r[0].p[k], b)); } const i32* N = near < 0 ? g->nIds : g->nIds + g->nNear[near]; const int nn = near < 0 ? g->nNear[g->nt] : g->nNear[near + 1] - g->nNear[near];
  RoadTiles::Arrays* A = g->tileArrays(r[0], lean.p, r[1], N, nn, r[2], r[3]); for (auto& v : r) hfree(v.p); hfree(lean.p); if (!A) return 0; if (here) return RoadTiles::here(1, A); packJob(1, A->p, A->n); return &PK; }
// ---- to be drawn
// (tests: one with nothing but blocks of another's making)
EX(rgBare) RoadTiles* rgBare() { RoadTiles* g = (RoadTiles*)halloc(sizeof(RoadTiles)); memset((void*)g, 0, sizeof *g); g->nt = 64; g->t = (RoadTiles::Tile*)halloc(g->nt * sizeof(RoadTiles::Tile)); memset((void*)g->t, 0, g->nt * sizeof(RoadTiles::Tile)); return g; }
EX(rgGive) void rgGive(RoadTiles* g, int tile, u8* block, int who) { g->news.push({tile, g->news.n, block, (u8)who}); }
EX(rgLight) void rgLight(RoadTiles* g, int tile, int n, const float* P, const float* H) { RoadTiles::Placing L = {}; for (int i = 0; i < n * 4; i++) L.p.push(P[i]); for (int i = 0; i < n * 3; i++) L.h.push(H[i]); g->lit(tile, L); hfree(L.p.p); hfree(L.h.p); }
EX(rgFresh) int rgFresh(RoadTiles* g, int who) { return g->fresh(who); }
EX(rgTold) const i32* rgTold(RoadTiles* g) { return g->told.p; }
EX(rgTook) void rgTook(RoadTiles* g, int who) { g->took(who); }
// (tools: a tile: its middle, whether it's built, how many roads, junctions and plazas it has, how many it left out, its posts; a list of its)
EX(rgTile) const double* rgTile(RoadTiles* g, int i) { const RoadTiles::Tile& s = g->t[i]; const double V[8] = {s.x, s.z, (double)s.built, (double)s.n[0], (double)s.n[1], (double)s.n[2], (double)s.left.n, (double)s.nLamp}; memcpy(FL.O, V, 64); return FL.O; }
EX(rgOf) const i32* rgOf(RoadTiles* g, int i, int c) { return g->of[c] + g->t[i].at[c]; }
EX(rgLeft) int rgLeft(RoadTiles* g, int i, int k) { const RoadTiles::Left& l = g->t[i].left.p[k]; return l.kind << 28 | l.i; }
EX(rgPosts) const float* rgPosts(RoadTiles* g, int i) { return g->t[i].poles; }
EX(rgJunctionsAt) const double* rgJunctionsAt(RoadTiles* g, int k) { FL.O[0] = g->nStart[k]; FL.O[1] = g->nStart[k + 1]; return g->nJ; }
// heights a worker has none for (x, z, what: roads.h asks) from the page's ground
EX(roadHeights) void roadHeights(const double* Q, int n, double* o) { for (int k = 0; k < n; k++, Q += 3) { if (Q[2] == 2) { o[k] = GND.rs && rQ(*GND.rs, Q[0], Q[1]) && GND.rs->nIn > 1; continue; } double h = Q[2] == 1 ? meshH(GND, Q[0], Q[1]) : gridAt(Q[0], Q[1]); o[k] = h == h || Q[2] == 0 ? h : outside(Q[0], Q[1]); } }
}
