// What grows at a World's place, made with its build (place.h): the plants of the place (the stored models' file, opened once: PlantFile), the trees round the camera and the grass for the quality
// (grove.h, flora.h), what each cell reads of the place (woods.h: the species, the towns, the mapped forests, the road points, where nothing grows), a city's street trees and the far canopy once their files
// are in (lateAsk). src/flora.js holds it for the page; its drawing takes it as it is (vgGreens: setup.h greens).
//   assets/models/plants.bin.gz  (tools/models/bake.mjs) in pieces: 'SKP2', u32 header length, JSON { plants: { place: [{ at: its group in GROUPS, v: which of it, age, H, R, sway, rock, small, hit, forms: { plain, lean, 1, 2, 3, mid, twigs } }] },
//                                cover: { grass, flower, scrub, fern, lawnNear, meadowNear }, arrays: [byte offset, numbers, kind, bytes] }; a form (Shoot): { n: corners, tris, idx, pos, uv, nor, col, wind: arrays by number, wide, box, ball }. Arrays as unpack.h has them
#pragma once
#include "placeStand.h"
#include "placeSoil.h"
#include "unpack.h"
namespace woods {
// n more rectangles where nothing grows (Set.none), after those there are
static void bare(const double* r, int n) { const int m = WDS.nKeep * 4 + WDS.nTown * 3 + WDS.nNone * 8; double* k = (double*)halloc((m + n * 8) * 8 + 8); if (m) memcpy(k, WDS.keep, m * 8); memcpy(k + m, r, n * 64); hfree((void*)WDS.keep); WDS.keep = k; WDS.town = k + WDS.nKeep * 4; WDS.none = WDS.town + WDS.nTown * 3; WDS.nNone += n; }
}
namespace game {
// ---- a file asked for once a World stands, by whoever is to have it: which file it is and the number of what asked (Growth), under every load's own numbers (placeFiles.h ldFile hands it back here)
enum { LATE_PLANTS, LATE_STREETS, LATE_CANOPY, LATE_SIGNS, LATE_YARDS, LATE_KINDS, LATE_MOST = 800 };
#ifdef __wasm__
IMPORT(lateAsk) void lateAsk(u32 id, const char* path);
#else
static void lateAsk(u32 id, const char* path) { nature::fileAsk(id, path, 0); }
#endif
// a file f of a place's
static void lateOf(u32 id, const nature::PlaceData& P, const char* f) { char p[64]; int i = 0; const char* const part[4] = {"assets/real/", P.id, "/", f}; for (const char* s : part) while (*s && i < 63) p[i++] = *s++; p[i] = 0; lateAsk(id, p); }
static bool lateSigns(i32 id, int state, u8* b, u32 n); // (a city's: placeSkyline.h)

namespace plants {
enum { IDX, POS, UV, NOR, COL, WIND, ARRAYS, PLAIN = 0, LEAN = 1, HALFWAY = 5, TWIGGY = 6 };
struct Shoot { i32 n, tris, a[ARRAYS]; bool wide, on; double box[6], ball[4]; }; // (its ball: middle, radius)
struct Plant { char place[16]; i32 at, v; double H, R, sway; char age; bool rock, small, hit; Shoot form[7]; }; // (its forms: the plain one, a leaner one for far off, what stands by the camera at Medium, High, Ultra, then the middle one, on past the plain; last, for right by the camera, every twig a shape)
struct Arr { u32 at; i32 n, kind, len; };
struct PlantFile {
  Packed f; u32 base = 0; bool on = false, failed = false; Row<Plant> P = {}; Row<Arr> A = {}; Shoot cover[6] = {}; const char* why = "assets/models/plants.bin.gz is not here yet"; // (cover: short grass, long grass, scrub, fern; then both grasses as shapes, near by)
  static bool truth(::Json& J) { const char c = J.at(); return c == 't' || c == 'f' ? J.yes() : J.num() != 0; }
  static void formOf(::Json& J, Shoot& o) {
    static const char* const N[ARRAYS] = {"idx", "pos", "uv", "nor", "col", "wind"}; o = {}; o.on = true;
    J.obj([&](::Json::Str k) { for (int q = 0; q < ARRAYS; q++) if (k.is(N[q])) { o.a[q] = (i32)J.num(); return; } if (k.is("n")) o.n = (i32)J.num(); else if (k.is("tris")) o.tris = (i32)J.num(); else if (k.is("wide")) o.wide = truth(J); else if (k.is("box")) some(J, o.box, 6); else if (k.is("ball")) some(J, o.ball, 4); else J.skip(); });
  }
  bool whole(const Shoot& o) const { if (!o.on) return true; if (o.n < 1 || o.tris < 1) return false; const i32 z[ARRAYS] = {o.tris * 3, o.n * 3, o.n * 2, o.n * 4, o.n * 4, o.n * 4}, kind[ARRAYS] = {1, 0, o.wide ? 0 : 1, 4, 1, 5}; for (int q = 0; q < ARRAYS; q++) if (o.a[q] < 0 || o.a[q] >= A.n || A.p[o.a[q]].n != z[q] || A.p[o.a[q]].kind != kind[q]) return false; return true; }
  bool no(const char* s) { why = s; f.free(); P.n = A.n = 0; return on = false; }
  // z: the file (from fileRoom), ours from here on
  bool open(u8* z, u32 m) {
    AtHome h; if (on) { hfree(z); return true; } P.n = A.n = 0; if (!f.open(z, m, false) || f.size < 8 || !f.need(0, 8)) return no("assets/models/plants.bin.gz: cut short"); const u8* t = f.out; if (t[0] != 'S' || t[1] != 'K' || t[2] != 'P' || t[3] != '2') return no("assets/models/plants.bin.gz: not a file of models (tools/models/bake.mjs)");
    const u32 len = Packed::word(f.out + 4); base = 8 + len; if (len > f.size - 8 || !f.need(0, base)) return no("assets/models/plants.bin.gz: cut short"); int grows = 0;
    ::Json J(f.out + 8, len); J.obj([&](::Json::Str k) {
      if (k.is("arrays")) J.arr([&] { double v[4] = {0, 0, 0, 0}; some(J, v, 4); A.push({(u32)v[0], (i32)v[1], (i32)v[2], (i32)v[3]}); });
      else if (k.is("cover")) J.obj([&](::Json::Str g) { const int q = g.is("grass") ? 0 : g.is("flower") ? 1 : g.is("scrub") ? 2 : g.is("fern") ? 3 : g.is("lawnNear") ? 4 : g.is("meadowNear") ? 5 : -1; if (q < 0) J.skip(); else { formOf(J, cover[q]); grows |= 1 << q; } });
      else if (k.is("plants")) J.obj([&](::Json::Str place) { J.arr([&] {
        Plant p; memset((void*)&p, 0, sizeof p); p.age = 'm'; for (u32 i = 0; i < place.n && i < 15; i++) p.place[i] = (char)place.p[i];
        J.obj([&](::Json::Str a) {
          if (a.is("at")) p.at = (i32)J.num(); else if (a.is("v")) p.v = (i32)J.num(); else if (a.is("H")) p.H = J.num(); else if (a.is("R")) p.R = J.num(); else if (a.is("sway")) p.sway = J.num(); else if (a.is("rock")) p.rock = truth(J); else if (a.is("small")) p.small = truth(J); else if (a.is("hit")) p.hit = truth(J);
          else if (a.is("age") && J.at() == '"') { const ::Json::Str s = J.str(); if (s.n) p.age = (char)s.p[0]; }
          else if (a.is("forms")) J.obj([&](::Json::Str g) { const int q = g.is("plain") ? PLAIN : g.is("lean") ? LEAN : g.is("1") ? 2 : g.is("2") ? 3 : g.is("3") ? 4 : g.is("mid") ? HALFWAY : g.is("twigs") ? TWIGGY : -1; if (q < 0) J.skip(); else formOf(J, p.form[q]); }); else J.skip(); });
        P.push(p); }); });
      else J.skip(); });
    bool ok = J.done() && grows == 63 && P.n; for (int k = 0; k < A.n && ok; k++) ok = A.p[k].len >= 0 && A.p[k].n >= 0 && A.p[k].kind >= 0 && A.p[k].kind <= 5 && (u64)base + A.p[k].at + (u32)A.p[k].len <= f.size; for (int k = 0; k < P.n && ok; k++) { ok = P.p[k].form[PLAIN].on; for (const Shoot& o : P.p[k].form) ok = ok && whole(o); } for (const Shoot& o : cover) ok = ok && whole(o);
    if (!ok) return no("assets/models/plants.bin.gz: its header is broken (tools/models/bake.mjs)"); why = ""; return on = true;
  }
  // array k put together, in the arena; 0: the file is broken there
  const void* array(i32 k) { const Arr& a = A.p[k]; { AtHome h; if (!f.need(base + a.at, base + a.at + a.len)) return 0; } void* o = anew<double>(a.n * packed::WIDTH[a.kind] / 8 + 1); return packed::unpack(f.out + base + a.at, a.len, a.n, a.kind, o) ? o : 0; }
  // a form as its drawing takes it (setup.h PlantForm), its arrays in the arena
  bool lie(const Shoot& o, PlantForm& g) { const void* p[ARRAYS]; for (int q = 0; q < ARRAYS; q++) if (!(p[q] = array(o.a[q]))) return false; const auto v = [](const void* a) { return (double)(uptr)a; }; g = {(double)o.n, o.tris * 3.0, v(p[POS]), v(p[UV]), v(p[NOR]), v(p[COL]), v(p[WIND]), v(p[IDX]), o.wide ? 1.0 : 0.0, {}}; memcpy(g.box, o.box, 48); return true; }
  static bool same(const char* a, const char* b) { while (*a && *a == *b) { a++; b++; } return *a == *b; }
  const Plant* find(const char* place, int at, int v) const { for (int k = 0; k < P.n; k++) if (P.p[k].at == at && P.p[k].v == v && same(P.p[k].place, place)) return P.p + k; return 0; }
};
static PlantFile& file() { static PlantFile F; return F; }

// The plants of a biome, in the order woods.h has where each grows (NGROW) and src/floraBiome.js, which the models are made by, has what each looks like: how many variants; DENSE to UNDER: woods.h's (only in dense cells, a stone, turned along
// the forest's edge, under other trees); STREET: a city's street trees are of these; from which quality on; what it is called by who asks for one of a kind (NAMES)
enum { DENSE = 1, ROCK = 2, ALIGN = 4, UNDER = 8, STREET = 16 }; enum { NO_KIND, CONIFER, BROADLEAF, PALM, SHRUB, NAMES };
struct Group { u8 n, how, from, kind; };
static constexpr Group GROUPS[5][12] = {
  {{3, STREET, 0, BROADLEAF}, {2, STREET}, {2, STREET}, {2, STREET}, {2, STREET}, {2, STREET}, {2, UNDER, 0, SHRUB}, {1, UNDER}, {2, UNDER | ALIGN}, {2, DENSE | UNDER, 1}},
  {{3, 0, 0, CONIFER}, {2}, {2}, {2}, {2}, {3, 0, 0, BROADLEAF}, {2}, {2, UNDER, 0, SHRUB}, {2, UNDER}, {1, DENSE}, {1}, {3, ROCK}},
  {{5, 0, 0, PALM}, {2, 0, 0, BROADLEAF}, {2}, {2}, {2}, {2, UNDER, 0, SHRUB}, {1, UNDER}, {2, ROCK}},
  {{3, 0, 0, CONIFER}, {3}, {2}, {2}, {2, UNDER, 0, SHRUB}, {2, UNDER}, {1}, {4, ROCK}},
  {{3}, {3, 0, 0, CONIFER}, {2}, {2, UNDER, 0, SHRUB}, {1}, {3, 0, 0, BROADLEAF}, {4, ROCK}}};
static int biomeOf(const char* place, const nature::Spot& S) { static const char* const B[4] = {"city", "alpine", "islands", "rim"}; if (S.city) return 0; for (int k = 1; k < 4; k++) if (PlantFile::same(S.flora.there ? S.flora.biome : place, B[k])) return k; return 4; }

// what grows at a place for a quality: each group there is, its variants one after another
struct Growing {
  struct Of { i32 at, first, n; const Group* is; } g[12]; const Plant* P[48]; i32 nG, n, biome, tier;
  bool of(const char* place, const nature::Spot& S, int q) {
    nG = n = 0; tier = q; biome = biomeOf(place, S); for (int at = 0; at < woods::NGROW[biome]; at++) { const Group& G = GROUPS[biome][at]; if (G.from > q) continue; g[nG++] = {at, n, G.n, &G}; for (int v = 0; v < G.n; v++) if (!(P[n++] = file().find(place, at, v))) return false; } return true; }
  const Shoot& near(int k) const { const Plant& p = *P[k]; return tier && !p.rock && p.form[1 + tier].on ? p.form[1 + tier] : p.form[PLAIN]; }
  const Shoot& far(int k) const { const Plant& p = *P[k]; return tier && p.form[LEAN].on ? p.form[LEAN] : p.form[PLAIN]; }
  const Of* kind(int k) const { for (int q = 0; q < nG; q++) if (g[q].is->kind == k) return g + q; return 0; }
};
}

// ---- a World's: the session's (AtHome), as its cells are drawn by what outlives a place
struct Growth {
  static constexpr struct Look { i32 oct, cs, atlas; } LOOKS_[4] = {{4, 64, 1024}, {6, 64, 1024}, {8, 80, 2048}, {8, 112, 2048}}; // (the trees' pictures: views an axis, pixels a view; the leaves' photograph's side)
  static constexpr double CANOPY_R = 2700; // (m: Low's trees give way to the far canopy here, just past the dense ring; the others' where their trees end)
  plants::Growing of; flora::Flora* F; grove::Grove* G; grove::Lawn* L; canopy::Canopy* far; i32 id, gx, gy; double band, from; bool desert, taken; OnePlace* at; // (id: LATE's; far: the canopy, from: how far off it begins, taken: the page has it, and ends it; at: whose place)
  double canopyTree[5], gain;
};
static Row<Growth*>& growths() { static Row<Growth*> L; return L; }

// a World's at a quality; 0: a plant is missing (why)
static Growth* growthNew(const Making& M, int tier, const char*& why) {
  using namespace plants; AtHome h; Growth* o = (Growth*)halloc(sizeof(Growth)); memset((void*)o, 0, sizeof *o); const nature::Spot& S = M.data->spot; const flora::Tier& T = flora::TIERS[tier]; o->desert = S.desert; o->at = thePlace;
  if (!file().on) { why = file().why; hfree(o); return 0; } if (!o->of.of(M.data->id, S, tier)) { why = "assets/models/plants.bin.gz has not all of the place's plants (tools/models/bake.mjs)"; hfree(o); return 0; }
  const Growing& W = o->of; grove::Look look[48]; double size[48 * 3]; for (int k = 0; k < W.n; k++) { const Plant& p = *W.P[k]; const Shoot& f = W.near(k); look[k] = {(float)p.R, (float)p.H, (float)(f.ball[3] * 1.02), (float)f.ball[1], p.hit, p.small || p.rock}; size[k * 3] = p.R; size[k * 3 + 1] = p.H; size[k * 3 + 2] = p.rock; }
  int side = 64; while (side < 2 * (T.far + canopy::RISE + grove::AHEAD_M) * 1.05 / woods::CELL + 4) side *= 2; const i32 gn[4] = {side, W.n, (i32)T.models, (i32)jround(M.size / 4 / woods::CELL)}; o->G = grove::grNew(gn, look, T.lo, T.near); o->G->mid = T.mid; /* (a quarter of the core: an outer tile's side) */
  if (T.grass) { static const i32 PAGE[3] = {128, 32, 32}; i32 subs[3]; for (int k = 0; k < 3; k++) subs[k] = (i32)lo(fl(32767.0 / PAGE[k]), tier == 1 ? 255 : 1023); o->L = grove::lwNew(PAGE, subs); }
  // a street's trees by age: young, grown, old; at a place without such, any broadleaf
  i32 n[7 + 48] = {tier, W.n, 0}, by[3][48], c[3] = {0, 0, 0}; for (int q = 0; q < W.nG; q++) if (W.g[q].is->how & STREET) for (int k = W.g[q].first; k < W.g[q].first + W.g[q].n; k++) { const char a = W.P[k]->age; const int e = a == 'o' ? 2 : a == 'y' ? 0 : 1; by[e][c[e]++] = k; }
  n[6] = c[1] > 0; if (!c[1]) { c[0] = c[2] = 0; if (const Growing::Of* b = W.kind(BROADLEAF)) for (int k = 0; k < b->n; k++) by[1][c[1]++] = b->first + k; }
  const nature::SquaresIndex& Q = M.data->more->squares; if (M.squared && Q.on) for (int k = 0; k < Q.na * Q.nc && !n[2]; k++) n[2] = Q.is[k] >> 2 & 1; int m = 7; for (int e = 0; e < 3; e++) { n[3 + e] = c[e]; for (int k = 0; k < c[e]; k++) n[m++] = by[e][k]; }
  o->F = gnNew(o->G, o->L, n, size, M.wl); const Growth::Look& P = Growth::LOOKS_[tier]; o->gx = (i32)__builtin_ceil(sq(W.n)); o->gy = (W.n + o->gx - 1) / o->gx; o->band = lo(40, T.lo * 0.15); (void)P; o->from = tier ? T.far : Growth::CANOPY_R; o->gain = S.satGain;
  ::Json J(nature::LOOKS); J.obj([&](::Json::Str at) { if (!at.is(M.data->id)) { J.skip(); return; } J.obj([&](::Json::Str w) { if (!w.is("canopy")) { J.skip(); return; } J.obj([&](::Json::Str k) { if (k.is("tree")) lightOf(J, o->canopyTree); else if (k.is("mix")) o->canopyTree[3] = J.num(); else if (k.is("steep")) o->canopyTree[4] = J.num(); else J.skip(); }); }); });
  static i32 count = 0; count = count % (LATE_MOST - 1) + 1; o->id = count; growths().push(o); return o;
}
// what comes late asked for: the far canopy; a city's street trees, and those of its yards and the towns round it
static void growthAsks(const Growth& g, const Making& M) { lateOf((u32)g.id * LATE_KINDS + LATE_CANOPY, *M.data, "canopy.bin.gz"); if ((M.of & Making::OF_CITY) && g.F->kinds[1].n) for (int k = 0; k < 2; k++) lateOf((u32)g.id * LATE_KINDS + (k ? LATE_YARDS : LATE_STREETS), *M.data, k ? "yards.bin.gz" : "trees.bin.gz"); }
static void growthEnd(Growth* g) { AtHome h; for (int k = 0; k < growths().n; k++) if (growths().p[k] == g) { growths().cut(k); break; } if (g->far && !g->taken) canopy::cnFree(g->far); g->F->end(); if (g->L) grove::lwFree(g->L); grove::grFree(g->G); hfree(g); }

// the far canopy's file, unpacked (b: n bytes): 'SKN1', u32 header length, JSON { x0, z0, res: the levels' cells, block: cells a side, nb: top blocks a side, blocks: [level, i, j, where] }, then the blocks (tools/realworld/canopy.py); 0: not such a file
static canopy::Canopy* canopyOf(const u8* b, u32 n, double start, double gain, const double* tree) {
  if (n < 8 || b[0] != 'S' || b[1] != 'K' || b[2] != 'N' || b[3] != '1') return 0; const u32 len = Packed::word(b + 4); if (len > n - 8) return 0; double d[12] = {0, 0, 0, 0, 0, start, gain, tree[0], tree[1], tree[2], tree[3], tree[4]}; i32 m[4] = {0, 0, 0, 0}; Row<i32> L = {}; const u8* body = b + 8 + len; const i64 bytes = n - 8 - len;
  ::Json J(b + 8, len); J.obj([&](::Json::Str k) { if (k.is("x0")) d[0] = J.num(); else if (k.is("z0")) d[1] = J.num(); else if (k.is("res")) m[3] = some(J, d + 2, 3); else if (k.is("block")) m[1] = (i32)J.num(); else if (k.is("nb")) m[2] = (i32)J.num(); else if (k.is("blocks")) J.arr([&] { double v[4] = {0, 0, 0, 0}; some(J, v, 4); for (double x : v) L.push((i32)x); }); else J.skip(); });
  m[0] = L.n / 4; bool ok = J.done() && m[3] >= 1 && m[3] <= 3 && m[1] > 0 && m[1] < 256 && m[0]; const i64 V = m[1] + 1, most = (i64)m[1] * m[1] + V * V * 5 + 2; for (int k = 0; k < m[0] && ok; k++) ok = L.p[k * 4] >= 0 && L.p[k * 4] < m[3] && L.p[k * 4 + 3] >= 0 && L.p[k * 4 + 3] + most - 2 <= bytes;
  canopy::Canopy* c = ok ? canopy::cnNew(d, m, L.p, body, (int)bytes) : 0; hfree(L.p); return c;
}
// a late file here (id: what was asked for; state: placeFiles.h ldFile's: 0 it came): b is ours. false: it is not such a file
static bool folkFile(int k, int state, u8* b, u32 n); // (what goes about: abroad.h)
static bool lateFile(u32 id, int state, u8* b, u32 n) {
  AtHome h; const int kind = id % LATE_KINDS; if (kind == LATE_PLANTS) { if (id) return folkFile((int)(id / LATE_KINDS) - 1, state, b, n); auto& F = plants::file(); if (state) { hfree(b); if (!F.on) { F.why = "assets/models/plants.bin.gz could not be fetched"; F.failed = true; } return true; } F.failed = !F.open(b, n); return !F.failed; } if (kind == LATE_SIGNS) return lateSigns((i32)(id / LATE_KINDS), state, b, n); Growth* g = 0; for (int k = 0; k < growths().n; k++) if (growths().p[k]->id == (i32)(id / LATE_KINDS)) g = growths().p[k]; if (!g || state || (g->far && kind == LATE_CANOPY)) { hfree(b); return true; }
  Packed f; if (!f.open(b, n, false) || !f.all()) { f.free(); return false; } bool ok; if (kind == LATE_STREETS || kind == LATE_YARDS) { const u32 m = f.size; u8* t = f.taken(); OnePlace* const was = thePlace; thePlace = g->at; /* (which squares have trees of their own) */ ok = g->F->survey(t, m, kind == LATE_YARDS); thePlace = was; } else { g->far = canopyOf(f.out, f.size, g->from, g->gain, g->canopyTree); ok = g->far != 0; f.free(); } return ok;
}

// those of a cell's trees (D: n of them, flora.h take) that would stand in a house of the map's, or grow through its wall: scale 0. size: a variant's crown, 0 a stone. -> how many. (A city's are kept to its parks and streets)
// trees in a lake above the place's water level (that the planting knows: woods.h wl): told by the lakes' outlines (#1090)
static int flora::lakeRoom(float* D, int n) {
  if (!thePlace->making || WDS.parks || !n) return 0; const nature::PlaceData* P = theMaking().data; if (!P) return 0; const nature::Lines& L = P->lakes; double b[4] = {1e9, 1e9, -1e9, -1e9}; int out = 0;
  for (int q = 0; q < n; q++) { const float* o = D + q * woods::STRIDE; b[0] = lo(b[0], o[0]); b[1] = lo(b[1], o[2]); b[2] = hi(b[2], o[0]); b[3] = hi(b[3], o[2]); }
  for (int l = 0, i = 0; l < L.end.n; i = L.end.p[l++]) {
    const double *p = L.d.p + i + 1, *e = L.d.p + L.end.p[l]; double c[4] = {1e9, 1e9, -1e9, -1e9}; for (const double* v = p; v + 1 < e; v += 2) { c[0] = lo(c[0], v[0]); c[1] = lo(c[1], v[1]); c[2] = hi(c[2], v[0]); c[3] = hi(c[3], v[1]); } if (c[0] > b[2] || c[2] < b[0] || c[1] > b[3] || c[3] < b[1]) continue;
    for (int q = 0; q < n; q++) { float* o = D + q * woods::STRIDE; if (o[3] == 0) continue; bool in = false; for (const double *v = p, *w = e - 2; v + 1 < e; w = v, v += 2) if ((v[1] > o[2]) != (w[1] > o[2]) && o[0] < (w[0] - v[0]) * (o[2] - v[1]) / (w[1] - v[1]) + v[0]) in = !in; if (in) { o[3] = 0; out++; } }
  }
  return out;
}
static int flora::houseRoom(float* D, int n, const float* size) {
  if (!thePlace->making || WDS.parks) return 0; nature::PlaceData* P = theMaking().data; if (!P || P->houses.n() < 1) return 0; if (!P->houses.near.n) { nature::InLand home; P->houses.sortOut(); }
  int out = 0; for (float* p = D; n--; p += woods::STRIDE) if (p[3] != 0 && P->houses.close(p[0], p[2], lo(nature::Houses::CLOSE - 1, 0.5 + 0.4 * size[(int)p[4] * 2] * ab((double)p[3])))) { p[3] = 0; out++; } return out;
}
// ---- what every cell reads of the place (woods.h), put in once the forests, the towns and the roads are known
void Making::wooded(const Growth& g) {
  const plants::Growing& W = g.of; const nature::Spot& S = data->spot; const flora::Tier& T = flora::TIERS[W.tier]; const auto& fl_ = S.flora; const auto r6 = [](double v) { return jround(v * 1e6) / 1e6; }; const auto high = [&](double h) { return (h - fl_.from) * fl_.k; }; const bool grass = T.grass != 0, wood = cover != 0;
  const double mul = fl_.there ? r6(high(1) - high(0)) : 1, off = fl_.there ? r6(-high(0) / mul) : 0, snow = fl_.there ? fl_.snowline : S.snowline; const auto known = [](double v) { return v == v ? v : 1e9; }; static const double STRAW[2][3] = {{0.32, 0.36, 0.14}, {0.42, 0.33, 0.17}}; const double* st = STRAW[S.desert];
  areset(); int nT; { nature::InLand home; nT = data->townsIn(half); } /* (its list is the place's) */ const int nb = WDS.nNone; double* none = anew<double>(nb * 8 + 1); if (nb) memcpy(none, WDS.none, nb * 64); /* (those there are stay) */ Vec<double> d = {}; const double v0[14] = {wl, known(snow), off, mul, fl_.there ? fl_.wl : 0, CELL, wood ? cx : 0, wood ? cz : 0, wood ? cSize : 1, grass ? T.per : 0, grass ? st[0] : 0, grass ? st[1] : 0, grass ? st[2] : 0, grass ? known(S.snowline) : 1e9}; for (double v : v0) d.push(v);
  int nOwn = 0; if (S.real) plan::each(S.real, [&](const plan::Real& R, int) { d.push(R.x0); d.push(R.x1); d.push(R.z0b); d.push(R.z1); nOwn++; }); else for (const plan::Rect& r : plan::KEEP) { d.push(r.x0); d.push(r.x1); d.push(r.z0); d.push(r.z1); } for (int k = 0; k < nT; k++) for (int q = 0; q < 3; q++) d.push(data->list.p[k * 5 + q]);
  Vec<i32> n = {}; const i32 n0[12] = {(i32)S.seed, W.biome, wood && S.city ? 1 : 0, (i32)T.base, (i32)T.cand, W.nG, S.real ? nOwn : 4, nT, wood ? nCover : 0, grass && S.desert ? 1 : 0, 0, wood && fl_.bare ? 1 : 0}; for (i32 v : n0) n.push(v); for (int q = 0; q < W.nG; q++) { n.push(W.g[q].at); n.push(W.g[q].is->how & 15); n.push(W.g[q].first); n.push(W.g[q].n); }
  woods::woodsSet(d.p, n.p); const i32 t[4] = {cells.i0, cells.j0, cells.nI, cells.nJ}; if (cells.start) { float* f = (float*)halloc(cells.n * 12 + 8); for (int k = 0; k < cells.n * 3; k++) f[k] = (float)cells.d[k]; woods::woodsTables(t, kept<i32>(cells.start, cells.nI * cells.nJ + 1), f, 0); } if (nb) woods::bare(none, nb);
}
void Making::trees() { const char* s = 0; grown = growthNew(*this, tier, s); if (!grown) { stop(s, ""); return; } wooded(*grown); growthAsks(*grown, *this); }
}
// ---- the page's side. The plants' file: whether it is one (vgWhy)
EX(vgOpen) int vgOpen(u8* z, u32 n) { return game::plants::file().open(z, n); }
EX(vgHas) int vgHas() { return game::plants::file().on; }
EX(vgWhy) const char* vgWhy() { return game::plants::file().why; }
// where its parts are: flora.h Flora, grove.h Grove, Lawn, the far canopy once it is here (its maker's from now on: the caller ends it), how far off that begins; then the pictures' views an axis, pixels a view, the photograph's side, across and down, and how many variants
EX(vgParts) const double* vgParts(game::Growth* g) { static double o[12]; const auto& P = game::Growth::LOOKS_[g->of.tier]; const double v[12] = {(double)(uptr)g->F, (double)(uptr)g->G, (double)(uptr)g->L, 0, g->from, (double)P.oct, (double)P.cs, (double)P.atlas, (double)g->gx, (double)g->gy, (double)g->of.n, g->band}; memcpy(o, v, 96); return o; }
EX(vgFar) canopy::Canopy* vgFar(game::Growth* g) { if (g->far) g->taken = true; return (canopy::Canopy*)g->far; }
// another of this World, at another quality, its cells' from here on till that is ended (tests); 0: vgWhy
EX(vgNew) game::Growth* vgNew(int tier) { const char* s = 0; game::Growth* g = game::growthNew(game::theMaking(), tier, s); if (g) game::theMaking().wooded(*g); return g; }
EX(vgEnd) void vgEnd(game::Growth* g) { using namespace game; if (thePlace == g->at && thePlace->making) { Making& M = theMaking(); if (M.grown == g) M.grown = 0; else if (M.grown) M.wooded(*M.grown); } growthEnd(g); }
// what it is drawn by (setup.h greens' numbers: where they are, in the arena); most: the widest picture the renderer takes. 0: the plants' file is broken
EX(vgGreens) const double* vgGreens(game::Growth* g, int most) {
  using namespace game; using namespace plants; const Growing& W = g->of; const auto& P = Growth::LOOKS_[W.tier]; const int across = g->gx > g->gy ? g->gx : g->gy, side = most < 8192 ? most : 8192; int cs = P.cs; while (across * P.oct * cs > side && cs > 32) cs /= 2;
  const Shoot* L[200]; int n = 0; const auto no = [&](const Shoot& f) { for (int k = 0; k < n; k++) if (L[k] == &f) return k; L[n] = &f; return n++; }; const bool detail = flora::TIERS[W.tier].near != 0; grove::Plant* p = anew<grove::Plant>(W.n);
  for (int k = 0; k < W.n; k++) { const Plant& q = *W.P[k]; const double* b = W.near(k).ball; p[k] = {(float)b[0], (float)b[1], (float)b[2], (float)(b[3] * 1.02), (float)q.sway, q.rock, !q.rock && !q.small, (u32)no(W.far(k)), detail ? (u32)no(W.near(k)) : 0, q.form[HALFWAY].on ? (u32)no(q.form[HALFWAY]) + 1 : 0, detail && q.form[TWIGGY].on ? (u32)no(q.form[TWIGGY]) + 1 : 0}; }
  Greens* o = anew<Greens>(1); const Shoot* const cover[3] = {file().cover + (g->desert ? 1 : 0), file().cover + (g->desert ? 2 : 1), file().cover + 3}; for (int k = 0; k < 3; k++) { o->grass[k] = g->L ? no(*cover[k]) : -1; if (k < 2) o->blades[k] = !g->L || (k && g->desert) ? -1 : no(file().cover[g->desert ? 5 : 4 + k]); }
  PlantForm* F = anew<PlantForm>(n); for (int k = 0; k < n; k++) if (!file().lie(*L[k], F[k])) return 0;
  const double v[13] = {(double)(uptr)g->G, (double)(uptr)g->L, (double)W.n, W.tier >= 2 ? 1.0 : 0.0, detail ? 1.0 : 0.0, (double)g->gx, (double)g->gy, (double)P.oct, (double)cs, g->band, (double)n, (double)(uptr)F, (double)(uptr)p}; memcpy((void*)o, v, sizeof v); return (const double*)o;
}
// a variant: R, H, whether it is run into, a stone, small; its group in its biome, its age (a letter), how a group's kind is called (plants::NAMES)
EX(vgPlant) const double* vgPlant(game::Growth* g, int k) { static double o[8]; const auto& W = g->of; if (k < 0 || k >= W.n) return 0; const auto& p = *W.P[k]; int q = 0; while (W.g[q].first + W.g[q].n <= k) q++; const double v[8] = {p.R, p.H, (double)p.hit, (double)p.rock, (double)p.small, (double)p.at, (double)p.age, (double)W.g[q].is->kind}; memcpy(o, v, 64); return o; }
// a tree of a kind (plants::NAMES; none here: a broadleaf, a conifer, or the first there is) at x, z; scale 0: its own
EX(vgAdd) void vgAdd(game::Growth* g, double x, double z, int kind, double scale) {
  using namespace game; const auto& W = g->of; const plants::Growing::Of* k = kind ? W.kind(kind) : 0; if (!k) k = W.kind(plants::BROADLEAF); if (!k) k = W.kind(plants::CONIFER); if (!k) k = W.g; const double r = x * 7.13 + z * 3.7, t = r - __builtin_trunc(r) + 1;
  g->F->add(x, z, scale ? scale : 0.8 + (t - __builtin_trunc(t)) * 0.4, k->first + (int)((u64)ab(fl(x * 13 + z * 7)) % (u32)k->n));
}
// nothing grows on these n rectangles either (woods.h noneAt: x, z, cos, sin, from, to along, from, to across): this World's cells made again without
EX(vgBare) void vgBare(game::Growth* g, const double* r, int n) { woods::bare(r, n); if (g) gnReset(g->F); }
// the road points a page's own World has (todayGround): n: woodsTables'
EX(vgRoads) void vgRoads(const i32* n, const i32* start, const double* d) { const int c = n[2] * n[3], m = start[c]; i32* s = (i32*)halloc(c * 4 + 4); memcpy(s, start, c * 4 + 4); float* f = (float*)halloc(m * 12 + 8); for (int k = 0; k < m * 3; k++) f[k] = (float)d[k]; hfree((void*)WDS.all.start); hfree((void*)WDS.all.d); woods::woodsTables(n, s, f, WDS.own); }
// a late file's bytes, as ldFile's; 0: not such a file
EX(ldLate) int ldLate(u32 id, int state, u8* b, u32 n) { return game::lateFile(id, state, b, n); }
// the far canopy of a file's bytes, unpacked, handed in (tests)
EX(vgCanopy) canopy::Canopy* vgCanopy(const u8* b, u32 n, double start, double gain, const double* tree) { return game::canopyOf(b, n, start, gain, tree); }
// the rectangles where nothing grows (vgBare's), how many: answer()'s first
EX(vgNone) const double* vgNone() { FL.O[0] = WDS.nNone; return WDS.none; }
// all of it for a stream worker (jobs.cpp JOB_WOODS): where, in the arena; its bytes: answer()'s first
EX(vgBlock) const u8* vgBlock() {
  using namespace game; areset(); const woods::Set& W = WDS; const mapped::Map& M = MAPD; flora::Slots V; const int nd = 14 + W.nKeep * 4 + W.nTown * 3 + W.nNone * 8, nn = 12 + W.nKind * 4; double* d = anew<double>(nd); i32* n = anew<i32>(nn);
  const double d0[14] = {W.wl, W.snow, W.hOff, W.hMul, W.hWl, W.roadC, W.cx, W.cz, W.csize, W.per, W.straw[0], W.straw[1], W.straw[2], W.gSnow}; memcpy(d, d0, 112); memcpy(d + 14, W.keep, (nd - 14) * 8); const i32 n0[12] = {(i32)W.seed, W.biome, W.sharp, W.base, W.cand, W.nKind, W.nKeep, W.nTown, W.cn, W.desert, W.nNone, W.parks}; memcpy(n, n0, 48); memcpy(n + 12, W.K, W.nKind * 16);
  double* md = anew<double>(2 + M.nRwy); md[0] = M.rwyLen; md[1] = M.rwyW; for (int k = 0; k < M.nRwy; k++) md[2 + k] = M.rwy[k]; i32* mn = anew<i32>(3); mn[0] = M.nRwy | M.real << 8; mn[1] = M.nSeg; mn[2] = M.nPlaza; static const i32 NONE_[1] = {0};
  V.add(d, nd, 8); V.add(n, nn, 4); V.add(md, 2 + M.nRwy, 8); V.add(mn, 3, 4); V.add(M.seg, M.nSeg * 8, 8); V.add(M.box, M.nPlaza * 4, 8); V.add(M.ring, M.nPlaza ? M.start[M.nPlaza] * 2 : 0, 8); V.add(M.nPlaza ? M.start : NONE_, M.nPlaza + 1, 4); V.add(M.sand, M.nPlaza, 4);
  int len; const u8* b = V.pack(len); FL.O[0] = len; return b;
}
// a place's plants at a quality (tests): how many, then 40 numbers each: R, H, sway, a stone, small, run into, its group's GROUPS how and kind, 2 to spare, then what is drawn near and what far (setup.h PlantForm); 0: not all are there
EX(vgAll) const double* vgAll(const char* place, int tier) {
  using namespace game::plants; Growing W; if (!W.of(place, nature::spotOf(place), tier)) return 0; double* o = azero<double>(1 + W.n * 40); o[0] = W.n; static_assert(sizeof(game::PlantForm) == 120);
  for (int q = 0; q < W.nG; q++) for (int k = W.g[q].first; k < W.g[q].first + W.g[q].n; k++) { double* d = o + 1 + k * 40; const Plant& p = *W.P[k]; const double v[8] = {p.R, p.H, p.sway, (double)p.rock, (double)p.small, (double)p.hit, (double)W.g[q].is->how, (double)W.g[q].is->kind}; memcpy(d, v, 64); if (!file().lie(W.near(k), *(game::PlantForm*)(d + 10)) || !file().lie(W.far(k), *(game::PlantForm*)(d + 25))) return 0; } return o;
}
