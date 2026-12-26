// Every module of the game's C++ linked into one program (build.sh), its job modules doing real work: New York's and the other places' ground (kern/layout.cpp),
// New York's buildings (kern/city.cpp), packed files opened (kern/inflate.cpp), a picture painted (kern/paint.cpp); and the game's own module, its places entered and left (kern/here.h). dump.mjs wrote the jobs down, with what the
// browser's build made of each. First one thread does them all, then several at once, every other time each at another kind: every byte the same, every time.
//   linked_test DIR [THREADS [ROUNDS]]
#include <atomic>
#include <math.h>
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <string>
#include <type_traits>
#include <utility>
#include <vector>
typedef unsigned int u32; typedef unsigned short u16; typedef unsigned char u8; typedef int i32; typedef unsigned long long uptr; typedef long long iptr;
extern "C" { // (kern/chunk.h Job: numbers, some of them addresses)
void kernThreadBegin(); void kernThreadEnd(); double p_clock();
double* build_layoutJob(); iptr* build_layoutOut(); int build_layoutRun(); void* build_xhalloc(u32); void build_xhfree(void*); void build_xareset(); void build_atrim();
void build_cityReset(); void build_cityJobReset(); void build_cityDone(int); void build_cityForget(); void* build_cityKeep(u32); void* build_cityJob(u32); void* build_cityRoom(u32); void* build_cityStreets(int);
void build_cityTables(const int*, const int*, const double*); void build_cityInit(const double*, const int*, int, const int*, int, const double*, int, const double*, int); void build_cityRecords(int, const u16*, u32);
int build_cityPrograms(const double*, int); void build_cityStreetsIn(double*, int, double); void build_cityNoStreets(); void build_cityPatch(const double*, int, int);
int build_cityFootLow(int, u32); int build_cityFootTall(const double*, int, const double*, double, double); int build_cityBuild(const double*, const double*); uptr build_cityOut(); u32 build_cityOutN();
u32 inflate_room(); i32 inflate_gunzip(const u8*, u32, u8*, u32); void* inflate_xhalloc(u32); void inflate_xhfree(void*); void paint_reset(); void paint_tile(u32, int, const double*, int, const double*, double, double, u8*);
void game_worldIn(void*); void* game_worldNew(); void game_worldEnd(void*); double* game_worldUse(const void*); void* game_xhalloc(u32); void game_xhfree(void*); void* game_xaalloc(u32); void game_atrim(); double* game_events();
void* game_wxNew(u32); void game_wxFree(void*); void game_wxHour(void*, double, double); int game_wxFrame(void*, double, double, double, double, double, double, double, double);
void game_mappedSet(const double*, const i32*, const double*, const double*, const double*, const i32*, const i32*);
// what the modules ask of whoever runs them, and no job here does
int m_edge(double, double, double) { abort(); }
}
int m_near(double, double) { abort(); }

static const int SIZE[80] = { 4, 4, 4, 4, 1, 0, 4, 4, 4, 4, 4, 8, 8, 0, 0, 0, 0, 0, 0, 0, 4, 4, 4, 4, 8, 4, 4, 4, 2, 0, 4, 4, 4, 2, 0, 0, 0, 0, 4, 0,
  4, 4, 4, 0, 0, 0, 2, 8, 4, 4, 4, 4, 4, 0, 2, 8, 4, 4, 4, 4, 4, 0, 2, 8, 4, 4, 2, 4, 4, 2, 4, 4, 2, 4, 4, 2, 4, 4, 2, 8 }; /* (a slot's number size, layoutK.js; 0: not read) */
static const int ADDR[] = { 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 34, 35, 36, 38, 41, 43, 45, 47, 48, 49, 50, 51, 65, 68 }; /* (which of the job's numbers are addresses) */

struct File { std::string name; std::vector<u8> b; };
static std::vector<File> LAID, PACKED; static std::vector<double> CITY; static std::atomic<int> bad{ 0 };
static void wrong(int th, const char* what, const std::string& of, long at) { if (bad++ < 12) printf("thread %d: %s %s: differs at %ld\n", th, of.c_str(), what, at); }
static void same(int th, const std::string& of, const char* what, const void* a, const void* b, size_t n) { if (n && memcmp(a, b, n)) { size_t k = 0; while (((const u8*)a)[k] == ((const u8*)b)[k]) k++; wrong(th, what, of, long(k)); } }

