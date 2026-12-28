// The new ground's squares in play: what squareStream.h wants is fetched, opened by a worker, put in, told of and let go of, from here, a call a frame. One of it for the World that has them, in the
// session's memory: the squares are the session's too. Files are asked for as a place's are (placeFiles.h fileAsk), each under a number of its own; jobs go to the workers (crew.h).
//   a file     at most AT_ONCE on their way or being opened; one that doesn't come is asked for again, TRIES times in all, WAIT ms longer each time, unless there is none (gone)
//   a near one is opened over its far one's block (squares.h): its file waits here until that is in, and is let go of where that isn't coming (nears)
//   a job      JOB_SQUARE, to the least loaded worker; with none (Node; the app before it has any), or under the test stepper, done at once (inl). Its answer is the square as it stays
//   put in     A_FRAME a frame in flight, all there are before the first view is in; in the order they came
//   let go     whoever drives or walks there first told, then its ways and parts given back (bury)
//   lost       a file that is missing or broken: said once, its square stays bare ground, never old roads; before the first view is in, it stops the load (broken)
//   heard      who is told that one is in, or that some are about to go: C++ (ears), and on the website whoever is still the page's (src/squares.js, through door)
#pragma once
#include "crew.h"
#include "packed.h"
#include "squareStream.h"
#ifdef __wasm__
IMPORT(fileAsk) void fileAsk(u32 id, const char* path, double urgency); // (placeFiles.h)
#else
extern "C" void fileAsk(u32 id, const char* path, double urgency);
#endif
namespace squares {
static void fileIn(u32 id, int state, u8* b, u32 n);
using game::Row;
enum { DS_NEAR, DS_PUT, DS_OUT, DS_LEAVE, DS_LOST }; // (src/squares.js. NEAR: x, z; PUT: a, c, what, 1: the first of it; OUT: a, c, what; LOST: a, c, what, where the words are)
enum : u32 { FILES_AT = 1u << 30 }; // (its files' numbers, from here on, 16 apart: none is a load's, placeFiles.h, nor looks like one's photographs')
static const int TRIES = 3, AT_ONCE = 6, A_FRAME = 2; static const double WAIT = 1500, FIRST_VIEW = 2000;
struct Ask1 { i32 a, c, far, tries, job; double again; u8* z; u32 n, id; bool bare; u8* first; u32 nFirst; }; // (one on its way; again: when it is asked for once more, 0 not waiting for that; job: 0 not sent, else its number; z: its file, till it is answered; id: the file's; bare: it waits for what is known of its ground; first: of a square kept as its points, the coarser ones, while the finer are on their way)
struct Held1 { i32 a, c, far; u8* b; u32 n; };
struct Ear { void* self; void (*put)(void* self, int a, int c, int far, bool first); void (*leave)(void* self); }; // (0: not told of that. leave: squares are going, and are given back right after: whoever keeps a square's own lists must let go of them there)
struct Going;
// a place whose bare ground isn't stored (bare.h): what its squares are made of is found here (placeRest.h Bed), in a frame, once the place's ground is built: of a stored one what goes before its file, of the others
// all there is. made: it is made here; points: it is one of those that are finer than that ground, kept as its points (points.h: g/, all tiers', and d/, what a near one has more of where the cliffs are full); give: room of its own, the file after it (0: not yet)
struct Bare { void* self; bool (*made)(void* self, int a, int c); bool (*points)(void* self, int a, int c); u8* (*give)(void* self, OnePlace* home, int a, int c, const u8* z, u32 n, u32* bytes); void (*end)(void* self); bool calm; }; // (calm: bare.h CALM)
static Row<Going*>& goings() { static Row<Going*> L; return L; } // (those there are, for a file that comes)
struct Going {
  i32 who, sea, nNames, gen, lib, libTries; u32 libId; bool was, gone, inl; game::queue::JobQueue* q; double libAgain, toldX, toldZ, t0, readyAt; Row<Ask1> out; Row<Held1> done, held; Row<Ear> ears; const char *names, *off, *dir, *id, *libNo, *rdir, *rid; // (who: the page's side, 0 none; lib: 0 none, 1 on its way, 2 in, 3 lost; was: the first view has been in; done: opened, not put in yet; dir: where its files are; id, libNo: which bake's; rdir, rid: the same of the land round a city, whose library of parts is the one for both; empty: there is none)
  double opened, bytes, ways, parts, putMs;
  bool hasTold; char broken[300], why[160]; Bare bed; OnePlace* home; bool ledged; i32 fine; // (ledged: its fine ground is in its squares; bed: none but where the ground is bare; home: whose ground, 0 not told yet; fine: the cliffs are full, 2: far off too, points.h File::fine)
  int find(int a, int c, int far) const { for (int k = 0; k < out.n; k++) if (out.p[k].a == a && out.p[k].c == c && out.p[k].far == far) return k; return -1; }
  int ofJob(int job) const { for (int k = 0; k < out.n; k++) if (out.p[k].job == job) return k; return -1; }
  void tell(int what, double a = 0, double b = 0, double c = 0, double d = 0) { if (who) game::door(who, what, a, b, c, d); }

