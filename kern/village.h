// The towns outside a city (src/realBuildings.js, src/villageK.js): every mapped building of a place made from its footprint, its kind and
// tagged heights and where it stands, a chunk (CHUNK m square) at a time, when something first comes near enough to see it or
// run into it. Nothing is made of a chunk nobody goes near: Jungfrau's valley has 53,000 footprints, a flight sees a few thousand.
// A chunk's walls and roofs are written once as floats and handed out in the vertex layout the render core draws (pack: pieces of
// under 65,536 vertices, their triangles by tile and by distance level: src/gfx/layers/towns.js), its boxes go to what's solid (solids.h).
// How each place's houses look (their roofs, walls, porches, balconies, steeples) and why: src/realBuildings.js.
#pragma once
#include "solids.h"
#include "world.h"
#include "people.h"
#include "fmath.h"
#include "shapes.h"
#include "simd.h"
namespace game {
typedef Chunk LayChunk; // (ground.h's: cityNum.h has a Chunk of its own)
namespace vil {
#include "cityMesh.h"
#include "citySetback.h"
struct Made { Arena RD{1 << 16, true}; Row<double> STREETS; }; OF_PLACE(Made, theMade) // (RD: the roads' index, kept; STREETS: the streets asked for, till a village takes them)
#define VL ::game::vil::theMade()
enum { V_PLAIN = 0, V_WGREEN, V_WBLUE, V_WIN, V_DOOR, V_WOODW, V_WOOD, V_STONEW, V_ADOBEW, V_ADOBE, V_ADOBED, V_APT, V_BALC = 14, V_BOARDS, V_METAL, V_TILES = 18, V_SLATE, V_SEAM, V_SHINGLE = 22, V_DARKWOOD = 24, V_CONC, V_CHURCH, V_THATCH = 28,
  V_LOG, V_STONE, V_CLAP = 32, V_CLAPW, V_SHOP, V_DARKTILE = 38, V_FRAME = 40, V_ADOBEW2 = 42, V_SHOPD, V_TIMBERW, V_MASONW, V_RAILW, V_RAILI, V_LOGW, V_TRIM, V_MOTEL = 51, V_CLAPD = 53, V_WOODD, V_MASOND, V_STONES, V_GRAVEL = 63, V_CHALET = 64, V_LODGE }; // (facades.js C, TIER)
static const double DECK = 1.7, FOOT_OUT = 1; // m above the water: bungalow floors and pier decks; an irregular building's box round its footprint, wider by
static u8 LIN[256]; static double LINF[256];
static double toLin(double c) { return c < 0.04045 ? 0.0773993808 * c : fpow(c * 0.9478672986 + 0.0521327014, 2.4); }
static int linHex(int h) { return LIN[h >> 16 & 255] << 16 | LIN[h >> 8 & 255] << 8 | LIN[h & 255]; }
static int darker(int h, double k) { int o = 0; for (int s = 16; s >= 0; s -= 8) { const double c = LINF[h >> s & 255] * k, g = c < 0.0031308 ? c * 12.92 : 1.055 * fpow(c, 0.41666) - 0.055; o |= ti(jround(clamp1(g) * 255)) << s; } return o; }
static void tables() { if (LIN[255]) return; halfInit(); for (int i = 0; i < 256; i++) { LINF[i] = toLin(i / 255.0); LIN[i] = ti(jround(lo(1, LINF[i]) * 255)); } }
static double ground(double x, double z) { return todayAt(x, z); } // (never the baked layout's, which is in or not as the camera has moved: a house would be on stilts one day and a villa the next. Moved onto it after: settle)

struct Trim { int cell, col; double th; bool gutter; };
// ---- a chunk's vertices (src/buildings.js Builder): positions by a frame (its place and how it's turned)
struct Mesh {
  float *pos, *uv; i8* nor; u8 *col, *atl; u32* idx; u32 n, cap, ni, icap; Row<u32> near, far, sh; i32 whole; // (whole: composed walls left as they are, for the tests; near, far: runs of idx the near and the far level alone draw; sh: runs of vertices with a piece byte of their own)
  double fx, fy, fz, cs, sn, lyOff; int seed; bool det;
  template <class X> static void gr(X*& p, u32 was, u32 now) { X* q = (X*)halloc(now * sizeof(X)); if (was) cp_(q, p, was * sizeof(X)); hfree(p); p = q; }
  void room(u32 k, u32 m) {
    if (n + k > cap) { const u32 c = hi(cap * 2, hi(n + k, 4096)); gr(pos, n * 3, c * 3); gr(uv, n * 2, c * 2); gr(nor, n * 3, c * 3); gr(col, n * 3, c * 3); gr(atl, n * 4, c * 4); cap = c; }
    if (ni + m > icap) { const u32 c = hi(icap * 2, hi(ni + m, 8192)); gr(idx, ni, c); icap = c; }
  }
  void clear() { n = ni = 0; near.n = far.n = sh.n = 0; }
  void free() { hfree(pos); hfree(uv); hfree(nor); hfree(col); hfree(atl); hfree(idx); hfree(near.p); hfree(far.p); hfree(sh.p); fill_(this, 0, sizeof *this); }
  void frame(double x, double y, double z, double c, double s) { fx = x; fy = y; fz = z; cs = c; sn = s; }
  void world(double base) { frame(0, base, 0, 1, 0); }
  void v(const P3& p, const double* N, double u, double w, int cell, int rgb) {
    const u32 i = n++; float* P = pos + i * 3; P[0] = fx + p.x * cs + p.z * sn; P[1] = fy + p.y; P[2] = fz - p.x * sn + p.z * cs;
    i8* o = nor + i * 3; o[0] = ti(jround((N[0] * cs + N[2] * sn) * 127)); o[1] = ti(jround(N[1] * 127)); o[2] = ti(jround((-N[0] * sn + N[2] * cs) * 127));
    uv[i * 2] = u; uv[i * 2 + 1] = w; u8 *C = col + i * 3, *A = atl + i * 4; C[0] = rgb >> 16; C[1] = rgb >> 8; C[2] = rgb; A[0] = cell; A[1] = seed; A[2] = ti(cl255(jround((p.y - lyOff + LY0) * LYS))); A[3] = 0;
  }
  NI void poly(const P3* p, int k, const double* U, int cell, int hex) {
    const P3 &a = p[0], &b = p[1], &d = p[k - 1]; const double ax = b.x - a.x, ay = b.y - a.y, az = b.z - a.z, bx = d.x - a.x, by = d.y - a.y, bz = d.z - a.z;
    double N[3] = {ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx}, l = h3(N[0], N[1], N[2]); if (l == 0) l = 1; N[0] /= l; N[1] /= l; N[2] /= l;
    room(4, 6); const u32 o = n; const int c = linHex(hex); for (int i = 0; i < k; i++) v(p[i], N, U[i * 2], U[i * 2 + 1], cell, c);
    u32* I = idx + ni; I[0] = o; I[1] = o + 1; I[2] = o + 2; if (k == 4) { I[3] = o; I[4] = o + 2; I[5] = o + 3; } ni += (k - 2) * 3;
  }
  NI void quad(P3 a, P3 b, P3 c, P3 d, double u0, double v0, double u1, double v1, double u2, double v2, double u3, double v3, int cell, int col) { const P3 p[4] = {a, b, c, d}; const double U[8] = {u0, v0, u1, v1, u2, v2, u3, v3}; poly(p, 4, U, cell, col); }
  NI void rect(P3 a, P3 b, P3 c, P3 d, double L, double H, int cell, int col) { quad(a, b, c, d, 0, 0, L, 0, L, H, 0, H, cell, col); }
  NI void tri(P3 a, P3 b, P3 c, double u0, double v0, double u1, double v1, double u2, double v2, int cell, int col) { const P3 p[3] = {a, b, c}; const double U[6] = {u0, v0, u1, v1, u2, v2}; poly(p, 3, U, cell, col); }
  static double far3(const P3& a, const P3& b) { return h3(b.x - a.x, b.y - a.y, b.z - a.z); }
  NI void plain(P3 a, P3 b, P3 c, P3 d, int cell, int col) { rect(a, b, c, d, far3(a, b) / 3, far3(a, d) / 3, cell, col); } // (metre-scaled, no windows)
  NI void face(P3 a, P3 b, P3 c, P3 d, int cell, int col, double x, double y, double z) { // (facing x, y, z)
    const double ax = b.x - a.x, ay = b.y - a.y, az = b.z - a.z, bx = d.x - a.x, by = d.y - a.y, bz = d.z - a.z; if ((ay * bz - az * by) * x + (az * bx - ax * bz) * y + (ax * by - ay * bx) * z < 0) plain(b, a, d, c, cell, col); else plain(a, b, c, d, cell, col);
  }
  NI void rail(P3 a, P3 b, P3 c, P3 d, int cell, int col, double L) { quad(a, b, c, d, 0, 0, L, 0, L, 1, 0, 1, cell, col); quad(b, a, d, c, L, 0, 0, 0, 0, 1, L, 1, cell, col); } // (both faces of a railing)
  // a flat polygon of many triangles sharing its corners (T: whose winding faces the front)
  NI void fan(const P3* P, const Pt* U, int k, const u32* T3, int nt, int cell, int hex) {
    if (!nt) return; double N[3] = {0, 0, 0}; for (int t = 0; t < nt; t++) { const P3 &a = P[T3[t * 3]], &b = P[T3[t * 3 + 1]], &c = P[T3[t * 3 + 2]]; const double ax = b.x - a.x, ay = b.y - a.y, az = b.z - a.z, bx = c.x - a.x, by = c.y - a.y, bz = c.z - a.z; N[0] += ay * bz - az * by; N[1] += az * bx - ax * bz; N[2] += ax * by - ay * bx; }
    const double l = h3(N[0], N[1], N[2]); if (l < 1e-9) return; N[0] /= l; N[1] /= l; N[2] /= l; room(k, nt * 3); const u32 o = n; const int c = linHex(hex); for (int i = 0; i < k; i++) v(P[i], N, U[i].x, U[i].z, cell, c); for (int t = 0; t < nt * 3; t++) idx[ni++] = o + T3[t];
  }
  // ---- a wall seen from outside: u whole bays, v floors (yf: v = 0 there; u0: the first bay's number)
  void wall(Pt a, Pt b, double y0, double y1, int cell, int col, double u0 = 0, double yf = 0) {
    if (cell >= NCELL && facO[cell - NCELL][F_gH] > 0 && y1 > 56 && y0 < 54) { wall(a, b, y0, 55, cell, col, u0, yf); wall(a, b, 55, y1, cell, col, u0, yf); return; }
    const double nb = hi(1, jround(h2(b.x - a.x, b.z - a.z) / 3)); if (cell >= NCELL && !whole) { cut(a, b, y0, y1, cell, col, nb, u0, yf); return; } const double v0 = (y0 - yf) / 3, v1 = (y1 - yf) / 3;
    quad({a.x, y0, a.z}, {b.x, y0, b.z}, {b.x, y1, b.z}, {a.x, y1, a.z}, u0, v0, u0 + nb, v0, u0 + nb, v1, u0, v1, cell, col);
  }
  static double sink(double x, double y) { const float s = (float)((double)(float)fsin((double)(float)((double)(float)(x * (double)12.9898f) + (double)(float)(y * (double)78.233f))) * (double)43758.5453f); return (double)s - flo((double)s); } // (the shader's hash, in single precision)
  // a wall with a ground floor of its own (a facade program), as plain pieces, each its own atlas code: a grid over the wall, its rows at the
  // program's lines, its columns where a door or a shop is, cells alike in a row one quad (src/buildings.js Builder.cutWall says which is what)
  NI void cut(Pt a, Pt b, double y0, double y1, int cell, int hex, double nb, double u0, double yf) {
    const u8* w = facW[cell - NCELL]; const u32 i0 = ni, n0 = n; const int up = w[0], gr = w[1], door = w[2] < 255 ? w[2] : -1, door2 = w[3] < 255 && w[6] > 0 ? w[3] : -1, every = w[6], f = w[7]; const double gH = w[4] / 20.0, bH = w[5] / 80.0;
    const double gs = f & 1 ? 1 / 3.0 : gH > 0 ? 1 / gH : 1; const bool shop = f & 2, up1 = (f & 32) && door >= 0; const int base = linHex(hex), gCol = w[12] << 16 | w[13] << 8 | w[14], bCol = w[8] << 16 | w[9] << 8 | w[10]; const double lo_ = lyOff;
    auto ly = [&](double y) { return hi(-LY0, lo(255 / LYS - LY0, y - lo_)); }; double R0[8], R[8]; int nr = 0, m = 0; auto row = [&](double y) { if (y >= y0 && y <= y1) R0[nr++] = jround(y * 1000) / 1000; };
    row(y0); row(y1); if (gH > 0) { row(lo_ + gH); if (bH > 0) { row(lo_ + gH - 0.35); row(lo_ + gH + bH); } } if (up1) row(yf + 3);
    for (int i = 1; i < nr; i++) { const double y = R0[i]; int j = i; while (j && R0[j - 1] > y) { R0[j] = R0[j - 1]; j--; } R0[j] = y; } { double was = 0; int k = 0; for (int i = 0; i < nr; i++) { if (i && R0[i] == was) continue; if (!k || R0[i] - was > 0.01) R[m++] = R0[i]; was = R0[i]; k++; } }
    const double ua = u0, ub = u0 + nb; Mark mk_(T); double* U = mk<double>(T, ti(nb) + 6); int nu = 0; if (shop || door2 >= 0) { for (double u = ua; u <= ub; u++) U[nu++] = u; } else { U[nu++] = ua; if (door >= 0 && gH + (up1 ? 1 : 0) > 0) { if (0 > ua && 0 < ub) U[nu++] = 0; if (1 > ua && 1 < ub) U[nu++] = 1; } U[nu++] = ub; } // (u0: whole bays)
    const double shopH = (double)(float)((double)(float)((seed & 255) * (double)0.37f) + cell); const int awn = shop && gr == V_SHOP ? NCELL + 4 : -1, band = bH > 0 ? leanVar(1, w[11]) : -1, sd = seed & 255;
    struct Look { int code, v, tint, rgb, byte; bool shade; }; // (v: 0 the wall's, 1 the ground's, 2 the band's; tint: which colour it is)
    auto pick = [&](double ym, double um) -> Look { const double l = ly(ym), b0 = flo(um); if (up1 && b0 == 0 && (ym - yf) / 3 < 1) return {door, 0, 0, base, 255, false};
      if (gH > 0 && l < gH) { const int c = door >= 0 && b0 == 0 ? door : door2 >= 0 && ti(b0) % every == 0 ? door2 : gr; const double gp = flo((b0 + 1) / 3); int t = 0, rgb = base;
        if (shop) { const double h = sink(shopH, gp); static const double P[8][3] = {{0.03, 0.03, 0.03}, {0.03, 0.09, 0.05}, {0.2, 0.02, 0.025}, {0.02, 0.04, 0.12}, {0.75, 0.68, 0.52}, {0.12, 0.13, 0.14}, {0.02, 0.14, 0.13}, {0.45, 0.04, 0.03}}; const double* q = P[h < 0.2 ? 0 : h < 0.34 ? 1 : h < 0.46 ? 2 : h < 0.58 ? 3 : h < 0.7 ? 4 : h < 0.82 ? 5 : h < 0.91 ? 6 : 7]; t = 1000 + ti(gp); rgb = ti(jround(q[0] * 255)) << 16 | ti(jround(q[1] * 255)) << 8 | ti(jround(q[2] * 255)); }
        else if (f & 4) { t = 1; rgb = gCol; }
        return {c, 1, t, rgb, c == gr && awn >= 0 && sink((double)(float)(gp + 0.5), (double)(float)((double)(float)(sd * (double)1.37f) + 11)) < 0.45 ? 129 + awn : 255, bH > 0}; }
      if (bH > 0 && l < gH + bH) return {w[11], band >= 0 ? 2 : 0, f & 8 ? 2 : 0, f & 8 ? bCol : base, band >= 0 ? 129 + band : 255, false};
      return {up, 0, 0, base, 255, false}; };
    auto vAt = [&](int k, double y) { return k == 0 ? (y - yf) / 3 : k == 1 ? (f & 1 ? ly(y) : hi(ly(y), 0)) * gs : lo(0.995, hi(0, (ly(y) - gH) / bH)); };
    auto shade = [&](double y) { const double t = lo(1, hi(0, (ly(y) - (gH - 0.35)) / 0.35)); return 1 - 0.4 * (t * t * (3 - 2 * t)); };
    for (int r = 0; r + 1 < m; r++) { const double ya = R[r], yb = R[r + 1], ym = (ya + yb) / 2;
      for (int k = 0; k + 1 < nu;) { const Look p = pick(ym, (U[k] + U[k + 1]) / 2); int e = k + 1; while (e + 1 < nu) { const Look q = pick(ym, (U[e] + U[e + 1]) / 2); if (q.code != p.code || q.v != p.v || q.tint != p.tint || q.byte != p.byte || q.shade != p.shade) break; e++; }
        const double s = (U[k] - u0) / nb, t = (U[e] - u0) / nb, va = vAt(p.v, ya), vb = vAt(p.v, yb); const Pt q0 = {a.x + (b.x - a.x) * s, a.z + (b.z - a.z) * s}, q1 = {a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t};
        quad({q0.x, ya, q0.z}, {q1.x, ya, q1.z}, {q1.x, yb, q1.z}, {q0.x, yb, q0.z}, U[k], va, U[e], va, U[e], vb, U[k], vb, p.code, 0); const u32 o = n - 4;
        for (int j = 0; j < 4; j++) { const double g = p.shade ? shade(j < 2 ? ya : yb) : 1; for (int c = 0; c < 3; c++) col[(o + j) * 3 + c] = ti(jround((p.rgb >> (16 - c * 8) & 255) * g)); }
        if (p.byte != 255) { u32* l = sh.n ? sh.p + sh.n - 3 : 0; if (l && l[0] + l[1] == o && l[2] == (u32)p.byte) l[1] += 4; else { sh.push(o); sh.push(4); sh.push(p.byte); } } k = e; } }
    if (n - n0 > 4) { near.push(i0); near.push(ni - i0); const u32 fi = ni; const double va = vAt(0, y0), vb = vAt(0, y1); quad({a.x, y0, a.z}, {b.x, y0, b.z}, {b.x, y1, b.z}, {a.x, y1, a.z}, ua, va, ub, va, ub, vb, ua, vb, up, hex); far.push(fi); far.push(ni - fi); } // (far off: the whole wall one quad)
  }
  // ---- boxes (sides: 1 +n, 2 +u, 4 -n, 8 -u; n = (-uz, ux))
  NI void obox(double cx, double cz, double ux, double uz, double hu, double hn, double y0, double y1, int cell, int col, bool top = true, int sides = 15) {
    const double nx = -uz, nz = ux; auto c = [&](double a, double b) -> Pt { return {cx + ux * a + nx * b, cz + uz * a + nz * b}; }; const Pt P[4] = {c(-hu, hn), c(hu, hn), c(hu, -hn), c(-hu, -hn)};
    for (int k = 0; k < 4; k++) if (sides >> k & 1) { const Pt p = P[k], q = P[(k + 1) & 3]; plain({p.x, y0, p.z}, {q.x, y0, q.z}, {q.x, y1, q.z}, {p.x, y1, p.z}, cell, col); } if (top) plain({P[0].x, y1, P[0].z}, {P[1].x, y1, P[1].z}, {P[2].x, y1, P[2].z}, {P[3].x, y1, P[3].z}, cell, col);
  }
  NI void box(double cx, double y0, double cz, double w, double h, double d, int cell, int col) { // (its four sides)
    const double x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2, y1 = y0 + h;
    plain({x0, y0, z1}, {x1, y0, z1}, {x1, y1, z1}, {x0, y1, z1}, cell, col); plain({x1, y0, z1}, {x1, y0, z0}, {x1, y1, z0}, {x1, y1, z1}, cell, col); plain({x1, y0, z0}, {x0, y0, z0}, {x0, y1, z0}, {x1, y1, z0}, cell, col); plain({x0, y0, z0}, {x0, y0, z1}, {x0, y1, z1}, {x0, y1, z0}, cell, col);
  }
  // ---- roofs
  void gutter(double x0, double z0, double x1, double z1, double y) { // (the faces seen from outside only: its outer one, and the downpipe's)
    const double L = h2(x1 - x0, z1 - z0), ux = (x1 - x0) / L, uz = (z1 - z0) / L, nx = -uz, nz = ux; obox((x0 + x1) / 2 + nx * 0.06, (z0 + z1) / 2 + nz * 0.06, ux, uz, L / 2, 0.08, y - 0.07, y + 0.07, V_METAL, 0x8a8a84, false, 4);
    const double px = x1 - ux * 0.4 + nx * 0.02, pz = z1 - uz * 0.4 + nz * 0.02; obox(px - nx * 0.25, pz - nz * 0.25, ux, uz, 0.05, 0.05, -0.3, y, V_METAL, 0x7a7a74, false, 4);
  }
  // over a w x d footprint, the ridge along z; overN: the eave on the -x side; under: what its underside is of (-1: its trim)
  void gable(double w, double d, double y, double rise, double over, double overN, double overZ, int cell, int col, int endCell, int endCol, int under, Trim t) {
    const double hw = w / 2, ex = hw + over, exN = hw + overN, ez = d / 2 + overZ, ye = y - over * rise / hw, yeN = y - overN * rise / hw, yr = y + rise, sl = h2(ex, yr - ye) / 3, slN = h2(exN, yr - yeN) / 3, L = 2 * ez / 3;
    rect({ex, ye, ez}, {ex, ye, -ez}, {0, yr, -ez}, {0, yr, ez}, L, sl, cell, col); rect({-exN, yeN, -ez}, {-exN, yeN, ez}, {0, yr, ez}, {0, yr, -ez}, L, slN, cell, col);
    { const double z = d / 2, v = rise / 3, u = w / 3; tri({-hw, y, z}, {hw, y, z}, {0, yr, z}, 0, y / 3, u, y / 3, u / 2, y / 3 + v, endCell, endCol); tri({hw, y, -z}, {-hw, y, -z}, {0, yr, -z}, 0, y / 3, u, y / 3, u / 2, y / 3 + v, endCell, endCol); }
    if (over > 0.05 || overZ > 0.05) { const double yb = ye - t.th, ybN = yeN - t.th, yrb = yr - t.th; const int sc = under >= 0 ? under : t.cell, sl_ = under >= 0 ? 0xffffff : t.col;
      rect({0, yrb, ez}, {0, yrb, -ez}, {ex, yb, -ez}, {ex, yb, ez}, L, sl, sc, sl_); rect({0, yrb, -ez}, {0, yrb, ez}, {-exN, ybN, ez}, {-exN, ybN, -ez}, L, slN, sc, sl_);
      plain({ex, yb, ez}, {ex, yb, -ez}, {ex, ye, -ez}, {ex, ye, ez}, t.cell, t.col); plain({-exN, ybN, -ez}, {-exN, ybN, ez}, {-exN, yeN, ez}, {-exN, yeN, -ez}, t.cell, t.col);
      plain({0, yrb, ez}, {ex, yb, ez}, {ex, ye, ez}, {0, yr, ez}, t.cell, t.col); plain({-exN, ybN, ez}, {0, yrb, ez}, {0, yr, ez}, {-exN, yeN, ez}, t.cell, t.col); plain({ex, yb, -ez}, {0, yrb, -ez}, {0, yr, -ez}, {ex, ye, -ez}, t.cell, t.col); plain({0, yrb, -ez}, {-exN, ybN, -ez}, {-exN, yeN, -ez}, {0, yr, -ez}, t.cell, t.col); }
    const double r = 0.22, ry = yr - r * rise / ex + 0.02; const int c8 = darker(col, 0.8); rect({r, ry, ez}, {r, ry, -ez}, {0, yr + 0.12, -ez}, {0, yr + 0.12, ez}, L, 0.1, cell, c8); rect({-r, ry, -ez}, {-r, ry, ez}, {0, yr + 0.12, ez}, {0, yr + 0.12, -ez}, L, 0.1, cell, c8);
    if (t.gutter && det && over > 0.15) { gutter(ex, -ez, ex, ez, ye - 0.12); gutter(-exN, ez, -exN, -ez, (overN == over ? ye : yeN) - 0.12); }
  }
  void hip(double w, double d, double y, double rise, double over, int cell, int col, Trim t) {
    const double ex = w / 2 + over, ez = d / 2 + over, ye = y - over * rise / (w / 2), yr = y + rise, rz = hi(0, ez - ex), sx = h2(ex, yr - ye) / 3, sz = h2(ez - rz, yr - ye) / 3;
    quad({ex, ye, ez}, {ex, ye, -ez}, {0, yr, -rz}, {0, yr, rz}, 0, 0, 2 * ez / 3, 0, (ez + rz) / 3, sx, (ez - rz) / 3, sx, cell, col); quad({-ex, ye, -ez}, {-ex, ye, ez}, {0, yr, rz}, {0, yr, -rz}, 0, 0, 2 * ez / 3, 0, (ez + rz) / 3, sx, (ez - rz) / 3, sx, cell, col);
    tri({-ex, ye, ez}, {ex, ye, ez}, {0, yr, rz}, 0, 0, 2 * ex / 3, 0, ex / 3, sz, cell, col); tri({ex, ye, -ez}, {-ex, ye, -ez}, {0, yr, -rz}, 0, 0, 2 * ex / 3, 0, ex / 3, sz, cell, col); if (!(over > 0.05)) return;
    const double yb = ye - t.th, ix = w / 2, iz = d / 2; static const int S[4][2] = {{1, 1}, {1, -1}, {-1, -1}, {-1, 1}};
    for (int k = 0; k < 4; k++) { const int *p = S[k], *q = S[(k + 1) & 3]; plain({p[0] * ex, yb, p[1] * ez}, {q[0] * ex, yb, q[1] * ez}, {q[0] * ex, ye, q[1] * ez}, {p[0] * ex, ye, p[1] * ez}, t.cell, t.col); }
    for (int k = 0; k < 4; k++) { const int *p = S[k], *q = S[(k + 1) & 3]; plain({q[0] * ex, yb, q[1] * ez}, {p[0] * ex, yb, p[1] * ez}, {p[0] * ix, y - 0.05, p[1] * iz}, {q[0] * ix, y - 0.05, q[1] * iz}, t.cell, t.col); }
    if (t.gutter && det && over > 0.2) { const double g = ye - 0.12; gutter(ex, -ez, ex, ez, g); gutter(-ex, ez, -ex, -ez, g); gutter(ex, ez, -ex, ez, g); gutter(-ex, -ez, ex, -ez, g); }
  }
  static u32* cuts(Ring P, int& nt) { u32* t = mk<u32>(T, P.n * 3 + 3); int k = earFast(P, t); if (k >= 0) { nt = k / 3; return t; } Vec<u32> q(T); const int at[2] = {0, P.n}; earcut(P.p, at, 1, q); nt = q.n / 3; return q.p; }
  NI void flat(Ring P, double y, int cell, int col) {
    Mark m(T); int nt; const u32* t = cuts(P, nt); for (int i = 0; i < nt; i++) { Pt a = P.p[t[i * 3]], b = P.p[t[i * 3 + 1]], c = P.p[t[i * 3 + 2]]; if (!((b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z) > 0)) { const Pt q = b; b = c; c = q; } tri({a.x, y, a.z}, {b.x, y, b.z}, {c.x, y, c.z}, a.x / 3, a.z / 3, b.x / 3, b.z / 3, c.x / 3, c.z / 3, cell, col); }
  }
};

// ---- a place's buildings
struct Rec { float x, base, z, h, r, ob[6], ux, uz, cb[6]; u32 first, n, fp, nfp; i32 chunk, src; float wall[3], roof[3]; i32 cell, flags, kind, shape; float rect, walls, pitch, rise, over; }; // (ob, cb: x, z, ux, uz, hl, hw; cb: its box off the road; flags: RF_*; src: which footprint)
enum { RF_GLASS = 1, RF_THROUGH = 2, RF_IRR = 4, RF_WET = 8, RF_CHALET = 16, RF_STONES = 32, RF_TAGGED = 64, RF_PORCH = 128, RF_STEEPLE = 256, RF_WHOLE = 512 }; // (WHOLE: a hole in it is a hole in the box: always off a city)
static_assert(sizeof(Rec) == 160 || sizeof(void*) > 4);
struct Block { i32 i, j, first, n, built; }; // (a chunk: its key, its footprints in `order`)
struct Pier { double width; i32 area, first, n; };
struct Span { i32 pier, at; }; // (a pier's part: a platform (at -1) or the walk from point `at` on)
struct Piece { i16* pos; i8* tan; u16 *uv, *ix; u8 *col, *atl; double* parts; i32 vs, nv, ni, nMain, np[2], lv; double box[6], c[3]; };
static_assert(__builtin_offsetof(Piece, box) == 56 || sizeof(void*) > 4);
struct Village {
  const i16* head; const u32* start; const i32* pts; i32 nB; double chunk, wl, minA, seed0; i32 style, low; double lodge[8][3]; i32 nLodge; vil::Roads roads; double* segs; Solids* S;
  Row<Pier> piers; Row<Span> spans; const double* ppts; double* mid; u8* off; Row<Block> blocks; Row<i32> order, out; Row<Rec> recs; Row<double> fps; Mesh M; i32 cur, at, rec0, st[20]; Piece P; u32 packed; u8* lvl;
  enum { S_N, S_ROOF, S_TIER = 7, S_BALC, S_PORCH, S_WALK, S_STEEP, S_CUT, S_DROP, S_THROUGH, S_FLAT, S_IRR };
  Ring ringOf(int i) { const u32 a = start[i], n = start[i + 1] - a; Ring R = {mk<Pt>(T, n + 1), (int)n}; for (u32 k = 0; k < n; k++) R.p[k] = {pts[(a + k) * 2] / 10.0, pts[(a + k) * 2 + 1] / 10.0}; return R; }
  static void middle(Ring P, double& cx, double& cz, double& ar) { cx = cz = ar = 0; for (int k = 0; k < P.n; k++) { const Pt &a = P.p[k], &c = P.p[k + 1 == P.n ? 0 : k + 1]; cx += a.x; cz += a.z; ar += a.x * c.z - c.x * a.z; } cx /= P.n; cz /= P.n; ar *= 0.5; }
  // each footprint's middle, and whether it's too small to be built here (off); the piers' parts after them
  void look() {
    for (int i = 0; i < piers.n; i++) { if (piers.p[i].area) { if (piers.p[i].n > 2) spans.push({i, -1}); } else for (int k = 1; k < piers.p[i].n; k++) spans.push({i, k}); }
    mid = (double*)halloc((nB + spans.n) * 16 + 16); off = (u8*)halloc(nB + spans.n + 1); fill_(off, 0, nB + spans.n);
    for (int i = 0; i < nB; i++) { Mark m(T); if (start[i + 1] - start[i] < 3) { mid[i * 2] = mid[i * 2 + 1] = 0; off[i] = 1; continue; } double a; middle(ringOf(i), mid[i * 2], mid[i * 2 + 1], a); if (ab(a) < minA) off[i] = 1; }
    for (int s = 0; s < spans.n; s++) { const Pier& p = piers.p[spans.p[s].pier]; const Pt* q = (const Pt*)ppts + p.first; double x = 0, z = 0; if (spans.p[s].at < 0) for (int k = 0; k < p.n; k++) { x += q[k].x / p.n; z += q[k].z / p.n; } else { const Pt *a = q + spans.p[s].at - 1, *b = a + 1; x = (a->x + b->x) / 2; z = (a->z + b->z) / 2; } mid[(nB + s) * 2] = x; mid[(nB + s) * 2 + 1] = z; }
  }
  // the chunks: each its own (off: left out)
  void sort() {
    const int m = nB + spans.n; struct K { i32 i, j, k; }; Mark mk_(T); K* q = mk<K>(T, m + 1); int n = 0; for (int k = 0; k < m; k++) if (!off[k]) q[n++] = {ti(flo(mid[k * 2] / chunk)), ti(flo(mid[k * 2 + 1] / chunk)), k};
    sortS(q, n, [](const K& a, const K& b) { return a.i != b.i ? a.i < b.i : a.j < b.j; }); for (int k = 0; k < n; k++) { if (!k || q[k].i != q[k - 1].i || q[k].j != q[k - 1].j) blocks.push({q[k].i, q[k].j, k, 0, 0}); blocks.p[blocks.n - 1].n++; order.push(q[k].k); } hfree(mid); hfree(off); mid = 0; off = 0;
  }
  double away(const Block& b, double x, double z) const { const double x0 = b.i * chunk, z0 = b.j * chunk, dx = hi(0, hi(x0 - x, x - x0 - chunk)), dz = hi(0, hi(z0 - z, z - z0 - chunk)); return dx * dx + dz * dz; }
  // the chunks not built yet within r, nearest first (out)
  int wanted(double x, double z, double r) {
    out.n = 0; for (int k = 0; k < blocks.n; k++) if (!blocks.p[k].built && away(blocks.p[k], x, z) <= r * r) { out.push(k); const double d = away(blocks.p[k], x, z); int j = out.n - 1; while (j && away(blocks.p[out.p[j - 1]], x, z) > d) { out.p[j] = out.p[j - 1]; j--; } out.p[j] = k; } return out.n;
  }
  void begin(int c) { cur = c; at = 0; rec0 = recs.n; packed = 0; M.clear(); M.lyOff = 0; }
  int run(int most) { Block& b = blocks.p[cur]; for (; at < b.n && most > 0; at++, most--) { Mark m(T); const int k = order.p[b.first + at]; if (k < nB) house(k); else span(spans.p[k - nB]); } if (at >= b.n) b.built = 1; return b.n - at; }

