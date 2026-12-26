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
#include "unpack.h"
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
// a stored model's array put together at o (src/partModels.js): 1, or 0: its bytes are not whole
EX(unpack) int unpack(const u8* s, int bytes, int n, int kind, u8* o) { return packed::unpack(s, bytes, n, kind, o); }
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
