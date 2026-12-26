// The city's buildings from their records (src/cityBuild.js CityBuilder: its comments say why each thing is as it is). The module holds the
// records of the tiles it was sent, the facade programs, the density map, the street lines; a job (a low tile, a tall group)
// goes in two steps: foot (every footprint, and the points whose ground it needs) and build (all of it).
#pragma once
#include "cityRelief.h"
#include "cityTall.h"

// ---- the city
static const double SUP = 25, DENSE = 12, REACH = 24, FRONT = 40, LOW_A = 300; // (OCC.lowA)
struct Tile { int i, j; u32 off, len; const u16* rec; int nTall, nLow; bool sup; const u8* fit; u32 fitN; int ord, fitJob; struct Fit* fits; };
struct Mast { double x, z, top; bool done; }; struct Pad { double x, z; };
static struct { double x0, z0, T, q, water, hx, hz, minA; int nt, relLv, units, hatch, i0, j0, ni, nj, d0, e0, dn, dm, nm, np; double tanks; bool cut, farW, stair; Tile* t; int* at; u16* dens; Mast* m; Pad* p; } CT;
static struct { bool lyOn, on; double x, z, cs, sn, F[4]; } PT; // (the marina's patch, on; whether buildings stand on the layout's surface)
static Roads ROAD; static bool roadsIn = false, needRoads = false; static int missOrd; static constinit Arena RD(1 << 16);
static Roads& roads() { if (!roadsIn) needRoads = true; return ROAD; }
static int tileAt(int i, int j) { i -= CT.i0; j -= CT.j0; return i < 0 || j < 0 || i >= CT.ni || j >= CT.nj ? -1 : CT.at[i * CT.nj + j]; }
SI Pt tileMid(const Tile& t) { return {CT.x0 + (t.i + 0.5) * CT.T, CT.z0 + (t.j + 0.5) * CT.T}; }

struct Rec { int flags, kind, roof, lv, col; double top, mh, g0, g1, rh; u32 o, next; Ring P, *H; int nh; };
static const i16* readRing(Arena& A, const i16* s, int m, Pt c, Ring& R) { R.p = mk<Pt>(A, m); R.n = m; int x = 0, z = 0; for (int k = 0; k < m; k++) { x += *s++; z += *s++; R.p[k] = {c.x + x / CT.q, c.z + z / CT.q}; } return s; }
// (does the one at o lie in what was sent of its tile? then where the next begins, else 0)
static u32 recEnd(const Tile& t, u32 o) { if (!t.rec || o < t.off) return 0; u32 p = o - t.off; if (p + 10 > t.len) return 0; const u32 w = t.rec[p]; p += 10 + (w & 4095) * 2; for (u32 h = w >> 12; h; h--) { if (p >= t.len) return 0; p += 1 + t.rec[p] * 2u; } return p <= t.len ? t.off + p : 0; }
static void readRec(Arena& A, const Tile& t, u32 o, Rec& R) {
  const u16* U = t.rec + (o - t.off); const i16* S = (const i16*)U; const int n = U[0] & 4095; R.nh = U[0] >> 12; R.flags = U[1]; R.top = S[2] / 4.0; R.mh = S[3] / 4.0; R.g0 = S[4] / 4.0; R.g1 = R.g0 + U[5] / 4.0; R.kind = U[6] & 15; R.roof = (U[6] >> 4) & 15; R.lv = U[6] >> 8; R.rh = S[7] / 4.0; R.col = U[8]; R.o = o;
  const Pt c = tileMid(t); const i16* p = readRing(A, S + 10, n, c, R.P); R.H = R.nh ? mk<Ring>(A, R.nh) : 0; for (int h = 0; h < R.nh; h++) { const int m = (u16)*p++; p = readRing(A, p, m, c, R.H[h]); } R.next = o + (u32)(p - S);
}
// every record of a tile filed by its box in SUP m cells, for base()
struct SupE { u32 o; int tile; double x0, z0, x1, z1, mh, top; }; struct SupL { u32 e; int next; };
static constinit Arena K2(1 << 20); static constinit Vec<SupL> supL(K2); static SupE* supE = 0; static u32 supN = 0, supCap = 0; struct SupH { double k; int head; }; static SupH* supH = 0; static u32 supHn = 0, supHc = 0;
SI u32 supHash(double k) { const u64 v = (u64)(long long)k * 0x9E3779B97F4A7C15ull; return (u32)(v >> 32); }
static int* supSlot(double k, bool add) {
  if (add && supHn * 2 >= supHc) { SupH* was = supH; const u32 c = supHc; supHc = c ? c * 2 : 1 << 14; supH = mk<SupH>(K, supHc); for (u32 i = 0; i < supHc; i++) supH[i].head = -2; for (u32 i = 0; i < c; i++) if (was[i].head != -2) { u32 h = supHash(was[i].k) & (supHc - 1); while (supH[h].head != -2) h = (h + 1) & (supHc - 1); supH[h] = was[i]; } }
  if (!supHc) return 0; u32 h = supHash(k) & (supHc - 1); while (supH[h].head != -2) { if (supH[h].k == k) return &supH[h].head; h = (h + 1) & (supHc - 1); } if (!add) return 0; supHn++; supH[h] = {k, -1}; return &supH[h].head;
}
static bool lostTile = false;
static void supIndex(int ti_) {
  Tile& t = CT.t[ti_]; if (t.sup) return; if (!t.rec) { lostTile = true; return; } t.sup = true; const Pt c = tileMid(t); const u16* U = t.rec; const double q = CT.q;
  for (int r = 0, N = t.nTall + t.nLow; r < N; r++) { const i16* S = (const i16*)U; const int n = U[0] & 4095, nh = U[0] >> 12, lv = U[6] >> 8; const double rt = S[2] / 4.0, mh = S[3] / 4.0; const u32 o = t.off + (u32)(U - t.rec); const i16* p = S + 10; int x = 0, z = 0, a0 = 1 << 30, a1 = -a0, b0 = a0, b1 = -a0;
    for (int k = 0; k < n; k++) { x += *p++; z += *p++; if (x < a0) a0 = x; if (x > a1) a1 = x; if (z < b0) b0 = z; if (z > b1) b1 = z; } for (int h = 0; h < nh; h++) p += 2 * (u16)*p + 1; U = (const u16*)p;
    if (supN == supCap) { const u32 m = supCap ? supCap * 2 : 4096; SupE* e = mk<SupE>(K, m); if (supN) cp_(e, supE, supN * sizeof(SupE)); supE = e; supCap = m; }
    const SupE e = {o, ti_, c.x + a0 / q, c.z + b0 / q, c.x + a1 / q, c.z + b1 / q, mh, rt > 0 ? rt : lv > 0 ? lv * 3.2 + 1 : 8}; if ((e.x1 - e.x0) * (e.z1 - e.z0) > 250000) continue; const u32 id = supN; supE[supN++] = e;
    for (double a = flo(e.x0 / SUP), ae = flo(e.x1 / SUP); a <= ae; a++) for (double b = flo(e.z0 / SUP), be = flo(e.z1 / SUP); b <= be; b++) { int* h = supSlot(a * 65536 + b, true); supL.push({id, *h}); *h = supL.n - 1; } }
}
static bool denseAt(double x, double z) { const int i = ti(flo(x / 100)) - CT.d0, j = ti(flo(z / 100)) - CT.e0; int n = 0; for (int a = i - 1; a <= i + 1; a++) for (int b = j - 1; b <= j + 1; b++) if (a >= 0 && b >= 0 && a < CT.dn && b < CT.dm) n += CT.dens[a * CT.dm + b]; return n >= DENSE; }
static double cellKey(Ring P, double e, const Tile* t) {
  double x0 = INF, x1 = -INF, z0 = INF, z1 = -INF; for (int k = 0; k < P.n; k++) { x0 = lo(x0, P.p[k].x); x1 = hi(x1, P.p[k].x); z0 = lo(z0, P.p[k].z); z1 = hi(z1, P.p[k].z); } double i = flo(((x0 + x1) / 2 - CT.x0) / e), j = flo(((z0 + z1) / 2 - CT.z0) / e);
  if (t) { const double n = jround(CT.T / e); i = lo(hi(i, t->i * n), t->i * n + n - 1); j = lo(hi(j, t->j * n), t->j * n + n - 1); } return (i + 32768) * 65536 + j + 32768;
}
SI Pt cellMid(double k, double e) { const double i = flo(k / 65536); return {CT.x0 + (i - 32768 + 0.5) * e, CT.z0 + ((k - i * 65536) - 32768 + 0.5) * e}; }
static bool skipped(Ring P) {
  if (PT.on) { auto in = [](double x, double z) { const double dx = x - PT.x, dz = z - PT.z, lx = dx * PT.cs - dz * PT.sn, lz = dx * PT.sn + dz * PT.cs; return lx > PT.F[0] - 3 && lx < PT.F[1] + 3 && lz > PT.F[2] - 3 && lz < PT.F[3] + 3; }; double cx = 0, cz = 0; for (int k = 0; k < P.n; k++) { if (in(P.p[k].x, P.p[k].z)) return true; cx += P.p[k].x; cz += P.p[k].z; } if (P.n > 0 && in(cx / P.n, cz / P.n)) return true; }
  return CT.hx == CT.hx && h2(P.p[0].x - CT.hx, P.p[0].z - CT.hz) < 60;
}
NI static Ring simplify(Arena& A, Ring P, double tol) {
  Ring Q = {mk<Pt>(A, P.n + 1), 0}; for (int i = 0; i < P.n; i++) { const Pt &p = P.p[i], &a = P.p[i ? i - 1 : P.n - 1]; if (h2(p.x - a.x, p.z - a.z) > 0.25) Q.p[Q.n++] = p; }
  if (Q.n <= 3) return Q; Mark m(T); Pt* w = mk<Pt>(T, Q.n);
  for (int pass = 0; pass < 2 && Q.n > 3; pass++) { int o = 0; for (int i = 0; i < Q.n; i++) { const Pt a = o ? w[o - 1] : Q.p[Q.n - 1], b = Q.p[i], c = Q.p[i + 1 == Q.n ? 0 : i + 1]; const double ex = c.x - a.x, ez = c.z - a.z; double L = h2(ex, ez); if (!L) L = 1; const double d = ab((b.x - a.x) * ez - (b.z - a.z) * ex) / L; if (d > tol || Q.n - (i - o) <= 3) w[o++] = b; } cp_(Q.p, w, o * sizeof(Pt)); Q.n = o; }
  return Q;
}

#include "cityFit.h"

