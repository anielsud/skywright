// A place's World being built, and what is kept of that: the steps in their order (TABLE: what each needs, what it makes), and those that are worked out: the height grids, the points
// by cell, a city's open ground, the terrain's normals and occlusion, its shadow on itself, the water's picture, depths and shore, the land cover's
// picture, and the place's chance. One a place entered (here.h), all of it in that place's heap: the ground (GND) reads the grids where they lie.
//   plOpen, then plStep till it says DONE (or FAILED: plWhy): it does its own steps one after another up to one the page has a part in (a layer's drawing: materials, textures, the things that stand about; what
//   it reads of a step just done here), says which (TABLE's names), and is asked again once that is done. A step whose needs aren't in is not begun: WAITS (plHas: a file is in). The order is the one everything is built and every random number drawn in.
#pragma once
#include "here.h"
#include "noise.h"
namespace squares { struct Going; }
namespace game {
struct Making {
  // what is in: a file, or made by a step
  enum : u32 { F_LAND = 1, F_MODELS = 8, GRIDS = 16, NET = 32, GROUND = 64, SKIN = 128, LAND = 256, SEA = 512, AIRPORT = 1024, TREES = 2048, CITY_ = 4096, STANDS = 8192, SKY = 16384, STOOD = 32768, FILES = F_LAND | F_MODELS };
  enum { DONE, WAITS = -1, FAILED = -2 }; enum { OF_CITY = 2, OF_STUNTS = 4, OF_START = 8, OF_MARINA = 32, OF_WATERPARK = 64, OF_HELI = 512, OF_FOLK = 1024 }; // (what this place, this start has. HELI: a helicopter's start; FOLK: what goes about there is wanted with it, abroad.h)
  struct Step { const char* page; u32 needs, makes; int only, none; void (Making::*run)(); }; // (page: the page's part of it, by World's method, after run, C++'s; only: of a place that has all of these; none: that has none of these)
  static const Step TABLE[]; static const int STEPS;

  nature::PlaceData* data; squares::Going* streets_; struct Growth* grown; struct Towns* towns; struct Skyline* sky_; struct Railways* rails_; Window* window; /* (cityShown.h) */ struct crowd::Folk* folk; struct Wreck* wreck; nature::Outer* outer; double startX, startZ; const nature::Here* here; CloseUp* close; bool stands; i32 nPlazas; Weather* wx; CloudField* sky; double time, moon; u32 dice; i32 kind; bool lit, squared; enum { WEATHER = 2, CLOUDS = 4 }; u32 ours; char why[300]; // (what it is made of; the hour, the moon's age and the kind of weather (looks.h WEATHERS) it starts with; dice: the weather's own chance; lit: the hour is known; squared: the squares are here; streets_: those, where it brings them in itself (placeWhole.h); ours: what it made that is its own to let go of; why: what stopped it)
  void stop(const char* a, const char* b, const char* c = "", const char* d = "");
  void beside(); /* (placeStand.h) */ void railwaysEnd(); void windowed(); /* (cityShown.h) */ void openWeather(); void waterways(); void ponds(); void lines(); void overWater(); /* (placeWaters.h) */ void seas(); bool seaIsle() const; /* (waterBed.h) */ void strips(); void onMap(); void ground(); /* (placeStand.h) */ void trees(); void wooded(const struct Growth& g); /* (placeTrees.h) */ void houses(); /* (placeTowns.h) */ void buildTowns(); void cityStands(); /* (placeSkyline.h) */ void crowd(); void ruin(); void tiles(); void bared(); /* (placeRest.h) */ void firstWeather(); void weather(int k, double detail); void clouds(double detail); void hour(double t, double moon); // (placeSteps.h)
  bool whole(const char* what = 0); void airfield(); void airfield(int real, int from, int n); void standing(sites::Park& P, models::Text model, V3 O, double yaw, double seen); void stunts(); void waterPark(); void helipads(); void solids(); void parted(); void launchPad(); void marinaStep(); void finished(); // (placeBuilt.h)
  const nature::Place* land; const u8* cover; i32 nCover; double cx, cz, cSize; // (the land cover: rows of nCover, its corner and side)
  i32 tier, of, at; u32 in; double size, half, coreK, wl, step, st, bake; i32 N, R, W; float *H, *Hh; struct Drapes* drapes; struct WaterBed* bed; struct Built* built; i32 wet[3]; struct Strip { double x, len, width, h; char name[4], back[4]; double z, turn; } strip[plan::RUNWAYS]; i32 nStrip; // (built: placeBuilt.h; bed, wet: waterBed.h; strip: the runways, placeSteps.h;  (drapes: placeWaters.h; N, step: the coarse grid's cells and theirs; R, st, W: the fine one's, and its points a side; bake: the tier's base size)
  Rnd chance; i32 drawn;
  float *cityL, *cityT; i32 dR; double dSt; struct Cells { i32 *start; double* d; i32 i0, j0, nI, nJ, n; } cells;
  u8 *alb, *nor; struct Shade { double dx, dz, tanE; i32 SR, j; u8* map; bool lit; } shade; u8* waves; float* depth; Row<float> shoreP; Row<u32> shoreI; u8* paving; double said[96];

