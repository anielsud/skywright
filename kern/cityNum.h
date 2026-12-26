// The city builder's ground floor (city.cpp): its memory, and the numbers JavaScript gives, bit for bit.
#pragma once
#include "shapes.h"
#include "simd.h"
typedef unsigned long long u64;
#define SI static inline
#define NI __attribute__((noinline))
#define cp_(d, s, n) __builtin_memcpy((d), (s), (n))
#define fill_(d, v, n) __builtin_memset((d), (v), (n))

// ---- memory: blocks taken from the memory's end as they're needed, each arena's kept and used again job after job. An arena
// is handed out front to back and given back all at once (reset), so nothing is ever freed on its own. J: a job's own (its
// answer lies in it till the next job), T: scratch, reset many times a job, K: kept (the city's records, its index)
#ifdef SHARED_HEAP
static void* sys(u32 n, bool place = false) { if (place) return halloc(n); AtHome s; return halloc(n); } // (in a module with more in it: its heap, mem.h; place: the one of the place it is in)
#else
static uptr sysAt = 0;
static void* sys(u32 n, bool = false) { if (!sysAt) sysAt = heap(); const uptr a = (sysAt + 15) & ~(uptr)15, e = a + n; if (!memTo(e)) __builtin_trap(); sysAt = e; return (void*)a; }
#endif
struct Chunk { Chunk* next; u32 cap, z0, z1; };
struct Arena {
  Chunk *first = 0, *cur = 0; u32 at = 0, unit, all = 0; bool place = false; // (place: a place's, not the module's)
  constexpr Arena(u32 u, bool p = false) : unit(u), place(p) {}
  char* base() { return (char*)(cur + 1); }
  // (past the block in use: the next one of those not in use yet that it fits, moved up to follow; else a new one, half of all it
  // has so far at least: a few blocks in the end, whatever order the jobs' sizes come in)
  NI void next(u32 n) {
    Chunk **from = cur ? &cur->next : &first, **w = from; while (*w && (*w)->cap < n) w = &(*w)->next;
    Chunk* q = *w; if (q) *w = q->next; else { u32 cap = n > unit ? n : unit; if (cap < all / 2) cap = all / 2; q = (Chunk*)sys(sizeof(Chunk) + cap, place); q->cap = cap; all += cap; }
    q->next = *from; *from = q; cur = q; at = 0;
  }
  NI void* get(u32 n) {
    n = (n + 15) & ~15u; if (!cur || at + n > cur->cap) next(n);
    void* p = base() + at; at += n; return p;
  }
  // the last thing handed out made longer where it is, if it was the last and there's room
  bool longer(void* p, u32 was, u32 n) { was = (was + 15) & ~15u; n = (n + 15) & ~15u; if (!cur || (char*)p + was != base() + at || at - was + n > cur->cap) return false; at += n - was; return true; }
  void reset() { cur = first; at = 0; }
#ifdef SHARED_HEAP
  void drop() { for (Chunk* c = first; c;) { Chunk* n = c->next; hfree(c); c = n; } first = cur = 0; at = all = 0; } // (its memory given back)
#endif
};
struct Mark { Arena& A; Chunk* c; u32 at; Mark(Arena& a) : A(a), c(a.cur), at(a.at) {} ~Mark() { if (c) { A.cur = c; A.at = at; } else A.reset(); } };
static constinit Arena J(1 << 20), T(1 << 18), K(1 << 18);
#ifndef SHARED_HEAP
#ifdef __wasm__
inline void* operator new(__SIZE_TYPE__, void* p) noexcept { return p; }
#else
#include <new>
#endif
#endif
template <class X> SI X* mk(Arena& A, u32 n) { return (X*)A.get(n * sizeof(X)); }
template <class X> SI X* mk0(Arena& A, u32 n) { X* p = mk<X>(A, n); fill_(p, 0, n * sizeof(X)); return p; }
template <class X> struct Vec {
  X* p = 0; u32 n = 0, cap = 0; Arena* A;
  constexpr Vec(Arena& a) : A(&a) {}
  Vec(Arena& a, u32 c) : A(&a) { if (c) room(c); }
  NI void room(u32 m) { if (m <= cap) return; u32 c = cap * 2; if (c < m) c = m; if (c < 16) c = 16; if (p && A->longer(p, cap * sizeof(X), c * sizeof(X))) { cap = c; return; } X* q = mk<X>(*A, c); if (n) cp_(q, p, n * sizeof(X)); p = q; cap = c; }
  X& push(const X& x) { if (n == cap) { X y = x; room(n + 1); return p[n++] = y; } return p[n++] = x; }
  X* more(u32 k) { room(n + k); X* q = p + n; n += k; return q; }
  X& operator[](u32 i) { return p[i]; }
  void put(const X* q, u32 k) { if (k) cp_(more(k), q, k * sizeof(X)); }
};
// a stable sort (Array.sort's order): less(a, b): a goes before b
template <class X, class L> NI static void sortS(X* a, u32 n, L less) {
  for (u32 s = 0; s < n; s += 8) for (u32 e = s + 8 < n ? s + 8 : n, i = s + 1; i < e; i++) { X x = a[i]; u32 j = i; while (j > s && less(x, a[j - 1])) { a[j] = a[j - 1]; j--; } a[j] = x; }
  if (n <= 8) return; Mark m(T); X *b = mk<X>(T, n), *from = a, *to = b;
  for (u32 w = 8; w < n; w *= 2) { for (u32 s = 0; s < n; s += 2 * w) { u32 i = s, m1 = s + w < n ? s + w : n, k = m1, e = s + 2 * w < n ? s + 2 * w : n, o = s; while (i < m1 && k < e) to[o++] = less(from[k], from[i]) ? from[k++] : from[i++]; while (i < m1) to[o++] = from[i++]; while (k < e) to[o++] = from[k++]; } X* t = from; from = to; to = t; }
  if (from != a) cp_(a, from, n * sizeof(X));
}