// ---- a tall record's tape (the baked setbacks), as the page packs it (src/cityKern.js tapeFlat): how many answers of each kind it
// has, then they, in this order; read as building() asks
struct Tape { const double *g, *sb, *base, *dense, *roof, *walls, *box, *bp; int nr, nw, atr, atw; bool usedBase, usedBox, usedBp; };
static Tape* tapeOf(const double* d) {
  Tape* t = mk0<Tape>(J, 1); if (d[0]) t->g = d + 1; d += 1 + (d[0] ? 2 : 0); int k = ti(*d); if (k) t->sb = d; d += k == 3 ? 2 + 2 * ti(d[1]) : k == 4 ? 2 + 5 * ti(d[1]) : 1; // (sb: 0 none, else 1 as it was, 2 dropped, 3 cut, 4 through, one more than none)
  if (*d++) t->base = d++; if (*d++) t->dense = d++; t->nr = ti(*d++); t->roof = d; d += t->nr; t->nw = ti(*d++); t->walls = d; for (int i = 0; i < t->nw; i++) d += 1 + ti(*d); if (*d++) { t->box = d; d += 4; } if (*d++) t->bp = d; return t;
}

// ---- a job
struct Foot { Ring P, *H; int nh; Pt p0; bool ok, through, cut; Seg* pass; int np; Over* ov; };
struct Item { Rec R; Foot F; Tape* tp; const Fit* ft; int tile; double top, ck; bool noTape; u32 ly, wp; };
struct Stats { double cut, dropped, through, n, irr, boxes, max, grounded, nested, kiosks, front, ground, parts, used, miss, left; }; static Stats ST;
struct RoofCount { int cells[64]; }; static RoofCount RC;
static Item* items; static u32 nItems; static bool jobTall; static Tile* jobTile; static Pt jobMid; static double *lyP, *wpP; static u32 nLy, nWp; static const double *lyH, *wpH;
static Vec<double>*cols, *missV, *passV, *crownV, *padsV; static int nPads;
static Ring rev(Ring P) { flip(P); return P; }

// one fitted to the new streets (cityFit.h): its outline as the file has it
NI static void footFit(Item& I) {
  Rec& R = I.R; Foot& F = I.F; const Fit& f = *I.ft; F = Foot(); if (f.m & FB_GONE) { ST.dropped++; return; } Mark mk_(T); Ring P = simplify(J, R.P, jobTall ? 0.35 : 0.5); if (P.n < 3) return; if (area(P) < 0) flip(P); const Pt o = tileMid(CT.t[I.tile]);
  F.ok = true; F.p0 = P.p[0]; const u8* c = f.cut; if (c) { ST.cut++; F.cut = true; P = fitRing(J, c, o); } const int nh = c ? *c++ : R.nh; F.H = nh ? mk<Ring>(J, nh) : 0; for (int h = 0; h < nh; h++) { Ring Q = c ? fitRing(J, c, o) : simplify(J, R.H[h], 0.5); if (area(Q) < 0) flip(Q); if (Q.n >= 3) F.H[F.nh++] = Q; }
  F.P = P; if (P.n < 3 || (f.walls && f.nw != P.n)) fitBad = true; if (f.over) { ST.through++; F.through = true; F.ov = mk<Over>(J, 1); *F.ov = fitOver(J, f.over, o); }
}
NI static void footprint(Item& I) {
  if (I.ft) { footFit(I); return; }
  Rec& R = I.R; Foot& F = I.F; F = Foot(); Mark mk_(T); Ring P = simplify(J, R.P, jobTall ? 0.35 : 0.5); if (P.n < 3) return; if (area(P) < 0) flip(P);
  F.H = R.nh ? mk<Ring>(J, R.nh) : 0; for (int h = 0; h < R.nh; h++) { Ring Q = simplify(J, R.H[h], 0.5); if (area(Q) < 0) flip(Q); if (Q.n >= 3) F.H[F.nh++] = Q; }
  bool cut = false, drop = false, thr = false; Ring S = P; const Tape* t = I.tp;
  if (t && t->sb) { const int k = ti(t->sb[0]); if (k == 2) drop = true; else if (k == 3) { cut = true; S = {(Pt*)(t->sb + 2), ti(t->sb[1])}; } else if (k == 4) { thr = true; F.np = ti(t->sb[1]); F.pass = mk<Seg>(J, F.np + 1); for (int i = 0; i < F.np; i++) F.pass[i] = t->sb + 2 + i * 5; } }
  else { if (t) ST.miss++; const bool major = R.top >= MAJ_H || R.lv >= 8 || ab(area(P)) >= MAJ_A; Roads& I_ = roads(); if (needRoads) return; const SB s = setBack(I_, P, major, (R.top > 0 ? R.top : R.lv * 3.2 + 1) - R.mh, R.top > 0 || R.lv > 0); cut = s.cut; drop = s.drop; thr = s.through; S = s.P; if (thr) { F.np = s.np; F.pass = mk<Seg>(J, s.np + 1); for (int i = 0; i < s.np; i++) { double* q = mk<double>(J, 5); cp_(q, s.pass[i], 40); F.pass[i] = q; } } }
  if (drop) { ST.dropped++; return; } F.ok = true; F.p0 = P.p[0]; if (thr) { ST.through++; F.P = P; F.through = true; return; }
  if (cut) { ST.cut++; F.cut = true; P = copyR(J, S); if (area(P) < 0) flip(P); int m = 0; for (int h = 0; h < F.nh; h++) if (holeInside(P, F.H[h])) F.H[m++] = F.H[h]; F.nh = m; }
  F.P = P;
}
static double footArea(const Foot& F) { double s = 0; for (int h = 0; h < F.nh; h++) s += ab(area(F.H[h])); return ab(area(F.P)) - s; }

NI static double baseOf(const Rec& R, Ring P, double mh, double top) {
  double cx = 0, cz = 0; for (int k = 0; k < P.n; k++) { cx += P.p[k].x; cz += P.p[k].z; } cx /= P.n; cz /= P.n; Mark mk_(T); Pt* pts = mk<Pt>(T, P.n + 1); int np = 0; pts[np++] = {cx, cz}; const int step = P.n / 8 > 1 ? P.n / 8 : 1; for (int k = 0; k < P.n; k += step) pts[np++] = {cx + (P.p[k].x - cx) * 0.6, cz + (P.p[k].z - cz) * 0.6};
  double x0 = INF, x1 = -INF, z0 = INF, z1 = -INF; for (int k = 0; k < P.n; k++) { x0 = lo(x0, P.p[k].x); x1 = hi(x1, P.p[k].x); z0 = lo(z0, P.p[k].z); z1 = hi(z1, P.p[k].z); }
  for (int i = ti(flo((x0 - 60 - CT.x0) / CT.T)), ie = ti(flo((x1 + 60 - CT.x0) / CT.T)); i <= ie; i++) for (int j = ti(flo((z0 - 60 - CT.z0) / CT.T)), je = ti(flo((z1 + 60 - CT.z0) / CT.T)); j <= je; j++) { const int t = tileAt(i, j); if (t >= 0) supIndex(t); }
  const bool up = mh > 0.5; int held = 0; double pod = INF;
  for (int k = 0; k < np; k++) { const double x = pts[k].x, z = pts[k].z; double best = -1; const int* h = supSlot(flo(x / SUP) * 65536 + flo(z / SUP), false);
    for (int l = h ? *h : -1; l >= 0; l = supL[l].next) { const SupE& e = supE[supL[l].e]; if (e.o == R.o || x < e.x0 || x > e.x1 || z < e.z0 || z > e.z1) continue; if (up ? e.mh > mh - 1 || e.top < mh - 1.5 : e.mh > 0.5 || e.top > top - 1 || e.top < 3 || e.top <= best) continue;
      Mark m2(T); const Tile& t = CT.t[e.tile]; const i16* S = (const i16*)(t.rec + (e.o - t.off)); Ring Q; readRing(T, S + 10, S[0] & 4095, tileMid(t), Q); if (!inside(Q, x, z)) continue; if (up) { held++; break; } best = e.top; }
    if (!up) { if (best < 0) return mh; pod = lo(pod, best); } }
  if (up) return held < np * 0.5 && intrusion(roads(), P) < 0.5 ? 0 : mh; return pod - 0.3;
}

struct Obb { bool ok; double cx, cz, ux, uz, hl, hw, ar; };
NI static Obb obbOf(Ring P) { Obb b = {false, 0, 0, 0, 0, 0, 0, 0}; double o[7]; if (P.n && obb_of((const double*)P.p, P.n, o)) { b.ok = true; cp_(&b.cx, o, 56); } return b; }
SI Box boxB(const Obb& b) { return {b.cx, b.cz, b.ux, b.uz, b.hl, b.hw, 0}; }
enum { RF_flat, RF_gable, RF_hip, RF_skillion, RF_pyramid, RF_dome };
struct St { int cell, col; double bay, fl; bool glass, ground, prewar, cornice, row, kiosk; int roof, rcell, rcol; };
struct F2T { bool on; int front, rear; double gH; bool endDoor, shop; double band, bandCol; bool cornice; };
struct Crown { int kind; double h; int tiers, cap; }; // (kind 0 none, 1 screen, 2 cake; cap 0 flat, 1 copper, 2 slate)
struct FurnW { Pt c; Furn box, tank; };
struct Bld { W* M; FurnW* fw; Vec<double>* rd; Item* I; Foot* F; St st; int curRel; double lastBase; bool hasBase, foot, split; }; // (foot: only the ground floors of a tall one's walls that go in steps, for its low tile: stepped; split: it has some)

SI int plainOf(int u) { return u == C_LIME_WIN || u == C_BROWN_WIN ? C_LIME : u == C_BRICK_WIN ? C_BRICK : u == C_APT || u == C_WIN_TALL ? C_CONCRETE : u == C_GLASS ? C_METAL : u; }
NI static F2T facades(const St& st, int kind, bool parapet, double hFl) {
  F2T r = {false, 0, 0, 0, false, false, 0, NUL, false}; if (st.kiosk) return r; const int u = st.cell, plain = plainOf(u);
  const bool cor = parapet && !st.glass && (st.prewar || st.cornice || kind == 3), brick = u == C_BRICK_WIN; const double stone = 0xd8ccb4, bs = brick ? stone : NUL; if (kind == 2 || hFl < 4) return r;
  double o[FN], z[FN]; facPlain(o, u); facPlain(z, u); o[F_top] = z[F_top] = parapet ? plain : -1; bool end = false, given = false; // (given: a string course colour of its own, null too)
  auto base = [&](int ground, double gH) { o[F_ground] = ground; o[F_gH] = gH; }; auto bnd = [&](double b, int cell, double col) { o[F_band] = b; o[F_bandCell] = cell; o[F_bandCol] = col; given = true; };
  if (st.glass) { if (hFl >= 6.5) { base(C_SHOP3_N, hFl > 9 ? 5 : hFl - 3); bnd(0.35, C_METAL, 0x2a2c30); } }
  else if (st.ground && hFl > 7) { base(C_SHOPFRONT, hFl > 30 ? 4.6 : 4.0); o[F_door2] = C_SHOP_DOOR; o[F_every] = 3; bnd(0.55, C_LIME, bs); o[F_shop] = 1; }
  else if (u == C_CLAP_WIN) { base(C_CLAP_WIN, 3); o[F_door] = C_CLAP_DOOR; }
  else if (u == C_BRICK || u == C_CONCRETE || u == C_METAL) { base(u, 4); o[F_door] = C_GARAGE; }
  else if (kind == 3) { base(u, st.fl); o[F_door] = C_RUST_DOOR; }
  else if (u == C_APT || u == C_WIN_TALL) { base(u, st.fl); o[F_door] = C_SHOP_DOOR; }
  else if (st.row) { base(C_RUST, 2.6); o[F_door] = C_RUST_DOOR; const double c = brick ? 0x9a8670 : NUL; bnd(0.3, C_LIME, c); o[F_groundCol] = c; end = true; }
  else if (!(hFl < 7)) { base(C_RUST, hFl > 30 ? 5 : 3.6); o[F_door] = C_RUST_DOOR; bnd(hFl > 30 ? 0.5 : 0.35, C_LIME, bs); o[F_groundCol] = bs; }
  if (o[F_gH] > 0 && hFl - o[F_gH] < 2.4) { const double t = o[F_top]; facPlain(o, u); o[F_top] = t; end = given = false; } // (no room for a floor over the ground floor)
  r.on = true; r.gH = o[F_gH]; r.endDoor = end; r.shop = o[F_shop]; r.band = o[F_band]; r.bandCol = o[F_bandCol]; r.cornice = cor; if (cor) { o[F_top] = C_LIME; if (!given) o[F_bandCol] = bs; o[F_cornice] = 1; } r.front = facade(o); r.rear = facade(z); return r;
}

