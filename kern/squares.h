// New York's ground, roads, walls and decks as they are baked: squares of 400 m, each in two makes, near and far (docs: src/squares.js). One mesh
// is what is drawn and what is stood on.
//   packed   (tools/bake/squares.cpp, from the road pipeline's files) near and far are one set of points in two files. The far one has the far make's points, each place once, and
//            its triangles; the near one the points the far one hasn't, and the near make's triangles over both. Triangles by kind, in the order they are drawn (Packed)
//   opened   (open: a stream worker) one block without a pointer in it (Head): points, doubled only where triangles of different looks (or a structure's edge) meet; the triangles;
//            a grid over them; then what only the drawing needs: normals, kerbs and lines as strips laid on the road. A near one is opened over its far block, and has all
//            it needs of that for itself: its points, and the far triangles too, over the same points, so that what is drawn goes from one to the other by another stretch of one mesh
//   held     (put, out) by whatever asks: the page's module, which draws it too, and each stream worker's
//   asked    (at, sheet, top, roof, ray, inside) over whichever make is in, the near one first. Kinds: KINDS, one line each; a kind that isn't
//            there is an error, never ground
#pragma once
#include "mem.h"
#include "meshopt.h"
namespace placed { static void forget(); } // (parts.h: the parts it holds let go of, with their library)
namespace squares {
// (these are the bake's numbers: a new one gets a line at the end, here, and nowhere else)
enum { GROUND, ROAD, WALK, KERB, SIDE, STONE, DECK, UNDER, PIER, TUBE, FLOOR, LAMP, WHITE, YELLOW, WATER, SAND, GRAVEL, PAVERS, BALLAST, LOT, DIRT, NKIND, NLOOK = NKIND }; // (LOT: only a look, never a corner's kind: ground that a built block encloses. Which is, the converter says: tools/bake/squares.cpp lots)
enum { FLAT = 1, SOFT = 2, LINE = 4, LAID = 8 }; // (part of the sheet that lies on the land; bare land, coloured from the air photograph; only ever a strip; paving stones, where a tier has them)
enum { ON_HARD = 0, ON_SAND = 1, ON_ROCK = 2, ON_GRASS = 3, ON_WATER = 5 }; // (world.h T_*)
struct Kind { u8 flags, on, old; float rgb[3], rough, grain, glow = 0; u8 under = ROAD; }; // (old: the same thing's number as whoever asks for the kind of ground has it, ground.h, crowd.h: water has none there, and goes as a tunnel's lip, where nothing is put; grain: how much of the tarmac's texture it shows; glow: lit from within, by none of the day's light; under: what a strip of it lies on, and fades to)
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
  /* tube    */ {0, ON_HARD, 3, {.300f, .280f, .232f}, .70f, .2f, .5f},
  /* floor   */ {0, ON_HARD, 2, {.091f, .082f, .070f}, .93f, 1, .5f},
  /* lamp    */ {0, ON_HARD, 3, {1.00f, .860f, .620f}, .60f, 0, 3},
  /* white   */ {LINE, ON_HARD, 2, {.640f, .640f, .620f}, .75f, .5f},
  /* yellow  */ {LINE, ON_HARD, 2, {.560f, .340f, .040f}, .75f, .5f},
  /* water   */ {FLAT, ON_WATER, 9, {.018f, .040f, .046f}, .12f, 0},
  /* sand    */ {FLAT, ON_SAND, 5, {.430f, .355f, .235f}, .95f, .6f},
  /* gravel  */ {FLAT, ON_SAND, 7, {.250f, .230f, .200f}, .95f, 1},
  /* pavers  */ {FLAT | LAID, ON_HARD, 6, {.255f, .175f, .140f}, .88f, .8f},
  /* ballast */ {FLAT, ON_SAND, 10, {.165f, .150f, .135f}, .97f, 1},
  /* lot     */ {FLAT | SOFT, ON_GRASS, 0, {.120f, .135f, .070f}, .95f, 1},
  /* dirt    */ {FLAT, ON_SAND, 7, {.205f, .128f, .074f}, .97f, 1}, // (packed earth: a rallycross track's)
};
static const double SIDE_M = 400; static const int SIDE_CM = 40000, SEA_CM = 45; // (SEA_CM: ground this low is the sea, in a bake with no water of its own: the converter)
enum { P_SOFT, P_HARD, P_BUILT, P_SEA, NPART }; // (a square's triangles, in this order; the last its water, drawn with the sea: waters.h)
enum Err { OK, SHORT, BAD_POINTS, BAD_TRIANGLES, BAD_KIND, BAD_LINES, OLD_FORMAT, NO_FAR, OTHER_FAR, OTHER_SEA };
// (what is said of each; BAD_KIND's: then errAt)
static const char* const SAID[] = {"", "cut short", "its corners are broken", "its triangles are broken", "a kind of ground this game does not know", "its kerbs or lines are broken", "not a format this game knows", "a near square without its far one", "its far one is another's", "its sea is not as the index says"};
// a file: this, then ng pairs { part << 8 | look, how many corners }, then the pieces of B_*, each as long as `bytes` says. id: the far file's, in both. Points are numbered through both
// files, the far one's first, in the order the triangles first name them
enum { B_POINTS, B_OVER, B_TRIS, B_REFS, B_KERBS, B_LINES, NB }; // (points, straight ones left out; those straight over or under one before them: a bit a point, then which, then how much higher;
//   the triangles over the points they name, in the order they name them; which of those are the far file's: a bit each, then their numbers; the kerbs' runs along points; the painted lines, and at a place that is no city its streets and tracks: ways)
struct Packed { u32 mark, id; i32 base; u32 low, had, np, nover, ni, nseq, ng, bytes[NB]; }; // (base: cm, the lowest point of both files; low: whose the water is, HAS_WATER ..., + TALL where its heights are told in steps of 2 cm (its points', and B_OVER's how much higher: over 655 m from its lowest to its highest); had: the far file's points, np: its own, nover: those of B_OVER; ni: corners; nseq: points named)
enum { HAS_WATER, LOW_SEA, BED, TALL = 4 }; // (whose the water is: the bake's own, kind 14; the sea, and ground a few cm over it is the sea; the place's, over ground that goes on under it)
static const u32 PACKED = 0x31335153; // (the far file; the near one: + 1)
struct Head {
  u32 mark, bytes, stand; i32 a, c, far, nv, nt, wide, y0, lo, hi, part[NPART + 1], nc, nlist, snv, sni, swide; // (stand: the bytes a mind that draws nothing needs; heights in cm)
  u32 pos, ix, start, list, tops, nrm, spos, six; // (where each lies, from the block's start)
  u32 uid; // (given as it is put in: no two the same, though one may lie where another did)
  i32 lot, nf, fpart[NPART + 1], flot, np, id; u32 twin; i32 bed, up; u32 way; // (lot: where the soft part's lots begin; nf: a near one's far triangles, after its own in ix, their parts and lots. np: how many places: points 0 to np - 1 are those, each once; the others stand where point twin[i - np] does. up: cm in a step of its points' heights: 1, or 2 where it is over 655 m from its lowest to its highest. way: 0 none, or how a pavement's slabs and a track's ruts lie, a number a point: Ways)
  double cm(u16 y) const { return (double)y * up + y0; }
};
static const u32 MARK = 0x32515357;
// the triangles of one make: a far block's own, or a near one's near or far ones
struct Tris { i32 from, n; const i32* part; i32 lot; };
static Tris trisOf(const Head& h, bool far) { if (far && !h.far) return {h.nt, h.nf, h.fpart, h.flot}; return {0, h.nt, h.part, h.lot}; }
struct V { u16 x, y, z, k; };
struct SV { float x, y, z; i8 n[4]; }; // (n: x and z which way this edge of the strip faces, * 50 (a corner's further), y half its width in cm, its kind)

