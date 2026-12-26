// The border between the page and the game: the only way anything goes from one to the other (the page's side, and how to add to it: src/link.js).
//   shown    numbers the page reads, the newest only (Shows), in sections; a section goes over when it has changed, at most once every so many ms
//   told     events, in order, each once (Tells), and the answers to what the page asked; kept until the page says it has read them
//   given    numbers the page sets, the newest only (Takes)
//   heard    commands and questions, in order, each once (Hears); the page sends each until it's told it came
// The page may be late, be sent the same again, miss some, or die and come back: all goes by number, so nothing is lost or done twice. A crossing is one block of bytes each way:
//   the page's: Block, its numbers, records      the game's: Packet, the names (to a page just opened), the changed sections, records      (all of it in eights)
// Two threads may be at it, the game's and the one that carries the blocks. in(), out() and cross need the app's lock (all are short); hear(), tell() and the game's own reading and writing don't.
// Everything has a fixed size, so nothing here is made or freed after the start, and any of the game's modules in this memory can use it.
// What comes from the page is not trusted: a block whose numbers don't add up is left alone (faults counts them).
#pragma once
#include "mem.h"
namespace border {
static const i32 VERSION = 1; // (of the blocks' shape: as src/link.js. A new section, number or name doesn't change it)
enum { IN = 1 << 17, OUT = 1 << 18, BLOCK = 1 << 16, PACKET = 3 << 15, PIECE = 1 << 14, MOST = 16 }; // (bytes: the queue in, the queue out, a block, a packet, a piece of something long; sections)
enum { OPEN = 1 }; // Block.flags
enum { KIND = 0xffff, BYTES = 1 << 16, MORE = 1 << 17, PART = 1 << 18, ASKS = 1 << 19 }; // Rec.kind: section << 8 | which (0: an answer); its end is bytes, not text; the rest follows; more of the one before; wants an answer
struct Block { i32 version, bytes, session, flags, no, seen, read, flight, given, spare; }; // (no: which block; seen: the newest tick it has; read: the last event; given: how many numbers)
struct Packet { i32 version, bytes, session, tick, got, done, flight, from, sections, names, faults, lost; double clock; }; // (got: the last command that came; done: the last one heard; from: the event before the first here; sections: a bit each)
// (to: of an answer, the question; at: when, by its sender's clock, s)
struct Rec { i32 no, kind, flight, to, nums, bytes; double at; const double* v() const { return (const double*)(this + 1); } const char* text() const { return (const char*)(v() + nums); } double operator[](int i) const { return i < nums ? v()[i] : 0; } u32 size() const { return sizeof(Rec) + nums * 8 + ((bytes + 7) & ~7); } };
static_assert(sizeof(Block) == 40 && sizeof(Packet) == 56 && sizeof(Rec) == 32);

// a queue of records: one side puts in, the other takes out (a, z: how far each is, in bytes since the start)
template <u32 N> struct Ring {
  u8 b[N]; u32 a, z;
  u32 from() const { return __atomic_load_n(&a, __ATOMIC_ACQUIRE); } u32 to() const { return __atomic_load_n(&z, __ATOMIC_ACQUIRE); }
  void put(u32 at, const void* s, u32 n) { at &= N - 1; const u32 k = n < N - at ? n : N - at; memcpy(b + at, s, k); memcpy(b, (const u8*)s + k, n - k); }
  void get(u32 at, void* d, u32 n) const { at &= N - 1; const u32 k = n < N - at ? n : N - at; memcpy(d, b + at, k); memcpy((u8*)d + k, b, n - k); }
};
struct Part { i32 shows, showAt, takes, takeAt, every, stamp; double when; }; // a section: how many numbers and where they start; ms; the tick it last changed in, and when

struct Border {
  Ring<IN> in_; Ring<OUT> out_; alignas(8) u8 room[BLOCK], packet[PACKET], one[BLOCK + 8]; // (one: the record being heard)
  Part part[MOST]; float *now, *shown, *came, *mine; i32 nShows, nTakes; void* with[MOST]; // (now, mine: the game's own; shown, came: as they cross; with: what a section's hear() works on)
  i32 session, was, block, seen, got, done, doneOut, tick, flightOut, flightCame, told, toldOut, faults, lost; u32 next, said; double clock, clockOut; bool opening, stranger;
  i32 flight, given;     // the flight that's on: the game counts it up; given: the one the page's numbers are about (another: they're from before a restart)
  bool page() const { return session != 0; } // there's a page

