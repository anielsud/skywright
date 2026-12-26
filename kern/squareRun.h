// The new ground's squares in play: what squareStream.h wants is fetched, opened by a worker, put in, told of and let go of, from here, a call a frame (src/squares.js is the page's side: the files'
// bytes, and whoever listens). One of it for the World that has them, in the session's memory: the squares are the session's too.
//   a file     asked for (DS_FETCH), at most AT_ONCE on their way or being opened; one that doesn't come is asked for again, TRIES times in all, WAIT ms longer each time, unless there is none (gone)
//   a near one is opened over its far one's block (squares.h): its file waits here until that is in, and is let go of where that isn't coming (nears)
//   a job      JOB_SQUARE, to the least loaded worker; with none (Node), or under the test stepper, done on the page at once (inl). Its answer is the square as it stays: it is kept where it lies
//   put in     A_FRAME a frame in flight, all there are before the first view is in; in the order they came
//   let go     whoever drives or walks there first told (DS_LEAVE), then its ways and parts given back (bury)
//   lost       a file that is missing or broken: said once (DS_LOST), its square stays bare ground
#pragma once
#include "door.h"
#include "squareStream.h"
namespace squares {
using game::Row; using game::door;
enum { DS_NEAR, DS_LIBRARY, DS_FETCH, DS_POST, DS_PUT, DS_OUT, DS_LEAVE, DS_LOST }; // (groundDoor.js; NEAR: x, z; FETCH: a, c, what; PUT: a, c, what, 1: the first of it; OUT, LOST: a, c, what)
static const int TRIES = 3, AT_ONCE = 6, A_FRAME = 2; static const double WAIT = 1500, FIRST_VIEW = 2000;
struct Ask1 { i32 a, c, far, tries, job; double again; u8* z; u32 n; }; // (one on its way; again: when it is asked for once more, 0 not waiting for that; job: 0 not sent, -1 done here; z: its file, till it is answered)
struct Held1 { i32 a, c, far; u8* b; u32 n; };
struct Going {
  i32 who, sea, nNames, gen, lib, libTries; bool was, gone, inl; game::queue::JobQueue* q; double libAgain, toldX, toldZ, t0, readyAt; Row<Ask1> out; Row<Held1> done, held; const char *names, *off; // (lib: 0 none, 1 on its way, 2 in, 3 lost; was: the first view has been in; done: opened, not put in yet)
  double opened, bytes, ways, parts, putMs;
  bool hasTold;
  int find(int a, int c, int far) const { for (int k = 0; k < out.n; k++) if (out.p[k].a == a && out.p[k].c == c && out.p[k].far == far) return k; return -1; }
  int ofJob(int job) const { for (int k = 0; k < out.n; k++) if (out.p[k].job == job) return k; return -1; }

  // ---- the parts' library, before any of their files
  void library() { lib = 1; libAgain = 0; door(who, DS_LIBRARY); }
  // it came (z: opened, kept from here on), or didn't. what is wrong with it: placed::err
  int libraryCame(u8* z, u32 n, bool none) {
    if (z) { if (placed::library((placed::Lib*)z, n, names, off)) { lib = 2; return 0; } lib = 3; const int e = placed::err; hfree(z); return e ? e : -1; }
    if (none || ++libTries >= TRIES) { lib = 3; return -1; } libAgain = p_clock() + WAIT * libTries; return 0;
  }

  // ---- the files
  void pump() { int o[3]; while (!gone && out.n < AT_ONCE && next(o)) { out.push({o[0], o[1], o[2], 1, 0, 0, 0, 0}); door(who, DS_FETCH, o[0], o[1], o[2]); } }
  void again(double t) { if (libAgain && t >= libAgain) library(); for (int k = 0; k < out.n; k++) if (out.p[k].again && t >= out.p[k].again) { Ask1& e = out.p[k]; e.again = 0; e.tries++; door(who, DS_FETCH, e.a, e.c, e.far); } }
  void file(int a, int c, int far, u8* z, u32 n) { const int k = gone ? -1 : find(a, c, far); if (k < 0 || out.p[k].z) { hfree(z); return; } out.p[k].z = z; out.p[k].n = n; if (far) send(k); else { nears(); pump(); } }
  void missed(int a, int c, int far, bool none) { const int k = gone ? -1 : find(a, c, far); if (k < 0) return; Ask1& e = out.p[k]; if (none || e.tries >= TRIES) { fail(k); return; } e.again = p_clock() + WAIT * e.tries; }
  void fail(int k) { const Ask1 e = out.p[k]; out.cut(k); hfree(e.z); came(e.a, e.c, e.far, true); door(who, DS_LOST, e.a, e.c, e.far); if (e.far == 1) nears(); pump(); }