// ---- a packed square opened
static int err; static i32 errAt; // (errAt: the kind there's no line for)
struct Bits { const u8 *p, *e; bool more() const { return p < e; } u32 u() { u32 r = 0, s = 0; while (p < e) { const u8 c = *p++; r |= (u32)(c & 127) << s; s += 7; if (c < 128 || s > 28) break; } return r; } i32 s() { const u32 q = u(); return q & 1 ? -(i32)((q >> 1) + 1) : (i32)(q >> 1); } };
static int lists(const u8* b, u32 n, Bits* L, int most) { int k = 0; for (u32 o = 0; o + 4 <= n;) { u32 m; memcpy(&m, b + o, 4); if (k == most || m > n - o - 4) return -1; L[k++] = {b + o + 4, b + o + 4 + m}; o += 4 + m; } return k; }
// a strip along points: two edges, mitred at the corners
struct Strips { Vec<SV> v; Vec<u32> i; i32 kerbs = 0; }; // (kerbs: how many of the corners, the first, are kerbs')
static void strip(Strips& S, const double* P, int n, double wl, double wr, double lift, int kind, double first = -1) { // (first: the left edge's lift, if it is another)
  const int at = S.v.n; for (int j = 0; j < n; j++) {
    const double x = P[j * 3], z = P[j * 3 + 2]; double ax = 0, az = 0, bx = 0, bz = 0;
    if (j) { ax = x - P[j * 3 - 3]; az = z - P[j * 3 - 1]; const double l = hyp2(ax, az); if (l > 0) { ax /= l; az /= l; } } if (j < n - 1) { bx = P[j * 3 + 3] - x; bz = P[j * 3 + 5] - z; const double l = hyp2(bx, bz); if (l > 0) { bx /= l; bz /= l; } }
    if (!j) { ax = bx; az = bz; } if (j == n - 1) { bx = ax; bz = az; }
    double mx = -(az + bz), mz = ax + bx; const double q = hyp2(mx, mz); if (q > 0) { mx /= q; mz /= q; } const double c = hi(.4, mx * -az + mz * ax), y = P[j * 3 + 1] + lift; const i8 k = (i8)kind, ox = (i8)jround(mx * 50 / c), oz = (i8)jround(mz * 50 / c), hw = (i8)clampd(jround((wl + wr) / 2), 1, 127);
    S.v.push({(float)(x + mx * wl / c), (float)(first < 0 ? y : P[j * 3 + 1] + first), (float)(z + mz * wl / c), {ox, hw, oz, k}}); S.v.push({(float)(x - mx * wr / c), (float)y, (float)(z - mz * wr / c), {(i8)-ox, hw, (i8)-oz, k}});
    if (j) { const u32 e = at + j * 2, t[6] = {e - 2, e, e - 1, e - 1, e, e + 1}; for (u32 w : t) S.i.push(w); }
  }
}
static const double COUNTRY_KERB = 35;
static bool lay(const u8* kb, u32 kn, const u8* lb, u32 ln, const V* A, i32 np, i32 y0, Strips& S, double kerb = 18, int up = 1) { // (up: Head::up. The strips' heights are in its steps too)
  Bits L[5]; Vec<double> P; int n = lists(kb, kn, L, 2); if (n != 0 && n != 2) return false;
  if (n) { i64 at = 0; while (L[0].more()) { const int m = (int)L[0].u() + 2; P.n = 0; if (m > 1 << 20) return false; for (int j = 0; j < m; j++) { if (!L[1].more()) return false; at += L[1].s(); if (at < 0 || at >= np) return false; const V& v = A[at]; P.push(v.x); P.push(v.y); P.push(v.z); } strip(S, P.p, m, 0, kerb, 2. / up, KERB, kerb == COUNTRY_KERB ? 0 : -1); /* (a wide one's edge lies on the kerb's own: raised, the pavement shows under it from across the street) */ } }
  S.kerbs = S.v.n;
  n = lists(lb, ln, L, 5); if (n != 0 && n != 4 && (n != 5 || kerb != COUNTRY_KERB)) return false; if (!n) return true;
  i64 x = 0, y = 0, z = 0; u32 was = 0; while (L[0].more()) {
    const u32 u = L[0].u(), yel = u & 1; const int m = (int)(u >> 1) + 2; if (!L[0].more() || m > 1 << 20) return false; const double w = L[0].u() / 2.0; if (yel != was) { x = y = z = 0; was = yel; } P.n = 0;
    for (int j = 0; j < m; j++) { if (!L[1].more() || !L[2].more() || !L[3].more()) return false; x += L[1].s(); y += L[2].s(); z += L[3].s(); P.push((double)x); P.push((double)(y - y0) / up); P.push((double)z); } strip(S, P.p, m, w, w, 2. / up, WHITE + yel);
  }
  return true;
}
static inline double upOf(const V& a, const V& b, const V& c) { return ((double)b.z - a.z) * ((double)c.x - a.x) - ((double)b.x - a.x) * ((double)c.z - a.z); }
// the grid: which triangles reach each cell (their outline, not only their box), and the highest thing over it
struct Grid { int nc; u32 n; u32 *start, *list; u16* tops; };
static Grid grid(const V* v, const u32* ix, u32 nt) {
  Grid Q; int nc = (int)(sq(nt) * .62); nc = nc < 8 ? 8 : nc > 128 ? 128 : nc; Q.nc = nc; const double cw = (double)SIDE_CM / nc, in = 1 / cw; u32* st = azero<u32>(nc * nc + 2); u16* top = azero<u16>(nc * nc); struct In { u32 cell, t; }; Vec<In> L; L.need(nt * 3 + 64);
  for (u32 t = 0; t < nt; t++) {
    const V &A = v[ix[t * 3]], &B = v[ix[t * 3 + 1]], &C = v[ix[t * 3 + 2]]; const i32 x[3] = {A.x, B.x, C.x}, z[3] = {A.z, B.z, C.z}; auto least = [](const i32* p) { const i32 q = p[0] < p[1] ? p[0] : p[1]; return q < p[2] ? q : p[2]; }; auto most = [](const i32* p) { const i32 q = p[0] > p[1] ? p[0] : p[1]; return q > p[2] ? q : p[2]; };
    const u16 y = A.y > B.y ? (A.y > C.y ? A.y : C.y) : B.y > C.y ? B.y : C.y; auto cl = [&](double q) { const int k = q < 0 ? 0 : (int)(q * in); return k > nc - 1 ? nc - 1 : k; }; const int i0 = cl(least(x) - .5), i1 = cl(most(x) + .5), j0 = cl(least(z) - .5), j1 = cl(most(z) + .5);
    auto put = [&](int q) { L.push({(u32)q, t}); st[q + 2]++; if (y > top[q]) top[q] = y; }; const double up = i1 > i0 && j1 > j0 ? upOf(A, B, C) : 0; if (up == 0) { for (int j = j0; j <= j1; j++) for (int i = i0; i <= i1; i++) put(j * nc + i); continue; }
    double k0[3], ki[3], kj[3]; const double sg = up > 0 ? 1 : -1; for (int e = 0; e < 3; e++) { const int f = (e + 1) % 3; const double dx = (x[f] - x[e]) * sg, dz = (z[f] - z[e]) * sg; k0[e] = ((dz > 0 ? cw + 1 : -1) - x[e]) * dz - ((dx > 0 ? -1 : cw + 1) - z[e]) * dx; ki[e] = cw * dz; kj[e] = cw * dx; }
    for (int j = j0; j <= j1; j++) for (int i = i0; i <= i1; i++) if (k0[0] + i * ki[0] - j * kj[0] >= 0 && k0[1] + i * ki[1] - j * kj[1] >= 0 && k0[2] + i * ki[2] - j * kj[2] >= 0) put(j * nc + i);
  }
  for (int q = 0; q < nc * nc; q++) st[q + 2] += st[q + 1]; u32* li = anew<u32>(L.n + 1); for (int k = 0; k < L.n; k++) li[st[L.p[k].cell + 1]++] = L.p[k].t; Q.n = (u32)L.n; Q.start = st; Q.list = li; Q.tops = top; return Q;
}
struct Group { u32 what, n; }; // (part << 8 | look, corners)
// a file's points put after the ones there are (P: H.had of them), and its triangles, their corners by the points' numbers
static bool unpack(const u8* b, u32 n, const Packed& H, const Group*& G, const u8** at, V* P, u32* I) {
  u64 all = sizeof(Packed) + (u64)H.ng * 8; for (u32 k = 0; k < NB; k++) { at[k] = b + all; all += H.bytes[k]; } if (all != n || H.ng > (u32)NPART * (u32)NLOOK || H.ni % 3 || H.nover > H.np || H.nseq > H.had + H.np) { err = SHORT; return false; } G = (const Group*)(b + sizeof(Packed));
  { u32 sum = 0, was = 0; for (u32 g = 0; g < H.ng; g++) { const u32 k = G[g].what & 255; if (k >= NLOOK || G[g].what >> 8 >= NPART || (g && G[g].what <= was) || G[g].n % 3 || G[g].n > H.ni - sum) { err = k >= NLOOK ? BAD_KIND : BAD_TRIANGLES; errAt = (i32)k; return false; } was = G[g].what; sum += G[g].n; } if (sum != H.ni) { err = BAD_TRIANGLES; return false; } }
  // the points; those over another: which bit, then who, then how much higher
  err = BAD_POINTS; const u32 nk = H.np - H.nover; V* own = P + H.had; V* K = H.nover ? anew<V>(nk + 1) : own; if (nk && !mopt::vertices((u8*)K, nk, 8, at[B_POINTS], H.bytes[B_POINTS])) return false;
  if (H.nover) {
    const u32 fl = (H.np + 7) / 8; if (H.bytes[B_OVER] < fl) return false; const u8* bit = at[B_OVER]; Bits L = {bit + fl, bit + H.bytes[B_OVER]}; u32* who = anew<u32>(H.nover); for (u32 k = 0; k < H.nover; k++) { if (!L.more()) return false; who[k] = L.u(); }
    u32 m = 0, x = 0; i32 farAt = 0; for (u32 k = 0; k < H.np; k++) { if (!(bit[k >> 3] >> (k & 7) & 1)) { if (m == nk) return false; own[k] = K[m++]; continue; } if (x == H.nover || !L.more()) return false; const u32 w = who[x++], me = H.had + k, i = w & 1 ? (u32)(farAt += (w >> 1 & 1) ? -(i32)((w >> 2) + 1) : (i32)(w >> 2)) : me - (w >> 1); if (i >= me) return false; const V& o = P[i]; own[k] = {o.x, (u16)(o.y + L.s()), o.z, 0}; }
  }
  err = BAD_TRIANGLES; if (H.ni && !mopt::indices(I, H.ni, H.nseq, at[B_TRIS], H.bytes[B_TRIS])) return false;
  if (H.had) { // (which points the triangles name)
    const u32 fl = (H.nseq + 7) / 8; if (H.bytes[B_REFS] < fl) return false; const u8* bit = at[B_REFS]; Bits L = {bit + fl, bit + H.bytes[B_REFS]}; u32* to = anew<u32>(H.nseq + 1); u32 next = H.had; i32 was = 0;
    for (u32 k = 0; k < H.nseq; k++) if (bit[k >> 3] >> (k & 7) & 1) { if (!L.more()) return false; was += L.s(); if ((u32)was >= H.had) return false; to[k] = (u32)was; } else { if (next == H.had + H.np) return false; to[k] = next++; } if (next != H.had + H.np) return false; for (u32 k = 0; k < H.ni; k++) I[k] = to[I[k]];
  } else if (H.nseq != H.np) return false;
  err = OK; return true;
}
// How the slabs of a pavement and the ruts of a track lie: along the street or track nearest the middle of a triangle. Its file has those of a square that is no city's (the fifth list of B_LINES): how
// many points past two, half as wide (5 cm) * 2 + is it a track, then the points, each from the one before. A corner's number: a pavement's: which way its street goes << 8 (1 - 127: x 1, z
// (it - 64) / 63; else z 1, x (it - 192) / 63), how far from the kerb (5 cm; whole slabs, SLAB, taken off it); a track's: half as wide as it is (5 cm) << 8, how far left of its middle (5 cm, + 128). 0: neither
static const double SLAB = 150;
struct Ways {
  struct Leg { double x, z, ux, uz, l, hw; bool track; }; Vec<Leg> L;
  bool read(const u8* b, u32 n) { Bits B[5]; if (lists(b, n, B, 5) != 5) return true; i64 x = 0, z = 0; while (B[4].more()) { const int m = (int)B[4].u() + 2; const u32 w = B[4].u(); if (m > 1 << 20) return false; for (int j = 0; j < m; j++) { if (!B[4].more()) return false; const double px = (double)x, pz = (double)z; x += B[4].s(); if (!B[4].more()) return false; z += B[4].s(); if (!j) continue; const double dx = x - px, dz = z - pz, l = hyp2(dx, dz); if (l > 0) L.push({px, pz, dx / l, dz / l, l, (w >> 1) * 5., (w & 1) != 0}); } } return true; }
  // a city's: its kerbs, those long enough to say which way the street goes; by cells of 20 m (first, list)
  static constexpr int M = 20; static constexpr double CELL = 2000; i32 *first = 0, *list = 0;
  static int cell(double a) { return (int)clampd(fl(a / CELL), 0, M - 1); }
  bool kerbs(const u8* b, u32 n, const V* A, i32 np) {
    Bits B[5]; const int k = lists(b, n, B, 2); if (!k) return true; if (k != 2) return false; i64 at = 0;
    while (B[0].more()) { const int m = (int)B[0].u() + 2; if (m > 1 << 20) return false; double px = 0, pz = 0; for (int j = 0; j < m; j++) { if (!B[1].more()) return false; at += B[1].s(); if (at < 0 || at >= np) return false; const double x = A[at].x, z = A[at].z; if (!j) { px = x; pz = z; continue; } const double dx = x - px, dz = z - pz, l = hyp2(dx, dz); if (l > 200) L.push({px, pz, dx / l, dz / l, l, 0, false}); px = x; pz = z; } }
    first = azero<i32>(M * M + 1); for (int turn = 0; turn < 2; turn++) { for (int q = 0; q < L.n; q++) { const Leg& g = L.p[q]; const double x = g.x + g.ux * g.l, z = g.z + g.uz * g.l; for (int j = cell(lo(g.z, z)); j <= cell(hi(g.z, z)); j++) for (int i = cell(lo(g.x, x)); i <= cell(hi(g.x, x)); i++) if (turn) list[--first[j * M + i]] = q; else first[j * M + i]++; } if (!turn) { for (int c = 0; c < M * M; c++) first[c + 1] += first[c]; list = anew<i32>(first[M * M] + 1); } }
    return true;
  }
  void of(const V* v, const u32* t, bool track, u16* o) const {
    const double x = ((double)v[t[0]].x + v[t[1]].x + v[t[2]].x) / 3, z = ((double)v[t[0]].z + v[t[1]].z + v[t[2]].z) / 3; double best = track ? 50 : 1000; const Leg* g = 0; o[0] = o[1] = o[2] = 0;
    const auto see = [&](const Leg& q) { if (q.track != track) return; const double dx = x - q.x, dz = z - q.z, u = clampd(dx * q.ux + dz * q.uz, 0, q.l), d = hyp2(dx - q.ux * u, dz - q.uz * u) - q.hw, e = track ? d : ab(d); if (e < best) { best = e; g = &q; } }; if (!first) for (int k = 0; k < L.n; k++) see(L.p[k]); else { const int i = cell(x), j = cell(z); for (int b = hi(j - 1, 0); b <= lo(j + 1, M - 1); b++) for (int a = hi(i - 1, 0); a <= lo(i + 1, M - 1); a++) for (int k = first[b * M + a]; k < first[b * M + a + 1]; k++) see(L.p[list[k]]); } if (!g) return;
    double w[3], least = INF; const double sg = !track && (z - g->z) * g->ux - (x - g->x) * g->uz < 0 ? -1 : 1; for (int e = 0; e < 3; e++) { w[e] = ((v[t[e]].z - g->z) * g->ux - (v[t[e]].x - g->x) * g->uz) * sg - (track ? 0 : g->hw); least = lo(least, w[e]); }
    const int way = track ? (int)clampd(jround(g->hw / 5), 1, 255) : ab(g->ux) >= ab(g->uz) ? 64 + (int)jround(g->uz / g->ux * 63) : 192 + (int)jround(g->ux / g->uz * 63); const double off = track ? -640 : SLAB * fl(least / SLAB); for (int e = 0; e < 3; e++) o[e] = (u16)(way << 8 | (int)clampd(jround((w[e] - off) / 5), 0, 255));
  }
};
// Points as the chip needs them, each with one look and one way it faces: point p is place p's first, more of a place's come after all the places
struct Sew {
  float up = 1; /* (Head::up) */ V* v; float* n; i32 *next, *twin; u8* look; i32 np, nv; u16* way = 0; /* (Head::way) */ // (next: the next of the same place, 0 none; look: 255 none yet, + LATE: made for the far triangles)
  enum { LATE = 64 };
  void begin(V* P, i32 places, u32 corners) { np = nv = places; const u32 m = places + corners + 1; v = anew<V>(m); memcpy(v, P, places * 8); n = anew<float>(m * 3); next = anew<i32>(m); twin = anew<i32>(corners + 1); look = anew<u8>(m); memset(look, 255, places); }
  i32 make(i32 i, i32 p, int k, bool late, const float* f) { if (i != p) { v[i] = v[p]; twin[i - np] = p; } v[i].k = (u16)(k == LOT ? GROUND : k); look[i] = (u8)(k | (late ? LATE : 0)); next[i] = 0; for (int q = 0; q < 3; q++) n[i * 3 + q] = f[q]; return i; }
  // a triangle's corner at place p, f the triangle's normal: its point. One a place on the sheet, one a side at a structure's edges
  i32 corner(i32 p, int k, bool flat, bool late, const float* f, float ff, u16 to = 0) {
    if (look[p] == 255) { if (way) way[p] = to; return make(p, p, k, late, f); } i32 i = p; for (;;) {
      if ((look[i] & ~LATE) == k && (!way || late || way[i] == to)) { float* a = n + i * 3; bool same = flat; if (!same) { const float d = a[0] * f[0] + a[1] * f[1] + a[2] * f[2]; same = d > 0 && d * d > .67f * ff * (a[0] * a[0] + a[1] * a[1] + a[2] * a[2]); } if (same) { if (late == ((look[i] & LATE) != 0)) for (int q = 0; q < 3; q++) a[q] += f[q]; return i; } }
      if (!next[i]) break; i = next[i]; } const i32 m = nv++; make(m, p, k, late, f); if (way) way[m] = to; next[i] = m; return m;
  }
  void tri(u32* t, int k, bool late, const u16* to = 0) { const V &A = v[t[0]], &B = v[t[1]], &C = v[t[2]]; const float ex = (float)B.x - A.x, ey = ((float)B.y - A.y) * up, ez = (float)B.z - A.z, fx = (float)C.x - A.x, fy = ((float)C.y - A.y) * up, fz = (float)C.z - A.z, f[3] = {ey * fz - ez * fy, ez * fx - ex * fz, ex * fy - ey * fx}; const bool flat = k == LOT || KINDS[k].flags & FLAT; const float ff = flat ? 0 : f[0] * f[0] + f[1] * f[1] + f[2] * f[2]; for (int e = 0; e < 3; e++) t[e] = (u32)corner((i32)t[e], k, flat, late, f, ff, to ? to[e] : 0); }
};
// the block, of its points sewn, its triangles (h.nt, then h.nf) and its strips; what h says of itself and its parts is put in already
static Head* block(Head& h, const Sew& W, const u32* I, const Strips& S) {
  const u32 np = (u32)h.np, nt = (u32)h.nt, nf = (u32)h.nf, nv = (u32)W.nv; const V* v = W.v; const Grid Q = grid(v, I, nt);
  h.nv = (i32)nv; h.wide = nv > 65535; h.nc = Q.nc; h.nlist = (i32)Q.n; h.snv = S.v.n; h.sni = S.i.n; h.swide = S.v.n > 65535; h.lo = 1 << 30; h.hi = -(1 << 30); for (u32 k = 0; k < np; k++) { const i32 y = v[k].y * h.up + h.y0; if (y < h.lo) h.lo = y; if (y > h.hi) h.hi = y; } if (!nv) h.lo = h.hi = 0;
  u32 at = (sizeof(Head) + 15) & ~15u; auto room = [&](u32 z) { const u32 p = at; at = (at + z + 15) & ~15u; return p; }; const u32 iw = h.wide ? 4 : 2, sw = h.swide ? 4 : 2, nc2 = (u32)(Q.nc * Q.nc);
  h.pos = room(nv * 8); h.twin = room((nv - np) * 4); h.start = room((nc2 + 1) * 4); h.list = room(Q.n * 4); h.tops = room(nc2 * 2); h.ix = room(nt * 3 * iw); h.stand = at; at = room(0); at = h.ix + (nt + nf) * 3 * iw; at = (at + 15) & ~15u; h.nrm = room(nv * 4); h.spos = room(S.v.n * sizeof(SV)); h.six = room(S.i.n * sw); if (W.way) h.way = room(nv * 2); h.bytes = at;
  u8* out = azero<u8>(at); /* (nothing left of the job before in the gaps between its arrays) */ memcpy(out, &h, sizeof h); memcpy(out + h.pos, v, nv * 8); if (h.way) memcpy(out + h.way, W.way, nv * 2); memcpy(out + h.twin, W.twin, (nv - np) * 4); memcpy(out + h.start, Q.start, (nc2 + 1) * 4); memcpy(out + h.list, Q.list, Q.n * 4); memcpy(out + h.tops, Q.tops, nc2 * 2); memcpy(out + h.spos, S.v.p, S.v.n * sizeof(SV));
  auto put = [&](u32 p, const u32* I, u32 m, bool w) { if (w) memcpy(out + p, I, m * 4); else { u16* d = (u16*)(out + p); for (u32 k = 0; k < m; k++) d[k] = (u16)I[k]; } }; put(h.ix, I, (nt + nf) * 3, h.wide); put(h.six, S.i.p, S.i.n, h.swide);
  i8* N = (i8*)(out + h.nrm); for (u32 k = 0; k < nv; k++) { const float *f = W.n + k * 3, l = __builtin_sqrtf(f[0] * f[0] + f[1] * f[1] + f[2] * f[2]), s = l > 0 ? 127 / l : 0; for (int q = 0; q < 3; q++) N[k * 4 + q] = (i8)(f[q] * s); if (!(l > 0)) N[k * 4 + 1] = 127; N[k * 4 + 3] = (i8)(W.look[k] & ~Sew::LATE); }
  return (Head*)out;
}
// a wide kerb's inner edge (every second corner of the first n of the strips) on its pavement: laid level across, it goes under one that rises from its kerb. up: cm in a step of the heights
static void onPavement(Strips& S, i32 n, const V* v, const u32* I, i32 from, i32 to, int up) {
  static constexpr int M = 50; static constexpr double CELL = 800; if (n < 2) return; const auto cell = [](double a) { return (int)clampd(fl(a / CELL), 0, M - 1); }; i32* first = azero<i32>(M * M + 1); i32* list = anew<i32>(n); const float* was = 0; { float* w = anew<float>(n); for (i32 i = 1; i < n; i += 2) w[i] = S.v.p[i].y; was = w; }
  for (i32 i = 1; i < n; i += 2) first[cell(S.v.p[i].z) * M + cell(S.v.p[i].x) + 1]++; for (int k = 0; k < M * M; k++) first[k + 1] += first[k]; i32* at = anew<i32>(M * M); memcpy(at, first, M * M * 4); for (i32 i = 1; i < n; i += 2) list[at[cell(S.v.p[i].z) * M + cell(S.v.p[i].x)]++] = i;
  for (i32 t = from; t < to; t++) { const V &A = v[I[t * 3]], &B = v[I[t * 3 + 1]], &C = v[I[t * 3 + 2]]; if (A.k != WALK) continue; const double D = ((double)B.z - A.z) * ((double)C.x - A.x) - ((double)B.x - A.x) * ((double)C.z - A.z); if (!(D > 0)) continue;
    const int x0 = cell(lo(lo(A.x, B.x), C.x)), x1 = cell(hi(hi(A.x, B.x), C.x)), z1 = cell(hi(hi(A.z, B.z), C.z)); for (int j = cell(lo(lo(A.z, B.z), C.z)); j <= z1; j++) for (int i = x0; i <= x1; i++) for (i32 q = first[j * M + i]; q < first[j * M + i + 1]; q++) {
      SV& s = S.v.p[list[q]]; const double c = (((double)B.z - A.z) * (s.x - A.x) - ((double)B.x - A.x) * (s.z - A.z)) / D, b = (((double)A.z - C.z) * (s.x - C.x) - ((double)A.x - C.x) * (s.z - C.z)) / D; if (b < 0 || c < 0 || b + c > 1) continue;
      const double y = A.y + ((double)B.y - A.y) * b + ((double)C.y - A.y) * c + 2. / up; if (ab(y - was[list[q]]) * up < 40 && y > s.y) s.y = (float)y; } }
}
// b: its file, unpacked. held: a near one's far square, opened (its first `stand` bytes are enough): nothing of it is pointed to by what comes out. lowSea: whose the water is, as the index says (HAS_WATER, LOW_SEA, BED),
// which its files must have been made for. -> the block (the arena's); 0: err says why
static Head* open(const u8* b, u32 n, int a, int c, int far, int lowSea, const Head* held = 0) {
  err = OK; errAt = 0; Packed H; if (n < 4) { err = SHORT; return 0; } memcpy(&H, b, 4); if (H.mark != PACKED + (far ? 0 : 1)) { err = OLD_FORMAT; return 0; } if (n < sizeof H) { err = SHORT; return 0; } memcpy(&H, b, sizeof H); if (H.np > 1 << 20 || H.ni > 1 << 24 || H.had > 1 << 20) { err = SHORT; return 0; }
  if (!far) { if (!held) { err = NO_FAR; return 0; } if (held->mark != MARK || !held->far || held->a != a || held->c != c || (u32)held->id != H.id || (u32)held->np != H.had || held->y0 != H.base || held->up != (H.low & TALL ? 2 : 1)) { err = OTHER_FAR; return 0; } } else { if (H.had) { err = SHORT; return 0; } held = 0; } if ((H.low & ~(u32)TALL) != (u32)lowSea) { err = OTHER_SEA; return 0; }
  const u32 np = H.had + H.np, nt = H.ni / 3, nf = held ? (u32)held->nt : 0; V* P = anew<V>(np + 1); u32* I = anew<u32>((nt + nf) * 3 + 3); if (held) memcpy(P, (const u8*)held + held->pos, H.had * 8); const Group* G; const u8* at_[NB]; if (!unpack(b, n, H, G, at_, P, I)) return 0;
  Head h = {}; h.mark = MARK; h.a = a; h.c = c; h.far = far; h.nt = (i32)nt; h.nf = (i32)nf; h.y0 = H.base; h.np = (i32)np; h.id = (i32)H.id; h.lot = -1; h.bed = lowSea == BED; h.up = H.low & TALL ? 2 : 1;
  Sew W; W.up = (float)h.up; W.begin(P, (i32)np, H.ni + nf * 3); Ways Y; if (h.bed && !far) { if (!Y.read(at_[B_LINES], H.bytes[B_LINES])) { err = BAD_LINES; return 0; } } else if (!far && !Y.kerbs(at_[B_KERBS], H.bytes[B_KERBS], P, (i32)np)) { err = BAD_LINES; return 0; } if (Y.L.n) W.way = azero<u16>(np + H.ni + nf * 3 + 1);
  { u32 t = 0; for (u32 g = 0; g < H.ng; g++) { const int part = (int)(G[g].what >> 8), k = (int)(G[g].what & 255); if (part == P_SOFT && k == LOT) h.lot = (i32)t; for (const u32 e = t + G[g].n / 3; t < e; t++) { u16 to[3]; const bool on = W.way && (k == WALK || (k == GRAVEL && h.bed)); if (on) Y.of(P, I + t * 3, k == GRAVEL, to); W.tri(I + t * 3, k, false, on ? to : 0); } h.part[part + 1] = (i32)t; } } for (int k = 0; k < NPART; k++) if (h.part[k + 1] < h.part[k]) h.part[k + 1] = h.part[k]; if (h.lot < 0) h.lot = h.part[P_HARD];
  if (held) { // (the far triangles, over the near ones' points where there is one of the same look; those that aren't are the last)
    const u8* q = (const u8*)held; const V* v = (const V*)(q + held->pos); const i32* twin = (const i32*)(q + held->twin); u32* J = I + nt * 3; for (u32 t = 0; t < nf; t++) { int k = 0; for (int e = 0; e < 3; e++) { const u32 i = held->wide ? ((const u32*)(q + held->ix))[t * 3 + e] : ((const u16*)(q + held->ix))[t * 3 + e]; if (!e) k = v[i].k; J[t * 3 + e] = i < H.had ? i : (u32)twin[i - H.had]; } W.tri(J + t * 3, k == GROUND && (i32)t >= held->lot && (i32)t < held->part[P_HARD] ? LOT : k, true); }
    memcpy(h.fpart, held->part, sizeof h.fpart); h.flot = held->lot;
  }
  for (u32 p = 0; p < np; p++) if (W.look[p] == 255) { err = BAD_TRIANGLES; return 0; } // (a point no triangle has)
  Strips S; if (!far && !lay(at_[B_KERBS], H.bytes[B_KERBS], at_[B_LINES], H.bytes[B_LINES], P, (i32)np, H.base, S, h.bed ? COUNTRY_KERB : 18, h.up)) { err = BAD_LINES; return 0; }
  if (h.bed && S.kerbs) onPavement(S, S.kerbs, W.v, I, 0, (i32)nt, h.up);
  return block(h, W, I, S);
}

