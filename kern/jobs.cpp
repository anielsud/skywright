// The stream workers' one way in: a job's bytes in, its answer's bytes out, the same in a browser's worker (src/streamWorker.js) and on a thread of the app.
//   jobRun(kind, in, n, ext, m) -> how it ended (jobKinds.h JobEnd)
//     in, n     the job: a block (pack.h packOpen): a pair { where, how many } a slot, then the arrays, each at a multiple of 16. What a kind's slots are: beside its code, below
//     ext, m    arrays that lie elsewhere (large ones: a file, a grid every thread shares), an address and a count of bytes each. For a kind that can ask (JOB_ASKS), and is
//               sent again: the points answered so far (three numbers each, as asked) and their heights
//   jobAnswer() its answer: buffers, each to be copied together out of its pieces (JobOut). Asked: the points, three numbers each: x, z, which height (ASK_*)
//   jobOver()   the answer copied: all it took given back
// Whose the bytes are: in a browser this module's own from the call on (halloc'd by whoever puts them in), freed or kept by it. Elsewhere the sender's: never freed
// here, ext never written to; a JOB_GROUND's are read where they lie for as long as they stay in use (queue.h), so a ground's block isn't written to either; of a far group's a copy is kept.
// What comes in is checked for what could lead out of bounds: slots, counts, the lengths a file claims. The numbers inside a job's own arrays are the page's own work and are not.
// in: build.cpp
#include "jobKinds.h"
#include "jobGround.h"
#include "deflate.h"
struct JobBuf { i32 bytes, shared, from, n; }; // (its pieces: from which, how many. shared: every thread will read it: into shared memory where there is some)
struct JobOut { i32 bufs, pieces; const JobBuf* buf; const Piece1* piece; const char* why; }; // (a piece: pack.h: where, how many bytes, where in the buffer)
struct JobExt { uptr at, n; };
static JobOut jOut; static Vec<JobBuf> oB; static Vec<Piece1> oP; static char oWhy[200]; static const u8* jIn; static i32 jN, jM, cityUsed; static JobExt* jX; static bool jKeep, *xKeep, woodsOn, cityOn, cityLean; static float* oF; static i32 oFn, oFc;
struct FarPack { i32 gid, w; double base; uptr p[6]; }; static game::Row<FarPack> farPacks;

static void buf(bool shared = false) { oB.push({0, shared, oP.n, 0}); }
static void piece(const void* p, i32 bytes, int to = -1) { JobBuf& b = oB[oB.n - 1]; if (to < 0) to = b.bytes; if (bytes) { oP.push({(uptr)p, bytes, to}); b.n++; } if (to + bytes > b.bytes) b.bytes = to + bytes; }
static void one(const void* p, i32 bytes, bool shared = false) { buf(shared); piece(p, bytes); }
static void packed() { buf(); for (int k = 0; k < PK.n; k++) piece((const void*)PK.a[k].at, PK.a[k].bytes, PK.a[k].to); oB[oB.n - 1].bytes = PK.bytes; }
static int why(int end, const char* a, const char* b = "", int n = -1, const char* c = "", const char* d_ = "") { // (a, b, then the number n if there is one, c, d)
  int k = 0; auto add = [&](const char* s) { while (*s && k < 199) oWhy[k++] = *s++; }; add(a); add(b); if (n >= 0) { char d[12]; int m = 0; do d[m++] = '0' + n % 10; while (n /= 10); while (m && k < 199) oWhy[k++] = d[--m]; } add(c); add(d_); oWhy[k] = 0; return end; }
static int asksOf(const double* q, int n) { one(q, n * 24); return JOB_ASKS; }
static int bad(const char* a, const char* b = "") { return why(JOB_BAD, a, b); }
// the job's slots: size[k]: a digit, an entry's bytes (0: none may be there)
static bool slotsAre(const char* size, int ns) { if (jN < ns * 8) return false; const i32* h = (const i32*)jIn; for (int s = 0; s < ns; s++) { const i64 at = h[s * 2], n = h[s * 2 + 1]; if (n < 0 || (n && (at < ns * 8 || at & 7 || !(size[s] - '0') || at + n * (size[s] - '0') > jN))) return false; } return true; }
template <int N> static bool slots(const char (&size)[N]) { return slotsAre(size, N - 1); }
template <class T> static const T* in(int s) { return inBlock<T>(jIn, s); }
static int many(int s) { return countIn(jIn, s); }
template <class T> static const T* ext(int k) { return k < jM && jX[k].n ? (const T*)jX[k].at : 0; }
static u32 extN(int k) { return k < jM ? (u32)jX[k].n : 0; }