  static double outside(Ring P, double x, double z) { bool in = false; double d = INF; for (int i = 0, j = P.n - 1; i < P.n; j = i++) { const Pt &a = P.p[j], &b = P.p[i]; if ((b.z > z) != (a.z > z) && x < (a.x - b.x) * (z - b.z) / (a.z - b.z) + b.x) in = !in; const double ex = b.x - a.x, ez = b.z - a.z; double l = ex * ex + ez * ez; if (l == 0) l = 1; const double t = clamp1(((x - a.x) * ex + (z - a.z) * ez) / l); d = lo(d, h2(a.x + ex * t - x, a.z + ez * t - z)); } return in ? 0 : d; }
  struct Obb { double ox, oz, ux, uz, hl, hw, ar; bool ok; };
  static Obb obb(Ring P) { Frame b; Obb o = {}; if (!frame(P, b, true)) return o; o.ok = true; o.ar = b.ar; o.ux = b.ux; o.uz = b.uz; o.hl = (b.f[1] - b.f[0]) / 2; o.hw = (b.f[3] - b.f[2]) / 2; const double u = (b.f[0] + b.f[1]) / 2, v = (b.f[2] + b.f[3]) / 2; if (o.hw > o.hl) { const double t = o.hl; o.hl = o.hw; o.hw = t; o.ux = -b.uz; o.uz = b.ux; } o.ox = u * b.ux - v * b.uz; o.oz = u * b.uz + v * b.ux; return o; }
  Rnd rngOf(double seed, double x, double z) const { return {(u32)ti(jround(x * 2)) * 73856093u ^ (u32)ti(jround(z * 2)) * 19349663u ^ (u32)ti(seed) * 83492791u}; }

