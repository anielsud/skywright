#pragma once
#include "simd.h"
// n numbers of b bytes kept with all their first bytes first, then all their second... (src/partModels.js, tools/models/rooms.mjs), put together at o; corners: each a step from the one three before
static void plaitOut(const u8* s, int n, int b, int corners, u8* o) {
  if (b == 4) { int i = 0; for (; i + 16 <= n; i += 16) { const v128_t A = wasm_v128_load(s + i), B = wasm_v128_load(s + n + i), C = wasm_v128_load(s + 2 * n + i), D = wasm_v128_load(s + 3 * n + i);
      const v128_t l = wasm_i8x16_shuffle(A, B, 0, 16, 1, 17, 2, 18, 3, 19, 4, 20, 5, 21, 6, 22, 7, 23), h = wasm_i8x16_shuffle(A, B, 8, 24, 9, 25, 10, 26, 11, 27, 12, 28, 13, 29, 14, 30, 15, 31), m = wasm_i8x16_shuffle(C, D, 0, 16, 1, 17, 2, 18, 3, 19, 4, 20, 5, 21, 6, 22, 7, 23), k = wasm_i8x16_shuffle(C, D, 8, 24, 9, 25, 10, 26, 11, 27, 12, 28, 13, 29, 14, 30, 15, 31);
      u8* q = o + i * 4; wasm_v128_store(q, wasm_i16x8_shuffle(l, m, 0, 8, 1, 9, 2, 10, 3, 11)); wasm_v128_store(q + 16, wasm_i16x8_shuffle(l, m, 4, 12, 5, 13, 6, 14, 7, 15)); wasm_v128_store(q + 32, wasm_i16x8_shuffle(h, k, 0, 8, 1, 9, 2, 10, 3, 11)); wasm_v128_store(q + 48, wasm_i16x8_shuffle(h, k, 4, 12, 5, 13, 6, 14, 7, 15)); }
    for (; i < n; i++) for (int k = 0; k < 4; k++) o[i * 4 + k] = s[k * n + i]; }
  else for (int k = 0; k < b; k++) for (int i = 0; i < n; i++) o[i * b + k] = s[k * n + i];
  if (corners && b == 2) { u16* x = (u16*)o; for (int i = 3; i < n; i++) x[i] += x[i - 3]; } else if (corners && b == 4) { u32* x = (u32*)o; for (int i = 3; i < n; i++) x[i] += x[i - 3]; }
}
