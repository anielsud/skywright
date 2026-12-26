// What every kernel module (kern/*.cpp) shares. Plain loops over numbers in the module's own memory: no imports, no threads, so
// every thread has its own instance.
#pragma once
typedef unsigned int u32; typedef unsigned short u16; typedef unsigned char u8; typedef signed char i8; typedef short i16;
// Where a module runs (game/ARCHITECTURE.md). In a browser: its own memory, from the end of its data, grown as needed. Anywhere else (a phone, the
// Mac in tests) every module is linked into one program (kern/native/build.sh) and asks the system for its memory a piece at a time, zero like a browser's.
// There a thread is what a worker is in a browser: a job module's globals, its heap and arena among them, are each thread's own (kern/native/module.py makes
// them so as it is built: nothing is written here, and none can be forgotten). So what a job made lies in the memory of the thread that ran it, till that
// thread's next job: whoever wants it copies it out before, and never frees it (hfree) from another thread. uptr / iptr: an address as a number.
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
#ifndef LENT_MEMORY
#define LENT_MEMORY
#endif
#include <sys/mman.h>
#define EX(name) __attribute__((visibility("default"), used)) extern "C"
typedef unsigned long long uptr; typedef long long iptr;
// the pieces this thread has of the system, last first. A thread that ends gives them back (memEnd), and has no more to do with the module
struct SysPiece { SysPiece* next; uptr n; }; static SysPiece* memAll = 0;
static uptr memMore(uptr n) { n += 16; void* p = mmap(0, n, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANON | MAP_NORESERVE, -1, 0); if (p == MAP_FAILED) return 0; SysPiece* q = (SysPiece*)p; q->next = memAll; q->n = n; memAll = q; return (uptr)p + 16; }
static void __attribute__((unused)) memLess(uptr b) { for (SysPiece** w = &memAll; *w; w = &(*w)->next) if ((uptr)*w + 16 == b) { SysPiece* q = *w; *w = q->next; munmap(q, q->n); return; } } // (one of them given back)
EX(memEnd) void memEnd() { while (memAll) { SysPiece* q = memAll; memAll = q->next; munmap(q, q->n); } }
// (a small module without a heap, kern/mesh.cpp and paint.cpp: one stretch of addresses, real memory only where it's touched)
static const uptr HEAP_ROOM = 1ull << 30;
EX(heap) uptr heap() { static uptr at = 0; if (!at && !(at = memMore(HEAP_ROOM))) __builtin_trap(); return at; }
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