  NI void house(int src) {
    const i16* H = head + src * 6; const int kind = H[0] / 100, rsTag = H[3] / 100; const double hTag = H[1] / 100.0, lv = H[2] / 100.0, rhTag = H[4] / 100.0, minH = H[5] / 100.0; Ring P = ringOf(src); double cx, cz, ar; middle(P, cx, cz, ar); Rnd r = rngOf(seed0, cx, cz);
    const bool trop = style == 1, rustic = style == 2, alpine = !style; Obb O = obb(P); if (!O.ok) return; const double A = ab(ar), rect = A / hi(1, O.ar); double g0 = INF, g1 = -INF; for (int k = 0; k < P.n; k++) { const double h = ground(P.p[k].x, P.p[k].z); g0 = lo(g0, h); g1 = hi(g1, h); }
    const bool wet = trop && (kind == 7 || g0 < wl + 0.2); if (wet ? A > 900 || g0 < wl - 15 : g0 < wl - 2) return; const double base = wet ? wl + DECK : g0 - 0.6;
    // ---- its roof: 0 flat, 1 gable, 2 hip, 5 a gable cut to the footprint. Gables and hips span its rectangle: only where it nearly is one
    bool boxy = rect >= 0.9; for (int q = 0; boxy && q < 16; q++) { static const double Q[16][2] = {{-1, -1}, {-1, -0.5}, {-1, 0}, {-1, 0.5}, {-1, 1}, {-0.5, -1}, {-0.5, 1}, {0, -1}, {0, 1}, {0.5, -1}, {0.5, 1}, {1, -1}, {1, -0.5}, {1, 0}, {1, 0.5}, {1, 1}}; const double a = Q[q][0] * O.hl, b = Q[q][1] * O.hw; if (outside(P, O.ox + O.ux * a - O.uz * b, O.oz + O.uz * a + O.ux * b) > 0.6) boxy = false; }
    const bool big = A > 450, small = A < 35; int roof = rsTag == 4 ? 1 : rsTag == 3 ? 2 : rsTag; if (roof < 0) roof = ((kind == 4 || kind == 6) && A > 350) || (trop && kind == 1 && big) ? 0 : 1; if (alpine && roof == 0 && kind != 4) roof = 1; if (!alpine && roof != 0 && O.hw > 16 && kind != 3 && !(rustic && (kind == 1 || kind == 5))) roof = 0;
    const double pick = r(); if (roof == 1 && rsTag < 0 && boxy && (alpine ? (kind == 1 || kind == 5 || kind == 6 ? pick < 0.4 : kind == 0 && A > 140 && pick < 0.15) : trop && (wet || kind == 5) && A < 500)) roof = 2; if ((roof == 1 || roof == 2) && !boxy) roof = 5;
    double pitch = kind == 3 ? 1.1 : trop && (wet || kind == 5) ? 0.95 : kind == 2 ? 0.5 : rustic ? 0.33 : trop ? 0.38 : 0.58, rise = 0, walls = 0, eave = 0;
    auto heights = [&]() {
      rise = roof == 0 ? 0 : rhTag > 0 ? rhTag : lo(O.hw * pitch * (O.hw > 16 ? 0.6 : 1), trop ? 5.5 : 9);
      if (hTag > 0) walls = hi(2.5, hTag - minH - rise); else if (lv > 0) walls = lv * 2.9 + 0.5;
      else if (trop) walls = wet ? 2.9 : small ? 2.5 : kind == 0 || kind == 7 ? 3.6 : kind == 1 ? 8.8 : kind == 3 ? 7.5 : kind == 5 ? (A > 600 ? 7.2 : 3.6) : 5.5;
      else if (rustic) walls = small ? 2.6 : kind == 0 ? (A > 220 ? 6.2 : 3.4) : kind == 1 || kind == 5 ? (A > 1500 ? 9.2 : 6.2) : kind == 2 ? 4 : kind == 3 ? 7 : 6;
      else walls = small ? 2.6 : kind == 0 ? (A > 160 ? 8.6 : 5.9) : kind == 1 ? 11.5 : kind == 2 ? 4.8 : kind == 3 ? 10 : kind == 4 ? 7.5 : kind == 5 ? 12.5 : 9.5;
      if (hTag > 0 && hTag - minH < walls + rise) rise = hi(0, hTag - minH - walls); eave = wet ? walls : (g0 + g1) / 2 + minH + walls - base; }; heights();
    // ---- its walls and colours, by the place
    const double hAbs = (g0 + g1) / 2; bool chalet = false, motel = false; int wc = 0, wcol = 0, rc = 0, rcol = 0; auto one = [&](const int* p, int n) { return p[ti(r() * n)]; };
    static const int PLASTER[7] = {0xf2ece0, 0xe8dcc4, 0xefe2c8, 0xdcd0b8, 0xe6dccc, 0xd8d4c8, 0xf0e8d8}, WOODS[4] = {0xffffff, 0xf0e0c8, 0xd8b898, 0xc8a080}, TILE[5] = {0x7a5444, 0x6e4a3c, 0x845a48, 0x664436, 0x8a6250}, GREY[4] = {0x6a6c70, 0x5a5c62, 0x7a7266, 0x666058}, SHING[5] = {0x6e6254, 0x5e544a, 0x7a6c5c, 0x645c54, 0x84786a},
      TWALL[8] = {0xf6f2e8, 0xf2ead6, 0xe6efe2, 0xf4dcc8, 0xd8eaee, 0xf6e6b8, 0xffffff, 0xe8d8c0}, TWOOD[4] = {0xfff0dc, 0xf4e0c4, 0xffffff, 0xe8d0b0}, TMETAL[8] = {0xa8442e, 0x8e3a2a, 0x3f6e52, 0x3d5f86, 0xc8c8c4, 0xb8b4aa, 0x5a7a8a, 0x7a2e2a}, THATCH[5] = {0xc8b494, 0xb8a282, 0xd8c49e, 0xa8947a, 0xe6cc96},
      RLOG[5] = {0xd8b898, 0xc8a07c, 0xe8c8a8, 0xb88c68, 0xf0d8bc}, STUCCO[5] = {0xd8b896, 0xc8a07a, 0xe0c8a8, 0xbc9474, 0xd4ae8c}, RMETAL[6] = {0x3f5e48, 0x4a6a4a, 0x56704e, 0x35503e, 0x6a4e3a, 0x5a4232}, RSHING[3] = {0x6a5444, 0x5a463a, 0x7a6250};
    if (trop) {
      const bool thatch = (wet || kind == 5 || (kind == 0 && r() < 0.12)) && A < 600, timber = wet || (thatch && r() < 0.6) || r() < 0.15; static const int W3[3] = {V_WIN, V_WIN, V_CLAPW};
      wc = kind == 3 ? V_CHURCH : timber ? V_TIMBERW : kind == 4 ? V_CONC : small ? V_PLAIN : one(W3, 3); wcol = kind == 3 ? 0xf6f4ee : timber ? one(TWOOD, 4) : one(TWALL, 8); rc = thatch ? V_THATCH : V_SEAM; rcol = thatch ? one(THATCH, 5) : one(TMETAL, 8);
    } else if (rustic) {
      bool park = false; for (int k = 0; k < nLodge; k++) if (h2(cx - lodge[k][0], cz - lodge[k][1]) < lodge[k][2]) park = true; const double u = r();
      if (kind == 1 || kind == 5) { if (park && u < 0.8) { wc = eave > 4.5 ? V_LODGE : V_LOGW; wcol = one(RLOG, 5); } else { const bool log = u > 0.8; wc = log ? V_LOGW : V_ADOBEW; wcol = one(log ? RLOG : STUCCO, 5); motel = eave > 4.5 && O.hl > 6; } }
      else if (kind == 3) { wc = V_CHURCH; wcol = 0xece4d6; } else if (kind == 4) { wc = A > 600 ? V_METAL : V_CONC; wcol = A > 600 ? 0xb8aa98 : 0xd8ccb8; } else if (kind == 6) { wc = V_ADOBEW2; wcol = one(STUCCO, 5); } else if (kind == 2) { wc = V_BOARDS; wcol = 0xb89878; }
      else { const bool log = u < (park ? 0.7 : 0.4); wc = log ? (small ? V_LOG : V_LOGW) : small ? V_ADOBE : V_ADOBEW; wcol = one(log ? RLOG : STUCCO, 5); }
      const bool metal = kind == 4 || r() < 0.75; rc = metal ? V_SEAM : V_SHINGLE; rcol = kind == 4 ? 0x8a8c8a : metal ? one(RMETAL, 6) : one(RSHING, 3);
    } else {
      const double s = clamp1((hAbs - 500) / 500); chalet = (kind == 0 || kind == 5 || kind == 2) && r() < (kind == 2 ? 0.75 : s * s * (3 - 2 * s) * 0.4 + 0.3);
      if (kind == 2) { wc = chalet ? V_WOOD : V_BOARDS; wcol = chalet ? one(WOODS, 4) : 0xd8c8b0; } else if (chalet) { wc = eave > 4.8 ? V_CHALET : V_WOODW; wcol = one(WOODS, 4); } else if (kind == 1) { wc = r() < 0.5 ? V_APT : V_BALC; wcol = one(PLASTER, 7); }
      else if (kind == 3) { wc = V_CHURCH; wcol = 0xf4f2ec; } else if (kind == 4) { wc = A > 600 ? V_METAL : V_CONC; wcol = A > 600 ? 0xc8ccd0 : 0xe0ddd6; } else if (kind == 5) { wc = V_BALC; wcol = one(PLASTER, 7); } else if (kind == 6) { wc = V_WIN; wcol = one(PLASTER, 7); }
      else { static const int W3[3] = {V_WGREEN, V_WIN, V_WBLUE}; wc = small ? V_PLAIN : one(W3, 3); wcol = one(PLASTER, 7); }
      const double u = r(); const int st_ = kind == 4 ? 1 : chalet ? (u < 0.55 ? 2 : u < 0.85 ? 1 : 0) : u < 0.45 ? 0 : 1; rcol = st_ == 0 ? one(TILE, 5) : st_ == 1 ? one(GREY, 4) : one(SHING, 5); rc = st_ == 0 ? (r() < 0.5 ? V_TILES : V_DARKTILE) : st_ == 2 ? V_SHINGLE : kind == 4 ? V_SEAM : V_SLATE;
    }
    // ---- a chalet's gable faces the valley (the ridge swapped across when it should), under wide eaves
    double overZ = -1; auto orient = [&]() {
      if (!(alpine && chalet && (roof == 1 || roof == 5)) || O.hl > O.hw * 1.7) return; const double d = O.hl + 6, e = O.hw + 6, ox = O.ox, oz = O.oz, ux = O.ux, uz = O.uz; bool across;
      const double gu = (m_land(ox + ux * d, oz + uz * d) - m_land(ox - ux * d, oz - uz * d)) / (2 * d), gn = (m_land(ox - uz * e, oz + ux * e) - m_land(ox + uz * e, oz - ux * e)) / (2 * e);
      if (h2(gu, gn) > 0.05) across = ab(gn) > ab(gu); else { const u8* w = streetWalls(T, roads, P, 8, 0, 0.6); double su = 0, sn = 0; for (int k = 0; k < P.n; k++) if (w[k]) { const Pt &a = P.p[k], &c = P.p[(k + 1) % P.n]; const double ex = c.x - a.x, ez = c.z - a.z; su += ab(ex * ux + ez * uz); sn += ab(-ex * uz + ez * ux); } across = su > sn * 1.2; }
      if (across) { O.ux = -uz; O.uz = ux; const double t = O.hl; O.hl = O.hw; O.hw = t; } };
    if (trop && rc == V_THATCH && roof != 0) { pitch = 0.95; heights(); }
    if (alpine && chalet && roof != 0 && roof != 3) { Rnd q = rngOf(seed0 + 23, cx, cz); pitch = kind == 2 ? 0.45 : 0.42; orient(); heights(); overZ = lo(2.1, 1.4 + O.hw * 0.08); if ((kind == 2 && q() < 0.3) || (hAbs > 1000 && q() < 0.1)) rc = V_STONES; }
    const int seed = ti(r() * 255); const double extra = r();
    // ---- set back from the roads, or left out where one runs through it
    const SB sb = setBack(roads, P, A >= MAJ_A || hTag >= MAJ_H || lv >= 8, walls + rise, hTag > 0 || lv > 0, roof == 1 || roof == 2); if (sb.through) st[S_THROUGH]++; if (sb.drop) { st[S_DROP]++; return; }
    if (sb.cut) { st[S_CUT]++; P = sb.P; middle(P, cx, cz, ar); const Obb q = obb(P); if (q.ok) O = q; else { const Obb first = obb(ringOf(src)); O = first; } if (overZ >= 0) orient(); heights(); }
    const int n = P.n; const Box own = {O.ox, O.oz, O.ux, O.uz, O.hl, O.hw, 0}, cb = fitBox(roads, own); if (cb.fit && (roof == 1 || roof == 2)) { roof = 5; st[S_FLAT]++; }
    const bool irr = (cb.fit && 4 * cb.hl * cb.hw < 0.93 * ab(ar)) || irregular(P, ab(ar), O.ox, O.oz, O.ux, O.uz, O.hl, O.hw); if (irr) st[S_IRR]++;
    // ---- what it's made of
    const u32 n0 = M.n; M.seed = seed; M.lyOff = wet ? 0 : hAbs - base; M.world(base); const double ox = O.ox, oz = O.oz, ux = O.ux, uz = O.uz, hl = O.hl, hw = O.hw, nx = -uz, nz = ux; const bool ccw = ar > 0; auto edge = [&](int k, Pt& s, Pt& e) { const Pt a = P.p[k], c = P.p[k + 1 == n ? 0 : k + 1]; if (ccw) { s = c; e = a; } else { s = a; e = c; } };
    const bool porch = roof == 1 && !wet && ((trop && (kind == 0 || kind == 7) && !small && A < 400 && hl > 3) || motel); int side = 1; if (porch) { const double d = hw + 3; side = ground(ox + nx * d, oz + nz * d) <= ground(ox - nx * d, oz - nz * d) ? 1 : -1; }
    int walkK = -1; if (motel && roof == 5) { double bl = 0; for (int k = 0; k < n; k++) { const Pt &a = P.p[k], &c = P.p[(k + 1) % n]; const double L = h2(c.x - a.x, c.z - a.z); if (L > bl) { bl = L; walkK = k; } } }
    int front = -1, rear = 0; double yf = 0; const bool fac = facades(wc, kind, chalet, wet, eave, rngOf(seed0 + 11, cx, cz)(), front, rear, yf); const u8* street = fac && front >= 0 ? streetWalls(T, roads, P, 8, 0, 0.6) : 0;
    for (int k = 0; k < n; k++) { Pt s, e; edge(k, s, e); int cell = wc; double u0 = 0, y = 0; const double L = h2(e.x - s.x, e.z - s.z);
      if (motel) { const double on = ((s.z - e.z) * nx + (e.x - s.x) * nz) / (L == 0 ? 1 : L); if (porch ? on * side > 0.7 : k == walkK) cell = V_MOTEL; } else if (fac) { const bool f = street && street[k]; cell = f ? front : rear; y = M.lyOff + yf; if (f) u0 = -flo(hi(1, jround(L / 3)) / 2); }
      M.wall(s, e, 0, eave, cell, wcol, u0, y); }
    if (walkK >= 0) { Pt s, e; edge(walkK, s, e); walkway(s, e, eave); }
    const double turn = porch && side < 0 ? -1 : 1, l1 = h2(ux, uz), cs = uz / l1, sn = ux / l1; const int up = wc >= NCELL ? ti(facO[wc - NCELL][F_upper]) : wc, endCell = up == V_WOODW ? V_WOOD : up == V_LOGW ? V_LOG : up == V_TIMBERW || up == V_CLAPW ? V_CLAP : up == V_ADOBEW || up == V_ADOBEW2 || up == V_MOTEL ? V_ADOBE : up == V_STONEW ? V_STONE : up == V_CONC || up == V_METAL || up == V_BOARDS || up == V_WOOD ? up : V_PLAIN; // (a gable's end: the upper floors' wall without windows)
    if (roof == 1 || roof == 2) {
      M.frame(ox, base, oz, cs * turn, sn * turn); const bool thatch = rc == V_THATCH; const double over = kind == 4 ? 0.3 : chalet ? 1.2 : thatch ? 1.0 : 0.6, deep = porch ? (motel ? 2.3 : 2.6) : over;
      const Trim t = thatch ? Trim{V_THATCH, darker(rcol, 0.72), 0.4, false} : chalet ? Trim{V_WOOD, 0x6a5038, 0.3, true} : Trim{V_TRIM, 0xf0eee8, roof == 1 ? 0.22 : 0.2, true};
      if (roof == 1) M.gable(hw * 2, hl * 2, eave, rise, over, deep, overZ >= 0 ? overZ : over, rc, rcol, endCell, wcol, chalet ? V_WOOD : -1, t); else M.hip(hw * 2, hl * 2, eave, rise, over, rc, rcol, t);
      if (porch) veranda(hw, hl, eave, rise, deep, motel);
      if (chalet && roof == 1 && wc == V_CHALET && hw > 2.5 && extra < 0.6) { const double zs = ground(ox + ux * (hl + 2), oz + uz * (hl + 2)) <= ground(ox - ux * (hl + 2), oz - uz * (hl + 2)) ? 1 : -1; balcony(hw - 0.4, hl * zs, zs, M.lyOff + 2.8); st[S_BALC]++; }
    } else if (roof == 5) cutGable(P, ccw, ox, oz, nx, nz, hw, eave, rise, rc, rcol, endCell, wcol); else M.flat(P, eave, V_GRAVEL, kind == 4 ? 0x9a968e : 0x8a867e);
    const bool steeple = kind == 3 && A > 50; if (steeple) { // (a white tower at an end of the nave, or wherever along it it stands inside the walls, up through the roof, a spire on top)
      const double s = hi(3, lo(6, hw * 1.2)); auto fits = [&](double z) { double m = -INF; for (int q = 0; q < 4; q++) { const double a = q == 1 || q == 2 ? 1 : -1, b = q > 1 ? 1 : -1; m = hi(m, outside(P, ox + ux * (z + a * s / 2) + nx * b * s / 2, oz + uz * (z + a * s / 2) + nz * b * s / 2)); } return m; };
      double zt = (hl - s / 2) * (extra < 0.5 ? 1 : -1); if (fits(zt) > 0.5) { const double was = zt, Z[4] = {-was, 0, was * 0.5, -was * 0.5}; for (int q = 0; q < 4; q++) if (fits(Z[q]) < fits(zt)) zt = Z[q]; }
      const double y1 = eave + rise + hi(3, s * 0.9); M.frame(ox, base, oz, cs, sn); M.box(0, 0, zt, s, y1, s, V_PLAIN, wcol); M.frame(ox + ux * zt, base, oz + uz * zt, cs, sn); M.hip(s + 0.3, s + 0.3, y1, s * (trop ? 1.4 : 2.2), 0, trop ? V_SEAM : rustic ? V_SHINGLE : V_SLATE, trop ? 0xa8442e : rustic ? 0x5a463a : 0x4a4c52, {V_TRIM, 0xf0eee8, 0.2, true}); }
    if (wet) stilts(ox, oz, ux, uz, hl, hw, base); M.lyOff = 0;
    st[S_N]++; st[S_ROOF + roof]++; if (chalet && wc == V_CHALET) st[S_TIER]++; if (porch) st[S_PORCH]++; if (walkK >= 0) st[S_WALK]++; if (steeple) st[S_STEEP]++;
    // ---- what's solid, and what destruction.js knows it by
    Rec R = {}; R.x = cx; R.base = base; R.z = cz; R.h = eave + rise; R.r = sqr(ab(ar) / PI); const Box b = irr ? Box{ox, oz, ux, uz, hl + FOOT_OUT, hw + FOOT_OUT, 0} : cb; auto put = [](float* o, const Box& q) { o[0] = q.x; o[1] = q.z; o[2] = q.ux; o[3] = q.uz; o[4] = q.hl; o[5] = q.hw; }; put(R.ob, b); put(R.cb, cb); R.ux = ux; R.uz = uz; R.first = n0; R.n = M.n - n0; R.fp = fps.n; R.nfp = n; for (int k = 0; k < n; k++) { fps.push(P.p[k].x); fps.push(P.p[k].z); } fps.push(ux); fps.push(uz);
    R.chunk = cur; R.src = src; made(R); R.flags |= (sb.through ? RF_THROUGH : 0) | (irr ? RF_IRR : 0) | (wet ? RF_WET : 0) | (chalet ? RF_CHALET : 0) | (rc == V_STONES ? RF_STONES : 0) | (hTag > 0 || lv > 0 ? RF_TAGGED : 0) | (porch || walkK >= 0 ? RF_PORCH : 0) | (steeple ? RF_STEEPLE : 0); R.kind = kind; R.shape = roof; R.rect = rect; R.walls = walls; R.pitch = roof == 0 ? 0 : rise / hi(0.1, hw); R.rise = rise; R.over = h2(chalet ? 1.2 : 0.6, overZ >= 0 ? overZ : chalet ? 1.2 : 0.6);
    const double q[6] = {b.x, b.z, b.ux, b.uz, b.hl, b.hw}; S->add(q, base, base + R.h, 0, src, irr, 0, recs.n); recs.push(R);
  }
  // what a building's made of, from its vertices: its walls' code (most of them), its walls' and roof's colours, glass
  void made(Rec& R) {
    u32 cnt[64] = {0}, nw = 0, nr = 0, glass = 0; double w[3] = {0, 0, 0}, f[3] = {0, 0, 0}; int order_[64], no = 0; for (u32 i = R.first; i < R.first + R.n; i += 4) { const int ny = M.nor[i * 3 + 1], c = M.atl[i * 4] & 63; const u8* C = M.col + i * 3; if (ny > -40 && ny < 40) { for (int k = 0; k < 3; k++) w[k] += C[k] / 255.0; nw++; if (!cnt[c]++) order_[no++] = c; glass += c == V_GLASS_; } else if (ny > 40) { for (int k = 0; k < 3; k++) f[k] += C[k] / 255.0; nr++; } }
    R.cell = 0; u32 best = 0; for (int k = 0; k < no; k++) if (cnt[order_[k]] > best) { best = cnt[order_[k]]; R.cell = order_[k]; } for (int k = 0; k < 3; k++) { R.wall[k] = nw ? w[k] / nw : -1; R.roof[k] = nr ? f[k] / nr : -1; } if (glass > nw * 0.3) R.flags |= RF_GLASS;
  }
  static const int V_GLASS_ = 13;
  // ---- ground floors (facade programs): front the walls on a street, rear the others, yf the floor above the mean ground; false: plain walls
  bool facades(int cell, int kind, bool chalet, bool wet, double eave, double u, int& front, int& rear, double& yf) {
    static const int stone = 0x8a867e, slab = 0xc8c2b6; double o[FN]; auto plinth = [&](int ground_, double gH, int col) { facPlain(o, cell); o[F_ground] = ground_; o[F_gH] = gH; o[F_metric] = 1; o[F_groundCol] = linHex(col); }; auto with = [&](int door) { double q[FN]; cp_(q, o, sizeof q); q[F_door] = door; q[F_doorUp] = 1; return facade(q); };
    if (style == 2) { if (!(cell == V_ADOBEW && eave > 2.5)) return false; facPlain(o, cell); front = with(V_ADOBED); rear = cell; return true; }
    if (style == 1) { if (wet || !(cell == V_WIN || cell == V_CLAPW || cell == V_PLAIN)) return false; plinth(V_CONC, 0.3, slab); front = with(cell == V_CLAPW ? V_CLAPD : V_DOOR); rear = facade(o); return true; }
    if (cell == V_CHALET) { facPlain(o, V_WOODW); o[F_ground] = V_MASONW; o[F_gH] = 2.8; o[F_door] = V_MASOND; front = facade(o); rear = cell; yf = -0.2; return true; }
    if (chalet || kind == 2) { plinth(V_STONE, 0.8, stone); front = cell == V_WOODW ? with(V_WOODD) : facade(o); rear = facade(o); return true; }
    if (eave < 3) return false; if (eave > 7 && ((kind == 5 && u < 0.6) || (kind == 4 && cell == V_CONC && u < 0.7) || (kind == 1 && u < 0.3))) { facPlain(o, cell); o[F_ground] = V_SHOP; o[F_door2] = V_SHOPD; o[F_every] = 3; o[F_gH] = 3.6; o[F_band] = 0.35; o[F_bandCell] = V_PLAIN; o[F_shop] = 1; front = facade(o); plinth(V_CONC, 0.5, stone); rear = facade(o); yf = 0.6; return true; }
    plinth(V_CONC, 0.5, stone); front = cell == V_WIN || cell == V_WGREEN || cell == V_WBLUE || cell == V_APT || cell == V_BALC || cell == V_PLAIN ? with(V_DOOR) : facade(o); rear = facade(o); return true;
  }
  // ---- a gable roof cut to any footprint: a ridge along the long axis, its two planes over the footprint grown by a short eave
  NI void cutGable(Ring P, bool ccw, double ox, double oz, double nx, double nz, double hw, double eave, double rise, int cell, int col, int endCell, int wcol) {
    const double k = rise / hw, sl = h2(1, k) / 3, ux = nz, uz = -nx, OV = 0.45; const int n = P.n; auto vOf = [&](const Pt& p) { return (p.x - ox) * nx + (p.z - oz) * nz; }; auto hOf = [&](const Pt& p) { return eave + rise - ab(vOf(p)) * k; }; auto cut = [&](const Pt& p, const Pt& q) -> Pt { const double a = vOf(p), b = vOf(q), t = a / (a - b); return {p.x + (q.x - p.x) * t, p.z + (q.z - p.z) * t}; };
    for (int i = 0; i < n; i++) { const Pt a = P.p[i], c = P.p[(i + 1) % n], s = ccw ? c : a, e = ccw ? a : c; Pt L3[3]; int m = 0; L3[m++] = s; if (vOf(s) * vOf(e) < 0) L3[m++] = cut(s, e); L3[m++] = e; double u0 = 0;
      for (int j = 1; j < m; j++) { const Pt p = L3[j - 1], q = L3[j]; const double L = h2(q.x - p.x, q.z - p.z), hp_ = hOf(p), hq = hOf(q), u1 = u0 + L / 3, v = eave / 3;
        if (L > 0.05 && (hp_ > eave + 0.05 || hq > eave + 0.05)) { if (hp_ < eave + 0.02) M.tri({p.x, eave, p.z}, {q.x, eave, q.z}, {q.x, hq, q.z}, u0, v, u1, v, u1, hq / 3, endCell, wcol); else if (hq < eave + 0.02) M.tri({p.x, eave, p.z}, {q.x, eave, q.z}, {p.x, hp_, p.z}, u0, v, u1, v, u0, hp_ / 3, endCell, wcol); else M.quad({p.x, eave, p.z}, {q.x, eave, q.z}, {q.x, hq, q.z}, {p.x, hp_, p.z}, u0, v, u1, v, u1, hq / 3, u0, hp_ / 3, endCell, wcol); }
        u0 = u1; } }
    const double sg = ccw ? 1 : -1; Ring Q = {mk<Pt>(T, n + 1), n}; for (int i = 0; i < n; i++) { const Pt p = P.p[i], a = P.p[(i + n - 1) % n], c = P.p[(i + 1) % n]; double l1 = h2(p.x - a.x, p.z - a.z), l2 = h2(c.x - p.x, c.z - p.z); if (l1 == 0) l1 = 1; if (l2 == 0) l2 = 1; const double m1x = sg * (p.z - a.z) / l1, m1z = -sg * (p.x - a.x) / l1, m2x = sg * (c.z - p.z) / l2, m2z = -sg * (c.x - p.x) / l2, f = OV / hi(0.5, 1 + m1x * m2x + m1z * m2z); Q.p[i] = {p.x + (m1x + m2x) * f, p.z + (m1z + m2z) * f}; }
    for (int i = 0; Q.n > 3 && i < Q.n;) { const Pt a = Q.p[(i + Q.n - 1) % Q.n], p = Q.p[i], c = Q.p[(i + 1) % Q.n]; const double L = h2(c.x - a.x, c.z - a.z), d = L > 1e-6 ? ab((c.x - a.x) * (p.z - a.z) - (c.z - a.z) * (p.x - a.x)) / L : h2(p.x - a.x, p.z - a.z); if (d < 0.2) { for (int j = i; j + 1 < Q.n; j++) Q.p[j] = Q.p[j + 1]; Q.n--; } else i++; } // (a curve's extra points: under the eave they'd only cost vertices)
    for (double sgn = 1; sgn >= -1; sgn -= 2) {
      Pt* H = mk<Pt>(T, Q.n * 2 + 2); int nh = 0; for (int i = 0; i < Q.n; i++) { const Pt p = Q.p[(i + Q.n - 1) % Q.n], q = Q.p[i]; const double vp = sgn * vOf(p), vq = sgn * vOf(q); if ((vp >= 0) != (vq >= 0)) H[nh++] = cut(p, q); if (vq >= 0) H[nh++] = q; }
      Ring R = {mk<Pt>(T, nh + 1), 0}; for (int i = 0; i < nh; i++) { const Pt a = H[i], b = H[(i + 1) % nh]; if (h2(a.x - b.x, a.z - b.z) > 0.01) R.p[R.n++] = a; } if (R.n < 3) continue;
      int nt, m = 0; u32* t = Mesh::cuts(R, nt); for (int i = 0; i < nt; i++) { const u32 a = t[i * 3], b = t[i * 3 + 1], c = t[i * 3 + 2]; const Pt pa = R.p[a], pb = R.p[b], pc = R.p[c]; const double w = (pb.z - pa.z) * (pc.x - pa.x) - (pb.x - pa.x) * (pc.z - pa.z); if (ab(w) > 0.02) { t[m++] = a; t[m++] = w > 0 ? b : c; t[m++] = w > 0 ? c : b; } }
      P3* X = mk<P3>(T, R.n); Pt* U = mk<Pt>(T, R.n); for (int i = 0; i < R.n; i++) { const Pt p = R.p[i]; X[i] = {p.x, hOf(p), p.z}; U[i] = {((p.x - ox) * ux + (p.z - oz) * uz) / 3, (hw - ab(vOf(p))) * sl}; }
      M.fan(X, U, R.n, t, m / 3, cell, col); if (M.det) { for (int i = 0; i < R.n; i++) X[i].y -= 0.16; for (int i = 0; i < m; i += 3) { const u32 q = t[i + 1]; t[i + 1] = t[i + 2]; t[i + 2] = q; } M.fan(X, U, R.n, t, m / 3, V_TRIM, 0xe6e2da); }
    }
  }
  // ---- what stands round it (a gable's frame: the porch under the roof's deep -x side)
  void veranda(double hw, double hl, double eave, double rise, double deep, bool motel) {
    const int sides = low ? 8 : 13; auto post = [&](double x, double z, int c, int col) { M.obox(x, z, 1, 0, 0.1, 0.1, 0, eave - (-x - hw) * rise / hw - 0.24, c, col, false, sides); }; // (up to the roof's underside; Low: only the face out from under it)
    if (motel) { const double y = 3.6, x1 = -(hw + 1.9), b = y - 0.25; M.face({x1, y, -hl}, {-hw, y, -hl}, {-hw, y, hl}, {x1, y, hl}, V_CONC, 0xc8c0b4, 0, 1, 0); M.face({x1, b, -hl}, {-hw, b, -hl}, {-hw, b, hl}, {x1, b, hl}, V_CONC, 0xb0a89c, 0, -1, 0); M.face({x1, b, -hl}, {x1, b, hl}, {x1, y, hl}, {x1, y, -hl}, V_CONC, 0xc8c0b4, -1, 0, 0);
      M.rail({x1 + 0.05, y, -hl}, {x1 + 0.05, y, hl}, {x1 + 0.05, y + 1, hl}, {x1 + 0.05, y + 1, -hl}, V_RAILI, 0x4a3a2c, 2 * hl / 1.2); const int m = ti(hi(2, jround(2 * hl / 5) + 1)); for (int k = 0; k < m; k++) post(x1 + 0.15, -hl + 0.3 + (2 * hl - 0.6) * k / (m - 1), V_DARKWOOD, 0x6a4a30); }
    else { const double x0 = -(hw + deep - 0.3), y = 0.75; M.face({x0 - 0.15, y, -hl}, {-hw, y, -hl}, {-hw, y, hl}, {x0 - 0.15, y, hl}, V_CONC, 0xd8d2c8, 0, 1, 0); post(x0, -hl + 0.3, V_TRIM, 0xf2f0ea); if (hl > 6) post(x0, 0, V_TRIM, 0xf2f0ea); post(x0, hl - 0.3, V_TRIM, 0xf2f0ea); }
  }
  void walkway(Pt s, Pt e, double eave) { // (a motel's, along a wall: a slab, its railing, posts, a lean-to cover)
    const double L = h2(e.x - s.x, e.z - s.z); if (L < 4) return; const double ux = (e.x - s.x) / L, uz = (e.z - s.z) / L, ox = -uz, oz = ux, y = 3.6, D = 1.9, b = y - 0.25; auto at = [&](double t, double d, double h) -> P3 { return {s.x + ux * t + ox * d, h, s.z + uz * t + oz * d}; };
    M.face(at(0, 0, y), at(L, 0, y), at(L, D, y), at(0, D, y), V_CONC, 0xc8c0b4, 0, 1, 0); M.face(at(0, 0, b), at(L, 0, b), at(L, D, b), at(0, D, b), V_CONC, 0xb0a89c, 0, -1, 0); M.face(at(0, D, b), at(L, D, b), at(L, D, y), at(0, D, y), V_CONC, 0xc8c0b4, ox, 0, oz); M.rail(at(0, D - 0.05, y), at(L, D - 0.05, y), at(L, D - 0.05, y + 1), at(0, D - 0.05, y + 1), V_RAILI, 0x4a3a2c, L / 1.2);
    const double top = hi(y + 2.4, eave - 0.1), lw = top - 0.5; M.face(at(0, 0, top), at(L, 0, top), at(L, D + 0.3, lw), at(0, D + 0.3, lw), V_SEAM, 0x4a6a4a, 0, 1, 0); M.face(at(0, 0, top - 0.12), at(L, 0, top - 0.12), at(L, D + 0.3, lw - 0.12), at(0, D + 0.3, lw - 0.12), V_TRIM, 0xe8e4dc, 0, -1, 0);
    const int m = ti(hi(2, jround(L / 5) + 1)); for (int k = 0; k < m; k++) { const P3 p = at(0.3 + (L - 0.6) * k / (m - 1), D - 0.1, 0); M.box(p.x, 0, p.z, 0.2, lw - 0.1, 0.2, V_DARKWOOD, 0x6a4a30); }
  }
  void balcony(double hx, double zE, double zs, double y) { // (a chalet's, across the gable end at zE)
    const double z1 = zE + zs * 1.2, z = z1 - zs * 0.05; M.face({-hx, y, zE}, {hx, y, zE}, {hx, y, z1}, {-hx, y, z1}, V_WOOD, 0x8a6a4a, 0, 1, 0); M.face({-hx, y - 0.2, zE}, {hx, y - 0.2, zE}, {hx, y - 0.2, z1}, {-hx, y - 0.2, z1}, V_WOOD, 0x7a5a3e, 0, -1, 0); M.rail({-hx * zs, y, z}, {hx * zs, y, z}, {hx * zs, y + 1, z}, {-hx * zs, y + 1, z}, V_RAILW, 0xb08a64, 2 * hx / 1.5);
  }
  void pile(double x, double z, double y0, double y1, double w, int col) { M.box(x, y0, z, w, y1 - y0, w, V_DARKWOOD, col); }
  void stilts(double ox, double oz, double ux, double uz, double hl, double hw, double base) { // (an overwater bungalow's deck, wide on the side facing the deepest water, on piles down to the lagoon's floor)
    const double nx = -uz, nz = ux, D[4][3] = {{ux, uz, hl}, {-ux, -uz, hl}, {nx, nz, hw}, {-nx, -nz, hw}}; int deep = 0; double least = INF, m[4] = {1.2, 1.2, 1.2, 1.2}; for (int k = 0; k < 4; k++) { const double g = ground(ox + D[k][0] * (D[k][2] + 6), oz + D[k][1] * (D[k][2] + 6)); if (g < least) { least = g; deep = k; } } m[deep] = 3.8;
    const double cu = (m[0] - m[1]) / 2, cn = (m[2] - m[3]) / 2, hu = hl + (m[0] + m[1]) / 2, hn = hw + (m[2] + m[3]) / 2, dx = ox + ux * cu + nx * cn, dz = oz + uz * cu + nz * cn; M.world(0); M.obox(dx, dz, ux, uz, hu, hn, base - 0.3, base, V_BOARDS, 0xb08a62);
    static const int Q[8][2] = {{-1, -1}, {1, -1}, {1, 1}, {-1, 1}, {0, -1}, {0, 1}, {-1, 0}, {1, 0}}; for (int k = 0; k < (low ? 4 : 8); k++) { const double px = dx + ux * Q[k][0] * (hu - 0.3) + nx * Q[k][1] * (hn - 0.3), pz = dz + uz * Q[k][0] * (hu - 0.3) + nz * Q[k][1] * (hn - 0.3); pile(px, pz, lo(wl - 0.5, ground(px, pz)), base - 0.3, 0.36, 0x4a3a2c); }
  }
  // ---- piers and jetties: plank decks on piles
  void span(const Span& s) {
    const Pier& p = piers.p[s.pier]; const Pt* q = (const Pt*)ppts + p.first; auto deck = [&](double x, double z) { return hi(wl + DECK, ground(x, z) + 0.25); }; M.world(0); M.lyOff = 0;
    if (s.at < 0) { Ring P = {(Pt*)q, p.n}; double cx = 0, cz = 0; for (int k = 0; k < p.n; k++) { cx += q[k].x / p.n; cz += q[k].z / p.n; } M.flat(P, deck(cx, cz), V_BOARDS, 0x9a7a58); return; }
    const Pt a = q[s.at - 1], b = q[s.at]; const double L = h2(b.x - a.x, b.z - a.z), w = p.width; if (L < 0.5) return; const double ux = (b.x - a.x) / L, uz = (b.z - a.z) / L, y = hi(deck(a.x, a.z), deck(b.x, b.z)); M.obox((a.x + b.x) / 2, (a.z + b.z) / 2, ux, uz, L / 2 + w * 0.3, w / 2, y - 0.25, y, V_BOARDS, 0x9a7a58);
    for (double t = 0; t <= L; t += 4) for (double sd = -1; sd <= 1; sd += 2) { const double px = a.x + ux * t - uz * sd * (w / 2 - 0.15), pz = a.z + uz * t + ux * sd * (w / 2 - 0.15), g = ground(px, pz); if (g > y - 0.6) continue; pile(px, pz, lo(g, wl - 0.5), y - 0.25, 0.24, 0x5a4634); }
  }

