// A list kept between frames, on the heap (kern/mem.h): the game's, and the pen's (kern/pen.h), which other modules write with too.
#pragma once
#include "mem.h"
namespace game {
template <class T> struct Row { // (a list kept between frames)
  T* p = 0; i32 n = 0, c = 0;
  void push(const T& v) { if (n == c) { const int m = c ? c * 2 : 8; T* q = (T*)halloc(m * sizeof(T)); if (n) memcpy(q, p, n * sizeof(T)); hfree(p); p = q; c = m; } p[n++] = v; }
  void cut(int i) { memmove(p + i, p + i + 1, (--n - i) * sizeof(T)); }
};
}
