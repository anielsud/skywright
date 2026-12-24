// A vehicle on the screen: from its lists (drawn.h) and what's drawn by itself, the meshes, instances and drawables, made, changed and dropped here, as the
// renderer's own records (kern/pen.h). The page gives it the materials, its pictures' numbers there, and each frame where it is (src/gfx/layers/vehicleShow.js).
//  - A lot is one mesh, each run's vertices tagged with its row of the table of places (kern/craft.h writes that; it goes to the renderer as it lies), so a vehicle of a
//    hundred parts is about ten draws and one small upload a frame.
//  - The lean programs (gfx/materials/vehicle_lean.mat): a lot whose paint they can draw has it baked into its vertices (kern/vehicle.cpp paint), and a drawable a range:
//    plain, and one, two or three edges of its scheme to a triangle. What they can't draw of it keeps the whole program (vehicle_low.mat), in a mesh of only that.
//  - Its chase view: a second list of corners a lot, moved by no more than FAR_ERR, drawn while that is under half a pixel.
//  - The builder's (h.room): an edit shows at once on the whole program, then a few lots a frame are baked.
//  - Hot (past Mach 1): a pass of the glow alone over the lean ones; the whole program has it in it.
#pragma once
#include "../pen.h"
namespace build {
using game::Kit; using game::PEN; namespace low = ::par::vehicle_low; namespace lean = ::par::vehicle_lean; namespace mat = ::mat;
// what a paint is beyond its numbers (Coat.trait; src/paints.js): the shader's own features, and which surface a boat's relief is
enum : i32 { TR_SKIN = 1, TR_CANOPY = 2, TR_DECAL = 4, TR_FINISH = 8, TR_RELIEF = 16, TR_TINT = 32, TR_NAV = 64 /* a lamp that flashes */, TR_BOAT = 8 /* (from this bit: its number + 1) */ };
static const double FAR_ERR = 0.006, FAR_PX = 0.5; static const float FAR_W[5] = {0.05f, 0.05f, 0.05f, 0.05f, 0.05f}; // (m; pixels; what a normal's and a uv's change weigh)
static const int PER_ROW = 256, WORLD = 8, THROUGH = 40, BAKE_TRIS = 24000; static const u32 ONE_FAR = 6 << 20; // (rows to a line of the table; the draw orders; the builder's bake a frame; the bytes made before what's written is sent on)
static const float SAME[9] = {1, 0, 0, 0, 1, 0, 0, 0, 1};
struct Pict { u32 id, how; i32 got, flip, plain; float m[9]; double md[9]; }; // (a picture there: its texture, how it's read, where it lies on the paint; plain: one that changes nothing; flip: its rows the other way up)
struct Coated { u32 mi; i32 pid, mpid, pic; };
struct Inst { u32 mi; i32 prog, cab, night, heat, flash; }; // (which of the frame's numbers it reads)
struct Bit { u32 d; i32 full[2], away[2], n; }; // (a drawable: its corners, and the chase view's)
struct Thing { i32 kind, lot, hurt, ver, solo, fold, todo, sees; u32 mesh, mi, lmesh, hotMi; u32 lmi[4]; Bit whole, part[4], hot; float col[4]; }; // (a lot of its, or of a hurt part's, or a loose piece; todo: baked later; sees: see-through)
struct Livery { u32 data, art, how; i32 flip, n; float* lay; };
struct Loose { Coat c; Shp s; double M[16]; }; // (a piece of the page's own: a stand's, a flame's knots: its paint, its shape, where it was in the vehicle as it was given)
struct Seen { // (a frame, from the page)
  double root[16], eye[3], pix, sun[4], night, heat[12]; i32 on, hot, changed, nFold, nSolo, lamps; const float* table; const double *fold, *solo; const float* lampOn; double lampU[5], lampM[16], flash[2]; // (pix: a pixel's size a metre off; sun: towards it, and whether a cabin's baked sun is read; flash: its lamps' clock, how dark it is; fold: a part, its plane; solo: SOLO numbers each: its place, shown, colour, how clear)
};
enum { SOLO_N = 21, MORE = 1, ASKS = 2 };

struct Show : Kit {
  Vehicle* V; i32 room, hot, fine, nRow, across, high, wantFar, made, lit, drew, born; u32 white, zero, table, one; double* key; Livery S; List<Loose> X; List<Pict> P; List<Coated> W; List<Inst> I; List<Thing> T; List<i32> ask; float sunWas[4], nightWas, heatWas[12]; i32 heatSent; double flash[2];
  struct { u32 mesh, mi, d; float u[5]; i32 n; float* col; } L; i32 tris, leanTris, fallTris, verts;

  // a piece drawn by itself, by number: the vehicle's own (V->O), then the page's
  const Coat& coatOf(int k) const { return k < V->O.n ? coat(V->N.p[V->O.p[k].node].paint) : X.p[k - V->O.n].c; }
  const Shp& shapeOf(int k) const { return k < V->O.n ? V->S.p[V->N.p[V->O.p[k].node].shape] : X.p[k - V->O.n].s; }
  const double* placeOf(int k) const { return k < V->O.n ? V->N.p[V->O.p[k].node].W : X.p[k - V->O.n].M; }
  bool lone(int k) const { if (k < V->O.n && (V->O.p[k].what == SOLO_HUD || V->N.p[V->O.p[k].node].shape < 0)) return false; const Shp& s = shapeOf(k); return s.nv && (!s.ix || s.ni); } // (one with nothing in it isn't drawn; a head-up display is, elsewhere)