  // ---- the game's side
  template <class T> typename T::Shows& show() { return *(typename T::Shows*)(now + part[T::NO].showAt); }
  template <class T> const typename T::Takes& take() const { return *(const typename T::Takes*)(mine + part[T::NO].takeAt); }
  template <class T> T* its(int section) const { return (T*)with[section]; }
  u32 free() const { return OUT - (next - out_.from()); }
  // -> false: no room (a page that has stopped reading): nothing of it was sent
  bool send(i32 kind, i32 to, i32 about, const double* v, i32 n, const void* tail, u32 bytes, bool raw) {
    const u32 k = bytes ? (bytes + PIECE - 1) / PIECE : 1; if (n * 8 > PIECE || bytes > OUT || k * (sizeof(Rec) + 8) + n * 8 + bytes > free()) { lost++; return false; }
    for (u32 i = 0; i < k; i++) {
      const u32 m = i + 1 < k ? (u32)PIECE : bytes - i * PIECE; const Rec r{++told, kind | (raw ? BYTES : 0) | (i + 1 < k ? MORE : 0) | (i ? PART : 0), about, to, i ? 0 : n, (i32)m, clock}; const double none = 0;
      out_.put(next, &r, sizeof r); u32 at = next + sizeof r; if (r.nums) out_.put(at, v, n * 8); at += r.nums * 8; next += r.size(); if (m) { out_.put(next - 8, &none, 8); out_.put(at, (const u8*)tail + i * PIECE, m); }
    }
    return true;
  }
  static u32 len(const char* s) { u32 n = 0; while (s[n]) { n++; asm volatile(""); } return n; } /* (or the compiler makes it a call to a strlen there isn't) */
  template <class K, class... D> bool tell(K what, D... v) { const double a[] = {(double)v..., 0}; return send((i32)what, 0, flight, a, sizeof...(v), 0, 0, false); }
  template <class K, class... D> bool tellText(K what, const char* s, D... v) { const double a[] = {(double)v..., 0}; return send((i32)what, 0, flight, a, sizeof...(v), s, len(s), false); }
  template <class K, class... D> bool tellBytes(K what, const void* p, u32 n, D... v) { const double a[] = {(double)v..., 0}; return send((i32)what, 0, flight, a, sizeof...(v), p, n, true); }
  // (to: the question's own number and flight, r.no and r.flight: an answer may come frames later)
  template <class... D> bool answer(i32 to, i32 about, D... v) { const double a[] = {(double)v..., 0}; return send(0, to, about, a, sizeof...(v), 0, 0, false); }
  template <class... D> bool answerText(i32 to, i32 about, const char* s, D... v) { const double a[] = {(double)v..., 0}; return send(0, to, about, a, sizeof...(v), s, len(s), false); }
  template <class... D> bool answerBytes(i32 to, i32 about, const void* p, u32 n, D... v) { const double a[] = {(double)v..., 0}; return send(0, to, about, a, sizeof...(v), p, n, true); }
  // a frame: in(), hear(), the game's own, out()
  void in() { memcpy(mine, came, nTakes * 4); given = flightCame; }
  void hear();
  // t: the game's clock, s; ms: the real one
  void out(double t, double ms) {
    tick++; clock = clockOut = t; doneOut = done; flightOut = flight; toldOut = told; said = next;
    for (Part& p : part) if (p.shows && (ms - p.when >= p.every || ms < p.when)) {
      const u32 *a = (const u32*)(now + p.showAt), *b = (const u32*)(shown + p.showAt); int i = 0; while (i < p.shows && a[i] == b[i]) i++; if (i == p.shows) continue;
      memcpy(shown + p.showAt, a, p.shows * 4); p.stamp = tick; p.when = ms;
    }
  }

