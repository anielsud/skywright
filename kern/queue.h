// One queue for all of streaming's work off the main thread, and one budget for its work on it. This is what whoever needs something made asks through
// (the ground, the roads, New York, what grows, the new ground's squares), and what hands the made things back. The main thread's alone: nothing here is called from
// a worker, nothing here waits, and the time is always an argument. The making itself is behind one other door, kern/jobs.cpp jobRun: a job's bytes in, its answer's out, on
// any thread, of the kinds in kern/jobKinds.h. Neither knows the other: whoever runs the workers (src/pool.js; the app's threads) carries the bytes between them.
//
// A PIECE OF THE GAME ASKS LIKE THIS
//   g = Q.begin()                      once a World, or a streamer of one: a generation. All it asks for is under it
//   j = Q.ask(g, {what, holds, most, urgency, on}, now)
//                                      may I send a job now? 0: no, ask again next frame (nothing is kept of what it was for: what is wanted may have changed by then).
//                                      Else the job's number, a worker its own: Q.worker(j). So the bytes are only made once there is somebody to do them, of what is wanted then
//   ... make its bytes, send them to that worker with the number: Q.sent(worker) ...
//   Q.back(j, end)                     its answer has come (end: jobKinds.h JobEnd). false: nobody wants it any more (its World gone, or given up): drop the bytes. JOB_ASKS: the worker
//                                      stays the job's: find the heights, send the same bytes again with them under the same number. Anything else: it is there to be taken in
//   j = Q.next(g)                      the next answer to be taken in, 0 none: lowest number first, whichever thread was done first, so two runs that ask the same take in the same.
//                                      One call an answer: a frame's budget stops between two
//                                      (Q.take(j): it has been read, and isn't the next one any more)
//   Q.done(j)                          taken in, or given up: a worker that was held for it is free again (one not held: from back on)
//   Q.end(g)                           the World gone: all its jobs with it. What is still being made for it is dropped as it comes back: g is never given out again, nor is a number
//   Q.lost(worker)                     it failed: its jobs are gone, each said once by Q.failed()
//
// WHO GETS A WORKER
//   what      the asker's own word for its kind of work: at most `most` of one `what` of one generation at a time
//   holds     a job that takes a worker to itself (it may ask for heights halfway, and the worker keeps what the city or the woods sent it before). Only a worker nobody holds, the one with the
//             fewest of the layout's chunks waiting, the first of those; and never the last one free, where there are two or more: that is kept for the ground under the aircraft
//   else      a small job of its own (a chunk of the layout, a square): always taken; the least loaded worker, a held one counting as HELD more. queued: counted as waiting there (chunks)
//   on        this worker or none (what it needs was sent there before); -1: any
//   urgency   lower goes first, whatever the kind. Who asks is served as it asks; but one refused is remembered WAITS ms, and while it waits a less urgent one is refused what the
//             first could have had. The same urgency: in the order they ask, as if this weren't here
//
// WHEN A PIECE OF THE GROUND MAY BE FREED (the app; a browser's shared memory frees itself)
//   The jobs' ground (kern/jobGround.h) is read by every thread where it lies in the main thread's heap. Each worker does what it is sent in order. So: tell every worker that it goes
//   (JOB_GROUND GR_DROP, GR_UNTILE, GR_UNSQUARE ..., each counted by sent), then Q.leaving(id); Q.gone() gives the id back once every worker has done (Q.did) all that it had been sent by then.
//   Free it then, never before: a job begun before the drop may still be reading it.
//
// THE BUDGET (Budget): one share of the frame's milliseconds for all the main thread's streaming, split by weight among those that had work last frame.
//   frame()                            a frame begins
//   grant(who, now, fixed)             how long this one may take (fixed: under the test stepper, and before a frame was measured). Then spent(who, now)
//   over(js)                           the frame is done, its JavaScript (or all of the main thread's work) took js: the next frame's share out of it
//   Slice                              a loop's own: more(now) while there is room for one more thing; under the test stepper so many things, never the time
#pragma once
#include "row.h"
namespace game { namespace queue {
struct Ask { i32 what, holds, most, queued, on; double urgency; };
struct JobQueue {
  static const int MOST = 8, HELD = 4; static constexpr double WAITS = 250;
  struct One { i32 n, gen, what, on; bool holds, queued, back; }; // (n: its number; on: whose; back: its answer is there, not yet taken in)
  struct Worker { i32 held, waiting; double sent, did; }; // (held: by which job, 0 none; waiting: the layout's chunks there; messages sent, and done)
  struct Wait { i32 gen, what; double urgency, till; }; // (one refused)
  struct Gone { i32 id; double at[MOST]; };
  i32 nW, lastJob, lastGen, waits; Worker w[MOST]; Row<One> jobs; Row<i32> gens, bad; Row<Wait> wait; Row<Gone> leave;

