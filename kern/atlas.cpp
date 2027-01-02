// The building walls' pictures as the renderer has them, baked from the stored ones (assets/walls: colour, masks, relief; 8 x 8 cells, cells.h) while a place loads. The game's page has an
// instance of this for a bake and lets it go, memory and all (src/gfx/walls.js); the app calls the same. The lean layers are baked ahead and stored (tools/bake/walls.py): at load only `flat` runs,
// or all of it where a stored set can't be had.
//   packed   the colour, a cell's window and tint masks in its alpha: 0.5 + tint / 2 - window / 2 (the two never overlap; a filtered mix of a window and a tinted wall reads as a frame, neither)
//   lean     what the lean walls read (gfx/materials/facade_lean.mat): a layer a cell, its content without the gutter, as the full program would shade it: the wall darkened by its metal, a window's
//            dark room, or the glass with a hard edge (alpha 0 inside, 128 on the pane's rim); the cells with holes keep those in alpha (0 cut away, at least 128 kept). Then the layers with a
//            moulding or an awning on them. Every texel of the cell's content; where there is a relief picture (not for Low), with the relief lit by a fixed light from above and a little
//            left (a flat texel as it is), and a room seen straight on painted behind each window (its panes joined across their mullions)
//   mips     made here, not by the GPU: a plain average turns a window's dark room into the wall's colour and its mask into the wall's tint, and a tower goes pale a few hundred metres off. Each
//            texel is decided from the texels of level 0 under it: a window from winT of them on, with a dark edge a texel wide, else wall; never on a bar between panes. The last level is the
//            plain average, where the program's far blend is complete. The rooms fade level by level (FAR) to the facade's average
//   codes    a cell's kind and metal, its tint's and window's shares; its mean colour, and which layer has its awning
// A layer in three passes: `base` (its texels at level 0), `rooms`, `rest` (the dark edges and the mips). The same bytes as the JavaScript it was (tools/test/atlask.js).
#include "mem.h"
#include "fmath.h"
#include "cells.h"

struct Atlas { 
  double rs, bandV, reliefK, reliefUp, reliefLeft, winT; const double* s2l; const u8 *l2s, *src, *cutA, *nrm; const float* codes; u8* arr; float* lc; u8** mip; const i32* size; const double* far; const i32* f0;
  float *bl, *wl, *M, *T, *A; u8 *win, *cls, *cur, *nx; i32* out; struct Cell* cell; i32 *cellAt, *edge; i32 w, n, cp, pd, nmip, ncell, cells, rim0, rim0g, rimMin, edgeA, awn;
};
static inline u8 enc(const Atlas& S, double l) { return S.l2s[(int)jround(lo(1, hi(0, l)) * 4095)]; }
struct Alpha { double m, t, k; }; // (what a texel's alpha says, with its code: its window mask, its wall's tint, its shade)
// a level's texel's sums over the level-0 texels under it: its walls' (mask 0.01 at most) and its windows' apart
struct Cell { double sm, st, sa, wall[3], b[3], win[3]; i32 cn, sw; inline void add(const Cell& c) { sm += c.sm; st += c.st; sa += c.sa; for (int j = 0; j < 3; j++) { wall[j] += c.wall[j]; b[j] += c.b[j]; win[j] += c.win[j]; } cn += c.cn; sw += c.sw; } };
static inline double sqw(double x, double d) { return x - fl(x) >= d ? 1 : 0; }
static double detail(int kind, double u, double v) { // (as factors on a texel's colour)
  if (kind == 1) return v < 0.22 ? 0.62 : v > 0.78 ? 1.18 : 1;
  return v < 0.06 ? (0.72 + 0.28 * sqw(u * 12, 0.5)) * 0.85 : v < 0.2 ? 1 - 0.35 * (1 - sqw(u * 4, 0.14)) : v < 0.23 ? 0.55 : 1.08;
}
static inline double shade(const Atlas& S, int i) { const u8* a = S.nrm + i; double nx = (a[0] - 128) / 127.0, ny = (a[1] - 128) / 127.0, nz = hi(0.3, (a[2] - 128) / 127.0); return hi(0.35, 1 + S.reliefK * (S.reliefUp * ny - S.reliefLeft * nx) / nz); }

static void begin(Atlas* S) { int n = S->n * S->n; S->bl = anew<float>(n * 3); S->wl = anew<float>(n * 3); S->M = anew<float>(n); S->T = anew<float>(n); S->A = anew<float>(n); S->win = anew<u8>(n); S->cls = anew<u8>(n); S->cur = anew<u8>(n); S->nx = anew<u8>(n); S->out = anew<i32>(n * 2);
  i32* f = anew<i32>(S->n + 1); for (int x = 0; x <= S->n; x++) f[x] = (int)fl(x * S->rs + 1e-6); S->f0 = f;
  S->cellAt = anew<i32>(S->nmip); S->edge = anew<i32>(S->nmip * (S->n + 1)); int k = 0; for (int i = 0; i < S->nmip; i++) { S->cellAt[i] = k; k += S->size[i] * S->size[i]; } S->cell = anew<Cell>(k); }

