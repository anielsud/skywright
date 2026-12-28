// What a World's ground is drawn by (Soil: the host tells it once a frame, src/soilK.js), and what each of the ground's layers is made of: the core terrain, the two squares round
// the camera, the outer tiles, the baked streets, the roads' ribbons, the new ground's squares. land.h draws them (sheets.h the last); which layer takes what is setup.h's.
//   told     the place's photographs, its rock, where the maps lie, the tunnels near, the light on it: numbers as the World has them, and the pictures as the renderer has them
//   skins    a kind of ground's parameters, each a row of its Land's bank: the first rows are what is told (feed), the rest this file's own: a region's tarmac, gravel and pavers,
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
namespace soil { enum : int { ALBEDO, NORMAL, SHADED, FAR, COVER, NEAR, ASPHALT, GRAVEL, SLABS, PICS, BLANK = PICS, NEAR_OR_BLANK, ASPHALT_ACROSS, GRAVEL_ACROSS, SLABS_ACROSS, ALL_PICS }; enum : int { SWISS, AMERICAN, FRENCH }; } // (BLANK: one white dot; the photograph, or that where there is none; ACROSS: as the baked streets' paving has them, no sharper at a slant)
struct Tiled { i32 i, j, set; double no; }; // (an outer tile: which, its set; no: which time it was built)
struct Ground;
struct Soil {
  // as soilTell fills it (placeSoil.h). The tunnels near: their two ends (a, b); the rock's bands; the photographs' numbers and the rock's, in land.h's order (GROUND_); where they and the maps lie (tile:
  // corner, side, and how much of the ground's own shadow is drawn; shade: the shadows' map, how many tunnels are near); the tunnels' box; what of the core and of the patch is left out, the next finer drawn there
  double a[24][4], b[24][4], bands[24][4], ground[14][4], far[4], cover[4], tile[4], shade[4], box[4], ys[4], under[4], inner[4];
  double lamp, close, seen, photo, region, city, desert, layout; // (the street lamps; the shadow drawn on what isn't the core or the patch; the World is to be seen; there are photographs, 2: but the near one is no more; where it is)
  double stream, air, home, stays; // (the streets that are in, 0 none; the frame's air; the World's place, here.h; it outlives the flight)
  double weather, high, ratio; // (its weather, weather.h: the lamps by the hour, 0 none; the picture's height and how many of its pixels are one of the page's: points)
  double wreck, folk, awnings; // (what has been knocked down there, wreck.h, 0 nothing yet; its people's habits and how far off, squared, a city's awnings are painted: facade.h)
  u32 pic[soil::PICS][2]; // (each: the texture, how it is read; 0: not there yet)
  // its own: the tiles, by which their meshes and maps are kept while no layer draws them (rest: that layer's Land)
  Row<Tiled> tiles; Ground* rest; i32 made; // (made: what doesn't change is filled in: placeSoil.h)
};
static const WeatherNums* skyOf(const Soil* s) { const Weather* w = s ? (const Weather*)(uptr)s->weather : 0; return w ? &w->s : 0; }
struct Ground : land::Land { Stage* S; Soil* of; Chunks* streets; CloseUp* near; i32 which, seen, layer; u8 paves; }; // (near: the square round the camera it draws, which of the two; seen: as it was put there last; paves: the lots' paving is had)

