// What makes the trees and the grass round the camera come: which cells are wanted, who makes the next (here, in what is left of the frame's share, or a stream worker, through the one queue:
// queue.h), and their fixed trees. The cells and how they are drawn: grove.h; what grows in one: woods.h. src/flora.js is the page's side: it hands over the plants' models, the street trees' file
// and the outer tiles, and does what living.h asks. A Flora is the session's, like its cells; its frame is run in the World's place, whose ground it stands on.
//  - a cell near the camera has all its candidates (dense), a far one the first few of the same, those between them twice as many a level. Each tree has a distance of its own that it is seen from,
//    and grows out of the ground there (grove.h far(), octimp_low.mat): a cell is at its level before any of the trees that level adds can be seen, so that no square of forest comes at once
//  - fixed trees: a city's street trees (its survey: assets/real/<id>/trees.bin.gz), where the new roads' squares have their own planted trees those instead, and what is added by hand (palms).
//    They come after the World is built, and their cells are made again with them
//  - past the trees' own reach (where the far canopy has risen out of the ground) cells have their street trees only
//  - a cell a worker can't make comes back, and is made here
#pragma once
#include "living.h"
#include "grove.h"
#include "canopy.h"
#include "woods.h"
#include "queue.h"
#include "jobKinds.h"
#include "squareStream.h"
namespace game { namespace flora {
using grove::Grove; using grove::Lawn; using woods::CELL;
// by the picture's detail: candidates in a dense cell, in a far one; m to where cells are dense, to where there are any; from where a tree is its picture; within which it is the detailed model
// (with shadows a shadow-casting one; Low has none); ms a frame; most models at once; then the grass: how far, tufts a m2, from how high up there is any; last, from where it is the middle model (0: none), half the leaf cards: with it the models reach further (#878; Low and Medium by what the tablet stands inside a forest: 270 and 310 m cost it 8 frames a second, all of it cards over cards)
struct Tier { double cand, base, dense, far, lo, near, budget, models, grass, per, agl, mid; };
static const Tier TIERS[4] = {
  {woods::OPEN_C, 40, 2500, 12000, 200, 0, 2, 0, 0, 0, 0, 140}, {1000, 60, 2000, 13000, 220, 50, 3, 0, 90, 1 / 1.2, 120, 150}, {2000, 150, 3200, 16000, 700, 160, 5, 14000, 110, 1 / 0.55, 200, 320}, {2800, 240, 4200, 19000, 1200, 220, 7, 24000, 150, 1 / 0.4, 260, 450}};
// (m) a city's street trees reach this far at every quality: to the detailed ground's edge (fine 0.9 km, loaded 2.5 km); the far canopy past it has the parks and woods, not the streets
static const double STREET_R = 2500, MOVED = 150, FIRST_MS = 40, GRASS_MS = 2.5, CS = 16;
static const int BATCH = 32, JOBS = 3, GRASS = 32, AHEAD = 48; // (cells a job (32: what a Job holds), jobs at once: a job goes out once a frame, so these are what says how soon a place has its trees: 16 and 2 took 7 s round Lauterbrunnen, 32 and 3 take 4 (#1073); cells of grass a job; new ones of those a step under the test stepper)
enum { TREES = 1, TUFTS_ = 2 }; // (whose turn for a worker it is: queue.h Ask.what)
enum { STEPPED = 1, DRAWN = 2 };

struct Fixed { i32 i, j, next, made, n, far; double* d; }; // (a cell's fixed trees: x, z, scale, variant each; far: how many of them the far layer has too, -1 all)
struct Street { u8* file; i32 C; const i16 *ci, *cj; const u32* start; const u16 *x, *z; const u8* d; i32 *at, i0, j0, w; }; // (the survey: tools/realworld/streettrees.py. x, z: cm from the cell's corner; d: the trunk, inches; at: which of its cells is at i, j, -1 none. Two of them: the city's own count of its streets, and what that leaves out, the yards and the towns round it: tools/bake/yardtrees.py)
struct Job { i32 n, grass, m, k[GRASS]; u8 dense[GRASS], only[GRASS]; }; static_assert(BATCH <= GRASS, "a Job has room for GRASS cells");
struct Back { Job j; i32* t; float* f; i32 at; }; // (trees back from a worker, not all taken in yet)
struct Slots { Vec<const void*> p; Vec<i32> n, bytes; void add(const void* a, int m, int size) { p.push(a); n.push(m); bytes.push(size); } // (arrays into one block: src/jobsK.js block)
  u8* pack(int& len) { int o = (p.n * 8 + 15) & ~15; const int h = o; for (int k = 0; k < p.n; k++) if (n[k]) o = (o + n[k] * bytes[k] + 15) & ~15; u8* b = azero<u8>(o); i32* H = (i32*)b; int at = h; for (int k = 0; k < p.n; k++) if (n[k]) { H[k * 2] = at; H[k * 2 + 1] = n[k]; memcpy(b + at, p[k], n[k] * bytes[k]); at = (at + n[k] * bytes[k] + 15) & ~15; } len = o; return b; } };

static int houseRoom(float* D, int n, const float* size), lakeRoom(float* D, int n); // (placeTrees.h)
struct Flora {
  Grove* G; Lawn* L; Tier T; double wl; i32 perf, planned, begun, missed, on, planted, far; double ax, ay, az, cellMs, R, k, kAt;
  i32 nV, aged; float* size; double* tall; Row<i32> kinds[3]; // (size: a variant's crown and height for who stands too close, 0 a stone; tall: its height; kinds: the street species' variants: young, grown, old; aged 0: one list for all, in the second)
  Street S[2]; Row<Fixed> fixed; i32 head[1024];
  queue::JobQueue* Q; i32 gen; Row<Job> jobs; Row<Back> backs;