static long laid(int th) {
  long n = 0;
  for (const File& f : LAID) {
    const u8* d = f.b.data(); u32 at, size; memcpy(&at, d, 4); memcpy(&size, d + 4, 4); u8* img = (u8*)build_xhalloc(size); double* J = build_layoutJob(); memcpy(J, d + 8, 576); memcpy(img, d + 584, size);
    for (int k : ADDR) if (J[k]) J[k] = (double)(uptr)(img + ((u32)J[k] - at));
    const iptr* O = build_layoutOut(); for (int k : { 7, 11, 12 }) if (O[k * 2]) memset((void*)O[k * 2], 0, (size_t)O[k * 2 + 1] * SIZE[k]); /* (kept from piece to piece and only written where there is something: begun at nothing here and there, whatever came before) */
    build_xareset(); const int ok = build_layoutRun(); const u8* w = d + 584 + size; if (!ok) wrong(th, "not made", f.name, 0);
    for (int s = 0; s < 80; s++) { u32 c; memcpy(&c, w, 4); w += 4; const u32 b = c * SIZE[s]; if (SIZE[s] && ok) { if ((u32)O[s * 2 + 1] != c) wrong(th, "how many", f.name, s); else same(th, f.name, ("slot " + std::to_string(s)).c_str(), (void*)O[s * 2], w, b); n++; } w += b; }
    build_xhfree(img); build_atrim();
  }
  return n;
}

