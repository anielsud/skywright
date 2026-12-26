// New York as it comes in (game/ARCHITECTURE.md "Streaming and drawing"): which of its tiles are wanted and in what order, the jobs that make them (kern/queue.h hands out the
// workers, kern/jobs.cpp does them), their answers taken in, and what is then drawn (kern/cityDraw.h), solid (kern/solids.h) and lettered (kern/signs.h). The page only
// fetches: a file's words, a layout chunk's bytes, a job's bytes carried to a worker and its answer's kept till they are asked for (src/realCity.js).
//   tall     buildings of 20 m and up, a group of 2 x 2 tiles a job: those near the start (or a place a flight may start from) as the World is built, the rest after it, nearest the
//            camera and in front of it first. Each mesh has room after its vertices for copies of its own far off, simpler: a job each, made after
//   low      the rest, a tile a job, within lowR of the camera (kern/town.h says which)
//   relief   cornices, shopfronts: a cell a time, near the camera (kern/town.h)
//   far      the whole city beyond (kern/horizon.h): only its words are asked for here
// ORDER    Low tiles and tall groups are taken in in the order they were asked for, whichever worker was done first: their facade programs get the page's numbers then, their boxes and
//          meshes their places, so two runs that ask the same end the same. A worker is free again as soon as its answer is there. An answer's arrays stay where the page has them till
//          the renderer has room for them (feed)
// CLOCK    One path. Under the test stepper the jobs are done here in place, one worker's worth, each seen a frame later, and a loop does so many things a step; in play the workers do
//          them and a loop stops when its share of the frame is used up. The same in place where there are no workers, or one has failed
// DAMAGE   A building's vertices are in its mesh, and copies of it in others (far off, its ground floor with the low tile, its relief): `more` has those, by the building's record, and what
//          has happened to it (hurt), so that one made later is damaged as it comes. A build's own are known by its tape (its answer's number among the solids) and the writer's name in it
#pragma once
#include "jobKinds.h"
#include "queue.h"
#include "cityDraw.h"
#include "signs.h"
#include "cityTables.h"
namespace game { namespace citystream {
using nyc::Tier; using nyc::CITY_TIER;
struct Ext { i32 key, buf, at, bytes; }; // (an array sent beside a job's bytes: of an answer the page has, or (key 0) here, at `at`)
#ifdef __wasm__
#define CITY_PAGE(T, n, P) IMPORT(n) T p_##n P;
#else
#define CITY_PAGE(T, n, P) extern "C" T p_##n P __attribute__((weak)); T p_##n P { return T(); }
#endif
// what is asked of the page, each by the city's number there
CITY_PAGE(int, cityWords, (int id, int a, int b, u16* to)) // (words a up to b of its file into to; b 0: none, only where the piece of the file that a is in ends)
CITY_PAGE(int, cityFit, (int id, int tile, u8* to)) // (a tile's part of the buildings fitted to the new streets: how many bytes; to: put there)
CITY_PAGE(int, cityJob, (int id, int key, int worker, int kind, const u8* b, u32 n, const Ext* x, int nx)) // (a job carried to a worker (-1: done now, in place: how it ended). key: the answer's name from now on)
CITY_PAGE(int, cityBuf, (int id, int key, int k, u32 at, u32 bytes, void* to)) // (bytes of an answer's kth buffer; to 0: how long it is)
CITY_PAGE(void, cityDrop, (int id, int key)) // (an answer done with)
CITY_PAGE(int, cityFacades, (int id, int from, double* to)) // (the facade programs there are, those past `from` put in to, 16 numbers each)
CITY_PAGE(void, cityFacadesIn, (int id, const double* rows, int n, i32* ids)) // (programs a job made: their numbers)
CITY_PAGE(int, citySite, (int id, double* to)) // (do buildings stand on the layout's surface; the marina's patch, 8 numbers: 2 there is one)
CITY_PAGE(void, cityGround, (int id, const double* boxes, int n, int first, u8* in)) // (is the layout's ground in over each box; the first so many are wanted next)
CITY_PAGE(void, cityChunk, (int id, int i)) // (the bytes of a chunk of the layout: csChunk)
CITY_PAGE(int, cityToday, (int id, double* to)) // (the streets as they are today: how far back a building stands, then ten numbers a piece; how many numbers)
CITY_PAGE(void, citySolids, (int id, int key, int tape, int tile, const i32* n, const i32* masks, const i32* tiles, i32* out)) // (n: the boxes' buffer, where in it, numbers, masks, tiles; out: each box's number)
CITY_PAGE(void, cityUnbox, (int id, int tile))
CITY_PAGE(void, cityFar, (int id, const i32* spans, int n, i16* to)) // (words of the far city's file)
CITY_PAGE(void, cityIdle, (int id)) // (the page's own builder let go of)
#undef CITY_PAGE
PAGE_ASK(int, cityWords, (int id, int a, int b, u16* to), (id, a, b, to))
PAGE_ASK(int, cityFit, (int id, int tile, u8* to), (id, tile, to))
PAGE_ASK(int, cityJob, (int id, int key, int worker, int kind, const u8* b, u32 n, const Ext* x, int nx), (id, key, worker, kind, b, n, x, nx))
PAGE_ASK(int, cityBuf, (int id, int key, int k, u32 at, u32 bytes, void* to), (id, key, k, at, bytes, to))
PAGE_ASK(void, cityDrop, (int id, int key), (id, key))
PAGE_ASK(int, cityFacades, (int id, int from, double* to), (id, from, to))
PAGE_ASK(void, cityFacadesIn, (int id, const double* rows, int n, i32* ids), (id, rows, n, ids))
PAGE_ASK(int, citySite, (int id, double* to), (id, to))
PAGE_ASK(void, cityGround, (int id, const double* boxes, int n, int first, u8* in), (id, boxes, n, first, in))
PAGE_ASK(void, cityChunk, (int id, int i), (id, i))
PAGE_ASK(int, cityToday, (int id, double* to), (id, to))
PAGE_ASK(void, citySolids, (int id, int key, int tape, int tile, const i32* n, const i32* masks, const i32* tiles, i32* out), (id, key, tape, tile, n, masks, tiles, out))
PAGE_ASK(void, cityUnbox, (int id, int tile), (id, tile))
PAGE_ASK(void, cityFar, (int id, const i32* spans, int n, i16* to), (id, spans, n, to))
PAGE_ASK(void, cityIdle, (int id), (id))

// ---- an answer: kern/cityOut.h's list, read where it lies; its arrays are the page's till they are asked for
enum { T_NUM, T_STR, T_YES, T_NO, T_NULL, T_NONE, T_ARR, T_NUMS, T_PAIRS, T_OBJ, T_OBJN, T_CID, T_TA };
static const u8 WIDTH[30] = {0, 5, 6, 6, 7, 4, 4, 15, 16, 4, 5, 6, 16, 0, 6, 11, 18, 8, 11, 3, 3, 9, 8, 2, 13, 0, 17, 3, 19, 8}, BYTES[8] = {1, 1, 2, 2, 4, 4, 4, 8}; // (how many each key list has, cityOut.h k_*; bytes of each type of array)
enum { J_M, J_A, J_CELLS, J_FW, J_RD, J_PK, J_TIDX, J_N, J_OPS, J_OCC, J_MASKS, J_TILES, J_STATS, J_FAC, J_DONE, J_NPADS, J_PADS };
enum { A_ALL, A_MAIN, A_I, A_CHUNKED, A_PARTS, A_MESHES, A_FARQ, A_FARV, A_CUTN, A_MAP, A_FOOT };
enum { M_N, M_NN, M_ROOM, M_A, M_CUT, M_RANK, M_X, M_LVN, M_FS, M_TOT, M_LV, M_FLV, M_BOX, M_GBOX, M_OCC, M_MAP, M_CIS, M_CELLS };
enum { C_CK, C_CI, C_BASE, C_N, C_NP, C_BOX, C_OCC, C_PARTS, C_FB, C_FN, C_FPARTS };
enum { L_CK, L_CX, L_CZ, L_N, L_NI, L_NP, L_A, L_I, L_CUT, L_BOX, L_OCC, L_RD, L_CUTN, L_PB, L_CB, L_FOOT };
enum { R_N, R_NP, R_A, R_IDX, R_RE, R_SPH, R_OCCL, R_AT, R_SIGNS, R_FE, R_N2, R_BOX, R_CUT };
struct Ref { i32 buf, at, type, n; u32 bytes() const { return (u32)n * BYTES[type]; } };
static const double* past(const double* a) {
  switch ((int)*a) { case T_NUM: case T_STR: case T_CID: return a + 2; case T_ARR: { int n = (int)a[1]; a += 2; while (n--) a = past(a); return a; } case T_NUMS: return a + 2 + (int)a[1]; case T_PAIRS: return a + 2 + (int)a[1] * 2;
    case T_OBJN: return a + 2 + WIDTH[(int)a[1]]; case T_OBJ: { int n = WIDTH[(int)a[1]]; a += 2; while (n--) a = past(a); return a; } case T_TA: return a + 4; default: return a + 1; }
}
static void fields(const double* a, const double** f) { int n = WIDTH[(int)a[1]]; a += 2; while (n--) { *f++ = a; a = past(a); } } // (where each of an object's values is)
static bool none(const double* a) { return (int)*a == T_NULL || (int)*a == T_NONE; }
static bool yes(const double* a) { return (int)*a == T_YES; }
static i32 whole(const double* a) { return (i32)a[1]; }
static int many(const double* a) { return (int)*a == T_ARR || (int)*a == T_NUMS ? (int)a[1] : 0; }
static Ref ref(const double* a) { if ((int)*a != T_TA) return {0, 0, 0, 0}; const i32 b = (i32)(a[2] / 65536); return {b, (i32)(a[2] - b * 65536.0), (i32)a[1], (i32)a[3]}; }
struct Answer { i32 key, refs, fac0; double *D, *more; i32 nMore; bool mapped; u8 map[256]; }; // (D: its list; more: the buffer of numbers beside it; map: a facade's number there to the one it has here)

struct Item { i32 what, id, buf, first, n, v; Answer* A; Ref r[8]; void* own; u32 bytes; }; // (one thing to hand to the drawing, in its turn)
enum { I_MESH, I_ROOF, I_PUT, I_FLAG, I_GONE };
struct Run { double w; i32 s, n, d, mass; }; // (a writer's vertices s .. s + n - 1 are its mesh's from d on)
struct Tape { i32 id; Row<Run> r; };
struct More { i32 dk, mass, s, n; };
struct Hurt { i32 dk, v; };
struct Late { double w; i32 s, n, v; };
enum { W_M = -1, W_BOX = -2, W_TANK = -3 }; // (a writer's name as a number; else its cell's key)
struct Pack { i32 refs, n; Answer* A; float* prm; Ref rings, pts, str, edges, I; i32* dk; }; // (what a tall group's far copies are made from; dk: each building's record, -1 none)
struct Far { i32 g, mass, nearN, base, room, lvN, near2, nr; bool wide, mapped; double gx, gz, cx, cz, key; Pack* P; Ref map; i32* recs; }; // (a tall mesh's far copies to be made: g: its number in town.h; base: where its group's own vertices end; near2: what its near list has down to 35 m)
struct Rel { bool used; double x, z; i32 row, fe, sign, n, feN; double re[4]; };
struct Rec { i32 o, tile, ord; double top; };
struct Group { i32 gi, gj, r0, n, hz; double key; };
struct Tile { i32 i, j, off, nTall, nLow, end, lowOff, ord, li, hz, tape, occ, tris; u8 all, low, queued, coming, boxed; double cx, cz, box[4]; Row<i32> mass, roof, rel, near; i32 lineN; double* line; }; // (all: 1 its low ones, 2 its tall ones, are all fitted to the new streets; coming: its answer is being taken in; near: the layout's chunks its street lines are in)
struct Worker { bool open; i32 fac; u8* have; };
enum { SENT, SEEN_NEXT, BACK };
struct Job { i32 n, kind, id, on, key, end, state; bool named; Answer* A; }; // (id: its tile or group; named: its facade programs have their numbers)
struct Line { double a[4], w; i32 k[4]; };
struct Strip { i32 i, j; u8 state; Row<Line> s; }; // (a chunk of the layout's street lines: 0 not asked for, 1 coming, 2 in)
enum Count { N_TALL, N_TRIS, N_FAR_QUADS, N_FAR_VERTS, N_FAR_IDX, N_CHUNKS, N_NEAR_VERTS, N_ROOM, N_KEPT, N_KEPT_I, N_VERTS, N_GROUP_TRIS, N_GROUP_NEAR, N_OVER, N_HASH, N_BUILT, N_BATCHES, N_REL_MADE, N_REL_TRIS, N_REL_VERTS, N_REL_FE, N_REL_1, N_REL_2, N_REL_3, N_BOXES, N_TANKS, N_WORKER, N_PAGE, N_ASKED, N_LINES, N_LINE_CHUNKS, N_FAR_MADE, N_TALL_MS, N_TALL_MOST, N_FAR_MS, N_FAR_MOST, N_REL_MS, COUNTS };
static constexpr double PQ_ = 16, FAR_D = 1000, FURN_FAR = 400, TALL_NOW = 2000, TALL_SITE = 300, TALL_VIEW = 4000, HERE_IDLE = 10000, LINES_PAD = 64, DECK_LOW = 5, SOON = 1e6;
static const int FNP_ = 24, NCELL_ = 64, NFAC_ = 256, HERE = queue::JobQueue::MOST, WAITING_ = 6 << 20, FAR_BATCH = 2000, FAR_NOW = 400, FAR_SEND = 4000000, REL_BATCH = 300, REL_VERTS = 60000, NEED = 2; // (HERE: the page's own builder, after the workers')
#define DRAW(x) ({ AtHome home_; c->x; }) /* (what is drawn outlasts the place: in the session's memory) */

// a job's bytes: arrays, each at a multiple of 16, after where each is (kern/jobs.cpp slots)
struct Bytes {
  struct S { const void* p; u32 b; i32 n; } s[10]; int ns = 0; u8* at = 0; u32 len = 0, o[10];
  template <class T> void add(const T* p, int n) { s[ns++] = {p, (u32)(n * (int)sizeof(T)), n}; }
  void make() { u32 e = (u32)(ns * 8 + 15) & ~15u; for (int k = 0; k < ns; k++) { o[k] = s[k].n ? e : 0; if (s[k].n) e = (e + s[k].b + 15) & ~15u; } len = e; at = (u8*)halloc(e); memset(at, 0, e); i32* h = (i32*)at; for (int k = 0; k < ns; k++) { h[k * 2] = (i32)o[k]; h[k * 2 + 1] = s[k].n; if (s[k].n && s[k].p) memcpy(at + o[k], s[k].p, s[k].b); } }
  void free() { hfree(at); at = 0; }
};

struct Stream {
  int id, tier, nt, nMast, nPad, nGroup, nStrip; City* c; Solids* so; Signs* sg; queue::JobQueue *Q, own; int gen, ownGen; const Tier* T; double x0, z0, tile, q, water, hole[2], now, end, cam[3], look[2], hereAt, viewAt, stripM, setS; bool turned, step, inline_, dead, begun, lined, over, lowCan, tallTurn, farTurn, farMoved, farNew, view, viewHeld, lean, asking;
  Tile* t; Group* G; Row<Rec> recs; double *mast, *pad; i32* dens; int nDens, nTall, hereKey, tapes, todo; Worker w[HERE + 1];
  Row<Job> jobs; Row<i32> queue, tallQ, tallAll; Row<Item> feedQ; int fed; Row<Tape> tape; Row<More> more; Row<Hurt> hurt; Row<Far*> farQ, farOut, all_; Row<Rel> rel; Row<double> padsOut; int unit[2]; i32 lod[2][4];
  Strip* strip; u8* ov; u32 col[8]; i32 nOv, nKept; u32* ovAt; double count[COUNTS], st[16], rs[25], cells[64], cutN[19], work[4]; Row<double> miss, passage, crown; Row<i32> cols, tallMass; Row<double> out;
  struct FarDone { Far* f; const double* a; Answer* A; }; Row<FarDone> farDone; struct RelJob { u8* b; Row<i32> j; } rj; struct RelDone { i32 i, job, at; const double* a; Answer* A; }; Row<RelDone> relDone; u8* rjb; // (rjb: the relief being put in: its descriptors)
  struct Arrival { bool on, here, chunked, first; i32 kind, id, st, left, tape, cut0, nearN; Answer* A; const double *f[17], *a[11], *at; double cx, cz; Pack* P; Row<Late> late; struct Cell { double ck; i32 row; }; Row<Cell> cell; Row<i32> mass; double* rd; i32 nRd; } arr;

