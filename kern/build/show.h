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
#include "build/coats.h"
#include "build/album.h"
#include "build/seen.h"
namespace build {
struct Thing : Drawn { i32 lot, hurt, ver, solo, fold, todo; float col[4]; }; // (a lot of its, or of a hurt part's, or a loose piece; todo: baked later)
struct Loose { Coat c; Shp s; double M[16]; }; // (a piece of the page's own: a stand's, a flame's knots: its paint, its shape, where it was in the vehicle as it was given)
enum { MORE = 1, ASKS = 2 };

struct Show : Coats {
  Vehicle* V; Album* al; List<i32> takes; i32 sent, nRow, across, high, made, lit, drew, born, tris; double* key; List<Loose> X; List<Thing> T; List<i32> ask;

  // a piece drawn by itself, by number: the vehicle's own (V->O), then the page's
  const Coat& coatOf(int k) const { return k < V->O.n ? coat(V->N.p[V->O.p[k].node].paint) : X.p[k - V->O.n].c; }
  const Shp& shapeOf(int k) const { return k < V->O.n ? V->S.p[V->N.p[V->O.p[k].node].shape] : X.p[k - V->O.n].s; }
  const double* placeOf(int k) const { return k < V->O.n ? V->N.p[V->O.p[k].node].W : X.p[k - V->O.n].M; }
  bool lone(int k) const { if (k < V->O.n && (V->O.p[k].what == SOLO_HUD || V->N.p[V->O.p[k].node].shape < 0)) return false; const Shp& s = shapeOf(k); return s.nv && (!s.ix || s.ni); } // (one with nothing in it isn't drawn; a head-up display is, elsewhere)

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
  const double* rootAt; // (the vehicle's place in the world)
  // one, made: on the lean programs what they can, the rest or all of it on the whole one. later: the builder's, all of it on the whole one for now
  void make(Thing& t, const Coat& c, const Lot* g, const Run* E, const Shp* s, int n, bool later) {
    const bool solo = !g; t.at = solo ? one : table; t.alone = solo; t.todo = t.kind && later;
    Coats::made(t, c, wholeOf(c, solo && !room, t.fold), g && !room && t.hurt < 0 ? FAR_ERR : 0, !later, [&] { return job(c, t, g, E, s, n); });
  }


