// The larger modules' memory (kern/ground.cpp, kern/layout.cpp): a heap for what stays between calls (grids, chunks), an
// arena for one job's working arrays (reset at the next job: nothing freed one by one), growable arrays and a number-keyed
// hash over it. No imports: the memory grows itself.
#pragma once
#define IMPORT(n) __attribute__((import_module("env"), import_name(#n))) extern "C" /* (a call out to the page) */
#include "common.h"
#ifdef __wasm__
IMPORT(clock) double p_clock(); // (the time, ms: what stops when its share of a frame is used up asks it)
#else
extern "C" double p_clock(); // (kern/native/host.cpp)
#endif
typedef int i32; typedef unsigned long long u64; typedef long long i64;
#ifdef __wasm__
// ("memory": reads and writes mustn't be moved past these)
extern "C" void* memcpy(void* d, const void* s, unsigned long n) { u8* a = (u8*)d; const u8* b = (const u8*)s; asm volatile("local.get %0\n local.get %1\n local.get %2\n memory.copy 0, 0" :: "r"(a), "r"(b), "r"(n) : "memory"); return d; }
extern "C" void* memset(void* d, int c, unsigned long n) { asm volatile("local.get %0\n local.get %1\n local.get %2\n memory.fill 0" :: "r"(d), "r"(c), "r"(n) : "memory"); return d; }
extern "C" void* memmove(void* d, const void* s, unsigned long n) { return memcpy(d, s, n); }
#else
#include <string.h>
#endif

// ---- the heap: blocks { size, free } in address order, neighbours joined on free; the free ones also in lists by size (a
// power of two each), so that finding one doesn't walk every block there is
// (in a module with places in it (MANY_HEAPS: kern/here.h) there is more than one heap: the session's, HOME, and each place's, given back whole when the place is left. MEM: the one things are
// made in now. A block says whose it is, so it can be freed whichever that is)
#ifdef MANY_HEAPS
struct Blk { u32 n, free : 1, heap : 31; uptr prev; }; // (n: the bytes after this header, 16 at least; prev: the block before, 0 none; heap: its number in WHOSE)
#else
struct Blk { u32 n, free; uptr prev; }; // (n: the bytes after this header, 16 at least; prev: the block before, 0 none)
#endif
struct Gap { uptr next, last; }; // (a free block's place in its list: in its own first bytes)
#ifdef LENT_MEMORY
// (its heap, or any module's outside a browser: pieces the host gives, each one free block with an end mark after it, never free; none given back till the module goes)
#ifdef __wasm__
extern "C" __attribute__((import_module("env"), import_name("more"))) uptr p_more(u32);
#else
static uptr p_more(u32 n) { return memMore(n); }
#endif
#ifdef MANY_HEAPS
#ifdef __wasm__
IMPORT(less) void p_less(uptr); // (a piece given back)
#else
static void p_less(uptr b) { memLess(b); }
#endif
struct Slab;
struct Heap { uptr last = 0, bin[32] = {}; u32 all = 0, has = 0, id = 0; uptr pieces = 0; Slab *first = 0, *cur = 0, *spare = 0; uptr at = 0, end = 0; }; // (pieces: the latest, each with the one before it in its first bytes; first..end: its arena)
static constinit Heap HOME; static Heap* MEM = &HOME; static const int MOST_HEAPS = 256; static Heap* WHOSE[MOST_HEAPS] = {&HOME};
static uptr hTop = ~(uptr)0;
#define hLast (MEM->last)
#define hAll (MEM->all)
#define hBin (MEM->bin)
#define hHas (MEM->has)
#define aFirst (MEM->first)
#define aCur (MEM->cur)
#define aAt (MEM->at)
#define aEnd (MEM->end)
#define aSpare (MEM->spare)
struct InHeap { Heap* was; InHeap(Heap* h) : was(MEM) { MEM = h; } ~InHeap() { MEM = was; } }; // (made in another for a while)
struct AtHome : InHeap { AtHome() : InHeap(&HOME) {} };
#else
static uptr hTop = ~(uptr)0, hLast = 0; static u32 hAll = 0;
#endif
#else
static uptr hTop = 0, hLast = 0;
#endif
#ifndef LENT_MEMORY
static bool roomTo(uptr e) { u32 have = (u32)__builtin_wasm_memory_size(0) << 16; if (e <= have) return true; u32 k = (e - have + 65535) >> 16, more = (have >> 16) / 4; if (more > 512) more = 512; if (more > k) k = more; return __builtin_wasm_memory_grow(0, k) != (unsigned long)-1 || __builtin_wasm_memory_grow(0, (e - have + 65535) >> 16) != (unsigned long)-1; }
#endif
#ifndef MANY_HEAPS
static uptr hBin[32]; static u32 hHas = 0; // (hHas: which lists hold any)
struct AtHome { AtHome() {} };
#endif
static inline Gap* gapOf(uptr b) { return (Gap*)(b + 16); }
static inline int binOf(u32 n) { return 31 - __builtin_clz(n); }
static void gapIn(uptr b) { const int k = binOf(((Blk*)b)->n); Gap* g = gapOf(b); g->last = 0; g->next = hBin[k]; if (hBin[k]) gapOf(hBin[k])->last = b; hBin[k] = b; hHas |= 1u << k; ((Blk*)b)->free = 1; }
static void gapOut(uptr b) { const int k = binOf(((Blk*)b)->n); Gap* g = gapOf(b); if (g->next) gapOf(g->next)->last = g->last; if (g->last) gapOf(g->last)->next = g->next; else if (!(hBin[k] = g->next)) hHas &= ~(1u << k); ((Blk*)b)->free = 0; }
#ifdef LENT_MEMORY
static uptr hMore(u32 n) { u32 z = hAll / 4; z = z < (1u << 18) ? 1u << 18 : z > (8u << 20) ? 8u << 20 : z & ~15u; if (z < n) z = n; 
#ifdef MANY_HEAPS
  uptr b = p_more(z + 48); if (!b) __builtin_trap(); *(uptr*)b = MEM->pieces; MEM->pieces = b; b += 16;
#else
  const uptr b = p_more(z + 32); if (!b) __builtin_trap();
#endif
  hAll += z; Blk *B = (Blk*)b, *E = (Blk*)(b + 16 + z); B->n = z; B->prev = 0; E->n = 0; E->free = 0; E->prev = b;
#ifdef MANY_HEAPS
  B->heap = E->heap = MEM->id;
#endif
  gapIn(b); return b; }