  // ---- answers
  Answer* open(int key) {
    Answer* A = (Answer*)halloc(sizeof(Answer)); memset(A, 0, sizeof *A); A->key = key; A->refs = 1; int n = m_cityBuf(id, key, 0, 0, 0, 0); A->D = (double*)halloc((u32)n + 8); m_cityBuf(id, key, 0, 0, (u32)n, A->D);
    n = m_cityBuf(id, key, 1, 0, 0, 0); A->nMore = n / 8; A->more = (double*)halloc((u32)n + 8); m_cityBuf(id, key, 1, 0, (u32)n, A->more); return A;
  }
  void free(Answer* A) { if (!A || --A->refs) return; m_cityDrop(id, A->key); hfree(A->D); hfree(A->more); hfree(A); }
  void read(Answer* A, Ref r, void* to) { if (r.n) m_cityBuf(id, A->key, r.buf, (u32)r.at, r.bytes(), to); }
  template <class T_> T_* load(Answer* A, Ref r) { T_* p = anew<T_>((u32)r.n + 1); read(A, r, p); return p; } // (in the arena)
  // its facade programs known here by the page's numbers
  void name(Answer* A, const double* fac) { const int n = many(fac) / 16; A->fac0 = (i32)A->more[0]; for (int k = 0; k < 256; k++) A->map[k] = (u8)k; if (!n) return; i32* ids = anew<i32>((u32)n); m_cityFacadesIn(id, fac + 2, n, ids); for (int k = 0; k < n; k++) { const int was = NCELL_ + A->fac0 + k; if (ids[k] != was && was < 256) { A->map[was] = (u8)ids[k]; A->mapped = true; } } }

  // ---- handed to the drawing, in the order it was made, while there is room there (City::frame asks)
  bool waits(int g) const { const Mass& m = c->M.p[g]; return !m.data && !m.in; }
  void feed() { AtHome h; for (; fed < feedQ.n && c->waiting < (u32)WAITING_; fed++) give(feedQ.p[fed]); if (fed == feedQ.n) feedQ.n = fed = 0; else if (fed > 256) { memmove((void*)feedQ.p, feedQ.p + fed, (u32)(feedQ.n - fed) * sizeof(Item)); feedQ.n -= fed; fed = 0; } }
  void give(Item& i) {
    if (i.what == I_MESH) {
      Mass& m = c->M.p[i.id]; if (i.r[7].n) { m.rank = (u8*)halloc((u32)m.n); read(i.A, i.r[7], m.rank); } u8* p = c->room(i.id); const LayOf& L = LAY[m.lay];
      for (int k = 0; k < L.nb; k++) { read(i.A, i.r[k], p); if (k == 4 && i.A->mapped) for (int v = 0; v < m.n * 4; v += 4) p[v] = i.A->map[p[v]]; p += City::stride(m, k) * (u32)m.n; } read(i.A, i.r[6], p);
    } else if (i.what == I_ROOF) { Form& d = c->D.p[i.id]; const u32 n = (u32)d.nInst; d.given = 1; d.rec = (float*)halloc(n * (City::CELLS * 16 + 24)); d.ex = d.rec + n * City::CELLS * 4; read(i.A, i.r[0], d.rec); read(i.A, i.r[1], d.ex); if (i.own) for (u32 k = 0; k < n; k++) d.rec[k * 28 + 27] = ((u8*)i.own)[k]; }
    else if (i.what == I_PUT) { void* p = c->put(i.id, i.buf, i.first, i.bytes); if (i.own) memcpy(p, i.own, i.bytes); else read(i.A, i.r[0], p); }
    else if (i.what == I_FLAG) c->flag(i.id, i.first, i.n, i.v, true); over_(i);
  }
  void over_(Item& i) { if (i.A) free(i.A); hfree(i.own); i.A = 0; i.own = 0; i.what = I_GONE; }
  void put(int g, int buf, int first, u32 bytes, Answer* A, Ref r, void* own_) { Item i = {I_PUT, g, buf, first, 0, 0, A, {r}, own_, bytes}; if (A) A->refs++; if (waits(g)) feedQ.push(i); else { AtHome h; give(i); } }
  bool flagMass(int g, int s, int n, int v) { const bool w_ = waits(g), was = DRAW(flag(g, s, n, v, !w_)); if (w_) feedQ.push({I_FLAG, g, 0, s, n, v, 0, {}, 0, 0}); return was; }
  void massOff(int g) {
    for (int k = fed; k < feedQ.n; k++) { Item& i = feedQ.p[k]; if (i.what != I_GONE && i.what != I_ROOF && i.id == g) over_(i); } int m = 0; for (int k = 0; k < more.n; k++) if (more.p[k].mass != g) more.p[m++] = more.p[k]; more.n = m; DRAW(massOff(g));
  }
  void rowOff(int r) { for (int k = fed; k < feedQ.n; k++) { Item& i = feedQ.p[k]; if (i.what == I_ROOF && i.id == r) over_(i); } DRAW(rowOff(r)); }
  int mesh(Answer* A, int n, const double* bufs, Ref I, Ref rank, bool cut, const double* box, double x, double z) {
    float b[6]; for (int k = 0; k < 6; k++) b[k] = (float)box[k]; const int g = DRAW(mass(L_CITY, n, I.n, BYTES[I.type] == 4, cut, b, 1 / PQ_, x, z)); Item i = {I_MESH, g, 0, 0, 0, 0, A, {}, 0, 0}; const double* f[6]; fields(bufs, f); for (int k = 0; k < 6; k++) i.r[k] = ref(f[k]); i.r[6] = I; i.r[7] = rank; A->refs++; feedQ.push(i); return g;
  }
  int row(int kind, int g, int base, int cap, int np, bool rel_, const double* box) { return DRAW(row(kind, g, base, cap, np, rel_, box)); }
  void bounds(Answer* A, int r, const double* a) { const Ref o = ref(a); if (o.n) { const double* b = load<double>(A, o); DRAW(bounds(r, b, o.n / 6)); } }
  void parts(Answer* A, int r, const double* a, int w_) { if (none(a)) return; const double* f[3]; fields(a, f); const int n = whole(f[0]); if (!n) return; const u32* o = load<u32>(A, ref(f[1])); const float* b = load<float>(A, ref(f[2])); DRAW(parts(r, n, w_, o, b)); }
  static void inWorld(const double* b, double x, double z, double* o) { for (int k = 0; k < 6; k++) o[k] = b[k] / PQ_ + (k % 3 == 0 ? x : k % 3 == 2 ? z : 0); }

  // ---- damage. A blow is told of by the entry's own runs (a tape's writers) and by its record (its copies)
  int flagRuns(Tape& T_, double w_, int s, int n, int v) { bool first = false; for (int k = 0; k < T_.r.n; k++) { const Run& r = T_.r.p[k]; if (r.w != w_) continue; const int a = (int)hi(s, r.s), b = (int)lo((double)s + n, (double)r.s + r.n); if (b > a) first = flagMass(r.mass, r.d + a - r.s, b - a, v) || first; } return first; }
  Tape* tapeOf(int k) { for (int i = 0; i < tape.n; i++) if (tape.p[i].id == k) return tape.p + i; return 0; }
  void tapeOff(int k) { for (int i = 0; i < tape.n; i++) if (tape.p[i].id == k) { hfree(tape.p[i].r.p); tape.cut(i); return; } }
  int flag(int tp, double w_, int s, int n, int v) { if (arr.on && arr.tape == tp) { arr.late.push({w_, s, n, v}); return 0; } Tape* q_ = tapeOf(tp); return q_ ? flagRuns(*q_, w_, s, n, v) : 0; }
  int hurtOf(int dk) const { for (int k = 0; k < hurt.n; k++) if (hurt.p[k].dk == dk) return hurt.p[k].v; return 0; }
  int flagMore(int dk, int v) { int k = 0; while (k < hurt.n && hurt.p[k].dk != dk) k++; if (k == hurt.n) { if (v) hurt.push({dk, v}); } else if (v) hurt.p[k].v = v; else hurt.cut(k); int first = 0; for (k = 0; k < more.n; k++) if (more.p[k].dk == dk) first |= flagMass(more.p[k].mass, more.p[k].s, more.p[k].n, v); return first; }
  void copyOf(int dk, int g, int s, int n) { if (dk < 0 || !n) return; more.push({dk, g, s, n}); const int v = hurtOf(dk); if (v) flagMass(g, s, n, v); }

