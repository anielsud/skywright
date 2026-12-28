// The land past a place's core map (src/tiles.js runs it a slice at a time, src/fieldK.js holds its place): the streamed tiles round the
// camera, each with its heights and its baked maps; the far land beyond them out to the haze, one mesh of coarse cells in the order of
// their bearing (kern/farland.h draws it); which squares have a tile or are dry, for the far land and the water to leave out; and the
// sea floor's depths round the camera for the water. A tile is a quarter of the core's side, on one grid: the core is squares -2..1.
#pragma once
#include "tile.h"
struct Outer {
  static constexpr int AT = 16, HAVE = AT * AT, QUEUE = 512, BOXES = 512, SEA = 512, FAR_AT = 64, FAR = FAR_AT * FAR_AT, WANT = 2048, SECTORS = 64, BATCH = 16, ROWS = 32;
  static constexpr double REACH = 4.3; // (tiles, from the camera to a tile's middle)
  struct Tile { i32 i, j, lod, segs, n; u8 on, land, any, stale; float* H; }; // (n: points a side; any: some of it above the water; land: all of it well above)
  struct Ask { i32 i, j, lod, again; double d; }; // (again: its ground has got better since it was built)
  struct Cell { i32 i, j, segs, land; float lo, hi; float* y; u8 (*nrm)[4]; u8 (*col)[4]; }; // (its points only: where they lie and its skirts are worked out as it goes into the mesh)
  struct Far { i32 i, j, segs, sec; double d; };
  struct Sector { i32 start, count; double b[6]; };
  struct River { double ax, az, ah, aw, bx, bz, bh, bw; };
  const Place* P; Geo* geo; double T, wl, texel; i32 texR, maxR, R, M; // (texel: the core's bake, m; texR: texels a side at full detail; R: the far land's reach, tiles; M: the mask's side)
  const float* core; i32 N, nRiv; double half, step; const River* riv;
  // the tiles
  Tile have[HAVE]; Ask q[QUEUE]; i32 nq, nGone, looked; double lx, lz; i32 gone[HAVE][2];
  struct { i32 on, stage, row, stale, pad; double st; Ask a; Tile t; } job; float* Hp; u8 *alb, *nor;
  bool moved; // (a tile built or gone since the sea floor was last made)
  // the running of it: this frame's share, and where the trees were last told of the tiles
  Budget budget; bool fresh, told; double tx, ty, tz; // (fresh: tiles built or gone that the trees haven't been told of)
  // the sea floor
  FarWater out; u16 *sea, *whole; /* (whole: the last one made, what the renderer reads while the next is on its way) */ bool seaIs; double sx, sz; i32 nBox, row; bool seaJob, seaAll; double box[BOXES][4], sBox[BOXES][4]; i32 nsBox, di, dj; double ox, oz;
  // the far land
  Cell* cell[FAR]; Far want[WANT]; i32 nWant, at, stage, built, ci, cj, centred; double cx, cz, dirty; u8 *mask, *dry; i32 mi, mj, masked, maskMoved;
  i32 nv, nix; u8* mesh; float* pos; u8 *nrm, *col; i16* cel; u32* idx; Sector sec[SECTORS];
  i32 walls; // (the far land is a desert's rock: up to four times the points a side where it is nearest, for its walls. Last: tools/test/builtk.js reads what is before it by where it lies)

  void init() { memset((void*)this, 0, sizeof *this); centred = 0; }
  void ready() { // (once its numbers are in)
    R = maxR; M = 2 * (maxR + 3) + 1; mask = (u8*)halloc((u32)(M * M)); dry = (u8*)halloc((u32)(M * M)); memset(mask, 0, (u32)(M * M)); memset(dry, 0, (u32)(M * M));
    int most = 0; for (int lod = 1; lod <= 4; lod *= 2) { const int r = texR / lod, w = r + 1 + 2 * padOf(T / r); if (w > most) most = w; } Hp = (float*)halloc((u32)(most * most) * 4); alb = (u8*)halloc((u32)((texR + 1) * (texR + 1)) * 4); nor = (u8*)halloc((u32)((texR + 1) * (texR + 1)) * 4); sea = (u16*)halloc(SEA * SEA * 2); whole = (u16*)halloc(SEA * SEA * 2); out = {}; out.sea = whole; out.side = SEA; out.span = span(); out.mask = mask; out.T = T; out.M = M;
  }
  void free() { for (Tile& t : have) hfree(t.H); hfree(job.t.H); for (Cell* c : cell) hfree(c); hfree(mask); hfree(dry); hfree(mesh); hfree(Hp); hfree(alb); hfree(nor); hfree(sea); hfree(whole); hfree((void*)core); hfree((void*)riv); }

