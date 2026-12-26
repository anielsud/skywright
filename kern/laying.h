// The baked layout's chunks in play: which are wanted (stream.h), their files asked for, their meshes given to the workers to make, taken in, drawn (chunks.h) and let go of, a call a frame. src/layout/runtime.js
// is the page's side: the files' bytes, the materials, what physics reads of a fine chunk (arrays the workers are given too), and whoever listens. It lives as long as its Layout, in the session's memory: the World
// is still being built round it when the first meshes come.
//   a chunk    held from when its file is asked for (or was in hand: fetched with the place) till it is DROP_D off; what is asked for and comes for one let go meanwhile is dropped (uid)
//   meshes     fine and coarse, asked for (stream.h ask) as its file is in; given out in stream.h's order, a few a worker (depth), the least loaded first (queue.h); a fine one from the bake's points,
//              which must be of today's ground (mg: the natural ground's hash). A stored file that is missing, or isn't this game's, is said (DL_LOST: the page stops the load); nothing is made in its stead
//   the first view   from begin() till the ring round the start is fine and the rest of what is in reach drawn, or EAGER ms: what comes is drawn at once. Then within the frame's share of time (queue.h Budget),
//              one of what is laid together again a frame
//   the edge   where the layout ends its ground is today's (edges)
#pragma once
#include "door.h"
#include "headJson.h"
#include "chunks.h"
#include "squareRun.h"
#include "here.h"
namespace game {
enum { DL_HAND, DL_FETCH, DL_NEW, DL_NATURAL, DL_PLACE, DL_YIELD, DL_FLYING, DL_POST, DL_LOST, DL_ON, DL_IN, DL_OFF, DL_LEFT, DL_SEND, DL_MOVED, DL_STAT }; // (runtime.js, in its order)
enum { SAY_QUEUE, SAY_HOLD, SAY_APPLY, SAY_WHY }; // (DL_STAT's: for the pool's account of its jobs; WHY: whether a fine one was made from the bake's points, W_BAKED or W_GROUND)
enum { W_BAKED, W_GROUND, W_KEY, W_LOST, W_NONE, W_MG, W_NO_PM, W_FORMAT }; // (GROUND: a chunk of only ground: it has no points; else what is wrong with a stored file, which DL_LOST says: made by another game's mesh code or for another grid, can't be fetched, isn't there, for other ground, not in the index, of another format)
struct Laying {
  static constexpr double FINE_D = 900, LOAD_D = 2500, EAGER = 10000, FRAME_MS = 6, MERGE_WAIT = 1000, LATE = 250, EDGE_STEP = 4, LAT_PAD = 56, WAIT = 1500; static const int TRIES = 3;
  enum { HAS_FILE = 1, HAS_PTS = 2, IS_CLIFF = 4 }; // (what the index says of a chunk: a file of its own; the bake's points; only a cliff's: cliff.js)
  struct Edge { double ax, az, bx, bz, hw; };
  struct One { i32 uid; u8 st, want, on, cliff, fail, hadPts, zone, is; u8 *file, *pts; u32 nFile, nPts, mg; Edge* edge; i32 nEdge; u8 tries[2]; }; // (edge: its streets, a piece at a time, once a lamp has asked: edgeAt; st: 1 its file on the way, 2 in; want: its meshes to be asked for as it comes; on: physics stands on it; fail: what is wrong with its points: W_*; zone: of the first view, 1 the ring, 2 the rest)
  struct Job { i32 n, k, uid, lv; }; struct Again { i32 k, what, uid; double at; }; struct Came { i32 id, k, uid, lv; double t; u8* b; }; // (Came: a mesh to be taken in; id: what the page has the rest of it under; t: when it came, NaN: just now)
  struct Cliff { double x0, z0, sp, f, q, size; i32 sub, n, lv; const i32* K; const i16* D; }; // (cliff.js decodeCliff's; lv: 1 low, 2 full; 0 none)
  struct Natural { double x0, z0, sp, f, wl, water; float* G; i32 n; };
  struct Stats { double t0, earlyMs, earlyOff, earlyRing, ring, view, ringMs, viewMs, meshed, workMs, loadMax, mainMax, over, backlog, coarse, coarseFrames, frames, chunks, dropped, baked, live, looked; };
  Stream* s; Chunks* c; squares::Going* sq; queue::JobQueue* q; queue::Budget* fb; One* C; i32 who, gen, nW, own, uids, busy, loading, nHeld, sqVer; u32 ver; Row<i32> order, soon; Row<Job> jobs; Row<Came> done; Row<Again> late; Cliff cl; Natural nat; Stats st;
  bool began, mats, placing, walls, fades, step, giving, hold, gone, yields, hasEarly; double camX, camZ, mergeWait, earlyT, earlyX, earlyZ, skew, cost[2], stage[6]; u8* handed; u32 nHanded; // (late: files that didn't come, asked for again, TRIES times in all; soon: chunks whose files were in hand as they were wanted: asked for at the call's end; skew, cost: tests: what a drawing and a taking in are made to last)
  double now() const { return p_clock() + skew; }
  double say(int what, double a = 0, double b = 0, double d = 0, double e = 0) { return door(who, what, a, b, d, e); }
  bool has(int i, int j) const { const int k = s->at(i, j); return k >= 0 && s->p[k].is; }
  double far(int k) const { return hyp2(s->cx(k) - camX, s->cz(k) - camZ); }
  int ix(int k) const { return s->i0 + k % s->n; }
  int iz(int k) const { return s->j0 + k / s->n; }

