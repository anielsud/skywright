// A baked layout chunk from its stored bytes to what's drawn and felt of it, in one call (src/layout/layoutWork.js's job; the JavaScript it
// follows step for step: src/layout/{format,rules,mesh,cliff,draw,rails,roadRecords}.js, which the bake and the tools run):
// layoutK.js hands in the numbers and reads the finished arrays back. All in the job's arena.
// (built for speed but for what runs seldom or little, COLD, made small: some 165 KB; all of it small is 135 for a job about 6% longer)
// in: build.cpp
#define COLD __attribute__((minsize, noinline))
#include "mem.h"
#include "jsmath.h"
#include "delaunay.h"
#include "rules.h"
#include "chunk.h"
#include "ribs.h"
#include "weld.h"
#include "draw.h"
#include "rails.h"
EX(layoutJob) Job* layoutJob() { return &job; }
EX(layoutOut) iptr* layoutOut() { return OUT; }
EX(jsExp) double jsExp(double x) { return jexp(x); }
EX(jsPowM8) double jsPowM8(double x) { return powm8(x); }
EX(jsAtan2) double jsAtan2(double y, double x) { return jatan2(y, x); }
// 1: made; 0: this one's the JavaScript's (its points not baked, or nothing to triangulate)
EX(layoutRun) int layoutRun() {
  memset(OUT, 0, sizeof OUT); memset(PCN, 0, sizeof PCN); decode(); if (!mesh()) return 0; ribs(); cliffLift(); const bool fine = job.fine != 0;
  Tarmac tr = {0, 0, 0, 0, 0}; const bool tar = sTar.n > 0; if (tar) { const Weld w = weld(sTar.v.p, sTar.n, 46); tr = records(sTar.v.p, w, sTar.n); }
  surface(fine && tar, tr); const double sz = fine ? job.sqFine : job.sqBlock; static const int S3[] = {3, 3, 1}, S5[] = {3, 3, 2, 3, 4};
  if (tar) finish(40, tr.v, tr.nv, 7, S3, 3, tr.I, tr.nI, tr.vAt, fine && job.lenSplit > 0, sz);
  for (int k = 0; k < 2; k++) { Soup& s = k ? sTrack : sWalk; if (!s.n) continue; const Weld w = weld(s.v.p, s.n, 15); finish(48 + k * 8, pick(s.v.p, w, 15, 0, 15), w.nv, 15, S5, 5, w.ix, s.n, s.n, fine && !k && job.lenSplit > 0, sz); }
  if (job.dwl == job.dwl && job.dwl > -INF) water(job.dwl); if (fine) { physGrid(); rails(); put(8, phS, phN * phN + 1); put(9, phL, phS[phN * phN]); } if (job.nW) wallMesh();
  put(0, pos, N * 3); put(1, phys, N); put(2, nrm, N * 3); put(3, idx, nt * 3); put(4, tk, nt); put(5, nat, N); put(6, ang, nt); static i32 st[8]; st[0] = stFix; st[1] = stFail; st[2] = stSoft; st[3] = stBend; st[4] = stAdded; st[5] = phN; put(7, st, 8); put(10, PCN, 64); put(11, REC, 4); put(12, BOX, 480); return 1; }