  // ---- fixed trees
  Fixed& cellOf(int i, int j) { const u32 h = ((u32)i * 73856093u ^ (u32)j * 19349663u) >> 6 & 1023; for (int k = head[h]; k >= 0; k = fixed.p[k].next) if (fixed.p[k].i == i && fixed.p[k].j == j) return fixed.p[k]; AtHome a; fixed.push({i, j, head[h], 0, 0, -1, 0}); head[h] = fixed.n - 1; return fixed.p[fixed.n - 1]; }
  void forget(Fixed& c) { hfree(c.d); c.d = 0; c.n = c.made = 0; c.far = -1; }
  static double* trees(Vec<double>& V, double x, double z, double s, double v) { double* o = V.add(4); o[0] = x; o[1] = z; o[2] = s; o[3] = v; return o; }
  // the survey's trees of a cell. How big from the trunk: a young model for a thin one (3 in: about two thirds of it), an old one for a thick, each scaled within its age (#600: a 3 in trunk 4-8 m, a
  // 12 in one 11-18 m, an old 20-30 in plane 20-23 m)
  bool counted() const { return S[0].file || S[1].file; }
  void surveyed(const Street& S, int i, int j, Vec<double>& V) const {
    if (!S.file || i < S.i0 || j < S.j0 || i - S.i0 >= S.w || j - S.j0 >= S.w) return; const int c = S.at[(i - S.i0) * S.w + j - S.j0]; if (c < 0) return;
    for (u32 q = S.start[c]; q < S.start[c + 1]; q++) {
      const u32 h = (u32)S.x[q] * 73856093u ^ (u32)S.z[q] * 19349663u; const double D = S.d[q], e = 0.92 + (h % 17) / 100.0; int a = 1; double s = lo(1, 0.6 + 0.03 * D); if (!aged) s = lo(1, 0.45 + 0.03 * D); else if (D < 6 && kinds[0].n) { a = 0; s = 0.45 + 0.07 * D; } else if (D >= 18 && kinds[2].n) { a = 2; s = lo(1, 0.8 + 0.008 * D); }
      trees(V, i * CELL + S.x[q] / 100.0, j * CELL + S.z[q] / 100.0, s * e, kinds[a].p[(h >> 5) % kinds[a].n]); }
  }
  static bool parted(double x, double z) { const squares::Slot* s = squares::slotAt(x, z); return s && (s->is & 4); }
  const Fixed& fixedOf(int i, int j) {
    Fixed& c = cellOf(i, j); if (c.made || !(counted() || planted) || !kinds[1].n) return c; Vec<double> V, all, more; surveyed(S[0], i, j, all); surveyed(S[1], i, j, more); if (!planted) V = all; else {
      for (int k = 0; k < all.n; k += 4) if (!parted(all[k], all[k + 1])) memcpy(V.add(4), all.p + k, 32); int most = 512, n; double* o; for (;; most = n) { o = anew<double>(most * 5); n = placed::trees(i * CELL, j * CELL, (i + 1) * CELL, (j + 1) * CELL, o, most); if (n <= most) break; }
      struct Own { i32 at; u32 by; }; Own* w = anew<Own>(n + 1); for (int k = 0; k < n; k++) w[k] = {k, (u32)((u64)o[k * 5 + 4] * 7919 % 65521)}; msort(w, n, [](const Own& a, const Own& b) { return a.by < b.by; }); // (in no order of place: a cell's first ones are what is seen of it from far)
      for (int k = 0; k < n; k++) { const double* t = o + w[k].at * 5; const int a = aged ? t[3] == 'y' && kinds[0].n ? 0 : t[3] == 'o' && kinds[2].n ? 2 : 1 : 1, v = kinds[a].p[(u64)t[4] % kinds[a].n]; trees(V, t[0], t[1], t[2] / tall[v], v); } }
    c.made = 1; const int n = V.n / 4, m = more.n / 4, a = (n + 2) / 3, b = (m + 2) / 3; c.n = n + m; /* (a third of each, at random, in a far cell, one kind among the other: woods.h ends; the bakes shuffle each cell's) */
    if (c.n) { AtHome h; double* o = c.d = (double*)halloc(c.n * 32); const auto put = [&](const Vec<double>& v, int from, int to) { if (to > from) memcpy(o, v.p + from * 4, (to - from) * 32); o += (to - from) * 4; }; for (int i = 0, j = 0; i < a || j < b;) if (j == b || (i < a && i * b <= j * a)) { put(V, i, i + 1); i++; } else { put(more, j, j + 1); j++; } put(V, a, n); put(more, b, m); c.far = a + b; } return c;
  }
  void add(double x, double z, double s, int v) {
    const int i = (int)fl(x / CELL), j = (int)fl(z / CELL); areset(); fixedOf(i, j); Fixed& c = cellOf(i, j); AtHome a; c.made = 1; double* d = (double*)halloc((c.n + 1) * 32); memcpy(d, c.d, c.n * 32); hfree(c.d); c.d = d; d += c.n++ * 4; d[0] = x; d[1] = z; d[2] = s; d[3] = v;
    G->redo(i * CELL + 1, j * CELL + 1, (i + 1) * CELL - 1, (j + 1) * CELL - 1); planned = 0;
  }
  // a survey's file is in (k: which of them): which cells have street trees (the squares' own too), and all of them made again
  int survey(u8* b, u32 n, int which) {
    AtHome a; Street& S = this->S[which]; if (S.file || n < 12 || b[0] != 'S' || b[1] != 'T' || b[2] != 'R' || b[3] != '1') { hfree(b); return 0; } i32 C; memcpy(&C, b + 4, 4); if (C < 0 || (u64)C * 8 + 12 > n) { hfree(b); return 0; } S = {}; S.file = b; S.C = C; S.ci = (const i16*)(b + 8); S.cj = S.ci + C; S.start = (const u32*)(S.cj + C); const u32 N = S.start[C]; if ((u64)C * 8 + 12 + (u64)N * 5 > n) { hfree(b); S = {}; return 0; }
    S.x = (const u16*)(S.start + C + 1); S.z = S.x + N; S.d = (const u8*)(S.z + N); int i0 = 1 << 30, j0 = i0, i1 = -i0, j1 = -i0; auto over = [&](auto f) { for (int q = 0; q < 2; q++) for (int k = 0; k < this->S[q].C; k++) f(this->S[q].ci[k], this->S[q].cj[k], k, q);
      if (planted) for (int q = 0; q < MAP.na * MAP.nc; q++) if (MAP.s[q].is & 4) { const double x0 = (MAP.a0 + q % MAP.na) * squares::SIDE_M, z0 = (MAP.c0 + q / MAP.na) * squares::SIDE_M; for (int i = (int)fl(x0 / CELL); i * CELL < x0 + squares::SIDE_M; i++) for (int j = (int)fl(z0 / CELL); j * CELL < z0 + squares::SIDE_M; j++) f(i, j, -1, 0); } };
    over([&](int i, int j, int, int) { if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j; }); if (i1 < i0) return 1; const int w = (int)hi(i1 - i0, j1 - j0) + 1; for (Street& Z : this->S) { Z.i0 = i0; Z.j0 = j0; Z.w = w; hfree(Z.at); Z.at = (i32*)halloc(w * w * 4); memset(Z.at, 255, w * w * 4); }
    hfree(G->street); G->street = (u8*)halloc(w * w); memset(G->street, 0, w * w); G->si = i0; G->sj = j0; G->sw = w; over([&](int i, int j, int k, int q) { const int e = (i - i0) * w + j - j0; G->street[e] = 1; if (k >= 0) this->S[q].at[e] = k; });
    for (int k = 0; k < fixed.n; k++) forget(fixed.p[k]); G->redo(-INF, -INF, INF, INF); planned = 0; return 1;
  }
  // a square's own trees came in, or went: the cells it reaches into made again
  void plant(double x0, double z0, double x1, double z1) { if (!kinds[1].n) return; for (int i = (int)fl(x0 / CELL); i * CELL < x1; i++) for (int j = (int)fl(z0 / CELL); j * CELL < z1; j++) forget(cellOf(i, j)); AtHome a; G->redo(x0, z0, x1, z1); planned = 0; }