// ---- the squares in, and the ones there are (the index): a table over the squares' numbers
struct Slot { Head *n, *f; void *w, *p; u8 is, shown, asked, lost; }; // (near, far, what drives and walks there: ways.h, and its placed parts: parts.h; is: 1 the index has it, 2 and its ways, 4 and its parts, 8 its bake has road signs of its own, 16 it is no city's, or lies round one, 64 (with 16) its roads are its own, not those the place's old net has, 32 it is made here: bare.h; shown: 1 far, 2 near is drawn; asked, lost: 1 far, 2 near, 4 its ways, 8 its parts on their way, or broken)
struct Map { i32 a0, c0, na, nc, on, ver, seen; Slot* s; i32 wayed; void* bye; void* lib; i32 parted, has; }; // (on: how many squares there are; ver: changes of what is drawn; seen: of what is in; wayed: of the ways that are; bye: ways taken out, not yet given back: a list through their first bytes; lib, parted: the parts' library, and another number each time some come, go or fall: parts.h)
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
static void index(int a0, int c0, int na, int nc, const u8* is) { forget(); const i32 v = MAP.ver, w = MAP.wayed, p = MAP.parted; MAP = {a0, c0, na, nc, 0, v, 0, (Slot*)halloc(na * nc * sizeof(Slot) + 16), w, 0, 0, p, 0}; memset(MAP.s, 0, na * nc * sizeof(Slot)); for (int k = 0; k < na * nc; k++) { MAP.on += (MAP.s[k].is = is[k] & 1 ? is[k] : 0) != 0; MAP.has |= MAP.s[k].is; } }
static bool put(Head* h) { Slot* s = h->mark == MARK ? slot(h->a, h->c) : 0; if (!s || !s->is) return false; Head*& p = h->far ? s->f : s->n; if (p != h) let(p); p = h; const u32 id = (u32)++MAP.seen; if (!lent) h->uid = id; return true; }
static void show(Slot& s, int lv) { if (s.shown != lv) { if (!s.shown != !lv) MAP.ver++; s.shown = (u8)lv; } }
static void out(int a, int c, int far) { if (Slot* s = slot(a, c)) { if (far == 2) { unway(*s); return; } Head*& p = far ? s->f : s->n; if (p) MAP.seen++; let(p); p = 0; if (!s->n && !s->f) show(*s, 0); } }
// drawn: the place's own ground there is not
static inline bool shown(double x, double z) { const Slot* s = slotAt(x, z); return s && s->shown; }
// what is drawn of one: its block, and whether the far triangles of it. One shown far with its near make in may be drawn from either: the same triangles
struct Drawn { const Head* h; bool far; };
static Drawn drawn(const Slot& s) { return s.shown == 2 ? Drawn{s.n, false} : s.shown == 1 ? Drawn{s.f ? s.f : s.n, true} : Drawn{0, false}; }
// is there a new square here? (by the index, in or not yet)
static bool here(double x, double z) { const Slot* s = slotAt(x, z); return s && s->is; }
static bool country(double x, double z) { const Slot* s = slotAt(x, z); return s && s->is & 16; }
static bool oldNet(double x, double z) { const Slot* s = slotAt(x, z); return !s || !(s->is & 1) || (s->is & 80) == 16; } // (its roads are where the place's old net has them: roadside.h; so they are where there is no square)
static bool ownSigns(double x, double z) { const Slot* s = slotAt(x, z); return s && s->is & 8; }
// is all of a rectangle new squares'?
static bool covered(double x0, double z0, double x1, double z1) {
  if (!MAP.on) return false; for (double c = fl(z0 / SIDE_M); c * SIDE_M < z1; c++) for (double a = fl(x0 / SIDE_M); a * SIDE_M < x1; a++) { const Slot* s = slot(a, c); if (!s || !s->is) return false; } return true;
}
static bool touches(double x0, double z0, double x1, double z1) {
  if (!MAP.on) return false; for (double c = hi(MAP.c0, fl(z0 / SIDE_M)); c * SIDE_M < z1 && c < MAP.c0 + MAP.nc; c++) for (double a = hi(MAP.a0, fl(x0 / SIDE_M)); a * SIDE_M < x1 && a < MAP.a0 + MAP.na; a++) { const Slot* s = slot(a, c); if (s && s->is) return true; } return false;
}
// which squares in a box are drawn, folded into h, a number that says so (window.h print()): true if any is. Drawn near or far is the same: the place's own ground is gone under both
static bool print(double x0, double z0, double x1, double z1, u32& h) {
  if (!MAP.on) return false; bool any = false; for (double c = hi(MAP.c0, fl(z0 / SIDE_M)); c * SIDE_M < z1 && c < MAP.c0 + MAP.nc; c++) for (double a = hi(MAP.a0, fl(x0 / SIDE_M)); a * SIDE_M < x1 && a < MAP.a0 + MAP.na; a++) { const Slot* s = slot(a, c); const u32 on = s && s->shown; any |= on != 0; h = (h ^ on) * 16777619u; } return any;
}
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
    f(Face{h, li[e], ((A.y * (1 - l1 - l2) + B.y * l2 + C.y * l1) * h->up + h->y0) / 100, l1, l2, d > 0, A.k});
  }
}
// what something at height y stands on: the highest face up not over y + step, unless the underside of what it is on is over y too (then y is under
// that deck, not sunk into it); with none, the lowest over it. False: nothing here. (A sheet with both its sides drawn, a slab over a tunnel's mouth, is top and underside at one height: more than half a metre
// over y it is a ceiling. The Jungfrau's lake road threw every car up into one, its roof being less than a step under it. And whatever is over a tunnel's floor is
// its ceiling, drawn from below or not: at a mouth the land begins some metres before the tunnel's own roof, and a car's roof was put up on it)
static bool at(double x, double z, double y, Face& o, double step = 2, bool seam = true) {
  const Head* h = in(x, z); if (!h) return false; bool any = false, under = false, tube = false; double lid = INF;
  if (y < h->hi / 100.0) faces(h, x, z, [&](const Face& f) { if (!f.up && f.y > y && f.y < lid && f.kind != LAMP) lid = f.y; tube |= f.up && f.kind == FLOOR && f.y <= y + .5; });
  faces(h, x, z, [&](const Face& f) { if (!f.up || f.kind == LAMP) return; const bool u = f.y <= y + step && f.y <= lid && !(f.y > y + .5 && (tube || f.y > lid - .05)); if (!any || (u ? !under || f.y > o.y : !under && f.y < o.y)) { o = f; any = true; under = u; } });
  if (any && !under && seam) { Face g; for (int k = 0; k < 4; k++) if (at(x + ((k & 1) * 2 - 1) * .02, z + ((k >> 1) * 2 - 1) * .02, y, g, step, false) && g.y <= y + step) { o = g; break; } } // (nothing under it: in a tunnel, the seam of two triangles whose points are rounded to a cm)
  return any;
}
// the land's own surface, whatever is built over or under it; where it is cut open, the highest thing there
static bool sheet(double x, double z, Face& o) {
  const Head* h = in(x, z); if (!h) return false; bool any = false, flat = false;
  faces(h, x, z, [&](const Face& f) { if (!f.up || f.kind == LAMP) return; const bool s = KINDS[f.kind].flags & FLAT; if (!any || (s && !flat) || (s == flat && f.y > o.y)) { o = f; any = true; flat = s; } }); return any;
}
// the highest of anything near here (a cell of the grid); -INF: no square
static double top(double x, double z) { const Head* h = in(x, z); if (!h || !h->nt) return -INF; const double cw = (double)SIDE_CM / h->nc; const int i = (int)clampd(fl((x - h->a * SIDE_M) * 100 / cw), 0, h->nc - 1), j = (int)clampd(fl((z - h->c * SIDE_M) * 100 / cw), 0, h->nc - 1); return h->cm(((const u16*)((const u8*)h + h->tops))[j * h->nc + i]) / 100.0; }
// the lowest thing over a head at y; INF: the sky
static double roof(double x, double z, double y) { const Head* h = in(x, z); double r = INF; if (h) faces(h, x, z, [&](const Face& f) { if (f.y > y && f.y < r) r = f.y; }); return r; }
// the same for a tree beside it: out of a city a hillside's own ground is nothing over one, only what is built
static double over(double x, double z, double y) { const Head* h = in(x, z); if (!h || !h->bed) return roof(x, z, y); double r = INF; faces(h, x, z, [&](const Face& f) { if ((i32)f.t >= h->part[P_BUILT] && (i32)f.t < h->part[P_SEA] && f.y > y && f.y < r) r = f.y; }); return r; }
// in a tunnel: on or over its floor, and the land or its own roof overhead; a railway's has its bed for a floor, as a bridge has: there its own roof is what tells
static bool tunnel(double x, double z, double y) { Face f; if (!at(x, z, y, f) || y < f.y - 2) return false; const double from = hi(y, f.y) + .5; if (f.kind == FLOOR) return roof(x, z, from) < INF; if (f.kind != BALLAST) return false; double r = INF; int k = -1; faces(f.h, x, z, [&](const Face& o) { if (o.y > from && o.y < r) { r = o.y; k = o.kind; } }); return k == TUBE; }
// a face's normal here: over the sheet the corners' own, blended (as it is lit); a structure's its triangle's
static void flatN(const Head& h, u32 t, double* n) { const V &A = *corner(h, t, 0), &B = *corner(h, t, 1), &C = *corner(h, t, 2); const double ex = (double)B.x - A.x, ey = ((double)B.y - A.y) * h.up, ez = (double)B.z - A.z, fx = (double)C.x - A.x, fy = ((double)C.y - A.y) * h.up, fz = (double)C.z - A.z; n[0] = ey * fz - ez * fy; n[1] = ez * fx - ex * fz; n[2] = ex * fy - ey * fx; const double l = hyp3(n[0], n[1], n[2]); for (int k = 0; k < 3; k++) n[k] /= l > 0 ? l : 1; }

