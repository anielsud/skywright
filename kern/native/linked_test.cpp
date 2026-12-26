// Every module of the game's C++ linked into one program (build.sh), its job modules doing real work: the stream workers' jobs through their one door (kern/jobs.cpp):
// the ground of New York and the other places, roads, railways, what grows, buildings; packed files opened (kern/inflate.cpp), a picture painted (kern/paint.cpp). dump.mjs wrote the
// jobs down, with what the browser's build answered to each. First one thread does them all, then several at once, every other time each at another kind: every byte the same,
// every time. What a job stands on is one copy for all of them, in memory nobody can write to (a write there ends the program).
// Then as the app will: the queue (kern/queue.h) hands the jobs to two threads and says when a piece of ground may be freed, and it is, at once (a read of it after ends the program).
// And the game's own module: its places entered and left, two at a time (kern/here.h).
//   linked_test DIR [THREADS [ROUNDS]]      KERN_EARLY=1: a piece freed as soon as it is dropped, not when the queue says: must fail
#include <algorithm>
#include <atomic>
#include <deque>
#include <execinfo.h>
#include <map>
#include <math.h>
#include <mutex>
#include <pthread.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <string>
#include <sys/mman.h>
#include <unistd.h>
#include <utility>
#include <vector>
typedef unsigned int u32; typedef unsigned short u16; typedef unsigned char u8; typedef int i32; typedef unsigned long long uptr; typedef long long iptr;
struct Ext { uptr at, n; }; struct Buf { i32 bytes, shared, from, n; }; struct Piece { uptr at; i32 bytes, to; }; struct Out { i32 bufs, pieces; const Buf* buf; const Piece* piece; const char* why; }; // (kern/jobs.cpp JobExt, JobBuf, JobOut)
extern "C" {
void kernThreadBegin(); void kernThreadEnd(); double p_clock();
int build_jobRun(int, const u8*, u32, Ext*, int); const Out* build_jobAnswer(); void build_jobOver(); double* build_layoutJob();
u32 inflate_room(); i32 inflate_gunzip(const u8*, u32, u8*, u32); void* inflate_xhalloc(u32); void inflate_xhfree(void*); void paint_reset(); struct Cx; Cx* paint_waves(int, const double*, int, const Cx*); void paint_normals(int, const Cx*, double, u8*);
void* game_jqNew(int); void game_jqFree(void*); int game_jqBegin(void*); void game_jqEnd(void*, int); int game_jqAsk(void*, int, int, int, int, int, int, double, double); int game_jqWorker(void*, int); int game_jqBack(void*, int, int); int game_jqNext(void*, int);
void game_jqDone(void*, int); void game_jqSent(void*, int); void game_jqDid(void*, int); void game_jqLeaving(void*, int); int game_jqGone(void*); int game_jqJobs(void*);
void game_worldIn(void*); void* game_worldNew(); void game_worldEnd(void*); double* game_worldUse(const void*); void* game_xhalloc(u32); void game_xhfree(void*); void* game_xaalloc(u32); void game_atrim(); double* game_events();
void* game_wxNew(u32); void game_wxFree(void*); void game_wxHour(void*, double, double); int game_wxFrame(void*, double, double, double, double, double, double, double, double);
void game_mappedSet(const double*, const i32*, const double*, const double*, const double*, const i32*, const i32*);
// what the modules ask of whoever runs them, and no job here does
}
int m_near(double, double) { abort(); }
extern "C" void fileAsk(u32, const char*, double) { abort(); }
enum { GROUND, CHUNK, SQUARE, NET, TILE, RAIL, WOODS, CELLS, TUFTS, CITY }; enum { ALL, SQ_IN, SQ_OUT, TILE_IN, TILE_OUT, CHUNK_IN, CHUNK_OUT, FORGET }; // (kern/jobKinds.h)

struct File { std::string name; std::vector<u8> b; };
static std::vector<File> PACKED; static std::atomic<int> bad{ 0 };
static void wrong(int th, const char* what, const std::string& of, long at) { if (bad++ < 12) printf("thread %d: %s %s: differs at %ld\n", th, of.c_str(), what, at); }
static void same(int th, const std::string& of, const char* what, const void* a, const void* b, size_t n) { if (n && memcmp(a, b, n)) { size_t k = 0; while (((const u8*)a)[k] == ((const u8*)b)[k]) k++; wrong(th, what, of, long(k)); } }