// ---- JOB_GROUND. 0 { GR_*, then what it is about }, 1 numbers; the rest: beside each
static void groundOut() { for (int q = 0; q < JG.tiles.n; q++) hfree(JG.tiles.p[q].own); JG.tiles.n = 0; groundDrop(); for (int q = 0; q < JG.own.n; q++) hfree(JG.own.p[q]); JG.own.n = 0; JG.on = false; JG.T = 0; }
static void woodsOut() { hfree((void*)WDS.keep); hfree(WDS.noise); WDS = {}; woodsOn = false; }
static void cityGone() { if (cityOn) nyc::cityForget(); cityOn = false; for (int q = 0; q < farPacks.n; q++) for (uptr p : farPacks.p[q].p) hfree((void*)p); farPacks.n = 0; hfree(nyc::taAt); nyc::taAt = 0; nyc::taN = nyc::taC = 0; }
static void own(void* p) { if (!LENT && p) JG.own.push(p); }
static int groundJob() {
  if (!slots("4841") || !many(0)) return bad("a ground message cut short"); const i32* I = in<i32>(0); const double* D = in<double>(1); const int ni = many(0), nd = many(1);
  switch (I[0]) {
    // all of it. 1 { half, step, hStep, the city grid's step, the outer tiles' side }, 2 { N, hR, the city's cells a side; the squares' a0, c0, na, nc }, 3 which squares there are. ext: H, Hh, the city's L and t
    case GR_ALL: { if (nd != 5 || many(2) != 7) return bad("a ground message cut short"); const i32* n = in<i32>(2); const u32 W = n[0] + 1, V = n[1] + 1, U = n[2] + 1; const i64 cells = (i64)n[5] * n[6];
      if (n[0] < 0 || n[1] < 0 || n[2] < 0 || extN(0) != (n[0] ? W * W * 4 : 0) || (extN(1) && extN(1) != V * V * 4) || (extN(2) && (extN(2) != U * U * 4 || extN(3) != extN(2)))) return bad("a ground whose grids are not the size it says");
      if (n[5] < 0 || n[6] < 0 || cells != many(3)) return bad("a ground whose squares are not the number it says");
      groundOut(); squares::lent = LENT; own((void*)jIn); jKeep = true; for (int k = 0; k < jM; k++) { own((void*)jX[k].at); xKeep[k] = true; }
      groundSet(D, n, ext<float>(0), ext<float>(1), ext<float>(2), ext<float>(3)); JG.T = D[4]; if (cells) squares::index(n[3], n[4], n[5], n[6], in<u8>(3)); JG.on = true; return JOB_DONE; }
    case GR_SQUARE: { if (!JG.on || !MAP.s) return JOB_DONE; squares::Head* h = (squares::Head*)ext<u8>(0); if (extN(0) < sizeof(squares::Head)) return bad("a square cut short"); xKeep[0] = squares::put(h); return JOB_DONE; } // (ext: its block, squares.h)
    case GR_UNSQUARE: if (ni < 4) return bad("a ground message cut short"); if (JG.on && MAP.s) squares::out(I[1], I[2], I[3]); return JOB_DONE; // { , a, c, far }
    // an outer tile: { , i, j, squares a side, points a side }, 1 { x0, z0, a square's side }, 3 its heights
    case GR_TILE: if (ni < 5 || nd != 3 || I[3] < 1 || I[4] < 2 || many(3) < I[4] * I[4] || inBlock<u8>(jIn, 3) + (i64)many(3) * 4 > jIn + jN) return bad("an outer tile cut short"); if (!JG.on) return JOB_DONE; JG.untile(I[1], I[2]); JG.tiles.push({I[1], I[2], I[4], I[3], D[0], D[1], D[2], in<float>(3), LENT ? 0 : (u8*)jIn}); jKeep = true; return JOB_DONE;
    case GR_UNTILE: if (ni < 3) return bad("a ground message cut short"); JG.untile(I[1], I[2]); return JOB_DONE; // { , i, j }
    case GR_FORGET: groundOut(); woodsOut(); cityGone(); return JOB_DONE; // (its World gone: all that was that World's)
  } return bad("not a ground message");
}