  // ---- what a paint is drawn with
  bool real(const Coat& c, int m) const { return c.map[m] && !P.p[c.map[m]].plain; }
  static i32 trait(const Coat& c) { return c.look ? c.trait : 0; } // (its look taken off it: none)
  static bool skin(const Coat& c) { return trait(c) & TR_SKIN; }
  static bool liveried(const Coat& c) { return c.did & DID_LIVERY; }
  static bool cabin(const Coat& c) { return c.did & DID_CABIN; }
  static bool nightLit(const Coat& c) { return cabin(c) && c.did & DID_LAMP; }
  static bool tinted(const Coat& c) { return trait(c) & TR_TINT || (c.did & DID_TINT && c.type != BASIC); }
  static bool lacquered(const Coat& c) { return c.type == PHYSICAL && c.cc > 0; }
  bool glows(const Coat& c) const { return hot && c.type != BASIC && !c.is(P_CLEAR); } // (when it's hot)
  bool finer(const Coat& c) const { return fine && (trait(c) & TR_FINISH || nightLit(c)) && !liveried(c) && !(trait(c) & TR_RELIEF) && !c.is(P_CLEAR); }
  static bool flatTexels(const Coat& c) { return c.is(P_PALETTE) && !c.is(P_CLEAR) && (c.map[M_MAP] || c.map[M_ROUGH] || c.map[M_METAL]) && !c.map[M_ALPHA] && !c.map[M_AO] && !c.map[M_BUMP] && !c.map[M_GLOW]; }
  // the lean program that can draw it, or 0. glass: a canopy with no picture; grime, skin: a panelled skin (its one panel picture its ao, roughness and bump); cc, px: plain, with a clear coat or none
  int leanOf(const Coat& c) const {
    const bool map = real(c, M_MAP), alpha = real(c, M_ALPHA), ao = real(c, M_AO), rough = real(c, M_ROUGH), bump = real(c, M_BUMP), clear = c.is(P_CLEAR), L = liveried(c), K = skin(c), CC = lacquered(c);
    if (c.type == BASIC) return clear && !map && !alpha && c.blend == 1 && !(trait(c) & TR_NAV) && !L && !c.is(P_TINTED) ? mat::vehicle_lean_unlit : 0;
    if (trait(c) & TR_RELIEF || trait(c) >> TR_BOAT || real(c, M_GLOW) || (real(c, M_METAL) && !flatTexels(c)) || c.map[M_NORMAL]) return 0;
    if (c.type == PHYSICAL && c.sheen > 0 && (c.sheenC[0] || c.sheenC[1] || c.sheenC[2])) return 0; if (tinted(c) || c.adds() || c.alphaTest > 0) return 0;
    if (flatTexels(c)) return L || K ? 0 : CC ? mat::vehicle_lean_cc : mat::vehicle_lean_px;
    const bool win = map && !alpha && !clear && K && ao; // (a skin's own picture: its windows)
    if ((map || alpha) && !win) return clear && !(map && alpha) && !ao && !rough && !bump && !L && !K && !CC && c.blend == 1 ? mat::vehicle_lean_decal : 0;
    const bool any = ao || rough || bump; const i32 t = ao ? c.map[M_AO] : rough ? c.map[M_ROUGH] : c.map[M_BUMP]; if (clear) return trait(c) & TR_CANOPY && !any && !L ? mat::vehicle_lean_glass : 0;
    if (any) {
      if (bump && rough && c.map[M_ROUGH] != c.map[M_BUMP] && !ao && !K && !L) return mat::vehicle_lean_skin_r; // (two: the bump's and the roughness's)
      if ((ao && c.map[M_AO] != t) || (rough && c.map[M_ROUGH] != t) || (bump && c.map[M_BUMP] != t)) return 0;
      if (K) return !(ao && rough) ? 0 : c.grime > 0 ? (win ? mat::vehicle_lean_grime_w : mat::vehicle_lean_grime) : win ? mat::vehicle_lean_skin_w : mat::vehicle_lean_skin;
      return L || ao ? 0 : bump ? mat::vehicle_lean_skin : mat::vehicle_lean_rmap; }
    return L || K ? 0 : CC ? mat::vehicle_lean_cc : mat::vehicle_lean_px;
  }
  static bool windowed(int kind) { return kind == mat::vehicle_lean_skin_w || kind == mat::vehicle_lean_grime_w; }
  static bool through(int kind) { return kind == mat::vehicle_lean_glass || kind == mat::vehicle_lean_decal || kind == mat::vehicle_lean_unlit; }
  static int edged(int kind, int e) { static const int A[2][3] = {{mat::vehicle_lean_e1, mat::vehicle_lean_e2, mat::vehicle_lean_e3}, {mat::vehicle_lean_e1_w, mat::vehicle_lean_e2_w, mat::vehicle_lean_e3_w}}; return A[windowed(kind)][e - 1]; }
  // the whole program: by how many of its scheme's layers there are (each a share of the program's length, read or not). alone: a loose piece in flight; cut: a leg folding away, cut off at the skin
  int wholeOf(const Coat& c, bool alone, bool cut) const {
    if (!alone && !cut && !room && finer(c)) return mat::vehicle_low_fin; const int n = liveried(c) ? S.n : 0;
    if (c.is(P_CLEAR)) return c.adds() && !n ? mat::vehicle_low_add_l0 : n ? mat::vehicle_low_blend : mat::vehicle_low_blend_l0; if (cut) return n ? mat::vehicle_low_clip : mat::vehicle_low_clip_l0;
    return alone ? mat::vehicle_low_a : !n ? mat::vehicle_low_l0 : n <= 8 ? mat::vehicle_low_l8 : mat::vehicle_low;
  }
  int leanLot(const Coat& c, int fold) const { return fold || (!room && finer(c)) ? 0 : leanOf(c); }
  int leanSolo(const Coat& c) const { const int k = leanOf(c); return room || k == mat::vehicle_lean_unlit ? k : 0; }

