// A city's signs, Medium up (src/signs.js: what they are, and the picture they're all cut from): shops' lettered boards and blades,
// billboards on roofs and walls, ads painted on brick, Times Square's screens (a group per relief cell, from its buildings'
// descriptors and the boards the relief left room for); street names, one-way arrows, stop signs and the expressways' gantries (a
// group per 250 m cell near the camera, from the place's survey; on the new roads a group per square, from what the square says of its junctions
// and stop signs, ways.h, and none of the survey's there; where the bake has road signs of its own, parts.h, neither one-way arrows nor gantries). A group is one mesh made when src/gfx/layers/signs.js asks,
// in the vertices the render core draws, sent from where it lies and kept nowhere: three runs of triangles, one a material.
#pragma once
#include "solids.h"
#include "people.h"
#include "town.h"
#include "ways.h"
#include "fmath.h"
#include "shopKinds.h"
namespace game {
struct Signs {
  enum { SHOPS, STREET, SCREENS }; // (runs: lit at night; catching the street light: street signs and painted ads; bright by day too)
  enum { N_SHOP = 80, N_NEON = 24, N_BLADE = 24, N_BB = 16, N_BU = 8, N_PO = 12, N_PAINT = 4, N_TS = 8 }; // (signs.js: how many faces of each kind)
  enum { F_SHOP, F_NEON = N_SHOP, F_BLADE = F_NEON + N_NEON, F_BB = F_BLADE + N_BLADE, F_BU = F_BB + N_BB, F_PO = F_BU + N_BU, F_TS = F_PO + N_PO, F_GREEN = F_TS + N_TS, F_STEEL, F_DARK, F_WHITE, F_GREY, F_STOP, F_ONEWAY, F_GLYPH = F_ONEWAY + 2 }; // (signs.js FACES, in this order)
  static constexpr double CELL = 250; static constexpr int BOARD = 10; // (BOARD: numbers a shop's board has, cityRelief.h storefront)
  struct Tier { double bb, wall, paint, ts, tsAll, post, gantry; }; // (signs.js TIER)
  struct Rect { double u0, v0, u1, v1; };
  struct Cell { i32 i, j, at[4], lv, late; }; // (at: its posts, stops, gantries in list; lv: 0 not made, 1 gantries only, 2 all; late: one of its gantries waits for the new roads' lanes)
  struct Ask { double x, z; double* D; i32 nD, nB, id, made; const Solids* S; }; // (a relief cell's signs asked for: its buildings' numbers, then its shops' boards; kept, to be made again for a new renderer)
  struct Vtx { float p[3]; i8 n[4]; float uv[2]; u8 c[4]; };
  struct Out { Vtx* v; void* ix; i32 nv, ni, at[4]; float box[3][6]; double x, z; };
  struct Frame { double L; V3 along, out; }; // (a wall seen from outside: its unit along, its normal out)
  // a square of the new roads whose signs are made (lv 2) or wanted (1); id: a new one each time it is taken in, so that what was drawn of another is known to be gone (0: free)
  struct Laid { i32 a, c, id, lv; u32 uid; }; static constexpr int NLAID = 48, LAID0 = 1 << 24;
  Tier T; double tx, tz, at[2]; i32 placed, near; const Rect* face; const double* adv; const i32 *post, *stop, *gant, *nameAt, *text; i32 nPost, nStop, nGant; void* own;
  Row<Cell> cells; i32* list; Row<i32> want; Row<Ask> asks; i32 st[10], asked, wants; // (want: the street cells to make, nearest first, from wants on; asked: the number the next asked for has; st: how many of each made: ST_*)
  Laid laid[NLAID]; i32 wayed, taken; // (the new roads' squares; how the ways and the ground were when last looked at)
  enum { ST_SHOP, ST_NEON, ST_BLADE, ST_BB, ST_WALL, ST_PAINT, ST_TS, ST_POST, ST_STOP, ST_GANTRY };

  // ---- being made: three runs of rectangles about (ox, oz)
  struct Run { Vec<Vtx> v; Vec<u32> ix; }; Run R[3]; double ox, oz; const Solids* S;
  // (signs.js hash, as the page has it for its picture: numbers past 32 bits keep their low ones)
  static double hash(double a, double b) { i32 h = (i32)(i64)(a * 374761393.0 + b * 668265263.0); h = (i32)((u32)(h ^ (i32)((u32)h >> 13)) * 1274126177u); return (u32)(h ^ (i32)((u32)h >> 16)) / 4294967296.0; }
  static double frac(double x) { return x - fl(x); }
  static int of(double h, int n) { return (int)fl(h * n); }
  static V3 at3(V3 o, V3 r, double t, double y) { return {o.x + r.x * t, o.y + r.y * t + y, o.z + r.z * t}; }
  u32 vert(Run& q, V3 p, V3 n, double u, double v) { q.v.push({{(float)(p.x - ox), (float)p.y, (float)(p.z - oz)}, {(i8)jround(n.x * 127), (i8)jround(n.y * 127), (i8)jround(n.z * 127), 0}, {(float)u, (float)v}, {255, 255, 255, 255}}); return q.v.n - 1; }
  void quad(Run& q, V3 a, V3 b, V3 c, V3 d, V3 n, const Rect& U) { const u32 k = vert(q, a, n, U.u0, U.v0); vert(q, b, n, U.u1, U.v0); vert(q, c, n, U.u1, U.v1); vert(q, d, n, U.u0, U.v1); u32* i = q.ix.add(6); i[0] = k; i[1] = k + 1; i[2] = k + 2; i[3] = k; i[4] = k + 2; i[5] = k + 3; }
  // an upright rectangle: o, along r from t0 to t1, y0 to y1, facing n
  void rect(Run& q, V3 o, V3 r, V3 n, double t0, double y0, double t1, double y1, const Rect& U) { quad(q, at3(o, r, t0, y0), at3(o, r, t1, y0), at3(o, r, t1, y1), at3(o, r, t0, y1), n, U); }
  // an upright box: its middle, half sizes along (ax, az) and across, y0 to y1; sides and top
  void box(Run& q, double x, double z, double ax, double az, double ha, double hc, double y0, double y1, const Rect& U) {
    const double cx = -az, cz = ax; const double S4[4][6] = {{ax, az, cx, cz, ha, hc}, {-ax, -az, -cx, -cz, ha, hc}, {cx, cz, -ax, -az, hc, ha}, {-cx, -cz, ax, az, hc, ha}};
    for (const double* s : S4) rect(q, {x + s[0] * s[4], 0, z + s[1] * s[4]}, {s[2], 0, s[3]}, {s[0], 0, s[1]}, -s[5], y0, s[5], y1, U);
    auto top = [&](double a, double c) { return V3{x + ax * a + cx * c, y1, z + az * a + cz * c}; }; quad(q, top(-ha, -hc), top(ha, -hc), top(ha, hc), top(-ha, hc), {0, 1, 0}, U);
  }
  static Frame wall(const double* p, const double* r) { double L = hyp2(r[0] - p[0], r[1] - p[1]); if (L == 0) L = 1; const double x = (r[0] - p[0]) / L, z = (r[1] - p[1]) / L; return {L, {x, 0, z}, {-z, 0, x}}; }
  static V3 off(const double* p, const Frame& F, double d) { return {p[0] + F.out.x * d, 0, p[1] + F.out.z * d}; }
  static V3 back(V3 o, const Frame& F, double d) { return {o.x - F.out.x * d, 0, o.z - F.out.z * d}; }
  static V3 no(V3 a) { return {-a.x, -a.y, -a.z}; }

