// What a finished vehicle is drawn from: all of its meshes gathered into as few lists of vertices as their paints allow (src/acBatch.js and planeDetail.js mergeStatic did
// this in two goes). A Lot is one list: everything that can be drawn at once, whatever part it's of. A Row is a node that moves on its own, and all on it that doesn't: one
// line of the renderer's table of places (kern/craft.h writes them). A Run is what a Lot has of one Row in one paint.
//  - two paints alike but for their colour (roughness, metal, which relief, which of a scheme's layers) are one, with those a vertex's own
//  - a paint whose picture is a few flat texels is no picture at all: each vertex has its texel's colour
//  - an opaque shell seen from both sides is its shape twice, back to back, so that it goes with what's seen from one
//  - where some of it is lit by a cabin's windows, the rest is too, by the whole sky: the same program
//  - what's drawn by itself, for the page changes it every frame (flames, discs, bulbs, a live panel), is a Solo
#pragma once
namespace build {
enum : i32 { PER_NOTHING, PER_COLOUR, PER_METAL, PER_RELIEF, PER_MASK };
enum : i32 { SOLO_FLAME = 1, SOLO_CORE, SOLO_BULB, SOLO_DISC, SOLO_LIVE, SOLO_HUD, SOLO_ORDER };
static bool alone(const Coat& c) { return c.whose == OWNLOOK; }
static i32 perOf(const Coat& c) { if (c.did & DID_LIVERY) return PER_MASK; if (alone(c) || c.is(P_TINTED)) return PER_NOTHING; if (c.whose == RELIEF) return PER_RELIEF; return c.type != BASIC && !c.map[M_ROUGH] && !c.map[M_METAL] ? PER_METAL : PER_COLOUR; }
static bool litBy(const Coat& c) { return c.type != BASIC && !c.is(P_CLEAR); } // (by a cabin's windows)
static bool pictured(const Coat& c) { for (int i = 0; i < MAPS; i++) if (c.map[i]) return true; return false; }
// what of a paint all in its lot share
static Coat shared(Coat c, i32 per) { c.base = 0; if (per && per != PER_MASK) for (int i = 0; i < 3; i++) c.c[i] = 1; if (per == PER_METAL || per == PER_RELIEF) c.rough = c.metal = 1; if (per == PER_RELIEF) c.relief = 0; if (per == PER_MASK) c.mask = 0; return c; }
static void lotsGone(List<Lot>& G) { for (int i = 0; i < G.n; i++) { Lot& g = G.p[i]; for (int k = 0; k < A_LISTS; k++) if (g.a[k]) hfree(g.a[k]); if (g.ix) hfree(g.ix); } G.n = 0; }
static void undrawn(Vehicle& V) { lotsGone(V.G); V.W.n = V.E.n = V.O.n = 0; }
static void hurtEnd(Vehicle& V) { for (int i = 0; i < V.H.n; i++) { Hurt& h = V.H.p[i]; lotsGone(h.G); h.G.end(); h.E.end(); h.was.end(); } V.H.end(); }
static const double* LINEAR = 0; // (an sRGB byte's light, as the renderer decodes it)
struct Item { i32 node, row, lot, paint, two, nv, rank; painting::Dyed* dye; };
// what moves on its own (kern/craft.h's drives and links) and what the page draws by itself
static void marked(const Vehicle& V, u8* moves, u8* solo) {
  static const i32 M[] = {T_SPINNER, T_FAN, T_STRUT, T_SPIKE, T_WHEELS_FIXED, T_WHEELS}; const int n = V.N.n; const auto kids = [&](int k) { for (int i = k + 1; i < n; i++) if (V.N.p[i].up == k) moves[i] = 1; };
  for (int i = 0; i < n; i++) { const Nod& a = V.N.p[i]; if (a.up < 0) moves[i] = 1; if (a.order) solo[i] = SOLO_ORDER; if (a.paint == HUD) solo[i] = SOLO_HUD; if (!a.nsays) continue; for (i32 t : M) { const int k = nodeTold(V, i, t); if (k < 0) continue; moves[k] = 1; if (t == T_SPINNER || t == T_WHEELS) kids(k); }
    if (Told t = told(V, i, T_RIGID)) for (int c = t.i(); c > 0; c--) { const int k = nodeOf(V, i, t.n()); if (k >= 0) moves[k] = 1; }
    int k = nodeTold(V, i, T_FLAME); if (k >= 0) solo[k] = SOLO_FLAME; k = nodeTold(V, i, T_FLAME_CORE); if (k >= 0) solo[k] = SOLO_CORE; k = nodeTold(V, i, T_BULB); if (k >= 0) solo[k] = SOLO_BULB; k = nodeTold(V, i, T_DISC); if (k >= 0) solo[k] = SOLO_DISC; }
  for (int k = 0; k < V.P.n; k++) if (partTop(V, k) >= 0) hinged(V, partTop(V, k), [&](int i, int) { if (i >= 0) moves[i] = 1; });
  for (int i = 0; i < V.D.n; i++) { const DoorR& d = V.D.p[i]; moves[d.node[0]] = moves[d.node[1]] = 1; if (d.well >= 0) moves[d.well] = 1; } for (int i = 0; i < V.L.n; i++) for (int c = 0; c < 3; c++) if (V.L.p[i].node[c] >= 0) solo[V.L.p[i].node[c]] = c == 2 ? SOLO_HUD : SOLO_LIVE;
  for (int i = 0; i < n; i++) { const Nod& a = V.N.p[i]; if (a.yes & Y_IS_DISC) solo[i] = SOLO_DISC; if (a.up >= 0 && !solo[i]) solo[i] = solo[a.up]; }
}
// a few texels' paint as its vertices' own colours; 0: a triangle of it is on two
static painting::Dyed* dyed(const Coat& c, const Shp& s) {
  using painting::Texels; Texels T[3]; memset(T, 0, sizeof T); static const i32 K[3] = {M_MAP, M_ROUGH, M_METAL}; int uv = 0; for (int k = 0; k < 3; k++) { const Pic& p = PX.p[c.map[K[k]]]; if (!c.map[K[k]]) continue; if (!p.px) return 0; T[k] = {p.px, p.w, p.h, p.flip, p.srgb}; uv = p.channel; }
  const painting::Attr A = {s.a[uv ? S_UV1 : S_UV], 2, 0, 0}; if (!A.p) return 0; const double m[5] = {c.c[0], c.c[1], c.c[2], c.rough, c.metal}; return painting::palette(&A, s.nv, s.ix, s.w, s.ix ? s.ni : s.nv, T, LINEAR, m);
}
static bool palettish(const Coat& c) { if (!c.is(P_PALETTE) || c.is(P_CLEAR) || c.alphaTest > 0) return false; for (int i = 0; i < MAPS; i++) if (c.map[i] && i != M_MAP && i != M_ROUGH && i != M_METAL) return false; Coat d = c; d.map[M_MAP] = d.map[M_ROUGH] = d.map[M_METAL] = 0; return perOf(d) == PER_METAL; }
static void placing(const double* back, const double* W, bool flip, double* o) { painting::onto(back, W, o); if (flip) for (int c = 0; c < 16; c += 4) o[c] = -o[c]; }
static double turnedOver(const double* W) { double n[9]; return painting::normals(W, n); }
// fewer triangles where nobody could tell: its surface moved by no more than `err` metres (src/aircraft.js LEAN_ERR). Corners from..., n of them, over points v0... nv; -> how many are left, in place
static int thinnedOut(u32* ix, int n, const float* P, const float* N, int v0, int nv, double err) { if (nv < 64) return n; u32 *l = anew<u32>(n + 1), *o = anew<u32>(n + 1); for (int i = 0; i < n; i++) l[i] = ix[i] - v0; static const float w[3] = {0.02f, 0.02f, 0.02f}; const int m = thinning::thin(l, n, P + v0 * 3, nv, N + v0 * 3, 3, 0, 0, w, (float)err, 0, o); if (m < 0 || m >= n * 0.95) return n; for (int i = 0; i < m; i++) ix[i] = o[i] + v0; return m; }
static void lotMade(Vehicle& V, Lot& g, Item* const* L, int n, bool lit, double err) {
  using namespace painting; const Coat& c = coat(g.paint); int m = 0; Vec<Run> runs; Vec<i32> twice; Vec<i32> at; painting::Piece* P = azero<painting::Piece>(n * 2 + 1); Item** I = anew<Item*>(n * 2 + 1); double* B = anew<double>(n * 32 + 32);
  // (what each run has, back to back; its other side after it, the same again)
  for (int i = 0; i < n;) { int e = i; while (e < n && L[e]->row == L[i]->row && L[e]->paint == L[i]->paint) e++; const Row& r = V.W.p[L[i]->row]; double back[16] = {1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1}; if (r.node >= 0) undone(V.N.p[r.node].W, back); Run q; memset(&q, 0, sizeof q); q.row = L[i]->row; q.paint = L[i]->paint; q.vs = m; runs.push(q); const bool two = L[i]->two; twice.push(two);
    for (int side = 0; side <= two; side++) for (int k = i; k < e; k++) { const Nod& a = V.N.p[L[k]->node]; const Shp& s = V.S.p[a.shape]; painting::Piece& p = P[m]; I[m] = L[k]; double *M = B + (k * 2) * 16, *N = B + (k * 2 + 1) * 16; if (!side) placing(back, a.W, r.flip, M); const bool turn = normals(M, N) < 0; p.ix = s.ix; p.w = s.w; p.ni = s.ix ? s.ni : s.nv; p.nv = s.nv; p.M = M; p.N = N; p.how = turn != (side != 0) ? TURN : 0; at.push(side); m++; }
    i = e; }
  const Gathered* G = gather(P, m); g.nv = G->nv; int ni = G->ni; Strand *S = azero<Strand>(m + 1), *points = 0;
  const auto put = [&](int list, int kind, int w, int type, int norm, auto fill) { S = azero<Strand>(m + 1); for (int i = 0; i < m; i++) fill(S[i], *I[i], V.S.p[V.N.p[I[i]->node].shape]); if (list == A_POINT) points = S; g.a[list] = strand(P, m, S, points, g.nv, w, kind, type, norm); };
  put(A_POINT, 1, 3, 0, 0, [](Strand& t, const Item&, const Shp& s) { t.a = {s.a[S_POS], 3, 0, 0}; }); put(A_NORMAL, 2, 3, 0, 0, [](Strand& t, const Item&, const Shp& s) { t.a = {s.a[S_NOR], 3, 0, 0}; });
  { float* N = (float*)g.a[A_NORMAL]; for (int i = 0; i < m; i++) if (at[i]) for (int k = P[i].vs * 3; k < (P[i].vs + P[i].nv) * 3; k++) N[k] = -N[k]; }
  if (pictured(c) || c.whose != PLAINLOOK || g.per == PER_MASK) { put(A_UV, 0, 2, 0, 0, [](Strand& t, const Item&, const Shp& s) { t.a = {s.a[S_UV], 2, 0, 0}; }); put(A_UV1, 0, 2, 0, 0, [](Strand& t, const Item&, const Shp& s) { t.a = {s.a[S_UV1], 2, 0, 0}; }); }
  if (g.per && g.per != PER_MASK) put(A_COLOUR, 0, 3, 0, 0, [](Strand& t, const Item& q, const Shp&) { if (q.dye) t.a = {q.dye->col, 3, 0, 0}; else for (int k = 0; k < 3; k++) t.c[k] = (float)coat(q.paint).c[k]; }); else if (c.is(P_TINTED)) put(A_COLOUR, 0, 3, 0, 0, [](Strand& t, const Item&, const Shp& s) { t.a = {s.a[S_COL], 3, 0, 0}; for (int k = 0; k < 3; k++) t.c[k] = 1; });
  if (g.per == PER_METAL || g.per == PER_RELIEF) put(A_METAL, 0, 2, 0, 0, [](Strand& t, const Item& q, const Shp&) { if (q.dye) t.a = {q.dye->rm, 2, 0, 0}; t.c[0] = (float)coat(q.paint).rough; t.c[1] = (float)coat(q.paint).metal; });
  if (g.per == PER_RELIEF) put(A_RELIEF, 0, 1, 0, 0, [](Strand& t, const Item& q, const Shp&) { t.c[0] = (float)coat(q.paint).relief; }); if (g.per == PER_MASK) put(A_MASK, 0, 1, 0, 0, [](Strand& t, const Item& q, const Shp&) { t.c[0] = (float)coat(q.paint).mask; });
  if (lit) { put(A_LIGHT, 0, 4, 3, 1, [](Strand& t, const Item&, const Shp& s) { t.a = {s.a[S_LIGHT], 4, 3, 1}; t.c[0] = t.c[2] = 1; }); put(A_SUN, 0, 4, 2, 1, [](Strand& t, const Item&, const Shp& s) { t.a = {s.a[S_SUN], 4, 2, 1}; t.c[0] = 1; });
    { u16* K = (u16*)g.a[A_LIGHT]; for (int i = 0; i < m; i++) if (at[i] && S[i].a.p) for (int k = P[i].vs * 4; k < (P[i].vs + P[i].nv) * 4; k += 4) { const u16 a = K[k], b = K[k + 1]; K[k] = K[k + 2]; K[k + 1] = K[k + 3]; K[k + 2] = a; K[k + 3] = b; } } // (a shell's other side: what reaches that)
    i8* D = (i8*)g.a[A_SUN]; for (int i = 0; i < m; i++) { if (!S[i].a.p) continue; const double* M = P[i].M; const V3 X = unit(V3{M[0], M[1], M[2]}), Y = unit(V3{M[4], M[5], M[6]}), Z = unit(V3{M[8], M[9], M[10]}); for (int k = P[i].vs * 4; k < (P[i].vs + P[i].nv) * 4; k += 4) { const V3 v = X * D[k + 1] + Y * D[k + 2] + Z * D[k + 3]; D[k + 1] = (i8)jround(clampd(v.x, -127, 127)); D[k + 2] = (i8)jround(clampd(v.y, -127, 127)); D[k + 3] = (i8)jround(clampd(v.z, -127, 127)); } } // (which way the sun gets in: turned as its mesh is)
    bool lamps = false; for (int i = 0; i < m && !lamps; i++) lamps = V.S.p[V.N.p[I[i]->node].shape].a[S_LAMP]; if (lamps) { put(A_LAMP, 0, 2, 3, 1, [](Strand& t, const Item&, const Shp& s) { t.a = {s.a[S_LAMP], 2, 3, 1}; }); C.p[g.paint].did |= DID_LAMP; } }
  // each run's corners, thinned out, and only the points they use kept
  const bool big = g.nv > 65535; u32* X = anew<u32>(ni + 1); for (int i = 0; i < ni; i++) X[i] = big ? ((u32*)G->ix)[i] : ((u16*)G->ix)[i]; hfree(G->ix); u32* to = azero<u32>(g.nv + 1); int out = 0, first = V.E.n;
  for (int r = 0; r < runs.n; r++) { Run q = runs[r]; const bool two = twice[r]; const int p0 = q.vs, p1 = r + 1 < runs.n ? runs[r + 1].vs : m, v0 = P[p0].vs, v1 = p1 < m ? P[p1].vs : g.nv, i0 = P[p0].is, i1 = p1 < m ? P[p1].is : ni, sides = two ? 2 : 1, nv = (v1 - v0) / sides; int k = (i1 - i0) / sides; const int at = V.W.p[q.row].node, whose = at < 0 ? -1 : V.N.p[at].part; const Def* d = whose >= 0 ? defOf(V.P.p[whose].word) : 0;
    const bool may = err > 0 && (at < 0 || (d && (d->kind() == C_ENGINE || d->kind() == C_GEAR || d->kind() == C_EXTRA || d->kind() == C_FUSELAGE || d->kind() == C_WING || d->kind() == C_TAIL))); if (may) k = thinnedOut(X + i0, k, (const float*)g.a[A_POINT], (const float*)g.a[A_NORMAL], v0, nv, at < 0 ? err : err / fit::sizeOf(frameOf(V.N.p[at].W)));
    q.is = out; q.ic = k * sides; if (X + out != X + i0) memmove(X + out, X + i0, k * 4); if (two) for (int c = 0; c + 2 < k; c += 3) { u32 *o = X + out + k + c, *a = X + out + c; const u32 x = a[0] + nv, y = a[2] + nv, z = a[1] + nv; o[0] = x; o[1] = y; o[2] = z; } out += q.ic; q.vs = v0; q.vc = v1 - v0; q.part = whose; V.E.add() = q; }
  for (int i = 0; i < out; i++) to[X[i]] = 1; int kept = 0; for (int i = first; i < V.E.n; i++) { Run& q = V.E.p[i]; const int from = kept; for (int v = q.vs; v < q.vs + q.vc; v++) if (to[v]) to[v] = ++kept; q.vs = from; q.vc = kept - from; }
  static const i32 WIDE[A_LISTS] = {12, 12, 8, 8, 12, 8, 4, 4, 8, 4, 4}; for (int k = 0; k < A_LISTS; k++) { if (!g.a[k] || kept == g.nv) continue; const int w = WIDE[k]; u8 *a = (u8*)g.a[k], *b = (u8*)halloc(kept * w + 16); for (int v = 0; v < g.nv; v++) if (to[v]) for (int c = 0; c < w; c += 4) *(u32*)(b + (to[v] - 1) * w + c) = *(u32*)(a + v * w + c); hfree(a); g.a[k] = b; }
  g.nv = kept; g.ni = out; g.w = kept > 65535 ? 4 : 2; g.ix = halloc(out * g.w + 16); for (int i = 0; i < out; i++) { const u32 v = to[X[i]] - 1; if (g.w == 4) ((u32*)g.ix)[i] = v; else ((u16*)g.ix)[i] = (u16)v; } g.first = first; g.n = V.E.n - first;
}
// err: how far its outside may be moved to save triangles, 0 not at all; fittings: small ones as plain colours, for fewer lots
// only: one part of it, again (its rows as they are), into the lists there; -1: all; lump: one that's scenery, all of it a single row (2: what spins on a prop a row of its own)
static void drawn(Vehicle& V, double err, bool fittings, int only = -1, bool burnt = false, int lump = 0) {
  if (only < 0) undrawn(V); const int n = V.N.n; i32 *own = anew<i32>(n + 1), *fold = azero<i32>(n + 1); u8 *moves = azero<u8>(n + 1), *solo = azero<u8>(n + 1), *gone = azero<u8>(n + 1); marked(V, moves, solo); bool lit = false; u8* spins = azero<u8>(n + 1); if (lump) for (int i = 0; i < n; i++) { if (solo[i] == SOLO_LIVE || solo[i] == SOLO_ORDER) solo[i] = 0; const int k = V.N.p[i].nsays ? nodeTold(V, i, T_SPINNER) : -1; if (k >= 0) spins[k] = 1; }
  for (int k = 0; k < V.P.n; k++) if (partTop(V, k) >= 0 && defOf(V.P.p[k].word)->retract) { const int s = nodeTold(V, partTop(V, k), T_STRUT); if (s >= 0) fold[s] = k + 1; } // (a leg that folds into the body: cut off at the skin as it goes, a plane of its own)
  for (int i = 0; i < n; i++) { const Nod& a = V.N.p[i]; gone[i] = (a.how & (OFF | LOOSE)) || !(a.how & SEEN) || (a.up >= 0 && gone[a.up]); own[i] = moves[i] || a.up < 0 ? i : own[a.up]; if (lump) own[i] = lump == 2 && spins[i] ? i : a.up < 0 ? -1 : own[a.up]; if (a.up >= 0 && !fold[i]) fold[i] = fold[a.up]; if (!gone[i] && mesh(a) && V.S.p[a.shape].a[S_LIGHT]) lit = true; }
  Vec<Item> I; i32* rowOf = anew<i32>(n * 2 + 4) + 2; memset(rowOf - 2, 0xff, (n * 2 + 4) * 4); if (only >= 0) for (int r = 0; r < V.W.n; r++) rowOf[V.W.p[r].node * 2 + (V.W.p[r].near != 0)] = r; const int n0 = C.n; i32* soot = azero<i32>(n0 + FITS.n + 1); Vec<Coat> K; i32* flat = anew<i32>(C.n + 1); memset(flat, 0xff, C.n * 4); const int nc = C.n * (burnt ? 3 : 1) + FITS.n + n * 2 + MIX; i32* lotOf = anew<i32>(nc * 2 + 2); memset(lotOf, 0xff, (nc * 2 + 2) * 4);
  for (int i = 0; i < n; i++) { const Nod& a = V.N.p[i]; if (!mesh(a) || (a.how & (OFF | LOOSE)) || (only >= 0 && (a.part != only || solo[i]))) continue;
    if (solo[i]) { bool off = false; for (int x = i; x >= 0 && !off; x = V.N.p[x].up) off = V.N.p[x].how & (OFF | LOOSE); if (!off) { Solo& s = V.O.add(); s.node = i; s.what = solo[i]; s.part = a.part; s.live = -1; for (int l = 0; l < V.L.n; l++) for (int c = 0; c < 3; c++) if (V.L.p[l].node[c] == i) s.live = l; } continue; }
    const Shp& s = V.S.p[a.shape]; if (gone[i] || !(s.ix ? s.ni : s.nv)) continue; int paint = a.paint; if (fittings && coat(paint).is(P_FITTING)) { if (flat[paint] < 0) { const Fitting& f = *fittingOf(paint); Coat o = plain(); memcpy(o.c, f.v, 24); o.rough = f.v[3]; o.metal = f.v[4]; o.base = paint; const int k = paintFrom(paint); C.p[k] = o; flat[paint] = paintSettled(k); } paint = flat[paint]; } if (burnt && !coat(paint).is(P_CLEAR)) { const int was = paint; if (was >= n0 || !soot[was]) { Coat o = coat(was); for (double& v : o.c) v *= 0.45; if (o.type != BASIC) o.rough = 0.8; if (o.cc > 0) o.cc = 1e-4; const int k = paintFrom(was); C.p[k] = o; const int q = paintSettled(k); if (was < n0) soot[was] = q + 1; paint = q; } else paint = soot[was] - 1; } const Coat c = coat(paint); Item q; q.node = i; q.paint = paint; q.nv = s.nv; q.dye = palettish(c) ? dyed(c, s) : 0; q.two = c.side == BOTH && !c.is(P_CLEAR) && !c.is(P_ONEPASS) && !c.map[M_NORMAL] && !c.map[M_BUMP] && c.type != BASIC;
    const int near = !lump && (a.yes & Y_NEAR); i32& r = rowOf[own[i] * 2 + near]; if (r < 0) { if (only >= 0) continue; r = V.W.n; Row& w = V.W.add(); w.node = own[i]; w.near = near; w.flip = own[i] >= 0 && turnedOver(V.N.p[own[i]].W) < 0; w.part = own[i] < 0 ? -1 : V.N.p[own[i]].part; } q.row = r;
    i32& known = lotOf[paint * 2 + (q.dye != 0)]; if (known >= 0 && !fold[i]) { q.lot = known; I.push(q); continue; }
    Coat k = c; if (q.dye) k.map[M_MAP] = k.map[M_ROUGH] = k.map[M_METAL] = 0, k.f &= ~P_PALETTE; if (q.two) k.side = FRONT; if (lit && litBy(c)) k.did |= DID_CABIN; const i32 per = perOf(k); k = shared(k, per); int l = 0; for (; l < V.G.n; l++) if (V.G.p[l].per == per && V.G.p[l].fold == fold[i] && sameCoat(K[l], k)) break;
    if (l == V.G.n) { Lot& g = V.G.add(); g.per = per; g.fold = fold[i]; g.paint = -1; K.push(k); } if (!fold[i]) known = l; q.lot = l; I.push(q); }
  // each lot's own, a row's together and a paint's in that
  // (paints in the order this vehicle first uses them, not by number: a number says when the session met the paint)
  const int ng = V.G.n; int np = 0; for (int i = 0; i < I.n; i++) if (I[i].paint >= np) np = I[i].paint + 1; i32* seen = anew<i32>(np + 1); memset(seen, 0xff, np * 4); i32* c = azero<i32>(ng + 1); for (int i = 0; i < I.n; i++) c[I[i].lot]++; Item** L = anew<Item*>(I.n + 1);
  for (int g = 0; g < ng; g++) { int m = 0; bool one = true, some = false; for (int i = 0; i < I.n; i++) if (I[i].lot == g) { L[m++] = &I[i]; if (I[i].paint != L[0]->paint) one = false; if (I[i].dye) some = true; } for (int i = 0; i < m; i++) if (seen[L[i]->paint] < 0) seen[L[i]->paint] = i; for (int i = 0; i < m; i++) L[i]->rank = seen[L[i]->paint]; for (int i = 0; i < m; i++) seen[L[i]->paint] = -1; msort(L, m, [](const Item* a, const Item* b) { return a->row != b->row ? a->row < b->row : a->rank < b->rank; });
    Coat k = K[g]; Lot& o = V.G.p[g]; const i32 did[5] = {0, DID_COLOUR, DID_COLOUR | DID_PBR, DID_COLOUR | DID_PBR | DID_RELIEF, DID_MASK}; if (one && !some) { const Coat& a = coat(L[0]->paint); memcpy(k.c, a.c, 24); k.rough = a.rough; k.metal = a.metal; k.relief = a.relief; k.mask = a.mask; o.per = PER_NOTHING; } else { k.did |= did[o.per]; if (o.per && o.per != PER_MASK) k.f |= P_TINTED; }
    k.base = coat(L[0]->paint).base; const int p = paintFrom(L[0]->paint); C.p[p] = k; C.p[p].told = 1; o.paint = paintSettled(p); lotMade(V, o, L, m, lit && litBy(k), err); for (int i = 0; i < m; i++) if (L[i]->dye) { hfree(L[i]->dye->col); hfree(L[i]->dye->rm); } }
}
}
EX(linearGiven) void linearGiven(const double* d) { build::LINEAR = (const double*)build::kept(d, 256 * 8); }
EX(vehicleDrawn) void vehicleDrawn(build::Vehicle* V, double err, int fittings, int lump) { build::drawn(*V, err, fittings, -1, false, lump); }
namespace build {
static Hurt& hurtOf(Vehicle& V, int part) { for (int i = 0; i < V.H.n; i++) if (V.H.p[i].part == part) return V.H.p[i]; Hurt& h = V.H.add(); memset(&h, 0, sizeof h); h.part = part; return h; }
}
// a knock on a part: w: where, which way (the vehicle's own space); its shapes that it reaches are its own from then on (never what's drawn by itself, nor its people). -> how many of them
EX(vehicleDent) int vehicleDent(build::Vehicle* V, int part, const double* w, double amount, u32 seed) {
  using namespace build; const int n = V->N.n; u8 *moves = azero<u8>(n + 1), *solo = azero<u8>(n + 1); marked(*V, moves, solo); int c = 0;
  for (int i = 0; i < n; i++) { Nod& a = V->N.p[i]; if (a.part != part || solo[i] || !mesh(a) || (a.how & (OFF | LOOSE)) || a.shape < 0) continue; const Shp s = V->S.p[a.shape]; if (!s.a[S_POS] || !painting::dent((float*)s.a[S_POS], s.nv, a.W, w, amount, 0.4, 1, 1)) continue; Hurt& h = hurtOf(*V, part);
    bool own = false; for (int k = 0; k < h.was.n; k += 2) own |= h.was.p[k] == i; if (!own) { h.was.add() = i; h.was.add() = a.shape; Shp o = s; o.own = 0; for (int e = 0; e < 2; e++) if (const int k = e ? S_NOR : S_POS; s.a[k]) { void* q = halloc(s.nv * 12 + 16); memcpy(q, s.a[k], s.nv * 12); o.a[k] = q; o.own |= 1 << k; } a.shape = V->S.n; V->S.add() = o; }
    Shp& d = V->S.p[a.shape]; painting::dent((float*)d.a[S_POS], d.nv, a.W, w, amount, 0.4, seed + i * 7919, 0); d.ver++; c++; } return c; }
