// An irregular building's own boxes (setback.js: an L's, a courtyard's, a tower's off a podium), worked out when something first comes near it: seconds for a whole city, and a flight meets a few hundred. What
// asks: what runs into it (hits.h know), its signs (signs.h). They stay with the building (solids.h Stand.part) till its tile goes.
//   a city's     its footprint is in its build's answer still (cityBuild.h O_lz). Kept off the streets by the lines about its tile; those not in yet: boxes that only hug its walls, and asked for again next time
//   a village's  its footprint is in its record; kept off the place's roads (village.h)
//   refined      one so big that its boxes leave a tenth of it bare is cut into squares, each boxed on a grid of its own, a piece at a time in a frame's spare time (step): its first ones stand till then
// The rules are setback.js's (its text is a bake's key: it stays, for the bakes)
#pragma once
#include "cityHost.h"
namespace game {
namespace vil {
static const double F_RETRY = 0.95, F_EAGER = 10000, F_TILED = 1500, F_TILE = 60;
// boxes that cover a footprint (H: its holes): F, in the scratch arena; refine: they leave it too bare, and it is to be cut into squares. false: none
static bool footBoxes(Ring P, const Ring* H, int nh, double ux, double uz, bool tiles, Boxes& F, bool& refine) {
  refine = false; Boxes B; if (!footPass(P, ux, uz, 0, false, B, H, nh)) return false; F = B; if (!(B.cov < F_RETRY || B.dropped)) return true; if (B.area > F_EAGER && tiles) { refine = true; return true; }
  Boxes G; if (footPass(P, ux, uz, &FINE, false, G, H, nh) && G.cov > B.cov + 0.01) F = G;
  if (F.cov < 0.9 && !(tiles && F.area > F_TILED)) { // (a small one still bare: the fine pass again, starting in the frames of its longest walls that run some other way, up to 3)
    struct E3 { double l, x, z; }; E3* E = mk<E3>(T, (u32)P.n + 1); int ne = 0, nt = 1; for (int k = 0, m = P.n - 1; k < P.n; m = k++) { const double dx = P.p[k].x - P.p[m].x, dz = P.p[k].z - P.p[m].z, l = h2(dx, dz); if (l > 1) E[ne++] = {l, dx / l, dz / l}; }
    sortS(E, (u32)ne, [](const E3& a, const E3& b) { return a.l > b.l; }); double tried[4] = {atan2_(uz, ux)};
    for (int e = 0; e < ne && nt <= 3; e++) { const double a = atan2_(E[e].z, E[e].x); bool same = false; for (int t = 0; t < nt; t++) same |= turnOf(a, tried[t]) <= D3; if (same) continue; tried[nt++] = a; if (footPass(P, E[e].x, E[e].z, &FINE, false, G, H, nh) && G.cov > F.cov + 0.01) F = G; }
  }
  refine = tiles && F.cov < 0.9 && F.area > F_TILED; return true;
}
// those kept off the roads (I; none: as they are), and more for what one moved in leaves bare: L, n of them
static Box* offRoads(Ring P, const Ring* H, int nh, double ux, double uz, const Boxes& B, Roads* I, int& n) {
  Box* L = mk<Box>(T, (u32)B.n + 1); bool moved = false; for (n = 0; n < B.n; n++) { L[n] = I ? fitBox(*I, B.p[n]) : B.p[n]; moved |= L[n].fit != 0; } if (!moved || B.area > F_EAGER) return L;
  Boxes M; if (!footPass(P, ux, uz, &FINE, false, M, H, nh, L, n)) return L; Box* A = mk<Box>(T, (u32)(n + M.n)); cp_(A, L, (u32)n * sizeof(Box)); for (int k = 0; k < M.n; k++) A[n++] = I ? fitBox(*I, M.p[k]) : M.p[k]; return A;
}
// boxes in one frame that share a whole face (to 5 cm) made one, a pass at a time till none do
static int joined(Box* L, int n) {
  for (bool some = true; some;) {
    some = false;
    for (int i = 0; i < n; i++) for (int j = n - 1; j > i; j--) {
      const Box a = L[i], b = L[j]; const double d = a.ux * b.ux + a.uz * b.uz; if (ab(d) < 0.99999 && ab(a.ux * b.uz - a.uz * b.ux) < 0.99999) continue; const double r = a.hl + a.hw + b.hl + b.hw; if (ab(a.x - b.x) > r || ab(a.z - b.z) > r) continue;
      const double fx = a.ux, fz = a.uz, cu = b.x * fx + b.z * fz, cv = -b.x * fz + b.z * fx, au = a.x * fx + a.z * fz, av = -a.x * fz + a.z * fx, pl = ab(d) > 0.5 ? b.hl : b.hw, pw = ab(d) > 0.5 ? b.hw : b.hl, A[2][2] = {{au - a.hl, au + a.hl}, {av - a.hw, av + a.hw}}, B[2][2] = {{cu - pl, cu + pl}, {cv - pw, cv + pw}};
      for (int x = 0; x < 2; x++) {
        const int o = 1 - x; if (ab(A[o][0] - B[o][0]) > 0.05 || ab(A[o][1] - B[o][1]) > 0.05 || (ab(A[x][1] - B[x][0]) > 0.05 && ab(B[x][1] - A[x][0]) > 0.05)) continue; double R[2][2]; R[x][0] = lo(A[x][0], B[x][0]); R[x][1] = hi(A[x][1], B[x][1]); R[o][0] = hi(A[o][0], B[o][0]); R[o][1] = lo(A[o][1], B[o][1]);
        const double mu = (R[0][0] + R[0][1]) / 2, mv = (R[1][0] + R[1][1]) / 2; L[i] = {mu * fx - mv * fz, mu * fz + mv * fx, fx, fz, (R[0][1] - R[0][0]) / 2, (R[1][1] - R[1][0]) / 2, 0}; for (int q = j; q + 1 < n; q++) L[q] = L[q + 1]; n--; some = true; break;
      }
    }
  }
  return n;
}
}
// what a building's boxes are made of. P, H: its outline and holes, in the scratch arena; fit: kept off the roads; tile: the city's, whose lines those are (-1: a village's); one: the box it has if none can be made (parts: they are given as they are, n of them)
struct Outline { vil::Ring P; vil::Ring* H; int nh; double ux, uz; bool fit; int tile; vil::Box one; game::Block* parts; int n; };
struct Finer {
  struct Big { Solids* so; i32 k, dk, tile, nh, nu, nv, at; u32 no; vil::Pt* p; i32* n; double ux, uz, u0, v0, su, sv; bool fit; Row<vil::Box> out; }; // (a building being cut into squares: nu x nv of them, `at` the next; no: which building it was, solids.h Stand.no; p: its rings' points, n: how many each has)
  Row<Big> big; i32 irr, boxes, most, pieces, moved; struct { double cells, verts; i32 walls, boxes, big; } worst; // (what it came to, for the tests: worst: the most work any one took)
  static citystream::Stream* cityOf(const Solids* S) { for (int k = 0; k < skylines().n; k++) if (skylines().p[k]->so == S) return skylines().p[k]->S; return 0; }
  // what building k's boxes are to be made of, wherever it is written. false: it is as it is
  static bool outline(const Solids* S, int k, Outline& o) {
    using namespace vil; const Stand& t = S->s.p[k]; memset((void*)&o, 0, sizeof o); o.tile = -1;
    if (const Village* V = (const Village*)S->homes) { const vil::Rec& R = V->recs.p[k]; if (!(R.flags & RF_IRR)) return false; const double* p = V->fps.p + R.fp; o.P = {(Pt*)p, (int)R.nfp}; o.ux = p[R.nfp * 2]; o.uz = p[R.nfp * 2 + 1]; o.fit = !(R.flags & RF_THROUGH); const float* b = R.cb; o.one = {b[0], b[1], b[2], b[3], b[4], b[5], 0}; return true; }
    if (t.tape < 0) return false; const u16* W = S->told.p[t.tape].wide; if (const double* a = S->says(t, 0)) { o.n = (int)a[1]; o.parts = mk<game::Block>(vil::T, (u32)o.n + 1); a += 2; for (int q = 0; q < o.n; q++) { boxAt(a, o.parts[q]); a = Solids::past(a, W); } return true; }
    const double* a = S->says(t, 8); if (!a || (int)a[0] != Solids::ARR) return false; a += 2; const auto ring = [&](const double*& r) { Ring q = {(Pt*)(r + 2), (int)r[0] == Solids::PAIRS ? (int)r[1] : 0}; r = Solids::past(r, W); return q; };
    o.P = ring(a); const double* h = a; a = Solids::past(a, W); if ((int)h[0] == Solids::ARR) { o.nh = (int)h[1]; o.H = mk<Ring>(vil::T, (u32)o.nh + 1); h += 2; for (int q = 0; q < o.nh; q++) o.H[q] = ring(h); }
    o.ux = a[4]; o.uz = a[5]; a = Solids::past(a, W); o.fit = (int)a[0] == nyc_TRUE; a++; game::Block b; boxAt(a + 2, b); o.one = {b.x, b.z, b.ux, b.uz, b.hl, b.hw, 0}; const double* l = S->says(t, 9); o.tile = l ? S->told.p[t.tape].own[(int)l[1]] : -1; return true;
  }
  static const int nyc_TRUE = 2; // (cityOut.h TRUE_, numPack.js)
  // a box as an answer has it: six numbers in a row, or (one moved off the street) each with its tag
  static void boxAt(const double* a, game::Block& b) { double* o = &b.x; if ((int)a[0] == Solids::OBJN) { for (int q = 0; q < 6; q++) o[q] = a[2 + q]; return; } for (int q = 0; q < 6; q++) o[q] = a[3 + q * 2]; }
  // the lines about a city's tile, as fitBox asks them (in the scratch arena), or a village's roads. false: they aren't in yet
  static bool roadsOf(const Solids* S, const Outline& o, vil::Roads*& I) {
    I = 0; if (!o.fit) return true; if (o.tile < 0) { if (S->homes) I = &((vil::Village*)S->homes)->roads; return true; } citystream::Stream* C = cityOf(S); if (!C) return true;
    const int n = C->linesOf(o.tile); if (n < 0) return false; I = vil::mk0<vil::Roads>(vil::T, 1); vil::indexSegs(vil::T, *I, C->t[o.tile].line, n, C->setS); return true;
  }
  // handed over: in the memory the solids are in (a city's: the session's)
  static void give(Solids* S, int k, const vil::Box* L, int n, int known) { const auto put = [&] { game::Block* b = anew<game::Block>((u32)n + 1); for (int q = 0; q < n; q++) b[q] = {L[q].x, L[q].z, L[q].ux, L[q].uz, L[q].hl, L[q].hw}; S->parts(k, b, n, known); }; if (S->homes) put(); else { AtHome h; put(); } }
  void know(Solids* S, int k) {
    if (S->s.p[k].known == 1) return; Aside aside; areset(); vil::Mark m(vil::T); Outline o; if (!outline(S, k, o)) { S->s.p[k].known = 1; return; } if (o.parts) { AtHome h; S->parts(k, o.parts, o.n, 1); return; }
    using namespace vil; Roads* I; const auto w0 = vil::WORK; Boxes B; bool refine; if (!roadsOf(S, o, I)) { if (S->s.p[k].known == 2) return; const bool any = footBoxes(o.P, o.H, o.nh, o.ux, o.uz, true, B, refine); give(S, k, any ? B.p : 0, any ? B.n : 0, 2); return; }
    irr++; if (!footBoxes(o.P, o.H, o.nh, o.ux, o.uz, true, B, refine)) { give(S, k, &o.one, 1, 1); return; } int n = B.n; const vil::Box* L = o.fit ? offRoads(o.P, o.H, o.nh, o.ux, o.uz, B, I, n) : B.p; give(S, k, L, n, 1); for (int q = 0; q < n; q++) moved += L[q].fit != 0; /* (kept off a road: moved) */
    boxes += B.n; most = most > B.n ? most : B.n; const double c = vil::WORK.cells - w0.cells, v = vil::WORK.verts - w0.verts; if (c + v > worst.cells + worst.verts) worst = {c, v, o.P.n, n, B.area > F_EAGER}; if (refine) cut(S, k, o);
  }
  // ---- cut into squares F_TILE across, in its own frame
  void cut(Solids* S, int k, const Outline& o) {
    using namespace vil; const Stand& t = S->s.p[k]; int n = o.P.n; for (int h = 0; h < o.nh; h++) n += o.H[h].n; Big b = {S, k, t.dk, o.tile, o.nh, 0, 0, 0, t.no, (Pt*)halloc((u32)n * sizeof(Pt) + 8), (i32*)halloc((u32)o.nh * 4 + 8), o.ux, o.uz, INF, INF, 0, 0, o.fit, {}};
    memcpy(b.p, o.P.p, (u32)o.P.n * sizeof(Pt)); b.n[0] = o.P.n; n = o.P.n; for (int h = 0; h < o.nh; h++) { memcpy(b.p + n, o.H[h].p, (u32)o.H[h].n * sizeof(Pt)); n += b.n[h + 1] = o.H[h].n; } double u1 = -INF, v1 = -INF; for (int q = 0; q < o.P.n; q++) { const Pt& p = o.P.p[q]; const double u = p.x * o.ux + p.z * o.uz, v = -p.x * o.uz + p.z * o.ux; b.u0 = lo(b.u0, u); u1 = hi(u1, u); b.v0 = lo(b.v0, v); v1 = hi(v1, v); }
    b.nu = (int)hi(1, jround((u1 - b.u0) / F_TILE)); b.nv = (int)hi(1, jround((v1 - b.v0) / F_TILE)); b.su = (u1 - b.u0) / b.nu; b.sv = (v1 - b.v0) / b.nv; big.push(b);
  }
  static vil::Ring piece(vil::Ring R, const Big& b, double ua, double va) {
    using namespace vil; const double ub = ua + b.su, vb = va + b.sv; vil::WORK.verts += R.n * 4; Ring Q = clip(R, b.ux, b.uz, 0, 0, ua); if (Q.n >= 3) Q = clip(Q, -b.ux, -b.uz, 0, 0, -ub); if (Q.n >= 3) Q = clip(Q, -b.uz, b.ux, 0, 0, va); if (Q.n >= 3) Q = clip(Q, b.uz, -b.ux, 0, 0, -vb); if (Q.n < 3 || !(ab(area(Q)) > 0.05)) Q.n = 0; return Q;
  }
  void over(int q) { hfree(big.p[q].p); hfree(big.p[q].n); hfree(big.p[q].out.p); big.cut(q); }
  void drop(const Solids* S) { for (int q = big.n; q-- > 0;) if (big.p[q].so == S) over(q); } // (those buildings are gone: what was still to be cut of them too)
  static bool stands(const Big& b) { return b.k < b.so->s.n && b.so->s.p[b.k].on && b.so->s.p[b.k].no == b.no; }
  // one square of the first one there is; the last: its boxes instead of those it had, unless it has been hit since
  void some() {
    Aside aside; areset(); vil::Mark m(vil::T); using namespace vil; Big& b = big.p[0]; pieces++; if (!stands(b)) { over(0); return; }
    while (b.at < b.nu * b.nv) {
      const double ua = b.u0 + b.su * (b.at / b.nv), va = b.v0 + b.sv * (b.at % b.nv); b.at++; const Ring Q = piece({b.p, b.n[0]}, b, ua, va); if (!Q.n) continue; Ring* H = mk<Ring>(vil::T, (u32)b.nh + 1); int nh = 0; double a = ab(area(Q)); Pt* p = b.p + b.n[0]; for (int h = 0; h < b.nh; h++) { const Ring c = piece({p, b.n[h + 1]}, b, ua, va); p += b.n[h + 1]; if (c.n) { H[nh++] = c; a -= ab(area(c)); } }
      Boxes B; bool refine; if (a > 0 && footBoxes(Q, H, nh, b.ux, b.uz, false, B, refine)) for (int e = 0; e < B.n; e++) b.out.push(B.p[e]); return;
    }
    if (b.out.n && !(HITS.wreck && wrHas(HITS.wreck, b.dk))) { const int n = joined(b.out.p, b.out.n); Outline o = {}; o.fit = b.fit; o.tile = b.tile; Roads* I; roadsOf(b.so, o, I); if (I) for (int e = 0; e < n; e++) b.out.p[e] = fitBox(*I, b.out.p[e]); give(b.so, b.k, b.out.p, n, 1); boxes += n; most = most > n ? most : n; } over(0);
  }
  // so much of it: ms, or a number of squares at most (the test stepper: the same whatever the machine)
  void step(double ms, int most_) { const double t = p_clock(); for (int n = 0; big.n && n < most_ && (n == 0 || p_clock() - t < ms); n++) some(); }
};
static Finer& theFiner() { Finer*& F = thePlace->finer; if (!F) { F = (Finer*)halloc(sizeof(Finer)); memset((void*)F, 0, sizeof(Finer)); } return *F; } // (the place's own: made when first asked)
static void finer(Solids* S, int k) { theFiner().know(S, k); }
static void finerDrop(const Solids* S) { if (Finer* F = thePlace->finer) F->drop(S); }
static bool finerStep(double ms, int most) { Finer* F = thePlace->finer; if (F && F->big.n && most) F->step(ms, most); return F && F->big.n; }
}
// building k's own boxes known, as well as they can be now: how many, and where (6 numbers each); 0: it is its box
EX(fnBoxes) int fnBoxes(game::Solids* S, int k) { if (!S->s.p[k].odd) return 0; game::finer(S, k); return S->s.p[k].np; }
EX(fnAt) const game::Block* fnAt(const game::Solids* S, int k) { return S->s.p[k].part; }
// so many ms, or squares at most, of those that are cut up: how many buildings still wait
EX(fnStep) int fnStep(double ms, int most) { game::finerStep(ms, most); const game::Finer* F = thePlace->finer; return F ? F->big.n : 0; }
// what it came to: irregular ones worked out, their boxes, the most of one; the most work any one took: cells, verts, walls, boxes, whether it is a big one; pieces done, big ones waiting
EX(fnSay) const double* fnSay() { static double o[11]; const game::Finer& F = game::theFiner(); const double v[11] = {(double)F.irr, (double)F.boxes, (double)F.most, F.worst.cells, F.worst.verts, (double)F.worst.walls, (double)F.worst.boxes, (double)F.worst.big, (double)F.pieces, (double)F.big.n, (double)F.moved}; memcpy(o, v, sizeof v); return o; }
