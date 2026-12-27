// The rest a World is made with (place.h's last steps): its people (crowd.h: New York's), what knocks its buildings down (wreck.h), and the land past its core map (outer.h), begun here; what is made of them comes as the
// camera goes. And the end of it all: what a World has of the session's memory, given back when no page had it. The new ground's squares are begun of the place's own index (squaresOf)
#pragma once
#include "placeSkyline.h"
namespace game {
static double FOLK_STRIDE = 0; // (the walk's stride, of the people's own file, assets/people/crowd.json; 0: the file isn't here, nobody walks)
void Making::crowd() { const char* i = data->id; if ((!lay && !streets_) || !(FOLK_STRIDE > 0) || !(i[0] == 'n' && i[1] == 'y' && i[2] == 'c' && !i[3])) return; const double d[5] = {data->north, data->lat0, data->lon0, FOLK_STRIDE, 1}; folk = crNew(d, tier, 0); if (!lay) crRoads(folk, 0); } // (with no layout: on the squares' own pavements, as they come)

// by tier: chunks, shards of glass, mounds of rubble, fires there may be at once; and how thick the dust
static Wreck* wreckOf(int tier) {
  static constexpr i32 MOST[4][4] = {{110, 50, 24, 3}, {240, 120, 40, 5}, {480, 260, 64, 9}, {720, 380, 64, 12}}; static constexpr double DUST[4] = {0.3, 0.5, 1, 1.2}; enum { SLATE = 19, CONCRETE = 25, GRAVEL = 21, COBBLE = 35, SEAM = 20, ASPHALT = 37 }; // (src/facades.js C)
  const i32* m = MOST[tier]; const i32 n[10] = {m[0], m[1], m[2], m[3], SLATE, CONCRETE, GRAVEL, COBBLE, SEAM, ASPHALT}; return wrNew(n, DUST[tier]);
}

void Making::ruin() { wreck = wreckOf(tier); wrOf(wreck, sky_ ? sky_->S : 0, towns && !sky_ ? towns->H : 0); } // (which vertices to mark: touch.h)

// what is built into the place kept clear of what grows, each after its step (place.h TABLE): the stunt park's rectangles and the canyon jump's, with the park's own palms planted round it (where palms grow: they
// match the forest behind), then the marina's patch: the boathouse, the pier's roots
void Making::bared() {
  if (!built || !grown) return; if (built->quay.n) { double p[8]; if (Towns::marina(data, p)) vgBare(grown, p, 1); return; }
  for (int q = 0; q < 2; q++) { const sites::Park& P = built->park[q]; double r[8 * 4]; const int n = (int)P.nBare; if (!P.there || n > 4) continue; for (int k = 0; k < n; k++) { double* o = r + k * 8; o[0] = P.O.x; o[1] = P.O.z; o[2] = P.cs; o[3] = P.sn; memcpy(o + 4, P.rect[k], 32); } if (n) vgBare(grown, r, n); }
  const auto& T = built->park[0].palms; if (grown->of.kind(plants::PALM)) for (int k = 0; k + 2 < T.n; k += 3) vgAdd(grown, T.p[k], T.p[k + 1], plants::PALM, T.p[k + 2] / 12); // (a palm as it is stored: 12 m)
}

// the land past the core: tiles of a quarter of it, on the finished heights; the far land's reach, in tiles. In the places' own memory, as all of the ground is
void Making::tiles() {
  if (!(of & OF_COLUMNS)) return; /* (the tools' own ground: theirs to hand over) */ double tex = jround(bake * coreK / 4); ::Json J(nature::LOOKS); J.obj([&](::Json::Str at) { if (!at.is(data->id)) { J.skip(); return; } J.obj([&](::Json::Str w) { if (!w.is("tiles")) { J.skip(); return; } J.obj([&](::Json::Str k) { if (k.is("texR")) tex = hi(tex, J.num()); else J.skip(); }); }); });
  const int n = (N + 1) * (N + 1); nature::InLand s; float* h = (float*)halloc((u32)n * 4); memcpy(h, H, (u32)n * 4); int m = 0; const auto& R = data->river; const auto& E = data->riverEnd; nature::Outer::River* r = R.n ? (nature::Outer::River*)halloc((u32)(R.n / 4) * sizeof(nature::Outer::River) + 8) : 0;
  for (int q = 0, i = 0; q < E.n; i = E.p[q++]) for (; i + 1 < E.p[q]; i++) { const double *a = R.p + i * 4, *b = a + 4; r[m++] = {a[0], a[1], a[2], a[3], b[0], b[1], b[2], b[3]}; }
  const double d[8] = {size / 4, wl, size / coreK / bake, tex, tier ? 22.0 : 16.0, (double)N, half, step}; outer = nature::ouNew(); nature::ouSet(outer, land, d, h, r, m); nature::hereTiles((nature::Here*)here, outer);
}

// ---- over, with no page to have taken any of it: what it has in the session's memory and in the places' goes back; the rest goes with its place (worldEnd)
static void makingEnd(Making& M) {
  M.railwaysEnd();
  if (M.streets_) { crew::There h(&NOWHERE); sqEnd(M.streets_); M.streets_ = 0; squareForget(); }
  models::rest(); // (pieces of the models' file still open, if it was given up half-way)
  if (M.ours & Making::CLOUDS) { AtHome h; cloudsFree(M.sky); M.sky = 0; } if (M.ours & Making::WEATHER) { AtHome h; wxFree(M.wx); M.wx = 0; } if (M.ours & Making::ROADS) { worldEnd(M.net); M.net = 0; } M.ours = 0;
  if (M.outer) { nature::hereTiles((nature::Here*)M.here, 0); nature::InLand s; nature::ouFree(M.outer); M.outer = 0; } if (M.sky_) { skylineEnd(M.sky_, true); M.sky_ = 0; } if (M.towns) { AtHome h; if (M.towns->H) hmFree(M.towns->H); M.towns->H = 0; } if (M.grown) { growthEnd(M.grown); M.grown = 0; }
}
EX(plGone) void plGone() { if (thePlace->making) makingEnd(theMaking()); }
EX(crStride) void crStride(double s) { FOLK_STRIDE = s; }
// what the last steps made, taken by whoever lets it go from now on; 0: none, or taken already. The wreck: another, then (and in a place the World moved to, which no build was in)
EX(plFolk) crowd::Folk* plFolk() { if (!thePlace->making) return 0; Making& M = theMaking(); crowd::Folk* p = M.folk; M.folk = 0; return p; }
EX(plWreck) Wreck* plWreck(int tier) { Making* M = thePlace->making; if (!M || !M->wreck) return wreckOf(tier); Wreck* p = M->wreck; M->wreck = 0; return p; }
EX(plOuter) nature::Outer* plOuter() { if (!thePlace->making) return 0; Making& M = theMaking(); nature::Outer* p = M.outer; M.outer = 0; return p; }
}