  // ---- a shop's board's face, lettered or neon, and over some a blade standing out from the wall (b: p, r, from, to along it, y0, y1, its number, its kind)
  void shop(const double* b) {
    Run& q = R[SHOPS]; const Frame F = wall(b, b + 2); const double s = b[8], w = b[5] - b[4], h = b[7] - b[6]; if (w < 1 || h < 0.3) return;
    const int kind = (int)b[9], tube = shops::neonOf(kind, s), blade = w > 2.5 ? shops::bladeOf(kind, s) : -1; const bool neon = tube >= 0; const double fh = h * 0.86, fw = lo(w - 0.12, fh * (neon ? 4.6 : 4.2)), room = w / (w > fw * 2 + 1.5 ? 2 : 1); const Rect& U0 = face[neon ? F_NEON + tube : F_SHOP + shops::faceOf(kind, s)];
    for (double t = b[4] + room / 2; t < b[5]; t += room) rect(q, off(b, F, 0.34), F.along, F.out, t - fw / 2, b[6] + (h - fh) / 2, t + fw / 2, b[6] + (h + fh) / 2, U0); /* (4 cm off its board: nearer, the board showed through it from a slant; a long board has it twice) */ st[neon ? ST_NEON : ST_SHOP]++;
    if (blade < 0) return;
    const double t = b[4] + 0.35, x = b[0] + F.along.x * t, z = b[1] + F.along.z * t, bw = 0.62, bh = 2.4, yb = b[7] + 0.5; const V3 c = {x + F.out.x * 0.35, 0, z + F.out.z * 0.35}; const Rect& U = face[F_BLADE + blade];
    rect(q, c, F.out, no(F.along), 0, yb, bw, yb + bh, U); rect(q, {c.x + F.out.x * bw, 0, c.z + F.out.z * bw}, no(F.out), F.along, 0, yb, bw, yb + bh, U); // (each face read from its side)
    box(q, x + F.out.x * 0.17, z + F.out.z * 0.17, F.out.x, F.out.z, 0.18, 0.03, yb + bh - 0.12, yb + bh - 0.04, face[F_DARK]); st[ST_BLADE]++; // (its bracket)
  }
  // ---- a building's billboard, or Times Square's screens on its walls (d: its descriptor)
  struct Bld { double o, yFloor, eave, top; const double *P, *street; int n; const double* p(int k) const { return P + k % n * 2; } };
  void roof(const double* d) {
    const Bld b = {d[RD_o], d[RD_yFloor], d[RD_eave], d[RD_wTop], d + RD_H, d + RD_H + 2 * (int)d[RD_n], (int)d[RD_n]}; if (!d[RD_hasStreet] || b.n < 3) return;
    double cx = 0, cz = 0; for (int k = 0; k < b.n; k++) { cx += b.P[k * 2]; cz += b.P[k * 2 + 1]; } if (hyp2(cx / b.n - tx, cz / b.n - tz) < 130) { screens(b); return; }
    const double H = b.top - b.yFloor; if (H < 7) return; if (H <= 32 && hash(b.o, 811) < T.bb) { rooftop(b); return; }
    if (H >= 10 && H <= 90 && hash(b.o, 821) < T.wall) board(b); if (H >= 10 && H <= 50 && hash(b.o, 831) < T.paint) painted(b);
  }
  // a screen's picture by its shape: tall ones a screen's own or a poster, wide ones a 2:1 board's, the widest a bulletin's
  static int screen(double a, double u) { return a < 1 ? (u < 0.5 ? F_TS + of(u * 2, N_TS) : F_PO + of((u - 0.5) * 2, N_PO - N_PAINT)) : a < 2.6 ? F_BB + of(u, N_BB) : F_BU + of(u, N_BU); }
  void screens(const Bld& b) { // (rows of their own heights, some wide, gaps where the building shows)
    for (int k = 0; k < b.n; k++) { if (!b.street[k]) continue; const double* p = b.p(k + 1); const Frame F = wall(p, b.p(k)); if (F.L < 6) continue;
      const double top = lo(b.eave - 1, b.yFloor + T.ts), y0 = b.yFloor + 5; if (top < y0 + 4 || (!T.tsAll && hash(b.o, k) < 0.5)) continue; const V3 o = off(p, F, 0.5), of_ = back(o, F, 0.02);
      int row = 0; for (double y = y0; y + 3 < top; row++) { const double y1 = lo(y + 4 + 7 * hash(b.o * 7 + k, row), top);
        for (double t = 0.4; t < F.L - 1.5;) { const double h = hash(b.o * 13 + k * 5 + row, jround(t * 10)), w = lo(F.L - 0.4 - t, 3 + 11 * h * h);
          if (h > 0.18 || !row) { rect(R[SCREENS], o, F.along, F.out, t, y, t + w, y1, face[screen(w / (y1 - y), hash(h * 1e4, 3))]); rect(R[SCREENS], of_, F.along, F.out, t - 0.15, y - 0.15, t + w + 0.15, y1 + 0.15, face[F_DARK]); st[ST_TS]++; } t += w + 0.3; }
        y = y1 + 0.5 + (hash(b.o, row + 50) < 0.3 ? 3 : 0); } }
  }
  // is the air in front of a wall clear, ds out, at heights ys, at both ends and the middle of t0..t1? A street's wall can still have a neighbour
  // built against it, and a side wall shows only above the roofs next door
  bool clear(const double* p, const Frame& F, double t0, double t1, const double (&ys)[2], const double* ds, int nd) {
    if (!S) return true; Solids& q = *(Solids*)S;
    for (int a = 0; a < nd; a++) for (int i = 0; i < 3; i++) for (double y : ys) { const double t = t0 + (t1 - t0) * i / 2, x = p[0] + F.along.x * t + F.out.x * ds[a], z = p[1] + F.along.z * t + F.out.z * ds[a];
      for (int k = q.hit(x, y, z, true); k >= 0; k = q.hit(x, y, z, false)) if (inOwn(q, k, x, z)) return false; }
    return true;
  }
  int longest(const Bld& b, bool side, double least) { int m = -1; for (int k = 0; k < b.n; k++) { if ((b.street[k] != 0) == side) continue; const double *q = b.p(k), *s = b.p(k + 1), L = hyp2(s[0] - q[0], s[1] - q[1]); if (L > least) { least = L; m = k; } } return m; }
  // n lamps along a board's top or foot, on arms out from it
  void lamps(V3 o, const Frame& F, double t0, double W, double y, int n, bool down) {
    for (int k = 0; k < n; k++) { const double t = t0 + W * (k + 0.5) / n, x = o.x + F.along.x * t, z = o.z + F.along.z * t; box(R[SHOPS], x + F.out.x * 0.5, z + F.out.z * 0.5, F.out.x, F.out.z, 0.5, 0.03, y - 0.03, y + 0.03, face[F_STEEL]);
      box(R[SHOPS], x + F.out.x, z + F.out.z, F.along.x, F.along.z, 0.22, 0.12, down ? y - 0.12 : y, down ? y : y + 0.12, face[F_WHITE]); }
  }
  void rooftop(const Bld& b) {
    const int k = longest(b, false, 9); if (k < 0) return; Run& q = R[SHOPS]; const double *p = b.p(k + 1), f = hash(b.o, 815); const Frame F = wall(p, b.p(k)); const bool bu = f < 0.4; // (a long bulletin, or a 2:1 board in two sizes)
    const double W = lo(bu ? 15 : f < 0.7 ? 9 : 14, F.L - 2), H = bu ? W / 3.55 : W * 0.5, t0 = (F.L - W) / 2, yb = b.top + 1.6, u = hash(b.o, 813); const V3 o = off(p, F, -1.6), ob = back(o, F, 0.25);
    rect(q, o, F.along, F.out, t0, yb, t0 + W, yb + H, face[bu ? F_BU + of(u, N_BU) : F_BB + of(u, N_BB)]); rect(q, ob, no(F.along), no(F.out), -(t0 + W), yb, -t0, yb + H, face[F_DARK]);
    for (int i = 0; i <= 2; i++) { const V3 c = at3(ob, F.along, t0 + 0.4 + (W - 0.8) * i / 2, 0); box(q, c.x, c.z, F.along.x, F.along.z, 0.12, 0.12, b.top - 0.2, yb + H * 0.85, face[F_STEEL]); }
    const V3 c = at3(ob, F.along, t0 + W / 2, 0); box(q, c.x + F.out.x * 0.5, c.z + F.out.z * 0.5, F.along.x, F.along.z, W / 2, 0.45, yb - 0.12, yb - 0.04, face[F_STEEL]); // (its catwalk, and the lamps on it)
    lamps(o, F, t0, W, yb - 0.1, (int)hi(2, jround(W / 4)), false); st[ST_BB]++;
  }
  // hung on a street wall's upper floors: a poster (3:4) or a 2:1 board in a dark frame, standing off the wall on brackets, two lamps over it
  void board(const Bld& b) {
    const int k = longest(b, false, 7); if (k < 0) return; Run& q = R[SHOPS]; const double* p = b.p(k + 1); const Frame F = wall(p, b.p(k)); const bool po = hash(b.o, 823) < 0.6;
    double W = po ? lo(5, hi(3, F.L * 0.3)) : lo(9, hi(5, F.L * 0.5)), H = po ? W * 4 / 3 : W / 2; const double top = lo(b.eave, b.top) - 1.5, y0 = hi(b.yFloor + 5, top - H); if (top - y0 < 2.5 || W > F.L - 1) return;
    H = top - y0; W = lo(W, po ? H * 0.75 : H * 2); const double t0 = 0.6 + hash(b.o, 825) * (F.L - W - 1.2), d = 0.35, ds[] = {1.5, 8, 16}, u = hash(b.o, 827); if (!clear(p, F, t0, t0 + W, {y0 + 0.5, y0 + H - 0.5}, ds, 3)) return; // (facing a street, not a light well)
    const V3 o = off(p, F, d); rect(q, o, F.along, F.out, t0, y0, t0 + W, y0 + H, face[po ? F_PO + of(u, N_PO - N_PAINT) : F_BB + of(u, N_BB)]); rect(q, back(o, F, 0.03), F.along, F.out, t0 - 0.18, y0 - 0.18, t0 + W + 0.18, y0 + H + 0.18, face[F_DARK]);
    for (int i = 0; i < 4; i++) { const double t = i & 2 ? t0 + W - 0.3 : t0 + 0.3, y = i & 1 ? y0 + H - 0.3 : y0 + 0.3; box(q, p[0] + F.along.x * t + F.out.x * d / 2, p[1] + F.along.z * t + F.out.z * d / 2, F.out.x, F.out.z, d / 2, 0.05, y - 0.05, y + 0.05, face[F_STEEL]); }
    lamps(o, F, t0, W, y0 + H + 0.25, 2, true); st[ST_WALL]++;
  }
  // an old ad painted on a side wall's brick, high up where it shows over the roofs next door
  void painted(const Bld& b) {
    const int k = longest(b, true, 7); if (k < 0) return; const double* p = b.p(k + 1); const Frame F = wall(p, b.p(k)); const double top = b.top - 1.2; double W = lo(F.L - 2, 9), H = W * 4 / 3; if (top - H < b.yFloor + 3) { H = top - b.yFloor - 3; W = H * 0.75; } if (W < 3) return;
    const double t0 = (F.L - W) / 2, ds[] = {1.5, 8}; if (!clear(p, F, t0, t0 + W, {top - H * 0.6, top - 0.5}, ds, 2)) return;
    rect(R[STREET], off(p, F, 0.08), F.along, F.out, t0, top - H, t0 + W, top, face[F_PO + (int)N_PO - N_PAINT + of(hash(b.o, 833), N_PAINT)]); st[ST_PAINT]++;
  }

