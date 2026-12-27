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
// what a launch stand is sized by, stood as M puts it (nose up): [its middle, three numbers; the footprint of its lower third; where it rests: its lowest point outside the ring's hole; its lowest and highest;
// how far a swing arm reaches to its skin, 62 % of the way up, from its tower (`wide` across, at T0, -T0: src/hangar.js towerAt)]
struct Stood { double c[3], Rf, rest, y0, y1, reach; };
EX(vehicleStand) const Stood* vehicleStand(const build::Vehicle* V, const double* M) {
  using namespace build; const double none[3] = {0, 0, 0}; const Soup* S = soup(*V, none, -1); const int n = S->n * 3; if (!n) return 0; V3* P = anew<V3>(n); V3 l = {1e30, 1e30, 1e30}, h = {-1e30, -1e30, -1e30};
  for (int i = 0; i < n; i++) { const float* p = S->p + i * 3; const double x = p[0], y = p[1], z = p[2]; const V3 v = {M[0] * x + M[4] * y + M[8] * z + M[12], M[1] * x + M[5] * y + M[9] * z + M[13], M[2] * x + M[6] * y + M[10] * z + M[14]}; P[i] = v; l = {lo(l.x, v.x), lo(l.y, v.y), lo(l.z, v.z)}; h = {hi(h.x, v.x), hi(h.y, v.y), hi(h.z, v.z)}; }
  Stood& o = *anew<Stood>(1); const double cx = (l.x + h.x) * 0.5, cz = (l.z + h.z) * 0.5; o.c[0] = cx; o.c[1] = (l.y + h.y) * 0.5; o.c[2] = cz; o.y0 = l.y; o.y1 = h.y; o.Rf = 0.3; o.rest = 1e30; const auto out = [&](const V3& p) { return hyp2(p.x - cx, p.z - cz); };
  for (int i = 0; i < n; i++) if (P[i].y < l.y + (h.y - l.y) * 0.3) o.Rf = hi(o.Rf, out(P[i])); for (int i = 0; i < n; i++) if (P[i].y < o.rest && out(P[i]) > o.Rf * 0.55) o.rest = P[i].y;
  const double wide = 0.6 + o.Rf * 0.25, T0 = (o.Rf * 1.12 + 0.15 + wide * 0.5 + 0.6) * 0.7071067811865476, R = 0.7071067811865476, y = (h.y - o.rest) * 0.62 + o.rest; o.reach = hyp2(T0, T0);
  for (int i = 0; i < n; i++) if (ab(P[i].y - y) < 0.3) { const double x = P[i].x - cx - T0, z = P[i].z - cz + T0, a = (z - x) * R; if (a > 0 && hyp2(x + R * a, z - R * a) < wide * 0.5) o.reach = lo(o.reach, a - 0.04); } return &o;
}
// the box round it, or round one part of it (part < 0: all): lowest, highest; nothing there: the lowest above the highest
EX(vehicleBox) const double* vehicleBox(const build::Vehicle* V, int part) { using namespace build; double* o = anew<double>(6); for (int c = 0; c < 3; c++) { o[c] = 1e30; o[3 + c] = -1e30; } solids(*V, [&](int i, const Shp& s, u8) { if (part >= 0 && V->N.p[i].part != part) return; V3 l, g; ends(V->N.p[i], s, l, g); const double a[3] = {l.x, l.y, l.z}, b[3] = {g.x, g.y, g.z}; for (int c = 0; c < 3; c++) { o[c] = lo(o[c], a[c]); o[3 + c] = hi(o[3 + c], b[c]); } }); return o; }
// the first thing a ray from o along d meets, as it's seen (a side that isn't drawn is passed through); node -1: nothing
EX(vehicleRay) const build::Met* vehicleRay(const build::Vehicle* V, const double* o, const double* d) {
  using namespace build; Met* m = azero<Met>(1); m->t = 1e30; m->node = -1; solids(*V, [&](int i, const Shp& s, u8 h) {
    V3 l, g; ends(V->N.p[i], s, l, g); const double a[3] = {l.x, l.y, l.z}, b[3] = {g.x, g.y, g.z}; double t0 = 0, t1 = m->t; for (int c = 0; c < 3; c++) { if (ab(d[c]) < 1e-12) { if (o[c] < a[c] - 1e-6 || o[c] > b[c] + 1e-6) return; continue; } double x = (a[c] - 1e-6 - o[c]) / d[c], y = (b[c] + 1e-6 - o[c]) / d[c]; if (x > y) { const double z = x; x = y; y = z; } t0 = hi(t0, x); t1 = lo(t1, y); } if (t0 > t1) return;
    const double* M = V->N.p[i].W; const int nc = s.ix ? s.ni : s.nv; for (int k = 0; k + 2 < nc; k += 3) { V3 p[3]; for (int e = 0; e < 3; e++) { const u32 v = cornerOf(s, k + e); const double x = apex(s, v, 0), y = apex(s, v, 1), z = apex(s, v, 2); p[e] = {M[0] * x + M[4] * y + M[8] * z + M[12], M[1] * x + M[5] * y + M[9] * z + M[13], M[2] * x + M[6] * y + M[10] * z + M[14]}; }
      const V3 D = {d[0], d[1], d[2]}, A = p[1] - p[0], B = p[2] - p[0], P = cross(D, B); const double det = dot(A, P); if (ab(det) < 1e-14) continue; const bool front = (det > 0) != ((h & S_FLIPPED) != 0); if (!(h & S_BOTH) && front == ((h & S_BACK) != 0)) continue;
      const V3 T = V3{o[0], o[1], o[2]} - p[0]; const double u = dot(T, P) / det; if (u < 0 || u > 1) continue; const V3 Q = cross(T, A); const double w = dot(D, Q) / det; if (w < 0 || u + w > 1) continue; const double t = dot(B, Q) / det; if (t <= 1e-6 || t >= m->t) continue;
      V3 N = unit(cross(A, B)); if (h & S_FLIPPED) N = N * -1; m->t = t; m->node = i; m->part = V->N.p[i].part; m->n[0] = N.x; m->n[1] = N.y; m->n[2] = N.z; for (int c = 0; c < 3; c++) m->at[c] = o[c] + d[c] * t; } }); return m;
}

