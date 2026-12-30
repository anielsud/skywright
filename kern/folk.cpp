// Everyone there is to see up close (src/crew.js is their page side): a vehicle's crew, whoever is on foot, anyone knocked over. folk/rig.h: how they sit, ride, walk and hold on;
// folk/body.h: four people's bodies, measured and posed; folk/cloth.h: what they wear, made on the body; folk/outfit.h: who wears what, and what a seat asks; folk/folk.h: one of them, whole;
// folk/show.h: them on the screen. A guest in the renderer's memory (src/lentK.js), like the works, whose seats and cabins' light it reads where they lie.
// optimise: -Os
#define SHARED_HEAP
#define LENT_MEMORY
#include "simd.h"
#include "mem.h"
#include "pen.h"
#include "vec.h"
#include "sitter.h"
#include "folk/rig.h"
namespace thinning {
#include "simplify.cpp"
}
#include "folk/show.h"
using namespace fig;
static double OUT[32];
// ---- what they're made from, once: one file, to stay where it lies (src/peopleFile.js): the people's mesh and its targets (body.h Files), three helmets (cloth.h Helmets), the walk and the run (rig.h Gait; n frames of each)
EX(fkOpen) int fkOpen(const u8* b) {
  const i32* h = (const i32*)b; if (h[0] != 0x46594b53) return 0; const auto at = [&](int k) { return h[k] ? (const void*)(b + h[k]) : 0; };
  if (h[1]) { Files* f = (Files*)halloc(sizeof(Files)); *f = {h[1], h[2], h[3], h[4], h[5], (const float*)at(6), (const float*)at(7), (const u16*)at(8), (const u8*)at(9), (const u8*)at(10), (const u8*)at(11), (const i8*)at(12), (const char*)at(13), (const char*)at(14), (const i32*)at(15), (const i32*)at(16), (const i32*)at(17), (const i32*)at(18), (const i32*)at(19), (const double*)at(20)}; B0 = f; }
  if (h[21]) { Helmets* m = (Helmets*)halloc(sizeof(Helmets)); *m = {(const float*)at(21), (const u8*)at(22), (const u16*)at(23), (const Part*)at(24), {h[25], h[26], h[27], h[28]}}; memcpy(m->eye, at(29), 13 * 8); HM = m; }
  const double* d = (const double*)at(30); const int n = h[31]; crew::Gait& g = crew::GT; g.stride[0] = d[0]; g.stride[1] = d[1]; memcpy(g.rest, d + 2, sizeof g.rest); g.f[0] = (const game::V3*)(d + 2 + crew::NK * 3); g.f[1] = g.f[0] + n * crew::NK; g.n = n; return 1;
}
// (the works' words as outfit.h's: fkWords)
EX(fkNames) const char* fkNames(int k) { return k ? OUTFITNAMES : WORDNAMES; }
EX(fkWords) void fkWords(const i32* m, int n) { hfree(WORDMAP); WORDMAP = (i32*)halloc(n * 4 + 4); memcpy(WORDMAP, m, n * 4); }
// ---- someone. In the seat of a row of the works' (kern/build/seats.h): their clothes by who drives what, a bike's rider and a car's driver in its colours, a harness where the seat has one
EX(fkSeat) Folk* fkSeat(const double* d) {
  const int part = (int)d[0], seat = (int)d[1], kind = wordOf(d[2]), ctl = wordOf(d[3]), rider = wordOf(d[4]), role = wordOf(d[5]), colour = (int)d[7]; const bool bars = ctl == N_bars; int k = bars ? (rider >= 0 && rider < KINDS_OF ? rider : N_mx) : role == N_crew && kind == N_heli ? N_medic : kind; if (k < 0 || k >= KINDS_OF) k = N_light;
  Outfit o = OUTFITS[k]; if (bars) o.suit = o.helmet2 = colour; else if (kind == N_driver) { o.helmet = colour == 0x15161a ? 0xe8601c : 0xf2b705; o.helmet2 = 0x15161a; } if (d[6] != 0 && !bars && k != N_space) o.harness = 1; // (an astronaut's own suit has none over it)
  return folkOf(k, ctl < 0 ? 0 : ctl - N_none, part * 3 + seat, o, d + 9, false);
}
// or by their kind (its word) and what they hold; over: other colours and headgear than its own, NaN where they're its own
EX(fkNew) Folk* fkNew(int kind, int ctl, int seed, const double* over, int stands, const double* seat) { if (kind < 0 || kind >= KINDS_OF) kind = N_light; Outfit o = OUTFITS[kind]; if (over) for (int i = 0; i < (int)(sizeof o / 8); i++) if (over[i] == over[i]) ((double*)&o)[i] = over[i]; return folkOf(kind, ctl, seed, o, seat, stands); }
// one for somebody of a crowd knocked over (game/afoot.h Fallers), made ahead: in marker colours, which their own are put in the place of when they fall (figureDo A_WEARS)
EX(fkStruck) Folk* fkStruck() { Outfit o = OUTFITS[N_light]; o.head = H_BARE; o.glasses = 0; o.suit = 0xff0000; o.suit2 = 0x00ff00; o.boot = 0x0000ff; o.trim = 0x2a2c2e; return folkOf(N_light, C_NONE, 0, o, 0, 1); }
EX(fkFree) void fkFree(Folk* f) { if (f) folkEnd(f); }
EX(fkRefit) void fkRefit(int on) { REFIT = on; }
// ---- how they are: as they were made (where they look from; the soles' height, or NaN; the top of the head; how far the seat slid; who they are), and now (that swung by the g; where the eyes are)
static game::V3 eyesOf(const Rig& R) { return game::rot({0, 0.155, -0.075}, R.q[game::B_HEAD]) + R.p[game::B_HEAD]; } static game::V3 swungBy(const Folk& f) { const Rig& R = *f.rig; const game::V3 e = {f.eye[0], f.eye[1], f.eye[2]}; return game::rot(e - R.swingAt, R.swing) + R.swingAt - e; }
EX(fkAsk) const double* fkAsk(const Folk* f) {
  const Rig& R = *f->rig; double* o = OUT; const game::V3 e = {f->eye[0], f->eye[1], f->eye[2]}, g = swungBy(*f), n = eyesOf(R);
  const double v[22] = {e.x, e.y, e.z, g.x, g.y, g.z, n.x, n.y, n.z, R.floorY, f->look->top, R.v[crew::SEATZ], R.v[crew::SEATY], (double)f->kind, (double)R.ctl, (double)f->seed, R.D.thigh, R.D.shin, (double)f->look->tris(0), (double)f->look->nv, R.evals, R.D.fore}; memcpy(o, v, sizeof v); return o;
}
// what outfit they have on: its numbers, as fkNames(1) has them
EX(fkWorn) const double* fkWornBy(const Folk* f) { return (const double*)&f->o; }
// its bones: 18 places, then 18 turns. Moved by whoever has written them (a body knocked over): fkMoved
EX(fkBones) double* fkBones(Folk* f) { return &f->rig->p[0].x; }
// which of the renderer's four materials some of them is in (a bit each: folk.h G_)
EX(fkCoats) int fkCoats(const Folk* f) { int b = 0; for (int g = 0; g < NGROUP; g++) if (f->look->at[0][g].n) b |= 1 << g; return b; }
EX(fkMoved) void fkMoved(Folk* f) { f->poses++; }
EX(fkPosture) double* fkPosture(Folk* f) { return f->rig->v; }
// a frame in the seat (rig.h step), a vehicle's people at once: told and answered in their rows (sitter.h). Then one of a walk; a whole stride's length at a speed
EX(fkSit) void fkSit(game::Sitter* s, int n) {
  for (; n--; s++) { Folk* f = (Folk*)(uptr)s->folk; Rig& R = *f->rig; if (s->dt >= 0) { R.coarse = s->coarse != 0; const int r = R.step(s->in, s->dt); if (r & 2) f->poses++; s->did = r; } s->eyes = eyesOf(R); s->swing = swungBy(*f); }
}
// one of them out of a seat, moved by the flight's module (kern/afoot.h A_*): a moment of the walk (phase, speed, air, sit); a whole stride's length at a speed; its bones written there; someone else's clothes on
EX(fkWalk) void fkWalk(Folk* f, double phase, double speed, double air, double lean, double sit, double look) { f->rig->walk(phase, speed, air, lean, sit, look); f->poses++; }
EX(fkCheer) void fkCheer(Folk* f, double sit, const double* arms) { f->rig->reach_ = arms; f->rig->walk(0, 0, 0, 0, sit, 0); f->rig->reach_ = 0; f->poses++; } // (standing or sat, its arms as given: rig.h reach_)
EX(fkStride) double fkStride(const Folk* f, double speed) { return f->rig->strideAt(speed); }
EX(fkBlind) void fkBlind(Folk* f, int on) { if (f->headless != (bool)on) { f->headless = on; f->poses++; } }
EX(fkWears) void fkWears(Folk* f, int shirt, int trousers, int skin, int hair) { const int c[4] = {shirt, trousers, skin, hair}; wears(*f, c); }
EX(fkHits) const double* fkHits(Folk* f) { Rig& R = *f->rig; R.hits(); const double v[6] = {R.hitLegs, R.hitTorso, R.hitArms, R.hitHead, R.held[0], R.held[1]}; memcpy(OUT, v, sizeof v); return OUT; }
// ---- the body alone as its rig has it now, no clothes on it, in rig space (tools/people/crowd.mjs makes the people about town of it): each point's place, its part of the body (body.h S_), how far along that it is, whether it's an eye's;
// its triangles; the middle of its head, on the head's own bone
struct Bare { const float* pos; const u8* part; const float* along; const u8* eye; const u32* ix; i32 n, ni; double head[3]; };
EX(fkBare) const Bare* fkBare(const Folk* f) { if (!f->who->real) return 0; const Posed P = poseOn(*f->who, *f->rig, true, false, Seat{}); Bare* o = anew<Bare>(1); *o = {D.pos, P.part, P.along, B0->eye, D.ix, B0->n, B0->ni, {P.headC.x, P.headC.y, P.headC.z}}; return o; }
// ---- as something solid, where it is by M: its triangles at a level (how many -> 9 numbers each), what a ray meets first (how far, which way that faces; negative: nothing)
static float* soup(const Folk& f, int lv, const double* M, int& n) { Look& l = *f.look; if (lv) thinned(l); const float* P = posedPoints(f, M); n = l.tris(lv); float* o = anew<float>(n * 9 + 1); int k = 0; for (const Span4& s : l.at[lv]) for (u32 i = 0; i < s.n; i++, k += 3) memcpy(o + k, P + l.ix[s.from + i] * 3, 12); return o; }
EX(fkTris) const float* fkTris(const Folk* f, int lv, const double* M, i32* n) { return soup(*f, lv, M, *n); }
EX(fkRay) const double* fkRay(const Folk* f, const double* M, const double* o, const double* d) {
  int n; const float* T = soup(*f, 0, M, n); const V3 O = g3(o), D = g3(d); double best = __builtin_inf(); V3 N = {}; OUT[0] = -1;
  for (int i = 0; i < n; i++, T += 9) { const V3 a = at3(T), u = at3(T + 3) - a, v = at3(T + 6) - a, p = cross(D, v); const double det = dot(u, p); if (!(det > 1e-14)) continue; const V3 s = O - a; const double x = dot(s, p) / det; if (x < 0 || x > 1) continue; const V3 q = cross(s, u); const double y = dot(D, q) / det; if (y < 0 || x + y > 1) continue; const double t = dot(v, q) / det; if (t > 0 && t < best) { best = t; N = cross(u, v); } } // (faces towards it only)
  if (best < __builtin_inf()) { N = unit(N); OUT[0] = best; OUT[1] = N.x; OUT[2] = N.y; OUT[3] = N.z; } return OUT;
}
// what the game's module asks of one (kern/afoot.h, yard.h), by number: 4: what a ray meets of it (d: its place, 16; from where; which way) -> how far (negative: nothing), which way that faces at d; 5: its place at d -> the box round its joints there
EX(fkFigure) double fkFigure(int what, Folk* f, const double* d) { switch (what) { case 0: f->rig->walk(d[0], d[1], d[2], 0, d[3], 0); f->poses++; break; case 1: return f->rig->strideAt(d[0]); case 2: f->poses++; break; case 3: { const int c[4] = {(int)d[0], (int)d[1], (int)d[2], (int)d[3]}; wears(*f, c); break; } case 4: { areset(); double* q = (double*)d; const double* r = fkRay(f, d, d + 16, d + 19); const double t = r[0]; memcpy(q, r + 1, 24); return t; } case 5: { double *q = (double*)d, M[16]; memcpy(M, d, 128); const auto* p = f->rig->p; for (int c = 0; c < 3; c++) { q[c] = 1e30; q[3 + c] = -1e30; } for (int i = 0; i < 18; i++) for (int c = 0; c < 3; c++) { const double v = M[c] * p[i].x + M[4 + c] * p[i].y + M[8 + c] * p[i].z + M[12 + c]; q[c] = lo(q[c], v); q[3 + c] = hi(q[3 + c], v); } } } return 0; }
// ---- in a cabin's light (kern/build/cabinlit.h Worn): what the baker wants of its opaque pieces and its glass, out by where they lie; its bones' places by M (the vehicle from its rig). Then what it answers, a point each: how much sky
// and glow (4 shares of 65535, the outside's first), how the sun comes in (4 bytes)
struct Lent { const float *pos, *nrm; const u32* ix; const u16* si; const float* sw; const double* bones; i32 n, ni, nb; };
EX(fkLent) const Lent* fkLent(const Folk* f, const double* M) {
  const Look& l = *f->look; Lent* o = anew<Lent>(1); float *N = anew<float>(l.nv * 3 + 1), *W = anew<float>(l.nv * 4 + 1); u16* B = anew<u16>(l.nv * 4 + 1); double* P = anew<double>(game::NBONE * 3);
  for (int i = 0; i < l.nv; i++) { const Skin& s = l.skin[i]; for (int c = 0; c < 3; c++) N[i * 3 + c] = ofHalf(s.n[c]); for (int c = 0; c < 4; c++) { B[i * 4 + c] = s.b[c]; W[i * 4 + c] = s.w[c] / 65535.0f; } } for (int b = 0; b < game::NBONE; b++) { const game::V3 p = f->rig->p[b]; for (int c = 0; c < 3; c++) P[b * 3 + c] = M[c] * p.x + M[4 + c] * p.y + M[8 + c] * p.z + M[12 + c]; }
  *o = {l.pos, N, l.ix + l.at[0][G_OPAQUE_].from, B, W, P, l.nv, (i32)(l.at[0][G_OPAQUE_].n + l.at[0][G_GLASS_].n), game::NBONE}; return o; // (the glass's corners come right after the opaque ones: ORDER_OF)
}
EX(fkLit) void fkLit(Folk* f, const u16* L, const i8* S) { const Look& l = *f->look; if (!f->cabin) f->cabin = (u8*)halloc(l.nv * 8 + 8); const int open = l.v0[7]; const u16 one = halfOf(1); for (int i = 0; i < l.nv; i++) { u8* o = f->cabin + i * 8; if (i < open) { const u16 v[2] = {halfOf(L[i * 4] / 65535.0f), halfOf(L[i * 4 + 1] / 65535.0f)}; memcpy(o, v, 4); memcpy(o + 4, S + i * 4, 4); } else { const u16 v[2] = {one, 0}; const u8 s[4] = {127, 0, 0, 0}; memcpy(o, v, 4); memcpy(o + 4, s, 4); } } f->lit = true; f->shape++; }
// ---- the postures found so far, for the page to keep: how many, how many of those were searched for here, and how long a row is (two words of its key, then its numbers); a row put back
static_assert(sizeof(Kept) == 16 + 8 * (crew::NV + 4), "a key and its numbers");
EX(fkKept) const double* fkKept() { OUT[0] = KEPT.n; OUT[1] = FOUND; OUT[2] = sizeof(Kept); OUT[3] = (double)(uptr)KEPT.p; return OUT; }
EX(fkKeep) void fkKeep(const Kept* k) { if (!keptAs(k->key)) KEPT.push(*k); }
// ---- them on the screen (folk/show.h): a layer; who is about, n of them written where fkHere says; a frame -> how many triangles, how many moved
EX(fkShow) Folks* fkShow() { Folks* K = (Folks*)halloc(sizeof(Folks)); memset((void*)K, 0, sizeof *K); return K; }
EX(fkHere) Here* fkHere(Folks* K, int n) { while (K->in.n < n) K->in.push({}); return K->in.p; }
EX(fkFrame) const double* fkFrame(Folks* K, int n, double ex, double ey, double ez, double px, double most, double sx, double sy, double sz, double baked) { K->frame(n, {{ex, ey, ez}, px, most, {sx, sy, sz, baked}}); OUT[0] = K->tris; OUT[1] = K->posed; OUT[2] = K->B.n; return OUT; }
EX(fkHide) void fkHide(Folks* K) { K->free(); hfree(K->B.p); hfree(K->in.p); hfree(K); }
