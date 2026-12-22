// What every kernel module (kern/*.cpp) shares. Plain loops over numbers in the module's own memory: no imports, no threads, so
// every thread has its own instance.
#pragma once
#define EX(name) __attribute__((export_name(#name))) extern "C"
typedef unsigned int u32; typedef unsigned short u16; typedef unsigned char u8; typedef signed char i8; typedef short i16;
extern "C" unsigned char __heap_base;
EX(heap) u32 heap() { return ((u32)&__heap_base + 15) & ~15u; }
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