#endif
#ifdef MANY_HEAPS
static inline void hSame(Blk* a, const Blk* b) { a->heap = b->heap; }
#else
static inline void hSame(Blk*, const Blk*) {}
#endif
static __attribute__((noinline)) void* halloc(u32 n) {
  n = n < 16 ? 16 : (n + 15) & ~15u;
#ifndef LENT_MEMORY
  if (!hTop) hTop = heap();
#endif
  const int k = binOf(n); uptr b = hBin[k];
  for (int t = 0; b && ((Blk*)b)->n < n; t++) b = t < 32 ? gapOf(b)->next : 0; // (its own size's list: not every one is big enough; any in a bigger one's is)
  if (!b) { const u32 up = k < 31 ? hHas & ~((2u << k) - 1) : 0; if (up) b = hBin[__builtin_ctz(up)]; }
#ifdef LENT_MEMORY
  if (!b) b = hMore(n);
#endif
  if (b) { gapOut(b); Blk* B = (Blk*)b; if (B->n >= n + 64) { const uptr c = b + 16 + n; Blk* C = (Blk*)c; C->n = B->n - n - 16; C->prev = b; hSame(C, B); const uptr d = c + 16 + C->n; if (d < hTop) ((Blk*)d)->prev = c; else hLast = c; B->n = n; gapIn(c); } return (void*)(b + 16); }
#ifdef LENT_MEMORY
  __builtin_trap();
#else
  b = hTop; if (!roomTo(b + 16 + n)) __builtin_trap(); Blk* B = (Blk*)b; B->n = n; B->free = 0; B->prev = hLast; hLast = b; hTop = b + 16 + n; return (void*)(b + 16);
#endif
}
static __attribute__((noinline)) void hfree(void* p) {
  if (!p) return; uptr b = (uptr)p - 16; Blk* B = (Blk*)b;
#ifdef MANY_HEAPS
  InHeap own(WHOSE[B->heap]);
#endif
  const uptr c = b + 16 + B->n; if (c < hTop && ((Blk*)c)->free) { gapOut(c); B->n += 16 + ((Blk*)c)->n; if (hLast == c) hLast = b; else ((Blk*)(b + 16 + B->n))->prev = b; }
  if (B->prev && ((Blk*)B->prev)->free) { const uptr a = B->prev; gapOut(a); ((Blk*)a)->n += 16 + B->n; if (hLast == b) hLast = a; else ((Blk*)(a + 16 + ((Blk*)a)->n))->prev = a; b = a; B = (Blk*)a; }
  if (hLast == b) { hTop = b; hLast = B->prev; } else gapIn(b);
}
#ifndef __wasm__
// (the pieces nothing is left in given back to the system)
#ifdef MANY_HEAPS
static void hTrim() { for (uptr* w = &MEM->pieces; *w;) { const uptr p = *w, b = p + 16; Blk* B = (Blk*)b; if (!B->free || ((Blk*)(b + 16 + B->n))->n) { w = (uptr*)p; continue; } gapOut(b); hAll -= B->n; *w = *(uptr*)p; memLess(p); } }
#else
static void hTrim() { for (SysPiece** w = &memAll; *w;) { SysPiece* q = *w; const uptr b = (uptr)q + 16; Blk* B = (Blk*)b; if (!B->free || ((Blk*)(b + 16 + B->n))->n) { w = &q->next; continue; } gapOut(b); hAll -= B->n; *w = q->next; munmap(q, q->n); } }
#endif
#endif
#ifdef MANY_HEAPS
// all of a heap given back at once, whatever is still in it; and how it stands: how many pieces, their bytes, blocks in use, their bytes
static void hWhole(Heap& h) { InHeap in(&h); for (uptr p = h.pieces; p;) { const uptr n = *(uptr*)p; p_less(p); p = n; } const u32 id = h.id; h = Heap(); h.id = id; }
static void hCount(const Heap& h, double* o) { o[0] = o[1] = o[2] = o[3] = 0; for (uptr p = h.pieces; p; p = *(uptr*)p) { o[0]++; for (const Blk* B = (const Blk*)(p + 16); B->n; B = (const Blk*)((uptr)B + 16 + B->n)) { o[1] += B->n + 16; if (!B->free) { o[2]++; o[3] += B->n; } } } }
#endif
// what there is one of for each place (kern/here.h has them all, and defines f), or in a module with no places in it, one: T& f()
#ifdef MANY_HEAPS
struct OnePlace;
#define OF_PLACE(T, f) static inline T& f();
#else
#define OF_PLACE(T, f) static T f##_; static inline T& f() { return f##_; }
#endif
EX(halloc) void* xhalloc(u32 n) { return halloc(n); }
EX(hfree) void xhfree(void* p) { hfree(p); }

