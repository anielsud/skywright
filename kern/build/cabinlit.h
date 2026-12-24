// A vehicle's cabins lit (kern/cabin.cpp does the sums, in memory of its own for the moment it takes, next to the works': it reads the shapes where they lie): what it's
// asked, out of the tree, and its answers put on the meshes, each vertex its own (S_LIGHT, S_SUN, S_LAMP). The crew are the page's figures: put in beside the rest.
#pragma once
#include "cabinJob.h"
namespace build {
struct Worn { double M[16]; const float *pos, *nrm; const u32* ix; const u16* si; const float* sw; const i32* bones; i32 n, ni, nb, part; }; // (a figure's piece, as src/shop.js puts it in)
struct Glimmer { i32 pic, w, h, ws, wt; double m[6]; const float* L; }; static List<Glimmer> GLIM; // (a picture's brightness, where it glows)
static const Glimmer* glimmerOf(int pic) { for (int i = 0; i < GLIM.n; i++) if (GLIM.p[i].pic == pic) return GLIM.p + i; return 0; }
static Vec<i32> LITON; // (whose mesh each of the job's is)
static double lum(const double* c) { return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
// how much a paint glows, and which picture says where; 0: it doesn't
static double glowOf(int paint, int& pic) { pic = 0; if (paint == HUD || paint < 0) return 0; const Coat& c = coat(paint); if (c.type == BASIC) { const double k = lum(c.c); pic = c.map[M_MAP]; return k > 0.05 ? k : 0; } const double k = lum(c.glow) * c.glowK; pic = c.map[M_GLOW]; return k < 0.01 ? 0 : k; }
static lit::Job* cabinJob(const Vehicle& V, const Worn* W, int nw, const double* bones, int nb, const float* dirs, int nd) {
  lit::Job* J = azero<lit::Job>(1); Vec<i32> own; for (int k = 0; k < V.P.n; k++) if (crewed(V, k)) own.push(k); J->no = own.n; if (!own.n) return J; J->lampMax = 4; J->dirs = dirs; J->nd = nd; J->bones = bones; J->nbones = nb;
  const int n = V.N.n; u8* hid = azero<u8>(n + 1); LITON = Vec<i32>(); const u32** wide = azero<const u32*>(V.S.n + 1);
  for (int i = 0; i < n; i++) { const Nod& a = V.N.p[i]; hid[i] = (a.how & (OFF | LOOSE)) || (!(a.how & SEEN) && !(a.yes & Y_NEAR)) || (a.up >= 0 && hid[a.up]); if (!hid[i] && mesh(a) && !(a.yes & Y_IS_DISC)) LITON.push(i); }
  J->nm = LITON.n + nw; J->m = azero<lit::Mesh>(J->nm + 1);
  for (int j = 0; j < J->nm; j++) { lit::Mesh& m = J->m[j]; const Worn* w = j < LITON.n ? 0 : W + (j - LITON.n);
    if (w) { memcpy(m.M, w->M, 128); m.pos = w->pos; m.nrm = w->nrm; m.ix = w->ix; m.si = w->si; m.sw = w->sw; m.bones = w->bones; m.nb = w->nb; m.n = w->n; m.ni = w->ni; m.flags = lit::CREW | lit::LITM; for (int o = 0; o < own.n; o++) if (own[o] == w->part) m.who = o; }
    else { const Nod& a = V.N.p[LITON[j]]; const Shp& s = V.S.p[a.shape]; memcpy(m.M, a.W, 128); m.pos = (const float*)s.a[S_POS]; m.nrm = (const float*)s.a[S_NOR]; m.uv = (const float*)s.a[S_UV]; if (s.ix) { if (!wide[a.shape]) wide[a.shape] = corners32(s); m.ix = wide[a.shape]; } m.n = s.nv; m.ni = s.ix ? s.ni : 0; m.who = -1;
      const bool hud = a.paint == HUD; const Coat* c = hud ? 0 : &coat(a.paint); const bool see = hud || c->is(P_CLEAR), adding = !hud && c->adds(); m.flags = (!see && !adding ? lit::SOLID : 0) | (see && !adding ? lit::CLEAR : 0) | (!see && c->type != BASIC ? lit::LITM : 0) | (a.yes & Y_NEAR ? lit::NEARM : 0) | (hud ? 0 : c->side == BACK ? lit::BACK : c->side == BOTH ? lit::DOUBLE : 0); }
    painting::undone(m.M, m.inv); painting::normals(m.M, m.nm); }
  J->o = azero<lit::Owner>(own.n + 1);
  for (int j = 0; j < own.n; j++) { lit::Owner& o = J->o[j]; const int k = own[j], top = partTop(V, k); const double* P = V.N.p[top].W; const Frame F = frameOf(P); memcpy(o.P, P, 128); Space s; if (spaceOf(V, k, s)) { memcpy(o.bx, s.I.bx, 48); o.bx[6] = s.I.margin; o.bx[7] = s.I.slack; o.rec = s.I.d; o.nrec = s.I.n; }
    const Vec<Seat> L = seatsOf(V, k); bool open = L.n > 0; double* q = anew<double>(L.n * 3 + 1); fig::Box b; for (int i = 0; i < L.n; i++) { const Seat& e = L.p[i]; if (e.nPegs || e.ctl == W_BARS) open = false; const double z = e.s == e.s && e.s ? e.s : 1; const V3 p = {e.p[0], e.p[1], e.p[2]}, at = go(F, p + V3{0, 0.45 * z, 0}); grow(b, p + V3{-0.7 * z, -0.6 * z, -0.9 * z}); grow(b, p + V3{0.7 * z, 1.1 * z, 0.9 * z}); q[i * 3] = at.x; q[i * 3 + 1] = at.y; q[i * 3 + 2] = at.z; }
    o.seeds = q; o.nseeds = L.n; o.seated = open; if (open) { o.seat[0] = b.a.x; o.seat[1] = b.a.y; o.seat[2] = b.a.z; o.seat[3] = b.b.x; o.seat[4] = b.b.y; o.seat[5] = b.b.z; } o.near = 0.5 * hi(0.5, (len(F.x) + len(F.y) + len(F.z)) / 3); o.deep = (V.N.p[top].yes & Y_CABIN_DEEP) != 0;
    if (Told t = told(V, top, T_CABIN_LAMPS)) { const int nl = t.i(); lit::Lamp* A = azero<lit::Lamp>(nl + 1); int c = 0; for (int i = 0; i < nl; i++) { if (!t.there()) continue; lit::Lamp& l = A[c++]; const V3 p = go(F, t.v()); const double* d = t.run(3); int nc; const double* cone = list(t, nc); l.k = t.n(); const double r = t.n(); l.p[0] = p.x; l.p[1] = p.y; l.p[2] = p.z; if (said(d)) { const V3 w = unit(turn(F, V3{d[0], d[1], d[2]})); l.d[0] = w.x; l.d[1] = w.y; l.d[2] = w.z; l.aimed = 1; } l.c0 = nc > 0 ? cone[0] : -2; l.c1 = nc > 1 ? cone[1] : -1; const double z = r == r ? r : 0.2; l.r2 = z * z; } o.lamps = A; o.nlamps = c; } }
  return J;
}
}
// a picture's brightness (w x h numbers, 0 to 1 and over), how it's laid (six numbers of its matrix) and how it carries on past its edges (cabin.cpp ws, wt)
EX(pictureLight) void pictureLight(int pic, const float* L, int w, int h, int ws, int wt, const double* m) { using namespace build; for (int i = 0; i < GLIM.n; i++) if (GLIM.p[i].pic == pic) { hfree((void*)GLIM.p[i].L); GLIM.p[i] = GLIM.p[--GLIM.n]; } Glimmer& g = GLIM.add(); g.pic = pic; g.w = w; g.h = h; g.ws = ws; g.wt = wt; memcpy(g.m, m, 48); g.L = L ? (const float*)kept(L, w * h * 4) : 0; }
// the sixth, in turns with the cabin's own module: what it's asked (its plan() next); then the pictures it wants the brightness of (none: its bake()), asked again once they're here; then its answers, kept
EX(vehicleCabin) lit::Job* vehicleCabin(build::Vehicle* V, const build::Worn* W, int nw, const double* bones, int nb, const float* dirs, int nd) { return build::cabinJob(*V, W, nw, bones, nb, dirs, nd); }
EX(vehicleGlow) const i32* vehicleGlow(build::Vehicle* V, lit::Job* J) {
  using namespace build; Vec<i32> out; out.push(0); for (int j = 0; j < LITON.n; j++) { lit::Mesh& m = J->m[j]; if (!(m.need & lit::GLOWS)) continue; int pic; m.glow = glowOf(V->N.p[LITON[j]].paint, pic); if (!m.glow || !pic || !m.uv) continue; const Glimmer* g = glimmerOf(pic); if (!g) { bool had = false; for (int i = 1; i < out.n; i++) if (out[i] == pic) had = true; if (!had) out.push(pic); continue; } if (!g->L) continue; memcpy(m.tm, g->m, 48); m.lum = g->L; m.tw = g->w; m.th = g->h; m.ws = g->ws; m.wt = g->wt; }
  out[0] = out.n - 1; return out.p;
}
EX(vehicleLit) int vehicleLit(build::Vehicle* V, const lit::Job* J) {
  using namespace build; int c = 0; for (int j = 0; j < LITON.n; j++) { const lit::Mesh& m = J->m[j]; if (!m.L) continue; Nod& a = V->N.p[LITON[j]]; const int k = shapeLike(*V, a.shape); Shp& s = V->S.p[k]; s.own = 1 << S_LIGHT | 1 << S_SUN | (m.Lm ? 1 << S_LAMP : 0); s.a[S_LIGHT] = kept(m.L, m.n * 8); s.a[S_SUN] = kept(m.S, m.n * 4); s.a[S_LAMP] = m.Lm ? kept(m.Lm, m.n * 4) : 0; a.shape = k; c++; } return c;
}
EX(cabinSizes) int cabinSizes(int k) { return k == 0 ? sizeof(lit::Mesh) : k == 1 ? __builtin_offsetof(lit::Mesh, L) : k == 2 ? __builtin_offsetof(lit::Mesh, n) : k == 3 ? sizeof(build::Worn) : k == 4 ? build::LITON.n : k == 5 ? sizeof(lit::Owner) : __builtin_offsetof(lit::Owner, nrec); }
