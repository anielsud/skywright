// What a vehicle's paint is drawn with: which program, its numbers, pictures and state there, its meshes baked for the lean programs and what those can't draw laid out for
// the whole one. For a vehicle built in the works (show.h) and for the game's own: parked planes, boats, the traffic in the air (kern/things.h).
#pragma once
#include "pen.h"
#include "build/coat.h"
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
struct Drawn { i32 kind, sees, alone; u32 at, mesh, mi, lmesh, hotMi; u32 lmi[4]; Bit whole, part[4], hot; }; // (one paint's: its lean program or 0; see-through; a loose piece in flight; the table of places it reads, made before it)
struct Livery { u32 data, art, how; i32 flip, n; float* lay; i32 pic; }; // (its layers' numbers there and here; its art: a texture and how it's read, or (pic) a picture's number, on its way perhaps)

struct Coats : Kit {
  i32 room, hot, fine, wantFar, cuts, heatSent, leanTris, fallTris, verts; u32 white, zero, table, one; const game::Box* box; Livery S; List<Pict> P; List<Coated> W; List<Inst> I; float sunWas[4], nightWas, heatWas[12]; double flash[2]; struct { u32 mesh, mi, d; float u[5], m[16]; i32 n; float* col; } L; // (L: its lamps; cuts: how often a triangle its scheme's edges cross is split; box: round the next one made, or 0: never culled)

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
  u32 whole(const Coat& c, int prog, u32 at) { // (at: the table of places it reads)
    const u32 m = mi(prog); Inst& q = instOf(m, 0); const bool lv = liveried(c), phys = c.type == PHYSICAL, lit = c.type != BASIC, F = prog == mat::vehicle_low_fin; static const int M[7][3] = {{M_MAP, low::map, low::mapT}, {M_AO, low::aoMap, low::aoT}, {M_BUMP, low::bumpMap, low::bumpT}, {M_ROUGH, low::roughnessMap, low::roughT}, {M_GLOW, low::emissiveMap, low::emisT}, {M_ALPHA, low::alphaMap, low::alphaT}, {M_METAL, low::metalnessMap, low::metalT}};
    for (const auto& e : M) wearing(m, e[1], e[2], c.map[e[0]], white, game::LINEAR); const auto has = [&](int k) { return (float)(c.map[k] != 0); };
    put(m, low::fA, has(M_MAP), has(M_AO), has(M_BUMP), has(M_ROUGH)); put(m, low::fB, has(M_GLOW), has(M_ALPHA), has(M_METAL), lv); put(m, low::ch, chan(c, M_MAP), chan(c, M_AO), chan(c, M_BUMP), chan(c, M_ROUGH)); put(m, low::ch2, chan(c, M_GLOW), chan(c, M_ALPHA), chan(c, M_METAL), tinted(c));
    put(m, low::diffuse, (float)c.c[0], (float)c.c[1], (float)c.c[2], (float)c.opacity); glowing(m, low::emissive, c); put(m, low::pbr, lit ? (float)c.rough : 1, lit ? (float)c.metal : 0, (float)c.ao, lit ? (float)c.bump : 1); put(m, low::spec, 1, 1, 1, 1.5f); put(m, low::coat, phys ? (float)c.cc : 0, phys ? (float)c.ccRough : 0, 1, 0);
    const double sh = phys ? c.sheen : 0; if (sh > 0) put(m, low::sheen, (float)(c.sheenC[0] * sh), (float)(c.sheenC[1] * sh), (float)(c.sheenC[2] * sh), (float)lo(1, hi(0.07, c.sheenRough))); else put(m, low::sheen, 0, 0, 0, 1);
    put(m, low::clipP, 0, 0, 0, 1e6f); put(m, low::fD, (q.flash = (trait(c) & TR_NAV) != 0), skin(c), lacquered(c), trait(c) & TR_CANOPY ? 1 : trait(c) & TR_DECAL ? 2 : 0); const float pre = c.blend == 5 && c.src == 201; // (premultiplied already)
    schemed(m, low::livData, low::livArt, lv); put(m, low::liv, lv ? S.n : 0, lv && S.flip, pre, !lv && !lit); tex(m, low::parts, at, game::NEAREST); sided(m, c, lining(c) ? 1 : 0, lining(c) ? 4 : 0, true);
    q.heat = glows(c); q.cab = cabin(c); q.night = F && nightLit(c); put(m, low::fC, skin(c) ? (float)c.grime : 0, q.cab, trait(c) & TR_RELIEF || (F && trait(c) & TR_FINISH), q.heat); if (q.cab) put4(m, low::cabin, sunWas); if (F) put(m, low::nav, 0, 0, q.night ? nightWas : 0, 0); if (q.flash) put(m, low::nav, (float)flash[0], (float)flash[1], 0, 0); if (q.heat) heated(q); return m;
  }
  void glowing(u32 m, int pid, const Coat& c) { float e[3]; for (int k = 0; k < 3; k++) e[k] = c.type == BASIC ? 0 : (float)(c.glow[k] * c.glowK); put3(m, pid, e); }
  void schemed(u32 m, int data, int art, bool on) { tex(m, data, on ? S.data : zero, game::NEAREST); if (on && S.pic) wearing(m, art, -1, S.pic, white, game::LINEAR); else tex(m, art, on && S.art ? S.art : white, on && S.art ? S.how : game::LINEAR); }
  void heated(const Inst& q) { const int a = q.prog ? (int)lean::heatA : (int)low::heatA; for (int k = 0; k < 3; k++) put4(q.mi, a + k, heatWas + k * 4); }
  // the lean picture of one: its skin's panels, a decal's; and the second that the windowed ones and skin_r have
  int panelOf(const Coat& c, int kind) const { if (flatTexels(c)) return 0; static const int M[5] = {M_AO, M_ROUGH, M_BUMP, M_MAP, M_ALPHA}; if (kind == mat::vehicle_lean_skin_r && real(c, M_BUMP)) return c.map[M_BUMP]; for (int k : M) if (real(c, k)) return c.map[k]; return 0; }
  int secondOf(const Coat& c, int kind) const { return windowed(kind) && real(c, M_MAP) ? c.map[M_MAP] : kind == mat::vehicle_lean_skin_r && real(c, M_ROUGH) ? c.map[M_ROUGH] : 0; }
  u32 thin(const Coat& c, int kind, int prog, u32 at) { // (kind: what its paint was baked for; prog: that, an edge's, or the glow's)
    const u32 m = mi(prog); const bool lv = liveried(c), K = skin(c), glow = prog == mat::vehicle_lean_heat; Inst& q = instOf(m, 1); tex(m, lean::parts, at, game::NEAREST);
    const bool two = windowed(prog) || prog == mat::vehicle_lean_skin_r; wearing(m, lean::paint, -1, two ? secondOf(c, prog) : 0, white, game::LINEAR); wearing(m, lean::skin, -1, panelOf(c, glow ? kind : prog), white, game::LINEAR);
    put(m, lean::skinK, K ? 0.4f : 0, K ? 0.55f : 0, real(c, M_MAP), real(c, M_ALPHA)); schemed(m, lean::livData, lean::livArt, lv); put(m, lean::liv, lv ? S.n : 0, lv && S.flip, 0, 0); glowing(m, lean::emissive, c); coated(m, c, prog, c.opacity);
    if (glow) { sided(m, c, -1, -4, false); q.heat = 1; heated(q); } else if (lining(c)) sided(m, c, 1, 4, true); else if (prog == mat::vehicle_lean_decal && c.is(P_OFFSET)) sided(m, c, (float)c.offF, (float)c.offU, true); else sided(m, c, 0, 0, true); return m;
  }
  void coated(u32 m, const Coat& c, int prog, double clear) { put(m, lean::coat, c.type == PHYSICAL ? (float)c.ccRough : 0, real(c, M_BUMP) ? (float)c.bump : 0, real(c, M_AO) ? (float)c.ao : 0, prog == mat::vehicle_lean_unlit ? (float)clear : 0); } // (an unlit one's clearness: a disc fading in)

