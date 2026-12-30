// New York's placed parts: elevated and ground railways, bridge piers, railings, barriers, tunnel fronts, lamps, signals, signs, trees' places, hydrants,
// benches. A part is one shape in the library, a place one of it standing somewhere; a square of the new ground (squares.h) has a file of places.
//   packed   (tools/bake/parts.cpp) the library: kinds of surface, parts, their clusters (what is drawn) and boxes (what is run into). A square: sets
//            { part, run, tagged, how many }, then the places in columns, each number what it is more than the one before it
//   opened   (open: a stream worker) one block without a pointer in it (Head), its places by cells of 50 m, near ones near each other
//   held     (put) in the squares' own table (squares.h Slot::p). A file numbers its parts by the index's list of names (names): a number means nothing
//            else, and which part of the library that is is found by name when it is put in; one that has more than one shape gets one by where it stands
//   asked    solid parts are stood on, bumped into and flown into; what breaks (lamps, posts, hydrants) goes down with what hangs on it (down) till it is
//            stood up again (stand)
//   signs    a panel (FACE) has a face of its own, by its tag: what is written on it (Board, Mark), kept with the square's places as it is in the file (tools/bake/parts.cpp;
//            the road pipeline's plan/signs/SIGNS_FORMAT.md) and drawn near the camera (boards.h). A file without any is as it was before there were signs
//   how far off  bands: BAND[k] m to BAND[k + 1], for a view that sees as far as Low; the others' distances are divided by how much farther they see. A
//            place is near, then far, then farthest (clusters of the library's three), then not drawn, by how much there is of it to see
#pragma once
#include "squares.h"
#include "ways.h"
#include "fmath.h"
namespace placed {
enum { SOLID = 1, BREAKS = 2, HANGS = 4, LAMP = 8, SIGNAL = 16, TREE = 32, FLOOR = 64, FACE = 128 }; // (FLOOR: stood on, and no wall to who drives or walks; FACE: a sign's panel, 1 x 1 m before its stretch)
static const int QUADS = 3, CELLS = 64; static const double CELL_M = 50, UNIT_M = 1 / 160.0;
struct Kind { char name[16]; float rgb[3], rough, metal, lit; };
struct Part { char name[24]; i16 lo[3], hi[3]; float face[3], thin, near, mid, lamp[3]; u16 at[3], n[3], box, boxes; u8 flags, age, more, run; i32 with; }; // (tools/bake/parts.cpp Out; age 'w': an opening in the pavement with stairs in it, lamp how wide and long it is and how high its edge: boards.h well)
struct Vtx { i16 x, y, z, kind; i8 n[4]; };
struct Lib { u32 mark, kinds, parts, clusters, boxes, quads, kindZ, partZ;
  const Kind* kind() const { return (const Kind*)(this + 1); } const Part* part() const { return (const Part*)(kind() + kinds); } const Vtx* vtx() const { return (const Vtx*)(part() + parts); } const i16* box() const { return (const i16*)(vtx() + clusters * QUADS * 4); }
  u32 bytes() const { return (u32)sizeof(Lib) + kinds * (u32)sizeof(Kind) + parts * (u32)sizeof(Part) + clusters * QUADS * 4 * (u32)sizeof(Vtx) + ((boxes * 12 + 3) & ~3u); } };
struct Place { u16 q[8]; u16 part; u8 run, down; u32 tag; u8 from, to, near, mid; }; // (q: x, y, z in 1/160 m from the square's corner and base; turn; stretch across, up, along in 1/1000; rise. run: 0 alone, 1 one of a run, 2 a whole run in one. tag: a signal's head and square, + 1. from, to: the bands it is drawn in, near before band `near`, far before `mid`)
// a sign's face: its panel w x h cm, its colour (0 green, white, yellow, black, red, blue, 6 a yellow diamond), n marks from at on; a mark: kind (t text, s shield, a arrow, r bar, n no entry, o one way, c a subway line's disc: a which colour), its middle from the panel's (cm, y up), how high (or long) and wide,
// a: an arrow's degrees from up, which way a one way goes, whose shield; its text: len letters from text on
struct Board { u16 w, h; u8 colour, pad; u16 n; u32 at; };
struct Mark { i16 x, y; u16 size, width, text; i16 a; u8 kind, len; u16 pad; };
struct Head { u32 mark, bytes; i32 a, c; float base; i32 n; u32 uid; i32 lit, at[CELLS + 1]; float lo[CELLS], hi[CELLS]; union { i32* grid; u64 grid8; }; i32 stir, boards, marks, chars; Place* pl() const { return (Place*)(this + 1); }
  const Board* board() const { return (const Board*)(pl() + n); } const Mark* mark_() const { return (const Mark*)(board() + boards); } const char* text() const { return (const char*)(mark_() + marks); } }; // (uid: another each time; lit: it has signals; grid: where what is run into is, as long in a browser as in the app: the block's bytes are the same; stir: another number each time some of it fall)
static const u32 LIB = 0x3142494c, PACK = 0x31545250, SIGNED = 0x32545250, MARK = 0x31545241; // (SIGNED: a square's file with faces after its tags)
enum Err { OK, SHORT, BAD_MARK, BAD_SQUARE, BAD_PART, BAD_COUNT, BAD_LIB, NERR }; static int err;
static const int NB = 21; static double BAND[NB + 1]; static void bands() { if (BAND[NB] > 0) return; double b = 24; BAND[0] = 0; for (int k = 1; k <= NB; k++) { BAND[k] = b; b *= 1.3; } }
static const double SEEN = 300; // (m off what has 1 m2 to see is last drawn, at Low)

struct Store { Lib* lib; i32* num; i32 n, ver; }; // (num: a file's number for a part -> the library's; -1: not drawn (off), and not there to anything else)
static inline Store& store() { return *(Store*)MAP.lib; }
static bool has() { return MAP.lib && store().lib; }

// ---- opened. names: how many parts the index names
static Head* open(const u8* b, u32 n, int a, int c, int names) {
  struct File { u32 mark; i32 a, c; float base; u32 sets, places, tags; } F; struct Set { u16 part; u8 run, tagged; u32 n; }; err = OK; auto bad = [](int e) { err = e; return (Head*)0; };
  if (n < sizeof F) return bad(SHORT); memcpy(&F, b, sizeof F); if (F.mark != PACK && F.mark != SIGNED) return bad(BAD_MARK); if (F.a != a || F.c != c) return bad(BAD_SQUARE); if (F.sets > 4096 || F.places > 1 << 20 || F.tags > F.places) return bad(BAD_COUNT); const u64 plain = sizeof F + F.sets * sizeof(Set) + F.places * 16ull + F.tags * 4ull; struct { u32 boards, marks, chars; } W = {0, 0, 0};
  if (F.mark == SIGNED) { if (n < plain + sizeof W) return bad(SHORT); memcpy(&W, b + plain, sizeof W); if (W.boards > 1 << 16 || W.marks > 1 << 18 || W.chars > 65535) return bad(BAD_COUNT); } const u32 more = W.boards * (u32)sizeof(Board) + W.marks * (u32)sizeof(Mark) + W.chars;
  if (n != plain + (F.mark == SIGNED ? sizeof W + more : 0)) return bad(SHORT);
  const Set* S = (const Set*)(b + sizeof F); const u8* col = (const u8*)(S + F.sets); const u8* tags = col + F.places * 16; const u32 m = F.places; u64 all = 0, tg = 0; for (u32 k = 0; k < F.sets; k++) { if (S[k].part >= names) return bad(BAD_PART); if (S[k].run > 2) return bad(BAD_COUNT); all += S[k].n; tg += S[k].tagged ? S[k].n : 0; } if (all != m || tg != F.tags) return bad(BAD_COUNT);
  Place* P = azero<Place>(m + 1); for (int k = 0; k < 8; k++) { const u8 *lo_ = col + (u64)k * 2 * m, *hi_ = lo_ + m; u16 v = 0; for (u32 i = 0; i < m; i++) { const u16 w = (u16)(lo_[i] | hi_[i] << 8); v = (u16)(v + (u16)(w >> 1 ^ -(w & 1))); P[i].q[k] = v; } }
  u32 i = 0, t = 0; for (u32 k = 0; k < F.sets; k++) for (u32 j = 0; j < S[k].n; j++, i++) { P[i].part = S[k].part; P[i].run = S[k].run; if (S[k].tagged) { P[i].tag = 1u + (tags[t] | (u32)tags[t + F.tags] << 8 | (u32)tags[t + F.tags * 2] << 16 | (u32)tags[t + F.tags * 3] << 24); t++; } if (!P[i].q[4] || !P[i].q[5] || !P[i].q[6]) return bad(BAD_COUNT); }
  const u32 size = (u32)(sizeof(Head) + m * sizeof(Place)) + ((more + 3) & ~3u); Head* H = (Head*)azero<u8>(size); H->mark = MARK; H->bytes = size; H->a = a; H->c = c; H->base = F.base; H->n = (i32)m; H->boards = (i32)W.boards; H->marks = (i32)W.marks; H->chars = (i32)W.chars; if (more) memcpy((void*)H->board(), b + plain + sizeof W, more);
  for (u32 k = 0; k < W.boards; k++) { const Board& o = H->board()[k]; if (!o.w || !o.h || o.colour > 6 || o.at + (u64)o.n > W.marks) return bad(BAD_COUNT); } for (u32 k = 0; k < W.marks; k++) { const Mark& o = H->mark_()[k]; if ((u32)o.text + o.len > W.chars) return bad(BAD_COUNT); }
  auto cell = [](const Place& p) { const int x = p.q[0] / 8000, z = p.q[2] / 8000, X = x > 7 ? 7 : x, Z = z > 7 ? 7 : z; int o = 0; for (int k = 0; k < 3; k++) o |= (X >> k & 1) << (k * 2) | (Z >> k & 1) << (k * 2 + 1); return o; };
  for (u32 k = 0; k < m; k++) H->at[cell(P[k]) + 1]++; for (int k = 0; k < CELLS; k++) H->at[k + 1] += H->at[k]; i32 to[CELLS]; memcpy(to, H->at, sizeof to); for (u32 k = 0; k < m; k++) H->pl()[to[cell(P[k])]++] = P[k]; return H;
}

// ---- where a place is, and what is where in it
struct Pose { double x, y, z, c, s, sx, sy, sz, r; // (c, s: of its turn; r: the rise along it)
  void out(const double* p, double* o) const { const double X = p[0] * sx, Z = p[2] * sz; o[0] = x + X * c + Z * s; o[1] = y + p[1] * sy + p[2] * r; o[2] = z - X * s + Z * c; }
  void in(const double* p, double* o) const { const double X = p[0] - x, Z = p[2] - z; o[0] = (X * c - Z * s) / sx; o[2] = (X * s + Z * c) / sz; o[1] = (p[1] - y - o[2] * r) / sy; }
  void dirIn(const double* d, double* o) const { o[0] = (d[0] * c - d[2] * s) / sx; o[2] = (d[0] * s + d[2] * c) / sz; o[1] = (d[1] - o[2] * r) / sy; }
  // the face of a box (its axis e, which way) as it leans there
  void face(int e, double way, double* o) const { const double nx = e == 0 ? way / sx : 0, ny = e == 1 ? way / sy : 0, nz = ((e == 2 ? way : 0) - r * ny) / sz, l = hyp3(nx, ny, nz); o[0] = (nx * c + nz * s) / l; o[1] = ny / l; o[2] = (nz * c - nx * s) / l; } };
static inline Pose poseOf(const Head& h, const Place& p) { const double t = p.q[3] * (6.283185307179586 / 65536); return {h.a * squares::SIDE_M + p.q[0] * UNIT_M, h.base + p.q[1] * UNIT_M, h.c * squares::SIDE_M + p.q[2] * UNIT_M, fcos(t), fsin(t), p.q[4] * .001, p.q[5] * .001, p.q[6] * .001, (p.q[7] - 32768) / 4000.0}; }
static inline u32 hashOf(const Head& h, const Place& p) { u32 v = ((u32)h.a * 73856093u) ^ ((u32)h.c * 19349663u) ^ ((u32)p.q[0] * 83492791u) ^ ((u32)p.q[2] * 2654435761u); v ^= v >> 15; v *= 2246822519u; return v ^ v >> 13; }
static inline const Part& partOf(const Place& p) { return store().lib->part()[p.part]; }
static inline bool gone(const Place& p) { return p.part == 0xffff; }

// ---- what is run into. The places over each 10 m of a square: starts, then numbers. Made as it is put in, by the module that holds it: another one that reads it (squares.h AT) has a heap of its own
static const int GRID = 40;
struct Foot { double x0, z0, x1, z1; };
static Foot footOf(const Pose& P, const Part& q) { Foot f = {INF, INF, -INF, -INF}; for (int k = 0; k < 4; k++) { const double p[3] = {(k & 1 ? q.hi[0] : q.lo[0]) * .001, 0, (k & 2 ? q.hi[2] : q.lo[2]) * .001}; double o[3]; P.out(p, o); f.x0 = lo(f.x0, o[0]); f.x1 = hi(f.x1, o[0]); f.z0 = lo(f.z0, o[2]); f.z1 = hi(f.z1, o[2]); } return f; }
static const double OVER = 35; // (m a part reaches past its place, at most: into the next square)
static void grid(Head& h) {
  const double X = h.a * squares::SIDE_M, Z = h.c * squares::SIDE_M; const int N = GRID + 8; /* (four cells more on each side: what reaches over the edge) */ i32* n = 0; i32 all = 0; for (int pass = 0; pass < 2; pass++) {
    if (!pass) { n = (i32*)halloc((N * N + 1) * 4); memset(n, 0, (N * N + 1) * 4); } else { i32 s = 0; for (int k = 0; k <= N * N; k++) { const i32 c = n[k]; n[k] = s; s += c; } all = s; h.grid = (i32*)halloc((N * N + 1 + all) * 4); memcpy(h.grid, n, (N * N + 1) * 4); }
    for (int i = 0; i < h.n; i++) { const Place& p = h.pl()[i]; if (gone(p) || p.run == 2 || !(partOf(p).flags & (SOLID | BREAKS))) continue; const Foot f = footOf(poseOf(h, p), partOf(p)); auto cl = [&](double v) { return (int)clampd(fl(v / 10) + 4, 0, N - 1); };
      for (int c = cl(f.z0 - Z); c <= cl(f.z1 - Z); c++) for (int a = cl(f.x0 - X); a <= cl(f.x1 - X); a++) if (pass) h.grid[N * N + 1 + n[c * N + a]++] = i; else n[c * N + a]++; } }
  hfree(n);
}
// ---- held
static void drop(Head*& h) { if (!h) return; hfree(h->grid); hfree(h); h = 0; MAP.parted++; }
static bool put(Head* h) {
  squares::Slot* s = h->mark == MARK ? squares::slot(h->a, h->c) : 0; if (!s || !(s->is & 4) || !has()) return false; bands(); const Store& S = store(); Head* old = (Head*)s->p; drop(old); s->p = h; h->uid = (u32)++MAP.parted; h->grid = 0; h->lit = 0; for (int k = 0; k < CELLS; k++) { h->lo[k] = 1e9f; h->hi[k] = -1e9f; }
  for (int cell = 0; cell < CELLS; cell++) for (int i = h->at[cell]; i < h->at[cell + 1]; i++) {
    Place& p = h->pl()[i]; const i32 num = p.part < S.n ? S.num[p.part] : -1; if (num < 0) { p.part = 0xffff; p.from = p.to = 0; continue; } const Part& q0 = S.lib->part()[num]; p.part = (u16)(num + (q0.more ? hashOf(*h, p) % (q0.more + 1u) : 0)); const Part& own = partOf(p); const Part& d = own.with >= 0 ? S.lib->part()[own.with] : own; h->lit |= (own.flags & SIGNAL) != 0;
    const double sx = p.q[4] * .001, sy = p.q[5] * .001, sz = p.q[6] * .001; auto far = [&](double along) { return SEEN * d.thin * __builtin_sqrt((d.face[0] * sy * along + d.face[1] * sx * along + d.face[2] * sx * sy) / 2); }; auto band = [](double m) { int k = 0; while (k < NB && BAND[k] < m) k++; return (u8)k; };
    /* (one of a run gives way to the run where it would be drawn farthest: the same distance for both) */ p.near = band(d.near); p.mid = band(d.mid); p.from = p.run == 2 ? p.mid : 0; p.to = p.run == 1 ? p.mid : band(far(sz)); if (p.to < p.from) p.to = p.from;
    const Pose P = poseOf(*h, p); const double r = ab(P.r) * hi(ab((double)own.lo[2]), ab((double)own.hi[2])) * .001; h->lo[cell] = (float)lo(h->lo[cell], P.y + own.lo[1] * .001 * sy - r); h->hi[cell] = (float)hi(h->hi[cell], P.y + own.hi[1] * .001 * sy + r);
  }
  grid(*h); return true;
}
static void out(int a, int c) { if (squares::Slot* s = squares::slot(a, c)) { Head* h = (Head*)s->p; drop(h); s->p = 0; } }
static inline Head* at(int a, int c) { const squares::Slot* s = squares::slot(a, c); return s ? (Head*)s->p : 0; }
static inline Head* over(double x, double z) { const squares::Slot* s = squares::slotAt(x, z); return s ? (Head*)s->p : 0; }
// is what stands there told by parts? (whether they are in yet or not)
static inline bool here(int a, int c) { const squares::Slot* s = squares::slot(a, c); return s && s->is & 4 && !(s->lost & 8) && has(); }
static void forget() { if (SQM.AT || !MAP.lib) return; for (int k = 0; k < MAP.na * MAP.nc; k++) { Head* h = (Head*)MAP.s[k].p; drop(h); MAP.s[k].p = 0; } Store& S = store(); hfree(S.lib); hfree(S.num); hfree(MAP.lib); MAP.lib = 0; }
// the library (its bytes, the heap's: kept), and the index's names (one a line); off: those not to be drawn, a line each, which may end in *. False: err says why
static bool library(Lib* L, u32 n, const char* names, const char* off) {
  err = OK; static_assert(sizeof(Board) == 12 && sizeof(Mark) == 16 && sizeof(Lib) == 32 && sizeof(Kind) == 40 && sizeof(Part) == 96 && sizeof(Vtx) == 12 && sizeof(Place) == 28, "tools/bake/parts.cpp writes these"); if (n < sizeof(Lib) || L->mark != LIB || L->quads != QUADS || L->kindZ != sizeof(Kind) || L->partZ != sizeof(Part) || L->kinds > 256 || L->parts > 4096 || L->clusters > 4096 || L->bytes() != n) { err = BAD_LIB; return false; }
  for (u32 k = 0; k < L->clusters * QUADS * 4; k++) if (L->vtx()[k].kind < 0 || (u32)L->vtx()[k].kind >= L->kinds) { err = BAD_LIB; return false; } for (u32 k = 0; k < L->parts; k++) { const Part& p = L->part()[k]; bool ok = p.box + p.boxes <= L->boxes && k + p.more < L->parts && p.with < (i32)L->parts; for (int l = 0; l < 3; l++) ok = ok && p.at[l] + p.n[l] <= (int)L->clusters; if (!ok) { err = BAD_LIB; return false; } }
  auto line = [](const char*& s, const char*& a) { a = s; while (*s && *s != '\n') s++; const int k = (int)(s - a); if (*s) s++; return k; }; auto like = [](const char* a, int na, const char* b, int nb) { const bool any = nb && b[nb - 1] == '*'; if (any ? na < nb - 1 : na != nb) return false; for (int k = 0; k < nb - any; k++) if (a[k] != b[k]) return false; return true; };
  int m = 0; for (const char *s = names, *a; *s; m++) line(s, a); i32* num = (i32*)halloc(m * 4 + 4); m = 0; for (const char *s = names, *a; *s; m++) {
    const int k = line(s, a); num[m] = -2; for (u32 i = 0; i < L->parts && num[m] == -2; i++) { const char* p = L->part()[i].name; int z = 0; while (z < 24 && p[z]) z++; if (like(a, k, p, z)) num[m] = (i32)i; } if (num[m] == -2) { err = BAD_PART | m << 8; hfree(num); return false; }
    for (const char *o = off, *b; *o;) { const int z = line(o, b); if (like(a, k, b, z)) num[m] = -1; } }
  if (!MAP.lib) { MAP.lib = halloc(sizeof(Store)); memset(MAP.lib, 0, sizeof(Store)); } Store& S = store(); hfree(S.lib); hfree(S.num); S.lib = L; S.num = num; S.n = m; S.ver++; bands(); return true;
}

// every solid or breaking part whose own box is over (x0 .. x1, z0 .. z1): f(head, place, part, pose); one over more than one 10 m is told once a cell
template <class F> static void near(double x0, double z0, double x1, double z1, F f) {
  if (!has()) return; const int N = GRID + 8; for (double c = fl((z0 - OVER) / squares::SIDE_M); c * squares::SIDE_M < z1 + OVER; c++) for (double a = fl((x0 - OVER) / squares::SIDE_M); a * squares::SIDE_M < x1 + OVER; a++) {
    Head* h = at((int)a, (int)c); if (!h || !h->grid) continue; const double X = a * squares::SIDE_M, Z = c * squares::SIDE_M; const int i0 = (int)hi(0, fl((x0 - X) / 10) + 4), i1 = (int)lo(N - 1, fl((x1 - X) / 10) + 4), j0 = (int)hi(0, fl((z0 - Z) / 10) + 4), j1 = (int)lo(N - 1, fl((z1 - Z) / 10) + 4);
    for (int j = j0; j <= j1; j++) for (int i = i0; i <= i1; i++) for (i32 k = h->grid[j * N + i]; k < h->grid[j * N + i + 1]; k++) { Place& p = h->pl()[h->grid[N * N + 1 + k]]; if (!p.down) f(*h, p, partOf(p), poseOf(*h, p)); } }
}
struct Hit { double t, n[3]; Head* h; Place* p; };
// the highest there is to stand on at (x, z), under y + step (a wall, a railing: hardly over y, or a wheel beside it would climb it)
static bool ground(double x, double z, double y, Hit& o, double step = 1) {
  bool any = false; near(x, z, x, z, [&](Head& h, Place& p, const Part& q, const Pose& P) { if (!(q.flags & SOLID)) return; const double w[3] = {x, 0, z}; double l[3]; P.in(w, l); const i16* B = store().lib->box() + q.box * 6; for (int k = 0; k < q.boxes; k++, B += 6) { if (l[0] * 1000 < B[0] || l[0] * 1000 > B[3] || l[2] * 1000 < B[2] || l[2] * 1000 > B[5]) continue; const double t = P.y + B[4] * .001 * P.sy + l[2] * P.r; if (t <= y + (q.flags & FLOOR ? step : lo(step, .35)) && (!any || t > o.t)) { any = true; o = {t, {}, &h, &p}; P.face(1, 1, o.n); } } }); return any;
}
static double top(double x, double z) { Hit h; return ground(x, z, 1e9, h) ? h.t : -INF; }
// from a, L m along d (unit): the first solid part met from outside
static bool ray(const double* a, const double* d, double L, Hit& o) {
  bool any = false; const double bx = a[0] + d[0] * L, bz = a[2] + d[2] * L; near(lo(a[0], bx), lo(a[2], bz), hi(a[0], bx), hi(a[2], bz), [&](Head& h, Place& p, const Part& q, const Pose& P) { if (!(q.flags & SOLID)) return; double A[3], D[3]; P.in(a, A); P.dirIn(d, D); const i16* B = store().lib->box() + q.box * 6;
    for (int k = 0; k < q.boxes; k++, B += 6) { double t0 = 0, t1 = any ? o.t : L; int ax = -1; double way = 0; bool ok = true; for (int e = 0; e < 3 && ok; e++) { const double l = B[e] * .001, m = B[3 + e] * .001; if (ab(D[e]) < 1e-12) { ok = A[e] >= l && A[e] <= m; continue; } double u = (l - A[e]) / D[e], v = (m - A[e]) / D[e]; const double w = D[e] > 0 ? -1 : 1; if (u > v) { const double s = u; u = v; v = s; } if (u > t0) { t0 = u; ax = e; way = w; } t1 = lo(t1, v); ok = t0 <= t1; }
      if (ok && ax >= 0) { any = true; o = {t0, {}, &h, &p}; P.face(ax, way, o.n); } } }); return any;
}
// is a point in a solid part, or within r of one that breaks? A solid one first -> how deep, which way out
static bool inside(const double* c, double r, Hit& o) {
  bool any = false, solid = false; near(c[0] - r, c[2] - r, c[0] + r, c[2] + r, [&](Head& h, Place& p, const Part& q, const Pose& P) { const bool s = q.flags & SOLID; if ((any && solid && !s) || q.flags & FLOOR) return; const double r_ = s ? 0 : r; double l[3]; P.in(c, l); const double k3[3] = {P.sx, P.sy, P.sz}; const i16* B = store().lib->box() + q.box * 6;
    for (int k = 0; k < q.boxes; k++, B += 6) { double deep = INF; int ax = 0; double way = 1; for (int e = 0; e < 3; e++) { const double u = (l[e] - B[e] * .001) * k3[e] + r_, v = (B[3 + e] * .001 - l[e]) * k3[e] + r_; if (u < deep) { deep = u; ax = e; way = -1; } if (v < deep) { deep = v; ax = e; way = 1; } } if (deep <= 0 || (any && solid == s && deep <= o.t)) continue; any = true; solid = s; o = {deep, {}, &h, &p}; P.face(ax, way, o.n); } }); return any;
}
// a part's middle on the ground
static inline double apart(const Head& h, const Place& p, double x, double z) { return hyp2(h.a * squares::SIDE_M + p.q[0] * UNIT_M - x, h.c * squares::SIDE_M + p.q[2] * UNIT_M - z); }
// knocked down, with what hangs on it: what is on the post itself, and on its arm's end
static void down(Head& h, Place& p, bool on = true) {
  p.down = on; h.stir++; const Pose P = poseOf(h, p); double ends[2][2] = {{P.x, P.z}, {P.x, P.z}}; for (int pass = 0; pass < 2; pass++) for (int c = -1; c < 2; c++) for (int a = -1; a < 2; a++) if (Head* g = at(h.a + a, h.c + c)) for (int i = 0; i < g->n; i++) { Place& q = g->pl()[i]; if (gone(q) || !(partOf(q).flags & HANGS)) continue;
    /* (a sign's panel: by any post it stands before, not by its middle) */ if (partOf(q).flags & FACE) { if (pass) continue; const Pose A = poseOf(*g, q); const double w[3] = {P.x, A.y, P.z}; double l[3]; A.in(w, l); if (ab(l[0]) * A.sx < A.sx / 2 + .3 && ab(l[2]) * A.sz < .7) { q.down = on; g->stir++; } continue; }
    const bool arm = partOf(q).hi[2] >= 1000 && !(partOf(q).flags & SIGNAL); if (arm != !pass) continue; if (lo(apart(*g, q, ends[0][0], ends[0][1]), apart(*g, q, ends[1][0], ends[1][1])) > .7) continue; q.down = on; g->stir++; if (arm) { const Pose A = poseOf(*g, q); const double e[3] = {0, 0, partOf(q).hi[2] * .001}; double w[3]; A.out(e, w); ends[1][0] = w[0]; ends[1][1] = w[2]; } }
  MAP.parted++;
}
static void stand() { if (!MAP.lib) return; bool any = false; for (int k = 0; k < MAP.na * MAP.nc; k++) if (Head* h = (Head*)MAP.s[k].p) { bool some = false; for (int i = 0; i < h->n; i++) { some |= h->pl()[i].down != 0; h->pl()[i].down = 0; } h->stir += some; any |= some; } if (any) MAP.parted++; }
// upright boxes round (x, z) for who drives and walks: x, z, along x and z, half length and width, from and up to (8 numbers each)
static int walls(double x, double z, double r, double* o, int most) {
  int n = 0; near(x - r, z - r, x + r, z + r, [&](Head&, Place& p, const Part& q, const Pose& P) { if (!(q.flags & SOLID) || q.flags & FLOOR) return; const i16* B = store().lib->box() + q.box * 6; for (int k = 0; k < q.boxes && n < most; k++, B += 6) { const double m[3] = {(B[0] + B[3]) * .0005, 0, (B[2] + B[5]) * .0005}; double w[3]; P.out(m, w); const double hl = (B[5] - B[2]) * .0005 * P.sz, hw = (B[3] - B[0]) * .0005 * P.sx, rise = ab(P.r) * (B[5] - B[2]) * .0005; if (hyp2(w[0] - x, w[2] - z) > r + hyp2(hl, hw)) continue; const double b[8] = {w[0], w[2], P.s, P.c, hl, hw, w[1] + B[1] * .001 * P.sy - rise, w[1] + B[4] * .001 * P.sy + rise}; bool had = false; for (int i = 0; i < n && !had; i++) { had = true; for (int e = 0; e < 8; e++) had = had && o[i * 8 + e] == b[e]; } if (!had) { memcpy(o + n * 8, b, 64); n++; } } }); return n;
}
// posts round (x, z) for who walks: what breaks (x, y, z, how thick, how high)
static int posts(double x, double z, double r, double* o, int most) {
  int n = 0; near(x - r, z - r, x + r, z + r, [&](Head&, Place&, const Part& q, const Pose& P) { if (!(q.flags & BREAKS) || n >= most || hyp2(P.x - x, P.z - z) > r + 1) return; for (int i = 0; i < n; i++) if (o[i * 5] == P.x && o[i * 5 + 2] == P.z) return; const i16* B = store().lib->box() + q.box * 6; double* w = o + n++ * 5; w[0] = P.x; w[1] = P.y; w[2] = P.z; w[3] = hi(.12, hyp2(hi(ab((double)B[0]), ab((double)B[3])), 0) * .001 * P.sx); if (w[3] > .6) w[3] = .15; w[4] = B[4] * .001 * P.sy; }); return n;
}
// the trees over a box: x, z, height (m), age (y, m or o) and a number of its own (5 each) -> how many
static int trees(double x0, double z0, double x1, double z1, double* o, int most) {
  int n = 0; if (!has()) return 0; for (double c = fl(z0 / squares::SIDE_M); c * squares::SIDE_M < z1; c++) for (double a = fl(x0 / squares::SIDE_M); a * squares::SIDE_M < x1; a++) if (const Head* h = at((int)a, (int)c)) for (int i = 0; i < h->n; i++) { const Place& p = h->pl()[i]; if (gone(p) || !(partOf(p).flags & TREE)) continue; const double x = a * squares::SIDE_M + p.q[0] * UNIT_M, z = c * squares::SIDE_M + p.q[2] * UNIT_M; if (x < x0 || x >= x1 || z < z0 || z >= z1) continue; if (n < most) { double* w = o + n * 5; w[0] = x; w[1] = z; w[2] = p.q[5] * .001 * partOf(p).hi[1] * .001; w[3] = partOf(p).age; w[4] = hashOf(*h, p) >> 4; } n++; } return n;
}
// has a tree (its foot at y, its crown r wide each way and up to y + h) room here among what stands and passes over: decks, els and their tracks, canopies, piers?
// What it stands well over (a kerb, a low wall) is in nobody's way, nor what is over its top
static bool room(double x, double y, double z, double r, double h) {
  const double low = y + 2.5, high = y + h; bool any = false; double t = -INF; for (int k = 0; k < 9; k++) t = hi(t, squares::top(x + (k % 3 - 1) * r, z + (k / 3 - 1) * r));
  if (t > low) for (int k = 0; k < 13; k++) { const double a = k * .7853981633974483, e = !k ? 0 : k < 9 ? r : r * .5, b = k < 9 ? a : a * 2; if (squares::over(x + fcos(b) * e, z + fsin(b) * e, y + 2) < high) return false; }
  near(x - r, z - r, x + r, z + r, [&](Head&, Place&, const Part& q, const Pose& P) { if (any || !(q.flags & SOLID) || q.flags & TREE) return; const double w[3] = {x, 0, z}; double l[3]; P.in(w, l); const i16* B = store().lib->box() + q.box * 6;
    for (int k = 0; k < q.boxes && !any; k++, B += 6) { const double u = hi(0, hi(B[0] * .001 - l[0], l[0] - B[3] * .001)) * ab(P.sx), v = hi(0, hi(B[2] * .001 - l[2], l[2] - B[5] * .001)) * ab(P.sz), d2 = u * u + v * v, at = P.y + clampd(l[2], B[2] * .001, B[5] * .001) * P.r, y0 = at + B[1] * .001 * P.sy, y1 = at + B[4] * .001 * P.sy; any = (d2 < r * r && y1 > low && y0 < high) || (d2 < .25 && y1 > y + .3 && y0 < high); } });
  return !any;
}
// a signal's group and its junction, by the traffic data of the square it names; 0: not in
static const ways::Joint* signalOf(const Head& h, const Place& p, int& group) {
  if (!p.tag) return 0; const u32 t = p.tag - 1, sq_ = t >> 16, row = t & 0xffff; if (sq_ > 8) return 0; const ways::Head* w = ways::at(h.a + (int)(sq_ % 3) - 1, h.c + (int)(sq_ / 3) - 1); if (!w || (i32)row >= w->nh) return 0; const ways::Post* P = w->of<ways::Post>(w->post); int i = 0, j = w->np - 1; while (i < j) { const int m = (i + j + 1) >> 1; if (P[m].head <= row) i = m; else j = m - 1; } if (i >= w->np || row >= (u32)P[i].head + P[i].n || P[i].joint < 0) return 0; group = w->of<ways::Lamp>(w->lamp)[row].group; return &w->jt(P[i].joint);
}
}
