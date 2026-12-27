// New York's buildings, built (jobs.cpp calls it): the module keeps the city's records, facade
// programs, density map and street lines, and a job's whole answer lies in its own memory as finished arrays for the page to
// copy out. What each part does and why is written in the JavaScript it was ported from, which the bakes still run and
// tools/test/citykern.js holds this to, bit for bit: cityBuild.js (cityBuild.h, cityMesh.h), setback.js (citySetback.h),
// relief.js (cityRelief.h), tallAssemble.js (cityTall.h), skyline.js (cityFar.h).
//  - No objects a point: flat arrays, taken from arenas that are emptied whole (cityNum.h): J a build's, X any other job's (one can come
//    between a build's two steps), T scratch, K and K2 the city's own.
//  - A building's box and vertex run are worked out as it's written, while its triangles are in the cache; nothing later goes over them.
// in: build.cpp
#include "cityBuild.h"

static constinit Arena X(1 << 20); static uptr outP; static u32 outN;
static void done(const Out& O) { outP = (uptr)O.p; outN = O.n; }
EX(cityOut) uptr cityOut() { return outP; }
EX(cityOutN) u32 cityOutN() { return outN; }
EX(cityKeep) void* cityKeep(u32 n) { return K.get(n + 8); }
EX(cityJob) void* cityJob(u32 n) { return J.get(n + 8); }
EX(cityRoom) void* cityRoom(u32 n) { return X.get(n + 8); }
EX(cityReset) void cityReset() { X.reset(); T.reset(); }
EX(cityJobReset) void cityJobReset() { J.reset(); T.reset(); }

// a build (0) or another job (1) done and its answer copied out: its memory given back, for whoever's job is next
EX(cityDone) void cityDone(int x) { (x ? X : J).drop(); outP = 0; outN = 0; }
// the city gone, or another one next: all its memory given back
EX(cityForget) void cityForget() { Arena* const all[] = {&J, &T, &K, &K2, &RD, &X}; for (Arena* a : all) a->drop(); supL.p = 0; supL.n = supL.cap = 0; supE = 0; supH = 0; supN = supCap = supHn = supHc = 0; ROAD = Roads(); roadsIn = needRoads = lostTile = facFull = false; facN = 0; fill_(&CT, 0, sizeof CT); fill_(&PT, 0, sizeof PT); outP = 0; outN = 0; }