  // ---- roof furniture: the unit shapes its instances are of (a box; a tank, and after it a tank as it is drawn far off: neither stand nor platform)
  struct Shape {
    Vec<float> P, UV, E; Vec<double> N; Vec<u8> V; Vec<u16> I; const Tier& T; bool far;
    int vert(double x, double y, double z, double nx, double ny, double nz, double u, double v, int cell, int col, int mode, int world, double a, double b) { P.push((float)x); P.push((float)y); P.push((float)z); N.push(nx); N.push(ny); N.push(nz); UV.push((float)u); UV.push((float)v); V.push((u8)cell); V.push((u8)col); V.push((u8)mode); V.push((u8)world); E.push((float)a); E.push((float)b); return P.n / 3 - 1; }
    void tri(int a, int b, int c_) { I.push((u16)a); I.push((u16)b); I.push((u16)c_); }
    void quad(int o) { tri(o, o + 1, o + 2); tri(o, o + 2, o + 3); }
    // an upright quad a to b, y and what it is stretched by from each end
    void side(const double* a, const double* b, int cell, int col, int mode, double y0, double a0, double b0, double y1, double a1, double b1) { const double du = b[0] - a[0], dn = b[1] - a[1], L = hyp2(du, dn), nx = -dn / L, nz = du / L; quad(vert(a[0], y0, a[1], nx, 0, nz, 0, 0, cell, col, mode, 0, a0, b0)); vert(b[0], y0, b[1], nx, 0, nz, 1, 0, cell, col, mode, 0, a0, b0); vert(b[0], y1, b[1], nx, 0, nz, 1, 1, cell, col, mode, 0, a1, b1); vert(a[0], y1, a[1], nx, 0, nz, 0, 1, cell, col, mode, 0, a1, b1); }
    static void ring(double s, double (*o)[2]) { o[0][0] = -s; o[0][1] = s; o[1][0] = s; o[1][1] = s; o[2][0] = s; o[2][1] = -s; o[3][0] = -s; o[3][1] = -s; }
    void box() { double R[4][2]; ring(0.5, R); for (int k = 0; k < 4; k++) side(R[k], R[(k + 1) % 4], 255, 0, k % 2 ? 2 : 1, 0, 0, 0, 1, 0, 0); const int o = P.n / 3; for (const auto& r : R) vert(r[0], 1, r[1], 0, 1, 0, r[0] + 0.5, 0.5 - r[1], 254, 1, 3, 0, 0, 0); quad(o); }
    void lathe(const double (*r)[6], int cell, int col, int mode, double most) { const int seg = far && T.seg > 4 ? 4 : T.seg, m = seg + 1, o = P.n / 3; for (int j = 0; j < 2; j++) for (int k = 0; k <= seg; k++) { const double t = (double)k / seg * PI * 2, s = fsin(t), c_ = fcos(t); vert(s * r[j][0], r[j][1], c_ * r[j][0], s * r[j][3], r[j][4], c_ * r[j][3], (double)k / seg * most, r[j][2], cell, col, mode, 1, r[j][5], 1); } for (int k = 0; k < seg; k++) { const int a = o + k, b = a + m; tri(a, a + 1, b + 1); tri(a, b + 1, b); } }
    void tank() {
      double R[4][2]; if (!far) { ring(0.4, R); for (int k = 0; k < 4; k++) { const double *a = R[k], *b = R[(k + 1) % 4]; side(a, b, 40, 2, 0, 0, 0, 0, 0, 0, 1); if (T.both) side(b, a, 40, 2, 0, 0, 0, 0, 0, 0, 1); } if (T.platform) { ring(0.51, R); for (int k = 0; k < 4; k++) side(R[k], R[(k + 1) % 4], 16, 2, 4, 0, 0, 1, 0, 0.4, 1); } } // (40, 16, 12, 49: facades.js C.FRAME, METAL, WTANK, TRIM)
      const double ro = 0.54, rise = ro * 0.62, k = rise / ro, cn = 1 / hyp2(1, k), staves[2][6] = {{0.5, 0, 0, 1, 0, 0.4}, {0.5, 0.95, 1, 1, 0, 0.4}}, roof[2][6] = {{ro, 0.95, 0, k * cn, cn, 0.32}, {0, 0.95 + rise, hyp2(ro, rise) / 3, k * cn, cn, 0.4}}; lathe(staves, 12, 0, 5, 1); lathe(roof, 49, 1, 6, 2 * PI * ro / 3);
    }
  };
  int unitOf(int tank) {
    if (unit[tank] >= 0) return unit[tank]; AtHome h; areset(); Shape S = {{}, {}, {}, {}, {}, {}, *T, false}; i32* l = lod[tank]; if (!tank) S.box(); else S.tank(); l[0] = 0; l[1] = S.I.n; l[2] = 0; l[3] = S.I.n; if (tank) { S.far = true; S.tank(); l[2] = l[1]; l[3] = S.I.n - l[1]; }
    const int n = S.P.n / 3; float b[6]; for (int k = 0; k < 6; k++) b[k] = k < 3 ? 1e30f : -1e30f; for (int k = 0; k < n * 3; k++) { float &l = b[k % 3], &h_ = b[k % 3 + 3]; if (S.P[k] < l) l = S.P[k]; if (S.P[k] > h_) h_ = S.P[k]; } const int g = c->mass(L_UNIT, n, S.I.n, false, false, b, 1, 0, 0); u8* p = c->room(g);
    memcpy(p, S.P.p, (u32)n * 12); p += n * 12; i16* t_ = (i16*)p; for (int v = 0; v < n; v++, t_ += 4) { float N[3]; for (int k = 0; k < 3; k++) N[k] = (float)S.N[v * 3 + k]; const double l_ = hyp3(N[0], N[1], N[2]), d = l_ ? l_ : 1, x = N[0] / d, y = N[1] / d, z = N[2] / d; if (z < -0.99999) { t_[0] = 32767; t_[1] = t_[2] = t_[3] = 0; continue; } const double s = sq(2 + 2 * z); t_[0] = (i16)jround(-y / s * 32767); t_[1] = (i16)jround(x / s * 32767); t_[2] = 0; t_[3] = (i16)jround((1 + z) / s * 32767); } p += n * 8; // (src/gfx/quats.js)
    memcpy(p, S.UV.p, (u32)n * 8); p += n * 8; memcpy(p, S.V.p, (u32)n * 4); p += n * 4; memcpy(p, S.E.p, (u32)n * 8); p += n * 8; memset(p, 0, (u32)n * 4); p += n * 4; memcpy(p, S.I.p, (u32)S.I.n * 2); return unit[tank] = g;
  }
  // instances of one kind about (x, z), drawn: g: their tall group, -1 a low tile's or relief; L: what was done to them before they came
  int roof(Answer* A, const double* a, int tank, double x, double z, bool rel_, int g, const Row<Late>* L) {
    const double* f[5]; fields(a, f); const int n = whole(f[0]); if (!n) return -1; const int u = unitOf(tank); const i32* l = lod[tank]; const double *b = f[3] + 2, w_[6] = {b[0] + x, b[1], b[2] + z, b[3] + x, b[4], b[5] + z}, at[8] = {x, z, b[0], b[1], b[2], b[3], b[4], b[5]}; u8* dm = 0; bool carved = false;
    if (L) for (int k = 0; k < L->n; k++) { const Late& e = L->p[k]; if (e.w != (tank ? W_TANK : W_BOX)) continue; if (!dm) { dm = (u8*)halloc((u32)n); memset(dm, 0, (u32)n); } for (int i = e.s; i < e.s + e.n && i < n; i++) dm[i] = (u8)e.v; if (e.v) carved = true; }
    const int r = row(TK_FURN, u, l[0], l[1], -1, rel_, w_); { AtHome h; ctRoof(c, r, n, tank, carved, at); } bounds(A, r, f[4]); if (g >= 0 || l[2] != l[0]) { TwRow& R = c->near.R.p[r]; R.g = g; R.b = l[2] == l[0] ? 0 : l[2]; R.bn = l[2] == l[0] ? 0 : l[3]; c->near.look = 1; }
    Item i = {I_ROOF, r, 0, 0, 0, 0, A, {ref(f[1]), ref(f[2])}, dm, 0}; A->refs++; feedQ.push(i); if (g < 0) DRAW(near.vis(r, 1)); return r;
  }
  void furniture(Answer* A, const double* fw, int g, Row<i32>* L) { if (none(fw)) return; const double* f[4]; fields(fw, f); for (int k = 0; k < 2; k++) { const int r = roof(A, f[2 + k], k, f[0][1], f[1][1], false, g, &arr.late); if (r < 0) continue; count[N_BOXES + k] += c->D.p[r].nInst; if (L) L->push(r); } }

  // ---- relief: a cell's buildings kept by town.h, which says when it is made; what it is drawn as here
  int relCell(double x, double z, const double* box, const double* D, int n) { if (!T->nRel) return -1; const int i = DRAW(near.relAdd(x, z, box, D, n)); while (rel.n <= i) rel.push(Rel()); rel.p[i] = {true, x, z, -1, -1, -1, 0, 0, {0, 0, 0, 0}}; return i; }
  void relDrop(int i) {
    Rel& r = rel.p[i]; DRAW(near.relRows(i, -1, -1)); if (r.sign >= 0) { if (sg) { AtHome h; snDrop(sg, r.sign); } r.sign = -1; } if (r.fe >= 0) { rowOff(r.fe); r.fe = -1; count[N_REL_FE] -= r.feN; } if (r.row < 0) return;
    massOff(c->D.p[r.row].mass); count[N_REL_MADE]--; count[N_REL_TRIS] -= r.re[3] / 3; count[N_REL_VERTS] -= r.n; for (int k = 0; k < 3; k++) count[N_REL_1 + k] -= (r.re[k + 1] - r.re[k]) / 3; r.row = -1;
  }
  void relForget(int i) { if (i < 0 || !rel.p[i].used) return; relDrop(i); DRAW(near.relOut(i)); rel.p[i].used = false; }
  int relPut(int i, const double* D, int nD, const double* a, Answer* A) {
    relDrop(i); Rel& r = rel.p[i]; r.feN = 0; const double* f[13]; fields(a, f); const double* re = f[R_RE] + 2; const int n = whole(f[R_N]);
    if (sg) { AtHome h; const int nb = re[3] > re[1] && (int)*f[R_SIGNS] == T_NUMS ? many(f[R_SIGNS]) : 0; double* d = (double*)halloc((u32)(nD + nb) * 8 + 8); memcpy(d, D, (u32)nD * 8); if (nb) memcpy(d + nD, f[R_SIGNS] + 2, (u32)nb * 8); r.sign = snAsk(sg, r.x, r.z, d, nD, nb / 9, so); }
    if (!none(f[R_FE])) { r.fe = roof(A, f[R_FE], 0, r.x, r.z, true, -1, 0); if (r.fe >= 0) count[N_REL_FE] += r.feN = c->D.p[r.fe].nInst; }
    if (n && re[3]) {
      const double* b = f[R_BOX] + 2; double w_[6]; inWorld(b, r.x, r.z, w_); const int g = mesh(A, n, f[R_A], ref(f[R_IDX]), {0, 0, 0, 0}, yes(f[R_CUT]), b, r.x, r.z); r.row = row(TK_LOW, g, 0, (int)re[3], whole(f[R_NP]), true, w_); if (none(f[R_OCCL])) DRAW(bounds(r.row, b, 1)); else bounds(A, r.row, f[R_OCCL]); DRAW(near.vis(r.row, 1)); memcpy(r.re, re, 32); r.n = n;
      const double* e = f[R_AT] + 2; int at = 0, k = 0; for (int j = 0; j < many(f[R_AT]); j += 3) { for (; k < (int)e[j]; k++) at += Town::len(D + at); copyOf((int)D[at + RD_o], g, (int)e[j + 1], (int)e[j + 2]); }
      count[N_REL_MADE]++; count[N_REL_TRIS] += re[3] / 3; count[N_REL_VERTS] += n; for (k = 0; k < 3; k++) count[N_REL_1 + k] += (re[k + 1] - re[k]) / 3;
    }
    DRAW(near.relRows(i, r.row, r.fe)); return n + r.feN * 24;
  }