  // ---- files
  void held(int k, int how) { if (!s->p[k].held) s->left++; s->p[k].held = (u8)how; }
  bool hand(int k, int what) { handed = 0; nHanded = 0; return say(DL_HAND, k, what) == 1 && handed; }
  void lost(int k, int what, int why) { say(DL_LOST, k, what, why); } // (what: its file, 1 its points)
  bool keep(One& c1, u8* b, u32 n) { u32 at; if (headOf(b, n, at).num("v") != 3) { hfree(b); return false; } c1.file = b; c1.nFile = n; c1.st = 2; return true; }
  // a chunk wanted: its file from hand, or on its way
  void load(int k, bool want) {
    One& c1 = C[k]; if (c1.st) { if (want) { if (c1.st == 2) soon.push(k); else c1.want = 1; } return; }
    c1.uid = ++uids; c1.st = 1; c1.want = c1.on = c1.cliff = c1.fail = c1.hadPts = c1.tries[0] = c1.tries[1] = 0; nHeld++; say(DL_NEW, k, c1.uid); held(k, 1); points(k);
    if (hand(k, 0)) { if (keep(c1, handed, nHanded)) { held(k, 2); if (want) soon.push(k); } else lost(k, 0, W_FORMAT); return; } c1.want = want; loading++; say(DL_FETCH, k, 0, c1.uid);
  }
  void points(int k) { One& c1 = C[k]; if (!(c1.is & HAS_PTS)) return; handed = 0; nHanded = 0; const double r = say(DL_HAND, k, 1); if (r < 0) { c1.fail = W_KEY; return; } if (r == 1 && handed) { c1.pts = handed; c1.nPts = nHanded; c1.hadPts = 1; return; } s->p[k].wait = 1; loading++; say(DL_FETCH, k, 1, c1.uid); }
  // one has come (b: none: it didn't. how: W_LOST: it may yet; W_NONE, W_KEY: it won't)
  void came(int k, int what, int uid, u8* b, u32 n, int how) {
    if (gone) { hfree(b); return; } One& c1 = C[k]; const bool mine = c1.st && c1.uid == uid; if (mine && !b && how == W_LOST && ++c1.tries[what] < TRIES) { late.push({k, what, uid, now() + WAIT * c1.tries[what]}); return; } loading--;
    if (what) { if (mine) { s->p[k].wait = 0; if (b) { c1.pts = b; c1.nPts = n; c1.hadPts = 1; } else c1.fail = (u8)how; } else hfree(b); if (!loading || s->q.n) pump(); return; }
    bool in = false; if (mine && b) { if ((in = keep(c1, b, n))) held(k, 2); else lost(k, 0, W_FORMAT); } else { hfree(b); if (mine) lost(k, 0, how); } if (!loading) pump(); if (in && c1.want) { c1.want = 0; wants(k); }
  }
  void again() { const double t = now(); for (int i = 0; i < late.n;) { const Again a = late.p[i]; if (t < a.at) { i++; continue; } late.cut(i); if (C[a.k].st && C[a.k].uid == a.uid) say(DL_FETCH, a.k, a.what, a.uid); else loading--; } }
  // its meshes asked for: fine, and coarse where it is further off
  void wants(int k) { ask(k, FINE); if (mats && C[k].st && far(k) >= FINE_D) ask(k, COARSE); }
  void ask(int k, int lv) { if (C[k].st && s->ask(k, lv, now())) pump(); }
  void settle() { for (int i = 0; i < soon.n; i++) { const int k = soon.p[i]; if (C[k].st == 2) wants(k); } soon.n = 0; }

