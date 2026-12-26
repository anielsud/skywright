// A stored model's array, put together again: src/modelPack.js says how each way is laid out (packed by tools/models/squeeze.mjs).
#pragma once
#include "simd.h"
#include "mem.h"
namespace packed {
enum { PLAIN, STEPS, GRID, TABLE, ONE, UNIT };
static const int WIDTH[6] = {4, 2, 4, 8, 1, 1}, GRID_LOW = -(1 << 23); // (bytes a number, by kind; the grid's nought with a minus)
static inline u32 back(u32 v) { return (v >> 1) ^ (0u - (v & 1)); }
static inline u32 word(const u8* s) { u32 v; memcpy(&v, s, 4); return v; }
// n numbers of b bytes kept with all their first bytes first, then all their second..., put together at o
static void plait(const u8* s, int n, int b, u8* o) {
  if (b == 4) { int i = 0; for (; i + 16 <= n; i += 16) { const v128_t A = wasm_v128_load(s + i), B = wasm_v128_load(s + n + i), C = wasm_v128_load(s + 2 * n + i), D = wasm_v128_load(s + 3 * n + i);
      const v128_t l = wasm_i8x16_shuffle(A, B, 0, 16, 1, 17, 2, 18, 3, 19, 4, 20, 5, 21, 6, 22, 7, 23), h = wasm_i8x16_shuffle(A, B, 8, 24, 9, 25, 10, 26, 11, 27, 12, 28, 13, 29, 14, 30, 15, 31), m = wasm_i8x16_shuffle(C, D, 0, 16, 1, 17, 2, 18, 3, 19, 4, 20, 5, 21, 6, 22, 7, 23), k = wasm_i8x16_shuffle(C, D, 8, 24, 9, 25, 10, 26, 11, 27, 12, 28, 13, 29, 14, 30, 15, 31);
      u8* q = o + i * 4; wasm_v128_store(q, wasm_i16x8_shuffle(l, m, 0, 8, 1, 9, 2, 10, 3, 11)); wasm_v128_store(q + 16, wasm_i16x8_shuffle(l, m, 4, 12, 5, 13, 6, 14, 7, 15)); wasm_v128_store(q + 32, wasm_i16x8_shuffle(h, k, 0, 8, 1, 9, 2, 10, 3, 11)); wasm_v128_store(q + 48, wasm_i16x8_shuffle(h, k, 4, 12, 5, 13, 6, 14, 7, 15)); }
    for (; i < n; i++) for (int k = 0; k < 4; k++) o[i * 4 + k] = s[k * n + i]; }
  else for (int k = 0; k < b; k++) for (int i = 0; i < n; i++) o[i * b + k] = s[k * n + i];
}
// a table at s (e: where the bytes end), its values: how many, or -1; s: past it
static i64 table(const u8*& s, const u8* e, const u32*& t) {
  if (e - s < 4) return -1; const u32 k = word(s); if (k > 65536 || (u32)(e - s - 4) < k * 4) return -1; u32* w = anew<u32>(k + 1); plait(s + 4, k, 4, (u8*)w); for (u32 i = 1; i < k; i++) w[i] += w[i - 1]; s += 4 + k * 4; t = w; return k;
}
// n numbers of a kind (src/modelPack.js KIND) at o, from `bytes` bytes at s; false: they are not whole. (Its tables: the job's own room)
static bool unpack(const u8* s, int bytes, int n, int kind, void* out) {
  if (bytes < 2 || kind < 0 || kind > 5 || n < 0) return false; const u8* e = s + bytes; const int b = WIDTH[kind], how = s[0], z = s[1], size = bytes - 2; s += 2;
  if (how == PLAIN) { if (size != n * b) return false; if (b == 1) memcpy(out, s, n); else plait(s, n, b, (u8*)out); return true; }
  if (!z || n % z) return false; const int m = n / z; u32* w = (u32*)out;
  if (how == STEPS) {
    if (!kind || b > 4 || size != n * b) return false;
    for (int c = 0; c < z; c++) { const u8* f = s + c * m; u32 v = 0;
      if (b == 1) { u8* q = (u8*)out + c; for (int i = 0; i < m; i++, q += z) *q = (u8)(v += back(f[i])); } else if (b == 2) { u16* q = (u16*)out + c; for (int i = 0; i < m; i++, q += z) *q = (u16)(v += back(f[i] | f[n + i] << 8)); }
      else { u32* q = w + c; for (int i = 0; i < m; i++, q += z) *q = v += back(f[i] | f[n + i] << 8 | f[2 * n + i] << 16 | (u32)f[3 * n + i] << 24); } }
    return true;
  }
  if (kind) return false; float* x = (float*)out;
  if (how == GRID) {
    if (size != n * 3) return false;
    for (int c = 0; c < z; c++) { const u8* f = s + c * m; u32 v = 0; float* q = x + c; for (int i = 0; i < m; i++, q += z) { v += back(f[i] | f[n + i] << 8 | f[2 * n + i] << 16); const i32 k = (i32)(v << 8) >> 8; *q = k == GRID_LOW ? -0.f : (float)k * (1 / 2048.f); } }
    return true;
  }
  const u32* t = 0; i64 k = 0;
  if (how == UNIT) {
    if (z != 3 || (k = table(s, e, t)) < 0 || e - s != m * 11) return false; const u8 *g = s + 2 * m, *sg = s + 4 * m, *r = s + 7 * m;
    for (int i = 0; i < m; i++) {
      const u32 a = s[i] | g[i] << 8, c = s[m + i] | g[m + i] << 8; if (a >= k || c >= k) return false; u32* q = w + i * 3; q[0] = t[a] | (u32)sg[i] << 31; q[1] = t[c] | (u32)sg[m + i] << 31;
      const double X = x[i * 3], Y = x[i * 3 + 1], d = 1 - X * X - Y * Y; const float p = (float)__builtin_sqrt(d > 0 ? d : 0); q[2] = (word((const u8*)&p) + back(r[i] | r[m + i] << 8 | r[2 * m + i] << 16 | (u32)r[3 * m + i] << 24)) | (u32)sg[2 * m + i] << 31;
    }
    return true;
  }
  if (how != TABLE && how != ONE) return false;
  for (int c = 0; c < z; c++) {
    if ((how == TABLE || !c) && (k = table(s, e, t)) < 0) return false; if (e - s < 2 * m) return false; const u8* g = s + m; u32 v = 0, *q = w + c;
    for (int i = 0; i < m; i++, q += z) { v = (v + back(s[i] | g[i] << 8)) & 65535; if (v >= k) return false; *q = t[v]; } s += 2 * m;
  }
  return s == e;
}
}
