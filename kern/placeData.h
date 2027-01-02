// A real place's own data (assets/real/<id>/, baked by tools/realworld/bake.py), opened here from its files as they are stored, and kept for the session: the World is built from it, again and again.
// The page fetches a file when asked (pdWant), hands its bytes over (fileRoom, pdTake), and has the browser decode the two photographs (pdPhoto); then the place is whole (pdReady).
//   meta.json    where it is, its two nested squares: a detailed one round the airport, a coarse one out to the haze
//   hi.bin.gz, far.bin.gz   their heights: u16 a sample, (h + 200) * 8, each the difference from the one before it along its row
//   fine.bin.gz  the measured ground's finer residuals, where meta names it (#603)
//   cover.png    what the ground is: 0 nothing grows (buildings, roads, water; in a city all but the parks), else how wooded, 1..255
//   osm.json     what OpenStreetMap has there: here its rivers far above the World's water, its towns, where a seaplane starts
//   geo.bin      the coarse tiles of the land past the squares, as their hosts serve them (geo.h)
// Every file is checked as it is opened: one that is cut short, damaged or says what can't be is refused, by name (pdWhy), never read past its end.
#pragma once
#include "json.h"
#include "packed.h"
#include "places.h"
#include "airportPlan.h"

// its plazas (roadside.h): outlines, counter-clockwise in x, z, their class and what they are paved with. All but start lies in that file's bytes
struct Plazas {
  i32 n; u32* start; const u32* count; const u8 *cls, *surf; const float *x, *z;
  void given(i32 m, const u32* count_, const u8* cls_, const u8* surf_, const float* X, const float* Z) { hfree(start); start = (u32*)halloc((u32)m * 4 + 4); u32 at = 0; for (i32 k = 0; k < m; k++) { start[k] = at; at += count_[k]; } n = m; count = count_; cls = cls_; surf = surf_; x = X; z = Z; }
  void free() { hfree(start); start = 0; n = 0; }
};