// it from above in its own space, for the soft shadow on the ground (src/gfx/layers/softShadow.js): n x n texels (rgba, the outline blurred in the last), box: its middle
// and half its sides along x and z, with room for the blur. gone: a number a part, not 0 where that has broken off. 0: nothing there
EX(vehicleOutline) const u8* vehicleOutline(const build::Vehicle* V, const i32* gone, int n, double* box) {
  using namespace build; const double none[3] = {0, 0, 0}; const Soup* S = soup(*V, none, -1); double b[4] = {1e30, -1e30, 1e30, -1e30}; u8* in = azero<u8>(S->n + 1); bool any = false;
  for (int t = 0; t < S->n; t++) { const int k = V->N.p[S->node[t]].part; if ((S->how[t] & S_CLEAR) || (k >= 0 && gone[k])) continue; in[t] = 1; any = true; const float* p = S->p + t * 9; for (int e = 0; e < 9; e += 3) { b[0] = lo(b[0], p[e]); b[1] = hi(b[1], p[e]); b[2] = lo(b[2], p[e + 2]); b[3] = hi(b[3], p[e + 2]); } }
  if (!any || b[1] <= b[0]) return 0; const double cx = (b[0] + b[1]) / 2, cz = (b[2] + b[3]) / 2, hx = (b[1] - b[0]) * 0.58 + 0.2, hz = (b[3] - b[2]) * 0.58 + 0.2; box[0] = cx; box[1] = cz; box[2] = hx; box[3] = hz; float* a = azero<float>(n * n);
  const auto at = [&](int i, int j) { if (i >= 0 && j >= 0 && i < n && j < n) a[j * n + i] = 1; };
  for (int t = 0; t < S->n; t++) { if (!in[t]) continue; const float* p = S->p + t * 9; double X[3], Z[3]; for (int e = 0; e < 3; e++) { X[e] = ((p[e * 3] - cx) / hx * 0.5 + 0.5) * n - 0.5; Z[e] = ((p[e * 3 + 2] - cz) / hz * 0.5 + 0.5) * n - 0.5; }
    at((int)fl((X[0] + X[1] + X[2]) / 3 + 0.5), (int)fl((Z[0] + Z[1] + Z[2]) / 3 + 0.5)); // (thinner than a texel: its middle)
    const double D = (X[1] - X[0]) * (Z[2] - Z[0]) - (X[2] - X[0]) * (Z[1] - Z[0]); if (ab(D) < 1e-6) continue; const int x0 = (int)-fl(-lo(X[0], lo(X[1], X[2]))), x1 = (int)fl(hi(X[0], hi(X[1], X[2]))), y0 = (int)-fl(-lo(Z[0], lo(Z[1], Z[2]))), y1 = (int)fl(hi(Z[0], hi(Z[1], Z[2])));
    for (int y = y0; y <= y1; y++) for (int x = x0; x <= x1; x++) { const double u = ((x - X[0]) * (Z[2] - Z[0]) - (X[2] - X[0]) * (y - Z[0])) / D, v = ((X[1] - X[0]) * (y - Z[0]) - (x - X[0]) * (Z[1] - Z[0])) / D; if (u >= 0 && v >= 0 && u + v <= 1) at(x, y); } }
  for (int pass = 0; pass < 4; pass++) { float* c = azero<float>(n * n); const int s = pass & 1 ? n : 1; for (int j = 1; j < n - 1; j++) for (int i = 1; i < n - 1; i++) { const int o = j * n + i; c[o] = (a[o - s] + a[o] + a[o + s]) / 3; } a = c; } // (a 3-texel box along each axis, twice)
  u8* out = azero<u8>(n * n * 4); for (int i = 0; i < n * n; i++) out[i * 4 + 3] = (u8)(a[i] * 255 + 0.5f); return out;
}
// what the hangar asks of it (kern/yard.h), answered where it was asked from: w. W_RAY: from w along w + 3 -> where it meets it (3), its skin's way there (3), and which part's, 1 more than that (0: nothing met); W_BOX: a part's box, or all of it (-1);
// W_STAND: what a launch stand is sized by, stood as w has it (Stood; 0: there's nothing to stand); W_TOP: where the node a part begins with is (0: it has none);
// W_LOW: its lowest point near its middle line: from [how far off that, from where to where along it; how many parts don't count, and which] -> how high, how far along (0: none)
namespace build { static int solidDo(const Vehicle& V, int what, int part, double* w) {
  switch (what) {
    case W_RAY: { const Met* m = vehicleRay(&V, w, w + 3); if (m->node < 0) return 0; memcpy(w, m->at, 48); return m->part + 1; }
    case W_BOX: memcpy(w, vehicleBox(&V, part), 48); return 1;
    case W_STAND: { const Stood* s = vehicleStand(&V, w); if (!s) return 0; memcpy(w, s, sizeof *s); return 1; }
    case W_TOP: { const int k = part >= 0 && part < V.P.n ? V.P.p[part].first : -1; if (k < 0) return 0; memcpy(w, V.N.p[k].W, 128); return 1; }
    case W_LOW: { const double none[3] = {0, 0, 0}, wide = w[0], z0 = w[1], z1 = w[2]; const Soup* S = soup(V, none, -1); const int n = (int)w[3]; float y = 0, z = 0; bool any = false; for (int t = 0; t < S->n; t++) { const int of = V.N.p[S->node[t]].part; bool out = false; for (int k = 0; k < n; k++) out |= (int)w[4 + k] == of; if (out) continue; for (int e = 0; e < 3; e++) { const float* p = S->p + t * 9 + e * 3; if (ab((double)p[0]) < wide && p[2] > z0 && p[2] < z1 && (!any || p[1] < y)) { any = true; y = p[1]; z = p[2]; } } } w[0] = y; w[1] = z; return any; }
  } return 0;
} }