  // a far one on its way still, or opened and not put in yet
  bool coming(int a, int c) const { if (find(a, c, 1) >= 0) return true; for (int k = 0; k < done.n; k++) if (done.p[k].a == a && done.p[k].c == c && done.p[k].far == 1) return true; return false; }
  // the near files that are here and not sent: sent where the far one is in now; given up where it is not coming (what is wanted there is asked for again, far first)
  void nears() {
    for (int k = 0; k < out.n;) { const Ask1 e = out.p[k]; if (e.far || !e.z || e.job) { k++; continue; } const Slot* s = slot(e.a, e.c); if (s && s->f) { send(k); k = 0; continue; } if (coming(e.a, e.c)) { k++; continue; } out.cut(k); hfree(e.z); came(e.a, e.c, 0, false); k = 0; }
  }

  // ---- opened by a worker
  void send(int k) {
    Ask1& e = out.p[k]; areset(); game::Parcel P; P.open(1, 32); const i32 I[5] = {e.a, e.c, e.far, sea, nNames}; P.put(0, I, 5); game::Enclosed* x = anew<game::Enclosed>(2); x[0] = {(uptr)e.z, e.n}; const Slot* s = e.far ? 0 : slot(e.a, e.c); if (s && s->f) x[1] = {(uptr)s->f, s->f->stand};
    e.job = -1; if (!inl) { e.job = q->ask(gen, {1, 0, 1000000, 0, -1, 0}, p_clock()); if (!e.job) e.job = -1; } const int job = e.job;
    const game::Errand o = {job > 0 ? q->worker(job) : -1, job, JOB_SQUARE, e.far, (uptr)P.b, (uptr)P.at, (uptr)x, s && s->f ? 2u : 1u}; const int a = e.a, c = e.c, far = e.far; door(who, DS_POST, (double)(uptr)&o, a, c, far);
  }
  // its answer: b: the square (kept from here on); none: it can't be opened
  void opened1(int a, int c, int far, u8* b, u32 n) { const int k = gone ? -1 : find(a, c, far); if (k < 0) { hfree(b); return; } if (!b) { fail(k); return; } hfree(out.p[k].z); out.cut(k); done.push({a, c, far, b, n}); pump(); }
  // a worker failed: those it had won't come
  void dead() { for (int k = out.n; k--;) if (out.p[k].job > 0 && q->find(out.p[k].job) < 0) { hfree(out.p[k].z); out.cut(k); } nears(); }
  // the test stepper begun or ended: what a worker has is opened here instead, and the other way about
  void mode(bool here) {
    if (here == inl) return; inl = here; if (gen) { q->end(gen); gen = 0; } if (!inl) gen = q->begin(); for (int k = 0; k < out.n; k++) out.p[k].job = 0;
    for (;;) { int k = 0; while (k < out.n && (!out.p[k].far || !out.p[k].z || out.p[k].job)) k++; if (k == out.n) break; send(k); } nears();
  }

  // ---- put in, and let go
  void put1(const Held1& d) {
    const double t = p_clock(); const Slot* s = slot(d.a, d.c); const bool first = !s || !(s->n || s->f); came(d.a, d.c, d.far, false);
    if (!(d.far == 3 ? placed::put((placed::Head*)d.b) : d.far == 2 ? ::ways::put((::ways::Head*)d.b) : put((Head*)d.b))) { hfree(d.b); return; }
    held.push(d); bytes += d.n; if (d.far == 3) parts++; else if (d.far == 2) ways++; else opened++; door(who, DS_PUT, d.a, d.c, d.far, first); if (d.far != 2) putMs += p_clock() - t; if (d.far == 1) nears();
  }
  void dropped() {
    for (int k = 0; k < held.n;) { const Held1 h = held.p[k]; const Slot* s = slot(h.a, h.c); if (s && (h.far == 3 ? s->p != 0 : h.far == 2 ? s->w != 0 : h.far ? s->f != 0 : s->n != 0)) { k++; continue; } held.cut(k); if (h.far < 2) door(who, DS_OUT, h.a, h.c, h.far); }
    door(who, DS_LEAVE); bury(); nears();
  }
  double progress() const { const double k = squares::ready(FIRST_VIEW); return lib == 1 ? lo(k, .95) : k; }
  bool ready() { if (!was && progress() >= 1) { was = true; if (readyAt < 0) readyAt = p_clock() - t0; } return was; }