  // ---- cells made, here or by a worker
  // a cell's trees as they were made (D: n of them, its far ones first, those only seen near last), less those with no room among the decks and piers of the new roads, in a house or in a lake
  void take(int k, int job, float* D, int n, int nBase, int nRest, int dense, int only) {
    if (n && (partRoom(D, n, size) | houseRoom(D, n, size) | lakeRoom(D, n))) { int m = 0, a = 0, b = 0; for (int q = 0; q < n; q++) if (D[q * woods::STRIDE + 3] != 0) { if (m != q) memcpy(D + m * woods::STRIDE, D + q * woods::STRIDE, woods::STRIDE * 4); m++; a += q < nBase; b += q >= n - nRest; } n = m; nBase = a; nRest = b; }
    AtHome a; G->put(k, job, D, n, nBase, nRest, dense, only);
  }
  void make(int k) {
    areset(); const grove::Cell c = G->C[k]; const Fixed& X = fixedOf(c.ci, c.cj); const int t = G->tileOf(c); double q[5]; const float* H = 0; if (t > 0) { const grove::Land& l = G->land.p[t - 1]; q[0] = l.x0; q[1] = l.z0; q[2] = l.st; q[3] = l.n; q[4] = l.segs; H = l.H; }
    iptr at[3]; const int n = woods::woodsMake(c.ci, c.cj, c.dist, c.want << 2 | (c.only ? 2 : 0), X.d, X.n, X.far < 0 ? X.n : X.far, q, H, at); take(k, 0, (float*)at[0], (int)hi(n, 0), (int)at[1], (int)at[2], c.want, c.only);
  }
  // the ground's own colour over cells (woods.h HUES) (the picture's, on the page), and on the new roads' ground the grass that is painted there
  enum { HUED = woods::HUES * woods::HUES };
  void colours(const int* k, int m, double* cc) {
    static double q[GRASS * HUED * 5]; const int n = m * HUED; for (int e = 0; e < n; e++) { const grove::Plot& c = L->P[k[e / HUED]]; const int i = e % HUED; q[e * 2] = (c.ci + i % woods::HUES / (woods::HUES - 1.)) * CS; q[e * 2 + 1] = (c.cj + i / woods::HUES / (woods::HUES - 1.)) * CS; } m_living(L_COLOURS, (double)(uptr)q, n, 0, 0);
    static const double VERGE[3] = {0.07, 0.1, 0.034}; for (int e = 0; e < n; e++) { double* c = q + n * 2 + e * 3; if (squares::here(q[e * 2], q[e * 2 + 1]) && !squares::country(q[e * 2], q[e * 2 + 1])) { const double l = 0.75 + 0.9 * (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]); for (int i = 0; i < 3; i++) c[i] += (VERGE[i] * l - c[i]) * 0.85; } else { const double v = 1 - smooth(0.08, 0.3, 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]); c[0] *= 1 + 0.05 * v; c[1] *= 1 + 0.02 * v; c[2] *= 1 - 0.2 * v; /* (ground_real.glsl realGround) */ } memcpy(cc + e * 3, c, 24); }
  }
  void tufts(int k) {
    double cc[HUED * 3]; colours(&k, 1, cc); areset(); const grove::Plot& c = L->P[k]; iptr at[9]; woods::grassMake(c.ci, c.cj, cc, at); i32 n[3], m = 0; for (int q = 0; q < 3; q++) m += n[q] = (i32)at[q * 3 + 2]; float *r = anew<float>(m * 12 + 1), *w = r, b[18]; for (int q = 0; q < 3; q++) { memcpy(w, (const void*)at[q * 3], n[q] * 48); w += n[q] * 12; memcpy(b + q * 6, (const void*)at[q * 3 + 1], 24); }
    sown(k, 0, n, r, b);
  }
  // (nothing grows through a house, nor through a porch beside one: 2.6 m deep, kern/village.h veranda)
  static void indoors(const grove::Plot& c, i32* n, float* r) {
    if (WDS.parks || n[0] + n[1] + n[2] == 0) return; const Row<Upright>& W = HITS.walls((c.ci + 0.5) * CS, (c.cj + 0.5) * CS, 15); if (!W.n) return; const double m = WDS.biome == 2 ? 2.9 : 0.4; float* to = r;
    for (int k = 0; k < 3; k++) { int left = 0; for (int q = 0; q < n[k]; q++, r += 12) { bool in = false; for (int i = 0; i < W.n && !in; i++) { const Upright& b = W.p[i]; const double dx = r[0] - b.x, dz = r[2] - b.z; in = r[1] < b.y1 && r[1] > b.y0 - 3 && ab(dx * b.ux + dz * b.uz) < b.hl + m && ab(dx * b.uz - dz * b.ux) < b.hw + m; } if (in) continue; if (to != r) memcpy(to, r, 48); to += 12; left++; } n[k] = left; }
  }
  void sown(int k, int job, const i32* n, const float* r, const float* b) { grove::Plot& c = L->P[k]; if (!c.on || c.have || c.job != job) return; i32 m[3] = {n[0], n[1], n[2]}; indoors(c, m, (float*)r); AtHome a; L->put(c, m, r, b); }

