// The stream workers' one way in: a job's bytes in, its answer's bytes out, the same in a browser's worker (src/streamWorker.js) and on a thread of the app.
//   jobRun(kind, in, n, ext, m) -> how it ended (jobKinds.h JobEnd)
//     in, n     the job: a block (roads.h packOpen): a pair { where, how many } a slot, then the arrays, each at a multiple of 16. What a kind's slots are: beside its code, below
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
struct JobOut { i32 bufs, pieces; const JobBuf* buf; const Piece1* piece; const char* why; }; // (a piece: roads.h: where, how many bytes, where in the buffer)
struct JobExt { uptr at, n; };
static JobOut jOut; static Vec<JobBuf> oB; static Vec<Piece1> oP; static char oWhy[200]; static const u8* jIn; static i32 jN, jM, cityUsed; static JobExt* jX; static bool jKeep, *xKeep, woodsOn, cityOn, cityLean; static float* oF; static i32 oFn, oFc;
struct FarPack { i32 gid, w; double base; uptr p[6]; }; static game::Row<FarPack> farPacks;

static void buf(bool shared = false) { oB.push({0, shared, oP.n, 0}); }
static void piece(const void* p, i32 bytes, int to = -1) { JobBuf& b = oB[oB.n - 1]; if (to < 0) to = b.bytes; if (bytes) { oP.push({(uptr)p, bytes, to}); b.n++; } if (to + bytes > b.bytes) b.bytes = to + bytes; }
static void one(const void* p, i32 bytes, bool shared = false) { buf(shared); piece(p, bytes); }
static void packed() { buf(); for (int k = 0; k < PK.n; k++) piece((const void*)PK.a[k].at, PK.a[k].bytes, PK.a[k].to); oB[oB.n - 1].bytes = PK.bytes; }
static int why(int end, const char* a, const char* b = "", int n = -1, const char* c = "", const char* d_ = "") { // (a, b, then the number n if there is one, c, d)
  int k = 0; auto add = [&](const char* s) { while (*s && k < 199) oWhy[k++] = *s++; }; add(a); add(b); if (n >= 0) { char d[12]; int m = 0; do d[m++] = '0' + n % 10; while (n /= 10); while (m && k < 199) oWhy[k++] = d[--m]; } add(c); add(d_); oWhy[k] = 0; return end; }
static int bad(const char* a, const char* b = "") { return why(JOB_BAD, a, b); }
// the job's slots: size[k]: a digit, an entry's bytes (0: none may be there)
static bool slotsAre(const char* size, int ns) { if (jN < ns * 8) return false; const i32* h = (const i32*)jIn; for (int s = 0; s < ns; s++) { const i64 at = h[s * 2], n = h[s * 2 + 1]; if (n < 0 || (n && (at < ns * 8 || at & 7 || !(size[s] - '0') || at + n * (size[s] - '0') > jN))) return false; } return true; }
template <int N> static bool slots(const char (&size)[N]) { return slotsAre(size, N - 1); }
template <class T> static const T* in(int s) { return inBlock<T>(jIn, s); }
static int many(int s) { return countIn(jIn, s); }
template <class T> static const T* ext(int k) { return k < jM && jX[k].n ? (const T*)jX[k].at : 0; }
static u32 extN(int k) { return k < jM ? (u32)jX[k].n : 0; }

