// The towns outside a city as they are drawn (the layer src/gfx/layers/towns.js hands on): the pieces kern/village.h packs, a 1 km chunk's a few, each
// under 65,536 vertices in the city's vertex (walls.h CITY_AT), taken here as they are made and drawn once their chunk is within reach.
//   a piece   its whole triangles, then those of its cut-out cells (railings, frames): a drawable each (walls.h EITHER, CUT); one with a damaged building
//             in it, both with the carving program. In parts by 125 m tile: drawn on their own, nearest first, within NEAR m (drawn in the order they were
//             built, a street's far walls would shade first), and by level: a cut wall's pieces near, its whole quad from `split` m of the tile's box on
//   written   a building damaged (flag) or moved onto its square's surface (shift): into the piece while it is here, else as runs
#pragma once
#include "walls.h"
#include "village.h"
namespace game {
struct Homes : Walled {
  enum { TAN, UV, COL, ATL, DMG, IX, PARTS_OF }; static constexpr double NEAR = 250, FEW = 300, REACH = 1000, FINE = 300; // (FEW: parts this many triangles apart or less are joined; REACH: m past the view a chunk's meshes are sent from; FINE: how near the small things on a dressed house are drawn, chalets.h small)
  struct Home { i32 vs, nv, ni, nMain, np[2]; u8 lv, carved; u32 mesh, d[2]; float box[6]; double c[3]; i16* pos; u8* data; Stretch* parts; }; // (vs: its first vertex in its chunk; np: parts of its whole and its cut-out triangles; lv: some have a far level; data: till they're sent; pos: kept, they move)
  struct Chunk { i32 first, n, room; u8 in, lined, tell; double x, z, r; }; // (room: how many pieces it has places for, one that comes and goes; tell: whoever had it made is told when it is sent)
  struct Run { i32 home, a, n, val; }; // (vertices a .. a + n - 1 of a piece; val: their damage, -1 moved)
  Row<Home> H; Row<Chunk> C; Row<Run> runs; Row<i32> line; Row<void*> spent; Row<i32> whose; i32 shown, ranked, more, fresh, caster; double view, split, at[2], sent[4]; void (*came)(void*, int); void* whom; Row<i32> gone; // (line: the chunks with anything in them, as they were finished; sent: chunks, bytes, runs, runs' bytes)