  // ---- given out
  bool eager() const { return !began || (st.viewMs != st.viewMs && now() - st.t0 < EAGER); }
  bool yielding() { return yields && say(DL_YIELD) != 0; } // (the city has groups in view to build: realCity.js)
  double depth() { return giving ? INF : eager() ? 4 : yielding() ? 1 : 2; }
  void pump() {
    if (hold || gone) return;
    while (s->q.n && (!nW || busy < nW * depth())) { double asked; const int r = s->next(giving || (loading && eager()) || yielding(), &asked); if (r < 0) break; make(r >> 2, r & 3, asked); if (gone) return; }
  }
  bool lifted(int k) const { if (!cl.lv) return false; const double S = cl.size, f = cl.f; const int i = ix(k), j = iz(k); for (int q = 0; q < cl.n; q++) { const double x0 = cl.x0 + cl.K[q * 2] * cl.sp, z0 = cl.z0 + cl.K[q * 2 + 1] * cl.sp; if (i >= fl((x0 - f) / S) && i <= fl((x0 + cl.sp + f) / S) && j >= fl((z0 - f) / S) && j <= fl((z0 + cl.sp + f) / S)) return true; } return false; }
  // (what of the cliffs is over a chunk: cliff.js cliffJob, the lift on the lattice's points over it and one round it)
  float* cliffs(int k, double* o) {
    if (!cl.lv) return 0; const double S = cl.size, f = cl.f; const int i = ix(k), j = iz(k), sub = cl.sub, I0 = (int)fl((i * S - cl.x0) / f) - 1, J0 = (int)fl((j * S - cl.z0) / f) - 1, n = (int)__builtin_ceil(S / f) + 3; float* R = 0;
    for (int q = 0; q < cl.n; q++) {
      const double x0 = cl.x0 + cl.K[q * 2] * cl.sp, z0 = cl.z0 + cl.K[q * 2 + 1] * cl.sp; if (i < fl((x0 - f) / S) || i > fl((x0 + cl.sp + f) / S) || j < fl((z0 - f) / S) || j > fl((z0 + cl.sp + f) / S)) continue; if (!R) R = azero<float>(n * n);
      const int ci = cl.K[q * 2] * sub - I0, cj = cl.K[q * 2 + 1] * sub - J0; const i16* D = cl.D + q * sub * sub; for (int b = 0; b < sub; b++) { const int jj = cj + b; if (jj < 0 || jj >= n) continue; for (int a = 0; a < sub; a++) { const int ii = ci + a; if (ii >= 0 && ii < n) R[jj * n + ii] = (float)(D[b * sub + a] * cl.q); } }
    }
    if (R) { const double v[7] = {1, cl.x0, cl.z0, f, (double)I0, (double)J0, (double)n}; memcpy(o, v, sizeof v); } return R;
  }
  // the ground of a chunk on the layout's outer edge, along the sides nothing of the layout is beside: today's, every EDGE_STEP m (west, east, south, north), and at its corners (NaN: one all of whose chunks are the layout's); cornered: there is one
  void edges(int k, float* side[4], double corner[4], bool& cornered) {
    const double S = s->S, x0 = ix(k) * S, z0 = iz(k) * S; const int n = (int)jround(S / EDGE_STEP) + 1, i = ix(k), j = iz(k); const bool w = has(i - 1, j), e = has(i + 1, j), a = has(i, j - 1), b = has(i, j + 1), open[4] = {!w, !e, !a, !b}; bool any = false; cornered = false;
    const bool full[4] = {w && a && has(i - 1, j - 1), e && a && has(i + 1, j - 1), w && b && has(i - 1, j + 1), e && b && has(i + 1, j + 1)}; for (int q = 0; q < 4; q++) { side[q] = open[q] ? anew<float>(n) : 0; corner[q] = __builtin_nan(""); any |= open[q]; cornered |= !full[q]; } if (!any && !cornered) return;
    OnePlace *const was = placeNow(), *const p = (OnePlace*)(uptr)say(DL_PLACE); turnTo(p); const auto today = [](double x, double z) { double h; int kind; return MAP.on && squares::land(x, z, h, kind) ? h : todayAt(x, z); };
    for (int q = 0; q < 4; q++) if (open[q]) for (int t = 0; t < n; t++) { const double u = t * EDGE_STEP; side[q][t] = (float)(q < 2 ? today(q ? x0 + S : x0, z0 + u) : today(x0 + u, q & 1 ? z0 + S : z0)); }
    for (int q = 0; q < 4; q++) if (!full[q]) corner[q] = today(x0 + (q & 1 ? S : 0), z0 + (q & 2 ? S : 0)); turnTo(was);
  }
  static u32 hashOf(const float* G, int n) { u32 h = 0x811c9dc5; const u32* w = (const u32*)G; for (int i = 0; i < n; i++) { h = (h ^ w[i]) * 0x01000193u; h ^= h >> 15; } return h; } // (meshPack.js gHash)
  // the next mesh to be made, its job put together (jobs.cpp JOB_CHUNK) and given out
  void make(int k, int lv, double asked) {
    One& c1 = C[k]; say(DL_STAT, SAY_QUEUE, lv, now() - asked); hfree(nat.G); nat.G = 0; nat.n = 0; say(DL_NATURAL, k); const bool fine = lv == FINE; const bool baked = fine && c1.pts && nat.G && hashOf(nat.G, nat.n) == c1.mg;
    if (baked) st.baked++; else st.live++; if (fine && c1.is & HAS_PTS && !baked) { lost(k, 1, c1.fail ? c1.fail : W_MG); return; } if (fine) say(DL_STAT, SAY_WHY, lv, baked ? W_BAKED : W_GROUND); if (fine && lifted(k)) c1.cliff = 1;
    areset(); i32 walls[2] = {}; Parcel P; if (!parcel(k, lv, baked, P, walls)) { lost(k, fine, W_NO_PM); return; } const int n = nW ? q->ask(gen, {1, 0, 1000000, 1, -1, 0}, now()) : ++own; if (!n) return; Enclosed* x = anew<Enclosed>(2); x[0] = {(uptr)c1.file, c1.nFile}; x[1] = {(uptr)c1.pts, c1.nPts};
    const Errand o = {nW ? q->worker(n) : -1, n, JOB_CHUNK, k, (uptr)P.b, (uptr)P.at, (uptr)x, (uptr)(baked ? 2 : 1)}; busy++; jobs.push({n, k, c1.uid, lv}); say(DL_POST, (double)(uptr)&o, lv, walls[0], walls[1]); if (baked) drop(k, true);
  }
  void drop(int k, bool pts) { One& c1 = C[k]; if (pts) { hfree(c1.pts); c1.pts = 0; c1.nPts = 0; } else { hfree(c1.file); c1.file = 0; c1.nFile = 0; } }
  // the sines and cosines of the whole degrees, by which streets turn: the ones the bake went by, on any machine (a browser's own differ in the last bit from chip to chip). Made once
  static const double* trig() {
    static double T[512]; static bool made = false; if (made) return T; made = true; for (int q = 0; q < 256; q++) { const double a = (q - 128) * 3.141592653589793 / 180; T[q * 2] = fcos(a); T[q * 2 + 1] = fsin(a); }
    static const i16 OFF[9][2] = {{124, -1}, {150, 1}, {161, 1}, {203, 1}, {311, 1}, {347, -1}, {353, 1}, {362, 1}, {388, -1}}; for (const auto& o : OFF) { i64 b; memcpy(&b, T + o[0], 8); b += o[1]; memcpy(T + o[0], &b, 8); } return T; /* (nine of them a last bit off fcos's and fsin's) */
  }
  // the job's block; false: it can't be made (a chunk with streets whose outlines, or whose edge points, aren't baked). walls: where in its points the walls are, how many numbers
  bool parcel(int k, int lv, bool baked, Parcel& P, i32* walls) {
    static constexpr double PART = 1099511627776.0; const One& c1 = C[k]; const bool fine = lv == FINE; u32 at; const HeadText H = headOf(c1.file, c1.nFile, at); if (!H) return false; const int R = (int)H.num("runs"), na = (int)H.num("na"), jn = (int)H.num("jn"), sp = (int)H.num("sp"), sn = (int)H.num("st"), ap = (int)H.num("ap");
    double* ne; const int nNe = H.at("ne").list(ne); float* side[4] = {}; double corner[4]; bool cornered; if ((R || na) && (fine ? !baked : !nNe)) return false; edges(k, side, corner, cornered);
    double J[74]; int i = 0; const auto put = [&](double v) { J[i++] = v; }; double F[12]; { const auto up = [](double v) { return v > 0 ? v : 0; }; const double B[11] = {R * 8., R * 2., R * 12., up(sp - R) * 4, up(sn - R) * 2, jn * 16., jn * 4., na * 2., (double)na, na * 8., up(ap - na) * 4}; double o = at; for (int q = 0; q < 11; q++) { F[q] = 2 * PART + o; o += (double)(((i64)B[q] + 3) & ~3ll); } F[11] = 2 * PART + o; } // (format.js SPEC)
    double *su, *jp; const int nSu = H.at("su").list(su), nJp = H.at("jp").list(jp), S1 = (int)jround(s->S / EDGE_STEP) + 1; double cj[7] = {}; float* const lift = cliffs(k, cj); int slots = 3 + (nJp > 0) + (nSu > 0) + (lift != 0); for (const float* e : side) slots += e != 0; // (the slots: the job's numbers, then in the order they are named below)
    P.open(slots, sizeof J + jn + nSu * 8 + nat.n * 4 + 4 * S1 * 4 + (lift ? (int)cj[6] * (int)cj[6] * 4 : 0) + 4096); int slot = 0; double* const mine = P.put(slot++, (const double*)0, 73); const auto in = [&](const auto* v, int n) { const double w = PART + P.at; return P.put(slot++, v, n) ? w : 0.; };
    const double x0 = H.num("x0"), z0 = H.num("z0"), size = H.num("size"), g = nat.sp, m = __builtin_ceil(LAT_PAD / g) + 1, latI = fl((x0 - nat.x0) / g) - m, latJ = fl((z0 - nat.z0) / g) - m, lat = __builtin_ceil(size / g) + 2 * m + 1; double pj = 0; if (nJp) { u8* f = azero<u8>(jn); for (int q = 0; q < nJp; q++) f[(int)jp[q]] = 1; pj = in(f, jn); }
    { const double v[] = {x0, z0, size, H.num("city") != 0 ? 1. : 0., H.num("wj") != 0 ? 1. : 0., nat.x0, nat.z0, g, nat.f, nat.wl, nat.water, latI, latJ, lat, lat, fine ? 1. : 0., (double)R, (double)jn, F[0], F[1], F[2], F[3], F[4]}; for (double q : v) put(q); } put(nSu ? in(su, nSu) : 0); put(F[5]); put(F[6]); put(pj); put(in(nat.G, nat.n)); put(F[11]); for (int q = 0; q < 4; q++) put(nNe ? ne[q] : 0);
    if (baked) {
      u32 o; const HeadText T = headOf(c1.pts, c1.nPts, o); const auto where = [&](const char* name) { return 3 * PART + o + T.at(name).num("o"); }; const auto many = [&](const char* name) { return T.at(name).num("n"); };
      put(many("PX")); put(where("PX")); put(where("PZ")); put(where("kinds")); put(many("E") / 3); put(where("E")); put(T.num("nE0")); put(many("kerbSet")); put(where("kerbSet")); put(many("kerbFrom") / 2); put(where("kerbFrom")); put(many("bis") / 2); put(where("bis")); const bool w = (bool)T.at("walls"); put(w ? many("walls") : 0); put(w ? where("walls") : 0); if (w) { walls[0] = (i32)(o + T.at("walls").num("o")); walls[1] = (i32)many("walls"); }
    } else for (int q = 0; q < 15; q++) put(0);
    for (const float* e : side) put(e ? in(e, S1) : 0); put(jround(size / EDGE_STEP) + 1); put(cornered); for (double h : corner) put(cornered ? h : __builtin_nan(""));
    if (lift) { for (double v : cj) put(v); put(in(lift, (int)cj[6] * (int)cj[6])); static const double PLAN[2][3][2] = {{{0, 0}, {0, 0}, {4, 1}}, {{0, 0}, {2, .8}, {1, .6}}}; put(PLAN[fine][cl.lv][0]); put(PLAN[fine][cl.lv][1]); } else for (int q = 0; q < 10; q++) put(0);
    put(in(trig(), 512)); put(6); put(125); put(250); /* (gpuParts.js SPLIT_LEN, SQ_FINE, SQ_BLOCK) */ put(0); memcpy(mine, J, 73 * 8); return true;
  }

