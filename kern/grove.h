// The trees, bushes, logs and stones round the camera (src/groveK.js drives it): which 275 m cells are wanted and what to make next,
// the cells' plants, what is drawn of them, and what runs into them. They are made by kern/woods.h, here or in a stream worker.
// Each plant is kept once, in its cell (x, y, z, scale, variant, yaw, share). What is drawn is written straight from the cells as the renderer's
// own records and blocks (a run of records with a box: it draws the runs in view), three ways by distance:
//  - the models near the camera (models()): a set a variant and detail, in the order they are drawn, nearest first
//  - pictures of them out to MID_D (stands()): a 550 m square at a time, nearest first, so that a crown hides the ones behind it cheaply
//  - simpler pictures past that (lump()): 3 x 3 cells a draw, or 18 x 18 far away; a block a cell; the small things after the trees, so
//    that a far one draws fewer. Only what changed is written again
#pragma once
#include "pen.h"
namespace grove {
using game::Row; using game::MOST; using woods::CELL;
static const double MID_D = 700, NEAR_PAD = 150, NEAR_MOVE = 75, SMALL_FAR = 2500, STREET_SEEN = 800, AHEAD_M = CELL * 0.7072 + 150, STREET_NEAR = STREET_SEEN + AHEAD_M, BIG_FAR = 3000; static const float CLEAR = 1e30f; static const double SMALL_CUT = 0.55, MID_BAND = 0.2, TWIG_BAND = 0.12, TWIG_STEP = 4, LEAST = 0.6, MOST_K = 1.6; // (MID_BAND: the change to the middle model, of its distance)
// a tree is its picture from where it is about as big on the screen as any other then: of the models' reach, the place's usual tree all of it, a taller one more, up to MOST_K, a lower one less, down to LEAST; a small thing SMALL_CUT
// (by its bounding ball; octimp_low.mat works out the same, #878). The usual one (usual()): the mean of the place's kinds, each by how much of the picture it covers, so that all of them together cost as much as with one distance for every tree

using woods::STRIDE; enum { DRAWS = 12, CH = 3, BIG = 6, RINGS = 48, L1 = 64, L2 = 16, TN = 32}; static const int AGAIN = 30; // (STREET_SEEN: the near-only street trees; AHEAD_M: a cell is made this much before its nearest tree can be seen: half its diagonal, and how far the camera goes between two plans; CH cells a chunk's side, BIG chunks a block's; MOST: records a draw; L1, L2, TN: sides of the tables below, places by remainder; AGAIN: frames between two makings of a chunk, three times that for a block; less while much of it is new: due)
struct Look { float R, H, bR, bY; i32 hit, small; }; // (a variant: its crown, height, bounding ball's radius and middle; something to run into; gone past SMALL_FAR)
struct Cell { i32 ci, cj; float* d; i32 n, nBase, nRest, job, tile, over, at; double dist; u8 on, dense, want, only, had, sn, regen, reseat, no, shown, queued; }; // (tile: the Land it stands on, 0 the core; job: in a worker, over: the Land it is made on there; at: in live; only: its street trees; had: made so; sn: near enough for the near-only ones; no: a worker couldn't)
struct Land { i32 i, j, n, segs, refs, live; double x0, z0, st; float* H; }; // (an outer tile's heights, kept while anything stands on them)
struct Lump { i32 ki, kj, used, on, dirty, far, vis, big, leave, n, nBig, built, cells, news; float b[6]; }; // (a chunk drawn as one; for a block: big: it is drawn as one, leave: till its chunks are in; cells: in it as drawn, news: of its cells changed since)
struct Block { u32 first, n; float b[6]; void clear(u32 f) { first = f; n = 0; for (int q = 0; q < 3; q++) { b[q] = CLEAR; b[q + 3] = -CLEAR; } } void take(float x, float y, float z, float r) { const float v[3] = {x, y, z}; n++; for (int q = 0; q < 3; q++) { if (v[q] - r < b[q]) b[q] = v[q] - r; if (v[q] + r > b[q + 3]) b[q + 3] = v[q] + r; } } };
struct Draw { i32 a, b, c, n, m, nb; float* rec; Block* blk; float* far; i32 sub[DRAWS]; float box[6]; }; // (what it is: a, b, c; n records, m without the small things; nb blocks, of them the k-th MOST records' from sub[k]; far: how far off the farthest-seen tree of each block is seen, m)
struct Q { double d; i32 k; };
struct Send { i32 kind, page, n; float* rec; }; // (records of the grass still to be sent, and where to)
struct Tree { u64 key; const float* t; };
static inline void grow(float* b, const Block& k) { for (int q = 0; q < 3; q++) { if (k.b[q] < b[q]) b[q] = k.b[q]; if (k.b[q + 3] > b[q + 3]) b[q + 3] = k.b[q + 3]; } }
static inline void empty(float* b) { for (int q = 0; q < 3; q++) { b[q] = CLEAR; b[q + 3] = -CLEAR; } }
static inline double boxGap(const float* b, double x, double y, double z) { return hyp3(hi(0, hi(b[0] - x, x - b[3])), hi(0, hi(b[1] - y, y - b[4])), hi(0, hi(b[2] - z, z - b[5]))); }
static inline int fdiv(int a, int b) { return a >= 0 ? a / b : -((b - 1 - a) / b); }

struct Grove {
  i32 N, nLook, most, per, frame, sort, dirt, nearDirty, standDirty, standAt, near0, si, sj, sw; u64 mids, twigs; double by, tx, ty, tz, mid, swap, lo, near, cut, nx, ny, nz, sx, sy, sz, cx, cy, cz, full, end, base, cand, usual; i32 top; // (full, end: every tree is there within full m, none past end; base, cand: a far cell's candidates, all of them, top: the level that has them all, flora.h; full 0: two levels, no distances of their own)
  // (twigs: which have a form for right by the camera, every twig a shape of its own, by: within how far (m, 0: not at this quality), tx, ty, tz: where the camera was when they were last looked for)
  // (mids: which variants have a middle model, mid: from how far, swap: as it is now; most: models at once, 0 no limit; per: cells a tile's side, 0 no tiles; sort: the queue isn't in order; dirt: a chunk may want making; cut: how far the models reach now; si, sj, sw: the street trees' table)
  Look* look; Cell* C; u8* street; Row<i32> live, front, out, gone, freeL; Row<Q> q; i32 head; Row<Land> land; i32 tiles[TN * TN]; Lump small[L1 * L1], big[L2 * L2];

