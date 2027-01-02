// People: the crowd on a city's pavements, whoever is on foot, and anyone knocked over (src/peopleK.js is their page side).
//
// The crowd: a chunk's people are worked out once from its streets, footways and plazas, as rows of 16 floats sorted
// by 50 m cell. A row is a straight stretch of pavement walked back and forth (or a spot stood or sat on); where someone is now
// follows from the time, in the vertex shader for drawing and in `around` for the few near something. So nobody costs anything
// a frame. A chunk's rows go to the renderer as two runs, its near cells' and its far cells', written again only when a cell
// changed sides or someone was moved.
// On foot: a capsule moved, pushed out of what's solid and put on the ground, in 1/60 s steps.
// Knocked over: 17 points at the body's joints under Verlet integration, held at their distances, 120 steps a second. What
// is solid round a body is looked for once a frame, for all of it (kern/hits.h).
#pragma once
#include "noise.h"
#include "flight.h"
#include "ways.h"
#include "parts.h"
namespace game {
template <class T> struct List { // (stays between calls: on the heap)
  T* p; i32 n, c;
  T& add() { if (n == c) { const int k = c ? c * 2 : 32; T* q = (T*)halloc(k * sizeof(T)); if (n) memcpy(q, p, n * sizeof(T)); hfree(p); p = q; c = k; } return p[n++]; }
  void drop() { hfree(p); p = 0; n = c = 0; }
};
static inline double around1(double d, double m) { d -= m * __builtin_trunc(d / m); return d < 0 ? d + m : d; } // (d, wrapped to 0..m)

// ---- what is solid: a wall's box (open: it may have a hole in it, asked of the page), a tree's trunk, the parked vehicle's parts
struct Body { V3 x; Qt q; double n; double b[1][6]; V3 in(V3 p) const { return rot(p - x, {-q.x, -q.y, -q.z, q.w}); } }; // (its boxes: low, then high corner, in its own frame)
static const double STEP_UP = 0.45, STEP_DOWN = 0.5, SLOPE = 0.62, TALL = 1.75, WIDE = 0.3; // (walker.js WALK)
static inline double bodyY(int i) { return 0.3 + i * 0.18; } // (heights up the body tried against the parts: none fits between two)
static const V3 DOWN = {0, -1, 0};
static At below(double x, double z, double y) { const V3 top = {x, y + STEP_UP + 0.3, z}; At g = envUnder(top, DOWN, STEP_UP + STEP_DOWN + 2); if (g.built) g.h = top.y - g.d; return g; }
static double apart(const double* b, V3 p) { const double x = hi(hi(b[0] - p.x, 0), p.x - b[3]), y = hi(hi(b[1] - p.y, 0), p.y - b[4]), z = hi(hi(b[2] - p.z, 0), p.z - b[5]); return sq(x * x + y * y + z * z); }
// how far someone with their feet at f is from the vehicle
static double reach(const Body& B, V3 f) { double d = INF; for (int i = 0; i < 9; i++) { const V3 p = B.in({f.x, f.y + bodyY(i), f.z}); for (int k = 0; k < (int)B.n; k++) d = lo(d, apart(B.b[k], p)); } return d; }
// a point of radius r out of the parts, the shortest way (never out the bottom: that's between the vehicle and the ground)
static void pushOut(const Body& B, V3& p, double r) {
  const V3 P = B.in(p); int best = -1; double bd = INF;
  for (int k = 0; k < (int)B.n; k++) { const double* b = B.b[k]; const double o[6] = {P.x - (b[0] - r), b[3] + r - P.x, P.y - (b[1] - r), b[4] + r - P.y, P.z - (b[2] - r), b[5] + r - P.z}; bool in = true; for (double v : o) if (v <= 0) in = false; if (!in) continue;
    for (int j = 0; j < 6; j++) if (j != 2 && o[j] < bd) { bd = o[j]; best = j; } }
  if (best < 0) return; double d[3] = {0, 0, 0}; d[best >> 1] = best & 1 ? bd : -bd; p = p + rot({d[0], d[1], d[2]}, B.q);
}

// ---- the crowd
// what stands about on the sidewalks, by the names of its shapes in the file of models (tools/models/street/make.py, alp.py): placeModels.h's `furniture`, a shape a name
enum { T_BENCH, T_HYDRANT, T_BASKET, T_BASKETFUL, T_HEAP, T_RECYCLING, T_BOXES, T_NEWS, T_NEWS2, T_MAIL, T_RACK, T_RACK2, T_CONE, T_CRATES, T_HOLE, T_SACK, T_SACK2, T_CARTON, /* (the last three: what a heap comes apart into, never put out) */
  /* a mountain village's (alp.py) */ T_VILLAGE, T_WAYSIGN = T_VILLAGE, T_TROUGH, T_PLANK, T_PICNIC, T_TUB, T_PLANTER, T_ROBI, T_ABIN, T_LOGS, T_FLAG, T_CAFE, T_CHALK, T_LETTERS, T_BUSSTOP, T_PATHMAP, T_SNOWPOLE, T_BALES, T_BIKES, T_SHADE, THINGS }; // (the last: the soft dark patch under each of the others but the hole, stood.h shades)
static const char* const THING[T_SHADE] = {"bench", "hydrant", "basket", "basketful", "heap", "recycling", "boxes", "news", "news2", "mail", "rack", "rack2", "cone", "crates", "hole", "sack", "sack2", "carton",
  "waysign", "trough", "plank", "picnic", "tub", "planter", "robi", "abin", "logs", "swissflag", "cafe", "chalk", "letters", "busstop", "pathmap", "snowpole", "bales", "abikes"};
// what each is to whoever runs into it: its box (its middle and half of it, along its own x and z; how high) and what it weighs, kg; 0: it stands fast, as a wall does. parts: what it comes apart into, how many
struct Solid { float cx, cz, hx, hz, h, kg; i32 part, parts; };
static const Solid SOLID_[T_SHADE] = {{0, -.05f, .9f, .25f, .9f}, {0, 0, .2f, .2f, .79f}, {0, 0, .3f, .3f, 1.02f, 28}, {.2f, .2f, .5f, .45f, 1.02f, 40}, {.16f, .17f, 1.5f, .6f, 1, 95, T_SACK, 8}, {0, .03f, .93f, .36f, .95f, 36, T_SACK2, 4}, {.3f, .02f, 1.1f, .42f, .5f, 40, T_CARTON, 4}, {0, 0, .73f, .22f, 1.07f, 95}, {0, 0, .5f, .24f, 1.09f, 65}, {0, 0, .31f, .27f, 1.27f}, {0, .05f, .83f, .25f, 1}, {0, 0, .9f, .3f, 1},
  {0, 0, .18f, .18f, .7f, 4}, {.03f, .05f, .4f, .22f, .56f, 14}, {}, {0, 0, .33f, .33f, .5f, 11}, {0, 0, .33f, .33f, .5f, 8}, {0, 0, .4f, .3f, .2f, 9},
  /* the village's */ {0, 0, .08f, .08f, 2.8f}, {0, .2f, 1.1f, .5f, .8f}, {0, .03f, .95f, .25f, .9f}, {0, 0, 1.2f, .85f, .6f}, {0, 0, .36f, .36f, .6f, 70}, {0, 0, .64f, .26f, .6f}, {0, 0, .15f, .15f, 1.38f, 18}, {0, 0, .26f, .26f, 1.05f, 30}, {0, 0, 1.3f, .44f, 1.4f}, {0, 0, .1f, .1f, 6.9f}, {0, 0, .9f, .9f, .8f, 55}, {0, 0, .33f, .25f, 1.1f, 9}, {0, 0, .24f, .16f, 1.4f}, {0, 0, .08f, .06f, 2.8f}, {0, 0, 1.15f, .15f, 2.5f}, {0, 0, .05f, .05f, 1.9f, 3}, {0, 0, 1.3f, .65f, 2.3f}, {0, 0, .95f, .3f, 1}};
// one that was knocked loose: a rigid body of its box's corners (flight.h pieceStep) about its middle, c from its foot; where it stood, as it was
struct Loose { i32 kind, plot, stamp, live; Piece P; V3 hull[8], c; double age; }; struct Gone { i32 plot, stamp, kind, i, shade; float row[16], under[16]; };
// what runs into things: a box on the ground, its speed and weight
struct Ram { double x, z, ux, uz, hl, hw, y0, y1; V3 v; double kg; };
struct Cell { double x, z, y; i32 p0, n, f0[THINGS], fn[THINGS], side; double out; }; // (side: 1 near, 2 far, 4 its furniture drawn; out: how far from its middle, along x or z, its people go: a walk is filed by its middle and may be 90 m)
struct Tile { double at, n, ver, box[6]; };
struct Plot { i32 on, done, stamp, stale; double x0, z0, size; ways::Head* H; u32 uid; Cell* C; float *P, *F[THINGS], *R; i32 nC, nP; }; // (R: its rows as drawn: the near cells', then the far ones'; H: the square whose walks its people are on)
struct Met { double plot, i, x, y, z, yaw, sp, h, ph, shirt, pants, skin, hair; };
struct Spot { double x, z, r, v; };
struct Stop { double x, y, z; i32 ok, junction; };
struct Looks { double reach, near, dens, walk, furn, furnR, stride; }; // (crowd.js LEVELS; the walk's stride, in heights)
static const i32 CELL = 50;
struct Hash { List<i32> next; List<i32> ki, kj; i32 head[256]; void clear() { next.n = ki.n = kj.n = 0; for (i32& h : head) h = -1; } static u32 of(int i, int j) { return ((u32)i * 73856093u ^ (u32)j * 19349663u) >> 7 & 255; }
  void put(int i, int j) { const u32 h = of(i, j); next.add() = head[h]; ki.add() = i; kj.add() = j; head[h] = next.n - 1; }
  template <class F> bool any(int i, int j, F f) const { for (int e = head[of(i, j)]; e >= 0; e = next.p[e]) if (ki.p[e] == i && kj.p[e] == j && f(e)) return true; return false; } };
struct Crowd {
  Looks L; Spot *hot, *ped; i32 nHot, nPed, village; double base; /* (village: the Jungfrau's; base: people a metre of pavement anywhere) */ double *cloth[4]; i32 nCloth[4];
  Plot* B; i32 nB, cB, dirty; Tile* T; Tile furn[THINGS]; float* FR[THINGS]; i32 fCap[THINGS], ver, near, far, people, things;
  static constexpr int MOST_LOOSE = 96; Loose* ls; i32 nLoose, flung, boxId, boxN; Row<Gone> gone; V3 box[8]; double looseT; // (flung: some moved since they were last drawn; box: the vehicle's that last ran into any, by its number and its parts)
  // the square being worked out
  struct { i32 plot, unit; ways::Head* H; Rnd R; Hash cells, segs; List<Cell> C; List<float> P, F[THINGS]; List<i32> Pc, Fc[THINGS]; List<double> seg; List<Stop> S; } g;