// ---- a street wall's ground floor on a slope (cityFit.h FC_walk): each shop at the level of the sidewalk at its own door, in whole shop widths; a lobby
// bay by bay, a row of houses two bays at a time; any other in stretches of two bays or more, as many as the ground rises RISE in, none of it under the ground, and its door's bay at the sidewalk.
// The floors above stay where they are: what is left between a stretch and the next floor line over it is plain wall, or low windows where it's nearly a storey
struct Step { int b0, b1; double y, top, up; bool none, base; }; struct Steps { Step* s; int n; }; // (bays; its floor, its top with the string course, the floor line over it; none: no room for one under the roof; base: the ground falls away under it far enough for a plain base to show)
static const double SAME = 0.2, SAME_ROW = 0.35, BASE = 0.35, NARROW = 2.2, LAP = 1 / 16.0, SOCLE = 0.5, RISE = 1.2, MEZZ = 2.2; // (m: so little is no step, nor before a row of houses, whose doors have one of their own; a front let into the ground so far needs no plain base; a wall so narrow (a bay window's side) has no door and no ground floor of its own on a slope: plain up to the next floor line; as much plain base may show; the ground's rise along one stretch; so much is a low storey)
static Steps stepsOf(const u8* q, const St& st, const F2T& F2, double g, double L, double yFloor, double eave, double yfV, double flV) {
  const int nb = ti(hi(1, jround(L / st.bay))), u0 = F2.endDoor ? 0 : -(nb / 2), door = -u0; const bool own = F2.shop || st.glass || st.row; Step* S = mk<Step>(T, nb + 3); int n = 0;
  auto at = [&](double b) { return g + walkAt(q, 1 - b / nb); }; auto most = [&](int a, int b) { return g + walkMost(q, 1 - (double)b / nb, 1 - (double)a / nb); };
  for (int a = 0, b; a < nb; a = b) { double y;
    if (F2.shop) { b = a + 1; while (b < nb && (u0 + b + 1) % 3) b++; double d = (a + b) / 2.0; for (int k = a; k < b; k++) if ((u0 + k) % 3 == 0) d = k + 0.5; y = at(d); }
    else if (own) { b = st.glass ? a + 1 : a + 2; if (b >= nb - (st.row ? 1 : 0)) b = nb; y = at((a + b) / 2.0); }
    else { b = a + 1; y = most(a, b); double w = lo(at(a), at(b)); while (b < nb) { const double y1 = hi(y, most(b, b + 1)), w1 = lo(w, at(b + 1)); if (st.cell != C_CLAP_WIN && b > a + 1 && b + 1 < nb && y1 - w1 > RISE) break; b++; y = y1; w = w1; } if (y <= yFloor + 0.2 && y >= yFloor - SOCLE) y = yFloor; }
    if (Step* p = n ? S + n - 1 : 0; p && ab(p->y - y) <= (st.row ? SAME_ROW : SAME)) { p->b1 = b; if (!own) p->y = hi(p->y, y); } else S[n++] = {a, b, y, 0, 0, false}; }
  if (!own) for (int i = 0; i < n; i++) if (S[i].b0 <= door && S[i].b1 > door) { const double y = at(door + 0.5); const Step s = S[i]; if (ab(s.y - y) <= SAME) break; Step r[3]; int m = 0; if (s.b0 < door) { r[m] = s; r[m++].b1 = door; } r[m] = s; r[m].b0 = door; r[m].b1 = door + 1; r[m++].y = y; if (s.b1 > door + 1) { r[m] = s; r[m++].b0 = door + 1; } for (int k = n - 1; k > i; k--) S[k + m - 1] = S[k]; for (int k = 0; k < m; k++) S[i + k] = r[k]; n += m - 1; break; }
  bool same = true; for (int i = 0; i < n; i++) { Step& s = S[i]; const double h = F2.gH + F2.band, most_ = eave - h - 0.2; if (L < NARROW || s.y > most_ + 0.8 || ab(s.y - g) > NOWALK) s.none = true; else s.y = lo(s.y, most_); s.y = flo(s.y * 16 + 0.5) / 16; s.top = s.y + h; s.up = yfV + cei(((s.none ? s.y : s.y + F2.gH) - 0.02 - yfV) / flV) * flV; if (s.none) s.top = s.up = lo(s.up, eave); double w = INF; for (int k = s.b0; k <= s.b1; k++) w = lo(w, at(k)); s.base = w < s.y - BASE + 0.05; same = same && (!s.none || L < NARROW) && ab(s.y - yFloor) <= (st.row ? SAME_ROW : SAME); }
  return {S, same ? 0 : n};
}

