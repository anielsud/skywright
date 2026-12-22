// JavaScript's exp, pow and atan2 to the last bit: V8's are fdlibm's (Copyright (C) 1993 by Sun Microsystems, Inc. All rights
// reserved. Developed at SunPro, a Sun Microsystems, Inc. business. Permission to use, copy, modify, and distribute this
// software is freely granted, provided that this notice is preserved.), so these are too: only the ranges the layout
// uses (tools/test/kern.js compares them with Math's).
#pragma once
#include "mem.h"
static inline u64 bitsOf(double x) { u64 u; __builtin_memcpy(&u, &x, 8); return u; }
static inline double ofBits(u64 u) { double x; __builtin_memcpy(&x, &u, 8); return x; }
static inline i32 hiW(double x) { return (i32)(bitsOf(x) >> 32); }
static inline double setHi(double x, i32 h) { return ofBits((bitsOf(x) & 0xffffffffull) | ((u64)(u32)h << 32)); }
static inline double noLow(double x) { return ofBits(bitsOf(x) & 0xffffffff00000000ull); }
static const double FP1 = 1.66666666666666019037e-01, FP2 = -2.77777777770155933842e-03, FP3 = 6.61375632143793436117e-05, FP4 = -1.65339022054652515390e-06, FP5 = 4.13813679705723846039e-08;
// exp(x), x in (-700, 700)
static double jexp(double x) {
  i32 hx = hiW(x), k = 0; const int xsb = (hx >> 31) & 1; hx &= 0x7fffffff; double hh = 0, ll = 0; const double ln2H = 6.93147180369123816490e-01, ln2L = 1.90821492927058770002e-10;
  if (hx > 0x3fd62e42) {
    if (hx < 0x3FF0A2B2) { if (x == 1.0) return 2.718281828459045235360; hh = xsb ? x + ln2H : x - ln2H; ll = xsb ? -ln2L : ln2L; k = 1 - xsb - xsb; }
    else { k = (i32)(1.44269504088896338700e+00 * x + (xsb ? -0.5 : 0.5)); double t = k; hh = x - t * ln2H; ll = t * ln2L; }
    x = hh - ll;
  } else if (hx < 0x3e300000) return 1.0 + x;
  double t = x * x, tw = ofBits((u64)(u32)(0x3ff00000 + (k << 20)) << 32), c = x - t * (FP1 + t * (FP2 + t * (FP3 + t * (FP4 + t * FP5))));
  if (k == 0) return 1.0 - ((x * c) / (c - 2.0) - x);
  return (1.0 - ((ll - (x * c) / (2.0 - c)) - hh)) * tw;
}
// x to the -8 (x > 0), rounded once: the power of rules.js's paving weights. Worked out in double-double, which is what the
// browser's own pow comes to but for about one value in a few hundred, a last bit off (a pow of fdlibm's is that in one of ten)
struct DD { double h, l; };
static inline DD mul2(double a, double b) { const double p = a * b, A = a * 134217729.0, B = b * 134217729.0, ah = A - (A - a), al = a - ah, bh = B - (B - b), bl = b - bh; return {p, ((ah * bh - p) + ah * bl + al * bh) + al * bl}; }
static inline DD sqr(DD a) { DD p = mul2(a.h, a.h); p.l += 2 * a.h * a.l; const double s = p.h + p.l; return {s, p.l - (s - p.h)}; }
static double powm8(double x) { const DD q = sqr(sqr(mul2(x, x))); const double r = 1 / q.h; const DD e = mul2(r, q.h); return r + r * (((1 - e.h) - e.l) - r * q.l); }
static double jatan(double x) {
  static const double H[] = {4.63647609000806093515e-01, 7.85398163397448278999e-01, 9.82793723247329054082e-01, 1.57079632679489655800e+00}, L[] = {2.26987774529616870924e-17, 3.06161699786838301793e-17, 1.39033110312309984516e-17, 6.12323399573676603587e-17};
  static const double T[] = {3.33333333333329318027e-01, -1.99999999998764832476e-01, 1.42857142725034663711e-01, -1.11111104054623557880e-01, 9.09088713343650656196e-02, -7.69187620504482999495e-02, 6.66107313738753120669e-02, -5.83357013379057348645e-02, 4.97687799461593236017e-02, -3.65315727442169155270e-02, 1.62858201153657823623e-02};
  const i32 hx = hiW(x), ix = hx & 0x7fffffff; int id;
  if (ix >= 0x44100000) return hx > 0 ? H[3] + L[3] : -H[3] - L[3];
  if (ix < 0x3fdc0000) { if (ix < 0x3e200000) return x; id = -1; }
  else { x = ab(x); if (ix < 0x3ff30000) { if (ix < 0x3fe60000) { id = 0; x = (2.0 * x - 1.0) / (2.0 + x); } else { id = 1; x = (x - 1.0) / (x + 1.0); } } else if (ix < 0x40038000) { id = 2; x = (x - 1.5) / (1.0 + 1.5 * x); } else { id = 3; x = -1.0 / x; } }
  double z = x * x, w = z * z, s1 = z * (T[0] + w * (T[2] + w * (T[4] + w * (T[6] + w * (T[8] + w * T[10]))))), s2 = w * (T[1] + w * (T[3] + w * (T[5] + w * (T[7] + w * T[9]))));
  if (id < 0) return x - x * (s1 + s2); z = H[id] - ((x * (s1 + s2) - L[id]) - x); return hx < 0 ? -z : z;
}
// atan2(y, x): both finite
static double jatan2(double y, double x) {
  const double pi = 3.1415926535897931160E+00, pl = 1.2246467991473531772E-16, h = 1.5707963267948965580E+00;
  if (x == 1.0) return jatan(y); const bool ny = bitsOf(y) >> 63, nx = bitsOf(x) >> 63;
  if (y == 0) return !nx ? y : ny ? -pi : pi; if (x == 0) return ny ? -h : h;
  const i32 k = ((hiW(y) & 0x7fffffff) - (hiW(x) & 0x7fffffff)) >> 20; double z;
  if (k > 60) z = h + 0.5 * pl; else if (nx && k < -60) z = 0; else z = jatan(ab(y / x));
  return !nx ? (ny ? -z : z) : ny ? (z - pl) - pi : pi - (z - pl);
}
