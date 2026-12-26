// What else a start needs of a place's folder than its data and the files every World of it reads (placeOpen.h): where the new ground's squares are, the city's buildings as fitted to their streets, the far
// city, the cliffs' fine heights, and the baked layout's chunks about where the flight starts. Each opened here as it is stored, and refused, saying why, if it is cut short, or of another make.
//   squares.json          { v, id, water, dir, n, f, t, p, lib, names, off, signs, b, far } (tools/bake/squares_index.mjs): n, f, t, p: the near and far squares, those with ways, with parts, [a, c ...]; b, far: which files of buildings
//   <dir>/buildings.gz    (tools/bake/fits.mjs) in pieces: 'SKBF', u32 header length, JSON { v, city, n: buildings, sq: the squares it is of, tiles: [bytes, 1: all its low ones are in it | 2: its tall ones, its records' hash] }, a tile's part each
//   farcity.bin.gz        (tools/bake/farcity.mjs) 'SKF1', u32 header length, JSON { city: buildings, key, ... }, 16-bit words. The place's own, or beside the squares that of the buildings on their streets
//   cliff.bin.gz          (tools/realworld/cliffs.py) 'SKC1', u32 header length, JSON { v, sub, sp, x0, z0, q, n }, a cell each [ci, cj], then sub * sub 16-bit steps a cell in two planes, the low bytes, the high
#pragma once
struct Why { char* why; int put(int i, const char* s) { while (*s && i < 299) why[i++] = *s++; why[i] = 0; return i; } int num(int i, double v) { char t[24]; int n = 0; if (v < 0) { i = put(i, "-"); v = -v; } do { t[n++] = (char)('0' + (int)(v - fl(v / 10) * 10)); v = fl(v / 10); } while (v >= 1 && n < 20); while (n && i < 299) why[i++] = t[--n]; why[i] = 0; return i; } bool no(const char* a) { put(0, a); return false; } };
static bool tagged(const u8* p, const char* t) { return p[0] == (u8)t[0] && p[1] == (u8)t[1] && p[2] == (u8)t[2] && p[3] == (u8)t[3]; }