  // ---- where its files are, and what is said of one that is lost
  static int add(char* o, int k, const char* s, int most) { for (; *s && k < most - 1; s++) o[k++] = *s; o[k] = 0; return k; }
  static int num(char* o, int k, int v, int most) { char d[12]; int m = 0; u32 u = v < 0 ? 0u - (u32)v : (u32)v; do d[m++] = (char)('0' + u % 10); while (u /= 10); if (v < 0) d[m++] = '-'; while (m && k < most - 1) o[k++] = d[--m]; o[k] = 0; return k; }
  bool dots(int a, int c, int far) const { return bed.points && (far == 0 || far == 1) && bed.points(bed.self, a, c); }
  int path(char* o, int most, int a, int c, int far, bool rest = false) const {
    const bool pt = dots(a, c, far); const Slot* s = far < 0 ? 0 : slot(a, c); const bool round = rdir && *rdir && (far < 0 || (s && s->is & (far == 2 ? 128 : 64)));
    int k = add(o, 0, round ? rdir : dir, most); if (far < 0) k = add(o, k, "parts", most); else { const char lv[3] = {pt ? rest ? 'd' : 'g' : "nftp"[far], '/', 0}; k = num(o, add(o, num(o, add(o, k, lv, most), a, most), "_", most), c, most); } return add(o, add(o, k, pt ? ".bin?v=" : ".gz?v=", most), far < 0 ? libNo : round ? rid : id, most);
  }
  u32 ask(int a, int c, int far, bool rest = false) { static u32 n = 0; const u32 i = FILES_AT | (n = (n + 1) & 0xffffff) << 4; char p[200]; path(p, 200, a, c, far, rest); game::Aside s; fileAsk(i, p, far < 0 || far == 1 ? 1 : 0.5); return i; }
  void lose(int a, int c, int far) { char s[300]; add(s, add(s, path(s, 300, a, c, far), ": ", 300), why, 300); if (readyAt < 0 && !broken[0]) memcpy(broken, s, sizeof s); tell(DS_LOST, a, c, far < 0 ? 3 : far, (double)(uptr)s); }
  // why a file didn't come: what the host says of it (b: n bytes, given back here), or that there is none
  void unhad(const u8* b, u32 n) { char s[100]; const u32 m = n < 99 ? n : 99; if (b) memcpy(s, b, m); s[b ? m : 0] = 0; add(why, add(why, add(why, 0, "cannot be fetched (", 160), s[0] ? s : "there is no such file", 160), ")", 160); hfree((void*)b); }
  // the file numbered i: it came (state 0: b, n bytes, kept from here on), there is none (1), or it failed (2). false: none of its own
  bool file(u32 i, int state, u8* b, u32 n) {
    if (lib == 1 && i == libId) { libId = 0; libraryCame(state, b, n); return true; } int k = 0; while (k < out.n && out.p[k].id != i) k++; if (k == out.n) return false; Ask1& e = out.p[k]; e.id = 0;
    if (state) { unhad(b, n); if (state == 1 || e.tries >= TRIES) fail(k); else e.again = p_clock() + WAIT * e.tries; return true; } if (dots(e.a, e.c, e.far)) {
      if (!e.first && !e.far && fine) { e.first = b; e.nFirst = n; const i32 a = e.a, c = e.c; const u32 id = ask(a, c, 0, true); if (const int q = find(a, c, 0); q >= 0) out.p[q].id = id; return true; }
      if (e.first) { u8* w = (u8*)halloc(e.nFirst + n + 8); memcpy(w, e.first, e.nFirst); memcpy(w + e.nFirst, b, n); hfree(e.first); hfree(b); b = w; n += e.nFirst; e.first = 0; }
      if (n >= 44) { const i32 f = fine; memcpy(b + 40, &f, 4); } e.z = b; e.n = n; if (e.far && bed.calm) { e.bare = true; return true; } /* (shaded as the place's own heights are) */ if (e.far) send(k); else { nears(); pump(); } return true; } // (40: points.h File::fine)
    e.z = b; e.n = n; if (bed.give && e.far < 2) if (const Slot* s = slot(e.a, e.c); s && s->is & 16) { e.bare = true; return true; } if (e.far) send(k); else { nears(); pump(); } return true;
  }