// ---- what the page tells it
// n lists of colours (at: where each starts, one more: the end), the sines and cosines
EX(cityTables) void cityTables(const int* at, const int* c, const double* rt) { for (int i = 0; i <= NPAL; i++) palAt[i] = at[i]; for (int i = 0; i < at[NPAL]; i++) palC[i] = c[i]; for (int i = 0; i < 52; i++) RT[i] = rt[i]; halfInit(); }
// a: x0 z0 tile q water holeX holeZ minA relLv units hatch tanks stair cut farWalls; t: a tile's i, j, first word, tall and low records; d: 100 m cells
EX(cityInit) void cityInit(const double* a, const int* t, int nt, const int* d, int nd, const double* m, int nm, const double* p, int np) {
  CT.x0 = a[0]; CT.z0 = a[1]; CT.T = a[2]; CT.q = a[3]; CT.water = a[4]; CT.hx = a[5]; CT.hz = a[6]; CT.minA = a[7]; CT.relLv = ti(a[8]); CT.units = ti(a[9]); CT.hatch = ti(a[10]); CT.tanks = a[11]; CT.stair = a[12]; CT.cut = a[13]; CT.farW = a[14];
  CT.nt = nt; CT.t = mk0<Tile>(K, nt); int i0 = 1 << 30, i1 = -i0, j0 = i0, j1 = -i0; int ord = 0; for (int k = 0; k < nt; k++, t += 5) { Tile& q = CT.t[k]; q.fitJob = -1; q.ord = ord; ord += t[3]; q.i = t[0]; q.j = t[1]; q.off = t[2]; q.nTall = t[3]; q.nLow = t[4]; if (q.i < i0) i0 = q.i; if (q.i > i1) i1 = q.i; if (q.j < j0) j0 = q.j; if (q.j > j1) j1 = q.j; }
  CT.i0 = i0; CT.j0 = j0; CT.ni = nt ? i1 - i0 + 1 : 0; CT.nj = nt ? j1 - j0 + 1 : 0; CT.at = mk<int>(K, CT.ni * CT.nj + 1); fill_(CT.at, 255, CT.ni * CT.nj * 4); for (int k = 0; k < nt; k++) CT.at[(CT.t[k].i - i0) * CT.nj + CT.t[k].j - j0] = k;
  i0 = j0 = 1 << 30; i1 = j1 = -i0; for (int k = 0; k < nd; k++) { const int *q = d + k * 3; if (q[0] < i0) i0 = q[0]; if (q[0] > i1) i1 = q[0]; if (q[1] < j0) j0 = q[1]; if (q[1] > j1) j1 = q[1]; } CT.d0 = i0; CT.e0 = j0; CT.dn = nd ? i1 - i0 + 1 : 0; CT.dm = nd ? j1 - j0 + 1 : 0; CT.dens = mk0<u16>(K, CT.dn * CT.dm + 1); for (int k = 0; k < nd; k++) CT.dens[(d[k * 3] - i0) * CT.dm + d[k * 3 + 1] - j0] = d[k * 3 + 2];
  CT.nm = nm; CT.m = mk<Mast>(K, nm + 1); for (int k = 0; k < nm; k++) CT.m[k] = {m[k * 4], m[k * 4 + 1], m[k * 4 + 2], m[k * 4 + 3] != 0}; CT.np = np; CT.p = mk<Pad>(K, np + 1); for (int k = 0; k < np; k++) CT.p[k] = {p[k * 2], p[k * 2 + 1]};
}
EX(cityRecords) int cityRecords(int i, const u16* p, u32 n) { Tile& t = CT.t[i]; t.rec = p; t.len = n; u32 o = t.off; for (int r = t.nTall + t.nLow; r > 0 && (o = recEnd(t, o)); r--); if (!o && t.nTall + t.nLow > 0) t.rec = 0; return t.rec != 0; } // (0: not all the tile's: none of them kept)
// a tile's part of the buildings fitted to the new streets (cityFit.h)
EX(cityFits) void cityFits(int i, const u8* p, u32 n) { CT.t[i].fit = p; CT.t[i].fitN = n; }
EX(cityPrograms) int cityPrograms(const double* o, int n) { for (int i = 0; i < n; i++) facade(o + i * FN); return facN; }
EX(cityStreets) void* cityStreets(int n) { RD.reset(); return mk<double>(RD, n * 10 + 1); }
EX(cityStreetsIn) void cityStreetsIn(double* s, int n, double set) { indexSegs(RD, ROAD, s, n, set); roadsIn = true; }
EX(cityNoStreets) void cityNoStreets() { ROAD = Roads(); roadsIn = false; }
EX(cityPatch) void cityPatch(const double* p, int on, int ly) { PT.on = on; PT.lyOn = ly; if (on) { PT.x = p[0]; PT.z = p[1]; PT.cs = p[2]; PT.sn = p[3]; for (int k = 0; k < 4; k++) PT.F[k] = p[4 + k]; } }

// ---- a job's first step: every footprint; the points whose ground it needs (lyPts: the layout's, wpPts: the World's)
static void begin(bool tall) { jobTall = tall; needRoads = lostTile = facFull = fitBad = false; fitJob++; missOrd = -1; ST = Stats(); fill_(&RC, 0, sizeof RC); for (int i = 0; i < NRS; i++) RSr[i] = 0; WORK.index = WORK.tests = WORK.cells = WORK.verts = 0; nItems = nLy = nWp = 0; lyP = wpP = 0; }
static void points() { u32 a = 0, b = 0; for (u32 i = 0; i < nItems; i++) { Item& I = items[i]; if (!I.F.ok || footArea(I.F) < 6) continue; if (PT.lyOn && !I.tp && !I.ft) a += I.F.P.n; if (I.F.np) b += I.F.P.n; } lyP = mk<double>(J, a * 2 + 1); wpP = mk<double>(J, b * 2 + 1);
  for (u32 i = 0; i < nItems; i++) { Item& I = items[i]; if (!I.F.ok || footArea(I.F) < 6) continue; const u32 n = I.F.P.n; if (PT.lyOn && !I.tp && !I.ft) { I.ly = nLy; cp_(lyP + nLy * 2, I.F.P.p, n * 16); nLy += n; } if (I.F.np) { I.wp = nWp; cp_(wpP + nWp * 2, I.F.P.p, n * 16); nWp += n; } } }