// a row of heights: whole eighths of a metre over -200, each the difference from the one before it
static void heightRow(const u16* u, int n, float* H) {
  u16 a = 0; int i = 0; const v128_t e = wasm_f32x4_splat(0.125f), o = wasm_f32x4_splat(200);
    for (; i + 7 < n; i += 8) { v128_t v = wasm_v128_load(u + i); const v128_t z = wasm_i16x8_splat(0); v = wasm_i16x8_add(v, wasm_i16x8_shuffle(z, v, 0, 8, 9, 10, 11, 12, 13, 14)); v = wasm_i16x8_add(v, wasm_i16x8_shuffle(z, v, 0, 0, 8, 9, 10, 11, 12, 13)); v = wasm_i16x8_add(v, wasm_i16x8_shuffle(z, v, 0, 0, 0, 0, 8, 9, 10, 11)); v = wasm_i16x8_add(v, wasm_i16x8_splat(a)); a = wasm_u16x8_extract_lane(v, 7);
      wasm_v128_store(H + i, wasm_f32x4_sub(wasm_f32x4_mul(wasm_f32x4_convert_u32x4(wasm_u32x4_extend_low_u16x8(v)), e), o)); wasm_v128_store(H + i + 4, wasm_f32x4_sub(wasm_f32x4_mul(wasm_f32x4_convert_u32x4(wasm_u32x4_extend_high_u16x8(v)), e), o)); }
    for (; i < n; i++) { a = (u16)(a + u[i]); H[i] = (float)(a / 8.0 - 200); }
}
struct Stored; static Stored* storedNew(); static void storedEnd(Stored*); // (the rest of its files: placeOpen.h)
struct Town { double x, z, size; i32 name, len; }; // (name: where in names)
struct Lines { game::Row<double> d; game::Row<i32> end; void none() { d.n = end.n = 0; } void let() { hfree(d.p); hfree(end.p); } }; // (lists of numbers after each other, and where each ends)
// every mapped building outside a city, and the piers, as osm.json has them: what kern/village.h builds them from (a World's towns read them here)
struct Houses {
  game::Row<i16> head; game::Row<u32> start; game::Row<i32> pts, pier; game::Row<double> wide, ends; game::Row<u32> near, whose; i32 gx, gz, gw, gh; // (near, whose, gx ..: by 100 m cells, which outlines reach into each: close) (head: a building's kind, heights, levels, roof ... times 100, six each; pts: its outline, x, z in tenths of a metre, from start[k] to start[k + 1]; pier: an area or a walk, its first point in ends, how many; wide: how wide a walk is)
  void none() { head.n = start.n = pts.n = pier.n = wide.n = ends.n = near.n = whose.n = 0; start.push(0); } int n() const { return start.n - 1; }
  void house(Json& J) { int i = 0; J.arr([&] { if (i < 6) head.push((i16)(i32)jround(J.num() * 100)); else if (i == 6) J.arr([&] { pts.push((i32)jround(J.num() * 10)); }); else J.skip(); i++; }); if (i < 7 || pts.n & 1) J.fail(); start.push((u32)pts.n >> 1); }
  void walk(Json& J) { int i = 0, area = 0; double w = 0; const i32 a = ends.n; J.arr([&] { if (i == 0) { const char c = J.at(); area = c == 't' || c == 'f' ? J.yes() : J.num() != 0; } else if (i == 1) w = J.num(); else if (i == 2) J.arr([&] { ends.push(J.num()); }); else J.skip(); i++; }); if (i < 3 || (ends.n - a) & 1) { J.fail(); return; } const i32 v[3] = {area, a / 2, (ends.n - a) / 2}; for (i32 q : v) pier.push(q); wide.push(w); }
  // is x, z in a house or less than r m (CLOSE at most) from one's outline? (the cells are made the first time it is asked: in the place's memory)
  static constexpr int SIDE = 100; static constexpr double CLOSE = 5;
  void sortOut() {
    const int N = n(); i32 b[4] = {1 << 30, 1 << 30, -(1 << 30), -(1 << 30)}; const auto cells = [&](int k, i32* c) { if (start.p[k + 1] - start.p[k] < 3) return false; double x0 = INF, z0 = INF, x1 = -INF, z1 = -INF; for (u32 q = start.p[k]; q < start.p[k + 1]; q++) { const double x = pts.p[q * 2] / 10.0, z = pts.p[q * 2 + 1] / 10.0; x0 = lo(x0, x); x1 = hi(x1, x); z0 = lo(z0, z); z1 = hi(z1, z); } c[0] = (i32)fl((x0 - CLOSE) / SIDE); c[1] = (i32)fl((z0 - CLOSE) / SIDE); c[2] = (i32)fl((x1 + CLOSE) / SIDE); c[3] = (i32)fl((z1 + CLOSE) / SIDE); return true; };
    i32 c[4]; for (int k = 0; k < N; k++) if (cells(k, c)) for (int q = 0; q < 2; q++) { b[q] = c[q] < b[q] ? c[q] : b[q]; b[q + 2] = c[q + 2] > b[q + 2] ? c[q + 2] : b[q + 2]; }
    gx = b[0]; gz = b[1]; gw = b[2] < b[0] ? 0 : b[2] - b[0] + 1; gh = gw ? b[3] - b[1] + 1 : 0; near.n = whose.n = 0; for (int k = 0; k <= gw * gh; k++) near.push(0);
    for (int k = 0; k < N; k++) if (cells(k, c)) for (int j = c[1]; j <= c[3]; j++) for (int i = c[0]; i <= c[2]; i++) near.p[(j - gz) * gw + i - gx + 1]++; for (int k = 0; k < gw * gh; k++) near.p[k + 1] += near.p[k]; const u32 m = near.p[gw * gh]; for (u32 k = 0; k < m; k++) whose.push(0);
    for (int k = N; k--;) if (cells(k, c)) for (int j = c[1]; j <= c[3]; j++) for (int i = c[0]; i <= c[2]; i++) whose.p[--near.p[(j - gz) * gw + i - gx + 1]] = (u32)k; for (int k = 0; k < gw * gh; k++) near.p[k] = near.p[k + 1]; near.p[gw * gh] = m; /* (each cell's count ran down to where it begins) */
  }
  bool close(double x, double z, double r) const {
    const int i = (int)fl(x / SIDE) - gx, j = (int)fl(z / SIDE) - gz; if (i < 0 || j < 0 || i >= gw || j >= gh) return false; const u32 c = (u32)(j * gw + i);
    for (u32 e = near.p[c]; e < near.p[c + 1]; e++) { const u32 k = whose.p[e], s = start.p[k], m = start.p[k + 1] - s; bool in = false; for (u32 a = 0, b = m - 1; a < m; b = a++) {
      const double ax = pts.p[(s + a) * 2] / 10.0, az = pts.p[(s + a) * 2 + 1] / 10.0, bx = pts.p[(s + b) * 2] / 10.0, bz = pts.p[(s + b) * 2 + 1] / 10.0, ex = bx - ax, ez = bz - az, l = ex * ex + ez * ez, t = l > 0 ? clampd(((x - ax) * ex + (z - az) * ez) / l, 0, 1) : 0, u = ax + ex * t - x, v = az + ez * t - z;
      if (u * u + v * v < r * r) return true; if ((az > z) != (bz > z) && x < ex * (z - az) / ez + ax) in = !in; } if (in) return true; }
    return false;
  }
  void let() { hfree(head.p); hfree(start.p); hfree(pts.p); hfree(pier.p); hfree(wide.p); hfree(ends.p); hfree(near.p); hfree(whose.p); }
};
struct PlaceData {
  enum { META, HI, FAR, COVER, OSM, GEO, FINE, FILES, PHOTO_HI = FILES, PHOTO_FAR };
  static constexpr const char* NAME[FILES] = {"meta.json", "hi.bin.gz", "far.bin.gz", "cover.png", "osm.json", "geo.bin", ""}; // (the last: as meta names it)
  static constexpr double EDGE = 1500, BAND = 5000, LIFT = 100; // m: the detailed heights blend into the coarse ones over the last 1.5 km of their square; the coarse square's last 5 km fade into the streamed data; ground under this over a mountain lake's level is lifted off it (field.cpp lifted)
  char id[32]; Stored* more; Spot spot; char why[200]; u32 has; bool fineToo, riverStart; char fine[64]; // (has: a bit each file that is in)
  double lat0, lon0, north, water, metaWater /* (as meta.json says; NaN: it doesn't) */, sun[2], rs[2]; Place land; Photo photos[2]; float *H[2]; u8* px[2]; i16* fineW; i32* fineIx; u8* cover; i32 nCover;
  game::Row<double> river, rail; game::Row<i32> riverEnd, railEnd; game::Row<double> track; game::Row<i32> trackEnd; /* (every railway there is to see, those on bridges too: where each ends, twice over, and 1 more on a bridge) */ Lines streams, brooks, beds, lakes, cables; Houses houses; game::Row<Town> towns; game::Row<u8> names; Plazas plazas; game::Row<double> list; game::Row<float> rings; double out[16];