  // ---- the parts' library, before any of their files
  void library() { lib = 1; libAgain = 0; libId = ask(0, 0, -1); }
  void libraryCame(int state, u8* z, u32 n) {
    if (!state) {
      ::Packed f; if (!f.open(z, n, false) || !f.all()) { f.free(); add(why, 0, "not a whole packed file: no placed parts", 160); lib = 3; lose(0, 0, -1); return; } n = f.size; u8* const L = f.taken(); if (placed::library((placed::Lib*)L, n, names, off)) { lib = 2; return; }
      const int e = placed::err; hfree(L); lib = 3; if ((e & 255) == placed::BAD_PART) { const char* s = names; for (int k = e >> 8; k && *s; s++) k -= *s == '\n'; char p[64]; int m = 0; while (*s && *s != '\n' && m < 63) p[m++] = *s++; p[m] = 0; add(why, add(why, add(why, 0, "it has no ", 160), p, 160), ": no placed parts", 160); } else add(why, 0, "not a library this game knows: no placed parts", 160); lose(0, 0, -1); return;
    }
    unhad(z, n); if (state == 1 || ++libTries >= TRIES) { lib = 3; add(why, add(why, 0, why, 160), ": no placed parts", 160); lose(0, 0, -1); return; } libAgain = p_clock() + WAIT * libTries;
  }

  // ---- the files
  void pump() { int o[3]; while (!gone && out.n < AT_ONCE && next(o)) { out.push({o[0], o[1], o[2], 1, 0, 0, 0, 0, 0, false, 0, 0}); if (bed.give && o[2] < 2 && bed.made(bed.self, o[0], o[1])) { out.p[out.n - 1].bare = true; continue; } const u32 i = ask(o[0], o[1], o[2]); if (const int k = find(o[0], o[1], o[2]); k >= 0) out.p[k].id = i; } }
  // those that wait for their ground: found, and on they go as if it had come from afar. most: a frame's
  void grounds(int most) {
    if (!bed.give || !home) return; for (int k = 0; k < out.n && most > 0;) { Ask1& e = out.p[k]; if (!e.bare) { k++; continue; } u32 n = 0; u8* b = bed.give(bed.self, home, e.a, e.c, e.z, e.n, &n); if (!b) return; hfree(e.z); e.z = b; e.n = n; e.bare = false; most--; if (e.far) send(k); else nears(); pump(); k = 0; }
  }
  void again(double t) { if (libAgain && t >= libAgain) library(); for (int k = 0; k < out.n; k++) if (out.p[k].again && t >= out.p[k].again) { Ask1& e = out.p[k]; e.again = 0; e.tries++; const i32 a = e.a, c = e.c, f = e.far; const u32 i = ask(a, c, f, e.first != 0); if (const int q = find(a, c, f); q >= 0) out.p[q].id = i; } }
  void fail(int k) { const Ask1 e = out.p[k]; out.cut(k); hfree(e.z); hfree(e.first); came(e.a, e.c, e.far, true); lose(e.a, e.c, e.far); if (e.far == 1) nears(); pump(); }

  // a far one on its way still, or opened and not put in yet
  bool coming(int a, int c) const { if (find(a, c, 1) >= 0) return true; for (int k = 0; k < done.n; k++) if (done.p[k].a == a && done.p[k].c == c && done.p[k].far == 1) return true; return false; }
  // the near files that are here and not sent: sent where the far one is in now; given up where it is not coming (what is wanted there is asked for again, far first)
  void nears() {
    for (int k = 0; k < out.n;) { const Ask1 e = out.p[k]; if (e.far || !e.z || e.job || e.bare) { k++; continue; } const Slot* s = slot(e.a, e.c); if (s && s->f) { send(k); k = 0; continue; } if (coming(e.a, e.c)) { k++; continue; } out.cut(k); hfree(e.z); came(e.a, e.c, 0, false); k = 0; }
  }

