// What every kernel module (kern/*.cpp) shares. Plain loops over numbers in the module's own memory: no imports, no threads, so
// every thread has its own instance.
#pragma once
typedef unsigned int u32; typedef unsigned short u16; typedef unsigned char u8; typedef signed char i8; typedef short i16;
// Where a module runs (game/ARCHITECTURE.md). In a browser: its own memory, from the end of its data, grown as needed. Anywhere else (a phone, the
// Mac in tests): a stretch of addresses set aside for it, real memory only where it's touched, zero like a browser's. uptr / iptr: an address as a number.
// LENT_MEMORY (kern/game.cpp): in a browser, a guest in another module's memory, the renderer's: wherever it's put, its heap in pieces asked of its
// host (src/lentK.js), so that what it makes is read where it lies.
#ifdef __wasm__
#define EX(name) __attribute__((export_name(#name))) extern "C"
typedef unsigned int uptr; typedef int iptr;
#ifndef LENT_MEMORY
extern "C" unsigned char __heap_base;
EX(heap) uptr heap() { return ((uptr)&__heap_base + 15) & ~15u; }
static bool memTo(uptr e) { const uptr have = (uptr)__builtin_wasm_memory_size(0) << 16; return e <= have || __builtin_wasm_memory_grow(0, (e - have + 65535) >> 16) != (unsigned long)-1; }
#endif
#else
#undef LENT_MEMORY
#include <sys/mman.h>
#define EX(name) __attribute__((visibility("default"), used)) extern "C"
typedef unsigned long long uptr; typedef long long iptr;
static const uptr HEAP_ROOM = 1ull << 32;
EX(heap) uptr heap() { static uptr at = 0; if (!at) { void* p = mmap(0, HEAP_ROOM, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANON | MAP_NORESERVE, -1, 0); if (p == MAP_FAILED) __builtin_trap(); at = (uptr)p; } return at; }
static bool memTo(uptr e) { return e <= heap() + HEAP_ROOM; }
#endif
static const double INF = __builtin_inf();
static inline double lo(double a, double b) { return b < a ? b : a; }
static inline double hi(double a, double b) { return b > a ? b : a; }
static inline double ab(double x) { return __builtin_fabs(x); }
// V8's Math.hypot (builtins/math.tq): scaled by the largest, the squares summed with Kahan's compensation
static double hyp(const double* v, int n) {
  double m = 0; for (int i = 0; i < n; i++) { double a = ab(v[i]); if (a > m) m = a; }
  if (m == 0) return 0;
  double s = 0, c = 0; for (int i = 0; i < n; i++) { double q = ab(v[i]) / m, d = q * q - c, p = s + d; c = (p - s) - d; s = p; }
  return __builtin_sqrt(s) * m;
}