  static constexpr double CELL = 40, RAIL_STEP = 6, RAIL_BED = 2.5, WAVE_K = 0.09; static const int WAVES = 256, SLICE = 16; // (CELL: m a side; a railway's points this far apart, its bed so wide either side; SLICE: the shadow's rows a go)
  static constexpr double STRIP_LEN = 1800, STRIP_W = 45, STRIP_X[2] = {0, -200}; static constexpr i32 PATCH[4] = {80, 128, 192, 256}, DETAIL[4] = {96, 128, 192, 256}; // (the runways; by tier: the close-up ground's cells a side, closeup.h)
  static constexpr double RES[4] = {180, 220, 420, 420}, BAKE[4] = {384, 640, 1024, 1024}, NEAR_STEP[4] = {4, 3, 2.5, 2}; // (by tier: the coarse grid's cells, the bakes' texels over 22 km, the close-up ground's spacing (closeup.h))
  void sizes() { coreK = size / 22000; half = size / 2; N = (i32)jround(RES[tier] * coreK); step = size / N; bake = BAKE[tier]; R = (i32)jround(bake * coreK / 8) * 8; st = size / R; W = R + 1; }

  // ---- the natural ground, the airport, its road and the stunt sites levelled: the coarse grid, and the fine one
  void grids() {
    const double no = __builtin_nan(""); H = (float*)halloc((N + 1) * (N + 1) * 4); nature::grid(land, -half, -half, step, step, 0, 0, N + 1, N + 1, 1, no, 0, 0, H);
    Hh = (float*)halloc(W * W * 4); nature::grid(land, -half, -half, st, st, 0, 0, W, W, 1, no, 0, 0, Hh);
  }
  template <class T> static T* kept(const void* p, int n) { T* q = (T*)halloc((n ? n : 1) * sizeof(T)); memcpy(q, p, n * sizeof(T)); return q; }
  // (the railways' points on the ground, not their bridges or tunnels: nothing grows on a rail bed)
  template <class F> void railPoints(F f) const {
    const nature::Rails& r = land->rails; for (int q = 0, i = 0; q < r.n; i = r.end[q++]) { const int e = r.end[q];
      for (; i + 1 < e; i++) { const double ax = r.p[i * 2], az = r.p[i * 2 + 1], bx = r.p[i * 2 + 2], bz = r.p[i * 2 + 3]; const int m = (int)hi(1, __builtin_ceil(hyp2(bx - ax, bz - az) / RAIL_STEP)); for (int s = 0; s < m; s++) f(ax + (bx - ax) * s / m, az + (bz - az) * s / m); }
      f(r.p[(e - 1) * 2], r.p[(e - 1) * 2 + 1]); }
  }
  // ---- the terrain's skin: its normals, and the shade of its hollows in the albedo's alpha (its colour is the place's photograph, over it). The heights padded past the core's edge, so that both match the streamed tiles beside it
  // (the radii fixed in metres, 2 and 10 of the core's texels, as the tiles' own: outer.h)
  void skin() {
    const double cs = size / coreK / bake; const int pad = (int)hi(1, jround(10 * cs / st)) + 1, PW = W + 2 * pad; float* Hp = (float*)halloc(PW * PW * 4);
    for (int j = 0; j < W; j++) memcpy(Hp + (j + pad) * PW + pad, Hh + j * W, W * 4); nature::grid(land, -half, -half, st, st, -pad, -pad, PW, PW, 1, wl, pad, pad + W, Hp);
    nor = (u8*)halloc(W * W * 4); alb = (u8*)halloc(W * W * 4); nature::maps(Hp, R, pad, st, (int)hi(1, jround(2 * cs / st)), (int)hi(1, jround(10 * cs / st)), nor, alb); hfree(Hp); atrim();
    shade.SR = (i32)fl(bake / 2) + 1; const int n = shade.SR * shade.SR * 4; shade.map = (u8*)halloc(n); memset(shade.map, 255, n); shade.j = shade.SR; /* (its base size on every core: traced again when the sun moves) */
    if (cover && (of & OF_CITY)) { paving = kept<u8>(cover, nCover * nCover); const double k = nCover / cSize; /* (the game's own airfield is mown grass whatever the real place has there: marked as a park, or it was paved over) */
      if (const int real = data->spot.real) plan::each(real, [&](const plan::Real& R, int) { for (int j = (int)hi(0, __builtin_ceil((R.z0b - cz) * k)); j < lo(nCover, (R.z1 - cz) * k); j++) for (int i = (int)hi(0, __builtin_ceil((R.x0 - cx) * k)); i < lo(nCover, (R.x1 - cx) * k); i++) { u8& c = paving[j * nCover + i]; if (c < 22 && plan::inside(cx + i / k, cz + j / k, real) > 0) c = 22; } });
      else for (const plan::Rect& r : plan::LEVEL) for (int j = (int)hi(0, __builtin_ceil((r.z0 - cz) * k)); j < lo(nCover, (r.z1 - cz) * k); j++) for (int i = (int)hi(0, __builtin_ceil((r.x0 - cx) * k)); i < lo(nCover, (r.x1 - cx) * k); i++) { u8& c = paving[j * nCover + i]; if (c < 22) c = 22; } }
  }
  // the terrain's shadow on itself for light from (x, y, z): begun (one begun before is dropped), then SLICE rows a go. The rows left; at none, `lit`: nothing shades anything
  void shadeFrom(double x, double y, double z) { const double h = hi(1e-3, hyp2(x, z)); shade.dx = x / h; shade.dz = z / h; shade.tanE = y / h; shade.j = 0; }
  int shadeRows() {
    Shade& s = shade; if (s.j < s.SR) { areset(); const int j0 = s.j, j1 = j0 + SLICE < s.SR ? j0 + SLICE : s.SR; u8* o = anew<u8>((j1 - j0) * s.SR); nature::shadow(Hh, R, half, st, s.SR, size, s.dx, s.dz, s.tanE, j0, j1, o); for (int k = 0, e = (j1 - j0) * s.SR; k < e; k++) s.map[(j0 * s.SR + k) * 4] = o[k]; s.j = j1; }
    if (s.j == s.SR) { s.lit = true; for (int k = 0; k < s.SR * s.SR && s.lit; k++) s.lit = s.map[k * 4] >= 254; } return s.SR - s.j;
  }
  // ---- the water: the ocean's tileable normal picture (48 plane waves), the depth over every point of the fine grid (one texel each: full precision at the shore of a lake at 561 m), and the shore's own mesh
  void water() { ripples(); depth = (float*)halloc(W * W * 4); for (int k = 0; k < W * W; k++) depth[k] = (float)(Hh[k] - wl); areset(); shore(); atrim(); }
  void ripples();
  void shore();
  void run(int k) { (this->*TABLE[k].run)(); }
  bool wanted(const Step& s) const { return (of & s.only) == s.only && !(of & s.none); }
  int next() {
    for (; at < STEPS; at++) { const Step& s = TABLE[at]; if (!wanted(s)) continue; if ((in & s.needs) != s.needs) return WAITS; in |= s.makes; if (s.run) { (this->*s.run)(); if (why[0]) return FAILED; } if (s.page) return ++at; } finished(); return DONE;
  }
};
typedef Making Mk;
constexpr Mk::Step Making::TABLE[] = {
  {"openWeather", 0, 0, 0, 0, &Mk::openWeather},
  {0, Mk::F_LAND, Mk::GRIDS, 0, 0, &Mk::grids},
  {"network", Mk::GRIDS, Mk::NET, 0, 0, &Mk::onMap},
  {0, Mk::NET | Mk::GRIDS, Mk::GROUND, 0, 0, &Mk::beside},
  {0, Mk::GROUND, Mk::SKIN, 0, 0, &Mk::skin},
  {"buildTerrain", Mk::SKIN, Mk::LAND, 0, 0, 0},
  {0, Mk::GROUND, Mk::SEA, 0, 0, &Mk::water},
  {"buildWater", Mk::SEA, 0, 0, 0, &Mk::seas},
  {"buildRunway", 0, 0, 0, 0, &Mk::strips},
  {"standOn", Mk::LAND, Mk::STOOD, 0, 0, 0}, // (the page: its ground given to what asks it, ground.cpp, world.h; what is made next does)
  {"buildAirport", Mk::F_MODELS | Mk::STOOD, Mk::AIRPORT, 0, 0, &Mk::airfield},
  {"buildFlora", Mk::GROUND | Mk::NET | Mk::F_MODELS, Mk::TREES, 0, 0, &Mk::trees},
  {"buildWaterways", Mk::GROUND, 0, 0, 0, &Mk::waterways},
  {"buildTowns", Mk::GROUND | Mk::NET, Mk::CITY_, 0, 0, &Mk::buildTowns},
  {"cityStands", Mk::CITY_ | Mk::F_MODELS, 0, Mk::OF_CITY, 0, &Mk::cityStands}, // (its tall buildings near the start; the page's workers for the rest told of between the two)
  {"buildCrowd", Mk::CITY_, 0, 0, 0, &Mk::crowd},
  {"buildStunts", Mk::TREES | Mk::CITY_ | Mk::F_MODELS, 0, Mk::OF_STUNTS, 0, &Mk::stunts},
  {0, Mk::TREES, 0, Mk::OF_STUNTS, 0, &Mk::bared}, // (nothing grows on it; its palms)
  {0, Mk::TREES, 0, Mk::OF_CITY, 0, &Mk::parted}, // (nor where its landmarks' own models stand)
  {"buildHelipads", Mk::CITY_ | Mk::F_MODELS, Mk::STANDS, 0, 0, &Mk::helipads},
  {"buildDestruction", Mk::CITY_, 0, 0, 0, &Mk::ruin},
  {"buildPad", Mk::CITY_ | Mk::STANDS | Mk::F_MODELS, 0, 0, 0, &Mk::launchPad}, // (after the scenery: it keeps clear of it; so does the marina)
  {"buildMarina", Mk::CITY_ | Mk::STANDS | Mk::F_MODELS, 0, Mk::OF_MARINA, 0, &Mk::marinaStep},
  {0, Mk::TREES, 0, Mk::OF_MARINA, 0, &Mk::bared},
  {"buildWaterPark", Mk::CITY_ | Mk::STANDS | Mk::F_MODELS, 0, Mk::OF_WATERPARK, 0, &Mk::waterPark}, // (clear of the marina)
  {"firstWeather", 0, Mk::SKY, 0, 0, &Mk::firstWeather},
  {"buildTiles", Mk::GROUND | Mk::SKY, 0, 0, 0, &Mk::tiles},
};
constexpr int Making::STEPS = sizeof TABLE / sizeof *TABLE;
// (every step's needs are made by one before it that every place has, or are a file's: a table in any other order does not compile)
static constexpr bool inOrder() { u32 in = Mk::FILES; for (const Mk::Step& s : Making::TABLE) { if ((in & s.needs) != s.needs) return false; if (!s.only) in |= s.makes; if (!s.page && !s.run) return false; } return true; }
static_assert(inOrder(), "the World's steps: one needs what none before it makes");

// (a Uint8ClampedArray's rounding)
static inline u8 clamped(double v) { return v <= 0 ? 0 : v >= 255 ? 255 : (u8)__builtin_rint(v); }
struct Cx { double r, i; };
static void fourier(Cx* a, int n, int st, const Cx* w) { // (in place, n a power of two, st apart; w: e^(2 pi i k / n))
  for (int i = 1, j = 0; i < n; i++) { int b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { const Cx t = a[i * st]; a[i * st] = a[j * st]; a[j * st] = t; } }
  for (int L = 2; L <= n; L <<= 1) { const int h = L >> 1, q = n / L; for (int i = 0; i < n; i += L) for (int k = 0; k < h; k++) { Cx &A = a[(i + k) * st], &B = a[(i + k + h) * st]; const Cx& v = w[k * q]; const double x = B.r * v.r - B.i * v.i, y = B.r * v.i + B.i * v.r; B = {A.r - x, A.i - y}; A = {A.r + x, A.i + y}; } }
}
// the sum of the waves' slopes, along x and along y, as one inverse Fourier transform's two parts (paint.cpp waves), then as a normal map
void Making::ripples() {
  areset(); const int s = WAVES, q = s - 1; const double PI2 = 3.141592653589793 * 2; Cx *w = anew<Cx>(s), *F = azero<Cx>(s * s); u8* on = azero<u8>(s); for (int k = 0; k < s; k++) w[k] = {fcos(PI2 * k / s), fsin(PI2 * k / s)}; Rnd r{5};
  for (int k = 0; k < 48; k++) {
    const double f = 1 + fl(fpow(r(), 1.6) * 22), a = r() * PI2; double kx = jround(fcos(a) * f), ky = jround(fsin(a) * f); if (kx == 0 && ky == 0) kx = 1; const double am = 1 / fpow(hyp2(kx, ky), 1.25), ph = r() * 6.28, x = am * kx / 2, y = am * ky / 2, c = fcos(ph), d = fsin(ph); const int u = (int)kx, v = (int)ky;
    Cx& A = F[(v & q) * s + (u & q)]; A.r += x * c - y * d; A.i += x * d + y * c; Cx& B = F[(-v & q) * s + (-u & q)]; B.r += x * c + y * d; B.i += y * c - x * d; on[u & q] = on[-u & q] = 1;
  }
  for (int x = 0; x < s; x++) if (on[x]) fourier(F + x, s, s, w); for (int y = 0; y < s; y++) fourier(F + y * s, s, 1, w);
  waves = (u8*)halloc(s * s * 4); for (int i = 0; i < s * s; i++) { const double a = -F[i].r * WAVE_K, b = -F[i].i * WAVE_K, l = 1 / sq(a * a + b * b + 1); u8* o = waves + i * 4; o[0] = clamped((a * l * 0.5 + 0.5) * 255); o[1] = clamped((b * l * 0.5 + 0.5) * 255); o[2] = clamped((l * 0.5 + 0.5) * 255); o[3] = 255; }
}
// The water along the core's shores as a mesh whose edge is the shoreline: every cell of the fine grid that is partly under water, cut along the water level through the very triangles the ground is drawn with, so that water and
// land meet exactly; and a ring of wholly wet cells round those, over the plane that draws the rest. The points made once: a grid point's or an edge's number is looked up in two rows' worth of them (a cell touches no others)
void Making::shore() {
  const float* const G = Hh; const double o = -half; u8 *wet = anew<u8>(R * R), *draw = azero<u8>(R * R), *low = anew<u8>(W * W); for (int i = 0; i < W * W; i++) low[i] = G[i] < wl;
  for (int j = 0; j < R; j++) for (int i = 0; i < R; i++) { const u8* q = low + j * W + i; wet[j * R + i] = q[0] + q[1] + q[W] + q[W + 1]; }
  for (int j = 0; j < R; j++) for (int i = 0; i < R; i++) { const int n = wet[j * R + i]; if (!n || n == 4) continue; for (int b = j ? j - 1 : 0; b <= j + 1 && b < R; b++) for (int a = i ? i - 1 : 0; a <= i + 1 && a < R; a++) if (wet[b * R + a]) draw[b * R + a] = 1; }
  int *row[2] = {anew<int>(W * 4), anew<int>(W * 4)}; memset(row[0], 255, W * 16); memset(row[1], 255, W * 16); // (each grid point's own number, then those of its edges right, down, down-left)
  for (int j = 0; j < R; j++) {
    if (j) { int* t = row[0]; row[0] = row[1]; row[1] = t; memset(t, 255, W * 16); }
    const auto cell = [&](int g) { return row[g / W - j] + (g % W) * 4; }; const auto add = [&](double x, double z) { shoreP.push((float)x); shoreP.push((float)wl); shoreP.push((float)z); return shoreP.n / 3 - 1; };
    const auto grid = [&](int g) { int& v = *cell(g); if (v < 0) v = add(o + (g % W) * st, o + (g / W) * st); return v; };
    const auto cross = [&](int g0, int g1) { const int a = g0 < g1 ? g0 : g1, b = g0 < g1 ? g1 : g0; int& v = cell(a)[b - a == 1 ? 1 : b - a == W ? 2 : 3]; if (v < 0) { const double t = ((double)G[a] - wl) / ((double)G[a] - (double)G[b]); v = add(o + ((a % W) + (double)((b % W) - (a % W)) * t) * st, o + ((a / W) + (double)(b / W - a / W) * t) * st); } return v; };
    for (int i = 0; i < R; i++) { if (!draw[j * R + i]) continue; const int a = j * W + i, b = a + W, d = a + 1, T[2][3] = {{a, b, d}, {b, b + 1, d}};
      for (const auto& t : T) { int py[6], n = 0; for (int e = 0; e < 3; e++) { const int g = t[e], h = t[(e + 1) % 3]; if (low[g]) py[n++] = grid(g); if (low[g] != low[h]) py[n++] = cross(g, h); } for (int k = 1; k + 1 < n; k++) { shoreI.push((u32)py[0]); shoreI.push((u32)py[k]); shoreI.push((u32)py[k + 1]); } } }
  }
}
static inline Making& theMaking() { return *thePlace->making; }
}
using game::Making;
#define MK game::theMaking()
// this place's World begun, of the place's data (its ground levelled for it: placeSites.h). d: the hour, the moon's age, the kind of weather, the weather's own chance, where it starts, about: x, z; flags: START, HELI; squared: its squares are here
EX(plOpen) void plOpen(nature::PlaceData* P, const double* d, int tier, int flags, int squared) {
  { nature::Sites S; S.plan(P); S.level(P); } Making* m = (Making*)halloc(sizeof(Making)); memset((void*)m, 0, sizeof *m); thePlace->making = m; m->here = nature::hereNew(&P->land); hereIn(m->here); /* (the land it lies on, levelled for it: what its own ground asks past its grids) */ m->data = P; const nature::Place* land = &P->land; const auto& at = P->spot; m->land = land; m->size = at.core; m->wl = at.water; m->cover = P->cover; m->nCover = P->nCover; m->cx = land->hi.x0; m->cz = land->hi.z0; m->cSize = land->hi.size;
  m->tier = tier; m->of = (flags & (Making::OF_START | Making::OF_HELI | Making::OF_FOLK)) | (at.city ? Making::OF_CITY : 0) | (land->lev.nPads ? Making::OF_STUNTS : 0) | (at.marina ? Making::OF_MARINA : 0) | (at.waterPark ? Making::OF_WATERPARK : 0);
  m->time = d[0]; m->moon = d[1]; m->kind = (i32)d[2]; m->dice = (u32)d[3]; m->startX = d[4]; m->startZ = d[5]; m->squared = squared; m->chance = {(u32)(i32)(at.seed * 7)}; m->sizes();
}
EX(plHas) void plHas(u32 files) { MK.in |= files & Making::FILES; }
EX(plStep) int plStep() { return MK.next(); }
EX(plWhy) const char* plWhy() { return MK.why; }
EX(plName) const char* plName(int k) { return k > 0 && k <= Making::STEPS ? Making::TABLE[k - 1].page : 0; } // (step k, as plStep says it: the page's name of it, 0: none)
// numbers of it, by name (src/world.js plSay): sizes, then where what it made lies and how much there is
EX(plSay) const double* plSay() {
  Making& m = MK; int k = 0; const auto p = [&](const void* a) { m.said[k++] = (double)(uptr)a; }; const auto v = [&](double a) { m.said[k++] = a; };
  v(m.N); v(m.step); v(m.half); v(m.R); v(m.st); v(m.coreK); p(m.H); p(m.Hh); p(m.cityL); p(m.cityT); v(m.dR); v(m.dSt);
  p(m.cells.start); p(m.cells.d); v(m.cells.i0); v(m.cells.j0); v(m.cells.nI); v(m.cells.nJ); v(m.cells.n); p(m.alb); p(m.nor); p(m.shade.map); v(m.shade.SR); v(m.shade.lit); p(m.waves); p(m.depth); p(m.shoreP.p); v(m.shoreP.n); p(m.shoreI.p); v(m.shoreI.n); p(m.paving); v(m.drawn); p(m.wx); p(m.sky); p(m.here); p(m.close); v(m.stands); v(m.nPlazas); p(m.grown); return m.said;
}
// what the page has taken, to let go of itself (Making WEATHER, CLOUDS)
EX(plTook) void plTook(int what) { MK.ours &= ~(u32)what; }
// what the page has taken a copy of (textures) let go
EX(plLet) void plLet(int what) { Making& m = MK; const auto f = [](auto*& p) { hfree(p); p = 0; }; if (what == 0) { f(m.alb); f(m.nor); f(m.paving); } else if (what == 1) { f(m.waves); f(m.depth); f(m.shoreP.p); f(m.shoreI.p); m.shoreP.n = m.shoreP.c = m.shoreI.n = m.shoreI.c = 0; } else f(m.cells.d); }
EX(plChance) double plChance() { MK.drawn++; return MK.chance(); }
EX(plShade) void plShade(double x, double y, double z) { MK.shadeFrom(x, y, z); }
EX(plShadeRows) int plShadeRows(double ms) { const double t = p_clock(); int left; do left = MK.shadeRows(); while (left > 0 && p_clock() - t < ms); return left; } // (SLICE rows at least, then more for ms)
#undef MK
