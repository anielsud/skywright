// The rest of a place's files, opened here as they are stored and kept with its data (placeData.h), for whichever World is built of it: a city's buildings, its setbacks, its landmark bridges, the
// baked layout's index, the roads, and the table of stamps that says which of them this game was built for. A file that is cut short, damaged, or was made for other data or code is refused, and
// why is said (openStored); who asked puts its name before it (placeFiles.h).
//   city.bin.gz       (tools/realworld/city.py) 'SKC1', u32 header length, JSON { tile, x0, z0, q, names, tiles: [i, j, first word, tall, low] each }, then the buildings' records, 16-bit words. In pieces: a tile's are opened when it is first wanted
//   setbacks.bin.gz   (src/layout/setbacks.js) u32 header length, JSON { key, n, cols, S, nk }, then eight columns
//   bridges.bin.gz    (src/bridges.js) 'SKBR', u32 header length, JSON, then the models' arrays
//   layout/index.json the baked layout's chunks: { v, size, mk, chunks: [{ ix, iz, file, pm, mg }], ground: [[iz, ix0, ix1]], lanes }
//   net.bin.gz        (netOpen.h) kept as it came, and opened anew for each World, which changes what it took: the first time as the place loads, so that a wrong one is known then
//   src/stamps.js     { place: { kind: stamp } } between its marks (tools/bake/stamps.mjs writes it), or that text alone
#pragma once
#include "placeExtra.h"
#include "roadside.h"
#include "glb.h"
struct Stored {
  enum { CITY, SETBACKS, BRIDGES, LAYOUT, NET, STAMPS, SQUARES, FITS, FAR, CLIFF, STATUE, SIDE, KINDS };
  SquaresIndex squares; FitsFile fits; FarFile far; CliffFile cliff; NearChunks near; Roadside side; // (placeExtra.h, roadside.h: what a start asks for besides)
  struct Tile { i32 i, j, off, tall, low; };
  struct City { Packed f; u32 at; i32 words, n, talls, buildings; double tile, x0, z0, q; Tile* t; u32 text, len; bool on; } city; // (at: where its words start; text, len: its header)
  struct Over { u8* b; u32 n, text, len; i32 recs, kept; double S; u32 col[8]; } over; // (col: where each column starts)
  struct Bridges { Packed f; u32 base, len; } bridges;
  struct Statue { game::glb::Glb g; game::glb::Node form[4]; } statue; // (her three forms, by how far off, and her flame: which mesh of its, -1 none, and where)
  struct Chunk { i32 ix, iz; u32 mg; bool file, points; Json::Str f, pm; }; // (f, pm: its file and its points', in text)
  struct Index { u8* text; u32 len; i32 v; double size; char mk[80]; bool lanes; game::Row<Chunk> chunks; } index; // (chunks: those with a file, then those that are only ground, as src/layout/format.js indexChunks has them)
  struct Roads { u8* z; u32 n; void* first; } net; // (first: opened as the place loaded, for its first World)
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