  static bool inCore(int i, int j) { return i >= -2 && i <= 1 && j >= -2 && j <= 1; }
  Tile& slot(int i, int j) { return have[(j & (AT - 1)) * AT + (i & (AT - 1))]; } // (all within reach at once: 11 a side at most)
  Tile* tile(int i, int j) { Tile& t = slot(i, j); return t.on && t.i == i && t.j == j ? &t : 0; }
  int padOf(double st) const { return (int)hi(1, jround(10 * texel / st)) + 1; } // (texels round a bake: its wider shade's radius, one for the slopes)
  void changed(int i, int j) { moved = true; fresh = true; maskMoved = 1; if (nBox < BOXES) { double* b = box[nBox++]; b[0] = i * T - 1; b[1] = j * T - 1; b[2] = (i + 1) * T + 1; b[3] = (j + 1) * T + 1; } else seaAll = true; }
  void sortQ() { areset(); msort(q, nq, [](const Ask& a, const Ask& b) { return a.d < b.d; }); }

  // which tiles there should be, once the camera has gone a fifth of one: those too far go (gone: the page's to tell of), those missing or at another detail are queued, the nearest first
  void look(double x, double z) {
    nGone = 0; if (looked && hyp2(x - lx, z - lz) <= T * 0.2) return; looked = 1; lx = x; lz = z; const double ci = x / T, cj = z / T; auto far = [&](int i, int j) { return hyp2(i + 0.5 - ci, j + 0.5 - cj); };
    for (Tile& t : have) if (t.on && far(t.i, t.j) > REACH) { gone[nGone][0] = t.i; gone[nGone++][1] = t.j; changed(t.i, t.j); hfree(t.H); t.H = 0; t.on = 0; }
    if (job.on && far(job.a.i, job.a.j) > REACH) { hfree(job.t.H); job.t.H = 0; job.on = 0; }
    nq = 0; for (int i = (int)fl(ci - REACH); i <= (int)__builtin_ceil(ci + REACH); i++) for (int j = (int)fl(cj - REACH); j <= (int)__builtin_ceil(cj + REACH); j++) {
      if (inCore(i, j)) continue; const double d = far(i, j); if (d > REACH) continue; const int lod = d <= 1.6 ? 1 : d <= 2.6 ? 2 : 4; const Tile* t = tile(i, j); if (t && t->lod == lod && !t->stale) continue; if (job.on && job.a.i == i && job.a.j == j && job.a.lod == lod && !job.stale) continue;
      if (nq < QUEUE) q[nq++] = {i, j, lod, 0, d}; }
    sortQ();
  }
  // the ground in a box has better data now: its tiles made again, each in place when it's ready, and the far cells there
  void better(double x0, double z0, double x1, double z1, double now) {
    for (Tile& t : have) { const double X = t.i * T, Z = t.j * T; if (!t.on || t.stale || X > x1 || X + T < x0 || Z > z1 || Z + T < z0) continue; t.stale = 1; if (nq < QUEUE) q[nq++] = {t.i, t.j, t.lod, 1, looked ? hyp2(t.i + 0.5 - lx / T, t.j + 0.5 - lz / T) : 0}; }
    if (job.on) { const double X = job.a.i * T, Z = job.a.j * T; if (!(X > x1 || X + T < x0 || Z > z1 || Z + T < z0)) job.stale = 1; } sortQ(); // (being made from the old: again after)
    bool any = false; for (Cell*& c : cell) if (c && !(c->i * T > x1 || (c->i + 1) * T < x0 || c->j * T > z1 || (c->j + 1) * T < z0)) { hfree(c); c = 0; any = true; } if (any && !dirty) dirty = now;
  }
  int left() const { return (nq + (job.on ? 1 : 0)) * 2 + (seaJob || moved ? 1 : 0); } // (how many tiles there are to make, twice; and one for the sea floor)
  // squares nothing draws: too near for the far land to have, their tile not there yet (tiles are asked for from REACH on, so only a camera put down somewhere, or faster than they are made, sees any)
  int holes() const { if (!centred) return 0; int n = 0; for (int i = (int)fl(cx - 3); i <= (int)fl(cx + 3); i++) for (int j = (int)fl(cz - 3); j <= (int)fl(cz + 3); j++) { const Tile& t = have[(j & (AT - 1)) * AT + (i & (AT - 1))]; n += !inCore(i, j) && hyp2(i + 0.5 - cx, j + 0.5 - cz) < 2.5 && !(t.on && t.i == i && t.j == j); } return n; }
  // slices while the frame's share lasts: stops at a tile finished (2) or the sea floor's map (3) for the page to take, and goes on when called again; 0: the share spent, or nothing left
  int run(double x, double z) { while (budget.more()) { const int r = slice(x, z); if (r != 1) return r; } return 0; }
  int farRun() { int r = 1; while (r == 1 && budget.more()) r = farSlice(); return r; }
  // whether the trees are to be told of the tiles now: every 40 m, and at once when the tiles have changed and no more are about to
  bool trees(double x, double y, double z) {
    if (fresh && left() < 2) { fresh = false; told = false; } const double a = tx - x, b = ty - y, c = tz - z; if (told && a * a + b * b + c * c <= 40.0 * 40) return false; told = true; tx = x; ty = y; tz = z; return true;
  }
  // one slice of what there is to do, the camera at x, z: 0 nothing, 1 some done, 2 a tile finished (job.t, its maps in alb and nor), 3 the sea floor's map
  int slice(double x, double z) {
    if (job.on) return part(); if (seaJob) return seaRows();
    if (nq) { const Ask a = q[0]; memmove(q, q + 1, (u32)--nq * sizeof(Ask)); const Tile* t = tile(a.i, a.j); if (t ? t->lod == a.lod && !t->stale : a.again) return 1; /* (made already, or gone since) */ job.on = 1; job.stage = job.row = job.stale = 0; job.a = a; return part(); }
    if (moved) { moved = false; seaStart(x, z); return seaRows(); } return 0;
  }
  // a real river narrower than the points' spacing (Low: ~115 m) would fall between them and fill in: a point within a step of one is cut down below its water, so
  // every triangle over it is too: the channel is always there to see and to float in (at Low it reads wider than it is). realworld.js waterAt: a stretch counts in the 100 m squares it was put in
  void rivers(float* H, int n, double x0, double z0, double st) const {
    for (int k = 0; k < n * n; k++) { const double x = x0 + (k % n) * st, z = z0 + (k / n) * st, cx = fl(x / 100), cz = fl(z / 100); double bd = INF, w = 0; if (k % n == 0 && !near(x0, z, x0 + T, z)) { k += n - 1; continue; }
      for (int q = 0; q < nRiv; q++) { const River& r = riv[q]; const double m = hi(r.aw, r.bw) + 20; if (cx < fl((lo(r.ax, r.bx) - m) / 100) || cx > fl((hi(r.ax, r.bx) + m) / 100) || cz < fl((lo(r.az, r.bz) - m) / 100) || cz > fl((hi(r.az, r.bz) + m) / 100)) continue;
        const double dx = r.bx - r.ax, dz = r.bz - r.az, l2 = dx * dx + dz * dz, t = clampd(((x - r.ax) * dx + (z - r.az) * dz) / (l2 ? l2 : 1), 0, 1), d = hyp2(r.ax + dx * t - x, r.az + dz * t - z); if (d < r.aw + (r.bw - r.aw) * t + st && d < bd) { bd = d; w = r.ah + (r.bh - r.ah) * t; } }
      if (bd < INF && H[k] > w - 1) H[k] = (float)(w - 1); }
  }
  bool near(double x0, double z0, double x1, double z1) const { for (int q = 0; q < nRiv; q++) { const River& r = riv[q]; const double m = hi(r.aw, r.bw) + 220; if (lo(r.ax, r.bx) - m <= x1 && hi(r.ax, r.bx) + m >= x0 && lo(r.az, r.bz) - m <= z1 && hi(r.az, r.bz) + m >= z0) return true; } return false; }
  // a slice of the tile in hand: its points; the heights its maps are baked from, some rows at a time, with a margin so that shade and slopes run on across its edges (and into the core); slopes and shade; the photos' colours, some rows at a time
  int part() {
    Tile& t = job.t; const int R = texR / job.a.lod, n = R / 2 + 1, W = R + 1; const double st = T / R, x0 = job.a.i * T, z0 = job.a.j * T; const int pad = padOf(st), PW = W + 2 * pad;
    switch (job.stage) {
      case 0: {
        hfree(t.H); t = {job.a.i, job.a.j, job.a.lod, n - 1, n, 1, 0, 0, 0, (float*)halloc((u32)(n * n) * 4)}; float* H = t.H; grid(P, x0, z0, 2 * st, 2 * st, 0, 0, n, n, 0, wl, 0, 0, H); if (nRiv) rivers(H, n, x0, z0, 2 * st);
        float l = (float)INF; for (int k = 0; k < n * n; k++) { if (H[k] > wl + 0.5) t.any = 1; if (H[k] < l) l = H[k]; } t.land = l > wl + 20; job.stage = 1; job.row = 0; return t.any ? 1 : done(); } // (open water: nothing to draw, the sea covers it)
      case 1: { const int m = (int)lo(ROWS, PW - job.row); grid(P, x0, z0, st, st, -pad, job.row - pad, PW, m, 0, wl, 0, 0, Hp + job.row * PW); if ((job.row += m) < PW) return 1; for (int b = 0; b < n; b++) for (int a = 0; a < n; a++) Hp[(b * 2 + pad) * PW + a * 2 + pad] = t.H[b * n + a]; job.stage = 2; return 1; } // (every other one the mesh's own)
      case 2: maps(Hp, R, pad, st, (int)hi(1, jround(2 * texel / st)), (int)hi(1, jround(10 * texel / st)), nor, alb); job.stage = 3; job.row = 0; return 1;
      default: { const int e = (int)lo(W, job.row + ROWS); u8* A = alb; areset(); coloursTo(P, x0, z0, st, W, job.row, e, [A](int k, const double* c) { for (int o = 0; o < 3; o++) A[k * 4 + o] = (u8)lo(255, c[o] * 255); }); return (job.row = e) < W ? 1 : done(); }
    }
  }
  int done() { Tile &t = job.t, &s = slot(t.i, t.j); hfree(s.H); s = t; t.H = 0; job.on = 0; changed(s.i, s.j); if (job.stale) { s.stale = 1; if (nq < QUEUE) { q[nq++] = job.a; q[nq - 1].again = 1; } } return 2; }

