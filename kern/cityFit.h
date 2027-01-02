// The buildings fitted to New York's new streets (src/cityFits.js; made by the city's bake, put in place by tools/bake/fits.mjs): what is
// different there about each building, and what is otherwise worked out from the streets at load. Only read here: a building with an entry
// (its mask not 0) is cut, moved and set back by nothing in this module, nor is any street, layout or ground asked about it.
//   A tile's part of the file: u32 bytes of each column (FC_*, in that order), then the columns; a column has something only for a building
//   whose mask says so, in city.bin's order, the tile's tall ones first. An outline (cm): u16 corners, the first i32 x 2 from the tile's
//   middle, the rest i16 x 2 from the one before; the way round the game keeps (area > 0). The bake's own file is the same but for the
//   walls, whose number it leaves out: cityFitPack (city.cpp, for fits.mjs) puts it in front of them, so that nothing here needs a record.
// In the middle of cityBuild.h: it needs its Tile, its records and simplify().
#pragma once
enum { FB_HERE = 1, FB_G = 2, FB_CUT = 4, FB_OVER = 8, FB_GONE = 16, FB_CAP = 32, FB_FLOOR = 64, FB_WALLS = 128, FB_FAR = 256, FB_DENSE = 512, FB_ROOF = 1024, FB_BASE = 2048, FB_BOX = 4096, FB_WALK = 8192, FB_PLAIN = 16384, FB_LOOK = 32768 }; // (PLAIN: on streets like the old ones, not fitted to them: its street wall goes down into the ground as anyone's, its g is in cm: tools/bake/fits_old.mjs)
enum { FC_mask, FC_g, FC_cut, FC_over, FC_cap, FC_floor, FC_base, FC_walls, FC_box, FC_walk, FC_look, FC_shop, FC_room, FCN };
static const double SLAB = 1.3, COLUMN = 0.65; // (a platform's thickness; half a column's side)
SI u32 walkLen(int n);
// g: metres (in the file quarters of one); cap, floor: quarter metres; base: cm (a piece's own, over the ground; of any other building, or under 0: where its walls end, over a tunnel). The rest where it lies in the file
struct Fit { u32 m; double g0, g1; int cap, floor, base, nw; const u8 *cut, *over, *walls, *box, *walk, *look, *shop, *room; };
// look: a building the map has in pieces, as a whole: what its pieces choose their walls by, so that all of them look the same (tools/bake/looks.mjs): u32 which building (chance goes by it), u16 flags
// (as a record's, with a piece's own material and colour where the map gives it one; 1: tall, 2: among dense streets), u16 colour, i16 height (quarter metres), u16 m2 of ground, u16 kind
// shop: its shops (tools/bake/shops.mjs), for each building with walls to a street: u8 0: not known, 1: it has none, else 2 + how many; then each: u8 its kind (shopKinds.h), i8 i8 where, metres from the
// first corner of its record
// room: how much sidewalk there is before its walls to a street (tools/bake/stoops.mjs): u8 0: not known, 1: more than a flight of steps ever needs, 2: then a u8 for each of those walls, quarters of a metre
// from it to the road, 31: that or more
static const u32 LOOK = 14; struct Whole { double o, top, A; int flags, col, kind; };
template <class X> SI X rd_(const u8*& p) { X v; cp_(&v, p, sizeof v); p += sizeof v; return v; }
struct FitCols { const u8 *p[FCN], *e[FCN]; bool bad, bare; // (bare: the bake's own file, which says nothing of shops or of room)
  // k bytes of column c, taken (0: it has not so many left)
  const u8* take(int c, u32 k) { const u8* q = p[c]; if (bad || (u32)(e[c] - q) < k) { bad = true; return 0; } p[c] = q + k; return q; }
  int outline(int c) { const u8* q = take(c, 2); if (!q) return 0; const int n = rd_<u16>(q); if (n) take(c, 8 + (n - 1) * 4); return n; }
  void outlines(int c) { const u8* q = take(c, 1); for (int k = q ? *q : 0; k > 0 && !bad; k--) outline(c); } };
