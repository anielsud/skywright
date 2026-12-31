// The near city: what is drawn of it from where the camera is, which low tiles are wanted, and which buildings' relief. And the rows of
// all the city draws, the far city's too (kern/horizon.h): each what its drawable shows and what the renderer was last told, so that a
// frame sends what changed and nothing else (kern/cityDraw.h tell).
//   groups  2 x 2 tiles' tall buildings. Far off one drawable, fewer of them (the tallest) the farther; near, its cells (500 m), each
//           from its own list or, past farD, its far one; its own list lacks the ground floors that go in steps on a slope: its low tile has
//           them (kern/city.cpp footsOf), drawn with it and not without, and till they are in the cell is drawn far; two far cells or more: one drawable of them all (fa), its pieces sent again
//           when which they are changed
//   relief  a cell's cornices, shopfronts and signs (kern/cityRelief.h), made near the camera by the city's builder: what it needs is
//           kept here (a descriptor a building). Level 1 for a whole cell, 2 and 3 by its 125 m squares
#pragma once
#include "mem.h"
#include "world.h"
#include "row.h"
#include "grove.h"
namespace game {
enum { TK_GROUP = 0, TK_CELL, TK_LOW, TK_FAR, TK_FA, TK_FURN, TK_FARCITY, TK_N }; // (src/realCity.js DRAWN_KINDS)
enum { RD_o = 0, RD_n = 2, RD_tanks = 3, RD_hasStreet = 4, RD_hasF2 = 5, RD_yFloor = 6, RD_eave = 7, RD_wTop = 8, RD_raised = 13, RD_H = 37 }; // (a descriptor: cityRelief.h D_*)
static const double TW_MOVE = 20, TW_PLAN = 100, TW_KEEP = 600, REL_SQ = 125, REL_CAST = 120, REL_MORE = 1.25; // (m the camera moves before the levels, the low tiles are looked at again; a low tile kept this much farther than built; relief: its squares, how near it casts, how much farther kept)
struct TwRow {
  u8 used, kind, rel, occ, vis, lv, cast, dirty, fresh, sv, sc, so, mir, sm; // (rel: relief; occ: it hides what's behind it; lv: furniture's far shape; fresh: not shown since its drawable was made; mir: a far cell seen in the water only; s-: as sent, 2 not yet)
  i32 g, base, cap, a, n, b, bn, at, cnt, more, many, sa, sn; // (g: furniture's group; base, cap: its part of its mesh's list; a, n: what is chosen of it; b, bn: furniture's far part; at, cnt: what its drawable is over, more: its other one's (tw); many: how many of it)
  u32 id, tw; double box[6]; double key; i32 pb, cb, st; u8 foot; // (a low tile's cell with tall buildings' ground floors in it: key: which cell's (-1 none), pb, cb: theirs, the last of its plain indices and the first of its composed; foot: they're drawn; st: how many plain ones the renderer was last told)
};
struct TwGroup { double x, z; i32 lv[3], row, fa, c0, nc, from, cb, cn, hz; u8 one; }; // (cb, cn: its far cells' lists in its mesh; hz: its number in the far city, -1 none)
struct TwCell { i32 near, far; u8 isFar, inSet; i32 foot; double key; }; // (key: its number, if its near list lacks ground floors that its low tile draws, else -1; foot: that tile's row: without it the cell is drawn far)
struct TwTile { double x, z; u8 in; };
struct TwSq { double box[6]; u8 want, sent, made; };
struct TwRel { u8 used, busy, sent, made; i32 job, nb, len, ns, rm, fe, fl; double x, z, d, box[6]; double* D; i16* sq; TwSq* S; }; // (job: the one under way; sq: each building's square, -1 none; rm, fe: its rows)
struct TwDue { double d; i32 k; };
struct Town {
  double levelD[3], furnD, groupR, furnFar, lowR, tileR, relD[3], farD, x, y, z, px, pz; i32 nRel, casts, farSet, look, planned, jobs, head; // (nRel: relief's levels; casts: it casts shadows on this tier)
  Row<TwRow> R; Row<i32> spare, dirty, spareRel; Row<TwGroup> G; Row<TwCell> C; Row<TwTile> T; Row<TwRel> L; Row<TwDue> want, q;
  Row<i32> sets, froms, drops, wants, outs, job; double* W; u8* lvs;