  // a square's place in the tables, which grow as they fill
  int add(double x0, double z0, double size) {
    int k = 0; while (k < nB && B[k].on) k++;
    if (k == cB) { const int m = cB ? cB * 2 : 64; Plot* b = (Plot*)halloc(m * sizeof(Plot)); Tile* t = (Tile*)halloc(m * 2 * sizeof(Tile)); memset(b, 0, m * sizeof(Plot)); memset(t, 0, m * 2 * sizeof(Tile)); if (cB) { memcpy(b, B, cB * sizeof(Plot)); memcpy(t, T, cB * 2 * sizeof(Tile)); } hfree(B); hfree(T); B = b; T = t; cB = m; }
    if (k == nB) nB++; Plot& C = B[k]; C.on = 1; C.x0 = x0; C.z0 = z0; C.size = size; return k;
  }
  static int kindAt(double x, double z) { double h; int k; return laidAt(x, z, h, k) ? k : -1; }
  static double heightAt(double x, double z) { double h; int k; return laidAt(x, z, h, k) ? h : __builtin_nan(""); }
  double densAt(double x, double z, bool foot) const { // (people a metre of pavement)
    double d = base; const Spot* S = foot ? ped : hot; for (int k = 0, n = foot ? nPed : nHot; k < n; k++) { const double t = 1 - hyp2(x - S[k].x, z - S[k].z) / S[k].r; if (t > 0) d += S[k].v * t * t * (3 - 2 * t); }
    if (foot) { const double t = 1 - hyp2(x - hot[0].x, z - hot[0].z) / hot[0].r; if (t > 0) d += hot[0].v * t; } return d * L.dens; // (Times Square's plazas are footways too)
  }
  bool inRoad(double x, double z) const { const int i = (int)fl(x / 50), k = (int)fl(z / 50); for (int a = i - 2; a <= i + 2; a++) for (int b = k - 2; b <= k + 2; b++) if (g.segs.any(a, b, [&](int e) {
      const double *s = g.seg.p + e * 5, ex = s[2] - s[0], ez = s[3] - s[1], l = ex * ex + ez * ez, t = l != 0 ? hi(0, lo(1, ((x - s[0]) * ex + (z - s[1]) * ez) / l)) : 0; return hyp2(s[0] + ex * t - x, s[1] + ez * t - z) < s[4] + 0.4; })) return true;
    return false; }
  int cellOf(double x, double z, double y) { const int i = (int)fl(x / CELL), j = (int)fl(z / CELL); int at = -1; g.cells.any(i, j, [&](int e) { at = e; return true; }); if (at >= 0) return at; g.cells.put(i, j); Cell& c = g.C.add(); memset(&c, 0, sizeof c); c.x = (i + 0.5) * CELL; c.z = (j + 0.5) * CELL; c.y = y; return g.C.n - 1; }
  // does something solid that was placed there (a subway entrance, a column) stand in the way of who goes from a to b, a shoulder's width each side?
  static bool stands(double ax, double ay, double az, double bx, double by, double bz) {
    if (!placed::has()) return false; const double l = hyp3(bx - ax, by - ay, bz - az), ux = l > .02 ? (bx - ax) / l : 1, uy = l > .02 ? (by - ay) / l : 0, uz = l > .02 ? (bz - az) / l : 0; placed::Hit h;
    for (int s = -1; s < 2; s += 2) { const double c[3] = {ax - uz * WIDE * s, ay + .9, az + ux * WIDE * s}, d[3] = {ux, uy, uz}; if (placed::inside(c, 0, h) || (l > .02 && placed::ray(c, d, l, h))) return true; } return false;
  }
  void person(double ax, double ay, double az, double len, double dx, double dz, double rise, double speed, double at, double sit, double yaw) {
    for (int k = 0, n = (int)(len / 4) + 1; OFFLIMITS.on && k <= n; k++) if (OFFLIMITS.has(ax + dx * len * k / n, az + dz * len * k / n)) return; // (not through the stunt park)
    if (stands(ax, ay, az, ax + dx * len, ay + rise, az + dz * len)) return;
    const int c = cellOf(ax + dx * len * 0.5, az + dz * len * 0.5, ay); { Cell& q = g.C.p[c]; q.out = hi(q.out, hi(hi(ab(ax - q.x), ab(ax + dx * len - q.x)), hi(ab(az - q.z), ab(az + dz * len - q.z)))); } const bool child = g.R() < 0.06; const double r = g.R(), h = child ? 1.1 + r * 0.3 : 1.55 + r * 0.32; const double v[12] = {ax, ay, az, len, dx, dz, rise, speed, at, sit, h, yaw};
    for (double q : v) g.P.add() = (float)q; dress(); g.Pc.add() = c;
  }
  // shirt, trousers, skin, hair: the trousers another colour than the shirt (all one dark or plain colour, a figure without folds or seams looks undressed)
  static bool alike(int a, int b) { int s = 0; for (int k = 0; k < 24; k += 8) { const int d = (a >> k & 255) - (b >> k & 255); s += d * d; } return s < 3600; }
  void dress() { int at[4]; for (int k = 0; k < 4; k++) at[k] = (int)(g.R() * nCloth[k]); for (int n = 0; n < nCloth[1] && alike((int)cloth[0][at[0]], (int)cloth[1][at[1]]); n++) at[1] = (at[1] + 1) % nCloth[1]; for (int k = 0; k < 4; k++) g.P.add() = (float)cloth[k][at[k]]; }
  // the dark under a thing: its middle and how far it goes along the thing's x and z (their boxes in tools/models/made/street, and as much round them as the patch fades in)
  void shaded(int kind, const float* r, int c) {
    static const float FOOT[T_SHADE][4] = {{0, -.05f, 2.16f, .69f}, {0, -.02f, .63f, .58f}, {0, .01f, .81f, .83f}, {.23f, .21f, 1.38f, 1.28f}, {.16f, .17f, 3.58f, 1.6f}, {-.01f, .03f, 2.3f, .99f}, {.33f, .02f, 2.68f, 1.13f}, {0, .01f, 1.78f, .66f}, {-.02f, 0, 1.27f, .68f}, {0, 0, .83f, .74f}, {.03f, .07f, 2.06f, .81f}, {.02f, .01f, 2.3f, .98f}, {0, 0, .54f, .54f}, {.04f, .05f, 1.05f, .63f}, {}, {}, {}, {},
      /* the village's */ {0, 0, .8f, .8f}, {0, .2f, 2.6f, 1.43f}, {0, .03f, 2.21f, .84f}, {.01f, 0, 2.78f, 2.13f}, {0, -.01f, 1.11f, 1.1f}, {-.01f, 0, 1.59f, .84f}, {0, .04f, .75f, .73f}, {0, 0, .82f, .82f}, {0, 0, 2.94f, 1.18f}, {0, 0, .54f, .54f}, {-.08f, .08f, 3.22f, 3.22f}, {.01f, 0, 1.02f, .89f}, {0, -.02f, .83f, .66f}, {0, -.01f, .76f, .4f}, {0, 0, 2.71f, 1.1f}, {0, 0, .36f, .36f}, {0, -.03f, 2.95f, 1.63f}, {.01f, .01f, 2.26f, 1.05f}};
    const float *f = FOOT[kind], q[16] = {r[0] * f[2], 0, r[2] * f[3], r[3] + r[0] * f[0] + r[2] * f[1], r[4] * f[2], 1, 0, r[7] + r[4] * f[0], r[8] * f[2], 0, r[10] * f[3], r[11] + r[8] * f[0] + r[10] * f[1], 1, 1, 1, 1}; for (float v : q) g.F[T_SHADE].add() = v; g.Fc[T_SHADE].add() = c;
  }
  // (lean: how much it climbs a metre along its x)
  bool thing(int kind, double x, double y, double z, double yaw, double lean = 0) { const int k = kindAt(x, z); const double h = heightAt(x, z); if (k < 0 || k == 2 || k == 3 || !(ab(h - y) < 1)) return false; { const double c[3] = {x, h + .5, z}; placed::Hit t; if (placed::inside(c, .3, t)) return false; } y = h; /* (on the ground there, never on the tarmac or over a kerb) */ const int c = cellOf(x, z, y); const float C = (float)fcos(yaw), S = (float)fsin(yaw), r[16] = {C, 0, S, (float)x, (float)lean, 1, 0, (float)y, -S, 0, C, (float)z, 1, 1, 1, 1}; for (float q : r) g.F[kind].add() = q; g.Fc[kind].add() = c; shaded(kind, r, c); return true; }