  // ---- what a build brought: a low tile's or a tall group's, a step at a time, the first asked for first. One with its street lines wanting is made again here first
  void hides(const double* list, bool tall_, int tl) {
    const int n = many(list); const double* a = list + 2; Hider* h = anew<Hider>((u32)n + 1); i32* on = anew<i32>((u32)n + 1); int m = 0;
    for (int k = 0; k < n; k++) {
      const double* f[16]; const bool own_ = a[1] == 8; fields(a, f); a = past(a); int r = -1; for (int e = 0; e < arr.cell.n; e++) if (arr.cell.p[e].ck == f[11][1]) r = arr.cell.p[e].row; Hider& H = h[m]; for (int e = 0; e < 10; e++) (&H.x)[e] = f[e][1]; memcpy(H.b, f[14] + 2, 56); H.dk = (int)*f[10] == T_CID ? (i32)f[10][1] : -1;
      Tile& t_ = t[own_ ? tileOf(f[15]) : tl]; H.ti = t_.i; H.tj = t_.j; if (tall_) H.ord = (u32)t_.occ++; if (r < 0) continue; if (!tall_) H.ord = (1u << 20) + (u32)m; on[m++] = r;
    }
    for (int k = 0; k < m; k++) { if (on[k] < 0) continue; Hider* L = anew<Hider>((u32)(m - k)); int e = 0; const int r = on[k]; for (int j = k; j < m; j++) if (on[j] == r) { L[e++] = h[j]; on[j] = -1; } DRAW(hides(r, L, e)); }
  }
  int tileOf(const double* s) const { const int k = (int)s[1] - 6; return (int)arr.f[J_TILES][2 + k]; } // (the names in an answer: six, then its tiles)
  void counted(const double* s) {
    const double* f[8]; fields(s, f); const double* a = f[0] + 2; for (int k = 0; k < many(f[0]) && k < 16; k++) st[k] = k == 6 ? hi(st[k], a[k]) : st[k] + a[k]; for (int k = 0; k < 25; k++) rs[k] += f[1][2 + k]; for (int k = 0; k < many(f[2]); k += 2) cells[(int)f[2][2 + k]] += f[2][3 + k];
    for (int k = 0; k < many(f[3]); k++) { const i32 v = (i32)f[3][2 + k]; int e = 0; while (e < cols.n && cols.p[e] != v) e++; if (e == cols.n) cols.push(v); } for (int k = 0; k < many(f[4]) && miss.n < 20; k++) miss.push(f[4][2 + k]); for (int k = 0; k < many(f[5]); k++) passage.push(f[5][2 + k]);
    if (arr.here) { for (int k = 0; k < many(f[6]); k++) crown.push(f[6][2 + k]); for (int k = 0; k < 4; k++) work[k] += f[7][2 + k]; }
  }
  void cutCount(const double* a) { if ((int)*a == T_OBJN) for (int k = 0; k < 19; k++) cutN[k] += a[2 + k]; }
  // its boxes into the solids, all at once: their numbers
  i32* solid(int tl) {
    const Ref o = ref(arr.f[J_OPS]); double h[2] = {0, 0}; if (o.n > 1) m_cityBuf(id, arr.A->key, o.buf, (u32)o.at, 16, h); const int nm = many(arr.f[J_MASKS]), ns = many(arr.f[J_TILES]); i32 *E = azero<i32>((u32)h[1] + 1), *I = anew<i32>((u32)(nm + ns) + 1), n[5] = {o.buf, o.at, o.n, nm, ns};
    for (int k = 0; k < nm; k++) I[k] = (i32)arr.f[J_MASKS][2 + k]; for (int k = 0; k < ns; k++) I[nm + k] = (i32)arr.f[J_TILES][2 + k]; if (h[1]) m_citySolids(id, arr.A->key, arr.tape, tl, n, I, I + nm, E); return E;
  }
  void begin(Job& j, Answer* A, bool here_) {
    Arrival& a = arr; a.on = true; a.here = here_; a.kind = j.kind; a.id = j.id; a.st = 0; a.A = A; a.tape = ++tapes; a.first = true; a.late.n = a.cell.n = a.mass.n = 0; a.P = 0; a.rd = 0; a.nRd = 0; fields(A->D, a.f); if (j.kind == ::JOB_LOW) { Tile& t_ = t[j.id]; t_.coming = 1; t_.low = 0; DRAW(near.T.p[t_.li].in = 1); }
  }
  // one step of it: the solids first, then its meshes. true: all of it is in
  bool stepIn() {
    Arrival& a = arr; areset(); const bool tall_ = a.kind == ::JOB_TALL;
    if (a.st++ == 0) {
      const i32* E = solid(tall_ ? -1 : a.id); counted(a.f[J_STATS]); if (a.here) { const double* d = a.f[J_DONE]; for (int k = 0; k < many(d) && k < nMast; k++) if (d[2 + k]) mast[k * 4 + 3] = 1; for (int k = 0; k < many(a.f[J_PADS]); k++) padsOut.push(a.f[J_PADS][2 + k]); }
      if (!tall_) return false; count[N_TALL] += a.f[J_N][1]; if (none(a.f[J_A])) return true; fields(a.f[J_A], a.a); a.at = a.a[A_MESHES] + 2; a.left = many(a.a[A_MESHES]); a.chunked = yes(a.a[A_CHUNKED]); const double* m[3]; fields(a.f[J_M], m); a.cx = m[0][1]; a.cz = m[1][1]; a.nearN = whole(m[2]); cutCount(a.a[A_CUTN]);
      const Ref R = ref(a.f[J_RD]); a.nRd = T->nRel ? R.n : 0; if (a.nRd) { a.rd = (double*)halloc((u32)a.nRd * 8); read(a.A, R, a.rd); }
      // (what its far copies are made of: its programs under the numbers they have here, its buildings by their records)
      const double* p[6]; fields(a.f[J_PK], p); Pack* P = a.P = (Pack*)halloc(sizeof(Pack)); P->refs = 1; P->A = a.A; a.A->refs++; P->n = whole(p[5]); const Ref pr = ref(p[0]), ti = ref(a.f[J_TIDX]); P->prm = (float*)halloc(pr.bytes() + 4); read(a.A, pr, P->prm); P->rings = ref(p[1]); P->pts = ref(p[2]); P->str = ref(p[3]); P->edges = ref(p[4]); P->I = ref(a.a[A_I]);
      if (a.A->mapped) { static const int AT[4] = {3, 4, 7, 10}; for (int o = 0; o < P->n * FNP_; o += FNP_) for (const int e : AT) { const float v = P->prm[o + e]; if (v >= 0 && v < 256 && v == (float)(int)v) P->prm[o + e] = a.A->map[(int)v]; } }
      P->dk = (i32*)halloc((u32)P->n * 4 + 4); const i32* I = load<i32>(a.A, ti); for (int k = 0; k < P->n; k++) P->dk[k] = I[k] >= 0 ? so->s.p[E[I[k]]].dk : -1; count[N_KEPT] += pr.bytes() + P->rings.bytes() + P->pts.bytes() + P->str.bytes() + P->edges.bytes() + ti.n * 8.0; count[N_KEPT_I] += P->I.bytes(); return !a.left;
    }
    if (tall_) { if (a.left) { a.left--; tallMesh(); a.at = past(a.at); if (a.left) return false; } } else lowIn();
    ends(); return true;
  }
  // a tall group's mesh: the group's own levels, its cells near and far, its room for copies
  void tallMesh() {
    Arrival& a = arr; const Group& g = G[a.id]; const double* m[18]; fields(a.at, m); const double gx = x0 + (g.gi + 0.5) * 2 * tile, gz = z0 + (g.gj + 0.5) * 2 * tile, *lv = m[M_LV] + 2; const int n = whole(m[M_N]), lvN = whole(m[M_LVN]), fS = whole(m[M_FS]), tot = whole(m[M_TOT]), nN = whole(m[M_NN]); if (a.first) a.cut0 = yes(m[M_CUT]);
    const int ms = mesh(a.A, n, m[M_A], ref(m[M_X]), ref(m[M_RANK]), a.cut0, m[M_BOX] + 2, a.cx, a.cz); a.mass.push(ms); const int r = row(TK_GROUP, ms, 0, lvN, -1, false, m[M_GBOX] + 2); if (yes(m[M_FLV])) c->D.p[r].far = 1; bounds(a.A, r, m[M_OCC]);
    const int tw = [&] { AtHome h; return ctGroup(c, gx, gz, (int)lv[0], (int)lv[1], (int)lv[2], r, fS, tot - fS); }(); tallAll.push(tw); if (g.hz >= 0 && c->far) { AtHome h; hzOf(c, tw, g.hz); }
    const double* e = m[M_CELLS] + 2; for (int k = many(m[M_CELLS]); k--; e = past(e)) {
      const double* f[11]; fields(e, f); const double ck = f[C_CK][1], *b = f[C_BOX] + 2; const int near_ = row(TK_CELL, ms, whole(f[C_BASE]), whole(f[C_N]), whole(f[C_NP]), false, b); parts(a.A, near_, f[C_PARTS], 4); bounds(a.A, near_, f[C_OCC]); int far_ = -1;
      if (e[1] == 18) { far_ = row(TK_FAR, ms, whole(f[C_FB]), whole(f[C_FN]), -1, false, b); c->D.p[far_].like = near_; parts(a.A, far_, f[C_FPARTS], 2); }
      bool foot = false; const double* ft = a.a[A_FOOT]; for (int q_ = 0; q_ < many(ft) && !foot; q_++) foot = ft[2 + q_] == ck; { AtHome h; twCell(&c->near, tw, near_, far_, foot ? ck : -1); } a.cell.push({ck, near_}); tallMass.push(near_);
      if (a.nRd) { Vec<double> D; for (int o = 0; o < a.nRd;) { const int l = Town::len(a.rd + o); if (a.rd[o + 1] == ck) memcpy(D.add(l), a.rd + o, (u32)l * 8); o += l; } if (D.n) { const int kx = (int)fl(ck / 65536), kz = (int)(ck - kx * 65536.0); relCell(x0 + (kx - 32768 + 0.5) * 500, z0 + (kz - 32768 + 0.5) * 500, b, D.p, D.n); } }
    }
    if (a.first) { furniture(a.A, a.f[J_FW], tw, 0); count[N_FAR_QUADS] += a.a[A_FARQ][1]; count[N_FAR_VERTS] += a.a[A_FARV][1]; a.first = false; } const int room = whole(m[M_ROOM]);
    count[N_FAR_IDX] += tot - fS; count[N_TRIS] += (fS - lvN) / 3; count[N_NEAR_VERTS] += nN; count[N_ROOM] += room; if (a.chunked) count[N_CHUNKS]++;
    // (the buildings of 35 m and up are copied: the tallest come first)
    Vec<i32> R; const double* in = m[M_CIS]; for (int k = 0; k < a.P->n && a.P->prm[k * FNP_] >= 35; k++) { bool ok = !a.chunked; for (int q_ = 0; q_ < many(in) && !ok; q_++) ok = in[2 + q_] == a.P->prm[k * FNP_ + 1]; if (ok) R.push(k); }
    if (R.n) { Far* F = (Far*)halloc(sizeof(Far)); *F = {tw, ms, nN, a.nearN, room, lvN, (i32)lv[2], R.n, BYTES[ref(m[M_X]).type] == 4, a.chunked, gx, gz, a.cx, a.cz, 0, a.P, ref(a.a[A_MAP]), (i32*)halloc((u32)R.n * 4)}; memcpy(F->recs, R.p, (u32)R.n * 4); a.P->refs++; farQ.push(F); }
  }
  void letGo(Pack* P) { if (!P || --P->refs) return; free(P->A); hfree(P->prm); hfree(P->dk); hfree(P); }
  void letGo(Far* F) { letGo(F->P); hfree(F->recs); hfree(F); }
  void lowIn() {
    Arrival& a = arr; Tile& t_ = t[a.id]; Tape T_ = {a.tape, {}}; t_.tape = a.tape; t_.tris = 0; const double* e = a.f[J_CELLS] + 2;
    for (int k = many(a.f[J_CELLS]); k--; e = past(e)) {
      const double* f[16]; fields(e, f); const int n = whole(f[L_N]), ni = whole(f[L_NI]); if (!n) continue; const double cx = f[L_CX][1], cz = f[L_CZ][1], ck = f[L_CK][1], *b = f[L_BOX] + 2; double w_[6]; inWorld(b, cx, cz, w_); cutCount(f[L_CUTN]);
      const double* ft = f[L_FOOT] + 2; const int nf = many(f[L_FOOT]); const int g = mesh(a.A, n, f[L_A], ref(f[L_I]), {0, 0, 0, 0}, yes(f[L_CUT]), b, cx, cz), r = row(TK_LOW, g, 0, ni, whole(f[L_NP]), false, w_); bounds(a.A, r, f[L_OCC]); DRAW(near.vis(r, 1)); T_.r.push({ck, 0, 0x7fffffff, 0, g}); t_.mass.push(g); a.cell.push({ck, r}); t_.tris += ni / 3;
      if (nf) { DRAW(near.footOf(r, ck, whole(f[L_PB]), whole(f[L_CB]))); for (int q_ = 0; q_ < nf; q_ += 6) copyOf((i32)ft[q_ + 2], g, (int)ft[q_ + 3], (int)ft[q_ + 4]); } const Ref rd = ref(f[L_RD]); if (rd.n && T->nRel) { const double* D = load<double>(a.A, rd); t_.rel.push(relCell(cx, cz, w_, D, rd.n)); }
    }
    tape.push(T_); furniture(a.A, a.f[J_FW], -1, &t_.roof); t_.low = 1; if (t_.hz >= 0 && c->far) { AtHome h; hzLow(c->far, t_.hz, 1); }
  }
  // all its meshes there: what hides, whose vertices are where, and what was done to them while it came
  void ends() {
    Arrival& a = arr; const bool tall_ = a.kind == ::JOB_TALL;
    if (tall_) { Tape T_ = {a.tape, {}}; if (a.chunked) { const double* e = a.a[A_PARTS] + 2; for (int k = many(a.a[A_PARTS]); k--; e = past(e)) T_.r.push({W_M, (i32)e[2], (i32)e[3], (i32)e[4], a.mass.p[(int)e[5]]}); } else if (a.mass.n) T_.r.push({W_M, 0, 0x7fffffff, 0, a.mass.p[0]}); tape.push(T_); farNew = true; }
    const Ref o = ref(a.f[J_OCC]); if (o.n > 1) hides(load<double>(a.A, o), tall_, a.id);
  }
  void finish() {
    Arrival& a = arr; const int tp = a.tape; a.on = false; for (int k = 0; k < a.late.n; k++) { const Late e = a.late.p[k]; if (Tape* T_ = tapeOf(tp)) flagRuns(*T_, e.w, e.s, e.n, e.v); } a.late.n = 0; letGo(a.P); a.P = 0; hfree(a.rd); a.rd = 0; free(a.A); a.A = 0; if (a.kind == ::JOB_LOW) t[a.id].coming = 0; else if (!a.here) count[N_WORKER]++;
  }
  // the answers there, in the order asked: units of them, or until ms are up (at least one step)
  void arrive(double till, int units) {
    for (;;) {
      if (!arr.on) {
        int k = 0; while (k < jobs.n && jobs.p[k].kind != ::JOB_LOW && jobs.p[k].kind != ::JOB_TALL) k++; if (k == jobs.n || jobs.p[k].state != BACK) return; Job j = jobs.p[k]; jobs.cut(k); if (j.kind == ::JOB_LOW) t[j.id].queued = 0;
        bool here_ = j.on == HERE; if (j.end == ::JOB_CANT) { m_cityDrop(id, j.key); count[N_PAGE]++; j.A = made(j.kind, j.id, true); here_ = true; } begin(j, j.A, here_);
      }
      const bool tall_ = arr.kind == ::JOB_TALL; if (stepIn()) finish(); if (tall_ && --units <= 0) return; if (p_clock() >= till) return;
    }
  }
  void drop(int k) {
    Tile& t_ = t[k]; if (arr.on && arr.kind == ::JOB_LOW && arr.id == k) { while (!stepIn()); finish(); } for (int e = jobs.n; e--;) if (jobs.p[e].kind == ::JOB_LOW && jobs.p[e].id == k) giveUp(e); if (!t_.low) { DRAW(near.T.p[t_.li].in = 0); return; }
    for (int e = 0; e < t_.mass.n; e++) massOff(t_.mass.p[e]); for (int e = 0; e < t_.rel.n; e++) relForget(t_.rel.p[e]); for (int e = 0; e < t_.roof.n; e++) rowOff(t_.roof.p[e]); t_.mass.n = t_.rel.n = t_.roof.n = 0; tapeOff(t_.tape); t_.low = 0; t_.tris = 0; DRAW(near.T.p[t_.li].in = 0); if (t_.hz >= 0 && c->far) { AtHome h; hzLow(c->far, t_.hz, 0); } m_cityUnbox(id, k);
  }

