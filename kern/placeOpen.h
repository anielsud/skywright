// The rest of a place's files, opened here as they are stored and kept with its data (placeData.h), for whichever World is built of it: a city's buildings, its landmark bridges,
// what is stored of its roads, and the table of stamps that says which of them this game was built for. A file that is cut short, damaged, or was made for other data or code is refused, and
// why is said (openStored); who asked puts its name before it (placeFiles.h).
//   city.bin.gz       (tools/realworld/city.py) 'SKC1', u32 header length, JSON { tile, x0, z0, q, names, tiles: [i, j, first word, tall, low] each }, then the buildings' records, 16-bit words. In pieces: a tile's are opened when it is first wanted
//   bridges.bin.gz    (src/bridges.js) 'SKBR', u32 header length, JSON, then the models' arrays
//   lots.bin.gz       (tools/bake/lots.py, lots.h) a city's car parks
//   lamps.bin.gz      (tools/bake/lamps.py, lamps.h) a city's streets as they are lit from afar
//   trains.bin.gz     (tools/bake/trains.py, trains.h) where its trains run, and when
//   track.bin.gz      (tools/bake/racetrack.py, track.h) its race circuit's surface
//   homes.bin.gz      (tools/realworld/swisshomes.py, realHomes.h) its houses as they were surveyed
//   src/stamps.js     { place: { kind: stamp } } between its marks (tools/bake/stamps.mjs writes it), or that text alone
#pragma once
#include "placeExtra.h"
#include "roadside.h"
#include "glb.h"
#include "lots.h"
#include "lamps.h"
#include "trains.h"
#include "track.h"
#include "realHomes.h"
struct Stored {
  enum { CITY, BRIDGES, STAMPS, SQUARES, FITS, FAR, STATUE, SIDE, LOTS, LAMPS, TRAINS, TRACK, HOMES };
  SquaresIndex squares; FitsFile fits; FarFile far; Roadside side; Lots lots; Lamps lamps; game::trains::Trains trains; Track track; game::RealHomes homes; // (placeExtra.h, roadside.h: what a start asks for besides)
  struct Tile { i32 i, j, off, tall, low; };
  struct City { Packed f; u32 at; i32 words, n, talls, buildings; double tile, x0, z0, q; Tile* t; u32 text, len; bool on; } city; // (at: where its words start; text, len: its header)
  struct Bridges { Packed f; u32 base, len; } bridges;
  struct Statue { game::glb::Glb g; game::glb::Node form[4]; } statue; // (her three forms, by how far off, and her flame: which mesh of its, -1 none, and where)
  u8* stamps; u32 nStamps; char why[300];

  int put(int i, const char* s) { while (*s && i < 299) why[i++] = *s++; why[i] = 0; return i; }
  bool no(const char* s) { put(0, s); return false; }
  static bool whole(double a, double most) { return a >= 0 && a <= most && a == fl(a); }
  static int text(Json::Str s, char* o, int most) { int i = 0; for (; i < most - 1 && (u32)i < s.n; i++) o[i] = (char)s.p[i]; o[i] = 0; return i; }

  // the stamp the game wants of a place's file of a kind, into o, as the files have it (the table has : for -, see there); false: it knows of none
  bool wanted(const char* place, const char* kind, char* o, int most) {
    bool got = false; u32 a = 0; const char* mark = "/* stamps */"; for (u32 i = 0; i + 12 <= nStamps && !a; i++) { int k = 0; while (k < 12 && stamps[i + k] == (u8)mark[k]) k++; if (k == 12) a = i + 12; }
    Json J(stamps + a, nStamps - a); J.obj([&](Json::Str p) { if (!p.is(place)) { J.skip(); return; } J.obj([&](Json::Str k) { if (k.is(kind)) { text(J.str(), o, most); got = !J.bad; for (char* c = o; *c; c++) if (*c == ':') *c = '-'; } else J.skip(); }); }); return got;
  }
  bool stamped(const char* place, const char* kind, const char* its) {
    char want[200]; const bool is = wanted(place, kind, want, 200); if (is) { int i = 0; while (want[i] && want[i] == its[i]) i++; if (want[i] == its[i]) return true; }
    int i = put(0, "made for other data or code (its stamp "); i = put(i, *its ? its : "none"); i = put(i, ", this game wants "); i = put(i, is ? want : "none: it knows of no such file"); put(i, "). Bake it again, or stamp it: tools/bake/stamps.mjs"); return false;
  }

