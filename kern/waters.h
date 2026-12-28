// The water, drawn whole (kern/pen.h, as kern/skies.h's layers): the sea about the camera, the core's shores, the baked layout's water and the lakes
// (water_low.mat); the streams' ribbons (stream_low.mat); the waterfalls and their mist (fall_low.mat).
#pragma once
#include "skies.h"
#include "chunks.h"
#include "farWater.h"
namespace game {
// a mesh's box, some room round it, and at least so much of it
static Box around(const float* P, int nv, double room, double least) {
  float b[6] = {__builtin_inff(), __builtin_inff(), __builtin_inff(), -__builtin_inff(), -__builtin_inff(), -__builtin_inff()}; for (int i = 0; i < nv; i++) for (int a = 0; a < 3; a++) { const float v = P[i * 3 + a]; if (v < b[a]) b[a] = v; if (v > b[3 + a]) b[3 + a] = v; }
  Box B = boxOf(b); for (float& h : B.h) h = (float)hi(least, h + room); return B;
}
// the corners' numbers in 16 bits where they fit (in place): how wide they are
static int narrow(u32* I, int k, int nv) { if (nv > 65535) return 4; u16* o = (u16*)I; for (int i = 0; i < k; i++) o[i] = (u16)I[i]; return 2; }
// the light the unlit water is in: the sun's and the sky's, 0.05 to 1
static double litBy(const AirIn& a) { return lo(1, hi(0.05, (lumOf(a.hemiCol) * a.hemiI[0] * 1.5 + lumOf(a.sunCol) * a.sunI[0] * hi(a.sunY[0], 0)) / 4.5)); }

// ---- what a World has of its water, made with it (waterBed.h, spill.h) and there as long as it is: half its core's side, a cell of the fine grid (m), how many a side; the water's own colours where it is
// deep, shallow and over sand, how much foam, how much reef; the ripples (256 x 256, a normal map that repeats), how far the ground is over the water at each point of the fine grid, the shore's mesh
struct WaterBed { double half, step, cells, deep[3], shallow[3], sand[3], foam, reef; u8* waves; float* depth; float* shore; u32* ix; i32 nv, ni; };
// the streams' ribbons (st: 4 numbers a corner, more: 2; the rivers' corners first), or the falls' (st: 4; more: their mist, 4 a puff)
struct Spilt { float *pos, *st, *more; u32* ix; i32 nv, nMore, ni, nRiver; };

// ---- the sea. An instance for each program and set of colours: the plane's (it leaves the core's partly wet cells out), the shore's (the core's, cut along the water
// line), the one whose corners know their depth (the layout's water, the lakes), and that again for a city's ponds. Pieces: the shore and the lakes, there from the start, and the layout's
// (chunks.h), each of a group that is shown or not. The light on it, the sky in it, the wind's ripples and where the plane is: the weather's (weather.h). st: the heights' grids, its own
// colours, how much foam and whether there's a reef, a pond's own colours and foam
struct Sea : Aloft {
  enum { PLANE, SHORE, DEEP, POND, KINDS_ }; enum { G_PLANE, G_SHORE, G_LAYOUT, G_CLIFFS, G_LAKES, G_SQUARES }; enum { FINE, NRM, OUTER, MASK, PICS };
  enum { S_FINE, S_OUTER = 4, S_FAR = 7, S_DEEP = 11, S_WAT = 20, S_POND = 22 }; enum { O_OUTER = 4, O_FAR = 8, O_WIN = 12, O_COL = 16, O_DEEP = 28, O_WAT = 37, OWN = 41 };
  struct Piece { u32 id, mesh, d; i32 group, key; u32 stamp; }; // (key: one of the layout's, chunks.h waters, and which time; -1: no chunk's)
  const WaterBed* bed; i32 seaVer, maskVer; u32 pic[PICS], none, noneF, lay, mi[KINDS_], plane; Look* L[KINDS_]; Row<Piece> has_; struct Pool { u32 id, due; }* pools; u32* wets; const squares::Slot* of; i32 nwet, npool, fresh, seen, side; u32 layVer, ids, cut[FINE_U]; float at[4];
  // the World's numbers of it (st), and what the outer tiles' water is now (null: none yet): their depths and their dry squares, when they have been made again
  void numbers(const FarWater* W) {
    const WaterBed& b = *bed; const double v[S_OUTER] = {-b.half, -b.half, 1 / b.step, b.cells}; memcpy(st, v, sizeof v); memcpy(st + S_DEEP, b.deep, 9 * 8); st[S_WAT] = b.foam; st[S_WAT + 1] = b.reef;
    { const V3 c[3] = {hexOf(0x1b3329), hexOf(0x3a5440), hexOf(0x3b3526)}; for (int k = 0; k < 3; k++) memcpy(st + S_POND + k * 3, &c[k].x, 24); st[S_POND + 9] = 0.12; } /* (a city's ponds: silty olive water over a mud bed, no surf) */
    if (!W) return; if (W->seaVer) { st[S_OUTER] = W->x; st[S_OUTER + 1] = W->z; st[S_OUTER + 2] = W->span; } if (W->maskVer) { st[S_FAR] = W->i; st[S_FAR + 1] = W->j; st[S_FAR + 2] = W->M; } st[S_FAR + 3] = W->T;
    if (W->seaVer && W->seaVer != seaVer) { came(OUTER, W->side, R16F); texels(pic[OUTER], W->side, W->side, W->sea, (u32)(W->side * W->side * 2)); seaVer = W->seaVer; }
    if (W->maskVer && W->maskVer != maskVer) { came(MASK, W->M, R8); texels(pic[MASK], W->M, W->M, W->mask, (u32)(W->M * W->M)); maskVer = W->maskVer; }
  }
  void came(int k, int side, int format) { if (!pic[k]) { pic[k] = texture(side, side, format); fresh |= 1 << k; } }
  static u32 how(int k) { return k == NRM ? MIPS | REPEAT : k == OUTER ? LINEAR : NEAREST; }
  // the plane: 300 km, cells of 200 m out to 1.2 km, then each a third longer than the last: none longer than about a third of its distance from the camera
  // (which stays within 1 km of its middle), so the water's rise with the depth, worked out at the corners, holds between them
  u32 grid() {
    double c[64]; int k = 0; for (double x = 0; x <= 1200; x += 200) c[k++] = x; while (c[k - 1] < 150000) { c[k] = lo(150000, c[k - 1] * 1.35); k++; } const int N = 2 * k - 1;
    float* P = anew<float>(N * N * 3), *w = P; auto at = [&](int i) { return i < k ? -c[k - 1 - i] : c[i - k + 1]; }; for (int j = 0; j < N; j++) for (int i = 0; i < N; i++) { *w++ = (float)at(i); *w++ = (float)-at(j); *w++ = 0; }
    u16* I = anew<u16>((N - 1) * (N - 1) * 6); int m = 0; for (int j = 0; j < N - 1; j++) for (int i = 0; i < N - 1; i++) { const u16 a = (u16)(j * N + i), b = (u16)(a + N), c2 = b + 1, e = a + 1; I[m++] = a; I[m++] = b; I[m++] = e; I[m++] = b; I[m++] = c2; I[m++] = e; }
    const Buf B[1] = {{P, (u32)(N * N * 12)}}; return mesh(N * N, AT3, 1, B, 1, I, m, around(P, N * N, 0, 0.5));
  }
  // all of it but the layout's. lake: the lakes end to end (corners, indices, then where: in the World's place, the depths, the indices), whether they are a city's ponds
  void open(const WaterBed* B, const double* lake) {
    bed = B; st[S_FAR + 3] = 1; numbers(0); const int n = (int)B->cells + 1; came(FINE, n, R32F); texels(pic[FINE], n, n, B->depth, (u32)(n * n * 4)); pic[NRM] = texture(256, 256, RGBA8, levels(256)); texels(pic[NRM], 256, 256, B->waves, 256 * 256 * 4); mips(pic[NRM]); make();
    if (B->ni) give(SHORE, G_SHORE, B->shore, 0, B->nv, B->ix, B->ni); if (lake[0]) give(lake[5] ? POND : DEEP, G_LAKES, (const float*)(uptr)lake[2], (const float*)(uptr)lake[3], (int)lake[0], (const u32*)(uptr)lake[4], (int)lake[1]);
  }
  void give(int kind, int group, const float* P, const float* deep, int nv, const u32* ix, int ni) { u32* I = anew<u32>(ni); memcpy(I, ix, (u32)ni * 4); const int w = narrow(I, ni, nv); piece(kind, group, P, deep, nv, I, ni, w); }
  void leave() { hfree(has_.p); hfree(wets); hfree(pools); }
  void make() {
    none = texture(1, 1, R8); texels(none, 1, 1, azero<u8>(4), 1); noneF = texture(1, 1, R16F); texels(noneF, 1, 1, azero<u8>(4), 2); lay = texture(WIN_N, WIN_N, R8); texels(lay, WIN_N, WIN_N, azero<u8>(WIN_N * WIN_N), WIN_N * WIN_N);
    made = true; fresh = 0; seen = -1; side = WIN_N; plane = draw(grid(), wear(PLANE)); at[3] = __builtin_nanf("");
  }
  // an instance of a kind, made for the first piece that needs it
  u32 wear(int k) {
    if (mi[k]) return mi[k]; const bool reef = st[S_WAT + 1] > 0; static const int M[KINDS_][2] = {{mat::water_low, mat::water_low_reef}, {mat::water_low_shore, mat::water_low_shore_reef}, {mat::water_low_vdepth, mat::water_low_vdepth_reef}, {mat::water_low_vdepth, mat::water_low_vdepth_reef}};
    const u32 i = mi[k] = Kit::mi(M[k][reef]); for (int q = 0; q < PICS; q++) bind(i, q); tex(i, par::water_low::layCut, lay, NEAREST); put(i, par::water_low::exposure, 1);
    static const Ent E[] = {{par::water_low::fineGrid, 4, 4, ~0}, {par::water_low::outer, 4, 4, ~O_OUTER}, {par::water_low::farM, 4, 4, ~O_FAR}, {par::water_low::layWin, 4, 4, ~O_WIN}, {par::water_low::sunDir, 3, 3, ~O_COL}, {par::water_low::sunCol, 3, 3, ~19}, {par::water_low::skyZen, 3, 3, ~22}, {par::water_low::skyHor, 3, 3, ~25}, {par::water_low::deepCol, 3, 3, ~O_DEEP}, {par::water_low::shallowCol, 3, 3, ~31}, {par::water_low::sandCol, 3, 3, ~34}, {par::water_low::wat, 4, 4, ~O_WAT}, {par::water_low::uTime, 1, 1, AIR(sea)}, HAZE_OF(water_low)};
    L[k] = look(i, ENTS(E), OWN); return i;
  }
  void bind(u32 i, int k) { static const int P[PICS] = {par::water_low::fineTex, par::water_low::nrm, par::water_low::outerTex, par::water_low::farMask}; const u32 t = pic[k] ? pic[k] : k == OUTER ? noneF : none; if (t) tex(i, P[k], t, how(k)); }
  // a piece of water in world metres: its corners (deep: with the ground's depth under each; two: and how much of the open sea's own is taken instead)
  u32 piece(int kind, int group, const float* P, const float* deep, int nv, const void* I, int ni, int w, int key = -1, u32 stamp = 0, bool two = false) {
    const u8 dn = two ? 8 : 4; const Attr V[2] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, (u8)(F32 | (two ? 1 : 0)), 0, 0, dn}}; const Buf B[2] = {{P, (u32)nv * 12}, {deep, (u32)nv * dn}}; const int k = deep ? 2 : 1;
    const u32 m = mesh(nv, V, k, B, k, I, ni, around(P, nv, 0, 0.5), w), d = draw(m, wear(kind)); has_.push({++ids, m, d, group, key, stamp}); seen = -1; return ids;
  }
  // the layout's pieces that came and went, in the frame they did: the sea is left out under a chunk at once, and its water a frame later was a hole till then. A chunk's own from where it lies;
  // a square's chunks' end to end
  void layout(const Chunks& C) {
    if (C.ver == layVer) return; layVer = C.ver; for (int i = has_.n - 1; i >= 0; i--) { const Piece q = has_.p[i]; if (q.key >= 0 && C.wet(q.key) != q.stamp) let(q.id); }
    for (int key = 0; key < C.waters(); key++) {
      const u32 stamp = C.wet(key); bool in = !stamp; for (int i = 0; i < has_.n && !in; i++) in = has_.p[i].key == key; if (in) continue;
      const u8* const* B; bool cliff; const int n = C.waterOf(key, B, cliff), to = cliff ? G_CLIFFS : G_LAYOUT; auto wide = [&](int b) { return inBlock<i32>(B[b], CB_INFO)[IN_WATER] != 0; };
      if (n == 1) { piece(DEEP, to, inBlock<float>(B[0], CB_WATER), inBlock<float>(B[0], CB_WATER + 1), countIn(B[0], CB_WATER + 1), inBlock<u8>(B[0], CB_WATER + 2), countIn(B[0], CB_WATER + 2), wide(0) ? 4 : 2, key, stamp); continue; }
      int nv = 0, ni = 0; for (int b = 0; b < n; b++) { nv += countIn(B[b], CB_WATER + 1); ni += countIn(B[b], CB_WATER + 2); } float *P = anew<float>(nv * 3), *D = anew<float>(nv); u32* I = anew<u32>(ni); int v = 0, i = 0;
      for (int b = 0; b < n; b++) { const int kv = countIn(B[b], CB_WATER + 1), ki = countIn(B[b], CB_WATER + 2); const void* t = inBlock<u8>(B[b], CB_WATER + 2); memcpy(P + v * 3, inBlock<float>(B[b], CB_WATER), kv * 12); memcpy(D + v, inBlock<float>(B[b], CB_WATER + 1), kv * 4); const bool w = wide(b); for (int q = 0; q < ki; q++) I[i + q] = (w ? ((const u32*)t)[q] : ((const u16*)t)[q]) + (u32)v; v += kv; i += ki; }
      const int w = narrow(I, ni, nv); piece(DEEP, to, P, D, nv, I, ni, w, key, stamp);
    }
  }
  void let(u32 id) { for (int i = 0; i < has_.n; i++) if (has_.p[i].id == id) { drop(DRAW, has_.p[i].d); drop(MESH, has_.p[i].mesh); has_.cut(i); return; } }
  // the water over a square's ground that goes on under it (squares.h BED): what of the ground lies below the water, cut along its line through the very triangles it is drawn with, each
  // corner knowing its depth (as src/layout/draw.js water has it), and, within SEAM m of a place with no square, or a city's, whose water has no bed, how much the open sea's own depth counts: far out that is read from a coarser
  // picture, and its colour would jump at the border
  static constexpr double SEAM = 150;
  void over(const squares::Head& h, const squares::Tris& L, double wl, Vec<float>& P, Vec<float>& D, Vec<u32>& I) {
    namespace Q_ = squares; const u8* b = (const u8*)&h; const Q_::V* v = (const Q_::V*)(b + h.pos); const int t0 = L.from + L.part[Q_::P_SOFT], t1 = L.from + L.part[Q_::P_SOFT + 1]; const double x0 = h.a * Q_::SIDE_M, z0 = h.c * Q_::SIDE_M;
    i32* to = anew<i32>(h.nv); memset(to, 0xff, h.nv * 4); int no = 0, none[8][2]; for (int j = -1; j < 2; j++) for (int i = -1; i < 2; i++) { const Q_::Slot* s = i || j ? Q_::slot(h.a + i, h.c + j) : 0; if ((i || j) && (!s || !s->is || !(s->is & 16))) { none[no][0] = i * Q_::SIDE_CM; none[no++][1] = j * Q_::SIDE_CM; } }
    auto sea = [&](double x, double z) { double d = 1e18; for (int k = 0; k < no; k++) { const double p = hi(0, hi(none[k][0] - x, x - none[k][0] - Q_::SIDE_CM)), q = hi(0, hi(none[k][1] - z, z - none[k][1] - Q_::SIDE_CM)); d = lo(d, p * p + q * q); } return hi(0, 1 - __builtin_sqrt(d) * .01 / SEAM); }; auto y = [&](u32 i) { return h.cm(v[i].y) * .01; }; auto add = [&](double x, double z, double d) { float* p = P.add(3); p[0] = (float)(x0 + x * .01); p[1] = (float)wl; p[2] = (float)(z0 + z * .01); D.push((float)d); D.push((float)sea(x, z)); return (u32)(D.n / 2 - 1); };
    for (int t = t0; t < t1; t++) {
      u32 c[3], poly[4]; int n = 0; for (int e = 0; e < 3; e++) c[e] = h.wide ? ((const u32*)(b + h.ix))[t * 3 + e] : ((const u16*)(b + h.ix))[t * 3 + e]; if (y(c[0]) >= wl && y(c[1]) >= wl && y(c[2]) >= wl) continue;
      for (int e = 0; e < 3; e++) { const u32 i = c[e], j = c[(e + 1) % 3]; const double yi = y(i), yj = y(j); if (yi < wl) { if (to[i] < 0) to[i] = (i32)add(v[i].x, v[i].z, wl - yi); poly[n++] = (u32)to[i]; } if ((yi < wl) != (yj < wl)) { const double f = (yi - wl) / (yi - yj); poly[n++] = add(v[i].x + ((double)v[j].x - v[i].x) * f, v[i].z + ((double)v[j].z - v[i].z) * f, 0); } }
      for (int k = 1; k + 1 < n; k++) { I.push(poly[0]); I.push(poly[k]); I.push(poly[k + 1]); }
    }
  }
  // the water of the new ground's squares that are drawn (squares.h P_SEA): a piece for each JOIN x JOIN of them, laid again in the frame one of them comes, goes, or turns near or far (a square's is a few dozen
  // triangles). Its bed isn't known: as deep as the open sea's (water_low.mat), but 5 m at the least, enough for no surf. wets: which make of which block each square's is from, 0 none
  static constexpr int JOIN = 4;
  void squares_() {
    namespace Q_ = squares; const Q_::Map& Q = MAP; const int m = Q.na * Q.nc, pa = (Q.na + JOIN - 1) / JOIN, pc = (Q.nc + JOIN - 1) / JOIN;
    if (of != Q.s || nwet != m) { for (int k = 0; k < npool; k++) if (pools[k].id) let(pools[k].id); hfree(wets); hfree(pools); npool = pa * pc; wets = (u32*)halloc(m * 4 + 8); memset(wets, 0, m * 4); pools = (Pool*)halloc(npool * sizeof(Pool) + 8); memset((void*)pools, 0, npool * sizeof(Pool)); of = Q.s; nwet = m; }
    bool any = false; for (int k = 0; k < m; k++) { const Q_::Drawn D = Q_::drawn(Q.s[k]); const Q_::Head* h = D.h; const Q_::Tris L = h ? Q_::trisOf(*h, D.far) : Q_::Tris(); const u32 uid = h && (L.part[Q_::P_SEA] < L.part[Q_::P_SEA + 1] || (h->bed && h->lo < A->w->s.water * 100)) ? h->uid * 2 + (D.far && !h->far) : 0; if (wets[k] != uid) { wets[k] = uid; pools[k / Q.na / JOIN * pa + k % Q.na / JOIN].due = 1; any = true; } }
    if (any) for (int p = 0; p < npool; p++) if (pools[p].due) { pools[p].due = 0; if (pools[p].id) let(pools[p].id); pools[p].id = pool(p % pa * JOIN, p / pa * JOIN); }
  }
  // the water of the squares from (i0, j0) of the index's table on, as one piece; 0: there is none
  u32 pool(int i0, int j0) {
    namespace Q_ = squares; const Q_::Map& Q = MAP; bool two = false; for (int j = j0; j < j0 + JOIN && j < Q.nc; j++) for (int i = i0; i < i0 + JOIN && i < Q.na; i++) two |= wets[j * Q.na + i] && Q.s[j * Q.na + i].is & 16; /* (a city's in it: of the open sea's own depth, 0 of the other's) */ Vec<float> P, D; Vec<u32> I; for (int j = j0; j < j0 + JOIN && j < Q.nc; j++) for (int i = i0; i < i0 + JOIN && i < Q.na; i++) {
      if (!wets[j * Q.na + i]) continue; const Q_::Drawn D_ = Q_::drawn(Q.s[j * Q.na + i]); const Q_::Head* h = D_.h; const Q_::Tris L = Q_::trisOf(*h, D_.far); if (h->bed) { over(*h, L, A->w->s.water, P, D, I); continue; }
      const int t0 = (L.from + L.part[Q_::P_SEA]) * 3, ni = (L.from + L.part[Q_::P_SEA + 1]) * 3 - t0; const u8* b = (const u8*)h; const Q_::V* v = (const Q_::V*)(b + h->pos); u32* to = anew<u32>(h->nv); memset(to, 0xff, h->nv * 4);
      for (int q = 0; q < ni; q++) { const u32 c = h->wide ? ((const u32*)(b + h->ix))[t0 + q] : ((const u16*)(b + h->ix))[t0 + q]; if (to[c] == ~0u) { to[c] = (u32)(P.n / 3); float* p = P.add(3); p[0] = (float)(h->a * Q_::SIDE_M + v[c].x * .01); p[1] = (float)(h->cm(v[c].y) * .01); p[2] = (float)(h->c * Q_::SIDE_M + v[c].z * .01); D.push(1005); if (two) D.push(0); } I.push(to[c]); }
    }
    if (!I.n) return 0; const int nv = P.n / 3, w = narrow(I.p, I.n, nv); return piece(DEEP, G_SQUARES, P.p, D.p, nv, I.p, I.n, w, -1, 0, two);
  }
  // groups: which are shown, a bit each; C: the layout's chunks (null: none, or it has gone: what is drawn of it stays); W: the outer tiles' water
  void frame(int groups, const Chunks* C, const FarWater* W) {
    numbers(W);
    const Stream* K = C ? C->s : 0; if (C) layout(*C);
    if (fresh) { for (int k = 0; k < PICS; k++) if (fresh >> k & 1) for (const u32 i : mi) if (i) bind(i, k); fresh = 0; }
    squares_(); if (groups != seen) { seen = groups; show(plane, groups >> G_PLANE & 1); for (int i = 0; i < has_.n; i++) show(has_.p[i].d, groups >> has_.p[i].group & 1); }
    const bool sq = K && K->squared(); const u32* bits = !K ? 0 : sq ? K->fine : K->bits; const int n = sq ? FINE_N : WIN_N, nu = sq ? FINE_U : WIN_U;
    if (K && n != side) { const u32 was = lay; side = n; lay = texture(n, n, R8); for (const u32 i : mi) if (i) tex(i, par::water_low::layCut, lay, NEAREST); drop(TEX, was); memset(cut, 0xa5, sizeof cut); }
    if (K && differ(bits, cut, nu)) { memcpy(cut, bits, nu * 4); u8* b = anew<u8>(n * n); for (int k = 0; k < n * n; k++) b[k] = cut[k >> 5] >> (k & 31) & 1 ? 255 : 0; texels(lay, n, n, b, n * n); } // (the chunks the layout draws: the sea is left out of them)
    if (groups) {
      const WeatherNums& s_ = A->w->s; { float q[4] = {(float)s_.seaX, (float)s_.water, (float)s_.seaZ, (float)s_.seaScale}; if (differ(q, at, 4)) { memcpy(at, q, 16); const float s = q[3], m[16] = {s, 0, 0, 0, 0, 0, -s, 0, 0, 1, 0, 0, q[0], q[1], q[2], 1}; place(plane, m); } } // (it stands in x, y and lies down by this)
      float o[OWN] = {}; put(o, st, 4); put(o + O_OUTER, st + S_OUTER, 3); put(o + O_FAR, st + S_FAR, 4); put(o + O_COL, &s_.lightDir.x, 3); put(o + 19, &s_.seaSun.x, 3); put(o + 22, &s_.seaZen.x, 3); put(o + 25, &s_.seaHor.x, 3); put(o + O_DEEP, st + S_DEEP, 9); o[O_WAT] = (float)s_.seaAmb; o[O_WAT + 1] = (float)s_.seaRough; put(o + O_WAT + 2, st + S_WAT, 2);
      o[O_WIN + 2] = 1; if (K) { const double S = sq ? FINE_M : K->S; o[O_WIN] = (float)((sq ? K->fx : K->wx) * S); o[O_WIN + 1] = (float)((sq ? K->fz : K->wz) * S); o[O_WIN + 2] = (float)S; o[O_WIN + 3] = (float)n; }
      for (int k = 0; k < KINDS_; k++) if (mi[k]) { memcpy(L[k]->own, o, sizeof o); if (k == POND) { put(L[k]->own + O_DEEP, st + S_POND, 9); put(L[k]->own + O_WAT + 2, st + S_POND + 9, 1); } send(L[k]); }
    }
  }
};