  // ---- its instances
  void wearing(u32 mi, int pid, int mpid, int pic, u32 none, u32 plainHow) { const Pict* q = pic ? P.p + pic : 0; tex(mi, pid, q ? q->id : none, q ? q->how : plainHow); if (mpid >= 0) put9(mi, mpid, q ? q->m : SAME); if (pic) { Coated& w = W.add(); w.mi = mi; w.pid = pid; w.mpid = mpid; w.pic = pic; } }
  void sided(u32 mi, const Coat& c, float slope, float steps, bool writes) { state(mi, c.side == BOTH ? 0 : c.side == BACK ? 2 : 1, writes && c.is(P_WRITES), c.is(P_TESTS), slope, steps); }
  Inst& instOf(u32 mi, int prog) { Inst& q = I.add(); q.mi = mi; q.prog = prog; return q; }
  static float chan(const Coat& c, int m) { return c.map[m] && PX.p[c.map[m]].channel == 1; }
  // (a cabin's lining is seen from its back: where the skin was cut open for it, the skin has those triangles again turned in, in the same place, so the lining is pushed back a little and always loses)
  static bool lining(const Coat& c) { return c.side == BACK && !c.is(P_CLEAR); }
  u32 whole(const Coat& c, int prog) {
    const u32 m = mi(prog); Inst& q = instOf(m, 0); const bool lv = liveried(c), phys = c.type == PHYSICAL, lit = c.type != BASIC, F = prog == mat::vehicle_low_fin; static const int M[7][3] = {{M_MAP, low::map, low::mapT}, {M_AO, low::aoMap, low::aoT}, {M_BUMP, low::bumpMap, low::bumpT}, {M_ROUGH, low::roughnessMap, low::roughT}, {M_GLOW, low::emissiveMap, low::emisT}, {M_ALPHA, low::alphaMap, low::alphaT}, {M_METAL, low::metalnessMap, low::metalT}};
    for (const auto& e : M) wearing(m, e[1], e[2], c.map[e[0]], white, game::LINEAR); const auto has = [&](int k) { return (float)(c.map[k] != 0); };
    put(m, low::fA, has(M_MAP), has(M_AO), has(M_BUMP), has(M_ROUGH)); put(m, low::fB, has(M_GLOW), has(M_ALPHA), has(M_METAL), lv); put(m, low::ch, chan(c, M_MAP), chan(c, M_AO), chan(c, M_BUMP), chan(c, M_ROUGH)); put(m, low::ch2, chan(c, M_GLOW), chan(c, M_ALPHA), chan(c, M_METAL), tinted(c));
    put(m, low::diffuse, (float)c.c[0], (float)c.c[1], (float)c.c[2], (float)c.opacity); glowing(m, low::emissive, c); put(m, low::pbr, lit ? (float)c.rough : 1, lit ? (float)c.metal : 0, (float)c.ao, lit ? (float)c.bump : 1); put(m, low::spec, 1, 1, 1, 1.5f); put(m, low::coat, phys ? (float)c.cc : 0, phys ? (float)c.ccRough : 0, 1, 0);
    const double sh = phys ? c.sheen : 0; if (sh > 0) put(m, low::sheen, (float)(c.sheenC[0] * sh), (float)(c.sheenC[1] * sh), (float)(c.sheenC[2] * sh), (float)lo(1, hi(0.07, c.sheenRough))); else put(m, low::sheen, 0, 0, 0, 1);
    put(m, low::clipP, 0, 0, 0, 1e6f); put(m, low::fD, (q.flash = (trait(c) & TR_NAV) != 0), skin(c), lacquered(c), trait(c) & TR_CANOPY ? 1 : trait(c) & TR_DECAL ? 2 : 0); const float pre = c.blend == 5 && c.src == 201; // (premultiplied already)
    schemed(m, low::livData, low::livArt, lv); put(m, low::liv, lv ? S.n : 0, lv && S.flip, pre, !lv && !lit); tex(m, low::parts, table, game::NEAREST); sided(m, c, lining(c) ? 1 : 0, lining(c) ? 4 : 0, true);
    q.heat = glows(c); q.cab = cabin(c); q.night = F && nightLit(c); put(m, low::fC, skin(c) ? (float)c.grime : 0, q.cab, trait(c) & TR_RELIEF || (F && trait(c) & TR_FINISH), q.heat); if (q.cab) put4(m, low::cabin, sunWas); if (F) put(m, low::nav, 0, 0, q.night ? nightWas : 0, 0); if (q.flash) put(m, low::nav, (float)flash[0], (float)flash[1], 0, 0); if (q.heat) heated(q); return m;
  }
  void glowing(u32 m, int pid, const Coat& c) { float e[3]; for (int k = 0; k < 3; k++) e[k] = c.type == BASIC ? 0 : (float)(c.glow[k] * c.glowK); put3(m, pid, e); }
  void schemed(u32 m, int data, int art, bool on) { tex(m, data, on ? S.data : zero, game::NEAREST); tex(m, art, on && S.art ? S.art : white, on && S.art ? S.how : game::LINEAR); }
  void heated(const Inst& q) { const int a = q.prog ? (int)lean::heatA : (int)low::heatA; for (int k = 0; k < 3; k++) put4(q.mi, a + k, heatWas + k * 4); }
  // the lean picture of one: its skin's panels, a decal's; and the second that the windowed ones and skin_r have
  int panelOf(const Coat& c, int kind) const { if (flatTexels(c)) return 0; static const int M[5] = {M_AO, M_ROUGH, M_BUMP, M_MAP, M_ALPHA}; if (kind == mat::vehicle_lean_skin_r && real(c, M_BUMP)) return c.map[M_BUMP]; for (int k : M) if (real(c, k)) return c.map[k]; return 0; }
  int secondOf(const Coat& c, int kind) const { return windowed(kind) && real(c, M_MAP) ? c.map[M_MAP] : kind == mat::vehicle_lean_skin_r && real(c, M_ROUGH) ? c.map[M_ROUGH] : 0; }
  u32 thin(const Coat& c, int kind, int prog) { // (kind: what its paint was baked for; prog: that, an edge's, or the glow's)
    const u32 m = mi(prog); const bool lv = liveried(c), K = skin(c), glow = prog == mat::vehicle_lean_heat; Inst& q = instOf(m, 1); tex(m, lean::parts, table, game::NEAREST);
    const bool two = windowed(prog) || prog == mat::vehicle_lean_skin_r; wearing(m, lean::paint, -1, two ? secondOf(c, prog) : 0, white, game::LINEAR); wearing(m, lean::skin, -1, panelOf(c, glow ? kind : prog), white, game::LINEAR);
    put(m, lean::skinK, K ? 0.4f : 0, K ? 0.55f : 0, real(c, M_MAP), real(c, M_ALPHA)); schemed(m, lean::livData, lean::livArt, lv); put(m, lean::liv, lv ? S.n : 0, lv && S.flip, 0, 0); glowing(m, lean::emissive, c); coated(m, c, prog, c.opacity);
    if (glow) { sided(m, c, -1, -4, false); q.heat = 1; heated(q); } else if (lining(c)) sided(m, c, 1, 4, true); else if (prog == mat::vehicle_lean_decal && c.is(P_OFFSET)) sided(m, c, (float)c.offF, (float)c.offU, true); else sided(m, c, 0, 0, true); return m;
  }
  void coated(u32 m, const Coat& c, int prog, double clear) { put(m, lean::coat, c.type == PHYSICAL ? (float)c.ccRough : 0, real(c, M_BUMP) ? (float)c.bump : 0, real(c, M_AO) ? (float)c.ao : 0, prog == mat::vehicle_lean_unlit ? (float)clear : 0); } // (an unlit one's clearness: a disc fading in)