  // ---- the rows
  int row(int kind, int base, int cap) { int i; if (spare.n) i = spare.p[--spare.n]; else { i = R.n; R.push(TwRow()); } TwRow& r = R.p[i]; memset(&r, 0, sizeof r); r.used = 1; r.kind = (u8)kind; r.g = -1; r.base = base; r.cap = r.n = cap; r.many = 1; r.key = -1; return i; }
  void mark(int i) { TwRow& r = R.p[i]; if (!r.dirty) { r.dirty = 1; dirty.push(i); } }
  void out(int i) { TwRow& r = R.p[i]; if (r.key >= 0) { r.key = -1; for (int k = 0; k < C.n; k++) if (C.p[k].foot == i) { C.p[k].foot = -1; look = 1; } } r.used = 0; r.id = 0; if (!r.dirty) spare.push(i); } // (still in the list of changes: free after the next flush)
  void vis(int i, int v) { TwRow& r = R.p[i]; if (r.vis != v) { r.vis = (u8)v; mark(i); } }
  void mirrored(int i, int v) { TwRow& r = R.p[i]; if (r.mir != v) { r.mir = (u8)v; mark(i); } }
  void range(int i, int a, int n) { TwRow& r = R.p[i]; if (r.a != a || r.n != n) { r.a = a; r.n = n; mark(i); } }
  void level(int i, int v) { TwRow& r = R.p[i]; if (r.lv != v) { r.lv = (u8)v; mark(i); } }
  void cast(int i, int v) { if (i < 0) return; TwRow& r = R.p[i]; if (r.cast != v) { r.cast = (u8)v; mark(i); } }
  // its drawable is in the render core, hidden, over cnt indices from at; tw: its other one (more indices), 0 none
  void in(int i, u32 id, u32 tw, int at, int cnt, int more, int many) { TwRow& r = R.p[i]; r.id = id; r.tw = tw; r.at = at; r.cnt = cnt; r.more = more; r.many = many; r.sv = 0; r.fresh = 1; r.sm = 0; r.sc = r.so = 2; r.sa = at; r.sn = cnt; r.st = more; if (r.key >= 0) look = 1; mark(i); }
  // tall buildings' ground floors: row i has cell key's; cell k's are in the row that has them
  void footOf(int i, double key, int pb, int cb) { TwRow& r = R.p[i]; r.key = key; r.pb = pb; r.cb = cb; for (int k = 0; k < C.n; k++) if (C.p[k].key == key) C.p[k].foot = i; look = 1; }
  void footFor(TwCell& c) { c.foot = -1; if (c.key >= 0) for (int i = 0; i < R.n; i++) if (R.p[i].used && R.p[i].key == c.key) c.foot = i; }
  bool ready(const TwCell& c) const { return c.key < 0 || (c.foot >= 0 && R.p[c.foot].id); }
  void feet(int i, int v) { TwRow& r = R.p[i]; if (r.foot != v) { r.foot = (u8)v; mark(i); } }
  static void part(const TwRow& r, int& s, int& n) { if (r.kind == TK_FURN) { s = r.lv ? r.b : r.base; n = r.lv ? r.bn : r.cap; } else { const int o = r.a < r.cnt ? r.a : r.cnt; s = r.at + o; n = r.n < r.cnt - o ? r.n : r.cnt - o; } }
  // how many of each kind are shown, and their triangles
  void count(double* o) const { for (int k = 0; k < TK_N * 2; k++) o[k] = 0; for (int i = 0; i < R.n; i++) { const TwRow& r = R.p[i]; if (!r.used || !r.id || r.sv != 1) continue; o[r.kind]++; o[TK_N + r.kind] += (r.sn + r.more) / 3.0 * r.many; } }