  // ---- far copies: a group's own, into the room after its vertices; its far list written over with one of them
  void farIn(const FarDone& d) {
    Far* F = d.f; const double* f[8]; fields(d.a, f); const int nL = whole(f[0]); const double* lv = f[4] + 2; const double* o[2]; fields(f[5], o); const int n = whole(o[0]), v0 = F->base; areset();
    if (n) { const double* b[6]; fields(o[1], b); for (int k = 0; k < 6; k++) { const Ref r = ref(b[k]); put(F->mass, k, F->nearN, r.bytes(), d.A, r, 0); } const double* e = f[6] + 2; for (int k = 0; k < many(f[6]); k += 3) copyOf(F->P->dk[(int)e[k]], F->mass, F->nearN + (int)e[k + 1], (int)e[k + 2]); count[N_VERTS] += n; }
    count[N_HASH] = (double)((u32)count[N_HASH] + (u32)f[2][1]); count[N_OVER] += f[7][1];
    if (nL <= F->lvN) {
      const Ref r = ref(f[3]); const bool wide = BYTES[r.type] == 4; u8* J = anew<u8>(r.bytes() + 8); read(d.A, r, J); const i32* mp = F->mapped ? load<i32>(F->P->A, F->map) : 0; u8* to = (u8*)halloc((u32)nL * (F->wide ? 4 : 2) + 8);
      for (int k = 0; k < nL; k++) { u32 v = wide ? ((u32*)J)[k] : ((u16*)J)[k]; if (mp) v = (int)v < v0 ? (u32)mp[v] : v - (u32)v0 + (u32)F->nearN; if (F->wide) ((u32*)to)[k] = v; else ((u16*)to)[k] = (u16)v; }
      if (nL) put(F->mass, City::INDEX, 0, (u32)nL * (F->wide ? 4 : 2), 0, {0, 0, 0, 0}, to); else hfree(to); { AtHome h; twLevels(&c->near, F->g, (int)lv[0], (int)lv[1], (int)lv[2]); } count[N_GROUP_TRIS] += nL / 3.0; count[N_GROUP_NEAR] += F->near2 / 3.0;
    }
    letGo(F); free(d.A);
  }
  void farDrain(double till, int units) { const double t0 = p_clock(); int k = 0; while (k < farDone.n && units-- > 0) { const FarDone d = farDone.p[k++]; farIn(d); if (p_clock() >= till) break; } if (k) { memmove((void*)farDone.p, farDone.p + k, (u32)(farDone.n - k) * sizeof(FarDone)); farDone.n -= k; spentFar(t0); } }
  void spentFar(double t0) { const double ms = p_clock() - t0; count[N_FAR_MS] += ms; count[N_FAR_MOST] = hi(count[N_FAR_MOST], ms); }
  void relDrain(double till, bool all) { int nv = 0, k = 0; while (k < relDone.n) { const RelDone d = relDone.p[k++]; if (DRAW(near.back(d.i, d.job, 1))) { areset(); const i32* h = (const i32*)rjb; const i32* J = (const i32*)(rjb + h[0]) + d.at * 7; nv += relPut(d.i, (const double*)(rjb + h[4]) + J[0], J[1], d.a, d.A); } free(d.A); if (!all && (nv > REL_VERTS || p_clock() >= till)) break; } if (k) { memmove((void*)relDone.p, relDone.p + k, (u32)(relDone.n - k) * sizeof(RelDone)); relDone.n -= k; } if (!relDone.n && rjb) { hfree(rjb); rjb = 0; } }

  // ---- the old streets a building still stands back from: only where a tile's aren't all fitted to the new ones. From the layout's chunks over the tile's box, each piece
  // once, the chunks in their index's order, then those the overlay keeps where there is no chunk (src/layout/setbacks.js chunkLines, linesIndex: the bakes')
  void boxOf(Tile& t_) {
    if (t_.boxed) return; t_.boxed = 1; const int n = t_.end - t_.off; u16* U = (u16*)halloc((u32)n * 2 + 8); m_cityWords(id, t_.off, t_.end, U); const i16* S = (const i16*)U; double a0 = INF, a1 = -INF, b0 = INF, b1 = -INF; int o = 0;
    for (int r = 0; r < t_.nTall + t_.nLow; r++) { const int w0 = U[o], m = w0 & 4095, nh = w0 >> 12; int p = o + 10, x = 0, z = 0; for (int k = 0; k < m; k++) { x += S[p++]; z += S[p++]; const double X = t_.cx + x / q, Z = t_.cz + z / q; a0 = lo(a0, X); a1 = hi(a1, X); b0 = lo(b0, Z); b1 = hi(b1, Z); } for (int h = 0; h < nh; h++) p += 2 * U[p] + 1; o = p; }
    hfree(U); if (a0 == INF) { a0 = a1 = t_.cx; b0 = b1 = t_.cz; } t_.box[0] = a0 - LINES_PAD; t_.box[1] = b0 - LINES_PAD; t_.box[2] = a1 + LINES_PAD; t_.box[3] = b1 + LINES_PAD;
    for (int k = 0; k < nStrip; k++) if (strip[k].i >= fl(t_.box[0] / stripM) && strip[k].i <= fl(t_.box[2] / stripM) && strip[k].j >= fl(t_.box[1] / stripM) && strip[k].j <= fl(t_.box[3] / stripM)) t_.near.push(k);
  }
  // are they all here? (those that aren't are asked for)
  bool linesIn(int k) { Tile& t_ = t[k]; if ((t_.all & 1) || !lined) return true; return stripsIn(t_); }
  bool stripsIn(Tile& t_) { boxOf(t_); bool ok = true; for (int k = 0; k < t_.near.n; k++) { Strip& s = strip[t_.near.p[k]]; if (!s.state) { s.state = 1; m_cityChunk(id, t_.near.p[k]); } ok = ok && s.state == 2; } return ok; }
  template <class T_> static T_ rd_(const u8* p, u32 at, int k) { T_ v; memcpy(&v, p + at + (u32)k * sizeof(T_), sizeof(T_)); return v; }
  // a chunk's file (src/layout/format.js encodeLayout; at: where its columns start; its runs, their points, their stations; its corner). None: nothing there
  void chunkIn(int k, const u8* b, int at, int runs, int sp, int stn, double X0, double Z0) {
    Strip& c_ = strip[k]; c_.state = 2; c_.s.n = 0; count[N_LINE_CHUNKS]++; if (!b || !runs) return; auto pad4 = [](u32 n) { return (n + 3) & ~3u; }; const u32 rk = (u32)at, rn = rk + (u32)runs * 8, r0 = rn + pad4((u32)runs * 2), rd = r0 + (u32)runs * 12, rh = rd + (u32)hi(0, sp - runs) * 4; (void)stn; int d = 0, e = 0, bx = 0, bz = 0, by = 0; areset(); Seen seen; seen.init(sp + 8);
    for (int i = 0; i < runs; i++) {
      const u8* K = b + rk + i * 8; const int n = rd_<u16>(b, rn, i), fl_ = K[1]; bx += rd_<i32>(b, r0, i * 3); bz += rd_<i32>(b, r0, i * 3 + 1); by += rd_<i32>(b, r0, i * 3 + 2); const bool deck = fl_ & 16, skip = (fl_ & 1) || K[0] == 4 || (!deck && (fl_ & 96)); const double hw = K[2] / 10.0, pave = K[3] / 10.0, w_ = hw + (pave ? pave : K[0] == 0 ? 1.5 : K[0] == 1 ? 1 : 0.6); int x = bx, z = bz, y = by;
      for (int s = 1; s < n; s++, d++) {
        const int x1 = x + rd_<i16>(b, rd, d * 2), z1 = z + rd_<i16>(b, rd, d * 2 + 1), m = (int)hi(1, __builtin_ceil(hyp2(x1 - x, z1 - z) / 100 / 24)); double h = y / 100.0; for (int q_ = 0; q_ < m; q_++) { y += rd_<i16>(b, rh, e++); h += y / 100.0; }
        const double A[4] = {X0 + x / 100.0, Z0 + z / 100.0, X0 + x1 / 100.0, Z0 + z1 / 100.0}; x = x1; z = z1; if (skip || (deck && h / (m + 1) - m_raw((A[0] + A[2]) / 2, (A[1] + A[3]) / 2) > DECK_LOW)) continue; Line L = {{A[0], A[1], A[2], A[3]}, w_, {}}; keyOf(L); if (seen.had(L.k)) continue; c_.s.push(L);
      }
    }
  }
  static void keyOf(Line& L) { i32 p[4]; for (int k = 0; k < 4; k++) p[k] = (i32)jround(L.a[k] * 100); const bool as = p[0] < p[2] || (p[0] == p[2] && p[1] <= p[3]); for (int k = 0; k < 4; k++) L.k[k] = p[as ? k : k ^ 2]; }
  struct Seen { i32* k; u8* on; u32 m; void init(int want) { m = 64; while (m < (u32)want * 2) m *= 2; k = anew<i32>(m * 4); on = azero<u8>(m); } bool had(const i32* p) { u32 h = 0x811c9dc5u; for (int q_ = 0; q_ < 4; q_++) h = (h ^ (u32)p[q_]) * 0x01000193u; h ^= h >> 15; h &= m - 1; while (on[h]) { if (!memcmp_(k + h * 4, p)) return true; h = (h + 1) & (m - 1); } on[h] = 1; memcpy(k + h * 4, p, 16); return false; } static bool memcmp_(const i32* a, const i32* b) { return a[0] != b[0] || a[1] != b[1] || a[2] != b[2] || a[3] != b[3]; } };
  // a tile's, ten numbers each (setback.js indexSegs): how many; -1: not in yet
  int linesOf(int k) {
    Tile& t_ = t[k]; if (t_.line) return t_.lineN; if (!stripsIn(t_)) return -1; areset(); int most = nKept + 1; for (int i = 0; i < t_.near.n; i++) most += strip[t_.near.p[i]].s.n; double* o = anew<double>((u32)most * 10); int n = 0; Seen seen; seen.init(most); const double S = setS;
    auto add = [&](const double* a, double r, double kind, const i32* key) { const double R = r + S, b[4] = {lo(a[0], a[2]) - R, hi(a[0], a[2]) + R, lo(a[1], a[3]) - R, hi(a[1], a[3]) + R}; if (b[1] < t_.box[0] || b[0] > t_.box[2] || b[3] < t_.box[1] || b[2] > t_.box[3] || (key && seen.had(key))) return; double* p = o + n++ * 10; memcpy(p, a, 32); p[4] = r; p[5] = kind; memcpy(p + 6, b, 32); };
    for (int i = 0; i < t_.near.n; i++) { const Row<Line>& L = strip[t_.near.p[i]].s; for (int e = 0; e < L.n; e++) add(L.p[e].a, L.p[e].w, 0, L.p[e].k); }
    int x = 0, z = 0; for (int i = 0; i < nKept; i++) { const u8* p = ov + col[7] + i * 19; const int a = x + rd_<i32>(p, 0, 0), b = z + rd_<i32>(p, 4, 0); x = a + rd_<i32>(p, 8, 0); z = b + rd_<i32>(p, 12, 0); const double A[4] = {a / 100.0, b / 100.0, x / 100.0, z / 100.0}; add(A, rd_<u16>(p, 16, 0) / 100.0, p[18], 0); }
    t_.line = (double*)halloc((u32)n * 80 + 8); memcpy(t_.line, o, (u32)n * 80); t_.lineN = n; count[N_LINES] += n; return n;
  }