  // ---- its meshes. The job both the bake and the whole layout read (kern/vehicle.cpp): a lot's runs, or a loose piece
  painting::Job* job(const Coat& c, const Thing& t, const Lot* g, const Run* E, const Shp* s, int n) {
    using namespace painting; Job* J = azero<Job>(1); Range* r = anew<Range>(n + 1); double *su = anew<double>(n * 2 + 2), *at = anew<double>(n * 16 + 16), *in = key ? anew<double>(n * 16 + 16) : 0; J->nr = n; J->rg = r; J->su = su;
    for (int k = 0; k < n; k++) { double* M = at + k * 16; if (g) { const Run& e = E[k]; const build::Row& w = V->W.p[e.row]; r[k] = {e.row + (t.hurt >= 0 ? nRow : 0), e.vs, e.vc, e.is, e.ic}; if (w.node >= 0) memcpy(M, V->N.p[w.node].W, 128); else { memset(M, 0, 128); M[0] = M[5] = M[10] = M[15] = 1; } if (w.flip) for (int a = 0; a < 3; a++) M[a] = -M[a]; } else { r[k] = {0, 0, s->nv, 0, s->ix ? s->ni : s->nv}; memcpy(M, placeOf(t.solo), 128); }
      su[k * 2] = su[k * 2 + 1] = 1; if (in) onto(rootAt, M, in + k * 16); }
    const auto give = [&](int to, const void* p, int w, int type) { if (p) J->a[to] = {p, w, type, type ? 1 : 0}; };
    if (g) { give(POS, g->a[A_POINT], 3, 0); give(NOR, g->a[A_NORMAL], 3, 0); give(UV, g->a[A_UV], 2, 0); give(UV1, g->a[A_UV1], 2, 0); give(COL, g->a[A_COLOUR], 3, 0); give(RM, g->a[A_METAL], 2, 0); give(MASK, g->a[A_MASK] ? g->a[A_MASK] : g->a[A_RELIEF], 1, 0); give(CABL, g->a[A_LIGHT], 4, 3); give(CABS, g->a[A_SUN], 4, 2); give(LAMP, g->a[A_LAMP], 2, 3); J->ix = g->ix; J->iw = g->w; }
    else { give(POS, s->a[S_POS], 3, 0); give(NOR, s->a[S_NOR], 3, 0); give(UV, s->a[S_UV], 2, 0); give(UV1, s->a[S_UV1], 2, 0); give(COL, s->a[S_COL], 3, 0); give(CABL, s->a[S_LIGHT], 4, 3); give(CABS, s->a[S_SUN], 4, 2); J->ix = s->ix; J->iw = s->ix ? s->w : 0; }
    J->liv = liveried(c) ? at : 0; J->key = key; J->mats = in; places = at; return J;
  }
  const double *places, *rootAt; // (the last job's runs' places in the vehicle; the vehicle's in the world)
  static double wideOf(const double* M) { return sq(hi(hi(M[0] * M[0] + M[1] * M[1] + M[2] * M[2], M[4] * M[4] + M[5] * M[5] + M[6] * M[6]), M[8] * M[8] + M[9] * M[9] + M[10] * M[10])); }
  // the chase view's corners, numbered as the bake and the layout number them: none if it saves under a tenth
  const u32* away(const Lot& g, const Run* E, int n, int& nl) {
    Vec<u32> L; int base = 0, all = 0; for (int k = 0; k < n; k++) {
      const Run& e = E[k]; u32 *l = anew<u32>(e.ic + 1), *o = anew<u32>(e.ic + 1); u32 least = ~0u; for (int i = 0; i < e.ic; i++) { l[i] = g.w == 2 ? ((const u16*)g.ix)[e.is + i] : ((const u32*)g.ix)[e.is + i]; if (l[i] < least) least = l[i]; } if (least >= (u32)e.vs) for (int i = 0; i < e.ic; i++) l[i] -= e.vs; int m = -1;
      if (e.ic >= 48) { const float *nr = (const float*)g.a[A_NORMAL], *uv = (const float*)g.a[A_UV]; const double w = wideOf(places + k * 16); m = thinning::thin(l, e.ic, (const float*)g.a[A_POINT] + e.vs * 3, e.vc, nr ? nr + e.vs * 3 : 0, 3, uv ? uv + e.vs * 2 : 0, 2, FAR_W, (float)(FAR_ERR / (w ? w : 1)), 1, o); }
      if (m <= 0) { m = e.ic; o = l; } u32* q = L.add(m); for (int i = 0; i < m; i++) q[i] = o[i] + base; base += e.vc; all += e.ic; } // (small ones as they are; one with nothing left whole, never a hole)
    nl = L.n; return L.n && L.n < all * 0.9 ? L.p : (nl = 0, (const u32*)0);
  }
  u32 low5(const painting::LOut& o) {
    using namespace game; static const game::Attr A[9] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {TANGENTS, 1, I16 | 3, NORM, 0, 8}, {UV0, 2, F32 | 1, 0, 0, 8}, {UV1, 3, F32 | 1, 0, 0, 8}, {CUSTOM0, 4, F32 | 3, 0, 0, 80}, {CUSTOM0 + 1, 4, F32 | 3, 0, 16, 80}, {CUSTOM0 + 2, 4, F32 | 3, 0, 32, 80}, {CUSTOM0 + 3, 4, F32 | 3, 0, 48, 80}, {CUSTOM0 + 4, 4, F32 | 3, 0, 64, 80}};
    const u32 n = (u32)o.n; const game::Buf B[5] = {{o.pos, n * 12}, {o.tan, n * 8}, {o.uv0, n * 8}, {o.uv1, n * 8}, {o.cu, n * 80}}; verts += o.n; return mesh(o.n, A, 9, B, 5, o.ix, o.nix, {{0, 0, 0}, {1, 1, 1}}, o.n > 65535 ? 4 : 2);
  }
  u32 low3(const painting::Out& o) {
    using namespace game; const bool two = o.uv2; const game::Attr A[7] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {TANGENTS, 1, I16 | 3, NORM, 0, 8}, {UV0, (u8)(two ? 4 : 2), F32 | 1, 0, 0, 8}, {UV1, 2, F32 | 1, 0, 0, 8}, {CUSTOM0, 3, F32 | 3, 0, 0, 48}, {CUSTOM0 + 1, 3, F32 | 3, 0, 16, 48}, {CUSTOM0 + 2, 3, F32 | 3, 0, 32, 48}};
    const u32 n = (u32)o.n; const game::Buf B[5] = {{o.pos, n * 12}, {o.tan, n * 8}, {o.uv, n * 8}, {o.cu, n * 48}, {o.uv2, n * 8}}; verts += o.n; return mesh(o.n, A, 7, B, two ? 5 : 4, o.ix, o.nix, {{0, 0, 0}, {1, 1, 1}}, o.n > 65535 ? 4 : 2);
  }
  Bit bit(u32 m, u32 i, bool sees, int a, int k, int b = 0, int j = 0) { Bit q; q.full[0] = a; q.full[1] = k; q.away[0] = b; q.away[1] = j; const bool f = wantFar && j; q.n = f ? j : k; How w; w.cast = true; w.cull = false; w.from = (u32)(f ? b : a); w.count = q.n ? (u32)q.n : 3; q.d = draw(m, i, w); if (sees) rank(q.d, THROUGH, 0); return q; } // (nothing in it: never shown)
  static float partOf(const Coat& c) { return trait(c) & TR_FINISH ? (float)c.relief : liveried(c) ? (float)c.mask : trait(c) & TR_RELIEF && c.relief >= 0 ? (float)c.relief : trait(c) >> TR_BOAT ? (float)((trait(c) >> TR_BOAT) - 1) : 0; }
  // one, made: on the lean programs what they can, the rest or all of it on the whole one. later: the builder's, all of it on the whole one for now
  void make(Thing& t, const Coat& c, const Lot* g, const Run* E, const Shp* s, int n, bool later) {
    using namespace painting; const bool lv = liveried(c), solo = !g; Job* J = job(c, t, g, E, s, n); const int all = [&] { int k = 0; for (int i = 0; i < n; i++) k += J->rg[i].ic; return k; }(); t.sees = c.is(P_CLEAR); int nl = 0; if (g && !room && t.hurt < 0 && g->ix) { J->lod = away(*g, E, n, nl); J->nl = nl; }
    const int kind = t.kind; const painting::Out* B = 0; t.todo = kind && later; if (kind && !later) B = bake(t, c, *J); const bool rest = B && (B->nL[4] || (J->lod && B->nL[9])); if (B && !rest) return;
    Job* K = B ? job(c, t, g, E, s, n) : J; K->lod = J->lod; K->nl = J->nl; if (rest) { u32* o = anew<u32>(B->nL[4] + B->nL[9] + 1); memcpy(o, B->L[4], B->nL[4] * 4); if (J->lod) memcpy(o + B->nL[4], B->L[9], B->nL[9] * 4); K->only = o; K->n0 = B->nL[4]; K->n1 = J->lod ? B->nL[9] : 0; K->compact = 1; }
    const LOut* o = lay(K, partOf(c), lv); t.mesh = low5(*o); t.mi = whole(c, wholeOf(c, solo && !room, t.fold)); const int a = rest ? K->n0 : all, b = rest ? K->n1 : nl; t.whole = bit(t.mesh, t.mi, t.sees, o->at[0], a, o->at[1], b); if (solo) tex(t.mi, low::parts, one, game::NEAREST); fallTris += rest ? a / 3 : 0;
  }
  const painting::Out* bake(Thing& t, const Coat& c, painting::Job& J) {
    using namespace painting; const int kind = t.kind; const bool glass = through(kind), K = skin(c), pal = flatTexels(c); for (int k = 0; k < 3; k++) J.dif[k] = c.c[k]; J.cc = c.type == PHYSICAL ? c.cc : 0; J.w = glass ? c.opacity : K ? c.grime : 0; J.r0 = c.type == BASIC ? 1 : c.rough; J.m0 = c.type == BASIC ? 0 : c.metal; J.subMin = 0.06; J.sub = J.many = 2;
    const int p = panelOf(c, kind), q = secondOf(c, kind); for (int k = 0; k < 9; k++) { J.T[k] = p ? P.p[p].md[k] : SAME[k]; if (q) J.T2[k] = P.p[q].md[k]; } J.ch1 = p && PX.p[p].channel == 1; J.win = q != 0; J.winCh1 = q && PX.p[q].channel == 1;
    if (K) for (int k = 0; k < J.nr; k++) { const double* M = places + k * 16; ((double*)J.su)[k * 2] = hyp3(M[8], M[9], M[10]); ((double*)J.su)[k * 2 + 1] = hyp3(M[0], M[1], M[2]); } // (its panels by its size)
    if (pal) { Texels* x = azero<Texels>(3); static const i32 M[3] = {M_MAP, M_ROUGH, M_METAL}; for (int k = 2; k >= 0; k--) { const Pic& e = PX.p[c.map[M[k]]]; if (!c.map[M[k]] || !e.px) continue; x[k] = {e.px, e.w, e.h, e.flip, e.srgb}; J.txCh1 = e.channel == 1; } J.tx = x; J.lin = LINEAR; }
    J.livery = liveried(c); J.mask0 = J.livery ? c.mask : 0; J.lay = J.livery ? S.lay : 0; J.nLay = J.livery ? S.n : 0; J.cab = cabin(c) && (J.a[CABL].p || J.a[CABS].p); J.sun = sunWas[3] != 0;
    const painting::Out* o = paint(&J); int full = 0, far = 0; for (int k = 0; k < 4; k++) full += o->nL[k], far += J.lod ? o->nL[5 + k] : 0; leanTris += full / 3; if (!full && !far) return o; t.lmesh = low3(*o);
    for (int k = 0; k < 4; k++) { const int a = o->nL[k], b = J.lod ? o->nL[5 + k] : 0; if (!a && !b) continue; t.lmi[k] = thin(c, kind, k ? edged(kind, k) : kind); if (t.solo >= 0) tex(t.lmi[k], lean::parts, one, game::NEAREST); t.part[k] = bit(t.lmesh, t.lmi[k], glass, o->at[k], a, o->at[5 + k], b); }
    if (hot && !room && t.solo < 0 && glows(c) && full && !glass && mat[mat::vehicle_lean_heat]) { t.hotMi = thin(c, kind, mat::vehicle_lean_heat); t.hot = bit(t.lmesh, t.hotMi, true, 0, full, o->at[5], far); } return o; // (the lists lie one after another)
  }

  // ---- one gone
  void noMi(u32& m) { if (!m) return; for (int k = W.n - 1; k >= 0; k--) if (W.p[k].mi == m) W.p[k] = W.p[--W.n]; for (int k = 0; k < I.n; k++) if (I.p[k].mi == m) { I.p[k] = I.p[--I.n]; break; } drop(game::MI, m); m = 0; }
  void noWhole(Thing& t) { drop(game::DRAW, t.whole.d); t.whole = {}; noMi(t.mi); drop(game::MESH, t.mesh); t.mesh = 0; }
  void gone(Thing& t) { noWhole(t); for (int k = 0; k < 4; k++) { drop(game::DRAW, t.part[k].d); noMi(t.lmi[k]); t.part[k] = {}; } drop(game::DRAW, t.hot.d); t.hot = {}; noMi(t.hotMi); drop(game::MESH, t.lmesh); t.lmesh = 0; }

  // ---- a frame (begun by the page, penBegin: the frame's numbers are in the arena)
  bool hasPics(const Coat& c) { bool ok = true; for (int k = 0; k < M_NORMAL; k++) { const int p = c.map[k]; if (!p || pictAt(p).got) continue; ok = false; bool in = false; for (int i = 0; i < ask.n; i++) in |= ask.p[i] == p; if (!in) ask.add() = p; } return ok; }
  Pict& pictAt(int k) { while (P.n <= k) P.add(); return P.p[k]; }
  void start() {
    white = texture(1, 1, game::RGBA8); { u8* w = anew<u8>(4); memset(w, 255, 4); texels(white, 1, 1, w, 4); } zero = texture(1, 1, game::RGBA32F); { float* z = azero<float>(4); texels(zero, 1, 1, z, 16); } one = texture(4, 1, game::RGBA32F); { float* z = azero<float>(16); z[0] = z[5] = z[10] = z[15] = 1; texels(one, 4, 1, z, 64); }
    nRow = V->W.n; const int n = nRow * 2; across = n < PER_ROW ? (n ? n : 1) : PER_ROW; high = (n + PER_ROW - 1) / PER_ROW; if (high < 1) high = 1; table = texture(across * 4, high, game::RGBA32F); lit = drew = wantFar = heatSent = 0; made = 1;
  }
  // everything it should be drawn with, there: made, as much as one call should -> whether that was all (or it asks for pictures first)
  bool built(const Seen& f) {
    ask.n = 0; if (!lit) { for (int k = 0; k < V->G.n; k++) hasPics(coat(V->G.p[k].paint)); for (int k = 0; k < V->O.n + X.n; k++) if (lone(k)) hasPics(coatOf(k)); for (int h = 0; h < V->H.n; h++) for (int k = 0; k < V->H.p[h].G.n; k++) hasPics(coat(V->H.p[h].G.p[k].paint)); if (ask.n) return true;
      for (int k = 0; k < V->G.n; k++) { const Lot& g = V->G.p[k]; if (!(g.ix ? g.ni : g.nv)) continue; Thing& t = T.add(); t.lot = k; t.hurt = t.solo = -1; t.fold = g.fold; t.kind = leanLot(coat(g.paint), g.fold); t.todo = -1; tris += g.ni / 3; }
      for (int k = 0; k < V->O.n + X.n; k++) { if (!lone(k)) continue; Thing& t = T.add(); t.lot = t.hurt = -1; t.solo = k; t.kind = leanSolo(coatOf(k)); t.todo = -1; } lit = 1; }
    // (a part knocked about: made again when its lists were, gone with them)
    for (int k = T.n - 1; k >= 0; k--) { Thing& t = T.p[k]; if (t.hurt < 0) continue; const Hurt* h = 0; for (int i = 0; i < V->H.n; i++) if (V->H.p[i].part == t.hurt) h = V->H.p + i; if (h && h->ver == t.ver) continue; gone(t); T.p[k] = T.p[--T.n]; }
    for (int h = 0; h < V->H.n; h++) { const Hurt& H = V->H.p[h]; bool in = !H.G.n; for (int k = 0; k < T.n && !in; k++) in = T.p[k].hurt == H.part; if (in) continue; for (int k = 0; k < H.G.n; k++) hasPics(coat(H.G.p[k].paint)); if (ask.n) return true; for (int k = 0; k < H.G.n; k++) { const Lot& g = H.G.p[k]; if (!(g.ix ? g.ni : g.nv)) continue; Thing& t = T.add(); t.lot = k; t.hurt = H.part; t.ver = H.ver; t.solo = -1; t.fold = g.fold; t.kind = leanLot(coat(g.paint), g.fold); t.todo = -1; } }
    int left = BAKE_TRIS; const u32 from = aUsed(); for (int k = 0; k < T.n; k++) {
      Thing& t = T.p[k]; if (!t.todo || (t.todo > 0 && (made || left <= 0))) continue; const Hurt* H = 0; if (t.hurt >= 0) for (int i = 0; i < V->H.n; i++) if (V->H.p[i].part == t.hurt) H = V->H.p + i;
      const bool first = t.todo < 0; if (aUsed() - from > ONE_FAR) return false; if (t.solo >= 0) { const Shp& s = shapeOf(t.solo); t.todo = 0; t.ver = s.ver; const Coat& c = coatOf(t.solo); for (int e = 0; e < 3; e++) t.col[e] = (float)c.c[e]; t.col[3] = (float)c.opacity; colour(t, f); Coat d = c; for (int e = 0; e < 3; e++) d.c[e] = t.col[e]; d.opacity = t.col[3]; make(t, d, 0, 0, &s, 1, false); continue; }
      const Lot& g = (H ? H->G : V->G).p[t.lot]; const Run* E = (H ? H->E : V->E).p + g.first; t.todo = 0; if (first) { make(t, coat(g.paint), &g, E, 0, g.n, room == 1); continue; } noWhole(t); make(t, coat(g.paint), &g, E, 0, g.n, false); left -= g.ni / 3; } // (room 2: a picture's, all at once)
    made = 0; return true;
  }
  
  const double* soloAt(const Thing& t, const Seen& f) const { return t.solo < f.nSolo ? f.solo + t.solo * SOLO_N : 0; }
  void colour(Thing& t, const Seen& f) const { const double* q = soloAt(t, f); if (q) for (int k = 0; k < 4; k++) t.col[k] = (float)q[17 + k]; }
  void range1(Bit& b) { if (!b.d || !b.away[1]) return; const i32* r = wantFar ? b.away : b.full; b.n = r[1]; if (r[1]) range(b.d, (u32)r[0], (u32)r[1]); }
  int frame(const Seen& from) {
    const Seen f = from; rootAt = f.root; if (born != PEN.age) { born = PEN.age; W.n = I.n = T.n = P.n = 0; memset(&L.mesh, 0, 12); start(); }
    float s4[4]; for (int k = 0; k < 4; k++) s4[k] = (float)f.sun[k]; const bool sunny = game::differ(s4, sunWas, 4); if (sunny) memcpy(sunWas, s4, 16); const float ng = (float)f.night; const bool nights = ng != nightWas; nightWas = ng; const bool blaze = f.hot && f.heat[7] > 150; bool warm = false;
    if (f.hot && (blaze || !heatSent)) { float h[12]; for (int k = 0; k < 12; k++) h[k] = (float)f.heat[k]; warm = game::differ(h, heatWas, 12); memcpy(heatWas, h, 48); heatSent = blaze ? 2 : 1; }
    const double dx = f.eye[0] - f.root[12], dy = f.eye[1] - f.root[13], dz = f.eye[2] - f.root[14], d = hyp3(dx, dy, dz); const bool far = !room && f.pix > 0 && FAR_ERR / hi(1e-3, d) < FAR_PX * f.pix * (wantFar ? 1.1 : 1 / 1.1);
    memcpy(flash, f.flash, 16); for (int k = 0; k < I.n; k++) if (I.p[k].flash) put(I.p[k].mi, low::nav, (float)flash[0], (float)flash[1], 0, 0);
    if (sunny || nights || warm) for (int k = 0; k < I.n; k++) { const Inst& q = I.p[k]; if (sunny && q.cab) put4(q.mi, low::cabin, sunWas); if (nights && q.night) put(q.mi, low::nav, 0, 0, ng, 0); if (warm && q.heat) heated(q); }
    if (far != (wantFar != 0)) { wantFar = far; for (int k = 0; k < T.n; k++) { Thing& t = T.p[k]; range1(t.whole); for (Bit& b : t.part) range1(b); range1(t.hot); } }
    const bool all = built(f); if (ask.n) { end(); return ASKS; } if (!drew || f.changed) if (f.table) { drew = 1; texels(table, across * 4, high, f.table, (u32)(across * high * 64)); }
    float M[16]; for (int k = 0; k < 16; k++) M[k] = (float)f.root[k];
    for (int k = 0; k < T.n; k++) { Thing& t = T.p[k]; bool on = f.on; const float* at = M; float S16[16]; if (t.solo >= 0) { const double* q = soloAt(t, f); if (!q) continue; on = on && q[16] != 0; double w[16]; if (q[16] == 2) memcpy(w, q, 128); else painting::onto(f.root, q, w); for (int e = 0; e < 16; e++) S16[e] = (float)w[e]; at = S16; if (on) livePiece(t, f); }
      each(t, [&](Bit& b, bool glow) { const bool v = on && b.n > 0 && (!glow || blaze); show(b.d, v); if (v) place(b.d, at); });
      if (t.fold && t.mi) for (int e = 0; e < f.nFold; e++) if ((int)f.fold[e * 5] == t.fold - 1) { const double* q = f.fold + e * 5; put(t.mi, low::clipP, (float)q[1], (float)q[2], (float)q[3], (float)q[4]); } }
    lamps(f, M); end(); return all ? 0 : MORE;
  }
  template <class F> static void each(Thing& t, F f) { if (t.whole.d) f(t.whole, false); for (Bit& b : t.part) if (b.d) f(b, false); if (t.hot.d) f(t.hot, true); }
  // a loose piece's changes: its colour, how clear it is, a panel's needles moved
  void livePiece(Thing& t, const Seen& f) {
    if (t.todo) return; const Shp& s = shapeOf(t.solo); const Coat& c = coatOf(t.solo); float was[4]; memcpy(was, t.col, 16); colour(t, f); const bool hue = game::differ(was, t.col, 3), clear = was[3] != t.col[3];
    if (t.lmesh && (hue || t.ver != s.ver || (clear && t.kind != mat::vehicle_lean_unlit))) { gone(t); t.ver = s.ver; Coat d = c; for (int e = 0; e < 3; e++) d.c[e] = t.col[e]; d.opacity = t.col[3]; make(t, d, 0, 0, &s, 1, false); return; } // (baked: again)
    if (clear) for (u32 m : t.lmi) if (m) coated(m, c, t.kind, t.col[3]); if ((hue || clear) && t.mi) put4(t.mi, low::diffuse, t.col); if (t.ver != s.ver) { t.ver = s.ver; if (t.mesh) again(t.mesh, 0, s.a[S_POS], (u32)s.nv * 12); }
  }
  // its lamps: a point each (gfx/materials/vehicle_lamp_low.mat)
  void lamps(const Seen& f, const float*) {
    if (!L.n) return; namespace p = ::par::vehicle_lamp_low; if (!L.mesh) { using namespace game; const game::Attr A[4] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, F32 | 3, 0, 0, 16}, {CUSTOM0 + 1, 2, F32 | 3, 0, 0, 32}, {CUSTOM0 + 2, 2, F32 | 3, 0, 16, 32}}; const float *pos = L.col + L.n * 4, *lam = pos + L.n * 3; const u32 n = (u32)L.n; const game::Buf B[3] = {{pos, n * 12}, {L.col, n * 16}, {lam, n * 32}}; u16* ix = anew<u16>(L.n + 1); for (int k = 0; k < L.n; k++) ix[k] = (u16)k;
      L.mesh = mesh(L.n, A, 4, B, 3, ix, L.n, {{0, 0, 0}, {1, 1, 1}}, 2, 0); L.mi = mi(mat::vehicle_lamp_low); How w; w.cull = false; w.cast = true; L.d = draw(L.mesh, L.mi, w); rank(L.d, THROUGH, 10); for (float& u : L.u) u = -1e30f; } // (after the clouds)
    if (f.lampOn) { bool ch = false; for (int k = 0; k < L.n; k++) if (L.col[k * 4 + 3] != f.lampOn[k]) { L.col[k * 4 + 3] = f.lampOn[k]; ch = true; } if (ch) again(L.mesh, 1, L.col, (u32)L.n * 16); }
    const bool v = f.on && f.lamps; show(L.d, v); if (!v) return; float u[5], m[16]; for (int k = 0; k < 5; k++) u[k] = (float)f.lampU[k]; if (game::differ(u, L.u, 4)) put4(L.mi, p::lampU, u); if (u[4] != L.u[4]) put(L.mi, p::lampF, u[4], 0, 0, 0); memcpy(L.u, u, 20); for (int k = 0; k < 16; k++) m[k] = (float)f.lampM[k]; place(L.d, m);
  }
  void end_() { for (int k = 0; k < X.n; k++) { for (const void* a : X.p[k].s.a) hfree((void*)a); hfree((void*)X.p[k].s.ix); } X.end(); P.end(); W.end(); I.end(); T.end(); ask.end(); hfree(key); hfree(S.lay); hfree(L.col); free(); hfree(this); }
};
}
// ---- what the page calls. room: 0 a flight's, 1 the builder's (its lean paint a few lots a frame), 2 a picture's (all at once); hot: it can glow; fine: its cabins have their finish
EX(showNew) build::Show* showNew(build::Vehicle* V, int room, int hot, int fine) { using namespace build; Show* s = (Show*)halloc(sizeof(Show)); memset((void*)s, 0, sizeof(Show)); s->V = V; s->room = room; s->hot = hot; s->fine = fine; return s; }
// a spot light's numbers (12), laid into the paint
EX(showKey) void showKey(build::Show* s, const double* k) { if (!s->key) s->key = (double*)halloc(96); memcpy(s->key, k, 96); }
// its scheme: its layers' numbers there and here (24 floats each), its art there
EX(showScheme) void showScheme(build::Show* s, u32 data, u32 art, u32 how, int flip, int n, const float* lay) { build::Livery& S = s->S; hfree(S.lay); S = {data, art, how, flip, n, (float*)halloc(n * 96 + 16)}; memcpy(S.lay, lay, n * 96); }
// lamps: n of them: where (3), colour and on (4), what each does (8)
// a piece of the page's own (before the first frame): its paint (src/paints.js record), its lists (S_*, floats but for the light's), its corners, where it is in the vehicle -> which of the frame's pieces it is
EX(showLoose) int showLoose(build::Show* s, const double* d, const i32* w, int nv, int ni, int wide, const u32* lists, const void* ix, const double* M) {
  using namespace build; Loose& x = s->X.add(); memcpy(&x.c, d, 24 * 8); memcpy(&x.c.type, w, 20 * 4); x.s.nv = nv; x.s.ni = ni; x.s.w = wide; memcpy(x.M, M, 128); static const int Z[S_LISTS] = {12, 12, 8, 8, 12, 8, 4, 8};
  const auto keep = [](const void* p, int n) { void* q = halloc(n); memcpy(q, p, n); return q; }; for (int k = 0; k < S_LISTS; k++) if (lists[k]) x.s.a[k] = keep((const void*)(uptr)lists[k], nv * Z[k]); if (ix) x.s.ix = keep(ix, ni * wide); return s->V->O.n + s->X.n - 1;
}
EX(showLamps) void showLamps(build::Show* s, int n, const float* pos, const float* col, const float* lam) { s->L.n = n; float* q = s->L.col = (float*)halloc(n * 60 + 16); memcpy(q, col, n * 16); memcpy(q + n * 4, pos, n * 12); memcpy(q + n * 7, lam, n * 32); }
// picture k there: its texture, its sampler, where it lies; again: the same, changed (what wears it wears the new one: after penBegin)
EX(showPicture) void showPicture(build::Show* s, int k, u32 id, u32 how, int flip, int plain, const double* m) { using namespace build; Pict& p = s->pictAt(k); const bool had = p.got; p.id = id; p.how = how; p.flip = flip; p.plain = plain; p.got = 1; for (int i = 0; i < 9; i++) { p.md[i] = m[i]; p.m[i] = (float)m[i]; } if (had) for (int i = 0; i < s->W.n; i++) { const Coated& w = s->W.p[i]; if (w.pic == k) { Kit::tex(w.mi, w.pid, id, how); if (w.mpid >= 0) Kit::put9(w.mi, w.mpid, p.m); } } }
// a frame (after penBegin) -> MORE: again at once, there's more to make (what's written sent on first); ASKS: it needs pictures first: showAsks, their numbers after how many
EX(showFrame) int showFrame(build::Show* s, const build::Seen* f) { return s->frame(*f); }
EX(showAsks) const i32* showAsks(const build::Show* s) { i32* o = anew<i32>(s->ask.n + 1); o[0] = s->ask.n; memcpy(o + 1, s->ask.p, s->ask.n * 4); return o; }
EX(showSize) int showSize(int what) { return what ? build::SOLO_N : sizeof(build::Seen); }
// how much there is: its triangles, on the lean programs, not on them, vertices, things, left to bake, rows
EX(showCounts) const i32* showCounts(const build::Show* s) { i32* o = azero<i32>(8); o[0] = s->tris; o[1] = s->leanTris; o[2] = s->fallTris; o[3] = s->verts; o[4] = s->T.n; for (int k = 0; k < s->T.n; k++) o[5] += s->T.p[k].todo != 0; o[6] = s->nRow; return o; }
EX(showFree) void showFree(build::Show* s) { s->end_(); }
// every material a vehicle can be drawn with (the warm-up): how many, then their numbers
EX(showMats) const i32* showMats(build::Vehicle* V, int hot, int fine, int layers) {
  using namespace build; Show* s = (Show*)azero<u8>(sizeof(Show)); s->V = V; s->hot = hot; s->fine = fine; s->S.n = layers; u8* in = azero<u8>(mat::COUNT); s->P.p = azero<Pict>(PX.n + 1); s->P.n = PX.n; for (int k = 0; k < PX.n; k++) s->P.p[k].plain = PX.p[k].neutral;
  for (int k = 0; k < V->G.n; k++) { const Lot& g = V->G.p[k]; const Coat& c = coat(g.paint); in[s->wholeOf(c, false, g.fold)] = 1; in[s->wholeOf(c, true, false)] = 1; const int q = s->leanLot(c, g.fold); if (!q) continue; in[q] = 1; if (Show::liveried(c)) for (int e = 1; e < 4; e++) in[Show::edged(q, e)] = 1; if (s->glows(c)) in[mat::vehicle_lean_heat] = 1; }
  for (int k = 0; k < V->O.n; k++) { if (!s->lone(k)) continue; const Coat& c = s->coatOf(k); in[s->wholeOf(c, true, false)] = 1; if (const int q = s->leanSolo(c)) in[q] = 1; } in[mat::vehicle_low_a] = in[mat::vehicle_lamp_low] = 1;
  i32* o = anew<i32>(mat::COUNT + 1); int n = 0; for (int k = 1; k < mat::COUNT; k++) if (in[k]) o[++n] = k; o[0] = n; return o;
}