  // ---- the levels by distance
  void group(TwGroup& g) {
    const double d = hyp2(g.x - x, g.z - z) - groupR; const bool near = d <= levelD[2]; int far = 0, diff = 0;
    for (int k = g.c0; k < g.c0 + g.nc; k++) { TwCell& c = C.p[k]; c.isFar = near && c.far >= 0 && (!ready(c) || past(R.p[c.near].box, farD)); far += c.isFar; if (c.isFar != c.inSet) diff = 1; }
    const bool one = farSet && far >= 2; if (one && (diff || g.fa < 0)) { sets.push((i32)(&g - G.p)); sets.push(far); for (int k = g.c0; k < g.c0 + g.nc; k++) { TwCell& c = C.p[k]; c.inSet = c.isFar; if (c.isFar) sets.push(k - g.c0); } }
    g.one = one; if (g.fa >= 0) vis(g.fa, one);
    for (int k = g.c0; k < g.c0 + g.nc; k++) { const TwCell& c = C.p[k]; vis(c.near, near && !c.isFar); if (c.foot >= 0) feet(c.foot, near && !c.isFar); if (c.far >= 0) { vis(c.far, c.isFar && !one); mirrored(c.far, near && !c.isFar); } }
    const int f = near ? 1 : d > levelD[0] ? 4 : d > levelD[1] ? 3 : 2; if (f != g.from) { g.from = f; froms.push((i32)(&g - G.p)); froms.push(f); } // (the far city draws the classes below)
    int n = 0; if (!near) for (int k = 2; k >= 0; k--) if (d > levelD[k]) n = g.lv[k];
    range(g.row, 0, n); vis(g.row, n > 0);
  }
  bool past(const double* b, double r) const { const double a = hi(hi(b[0] - x, 0), x - b[3]), c = hi(hi(b[1] - y, 0), y - b[4]), e = hi(hi(b[2] - z, 0), z - b[5]); return a * a + c * c + e * e > r * r; }
  double gap(const double* b) const { return hyp3(hi(hi(b[0] - x, 0), x - b[3]), hi(hi(b[1] - y, 0), y - b[4]), hi(hi(b[2] - z, 0), z - b[5])); }
  void furniture() { // (a kind of it a group or a low tile: a group's within furnD of it, a tank's far shape past furnFar)
    for (int i = 0; i < R.n; i++) { const TwRow& r = R.p[i]; if (!r.used || r.kind != TK_FURN || r.rel) continue; if (r.g >= 0) { const TwGroup& g = G.p[r.g]; const double d = hyp2(g.x - x, g.z - z) - groupR; vis(i, d <= levelD[2] && d <= furnD); } if (r.bn) level(i, past(r.box, furnFar)); }
  }
  // the low tiles wanted, nearest first, and those let go
  void plan() {
    px = x; pz = z; planned = 1; want.n = 0;
    for (int i = 0; i < T.n; i++) { const TwTile& t = T.p[i]; const double d = hi(0, hyp2(t.x - x, t.z - z) - tileR); if (d < lowR) { if (!t.in) want.push({d, i}); } else if (d > lowR + TW_KEEP && t.in) outs.push(i); }
    sorted(want); for (int i = 0; i < want.n; i++) wants.push(want.p[i].k);
  }
  static void sorted(Row<TwDue>& w) { areset(); msort(w.p, w.n, [](const TwDue& a, const TwDue& b) { return a.d < b.d; }); }
  // a frame's look from (X, Y, Z): 1 the levels worked out again, 2 the low tiles
  int step(double X, double Y, double Z, double fd, int fs) {
    sets.n = froms.n = drops.n = wants.n = outs.n = 0; planned = 0; int did = 0; if (fd != farD || fs != farSet) { farD = fd; farSet = fs; look = 1; }
    if (look || (X - x) * (X - x) + (Y - y) * (Y - y) + (Z - z) * (Z - z) > TW_MOVE * TW_MOVE) { look = 0; x = X; y = Y; z = Z; for (int i = 0; i < G.n; i++) group(G.p[i]); furniture(); if (nRel) relief(); did = 1; }
    if (px == NOWHERE || hyp2(X - px, Z - pz) > TW_PLAN) { const double x0 = x, z0 = z; x = X; z = Z; plan(); x = x0; z = z0; did |= 2; }
    return did;
  }
  static constexpr double NOWHERE = 1e300;