  // ---- taken in
  // an answer (id: the job's number, or the page's own for what it did itself: then k, uid, lv; b: what is drawn of it; bad: it couldn't be made: today's ground stays there)
  void answer(int id, u8* b, double ms, bool bad) {
    const double t0 = now(); int q = 0; while (q < jobs.n && jobs.p[q].n != id) q++; if (gone || q == jobs.n) { hfree(b); if (!gone) say(DL_LEFT, id); return; } const Job j = jobs.p[q]; jobs.cut(q); busy--; if (bad) { hfree(b); say(DL_LEFT, id); pump(); return; }
    if (began) { st.meshed++; st.workMs += ms; } const Came r = {id, j.k, j.uid, j.lv, eager() ? __builtin_nan("") : t0, b}; if (eager()) arrive(r); else done.push(r); pump(); note(t0);
  }
  // a worker failed: what it had won't come
  void dead() { for (int i = jobs.n; i--;) if (q->find(jobs.p[i].n) < 0) { jobs.cut(i); busy--; } pump(); }
  void arrive(const Came& r) {
    skew += cost[1]; const double t = now(); if (r.t == r.t) say(DL_STAT, SAY_HOLD, r.lv, t - r.t); if (!C[r.k].st || C[r.k].uid != r.uid) { hfree(r.b); say(DL_LEFT, r.id); return; } got(r.k, r.lv, r.id, r.b); say(DL_STAT, SAY_APPLY, r.lv, now() - t);
  }
  void note(double t0) { if (!began) return; const double ms = now() - t0; if (st.viewMs != st.viewMs) { st.loadMax = hi(st.loadMax, ms); return; } st.mainMax = hi(st.mainMax, ms); if (ms > 50) st.over++; }
  // the page has a mesh for a chunk (id: the rest of it; b: what is drawn; none: tools)
  void got(int k, int lv, int id, u8* b) {
    One& c1 = C[k]; if (!c1.st) { c1.st = 2; c1.uid = ++uids; nHeld++; held(k, 2); } u8* tail = 0; if (b) { const u32 n = inBlock<i32>(b, CB_INFO)[IN_KEPT]; u8* p = (u8*)halloc(n); memcpy(p, b, n); c->put(k, lv, p, c1.cliff); tail = b + n; } if (b) s->p[k].have |= lv; s->dirty = 1;
    const bool first = lv == FINE && !c1.on; if (first) c1.on = 1; ringCheck();
    if (first) { say(DL_ON, k, id); if (b) works(k, b, tail); if (placing) say(DL_IN, k); } else say(DL_LEFT, id); hfree(b); if (gone || !mats) return;
    if (eager()) { const int want = far(k) < FINE_D ? FINE : COARSE; if (lv == want || !s->p[k].shown) show(k, want, lv); } progress();
  }
  // its walls and railways, a bridge's piers down to the ground as it is now, the layout's own with it
  void works(int k, const u8* b, const u8* tail) {
    const int np = countIn(b, CB_PIERS); double* g = 0; if (np) { const double* P = (const double*)(b + ((const i32*)b)[CB_PIERS * 2]); g = (double*)halloc(np / 6 * 8 + 8); OnePlace *const was = placeNow(), *const p = (OnePlace*)(uptr)say(DL_PLACE); turnTo(p); for (int i = 0; i < np / 6; i++) g[i] = gridAt(P[i * 6], P[i * 6 + 1]); turnTo(was); }
    areset(); c->works(k, tail, g, walls); hfree(g);
  }