  int at(int i, int j) const { return (i & (N - 1)) * N + (j & (N - 1)); }
  Cell* cellAt(int i, int j) const { Cell& c = C[at(i, j)]; return c.on && c.ci == i && c.cj == j ? &c : 0; }
  // ---- how far each tree is seen from: all of them within `full`, then fewer and fewer: 1 in 2 at 1.14 x full, 1 in 16 at 1.7 x (falls); the far cells' own to the end. Over the last of its distance (octimp_low.mat)
  // a tree grows out of the ground. Into a picture's record: that distance / full (0: the end), and the most it may be (m, 0: no limit): the small things before their chunk leaves them out
  static double falls(double share) { const double q = sq(sq(sq(share))); return 1 / (q * sq(q)); }
  static void far(const float* p, bool small, float* w) { w[0] = p[6] > 0 ? (float)falls(p[6]) : 0; w[1] = p[6] < 0 ? (float)STREET_SEEN : small ? (float)(SMALL_FAR - 100) : 0; }
  double reach(const float* p, bool small) const { float w[2]; far(p, small, w); const double r = full && w[0] > 0 ? ::lo(w[0] * full, end) : full ? end : 1e9; return w[1] > 0 ? ::lo(r, (double)w[1]) : r; } // (that, in m)
  // the level a cell d m off must have: that of the nearest tree of it that can be seen before the next plan
  int level(double d, double Rd) const { if (!full) return d < Rd; const double m = d - AHEAD_M; if (m <= Rd) return top; int l = 0; while (l < top && Rd * falls(base * (1 << l) / cand) > m) l++; return l; }
  static int count(const Cell& c) { return c.dense ? c.n : c.nBase; }
  static int drawn(const Cell& c) { return c.dense ? c.n - (c.sn ? 0 : c.nRest) : c.nBase; } // (a dense cell's near-only street trees while it's near)
  double off(const Cell& c, double x, double z) const { return hyp2((c.ci + 0.5) * CELL - x, (c.cj + 0.5) * CELL - z); }

  // ---- the ground under a cell: 0 the core, k + 1 the tile land[k], -1 a tile not in yet
  int tileOf(const Cell& c) const { if (!per) return 0; const int i = fdiv(c.ci, per), j = fdiv(c.cj, per); if (i >= -2 && i <= 1 && j >= -2 && j <= 1) return 0; const int t = tiles[(i & (TN - 1)) * TN + (j & (TN - 1))]; return t && land.p[t - 1].i == i && land.p[t - 1].j == j ? t : -1; }
  void leaveTile(int t) { if (t <= 0) return; Land& L = land.p[t - 1]; if (--L.refs <= 0 && !L.live) forget(t - 1); }
  void forget(int k) { hfree(land.p[k].H); land.p[k].H = 0; freeL.push(k); }
  void stand(Cell& c, int t) { if (t > 0) land.p[t - 1].refs++; leaveTile(c.tile); c.tile = t < 0 ? 0 : t; }
  void idle(Cell& c) { if (c.job) leaveTile(c.over); c.job = c.over = 0; }
  void sent(int k, int job) { Cell& c = C[k]; c.job = job; c.over = tileOf(c); if (c.over > 0) land.p[c.over - 1].refs++; c.regen = 0; } // (regen again before it's back: made again after)
  // a tile in (its heights copied), or gone (H 0): the cells on it moved with the ground, or made if they waited for it
  void tileIs(int i, int j, double x0, double z0, double st, int segs, int n, const float* H) {
    i32& t = tiles[(i & (TN - 1)) * TN + (j & (TN - 1))]; if (t) { Land& L = land.p[t - 1]; if (H || (L.i == i && L.j == j)) { L.live = 0; if (L.refs <= 0) forget(t - 1); t = 0; } }
    if (H) { int k; if (freeL.n) k = freeL.p[--freeL.n]; else { k = land.n; land.push({}); } float* h = (float*)halloc(n * n * 4); memcpy(h, H, n * n * 4); land.p[k] = {i, j, n, segs, 0, 1, x0, z0, st, h}; t = k + 1; }
    for (int a = i * per; a < (i + 1) * per; a++) for (int b = j * per; b < (j + 1) * per; b++) if (Cell* c = cellAt(a, b)) { if (c->d && c->tile && c->tile != tileOf(*c)) c->reseat = 1; if (!c->d || c->reseat || c->regen) queue(*c); }
  }
  static double landAt(const Land& L, double x, double z) { woods::T = {L.x0, L.z0, L.st, L.n, L.segs, L.H}; return woods::tileAt(x, z); }
  // the tile under a cell was made again at another detail: its plants moved by how far the ground did, not made again
  void seat(Cell& c, int t) { c.reseat = 0; if (t <= 0 || c.tile <= 0) { hfree(c.d); c.d = 0; return; } const Land A = land.p[c.tile - 1], B = land.p[t - 1]; for (float *p = c.d, *e = p + c.n * STRIDE; p < e; p += STRIDE) p[1] = (float)(p[1] + (landAt(B, p[0], p[2]) - landAt(A, p[0], p[2]))); stand(c, t); }