  // ---- the relief
  static int len(const double* d) { return RD_H + 3 * (int)d[RD_n] + 7 * (int)d[RD_tanks]; }
  int relAdd(double X, double Z, const double* box, const double* D, int n) {
    int i; if (spareRel.n) i = spareRel.p[--spareRel.n]; else { i = L.n; L.push(TwRel()); } TwRel& c = L.p[i]; memset(&c, 0, sizeof c); c.used = 1; c.rm = c.fe = c.fl = -1; c.x = X; c.z = Z; memcpy(c.box, box, 48); c.len = n; c.D = (double*)halloc(n * 8 + 8); memcpy(c.D, D, n * 8);
    for (int a = 0; a < n; a += len(c.D + a)) c.nb++;
    c.sq = (i16*)halloc(c.nb * 2 + 2); if (nRel > 1) squares(c); look = 1; return i;
  }
  void squares(TwRel& c) { // (its buildings with a street level, by their first corner)
    areset(); IMap at; Vec<TwSq> S; int b = 0;
    for (int a = 0; a < c.len; b++) {
      const double *d = c.D + a, *P = d + RD_H; const int n = (int)d[RD_n]; a += len(d); c.sq[b] = -1; if (!d[RD_hasF2] || d[RD_raised]) continue;
      const i64 k = (i64)fl(P[0] / REL_SQ) * 1000003 + (i64)fl(P[1] / REL_SQ); int s = at.get(k); if (s < 0) { s = S.n; at.set(k, s); TwSq q; memset(&q, 0, sizeof q); for (int e = 0; e < 3; e++) { q.box[e] = 1e300; q.box[e + 3] = -1e300; } S.push(q); }
      c.sq[b] = (i16)s; double* B = S[s].box; for (int k2 = 0; k2 < n; k2++) { B[0] = lo(B[0], P[k2 * 2]); B[3] = hi(B[3], P[k2 * 2]); B[2] = lo(B[2], P[k2 * 2 + 1]); B[5] = hi(B[5], P[k2 * 2 + 1]); } B[1] = lo(B[1], d[RD_yFloor] - 1); B[4] = hi(B[4], d[RD_wTop] + 1);
    }
    c.ns = S.n; c.S = (TwSq*)halloc(S.n * sizeof(TwSq) + 8); memcpy(c.S, S.p, S.n * sizeof(TwSq));
  }
  void relOut(int i) { TwRel& c = L.p[i]; if (!c.used) return; hfree(c.D); hfree(c.sq); hfree(c.S); c.D = 0; c.sq = 0; c.S = 0; c.used = 0; spareRel.push(i); }
  bool within(int k, double d, bool had) const { return k <= nRel && d < relD[k - 1] * (had ? REL_MORE : 1); }
  // whether its levels are to be made (again): not what it has, or what is under way
  static bool differs(const TwRel& c) { if (!(c.busy ? c.sent : c.made)) return true; for (int k = 0; k < c.ns; k++) if (c.S[k].want != (c.busy ? c.S[k].sent : c.S[k].made)) return true; return false; }
  void relief() {
    q.n = head = 0;
    for (int i = 0; i < L.n; i++) {
      TwRel& c = L.p[i]; if (!c.used) continue; const double d = c.d = gap(c.box); cast(c.rm, casts && d < REL_CAST); cast(c.fe, casts && d < REL_CAST); cast(c.fl, casts && d < REL_CAST);
      if (!within(1, d, c.busy || c.made)) { if (c.made) drops.push(i); c.made = c.busy = c.sent = 0; for (int k = 0; k < c.ns; k++) c.S[k].sent = c.S[k].made = 0; continue; }
      const bool in = within(2, d, true); for (int k = 0; k < c.ns; k++) { TwSq& s = c.S[k]; const int had = c.busy ? s.sent : s.made; const double e = in ? gap(s.box) : 0; s.want = !in ? 1 : within(3, e, had >= 3) ? 3 : within(2, e, had >= 2) ? 2 : 1; }
      if (differs(c)) q.push({d, i});
    }
    sorted(q);
  }
  // the next cells to make, most buildings or so (dead: the records of those knocked down, n of them): job: five numbers each (cell,
  // job, buildings, numbers, whether any has a street level), W: their descriptors, lvs: a level a building
  int take(int most, const i32* dead, int nd) {
    job.n = 0; areset(); Vec<double> D; Vec<u8> V; int nb = 0;
    while (head < q.n && nb < most) {
      const int i = q.p[head++].k; TwRel& c = L.p[i]; if (!c.used || !differs(c)) continue; const int d0 = D.n, v0 = V.n; int fe = 0, b = 0;
      for (int a = 0; a < c.len; b++) {
        const double* d = c.D + a; const int n = len(d), o = (int)d[RD_o]; a += n; bool gone = false; for (int k = 0; k < nd && !gone; k++) gone = dead[k] == o; if (gone) continue;
        const int l = c.ns && c.sq[b] >= 0 ? c.S[c.sq[b]].want : 1; if (l > 1) fe = 1; memcpy(D.add(n), d, n * 8); V.push((u8)l);
      }
      for (int k = 0; k < c.ns; k++) c.S[k].sent = c.S[k].want; c.sent = c.busy = 1; c.job = ++jobs; nb += V.n - v0; job.push(i); job.push(c.job); job.push(V.n - v0); job.push(D.n - d0); job.push(fe);
    }
    W = D.p; lvs = V.p; return job.n / 5;
  }
  // one of them back: whether it's still to be put in; no: given up, to be made again
  int back(int i, int j, int ok) { if (i >= L.n) return 0; TwRel& c = L.p[i]; if (!c.used || !c.busy || c.job != j) return 0; c.busy = 0; if (!ok) { look = 1; return 0; } c.made = 1; for (int k = 0; k < c.ns; k++) c.S[k].made = c.S[k].sent; return 1; }
  void relRows(int i, int rm, int fe, int fl = -1) { TwRel& c = L.p[i]; c.rm = rm; c.fe = fe; c.fl = fl; cast(fl, casts && c.d < REL_CAST); cast(rm, casts && c.d < REL_CAST); cast(fe, casts && c.d < REL_CAST); }

  void end() {
    for (int i = 0; i < L.n; i++) relOut(i); void* P[] = {R.p, spare.p, dirty.p, spareRel.p, G.p, C.p, T.p, L.p, want.p, q.p, sets.p, froms.p, drops.p, wants.p, outs.p, job.p}; for (void* p : P) hfree(p);
  }
};
}