// ---- the jobs written down (dump.mjs): in memory that can only be read from here on
struct Job { std::string name; i32 kind, end; bool city; const u8* in; u32 n; std::vector<std::pair<const u8*, u32>> ext, buf; };
struct Set { std::string name; std::vector<Job> jobs; }; static std::vector<Set> SETS;
static size_t pages(size_t n) { const size_t P = (size_t)getpagesize(); return (n + P) / P * P; }
static u8* shut(const void* p, size_t n) { u8* m = (u8*)mmap(0, pages(n), PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANON, -1, 0); if (m == MAP_FAILED) abort(); if (n) memcpy(m, p, n); mprotect(m, pages(n), PROT_READ); return m; }
static void readSet(const std::string& name, const std::vector<u8>& f) {
  const u8* d = shut(f.data(), f.size()); size_t o = 0; const auto up = [](size_t n) { return (n + 15) & ~(size_t)15; }; Set S = { name, {} };
  while (o < f.size()) { const i32* h = (const i32*)(d + o); Job j = { name + " " + std::to_string(S.jobs.size()) + " (kind " + std::to_string(h[0]) + ")", h[0], h[3], h[5] != 0, 0, (u32)h[1], {}, {} }; o += up(32 + (size_t)(h[2] + h[4]) * 4); j.in = d + o; o += up(j.n);
    for (int k = 0; k < h[2] + h[4]; k++) { (k < h[2] ? j.ext : j.buf).push_back({ h[8 + k] ? d + o : 0, (u32)h[8 + k] }); o += up((size_t)h[8 + k]); } S.jobs.push_back(j); }
  SETS.push_back(S);
}
// its answer: each buffer put together of its pieces, as whoever takes it does
static std::vector<std::vector<u8>> taken() { const Out* O = build_jobAnswer(); std::vector<std::vector<u8>> B; for (int k = 0; k < O->bufs; k++) { std::vector<u8> b((size_t)O->buf[k].bytes); for (int q = O->buf[k].from; q < O->buf[k].from + O->buf[k].n; q++) memcpy(b.data() + O->piece[q].to, (const void*)O->piece[q].at, (size_t)O->piece[q].bytes); B.push_back(std::move(b)); } return B; }
static void check(int th, const Job& j, int end, const std::vector<std::vector<u8>>& B) {
  if (end != j.end) return wrong(th, "ended another way", j.name, end); if (B.size() != j.buf.size()) return wrong(th, "how many buffers", j.name, (long)B.size());
  for (size_t k = 0; k < B.size(); k++) if (B[k].size() != j.buf[k].second) wrong(th, "how long", j.name, (long)k); else same(th, j.name, ("buffer " + std::to_string(k)).c_str(), B[k].data(), j.buf[k].first, B[k].size()); }
// a job's bytes are its own: a copy, gone once it is done. What a ground or a far group is made of stays where it lies
static thread_local const Job* AT; // (what this thread is at: said if the program falls)
static void fell(int sig, siginfo_t* i, void*) { char s[300]; int n = snprintf(s, sizeof s, "fell (signal %d) at %s, address %p: read after it was freed, or written to where it is only lent\n", sig, AT ? AT->name.c_str() : "no job", i->si_addr); (void)!write(1, s, (size_t)n); void* B[24]; backtrace_symbols_fd(B, backtrace(B, 24), 1); _exit(128 + sig); }
static int doIt(const Job& j, std::vector<std::vector<u8>>& B) {
  AT = &j; const bool stays = j.kind == GROUND; u8* in = 0; if (!stays) { in = (u8*)malloc(j.n + 16); memcpy(in, j.in, j.n); } std::vector<Ext> x; for (auto& e : j.ext) x.push_back({ (uptr)e.first, e.second });
  const int end = build_jobRun(j.kind, stays ? j.in : in, j.n, x.data(), (int)x.size()); B = taken(); build_jobOver(); free(in); AT = 0; return end; }