  // ---- its meshes. places: the last job's runs' places in the vehicle
  const double* places;
  static double wideOf(const double* M) { return sq(hi(hi(M[0] * M[0] + M[1] * M[1] + M[2] * M[2], M[4] * M[4] + M[5] * M[5] + M[6] * M[6]), M[8] * M[8] + M[9] * M[9] + M[10] * M[10])); }
  // the corners further off, moved by no more than err m, numbered as the bake and the layout number them: none if it saves under a tenth
  const u32* fewer(const painting::Job& J, double err, int& nl) {
    using namespace painting; Vec<u32> L; int base = 0, all = 0; const float *P = (const float*)J.a[POS].p, *nr = (const float*)J.a[NOR].p, *uv = (const float*)J.a[UV].p; for (int k = 0; k < J.nr; k++) {
      const Range& e = J.rg[k]; u32 *l = anew<u32>(e.ic + 1), *o = anew<u32>(e.ic + 1); u32 least = ~0u; for (int i = 0; i < e.ic; i++) { l[i] = J.iw == 2 ? ((const u16*)J.ix)[e.is + i] : ((const u32*)J.ix)[e.is + i]; if (l[i] < least) least = l[i]; } if (least >= (u32)e.vs) for (int i = 0; i < e.ic; i++) l[i] -= e.vs; int m = -1;
      if (e.ic >= 48) { const double w = wideOf(places + k * 16); m = thinning::thin(l, e.ic, P + e.vs * 3, e.vc, nr ? nr + e.vs * 3 : 0, 3, uv ? uv + e.vs * 2 : 0, 2, FAR_W, (float)(err / (w ? w : 1)), 1, o); }
      if (m <= 0) { m = e.ic; o = l; } u32* q = L.add(m); for (int i = 0; i < m; i++) q[i] = o[i] + base; base += e.vc; all += e.ic; } // (small ones as they are; one with nothing left whole, never a hole)
    nl = L.n; return L.n && L.n < all * 0.9 ? L.p : (nl = 0, (const u32*)0);
  }
  u32 low5(const painting::LOut& o) {
    using namespace game; static const game::Attr A[9] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {TANGENTS, 1, I16 | 3, NORM, 0, 8}, {UV0, 2, F32 | 1, 0, 0, 8}, {UV1, 3, F32 | 1, 0, 0, 8}, {CUSTOM0, 4, F32 | 3, 0, 0, 80}, {CUSTOM0 + 1, 4, F32 | 3, 0, 16, 80}, {CUSTOM0 + 2, 4, F32 | 3, 0, 32, 80}, {CUSTOM0 + 3, 4, F32 | 3, 0, 48, 80}, {CUSTOM0 + 4, 4, F32 | 3, 0, 64, 80}};
    const u32 n = (u32)o.n; const game::Buf B[5] = {{o.pos, n * 12}, {o.tan, n * 8}, {o.uv0, n * 8}, {o.uv1, n * 8}, {o.cu, n * 80}}; verts += o.n; return mesh(o.n, A, 9, B, 5, o.ix, o.nix, box ? *box : game::Box{{0, 0, 0}, {1, 1, 1}}, o.n > 65535 ? 4 : 2);
  }
  u32 low3(const painting::Out& o) {
    using namespace game; const bool two = o.uv2; const game::Attr A[7] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {TANGENTS, 1, I16 | 3, NORM, 0, 8}, {UV0, (u8)(two ? 4 : 2), F32 | 1, 0, 0, 8}, {UV1, 2, F32 | 1, 0, 0, 8}, {CUSTOM0, 3, F32 | 3, 0, 0, 48}, {CUSTOM0 + 1, 3, F32 | 3, 0, 16, 48}, {CUSTOM0 + 2, 3, F32 | 3, 0, 32, 48}};
    const u32 n = (u32)o.n; const game::Buf B[5] = {{o.pos, n * 12}, {o.tan, n * 8}, {o.uv, n * 8}, {o.cu, n * 48}, {o.uv2, n * 8}}; verts += o.n; return mesh(o.n, A, 7, B, two ? 5 : 4, o.ix, o.nix, box ? *box : game::Box{{0, 0, 0}, {1, 1, 1}}, o.n > 65535 ? 4 : 2);
  }
  // a drawable of a mesh's corners [a, a + k), and further off [b, b + j) (none: always the first)
  Bit bit(u32 m, u32 i, bool sees, int a, int k, int b = 0, int j = 0) { Bit q; q.full[0] = a; q.full[1] = k; q.away[0] = b; q.away[1] = j; const bool f = wantFar && j; q.n = f ? j : k; How w; w.cast = true; w.cull = box != 0; w.from = (u32)(f ? b : a); w.count = q.n ? (u32)q.n : 3; q.d = draw(m, i, w); if (sees) rank(q.d, THROUGH, 0); return q; } // (nothing in it: never shown)
  static float partOf(const Coat& c) { return trait(c) & TR_FINISH ? (float)c.relief : liveried(c) ? (float)c.mask : trait(c) & TR_RELIEF && c.relief >= 0 ? (float)c.relief : trait(c) >> TR_BOAT ? (float)((trait(c) >> TR_BOAT) - 1) : 0; }
  // one, made of a job (job: that says it afresh: a bake uses it up): on the lean program what it can (t.kind), the rest or all of it on the whole one (prog). err: thinned that much for further off, 0: not. -> what the bake wrote
  template <class F> const painting::Out* made(Drawn& t, const Coat& c, int prog, double err, bool bakes, F job) {
    using namespace painting; Job* J = job(); int all = 0, nl = 0; for (int i = 0; i < J->nr; i++) all += J->rg[i].ic; t.sees = c.is(P_CLEAR); if (err > 0 && J->ix) { J->lod = fewer(*J, err, nl); J->nl = nl; }
    const painting::Out* B = t.kind && bakes ? bake(t, c, *J) : 0; const bool rest = B && (B->nL[4] || (J->lod && B->nL[9])); if (B && !rest) return B;
    Job* K = B ? job() : J; K->lod = J->lod; K->nl = J->nl; if (rest) { u32* o = anew<u32>(B->nL[4] + B->nL[9] + 1); memcpy(o, B->L[4], B->nL[4] * 4); if (J->lod) memcpy(o + B->nL[4], B->L[9], B->nL[9] * 4); K->only = o; K->n0 = B->nL[4]; K->n1 = J->lod ? B->nL[9] : 0; K->compact = 1; }
    const LOut* o = lay(K, partOf(c), liveried(c)); t.mesh = low5(*o); t.mi = whole(c, prog, t.at); const int a = rest ? K->n0 : all, b = rest ? K->n1 : nl; t.whole = bit(t.mesh, t.mi, t.sees, o->at[0], a, o->at[1], b); fallTris += rest ? a / 3 : 0; return B;
  }
  const painting::Out* bake(Drawn& t, const Coat& c, painting::Job& J) {
    using namespace painting; const int kind = t.kind; const bool glass = through(kind), K = skin(c), pal = flatTexels(c); for (int k = 0; k < 3; k++) J.dif[k] = c.c[k]; J.cc = c.type == PHYSICAL ? c.cc : 0; J.w = glass ? c.opacity : K ? c.grime : 0; J.r0 = c.type == BASIC ? 1 : c.rough; J.m0 = c.type == BASIC ? 0 : c.metal; J.subMin = 0.06; J.sub = J.many = cuts;
    const int p = panelOf(c, kind), q = secondOf(c, kind); for (int k = 0; k < 9; k++) { J.T[k] = p ? P.p[p].md[k] : SAME[k]; if (q) J.T2[k] = P.p[q].md[k]; } J.ch1 = p && PX.p[p].channel == 1; J.win = q != 0; J.winCh1 = q && PX.p[q].channel == 1;
    if (K) for (int k = 0; k < J.nr; k++) { const double* M = places + k * 16; ((double*)J.su)[k * 2] = hyp3(M[8], M[9], M[10]); ((double*)J.su)[k * 2 + 1] = hyp3(M[0], M[1], M[2]); } // (its panels by its size)
    if (pal) { Texels* x = azero<Texels>(3); static const i32 M[3] = {M_MAP, M_ROUGH, M_METAL}; for (int k = 2; k >= 0; k--) { const Pic& e = PX.p[c.map[M[k]]]; if (!c.map[M[k]] || !e.px) continue; x[k] = {e.px, e.w, e.h, e.flip, e.srgb}; J.txCh1 = e.channel == 1; } J.tx = x; J.lin = build::LINEAR; }
    J.livery = liveried(c); J.mask0 = J.livery ? c.mask : 0; J.lay = J.livery ? S.lay : 0; J.nLay = J.livery ? S.n : 0; J.cab = cabin(c) && (J.a[CABL].p || J.a[CABS].p); J.sun = sunWas[3] != 0;
    const painting::Out* o = paint(&J); int full = 0, far = 0; for (int k = 0; k < 4; k++) full += o->nL[k], far += J.lod ? o->nL[5 + k] : 0; leanTris += full / 3; if (!full && !far) return o; t.lmesh = low3(*o);
    for (int k = 0; k < 4; k++) { const int a = o->nL[k], b = J.lod ? o->nL[5 + k] : 0; if (!a && !b) continue; t.lmi[k] = thin(c, kind, k ? edged(kind, k) : kind, t.at); t.part[k] = bit(t.lmesh, t.lmi[k], glass, o->at[k], a, o->at[5 + k], b); }
    if (hot && !room && !t.alone && glows(c) && full && !glass && mat[mat::vehicle_lean_heat]) { t.hotMi = thin(c, kind, mat::vehicle_lean_heat, t.at); t.hot = bit(t.lmesh, t.hotMi, true, 0, full, o->at[5], far); } return o; // (the lists lie one after another)
  }
  // ---- one gone
  void noMi(u32& m) { if (!m) return; for (int k = W.n - 1; k >= 0; k--) if (W.p[k].mi == m) W.p[k] = W.p[--W.n]; for (int k = 0; k < I.n; k++) if (I.p[k].mi == m) { I.p[k] = I.p[--I.n]; break; } drop(game::MI, m); m = 0; }
  void noWhole(Drawn& t) { drop(game::DRAW, t.whole.d); t.whole = {}; noMi(t.mi); drop(game::MESH, t.mesh); t.mesh = 0; }
  void gone(Drawn& t) { noWhole(t); for (int k = 0; k < 4; k++) { drop(game::DRAW, t.part[k].d); noMi(t.lmi[k]); t.part[k] = {}; } drop(game::DRAW, t.hot.d); t.hot = {}; noMi(t.hotMi); drop(game::MESH, t.lmesh); t.lmesh = 0; }

  // ---- a frame's light: sun (towards it, and whether a cabin's baked sun is read), how far its lamps are up at night, its flashing lamps' clock and how dark it is, and (heat 0: none) the heat's 12
  void light(const double* sun, double dark, const double* fl, const float* heat) {
    float s4[4]; for (int k = 0; k < 4; k++) s4[k] = (float)sun[k]; const bool sunny = game::differ(s4, sunWas, 4); if (sunny) memcpy(sunWas, s4, 16); const float ng = (float)dark; const bool nights = ng != nightWas; nightWas = ng; const bool warm = heat && game::differ(heat, heatWas, 12); if (heat) memcpy(heatWas, heat, 48);
    const bool beat = fl[0] != flash[0] || fl[1] != flash[1]; memcpy(flash, fl, 16); if (sunny || nights || warm || beat) for (int k = 0; k < I.n; k++) { const Inst& q = I.p[k]; if (sunny && q.cab) put4(q.mi, low::cabin, sunWas); if (nights && q.night) put(q.mi, low::nav, 0, 0, ng, 0); if (warm && q.heat) heated(q); if (beat && q.flash) put(q.mi, low::nav, (float)flash[0], (float)flash[1], 0, 0); }
  }
  // far enough off that it's drawn thinned? dist: m; pix: a pixel's size a metre off (10% either way, so that it doesn't flicker there)
  static bool enough(double err, double dist, double pix, bool was) { return pix > 0 && err / hi(1e-3, dist) < FAR_PX * pix * (was ? 1.1 : 1 / 1.1); }
  // the few texels everything here falls back on: white, nought, and one place: where it is
  void blanks() {
    white = texture(1, 1, game::RGBA8); { u8* w = anew<u8>(4); memset(w, 255, 4); texels(white, 1, 1, w, 4); } zero = texture(1, 1, game::RGBA32F); { float* z = azero<float>(4); texels(zero, 1, 1, z, 16); } one = texture(4, 1, game::RGBA32F); { float* z = azero<float>(16); z[0] = z[5] = z[10] = z[15] = 1; texels(one, 4, 1, z, 64); }
  }
  Pict& pictAt(int k) { while (P.n <= k) P.add(); return P.p[k]; }
  void range1(Bit& b) { if (!b.d || !b.away[1]) return; const i32* r = wantFar ? b.away : b.full; b.n = r[1]; if (r[1]) range(b.d, (u32)r[0], (u32)r[1]); }
  template <class F> static void each(Drawn& t, F f) { if (t.whole.d) f(t.whole, false); for (Bit& b : t.part) if (b.d) f(b, false); if (t.hot.d) f(t.hot, true); }
  // picture k there: its texture, its sampler, where it lies; again: the same, changed (what wears it wears the new one)
  void picture(int k, u32 id, u32 how, int flip, int plain, const double* m) { Pict& p = pictAt(k); const bool had = p.got; p.id = id; p.how = how; p.flip = flip; p.plain = plain; p.got = 1; for (int i = 0; i < 9; i++) { p.md[i] = m[i]; p.m[i] = (float)m[i]; } if (had) for (int i = 0; i < W.n; i++) { const Coated& w = W.p[i]; if (w.pic == k) { tex(w.mi, w.pid, id, how); if (w.mpid >= 0) put9(w.mi, w.mpid, p.m); } } }
  // its lamps: a point each (gfx/materials/vehicle_lamp_low.mat): where (3), colour and on (4), what each does (8)
  void strung(int n, const float* pos, const float* col, const float* lam) { L.n = n; float* q = L.col = (float*)halloc(n * 60 + 16); memcpy(q, col, n * 16); memcpy(q + n * 4, pos, n * 12); memcpy(q + n * 7, lam, n * 32); }
  // on: which are lit, or 0: as they were; u: the clock, how dark, the picture's height, its pixels, the fog; at: where they are
  void lamps(bool v, const float* on, const float* u, const float* at) {
    namespace p = ::par::vehicle_lamp_low; if (!L.mesh) { using namespace game; const game::Attr A[4] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, F32 | 3, 0, 0, 16}, {CUSTOM0 + 1, 2, F32 | 3, 0, 0, 32}, {CUSTOM0 + 2, 2, F32 | 3, 0, 16, 32}}; const float *pos = L.col + L.n * 4, *lam = pos + L.n * 3; const u32 n = (u32)L.n; const game::Buf B[3] = {{pos, n * 12}, {L.col, n * 16}, {lam, n * 32}}; u16* ix = anew<u16>(L.n + 1); for (int k = 0; k < L.n; k++) ix[k] = (u16)k;
      L.mesh = mesh(L.n, A, 4, B, 3, ix, L.n, {{0, 0, 0}, {1, 1, 1}}, 2, 0); L.mi = mi(mat::vehicle_lamp_low); How w; w.cull = false; w.cast = true; L.d = draw(L.mesh, L.mi, w); rank(L.d, THROUGH, 10); for (float& u : L.u) u = -1e30f; } // (after the clouds)
    if (on) { bool ch = false; for (int k = 0; k < L.n; k++) if (L.col[k * 4 + 3] != on[k]) { L.col[k * 4 + 3] = on[k]; ch = true; } if (ch) again(L.mesh, 1, L.col, (u32)L.n * 16); }
    show(L.d, v); if (!v) return; if (game::differ(u, L.u, 4)) put4(L.mi, p::lampU, u); if (u[4] != L.u[4]) put(L.mi, p::lampF, u[4], 0, 0, 0); memcpy(L.u, u, 20); if (game::differ(at, L.m, 16)) { memcpy(L.m, at, 64); place(L.d, at); }
  }
  void noCoats() { hfree(L.col); L.col = 0; P.end(); W.end(); I.end(); hfree(S.lay); S.lay = 0; free(); }
};
}