struct SquaresIndex {
  static constexpr double SIDE = 400; static const int FORMAT = 2; static constexpr u32 MOST = 1u << 24;
  u8* text; u32 len; bool on; i32 a0, c0, na, nc, n; u8* is; char dir[64], fits[40], far[40]; // (is: na x nc of them: 1 there is one, 2 its ways, 4 its parts)
  bool at(i32 a, i32 c) const { const i32 i = a - a0, j = c - c0; return i >= 0 && j >= 0 && i < na && j < nc && is[j * na + i]; }
  bool touches(double x0, double z0, double x1, double z1) const { if (!on || !n) return false; for (i32 c = (i32)fl(z0 / SIDE); c * SIDE < z1; c++) for (i32 a = (i32)fl(x0 / SIDE); a * SIDE < x1; a++) if (at(a, c)) return true; return false; }
  void free() { hfree(text); hfree(is); memset((void*)this, 0, sizeof *this); }
  static bool named(Json::Str s) { if (!s.n) return false; for (u32 i = 0; i < s.n; i++) { const u8 c = s.p[i]; if (!((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_' || c == '.' || c == '~' || c == '*')) return false; } return true; }
  bool open(u8* z, u32 m, Why S) {
    free(); text = z; len = m; game::Row<i32> L[4] = {}; int ok[4] = {0, 0, 0, 1}, nNames = 0; bool names = true, off = true, hasNames = false, lib = false; double v = -1; Json J(z, m); put(dir, "squares/", 64);
    const auto end = [&](const char* a, const char* b = "", const char* c = "") { for (auto& l : L) hfree(l.p); if (a) { S.put(S.put(S.put(0, a), b), c); free(); } return !a; }; if (J.at() != '{') return end("not an index");
    const auto truth = [&] { const char c = J.at(); if (c == '"') return J.str().n > 0; if (c == 't' || c == 'f') return J.yes(); if (c == 'n') { J.null(); return false; } if (c == '{' || c == '[') { J.skip(); return true; } return J.num() != 0; };
    const auto word = [&](char* o) { const char c = J.at(); if (c == '"') { const Json::Str s = J.str(); u32 i = 0; for (; i < s.n && i < 39; i++) o[i] = (char)s.p[i]; o[i] = 0; } else J.skip(); };
    const auto list = [&](bool& good, int* k) { if (J.at() != '[') { good = false; J.skip(); return; } J.arr([&] { if (J.at() != '"') { good = false; J.skip(); } else if (!named(J.str())) good = false; if (k) ++*k; }); };
    J.obj([&](Json::Str k) {
      const int q = k.is("n") ? 0 : k.is("f") ? 1 : k.is("t") ? 2 : k.is("p") ? 3 : -1;
      if (q >= 0) { if (q == 3 && J.at() == 'n') { J.null(); return; } if (J.at() != '[') { ok[q] = 0; J.skip(); return; } ok[q] = 1; L[q].n = 0; J.arr([&] { const char c = J.at(); if (c != '-' && !(c >= '0' && c <= '9')) { ok[q] = 0; J.skip(); return; } const double a = J.num(); if (a != fl(a) || !(ab(a) < 1e6)) ok[q] = 0; else L[q].push((i32)a); }); if (L[q].n & 1) ok[q] = 0; }
      else if (k.is("v")) { if (J.at() == '"') J.skip(); else v = J.num(); } else if (k.is("lib")) lib = truth(); else if (k.is("names")) { if (J.at() == 'n') J.null(); else { hasNames = true; list(names, &nNames); } } else if (k.is("off")) { if (J.at() == 'n') J.null(); else list(off, 0); }
      else if (k.is("dir")) { const Json::Str s = J.at() == '"' ? J.str() : (J.skip(), Json::Str{0, 0}); if (s.n) { u32 i = 0; for (; i < s.n && i < 63; i++) dir[i] = (char)s.p[i]; dir[i] = 0; } } else if (k.is("b")) word(fits); else if (k.is("far")) word(far); else J.skip(); });
    if (!J.done()) return end("not whole JSON"); if (v != FORMAT) { S.put(S.num(S.put(0, "format "), v), ", this game reads 2"); for (auto& l : L) hfree(l.p); free(); return false; }
    const char* const NAME[4] = {"n", "f", "t", "p"}; for (int q = 0; q < 4; q++) if (!ok[q]) return end(NAME[q], " is not a list of squares");
    i32 a1 = -1000000, c1 = -1000000; a0 = c0 = 1000000; for (int q = 0; q < 2; q++) for (int i = 0; i + 1 < L[q].n; i += 2) { const i32 a = L[q].p[i], c = L[q].p[i + 1]; if (a < a0) a0 = a; if (a > a1) a1 = a; if (c < c0) c0 = c; if (c > c1) c1 = c; }
    n = L[0].n / 2; if (!n && !L[1].n) { a0 = c0 = 0; a1 = c1 = -1; } na = a1 - a0 + 1; nc = c1 - c0 + 1; if ((u64)na * (u64)nc > MOST) return end("squares too far apart"); is = (u8*)halloc(na * nc + 1); memset(is, 0, na * nc + 1); bool same = true;
    const auto cell = [&](const i32* p) -> u8* { const i32 i = p[0] - a0, j = p[1] - c0; return i >= 0 && j >= 0 && i < na && j < nc ? is + j * na + i : 0; };
    for (int i = 0; i < L[0].n; i += 2) *cell(L[0].p + i) |= 1; for (int i = 0; i < L[1].n; i += 2) *cell(L[1].p + i) |= 128; for (int k = 0; k < na * nc; k++) { same &= !is[k] || is[k] == 129; is[k] &= 1; } if (!same) return end("near and far squares are not the same ones");
    for (int q = 2; q < 4; q++) for (int i = 0; i < L[q].n; i += 2) { u8* c = cell(L[q].p + i); if (!c || !(*c & 1)) { int e = S.num(S.put(S.put(0, q == 2 ? "ways" : "parts"), " where there is no ground ("), L[q].p[i]); S.put(S.num(S.put(e, ","), L[q].p[i + 1]), ")"); for (auto& l : L) hfree(l.p); free(); return false; } *c |= q == 2 ? 2 : 4; }
    const bool parts = L[3].n > 0; if (parts && !lib) return end("parts without a library"); if ((parts && !hasNames) || !names) return end("names is not a list of parts"); if (!off) return end("off is not a list of parts"); if (parts && !nNames) return end("parts without names"); on = true; return end(0);
  }
  static void put(char* o, const char* s, int most) { int i = 0; for (; s[i] && i < most - 1; i++) o[i] = s[i]; o[i] = 0; }
};

// a hash of bytes, as the bakes write it (src/layout/setbacks.js hashBytes)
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
    t = T.p; n = T.n; for (int k = 0; k < Q.na * Q.nc; k++) no += Q.is[k] && !seen[k]; hfree(seen); if (!J.done() || q || !right) return bad("damaged or cut short");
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
  Packed f; u32 base, len; i32 words; bool on; char key[200];
  void free() { f.free(); on = false; }
  bool open(u8* z, u32 m, i32 buildings, Why S) {
    free(); const auto bad = [&](const char* s) { if (s) S.put(0, s); f.free(); return false; }; if (!f.open(z, m, false) || f.size < 8 || !f.need(0, 8)) return bad("damaged or cut short"); if (!tagged(f.out, "SKF1")) return bad("not a far city"); len = Packed::word(f.out + 4); if (len > f.size - 8 || !f.need(0, 8 + len)) return bad("damaged or cut short"); base = 8 + len;
    double count = -1; key[0] = 0; Json J(f.out + 8, len); J.obj([&](Json::Str k) { if (k.is("city")) count = J.num(); else if (k.is("key")) { const Json::Str s = J.str(); u32 i = 0; for (; i < s.n && i < 199; i++) key[i] = (char)s.p[i]; key[i] = 0; } else J.skip(); }); if (!J.done()) return bad("damaged or cut short");
    if (count != buildings) { S.num(S.put(S.num(S.put(0, "of "), count), " buildings, this city has "), buildings); return bad(0); }
    if (base & 1) { if (!f.all()) return bad("damaged or cut short"); memmove(f.out + base - 1, f.out + base, f.size - base); base--; f.size--; } words = (i32)((f.size - base) >> 1); on = true; return true;
  }
};

// (K: a cell's column and row each; D: its heights, sub x sub, in steps of q; f: m between them)
struct CliffFile {
  double x0, z0, sp, f, q; i32 sub, n; i32* K; i16* D; bool on;
  void free() { hfree(K); hfree(D); memset((void*)this, 0, sizeof *this); }
  bool open(u8* z, u32 m, Why S) {
    free(); Packed P; const auto bad = [&](const char* s) { P.free(); free(); return S.no(s); }; if (!P.open(z, m) || !P.all()) return bad("damaged or cut short"); if (P.size < 8 || !tagged(P.out, "SKC1")) return bad("not a place's cliffs"); const u32 l = Packed::word(P.out + 4); if (l > P.size - 8) return bad("damaged or cut short");
    int got = 0; double a = 0, b = 0; Json J(P.out + 8, l); J.obj([&](Json::Str k) { if (k.is("sub")) a = J.num(), got |= 1; else if (k.is("sp")) sp = J.num(), got |= 2; else if (k.is("x0")) x0 = J.num(), got |= 4; else if (k.is("z0")) z0 = J.num(), got |= 8; else if (k.is("q")) q = J.num(), got |= 16; else if (k.is("n")) b = J.num(), got |= 32; else J.skip(); });
    if (!J.done() || got != 63 || !(a >= 1 && a <= 256 && a == fl(a)) || !(b >= 0 && b <= 1e6 && b == fl(b)) || !(sp > 0)) return bad("damaged or cut short"); sub = (i32)a; n = (i32)b; f = sp / sub; const u64 nv = (u64)n * sub * sub; if (8 + (u64)l + (u64)n * 8 + nv * 2 > P.size) return bad("damaged or cut short");
    const u8 *k = P.out + 8 + l, *lo8 = k + n * 8, *hi8 = lo8 + nv; K = (i32*)halloc(n * 8 + 8); memcpy(K, k, n * 8); D = (i16*)halloc((u32)nv * 2 + 8); for (u64 r = 0; r < nv; r += sub) { i32 v = 0; for (u64 i = r; i < r + sub; i++) { const i16 d = (i16)(lo8[i] | hi8[i] << 8); v = i == r ? d : v + d; D[i] = (i16)v; } } /* (each row: its first value, then steps) */
    P.free(); on = true; return true;
  }
};

// the layout's chunks about the start, and their baked fine points, as they came, opened: whoever makes the World's layout takes them (one that didn't come is asked for again when it is wanted)
struct NearChunks {
  struct One { i32 ix, iz; bool points; u8* b; u32 n; }; game::Row<One> l;
  void free() { for (int k = 0; k < l.n; k++) hfree(l.p[k].b); hfree(l.p); l = {}; }
  One* find(i32 ix, i32 iz, bool points) { for (int k = 0; k < l.n; k++) if (l.p[k].ix == ix && l.p[k].iz == iz && l.p[k].points == points && l.p[k].b) return l.p + k; return 0; }
  void came(int k, u8* z, u32 n) { Packed P; if (P.open(z, n) && P.all()) { l.p[k].n = P.size; l.p[k].b = P.taken(); } else P.free(); }
};
