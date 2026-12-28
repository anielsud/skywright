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
  const double d[9] = {size / 4, wl, size / coreK / bake, tex, tier ? 22.0 : 16.0, (double)N, half, step, data->spot.desert ? 1.0 : 0.0}; outer = nature::ouNew(); nature::ouSet(outer, land, d, h, r, m); nature::hereTiles((nature::Here*)here, outer);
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
static constexpr double REACHES[4][6] = {{700, 950, 1250, 3000, 3300, 1250}, {800, 1050, 1350, 3400, 3650, 1450}, {1000, 1250, 1550, 3450, 3700, 1750}, {1200, 1450, 1750, 3450, 3700, 2050}}, ABROAD[4] = {1500, 2100, 3300, 3300}, LIT[4] = {4000, 6000, 9000, 12000}; // (ABROAD: the last of them at a place that is no city, src/squares.js; LIT: how far what stands on its squares is had there, its street lamps, a light here and there in the dark: as far as they were on the old roads)
}
namespace squares {
// what a worker is sent to make a square of bare ground of, or to know a stored one's borders by (bare.h Recipe): the place's own natural heights over it, and what is beside it
//   rim    (the index's r) a square that is there only so that no stored one lies beside the old terrain. The place's old roads had none there: the terrain is what was seen, a coarser grid of the same heights, with another
//          shoreline here and there. It has the natural ground for STAY m from any square that isn't of the rim, so that they meet, and is the terrain's TURN m further on
//   creases (its x) which way the place's baked ground split its cells, where that matters (tools/bake/layout_cut.mjs: numbers going up, each less the one before: (j * 4096 + i) * 2 + which way)
//   the old terrain past the core map is drawn of tiles, finer or coarser as they came in: there the ground they are all made of, or a square would depend on when it was made
struct Bed {
  static const int AROUND = 2; static constexpr double SIDE = 400, STAY = 30, TURN = 100; // (AROUND: grid points past the square on each side: a normal on its border reads one step out)
  struct Split { i32 a, c, i, j; bool on; };
  const nature::PlaceData* P; Row<i32> rims, dots; Row<Split> x; // (rims: runs: c, the first a, the last; dots: those kept as their points, the same)
  int at(int a, int c) const { const nature::SquaresIndex& I = P->more->squares; return I.at(a, c) ? I.is[(c - I.c0) * I.na + a - I.a0] & 32 ? 1 : 0 : -1; } // (-1 no square there, 1 made here, 0 a stored one)
  static bool in(const Row<i32>& L, int a, int c) { for (int k = 0; k < L.n; k += 3) if (L.p[k] == c && a >= L.p[k + 1] && a <= L.p[k + 2]) return true; return false; }
  bool rim(int a, int c) const { return in(rims, a, c); }
  bool calm() const { return dots.n && !P->spot.desert; } // (bare.h normals)
  static const nature::Place* land() { return &((const nature::Here*)game::theNaturals().at)->P; } // (as this World levels it)
  static bool core(double x, double z) { const double h = GND.half; return x >= -h && z >= -h && x < h && z < h; }
  static double shore(double wl, double h) { return h < wl ? lo(h, wl - 0.5) : hi(h, wl + 0.3); } // (field.cpp)
  double today(double wl, double x, double z) const { return core(x, z) ? sampleToday(GND, x, z) : shore(wl, nature::pdRaw(land(), x, z)); }
  // in the place whose ground it is. 0: that isn't built yet
  u8* give(int a, int c, const u8* z, u32 n, u32* bytes) const {
    if (!GND.Hh) return 0; const double wl = WLD.water, X = a * SIDE, Z = c * SIDE; const auto& G = P->land.hi; const int i0 = (int)fl((X - G.x0) / G.sp) - AROUND, j0 = (int)fl((Z - G.z0) / G.sp) - AROUND, m = (int)__builtin_ceil(SIDE / G.sp) + 2 * AROUND + 1, self = at(a, c); int nx = 0;
    if (self == 1) for (int k = 0; k < x.n; k++) nx += x.p[k].a == a && x.p[k].c == c; const u32 size = bare::HEAD_R + (u32)m * m * 4 + (u32)nx * 8; u8* b; { AtHome h; b = (u8*)halloc(size + n + 8); } bare::Recipe& R = *(bare::Recipe*)b; memset(b, 0, bare::HEAD_R);
    static const i32 BY[4][2] = {{-1, 0}, {1, 0}, {0, -1}, {0, 1}}; for (int e = 0; e < 4; e++) { const int by = at(a + BY[e][0], c + BY[e][1]); if (by < 0) { R.what |= bare::OPEN << e; for (int k = 0; k < bare::TOLD; k++) { const double t = k * (SIDE / (bare::TOLD - 1)); R.side[e][k] = (float)(e < 2 ? today(wl, X + (e & 1) * SIDE, Z + t) : today(wl, X + t, Z + (e & 1) * SIDE)); } } else if (!by || self != 1) R.what |= bare::FULL << e; }
    for (int k = 0; k < 4; k++) { const int i = k & 1, j = k >> 1; if (at(a + i, c + j) < 0 || at(a + i - 1, c + j) < 0 || at(a + i, c + j - 1) < 0 || at(a + i - 1, c + j - 1) < 0) { R.what |= bare::TIP << k; R.tip[k] = (float)today(wl, X + i * SIDE, Z + j * SIDE); } }
    if (calm()) R.what |= bare::CALM; R.mark = bare::MARK_R; R.bytes = size; R.a = a; R.c = c; R.i0 = i0; R.j0 = j0; R.ni = R.nj = m; R.nx = nx; R.x0 = G.x0; R.z0 = G.z0; R.sp = G.sp;
    { const nature::Place* const L = land(); game::crew::There t(&LANDS); nature::grid(L, G.x0, G.z0, G.sp, G.sp, i0, j0, m, m, 1, wl, 0, 0, R.h); } if (rim(a, c)) turned(R, wl);
    bare::Crease* C = (bare::Crease*)(R.h + m * m); if (nx) for (int k = 0; k < x.n; k++) { const Split& s = x.p[k]; if (s.a != a || s.c != c) continue; const int i = s.i - i0, j = s.j - j0; const float* h = R.h + j * m + i; *C++ = {(u16)i, (u16)j, (float)((s.on ? (double)h[0] + h[m + 1] : (double)h[1] + h[m]) / 2)}; }
    if (n) memcpy(b + size, z, n); *bytes = size + n; return b;
  }
  void turned(bare::Recipe& R, double wl) const {
    double L[9][2]; int n = 0; for (int j = -1; j < 2; j++) for (int i = -1; i < 2; i++) if (at(R.a + i, R.c + j) >= 0 && !rim(R.a + i, R.c + j)) { L[n][0] = (R.a + i) * SIDE; L[n++][1] = (R.c + j) * SIDE; } const double x0 = R.x0 + R.i0 * R.sp, z0 = R.z0 + R.j0 * R.sp;
    for (int j = 0; j < R.nj; j++) for (int i = 0; i < R.ni; i++) {
      const double x = x0 + i * R.sp, z = z0 + j * R.sp; if (!core(x, z)) continue; double d = INF; for (int k = 0; k < n; k++) d = lo(d, hyp2(hi(0, hi(L[k][0] - x, x - L[k][0] - SIDE)), hi(0, hi(L[k][1] - z, z - L[k][1] - SIDE)))); const double t = lo(1, (d - STAY) / TURN); if (!(t > 0)) continue;
      float& h = R.h[j * R.ni + i]; const double T = sampleToday(GND, x, z); h = (float)(t < 1 ? shore(wl, h + (T - h) * t) : T);
    }
  }
  static void begin(Going* G, const nature::PlaceData* P) {
    AtHome s; Bed* B = (Bed*)halloc(sizeof(Bed)); memset((void*)B, 0, sizeof *B); B->P = P; const nature::SquaresIndex& I = P->more->squares; ::Json J(I.text, I.len); const auto& H = P->land.hi; double at = 0;
    const auto read = [&](::Json::Str k) { if (k.is("r") && J.at() == '[') J.arr([&] { B->rims.push((i32)J.num()); }); else if (k.is("g") && J.at() == '[') J.arr([&] { B->dots.push((i32)J.num()); }); else if (k.is("x") && J.at() == '[') J.arr([&] { at += J.num(); const i64 v = (i64)at; const i32 i = (i32)((v >> 1) % 4096), j = (i32)((v >> 1) / 4096); B->x.push({(i32)fl((H.x0 + (i + 0.5) * H.sp) / SIDE), (i32)fl((H.z0 + (j + 0.5) * H.sp) / SIDE), i, j, (v & 1) != 0}); }); else J.skip(); }; J.obj([&](::Json::Str k) { if (!I.bed && k.is("round") && J.at() == '{') J.obj(read); else if (I.bed) read(k); else J.skip(); });
    B->rims.n -= B->rims.n % 3; B->dots.n -= B->dots.n % 3; G->ledged = B->dots.n > 0; G->bed = {B, [](void* b, int a, int c) { return ((Bed*)b)->at(a, c) == 1 && !in(((Bed*)b)->dots, a, c); }, [](void* b, int a, int c) { return in(((Bed*)b)->dots, a, c); }, [](void* b, OnePlace* home, int a, int c, const u8* z, u32 n, u32* bytes) { game::crew::There t(home); return ((Bed*)b)->give(a, c, z, n, bytes); }, [](void* b) { Bed* B = (Bed*)b; hfree(B->rims.p); hfree(B->dots.p); hfree(B->x.p); hfree(B); }, B->calm()};
  }
};
}
// (what one of them is made of, as a worker is sent it: tests. In the World's place)
EX(sqBare) u8* sqBare(Going* G, OnePlace* home, int a, int c, const u8* z, u32 n) { static u32 bytes; return G->bed.give ? G->bed.give(G->bed.self, home, a, c, z, n, &bytes) : 0; }
// a World's squares begun, by the place's own index (placeExtra.h SquaresIndex). who, q: sqNew's. 0: the place has none
EX(sqPlace) Going* sqPlace(const nature::PlaceData* P, int tier, int who, game::queue::JobQueue* q) {
  const nature::SquaresIndex& I = P->more->squares; if (!I.on || !I.n) return 0; bool signs = false, parts = false; int sea = squares::LOW_SEA, nNames = 0; game::Row<u8> names = {}, off = {}, id = {}, lib = {}, rid = {}, rdir = {}; bool land = false; AtHome h; ::Json J(I.text, I.len);
  const auto list = [&](game::Row<u8>& o, int* n) { if (J.null()) return; J.arr([&] { const ::Json::Str s = J.str(); for (u32 i = 0; i < s.n; i++) o.push(s.p[i]); o.push('\n'); if (n) ++*n; }); o.push(0); };
  const auto word = [&](game::Row<u8>& o) { o.n = 0; if (J.at() != '"') { J.skip(); return; } const ::Json::Str s = J.str(); for (u32 i = 0; i < s.n; i++) o.push(s.p[i]); };
  J.obj([&](::Json::Str k) { if (k.is("water")) sea = J.yes() ? squares::HAS_WATER : squares::LOW_SEA; else if (k.is("signs")) signs = J.num() > 0; else if (k.is("id")) word(id); else if (k.is("lib")) { if (land) J.skip(); else word(lib); } else if (k.is("names")) { if (land) J.skip(); else list(names, &nNames); }
    else if (k.is("round") && J.at() == '{') { land = true; J.obj([&](::Json::Str k) { if (k.is("id")) word(rid); else if (k.is("dir")) word(rdir); else if (k.is("lib")) word(lib); else if (k.is("names")) { names.n = nNames = 0; list(names, &nNames); } else J.skip(); }); /* (its library and names are the city's too: whichever way round they are read) */ }
    else if (k.is("off")) list(off, 0); else if (k.is("p")) { if (!J.null()) J.arr([&] { J.num(); parts = true; }); } else J.skip(); });
  const int n = I.na * I.nc; u8* is = (u8*)halloc((u32)n + 1); for (int k = 0; k < n; k++) is[k] = I.is[k] ? (u8)(I.is[k] | (signs && !(I.is[k] & 16) ? 8 : 0) | (I.bed ? 16 : 0)) : 0; squareIndex(I.a0, I.c0, I.na, I.nc, is); hfree(is); const double* r = squares::REACHES[tier]; squareReach(r[0], r[1], r[2], r[3], r[4], I.bed ? squares::ABROAD[tier] : r[5]); if (I.bed) SQS.R.parts = squares::LIT[tier];
  if (!parts) { hfree(names.p); hfree(off.p); names.p = off.p = 0; } game::Row<u8> at = {}; const auto line = [&](const char* t) { while (*t) at.push((u8)*t++); };
  line("assets/real/"); line(P->id); line("/"); line(I.dir); const game::Row<u8>* const two[2] = {&id, &lib}; for (const game::Row<u8>* r : two) { at.push('\n'); for (int k = 0; k < r->n; k++) at.push(r->p[k]); } at.push('\n'); if (land) { line("assets/real/"); line(P->id); line("/"); for (int k = 0; k < rdir.n; k++) at.push(rdir.p[k]); at.push('\n'); for (int k = 0; k < rid.n; k++) at.push(rid.p[k]); } at.push(0); hfree(id.p); hfree(lib.p); hfree(rid.p); hfree(rdir.p); Going* G = sqNew(who, q, I.bed ? (int)squares::BED : sea, nNames, (const char*)names.p, (const char*)off.p, (char*)at.p); if (I.bed || land) squares::Bed::begin(G, P); G->fine = tier > 1 ? 2 : tier; /* (Settings > Cliff detail on Auto: src/layout/cliffData.js; sqFine says another) */ return G;
}