// ---- the arena: slabs kept between jobs
struct Slab { Slab* next; u32 n; };
#ifndef MANY_HEAPS
static Slab *aFirst = 0, *aCur = 0; static uptr aAt = 0, aEnd = 0;
#endif
static void aOpen(Slab* s) { aCur = s; aAt = (uptr)s + 16; aEnd = (uptr)s + 16 + s->n; }
static void areset() { if (aFirst) aOpen(aFirst); }
static u32 __attribute__((unused)) aUsed() { u32 k = 0; for (Slab* s = aFirst; s && s != aCur; s = s->next) k += s->n; return aCur ? k + (u32)(aAt - (uptr)aCur) : k; } // (how much of it is in use)
static __attribute__((noinline)) void* aallocSlow(u32 n) {
  while (aCur && aCur->next) { aOpen(aCur->next); if (aAt + n <= aEnd) { void* p = (void*)aAt; aAt += n; return p; } }
  u32 z = n > (1u << 20) ? n : 1u << 20; Slab* s = (Slab*)halloc(z + 16); s->next = 0; s->n = z; if (aCur) aCur->next = s; else aFirst = s; aOpen(s); void* p = (void*)aAt; aAt += n; return p;
}
static inline void* aalloc(u32 n) { n = (n + 15) & ~15u; if (aAt + n <= aEnd && aCur) { void* p = (void*)aAt; aAt += n; return p; } return aallocSlow(n); }
EX(aalloc) void* xaalloc(u32 n) { return aalloc(n); }
EX(areset) void xareset() { areset(); }
// (the arena's slabs given back: a worker's largest job isn't kept for good)
EX(atrim) void atrim() { for (Slab* s = aFirst; s;) { Slab* n = s->next; hfree(s); s = n; } aFirst = aCur = 0; aAt = aEnd = 0;
#ifndef __wasm__
  hTrim();
#endif
}
template <class T> static inline T* anew(u32 n) { return (T*)aalloc(n * sizeof(T)); }
template <class T> static inline T* azero(u32 n) { T* p = anew<T>(n); memset(p, 0, n * sizeof(T)); return p; }