// a part's paint burnt
EX(vehicleScorch) void vehicleScorch(build::Vehicle* V, int part) { build::hurtOf(*V, part).scorched = 1; }
// what a hurt part is drawn from now -> its lists: G, how many, E (0: nothing)
struct HurtLists { build::Lot* G; build::Run* E; i32 n, runs; };
EX(vehicleHurt) const HurtLists* vehicleHurt(build::Vehicle* V, int part, int fittings) {
  using namespace build; HurtLists* o = azero<HurtLists>(1); Hurt& h = hurtOf(*V, part); lotsGone(h.G); h.E.n = 0; for (int k = 0; k < h.was.n; k += 2) { const Shp& s = V->S.p[V->N.p[h.was.p[k]].shape]; if (s.a[S_NOR]) painting::facing((const float*)s.a[S_POS], s.nv, s.ix, s.w, s.ix ? s.ni : s.nv, (float*)s.a[S_NOR]); }
  const auto G = V->G; const auto E = V->E; V->G = h.G; V->E = h.E; drawn(*V, 0, fittings, part, h.scorched); h.G = V->G; h.E = V->E; V->G = G; V->E = E; static i32 vers = 0; h.ver = ++vers; o->G = h.G.p; o->E = h.E.p; o->n = h.G.n; o->runs = h.E.n; return o; }
// a part as good as new
EX(vehicleMend) void vehicleMend(build::Vehicle* V, int part) { using namespace build; for (int i = 0; i < V->H.n; i++) { Hurt& h = V->H.p[i]; if (h.part != part) continue; for (int k = 0; k < h.was.n; k += 2) { Nod& a = V->N.p[h.was.p[k]]; Shp& s = V->S.p[a.shape]; for (int e = 0; e < 2; e++) if (const int c = e ? S_NOR : S_POS; s.own >> c & 1) hfree((void*)s.a[c]); memset(&s, 0, sizeof s); a.shape = h.was.p[k + 1]; } lotsGone(h.G); h.G.end(); h.E.end(); h.was.end(); V->H.p[i] = V->H.p[V->H.n - 1]; V->H.n--; return; } }
