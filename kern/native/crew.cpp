// The stream workers of the app, as kern/crew.h asks for them: threads that do jobs (kern/jobs.cpp), each what it is sent in order. The host says how many, once: crewStart(n); none: every job is done where it is
// asked for. A job's bytes are copied as it is sent, so whoever asked may let go of them at once; its answer lies here till it is dropped. All but the threads' own part is for the game's thread alone.
#include <condition_variable>
#include <deque>
#include <mutex>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <thread>
#include <unordered_map>
#include <vector>
typedef unsigned int u32; typedef int i32; typedef uintptr_t uptr;
struct Ext { uptr at, n; }; struct Buf { i32 bytes, shared, from, n; }; struct Piece { uptr at; i32 bytes, to; }; struct Out { i32 bufs, pieces; const Buf* buf; const Piece* piece; const char* why; }; // (kern/jobs.cpp JobExt, JobBuf, JobOut)
struct Sent { uptr at, n; i32 of, k; }; struct Post { i32 worker, n, kind, of; uptr b, nb, x, nx; }; // (kern/crew.h)
extern "C" { void kernThreadBegin(); int build_jobRun(int, const unsigned char*, u32, Ext*, int); const Out* build_jobAnswer(); void build_jobOver(); }
namespace {
struct Block { void* p = nullptr; size_t n = 0; Block() {} Block(const void* q, size_t m) : p(malloc(m ? m : 1)), n(m) { if (m && q) memcpy(p, q, m); } Block(Block&& o) : p(o.p), n(o.n) { o.p = nullptr; } Block& operator=(Block&& o) { free(p); p = o.p; n = o.n; o.p = nullptr; return *this; } ~Block() { free(p); } };
struct Job { i32 n, kind; Block b; std::vector<Block> x; };
struct Answer { i32 n = 0, end = 0; std::vector<Block> bufs; };
struct Hand { std::mutex m; std::condition_variable some; std::deque<Job> in; std::thread t; };
std::vector<Hand*> hands; std::mutex gate; std::deque<Answer> done; std::unordered_map<i32, Answer> kept; // (done: under gate; kept: the game's thread's)
Answer does(const Job& j) {
    std::vector<Ext> x; for (const Block& e : j.x) x.push_back({ (uptr)e.p, e.n }); Answer A; A.n = j.n; A.end = build_jobRun(j.kind, (const unsigned char*)j.b.p, u32(j.b.n), x.data(), int(x.size())); const Out* O = build_jobAnswer();
    if (A.end > 1) A.bufs.push_back(Block(O->why, strlen(O->why))); // (it failed: why)
    else for (int k = 0; k < O->bufs; k++) { Block b(nullptr, size_t(O->buf[k].bytes)); for (int q = O->buf[k].from; q < O->buf[k].from + O->buf[k].n; q++) memcpy((char*)b.p + O->piece[q].to, (const void*)O->piece[q].at, size_t(O->piece[q].bytes)); A.bufs.push_back(std::move(b)); }
    build_jobOver(); return A;
}
void work(Hand* H) { kernThreadBegin(); for (;;) { std::unique_lock<std::mutex> l(H->m); H->some.wait(l, [&] { return !H->in.empty(); }); Job j = std::move(H->in.front()); H->in.pop_front(); l.unlock(); Answer A = does(j); if (!j.n) continue; std::lock_guard<std::mutex> g(gate); done.push_back(std::move(A)); } }
}
extern "C" {
void crewStart(int n) { for (int k = int(hands.size()); k < n && k < 8; k++) { Hand* H = new Hand; hands.push_back(H); H->t = std::thread(work, H); H->t.detach(); } } // (8: queue.h MOST)
int p_crewSize() { return int(hands.size()); }
int p_crewPost(const Post* o) {
    Job j; j.n = o->n; j.kind = o->kind; j.b = Block((const void*)o->b, o->nb); const Sent* x = (const Sent*)o->x; for (uptr k = 0; k < o->nx; k++) { const Sent& s = x[k]; if (!s.of) { j.x.push_back(Block((const void*)s.at, s.n)); continue; } const auto a = kept.find(s.of); if (a == kept.end()) abort(); j.x.push_back(Block((const char*)a->second.bufs[size_t(s.k)].p + s.at, s.n)); }
    if (o->worker < 0) { static bool begun = false; if (!begun) { begun = true; kernThreadBegin(); } Answer A = does(j); const int e = A.end; if (j.n) kept[j.n] = std::move(A); return e; }
    Hand* H = hands[size_t(o->worker)]; { std::lock_guard<std::mutex> l(H->m); H->in.push_back(std::move(j)); } H->some.notify_one(); return 0;
}
// the next that is done, 0 none: kept from now on
int p_crewDone(int* end) { Answer A; { std::lock_guard<std::mutex> g(gate); if (done.empty()) return 0; A = std::move(done.front()); done.pop_front(); } const int n = A.n; *end = A.end; kept[n] = std::move(A); return n; }
int p_crewBuf(int n, int k, u32 at, u32 bytes, void* to) { const auto a = kept.find(n); if (a == kept.end()) abort(); if (size_t(k) >= a->second.bufs.size()) return 0; const Block& b = a->second.bufs[size_t(k)]; if (!to) return int(b.n); if (size_t(at) + bytes > b.n) abort(); memcpy(to, (const char*)b.p + at, bytes); return int(bytes); }
void p_crewDrop(int n) { kept.erase(n); }
void p_crewIdle(int) {} // (the builder of what is done here is the thread's own: it stays)
}