  bool no(const char* file, const char* what) { int n = 0; const char* L[3] = {file, ": ", what}; for (const char* s : L) while (*s && n < 198) why[n++] = *s++; why[n] = 0; return false; }
  const char* name(int k) const { return k == FINE ? fine : NAME[k]; }

  // where in the photographs' and the grids' memory a World's ground reads from (field.cpp Place): the same record for every World here, but for what each levels (level)
  bool meta(const u8* b, u32 n) {
    double sq2[2][4]; int got = 0, squares = 0; water = spot.water; metaWater = __builtin_nan(""); fineToo = false; fine[0] = 0; north = 0; sun[0] = 150; sun[1] = 55; Json J(b, n);
    J.obj([&](Json::Str k) {
      if (k.is("lat0")) lat0 = J.num(), got |= 1; else if (k.is("lon0")) lon0 = J.num(), got |= 2; else if (k.is("north")) north = J.num(); else if (k.is("water")) { if (!J.null()) water = metaWater = J.num(); }
      else if (k.is("hi") || k.is("far")) { const int q = k.is("far"); int in = 0; double* s = sq2[q]; J.obj([&](Json::Str a) { if (a.is("x0")) s[0] = J.num(), in |= 1; else if (a.is("z0")) s[1] = J.num(), in |= 2; else if (a.is("size")) s[2] = J.num(), in |= 4; else if (a.is("n")) s[3] = J.num(), in |= 8; else J.skip(); });
        if (in == 15 && s[2] > 0 && s[2] < 1e7 && ab(s[0]) < 1e7 && ab(s[1]) < 1e7 && s[3] >= 2 && s[3] <= 8192 && s[3] == fl(s[3])) squares |= 1 << q; }
      else if (k.is("fine")) { if (J.null()) return; const Json::Str s = J.str(); if (s.n > 60) { J.fail(); return; } for (u32 i = 0; i < s.n; i++) { if (!((s.p[i] | 32) >= 'a' && (s.p[i] | 32) <= 'z') && !(s.p[i] >= '0' && s.p[i] <= '9') && s.p[i] != '.' && s.p[i] != '_' && s.p[i] != '-') { J.fail(); return; } fine[i] = (char)s.p[i]; } fine[s.n] = 0; fineToo = s.n > 0; }
      else if (k.is("sun")) { int i = 0; J.arr([&] { const double a = J.num(); if (i < 2) sun[i++] = a; }); }
      else J.skip(); });
    if (!J.done() || got != 3 || squares != 3 || ab(lat0) > 90 || ab(lon0) > 360) return no(name(META), "not a place's description, or cut short");
    for (int q = 0; q < 2; q++) { const double* s = sq2[q]; Sq& S = q ? land.far : land.hi; S = {s[0], s[1], s[2] / (s[3] - 1), s[2], 0, (i32)s[3], 0}; photos[q] = {s[0], s[1], s[2], 0, 0}; } return true;
  }
  bool heights(int q, u8* b, u32 n) {
    Sq& S = q ? land.far : land.hi; const u32 N = (u32)S.n * S.n; Packed f; if (!f.open(b, n) || !f.all() || f.size != N * 2) { f.free(); return no(name(q ? FAR : HI), "damaged or cut short"); }
    float* h = H[q] = (float*)halloc(N * 4); const u16* u = (const u16*)f.out; for (int j = 0; j < S.n; j++) heightRow(u + j * S.n, S.n, h + j * S.n); f.free();
    /* (the coarse square's sea carved under the water: off New York its heights are flat at sea level, exactly 0 m, where the detailed square's have a floor from the bake: seafloor.h) */
    if (q) { areset(); sea(h, S.n, S.sp, water, 0.05, 25, 64); atrim(); } S.H = h; return true;
  }
  bool residuals(u8* b, u32 n) {
    Packed f; bool ok = f.open(b, n) && f.all() && f.size >= 8 && f.out[0] == 'S' && f.out[1] == 'K' && f.out[2] == 'F' && f.out[3] == '1'; const u32 hl = ok ? Packed::word(f.out + 4) : 0; ok = ok && hl <= f.size - 8 && !(hl & 1); double v[5] = {0, 0, 0, 0, 0};
    if (ok) { Json J(f.out + 8, hl); J.obj([&](Json::Str k) { const char* K[5] = {"f", "B", "n", "q", "nb"}; for (int i = 0; i < 5; i++) if (k.is(K[i])) { v[i] = J.num(); return; } J.skip(); }); ok = J.done(); }
    const i32 F = (i32)v[0], B = (i32)v[1], N = (i32)v[2], nb = (i32)v[4]; ok = ok && F >= 1 && F <= 64 && B >= 1 && B <= 256 && N >= 1 && N <= 65536 && nb >= 0 && nb <= 4000000 && v[3] > 0 && (u64)f.size == 8 + (u64)hl + (2ull * nb + (u64)nb * B * B) * 2;
    if (ok) { const i32 a = (N + B - 1) / B; const i16* w = (const i16*)(f.out + 8 + hl); fineIx = (i32*)halloc(a * a * 4); memset(fineIx, 0xff, a * a * 4); for (int k = 0; k < nb && ok; k++) { const int j = w[k], i = w[nb + k]; ok = j >= 0 && i >= 0 && j < a && i < a; if (ok) fineIx[j * a + i] = k; }
      if (ok) { fineW = (i16*)halloc(nb * B * B * 2); memcpy(fineW, w + 2 * nb, nb * B * B * 2); land.fine = {land.hi.x0, land.hi.z0, land.hi.sp / F, v[3], fineW, fineIx, N, B, a, 1}; per = F; } else { hfree(fineIx); fineIx = 0; } }
    f.free(); return ok ? true : no(fine, "damaged or cut short");
  }
  i32 per; // (the fine residuals' points to a step of the heights)
  bool ground(const u8* b, u32 n) { u32 W = 0, h = 0, ch = 0; u8* p = pngRows(b, n, W, h, ch); if (!p || ch != 1 || W != h) { hfree(p); return no(name(COVER), "not a grey square picture, damaged or cut short"); } cover = p; nCover = (i32)W; return true; }

