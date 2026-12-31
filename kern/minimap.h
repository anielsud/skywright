// The map in the corner of the screen (src/maptiles.js, hud.js; the cockpits' screens show it too): small pictures of the ground on the outer
// tiles' grid (a quarter of the core's side; the core is squares -2..1), made round the plane as it flies, so that the map unrolls wherever it goes. A pixel is what the
// landscape is made from at that point: the photos' colour, or by depth the colour the sea has seen from straight above. No tile of land is ever
// built for it. The core's have the airport's infield and the runways on top. A slice (some rows of one tile) at a time, the nearest first and ahead along the
// way: coarse, then in full. The sheet is those round the plane side by side, one picture, so that no seam shows between them.
#pragma once
struct Minimap {
  static constexpr int PX = 64, COARSE = 32, KEEP = 96, ROWS = 8, BYTES = PX * PX * 4, DEEP = 128; // (pixels a side: in full, ~86 m each, and at first; KEEP: tiles kept, 16 kB each; DEEP: steps of depth, half a metre each)
  static constexpr double RANGE = 12000, AHEAD = 8, AHEAD_MAX = 15000, FADE = 110; // (m: the widest view, half its side; s and m looked ahead; how far in the infield's colour is all there: airportGround.js)
  struct Tile { i32 i, j, res, used, stale; u8* px; }; // (res: 0 none yet; used: when last wanted; stale: its ground has got better)
  struct Want { i32 i, j, at, view; double d; }; // (at: which of the tiles it is, -1 none; view: in the widest view now, not only ahead)
  // what the page reads: where the sheet's corner is, its side (m, pixels), which version, the part of it not yet taken (x0, y0, x1, y1), its pixels
  double x0, z0, span; i32 side, ver, news[4]; u8* sheet;
  const Place* P; double T, wl, len, tint[3]; const float* core[2]; i32 n, nWay; double way[4], parts[8][4]; i32 nParts; u8 water[DEEP][3]; // (core: its heights at the pixels' middles, coarse and in full; n: tiles a side; way: the runways' x; parts: the levelled ground)
  game::Row<Tile> tiles; game::Row<Want> list; i32 frame, begun, oi, oj, laid; double ax, az; // (ax, az: where the plane was when the list was made; oi, oj: the sheet's corner tile)
  struct { i32 on, i, j, res, row, redo; } job; u8 px[BYTES]; // (redo: its ground got better meanwhile)

  static bool inCore(int i, int j) { return i >= -2 && i <= 1 && j >= -2 && j <= 1; }
  int find(int i, int j) const { for (int q = 0; q < tiles.n; q++) if (tiles.p[q].i == i && tiles.p[q].j == j) return q; return -1; }

  // the sea's colours: shallow to deep, the bed showing through the shallows, red taken out of it first (gfx/materials/water_low.mat), and some of the sky it reflects
  void ready(const i32* hex) {
    static constexpr double K[3] = {0.38, 0.072, 0.05}, SKY[3] = {0.6, 0.73, 0.84}; auto part = [&](int h, int c) { return Outer::linear((hex[h] >> (16 - 8 * c) & 255) / 255.0); };
    for (int q = 0; q < DEEP; q++) { const double d = q * 0.5, k = 1 - fexp(-d * 0.09); for (int c = 0; c < 3; c++) { const double deep = part(0, c), sh = part(1, c), t = fexp(-K[c] * d * 2), v = part(2, c) * 0.9 * t + (sh * 0.55 * (1 - k) + (sh + (deep - sh) * k) * k) * (1 - t), s = v < 0.0031308 ? v * 12.92 : 1.055 * fpow(v, 0.41666) - 0.055; water[q][c] = (u8)((s + (SKY[c] - s) * 0.3) * 255); } }
    n = (int)__builtin_ceil(2 * RANGE / T) + 1; side = n * PX; span = n * T; sheet = (u8*)halloc((u32)(side * side) * 4);
  }
  void free() { for (int q = 0; q < tiles.n; q++) hfree(tiles.p[q].px); hfree(tiles.p); hfree(list.p); hfree(sheet); hfree((void*)core[0]); hfree((void*)core[1]); }

