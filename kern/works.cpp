// The vehicle works (src/worksK.js): all that makes a vehicle of its parts, in one memory, so that a shape is put there once and each step has it from
// the one before where it lies. join.h: the parts' skins joined; fit.cpp: what joins them up and stands on them; cut.cpp: other parts kept out of its
// cabins; vehicle.cpp: its pieces gathered and painted for the renderer; build/tree.h: the tree they hang on; simplify.cpp: thinned for further off. A guest in the renderer's memory (src/lentK.js): what's to
// be drawn is read where it lies too. The cabin's light (cabin.cpp) isn't here: tens of megabytes for a moment, in a memory of its own.
// optimise: -O2
#define SHARED_HEAP
#define LENT_MEMORY
#include "simd.h"
#include "mem.h"
#include "pen.h"
#include "fit.h"
#include "join.h"
#include "fit.cpp"
namespace cutting {
#include "cut.cpp"
}
namespace painting {
#include "vehicle.cpp"
#include "tree.cpp"
}
namespace thinning {
#include "simplify.cpp"
}
EX(room) void* room(int n) { return aalloc(n); }
// n bytes at p (a job's own, gone at the next one) to stay: a shape's
EX(stay) void* stay(const void* p, int n) { void* q = halloc(n); memcpy(q, p, n); return q; }
// n corners at p to stay, 16 bits each
EX(narrow) u16* narrow(const u32* p, int n) { u16* o = (u16*)halloc(n * 2); int i = 0; for (; i + 8 <= n; i += 8) wasm_v128_store(o + i, wasm_u16x8_narrow_i32x4(wasm_v128_load(p + i), wasm_v128_load(p + i + 4))); for (; i < n; i++) o[i] = (u16)p[i]; return o; }
// attributes side by side, `size` floats a vertex; one of them (z numbers from the at'th) out again, to stay
EX(weave) float* weave(const painting::Attr* A, int na, int nv, int size) {
  float* o = anew<float>(nv * size); int at = 0;
  for (int k = 0; k < na; k++) { const painting::Attr& a = A[k]; const int z = a.w; if (!a.type) { const float* s = (const float*)a.p; for (int i = 0; i < nv; i++) for (int c = 0; c < z; c++) o[i * size + at + c] = s[i * z + c]; } else for (int i = 0; i < nv; i++) for (int c = 0; c < z; c++) o[i * size + at + c] = (float)painting::rd(a, i, c); at += z; } return o;
}
EX(unweave) float* unweave(const float* s, int nv, int size, int at, int z) { float* o = (float*)halloc(nv * z * 4); for (int i = 0; i < nv; i++) for (int c = 0; c < z; c++) o[i * z + c] = s[i * size + at + c]; return o; }
// n numbers of b bytes kept with all their first bytes first, then all their second... (src/partModels.js), put together at o; corners: each a step from the one three before
EX(plait) void plait(const u8* s, int n, int b, int corners, u8* o) {
  if (b == 4) { int i = 0; for (; i + 16 <= n; i += 16) { const v128_t A = wasm_v128_load(s + i), B = wasm_v128_load(s + n + i), C = wasm_v128_load(s + 2 * n + i), D = wasm_v128_load(s + 3 * n + i);
      const v128_t l = wasm_i8x16_shuffle(A, B, 0, 16, 1, 17, 2, 18, 3, 19, 4, 20, 5, 21, 6, 22, 7, 23), h = wasm_i8x16_shuffle(A, B, 8, 24, 9, 25, 10, 26, 11, 27, 12, 28, 13, 29, 14, 30, 15, 31), m = wasm_i8x16_shuffle(C, D, 0, 16, 1, 17, 2, 18, 3, 19, 4, 20, 5, 21, 6, 22, 7, 23), k = wasm_i8x16_shuffle(C, D, 8, 24, 9, 25, 10, 26, 11, 27, 12, 28, 13, 29, 14, 30, 15, 31);
      u8* q = o + i * 4; wasm_v128_store(q, wasm_i16x8_shuffle(l, m, 0, 8, 1, 9, 2, 10, 3, 11)); wasm_v128_store(q + 16, wasm_i16x8_shuffle(l, m, 4, 12, 5, 13, 6, 14, 7, 15)); wasm_v128_store(q + 32, wasm_i16x8_shuffle(h, k, 0, 8, 1, 9, 2, 10, 3, 11)); wasm_v128_store(q + 48, wasm_i16x8_shuffle(h, k, 4, 12, 5, 13, 6, 14, 7, 15)); }
    for (; i < n; i++) for (int k = 0; k < 4; k++) o[i * 4 + k] = s[k * n + i]; }
  else for (int k = 0; k < b; k++) for (int i = 0; i < n; i++) o[i * b + k] = s[k * n + i];
  if (corners && b == 2) { u16* x = (u16*)o; for (int i = 3; i < n; i++) x[i] += x[i - 3]; } else if (corners && b == 4) { u32* x = (u32*)o; for (int i = 3; i < n; i++) x[i] += x[i - 3]; }
}
#include "build/model.h"
#include "build/tree.h"
#include "build/lamps.h"
// how much this module's heap has been given in all: past a size, what's made next is made in another (worksK.js)
EX(given) u32 given() {
#ifdef LENT_MEMORY
  return hAll;
#else
  return (u32)(hTop - heap());
#endif
}
