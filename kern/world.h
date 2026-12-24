// What the game stands on and runs into, asked one point at a time by the flight model and the page (kern/game.cpp): the ground
// (ground.h) with what World.groundAt lays over it (the launch pad, bridge decks and tunnel floors, the baked layout, water, plazas,
// the airfield's paving), and the built structures' triangles (ramps, helipads, docks: collide.js CollisionMesh). The answers are
// those the page's JavaScript gave (tools/test/ref/collide.js, ground.js), to the bit but where a point lies on the edge two
// triangles share.
// How each thing is found, so that a question costs what is there and not what the place holds:
//  - a deck or tunnel: its own list of segments a cell (most cells have none; it used to look through every road of the cell)
//  - a chunk of the layout: put in the first time something stands there (m_chunk), its triangles in cells of 4 m
//  - rivers and plazas: cells of 100 and 64 m listing only what reaches them
//  - a structure: outside its box at once, then its own grid of 4 m cells
#pragma once
#include "ground.h"
#include "vec.h"
namespace game { /* (its own names: the ground's module holds the road builder's too) */
enum { T_RUNWAY, T_SAND, T_ROCK, T_GRASS, T_SLICK, T_WATER, T_SNOW }; // (the first five: collide.js SURFACES)
static const V3 UP = {0, 1, 0};

// Calls out to the page. It can call back in for work of its own (a chunk put in lays the lanes over it again), which starts the arena
// afresh: the job that asked has its own set aside meanwhile, and the page's gets another.
struct Aside {
  static inline Slab* spare = 0; Slab *f, *c; uptr a, e;
  Aside() : f(aFirst), c(aCur), a(aAt), e(aEnd) { aFirst = aCur = spare; spare = 0; aAt = aEnd = 0; if (aFirst) aOpen(aFirst); }
  ~Aside() { if (spare) atrim(); else spare = aFirst; aFirst = f; aCur = c; aAt = a; aEnd = e; }
};
#define PAGE_ASK(T, n, P, A) static inline T m_##n P { Aside s; return p_##n A; }

// the page's part, till the streaming is in here too: a layout chunk put in (1: it is now), the height past the grids, the natural ground
#ifdef __wasm__
IMPORT(chunk) int p_chunk(int i, int j);
IMPORT(outside) double p_outside(double x, double z);
IMPORT(raw) double p_raw(double x, double z);
IMPORT(land) double p_land(double x, double z); // (the survey's height, nothing levelled)
#else
extern "C" { int p_chunk(int, int) __attribute__((weak)); double p_outside(double, double) __attribute__((weak)); double p_raw(double, double) __attribute__((weak)); double p_land(double, double) __attribute__((weak)); }
int p_chunk(int, int) { return 0; }
double p_outside(double, double) { return 0; }
double p_raw(double, double) { return 0; }
double p_land(double, double) { return 0; }
#endif
PAGE_ASK(int, chunk, (int i, int j), (i, j))
PAGE_ASK(double, outside, (double x, double z), (x, z))
PAGE_ASK(double, raw, (double x, double z), (x, z))
PAGE_ASK(double, land, (double x, double z), (x, z))

// ---- cells of a map: (i, j) -> a run of a list (open addressing; the runs given in cell order)
struct Cells {
  double size = 0; u32 m = 0; u32* key = 0; i32* run = 0; const i32* list = 0;
  static u32 keyOf(double i, double j) { return (u32)((i32)i + 32768) * 65536u + (u32)((i32)j + 32768); }
  // K: a cell's i, j an entry, entries of a cell together
  void make(double sz, const i32* K, const i32* L, int n) {
    size = sz; list = L; int c = 0; for (int e = 0; e < n; e++) c += !e || K[e * 2] != K[e * 2 - 2] || K[e * 2 + 1] != K[e * 2 - 1]; m = 0; if (!c) return;
    m = 16; while (m < (u32)c * 2) m *= 2; key = (u32*)halloc(m * 4); run = (i32*)halloc(m * 8); memset(run, 0xff, m * 8);
    for (int e = 0; e < n;) { int f = e; while (f < n && K[f * 2] == K[e * 2] && K[f * 2 + 1] == K[e * 2 + 1]) f++; u32 k = keyOf(K[e * 2], K[e * 2 + 1]), h = (k * 2654435761u) & (m - 1); while (run[h * 2] >= 0) h = (h + 1) & (m - 1); key[h] = k; run[h * 2] = e; run[h * 2 + 1] = f; e = f; }
  }
  bool at(double x, double z, int& a, int& b) const {
    if (!m) return false; u32 k = keyOf(fl(x / size), fl(z / size)), h = (k * 2654435761u) & (m - 1);
    for (; run[h * 2] >= 0; h = (h + 1) & (m - 1)) if (key[h] == k) { a = run[h * 2]; b = run[h * 2 + 1]; return true; } return false;
  }
};

// ---- a built structure: triangles one-sided (the normal out of the solid), each solid `depth` metres behind its face, in cells of 4 m
struct Tri { float a[3], e1[3], e2[3], n[3], depth, vn[9]; i32 type; u32 mark; };
struct Shape { double lo[3], hi[3], cell; i32 nx, ny, nz, n; Tri* t; u32 *start, *items; float* top; u32 mark; };
// R: 20 numbers a triangle (its corners, type, depth, its corners' normals)
static Shape* shapeOf(const double* R, int n, double cs) {
  Shape* S = (Shape*)halloc(sizeof(Shape)); memset(S, 0, sizeof *S); S->cell = cs; S->n = n; if (!n) { S->hi[0] = S->hi[1] = S->hi[2] = -1; return S; }
  S->t = (Tri*)halloc(n * sizeof(Tri)); float* box = (float*)halloc(n * 24); double L[3] = {INF, INF, INF}, H[3] = {-INF, -INF, -INF};
  for (int i = 0; i < n; i++) {
    const double* r = R + i * 20; Tri& t = S->t[i]; for (int k = 0; k < 9; k++) t.vn[k] = r[11 + k]; for (int k = 0; k < 3; k++) { t.a[k] = r[k]; t.e1[k] = r[3 + k] - r[k]; t.e2[k] = r[6 + k] - r[k]; }
    double e1[3] = {t.e1[0], t.e1[1], t.e1[2]}, e2[3] = {t.e2[0], t.e2[1], t.e2[2]}, N[3] = {e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]}, l = hyp3(N[0], N[1], N[2]);
    t.type = (i32)r[9]; t.depth = r[10]; t.mark = 0; double dep = t.depth;
    for (int k = 0; k < 3; k++) { double nk = N[k] / l, mn = INF, mx = -INF; t.n[k] = nk; for (int c = 0; c < 3; c++) { double v = r[c * 3 + k], w = v - nk * dep; mn = lo(mn, lo(v, w)); mx = hi(mx, hi(v, w)); } box[i * 6 + k] = mn; box[i * 6 + 3 + k] = mx; L[k] = lo(L[k], mn); H[k] = hi(H[k], mx); }
  }
  for (int k = 0; k < 3; k++) { S->lo[k] = L[k] - 0.01; S->hi[k] = H[k]; }
  auto cells = [&](int k) { return (int)__builtin_ceil((H[k] - S->lo[k]) / cs) + 1; }; S->nx = cells(0); S->ny = cells(1); S->nz = cells(2); int nc = S->nx * S->ny * S->nz;
  auto at = [&](double v, int k) { return (int)fl((v - S->lo[k]) / cs); };
  auto each = [&](int i, auto f) { const float* b = box + i * 6; int x0 = at(b[0], 0), y0 = at(b[1], 1), z0 = at(b[2], 2), x1 = at(b[3], 0), y1 = at(b[4], 1), z1 = at(b[5], 2); for (int z = z0; z <= z1; z++) for (int y = y0; y <= y1; y++) for (int x = x0; x <= x1; x++) f((z * S->ny + y) * S->nx + x); };
  u32* st = S->start = (u32*)halloc((nc + 1) * 4); memset(st, 0, (nc + 1) * 4);
  for (int i = 0; i < n; i++) each(i, [&](int c) { st[c + 1]++; }); for (int c = 1; c <= nc; c++) st[c] += st[c - 1];
  u32* fill = (u32*)halloc((nc + 1) * 4); memcpy(fill, st, (nc + 1) * 4); S->items = (u32*)halloc(st[nc] * 4 + 4); for (int i = 0; i < n; i++) each(i, [&](int c) { S->items[fill[c]++] = i; }); hfree(fill);
  S->top = (float*)halloc(S->nx * S->nz * 4); for (int k = 0; k < S->nx * S->nz; k++) S->top[k] = -INF;
  for (int i = 0; i < n; i++) { const float* b = box + i * 6; for (int z = at(b[2], 2), z1 = at(b[5], 2); z <= z1; z++) for (int x = at(b[0], 0), x1 = at(b[3], 0); x <= x1; x++) { float& t = S->top[z * S->nx + x]; if (b[4] > t) t = b[4]; } }
  hfree(box); return S;
}
// the triangles in the cells of a box, each once: f(triangle) -> true: enough
template <class F> static void shapeTris(Shape& S, const double* a, const double* b, F f) {
  int c0[3], c1[3], n[3] = {S.nx, S.ny, S.nz}; for (int k = 0; k < 3; k++) { double p = fl((a[k] - S.lo[k]) / S.cell), q = fl((b[k] - S.lo[k]) / S.cell); c0[k] = (int)hi(0, p); c1[k] = (int)lo(n[k] - 1, q); if (c0[k] > c1[k]) return; }
  u32 m = ++S.mark; for (int z = c0[2]; z <= c1[2]; z++) for (int y = c0[1]; y <= c1[1]; y++) for (int x = c0[0]; x <= c1[0]; x++) { int c = (z * S.ny + y) * S.nx + x; for (u32 q = S.start[c]; q < S.start[c + 1]; q++) { Tri& t = S.t[S.items[q]]; if (t.mark != m) { t.mark = m; if (f(t)) return; } } }
}
static inline bool shapeNear(const Shape& S, const double* a, const double* b) { return b[0] >= S.lo[0] && a[0] <= S.hi[0] && b[1] >= S.lo[1] && a[1] <= S.hi[1] && b[2] >= S.lo[2] && a[2] <= S.hi[2]; }
static inline double d3(const float* f, V3 v) { return v.x * f[0] + v.y * f[1] + v.z * f[2]; }
struct Hit { double t; V3 n; i32 type; }; // (t: along the ray; or how far to push a point out along n)
// the nearest face the segment o + d t, t in [0, len], meets from its front
static bool shapeRay(Shape& S, V3 o, V3 d, double L, Hit& out) {
  if (!S.n) return false; V3 e = o + d * L; double a[3] = {lo(o.x, e.x), lo(o.y, e.y), lo(o.z, e.z)}, b[3] = {hi(o.x, e.x), hi(o.y, e.y), hi(o.z, e.z)}; if (!shapeNear(S, a, b)) return false;
  double best = L, hu = 0, hv = 0; const Tri* h = 0;
  shapeTris(S, a, b, [&](Tri& T) {
    if (d.x * T.n[0] + d.y * T.n[1] + d.z * T.n[2] >= 0) return false;
    double e1x = T.e1[0], e1y = T.e1[1], e1z = T.e1[2], e2x = T.e2[0], e2y = T.e2[1], e2z = T.e2[2], px = d.y * e2z - d.z * e2y, py = d.z * e2x - d.x * e2z, pz = d.x * e2y - d.y * e2x, det = e1x * px + e1y * py + e1z * pz; if (ab(det) < 1e-12) return false;
    double inv = 1 / det, tx = o.x - T.a[0], ty = o.y - T.a[1], tz = o.z - T.a[2], u = (tx * px + ty * py + tz * pz) * inv; if (u < 0 || u > 1) return false;
    double qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (d.x * qx + d.y * qy + d.z * qz) * inv; if (v < 0 || u + v > 1) return false;
    double t = (e2x * qx + e2y * qy + e2z * qz) * inv; if (t >= 0 && t < best) { best = t; h = &T; hu = u; hv = v; } return false; });
  if (!h) return false; const float* N = h->vn; double w = 1 - hu - hv; out.t = best; out.type = h->type;
  out.n = unit({w * N[0] + hu * N[3] + hv * N[6], w * N[1] + hu * N[4] + hv * N[7], w * N[2] + hu * N[5] + hv * N[8]}); return true;
}
// how far behind T's plane (negative) p is; over: whether it lies over the face itself
static inline bool triOver(const Tri& T, double wx, double wy, double wz) {
  double e1x = T.e1[0], e1y = T.e1[1], e1z = T.e1[2], e2x = T.e2[0], e2y = T.e2[1], e2z = T.e2[2], d00 = e1x * e1x + e1y * e1y + e1z * e1z, d01 = e1x * e2x + e1y * e2y + e1z * e2z, d11 = e2x * e2x + e2y * e2y + e2z * e2z;
  double d20 = wx * e1x + wy * e1y + wz * e1z, d21 = wx * e2x + wy * e2y + wz * e2z, den = d00 * d11 - d01 * d01, v = (d11 * d20 - d01 * d21) / den, w = (d00 * d21 - d01 * d20) / den; return v >= 0 && w >= 0 && v + w <= 1;
}
// whether p is inside: the shallowest face it is behind, within its depth and over it; and nearer to it than to any face it is in
// front of (riding up a kicker, the bike's belly is just over the slope but behind the lip's end face: not inside)
static bool shapePoint(Shape& S, V3 p, Hit& out) {
  double a[3] = {p.x, p.y, p.z}; if (!S.n || !shapeNear(S, a, a)) return false; double best = INF; const Tri* h = 0;
  shapeTris(S, a, a, [&](Tri& T) { double wx = p.x - T.a[0], wy = p.y - T.a[1], wz = p.z - T.a[2], s = wx * T.n[0] + wy * T.n[1] + wz * T.n[2]; if (s >= 0 || s < -T.depth || -s >= best) return false; if (triOver(T, wx, wy, wz)) { best = -s; h = &T; } return false; });
  if (!h) return false; double b0[3] = {p.x - best, p.y - best, p.z - best}, b1[3] = {p.x + best, p.y + best, p.z + best}; bool outside = false;
  shapeTris(S, b0, b1, [&](Tri& T) { double wx = p.x - T.a[0], wy = p.y - T.a[1], wz = p.z - T.a[2], s = wx * T.n[0] + wy * T.n[1] + wz * T.n[2]; if (s < 0 || s >= best) return false; return outside = triOver(T, wx, wy, wz); });
  if (outside) return false; out = {best, {h->n[0], h->n[1], h->n[2]}, h->type}; return true;
}