static Item* foots; static u32 nFoots;
// 0 done, 1 it needs the street lines, 2 a tile's records weren't sent, 3 the facade programs' table is full, 4 a tile's fitted buildings aren't its own
static int state() { return fitBad ? 4 : needRoads ? 1 : lostTile ? 2 : facFull ? 3 : 0; }
EX(cityFootLow) int cityFootLow(int tile, u32 o) {
  begin(false); Tile& t = CT.t[tile]; jobTile = &t; jobMid = tileMid(t); if (!t.rec) { lostTile = true; return 2; } items = mk<Item>(J, t.nLow + 1); const Fit* fits = fitsOf(t); if (fitBad) return 4;
  for (int r = 0; r < t.nLow; r++) { Item& I = items[nItems]; I = Item(); I.tile = tile; if (fits && fits[t.nTall + r].m) I.ft = fits + t.nTall + r; if (!recEnd(t, o)) { lostTile = true; return 2; } readRec(J, t, o, I.R); o = I.R.next; if (skipped(I.R.P)) continue; if (CT.minA && ab(area(I.R.P)) < CT.minA) break; I.ck = cellKey(I.R.P, 500, &t); footprint(I); nItems++; if (needRoads) return 1; }
  // (the tall ones of the tile fitted to the new streets: their ground floors in steps are drawn with it, cityBuild.h stepped)
  nFoots = 0; if (fits && CT.cut && CT.farW) { const Stats st = ST; bool any = false; for (int r = 0; r < t.nTall && !any; r++) any = fits[r].walk; if (any) { foots = mk<Item>(J, t.nTall + 1); jobTall = true; o = t.off; for (int r = 0; r < t.nTall; r++) { Item& I = foots[nFoots]; I = Item(); I.tile = tile; readRec(J, t, o, I.R); o = I.R.next; if (!fits[r].m || skipped(I.R.P)) continue; I.ft = fits + r; I.top = I.R.top; I.ck = cellKey(I.R.P, 500, 0); footprint(I); if (I.F.ok) nFoots++; } jobTall = false; } ST = st; }
  points(); return state();
}
// recs: per record its first word, its tile, its place in city.bin's order, where its tape starts in tapes (< 0: none), its height
EX(cityFootTall) int cityFootTall(const double* recs, int n, const double* tapes, double cx, double cz) {
  begin(true); jobTile = 0; jobMid = {cx, cz}; items = mk<Item>(J, n + 1);
  for (int r = 0; r < n; r++, recs += 5) { Item& I = items[nItems]; I = Item(); I.tile = ti(recs[1]); Tile& t = CT.t[I.tile]; if (!t.rec) { lostTile = true; return 2; } const Fit* fits = fitsOf(t); if (fitBad) return 4; const int at = ti(recs[2]) - t.ord; if (at < 0 || at >= t.nTall || !recEnd(t, (u32)recs[0])) { lostTile = true; return 2; } if (fits && fits[at].m) I.ft = fits + at; I.top = recs[4]; I.tp = recs[3] >= 0 && !I.ft ? tapeOf(tapes + (u32)recs[3]) : 0; readRec(J, t, (u32)recs[0], I.R); if (skipped(I.R.P)) continue; I.ck = cellKey(I.R.P, 500, 0); footprint(I); nItems++; if (needRoads) { missOrd = ti(recs[2]); return 1; } }
  points(); return state();
}
// (tests, after a first step: the footprints it worked out, as built: { how many numbers; each: its record's first word, through, rings, then each ring: points, x, z each }: tools/test/cityLook.js feet)
EX(cityFeet) const double* cityFeet() { Vec<double> o(J); o.push(0); for (u32 i = 0; i < nItems; i++) { const Item& I = items[i]; if (!I.F.ok) continue; o.push(I.R.o); o.push(I.F.through); o.push(1 + I.F.nh); for (int h = -1; h < I.F.nh; h++) { const Ring R = h < 0 ? I.F.P : I.F.H[h]; o.push(R.n); for (int k = 0; k < R.n; k++) { o.push(R.p[k].x); o.push(R.p[k].z); } } } o.p[0] = o.n; return o.p; }
EX(cityLyN) u32 cityLyN() { return nLy; }
EX(cityWpN) u32 cityWpN() { return nWp; }
EX(cityLyPts) double* cityLyPts() { return lyP; }
EX(cityWpPts) double* cityWpPts() { return wpP; }
EX(cityMissed) int cityMissed() { return missOrd; }