// ---- JOB_GROUND. 0 { GR_*, then what it is about }, 1 numbers; the rest: beside each
static void groundOut() { for (int q = JG.chunks.n; q--;) JG.empty(JG.chunks.p[q]); JG.chunks.n = 0; for (int q = 0; q < JG.tiles.n; q++) hfree(JG.tiles.p[q].own); JG.tiles.n = 0; groundDrop(); for (int q = 0; q < JG.own.n; q++) hfree(JG.own.p[q]); JG.own.n = 0; JG.on = false; JG.T = 0; GND.lsize = 0; }
static void woodsOut() { hfree((void*)WDS.keep); hfree(WDS.noise); WDS = {}; woodsOn = false; }
static void cityGone() { if (cityOn) nyc::cityForget(); cityOn = false; for (int q = 0; q < farPacks.n; q++) for (uptr p : farPacks.p[q].p) hfree((void*)p); farPacks.n = 0; hfree(nyc::taAt); nyc::taAt = 0; nyc::taN = nyc::taC = 0; }
static void own(void* p) { if (!LENT && p) JG.own.push(p); }
EX(jobPiece) void jobPiece(i32 i, i32 j, const float* pos, const float* phys, const u32* idx, const u32* start, const u32* list, const u8* tk);
static int groundJob() {
  if (!slots("48484144414") || !many(0)) return bad("a ground message cut short"); const i32* I = in<i32>(0); const double* D = in<double>(1); const int ni = many(0), nd = many(1); GND.li = 1e300; GND.last = 0;
  switch (I[0]) {
    // all of it. 1 { half, step, hStep, the layout's chunks' side, the city grid's step, the outer tiles' side; the roads' half, S, cell, B }, 2 { N, hR, the city's cells a side, are there roads, their cells a side, junction
    // boxes, entries; the squares' a0, c0, na, nc }, 3-8 roadsSet's jd, jn, jo, jt, ck, cl, 9 which squares there are. ext: H, Hh, the city's L and t; the roads' seg, start, ids, cs, sf
    case GR_ALL: { if (nd != 10 || many(2) != 11) return bad("a ground message cut short"); const i32* n = in<i32>(2); const u32 W = n[0] + 1, V = n[1] + 1, U = n[2] + 1; const i64 cells = (i64)n[9] * n[10];
      if (n[0] < 0 || n[1] < 0 || n[2] < 0 || extN(0) != (n[0] ? W * W * 4 : 0) || (extN(1) && extN(1) != V * V * 4) || (extN(2) && (extN(2) != U * U * 4 || extN(3) != extN(2)))) return bad("a ground whose grids are not the size it says");
      if (n[3] && (extN(5) < (u32)(n[4] * n[4] + 1) * 4 || extN(8) * 36 > extN(4) || extN(7) < extN(8) || many(4) != n[5] * 4 || many(7) != n[6] || many(8) != n[6])) return bad("a ground whose roads are not the size it says"); if (n[9] < 0 || n[10] < 0 || cells != many(9)) return bad("a ground whose squares are not the number it says");
      groundOut(); squares::lent = LENT; own((void*)jIn); jKeep = true; for (int k = 0; k < jM; k++) { own((void*)jX[k].at); xKeep[k] = true; }
      groundSet(D, n, ext<float>(0), ext<float>(1), ext<float>(2), ext<float>(3)); JG.T = D[5]; if (n[3]) roadsSet(D + 6, n + 4, ext<float>(4), ext<i32>(5), ext<i32>(6), ext<u8>(7), ext<u8>(8), in<double>(3), in<i32>(4), in<u8>(5), in<i32>(6), in<i32>(7), (i32*)in<i32>(8)); if (cells) squares::index(n[7], n[8], n[9], n[10], in<u8>(9)); JG.on = true; return JOB_DONE; }
    case GR_SQUARE: { if (!JG.on || !MAP.s) return JOB_DONE; squares::Head* h = (squares::Head*)ext<u8>(0); if (extN(0) < sizeof(squares::Head)) return bad("a square cut short"); xKeep[0] = squares::put(h); return JOB_DONE; } // (ext: its block, squares.h)
    case GR_UNSQUARE: if (ni < 4) return bad("a ground message cut short"); if (JG.on && MAP.s) squares::out(I[1], I[2], I[3]); return JOB_DONE; // { , a, c, far }
    // an outer tile: { , i, j, squares a side, points a side }, 1 { x0, z0, a square's side }, 10 its heights
    case GR_TILE: if (ni < 5 || nd != 3 || I[3] < 1 || I[4] < 2 || many(10) < I[4] * I[4]) return bad("an outer tile cut short"); if (!JG.on) return JOB_DONE; JG.untile(I[1], I[2]); JG.tiles.push({I[1], I[2], I[4], I[3], D[0], D[1], D[2], in<float>(10), LENT ? 0 : (u8*)jIn}); jKeep = true; return JOB_DONE;
    case GR_UNTILE: if (ni < 3) return bad("a ground message cut short"); JG.untile(I[1], I[2]); return JOB_DONE; // { , i, j }
    // a chunk of the layout, active now: { , i, j, cells a side }, 1 { x0, z0 }. ext: pos, phys, idx, start, list, tk; none in a browser, where they are asked for when wanted (jobGround.h)
    case GR_CHUNK: if (ni < 4 || nd != 2 || (LENT && jM < 5)) return bad("a chunk cut short"); if (!JG.on) return JOB_DONE; JG.drop(I[1], I[2]); JG.chunks.push({I[1], I[2], I[3], 0, D[0], D[1], 0}); if (LENT) jobPiece(I[1], I[2], ext<float>(0), ext<float>(1), ext<u32>(2), ext<u32>(3), ext<u32>(4), ext<u8>(5)); return JOB_DONE;
    case GR_DROP: if (ni < 3) return bad("a ground message cut short"); JG.drop(I[1], I[2]); return JOB_DONE; // { , i, j }
    case GR_FORGET: groundOut(); woodsOut(); cityGone(); return JOB_DONE; // (its World gone: all that was that World's)
  } return bad("not a ground message");
}
// a chunk's arrays, for one that was told of (p_piece's answer)
EX(jobPiece) void jobPiece(i32 i, i32 j, const float* pos, const float* phys, const u32* idx, const u32* start, const u32* list, const u8* tk) {
  const int q = JG.find(i, j); if (q < 0 || JG.chunks.p[q].c) return; auto& p = JG.chunks.p[q]; Chunk* C = (Chunk*)halloc(sizeof(Chunk)); *C = {p.x0, p.z0, p.nc, 0, -1, 0, pos, phys, idx, start, list, tk}; p.c = C; JG.in++; }
