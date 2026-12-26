// The road tiles in play: what roadTiles.h says is next is made and put in from here, a call a frame (src/roadsK.js is the page's side). One of it for each World, in its place.
//   a tile     its job (JOB_TILE; before the first of all the network's, JOB_NET) goes to a worker held for it, one at a time; its answer is taken in at the next frame; then its lamps, LAMPS ms
//              at a time, and it is done. A worker that asks for heights gets this ground's at the next frame, with the same bytes again
//   here       with no worker (Node, the test stepper), one that failed, or a tile wanted now: made at once, on this ground. A job a worker had is given up then
//   the time   the frame's share (queue.h Budget), or as many ms as asked; under the stepper so many tiles
#pragma once
#include "door.h"
#include "roadTiles.h"
#include "here.h"
namespace game {
enum { DR_GROUND, DR_POST, DR_MADE }; // (roadsK.js, in this order. GROUND: every worker is to have this World's ground; POST: where a RoadPost is; MADE: the same, of one made here: for tests, once they listen)
struct RoadPost { i32 worker, n, kind, asked; uptr pack, pts, hs; }; // (pack: roads.h PK; asked: how many heights go with it, their points (three numbers each) at pts, at hs what they are)
struct RoadFlow {
  static constexpr double LAMPS = 2, SHARE = 4;
  enum { NONE, NET, TILE, LIGHT }; enum { MADE, WAITS, PAUSE }; // (the tile in hand: at its network, its job, its lamps. What a go at it comes to)
  RoadTiles* g; i32 who; queue::JobQueue* q; queue::Budget* fb; i32 gen, job, at; bool off, here, known, heard; // (off: a worker failed with a job of these: all made here from then on; known: the network's junctions are in)
  u8 *came, *block; i32 end; Row<double> pts, hs, want; // (came: a job's answer, end how it ended, -1 not there yet; block: the tile's, till its lamps are placed; want: the points asked for)