  // ---- which cells there are
  void queue(Cell& c) { if (c.queued || c.job) return; c.queued = 1; q.push({c.dist, (i32)(&c - C)}); sort = 1; }
  void changed(Cell& c) {
    c.shown = 0; const int ki = fdiv(c.ci, CH), kj = fdiv(c.cj, CH); Lump& B = lumpAt(fdiv(ki, BIG), fdiv(kj, BIG), true); Lump& L = B.big ? B : lumpAt(ki, kj, false); dirty(L); L.news++;
    if (off(c, sx, sz) < MID_D + NEAR_PAD + CELL) standDirty = 1; if (c.dist < lo * MOST_K + 400) nearDirty = 3;
  }
  void drop(Cell& c) { idle(c); if (c.d) { hfree(c.d); c.d = 0; changed(c); } leaveTile(c.tile); const int e = live.p[--live.n]; live.p[c.at] = e; C[e].at = c.at; c.on = c.queued = 0; c.tile = 0; }
  bool trees(int i, int j) const { return street && i >= si && j >= sj && i - si < sw && j - sj < sw && street[(i - si) * sw + j - sj]; } // (a cell with street trees)
  // the cells wanted from (x, z): dense within Rd (then at the level() there), sparse to Rf, to Rs only those with street trees
  void plan(double x, double z, double Rd, double Rf, double Rs) {
    const double keep = Rs * 1.05; for (int k = live.n - 1; k >= 0; k--) { // (a little farther than they're wanted, so that they don't come and go)
      Cell& c = C[live.p[k]]; c.queued = 0; c.dist = off(c, x, z); if (c.dist > keep || (c.dist > Rf * 1.05 && !trees(c.ci, c.cj))) { drop(c); continue; }
      const u8 sn = c.dist < STREET_NEAR; if (c.sn != sn) { c.sn = sn; if (c.d && c.nRest) changed(c); } if (const int l = level(c.dist - (full ? 100 : 0), Rd); c.dense > l) thin(c, l); }
    q.n = head = front.n = 0; sort = 1; blocks(x, z, keep);
    for (int i = (int)fl((x - Rs) / CELL), i1 = (int)fl((x + Rs) / CELL); i <= i1; i++) for (int j = (int)fl((z - Rs) / CELL), j1 = (int)fl((z + Rs) / CELL); j <= j1; j++) {
      const double d = hyp2((i + 0.5) * CELL - x, (j + 0.5) * CELL - z); if (d > Rs) continue; const bool only = d > Rf; const int dense = level(d, Rd); if (only && !trees(i, j)) continue;
      Cell& c = C[at(i, j)]; if (!c.on || c.ci != i || c.cj != j) { if (c.on) drop(c); c = {}; c.ci = i; c.cj = j; c.on = 1; c.at = live.n; c.sn = d < STREET_NEAR; live.push((i32)(&c - C)); }
      c.dist = d; c.only = only;
      if (c.d) { if (c.had != only) c.regen = 1; if (c.tile && c.tile != tileOf(c)) c.reseat = 1; }
      if (!c.d || dense > c.dense || c.reseat || c.regen) { c.want = dense; queue(c); }
    }
  }
  // to a lower level: only what it would have been made with
  void thin(Cell& c, int l) {
    if (!c.d) { c.dense = l; return; } int n = c.nBase, rest = 0; if (l) { const double most = base * (1 << l) / cand + 1e-6; while (n < c.n - c.nRest && c.d[n * STRIDE + 6] <= most) n++; rest = c.nRest; }
    const int S = STRIDE * 4; float* d = (float*)halloc((n + rest) * S); memcpy(d, c.d, n * S); memcpy(d + n * STRIDE, c.d + (c.n - rest) * STRIDE, rest * S); hfree(c.d); c.d = d; c.dense = l; c.n = n + rest; c.nRest = rest; changed(c);
  }
  // the next cell to make, -1 none, -2 again (some were only moved with their ground)
  int next() {
    if (sort) { sort = 0; areset(); if (head) { memmove(q.p, q.p + head, (q.n - head) * sizeof(Q)); q.n -= head; head = 0; } msort(q.p, q.n, [](const Q& a, const Q& b) { return a.d < b.d; }); }
    for (int moved = 0;;) {
      int k; if (front.n) k = front.p[--front.n]; else if (head < q.n) k = q.p[head++].k; else return -1; Cell& c = C[k]; if (!c.on || !c.queued || c.job) continue; c.queued = 0; const int t = tileOf(c); if (t < 0) continue; // (its tile isn't in: queued again when it is)
      if (c.reseat && c.d && !(c.want > c.dense) && !c.regen) { seat(c, t); if (c.d) { changed(c); if (++moved >= 16) return -2; continue; } }
      return k;
    }
  }
  void back(int k) { Cell& c = C[k]; if (c.on && !c.queued) { idle(c); c.queued = 1; front.push(k); } }
  // a cell's plants, made (job: by which, 0 the page). 1: taken, 0: not wanted, or not as it came
  int put(int k, int job, const float* D, int n, int nBase, int nRest, int dense, int only) {
    Cell& c = C[k]; if (!c.on || c.job != job) return 0; const int t = tileOf(c); if (c.want < dense || (c.want > dense && !full) || c.only != only || (job && t != c.over)) { back(k); return 0; }
    idle(c); hfree(c.d); c.d = (float*)halloc(n * STRIDE * 4); memcpy(c.d, D, n * STRIDE * 4); c.n = n; c.nBase = nBase; c.nRest = nRest; c.dense = dense; c.had = only; c.reseat = c.no = 0; stand(c, t); changed(c); if (!job) c.regen = 0; else if (c.regen) queue(c); if (c.want > dense) queue(c); /* (nearer since it was asked for: what there is of it now, the rest to come) */ return 1;
  }
  void redo(double x0, double z0, double x1, double z1) { for (int k = 0; k < live.n; k++) { Cell& c = C[live.p[k]]; const double x = c.ci * CELL, z = c.cj * CELL; if ((c.d || c.job) && x < x1 && x + CELL > x0 && z < z1 && z + CELL > z0) { c.regen = 1; queue(c); } } } // (made again, the old ones drawn till then)
  void clear() { while (live.n) drop(C[live.p[live.n - 1]]); front.n = q.n = head = 0; nearDirty = 3; standDirty = 1; }

  int left(double d) const { int n = 0; for (int k = 0; k < live.n; k++) { const Cell& c = C[live.p[k]]; n += (c.queued || c.job) && c.dist < d; } return n; }
  // everything drawn again, by a new flight's renderer
  void fresh() { nearDirty = 3; standDirty = dirt = 1; near0 = standAt = 0; nx = 1e9; gone.n = 0; for (int k = 0; k < L1 * L1 + L2 * L2; k++) { Lump& L = lumpNo(k); if (!L.used) continue; L.on = 0; L.built = -99; Lump* B = k < L1 * L1 ? has(fdiv(L.ki, BIG), fdiv(L.kj, BIG), true) : &L; const bool one = B && B->big; L.dirty = one == (k >= L1 * L1); L.leave = 0; } }

