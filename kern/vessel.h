// A vehicle, from being made to being gone: yours, another player's, the hangar's, the tunnel's, a picture's (src/vesselK.js is the page's hold on one). What it weighs and how it flies is
// flight.h's, in its own block of numbers; how its pieces move craft.h's; what it's made of and drawn with the works' (kern/build). This holds those together:
//   made      once, of what the works say of it (build/seen.h About); its room is all taken then (vsNew), and given back when it goes (vsEnd): nothing is made or freed in a frame
//   did       what the physics says happened to it (flight.h V_*): a knock dents it, too much burns it, a part comes off and lies on its piece of wreckage from then on (play.h Bit moves those)
//   seen      a frame on: where it is, its hurt parts' lists made again (two a frame at most), what turns turned, its flames and lamps, the legs that fold cut off at the skin, everything put in its place
//   lie       what has come off put where its piece of wreckage lies now; lost: the wreckage is cleared away, and what lay on it
//   repair    as new: every part back on, dents out, soot off
//   S         how it's to be drawn (build/seen.h Seen), kept as it goes; the works' own Show (build/show.h) reads it there
// One that stands still has no Craft: its table is written once (vsStill). Tests of the physics alone have one with nothing to see (V: 0): it only knows what has come off.
// All of them are in one list (Fleet), in the session's own memory (mem.h AtHome), which every World's place reads too: a piece of wreckage knows its vehicle by a number, never by where it was.
#pragma once
#include "craft.h"
#include "sonic.h"
#include "made.h"
#include "build/seen.h"
namespace game {
#ifdef __wasm__
IMPORT(works) int p_works(int which, void* V, int what, int part, const double* w, double amount, u32 seed);
#else
extern "C" int p_works(int, void*, int, int, const double*, double, u32);
__attribute__((weak)) int p_works(int, void*, int, int, const double*, double, u32) { return 0; }
#endif
PAGE_ASK(int, works, (int which, void* V, int what, int part, const double* w, double amount, u32 seed), (which, V, what, part, w, amount, seed))

// three's Matrix4.invert, bit for bit, of one whose last row is 0 0 0 1
static M34 undone(const M34& A) {
  const double *q = A.m, e = q[0], i = q[4], s = q[8], n = q[1], o = q[5], a = q[9], c = q[2], u = q[6], p = q[10], d = q[3], m = q[7], x = q[11];
  const double M = -u * a + o * p, b = c * a - n * p, w = -c * o + n * u, v = e * M + i * b + s * w; if (v == 0) return {}; const double T = 1 / v;
  return {{M * T, b * T, w * T, (d * u * a - c * m * a - d * o * p + n * m * p + c * o * x - n * u * x) * T, (u * s - i * p) * T, (-c * s + e * p) * T, (c * i - e * u) * T, (c * m * s - d * u * s + d * i * p - e * m * p - c * i * x + e * u * x) * T, (-o * s + i * a) * T, (n * s - e * a) * T, (-n * i + e * o) * T, (d * o * s - n * m * s - d * i * a + e * m * a + n * i * x - e * o * x) * T}};
}
static void across(const M34& a, double* o) { for (int c = 0; c < 4; c++) { for (int r = 0; r < 3; r++) o[c * 4 + r] = a.m[r * 4 + c]; o[c * 4 + 3] = c == 3; } } // (a column at a time)
static M34 rowsOf(const double* o) { M34 a; for (int r = 0; r < 3; r++) for (int c = 0; c < 4; c++) a.m[r * 4 + c] = o[c * 4 + r]; return a; }

struct Vessel; struct Fleet { Vessel* first; u32 ids; }; // (ids: the last piece of wreckage's number)
struct Vessel {
  struct Off { u32 piece; i32 pad; V3 x; Qt q; M34 m; }; // (a part that has come off: which piece it lies on, 0 none, where that is, and where on it)
  struct One { i32 node, what, part, near, seen, sized; double len; }; // (a piece drawn by itself. node: in the craft's list; seen: the page, or its state, has it shown; len: a flame's)
  struct Hung { i32 node, on, flame, k; }; // (a mesh of the page's hung on it: on a node, or -1: where it lies; flame: the shock diamonds in that one of `one`, of the k-th part it flies with; -1: the page's to show)
  struct Who { i32 node, on; double at[16]; }; // (where one of its people sits, and whether that's there)
  Vessel* next; Fleet* all; craft::Craft* C; void* V; i32 works, nTop, np, nRow, nOne, nHung, nWho, nLeg, nSore, nOff, dented, ng; u32 dice, flick; // (works: which of them it was made in; np: the parts it flies with; sore: those knocked about since their lists were made, in that order; ng: its lamps and flames: craft.h Glow; dice, flick: its own chance, for its dents and for its flames)
  i32 *who, *top, *row, *leg, *sore, *glow, *kids; u8* hurt; Off* off; One* one; Who* sits; Hung* hung; double *say, *fold; i32* discs; i32 nDiscs, pad; // (who: which of the design's each is; say: SOLO_N numbers each of `one`, then of `hung`)
  double still[11]; build::Seen S; // (still: as sonic.h's out, till the air has been worked out)
  static u32 toss(u32& d) { d ^= d << 13; d ^= d >> 17; d ^= d << 5; return d; }