// ---- JOB_SQUARE. 0 { a, c, what: 0 near, 1 far, 2 its ways, 3 its parts; the bake has no water of its own; how many parts the index names }. ext: its file, packed; a near one's: its far square's block, `stand` bytes of it at least. Out: one block (squares.h, ways.h, parts.h)
static int squareJob() {
  static const char* const W[] = {"", "cut short", "its header is broken", "a format this game does not know", "it is another square", "an array is missing", "an array is of the wrong type or length", "it leads to something that is not there", "its points are broken"};
  static const char* const P[] = {"", "cut short", "not a file of parts", "it is another square", "a part the index does not name", "its counts are broken"};
  if (!slots("4") || many(0) != 5) return bad("a square's job cut short"); const i32* I = in<i32>(0); const u8* z = ext<u8>(0); u32 n = extN(0), size = 0; const bare::Recipe* R = 0; bool calm = false;
  if (n >= 8 && *(const u32*)z == bare::MARK_R) { R = (const bare::Recipe*)z; if (!bare::whole(*R, n) || R->a != I[0] || R->c != I[1] || I[2] < 0 || I[2] > 1) return bad("not what a square of bare ground is made of"); z += R->bytes; n -= R->bytes; calm = I[2] == 1 && R->what & bare::CALM; if (!n) { const squares::Head* h = bare::make(*R, I[2]); one(h, h->bytes); return JOB_DONE; } }
  if (n >= 8 && *(const u32*)z == points::MARK_P) { if (I[2] < 0 || I[2] > 1) return bad("not what is asked for"); squares::Head* h = points::open(z, n, I[0], I[1], I[2]); if (!h) return bad(squares::SAID[squares::err]); if (calm) bare::normals(*R, *h, true); one(h, h->bytes); return JOB_DONE; }
  if (n >= 18 && z[0] == 31 && z[1] == 139) memcpy(&size, z + n - 4, 4); if (!size || size >= (u64)n * 1040) return bad("not a whole packed file");
  u8 *c = anew<u8>(n + deflate::SPARE), *u = anew<u8>(size + deflate::SPARE); memcpy(c, z, n); memset(c + n, 0, deflate::SPARE); if (deflate::gzip(c, n, u, size) != (i32)size) return bad("not a whole packed file");
  const u32* h; if (I[2] == 3) { h = (const u32*)partOpen(u, size, I[0], I[1], I[4]); if (!h) return bad(P[partErr()]); }
  else if (I[2] == 2) { h = (const u32*)wayOpen(u, size, I[0], I[1]); if (!h) { const char* at = wayErrAt(); return *at ? why(JOB_BAD, W[wayErr()], " (", -1, at, ")") : bad(W[wayErr()]); } }
  else { const squares::Head* f = extN(1) >= sizeof(squares::Head) ? ext<squares::Head>(1) : 0; if (f && f->stand > extN(1)) f = 0; h = (const u32*)squareOpen(u, size, I[0], I[1], I[2], I[3], f); if (!h) { const int e = squareErr(); return (e & 255) == squares::BAD_KIND ? why(JOB_BAD, squares::SAID[e & 255], " (", e >> 8, ")") : bad(squares::SAID[e & 255]); } if (calm || (!bare::leaned(z, n, *(squares::Head*)h) && R)) bare::normals(*R, *(squares::Head*)h, calm); }
  one(h, h[1]); return JOB_DONE;
}

// ---- JOB_RAIL: railJob.h
#include "railJob.h"
static int railsJob() {
  // (as many points as the lines among them say)
  if (!slots("848") || many(0) < 3 || many(1) % 2) return bad("a railway job cut short"); i64 n = 0; const i32* I = in<i32>(1); for (int k = 0; k < many(1); k += 2) { if (I[k] < 1) return bad("a railway job cut short"); n += I[k] * 2; } if (n > many(2)) return bad("a railway job cut short");
  if (extN(0) != extN(1) * 3) return bad("heights that aren't those asked for"); railJob(JG.on); if (askNew.n) return asksOf(askNew.p, askNew.n / 3); packed(); return JOB_DONE;
}