  void begin(int plot, u32 seed) {
    g.plot = plot; g.unit = 0; g.R.a = seed; g.cells.clear(); g.segs.clear(); g.C.n = g.P.n = g.Pc.n = g.seg.n = 0; for (int k = 0; k < THINGS; k++) g.F[k].n = g.Fc[k].n = 0;
  }
  // one more walk, or row of what else is paved; true: that was the last, and its people are in
  bool work() {
    const int u = g.unit++; if (u < g.H->nw) { if (g.H->wk(u).kind == 2) over(u); else walkway(u); return false; } if (u < g.H->nw + OPEN) { open(u - g.H->nw); return false; } finish(); return true;
  }
  // (pave: how wide the walk is; side: the road's: 1, -1)
  void pieces(double pave, int side) {
    const int n = g.S.n; // straight pieces of it: turning under 20 degrees, up to 90 m, their heights on a line within 5 cm
    const Stop* S = g.S.p;
    for (int i = 0; i < n;) {
      if (!S[i].ok) { i++; continue; } int j = i;
      while (j + 1 < n && S[j + 1].ok) {
        const Stop &a = S[i], &b = S[j + 1]; const double D = hyp2(b.x - a.x, b.z - a.z), D1 = D == 0 ? 1 : D; if (D > 90) break;
        const double d0x = S[i + 1].x - a.x, d0z = S[i + 1].z - a.z, l = hyp2(d0x, d0z), cs = ((b.x - a.x) * d0x + (b.z - a.z) * d0z) / ((l == 0 ? 1 : l) * D1); if (j > i && cs < 0.94) break;
        bool line = true; for (int k = i + 1; k <= j && line; k++) { const double t = hyp2(S[k].x - a.x, S[k].z - a.z) / D1; if (ab(a.y + (b.y - a.y) * t - S[k].y) > 0.05) line = false; } if (!line) break; j++;
      }
      if (j > i) piece(pave, side, S[i], S[j], i && S[i - 1].junction, j + 1 < n && S[j + 1].junction); i = j == i ? i + 1 : j;
    }
  }
  void piece(double pave, int side, const Stop& a, const Stop& b, bool ja, bool jb) {
    Rnd& R = g.R; const double mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
    const double len = hyp2(b.x - a.x, b.z - a.z); if (len < 3) return; const double sd = side, ux = (b.x - a.x) / len, uz = (b.z - a.z) / len, nx = -uz * sd, nz = ux * sd; // (n: away from the street's middle)
    const double width = pave * 0.55, rise = b.y - a.y, want = len * densAt(mx, mz, false); const int cnt = (int)fl(want + R());
    for (int k = 0; k < cnt; k++) {
      const double o = (R() - 0.5) * width; const bool walk = L.walk != 0 && R() < 0.85; const double sp = walk ? 1.05 + R() * 0.55 : 0, at = R() * (walk ? 2 * len : len), turn = R() < 0.5 ? 3.141592653589793 : 0, yaw = jatan2(ux, uz) + turn + (R() - 0.5) * 1.4; double y0 = a.y, up = rise, e = o; const double tries[5] = {o, o * .3, pave * .3, pave * .4, -pave * .4}; // (then beside what stands in the way: by the houses, by the kerb)
      { bool good = false; for (int t = 0; t < 5 && !good; t++) { double h[3]; e = tries[t]; good = true; for (int q = 0; q < 3 && good; q++) { const double f = q / 2.0 * len; const int kind = Crowd::foot(a.x + ux * f + nx * e, a.z + uz * f + nz * e, a.y + rise * q / 2, h[q]); good = kind >= 0 && walkedOn(kind) && ab(h[q] - a.y - rise * q / 2) < .3; } good = good && !stands(a.x + nx * e, h[0], a.z + nz * e, b.x + nx * e, h[2], b.z + nz * e); if (good) { y0 = h[0]; up = h[2] - h[0]; } } if (!good) continue; } // (on the walk's own surface, where this one goes; none of it the road's)
      person(a.x + nx * e, y0, a.z + nz * e, len, ux, uz, up, sp, at, 0, yaw);
    }
    if (L.furn != 0) village ? lane(pave, sd, a, b, ja, jb, len, ux, uz, nx, nz) : street(pave, sd, a, b, ja, jb, len, ux, uz, nx, nz);
  }
  // what stands and lies along the kerb of a stretch of sidewalk (#993): a hydrant now and then, a litter basket at the corner, benches where it is wide; where the houses are tall, newspaper boxes, bicycles
  // at a rack, a mailbox; and on the evenings the trucks come, some streets' and not others', their trash in heaps. A manhole now and then in the road beside it
  void street(double pave, double sd, const Stop& a, const Stop& b, bool ja, bool jb, double len, double ux, double uz, double nx, double nz) {
    Rnd& R = g.R; const double rise = b.y - a.y, lean = rise / len * sd, in = jatan2(nx, nz), edge = -(pave * .5 - .5); double tall = 0; auto put = [&](int kind, double t, double o, double yaw) { const double f = t / len; if (tall == 0) { double h; const int k = Crowd::foot(a.x + ux * t + nx * o, a.z + uz * t + nz * o, a.y + rise * f, h); if (kind == T_HYDRANT || k < 0 || k == squares::GROUND || !walkedOn(k)) return false; } return thing(kind, a.x + ux * t + nx * o, a.y + rise * f, a.z + uz * t + nz * o, yaw, kind == T_HYDRANT || kind == T_CONE ? 0 : ab(yaw - in) < .5 ? lean : 0); };
    { const double x = (a.x + b.x) / 2 + nx * 6, z = (a.z + b.z) / 2 + nz * 6; const Row<Upright>& W = HITS.walls(x, z, 14); for (int k = 0; k < W.n; k++) if (W.p[k].hl > 3 && W.p[k].hw > 3) tall = hi(tall, W.p[k].y1 - a.y); }
    const bool town = tall > 9, lived = tall > 0, out = lived && h2of(a.x, a.z) < (town ? .6 : .25); // (out: its trash is out. Not lived: no house along it, a park's path: bins and benches only, and those on what is paved)
    for (int e = 0; e < 2; e++) if ((e ? jb : ja) && R() < (town ? .7 : .3)) put(R() < .4 ? T_BASKETFUL : T_BASKET, e ? len - 1.3 : 1.3, edge + .15, in + (R() - .5));
    for (double t = 3 + R() * 6; t < len - 3;) {
      const double p = R(), q = R(), o = edge + (q - .5) * .2; double step = town ? 3 + R() * 6 : 6 + R() * 12; // (how far on the next is)
      if (p < .09) put(T_HYDRANT, t, edge, in + 3.14159265 + (q - .5) * .4);
      else if (out && p < .62) { const int n = 1 + (int)(R() * (town ? 4 : 1.5)); double s = t; for (int k = 0; k < n && s < len - 2; k++) { const double w = R(); const int kind = w < .5 ? T_HEAP : w < .75 ? T_RECYCLING : T_BOXES; put(kind, s, edge + .3 + (R() - .5) * .25, in + (R() < .5 ? 3.14159265 : 0) + (R() - .5) * .3); s += (kind == T_HEAP ? 2.7 : kind == T_BOXES ? 2.3 : 1.9) + R() * .4; } step += s - t; }
      else if (town) { if (p < .72) put(q < .5 ? T_NEWS : T_NEWS2, t, o + .1, in + 3.14159265); else if (p < .84) { put(q < .4 ? T_RACK : T_RACK2, t, o + .25, in + 1.5708 * (R() < .3) + (R() - .5) * .2); step += 1; } else if (p < .87) put(T_MAIL, t, edge + .1, in + 3.14159265); else if (p < .9) put(T_CRATES, t, edge + .1, in + q); else if (p < .92) put(T_CONE, t, edge, q); }
      if (L.furn >= 2 && pave >= 4.5 && p > .92) put(T_BENCH, t, edge + .5, in);
      t += step;
    }
    for (double t = R() * 40; t < len; t += 18 + R() * 40) hole(a.x + ux * t - nx * (pave * .5 + 1.5 + R() * 3), a.y + rise * t / len, a.z + uz * t - nz * (pave * .5 + 1.5 + R() * 3));
  }
  // ---- a mountain village's (#891): what stands along its walks and lanes, and behind them where there is room
  // is there room for something r m round, on ground that is nearly level (y: its own), off the road and clear of walls and trunks?
  static bool room(double x, double z, double r, double y0, double& y) {
    const auto on = [](double x, double z, double& h) { squares::Face f; if (!MAP.on || !squares::sheet(x, z, f) || squares::wet(f) || !walkedOn(f.kind)) return false; h = f.y; return true; }; double h; if (!on(x, z, y) || ab(y - y0) > 2) return false;
    for (int q = 0; q < 4; q++) { const double e = q < 2 ? r : -r, a = q & 1 ? e : 0, b = q & 1 ? 0 : e; if (!on(x + a, z + b, h) || ab(h - y) > .1 + r * .12) return false; }
    const Row<Upright>& W = HITS.walls(x, z, r + 1); for (int i = 0; i < W.n; i++) { const Upright& B = W.p[i]; if (B.y1 < y + .2 || B.y0 > y + 3) continue; const double dx = x - B.x, dz = z - B.z; if (ab(dx * B.ux + dz * B.uz) < B.hl + r && ab(-dx * B.uz + dz * B.ux) < B.hw + r) return false; }
    const Row<Trunk>& T = HITS.stems(x, z, r + 2); for (int i = 0; i < T.n; i++) if (hyp2(x - T.p[i].x, z - T.p[i].z) < r + T.p[i].r + .3) return false; const double c[3] = {x, y + .5, z}; placed::Hit t; return !placed::inside(c, .3, t);
  }
  // it, put there: turned by yaw, standing upright
  void put(int kind, double x, double y, double z, double yaw) { const int c = cellOf(x, z, y); const float C = (float)fcos(yaw), S = (float)fsin(yaw), r[16] = {C, 0, S, (float)x, 0, 1, 0, (float)y, -S, 0, C, (float)z, 1, 1, 1, 1}; for (float q : r) g.F[kind].add() = q; g.Fc[kind].add() = c; shaded(kind, r, c); }
  void lane(double pave, double sd, const Stop& a, const Stop& b, bool ja, bool jb, double len, double ux, double uz, double nx, double nz) {
    Rnd& R = g.R; const double rise = b.y - a.y, in = jatan2(nx, nz), edge = -(pave * .5 - .35), back = pave * .5; /* (o: from the walk's middle, away from the road) */
    const auto at = [&](int kind, double t, double o, double yaw, double r) { if (t < 0 || t > len) return false; const double x = a.x + ux * t + nx * o, z = a.z + uz * t + nz * o; double y; if (!room(x, z, r, a.y + rise * t / len, y)) return false; put(kind, x, y, z, yaw); return true; };
    int homes = 0; { const double x = (a.x + b.x) / 2, z = (a.z + b.z) / 2; const Row<Upright>& W = HITS.walls(x, z, 45); i32 last = -1; for (int k = 0; k < W.n; k++) if (W.p[k].hl > 2.5 && W.p[k].hw > 2.5 && W.p[k].id != last) homes++, last = W.p[k].id; }
    const double busy = densAt((a.x + b.x) / 2, (a.z + b.z) / 2, false) / hi(L.dens, 1e-6), PI_ = 3.14159265; const bool town = homes > 3, centre = busy > .025;
    for (int e = 0; e < 2; e++) if (e ? jb : ja) { const double t = e ? len - 1.5 : 1.5; const double p = R(); if (p < .3) at(T_WAYSIGN, t, back - .3, in + R() * 6.28, .15); else if (p < .36) at(T_PATHMAP, t, back + .8, in, 1); else if (p < .44) at(T_ROBI, t, back - .25, in, .2); }
    if (!town && homes < 2) { // out among the meadows
      for (double t = R() * 25; t < len; t += 25) at(T_SNOWPOLE, t, edge, in, .05);
      const double p = R(), t = R() * len; if (p < .1) at(T_BALES, t, back + 4 + R() * 6, in + R() * 3, 1.6); else if (p < .2) at(T_PLANK, t, back + .6, in, .9) ? (void)(R() < .5 && at(T_ROBI, t + 1.8, back + .5, in, .2)) : (void)0; else if (p < .25) at(T_PICNIC, t, back + 2.5, in + (R() - .5), 1.3); return;
    }
    for (double t = 2 + R() * 7; t < len - 1;) {
      const double p = R(), q = R(); double step = (centre ? 4 : 7) + R() * (centre ? 7 : 14);
      if (p < .24) { at(T_TUB, t, q < .5 ? edge + .1 : back - .1, in + q * 6, .35); if (q < .3) at(T_TUB, t + 1.1, q < .5 ? edge + .1 : back - .1, in + q * 9, .35); }
      else if (p < .38) at(T_PLANTER, t, back + .1, in, .6);
      else if (p < .47) { at(T_PLANK, t, back + .15, in, .8); if (q < .35) at(T_ABIN, t + 1.5, back, in, .25); }
      else if (p < .53) at(T_BIKES, t, back + .4, in + PI_ * (q < .5), .9);
      else if (p < .62) { at(T_LOGS, t, back + 1.2 + q, in, 1.1); step += 2; }
      else if (p < .66) { at(T_TROUGH, t, back + .7, in, 1); step += 2; }
      else if (p < .69) at(T_LETTERS, t, back - .1, in, .25);
      else if (p < .72) at(T_FLAG, t, back + 1.5, q * 6.28, .4);
      else if (p < (centre ? .9 : .74)) { const int n = 1 + (int)(q * 3.2); int k = 0; for (; k < n; k++) if (!at(T_CAFE, t + 1.5 + k * 3.1, back + 1.9, in + (R() - .5) * .5, 1.4)) break; if (k) { at(T_CHALK, t, back - .2, in + .3, .35); step += k * 3.1; } }
      else if (p < (centre ? .93 : .8)) at(T_PICNIC, t, back + 2.2, in + (q - .5), 1.3);
      else if (p > .985) at(T_BUSSTOP, t, edge, in + PI_ / 2, .1);
      t += step;
    }
  }
  static double h2of(double x, double z) { const double v = fsin(fl(x / 120) * 127.1 + fl(z / 120) * 311.7) * 43758.5453; return v - fl(v); }
  // a manhole's cover, lying as the road does there
  void hole(double x, double y, double z) {
    double h[5]; static const double D[5][2] = {{0, 0}, {.4, 0}, {-.4, 0}, {0, .4}, {0, -.4}}; for (int k = 0; k < 5; k++) if (foot(x + D[k][0], z + D[k][1], y, h[k]) != squares::ROAD) return; const double gx = (h[1] - h[2]) / .8, gz = (h[3] - h[4]) / .8; if (ab(gx) > .15 || ab(gz) > .15 || ab(h[1] + h[2] - 2 * h[0]) > .02 || ab(h[3] + h[4] - 2 * h[0]) > .02) return;
    const int c = cellOf(x, z, h[0]); const float r[16] = {1, 0, 0, (float)x, (float)gx, 1, (float)gz, (float)h[0], 0, 0, 1, (float)z, 1, 1, 1, 1}; for (float q : r) g.F[T_HOLE].add() = q; g.Fc[T_HOLE].add() = c;
  }
  // ---- a square's people (ways.h), on its walks, over its crossings, and about on what else is paved
  static const int OPEN = 40;
  // the squares whose ways and near ground are in, those that went; all: none of them
  void roads(bool all) {
    for (int k = 0; k < nB; k++) if (B[k].on) { const int a = (int)fl(B[k].x0 / squares::SIDE_M + .5), c = (int)fl(B[k].z0 / squares::SIDE_M + .5); ways::Head* h = all ? 0 : ways::at(a, c); if (h != B[k].H || h->uid != B[k].uid) drop(k); }
    if (!all) for (int q = 0; q < MAP.na * MAP.nc; q++) { ways::Head* h = (ways::Head*)MAP.s[q].w; if (!h) continue; bool had = false; for (int k = 0; k < nB && !had; k++) had = B[k].on && B[k].H == h; if (had) continue; const int k = add(h->a * squares::SIDE_M, h->c * squares::SIDE_M, squares::SIDE_M); B[k].H = h; B[k].uid = h->uid; }
  }
  void beginOn(int plot) { ways::Head* h = B[plot].H; g.H = h; begin(plot, (u32)(h->a * 73856093) ^ (u32)(h->c * 19349663) ^ 0x5eed);
    for (int i = 0; i < h->nw; i++) { const ways::Walk& w = h->wk(i); const ways::P3* p = h->of<ways::P3>(h->pt) + w.at; for (int j = 0; j + 1 < w.n; j++) { const double v[5] = {h->px(p[j]), h->pz(p[j]), h->px(p[j + 1]), h->pz(p[j + 1]), w.kind == 2 ? 2.5 : hi(3, w.width * .6)}; g.segs.put((int)fl((v[0] + v[2]) / 100), (int)fl((v[1] + v[3]) / 100)); for (double x : v) g.seg.add() = x; } } }
  static bool walkedOn(int k) { using namespace squares; return k == WALK || k == PAVERS || k == KERB || k == GROUND || k == GRAVEL || k == SAND || k == SIDE || k == STONE || k == DECK; }
  // what one stands on there, near height y -> its kind (-1: nothing)
  static int foot(double x, double z, double y, double& h) { squares::Face f; if (!squares::at(x, z, y + .3, f, .7) || ab(f.y - y) > 1.2) return -1; h = f.y; return f.kind; }
  // is a walk's end a corner of the street: does a crossing begin there? (only asked round a city: its own corners have no litter bins)
  static bool corner(const ways::Head& h, double x, double z) { for (int i = 0; i < h.nw; i++) { const ways::Walk& w = h.wk(i); if (w.kind != 2) continue; const ways::P3* p = h.of<ways::P3>(h.pt) + w.at; for (int e = 0; e < w.n; e += hi(1, w.n - 1)) if (hyp2(h.px(p[e]) - x, h.pz(p[e]) - z) < 3) return true; } return false; }
  void walkway(int i) {
    const ways::Head& h = *g.H; const ways::Walk& w = h.wk(i); const ways::P3* p = h.of<ways::P3>(h.pt) + w.at; g.S.n = 0; int left = 0, right = 0; const double out = w.width / 2 + .7;
    for (int k = 0; k + 1 < w.n; k++) {
      const double x0 = h.px(p[k]), z0 = h.pz(p[k]), y0 = h.py(p[k]), dx = h.px(p[k + 1]) - x0, dz = h.pz(p[k + 1]) - z0, dy = h.py(p[k + 1]) - y0, l = hyp2(dx, dz); if (l < .05) continue; const int m = (int)hi(1, __builtin_ceil(l / 5));
      for (int q = k || g.S.n ? 1 : 0; q <= m; q++) { const double t = (double)q / m, x = x0 + dx * t, z = z0 + dz * t; Stop s = {x, y0 + dy * t, z, 1, 0}; double y; const int kind = foot(x, z, s.y, y); if (!walkedOn(kind)) s.ok = 0; else s.y = y; g.S.add() = s;
        const double nx = -dz / l * out, nz = dx / l * out; double q2; left += foot(x + nx, z + nz, s.y, q2) == squares::ROAD; right += foot(x - nx, z - nz, s.y, q2) == squares::ROAD; }
    }
    if (g.S.n < 2) return; if (const squares::Slot* s = squares::slot(h.a, h.c); s && s->is & 16) for (int e = 0; e < g.S.n; e += g.S.n - 1) { Stop& q = g.S.p[e]; q.junction = corner(h, q.x, q.z); } pieces(w.width, left > right ? -1 : 1); // (piece's n: away from the road)
  }
  // Over a road (people.js crowd_low.mat, each): one of these waits, crosses as it may, waits, and comes back the next time. Its row: along the crossing at P[8] as a walker's, but
  // back and forth over P[11] m, a cycle's walk, of which only the middle len are gone and the rest stood; P[9]: -(1 + how far out the kerbs are at both ends, dm, 7 bits each, how deep, cm, 6, and
  // the road's crown, cm, 4)
  void over(int i) {
    const ways::Head& h = *g.H; const ways::Walk& w = h.wk(i); if (w.joint < 0 || w.leg == 255) return; const ways::Joint& j = h.jt(w.joint); const ways::Arm& a = h.am(j.leg + w.leg); if (j.kind != ways::J_SIGNALS && a.ctl != ways::C_STOP && a.cls < 4) return; // (nobody walks out into an avenue that nothing stops)
    const ways::P3 *p = h.of<ways::P3>(h.pt) + w.at, *e = p + w.n - 1; const double OUT = .9; double x0 = h.px(*p), z0 = h.pz(*p), dx = h.px(*e) - x0, dz = h.pz(*e) - z0, l = hyp2(dx, dz); if (l < 3 || l > 45) return; dx /= l; dz /= l; x0 -= dx * OUT; z0 -= dz * OUT; l += 2 * OUT;
    const double y0 = h.py(*p), y1 = h.py(*e), E = ways::every(j), may = (j.kind == ways::J_SIGNALS ? E - ways::GO - ways::AMBER - ways::WAIT : 30) - 1.5;
    // the ground along it: a step down near each end, or none
    Vec<double> H; const int n = (int)(l / .25); for (int k = 0; k <= n; k++) { const double s = l * k / n; double y; const int kind = foot(x0 + dx * s, z0 + dz * s, y0 + (y1 - y0) * s / l, y); if (kind < 0) return; H.push(y); }
    double st[2] = {0, 0}, fall[2] = {0, 0}; const int near_ = (int)(3.5 / .25); for (int q = 0; q < 2; q++) for (int k = 0; k + 2 < H.n && k < near_; k++) { const double d = q ? H[H.n - 1 - k] - H[H.n - 3 - k] : H[k] - H[k + 2]; if (d > fall[q]) { fall[q] = d; st[q] = (k + 1) * .25; } } for (int q = 0; q < 2; q++) if (fall[q] < .07) fall[q] = st[q] = 0;
    const double drop = lo(.63, hi(fall[0], fall[1])), a0 = H[0] + (st[0] > 0 ? 0 : drop), a1 = H[H.n - 1] + (st[1] > 0 ? 0 : drop), crown = clampd(H[H.n / 2] - ((a0 + a1) / 2 - drop), 0, .15); const double code = -(1 + jround(st[0] * 10) + 128 * jround(st[1] * 10) + 16384 * jround(drop * 100) + 1048576 * jround(crown * 100));
    Rnd& R = g.R; const double cx = x0 + dx * l / 2, cz = z0 + dz * l / 2; const int m = (int)lo(24, fl(densAt(cx, cz, false) * 22 + R())); float& busy = h.of<float>(h.busy)[i]; const double off = ways::since(h, i, 0);
    for (int k = 0; k < m; k++) {
      double sp = 1.1 + R() * .5; if (l / sp > may) sp = l / may; if (sp > 2.2) return; const double late = R() * lo(4, may - l / sp), Lp = sp * E, o = (R() - .5) * 2.2, lead = (E - l / sp) / 2 - late, turn = R() < .5 ? 0 : E; // (lead: how long before it may go its turn begins)
      const double at = around1((off + lead + turn) * sp, 2 * Lp); person(x0 - dz * o, a0, z0 + dx * o, l, dx, dz, a1 - a0, sp, at, code, Lp); busy = (float)hi(busy, late + l / sp);
    }
  }
  // what is paved and no walk's: squares, park paths: people about, on short straight walks
  void open(int row) {
    const Plot& C = B[g.plot]; Rnd& R = g.R; const double D = C.size / OPEN; auto on = [&](double x, double z, double& y) { squares::Face f; if (!squares::sheet(x, z, f) || (f.kind != squares::WALK && f.kind != squares::PAVERS && f.kind != squares::GRAVEL)) return false; y = f.y; return !inRoad(x, z); };
    for (int i = 0; i < OPEN; i++) {
      const double x = C.x0 + (i + R()) * D, z = C.z0 + (row + R()) * D; double y, y1 = 0; if (!on(x, z, y)) continue; const double want = D * D * (0.004 + densAt(x, z, true) * 0.06) * L.dens;
      for (int k = 0, m = (int)fl(want + R()); k < m; k++) { const double px = x + (R() - .5) * 3, pz = z + (R() - .5) * 3; if (!on(px, pz, y)) continue; const double a = R() * 6.28, ux = fsin(a), uz = fcos(a); double len = L.walk != 0 && R() < .6 ? 5 + R() * 20 : .01;
        if (len > 1) { auto clear = [&](double q) { double y2; if (!on(px + ux * q, pz + uz * q, y1)) return false; for (double t = 2; t < q; t += 2) if (!on(px + ux * t, pz + uz * t, y2) || ab(y2 - y - (y1 - y) * t / q) > .08) return false; return true; }; while (len > 4 && !clear(len)) len *= .6; if (len <= 4) len = .01; }
        person(px, y, pz, len, ux, uz, len > 1 ? y1 - y : 0, len > 1 ? 1 + R() * .5 : 0, R() * 2 * len, 0, R() * 6.28); }
    }
  }
  static float* sorted(const List<float>& V, const List<i32>& of, i32* at, int nC, int stride) { // (rows by cell, in the order they came)
    if (!of.n) return 0; float* out = (float*)halloc(of.n * 64); int s = 0; i32* first = (i32*)halloc(nC * 4 + 4); for (int c = 0; c < nC; c++) { i32* q = (i32*)((u8*)at + c * stride); q[0] = first[c] = s; s += q[1]; }
    for (int i = 0; i < of.n; i++) memcpy(out + first[of.p[i]]++ * 16, V.p + i * 16, 64); hfree(first); return out;
  }
  void finish() {
    Plot& C = B[g.plot]; C.done = 1; C.stale = 1; dirty = 1; C.nC = g.C.n; C.nP = g.Pc.n; people += C.nP; C.C = (Cell*)halloc(C.nC * sizeof(Cell) + 16);
    for (int i = 0; i < g.Pc.n; i++) g.C.p[g.Pc.p[i]].n++; for (int k = 0; k < THINGS; k++) { things += g.Fc[k].n; for (int i = 0; i < g.Fc[k].n; i++) g.C.p[g.Fc[k].p[i]].fn[k]++; } memcpy(C.C, g.C.p, C.nC * sizeof(Cell));
    // (p0 and n, f0[k] and fn[k] aren't neighbours in a cell: through a pair of their own)
    i32* two = (i32*)halloc(C.nC * 8 + 8); auto rows = [&](const List<float>& V, const List<i32>& of, auto n, auto at) { for (int c = 0; c < C.nC; c++) two[c * 2 + 1] = n(C.C[c]); float* o = sorted(V, of, two, C.nC, 8); for (int c = 0; c < C.nC; c++) at(C.C[c]) = o ? two[c * 2] : 0; return o; };
    C.P = rows(g.P, g.Pc, [](Cell& c) { return c.n; }, [](Cell& c) -> i32& { return c.p0; }); for (int k = 0; k < THINGS; k++) C.F[k] = rows(g.F[k], g.Fc[k], [k](Cell& c) { return c.fn[k]; }, [k](Cell& c) -> i32& { return c.f0[k]; });
    hfree(two); C.R = C.nP ? (float*)halloc(C.nP * 64) : 0; stop();
  }
  void stop() { g.H = 0; g.plot = -1; }
  void drop(int k) { Plot& C = B[k]; if (g.plot == k) stop(); people -= C.nP; for (int c = 0; c < C.nC; c++) for (int n : C.C[c].fn) things -= n; hfree(C.C); hfree(C.P); hfree(C.R); for (float* f : C.F) hfree(f); const int s = C.stamp; memset(&C, 0, sizeof C); C.stamp = s + 1; dirty = 1; for (int q = 0; q < 2; q++) T[k * 2 + q].n = 0; }