namespace ground {
using namespace land; namespace so = soil;
// the bank's rows: land.h's first, then what is told, then rows made of that, then constants
enum : int { ROCKS = FREE_AT, NO_ROCKS = ROCKS + BANDS, PHOTO = NO_ROCKS + BANDS, FARS = PHOTO + 14, COVERS, TILE, SHADE, BOX, YS, UNDER, INNER, TILE_CLOSE, TILE_CLIFF, NO_SHADE, LEDGE, WINDOW, PLAIN, TARMAC, OWN_ROAD, WALK, PATHS, OWN };
enum { G_LEDGE = 7, G_LOOK = 13, G_WB = 2, G_ROCK = 4, OWNS = 48 }; // (which of the photograph's rows)
static constexpr float PAINTED = 0.4f; // (#565: the painted ledges' and the rock relief's share on chunks with cliff detail, whose real ledges are in the mesh)
static void row(float* q, const double* d) { for (int k = 0; k < 4; k++) q[k] = (float)d[k]; }
// a region's asphalt (tint, linear), how worn (cracks, faded paint), its lines' width, dash and gap (country, town), yellow centre lines, its gravel, its pavers (tint, size, how they vary, their joints), from the photos (#228)
struct Region { float tint[3], wear, line, dash[4], yellow, gravel[3], paver[3], size[2], vary, joint, lit; };
static const Region REGIONS[3] = {{{0.235f, 0.228f, 0.215f}, 0.25f, 0.15f, {6, 12, 3, 6}, 0, {0.42f, 0.41f, 0.39f}, {0.45f, 0.42f, 0.38f}, {0.16f, 0.12f}, 0.28f, 0.5f, 0.35f},
  {{0.13f, 0.125f, 0.118f}, 0.7f, 0.13f, {3, 9, 3, 9}, 1, {0.48f, 0.40f, 0.31f}, {0.50f, 0.49f, 0.47f}, {0.6f, 0.3f}, 0.12f, 0.35f, 0.12f}, {{0.2f, 0.192f, 0.18f}, 0.45f, 0.12f, {3, 10, 3, 10}, 0, {0.55f, 0.52f, 0.45f}, {0.58f, 0.55f, 0.50f}, {0.4f, 0.2f}, 0.14f, 0.35f, 0.12f}}; // (lit: a street lamp's share outside a city: the villages' streets)

// the numbers told into a Land's bank; the photographs balanced for the light as it is drawn (air.h)
static void feed(Ground& L) {
  const Soil& s = *L.of; float* B = L.now; auto at = [&](int r) { return B + r * 4; }; for (int k = 0; k < 24; k++) { row(at(TUBES_AT + k), s.a[k]); row(at(TUBES_AT + 24 + k), s.b[k]); row(at(ROCKS + k), s.bands[k]); }
  for (int k = 0; k < 14; k++) row(at(PHOTO + k), s.ground[k]); if (const Air* A = (const Air*)(uptr)s.air) for (int e = 0; e < 3; e++) at((int)PHOTO + G_WB)[e] = (float)(s.ground[G_WB][e] * A->wb[e]);
  const double* T[8] = {s.far, s.cover, s.tile, s.shade, s.box, s.ys, s.under, s.inner}; for (int k = 0; k < 8; k++) row(at(FARS + k), T[k]);
  row(at(TILE_CLOSE), s.tile); at(TILE_CLOSE)[3] = (float)s.close; row(at(TILE_CLIFF), s.tile); at(TILE_CLIFF)[3] = 1; at(NO_SHADE)[3] = (float)s.shade[3]; row(at(LEDGE), s.ground[G_LEDGE]); at(LEDGE)[1] = (float)(s.ground[G_LEDGE][1] * 0.4);
  float* w = at(WINDOW); w[0] = w[1] = w[3] = 0; w[2] = 1; Stream* q = (Stream*)(uptr)s.stream; const bool f = q && q->squared(); if (f) q->fineWindow(); if (q) w[2] = (float)(f ? FINE_M : q->S); if (q && q->ver) { // (the streets' window as they stand at this moment, none till the first of them is drawn: the ground is cut, or whole again, in the same frame as they come and go)
     const u32* b = f ? q->fine : q->bits; const int n = f ? FINE_N * FINE_N / 32 : WIN_U; const double m = f ? FINE_M : q->S; const i32 x = f ? q->fx : q->wx, z = f ? q->fz : q->wz; float* o = at(BITS_AT);
    for (int k = 0; k < BIT_TEX * 2; k++) { const u32 v = k < n ? b[k] : 0; *o++ = (float)(v & 0xffff); *o++ = (float)(v >> 16); } if (x > -(1 << 29)) { w[0] = (float)(x * m); w[1] = (float)(z * m); w[3] = (float)(f ? FINE_N : WIN_N); }
  }
  const float lamp = (float)s.lamp; row(at(PLAIN), s.ground[G_LOOK]); at(PLAIN)[2] = at(PLAIN)[3] = 0; const Region& R = REGIONS[(int)s.region]; float* t = at(TARMAC); t[0] = R.yellow; t[1] = s.city ? 1 : R.lit; t[2] = s.city ? 1 : 0; t[3] = lamp; t += (OWN_ROAD - TARMAC) * 4; t[0] = R.yellow; t[1] = R.lit; t[2] = 0; t[3] = lamp; at(WALK)[3] = lamp; at(PATHS)[0] = lamp;
  u32* p = (u32*)(B + L.nums * 4); memcpy(p, s.pic, sizeof s.pic); p[so::BLANK * 2] = WHITE; p[so::BLANK * 2 + 1] = 0; if (s.photo == 1) memcpy(p + so::NEAR_OR_BLANK * 2, s.pic[so::NEAR], 8); else { p[so::NEAR_OR_BLANK * 2] = WHITE; p[so::NEAR_OR_BLANK * 2 + 1] = 0; } for (int k = 0; k < 3; k++) { p[(so::ASPHALT_ACROSS + k) * 2] = s.pic[so::ASPHALT + k][0]; p[(so::ASPHALT_ACROSS + k) * 2 + 1] = s.pic[so::ASPHALT + k][1] & (aniso(1) - 1); }
}

// ---- the skins: each a program's parameters, in land.h's order (FAMILIES)
struct Skins {
  Ground& L; int at = OWN;
  int four(float a = 0, float b = 0, float c = 0, float d = 0) { const float v[4] = {a, b, c, d}; for (int k = OWN; k < at; k++) if (!differ(L.now + k * 4, v, 4)) return k; memcpy(L.now + at * 4, v, 16); return at++; }
  int four(const float* v, int n) { return four(v[0], v[1], v[2], n > 3 ? v[3] : 0); }
  struct Nums { i32 n[24]; int c = 0; Nums() { for (i32& k : n) k = -1; } void add(int r) { n[c++] = r; } };
  enum { REAL, FADED, NONE }; // (all of the photograph's and the rock's numbers; what a street that turns to the ground's look has of them; none)
  void photo(Nums& N, int how, int ledge) { for (int k = 0; k < 14; k++) N.add(how == REAL ? (k == G_LEDGE ? ledge : PHOTO + k) : how == NONE ? (k == G_LOOK ? four(1) : four()) : k < 5 ? PHOTO + k : k == G_LOOK ? (int)PLAIN : four()); }
  int put(int kind, const Nums& N, int band, const int* pic, int np, float slope = 0, float step = 0, bool both = false, bool paved = false) { land::Skin k; memset(&k, 0, sizeof k); k.kind = kind; k.both = both; k.paved = paved; k.band = band; memcpy(k.num, N.n, sizeof k.num); for (int q = 0; q < 6; q++) k.pic[q] = q < np ? pic[q] : -1; k.slope = slope; k.step = step; L.skins.push(k); return L.skins.n - 1; }
  // the photographed ground; skip: which row says what is left out (0: nothing is); a tile's place and maps are its own, and it has no city's paving
  int terrain(int kind, int tile, int skip = 0, int ledge = (int)PHOTO + G_LEDGE, float slope = 0, float step = 0, bool both = false, bool paved = false) {
    Nums N; N.add(four()); N.add(tile ? tile : four()); N.add(tile ? SHADE : NO_SHADE); N.add(skip ? skip : four(1e9f, 1e9f, -1e9f, -1e9f)); N.add(BOX); N.add(YS); N.add(FARS); N.add(tile ? COVERS : four()); N.add(WINDOW); photo(N, REAL, ledge);
    static const int A[6] = {so::ALBEDO, so::NORMAL, so::SHADED, so::FAR, so::COVER, so::NEAR}, T[6] = {so::BLANK, so::BLANK, so::BLANK, so::FAR, so::BLANK, so::NEAR}; return put(kind, N, ROCKS, tile ? A : T, 6, slope, step, both, paved);
  }
  // a street's: marks: a carriageway's region and lamps (0: none; 2: as the baked streets have it); cut: not drawn where the baked streets are; how: whether it turns to the ground's look
  int street(int kind, int marks, const float* tint, int lamps, int pic, float rough, bool cut, int how, float slope = 0, float step = 0) {
    const Region& R = REGIONS[(int)L.of->region]; Nums N; N.add(four()); N.add(marks ? four((float)(int)L.of->region, R.wear, marks > 1, R.line) : four()); N.add(lamps ? lamps : four()); N.add(marks ? four(R.dash, 4) : four()); N.add(four(tint, 3)); N.add(four(1)); N.add(cut ? (int)WINDOW : four(0, 0, 1, 0)); N.add(four(rough)); photo(N, how, 0);
    const int P[2] = {pic, how == NONE ? so::BLANK : so::NEAR_OR_BLANK}; return put(kind, N, how == NONE ? NO_ROCKS : ROCKS, P, 2, slope, step);
  }
  int path(int kind, bool cut, int how) {
    const Region& R = REGIONS[(int)L.of->region]; Nums N; N.add(four()); N.add(four(R.paver, 3)); N.add(four(R.gravel, 3)); N.add(four(R.size[0], R.size[1], R.vary, R.joint)); N.add(PATHS); N.add(four(1)); N.add(cut ? WINDOW : -1); photo(N, how, 0);
    const int P[3] = {so::SLABS, so::GRAVEL, how == NONE ? so::BLANK : so::NEAR_OR_BLANK}; return put(kind, N, how == NONE ? NO_ROCKS : ROCKS, P, 3, -1, -2);
  }
  static float linear(u32 c) { const double v = (c & 255) / 255.0; return (float)(v < 0.04045 ? v * 0.0773993808 : fpow(v * 0.9478672986 + 0.0521327014, 2.4)); }
  int road(int kind, u32 rgb, int pic, int how, float yellow = 0) { Nums N; N.add(four(linear(rgb >> 16), linear(rgb >> 8), linear(rgb))); N.add(four()); N.add(four(yellow)); N.add(four(1)); N.add(four(0.92f)); photo(N, how, 0); const int P[2] = {pic, how == NONE ? so::BLANK : so::NEAR_OR_BLANK}; return put(kind, N, how == NONE ? NO_ROCKS : ROCKS, P, 2); }
};

// ---- the layers. Their struct, its materials told (setup.h); then what each draws
static const float WHITE3[3] = {1, 1, 1};
static Ground* open(Stage* S, Soil* s, int layer, bool cut) { Ground* L = (Ground*)halloc(sizeof(Ground)); memset((void*)L, 0, sizeof *L); L->S = S; L->of = s; L->layer = layer; L->age = PEN.age; L->Land::open(cut && s->layout ? (Stream*)(uptr)s->stream : 0, (int)OWN + OWNS, so::ALL_PICS, S->sharp()); return L; }
// the core: the World's heights, as many a side as it has cells and one more. Drawn in this many squares a side (Low: fewer, bigger: a draw is the cost on a tablet, #474)
static void core(Ground& L, const float* H, int N, double half, double step) { const int k = Skins{L}.terrain(K_CORE, TILE, UNDER); feed(L); L.core(k, H, N, half, step, lo((int)L.S->in.tier == quality::LOW ? 4 : 8, N)); }
// a square round the camera (closeup.h: 0 the patch, the baked grid itself; 1 the detail, whose own mesh says which way it faces): the box it is picked and culled by moves with it
static void close(Ground& L, CloseUp* c, int q) {
  const int k = q ? Skins{L}.terrain(K_DETAIL, TILE_CLOSE) : Skins{L}.terrain(K_CORE, TILE, INNER); feed(L); L.near = c; L.which = q; L.seen = c->ver[q]; L.geo(k, c->nv[q], c->pos[q], q ? c->nor : 0, c->ix[q], c->nix[q], c->wide[q] != 0, false);
}
static void moved(Ground& L, CloseUp* c) { // (c: as it is now: the World may have made it again)
  const int q = L.which; const double* b = c->box[q]; const Stream* s = L.of->layout ? (const Stream*)(uptr)L.of->stream : 0; const bool on = c->shown[q] && !(s && s->covered(b[0], b[1], b[2], b[3])); /* (all of it under the streets' own ground) */
  if (on && (c != L.near || c->ver[q] != L.seen)) { L.near = c; L.seen = c->ver[q]; L.rewrite(0, 0, c->pos[q], (u32)c->nv[q] * 12); if (q) L.rewrite(0, 1, c->nor, (u32)c->nv[q] * 12); } Geo& g = L.geos.p[0]; g.from = 0; g.count = -1; g.on = on && L.of->seen;
}
// the outer tiles: a tile's heights (s points a side) and its two maps (w a side), as it is built; one built again, or gone
static void tile(Ground& L, int i, int j, double no, int s, const float* H, const void* alb, const void* nor, int w, const float* own, const double* at) { const int k = L.tile(0, s, H, alb, nor, w, own, at); AtHome a; L.of->tiles.push({i, j, k, no}); }
static void gone(Ground& L, int i, int j) { Row<Tiled>& T = L.of->tiles; for (int k = 0; k < T.n; k++) if (T.p[k].i == i && T.p[k].j == j) { L.free(T.p[k].set); T.cut(k); return; } }
static Ground* outer(Stage* S, Soil* s) { Ground* L = open(S, s, lays::world_tiles_group, true); Skins{*L}.terrain(K_CORE, 0); feed(*L); return L; }
// the baked streets (streets.h's order), drawn by their chunks (chunks.h). Yellow centre lines where the roads there have them (the US places); a desert's verges and tracks a warm brown, the islands' coral sand, not the Alps' grey gravel
static void streets(Ground& L) {
  Skins K{L}; const Soil& s = *L.of; const Region& R = REGIONS[(int)s.region]; const int F = s.photo ? Skins::FADED : Skins::NONE; const bool cliffs = L.streets->cliffs;
  const i32 of[10] = {K.terrain(K_TURNED, TILE_CLOSE, 0, (int)PHOTO + G_LEDGE, 0, 0, false, true), K.road(K_PAVING, 0x5a5a5c, so::ASPHALT_ACROSS, F), K.road(K_PAVING, s.desert ? 0x9c8468 : (int)s.region == so::FRENCH ? 0xc8b48e : 0xa09684, so::GRAVEL_ACROSS, F), K.road(K_PAVING, 0xa89a88, so::SLABS_ACROSS, F), K.road(K_BALLAST, 0x4e463e, so::GRAVEL_ACROSS, Skins::NONE),
    cliffs ? K.terrain(K_TURNED, TILE_CLIFF, 0, LEDGE) : 0, K.road(K_MARKS, 0x5a5a5c, so::ASPHALT_ACROSS, F, R.yellow), K.street(K_WALK, 0, WHITE3, WALK, so::SLABS, 0.85f, true, F), K.path(K_TRACK, false, F), K.terrain(land::K_PLAIN, TILE_CLOSE, 0, (int)PHOTO + G_LEDGE, 0, 0, true)}; memcpy(L.street, of, sizeof of); feed(L);
  L.paves = s.city && !(s.ground[G_ROCK][3] > 0) && quality::GROUNDS[(int)L.S->in.tier < 0 ? 0 : (int)L.S->in.tier].pave != 0; L.paveTex = L.paves ? L.S->pic(pic::lots) : 0; L.streets->L = &L;
}
// the roads' ribbons (roadTiles.h), and how far off each is drawn (m): a tile's within ROADS; its kerbs' faces (15 cm) within KERB, its pavements three times that (a few pixels wide there: the ground's photo shows them)
static const double ROADS_FAR[quality::TIERS] = {4000, 6000, 9000, 12000}, KERB_FAR[quality::TIERS] = {500, 600, 1200, 1500};
static int tarmac(Skins& K, int laid, bool cut, int lamps = TARMAC) { return K.street(K_TARMAC, laid, REGIONS[(int)K.L.of->region].tint, lamps, so::ASPHALT, 0.93f, cut, Skins::NONE, -1, -4); } // (how rough its light a corner is: the pixel's own is 0.96 off the wheels' tracks, 0.84 on them)
static void ribbons(Ground& L, double side) {
  Skins K{L}; const Soil& s = *L.of; const Region& R = REGIONS[(int)s.region]; const int t = (int)L.S->in.tier < 0 ? 0 : (int)L.S->in.tier; const i32 of[7] = {tarmac(K, 1, true), K.street(K_SHOULDER, 0, R.gravel, 0, so::GRAVEL, 1, true, Skins::NONE, -1, -2), s.city ? K.street(K_WALK_CUT, 0, WHITE3, WALK, so::SLABS, 0.85f, true, Skins::NONE) : -1, -1, s.layout ? tarmac(K, 2, true) : -1, K.path(K_PATH, true, Skins::NONE), s.city ? -1 : K.terrain(K_CORE, TILE, INNER, (int)PHOTO + G_LEDGE, -1, -1)};
  memcpy(L.street, of, sizeof of); feed(L); L.reach[0] = ROADS_FAR[t]; L.reach[1] = KERB_FAR[t] * 3; L.reach[2] = KERB_FAR[t]; L.reach[3] = 0.21 * side; // (from the tile's circle to its box's nearest point)
}

// the airport's own road to them (airport.h): the same tarmac, lit as a village's, not cut away where the baked streets are
struct OwnRoad { double n, attr[5], index, many, wide, box, at; }; // (its corners, their five attributes, its indices; the box round it and where it stands: 6 and 16 floats)
static void ownRoad(Ground& L, const OwnRoad& r) {
  Skins K{L}; const int k = tarmac(K, 1, false, OWN_ROAD); feed(L); const float* A[5]; for (int e = 0; e < 5; e++) A[e] = (const float*)(uptr)r.attr[e];
  L.ribbon(k, (int)r.n, A, (const void*)(uptr)r.index, (int)r.many, r.wide != 0, (const float*)(uptr)r.box, 0, false, (const float*)(uptr)r.at);
}

// ---- a frame of one. v: where what it draws is now: the squares round the camera, the roads' tiles; out: how many tiles' ribbons were taken; of the streets, how many heights their skirts want, which time their ground is
static void frame(Ground& L, bool on, const double* v, double* out) {
  feed(L); L.begin(); const int paving = L.paves ? (int)L.S->out.pave : 0; if (L.streets) { L.streets->frame(on, paving); out[0] = L.streets->pts.n / 2; out[1] = L.streets->s->ver; return; }
  if (L.near) moved(L, (CloseUp*)(uptr)v[0]); if (L.layer == lays::world_roadGroup_ribbons) { RoadTiles* g = (RoadTiles*)(uptr)v[0]; const int n = g ? g->fresh(1) : 0; for (int k = 0; k < n; k++) { const i32* q = g->told.p + k * 6; if (q[1]) laRoad(&L, (const u8*)(uptr)(u32)q[1], L.street); } out[0] = n; }
  L.frame(on, paving);
}
static void end(Ground* L) { if (L->streets) L->streets->leave(); L->end(); hfree(L); }
}