  // ---- the chunks
  Lump* has(int i, int j, bool b) { Lump& L = b ? big[(i & (L2 - 1)) * L2 + (j & (L2 - 1))] : small[(i & (L1 - 1)) * L1 + (j & (L1 - 1))]; return L.used && L.ki == i && L.kj == j ? &L : 0; }
  void dirty(Lump& L) { L.dirty = dirt = 1; }
  Lump& lumpAt(int i, int j, bool b) { Lump& L = b ? big[(i & (L2 - 1)) * L2 + (j & (L2 - 1))] : small[(i & (L1 - 1)) * L1 + (j & (L1 - 1))]; if (!L.used || L.ki != i || L.kj != j) { if (L.on) gone.push(num(L)); L = {}; L.used = 1; L.ki = i; L.kj = j; L.built = -99; } return L; }
  int num(const Lump& L) const { return &L >= big && &L < big + L2 * L2 ? L1 * L1 + (i32)(&L - big) : (i32)(&L - small); }
  Lump& lumpNo(int k) { return k < L1 * L1 ? small[k] : big[k - L1 * L1]; }
  void hide(Lump& L) { if (L.on) { L.on = 0; gone.push(num(L)); } L.dirty = 0; }
  // which blocks are drawn as one: far from the camera, 600 m either way between the two; the old form stays till the new one is in
  void blocks(double x, double z, double R) {
    const double S = BIG * CH * CELL; for (int i = (int)fl((x - R) / S); i <= (int)fl((x + R) / S); i++) for (int j = (int)fl((z - R) / S); j <= (int)fl((z + R) / S); j++) {
      Lump& B = lumpAt(i, j, true); const int want = hyp2((i + 0.5) * S - x, (j + 0.5) * S - z) > BIG_FAR + (B.big ? -600 : 600); if (want == B.big) continue; B.big = want; if (want) { dirty(B); B.leave = 0; } else { B.leave = B.on; B.dirty = 0; for (int a = 0; a < BIG * BIG; a++) dirty(lumpAt(i * BIG + a / BIG, j * BIG + a % BIG, false)); } }
  }
  // (a far block is 100,000 trees: sent again for each cell that comes at its edge, it was most of what the forest's flights sent)
  bool due(const Lump& L, bool isBig) const { const int f = frame - L.built; return !L.on || f >= AGAIN * (isBig ? 3 : 1) || (f >= 12 && L.news * 3 >= L.cells); }
  // the changed chunk to draw next, the nearest: its number, D what to draw (n 0: nothing of it); -1: none
  int lump(Draw& D) {
    if (!dirt) return -1;
    for (;;) {
      int k = -1, late = 0; double best = 1e300; for (int e = 0; e < L1 * L1 + L2 * L2; e++) { Lump& L = lumpNo(e); if (!L.dirty) continue; if (!due(L, e >= L1 * L1)) { late = 1; continue; } const double S = CELL * (e < L1 * L1 ? CH : CH * BIG), d = hyp2((L.ki + 0.5) * S - cx, (L.kj + 0.5) * S - cz); if (d < best) { best = d; k = e; } } if (k < 0) { dirt = late; return -1; }
      Lump& L = lumpNo(k); L.dirty = L.news = 0; L.built = frame; const bool isBig = k >= L1 * L1; Lump& B = isBig ? L : lumpAt(fdiv(L.ki, BIG), fdiv(L.kj, BIG), true); if ((bool)B.big != isBig) continue; // (drawn the other way since)
      write(L, isBig ? BIG * CH : CH, D); if (!D.n) hide(L); else { L.on = 1; L.n = D.n; L.nBig = D.m; memcpy(L.b, D.box, 24); L.far = -1; placed(L); }
      if (isBig) { for (int a = 0; a < BIG * BIG; a++) if (Lump* s = has(L.ki * BIG + a / BIG, L.kj * BIG + a % BIG, false)) hide(*s); }
      else if (B.leave) { bool all = true; for (int a = 0; a < BIG * BIG; a++) if (Lump* s = has(B.ki * BIG + a / BIG, B.kj * BIG + a % BIG, false)) all &= !s->dirty; if (all) { B.leave = 0; hide(B); } }
      if (D.n) return k;
    }
  }
  void write(Lump& L, int span, Draw& D) {
    D = {}; empty(D.box); L.cells = 0; Vec<Cell*> V; int n = 0; for (int i = L.ki * span; i < (L.ki + 1) * span; i++) for (int j = L.kj * span; j < (L.kj + 1) * span; j++) if (Cell* c = cellAt(i, j)) if (c->d) { c->shown = 1; L.cells++; const int m = drawn(*c); if (m) { V.push(c); n += m; } } if (!n) return;
    Vec<Block> K; Vec<float> F; struct T { const float* p; float far; }; double most_ = 0; D.rec = anew<float>(n * 8); float* w = D.rec; int at = 0; Block b;
    auto end = [&] { if (b.n) { F.push((float)most_); K.push(b); grow(D.box, b); } }; b.clear(0);
    for (int pass = 0; pass < 2; pass++) { for (int e = 0; e < V.n; e++) { end(); b.clear(at % MOST);
        /* (those seen from farthest off first, a block for each 7% nearer: the renderer is given the blocks with a tree to be seen from where the camera is, trees.h sift.) */
        const int m = drawn(*V[e]); T* L_ = anew<T>(m + 1); int nL = 0; for (const float *p = V[e]->d, *z = p + m * STRIDE; p < z; p += STRIDE) if (look[(int)p[4]].small == pass) L_[nL++] = {p, (float)reach(p, pass)}; msort(L_, nL, [](const T& x, const T& y) { return x.far > y.far; }); most_ = nL ? L_[0].far : 0;
        for (int q = 0; q < nL; q++) { const float* p = L_[q].p; const Look& k = look[(int)p[4]]; if (at == MOST * DRAWS) break; if (b.n >= 8 && L_[q].far < most_ * 0.93) { end(); b.clear(at % MOST); most_ = L_[q].far; } if (at % MOST == 0) { end(); b.clear(0); D.sub[at / MOST] = K.n; most_ = L_[q].far; } // (a run ends with its draw)
          w[0] = p[0]; w[1] = p[1]; w[2] = p[2]; w[3] = pass ? -p[3] : p[3]; w[4] = p[4]; w[5] = p[5]; far(p, pass, w + 6); w += 8; at++; b.take(p[0], p[1] + k.bY * p[3], p[2], k.bR * p[3] + 1); } } end(); b.n = 0; if (!pass) D.m = at; }
    D.a = L.ki; D.b = L.kj; D.n = at; D.blk = K.p; D.far = F.p; D.nb = K.n; for (int s = (at + MOST - 1) / MOST; s < DRAWS; s++) D.sub[s] = K.n;
  }
  // how much of a chunk to draw: not its small things once all of it is far; none while all of it is near enough for the nearer pictures
  bool placed(Lump& L) { const double g = boxGap(L.b, cx, cy, cz); double f = 0; { const double a = hi(ab(cx - L.b[0]), ab(cx - L.b[3])), b = hi(ab(cy - L.b[1]), ab(cy - L.b[4])), c = hi(ab(cz - L.b[2]), ab(cz - L.b[5])); f = sq(a * a + b * b + c * c); }
    const int far = g > SMALL_FAR + (L.far == 1 ? 0 : 150), vis = f > MID_D - 50 && (far ? L.nBig : L.n) > 0; if (far == L.far && vis == L.vis) return false; L.far = far; L.vis = vis; return true; }
  int place() { out.n = 0; for (int k = 0; k < L1 * L1 + L2 * L2; k++) { Lump& L = lumpNo(k); if (L.on && placed(L)) out.push(k); } return out.n; }