  bool overOf(const char* place, u8* z, u32 n) {
    Packed f; Over& O = over; if (!f.open(z, n) || !f.all() || f.size < 8) { f.free(); return no("damaged or cut short"); } O.n = f.size; O.b = f.taken(); const auto bad = [&](const char* s) { hfree(O.b); O.b = 0; if (s) no(s); return false; };
    O.text = 4; O.len = Packed::word(O.b); if (O.len > O.n - 4) return bad("damaged"); char key[200] = ""; double recs = -1, nk = -1; int cols = 0; O.S = -1; Json J(O.b + 4, O.len); u64 at = 4 + O.len;
    J.obj([&](Json::Str k) { if (k.is("key")) text(J.str(), key, 200); else if (k.is("n")) recs = J.num(); else if (k.is("nk")) nk = J.num(); else if (k.is("S")) O.S = J.num(); else if (k.is("cols")) J.arr([&] { const double a = J.num(); if (cols < 8 && whole(a, 1e9)) { O.col[cols] = (u32)at; at += (u32)a; } cols++; }); else J.skip(); });
    if (!J.done()) return bad("damaged"); if (!stamped(place, "setbacks", key)) return bad(0); if (cols != 8 || at != O.n || !whole(recs, 1e7) || !whole(nk, 1e8) || !(O.S >= 0) || O.col[1] - O.col[0] < recs * 2 || O.n - O.col[7] < nk * 19) return bad("damaged"); O.recs = (i32)recs; O.kept = (i32)nk; return true;
  }
  bool bridgesOf(u8* z, u32 n) { Bridges& B = bridges; if (B.f.open(z, n, false) && head(B.f, "SKBR", B.base, B.len)) { Json J(B.f.out + 8, B.len); J.skip(); if (J.done()) return true; } B.f.free(); return no("damaged or cut short"); }
  // the Statue of Liberty's scan (tools/liberty/statue.mjs)
  bool statueOf(u8* z, u32 n) {
    AtHome h; auto& G = statue.g; G.let(); G.file = z; G.bytes = n; u32 m = 0; const u8* t = G.head(m); Vec<game::glb::Node> nodes; for (auto& f : statue.form) f = {{0, 0}, {1, 1, 1}, {0, 0, 0}, -1}; bool ok = t != 0; if (ok) { Json J(t, m); J.obj([&](Json::Str k) { if (!G.table(J, k, nodes)) J.skip(); }); ok = J.done(); }
    static const char* const NAME[4] = {"lod0", "lod1", "lod2", "flame"}; for (int i = 0; ok && i < nodes.n; i++) for (int k = 0; k < 4; k++) if (nodes[i].name.is(NAME[k]) && nodes[i].mesh >= 0 && nodes[i].mesh < G.mesh.n) statue.form[k] = nodes[i];
    for (const auto& f : statue.form) ok = ok && f.mesh >= 0; if (ok) return true; G.let(); return no("not the statue's scan, or cut short");
  }
  bool indexOf(u8* b, u32 n) {
    Index& X = index; X.text = b; X.len = n; X.size = 0; X.mk[0] = 0; X.lanes = false; X.chunks.n = 0; int v = -1; game::Row<i32> g = {}; Json J(b, n);
    J.obj([&](Json::Str k) {
      if (k.is("v")) v = (int)J.num(); else if (k.is("size")) X.size = J.num(); else if (k.is("mk")) { if (!J.null()) text(J.str(), X.mk, 80); } else if (k.is("lanes")) { const char c = J.at(); if (c == 't' || c == 'f') X.lanes = J.yes(); else if (c == 'n') J.null(); else X.lanes = J.num() != 0; }
      else if (k.is("chunks")) J.arr([&] { Chunk c = {}; int in = 0; J.obj([&](Json::Str a) {
        if (a.is("ix")) c.ix = (i32)J.num(), in |= 1; else if (a.is("iz")) c.iz = (i32)J.num(), in |= 2; else if (a.is("file")) { if (!J.null()) { c.f = J.str(); c.file = c.f.n > 0; } } else if (a.is("pm")) { if (!J.null()) { c.pm = J.str(); c.points = c.pm.n > 0; } }
        else if (a.is("mg")) { if (J.null()) return; const Json::Str s = J.str(); for (u32 i = 0; i < s.n; i++) { const u8 h = s.p[i]; const int d = h >= '0' && h <= '9' ? h - '0' : h >= 'a' && h <= 'f' ? h - 87 : -1; if (d < 0 || i > 7) { J.fail(); return; } c.mg = c.mg << 4 | (u32)d; } } else J.skip(); });
        if (in != 3) J.fail(); else X.chunks.push(c); });
      else if (k.is("ground")) { if (!J.null()) J.arr([&] { int i = 0; J.arr([&] { const double a = J.num(); if (i < 3) g.push((i32)a); i++; }); if (i != 3) J.fail(); }); } else J.skip(); });
    const bool ok = J.done() && X.size > 0; for (int q = 0; ok && q + 2 < g.n; q += 3) for (i32 ix = g.p[q + 1]; ix <= g.p[q + 2] && X.chunks.n < 1000000; ix++) { Chunk c = {}; c.ix = ix; c.iz = g.p[q]; X.chunks.push(c); }
    hfree(g.p); X.v = v; if (ok) return true; hfree(X.text); X.text = 0; X.chunks.n = 0; return no("not a layout's index, or cut short");
  }
  void free();
};
// the roads (placeNet.h, past here.h: each World's are in a place of their own)
static bool roadsOf(Stored& S, const char* place, u8* z, u32 n); static void roadsEnd(void* place);
void Stored::free() { city.f.free(); hfree(city.t); hfree(over.b); bridges.f.free(); statue.g.let(); hfree(index.text); hfree(index.chunks.p); if (net.first) roadsEnd(net.first); hfree(net.z); hfree(stamps); squares.free(); fits.free(); far.free(); cliff.free(); near.free(); side.free(); }
static Stored* storedNew() { Stored* S = (Stored*)halloc(sizeof(Stored)); memset((void*)S, 0, sizeof *S); return S; }
static void storedEnd(Stored* S) { if (S) { S->free(); hfree(S); } }
// file kind k of the place: its n bytes, the place's from now on. false: refused (why, in S)
static bool openStored(PlaceData* P, int k, u8* z, u32 n) {
  Stored& S = *P->more; switch (k) { case Stored::CITY: return S.cityOf(z, n); case Stored::SETBACKS: return S.overOf(P->id, z, n); case Stored::BRIDGES: return S.bridgesOf(z, n); case Stored::STATUE: return S.statueOf(z, n); case Stored::LAYOUT: return S.indexOf(z, n); case Stored::NET: return roadsOf(S, P->id, z, n);
    case Stored::SQUARES: return S.squares.open(z, n, {S.why}); case Stored::FITS: return S.fits.open(z, n, S.squares, S.city.n, S.city.buildings, {S.why}); case Stored::CLIFF: return S.cliff.open(z, n, {S.why}); case Stored::FAR: if (!S.far.open(z, n, S.city.buildings, {S.why})) return false; if (S.stamped(P->id, "farcity", S.far.key)) return true; S.far.free(); return false;
    case Stored::SIDE: { Roadside& L = S.side; if (!L.open(z, n, {S.why})) return false; if (!S.stamped(P->id, "roadside", L.key)) { L.free(); return false; } if (!P->ways.f.size) P->ways.given(L.plazas, L.corners, L.count, L.cls, L.surf, L.cx, L.cz); return true; } }
  hfree(S.stamps); S.stamps = z; S.nStamps = n; Json J(z, n); if (J.at() == '{') return true; const char* mark = "/* stamps */"; for (u32 i = 0; i + 12 <= n; i++) { int q = 0; while (q < 12 && z[i + q] == (u8)mark[q]) q++; if (q == 12) return true; } return S.no("no table of stamps");
}

