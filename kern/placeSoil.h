// What a World's ground is drawn by (scene.h Soil), filled from the World it is of: the photographs' numbers, the rock's (looks.h), where its maps lie, the tunnels near, the light on it. The host adds only what
// is its own: the pictures, by the renderer's numbers, and the picture's size (soilTell).
#pragma once
#include "placeSteps.h"
namespace game {
// a colour of the tables, "#rrggbb", as light
static void lightOf(::Json& J, double* o) { const ::Json::Str s = J.str(); if (s.n != 7) { J.fail(); return; } for (int c = 0; c < 3; c++) { int v = 0; for (int i = 1; i < 3; i++) { const u8 h = s.p[c * 2 + i]; v = v * 16 + (h <= '9' ? h - '0' : (h | 32) - 87); } const double a = v / 255.0; o[c] = a < 0.04045 ? a * 0.0773993808 : fpow(a * 0.9478672986 + 0.0521327014, 2.4); } }
static int some(::Json& J, double* o, int most) { int n = 0; J.arr([&] { const double v = J.num(); if (n < most) o[n++] = v; }); return n; }
static void put4(double* o, double a, double b, double c, double d) { o[0] = a; o[1] = b; o[2] = c; o[3] = d; }
// dy = a x + b z + c through the points [x, z, dy] (least squares; one point: level, two: along the line between them)
static void planeOf(const double* p, int n, double* o) {
  double mx = 0, mz = 0, my = 0; for (int k = 0; k < n; k++) { mx += p[k * 3]; mz += p[k * 3 + 1]; my += p[k * 3 + 2]; } mx /= n; mz /= n; my /= n; double xx = 0, xz = 0, zz = 0, xy = 0, zy = 0;
  for (int k = 0; k < n; k++) { const double X = p[k * 3] - mx, Z = p[k * 3 + 1] - mz, Y = p[k * 3 + 2] - my; xx += X * X; xz += X * Z; zz += Z * Z; xy += X * Y; zy += Z * Y; }
  const double det = xx * zz - xz * xz; double a = 0, b = 0; if (ab(det) > 1e-6 * (xx * zz + 1)) { a = (xy * zz - zy * xz) / det; b = (zy * xx - xy * xz) / det; } else if (xx + zz > 0) { a = xy / (xx + zz); b = zy / (xx + zz); } /* (in a line: the slope along it) */
  o[0] = a; o[1] = b; o[2] = my - a * mx - b * mz;
}
enum { G_SUN, G_CLIFF, G_WHITE, G_HI, G_LAYERS, G_ROCKSUN, G_RIM, G_LEDGES, G_BENCH, G_SHADE, G_SUNLIT, G_VEG, G_FACE, G_GAIN }; // (Soil's ground, land.h GROUND_)
// the place's rock: its layers on steep faces, its rims, its ledges and walls (looks.h says what each is)
static void rockOf(const char* id, Soil& s) {
  static const int LAYERS = 10; double (*g)[4] = s.ground; for (int k = 0; k < LAYERS; k++) put4(s.bands[k], 0, 0, 0, 1e5); put4(g[G_LAYERS], 0, 0, 0, 0); put4(g[G_RIM], 1, 1, 1, 0); put4(g[G_LEDGES], 10, 0, 0, 0); put4(g[G_BENCH], 0.4, 0.03, 0.3, 0); put4(g[G_SHADE], 0.46, 0.4, 0.42, 0); put4(g[G_SUNLIT], 1.08, 1, 0.94, 0); put4(g[G_VEG], 0, 0, 0, 0); put4(g[G_FACE], 0, 0, 0, 0);
  double bench = 0.4; bool steep = false; ::Json J(nature::LOOKS); J.obj([&](::Json::Str at) { if (!at.is(id)) { J.skip(); return; } J.obj([&](::Json::Str what) { if (!what.is("rock")) { J.skip(); return; } J.obj([&](::Json::Str k) {
    if (k.is("tilt")) { double p[24]; int n = 0; J.arr([&] { double q[3] = {0, 0, 0}; some(J, q, 3); if (n < 8) memcpy(p + n++ * 3, q, 24); }); if (n) planeOf(p, n, g[G_LAYERS]); }
    else if (k.is("amount")) g[G_LAYERS][3] = J.num();
    else if (k.is("bands")) { int n = 0; J.arr([&] { double q[4] = {0, 0, 0, 0}; int i = 0; J.arr([&] { if (i++ == 0) q[3] = J.num(); else lightOf(J, q); }); if (n < LAYERS) memcpy(s.bands[n++], q, 32); }); }
    else if (k.is("cliff")) J.obj([&](::Json::Str a) { const double v = J.num(); g[G_LEDGES][a.is("cycle") ? 0 : a.is("ledge") ? 1 : a.is("joint") ? 2 : 3] = v; });
    else if (k.is("steep")) { steep = true; some(J, g[G_BENCH] + 1, 2); } else if (k.is("bench")) bench = J.num();
    else if (k.is("rim")) { double c[3] = {1, 1, 1}, dim = 1, mix = 0; J.obj([&](::Json::Str a) { if (a.is("colour")) lightOf(J, c); else if (a.is("mix")) mix = J.num(); else if (a.is("dim")) dim = J.num(); else J.skip(); }); const double d = dim / (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]); put4(g[G_RIM], c[0] * d, c[1] * d, c[2] * d, mix); }
    else if (k.is("face")) J.obj([&](::Json::Str a) {
      if (a.is("shade")) { some(J, g[G_SHADE], 3); g[G_SHADE][3] = 1; } else if (a.is("lit")) some(J, g[G_SUNLIT], 3); else if (a.is("streak")) g[G_SUNLIT][3] = J.num(); else if (a.is("veg")) { int i = 0; J.arr([&] { if (i++ == 0) lightOf(J, g[G_VEG]); else g[G_VEG][3] = J.num(); }); }
      else if (a.is("beds")) g[G_FACE][0] = J.num(); else if (a.is("rust")) g[G_FACE][1] = J.num(); else if (a.is("irregular")) g[G_FACE][2] = J.num(); else J.skip(); });
    else J.skip(); }); }); });
  if (J.bad) __builtin_trap(); if (steep) g[G_BENCH][0] = bench; g[G_BENCH][3] = s.bands[LAYERS - 1][3]; g[G_FACE][3] = s.bands[1][3]; // (from what height the last and the second of its layers are: the shader has their colours by height, pen.h rockTable)
}
// what of it stays as it is for the World's life
static void soilFor(const Making& m, Soil& s) {
  const nature::PlaceData& P = *m.data; const nature::Spot& at = P.spot; double (*g)[4] = s.ground; const auto &hi_ = P.land.hi, &far_ = P.land.far; rockOf(P.id, s); double sun[3]; P.sunAt(sun); put4(g[G_SUN], sun[0], sun[1], sun[2], 0);
  put4(g[G_CLIFF], at.cliff[0], at.cliff[1], at.cliff[2], g[G_LAYERS][3] ? 0 : at.cliff[3]); put4(g[G_HI], hi_.x0, hi_.z0, 1 / hi_.size, 0); put4(g[G_GAIN], at.satGain, at.deshade, at.detail, 0); put4(s.far, far_.x0, far_.z0, 1 / far_.size, nature::PlaceData::BAND / far_.size);
  if (at.city) put4(s.cover, m.cx, m.cz, 1 / m.cSize, 0); const double t = m.st, d = m.size / (m.shade.SR - 1); put4(s.tile, -m.half - t / 2, -m.half - t / 2, m.size + t, 1); put4(s.shade, -m.half - d / 2, -m.half - d / 2, m.size + d, 0);
  static const struct { const char* id; int region, folk; } WHERE[] = {{"nyc", soil::AMERICAN, 1}, {"lauterbrunnen", soil::SWISS, 2}, {"canyon", soil::AMERICAN, 0}, {"islands", soil::FRENCH, 3}}; for (const auto& w : WHERE) if (called(P.id, w.id)) { s.region = w.region; s.folk = w.folk; } s.city = at.city; s.desert = at.desert;
}
}
// s, as it is now, of the World whose place this is. told: whether the World is to be seen, whether there are photographs (1; 2: but the near one is no more), the picture's height, how many of its pixels are one of the page's,
// how far off, squared, a city's awnings are painted; home: the place it stands in (here.h). wreck: what has been knocked down (0: nothing); near: the ground round the camera (closeup.h). pic: Soil's
EX(soilTell) void soilTell(game::Soil* s, const double* told, OnePlace* home, const void* wreck, const game::CloseUp* near, const void* air, const u32* pic) {
  const Making& m = game::theMaking(); const game::Laying* lay = game::theLaying(); if (!s->made) { s->made = 1; game::soilFor(m, *s); }
  { const int n = m.nNear; const double* q = m.near; for (int k = 0; k < 24; k++) { if (k < n) { memcpy(s->a[k], q + k * 8, 32); memcpy(s->b[k], q + k * 8 + 4, 32); } else { memset(s->a[k], 0, 32); memset(s->b[k], 0, 32); } } if (n) { memcpy(s->box, q + 192, 32); s->ys[0] = q[196]; s->ys[1] = q[197]; } else { game::put4(s->box, 1e9, 1e9, -1e9, -1e9); s->ys[0] = 1e9; s->ys[1] = -1e9; } s->shade[3] = n; }
  if (near) { memcpy(s->under, near->skip[0], 32); memcpy(s->inner, near->skip[1], 32); } else { game::put4(s->under, 1e9, 1e9, -1e9, -1e9); game::put4(s->inner, 1e9, 1e9, -1e9, -1e9); }
  if (const game::Weather* w = m.wx) { const auto& n = w->s; game::put4(s->ground[game::G_WHITE], n.wb.x, n.wb.y, n.wb.z, n.wbSat); game::put4(s->ground[game::G_ROCKSUN], n.rockSun.x, n.rockSun.y, n.rockSun.z, n.rockDay); s->lamp = n.lampsOn; s->tile[3] = m.shade.lit ? 0 : 1 - n.dark * 0.8; } s->close = m.shade.lit ? 0 : 1; // (no hill shades anything: the ground skips the read; else the core's and the patch's dimmed at night, the others' full)
  s->seen = told[0]; s->photo = told[1]; s->high = told[2]; s->ratio = told[3]; s->awnings = told[4]; s->layout = lay ? lay->mats != 0 : m.window != 0; s->stream = (double)(uptr)(lay ? lay->s : m.window); s->air = (double)(uptr)air; s->home = (double)(uptr)home; s->stays = 1; s->weather = (double)(uptr)m.wx; s->wreck = (double)(uptr)wreck; memcpy(s->pic, pic, sizeof s->pic);
}
// its World is over: what is drawn of it still goes by what was last told
EX(soilOver) void soilOver(game::Soil* s, const void* weather) { s->stays = 0; s->weather = (double)(uptr)weather; }