  // ---- the pictures out to MID_D: 2 x 2 cells a draw (more if it's over MOST), nearest first
  int stands(Vec<Draw>& V) {
    const double mx = cx - sx, my = cy - sy, mz = cz - sz; if (standAt && mx * mx + my * my + mz * mz < NEAR_MOVE * NEAR_MOVE && (!standDirty || frame - standAt < 10)) return -1; standDirty = 0; standAt = frame ? frame : 1; sx = cx; sy = cy; sz = cz;
    const double R = MID_D + NEAR_PAD, S = CELL * 2, k = (int)RINGS / R;
    for (int i = (int)fl((cx - R) / S); i <= (int)fl((cx + R) / S); i++) for (int j = (int)fl((cz - R) / S); j <= (int)fl((cz + R) / S); j++) {
      i32 cnt[RINGS + 1] = {}; int n = 0; float* rec = 0; auto each = [&](auto f) { for (int a = 0; a < 4; a++) if (const Cell* c = cellAt(i * 2 + a / 2, j * 2 + a % 2)) if (c->d) for (const float *p = c->d, *e = p + drawn(*c) * STRIDE; p < e; p += STRIDE) { const double x = p[0] - cx, y = p[1] - cy, z = p[2] - cz, d = x * x + y * y + z * z; if (d <= R * R) { const int r = (int)(sq(d) * k); f(p, r < RINGS ? r : RINGS - 1); } } };
      each([&](const float*, int r) { cnt[r + 1]++; n++; }); if (!n) continue; for (int r = 0; r < RINGS; r++) cnt[r + 1] += cnt[r]; rec = anew<float>(n * 8);
      each([&](const float* p, int r) { float* w = rec + cnt[r]++ * 8; w[0] = p[0]; w[1] = p[1]; w[2] = p[2]; w[3] = look[(int)p[4]].small ? -p[3] : p[3]; w[4] = p[4]; w[5] = p[5]; far(p, w[3] < 0, w + 6); });
      for (int f = 0, s = 0; f < n; f += MOST, s++) { Draw D = {}; D.a = i; D.b = j; D.c = s; D.n = n - f < MOST ? n - f : MOST; D.rec = rec + f * 8; Block b; b.clear(0); for (float *w = D.rec, *e = w + D.n * 8; w < e; w += 8) { const Look& l = look[(int)w[4]]; const float z = w[3] < 0 ? -w[3] : w[3]; b.take(w[0], w[1] + l.bY * z, w[2], l.bR * z + 1); } memcpy(D.box, b.b, 24); V.push(D); }
    }
    return V.n;
  }

  // ---- the models. how far they reach: top, or less where there would be more than `most` of them; eased, so that the change to the pictures never passes many at once
  void reach(double top) {
    Vec<Q> V; const double R = top + CELL; for (int i = (int)fl((cx - R) / CELL); i <= (int)fl((cx + R) / CELL); i++) for (int j = (int)fl((cz - R) / CELL); j <= (int)fl((cz + R) / CELL); j++) if (const Cell* c = cellAt(i, j)) if (c->d) V.push({off(*c, cx, cz), count(*c)});
    msort(V.p, V.n, [](const Q& a, const Q& b) { return a.d < b.d; }); double want = top; int n = 0; for (int k = 0; k < V.n; k++) if ((n += V[k].k) > most) { want = lo2(top, hi(near * 1.5, V[k].d)); break; }
    cut = near0 ? cut + clampd(want - cut, -60, 60) : want; near0 = 1;
  }
  static double lo2(double a, double b) { return a < b ? a : b; }
  double tallness(const Look& l, double scale) const { return l.small ? SMALL_CUT : clampd(l.bR * scale / usual, LEAST, MOST_K); }
  static double usualOf(const Look* L, int n) { double a = 0, s = 0; for (int k = 0; k < n; k++) if (!L[k].small) { const double w = L[k].R * L[k].H; a += w; s += w * L[k].bR; } return a > 0 ? 1.2 * s / a : 1; } // (1.2: at the mean itself the tablet drew a forest at the Jungfrau 5 to 7% slower than with one distance)