// ---- numbers
static const double PI = 3.141592653589793;
SI double flo(double x) { return __builtin_floor(x); }
SI double cei(double x) { return __builtin_ceil(x); }
SI double sqr(double x) { return __builtin_sqrt(x); }
SI double jround(double x) { double r = cei(x); return r - 0.5 > x ? r - 1 : r; } // (Math.round, as V8 has it)
SI int ti(double x) { return (int)x; }
SI double h2(double x, double z) { x = ab(x); z = ab(z); double m = x > z ? x : z; if (m == 0) return 0; x /= m; z /= m; return sqr(x * x + z * z) * m; } // (common.h hyp of two)
SI double h3(double x, double y, double z) { double v[3] = {x, y, z}; return hyp(v, 3); }
SI double hp(double x, double z) { return sqr(x * x + z * z); } // (setback.js hyp)
SI double clamp1(double t) { return t < 0 ? 0 : t > 1 ? 1 : t; }
SI double cl255(double x) { return hi(0, lo(255, x)); }
SI double hash(double a, double b) { int h = (int)(long long)(a * 374761393.0 + b * 668265263.0); h = (int)((u32)(h ^ (int)((u32)h >> 13)) * 1274126177u); return (double)((u32)h ^ ((u32)h >> 16)) / 4294967296.0; }
SI double fmodp(double a, double m) { double x = ab(a); while (x >= m) x -= m; return a < 0 ? -x : x; } // (a % m, a a few m at most)
SI double frac(double x) { return x - flo(x); } // (x % 1, x >= 0)
// half floats (math3.js toHalfFloat, its tables)
static u16 hfB[512]; static u8 hfS[512];
static void halfInit() {
  for (int i = 0; i < 256; i++) { int e = i - 127, b, s;
    if (e < -27) { b = 0; s = 24; } else if (e < -14) { b = 0x400 >> (-e - 14); s = -e - 1; } else if (e <= 15) { b = (e + 15) << 10; s = 13; } else if (e < 128) { b = 0x7c00; s = 24; } else { b = 0x7c00; s = 13; }
    hfB[i] = b; hfB[i | 256] = b | 0x8000; hfS[i] = hfS[i | 256] = s; }
}
SI u16 half(double v) { union { float f; u32 u; } c; c.f = (float)hi(-65504, lo(65504, v)); u32 e = c.u >> 23; return hfB[e] + ((c.u & 0x7fffff) >> hfS[e]); }
static double unHalf(u32 h) { int e = (h >> 10) & 31, m = h & 1023; double sg = h & 32768 ? -1 : 1; if (e == 0) return sg * m * 0x1p-24; if (e == 31) return m ? __builtin_nan("") : sg * INF; double p = 1; for (int k = e; k < 15; k++) p *= 0.5; for (int k = 15; k < e; k++) p *= 2; return sg * (1 + m / 1024.0) * p; }
// atan2 (fdlibm, as V8's ieee754::atan2)
static double atan_(double x) {
  static const double hiA[] = {4.63647609000806093515e-01, 7.85398163397448278999e-01, 9.82793723247329054082e-01, 1.57079632679489655800e+00}, loA[] = {2.26987774529616870924e-17, 3.06161699786838301793e-17, 1.39033110312309984516e-17, 6.12323399573676603587e-17},
    aT[] = {3.33333333333329318027e-01, -1.99999999998764832476e-01, 1.42857142725034663711e-01, -1.11111104054623557880e-01, 9.09088713343650656196e-02, -7.69187620504482999495e-02, 6.66107313738753120669e-02, -5.83357013379057348645e-02, 4.97687799461593236017e-02, -3.65315727442169155270e-02, 1.62858201153657823623e-02};
  union { double d; u64 u; } c; c.d = x; int hx = (int)(c.u >> 32), ix = hx & 0x7fffffff, id;
  if (ix >= 0x44100000) return hx > 0 ? hiA[3] + loA[3] : -hiA[3] - loA[3];
  if (ix < 0x3fdc0000) { if (ix < 0x3e400000) return x; id = -1; }
  else { x = ab(x); if (ix < 0x3ff30000) { if (ix < 0x3fe60000) { id = 0; x = (2.0 * x - 1) / (2.0 + x); } else { id = 1; x = (x - 1) / (x + 1); } } else { if (ix < 0x40038000) { id = 2; x = (x - 1.5) / (1 + 1.5 * x); } else { id = 3; x = -1.0 / x; } } }
  double z = x * x, w = z * z, s1 = z * (aT[0] + w * (aT[2] + w * (aT[4] + w * (aT[6] + w * (aT[8] + w * aT[10]))))), s2 = w * (aT[1] + w * (aT[3] + w * (aT[5] + w * (aT[7] + w * aT[9]))));
  if (id < 0) return x - x * (s1 + s2);
  z = hiA[id] - ((x * (s1 + s2) - loA[id]) - x); return hx < 0 ? -z : z;
}
static double atan2_(double y, double x) {
  const double tiny = 1.0e-300, pi_lo = 1.2246467991473531772e-16; union { double d; u64 u; } cx, cy; cx.d = x; cy.d = y; int hx = (int)(cx.u >> 32), hy = (int)(cy.u >> 32); u32 lx = (u32)cx.u, ly = (u32)cy.u; int ix = hx & 0x7fffffff, iy = hy & 0x7fffffff;
  if (hx == 0x3ff00000 && lx == 0) return atan_(y);
  int m = ((hy >> 31) & 1) | ((hx >> 30) & 2);
  if ((iy | ly) == 0) return m < 2 ? y : m == 2 ? PI + tiny : -PI - tiny;
  if ((ix | lx) == 0) return hy < 0 ? -PI / 2 - tiny : PI / 2 + tiny;
  double z; int k = (iy - ix) >> 20; if (k > 60) { z = PI / 2 + 0.5 * pi_lo; m &= 1; } else if (hx < 0 && k < -60) z = 0; else z = atan_(ab(y / x));
  return m == 0 ? z : m == 1 ? -z : m == 2 ? PI - (z - pi_lo) : (z - pi_lo) - PI;
}

// ---- rings
struct Pt { double x, z; };
struct Ring { Pt* p; int n; };
static Ring copyR(Arena& A, Ring R) { Ring Q = {mk<Pt>(A, R.n + 1), R.n}; cp_(Q.p, R.p, R.n * sizeof(Pt)); return Q; }
static void flip(Ring& R) { for (int i = 0, j = R.n - 1; i < j; i++, j--) { Pt t = R.p[i]; R.p[i] = R.p[j]; R.p[j] = t; } }
NI static double area(Ring P) { double a = 0; for (int k = 0; k < P.n; k++) { const Pt &p = P.p[k], &c = P.p[k + 1 == P.n ? 0 : k + 1]; a += p.x * c.z - c.x * p.z; } return a / 2; }
NI static bool inside(const Ring& P, double x, double z) { bool c = false; const Pt* b = P.p + P.n - 1; for (const Pt *a = P.p, *e = P.p + P.n; a < e; b = a++) if ((a->z > z) != (b->z > z) && x < (b->x - a->x) * (z - a->z) / (b->z - a->z) + a->x) c = !c; return c; }