// ---- JOB_WOODS: the place. 0, 1 woods.h woodsSet's d and n; 2-8 mapped.h mappedSet's
static int woodsJob() { if (!slots("848888844") || many(1) < 12 || many(3) != 3) return bad("a place's woods cut short"); const i32* n = in<i32>(1); if (n[5] < 0 || many(1) != 12 + n[5] * 4 || many(0) != 14 + n[6] * 4 + n[7] * 3 + n[10] * 8) return bad("a place's woods cut short"); woods::woodsSet(in<double>(0), n); mapped::mappedSet(in<double>(2), in<i32>(3), in<double>(4), in<double>(5), in<double>(6), in<i32>(7), in<i32>(8)); woodsOn = true; return JOB_DONE; }
static i32 keepF(const float* p, i32 n) { if (oFn + n > oFc) { const i32 c = hi(oFn + n, oFc * 2); float* q = (float*)halloc(c * 4); if (oFn) memcpy(q, oF, oFn * 4); hfree(oF); oF = q; oFc = c; } if (n) memcpy(oF + oFn, p, n * 4); oFn += n; return oFn - n; } // (a cell's answer put by: the arena is the next cell's)
// ---- JOB_CELLS, JOB_TUFTS: 0 { how many }, then five slots a cell: woods.h woodsCell's (grassCell's) n, start, rd, cover, X (cc); and last { how far each cell is }.
// Out: cells { instances or -1 (it stands on ground that isn't here: the page's), of the far layer, near only, where its floats start } each, tufts { 1 or -1, g, e, f: how many each, where the floats start: theirs, then 18 of boxes }; the floats
static int cellsJob(bool grass) {
  const int m = jN >= 16 && ((const i32*)jIn)[1] == 1 && ((const i32*)jIn)[0] <= jN - 4 && ((const i32*)jIn)[0] >= 0 ? *in<i32>(0) : -1; if (m < 0 || m > 64) return bad("a job of cells cut short"); char Z[330]; int z = 0; Z[z++] = '4'; for (int k = 0; k < m; k++) for (int q = 0; q < 5; q++) Z[z++] = "44418"[q]; Z[z++] = '8'; Z[z] = 0; if (!slotsAre(Z, z)) return bad("a job of cells cut short");
  if (!woodsOn || !JG.on) return why(JOB_CANT, "no ground here yet"); i32 T_[64 * 5]; oFn = 0; const double* far = in<double>(1 + m * 5);
  for (int k = 0; k < m; k++) {
    const int s = 1 + k * 5; const i32 *n = in<i32>(s), *st = in<i32>(s + 1); i32* t = T_ + k * 5; if (many(s) != (grass ? 10 : 13) || n[2] < 0 || n[3] < 0 || (n[2] && n[3] && (many(s + 1) != n[2] * n[3] + 1 || st[n[2] * n[3]] * 3 > many(s + 2))) || (i64)n[6] * n[7] > many(s + 3) || many(s + 4) != (grass ? woods::HUES * woods::HUES * 3 : n[11] * 4) || (!grass && many(1 + m * 5) != m)) return bad("a cell cut short");
    areset(); iptr* at = azero<iptr>(9); const float* rd = in<float>(s + 2); const u8* cov = in<u8>(s + 3); const double* X = in<double>(s + 4);
    if (grass) { t[0] = woods::grassCell(n, X, st, rd, cov, at) ? 1 : -1; t[4] = oFn; if (t[0] > 0) { for (int q = 0; q < 3; q++) { t[1 + q] = (i32)at[q * 3 + 2]; keepF((const float*)at[q * 3], t[1 + q] * 12); } for (int q = 0; q < 3; q++) keepF((const float*)at[q * 3 + 1], 6); } else t[1] = t[2] = t[3] = 0; continue; }
    const auto* o = JG.tile((n[8] + 0.5) * 275, (n[9] + 0.5) * 275); double q[5]; if (o) { q[0] = o->x0; q[1] = o->z0; q[2] = o->st; q[3] = o->n; q[4] = o->segs; } t[0] = woods::woodsCell(n, far[k], X, st, rd, cov, q, o ? o->H : 0, at); t[1] = (i32)at[1]; t[2] = (i32)at[2]; t[3] = t[0] > 0 ? keepF((const float*)at[0], t[0] * woods::STRIDE) : oFn; t[4] = 0;
  }
  areset(); i32* o = anew<i32>(m * 5 + 1); memcpy(o, T_, m * 20); oB = {}; oP = {}; one(o, m * 20); one(oF, oFn * 4); return JOB_DONE;
}