  // the people within r of (x, z) at time t: f(where they are, their row, its chunk)
  template <class Fn> void each(double t, double x, double z, double r, Fn f) {
    const double far = r + CELL * 0.71;
    for (int b = 0; b < nB; b++) { Plot& C = B[b]; if (!C.done || x < C.x0 - far - CELL || x > C.x0 + C.size + far + CELL || z < C.z0 - far - CELL || z > C.z0 + C.size + far + CELL) continue;
      for (int c = 0; c < C.nC; c++) { const Cell& q = C.C[c]; const double most = r + q.out + 5; /* (5: those shoved aside) */ if (ab(q.x - x) > most || ab(q.z - z) > most) continue;
        for (int i = q.p0; i < q.p0 + q.n; i++) {
          float* P = C.P + i * 16; const double h = P[10]; if (!(h > 0)) continue; // (hidden: knocked over)
          if (P[9] < 0) { double s, y, turn, go; crossing(P, t, s, y, turn, go); const double px = P[0] + P[4] * s, pz = P[2] + P[5] * s; if ((px - x) * (px - x) + (pz - z) * (pz - z) > r * r) continue; f(Met{(double)b, (double)i, px, y, pz, jatan2(P[4], P[5]) + turn, go > 0 ? P[7] : 0, h, go > 0 ? around1(go / (hi(h, 0.5) * L.stride), 1) : 0, P[12], P[13], P[14], P[15]}, P, C); continue; }
          const double len = hi(P[3], 0.001), sp = P[7]; const bool walk = sp > 0.001; const double dist = t * sp + P[8], u = around1(dist, 2 * len), s = len - ab(u - len), px = P[0] + P[4] * s, pz = P[2] + P[5] * s; if ((px - x) * (px - x) + (pz - z) * (pz - z) > r * r) continue;
          f(Met{(double)b, (double)i, px, P[1] + P[6] * s / len, pz, walk ? jatan2(P[4], P[5]) + (u >= len ? 3.141592653589793 : 0) : P[11], walk ? sp : 0, h, walk ? around1(dist / (hi(h, 0.5) * L.stride), 1) : 0, P[12], P[13], P[14], P[15]}, P, C); } } }
  }
  // one who crosses a road (over's row), as crowd_low.mat has it: s how far over, y, turn (0 on its way there, pi back), go: how far it has walked this time (0: it stands)
  static void crossing(const float* P, double t, double& s, double& y, double& turn, double& go) {
    const double len = P[3], sp = P[7], Lp = P[11], u = around1(t * sp + P[8], 2 * Lp), tri = Lp - ab(u - Lp), pad = (Lp - len) / 2; s = clampd(tri - pad, 0, len); const bool back = u >= Lp; turn = 3.141592653589793 * (smooth(Lp - sp, Lp, u) - smooth(2 * Lp - sp, 2 * Lp, u)); go = s > 0 && s < len ? (back ? len - s : s) : 0;
    double c = -P[9] - 1; const double crown = fl(c / 1048576); c -= crown * 1048576; const double drop = fl(c / 16384); c -= drop * 16384; const double d1 = fl(c / 128), d0 = c - d1 * 128, f = s / len; const double in = (d0 > 0 ? smooth(d0 / 10 - .12, d0 / 10 + .12, s) : 1) * (d1 > 0 ? smooth(d1 / 10 - .12, d1 / 10 + .12, len - s) : 1); y = P[1] + P[6] * f - in * (drop - crown * 4 * f * (1 - f)) / 100;
  }
  void moved(Plot& C) { C.stale = 1; dirty = 1; }
  // the next chunk in reach to work out (-1: none)
  int wanted(V3 c) const { const double gy = heightAt(c.x, c.z), up = gy == gy ? c.y - gy : 0; for (int k = 0; k < nB; k++) { const Plot& C = B[k]; if (!C.on || C.done || (C.H && (!squares::slot(C.H->a, C.H->c)->n || (placed::here(C.H->a, C.H->c) && !placed::at(C.H->a, C.H->c))))) continue; /* (nor before what stands on it is in) */ const double hs = C.size / 2, dx = hi(ab(c.x - (C.x0 + hs)) - hs, 0), dz = hi(ab(c.z - (C.z0 + hs)) - hs, 0); if (sq(dx * dx + dz * dz + up * up) < L.reach + 60) return k; } return -1; }
  // who is drawn from here, and as which figure
  void gather(V3 p) {
    near = far = 0; bool things = false; int fn[THINGS] = {}; dirty = 0;
    for (int b = 0; b < nB; b++) { Plot& C = B[b]; if (!C.done) continue; int n[2] = {0, 0};
      for (int c = 0; c < C.nC; c++) { Cell& q = C.C[c]; const double dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z, d = hi(0, sq(dx * dx + dy * dy + dz * dz) - CELL * 0.71); const int s = (d > L.reach ? 0 : d < L.near ? 1 : 2) | (d <= L.reach && d < L.furnR ? 4 : 0);
        if ((s ^ q.side) & 3) C.stale = 1; if ((s ^ q.side) & 4 || (C.stale & 2)) things = true; q.side = s; if (s & 3) n[(s & 3) - 1] += q.n; if (s & 4) for (int k = 0; k < THINGS; k++) fn[k] += q.fn[k]; }
      near += n[0]; far += n[1]; if (!C.stale) continue; C.stale = 0;
      for (int k = 0, at = 0; k < 2; k++) { Tile& t = T[b * 2 + k]; float* o = C.R + at * 16; t.at = (double)(uptr)o; t.n = n[k]; t.ver = ++ver; at += n[k]; float *w = o, lw[3] = {__builtin_inff(), __builtin_inff(), __builtin_inff()}, hg[3] = {-lw[0], -lw[0], -lw[0]};
        for (int c = 0; c < C.nC; c++) { const Cell& q = C.C[c]; if ((q.side & 3) != k + 1 || !q.n) continue; memcpy(w, C.P + q.p0 * 16, q.n * 64);
          for (int i = 0; i < q.n; i++, w += 16) for (int s = 0; s < 2; s++) { const float D = w[3] * s, v[3] = {w[0] + w[4] * D, w[1] + w[6] * s, w[2] + w[5] * D}; for (int a = 0; a < 3; a++) { if (v[a] < lw[a]) lw[a] = v[a]; if (v[a] > hg[a]) hg[a] = v[a]; } } }
        for (int a = 0; a < 3; a++) { t.box[a] = lw[a]; t.box[a + 3] = hg[a]; } } }
    { const auto shown = [&](const Loose& l) { const double dx = l.P.x - p.x, dz = l.P.z - p.z; return dx * dx + dz * dz < L.furnR * L.furnR; }; for (int e = 0; e < nLoose; e++) if (shown(ls[e])) { fn[ls[e].kind]++; fn[T_SHADE] += !ls[e].live; } if (flung) things = true; flung = 0; }
    for (int k = 0; k < THINGS; k++) { if (!things && (int)furn[k].n == fn[k]) continue; if (fn[k] > fCap[k]) { hfree(FR[k]); FR[k] = (float*)halloc((fCap[k] = fn[k] + fn[k] / 2) * 64); }
      Tile& t = furn[k]; float* w = FR[k]; t.at = (double)(uptr)w; t.n = fn[k]; t.ver = ++ver; for (int a = 0; a < 3; a++) { t.box[a] = INF; t.box[a + 3] = -INF; }
      for (int b = 0; b < nB; b++) if (B[b].done) for (int c = 0; c < B[b].nC; c++) { const Cell& q = B[b].C[c]; if (!(q.side & 4) || !q.fn[k]) continue; memcpy(w, B[b].F[k] + q.f0[k] * 16, q.fn[k] * 64); for (int i = 0; i < q.fn[k]; i++, w += 16) for (int a = 0; a < 3; a++) { const double v = w[3 + a * 4]; t.box[a] = lo(t.box[a], v); t.box[a + 3] = hi(t.box[a + 3], v); } }
      for (int e = 0; e < nLoose; e++) { const Loose& l = ls[e]; const double dx = l.P.x - p.x, dz = l.P.z - p.z; if (!(dx * dx + dz * dz < L.furnR * L.furnR) || (k == T_SHADE ? l.live : l.kind != k)) continue; drawn(l, k == T_SHADE, w); for (int a = 0; a < 3; a++) { const double v = w[3 + a * 4]; t.box[a] = lo(t.box[a], v); t.box[a + 3] = hi(t.box[a + 3], v); } w += 16; } }
  }

