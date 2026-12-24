// The people about town on the screen (people.h Crowd says who, where and as which of two figures): each chunk's near run and far run is one drawable of its figure, a copy a person, four
// texels each (their row as the Crowd wrote it), posed in the vertex stage from a table of baked poses. So nothing is done for a person in a frame: a run is sent again when it was written again.
#pragma once
#include "pen.h"
#include "people.h"
namespace game {
namespace cl = ::par::crowd_low;
static inline float unhalf(u16 h) { const u32 e = (h >> 10) & 31, m = h & 1023; if (!e) return (h & 0x8000 ? -1.f : 1.f) * (float)m * 5.9604644775390625e-8f; const u32 w = (u32)(h & 0x8000) << 16 | (e + 112) << 23 | m << 13; float f; memcpy(&f, &w, 4); return f; }
struct Throng : Kit {
  struct Fig { i32 verts, tris, index, mat, poses; }; // (where each lies in the file: a triangle's corners, a corner's clothing, each pose's corners: place, 0, normal, 0, half floats)
  struct Gang { Many m; double ver; };
  Crowd* c; u8* file; Fig F[2]; i32 frames, tiles, had; float walk[4]; u32 ms[2], tx[2]; Row<Gang> R; // (walk: the stride in heights, how many poses are the walk's, which stands, which sits)
  void make() {
    for (int k = 0; k < 2; k++) {
      const Fig& f = F[k]; const u16* p = (const u16*)(file + f.poses) + (int)walk[2] * f.verts * 8; float *P = anew<float>(f.verts * 3), *M = anew<float>(f.verts); for (int i = 0; i < f.verts; i++) { for (int a = 0; a < 3; a++) P[i * 3 + a] = unhalf(p[i * 8 + a]); M[i] = file[f.mat + i]; }
      static const Attr A[2] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, F32, 0, 0, 4}}; const Buf B[2] = {{P, (u32)f.verts * 12}, {M, (u32)f.verts * 4}};
      ms[k] = mesh(f.verts, A, 2, B, 2, file + f.index, f.tris * 3, {{0, 0.5f, 0}, {1, 1, 1}}); tx[k] = texture(f.verts * 2, frames, RGBA16F); texels(tx[k], f.verts * 2, frames, file + f.poses, (u32)(f.verts * frames) * 16);
    }
    R.n = 0; had = 1;
  }
  void frame(bool on) {
    if (!live()) had = 0; begin(); if (!had) make(); tiles = 0; const int n = c->nB * 2; while (R.n < n) R.push(Gang{});
    for (int k = 0; k < R.n; k++) {
      Gang& g = R.p[k]; const Tile* t = k < n ? c->T + k : 0; const int m = t ? (int)t->n : 0; if (!m) { if (g.m.d) show(g.m.d, false); g.ver = 0; continue; } tiles++;
      if (g.ver != t->ver) {
        g.ver = t->ver; if (!g.m.d) { const u32 i = g.m.mi = mi(mat::crowd_low); tex(i, cl::vat, tx[k & 1], NEAREST); put4(i, cl::vatK, walk); put(i, cl::reach, (float)c->L.reach); How h; h.cast = true; g.m.d = draw(ms[k & 1], i, h); }
        Box b; for (int a = 0; a < 3; a++) { b.c[a] = (float)((t->box[a] + t->box[a + 3]) / 2) + (a == 1); b.h[a] = (float)((t->box[a + 3] - t->box[a]) / 2) + (a == 1 ? 1.5f : 1); } g.m.fill(*this, (const float*)(uptr)t->at, m, 0, 0, b, 4, cl::sgInstances);
      }
      show(g.m.d, on);
    }
    end();
  }
};
// L: each figure's Fig, then how many poses; file: the figures' file, the Throng's from here on; w: walk
EX(thNew) Throng* thNew(Crowd* c, const i32* L, u8* file, const double* w) { Throng* t = grove::fresh<Throng>(); t->c = c; t->file = file; memcpy(t->F, L, sizeof t->F); t->frames = L[10]; for (int k = 0; k < 4; k++) t->walk[k] = (float)w[k]; return t; }
EX(thFrame) int thFrame(Throng* t, int on) { t->frame(on); return t->tiles; }
EX(thFree) void thFree(Throng* t) { hfree(t->file); hfree(t->R.p); t->free(); hfree(t); }
}