// the faces whose boxes a box meets (world m), each maybe more than once: f(head, triangle)
template <class F> static void facesIn(const double* a, const double* b, F f) {
  if (!MAP.on) return; for (double c = fl(a[2] / SIDE_M); c * SIDE_M <= b[2]; c++) for (double q = fl(a[0] / SIDE_M); q * SIDE_M <= b[0]; q++) {
    const Slot* s = slot(q, c); const Head* h = !s ? 0 : s->n ? s->n : s->f; if (!h || !h->nt || a[1] * 100 > h->hi || b[1] * 100 < h->lo) continue; const u8* p = (const u8*)h; const double cw = SIDE_M / h->nc, ox = q * SIDE_M, oz = c * SIDE_M; auto cl = [&](double v) { return (int)clampd(fl(v / cw), 0, h->nc - 1); };
    const u32 *st = (const u32*)(p + h->start), *li = (const u32*)(p + h->list); const u16* tp = (const u16*)(p + h->tops); const int i0 = cl(a[0] - ox), i1 = cl(b[0] - ox), j0 = cl(a[2] - oz), j1 = cl(b[2] - oz);
    for (int j = j0; j <= j1; j++) for (int i = i0; i <= i1; i++) { const int g = j * h->nc + i; if (st[g] == st[g + 1] || h->cm(tp[g]) / 100.0 < a[1]) continue; for (u32 e = st[g]; e < st[g + 1]; e++) f(*h, li[e]); }
  }
}
struct Hit { double t, n[3]; int kind; };
static inline void metres(const Head& h, const V& v, double* o) { o[0] = v.x / 100.0 + h.a * SIDE_M; o[1] = h.cm(v.y) / 100.0; o[2] = v.z / 100.0 + h.c * SIDE_M; }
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
// the land here for what is placed on it (trees, people, lamps, a shadow): its height and its kind (Kind::old). Under water: its bed
static const double DEEP = 3;
static inline bool wet(const Face& f) { return f.kind == WATER || (i32)f.t >= f.h->part[P_SEA]; }
static bool land(double x, double z, double& h, int& kind) { Face f; if (!sheet(x, z, f)) return false; const bool w = wet(f); h = w ? f.y - DEEP : f.y; kind = w ? KINDS[WATER].old : KINDS[f.kind].old; return true; }
}
