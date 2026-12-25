// Numbers as text, exactly as JS has them: the double nearest a decimal (JSON.parse), and the shortest decimal that reads back as the double (JSON.stringify). Whole numbers as long as
// they need to be, so nothing is rounded on the way. For what is read and written now and then (kern/share.h), not for every frame.
#pragma once
#include "mem.h"
namespace decimal {
typedef unsigned long long u64;
struct Big {
  int n; u32 w[220];
  void set(u64 v) { n = 0; while (v) { w[n++] = (u32)v; v >>= 32; } }
  void mul(u32 k, u32 add = 0) { u64 c = add; for (int i = 0; i < n; i++) { c += (u64)w[i] * k; w[i] = (u32)c; c >>= 32; } while (c) { w[n++] = (u32)c; c >>= 32; } }
  void fives(int e) { for (; e >= 13; e -= 13) mul(1220703125u); for (; e > 0; e--) mul(5); }
  void up(int bits) { if (!n || bits <= 0) return; const int q = bits / 32, r = bits % 32; for (int i = n + q; i >= q; i--) { u64 v = 0; if (i - q < n) v = (u64)w[i - q] << r; if (r && i - q - 1 >= 0) v |= w[i - q - 1] >> (32 - r); w[i] = (u32)v; } for (int i = 0; i < q; i++) w[i] = 0; n += q + 1; while (n && !w[n - 1]) n--; }
  int against(const Big& o) const { if (n != o.n) return n < o.n ? -1 : 1; for (int i = n - 1; i >= 0; i--) if (w[i] != o.w[i]) return w[i] < o.w[i] ? -1 : 1; return 0; }
  u32 over(u32 k) { u64 r = 0; for (int i = n - 1; i >= 0; i--) { const u64 v = (r << 32) | w[i]; w[i] = (u32)(v / k); r = v % k; } while (n && !w[n - 1]) n--; return (u32)r; }
};
static double ofBits(u64 b) { double d; __builtin_memcpy(&d, &b, 8); return d; }
static u64 bitsOf(double d) { u64 b; __builtin_memcpy(&b, &d, 8); return b; }
// b (a double's bits, not negative) as m times 2 to the k
static void split(u64 b, u64& m, int& k) { const int e = (int)(b >> 52); m = b & 0xfffffffffffffull; if (e) m |= 1ull << 52; k = (e ? e : 1) - 1075; }
// the decimal digits d[n] times ten to the e, against the point halfway from the double of bits b to the one above it
static int halfway(const char* d, int n, int e, u64 b) {
  u64 m; int k; split(b, m, k); static Big A, B; A.n = 0; for (int i = 0; i < n; i++) A.mul(10, d[i] - '0'); B.set(2 * m + 1); int p = k - 1;
  if (e >= 0) { A.fives(e); p -= e; } else { B.fives(-e); p += -e; } if (p >= 0) B.up(p); else A.up(-p); return A.against(B);
}
// the double nearest d[n] * 10^e (ties to even); d: digit characters
static double nearest(const char* d, int n, int e) {
  while (n && d[0] == '0') { d++; n--; } while (n && d[n - 1] == '0') { n--; e++; }
  if (!n) return 0; if (n + e > 310) return __builtin_inf(); if (n + e < -330) return 0;
  static const double TENS[23] = {1e0, 1e1, 1e2, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9, 1e10, 1e11, 1e12, 1e13, 1e14, 1e15, 1e16, 1e17, 1e18, 1e19, 1e20, 1e21, 1e22};
  double x = 0; const int use = n < 18 ? n : 18; for (int i = 0; i < use; i++) x = x * 10 + (d[i] - '0');
  if (n <= 15 && e >= -22 && e <= 22) return e >= 0 ? x * TENS[e] : x / TENS[-e];
  static char few[802]; if (n > 800) { for (int i = 0; i < 800; i++) few[i] = d[i]; few[800] = '1'; e += n - 801; d = few; n = 801; } // (past 800 digits it only matters that there is more)
  int t = e + n - use; for (; t >= 22; t -= 22) x *= 1e22; for (; t <= -22; t += 22) x /= 1e22; x = t >= 0 ? x * TENS[t] : x / TENS[-t];
  u64 b = bitsOf(x); if (b >= 0x7ff0000000000000ull) b = 0x7fefffffffffffffull;
  for (;;) {
    if (b < 0x7ff0000000000000ull) { const int c = halfway(d, n, e, b); if (c > 0 || (c == 0 && (b & 1))) { b++; continue; } }
    if (b > 0) { const int c = halfway(d, n, e, b - 1); if (c < 0 || (c == 0 && (b & 1))) { b--; continue; } }
    return ofBits(b);
  }
}
// x to d places, as JS has +x.toFixed(d): the decimal nearest what x is exactly (halfway: the further from zero), read back
static double places(double x, int d) {
  if (!(x - x == 0) || x == 0) return x; const bool neg = x < 0; if (neg) x = -x; u64 m; int k; split(bitsOf(x), m, k); if (k >= 0) return neg ? -x : x;
  static Big N; N.set(m); for (int i = 0; i < d; i++) N.mul(10); u32 half = 0; for (int i = 0; i < -k; i++) half = N.over(2); if (half) N.mul(1, 1);
  char back[40], digits[40]; int n = 0; while (N.n && n < 40) back[n++] = (char)('0' + N.over(10)); for (int i = 0; i < n; i++) digits[i] = back[n - 1 - i]; if (N.n) return neg ? -x : x; /* (over 40 digits: a whole number) */
  const double v = nearest(digits, n, -d); return neg ? -v : v;
}
// x as JS writes a number in JSON -> how many characters (32 at most); not finite: "null"
static int write(double x, char* out) {
  int o = 0; if (!(x - x == 0)) { for (const char* s = "null"; *s; s++) out[o++] = *s; return o; } if (x == 0) { out[0] = '0'; return 1; }
  if (x < 0) { out[o++] = '-'; x = -x; }
  u64 m; int k; split(bitsOf(x), m, k); static Big N; N.set(m); int scale = 0; if (k >= 0) N.up(k); else { N.fives(-k); scale = k; }
  static char all[1200]; static u32 nine[140]; int parts = 0; while (N.n) nine[parts++] = N.over(1000000000u);
  int L = 0; for (int i = parts - 1; i >= 0; i--) { char g[9]; u32 v = nine[i]; for (int j = 8; j >= 0; j--) { g[j] = (char)('0' + v % 10); v /= 10; } for (int j = 0; j < 9; j++) if (L || g[j] != '0') all[L++] = g[j]; }
  char c[20]; int p = 0, point = 0; bool found = false;
  for (p = 1; p <= 17 && !found; p++) {
    point = L + scale; for (int i = 0; i < p; i++) c[i] = i < L ? all[i] : '0';
    bool rest = false; for (int i = p + 1; i < L; i++) if (all[i] != '0') { rest = true; break; }
    const bool round = p < L && (all[p] > '5' || (all[p] == '5' && (rest || ((c[p - 1] - '0') & 1))));
    const auto step = [&](char* v, int& at, int by) { int i = p - 1; if (by > 0) { while (i >= 0 && v[i] == '9') v[i--] = '0'; if (i < 0) { v[0] = '1'; at++; } else v[i]++; } else { while (i >= 0 && v[i] == '0') v[i--] = '9'; if (i >= 0) v[i]--; } };
    if (round) step(c, point, 1);
    if (nearest(c, p, point - p) == x) { found = true; break; }
    /* (at a power of two the nearest p digits may miss and a neighbour of them read back) */
    for (int by = 1; by >= -1 && !found; by -= 2) { char v[20]; int at = point; for (int i = 0; i < p; i++) v[i] = c[i]; step(v, at, by); if (nearest(v, p, at - p) == x) { for (int i = 0; i < p; i++) c[i] = v[i]; point = at; found = true; } }
    if (found) break;
  }
  if (!found) p = 17; int digits = p; while (digits > 1 && c[digits - 1] == '0') digits--;
  if (digits <= point && point <= 21) { for (int i = 0; i < digits; i++) out[o++] = c[i]; for (int i = digits; i < point; i++) out[o++] = '0'; }
  else if (point > 0 && point <= 21) { for (int i = 0; i < digits; i++) { if (i == point) out[o++] = '.'; out[o++] = c[i]; } }
  else if (point > -6 && point <= 0) { out[o++] = '0'; out[o++] = '.'; for (int i = point; i < 0; i++) out[o++] = '0'; for (int i = 0; i < digits; i++) out[o++] = c[i]; }
  else { out[o++] = c[0]; if (digits > 1) { out[o++] = '.'; for (int i = 1; i < digits; i++) out[o++] = c[i]; } int ex = point - 1; out[o++] = 'e'; out[o++] = ex < 0 ? '-' : '+'; if (ex < 0) ex = -ex; char g[4]; int j = 0; do { g[j++] = (char)('0' + ex % 10); ex /= 10; } while (ex); while (j) out[o++] = g[--j]; }
  return o;
}
}