  // ---- the sea floor round the camera, for the water's shallows and surf past the core: half floats above the water's level (finest near it: at the shore), ~92 m a texel, about
  // the core's own. Its corner on whole texels, ~2 km steps; made again as a tile comes or goes: only the texels new to it or on a tile that changed
  static u16 half16(double v) { v = hi(-65504, lo(65504, v)); const float f = (float)v; u32 b; memcpy(&b, &f, 4); const int e = (int)((b >> 23) & 255) - 127; const u32 s = (b >> 16) & 0x8000, m = b & 0x7fffff; if (e < -27) return (u16)s; if (e < -14) return (u16)(((0x400 >> (-e - 14)) | s) + (m >> (-e - 1))); if (e <= 15) return (u16)((((u32)(e + 15) << 10) | s) + (m >> 13)); return (u16)(s | 0x7c00); }
  static double tri(const float* H, int W, double fx, double fz) { const int a = (int)fx, b = (int)fz; const double u = fx - a, v = fz - b, A = H[b * W + a], B = H[(b + 1) * W + a], C = H[(b + 1) * W + a + 1], D = H[b * W + a + 1]; return u + v <= 1 ? A + (D - A) * u + (B - A) * v : C + (B - C) * (1 - u) + (D - C) * (1 - v); }
  double span() const { return T * 8.6; }
  void seaStart(double x, double z) {
    const double tx = span() / SEA, st = jround(2000 / tx) * tx; ox = jround(x / st) * st - span() / 2; oz = jround(z / st) * st - span() / 2; di = seaIs && !seaAll ? (i32)clampd(jround((ox - sx) / tx), -SEA, SEA) : SEA; dj = seaIs && !seaAll ? (i32)clampd(jround((oz - sz) / tx), -SEA, SEA) : 0;
    memcpy(sBox, box, (u32)nBox * 32); nsBox = nBox; nBox = 0; seaAll = false; row = 0; seaJob = true; const int w = SEA - (di < 0 ? -di : di);
    if (w > 0 && (di || dj)) for (int k = 0; k < SEA; k++) { const int j = dj >= 0 ? k : SEA - 1 - k, f = j + dj; if (f >= 0 && f < SEA) memmove(sea + j * SEA + (di < 0 ? -di : 0), sea + f * SEA + (di > 0 ? di : 0), (u32)w * 2); }
  }
  int seaRows() {
    const double tx = span() / SEA; const int e = row + ROWS; u8 keep[SEA];
    for (; row < e; row++) { const double z = oz + (row + 0.5) * tx; const bool in = row + dj >= 0 && row + dj < SEA; for (int i = 0; i < SEA; i++) keep[i] = in && i + di >= 0 && i + di < SEA;
      if (in) for (int b = 0; b < nsBox; b++) { const double* B = sBox[b]; if (z < B[1] || z >= B[3]) continue; for (int i = (int)hi(0, fl((B[0] - ox) / tx - 0.5)), l = (int)lo(SEA, (B[2] - ox) / tx + 2); i < l; i++) { const double x = ox + (i + 0.5) * tx; if (x >= B[0] && x < B[2]) keep[i] = 0; } }
      const Tile* t = 0; int ti = 1 << 30; const int tj = (int)fl(z / T);
      for (int i = 0; i < SEA; i++) { if (keep[i]) continue; const double x = ox + (i + 0.5) * tx, hx = (x + half) / step, hz = (z + half) / step; double h; if (hx >= 0 && hz >= 0 && hx < N && hz < N) h = tri(core, N + 1, hx, hz);
        else { const int a = (int)fl(x / T); if (a != ti) { ti = a; t = tile(a, tj); } if (t) { const double top = t->segs - 1e-6, s = T / t->segs; h = tri(t->H, t->n, lo(top, hi(0, (x - t->i * T) / s)), lo(top, hi(0, (z - t->j * T) / s))); } else h = heightAt(P, x, z); }
        sea[row * SEA + i] = half16(h - wl); } }
    if (row < SEA) return 1; seaJob = false; seaIs = true; sx = ox; sz = oz; memcpy(whole, sea, SEA * SEA * 2); out.x = sx; out.z = sz; out.seaVer++; return 3;
  }

