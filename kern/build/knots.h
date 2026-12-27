// Shock diamonds: the bright knots in an afterburner's or a rocket's flame, one shape a flame: five balls along it, smaller towards its end, flattened into "Mach disks". They burn as brightly as the flame and
// the speed have it (kern/vessel.h aired). The website draws the same as a mesh of its own (src/sonic.js).
#pragma once
#include "show.h"
namespace build {
struct Cone { double shape, radius, height; }; static List<Cone> CONES; // (which of the file's stored shapes are cones, and how wide and long)
static const double KNOT[3] = {3.2, 1.5, 2.2};
struct Knots { const float *P, *N; const u16* ix; i32 nv, ni, up; };
// those in the k-th piece drawn by itself, in the space of the node it is on (up); false: it's no flame of a cone's shape
static bool knots(const Vehicle& V, int k, Knots& o) {
  const Solo& q = V.O.p[k]; if (q.what != SOLO_FLAME) return false; const Nod& a = V.N.p[q.node]; const int from = a.shape < 0 ? -1 : V.S.p[a.shape].stored; const Cone* c = 0; for (int i = 0; i < CONES.n; i++) if ((int)CONES.p[i].shape == from) c = CONES.p + i; if (from < 0 || !c) return false;
  enum { W = 12, H = 6, BALLS = 5, NV = (W + 1) * (H + 1) * BALLS, NI = W * (H - 1) * 6 * BALLS }; float *P = anew<float>(NV * 3), *N = anew<float>(NV * 3); u16* ix = anew<u16>(NI); int n = 0, ni = 0; const double z0 = a.p[2] - c->height / 2;
  for (int b = 0; b < BALLS; b++) {
    const double s = c->radius * (0.78 - 0.1 * b), sz = s * 0.55, z = z0 + c->height * (0.1 + 0.17 * b); const int v0 = n;
    for (int y = 0; y <= H; y++) for (int x = 0; x <= W; x++, n++) { const double u = (double)x / W * fig::PI * 2, t = (double)y / H * fig::PI; const V3 p = {-fcos(u) * fsin(t), fcos(t), fsin(u) * fsin(t)}, m = unit(V3{p.x, p.y, p.z / 0.55}); P[n * 3] = (float)(p.x * s); P[n * 3 + 1] = (float)(p.y * s); P[n * 3 + 2] = (float)(p.z * sz + z); N[n * 3] = (float)m.x; N[n * 3 + 1] = (float)m.y; N[n * 3 + 2] = (float)m.z; }
    for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) { const int d = v0 + y * (W + 1) + x, e = d + 1, f = d + W + 1, g = f + 1; if (y) { ix[ni++] = (u16)e; ix[ni++] = (u16)d; ix[ni++] = (u16)g; } if (y != H - 1) { ix[ni++] = (u16)d; ix[ni++] = (u16)f; ix[ni++] = (u16)g; } }
  }
  o = {P, N, ix, n, ni, a.up}; return true;
}
}
// which of the file's shapes are cones: n of build::Cone
EX(conesGiven) void conesGiven(const double* d, int n) { build::CONES.n = 0; for (int k = 0; k < n; k++) build::CONES.add() = ((const build::Cone*)d)[k]; }
// -> [its points, their normals, its corners (16 bits each), how many points, how many corners, the node it hangs on, its colour (3)], or 0: that piece has none
EX(vehicleKnots) const double* vehicleKnots(const build::Vehicle* V, int k) { build::Knots q; if (!build::knots(*V, k, q)) return 0; double* o = anew<double>(9); const double v[9] = {(double)(uptr)q.P, (double)(uptr)q.N, (double)(uptr)q.ix, (double)q.nv, (double)q.ni, (double)q.up, build::KNOT[0], build::KNOT[1], build::KNOT[2]}; memcpy(o, v, sizeof v); return o; }
// the same, drawn with a vehicle where the page has no meshes of its own -> the node they hang on, or -1: none. (Then hung on it there: vsHang, in the order they came)
EX(showKnots) int showKnots(build::Show* s, int k) {
  using namespace build; Knots q; if (!knots(*s->V, k, q)) return -1; Coat c = plain(true); memcpy(c.c, KNOT, 24); c.opacity = 0; c.f = (c.f | P_CLEAR) & ~P_WRITES; c.blend = 2; c.kind = KIND_PLAIN; c.relief = -1; uptr L[S_LISTS] = {}; L[S_POS] = (uptr)q.P; L[S_NOR] = (uptr)q.N; const double at[16] = {1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1};
  showLoose(s, c.c, &c.type, q.nv, q.ni, 2, L, q.ix, at); return q.up;
}
// ---- a piece of what a vehicle stands on (kern/stands.h standRows), drawn by itself where the page has no meshes of its own: finish 3: no paint, so much of a metal and so rough. at: where it is. -> its colour (3)
EX(showStand) const double* showStand(build::Show* s, double colour, int finish, double metal, double rough, int nv, int ni, const float* P, const float* N, const float* U, const u32* ix, const double* at) {
  using namespace build; const Coat c = finish == 3 ? Mix(colour, metal, rough) : enamel(colour, finish); uptr L[S_LISTS] = {}; L[S_POS] = (uptr)P; L[S_NOR] = (uptr)N; L[S_UV] = (uptr)U; showLoose(s, c.c, &c.type, nv, ni, 4, L, ix, at); double* o = anew<double>(3); memcpy(o, c.c, 24); return o;
}
