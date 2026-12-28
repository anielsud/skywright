// What a place's old roads left behind them, for a place that has the new ground's squares and none of the old roads left (placeOpen.h SIDE; tools/bake/roadside.mjs makes it, tools/bake/SQUARES.md says why): the game
// opens this instead of the network (net.bin.gz), the mapped roads (roads.bin.gz) and the baked layout.
//   roadside.bin.gz  u32 header length, JSON { v, key, tiers: [[N, R, points of the coarse grid, of the fine one] ...], houses: [how many at each quality], roads, points, up, plazas, corners, start: [x, z, facing x, z, lane, distance] or null }, then one after another,
//                    each made up to 4 bytes:
//     ground    for each of `tiers` (by the grids' sizes: two qualities with the same grids share one), the coarse grid's points the roads had levelled, then the fine one's: how many more than the last one's (u32 each), their heights (f32 each).
//               Every other point is the natural ground's, off the water's level as ever (Making::beside)
//     houses    for each quality, those with a corner on a road's own surface, which said more than a grid can: which (u32, in the order of the place's), the ground's lowest and highest at their corners (two f64 each)
//     streets   of each road: how many points it has (u16), how wide it is (u16, cm), what it is (u8: SHUT, END0 ...); then their points, x then z, whole cm, each how much more than the one before it (3 bytes, the low ones of all first);
//               and the points a stretch begins at that is no street on the ground, up on a deck or in a tube (up, u32)
//     plazas    of each: its class and what it is paved with (u8 each), how many corners it has (u32 each), then all their x, all their z (f32)
//     city      only of a city (the header's `city`: for each of `tiers`, [cells a side of the grid of its open ground, how many of its points a street had levelled]): for each, how many more than the last one's (u32), their heights, how much each is street (f32 each).
//               Every other point has the fine grid's height and is no street. A city's streets are here only where something asks for them: out of its own squares, which know their roads themselves, and about the airfield; so its roads may have gaps
#pragma once
#include "placeExtra.h"
struct Roadside {
  enum : u8 { SHUT = 1, END0 = 2, END1 = 4, FREE = 8 }; // (a ring; a dead end at its first point, its last; no house keeps back from it: a path, a railway)
  struct Tier { i32 N, R, n[2]; const u32* at[2]; const float* y[2]; i32 dR, nc; const u32* cat; const float *cy, *ct; }; struct Feet { i32 n; const u32 *house, *y; };
  u8* b; bool on, starts, city; char key[200]; Tier t[4]; Feet feet[4]; i32 nt, R, P, up, plazas, corners; const u16 *n, *wide; const u8 *how, *px, *pz, *cls, *surf; const u32 *off, *count; const float *cx, *cz; double start[6];
  void free() { hfree(b); memset((void*)this, 0, sizeof *this); }
  static double cm(const u8* p, i32 all, i32 i, i32& last) { last += (i32)((u32)p[i] << 8 | (u32)p[all + i] << 16 | (u32)p[all * 2 + i] << 24) >> 8; return last / 100.0; }
  bool open(u8* z, u32 m, Why S) {
    free(); Packed f; if (!f.open(z, m) || !f.all() || f.size < 8) { f.free(); return S.no("damaged or cut short"); } const u32 size = f.size; b = f.taken(); const auto bad = [&](const char* s) { free(); return S.no(s); }; const u32 len = Packed::word(b); if (len > size - 4 || len & 3) return bad("damaged"); double v = -1; int ns = 0, got = 0, nc = 0;
    Json J(b + 4, len); const auto count_ = [&](i32& o) { const double a = J.num(); if (!(a >= 0 && a <= 1e7 && a == fl(a))) J.fail(); else o = (i32)a; got++; };
    J.obj([&](Json::Str k) {
      if (k.is("v")) v = J.num(); else if (k.is("key")) { const Json::Str s = J.str(); u32 i = 0; for (; i < s.n && i < 199; i++) key[i] = (char)s.p[i]; key[i] = 0; } else if (k.is("roads")) count_(R); else if (k.is("points")) count_(P); else if (k.is("up")) count_(up); else if (k.is("plazas")) count_(plazas); else if (k.is("corners")) count_(corners);
      else if (k.is("tiers")) J.arr([&] { if (nt == 4) { J.fail(); return; } Tier& o = t[nt++]; i32* const w[4] = {&o.N, &o.R, o.n, o.n + 1}; int i = 0; J.arr([&] { if (i < 4) count_(*w[i]); else J.skip(); i++; }); if (i != 4) J.fail(); got -= 4; });
      else if (k.is("city")) { int q = 0; city = true; J.arr([&] { if (q == 4) { J.fail(); return; } Tier& o = t[q++]; i32* const w[2] = {&o.dR, &o.nc}; int i = 0; J.arr([&] { if (i < 2) count_(*w[i]); else J.skip(); i++; }); if (i != 2) J.fail(); got -= 2; }); nc = q; }
      else if (k.is("houses")) { int i = 0; J.arr([&] { if (i < 4) count_(feet[i].n); else J.skip(); i++; }); if (i != 4) J.fail(); got -= 3; }
      else if (k.is("start")) { if (!J.null()) J.arr([&] { const double a = J.num(); if (ns < 6) start[ns] = a; ns++; }); } else J.skip(); });
    if (!J.done() || got != 6 || (ns && ns != 6) || (city && nc != nt)) return bad("not what roads left"); if (v != 1) return bad("of another format than this game reads"); starts = ns == 6;
    u64 o = 4 + len; const auto part = [&](auto*& p, u64 n_) { p = (__typeof__(p))(b + (o > size ? 0 : o)); o += (n_ * sizeof(*p) + 3) & ~3ull; };
    for (int k = 0; k < nt; k++) { for (int g = 0; g < 2; g++) { part(t[k].at[g], t[k].n[g]); part(t[k].y[g], t[k].n[g]); } }
    for (Feet& q : feet) { part(q.house, q.n); part(q.y, (u64)q.n * 4); } part(n, R); part(wide, R); part(how, R); part(px, (u64)P * 3); part(pz, (u64)P * 3); part(off, up); part(cls, plazas); part(surf, plazas); part(count, plazas); part(cx, corners); part(cz, corners); if (city) for (int k = 0; k < nt; k++) { part(t[k].cat, t[k].nc); part(t[k].cy, t[k].nc); part(t[k].ct, t[k].nc); }
    if (o != size) return bad("cut short"); u64 all = 0, ring = 0; for (int k = 0; k < R; k++) all += n[k]; for (int k = 0; k < plazas; k++) { ring += count[k]; if (!count[k]) return bad("damaged"); } if (all != (u64)P || ring != (u64)corners) return bad("damaged");
    for (int k = 0; k < nt; k++) for (int g = 0; g < 2; g++) { const u64 w = (u64)(g ? t[k].R : t[k].N) + 1; u64 i = 0; for (int q = 0; q < t[k].n[g]; q++) i += t[k].at[g][q]; if (t[k].n[g] && i >= w * w) return bad("damaged"); }
    if (city) for (int k = 0; k < nt; k++) { const u64 w = (u64)t[k].dR + 1; u64 i = 0; for (int q = 0; q < t[k].nc; q++) i += t[k].cat[q]; if (!t[k].dR || t[k].R % t[k].dR || (t[k].nc && i >= w * w)) return bad("damaged"); } on = true; return true;
  }
  const Tier* of(i32 N, i32 R_) const { for (int k = 0; k < nt; k++) if (t[k].N == N && t[k].R == R_) return t + k; return 0; }
  // the heights the roads had levelled laid over a grid (q: 0 the coarse one, 1 the fine)
  static void lay(const Tier& T, int q, float* H) { u32 i = 0; for (int k = 0; k < T.n[q]; k++) H[i += T.at[q][k]] = T.y[q][k]; }
  // every point, road after road: f(road, x, z)
  template <class F> void points(F f) const { i32 x = 0, z = 0; for (int k = 0, i = 0; k < R; k++) for (int e = i + n[k]; i < e; i++) { const double X = cm(px, P, i, x), Z = cm(pz, P, i, z); f(k, X, Z); } }
};