static void doors(int th, size_t s) { for (const Job& j : SETS[s].jobs) { std::vector<std::vector<u8>> B; const int end = doIt(j, B); check(th, j, end, B); } }
static void packed(int th) {
  for (const File& f : PACKED) { u32 z, n; memcpy(&z, &f.b[0], 4); memcpy(&n, &f.b[4], 4); const u32 R = inflate_room(); u8 *a = (u8*)inflate_xhalloc(z + R), *b = (u8*)inflate_xhalloc(n + R); memcpy(a, &f.b[8], z); if (inflate_gunzip(a, z, b, n) != (i32)n) wrong(th, "not opened", f.name, 0); else same(th, f.name, "opened", b, &f.b[8 + z], n); inflate_xhfree(a); inflate_xhfree(b); }
}

// ---- as the app does it: the main thread asks and tells through the queue, two threads do what they are sent, in order
struct Ground { std::vector<std::pair<u8*, size_t>> own; Job j; }; // (a piece of it in memory of its own: let go of, whoever still reads it falls)
struct Mail { int n; Job j; }; struct Back { int w, n, end; std::vector<std::vector<u8>> B; };
struct Line { std::mutex m; std::deque<Mail> in; }; static Line LINE[2]; static std::mutex BM; static std::deque<Back> BACK; static std::atomic<bool> over{ false };
static void* worker(void* p) { const int w = (int)(iptr)p; kernThreadBegin(); for (;;) { Mail m; bool any = false; { std::lock_guard<std::mutex> l(LINE[w].m); if (!LINE[w].in.empty()) { m = std::move(LINE[w].in.front()); LINE[w].in.pop_front(); any = true; } } if (!any) { if (over) break; usleep(50); continue; }
    Back b = { w, m.n, 0, {} }; b.end = doIt(m.j, b.B); if (!m.n && b.end) wrong(w, "not taken in", m.j.name, b.end); std::lock_guard<std::mutex> l(BM); BACK.push_back(std::move(b)); } kernThreadEnd(); return 0; }
