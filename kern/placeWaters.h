// What of a place's map lies on a World's ground as shapes of its own: its rivers and streams and its big waterfalls (spill.h), its lakes above the World's water, the river far above it and the cable cars'
// lines (scenery.h), each worked out once, as the World is built, and drawn from where it lies, from the lines osm.json has (placeData.h) and the falls the place is given (looks.h)
#pragma once
#include "placeSteps.h"
#include "spill.h"
#include "stood.h"
#include "earfull.h"
namespace game {
// the lakes: each outline's own points, then points inside it every STEP m at least, MOST a lake at the most (they carry the depth: the outline alone made every pond a 0 m shallow, all sand and foam), and all of them cut
// into triangles; MURK: the depth the water is drawn with per metre of real depth (a city's pond is silty: its bed gone within a metre or two of the shore)
namespace lakes { using namespace vil;
static constexpr double STEP = 12, MOST = 1500, MURK = 3;
// the lake's triangles: its outline's, cut ear by ear, and each point inside put into the one it lies in; and of each two with a side in common the other diagonal wherever that is the better one (Delaunay). (Ear cutting with the
// points inside as holes left nine tenths of the water to long thin triangles, and the depth between their corners lay across it in dark bands: #1069)
struct Even { const Pt* D; vil::Vec<u32> t; vil::Vec<i32> N, todo; // (three corners a triangle, all turned the same way; N: a side, from its corner to the next, as the other triangle has it, -1: none)
  Even(const Pt* D_, u32 n) : D(D_), t(T, n * 6 + 64), N(T, n * 6 + 64), todo(T, 256) {}
  static i32 next(i32 s) { return s / 3 * 3 + (s + 1) % 3; }
  static double turn(const Pt& A, const Pt& B, const Pt& C) { return (B.z - A.z) * (C.x - A.x) - (B.x - A.x) * (C.z - A.z); }
  void join(i32 s, i32 r) { N.p[s] = r; if (r >= 0) N.p[r] = s; }
  void outline(const vil::Vec<u32>& tr) {
    double way = 0; for (u32 k = 0; k + 2 < tr.n; k += 3) way += turn(D[tr.p[k]], D[tr.p[k + 1]], D[tr.p[k + 2]]); for (u32 k = 0; k + 2 < tr.n; k += 3) { t.push(tr.p[k]); t.push(tr.p[k + (way > 0 ? 1 : 2)]); t.push(tr.p[k + (way > 0 ? 2 : 1)]); }
    struct Side { u32 a, b; i32 at; }; const i32 n = (i32)t.n; u32 cap = 16; while (cap < (u32)n * 2) cap *= 2; Side* H = mk<Side>(T, cap); for (u32 k = 0; k < cap; k++) H[k].at = -1;
    for (i32 s = 0; s < n; s++) { const u32 a = t.p[s], b = t.p[next(s)]; N.push(-1); u32 h = ((a < b ? a : b) * 2654435761u ^ (a < b ? b : a) * 40503u) & (cap - 1); while (H[h].at >= 0 && !(H[h].a == b && H[h].b == a)) h = (h + 1) & (cap - 1);
      if (H[h].at < 0) H[h] = {a, b, s}; else if (N.p[H[h].at] < 0) { join(s, H[h].at); todo.push(s); } }
    settle();
  }
  void settle() {
    for (i32 most = (i32)t.n * 40; todo.n && most > 0; most--) { const i32 s = todo.p[--todo.n], r = N.p[s]; if (r < 0) continue; const i32 s1 = next(s), s2 = next(s1), r1 = next(r), r2 = next(r1); const u32 a = t.p[s], b = t.p[s1], c = t.p[s2], d = t.p[r2]; /* (a to b in common: c on one side of it, d on the other) */
      if (!(turn(D[c], D[a], D[d]) > 1e-6 && turn(D[d], D[b], D[c]) > 1e-6)) continue; const auto wide = [&](u32 p) { const double ux = D[a].x - D[p].x, uz = D[a].z - D[p].z, vx = D[b].x - D[p].x, vz = D[b].z - D[p].z; return (ux * vx + uz * vz) / hi(1e-9, ab(ux * vz - uz * vx)); }; /* (the angle at p, its cotangent) */
      if (wide(c) + wide(d) > -1e-6) continue; const i32 bc = N.p[s1], ad = N.p[r1]; t.p[s1] = d; t.p[r1] = c; join(s, ad); join(r, bc); join(s1, r1); todo.push(s); todo.push(r); todo.push(s2); todo.push(r2); } // (a d c; b c d)
    todo.n = 0;
  }
  bool holds(i32 k, const Pt& q, int& out) const { double least = -1e-9; out = -1; for (int e = 0; e < 3; e++) { const double v = turn(D[t.p[k * 3 + e]], D[t.p[k * 3 + (e + 1) % 3]], q); if (v < least) { least = v; out = e; } } return out < 0; }
  i32 near = 0;
  void put(u32 q) { const Pt& Q = D[q]; i32 k = near, n = (i32)t.n / 3; int e; bool in = false; if (!n) return;
    for (int step = 0; step < 400; step++) { if ((in = holds(k, Q, e))) break; const i32 r = N.p[k * 3 + e]; if (r < 0) break; k = r / 3; } if (!in) for (k = 0; k < n; k++) if ((in = holds(k, Q, e))) break; if (!in) return; // (walked to from the last one; round a bay that fails)
    const i32 s = k * 3; const u32 a = t.p[s], b = t.p[s + 1], c = t.p[s + 2]; const i32 nb = N.p[s + 1], nc = N.p[s + 2], o = (i32)t.n; const u32 more[6] = {b, c, q, c, a, q}; for (const u32 v : more) { t.push(v); N.push(-1); } t.p[s + 2] = q; // (a b q; b c q; c a q)
    join(o, nb); join(o + 3, nc); join(s + 1, o + 2); join(o + 1, o + 5); join(o + 4, s + 2); todo.push(s); todo.push(o); todo.push(o + 3); settle(); near = k; }
};
static void cut(const Pt* R, int m, Row<double>& P, Row<u32>& I) {
  T.reset(); const int o = P.n / 2; if (m > 2 && R[0].x == R[m - 1].x && R[0].z == R[m - 1].z) m--; if (m < 3) return;
  double x0 = INF, z0 = INF, x1 = -INF, z1 = -INF; for (int k = 0; k < m; k++) { x0 = lo(x0, R[k].x); x1 = hi(x1, R[k].x); z0 = lo(z0, R[k].z); z1 = hi(z1, R[k].z); P.push(R[k].x); P.push(R[k].z); }
  const double sp = hi(STEP, sq((x1 - x0) * (z1 - z0) / MOST)), r = sp * 0.35; double* X = mk<double>(T, m); int* E = mk<int>(T, m);
  for (double z = z0 + sp / 2; z < z1; z += sp) { int nx = 0, ne = 0; // (this row's crossings of the outline, and the edges within r of it)
    for (int i = 0, j = m - 1; i < m; j = i++) { const Pt &a = R[i], &b = R[j]; if ((a.z > z) != (b.z > z)) X[nx++] = ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x; if (!((a.z - z > r && b.z - z > r) || (a.z - z < -r && b.z - z < -r))) E[ne++] = i; }
    for (double x = x0 + sp / 2; x < x1; x += sp) { bool in = false; for (int k = 0; k < nx; k++) in ^= x < X[k]; if (!in) continue;
      for (int k = 0; k < ne; k++) { const int i = E[k]; const Pt &a = R[i ? i - 1 : m - 1], &b = R[i]; const double ax = a.x - x, az = a.z - z, bx = b.x - x, bz = b.z - z; if ((ax > r && bx > r) || (ax < -r && bx < -r)) continue;
        const double dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz, t = hi(0, lo(1, -(ax * dx + az * dz) / (L ? L : 1))), u = ax + dx * t, v = az + dz * t; if (u * u + v * v <= r * r) { in = false; break; } }
      if (in) { P.push(x); P.push(z); } } }
  const int all = P.n / 2 - o, two[2] = {0, m}; const Pt* D = (const Pt*)P.p + o; vil::Vec<u32> tr(T, 256); earcut(D, two, 1, tr); Even E2(D, (u32)all); E2.outline(tr); for (int k = m; k < all; k++) E2.put((u32)k); for (u32 k = 0; k < E2.t.n; k++) I.push(o + E2.t.p[k]);
}
}
// each as what draws it reads it (waters.h Spilt, Sea; stood.h Given; sited.h), there as long as the World is. wet: the rivers and streams, the falls; at: ten numbers a fall that was found (spill.h fall);
// lake: Sea::open's six numbers; river: with its box and its middle and reach (ball); cable: two points a piece
struct Drapes {
  enum { STREAMS, FALLS }; Spilt wet[2]; bool has[2]; double* at; i32 nAt, nRiver, nCable; double lake[6], ball[4]; Given river; float box[6]; float* cable;
  void dry(int k) { Spilt& o = wet[k]; hfree(o.pos); hfree(o.st); hfree(o.more); hfree(o.ix); o = {}; has[k] = false; if (k) { hfree(at); at = 0; nAt = 0; } }
  void drain() { for (int k = 2; k < 5; k++) hfree((void*)(uptr)lake[k]); memset(lake, 0, sizeof lake); }
  void bank() { const double v[4] = {river.pos, river.nor, river.uv, river.ix}; for (const double p : v) hfree((void*)(uptr)p); river = {}; nRiver = 0; }
  void spilt(int k) {
    const spill::Made& R = spill::R; const auto& e = k ? R.puff : R.dir; const auto kept = [](const auto& v) { auto* p = v.p; const u32 b = (u32)v.n * (u32)sizeof *p; p = (decltype(p))halloc(b + 4); memcpy(p, v.p, b); return p; };
    dry(k); wet[k] = {kept(R.pos), kept(R.st), kept(e), kept(R.idx), R.pos.n / 3, e.n, R.idx.n, R.nRiver}; has[k] = true; if (k) { at = (double*)halloc(R.at.n * 8 + 8); nAt = R.at.n; for (int i = 0; i < nAt; i++) at[i] = R.at.p[i]; }
  }
};
// streams and falls: over the place's cliffs, where it draws them
void Making::waterways() {
  if (!drapes) { drapes = (Drapes*)halloc(sizeof(Drapes)); memset((void*)drapes, 0, sizeof *drapes); } const nature::PlaceData& P = *data; double fall[8 * 5]; int nf = 0; bool on = false; const double D = 3.141592653589793 / 180, ER = 6371008.8, th = P.north * D;
  ::Json J(nature::LOOKS); J.obj([&](::Json::Str id) { if (!id.is(P.id)) { J.skip(); return; } J.obj([&](::Json::Str what) { if (what.is("streams")) on = true; if (!what.is("falls")) { J.skip(); return; }
    J.arr([&] { double lat = 0, lon = 0, w = 6, most = 1e4, r = 200; J.obj([&](::Json::Str k) { double* v = k.is("lat") ? &lat : k.is("lon") ? &lon : k.is("w") ? &w : k.is("max") ? &most : k.is("r") ? &r : 0; if (v) *v = J.num(); else J.skip(); });
      const double E = (lon - P.lon0) * D * ER * fcos(P.lat0 * D), N = (lat - P.lat0) * D * ER; if (nf < 8) { const double v[5] = {E * fcos(th) - N * fsin(th), -(E * fsin(th) + N * fcos(th)), r, most, w}; memcpy(fall + nf++ * 5, v, 40); } }); }); }); if (J.bad) __builtin_trap();
  areset();
  if (nf) { spill::falls(fall, nf); drapes->spilt(Drapes::FALLS); } if (on && P.streams.end.n) { spill::streams(P.streams.d.p, P.streams.end.p, P.streams.end.n, P.beds.d.p, P.beds.end.p, P.beds.end.n, P.brooks.d.p, P.brooks.end.p, P.brooks.end.n); drapes->spilt(Drapes::STREAMS); } atrim();
}
// the lakes above the World's water level (the valley lakes at its level are its water): flat, at their own level, a little over it, the depth under each point by the ground as it lies, the roads' and the layout's
void Making::ponds() {
  const nature::Lines& L = data->lakes; Row<double> P = {}; Row<u32> I = {}; Row<float> pos = {}, dep = {}; if (!drapes) waterways();
  for (int l = 0, i = 0; l < L.end.n; i = L.end.p[l++]) { const int was = P.n; lakes::cut((const lakes::Pt*)(L.d.p + i + 1), (L.end.p[l] - i - 1) / 2, P, I); const double y = L.d.p[i]; for (int k = was; k < P.n; k += 2) { pos.push((float)P.p[k]); pos.push((float)(y + 0.05)); pos.push((float)P.p[k + 1]); dep.push((float)(hi(0, y - gridAt(P.p[k], P.p[k + 1])) * lakes::MURK)); } }
  hfree(P.p); drapes->drain(); const double v[6] = {(double)dep.n, (double)I.n, (double)(uptr)pos.p, (double)(uptr)dep.p, (double)(uptr)I.p, data->spot.city ? 1. : 0.}; memcpy(drapes->lake, v, sizeof v);
}
// the river far above the World's water (the Colorado): a ribbon on the baked downhill surface; and the cable cars', gondolas' and chair lifts' lines, sagging between their stations
void Making::lines() {
  const nature::PlaceData& P = *data; const int n = P.river.n / 4; if (!drapes) waterways(); Drapes& D = *drapes; D.bank();
  if (P.riverEnd.n) { areset(); i32* c = anew<i32>(P.riverEnd.n); int q = 0; for (int r = 0; r < P.riverEnd.n; r++) { c[r] = P.riverEnd.p[r] - (r ? P.riverEnd.p[r - 1] : 0); q += (c[r] - 1) * 6; }
    float *pos = (float*)halloc(n * 24), *uv = (float*)halloc(n * 16), *nor = (float*)halloc(n * 24), *b = D.box; u32* ix = (u32*)halloc(q * 4); nature::river(P.river.p, c, P.riverEnd.n, pos, uv, nor, ix, D.ball); atrim(); D.nRiver = P.riverEnd.n;
    for (int a = 0; a < 3; a++) { b[a] = __builtin_inff(); b[a + 3] = -b[a]; } for (int i = 0; i < n * 2; i++) for (int a = 0; a < 3; a++) { const float v = pos[i * 3 + a]; if (v < b[a]) b[a] = v; if (v > b[a + 3]) b[a + 3] = v; }
    D.river = {(double)(n * 2), (double)q, narrow(ix, q, n * 2) == 4 ? 1. : 0., (double)(uptr)pos, (double)(uptr)nor, (double)(uptr)uv, 0, (double)(uptr)ix, (double)(uptr)D.box, 0}; }
  // (the towers the place's bridges' file has: x, z, the cables' height)
  Row<double> T = {}; if (const auto& B = P.more->bridges; B.f.out) { ::Json J(B.f.out + 8, B.len); J.obj([&](::Json::Str k) { if (!k.is("towers")) { J.skip(); return; } J.arr([&] { J.arr([&] { T.push(J.num()); }); }); }); }
  const auto mast = [&](double x, double z) { for (int k = 0; k + 2 < T.n; k += 3) if (ab(x - T.p[k]) < 1 && ab(z - T.p[k + 1]) < 1) return T.p[k + 2]; return __builtin_nan(""); };
  Row<float> o = {}; const nature::Lines& C = P.cables; for (int c = 0, i = 0; c < C.end.n; i = C.end.p[c++]) nature::cable((int)C.d.p[i], C.d.p + i + 1, C.end.p[c] - i - 1, o, gridAt, mast); hfree(T.p); hfree(D.cable); D.cable = o.p; D.nCable = o.n / 3;
}
void Making::overWater() { ponds(); lines(); }
}
// where they are, for who has them drawn (0: none here): the streams, the falls (Spilt), the falls' numbers and how many, the lakes' six, the river, its ball, the cables' points and how many
EX(plLaid) const double* plLaid() {
  static double o[9]; const game::Drapes* S = game::theMaking().drapes; memset(o, 0, sizeof o); if (!S) return o; const auto at = [](bool is, const void* p) { return is ? (double)(uptr)p : 0; };
  const double v[9] = {at(S->has[0], S->wet), at(S->has[1], S->wet + 1), (double)(uptr)S->at, (double)S->nAt, at(S->lake[1] > 0, S->lake), at(S->nRiver > 0, &S->river), (double)(uptr)S->ball, (double)(uptr)S->cable, (double)S->nCable}; memcpy(o, v, sizeof o); return o;
}
// (the tests': made again; map: of this osm.json instead of the place's own, which is told the same way after)
EX(plDrapes) void plDrapes(const u8* map, u32 n) { game::Making& m = game::theMaking(); if (map) { nature::InLand s; m.data->osm(map, n); } m.waterways(); m.overWater(); }