  // ---- OpenStreetMap's: read whole, so that a cut file is known here, whoever reads the rest of it
  static double within(const Sq& G, double x, double z) { return lo(lo(x - G.x0, G.x0 + G.size - x), lo(z - G.z0, G.z0 + G.size - z)); }
  bool osm(const u8* b, u32 n) {
    river.n = riverEnd.n = towns.n = names.n = rail.n = railEnd.n = track.n = trackEnd.n = 0; streams.none(); brooks.none(); beds.none(); lakes.none(); cables.none(); houses.none(); riverStart = false; Json J(b, n); i32 from = 0;
    const auto flush = [&] { if (river.n / 4 - from > 2) riverEnd.push(river.n / 4); else river.n = from * 4; from = river.n / 4; };
    J.obj([&](Json::Str k) {
      /* rivers far above the World's water level (the Colorado in the Grand Canyon): the bake carved a bed under a downhill water surface. Kept where the detailed heights are used unblended: [x, z, height, half width ...] each */
      if (k.is("rivers")) J.arr([&] { double v[4]; int i = 0; J.arr([&] { v[i++] = J.num(); if (i < 4) return; i = 0; if (within(land.hi, v[0], v[1]) < EDGE + 100) { flush(); return; } for (double a : v) river.push(a); }); if (i) J.fail(); flush(); });
      /* railways on the ground, neither on a bridge nor in a tunnel: [kind, bridge, [x, z ...], _, tunnel] each */
      else if (k.is("rails")) J.arr([&] { int i = 0; bool on[2] = {false, false}; const i32 was = rail.n; J.arr([&] { if (i == 1 || i == 4) { const char c = J.at(); bool& o = on[i == 4]; if (c == 't' || c == 'f') o = J.yes(); else if (c == 'n') J.null(); else o = J.num() != 0; } else if (i == 2) { if (J.at() == 'n') J.null(); else J.arr([&] { rail.push(J.num()); }); } else J.skip(); i++; }); if (!on[1] && rail.n - was >= 4) { for (int q = was; q < was + (rail.n - was & ~1); q++) track.push(rail.p[q]); trackEnd.push(track.n / 2 * 2 | on[0]); } if (on[0] || on[1] || rail.n - was < 4) rail.n = was; else { rail.n -= rail.n - was & 1; railEnd.push(rail.n / 2); } });
      /* streams: [half its width, x, z ...] each; lakes above the World's water: [its level, [x, z ...]]; cable cars, gondolas, chair lifts: [kind, [x, z ...]] */
      else if (k.is("streams")) J.arr([&] { J.arr([&] { streams.d.push(J.num()); }); streams.end.push(streams.d.n); });
      /* brooks: the small ones of `streams` again, with the heights of the ground drawn close by (tools/realworld/brooks.mjs): [half its width, x, z, height ...] each, and then drawn in their stead */
      else if (k.is("brooks")) J.arr([&] { J.arr([&] { brooks.d.push(J.num()); }); brooks.end.push(brooks.d.n); });
      /* beds: the rivers' water in the beds cut for it (tools/realworld/rivers.py): [x, z, its height, half its width ...] each; those of `streams` that are as wide are then not drawn */
      else if (k.is("beds")) J.arr([&] { J.arr([&] { beds.d.push(J.num()); }); beds.end.push(beds.d.n); });
      else if (k.is("lakes") || k.is("cables")) { Lines& L = k.is("lakes") ? lakes : cables; J.arr([&] { int i = 0; J.arr([&] { if (i == 0) L.d.push(J.num()); else if (i == 1) J.arr([&] { L.d.push(J.num()); }); else J.skip(); i++; }); if (i < 2) J.fail(); L.end.push(L.d.n); }); }
      else if (k.is("buildings")) J.arr([&] { houses.house(J); }); else if (k.is("piers")) { if (!J.null()) J.arr([&] { houses.walk(J); }); }
      else if (k.is("riverStart")) { if (J.null()) return; int i = 0; J.arr([&] { const double a = J.num(); if (i < 2) rs[i] = a; i++; }); riverStart = i >= 2; }
      else if (k.is("places")) J.arr([&] { int i = 0; Town t = {}; Json::Str nm = {0, 0}, kind = {0, 0}; J.arr([&] { if (i == 0) nm = J.str(); else if (i == 1) t.x = J.num(); else if (i == 2) t.z = J.num(); else if (i == 3) kind = J.str(); else J.skip(); i++; }); if (i < 4 || J.bad) { J.fail(); return; }
        t.size = (kind.is("village") ? 0.35 : 0.7) * spot.townScale; t.name = names.n; for (u32 q = 0; q < nm.n; q++) names.push(0); t.len = Json::text(nm, names.p + t.name); if (t.len < 0) { J.fail(); return; } names.n = t.name + t.len; towns.push(t); });
      else J.skip(); });
    land.rails = {rail.p, railEnd.p, railEnd.n}; return J.done() ? true : no(name(OSM), "not whole JSON");
  }
  // the river's surface at (x, z), counting m of bank: the nearest stretch's, of those within 100 m squares of it (its width and 20 m round it); false: on none
  bool waterAt(double x, double z, double m, double& h) const {
    double bd = INF; const double cx = fl(x / 100), cz = fl(z / 100);
    for (int q = 0, i = 0; q < riverEnd.n; i = riverEnd.p[q++]) for (; i + 1 < riverEnd.p[q]; i++) { const double *a = river.p + i * 4, *b = a + 4, r = hi(a[3], b[3]) + 20; if (cx < fl((lo(a[0], b[0]) - r) / 100) || cx > fl((hi(a[0], b[0]) + r) / 100) || cz < fl((lo(a[1], b[1]) - r) / 100) || cz > fl((hi(a[1], b[1]) + r) / 100)) continue;
      const double dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz, t = clampd(((x - a[0]) * dx + (z - a[1]) * dz) / (l ? l : 1), 0, 1), d = hyp2(a[0] + dx * t - x, a[1] + dz * t - z); if (d < a[3] + (b[3] - a[3]) * t + m && d < bd) { bd = d; h = a[2] + (b[2] - a[2]) * t; } }
    return bd < INF;
  }
  // where a seaplane starts on the river: mid-stream, the nearest centre-line point to the bake's long straight reach, facing downstream along it: x, z, heading
  bool start(double* o) const {
    double h, bd = INF; if (!riverStart || !waterAt(rs[0], rs[1], 0, h)) return false; const double *A = 0, *B = 0;
    for (int q = 0, i = 0; q < riverEnd.n; i = riverEnd.p[q++]) for (; i < riverEnd.p[q]; i++) { const double* a = river.p + i * 4; const double d = hyp2(a[0] - rs[0], a[1] - rs[1]); if (d < bd && i + 1 < riverEnd.p[q]) { bd = d; A = a; const int e = riverEnd.p[q] - 1; B = river.p + (i + 3 < e ? i + 3 : e) * 4; } }
    if (!A) return false; o[0] = A[0]; o[1] = A[1]; o[2] = jatan2(-(B[0] - A[0]), -(B[1] - A[1])); return true;
  }
  // the towns inside a core of this half size, the largest first, then the nearest to the airport
  int townsIn(double half) {
    areset(); Vec<Town> L; for (int i = 0; i < towns.n; i++) { const Town& t = towns.p[i]; if (!(ab(t.x) > half - 200 || ab(t.z) > half - 200)) L.push(t); }
    msort(L.p, L.n, [](const Town& a, const Town& b) { return a.size != b.size ? a.size > b.size : hyp2(a.x, a.z) < hyp2(b.x, b.z); }); list.n = 0; for (int i = 0; i < L.n; i++) { const double T[5] = {L[i].x, L[i].z, L[i].size, (double)L[i].name, (double)L[i].len}; for (double v : T) list.push(v); } return L.n;
  }
  // the plazas (pedestrian areas and squares) inside the core, off the airport and the stunt sites (cut: n of them, x, z, cos, sin, half sizes), on dry land by the ground of the World land was levelled for (a quay or a pier's square, out over
  // the water: the water there, not paving): 8 numbers each: its class, its surface, its box, where its outline is in rings (corners), how many. -1: the file is broken there
  int plazasIn(double half, double wl, const double* cut, int nCut);