  // ---- drawn
  void show(int k, int lv, int other) { skew += cost[0]; const bool e = eager(); after(c->show(k, lv, other, !e || say(DL_FLYING) != 0, fades && !e && !step)); }
  // what a call left done: its records on to the renderer, the skirts it wants, the shaders' copy of what is covered
  void after(bool sent) { if (sent) { say(DL_SEND); if (aUsed() > 4u << 20) atrim(); } wanted(); }
  void wanted() {
    if (const int n = c->pts.n / 2) {
      double *T = (double*)halloc(n * 24), *P = T + n; memcpy(P, c->pts.p, n * 16); OnePlace *const was = placeNow(), *const p = (OnePlace*)(uptr)say(DL_PLACE); turnTo(p); for (int i = 0; i < n; i++) T[i] = todayAt(P[i * 2], P[i * 2 + 1]); turnTo(was); areset(); c->told(T); hfree(T);
    }
    if ((u32)s->ver != ver) { ver = (u32)s->ver; say(DL_MOVED); }
  }
  void unload(int k) {
    if (!C[k].st) return; after(c->drop(k)); for (int i = 0; i < done.n;) { if (done.p[i].k != k) { i++; continue; } const Came r = done.p[i]; done.cut(i); hfree(r.b); say(DL_LEFT, r.id); }
    One& c1 = C[k]; say(DL_OFF, k, c1.on); /* (its file still there: whoever is told may read it) */ drop(k, true); drop(k, false); hfree(c1.edge); c1.edge = 0; c1.nEdge = 0; c1.st = c1.on = c1.want = c1.fail = c1.hadPts = c1.cliff = 0; nHeld--; if (began) st.dropped++;
  }