  // ---- the streets' (whole numbers as tools/realworld/signs.py has them)
  // a post stands past the kerb along its corner's bisector (as the signals' poles do), or 9 m out where there's no baked street
  static V3 postAt(double x, double z, double bx, double bz, bool* found = 0) { // (found: is there a corner that way?)
    double d = 9; if (Crowd::kindAt(x, z) >= 0) { bool was = false; for (double s = 0; s < 40; s += 0.25) { const int k = Crowd::kindAt(x + bx * s, z + bz * s); if (k < 0) break; const bool road = /* (tarmac or kerb: squares.h Kind::old) */ k == 2 || k == 3; if (road) was = true; else if (was) { d = s + 0.9; if (found) *found = true; break; } } }
    x += bx * d; z += bz * d; return {x, gridAt(x, z), z};
  }
  double wide(int name, double gh) const { double w = 0; for (int k = nameAt[name]; k < nameAt[name + 1]; k++) w += adv[text[k]]; return w / 64 * gh; }
  void letter(V3 o, V3 r, V3 n, int name, double t, double y, double gh) { for (int k = nameAt[name]; k < nameAt[name + 1]; k++) { const double w = adv[text[k]] / 64 * gh; if (text[k]) rect(R[STREET], o, r, n, t, y, t + w, y + gh, face[F_GLYPH + text[k]]); t += w; } } // (0: a space)
  static bool blank(const i32* at, int name) { return name < 0 || at[name] == at[name + 1]; }
  // a street's name at the top of a post, out along the street (a: its heading), on both faces
  void blade(V3 p, double y, double a, int name) {
    if (blank(nameAt, name)) return; const double gh = 0.24, L = wide(name, gh) + 0.3, h = 0.28, ax = fcos(a), az = fsin(a), x = p.x + ax * (L / 2 + 0.05), z = p.z + az * (L / 2 + 0.05);
    for (int s = 1; s >= -1; s -= 2) { const V3 n = {-az * s, 0, ax * s}, r = {n.z, 0, -n.x}, o = {x + n.x * 0.012, 0, z + n.z * 0.012}; rect(R[STREET], o, r, n, -L / 2, y - h / 2, L / 2, y + h / 2, face[F_GREEN]); letter({o.x + n.x * 0.004, 0, o.z + n.z * 0.004}, r, n, name, -L / 2 + 0.15, y - gh / 2 - 0.01, gh); }
  }
  // ONE WAY under them, its arrow the way the traffic goes (f: 1 along a, -1 against)
  void oneway(V3 p, double y, double a, int f) {
    const double ca = fcos(a), sa = fsin(a), x = p.x + ca * 0.5, z = p.z + sa * 0.5; for (int s = 1; s >= -1; s -= 2) { const V3 n = {-sa * s, 0, ca * s}, r = {n.z, 0, -n.x}; rect(R[STREET], {x + n.x * 0.012, 0, z + n.z * 0.012}, r, n, -0.45, y - 0.12, 0.45, y + 0.12, face[F_ONEWAY + ((r.x * ca + r.z * sa) * f > 0 ? 0 : 1)]); }
  }
  void octagon(V3 c, V3 n, double r, const Rect& U) {
    Run& q = R[STREET]; const double u = (U.u0 + U.u1) / 2, v = (U.v0 + U.v1) / 2, hu = (U.u1 - U.u0) / 2, hv = (U.v1 - U.v0) / 2; const u32 m = vert(q, c, n, u, v);
    for (int k = 0; k < 8; k++) { const double a = (k + 0.5) * (3.141592653589793 / 4), cs = fcos(a), sn = fsin(a); vert(q, {c.x + n.z * cs * r, c.y + sn * r, c.z - n.x * cs * r}, n, u + cs * hu, v + sn * hv); u32* i = q.ix.add(3); i[0] = m; i[1] = m + 1 + k; i[2] = m + 1 + (k + 1) % 8; }
  }
  void corner(const i32* v) {
    const V3 p = postAt(v[0] / 10.0, v[1] / 10.0, v[2] / 100.0, v[3] / 100.0); const double a = v[4] / 1000.0, b = v[7] / 1000.0; box(R[STREET], p.x, p.z, 1, 0, 0.045, 0.045, p.y, p.y + 3.75, face[F_STEEL]);
    blade(p, p.y + 3.62, a, v[5]); blade(p, p.y + 3.3, b, v[8]); if (v[6]) oneway(p, p.y + 2.75, a, v[6]); else if (v[9]) oneway(p, p.y + 2.75, b, v[9]); st[ST_POST]++;
  }
  void stopAt(const i32* v) { // (on the approaching driver's right, on the side street's way out)
    const double ux = v[2] / 100.0, uz = v[3] / 100.0, d = v[4] / 10.0 + 1.4, x = v[0] / 10.0 + ux * 9 + uz * d, z = v[1] / 10.0 + uz * 9 - ux * d, y = gridAt(x, z); box(R[STREET], x, z, 1, 0, 0.035, 0.035, y, y + 2.4, face[F_STEEL]);
    octagon({x + ux * 0.05, y + 2.45, z + uz * 0.05}, {ux, 0, uz}, 0.38, face[F_STOP]); octagon({x + ux * 0.03, y + 2.45, z + uz * 0.03}, {-ux, 0, -uz}, 0.38, face[F_GREY]); st[ST_STOP]++;
  }
  // over an expressway: two posts beyond its edges, a truss across, a green panel facing the traffic (exit, route, destination; letters about 0.45 m)
  // over the new roads: the expressway lanes going the board's way that lie side by side nearest the place the survey has it -> their middle, height and width, and how far
  // to either side of it a foot clears every lane (foot: a shoulder or a median will do; not within 8 m of the edge: 0). -1: that square's
  // lanes aren't in yet; 0: none there
  static int spanned(double& x, double& z, double& y, double& w, double X, double Z, double* foot) {
    if (!ways::over(x, z)) return -1; struct L { double at, y; bool deck; }; L l[48], all[96]; int n = 0, m0 = 0; const int a0 = (int)fl((x - 30) / squares::SIDE_M), a1 = (int)fl((x + 30) / squares::SIDE_M), c0 = (int)fl((z - 30) / squares::SIDE_M), c1 = (int)fl((z + 30) / squares::SIDE_M);
    for (int c = c0; c <= c1; c++) for (int a = a0; a <= a1; a++) if (const ways::Head* h = ways::at(a, c)) for (int i = 0; i < h->nl; i++) {
      const ways::Line& e = h->ln(i); if (e.flags & 2) continue; const bool fast = e.cls < 2 || e.cls == 9 || e.cls == 10; const ways::P3* p = h->of<ways::P3>(h->pt) + e.at; double was = 0;
      for (int k = 0; k < e.n; k++) { const double dx = h->px(p[k]) - x, dz = h->pz(p[k]) - z, on = dx * X + dz * Z; if (k && (was < 0) != (on < 0)) { const double ux = h->px(p[k]) - h->px(p[k - 1]), uz = h->pz(p[k]) - h->pz(p[k - 1]), t = on / (on - was), at = (dx - ux * t) * -Z + (dz - uz * t) * X; const L it = {at, h->py(p[k]) + (h->py(p[k - 1]) - h->py(p[k])) * t, (e.flags & 1) != 0}; if (ab(at) < 70 && m0 < 96) all[m0++] = it; if (fast && (ux * X + uz * Z) > .85 * hyp2(ux, uz) && ab(at) < w / 2 + 25 && n < 48) l[n++] = it; } was = on; }
    }
    msort(l, n, [](const L& p, const L& q) { return p.at < q.at; }); int b0 = 0, b1 = -1; double best = 12; for (int i = 0; i < n;) { int j = i; while (j + 1 < n && l[j + 1].at - l[j].at < 5.5 && ab(l[j + 1].y - l[j].y) < 1.2) j++; const double d = hi(0, hi(l[i].at, -l[j].at)); if (d < best || (d == best && j - i > b1 - b0)) { best = d; b0 = i; b1 = j; } i = j + 1; }
    if (b1 < b0) return 0; const double m = (l[b0].at + l[b1].at) / 2; x -= Z * m; z += X * m; w = l[b1].at - l[b0].at + 3.6; y = l[(b0 + b1) / 2].y; const bool deck = l[(b0 + b1) / 2].deck;
    for (int s = 0; s < 2; s++) { double h = w / 2 + 1; const double end = h + 8; for (; !deck && h <= end; h += .25) { bool ok = true; for (int i = 0; i < m0 && ok; i++) ok = ab(all[i].at - m - (s ? h : -h)) > 2.5 || ab(all[i].y - y) > 5; if (ok) break; } if (h > end) return 0; foot[s] = deck ? w / 2 + 1.6 : h; } return 1;
  }
  bool gantry(const i32* v) { // (false: to be made again once the lanes there are in)
    if (squares::ownSigns(v[0] / 10.0, v[1] / 10.0)) return true;
    Run& q = R[STREET]; double x = v[0] / 10.0, z = v[1] / 10.0, a = v[2] / 1000.0, w = v[3] / 10.0, X = fcos(a), Z = fsin(a), y = 0, foot[2] = {w / 2 + 1.6, w / 2 + 1.6}; if (squares::here(x, z)) { const int k = spanned(x, z, y, w, X, Z, foot); if (k < 1) return !k; } else y = groundAt(x, z, gridAt(x, z) + 40).h;
    const double half = (foot[0] + foot[1]) / 2, mid = (foot[1] - foot[0]) / 2, mx = x - Z * mid, mz = z + X * mid, yT = y + 6.4;
    for (int s = -1; s <= 1; s += 2) box(q, mx - Z * half * s, mz + X * half * s, X, Z, 0.18, 0.18, y, yT + 0.9, face[F_STEEL]); box(q, mx, mz, -Z, X, half, 0.12, yT, yT + 0.12, face[F_STEEL]); box(q, mx, mz, -Z, X, half, 0.12, yT + 0.78, yT + 0.9, face[F_STEEL]);
    int L[2], n = 0; for (int k = 5; k < 7; k++) if (!blank(nameAt, v[k])) L[n++] = v[k]; if (!n) return true; double lw = 0; const double gh = 0.85; for (int k = 0; k < n; k++) lw = hi(lw, wide(L[k], gh));
    const double W = lo(w + 2.8, lw + 0.8), H = n + 0.3, yb = yT + 0.8 - H; const V3 nn = {-X, 0, -Z}, r = {-Z, 0, X}, o = {x + nn.x * 0.2, 0, z + nn.z * 0.2}, o2 = {o.x + nn.x * 0.005, 0, o.z + nn.z * 0.005};
    rect(q, o, r, nn, -W / 2, yb, W / 2, yb + H, face[F_GREEN]); rect(q, {x + nn.x * 0.17, 0, z + nn.z * 0.17}, no(r), no(nn), -W / 2, yb, W / 2, yb + H, face[F_GREY]);
    for (int k = 0; k < n; k++) letter(o2, r, nn, L[k], -wide(L[k], gh) / 2, yb + H - 0.15 - (k + 1) + 0.05, gh);
    if (!blank(nameAt, v[4])) { const double ew = wide(v[4], 0.42) + 0.4; rect(q, o, r, nn, W / 2 - ew, yb + H, W / 2, yb + H + 0.6, face[F_GREEN]); letter(o2, r, nn, v[4], W / 2 - ew + 0.2, yb + H + 0.08, 0.42); } st[ST_GANTRY]++; return true;
  }