  // ---- the workers'. What a job holds: jobs.cpp JOB_CELLS, JOB_TUFTS
  // the rows of the place's two big tables that a square of side s at (x0, z0) can reach, into V; which they are: n[0..7]
  static void rows(Slots& V, i32* n, double x0, double z0, double s, bool forest) {
    const woods::Part& A = WDS.all; const double C = WDS.roadC; const int i0 = (int)hi(A.i0, fl(x0 / C) - 1), j0 = (int)hi(A.j0, fl(z0 / C) - 1), ni = (int)hi(0, lo(A.i0 + A.ni, fl((x0 + s) / C) + 2) - i0), nj = (int)hi(0, lo(A.j0 + A.nj, fl((z0 + s) / C) + 2) - j0); n[0] = i0; n[1] = j0; n[2] = ni; n[3] = nj; n[4] = n[5] = n[6] = n[7] = 0;
    if (ni && nj) { i32* st = anew<i32>(ni * nj + 1); int k = 0; for (int j = 0; j < nj; j++) { const i32* a = A.start + (j0 + j - A.j0) * A.ni + i0 - A.i0; for (int i = 0; i < ni; i++) st[j * ni + i] = k + a[i] - a[0]; k += a[ni] - a[0]; } st[ni * nj] = k;
      float* d = anew<float>(k * 3 + 1); k = 0; for (int j = 0; j < nj; j++) { const i32* a = A.start + (j0 + j - A.j0) * A.ni + i0 - A.i0; memcpy(d + k * 3, A.d + a[0] * 3, (a[ni] - a[0]) * 12); k += a[ni] - a[0]; } V.add(st, ni * nj + 1, 4); V.add(d, k * 3, 4); }
    else { V.add(0, 0, 4); V.add(0, 0, 4); }
    if (forest && A.cover) { const double q = WDS.cn / WDS.csize; const int m = WDS.cn, a0 = (int)hi(0, fl((x0 - WDS.cx - 8) * q)), b0 = (int)hi(0, fl((z0 - WDS.cz - 8) * q)), a1 = (int)lo(m, fl((x0 + s - WDS.cx + 8) * q) + 1), b1 = (int)lo(m, fl((z0 + s - WDS.cz + 8) * q) + 1);
      if (a1 > a0 && b1 > b0) { const int w = a1 - a0, h = b1 - b0; n[4] = a0; n[5] = b0; n[6] = w; n[7] = h; u8* o = anew<u8>(w * h); for (int b = 0; b < h; b++) memcpy(o + b * w, A.cover + (b0 + b) * m + a0, w); V.add(o, w * h, 1); return; } }
    V.add(0, 0, 1);
  }
  u8* treesJob(const int* k, int m, int& len) {
    Slots V; i32* c1 = anew<i32>(1); *c1 = m; V.add(c1, 1, 4); double* far = anew<double>(m);
    for (int q = 0; q < m; q++) { const grove::Cell& c = G->C[k[q]]; i32* n = azero<i32>(13); V.add(n, 13, 4); rows(V, n, c.ci * CELL, c.cj * CELL, CELL, !c.only); const Fixed& X = fixedOf(c.ci, c.cj); n[8] = c.ci; n[9] = c.cj; n[10] = c.want << 2 | (c.only ? 2 : 0); n[11] = X.n; n[12] = X.far < 0 ? X.n : X.far; V.add(X.d, X.n * 4, 8); far[q] = c.dist; }
    V.add(far, m, 8); return V.pack(len);
  }
  u8* grassJob(const int* k, int m, const double* cc, int& len) {
    Slots V; i32* c1 = anew<i32>(1); *c1 = m; V.add(c1, 1, 4); for (int q = 0; q < m; q++) { const grove::Plot& c = L->P[k[q]]; i32* n = azero<i32>(10); V.add(n, 10, 4); rows(V, n, c.ci * CS, c.cj * CS, CS, true); n[8] = c.ci; n[9] = c.cj; V.add(cc + q * HUED * 3, HUED * 3, 8); } V.add(0, 0, 8); return V.pack(len);
  }
  // cells to a free worker (false: there is none)
  bool send(const int* k, int m, bool grass) {
    int n; { AtHome a; n = Q->ask(gen, {grass ? TUFTS_ : TREES, 1, grass ? 1 : JOBS, 0, -1, 0}, p_clock()); } if (!n) return false; const int w = Q->worker(n); m_living(L_READY, w, 0, 0, 0); static double cc[GRASS * HUED * 3]; if (grass) colours(k, m, cc); areset(); int len; u8* b = grass ? grassJob(k, m, cc, len) : treesJob(k, m, len);
    Job j = {}; j.n = n; j.grass = grass; j.m = m; for (int q = 0; q < m; q++) { j.k[q] = k[q]; if (grass) L->P[k[q]].job = n; else { const grove::Cell& c = G->C[k[q]]; j.dense[q] = c.want; j.only[q] = c.only; AtHome a; G->sent(k[q], n); } } { AtHome a; jobs.push(j); } m_living(L_SEND, n, grass ? JOB_TUFTS : JOB_CELLS, (double)(uptr)b, len); return true;
  }
  // an answer (t, f: jobs.cpp; ours now): grass is taken in at once, trees in a frame's share
  void back(int n, i32* t, float* f) {
    int e = 0; while (e < jobs.n && jobs.p[e].n != n) e++; if (e == jobs.n) { hfree(t); hfree(f); return; } const Job j = jobs.p[e]; jobs.cut(e); Q->done(n); if (!j.grass) { AtHome a; backs.push({j, t, f, 0}); return; }
    for (int q = 0; q < j.m; q++) { const i32* c = t + q * 5; if (c[0] < 0) { grove::Plot& p = L->P[j.k[q]]; if (p.on && p.job == n) { p.job = 0; p.no = 1; } } else sown(j.k[q], n, c + 1, f + c[4], f + c[4] + (c[1] + c[2] + c[3]) * 12); } hfree(t); hfree(f);
  }
  void giveBack(int k, int job, bool no) { grove::Cell& c = G->C[k]; if (!c.on || c.job != job) return; if (no) c.no = 1; AtHome a; G->back(k); }
  void install() { Back& b = backs.p[0]; const int q = b.at++; const i32* c = b.t + q * 5; if (c[0] < 0) giveBack(b.j.k[q], b.j.n, true); else take(b.j.k[q], b.j.n, b.f + c[3], c[0], c[1], c[2], b.j.dense[q], b.j.only[q]); if (b.at >= b.j.m) { hfree(b.t); hfree(b.f); backs.cut(0); } }
  // the workers given up, or there are some: what's in them is made here again
  void lanes(queue::JobQueue* q, int g) { Q = q; gen = g; for (int k = 0; k < backs.n; k++) { hfree(backs.p[k].t); hfree(backs.p[k].f); } backs.n = jobs.n = 0; if (L) for (grove::Plot& c : L->P) c.job = 0; AtHome a; for (int k = 0; k < G->live.n; k++) if (G->C[G->live.p[k]].job) G->back(G->live.p[k]); }

