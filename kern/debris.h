// What a building knocked about leaves, set up here (things.h debris draws it, wreck.h has where it all lies): chunks, mounds of rubble, glass, scorch marks, burnt hollows, a tower's falling top.
//   chunk    a box with its corners knocked about, three ways over one mesh: of a cell without a window, whole and matt; of one with, its five wall faces matt, its window face glossy. No facade
//            picture on it: its faces have the colours of a corner of the bay, or of a bit of window, by how much of that is glass (looks), and a shade each
//   mound    a lumpy low dome, a metre across and high; a shard, two triangles; a mark, a flat square; a hollow, a sphere seen from inside
// The shapes are the same each time (their chance is a fixed one).
#pragma once
#include "roam.h"
namespace game {
namespace debris {
using geom::Shape; enum { FACES = 6, WALLS = 30, WINDOW = 4 }; // (a box's; the corners of a chunk's five wall faces, which come first; the face with the bit of window)
static const float SHADE_[FACES] = {1.0f, 0.84f, 1.1f, 0.92f, 1.0f, 0.88f};
// which part of a facade bay face f shows: left, bottom, right, top
static void part(int f, double* o) { const double x = f % 2 * 0.75, y = f % 3 == 1 ? 0.78 : 0; if (f == WINDOW) { o[0] = 0.3; o[1] = 0.35; o[2] = 0.7; o[3] = 0.75; } else { o[0] = 0.01 + x; o[1] = 0.02 + y; o[2] = 0.23 + x; o[3] = 0.22 + y; } }
static void chunk(Shape& B) {
  Rnd r{8}; double off[8][3]; bool had[8] = {}; B.box(1, 1, 1); u32 I[36]; memcpy(I, B.I.p, sizeof I);
  for (int i = 0; i < 24; i++) { float *p = B.P.p + i * 3, *t = B.U.p + i * 2; const int k = (p[0] > 0) * 4 + (p[1] > 0) * 2 + (p[2] > 0), f = i / 4; if (!had[k]) { had[k] = true; for (double& v : off[k]) v = (r() - 0.5) * 0.36; } for (int e = 0; e < 3; e++) p[e] = (float)(p[e] + off[k][e]);
    t[0] = (float)(f == WINDOW ? 0.3 + t[0] * 0.4 : 0.01 + t[0] * 0.22 + (f % 2) * 0.75); t[1] = (float)(f == WINDOW ? 0.35 + t[1] * 0.4 : 0.02 + t[1] * 0.2 + (f % 3 == 1 ? 0.78 : 0)); for (int e = 0; e < 3; e++) B.C.push(SHADE_[f]); }
  B.smooth(); static const u8 ORDER[FACES] = {0, 1, 2, 3, 5, WINDOW}; for (int f = 0; f < FACES; f++) memcpy(B.I.p + f * 6, I + ORDER[f] * 6, 24);
}
static void mound(Shape& B) {
  B.sphere(1, 20, 8, 0, PI * 2, 0, PI / 2); const auto h = [](double x, double z) { return fsin(x * 7.3 + z * 3.1) * 0.5 + fsin(x * 2.7 - z * 8.9) * 0.5; };
  for (int i = 0; i < B.at(); i++) { float *p = B.P.p + i * 3, *t = B.U.p + i * 2; const double x = p[0], y = p[1], z = p[2], k = 1 + 0.18 * h(x, z) * fsin(y * PI); p[0] = (float)(x * k); p[1] = (float)hi(0, y * (0.9 + 0.25 * h(z, x))); p[2] = (float)(z * k); t[0] = (float)((x + 1) * 3); t[1] = (float)((z + 1) * 3); } B.smooth();
}
static u32 plain(Roam& T, Shape& B) { int wide = 0; const void* ix = B.I.n ? B.corners(wide) : 0; return T.plainMesh({B.at(), B.P.p, B.N.p, B.U.p, B.C.n ? B.C.p : 0, ix, B.I.n, wide, B.box()}); }
// an item a kind of record in wreck.h's order (R_WALL to R_MARK), then the hollows; the walls of a falling top last
static void open(Roam& T) {
  using namespace roam; const u32 ALL = 0xffffffffu;
  { Shape B; chunk(B); const u32 m = plain(T, B); T.many(wear(T, SLAB), m, 0, 36, 0); T.many(wear(T, SLAB), m, 0, WALLS, 0); T.many(wear(T, PANE), m, WALLS, 6, 0); } { Shape B; mound(B); T.many(wear(T, ROCK), plain(T, B), 0, ALL, 0); }
  { static const float P[18] = {-0.5f, -0.4f, 0, 0.5f, -0.5f, 0, 0.1f, 0.6f, 0, 0.5f, -0.5f, 0, 0.45f, 0.3f, 0, 0.1f, 0.6f, 0}; Shape B; for (int i = 0; i < 6; i++) B.corner(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], 0, 0, 0, 0, 0); B.flat(); T.many(wear(T, GLINT), plain(T, B), 0, ALL, 0); }
  { Shape B; B.plane(1, 1); B.moved(0, geom::turned(0, -PI / 2)); const int k = T.many(wear(T, SOOT), plain(T, B), 0, ALL, 0); T.rank(T.items.p[k].d, build::THROUGH, 2); }
  { Shape B; B.sphere(1, 18, 12); int w; const void* ix = B.corners(w); static const Attr A[2] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, F32 | 2, 0, 0, 12}}; const Buf L[2] = {{B.P.p, (u32)B.P.n * 4}, {B.N.p, (u32)B.N.n * 4}}; const u32 m = T.mesh(B.at(), A, 2, L, 2, ix, B.I.n, B.box(), w), i = T.wearing(wear(T, BURNT));
    Kit::How h; h.cast = true; h.cull = false; const u32 d = T.draw(m, i, h); const int k = T.add(MANY, m, d, UNIT); T.items.p[k].many.mi = i; T.items.p[k].many.d = d; } wear(T, TOP_WALLS);
}
// what the debris of a wall is coloured by, 8 numbers a facade cell: its wall's colour, how much of what a chunk's wall faces show is window, how much of its window face; its colour from afar, darker by its windows
static void looks(const facade::Sheet& W, float* o) {
  double F[FACES][4]; for (int f = 0; f < FACES; f++) part(f, F[f]); const u8* av = W.mean; const auto over = [](const double* a, const float* r) { return hi(0, lo(a[2], r[2]) - hi(a[0], r[0])) * hi(0, lo(a[3], r[3]) - hi(a[1], r[1])) / ((a[2] - a[0]) * (a[3] - a[1])); };
  for (int c = 0; c < cells::CELLS; c++, o += 8) { const float* r = cells::CELL[c]; const bool win = r[2] > r[0]; const double w = (av[(2 * cells::CELLS + c) * 4 + 3] >> 4) / 15.0; double ww = 0; if (win) for (int f = 0; f < FACES; f++) if (f != WINDOW) ww += over(F[f], r) / 5;
    for (int k = 0; k < 3; k++) { o[k] = (float)(av[c * 4 + k] / 255.0); o[5 + k] = (float)(o[k] * (1 - 0.6 * w)); } o[3] = (float)ww; o[4] = win ? (float)over(F[WINDOW], r) : 0; }
}
static void told(const Roam& T, Wreck* K) { const facade::Sheet& W = T.S->wall[roam::tier(T)]; if (!K || K->nCell || !W.pic[Walled::MEAN]) return; K->look = (float*)halloc(cells::CELLS * 32); looks(W, K->look); K->nCell = cells::CELLS; K->changed = 1; }

// ---- a frame of whatever goes about (roam.h): of: what it is of now (traffic.h, movers.h, wreck.h)
static void frame(Roam& T, const Now& f) { if (T.what == DEBRIS) told(T, (Wreck*)(uptr)f.of); roam::dress(T); T.frame(f); if (T.what == DEBRIS || T.what == RIG) T.S->wall[roam::tier(T)].sync(T, (const Wreck*)(uptr)T.of->wreck); }
}
}