// ---- the squares of new ground (sheets.h), from the same
static void reachOf(double& near, double& far); // (how near a square is fine, how far off any is drawn: squareStream.h, which comes after)
static void soilTo(Sheets& H, const Soil& s, u32 lots, u32 howLots, bool ledged, const double* close) { // (ledged: the place's real ledges are in the squares: the painted ones at their share)
  Sheets::Feed& f = H.now; float* const to[16] = {f.sun, f.cliff, f.wb, f.hiR, f.rock[0], f.rock[1], f.rock[2], f.rock[3], f.rock[4], f.rock[5], f.rock[6], f.rock[7], f.rock[8], f.sat, f.farR, f.cover}; for (int k = 0; k < 16; k++) ground::row(to[k], k < 14 ? s.ground[k] : k == 14 ? s.far : s.cover);
  if (const Air* A = (const Air*)(uptr)s.air) for (int e = 0; e < 3; e++) f.wb[e] = (float)(s.ground[2][e] * A->wb[e]); double near, far; reachOf(near, far); f.fade[0] = (float)(far * 0.4); f.fade[1] = (float)(1 / (far * 0.45)); f.fade[2] = (float)(near * 0.7); f.fade[3] = (float)(1 / (near * 0.22)); f.light[0] = (float)s.lamp;
  memcpy(f.hi, s.pic[soil::NEAR], 8); memcpy(f.far, s.pic[soil::FAR], 8); memcpy(f.land, s.pic[soil::COVER], 8); f.grain[0] = s.pic[soil::ASPHALT][0]; f.grain[1] = s.pic[soil::ASPHALT][1] & (aniso(1) - 1); f.pave[0] = lots; f.pave[1] = lots ? howLots : 0; memcpy(f.gravel, s.pic[soil::GRAVEL], 8); memcpy(f.slabs, s.pic[soil::SLABS], 8); memcpy(f.shade, s.pic[s.pic[soil::SHADED][0] ? soil::SHADED : soil::ASPHALT], 8); for (int k = 0; k < 10; k++) ground::row(f.bands[k], s.bands[k]); for (int k = 0; k < 3; k++) f.hills[k] = (float)s.shade[k]; f.hills[3] = s.pic[soil::SHADED][0] ? (float)s.tile[3] : 0; f.light[1] = s.city == 0; f.light[2] = s.desert != 0; f.light[3] = (int)s.region == soil::FRENCH; if (ledged) f.rock[ground::G_LEDGE - ground::G_ROCK][1] *= ground::PAINTED; f.close[0] = (u32)close[0]; f.close[1] = (u32)close[1]; for (int k = 0; k < 4; k++) f.closeR[k] = (float)close[2 + k]; f.closeK = (float)close[6];
}
// the far land of a desert (farland.h), from the same: the photographs' numbers and the rock's, the far one's place, the layers' colours; the photographs once both are there
static void farSoil(FarLand& F) {
  if (!F.of || !F.rock || !F.coat) return; const Soil& s = *F.of; namespace P = par::farfield_low; float q[15][4]; for (int k = 0; k < 14; k++) ground::row(q[k], s.ground[k]); ground::row(q[14], s.far); if (const Air* A = (const Air*)(uptr)s.air) for (int e = 0; e < 3; e++) q[2][e] = (float)(s.ground[2][e] * A->wb[e]);
  const u32 *hi_ = s.pic[soil::NEAR], *far_ = s.pic[soil::FAR]; if (!hi_[0] || !far_[0]) return; /* (not there yet, or no more: as it was) */
  if (!F.bands) { F.bands = F.texture(24, 3, RGBA32F); float* t = azero<float>(24 * 3 * 4); for (int k = 0; k < 10; k++) ground::row(t + (48 + k) * 4, s.bands[k]); F.texels(F.bands, 24, 3, t, 24 * 48); Kit::tex(F.coat, P::gTables, F.bands, NEAREST); }
  if (!F.fed || differ(F.now[0], q[0], 60)) { memcpy(F.now, q, sizeof q); const u32 m = F.coat; Kit::put3(m, P::satSun, q[0]); Kit::put4(m, P::satCliff, q[1]); Kit::put4(m, P::satWB, q[2]); Kit::put4(m, P::satHiR, q[3]); for (int k = 0; k < 9; k++) Kit::put4(m, P::rockK + k, q[4 + k]); Kit::put4(m, P::sat, q[13]); Kit::put4(m, P::satFarR, q[14]); }
  if (F.pics[0][0] != hi_[0] || F.pics[0][1] != hi_[1]) { memcpy(F.pics[0], hi_, 8); Kit::tex(F.coat, P::satHi, hi_[0], hi_[1]); } if (F.pics[1][0] != far_[0] || F.pics[1][1] != far_[1]) { memcpy(F.pics[1], far_, 8); Kit::tex(F.coat, P::satFar, far_[0], far_[1]); } F.fed = 1;
}
// where they end: the old ground's height along the edge, in the World's place, for the bank between the two (a square's a frame). At the edge of what is seen, kilometres off, the old ground is drawn by its coarse grid: that one's
static void rims(Sheets& H, const Soil& s) {
  const int n = H.rim(); if (!n || !s.home) return; const i32 a = MAP.a0 + H.rimOf % MAP.na, c = MAP.c0 + H.rimOf / MAP.na; OnePlace* const was = placeNow(); turnTo((OnePlace*)(uptr)s.home);
  for (int k = 0; k < n; k++) { Sheets::Rim& r = H.rims.p[k]; const double x = a * squares::SIDE_M + r.x / 100.0, z = c * squares::SIDE_M + r.z / 100.0; const squares::Slot* by = squares::slot(a + (r.side == 1) - (r.side == 0), c + (r.side == 3) - (r.side == 2)); const bool far = by && by->is; const auto old = [far](double x, double z) { const double h = far ? sampleCoarse(GND, x, z) : sampleToday(GND, x, z); return (float)(h == h ? h : outside(x, z)); }; r.old = old(x, z); if (MAP.s[H.rimOf].is & 16) r.out = old(x + (r.side == 1 ? Sheets::OUT : r.side == 0 ? -Sheets::OUT : 0), z + (r.side == 3 ? Sheets::OUT : r.side == 2 ? -Sheets::OUT : 0)); } turnTo(was);
}

