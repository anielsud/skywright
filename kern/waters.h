// The water, drawn whole (kern/pen.h, as kern/skies.h's layers): the sea about the camera, the core's shores, the baked layout's water and the lakes
// (water_low.mat); the streams' ribbons (stream_low.mat); the waterfalls and their mist (fall_low.mat).
#pragma once
#include "skies.h"
#include "chunks.h"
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

// ---- the sea. An instance for each program and set of colours: the plane's (it leaves the core's partly wet cells out), the shore's (the core's, cut along the water
// line), the one whose corners know their depth (the layout's water, the lakes), and that again for a city's ponds. Pieces: what the page gave, and the layout's
// (chunks.h), each of a group that is shown or not. The light on it, the sky in it, the wind's ripples and where the plane is: the weather's (weather.h). st: the heights' grids, its own
// colours, how much foam and whether there's a reef, a pond's own colours and foam
struct Sea : Aloft {
  enum { PLANE, SHORE, DEEP, POND, KINDS_ }; enum { G_PLANE, G_SHORE, G_LAYOUT, G_CLIFFS, G_LAKES, G_SQUARES }; enum { FINE, NRM, OUTER, MASK, PICS };
  enum { S_FINE, S_OUTER = 4, S_FAR = 7, S_DEEP = 11, S_WAT = 20, S_POND = 22 }; enum { O_OUTER = 4, O_FAR = 8, O_WIN = 12, O_COL = 16, O_DEEP = 28, O_WAT = 37, OWN = 41 };
  struct Piece { u32 id, mesh, d; i32 group, key; u32 stamp; }; // (key: one of the layout's, chunks.h waters, and which time; -1 the page's)
  u32 pic[PICS], none, noneF, lay, mi[KINDS_], plane; Look* L[KINDS_]; Row<Piece> has_; struct Wet { u32 uid, id; }* wets; const squares::Slot* of; i32 nwet, fresh, seen, side; u32 layVer, ids, cut[FINE_U]; float at[4];
  static u32 how(int k) { return k == NRM ? MIPS | REPEAT : k == OUTER ? LINEAR : NEAREST; }
  // the plane: 300 km, cells of 200 m out to 1.2 km, then each a third longer than the last: none longer than about a third of its distance from the camera
  // (which stays within 1 km of its middle), so the water's rise with the depth, worked out at the corners, holds between them
  u32 grid() {
    double c[64]; int k = 0; for (double x = 0; x <= 1200; x += 200) c[k++] = x; while (c[k - 1] < 150000) { c[k] = lo(150000, c[k - 1] * 1.35); k++; } const int N = 2 * k - 1;
    float* P = anew<float>(N * N * 3), *w = P; auto at = [&](int i) { return i < k ? -c[k - 1 - i] : c[i - k + 1]; }; for (int j = 0; j < N; j++) for (int i = 0; i < N; i++) { *w++ = (float)at(i); *w++ = (float)-at(j); *w++ = 0; }
    u16* I = anew<u16>((N - 1) * (N - 1) * 6); int m = 0; for (int j = 0; j < N - 1; j++) for (int i = 0; i < N - 1; i++) { const u16 a = (u16)(j * N + i), b = (u16)(a + N), c2 = b + 1, e = a + 1; I[m++] = a; I[m++] = b; I[m++] = e; I[m++] = b; I[m++] = c2; I[m++] = e; }
    const Buf B[1] = {{P, (u32)(N * N * 12)}}; return mesh(N * N, AT3, 1, B, 1, I, m, around(P, N * N, 0, 0.5));
  }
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
  // a piece of water in world metres: its corners (deep: with the ground's depth under each)
  u32 piece(int kind, int group, const float* P, const float* deep, int nv, const void* I, int ni, int w, int key = -1, u32 stamp = 0) {
    static const Attr V[2] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, F32, 0, 0, 4}}; const Buf B[2] = {{P, (u32)nv * 12}, {deep, (u32)nv * 4}}; const int k = deep ? 2 : 1;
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
  // the water of the new ground's squares that are drawn (squares.h P_SEA): a piece a square. Its bed isn't known: as deep as the open sea's (water_low.mat), but 5 m at the least, enough for no surf
  void squares_() {
    namespace Q_ = squares; const Q_::Map& Q = MAP; const int m = Q.na * Q.nc; if (of != Q.s || nwet != m) { for (int k = 0; k < nwet; k++) let(wets[k].id); hfree(wets); wets = (Wet*)halloc(m * sizeof(Wet) + 8); memset((void*)wets, 0, m * sizeof(Wet)); of = Q.s; nwet = m; }
    for (int k = 0; k < m; k++) {
      const Q_::Drawn D_ = Q_::drawn(Q.s[k]); const Q_::Head* h = D_.h; const Q_::Tris L = h ? Q_::trisOf(*h, D_.far) : Q_::Tris(); const u32 uid = h && L.part[Q_::P_SEA] < L.part[Q_::P_SEA + 1] ? h->uid * 2 + (D_.far && !h->far) : 0; if (wets[k].uid == uid) continue; if (wets[k].id) let(wets[k].id); wets[k] = {uid, 0}; if (!uid) continue;
      const int t0 = (L.from + L.part[Q_::P_SEA]) * 3, ni = (L.from + L.part[Q_::P_SEA + 1]) * 3 - t0; const u8* b = (const u8*)h; const Q_::V* v = (const Q_::V*)(b + h->pos); u32 *to = anew<u32>(h->nv), *I = anew<u32>(ni); memset(to, 0xff, h->nv * 4); float *P = anew<float>(ni * 3), *D = anew<float>(ni); int nv = 0;
      for (int q = 0; q < ni; q++) { const u32 i = h->wide ? ((const u32*)(b + h->ix))[t0 + q] : ((const u16*)(b + h->ix))[t0 + q]; if (to[i] == ~0u) { to[i] = nv; float* p = P + nv * 3; p[0] = (float)(h->a * Q_::SIDE_M + v[i].x * .01); p[1] = (float)((v[i].y + h->y0) * .01); p[2] = (float)(h->c * Q_::SIDE_M + v[i].z * .01); D[nv++] = 1005; } I[q] = to[i]; }
      const int w = narrow(I, ni, nv); wets[k].id = piece(DEEP, G_SQUARES, P, D, nv, I, ni, w);
    }
  }
  // groups: which are shown, a bit each; C: the layout's chunks (null: none, or it has gone: what is drawn of it stays)
  void frame(int groups, const Chunks* C) {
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

// ---- the streams (made between penBegin and penTape, its arrays in the arena; the falls the same): ribbons on the ground, one mesh, the rivers first. st: how many corners of it to draw, the picture's height
struct Ribbons : Aloft {
  u32 mi, d; Look* L; i32 most; float water[3], bank[3];
  void make(const float* P, const float* S, const float* D, int nv, u32* I, int ni) {
    static const Attr V[3] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, F32 | 3, 0, 0, 16}, {CUSTOM0 + 1, 2, F32 | 1, 0, 0, 8}}; const Buf B[3] = {{P, (u32)nv * 12}, {S, (u32)nv * 16}, {D, (u32)nv * 8}};
    mi = Kit::mi(mat::stream_low); put(mi, par::stream_low::exposure, 1); put3(mi, par::stream_low::uWater, water); put3(mi, par::stream_low::uBank, bank); static const Ent E[] = {{par::stream_low::st, 4, 4, ~0}, HAZE_OF(stream_low)}; L = look(mi, ENTS(E), 4);
    const int wide = narrow(I, ni, nv); How w; w.cull = false; d = draw(mesh(nv, V, 3, B, 3, I, ni, around(P, nv, 100, 1), wide), mi, w); most = -1; made = true; end();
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
  void make(const float* P, const float* W, int nv, u32* I, int ni, const float* mist, int nm) {
    static const Attr V[2] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, F32 | 3, 0, 0, 16}}; const Buf B[2] = {{P, (u32)nv * 12}, {W, (u32)nv * 16}}; const int wide = narrow(I, ni, nv);
    static const float Q[12] = {-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0}; static const u16 QI[6] = {0, 1, 2, 0, 2, 3}; const Buf QB[1] = {{Q, sizeof Q}}; const u32 m[2] = {mesh(nv, V, 2, B, 2, I, ni, around(P, nv, 100, 1), wide), mesh(4, AT3, 1, QB, 1, QI, 6, {{0, 0, 0}, {1, 1, 1}})};
    static const int M[2] = {mat::fall_low, mat::fall_low_mist}; static const Ent E[] = {{par::fall_low::color, 3, 3, ~0}, {par::fall_low::uTime, 1, 1, AIR(sea)}, HAZE_OF(fall_low)};
    for (int k = 0; k < 2; k++) { mi[k] = Kit::mi(M[k]); put(mi[k], par::fall_low::exposure, 1); L[k] = look(mi[k], ENTS(E), 3); How w; w.cull = false; d[k] = draw(m[k], mi[k], w); rank(d[k], SEE_THROUGH, 4 + k * 2); }
    const u32 dry = texture(1, 1, RGBA32F); texels(dry, 1, 1, azero<float>(4), 16); tex(mi[0], par::fall_low::sgInstances, dry, LINEAR); // (the ribbon's program declares the mist's table)
    const u32 s = set(d[1], nm, 1, par::fall_low::sgInstances, nm, {{0, 0, 0}, {1, 1, 1}}); records(s, 0, nm, 1, mist); made = true; end();
  }
  void frame(bool on) { begin(); if (on) { const double k = litBy(A->in); for (Look* l : L) { l->own[0] = (float)(0.88 * k); l->own[1] = (float)(0.92 * k); l->own[2] = (float)(0.96 * k); send(l); } } for (const u32 i : d) show(i, on); end(); }
};