// ---- New York. An answer: cityOut.h's list, an array's address in it now { which buffer * 65536 + how far in }; four numbers or cityStream.h's counts; the arrays (the small ones many to a buffer)
static const char* const CITY_WHY[] = {"", "", "a tile's records weren't sent", "the facade programs' table is full", "a tile's fitted buildings aren't its own, or not all of them (tools/bake/fits_keep.mjs)"};
static int cityBad(const char* s) { return bad("city worker: ", s); }
static void cityAnswer(const double* I, int ni) {
  static const u8 Z[] = {1, 1, 2, 2, 4, 4, 4, 8}; const int SMALL = 512, SLAB = 16384; double* D = (double*)nyc::cityOut(); const int nT = nyc::taN; i32* L = nyc::taAt; one(D, nyc::cityOutN() * 8); one(I, ni * 8);
  struct S { const void* p; i32 b, at; }; Vec<S> s; int slab = -1, so = 0; Vec<i32> big; // (pieces of one buffer lie together: a buffer is opened, then filled)
  for (int k = 0; k < nT; k++) { double* q = D + L[k]; const i32 b = (i32)q[3] * Z[(int)q[1]]; if (b > SMALL) { big.push(k); continue; } if (slab < 0 || so + b > SLAB) { slab++; so = 0; } s.push({(const void*)(uptr)q[2], b, slab}); q[2] = (2.0 + slab) * 65536 + so; so = (so + b + 7) & ~7; }
  int at = 0; for (int b = 0; b <= slab; b++) { buf(); i32 o = 0; for (; at < s.n && s[at].at == b; at++) { piece(s[at].p, s[at].b, o); o = (o + s[at].b + 7) & ~7; } }
  for (int k = 0; k < big.n; k++) { double* q = D + L[big[k]]; one((const void*)(uptr)q[2], (i32)q[3] * Z[(int)q[1]]); q[2] = (double)(oB.n - 1) * 65536; }
}
// JOB_CITY: 0-2 cityTables' lists, 3-7 cityInit's a, tiles (5 each), masts (4), helipads (2), 7 the facade programs (16 numbers each)
static int cityJob_() {
  if (!slots("44884888") || many(0) < 2 || many(2) != 52 || many(3) < 13 || (many(3) - 13) % 5 || many(4) % 5 || many(5) % 4 || many(6) % 2 || many(7) % 16) return bad("a city cut short"); const i32* at = in<i32>(0); if (many(0) != nyc::NPAL + 1 || at[nyc::NPAL] != many(1)) return bad("a city's colours cut short");
  cityGone(); cityOn = true; nyc::cityReset(); nyc::cityTables(at, in<i32>(1), in<double>(2)); nyc::cityInit(in<double>(3), many(3), in<i32>(4), many(4) / 5, in<double>(5), many(5) / 4, in<double>(6), many(6) / 2); cityLean = in<double>(3)[11] != 0; nyc::cityReset(); if (many(7)) nyc::cityPrograms(in<double>(7), many(7) / 16); return JOB_DONE;
}
// JOB_LOW, JOB_TALL: 0 { tile, its low ones' first word, a patch }, 1 { a tall group's middle; the patch's 8 }, 2 the records sent { tile, first word, words, first byte of its fits, bytes }, 3 their
// words, 4 their fits, 5 facade programs, 6 a tall group's records (4 each). Out: cityOut.h k_job; { facade programs there were before }
static int buildJob(bool tall) {
  if (!slots("4842188") || many(0) != 3 || many(1) != 10 || many(2) % 5 || many(5) % 16 || many(6) % 4) return bad("a city job cut short"); if (!cityOn) return cityBad("no city here"); const i32 *I = in<i32>(0), *R = in<i32>(2); const double* D = in<double>(1); const int nt = nyc::CT.nt; if (!tall && (u32)I[0] >= (u32)nt) return cityBad("no such tile");
  for (int k = 0; k < many(2); k += 5) if ((u32)R[k] >= (u32)nt || R[k + 1] < 0 || R[k + 2] < 0 || (i64)R[k + 1] + R[k + 2] > many(3) || R[k + 3] < 0 || R[k + 4] < 0 || (i64)R[k + 3] + R[k + 4] > many(4)) return cityBad("records cut short"); const double* Q = in<double>(6); for (int k = 0; k < many(6); k += 4) if (!(Q[k + 1] >= 0 && Q[k + 1] < nt)) return cityBad("a tall group cut short");
  cityUsed = 1; for (int k = 0; k < many(2); k += 5) { const i32 *r = R + k; if (nyc::CT.t[r[0]].rec) continue; void* p = nyc::cityKeep(r[2] * 2); memcpy(p, in<u16>(3) + r[1], r[2] * 2); if (!nyc::cityRecords(r[0], (const u16*)p, r[2])) return cityBad("a tile's records cut short"); if (r[4]) { p = nyc::cityKeep(r[4]); memcpy(p, in<u8>(4) + r[3], r[4]); nyc::cityFits(r[0], (const u8*)p, r[4]); } }
  nyc::cityReset(); if (many(5)) nyc::cityPrograms(in<double>(5), many(5) / 16); double* fac = anew<double>(1); fac[0] = nyc::facN; nyc::cityReset(); nyc::cityPatch(D + 2, I[2]);
  nyc::cityJobReset(); int s = tall ? nyc::cityFootTall(Q, many(6) / 4, D[0], D[1]) : nyc::cityFootLow(I[0], I[1]);
  if (s) return cityBad(CITY_WHY[s]);
  nyc::taN = 0; s = nyc::cityBuild(); if (s) return cityBad(CITY_WHY[s]); cityAnswer(fac, 1); return JOB_DONE;
}
// JOB_FAR: 0 the groups { its number, its last job is among these, its index's bytes a number (0: its pack was sent before) }, 1 { the first vertex of each group's room }, 2 the jobs { which of the groups, ci, size, off, first record, records }, 3 { cx, cz } each, 4 their records,
// 5 facade programs. ext: six a group whose pack comes: prm, rings, pts, str, edges, its index. Out: a list of k_far (cityOut.h)
static int farJob_() {
  if (!slots("484848") || many(0) % 3 || many(1) != many(0) / 3 || many(2) % 6 || many(3) != many(2) / 3 || many(5) % 16) return bad("far copies cut short"); if (!cityOn) return cityBad("no city here"); cityUsed = 2; const i32 *g = in<i32>(0), *j = in<i32>(2), *R = in<i32>(4); const int ng = many(0) / 3, nj = many(2) / 6; int x = 0;
  for (int k = 0; k < nj; k++) if ((u32)j[k * 6] >= (u32)ng || j[k * 6 + 4] < 0 || j[k * 6 + 5] < 0 || (i64)j[k * 6 + 4] + j[k * 6 + 5] > many(4)) return cityBad("far copies cut short");
  auto find = [&](int gid) { for (int q = 0; q < farPacks.n; q++) if (farPacks.p[q].gid == gid) return q; return -1; }; auto drop = [&](int q) { for (uptr p : farPacks.p[q].p) hfree((void*)p); farPacks.cut(q); };
  nyc::cityReset(); if (many(5)) nyc::cityPrograms(in<double>(5), many(5) / 16);
  for (int k = 0; k < ng; k++) { int q = find(g[k * 3]); if (g[k * 3 + 2]) { if (x + 6 > jM || (g[k * 3 + 2] != 2 && g[k * 3 + 2] != 4)) return cityBad("a far group cut short"); if (q >= 0) drop(q); FarPack f = {g[k * 3], g[k * 3 + 2], 0, {}}; for (int e = 0; e < 6; e++, x++) { f.p[e] = jX[x].at; xKeep[x] = true; if (LENT) { void* own_ = halloc((u32)jX[x].n + 8); memcpy(own_, (const void*)jX[x].at, jX[x].n); f.p[e] = (uptr)own_; } } farPacks.push(f); q = farPacks.n - 1; } if (q < 0) return why(JOB_BAD, "city worker: far group ", "", g[k * 3], " not sent"); farPacks.p[q].base = in<double>(1)[k]; }
  nyc::cityReset(); nyc::taN = 0; nyc::cityXBegin(nj); for (int k = 0; k < nj; k++, j += 6) { const FarPack& f = farPacks.p[find(g[j[0] * 3])]; const double* c = in<double>(3) + k * 2; nyc::cityFar((const float*)f.p[0], (const int*)f.p[1], (const i16*)f.p[2], (const u8*)f.p[3], (const int*)f.p[4], (const void*)f.p[5], f.w, R + j[4], j[5], j[1], c[0], c[1], j[2], (u32)(f.base + j[3]), cityLean); }
  const double* rs = nyc::cityXEnd(); cityAnswer(rs, nyc::NRS); for (int k = 0; k < ng; k++) if (g[k * 3 + 1]) drop(find(g[k * 3])); return JOB_DONE;
}
// JOB_RELIEF: 0 the jobs { first number and numbers of its buildings (cityRelief.h D_*), first and number of their levels, fire escapes, signs, finest level }, 1 { x, z } each, 2 the buildings, 3 the levels. Out: a list of k_rel
static int reliefJob() {
  if (!slots("4881") || many(0) % 7 || many(1) != many(0) / 7 * 2) return bad("relief cut short"); if (!cityOn) return cityBad("no city here"); cityUsed = 2; const i32* j = in<i32>(0); const int n = many(0) / 7;
  for (int k = 0; k < n; k++) { const i32* q = j + k * 7; if (q[0] < 0 || q[1] < 0 || (i64)q[0] + q[1] > many(2) || q[2] < 0 || q[3] < 0 || (i64)q[2] + q[3] > many(3)) return cityBad("relief cut short"); const double* rd = in<double>(2) + q[0]; i64 o = 0; for (int i = 0; i < q[3]; i++) { if (o + nyc::DH > q[1]) return cityBad("relief cut short"); const double c = rd[o + nyc::D_n], t = rd[o + nyc::D_tanks]; if (!(c >= 0 && c < 1e6 && t >= 0 && t < 1e6)) return cityBad("relief cut short"); o += nyc::DH + 3 * (i64)c + 7 * (i64)t; } if (o > q[1]) return cityBad("relief cut short"); }
  nyc::cityReset(); nyc::taN = 0; nyc::cityXBegin(n); for (int k = 0; k < n; k++, j += 7) { const double* c = in<double>(1) + k * 2; nyc::cityRelief(c[0], c[1], in<double>(2) + j[0], in<u8>(3) + j[2], j[3], j[4], j[5], j[6]); } const double* rs = nyc::cityXEnd(); cityAnswer(rs, nyc::NRS); return JOB_DONE;
}