// ---- what the host calls. A World's, as long as it: what is told is written where it lies
EX(soilNew) Soil* soilNew() { AtHome a; Soil* s = (Soil*)halloc(sizeof(Soil)); memset((void*)s, 0, sizeof *s); return s; }
EX(soilEnd) void soilEnd(Soil* s) { AtHome a; PEN.t.clear(); if (s->rest) { s->rest->begin(); s->rest->dropAll(); ground::end(s->rest); } hfree(s->tiles.p); hfree(s); } // (what its tiles left in the renderer goes: its records are on the pen)
EX(soilRest) Ground* soilRest(const Soil* s) { return s->rest; }
// the streets' chunks are gone, before their layer is
EX(soilBare) void soilBare(Ground* L) { L->streets = 0; }
// an outer tile built, or gone. L: the layer's (setup.h)
EX(soilTile) void soilTile(Ground* L, int i, int j, double no, int s, const float* H, const void* alb, const void* nor, int w, const float* own, const double* at) { PEN.t.clear(); ground::feed(*L); ground::gone(*L, i, j); ground::tile(*L, i, j, no, s, H, alb, nor, w, own, at); }
EX(soilGone) void soilGone(Ground* L, int i, int j) { PEN.t.clear(); ground::gone(*L, i, j); }
// whether a tile is there as it was built that time (no); those that aren't among n of them (i, j, no) go
EX(soilKeep) void soilKeep(Ground* L, const double* have, int n) { PEN.t.clear(); Row<Tiled>& T = L->of->tiles; for (int k = T.n - 1; k >= 0; k--) { const Tiled t = T.p[k]; bool is = false; for (int q = 0; q < n && !is; q++) is = have[q * 3] == t.i && have[q * 3 + 1] == t.j && have[q * 3 + 2] == t.no; if (!is) ground::gone(*L, t.i, t.j); } }
EX(soilHas) int soilHas(const Soil* s, int i, int j, double no) { for (int k = 0; k < s->tiles.n; k++) { const Tiled& t = s->tiles.p[k]; if (t.i == i && t.j == j && t.no == no) return 1; } return 0; }
EX(soilNeed) int soilNeed(const Ground* L, const float* box) { return L->need(0, box); } // (the suites': what a box of its first skin needs of a program)
// (tools: how many chunks are drawn fine, how many blocks of far ones)
EX(soilSets) int soilSets(const Ground* L, int kind) { int n = 0; for (int i = 0; i < L->g.n; i++) n += L->g.p[i].used && L->g.p[i].kind == kind && !L->g.p[i].old; return n; }
}
