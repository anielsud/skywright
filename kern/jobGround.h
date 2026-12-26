// The ground a stream worker's jobs stand on, one a thread: the World's grids and road index, the baked layout's chunks that are active, the outer tiles that are built, the
// new ground's squares. Told in order with the jobs (JOB_GROUND) what goes in and out, so a job sees the ground as it was when the job was sent.
//  - Large arrays are never the thread's own: in a browser they lie in memory the page shares with its workers, elsewhere in the main thread's heap.
//    In a browser a module can't read outside its own memory, so it keeps copies: the grids once, a chunk when a height over it is first asked for (p_piece: a call out, which
//    puts it in by jobPiece), CHUNKS_IN of them at most, the one longest unasked let go of first.
//    Elsewhere they are read where they lie. The rule for when one may be freed is the queue's (queue.h, "leaving"): once no thread can still be at a job from before it was dropped.
//  - What a question writes down (the triangle found last, the roads' answer) is the thread's own.
#pragma once
#include "jobKinds.h"
#include "tile.h"
#include "row.h"
#ifdef __wasm__
static const bool LENT = false; // (is what a job is handed someone else's, to be read where it lies and never freed)
IMPORT(piece) void p_piece(i32 i, i32 j);
#else
static const bool LENT = true;
static void p_piece(i32, i32) {}
#endif
struct JobGround {
  static const int CHUNKS_IN = 48;
  struct Piece { i32 i, j, nc, used; double x0, z0; Chunk* c; }; // (c: 0: not in this module yet)
  struct Outer { i32 i, j, n, segs; double x0, z0, st; const float* H; u8* own; };
  bool on; i32 in, uses; double T; game::Row<Piece> chunks; game::Row<Outer> tiles; game::Row<void*> own; // (T: an outer tile's side; own: what goes with the ground)
  int find(double i, double j) const { for (int q = 0; q < chunks.n; q++) if (chunks.p[q].i == i && chunks.p[q].j == j) return q; return -1; }
  void empty(Piece& p) { if (!p.c) return; const void* const all[] = {p.c->pos, p.c->phys, p.c->idx, p.c->start, p.c->list, p.c->tk}; if (!LENT) for (const void* a : all) hfree((void*)a); hfree(p.c); p.c = 0; in--; GND.li = 1e300; GND.last = 0; }
  Chunk* chunk(double i, double j) {
    int q = find(i, j); if (q < 0) return 0; if (!chunks.p[q].c) { if (in >= CHUNKS_IN) { int o = -1; for (int k = 0; k < chunks.n; k++) if (chunks.p[k].c && (o < 0 || chunks.p[k].used < chunks.p[o].used)) o = k; empty(chunks.p[o]); } p_piece((i32)i, (i32)j); }
    chunks.p[q].used = ++uses; return chunks.p[q].c; }
  void drop(double i, double j) { const int q = find(i, j); if (q < 0) return; empty(chunks.p[q]); chunks.cut(q); }
  const Outer* tile(double x, double z) const { if (T <= 0) return 0; const double i = fl(x / T), j = fl(z / T); for (int q = 0; q < tiles.n; q++) if (tiles.p[q].i == i && tiles.p[q].j == j) return tiles.p + q; return 0; }
  void untile(int i, int j) { for (int q = 0; q < tiles.n; q++) if (tiles.p[q].i == i && tiles.p[q].j == j) { hfree(tiles.p[q].own); tiles.cut(q); return; } }
  double outside(double x, double z) const { const Outer* t = tile(x, z); return t ? tileHeight(t->H, t->x0, t->z0, t->st, t->segs, t->n, x, z) : NONE_H; } // (past the core: the outer tile's there; none built: NaN)
};
static JobGround JG;
static Chunk* jobChunk(double i, double j) { return JG.chunks.n ? JG.chunk(i, j) : 0; }