  // ---- the chunk as the render core draws it: its next piece (0: no more), the vertices of a run of its triangles spanning under 65,536, 28 bytes
  // each, about the piece's middle; the triangles by what draws them (cut-out cells apart), distance level and tile (PIECE m), each such part with its box
  int pack() {
    static const double PIECE = 125, LIFT = 48; const u32 nt = M.ni / 3; if (packed >= nt) return 0; T.reset(); const u32* I = M.idx; u32 vs = ~0u, vm = 0, t0 = packed, t1 = t0;
    if (!t0) { hfree(lvl); lvl = (u8*)halloc(nt + 1); fill_(lvl, 0, nt); for (int s = 0; s < 2; s++) { const Row<u32>& R = s ? M.far : M.near; for (int k = 0; k < R.n; k += 2) fill_(lvl + R.p[k] / 3, s + 1, R.p[k + 1] / 3); } }
    for (; t1 < nt; t1++) { const u32 *q = I + t1 * 3; u32 a = q[0], b = q[0]; for (int j = 1; j < 3; j++) { if (q[j] < a) a = q[j]; if (q[j] > b) b = q[j]; } const u32 s = a < vs ? a : vs, m = b > vm ? b : vm; if (t1 > t0 && m - s >= 65536) break; vs = s; vm = m; } packed = t1;
    const u32 nv = vm + 1 - vs, n = t1 - t0; const float* X = M.pos + vs * 3; float b[6] = {1e30f, 1e30f, 1e30f, -1e30f, -1e30f, -1e30f}; for (u32 v = 0; v < nv; v++) for (int k = 0; k < 3; k++) { const float x = X[v * 3 + k]; if (x < b[k]) b[k] = x; if (x > b[k + 3]) b[k + 3] = x; }
    P.vs = vs; P.nv = nv; P.ni = n * 3; for (int k = 0; k < 6; k++) P.box[k] = jround(((double)b[k] + (k < 3 ? -1 : 1) * (k == 1 || k == 4 ? LIFT : 1)) * 100) / 100; for (int k = 0; k < 3; k++) P.c[k] = ((double)b[k] + b[k + 3]) / 2;
    const int nx = ti(hi(1, cei(((double)b[3] - b[0]) / PIECE))), nz = ti(hi(1, cei(((double)b[5] - b[2]) / PIECE))), nt1 = nx * nz, nk = nt1 * 3, nK = nk * 2; u32 *key = mk<u32>(T, n), *cnt = mk0<u32>(T, nK), *at_ = mk<u32>(T, nK + 1), *fill = mk<u32>(T, nK); float* tb = mk<float>(T, nK * 6); for (int k = 0; k < nK; k++) for (int j = 0; j < 6; j++) tb[k * 6 + j] = j < 3 ? 1e30f : -1e30f;
    for (u32 t = t0; t < t1; t++) { const u32* q = I + t * 3; bool cut = false; double x = 0, z = 0; for (int j = 0; j < 3; j++) { const u8 c = M.atl[q[j] * 4]; cut |= c == V_FRAME || c == V_RAILW || c == V_RAILI; x += M.pos[q[j] * 3]; z += M.pos[q[j] * 3 + 2]; } x /= 3; z /= 3;
      const u32 k = (cut ? nk : 0) + lvl[t] * nt1 + ti(lo(nz - 1, hi(0, flo((z - b[2]) / PIECE)))) * nx + ti(lo(nx - 1, hi(0, flo((x - b[0]) / PIECE)))); key[t - t0] = k; cnt[k]++; float* B = tb + k * 6; for (int j = 0; j < 3; j++) { const float* p = M.pos + q[j] * 3; for (int a = 0; a < 3; a++) { if (p[a] < B[a]) B[a] = p[a]; if (p[a] > B[a + 3]) B[a + 3] = p[a]; } } }
    at_[0] = 0; for (int k = 0; k < nK; k++) { fill[k] = at_[k]; at_[k + 1] = at_[k] + cnt[k]; } P.ix = mk<u16>(T, n * 3); for (u32 t = t0; t < t1; t++) { u16* o = P.ix + fill[key[t - t0]]++ * 3; for (int j = 0; j < 3; j++) o[j] = I[t * 3 + j] - vs; } P.nMain = at_[nk] * 3;
    P.np[0] = P.np[1] = P.lv = 0; double* o = P.parts = mk<double>(T, nK * 9); for (int k = 0; k < nK; k++) if (cnt[k]) { const int t = k % nt1, s = k - k % nk, level = k % nk / nt1; float B[6] = {1e30f, 1e30f, 1e30f, -1e30f, -1e30f, -1e30f}; for (int l = 0; l < 3; l++) { const float* q = tb + (s + l * nt1 + t) * 6; for (int a = 0; a < 3; a++) { if (q[a] < B[a]) B[a] = q[a]; if (q[a + 3] > B[a + 3]) B[a + 3] = q[a + 3]; } } // (a tile's levels share its box: they change over at the same distance)
      if (level) P.lv = 1; o[0] = at_[k] * 3; o[1] = cnt[k] * 3; o[2] = level; for (int a = 0; a < 6; a++) o[3 + a] = (double)B[a] + (a < 3 ? -1 : 1); o += 9; P.np[k >= nk]++; }
    P.pos = mk<i16>(T, nv * 4); P.tan = mk<i8>(T, nv * 4); P.uv = mk<u16>(T, nv * 2); P.col = mk<u8>(T, nv * 4); P.atl = mk<u8>(T, nv * 4); quats_8(M.nor + vs * 3, nv, P.tan); cp_(P.atl, M.atl + vs * 4, nv * 4);
    for (u32 v = 0; v < nv; v++) { for (int k = 0; k < 3; k++) P.pos[v * 4 + k] = ti(jround(((double)X[v * 3 + k] - P.c[k]) * PQ)); P.pos[v * 4 + 3] = 1; P.uv[v * 2] = half(M.uv[(vs + v) * 2]); P.uv[v * 2 + 1] = half(M.uv[(vs + v) * 2 + 1]); const u8* c = M.col + (vs + v) * 3; u8* q = P.col + v * 4; q[0] = c[0]; q[1] = c[1]; q[2] = c[2]; q[3] = 255; }
    for (int k = 0; k < M.sh.n; k += 3) { const u32 *s = M.sh.p + k, a = s[0] > vs ? s[0] : vs, e = s[0] + s[1] < vs + nv ? s[0] + s[1] : vs + nv; for (u32 v = a; v < e; v++) P.col[(v - vs) * 4 + 3] = s[2]; } return 1;
  }
  // a baked layout chunk's surface came in (x0..x1, z0..z1): the buildings wholly on such surfaces that stand off it, moved onto it (out: which; their heights moved in recs and solids already; by how much: dy)
  Row<float> dy;
  int settle(double x0, double z0, double x1, double z1) {
    out.n = dy.n = 0; for (int k = 0; k < recs.n; k++) { Rec& R = recs.p[k]; if (R.flags & RF_WET || !R.n || R.x < x0 - 300 || R.x > x1 + 300 || R.z < z0 - 300 || R.z > z1 + 300) continue; const double* p = fps.p + R.fp; bool on = false; for (u32 i = 0; i < R.nfp && !on; i++) on = p[i * 2] >= x0 - 1 && p[i * 2] <= x1 + 1 && p[i * 2 + 1] >= z0 - 1 && p[i * 2 + 1] <= z1 + 1; if (!on) continue;
      double g = INF; for (u32 i = 0; i < R.nfp; i++) { const double x = p[i * 2], z = p[i * 2 + 1]; double h; int kind; if (!laidAt(x, z, h, kind)) { g = INF; break; } g = lo(g, h); } const double d = g - 0.6 - R.base; if (!(ab(d) > 0.02 && ab(d) < 45)) continue; R.base += d; S->s.p[k].y += d; out.push(k); dy.push(d); }
    return out.n;
  }
};
}
using vil::Village;
// (kern/hits.h) whether a chunk that could reach into x0..x1, z0..z1 isn't built yet (REACH: how far from its square a building may stand); -1: none is anywhere. And a building's middle, its footprint's
static const double REACH = 100;
static int villageLacks(const Village* V, double x0, double z0, double x1, double z1) {
  const int i0 = (int)fl((x0 - REACH) / V->chunk), i1 = (int)fl((x1 + REACH) / V->chunk), j0 = (int)fl((z0 - REACH) / V->chunk), j1 = (int)fl((z1 + REACH) / V->chunk); int q = -1; for (int k = 0; k < V->blocks.n; k++) { const vil::Block& b = V->blocks.p[k]; if (b.built) continue; if (b.i >= i0 && b.i <= i1 && b.j >= j0 && b.j <= j1) return 1; q = 0; } return q;
}
static V3 villageMid(const Village* V, int k) { return {V->recs.p[k].x, 0, V->recs.p[k].z}; }
// the clear zones of a place's streets (src/setback.js roadIndex, which the bake keeps): 10 numbers a piece in citySetback.h's order. Tubes and decks up in the
// air left out, straight runs merged. The network's columns (src/netCols.js); half, how: a distinct set of a road's plain values each (half its clear width, or
// < 0: moves no building; 1 closed); pi: each road's set
EX(vlStreets) int vlStreets(int nR, const i32* start, const double* x, const double* y, const double* z, const u8* pf, const u8* any, const i32* jStart, const i32* jj, const i32* pi, const double* half, const u8* how, double set) {
  Row<double>& O = VL.STREETS; O.n = 0;
  for (int k = 0; k < nR; k++) {
    const double r = half[pi[k]], R = r + set; const int a0 = start[k], n = start[k + 1] - a0; if (r < 0 || n < 1) continue; const bool closed = how[pi[k]]; const int last = closed ? n : n - 1; vil::WORK.index += n;
    bool end0 = !closed, end1 = !closed; for (int q = jStart[k]; q < jStart[k + 1]; q++) { if (jj[q * 2] == 0) end0 = false; if (jj[q * 2] == n - 1) end1 = false; } // (dead ends)
    const double *X = x + a0, *Y = y + a0, *Z = z + a0; const u8* F = pf + a0; const bool up = any[k] & 5;
    auto off = [&](int i) { if (!up) return false; const int j = (i + 1) % n, f = F[i] & F[j]; return (f & 4) || ((f & 1) && (Y[i] + Y[j]) / 2 - m_raw((X[i] + X[j]) / 2, (Z[i] + Z[j]) / 2) > 5); };
    // does the run from i0 carry on straight to i1 (the next point off the line through i0 and i1 - 1 by 3 cm at most)?
    auto straight = [&](int i0, int i1) { const int m = (i1 - 1) % n, b = i1 % n; const double ex = X[m] - X[i0], ez = Z[m] - Z[i0], bx = X[b] - X[i0], bz = Z[b] - Z[i0];
      return sq(bx * bx + bz * bz) < 80 && (X[b] - X[m]) * ex + (Z[b] - Z[m]) * ez > 0 && ab(bx * ez - bz * ex) < 0.03 * sq(ex * ex + ez * ez); };
    bool next = last > 0 && off(0);
    for (int i = 0, a = -1; i < last; i++) {
      const bool now = next; next = i + 1 < last && off(i + 1); if (now) continue; if (a < 0) a = i; if (i + 1 < last && !next && straight(a, i + 2)) continue;
      const int j = (i + 1) % n; const double s[10] = {X[a], Z[a], X[j], Z[j], r, (double)((a == 0 && end0 ? 1 : 0) | (j == n - 1 && end1 ? 2 : 0)), lo(X[a], X[j]) - R, hi(X[a], X[j]) + R, lo(Z[a], Z[j]) - R, hi(Z[a], Z[j]) + R}; for (double q : s) O.push(q); a = -1;
    }
  }
  return O.n / 10;
}
EX(vlStreetAt) double* vlStreetAt() { return VL.STREETS.p; }
// (its streets: those just made, vlStreets, its own from here)
EX(vlNew) Village* vlNew(const i16* head, const u32* start, const i32* pts, int nB, const double* d, const i32* n, double set, const i32* pier, const double* wide, const double* ppts, Solids* S) {
  vil::tables(); Village* V = (Village*)halloc(sizeof(Village)); memset(V, 0, sizeof *V); V->head = head; V->start = start; V->pts = pts; V->nB = nB; V->chunk = d[0]; V->wl = d[1]; V->minA = d[2]; V->seed0 = d[3]; V->style = n[0]; V->low = n[1]; V->M.det = n[2]; V->M.whole = n[5]; V->nLodge = n[3] < 8 ? n[3] : 8; for (int k = 0; k < V->nLodge * 3; k++) V->lodge[k / 3][k % 3] = d[4 + k]; V->S = S; S->deep = 2; V->ppts = ppts;
  for (int k = 0; k < n[4]; k++) V->piers.push({wide[k], pier[k * 3], pier[k * 3 + 1], pier[k * 3 + 2]}); VL.RD.reset(); vil::indexSegs(VL.RD, V->roads, V->segs = VL.STREETS.p, VL.STREETS.n / 10, set); VL.STREETS = Row<double>(); V->look(); return V;
}
EX(vlMid) double* vlMid(Village* V) { return V->mid; }
EX(vlOff) u8* vlOff(Village* V) { return V->off; }
EX(vlSpans) int vlSpans(Village* V) { return V->spans.n; }
EX(vlSpanOf) int vlSpanOf(Village* V, int k) { return V->spans.p[k].pier; }
EX(vlSort) int vlSort(Village* V) { V->sort(); return V->blocks.n; }
EX(vlWanted) int vlWanted(Village* V, double x, double z, double r) { return V->wanted(x, z, r); }
EX(vlBlocks) vil::Block* vlBlocks(Village* V) { return V->blocks.p; }
EX(vlOut) i32* vlOut(Village* V) { return V->out.p; }
EX(vlDy) float* vlDy(Village* V) { return V->dy.p; }
EX(vlBegin) void vlBegin(Village* V, int c) { V->begin(c); }
EX(vlRun) int vlRun(Village* V, int most) { return V->run(most); }
EX(vlPack) vil::Piece* vlPack(Village* V) { return V->pack() ? &V->P : 0; }
EX(vlMesh) vil::Mesh* vlMesh(Village* V) { return &V->M; }
EX(vlRecs) vil::Rec* vlRecs(Village* V) { return V->recs.p; }
EX(vlCount) int vlCount(Village* V, int q) { switch (q) { case 0: return V->recs.n; case 1: return V->rec0; case 2: return V->blocks.n; case 3: return V->M.n; case 4: return sizeof(vil::Rec); default: return 0; } }
EX(vlWork) double* vlWork() { return &vil::WORK.index; }
EX(vlStats) i32* vlStats(Village* V) { return V->st; }
EX(vlRing) double* vlRing(Village* V, int k) { return V->fps.p + V->recs.p[k].fp; } // (its outline; its axis after it: as they were worked out, its boxes hang on the last bit)
EX(vlSettle) int vlSettle(Village* V, double x0, double z0, double x1, double z1) { return V->settle(x0, z0, x1, z1); }
EX(vlRest) void vlRest(Village* V) { V->M.free(); hfree(V->lvl); V->lvl = 0; } // (nothing being built: its room given back)
// the facade programs: the page's (rows of 16) in; how many there are now, and the rows
EX(vlFacades) double* vlFacades(int n) { if (n >= 0) { vil::facN = n; return vil::facO[0]; } for (int k = 0; k < vil::facN; k++) vil::facWords(vil::facO[k], vil::facW[k]); return 0; }
EX(vlFacadeN) int vlFacadeN() { return vil::facFull ? -1 : vil::facN; }
EX(vlFree) void vlFree(Village* V) { V->M.free(); hfree(V->lvl); hfree(V->segs); hfree((void*)V->head); hfree((void*)V->start); hfree((void*)V->pts); hfree((void*)V->ppts); hfree(V->mid); hfree(V->off); hfree(V->piers.p); hfree(V->spans.p); hfree(V->blocks.p); hfree(V->order.p); hfree(V->out.p); hfree(V->recs.p); hfree(V->fps.p); hfree(V->dy.p); hfree(V); }
}