  // ---- opened by a worker
  void send(int k) {
    Ask1& e = out.p[k]; areset(); game::Parcel P; P.open(1, 32); const Slot* s = slot(e.a, e.c); const i32 I[5] = {e.a, e.c, e.far, s && s->is & 16 ? (i32)BED : sea, nNames}; P.put(0, I, 5); game::crew::Sent* x = anew<game::crew::Sent>(2); x[0] = {(uptr)e.z, e.n, 0, 0}; const bool over = !e.far && s && s->f; if (over) x[1] = {(uptr)s->f, s->f->stand, 0, 0};
    int job = inl ? 0 : q->ask(gen, {1, 0, 1000000, 0, -1, 0}, p_clock()); const bool here = !job; if (here) job = game::crew::here(); e.job = job; const game::crew::Post o = {here ? -1 : q->worker(job), job, JOB_SQUARE, 0, (uptr)P.b, (uptr)P.at, (uptr)x, over ? 2u : 1u}; const int end = game::crew::post(o); if (here) answered(job, end);
  }
  // its answer: the square, kept from here on, or why it can't be opened
  void answered(int job, int end) {
    if (!job) { dead(); return; } const int k = gone ? -1 : ofJob(job); if (k < 0) { game::crew::drop(job); return; } if (end != JOB_DONE) { game::crew::whyOf(job, why, 160); game::crew::drop(job); fail(k); return; }
    const Ask1 e = out.p[k]; const u32 n = (u32)game::crew::size(job, 0); u8* b = (u8*)halloc(n + 8); game::crew::read(job, 0, 0, n, b); game::crew::drop(job); hfree(e.z); out.cut(k); done.push({e.a, e.c, e.far, b, n}); pump();
  }
  // a worker failed: those it had won't come
  void dead() { for (int k = out.n; k--;) if (out.p[k].job > 0 && q->find(out.p[k].job) < 0) { hfree(out.p[k].z); out.cut(k); } nears(); }
  // the test stepper begun or ended: what a worker has is opened here instead, and the other way about
  static void told(void* self, int n, int end) { ((Going*)self)->answered(n, end); }
  void start() { gen = q->begin(); game::crew::join(gen, this, told, &NOWHERE); }
  void stop() { game::crew::leave(gen); q->end(gen); }
  void mode(bool here) {
    if (here == inl) return; inl = here; if (gen) { stop(); gen = 0; } if (!inl) start(); for (int k = 0; k < out.n; k++) out.p[k].job = 0;
    for (;;) { int k = 0; while (k < out.n && (!out.p[k].far || !out.p[k].z || out.p[k].job || out.p[k].bare)) k++; if (k == out.n) break; send(k); } nears();
  }

  // ---- put in, and let go
  void put1(const Held1& d) {
    const double t = p_clock(); const Slot* s = slot(d.a, d.c); const bool first = !s || !(s->n || s->f); came(d.a, d.c, d.far, false);
    if (!(d.far == 3 ? placed::put((placed::Head*)d.b) : d.far == 2 ? ::ways::put((::ways::Head*)d.b) : put((Head*)d.b))) { hfree(d.b); return; }
    held.push(d); bytes += d.n; if (d.far == 3) parts++; else if (d.far == 2) ways++; else opened++; tell(DS_PUT, d.a, d.c, d.far, first); for (int k = 0; k < ears.n; k++) if (ears.p[k].put) ears.p[k].put(ears.p[k].self, d.a, d.c, d.far, first); if (d.far != 2) putMs += p_clock() - t; if (d.far == 1) nears();
  }
  void leaves() { tell(DS_LEAVE); for (int k = 0; k < ears.n; k++) if (ears.p[k].leave) ears.p[k].leave(ears.p[k].self); }
  void dropped() {
    for (int k = 0; k < held.n;) { const Held1 h = held.p[k]; const Slot* s = slot(h.a, h.c); if (s && (h.far == 3 ? s->p != 0 : h.far == 2 ? s->w != 0 : h.far ? s->f != 0 : s->n != 0)) { k++; continue; } held.cut(k); if (h.far < 2) tell(DS_OUT, h.a, h.c, h.far); }
    leaves(); bury(); nears();
  }
  double progress() const { const double k = squares::ready(FIRST_VIEW); return lib == 1 ? lo(k, .95) : k; }
  bool ready() { if (!was && progress() >= 1) { was = true; if (readyAt < 0) readyAt = p_clock() - t0; } return was; }