// ---- the streams: ribbons on the ground, one mesh, the rivers first. st: how many corners of it to draw, the picture's height
struct Ribbons : Aloft {
  u32 mi, d; Look* L; i32 most;
  void make(const Spilt& s, const V3& water, const V3& bank) {
    const float *P = s.pos, *S = s.st, *D = s.more; const int nv = s.nv, ni = s.ni; u32* I = anew<u32>(ni); memcpy(I, s.ix, (u32)ni * 4);
    static const Attr V[3] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, F32 | 3, 0, 0, 16}, {CUSTOM0 + 1, 2, F32 | 1, 0, 0, 8}}; const Buf B[3] = {{P, (u32)nv * 12}, {S, (u32)nv * 16}, {D, (u32)nv * 8}};
    mi = Kit::mi(mat::stream_low); put(mi, par::stream_low::exposure, 1); { const float w[3] = {(float)water.x, (float)water.y, (float)water.z}, b[3] = {(float)bank.x, (float)bank.y, (float)bank.z}; put3(mi, par::stream_low::uWater, w); put3(mi, par::stream_low::uBank, b); } static const Ent E[] = {{par::stream_low::st, 4, 4, ~0}, HAZE_OF(stream_low)}; L = look(mi, ENTS(E), 4);
    const int wide = narrow(I, ni, nv); How w; w.cull = false; d = draw(mesh(nv, V, 3, B, 3, I, ni, around(P, nv, 100, 1), wide), mi, w); most = -1; made = true;
  }
  void frame(bool on) {
    begin(); const int k = (int)st[0]; on = on && k > 0;
    if (on) { if (k != most) range(d, 0, (u32)(most = k)); float* o = L->own; o[0] = (float)(2 / A->in.P[5] / st[1] * 1.1); o[1] = (float)litBy(A->in); o[2] = A->o.sea[0]; send(L); } // (o[0]: a pixel's size a metre off: the least width)
    show(d, on); end();
  }
};
// ---- the waterfalls: a strip a fall down its wall, and three puffs of mist at its foot
struct Falls : Aloft {
  u32 mi[2], d[2]; Look* L[2];
  void make(const Spilt& f) {
    const float *P = f.pos, *W = f.st, *mist = f.more; const int nv = f.nv, ni = f.ni, nm = f.nMore / 4; u32* I = anew<u32>(ni); memcpy(I, f.ix, (u32)ni * 4);
    static const Attr V[2] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, F32 | 3, 0, 0, 16}}; const Buf B[2] = {{P, (u32)nv * 12}, {W, (u32)nv * 16}}; const int wide = narrow(I, ni, nv);
    static const float Q[12] = {-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0}; static const u16 QI[6] = {0, 1, 2, 0, 2, 3}; const Buf QB[1] = {{Q, sizeof Q}}; const u32 m[2] = {mesh(nv, V, 2, B, 2, I, ni, around(P, nv, 100, 1), wide), mesh(4, AT3, 1, QB, 1, QI, 6, {{0, 0, 0}, {1, 1, 1}})};
    static const int M[2] = {mat::fall_low, mat::fall_low_mist}; static const Ent E[] = {{par::fall_low::color, 3, 3, ~0}, {par::fall_low::uTime, 1, 1, AIR(sea)}, HAZE_OF(fall_low)};
    for (int k = 0; k < 2; k++) { mi[k] = Kit::mi(M[k]); put(mi[k], par::fall_low::exposure, 1); L[k] = look(mi[k], ENTS(E), 3); How w; w.cull = false; d[k] = draw(m[k], mi[k], w); rank(d[k], SEE_THROUGH, 4 + k * 2); }
    const u32 dry = texture(1, 1, RGBA32F); texels(dry, 1, 1, azero<float>(4), 16); tex(mi[0], par::fall_low::sgInstances, dry, LINEAR); // (the ribbon's program declares the mist's table)
    const u32 s = set(d[1], nm, 1, par::fall_low::sgInstances, nm, {{0, 0, 0}, {1, 1, 1}}); records(s, 0, nm, 1, mist); made = true;
  }
  void frame(bool on) { begin(); if (on) { const double k = litBy(A->in); for (Look* l : L) { l->own[0] = (float)(0.88 * k); l->own[1] = (float)(0.92 * k); l->own[2] = (float)(0.96 * k); send(l); } } for (const u32 i : d) show(i, on); end(); }
};
}