static void queued() {
  void* q = game_jqNew(2); const int old = game_jqBegin(q), gen = game_jqBegin(q); const bool early = getenv("KERN_EARLY"); std::map<std::string, int> at; std::map<int, Ground> held; std::map<int, Job> asked; std::map<int, Back> there; int id = 0, freed = 0, soon = 0, took = 0, dropped = 0, w0 = 0; pthread_t t[2]; for (int w = 0; w < 2; w++) pthread_create(&t[w], 0, worker, (void*)(iptr)w);
  const auto send = [&](int w, int n, const Job& j) { game_jqSent(q, w); std::lock_guard<std::mutex> l(LINE[w].m); LINE[w].in.push_back({ n, j }); }; const auto free_ = [&](int i) { for (auto& o : held[i].own) munmap(o.first, o.second); held.erase(i); freed++; };
  const auto look = [&](bool end) { for (;;) { Back b; { std::lock_guard<std::mutex> l(BM); if (BACK.empty()) break; b = std::move(BACK.front()); BACK.pop_front(); } game_jqDid(q, b.w); if (b.n) { if (game_jqBack(q, b.n, 0)) there[b.n] = std::move(b); else dropped++; } for (int n; (n = game_jqNext(q, gen));) { check(there[n].w, asked[n], there[n].end, there[n].B); there.erase(n); game_jqDone(q, n); took++; } for (int i; (i = game_jqGone(q));) { free_(i); if (!end) soon++; } } };
  const Set& S = *std::find_if(SETS.begin(), SETS.end(), [](const Set& s) { return s.name == "jobs_nyc"; }); int sent = 0;
  for (int round = 0; round < 2; round++) for (const Job& j : S.jobs) {
    if (j.city) continue; // (what a worker keeps of the city hangs on which jobs it had: src/realCity.js; the threads above do those)
    if (j.kind == GROUND) {
      Ground g = { {}, j }; g.j.in = shut(j.in, j.n); g.own.push_back({ (u8*)g.j.in, pages(j.n) }); for (auto& e : g.j.ext) if (e.first) { e.first = shut(e.first, e.second); g.own.push_back({ (u8*)e.first, pages(e.second) }); } held[++id] = g; const i32* h = (const i32*)g.j.in; const i32* I = (const i32*)(g.j.in + h[0]); const int op = I[0];
      const auto key = [&](int what, int a, int b, int c = 0) { return std::to_string(what) + ":" + std::to_string(a) + "," + std::to_string(b) + "," + std::to_string(c); }; std::vector<int> go; const auto out = [&](const std::string& k) { auto f = at.find(k); if (f != at.end()) { go.push_back(f->second); at.erase(f); } };
      const u32* H = j.ext.empty() ? 0 : (const u32*)g.j.ext[0].first; if (op == ALL || op == FORGET) { for (auto& e : at) go.push_back(e.second); at.clear(); } if (op == CHUNK_IN || op == CHUNK_OUT) out(key(CHUNK_IN, I[1], I[2])); if (op == TILE_IN || op == TILE_OUT) out(key(TILE_IN, I[1], I[2])); if (op == SQ_OUT) out(key(SQ_IN, I[1], I[2], I[3])); if (op == SQ_IN) out(key(SQ_IN, (int)H[3], (int)H[4], (int)H[5]));
      if (op == ALL) at["all"] = id; else if (op == CHUNK_IN) at[key(CHUNK_IN, I[1], I[2])] = id; else if (op == TILE_IN) at[key(TILE_IN, I[1], I[2])] = id; else if (op == SQ_IN) at[key(SQ_IN, (int)H[3], (int)H[4], (int)H[5])] = id; else go.push_back(id); // (a message of a drop is only its own bytes)
      for (int w = 0; w < 2; w++) send(w, 0, g.j); for (int i : go) { if (early) free_(i); else game_jqLeaving(q, i); } continue; }
    if (j.kind == WOODS) { for (int w = 0; w < 2; w++) send(w, 0, j); continue; }
    for (int twice = 0; twice < 2; twice++) { const int n = game_jqAsk(q, gen, j.kind, 0, 1000, 1, -1, 0, 0), w = game_jqWorker(q, n); asked[n] = j; if (w == 0) w0++; send(w, n, j); sent++; } if (const int n = sent <= 42 ? game_jqAsk(q, old, j.kind, 0, 1000, 1, -1, 0, 0) : 0) { asked[n] = j; send(game_jqWorker(q, n), n, j); } if (sent > 40) game_jqEnd(q, old); /* (another World's among them, till it has gone: the last asked is still away then) */ look(false); while (sent - took > 8 && !bad) { usleep(100); look(false); } }
  game_jqEnd(q, old); const double t0 = p_clock(); while ((took < sent || !held.empty()) && p_clock() - t0 < 60000 && !bad) { look(true); usleep(100); } over = true; for (int w = 0; w < 2; w++) pthread_join(t[w], 0); look(true);
  if (took != sent) wrong(0, "answers taken in", "the queue", took); if (!held.empty()) wrong(0, "pieces of ground never freed", "the queue", (long)held.size()); if (!soon || !dropped || !w0 || w0 == sent) wrong(0, "too little happened", "the queue", soon); if (game_jqJobs(q)) wrong(0, "jobs left", "the queue", game_jqJobs(q)); game_jqFree(q);
  printf("the queue, two threads: %d jobs (%d on one, %d on the other), %d of a World gone dropped, %d pieces of ground freed, %d of them while jobs were still coming: %d differ\n", sent, w0, sent - w0, dropped, freed, soon, bad.load());
}
static std::vector<u8> NOISE;
static void noise(int th) { /* (the wave picture, as src/paintK.js asks for it) */
  const int S = 256; std::vector<double> w(S * 2), v; for (int k = 0; k < S; k++) { w[k * 2] = cos(6.283185307179586 * k / S); w[k * 2 + 1] = sin(6.283185307179586 * k / S); }
  for (int k = 1; k < 24; k++) { const double x = k % 7 - 3, y = k % 5 + 1, a = 1.0 / k; for (double q : { x, y, a * x, a * y, cos(k * 1.7), sin(k * 1.7) }) v.push_back(q); }
  std::vector<u8> p(S * S * 4); paint_reset(); paint_normals(S, paint_waves(S, v.data(), 23, (const Cx*)w.data()), 0.5, p.data());
  if (NOISE.empty()) { NOISE = p; if (p[0] == p[400] && p[0] == p[4000]) wrong(th, "flat", "the waves", 0); } else same(th, "noise", "painted", p.data(), NOISE.data(), p.size()); }

