// The new ground's squares drawn (squares.h, squareStream.h; the page's side: src/gfx/layers/squares.js): each square that is shown is one mesh,
// its corners the numbers it is stood on by, in one draw whatever is in it (squares_low.mat: what a kind looks like is a column of a texture made
// from KINDS here); a near one its kerbs' and lines' strips over it. A near one's mesh has the far triangles too, after its own, over the same points: once it is up, near or far is which
// stretch of it is shown, and nothing is sent; before that it is drawn from its far block. Where shadows are cast, what is built is a draw of its own, which casts.
// Its water is drawn with the sea (waters.h). Where the squares end, the old ground starts at a height of its own: a bank between the two, from under the
// lower to the higher (rim), so there is no gap to see through.
#pragma once
#include "pen.h"
#include "squares.h"
namespace game {
struct Sheets : Kit {
  // what the page fills in each frame (src/gfx/layers/squares.js, in this order): the photograph's numbers, the near picture's place and the far
  // one's, the land cover's, the light; then the pictures and how each is read
  struct Feed { float sun[4], sat[4], cliff[4], wb[4], hiR[4], rock[9][4], farR[4], cover[4], fade[4], light[4]; u32 hi[2], far[2], land[2], grain[2], pave[2], gravel[2], slabs[2], shade[2]; float bands[10][4], hills[4]; }; // (bands: the rock's, by height; shade, hills: the hills' shadow, where it lies and how much of it is drawn. light: the lamps', 1 a place that is no city, 1 a desert, 1 the islands)
  struct One { u32 uid, mesh, strips, d, cast, ds, bank, db, rimmed, far, df; }; // (uid: the square's that is drawn, 0 none; rimmed: its bank is made, or it has none; far: it has the far picture; df: a near one's far triangles)
  struct Rim { i32 x, z; float h, old; i32 side; float out; }; // (cm in the square; the new ground's height and the old's there, m, and the old's OUT further out)
  static constexpr double OUT = 4;
  enum { NEAR_PIC, FAR_PIC, STRIP, NMI };
  Feed now, was; One* at; squares::Slot* of; i32 n, ver, first, drawn, tris; u32 kinds, mis[NMI], blank, rock; bool paved; Row<Rim> rims; i32 rimOf;