  // a file of records: its tag, its header's length, its header; f is broken: false. Where what follows starts
  static bool head(Packed& f, const char* tag, u32& base, u32& len) { if (f.size < 8 || !f.need(0, 8)) return false; for (int i = 0; i < 4; i++) if (f.out[i] != (u8)tag[i]) return false; len = Packed::word(f.out + 4); if (len > f.size - 8 || !f.need(0, 8 + len)) return false; base = 8 + len; return true; }
  bool cityOf(u8* z, u32 n) {
    City& C = city; const auto bad = [&](const char* s) { C.f.free(); hfree(C.t); C.t = 0; return no(s); }; if (!C.f.open(z, n, false) || !head(C.f, "SKC1", C.at, C.len)) return bad("damaged or cut short"); C.text = 8;
    int got = 0; game::Row<Tile> T = {}; Json J(C.f.out + 8, C.len); J.obj([&](Json::Str k) {
      if (k.is("tile")) C.tile = J.num(), got |= 1; else if (k.is("x0")) C.x0 = J.num(), got |= 2; else if (k.is("z0")) C.z0 = J.num(), got |= 4; else if (k.is("q")) C.q = J.num(), got |= 8;
      else if (k.is("tiles")) { got |= 16; J.arr([&] { double v[5]; int i = 0; J.arr([&] { const double a = J.num(); if (i < 5) v[i] = a; i++; }); if (i < 5 || !whole(ab(v[0]), 1e5) || !whole(ab(v[1]), 1e5) || !whole(v[2], 1e9) || !whole(v[3], 1e7) || !whole(v[4], 1e7)) { J.fail(); return; } T.push({(i32)v[0], (i32)v[1], (i32)v[2], (i32)v[3], (i32)v[4]}); }); }
      else J.skip(); });
    C.t = T.p; C.n = T.n; if (!J.done() || got != 31 || !(C.tile > 0) || !(C.q > 0)) return bad("not a city's buildings");
    if (C.at & 1) { if (!C.f.all()) return bad("damaged or cut short"); memmove(C.f.out + C.at - 1, C.f.out + C.at, C.f.size - C.at); C.at--; C.f.size--; } /* (its words where words can be read) */
    C.words = (i32)((C.f.size - C.at) >> 1); C.talls = C.buildings = 0; for (int k = 0; k < C.n; k++) { if (C.t[k].off > C.words) return bad("not a city's buildings"); C.talls += C.t[k].tall; C.buildings += C.t[k].tall + C.t[k].low; } C.on = true; return true;
  }
  // words a up to b of it, in from now on; 0: broken there
  const u16* cityWords(i32 a, i32 b) { City& C = city; return a >= 0 && a <= b && b <= C.words && C.f.need(C.at + (u32)a * 2, C.at + (u32)b * 2) ? (const u16*)(C.f.out + C.at) + a : 0; }
  // where the piece word a is in ends
  i32 cityEnd(i32 a) const { const City& C = city; return (i32)lo(C.words, (C.f.endOf(C.at + (u32)a * 2) - C.at) >> 1); }

  bool bridgesOf(u8* z, u32 n) { Bridges& B = bridges; if (B.f.open(z, n, false) && head(B.f, "SKBR", B.base, B.len)) { Json J(B.f.out + 8, B.len); J.skip(); if (J.done()) return true; } B.f.free(); return no("damaged or cut short"); }
  // the Statue of Liberty's scan (tools/liberty/statue.mjs)
  bool statueOf(u8* z, u32 n) {
    AtHome h; auto& G = statue.g; G.let(); G.file = z; G.bytes = n; u32 m = 0; const u8* t = G.head(m); Vec<game::glb::Node> nodes; for (auto& f : statue.form) f = {{0, 0}, {1, 1, 1}, {0, 0, 0}, -1}; bool ok = t != 0; if (ok) { Json J(t, m); J.obj([&](Json::Str k) { if (!G.table(J, k, nodes)) J.skip(); }); ok = J.done(); }
    static const char* const NAME[4] = {"lod0", "lod1", "lod2", "flame"}; for (int i = 0; ok && i < nodes.n; i++) for (int k = 0; k < 4; k++) if (nodes[i].name.is(NAME[k]) && nodes[i].mesh >= 0 && nodes[i].mesh < G.mesh.n) statue.form[k] = nodes[i];
    for (const auto& f : statue.form) ok = ok && f.mesh >= 0; if (ok) return true; G.let(); return no("not the statue's scan, or cut short");
  }
  void free();
};
void Stored::free() { city.f.free(); hfree(city.t); bridges.f.free(); statue.g.let(); hfree(stamps); squares.free(); fits.free(); far.free(); side.free(); lots.free(); lamps.free(); trains.free(); track.free(); homes.free(); }
static Stored* storedNew() { Stored* S = (Stored*)halloc(sizeof(Stored)); memset((void*)S, 0, sizeof *S); return S; }
static void storedEnd(Stored* S) { if (S) { S->free(); hfree(S); } }
// file kind k of the place: its n bytes, the place's from now on. false: refused (why, in S)
static bool openStored(PlaceData* P, int k, u8* z, u32 n) {
  Stored& S = *P->more; switch (k) { case Stored::CITY: return S.cityOf(z, n); case Stored::BRIDGES: return S.bridgesOf(z, n); case Stored::STATUE: return S.statueOf(z, n); case Stored::LOTS: return S.lots.open(z, n) || S.no("damaged or cut short"); case Stored::LAMPS: return S.lamps.open(z, n) || S.no("damaged or cut short"); case Stored::TRAINS: return S.trains.open(z, n) || S.no("damaged or cut short"); case Stored::TRACK: return S.track.open(z, n) || S.no("damaged or cut short"); case Stored::HOMES: return S.homes.open(z, n) || S.no("damaged or cut short");
    case Stored::SQUARES: return S.squares.open(z, n, {S.why}); case Stored::FITS: return S.fits.open(z, n, S.squares, S.city.n, S.city.buildings, {S.why}); case Stored::FAR: if (!S.far.open(z, n, S.city.buildings, {S.why})) return false; if (S.stamped(P->id, "farcity", S.far.key)) return true; S.far.free(); return false;
    case Stored::SIDE: { Roadside& L = S.side; if (!L.open(z, n, {S.why})) return false; if (!S.stamped(P->id, "roadside", L.key)) { L.free(); return false; } P->plazas.given(L.plazas, L.count, L.cls, L.surf, L.cx, L.cz); return true; } }
  hfree(S.stamps); S.stamps = z; S.nStamps = n; Json J(z, n); if (J.at() == '{') return true; const char* mark = "/* stamps */"; for (u32 i = 0; i + 12 <= n; i++) { int q = 0; while (q < 12 && z[i + q] == (u8)mark[q]) q++; if (q == 12) return true; } return S.no("no table of stamps");
}