  // ---- a frame (begun by the page, penBegin: the frame's numbers are in the arena)
  // picture p, worn as the album has it: false: it hasn't
  bool wears(int p) { const Album::Held* e = al->worn(p); if (!e) return false; takes.add() = p; const Lies l = liesOf(p); picture(p, e->id, l.how, l.flip, PIX.p[p].neutral, l.m); return true; }
  bool hasPic(int p) { if (!p || pictAt(p).got || wears(p)) return true; for (int i = 0; i < ask.n; i++) if (ask.p[i] == p) return false; ask.add() = p; return false; }
  bool hasPics(const Coat& c) { bool ok = true; for (int k = 0; k < M_NORMAL; k++) ok &= hasPic(c.map[k]); return ok; }
  void start() {
    blanks(); takes.n = 0; if (S.n) { S.data = texture(6, S.n, game::RGBA32F); texels(S.data, 6, S.n, S.lay, (u32)S.n * 96); }
    nRow = V->W.n; const int n = nRow * 2; across = n < PER_ROW ? (n ? n : 1) : PER_ROW; high = (n + PER_ROW - 1) / PER_ROW; if (high < 1) high = 1; table = texture(across * 4, high, game::RGBA32F); lit = drew = wantFar = heatSent = 0; made = 1;
  }
  // everything it should be drawn with, there: made, as much as one call should -> whether that was all (or it asks for pictures first)
  bool built(const Seen& f) {
    ask.n = 0; if (!lit) { hasPic(S.pic); for (int k = 0; k < V->G.n; k++) hasPics(coat(V->G.p[k].paint)); for (int k = 0; k < V->O.n + X.n; k++) if (lone(k)) hasPics(coatOf(k)); for (int h = 0; h < V->H.n; h++) for (int k = 0; k < V->H.p[h].G.n; k++) hasPics(coat(V->H.p[h].G.p[k].paint)); if (ask.n) return true;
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
  int frame(Seen& from) {
    const Seen f = from; rootAt = f.root; if (born != PEN.age) { born = PEN.age; W.n = I.n = T.n = P.n = 0; memset(&L.mesh, 0, 12); start(); }
    const double* a = f.air; const bool blaze = a && a[9] > 150; float h[12]; if (a) for (int k = 0; k < 3; k++) { h[k] = (float)a[k]; h[4 + k] = (float)a[3 + k]; h[8 + k] = (float)a[6 + k]; } if (a) { h[3] = (float)f.len; h[7] = (float)a[9]; h[11] = (float)a[10]; } const bool warm = a && (blaze || !heatSent); if (warm) heatSent = blaze ? 2 : 1; light(f.sun, f.night, f.flash, warm ? h : 0);
    const double dx = f.eye[0] - f.root[12], dy = f.eye[1] - f.root[13], dz = f.eye[2] - f.root[14], d = hyp3(dx, dy, dz); const bool far = !room && enough(FAR_ERR, d, f.pix, wantFar);
    if (far != (wantFar != 0)) { wantFar = far; for (int k = 0; k < T.n; k++) { Thing& t = T.p[k]; range1(t.whole); for (Bit& b : t.part) range1(b); range1(t.hot); } }
    const bool all = built(f); if (ask.n) { end(); return ASKS; } if (!drew || f.changed) if (f.table) { drew = 1; from.changed = 0; sent++; texels(table, across * 4, high, f.table, (u32)(across * high * 64)); }
    float M[16]; for (int k = 0; k < 16; k++) M[k] = (float)f.root[k];
    for (int k = 0; k < T.n; k++) { Thing& t = T.p[k]; bool on = f.on != 0; const float* at = M; float S16[16]; if (t.solo >= 0) { const double* q = soloAt(t, f); if (!q) continue; on = on && q[16] != 0; double w[16]; if (q[16] == 2) memcpy(w, q, 128); else painting::onto(f.root, q, w); for (int e = 0; e < 16; e++) S16[e] = (float)w[e]; at = S16; if (on) livePiece(t, f); }
      each(t, [&](Bit& b, bool glow) { const bool v = on && b.n > 0 && (!glow || blaze); show(b.d, v); if (v) place(b.d, at); });
      if (t.fold && t.mi) for (int e = 0; e < f.nFold; e++) if ((int)f.fold[e * 5] == t.fold - 1) { const double* q = f.fold + e * 5; put(t.mi, low::clipP, (float)q[1], (float)q[2], (float)q[3], (float)q[4]); } }
    if (L.n) { float u[5]; for (int k = 0; k < 5; k++) u[k] = (float)f.lampU[k]; lamps(f.on != 0 && f.lamps, f.lampOn, u, M); } end(); return all ? 0 : MORE;
  }
  // a loose piece's changes: its colour, how clear it is, a panel's needles moved
  void livePiece(Thing& t, const Seen& f) {
    if (t.todo) return; const Shp& s = shapeOf(t.solo); const Coat& c = coatOf(t.solo); float was[4]; memcpy(was, t.col, 16); colour(t, f); const bool hue = game::differ(was, t.col, 3), clear = was[3] != t.col[3];
    if (t.lmesh && (hue || t.ver != s.ver || (clear && t.kind != mat::vehicle_lean_unlit))) { gone(t); t.ver = s.ver; Coat d = c; for (int e = 0; e < 3; e++) d.c[e] = t.col[e]; d.opacity = t.col[3]; make(t, d, 0, 0, &s, 1, false); return; } // (baked: again)
    if (clear) for (u32 m : t.lmi) if (m) coated(m, c, t.kind, t.col[3]); if ((hue || clear) && t.mi) put4(t.mi, low::diffuse, t.col); if (t.ver != s.ver) { t.ver = s.ver; if (t.mesh) again(t.mesh, 0, s.a[S_POS], (u32)s.nv * 12); }
  }
  void end_() { for (int k = 0; k < X.n; k++) { for (const void* a : X.p[k].s.a) hfree((void*)a); hfree((void*)X.p[k].s.ix); } X.end(); T.end(); ask.end(); hfree(key); if (al->live()) for (int k = 0; k < takes.n; k++) al->leave(takes.p[k]); takes.end(); noCoats(); hfree(this); }
};
}
// ---- what the page calls. al: its layer's pictures; room: 0 a flight's, 1 the builder's (its lean paint a few lots a frame), 2 a picture's (all at once); hot: it can glow; fine: its cabins have their finish
EX(showNew) build::Show* showNew(build::Vehicle* V, build::Album* al, int room, int hot, int fine) { using namespace build; Show* s = (Show*)halloc(sizeof(Show)); memset((void*)s, 0, sizeof(Show)); s->V = V; s->al = al; s->room = room; s->hot = hot; s->fine = fine; s->cuts = 2; return s; }
// a spot light's numbers (12), laid into the paint
EX(showKey) void showKey(build::Show* s, const double* k) { if (!s->key) s->key = (double*)halloc(96); memcpy(s->key, k, 96); }
// its scheme: its layers' numbers (24 floats each), its art: a picture's number
EX(showScheme) void showScheme(build::Show* s, int art, int n, const float* lay) { build::Livery& S = s->S; hfree(S.lay); S = {0, 0, 0, art ? build::liesOf(art).flip : 0, n, (float*)halloc(n * 96 + 16), art}; memcpy(S.lay, lay, n * 96); }
// lamps: n of them: where (3), colour and on (4), what each does (8)
// a piece of the page's own (before the first frame): its paint (src/paints.js record), its lists (S_*, floats but for the light's), its corners, where it is in the vehicle -> which of the frame's pieces it is
EX(showLoose) int showLoose(build::Show* s, const double* d, const i32* w, int nv, int ni, int wide, const uptr* lists, const void* ix, const double* M) {
  using namespace build; Loose& x = s->X.add(); memcpy(&x.c, d, 24 * 8); memcpy(&x.c.type, w, 20 * 4); x.s.nv = nv; x.s.ni = ni; x.s.w = wide; memcpy(x.M, M, 128); static const int Z[S_LISTS] = {12, 12, 8, 8, 12, 8, 4, 8};
  const auto keep = [](const void* p, int n) { void* q = halloc(n); memcpy(q, p, n); return q; }; for (int k = 0; k < S_LISTS; k++) if (lists[k]) x.s.a[k] = keep((const void*)lists[k], nv * Z[k]); if (ix) x.s.ix = keep(ix, ni * wide); return s->V->O.n + s->X.n - 1;
}
EX(showLamps) void showLamps(build::Show* s, int n, const float* pos, const float* col, const float* lam) { s->strung(n, pos, col, lam); }
// (after penBegin) picture k, on its way: a dark one till then; in: what wears it wears it
EX(showLate) void showLate(build::Show* s, int k) { s->picture(k, s->al->dark(), game::NEAREST, 0, PIX.p[k].neutral, build::liesOf(0).m); }
EX(showCame) int showCame(build::Show* s, int k) { return s->wears(k); }
// a frame (after penBegin) -> MORE: again at once, there's more to make (what's written sent on first); ASKS: it needs pictures its album hasn't: showAsks, their numbers after how many
EX(showFrame) int showFrame(build::Show* s, build::Seen* f) { return s->frame(*f); }
EX(showAsks) const i32* showAsks(const build::Show* s) { i32* o = anew<i32>(s->ask.n + 1); o[0] = s->ask.n; memcpy(o + 1, s->ask.p, s->ask.n * 4); return o; }
EX(showSize) int showSize(int what) { return what ? (int)build::SOLO_N : (int)sizeof(build::Seen); }
// how much there is: its triangles, on the lean programs, not on them, vertices, things, left to bake, rows
EX(showCounts) const i32* showCounts(const build::Show* s) { i32* o = azero<i32>(8); o[0] = s->tris; o[1] = s->leanTris; o[2] = s->fallTris; o[3] = s->verts; o[4] = s->T.n; for (int k = 0; k < s->T.n; k++) o[5] += s->T.p[k].todo != 0; o[6] = s->nRow; o[7] = s->sent; return o; }
EX(showFine) void showFine(build::Show* s, int fine) { s->fine = fine; } // (the app's, which makes a vehicle before it knows the quality it is shown at)
EX(showFree) void showFree(build::Show* s) { s->end_(); }
// every material a vehicle can be drawn with (the warm-up): how many, then their numbers
EX(showMats) const i32* showMats(build::Vehicle* V, int hot, int fine, int layers) {
  using namespace build; Show* s = (Show*)azero<u8>(sizeof(Show)); s->V = V; s->hot = hot; s->fine = fine; s->S.n = layers; u8* in = azero<u8>(mat::COUNT); s->P.p = azero<Pict>(PIX.n + 1); s->P.n = PIX.n; for (int k = 0; k < PIX.n; k++) s->P.p[k].plain = PIX.p[k].neutral;
  for (int k = 0; k < V->G.n; k++) { const Lot& g = V->G.p[k]; const Coat& c = coat(g.paint); in[s->wholeOf(c, false, g.fold)] = 1; in[s->wholeOf(c, true, false)] = 1; const int q = s->leanLot(c, g.fold); if (!q) continue; in[q] = 1; if (Show::liveried(c)) for (int e = 1; e < 4; e++) in[Show::edged(q, e)] = 1; if (s->glows(c)) in[mat::vehicle_lean_heat] = 1; }
  for (int k = 0; k < V->O.n; k++) { if (!s->lone(k)) continue; const Coat& c = s->coatOf(k); in[s->wholeOf(c, true, false)] = 1; if (const int q = s->leanSolo(c)) in[q] = 1; } in[mat::vehicle_low_a] = in[mat::vehicle_lamp_low] = 1;
  i32* o = anew<i32>(mat::COUNT + 1); int n = 0; for (int k = 1; k < mat::COUNT; k++) if (in[k]) o[++n] = k; o[0] = n; return o;
}
