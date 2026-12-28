// The far terrain's drawing (src/farfield.js makes it, a merge at a time): the coarse land from the outer tiles out to the haze, one mesh whose cells are in the order
// of their bearing from its centre, in SECTORS runs. Two drawables of it, so that the runs the camera sees are drawn whichever way it looks: the
// shortest cyclic run that holds every sector in view, and the rest of it where it wraps past the last one.
#pragma once
#include "pen.h"
#include "farWater.h"
namespace game {
struct Soil;
struct FarLand : Kit {
  enum { SECTORS = 64 };
  struct Sector { i32 start, count; double b[6]; }; // (its indices; its box: low corner, high corner)
  Sector sec[SECTORS]; i32 total, isOk; u32 m, d[2], coat; i32 was[2][2]; float mask[4]; u32 tex; i32 ver;
  Soil* of; i32 rock, fed; u32 bands; float now[15][4]; u32 pics[2][2]; // (of: its World's ground, scene.h; rock: a desert's: farfield_rock, coloured as that ground is; fed: it has been; now, pics: with what, scene.h farSoil)
  void merge(int n, const Buf* B, const u32* ix, int nix, const Sector* S, double cx, double cz, double R) {
    if (!coat) { coat = mi(rock ? mat::farfield_rock : mat::farfield_low); put(coat, par::farfield_low::rough, 0.93f, 0); mask[2] = -1; tex = 0; ver = 0; } for (u32& q : d) { drop(DRAW, q); q = 0; } drop(MESH, m);
    static const Attr A[4] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, I8 | 3, NORM, 0, 4}, {CUSTOM0 + 1, 2, U8 | 3, NORM, 0, 4}, {CUSTOM0 + 2, 3, I16 | 1, 0, 0, 4}}; memcpy(sec, S, sizeof sec); total = nix;
    m = mesh(n, A, 4, B, 4, ix, nix, {{(float)cx, 0, (float)cz}, {(float)R, 1e4f, (float)R}}, 4); How w; w.cull = false; for (int k = 0; k < 2; k++) { d[k] = draw(m, coat, w); was[k][0] = 0; was[k][1] = -1; }
  }
  // the runs in view of a camera: its projection and the world's place in its view. to: [from, count] twice
  void see(const double* P, const double* V, i32 to[2][2]) const {
    double M[16], pl[6][4]; for (int c = 0; c < 4; c++) for (int r = 0; r < 4; r++) { double s = 0; for (int k = 0; k < 4; k++) s += P[k * 4 + r] * V[c * 4 + k]; M[c * 4 + r] = s; }
    for (int k = 0; k < 3; k++) for (int c = 0; c < 4; c++) { pl[k * 2][c] = M[c * 4 + 3] - M[c * 4 + k]; pl[k * 2 + 1][c] = M[c * 4 + 3] + M[c * 4 + k]; }
    bool v[SECTORS]; memset(to, 0, 16); bool any = false; for (int s = 0; s < SECTORS; s++) { v[s] = sec[s].count > 0; const double* b = sec[s].b; for (int q = 0; q < 6 && v[s]; q++) { double e = pl[q][3]; for (int k = 0; k < 3; k++) e += pl[q][k] * b[pl[q][k] > 0 ? k + 3 : k]; if (e < 0) v[s] = false; } any = any || v[s]; }
    if (!any) return; int best = 0, bestEnd = 0, run = 0; for (int q = 0; q < 2 * SECTORS; q++) { if (v[q % SECTORS]) run = 0; else if (++run > best && run <= SECTORS) { best = run; bestEnd = q % SECTORS; } } // (the longest gap of sectors not needed: all else drawn)
    const int a = best ? (bestEnd + 1) % SECTORS : 0, b = best ? (bestEnd - best + SECTORS) % SECTORS : SECTORS - 1, end = sec[b].start + sec[b].count;
    to[0][0] = sec[a].start; if (a <= b) to[0][1] = end - sec[a].start; else { to[0][1] = total - sec[a].start; to[1][1] = end; }
  }
  // a frame. W: which squares the outer tiles have (none yet: nothing drawn)
  void frame(bool on, const double* P, const double* V, const FarWater* W) {
    if (!m) return; const bool t = W && W->maskVer; if (t && ver != W->maskVer) { if (!tex) Kit::tex(coat, par::farfield_low::farMask, tex = texture(W->M, W->M, R8), NEAREST); texels(tex, W->M, W->M, W->mask, (u32)(W->M * W->M)); ver = W->maskVer; }
    if (t) { const float o[4] = {(float)W->i, (float)W->j, (float)W->M, 0}; if (differ(mask, o, 4)) { memcpy(mask, o, 16); put4(coat, par::farfield_low::farMaskO, o); } }
    i32 r[2][2] = {}; if (on && t && (!rock || fed)) see(P, V, r); for (int k = 0; k < 2; k++) { const bool v = r[k][1] > 0; if (v && differ(r[k], was[k], 2)) { range(d[k], (u32)r[k][0], (u32)r[k][1]); memcpy(was[k], r[k], 8); } show(d[k], v); } end();
  }
};
}