  static u32 size(const Home& h, int k) { const u32 v = (u32)h.nv; return k == UV || k == TAN || k == COL || k == ATL || k == DMG ? v * 4 : k == IX ? (u32)h.ni * 2 : 0; }
  static u8* part(const Home& h, int k) { u8* p = h.data; for (int q = 0; q < k; q++) p += size(h, q); return p; }
  int chunk(int block) { Chunk c = {}; c.first = H.n; C.push(c); while (whose.n <= block) whose.push(-1); return whose.p[block] = C.n - 1; } // (whose: which is which of the village's blocks: village.h)
  // one that comes and goes (placeTowns.h: the houses near the camera), with places for so many pieces; and it is gone: at the next frame, or now if nothing of it is in the renderer (true)
  int guest(int room) { Chunk c = {}; c.first = H.n; c.room = room; c.tell = 1; for (int k = 0; k < room; k++) H.push(Home{}); C.push(c); return C.n - 1; }
  bool part_(int c, bool pen) {
    Chunk& K = C.p[c]; if (!pen) for (int i = K.first; i < K.first + K.n; i++) if (H.p[i].mesh || H.p[i].d[0] || H.p[i].d[1]) { gone.push(c); return false; }
    for (int q = 0, m = runs.n, o = runs.n = 0; q < m; q++) { const Run r = runs.p[q]; if (r.home < K.first || r.home >= K.first + K.n) runs.p[o++] = r; runs.n = o; }
    for (int i = K.first; i < K.first + K.n; i++) { Home& h = H.p[i]; for (const u32 d : h.d) drop(DRAW, d); if (h.mesh) scrap(h.mesh); hfree(h.pos); hfree(h.data); hfree(h.parts); h = Home{}; } K.n = 0; K.in = 0; return true;
  }
  bool parting(int c) const { for (int k = 0; k < gone.n; k++) if (gone.p[k] == c) return true; return false; }
  void take(int c, const vil::Piece& P) {
    Home h = {}; h.vs = P.vs; h.nv = P.nv; h.ni = P.ni; h.nMain = P.nMain; h.np[0] = P.np[0]; h.np[1] = P.np[1]; h.lv = !P.lv ? 0 : C.p[c].room ? 2 : 1; for (int k = 0; k < 6; k++) h.box[k] = (float)P.box[k]; memcpy(h.c, P.c, 24);
    h.pos = (i16*)halloc(h.nv * 8); memcpy(h.pos, P.pos, h.nv * 8); u32 b = 0; for (int k = 0; k < PARTS_OF; k++) b += size(h, k); h.data = (u8*)halloc(b); const void* from[PARTS_OF] = {P.tan, P.uv, P.col, P.atl, 0, P.ix};
    for (int k = 0; k < PARTS_OF; k++) if (from[k]) memcpy(part(h, k), from[k], size(h, k)); else memset(part(h, k), 0, size(h, k));
    const int n = h.np[0] + h.np[1]; h.parts = (Stretch*)halloc(n * sizeof(Stretch) + 4); for (int k = 0; k < n; k++) { const double* q = P.parts + k * 9; h.parts[k].from = (u32)q[0]; h.parts[k].count = (u32)q[1] | (u32)q[2] << 30; for (int a = 0; a < 6; a++) h.parts[k].box[a] = (float)q[3 + a]; }
    Chunk& K = C.p[c]; if (!K.room) H.push(h); else if (K.n < K.room) H.p[K.first + K.n] = h; else { hfree(h.pos); hfree(h.data); hfree(h.parts); return; } K.n++;
  }
  // a chunk all in: whether there's anything in it
  bool done(int c) {
    Chunk& K = C.p[c]; if (!K.n) return false; float b[6]; memcpy(b, H.p[K.first].box, 24); for (int i = K.first + 1; i < K.first + K.n; i++) for (int k = 0; k < 3; k++) { b[k] = lo(b[k], H.p[i].box[k]); b[k + 3] = hi(b[k + 3], H.p[i].box[k + 3]); }
    const double w = (double)b[3] - b[0], t = (double)b[4] - b[1], l = (double)b[5] - b[2]; K.x = ((double)b[0] + b[3]) / 2; K.z = ((double)b[2] + b[5]) / 2; K.r = sq(w * w + t * t + l * l) / 2; if (!K.lined) { K.lined = 1; line.push(c); } fresh = 1; return true;
  }
  // vertices first .. first + n - 1 of a chunk: their damage (0 whole, a slot of the damage table, 255 gone), or up by dy m
  template <class F> void each(int c, int first, int n, F f) { const Chunk& K = C.p[c]; for (int i = K.first; i < K.first + K.n; i++) { const Home& h = H.p[i]; const int a = first > h.vs ? first - h.vs : 0, b = first + n < h.vs + h.nv ? first + n - h.vs : h.nv; if (b > a) f(i, a, b); } }
  void flag(int c, int first, int n, int val) { each(c, first, n, [&](int i, int a, int b) { Home& h = H.p[i]; if (h.data) { u8* d = part(h, DMG); for (int v = a; v < b; v++) d[v * 4] = (u8)val; if (hole(val)) h.carved = 1; } else runs.push({i, a, b - a, val}); }); }
  void shift(int c, int first, int n, double dy) { const int d = (int)jround(dy * 16); each(c, first, n, [&](int i, int a, int b) { Home& h = H.p[i]; for (int v = a; v < b; v++) h.pos[v * 4 + 1] = (i16)(h.pos[v * 4 + 1] + d); if (!h.data) runs.push({i, a, b - a, -1}); }); }
  static bool hole(int v) { return v > 0 && v < DMG_GONE; }