  // once a frame, the plane at x, z going vx, vz: what is wanted, once it has gone a tenth of a tile. The first time, and after a jump, the whole
  // view at once, coarse, so that the map is never blank. Whether there is a plane anywhere
  bool look(double x, double z, double vx, double vz) {
    frame++; if (!(ab(x) < INF && ab(z) < INF)) return false; const double gone = begun ? hyp2(x - ax, z - az) : INF; if (gone <= T * 0.1) return true;
    if (gone > RANGE) job.on = 0; wanted(x, z, vx, vz); begun = 1; if (gone > RANGE) for (int q = 0; q < list.n; q++) if (list.p[q].view && list.p[q].at < 0) { start(list.p[q], COARSE); while (job.on) rows(); } return true;
  }
  // the tiles in the widest view round the plane and round where it will be, the nearest first, to a point 2 s ahead (so the side it flies towards wins); those longest unwanted go
  void wanted(double x, double z, double vx, double vz) {
    const double v = hyp2(vx, vz), ah = lo(AHEAD * v, AHEAD_MAX), q2 = lo(2 * v, 3000), ux = v > 1 ? vx / v : 0, uz = v > 1 ? vz / v : 0, qx = x + ux * q2, qz = z + uz * q2; areset(); list.n = 0; ax = x; az = z;
    auto add = [&](double cx, double cz, int view) { for (int i = (int)fl((cx - RANGE) / T); i <= (int)fl((cx + RANGE) / T); i++) for (int j = (int)fl((cz - RANGE) / T); j <= (int)fl((cz + RANGE) / T); j++) {
      bool had = false; for (int q = 0; q < list.n && !had; q++) had = list.p[q].i == i && list.p[q].j == j; if (!had) list.push({i, j, -1, view, hyp2(hi(hi(i * T - qx, 0), qx - (i + 1) * T), hi(hi(j * T - qz, 0), qz - (j + 1) * T))}); } };
    add(x, z, 1); if (ah > T * 0.25) add(x + ux * ah, z + uz * ah, 0); msort(list.p, list.n, [](const Want& a, const Want& b) { return a.d < b.d; });
    for (int q = 0; q < list.n; q++) { const int k = find(list.p[q].i, list.p[q].j); if (k >= 0) tiles.p[k].used = frame; }
    if (tiles.n > KEEP) {
      Vec<i32> old; for (int q = 0; q < tiles.n; q++) if (tiles.p[q].used != frame) old.push(q); const Tile* A = tiles.p; msort(old.p, old.n, [A](i32 a, i32 b) { return A[a].used < A[b].used; });
      for (int q = 0, go = tiles.n - KEEP; q < go && q < old.n; q++) { Tile& t = tiles.p[old[q]]; hfree(t.px); t.px = 0; } int m = 0; for (int q = 0; q < tiles.n; q++) if (tiles.p[q].px) tiles.p[m++] = tiles.p[q]; tiles.n = m;
    }
    for (int q = 0; q < list.n; q++) list.p[q].at = find(list.p[q].i, list.p[q].j);
  }
  void start(const Want& w, int res) { job = {1, w.i, w.j, res, 0, 0}; if (w.at >= 0) tiles.p[w.at].stale = 0; }
  // the next to make: one not there, or whose ground has got better, the nearest first; then those still coarse
  bool pick() {
    for (int q = 0; q < list.n; q++) { const Want& w = list.p[q]; if (w.at < 0 || tiles.p[w.at].stale) { start(w, w.at >= 0 ? tiles.p[w.at].res : COARSE); return true; } }
    for (int q = 0; q < list.n; q++) if (tiles.p[list.p[q].at].res < PX) { start(list.p[q], PX); return true; } return false;
  }
  // a slice of what there is to do; whether there was any
  bool slice() { if (!job.on && !pick()) return false; rows(); return true; }
  void run(double ms, int units) { Budget b; b.set(ms, units); while (b.more() && slice()) {} } // (a frame's share: stepClock.js)
  void rows() {
    const int res = job.res, e = (int)lo(res, job.row + ROWS); const bool in = inCore(job.i, job.j); const double st = T / res, X = job.i * T, Z = job.j * T; const float* H = in ? core[res == PX] + ((job.j + 2) * res * 4 + job.i + 2) * res : 0; areset();
    for (int b = job.row; b < e; b++) { const double z = Z + (b + 0.5) * st; u8* o = px + b * res * 4;
      for (int a = 0; a < res; a++, o += 4) { const double x = X + (a + 0.5) * st, h = H ? H[b * res * 4 + a] : (float)heightAt(P, x, z); o[3] = 255; if (h < wl) { memcpy(o, water[(int)lo(DEEP - 1, (wl - h) * 2)], 3); continue; }
        double c[3]; coloursTo(P, x, z, 0, 1, 0, 1, [&c](int, const double* v) { memcpy(c, v, 24); }); if (in) infield(x, z, c); for (int k = 0; k < 3; k++) o[k] = (u8)__builtin_rint(c[k] * 255); } }
    if ((job.row = e) == res) done();
  }
  // the airport's levelled ground has the colour of the land just outside it (airportGround.js infieldPaint)
  void infield(double x, double z, double* c) const { if (P->lev.real) return; double d = 0; for (int q = 0; q < nParts; q++) { const double* p = parts[q]; d = hi(d, lo(lo(x - p[0], p[1] - x), lo(z - p[2], p[3] - z))); } if (d <= 0) return; const double t = lo(1, d / FADE), w = t * t * (3 - 2 * t) * 0.9; for (int k = 0; k < 3; k++) c[k] += (tint[k] - c[k]) * w; }
  // the tile in hand is made: its picture (twice the size when coarse, smoothly), the runways on it, its place on the sheet
  void done() {
    int at = find(job.i, job.j); if (at < 0) { at = tiles.n; tiles.push({job.i, job.j, 0, frame, 0, (u8*)halloc(BYTES)}); for (int q = 0; q < list.n; q++) if (list.p[q].i == job.i && list.p[q].j == job.j) list.p[q].at = at; }
    Tile& t = tiles.p[at]; t.res = job.res; if (job.redo) t.stale = 1; job.on = 0;
    if (job.res == PX) memcpy(t.px, px, BYTES);
    else for (int y = 0; y < PX; y++) for (int x = 0; x < PX; x++) { const int M = COARSE - 1, i0 = (x + 1) / 2 - 1, j0 = (y + 1) / 2 - 1, u = x & 1 ? 1 : 3, v = y & 1 ? 1 : 3, a = i0 < 0 ? 0 : i0, b = i0 < M ? i0 + 1 : M, c = j0 < 0 ? 0 : j0, d = j0 < M ? j0 + 1 : M;
      const u8 *A = px + (c * COARSE + a) * 4, *B = px + (c * COARSE + b) * 4, *C = px + (d * COARSE + a) * 4, *D = px + (d * COARSE + b) * 4; for (int k = 0; k < 4; k++) t.px[(y * PX + x) * 4 + k] = (u8)(((A[k] * (4 - u) + B[k] * u) * (4 - v) + (C[k] * (4 - u) + D[k] * u) * v + 8) >> 4); }
    if (P->lev.real || inCore(t.i, t.j)) runways(t); lay(t);
  }
  // each three pixels wide, dark, by how much of a pixel it covers
  void runways(Tile& t) const {
    if (P->lev.real) { /* (its own: each as wide as it is, two pixels at the least) */
      const double k = PX / T; plan::each(P->lev.real, [&](const plan::Real& A, int) { for (int q = 0; q < A.nRun; q++) { const plan::Way& R = A.run[q]; const double w = hi(R.width * k, 2) / 2, l = R.len * k / 2, cx = (R.x - t.i * T) * k, cz = (R.z - t.j * T) * k, r = R.turn * 3.141592653589793 / 180, c = fcos(r), s = fsin(r), a = ab(c) * w + ab(s) * l + 1, b = ab(s) * w + ab(c) * l + 1;
        for (int y = (int)hi(0, fl(cz - b)); y < PX && y < cz + b; y++) for (int x = (int)hi(0, fl(cx - a)); x < PX && x < cx + a; x++) { const double dx = x + 0.5 - cx, dz = y + 0.5 - cz, u = ab(dx * c - dz * s), v = ab(dx * s + dz * c), m = clampd(w + 0.5 - u, 0, 1) * clampd(l + 0.5 - v, 0, 1); u8* o = t.px + (y * PX + x) * 4; if (m > 0) for (int e = 0; e < 3; e++) o[e] = (u8)(o[e] + (0x22 - o[e]) * m + 0.5); } } });
      return; }
    const double k = PX / T, z0 = (-len / 2 - t.j * T) * k, z1 = (len / 2 - t.j * T) * k;
    for (int q = 0; q < nWay; q++) { const double a = (way[q] - t.i * T) * k - 1.5, b = a + 3; for (int y = (int)hi(0, fl(z0)); y < PX && y < z1; y++) for (int x = (int)hi(0, fl(a)); x < PX && x < b; x++) { const double c = (lo(x + 1, b) - hi(x, a)) * (lo(y + 1, z1) - hi(y, z0)); u8* o = t.px + (y * PX + x) * 4; if (c > 0) for (int m = 0; m < 3; m++) o[m] = (u8)(o[m] + (0x22 - o[m]) * c + 0.5); } }
  }
  void lay(const Tile& t) {
    const int a = t.i - oi, b = t.j - oj; if (!laid || a < 0 || b < 0 || a >= n || b >= n) return; for (int y = 0; y < PX; y++) memcpy(sheet + ((b * PX + y) * side + a * PX) * 4, t.px + y * PX * 4, PX * 4);
    ver++; const bool none = news[2] <= news[0]; news[0] = none ? a * PX : (i32)lo(news[0], a * PX); news[1] = none ? b * PX : (i32)lo(news[1], b * PX); news[2] = none ? (a + 1) * PX : (i32)hi(news[2], (a + 1) * PX); news[3] = none ? (b + 1) * PX : (i32)hi(news[3], (b + 1) * PX);
  }
  // the sheet round x, z: laid out again when its corner is another tile
  void view(double x, double z) {
    if (!(ab(x) < INF && ab(z) < INF)) x = z = 0; const int i = (int)fl((x - RANGE) / T), j = (int)fl((z - RANGE) / T); if (laid && i == oi && j == oj) return; oi = i; oj = j; x0 = i * T; z0 = j * T; laid = 1; ver++;
    static constexpr u8 NONE[4] = {0x1d, 0x3b, 0x4a, 255}; for (int q = 0; q < side; q++) memcpy(sheet + q * 4, NONE, 4); for (int y = 1; y < side; y++) memcpy(sheet + y * side * 4, sheet, (u32)side * 4); // (where there is no tile yet: maptiles.js MAP_BG)
    for (int q = 0; q < tiles.n; q++) lay(tiles.p[q]); news[0] = news[1] = 0; news[2] = news[3] = side;
  }
  // the ground in a box has better data now: the tiles over it are made again, each showing its old picture till then. (Two pixels of margin)
  void better(double bx0, double bz0, double bx1, double bz1) {
    const double m = 2 * T / PX; auto over = [&](int i, int j) { return i >= fl((bx0 - m) / T) && i <= fl((bx1 + m) / T) && j >= fl((bz0 - m) / T) && j <= fl((bz1 + m) / T); };
    for (int q = 0; q < tiles.n; q++) if (over(tiles.p[q].i, tiles.p[q].j)) tiles.p[q].stale = 1; if (job.on && over(job.i, job.j)) job.redo = 1;
  }
};