  // ---- a frame. here: jobs are done on the page; all: the test stepper's: everything that is there is put in
  void run(double x, double y, double z, bool all, bool here) {
    if (gone) return; const double t = p_clock(); mode(here); if (!hasTold || hyp2(x - toldX, z - toldZ) > 800) { hasTold = true; toldX = x; toldZ = z; door(who, DS_NEAR, x, z); } const bool loading = !ready(); again(t);
    for (int n = 0; done.n && (loading || all || n < A_FRAME); n++) { const Held1 d = done.p[0]; done.cut(0); put1(d); } if (look(x, y, z, t)) dropped(); pump();
  }
  void end() { if (gone) return; gone = true; if (gen) q->end(gen); for (int k = 0; k < out.n; k++) hfree(out.p[k].z); for (int k = 0; k < done.n; k++) hfree(done.p[k].b); hfree(out.p); hfree(done.p); hfree(held.p); hfree((void*)names); hfree((void*)off); hfree(this); }
};
}
using squares::Going;
// a World's squares begun, the index in (squareIndex, squareReach): q: the workers' queue, 0: none. names, off: texts of the parts' names (partLibrary), kept from here on; none: no parts
EX(sqNew) Going* sqNew(int who, game::queue::JobQueue* q, int sea, int nNames, const char* names, const char* off) {
  AtHome s; Going* G = (Going*)halloc(sizeof(Going)); memset((void*)G, 0, sizeof *G); G->who = who; G->q = q; G->sea = sea; G->nNames = nNames; G->names = names; G->off = off; G->inl = !q; if (q) G->gen = q->begin(); G->t0 = p_clock(); G->readyAt = -1; return G;
}
EX(sqLibrary) void sqLibrary(Going* G) { G->library(); }
EX(sqLibraryCame) int sqLibraryCame(Going* G, u8* z, int n, int none) { return G->libraryCame(z, n, none); } // (0: in, or asked for again; else lost, and why: partErr, -1 not that)
EX(sqRun) void sqRun(Going* G, double x, double y, double z, int all, int here) { G->run(x, y, z, all, here || !G->q); }
EX(sqFile) void sqFile(Going* G, int a, int c, int far, u8* z, int n) { G->file(a, c, far, z, n); }
EX(sqMissed) void sqMissed(Going* G, int a, int c, int far, int none) { G->missed(a, c, far, none); }
EX(sqOpened) void sqOpened(Going* G, int a, int c, int far, u8* b, int n) { G->opened1(a, c, far, b, n); }
EX(sqDead) void sqDead(Going* G) { G->dead(); }
EX(sqGen) int sqGen(Going* G) { return G->gen; }
EX(sqProgress) double sqProgress(Going* G) { return G->progress(); }
EX(sqReady) int sqReady(Going* G) { return G->ready(); }
EX(sqAgain) void sqAgain(Going* G) { G->was = false; } // (the first view is another's: tools)
// what it is at: files on their way, squares opened and not in, squares in; the library's state; how many were opened, their bytes, with ways, with parts, ms putting them in, when the first view was in (-1 not yet), as numbers
EX(sqState) const double* sqState(Going* G) { static double o[10]; const double v[10] = {(double)G->out.n, (double)G->done.n, (double)G->held.n, (double)G->lib, G->opened, G->bytes, G->ways, G->parts, G->putMs, G->readyAt}; memcpy(o, v, sizeof o); return o; }
// those that are in: a, c, what, where, bytes each
EX(sqHeld) const squares::Held1* sqHeld(Going* G) { return G->held.p; }
EX(sqLast) u8* sqLast(Going* G) { return G->held.p[G->held.n - 1].b; } // (the one just put in)
EX(sqEnd) void sqEnd(Going* G) { G->end(); }