  // ---- where it all is
  void root(V3 x, Qt q, V3 com) { across(craft::linear(q, rot(com * -1, q) + x, {1, 1, 1}), S.root); }
  void place() {
    for (int i = 0; i < nOne; i++) { One& q = one[i]; double* o = say + i * build::SOLO_N; bool act = true; if (C) { act = q.node >= 0; if (act) { const craft::Nd& n = C->N[q.node]; across(n.W, o); act = n.act != 0; if (q.sized) for (int c = 4; c < 8; c++) o[c] *= q.len; } } o[16] = act && q.seen; }
    for (int i = 0; i < nHung; i++) { const Hung& h = hung[i]; double* o = say + (nOne + i) * build::SOLO_N; if (h.node >= 0 && C) { if (C->N[h.node].act) across(C->N[h.node].W, o); else { memset(o, 0, 128); o[15] = 1; } } o[16] = h.on; }
    for (int i = 0; i < nWho; i++) { Who& w = sits[i]; if (!C) continue; w.on = w.node >= 0 && C->N[w.node].act; if (w.node >= 0) across(C->N[w.node].W, w.at); }
  }
  void again() { if (C) S.changed |= craftAgain(C) != 0; }
  void onRow(int part, bool own) { if (C) for (int r = 0; r < nRow; r++) if (row[r] == part) { craftRow(C, r, own); craftRow(C, r + nRow, !own); } } // (own: drawn from the vehicle's lists, not a hurt part's)
  int ask(int what, int part, const double* w = 0, double amount = 0, u32 seed = 0) { return m_works(works, V, what, part, w, amount, seed); }
  // the knocked ones' lists made again, `most` of them (a frame's: a crash knocks many at once, over and over)
  void lists(int most) {
    while (nSore && most-- > 0) { const int k = sore[0]; memmove(sore, sore + 1, --nSore * 4); ask(build::W_HURT, k); if (!hurt[k]) { hurt[k] = 1; onRow(k, false); } again(); }
  }
  void sores(int k) { for (int i = 0; i < nSore; i++) if (sore[i] == k) return; sore[nSore++] = k; }
  void folds(double gearT) {
    for (int i = 0; i < nLeg; i++) {
      const int k = leg[i]; double* f = fold + i * 5; if (gearT > 0.999 || off[k].piece || top[k] < 0) { f[4] = 1e6; continue; } /* (fully down, or lying somewhere: no cut) */ const M34 m = times(rowsOf(S.root), C->N[top[k]].W);
      const V3 n = unit(V3{-m.m[1], -m.m[5], -m.m[9]}), p = craft::on(m, {0, -0.03, 0}); put(f + 1, n); f[4] = -(p.x * n.x + p.y * n.y + p.z * n.z);
    }
  }
  // what moves on it, moved on (g: craft.h G_*), and everything put in its place. lit: its flames and lamps as its state has them (not where the page sets them)
  void turn(const double* d, const i32* n, const double* g, bool lit) {
    if (!V || !C) return; lists(2); S.changed |= craftStep(C, d, n, g, kids) != 0;
    if (lit) for (int i = 0; i < ng; i++) { const double* o = C->Go + i * 4; if (o[0] == 0) continue; One& q = one[glow[i]]; q.seen = o[3] != 0; if (q.what != craft::GLOW_BULB) say[glow[i] * build::SOLO_N + 20] = o[1]; if (q.what == craft::GLOW_FLAME) { q.sized = 1; q.len = o[2]; } }
    for (int i = 0; i < nDiscs; i++) for (int k = 0; k < nOne; k++) if (one[k].what == 4 && one[k].part == discs[i * 2 + 1]) say[k * build::SOLO_N + 20] = C->D[discs[i * 2]].k[1]; // (4: SOLO_DISC)
    place(); folds(g[craft::G_GEAR]);
  }
  void stirred(const Vehicle& A, const double* d, const i32* n, double dt, bool lit) { const Head& h = A.h; const double g[6] = {dt, h.gearT, h.flaps, h.mach, h.onGround != 0 && h.throttle < 0.1 && len(V(h, v)) > 6 ? 1.0 : 0.0, 0}; turn(d, n, g, lit); }
  // a frame it has flown
  void seen(const Vehicle& A, const double* d, const i32* n, double dt) { const Head& h = A.h; if (h.dead != 0) return; root(V(h, x), {h.qx, h.qy, h.qz, h.qw}, V(h, com)); stirred(A, d, n, dt, true); }
  // how the air is about it (X: just worked out), and the shock diamonds in its flames, by how bright the speed has them. there: it's to be seen at all
  void aired(const Vehicle& A, const Sonic& X, bool there) {
    if (S.air) S.air = X.out; const double bright = X.out[Sonic::KNOTS];
    for (int i = 0; i < nHung; i++) { Hung& h = hung[i]; if (h.flame < 0) continue; const double* f = say + h.flame * build::SOLO_N; const double lit = A.P[h.k].alive != 0 && A.h.dead == 0 && there && one[h.flame].seen ? f[20] : 0, k = lit * bright * (0.85 + toss(flick) / 4294967296.0 * 0.3); double* o = say + (nOne + i) * build::SOLO_N; h.on = k > 0.03; o[16] = h.on; o[20] = lo(1, k * 1.2); }
  }

