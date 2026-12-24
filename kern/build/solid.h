// A finished vehicle as something solid, in its own space: its triangles, the box round it, what a ray meets first (the hangar's pointer, a floor shadow,
// a picture's framing, a launch stand's fit, a seat's view). What isn't seen counts for nothing, nor a prop's disc or a flame. Its people are the page's.
#pragma once
namespace build {
enum : u8 { S_GLASS = 1, S_CLEAR = 2, S_BACK = 4, S_BOTH = 8, S_FLIPPED = 16, S_FINE = 32 }; // (glass: seen through more than not; clear: at all; its paint's side; wound the other way: its mesh is mirrored; fine: a small piece)
struct Soup { i32 n; float* p; u8* how; i32* node; }; struct Met { double t; i32 node, part; double at[3], n[3]; };
static float apex(const Shp& s, const u32 k, int c) { return ((const float*)s.a[S_POS])[k * 3 + c]; }
static u32 cornerOf(const Shp& s, int i) { return !s.ix ? i : s.w == 4 ? ((const u32*)s.ix)[i] : ((const u16*)s.ix)[i]; }
template <class T> static void solids(const Vehicle& V, T f) { // (f(node, its shape, its flags))
  const int n = V.N.n; u8* gone = azero<u8>(n + 1); for (int i = 0; i < n; i++) { const Nod& a = V.N.p[i]; gone[i] = (a.how & (OFF | LOOSE)) || !(a.how & SEEN) || (a.up >= 0 && gone[a.up]) || (a.yes & Y_IS_DISC); if (gone[i] || !mesh(a) || a.shape < 0 || a.paint < 0) continue; const Coat& c = coat(a.paint); if (c.adds()) continue; const Shp& s = V.S.p[a.shape]; if (!s.a[S_POS] || s.nv < 3) continue;
    u8 h = 0; if (c.is(P_CLEAR)) h |= S_CLEAR | (c.opacity < 0.75 ? S_GLASS : 0); if (c.side == BACK) h |= S_BACK; if (c.side == BOTH) h |= S_BOTH; if (turnedOver(a.W) < 0) h |= S_FLIPPED; if (a.yes & Y_NEAR) h |= S_FINE; f(i, s, h); } }
static void ends(const Nod& a, const Shp& s, V3& lo3, V3& hi3) { // (its shape's box, put where it is: all eight corners)
  float l[3] = {1e30f, 1e30f, 1e30f}, h[3] = {-1e30f, -1e30f, -1e30f}; const float* p = (const float*)s.a[S_POS]; for (int i = 0; i < s.nv; i++, p += 3) for (int c = 0; c < 3; c++) { if (p[c] < l[c]) l[c] = p[c]; if (p[c] > h[c]) h[c] = p[c]; }
  lo3 = {1e30, 1e30, 1e30}; hi3 = {-1e30, -1e30, -1e30}; const double* M = a.W; for (int k = 0; k < 8; k++) { const double x = k & 1 ? h[0] : l[0], y = k & 2 ? h[1] : l[1], z = k & 4 ? h[2] : l[2], X = M[0] * x + M[4] * y + M[8] * z + M[12], Y = M[1] * x + M[5] * y + M[9] * z + M[13], Z = M[2] * x + M[6] * y + M[10] * z + M[14]; lo3 = {lo(lo3.x, X), lo(lo3.y, Y), lo(lo3.z, Z)}; hi3 = {hi(hi3.x, X), hi(hi3.y, Y), hi(hi3.z, Z)}; }
}
// its triangles, or those with their box within R of c (R < 0: all)
static Soup* soup(const Vehicle& V, const double* c, double R) {
  Soup* o = anew<Soup>(1); int most = 0; solids(V, [&](int, const Shp& s, u8) { most += (s.ix ? s.ni : s.nv) / 3; }); o->n = 0; struct Has { int i; const Shp* s; u8 h; }; Vec<Has> L; int m = 0;
  solids(V, [&](int i, const Shp& s, u8 h) { if (R >= 0) { V3 l, g; ends(V.N.p[i], s, l, g); if (g.x < c[0] - R || l.x > c[0] + R || g.y < c[1] - R || l.y > c[1] + R || g.z < c[2] - R || l.z > c[2] + R) return; } L.push({i, &s, h}); m += (s.ix ? s.ni : s.nv) / 3; });
  o->p = anew<float>(m * 9 + 1); o->how = anew<u8>(m + 1); o->node = anew<i32>(m + 1);
  for (int k = 0; k < L.n; k++) { const Shp& s = *L[k].s; const double* M = V.N.p[L[k].i].W; const int nc = s.ix ? s.ni : s.nv; for (int i = 0; i + 2 < nc; i += 3) { float* t = o->p + o->n * 9; for (int e = 0; e < 3; e++) { const u32 v = cornerOf(s, i + e); const double x = apex(s, v, 0), y = apex(s, v, 1), z = apex(s, v, 2); for (int q = 0; q < 3; q++) t[e * 3 + q] = (float)(M[q] * x + M[4 + q] * y + M[8 + q] * z + M[12 + q]); }
      if (R >= 0) { bool in = true; for (int q = 0; q < 3 && in; q++) { const float a = t[q], b = t[3 + q], d = t[6 + q], mn = a < b ? (a < d ? a : d) : (b < d ? b : d), mx = a > b ? (a > d ? a : d) : (b > d ? b : d); if (mx < c[q] - R || mn > c[q] + R) in = false; } if (!in) continue; } o->how[o->n] = L[k].h; o->node[o->n] = L[k].i; o->n++; } }
  return o;
}
}
EX(vehicleSoup) const build::Soup* vehicleSoup(const build::Vehicle* V, const double* c, double R) { return build::soup(*V, c, R); }
// the box round it, or round one part of it (part < 0: all): lowest, highest; nothing there: the lowest above the highest
EX(vehicleBox) const double* vehicleBox(const build::Vehicle* V, int part) { using namespace build; double* o = anew<double>(6); for (int c = 0; c < 3; c++) { o[c] = 1e30; o[3 + c] = -1e30; } solids(*V, [&](int i, const Shp& s, u8) { if (part >= 0 && V->N.p[i].part != part) return; V3 l, g; ends(V->N.p[i], s, l, g); const double a[3] = {l.x, l.y, l.z}, b[3] = {g.x, g.y, g.z}; for (int c = 0; c < 3; c++) { o[c] = lo(o[c], a[c]); o[3 + c] = hi(o[3 + c], b[c]); } }); return o; }
// the first thing a ray from o along d meets, as it's seen (a side that isn't drawn is passed through); node -1: nothing
EX(vehicleRay) const build::Met* vehicleRay(const build::Vehicle* V, const double* o, const double* d) {
  using namespace build; Met* m = azero<Met>(1); m->t = 1e30; m->node = -1; solids(*V, [&](int i, const Shp& s, u8 h) {
    V3 l, g; ends(V->N.p[i], s, l, g); const double a[3] = {l.x, l.y, l.z}, b[3] = {g.x, g.y, g.z}; double t0 = 0, t1 = m->t; for (int c = 0; c < 3; c++) { if (ab(d[c]) < 1e-12) { if (o[c] < a[c] || o[c] > b[c]) return; continue; } double x = (a[c] - o[c]) / d[c], y = (b[c] - o[c]) / d[c]; if (x > y) { const double z = x; x = y; y = z; } t0 = hi(t0, x); t1 = lo(t1, y); } if (t0 > t1) return;
    const double* M = V->N.p[i].W; const int nc = s.ix ? s.ni : s.nv; for (int k = 0; k + 2 < nc; k += 3) { V3 p[3]; for (int e = 0; e < 3; e++) { const u32 v = cornerOf(s, k + e); const double x = apex(s, v, 0), y = apex(s, v, 1), z = apex(s, v, 2); p[e] = {M[0] * x + M[4] * y + M[8] * z + M[12], M[1] * x + M[5] * y + M[9] * z + M[13], M[2] * x + M[6] * y + M[10] * z + M[14]}; }
      const V3 D = {d[0], d[1], d[2]}, A = p[1] - p[0], B = p[2] - p[0], P = cross(D, B); const double det = dot(A, P); if (ab(det) < 1e-14) continue; const bool front = (det > 0) != ((h & S_FLIPPED) != 0); if (!(h & S_BOTH) && front == ((h & S_BACK) != 0)) continue;
      const V3 T = V3{o[0], o[1], o[2]} - p[0]; const double u = dot(T, P) / det; if (u < 0 || u > 1) continue; const V3 Q = cross(T, A); const double w = dot(D, Q) / det; if (w < 0 || u + w > 1) continue; const double t = dot(B, Q) / det; if (t <= 1e-6 || t >= m->t) continue;
      V3 N = unit(cross(A, B)); if (h & S_FLIPPED) N = N * -1; m->t = t; m->node = i; m->part = V->N.p[i].part; m->n[0] = N.x; m->n[1] = N.y; m->n[2] = N.z; for (int c = 0; c < 3; c++) m->at[c] = o[c] + d[c] * t; } }); return m;
}