// ---- its second: all of it built. ly, wp: those points' heights (NaN: none there)
static void kindOut(Arena& A, Out& O, const Furn& a, const Furn* b) {
  const u32 na = a.n, n = na + (b ? b->n : 0); float *rec = mk<float>(A, n * 28 + 1), *ex = mk<float>(A, n * 6 + 1); double bb[6] = {INF, INF, INF, -INF, -INF, -INF};
  for (u32 i = 0; i < n; i++) { const Furn& F = i < na ? a : *b; const u32 j = i < na ? i : i - na; float *r = rec + i * 28, *x = ex + i * 6; cp_(r, F.mx + j * 16, 64); const u8 *f = F.fi + j * 4, *p = F.ca + j * 3, *q = F.cb + j * 3; for (int c = 0; c < 4; c++) r[16 + c] = f[c]; for (int c = 0; c < 3; c++) { r[20 + c] = p[c] / 255.0; r[24 + c] = q[c] / 255.0; } r[23] = F.fl[j]; r[27] = 0; cp_(x, F.ex + j * 6, 24); for (int c = 0; c < 3; c++) { bb[c] = lo(bb[c], x[c]); bb[c + 3] = hi(bb[c + 3], x[c + 3]); } }
  double *C = mk<double>(A, 96), sx = 4 / hi(1e-9, bb[3] - bb[0]), sz = 4 / hi(1e-9, bb[5] - bb[2]); for (int k = 0; k < 96; k++) C[k] = k % 6 < 3 ? INF : -INF;
  for (u32 i = 0; i < n; i++) { const float* x = ex + i * 6; const int u = ti(lo(3, flo((((double)x[0] + x[3]) / 2 - bb[0]) * sx))), v = ti(lo(3, flo((((double)x[2] + x[5]) / 2 - bb[2]) * sz))); double* c = C + (u * 4 + v) * 6; for (int k = 0; k < 3; k++) { c[k] = lo(c[k], x[k]); c[k + 3] = hi(c[k + 3], x[k + 3]); } }
  int m = 0; for (int k = 0; k < 16; k++) if (C[k * 6] <= C[k * 6 + 3]) { if (m != k) cp_(C + m * 6, C + k * 6, 48); m++; } O.head(OBJ, k_kind); O.num(n); O.ta(rec, n * 28); O.ta(ex, n * 6); O.nums(bb, 6); O.ta(C, m * 6);
}
static void furnOut(Out& O, const FurnW& F) { O.head(OBJ, k_furn); O.num(F.c.x); O.num(F.c.z); kindOut(J, O, F.box, 0); kindOut(J, O, F.tank, 0); }
static void statsOut(Out& O) {
  if (jobTall) for (u32 i = 0; i < nItems; i++) { const Tape* t = items[i].tp; if (t && ((t->base && !t->usedBase) || t->atr < t->nr || t->atw < t->nw || (t->box && !t->usedBox) || (t->bp && !t->usedBp))) ST.left++; }
  O.head(OBJ, k_stats); O.nums(&ST.cut, sizeof ST / 8); O.nums(RSr, NRS); double c[128]; int n = 0; for (int i = 0; i < 64; i++) if (RC.cells[i]) { c[n++] = i; c[n++] = RC.cells[i]; } O.nums(c, n); O.nums(cols->p, cols->n); O.nums(missV->p, missV->n); O.nums(passV->p, passV->n); O.nums(crownV->p, crownV->n); O.nums(&WORK.index, 4);
}
template <class X_> static void cellOut(Out& O, const W& M, double ck, const Vec<double>& rd, u32 nb, const Vec<double>& foot) { // (nb: where the ground floors of tall buildings start in its list, foot: five numbers each: its first corner, its record, its first vertex, how many, its rank)
  const u32 n = M.n, ni = M.L[0].n; const u32 np = plainN(M.atl, M.L[0].p, ni); X_* I = mk<X_>(J, ni + 8); const u32 *L0 = M.L[0].p, pb = plainN(M.atl, L0 + nb, ni - nb), cb = ni - nb - pb; splitTo(M.atl, L0 + nb, ni - nb, 0, I + np - pb, I + np); splitTo(M.atl, L0, nb, 0, I, I + np + cb); /* (theirs in one piece, the last of the plain and the first of the composed: drawn or not as one, cityDraw.h) */ u8* rk = 0; if (foot.n) { rk = mk0<u8>(J, n + 1); for (u32 k = 0; k < foot.n; k += 6) fill_(rk + (u32)foot.p[k + 3], (int)foot.p[k + 5], (u32)foot.p[k + 4]); } O.head(OBJ, k_lcell); O.num(ck); O.num(M.cx); O.num(M.cz); O.num(n); O.num(ni); O.num(np); bufsOut(J, O, M.pos, M.nor, M.uv, M.col, M.cut ? M.sh : 0, M.atl, rk, n);
  O.ta(I, ni); O.yes(cutCells(M.atl, n)); double d[6]; boxOut(boxV6(M.pos, 0, n), d); O.nums(d, 6); double* oc = mk<double>(J, 96); const B6 b = boxI6(M.pos, I, ni); O.ta(oc, binsK(M.pos, I, ni, 4, b, oc) * 6); O.ta(rd.p, rd.n); if (M.cut) O.objn(k_rd, M.cutN, NCUT); else O.tag(NULL_); O.num(pb); O.num(cb); O.nums(foot.p, foot.n);
}
struct LowCell { double ck; W M; Vec<double> rd, foot; u32 nb; };
// the ground floors of the tile's tall buildings, each into its cell: nothing else of them, nor counted again. In one plane the later, lower one wins, as in its group (cityTall.h stackRanks)
template <class F> static void footsOf(Bld& B, F cellOf) {
  const Stats st = ST; const u32 mv = missV->n, pv = padsV->n; const int np = nPads; int* ord = mk<int>(J, nFoots + 1); for (u32 i = 0; i < nFoots; i++) ord[i] = i; sortS(ord, nFoots, [&](int a, int b) { return foots[a].top > foots[b].top; });
  struct Q { double x0, z0, x1, z1, A; int r; }; Q* q = mk<Q>(J, nFoots + 1); jobTall = B.foot = true; Vec<double> none(J); B.rd = &none;
  for (u32 n = 0; n < nFoots; n++) {
    Item& I = foots[ord[n]]; const Ring P = I.F.P; Q& c = q[n]; c = {INF, INF, -INF, -INF, 0, 0}; for (int k = 0; k < P.n; k++) { c.x0 = lo(c.x0, P.p[k].x); c.x1 = hi(c.x1, P.p[k].x); c.z0 = lo(c.z0, P.p[k].z); c.z1 = hi(c.z1, P.p[k].z); } c.A = (c.x1 - c.x0) * (c.z1 - c.z0);
    for (u32 k = 0; k < n; k++) { const Q& o = q[k]; const double w = lo(c.x1, o.x1) - hi(c.x0, o.x0), d = lo(c.z1, o.z1) - hi(c.z0, o.z0); if (w > 0 && d > 0 && o.r + 1 > c.r && w * d >= 0.5 * lo(c.A, o.A)) c.r = o.r + 1; } if (c.r > 15) c.r = 15;
    if (!I.ft->walk) continue; LowCell* C = cellOf(I.ck); if (!C) break; B.M = &C->M; B.I = &I; const u32 v0 = C->M.n; building(B); if (C->M.n > v0) { const double e[6] = {P.p[0].x, P.p[0].z, (double)I.R.o, (double)v0, (double)(C->M.n - v0), (double)c.r}; C->foot.put(e, 6); }
  }
  jobTall = B.foot = false; ST = st; missV->n = mv; padsV->n = pv; nPads = np;
}
EX(cityBuild) int cityBuild(const double* ly, const double* wp) {
  lyH = ly; wpH = wp; const int fac0 = facN; Out ops(J), occ(J), O(J); ops.room(1 << 14); occ.room(1 << 12); O.room(1 << 12); OP = &ops; OC = &occ; nOps = nOcc = 0; nMasks = nTileS = 0; nPads = 0; Vec<double> cv(J), mv(J), pv(J), wv(J), dv(J); cols = &cv; missV = &mv; passV = &pv; crownV = &wv; padsV = &dv; fill_(maskAt, 0, sizeof maskAt); ops.head(ARR, 0); occ.head(ARR, 0);
  u8* wasDone = mk<u8>(J, CT.nm + 1); for (int i = 0; i < CT.nm; i++) wasDone[i] = CT.m[i].done; FurnW fw; fw.c = jobMid; fw.box.init(J); fw.tank.init(J); Bld B; B.fw = &fw; B.foot = B.split = false; int at[8]; O.head(OBJ, k_job);
  if (!jobTall) {
    LowCell* C = mk<LowCell>(J, 64); int nc = 0; for (u32 i = 0; i < nItems; i++) { Item& I = items[i]; int c = 0; while (c < nc && C[c].ck != I.ck) c++; if (c == nc) { if (nc == 64) return 3; const Pt m = cellMid(I.ck, 500); C[nc].ck = I.ck; C[nc].M.init(J, m.x, m.z, 4096, CT.cut); C[nc].rd = Vec<double>(J); C[nc].foot = Vec<double>(J); nc++; } B.M = &C[c].M; B.rd = &C[c].rd; B.I = &I; const u32 v0 = B.M->n; building(B); if (B.M->n > v0) occluder(B); }
    for (int c = 0; c < nc; c++) C[c].nb = C[c].M.L[0].n;
    if (nFoots) footsOf(B, [&](double ck) -> LowCell* { int c = 0; while (c < nc && C[c].ck != ck) c++; if (c == nc) { if (nc == 64) return 0; const Pt m = cellMid(ck, 500); C[nc].ck = ck; C[nc].M.init(J, m.x, m.z, 4096, CT.cut); C[nc].rd = Vec<double>(J); C[nc].foot = Vec<double>(J); C[nc].nb = 0; nc++; } return C + c; });
    if (state()) goto failed; O.tag(NULL_); O.tag(NULL_); O.head(ARR, nc); for (int c = 0; c < nc; c++) if (C[c].M.n > 65535) cellOut<u32>(O, C[c].M, C[c].ck, C[c].rd, C[c].nb, C[c].foot); else cellOut<u16>(O, C[c].M, C[c].ck, C[c].rd, C[c].nb, C[c].foot); if (nc) furnOut(O, fw); else O.tag(NULL_); O.tag(NULL_); O.tag(NULL_); O.tag(NULL_); O.num(nItems);
  } else {
    W M; Vec<double> rd(J); u32 pts = 0; for (u32 i = 0; i < nItems; i++) pts += items[i].F.P.n; M.init(J, jobMid.x, jobMid.z, 16384 + pts * 12, CT.cut); M.far = CT.cut && CT.farW; Vec<float> prm(J, nItems * FNP); Vec<int> rings(J, nItems * 3), edges(J, pts * 2), tix(J, nItems); Vec<i16> pp(J, pts * 2); Vec<u8> str(J, pts); Vec<int> fix(J, 64); PK = {&prm, &rings, &edges, &tix, &fix, &pp, &str, 0}; Vec<double> feet(J);
    TB* tb = mk<TB>(J, nItems + 1); TCell* C = mk<TCell>(J, nItems + 1); int nc = 0; double lv[3], flv[3]; int li = 0; B.M = &M; B.rd = &rd; M.growI(&M.F, 4096);
    for (u32 i = 0; i < nItems; i++) { Item& I = items[i]; TB& b = tb[i]; int c = 0; while (c < nc && C[c].ck != I.ck) c++; if (c == nc) { C[nc] = TCell(); C[nc].ck = I.ck; C[nc].ord = nc; nc++; } C[c].n++; b.cell = c; while (li < 3 && I.top < LEVELS[li]) { lv[li] = M.L[0].n; flv[li++] = M.F.n; }
      b.a = M.L[0].n; b.top = I.top; curCell = c; B.I = &I; const u32 v0 = M.n; const int r0 = PK.n; building(B); if (B.split) { bool had = false; for (u32 k = 0; k < feet.n && !had; k++) had = feet.p[k] == I.ck; if (!had) feet.push(I.ck); } if (M.n > v0) occluder(B); b.e = M.L[0].n; const u32* q = M.L[0].p; u32 l = 0xffffffffu, h = 0; BoxV bx; for (u32 k = b.a; k < b.e; k++) { const u32 v = q[k]; l = v < l ? v : l; h = v > h ? v : h; bx.add(M.pos + v * 3); } b.v0 = l; b.v1 = h; b.box = bx.get(); b.f0 = b.f1 = 0; b.w0 = 0xffffffffu; b.w1 = 0; b.fbox = NOBOX;
      if (M.far) { u32 f[2]; M.farEnd(b.a, f); b.f0 = f[0]; b.f1 = f[1]; l = 0xffffffffu; h = 0; BoxV fx; q = M.F.p; for (u32 k = f[0]; k < f[1]; k++) { const u32 v = q[k]; l = v < l ? v : l; h = v > h ? v : h; fx.add(M.pos + v * 3); } b.w0 = l; b.w1 = h; b.fbox = fx.get(); if (B.split) b.box = join(b.box, b.fbox); /* (its ground floor, drawn with its low tile) */ }
      if (PK.n > r0 && (float)I.top >= 35) { double s = 0; for (int k = 0; k <= I.F.nh; k++) s += rings[(ti(prm[r0 * FNP + 22]) + k) * 3]; /* (a street wall in steps has a copy of its own, four corners: cityFar.h) */ { const u8* w = str.p + rings[ti(prm[r0 * FNP + 22]) * 3 + 1]; const int n = rings[ti(prm[r0 * FNP + 22]) * 3]; int k = 0; for (int i = 0; i < n; i++) k += w[i] == 2; s += 4 * k; } C[c].np += s; C[c].nr++; } }
    if (state()) goto failed; while (li < 3) { lv[li] = M.L[0].n; flv[li++] = M.F.n; } for (int c = 0; c < nc; c++) { C[c].b = mk<int>(J, C[c].n + 1); C[c].n = 0; } for (u32 i = 0; i < nItems; i++) { TCell& c = C[tb[i].cell]; c.b[c.n++] = i; }
    O.head(OBJ, k_M); O.num(M.cx); O.num(M.cz); O.num(M.n); if (M.n) { const bool far = M.far; M.far = false; for (u32 k = 0; k < fix.n; k++) edges.p[fix.p[k]] += M.L[0].n; assembleTall(J, O, M, tb, nItems, C, nc, lv, flv, far, feet.p, feet.n); } else O.tag(NULL_); O.tag(NULL_); if (nItems) furnOut(O, fw); else O.tag(NULL_);
    O.ta(rd.p, rd.n); O.head(OBJ, k_pk); O.ta(prm.p, prm.n); O.ta(rings.p, rings.n); O.ta(pp.p, pp.n); O.ta(str.p, str.n); O.ta(edges.p, edges.n); O.num(PK.n); O.ta(tix.p, tix.n); O.num(nItems);
  }
  ops.p[1] = nOps; occ.p[1] = nOcc; O.ta(ops.p, ops.n); O.ta(occ.p, occ.n); { double w[256]; for (int i = 0; i < nMasks; i++) w[i] = masks[i]; O.nums(w, nMasks); for (int i = 0; i < nTileS; i++) w[i] = tileS[i]; O.nums(w, nTileS); } statsOut(O); O.nums(facO[fac0], (facN - fac0) * FN); O.head(NUMS, CT.nm); for (int i = 0; i < CT.nm; i++) O.push(CT.m[i].done); O.num(nPads); O.nums(dv.p, dv.n); facN = fac0; (void)at; done(O); return 0;
failed: for (int i = 0; i < CT.nm; i++) CT.m[i].done = wasDone[i]; facN = fac0; return state();
}