static double groundOf(double x, double z) { const double y = sampleGrid(GND, x, z); return y == y ? y : JG.outside(x, z); }
// (the layout's surface, or a new square's: ground.js layoutAt)
static double laidAt(double x, double z) { double h; int k; if (MAP.on && squares::land(x, z, h, k)) return h; if (GND.lsize == 0) return NONE_H; const double i = fl(x / GND.lsize), j = fl(z / GND.lsize); if (i != GND.li || j != GND.lj) { GND.last = 0; GND.last = jobChunk(i, j); GND.li = i; GND.lj = j; } return GND.last && physAt(*GND.last, x, z, h) ? h : NONE_H; }

// ---- JOB_CHUNK. 0 chunk.h's Job's numbers, then whether all of its answer is wanted; an address is which piece it lies in (1 this block, 2 the chunk's file, 3 its baked points) times 2^40, and how far in; the other slots: what lies in this block.
// ext: the file, the baked points. Out: its block (chunkBlock.h); then, for a fine one, or all, pos, phys, idx, tk, { numbers in pos, triangles, layout.cpp's st }, the index's start and list, and its normals (all)
static bool placed_(double& a, double bytes) { const double at = a; a = 0; if (at == 0) return bytes <= 0; const int k = (int)(at / 1099511627776.0); const double o = at - k * 1099511627776.0; if (k < 1 || k > 3 || !(bytes >= 0)) return false; const double n = k == 1 ? jN : extN(k - 2), b = k == 1 ? (double)(uptr)jIn : k - 2 < jM ? (double)jX[k - 2].at : 0; if (o + bytes > n) return false; a = b + o; return true; }
static int chunkJob() {
  if (!slots("8") || many(0) != sizeof(laid::Job) / 8 + 1) return bad("a chunk's job cut short"); if (LENT && extN(0)) { u8* f = anew<u8>(extN(0) + 16); f += -(uptr)f & 15; memcpy(f, ext<u8>(0), extN(0)); jX[0].at = (uptr)f; } /* (unpacked where it lies) */ laid::Job& j = *laid::layoutJob(); memcpy(&j, in<double>(0), sizeof j); const bool all = in<double>(0)[sizeof(laid::Job) / 8] != 0; const double R = j.nRuns, J = j.nJ, lat = j.ni * j.nj, el = j.eLen * 4;
  if (!(R >= 0 && R < 1e6 && J >= 0 && J < 1e6 && j.nP >= 0 && j.nE >= 0 && j.nE0 >= 0 && j.nE0 <= j.nE && lat > 0 && lat < 1e8)) return bad("a chunk whose counts are broken");
  bool ok = placed_(j.rk, R * 8) && placed_(j.rn, R * 2) && placed_(j.r0, R * 12); double np = 0; if (ok) for (int i = 0; i < (int)R; i++) { const int n = ((const u16*)(uptr)j.rn)[i]; ok &= n > 0; np += n; } if (!ok) return bad("a chunk's file cut short");
  ok = placed_(j.rd, (np - R) * 4) && placed_(j.rh, 0) && placed_(j.jx, J * 16) && placed_(j.jg, J * 4) && placed_(j.eg, 0) && placed_(j.jp, j.jp != 0 ? J : 0) && placed_(j.su, j.su != 0 ? R * 8 : 0); double* const side[] = {&j.eW, &j.eE, &j.eS, &j.eN}; for (double* p : side) ok = ok && placed_(*p, *p != 0 ? el : 0);
  ok = ok && placed_(j.G, lat * 4) && placed_(j.trig, 4096) && placed_(j.clR, j.clR != 0 ? j.cln * 4 : 0); if (!ok) return bad("a chunk's file cut short");
  ok = placed_(j.PX, j.nP * 4) && placed_(j.PZ, j.nP * 4) && placed_(j.kinds, j.nP * 4) && placed_(j.E, j.nE * 12) && placed_(j.ks, j.nKS * 4) && placed_(j.kf, j.nKF * 8) && placed_(j.bis, j.nBis * 8) && placed_(j.walls, j.nW * 4); if (!ok) return bad("a chunk's baked points cut short");
  { const i32 *E = (const i32*)(uptr)j.E, *k = (const i32*)(uptr)j.ks, *f = (const i32*)(uptr)j.kf, *b = (const i32*)(uptr)j.bis; const u32 n = (u32)j.nP; for (int e = 0; e < (int)j.nE; e++) ok &= (u32)E[e * 3] < n && (u32)E[e * 3 + 1] < n; for (int e = 0; e < (int)j.nKS; e++) ok &= (u32)k[e] < n; for (int e = 0; e < (int)j.nKF; e++) ok &= (u32)f[e * 2] < n; for (int e = 0; e < (int)j.nBis * 2; e++) ok &= (u32)b[e] < n; if (!ok) return bad("a chunk's baked points are broken"); }
  if (!laid::layoutRun()) return why(JOB_CANT, "nothing to mesh by here"); laid::layoutPack(j.x0, j.z0, j.size); packed(); if (j.fine == 0 && !all) return JOB_DONE;
  const iptr* O = laid::OUT; auto put = [&](int s, int size, bool sh) { one((const void*)O[s * 2], (i32)O[s * 2 + 1] * size, sh); }; put(0, 4, true); put(1, 4, true); put(3, 4, true); put(4, 1, true); i32* I = anew<i32>(10); I[0] = (i32)O[1]; I[1] = (i32)O[9]; memcpy(I + 2, (const void*)O[14], 32); one(I, 40); put(8, 4, true); put(9, 4, true); if (all) put(2, 4, false); return JOB_DONE;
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

// ---- JOB_NET, JOB_TILE, JOB_RAIL: roads.h's arrays, a slot each (roadTiles.h packs the first two). Out: roads.h packAnswer's block; a rail's: 8, 16, 24: ballast, coarse, steel (positions, normals, at + 5 the index, + 6 { box, middle, radius })
static int asksOf(const double* q, int n) { one(q, n * 24); return JOB_ASKS; }
// (as many of each as the counts among them say: what the numbers mean beyond that, which point a line leads to, is the page's own work)
static bool roadCounts(int kind) {
  if (kind == JOB_RAIL) { i64 n = 0; const i32* I = in<i32>(1); if (many(0) < 3 || many(1) % 2) return false; for (int k = 0; k < many(1); k += 2) { if (I[k] < 1) return false; n += I[k] * 2; } return n <= many(2); }
  if (kind == JOB_TILE) {
    const int nr = many(1) / 6; const i32 *I = in<i32>(1), *J = in<i32>(7); i64 p = 0, j = 0, s = 0, d = 0, k = 0; if (many(0) < 7 || many(1) % 6 || many(2) < nr * 5 || many(7) % 2 || many(15) % 2) return false;
    for (int q = 0; q < nr; q++, I += 6) { const Road r = {I[0], I[1], I[2], I[3], I[4], I[5]}; if (r.n < 0 || r.nj < 0 || r.nsk < 0) return false; p += r.n; j += r.nj; s += r.nsk; } for (int q = 0; q < many(7); q += 2, J += 2) { if (J[0] < 0 || J[1] < 0) return false; d += 4 + J[0] * 2; k += J[1]; }
    return p * 3 <= many(3) && p <= many(4) && j * (i64)(sizeof(Jn) / 8) <= many(5) && s * 4 <= many(6) && d <= many(8) && k <= many(9); }
  const int nr = many(1) - 1; if (nr < 0 || many(0) < (many(12) ? 4 : 3) || many(7) != nr + 1 || many(5) < nr || many(6) < nr || many(4) < nr * 3 || many(8) % 2 || many(9) % 2 || many(10) != many(11) * 4 || many(12) != many(13)) return false;
  const i32 *st = in<i32>(1), *js = in<i32>(7), *jp = in<i32>(8); if (st[0] < 0 || js[0] < 0) return false; for (int k = 0; k < nr; k++) { if (st[k + 1] < st[k] || js[k + 1] < js[k]) return false; } const int np = many(12) ? many(12) : many(2) / 2; if (st[nr] > np || st[nr] > many(3) || js[nr] > many(8) / 2) return false;
  for (int k = 0; k < nr; k++) for (int q = js[k]; q < js[k + 1]; q++) if (jp[q * 2] < 0 || jp[q * 2] >= st[k + 1] - st[k]) return false; return true;
}
static int roadsJob(int kind) {
  if (!slots(kind == JOB_NET ? "8481814444484400" : kind == JOB_TILE ? "8488188484484484" : "8480000000000000") || !roadCounts(kind)) return bad("a road job cut short"); const int nk = extN(1) / 8; if (extN(0) != (u32)nk * 24) return bad("heights that aren't those asked for");
  iptr* P = azero<iptr>(20); i32* N = azero<i32>(20); for (int q = 0; q < 16; q++) { P[q] = (iptr)in<u8>(q); N[q] = many(q); } P[16] = (iptr)ext<u8>(0); N[16] = nk * 3; P[17] = (iptr)ext<u8>(1); N[17] = nk; atHome = false;
  if (roadRun(kind - JOB_NET, P, N, kind != JOB_NET && JG.on)) return asksOf(askNew.p, askNew.n / 3); packAnswer(kind == JOB_NET ? 0 : 1); packed(); return JOB_DONE;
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
    const int s = 1 + k * 5; const i32 *n = in<i32>(s), *st = in<i32>(s + 1); i32* t = T_ + k * 5; if (many(s) != (grass ? 10 : 13) || n[2] < 0 || n[3] < 0 || (n[2] && n[3] && (many(s + 1) != n[2] * n[3] + 1 || st[n[2] * n[3]] * 3 > many(s + 2))) || (i64)n[6] * n[7] > many(s + 3) || many(s + 4) != (grass ? 12 : n[11] * 4) || (!grass && many(1 + m * 5) != m)) return bad("a cell cut short");
    areset(); iptr* at = azero<iptr>(9); const float* rd = in<float>(s + 2); const u8* cov = in<u8>(s + 3); const double* X = in<double>(s + 4);
    if (grass) { t[0] = woods::grassCell(n, X, st, rd, cov, at) ? 1 : -1; t[4] = oFn; if (t[0] > 0) { for (int q = 0; q < 3; q++) { t[1 + q] = (i32)at[q * 3 + 2]; keepF((const float*)at[q * 3], t[1 + q] * 12); } for (int q = 0; q < 3; q++) keepF((const float*)at[q * 3 + 1], 6); } else t[1] = t[2] = t[3] = 0; continue; }
    const auto* o = JG.tile((n[8] + 0.5) * 275, (n[9] + 0.5) * 275); double q[5]; if (o) { q[0] = o->x0; q[1] = o->z0; q[2] = o->st; q[3] = o->n; q[4] = o->segs; } t[0] = woods::woodsCell(n, far[k], X, st, rd, cov, q, o ? o->H : 0, at); t[1] = (i32)at[1]; t[2] = (i32)at[2]; t[3] = t[0] > 0 ? keepF((const float*)at[0], t[0] * 6) : oFn; t[4] = 0;
  }
  areset(); i32* o = anew<i32>(m * 5 + 1); memcpy(o, T_, m * 20); oB = {}; oP = {}; one(o, m * 20); one(oF, oFn * 4); return JOB_DONE;
}