NI static void pitched(W& M, const Obb& b, double y, double rise, int roof, int cell, int col, int gcell, int gcol) {
  const double cx = b.cx, cz = b.cz, ux = b.ux, uz = b.uz, hl = b.hl, hw = b.hw, nx = -uz, nz = ux, o = 0.4, ex = hw + o, el = hl + o, ye = y - o * rise / hw, yr = y + rise; auto p = [&](double a, double c, double yy) { return P3{cx + ux * a + nx * c, yy, cz + uz * a + nz * c}; };
  auto q4 = [&](P3 a, P3 c, P3 d, P3 e, int k) { P3 q[4] = {a, c, d, e}; M.poly(q, 4, k); }; auto q3 = [&](P3 a, P3 c, P3 d, int k) { P3 q[3] = {a, c, d}; M.poly(q, 3, k); }; M.color(col);
  if (roof == RF_skillion) { q4(p(-el, ex, ye), p(el, ex, ye), p(el, -hw, yr), p(-el, -hw, yr), cell); M.color(gcol); q3(p(hl, hw, y), p(hl, -hw, y), p(hl, -hw, yr), gcell); q3(p(-hl, -hw, y), p(-hl, hw, y), p(-hl, -hw, yr), gcell); q4(p(hl, -hw, y), p(-hl, -hw, y), p(-hl, -hw, yr), p(hl, -hw, yr), gcell); return; }
  if (roof == RF_gable) { q4(p(-el, ex, ye), p(el, ex, ye), p(el, 0, yr), p(-el, 0, yr), cell); q4(p(el, -ex, ye), p(-el, -ex, ye), p(-el, 0, yr), p(el, 0, yr), cell); M.color(gcol); q3(p(hl, hw, y), p(hl, -hw, y), p(hl, 0, yr), gcell); q3(p(-hl, -hw, y), p(-hl, hw, y), p(-hl, 0, yr), gcell); }
  else { const double r = hi(0, el - ex); q4(p(-el, ex, ye), p(el, ex, ye), p(r, 0, yr), p(-r, 0, yr), cell); q4(p(el, -ex, ye), p(-el, -ex, ye), p(-r, 0, yr), p(r, 0, yr), cell); q3(p(el, ex, ye), p(el, -ex, ye), p(r, 0, yr), cell); q3(p(-el, -ex, ye), p(-el, ex, ye), p(-r, 0, yr), cell); }
}
NI static void block(Bld& B, double x, double z, double ux, double uz, double hu, double hn, double y0, double y1, int cell, int col, int top = -1, int topCell = C_ROOF_TAR, double s = 3) {
  if (top < 0) top = palC[palAt[P_tar]]; B.fw->box.add(x - B.fw->c.x, y0, z - B.fw->c.z, ux, uz, 2 * hu, hi(y1 - y0, 1e-4), 2 * hn, s, cell, topCell, B.M->seed, B.M->lyB(y0), col, top, h2(hu, hn), y1 - y0);
}
struct Look { int cell, col, kind; }; // (kind 2: tar)
static Look roofLook(const St& st, double top, double u, double v) {
  static const int CE[6] = {C_ROOF_MEMBRANE, C_ROOF_TAR, C_ROOF_TAR, C_ROOF_GRAVEL, C_PAVERS, C_ROOF_GRAVEL}; const int k = st.glass ? (u < 0.5 ? 0 : u < 0.8 ? 1 : 3) : u < 0.3 ? 0 : u < 0.48 ? 1 : u < 0.68 ? 2 : u < 0.88 ? 3 : u < 0.96 || top > 40 ? 4 : 5; return {CE[k], pick(P_membrane + k, v), k};
}
NI static bool roofTop(Bld& B, int kind, Ring P, const Obb& b, double y, double A, double top, const Look& look) {
  const double o = B.I->R.o; auto hh = [&](double k) { return hash(o, k); }; const double cx = b.cx, cz = b.cz, ux = b.ux, uz = b.uz, hl = b.hl, hw = b.hw, nx = -uz, nz = ux; const St& st = B.st; double* RS = RSr;
  auto at = [&](double u, double n) { return Pt{cx + ux * u + nx * n, cz + uz * u + nz * n}; }; double tk[16][4]; int nt = 0;
  auto fits = [&](double u, double n, double hu, double hn) { if (ab(u) + hu > hl - 0.6 || ab(n) + hn > hw - 0.6) return false; static const double Q[5][2] = {{-1, -1}, {1, -1}, {1, 1}, {-1, 1}, {0, 0}}; for (int k = 0; k < 5; k++) { const Pt q = at(u + Q[k][0] * hu, n + Q[k][1] * hn); if (!inside(P, q.x, q.z)) return false; }
    for (int i = 0; i < nt; i++) if (ab(u - tk[i][0]) < hu + tk[i][2] + 0.5 && ab(n - tk[i][1]) < hn + tk[i][3] + 0.5) return false; double* t = tk[nt++]; t[0] = u; t[1] = n; t[2] = hu; t[3] = hn; return true; };
  const bool glass = st.glass; const int masonry = st.cell == C_BRICK_WIN || st.cell == C_BRICK ? C_BRICK : st.cell == C_LIME_WIN || st.cell == C_BROWN_WIN ? C_LIME : C_CONCRETE; const double side = hh(43) < 0.5 ? 1 : -1; bool wt = false;
  if (glass || (jobTall && top > 35)) { const double pu = lo(hl * 0.42, 14), pn = lo(hw * 0.5, 10), ph = 4 + hh(47) * 3, u = -side * hi(0, hl - pu - 0.6) * 0.6 * hh(53); const bool lv = glass || hh(59) < 0.35; if (fits(u, 0, pu, pn)) { const Pt q = at(u, 0); block(B, q.x, q.z, ux, uz, pu, pn, y, y + ph, lv ? C_LOUVRE : masonry, lv ? pick(P_plant, hh(61)) : st.col); RS[R_plant]++; } }
  else if (top > 17 || (top > 9 && CT.stair)) { const bool big = top > 17; const double bu = lo(big ? 2.6 : 1.7, hl * 0.4), bn = lo(big ? 1.9 : 1.3, hw * 0.4), bh = big ? 3.4 : 2.6, u = -side * hi(0, hl - bu - 0.8) * (0.4 + 0.6 * hh(53)), n = (hh(61) - 0.5) * hi(0, hw - bn - 0.8); if (fits(u, n, bu, bn)) { const Pt q = at(u, n); block(B, q.x, q.z, ux, uz, bu, bn, y, y + bh, masonry, st.col); RS[R_bulkheads]++; } }
  const double pT = glass ? 0 : st.prewar || st.cornice ? (top > 17 ? 0.7 : 0.3) : kind == 4 ? 0.4 : st.cell == C_APT ? 0.3 : 0.15;
  if (top > 12 && top < 150 && hh(19) < pT * CT.tanks) { const double D = lo(lo(2.6 + sqr(A) * 0.06 + hh(23) * 1.3, 6.4), hw * 1.5 - 1.4);
    if (D >= 2.6) { const double r = D / 2, legs = hh(67) < 0.5 ? 1 + hh(71) * 1.5 : 3 + hh(71) * 3.5, u = side * hi(0, hl - r - 0.9) * (0.55 + 0.45 * hh(73)), n = (hh(79) - 0.5) * hi(0, hw - r - 0.9);
      for (int e = 0; e < 2; e++) { const double n2 = e ? n + (n > 0 ? -1 : 1) * D * 1.25 : n; if ((e && !(A > 1000 && hh(89) < 0.4)) || !fits(u, n2, r * 1.05, r * 1.05)) break; const Pt q = at(u, n2); const double h = hh(n2 == n ? 83 : 85);
        if (CT.relLv >= 2 && B.curRel >= 0) { B.rd->p[B.curRel + D_tanks]++; const double t[7] = {q.x, y, q.z, ux, uz, D, legs}; B.rd->put(t, 7); }
        B.fw->tank.add(q.x - B.fw->c.x, y, q.z - B.fw->c.z, ux, uz, D, D, D, legs, 0, 0, B.M->seed, B.M->lyB(y), pick(P_staves, h), pick(P_cone, frac(h * 7.3)), 0.73 * D, legs + 0.4 + 1.29 * D); wt = true; RS[R_tanks]++; } } }
  for (int k = 0; k < CT.units; k++) { if (hh(97 + k) > (glass || jobTall ? 0.8 : 0.45)) continue; const double uu = 0.6 + hh(101 + k) * 0.8, un = 0.45 + hh(103 + k) * 0.5, u = (hh(107 + k) - 0.5) * 2 * hi(0, hl - uu - 1), n = (hh(109 + k) - 0.5) * 2 * hi(0, hw - un - 1); if (fits(u, n, uu, un)) { const Pt q = at(u, n); block(B, q.x, q.z, ux, uz, uu, un, y, y + 1.1 + hh(113 + k) * 0.8, C_LOUVRE, pick(P_unit, hh(127 + k)), palC[palAt[P_unit]]); RS[R_units]++; } }
  for (int k = 0; k < CT.hatch; k++) { const double u = (hh(131 + k) - 0.5) * 2 * hi(0, hl - 2), n = (hh(137 + k) - 0.5) * 2 * hi(0, hw - 2); if (!fits(u, n, 0.5, 0.5)) continue; const Pt q = at(u, n); const int hc = palC[palAt[look.kind == 2 ? P_hatchLight : P_hatch]]; block(B, q.x, q.z, ux, uz, 0.5, 0.5, y + 0.15, y + 0.15, C_METAL, hc, hc, C_METAL, 1); RS[R_hatches]++; }
  return wt;
}
NI static void crown(Bld& B, Ring P, const Crown& cr, const Obb& b, double eave, double yTop, double yfV, double flV, const F2T& F2, const Look& look) {
  W& M = *B.M; const double o = B.I->R.o, fh = hash(o, 71); const bool flood = cr.kind == 1 ? fh < 0.35 : cr.cap == 0 ? fh < 0.5 : fh < 0.85; auto lit = [&](int id) { return flood ? floodlit(id) : id; }; if (flood) RSr[R_flood]++; const double cv[4] = {b.cx, b.cz, cr.kind == 1 ? 0.0 : 1.0 + cr.cap, jround(yTop)};
  if (cr.kind == 1) { M.color(palC[palAt[P_screen]]); const int lv = lit(C_LOUVRE); for (int k = 0; k < P.n; k++) { const Pt &a = P.p[k], &c = P.p[(k + 1) % P.n]; M.wall(c.x, c.z, a.x, a.z, eave, yTop, eave, lv, 3, 3); M.wall(a.x, a.z, c.x, c.z, eave, yTop, eave, C_LOUVRE, 3, 3); }
    block(B, b.cx, b.cz, b.ux, b.uz, b.hl * 0.4, b.hw * 0.45, eave, yTop - 1.5, C_LOUVRE, pick(P_plant, hash(o, 61))); RSr[R_crownBox]++; RSr[R_screen]++; crownV->put(cv, 4); return; }
  const int n = cr.tiers; auto sOf = [&](int t) { return n == 1 ? 0.7 : 1 - 0.2 * t; }; const double sN = sOf(n), capR = cr.cap == 0 ? 0 : lo(b.hw * sN * 0.8, cr.h * 0.45); const int cell = lit(F2.on ? F2.front : B.st.cell); double y0 = eave;
  for (int t = 1; t <= n; t++) { const bool last = t == n; const double want = eave + ((cr.h - capR) * t) / n, nf = hi(1, jround((want - yfV) / flV)), yk = hi(y0 + flV * 0.99, yfV + nf * flV), par = last && cr.cap ? 0 : 1.0, s = sOf(t); Pt q[4]; static const double E[4][2] = {{-1, -1}, {1, -1}, {1, 1}, {-1, 1}}; for (int k = 0; k < 4; k++) { const double a = E[k][0], c = E[k][1]; q[k] = {b.cx + b.ux * a * b.hl * s - b.uz * c * b.hw * s, b.cz + b.uz * a * b.hl * s + b.ux * c * b.hw * s}; } Ring Q = {q, 4}; if (area(Q) < 0) flip(Q);
    M.color(B.st.col); M.top = par ? jround((yk - yfV) / flV) : 0; for (int k = 0; k < 4; k++) { const Pt &a = q[k], &c = q[(k + 1) & 3]; M.wall(c.x, c.z, a.x, a.z, y0 - 0.5, yk + par, yfV, cell, B.st.bay, flV); } M.top = 0;
    if (last && cr.cap) { const bool cop = cr.cap == 1; Obb bt = b; bt.hl = b.hl * s; bt.hw = b.hw * s; const int lc = lit(cop ? C_SEAM : C_SLATE); pitched(M, bt, yk, hi(3, yTop - yk), RF_hip, lc, cop ? pick(P_copper, hash(o, 31)) : palC[palAt[P_slate]], cell, B.st.col); if (cop) RSr[R_copper]++; }
    else { M.color(look.col); M.roof(Q, 0, 0, yk, look.cell); } y0 = yk; }
  if (!cr.cap) { block(B, b.cx, b.cz, b.ux, b.uz, b.hl * sN * 0.45, b.hw * sN * 0.5, y0, y0 + 4, C_LIME, B.st.col); RSr[R_crownBox]++; } RSr[R_cake]++; crownV->put(cv, 4);
}

