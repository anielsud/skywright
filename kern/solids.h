// What's solid in a place (game/ARCHITECTURE.md "Streaming and drawing"): each building's upright box, filed under every 50 m
// square it covers. A city tile's boxes are read straight from the build's answer (kern/cityBuild.h opHead, tagged numbers,
// kern/cityOut.h), a few numbers each kept here; the rest of an entry (its own boxes, its vertices, what it's made of) stays in
// the answer, which is kept as it came until the last of its boxes has gone (Reply), and is only read when something touches the building (kern/touch.h; the page: src/solidsK.js). An irregular building's own boxes, once
// they are worked out (finer.h), are kept here too, and go with its tile. A city's is in the session's module and read by a World's too (kern/hits.h):
// only the module that made it may add to it, drop from it or free it.
#pragma once
#include "world.h"
#include "row.h"
namespace game {
struct Block { double x, z, ux, uz, hl, hw; };
static inline bool inBlock2(const Block& b, double x, double z) { const double dx = x - b.x, dz = z - b.z; return ab(dx * b.ux + dz * b.uz) < b.hl && ab(-dx * b.uz + dz * b.ux) < b.hw; }
struct Stand { double x, y, z, h, ux, uz, hl, hw, r; i32 tape, at, dk, tile, seen, mate; u8 on, odd, fixed, known, low; i32 np; Block* part; double was; u32 no; float slope; }; // (y: its foot; r: round it; tape, at: its answer and place there, -1 made on the page; dk: its building, -1 none; odd: boxes of its own, worked out when something comes near (finer.h); part: those, np of them (0: none after all), known: 1 for good, 2 as well as can be for now; no: which building it is, of all there have been; slope: how much of its height is its roof's, which goes up to a ridge (0: not known, or flat); fixed: never comes down with what it stands on; low: lower than it was built, was: how high that is; mate: the next of its tile's)
struct Solids; static void finer(Solids* S, int k); // (finer.h: building k's own boxes, as well as they can be known now)
struct Reply { double* a; u16* wide; i32 *masks, *codes, *own; i32 plain, left, name, ns, nw, nm; }; // (an answer: its numbers, how many keys each of its lists has (nw), what each of those from `plain` on says a box has (nm); the tile each of its strings names (ns): its code here, its number in the city; how many of its boxes are here; the name its vertices are known by: cityStream.h Tape)
struct Solids {
  struct Square { i32 i, j; Row<i32> k; };
  struct Of { i32 tile, first; };
  Row<Stand> s; Row<Square> q; Row<Of> tiles; Row<Reply> told; Row<i32> head, next, spare, out; i32 stamp, cur, count; u32 born; double deep; const void* homes; // (homes: the village whose houses these are, 0: a city's; squares by a hash of i, j; deep: how far below its foot a building is still hit)
  static u32 of(int i, int j) { return ((u32)i * 73856093u ^ (u32)j * 19349663u) >> 5 & 4095; }
  Square* square(int i, int j, bool make) {
    if (!head.n) { if (!make) return 0; for (int k = 0; k < 4096; k++) head.push(-1); }
    const u32 h = of(i, j); for (int k = head.p[h]; k >= 0; k = next.p[k]) if (q.p[k].i == i && q.p[k].j == j) return q.p + k; if (!make) return 0;
    q.push({i, j, {}}); next.push(head.p[h]); head.p[h] = q.n - 1; return q.p + q.n - 1;
  }
  template <class F> void squares(const Stand& b, bool make, F f) { const int i1 = (int)fl((b.x + b.r) / 50), j1 = (int)fl((b.z + b.r) / 50); for (int i = (int)fl((b.x - b.r) / 50); i <= i1; i++) for (int j = (int)fl((b.z - b.r) / 50); j <= j1; j++) if (Square* c = square(i, j, make)) f(*c); }
  int add(const double* b, double y0, double y1, int tile, int dk, bool odd, int tape, int at) { // (b: x, z, ux, uz, hl, hw)
    int k; if (spare.n) k = spare.p[--spare.n]; else { k = s.n; s.push({}); } s.p[k] = {b[0], y0, b[1], y1 - y0, b[2], b[3], b[4], b[5], hyp2(b[4], b[5]), tape, at, dk, tile, 0, -1, 1, (u8)odd, 0, 0, 0, 0, 0, 0, ++born}; count++;
    if (tile) { int e = tiles.n - 1; while (e >= 0 && tiles.p[e].tile != tile) e--; if (e < 0) { tiles.push({tile, -1}); e = tiles.n - 1; } s.p[k].mate = tiles.p[e].first; tiles.p[e].first = k; }
    squares(s.p[k], true, [&](Square& c) { c.k.push(k); }); return k;
  }
  // a tile's gone (out: which they were); 0: none's, for good
  int drop(int tile) {
    out.n = 0; for (int e = 0; e < tiles.n; e++) if (tiles.p[e].tile == tile) { for (int k = tiles.p[e].first; k >= 0; k = s.p[k].mate) { s.p[k].on = 0; out.push(k); } tiles.cut(e); break; } count -= out.n;
    for (int e = 0; e < out.n; e++) squares(s.p[out.p[e]], false, [&](Square& c) { int n = 0; for (int i = 0; i < c.k.n; i++) if (s.p[c.k.p[i]].on) c.k.p[n++] = c.k.p[i]; c.k.n = n; }); for (int e = 0; e < out.n; e++) { Stand& t = s.p[out.p[e]]; hfree(t.part); t.part = 0; t.np = 0; t.low = 0; if (t.tape >= 0 && !--told.p[t.tape].left) empty(told.p[t.tape]); spare.push(out.p[e]); } return out.n;
  }
  // the boxes (x, y, z) is in, one a call (first: from the start), in the order they came; -1: no more
  int hit(double x, double y, double z, bool first) {
    if (first) cur = 0; const Square* c = square((int)fl(x / 50), (int)fl(z / 50), false); if (!c) return -1;
    while (cur < c->k.n) { const int k = c->k.p[cur++]; const Stand& t = s.p[k]; if (y > t.y + t.h || y < t.y - deep) continue; const double dx = x - t.x, dz = z - t.z; if (ab(dx * t.ux + dz * t.uz) < t.hl && ab(-dx * t.uz + dz * t.ux) < t.hw) return k; } return -1;
  }
  // those filed in the squares within r, each once, in the order they are filed: f(its number, itself)
  template <class F> void around(double x, double z, double r, F f) {
    stamp++;
    for (int i = (int)fl((x - r) / 50); i <= (int)fl((x + r) / 50); i++) for (int j = (int)fl((z - r) / 50); j <= (int)fl((z + r) / 50); j++) { const Square* c = square(i, j, false); if (!c) continue;
      for (int e = 0; e < c->k.n; e++) { const int k = c->k.p[e]; Stand& t = s.p[k]; if (t.seen == stamp) continue; t.seen = stamp; f(k, t); } }
  }
  static void empty(Reply& t) { hfree(t.a); hfree(t.wide); hfree(t.masks); hfree(t.codes); hfree(t.own); t = {}; }
  // what a box's answer says of it besides (kern/cityBuild.h O_*): where its p-th thing is, 0: it has none
  const double* says(const Stand& t, int what) const {
    if (t.tape < 0) return 0; const Reply& T = told.p[t.tape]; const double* b = past(T.a + t.at + 14, T.wide); if (*b != OBJ) return 0; const int m = T.masks[(int)b[1] - T.plain]; if (!(m >> what & 1)) return 0; b += 2; for (int f = 0; f < what; f++) if (m >> f & 1) b = past(b, T.wide); return b;
  }
  int find(double x, double z, int dk) { const Square* c = square((int)fl(x / 50), (int)fl(z / 50), false); if (c) for (int e = 0; e < c->k.n; e++) if (s.p[c->k.p[e]].dk == dk) return c->k.p[e]; return -1; }
  // an answer's boxes in (a: its numbers; tiles: the code of the tile each of its strings names; masks: what each of its key lists says there is): out: each one's number, in their order
  static const double* past(const double* a, const u16* wide) { // (one value over)
    switch ((int)*a++) { case NUM: case STR: case CID: return a + 1; case ARR: { int n = (int)*a++; while (n--) a = past(a, wide); return a; } case NUMS: return a + 1 + (int)*a; case PAIRS: return a + 1 + (int)*a * 2; case OBJN: return a + 1 + wide[(int)*a]; case OBJ: { int n = wide[(int)*a++]; while (n--) a = past(a, wide); return a; } default: return a; }
  }
  static const int NUM = 0, STR = 1, ARR = 6, NUMS = 7, PAIRS = 8, OBJ = 9, OBJN = 10, CID = 11; // (numPack.js)
  int take(double* a, int tape, const i32* tiles, const u16* wide, const i32* masks, int plain, int nw, int nm, int name, const i32* own = 0, int ns = 0) { // (wide: how many keys a list has; plain: the first list that's a box's own; nw, nm, ns: how many lists, masks, strings; own: each string's tile, its number in the city. a: ours from here)
    out.n = 0; const double* b = a; if (*b++ != ARR) return -1; int n = (int)*b++;
    while (n--) { const int at = b - a; if (b[0] != OBJ || b[2] != OBJN || b[10] != NUM || b[12] != NUM) return -1; const double *box = b + 4, y0 = b[11], y1 = b[13]; b += 14; int tile = 0; if (*b == STR) tile = tiles[(int)b[1]]; b = past(b, wide);
      if (*b++ != OBJ) { b--; if (*b != OBJN) return -1; b++; } const int m = masks[(int)*b++ - plain]; int dk = -1; for (int f = 0; f < 12; f++) { if (!(m >> f & 1)) continue; if (f == 5 && *b == CID) dk = (int)b[1]; b = past(b, wide); } out.push(add(box, y0, y1, tile, dk, m & (1 | 256), tape, at)); s.p[out.p[out.n - 1]].fixed = m >> 4 & 1; }
    if (!out.n) { hfree(a); return 0; } while (told.n <= tape) told.push({}); Reply& T = told.p[tape]; T = {a, (u16*)halloc(nw * 2 + 2), (i32*)halloc(nm * 4 + 4), (i32*)halloc(ns * 4 + 4), (i32*)halloc(ns * 4 + 4), plain, out.n, name, ns, nw, nm}; memcpy(T.wide, wide, nw * 2); memcpy(T.masks, masks, nm * 4); if (ns) { memcpy(T.codes, tiles, ns * 4); memcpy(T.own, own, ns * 4); } return out.n;
  }
  // a building's own boxes (known: for good; else better ones may come)
  void parts(int k, const Block* b, int n, int known) { Stand& t = s.p[k]; hfree(t.part); t.part = 0; t.np = n; t.known = (u8)known; if (n) { t.part = (Block*)halloc(n * sizeof(Block)); memcpy(t.part, b, n * sizeof(Block)); } }
  void free() { for (int k = 0; k < told.n; k++) empty(told.p[k]); hfree(told.p); for (int k = 0; k < s.n; k++) hfree(s.p[k].part); for (int k = 0; k < q.n; k++) hfree(q.p[k].k.p); hfree(s.p); hfree(q.p); hfree(tiles.p); hfree(head.p); hfree(next.p); hfree(spare.p); hfree(out.p); }
};
// is (x, z), which is in building k's box, in one of its own?
static bool inOwn(Solids& S, int k, double x, double z) { const Stand& t = S.s.p[k]; if (!t.odd) return true; if (t.known != 1) { const int at = S.cur; finer(&S, k); S.cur = at; } if (!S.s.p[k].np) return true; for (int i = 0; i < S.s.p[k].np; i++) if (inBlock2(S.s.p[k].part[i], x, z)) return true; return false; }
}