  // ---- what stands on the sidewalks, to whoever runs into it: as a wall, or sent flying
  // each within r, as it stands: f(kind, its row, its plot, which of the kind's rows, its cell)
  template <class Fn> void stood(double x, double z, double r, Fn f) const {
    if (L.furn == 0 || !things) return; const double far = r + CELL * .5 + 2; for (int b = 0; b < nB; b++) { const Plot& C = B[b]; if (!C.done || x < C.x0 - far || x > C.x0 + C.size + far || z < C.z0 - far || z > C.z0 + C.size + far) continue;
      for (int c = 0; c < C.nC; c++) { const Cell& q = C.C[c]; if (ab(q.x - x) > far || ab(q.z - z) > far) continue; for (int k = 0; k < T_SHADE; k++) if (SOLID_[k].h > 0) for (int i = q.f0[k]; i < q.f0[k] + q.fn[k]; i++) { float* R = C.F[k] + i * 16; if (R[5] != 0 && ab(R[3] - x) < r + 2 && ab(R[11] - z) < r + 2) f(k, R, b, i, q); } } }
  }
  static Upright boxOf(int kind, const float* R) { const Solid& s = SOLID_[kind]; const double x = R[3] + R[0] * s.cx + R[2] * s.cz, z = R[11] + R[8] * s.cx + R[10] * s.cz; const u32 h = ((u32)(i32)fl(x * 100) * 73856093u ^ (u32)(i32)fl(z * 100) * 19349663u) * 2654435761u; return {x, z, R[0], R[8], s.hx, s.hz, R[7] - .1, (double)R[7] + s.h, H_PART + (i32)(h >> 4), 0, 0}; }
  void walls(double x, double z, double r, bool loose, Row<Upright>& out) const { stood(x, z, r, [&](int k, const float* R, int, int, const Cell&) { if (loose || SOLID_[k].kg == 0) out.push(boxOf(k, R)); }); }
  bool within(V3 p) const { bool in = false; stood(p.x, p.z, 2, [&](int k, const float* R, int, int, const Cell&) { if (in || SOLID_[k].kg != 0) return; const Upright b = boxOf(k, R); const double dx = p.x - b.x, dz = p.z - b.z; in = p.y < b.y1 && p.y > b.y0 - 1 && ab(dx * b.ux + dz * b.uz) < b.hl && ab(-dx * b.uz + dz * b.ux) < b.hw; }); return in; }
  // its row, where it is now; under: the dark under one that lies still
  static void drawn(const Loose& l, bool under, float* w) {
    const Piece& P = l.P; if (under) { const float d = (float)(P.radius * 1.7), q[16] = {d, 0, 0, (float)P.x, 0, 1, 0, (float)(P.y - low(l)), 0, 0, d, (float)P.z, 1, 1, 1, 1}; memcpy(w, q, 64); return; }
    const Qt q = {P.qx, P.qy, P.qz, P.qw}; const V3 a = rot({1, 0, 0}, q), b = rot({0, 1, 0}, q), c = rot({0, 0, 1}, q), o = V3{P.x, P.y, P.z} - rot(l.c, q); const float m[16] = {(float)a.x, (float)b.x, (float)c.x, (float)o.x, (float)a.y, (float)b.y, (float)c.y, (float)o.y, (float)a.z, (float)b.z, (float)c.z, (float)o.z, 1, 1, 1, 1}; memcpy(w, m, 64);
  }
  static double low(const Loose& l) { const Qt q = {l.P.qx, l.P.qy, l.P.qz, l.P.qw}; double y = 0; for (const V3& h : l.hull) y = lo(y, rot(h, q).y); return -y; }
  Loose& fresh() { if (!ls) ls = (Loose*)halloc(MOST_LOOSE * sizeof(Loose)); if (nLoose == MOST_LOOSE) { int k = 0; while (k < nLoose - 1 && ls[k].live) k++; memmove(ls + k, ls + k + 1, (nLoose - 1 - k) * sizeof(Loose)); nLoose--; } return ls[nLoose++] = {}; }
  void loosen(int kind, const float* R, int plot, int i, const Cell& q, V3 v, V3 spin) {
    Plot& C = B[plot]; Gone g = {plot, C.stamp, kind, i, -1}; float *row = C.F[kind] + i * 16, *S = C.F[T_SHADE]; float M[16]; memcpy(M, R, 64); memcpy(g.row, M, 64);
    double best = 1; for (int e = q.f0[T_SHADE]; e < q.f0[T_SHADE] + q.fn[T_SHADE]; e++) { const double d = hyp2(S[e * 16 + 3] - M[3], S[e * 16 + 11] - M[11]); if (S[e * 16 + 5] != 0 && d < best) { best = d; g.shade = e; } }
    if (g.shade >= 0) { memcpy(g.under, S + g.shade * 16, 64); memset(S + g.shade * 16, 0, 44); S[g.shade * 16 + 3] = M[3]; S[g.shade * 16 + 7] = M[7]; S[g.shade * 16 + 11] = M[11]; } gone.push(g); for (int e = 0; e < 11; e++) if ((e & 3) != 3) row[e] = 0;
    const Solid& s = SOLID_[kind]; const int n = hi(1, s.parts); for (int e = 0; e < n; e++) {
      Loose& l = fresh(); l.kind = s.parts ? s.part : kind; l.plot = plot; l.stamp = C.stamp; l.live = 1; const Solid& o = SOLID_[l.kind]; l.c = {o.cx, o.h / 2, o.cz}; for (int k = 0; k < 8; k++) l.hull[k] = {k & 1 ? o.hx : -o.hx, k & 2 ? o.h / 2 : -o.h / 2, k & 4 ? o.hz : -o.hz};
      const double along = s.parts ? ((e % (n / 2)) + .5) / (n / 2) * 2 - 1 : 0, over = s.parts ? e < n / 2 ? -.4 : .4 : 0, yaw = jatan2(M[2], M[0]) + (s.parts ? rnd() * 6.28 : 0); const double lx = (s.parts ? s.cx + along * (s.hx - o.hx) : o.cx), lz = s.parts ? s.cz + over * s.hz : o.cz;
      Piece& P = l.P; P.x = M[3] + M[0] * lx + M[2] * lz; P.z = M[11] + M[8] * lx + M[10] * lz; P.y = M[7] + o.h / 2 + .03 + (s.parts ? rnd() * .25 : 0); P.qy = fsin(yaw / 2); P.qw = fcos(yaw / 2); P.mass = o.kg; P.radius = hyp3(o.hx, o.h / 2, o.hz); P.air = o.kg * .002;
      const double k = s.parts ? .55 + rnd() * .6 : 1; const V3 j = s.parts ? V3{rnd() - .5, rnd() * .5, rnd() - .5} * (len(v) * .35) : V3{0, 0, 0}, u = v * k + j; P.vx = u.x; P.vy = u.y; P.vz = u.z; P.wx = spin.x * k; P.wy = spin.y + (rnd() - .5) * 3; P.wz = spin.z * k; }
    flung = 1; dirty = 1;
  }
  // a box that drives into what is loose: each thing away from it, and what of the blow comes back to it. -> the hardest blow (closing speed, by the thing's share of the weight), and where
  static double apart(const Ram& A, const Upright& b, double& nx, double& nz) { // (how far they overlap, 0: not; n: from it to the thing)
    const double ax[4][2] = {{A.ux, A.uz}, {-A.uz, A.ux}, {b.ux, b.uz}, {-b.uz, b.ux}}; double best = INF; for (const auto& a : ax) { const double X = a[0], Z = a[1], d = (b.x - A.x) * X + (b.z - A.z) * Z, e = A.hl * ab(A.ux * X + A.uz * Z) + A.hw * ab(-A.uz * X + A.ux * Z) + b.hl * ab(b.ux * X + b.uz * Z) + b.hw * ab(-b.uz * X + b.ux * Z) - ab(d); if (e <= 0) return 0; if (e < best) { best = e; nx = d < 0 ? -X : X; nz = d < 0 ? -Z : Z; } } return best;
  }
  double ram(Ram& A, V3& at) {
    if (L.furn == 0 || !(nLoose || things)) return 0; double most = 0, nx = 0, nz = 0; const double R = hyp2(A.hl, A.hw) + 1.6;
    const auto blow = [&](double kg, V3 u, V3& kick, V3& spin) { const double vn = (A.v.x - u.x) * nx + (A.v.z - u.z) * nz; kick = spin = {0, 0, 0}; if (vn <= 0) return 0.; const double j = 1.3 * vn / (1 / A.kg + 1 / kg), dv = j / kg, tx = A.v.x - u.x - vn * nx, tz = A.v.z - u.z - vn * nz; kick = {nx * dv + tx * .3, lo(4.5, vn * .28) * (.7 + .6 * rnd()), nz * dv + tz * .3}; spin = V3{nz, 0, -nx} * lo(14, vn * .9); A.v.x -= nx * j / A.kg; A.v.z -= nz * j / A.kg; return vn * lo(1, kg * 6 / A.kg); };
    struct Hit { int kind, plot, i; const Cell* q; }; Hit hits[24]; int n = 0; stood(A.x, A.z, R, [&](int k, const float* w, int b, int i, const Cell& q) { if (SOLID_[k].kg == 0 || n == 24 || w[7] > A.y1 || w[7] + SOLID_[k].h < A.y0 + .05) return; if (apart(A, boxOf(k, w), nx, nz) > 0) hits[n++] = {k, b, i, &q}; });
    for (int e = 0; e < n; e++) { const Hit& h = hits[e]; const float* w = B[h.plot].F[h.kind] + h.i * 16; const Upright b = boxOf(h.kind, w); if (!(apart(A, b, nx, nz) > 0)) continue; V3 kick, spin; const double q = blow(SOLID_[h.kind].kg, {0, 0, 0}, kick, spin); if (q > most) { most = q; at = {b.x, b.y0 + .5, b.z}; } loosen(h.kind, w, h.plot, h.i, *h.q, kick, spin); }
    for (int e = 0; e < nLoose; e++) { Loose& l = ls[e]; Piece& P = l.P; const double r = P.radius * .7; if (ab(P.x - A.x) > R || ab(P.z - A.z) > R || P.y - r > A.y1 || P.y + r < A.y0 + .05) continue; const Upright b = {P.x, P.z, 1, 0, r, r, P.y - r, P.y + r, 0, 0, 0}; const double in = apart(A, b, nx, nz); if (!(in > 0)) continue;
      P.x += nx * in; P.z += nz * in; V3 kick, spin; const double q = blow(P.mass, {P.vx, P.vy, P.vz}, kick, spin); if (q > 0) { P.vx += kick.x; P.vy = hi(P.vy, kick.y); P.vz += kick.z; P.wx += spin.x; P.wy += spin.y; P.wz += spin.z; if (q > most && e >= nLoose - 24) { most = q; at = {P.x, P.y, P.z}; } } P.sleep = 0; l.live = 1; l.age = 0; flung = 1; dirty = 1; }
    return most;
  }
  // those in the air, tumbling and sliding, dt on: till each lies still
  void tumble(double dt) {
    for (int e = nLoose; e--;) { Loose& l = ls[e]; if (!B[l.plot].on || B[l.plot].stamp != l.stamp) { memmove(ls + e, ls + e + 1, (nLoose - 1 - e) * sizeof(Loose)); nLoose--; flung = 1; dirty = 1; continue; } if (!l.live || !(dt > 0)) continue;
      const int n = (int)hi(1, __builtin_ceil(dt * 120)); double hit[5]; Piece& P = l.P; for (int k = 0; k < n; k++) { pieceStep(P, l.hull, 8, dt / n, hit, 1); P.wx *= 1 - lo(1, 1.2 * dt / n); P.wy *= 1 - lo(1, 1.2 * dt / n); P.wz *= 1 - lo(1, 1.2 * dt / n); }
      const Row<Upright>& W = HITS.walls(P.x, P.z, 2); const double r = P.radius * .6; for (int k = 0; k < W.n; k++) { const Upright& b = W.p[k]; if (b.y1 < P.y || b.y0 > P.y + r || (b.open && HITS.open(b.id, {P.x, P.y, P.z}))) continue; double nx, nz, push; if (!Street::outOf(b.x, b.z, b.ux, b.uz, b.hl, b.hw, P.x, P.z, r, true, nx, nz, push)) continue; P.x += nx * push; P.z += nz * push; const double vn = P.vx * nx + P.vz * nz; if (vn < 0) { P.vx -= 1.3 * vn * nx; P.vz -= 1.3 * vn * nz; } }
      l.age += dt; if (P.sleep > .25 || l.age > 12) l.live = 0; flung = 1; dirty = 1; }
    for (int e = gone.n; e--;) if (const Gone& q = gone.p[e]; B[q.plot].stamp != q.stamp) gone.p[e] = gone.p[--gone.n];
  }
  void tidy() { for (int e = 0; e < gone.n; e++) { const Gone& q = gone.p[e]; Plot& C = B[q.plot]; if (C.stamp != q.stamp || !C.done) continue; memcpy(C.F[q.kind] + q.i * 16, q.row, 64); if (q.shade >= 0) memcpy(C.F[T_SHADE] + q.shade * 16, q.under, 64); } gone.n = 0; nLoose = 0; flung = 1; dirty = 1; }
};
static void clutterWalls(const Crowd* c, double x, double z, double r, bool loose, Row<Upright>& out) { if (c) c->walls(x, z, r, loose, out); }
static bool clutterAt(const Crowd* c, V3 p) { return c && c->within(p); } static void clutterReset(Crowd* c) { if (c) c->tidy(); }
static void clutterShove(double x, double z, double ux, double uz, double hl, double hw, double y, double tall, double& vx, double& vz) { if (!HITS.folk) return; V3 at; Ram R = {x, z, ux, uz, hl, hw, y + .15, y + tall, {vx, 0, vz}, 1400}; HITS.folk->ram(R, at); vx = R.v.x; vz = R.v.z; } // (a car of the traffic that was knocked off its lane)
// your vehicle into what is loose -> how hard, and where
static double clutterMeet(Vehicle& A, double id, V3& at) {
  Crowd* C = HITS.folk; if (!C || C->L.furn == 0 || !(C->things || C->nLoose)) return 0; Flight F(A); i32 alive = 0; for (int i = 0; i < A.np; i++) alive += A.P[i].alive != 0; if ((i32)id != C->boxId || alive != C->boxN) { F.makeBox(); memcpy(C->box, F.box, sizeof C->box); C->boxId = (i32)id; C->boxN = alive; }
  V3 f = rot({0, 0, -1}, F.q); f.y = 0; if (dot(f, f) < 1e-4) { f = rot({1, 0, 0}, F.q); f.y = 0; } f = unit(f); double l[2] = {INF, INF}, h[2] = {-INF, -INF}, y0 = INF, y1 = -INF; for (const V3& b : C->box) { const V3 k = F.at(b); const double u[2] = {k.x * f.x + k.z * f.z, -k.x * f.z + k.z * f.x}; for (int e = 0; e < 2; e++) { l[e] = lo(l[e], u[e]); h[e] = hi(h[e], u[e]); } y0 = lo(y0, k.y); y1 = hi(y1, k.y); }
  const double u = (l[0] + h[0]) / 2, v = (l[1] + h[1]) / 2; Ram R = {u * f.x - v * f.z, u * f.z + v * f.x, f.x, f.z, (h[0] - l[0]) / 2, (h[1] - l[1]) / 2, y0, y1, F.v, hi(50, A.h.mass)}; const double b = C->ram(R, at); F.v = R.v; return b;
}

// ---- on foot
struct Foot { V3 x, v; double head, onGround, air, blocked, shoved, gh; V3 gn; double gt; };
struct Round { const Upright* S; i32 nS; const Trunk* T; i32 nT; const Body* V; }; // (what is solid round someone)
// the walls and tunnels within r, the trees' trunks, and vehicle V
static Round roundAt(double x, double z, double r, const Body* V) { const Row<Upright>& S = HITS.walls(x, z, r, true); const Row<Trunk>& T = HITS.stems(x, z, r); return {S.p, S.n, T.p, T.n, V}; }
// a roof under (x, z) that y is over, or on: the top of a wall's box well above what else is there (never a kerb's or a railing's: those are walked round)
static void roofed(At& g, double x, double z, double y, const Round& R) {
  for (int k = 0; k < R.nS; k++) { const Upright& B = R.S[k]; if (B.y1 > y + STEP_UP || B.y1 < g.h + 2.5) continue; const double dx = x - B.x, dz = z - B.z; if (ab(dx * B.ux + dz * B.uz) > B.hl || ab(-dx * B.uz + dz * B.ux) > B.hw || (B.open && HITS.open(B.id, {x, B.y1 - 0.5, z}))) continue; g.h = B.y1; g.n = {0, 1, 0}; g.type = T_RUNWAY; g.built = 1; g.d = y + 0.75 - g.h; }
}
static bool outOfBox(const Round& R, int k, V3 f, double r, V3& out) { // (f: the feet)
  const Upright& B = R.S[k]; if (B.y1 < f.y + STEP_UP || B.y0 > f.y + TALL + 2.5) return false; // (stepped onto, or high overhead: New York's boxes start at the footprint's base, up to a few metres over the street)
  const double dx = f.x - B.x, dz = f.z - B.z, u = dx * B.ux + dz * B.uz, v = -dx * B.uz + dz * B.ux; double nu = u - hi(-B.hl, lo(B.hl, u)), nv = v - hi(-B.hw, lo(B.hw, v)), push; const double d = hyp2(nu, nv); if (d > r) return false;
  if (d > 1e-6) { push = r - d; nu /= d; nv /= d; } else { const double pu = B.hl - ab(u), pv = B.hw - ab(v); if (pu < pv) { nu = u < 0 ? -1 : 1; nv = 0; push = pu + r; } else { nu = 0; nv = v < 0 ? -1 : 1; push = pv + r; } } // (inside: out the nearest face)
  if (B.open && HITS.open(B.id, {f.x, f.y + 1, f.z})) return false; out = {(nu * B.ux - nv * B.uz) * push, 0, (nu * B.uz + nv * B.ux) * push}; return true;
}
static bool outOfTrunk(const Trunk& t, V3 f, double r, V3& out) {
  if (f.y > t.y + t.h || f.y + TALL < t.y) return false; const double dx = f.x - t.x, dz = f.z - t.z, d = hyp2(dx, dz), R = r + t.r; if (d >= R) return false;
  out = d > 1e-6 ? V3{(dx / d) * (R - d), 0, (dz / d) * (R - d)} : V3{R, 0, 0}; return true;
}
static bool outOfVehicle(const Body& B, V3 f, double r, V3& out) { // (along its own level axes, whichever way out is shorter; the most of any height up the body)
  out = {0, 0, 0}; bool hit = false;
  for (int i = 0; i < 9; i++) { const V3 P = B.in({f.x, f.y + bodyY(i), f.z}); for (int k = 0; k < (int)B.n; k++) { const double* b = B.b[k]; if (P.y < b[1] - 0.1 || P.y > b[4] + 0.1) continue;
    const double xl = P.x - (b[0] - r), xh = b[3] + r - P.x, zl = P.z - (b[2] - r), zh = b[5] + r - P.z, ex = lo(xl, xh), ez = lo(zl, zh); if (ex <= 0 || ez <= 0) continue;
    V3 w = rot(ex < ez ? V3{xl < xh ? -ex : ex, 0, 0} : V3{0, 0, zl < zh ? -ez : ez}, B.q); w.y = 0; if (dot(w, w) > dot(out, out)) out = w; hit = true; } } return hit;
}
static void slideOff(Foot& F, V3 p) { const double l = len(p); if (l < 1e-6) return; const double nx = p.x / l, nz = p.z / l, d = F.v.x * nx + F.v.z * nz; if (d < 0) { F.v.x -= d * nx; F.v.z -= d * nz; } F.blocked++; }
static void collide(Foot& F, const Round& R, Crowd* C, double t) {
  V3 p; auto off = [&] { F.x = F.x + p; slideOff(F, p); return true; };
  for (int it = 0; it < 3; it++) { bool m = false; for (int k = 0; k < R.nS; k++) if (outOfBox(R, k, F.x, WIDE, p)) m = off(); for (int k = 0; k < R.nT; k++) if (outOfTrunk(R.T[k], F.x, WIDE, p)) m = off(); if (R.V && outOfVehicle(*R.V, F.x, WIDE, p)) m = off();
    // people about town: shoved out of the way (the one walking isn't held back: they are moved, all of it)
    if (C && !it) C->each(t, F.x.x, F.x.z, WIDE + 0.6, [&](const Met& o, float* P, Plot& B) { if (ab(o.y - F.x.y) > 1) return; const double dx = F.x.x - o.x, dz = F.x.z - o.z, d = hyp2(dx, dz), w = WIDE + 0.28; if (d >= w) return;
      const double nx = d > 1e-4 ? dx / d : 1, nz = d > 1e-4 ? dz / d : 0, e = w - d + 0.02; P[0] = (float)(P[0] - nx * e); P[2] = (float)(P[2] - nz * e); C->moved(B); F.shoved++; });
    if (!m) break; }
}
static void walk(Foot& F, double dt, double mx, double mz, bool run, bool jump, const Round& R, Crowd* C, double t) {
  V3 &x = F.x, &v = F.v; const double m = hyp2(mx, mz); if (m > 1) { mx /= m; mz /= m; } const double top = run ? 4.8 : 1.6, wx = mx * top, wz = mz * top; bool on = F.onGround != 0;
  const double a = (on ? 9 : 2) * dt, ex = wx - v.x, ez = wz - v.z, el = hyp2(ex, ez); if (el > a) { v.x += (ex / el) * a; v.z += (ez / el) * a; } else { v.x = wx; v.z = wz; } // (eased towards the speed wanted: less grip in the air)
  if (hyp2(v.x, v.z) > 0.15) { const double w = jatan2(-v.x, -v.z) - F.head, d = jatan2(fsin(w), fcos(w)); F.head += (d < 0 ? -1 : d > 0 ? 1 : 0) * lo(ab(d), 9 * dt); } // (turning to face where it's going)
  if (jump && on) { v.y = 4.2; on = false; }
  const double ox = x.x, oz = x.z; x.x += v.x * dt; x.z += v.z * dt; collide(F, R, C, t);
  // the ground there: too high a step or too steep, and it's a wall: slid along, if either way alone is allowed
  const auto foot = [&](double px, double pz) { At q = below(px, pz, x.y); roofed(q, px, pz, x.y, R); return q; };
  At g = foot(x.x, x.z); const double rise = g.h - x.y;
  if ((on && rise > STEP_UP) || (!on && rise > 0.05 + hi(0, v.y) * dt) || (rise > 0.05 && g.n.y < SLOPE)) {
    auto ok = [&](double px, double pz) { const At q = foot(px, pz); const double r = q.h - x.y; return r <= (on ? STEP_UP : 0.05) && !(r > 0.05 && q.n.y < SLOPE); };
    if (ok(x.x, oz)) { x.z = oz; v.z = 0; } else if (ok(ox, x.z)) { x.x = ox; v.x = 0; } else { x.x = ox; x.z = oz; v.x = v.z = 0; } g = foot(x.x, x.z); F.blocked++;
  }
  if (on && v.y <= 0 && g.h >= x.y - STEP_DOWN) { x.y = g.h; v.y = 0; } else { on = false; v.y -= 9.81 * dt; x.y += v.y * dt; if (x.y <= g.h) { x.y = g.h; v.y = 0; on = g.type != T_WATER; } } // (on the ground it follows it; off it, it falls)
  F.onGround = on; F.gh = g.h; F.gn = g.n; F.gt = g.type; F.air = on ? hi(0, F.air - dt * 6) : lo(1, F.air + dt * 4);
}
// where to get out of vehicle B, from beside its seat: out to its left, right, back and front, the first spot clear of it and of
// anything solid, on dry ground that can be walked on, near the vehicle's own level; with none, into the water (from under it: up to its top). O: x, y, z, heading
static bool exitSpot(const Body& B, V3 seat, const Round& R, double top = -INF) { // (top: the water's, if it's in it)
  V3 f = rot({0, 0, -1}, B.q); f.y = 0; if (dot(f, f) < 1e-4) f = {0, 0, -1}; f = unit(f); const V3 r = {-f.z, 0, f.x}, dirs[4] = {r * -1, r, f * -1, f}; double span = 0; for (int k = 0; k < (int)B.n; k++) { const double* b = B.b[k]; span = hi(span, hi(len({b[0], b[1], b[2]}), len({b[3], b[4], b[5]}))); }
  const double base = below(B.x.x, B.x.z, B.x.y).h; const Round S = {R.S, R.nS, R.T, R.nT, 0};
  for (int wet = 0; wet < 2; wet++) for (const V3& d : dirs) for (double s = 0.6; s <= span + 2; s += 0.25) {
    const double px = seat.x + d.x * s, pz = seat.z + d.z * s; const At g = below(px, pz, wet ? hi(top, seat.y) : hi(base, seat.y)); if (wet ? g.type != T_WATER : g.type == T_WATER || g.n.y < SLOPE || ab(g.h - base) > 1.5) continue; const V3 at = {px, g.h, pz}; if (reach(B, at) < WIDE + 0.1) continue;
    Foot w = {}; w.x = at; collide(w, S, 0, 0); if (len(w.x - at) > 1e-3) continue; FL.O[0] = px; FL.O[1] = g.h; FL.O[2] = pz; FL.O[3] = jatan2(d.x, d.z); return true; // (facing back towards the seat: the camera behind sees both)
  }
  return false;
}

// ---- knocked over
enum { PELVIS, NECK, HEAD_, SHR, ELR, WRR, SHL, ELL, WRL, HIPR, KNR, ANR, TOER, HIPL, KNL, ANL, TOEL, NJ };
static const float JR[NJ] = {0.12f, 0.1f, 0.12f, 0.08f, 0.06f, 0.05f, 0.08f, 0.06f, 0.05f, 0.09f, 0.07f, 0.06f, 0.04f, 0.09f, 0.07f, 0.06f, 0.04f}; // (each joint's size against the ground)
static const u8 LINK[][2] = {{PELVIS, NECK}, {NECK, HEAD_}, {NECK, SHR}, {NECK, SHL}, {SHR, SHL}, {PELVIS, HIPR}, {PELVIS, HIPL}, {HIPR, HIPL}, {HIPR, SHR}, {HIPL, SHL}, {HIPR, SHL}, {HIPL, SHR}, {SHR, HEAD_}, {SHL, HEAD_}, {PELVIS, HEAD_},
  {SHR, ELR}, {ELR, WRR}, {SHL, ELL}, {ELL, WRL}, {HIPR, KNR}, {KNR, ANR}, {ANR, TOER}, {KNR, TOER}, {HIPL, KNL}, {KNL, ANL}, {ANL, TOEL}, {KNL, TOEL}}; // (along the bones, and across the torso and head)
// joints that mustn't close past a limit, a share of a-middle-b straight: elbows and knees bend only so far, a hip can't fold the thigh into the chest
static const u8 BEND[][3] = {{SHR, ELR, WRR}, {SHL, ELL, WRL}, {HIPR, KNR, ANR}, {HIPL, KNL, ANL}, {NECK, HIPR, KNR}, {NECK, HIPL, KNL}}; static const double BENDS[] = {0.45, 0.45, 0.4, 0.4, 0.55, 0.55};
static const u8 TONE[][2] = {{SHR, WRR}, {SHL, WRL}, {HIPR, ANR}, {HIPL, ANL}, {NECK, KNR}, {NECK, KNL}, {SHR, ANR}, {SHL, ANL}}; // (weak springs back to standing: a body falls limp but sprawls, not balls up)
static const int NL = sizeof LINK / 2, NBE = 6, NT = 8;
struct Doll {
  V3 x[NJ], prev[NJ], pose[3][NJ], P[NJ]; double link[NL], bend[NBE], tone[NT], t, still, acc; i32 state; float floor[NJ]; // (pose: lying, crouched, standing; P: between them)
  void begin(const V3* J, V3 v, double y, double hop) { // (off with the vehicle that hit it, the joints at the bumper's height most: the legs are swept and the body tips over)
    memset(this, 0, sizeof *this); const double h = 1.0 / 120; if (!(y == y)) y = J[PELVIS].y - 0.4; for (int i = 0; i < NJ; i++) { x[i] = J[i]; const double k = 0.8 + 0.4 * hi(0, 1 - ab(x[i].y - y) / 1.6); prev[i] = x[i] + v * (-k * h) + V3{0, -hop * h, 0}; }
    for (int k = 0; k < NL; k++) link[k] = gap(LINK[k][0], LINK[k][1]); for (int k = 0; k < NT; k++) tone[k] = gap(TONE[k][0], TONE[k][1]); for (int k = 0; k < NBE; k++) bend[k] = (gap(BEND[k][0], BEND[k][1]) + gap(BEND[k][1], BEND[k][2])) * BENDS[k];
  }
  double gap(int a, int b) const { return len(x[a] - x[b]); }
  void hold(int a, int b, double L, double k) { const V3 d = x[b] - x[a]; const double l = len(d); if (l < 1e-6) return; const V3 m = d * ((l - L) / l * 0.5 * k); x[a] = x[a] + m; x[b] = x[b] - m; }
  double substep(double h, const Round& R) {
    u64 by[NJ]; for (int i = 0; i < NJ; i++) { const V3 v = (x[i] - prev[i]) * 0.998; prev[i] = x[i]; x[i] = x[i] + v; x[i].y -= 9.81 * h * h; }
    // the ground under each joint and the walls near it, once a step: the passes below use them again
    for (int i = 0; i < NJ; i++) { At g = below(x[i].x, x[i].z, x[i].y + 0.5); roofed(g, x[i].x, x[i].z, x[i].y + 0.5, R); floor[i] = (float)((g.type == T_WATER ? g.h - 0.3 : g.h) + JR[i]); by[i] = 0; for (int k = 0; k < R.nS && k < 64; k++) { const Upright& B = R.S[k]; const double dx = x[i].x - B.x, dz = x[i].z - B.z; if (ab(dx * B.ux + dz * B.uz) < B.hl + 1 && ab(-dx * B.uz + dz * B.ux) < B.hw + 1) by[i] |= 1ull << k; } }
    for (int it = 0; it < 10; it++) {
      for (int k = 0; k < NL; k++) hold(LINK[k][0], LINK[k][1], link[k], 1); for (int k = 0; k < NBE; k++) if (gap(BEND[k][0], BEND[k][2]) < bend[k]) hold(BEND[k][0], BEND[k][2], bend[k], 1); for (int k = 0; k < NT; k++) hold(TONE[k][0], TONE[k][1], tone[k], 0.035);
      for (int i = 0; i < NJ; i++) solid(i, by[i], R);
    }
    double m = 0; for (int i = 0; i < NJ; i++) m = hi(m, len(x[i] - prev[i])); return m;
  }
  void solid(int i, u64 by, const Round& R) {
    V3 &p = x[i], &q = prev[i]; const double r = JR[i]; if (p.y < floor[i]) { p.y = floor[i]; q.y = hi(q.y, p.y - 0.002); q.x = p.x - (p.x - q.x) * 0.55; q.z = p.z - (p.z - q.z) * 0.55; } // (sliding along the ground loses most of its speed)
    for (; by; by &= by - 1) { const int k = __builtin_ctzll(by); const Upright& B = R.S[k]; if (p.y < B.y0 - 2.5 || p.y > B.y1 + r) continue; const double dx = p.x - B.x, dz = p.z - B.z, u = dx * B.ux + dz * B.uz, v = -dx * B.uz + dz * B.ux, eu = B.hl + r - ab(u), ev = B.hw + r - ab(v); if (eu <= 0 || ev <= 0 || (B.open && HITS.open(B.id, p))) continue;
      if (eu < ev) { const double s = u < 0 ? -1 : 1; p.x += B.ux * eu * s; p.z += B.uz * eu * s; } else { const double s = v < 0 ? -1 : 1; p.x += -B.uz * ev * s; p.z += B.ux * ev * s; } }
    if (R.V) pushOut(*R.V, p, r);
  }
  // how far round its hips to look for walls for a frame of dt
  double span(double dt) const { double r = 0, v = 0; for (int i = 0; i < NJ; i++) { r = hi(r, gap(PELVIS, i)); v = hi(v, len(x[i] - prev[i])); } return r + 1.2 + (v * 120 + 1) * lo(dt, 0.1); }
  // a frame. 1: its bones are to be drawn; 2: it gets up now (rise); 3: it stands
  int step(double dt, const Round& R) {
    t += dt;
    if (state == 0) { acc += lo(dt, 0.1); double m = 0; while (acc >= 1.0 / 120) { acc -= 1.0 / 120; m = hi(m, substep(1.0 / 120, R)); } still = m * 120 < 0.3 ? still + dt : 0; if (still > 0.5 || t > 10) { state = 1; t = 0; } memcpy(P, x, sizeof P); return 1; }
    if (state == 1) return t > 1.2 ? 2 : 0; if (state == 3) return 3;
    const double u = lo(1, t / 1.4); auto sm = [](double q) { return q * q * (3 - 2 * q); }; const double a = sm(lo(1, u / 0.5)), b = sm(hi(0, (u - 0.5) / 0.5)); // (lying, crouched with the hips down by the heels, standing)
    for (int i = 0; i < NJ; i++) { V3 p = pose[0][i]; p = p + (pose[1][i] - p) * a; P[i] = p + (pose[2][i] - p) * b; } if (u >= 1) { state = 3; return 3; } return 1;
  }
  // up where the pelvis lies, facing from it towards the head, as people get up. O: x, y, z, heading (turn: the figure's now, for a body lying head up)
  void rise(double turn) { const V3 p = x[PELVIS], d = x[HEAD_] - p; memcpy(pose[0], x, sizeof x); At g = below(p.x, p.z, p.y + 1); roofed(g, p.x, p.z, p.y + 1, roundAt(p.x, p.z, 1, 0)); const double h = g.h; FL.O[0] = p.x; FL.O[1] = h; FL.O[2] = p.z; FL.O[3] = d.x * d.x + d.z * d.z > 1e-4 ? jatan2(-d.x, -d.z) : turn; state = 2; t = 0; }
};
static V3 by4(const double* M, V3 p) { return {M[0] * p.x + M[4] * p.y + M[8] * p.z + M[12], M[1] * p.x + M[5] * p.y + M[9] * p.z + M[13], M[2] * p.x + M[6] * p.y + M[10] * p.z + M[14]}; }
static void jointsOf(const V3* p, const Qt* q, const double* M, double thigh, double shin, V3* J) {
  auto Y = [&](int i, double l) { return rot({0, l, 0}, q[i]) + p[i]; }; const double toe = (0.16 * (thigh + shin)) / 0.9;
  J[PELVIS] = p[B_HIPS]; J[NECK] = p[B_HEAD]; J[HEAD_] = Y(B_HEAD, 0.24); J[SHR] = p[B_UARMR]; J[ELR] = p[B_FARMR]; J[WRR] = p[B_HANDR]; J[SHL] = p[B_UARML]; J[ELL] = p[B_FARML]; J[WRL] = p[B_HANDL];
  J[HIPR] = p[B_THIGHR]; J[KNR] = p[B_SHINR]; J[ANR] = p[B_PEDR]; J[TOER] = Y(B_PEDR, toe); J[HIPL] = p[B_THIGHL]; J[KNL] = p[B_SHINL]; J[ANL] = p[B_PEDL]; J[TOEL] = Y(B_PEDL, toe); for (int i = 0; i < NJ; i++) J[i] = by4(M, J[i]);
}
// the joints (M: the world into the rig's space) -> the bones
static void bonesOf(const V3* W, const double* M, V3* p, Qt* q) {
  V3 P[NJ]; for (int i = 0; i < NJ; i++) P[i] = by4(M, W[i]); auto d = [&](int a, int b) { return P[a] - P[b]; }; const V3 across = d(HIPR, HIPL), shoulders = d(SHR, SHL), up = d(NECK, PELVIS), fwd = unit(cross(across, up));
  p[B_HIPS] = P[PELVIS]; q[B_HIPS] = basis(up, across); p[B_SPINE] = P[PELVIS] + unit(up) * 0.03; q[B_SPINE] = basis(up, shoulders); p[B_HEAD] = P[NECK]; q[B_HEAD] = basis(d(HEAD_, NECK), shoulders);
  // a limb: both bones framed from the plane it bends in, as the rig frames its own (side: 1 legs, -1 arms; hint: which way it bends when straight)
  auto limb = [&](int S, int E, int T, int iu, int il, double side, V3 hint) { const V3 dir = unit(d(T, S)), e = d(E, S); V3 pole = e + dir * -dot(e, dir); if (dot(pole, pole) < 1e-6) pole = hint + dir * -dot(hint, dir); pole = unit(pole); const V3 N = unit(cross(pole, dir) * side);
    auto fr = [&](V3 v) { const V3 y = unit(v), z = unit(cross(N, y)); return turnOf(cross(y, z), y, z); }; p[iu] = P[S]; q[iu] = fr(d(E, S)); p[il] = P[E]; q[il] = fr(d(T, E)); };
  limb(HIPR, KNR, ANR, B_THIGHR, B_SHINR, 1, fwd * -1); limb(HIPL, KNL, ANL, B_THIGHL, B_SHINL, 1, fwd * -1); limb(SHR, ELR, WRR, B_UARMR, B_FARMR, -1, fwd); limb(SHL, ELL, WRL, B_UARML, B_FARML, -1, fwd);
  p[B_HANDR] = P[WRR]; q[B_HANDR] = q[B_FARMR]; p[B_HANDL] = P[WRL]; q[B_HANDL] = q[B_FARML];
  const int F[2][4] = {{ANR, TOER, KNR, B_PEDR}, {ANL, TOEL, KNL, B_PEDL}}; for (const int* f : F) { p[f[3]] = P[f[0]]; const V3 y = unit(d(f[1], f[0])); V3 z = d(f[2], f[0]); z = unit(z + y * -dot(z, y)); q[f[3]] = turnOf(cross(y, z), y, z); }
}
}