static const u16* wordsOf(Stored* S, i32 a, i32 b) { const u16* w = S->cityWords(a, b); if (!w) S->no("city.bin.gz: damaged"); return w; }
static i32 wordsEnd(const Stored* S, i32 a) { return S->cityEnd(a); }
// tile i's part of the buildings fitted to the new streets (its records: words a up to b): how long, and where; -1: it is broken, or made for others (why, in S)
static int fitOf(Stored* S, int i, i32 a, i32 b, const u8*& p) { const u16* w = wordsOf(S, a, b); if (!w) return -1; if (!S->fits.on) return 0; char t[300]; const int n = S->fits.part(i, w, (u32)(b - a) * 2, p, {t}); if (n < 0) S->put(S->put(S->put(0, S->squares.dir), "buildings.gz: "), t); return n; }
// words of the far city, L: spans of them ([first, how many] each, n numbers in all), put one after another; false: broken there
static bool farWords(Stored* S, const i32* L, int n, u16* to) { InLand s; FarFile& F = S->far; for (int k = 0; k + 1 < n; k += 2) { const i32 a = L[k], m = L[k + 1]; if (!F.give(a, m, to)) { S->put(S->put(0, S->squares.on && S->squares.n && S->squares.far[0] ? S->squares.dir : ""), "farcity.bin.gz: damaged"); return false; } to += m; } return true; }

// ---- for the page
// a text of it: 0 the city's header, 1 the bridges', 2 the squares', 3 the far city's header. Where (0: none), and how long into o[0]
EX(poText) const u8* poText(const PlaceData* P, int q, u32* o) {
  const Stored& S = *P->more; switch (q) { case 0: *o = S.city.len; return S.city.on ? S.city.f.out + S.city.text : 0; case 1: *o = S.bridges.len; return S.bridges.f.out ? S.bridges.f.out + 8 : 0; case 2: *o = S.squares.len; return S.squares.on ? S.squares.text : 0; default: *o = S.far.len; return S.far.on ? S.far.f.out + 8 : 0; }
}
// where the city's words and the bridges' arrays lie, and how many (words, bytes)
EX(poAt) const uptr* poAt(const PlaceData* P) { static uptr o[4]; const Stored& S = *P->more; const uptr v[4] = {(uptr)(S.city.f.out + S.city.at), (uptr)S.city.words, (uptr)(S.bridges.f.out + S.bridges.base), (uptr)(S.bridges.f.size - S.bridges.base)}; memcpy(o, v, sizeof o); return o; }
// words a up to b of the city (bytes, of the bridges' arrays) in from now on; 0: the file is broken there
EX(poNeed) int poNeed(PlaceData* P, int q, u32 a, u32 b) { InLand s; Stored& S = *P->more; return q ? a <= b && b <= S.bridges.f.size - S.bridges.base && S.bridges.f.need(S.bridges.base + a, S.bridges.base + b) : S.cityWords((i32)a, (i32)b) != 0; }
EX(poEnd) int poEnd(const PlaceData* P, int a) { return P->more->cityEnd(a); }
// its squares' folder; and why the file last refused was
EX(poDir) const char* poDir(const PlaceData* P) { return P->more->squares.dir; }
EX(poWhy) const char* poWhy(const PlaceData* P) { return P->more->why; }
// (the tests': n words of the far city from a on, put at `to`; 0: broken there, or there are no such)
EX(poFar) int poFar(PlaceData* P, int a, int n, u16* to) { const i32 L[2] = {a, n}; return P->more->far.on && farWords(P->more, L, 2, to); }