  void open(int n) { nW = n < 1 ? 1 : n > MOST ? MOST : n; }
  void close() { hfree(jobs.p); hfree(gens.p); hfree(bad.p); hfree(wait.p); hfree(leave.p); }
  int find(int n) const { int a = 0, b = jobs.n; while (a < b) { const int m = (a + b) >> 1; if (jobs.p[m].n < n) a = m + 1; else b = m; } return a < jobs.n && jobs.p[a].n == n ? a : -1; } // (they are in order of their numbers)
  bool on(int gen) const { for (int k = 0; k < gens.n; k++) if (gens.p[k] == gen) return true; return false; }
  int begin() { gens.push(++lastGen); return lastGen; }
  void end(int gen) {
    for (int k = 0; k < gens.n; k++) if (gens.p[k] == gen) { gens.cut(k); break; } for (int k = wait.n; k--;) if (wait.p[k].gen == gen) wait.cut(k);
    for (int k = jobs.n; k--;) { One& j = jobs.p[k]; if (j.gen != gen) continue; if (w[j.on].held == j.n) w[j.on].held = 0; if (j.queued && !j.back) j.gen = 0; else jobs.cut(k); } // (a chunk still there is one more waiting there, whoever's it was, till it is back)
  }
  int load(int k) const { return w[k].waiting + (w[k].held ? HELD : 0); }
  bool full() const { int n = 0; for (int k = 0; k < nW; k++) n += w[k].held != 0; return n >= (nW > 2 ? nW - 1 : 1); }
  // which worker a job would get, -1 none
  int place(int gen, const Ask& a) const {
    if (!a.holds) { if (a.on >= 0) return a.on < nW ? a.on : -1; int b = 0; for (int k = 1; k < nW; k++) if (load(k) < load(b)) b = k; return b; }
    if (full()) return -1; int n = 0; for (int k = 0; k < jobs.n; k++) n += jobs.p[k].holds && jobs.p[k].gen == gen && jobs.p[k].what == a.what; if (n >= a.most) return -1;
    if (a.on >= 0) return a.on < nW && !w[a.on].held ? a.on : -1; int b = -1; for (int k = 0; k < nW; k++) if (!w[k].held && (b < 0 || w[k].waiting < w[b].waiting)) b = k; return b;
  }
  int ask(int gen, const Ask& a, double now) {
    if (!on(gen)) return 0; int k = place(gen, a);
    if (a.holds) {
      for (int q = wait.n; q--;) if (now >= wait.p[q].till || (wait.p[q].gen == gen && wait.p[q].what == a.what)) wait.cut(q);
      if (k >= 0) for (int q = 0; q < wait.n; q++) if (wait.p[q].urgency < a.urgency) { k = -1; break; }
      if (k < 0) { wait.push({gen, a.what, a.urgency, now + WAITS}); return 0; }
    }
    if (k < 0) return 0; const int n = ++lastJob; jobs.push({n, gen, a.what, k, a.holds != 0, !a.holds && a.queued, false}); if (a.holds) w[k].held = n; else if (a.queued) w[k].waiting++; return n;
  }
  int worker(int n) const { const int k = find(n); return k < 0 ? -1 : jobs.p[k].on; }
  bool back(int n, int end) {
    const int k = find(n); if (k < 0) return false; One& j = jobs.p[k]; if (j.back) return false; if (j.queued && w[j.on].waiting) w[j.on].waiting--; if (!j.gen) { jobs.cut(k); return false; } if (end != 1) j.back = true; return true; // (1: jobKinds.h JOB_ASKS)
  }
  int next(int gen) const { for (int k = 0; k < jobs.n; k++) if (jobs.p[k].back && jobs.p[k].gen == gen) return jobs.p[k].n; return 0; }
  // (an answer in hand is taken off the list of those to be taken in; the worker it holds stays its own till done: its reader may want that)
  void take(int n) { const int k = find(n); if (k < 0) return; if (jobs.p[k].holds) jobs.p[k].back = false; else jobs.cut(k); }
  void done(int n) { const int k = find(n); if (k < 0) return; One& j = jobs.p[k]; if (w[j.on].held == n) w[j.on].held = 0; if (j.queued && !j.back) { j.gen = 0; return; } jobs.cut(k); }
  void lost(int k) { if (k < 0 || k >= nW) return; for (int q = jobs.n; q--;) if (jobs.p[q].on == k && !jobs.p[q].back) { if (jobs.p[q].gen) bad.push(jobs.p[q].n); jobs.cut(q); } w[k].held = w[k].waiting = 0; w[k].did = w[k].sent; }
  int failed() { if (!bad.n) return 0; int a = 0; for (int k = 1; k < bad.n; k++) if (bad.p[k] < bad.p[a]) a = k; const int n = bad.p[a]; bad.cut(a); return n; }
  void sent(int k) { if (k >= 0 && k < nW) w[k].sent++; }
  void did(int k) { if (k >= 0 && k < nW && w[k].did < w[k].sent) w[k].did++; }
  void leaving(int id) { Gone g = {id, {}}; for (int k = 0; k < nW; k++) g.at[k] = w[k].sent; leave.push(g); }
  int gone() { for (int q = 0; q < leave.n; q++) { bool all = true; for (int k = 0; k < nW && all; k++) all = w[k].did >= leave.p[q].at[k]; if (all) { const int id = leave.p[q].id; leave.cut(q); return id; } } return 0; }
};

// ---- the budget. The share: a third of the rest of the frame's work (averaged over recent frames; not of the whole frame, or streaming's own time would grow its share), so about a quarter of
// the main thread on a slow machine; on a fast one six tenths of the room left before a frame at 60 a second, if that is more
enum { B_LAYOUT, B_CITY, B_ROADS, B_FLORA, B_TILES, B_LATER, B_FAR, B_WHO }; // (who: src/frameBudget.js WHO)
struct Budget {
  static constexpr double PART = 1.0 / 3, ROOM = 0.6, TARGET = 1000.0 / 60, LEAST = 2, MOST = 12, FIRST = 6;
  double share, rest, used, by[B_WHO], from[B_WHO], lastShare, lastUsed, lastBy[B_WHO]; i32 busy, was, now, last; // (rest: NaN: no frame measured yet; busy, was: who had work this frame, the last; from: when each began, NaN not; now, last: whose time was counted)
  void open() { *this = {}; share = lastShare = FIRST; rest = __builtin_nan(""); for (double& t : from) t = rest; }
  void frame() { was = busy; busy = now = 0; used = 0; for (int k = 0; k < B_WHO; k++) { by[k] = 0; from[k] = __builtin_nan(""); } }
  void over(double js) { const double r = hi(0, js - used); rest = rest == rest ? rest + (r - rest) * 0.1 : r; lastShare = share; lastUsed = used; last = now; for (int k = 0; k < B_WHO; k++) lastBy[k] = by[k]; share = lo(MOST, hi(hi(LEAST, rest * PART), (TARGET - rest) * ROOM)); }
  double grant(int who, double t, double fixed, bool step) { static const double W[B_WHO] = {3, 3, 2, 2, 2, 1, 1}; busy |= 1 << who; from[who] = t; if (step || !(rest == rest)) return fixed; double sum = W[who]; for (int k = 0; k < B_WHO; k++) if (k != who && was >> k & 1) sum += W[k]; return share * W[who] / sum; }
  void spent(int who, double t) { if (!(from[who] == from[who])) return; const double ms = t - from[who]; from[who] = __builtin_nan(""); used += ms; by[who] += ms; now |= 1 << who; }
};
struct Slice { double t0, ms; i32 left; bool step; bool more(double now) { return step ? left-- > 0 : now - t0 < ms; } }; // (left: how many things under the test stepper)

// ---- the page's way in (src/pool.js, src/frameBudget.js): the session's, in its module
EX(jqNew) JobQueue* jqNew(int workers) { JobQueue* q = (JobQueue*)halloc(sizeof(JobQueue)); memset((void*)q, 0, sizeof *q); q->open(workers); return q; }
EX(jqFree) void jqFree(JobQueue* q) { q->close(); hfree(q); }
EX(jqBegin) int jqBegin(JobQueue* q) { return q->begin(); }
EX(jqEnd) void jqEnd(JobQueue* q, int gen) { q->end(gen); }
EX(jqAsk) int jqAsk(JobQueue* q, int gen, int what, int holds, int most, int queued, int on, double urgency, double now) { return q->ask(gen, {what, holds, most, queued, on, urgency}, now); }
EX(jqWorker) int jqWorker(JobQueue* q, int n) { return q->worker(n); }
EX(jqBack) int jqBack(JobQueue* q, int n, int end) { return q->back(n, end); }
EX(jqNext) int jqNext(JobQueue* q, int gen) { const int n = q->next(gen); if (n) q->take(n); return n; }
EX(jqDone) void jqDone(JobQueue* q, int n) { q->done(n); }
EX(jqLost) void jqLost(JobQueue* q, int k) { q->lost(k); }
EX(jqFailed) int jqFailed(JobQueue* q) { return q->failed(); }
EX(jqSent) void jqSent(JobQueue* q, int k) { q->sent(k); }
EX(jqDid) void jqDid(JobQueue* q, int k) { q->did(k); }
EX(jqLeaving) void jqLeaving(JobQueue* q, int id) { q->leaving(id); }
EX(jqGone) int jqGone(JobQueue* q) { return q->gone(); }
EX(jqLoad) int jqLoad(JobQueue* q, int k) { return q->load(k); }
EX(jqHeld) int jqHeld(JobQueue* q, int k) { return q->w[k].held; }
EX(jqJobs) int jqJobs(JobQueue* q) { return q->jobs.n; }
EX(fbNew) Budget* fbNew() { Budget* b = (Budget*)halloc(sizeof(Budget)); b->open(); return b; }
EX(fbFrame) void fbFrame(Budget* b) { b->frame(); }
EX(fbOver) void fbOver(Budget* b, double js) { b->over(js); }
EX(fbGrant) double fbGrant(Budget* b, int who, double now, double fixed, int step) { return b->grant(who, now, fixed, step); }
EX(fbSpent) void fbSpent(Budget* b, int who, double now) { b->spent(who, now); }
} }
namespace game { namespace crew { struct Sent { uptr at, n; i32 of, k; }; } } // (bytes that go with a job: n at `at` here; of: not 0: that answer's kth buffer, from `at` on)
