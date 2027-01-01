// What a World's ground is drawn by (Soil: the host tells it once a frame, src/soilK.js), and what each of the ground's layers is made of: the core terrain, the two squares round
// the camera, the outer tiles, the airport's own road, the squares of ground. land.h draws them (sheets.h the last); which layer takes what is setup.h's.
//   told     the place's photographs, its rock, where the maps lie, the light on it: numbers as the World has them, and the pictures as the renderer has them
//   skins    a kind of ground's parameters, each a row of its Land's bank: the first rows are what is told (feed), the rest this file's own: a region's tarmac,
//            how rough, how far nearer the camera a surface is drawn than the ground it lies on
#pragma once
#include "stage.h"
namespace game {
// (another place's ground is asked: its functions, then back)
#ifdef __wasm__
IMPORT(now) void p_now(OnePlace* p); // (the page is told, 0 the session: what it is asked from here is asked for that place)
#else
static void p_now(OnePlace*) {}
#endif
static void goTo(OnePlace* p); static OnePlace* placeNow(); static OnePlace* placeId(OnePlace* p);
static void turnTo(OnePlace* p) { if (placeNow() == p) return; goTo(p); p_now(placeId(p)); }
namespace soil { enum : int { ALBEDO, NORMAL, SHADED, FAR, COVER, NEAR, ASPHALT, GRAVEL, SLABS, TURF, PICS, BLANK = PICS, STREETS, ALL_PICS }; enum : int { SWISS, AMERICAN, FRENCH }; } // (BLANK: one white dot; STREETS: a city's under their lamps, stage.h)
struct Tiled { i32 i, j, set; double no; }; // (an outer tile: which, its set; no: which time it was built)
struct Ground;
struct Soil {
  // as soilTell fills it (placeSoil.h). The rock's bands; the photographs' numbers and the rock's, in land.h's order (GROUND_); where they and the maps lie (tile:
  // corner, side, and how much of the ground's own shadow is drawn; shade: the shadows' map); what of the core and of the patch is left out, the next finer drawn there
  double bands[24][4], ground[14][4], far[4], cover[4], tile[4], shade[4], under[4], inner[4];
  double lamp, close, seen, region, city, desert; // (the street lamps; the shadow drawn on what isn't the core or the patch; the World is to be seen; where it is)
  double window, air, home, stays; // (where the squares are drawn, window.h, 0 none; the frame's air; the World's place, here.h; it outlives the flight)
  double weather, high, ratio; // (its weather, weather.h: the lamps by the hour, 0 none; the picture's height and how many of its pixels are one of the page's: points)
  double wreck, folk, awnings; // (what has been knocked down there, wreck.h, 0 nothing yet; its people's habits and how far off, squared, a city's awnings are painted: facade.h)
  double track; // (its race circuit, track.h; 0: none)
  u32 pic[soil::PICS][2]; // (each: the texture, how it is read; 0: not there yet)
  // its own: the tiles, by which their meshes and maps are kept while no layer draws them (rest: that layer's Land)
  Row<Tiled> tiles; Ground* rest; i32 made; // (made: what doesn't change is filled in: placeSoil.h)
};
static_assert(__builtin_offsetof(Soil, pic) == 193 * 8, "src/soilK.js SOIL_PICS and tools/test/node/soilfill.mjs NUMS say where the pictures are");
static const WeatherNums* skyOf(const Soil* s) { const Weather* w = s ? (const Weather*)(uptr)s->weather : 0; return w ? &w->s : 0; }
struct Ground : land::Land { Stage* S; Soil* of; CloseUp* near; i32 which, seen, layer; }; // (near: the square round the camera it draws, which of the two; seen: as it was put there last)

namespace ground {
using namespace land; namespace so = soil;
// the bank's rows: land.h's first, then what is told, then rows made of that, then constants
enum : int { ROCKS = FREE_AT, NO_ROCKS = ROCKS + BANDS, PHOTO = NO_ROCKS + BANDS, FARS = PHOTO + 14, COVERS, TILE, SHADE, UNDER, INNER, TILE_CLOSE, NO_SHADE, WINDOW, OWN_ROAD, LIT_AT, LIT, OWN };
enum { G_LEDGE = 7, G_LOOK = 13, G_WB = 2, G_HIR = 3, G_ROCK = 4, OWNS = 48 }; // (which of the photograph's rows)
static constexpr float STREET_LAMP[3] = {1, 0.86f, 0.66f}, STREET_FAR = 0.22f; // (#948: a lit street from afar, as squares_low.mat lights it near by: its lamps' colour, what of it an even mix of road and walk gives back. tools/test/nearfar.py)
static constexpr float PAINTED = 0.4f; // (#565: the painted ledges' and the rock relief's share on squares with cliff detail, whose real ledges are in the mesh)
static void row(float* q, const double* d) { for (int k = 0; k < 4; k++) q[k] = (float)d[k]; }
// a region's asphalt (tint, linear), how worn (cracks, faded paint), its lines' width, dash and gap (country, town), yellow centre lines, from the photos (#228)
struct Region { float tint[3], wear, line, dash[4], yellow, lit; };
static const Region REGIONS[3] = {{{0.235f, 0.228f, 0.215f}, 0.25f, 0.15f, {6, 12, 3, 6}, 0, 0.35f},
  {{0.13f, 0.125f, 0.118f}, 0.7f, 0.13f, {3, 9, 3, 9}, 1, 0.12f}, {{0.2f, 0.192f, 0.18f}, 0.45f, 0.12f, {3, 10, 3, 10}, 0, 0.12f}}; // (lit: a street lamp's share outside a city: the villages' streets)

// the numbers told into a Land's bank; the photographs balanced for the light as it is drawn (air.h)
static void feed(Ground& L) {
  const Soil& s = *L.of; float* B = L.now; auto at = [&](int r) { return B + r * 4; }; for (int k = 0; k < 24; k++) row(at(ROCKS + k), s.bands[k]);
  for (int k = 0; k < 14; k++) row(at(PHOTO + k), s.ground[k]); if (const Air* A = (const Air*)(uptr)s.air) for (int e = 0; e < 3; e++) at((int)PHOTO + G_WB)[e] = (float)(s.ground[G_WB][e] * A->wb[e]);
  const double* T[6] = {s.far, s.cover, s.tile, s.shade, s.under, s.inner}; for (int k = 0; k < 6; k++) row(at(FARS + k), T[k]);
  row(at(TILE_CLOSE), s.tile); at(TILE_CLOSE)[3] = (float)s.close;
  float* w = at(WINDOW); w[0] = w[1] = w[3] = 0; w[2] = 1; if (Window* q = (Window*)(uptr)s.window) { q->made(); w[2] = (float)FINE_M; if (q->ver) { // (as it stands at this moment, none till the first square is drawn: the ground is cut, or whole again, in the same frame as they come and go)
    float* o = at(BITS_AT); for (int k = 0; k < BIT_TEX * 2; k++) { const u32 v = k < FINE_U ? q->fine[k] : 0; *o++ = (float)(v & 0xffff); *o++ = (float)(v >> 16); } w[0] = (float)(q->fx * FINE_M); w[1] = (float)(q->fz * FINE_M); w[3] = (float)FINE_N; }
  }
  const Region& R = REGIONS[(int)s.region]; float* t = at(OWN_ROAD); t[0] = R.yellow; t[1] = R.lit; t[2] = 0; t[3] = (float)s.lamp;
  u32* p = (u32*)(B + L.nums * 4); memcpy(p, s.pic, sizeof s.pic); p[so::BLANK * 2] = WHITE; p[so::BLANK * 2 + 1] = 0;
  const WeatherNums* n = skyOf(&s); const u32 lit = s.city && n && n->lightsK > .3 ? L.S->lit() : 0; float* g = at(LIT); for (int k = 0; k < 4; k++) at(LIT_AT)[k] = lit ? L.S->streets.at[k] : 0; for (int k = 0; k < 3; k++) g[k] = lit ? (float)s.lamp * STREET_LAMP[k] * STREET_FAR : 0; g[3] = 0; p[so::STREETS * 2] = lit; p[so::STREETS * 2 + 1] = lit ? L.S->read(pic::streets) : 0;
}

// ---- the skins: each a program's parameters, in land.h's order (FAMILIES)
struct Skins {
  Ground& L; int at = OWN;
  int four(float a = 0, float b = 0, float c = 0, float d = 0) { const float v[4] = {a, b, c, d}; for (int k = OWN; k < at; k++) if (!differ(L.now + k * 4, v, 4)) return k; memcpy(L.now + at * 4, v, 16); return at++; }
  int four(const float* v, int n) { return four(v[0], v[1], v[2], n > 3 ? v[3] : 0); }
  struct Nums { i32 n[24]; int c = 0; Nums() { for (i32& k : n) k = -1; } void add(int r) { n[c++] = r; } };
  int put(int kind, const Nums& N, int band, const int* pic, int np, float slope = 0, float step = 0) { land::Skin k; memset(&k, 0, sizeof k); k.kind = kind; k.band = band; memcpy(k.num, N.n, sizeof k.num); for (int q = 0; q < 7; q++) k.pic[q] = q < np ? pic[q] : -1; k.slope = slope; k.step = step; L.skins.push(k); return L.skins.n - 1; }
  // the photographed ground; skip: which row says what is left out (0: nothing is); a tile's place and maps are its own
  int terrain(int kind, int tile, int skip = 0) {
    Nums N; N.add(four()); N.add(tile ? tile : four()); N.add(tile ? SHADE : NO_SHADE); N.add(skip ? skip : four(1e9f, 1e9f, -1e9f, -1e9f)); N.add(four(1e9f, 1e9f, -1e9f, -1e9f)); N.add(four(1e9f, -1e9f)); /* (no tunnel is cut in it) */ N.add(FARS); N.add(tile ? COVERS : four()); N.add(WINDOW); for (int k = 0; k < 14; k++) N.add(PHOTO + k);
    static const int A[7] = {so::ALBEDO, so::NORMAL, so::SHADED, so::FAR, so::COVER, so::NEAR, so::TURF}, T[7] = {so::BLANK, so::BLANK, so::BLANK, so::FAR, so::BLANK, so::NEAR, so::TURF}; return put(kind, N, ROCKS, tile ? A : T, 7);
  }
  // the airport's own road (how rough its light a corner is: the pixel's own is 0.96 off the wheels' tracks, 0.84 on them)
  int tarmac() {
    const Region& R = REGIONS[(int)L.of->region]; Nums N; N.add(four()); N.add(four((float)(int)L.of->region, R.wear, 0, R.line)); N.add(OWN_ROAD); N.add(four(R.dash, 4)); N.add(four(R.tint, 3)); N.add(four(1)); N.add(four(0, 0, 1, 0)); N.add(four(0.93f)); for (int k = 0; k < 14; k++) N.add(k == G_LOOK ? four(1) : four());
    const int P[2] = {so::ASPHALT, so::BLANK}; return put(K_TARMAC, N, NO_ROCKS, P, 2, -1, -4);
  }
};

// ---- the layers. Their struct, its materials told (setup.h); then what each draws
static Ground* open(Stage* S, Soil* s, int layer, bool cut) { Ground* L = (Ground*)halloc(sizeof(Ground)); memset((void*)L, 0, sizeof *L); L->S = S; L->of = s; L->litAt = LIT_AT; L->litPic = so::STREETS; L->layer = layer; L->age = PEN.age; L->Land::open(cut ? (Window*)(uptr)s->window : 0, (int)OWN + OWNS, so::ALL_PICS, S->sharp()); return L; }
// the core: the World's heights, as many a side as it has cells and one more. Drawn in this many squares a side (Low: fewer, bigger: a draw is the cost on a tablet, #474)
static void core(Ground& L, const float* H, int N, double half, double step) { const int k = Skins{L}.terrain(K_CORE, TILE, UNDER); feed(L); L.core(k, H, N, half, step, lo((int)L.S->in.tier == quality::LOW ? 4 : 8, N)); }
// a square round the camera (closeup.h: 0 the patch, the baked grid itself; 1 the detail, whose own mesh says which way it faces): the box it is picked and culled by moves with it
static void close(Ground& L, CloseUp* c, int q) {
  const int k = q ? Skins{L}.terrain(K_DETAIL, TILE_CLOSE) : Skins{L}.terrain(K_CORE, TILE, INNER); feed(L); L.near = c; L.which = q; L.seen = c->ver[q]; L.geo(k, c->nv[q], c->pos[q], q ? c->nor : 0, c->ix[q], c->nix[q], c->wide[q] != 0, false);
}
static void moved(Ground& L, CloseUp* c) { // (c: as it is now: the World may have made it again)
  const int q = L.which; const double* b = c->box[q]; const Window* s = (const Window*)(uptr)L.of->window; const bool on = c->shown[q] && !(s && s->covered(b[0], b[1], b[2], b[3])); /* (all of it under the squares' ground) */
  if (on && (c != L.near || c->ver[q] != L.seen)) { L.near = c; L.seen = c->ver[q]; L.rewrite(0, 0, c->pos[q], (u32)c->nv[q] * 12); if (q) L.rewrite(0, 1, c->nor, (u32)c->nv[q] * 12); } Geo& g = L.geos.p[0]; g.from = 0; g.count = -1; g.on = on && L.of->seen;
}
// the outer tiles: a tile's heights (s points a side) and its two maps (w a side), as it is built; one built again, or gone
static void tile(Ground& L, int i, int j, double no, int s, const float* H, const void* alb, const void* nor, int w, const float* own, const double* at) { const int k = L.tile(0, s, H, alb, nor, w, own, at); AtHome a; L.of->tiles.push({i, j, k, no}); }
static void gone(Ground& L, int i, int j) { Row<Tiled>& T = L.of->tiles; for (int k = 0; k < T.n; k++) if (T.p[k].i == i && T.p[k].j == j) { L.free(T.p[k].set); T.cut(k); return; } }
static Ground* outer(Stage* S, Soil* s) { Ground* L = open(S, s, lays::world_tiles_group, true); Skins{*L}.terrain(K_CORE, 0); feed(*L); return L; }
// the airport's own road to them (airport.h): a country road's tarmac, lit as a village's, not cut away where the squares are
struct OwnRoad { double n, attr[5], index, many, wide, box, at; }; // (its corners, their five attributes, its indices; the box round it and where it stands: 6 and 16 floats)
static void ownRoad(Ground& L, const OwnRoad& r) {
  const int k = Skins{L}.tarmac(); feed(L); const float* A[5]; for (int e = 0; e < 5; e++) A[e] = (const float*)(uptr)r.attr[e];
  L.ribbon(k, (int)r.n, A, (const void*)(uptr)r.index, (int)r.many, r.wide != 0, (const float*)(uptr)r.box, (const float*)(uptr)r.at);
}

// ---- a frame of one. near: the squares round the camera now, for the layer that draws one of them
static void frame(Ground& L, bool on, CloseUp* near) { feed(L); L.begin(); if (L.near) moved(L, near); L.frame(on); }
static void end(Ground* L) { L->end(); hfree(L); }
}

// ---- the squares of new ground (sheets.h), from the same
static void reachOf(double& near, double& far); // (how near a square is fine, how far off any is drawn: squareStream.h, which comes after)
static void soilTo(Sheets& H, const Soil& s, u32 lots, u32 howLots, bool ledged, const double* close) { // (ledged: the place's real ledges are in the squares: the painted ones at their share)
  Sheets::Feed& f = H.now; float* const to[16] = {f.sun, f.cliff, f.wb, f.hiR, f.rock[0], f.rock[1], f.rock[2], f.rock[3], f.rock[4], f.rock[5], f.rock[6], f.rock[7], f.rock[8], f.sat, f.farR, f.cover}; for (int k = 0; k < 16; k++) ground::row(to[k], k < 14 ? s.ground[k] : k == 14 ? s.far : s.cover);
  if (const Air* A = (const Air*)(uptr)s.air) for (int e = 0; e < 3; e++) f.wb[e] = (float)(s.ground[2][e] * A->wb[e]); double near, far; reachOf(near, far); f.fade[0] = (float)(far * 0.4); f.fade[1] = (float)(1 / (far * 0.45)); f.fade[2] = (float)(near * 0.7); f.fade[3] = (float)(1 / (near * 0.22)); f.light[0] = (float)s.lamp;
  memcpy(f.hi, s.pic[soil::NEAR], 8); memcpy(f.far, s.pic[soil::FAR], 8); memcpy(f.land, s.pic[soil::COVER], 8); f.grain[0] = s.pic[soil::ASPHALT][0]; f.grain[1] = s.pic[soil::ASPHALT][1] & (aniso(1) - 1); f.pave[0] = lots; f.pave[1] = lots ? howLots : 0; memcpy(f.gravel, s.pic[soil::GRAVEL], 8); memcpy(f.slabs, s.pic[soil::SLABS], 8); f.turf[0] = s.pic[soil::TURF][0]; f.turf[1] = s.pic[soil::TURF][1] & (aniso(1) - 1); memcpy(f.shade, s.pic[s.pic[soil::SHADED][0] ? soil::SHADED : soil::ASPHALT], 8); for (int k = 0; k < 10; k++) ground::row(f.bands[k], s.bands[k]); for (int k = 0; k < 3; k++) f.hills[k] = (float)s.shade[k]; f.hills[3] = s.pic[soil::SHADED][0] ? (float)s.tile[3] : 0; f.light[1] = s.city == 0; f.light[2] = s.desert != 0; f.light[3] = (int)s.region == soil::FRENCH; if (ledged) f.rock[ground::G_LEDGE - ground::G_ROCK][1] *= ground::PAINTED; f.close[0] = (u32)close[0]; f.close[1] = (u32)close[1]; for (int k = 0; k < 4; k++) f.closeR[k] = (float)close[2 + k]; f.closeK = (float)close[6]; f.wet = (float)wxWet((const Weather*)(uptr)s.weather);
}
// the far land of a desert (farland.h), from the same: the photographs' numbers and the rock's, the far one's place, the layers' colours; the photographs once both are there
static void farSoil(FarLand& F) {
  if (!F.of || !F.rock || !F.coat) return; const Soil& s = *F.of; namespace P = par::farfield_low; float q[15][4]; for (int k = 0; k < 14; k++) ground::row(q[k], s.ground[k]); ground::row(q[14], s.far); if (const Air* A = (const Air*)(uptr)s.air) for (int e = 0; e < 3; e++) q[2][e] = (float)(s.ground[2][e] * A->wb[e]);
  const u32 *hi_ = s.pic[soil::NEAR], *far_ = s.pic[soil::FAR]; if (!hi_[0] || !far_[0]) return; /* (not there yet, or no more: as it was) */
  if (!F.bands) { F.bands = F.rockTexture(); float* t = azero<float>(24 * 3 * 4); for (int k = 0; k < 10; k++) ground::row(t + (48 + k) * 4, s.bands[k]); F.rockTable(F.bands, t); Kit::tex(F.coat, P::gTables, F.bands, NEAREST); }
  if (!F.fed || differ(F.now[0], q[0], 60)) { memcpy(F.now, q, sizeof q); const u32 m = F.coat; Kit::put3(m, P::satSun, q[0]); Kit::put4(m, P::satCliff, q[1]); Kit::put4(m, P::satWB, q[2]); Kit::put4(m, P::satHiR, q[3]); for (int k = 0; k < 9; k++) Kit::put4(m, P::rockK + k, q[4 + k]); Kit::put4(m, P::sat, q[13]); Kit::put4(m, P::satFarR, q[14]); }
  if (F.pics[0][0] != hi_[0] || F.pics[0][1] != hi_[1]) { memcpy(F.pics[0], hi_, 8); Kit::tex(F.coat, P::satHi, hi_[0], hi_[1]); } if (F.pics[1][0] != far_[0] || F.pics[1][1] != far_[1]) { memcpy(F.pics[1], far_, 8); Kit::tex(F.coat, P::satFar, far_[0], far_[1]); } F.fed = 1;
}
// where they end: the old ground's height along the edge, in the World's place, for the bank between the two (a square's a frame). At the edge of what is seen, kilometres off, the old ground is drawn by its coarse grid: that one's
static void rims(Sheets& H, const Soil& s) {
  const int n = H.rim(); if (!n || !s.home) return; const i32 a = MAP.a0 + H.rimOf % MAP.na, c = MAP.c0 + H.rimOf / MAP.na; OnePlace* const was = placeNow(); turnTo((OnePlace*)(uptr)s.home);
  for (int k = 0; k < n; k++) { Sheets::Rim& r = H.rims.p[k]; const double x = a * squares::SIDE_M + r.x / 100.0, z = c * squares::SIDE_M + r.z / 100.0; const squares::Slot* by = squares::slot(a + (r.side == 1) - (r.side == 0), c + (r.side == 3) - (r.side == 2)); const bool far = by && by->is; const auto old = [far](double x, double z) { const double h = far ? sampleCoarse(GND, x, z) : sampleToday(GND, x, z); return (float)(h == h ? h : m_outside(x, z)); }; r.old = old(x, z); if (MAP.s[H.rimOf].is & 16) r.out = old(x + (r.side == 1 ? Sheets::OUT : r.side == 0 ? -Sheets::OUT : 0), z + (r.side == 3 ? Sheets::OUT : r.side == 2 ? -Sheets::OUT : 0)); } turnTo(was);
}

// the buildings' shade on the ground (groundShade.h), where no shadows are cast: what of it is drawn this frame, from the World's own buildings
static void shades(Sheets& H, const Soil& s, const double* eye) {
  const Air* A = (const Air*)(uptr)s.air; if (H.casts || !s.home || !A) return; OnePlace* const was = placeNow(); turnTo((OnePlace*)(uptr)s.home);
  if (Solids* S = HITS.town) { if (!H.gs) { H.gs = (GroundShade*)halloc(sizeof(GroundShade)); memset((void*)H.gs, 0, sizeof(GroundShade)); H.gs->next = -1; } H.gs->light(A->in.light); H.gs->frame(*S, eye[0], eye[2], [&](int k) { finer(S, k); }); }
  turnTo(was);
}

// (the suite groundshade: a shade over boxes of its own; gsFrame: how many tiles were drawn; gsTile: where one of them is: which, and its texels)
struct ShadeTry { Solids s; GroundShade g; };
EX(gsNew) ShadeTry* gsNew() { ShadeTry* t = (ShadeTry*)halloc(sizeof(ShadeTry)); memset((void*)t, 0, sizeof *t); t->g.next = -1; return t; }
EX(gsBox) void gsBox(ShadeTry* t, double x, double z, double ux, double uz, double hl, double hw, double h, int tile) { const double b[6] = {x, z, ux, uz, hl, hw}; t->s.add(b, 0, h, tile, -1, false, -1, 0); }
EX(gsPitch) void gsPitch(ShadeTry* t, int k, double rise) { t->s.s.p[k].slope = (float)rise; }
EX(gsGone) void gsGone(ShadeTry* t, int tile) { t->s.drop(tile); }
EX(gsFrame) int gsFrame(ShadeTry* t, double x, double z, double lx, double ly, double lz) { const double l[3] = {lx, ly, lz}; t->g.light(l); t->g.frame(t->s, x, z, [](int) {}); return t->g.nTo; }
EX(gsTile) const void* gsTile(const ShadeTry* t, int k) { return &t->g.to[k]; }
EX(gsK) double gsK(const ShadeTry* t, int k) { return t->g.K[k]; }
EX(gsEnd) void gsEnd(ShadeTry* t) { t->s.free(); hfree(t); }

// ---- what the host calls. A World's, as long as it: what is told is written where it lies
EX(soilNew) Soil* soilNew() { AtHome a; Soil* s = (Soil*)halloc(sizeof(Soil)); memset((void*)s, 0, sizeof *s); return s; }
EX(soilEnd) void soilEnd(Soil* s) { AtHome a; PEN.t.clear(); if (s->rest) { s->rest->begin(); s->rest->dropAll(); ground::end(s->rest); } hfree(s->tiles.p); hfree(s); } // (what its tiles left in the renderer goes: its records are on the pen)
EX(soilRest) Ground* soilRest(const Soil* s) { return s->rest; }
// an outer tile built, or gone. L: the layer's (setup.h)
EX(soilTile) void soilTile(Ground* L, int i, int j, double no, int s, const float* H, const void* alb, const void* nor, int w, const float* own, const double* at) { PEN.t.clear(); ground::feed(*L); ground::gone(*L, i, j); ground::tile(*L, i, j, no, s, H, alb, nor, w, own, at); }
EX(soilGone) void soilGone(Ground* L, int i, int j) { PEN.t.clear(); ground::gone(*L, i, j); }
// whether a tile is there as it was built that time (no); those that aren't among n of them (i, j, no) go
EX(soilKeep) void soilKeep(Ground* L, const double* have, int n) { PEN.t.clear(); Row<Tiled>& T = L->of->tiles; for (int k = T.n - 1; k >= 0; k--) { const Tiled t = T.p[k]; bool is = false; for (int q = 0; q < n && !is; q++) is = have[q * 3] == t.i && have[q * 3 + 1] == t.j && have[q * 3 + 2] == t.no; if (!is) ground::gone(*L, t.i, t.j); } }
EX(soilHas) int soilHas(const Soil* s, int i, int j, double no) { for (int k = 0; k < s->tiles.n; k++) { const Tiled& t = s->tiles.p[k]; if (t.i == i && t.j == j && t.no == no) return 1; } return 0; }
EX(soilNeed) int soilNeed(const Ground* L, const float* box) { return L->need(0, box); } // (the suites': what a box of its first skin needs of a program)
}