  double send(int c) {
    double b = 0; Chunk& K = C.p[c]; K.in = 1; for (int i = K.first; i < K.first + K.n; i++) {
      Home& h = H.p[i]; Box B; for (int k = 0; k < 3; k++) { B.c[k] = (float)(((double)h.box[k] + h.box[k + 3] - 2 * h.c[k]) * 8); B.h[k] = (h.box[k + 3] - h.box[k]) * 8; } h.mesh = shell(h.nv, CITY_AT, 7, 6, h.ni, 2, B); fill(h.mesh, 0, 0, h.pos, (u32)h.nv * 8); b += h.nv * 8;
      for (int k = 0; k < IX; k++) { fill(h.mesh, k + 1, 0, part(h, k), size(h, k)); b += size(h, k); } fill(h.mesh, INDEX, 0, part(h, IX), size(h, IX)); b += size(h, IX); spent.push(h.data); h.data = 0; make(h);
    }
    if (K.tell && came) came(whom, c);
    sent[0]++; sent[1] += b; return b;
  }
  void make(Home& h) {
    float t[16]; memcpy(t, UNIT, 64); t[0] = t[5] = t[10] = 1 / 16.f; for (int k = 0; k < 3; k++) t[12 + k] = (float)h.c[k]; How w; w.at = t; w.cast = caster;
    for (int k = 0; k < 2; k++) { w.from = (u32)(k ? h.nMain : 0); w.count = (u32)(k ? h.ni - h.nMain : h.nMain); h.d[k] = w.count ? draw(h.mesh, wall[h.carved ? CARVED : k ? CUT : EITHER].mi, w) : 0; if (h.d[k]) show(h.d[k], shown); } place(h);
  }
  void place(const Home& h) {
    const float lv = h.lv == 2 ? (float)lo(split, FINE) : h.lv ? (float)split : 0; const Stretch* s = h.parts; for (int k = 0; k < 2; s += h.np[k++]) {
      if (!h.d[k]) continue; box(h.d[k], h.box, IN_VIEW | WITHIN_FAR | (ranked ? NEAR_FIRST : 0), (float)view); if (!(ranked || lv > 0) || !(h.np[k] > 1 || lv > 0)) continue; // (levels: never drawn whole, which would draw both)
      memcpy(parts(h.d[k], h.np[k], (float)NEAR, (u32)(ranked ? P_FAR : P_CULL) | (lv > 0 ? P_LEVELS : 0), (u32)FEW, lv), s, h.np[k] * sizeof(Stretch)); }
  }
  // a frame. a: the camera's x, z; shown at all; ranked by nearness; the view (m); where the walls' far level begins; bytes to send at most; the hour (Walled::hours)
  enum { A_X, A_Z, A_SHOWN, A_RANKED, A_VIEW, A_SPLIT, A_BUDGET, A_HOUR, A_N = 18 };
  void frame(const double* a_, int drawn) {
    double a[A_N]; memcpy(a, a_, sizeof a); begin(); for (int k = 0; k < spent.n; k++) hfree(spent.p[k]); spent.n = 0; for (int k = 0; k < gone.n; k++) part_(gone.p[k], true); gone.n = 0;
    const bool how = (int)a[A_RANKED] != ranked, lv = a[A_SPLIT] != split; ranked = (int)a[A_RANKED]; split = a[A_SPLIT]; if (how || lv) for (int i = 0; i < H.n; i++) if (H.p[i].d[0] || H.p[i].d[1]) if (how || H.p[i].lv) place(H.p[i]);
    if (!wall[EITHER].mi) { blanks(); static const int W[3] = {EITHER, CUT, CARVED}; for (const int w : W) dressWall(w); for (int q = 0; q < line.n; q++) { const Chunk& K = C.p[line.p[q]]; if (K.in) for (int i = K.first; i < K.first + K.n; i++) make(H.p[i]); } } // (made again on the same World: its meshes are in)
    view = a[A_VIEW]; const double dx = a[A_X] - at[0], dz = a[A_Z] - at[1]; if (fresh || more || dx * dx + dz * dz > 2500) { // (what's in reach: looked at again when there's more, or 50 m on)
      at[0] = a[A_X]; at[1] = a[A_Z]; fresh = more = 0; double left = a[A_BUDGET]; for (int q = 0; q < line.n; q++) { const Chunk& K = C.p[line.p[q]]; const double x = K.x - at[0], z = K.z - at[1]; if (K.in || !K.n || sq(x * x + z * z) > view + REACH + K.r) continue; if (left <= 0) { more = 1; break; } left -= send(line.p[q]); } }
    for (int q = 0; q < runs.n; q++) { // (after what is sent: a house's light one goes in the frame its dressed one comes)
      const Run r = runs.p[q]; Home& h = H.p[r.home]; if (!h.mesh) continue; const u32 b = (u32)r.n * (r.val < 0 ? 8 : 4); sent[2]++; sent[3] += b; if (r.val < 0) { fill(h.mesh, 0, (u32)r.a * 8, h.pos + r.a * 4, b); continue; }
      u8* d = anew<u8>(b); memset(d, 0, b); for (int v = 0; v < r.n; v++) d[v * 4] = (u8)r.val; fill(h.mesh, DAMAGE, (u32)r.a * 4, d, b); if (hole(r.val) && !h.carved) { h.carved = 1; for (const u32 id : h.d) if (id) wear(id, wall[CARVED].mi); }
    } runs.n = 0;
    if (drawn) { hours(a + A_HOUR); static const int W[3] = {EITHER, CUT, CARVED}; for (const int w : W) keep(wall[w]);
      if ((int)a[A_SHOWN] != shown) { shown = (int)a[A_SHOWN]; for (int i = 0; i < H.n; i++) for (const u32 id : H.p[i].d) if (id) show(id, shown); } }
    end();
  }
  // the layer gone (gone: the towns too, their meshes with them)
  void leave(int gone) { begin(); dropAll(); undress(); shown = 0; for (int i = 0; i < H.n; i++) { Home& h = H.p[i]; h.d[0] = h.d[1] = 0; if (gone && h.mesh) { scrap(h.mesh); h.mesh = 0; } } }
  void end_() { for (int i = 0; i < H.n; i++) { hfree(H.p[i].pos); hfree(H.p[i].data); hfree(H.p[i].parts); } for (int k = 0; k < spent.n; k++) hfree(spent.p[k]); hfree(H.p); hfree(C.p); hfree(runs.p); hfree(gone.p); hfree(line.p); hfree(spent.p); hfree(whose.p); Kit::free(); }
};
}
using game::Homes;
static Homes* hmNew(int tier) { Homes* h = (Homes*)halloc(sizeof(Homes)); memset((void*)h, 0, sizeof *h); h->tier = tier; h->slant = game::MIPS | game::aniso(tier ? 3 : 1); h->ranked = 1; return h; }
EX(hmFree) void hmFree(Homes* h) { h->end_(); hfree(h); }
EX(hmCast) void hmCast(Homes* h, int on) { h->caster = on; } // (its layer casts shadows on this tier)
EX(hmPic) void hmPic(Homes* h, int k, u32 id) { h->pic[k] = id; }
// (the tests': vertices of a chunk marked, or moved)
EX(hmFlag) void hmFlag(Homes* h, int c, int first, int n, int val) { h->flag(c, first, n, val); }
EX(hmShift) void hmShift(Homes* h, int c, int first, int n, double dy) { h->shift(c, first, n, dy); }
// (the tests': how many vertices are marked as damaged, of the pieces not sent yet; o: the box they lie in, x0, z0, x1, z1)
EX(hmMarked) int hmMarked(Homes* h, double* o) {
  int n = 0; o[0] = o[1] = 1e9; o[2] = o[3] = -1e9; for (int i = 0; i < h->H.n; i++) { const Homes::Home& P = h->H.p[i]; if (!P.data) continue; const u8* d = Homes::part(P, Homes::DMG); for (int v = 0; v < P.nv; v++) if (d[v * 4]) { const double x = P.c[0] + P.pos[v * 4] / 16.0, z = P.c[2] + P.pos[v * 4 + 2] / 16.0; n++; o[0] = lo(o[0], x); o[1] = lo(o[1], z); o[2] = hi(o[2], x); o[3] = hi(o[3], z); } } return n;
}
// (the tests': the most vertices any of its pieces has; over 65,535, the last one's number is the one WebGL ends a strip with: village.h pack)
EX(hmMost) int hmMost(Homes* h) { int n = 0; for (int i = 0; i < h->H.n; i++) n = h->H.p[i].nv > n ? h->H.p[i].nv : n; return n; }
EX(hmFrame) void hmFrame(Homes* h, const double* a, int drawn) { h->frame(a, drawn); }
EX(hmLeave) void hmLeave(Homes* h, int gone) { h->leave(gone); }
// (the page's and the tests': 0-2 a chunk's middle and how far it reaches; 3 chunks sent, 4 bytes, 5 runs, 6 runs' bytes; 7 pieces of a chunk; 8 its first piece)
EX(hmGet) double hmGet(Homes* h, int q, int c) { const auto& K = h->C.p[c]; return q == 0 ? K.x : q == 1 ? K.z : q == 2 ? K.r : q < 7 ? h->sent[q - 3] : q == 7 ? K.n : K.first; }
