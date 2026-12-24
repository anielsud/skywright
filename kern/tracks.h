// A mapped place's railways and its river above the World's water, as they are drawn (gfx/materials struct_low, river_low), written as the renderer's records (pen.h). The page's
// side: src/tracksK.js; the layers: src/gfx/layers/towns.js.
//   railways   a 2 km square's rails, its bed and the bed's coarse copy, each a mesh (roads.h railJob made them in a worker). Sent once within a square's view and REACH more, and the
//              numbers let go; drawn by how far off the square is, looked at again when the camera has moved 20 m. Where the layout's own chunks are on, it lays its own: triangles
//              whose middle is in one are left out, the corners written again when that changes
//   river      one ribbon, its ripples drifting downstream
#pragma once
#include "pen.h"
#include "vec.h"
namespace game {
struct Tracks : Kit {
  enum { BED, STEEL, COARSE }; static constexpr double REACH = 1000, FAR_BED = 1500; // (FAR_BED: the coarse bed from here on)
  struct Square { i32 kind, nv, ni, wide, n, ver, vis; double x, z, r; float box[6]; u32 mesh, d; float *pos, *nor, *mid; u8* ix; }; // (n: corners left in; mid: each triangle's middle, x z; ver: the window it was last cut for)
  Row<Square> Q; Row<void*> spent; u32 mis[2], *bits; i32 nBits, ver, shown, fresh, near_, seen_; double view[2], at[2], sentAt[2], win[4]; float look[2][5]; // (bits, win: the layout's chunks that are on: runtime.js U)

