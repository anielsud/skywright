// The workers, as what asks them for something has them: a job carried to one of them, its answer read, and whoever asked told that it is there. Who gets a worker, and in what order answers are taken in:
// queue.h; what a job is: jobs.cpp. The host gives the threads and nothing else: the website's are its stream workers (src/pool.js, src/crewK.js), the app's come of kern/native/crew.cpp.
//   post     a job to its worker; worker -1: done here, now: how it ended (jobKinds.h JobEnd), its answer there to be read under its number
//   size, read   an answer's kth buffer: how long it is; bytes of it, straight to where they are to stay. Of a job that failed the one buffer is why, in words
//   drop     an answer done with
//   join     who asks under a generation of the queue's: told(self, n, end) of each answer, in the place it is of; end JOB_ASKS: heights are wanted: posted again, under the same number, with them. n 0: a worker
//            was lost, and what it had with it (Q.find says what is still on its way)
// An answer's bytes stay the host's till they are asked for: they go from where the worker left them to their place in one copy
#pragma once
#include "door.h"
namespace game { namespace crew {
struct Sent { uptr at, n; i32 of, k; }; // (bytes that go with a job: at `at` here; of: not 0: that answer's kth buffer, from `at` on)
struct Post { i32 worker, n, kind, of; uptr b, nb, x, nx; }; // (of: whose: 0 no World's; what is done here is done by a builder of its own, and its worker stands on that World's ground)
} }
#ifdef __wasm__
IMPORT(crewPost) int p_crewPost(const game::crew::Post* o);
IMPORT(crewBuf) int p_crewBuf(int n, int k, u32 at, u32 bytes, void* to);
IMPORT(crewDrop) void p_crewDrop(int n);
IMPORT(crewIdle) void p_crewIdle(int of);
#else
extern "C" { int p_crewPost(const game::crew::Post* o); int p_crewBuf(int n, int k, u32 at, u32 bytes, void* to); void p_crewDrop(int n); void p_crewIdle(int of); int p_crewDone(int* end); int p_crewSize(); } // (kern/native/crew.cpp)
#endif
namespace game { namespace crew {
typedef void (*Told)(void* self, int n, int end);
struct Client { i32 gen; void* self; Told told; OnePlace* at; };
static Row<Client>& clients() { static Row<Client> L; return L; }
static int post(const Post& o) { Aside s; return p_crewPost(&o); }
static int size(int n, int k) { Aside s; return p_crewBuf(n, k, 0, 0, 0); }
static void read(int n, int k, u32 at, u32 bytes, void* to) { if (!bytes) return; Aside s; p_crewBuf(n, k, at, bytes, to); }
static void drop(int n) { Aside s; p_crewDrop(n); }
static void idle(int of) { Aside s; p_crewIdle(of); }
static int here() { static i32 n = 0; return n = n < -2000000000 ? -1 : n - 1; } // (a number for one that is done here: none of the queue's)
// why a job failed, into o (most bytes, an end mark with them)
static void whyOf(int n, char* o, int most) { const int m = (int)lo(size(n, 0), most - 1); read(n, 0, 0, (u32)m, o); o[m] = 0; }
static void join(int gen, void* self, Told told, OnePlace* at) { AtHome h; clients().push({gen, self, told, at}); }
static void leave(int gen) { Row<Client>& L = clients(); for (int k = L.n; k--;) if (L.p[k].gen == gen) L.cut(k); }
struct There { OnePlace* was; There(OnePlace* p) : was(placeNow()) { turnTo(p); } ~There() { turnTo(was); } };
// job n's answer is there
static void back(queue::JobQueue* Q, int n, int end) {
  const int k = Q->find(n), gen = k < 0 ? 0 : Q->jobs.p[k].gen; if (!Q->back(n, end)) { drop(n); return; } if (end != JOB_ASKS) Q->take(n);
  const Row<Client>& L = clients(); for (int c = 0; c < L.n; c++) if (L.p[c].gen == gen) { const Client C = L.p[c]; There t(C.at); C.told(C.self, n, end); return; } Q->done(n); drop(n);
}
static void lost() { Row<Client> L = {}; { AtHome h; for (int c = 0; c < clients().n; c++) L.push(clients().p[c]); } for (int c = 0; c < L.n; c++) { There t(L.p[c].at); L.p[c].told(L.p[c].self, 0, 0); } hfree(L.p); }
// the queue of the app's threads (0: it has none: every job is done here); what they have done since is taken in: once a frame
#ifndef __wasm__
static queue::JobQueue* theirs() { static queue::JobQueue* Q = 0; static int n = 0; const int m = p_crewSize(); if (m && !Q) { AtHome h; Q = jqNew(m); n = m; } return m ? Q : 0; }
static void takeIn() { queue::JobQueue* Q = theirs(); if (!Q) return; for (int n, end; (n = p_crewDone(&end));) back(Q, n, end); }
#else
static queue::JobQueue* theirs() { return 0; } // (the page gives its own as it takes a World over)
static void takeIn() {}
#endif
} }
EX(crewBack) void crewBack(game::queue::JobQueue* Q, int n, int end) { game::crew::back(Q, n, end); }
EX(crewLost) void crewLost() { game::crew::lost(); }