  // ---- groups
  void begin(double x, double z) { ox = x; oz = z; for (Run& q : R) q = {}; }
  // the runs as one mesh: its corners' numbers as narrow as they go, a box round each run
  Out* done() {
    Out* O = azero<Out>(1); O->x = ox; O->z = oz; for (int k = 0; k < 3; k++) { O->at[k] = O->ni; O->nv += R[k].v.n; O->ni += R[k].ix.n; } O->at[3] = O->ni; if (!O->nv) return O; O->v = anew<Vtx>(O->nv); const bool big = O->nv > 65535; O->ix = big ? (void*)anew<u32>(O->ni) : (void*)anew<u16>(O->ni + 1);
    u32 v0 = 0; for (int k = 0; k < 3; k++) { const Run& q = R[k]; memcpy(O->v + v0, q.v.p, q.v.n * sizeof(Vtx)); for (int i = 0; i < q.ix.n; i++) if (big) ((u32*)O->ix)[O->at[k] + i] = v0 + q.ix.p[i]; else ((u16*)O->ix)[O->at[k] + i] = (u16)(v0 + q.ix.p[i]); v0 += q.v.n;
      float* b = O->box[k]; for (int a = 0; a < 3; a++) { b[a] = 1e30f; b[a + 3] = -1e30f; } for (int i = 0; i < q.v.n; i++) for (int a = 0; a < 3; a++) { const float p = q.v.p[i].p[a]; if (p < b[a]) b[a] = p; if (p > b[a + 3]) b[a + 3] = p; } }
    return O;
  }
  // a relief cell's: its buildings (D, nD numbers), its shops' boards (B, nB of them) where it's near enough for them
  Out* cell(double x, double z, const double* D, int nD, const double* B, int nB, const Solids* s) { begin(x, z); S = s; for (int a = 0; a < nD; a += RD_H + 3 * (int)D[a + RD_n] + 7 * (int)D[a + RD_tanks]) roof(D + a); for (int k = 0; k < nB; k++) shop(B + k * BOARD); return done(); }
  // a street cell's
  Out* street(int c, int lv) {
    Cell& C = cells.p[c]; C.lv = lv; begin(C.i * CELL, C.j * CELL); C.late = 0; if (lv >= 2) { for (int k = C.at[0]; k < C.at[1]; k++) if (old(post + list[k] * 10, C.late)) corner(post + list[k] * 10); for (int k = C.at[1]; k < C.at[2]; k++) if (old(stop + list[k] * 5, C.late)) stopAt(stop + list[k] * 5); } for (int k = C.at[2]; k < C.at[3]; k++) if (!gantry(gant + list[k] * 7)) C.late = 1; return done();
  }
  // the survey's crossroads are the old streets': none where the city's new roads are, but all in the land round it (Slot 16), once the ground they stand on is in (late: it isn't yet)
  static bool old(const i32* v, i32& late) { const squares::Slot* s = squares::slotAt(v[0] / 10.0, v[1] / 10.0); if (!s || !s->is) return true; if (!(s->is & 16)) return false; if (in(v)) return true; late = 1; return false; }
  static bool in(const i32* v) { return grounded((int)fl(v[0] / 10.0 / squares::SIDE_M), (int)fl(v[1] / 10.0 / squares::SIDE_M)); }