  // ---- the far land: cells a tile's size, 8 (a desert's 32, then 16), 4 or 2 quads a side further out, in one mesh. now: ms. Returns 1 while there's some to do, or 2: its mesh is new
  int farLook(double x, double z, double now) {
    const int i = (int)fl(x / T), j = (int)fl(z / T); const bool go = !centred || ci != i || cj != j; if (!go && !(dirty && !stage && now - dirty > 1500)) return stage ? 1 : 0; // (better ground: one time for all of it, 1.5 s on at the soonest, never cutting into one in hand)
    if (go) { ci = i; cj = j; centred = 1; } else dirty = 0; cx = x / T; cz = z / T; nWant = at = 0; stage = 1;
    for (int a = (int)fl(cx - R); a <= (int)__builtin_ceil(cx + R); a++) for (int b = (int)fl(cz - R); b <= (int)__builtin_ceil(cz + R); b++) { if (inCore(a, b)) continue; const double d = hyp2(a + 0.5 - cx, b + 0.5 - cz); if (d > R || d < 2.5) continue; /* (the nearest ring always has its tiles) */ if (nWant < WANT) want[nWant++] = {a, b, walls && d <= 6.2 ? 32 : d <= 7.5 ? walls ? 16 : 8 : d <= 13 ? 4 : 2, 0, d}; }
    areset(); msort(want, nWant, [](const Far& a, const Far& b) { return a.d < b.d; }); if (!built) while (farSlice() != 2) {} else return 1; return 2; // (the first is part of loading: at once)
  }
  Cell*& cellAt(int i, int j) { return cell[(j & (FAR_AT - 1)) * FAR_AT + (i & (FAR_AT - 1))]; }
  bool has(const Far& f) { const Cell* c = cellAt(f.i, f.j); return c && c->i == f.i && c->j == f.j && c->segs == f.segs; }
  int farSlice() { if (!stage) return 0; int n = 0; for (; at < nWant && n < BATCH; at++) if (!has(want[at])) { make(want[at]); n++; } if (at < nWant || n) return 1; merge(); stage = 0; built = 1; return 2; }
  static double linear(double c) { return c < 0.04045 ? c * 0.0773993808 : fpow(c * 0.9478672986 + 0.0521327014, 2.4); }
  void make(const Far& f) {
    Cell*& c = cellAt(f.i, f.j); const int s = f.segs, n = s + 1, W = n + 2; if (c && c->segs != s) { hfree(c); c = 0; } if (!c) { c = (Cell*)halloc((u32)sizeof(Cell) + (u32)(n * n) * 12); c->y = (float*)(c + 1); c->nrm = (u8(*)[4])(c->y + n * n); c->col = c->nrm + n * n; } Cell& q = *c; const double st = T / s, x0 = f.i * T, z0 = f.j * T; q.i = f.i; q.j = f.j; q.segs = s; q.land = 1; q.lo = (float)INF; q.hi = (float)-INF;
    float H[35 * 35]; if (geo) geo->zMax = s >= 4 ? 8 : 6; /* (no finer than it needs, z8 ~420 m, z6 ~1.7 km a pixel: what comes for the ground nearby never has it made again) */ grid(P, x0, z0, st, st, -1, -1, W, W, 0, __builtin_nan(""), 0, 0, H);
    areset(); coloursTo(P, x0, z0, st, n, 0, n, [&q](int k, const double* v) { for (int o = 0; o < 3; o++) q.col[k][o] = (u8)lo(255, jround(linear(v[o]) * 255)); q.col[k][3] = 0; }); if (geo) geo->zMax = 10; // (the tiles' bytes are read as sRGB, a touch brighter, with a shade of ~0.9: it comes to the same)
    for (int b = 0; b < n; b++) for (int a = 0; a < n; a++) { const int k = b * n + a, p = (b + 1) * W + a + 1; const double h = H[p], x = (double)H[p - 1] - H[p + 1], y = 2 * st, z = (double)H[p - W] - H[p + W], l = 1 / sq(x * x + y * y + z * z);
      if (h < wl + 20) q.land = 0; const float v = q.y[k] = (float)(h < wl ? lo(h, wl - 100) : h); /* (under the sea: well under, or the coast would flicker from afar) */ if (v < q.lo) q.lo = v; if (v > q.hi) q.hi = v; i8* N = (i8*)q.nrm[k]; N[0] = (i8)jround(x * l * 127); N[1] = (i8)jround(y * l * 127); N[2] = (i8)jround(z * l * 127); N[3] = 0; }
  }
  static int edge(int e, int m, int n) { return e == 0 ? m : e == 1 ? (n - 1) * n + m : e == 2 ? m * n : m * n + n - 1; }
  // every cell wanted, in the order of its bearing, each with curtains down from its edges (against the cracks to a coarser one)
  void merge() {
    i32 n[SECTORS + 1] = {}; nv = nix = 0;
    for (int k = 0; k < nWant; k++) { Far& f = want[k]; if (!has(f)) make(f); const double t = jatan2(f.j + 0.5 - cz, f.i + 0.5 - cx) / (2 * 3.141592653589793) + 1; f.sec = (i32)lo(SECTORS - 1, fl((t - fl(t)) * SECTORS)); n[f.sec + 1]++; const int s = f.segs, m = s + 1; nv += m * m + 4 * m; nix += s * s * 6 + 4 * s * 12; } // (dropped while the others were made: again here)
    areset(); Far* w = anew<Far>((u32)nWant); hfree(mesh); mesh = (u8*)halloc((u32)nv * 24 + (u32)nix * 4); pos = (float*)mesh; nrm = mesh + nv * 12; col = nrm + nv * 4; cel = (i16*)(col + nv * 4); idx = (u32*)(cel + nv * 2); /* (kept till it's taken: farTaken) */ for (int s = 0; s < SECTORS; s++) n[s + 1] += n[s]; for (int k = 0; k < nWant; k++) w[n[want[k].sec]++] = want[k];
    for (Sector& s : sec) s = {0, 0, {INF, INF, INF, -INF, -INF, -INF}}; memset(dry, 0, (u32)(M * M)); const int h = (M - 1) / 2; mi = (i32)fl(cx) - h; mj = (i32)fl(cz) - h; masked = 1; maskMoved = 1; u32 v = 0, q = 0; u8* keep = azero<u8>(FAR);
    for (int k = 0; k < nWant; k++) { const Far& f = w[k]; const Cell& c = *cellAt(f.i, f.j); keep[&cellAt(f.i, f.j) - cell] = 1; const int s = f.segs, m = s + 1; const double st = T / s, x0 = f.i * T, z0 = f.j * T, drop = st * 0.5 + 100; if (c.land) dry[(f.j - mj) * M + f.i - mi] = 1;
      Sector& S = sec[f.sec]; if (!S.count) S.start = (i32)q; const u32 q0 = q; double* b = S.b; b[0] = lo(b[0], x0); b[1] = lo(b[1], c.lo - drop); b[2] = lo(b[2], z0); b[3] = hi(b[3], (f.i + 1) * T); b[4] = hi(b[4], c.hi); b[5] = hi(b[5], (f.j + 1) * T);
      auto point = [&](u32 at, int p, double down) { float* o = pos + at * 3; o[0] = (float)(x0 + (p % m) * st); o[1] = (float)(c.y[p] - down); o[2] = (float)(z0 + (p / m) * st); memcpy(nrm + at * 4, c.nrm[p], 4); memcpy(col + at * 4, c.col[p], 4); cel[at * 2] = (i16)f.i; cel[at * 2 + 1] = (i16)f.j; };
      for (int p = 0; p < m * m; p++) point(v + (u32)p, p, 0); for (int e = 0; e < 4; e++) for (int a = 0; a < m; a++) point(v + (u32)(m * m + e * m + a), edge(e, a, m), drop);
      for (int j = 0; j < s; j++) for (int i = 0; i < s; i++) { const u32 A = v + (u32)(j * m + i), B = A + (u32)m; u32* I = idx + q; I[0] = A; I[1] = B; I[2] = A + 1; I[3] = B; I[4] = B + 1; I[5] = A + 1; q += 6; }
      for (int e = 0; e < 4; e++) for (int a = 0; a < s; a++) { const u32 t0 = v + (u32)edge(e, a, m), t1 = v + (u32)edge(e, a + 1, m), s0 = v + (u32)(m * m + e * m + a), s1 = s0 + 1; const u32 I[12] = {t0, s0, t1, t1, s0, s1, t0, t1, s0, t1, s1, s0}; memcpy(idx + q, I, 48); q += 12; }
      v += (u32)(m * m + 4 * m); S.count += (i32)(q - q0); }
    for (int k = 0; k < FAR; k++) if (cell[k] && !keep[k]) { hfree(cell[k]); cell[k] = 0; }
  }
  // each square: drawn already, by the core or a tile (one all sea counts: the sea covers it), and dry land all over (then the water leaves it out). Whether it was made again
  bool remask() {
    if (!masked || !maskMoved) return false; maskMoved = 0; out.i = mi; out.j = mj; out.maskVer++;
    for (int b = 0; b < M; b++) for (int a = 0; a < M; a++) { const int i = mi + a, j = mj + b; const bool c = inCore(i, j); const Tile* t = c ? 0 : tile(i, j); mask[b * M + a] = (u8)(((c || t ? 2 : 0) + ((t ? t->land : !c && dry[b * M + a]) ? 1 : 0)) * 85); }
    return true;
  }
  // (a struggling tablet: a smaller reach; the cells it has stay)
  void reach(int r) { if (r != R) { R = r; centred = 0; } }
};