// ---- what the page calls. Pieces of the sea: between seaBegin and seaFrame, their numbers in the arena (aalloc)
EX(seaNew) Sea* seaNew(Air* A) { return aloft<Sea>(A); }
EX(seaFree) void seaFree(Sea* s) { hfree(s->has_.p); s->has_.p = 0; hfree(s->wets); s->wets = 0; s->nwet = 0; }
EX(seaPic) void seaPic(Sea* s, int k, u32 tex) { s->pic[k] = tex; s->fresh |= 1 << k; }
EX(seaBegin) void seaBegin(Sea* s) { s->begin(); if (!s->made) s->make(); }
EX(seaPiece) u32 seaPiece(Sea* s, int kind, int group, const float* P, const float* deep, int nv, u32* I, int ni) { const int w = narrow(I, ni, nv); return s->piece(kind, group, P, deep, nv, I, ni, w); }
EX(seaLet) void seaLet(Sea* s, u32 id) { s->let(id); }
EX(seaFrame) void seaFrame(Sea* s, int groups, const Chunks* C) { s->frame(groups, C); s->end(); }
EX(ribbonsNew) Ribbons* ribbonsNew(Air* A, double wr, double wg, double wb, double br, double bg, double bb) { Ribbons* r = aloft<Ribbons>(A); r->water[0] = (float)wr; r->water[1] = (float)wg; r->water[2] = (float)wb; r->bank[0] = (float)br; r->bank[1] = (float)bg; r->bank[2] = (float)bb; return r; }
EX(ribbonsMake) void ribbonsMake(Ribbons* r, const float* P, const float* S, const float* D, int nv, u32* I, int ni) { r->make(P, S, D, nv, I, ni); }
EX(ribbonsFrame) void ribbonsFrame(Ribbons* r, int on) { r->frame(on); }
EX(fallsNew) Falls* fallsNew(Air* A) { return aloft<Falls>(A); }
EX(fallsMake) void fallsMake(Falls* f, const float* P, const float* W, int nv, u32* I, int ni, const float* mist, int nm) { f->make(P, W, nv, I, ni, mist, nm); }
EX(fallsFrame) void fallsFrame(Falls* f, int on) { f->frame(on); }
}