  // the coarse square's mean height and colour along its edge: what ground with no data at all looks like (offline)
  void means(double* o) const {
    const Sq& G = land.far; const int n = G.n; double h = 0, c[3] = {0, 0, 0}, k = 0, q = 0; for (int i = 0; i < n; i++) for (int j = 0; j < n; j += n - 1) { h += (double)G.H[j * n + i] + G.H[i * n + j]; k += 2; }
    const Photo& P = photos[1]; const int m = P.n; for (int i = 0; i < m; i++) for (int j = 0; j < m; j += m - 1) { const int at[2] = {j * m + i, i * m + j}; for (int p : at) { for (int a = 0; a < 3; a++) c[a] += P.d[p * 4 + a]; q++; } }
    o[0] = h / k; for (int a = 0; a < 3; a++) o[1 + a] = c[a] / q / 255;
  }
  // Sentinel-2 straight from EOX isn't exactly the baked imagery (the Grand Canyon's is NAIP aerial photos; a bake can grade its own): the stream's mean colour matched to the coarse square's along a ring
  // inside its fading band, from the coarse backdrop (z6) once it has come. Ground already made with the old tint is made again
  void tint() {
    const Sq& G = land.far; Geo* g = land.geo; double sum[3] = {0, 0, 0}, ref[3] = {0, 0, 0}; int k = 0; if (!g) return;
    for (int s = 0; s < 4; s++) for (int i = 0; i < 64; i++) { const double t = BAND / 2 + (G.size - BAND) * (i + 0.5) / 64, e = s & 1 ? BAND / 2 : G.size - BAND / 2, x = G.x0 + (s < 2 ? t : e), z = G.z0 + (s < 2 ? e : t); double r[3], c[3]; if (!g->bare(x, z, 6, r)) continue;
      const Photo& P = photos[1]; pixel(P, pxAx(x, P.x0, P), pxAx(z, P.z0, P), land.gain, c); for (int o = 0; o < 3; o++) { sum[o] += r[o] / 255; ref[o] += c[o] / land.gain; } k++; }
    if (k < 128) return; for (int o = 0; o < 3; o++) g->tint[o] = clampd(ref[o] / hi(1e-3, sum[o]), 0.7, 1.4); g->tinted = 1; g->all();
  }
  // where the sun was for the photographs (Sentinel-2 passes at ~10:30 solar time, the cloudless mosaic mostly summer's: azimuth ~150°, ~55° up; meta's sun: the bake's estimate from the photos themselves, NAIP's), in the game's frame
  void sunAt(double* o) const {
    constexpr double R = 3.141592653589793 / 180; const double az = sun[0] * R, el = sun[1] * R, th = north * R, E = fsin(az) * fcos(el), N = fcos(az) * fcos(el), x = E * fcos(th) - N * fsin(th), y = fsin(el), z = -(E * fsin(th) + N * fcos(th)), l = 1 / sq(x * x + y * y + z * z); o[0] = x * l; o[1] = y * l; o[2] = z * l;
  }
  void free() { storedEnd(more); more = 0; for (int q = 0; q < 2; q++) { hfree(H[q]); hfree(px[q]); } hfree(fineW); hfree(fineIx); hfree(cover); hfree(river.p); hfree(riverEnd.p); hfree(rail.p); hfree(railEnd.p); hfree(track.p); hfree(trackEnd.p); streams.let(); brooks.let(); beds.let(); lakes.let(); cables.let(); houses.let(); hfree(towns.p); hfree(names.p); hfree(list.p); hfree(rings.p); plazas.free(); if (land.geo) { land.geo->free(); hfree(land.geo); } }
};
constexpr const char* PlaceData::NAME[];