static const u16* wordsOf(Stored* S, i32 a, i32 b) { const u16* w = S->cityWords(a, b); if (!w) S->no("city.bin.gz: damaged"); return w; }
static i32 wordsEnd(const Stored* S, i32 a) { return S->cityEnd(a); }
// tile i's part of the buildings fitted to the new streets (its records: words a up to b): how long, and where; -1: it is broken, or made for others (why, in S)
static int fitOf(Stored* S, int i, i32 a, i32 b, const u8*& p) { const u16* w = wordsOf(S, a, b); if (!w) return -1; if (!S->fits.on) return 0; char t[300]; const int n = S->fits.part(i, w, (u32)(b - a) * 2, p, {t}); if (n < 0) S->put(S->put(S->put(0, S->squares.dir), "buildings.gz: "), t); return n; }
static int fitAll(const Stored* S, int i) { return S->fits.on ? S->fits.t[i].all : 0; }
// words of the far city, L: spans of them ([first, how many] each, n numbers in all), put one after another; false: broken there
static bool farWords(Stored* S, const i32* L, int n, u16* to) { InLand s; FarFile& F = S->far; for (int k = 0; k + 1 < n; k += 2) { const i32 a = L[k], m = L[k + 1]; if (!F.give(a, m, to)) { S->put(S->put(0, S->squares.on && S->squares.n && S->squares.far[0] ? S->squares.dir : ""), "farcity.bin.gz: damaged"); return false; } to += m; } return true; }