// ---- walls broken by a passage
SI double segD(Seg s, double x, double z) { const double dx = s[2] - s[0], dz = s[3] - s[1]; double L2 = dx * dx + dz * dz; if (!L2) L2 = 1e-9; double t = ((x - s[0]) * dx + (z - s[1]) * dz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t; return h2(s[0] + dx * t - x, s[1] + dz * t - z); }
template <class In, class Fn> static void spans(Pt p, Pt r, In inn, Fn out) {
  const double L = h2(r.x - p.x, r.z - p.z), m = hi(2, cei(L / 0.5)); auto at = [&](double t) { return inn(p.x + (r.x - p.x) * t, p.z + (r.z - p.z) * t); }; double t0 = 0; bool s0 = at(0);
  for (double i = 1; i <= m; i++) { const double t = i / m; const bool si = at(t); if (si == s0) continue; double l = (i - 1) / m, h = t; for (int k = 0; k < 6; k++) { const double md = (l + h) / 2; if (at(md) == s0) l = md; else h = md; } out(t0, h, s0); t0 = h; s0 = si; } out(t0, 1, s0);
}
NI static void passage(W& M, Ring P, Seg* S, int ns, double y0, double y1) {
  M.color(0xa8a49c); for (int i = 0; i < ns; i++) { Mark mk_(T); Seg s = S[i]; const double ax = s[0], az = s[1], bx = s[2], bz = s[3], r = s[4], L = h2(bx - ax, bz - az); if (L < 0.5) continue; const double ux = (bx - ax) / L, uz = (bz - az) / L, nx = -uz, nz = ux;
    for (int e = 0; e < 2; e++) { const double sd = e ? -1 : 1; const Pt oa = {ax + nx * r * sd, az + nz * r * sd}, ob = {bx + nx * r * sd, bz + nz * r * sd}, p = e ? oa : ob, q = e ? ob : oa;
      spans(p, q, [&](double x, double z) { if (!inside(P, x, z)) return false; for (int k = 0; k < ns; k++) if (k != i && segD(S[k], x, z) < S[k][4] - 0.05) return false; return true; }, [&](double t0, double t1, bool ok) { if (ok) M.wall(p.x, p.z, q.x, q.z, y0, y1, y0, C_CONCRETE, 3, 3, 0, t0, t1); }); }
    Ring Q = clip(P, ux, uz, ax, az, 0); if (Q.n >= 3) Q = clip(Q, -ux, -uz, bx, bz, 0); if (Q.n >= 3) Q = clip(Q, nx, nz, ax, az, -r); if (Q.n >= 3) Q = clip(Q, -nx, -nz, ax, az, -r); if (Q.n >= 3 && ab(area(Q)) > 0.5) M.roof(area(Q) < 0 ? rev(Q) : Q, 0, 0, y1, C_CONCRETE, true); }
}
NI static int besidePass(Ring P, Seg* S, int ns, Ring* out) {
  Seg* s = mk<Seg>(T, ns); cp_(s, S, ns * sizeof(Seg)); sortS(s, ns, [](Seg a, Seg b) { return h2(b[2] - b[0], b[3] - b[1]) - h2(a[2] - a[0], a[3] - a[1]) < 0; }); if (ns > 6) ns = 6; int n = 1; out[0] = P; Ring next[64];
  for (int i = 0; i < ns; i++) { const double ax = s[i][0], az = s[i][1], bx = s[i][2], bz = s[i][3]; double L = h2(bx - ax, bz - az); if (!L) L = 1; const double nx = -(bz - az) / L, nz = (bx - ax) / L; int m = 0; for (int k = 0; k < n; k++) for (int e = 0; e < 2; e++) { const double sd = e ? -1 : 1; Ring K_ = clip(out[k], nx * sd, nz * sd, ax, az, s[i][4]); if (K_.n >= 3 && ab(area(K_)) >= 15) next[m++] = K_; } n = m; cp_(out, next, m * sizeof(Ring)); }
  return n;
}
static bool irr(Ring Q, const Ring* H, int nh, const Obb& q) { if (nh) return true; (void)H; return irregular(Q, ab(area(Q)), q.cx, q.cz, q.ux, q.uz, q.hl, q.hw); }

// ---- the collision boxes as made, in order, each its own values (src/cityMsg.js OP_KEYS)
enum { O_parts = 1, O_below = 2, O_through = 4, O_passage = 8, O_fixed = 16, O_dk = 32, O_look = 64, O_type = 128, O_lz = 256, O_lzT = 512, O_re = 1024, O_rng = 2048 };
enum { S_waterTower, S_M, S_b, S_t, S_box, S_tank, S_TILE }; // (the names a job's lists use: cityKern.js)
static Out *OP, *OC; static u32 nOps, nOcc; static u16 maskAt[4096]; static int masks[256], nMasks; static int tileS[64], nTileS;
static int tileStr(int t) { for (int i = 0; i < nTileS; i++) if (tileS[i] == t) return S_TILE + i; if (nTileS == 64) return S_TILE; tileS[nTileS++] = t; return S_TILE + nTileS - 1; }
NI static void opHead(const Box& b, double y0, double y1, int tile, int mask) { // (tile: a low tile's boxes theirs; -1 none, -2 a mast's)
  Out& O = *OP; nOps++; const double q[6] = {b.x, b.z, b.ux, b.uz, b.hl, b.hw}; O.head(OBJ, k_op); O.objn(k_box, q, 6); O.num(y0); O.num(y1); if (tile >= 0) O.str(tileStr(tile)); else O.tag(tile == -2 ? NULL_ : UNDEF);
  if (!maskAt[mask]) { masks[nMasks++] = mask; maskAt[mask] = nMasks; } O.head(OBJ, K_OPS + maskAt[mask] - 1);
}
static void partOut(const Box& b) { if (b.fit) { OP->head(OBJ, k_partFit); const double* q = &b.x; for (int i = 0; i < 6; i++) OP->num(q[i]); OP->tag(TRUE_); } else OP->objn(k_part, &b.x, 6); }

// (a tall group's far pack as it's written: cityBuild.js farPack; t: each one's collision box by its place in the list)
static struct { Vec<float>* prm; Vec<int>*rings, *edges, *t, *fix; Vec<i16>* pts; Vec<u8>* str; int n; } PK; static int curCell;
NI static void building(Bld& B) {
  Item& I = *B.I; Rec& R = I.R; Foot& F = I.F; W& M = *B.M; Tape* tp = I.tp; const Fit* ft = I.ft; const bool tall = jobTall; B.curRel = -1; B.hasBase = false; if (ft) { R.g0 += ft->g0 / 4.0; R.g1 += ft->g1 / 4.0; } if (tp) { ST.used++; if (tp->g) { R.g0 = (R.g0 * 4 + tp->g[0]) / 4; R.g1 = (R.g1 * 4 + tp->g[1]) / 4; } }
  if (!F.ok) return; const Ring P = F.P; const double A = footArea(F); if (A < 6) return; Mark mk_(T); const bool part = R.flags & 1; const double o = R.o, hseed = hash(jround(F.p0.x * 4), jround(F.p0.z * 4)), hb = hash(o, 7), h3_ = hash(o, 13);
  if (PT.lyOn && !tp && !ft) { double a = INF, b = -INF; for (int k = 0; k < P.n; k++) { const double y = lyH[I.ly + k]; if (!(y == y)) { a = INF; break; } a = lo(a, y); b = hi(b, y); } if (a < INF) { R.g0 = a; R.g1 = b; } }
  const double gWalk = R.g0; if (CT.water == CT.water) { if (R.g0 < CT.water) R.g0 = CT.water; if (R.g1 < CT.water) R.g1 = CT.water; }
  const double gm = (R.g0 + R.g1) / 2; double mx = 0, mz = 0; for (int k = 0; k < P.n; k++) { mx += P.p[k].x; mz += P.p[k].z; } mx /= P.n; mz /= P.n;
  double mh = R.mh; if (part) { double b; if (ft) b = ft->m & FB_BASE ? ft->base / 100.0 : mh; else if (tp) { b = tp->base ? *tp->base : mh; tp->usedBase = true; } else b = baseOf(R, P, mh, R.top > 0 ? R.top : R.lv * 3.2 + 1); B.lastBase = b; B.hasBase = true; if (b != mh) { if (b < mh) ST.grounded++; else ST.nested++; mh = b; } }
  bool dense; if (ft) dense = ft->m & FB_DENSE; else if (tp && tp->dense) dense = *tp->dense; else { if (tp) ST.miss++; dense = denseAt(mx, mz); }
  const int kind = R.kind; const bool tagged = R.top > 0 || R.lv > 0, kiosk = !part && dense && A < 120 && kind != 0 && kind != 1 && kind != 3 && (!tagged || R.top < 7);
  double top = R.top > 0 ? R.top : R.lv > 0 ? R.lv * 3.2 + 1 : kiosk ? (A < 40 ? 3.2 : 4.5) : kind == 0 ? 8 : kind == 2 ? 3.5 : A > 400 ? 12 : 9.5; top = hi(top, mh + 2.5); const bool capped = ft && ft->m & FB_CAP; if (capped) top = lo(top, ft->cap / 4.0); // (a bridge over it: nothing on its roof either)
  const bool raised = part && mh > 0.5; const double yTop = gm + top, yBase = raised ? gm + mh : R.g0 - 3, lift = ft && !raised ? ft->floor / 4.0 : 0, yFloor = raised ? gm + mh : R.g0 + lift, H = top - (part ? mh : 0);
  // ---- style
  const int date = (R.flags >> 8) & 7; const bool gT = R.flags & 4, bT = R.flags & 8, sT = R.flags & 16, cT = R.flags & 32, mT = R.flags & 64; St& st = B.st; st = St(); st.rcell = -1; const int c5 = ((((R.col >> 11) & 31) * 255 / 31) << 16) | ((((R.col >> 5) & 63) * 255 / 63) << 8) | ((R.col & 31) * 255 / 31);
  auto set = [&](int cell, int col, double bay, double fl) { st.cell = cell; st.col = col; st.bay = bay; st.fl = fl; };
  if (kiosk) { set(C_SHOPFRONT, pick(P_kiosk, hseed), 3, top - 0.4); st.kiosk = true; ST.kiosks++; }
  else if (kind == 3) set(C_LIME_WIN, pick(P_lime, hseed), 3, 4.5);
  else if (top >= 25 || tall) {
    double pg = date >= 6 ? 0.88 : date == 5 ? 0.6 : date == 4 ? 0.4 : date >= 1 ? 0.02 : top > 150 ? 0.72 : top > 70 ? 0.48 : 0.22; if (gT) pg = 1; else if (bT || sT) pg = 0;
    if (hb < pg || mT) { set(C_GLASS, R.flags & 128 ? c5 : pick(P_glass, hseed), 6, 4); st.glass = true; }
    else if ((date >= 1 && date <= 3) || (date == 0 && h3_ < 0.62) || bT || sT) { if (sT || (!bT && h3_ < 0.5)) set(C_LIME_WIN, pick(P_lime, hseed), 2.6, 3.5); else set(C_BRICK_WIN, pick(P_brick, hseed), 2.8, 3.3); st.prewar = true; }
    else set(cT || h3_ < 0.8 ? C_APT : C_WIN_TALL, pick(P_concrete, hseed), 3, 3.4);
    if (top < 120 && !st.glass && kind != 6 && hash(o, 3) < 0.6) st.ground = true; else if (st.glass) st.ground = true;
  } else if (kind == 4) { if (hb < 0.45) set(C_BRICK, pick(P_brick, hseed), 3, 4); else if (hb < 0.8) set(C_CONCRETE, pick(P_concrete, hseed), 3, 4); else set(C_METAL, 0xc8ccd0, 3, 4); }
  else if (kind == 2) set(C_GARAGE, pick(P_concrete, hseed), 3, 3);
  else if ((kind == 0 || kind == 7) && !dense && A < 200 && top < 11.5 && hb < 0.55 && !bT) { set(C_CLAP_WIN, pick(P_siding, hseed), 3, 3); st.roof = h3_ < 0.65 ? RF_gable : RF_hip; st.rcell = h3_ < 0.3 ? C_SHINGLE : C_SLATE; st.rcol = pick(P_roofs, h3_); }
  else if (A < 220 && top < 20) { if (hb < 0.35) set(C_BROWN_WIN, pick(P_brown, hseed), 2.4, 3.4); else set(C_BRICK_WIN, pick(P_brick, hseed), 2.6, 3.1); st.cornice = st.row = true; }
  else { if (hb < 0.62) set(C_BRICK_WIN, pick(P_brick, hseed), 2.8, 3.2); else if (hb < 0.82) set(C_LIME_WIN, pick(P_lime, hseed), 2.6, 3.4); else set(C_APT, pick(P_concrete, hseed), 3, 3.1); if (kind == 5 || (kind == 7 && h3_ < 0.45)) st.ground = true; st.cornice = true; }
  if ((R.flags & 128) && !st.glass) st.col = c5;
  // ---- roof shape
  int roof = st.roof; double rise = 0; const int rc = R.roof; if (rc == 6) roof = RF_skillion; else if (rc == 1 || rc == 8 || rc == 7) roof = RF_gable; else if (rc == 2 || rc == 9) roof = RF_hip; else if (rc == 3 || rc == 10) roof = RF_pyramid; else if (rc == 4 || rc == 5) roof = RF_dome; else if (rc == 11) roof = RF_flat; if (st.kiosk || capped) roof = RF_flat;
  const Obb b0 = obbOf(P); // (the one box round it: its roof, its crown, its collisions)
  auto moved = [&]() { if (ft) return (ft->m & FB_ROOF) != 0; if (!tp) return fitBox(roads(), boxB(b0)).fit != 0; if (tp->atr < tp->nr) return tp->roof[tp->atr++] != 0; ST.miss++; return fitBox(roads(), boxB(b0)).fit != 0; };
  bool boxed = false; if (roof == RF_gable || roof == RF_hip || roof == RF_skillion) { boxed = true; if (!b0.ok || b0.hw > 14 || A / b0.ar < 0.7 || ((ft || !F.through) && moved())) roof = RF_flat; }
  const bool glassTop = st.glass && roof != RF_flat;
  if (roof != RF_flat) { const double rad = sqr(A / PI); rise = R.rh > 0 ? R.rh : roof == RF_pyramid ? lo(H * 0.6, rad * 1.6) : roof == RF_dome ? lo(H * 0.5, rad) : lo(b0.hw * (roof == RF_skillion ? 0.5 : 0.75), 5); if (!glassTop && boxed) rise = lo(rise, b0.hw * (roof == RF_skillion ? 1.2 : 1.6)); rise = lo(rise, H - 1); }
  int pad = -1; if (tall && roof == RF_flat && !capped) for (int i = 0; i < CT.np && pad < 0; i++) if (inside(P, CT.p[i].x, CT.p[i].z)) pad = i;
  Crown cr = {0, 0, 0, 0}; bool mast = false; if (tall && !part && roof == RF_flat && rc == 0 && top > 70 && pad < 0 && !capped) { for (int i = 0; i < CT.nm && !mast; i++) mast = inside(P, CT.m[i].x, CT.m[i].z); const double hc = hash(o, 29);
    if (!mast && b0.ok && A / b0.ar > 0.78 && b0.hw > 9) { if (st.glass) { if (hc < 0.75) cr = {1, lo(10, 5 + top * 0.015), 0, 0}; } else if (st.prewar) cr = {2, hi(12, lo(45, top * 0.2)), top > 150 && b0.hw > 14 ? 2 : 1, hc < 0.4 ? 1 : hc < 0.65 ? 2 : 0}; } }
  const double eave = yTop - rise - (cr.kind ? cr.h : 0); const u32 n0 = M.n, fb = B.fw->box.n, fk = B.fw->tank.n; bool wt = false;
  if (pad >= 0) { nPads++; const double q[4] = {(double)pad, eave, gm, (double)P.n}; padsV->put(q, 4); if (b0.ok) padsV->put(&b0.cx, 7); else for (int i = 0; i < 7; i++) padsV->push(NUL); padsV->put((const double*)P.p, P.n * 2); }
  M.seed = ti(hseed * 255); M.yg = yFloor; M.color(st.col);
  // ---- walls
  const double parapet = roof == RF_flat && !part && !capped && cr.kind != 1 && (tall || A > 120 || st.cornice) ? (st.glass ? 1.2 : st.cornice || st.prewar ? 1.0 : 0.9) : 0; F2T F2 = {}; if (!raised) F2 = facades(st, kind, parapet > 0, eave - yFloor); double yfV = yFloor, flV = st.fl;
  if (F2.on) { const double up = eave - yFloor - F2.gH, nU = hi(1, jround(up / st.fl)); flV = up / nU; yfV = F2.gH > 0 ? yFloor + F2.gH - flV : yFloor; M.top = parapet ? nU + (F2.gH > 0 ? 1 : 0) : 0; }
  auto walls = [&](double fall) -> u8* { if (ft) { u8* q = mk0<u8>(T, P.n); if (ft->walls && !(ft->m & FB_FAR && !fall)) for (int k = 0; k < P.n; k++) q[k] = ft->walls[k >> 3] >> (k & 7) & 1; return q; } if (tp && tp->atw < tp->nw) { tp->atw++; const int n = ti(*tp->walls); u8* q = mk0<u8>(T, n > P.n ? n : P.n); for (int k = 0; k < n; k++) q[k] = tp->walls[1 + k] != 0; tp->walls += 1 + n; return q; } if (tp) ST.miss++; return streetWalls(T, roads(), P, REACH, fall); };
  const u8* street = F2.on ? walls(F2.gH > 0 && !st.row && st.cell != C_CLAP_WIN ? FRONT : 0) : 0; const double wTop = eave + parapet;
  if (!raised && !st.kiosk && !st.row && st.cell != C_CLAP_WIN && kind != 2 && eave - yFloor >= 7) { const u8* fr = street ? street : walls(FRONT); bool any = false; for (int k = 0; k < P.n; k++) any |= fr[k]; if (any) { ST.front++; if (part) ST.parts++; if (F2.on && F2.gH > 0) ST.ground++; else if (missV->n < 20) { const double q[4] = {jround(mx), jround(mz), (double)st.cell, jround(eave - yFloor)}; missV->put(q, 4); } } }
  const bool pass = F.np > 0; double gPass = 0; if (pass) { gPass = R.g1; for (int k = 0; k < P.n; k++) { const double y = wpH[I.wp + k]; if (y == y) gPass = hi(gPass, y); } } const Over* ov = F.ov; const double yPass = ov ? ov->y : pass ? gPass + PCLEAR : 0; const bool cut = ov || (pass && yPass > yBase + 0.5 && yPass < eave - 2);
  // (the street front stands higher than the lowest ground (lift): plain wall under the front's own floor, and elsewhere under the lowest whole one)
  const int plinth = st.cell == C_CLAP_WIN ? C_CLAP : plainOf(st.cell); const double yRear = F2.on ? yfV + cei((R.g0 - 0.3 - yfV) / flV) * flV : yFloor + cei((R.g0 - 0.3 - yFloor) / st.fl) * st.fl; const bool split = lift > 0;
  auto inPass = [&](double x, double z) { for (int i = 0; i < F.np; i++) if (segD(F.pass[i], x, z) < F.pass[i][4]) return true; return false; };
  Steps* steps = 0; if (ft && ft->walk && street && !raised && F2.on && F2.gH > 0) { steps = mk0<Steps>(T, P.n); const u8* q = ft->walk; for (int k = 0; k < P.n; k++) if (ft->walls[k >> 3] >> (k & 7) & 1) { const Pt &a = P.p[k], &b = P.p[k + 1 == P.n ? 0 : k + 1]; const double L = h2(b.x - a.x, b.z - a.z); if (street[k] && L > 1) steps[k] = stepsOf(q, st, F2, gWalk + lift, L, yFloor, eave, yfV, flV); q = walkNext(q); } }
  // a wall whose ground floor goes in steps: each stretch from the ground up to one line over them all, and one wall from there to the roof, let down over them by LAP: its corners are whole 6 cm, so theirs lie a little off its plane. Far off it's the plain wall
  // A tall building's stretches are drawn by its low tile, which stands only near the camera (city.cpp: building() again, B.foot), so that the whole city's needn't be kept: here only the
  // wall over them, and the whole wall for far off, which is what's drawn till the tile's there (town.h). Not where the tile wouldn't have them, or something else is in the way
  B.split = false; const bool apart = tall && steps && M.cut && CT.cut && CT.farW && !ov && !F.np && F2.front >= NCELL && CT.t[I.tile].nLow && I.ck == cellKey(R.P, 500, &CT.t[I.tile]); if (B.foot && !apart) return; bool inRing = false;
  auto stepped = [&](Pt p, Pt r, const Steps& S, double y0, double y1, double t0, double t1) {
    const double L = h2(r.x - p.x, r.z - p.z), nb = hi(1, jround(L / st.bay)), u0 = F2.endDoor ? 0 : -flo(nb / 2), top_ = M.top; const bool far_ = M.far; const u32 i0 = M.I->n; M.far = false; double UP = -INF; for (int i = 0; i < S.n; i++) UP = hi(UP, S.s[i].up - S.s[i].top < 0.06 ? S.s[i].top : S.s[i].up); UP = lo(UP, y1); const bool split = apart && inRing && y1 - UP >= 0.05; if (split) B.split = true; if (B.foot && !split) { M.far = far_; return; }
    if (!split || B.foot) for (int i = 0; i < S.n; i++) { const Step& s = S.s[i]; const double a = hi(t0, s.b0 / nb), b = lo(t1, s.b1 / nb); if ((b - a) * L < 0.05) continue; auto pc = [&](double ya, double yb, double yf, int cell, double bay, double fl, double u) { ya = hi(ya, y0); yb = lo(yb, y1); if (yb - ya >= 0.05) M.wall(p.x, p.z, r.x, r.z, ya, yb, yf, cell, bay, fl, u, a, b); };
      M.top = 0; double U = s.up; if (s.none) pc(y0, U, U, plinth, 3, 3, 0); else { if (s.base) pc(y0, s.y, s.y, plinth, 3, 3, 0); M.yg = s.y; pc(s.base ? s.y : s.y - BASE, s.top, yfV, F2.front, st.bay, flV, u0); M.yg = yFloor; const double gap = s.up - s.y - F2.gH; if (s.up - s.top < 0.06) U = s.top; else if (gap >= MEZZ) pc(s.top, s.up, s.up - gap, st.cell, st.bay, gap, u0); else pc(s.top, s.up, s.top, plinth, 3, 3, 0); }
      if (U < UP - 0.05) pc(U, UP, yfV, st.cell, st.bay, flV, u0); }
    if (B.foot) { M.top = top_; return; } if (split) M.footY = y0; else if (far_) { const u32 i1 = M.I->n; M.wall(p.x, p.z, r.x, r.z, y0, UP, yfV, st.cell, st.bay, flV, u0, t0, t1); for (u32 i = i1; i < M.I->n; i++) W::push2(*M.A, M.fq, M.nQ, M.cQ, M.I->p[i]); M.I->n = i1; W::push2(*M.A, M.cutR, M.nR, M.cR, i0); W::push2(*M.A, M.cutR, M.nR, M.cR, i1); }
    M.top = top_; M.far = far_; if (y1 - UP >= 0.05) { M.yg = -1000; /* (nothing of a ground floor in it) */ M.wall(p.x, p.z, r.x, r.z, UP - LAP, y1, yfV, F2.front, st.bay, flV, u0, t0, t1); M.yg = yFloor; } M.footY = NUL; };
  auto face = [&](Pt p, Pt r, int k, bool front, double y0, double y1, double t0, double t1) { if (front && steps && steps[k].n) { stepped(p, r, steps[k], y0, y1, t0, t1); return; } if (B.foot) return; const double u0 = F2.on && front && !F2.endDoor ? -flo(hi(1, jround(h2(r.x - p.x, r.z - p.z) / st.bay)) / 2) : 0; const bool shopRow = front && F2.on && F2.gH > 0; if (const double yP = shopRow ? yFloor : yRear; ft && shopRow && !split) y0 = hi(y0, yFloor - BASE); else if (split && y0 < yP) { const double t = M.top; M.top = 0; M.wall(p.x, p.z, r.x, r.z, y0, lo(yP, y1), yP, plinth, 3, 3, 0, t0, t1); M.top = t; if (yP >= y1) return; y0 = yP; }
    if (F2.on) M.wall(p.x, p.z, r.x, r.z, y0, y1, yfV, front ? F2.front : F2.rear, st.bay, flV, u0, t0, t1); else M.wall(p.x, p.z, r.x, r.z, y0, y1, yFloor, st.cell, st.bay, st.fl, 0, t0, t1); };
  Vec<int> wI(T, tall ? P.n + 64 : 1), wX(T, steps ? P.n * 2 : 1); /* (wX: where each stepped wall's far quads are in M.xq) */ auto ring = [&](Ring Q, bool inner) { const int n = Q.n;
    for (int k = 0; k < n; k++) { if (tall) wI.push(M.L[0].n); const Pt &a = Q.p[k], &b = Q.p[k + 1 == n ? 0 : k + 1], p = inner ? a : b, r = inner ? b : a; const bool front = street && !inner && street[k];
      auto wall = [&](double y0, double t0, double t1) { face(p, r, k, front, y0, wTop, t0, t1); };
      const u32 q0 = M.nQ; if (ov) wall(yPass, 0, 1); else if (!cut) wall(yBase, 0, 1); else spans(p, r, inPass, [&](double t0, double t1, bool over) { wall(over ? yPass : yBase, t0, t1); });
      if (steps && !inner && tall && !B.foot) { const bool x = front && steps[k].n && M.far; wX.push(x ? (int)M.nX : -1); if (x) for (u32 q = q0; q < M.nQ; q++) W::push2(*M.A, M.xq, M.nX, M.cX, M.fq[q]); wX.push(x ? (int)M.nX : -1); } } if (tall) wI.push(M.L[0].n); };
  const double topW = M.top; inRing = true; ring(P, false); inRing = false; if (B.foot) { M.top = 0; return; } for (int h = 0; h < F.nh; h++) ring(F.H[h], true); M.top = 0; if (cut && !ov) { passage(M, P, F.pass, F.np, yBase, yPass); const double q[3] = {mx, mz, (double)F.np}; passV->put(q, 3); }
  // ---- relief: what it needs kept (made near the camera only)
  const bool partTop = roof == RF_flat && part && eave - yFloor > 12;
  if (CT.relLv && !st.kiosk && ((roof == RF_flat && !part && parapet > 0) || partTop || (F2.on && !raised))) { B.curRel = B.rd->n; double* d = B.rd->more(DH + P.n * 3); fill_(d, 0, DH * 8);
    d[D_o] = o; d[D_ck] = I.ck; d[D_n] = P.n; d[D_hasStreet] = street != 0; d[D_hasF2] = F2.on; d[D_yFloor] = yFloor; d[D_eave] = eave; d[D_wTop] = wTop; d[D_parapet] = roof == RF_flat && !part ? parapet : 0; d[D_part] = partTop; d[D_yfV] = yfV; d[D_flV] = flV; d[D_raised] = raised; d[D_cut] = cut; d[D_top] = top; d[D_kind] = kind; d[D_tall] = tall; d[D_seed] = M.seed; d[D_yg] = yFloor - lift; d[D_cell] = st.cell; d[D_col] = st.col; d[D_bay] = st.bay; d[D_glass] = st.glass; d[D_row] = st.row; d[D_prewar] = st.prewar; d[D_cornice] = F2.cornice; d[D_shop] = F2.shop; d[D_gH] = F2.gH; d[D_band] = F2.band; d[D_bandCol] = F2.on ? F2.bandCol : NUL; d[D_endDoor] = F2.endDoor;
    cp_(d + DH, P.p, P.n * 16); for (int k = 0; k < P.n; k++) d[DH + 2 * P.n + k] = street ? street[k] : 0;
    if (steps && !cut) for (int k = 0; k < P.n; k++) if (const Steps& S = steps[k]; S.n) { const Pt &a = P.p[k], &b = P.p[k + 1 == P.n ? 0 : k + 1]; const double bw = h2(b.x - a.x, b.z - a.z) / hi(1, jround(h2(b.x - a.x, b.z - a.z) / st.bay)); d = B.rd->p + B.curRel; d[DH + 2 * P.n + k] = 1 + S.n; d[D_tanks] += S.n; for (int i = 0; i < S.n; i++) { const Step& s = S.s[i]; const double q[7] = {s.b0 * bw, s.b1 * bw, s.y, s.top, s.up, (double)s.none, 0}; B.rd->put(q, 7); } } }
  // ---- roof
  Look look = {0, 0, -1}; u32 iR0 = M.L[0].n, iR1 = iR0;
  if (roof == RF_flat) { look = roofLook(st, top, hash(o, 37), hash(o, 41)); M.color(look.col); iR0 = M.L[0].n; M.roof(P, F.H, F.nh, eave, look.cell); RSr[R_flat]++; RC.cells[look.cell]++; bool had = false; for (u32 i = 0; i < cols->n && !had; i++) had = (*cols)[i] == look.col; if (!had) cols->push(look.col); iR1 = M.L[0].n;
    if (cr.kind) crown(B, P, cr, b0, eave, yTop, yfV, flV, F2, look); else if (!part && pad < 0 && !capped && A > 60 && b0.ok && A / b0.ar > 0.6 && b0.hw > 2.2) wt = roofTop(B, kind, P, b0, eave, A, top, look); }
  else if (boxed) { if (glassTop) pitched(M, b0, eave, rise, roof, C_GLASS, st.col, C_GLASS, st.col); else { const bool own = st.rcell >= 0; pitched(M, b0, eave, rise, roof, own ? st.rcell : C_SLATE, own ? st.rcol : pick(P_roofs, h3_), st.cell == C_CLAP_WIN ? C_CLAP : st.cell, st.col); } }
  else { const double cx = mx, cz = mz; M.color(st.glass ? 0xb8c0c8 : st.col); const bool dome = roof == RF_dome; const int rows = dome ? 4 : 1, cell = st.glass ? C_METAL : C_LIME;
    for (int r = 0; r < rows; r++) { const double s0 = dome ? RT[24 + r] : 1, s1 = dome ? RT[25 + r] : 0, y0 = eave + rise * (dome ? RT[29 + r] : 0), y1 = eave + rise * (dome ? RT[30 + r] : 1);
      for (int k = 0; k < P.n; k++) { const Pt &a = P.p[k], &b = P.p[(k + 1) % P.n]; P3 q[4] = {{cx + (b.x - cx) * s0, y0, cz + (b.z - cz) * s0}, {cx + (a.x - cx) * s0, y0, cz + (a.z - cz) * s0}, {cx, y1, cz}, {}}; if (s1 < 0.01) M.poly(q, 3, cell); else { q[2] = {cx + (a.x - cx) * s1, y1, cz + (a.z - cz) * s1}; q[3] = {cx + (b.x - cx) * s1, y1, cz + (b.z - cz) * s1}; M.poly(q, 4, cell); } } } }
  // ---- antenna masts
  for (int i = 0; i < CT.nm; i++) { Mast& m = CT.m[i]; if (m.done || !tall || capped || !inside(P, m.x, m.z) || gm + m.top < yTop + 5) continue; m.done = true; M.color(0xd8dce0); const double ya = yTop - 1, yb = gm + m.top; const double *sn = RT + 34, *cs = RT + 43;
    for (int k = 0; k < 8; k++) { P3 q[4] = {{m.x + sn[k] * 2.2, ya, m.z + cs[k] * 2.2}, {m.x + sn[k + 1] * 2.2, ya, m.z + cs[k + 1] * 2.2}, {m.x + sn[k + 1] * 0.3, yb, m.z + cs[k + 1] * 0.3}, {m.x + sn[k] * 0.3, yb, m.z + cs[k] * 0.3}}; M.poly(q, 4, C_METAL); }
    opHead({m.x, m.z, 1, 0, 2, 2, 0}, yTop, gm + m.top, -2, 0); }
  // ---- over a road or a track: its underside, what stands on the ground below it, platforms, columns (after the roof: the far copy takes these as they are)
  if (ov) { auto prism = [&](Ring Q, double y0, double y1) { for (int k = 0; k < Q.n; k++) { const Pt &a = Q.p[k], &b = Q.p[k + 1 == Q.n ? 0 : k + 1]; M.wall(b.x, b.z, a.x, a.z, y0, y1, y0, C_CONCRETE, 3, 3); } };
    M.color(0xa8a49c); M.roof(P, F.H, F.nh, yPass, C_CONCRETE, true); for (int i = 0; i < ov->nSlab; i++) { const Ring Q = ov->slab[i]; prism(Q, yPass, yPass + SLAB); M.roof(Q, 0, 0, yPass + SLAB, C_CONCRETE); M.roof(Q, 0, 0, yPass, C_CONCRETE, true); }
    for (int i = 0; i < ov->nLeg; i++) { const Pt c = ov->leg[i]; Pt q[4] = {{c.x - COLUMN, c.z - COLUMN}, {c.x + COLUMN, c.z - COLUMN}, {c.x + COLUMN, c.z + COLUMN}, {c.x - COLUMN, c.z + COLUMN}}; Ring Q = {q, 4}; if (area(Q) < 0) flip(Q); prism(Q, ov->foot[i] - 1, yPass); }
    for (int i = 0; i < ov->nLow; i++) { const Ring Q = ov->low[i]; for (int k = 0; k < Q.n; k++) { const Pt a = Q.p[k], b = Q.p[k + 1 == Q.n ? 0 : k + 1]; double t0, t1; const int w = alongWall(P, a, b, &t0, &t1); if (w >= 0) { M.color(st.col); M.top = topW; face(P.p[w + 1 == P.n ? 0 : w + 1], P.p[w], w, street && street[w], yBase, yPass, 1 - t1, 1 - t0); M.top = 0; } else { M.color(0xa8a49c); M.wall(b.x, b.z, a.x, a.z, yBase, yPass, yBase, C_CONCRETE, 3, 3); } } } }
  // ---- its far copy's numbers (farRec)
  int far = -1; if (tall) { far = PK.n++; const double q[FNP] = {I.top, (double)curCell, (double)((cut || (split && yFloor - yBase > LY0) ? 1 : 0) | (roof == RF_flat ? 2 : 0) | (F2.on ? 4 : 0) | (F2.endDoor ? 8 : 0) | (street ? 16 : 0)), (double)F2.front, (double)F2.rear, (double)st.col, st.bay, (double)st.cell, st.fl, (double)look.col, (double)look.cell, (double)M.seed, yBase, wTop, yfV, flV, yFloor, eave, topW, (double)iR0, (double)iR1, (double)M.L[0].n, (double)(PK.rings->n / 3), 1.0 + F.nh}; float* f = PK.prm->more(FNP); for (int i = 0; i < FNP; i++) f[i] = q[i]; int at = 0;
    for (int h = 0; h <= F.nh; h++) { const Ring Q = h ? F.H[h - 1] : P; int* r = PK.rings->more(3); r[0] = Q.n; r[1] = PK.str->n; r[2] = PK.edges->n; i16* p = PK.pts->more(Q.n * 2); u8* s = PK.str->more(Q.n); for (int k = 0; k < Q.n; k++) { p[k * 2] = ti(jround((Q.p[k].x - M.cx) * PQ)); p[k * 2 + 1] = ti(jround((Q.p[k].z - M.cz) * PQ)); s[k] = !h && street && street[k] ? steps && steps[k].n ? M.far ? 3 : 2 : 1 : 0; } PK.edges->put(wI.p + at, Q.n + 1); at += Q.n + 1; if (!h && wX.n) { for (u32 k = 0; k < wX.n; k++) if (wX.p[k] >= 0) PK.fix->push(PK.edges->n + k); PK.edges->put(wX.p, wX.n); } } PK.t->push(-1); }
  if (!b0.ok) return;
  // ---- the collision boxes
  Box one = boxB(b0); bool cut1 = false; Box* own = 0; int nOwn = 0; if (ft && ft->box) { own = mk<Box>(T, 256); nOwn = fitBoxes(ft->box, tileMid(CT.t[I.tile]), own); }
  if (!F.through && !ft) { bool fit = false; if (tp) { tp->usedBox = true; if (tp->box) { one.x = tp->box[0]; one.z = tp->box[1]; one.hl = tp->box[2]; one.hw = tp->box[3]; fit = true; } } else { const Box f = fitBox(roads(), one); if (f.fit) { one.x = f.x; one.z = f.z; one.hl = f.hl; one.hw = f.hw; fit = true; } } cut1 = fit && 4 * one.hl * one.hw < 0.93 * A; }
  const bool mine = nOwn && !ov, lazy = !mine && (cut1 || irr(P, F.H, F.nh, b0)); const int curTile = tall ? -1 : I.tile;
  if (pass && (cut || tp)) { if (tp && tp->bp) { tp->usedBp = true; const double* q = tp->bp; const int n = ti(*q++); for (int i = 0; i < n; i++) { const int m = ti(*q++); Box* C = mk<Box>(T, m + 1); for (int k = 0; k < m; k++, q += 6) C[k] = {q[0], q[1], q[2], q[3], q[4], q[5], 0}; if (cut && m) { const Box b = m > 1 ? boundBox(C, m) : C[0]; opHead(b, R.g0 - 1, yPass, curTile, O_below | (m > 1 ? O_parts : 0)); if (m > 1) { OP->head(ARR, m); for (int k = 0; k < m; k++) partOut(C[k]); } OP->tag(TRUE_); } } }
    else { if (tp) ST.miss++; Roads& G = roads(); Ring parts[64]; const int n = besidePass(P, F.pass, F.np, parts);
      for (int i = 0; i < n; i++) { const Ring Q = parts[i]; const Obb q = obbOf(Q); if (!q.ok) continue; Boxes X; Box *C = 0, self; int m = 0; if (irr(Q, 0, 0, q)) { const bool ok = footBoxesQuick(Q, q.ux, q.uz, X); ST.irr++; if (ok) { ST.boxes += X.n; ST.max = hi(ST.max, X.n); C = X.p; m = X.n; for (int k = 0; k < m; k++) C[k] = fitBox(G, C[k]); } } if (!C) { self = fitBox(G, boxB(q)); C = &self; m = 1; }
        int c = 0; for (int k = 0; k < m; k++) { const Box f = C[k]; static const double E[4][2] = {{1, 1}, {-1, 1}, {-1, -1}, {1, -1}}; Pt w[4]; for (int e = 0; e < 4; e++) w[e] = {f.x + f.ux * f.hl * E[e][0] - f.uz * f.hw * E[e][1], f.z + f.uz * f.hl * E[e][0] + f.ux * f.hw * E[e][1]}; if (intrusion(G, {w, 4}) < 0.25) C[c++] = f; }
        if (cut && c) { const Box b = c > 1 ? boundBox(C, c) : C[0]; opHead(b, R.g0 - 1, yPass, curTile, O_below | (c > 1 ? O_parts : 0)); if (c > 1) { OP->head(ARR, c); for (int k = 0; k < c; k++) partOut(C[k]); } OP->tag(TRUE_); } } } }
  auto boxes = [&](const Box* C, int m, double y0, double y1, int f) { opHead(m > 1 ? boundBox(C, m) : C[0], y0, y1, curTile, f | (m > 1 ? O_parts : 0)); if (m > 1) { OP->head(ARR, m); for (int k = 0; k < m; k++) partOut(C[k]); } if (f) OP->tag(TRUE_); };
  if (ov) { auto round = [&](Ring Q, double y0, double y1, int f) { const Obb q = obbOf(Q); if (q.ok) { const Box b = boxB(q); boxes(&b, 1, y0, y1, f); } }; if (nOwn) boxes(own, nOwn, R.g0 - 1, yPass, O_below); else for (int i = 0; i < ov->nLow; i++) round(ov->low[i], R.g0 - 1, yPass, O_below);
    for (int i = 0; i < ov->nSlab; i++) round(ov->slab[i], yPass, yPass + SLAB, 0); for (int i = 0; i < ov->nLeg; i++) { const Box b = {ov->leg[i].x, ov->leg[i].z, 1, 0, COLUMN, COLUMN, 0}; boxes(&b, 1, ov->foot[i] - 1, yPass, 0); } }
  const u32 nb = B.fw->box.n - fb, nk = B.fw->tank.n - fk; const bool fixed = pad >= 0; Box eb = mine ? nOwn > 1 ? boundBox(own, nOwn) : own[0] : one; if (lazy) { eb = boxB(b0); eb.hl = b0.hl + 1; eb.hw = b0.hw + 1; } Out& O = *OP; const u32 me = nOps;
  opHead(eb, cut ? yPass : raised ? yBase : R.g0 - 1, yTop, curTile, (mine && nOwn > 1 ? O_parts : 0) | (F.through ? O_through : 0) | (cut ? O_passage : 0) | (fixed ? O_fixed : O_dk | O_look | O_re | O_rng | (wt ? O_type : 0)) | (lazy ? O_lz | O_lzT : 0)); if (mine && nOwn > 1) { O.head(ARR, nOwn); for (int k = 0; k < nOwn; k++) partOut(own[k]); } if (F.through) O.tag(TRUE_); if (cut) O.tag(TRUE_); if (fixed) O.tag(TRUE_);
  else { O.head(CID, o); O.head(OBJ, k_look); O.num(st.cell); O.num(st.col); O.num(look.kind >= 0 ? look.col : 0x5c5a56); O.yes(st.glass); if (wt) O.str(S_waterTower); }
  if (lazy) { O.head(ARR, 6); O.ring(P); if (F.nh) { O.head(ARR, F.nh); for (int h = 0; h < F.nh; h++) O.ring(F.H[h]); } else O.head(NUMS, 0); O.objn(k_q, &b0.cx, 4); O.yes(!F.through && !ft); O.head(ARR, 1); one.fit = 0; partOut(one); O.yes(A > 10000); O.str(tileStr(I.tile)); }
  ST.n++; if (fixed) return; O.tag(TRUE_); O.head(ARR, 1 + (nb ? 1 : 0) + (nk ? 1 : 0)); auto rng = [&](int s, double from, double n) { if (s < 0) { const double q[3] = {I.ck, from, n}; O.nums(q, 3); return; } O.head(ARR, 3); O.str(s); O.num(from); O.num(n); }; rng(tall ? S_M : -1, n0, M.n - n0); if (nb) rng(tall ? S_b : S_box, fb, nb); if (nk) rng(tall ? S_t : S_tank, fk, nk);
  if (far >= 0) PK.t->p[far] = me;
}
NI static void occluder(Bld& B) {
  const Item& I = *B.I; const Rec& R = I.R; const Foot& F = I.F; if (!F.ok || F.through || F.np || !(R.top > 0 || R.lv > 0)) return; const bool part = R.flags & 1; const double mh = part && B.hasBase ? B.lastBase : R.mh; if (part && mh > 0.5) return; double top = R.top > 0 ? R.top : R.lv * 3.2 + 1; if (top < 7) return;
  if (footArea(F) < (jobTall ? 120 : LOW_A)) return; top = hi(top, mh + 2.5); if (I.ft && I.ft->m & FB_CAP) top = lo(top, I.ft->cap / 4.0); const int rc = R.roof; const double H = top - (part ? mh : 0); double cut = rc == 0 || rc == 11 ? (jobTall && !part && rc == 0 && top > 70 ? hi(12, lo(45, top * 0.2)) : 0) : R.rh > 0 ? R.rh : hi(5, H * 0.6); if (top < 11.5) cut = hi(cut, 5);
  const double y0 = R.g0, y1 = (R.g0 + R.g1) / 2 + top - cut - 0.5; if (y1 - y0 < 5) return; const Obb b = obbOf(F.P); if (!b.ok || b.hw - 2 < 1.5) return; Mark mk_(T); int m = F.P.n, *C = mk<int>(T, F.nh + 1); C[0] = m; for (int h = 0; h < F.nh; h++) m += C[h + 1] = F.H[h].n; Pt* q = mk<Pt>(T, m); cp_(q, F.P.p, F.P.n * 16); int at = F.P.n; for (int h = 0; h < F.nh; h++) { cp_(q + at, F.H[h].p, F.H[h].n * 16); at += F.H[h].n; }
  const double f[7] = {b.cx, b.cz, b.ux, b.uz, b.hl, b.hw, 2}; double r[4]; if (!inscribed_in((double*)q, C, F.nh + 1, f, mk<double>(T, m + 2), r)) return; const double hh = (y1 - y0) / 2; Out& O = *OC; nOcc++;
  O.head(OBJ, jobTall ? k_occT : k_occ); O.num(r[0]); O.num(y0 + hh); O.num(r[1]); O.num(b.ux); O.num(b.uz); O.num(r[2]); O.num(r[3]); O.num(hh); O.num(h3(r[2], r[3], hh)); O.num((r[2] + r[3]) * hh); O.head(CID, R.o); O.num(I.ck); O.tag(NULL_); O.num(0); const double w[7] = {b.cx, b.cz, b.ux, b.uz, b.hl + 1, b.hw + 1, (R.g0 + R.g1) / 2 + top + 1}; O.nums(w, 7); if (jobTall) O.str(tileStr(I.tile));
}
