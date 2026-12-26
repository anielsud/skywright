// What the game's C++ asks of a phone or a Mac itself, defined once for every module (kern/mem.h). The rest it asks (p_*, m_*) is the app's to answer.
#include <time.h>
extern "C" double p_clock() { timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1e3 + t.tv_nsec * 1e-6; }
// n numbers for things drawn of a kind (kern/pen.h Kind), the first: one count for the game's, the vehicles' and the people's, which are drawn together. The frame's
// thread's alone. (View 1 is the picture itself: a layer's own start at 2, as src/gfx/gfx.js has it)
extern "C" unsigned p_ids(int kind, int n) { static unsigned at[16] = { 0, 0, 0, 0, 0, 0, 1 }; const unsigned a = at[kind] + 1; at[kind] += n; return a; }
// Every thread that calls a job module: kernThreadBegin() first, kernThreadEnd() last if it ends, its memory given back (JOBS: build.sh's list)
#define M(m) extern "C" void m##_threadBegin(); extern "C" void m##_memEnd();
JOBS
#undef M
extern "C" void kernThreadBegin() {
#define M(m) m##_threadBegin();
  JOBS
#undef M
}
extern "C" void kernThreadEnd() {
#define M(m) m##_memEnd();
  JOBS
#undef M
}
