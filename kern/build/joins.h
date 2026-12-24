// A vehicle's skins joined, from its tree (kern/join.h does the joining): bodies swell onto what they carry, canopies are seated, tubes faired end to end; and a
// body's own nose put away where another part covers its front. Cosmetic, all of it: the physics never sees it.
#pragma once
// one seam: P its two parts, L their meshes (role 0: the first's, 1: the second's), their points and normals changed where they are. -> which it reached
static const u8* seam(const fig::Part* P, const fig::Seam* S, fig::Mesh* L, int nm) { using namespace fig; Tube A, B; u8* hit = azero<u8>(nm + 1); if (!tubeOf(P[0], A) || !tubeOf(P[1], B)) return hit; Fair* F = (Fair*)aalloc(sizeof(Fair)); *F = Fair(*S, A, B); F->onto(0, L, nm, hit); F->onto(1, L, nm, hit); return hit; }
namespace build {
using fig::V3; using fig::at3; using fig::facing; typedef fig::Fr Frame;
static Frame frameOf(const double* W) { return {{W[0], W[1], W[2]}, {W[4], W[5], W[6]}, {W[8], W[9], W[10]}, {W[12], W[13], W[14]}}; }
// ---- what a node says of itself
struct Told { const double* p; explicit operator bool() const { return p; } double n() { return *p++; } int i() { return (int)*p++; } bool there() { return *p++ != 0; } const double* run(int n) { const double* q = p; p += n; return q; } V3 v() { const double* q = run(3); return {q[0], q[1], q[2]}; } };
static Told told(const Vehicle& V, int i, int tag) { const Nod& a = V.N.p[i]; for (int k = 0; k < a.nsays; k++) { const Says& s = F.R[a.says + k]; if (s.tag == tag) return {F.Q + s.at}; } return {0}; }
static int nodeOf(const Vehicle& V, int i, double w) { return w < 0 ? -1 : V.N.p[i].from + (int)w; }
static int nodeTold(const Vehicle& V, int i, int tag) { Told t = told(V, i, tag); return t ? nodeOf(V, i, t.n()) : -1; }
// a list of lists of numbers, end to end: how many numbers, -1 no list
static int flat(Told& t, const double*& p) { const int n = t.i(); if (n < 0) return -1; const double* q = t.p; int c = 0; for (int k = 0; k < n; k++) { const int m = t.i(); c += m; t.p += m; } double* o = anew<double>(c + 1); t.p = q; c = 0; for (int k = 0; k < n; k++) { const int m = t.i(); for (int j = 0; j < m; j++) o[c++] = t.n(); } p = o; return c; }
static const double* list(Told& t, int& n) { n = t.i(); return n < 0 ? 0 : t.run(n); }
struct BodyT { const double *prof, *rise; int np, nr, segs, skin; double sx, sy; };
static bool bodyTold(const Vehicle& V, int i, BodyT& b) { Told t = told(V, i, T_BODY); if (!t || !t.there()) return false; b.np = flat(t, b.prof); b.sx = t.n(); b.sy = t.n(); b.rise = list(t, b.nr); b.segs = t.i(); b.skin = nodeOf(V, i, t.n()); return true; }
struct TubeT { const double *prof, *rise, *secs; int np, nr, ns; double sx, sy, z0, z1; };
static bool tubeTold(const Vehicle& V, int i, TubeT& b) { Told t = told(V, i, T_TUBE); if (!t || !t.there()) return false; b.np = flat(t, b.prof); b.sx = t.n(); b.sy = t.n(); b.rise = list(t, b.nr); b.z0 = t.n(); b.z1 = t.n(); b.secs = list(t, b.ns); return true; }
static const double* riseIn(const double* r, int n) { double* o = azero<double>(fig::YN + 1); if (r) memcpy(o, r, lo(n, fig::YN + 1) * 8); return o; }
static bool mesh(const Nod& a) { return (a.kind == K_MESH || a.kind == K_PANEL) && a.shape >= 0; }
static bool clear(const Nod& a) { return a.paint == HUD || coat(a.paint).is(P_CLEAR); }
static bool adds(const Nod& a) { return a.paint != HUD && coat(a.paint).adds(); }
// f(node) for every node on `top`, itself first, that hasn't been taken off
template <class Fn> static void each(const Vehicle& V, int top, Fn f) { if (top < 0) return; const int n = V.N.n; u8* on = azero<u8>(n + 1); if (off(V, top)) return; on[top] = 1; f(top); for (int i = top + 1; i < n; i++) { const Nod& a = V.N.p[i]; if (a.up >= 0 && on[a.up] && !(a.how & OFF)) { on[i] = 1; f(i); } } }
static int partTop(const Vehicle& V, int k) { return V.P.p[k].first; }
// a new node on `up`: a mesh of this shape and paint
static int meshOn(Vehicle& V, int up, int shape, int paint, int how, int yes = 0) { const int part = V.N.p[up].part; Nod& a = V.N.add(); a.q[3] = a.s[0] = a.s[1] = a.s[2] = 1; a.up = up; a.part = part; a.kind = K_MESH; a.shape = shape; a.paint = paint; a.how = how | SEEN; a.yes = yes; a.from = V.P.p[part].first; memcpy(a.W, V.N.p[up].W, 128); return V.N.n - 1; }
static int groupOn(Vehicle& V, int up) { const int k = meshOn(V, up, -1, -1, 0); V.N.p[k].kind = K_GROUP; return k; }
// ---- shapes
enum { WITH_UV = 1 << S_UV, WITH_UVS = 1 << S_UV | 1 << S_UV1 };
static fig::Box boxOf(const Shp& s) { fig::Box b; const float* P = (const float*)s.a[S_POS]; for (int i = 0; i < s.nv; i++) grow(b, V3{P[i * 3], P[i * 3 + 1], P[i * 3 + 2]}); return b; }
static fig::Box boxIn(const fig::Box& b, const Frame& W) { fig::Box o; if (b.a.x > b.b.x) return o; for (int k = 0; k < 8; k++) grow(o, go(W, V3{k & 1 ? b.b.x : b.a.x, k & 2 ? b.b.y : b.a.y, k & 4 ? b.b.z : b.a.z})); return o; }
static void both(fig::Box& a, const fig::Box& b) { if (b.a.x <= b.b.x) { grow(a, b.a); grow(a, b.b); } }
// the box round all that's on a node, from its shapes' own boxes
static fig::Box boxOn(const Vehicle& V, int top) { fig::Box b; each(V, top, [&](int i) { const Nod& a = V.N.p[i]; if (mesh(a)) both(b, boxIn(boxOf(V.S.p[a.shape]), frameOf(a.W))); }); return b; }
static const u32* corners32(const Shp& s) { if (!s.ix) { u32* o = anew<u32>(s.nv + 1); for (int i = 0; i < s.nv; i++) o[i] = i; return o; } if (s.w == 4) return (const u32*)s.ix; u32* o = anew<u32>(s.ni + 1); for (int i = 0; i < s.ni; i++) o[i] = ((const u16*)s.ix)[i]; return o; }
static void* kept(const void* p, int bytes) { void* q = halloc(bytes + 16); memcpy(q, p, bytes); return q; }
static void corners(Shp& s, const u32* ix, int ni) { s.ni = ni; s.w = s.nv > 65535 ? 4 : 2; s.own |= 1 << S_LISTS; s.ix = s.w == 4 ? kept(ix, ni * 4) : (void*)narrow(ix, ni); }
// a shape like k, all its lists that one's still (it, and what's shared: whoever changes one gives it its own)
static int shapeLike(Vehicle& V, int k) { Shp& s = V.S.add(); s = V.S.p[k]; s.own = 0; return V.S.n - 1; }
// a job's piece as a shape of the vehicle's: which lists its other numbers are, side by side (a bit each, in order); any of `want` it hasn't: noughts
static int shapeFrom(Vehicle& V, const float* P, const float* N, const float* more, const u32* ix, int nv, int ni, int lists, int want = 0) {
  Shp& s = V.S.add(); s.nv = nv; s.stored = -1; s.a[S_POS] = kept(P, nv * 12); s.a[S_NOR] = kept(N, nv * 12); s.own = 1 << S_POS | 1 << S_NOR; int size = 0, at = 0; for (int k = 0; k < S_LISTS; k++) if (lists >> k & 1) size += S_WIDE[k];
  for (int k = 0; k < S_LISTS; k++) { const int z = S_WIDE[k]; if (lists >> k & 1) { float* o = (float*)halloc(nv * z * 4 + 16); for (int i = 0; i < nv; i++) for (int c = 0; c < z; c++) o[i * z + c] = more[i * size + at + c]; at += z; s.a[k] = o; s.own |= 1 << k; } else if (want >> k & 1) { void* o = halloc(nv * z * 4 + 16); memset(o, 0, nv * z * 4); s.a[k] = o; s.own |= 1 << k; } }
  corners(s, ix, ni); return V.S.n - 1;
}
// ...or its texture places as two lists of their own, noughts where there are none
static int shapeOf(Vehicle& V, const float* P, const float* N, const float* uv, const float* uv1, const u32* ix, int nv, int ni) { Shp& s = V.S.add(); s.nv = nv; s.stored = -1; s.a[S_POS] = kept(P, nv * 12); s.a[S_NOR] = kept(N, nv * 12); const float* none = uv && uv1 ? 0 : azero<float>(nv * 2 + 1); s.a[S_UV] = kept(uv ? uv : none, nv * 8); s.a[S_UV1] = kept(uv1 ? uv1 : none, nv * 8); s.own = 1 << S_POS | 1 << S_NOR | WITH_UVS; corners(s, ix, ni); return V.S.n - 1; }
// a shape's other lists side by side, `size` numbers a point: which (a bit each)
static int listsOf(const Shp& s) { int f = 0; for (int k = S_UV; k < S_LISTS; k++) if (s.a[k]) f |= 1 << k; return f; }
static const float* woven(const Shp& s, int lists, int& size) { size = 0; for (int k = 0; k < S_LISTS; k++) if (lists >> k & 1) size += S_WIDE[k]; float* o = anew<float>(s.nv * size + 1); int at = 0; for (int k = 0; k < S_LISTS; k++) if (lists >> k & 1) { const int z = S_WIDE[k]; const float* a = (const float*)s.a[k]; for (int i = 0; i < s.nv; i++) for (int c = 0; c < z; c++) o[i * size + at + c] = a[i * z + c]; at += z; } return o; }
// a piece worked out in the world (or, W: in a frame of its own), as a joint of part k: what joins it to others, not the part itself
static int jointOn(Vehicle& V, int up, const float* P, const float* N, const float* more, const u32* ix, int nv, int ni, int lists, int paint, int how, bool local = false) {
  float *p = anew<float>(nv * 3 + 1), *n = anew<float>(nv * 3 + 1); u32* x = anew<u32>(ni + 1); memcpy(x, ix, ni * 4); memcpy(p, P, nv * 12); memcpy(n, N, nv * 12);
  if (!local) { const Frame W = frameOf(V.N.p[up].W), I = undo(W); for (int i = 0; i < nv; i++) { put3(p + i * 3, go(I, at3(P + i * 3))); put3(n + i * 3, facingIn(W, at3(N + i * 3))); } if (dot(W.x, cross(W.y, W.z)) < 0) for (int i = 0; i < ni; i += 3) { const u32 t = x[i + 1]; x[i + 1] = x[i + 2]; x[i + 2] = t; } }
  fig::noBlanks(p, n, nv); return meshOn(V, up, shapeFrom(V, p, n, more, x, nv, ni, lists, WITH_UVS), paint, how | SHADED | JOINT, Y_COSMETIC);
}

// ---- the noses
static void noses(Vehicle& V) {
  for (int k = 0; k < V.P.n; k++) { const int o = partTop(V, k); if (o < 0) continue; Told t = told(V, o, T_NOSE_CAP); if (!t || !t.there()) continue; const int cap = nodeOf(V, o, t.n()); const V3 f = go(frameOf(V.N.p[o].W), t.v()); bool hit = false;
    for (int j = 0; j < V.P.n && !hit; j++) { if (j == k || partTop(V, j) < 0) continue; const Def& d = *defOf(V.P.p[j].word); if (d.gear || d.kind() == C_ROTOR) continue; each(V, partTop(V, j), [&](int i) { const Nod& a = V.N.p[i]; if (!hit && mesh(a) && !(a.yes & Y_IS_DISC)) hit = in(boxIn(boxOf(V.S.p[a.shape]), frameOf(a.W)), f); }); }
    if (hit) { V.N.p[cap].how |= OFF; V.P.p[k].seatless = 1; } }
}

// ---- the joins
static const double* GLASSLINE = 0; static int nGlassLine = 0; // (the fighter canopy's half width along it)
static void joinPart(const Vehicle& V, int k, fig::Part& q) {
  memset(&q, 0, sizeof q); q.W = {{1, 0, 0}, {0, 1, 0}, {0, 0, 1}, {0, 0, 0}}; q.parent = -1; const Prt& p = V.P.p[k]; const int o = p.first; if (o < 0) return; const Def& d = *defOf(p.word); const Pod* pod = podOf(p.word); q.W = frameOf(V.N.p[o].W); q.parent = p.parent;
  BodyT b; TubeT t; const bool has = bodyTold(V, o, b), body = has && b.skin >= 0; const bool tube = tubeTold(V, o, t); static const int DECK[4] = {W_CK_BUBBLE, W_CK_FIGHTER, W_CK_OPEN, W_CK_GLASSNOSE}; int deck = -1; for (int i = 0; i < 4; i++) if (p.word == DECK[i]) deck = i;
  if (body) { q.kind = fig::P_BODY; q.prof = b.prof; q.nProf = b.np / 2; q.rise = riseIn(b.rise, b.nr); q.segs = b.segs; q.box = boxOn(V, b.skin); q.a[0] = b.sx; q.a[1] = b.sy; }
  else if (pod && !d.wing) { q.kind = fig::P_POD; q.a[0] = pod->r; q.a[1] = pod->z0; q.a[2] = pod->z1; q.a[3] = pod->taper; } else if (deck >= 0) { q.kind = fig::P_SEAT; q.a[0] = deck; }
  else if (d.wing) { q.kind = fig::P_WING; q.box = boxOn(V, o); } else if (d.gear && d.retract) { q.kind = fig::P_GEAR; q.a[0] = d.r; } else if (p.word == W_R_MAIN || p.word == W_R_MAIN4) { q.kind = fig::P_MAST; q.a[0] = p.word == W_R_MAIN ? 0.7 : 0.9; }
  if (d.wing) { q.wing = 1; wingNumbers(d, q.w); }
  if (tube && t.secs) { q.joins = 2; q.tz[0] = t.z0; q.tz[1] = t.z1; q.tube = t.secs; q.nTube = t.ns / 2; }
  else if (tube ? t.prof != 0 : has && b.prof) { const double* z = tube ? t.prof : b.prof; const int n = (tube ? t.np : b.np) / 2; q.joins = 1; q.tz[0] = __builtin_inf(); q.tz[1] = -__builtin_inf(); for (int i = 0; i < n; i++) { q.tz[0] = lo(q.tz[0], z[i * 2]); q.tz[1] = hi(q.tz[1], z[i * 2]); } q.tube = z; q.nTube = n; q.tubeRise = tube ? riseIn(t.rise, t.nr) : riseIn(b.rise, b.nr); const double sx = tube ? t.sx : b.sx, sy = tube ? t.sy : b.sy; q.a[6] = sx == sx ? sx : 1; q.a[7] = sy == sy ? sy : 1; }
}
static fig::Mesh joinMesh(const Vehicle& V, int i, int role, int part, int lists, bool ix) { const Nod& a = V.N.p[i]; const Shp& s = V.S.p[a.shape]; fig::Mesh m; memset(&m, 0, sizeof m); m.W = frameOf(a.W); m.part = part; m.role = role; m.nv = s.nv; m.P = (const float*)s.a[S_POS]; m.N = (const float*)s.a[S_NOR]; if (ix) { m.ix = corners32(s); m.ni = s.ix ? s.ni : s.nv; } if (lists) { int z; m.more = woven(s, lists, z); m.size = z; } m.decal = !!(a.yes & Y_DECAL); return m; }
static bool glassy(const Nod& a) { return mesh(a) && !(a.yes & (Y_NEAR | Y_IS_DISC | Y_SCREEN_GLASS)) && clear(a) && !adds(a); }
#include "build/tub.h"
// a canopy that came back seated, or not: its sill, its windscreen on it, its tub
static void seated(Vehicle& V, const fig::Fitted& f, int body) {
  const int k = f.part, o = partTop(V, k); const Prt& p = V.P.p[k]; const bool open = p.word == W_CK_OPEN; const fig::Geo& s = f.sill;
  jointOn(V, o, s.P, s.N, s.more, s.ix, s.nv, s.ni, WITH_UV, open ? paintKit(KIT_LEATHER, p.colour) : paintKit(KIT_SKIN, V.P.p[body].colour), SHADOWS); // (a leather coaming on an open cockpit)
  const int w = nodeTold(V, o, T_SCREEN); if (w >= 0) { Nod& a = V.N.p[w]; a.p[0] = 0; a.p[1] = f.scr[0]; a.p[2] = f.scr[1]; placeAll(V, w); }
  for (int i = 0; i < f.nRivet; i++) { double* r = V.R.more(7); r[0] = k; const V3 a = f.rivet[i * 2], n = f.rivet[i * 2 + 1]; r[1] = a.x; r[2] = a.y; r[3] = a.z; r[4] = n.x; r[5] = n.y; r[6] = n.z; }
  if (!f.tubbed) return; const fig::Geo& t = f.tub; float* z = azero<float>(t.nv * 2 + 1); jointOn(V, o, t.P, t.N, z, t.ix, t.nv, t.ni, WITH_UV, paintKit(KIT_SEAT), 0);
  const Frame I = undo(frameOf(V.N.p[o].W)); V3 R[192]; for (int i = 0; i < 192; i++) R[i] = go(I, f.tubRings[i]); tubSaid(V, k, R, 64); if (told(V, o, T_TUB_FIT)) fitTub(V, k, R);
}
// two tubes' meshes onto the fair skin across their seam. Meshes of one shape in one place keep one
static void fair(Vehicle& V, const fig::Seam& S, const fig::Part* P) {
  struct One { int node, shape, first; }; Vec<One> L; Vec<fig::Mesh> M; Vec<i32> also; const int part[2] = {S.i, S.j};
  for (int role = 0; role < 2; role++) each(V, partTop(V, part[role]), [&](int i) { const Nod& a = V.N.p[i]; if (!mesh(a) || a.yes & Y_KEEP_SHAPE) return; for (int k = 0; k < L.n; k++) if (L[k].shape == a.shape && !differs(V.N.p[L[k].node].W, a.W, 128)) { also.push(i); also.push(k); return; } L.push({i, a.shape, 0}); fig::Mesh m = joinMesh(V, i, role, 0, 0, role == 2); m.P = (const float*)memcpy(anew<float>(m.nv * 3 + 1), m.P, m.nv * 12); if (m.N) m.N = (const float*)memcpy(anew<float>(m.nv * 3 + 1), m.N, m.nv * 12); M.push(m); });
  fig::Part two[2] = {P[S.i], P[S.j]}; const u8* hit = seam(two, &S, M.p, M.n); for (int k = 0; k < L.n; k++) { if (!hit[k]) continue; const int s = shapeLike(V, L[k].shape); Shp& o = V.S.p[s]; o.a[S_POS] = kept(M[k].P, o.nv * 12); o.own = 1 << S_POS; if (M[k].N) { o.a[S_NOR] = kept(M[k].N, o.nv * 12); o.own |= 1 << S_NOR; } o.stored = -1; V.N.p[L[k].node].shape = s; for (int j = 0; j < also.n; j += 2) if (also[j + 1] == k) V.N.p[also[j]].shape = s; }
}
static void joins(Vehicle& V, bool quick, bool full) {
  const int n = V.P.n; fig::Part* P = anew<fig::Part>(n + 1); Vec<fig::Mesh> M; Vec<i32> of; for (int k = 0; k < n; k++) joinPart(V, k, P[k]);
  for (int k = 0; k < n; k++) { const int o = partTop(V, k); if (P[k].kind == fig::P_BODY) { BodyT b; bodyTold(V, o, b); each(V, o, [&](int i) { const Nod& a = V.N.p[i]; if (a.up == o && mesh(a) && i != b.skin && a.yes & Y_COSMETIC && V.S.p[a.shape].a[S_NOR]) { M.push(joinMesh(V, i, 1, k, 0, false)); of.push(i); } }); }
    if (P[k].kind == fig::P_SEAT && P[k].parent >= 0 && P[P[k].parent].kind == fig::P_BODY) each(V, o, [&](int i) { const Nod& a = V.N.p[i]; if (glassy(a)) { M.push(joinMesh(V, i, 2, k, listsOf(V.S.p[a.shape]), true)); of.push(i); } }); }
  fig::GLASS = GLASSLINE; fig::nGLASS = nGlassLine; const fig::Joined& J = *fig::join(P, n, M.p, M.n, quick, full && !quick);
  for (int c = 0; c < J.nSkin; c++) { const fig::Skin& S = J.skins[c]; const int k = S.part, o = partTop(V, k); BodyT b; bodyTold(V, o, b); Nod& skin = V.N.p[b.skin]; skin.shape = shapeFrom(V, S.g.P, S.g.N, S.g.more, S.g.ix, S.g.nv, S.g.ni, WITH_UVS); if (S.opened) skin.how |= OPENED;
    for (int m = 0; m < M.n; m++) if (M[m].role == 1 && M[m].part == k && J.cut[m].P) { Nod& a = V.N.p[of[m]]; const int s = shapeLike(V, a.shape); Shp& q = V.S.p[s]; q.a[S_POS] = kept(J.cut[m].P, q.nv * 12); q.own = 1 << S_POS; q.stored = -1; a.shape = s; } // (the letters ride the swollen skin)
    for (int f = 0; f < J.nFit; f++) { const fig::Fitted& X = J.fits[f]; if (P[X.part].parent != k) continue;
      for (int m = 0; m < M.n; m++) { if (M[m].role != 2 || M[m].part != X.part) continue; Nod& a = V.N.p[of[m]]; const fig::Geo& g = J.cut[m]; if (g.P && !g.ni) { a.how |= OFF; continue; } if (g.P) a.shape = shapeFrom(V, g.P, g.N, g.more, g.ix, g.nv, g.ni, listsOf(V.S.p[a.shape])); if (a.yes & Y_GLASS_SKIRT) a.how |= SEEN; } // (the glass trimmed inside the skin; its skirt below the base shows once it is)
      const int rim = nodeTold(V, partTop(V, X.part), T_RIM); if (rim >= 0) V.N.p[rim].how &= ~SEEN; if (X.seated) { V.P.p[X.part].seated = 1; seated(V, X, k); } } }
  for (int c = 0; c < J.nSeam; c++) { const fig::Seam& S = J.seams[c]; const int e[2] = {S.i, S.j}; const double s[2] = {S.A.s, S.B.s}; for (int h = 0; h < 2; h++) { const int o = partTop(V, e[h]); Told t = told(V, o, T_NOSE_CAP); if (!t || !t.there() || s[h] != 1) continue; Nod& cap = V.N.p[nodeOf(V, o, t.n())]; if (cap.up == o && !(cap.how & OFF)) { cap.how |= OFF; V.P.p[e[h]].seatless = 1; } } } // (a part faired onto a body's front covers its own nose)
  for (int c = 0; c < J.nSeam; c++) fair(V, J.seams[c], P);
}
}
EX(linesGiven) void linesGiven(const double* glass, int n) { build::GLASSLINE = (const double*)build::kept(glass, n * 16); build::nGlassLine = n; }
// the first half of what makes a vehicle of its parts. quick: a slider is being dragged; full: its small pieces too
EX(vehicleJoin) void vehicleJoin(build::Vehicle* V, int quick, int full) { build::noses(*V); build::joins(*V, quick, full); }