  // ---- the first view
  void ringCheck() { if (!began || st.ringMs == st.ringMs) return; const int nn = s->n * s->n; for (int k = 0; k < nn; k++) if (C[k].zone == 1 && !C[k].on) return; st.ringMs = now() - st.t0; }
  double progress() { if (!began || st.viewMs == st.viewMs || !eager()) return 1; int n = 0; const int nn = s->n * s->n; for (int k = 0; k < nn; k++) if (C[k].zone) n += s->p[k].drawn && (C[k].zone == 2 || C[k].on); if (n < st.ring + st.view) return n / (st.ring + st.view); st.viewMs = now() - st.t0; return 1; }
  double first() { const double p = progress(); return sq ? (p + sq->progress()) / 2 : p; }
  void start(double x, double z) { camX = x; camZ = z; s->x = x; s->z = z; s->vx = s->vz = s->vt = 0; s->sx = s->sz = 1e18; s->dirty = 1; s->window(); }
  // the place's start, about, before the World is built round it: the chunks there whose files are in hand given to the workers now. edge: those on the layout's outer edge, once today's ground is there; else those that aren't
  void early(double x, double z, bool edge) {
    if (!nW || gone) return; start(x, z); giving = hold = true;
    for (int o = 0; o < order.n; o++) { const int k = order.p[o]; const double d = hyp2(s->cx(k) - x, s->cz(k) - z); if (d > LOAD_D || (C[k].is & HAS_FILE && C[k].st != 2 && say(DL_HAND, k, 2) != 1)) continue; bool brink = false; for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) brink |= !has(ix(k) + a, iz(k) + b); if (brink != edge) continue; load(k, false); ask(k, FINE); if (d >= FINE_D) ask(k, COARSE); }
    hold = false; pump(); giving = false; hasEarly = true; earlyT = now(); earlyX = x; earlyZ = z;
  }
  // the flight's start: from now on
  void begin(double x, double z) {
    if (gone) return; start(x, z); st = {}; st.t0 = now(); began = true; st.ringMs = st.viewMs = st.earlyMs = st.earlyOff = __builtin_nan(""); st.looked = -1e9; if (hasEarly) { st.earlyMs = jround(st.t0 - earlyT); st.earlyOff = jround(hyp2(x - earlyX, z - earlyZ)); }
    for (int o = 0; o < order.n; o++) { const int k = order.p[o]; const double d = far(k); C[k].zone = d < FINE_D ? 1 : d <= LOAD_D ? 2 : 0; st.ring += C[k].zone == 1; st.view += C[k].zone == 2; st.earlyRing += C[k].zone == 1 && C[k].st && s->p[k].asked & FINE; } scan(); ringCheck(); progress();
  }
  // which came in reach, and which fell out of it
  void scan() { const int n = s->scan(mats); if (!n) return; i32* L = (i32*)halloc(n * 4); memcpy(L, s->out.p, n * 4); for (int i = 0; i < n && !gone; i++) if (L[i] < 0) unload(~L[i]); else load(L[i], true); hfree(L); }

  // ---- a frame
  double lap(int k, double t) { const double n = now(); stage[k] = n - t; return n; }
  void update(double x, double y, double z, bool stepped, bool here) {
    if (gone) return; skew = 0; const double t0 = now(); step = stepped; if (late.n) again(); camX = x; camZ = z; memset(stage, 0, sizeof stage); if (!began) begin(x, z); if (mats) s->fadeOn(t0); double t = lap(0, t0); if (sq) { sq->run(x, y, z, stepped, here); if (MAP.ver != sqVer) { sqVer = MAP.ver; say(DL_MOVED); } } if (gone) return; t = lap(1, t);
    s->look(x, z, t0); { const bool f = s->squared() && s->fineWindow(); if (s->window() || f) say(DL_MOVED); } scan(); t = lap(2, t);
    // the drawings due, the nearest first, then the meshes that have come, the nearest first: within the frame's share, and at least one of the two
    const int n = mats ? s->due(fades && !step, t0) : 0; i32* L = n ? (i32*)halloc(n * 4) : 0; if (n) memcpy(L, s->out.p, n * 4); int did = 0; pump(); const double B = fb && (n || done.n || c->dirty.n + c->hemDue) ? fb->grant(queue::B_LAYOUT, now(), FRAME_MS, step) : FRAME_MS;
    for (int i = 0; i < n; i++) { if (did && now() - t0 >= B) { s->dirty = 1; break; } if (C[L[i] >> 2].st) show(L[i] >> 2, L[i] & 3, 0); did++; } hfree(L); t = lap(3, t);
    for (int m = 0; done.n && ((!did && !m) || now() - t0 < B); m++) { int b = 0; double bp = INF; for (int i = 0; i < done.n; i++) { const Came& r = done.p[i]; const double p = C[r.k].st ? s->prio(r.k, r.lv) : 0; if (p < bp) { bp = p; b = i; } } const Came r = done.p[b]; done.cut(b); arrive(r); if (gone) return; } const double mt = lap(4, t);
    // (what is laid together again, the squares and the skirts: one a frame in flight, and only with time left, unless one has waited MERGE_WAIT; else all at once)
    const bool all = step || eager(); int joined = 0; const auto may = [&]() { if (all) return true; if (joined) return false; if (mt - t0 < B) return true; if (mergeWait != mergeWait) mergeWait = mt; return mt - mergeWait >= MERGE_WAIT; }; const auto did1 = [&]() { joined++; mergeWait = __builtin_nan(""); }; const auto waits = [&]() { if (mergeWait != mergeWait) mergeWait = mt; };
    const double tn = now(); for (int i; (i = c->due(tn)) >= 0;) { if (!may()) { waits(); break; } after(c->join(i, tn)); did1(); } if (mats && c->hemsDue(now())) { if (may()) { after(c->hems(now())); did1(); } else waits(); } lap(5, mt);
    progress(); if ((st.viewMs == st.viewMs || !eager()) && mats) { st.frames++; if (!(t0 - st.looked < LATE)) { st.looked = t0; double o[2]; s->late(t0, o); st.backlog = hi(st.backlog, o[0]); st.coarse = hi(st.coarse, o[1]); if (o[1] > 0) st.coarseFrames++; st.chunks = nHeld; } } if (fb) fb->spent(queue::B_LAYOUT, now()); note(t0); settle();
  }