  static double sq2(double a) { return a * a; }
  static int wedge(double x, double z) { const int w = (int)((jatan2(z, x) / 3.141592653589793 + 1) * 8); return w > 15 ? 15 : w; } // (which of 16 round the camera)
  // (in blocks of 16, by which way they are: the renderer draws those in view and leaves out the trees behind the camera)
  // a tree as the renderer has it: where, how large, turned, its own shade
  static void written(const float* p, float* o) { const double yw = p[5], z = p[3], tq = yw * 7.31 - fl(yw * 7.31), tw = yw * 3.17 - fl(yw * 3.17) - 0.5, tn = 0.82 + 0.36 * tq; // (a brightness and a slight warm or cool shift of its own: the pictures' too)
    o[0] = p[0]; o[1] = p[1]; o[2] = p[2]; o[3] = p[3]; o[4] = fcos(yw) * z; o[5] = fsin(yw) * z; o[6] = tn * (1 + tw * 0.22); o[7] = tn; o[8] = tn * (1 - tw * 0.22); o[9] = 0; o[10] = 0; o[11] = 1; }
  // the trees right by the camera, whose twigs are shapes: a set a variant, each tree a block of its own; -1: as they are
  int closest(Vec<Draw>& V) {
    if (!(by > 0) || !twigs) return -1; if (!(nearDirty & 2) && sq2(cx - tx) + sq2(cy - ty) + sq2(cz - tz) < sq2(TWIG_STEP)) return -1; nearDirty &= ~2; tx = cx; ty = cy; tz = cz; const double r = by + TWIG_STEP; Vec<Tree> L;
    for (int i = (int)fl((cx - r) / CELL); i <= (int)fl((cx + r) / CELL); i++) for (int j = (int)fl((cz - r) / CELL); j <= (int)fl((cz + r) / CELL); j++) if (const Cell* c = cellAt(i, j)) if (c->d) for (const float *p = c->d, *e = p + count(*c) * STRIDE; p < e; p += STRIDE) { const u32 v = (u32)p[4]; const double d = sq2(p[0] - cx) + sq2(p[1] - cy) + sq2(p[2] - cz); if (twigs >> v & 1 && d < r * r) L.push({(u64)v << 36 | (u32)(d * 64), p}); }
    msort(L.p, L.n, [](const Tree& a, const Tree& b) { return a.key < b.key; }); float* rec = anew<float>(L.n * 12 + 1); Block* blk = anew<Block>(L.n + 1); int at = 0;
    for (int v = 0; v < nLook; v++) if (twigs >> v & 1) { Draw D = {}; D.a = v; D.b = 3; D.rec = rec + at * 12; D.blk = blk + at; empty(D.box); Block all; all.clear(0); const Look& l = look[v];
      for (; at < L.n && (int)(L[at].key >> 36) == v; at++, D.n++, D.nb++) { const float* p = L[at].t; written(p, rec + at * 12); const float R = l.bR * p[3] * 1.2f + 2, my = p[1] + l.bY * p[3]; blk[at].clear(D.n); blk[at].take(p[0], my, p[2], R); all.take(p[0], my, p[2], R); } if (D.n) memcpy(D.box, all.b, 24); V.push(D); }
    return V.n;
  }
  // V: a set for each variant and detail (0 the plain model, 1 the detailed one within `near`), then the middle ones (2: past `swap`, a variant that has one), empty ones too; -1: as they are. top: how far they'd reach
  int models(Vec<Draw>& V, double top) {
    const double step = most ? 45 : 20, mx = cx - nx, my = cy - ny, mz = cz - nz; if (!(nearDirty & 1) && mx * mx + my * my + mz * mz < step * step) return -1; nearDirty &= ~1; nx = cx; ny = cy; nz = cz; if (most) reach(top); else cut = top;
    swap = mid && mids ? lo2(mid, cut * 0.45) : 0; const double r = cut * MOST_K + step + 15, n1 = lo2(near, swap ? swap : cut * 0.7), n2 = n1 * n1, band = swap * MID_BAND, full2 = sq2(swap + step), mid2 = sq2(hi(0, swap - band - step)); Vec<Tree> L; // (over the change both are there, each its share of the dots: veg_low.mat)
    for (int i = (int)fl((cx - r) / CELL); i <= (int)fl((cx + r) / CELL); i++) for (int j = (int)fl((cz - r) / CELL); j <= (int)fl((cz + r) / CELL); j++) if (const Cell* c = cellAt(i, j)) if (c->d) for (const float *p = c->d, *e = p + count(*c) * STRIDE; p < e; p += STRIDE) {
      const double x = p[0] - cx, y = p[1] - cy, z = p[2] - cz, d = x * x + y * y + z * z; const u32 v = (u32)p[4]; if (d > sq2(cut * tallness(look[v], p[3]) + step + 15)) continue; const u64 rest = (u64)wedge(x, z) << 32 | (u32)(d * 64); const bool two = swap && mids >> v & 1;
      if (!two || d < full2) L.push({(u64)(v * 2 + (d < n2)) << 36 | rest, p}); if (two && d > mid2) L.push({(u64)(nLook * 2 + v) << 36 | rest, p}); }
    msort(L.p, L.n, [](const Tree& a, const Tree& b) { return a.key < b.key; }); float* rec = anew<float>(L.n * 12); Block* blk = anew<Block>(L.n + 1);
    for (int s = 0, at = 0; s < nLook * 3; s++) { const bool far = s >= nLook * 2; const int v0 = far ? s - nLook * 2 : s >> 1;
      Draw D = {}; D.a = v0; D.b = far ? 2 : s & 1; D.rec = rec + at * 12; D.blk = blk; const Look& l = look[v0]; empty(D.box); Block all, b; all.clear(0); b.n = 0; int w = -1; const float up = 1.2f;
      const bool twiggy = (s & 1) && !far && by > 0 && twigs >> v0 & 1; /* (within `by` its twigs take over) */
      for (; at < L.n && (int)(L[at].key >> 36) == s; at++) { if (D.n >= MOST) continue; const float* p = L[at].t; float* o = rec + at * 12; const double z = p[3]; written(p, o); o[9] = far ? (float)swap : twiggy ? (float)by : 0; o[10] = (float)(twiggy ? by * TWIG_BAND : band); o[11] = !far && swap && mids >> v0 & 1 ? 1 : (float)tallness(l, p[3]);
        const float R = l.bR * p[3] * up + 2, my2 = p[1] + l.bY * p[3]; all.take(p[0], my2, p[2], R); { const int v = (int)(L[at].key >> 32 & 15); if (!b.n || v != w || b.n >= 16) { if (b.n) blk[D.nb++] = b; b.clear(D.n); w = v; } b.take(p[0], my2, p[2], R); } D.n++; }
      if (b.n) blk[D.nb++] = b; blk += D.nb; if (D.n) memcpy(D.box, all.b, 24); V.push(D);
    }
    return V.n;
  }

