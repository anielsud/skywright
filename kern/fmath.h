// Sine, cosine, tangent, arcs, logarithm and power for the game's physics (kern/flight.h), where there is no maths library to link:
// fdlibm's (its notice: jsmath.h, which has exp and atan), good to the last bit or two, the same on every machine. Angles up to
// a few million radians.
#pragma once
#include "jsmath.h"
static double kSin(double x, double y) { const double z = x * x, v = z * x, r = 8.33333333332248946124e-03 + z * (-1.98412698298579493134e-04 + z * (2.75573137070700676789e-06 + z * (-2.50507602534068634195e-08 + z * 1.58969099521155010221e-10))); return x - ((z * (0.5 * y - v * r) - y) - v * -1.66666666666666324348e-01); }
static double kCos(double x, double y) { const double z = x * x, r = z * (4.16666666666666019037e-02 + z * (-1.38888888888741095749e-03 + z * (2.48015872894767294178e-05 + z * (-2.75573143513906633035e-07 + z * (2.08757232129817482790e-09 + z * -1.13596475577881948265e-11))))), h = 0.5 * z, w = 1.0 - h; return w + (((1.0 - w) - h) + (z * r - x * y)); }
// x less its nearest multiple of pi/2 (hi, lo) -> which one, mod 4
static int halfPi(double x, double& a, double& b) {
  const double n = __builtin_floor(x * 6.36619772367581382433e-01 + 0.5), r = x - n * 1.57079632673412561417e+00, w = n * 6.07710050630396597660e-11, t = r - w, e = (r - t) - w, w2 = n * 2.02226624879595063154e-21;
  a = t + (e - w2); b = (t - a) + (e - w2); return (int)((long long)n & 3);
}
static double fsin(double x) { double a, b; if (ab(x) < 0.785398163397448) return kSin(x, 0); switch (halfPi(x, a, b)) { case 0: return kSin(a, b); case 1: return kCos(a, b); case 2: return -kSin(a, b); default: return -kCos(a, b); } }
static double fcos(double x) { double a, b; if (ab(x) < 0.785398163397448) return kCos(x, 0); switch (halfPi(x, a, b)) { case 0: return kCos(a, b); case 1: return -kSin(a, b); case 2: return -kCos(a, b); default: return kSin(a, b); } }
static double ftan(double x) { return fsin(x) / fcos(x); }
static double fasin(double x) { return x >= 1 ? 1.5707963267948966 : x <= -1 ? -1.5707963267948966 : jatan2(x, sq((1 - x) * (1 + x))); }
static double facos(double x) { return x >= 1 ? 0 : x <= -1 ? 3.141592653589793 : jatan2(sq((1 - x) * (1 + x)), x); }
static double flog(double x) { // (x > 0, normal)
  i32 hx = hiW(x), k = (hx >> 20) - 1023; hx &= 0xfffff; const i32 i = (hx + 0x95f64) & 0x100000; x = setHi(x, hx | (i ^ 0x3ff00000)); k += i >> 20;
  const double f = x - 1, s = f / (2 + f), z = s * s, w = z * z, R = w * (3.999999999940941908e-01 + w * (2.222219843214978396e-01 + w * 1.531383769920937332e-01)) + z * (6.666666666666735130e-01 + w * (2.857142874366239149e-01 + w * (1.818357216161805012e-01 + w * 1.479819860511658591e-01))), h = 0.5 * f * f;
  return k * 6.93147180369123816490e-01 - ((h - (s * (h + R) + k * 1.90821492927058770002e-10)) - f);
}
static double fpow(double x, double y) { return x <= 0 ? 0 : jexp(y * flog(x)); } // (y > 0)
static double fexp(double x) { return x < -700 ? 0 : jexp(x > 700 ? 700 : x); }
