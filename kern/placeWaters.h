// What of a place's map lies on a World's ground as shapes of its own: its rivers and streams and its big waterfalls (spill.h), its lakes above the World's water, the river far above it and the cable cars'
// lines (scenery.h), each worked out once, as the World is built, from the lines osm.json has (placeData.h) and the falls the place is given (looks.h)
#pragma once
#include "placeSteps.h"
#include "spill.h"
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
// a shape's arrays: its points, what else each has (one or two lists), its triangles, and numbers of its own
struct Drape { float *pos, *with, *more; u32* idx; double* nums; i32 nPos, nWith, nMore, nIdx, nNums, first; void let() { hfree(pos); hfree(with); hfree(more); hfree(idx); hfree(nums); memset((void*)this, 0, sizeof *this); } }; // (first: how many corners come first: the rivers', before the streams')
struct Drapes { enum { STREAMS, FALLS, LAKES, RIVER, CABLES, N }; Drape s[N]; };
template <class X> static X* laid(const X* p, int n) { X* q = (X*)halloc((n ? n : 1) * sizeof(X)); memcpy(q, p, n * sizeof(X)); return q; }
static void spilt(Drape& o) { const spill::Made& R = spill::R; const auto& e = R.puff.n ? R.puff : R.dir; double* at = (double*)halloc(R.at.n * 8 + 8); for (int k = 0; k < R.at.n; k++) at[k] = R.at.p[k]; o.let(); o = {laid(R.pos.p, R.pos.n), laid(R.st.p, R.st.n), laid(e.p, e.n), laid(R.idx.p, R.idx.n), at, R.pos.n, R.st.n, e.n, R.idx.n, R.at.n, R.nRiver}; }
// streams and falls: over the baked layout's cliffs, where it draws them
void Making::waterways() {
  if (!drapes) { drapes = (Drapes*)halloc(sizeof(Drapes)); memset((void*)drapes, 0, sizeof *drapes); } const nature::PlaceData& P = *data; double fall[8 * 5]; int nf = 0; bool on = false; const double D = 3.141592653589793 / 180, ER = 6371008.8, th = P.north * D;
  ::Json J(nature::LOOKS); J.obj([&](::Json::Str id) { if (!id.is(P.id)) { J.skip(); return; } J.obj([&](::Json::Str what) { if (what.is("streams")) on = true; if (!what.is("falls")) { J.skip(); return; }
    J.arr([&] { double lat = 0, lon = 0, w = 6, most = 1e4, r = 200; J.obj([&](::Json::Str k) { double* v = k.is("lat") ? &lat : k.is("lon") ? &lon : k.is("w") ? &w : k.is("max") ? &most : k.is("r") ? &r : 0; if (v) *v = J.num(); else J.skip(); });
      const double E = (lon - P.lon0) * D * ER * fcos(P.lat0 * D), N = (lat - P.lat0) * D * ER; if (nf < 8) { const double v[5] = {E * fcos(th) - N * fsin(th), -(E * fsin(th) + N * fcos(th)), r, most, w}; memcpy(fall + nf++ * 5, v, 40); } }); }); }); if (J.bad) __builtin_trap();
  areset(); spill::L = {}; if (lay && lay->cl.lv) { const auto& c = lay->cl; const double d[4] = {c.x0, c.z0, c.f, c.q}; spill::spillLift(d, c.n, c.sub, c.K, c.D); }
  if (nf) { spill::falls(fall, nf); spilt(drapes->s[Drapes::FALLS]); } if (on && P.streams.end.n) { spill::streams(P.streams.d.p, P.streams.end.p, P.streams.end.n); spilt(drapes->s[Drapes::STREAMS]); } atrim();
}
// the lakes above the World's water level (the valley lakes at its level are its water): flat, at their own level, a little over it, the depth under each point by the ground as it lies, the roads' and the layout's
void Making::ponds() {
  const nature::Lines& L = data->lakes; Row<double> P = {}; Row<u32> I = {}; Row<float> pos = {}, dep = {}; if (!drapes) waterways();
  for (int l = 0, i = 0; l < L.end.n; i = L.end.p[l++]) { const int was = P.n; lakes::cut((const lakes::Pt*)(L.d.p + i + 1), (L.end.p[l] - i - 1) / 2, P, I); const double y = L.d.p[i]; for (int k = was; k < P.n; k += 2) { pos.push((float)P.p[k]); pos.push((float)(y + 0.05)); pos.push((float)P.p[k + 1]); dep.push((float)(hi(0, y - gridAt(P.p[k], P.p[k + 1])) * lakes::MURK)); } }
  hfree(P.p); drapes->s[Drapes::LAKES].let(); drapes->s[Drapes::LAKES] = {pos.p, dep.p, 0, I.p, 0, pos.n, dep.n, 0, I.n, 0, 0};
}
// the river far above the World's water (the Colorado): a ribbon on the baked downhill surface; and the cable cars', gondolas' and chair lifts' lines, sagging between their stations
void Making::lines() {
  const nature::PlaceData& P = *data; const int n = P.river.n / 4; if (!drapes) waterways();
  if (P.riverEnd.n) { Drape& s = drapes->s[Drapes::RIVER]; s.let(); areset(); i32* c = anew<i32>(P.riverEnd.n); int q = 0; for (int r = 0; r < P.riverEnd.n; r++) { c[r] = P.riverEnd.p[r] - (r ? P.riverEnd.p[r - 1] : 0); q += (c[r] - 1) * 6; }
    s = {(float*)halloc(n * 24), (float*)halloc(n * 16), (float*)halloc(n * 24), (u32*)halloc(q * 4), (double*)halloc(32), n * 6, n * 4, n * 6, q, 4, 0}; nature::river(P.river.p, c, P.riverEnd.n, s.pos, s.with, s.more, s.idx, s.nums); atrim(); }
  Row<float> o = {}; const nature::Lines& C = P.cables; for (int c = 0, i = 0; c < C.end.n; i = C.end.p[c++]) nature::cable((int)C.d.p[i], C.d.p + i + 1, C.end.p[c] - i - 1, o, gridAt); drapes->s[Drapes::CABLES].let(); drapes->s[Drapes::CABLES] = {o.p, 0, 0, 0, 0, o.n, 0, 0, 0, 0, 0};
}
void Making::overWater() { ponds(); lines(); }
}
// one of them (Drapes): where its five arrays are (points, with, more, triangles, numbers), then how long each is, then `first`; and once the page has its copy, its memory given back
EX(plDrape) const uptr* plDrape(int k) { static uptr o[11]; const game::Drapes* S = game::theMaking().drapes; if (!S) { memset(o, 0, sizeof o); return o; } const game::Drape& s = S->s[k]; const uptr v[11] = {(uptr)s.pos, (uptr)s.with, (uptr)s.more, (uptr)s.idx, (uptr)s.nums, (uptr)s.nPos, (uptr)s.nWith, (uptr)s.nMore, (uptr)s.nIdx, (uptr)s.nNums, (uptr)s.first}; memcpy(o, v, sizeof o); return o; }
EX(plDrapeLet) void plDrapeLet(int k) { game::theMaking().drapes->s[k].let(); }
// (the tests': made again; map: of this osm.json instead of the place's own, which is told the same way after)
EX(plDrapes) void plDrapes(const u8* map, u32 n) { game::Making& m = game::theMaking(); if (map) { nature::InLand s; m.data->osm(map, n); } m.waterways(); m.overWater(); }