  // ---- what the baked setbacks say of a tall building (src/setbackTapes.js), as its job takes it (kern/cityBuild.h tapeOf): ord: its place among them. false: it never got there
  void tapesAt() { // (where every 64th's answers start in each column)
    ovAt = (u32*)halloc((u32)((nOv + 63) / 64 * 6) * 4 + 8); u32 a[6]; memcpy(a, col + 1, 24); for (int i = 0; i < nOv; i++) { if (i % 64 == 0) memcpy(ovAt + i / 64 * 6, a, 24); const int m = rd_<u16>(ov, col[0], i); step1(m, a, 0); }
  }
  void step1(int m, u32* a, Vec<double>* o) const {
    const auto f = [&](u32 at) { return rd_<double>(ov, at, 0); }; const auto cm = [&](u32 at) { return rd_<i32>(ov, at, 0) / 100.0; }; u32 &g = a[0], &sb = a[1], &bs = a[2], &wl = a[3], &bx = a[4], &bp = a[5]; if (!m) { if (o) o->n = -1; return; }
    if (m & 2) { if (o) { o->push(1); o->push(rd_<i16>(ov, g, 0)); o->push(rd_<i16>(ov, g, 1)); } g += 4; } else if (o) o->push(0);
    if (m & 4) { const int k = ov[sb++]; if (k == 1) { if (o) o->push(2); } else if (k == 2) { const int n = ov[sb++]; if (o) { o->push(4); o->push(n); for (int e = 0; e < n * 5; e++) o->push(f(sb + (u32)e * 8)); } sb += (u32)n * 40; } else { const int n = rd_<u16>(ov, sb, 0); sb += 2; if (o) { o->push(3); o->push(n); int x = 0, z = 0; for (int e = 0; e < n; e++) { x += rd_<i32>(ov, sb, e * 2); z += rd_<i32>(ov, sb, e * 2 + 1); o->push(x / 100.0); o->push(z / 100.0); } } sb += (u32)n * 8; } } else if (o) o->push(1);
    if (m & 8) { if (o) { o->push(1); o->push(cm(bs)); } bs += 4; } else if (o) o->push(0); if (o) { o->push(1); o->push(m >> 4 & 1); o->push(m >> 5 & 1); if (m & 32) o->push(m >> 6 & 1); }
    if (m & 128) { const int n = ov[wl++]; if (o) o->push(n); for (int e = 0; e < n; e++) { const int l = rd_<u16>(ov, wl, 0); wl += 2; if (o) { o->push(l); for (int k = 0; k < l; k++) o->push(ov[wl + (u32)(k >> 3)] >> (k & 7) & 1); } wl += (u32)(l + 7) >> 3; } } else if (o) o->push(0);
    if (m & 256) { if (o) { o->push(1); for (u32 k = 0; k < 4; k++) o->push(cm(bx + k * 4)); } bx += 16; } else if (o) o->push(0);
    if (m & 512) { const int n = ov[bp++]; if (o) { o->push(1); o->push(n); } for (int e = 0; e < n; e++) { const int l = ov[bp++]; if (o) { o->push(l); for (int k = 0; k < l * 6; k++) o->push(f(bp + (u32)k * 8)); } bp += (u32)l * 48; } } else if (o) o->push(0);
  }
  int tapeIn(int ord, Vec<double>& o) { if (!nOv || ord < 0 || ord >= nOv) return -1; if (!ovAt) tapesAt(); u32 a[6]; memcpy(a, ovAt + ord / 64 * 6, 24); for (int i = ord / 64 * 64; i < ord; i++) step1(rd_<u16>(ov, col[0], i), a, 0); const int m = rd_<u16>(ov, col[0], ord); if (!m) return -1; const int at = o.n; step1(m, a, &o); return at; }

  // ---- the jobs
  int lanes() const { return inline_ ? 1 : Q->nW; }
  int going(int kind) const { int n = 0; for (int k = 0; k < jobs.n; k++) n += jobs.p[k].kind == kind && jobs.p[k].state != BACK; return n; }
  // a worker for one more of a kind (at most so many at once): the job's number, 0: not now
  int claim(int kind, int most, int& on) { const queue::Ask a = {kind, 1, most, 0, -1, 0}; if (inline_) { on = HERE; return own.ask(ownGen, a, now); } AtHome h; const int n = Q->ask(gen, a, now); on = n ? Q->worker(n) : -1; return n; }
  void release(int on, int n) { if (on == HERE) own.done(n); else { AtHome h; Q->done(n); } }
  void city(int on) { // (its first: the city itself, and the facade programs so far)
    Worker& W = w[on]; if (W.open) return; W.open = true; if (!W.have) W.have = (u8*)halloc((u32)nt + 8); memset(W.have, 0, (u32)nt); Vec<double> F; W.fac = programs(0, F); const double a[15] = {x0, z0, tile, q, water, hole[0], hole[1], T->minA, (double)T->relLv, (double)T->units, (double)T->hatch, T->tanks, (double)T->stair, (double)lean, 1}; Vec<i32> L; for (int k = 0; k < nt; k++) { const i32 e[5] = {t[k].i, t[k].j, t[k].off, t[k].nTall, t[k].nLow}; memcpy(L.add(5), e, 20); }
    Bytes b; b.add(nyc::HUE_AT, 39); b.add(nyc::HUE, 165); b.add(nyc::TURNS, 52); b.add(a, 15); b.add(L.p, L.n); b.add(dens, nDens * 3); b.add(mast, nMast * 4); b.add(pad, nPad * 2); b.add(F.p, F.n); b.make(); m_cityJob(id, 0, on == HERE ? -1 : on, ::JOB_CITY, b.at, b.len, 0, 0); b.free();
  }
  int programs(int from, Vec<double>& o) { const int n = m_cityFacades(id, 0, 0); if (n > from) m_cityFacades(id, from, o.add((n - from) * 16)); return n; }
  void records(int a0, int a1, int b0, int b1, u8* have, Vec<i32>& R, int& words, int& bytes) { // (those of the tiles in a square that a worker hasn't had, in the square's order)
    for (int i = a0; i <= a1; i++) for (int j = b0; j <= b1; j++) for (int k = 0; k < nt; k++) if (t[k].i == i && t[k].j == j && !have[k]) { have[k] = 1; const int n = t[k].end - t[k].off, f = m_cityFit(id, k, 0); const i32 e[5] = {k, words, n, bytes, f}; memcpy(R.add(5), e, 20); words += n; bytes += f; }
  }
  // a low tile's bytes, or a tall group's. today: with the streets as they are today
  void bytesOf(int kind, int k, int on, bool today, Bytes& b) {
    Worker& W = w[on]; const bool tall_ = kind == ::JOB_TALL; Vec<i32> R; Vec<double> F, recs_, tapes_; int words = 0, bytes = 0, segs = 0; const double* seg = 0; double D[11] = {}; i32 I[5] = {tall_ ? 0 : k, tall_ ? 0 : t[k].lowOff, 0, 0, 0}; const int s = m_citySite(id, D + 3); I[2] = s >> 1 & 1; I[3] = s & 1; W.fac = programs(W.fac, F);
    if (today) { const int n = m_cityToday(id, 0); double* p = anew<double>((u32)n + 1); m_cityToday(id, p); D[0] = p[0]; seg = p + 1; segs = (n - 1) / 10; I[4] = 1; } else if (!tall_ && !(t[k].all & 1)) { segs = linesOf(k); seg = t[k].line; D[0] = setS; I[4] = 1; }
    if (tall_) {
      const Group& g = G[k]; bool fitted = true; for (int r = 0; r < g.n; r++) fitted = fitted && (t[recs.p[g.r0 + r].tile].all & 2); const int by = fitted ? 0 : 1; records(g.gi * 2 - by, g.gi * 2 + 1 + by, g.gj * 2 - by, g.gj * 2 + 1 + by, W.have, R, words, bytes); D[1] = x0 + (g.gi + 0.5) * 2 * tile; D[2] = z0 + (g.gj + 0.5) * 2 * tile;
      for (int r = 0; r < g.n; r++) { const Rec& e = recs.p[g.r0 + r]; const double v[5] = {(double)e.o, (double)e.tile, (double)e.ord, t[e.tile].all & 2 ? -1.0 : (double)tapeIn(e.ord, tapes_), e.top}; memcpy(recs_.add(5), v, 40); }
    } else if (I[4]) { Tile& t_ = t[k]; boxOf(t_); records((int)fl((t_.box[0] - x0) / tile), (int)fl((t_.box[2] - x0) / tile), (int)fl((t_.box[1] - z0) / tile), (int)fl((t_.box[3] - z0) / tile), W.have, R, words, bytes); } else records(t[k].i, t[k].i, t[k].j, t[k].j, W.have, R, words, bytes);
    b.add(I, 5); b.add(D, 11); b.add(R.p, R.n); b.add((const u16*)0, words); b.add((const u8*)0, bytes); b.add(F.p, F.n); b.add(seg, segs * 10); b.add(recs_.p, recs_.n); b.add(tapes_.p, tapes_.n); b.make(); for (int e = 0; e < R.n; e += 5) { const Tile& u = t[R[e]]; m_cityWords(id, u.off, u.end, (u16*)(b.at + b.o[3]) + R[e + 1]); if (R[e + 4]) m_cityFit(id, R[e], b.at + b.o[4] + R[e + 3]); }
  }
  void sent(int kind, int k, int on, int n, Bytes& b, const Ext* x, int nx) { Job j = {n, kind, k, on, on == HERE ? --hereKey : n, 0, SENT, false, 0}; jobs.push(j); if (on == HERE) hereAt = now; const int end_ = m_cityJob(id, j.key, on == HERE ? -1 : on, kind, b.at, b.len, x, nx); b.free(); if (on == HERE) { Job& e = jobs.p[jobs.n - 1]; e.end = end_; e.state = SEEN_NEXT; } }
  bool build(int kind, int k, int most) { int on; const int n = claim(kind, most, on); if (!n) return false; areset(); city(on); Bytes b; bytesOf(kind, k, on, !lined && (kind == ::JOB_LOW ? !(t[k].all & 1) : !nOv), b); if (kind == ::JOB_LOW) t[k].queued = 1; sent(kind, k, on, n, b, 0, 0); return true; }
  // one made here and now: its answer (today: again, with today's streets: a tape it couldn't follow)
  Answer* made(int kind, int k, bool today) {
    areset(); hereAt = now; city(HERE); Bytes b; bytesOf(kind, k, HERE, today || (!lined && (kind == ::JOB_LOW ? !(t[k].all & 1) : !nOv)), b); const int key = --hereKey, e = m_cityJob(id, key, -1, kind, b.at, b.len, 0, 0); b.free(); if (e == ::JOB_CANT && !today) { m_cityDrop(id, key); count[N_PAGE]++; return made(kind, k, true); } Answer* A = open(key); areset(); name(A, fac_(A)); return A;
  }
  static const double* fac_(Answer* A) { const double* f[17]; fields(A->D, f); return f[J_FAC]; }
  void now_(int kind, int k) { Job j = {0, kind, k, HERE, 0, 0, BACK, true, 0}; Answer* A = made(kind, k, false); begin(j, A, true); while (!stepIn()); finish(); }
  // an answer: its worker is free; its facade programs get their numbers once those of all asked for before it have
  void seen(int k) { Job& j = jobs.p[k]; j.state = BACK; release(j.on, j.n); count[N_ASKED]++; if (j.kind == ::JOB_LOW) tallTurn = farTurn = true; else if (j.kind == ::JOB_TALL) { tallTurn = false; farTurn = true; } names(); }
  void names() { for (int k = 0; k < jobs.n; k++) { Job& j = jobs.p[k]; if (j.kind != ::JOB_LOW && j.kind != ::JOB_TALL) continue; if (j.state != BACK) return; if (j.named) continue; j.named = true; if (j.end != ::JOB_DONE) continue; areset(); j.A = open(j.key); name(j.A, fac_(j.A)); } }
  void back(int n, int e, double t_) { // (from a worker)
    now = t_; int k = 0; while (k < jobs.n && (jobs.p[k].on == HERE || jobs.p[k].n != n)) k++; if (k == jobs.n) { m_cityDrop(id, n); return; } jobs.p[k].end = e; if (e == ::JOB_BAD) { stop(true); return; } seen(k); if (!inline_ && !going(::JOB_TALL) && tallQ.n && tallMine() && !yields(::JOB_TALL)) tallNext(); // (the next tall group's sent at once, not a frame later)
  }
  void giveUp(int k) {
    const Job j = jobs.p[k]; jobs.cut(k); if (j.state != BACK) release(j.on, j.n); if (j.A) free(j.A); else if (j.state != SENT) m_cityDrop(id, j.key);
    if (j.kind == ::JOB_LOW) t[j.id].queued = 0; else if (j.kind == ::JOB_TALL) { tallQ.push(0); memmove(tallQ.p + 1, tallQ.p, (u32)(tallQ.n - 1) * 4); tallQ.p[0] = j.id; } else if (j.kind == ::JOB_FAR) { Row<Far*> L; for (int e = 0; e < farOut.n; e++) L.push(farOut.p[e]); for (int e = 0; e < farQ.n; e++) L.push(farQ.p[e]); hfree(farQ.p); farQ = L; farOut.n = 0; } else if (j.kind == ::JOB_RELIEF) { for (int e = 0; e < rj.j.n; e += 2) DRAW(near.back(rj.j.p[e], rj.j.p[e + 1], 0)); rj.j.n = 0; hfree(rj.b); rj.b = 0; }
  }
  // the workers no longer asked (dead: ever), what they hadn't answered to be asked for again
  void stop(bool dead_) { for (int k = jobs.n; k--;) if (jobs.p[k].state != BACK) giveUp(k); for (int k = 0; k < HERE; k++) w[k].open = false; if (gen) { AtHome h; Q->end(gen); gen = 0; } if (dead_) dead = true; begun = false; }
  void mode() { const bool in = step || dead || !Q || !lined; if (begun && in == inline_) return; if (begun) stop(false); inline_ = in; begun = true; if (!in) { AtHome h; gen = Q->begin(); } else if (!ownGen) { own.open(1); ownGen = own.begin(); } }