  // ---- what happens to it. e: a knock, a scorching, parts off (they lie on piece `id` from now on)
  void did(const Ev& e, u32 id) {
    const int kind = (int)e.kind;
    if (kind == V_DEFORM) { if (e.a[6] < 0.01) return; dented = 1; if (V && ask(build::W_DENT, who[(int)e.part], e.a, e.a[6], toss(dice))) sores(who[(int)e.part]); }
    else if (kind == V_SCORCH) { if (V) { ask(build::W_SCORCH, who[(int)e.part]); sores(who[(int)e.part]); } }
    else if (kind == V_DETACH) {
      const V3 c = get(e.a + 24); root(get(e.a + 3), {e.a[6], e.a[7], e.a[8], e.a[9]}, get(e.a + 16)); /* (where it was then: its parts keep their places in the world) */ M34 G = rowsOf(S.root); G.m[3] = G.m[3] - c.x; G.m[7] = G.m[7] - c.y; G.m[11] = G.m[11] - c.z;
      for (int j = 0; j < (int)e.a[2]; j++) { const int k = who[FL.OFF[(int)e.a[1] + j]]; Off& o = off[k]; if (!o.piece) nOff++; o.piece = id; o.x = c; o.q = {0, 0, 0, 1}; if (C && top[k] >= 0) o.m = times(G, C->N[top[k]].W); } lie(); /* (nothing on it turns from now on) */
    }
  }
  // all that has come off put where it lies
  void lie() {
    if (!C || !nOff) return; lists(2); const M34 B = undone(rowsOf(S.root));
    for (int k = 0; k < nTop; k++) { const Off& o = off[k]; if (!o.piece || top[k] < 0) continue; double m[16]; across(times(times(B, craft::linear(o.q, o.x, {1, 1, 1})), o.m), m); craftPut(C, top[k], m, 1); } again(); place();
  }
  // piece `id` is gone, and what lay on it
  void lost(u32 id) { bool any = false; for (int k = 0; k < nTop; k++) if (off[k].piece == id) { off[k].piece = 0; nOff--; any = true; if (C && top[k] >= 0) { craftPut(C, top[k], 0, 0); craftOn(C, top[k], 0); } } if (any && C) { again(); place(); } }
  bool holds(u32 id) const { for (int k = 0; k < nTop; k++) if (off[k].piece == id) return true; return false; }
  void mend(int k) {
    for (int i = 0; i < nSore; i++) if (sore[i] == k) { memmove(sore + i, sore + i + 1, (--nSore - i) * 4); break; } if (V) ask(build::W_MEND, k); if (hurt[k]) { hurt[k] = 0; onRow(k, true); }
    if (off[k].piece) { off[k].piece = 0; nOff--; } if (C && top[k] >= 0) { craftPut(C, top[k], 0, 0); craftOn(C, top[k], 1); }
  }
  // as new (not once it's a wreck: the flight's over) -> how many parts came back
  int repair(Vehicle& A) { if (A.h.dead != 0) return 0; for (int k = 0; k < np; k++) mend(who[k]); dented = 0; const int n = made::mend(A); again(); place(); return n; }
};
static Fleet* FLEET; // (the session's module's; the rest reach it by a vessel)
// ---- what the works must know of the vehicle it goes by, and which of its loose pieces its state lights
// a row a part of the design (build/seen.h Flown), parts of them, then where each strip's deflection is (`strips`); who: which part of the design each it flies with is
static build::Flown* flown(double* d, const i32* n, const i32* who, int parts, double*& strips) {
  const Vehicle A = vehicleAt(d, n); build::Flown* F = anew<build::Flown>(parts + 1); strips = anew<double>(A.ns + 1); int s = 0; const auto at = [&](const double* p) { return (double)(p - d); }; for (int k = 0; k < parts; k++) F[k] = {0, -1, 0, -1, -1, -1, 0, 0, -1};
  for (int k = 0; k < A.np; k++) { const Part& p = A.P[k]; build::Flown& f = F[who[k]]; f.on = p.alive != 0; const int e = (int)p.eng, w = (int)p.w0; if (e >= 0) { f.engine = at((const double*)&A.En[e]); if (A.En[e].type == E_MARINE) f.motor = f.engine; } if ((int)p.w1 > w) { f.wheel = at((const double*)&A.Wh[w]); f.nth = w; }
    f.strips = s; f.nstrips = p.s1 - p.s0; for (int i = (int)p.s0; i < (int)p.s1; i++) { const double q = at(&A.S[i].defl); if (A.S[i].ail != 0 && f.aileron < 0) f.aileron = q; strips[s++] = q; } } return F;
}
static bool lamped(double x) { return x < -0.5 || x > 0.5; } // (a wingtip's lamp: red on the left, green on the right; one in the middle is white, and flashes)
static void navColour(double x, double* o) { const V3 c = x < -0.5 ? V3{1, 0.014443843596092545, 0.014443843596092545} : x > 0.5 ? V3{0.014443843596092545, 1, 0.05126945837404324} : V3{1, 1, 1}; /* (0xff2020, 0x20ff40, linear) */ o[0] = c.x * 6; o[1] = c.y * 6; o[2] = c.z * 6; }
static void lights(const build::About& B, const Vehicle& A, const i32* who, i32* g, int& ng) { // (craft.h Glow's three numbers, then which piece it is)
  for (int i = 0; i < B.nSolo; i++) { const build::Alone& w = B.solo[i]; if (w.what > craft::GLOW_BULB) continue; int k = 0; while (k < A.np && who[k] != w.part) k++; if (k == A.np || (w.what == craft::GLOW_BULB ? !w.nav : A.P[k].eng < 0)) continue; const i32 q[4] = {w.what, k, w.what == craft::GLOW_BULB && !lamped(A.P[k].cx), i}; memcpy(g + ng++ * 4, q, 16); }
}
// ---- the page's calls, but for vsMimic all in the session's module. about: vehicleAbout's (0: nothing of it is seen); who: which part of the design each of the np it flies with is; nTop: how many the design has
// d, n: the vehicle it goes by, whose state lights its lamps and flames (0: none does); crew: the nodes its nc people sit at; across, floats: the table's rows to a line, floats in all
EX(vsNew) Vessel* vsNew(void* V, int works, const build::About* B, const i32* who, int np, int nTop, double* d, const i32* n, const i32* crew, int nc, int across_, int floats, u32 dice) {
  if (!FLEET) { AtHome s; FLEET = (Fleet*)halloc(sizeof(Fleet)); FLEET->first = 0; FLEET->ids = 0; } const build::Motion* M = B ? B->M : 0; const int nr = B ? B->nRow : 0, no = B ? B->nSolo : 0, nl = B ? B->nLeg : 0, nk = M ? M->nK : 0, nd = M ? M->nDiscs : 0; int ng = 0; i32* g = anew<i32>((d ? no : 0) * 4 + 4); if (d && B) lights(*B, vehicleAt(d, n), who, g, ng);
  const u32 z = sizeof(Vessel) + 16 * 16 + nTop * (sizeof(Vessel::Off) + 4 + 4 + 1) + np * 4 + nr * 4 + nl * (4 + 40) + ng * 4 + nk * 4 + nd * 8 + no * sizeof(Vessel::One) + nc * sizeof(Vessel::Who); Vessel* S = (Vessel*)halloc(z); memset((void*)S, 0, z); u8* at = (u8*)(S + 1);
  const auto room = [&](auto*& p, int n) { at = (u8*)(((uptr)at + 7) & ~(uptr)7); p = (__typeof__(p))at; at += n * sizeof(*p); }; 
  room(S->off, nTop); room(S->one, no); room(S->sits, nc); room(S->fold, nl * 5); room(S->top, nTop); room(S->sore, nTop); room(S->who, np); room(S->row, nr); room(S->leg, nl); room(S->glow, ng); room(S->kids, nk); room(S->discs, nd * 2); room(S->hurt, nTop);
  S->V = V; S->works = works; S->np = np; S->nTop = nTop; S->nRow = nr; S->nOne = no; S->nLeg = nl; S->nWho = nc; S->ng = ng; S->nDiscs = nd; S->dice = dice ? dice : 1; memcpy(S->who, who, np * 4); S->still[2] = S->still[5] = -1; S->still[9] = S->still[10] = 15; S->flick = 1;
  const auto to = [&](int k) { return k < 0 || !M ? -1 : M->map[k]; };
  if (M) { craft::Craft* C = S->C = craft::craftNew(M->nN, M->nD, M->nP, M->nL, M->nR); craft::craftNodes(C, M->d, M->n); craft::craftDrives(C, M->K, (const i32*)M->D); craft::craftPins(C, M->PK, M->P); craft::craftLinks(C, M->LK, M->L); S->S.table = craft::craftRows(C, M->R, across_, across_ * 4, floats); memcpy(S->kids, M->kids, nk * 4); memcpy(S->discs, M->discs, nd * 8); i32* q = anew<i32>(ng * 4 + 4); for (int i = 0; i < ng; i++) { memcpy(q + i * 4, g + i * 4, 12); q[i * 4 + 3] = 0; S->glow[i] = g[i * 4 + 3]; } craft::craftGlows(C, q, ng); }
  for (int k = 0; k < nTop; k++) S->top[k] = B && k < B->nTop ? to(B->top[k]) : -1; if (B) { memcpy(S->row, B->row, nr * 4); memcpy(S->leg, B->leg, nl * 4); } for (int i = 0; i < nl; i++) { double* f = S->fold + i * 5; f[0] = S->leg[i]; f[2] = -1; f[4] = 1e6; }
  S->say = (double*)halloc((no + 1) * build::SOLO_N * 8); memset(S->say, 0, (no + 1) * build::SOLO_N * 8); for (int k = 0; k < no; k++) { const build::Alone& w = B->solo[k]; S->one[k] = {to(w.node), w.what, w.part, w.near, 1, 0, 1}; double* o = S->say + k * build::SOLO_N; memcpy(o, w.at, 128); memcpy(o + 17, w.col, 32); if (w.nav && d) for (int q = 0; q < np; q++) if (who[q] == w.part) navColour(vehicleAt(d, n).P[q].cx, o + 17); } for (int k = 0; k < nc; k++) { S->sits[k].node = to(crew[k]); S->sits[k].on = 1; }
  S->S.solo = S->say; S->S.nSolo = no; S->S.fold = S->fold; S->S.nFold = nl; S->S.changed = 1; S->S.root[0] = S->S.root[5] = S->S.root[10] = S->S.root[15] = 1; S->all = FLEET; S->next = FLEET->first; FLEET->first = S; S->again(); S->place(); return S;
}
// (those rows, for vehicleAbout: where they are, then where the strips' are)
EX(vsFlown) const uptr* vsFlown(double* d, const i32* n, const i32* who, int parts) { uptr* o = anew<uptr>(2); double* s; o[0] = (uptr)flown(d, n, who, parts, s); o[1] = (uptr)s; return o; }
EX(vsEnd) void vsEnd(Vessel* S) {
  for (Vessel** q = &FLEET->first; *q; q = &(*q)->next) if (*q == S) { *q = S->next; break; } if (S->C) craft::craftEnd(S->C); else hfree(S->S.table); hfree(S->say); hfree(S->hung); hfree(S);
}
// how many there are (tests)
EX(vsCount) int vsCount() { int n = 0; if (FLEET) for (Vessel* S = FLEET->first; S; S = S->next) n++; return n; }
// what the page reads or sets of one where it lies: 0 how it's drawn (Seen), 1 its loose pieces' numbers, 2 where its people sit, 3 its craft, 4 how the air is before any is worked out, 5 the table, 6 the legs' cuts, 7 what its loose pieces are, 8 its propellers and rotors (which of the craft's drives, which part)
EX(vsAt) void* vsAt(Vessel* S, int what) { switch (what) { case 0: return &S->S; case 1: return S->say; case 2: return S->sits; case 3: return S->C; case 4: return S->still; case 5: return S->S.table; case 6: return S->fold; case 7: return S->one; default: return S->discs; } }
EX(vsMany) int vsMany(const Vessel* S, int what) { switch (what) { case 0: return S->nOff; case 1: return S->nSore; case 2: return S->dented; case 3: return S->nLeg; case 4: return S->S.changed; case 5: return S->nHung; default: return S->C ? S->nDiscs : 0; } } // (6: its propellers and rotors)
// of part k of the design: 1 it has come off, 2 it's drawn as hurt; which piece it lies on
EX(vsPart) int vsPart(const Vessel* S, int k) { return (S->off[k].piece != 0) | (S->hurt[k] != 0) << 1; }
EX(vsPiece) u32 vsPiece(const Vessel* S, int k) { return S->off[S->who[k]].piece; }
// one that stands still: its table (floats of it, the page's to fill: vehicleStill)
EX(vsStill) float* vsStill(Vessel* S, int floats) { if (!S->S.table) S->S.table = (float*)halloc(floats * 4 + 64); S->S.changed = 1; return S->S.table; }
// a mesh of the page's hung on it (as rows of Show's after its own, in the order they come): on node (the tree's own, given as the craft has it, -1: at m), in a flame or not; -> which it is
EX(vsHang) int vsHang(Vessel* S, int node, const double* m, const double* colour, int flame, int k) {
  const int n = S->nHung++, z = build::SOLO_N * 8; Vessel::Hung* h = (Vessel::Hung*)halloc((n + 1) * sizeof(Vessel::Hung)); memcpy(h, S->hung, n * sizeof(Vessel::Hung)); hfree(S->hung); S->hung = h; h[n] = {node, 0, flame, k}; double* q = (double*)halloc((S->nOne + n + 1) * z); memcpy(q, S->say, (S->nOne + n) * z); hfree(S->say); S->say = q; S->S.solo = q; S->S.nSolo = S->nOne + n + 1;
  double* o = q + (S->nOne + n) * build::SOLO_N; memset(o, 0, z); if (m) memcpy(o, m, 128); else o[0] = o[5] = o[10] = o[15] = 1; memcpy(o + 17, colour, 32); S->place(); return n;
}
EX(vsUnhang) void vsUnhang(Vessel* S, int i) { const int n = --S->nHung, z = build::SOLO_N * 8; memmove(S->hung + i, S->hung + i + 1, (n - i) * sizeof(Vessel::Hung)); u8* o = (u8*)(S->say + (S->nOne + i) * build::SOLO_N); memmove(o, o + z, (n - i) * z); S->S.nSolo = S->nOne + n; }
EX(vsHung) void vsHung(Vessel* S, int i, int on) { S->hung[i].on = on; S->say[(S->nOne + i) * build::SOLO_N + 16] = on; }
EX(vsAired) void vsAired(Vessel* S, double* d, const i32* n, const Sonic* X, int there) { S->aired(vehicleAt(d, n), *X, there != 0); }
// whether it can glow (2: it can, and nobody works out the air about it any more), how long it is, and which of its lamps are lit (n of them; 0: it has none)
EX(vsWith) void vsWith(Vessel* S, int glows, double len, const float* lampOn, int n) { if (glows != 1 || !S->S.air) S->S.air = glows ? S->still : 0; S->S.len = len; S->S.lampOn = lampOn; S->S.lamps = n; }
// what the last call into this module said happened to it (outside a flight's frame: play.h did)
EX(vsDid) void vsDid(Vessel* S) { for (int k = 0; k < FL.nEv; k++) { S->did(FL.EV[k], FL.EV[k].kind == (double)V_DETACH ? ++S->all->ids : 0); } }
EX(vsSeen) void vsSeen(Vessel* S, double* d, const i32* n, double dt) { S->seen(vehicleAt(d, n), d, n, dt); }
// moved on where it is, by its block as the page has set it (the tunnel's) or by numbers of the page's own (g: craft.h G_*; the hangar's control check)
EX(vsTurn) void vsTurn(Vessel* S, double* d, const i32* n, const double* g, double dt) { if (g) S->turn(d, n, g, false); else S->stirred(vehicleAt(d, n), d, n, dt, false); }
EX(vsLists) void vsLists(Vessel* S, int most) { S->lists(most); }
EX(vsSore) void vsSore(Vessel* S, int part) { S->sores(part); }
EX(vsPlace) void vsPlace(Vessel* S) { S->again(); S->place(); }
EX(vsLie) void vsLie(Vessel* S) { S->lie(); }
// a piece moved by hand (tests: no flight to do it)
EX(vsMoved) void vsMoved(Vessel* S, u32 piece, const double* p) { for (int k = 0; k < S->nTop; k++) if (S->off[k].piece == piece) { S->off[k].x = get(p); S->off[k].q = {p[3], p[4], p[5], p[6]}; } S->lie(); }
// part k off and lying on piece `piece`, at p, from where it is now (tests: nothing broke it)
EX(vsLaid) void vsLaid(Vessel* S, int k, u32 piece, const double* p) { Vessel::Off& o = S->off[k]; if (!o.piece) S->nOff++; o.piece = piece; o.x = get(p); o.q = {p[3], p[4], p[5], p[6]}; if (S->C && S->top[k] >= 0) o.m = times(undone(craft::linear(o.q, o.x, {1, 1, 1})), times(rowsOf(S->S.root), S->C->N[S->top[k]].W)); }
EX(vsLost) void vsLost(Vessel* S, u32 piece) { S->lost(piece); }
EX(vsMend) void vsMend(Vessel* S, int part) { S->mend(part); }
EX(vsRepair) int vsRepair(Vessel* S, double* d, const i32* n, int down) { Vehicle A = vehicleAt(d, n); const int k = S->repair(A); if (down && A.h.dead == 0) { made::setDown(A, [](V3 p) { Hit t; return FL.EN.shapes && WLD.nsh && surfPoint(p, t) && t.t > .1; }); S->place(); } return k; } // (down: set down on what the env has under it, as in a flight: play.h repair)
// what the page itself asked before all this was here (tests hold it to that: tools/test/ref/vessel): a piece of wreckage a step on; every part whole again
EX(piece) int piece(Piece* P, const V3* H, int n, double dt, double* hits, int room) { return pieceStep(*P, H, n, dt, hits, room); }
EX(mend) int mend(double* d, const i32* n) { Vehicle A = vehicleAt(d, n); return made::mend(A); }
// its small pieces too, or not (from afar): those of its loose ones when next they're placed
EX(vsNear) void vsNear(Vessel* S, int on) { if (S->C) craft::craftNear(S->C, on); for (int i = 0; i < S->nOne; i++) if (S->one[i].near) S->one[i].seen = on; }
}