// ---- far copies, relief, the far skyline: none needs the city's records
static Out* xo;
EX(cityXBegin) void cityXBegin(int n) { xo = new (X.get(sizeof(Out))) Out(X); xo->room(1 << 12); xo->head(ARR, n); for (int i = 0; i < NRS; i++) RSr[i] = 0; }
EX(cityXEnd) const double* cityXEnd() { done(*xo); return RSr; }
EX(cityFar) void cityFar(const float* prm, const int* rings, const i16* pts, const u8* str, const int* edges, const void* I, int w, const int* recs, int nr, int ci, double cx, double cz, u32 size, u32 b0, int up) { const Pack K_ = {(float*)prm, (int*)rings, (i16*)pts, (u8*)str, (int*)edges, 0}; farJob(X, *xo, K_, I, w, recs, nr, ci, cx, cz, size, b0, up); }
template <class X_> static void* reliefIdx(const W& M, u32 ni, u32 np) { X_ *I = mk<X_>(X, ni + 8), *P = I, *C = I + np; for (int k = 1; k < 4; k++) { const u32 *L = M.L[k].p, n = M.L[k].n, p = plainN(M.atl, L, n); splitTo(M.atl, L, n, 0, P, C); P += p; C += n - p; } return I; }
EX(cityRelief) void cityRelief(double x, double z, const double* rd, const u8* lvs, int n, int fe, int signs, int max) {
  Out& O = *xo; W M; M.init(X, x, z, 1024, false); Furn a, b; a.init(X); b.init(X); Vec<double> sg(X), at(X); Relief R; R.M = &M; R.fe = fe ? &a : 0; R.fe3 = fe ? &b : 0; R.ox = x; R.oz = z; R.detLv = max; R.signs = signs ? &sg : 0;
  for (int i = 0; i < n; i++) { const u32 v0 = M.n; R.build(rd, lvs[i]); if (M.n > v0) { at.push(i); at.push(v0); at.push(M.n - v0); } rd += DH + 3 * ti(rd[D_n]) + 7 * ti(rd[D_tanks]); }
  const u32 nv = M.n, ni = M.L[1].n + M.L[2].n + M.L[3].n; u32 np = 0; for (int k = 1; k < 4; k++) np += plainN(M.atl, M.L[k].p, M.L[k].n); const bool wide = nv > 65535; void* I = wide ? reliefIdx<u32>(M, ni, np) : reliefIdx<u16>(M, ni, np); const double re[4] = {0, (double)M.L[1].n, (double)M.L[1].n + M.L[2].n, (double)ni}; const B6 bx = boxV6(M.pos, 0, nv); double d[6]; boxOut(bx, d);
  const double cx = nv ? (d[0] + d[3]) * 0.5 : 0, cy = nv ? (d[1] + d[4]) * 0.5 : 0, cz = nv ? (d[2] + d[5]) * 0.5 : 0; double m = 0; for (u32 i = 0; i < nv * 3; i += 3) { const double dx = cx - M.pos[i], dy = cy - M.pos[i + 1], dz = cz - M.pos[i + 2]; m = hi(m, dx * dx + dy * dy + dz * dz); } const double sph[4] = {cx, cy, cz, sqr(m)};
  O.head(OBJ, k_rel); O.num(nv); O.num(np); bufsOut(X, O, M.pos, M.nor, M.uv, M.col, 0, M.atl, 0, nv); O.ta(wide ? t_u32 : t_u16, I, ni); O.nums(re, 4); O.nums(sph, 4); if (ni) { double* oc = mk<double>(X, 96); O.ta(oc, (wide ? binsK(M.pos, (u32*)I, ni, 4, boxI6(M.pos, (u32*)I, ni), oc) : binsK(M.pos, (u16*)I, ni, 4, boxI6(M.pos, (u16*)I, ni), oc)) * 6); } else O.tag(NULL_); O.nums(at.p, at.n);
  if (signs) O.nums(sg.p, sg.n); else O.tag(NULL_); if (a.n + b.n) kindOut(X, O, a, &b); else O.tag(NULL_); O.num(a.n); O.nums(d, 6); O.yes(cutCells(M.atl, nv));
}