  // ---- what is asked for next
  bool yields(int kind) const { return !inline_ && Q->nW == 1 && kind != ::JOB_FAR && farTurn && !going(::JOB_FAR) && farQ.n && farQ.p[0]->key < SOON; } // (one worker for all: the far copies drawn now have their turn)
  bool tallMine() const { return tallTurn || !lowCan || lanes() > 1; }
  // how soon a tall group is wanted: how far it is, times 1 in front of the camera (60 degrees about), 1.6 to its sides, 3 behind it
  double rank(double x, double z) const { const double dx = x - cam[0], dz = z - cam[2]; double d = hyp2(dx, dz); if (!asking) return 0; if (!d) d = 1; const double k = turned ? (dx * look[0] + dz * look[1]) / d : 1; return d * (k > 0.5 ? 1 : k > -0.2 ? 1.6 : 3); }
  double rankOf(int g) const { return rank(x0 + (G[g].gi + 0.5) * 2 * tile, z0 + (G[g].gj + 0.5) * 2 * tile); }
  int nearest(bool grounded) {
    int b = -1; double r = INF; u8* in = 0; if (grounded) { double* B = anew<double>((u32)tallQ.n * 4 + 1); in = azero<u8>((u32)tallQ.n + 1); for (int k = 0; k < tallQ.n; k++) { const Group& g = G[tallQ.p[k]]; double* o = B + k * 4; o[0] = x0 + g.gi * 2 * tile - 40; o[1] = z0 + g.gj * 2 * tile - 40; o[2] = o[0] + 2 * tile + 80; o[3] = o[1] + 2 * tile + 80; } m_cityGround(id, B, tallQ.n, 0, in); }
    for (int k = 0; k < tallQ.n; k++) { if (in && !in[k]) continue; const double d = rankOf(tallQ.p[k]); if (d < r) { r = d; b = k; } } return b;
  }
  bool tallNext() { areset(); const int k = nearest(!nOv); if (k < 0) return false; const int g = tallQ.p[k]; if (!build(::JOB_TALL, g, 1)) return false; tallQ.cut(k); return true; } // (with the baked setbacks a group stands on its tapes' ground: no chunk of the layout to wait for)
  // are there any still to come in view? The layout's far meshes wait for them (src/layout/runtime.js yieldFar)
  bool inView(double t_) { if (inline_ || !tallQ.n) return viewHeld = false; if (t_ - viewAt >= 200) { viewAt = t_; view = false; for (int k = 0; k < tallQ.n && !view; k++) view = rankOf(tallQ.p[k]) < TALL_VIEW; } return viewHeld = view; }
  void lowNext() {
    int m = 0; for (int k = 0; k < queue.n; k++) { const Tile& t_ = t[queue.p[k]]; if (!t_.low && !t_.coming) queue.p[m++] = queue.p[k]; } queue.n = m; lowCan = false; if (!m) return; areset(); double* B = anew<double>((u32)m * 4); u8* in = azero<u8>((u32)m); int n = 0; i32* of = anew<i32>((u32)m); const double h = tile / 2 + 40;
    for (int k = 0; k < m; k++) { const Tile& t_ = t[queue.p[k]]; if (t_.queued) { lowCan = true; continue; } double* o = B + n * 4; o[0] = t_.cx - h; o[1] = t_.cz - h; o[2] = t_.cx + h; o[3] = t_.cz + h; of[n++] = queue.p[k]; } if (n) m_cityGround(id, B, n, NEED, in); i32* go = anew<i32>((u32)n + 1); int ng = 0; const int most = (int)hi(1, lanes() - 2); int room = most - going(::JOB_LOW);
    for (int k = 0; k < n && (!lowCan || ng < room); k++) if (in[k] && linesIn(of[k])) { lowCan = true; go[ng++] = of[k]; } if (lanes() == 1 && (going(::JOB_TALL) || (tallQ.n && tallTurn))) return; if (yields(::JOB_LOW)) return; i32 L[8]; if (ng > 8) ng = 8; memcpy(L, go, (u32)ng * 4); for (int k = 0; k < ng && k < room; k++) if (!build(::JOB_LOW, L[k], most)) break; // (in the workers but two, one of them at least: one is the layout's, one a tall group's)
  }
  void farPlan() { for (int k = 0; k < farQ.n; k++) { Far& F = *farQ.p[k]; const double d = hyp2(F.gx - cam[0], F.gz - cam[2]) - tile * 2 * 0.7, l = T->levelD[2]; F.key = d <= l ? SOON + l - d : d; } areset(); msort(farQ.p, farQ.n, [](Far* a, Far* b) { return a->key < b->key; }); farMoved = farNew = false; } // (those that would be drawn now first, nearest first; then those nearest where they would be)
  bool farSend(int most, bool soon) {
    int on; const int n = claim(::JOB_FAR, 1, on); if (!n) return false; areset(); city(on); farTurn = false; Worker& W = w[on]; Vec<double> P, base, C; W.fac = programs(W.fac, P); Vec<i32> g, j, R; Vec<Ext> X; int m = 0; double bytes = 0;
    while (farQ.n && m < most) {
      Far* F = farQ.p[0]; Pack& K = *F->P; if (soon && !(F->key < SOON)) break; const double b = K.n * FNP_ * 4.0 + K.rings.bytes() + K.pts.bytes() + K.str.bytes() + K.edges.bytes() + K.n * 8.0 + K.I.bytes(); if (j.n && bytes + b > FAR_SEND) break; bytes += b; farQ.cut(0); farOut.push(F);
      const i32 G_[3] = {farOut.n, 1, BYTES[K.I.type]}, J_[6] = {farOut.n - 1, -1, F->room, 0, R.n, F->nr}; memcpy(g.add(3), G_, 12); base.push(F->base); memcpy(j.add(6), J_, 24); C.push(F->cx); C.push(F->cz); memcpy(R.add(F->nr), F->recs, (u32)F->nr * 4); m += F->nr; X.push({0, 0, (i32)(uptr)K.prm, K.n * FNP_ * 4}); const Ref r[5] = {K.rings, K.pts, K.str, K.edges, K.I}; for (const Ref& e : r) X.push({K.A->key, e.buf, e.at, (i32)e.bytes()});
    }
    if (!j.n) { release(on, n); return false; } Bytes b; b.add(g.p, g.n); b.add(base.p, base.n); b.add(j.p, j.n); b.add(C.p, C.n); b.add(R.p, R.n); b.add(P.p, P.n); b.make(); count[N_BUILT] += m; count[N_BATCHES]++; sent(::JOB_FAR, 0, on, n, b, X.p, X.n); return true;
  }
  // far copies and relief back: each thing in them to be put in
  void others() {
    for (int k = 0; k < jobs.n; k++) {
      const Job j = jobs.p[k]; if (j.state != BACK || (j.kind != ::JOB_FAR && j.kind != ::JOB_RELIEF)) continue; if (j.kind == ::JOB_RELIEF && relDone.n) continue; jobs.cut(k--); Answer* A = open(j.key); for (int e = 0; e < 25 && e < A->nMore; e++) rs[e] += A->more[e]; const double* a = A->D + 2; const int n = many(A->D);
      if (j.kind == ::JOB_FAR) { for (int e = 0; e < n; e++, a = past(a)) { A->refs++; farDone.push({farOut.p[e], a, A}); } farOut.n = 0; } else { rjb = rj.b; rj.b = 0; for (int e = 0; e < n; e++, a = past(a)) { A->refs++; relDone.push({rj.j.p[e * 2], rj.j.p[e * 2 + 1], e, a, A}); } rj.j.n = 0; } free(A);
    }
  }
  void relSend() {
    Town& W = c->near; if (W.q.n <= W.head || rj.b || rjb) return; int on; const int n = claim(::JOB_RELIEF, 1, on); if (!n) return; areset(); city(on); const int m = DRAW(near.take(REL_BATCH, c->hurt.p, c->hurt.n)); if (!m) { release(on, n); return; } Vec<i32> J; Vec<double> C; int d = 0, l = 0;
    for (int k = 0; k < m; k++) { const i32* e = W.job.p + k * 5; const i32 v[7] = {d, e[3], l, e[2], e[4], sg ? 1 : 0, T->nRel}; memcpy(J.add(7), v, 28); d += e[3]; l += e[2]; C.push(W.L.p[e[0]].x); C.push(W.L.p[e[0]].z); rj.j.push(e[0]); rj.j.push(e[1]); }
    Bytes b; b.add(J.p, J.n); b.add(C.p, C.n); b.add((const double*)W.W, d); b.add((const u8*)W.lvs, l); b.make(); rj.b = (u8*)halloc(b.len); memcpy(rj.b, b.at, b.len); sent(::JOB_RELIEF, 0, on, n, b, 0, 0);
  }
  void horizon(double till) { const double t0 = p_clock(); for (;;) { const int n = DRAW(farStep(cam[0], cam[2])); if (n) { m_cityFar(id, c->far->span.p, c->far->span.n, c->far->W); DRAW(farMake()); count[N_FAR_MADE]++; } if (!n || p_clock() - t0 > (till - t0) * 0.5) return; } }

  // ---- a frame. a: the camera, where it looks on the ground (0, 0: nobody knows), the time, how long this may take (ms), under the test stepper, the far city shown
  int frame(const double* a) {
    memcpy(cam, a, 24); look[0] = a[3]; look[1] = a[4]; turned = a[3] || a[4]; asking = true; now = a[5]; end = p_clock() + a[6]; step = a[7] != 0; const auto till = [&] { return step ? INF : hi(p_clock() + 0.5, end); }; const auto some_ = [&](double most) { return step ? INF : lo(p_clock() + most, till()); };
    if (w[HERE].open && !going(::JOB_TALL) && now - hereAt > HERE_IDLE) { w[HERE].open = false; m_cityIdle(id); } mode(); for (int k = 0; k < jobs.n; k++) if (jobs.p[k].state == SEEN_NEXT) seen(k);
    if (DRAW(step(cam[0], cam[1], cam[2], FAR_D, 1)) & 2) { farMoved = true; Row<i32> O = {}, W = {}; for (int k = 0; k < c->near.outs.n; k++) O.push(c->near.outs.p[k]); for (int k = 0; k < c->near.wants.n; k++) W.push(c->near.wants.p[k]); for (int k = 0; k < O.n; k++) drop(byLow(O.p[k])); queue.n = 0; for (int k = 0; k < W.n; k++) queue.push(byLow(W.p[k])); hfree(O.p); hfree(W.p); }
    if (T->nRel) { const double t0 = p_clock(); Row<i32> O = {}; for (int k = 0; k < c->near.drops.n; k++) O.push(c->near.drops.p[k]); for (int k = 0; k < O.n; k++) if (rel.p[O.p[k]].used) relDrop(O.p[k]); hfree(O.p); others(); if (relDone.n) relDrain(some_(2), step); relSend(); count[N_REL_MS] += p_clock() - t0; } if (c->far && a[8]) horizon(some_(1.5));
    if (tallQ.n && !going(::JOB_TALL) && tallMine() && !yields(::JOB_TALL)) tallNext(); { const double t0 = p_clock(); arrive(till(), step ? 8 : 0x7fffffff); const double ms = p_clock() - t0; count[N_TALL_MS] += ms; count[N_TALL_MOST] = hi(count[N_TALL_MOST], ms); }
    lowNext(); others(); if (!queue.n || !inline_) { farDrain(till(), step ? 4 : 0x7fffffff); if (farMoved || farNew) farPlan(); const bool busy = going(::JOB_TALL) || tallQ.n || queue.n; if (farQ.n && !going(::JOB_FAR) && (inline_ ? !going(::JOB_TALL) && !tallQ.n : !busy || farQ.p[0]->key < SOON)) farSend(busy ? FAR_NOW : FAR_BATCH, busy && !inline_); }
    return (busy_() ? 1 : 0) | (ready() ? 2 : 0) | (queue.n ? 0 : 4) | (padsOut.n ? 8 : 0);
  }
  bool busy_() const { return tallQ.n || jobs.n || arr.on || queue.n || farQ.n || farDone.n; }
  bool ready() const { return !(arr.on && arr.kind == ::JOB_LOW) && !queue.n; }
  int byLow(int li) const { return lowOf[li]; }
  i32* lowOf;
  // every tall group asked for made now, here; every far copy (tools, tests)
  void flush() { for (int k = jobs.n; k--;) if (jobs.p[k].state != BACK) giveUp(k); arrive(INF, 0x7fffffff); while (arr.on || pending()) arrive(INF, 0x7fffffff); while (tallQ.n) { areset(); const int k = nearest(false), g = tallQ.p[k]; tallQ.cut(k); now_(::JOB_TALL, g); } }
  bool pending() const { for (int k = 0; k < jobs.n; k++) if (jobs.p[k].kind == ::JOB_LOW || jobs.p[k].kind == ::JOB_TALL) return true; return false; }
  void farFlush() { const bool was = inline_, b_ = begun; for (int k = jobs.n; k--;) if (jobs.p[k].state != BACK) giveUp(k); others(); farDrain(INF, 0x7fffffff); inline_ = begun = true; if (!ownGen) { own.open(1); ownGen = own.begin(); } while (farQ.n) { if (!farSend(FAR_BATCH, false)) break; for (int k = 0; k < jobs.n; k++) if (jobs.p[k].state == SEEN_NEXT) seen(k); others(); farDrain(INF, 0x7fffffff); } inline_ = was; begun = b_; }

