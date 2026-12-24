// The new ground's squares drawn (squares.h, squareStream.h; the page's side: src/gfx/layers/squares.js): each square that is shown is one mesh,
// its corners the numbers it is stood on by, in one draw whatever is in it (squares_low.mat: what a kind looks like is a column of a texture made
// from KINDS here); a near one its kerbs' and lines' strips over it. Where shadows are cast, what is built is a draw of its own, which casts.
// Its water is drawn with the sea (waters.h).
#pragma once
#include "pen.h"
#include "squares.h"
namespace game {
struct Sheets : Kit {
  // what the page fills in each frame (src/gfx/layers/squares.js, in this order): the photograph's numbers, the near picture's place and the far
  // one's, the land cover's, the light; then the pictures and how each is read
  struct Feed { float sun[4], sat[4], cliff[4], wb[4], hiR[4], rock[9][4], farR[4], cover[4], fade[4], light[4]; u32 hi[2], far[2], land[2], grain[2], pave[2]; };
  struct One { u32 uid, mesh, strips, d, cast, ds; }; // (uid: the square's that is drawn, 0 none)
  enum { NEAR_PIC, FAR_PIC, STRIP, NMI };
  Feed now, was; One* at; squares::Slot* of; i32 n, ver, first, drawn, tris; u32 kinds, mis[NMI], blank; bool paved;