// the next building's. own: the bake's file, the walls' number not in it: how many it says are its own (city.cpp)
template <class N> static bool fitNext(FitCols& C, Fit& f, N own) {
  const u8* q = C.take(FC_mask, 2); if (!q) return false; f = Fit(); f.m = rd_<u16>(q); const u32 m = f.m;
  if (m & FB_G) if ((q = C.take(FC_g, 4))) { const double k = m & FB_PLAIN ? 100 : 4; f.g0 = rd_<i16>(q) / k; f.g1 = rd_<i16>(q) / k; }
  if (m & FB_CUT) { f.cut = C.p[FC_cut]; f.nw = C.outline(FC_cut); C.outlines(FC_cut); }
  if (m & FB_OVER) { f.over = C.p[FC_over]; C.take(FC_over, 4); C.outlines(FC_over); C.outlines(FC_over); if ((q = C.take(FC_over, 1))) C.take(FC_over, *q * 12); }
  if (m & FB_CAP) if ((q = C.take(FC_cap, 2))) f.cap = rd_<i16>(q);
  if (m & FB_FLOOR) if ((q = C.take(FC_floor, 1))) f.floor = *q;
  if (m & FB_BASE) if ((q = C.take(FC_base, 4))) f.base = rd_<int>(q);
  if (m & FB_WALLS) { f.nw = own(f.nw); if (f.nw < 0) { f.nw = 0; if ((q = C.take(FC_walls, 2))) f.nw = rd_<u16>(q); } f.walls = C.take(FC_walls, (f.nw + 7) >> 3); }
  if (m & FB_BOX) { f.box = C.p[FC_box]; if ((q = C.take(FC_box, 1))) C.take(FC_box, *q * 14); }
  if (m & FB_WALK) { f.walk = C.p[FC_walk]; if (!f.walls) C.bad = true; for (int k = 0; k < f.nw && !C.bad; k++) if (f.walls[k >> 3] >> (k & 7) & 1) if ((q = C.take(FC_walk, 1))) C.take(FC_walk, walkLen(*q)); }
  if (m & FB_LOOK) f.look = C.take(FC_look, LOOK);
  if (m & FB_WALLS && !C.bare) if ((f.shop = C.take(FC_shop, 1)) && *f.shop > 2) C.take(FC_shop, (*f.shop - 2) * 3);
  if (m & FB_WALLS && !C.bare) if ((f.room = C.take(FC_room, 1)) && *f.room == 2) { int k = 0; for (int i = 0; i < f.nw; i++) k += f.walls[i >> 3] >> (i & 7) & 1; C.take(FC_room, k); }
  return !C.bad;
}
static bool fitBad = false; // (a file that isn't of this city: the job stops, jobs.cpp)
static bool fitOpen(const u8* q, u32 n, FitCols& C) { const u8 *p = q + FCN * 4, *end = q + n; C.bare = false; C.bad = n < FCN * 4; if (C.bad) return false; for (int c = 0; c < FCN; c++) { const u32 k = rd_<u32>(q); if (k > (u32)(end - p)) { C.bad = true; return false; } C.p[c] = p; C.e[c] = p += k; } C.bad = p != end; return !C.bad; }
// the buildings of tile t, in the file's order, for a job (one asks for a tile's once); 0: none there (today's way)
static int fitJob = 0;
static Fit* fitsOf(Tile& t) {
  if (!t.fit) return 0; if (t.fitJob == fitJob) return t.fits; const int n = t.nTall + t.nLow; Fit* F = mk<Fit>(J, n + 1); FitCols C; bool ok = fitOpen(t.fit, t.fitN, C); for (int r = 0; r < n && ok; r++) ok = fitNext(C, F[r], [](int) { return -1; });
  for (int c = 0; c < FCN; c++) ok = ok && C.p[c] == C.e[c]; if (!ok) { fitBad = true; return 0; } t.fitJob = fitJob; return t.fits = F;
}
static Whole wholeOf(const u8* p) { Whole w; w.o = rd_<u32>(p); w.flags = rd_<u16>(p); w.col = rd_<u16>(p); w.top = rd_<i16>(p) / 4.0; w.A = rd_<u16>(p); w.kind = rd_<u16>(p); return w; }
// an outline as points; o: the tile's middle
static Ring fitRing(Arena& A, const u8*& p, Pt o) {
  const int n = rd_<u16>(p); Ring R = {mk<Pt>(A, n + 1), n}; const double ox = jround(o.x * 100), oz = jround(o.z * 100); int x = 0, z = 0;
  for (int k = 0; k < n; k++) { if (k) { x += rd_<i16>(p); z += rd_<i16>(p); } else { x = rd_<int>(p); z = rd_<int>(p); } R.p[k] = {(ox + x) / 100, (oz + z) / 100}; } return R;
}
// the ground before a street wall (FC_walk), wall by wall: u8 how many numbers; 0: at the shop fronts' floor; 1: i8, level; more: i8 at its start, u8 and i8 for each
// corner between (where, of 255, and how high), i8 at its end. Eighths of a metre over that floor; past 15.8 m not said (NOWALK). at: t from the wall's first corner
// (0) to its next (1); most: the highest of a stretch
static const double NOWALK = 15.8;
SI u32 walkLen(int n) { return n < 2 ? n : 2 * n - 2; }
SI const u8* walkNext(const u8* q) { return q + 1 + walkLen(*q); }
template <class F> static void walkOver(const u8* q, F f) { int n = *q++; if (!n) { f(0, 0, 1, 0); return; } double t0 = 0, y0 = (i8)*q++ / 8.0; if (n == 1) { f(0, y0, 1, y0); return; } for (n -= 2; n >= 0; n--) { const double t1 = n ? *q++ / 255.0 : 1, y1 = (i8)*q++ / 8.0; f(t0, y0, t1, y1); t0 = t1; y0 = y1; } }
static double walkAt(const u8* q, double t) { double y = 0; walkOver(q, [&](double t0, double y0, double t1, double y1) { if (t >= t0 && t1 > t0) y = y0 + (y1 - y0) * (lo(t, t1) - t0) / (t1 - t0); }); return y; }
static double walkMost(const u8* q, double a, double b) { double y = hi(walkAt(q, a), walkAt(q, b)); walkOver(q, [&](double, double, double t1, double y1) { if (t1 > a && t1 < b) y = hi(y, y1); }); return y; }
// what a building over a road stands on: its underside; the outlines on the ground below that, platforms past its own outline, columns and their feet
struct Over { double y; Ring *low, *slab; int nLow, nSlab, nLeg; Pt* leg; double* foot; };
static Over fitOver(Arena& A, const u8* p, Pt o) {
  Over V = {}; V.y = rd_<int>(p) / 100.0; V.nLow = *p++; V.low = mk<Ring>(A, V.nLow + 1); for (int k = 0; k < V.nLow; k++) { V.low[k] = fitRing(A, p, o); if (area(V.low[k]) < 0) flip(V.low[k]); } V.nSlab = *p++; V.slab = mk<Ring>(A, V.nSlab + 1); for (int k = 0; k < V.nSlab; k++) { V.slab[k] = fitRing(A, p, o); if (area(V.slab[k]) < 0) flip(V.slab[k]); }
  V.nLeg = *p++; V.leg = mk<Pt>(A, V.nLeg + 1); V.foot = mk<double>(A, V.nLeg + 1); const double ox = jround(o.x * 100), oz = jround(o.z * 100); for (int k = 0; k < V.nLeg; k++) { const int x = rd_<int>(p), z = rd_<int>(p); V.leg[k] = {(ox + x) / 100, (oz + z) / 100}; V.foot[k] = rd_<int>(p) / 100.0; } return V;
}
// (no maths library here: the series, on an eighth of the angle, |a| <= pi)
static Pt turn(double a) { a /= 8; const double q = a * a; double c = 1 - q / 2 * (1 - q / 12 * (1 - q / 30 * (1 - q / 56 * (1 - q / 90)))), s = a * (1 - q / 6 * (1 - q / 20 * (1 - q / 42 * (1 - q / 72 * (1 - q / 110))))); for (int k = 0; k < 3; k++) { const double t = 2 * s * c; c = c * c - s * s; s = t; } return {c, s}; }
// its collision boxes: how many, onto B (255 at most)
static int fitBoxes(const u8* p, Pt o, Box* B) {
  const int n = *p++; const double ox = jround(o.x * 100), oz = jround(o.z * 100); for (int k = 0; k < n; k++) { const int x = rd_<int>(p), z = rd_<int>(p); const Pt u = turn(rd_<i16>(p) / 10000.0); const int hl = rd_<u16>(p), hw = rd_<u16>(p); B[k] = {(ox + x) / 100, (oz + z) / 100, u.x, u.z, hl / 100.0, hw / 100.0, 0}; } return n;
}
// the wall of P (one after the other) the piece a-b lies along, and from where to where; -1: none, it faces the road under the building
static int alongWall(Ring P, Pt a, Pt b, double* t0, double* t1) {
  const double L = h2(b.x - a.x, b.z - a.z); if (L < 0.05) return -1;
  for (int i = 0; i < P.n; i++) { const Pt c = P.p[i], d = P.p[i + 1 == P.n ? 0 : i + 1]; const double ex = d.x - c.x, ez = d.z - c.z, l = h2(ex, ez); if (l < 0.05) continue; auto t = [&](Pt p) { return ((p.x - c.x) * ex + (p.z - c.z) * ez) / (l * l); }; auto off = [&](Pt p) { return ab((p.x - c.x) * ez - (p.z - c.z) * ex) / l; };
    const double u = t(a), v = t(b); if (v <= u || off(a) > 0.1 || off(b) > 0.1 || u < -0.1 / l || v > 1 + 0.1 / l) continue; *t0 = hi(0, u); *t1 = lo(1, v); return i; }
  return -1;
}
