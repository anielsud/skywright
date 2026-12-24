// A list that stays between calls, on the heap (kern/mem.h), its entries nought when they're added.
#pragma once
#include "mem.h"
namespace build {
template <class T> struct List { // (stays between calls: on the heap)
  T* p; i32 n, c;
  T& add() { if (n == c) { const int k = c ? c * 2 : 32; T* q = (T*)halloc(k * sizeof(T)); if (n) memcpy(q, p, n * sizeof(T)); if (p) hfree(p); p = q; c = k; } memset(&p[n], 0, sizeof(T)); return p[n++]; }
  T* more(int k) { T* q = 0; for (int i = 0; i < k; i++) q = &add(); return q ? q - (k - 1) : 0; }
  void end() { if (p) hfree(p); p = 0; n = c = 0; }
};
}