EX(ouNew) Outer* ouNew() { Outer* o = (Outer*)halloc(sizeof(Outer)); o->init(); return o; }
EX(ouSet) void ouSet(Outer* o, const Place* P, const double* d, const float* core, const Outer::River* riv, int nRiv) { o->P = P; o->geo = P->geo; o->T = d[0]; o->wl = d[1]; o->texel = d[2]; o->texR = (i32)d[3]; o->maxR = (i32)d[4]; o->N = (i32)d[5]; o->half = d[6]; o->step = d[7]; o->walls = d[8] != 0; o->core = core; o->riv = riv; o->nRiv = nRiv; o->ready(); }
EX(ouFree) void ouFree(Outer* o) { o->free(); hfree(o); }
EX(ouLook) int ouLook(Outer* o, double x, double z) { o->look(x, z); return o->nGone; }
EX(ouGone) const i32* ouGone(const Outer* o) { return o->gone[0]; }
EX(ouLeft) int ouLeft(const Outer* o) { return o->left(); }
EX(ouSlice) int ouSlice(Outer* o, double x, double z) { return o->slice(x, z); }
EX(ouBudget) void ouBudget(Outer* o, double ms, int units) { o->budget.set(ms, units); }
EX(ouRun) int ouRun(Outer* o, double x, double z) { return o->run(x, z); }
EX(ouFarRun) int ouFarRun(Outer* o) { return o->farRun(); }
EX(ouTrees) int ouTrees(Outer* o, double x, double y, double z) { return o->trees(x, y, z); }
EX(ouBetter) void ouBetter(Outer* o, double x0, double z0, double x1, double z1, double now) { o->better(x0, z0, x1, z1, now); }
// the tile just finished: 0 { i, j, lod, segs, points a side, land, any, where its heights are }, its maps; the sea floor's map; the far land's mesh, mask and sectors
EX(ouTile) const i32* ouTile(Outer* o) { static i32 r[11]; const Outer::Tile& t = o->slot(o->job.t.i, o->job.t.j); const i32 v[11] = {t.i, t.j, t.lod, t.segs, t.n, t.land, t.any, (i32)(uptr)t.H, (i32)(uptr)o->alb, (i32)(uptr)o->nor, t.stale}; memcpy(r, v, sizeof r); return r; }
EX(ouWater) const FarWater* ouWater(const Outer* o) { return &o->out; }
EX(ouSea) const u16* ouSea(const Outer* o, double* at) { at[0] = o->sx; at[1] = o->sz; at[2] = o->span(); return o->sea; }
EX(ouFar) int ouFar(Outer* o, double x, double z, double now) { return o->farLook(x, z, now); }
EX(ouFarSlice) int ouFarSlice(Outer* o) { return o->farSlice(); }
EX(ouFarMesh) const i32* ouFarMesh(const Outer* o) { static i32 r[8]; const i32 v[8] = {o->nv, o->nix, (i32)(uptr)o->pos, (i32)(uptr)o->nrm, (i32)(uptr)o->col, (i32)(uptr)o->cel, (i32)(uptr)o->idx, (i32)(uptr)o->sec}; memcpy(r, v, sizeof r); return r; }
EX(ouFarTaken) void ouFarTaken(Outer* o) { hfree(o->mesh); o->mesh = 0; }
EX(ouMask) int ouMask(Outer* o, i32* at) { const bool n = o->remask(); at[0] = o->mi; at[1] = o->mj; at[2] = o->M; at[3] = (i32)(uptr)o->mask; return n; }
EX(ouReach) void ouReach(Outer* o, int r) { o->reach(r); }

