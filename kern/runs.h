#pragma once
// A load runs each of these once, and a browser swaps its quick first build of a function for the optimised one only between calls: so the
// long loops go through many short calls of what is in them (HOT; runs: a stretch of 2,048 at a time)
#define HOT __attribute__((noinline))
template <class F> HOT static void hot(const F& f, int a, int b) { f(a, b); } template <class F> HOT static void hot(const F& f, int a) { f(a); }
template <class F> static inline void runs(int n, const F& f) { for (int a = 0; a < n; a += 2048) hot(f, a, n - a < 2048 ? n : a + 2048); }