// d: a tile's side, the water's level, the runways' length, the infield's colour (3), their x (nWay), the levelled ground (4 each); hex: the sea's deep, shallow and sand; coarse, full: the core's heights at the pixels' middles (its own from now on)
EX(mmNew) Minimap* mmNew(const Place* P, const double* d, int nWay, int nParts, const i32* hex, const float* coarse, const float* full) {
  Minimap* m = (Minimap*)halloc(sizeof(Minimap)); memset((void*)m, 0, sizeof *m); m->P = P; m->T = d[0]; m->wl = d[1]; m->len = d[2]; memcpy(m->tint, d + 3, 24); m->nWay = nWay < 4 ? nWay : 4; m->nParts = nParts < 8 ? nParts : 8;
  memcpy(m->way, d + 6, (u32)m->nWay * 8); memcpy(m->parts, d + 6 + nWay, (u32)m->nParts * 32); m->core[0] = coarse; m->core[1] = full; m->ready(hex); return m;
}
EX(mmFree) void mmFree(Minimap* m) { m->free(); hfree(m); }
EX(mmLook) int mmLook(Minimap* m, double x, double z, double vx, double vz) { return m->look(x, z, vx, vz); }
EX(mmSlice) int mmSlice(Minimap* m) { return m->slice(); }
EX(mmRun) void mmRun(Minimap* m, double ms, int units) { m->run(ms, units); }
// where the core's heights are wanted: the middles of res pixels a tile's side over the core's four tiles (T a tile's side), x, z each, rows of z
EX(mmPoints) void mmPoints(double T, int res, double* o) { const int n = res * 4; const double st = T / res; auto at = [&](int k) { return (k / res - 2) * T + ((k % res) + 0.5) * st; }; for (int b = 0; b < n; b++) { const double z = at(b); for (int a = 0; a < n; a++) { *o++ = at(a); *o++ = z; } } }
EX(mmView) int mmView(Minimap* m, double x, double z) { m->view(x, z); return m->ver; }
EX(mmTaken) void mmTaken(Minimap* m) { memset(m->news, 0, 16); }
EX(mmBetter) void mmBetter(Minimap* m, double x0, double z0, double x1, double z1) { m->better(x0, z0, x1, z1); }
// (for the tests: the tiles there are, those wanted, and the one in hand)
EX(mmTables) const i32* mmTables(const Minimap* m) { static i32 r[6]; const i32 v[6] = {(i32)(uptr)m->tiles.p, m->tiles.n, (i32)(uptr)m->list.p, m->list.n, (i32)(uptr)&m->job, (i32)(uptr)m->water}; memcpy(r, v, sizeof r); return r; }