  // ---- asked by the rest of the game
  // the chunks over these boxes made fine first (n of x0, z0, x1, z1), in place of the last call's
  void need(const double* b, int n) { const int nn = s->n * s->n; for (int k = 0; k < nn; k++) s->p[k].need = 0; for (int q = 0; q < n; q++, b += 4) for (int i = (int)fl(b[0] / s->S); i <= (int)fl(b[2] / s->S); i++) for (int j = (int)fl(b[1] / s->S); j <= (int)fl(b[3] / s->S); j++) { const int k = s->at(i, j); if (k >= 0 && s->p[k].is && !C[k].on) s->p[k].need = 1; } }
  // whether every chunk over a box that will be in is in
  bool readyIn(double x0, double z0, double x1, double z1) const {
    if (sq && !squares::inAll(x0, z0, x1, z1)) return false; if (!placing) return true; for (int i = (int)fl(x0 / s->S); i <= (int)fl(x1 / s->S); i++) for (int j = (int)fl(z0 / s->S); j <= (int)fl(z1 / s->S); j++) { const int k = s->at(i, j); if (k < 0 || !s->p[k].is || C[k].on) continue; if (C[k].st || far(k) <= LOAD_D) return false; } return true;
  }
  // of the chunks whose middles are within D: how many have nothing drawn, how many aren't drawn fine
  void lateNow(double x, double z, double D, double* o) const { o[0] = o[1] = 0; const int r = (int)__builtin_ceil(D / s->S), a = (int)fl(x / s->S), b = (int)fl(z / s->S); for (int i = a - r; i <= a + r; i++) for (int j = b - r; j <= b + r; j++) { const int k = s->at(i, j); if (k < 0 || !s->p[k].is || hyp2(s->cx(k) - x, s->cz(k) - z) >= D) continue; if (!s->p[k].shown) o[0]++; else if (s->p[k].shown != FINE) o[1]++; } }

  // the street nearest (x, z) in the chunk there, once it is in, not the ways off the network, within reach of its line: the line's nearest point, the way from it towards (x, z), how far, its half width. False: none
  void streets(One& c1) {
    u32 at; const HeadText H = headOf(c1.file, c1.nFile, at); if (!H) return; const int R = (int)H.num("runs"); const double x0 = H.num("x0"), z0 = H.num("z0"); const u8* p = c1.file + at; const auto four = [](int b) { return (b + 3) & ~3; }; const u8* rk = p; const u16* rn = (const u16*)(p += four(R * 8)); const i32* r0 = (const i32*)(p += four(R * 2)); const i16* rd = (const i16*)(p + four(R * 12));
    Vec<Edge> L; i32 X = 0, Z = 0; for (int i = 0; i < R; i++) { X += r0[i * 3]; Z += r0[i * 3 + 1]; double x = X, z = Z, a = x0 + x / 100, b = z0 + z / 100; for (int s = 1; s < rn[i]; s++, rd += 2) { const double u = x + rd[0], v = z + rd[1], l = hyp2(u - x, v - z) / 100, m = hi(1, __builtin_ceil(l / 24)); for (double q = 1; q <= m; q++) { const double c = x0 + (x + (u - x) * q / m) / 100, d = z0 + (z + (v - z) * q / m) / 100; if (!(rk[i * 8 + 1] & 1)) L.push({a, b, c, d, rk[i * 8 + 2] / 10.}); a = c; b = d; } x = u; z = v; } }
    c1.nEdge = L.n; c1.edge = (Edge*)halloc(L.n * sizeof(Edge) + 8); memcpy(c1.edge, L.p, L.n * sizeof(Edge));
  }
  bool edgeAt(double x, double z, double reach, double* o) {
    const int k = placing ? s->at((int)fl(x / s->S), (int)fl(z / s->S)) : -1; if (k < 0 || !C[k].on || !C[k].file) return false; One& c1 = C[k]; if (!c1.edge) streets(c1); double bd = reach; bool any = false;
    for (int i = 0; i < c1.nEdge; i++) { const Edge& e = c1.edge[i]; if (lo(e.ax, e.bx) > x + bd || hi(e.ax, e.bx) < x - bd || lo(e.az, e.bz) > z + bd || hi(e.az, e.bz) < z - bd) continue; const double ex = e.bx - e.ax, ez = e.bz - e.az, l = ex * ex + ez * ez, t = l ? clampd(((x - e.ax) * ex + (z - e.az) * ez) / l, 0, 1) : 0, px = e.ax + ex * t, pz = e.az + ez * t, d = hyp2(x - px, z - pz); if (!(d < bd)) continue;
      bd = d; any = true; double ll = ::sq(l); if (!ll) ll = 1; double nx = -ez / ll, nz = ex / ll; if ((x - px) * nx + (z - pz) * nz < 0) { nx = -nx; nz = -nz; } o[0] = px; o[1] = pz; o[2] = nx; o[3] = nz; o[4] = d; o[5] = e.hw; } return any;
  }

  void end() {
    gone = true; if (gen) q->end(gen); const int nn = s->n * s->n; for (int k = 0; k < nn; k++) { hfree(C[k].file); hfree(C[k].pts); hfree(C[k].edge); } for (int i = 0; i < done.n; i++) hfree(done.p[i].b); hfree(C); hfree(nat.G); hfree((void*)cl.K); hfree((void*)cl.D); hfree(order.p); hfree(soon.p); hfree(jobs.p); hfree(late.p); hfree(done.p); hfree(this);
  }
};
static int m_edge(double x, double z, double reach) { Laying* L = theLaying(); return L && L->edgeAt(x, z, reach, FL.O); }