namespace squares {
// how far a square is near, fetched near, kept near, drawn at all and kept at all, and its ways had (m; squareStream.h Reach: as far as cars are, and 300 m more), by tier
static constexpr double REACHES[4][6] = {{700, 950, 1250, 3000, 3300, 1250}, {800, 1050, 1350, 3400, 3650, 1450}, {1000, 1250, 1550, 3450, 3700, 1750}, {1200, 1450, 1750, 3450, 3700, 2050}}, ABROAD[4] = {1500, 2100, 3300, 3300}; // (ABROAD: the last of them at a place that is no city, src/squares.js)
}
// a World's squares begun, by the place's own index (placeExtra.h SquaresIndex). who, q: sqNew's. 0: the place has none
EX(sqPlace) Going* sqPlace(const nature::PlaceData* P, int tier, int who, game::queue::JobQueue* q) {
  const nature::SquaresIndex& I = P->more->squares; if (!I.on || !I.n) return 0; bool signs = false, parts = false; int sea = squares::LOW_SEA, nNames = 0; game::Row<u8> names = {}, off = {}, id = {}, lib = {}; AtHome h; ::Json J(I.text, I.len);
  const auto list = [&](game::Row<u8>& o, int* n) { if (J.null()) return; J.arr([&] { const ::Json::Str s = J.str(); for (u32 i = 0; i < s.n; i++) o.push(s.p[i]); o.push('\n'); if (n) ++*n; }); o.push(0); };
  J.obj([&](::Json::Str k) { if (k.is("water")) sea = J.yes() ? squares::HAS_WATER : squares::LOW_SEA; else if (k.is("signs")) signs = J.num() > 0; else if (k.is("id") || k.is("lib")) { game::Row<u8>& o = k.is("id") ? id : lib; if (J.at() != '"') { J.skip(); return; } const ::Json::Str s = J.str(); for (u32 i = 0; i < s.n; i++) o.push(s.p[i]); } else if (k.is("names")) list(names, &nNames); else if (k.is("off")) list(off, 0); else if (k.is("p")) { if (!J.null()) J.arr([&] { J.num(); parts = true; }); } else J.skip(); });
  const int n = I.na * I.nc; u8* is = (u8*)halloc((u32)n + 1); for (int k = 0; k < n; k++) is[k] = I.is[k] ? (u8)(I.is[k] | (signs ? 8 : 0) | (I.bed ? 16 : 0)) : 0; squareIndex(I.a0, I.c0, I.na, I.nc, is); hfree(is); const double* r = squares::REACHES[tier]; squareReach(r[0], r[1], r[2], r[3], r[4], I.bed ? squares::ABROAD[tier] : r[5]);
  if (!parts) { hfree(names.p); hfree(off.p); names.p = off.p = 0; } game::Row<u8> at = {}; const auto line = [&](const char* t) { while (*t) at.push((u8)*t++); };
  line("assets/real/"); line(P->id); line("/"); line(I.dir); const game::Row<u8>* const two[2] = {&id, &lib}; for (const game::Row<u8>* r : two) { at.push('\n'); for (int k = 0; k < r->n; k++) at.push(r->p[k]); } at.push(0); hfree(id.p); hfree(lib.p); return sqNew(who, q, I.bed ? (int)squares::BED : sea, nNames, (const char*)names.p, (const char*)off.p, (char*)at.p);
}
