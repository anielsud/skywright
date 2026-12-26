// A piece of the far city's file (farcity.bin.gz) once unzipped, made into the words kern/horizon.h makes meshes of: a tile's low boxes, its tall ones,
// or a relief group. In the file a piece is its columns, one after another, each number's low bytes and then its high ones (what zips small); written by
// tools/bake/farPack.mjs, which says what each column is. The relief's walls are in the order of a walk along its tops (every edge a wall can stand on, once),
// so where one stands and how high it is come from the tops here: in the file are only a wall's foot where nothing stands beside it, its length where the walk
// has it wrong, and its colour. A piece that isn't what the header says of it is refused, never read or written past its ends.
#pragma once
#include "mem.h"
#include "simd.h"
namespace farPack {
enum { BOX = 21, TOP = 9, WALL = 5, SIDE = 64, NONE = -32768 }; // (bytes a box, a top, a wall; most cells a group's side; no top)
static inline int two(const u8* p, int n, int i) { return p[i] | p[n + i] << 8; } // (column p of n numbers)
static inline int zig(int v) { return (v >> 1) ^ -(v & 1); }
static inline i16 roof(int a, int b) { const int g = a & 63, r = ((a >> 8) + (g >> 1)) & 31, l = (b + (g >> 1)) & 31; return (i16)(r << 11 | g << 5 | l); } // (565 colours: green, and red and blue by how far from half of it)
// n boxes; of them: how many the first and each class after it has (each class's steps start anew); wall: the colours of walls, nw of them
static bool boxes(const u8* s, const i32* of, int classes, const u16* wall, int nw, i16* o) {
  int n = 0; for (int c = 0; c < classes; c++) n += of[c]; const u8* C[11]; for (int c = 0; c < 11; c++) C[c] = s + (uptr)c * 2 * n;
  for (int c = 0, i = 0; c < classes; c++) { int x = 0, z = 0, g = 0; for (const int e = i + of[c]; i < e; i++, o += 10) {
    x += zig(two(C[0], n, i)); z += zig(two(C[1], n, i)); g += zig(two(C[5], n, i)); const int w = two(C[8], n, i); if (w >= nw) return false;
    o[0] = (i16)(x * 2); o[1] = (i16)(z * 2); o[2] = (i16)(two(C[2], n, i) * 2); o[3] = (i16)(two(C[3], n, i) * 2); o[4] = (i16)(C[4][i] << 6 | C[4][n + i]); // (25 cm in the file, 1/8 m here)
    o[5] = (i16)g; o[6] = (i16)two(C[6], n, i); o[7] = (i16)two(C[7], n, i); o[8] = (i16)wall[w]; o[9] = roof(two(C[9], n, i), C[10][i]); } }
  return true;
}
// where in a row of side cells one stands higher than what is beside it (a bit a cell)
static inline u64 higher(const i16* y, const i16* by, int side) {
  u64 m = 0;
#ifdef __wasm__
  for (int i = 0; i < side; i += 8) m |= (u64)(u32)wasm_i16x8_bitmask(wasm_i16x8_gt(wasm_v128_load(y + i), wasm_v128_load(by + i))) << i;
#else
  for (int i = 0; i < side; i++) m |= (u64)(y[i] > by[i]) << i;
#endif
  return side < 64 ? m & ((1ull << side) - 1) : m;
}
// nT tops and nW walls of a group of side x side cells, its heights in steps of hq
static bool relief(const u8* s, int nT, int nW, int side, int hq, const u16* wall, int nw, i16* o) {
  enum { M = SIDE + 8 }; static i16 G[2][(SIDE + 2) * M]; static u16 seen[SIDE * SIDE]; static u64 full[SIDE + 1]; if (side < 1 || side > SIDE) return false; // (G: the heights, a border of nothing round them: row by row, and column by column; full: which cells of a row have a top)
  const v128_t none = wasm_i16x8_splat(NONE); for (int q = 0; q < 2; q++) for (int i = 0; i < (SIDE + 2) * M; i += 8) wasm_v128_store(G[q] + i, none); memset(seen, 0, sizeof seen); const u64 past = side < 64 ? ~0ull << side : 0; for (int j = 0; j < side; j++) full[j] = past;
  const u8 *W = s + 2 * nT, *D = W + nT, *H = D + nT, *A = H + 2 * nT, *B = A + 2 * nT; int h = 0, j = 0, from = 0;
  for (int t = 0; t < nT; t++, o += 6) { // (a top starts at the first cell none has yet, or as many of those later as it says)
    int skip = two(s, nT, t), i; for (;;) { if (j >= side) return false; u64 e = from < 64 ? ~full[j] & (~0ull << from) : 0; for (; e && skip; skip--) e &= e - 1; if (e) { i = __builtin_ctzll(e); break; } j++; from = 0; } from = i;
    const int w = W[t], d = D[t]; if (i + w > side || j + d > side || !w || !d) return false; const u64 m = (w < 64 ? (1ull << w) - 1 : ~0ull) << i;
    h += zig(two(H, nT, t)); const i16 y = (i16)(h * hq); for (int b = 0; b < d; b++) { full[j + b] |= m; i16* g = G[0] + (j + b + 1) * M + i + 1; for (int a = 0; a < w; a++) g[a] = y; }
    for (int a = 0; a < w; a++) { i16* g = G[1] + (i + a + 1) * M + j + 1; for (int b = 0; b < d; b++) g[b] = y; }
    o[0] = (i16)i; o[1] = (i16)j; o[2] = (i16)w; o[3] = (i16)d; o[4] = y; o[5] = roof(two(A, nT, t), B[t]);
  }
  const u8 *N = s + (uptr)nT * TOP, *Y = N + nW, *K = Y + 2 * nW; int q = 0;
  for (int f = 0; f < 4; f++) { const i16* R = G[f < 2] + M + 1; const int by = f & 1 ? -M : M; // (facing +x, -x, +z, -z: a row here is a line of cells along such walls)
    for (int a = 0; a < side; a++, R += M) for (u64 e = higher(R, R + by, side); e;) {
      const int b = __builtin_ctzll(e); const i16 y = R[b], y0 = R[b + by]; if (q == nW) return false;
      int n = 1; while (b + n < side && R[b + n] == y && R[b + n + by] == y0) n++; n += zig(N[q]); if (n < 1 || b + n > side) return false; e = b + n < 64 ? e & (~0ull << (b + n)) : 0;
      u16& c = seen[f < 2 ? b * side + a : a * side + b]; const int t = two(K, nW, q); if (t) c = (u16)t; if (!c || c > nw) return false; // (0: the colour that cell's last wall had)
      o[0] = (i16)f; o[1] = (i16)(f < 2 ? a : b); o[2] = (i16)(f < 2 ? b : a); o[3] = (i16)n; o[4] = (i16)(y0 != NONE ? y0 : y - two(Y, nW, q) * hq); o[5] = y; o[6] = (i16)wall[c - 1]; o += 7; q++;
    } }
  return q == nW;
}
}