// ---- New York. An answer: cityOut.h's list, an array's address in it now { which buffer * 65536 + how far in }; four numbers or cityStream.h's counts; the arrays (the small ones many to a buffer)
static const char* const CITY_WHY[] = {"", "it needs the street lines", "a tile's records weren't sent", "the facade programs' table is full", "a tile's fitted buildings aren't its own (cityFits.js)"};
static int cityBad(const char* s) { return bad("city worker: ", s); }
static void cityAnswer(const double* I, int ni) {
  static const u8 Z[] = {1, 1, 2, 2, 4, 4, 4, 8}; const int SMALL = 512, SLAB = 16384; double* D = (double*)nyc::cityOut(); const int nT = nyc::taN; i32* L = nyc::taAt; one(D, nyc::cityOutN() * 8); one(I, ni * 8);
  struct S { const void* p; i32 b, at; }; Vec<S> s; int slab = -1, so = 0; Vec<i32> big; // (pieces of one buffer lie together: a buffer is opened, then filled)
  for (int k = 0; k < nT; k++) { double* q = D + L[k]; const i32 b = (i32)q[3] * Z[(int)q[1]]; if (b > SMALL) { big.push(k); continue; } if (slab < 0 || so + b > SLAB) { slab++; so = 0; } s.push({(const void*)(uptr)q[2], b, slab}); q[2] = (2.0 + slab) * 65536 + so; so = (so + b + 7) & ~7; }
  int at = 0; for (int b = 0; b <= slab; b++) { buf(); i32 o = 0; for (; at < s.n && s[at].at == b; at++) { piece(s[at].p, s[at].b, o); o = (o + s[at].b + 7) & ~7; } }
  for (int k = 0; k < big.n; k++) { double* q = D + L[big[k]]; one((const void*)(uptr)q[2], (i32)q[3] * Z[(int)q[1]]); q[2] = (double)(oB.n - 1) * 65536; }
}
// JOB_CITY: 0-2 cityTables' lists, 3-7 cityInit's a, tiles (5 each), 100 m cells (3), masts (4), helipads (2), 8 the facade programs (16 numbers each)
static int cityJob_() {
  if (!slots("448844888") || many(0) < 2 || many(2) != 52 || many(3) != 15 || many(4) % 5 || many(5) % 3 || many(6) % 4 || many(7) % 2 || many(8) % 16) return bad("a city cut short"); const i32* at = in<i32>(0); if (many(0) != nyc::NPAL + 1 || at[nyc::NPAL] != many(1)) return bad("a city's colours cut short");
  cityGone(); cityOn = true; nyc::cityReset(); nyc::cityTables(at, in<i32>(1), in<double>(2)); nyc::cityInit(in<double>(3), in<i32>(4), many(4) / 5, in<i32>(5), many(5) / 3, in<double>(6), many(6) / 4, in<double>(7), many(7) / 2); cityLean = in<double>(3)[13] != 0; nyc::cityReset(); if (many(8)) nyc::cityPrograms(in<double>(8), many(8) / 16); return JOB_DONE;
}
// JOB_LOW, JOB_TALL: 0 { tile, its low ones' first word, a patch, stand on the layout's surface, street lines are sent }, 1 { the lines' set back; a tall group's middle; the patch's 8 }, 2 the records sent { tile, first word, words, first byte of its fits, bytes }, 3 their
// words, 4 their fits, 5 facade programs, 6 the street lines (10 numbers each), 7 a tall group's records (5 each), 8 their tapes. Out: cityOut.h k_job; { facade programs there were before }
static int buildJob(bool tall) {
  if (!slots("484218888") || many(0) != 5 || many(1) != 11 || many(2) % 5 || many(5) % 16 || many(6) % 10 || many(7) % 5) return bad("a city job cut short"); if (!cityOn) return cityBad("no city here"); const i32 *I = in<i32>(0), *R = in<i32>(2); const double* D = in<double>(1); const int nt = nyc::CT.nt; if (!tall && (u32)I[0] >= (u32)nt) return cityBad("no such tile");
  for (int k = 0; k < many(2); k += 5) if ((u32)R[k] >= (u32)nt || R[k + 1] < 0 || R[k + 2] < 0 || (i64)R[k + 1] + R[k + 2] > many(3) || R[k + 3] < 0 || R[k + 4] < 0 || (i64)R[k + 3] + R[k + 4] > many(4)) return cityBad("records cut short"); const double* Q = in<double>(7); for (int k = 0; k < many(7); k += 5) if (!(Q[k + 1] >= 0 && Q[k + 1] < nt && Q[k + 3] < many(8))) return cityBad("a tall group cut short");
  cityUsed = 1; for (int k = 0; k < many(2); k += 5) { const i32 *r = R + k; if (nyc::CT.t[r[0]].rec) continue; /* (sent again with its heights: they are in) */ void* p = nyc::cityKeep(r[2] * 2); memcpy(p, in<u16>(3) + r[1], r[2] * 2); if (!nyc::cityRecords(r[0], (const u16*)p, r[2])) return cityBad("a tile's records cut short"); if (r[4]) { p = nyc::cityKeep(r[4]); memcpy(p, in<u8>(4) + r[3], r[4]); nyc::cityFits(r[0], (const u8*)p, r[4]); } }
  nyc::cityReset(); if (many(5)) nyc::cityPrograms(in<double>(5), many(5) / 16); double* fac = anew<double>(1); fac[0] = nyc::facN; nyc::cityReset(); nyc::cityPatch(D + 3, I[2], I[3]);
  if (I[4]) { const int n = many(6) / 10; double* s = (double*)nyc::cityStreets(n); if (n) memcpy(s, in<double>(6), n * 80); nyc::cityStreetsIn(s, n, D[0]); } else nyc::cityNoStreets();
  nyc::cityJobReset(); int s = tall ? nyc::cityFootTall(Q, many(7) / 5, in<double>(8), D[1], D[2]) : nyc::cityFootLow(I[0], I[1]);
  if (s == 1) return !tall && !I[4] ? cityBad("a tile fitted to the new streets asked for the old") : why(JOB_CANT, "record ", nyc::cityMissed() < 0 ? "-1" : "", nyc::cityMissed(), " (a tape it can't follow)"); if (s) return cityBad(CITY_WHY[s]);
  // (the layout's surface: none is an answer where there's ground; the World's: none here is asked for)
  const int nl = nyc::cityLyN(), nw = nyc::cityWpN(), nh = extN(1) / 8; const double *ly = nyc::cityLyPts(), *wp = nyc::cityWpPts(), *h = ext<double>(1); double *hy = (double*)nyc::cityJob(nl * 8), *hw = (double*)nyc::cityJob(nw * 8); Vec<double> ask; int a = 0;
  auto want = [&](double x, double z, int what) { if (a < nh) return h[a++]; a++; ask.push(x); ask.push(z); ask.push(what); return NONE_H; };
  for (int k = 0; k < nl; k++) hy[k] = JG.on ? laidAt(ly[k * 2], ly[k * 2 + 1]) : want(ly[k * 2], ly[k * 2 + 1], ASK_LAID); for (int k = 0; k < nw; k++) { hw[k] = JG.on ? groundOf(wp[k * 2], wp[k * 2 + 1]) : NONE_H; if (!(hw[k] == hw[k])) hw[k] = want(wp[k * 2], wp[k * 2 + 1], ASK_WORLD); }
  if (ask.n) return nh ? cityBad("heights that aren't those asked for") : asksOf(ask.p, ask.n / 3); if (a != nh) return cityBad("heights that aren't those asked for");
  nyc::taN = 0; s = nyc::cityBuild(hy, hw); if (s == 1) return why(JOB_CANT, "a tape it can't follow"); if (s) return cityBad(CITY_WHY[s]); cityAnswer(fac, 1); return JOB_DONE;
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
  areset(); oB = {}; oP = {}; oWhy[0] = 0; jIn = in_; jN = (i32)n; jX = x; jM = m; jKeep = false; cityUsed = 0; xKeep = m > 0 ? (bool*)halloc((u32)m) : 0; if (xKeep) memset(xKeep, 0, (u32)m); GND.li = 1e300; GND.last = 0; for (int q = 0; q < JG.chunks.n; q++) if (Chunk* c = JG.chunks.p[q].c) c->lk = -1; // (a job's answer doesn't hang on the one before: the triangle found last is forgotten)
  int r; if (n > 0x7fffffff || m < 0 || (uptr)in_ & 7) r = bad("not a job"); else switch (kind) {
    case JOB_GROUND: r = groundJob(); break; case JOB_CHUNK: r = chunkJob(); break; case JOB_SQUARE: r = squareJob(); break; case JOB_NET: case JOB_TILE: case JOB_RAIL: r = roadsJob(kind); break; case JOB_WOODS: r = woodsJob(); break; case JOB_CELLS: r = cellsJob(false); break; case JOB_TUFTS: r = cellsJob(true); break;
    case JOB_CITY: r = cityJob_(); break; case JOB_LOW: r = buildJob(false); break; case JOB_TALL: r = buildJob(true); break; case JOB_FAR: r = farJob_(); break; case JOB_RELIEF: r = reliefJob(); break; default: r = bad("no such kind of job"); }
  if (r == JOB_CANT || r == JOB_BAD) { oB = {}; oP = {}; } return r;
}
EX(jobAnswer) const JobOut* jobAnswer() { jOut = {oB.n, oP.n, oB.p, oP.p, oWhy}; return &jOut; }
EX(jobOver) void jobOver() {
  if (cityUsed) nyc::cityDone(cityUsed - 1); cityUsed = 0; if (!LENT) { if (!jKeep) hfree((void*)jIn); for (int k = 0; k < jM; k++) if (!xKeep[k]) hfree((void*)jX[k].at); hfree(jX); } hfree(xKeep); xKeep = 0; jIn = 0; jX = 0; jM = 0; hfree(oF); oF = 0; oFn = oFc = 0; oB = {}; oP = {}; jOut = {}; atrim();
}
EX(jobPacks) int jobPacks() { return farPacks.n; } // (tests: far groups held)
EX(jobChunksIn) int jobChunksIn() { return JG.in; } // (and the layout's chunks this module has copies of)
