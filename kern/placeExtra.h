// What else a start needs of a place's folder than its data and the files every World of it reads (placeOpen.h): where its squares are, the city's buildings as fitted to their streets, and
// the far city. Each opened here as it is stored, and refused, saying why, if it is cut short, or of another make.
//   squares.json          { v, id, water, bed, dir, n, f, t, p, lib, names, off, signs, b, far } (tools/bake/squares_index.mjs): n, f, t, p: the near and far squares, those with ways, with parts, [a, c ...]; b, far: which files of buildings
//   <dir>/buildings.gz    (tools/bake/fits.mjs) in pieces: 'SKBF', u32 header length, JSON { v, city, n: buildings, sq: the squares it is of, tiles: [bytes, 1: all its low ones are in it | 2: its tall ones, its records' hash] }, a tile's part each
//   farcity.bin.gz        (tools/bake/farcity.mjs) in pieces: 'SKF2', u32 header length, JSON { v, city: buildings, key, tile, wall, tiles, relief, ... }, then a tile's low boxes, its tall ones, a relief group, each as columns, made into 16-bit words when first wanted (farPack.h). Beside the squares: of the buildings on their streets
#pragma once
#include "farPack.h"
struct Why { char* why; int put(int i, const char* s) { while (*s && i < 299) why[i++] = *s++; why[i] = 0; return i; } int num(int i, double v) { char t[24]; int n = 0; if (v < 0) { i = put(i, "-"); v = -v; } do { t[n++] = (char)('0' + (int)(v - fl(v / 10) * 10)); v = fl(v / 10); } while (v >= 1 && n < 20); while (n && i < 299) why[i++] = t[--n]; why[i] = 0; return i; } bool no(const char* a) { put(0, a); return false; } };
static bool tagged(const u8* p, const char* t) { return p[0] == (u8)t[0] && p[1] == (u8)t[1] && p[2] == (u8)t[2] && p[3] == (u8)t[3]; }