  void look(u32 m, bool strip, bool far) {
    namespace P = par::squares_low; const Feed& f = now; const u32* pic = far ? f.far : f.hi;
    put3(m, P::satSun, f.sun); put4(m, P::sat, f.sat); put4(m, P::satCliff, f.cliff); put4(m, P::satWB, f.wb); put4(m, P::satHiR, far ? f.farR : f.hiR); for (int k = 0; k < 9; k++) put4(m, P::rockK + k, f.rock[k]);
    put4(m, P::far, f.fade); put(m, P::lamp, f.light[0]); put3(m, P::coverR, f.cover); tex(m, P::tDet, f.grain[0], f.grain[1]); tex(m, P::satHi, pic[0], pic[1]); tex(m, P::coverTex, f.land[0], f.land[1]); if (paved && !strip) tex(m, P::paveA, f.pave[0], f.pave[1]);
  }
  void start() {
    using namespace squares; first = 1; paved = now.pave[0] != 0; kinds = texture(NKIND, 2, RGBA32F); float* t = anew<float>(NKIND * 8);
    for (int k = 0; k < NKIND; k++) { const squares::Kind& q = squares::KINDS[k]; float *a = t + k * 4, *b = a + NKIND * 4; a[0] = q.rgb[0]; a[1] = q.rgb[1]; a[2] = q.rgb[2]; a[3] = q.rough; b[0] = q.grain; b[1] = q.flags & SOFT ? 1 : 0; b[2] = q.glow; b[3] = q.under; } texels(kinds, NKIND, 2, t, NKIND * 32);
    for (int k = 0; k < NMI; k++) { mis[k] = mi(k == STRIP ? mat::squares_strip : paved ? mat::squares_pave : mat::squares_low); tex(mis[k], par::squares_low::kinds, kinds, NEAREST); } offset(mis[STRIP], -1, -4);
  }
  void clear(One& o) { drop(DRAW, o.ds); drop(DRAW, o.cast); drop(DRAW, o.d); drop(MESH, o.strips); drop(MESH, o.mesh); o = {}; }
  void make(One& o, const squares::Head& h) {
    using namespace squares; const u8* b = (const u8*)&h; o.uid = h.uid; const u32 all = (u32)h.part[P_SEA] * 3, flat = (u32)h.part[P_BUILT] * 3; if (!all) return;
    static const Attr A[2] = {{POSITION, 0, U16 | 2, 0, 0, 8}, {CUSTOM0, 1, I8 | 3, 0, 0, 4}}; const Buf B[2] = {{b + h.pos, (u32)h.nv * 8 - 2}, {b + h.nrm, (u32)h.nv * 4}};
    const float y0 = (float)(h.lo - h.y0), y1 = (float)(h.hi - h.y0), half = SIDE_CM / 2.f; const Box box = {{half, (y0 + y1) / 2, half}, {half, (y1 - y0) / 2 + 1, half}};
    const float M[16] = {.01f, 0, 0, 0, 0, .01f, 0, 0, 0, 0, .01f, 0, (float)(h.a * SIDE_M), h.y0 / 100.f, (float)(h.c * SIDE_M), 1};
    o.mesh = mesh((int)h.nv, A, 2, B, 2, b + h.ix, (int)all, box, h.wide ? 4 : 2); const double cx = (h.a + .5) * SIDE_M, cz = (h.c + .5) * SIDE_M; const Feed& f = now; const float u = (float)(cx - f.hiR[0]) * f.hiR[2], v = (float)(cz - f.hiR[1]) * f.hiR[2]; const u32 m = mis[u > .008f && v > .008f && u < .992f && v < .992f ? NEAR_PIC : FAR_PIC];
    How w; w.at = M; const bool two = casts && !h.far && all > flat && flat; if (two) w.count = flat; if (casts && !h.far && !flat) w.cast = true; o.d = draw(o.mesh, m, w); if (two) { w.from = flat; w.count = all - flat; w.cast = true; o.cast = draw(o.mesh, m, w); }
    if (h.sni) { static const Attr S[2] = {{POSITION, 0, F32 | 2, 0, 0, 16}, {CUSTOM0, 0, I8 | 3, 0, 12, 16}}; const Buf Q = {b + h.spos, (u32)h.snv * (u32)sizeof(SV)}; o.strips = mesh((int)h.snv, S, 2, &Q, 1, b + h.six, (int)h.sni, box, h.swide ? 4 : 2); How s; s.at = M; o.ds = draw(o.strips, mis[STRIP], s);
      const float wb[6] = {(float)(h.a * SIDE_M), h.lo / 100.f, (float)(h.c * SIDE_M), (float)((h.a + 1) * SIDE_M), h.hi / 100.f, (float)((h.c + 1) * SIDE_M)}; within(o.ds, wb, f.fade[2] + 1 / f.fade[3]); }
  }
  void frame(bool on) {
    const squares::Map& Q = MAP; const int m = Q.na * Q.nc; const bool lost = !live(); begin(); if (lost) { memset((void*)at, 0, n * sizeof(One)); kinds = 0; }
    if (of != Q.s || n != m) { if (!lost) for (int k = 0; k < n; k++) clear(at[k]); hfree(at); at = (One*)halloc(m * sizeof(One) + 16); memset((void*)at, 0, m * sizeof(One)); of = Q.s; n = m; }
    if (now.hi[0] && now.far[0] && now.land[0] && now.grain[0]) {
      if (!kinds) start(); if (first || differ((const float*)&now, (const float*)&was, sizeof now / 4)) { for (int k = 0; k < NMI; k++) look(mis[k], k == STRIP, k == FAR_PIC); was = now; first = 0; }
      drawn = tris = 0; for (int k = 0; k < n; k++) {
        const squares::Slot& s = Q.s[k]; const squares::Head* h = s.shown == 2 ? s.n : s.shown == 1 ? s.f : 0; One& o = at[k]; if (o.uid != (h ? h->uid : 0)) { if (o.uid) clear(o); if (h) make(o, *h); }
        if (!o.d) continue; show(o.d, on); if (o.cast) show(o.cast, on); if (o.ds) show(o.ds, on); drawn += 1 + (o.cast != 0) + (o.ds != 0); tris += h->part[squares::P_SEA] + (int)h->sni / 3;
      }
    }
    end();
  }
};
EX(shNew) Sheets* shNew() { Sheets* S = (Sheets*)halloc(sizeof(Sheets)); memset((void*)S, 0, sizeof(Sheets)); return S; }
EX(shFeed) Sheets::Feed* shFeed(Sheets* S) { return &S->now; }
EX(shFrame) void shFrame(Sheets* S, int on) { S->frame(on); }
// what is drawn, for tools: draws, triangles
EX(shDrawn) int shDrawn(Sheets* S, int tris) { return tris ? S->tris : S->drawn; }
EX(shFree) void shFree(Sheets* S) { hfree(S->at); S->free(); hfree(S); }
}