// ---- the ground anywhere, a point at a time, for the World's module: it calls these itself (src/worldK.js hands it them), when it is past its own grids
struct Here { Place P; const Outer* o; }; // (o: the outer tiles, once there are some)
EX(hereNew) Here* hereNew(const Place* P) { Here* h = (Here*)halloc(sizeof(Here)); h->P = *P; h->o = 0; return h; }
EX(hereTiles) void hereTiles(Here* h, const Outer* o) { h->o = o; }
EX(hereFree) void hereFree(Here* h) { hfree(h); }
// a built tile's height where there is one (as it's drawn), else the place's
EX(hereOut) double hereOut(const Here* h, double x, double z) {
  if (h->o) { const double T = h->o->T; const int i = (int)fl(x / T), j = (int)fl(z / T); if (const Outer::Tile* t = const_cast<Outer*>(h->o)->tile(i, j)) if (t->H) return tileHeight(t->H, i * T, j * T, T / t->segs, t->segs, t->n, x, z); }
  return heightAt(&h->P, x, z);
}
EX(hereLand) double hereLand(const Here* h, double x, double z) { return heightAt(&h->P, x, z); }
EX(hereRaw) double hereRaw(const Here* h, double x, double z) { return levelled(h->P.lev, x, z, heightAt(&h->P, x, z)); }