// ---- for the page
// a text of it: 0 the city's header, 1 the setbacks', 2 the bridges', 3 the layout's index, 4 the squares', 5 the far city's header. Where (0: none), and how long into o[0]
EX(poText) const u8* poText(const PlaceData* P, int q, u32* o) {
  const Stored& S = *P->more; switch (q) { case 0: *o = S.city.len; return S.city.on ? S.city.f.out + S.city.text : 0; case 1: *o = S.over.len; return S.over.b ? S.over.b + S.over.text : 0; case 2: *o = S.bridges.len; return S.bridges.f.out ? S.bridges.f.out + 8 : 0; case 4: *o = S.squares.len; return S.squares.on ? S.squares.text : 0; case 5: *o = S.far.len; return S.far.on ? S.far.f.out + 8 : 0; default: *o = S.index.len; return S.index.text; }
}
// where the city's words, the setbacks' bytes and the bridges' arrays lie, and how many (words, bytes, bytes)
EX(poAt) const uptr* poAt(const PlaceData* P) { static uptr o[6]; const Stored& S = *P->more; const uptr v[6] = {(uptr)(S.city.f.out + S.city.at), (uptr)S.city.words, (uptr)S.over.b, (uptr)S.over.n, (uptr)(S.bridges.f.out + S.bridges.base), (uptr)(S.bridges.f.size - S.bridges.base)}; memcpy(o, v, sizeof o); return o; }
// words a up to b of the city (bytes, of the bridges' arrays) in from now on; 0: the file is broken there
EX(poNeed) int poNeed(PlaceData* P, int q, u32 a, u32 b) { InLand s; Stored& S = *P->more; return q ? a <= b && b <= S.bridges.f.size - S.bridges.base && S.bridges.f.need(S.bridges.base + a, S.bridges.base + b) : S.cityWords((i32)a, (i32)b) != 0; }
EX(poEnd) int poEnd(const PlaceData* P, int a) { return P->more->cityEnd(a); }
// where its squares' folder and the cliffs' cells and heights lie; and the cliffs' numbers: x0, z0, sp, f, q, sub, how many cells (0: it has none)
EX(poDir) const char* poDir(const PlaceData* P) { return P->more->squares.dir; }
EX(poCliff) const double* poCliff(const PlaceData* P) { static double o[9]; const CliffFile& C = P->more->cliff; if (!C.on) return 0; const double v[9] = {C.x0, C.z0, C.sp, C.f, C.q, (double)C.sub, (double)C.n, (double)(uptr)C.K, (double)(uptr)C.D}; memcpy(o, v, sizeof o); return o; }
// is there what its old roads left (roadside.h)?
EX(poSide) int poSide(const PlaceData* P) { return P->more->side.on; }
// a chunk's file (its baked points) that came with the place, its taker's from now on (where, how long), 0: not in hand; and all of those let go
EX(poNear) const double* poNear(PlaceData* P, int ix, int iz, int points) { static double o[2]; NearChunks::One* c = P->more->near.find(ix, iz, points); if (!c) return 0; o[0] = (double)(uptr)c->b; o[1] = c->n; c->b = 0; return o; }
EX(poNearIn) int poNearIn(PlaceData* P, int ix, int iz) { return P->more->near.find(ix, iz, false) != 0; }
EX(poNearLet) void poNearLet(PlaceData* P) { InLand s; P->more->near.free(); }
// (the tests': n words of the far city from a on, put at `to`; 0: broken there, or there are no such)
EX(poFar) int poFar(PlaceData* P, int a, int n, u16* to) { const i32 L[2] = {a, n}; return P->more->far.on && farWords(P->more, L, 2, to); }