// the places of the game's module (kern/here.h): two at once, each with its own weather, map and memory, their calls in among each other's and the session's; left in turn and entered again,
// round after round. What a place had is unmapped the moment it is left, so whatever still pointed there would crash. Each does what it did alone; the session's memory is as it was
struct Use { double pieces, bytes, blocks, held; bool operator==(const Use& o) const { return pieces == o.pieces && bytes == o.bytes && blocks == o.blocks && held == o.held; } };
static Use used(void* p) { const double* o = game_worldUse(p); return { o[0], o[1], o[2], o[3] }; }
struct Life {
  void* at; int kind; void* wx = 0; std::vector<u8*> L; double t = 0;
  void in() { game_worldIn(at); }
  void begin() {
    in(); wx = game_wxNew(77 + kind); game_wxHour(wx, 9 + kind * 4, 5 + kind); const int n = 40 + kind * 25; std::vector<double> d{ 1500, 45, 0, 210 }, seg, box, ring; std::vector<i32> start{ 0 }, sand; const i32 N[3] = { 2, n, n };
    for (int k = 0; k < n; k++) { const double x = k * 61.0 - 900, z = 40.0 * (k % 9) + 300; for (double q : { x, z, 2.0, 12.0, x + 60, z + 20, 1.5, 14.0 }) seg.push_back(q); for (double q : { x, z, x + 40, z + 40 }) box.push_back(q); for (double q : { x, z, x + 40, z, x + 40, z + 40, x, z + 40 }) ring.push_back(q); start.push_back((k + 1) * 4); sand.push_back(k & 1); }
    game_mappedSet(d.data(), N, seg.data(), box.data(), ring.data(), start.data(), sand.data());
  }
  void step(int k) { in(); game_wxFrame(wx, 1 / 60.0, t += 1 / 60.0, 100 * kind + k, 500, -k, 60, 0, 5); const u32 n = 100 + (u32)(k * 7919 % 40000) * (kind + 1); u8* p = (u8*)game_xhalloc(n); memset(p, k + kind, n); L.push_back(p); if (k % 3 == 2) { game_xhfree(L[L.size() / 2]); L.erase(L.begin() + (long)L.size() / 2); } memset(game_xaalloc(5000), kind, 5000); }
  std::vector<u8> made() const { std::vector<u8> o((const u8*)wx, (const u8*)wx + 2000); for (const u8* p : L) o.insert(o.end(), p, p + 100); return o; }
};
static void places() {
  std::vector<u8> alone[3]; const int STEPS = 150; Use was{}; double most = 0; int left = 0; { game_worldIn(0); game_events(); }
  for (int kind = 0; kind < 3; kind++) { void* p = game_worldNew(); Life a{ p, kind }; a.begin(); for (int k = 0; k < STEPS; k++) a.step(k); alone[kind] = a.made(); game_worldEnd(p); }
  was = used(0); u8* kept = (u8*)game_xhalloc(300000); memset(kept, 7, 300000); const Use with = used(0); void* live[2] = { game_worldNew(), game_worldNew() }; Life* one[2]; int kinds[2] = { 0, 1 }; for (int i = 0; i < 2; i++) { one[i] = new Life{ live[i], kinds[i] }; one[i]->begin(); }
  double* E[3]; for (int i = 0; i < 2; i++) { one[i]->in(); E[i] = game_events(); } game_worldIn(0); E[2] = game_events(); if (E[0] == E[1] || E[0] == E[2] || E[1] == E[2]) wrong(0, "share their events", "two places", 0);
  int at[2] = { 0, STEPS / 2 }; for (int k = 0; k < STEPS / 2; k++) one[1]->step(k); /* (half a life apart) */
  for (int k = 0; k < STEPS * 5; k++) for (int i = 0; i < 2; i++) {
    one[i]->step(at[i]++); game_worldIn(0); game_xhfree(game_xhalloc(64 + k)); if (k % 5 == 0 && one[i]->L.size() > 9) { u8*& p = one[i]->L[3]; const u8 v = p[0]; one[i ^ 1]->in(); game_xhfree(p); one[i]->in(); p = (u8*)game_xhalloc(4000); memset(p, v, 4000); } /* (one's memory freed while in the other) */
    if (at[i] < STEPS) continue;
    const std::vector<u8> m = one[i]->made(); same(0, "place " + std::to_string(kinds[i]), "than alone", m.data(), alone[kinds[i]].data(), m.size() < alone[kinds[i]].size() ? m.size() : alone[kinds[i]].size()); if (m.size() != alone[kinds[i]].size()) wrong(0, "how much", "place", (long)m.size());
    const Use u = used(live[i]); if (u.bytes > most) most = u.bytes; if (k & 1) one[i]->in(); else game_worldIn(0); game_worldEnd(live[i]); delete one[i]; left++; live[i] = game_worldNew(); kinds[i] = (kinds[i] + 2) % 3; at[i] = 0; one[i] = new Life{ live[i], kinds[i] }; one[i]->begin(); }
  for (int i = 0; i < 2; i++) { game_worldEnd(live[i]); delete one[i]; } game_worldIn(0); const Use now = used(0); if (!(now.blocks == with.blocks && now.held == with.held)) wrong(0, "blocks in use, not what they were", "the session", (long)(now.blocks - with.blocks));
  for (int k = 0; k < 300000; k++) if (kept[k] != 7) { wrong(0, "written over", "the session's memory", k); break; } game_xhfree(kept); game_atrim(); const Use end = used(0); if (end.blocks != was.blocks || end.held != was.held) wrong(0, "its last blocks", "the session", (long)end.blocks);
  printf("places: %d left, two at a time, %.1f MB in one at most, the session's %.0f blocks as before: %d differ\n", left + 5, most / 1e6, end.blocks, bad.load());
}

