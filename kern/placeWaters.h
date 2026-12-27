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
  const int all = P.n / 2 - o; int* h = mk<int>(T, all - m + 2); for (int k = 0; k <= all - m + 1; k++) h[k] = k ? m + k - 1 : 0; const Pt* D = (const Pt*)P.p + o; vil::Vec<u32> tr(T, 256); earcut(D, h, all - m + 1, tr); /* (a point inside: a hole of one) */
  for (u32 k = 0; k + 2 < tr.n; k += 3) { const u32 a = tr[k], b = tr[k + 1], c = tr[k + 2]; const bool up = (D[b].z - D[a].z) * (D[c].x - D[a].x) - (D[b].x - D[a].x) * (D[c].z - D[a].z) > 0; I.push(o + a); I.push(o + (up ? b : c)); I.push(o + (up ? c : b)); }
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
// streams and falls: over the baked layout's cliffs, where it draws them
void Making::waterways() {
  if (!drapes) { drapes = (Drapes*)halloc(sizeof(Drapes)); memset((void*)drapes, 0, sizeof *drapes); } const nature::PlaceData& P = *data; double fall[8 * 5]; int nf = 0; bool on = false; const double D = 3.141592653589793 / 180, ER = 6371008.8, th = P.north * D;
  ::Json J(nature::LOOKS); J.obj([&](::Json::Str id) { if (!id.is(P.id)) { J.skip(); return; } J.obj([&](::Json::Str what) { if (what.is("streams")) on = true; if (!what.is("falls")) { J.skip(); return; }
    J.arr([&] { double lat = 0, lon = 0, w = 6, most = 1e4, r = 200; J.obj([&](::Json::Str k) { double* v = k.is("lat") ? &lat : k.is("lon") ? &lon : k.is("w") ? &w : k.is("max") ? &most : k.is("r") ? &r : 0; if (v) *v = J.num(); else J.skip(); });
      const double E = (lon - P.lon0) * D * ER * fcos(P.lat0 * D), N = (lat - P.lat0) * D * ER; if (nf < 8) { const double v[5] = {E * fcos(th) - N * fsin(th), -(E * fsin(th) + N * fcos(th)), r, most, w}; memcpy(fall + nf++ * 5, v, 40); } }); }); }); if (J.bad) __builtin_trap();
  areset(); spill::L = {}; if (lay && lay->cl.lv) { const auto& c = lay->cl; const double d[4] = {c.x0, c.z0, c.f, c.q}; spill::spillLift(d, c.n, c.sub, c.K, c.D); }
  if (nf) { spill::falls(fall, nf); drapes->spilt(Drapes::FALLS); } if (on && P.streams.end.n) { spill::streams(P.streams.d.p, P.streams.end.p, P.streams.end.n); drapes->spilt(Drapes::STREAMS); } atrim();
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