  // ---- the new roads' (a square's: ways.h)
  // a name as the blades print it, its letters' numbers onto o: types and directions short, ordinals as numbers, 22 letters at most (tools/realworld/signs.py short()), accents off
  static int glyph(u32 c) {
    static const char L[] = " ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.-&/',()#"; /* (src/signs.js GLYPHS) */ if (c >= 0x2010 && c <= 0x2015) c = '-'; else if (c == 0x2018 || c == 0x2019) c = '\''; else if (c >= 0xc0 && c < 0x180) { static const char F[] = "AAAAAAACEEEEIIIIDNOOOOO*OUUUUYTsaaaaaaaceeeeiiiidnooooo/ouuuuyty"; c = c < 0x100 ? F[c - 0xc0] : ' '; }
    for (int k = 0; L[k]; k++) if ((u32)L[k] == c) return k; return 0;
  }
  static void brief(const u8* t, int n, Vec<i32>& o) {
    static const char* const AB[][2] = {{"Street", "St"}, {"Avenue", "Av"}, {"Boulevard", "Blvd"}, {"Place", "Pl"}, {"Road", "Rd"}, {"Drive", "Dr"}, {"Parkway", "Pkwy"}, {"Lane", "Ln"}, {"Court", "Ct"}, {"Terrace", "Ter"}, {"Square", "Sq"}, {"Highway", "Hwy"}, {"Expressway", "Expwy"}, {"Turnpike", "Tpke"}, {"Plaza", "Plz"}, {"West", "W"}, {"East", "E"}, {"North", "N"}, {"South", "S"}, {"Saint", "St"}};
    for (int k = 0; k < n; k++) if (t[k] == ';') n = k; const int from = o.n; if (ways::same(t, n, "Avenue of the Americas")) { t = (const u8*)"6 Av"; n = 4; } auto digit = [](u8 c) { return c >= '0' && c <= '9'; };
    for (int a = 0; a < n;) {
      int b = a; while (b < n && t[b] != ' ') b++; const u8* w = t + a; int m = b - a; const bool first = !a, last = b >= n; if (first != last) for (int k = first ? 15 : 0; k < (first ? 19 : 20); k++) if (ways::same(w, m, AB[k][0])) { w = (const u8*)AB[k][1]; for (m = 1; m < 6 && w[m];) m++; break; }
      if (m > 2 && digit(w[m - 3]) && ((w[m - 2] == 's' && w[m - 1] == 't') || (w[m - 2] == 'n' && w[m - 1] == 'd') || (w[m - 2] == 'r' && w[m - 1] == 'd') || (w[m - 2] == 't' && w[m - 1] == 'h'))) m -= 2;
      if (!first) o.push(0); for (int k = 0; k < m;) { u32 c = w[k++]; if (c >= 0xc0) { int more = c >= 0xf0 ? 3 : c >= 0xe0 ? 2 : 1; c &= 0x3f >> more; while (more-- && k < m) c = c << 6 | (w[k++] & 63); } o.push(glyph(c)); } a = b + 1;
    }
    if (o.n > from + 22) o.n = from + 22; while (o.n > from && !o.p[o.n - 1]) o.n--;
  }
  // GIVE WAY, point down (the picture has none: red from the stop sign's rim, white within)
  void giveWay(V3 c, V3 n) {
    const Rect& S8 = face[F_STOP]; const double ru = S8.u0 + (S8.u1 - S8.u0) * 0.5, rv = S8.v0 + (S8.v1 - S8.v0) * 0.12; const Rect red = {ru, rv, ru, rv}; const V3 r = {n.z, 0, -n.x};
    auto tri = [&](double w, double d, const Rect& U, V3 f, V3 e) { Run& q = R[STREET]; const V3 o = c + f * d; const u32 k = vert(q, at3(o, e, 0, -w * 1.1547), f, U.u0, U.v0); vert(q, at3(o, e, w, w * 0.57735), f, U.u0, U.v0); vert(q, at3(o, e, -w, w * 0.57735), f, U.u0, U.v0); u32* i = q.ix.add(3); i[0] = k; i[1] = k + 1; i[2] = k + 2; };
    tri(0.46, 0.05, red, n, r); tri(0.29, 0.055, face[F_WHITE], n, r); tri(0.46, -0.03, face[F_GREY], no(n), no(r));
  }
  // a junction's: a post on a corner between two streets, and another over the way from it. An arm nothing comes in by, or nothing leaves by, is one way
  void crossing(const ways::Head& h, const ways::Joint& j) {
    struct A { double yaw; int k; } a[16]; const int n = j.nleg < 16 ? j.nleg : 16; if (n < 3) return; for (int k = 0; k < n; k++) a[k] = {h.am(j.leg + k).yaw, j.leg + k}; msort(a, n, [](const A& p, const A& q) { return p.yaw < q.yaw; });
    const i32* at = h.of<i32>(h.nameAt); const int first = (int)fl(hash(jround(j.x), jround(j.z)) * n); double had = -1; int put = 0;
    for (int i = 0; i < n && put < 2; i++) {
      const int e = (first + i) % n; const A &p = a[e], &q = a[(e + 1) % n]; double gap = q.yaw - p.yaw; if (gap <= 0) gap += 360; const ways::Arm &P = h.am(p.k), &Q = h.am(q.k); if (gap < 35 || gap > 150 || P.name == Q.name || (blank(at, P.name) && blank(at, Q.name))) continue;
      double mid = p.yaw + gap / 2; if (mid >= 360) mid -= 360; if (put) { double d = ab(mid - had); if (d > 180) d = 360 - d; if (d < 120) continue; }
      bool found = false; const double m = mid * PI / 180; const V3 o = postAt(j.x, j.z, fsin(m), -fcos(m), &found); if (!found || ab(o.y - j.y) > 3) continue; had = mid; put++; // (no corner that way, or the road's up on a bridge)
      box(R[STREET], o.x, o.z, 1, 0, 0.045, 0.045, o.y, o.y + 3.75, face[F_STEEL]); double y = o.y + 3.62, w = o.y + 2.98; for (int f = 0; f < 2; f++) { const A* s = f ? &q : &p; blade(o, y, (s->yaw - 90) * PI / 180, h.am(s->k).name); y -= 0.32; }
      for (int f = 0; f < 2; f++) { const A* s = f ? &q : &p; const ways::Arm& r = h.am(s->k); if (!r.in != !r.out && !squares::ownSigns(j.x, j.z)) { oneway(o, w, (s->yaw - 90) * PI / 180, r.in ? -1 : 1); w -= 0.27; } } st[ST_POST]++;
    }
  }
  Out* square(Laid& l) {
    l.lv = 2; begin((l.a + 0.5) * squares::SIDE_M, (l.c + 0.5) * squares::SIDE_M); const ways::Head* h = ways::at(l.a, l.c); if (!h) return done(); const i32 *wasAt = nameAt, *wasText = text; // (the letters are the square's own while it is made)
    Vec<i32> at, tx_; const i32* from = h->of<i32>(h->nameAt); const u8* t = h->of<u8>(h->text); for (int k = 0; k < h->nname; k++) { at.push(tx_.n); brief(t + from[k], from[k + 1] - from[k], tx_); } at.push(tx_.n); nameAt = at.p; text = tx_.p;
    for (int k = 0; k < h->nj; k++) crossing(*h, h->jt(k));
    for (int k = 0; k < h->ns; k++) { const ways::Sign& s = h->of<ways::Sign>(h->sign)[k]; const double a = s.yaw * PI / 180; const V3 n = {fsin(a), 0, -fcos(a)}, p = {s.x, s.y, s.z}; box(R[STREET], p.x, p.z, 1, 0, 0.035, 0.035, p.y, p.y + 2.4, face[F_STEEL]); const V3 c = {p.x, p.y + 2.45, p.z}; st[ST_STOP]++;
      if (s.kind == 3) giveWay(c, n); else { octagon(c + n * 0.05, n, 0.38, face[F_STOP]); octagon(c + n * -0.04, no(n), 0.38, face[F_GREY]); } }
    nameAt = wasAt; text = wasText; return done();
  }
  // the survey by cell
  void file() {
    const int n = nPost + nStop + nGant; struct E { i64 k; i32 q, i; }; E* e = anew<E>(n + 1); int m = 0; auto in = [&](const i32* v, int c, int z, int q) { for (int i = 0; i < c; i++) e[m++] = {((i64)fl(v[i * z] / 10.0 / CELL) << 32) + (i64)fl(v[i * z + 1] / 10.0 / CELL), q, i}; };
    in(post, nPost, 10, 0); in(stop, nStop, 5, 1); in(gant, nGant, 7, 2); msort(e, n, [](const E& a, const E& b) { return a.k < b.k || (a.k == b.k && a.q < b.q); }); list = (i32*)halloc(n * 4 + 4);
    for (int i = 0; i < n;) { Cell C = {}; const i64 k = e[i].k; C.j = (i32)k; C.i = (i32)((k - C.j) >> 32); for (int q = 0; q < 3; q++) { C.at[q] = i; while (i < n && e[i].k == k && e[i].q == q) { list[i] = e[i].i; i++; } } C.at[3] = i; cells.push(C); }
    room(cells.n); // (room for them all: it is filled in the World's module, whose heap is another)
  }
  static double away(int a, int c, double x, double z) { const double X = a * squares::SIDE_M, Z = c * squares::SIDE_M; return hyp2(hi(hi(X - x, 0), x - X - squares::SIDE_M), hi(hi(Z - z, 0), z - Z - squares::SIDE_M)); }
  // is the ground in there and all round, which a corner is looked for on? (a square whose file is broken isn't waited for)
  static bool grounded(int a, int c) { for (int k = 0; k < 9; k++) { const squares::Slot* s = squares::slot(a + k % 3 - 1, c + k / 3 - 1); if (s && s->is && !s->n && !s->f && !(s->lost & 3)) return false; } return true; }
  bool lanesIn(const Cell& C) const { if (C.lv >= 2) for (int k = C.at[0]; k < C.at[2]; k++) if (!in(k < C.at[1] ? post + list[k] * 10 : stop + list[k] * 5)) return false; for (int k = C.at[2]; k < C.at[3]; k++) { const i32* v = gant + list[k] * 7; const double x = v[0] / 10.0, z = v[1] / 10.0; if (squares::here(x, z) && !ways::over(x, z)) return false; } return true; }
  void room(int n) { hfree(want.p); want = {}; want.c = (n + NLAID) * 2; want.p = (i32*)halloc(want.c * 4 + 4); }
  // the camera's at (x, z): which cells go (their level then 0) and which are wanted (want: cell, level each, nearest first), looked at each 40 m
  void step(double x, double z) {
    if (placed && wayed == MAP.wayed + MAP.seen && !(hyp2(x - at[0], z - at[1]) > 40)) return; placed = 1; wayed = MAP.wayed + MAP.seen; at[0] = x; at[1] = z; want.n = wants = 0; struct N { double d; i32 c, lv; }; Vec<N> L;
    for (int c = 0; c < cells.n; c++) { Cell& C = cells.p[c]; const double X = C.i * CELL, Z = C.j * CELL, d = hyp2(hi(hi(X - x, 0), x - X - CELL), hi(hi(Z - z, 0), z - Z - CELL)); const int lv = d < T.post ? 2 : d < T.gantry && C.at[3] > C.at[2] ? 1 : 0;
      if (C.lv && (C.lv != lv || (C.late && lanesIn(C)))) C.lv = 0; if (lv && !C.lv) L.push({d, c, lv}); }
    for (Laid& l : laid) if (l.id) { const ways::Head* h = ways::at(l.a, l.c); if (!h || h->uid != l.uid || !(away(l.a, l.c, x, z) < T.post + 40)) l.id = 0; else if (l.lv < 2) L.push({away(l.a, l.c, x, z), -l.id, 2}); }
    if (MAP.on) for (double c = fl((z - T.post) / squares::SIDE_M); c * squares::SIDE_M < z + T.post; c++) for (double a = fl((x - T.post) / squares::SIDE_M); a * squares::SIDE_M < x + T.post; a++) {
      const ways::Head* h = ways::at((int)a, (int)c); const double d = away((int)a, (int)c, x, z); if (!h || d >= T.post || !grounded((int)a, (int)c)) continue; Laid* to = 0; bool had = false; for (Laid& l : laid) if (!l.id) { if (!to) to = &l; } else if (l.a == (int)a && l.c == (int)c) had = true; if (had || !to) continue;
      *to = {(int)a, (int)c, ++taken, 1, h->uid}; L.push({d, -to->id, 2}); }
    msort(L.p, L.n, [](const N& a, const N& b) { return a.d < b.d; }); for (int k = 0; k < L.n; k++) { want.push(L.p[k].c); want.push(L.p[k].lv); }
  }
  // ---- what is asked for and what isn't any more. id: a relief cell's number, -1 less a street cell's, or -LAID0 less a square's
  bool wanted(int id) const { if (id < -LAID0) { for (const Laid& l : laid) if (l.id == -LAID0 - id) return true; return false; } if (id < 0) return cells.p[-1 - id].lv != 0; for (int k = 0; k < asks.n; k++) if (asks.p[k].id == id) return true; return false; }
  bool pressing() const { for (int k = 0; k < asks.n; k++) if (!asks.p[k].made) return true; return false; } // (a relief cell's: made in the frame it's asked for)
  const Out* next(int& id) {
    for (int k = 0; k < asks.n; k++) { Ask& a = asks.p[k]; if (a.made) continue; a.made = 1; id = a.id; return cell(a.x, a.z, a.D, a.nD, a.D + a.nD, a.nB, a.S); }
    if (wants >= want.n) return 0; const int c = want.p[wants], lv = want.p[wants + 1]; wants += 2; if (c < 0) { for (Laid& l : laid) if (l.id == -c) { id = -LAID0 + c; return square(l); } return next(id); } id = -1 - c; return street(c, lv);
  }
  void again() { placed = 0; for (int k = 0; k < asks.n; k++) asks.p[k].made = 0; for (int c = 0; c < cells.n; c++) cells.p[c].lv = 0; for (Laid& l : laid) l.id = 0; } // (none of it is drawn: another renderer)
};
// t: the tier (Signs::Tier), Times Square; faces: F_* rectangles, then the letters'; adv: how wide each letter is
EX(snNew) Signs* snNew(const double* t, const double* faces, const double* adv) { Signs* S = (Signs*)halloc(sizeof(Signs)); memset(S, 0, sizeof *S); memcpy(&S->T, t, sizeof(Signs::Tier)); S->tx = t[7]; S->tz = t[8]; S->face = (const Signs::Rect*)faces; S->adv = adv; S->room(0); return S; }
// the place's survey (n: posts, stops, gantries); nameAt: where each name starts in text, its letters' numbers; own: the block it's all in
EX(snSurvey) void snSurvey(Signs* S, const i32* n, const i32* post, const i32* stop, const i32* gant, const i32* nameAt, const i32* text, void* own) { S->nPost = n[0]; S->nStop = n[1]; S->nGant = n[2]; S->post = post; S->stop = stop; S->gant = gant; S->nameAt = nameAt; S->text = text; S->own = own; areset(); S->file(); S->placed = 0; }
// D: nD numbers of its buildings', then nB boards of 9: the signs' from here -> its number
EX(snAsk) int snAsk(Signs* S, double x, double z, double* D, int nD, int nB, const Solids* s) { S->asks.push({x, z, D, nD, nB, S->asked, 0, s}); return S->asked++; }
EX(snDrop) void snDrop(Signs* S, int id) { for (int k = 0; k < S->asks.n; k++) if (S->asks.p[k].id == id) { hfree(S->asks.p[k].D); for (; k + 1 < S->asks.n; k++) S->asks.p[k] = S->asks.p[k + 1]; S->asks.n--; } }
EX(snAgain) void snAgain(Signs* S) { S->again(); }
// tests: a street's name (n bytes) as a blade has it: its letters' numbers, how many
EX(snBrief) i32* snBrief(const u8* t, int n) { Vec<i32> o; Signs::brief(t, n, o); FL.O[0] = o.n; return o.p; }
EX(snMade) i32* snMade(Signs* S) { return S->st; }
// tests: the camera's at (x, z); the next group to be made: its number (O[0]), its vertices
EX(snStep) void snStep(Signs* S, double x, double z) { areset(); S->step(x, z); }
EX(snNext) const void* snNext(Signs* S) { areset(); int id = 0; const void* p = S->next(id); FL.O[0] = id; return p; }
EX(snRoom) const void* snRoom(Signs* S) { return S->want.p; } // (where want lies: never moved by a frame, which another module's heap has)
EX(snWanted) int snWanted(Signs* S, int id) { return S->wanted(id); }
EX(snFree) void snFree(Signs* S) { hfree(S->own); hfree((void*)S->face); hfree(S->cells.p); hfree(S->list); for (int k = 0; k < S->asks.n; k++) hfree(S->asks.p[k].D); hfree(S->asks.p); hfree(S->want.p); hfree(S); }
}