  void giveUp() { if (job) { AtHome s; q->done(job); } job = 0; hfree(came); came = 0; end = -1; pts.n = hs.n = want.n = 0; }
  const RoadTiles::Arrays* arrays(int kind) { return kind == JOB_NET ? g->netArrays() : g->arrays(); }
  void say(int what, int kind, int worker) { const RoadTiles::Arrays* A = arrays(kind); packJob(kind == JOB_NET ? 0 : 1, A->p, A->n); const RoadPost o = {worker, job, kind, hs.n, (uptr)&PK, (uptr)pts.p, (uptr)hs.p}; door(who, what, (double)(uptr)&o); atrim(); }
  // the network's job, or the tile's: true: `out` is its answer, a block of the heap's; false: a worker has it, or there is none free
  bool run(int kind, bool now, u8*& out) {
    if (!here && !off && !now) {
      if (!job) { if (!gen) { { AtHome s; gen = q->begin(); } door(who, DR_GROUND); } AtHome s; job = q->ask(gen, {kind == JOB_NET ? 1 : 2, 1, 1, 0, -1, 0}, p_clock()); if (!job) return false; }
      else if (end == JOB_ASKS) { const int n = want.n / 3; for (int k = 0; k < want.n; k++) pts.push(want.p[k]); double* h = (double*)halloc(n * 8 + 8); roadHeights(want.p, n, h); for (int k = 0; k < n; k++) hs.push(h[k]); hfree(h); want.n = 0; }
      else if (end == JOB_DONE) { out = came; came = 0; giveUp(); return true; }
      else if (end < 0) return false; if (end <= JOB_ASKS) { end = -1; say(DR_POST, kind, q->worker(job)); return false; }
    }
    giveUp(); if (heard) say(DR_MADE, kind, -1); out = RoadTiles::here(kind == JOB_NET ? 0 : 1, (RoadTiles::Arrays*)arrays(kind)); atrim(); return true;
  }
  // the tile in hand taken further
  int go(bool now) {
    if (at == NET) { if (!known) { u8* B = 0; if (!run(JOB_NET, now, B)) return WAITS; g->net(B); known = true; atrim(); } at = TILE; }
    if (at == TILE) { const RoadTiles::Job& c = g->cur; if (c.of[0].n || c.of[1].n || c.of[2].n || c.st.n) { if (!run(JOB_TILE, now, block)) return WAITS; } at = LIGHT; }
    const double t = p_clock(); while (!g->cur.rest && g->lamps(g->cur.tile, g->mine)) if (p_clock() - t > LAMPS) return PAUSE;
    u8* B = block; block = 0; at = NONE; g->done(B); return MADE;
  }
  // a frame, the camera at (x, z). ms: how long it may take (NaN: its share); within: those as near as this, now. Whether every one of those is there
  bool frame(double x, double z, double ms, double within, bool step, bool onPage) {
    const bool share = ms != ms; here = onPage || !q; if (here && job) giveUp(); if (share && !within && at == NONE && g->still(x, z)) return true;
    const double t0 = p_clock(); const bool todo = g->look(x, z, within, step); int n = 0; if (share) ms = todo && fb ? fb->grant(queue::B_ROADS, p_clock(), SHARE, step) : SHARE; const auto over = [&]() { return step ? n >= hi(1, ms) : p_clock() - t0 > ms; };
    for (;;) {
      if (at == NONE) { if (!g->begin(over(), within)) break; at = NET; }
      const bool now = step || (within > 0 && g->near(g->cur.tile) <= within); int r; do r = go(now); while (r == PAUSE && (now || !over())); if (r != MADE) break; n++;
    }
    if (at == NONE && !over() && g->rest()) at = NET; /* (what the layout covered of a tile, now the camera has left it: from the next frame, as a tile) */
    while (g->again() && !over()) {} /* (the lamps over chunks arrived since: a road's at least a frame, #469) */
    if (fb) fb->spent(queue::B_ROADS, p_clock()); return g->end(n, within);
  }
  void answer(int n, int how, u8* b, u32 bytes) { if (!job || n != job || end >= 0) { hfree(b); return; } end = how; if (how == JOB_ASKS) { const double* Q = (const double*)b; for (u32 k = 0; k < bytes / 8; k++) want.push(Q[k]); hfree(b); } else came = b; }
  // a worker failed. Whether it had a job of these
  bool dead() { if (!job || q->find(job) >= 0) return false; job = 0; giveUp(); return off = true; }
  void close() { giveUp(); if (gen) { AtHome s; q->end(gen); } hfree(block); hfree(pts.p); hfree(hs.p); hfree(want.p); hfree(this); }
};
}
using game::RoadFlow; using game::RoadTiles;
// the tiles g (roadTiles.h rgNew) in play; q: the workers' queue, 0: none
EX(rfNew) RoadFlow* rfNew(int who, RoadTiles* g, game::queue::JobQueue* q, game::queue::Budget* fb) { RoadFlow* F = (RoadFlow*)halloc(sizeof(RoadFlow)); memset((void*)F, 0, sizeof *F); F->who = who; F->g = g; F->q = q; F->fb = fb; F->end = -1; return F; }
EX(rfFrame) int rfFrame(RoadFlow* F, double x, double z, double ms, double within, int step, int here) { return F->frame(x, z, ms, within, step, here); }
EX(rfAnswer) void rfAnswer(RoadFlow* F, int n, int end, u8* b, int bytes) { F->answer(n, end, b, bytes); } // (b: kept from here on)
EX(rfDead) int rfDead(RoadFlow* F) { return F->dead(); }
EX(rfOff) int rfOff(RoadFlow* F) { return F->off; }
EX(rfGen) int rfGen(RoadFlow* F) { return F->gen; }
EX(rfKnown) int rfKnown(RoadFlow* F, int now) { if (!F->known && now) { F->g->net(RoadTiles::here(0, F->g->netArrays())); F->known = true; atrim(); } return F->known; } // (now: made known here: tools and tests)
EX(rfHeard) void rfHeard(RoadFlow* F, int on) { F->heard = on; }
EX(rfEnd) void rfEnd(RoadFlow* F) { F->close(); }