// (a list's room made at least m things of z bytes; in place where it's the arena's last)
static __attribute__((noinline, unused)) void* vecGrow(void* p, int n, int& c, int m, u32 z) { int k = c ? c * 2 : 16; if (k < m) k = m; if (p && (uptr)p + ((c * z + 15) & ~15u) == aAt && (uptr)p + k * z + 16 <= aEnd) { aAt = (uptr)p + ((k * z + 15) & ~15u); c = k; return p; } void* q = aalloc(k * z); if (n) memcpy(q, p, n * z); c = k; return q; }
template <class T> struct Vec {
  T* p = 0; int n = 0, c = 0;
  void need(int m) { if (m > c) p = (T*)vecGrow(p, n, c, m, sizeof(T)); }
  void push(const T& v) { T t = v; need(n + 1); p[n++] = t; }
  T* add(int k) { need(n + k); T* q = p + n; n += k; return q; }
  T& operator[](int i) { return p[i]; }
  const T& operator[](int i) const { return p[i]; }
};
// a map from whole numbers (i64) to an int, open addressing; get: -1 when it isn't there
struct IMap {
  i64* k = 0; i32* v = 0; u32 m = 0; int n = 0;
  __attribute__((noinline)) void init(u32 want) { m = 16; while (m < want * 2) m *= 2; k = anew<i64>(m); v = anew<i32>(m); memset(v, 0xff, m * 4); n = 0; }
  static inline u32 h(i64 x) { u64 u = (u64)x * 0x9E3779B97F4A7C15ull; return (u32)(u >> 32); }
  u32 at(i64 x) const { u32 i = h(x) & (m - 1); while (v[i] >= 0 && k[i] != x) i = (i + 1) & (m - 1); return i; }
  int get(i64 x) const { return m ? v[at(x)] : -1; }
  __attribute__((noinline)) void grow() { i64* ok = k; i32* ov = v; u32 om = m; init(m); n = 0; for (u32 i = 0; i < om; i++) if (ov[i] >= 0) { u32 j = at(ok[i]); k[j] = ok[i]; v[j] = ov[i]; n++; } }
  void set(i64 x, int y) { if (!m) init(16); u32 i = at(x); if (v[i] < 0) { if ((u32)(n + 1) * 2 > m) { grow(); i = at(x); } n++; k[i] = x; } v[i] = y; }
};
// a stable merge sort (JavaScript's sort is stable): less(a, b)
template <class T, class F> static void msort(T* a, int n, F less) {
  for (int i = 0; i < n; i += 8) { int e = i + 8 < n ? i + 8 : n; for (int j = i + 1; j < e; j++) { T v = a[j]; int k = j - 1; while (k >= i && less(v, a[k])) { a[k + 1] = a[k]; k--; } a[k + 1] = v; } }
  if (n <= 8) return; T* b = anew<T>(n), *s = a, *d = b;
  for (int w = 8; w < n; w *= 2) { for (int i = 0; i < n; i += 2 * w) { int m = i + w < n ? i + w : n, e = i + 2 * w < n ? i + 2 * w : n, x = i, y = m, o = i; while (x < m && y < e) d[o++] = less(s[y], s[x]) ? s[y++] : s[x++]; while (x < m) d[o++] = s[x++]; while (y < e) d[o++] = s[y++]; } T* t = s; s = d; d = t; }
  if (s != a) memcpy(a, s, n * sizeof(T));
}

// ---- JavaScript's arithmetic
static inline double fl(double x) { return __builtin_floor(x); }
static inline double jround(double x) { double r = __builtin_ceil(x); return r - 0.5 > x ? r - 1 : r; } // (Math.round)
static inline double clampd(double v, double a, double b) { return v < a ? a : v > b ? b : v; }
static inline double sq(double x) { return __builtin_sqrt(x); }
// hyp of two (common.h): the largest scales to 1, the compensation is 0 at the first term
static inline double hyp2(double a, double b) { a = ab(a); b = ab(b); double m = a > b ? a : b; if (m == 0) return 0; double q = (a > b ? b : a) / m; return sq(1 + q * q) * m; }
static inline double hyp3(double a, double b, double c) { double v[3] = {a, b, c}; return hyp(v, 3); }
static inline double smooth(double a, double b, double x) { double t = clampd((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