// layer L (kind: 0 a code's own, 1 band, 2 corn, 3 awn; c its code; cut: a cut-out cell). Returns 1 when it has window texels
static int base(Atlas* Sp, int L, int kind, int c, int cut) {
  const Atlas& S = *Sp; const int N = S.n, NN = N * N, w = S.w, x0 = (c % cells::ACROSS) * S.cp + S.pd, y0 = (cells::DOWN - 1 - c / cells::ACROSS) * S.cp + S.pd, *F0 = S.f0; const float* q = S.codes + (S.ncell + c) * 4; const double cz = q[2], cw = q[3];
  const bool selfLit = cz > 1.5 && cz < 3.5, glass = cz > 3.5, RK = S.nrm != 0; double tw = 0, wm = 0, mean[3] = { 0, 0, 0 }; int any = 0;
  Alpha AT[256]; for (int i = 0; i < 256; i++) { const double a = i / 255.0, m = lo(1, hi(0, 1 - 2 * a)); AT[i] = { m, lo(1, hi(0, 2 * a - 1)), (1 - 0.7 * cw * (1 - m)) * (1 - 0.04 * (1 - m)) }; }
  for (int y = 0; y < N; y++) { const int ys = kind == 1 ? (int)fl(y * S.bandV) : y, ya = F0[ys], yb = F0[ys] + 1 > F0[ys + 1] ? F0[ys] + 1 : F0[ys + 1]; const double v = (y + 0.5) / N;
    for (int x = 0; x < N; x++) {
      const int p = y * N + x, xa = F0[x], xb = xa + 1 > F0[x + 1] ? xa + 1 : F0[x + 1]; u8* o = S.arr + (L * NN + p) * 4; double lin[3] = { 0, 0, 0 }, al = 0, ca = 0, sf = 0; int n = 0;
      for (int yy = ya; yy < yb; yy++) for (int xx = xa; xx < xb; xx++) { int i = ((y0 + yy) * w + x0 + xx) * 4; for (int j = 0; j < 3; j++) lin[j] += S.s2l[S.src[i + j]]; al += S.src[i + 3]; if (S.cutA) ca += S.cutA[i + 3]; if (RK) sf += shade(S, i); n++; }
      if (n > 1) { for (int j = 0; j < 3; j++) lin[j] /= n; al = jround(al / n); ca /= n; }
      if (RK) { double f = sf / n; for (int j = 0; j < 3; j++) lin[j] = lo(1, lin[j] * f); }
      const double u = (x + 0.5) / N;
      if (kind == 1 || kind == 2) { double f = detail(kind, u, v); for (int j = 0; j < 3; j++) lin[j] = lo(1, lin[j] * f); }
      if (kind == 3) { static const double AK[3] = { 0.8, 0.78, 0.72 };
        if (v > 0.656 && v < 0.82) { double k = 0.85 + 0.15 * smooth(0.656, 0.7, v), st = sqw(u * 7, 0.5); for (int j = 0; j < 3; j++) lin[j] = (st ? AK[j] : 0.8) * k; al = st ? 128 : 255; }
        else if (v > 0.5 && v <= 0.656 && al >= 128) { double k = 0.55 + 0.45 * smooth(0.5, 0.656, 1.156 - v); for (int j = 0; j < 3; j++) lin[j] *= k; } }
      const Alpha& Q = AT[(int)al]; const double m = Q.m, k = Q.k, t = Q.t;
      for (int j = 0; j < 3; j++) { mean[j] += lin[j]; S.wl[p * 3 + j] = (float)(lin[j] * k); double l = lin[j] * k; if (!selfLit && m > 0.01) l = 0.015; if (glass && m > 0.5) l = 0.09; S.bl[p * 3 + j] = (float)l; o[j] = enc(S, l); }
      o[3] = glass && m > 0.01 ? (m > 0.5 ? 0 : 128) : (u8)al; if (cut) o[3] = ca < 128 ? 0 : (u8)hi(128, al);
      S.M[p] = (float)m; S.T[p] = (float)t; S.A[p] = (float)(o[3] / 255.0); any |= S.M[p] > 0.01; tw += t; wm += m;
    } }
  if (!kind) { float* l = S.lc + c * 4; l[0] = (float)cz; l[1] = (float)cw; l[2] = (float)(cz > 3.5 ? tw / NN : tw / hi(1, NN - wm)); /* (the wall's own: far off the colour is the wall's without its windows. Coated glass: of all of it) */ l[3] = (float)(wm / NN); l += S.cells * 4; for (int j = 0; j < 3; j++) l[j] = (float)(mean[j] / NN); l[3] = 0; }
  else if (kind == 3) S.lc[(S.cells + c) * 4 + 3] = L;
  return any;
}
// ---- the rooms behind the windows
static double hsh(double a, double b) { i32 h = (i32)(i64)(a * 374761393 + b * 668265263); h = (h ^ (i32)((u32)h >> 13)) * 1274126177; return ((u32)h ^ ((u32)h >> 16)) / 4294967296.0; }
static const double PAL[6][3] = {{0.86, 0.82, 0.74}, {0.92, 0.9, 0.86}, {0.72, 0.78, 0.8}, {0.8, 0.84, 0.72}, {0.88, 0.76, 0.7}, {0.6, 0.64, 0.7}}, FABRIC[5][3] = {{0.9, 0.88, 0.8}, {0.62, 0.18, 0.16}, {0.2, 0.3, 0.5}, {0.85, 0.75, 0.5}, {0.35, 0.45, 0.3}};
static const double DAY = 0.8, CURTAIN = 0.5, SHOP_DAY = 0.32; // (a room's light by day against the wall's, a curtain's against the room's: chosen by looking at Classic's street views)
// a shop behind its glass, after photographs of New York's: shelves of goods at the back and down one side, a counter, strips of light on a dark ceiling; notices stuck on the glass
// what is behind a shop's glass, sort: 0 shelves of goods; or as cells.h has them, clothes on their rails, a cafe's tables under its lamps, a counter with its menu lit over it (#993)
static void shopRoom(double u, double v, double H, int sort, double* out) {
  static const double bx = 0.14, by0 = 0.2, by1 = 0.8, GOODS[8][3] = {{0.62, 0.1, 0.07}, {0.75, 0.55, 0.1}, {0.1, 0.24, 0.5}, {0.8, 0.78, 0.7}, {0.12, 0.36, 0.16}, {0.7, 0.32, 0.08}, {0.34, 0.2, 0.12}, {0.85, 0.84, 0.82}};
  double a[3], k; const double* wall = PAL[(int)(hsh(H, 1) * 6)]; auto is = [&](double x, double y, double z) { a[0] = x; a[1] = y; a[2] = z; };
  const auto shelf = [&](double x, double y, int side) { const double r = y * 6, c = x * 17; const int j = (int)r, i = (int)c, run = (int)(c / 3 + hsh(H, 40 + j) * 2); const double full = 0.45 + 0.45 * hsh(H + i, 60 + j + side); if (r - j < 0.1) is(0.3, 0.24, 0.17); else if (r - j < full + 0.1 && c - i > 0.1) { const double* g = GOODS[(int)(hsh(H + run, 80 + j + side) * 8)], q = 0.6 + 0.6 * hsh(H + i, 100 + j + side); is(g[0] * q, g[1] * q, g[2] * q); } else is(wall[0] * 0.22, wall[1] * 0.22, wall[2] * 0.22); };
  const double open = v <= by0 ? v / by0 : v >= by1 ? (1 - v) / (1 - by1) : 1; const bool in = u > bx && u < 1 - bx && v > by0 && v < by1, end = __builtin_fabs(u - 0.5) < 0.5 - bx * open;
  if (in && sort) { const double fx = (u - bx) / (1 - 2 * bx), fy = (v - by0) / (by1 - by0); static const double WALL[3][3] = {{0.72, 0.7, 0.66}, {0.42, 0.2, 0.13}, {0.7, 0.74, 0.72}}; const double* w = WALL[sort - cells::CLOTHES]; is(w[0], w[1], w[2]); k = 0.6 + 0.3 * lo(1, lo(fy, 1 - fy) / 0.1);
    if (sort == cells::CLOTHES) { for (int r = 0; r < 2; r++) { const double y1 = r ? 0.93 : 0.5, y = y1 - fy, c = fx * 26; const int i = (int)c, run = (int)(c / 5 + hsh(H, 140 + r) * 3); if (y >= 0 && y < 0.02) { is(0.5, 0.5, 0.5); } else if (y > 0 && y < 0.24 + 0.1 * hsh(H + i, 142 + r) && fx > 0.04 && fx < 0.96 && hsh(H + run, 144 + r) > 0.2) { const double* g = GOODS[(int)(hsh(H + run, 146 + r) * 8)], q = (0.55 + 0.5 * hsh(H + i, 148 + r)) * (0.75 + 0.5 * __builtin_fabs(c - i - 0.5)); is(g[0] * q, g[1] * q, g[2] * q); } }
      for (int n = 0; n < 2; n++) { const double x = (fx - (n ? 0.78 : 0.24)) / 0.09, t = __builtin_fabs(x), y = fy + 0.12, *g = GOODS[(int)(hsh(H, 150 + n) * 8)]; if (y < 0.62 && t < (y < 0.3 ? 0.55 : y < 0.42 ? 0.6 + (0.42 - y) * 2 : 0.85) && !(y < 0.3 && t < 0.1)) { is(g[0] * 0.8, g[1] * 0.8, g[2] * 0.8); k = 1; } else if (y >= 0.62 && y < 0.75 && t < 0.38) { is(0.75, 0.68, 0.6); k = 1; } } } // (two dummies before the rails)
    else if (sort == cells::CAFE) { if (fy > 0.5 && fy < 0.78 && (int)(fx * 7) % 2 == 1 && fx * 7 - (int)(fx * 7) > 0.15) { const double q = hsh(H + (int)(fx * 7), 152); is(0.2 + 0.5 * q, 0.3, 0.45 - 0.3 * q); } if (fy < 0.34) { is(0.24, 0.13, 0.07); } // (its panelling, pictures over it)
      for (int n = 0; n < 3; n++) { const double x = fx - 0.18 - 0.32 * n, t = __builtin_fabs(x); if (fy < 0.24 && fy > 0.2 && t < 0.11) { is(0.75, 0.6, 0.42); k = 1; } else if (fy <= 0.2 && t < 0.012) is(0.08, 0.08, 0.08); else if (fy < 0.36 && __builtin_fabs(t - 0.125) < 0.016) is(0.09, 0.05, 0.03); else if (fy > 0.82 && t < 0.006) is(0.05, 0.05, 0.05); else if (fy > 0.72 && fy <= 0.82 && t < 0.045 * (0.82 - fy) / 0.1 + 0.012) { is(1, 0.72, 0.36); k = 2.4; } } }
    else { const bool line = fx * 22 - (int)(fx * 22) < 0.08 || fy * 16 - (int)(fy * 16) < 0.08; if (line) is(0.5, 0.53, 0.52); /* (tiles) */ if (fy > 0.66 && fy < 0.94) { const double c = fx * 4, x = c - (int)c, y = (fy - 0.66) / 0.28; const int i = (int)c; if (x > 0.05 && x < 0.95) { const double* g = GOODS[(int)(hsh(H, 154 + i) * 8)]; if (y > 0.72) is(g[0], g[1], g[2]); else if (x > 0.62 && y > 0.15 && y < 0.6) is(0.75, 0.42, 0.14); else if ((int)(y * 14) % 2 && x > 0.14 && x < 0.54) is(0.25, 0.25, 0.25); else is(0.95, 0.93, 0.85); k = 1.7; } }
      if (fy < 0.36) { is(0.42, 0.44, 0.45); k = 0.8; if (fy > 0.33) is(0.85, 0.85, 0.85); else if (fy > 0.14 && fx > 0.08 && fx < 0.6) { const double c = fx * 24; const int i = (int)c; const double* g = GOODS[(int)(hsh(H + i / 2, 160) * 6)]; is(g[0], g[1], g[2]); if (c - i < 0.1) is(0.1, 0.1, 0.1); k = 1.3; } } } } // (the glass case in it)
  else if (in) { const double fx = (u - bx) / (1 - 2 * bx), fy = (v - by0) / (by1 - by0); if (fy < 0.86) shelf(fx, fy / 0.86, 0); else is(wall[0], wall[1], wall[2]); k = 0.55 + 0.3 * lo(1, lo(fy, 1 - fy) / 0.1); if (fy < 0.34 && fx > 0.52 && fx < 0.95) { is(0.3, 0.19, 0.11); if (fy > 0.3) is(0.6, 0.58, 0.54); k = 0.85; } }
  else if (v <= by0 && end) { const bool sq = ((int)(open * 5) + (int)((u - 0.5) / (1 - 0.28 * open) * 9 + 20)) & 1; if (sq) is(0.42, 0.4, 0.36); else is(0.3, 0.28, 0.26); k = 0.75 - 0.2 * open; }
  else if (v >= by1 && end) { const double x = (u - 0.5) / (1 - 0.28 * open); if (__builtin_fabs(__builtin_fabs(x) - 0.26) < 0.05 && open > 0.12 && open < 0.92 && (int)(open * 6) % 3 != 2) { is(1, 0.98, 0.9); k = 2.2; } else { is(0.55, 0.55, 0.53); k = 0.5; } }
  else { const double d = u < 0.5 ? u / bx : (1 - u) / bx; if (u < 0.5 && !sort) shelf(d * 0.7, lo(0.999, v), 7); else is(wall[0], wall[1], wall[2]); k = 0.62 - 0.12 * d; }
  const double grey = (a[0] + a[1] + a[2]) / 3; for (int j = 0; j < 3; j++) out[j] = (a[j] * 0.65 + grey * 0.35) * k * SHOP_DAY;
  for (int n = 0; n < 7; n++) { if (hsh(H, 200 + n) < 0.35) continue; const double w = 0.03 + 0.035 * hsh(H, 210 + n), t = w * (0.9 + 0.8 * hsh(H, 220 + n)) * 2, x = 0.04 + (n & 1 ? 0.9 - w : 0) + (n & 1 ? -1 : 1) * 0.2 * hsh(H, 230 + n), y = 0.18 + 0.6 * hsh(H, 240 + n); if (u < x || u > x + w || v < y || v > y + t) continue; // (paper: white, or a coloured bill; lines of print)
    const double* g = GOODS[(int)(hsh(H, 250 + n) * 8)]; const bool white = hsh(H, 260 + n) < 0.55; const double line = (int)((v - y) / t * 9) % 2 && u > x + w * 0.15 && u < x + w * 0.85 ? 0.55 : 1; for (int j = 0; j < 3; j++) out[j] = (white ? 0.5 : lo(1, g[j] * 0.7)) * line; }
}
// a room's colour (linear) at (u, v) in 0..1 of its window, v up; h: its hash
static void room(double u, double v, double h, int shop, double* out) {
  if (shop) { shopRoom(u, v, h * 1e6, shop - 1, out); return; }
  const double bx0 = 0.2, bx1 = 1 - bx0, by0 = 0.22, by1 = 0.8, H = h * 1e6; const double* wall = PAL[(int)(hsh(H, 1) * 6)]; double a[3], ao, d; // (its albedo, the corners' shade, its depth: 0 at the glass, 1 at the back wall)
  auto is = [&](double x, double y, double z) { a[0] = x; a[1] = y; a[2] = z; }; auto of = [&](const double* c, double k) { is(c[0] * k, c[1] * k, c[2] * k); }; auto shut = [](double x, double r) { return 0.55 + 0.45 * lo(1, x / r); };
  if (u > bx0 && u < bx1 && v > by0 && v < by1) { // the back wall: a sofa low, a picture
    const double fx = (u - bx0) / (bx1 - bx0), fy = (v - by0) / (by1 - by0); is(wall[0], wall[1], wall[2]); d = 1;
    if (fy < 0.3 + 0.12 * hsh(H, 3) && __builtin_fabs(fx - 0.3 - 0.4 * hsh(H, 4)) < 0.25) of(FABRIC[(int)(hsh(H, 5) * 5)], 0.7);
    if (fy > 0.45 && fy < 0.7 && __builtin_fabs(fx - 0.6 + 0.2 * hsh(H, 6)) < 0.08) is(0.38, 0.42, 0.48);
    ao = shut(lo(lo(fy, 1 - fy), lo(fx, 1 - fx)), 0.12);
  } else if (v <= by0 && __builtin_fabs(u - 0.5) * by0 < v * (0.5 - bx0) + (by0 - v) * 0.5) { d = v / by0; if (hsh(H, 7) >= 0.5) is(0.5, 0.48, 0.45); else is(0.42, 0.3, 0.2); ao = shut(1 - d, 0.25); } // the floor
  else if (v >= by1 && __builtin_fabs(u - 0.5) * (1 - by1) < (1 - v) * (0.5 - bx0) + (v - by1) * 0.5) { d = (1 - v) / (1 - by1); is(0.93, 0.93, 0.93); ao = shut(1 - d, 0.25); } // the ceiling
  else { d = u < 0.5 ? u / bx0 : (1 - u) / bx0; of(wall, 0.85); ao = shut(lo(v, 1 - v), 0.2); } // a side wall
  const double k = DAY * ao * jexp(-lo(1, d) * 1.2); for (int j = 0; j < 3; j++) out[j] = a[j] * k;
  const double sel = hsh(H, 8); const double* f = FABRIC[(int)(hsh(H, 9) * 5)]; // curtains (either side) or a blind (from the top) on some panes, lit by the light from the glass
  if (sel < 0.45) { const double k1 = 0.12 + 0.3 * hsh(H, 10), k2 = 0.12 + 0.3 * hsh(H, 11); if (u < k1 || u > 1 - k2) for (int j = 0; j < 3; j++) out[j] = f[j] * DAY * CURTAIN * (0.8 + 0.2 * fsin(u * 60)); }
  else if (sel < 0.65 && v > 1 - (0.2 + 0.7 * hsh(H, 12))) { static const double B[3] = {0.86, 0.84, 0.8}; const double g = 0.85 + 0.15 * ((int)(v * 18) % 2); for (int j = 0; j < 3; j++) out[j] = B[j] * DAY * CURTAIN * g; }
}
// into layer L of code c: its window texels in patches (4-neighbours), those within b texels of each other one window (its panes, across their mullions)
static void rooms(Atlas* Sp, int L, int c, int shop) {
  const Atlas& S = *Sp; const int N = S.n, NN = N * N, b = (int)__builtin_ceil(4.0 * N / 112); struct Patch { i32 x0, y0, x1, y1, in; }; i32 *lab = anew<i32>(NN), *st = anew<i32>(NN); Vec<Patch> P; for (int p = 0; p < NN; p++) lab[p] = -1;
  for (int p0 = 0; p0 < NN; p0++) {
    if (!(S.M[p0] > 0.01f) || lab[p0] >= 0) continue; const int l = P.n; Patch B = {N, N, -1, -1, l}; int n = 0; st[n++] = p0; lab[p0] = l;
    while (n) { const int q = st[--n], x = q % N, y = q / N; if (x < B.x0) B.x0 = x; if (y < B.y0) B.y0 = y; if (x > B.x1) B.x1 = x; if (y > B.y1) B.y1 = y; auto go = [&](int r) { if (S.M[r] > 0.01f && lab[r] < 0) { lab[r] = l; st[n++] = r; } }; if (x + 1 < N) go(q + 1); if (x) go(q - 1); if (y + 1 < N) go(q + N); if (y) go(q - N); }
    P.push(B);
  }
  auto find = [&](int i) { while (P[i].in != i) i = P[i].in = P[P[i].in].in; return i; };
  for (int i = 0; i < P.n; i++) for (int j = i + 1; j < P.n; j++) { const Patch &A = P[i], &Q = P[j]; if (A.x0 - b <= Q.x1 && Q.x0 - b <= A.x1 && A.y0 - b <= Q.y1 && Q.y0 - b <= A.y1) { const int to = find(j); P[find(i)].in = to; } }
  Patch* W = anew<Patch>(P.n); for (int i = 0; i < P.n; i++) W[i] = P[i]; for (int i = 0; i < P.n; i++) { Patch& w = W[find(i)]; const Patch& A = P[i]; if (A.x0 < w.x0) w.x0 = A.x0; if (A.y0 < w.y0) w.y0 = A.y0; if (A.x1 > w.x1) w.x1 = A.x1; if (A.y1 > w.y1) w.y1 = A.y1; }
  for (int p = 0; p < NN; p++) if (lab[p] >= 0) { const int r = find(lab[p]); const Patch& B = W[r]; double out[3]; room((p % N - B.x0 + 0.5) / (B.x1 - B.x0 + 1), (p / N - B.y0 + 0.5) / (B.y1 - B.y0 + 1), hsh(c * 131 + r, B.x0 * 7 + B.y0), shop, out); u8* o = S.arr + (L * NN + p) * 4; for (int j = 0; j < 3; j++) { S.bl[p * 3 + j] = (float)out[j]; o[j] = enc(S, out[j]); } }
}
// the texels of cls (s x s) within r steps of a 0 (4-neighbours, repeat wrap), into S.out
static int rim(const Atlas& S, const u8* cls, int s, int r) {
  int n = 0; u8 *cur = S.cur, *nx = S.nx; memcpy(cur, cls, s * s);
  for (int k = 0; k < r; k++) { memcpy(nx, cur, s * s);
    for (int Y = 0; Y < s; Y++) { const u8 *c = cur + Y * s, *u = cur + ((Y + 1) % s) * s, *d = cur + ((Y + s - 1) % s) * s; for (int X = 0; X < s; X++) if (c[X] && !(c[X + 1 < s ? X + 1 : 0] & c[X ? X - 1 : s - 1] & u[X] & d[X])) { nx[Y * s + X] = 0; S.out[n++] = Y * s + X; } }
    u8* t = cur; cur = nx; nx = t; }
  return n;
}
static bool bar(const u8* w, int s, int p, int b) { int X = p % s, Y = p / s; auto hit = [&](int dx, int dy) { for (int k = 1; k <= b; k++) if (w[((Y + dy * k + s) % s) * s + (X + dx * k + s) % s]) return true; return false; }; return (hit(1, 0) && hit(-1, 0)) || (hit(0, 1) && hit(0, -1)); }
static void rest(Atlas* Sp, int L, int c, int cut) {
  const Atlas& S = *Sp; const int N = S.n, NN = N * N; const double cz = S.codes[(S.ncell + c) * 4 + 2]; const bool selfLit = cz > 1.5 && cz < 3.5, glass = cz > 3.5, RK = S.nrm != 0; const u8 dark = enc(S, 0.015);
  if (!selfLit && !cut) {
    for (int p = 0; p < NN; p++) { S.win[p] = S.M[p] > 0.01; S.cls[p] = glass ? S.M[p] > 0.5 : !S.win[p]; }
    int n = rim(S, S.cls, N, glass ? S.rim0g : S.rim0); for (int i = 0; i < n; i++) { int p = S.out[i]; if (!glass && bar(S.win, N, p, 3)) continue; u8* o = S.arr + (L * NN + p) * 4; o[0] = o[1] = o[2] = dark; o[3] = glass ? 128 : S.edgeA; }
  }
  // (each level summed from the last one whose texels nest in its own; a 3 x 3 level under a 7 x 7 one: from level 0)
  Cell* sums[16]; i32* cuts[16];
  for (int li = 0; li < S.nmip; li++) {
    const int s = S.size[li]; const bool last = li == S.nmip - 1; const double f = (double)N / s, rf = RK && !glass && !selfLit ? S.far[li] : 1; u8* out = S.mip[li]; memset(S.cls, 0, s * s);
    Cell* C = sums[li] = S.cell + S.cellAt[li]; i32 *e = cuts[li] = S.edge + li * (N + 1), from[256]; int up = li; for (int i = 0; i <= s; i++) e[i] = (int)fl(i * f);
    while (--up >= 0) { const i32* q = cuts[up]; const int z = S.size[up]; int i = 0, k = 0; for (; i <= s; i++) { while (k < z && q[k] < e[i]) k++; if (q[k] != e[i]) break; from[i] = k; } if (i > s) break; }
    for (int Y = 0; Y < s; Y++) for (int X = 0; X < s; X++) {
      Cell c = {};
      if (up >= 0) { const int z = S.size[up]; for (int y = from[Y]; y < from[Y + 1]; y++) for (int x = from[X]; x < from[X + 1]; x++) c.add(sums[up][y * z + x]); }
      else for (int y = e[Y]; y < e[Y + 1]; y++) for (int x = e[X]; x < e[X + 1]; x++) {
        const int p = y * N + x; const double m = S.M[p]; const float* b = S.bl + p * 3; c.cn++; c.sm += m; c.sa += S.A[p];
        if (m <= 0.01) { const float* w = S.wl + p * 3; c.st += S.T[p]; c.sw++; for (int j = 0; j < 3; j++) { c.wall[j] += w[j]; c.b[j] += b[j]; } } else for (int j = 0; j < 3; j++) c.win[j] += b[j];
      }
      C[Y * s + X] = c; const int cn = c.cn, sw = c.sw, nw = RK ? cn - sw : 0;
      u8* o = out + ((L * s + Y) * s + X) * 4; double W = c.sm / cn;
      if (last || selfLit || cut) { for (int j = 0; j < 3; j++) o[j] = enc(S, (c.b[j] + c.win[j] * rf) / cn); o[3] = (u8)jround(255 * c.sa / cn); continue; }
      if (W >= (glass ? 0.5 : S.winT) || !sw) { if (nw && !glass) for (int j = 0; j < 3; j++) o[j] = enc(S, c.win[j] * rf / nw); else o[0] = o[1] = o[2] = enc(S, glass ? 0.09 : 0.015); o[3] = 0; S.cls[Y * s + X] = 1; }
      else { for (int j = 0; j < 3; j++) o[j] = enc(S, c.wall[j] / sw); o[3] = (u8)(128 + jround(127 * (c.st / sw))); }
    }
    if (selfLit || cut || last || s < S.rimMin) continue;
    if (!glass) for (int p = 0; p < s * s; p++) S.win[p] = !S.cls[p];
    int n = rim(S, glass ? S.cls : S.win, s, 1); for (int i = 0; i < n; i++) { int p = S.out[i]; if (!glass && bar(S.cls, s, p, 2)) continue; u8* o = out + (L * s * s + p) * 4; o[0] = o[1] = o[2] = dark; o[3] = glass ? 128 : S.edgeA; }
  }
}
// ---- the packed atlas (src/buildings.js packAtlas): the colour with the window and tint masks in its alpha
static void pack(const u8* col, const u8* d, int W, int H, u8* out) {
  for (int y = 0; y < H; y++) { const u8 *c = col + y * W * 4, *e = d + y * W * 4; u8* o = out + y * W * 4; for (int x = 0; x < W * 4; x += 4) { o[x] = c[x]; o[x + 1] = c[x + 1]; o[x + 2] = c[x + 2]; o[x + 3] = (u8)hi(0, lo(255, jround(127.5 + 0.5 * e[x + 1] - 0.5 * e[x]))); } }
}