int PlaceData::plazasIn(double half, double wl, const double* cut, int nCut) {
  list.n = rings.n = 0; const double lim = half - 50; int n = 0;
  for (int a = 0; a < plazas.n; a++) {
    const float *X = plazas.x + plazas.start[a], *Z = plazas.z + plazas.start[a]; const int m = (int)plazas.count[a]; double x0 = INF, z0 = INF, x1 = -INF, z1 = -INF; for (int i = 0; i < m; i++) { x0 = lo(x0, X[i]); x1 = hi(x1, X[i]); z0 = lo(z0, Z[i]); z1 = hi(z1, Z[i]); }
    bool off = x0 < -lim || z0 < -lim || x1 > lim || z1 > lim; if (spot.real) off = off || plan::within((x0 + x1) / 2, (z0 + z1) / 2, 0, 4, spot.real); else for (const plan::Rect& r : plan::KEEP) off = off || (x1 > r.x0 - plan::KEEP_ROAD && x0 < r.x1 + plan::KEEP_ROAD && z1 > r.z0 - plan::KEEP_ROAD && z0 < r.z1 + plan::KEEP_ROAD); if (off) continue;
    const double cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; for (int q = 0; q < nCut; q++) { const double *c = cut + q * 6, ex = cx - c[0], ez = cz - c[1]; off = off || (ab(ex * c[2] - ez * c[3]) < c[4] && ab(ex * c[3] + ez * c[2]) < c[5]); }
    const auto wet = [&](double x, double z) { return levelled(land.lev, x, z, heightAt(&land, x, z)) < wl + 0.6; }; if (off || wet(cx, cz)) continue; for (int i = 0; i < m && !off; i++) off = wet(X[i], Z[i]); if (off) continue;
    const double rec[8] = {(double)plazas.cls[a], (double)plazas.surf[a], x0, z0, x1, z1, (double)(rings.n / 2), (double)m}; for (double v : rec) list.push(v); for (int i = 0; i < m; i++) { rings.push(X[i]); rings.push(Z[i]); } n++;
  }
  return n;
}