  // ---- what runs into them. the first at or after the k-th of the cell at (x, z) whose crown p is in; -1 none
  int hit(double x, double y, double z, int k) const {
    const Cell* c = cellAt((int)fl(x / CELL), (int)fl(z / CELL)); if (!c || !c->d) return -1;
    for (const int n = count(*c); k < n; k++) { const float* p = c->d + k * STRIDE; const Look& l = look[(int)p[4]]; if (!l.hit) continue; const double a = x - p[0], b = z - p[2], s = p[3], r = hi(1.2, l.R * s * 0.5); if (a * a + b * b > r * r || !(y > p[1] && y < p[1] + l.H * s)) continue; return k; }
    return -1;
  }
  // the trunks within r of (x, z): x, y, z, radius, height, its cell, its number there
  void trunks(double x, double z, double r, Vec<double>& V) const {
    for (int i = (int)fl((x - r) / CELL); i <= (int)fl((x + r) / CELL); i++) for (int j = (int)fl((z - r) / CELL); j <= (int)fl((z + r) / CELL); j++) if (const Cell* c = cellAt(i, j)) if (c->d) for (int k = 0, n = count(*c); k < n; k++) {
      const float* p = c->d + k * STRIDE; const Look& l = look[(int)p[4]]; if (!l.hit) continue; const double a = p[0] - x, b = p[2] - z, s = p[3], t = lo2(0.5, hi(0.12, l.R * s * 0.07)); if (a * a + b * b > (r + t) * (r + t) || l.H * s < 1) continue; double* w = V.add(8); w[0] = p[0]; w[1] = p[1]; w[2] = p[2]; w[3] = t; w[4] = l.H * s; w[5] = i; w[6] = j; w[7] = k; }
  }
};

// ---- the grass round the camera: 16 m cells (kern/woods.h grass), each kind (tufts, flowers, ferns) with its records in the renderer's buffers in pages of a
// fixed size, so that coming to a new cell sends that cell and nothing else; which pages are drawn is their blocks
struct Plot { i32 ci, cj, on, have, job, no, n[3]; float b[3][6]; float* rec; }; // (rec: the two grasses' records, for their shapes near by)
struct Page { i32 of, n; }; // (whose: a plot's place, -1 nobody's)
struct Lawn {
  enum { M = 32, TUFT = 12 }; Plot P[M * M]; Row<Page> pg[3]; i32 size[3], subs[3], low[3], dirty, ai, aj; double R, x, z; i32 moved; Row<i32> out; Row<Send> sends; // (size: records a page; subs: pages a draw; low: no page free before it)
  Plot& at(int i, int j) { return P[(i & (M - 1)) * M + (j & (M - 1))]; }
  static double gap(int i, int j, double x, double z) { const double a = hi(0, ab((i + 0.5) * 16 - x) - 8), b = hi(0, ab((j + 0.5) * 16 - z) - 8); return a * a + b * b; }
  void unsent() { for (int k = 0; k < sends.n; k++) hfree(sends.p[k].rec); sends.n = 0; }
  void drop(Plot& c) { if (c.have) for (int k = 0; k < 3; k++) { const int me = (i32)(&c - P); for (int p = 0; p < pg[k].n; p++) if (pg[k].p[p].of == me) { pg[k].p[p].of = -1; if (p < low[k]) low[k] = p; } } hfree(c.rec); c.rec = 0; c.on = c.have = c.job = 0; dirty = moved = 1; }
  // the camera now: what's far let go; out: the cells wanted, nearest first
  int look(double X, double Z, double r) {
    x = X; z = Z; if (r != R) { R = r; dirty = 1; } const int ci = (int)fl(x / 16), cj = (int)fl(z / 16), n = (int)__builtin_ceil(R / 16); if (ci != ai || cj != aj) { ai = ci; aj = cj; dirty = 1; } const double keep = (R + 16) * (R + 16); for (Plot& c : P) if (c.on && gap(c.ci, c.cj, x, z) > keep) drop(c);
    areset(); Vec<Q> V; for (int i = ci - n; i <= ci + n; i++) for (int j = cj - n; j <= cj + n; j++) { const double d = gap(i, j, x, z); if (d > R * R) continue; Plot& c = at(i, j); if (!c.on || c.ci != i || c.cj != j) { if (c.on) drop(c); c = {}; c.ci = i; c.cj = j; c.on = 1; } if (!c.have && !c.job) V.push({d, (i32)(&c - P)}); }
    msort(V.p, V.n, [](const Q& a, const Q& b) { return a.d < b.d; }); out.n = 0; for (int k = 0; k < V.n; k++) out.push(V[k].k); return out.n;
  }
  // a cell's, made (n of each kind, their records one kind after another, their boxes): in pages, to be sent
  void put(Plot& c, const i32* n, const float* rec, const float* b) {
    c.have = 1; c.job = 0; dirty = moved = 1; memcpy(c.b, b, 72); { const int m = n[0] + n[1]; hfree(c.rec); c.rec = m ? (float*)halloc(m * TUFT * 4) : 0; if (m) memcpy(c.rec, rec, m * TUFT * 4); } for (int k = 0; k < 3; k++) { c.n[k] = n[k]; for (int f = 0; f < n[k]; f += size[k]) { int p = low[k]; while (p < pg[k].n && pg[k].p[p].of >= 0) p++; if (p == pg[k].n) pg[k].push({}); low[k] = p + 1; const int m = n[k] - f < size[k] ? n[k] - f : size[k]; pg[k].p[p] = {(i32)(&c - P), m}; float* q = (float*)halloc(m * TUFT * 4); memcpy(q, rec + f * TUFT, m * TUFT * 4); sends.push({k, p, m, q}); } rec += n[k] * TUFT; }
  }
  // a grass's (k: 0 short, 1 long) records within N of the camera, by squares of 4 m, a block each (so that only those in view are drawn)
  void close(int k, double N, Vec<float>& out, Vec<Block>& blk) const {
    enum { S = 32 }; const int i0 = (int)fl(x / 4) - S / 2, j0 = (int)fl(z / 4) - S / 2; Vec<Q> V; Vec<const float*> at;
    for (const Plot& c : P) if (c.on && c.rec && c.n[k] && gap(c.ci, c.cj, x, z) < N * N) { const float* r = c.rec + (k ? c.n[0] * TUFT : 0); for (int q = 0; q < c.n[k]; q++, r += TUFT) { const double a = r[0] - x, b = r[2] - z; if (a * a + b * b > N * N) continue; const int i = (int)fl(r[0] / 4.) - i0, j = (int)fl(r[2] / 4.) - j0; if (i < 0 || j < 0 || i >= S || j >= S) continue; V.push({(double)(i * S + j), at.n}); at.push(r); } }
    msort(V.p, V.n, [](const Q& a, const Q& b) { return a.d < b.d; });
    for (int q = 0; q < V.n; q++) { const float* r = at[V[q].k]; if (!q || V[q].d != V[q - 1].d) { Block b; b.first = q; b.n = 0; for (int e = 0; e < 3; e++) { b.b[e] = 1e30f; b.b[e + 3] = -1e30f; } blk.push(b); } Block& b = blk[blk.n - 1]; b.n++; const float far = 1.1f + r[3]; for (int e = 0; e < 3; e++) { b.b[e] = (float)lo(b.b[e], r[e] - far); b.b[e + 3] = (float)hi(b.b[e + 3], r[e] + far); } memcpy(out.add(TUFT), r, TUFT * 4); }
  }
  // what's drawn of a kind: a block a page within reach, by draw (D.sub, D.m of them)
  void blocks(int k, Draw& D) {
    D = {}; empty(D.box); Vec<Block> K; int s = 0; for (int p = 0; p < pg[k].n; p++) { if (p % subs[k] == 0) { if (s == DRAWS) break; D.sub[s++] = K.n; } const Page& g = pg[k].p[p]; if (g.of < 0) continue; const Plot& c = P[g.of]; if (gap(c.ci, c.cj, x, z) > R * R) continue; Block b; b.first = p % subs[k] * size[k]; b.n = g.n; memcpy(b.b, c.b[k], 24); K.push(b); grow(D.box, b); D.n += g.n; }
    D.m = s; for (; s < DRAWS; s++) D.sub[s] = K.n; D.blk = K.p; D.nb = K.n;
  }
};
// ---- what JavaScript calls. O (game.cpp answer) carries what isn't a count; a list's address in O[0]
typedef Grove G;
template <class T> static T* fresh() { T* p = (T*)halloc(sizeof(T)); memset(p, 0, sizeof(T)); return p; }
// n: cells a side of the table, variants, most models, cells a tile's side; L: the variants
EX(grNew) G* grNew(const i32* n, const Look* L, double lo, double near) { G* g = fresh<G>(); g->N = n[0]; g->nLook = n[1]; g->most = n[2]; g->per = n[3]; g->lo = g->cut = lo; g->near = near; g->nx = 1e9; g->top = 1; g->C = (Cell*)halloc(g->N * g->N * sizeof(Cell)); memset(g->C, 0, g->N * g->N * sizeof(Cell)); g->look = (Look*)halloc(g->nLook * sizeof(Look)); memcpy(g->look, L, g->nLook * sizeof(Look)); g->usual = Grove::usualOf(L, g->nLook); return g; }
EX(grMid) void grMid(G* g, double mid) { g->mid = mid; g->nearDirty = 3; } // (from how far the middle models are drawn)
EX(grFree) void grFree(G* g) { g->clear(); for (int k = 0; k < g->land.n; k++) hfree(g->land.p[k].H); void* all[] = {g->C, g->look, g->street, g->live.p, g->front.p, g->out.p, g->gone.p, g->freeL.p, g->q.p, g->land.p, g}; for (void* p : all) hfree(p); }
EX(grStreet) void grStreet(G* g, const u8* at, int i0, int j0, int w) { hfree(g->street); g->street = (u8*)halloc(w * w); memcpy(g->street, at, w * w); g->si = i0; g->sj = j0; g->sw = w; }
EX(grTile) void grTile(G* g, int i, int j, double x0, double z0, double st, int segs, int n, const float* H) { g->tileIs(i, j, x0, z0, st, segs, n, H); }
EX(grPlan) void grPlan(G* g, double x, double z, double Rd, double Rf, double Rs) { g->plan(x, z, Rd, Rf, Rs); }
EX(grRedo) void grRedo(G* g, double x0, double z0, double x1, double z1) { g->redo(x0, z0, x1, z1); }
EX(grClear) void grClear(G* g) { g->clear(); }
EX(grFresh) void grFresh(G* g) { g->fresh(); }
static void tell(const Cell& c) { FL.O[0] = c.ci; FL.O[1] = c.cj; FL.O[2] = c.dist; FL.O[3] = c.want; FL.O[4] = c.only; FL.O[5] = c.no; FL.O[6] = c.tile; }
EX(grNext) int grNext(G* g) { const int k = g->next(); if (k >= 0) tell(g->C[k]); return k; } // (O: where, how far, dense, only its fixed ones, a worker couldn't)
EX(grSent) void grSent(G* g, int k, int job) { g->sent(k, job); }
EX(grBack) void grBack(G* g, int k, int job, int no) { Cell& c = g->C[k]; if (!c.on || c.job != job) return; if (no) c.no = 1; g->back(k); }
EX(grBackAll) void grBackAll(G* g) { for (int k = 0; k < g->live.n; k++) if (g->C[g->live.p[k]].job) g->back(g->live.p[k]); }
EX(grPut) int grPut(G* g, int k, int job, const float* D, int n, int nBase, int nRest, int dense, int only) { return g->put(k, job, D, n, nBase, nRest, dense, only); }
EX(grLeft) int grLeft(G* g, double d) { return g->left(d); }
EX(grBusy) int grBusy(G* g) { return g->dirt; }
// O: of the cells within D of (x, z) those not drawn yet, within Rd those not drawn dense; the cells with plants, their plants, the chunks drawn, what's in them
EX(grStats) void grStats(G* g, double x, double z, double D, double Rd) {
  double n[6] = {}; for (int k = 0; k < g->live.n; k++) { const Cell& c = g->C[g->live.p[k]]; const double d = g->off(c, x, z); n[0] += d <= D && !(c.d && c.shown); n[1] += d < Rd && !(c.d && c.shown && c.dense >= g->top); if (c.d) { n[2]++; n[3] += G::count(c); } }
  for (int k = 0; k < L1 * L1 + L2 * L2; k++) { const Lump& L = g->lumpNo(k); if (L.on) { n[4]++; n[5] += L.n; } } memcpy(FL.O, n, 48); }
// (for the tests and the diagnostics) the k-th cell there is: its slot, O: as grNext's, then grCellN: how many plants, of them in the far layer, near-only, dense; where they are; -1 none
EX(grCell) int grCell(G* g, int k) { if (k >= g->live.n) return -1; tell(g->C[g->live.p[k]]); return g->live.p[k]; }
EX(grCellN) void grCellN(G* g, int k) { const Cell& c = g->C[k]; FL.O[0] = (double)(uptr)c.d; FL.O[1] = c.n; FL.O[2] = c.nBase; FL.O[3] = c.nRest; FL.O[4] = c.dense; }

typedef Lawn N;
EX(lwNew) N* lwNew(const i32* size, const i32* subs) { N* l = fresh<N>(); memcpy(l->size, size, 12); memcpy(l->subs, subs, 12); l->ai = 1 << 30; return l; }
EX(lwFree) void lwFree(N* l) { for (Plot& c : l->P) hfree(c.rec); for (auto& p : l->pg) hfree(p.p); hfree(l->out.p); l->unsent(); hfree(l->sends.p); hfree(l); }
EX(lwClear) void lwClear(N* l) { for (Plot& c : l->P) if (c.on) l->drop(c); l->unsent(); }
// new ground is in over a box: what grew there is let go, to be made again
EX(lwRedo) void lwRedo(N* l, double x0, double z0, double x1, double z1) { for (Plot& c : l->P) if (c.on && c.ci * 16 < x1 + 1 && c.ci * 16 + 16 > x0 - 1 && c.cj * 16 < z1 + 1 && c.cj * 16 + 16 > z0 - 1) l->drop(c); }
EX(lwLook) int lwLook(N* l, double x, double z, double R) { const int n = l->look(x, z, R); FL.O[0] = (double)(uptr)l->out.p; FL.O[1] = l->dirty; return n; }
EX(lwCell) void lwCell(N* l, int k) { const Plot& c = l->P[k]; FL.O[0] = c.ci; FL.O[1] = c.cj; FL.O[2] = c.no; }
EX(lwSent) void lwSent(N* l, int k, int job) { l->P[k].job = job; }
EX(lwBack) void lwBack(N* l, int k, int job, int no) { Plot& c = l->P[k]; if (c.on && c.job == job) { c.job = 0; c.no = no; } }
EX(lwBackAll) void lwBackAll(N* l) { for (Plot& c : l->P) c.job = 0; }
EX(lwPut) int lwPut(N* l, int k, int job, const i32* n, const float* rec, const float* b) { Plot& c = l->P[k]; if (!c.on || c.have || c.job != job) return 0; l->put(c, n, rec, b); return 1; }
}
// (kern/hits.h: the session's, read by a World's module: these keep nothing of either's)
namespace game {
static int groveHit(const grove::Grove* g, V3 p, int k, i32* cell) { cell[0] = (i32)fl(p.x / woods::CELL); cell[1] = (i32)fl(p.z / woods::CELL); return g->hit(p.x, p.y, p.z, k); }
static void groveStems(const grove::Grove* g, double x, double z, double r, Vec<double>& V) { g->trunks(x, z, r, V); }
}
