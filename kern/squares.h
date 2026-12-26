// New York's ground, roads, walls and decks as they are baked: squares of 400 m, each in two makes, near and far (docs: src/squares.js). One mesh
// is what is drawn and what is stood on.
//   packed   (tools/proto/plan/bake_ground.cpp write_pack) four groups, a length before each: the surface's mesh, the kerbs' runs, the painted
//            lines, the structures' mesh. A corner: x, y, z in cm in the square (y over the mesh's base) and its kind
//   opened   (open: a stream worker) one block without a pointer in it (Head): the triangles in the order they are drawn (parts), a grid over them,
//            then what only the drawing needs: normals (split at a structure's edges), kerbs and lines as strips laid on the road
//   held     (put, out) by whatever asks: the page's module, which draws it too, and each stream worker's
//   asked    (at, sheet, top, roof, ray, inside) over whichever make is in, the near one first. Kinds: KINDS, one line each; a kind that isn't
//            there is an error, never ground
#pragma once
#include "mem.h"
#include "meshopt.h"
namespace placed { static void forget(); } // (parts.h: the parts it holds let go of, with their library)
namespace squares {
// (these are the bake's numbers: a new one gets a line at the end, here, and nowhere else)
enum { GROUND, ROAD, WALK, KERB, SIDE, STONE, DECK, UNDER, PIER, TUBE, FLOOR, LAMP, WHITE, YELLOW, WATER, SAND, GRAVEL, PAVERS, BALLAST, NKIND, LOT = NKIND, NLOOK }; // (LOT: not in the files, only a look: ground that a built block encloses, see lots)
enum { FLAT = 1, SOFT = 2, LINE = 4, LAID = 8 }; // (part of the sheet that lies on the land; bare land, coloured from the air photograph; only ever a strip; paving stones, where a tier has them)
enum { ON_HARD = 0, ON_SAND = 1, ON_ROCK = 2, ON_GRASS = 3, ON_WATER = 5 }; // (world.h T_*)
struct Kind { u8 flags, on, old; float rgb[3], rough, grain, glow = 0; u8 under = ROAD; }; // (old: the same thing's number in the old baked ground, src/layout/format.js KIND: water has none there, and goes as a tunnel's lip, where nothing is put; grain: how much of the tarmac's texture it shows; glow: lit from within, by none of the day's light; under: what a strip of it lies on, and fades to)
static const Kind KINDS[NKIND] = {
  /* ground  */ {FLAT | SOFT, ON_GRASS, 0, {.120f, .135f, .070f}, .95f, 1},
  /* road    */ {FLAT, ON_HARD, 2, {.091f, .082f, .070f}, .93f, 1},
  /* walk    */ {FLAT, ON_HARD, 4, {.270f, .262f, .245f}, .88f, .6f},
  /* kerb    */ {0, ON_HARD, 3, {.330f, .325f, .310f}, .85f, .4f, 0, WALK},
  /* side    */ {0, ON_HARD, 3, {.300f, .292f, .275f}, .88f, .5f},
  /* stone   */ {0, ON_HARD, 3, {.235f, .215f, .185f}, .92f, .8f},
  /* deck    */ {0, ON_HARD, 2, {.091f, .082f, .070f}, .93f, 1},
  /* under   */ {0, ON_HARD, 3, {.200f, .200f, .195f}, .90f, .4f},
  /* pier    */ {0, ON_HARD, 3, {.265f, .260f, .245f}, .90f, .5f},
  /* tube    */ {0, ON_HARD, 3, {.420f, .415f, .390f}, .70f, .2f, .6f},
  /* floor   */ {0, ON_HARD, 2, {.091f, .082f, .070f}, .93f, 1, .5f},
  /* lamp    */ {0, ON_HARD, 3, {1.00f, .860f, .620f}, .60f, 0, 3},
  /* white   */ {LINE, ON_HARD, 2, {.640f, .640f, .620f}, .75f, .5f},
  /* yellow  */ {LINE, ON_HARD, 2, {.560f, .340f, .040f}, .75f, .5f},
  /* water   */ {FLAT, ON_WATER, 9, {.018f, .040f, .046f}, .12f, 0},
  /* sand    */ {FLAT, ON_SAND, 5, {.430f, .355f, .235f}, .95f, .6f},
  /* gravel  */ {FLAT, ON_SAND, 7, {.250f, .230f, .200f}, .95f, 1},
  /* pavers  */ {FLAT | LAID, ON_HARD, 6, {.255f, .175f, .140f}, .88f, .8f},
  /* ballast */ {FLAT, ON_SAND, 10, {.165f, .150f, .135f}, .97f, 1},
};
static const double SIDE_M = 400; static const int SIDE_CM = 40000, SEA_CM = 45; // (SEA_CM: ground this low is the sea, in a bake with no water of its own)
enum { P_SOFT, P_HARD, P_BUILT, P_SEA, NPART }; // (a square's triangles, in this order; the last its water, drawn with the sea: waters.h)
enum Err { OK, SHORT, BAD_POINTS, BAD_TRIANGLES, BAD_KIND, BAD_LINES };
struct Head {
  u32 mark, bytes, stand; i32 a, c, far, nv, nt, wide, y0, lo, hi, part[NPART + 1], nc, nlist, snv, sni, swide; // (stand: the bytes a mind that draws nothing needs; heights in cm)
  u32 pos, ix, start, list, tops, nrm, spos, six; // (where each lies, from the block's start)
  u32 uid; // (given as it is put in: no two the same, though one may lie where another did)
};
static const u32 MARK = 0x31515357;
struct V { u16 x, y, z, k; };
struct SV { float x, y, z; i8 n[4]; }; // (n: x and z which way this edge of the strip faces, * 50 (a corner's further), y half its width in cm, its kind)

// ---- a packed square opened. o: the block (the arena's); 0: err says why
struct Raw { V* v; u32* i; u32 nv, ni; i32 yb; };
static int err; static i32 errAt; // (errAt: the kind there's no line for)
static bool rawMesh(const u8* b, u32 n, Raw& r) {
  r = {}; if (n < 20) return true; i32 h[5]; memcpy(h, b, 20); if (h[0] < 0 || h[1] < 0 || h[0] > 1 << 22 || h[1] > 1 << 24 || h[3] < 0 || h[4] < 0 || (u64)20 + (u32)h[3] + (u32)h[4] > n) { err = SHORT; return false; }
  r.nv = h[0]; r.ni = h[1]; r.yb = h[2]; r.v = anew<V>(r.nv + 1); r.i = anew<u32>(r.ni + 3);
  if (!mopt::vertices((u8*)r.v, r.nv, 8, b + 20, h[3])) { err = BAD_POINTS; return false; } if (!mopt::indices(r.i, r.ni, r.nv, b + 20 + h[3], h[4])) { err = BAD_TRIANGLES; return false; }
  for (u32 k = 0; k < r.nv; k++) if (r.v[k].k >= NKIND) { err = BAD_KIND; errAt = r.v[k].k; return false; } return true;
}
struct Bits { const u8 *p, *e; bool more() const { return p < e; } u32 u() { u32 r = 0, s = 0; while (p < e) { const u8 c = *p++; r |= (u32)(c & 127) << s; s += 7; if (c < 128 || s > 28) break; } return r; } i32 s() { const u32 q = u(); return q & 1 ? -(i32)((q >> 1) + 1) : (i32)(q >> 1); } };
static int lists(const u8* b, u32 n, Bits* L, int most) { int k = 0; for (u32 o = 0; o + 4 <= n;) { u32 m; memcpy(&m, b + o, 4); if (k == most || m > n - o - 4) return -1; L[k++] = {b + o + 4, b + o + 4 + m}; o += 4 + m; } return k; }
// a strip along points: two edges, mitred at the corners
struct Strips { Vec<SV> v; Vec<u32> i; };
static void strip(Strips& S, const double* P, int n, double wl, double wr, double lift, int kind) {
  const int at = S.v.n; for (int j = 0; j < n; j++) {
    const double x = P[j * 3], z = P[j * 3 + 2]; double ax = 0, az = 0, bx = 0, bz = 0;
    if (j) { ax = x - P[j * 3 - 3]; az = z - P[j * 3 - 1]; const double l = hyp2(ax, az); if (l > 0) { ax /= l; az /= l; } } if (j < n - 1) { bx = P[j * 3 + 3] - x; bz = P[j * 3 + 5] - z; const double l = hyp2(bx, bz); if (l > 0) { bx /= l; bz /= l; } }
    if (!j) { ax = bx; az = bz; } if (j == n - 1) { bx = ax; bz = az; }
    double mx = -(az + bz), mz = ax + bx; const double q = hyp2(mx, mz); if (q > 0) { mx /= q; mz /= q; } const double c = hi(.4, mx * -az + mz * ax), y = P[j * 3 + 1] + lift; const i8 k = (i8)kind, ox = (i8)jround(mx * 50 / c), oz = (i8)jround(mz * 50 / c), hw = (i8)clampd(jround((wl + wr) / 2), 1, 127);
    S.v.push({(float)(x + mx * wl / c), (float)y, (float)(z + mz * wl / c), {ox, hw, oz, k}}); S.v.push({(float)(x - mx * wr / c), (float)y, (float)(z - mz * wr / c), {(i8)-ox, hw, (i8)-oz, k}});
    if (j) { const u32 e = at + j * 2, t[6] = {e - 2, e, e - 1, e - 1, e, e + 1}; for (u32 w : t) S.i.push(w); }
  }
}
static bool lay(const u8* kb, u32 kn, const u8* lb, u32 ln, const Raw& A, i32 y0, Strips& S) {
  Bits L[4]; Vec<double> P; int n = lists(kb, kn, L, 2); if (n != 0 && n != 2) return false;
  if (n) { i64 at = 0; while (L[0].more()) { const int m = (int)L[0].u() + 2; P.n = 0; if (m > 1 << 20) return false; for (int j = 0; j < m; j++) { if (!L[1].more()) return false; at += L[1].s(); if (at < 0 || at >= A.nv) return false; const V& v = A.v[at]; P.push(v.x); P.push(v.y + A.yb - y0); P.push(v.z); } strip(S, P.p, m, 0, 18, 2, KERB); } }
  n = lists(lb, ln, L, 4); if (n != 0 && n != 4) return false; if (!n) return true;
  i64 x = 0, y = 0, z = 0; u32 was = 0; while (L[0].more()) {
    const u32 u = L[0].u(), yel = u & 1; const int m = (int)(u >> 1) + 2; if (!L[0].more() || m > 1 << 20) return false; const double w = L[0].u() / 2.0; if (yel != was) { x = y = z = 0; was = yel; } P.n = 0;
    for (int j = 0; j < m; j++) { if (!L[1].more() || !L[2].more() || !L[3].more()) return false; x += L[1].s(); y += L[2].s(); z += L[3].s(); P.push((double)x); P.push((double)(y - y0)); P.push((double)z); } strip(S, P.p, m, w, w, 2, WHITE + yel);
  }
  return true;
}
// Which ground is grass and which is a lot: the files say only `ground`. What is mostly enclosed by sidewalks is a block, and looks as its land cover has it (paved between
// buildings, green in a park); what lies among roads alone is verge, median or open land: never paved. A bake that draws no sidewalks gives only its shape to go by: a
// piece as wide as a block (WIDE m, twice its area by its edge along roads) is one, or one the square's own edge cuts off a block; a narrower one lies between roads. -> a flag a corner. (Gravel, sand and pavers are
// kinds of their own, drawn as they are)
static const double WIDE = 26;
static u8* lots(const V* v, u32 rv, const u32* ix, u32 nt) {
  u8* is = azero<u8>(rv + 1); i32* up = anew<i32>(rv + 1); for (u32 k = 0; k < rv; k++) up[k] = (i32)k; auto root = [&](i32 k) { while (up[k] != k) k = up[k] = up[up[k]]; return k; };
  u32 cap = 16; while (cap < rv * 2 + 2) cap *= 2; u32* at = azero<u32>(cap); u8* by = azero<u8>(rv + 1); i32* spot = anew<i32>(rv + 1); // (by: what else is at a corner's place, 1 a walk, 2 a road or its kerb)
  for (u32 k = 0; k < rv; k++) { const u32 key = (u32)v[k].x * 2654435761u ^ (u32)v[k].z * 2246822519u; u32 h = (key ^ key >> 15) & (cap - 1); for (; at[h]; h = (h + 1) & (cap - 1)) if (const V& o = v[at[h] - 1]; o.x == v[k].x && o.z == v[k].z) break; if (!at[h]) at[h] = k + 1; spot[k] = (i32)at[h] - 1; const int q = v[k].k; by[spot[k]] |= q == WALK || q == PAVERS ? 1 : q == ROAD || q == KERB || q == SIDE || q == STONE ? 2 : 0; }
  for (u32 t = 0; t < nt; t++) if (const u32* i = ix + t * 3; v[i[0]].k == GROUND) for (int e = 1; e < 3; e++) { const i32 a = root((i32)i[0]), b = root((i32)i[e]); if (a != b) up[a] = b; }
  u32 room_ = 16; while (room_ < nt * 6 + 2) room_ *= 2; u64* edge = azero<u64>(room_); auto slot = [&](u64 e) { u32 h = (u32)((e ^ e >> 29) * 0x9E3779B97F4A7C15ull >> 32) & (room_ - 1); while (edge[h] && edge[h] != e) h = (h + 1) & (room_ - 1); return h; }; auto way = [&](u32 a, u32 b) { return (u64)(spot[a] + 1) << 32 | (u32)(spot[b] + 1); }; // (every side of a piece's triangles, from-to: one whose other way round is there too lies inside it)
  for (u32 t = 0; t < nt; t++) if (const u32* i = ix + t * 3; v[i[0]].k == GROUND) for (int e = 0; e < 3; e++) { const u64 w = way(i[e], i[(e + 1) % 3]); edge[slot(w)] = w; }
  float *len = azero<float>(rv * 2 + 2), *cut = azero<float>(rv + 1); for (u32 t = 0; t < nt; t++) if (const u32* i = ix + t * 3; v[i[0]].k == GROUND) for (int e = 0; e < 3; e++) { const u32 a = i[e], b = i[(e + 1) % 3]; if (edge[slot(way(b, a))]) continue; const int both = by[spot[a]] & by[spot[b]]; if ((v[a].x == v[b].x && (v[a].x == 0 || v[a].x == 40000)) || (v[a].z == v[b].z && (v[a].z == 0 || v[a].z == 40000))) cut[root((i32)a)] += (float)hyp2((double)v[a].x - v[b].x, (double)v[a].z - v[b].z); if (both) len[root((i32)a) * 2 + (both & 1 ? 0 : 1)] += (float)hyp2((double)v[a].x - v[b].x, (double)v[a].z - v[b].z); }
  float* area = azero<float>(rv + 1); double walks = 0, roads = 0; for (u32 t = 0; t < nt; t++) if (const u32* i = ix + t * 3; v[i[0]].k == GROUND) area[root((i32)i[0])] += (float)(ab(((double)v[i[1]].x - v[i[0]].x) * ((double)v[i[2]].z - v[i[0]].z) - ((double)v[i[1]].z - v[i[0]].z) * ((double)v[i[2]].x - v[i[0]].x)) / 2);
  for (u32 k = 0; k < rv; k++) { walks += len[k * 2]; roads += len[k * 2 + 1]; } const bool drawn = walks > roads * .2;
  for (u32 k = 0; k < rv; k++) if (v[k].k == GROUND) { const i32 r = root((i32)k); const float* l = len + r * 2; is[k] = drawn ? l[0] > l[1] * .7f && l[0] > 0 : cut[r] > .3f * (l[0] + l[1]) || area[r] * 2 > WIDE * 100 * (l[0] + l[1]); } return is;
}
static inline double upOf(const V& a, const V& b, const V& c) { return ((double)b.z - a.z) * ((double)c.x - a.x) - ((double)b.x - a.x) * ((double)c.z - a.z); }
// lowSea: a bake with no water of its own (its rivers are ground a few cm over the sea): such ground is the sea
static Head* open(const u8* b, u32 n, int a, int c, int far, int lowSea) {
  err = OK; errAt = 0; const u8* g[4]; u32 gn[4], o = 0; for (int k = 0; k < 4; k++) { if (n - o < 4) { err = SHORT; return 0; } memcpy(gn + k, b + o, 4); o += 4; if (gn[k] > n - o) { err = SHORT; return 0; } g[k] = b + o; o += gn[k]; }
  Raw M[2]; if (!rawMesh(g[0], gn[0], M[0]) || !rawMesh(g[3], gn[3], M[1])) return 0;
  const u32 rv = M[0].nv + M[1].nv, nt = (M[0].ni + M[1].ni) / 3; i32 y0 = 1 << 30; for (const Raw& r : M) if (r.nv) y0 = r.yb < y0 ? r.yb : y0; if (!rv) y0 = 0;
  V* v = anew<V>(rv + 1); u32* ix = anew<u32>(nt * 3 + 3); { u32 at = 0, t = 0; for (const Raw& r : M) { for (u32 k = 0; k < r.nv; k++) { v[at + k] = r.v[k]; v[at + k].y = (u16)(r.v[k].y + (r.yb - y0)); } for (u32 k = 0; k < r.ni; k++) ix[t++] = r.i[k] + at; at += r.nv; } }
  // the triangles in the order they are drawn
  u8* pt = anew<u8>(nt + 1); i32 part[NPART + 1] = {}; auto sea = [&](const V& p) { return p.y + y0 <= SEA_CM; };
  for (u32 t = 0; t < nt; t++) { const V &A = v[ix[t * 3]], &B = v[ix[t * 3 + 1]], &C = v[ix[t * 3 + 2]]; const int k = A.k; const bool water = k == WATER || (k == GROUND && lowSea && sea(A) && sea(B) && sea(C)); pt[t] = water ? P_SEA : k == GROUND ? P_SOFT : (KINDS[k].flags & FLAT) || k == KERB ? P_HARD : P_BUILT; part[pt[t] + 1]++; }
  for (int k = 0; k < NPART; k++) part[k + 1] += part[k]; u32* id = anew<u32>(nt * 3 + 3); { i32 at[NPART]; memcpy(at, part, sizeof at); for (u32 t = 0; t < nt; t++) { u32* d = id + 3 * at[pt[t]]++; for (int k = 0; k < 3; k++) d[k] = ix[t * 3 + k]; } }
  // normals: one a corner on the sheet, one a corner and a side at a structure's edges
  float* fn = anew<float>(nt * 3 + 3); u32* cs = azero<u32>(rv + 2); for (u32 t = 0; t < nt; t++) { const V &A = v[id[t * 3]], &B = v[id[t * 3 + 1]], &C = v[id[t * 3 + 2]]; const float ex = (float)B.x - A.x, ey = (float)B.y - A.y, ez = (float)B.z - A.z, fx = (float)C.x - A.x, fy = (float)C.y - A.y, fz = (float)C.z - A.z; fn[t * 3] = ey * fz - ez * fy; fn[t * 3 + 1] = ez * fx - ex * fz; fn[t * 3 + 2] = ex * fy - ey * fx; for (int k = 0; k < 3; k++) cs[id[t * 3 + k] + 1]++; }
  for (u32 k = 0; k < rv; k++) cs[k + 1] += cs[k]; u32* co = anew<u32>(nt * 3 + 3); { u32* at = anew<u32>(rv + 1); memcpy(at, cs, rv * 4 + 4); for (u32 q = 0; q < nt * 3; q++) co[at[id[q]]++] = q; }
  const u8* lot = lots(v, rv, ix, nt); Vec<u8> pl; pl.need(rv + rv / 2); Vec<V> pv; Vec<float> pn; pv.need(rv + rv / 2); pn.need((rv + rv / 2) * 3);
  for (u32 k = 0; k < rv; k++) {
    const bool flat = KINDS[v[k].k].flags & FLAT; const int first = pv.n; for (u32 e = cs[k]; e < cs[k + 1]; e++) {
      const float* f = fn + co[e] / 3 * 3; int at = -1; const float fl_ = f[0] * f[0] + f[1] * f[1] + f[2] * f[2];
      if (flat) at = pv.n > first ? first : -1; else for (int q = first; q < pv.n && at < 0; q++) { const float *p = &pn.p[q * 3], d = p[0] * f[0] + p[1] * f[1] + p[2] * f[2]; if (d > 0 && d * d > .67f * fl_ * (p[0] * p[0] + p[1] * p[1] + p[2] * p[2])) at = q; }
      if (at < 0) { at = pv.n; pv.push(v[k]); pl.push(lot[k]); for (int q = 0; q < 3; q++) pn.push(0); } for (int q = 0; q < 3; q++) pn.p[at * 3 + q] += f[q]; id[co[e]] = (u32)at;
    }
  }
  const u32 nv = pv.n;
  // the grid: which triangles reach each cell (their outline, not only their box), and the highest thing over it
  int nc = (int)(sq(nt) * .62); nc = nc < 8 ? 8 : nc > 128 ? 128 : nc; const double cw = (double)SIDE_CM / nc; u32* st = azero<u32>(nc * nc + 1); u32* li = 0; u16* top = azero<u16>(nc * nc); u32 total = 0;
  for (int pass = 0; pass < 2; pass++) {
    for (u32 t = 0; t < nt; t++) {
      const V &A = pv.p[id[t * 3]], &B = pv.p[id[t * 3 + 1]], &C = pv.p[id[t * 3 + 2]]; double x[3] = {(double)A.x, (double)B.x, (double)C.x}, z[3] = {(double)A.z, (double)B.z, (double)C.z}, x0 = lo(x[0], lo(x[1], x[2])), x1 = hi(x[0], hi(x[1], x[2])), z0 = lo(z[0], lo(z[1], z[2])), z1 = hi(z[0], hi(z[1], z[2]));
      const u16 y = A.y > B.y ? (A.y > C.y ? A.y : C.y) : B.y > C.y ? B.y : C.y; auto cl = [&](double q) { return (int)clampd(fl(q / cw), 0, nc - 1); }; const int i0 = cl(x0 - .5), i1 = cl(x1 + .5), j0 = cl(z0 - .5), j1 = cl(z1 + .5); const double up = upOf(A, B, C), sg = up > 0 ? 1 : -1;
      for (int j = j0; j <= j1; j++) for (int i = i0; i <= i1; i++) {
        if ((i1 > i0 && j1 > j0) && up != 0) { bool off = false; for (int e = 0; e < 3 && !off; e++) { const int f = (e + 1) % 3; const double dx = (x[f] - x[e]) * sg, dz = (z[f] - z[e]) * sg, px = i * cw + (dz > 0 ? cw + 1 : -1), pz = j * cw + (dx > 0 ? -1 : cw + 1); off = (px - x[e]) * dz - (pz - z[e]) * dx < 0; } if (off) continue; }
        const int q = j * nc + i; if (!pass) { st[q + 1]++; if (y > top[q]) top[q] = y; } else li[st[q]++] = t;
      }
    }
    if (!pass) { for (int q = 0; q < nc * nc; q++) st[q + 1] += st[q]; total = st[nc * nc]; li = anew<u32>(total + 1); } else { for (int q = nc * nc; q > 0; q--) st[q] = st[q - 1]; st[0] = 0; }
  }
  Strips S; if (!far && !lay(g[1], gn[1], g[2], gn[2], M[0], y0, S)) { err = BAD_LINES; return 0; }
  // the block
  Head h = {}; h.mark = MARK; h.a = a; h.c = c; h.far = far; h.nv = nv; h.nt = nt; h.wide = nv > 65535; h.y0 = y0; memcpy(h.part, part, sizeof part); h.nc = nc; h.nlist = total; h.snv = S.v.n; h.sni = S.i.n; h.swide = S.v.n > 65535; h.lo = 1 << 30; h.hi = -(1 << 30); for (u32 k = 0; k < nv; k++) { const i32 y = pv.p[k].y + y0; if (y < h.lo) h.lo = y; if (y > h.hi) h.hi = y; } if (!nv) h.lo = h.hi = 0;
  u32 at = (sizeof(Head) + 15) & ~15u; auto room = [&](u32 z) { const u32 p = at; at = (at + z + 15) & ~15u; return p; }; const u32 iw = h.wide ? 4 : 2, sw = h.swide ? 4 : 2;
  h.pos = room(nv * 8); h.ix = room(nt * 3 * iw); h.start = room((nc * nc + 1) * 4); h.list = room(total * 4); h.tops = room(nc * nc * 2); h.stand = at; h.nrm = room(nv * 4); h.spos = room(S.v.n * sizeof(SV)); h.six = room(S.i.n * sw); h.bytes = at;
  u8* out = azero<u8>(at); /* (nothing left of the job before in the gaps between its arrays) */ memcpy(out, &h, sizeof h); memcpy(out + h.pos, pv.p, nv * 8); memcpy(out + h.start, st, (nc * nc + 1) * 4); memcpy(out + h.list, li, total * 4); memcpy(out + h.tops, top, nc * nc * 2); memcpy(out + h.spos, S.v.p, S.v.n * sizeof(SV));
  auto put = [&](u32 p, const u32* I, u32 m, bool w) { if (w) memcpy(out + p, I, m * 4); else { u16* d = (u16*)(out + p); for (u32 k = 0; k < m; k++) d[k] = (u16)I[k]; } }; put(h.ix, id, nt * 3, h.wide); put(h.six, S.i.p, S.i.n, h.swide);
  i8* N = (i8*)(out + h.nrm); for (u32 k = 0; k < nv; k++) { const float *f = &pn.p[k * 3], l = __builtin_sqrtf(f[0] * f[0] + f[1] * f[1] + f[2] * f[2]), s = l > 0 ? 127 / l : 0; for (int q = 0; q < 3; q++) N[k * 4 + q] = (i8)(f[q] * s); if (!(l > 0)) N[k * 4 + 1] = 127; N[k * 4 + 3] = (i8)(pl.p[k] ? LOT : pv.p[k].k); }
  return (Head*)out;
}

// ---- the squares in, and the ones there are (the index): a table over the squares' numbers
struct Slot { Head *n, *f; void *w, *p; u8 is, shown, asked, lost; }; // (near, far, what drives and walks there: ways.h, and its placed parts: parts.h; is: 1 the index has it, 2 and its ways, 4 and its parts, 8 its bake has road signs of its own; shown: 1 far, 2 near is drawn; asked, lost: 1 far, 2 near, 4 its ways, 8 its parts on their way, or broken)
struct Map { i32 a0, c0, na, nc, on, ver, seen; Slot* s; i32 wayed; void* bye; void* lib; i32 parted; }; // (on: how many squares there are; ver: changes of what is drawn; seen: of what is in; wayed: of the ways that are; bye: ways taken out, not yet given back: a list through their first bytes; lib, parted: the parts' library, and another number each time some come, go or fall: parts.h)
// (one the module keeps itself; a World's module, in the same memory as the session's, reads that one's: share)
struct Maps { Map OWN; Map* AT = 0; }; OF_PLACE(Maps, theMaps)
#define SQM ::squares::theMaps()
#define MAP (*(SQM.AT ? SQM.AT : &SQM.OWN))
static inline Slot* slot(double a, double c) { const double i = a - MAP.a0, j = c - MAP.c0; return i >= 0 && j >= 0 && i < MAP.na && j < MAP.nc ? MAP.s + (int)j * MAP.na + (int)i : 0; }
static inline Slot* slotAt(double x, double z) { return MAP.on ? slot(fl(x / SIDE_M), fl(z / SIDE_M)) : 0; }
// (a square's ways taken out: nobody may start on them again; given back by bury, once whoever was on them has been told)
static bool lent; // (squares that lie in the main thread's heap, only read here: never freed, nor written to: jobs.cpp)
static void let(void* p) { if (!lent) hfree(p); }
static void unway(Slot& s) { if (!s.w) return; *(void**)s.w = MAP.bye; MAP.bye = s.w; s.w = 0; MAP.wayed++; }
static void bury() { for (void* p = MAP.bye; p;) { void* q = *(void**)p; hfree(p); p = q; } MAP.bye = 0; }
static void forget() { if (SQM.AT) { SQM.AT = 0; return; } placed::forget(); for (int k = 0; k < MAP.na * MAP.nc; k++) { let(MAP.s[k].n); let(MAP.s[k].f); let(MAP.s[k].w); } bury(); hfree(MAP.s); const i32 v = MAP.ver, w = MAP.wayed, p = MAP.parted; MAP = {}; MAP.ver = v + 1; MAP.wayed = w + 1; MAP.parted = p + 1; }
static void index(int a0, int c0, int na, int nc, const u8* is) { forget(); const i32 v = MAP.ver, w = MAP.wayed, p = MAP.parted; MAP = {a0, c0, na, nc, 0, v, 0, (Slot*)halloc(na * nc * sizeof(Slot) + 16), w, 0, 0, p}; memset(MAP.s, 0, na * nc * sizeof(Slot)); for (int k = 0; k < na * nc; k++) MAP.on += (MAP.s[k].is = is[k] & 1 ? is[k] & 15 : 0) != 0; }
static bool put(Head* h) { Slot* s = h->mark == MARK ? slot(h->a, h->c) : 0; if (!s || !s->is) return false; Head*& p = h->far ? s->f : s->n; if (p != h) let(p); p = h; const u32 id = (u32)++MAP.seen; if (!lent) h->uid = id; return true; }
static void out(int a, int c, int far) { if (Slot* s = slot(a, c)) { if (far == 2) { unway(*s); return; } Head*& p = far ? s->f : s->n; if (p) MAP.seen++; let(p); p = 0; } }
// drawn: the old ground there is not
static inline bool shown(double x, double z) { const Slot* s = slotAt(x, z); return s && s->shown; }
static void show(Slot& s, int lv) { if (s.shown != lv) { if (!s.shown != !lv) MAP.ver++; s.shown = (u8)lv; } }
// is there a new square here? (by the index, in or not yet)
static bool here(double x, double z) { const Slot* s = slotAt(x, z); return s && s->is; }
static bool ownSigns(double x, double z) { const Slot* s = slotAt(x, z); return s && s->is & 8; }
// is all of a rectangle new squares'?
static bool covered(double x0, double z0, double x1, double z1) {
  if (!MAP.on) return false; for (double c = fl(z0 / SIDE_M); c * SIDE_M < z1; c++) for (double a = fl(x0 / SIDE_M); a * SIDE_M < x1; a++) { const Slot* s = slot(a, c); if (!s || !s->is) return false; } return true;
}
static bool touches(double x0, double z0, double x1, double z1) {
  if (!MAP.on) return false; for (double c = hi(MAP.c0, fl(z0 / SIDE_M)); c * SIDE_M < z1 && c < MAP.c0 + MAP.nc; c++) for (double a = hi(MAP.a0, fl(x0 / SIDE_M)); a * SIDE_M < x1 && a < MAP.a0 + MAP.na; a++) { const Slot* s = slot(a, c); if (s && s->is) return true; } return false;
}
// which squares in a box are drawn, folded into h, a number that says so (stream.h print()): true if any is. Drawn near or far is the same: the old ground is gone under both
static bool print(double x0, double z0, double x1, double z1, u32& h) {
  if (!MAP.on) return false; bool any = false; for (double c = hi(MAP.c0, fl(z0 / SIDE_M)); c * SIDE_M < z1 && c < MAP.c0 + MAP.nc; c++) for (double a = hi(MAP.a0, fl(x0 / SIDE_M)); a * SIDE_M < x1 && a < MAP.a0 + MAP.na; a++) { const Slot* s = slot(a, c); const u32 on = s && s->shown; any |= on != 0; h = (h ^ on) * 16777619u; } return any;
}
// a mesh of the old roads that reaches into new squares loses its triangles there, by their middles (points of three numbers in P). They are made nothing of where
// they lie, so what counts into the index stays right (squares.js cut). How many are left
template <class T> static int cut(const float* P, T* I, int n) { int m = 0; for (int i = 0; i + 2 < n; i += 3) { const float *a = P + I[i] * 3, *b = P + I[i + 1] * 3, *c = P + I[i + 2] * 3; if (here(((double)a[0] + b[0] + c[0]) / 3, ((double)a[2] + b[2] + c[2]) / 3)) I[i + 1] = I[i + 2] = I[i]; else m++; } return m; }
static inline const Head* in(double x, double z) { const Slot* s = slotAt(x, z); return !s ? 0 : s->n ? s->n : s->f; }

// ---- asked. A face: its height here, which way it faces, its kind and number
struct Face { const Head* h; u32 t; double y, l1, l2; bool up; int kind; };
static inline const V* corner(const Head& h, u32 t, int k) { const u8* b = (const u8*)&h; return (const V*)(b + h.pos) + (h.wide ? ((const u32*)(b + h.ix))[t * 3 + k] : ((const u16*)(b + h.ix))[t * 3 + k]); }
// every face over or under a point: f(Face)
template <class F> static void faces(const Head* h, double x, double z, F f) {
  const u8* b = (const u8*)h; const double px = (x - h->a * SIDE_M) * 100, pz = (z - h->c * SIDE_M) * 100, cw = (double)SIDE_CM / h->nc; const int i = (int)clampd(fl(px / cw), 0, h->nc - 1), j = (int)clampd(fl(pz / cw), 0, h->nc - 1), q = j * h->nc + i; const u32 *st = (const u32*)(b + h->start), *li = (const u32*)(b + h->list);
  for (u32 e = st[q]; e < st[q + 1]; e++) {
    const V &A = *corner(*h, li[e], 0), &B = *corner(*h, li[e], 1), &C = *corner(*h, li[e], 2); const double d = upOf(A, B, C); if (d == 0) continue; const double eps = -1e-7;
    const double l1 = (((double)B.z - A.z) * (px - A.x) - ((double)B.x - A.x) * (pz - A.z)) / d; if (l1 < eps) continue; // (C's share)
    const double l2 = (((double)A.z - C.z) * (px - C.x) - ((double)A.x - C.x) * (pz - C.z)) / d; if (l2 < eps || l1 + l2 > 1 - eps) continue; // (B's)
    f(Face{h, li[e], (A.y * (1 - l1 - l2) + B.y * l2 + C.y * l1 + h->y0) / 100, l1, l2, d > 0, A.k});
  }
}
// what something at height y stands on: the highest face up not over y + step, unless the underside of what it is on is over y too (then y is under
// that deck, not sunk into it); with none, the lowest over it. False: nothing here
static bool at(double x, double z, double y, Face& o, double step = 2) {
  const Head* h = in(x, z); if (!h) return false; bool any = false, under = false; double lid = INF;
  if (y < h->hi / 100.0) faces(h, x, z, [&](const Face& f) { if (!f.up && f.y > y && f.y < lid && f.kind != LAMP) lid = f.y; });
  faces(h, x, z, [&](const Face& f) { if (!f.up || f.kind == LAMP) return; const bool u = f.y <= y + step && f.y <= lid; if (!any || (u ? !under || f.y > o.y : !under && f.y < o.y)) { o = f; any = true; under = u; } }); return any;
}
// the land's own surface, whatever is built over or under it; where it is cut open, the highest thing there
static bool sheet(double x, double z, Face& o) {
  const Head* h = in(x, z); if (!h) return false; bool any = false, flat = false;
  faces(h, x, z, [&](const Face& f) { if (!f.up || f.kind == LAMP) return; const bool s = KINDS[f.kind].flags & FLAT; if (!any || (s && !flat) || (s == flat && f.y > o.y)) { o = f; any = true; flat = s; } }); return any;
}
// the highest of anything near here (a cell of the grid); -INF: no square
static double top(double x, double z) { const Head* h = in(x, z); if (!h || !h->nt) return -INF; const double cw = (double)SIDE_CM / h->nc; const int i = (int)clampd(fl((x - h->a * SIDE_M) * 100 / cw), 0, h->nc - 1), j = (int)clampd(fl((z - h->c * SIDE_M) * 100 / cw), 0, h->nc - 1); return (((const u16*)((const u8*)h + h->tops))[j * h->nc + i] + h->y0) / 100.0; }
// the lowest thing over a head at y; INF: the sky
static double roof(double x, double z, double y) { const Head* h = in(x, z); double r = INF; if (h) faces(h, x, z, [&](const Face& f) { if (f.y > y && f.y < r) r = f.y; }); return r; }
// in a tunnel: on or over its floor, and the land or its own roof overhead
static bool tunnel(double x, double z, double y) { Face f; if (!at(x, z, y, f) || f.kind != FLOOR || y < f.y - 2) return false; return roof(x, z, hi(y, f.y) + .5) < INF; }
// a face's normal here: over the sheet the corners' own, blended (as it is lit); a structure's its triangle's
static void flatN(const Head& h, u32 t, double* n) { const V &A = *corner(h, t, 0), &B = *corner(h, t, 1), &C = *corner(h, t, 2); const double ex = (double)B.x - A.x, ey = (double)B.y - A.y, ez = (double)B.z - A.z, fx = (double)C.x - A.x, fy = (double)C.y - A.y, fz = (double)C.z - A.z; n[0] = ey * fz - ez * fy; n[1] = ez * fx - ex * fz; n[2] = ex * fy - ey * fx; const double l = hyp3(n[0], n[1], n[2]); for (int k = 0; k < 3; k++) n[k] /= l > 0 ? l : 1; }

// the faces whose boxes a box meets (world m), each maybe more than once: f(head, triangle)
template <class F> static void facesIn(const double* a, const double* b, F f) {
  if (!MAP.on) return; for (double c = fl(a[2] / SIDE_M); c * SIDE_M <= b[2]; c++) for (double q = fl(a[0] / SIDE_M); q * SIDE_M <= b[0]; q++) {
    const Slot* s = slot(q, c); const Head* h = !s ? 0 : s->n ? s->n : s->f; if (!h || !h->nt || a[1] * 100 > h->hi || b[1] * 100 < h->lo) continue; const u8* p = (const u8*)h; const double cw = SIDE_M / h->nc, ox = q * SIDE_M, oz = c * SIDE_M; auto cl = [&](double v) { return (int)clampd(fl(v / cw), 0, h->nc - 1); };
    const u32 *st = (const u32*)(p + h->start), *li = (const u32*)(p + h->list); const u16* tp = (const u16*)(p + h->tops); const int i0 = cl(a[0] - ox), i1 = cl(b[0] - ox), j0 = cl(a[2] - oz), j1 = cl(b[2] - oz);
    for (int j = j0; j <= j1; j++) for (int i = i0; i <= i1; i++) { const int g = j * h->nc + i; if (st[g] == st[g + 1] || (tp[g] + h->y0) / 100.0 < a[1]) continue; for (u32 e = st[g]; e < st[g + 1]; e++) f(*h, li[e]); }
  }
}
struct Hit { double t, n[3]; int kind; };
static inline void metres(const Head& h, const V& v, double* o) { o[0] = v.x / 100.0 + h.a * SIDE_M; o[1] = (v.y + h.y0) / 100.0; o[2] = v.z / 100.0 + h.c * SIDE_M; }
// the nearest face the segment o + d t (d unit, t in [0, L]) meets from its front. built: walls and undersides only, nothing that is stood on
static bool ray(const double* o, const double* d, double L, bool built, Hit& r) {
  double a[3], b[3]; for (int k = 0; k < 3; k++) { const double e = o[k] + d[k] * L; a[k] = lo(o[k], e); b[k] = hi(o[k], e); } double best = L; bool any = false;
  facesIn(a, b, [&](const Head& h, u32 t) {
    const V& v = *corner(h, t, 0); if (v.k == LAMP || (built && (KINDS[v.k].flags & FLAT))) return; double A[3], B[3], C[3]; metres(h, v, A); metres(h, *corner(h, t, 1), B); metres(h, *corner(h, t, 2), C);
    const double e1[3] = {B[0] - A[0], B[1] - A[1], B[2] - A[2]}, e2[3] = {C[0] - A[0], C[1] - A[1], C[2] - A[2]}, p[3] = {d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]}, det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2]; if (det < 1e-12) return; // (from behind, or along it)
    const double w[3] = {o[0] - A[0], o[1] - A[1], o[2] - A[2]}, u = (w[0] * p[0] + w[1] * p[1] + w[2] * p[2]) / det; if (u < -1e-9 || u > 1 + 1e-9) return; const double q[3] = {w[1] * e1[2] - w[2] * e1[1], w[2] * e1[0] - w[0] * e1[2], w[0] * e1[1] - w[1] * e1[0]}, g = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det; if (g < -1e-9 || u + g > 1 + 1e-9) return;
    const double s = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det; if (s >= 0 && s <= best) { if (built) { double m[3]; flatN(h, t, m); if (m[1] > .6 || v.k == KERB) return; } best = s; any = true; r.t = s; r.kind = v.k; flatN(h, t, r.n); } }); return any;
}
// a point just behind a structure's face (at most `deep` m): how far to push it out, and which way
static bool inside(const double* p, double deep, Hit& r) {
  const double a[3] = {p[0] - deep, p[1] - deep, p[2] - deep}, b[3] = {p[0] + deep, p[1] + deep, p[2] + deep}; double best = deep, clear = INF; bool any = false;
  facesIn(a, b, [&](const Head& h, u32 t) {
    const V& v = *corner(h, t, 0); if (v.k == LAMP || (KINDS[v.k].flags & FLAT)) return; double A[3], B[3], C[3], n[3]; metres(h, v, A); metres(h, *corner(h, t, 1), B); metres(h, *corner(h, t, 2), C); flatN(h, t, n);
    const double w[3] = {p[0] - A[0], p[1] - A[1], p[2] - A[2]}, s = w[0] * n[0] + w[1] * n[1] + w[2] * n[2]; if (s < -best || s > deep) return; auto side = [&](const double* P, const double* Q) { const double e[3] = {Q[0] - P[0], Q[1] - P[1], Q[2] - P[2]}, m[3] = {p[0] - P[0], p[1] - P[1], p[2] - P[2]}; return (e[1] * m[2] - e[2] * m[1]) * n[0] + (e[2] * m[0] - e[0] * m[2]) * n[1] + (e[0] * m[1] - e[1] * m[0]) * n[2] >= -1e-9; };
    if (!side(A, B) || !side(B, C) || !side(C, A)) return; if (s >= 0) { if (s < clear) clear = s; return; } best = -s; any = true; r.t = -s; r.kind = v.k; for (int k = 0; k < 3; k++) r.n[k] = n[k]; });
  return any && best < clear - 1e-6; // (nearer to the front of another face than behind this one: outside. A sheet with both its sides drawn has no inside)
}
// the land here for what is placed on it (trees, people, lamps, a shadow): its height and the old name of its kind (Kind::old). Under water: its bed
static const double DEEP = 3;
static inline bool wet(const Face& f) { return f.kind == WATER || (i32)f.t >= f.h->part[P_SEA]; }
static bool land(double x, double z, double& h, int& kind) { Face f; if (!sheet(x, z, f)) return false; const bool w = wet(f); h = w ? f.y - DEEP : f.y; kind = w ? KINDS[WATER].old : KINDS[f.kind].old; return true; }
}