  // a place that is no city: its surfaces as its baked roads had them (streets, scene.h): the colour, and how much of which grain (+ 2 the gravel's, + 4 the slabs', + 6 slabs laid one by one)
  struct Land { u8 kind; float rgb[3], grain; };
  static void landed(float* t, bool desert, bool coral) {
    using namespace squares; const Land L[] = {{ROAD, {.1022f, .1022f, .1070f}, 1}, {DECK, {.1022f, .1022f, .1070f}, 1}, {WALK, {.277f, .245f, .221f}, 7}, {KERB, {.38f, .37f, .36f}, 0}, {WHITE, {.838f, .838f, .838f}, 0}, {YELLOW, {.775f, .604f, .119f}, 0}, {PAVERS, {.392f, .323f, .246f}, 5}, {BALLAST, {.0762f, .0612f, .0482f}, 3},
      desert ? Land{SAND, {.332f, .231f, .138f}, 3} : coral ? Land{SAND, {.578f, .456f, .271f}, 3} : Land{SAND, {.352f, .305f, .231f}, 3}, {GRAVEL, {.280f, .245f, .165f}, 3}};
    for (const Land& l : L) { memcpy(t + l.kind * 4, l.rgb, 12); t[(NLOOK + l.kind) * 4] = l.grain; }
  }
  void rocks() { if (!rock) rock = texture(24, 3, RGBA32F); float* t = azero<float>(24 * 3 * 4); memcpy(t + 24 * 2 * 4, now.bands, sizeof now.bands); texels(rock, 24, 3, t, 24 * 48); } // (ground_real.glsl gTables: its third row)
  void look(u32 m, bool strip, bool far) {
    namespace P = par::squares_low; const Feed& f = now; const u32* pic = far ? f.far : f.hi;
    put3(m, P::satSun, f.sun); put4(m, P::sat, f.sat); put4(m, P::satCliff, f.cliff); put4(m, P::satWB, f.wb); put4(m, P::satHiR, far ? f.farR : f.hiR); for (int k = 0; k < 9; k++) put4(m, P::rockK + k, f.rock[k]);
    put4(m, P::far, f.fade); put(m, P::lamp, f.light[0]); put3(m, P::coverR, f.cover); tex(m, P::tDet, f.grain[0], f.grain[1]); tex(m, P::satHi, pic[0], pic[1]); tex(m, P::coverTex, f.land[0], f.land[1]); if (strip) return; if (f.light[1]) { tex(m, P::tGravel, f.gravel[0], f.gravel[1]); tex(m, P::tSlab, f.slabs[0], f.slabs[1]); tex(m, P::gTables, rock, NEAREST); put4(m, P::sTile, f.hills); tex(m, P::shadowTex, f.shade[0], f.shade[1]); } else if (paved) tex(m, P::paveA, f.pave[0], f.pave[1]);
  }
  void start() {
    using namespace squares; first = 1; paved = now.pave[0] != 0; kinds = texture(NLOOK, 2, RGBA32F); float* t = anew<float>(NLOOK * 8);
    for (int k = 0; k < NLOOK; k++) { const squares::Kind& q = squares::KINDS[k == LOT ? GROUND : k]; float *a = t + k * 4, *b = a + NLOOK * 4; a[0] = q.rgb[0]; a[1] = q.rgb[1]; a[2] = q.rgb[2]; a[3] = q.rough; b[0] = q.grain; b[1] = k == LOT ? 2 : q.flags & SOFT ? 1 : q.flags & LAID ? 3 : 0; b[2] = q.glow; b[3] = q.under; } if (now.light[1]) landed(t, now.light[2] != 0, now.light[3] != 0); texels(kinds, NLOOK, 2, t, NLOOK * 32);
    for (int k = 0; k < NMI; k++) { mis[k] = mi(k == STRIP ? mat::squares_strip : now.light[1] ? mat::squares_land : paved ? mat::squares_pave : mat::squares_low); tex(mis[k], par::squares_low::kinds, kinds, NEAREST); } offset(mis[STRIP], -1, -4);
  }
  void clear(One& o, bool all = true) { drop(DRAW, o.df); drop(DRAW, o.ds); drop(DRAW, o.cast); drop(DRAW, o.d); drop(MESH, o.strips); drop(MESH, o.mesh); if (all) { drop(DRAW, o.db); drop(MESH, o.bank); o = {}; } else { const One w = o; o = {}; o.bank = w.bank; o.db = w.db; o.rimmed = w.rimmed; } }
  void make(One& o, const squares::Head& h) {
    using namespace squares; const u8* b = (const u8*)&h; o.uid = h.uid; const u32 all = (u32)h.part[P_SEA] * 3, flat = (u32)h.part[P_BUILT] * 3, too = h.far ? 0 : (u32)h.fpart[P_SEA] * 3; if (!all && !too) return;
    const Attr A[2] = {{POSITION, 0, (u8)(U16 | (h.way ? 3 : 2)), 0, 0, 8}, {CUSTOM0, 1, I8 | 3, 0, 0, 4}}; const V* at_ = (const V*)(b + h.pos); if (h.way) { V* w = anew<V>(h.nv); memcpy(w, at_, h.nv * 8); for (int i = 0; i < h.nv; i++) w[i].k = ((const u16*)(b + h.way))[i]; at_ = w; } const Buf B[2] = {{at_, (u32)h.nv * 8 - (h.way ? 0 : 2)}, {b + h.nrm, (u32)h.nv * 4}}; // (the shader's fourth number: squares.h Ways)
    const float up = .01f * h.up, y0 = (float)((h.lo - h.y0) / h.up), y1 = (float)((h.hi - h.y0) / h.up), half = SIDE_CM / 2.f; const Box box = {{half, (y0 + y1) / 2, half}, {half, (y1 - y0) / 2 + 1, half}};
    const float M[16] = {.01f, 0, 0, 0, 0, up, 0, 0, 0, 0, .01f, 0, (float)(h.a * SIDE_M), h.y0 / 100.f, (float)(h.c * SIDE_M), 1};
    o.mesh = mesh((int)h.nv, A, 2, B, 2, b + h.ix, (int)(too ? (u32)(h.nt + h.nf) * 3 : all), box, h.wide ? 4 : 2); const double cx = (h.a + .5) * SIDE_M, cz = (h.c + .5) * SIDE_M; const Feed& f = now; const float u = (float)(cx - f.hiR[0]) * f.hiR[2], v = (float)(cz - f.hiR[1]) * f.hiR[2]; o.far = !(u > .008f && v > .008f && u < .992f && v < .992f); const u32 m = mis[o.far ? FAR_PIC : NEAR_PIC];
    How w; w.at = M; if (too) { w.from = (u32)h.nt * 3; w.count = too; o.df = draw(o.mesh, m, w); w.from = 0; } if (!all) return; const bool two = casts && !h.far && all > flat && flat; w.count = two ? flat : all; if (casts && !h.far && !flat) w.cast = true; o.d = draw(o.mesh, m, w); if (two) { w.from = flat; w.count = all - flat; w.cast = true; o.cast = draw(o.mesh, m, w); }
    if (h.sni) { static const Attr S[2] = {{POSITION, 0, F32 | 2, 0, 0, 16}, {CUSTOM0, 0, I8 | 3, 0, 12, 16}}; const Buf Q = {b + h.spos, (u32)h.snv * (u32)sizeof(SV)}; o.strips = mesh((int)h.snv, S, 2, &Q, 1, b + h.six, (int)h.sni, box, h.swide ? 4 : 2); How s; s.at = M; o.ds = draw(o.strips, mis[STRIP], s);
      const float wb[6] = {(float)(h.a * SIDE_M), h.lo / 100.f, (float)(h.c * SIDE_M), (float)((h.a + 1) * SIDE_M), h.hi / 100.f, (float)((h.c + 1) * SIDE_M)}; within(o.ds, wb, f.fade[2] + 1 / f.fade[3]); }
  }
  // the next square drawn whose outer edges have no bank yet: points along them, 10 m apart or less, for the page to put the old ground's height to.
  // How many (at rims); 0: none
  int rim() {
    using namespace squares; const Map& Q = MAP; if (of != Q.s || !live()) return 0;
    for (int k = 0; k < n; k++) {
      One& o = at[k]; if ((!o.d && !o.df) || o.rimmed) continue; o.rimmed = 1; const Slot& s = Q.s[k]; const squares::Head* h = s.n ? s.n : s.f; if (!h) continue; const u8* b = (const u8*)h; const V* v = (const V*)(b + h->pos); rims.n = 0; rimOf = k; areset();
      for (int e = 0; e < 4; e++) {
        const Slot* by = slot(h->a + (e == 1) - (e == 0), h->c + (e == 3) - (e == 2)); if (by && by->is) continue; u8* got = azero<u8>(h->nv); struct P { i32 t, y; }; P* p = anew<P>(h->nv); int m = 0;
        for (int t = 0; t < h->part[P_SEA + 1]; t++) { if (t >= h->part[P_BUILT] && t < h->part[P_SEA]) continue; for (int q = 0; q < 3; q++) { const u32 i = h->wide ? ((const u32*)(b + h->ix))[t * 3 + q] : ((const u16*)(b + h->ix))[t * 3 + q]; const V& c = v[i]; if (got[i] || (e < 2 ? c.x : c.z) != (e & 1 ? SIDE_CM : 0)) continue; got[i] = 1; const P w = {e < 2 ? c.z : c.x, (i32)h->cm(c.y)}; int j = m++; for (; j && p[j - 1].t > w.t; j--) p[j] = p[j - 1]; p[j] = w; } }
        for (int i = 0; i < m; i++) { const P& A = p[i]; const bool end = i == m - 1; const P& B = p[end ? i : i + 1]; const int cut = end ? 1 : (B.t - A.t + 999) / 1000; for (int q = 0; q < cut; q++) { const double f = (double)q / cut; const i32 t = A.t + (i32)jround((B.t - A.t) * f), w = e & 1 ? SIDE_CM : 0; rims.push({e < 2 ? w : t, e < 2 ? t : w, (float)((A.y + (B.y - A.y) * f) * .01), 0, e, 1e9f}); } }
      }
      if (rims.n) return rims.n;
    }
    return 0;
  }
  // the bank, of what the page has answered
  void bank() {
    using namespace squares; if (!rims.n || rimOf >= n) return; One& o = at[rimOf]; const i32 a = MAP.a0 + rimOf % MAP.na, c = MAP.c0 + rimOf / MAP.na; const int m = rims.n, R = MAP.s[rimOf].is & 16 ? 3 : 2; float lo_ = 1e9f, hi_ = -1e9f; for (int i = 0; i < m; i++) { Rim& r = rims.p[i]; if (!(r.old > r.h - 60 && r.old < r.h + 60)) r.old = r.h; if (R < 3 || !(r.out > r.old - 60 && r.out < r.old + 60)) r.out = r.old; lo_ = (float)lo(lo_, lo(lo(r.old, r.h), r.out) - 3); hi_ = (float)hi(hi_, hi(hi(r.old, r.h), r.out)); }
    // a place that is no city has flat meadows across such a border: from its top the bank goes on under the terrain, OUT wide, so that a pixel right on the border which neither covers (the terrain is cut out pixel by pixel) shows the ground's colour and not the sky's
    V* v = anew<V>(m * R); i8* nn = anew<i8>(m * R * 4); u16* I = anew<u16>(m * (R - 1) * 12); int ni = 0; const int in = R > 2 ? (int)(OUT * 100) : 0; const double tall = hi_ - lo_ > 650 ? 25 : 100; /* (in: room for what lies outside the square; tall: steps a metre) */ const auto T = [&](u16 p, u16 q) { const u16 t[12] = {p, q, (u16)(p + R), q, (u16)(q + R), (u16)(p + R), p, (u16)(p + R), q, q, (u16)(p + R), (u16)(q + R)}; for (const u16 k : t) I[ni++] = k; }; // (seen from both sides)
    for (int i = 0; i < m; i++) { const Rim& r = rims.p[i]; for (int q = 0; q < R; q++) { const double y = q == 2 ? r.out - .03 : q ? hi(r.old, r.h) : lo(r.old, r.h) - 3; const int go = q == 2 ? in : 0; v[i * R + q] = {(u16)(r.x + in + (r.side == 0 ? -go : r.side == 1 ? go : 0)), (u16)jround((y - lo_) * tall), (u16)(r.z + in + (r.side == 2 ? -go : r.side == 3 ? go : 0)), 0}; i8* d = nn + (i * R + q) * 4; d[0] = d[2] = 0; d[1] = 127; d[3] = GROUND; }
      if (i + 1 < m && rims.p[i + 1].side == r.side) { T((u16)(i * R), (u16)(i * R + 1)); if (R > 2) T((u16)(i * R + 1), (u16)(i * R + 2)); } }
    rims.n = 0; if (!ni) return; static const Attr A[2] = {{POSITION, 0, U16 | 2, 0, 0, 8}, {CUSTOM0, 1, I8 | 3, 0, 0, 4}}; const Buf B[2] = {{v, (u32)(m * R) * 8 - 2}, {nn, (u32)(m * R) * 4}}; const float half = SIDE_CM / 2.f, up = (float)((hi_ - lo_) * tall / 2); const Box box = {{half + in, up, half + in}, {half + in, up + 1, half + in}};
    const float M[16] = {.01f, 0, 0, 0, 0, (float)(1 / tall), 0, 0, 0, 0, .01f, 0, (float)(a * SIDE_M - in * .01), lo_, (float)(c * SIDE_M - in * .01), 1}; How w; w.at = M; o.bank = mesh(m * R, A, 2, B, 2, I, ni, box, 2); o.db = draw(o.bank, mis[o.far ? FAR_PIC : NEAR_PIC], w);
  }
  void frame(bool on) {
    const squares::Map& Q = MAP; const int m = Q.na * Q.nc; const bool lost = !live(); begin(); if (lost) { memset((void*)at, 0, n * sizeof(One)); kinds = rock = 0; }
    if (of != Q.s || n != m) { if (!lost) for (int k = 0; k < n; k++) clear(at[k]); hfree(at); at = (One*)halloc(m * sizeof(One) + 16); memset((void*)at, 0, m * sizeof(One)); of = Q.s; n = m; }
    if (now.hi[0] && now.far[0] && now.land[0] && now.grain[0] && now.gravel[0] && now.slabs[0] && now.shade[0]) {
      if (!kinds) start(); if (first || differ((const float*)&now, (const float*)&was, sizeof now / 4)) { if (now.light[1]) rocks(); for (int k = 0; k < NMI; k++) look(mis[k], k == STRIP, k == FAR_PIC); was = now; first = 0; }
      drawn = tris = 0; for (int k = 0; k < n; k++) {
        const squares::Slot& s = Q.s[k]; One& o = at[k]; const squares::Drawn D = s.shown == 1 && s.n && o.uid == s.n->uid ? squares::Drawn{s.n, true} : squares::drawn(s); const squares::Head* h = D.h; if (o.uid != (h ? h->uid : 0)) { if (o.uid) clear(o, !h); if (h) make(o, *h); }
        if (rims.n && k == rimOf) bank();
        if (!o.d && !o.df) continue; const bool far = D.far && !h->far; auto put = [&](u32 d, bool now_) { if (d) { show(d, on && now_); drawn += now_; } }; put(o.d, !far); put(o.cast, !far); put(o.ds, !far); put(o.df, far); put(o.db, true); tris += squares::trisOf(*h, D.far).part[squares::P_SEA] + (far ? 0 : (int)h->sni / 3);
      }
    }
    end();
  }
};
EX(shNew) Sheets* shNew() { Sheets* S = (Sheets*)halloc(sizeof(Sheets)); memset((void*)S, 0, sizeof(Sheets)); return S; }
EX(shFeed) Sheets::Feed* shFeed(Sheets* S) { return &S->now; }
// a bank to be made: how many points (at shRimAt, { x, z cm, height, the old ground's to be filled in, side } each), of the square shRimOf in the index's table
EX(shRim) int shRim(Sheets* S) { return S->rim(); }
EX(shRimOf) int shRimOf(Sheets* S) { return S->rimOf; }
EX(shRimAt) Sheets::Rim* shRimAt(Sheets* S) { return S->rims.p; }
EX(shFrame) void shFrame(Sheets* S, int on) { S->frame(on); }
// what is drawn, for tools: draws, triangles
EX(shDrawn) int shDrawn(Sheets* S, int tris) { return tris ? S->tris : S->drawn; }
EX(shFree) void shFree(Sheets* S) { hfree(S->at); hfree(S->rims.p); S->free(); hfree(S); }
}