// ---- for the far layer's bake (tools/bake/farcity.mjs), not the game: tile i's buildings as numbers (cityOut): its mask, what's added to its lowest and
// highest ground, its top over its ground (0: its own), its outline's corners (0: its own) and x, z of each, its courtyards likewise after their number
EX(cityFitRead) u32 cityFitRead(int i) {
  fitJob++; fitBad = false; J.reset(); Tile& t = CT.t[i]; const Fit* F = fitsOf(t); if (!F) return 0; const Pt o = tileMid(t); Out O(X); auto ring = [&](Ring R) { O.push(R.n); for (int k = 0; k < R.n; k++) { O.push(R.p[k].x); O.push(R.p[k].z); } };
  for (int r = 0; r < t.nTall + t.nLow; r++) { const Fit& f = F[r]; O.push(f.m); O.push(f.g0 / 4.0); O.push(f.g1 / 4.0); O.push(f.cap / 4.0); if (!f.cut) { O.push(0); continue; } const u8* c = f.cut; ring(fitRing(J, c, o)); const int nh = *c++; O.push(nh); for (int h = 0; h < nh; h++) ring(fitRing(J, c, o)); }
  done(O); return O.n;
}
// ---- for the tool that puts the fitted buildings in place (tools/bake/fits.mjs), not the game: tile i's part of the bake's file, whose columns
// lie at col[c] and have been read to at[c] (moved on), as the game keeps it (cityFit.h) -> its bytes (cityOut; 0: it doesn't fit the
// city); who: the middles of its buildings' boxes and masks (x, z, mask each)
EX(cityFitPack) u32 cityFitPack(int i, const uptr* col, u32* at, const u32* size, double* who) {
  Tile& t = CT.t[i]; FitCols C; C.bad = false; Vec<u8>* out = mk<Vec<u8>>(X, FCN); const u8* was[FCN]; for (int c = 0; c < FCN; c++) { C.p[c] = (const u8*)col[c] + at[c]; C.e[c] = (const u8*)col[c] + size[c]; out[c] = Vec<u8>(X, 256); } u32 o = t.off;
  for (int r = 0; r < t.nTall + t.nLow; r++) { Mark mk_(T); Rec R; readRec(T, t, o, R); o = R.next; Fit f; for (int c = 0; c < FCN; c++) was[c] = C.p[c]; if (!fitNext(C, f, [&](int n) { return n ? n : simplify(T, R.P, r < t.nTall ? 0.35 : 0.5).n; })) return 0;
    double x0 = INF, x1 = -INF, z0 = INF, z1 = -INF; for (int k = 0; k < R.P.n; k++) { const Pt p = R.P.p[k]; x0 = lo(x0, p.x); x1 = hi(x1, p.x); z0 = lo(z0, p.z); z1 = hi(z1, p.z); } *who++ = (x0 + x1) / 2; *who++ = (z0 + z1) / 2; *who++ = f.m; if (f.walls) { const u16 n = f.nw; out[FC_walls].put((const u8*)&n, 2); } for (int c = 0; c < FCN; c++) out[c].put(was[c], C.p[c] - was[c]); }
  u32 n = FCN * 4; for (int c = 0; c < FCN; c++) n += out[c].n; u8 *q = mk<u8>(X, n + 8), *p = q; outP = (uptr)q; outN = n; for (int c = 0; c < FCN; c++) { const u32 k = out[c].n; cp_(p, &k, 4); p += 4; } for (int c = 0; c < FCN; c++) { cp_(p, out[c].p, out[c].n); p += out[c].n; at[c] = C.p[c] - (const u8*)col[c]; } return n;
}