// a lat, lon in the game's frame: metres, x, z (as tools/realworld/bake.py to_local has it)
static void localOf(const PlaceData& P, const double* at, double* o) { constexpr double d = 3.141592653589793 / 180, R = 6371008.8; const double th = P.north * d, E = (at[1] - P.lon0) * d * R * fcos(P.lat0 * d), N = (at[0] - P.lat0) * d * R; o[0] = E * fcos(th) - N * fsin(th); o[1] = -(E * fsin(th) + N * fcos(th)); }
// the room its landmarks' own models need (clear.h), at most so many: how many (the statue's: all there is within 60 m of her)
static int clearOf(const PlaceData& P, double (*o)[5], int most) {
  int n = 0; const auto add = [&](const double* where, const double* c) { double q[2]; localOf(P, where, q); const double v[5] = {q[0] + c[0], q[1] + c[1], q[0] + c[2], q[1] + c[3], c[4]}; if (n < most) memcpy(o[n++], v, 40); };
  if (P.spot.statue) { static constexpr double ROUND[5] = {0, 0, 0, 0, 60}; add(P.spot.stands, ROUND); } for (int k = 0; k < P.spot.marks; k++) if (P.spot.mark[k].clear[4] > 0) add(P.spot.mark[k].at, P.spot.mark[k].clear); plan::each(P.spot.real, [&](const plan::Real&, int k) { const double v[5] = {0, 0, 0, 0, (double)-k}; if (n < most) memcpy(o[n++], v, 40); }); return n; // (its own airport's: airside.h stands its own buildings)
}
// where a start on the road is, about: by the place's own word for it (places.h roadStart: a town of the map's, or a lat, lon), else the middle
static void roadHint(const PlaceData& P, double* o) {
  const Spot& S = P.spot; o[0] = o[1] = 0; if (S.roadBy[0]) { for (int k = 0; k < P.towns.n; k++) { const Town& t = P.towns.p[k]; int i = 0; while (i < t.len && S.roadBy[i] && (u8)S.roadBy[i] == P.names.p[t.name + i]) i++; if (i == t.len && !S.roadBy[i]) { o[0] = t.x; o[1] = t.z; return; } } } else if (S.roadNear) localOf(P, S.roadAt, o);
}
EX(pdOpen) PlaceData* pdOpen(const char* id) { InLand s; PlaceData* P = (PlaceData*)halloc(sizeof(PlaceData)); memset((void*)P, 0, sizeof *P); P->spot = spotOf(id); for (int i = 0; id[i] && i < 31; i++) P->id[i] = id[i]; P->more = storedNew(); return P; }
EX(pdShut) void pdShut(PlaceData* P) { P->free(); hfree(P); }
EX(pdWhy) const char* pdWhy(const PlaceData* P) { return P->why; }
// the k-th file wanted (the page asks for them all at once; once meta.json is in, once more for what it names), 0: no more; and whether the place can't do without it
EX(pdWant) const char* pdWant(const PlaceData* P, int k) { return k < 0 || k >= PlaceData::FILES || (k == PlaceData::FINE && !P->fineToo) ? 0 : P->name(k); }
EX(pdMust) int pdMust(int k) { return k != PlaceData::GEO; }
// file k's n bytes (fileRoom's, the place's from now on); 0: refused (pdWhy). meta.json is taken before any other
EX(pdTake) int pdTake(PlaceData* P, int k, u8* b, u32 n) {
  InLand s; bool ok = false, kept = false; typedef PlaceData D; if (k < 0 || k >= D::FILES || (P->has >> k & 1) || (k != D::META && !(P->has & 1))) { hfree(b); return P->no(k >= 0 && k < D::FILES ? P->name(k) : "?", "not wanted now"); }
  switch (k) { case D::META: ok = P->meta(b, n); break; case D::HI: case D::FAR: ok = P->heights(k == D::FAR, b, n); kept = true; break; case D::COVER: ok = P->ground(b, n); break; case D::OSM: ok = P->osm(b, n); break;
    case D::FINE: ok = (P->has >> D::HI & 1) ? P->residuals(b, n) : P->no(P->fine, "comes after the heights"); kept = P->has >> D::HI & 1; break; case D::GEO: ok = P->land.geo && geoSeeds(P->land.geo, b, n); if (!ok && P->land.geo) { P->land.geo->seeds = 0; P->land.geo->seeded.n = 0; } kept = ok; if (!ok) P->no(P->name(k), "not a backdrop"); break; }
  if (!kept) hfree(b); if (ok) P->has |= 1u << k; return ok;
}
// room for photograph q (0 the detailed square's, 1 the coarse), n x n rgba, as the browser decodes it
EX(pdPhoto) u8* pdPhoto(PlaceData* P, int q, int n) { InLand s; if (q < 0 || q > 1 || n < 2 || n > 8192) return 0; hfree(P->px[q]); P->px[q] = (u8*)halloc(n * n * 4); P->photos[q].d = P->px[q]; P->photos[q].n = n; P->has |= 1u << (PlaceData::PHOTO_HI + q); return P->px[q]; }
// all of it in: its ground's record, and the stream past its squares. 0: something is missing (pdWhy)
EX(pdReady) Geo* pdReady(PlaceData* P) {
  InLand s; typedef PlaceData D; for (int k = 0; k < D::FILES; k++) if (k != D::GEO && !(P->has >> k & 1) && (k != D::FINE || P->fineToo)) { P->no(P->name(k), "missing"); return 0; } if (!(P->has >> D::PHOTO_HI & 1) || !(P->has >> D::PHOTO_FAR & 1)) { P->no("its photographs", "missing"); return 0; }
  Place& L = P->land; const double wl = P->spot.water; L.edge = D::EDGE; L.band = D::BAND; L.liftTo = wl > 5 ? wl + D::LIFT : -INF; L.gain = fpow(P->spot.satGain, 1 / 2.2); L.wl = wl; L.ph = P->photos; /* (at sea level the sea is the sea: the heights have its floor) */
  double d[12] = {P->lat0, P->lon0, P->north, L.far.x0 + D::BAND, L.far.z0 + D::BAND, L.far.x0 + L.far.size - D::BAND, L.far.z0 + L.far.size - D::BAND}; P->means(d + 7); d[11] = P->water; Geo* g = (Geo*)halloc(sizeof(Geo)); g->init(); g->place(d); return L.geo = g;
}
EX(pdGain) double pdGain(const PlaceData* P) { return P->land.gain; } // (the photographs' brightness, of their sRGB numbers)
EX(pdLand) Place* pdLand(PlaceData* P) { return &P->land; }
EX(pdMeans) void pdMeans(PlaceData* P) { P->means(P->out); } // (into out: a height, a colour)
EX(pdTint) void pdTint(PlaceData* P) { P->tint(); }
// where things lie, for the page's views: the heights, the photographs, the land cover (and its side), the residuals' points to a step, points, points a block, step (m), nothing, the rivers' points (4 each) and where each river ends, how many
EX(pdTables) const uptr* pdTables(const PlaceData* P) {
  static uptr o[16]; const uptr v[16] = {(uptr)P->H[0], (uptr)P->H[1], (uptr)P->px[0], (uptr)P->px[1], (uptr)P->cover, (uptr)P->nCover, (uptr)P->per, (uptr)P->land.fine.n, (uptr)P->land.fine.B, 0, (uptr)P->river.p, (uptr)P->riverEnd.p, (uptr)P->riverEnd.n, (uptr)P->list.p, (uptr)P->rings.p, (uptr)P->names.p}; memcpy(o, v, sizeof o); return o;
}
EX(pdOut) const double* pdOut(const PlaceData* P) { return P->out; }
// a point at a time, for what asks so: the ground as it lies, levelled for the World last told of (level), a residual, the coarse square's
EX(pdHeight) double pdHeight(const PlaceData* P, double x, double z) { return heightAt(&P->land, x, z); }
EX(pdRaw) double pdRaw(const Place* P, double x, double z) { return levelled(P->lev, x, z, heightAt(P, x, z)); }
EX(pdFine) double pdFine(const PlaceData* P, double x, double z) { const Fine& R = P->land.fine; return R.on ? fineAt(R, fineAx(x, R.x0, R.sp), fineAx(z, R.z0, R.sp)) : 0; }
EX(pdColour) void pdColour(PlaceData* P, double x, double z) { areset(); coloursTo(&P->land, x, z, 0, 1, 0, 1, [&](int, const double* c) { memcpy(P->out, c, 24); }); } // (into out)
// the airport's infield's colour (sRGB, into out): the mean of the ground in a ring just outside the levelled box, only plants and dry ground (no sea or lagoon, bluer than red; no concrete, shadow,
// sand or surf), a quarter less saturated: mown grass over a whole field reads brighter than the mixed ground it's averaged from. r, g, b: the place's grass, where too little of the ring is that
EX(pdInfield) void pdInfield(PlaceData* P, double water, double r, double g, double b) {
  double S[3] = {0, 0, 0}, t[3] = {r, g, b}; int k = 0;
  for (int i = 0; i < 160; i++) {
    const double a = (i / 160.0) * 3.141592653589793 * 2, x = 100 + fcos(a) * 520, z = fsin(a) * 1320; if (heightAt(&P->land, x, z) < water + 1) continue; pdColour(P, x, z); const double *c = P->out, n = c[0] + c[1] + c[2];
    if (c[2] > c[0] * 1.02 || c[1] < c[2] * 1.1 || n < 0.06 || n > 1.9) continue; for (int o = 0; o < 3; o++) S[o] += c[o]; k++;
  }
  if (k >= 12) for (int o = 0; o < 3; o++) t[o] = S[o] * (1.0 / k); const double y = 0.3 * t[0] + 0.59 * t[1] + 0.11 * t[2]; for (int o = 0; o < 3; o++) P->out[o] = t[o] + (y - t[o]) * 0.25;
}
// what the ground is there, as cover.png has it; -1: outside it
EX(pdCover) int pdCover(const PlaceData* P, double x, double z) { const Sq& G = P->land.hi; const int n = P->nCover; const double i = fl((x - G.x0) / G.size * n), j = fl((z - G.z0) / G.size * n); return i >= 0 && j >= 0 && i < n && j < n ? P->cover[(int)j * n + (int)i] : -1; }
EX(pdWater) double pdWater(const PlaceData* P, double x, double z, double m) { double h; return P->waterAt(x, z, m, h) ? h : __builtin_nan(""); }
EX(pdHint) void pdHint(PlaceData* P) { roadHint(*P, P->out); }
EX(pdStart) int pdStart(PlaceData* P) { return P->start(P->out); }
EX(pdSun) void pdSun(PlaceData* P) { P->sunAt(P->out); }
EX(pdTowns) int pdTowns(PlaceData* P, double half) { return P->townsIn(half); }
EX(pdPlazas) int pdPlazas(PlaceData* P, double half, double wl, const double* cut, int nCut) { return P->plazasIn(half, wl, cut, nCut); }
// the roads' columns, all of them in: x, z, node, y, start, count, class, width, flags, lanes, layer, surface, then how many ways, points; 0: the file is broken