// ---- the page's way in (src/layout/runtime.js), in the session's place
// is: a chunk each of s's grid (HAS_*), mg: its natural ground's hash; order: the chunks as the index has them, n of them
EX(lyNew) Laying* lyNew(int who, Stream* s, Chunks* c, squares::Going* sq, const u8* is, const u32* mg, const i32* order, int n, int placing, int walls) {
  Laying* L = (Laying*)halloc(sizeof(Laying)); memset((void*)L, 0, sizeof *L); L->who = who; L->s = s; L->c = c; L->sq = sq; L->placing = placing; L->walls = walls; const int nn = s->n * s->n; L->C = (Laying::One*)halloc(nn * sizeof(Laying::One)); memset((void*)L->C, 0, nn * sizeof(Laying::One)); for (int k = 0; k < nn; k++) { L->C[k].is = is[k]; L->C[k].mg = mg[k]; } for (int i = 0; i < n; i++) L->order.push(order[i]); L->ver = (u32)s->ver; L->sqVer = MAP.ver; L->mergeWait = __builtin_nan(""); return L;
}
// the workers' queue; the materials made: it is to be drawn; the cliffs' detail: v: x0, z0, sp, f, q, size, sub, how many, level; K, D kept from here on
EX(lyWorkers) void lyWorkers(Laying* L, queue::JobQueue* q, int nW) { L->q = q; L->nW = nW; L->gen = q->begin(); }
EX(lyDrawn) void lyDrawn(Laying* L, int fades) { L->mats = true; L->fades = fades; }
EX(lyTrig) const double* lyTrig() { return Laying::trig(); } // (512 of them: chunksk)
EX(lyCliffs) void lyCliffs(Laying* L, const double* v, const i32* K, const i16* D) { L->cl = {v[0], v[1], v[2], v[3], v[4], v[5], (i32)v[6], (i32)v[7], (i32)v[8], K, D}; }
EX(lyYields) void lyYields(Laying* L, int on) { L->yields = on; }
EX(lyHere) void lyHere(Laying* L) { theLaying() = L; } // (the place it is of: whose lamps stand on it)
// answers to what it asked while it was asking: DL_HAND's bytes, DL_NATURAL's heights (from the heap, kept from here on)
EX(lyHand) void lyHand(Laying* L, u8* b, int n) { L->handed = b; L->nHanded = n; }
EX(lyNatural) void lyNatural(Laying* L, double x0, double z0, double sp, double f, double wl, double water, float* G, int n) { L->nat = {x0, z0, sp, f, wl, water, G, n}; }
EX(lyCame) void lyCame(Laying* L, int k, int what, int uid, u8* b, int n, int how) { L->skew = 0; L->came(k, what, uid, b, n, how); }
EX(lyAnswer) void lyAnswer(Laying* L, int id, u8* b, double ms, int bad) { L->skew = 0; L->answer(id, b, ms, bad); }
EX(lyDead) void lyDead(Laying* L) { L->dead(); }
EX(lyGot) void lyGot(Laying* L, int k, int lv, int id, u8* b) { L->skew = 0; L->got(k, lv, id, b); }
EX(lyRun) void lyRun(Laying* L, double x, double y, double z, int step, int here, queue::Budget* fb) { L->fb = fb; L->update(x, y, z, step, here); }
EX(lyEarly) void lyEarly(Laying* L, double x, double z, int edge) { L->skew = 0; L->early(x, z, edge); }
EX(lyBegin) void lyBegin(Laying* L, double x, double z) { L->skew = 0; L->begin(x, z); L->settle(); }
EX(lyPump) void lyPump(Laying* L) { L->skew = 0; L->pump(); }
EX(lyDrop) void lyDrop(Laying* L, int k) { L->unload(k); }
EX(lyWanted) void lyWanted(Laying* L) { L->wanted(); }
EX(lyNeed) void lyNeed(Laying* L, const double* b, int n) { L->need(b, n); }
EX(lyReadyIn) int lyReadyIn(Laying* L, double x0, double z0, double x1, double z1) { return L->readyIn(x0, z0, x1, z1); }
EX(lyLate) const double* lyLate(Laying* L, double x, double z, double D) { static double o[2]; L->lateNow(x, z, D, o); return o; }
EX(lyFirst) double lyFirst(Laying* L) { return L->first(); }
EX(lyReady) int lyReady(Laying* L) { return L->progress() >= 1 && (!L->sq || L->sq->ready()); }
EX(lyEager) int lyEager(Laying* L) { return L->eager(); }
EX(lyEdge) int lyEdge(Laying* L, double x, double z, double reach, double* o) { return L->edgeAt(x, z, reach, o); }
// a chunk's file: where, how long at answer(); one given by hand (tools)
EX(lyFile) const u8* lyFile(Laying* L, int k) { FL.O[0] = L->C[k].nFile; return L->C[k].file; }
EX(lyGive) void lyGive(Laying* L, int k, u8* b, int n) { hfree(L->C[k].file); L->C[k].file = b; L->C[k].nFile = n; }
// tools: a chunk's file had
EX(lyLoad) void lyLoad(Laying* L, int k) { L->load(k, false); }
EX(lyGen) int lyGen(Laying* L) { return L->gen; }
EX(lyCost) void lyCost(Laying* L, double show, double arrive) { L->cost[0] = show; L->cost[1] = arrive; }
// how it stands: what is being made, on its way, waiting to be taken in, waiting to be made; begun; then Stats, and the last frame's stages (ms)
EX(lyState) const double* lyState(Laying* L) { static double o[40]; o[0] = L->busy; o[1] = L->loading; o[2] = L->done.n; o[3] = L->s->q.n; o[4] = L->began; memcpy(o + 5, &L->st, sizeof L->st); memcpy(o + 5 + sizeof L->st / 8, L->stage, sizeof L->stage); static_assert(5 + sizeof(Laying::Stats) / 8 + 6 <= 40); return o; }
EX(lyEnd) void lyEnd(Laying* L) { L->end(); }
}