struct SquaresIndex {
  static constexpr double SIDE = 400; static const int FORMAT = 3; static constexpr u32 MOST = 1u << 24;
  u8* text; u32 len; bool on, bed, every; i32 a0, c0, na, nc, n; u8* is; char dir[64], fits[40], far[40]; // (is: na x nc of them: 1 there is one, 2 its ways, 4 its parts, 32 it is made in the game: bare.h, 16, 64, 128 the land round a city: squares.h Slot. bed: a place that is no city: squares.h BED; every: its buildings.gz has all there are)
  //   round (a city's index): the land round it, of another kind than the city's own squares: { id, dir, n, own, t, p, m, r, x, names, lib, all }. n: its squares, near and far; own: squares of the city's whose ground is in dir instead of theirs, with what they had not of the old roads; t: those whose ways are (the city's too, where a lane goes on over the border); p: its placed parts; names, lib: the parts, the city's first, and the library of both; the rest as for a place that is no city
  bool at(i32 a, i32 c) const { const i32 i = a - a0, j = c - c0; return i >= 0 && j >= 0 && i < na && j < nc && is[j * na + i]; }
  void free() { hfree(text); hfree(is); memset((void*)this, 0, sizeof *this); }
  static bool named(Json::Str s) { if (!s.n) return false; for (u32 i = 0; i < s.n; i++) { const u8 c = s.p[i]; if (!((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_' || c == '.' || c == '~' || c == '*')) return false; } return true; }
  bool open(u8* z, u32 m, Why S) {
    free(); text = z; len = m; game::Row<i32> L[10] = {}; int ok[10] = {0, 0, 0, 1, 1, 1, 1, 1, 1, 1}, nNames = 0; bool round = false; bool names = true, off = true, hasNames = false, lib = false; double v = -1; Json J(z, m); put(dir, "squares/", 64);
    const auto end = [&](const char* a, const char* b = "", const char* c = "") { for (auto& l : L) hfree(l.p); if (a) { S.put(S.put(S.put(0, a), b), c); free(); } return !a; }; if (J.at() != '{') return end("not an index");
    const auto truth = [&] { const char c = J.at(); if (c == '"') return J.str().n > 0; if (c == 't' || c == 'f') return J.yes(); if (c == 'n') { J.null(); return false; } if (c == '{' || c == '[') { J.skip(); return true; } return J.num() != 0; };
    const auto word = [&](char* o) { const char c = J.at(); if (c == '"') { const Json::Str s = J.str(); u32 i = 0; for (; i < s.n && i < 39; i++) o[i] = (char)s.p[i]; o[i] = 0; } else J.skip(); };
    const auto list = [&](bool& good, int* k) { if (J.at() != '[') { good = false; J.skip(); return; } J.arr([&] { if (J.at() != '"') { good = false; J.skip(); } else if (!named(J.str())) good = false; if (k) ++*k; }); };
    const auto pairs = [&](int q) { if (q == 3 && J.at() == 'n') { J.null(); return; } if (J.at() != '[') { ok[q] = 0; J.skip(); return; } ok[q] = 1; L[q].n = 0; J.arr([&] { const char c = J.at(); if (c != '-' && !(c >= '0' && c <= '9')) { ok[q] = 0; J.skip(); return; } const double a = J.num(); if (a != fl(a) || !(ab(a) < 1e6)) ok[q] = 0; else L[q].push((i32)a); }); if (q == 4 || q == 9 ? L[q].n % 3 : L[q].n & 1) ok[q] = 0; };
    J.obj([&](Json::Str k) {
      const int q = k.is("n") ? 0 : k.is("f") ? 1 : k.is("t") ? 2 : k.is("p") ? 3 : k.is("m") ? 4 : -1; if (q >= 0) pairs(q);
      else if (k.is("round") && J.at() == '{') { round = true; J.obj([&](Json::Str k) { const int q = k.is("n") ? 5 : k.is("own") ? 6 : k.is("t") ? 7 : k.is("p") ? 8 : k.is("m") ? 9 : -1; if (q >= 0) pairs(q); else J.skip(); }); }
      else if (k.is("v")) { if (J.at() == '"') J.skip(); else v = J.num(); } else if (k.is("lib")) lib = truth(); else if (k.is("bed")) bed = truth(); else if (k.is("names")) { if (J.at() == 'n') J.null(); else { hasNames = true; list(names, &nNames); } } else if (k.is("off")) { if (J.at() == 'n') J.null(); else list(off, 0); }
      else if (k.is("dir")) { const Json::Str s = J.at() == '"' ? J.str() : (J.skip(), Json::Str{0, 0}); if (s.n) { u32 i = 0; for (; i < s.n && i < 63; i++) dir[i] = (char)s.p[i]; dir[i] = 0; } } else if (k.is("every")) every = truth(); else if (k.is("b")) word(fits); else if (k.is("far")) word(far); else J.skip(); });
    if (!J.done()) return end("not whole JSON"); if (v != FORMAT) { S.put(S.num(S.put(0, "format "), v), ", this game reads 3"); for (auto& l : L) hfree(l.p); free(); return false; }
    const char* const NAME[10] = {"n", "f", "t", "p", "m", "round n", "round own", "round t", "round p", "round m"}; for (int q = 0; q < 10; q++) if (!ok[q]) return end(NAME[q], " is not a list of squares");
    i32 a1 = -1000000, c1 = -1000000; a0 = c0 = 1000000; static const int Q1_[] = {0, 1, 5}; for (int q : Q1_) for (int i = 0; i + 1 < L[q].n; i += 2) { const i32 a = L[q].p[i], c = L[q].p[i + 1]; if (a < a0) a0 = a; if (a > a1) a1 = a; if (c < c0) c0 = c; if (c > c1) c1 = c; }
    static const int Q2_[] = {4, 9}; for (int e : Q2_) for (int i = 0; i < L[e].n; i += 3) { const i32 c = L[e].p[i], p = L[e].p[i + 1], q = L[e].p[i + 2]; if (q < p) return end(NAME[e], " is not a list of squares"); if (p < a0) a0 = p; if (q > a1) a1 = q; if (c < c0) c0 = c; if (c > c1) c1 = c; } // (runs: c, the first a, the last)
    n = L[0].n / 2; if (!n && !L[1].n && !L[4].n) { a0 = c0 = 0; a1 = c1 = -1; } na = a1 - a0 + 1; nc = c1 - c0 + 1; if ((u64)na * (u64)nc > MOST) return end("squares too far apart"); is = (u8*)halloc(na * nc + 1); memset(is, 0, na * nc + 1); bool same = true;
    const auto cell = [&](const i32* p) -> u8* { const i32 i = p[0] - a0, j = p[1] - c0; return i >= 0 && j >= 0 && i < na && j < nc ? is + j * na + i : 0; };
    for (int i = 0; i < L[0].n; i += 2) *cell(L[0].p + i) |= 1; for (int i = 0; i < L[1].n; i += 2) *cell(L[1].p + i) |= 128; for (int k = 0; k < na * nc; k++) { same &= !is[k] || is[k] == 129; is[k] &= 1; } if (!same) return end("near and far squares are not the same ones");
    if (round && bed) return end("land round a place that is no city"); for (int i = 0; i < L[5].n; i += 2) { u8* s = cell(L[5].p + i); if (*s) return end("a square both the city's and of the land round it"); *s = 1 | 16 | 64; n++; } for (int i = 0; i < L[6].n; i += 2) { u8* s = cell(L[6].p + i); if (!s || *s != 1) return end(NAME[6], " is not of the city's squares"); *s |= 64; }
    static const int Q3_[] = {4, 9}; for (int e : Q3_) for (int i = 0; i < L[e].n; i += 3) for (i32 a = L[e].p[i + 1]; a <= L[e].p[i + 2]; a++) { u8* s = is + (L[e].p[i] - c0) * na + a - a0; if (*s) return end("a square both stored and made"); *s = e == 4 ? 33 : 49; n++; }
    static const int Q4_[] = {2, 3, 7, 8}; for (int q : Q4_) for (int i = 0; i < L[q].n; i += 2) { u8* c = cell(L[q].p + i); if (!c || (*c & 33) != 1) { int e = S.num(S.put(S.put(0, q == 2 || q == 7 ? "ways" : "parts"), " where there is no ground ("), L[q].p[i]); S.put(S.num(S.put(e, ","), L[q].p[i + 1]), ")"); for (auto& l : L) hfree(l.p); free(); return false; } *c |= q == 2 ? 2 : q == 7 ? 2 | 128 : 4; }
    const bool parts = L[3].n > 0; if (parts && !lib) return end("parts without a library"); if ((parts && !hasNames) || !names) return end("names is not a list of parts"); if (!off) return end("off is not a list of parts"); if (parts && !nNames) return end("parts without names"); on = true; return end(0);
  }
  static void put(char* o, const char* s, int most) { int i = 0; for (; s[i] && i < most - 1; i++) o[i] = s[i]; o[i] = 0; }
};

// a hash of bytes, as the bakes write it (src/cityFits.js hashBytes)
static u32 hashBytes(const u8* p, u32 n) { u32 h = 0x811c9dc5u; const u32 w = n >> 2; for (u32 i = 0; i < w; i++) { u32 v; __builtin_memcpy(&v, p + i * 4, 4); h = (h ^ v) * 0x01000193u; h ^= h >> 15; } for (u32 i = w * 4; i < n; i++) h = (h ^ p[i]) * 0x01000193u; return h ^ n; }
static bool hex8(Json::Str s, u32& v) { v = 0; if (!s.n || s.n > 8) return false; for (u32 i = 0; i < s.n; i++) { const u8 c = s.p[i]; const int d = c >= '0' && c <= '9' ? c - '0' : c >= 'a' && c <= 'f' ? c - 87 : -1; if (d < 0) return false; v = v << 4 | (u32)d; } return true; }

// (Q: the squares; tiles, buildings: how many the city has)
struct FitsFile {
  static const int FORMAT = 4; struct Part { u32 at, bytes, hash; u8 all, ok; }; Packed f; u32 len; i32 n; Part* t; bool on;
  void free() { f.free(); hfree(t); t = 0; on = false; n = 0; }
  bool open(u8* z, u32 m, const SquaresIndex& Q, i32 tiles, i32 buildings, Why S) {
    free(); const auto bad = [&](const char* s) { if (s) S.put(0, s); free(); return false; }; if (!f.open(z, m, false) || !f.at) return bad("not a packed file of buildings"); if (f.size < 8 || !f.need(0, 8)) return bad("damaged or cut short");
    if (!tagged(f.out, "SKBF")) { char tag[8] = {(char)f.out[0], (char)f.out[1], (char)f.out[2], (char)f.out[3], ')', 0}; S.put(S.put(0, "not a file of buildings ("), tag); return bad(0); }
    len = Packed::word(f.out + 4); if (len > f.size - 8 || !f.need(0, 8 + len)) return bad("damaged or cut short"); double v = -1, count = -1; game::Row<Part> T = {}; u64 at = 8 + len; int no = 0, q = 0; bool right = true; u8* seen = (u8*)halloc(Q.na * Q.nc + 1); memset(seen, 0, Q.na * Q.nc + 1);
    Json J(f.out + 8, len); J.obj([&](Json::Str k) {
      if (k.is("v")) v = J.num(); else if (k.is("n")) count = J.num();
      else if (k.is("sq")) { i32 a = 0; int i = 0; J.arr([&] { const i32 b = (i32)J.num(); if (i++ & 1) { const i32 x = a - Q.a0, y = b - Q.c0; if (x >= 0 && y >= 0 && x < Q.na && y < Q.nc) seen[y * Q.na + x] = 1; } else a = b; }); }
      else if (k.is("tiles")) { Part p = {}; J.arr([&] { if (q == 0) { const double b = J.num(); right &= b >= 0 && b < 1e9 && b == fl(b); p.at = (u32)at; p.bytes = right ? (u32)b : 0; at += p.bytes; } else if (q == 1) p.all = (u8)J.num() & 3; else { right &= hex8(J.str(), p.hash); T.push(p); } q = (q + 1) % 3; }); }
      else J.skip(); });
    t = T.p; n = T.n; for (int k = 0; k < Q.na * Q.nc; k++) no += Q.is[k] && !(Q.is[k] & (16 | 32)) && !seen[k]; hfree(seen); if (!J.done() || q || !right) return bad("damaged or cut short");
    if (v != FORMAT) { S.put(S.num(S.put(0, "format "), v), ", this game reads 4"); return bad(0); } if (at != f.size) { S.num(S.put(S.num(0, f.size), " bytes, not "), (double)at); return bad(0); }
    if (no) { S.put(S.num(0, no), " squares it is not of: put it in place again (tools/bake/fits.mjs)"); return bad(0); }
    if (count != buildings || n != tiles) { S.num(S.put(S.num(S.put(0, "made for a city of "), count), " buildings, this one has "), buildings); return bad(0); } on = true; return true;
  }
  // tile i's part, its records being those m bytes at w: how long (0: nothing of it there; -1: made for other records, or damaged)
  int part(int i, const void* w, u32 m, const u8*& p, Why S) {
    Part& a = t[i]; if (!a.bytes) return 0; if (!a.ok) { if (hashBytes((const u8*)w, m) != a.hash) { S.put(S.num(S.put(0, "made for another city.bin (tile "), i), ")"); return -1; } if (!f.need(a.at, a.at + a.bytes)) { S.put(0, "damaged"); return -1; } a.ok = 1; } p = f.out + a.at; return (int)a.bytes;
  }
};

struct FarFile {
  static const int FORMAT = 2; static constexpr double G = 2, HQ[canopy::HZ_LV] = {3, 6, 6, 3, 6}; // (src/farCity.js FAR_CITY; the relief's cells: horizon.h)
  struct Piece { i32 at, n, of[4], kind; i16* w; }; // (words at up to at + n of the whole; kind: how many classes of boxes, or, of a relief, 0 and of: its level, tops, walls; w: once opened)
  // (tiles: 8 numbers each: its column and row, where its words start, its low boxes, its tall ones by class; reliefs: 6: level, column and row, where its words start, tops, walls)
  Packed f; u32 len; i32 words, left; double tile; game::Row<Piece> P; game::Row<u16> wall; game::Row<double> tiles, reliefs; bool on; char key[200];
  void free() { f.free(); for (int k = 0; k < P.n; k++) hfree(P.p[k].w); hfree(P.p); hfree(wall.p); hfree(tiles.p); hfree(reliefs.p); P = {}; wall = {}; tiles = reliefs = {}; words = left = 0; on = false; }
  // its pieces in turn, as its header tells of them: a tile's low boxes, its tall ones; a relief group
  bool boxes(const double* n, int classes) { Piece p = {words, 0, {}, classes, 0}; for (int k = 0; k < classes; k++) { if (!(n[k] >= 0 && n[k] < 1e7)) return false; p.of[k] = (i32)n[k]; p.n += p.of[k] * 10; } if (p.n) { P.push(p); words += p.n; } return true; }
  bool relief(const double* r) { if (!(r[0] >= 0 && r[0] < (double)canopy::HZ_LV && r[4] >= 0 && r[4] < 1e6 && r[5] >= 0 && r[5] < 1e6)) return false; const Piece p = {words, (i32)r[4] * 6 + (i32)r[5] * 7, {(i32)r[0], (i32)r[4], (i32)r[5], 0}, 0, 0}; P.push(p); words += p.n; return true; }
  static u32 size(const Piece& p) { return p.kind ? (u32)p.n / 10 * farPack::BOX : (u32)p.of[1] * farPack::TOP + (u32)p.of[2] * farPack::WALL; }
  bool open(u8* z, u32 m, i32 buildings, Why S) {
    free(); const auto bad = [&](const char* s) { if (s) S.put(0, s); free(); return false; }; const auto other = [&](double v) { S.put(S.num(S.put(0, "format "), v), ", this game reads 2"); return bad(0); };
    if (!f.open(z, m, false, true) || f.size < 8 || !f.need(0, 8)) return bad("damaged or cut short"); if (tagged(f.out, "SKF1")) return other(1); if (!tagged(f.out, "SKF2")) return bad("not a far city"); if (!f.at) return bad("not in pieces");
    len = Packed::word(f.out + 4); if (len > f.size - 8 || !f.need(0, 8 + len)) return bad("damaged or cut short"); double count = -1, v = -1; key[0] = 0; tile = 0; int right = 0; game::Row<double> T = {}, R = {}; Json J(f.out + 8, len);
    const auto rows = [&](game::Row<double>& L, int most) { J.arr([&] { int i = 0; J.arr([&] { const double a = J.num(); if (i++ < most) L.push(a); }); if (i < most) J.fail(); }); right++; };
    J.obj([&](Json::Str k) { if (k.is("v")) v = J.num(); else if (k.is("city")) count = J.num(); else if (k.is("tile")) tile = J.num(); else if (k.is("key")) { const Json::Str s = J.str(); u32 i = 0; for (; i < s.n && i < 199; i++) key[i] = (char)s.p[i]; key[i] = 0; }
      else if (k.is("wall")) { J.arr([&] { const double a = J.num(); if (!(a >= 0 && a < 65536)) J.fail(); else wall.push((u16)a); }); right++; } else if (k.is("tiles")) rows(T, 8); else if (k.is("relief")) rows(R, 6); else J.skip(); });
    bool good = J.done() && right == 3 && tile > 0; if (good && v == FORMAT) { for (int k = 0; good && k < T.n; k += 8) good = T.p[k + 2] == words && boxes(T.p + k + 3, 1) && boxes(T.p + k + 4, 4); for (int k = 0; good && k < R.n; k += 6) good = R.p[k + 3] == words && relief(R.p + k); }
    tiles = T; reliefs = R; if (J.done() && v != FORMAT) return other(v); if (!good) return bad("damaged or cut short");
    if (count != buildings) { S.num(S.put(S.num(S.put(0, "of "), count), " buildings, this city has "), buildings); return bad(0); }
    bool same = P.n == f.n - 1; for (int k = 0; same && k < P.n; k++) same = f.at[k + 2] - f.at[k + 1] == size(P.p[k]); if (!same) return bad("its pieces are not those its header tells of"); left = P.n; on = true; return true;
  }
  // piece k made into words (farPack.h), once; false: broken
  bool in(int k) {
    Piece& p = P.p[k]; if (p.w) return true; const u32 n = size(p); u8* t = (u8*)halloc(n + Packed::ROOM); i16* w = (i16*)halloc((u32)p.n * 2 + 2); bool ok = f.piece(k + 1, t);
    if (ok) ok = p.kind ? farPack::boxes(t, p.of, p.kind, wall.p, wall.n, w) : farPack::relief(t, p.of[1], p.of[2], (int)jround(G * tile / canopy::HZ_RES[p.of[0]]), (int)HQ[p.of[0]] * 4, wall.p, wall.n, w);
    hfree(t); if (!ok) { hfree(w); return false; } p.w = w; if (!--left) { hfree(f.z); f.z = 0; } return true; // (every one in: the packed file isn't needed any more)
  }
  // m words from a on, put at `to`; false: past its end, or broken there
  bool give(i32 a, i32 m, u16* to) {
    if (a < 0 || m < 0 || m > words - a) return false; if (!m) return true; int i = 0, h = P.n - 1; while (i < h) { const int q = (i + h + 1) >> 1; if (P.p[q].at <= a) i = q; else h = q - 1; }
    for (; m; i++) { if (!in(i)) return false; const Piece& p = P.p[i]; const i32 o = a - p.at, k = m < p.n - o ? m : p.n - o; memcpy(to, p.w + o, (u32)k * 2); a += k; to += k; m -= k; } return true;
  }
};
