// The ground a stream worker's jobs stand on, one a thread: the World's grids, the outer tiles that are built, the squares. Told in order with the jobs (JOB_GROUND) what goes in and out, so a job sees the ground as it was when the job was sent.
//  - Large arrays are never the thread's own: in a browser they lie in memory the page shares with its workers, elsewhere in the main thread's heap.
//    In a browser a module can't read outside its own memory, so it keeps copies.
//    Elsewhere they are read where they lie. The rule for when one may be freed is the queue's (queue.h, "leaving"): once no thread can still be at a job from before it was dropped.
//  - What a question writes down (the triangle found last) is the thread's own.
#pragma once
#include "jobKinds.h"
#include "tile.h"
#include "row.h"
#ifdef __wasm__
static const bool LENT = false; // (is what a job is handed someone else's, to be read where it lies and never freed)
#else
static const bool LENT = true;
#endif
struct JobGround {
  struct Outer { i32 i, j, n, segs; double x0, z0, st; const float* H; u8* own; };
  bool on; double T; game::Row<Outer> tiles; game::Row<void*> own; // (T: an outer tile's side; own: what goes with the ground)
  const Outer* tile(double x, double z) const { if (T <= 0) return 0; const double i = fl(x / T), j = fl(z / T); for (int q = 0; q < tiles.n; q++) if (tiles.p[q].i == i && tiles.p[q].j == j) return tiles.p + q; return 0; }
  void untile(int i, int j) { for (int q = 0; q < tiles.n; q++) if (tiles.p[q].i == i && tiles.p[q].j == j) { hfree(tiles.p[q].own); tiles.cut(q); return; } }
  double outside(double x, double z) const { const Outer* t = tile(x, z); return t ? tileHeight(t->H, t->x0, t->z0, t->st, t->segs, t->n, x, z) : NONE_H; } // (past the core: the outer tile's there; none built: NaN)
};
static JobGround JG;