// ---- the world
struct Pad { i32 on; double x, z, cs, sn, rIn, rOut, deckY, top, floorY, lo, w, half, ramp, rampW; V3 n; }; // (launchpad.js)
struct World {
  double water, rwyH, snow, rwyLen, rwyW, rwy[8]; i32 nRwy, desert, real;
  double cx, cz, csize; i32 cn; const u8* cover; // (what covers a real place: 0 bare, 2.. forest)
  Cells river, plaza; const double *rseg, *pbox, *pring; const i32 *pstart, *psand; // (rivers: x, z, height, width at both ends)
  i32 *dstart, *dids; // (the decks and tubes of each road cell)
  Pad pad; Shape* sh[512]; i32 nsh;
};
static World W;
struct At { double h; V3 n; i32 type, built; double d; }; // (built: a structure's face, pushed out along n; d: groundUnder's distance)

static Chunk* chunkOf(double x, double z) { // (none where the new ground is: squares.h)
  if (squares::here(x, z)) return 0;
  if (!(G.lsize > 1)) return 0; double i = fl(x / G.lsize), j = fl(z / G.lsize); if (i == gI && j == gJ && gLast) return gLast;
  for (int t = 0;; t++) { for (int q = 0; q < G.nch; q++) if (G.cix[q] == i && G.ciz[q] == j) { gI = i; gJ = j; return gLast = G.ch[q]; } if (t || !(ab(i) < 32768 && ab(j) < 32768) || !m_chunk((int)i, (int)j)) return 0; }
}
static double todayAt(double x, double z) { double h = sampleToday(G, x, z); return h == h ? h : m_outside(x, z); }
// the baked surface here, the new ground's or a layout chunk's: its height, its kind (layout/format.js KIND). False: neither
static bool laidAt(double x, double z, double& h, int& kind) { if (squares::here(x, z)) return squares::land(x, z, h, kind); Chunk* C = chunkOf(x, z); if (!C || !physAt(*C, x, z, h)) return false; kind = C->tk ? C->tk[C->lq] : -1; return true; }
static double gridAt(double x, double z) { double q; int k; if (MAP.on && squares::land(x, z, q, k)) return q; Chunk* C = chunkOf(x, z); double h; return C && physAt(*C, x, z, h) ? h : todayAt(x, z); }
// a deck (a bridge, where they cross the highest not over y + 2) or a tunnel's floor (for what is down in it): RoadSurface.q's decks
static bool deckAt(double x, double z, double y) {
  if (squares::in(x, z)) return false; // (the new ground has its own)
  Roads* R = G.rs; if (!R || !W.dstart) return false; double fi = fl((x + R->half) / R->cell), fj = fl((z + R->half) / R->cell); int nC = R->nC; if (!(fi >= 0 && fj >= 0 && fi < nC && fj < nC)) return false;
  int c = (int)fj * nC + (int)fi; double best = 0.5, top = -INF; bool hit = false;
  for (int k = W.dstart[c]; k < W.dstart[c + 1]; k++) {
    const float* S = R->seg + W.dids[k] * 9; int f = (int)S[7]; double ax = S[0], az = S[1], dx = (double)S[2] - ax, dz = (double)S[3] - az, L2 = dx * dx + dz * dz; if (L2 == 0) L2 = 1;
    double t0 = ((x - ax) * dx + (z - az) * dz) / L2; if ((t0 < -0.01 && !(f & 2)) || (t0 > 1.01 && !(f & 4))) continue;
    double t = clampd(t0, 0, 1), px = ax + dx * t - x, pz = az + dz * t - z, e = sq(px * px + pz * pz) - S[6], dy = (double)S[5] - (double)S[4], yy = S[4] + dy * t;
    if ((f & 8) && !(yy > y - 7)) continue;
    if (e < (f & 8 ? 1.5 : 0.5) && yy < y + 2 && (!hit || yy > top + 2.5 || (yy > top - 2.5 && e < best))) { best = e; top = yy; hit = true; R->y = yy; R->e = e; R->gx = dy * dx / L2; R->gz = dy * dz / L2; }
  }
  return hit;
}
static inline double cityPavedAt(double x, double z) {
  if (!G.L) return 0; double fx = (x + G.half) / G.cst, fz = (z + G.half) / G.cst; if (!(fx >= 0 && fz >= 0 && fx < G.cR && fz < G.cR)) return 0;
  double fi = fl(fx), fj = fl(fz), u = fx - fi, v = fz - fj; int w = G.cR + 1; const float* T = G.t + (int)fj * w + (int)fi; return (T[0] * (1 - u) + T[1] * u) * (1 - v) + (T[w] * (1 - u) + T[w + 1] * u) * v;
}
static inline int coverAt(double x, double z) { if (!W.cover) return -1; double i = fl((x - W.cx) / W.csize * W.cn), j = fl((z - W.cz) / W.csize * W.cn); return i >= 0 && j >= 0 && i < W.cn && j < W.cn ? W.cover[(int)j * W.cn + (int)i] : -1; }
static inline bool cityLot(double x, double z) { return G.L && cityPavedAt(x, z) > 0.5 && coverAt(x, z) == 0; }
static inline bool forested(double x, double z) { int v = coverAt(x, z); return v > 1 && (v - 1) / 254.0 > 0.45; }
static bool airfield(double x, double z) {
  double az = ab(z), L = W.rwyLen / 2; if (az < L + 30) for (int k = 0; k < W.nRwy; k++) if (ab(x - W.rwy[k]) < W.rwyW / 2 + 2) return true;
  if (x > 60 && x < 100 && az < L) return true; if (x > 20 && x < 100 && (ab(z - L + 20) < 15 || ab(z + L - 20) < 15 || az < 15)) return true;
  return (x > 100 && x < 330 && az < 200) || (x > -180 && x < -20 && (ab(z - L + 20) < 11 || ab(z + L - 20) < 11 || az < 11));
}
// a real river's surface at (x, z); NaN: none
static double riverAt(double x, double z) {
  int a, b; if (!W.river.at(x, z, a, b)) return NONE_H; double best = NONE_H, bd = INF;
  for (; a < b; a++) { const double* s = W.rseg + W.river.list[a] * 8; double dx = s[4] - s[0], dz = s[5] - s[1], l2 = dx * dx + dz * dz; if (l2 == 0) l2 = 1; double t = clampd(((x - s[0]) * dx + (z - s[1]) * dz) / l2, 0, 1), d = hyp2(s[0] + dx * t - x, s[1] + dz * t - z); if (d < s[3] + (s[7] - s[3]) * t && d < bd) { bd = d; best = s[2] + (s[6] - s[2]) * t; } }
  return best;
}
// the water over ground h, if any (dug: the layout's ground, maybe cut below the water from dry ground)
static bool waterOver(double x, double z, double h, bool dug, At& o) {
  if (h < W.water && !(dug && m_raw(x, z) >= W.water)) { o.h = W.water; o.n = UP; o.type = T_WATER; return true; }
  double r = riverAt(x, z); if (r == r && h < r + 0.3) { o.h = r; o.n = UP; o.type = T_WATER; return true; } return false;
}
static int plazaAt(double x, double z) { // (-1: none; 1: sand)
  int a, b; if (!W.plaza.at(x, z, a, b)) return -1;
  for (; a < b; a++) { int p = W.plaza.list[a]; const double* B = W.pbox + p * 4; if (!(x >= B[0] && x <= B[2] && z >= B[1] && z <= B[3])) continue; const double* P = W.pring + W.pstart[p] * 2; int n = W.pstart[p + 1] - W.pstart[p]; bool c = false;
    for (int i = 0, j = n - 1; i < n; j = i++) { double xi = P[i * 2], zi = P[i * 2 + 1], xj = P[j * 2], zj = P[j * 2 + 1]; if ((zi > z) != (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } if (c) return W.psand[p]; }
  return -1;
}
static bool padNear(double x, double z) { const Pad& P = W.pad; double dx = x - P.x, dz = z - P.z, r = P.half + P.ramp + 2; return P.on && !(dx * dx + dz * dz > r * r * 2); }
static bool padAt(double x, double z, double y, At& o) {
  if (!padNear(x, z)) return false; const Pad& P = W.pad; double dx = x - P.x, dz = z - P.z, lx = dx * P.cs - dz * P.sn, lz = dx * P.sn + dz * P.cs, r = hyp2(lx, lz); o.n = UP; o.type = T_RUNWAY;
  if (r > P.rIn && r < P.rOut && y > P.deckY - 0.5) { o.h = P.deckY; return true; }
  if (ab(lx) <= P.half && ab(lz) <= P.half) { o.h = ab(lx) < P.w && lz > -P.w ? P.floorY : P.top; return true; }
  if (ab(lx) < P.rampW / 2 && lz < -P.half && lz > -P.half - P.ramp) { double t = (-P.half - lz) / P.ramp; o.h = P.top + (P.lo - 0.3 - P.top) * t; o.n = P.n; return o.h > gridAt(x, z); }
  return false;
}
// on the new ground: what a face of it is to stand on
static At squareAt(const squares::Face& f, double x, double z) {
  double n[3]; squares::flatN(*f.h, f.t, n); At o = {f.y, {n[0], n[1], n[2]}, squares::KINDS[f.kind].on, 0, 0}; if (squares::wet(f)) { o.type = T_WATER; o.n = UP; return o; }
  if (f.kind == squares::GROUND) { if (airfield(x, z)) { o.h = hi(f.y, W.rwyH); o.n = UP; o.type = T_RUNWAY; } else if (cityLot(x, z)) o.type = T_RUNWAY; else if (n[1] < 0.8) o.type = T_ROCK; }
  return o;
}
// World.groundAt. y: the height of what asks (a deck is the ground for anything not well below it)
static At groundAt(double x, double z, double y) {
  At o = {0, UP, T_RUNWAY, 0, 0}; if (padAt(x, z, y, o)) return o; o.type = T_RUNWAY; Roads* R = G.rs;
  if (MAP.on) { squares::Face f; const bool any = squares::at(x, z, y, f); if (placed::Hit p; placed::ground(x, z, y, p) && (!any || p.t > f.y)) { o.h = p.t; o.n = {p.n[0], p.n[1], p.n[2]}; return o; } if (any) return squareAt(f, x, z); } /* (a placed part's top: parts.h) */
  if (deckAt(x, z, y)) { o.h = R->y; o.n = unit({-R->gx, 1, -R->gz}); return o; }
  double h; Chunk* C = chunkOf(x, z);
  if (C && physAt(*C, x, z, h)) {
    int k = C->tk ? C->tk[C->lq] : 0; bool soft = k <= 1; o.h = h; o.n = UP;
    if (soft && airfield(x, z)) { o.h = hi(h, W.rwyH); return o; }
    if (k == 5 || k == 7 || k == 10) o.type = T_SAND; else if (k >= 2 || (soft && cityLot(x, z))) return o; else o.type = T_GRASS;
    const u32* I = C->idx + C->lq * 3; const float *p = C->pos + I[0] * 3, *q = C->pos + I[1] * 3, *s = C->pos + I[2] * 3; double ya = C->phys[I[0]], ux = (double)q[0] - p[0], uy = C->phys[I[1]] - ya, uz = (double)q[2] - p[2], vx = (double)s[0] - p[0], vy = C->phys[I[2]] - ya, vz = (double)s[2] - p[2];
    V3 n = {uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx}; if (n.y < 0) n = {-n.x, -n.y, -n.z}; double l = hyp3(n.x, n.y, n.z); if (l == 0) l = 1; o.n = {n.x / l, n.y / l, n.z / l};
    if (o.type == T_GRASS) o.type = o.n.y < 0.8 ? T_ROCK : W.desert && !forested(x, z) ? T_SAND : T_GRASS;
    waterOver(x, z, h, true, o); return o;
  }
  h = todayAt(x, z); if (R && rQ(*R, x, z) && R->e <= 0) { o.h = h; o.n = unit({-R->gx, 1, -R->gz}); o.type = R->surf == 2 ? T_SAND : T_RUNWAY; return o; }
  if (waterOver(x, z, h, false, o)) return o;
  o.h = h; o.n = unit({h - gridAt(x + 1.5, z), 1.5, h - gridAt(x, z + 1.5)}); if (cityLot(x, z)) return o;
  int pz = plazaAt(x, z); if (pz >= 0 && h >= W.water) { o.type = pz ? T_SAND : T_RUNWAY; return o; }
  if (airfield(x, z)) { o.h = hi(h, W.rwyH); o.n = UP; return o; }
  o.type = o.n.y < 0.8 ? T_ROCK : W.desert ? (forested(x, z) ? T_GRASS : T_SAND) : h > W.snow + 100 ? T_SNOW : T_GRASS; return o;
}
// the highest anything stands at (x, z), and a margin round the airport's buildings: contacts are skipped well above it
static double maxGround(double x, double z) {
  double m = hi(gridAt(x, z), W.water); if (MAP.on) m = hi(m, hi(squares::top(x, z), placed::top(x, z))); if (deckAt(x, z, INF)) m = hi(m, G.rs->y); if (padNear(x, z)) m = hi(m, W.pad.deckY);
  for (int k = 0; k < W.nsh; k++) { const Shape& S = *W.sh[k]; if (!S.n) continue; double i = fl((x - S.lo[0]) / S.cell), j = fl((z - S.lo[2]) / S.cell); if (i >= 0 && j >= 0 && i < S.nx && j < S.nz) m = hi(m, S.top[(int)j * S.nx + (int)i]); }
  return m + (x > 150 && x < 420 && ab(z) < 260 ? 25 : 0);
}
static bool surfRay(V3 o, V3 d, double L, Hit& h) { bool any = false; for (int k = 0; k < W.nsh; k++) if (shapeRay(*W.sh[k], o, d, any ? h.t : L, h)) any = true; return any; }
// a wall or an underside of the new ground's, or a solid part on it, between a and b (a vehicle's middle and a point of its hull): how far b is behind it
static bool squareHit(V3 a, V3 b, Hit& h) {
  if (!MAP.on) return false; const V3 e = b - a; const double L = len(e); if (L < 1e-6) return false; const V3 d = e * (1 / L); squares::Hit s; const bool any = squares::ray(&a.x, &d.x, L, true, s); if (placed::Hit p; placed::ray(&a.x, &d.x, any ? s.t : L, p)) { h.n = {p.n[0], p.n[1], p.n[2]}; h.t = -dot(b - (a + d * p.t), h.n); h.type = T_RUNWAY; return h.t > 0; } if (!any) return false;
  h.n = {s.n[0], s.n[1], s.n[2]}; h.t = -dot(b - (a + d * s.t), h.n); h.type = squares::KINDS[s.kind].on; return h.t > 0;
}
static bool surfPoint(V3 p, Hit& h) { for (int k = 0; k < W.nsh; k++) if (shapePoint(*W.sh[k], p, h)) return true; return false; }
// what a wheel strut from top along down (unit) stands on within reach: the ground, or a structure's face where that is nearer (not a
// face nearly side-on to the strut, a step's riser: the hull's points meet those). d: along the strut to it
static const double LIFT = 0.4; // (the ray starts this far above the strut's top: a fully compressed wheel still finds its deck)
static At groundUnder(V3 top, V3 down, double reach) {
  At g = groundAt(top.x, top.z, top.y); g.d = (top.y - g.h) / hi(0.35, -dot(down, g.n)); if (!W.nsh) return g; double lim = lo(g.d, reach) + LIFT; Hit s;
  if (lim > 0 && surfRay(top + down * -LIFT, down, lim, s) && -dot(down, s.n) > 0.35) { g.d = s.t - LIFT; g.n = s.n; g.type = s.type; g.built = 1; } return g;
}
}