  // a square's mesh, from where its worker left it: b: its box (low, high), its middle (x, y, z), how far it reaches
  void take(int kind, int nv, int ni, int wide, const float* pos, const float* nor, const void* ix, const double* b) {
    Square q = {}; q.kind = kind; q.nv = nv; q.ni = q.n = ni; q.wide = wide; q.x = b[6]; q.z = b[8]; q.r = b[9]; q.ver = -1; for (int k = 0; k < 3; k++) { q.box[k] = (float)(b[k] - 1); q.box[3 + k] = (float)(b[3 + k] + 1); }
    q.pos = (float*)halloc(nv * 12); q.nor = (float*)halloc(nv * 12); q.ix = (u8*)halloc(ni * wide + 4); memcpy(q.pos, pos, nv * 12); memcpy(q.nor, nor, nv * 12); memcpy(q.ix, ix, ni * wide); Q.push(q); fresh = 1;
  }
  static u32 corner(const Square& q, int i) { return q.wide == 4 ? ((const u32*)q.ix)[i] : ((const u16*)q.ix)[i]; }
  double reach(const Square& q) const { return view[q.kind == STEEL ? 0 : 1]; }
  void send(Square& q) {
    static const Attr A[2] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, F32 | 2, 0, 0, 12}}; const u32 b = (u32)q.nv * 12; q.mesh = shell(q.nv, A, 2, 2, q.ni, q.wide, boxOf(q.box)); fill(q.mesh, 0, 0, q.pos, b); fill(q.mesh, 1, 0, q.nor, b); fill(q.mesh, INDEX, 0, q.ix, (u32)(q.ni * q.wide));
    q.mid = (float*)halloc(q.ni / 3 * 8 + 8); for (int t = 0; t < q.ni / 3; t++) { double x = 0, z = 0; for (int j = 0; j < 3; j++) { const float* p = q.pos + corner(q, t * 3 + j) * 3; x += p[0]; z += p[2]; } q.mid[t * 2] = (float)(x / 3); q.mid[t * 2 + 1] = (float)(z / 3); }
    spent.push(q.pos); spent.push(q.nor); q.pos = q.nor = 0;
  }
  void draws(Square& q) { How w; w.count = (u32)q.n; q.d = draw(q.mesh, mis[q.kind == STEEL], w); q.vis = 0; within(q.d, q.box); }
  bool laid(double x, double z) const { const int n = (int)win[3], i = (int)__builtin_floor((x - win[0]) / win[2]), j = (int)__builtin_floor((z - win[1]) / win[2]); if (i < 0 || j < 0 || i >= n || j >= n) return false; const int b = j * n + i; return b >> 5 < nBits && bits[b >> 5] >> (b & 31) & 1; }
  void cut(Square& q) {
    q.ver = ver; const int w = q.wide * 3; u8* o = anew<u8>(q.ni * q.wide + 4); int n = 0; for (int t = 0; t < q.ni / 3; t++) if (!laid(q.mid[t * 2], q.mid[t * 2 + 1])) { memcpy(o + n * w, q.ix + t * w, w); n++; } n *= 3; if (n == q.n && n == q.ni) return;
    if (n) fill(q.mesh, INDEX, 0, o, (u32)(n * q.wide)); if (q.d) range(q.d, 0, (u32)n); q.n = n; fresh = 1;
  }
  // a page frame. a: the camera's x and z, whether they show, the layout's window (x, z, a chunk's side, chunks a side); B: its bits (0: no layout); drawn: this one is
  void frame(const double* a, const u32* B, int nB, bool drawn) {
    for (int i = 0; i < spent.n; i++) hfree(spent.p[i]); spent.n = 0; const double x = a[0], z = a[1]; const auto off = [&](const Square& q) { return hyp2(q.x - x, q.z - z) - q.r; }; const auto far = [&](const double* p, double d) { return (x - p[0]) * (x - p[0]) + (z - p[1]) * (z - p[1]) >= d * d; };
    if (!mis[0]) { for (int k = 0; k < 2; k++) { const float* c = look[k]; mis[k] = mi(mat::struct_low); put(mis[k], par::struct_low::albedo, c[0], c[1], c[2], c[3]); put(mis[k], par::struct_low::emis, 0, 0, 0, c[4]); offset(mis[k], -1, k ? -6 : -4); } near_ = seen_ = 0; }
    if (B && (nB != nBits || differ(a + 3, win, 8) || differ(B, bits, nB))) { if (nB != nBits) { hfree(bits); bits = (u32*)halloc(nB * 4); nBits = nB; } memcpy(bits, B, nB * 4); memcpy(win, a + 3, 32); ver++; }
    if (fresh || !near_ || far(sentAt, 50)) { near_ = 1; sentAt[0] = x; sentAt[1] = z; for (int i = 0; i < Q.n; i++) { Square& q = Q.p[i]; if (q.d || (!q.mesh && off(q) >= reach(q) + REACH)) continue; if (!q.mesh) send(q); draws(q); fresh = 1; } }
    if (nBits) for (int i = 0; i < Q.n; i++) { Square& q = Q.p[i]; if (q.d && q.ver != ver) cut(q); }
    if (drawn) {
      const bool on = a[2] != 0, moved = !seen_ || far(at, 20); if (moved) { at[0] = x; at[1] = z; } if (moved || fresh || on != (shown != 0)) { seen_ = 1; shown = on; fresh = 0; for (int i = 0; i < Q.n; i++) { Square& q = Q.p[i]; if (!q.d) continue; const double d = off(q); show(q.d, on && q.n && d < reach(q) && (q.kind == STEEL || (q.kind == COARSE) == (d >= FAR_BED))); } }
    }
    end();
  }
  // its layer gone, its drawables with it; gone: the World too, so the meshes go
  void leave(bool gone) { begin(); dropAll(); mis[0] = mis[1] = 0; shown = 0; for (int i = 0; i < Q.n; i++) { Square& q = Q.p[i]; q.d = 0; if (gone && q.mesh) { scrap(q.mesh); q.mesh = 0; } } }
  void end_() { for (int i = 0; i < Q.n; i++) { Square& q = Q.p[i]; hfree(q.pos); hfree(q.nor); hfree(q.mid); hfree(q.ix); } for (int i = 0; i < spent.n; i++) hfree(spent.p[i]); hfree(spent.p); hfree(Q.p); hfree(bits); Kit::free(); }
};
struct River : Kit {
  u32 m, d; float drift[4];
  // n: vertices, corners, bytes a corner; c: its colour, how much a metal, how rough; tex: its ripples; box: low, high
  void make(const i32* n, const float* pos, const float* nor, const float* uv, const void* ix, const float* box, const float* at, const float* c, u32 pic, u32 how) {
    static const Attr A[3] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, F32 | 2, 0, 0, 12}, {UV0, 2, F32 | 1, 0, 0, 8}}; const u32 v = (u32)n[0]; const Buf B[3] = {{pos, v * 12}, {nor, v * 12}, {uv, v * 8}}; m = mi(mat::river_low); put(m, par::river_low::albedo, c[0], c[1], c[2], c[3]); put(m, par::river_low::emis, 0, 0, 0, c[4]); tex(m, par::river_low::map, pic, how);
    How w; w.at = at; d = draw(mesh(n[0], A, 3, B, 3, ix, n[1], boxOf(box), n[2]), m, w); within(d, box); drift[0] = 1e30f; end();
  }
  void frame(bool on, const float* t) { if (d) { show(d, on); if (on && differ(t, drift, 4)) { memcpy(drift, t, 16); put4(m, par::river_low::uvT, t); } } end(); }
};
EX(tracksNew) Tracks* tracksNew(double steel, double bed, const float* look) { Tracks* t = (Tracks*)halloc(sizeof(Tracks)); memset((void*)t, 0, sizeof(Tracks)); t->view[0] = steel; t->view[1] = bed; memcpy(t->look, look, 40); return t; }
EX(tracksTake) void tracksTake(Tracks* t, int kind, const i32* n, const float* pos, const float* nor, const void* ix, const double* b) { t->take(kind, n[0], n[1], n[2], pos, nor, ix, b); }
EX(tracksFrame) void tracksFrame(Tracks* t, const double* a, const u32* bits, int n, int drawn) { t->frame(a, bits, n, drawn); }
EX(tracksLeave) void tracksLeave(Tracks* t, int gone) { t->leave(gone); }
EX(tracksFree) void tracksFree(Tracks* t) { t->end_(); hfree(t); }
EX(riverNew) River* riverNew() { River* r = (River*)halloc(sizeof(River)); memset((void*)r, 0, sizeof(River)); return r; }
EX(riverMake) void riverMake(River* r, const i32* n, const float* pos, const float* nor, const float* uv, const void* ix, const float* box, const float* at, const float* c, u32 pic, u32 how) { r->make(n, pos, nor, uv, ix, box, at, c, pic, how); }
EX(riverFrame) void riverFrame(River* r, int on, const float* t) { r->frame(on, t); }
EX(riverFree) void riverFree(River* r) { r->free(); hfree(r); }
}