// ---- the city's jobs: the calls the page's side made (src/cityKern.js), one after another
struct Arg { double block, v; }; struct Has { std::vector<u8*>& blocks; const Arg* a; };
template <class T> static T argOf(Has h, int i) { if constexpr (std::is_pointer_v<T>) { return h.a[i].block < 0 ? (T)0 : (T)h.blocks[(size_t)h.a[i].block]; } else return (T)h.a[i].v; }
template <class R, class... A, int... I> static void callAt(R (*f)(A...), Has h, std::integer_sequence<int, I...>) { if constexpr (std::is_pointer_v<R>) h.blocks.push_back((u8*)f(argOf<A>(h, I)...)); else f(argOf<A>(h, I)...); }
template <class R, class... A> static void call(R (*f)(A...), Has h) { callAt(f, h, std::make_integer_sequence<int, int(sizeof...(A))>()); }
#define CITY_CALLS(X) X(cityReset) X(cityJobReset) X(cityDone) X(cityForget) X(cityKeep) X(cityJob) X(cityRoom) X(cityStreets) X(cityTables) X(cityInit) X(cityRecords) X(cityPrograms) X(cityStreetsIn) X(cityNoStreets) X(cityPatch) X(cityFootLow) X(cityFootTall) X(cityBuild)
static void city(int th) {
  std::vector<u8*> blocks; const double *q = CITY.data(), *e = q + CITY.size(); int answer = 0; static const int BYTES[] = { 1, 1, 2, 2, 4, 4, 4, 8 };
  while (q < e) switch ((int)*q++) {
    case 1: { const int f = (int)*q++, n = (int)*q++; const Has h{ blocks, (const Arg*)q }; int k = 0;
#define X(name) if (f == k++) call(build_##name, h);
      CITY_CALLS(X)
#undef X
      q += n * 2; break; }
    case 2: { const size_t b = (size_t)*q++, n = (size_t)*q++; memcpy(blocks[b], q, n); q += (n + 7) / 8; break; }
    case 3: { // (its answer: the values, and each array where the browser's says how long)
      const std::string of = "city answer " + std::to_string(answer++); const size_t n = (size_t)*q++; const double* D = (const double*)build_cityOut(); if (build_cityOutN() != n) { wrong(th, "how long", of, build_cityOutN()); return; }
      const double* A = q; const size_t nA = (size_t)*q++; A = q; for (size_t i = 0; i < nA; i++, A += 3) { const size_t at = (size_t)A[0], b = (size_t)A[2] * BYTES[(int)A[1]]; if (D[at + 1] != A[2]) wrong(th, "an array's length", of, long(at)); else same(th, of, "array", (void*)(uptr)D[at], A + 3, b); A += (b + 7) / 8; }
      size_t i = 0; for (const double* x = q; x < A; x += 3 + ((size_t)x[2] * BYTES[(int)x[1]] + 7) / 8) { const size_t at = (size_t)x[0]; same(th, of, "values", D + i, A + i, (at - i) * 8); i = at + 1; } same(th, of, "values", D + i, A + i, (n - i) * 8); q = A + n; break; }
    default: wrong(th, "not a call", "the city's record", q - CITY.data()); return;
  }
}
static void packed(int th) {
  for (const File& f : PACKED) { u32 z, n; memcpy(&z, &f.b[0], 4); memcpy(&n, &f.b[4], 4); const u32 R = inflate_room(); u8 *a = (u8*)inflate_xhalloc(z + R), *b = (u8*)inflate_xhalloc(n + R); memcpy(a, &f.b[8], z); if (inflate_gunzip(a, z, b, n) != (i32)n) wrong(th, "not opened", f.name, 0); else same(th, f.name, "opened", b, &f.b[8 + z], n); inflate_xhfree(a); inflate_xhfree(b); }
}
static std::vector<u8> TILE;
static void tile(int th) { const double oc[] = { 4, 60, 16, 40, 64, 25 }, tint[] = { 1, 0.9, 0.8 }; std::vector<u8> p(256 * 256 * 4); paint_reset(); paint_tile(5, 256, oc, 3, tint, 120, 1, p.data()); if (TILE.empty()) TILE = p; else same(th, "tile", "painted", p.data(), TILE.data(), p.size()); }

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
static void all(int th, int from) { for (int k = 0; k < 4; k++) switch ((k + from) % 4) { case 0: laid(th); break; case 1: city(th); break; case 2: packed(th); break; case 3: tile(th); } }
static void* run(void* p) { const int th = (int)(iptr)p; kernThreadBegin(); JOB[th] = build_layoutJob(); ready++; while (ready < nThreads) {} for (int r = 0; r < rounds; r++) all(th, r & 1 ? th : 0); /* (the same work at once, and other work at once) */ kernThreadEnd(); return 0; }
int main(int argc, char** argv) {
  setvbuf(stdout, 0, _IOLBF, 0); const std::string dir = argv[1]; nThreads = argc > 2 ? atoi(argv[2]) : 2; rounds = argc > 3 ? atoi(argv[3]) : 2; if (nThreads > 16) return 2;
  { FILE* l = fopen((dir + "/list").c_str(), "r"); if (!l) return 2; char s[300]; while (fscanf(l, "%299s", s) == 1) { FILE* f = fopen((dir + "/" + s).c_str(), "rb"); if (!f) return 2; fseek(f, 0, SEEK_END); std::vector<u8> b((size_t)ftell(f)); rewind(f); if (fread(b.data(), 1, b.size(), f) != b.size()) return 2; fclose(f);
      if (!strncmp(s, "city", 4)) { CITY.resize(b.size() / 8); memcpy(CITY.data(), b.data(), b.size()); } else (strncmp(s, "packed", 6) ? LAID : PACKED).push_back({ s, std::move(b) }); } fclose(l); }
  kernThreadBegin(); if (p_clock() <= 0) { printf("no clock\n"); return 1; } if (LAID.empty() || CITY.empty() || PACKED.empty()) return 2; double t0 = p_clock(); const long arrays = laid(0); double t1 = p_clock(); city(0); double t2 = p_clock(); packed(0); tile(0); double t3 = p_clock();
  printf("one thread, as the browser: %zu ground pieces (%ld arrays, %.2f ms a piece), the city's jobs (%.0f ms), %zu files: %d differ\n", LAID.size(), arrays, (t1 - t0) / LAID.size(), t2 - t1, PACKED.size(), bad.load()); if (bad) return 1;
  places(); if (bad) return 1;
  const double alone = t3 - t0; t0 = p_clock(); pthread_t t[16]; pthread_attr_t A; pthread_attr_init(&A); pthread_attr_setstacksize(&A, 1 << 20); for (int i = 0; i < nThreads; i++) pthread_create(&t[i], &A, run, (void*)(iptr)i); for (int i = 0; i < nThreads; i++) pthread_join(t[i], 0);
  for (int i = 0; i < nThreads; i++) for (int j = 0; j < i; j++) if (JOB[i] == JOB[j]) wrong(i, "are one thread's and another's", "the ground's variables", 0);
  printf("%d threads at once, %d times each: %d differ (%.0f ms; one after another %.0f)\n", nThreads, rounds, bad.load(), p_clock() - t0, alone * nThreads * rounds); return bad ? 1 : 0;
}
