// A city's car parks as they are stored (lots.bin.gz, tools/bake/lots.py says how): rows of bays, square after square. Which bays have a car, and which car, is worked out from the bay's own number
// whenever its square comes near (traffic.h lotFill), so it is the same car each time, for everyone, and none is stored.
#pragma once
#include "packed.h"
struct Lots {
  struct Sq { i16 a, c; u32 rows; }; struct Row { double x, z, ux, uz; int n; bool turned; };
  u8* b; const Sq* s; const u16 *x, *z, *turn; const u8* how; u32* from; i32 n, rows; bool on;
  void free() { hfree(b); hfree(from); memset((void*)this, 0, sizeof *this); }
  bool open(u8* f, u32 m) {
    free(); Packed p; if (!p.open(f, m) || !p.all() || p.size < 12) { p.free(); return false; } const u32 size = p.size; b = p.taken(); n = (i32)Packed::word(b + 4); rows = (i32)Packed::word(b + 8);
    if (Packed::word(b) != 0x314c4b53 /* SKL1 */ || n < 0 || rows < 0 || n > 1 << 20 || rows > 1 << 24 || 12 + (u64)n * 8 + (u64)rows * 7 != size) { free(); return false; }
    s = (const Sq*)(b + 12); x = (const u16*)(s + n); z = x + rows; turn = z + rows; how = (const u8*)(turn + rows); from = (u32*)halloc(((u32)n + 1) * 4); u64 k = 0; for (int i = 0; i < n; i++) { from[i] = (u32)k; k += s[i].rows; if (k > (u64)rows || (i && !before(s[i - 1], s[i].a, s[i].c))) { free(); return false; } }
    from[n] = (u32)k; if (k != (u64)rows) { free(); return false; } return on = true;
  }
  static bool before(const Sq& q, int a, int c) { return q.a < a || (q.a == a && q.c < c); }
  int at(int a, int c) const { int i = 0, h = n; while (i < h) { const int m = (i + h) / 2; if (before(s[m], a, c)) i = m + 1; else h = m; } return i < n && s[i].a == a && s[i].c == c ? i : -1; } // (-1: no car park there)
  Row row(int q, u32 k) const { const double t = turn[k] * (6.283185307179586 / 65536); return {s[q].a * 400.0 - 100 + x[k] / 100.0, s[q].c * 400.0 - 100 + z[k] / 100.0, fcos(t), fsin(t), how[k] & 127, how[k] > 127}; }
};