  // ---- the city, from its file's header: its tiles; its tall buildings by group, tallest first, those near a start made at once (at: where, none: all of them)
  void open(const double* sites, int nSites, bool started) {
    areset(); Vec<i32> by; for (int k = 0; k < nt; k++) { Tile& t_ = t[k]; t_.lowOff = t_.off; t_.li = -1; if (t_.nTall) { const int gi = (int)fl(t_.i / 2.0), gj = (int)fl(t_.j / 2.0); int g = 0; while (g < nGroup && (G[g].gi != gi || G[g].gj != gj)) g++; if (g == nGroup) { G[nGroup++] = {gi, gj, 0, 0, -1, 0}; } by.push(g); } else by.push(-1); }
    IMap at; at.init(4096); Vec<i32> dn; Row<Rec>* L = (Row<Rec>*)halloc((u32)nGroup * sizeof(Row<Rec>) + 8); memset((void*)L, 0, (u32)nGroup * sizeof(Row<Rec>));
    for (int k = 0; k < nt; k++) { // (a tile's tall ones are a piece of the file of their own: only those are opened)
      Tile& t_ = t[k]; if (!t_.nTall) continue; const int e = (int)lo(t_.end, m_cityWords(id, t_.off, 0, 0)); u16* U = (u16*)halloc((u32)(e - t_.off) * 2 + 8); m_cityWords(id, t_.off, e, U); const i16* S = (const i16*)U; int o = 0;
      for (int r = 0; r < t_.nTall; r++) { const int w0 = U[o]; L[by[k]].push({t_.off + o, k, t_.ord + r, S[o + 2] / 4.0}); if (!(U[o + 1] & 1)) { const int a = (int)fl((t_.cx + S[o + 10] / q) / 100), b = (int)fl((t_.cz + S[o + 11] / q) / 100); const i64 key = (i64)a * 1000003 + b; int s = at.get(key); if (s < 0) { s = dn.n / 3; at.set(key, s); const i32 v[3] = {a, b, 0}; memcpy(dn.add(3), v, 12); } dn[s * 3 + 2]++; } int p = o + 10 + (w0 & 4095) * 2; for (int h = w0 >> 12; h > 0; h--) p += 1 + U[p] * 2; o = p; } t_.lowOff = t_.off + o; hfree(U);
    }
    nDens = dn.n / 3; dens = (i32*)halloc((u32)dn.n * 4 + 4); memcpy(dens, dn.p, (u32)dn.n * 4); const double hs = tile; // (half a group)
    for (int g = 0; g < nGroup; g++) { msort(L[g].p, L[g].n, [](const Rec& a, const Rec& b) { return a.top > b.top; }); G[g].r0 = recs.n; G[g].n = L[g].n; for (int k = 0; k < L[g].n; k++) recs.push(L[g].p[k]); hfree(L[g].p); const double x = x0 + (G[g].gi + 0.5) * 2 * tile, z = z0 + (G[g].gj + 0.5) * 2 * tile; double d = started ? INF : 0; if (started) for (int k = 0; k < nSites; k++) { const double a = sites[k * 2], b = sites[k * 2 + 1]; d = lo(d, k ? hyp2(hi(0, ab(x - a) - hs), hi(0, ab(z - b) - hs)) - TALL_SITE : hyp2(x - a, z - b) - TALL_NOW); } G[g].key = d; } hfree(L);
    i32* o = (i32*)halloc((u32)nGroup * 4 + 4); for (int g = 0; g < nGroup; g++) o[g] = g; const Group* G_ = G; msort(o, nGroup, [G_](int a, int b) { return G_[a].key < G_[b].key; }); Row<i32> wait = {}; for (int k = 0; k < nGroup; k++) if (G[o[k]].key > 0) wait.push(o[k]); else now_(::JOB_TALL, o[k]); hfree(o); todoL = wait;
    int n = 0; for (int k = 0; k < nt; k++) if (t[k].nLow) n++; lowOf = (i32*)halloc((u32)n * 4 + 4); for (int k = 0; k < nt; k++) if (t[k].nLow) { AtHome h; t[k].li = twTile(&c->near, t[k].cx, t[k].cz); lowOf[t[k].li] = k; }
  }
  Row<i32> todoL;
  void later() { for (int k = 0; k < todoL.n; k++) tallQ.push(todoL.p[k]); todoL.n = 0; }
};

static void feeder(void* s) { ((Stream*)s)->feed(); }
// i: the page's number for it, tier, tiles, masts, helipads, the layout's chunks, the overlay's records and kept lines, whether its walls are cut, there is a layout to read the old streets off, a start; how many places a flight may start from
// d: the city's corner, a tile's side, units a metre, the water (NaN none), a hole's x, z; a chunk's side; how far back from a street; the overlay's eight columns; then the masts (4 each), the helipads (2 each), the places (2 each)
// tiles: i, j, first word, tall, low, all fitted (1 low, 2 tall), its number in the far city (-1); the city's words. Q: the session's queue, 0: no workers
EX(csNew) Stream* csNew(const i32* i, const double* d, const i32* tiles, const i32* chunks, u8* ov, City* c, Solids* so, Signs* sg, queue::JobQueue* Q, double now) {
  Stream* S = (Stream*)halloc(sizeof(Stream)); memset((void*)S, 0, sizeof *S); S->id = i[0]; S->tier = i[1]; S->T = &CITY_TIER[i[1]]; const int nt = S->nt = i[2]; S->nMast = i[3]; S->nPad = i[4]; S->nStrip = i[5]; S->nOv = i[6]; S->nKept = i[7]; S->lean = i[8]; S->lined = i[9]; S->c = c; S->so = so; S->sg = sg; S->Q = Q; S->now = now; S->viewAt = -1e9; S->tallTurn = true; S->unit[0] = S->unit[1] = -1;
  S->x0 = d[0]; S->z0 = d[1]; S->tile = d[2]; S->q = d[3]; S->water = d[4]; S->hole[0] = d[5]; S->hole[1] = d[6]; S->stripM = d[7]; S->setS = d[8]; for (int k = 0; k < 8; k++) S->col[k] = (u32)d[9 + k]; d += 17; auto keep = [&](int n) { double* p = (double*)halloc((u32)n * 8 + 8); memcpy(p, d, (u32)n * 8); d += n; return p; }; S->mast = keep(S->nMast * 4); S->pad = keep(S->nPad * 2); S->ov = ov;
  S->t = (Tile*)halloc((u32)nt * sizeof(Tile) + 8); memset((void*)S->t, 0, (u32)nt * sizeof(Tile)); S->G = (Group*)halloc((u32)nt * sizeof(Group) + 8); int ord = 0; for (int k = 0; k < nt; k++) { const i32* e = tiles + k * 7; Tile& t = S->t[k]; t.i = e[0]; t.j = e[1]; t.off = e[2]; t.nTall = e[3]; t.nLow = e[4]; t.all = (u8)e[5]; t.hz = -1; t.ord = ord; ord += e[3]; t.cx = S->x0 + (t.i + 0.5) * S->tile; t.cz = S->z0 + (t.j + 0.5) * S->tile; }
  for (int k = 0; k < nt; k++) { i32 e = tiles[nt * 7]; for (int m = 0; m < nt; m++) if (S->t[m].off > S->t[k].off && S->t[m].off < e) e = S->t[m].off; S->t[k].end = e; }
  S->strip = (Strip*)halloc((u32)S->nStrip * sizeof(Strip) + 8); memset((void*)S->strip, 0, (u32)S->nStrip * sizeof(Strip)); for (int k = 0; k < S->nStrip; k++) { S->strip[k].i = chunks[k * 3]; S->strip[k].j = chunks[k * 3 + 1]; if (!chunks[k * 3 + 2]) S->strip[k].state = 2; } c->feeder = feeder; c->feeds = S; return S; // (a chunk that is only ground has no streets)
}
EX(csOpen) void csOpen(Stream* S, const double* sites, int n, int started) { S->open(sites, n, started); }
EX(csLater) void csLater(Stream* S) { S->later(); }
EX(csFrame) int csFrame(Stream* S, const double* a) { return S->frame(a); }
EX(csBusy) int csBusy(Stream* S) { return S->busy_(); }
EX(csReady) int csReady(Stream* S) { return S->ready(); }
EX(csBack) void csBack(Stream* S, int n, int end, double now) { S->back(n, end, now); }
EX(csGen) int csGen(Stream* S) { return S->gen; }
EX(csStop) void csStop(Stream* S) { S->stop(true); }
EX(csView) int csView(Stream* S, double now) { return S->inView(now); }
EX(csChunk) void csChunk(Stream* S, int k, u8* b, int at, int runs, int sp, int st, double x0, double z0) { S->chunkIn(k, b, at, runs, sp, st, x0, z0); hfree(b); }
EX(csLines) int csLines(Stream* S, int tile) { return S->linesOf(tile); }
EX(csLinesAt) const double* csLinesAt(Stream* S, int tile) { return S->t[tile].line; }
EX(csFlag) int csFlag(Stream* S, int tape, double w, int s, int n, int v) { return S->flag(tape, w, s, n, v); }
EX(csHurt) int csHurt(Stream* S, int dk, int v) { return S->flagMore(dk, v); }
EX(csFlush) void csFlush(Stream* S) { S->flush(); }
EX(csFarFlush) void csFarFlush(Stream* S) { S->farPlan(); S->farFlush(); }
// the far city there now: each tile's number in it (-1), and three a tall group of its own: its 2 x 2 tiles' place, its number
EX(csHorizon) void csHorizon(Stream* S, const i32* tiles, const i32* groups, int n) { AtHome h; for (int k = 0; k < S->nt; k++) { S->t[k].hz = tiles[k]; if (tiles[k] >= 0 && S->t[k].low) hzLow(S->c->far, tiles[k], 1); } for (int g = 0; g < S->nGroup; g++) for (int k = 0; k < n; k++) if (groups[k * 3] == S->G[g].gi && groups[k * 3 + 1] == S->G[g].gj) S->G[g].hz = groups[k * 3 + 2]; for (int e = 0; e < S->tallAll.n; e++) { const TwGroup& T = S->c->near.G.p[S->tallAll.p[e]]; for (int g = 0; g < S->nGroup; g++) if (S->G[g].hz >= 0 && ab(S->x0 + (S->G[g].gi + 0.5) * 2 * S->tile - T.x) < 1 && ab(S->z0 + (S->G[g].gj + 0.5) * 2 * S->tile - T.z) < 1) hzOf(S->c, S->tallAll.p[e], S->G[g].hz); } }
EX(csLate) int csLate(Stream* S, double x, double z, double D) { int n = 0; for (int k = 0; k < S->nt; k++) { const Tile& t = S->t[k]; if (t.nLow && !t.low && hyp2(t.cx - x, t.cz - z) - S->tile * 0.7 < D) n++; } return n; }
// what the page reads of it (tools, tests, the helipads' roofs): q: 0 the counts, 1 the builds' own, 2 the roofs', 3 their cells, 4 the wall cut's, 5 the work, 6 misses, 7 passages, 8 crowns, 9 the roofs' colours, 10 the tall cells' rows, 11 the tall groups, 12 a tile (k): its meshes, 13 its furniture's rows, 14 its relief, 15 what is waiting { tall, jobs, low, far, relief, fed }, 16 the roofs over helipads (taken), 17 a tile { low, triangles, hides }, 18 the relief's rows. How many; where: csAt
EX(csRead) int csRead(Stream* S, int q, int k) {
  Row<double>& o = S->out; o.n = 0; auto all = [&](const auto* p, int n) { for (int e = 0; e < n; e++) o.push((double)p[e]); };
  switch (q) { case 0: all(S->count, COUNTS); break; case 1: all(S->st, 16); break; case 2: all(S->rs, 25); break; case 3: all(S->cells, 64); break; case 4: all(S->cutN, 19); break; case 5: all(S->work, 4); break; case 6: all(S->miss.p, S->miss.n); break; case 7: all(S->passage.p, S->passage.n); break; case 8: all(S->crown.p, S->crown.n); break; case 9: all(S->cols.p, S->cols.n); break; case 10: all(S->tallMass.p, S->tallMass.n); break; case 11: all(S->tallAll.p, S->tallAll.n); break;
    case 12: all(S->t[k].mass.p, S->t[k].mass.n); break; case 13: all(S->t[k].roof.p, S->t[k].roof.n); break; case 14: all(S->t[k].rel.p, S->t[k].rel.n); break; case 15: { const double v[6] = {(double)S->tallQ.n, (double)S->jobs.n, (double)S->queue.n, (double)S->farQ.n, (double)S->relDone.n, (double)(S->feedQ.n - S->fed)}; all(v, 6); break; } case 16: all(S->padsOut.p, S->padsOut.n); S->padsOut.n = 0; break; case 17: { const Tile& t = S->t[k]; const double v[3] = {(double)t.low, (double)t.tris, (double)t.occ}; all(v, 3); break; } default: for (int e = 0; e < S->rel.n; e++) if (S->rel.p[e].used && S->rel.p[e].row >= 0) o.push(S->rel.p[e].row); }
  return o.n;
}
EX(csAt) const double* csAt(Stream* S) { return S->out.p; }
// over: what is drawn and solid goes with the session's own; the rest with the place
EX(csEnd) void csEnd(Stream* S) { S->stop(true); S->c->feeder = 0; S->c->feeds = 0; S->over = true; }
} }