// ---- the door
EX(jobRun) int jobRun(int kind, const u8* in_, u32 n, JobExt* x, int m) {
  areset(); oB = {}; oP = {}; oWhy[0] = 0; jIn = in_; jN = (i32)n; jX = x; jM = m; jKeep = false; cityUsed = 0; xKeep = m > 0 ? (bool*)halloc((u32)m) : 0; if (xKeep) memset(xKeep, 0, (u32)m); 
  int r; if (n > 0x7fffffff || m < 0 || (uptr)in_ & 7) r = bad("not a job"); else switch (kind) {
    case JOB_GROUND: r = groundJob(); break; case JOB_SQUARE: r = squareJob(); break; case JOB_RAIL: r = railsJob(); break; case JOB_WOODS: r = woodsJob(); break; case JOB_CELLS: r = cellsJob(false); break; case JOB_TUFTS: r = cellsJob(true); break;
    case JOB_CITY: r = cityJob_(); break; case JOB_LOW: r = buildJob(false); break; case JOB_TALL: r = buildJob(true); break; case JOB_FAR: r = farJob_(); break; case JOB_RELIEF: r = reliefJob(); break; default: r = bad("no such kind of job"); }
  if (r == JOB_CANT || r == JOB_BAD) { oB = {}; oP = {}; } return r;
}
EX(jobAnswer) const JobOut* jobAnswer() { jOut = {oB.n, oP.n, oB.p, oP.p, oWhy}; return &jOut; }
EX(jobOver) void jobOver() {
  if (cityUsed) nyc::cityDone(cityUsed - 1); cityUsed = 0; if (!LENT) { if (!jKeep) hfree((void*)jIn); for (int k = 0; k < jM; k++) if (!xKeep[k]) hfree((void*)jX[k].at); hfree(jX); } hfree(xKeep); xKeep = 0; jIn = 0; jX = 0; jM = 0; hfree(oF); oF = 0; oFn = oFc = 0; oB = {}; oP = {}; jOut = {}; atrim();
}
EX(jobPacks) int jobPacks() { return farPacks.n; } // (tests: far groups held)