static int nThreads, rounds; static std::atomic<int> ready{ 0 }; static double* JOB[16];
static void all(int th, int from) { for (int k = 0; k < 4; k++) switch ((k + from) % 4) { case 0: doors(th, 0); break; case 1: doors(th, 1); break; case 2: packed(th); break; case 3: noise(th); } }
static void* run(void* p) { const int th = (int)(iptr)p; kernThreadBegin(); JOB[th] = build_layoutJob(); ready++; while (ready < nThreads) {} for (int r = 0; r < rounds; r++) all(th, r & 1 ? th : 0); /* (the same work at once, and other work at once) */ kernThreadEnd(); return 0; }
int main(int argc, char** argv) {
  setvbuf(stdout, 0, _IOLBF, 0); { struct sigaction a = {}; a.sa_sigaction = fell; a.sa_flags = SA_SIGINFO; for (int k : { SIGSEGV, SIGBUS }) sigaction(k, &a, 0); } const std::string dir = argv[1]; nThreads = argc > 2 ? atoi(argv[2]) : 2; rounds = argc > 3 ? atoi(argv[3]) : 2; if (nThreads > 16) return 2;
  { FILE* l = fopen((dir + "/list").c_str(), "r"); if (!l) return 2; char s[300]; while (fscanf(l, "%299s", s) == 1) { FILE* f = fopen((dir + "/" + s).c_str(), "rb"); if (!f) return 2; fseek(f, 0, SEEK_END); std::vector<u8> b((size_t)ftell(f)); rewind(f); if (fread(b.data(), 1, b.size(), f) != b.size()) return 2; fclose(f); if (!strncmp(s, "jobs", 4)) readSet(s, b); else PACKED.push_back({ s, std::move(b) }); } fclose(l); }
  kernThreadBegin(); if (p_clock() <= 0) { printf("no clock\n"); return 1; } if (SETS.size() != 2 || PACKED.empty()) return 2; double t0 = p_clock(); doors(0, 0); double t1 = p_clock(); doors(0, 1); double t2 = p_clock(); packed(0); noise(0); double t3 = p_clock();
  printf("one thread, as the browser: %zu jobs that stand on nothing (%.0f ms), %zu of New York's (%.0f ms), %zu files: %d differ\n", SETS[0].jobs.size(), t1 - t0, SETS[1].jobs.size(), t2 - t1, PACKED.size(), bad.load()); if (bad) return 1;
  places(); if (bad) return 1;
  const double alone = t3 - t0; t0 = p_clock(); pthread_t t[16]; pthread_attr_t A; pthread_attr_init(&A); pthread_attr_setstacksize(&A, 1 << 20); for (int i = 0; i < nThreads; i++) pthread_create(&t[i], &A, run, (void*)(iptr)i); for (int i = 0; i < nThreads; i++) pthread_join(t[i], 0);
  for (int i = 0; i < nThreads; i++) for (int j = 0; j < i; j++) if (JOB[i] == JOB[j]) wrong(i, "are one thread's and another's", "the ground's variables", 0);
  printf("%d threads at once, %d times each: %d differ (%.0f ms; one after another %.0f)\n", nThreads, rounds, bad.load(), p_clock() - t0, alone * nThreads * rounds); if (bad) return 1; queued(); return bad ? 1 : 0;
}