  // ---- a frame
  bool near(const grove::Plot& c) const { const double a = -GND.half + 20, b = -GND.half + GND.hR * GND.hStep - 20; return c.ci * CS > a && c.cj * CS > a && (c.ci + 1) * CS < b && (c.cj + 1) * CS < b; } // (a worker has the ground there)
  void grassFrame(double x, double y, double z, int how) {
    missed = 0; if (!L || !(how & DRAWN)) return; on = perf < 2 && y - hi(woods::heightAt(x, z), wl) < T.agl; if (!on) return; R = T.grass * (perf >= 1 ? 0.7 : 1); queue::Slice s = {p_clock(), GRASS_MS, AHEAD, (how & STEPPED) != 0}; if (s.step) for (grove::Plot& c : L->P) c.job = 0;
    int k[GRASS], m = 0, n; { AtHome a; n = L->look(x, z, R); } for (int q = 0; q < n; q++) { const int e = L->out.p[q]; if (Q && !s.step && !L->P[e].no && near(L->P[e])) { if (m < GRASS) k[m++] = e; continue; } if (!s.more(p_clock())) break; tufts(e); } if (m && !send(k, m, true)) missed = 1;
  }
  // the camera there; canopy: how far off the far canopy begins (INF: there is none); ms: this frame's share, NaN: as the budget has it
  void frame(double x, double y, double z, double canopy, double ms, int how, queue::Budget* B) {
    const double to = perf >= 2 ? 0.6 : 1; if (!k || !begun) k = kAt = to; k += clampd(to - k, -0.004, 0.004); if (ab(k - kAt) > 0.03 || (k == to && kAt != to)) planned = 0; // (less far where the frames are slow: over a hundred frames, not at once)
    G->full = T.dense * k; G->end = lo((T.far + canopy::RISE) * k, canopy + canopy::RISE); if ((canopy < INF) != far) { far = canopy < INF; planned = 0; } if (!planned || (x - ax) * (x - ax) + (y - ay) * (y - ay) + (z - az) * (z - az) > MOVED * MOVED) { planned = 1; kAt = k; ax = x; ay = y; az = z; const double Rf = G->end + grove::AHEAD_M; AtHome a; G->plan(x, z, T.dense * k, Rf, counted() ? hi(Rf, STREET_R * k) : Rf); }
    // (the grass found every worker taken last frame: it asks before the trees, so the two take turns. With one worker to share, the trees asking first every frame, no grass came till every
    // tree was made: 10,000 cells, 16 a frame)
    const bool first = missed, stepped = how & STEPPED; if (first) grassFrame(x, y, z, how); const double t1 = p_clock();
    const double most = ms == ms ? ms : !begun ? FIRST_MS : B && G->left(INF) ? B->grant(queue::B_FLORA, t1, T.budget, stepped) : T.budget; begun = 1; // (the first frame's: behind the loading screen)
    // a cell is only started if it should fit in what's left (one always is): going over by a whole cell is what made a streaming frame miss the display's refresh. Under the test stepper: 2 a ms
    int c[BATCH], n = 0, done = 0; while (backs.n && p_clock() - t1 < most) install();
    while (stepped ? done < most * 2 : p_clock() - t1 + (done ? cellMs : 0) < most) {
      int e; { AtHome a; e = G->next(); } if (e == -1) break; if (e < 0) continue; if (Q && !stepped && !G->C[e].no) { c[n++] = e; if (n == BATCH) { if (!send(c, n, false)) break; n = 0; } continue; } // (none free: the rest wait)
      const double a = p_clock(); make(e); done++; cellMs += (p_clock() - a - cellMs) * 0.2; }
    if (n && (n == BATCH || !send(c, n, false))) while (n--) giveBack(c[n], 0, false); if (B) B->spent(queue::B_FLORA, p_clock()); if (!first) grassFrame(x, y, z, how);
  }
  void end() { lanes(0, 0); for (int k = 0; k < fixed.n; k++) hfree(fixed.p[k].d); void* all[] = {S[0].file, S[0].at, S[1].file, S[1].at, fixed.p, jobs.p, backs.p, size, tall, kinds[0].p, kinds[1].p, kinds[2].p, this}; for (void* p : all) hfree(p); }
};
} }
EX(gnTier) const double* gnTier(int q) { return (const double*)&game::flora::TIERS[q]; }
// n: the picture's detail, variants, whether the squares have trees of their own, street species: how many young, grown, old, whether by age, then their variants; v: a variant's crown, its height, 1 a stone
EX(gnNew) game::flora::Flora* gnNew(grove::Grove* G, grove::Lawn* L, const i32* n, const double* v, double water) {
  using namespace game; AtHome a; flora::Flora* F = (flora::Flora*)halloc(sizeof(flora::Flora)); memset((void*)F, 0, sizeof *F); F->G = G; F->L = L; F->T = flora::TIERS[n[0]]; G->base = F->T.base; G->cand = F->T.cand; for (G->top = 1; G->base * (1 << G->top) < G->cand;) G->top++; F->nV = n[1]; F->planted = n[2]; F->aged = n[6]; F->wl = water; F->cellMs = 1; F->R = F->T.grass; memset(F->head, 255, sizeof F->head);
  F->size = (float*)halloc(F->nV * 8 + 8); F->tall = (double*)halloc(F->nV * 8 + 8); for (int k = 0; k < F->nV; k++, v += 3) { F->tall[k] = v[1]; F->size[k * 2] = v[2] ? 0 : (float)v[0]; F->size[k * 2 + 1] = v[2] ? 0 : (float)v[1]; } const i32* s = n + 7; for (int q = 0; q < 3; q++) for (int k = 0; k < n[3 + q]; k++) F->kinds[q].push(*s++); return F;
}
EX(gnEnd) void gnEnd(game::flora::Flora* F) { F->end(); }
EX(gnSurvey) int gnSurvey(game::flora::Flora* F, u8* b, u32 n, int which) { return F->survey(b, n, which); } // (b: ours now; which: 0 the streets, 1 the yards. 0: not such a file)
EX(gnPlant) void gnPlant(game::flora::Flora* F, double x0, double z0, double x1, double z1) { F->plant(x0, z0, x1, z1); }
EX(gnAdd) void gnAdd(game::flora::Flora* F, double x, double z, double scale, int variant) { F->add(x, z, scale, variant); }
// new ground came in over a box: its trees made again on it, the old ones drawn till then; and the grass, on the new roads' ground (whose streets aren't where the old network has them)
EX(gnRedo) void gnRedo(game::flora::Flora* F, double x0, double z0, double x1, double z1) { using namespace game; AtHome a; F->G->redo(x0, z0, x1, z1); if (F->L && squares::here(x0 + 1, z0 + 1)) lwRedo(F->L, x0, z0, x1, z1); }
EX(gnReset) void gnReset(game::flora::Flora* F) { AtHome a; F->G->clear(); F->planned = 0; }
EX(gnAgain) void gnAgain(game::flora::Flora* F, int perf) { if (perf >= 0) F->perf = perf; F->planned = 0; } // (which cells are wanted worked out again)
EX(gnLanes) void gnLanes(game::flora::Flora* F, game::queue::JobQueue* Q, int gen) { F->lanes(Q, gen); }
EX(gnBack) void gnBack(game::flora::Flora* F, int n, i32* t, float* f) { F->back(n, t, f); }
EX(gnFrame) double gnFrame(game::flora::Flora* F, double x, double y, double z, double canopy, double ms, int how, game::queue::Budget* B) { F->frame(x, y, z, canopy, ms, how, B); return F->on ? F->R : -F->R; } // (-> how far the grass reaches, less than 0: none is seen)
// (tests) what a job of these cells would be: k: their places (grass: cc: their corners' colours); O: where it is, its bytes
EX(gnJob) void gnJob(game::flora::Flora* F, const i32* k, int m, const double* cc) { int len; u8* b = cc ? F->grassJob(k, m, cc, len) : F->treesJob(k, m, len); FL.O[0] = (double)(uptr)b; FL.O[1] = len; }
EX(gnFixed) int gnFixed(game::flora::Flora* F, int i, int j) { const auto& c = F->fixedOf(i, j); FL.O[0] = (double)(uptr)c.d; FL.O[1] = c.far; return c.n; }