  // ---- a crossing: the page's block, n bytes in `room`; then what goes back, in `packet`
  static bool fine(double x) { return x - x == 0; }
  void takes(u32 n) {
    const Block h = *(const Block*)room; opening = stranger = false; if (n < 8) { faults++; return; } if (h.version != VERSION) { stranger = true; return; }
    if (n < sizeof h || n > BLOCK || (u32)h.bytes != n || n & 7 || !h.session) { faults++; return; }
    if (h.flags & OPEN) { if (h.session == was) return; if (h.session != session) { was = session; session = h.session; block = seen = 0; flightCame = 0; memset(came, 0, nTakes * 4); } opening = true; }
    else if (h.session != session) return; /* (from a page that's gone) */
    if (h.seen < 0 || h.seen > tick || h.read < 0 || h.read > toldOut || (h.given && h.given != nTakes) || sizeof h + (u32)h.given * 4 > n) { faults++; return; }
    if (h.seen > seen) seen = h.seen;
    while (out_.a != said) { Rec r; out_.get(out_.a, &r, sizeof r); if (r.no > h.read) break; __atomic_store_n(&out_.a, out_.a + r.size(), __ATOMIC_RELEASE); }
    const float* g = (const float*)(room + sizeof h); if (h.no > block && h.given) { block = h.no; flightCame = h.flight; for (int i = 0; i < h.given; i++) if (fine(g[i])) came[i] = g[i]; else faults++; }
    for (u32 at = sizeof h + ((h.given * 4 + 7) & ~7); at < n;) {
      const Rec& r = *(const Rec*)(room + at); if (n - at < sizeof r || r.nums < 0 || r.nums > BLOCK / 8 || r.bytes < 0 || r.bytes > BLOCK || r.size() > n - at) { faults++; return; }
      at += r.size(); if (r.no <= got) continue; if (r.no != got + 1) { faults++; return; } /* (one is missing: it, and those after it, will come again) */
      if (IN - (in_.z - in_.from()) < r.size()) return; /* (no room yet: as if it hadn't come) */
      in_.put(in_.z, &r, r.size()); got = r.no; __atomic_store_n(&in_.z, in_.z + r.size(), __ATOMIC_RELEASE);
    }
  }
  u32 gives();
};

// ---- the sections, each its own file. SECTION: its name, its four lists' prefix, its number, how often at most its numbers go over (ms; 0: every frame)
// (in a list, X(name): one number, or an event or command that's about no flight; R(name, how many): a row of numbers; F(name): about the flight that's on, dropped once that's over)
#define ONE_(n) +1
#define ROW_(n, k) +k
#define FLOAT_(n) float n;
#define FLOATS_(n, k) float n[k];
#define ENUM_(n) n,
#define NO_(n) 0,
#define YES_(n) 1,
#define SAY_(n) #n " "
#define SAYF_(n) #n "* "
#define SAYR_(n, k) #n ":" #k " "
#define SECTION(T, M, K, MS) struct T { \
  enum { NO = K, EVERY = MS, SHOWS = 0 M##_SHOWS(ONE_, ROW_), TAKES = 0 M##_TAKES(ONE_, ROW_) }; struct Shows { M##_SHOWS(FLOAT_, FLOATS_) }; struct Takes { M##_TAKES(FLOAT_, FLOATS_) }; \
  enum struct Tell : i32 { first_ = K << 8, M##_TELLS(ENUM_, ENUM_) }; enum struct Hear : i32 { first_ = K << 8, M##_HEARS(ENUM_, ENUM_) last_ }; \
  static bool flown(int i) { static const u8 L[] = {0, M##_HEARS(NO_, YES_)}; return L[i]; } \
  static const char* names() { return #T " " #K "|" M##_SHOWS(SAY_, SAYR_) "|" M##_TELLS(SAY_, SAYF_) "|" M##_TAKES(SAY_, SAYR_) "|" M##_HEARS(SAY_, SAYF_) "\n"; } };
#include "border/run.h"
#include "border/input.h"
#include "border/sound.h"
#include "border/readouts.h"
#include "border/online.h"
#include "border/log.h"
#include "border/hangar.h"
#include "border/tunnel.h"
#include "border/try.h"
#define SECTIONS(X) X(Run) X(Input) X(Sound) X(Readouts) X(Online) X(Log) X(Hangar) X(Wind) X(Try)

void Border::hear() {
  for (u32 to = in_.to(); in_.a != to;) {
    if (free() < PIECE) break; /* (the page has much to read yet: what it asks waits, or there'd be no room for the answers) */
    Rec& r = *(Rec*)one; in_.get(in_.a, &r, sizeof r); const u32 n = r.size(); in_.get(in_.a, &r, n); memset(one + n, 0, 8); /* (a text ends) */ __atomic_store_n(&in_.a, in_.a + n, __ATOMIC_RELEASE);
    const int k = r.kind & KIND, i = k & 255; bool ok = true; for (int j = 0; j < r.nums; j++) if (!fine(r[j])) ok = false;
    switch (ok ? k >> 8 : -1) {
#define HEAR_(T) case T::NO: if (!i || k >= (i32)T::Hear::last_) faults++; else if (!T::flown(i) || r.flight == flight) border::hear(*this, (T::Hear)k, r); break;
      SECTIONS(HEAR_)
      default: faults++;
    }
    done = r.no;
  }
}
u32 Border::gives() {
  Packet& h = *(Packet*)packet; h = {}; h.version = VERSION; h.bytes = sizeof h; if (stranger) return sizeof h; /* (a page of another version: nothing but that) */
  h.session = session; h.tick = tick; h.got = got; h.done = doneOut; h.flight = flightOut; h.faults = faults; h.lost = lost; h.clock = clockOut; u32 at = sizeof h;
#define NAMES_(T) { const char* s = T::names(); const u32 n = len(s); memcpy(packet + at, s, n); at += n; h.names += n; }
  if (opening) { SECTIONS(NAMES_) while (at & 7) { packet[at++] = 0; h.names++; } }
  for (int k = 0; k < MOST; k++) { const Part& p = part[k]; if (!p.shows || p.stamp <= seen) continue; h.sections |= 1 << k; memcpy(packet + at, shown + p.showAt, p.shows * 4); at += (p.shows * 4 + 7) & ~7; }
  u32 a = out_.a; Rec r; h.from = toldOut; if (a != said) { out_.get(a, &r, sizeof r); h.from = r.no - 1; }
  while (a != said) { out_.get(a, &r, sizeof r); const u32 n = r.size(); if (at + n > PACKET) break; out_.get(a, packet + at, n); at += n; a += n; }
  h.bytes = at; return at;
}

EX(borderNew) Border* borderNew() {
  Border* B = (Border*)halloc(sizeof(Border)); memset(B, 0, sizeof *B);
#define PART_(T) static_assert((int)T::NO < (int)MOST); B->part[T::NO] = {T::SHOWS, B->nShows, T::TAKES, B->nTakes, T::EVERY, 1, -INF}; B->nShows += T::SHOWS; B->nTakes += T::TAKES;
  SECTIONS(PART_)
  float* f = (float*)halloc((B->nShows + B->nTakes) * 8 + 8); memset(f, 0, (B->nShows + B->nTakes) * 8 + 8); B->now = f; B->shown = f + B->nShows; B->came = B->shown + B->nShows; B->mine = B->came + B->nTakes; B->tick = 1; return B;
}
EX(borderWith) void borderWith(Border* B, int section, void* what) { B->with[section] = what; }
EX(borderAt) void* borderAt(Border* B, int which) { return which ? B->packet : B->room; }
EX(borderIn) void borderIn(Border* B) { B->in(); }
EX(borderHear) void borderHear(Border* B) { B->hear(); }
EX(borderOut) void borderOut(Border* B, double t, double ms) { B->out(t, ms); }
EX(borderTakes) void borderTakes(Border* B, u32 n) { B->takes(n); }
EX(borderGives) u32 borderGives(Border* B) { return B->gives(); }
EX(borderGone) void borderGone(Border* B) { if (B->session) B->was = B->session; B->session = 0; } // (the app's: the page died)
#undef ONE_
#undef ROW_
#undef FLOAT_
#undef FLOATS_
#undef ENUM_
#undef NO_
#undef YES_
#undef SAY_
#undef SAYF_
#undef SAYR_
#undef HEAR_
#undef NAMES_
#undef PART_
}