  // ---- a frame. here: jobs are done on the page; all: the test stepper's: everything that is there is put in
  void run(double x, double y, double z, bool all, bool here) {
    if (gone) return; const double t = p_clock(); mode(here); if (!hasTold || hyp2(x - toldX, z - toldZ) > 800) { hasTold = true; toldX = x; toldZ = z; tell(DS_NEAR, x, z); } const bool loading = !ready(); again(t);
    for (int n = 0; done.n && (loading || all || n < A_FRAME); n++) { const Held1 d = done.p[0]; done.cut(0); put1(d); } if (look(x, y, z, t)) dropped(); pump(); grounds(loading || all ? 1000 : A_FRAME);
  }
  void end() { if (gone) return; gone = true; if (gen) stop(); for (int k = goings().n; k--;) if (goings().p[k] == this) goings().cut(k); for (int k = 0; k < out.n; k++) { hfree(out.p[k].z); hfree(out.p[k].first); } for (int k = 0; k < done.n; k++) hfree(done.p[k].b); hfree(out.p); hfree(done.p); hfree(held.p); hfree(ears.p); hfree((void*)names); hfree((void*)off); hfree((void*)dir); if (bed.end) bed.end(bed.self); hfree(this); }
};
}
using squares::Going;
// a file of theirs has come, or hasn't (placeFiles.h ldFile); one nobody waits for any more is let go of
static void squares::fileIn(u32 id, int state, u8* b, u32 n) { AtHome h; game::crew::There t(&NOWHERE); auto& L = squares::goings(); for (int k = L.n; k--;) if (L.p[k]->file(id, state, b, n)) return; hfree(b); }
// a World's squares begun, the index in (squareIndex, squareReach). who: the page's side (doors.js), 0 none; q: the workers' queue, 0: none. names, off: texts of the parts' names (partLibrary), none: no parts; where: a line each: the folder its
// files are in, the bake's name, the library's, the folder of the land round a city, its bake's name (none: empty): all kept from here on
EX(sqNew) Going* sqNew(int who, game::queue::JobQueue* q, int sea, int nNames, const char* names, const char* off, char* where) {
  AtHome s; Going* G = (Going*)halloc(sizeof(Going)); memset((void*)G, 0, sizeof *G); G->who = who; G->q = q; G->sea = sea; G->nNames = nNames; G->names = names; G->off = off; G->inl = !q; if (q) G->start(); G->t0 = p_clock(); G->readyAt = -1; const char** L[5] = {&G->dir, &G->id, &G->libNo, &G->rdir, &G->rid}; char* p = where; for (const char** l : L) { *l = p; while (*p && *p != '\n') p++; if (*p) *p++ = 0; } squares::goings().push(G); if (names) G->library(); return G;
}
EX(sqRun) void sqRun(Going* G, double x, double y, double z, int all, int here) { G->run(x, y, z, all, here || !G->q); }
EX(sqHome) void sqHome(Going* G, OnePlace* p) { G->home = p; } // (whose ground its bare squares are made of, once that is built)
EX(sqFine) void sqFine(Going* G, int on) { G->fine = on; } // (before its first frame: are the cliffs full, Settings > Cliff detail)
EX(sqProgress) double sqProgress(Going* G) { return G->progress(); }
EX(sqReady) int sqReady(Going* G) { return G->ready(); }
EX(sqAgain) void sqAgain(Going* G) { G->was = false; } // (the first view is another's: tools)
// what it is at: files on their way, squares opened and not in, squares in; the library's state; how many were opened, their bytes, with ways, with parts, ms putting them in, when the first view was in (-1 not yet), as numbers
EX(sqState) const double* sqState(Going* G) { static double o[10]; const double v[10] = {(double)G->out.n, (double)G->done.n, (double)G->held.n, (double)G->lib, G->opened, G->bytes, G->ways, G->parts, G->putMs, G->readyAt}; memcpy(o, v, sizeof o); return o; }
// those that are in: a, c, what, where, bytes each
EX(sqHeld) const squares::Held1* sqHeld(Going* G) { return G->held.p; }
EX(sqLast) u8* sqLast(Going* G) { return G->held.p[G->held.n - 1].b; } // (the one just put in)
// (the file whose loss stops the load, and why; empty: none)
EX(sqBroken) const char* sqBroken(Going* G) { return G->broken; }
EX(sqEnd) void sqEnd(Going* G) { G->end(); }