// ---- all of it, from the stored pictures px texels a cell (nrm: the relief; 0: Low's have none), bottom row first. -> where each lies, in the arena: the packed atlas, the layers, the codes, the
// cells' table (as the full program reads it: a row of windows, a row of the rest), how wide a layer is, how many levels with the first, then the smaller levels
struct Baked { double packed, lean, codes, table, n, levels, mip[12]; };
// what a place's load still makes: the packed picture (High's roof furniture; pack: whether it is wanted) and the cells' table. The layers are stored (assets/walls/lean-*.ktx2, tools/bake/walls.py)
static float* tableOf() { float* table = anew<float>(cells::CELLS * 8); for (int c = 0; c < cells::CELLS; c++) for (int k = 0; k < 8; k++) table[((k >> 2) * cells::CELLS + c) * 4 + (k & 3)] = cells::CELL[c][k]; return table; }
EX(flat) Baked* flat(const u8* col, const u8* masks, int px, int pack_) { Baked* B = azero<Baked>(1); const int w = px * cells::ACROSS, high = px * cells::DOWN; if (pack_) { u8* packed = anew<u8>(w * high * 4); pack(col, masks, w, high, packed); B->packed = (double)(uptr)packed; } B->table = (double)(uptr)tableOf(); return B; }
EX(walls) Baked* walls(const u8* col, const u8* masks, const u8* nrm, int px) {
  static const double FAR[5] = {1, 0.55, 0.25, 0.1, 0.05}; Baked* B = azero<Baked>(1); const int w = px * cells::ACROSS, high = px * cells::DOWN, pad = (int)jround(px / 16.0), n = px - 2 * pad, late = n > 224; int levels = 1; /* (late: twice as fine, a level more till a wall is as small on the screen: its rooms fade one later) */ while (n >> levels) levels++;
  u8* packed = anew<u8>(w * high * 4); pack(col, masks, w, high, packed); float* table = tableOf();
  double* s2l = anew<double>(256); for (int i = 0; i < 256; i++) { const double x = i / 255.0; s2l[i] = x <= 0.04045 ? x / 12.92 : fpow((x + 0.055) / 1.055, 2.4); } u8* l2s = anew<u8>(4096); for (int i = 0; i < 4096; i++) { const double x = i / 4095.0; l2s[i] = (u8)jround(255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * fpow(x, 1 / 2.4) - 0.055)); }
  const int NL = cells::LAYERS, m = levels - 1; i32* size = anew<i32>(m); double* far = anew<double>(m); u8** mip = anew<u8*>(m); for (int k = 0; k < m; k++) { size[k] = n >> (k + 1); far[k] = FAR[k < late ? 0 : k - late < 5 ? k - late : 4]; mip[k] = anew<u8>(size[k] * size[k] * NL * 4); B->mip[k] = (double)(uptr)mip[k]; }
  Atlas S = {}; S.rs = (double)(px - 2 * pad) / n; S.bandV = 0.15; S.reliefK = 0.7; S.reliefUp = 0.85; S.reliefLeft = 0.4; S.winT = 0.4; S.s2l = s2l; S.l2s = l2s; S.src = packed; S.cutA = col; S.nrm = nrm; S.codes = table; S.arr = anew<u8>(n * n * NL * 4); S.lc = azero<float>(cells::CELLS * 8); S.mip = mip; S.size = size; S.far = far; /* (bandV: a band's piece reads this share of a floor, about its height) */
  S.w = w; S.n = n; S.cp = px; S.pd = pad; S.nmip = m; S.ncell = S.cells = cells::CELLS; S.rim0 = 1; S.rim0g = 2; S.rimMin = 7; S.edgeA = 96; S.awn = 0; begin(&S); /* (rims: a texel wide, a pane's two; none on levels under 7 texels; 96: a quarter of a window's light) */
  for (int l = 0; l < NL; l++) { const bool own = l < cells::CELLS; const int c = own ? l : cells::EXTRAS[l - cells::CELLS].cell; const float kind = table[(cells::CELLS + c) * 4 + 2]; const bool cut = own && (c == cells::FRAME || c == cells::RAIL_WOOD || c == cells::RAIL_IRON); const int any = base(&S, l, own ? 0 : cells::EXTRAS[l - cells::CELLS].kind, c, cut); if (any && S.nrm && !cut && kind <= 1.5) { const int as = own ? 0 : cells::EXTRAS[l - cells::CELLS].kind; rooms(&S, l, c, kind > 0.5 ? as >= cells::CLOTHES ? 1 + as : 1 : 0); } rest(&S, l, c, cut); }
  B->packed = (double)(uptr)packed; B->lean = (double)(uptr)S.arr; B->codes = (double)(uptr)S.lc; B->table = (double)(uptr)table; B->n = n; B->levels = levels; return B;
}
