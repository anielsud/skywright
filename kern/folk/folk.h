// Someone: how they sit, stand, ride or walk (rig.h), and what they look like (Look: cloth.h's figure, kept as the renderer takes it). A figure is made once for everything it depends on
// and shared by whoever is the same; its lighter levels are the same points with fewer triangles, and which is drawn goes by how small it is on the screen.
//   A posture is searched for once for a person in a seat at its controls, and kept (KEPT), here and by the page on the device: the search is a tenth of a second or more.
#pragma once
#include "folk/outfit.h"
#include "row.h"
namespace fig {
using game::Row; using crew::Rig; using crew::has;
struct Key { u64 a = 0x9E3779B97F4A7C15ull, b = 0xC2B2AE3D27D4EB4Full; bool operator==(const Key& k) const { return a == k.a && b == k.b; }
  void word(u64 x) { a = (a ^ x) * 0xFF51AFD7ED558CCDull; a ^= a >> 32; b = (b + x) * 0xC4CEB9FE1A85EC53ull; b ^= b >> 29; }
  void add(const double* v, int n) { for (int i = 0; i < n; i++) { const double d = v[i] == v[i] ? v[i] + 0.0 : 1e301; u64 u; memcpy(&u, &d, 8); word(u); } } // (every "not given" the same, and a 0 of either sign)
  void add(double v) { add(&v, 1); } };

// ---- half floats
static inline u16 halfOf(float v) {
  u32 b; memcpy(&b, &v, 4); const u32 s = (b >> 16) & 0x8000; const i32 e = (i32)((b >> 23) & 255) - 112; u32 m = b & 0x7fffff; if (e >= 31) return (u16)(s | 0x7bff); if (e < -10) return (u16)s;
  const int sh = e <= 0 ? 14 - e : 13; if (e <= 0) m |= 0x800000; u32 r = (e <= 0 ? 0 : (u32)e << 10) + (m >> sh); const u32 rem = m & ((1u << sh) - 1), h = 1u << (sh - 1); if (rem > h || (rem == h && (r & 1))) r++; return (u16)(s | r);
}
static inline float ofHalf(u16 h) { const u32 e = (h >> 10) & 31, m = h & 1023; float f; if (!e) f = m * 5.9604644775390625e-8f; else { const u32 b = ((e + 112) << 23) | (m << 13); memcpy(&f, &b, 4); } return h & 0x8000 ? -f : f; }

// ---- what someone looks like: all of it one mesh, its opaque pieces together, then those that need programs of their own (what each point is of: a row of KINDROWS)
enum { G_OPAQUE_, G_GLASS_, G_GOLD_, G_TINT_, NGROUP, NLEVEL = 5 };
static const u8 ORDER_OF[NMAT] = {FABRIC, SKIN, PAINT, RUBBER, METAL, HAIR, GLASS, GOLD, TINT}, GROUP_OF[NMAT] = {0, 0, 0, 0, 0, 0, 1, 2, 3};
static const double LEVEL_ERR[NLEVEL - 1] = {0.002, 0.006, 0.015, 0.035}; // (m: how far a level's surface may be from the whole figure's. Under a pixel of that it can't be told from it, straps over the clothes and all)
struct Skin { u16 n[4]; u8 b[4]; u16 w[4]; }; // (a point's normal and its row; its bones, and how much of each)
struct Span4 { u32 from, n; };
struct Look {
  Key key; i32 uses; u32 turn; i32 nv, nix; float* pos; Skin* skin; u16* col; u32* ix; double rest[7 * game::NBONE], top; i32 v0[NMAT + 1], i0[NMAT + 1]; bool levels; Span4 at[NLEVEL][NGROUP]; // (rest: its bones as it was made; v0, i0: where each piece's points and corners start, in ORDER_OF)
  i32 tris(int lv) const { i32 n = 0; for (const Span4& s : at[lv]) n += s.n; return n / 3; }
  V3 nrm(int i) const { return {ofHalf(skin[i].n[0]), ofHalf(skin[i].n[1]), ofHalf(skin[i].n[2])}; }
  void end() { hfree(pos); hfree(skin); hfree(col); hfree(ix); }
};
static Row<Look*> LOOKS; static u32 TURN = 0; static const int SPARE = 4; // (SPARE: how many nobody has on are kept: an edit in the hangar takes its people away and brings the same ones back)
static void letGo(Look* l) { if (!l || --l->uses) return; l->turn = ++TURN; for (;;) { int n = 0, old = -1; for (int i = 0; i < LOOKS.n; i++) if (!LOOKS.p[i]->uses) { n++; if (old < 0 || LOOKS.p[i]->turn < LOOKS.p[old]->turn) old = i; } if (n <= SPARE) return; Look* x = LOOKS.p[old]; LOOKS.cut(old); x->end(); hfree(x); } }
static Look* lookOf(const Key& key, const Rig& R) { // (the figure just made, out of the job's room)
  Look* l = (Look*)halloc(sizeof(Look)); memset(l, 0, sizeof *l); l->key = key; l->uses = 1; LOOKS.push(l); int nv = 0, ni = 0; for (int k = 0; k < NMAT; k++) { const Mat& m = MT[ORDER_OF[k]]; l->v0[k] = nv; l->i0[k] = ni; nv += m.P.n / 3; ni += m.ix.n; } l->v0[NMAT] = nv; l->i0[NMAT] = ni; l->nv = nv; l->nix = ni; l->top = -1e300;
  l->pos = (float*)halloc(nv * 12 + 16); l->skin = (Skin*)halloc(nv * sizeof(Skin) + 16); l->col = (u16*)halloc(nv * 8 + 16); l->ix = (u32*)halloc(ni * 4 + 16); memcpy(l->rest, R.p, sizeof l->rest);
  for (int k = 0; k < NMAT; k++) { const int slot = ORDER_OF[k], v0 = l->v0[k], n = l->v0[k + 1] - v0; const Mat& m = MT[slot]; if (!n) continue; memcpy(l->pos + v0 * 3, m.P.p, n * 12); u32* o = l->ix + l->i0[k]; for (int i = 0; i < m.ix.n; i++) o[i] = m.ix.p[i] + v0; Span4& g = l->at[0][GROUP_OF[k]]; if (!g.n) g.from = l->i0[k]; g.n += m.ix.n;
    for (int i = 0; i < n; i++) { Skin& s = l->skin[v0 + i]; const float *N = m.N.p + i * 3, *C = m.C.p + i * 3, *W = m.W.p + i * 4; const u16* B = m.B.p + i * 4; if (m.P.p[i * 3 + 1] > l->top) l->top = m.P.p[i * 3 + 1];
      for (int c = 0; c < 3; c++) s.n[c] = halfOf(N[c]); s.n[3] = halfOf((float)slot); int all = 0, big = 0; for (int c = 0; c < 4; c++) { s.b[c] = (u8)B[c]; s.w[c] = (u16)jround(W[c] * 65535.0); all += s.w[c]; if (s.w[c] > s.w[big]) big = c; } s.w[big] = (u16)(s.w[big] + 65535 - all); // (all of a point's shares come to one)
      u16* q = l->col + (v0 + i) * 4; for (int c = 0; c < 3; c++) q[c] = halfOf(C[c]); q[3] = 0; } }
  return l;
}
// its lighter levels: each piece by itself (where a glove meets a cuff they mustn't lock each other), from the level before by the difference
static void thinned(Look& l) {
  if (l.levels) return; l.levels = true; static const float W[6] = {0.02f, 0.02f, 0.02f, 0.1f, 0.1f, 0.1f}; Vec<u32> all; memcpy(all.add(l.nix), l.ix, l.nix * 4); u32* was[NMAT]; int nw[NMAT]; const float* at[NMAT];
  for (int k = 0; k < NMAT; k++) { const int n = l.v0[k + 1] - l.v0[k]; nw[k] = l.i0[k + 1] - l.i0[k]; was[k] = anew<u32>(nw[k] + 1); for (int i = 0; i < nw[k]; i++) was[k][i] = l.ix[l.i0[k] + i] - l.v0[k]; float* a = anew<float>(n * 6 + 6); for (int i = 0; i < n; i++) { const Skin& s = l.skin[l.v0[k] + i]; const u16* c = l.col + (l.v0[k] + i) * 4; for (int j = 0; j < 3; j++) { a[i * 6 + j] = ofHalf(s.n[j]); a[i * 6 + 3 + j] = ofHalf(c[j]); } } at[k] = a; }
  for (int lv = 1; lv < NLEVEL; lv++) for (int k = 0; k < NMAT; k++) {
    Slab* s0 = aCur; const uptr a0 = aAt, e0 = aEnd; const float err = (float)(LEVEL_ERR[lv - 1] - (lv > 1 ? LEVEL_ERR[lv - 2] : 0)); int n = 0; u32* o = 0; if (nw[k]) { o = anew<u32>(nw[k]); n = thinning::simplify(was[k], nw[k], l.pos + l.v0[k] * 3, l.v0[k + 1] - l.v0[k], at[k], 6, 0, 0, W, err, false, o); if (n < 0) n = nw[k]; else memcpy(was[k], o, n * 4); } nw[k] = n; aCur = s0; aAt = a0; aEnd = e0; // (the simplifier's own room given back each time)
    Span4& g = l.at[lv][GROUP_OF[k]]; if (!g.n) g.from = all.n; g.n += n; u32* q = all.add(n); for (int i = 0; i < n; i++) q[i] = was[k][i] + l.v0[k]; }
  hfree(l.ix); l.nix = all.n; l.ix = (u32*)halloc(all.n * 4 + 16); memcpy(l.ix, all.p, all.n * 4);
}

// ---- postures searched for already
struct Kept { Key key; double v[crew::NV], grip[2], score, tuck; }; // (how it sits; where the hands hold a wheel's rim; how good that is; how far a rider can tuck down)
static Row<Kept> KEPT; static u32 FOUND = 0; // (FOUND: how many were searched for here: the page writes them down when there are more)
static Kept* keptAs(const Key& k) { for (int i = 0; i < KEPT.n; i++) if (KEPT.p[i].key == k) return &KEPT.p[i]; return 0; }
static void given(Rig& R, const Kept& k) { memcpy(R.v, k.v, sizeof k.v); memcpy(R.gripA, k.grip, 16); R.score = k.score; R.fwdTuck = k.tuck; }
static Kept got(const Rig& R, const Key& key) { Kept k; k.key = key; memcpy(k.v, R.v, sizeof k.v); memcpy(k.grip, R.gripA, 16); k.score = R.score; k.tuck = R.fwdTuck; return k; }
// A seat measured again after the vehicle changed elsewhere comes out a hair different (an engine moved a centimetre shifts the cockpit's skin by a tenth of a millimetre): one with every number within NEAR_ of one
// seen before is taken as that one, so that neither its posture nor its figure is worked out again. Always as first seen: a run of edits can't drift
static const double NEAR_ = 0.002; struct Seen { u64 how; i32 n; double* v; }; static Row<Seen> SEEN;
static void nearest(Sat& S, u64 who) {
  const int m = sizeof(crew::Set) / 8, n = m + S.obs.n; double* v = anew<double>(n); memcpy(v, &S.s, m * 8); memcpy(v + m, S.obs.p, S.obs.n * 8);
  for (int i = 0; i < SEEN.n; i++) { const Seen& q = SEEN.p[i]; if (q.how != who || q.n != n) continue; bool ok = true; for (int k = 0; k < n && ok; k++) ok = v[k] != v[k] ? q.v[k] != q.v[k] : ab(v[k] - q.v[k]) <= NEAR_; if (ok) { memcpy(&S.s, q.v, m * 8); memcpy(S.obs.p, q.v + m, S.obs.n * 8); return; } }
  Seen q = {who, n, (double*)halloc(n * 8)}; memcpy(q.v, v, n * 8); if (SEEN.n >= 64) { hfree(SEEN.p[0].v); SEEN.cut(0); } SEEN.push(q);
}
// While the hangar builds a vehicle again after an edit (REFIT): the posture last searched for by the same person at the same controls stays if it's as good in the seat as it is now. Against the last searched for, not
// the last kept, so that a run of edits can't drift
struct Last { u64 who, how; Kept k; }; static Row<Last> LAST; static bool REFIT = false; static const double REFIT_K = 0.01;

struct Folk {
  Rig* rig; Look* look; const Who* who; Outfit o; crew::Set set; i32 kind, seed; u32 id, shape, poses; i32 level; bool headless, lit; u8* cabin; u16* col; double eye[3]; // (shape: goes up when its mesh changes, poses: when its bones do; cabin: its points' share of the cabin's light, col: colours of its own, 0: as made)
  void pose(double* m, const double* root = 0) const; // (its bones, 16 numbers each: out of the mesh as it was made, into rig space or by root)
};
static u32 IDS_ = 0;
static crew::Rig* rigFor(const Who& w, const Sat& S) { return crew::rigOf(w.P, &S.s.ctl, S.obs.p, S.nObs, S.obs.n, S.loft.p, S.loft.n); }
static void sits(Rig& R, const Sat& S, int kind, int seed) {
  const bool bars = R.ctl == crew::C_BARS, real = R.P->m.real; if (R.s.stand) { R.standUp(); R.walk(0, 0, 0, 0, 0, 0); return; }
  if (!(bars ? S.rides : real && S.seated)) { R.usual(); R.configure(R.v); R.pose(); return; }
  Key key; key.word(kind + 1); key.word(R.ctl); key.word(seed & 3); key.add(&S.s.ctl, sizeof(crew::Set) / 8); key.add(S.obs.p, S.obs.n); key.add(S.loft.p, S.loft.n); const auto go = [&] { if (bars) R.configureRide(R.v); else R.configure(R.v); R.pose(); };
  if (const Kept* k = keptAs(key)) { given(R, *k); go(); return; } if (bars) { R.solveRide(); KEPT.push(got(R, key)); FOUND++; go(); return; }
  Key who, how; who.word(kind + 1); who.word(R.ctl); who.word(seed & 3); { const crew::Set& s = S.s; who.add(&s.stickx, (int)(&s.peg0x - &s.stickx)); who.word(S.f16); } how.word(S.nObs); how.word(S.obs.n); how.word(has(S.s.floor)); how.word((u64)S.s.pedals); Last* L = 0; for (int i = 0; i < LAST.n; i++) if (LAST.p[i].who == who.a) L = &LAST.p[i];
  if (REFIT && L && L->how == how.a) { given(R, L->k); R.solving = true; R.letGo(); const double c = R.tryOn(R.v); R.solving = false; if (c <= L->k.score + ab(L->k.score) * REFIT_K + 1e-4) { R.score = c; KEPT.push(got(R, key)); go(); return; } R.gripA[0] = R.gripA[1] = __builtin_nan(""); }
  R.solve(); const Kept k = got(R, key); KEPT.push(k); FOUND++; if (!L) { if (LAST.n >= 64) LAST.cut(0); LAST.push({}); L = &LAST.p[LAST.n - 1]; } *L = {who.a, how.a, k}; go();
}
// what it looks like: cloth.h's numbers for it as it sits now, and the mesh made if there's none for those yet
static Look* lookFor(const Folk& f, const Sat& S) {
  const Rig& R = *f.rig; const Outfit& o = f.o; const Who& w = *f.who; const crew::Set& s = S.s; const bool stands = s.stand, bars = R.ctl == crew::C_BARS, floor = has(R.floorY); Spec& n = *anew<Spec>(1); for (double* p = (double*)&n; p < (double*)(&n + 1); p++) *p = __builtin_nan("");
  memcpy(n.p, R.p, sizeof n.p); memcpy(n.q, R.q, sizeof n.q); const crew::Dim& D_ = R.D; n.upper = D_.upper; n.fore = D_.fore; n.thigh = D_.thigh; n.shin = D_.shin; n.spine = D_.spine; n.shoulderUp = D_.shUp; n.bent = w.real; n.standing = stands; n.floor = floor || bars; n.seatY = R.seatY;
  if (w.real) { const crew::Bent& b = R.P->bent(R.v[crew::FLEX], R.v[crew::PROT]); memcpy(n.shR, &b.sh[0], 24); memcpy(n.shL, &b.sh[1], 24); memcpy(n.neck, &b.neck, 24); }
  n.head = o.head; n.skin = SKINS[f.seed % 4]; n.hair = HAIRS[(f.seed * 7 + 1) % 4]; n.back = S.seated && !bars; if (n.back) { n.panTop = s.panTop; n.backZ = s.backZ; n.tilt = s.seatTilt; n.backTop = s.backTop; }
#define SAME(k) n.k = o.k;
  SAME(suit) SAME(suit2) SAME(trim) SAME(glove) SAME(boot) SAME(helmet) SAME(helmet2) SAME(visor) SAME(cups) SAME(cap) SAME(vest) SAME(epaulettes) SAME(harness) SAME(mask) SAME(mic) SAME(glasses) SAME(stripes) SAME(tee) SAME(shorts) SAME(shirt) SAME(bigBoots) SAME(hump) SAME(bulk) SAME(gloveT)
#undef SAME
  n.ctl = bars ? C_NONE : R.ctl; n.f16 = S.f16; n.toeBrakes = S.toe; n.nSpokes = 0; if (n.ctl) { n.stickLen = s.stickLen; n.thrLen = s.thrLen; n.collLen = s.collLen; n.colLen = s.colLen; n.yokeR = s.yokeR; n.wheelR = s.wheelR; if (s.hasThr) { n.thrBase[0] = s.thrx; n.thrBase[1] = s.thry; n.thrBase[2] = s.thrz; } n.qr = S.qr; if ((int)n.ctl == C_WHEEL) { n.nSpokes = s.nSpoke; memcpy(n.spokes, &s.sp0, 64); n.colTilt = s.tilt; n.colOut = R.v[crew::COLZ]; } }
  Key key; key.add((double*)&n, sizeof(Spec) / 8); key.word(f.seed & 3); key.add(R.v + crew::FLEX, 2); key.add(R.gripR, 2); key.add(R.rideSeatY); key.word(bars * 2 + (S.rides ? 1 : 0)); if (S.rides) key.add(S.loft.p, 1 + (int)S.loft.p[0] * 6);
  for (int i = 0; i < LOOKS.n; i++) if (LOOKS.p[i]->key == key) { LOOKS.p[i]->uses++; return LOOKS.p[i]; }
  Posed P = {}; if (w.real) { const Seat seat = stands ? Seat{} : bars ? Seat{true, false, R.rideSeatY, 0, S.rides ? &R.saddle : 0} : has(R.seatY) ? Seat{true, false, R.seatY - 0.012, 0, 0} : Seat{true, true, -0.09, 0.125, 0}; P = poseOn(w, R, stands, floor, seat); const auto put = [](double* to, V3 v) { to[0] = v.x; to[1] = v.y; to[2] = v.z; };
    put(n.hc, P.headC); put(n.hr, P.headR); put(n.jHipR, w.hp[0]); put(n.jHipL, w.hp[1]); put(n.jNeck, w.neck); put(n.jArm, w.sh[0]); put(n.jFootR, w.an[0]); put(n.jFootL, w.an[1]); } else bodyRoom(0, 0);
  Z = &n; SG = P.part; EY = B0 ? B0->eye : 0; AL = P.along; RS = w.pos; LIP = w.lips; figure(); return lookOf(key, R);
}
// someone in outfit o (of a kind, its seed who they are) at the controls ctl in the seat of row d (outfit.h; 0: none), or standing
static Folk* folkOf(int kind, int ctl, int seed, const Outfit& o, const double* d, bool stands) {
  Folk* f = (Folk*)halloc(sizeof(Folk)); memset(f, 0, sizeof *f); f->id = ++IDS_; f->kind = kind; f->seed = seed; f->o = o; f->who = whoIs(seed & 3); if (stands) ctl = crew::C_NONE; Sat S = {}, E = {}; seatOf(o, ctl, d, stands, false, true, f->who->real, S);
  if (S.seated && ctl != crew::C_BARS) nearest(S, (u64)kind * 64 + (u64)ctl * 8 + (seed & 3)); f->rig = rigFor(*f->who, S); sits(*f->rig, S, kind, seed); f->set = S.s; f->look = lookFor(*f, S);
  // where it looks from (rig space, sat still, the head straight): just behind the eyes. As it would sit with the usual controls, so that a view isn't lowered to a stick
  seatOf(o, ctl, d, stands, true, false, f->who->real, E); Rig* e = rigFor(*f->who, E); if (e->ctl == crew::C_BARS && E.rides) { given(*e, got(*f->rig, {})); e->configureRide(e->v); e->pose(); } else if (stands) { e->standUp(); e->walk(0, 0, 0, 0, 0, 0); } else { e->usual(); e->configure(e->v); e->pose(); }
  const game::V3 at = game::rot({0, 0.155, -0.075}, e->q[game::B_HEAD]) + e->p[game::B_HEAD]; f->eye[0] = at.x; f->eye[1] = at.y; f->eye[2] = at.z; hfree(e); return f;
}
void Folk::pose(double* m, const double* root) const {
  for (int i = 0; i < game::NBONE; i++) {
    Fr now = frameOf(&rig->q[i].x, fv(rig->p[i])); if (headless && (i == game::B_HEAD || i == game::B_SPINE)) { now.x = now.x * 1e-4; now.y = now.y * 1e-4; now.z = now.z * 1e-4; } // (in first person the head and the torso, and all they wear, shrink to nothing: the view is from inside them)
    const double* r = look->rest; Fr M = of(now, inv(frameOf(r + game::NBONE * 3 + i * 4, {r[i * 3], r[i * 3 + 1], r[i * 3 + 2]}))); if (root) { const Fr W = {{root[0], root[1], root[2]}, {root[4], root[5], root[6]}, {root[8], root[9], root[10]}, {root[12], root[13], root[14]}}; M = of(W, M); }
    const double a[16] = {M.x.x, M.x.y, M.x.z, 0, M.y.x, M.y.y, M.y.z, 0, M.z.x, M.z.y, M.z.z, 0, M.t.x, M.t.y, M.t.z, 1}; memcpy(m + i * 16, a, 128); }
}
// its points as it is now, by root
static float* posedPoints(const Folk& f, const double* root) {
  const Look& l = *f.look; double M[16 * game::NBONE]; f.pose(M, root); float* o = anew<float>(l.nv * 3 + 4);
  for (int i = 0; i < l.nv; i++) { const Skin& s = l.skin[i]; const double x = l.pos[i * 3], y = l.pos[i * 3 + 1], z = l.pos[i * 3 + 2]; double a = 0, b = 0, c = 0; for (int k = 0; k < 4; k++) if (s.w[k]) { const double w = s.w[k] / 65535.0, *m = M + s.b[k] * 16; a += (m[0] * x + m[4] * y + m[8] * z + m[12]) * w; b += (m[1] * x + m[5] * y + m[9] * z + m[13]) * w; c += (m[2] * x + m[6] * y + m[10] * z + m[14]) * w; } o[i * 3] = (float)a; o[i * 3 + 1] = (float)b; o[i * 3 + 2] = (float)c; } return o;
}
// which level: by how many pixels its error is across (px: a metre's, there), with a margin either way so that it doesn't flicker between two
static int levelFor(int lv, double px, double most) { while (lv < NLEVEL - 1 && LEVEL_ERR[lv] * px < most * 0.9) lv++; while (lv > 0 && LEVEL_ERR[lv - 1] * px > most * 1.1) lv--; return lv; }
// in someone else's clothes: the shirt, trousers and shoes it was made in as marks (0xff0000, 0x00ff00, 0x0000ff) and its skin and hair turned these colours (crowd.js: whoever is knocked over, from one figure)
static void wears(Folk& f, const int* c) {
  const Look& l = *f.look; if (!f.col) f.col = (u16*)halloc(l.nv * 8 + 16); memcpy(f.col, l.col, l.nv * 8); f.shape++; V3 to[5]; for (int i = 0; i < 4; i++) to[i] = rgbOf(c[i]); to[4] = rgbOf(0x1d1d1f); const V3 skin = rgbOf(SKINS[f.seed % 4]), hair = rgbOf(HAIRS[(f.seed * 7 + 1) % 4]);
  for (int k = 0; k < NMAT; k++) { const int slot = ORDER_OF[k]; for (int i = l.v0[k]; i < l.v0[k + 1]; i++) { u16* q = f.col + i * 4; const float r = ofHalf(q[0]), g = ofHalf(q[1]), b = ofHalf(q[2]); V3 v; if (slot == SKIN || slot == HAIR) { const V3 was = slot == SKIN ? skin : hair, now = slot == SKIN ? to[2] : to[3]; v = {lo(1, r * now.x / was.x), lo(1, g * now.y / was.y), lo(1, b * now.z / was.z)}; }
      else if (r > 0.9f && g < 0.1f && b < 0.1f) v = to[0]; else if (g > 0.9f && r < 0.1f && b < 0.1f) v = to[1]; else if (b > 0.9f && r < 0.1f && g < 0.1f) v = to[4]; else continue; q[0] = halfOf((float)v.x); q[1] = halfOf((float)v.y); q[2] = halfOf((float)v.z); } }
}
static void folkEnd(Folk* f) { letGo(f->look); hfree(f->rig); hfree(f->cabin); hfree(f->col); hfree(f); }
}
