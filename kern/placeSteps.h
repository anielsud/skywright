// The steps of a World's build (place.h) that need what is made round it: its weather begun and chosen (weather.h), its runways.
// The page dresses what each made, if it wants to (TABLE's names); who has no page goes straight on.
#pragma once
#include "here.h"
namespace game {
void Making::stop(const char* a, const char* b, const char* c, const char* d) { int n = 0; const char* L[4] = {a, b, c, d}; for (const char* s : L) while (*s && n < 299) why[n++] = *s++; why[n] = 0; }
// where 'On the road' starts (roadside.h): x, z, the way it faces (x, z), the lane's distance from the middle, how far from the place's hint; 0: there is no such start here
EX(plRoadStart) const double* plRoadStart() { const Making& m = theMaking(); return m.data->more->side.starts ? m.data->more->side.start : 0; }
// ---- the weather: the place's own numbers, where it is on the globe
struct Sort { char id[16]; int len; double fog, clouds, cover, wind, turb, rain, snow, storm, dark, haze; };
static bool called(const char* a, const char* b) { while (*a && *a == *b) a++, b++; return *a == *b; }
static bool sortOf(int k, Sort& o) {
  int at = 0; bool got = false; o = {}; o.haze = 1; ::Json J(nature::WEATHERS); J.obj([&](::Json::Str id) { if (at++ != k) { J.skip(); return; } got = true; o.len = nature::Stored::text(id, o.id, 16);
    J.obj([&](::Json::Str a) { double* v = a.is("fog") ? &o.fog : a.is("clouds") ? &o.clouds : a.is("cover") ? &o.cover : a.is("wind") ? &o.wind : a.is("turb") ? &o.turb : a.is("rain") ? &o.rain : a.is("snow") ? &o.snow : a.is("storm") ? &o.storm : a.is("dark") ? &o.dark : a.is("haze") ? &o.haze : 0; if (v) *v = J.num(); else J.skip(); }); });
  if (J.bad) __builtin_trap(); return got;
}
// (world directions -> Earth-centred axes, a column after another. Heading 0 (-z) points to compass bearing north)
static void ecefOf(double lat, double lon, double north, double* o) {
  constexpr double D = 3.141592653589793 / 180; const double f = lat * D, l = lon * D, N = north * D, sl = fsin(l), cl = fcos(l), sf = fsin(f), cf = fcos(f), A[3][3] = {{-sl, -sf * cl, cf * cl}, {cl, -sf * sl, cf * sl}, {0, cf, sf}}, B[3][3] = {{fcos(N), 0, -fsin(N)}, {-fsin(N), 0, -fcos(N)}, {0, 1, 0}};
  for (int c = 0; c < 3; c++) for (int r = 0; r < 3; r++) o[c * 3 + r] = A[r][0] * B[0][c] + A[r][1] * B[1][c] + A[r][2] * B[2][c];
}
void Making::openWeather() {
  AtHome h; wx = wxNew(dice); ours |= WEATHER; WeatherNums& s = wx->s; const nature::Spot& at = data->spot; s.sunLat = at.sunLat; s.north = at.north; s.cloudBase = at.cloudBase; s.fogFloor = at.fogBase; s.water = wl; s.coarse = tier == 0; s.desert = at.desert;
  ::Json J(nature::LOOKS); J.obj([&](::Json::Str id) { if (!id.is(data->id)) { J.skip(); return; } J.obj([&](::Json::Str what) { const bool g = what.is("grade"), l = what.is("light"), z = what.is("haze"); if (!g && !l && !z) { J.skip(); return; }
    J.obj([&](::Json::Str k) { if (g && k.is("tint")) { double v[3] = {1, 1, 1}; int i = 0; J.arr([&] { const double a = J.num(); if (i < 3) v[i++] = a; }); s.tint = {v[0], v[1], v[2]}; return; }
      double* o = g && k.is("sat") ? &s.sat : g && k.is("gain") ? &s.gain : l && k.is("sun") ? &s.kSun : l && k.is("sky") ? &s.kSky : z && k.is("height") ? &s.hazeH : z && k.is("base") ? &s.hazeFloor : z && k.is("blue") ? &s.hazeBlue : 0; if (o) *o = J.num(); else J.skip(); }); }); });
  if (J.bad) __builtin_trap(); ecefOf(data->lat0, data->lon0, at.north, wx->ecef);
}
// kind k of weather (looks.h WEATHERS; one there is none of: clear): the wind its own way, by the place's chance, the clouds laid out anew; the light, once the hour is known
void Making::weather(int k, double detail) {
  Sort o; if (!sortOf(k, o)) sortOf(k = 0, o); kind = k; WeatherNums& s = wx->s; s.wind = o.wind; s.turb = o.turb; s.dark = o.dark; s.haze = o.haze; s.cover = o.cover; s.murk = o.fog; s.clouds = o.clouds; s.rain = o.rain; s.snow = o.snow; s.storm = o.storm; s.clear = called(o.id, "clear"); s.foggy = called(o.id, "fog");
  drawn++; const double a = chance() * 3.141592653589793 * 2; s.windBase = V3{fcos(a), 0, fsin(a)} * o.wind; clouds(detail); if (lit) wx->light();
}
void Making::clouds(double detail) {
  static constexpr double MANY[4] = {0.45, 0.65, 1, 1}; AtHome h; Sort o; sortOf(kind, o); if (!sky) sky = cloudsNew(MANY[tier] >= 1 ? 3200 : 1800), ours |= CLOUDS; wxClouds(wx, sky, (u32)(i32)(data->spot.seed + o.len * 13), MANY[tier] * detail);
}
void Making::hour(double t, double moon) { lit = true; wx->hour(t, moon); wx->light(); }
void Making::firstWeather() { weather(kind, 1); hour(time, moon); }
// the airfield's two runways: along z, 1800 m by 45, named by the heading a turned place gives them: 050 -> 05R / 23L; or its own (airportPlan.h REAL)
void Making::strips() {
  const int n = (int)jround(data->spot.north / 10); const auto name = [](char* o, int k, char side) { const int v = (k + 71) % 36 + 1; o[0] = (char)('0' + v / 10); o[1] = (char)('0' + v % 10); o[2] = side; o[3] = 0; };
  nStrip = 0; if (data->spot.real) { plan::each(data->spot.real, [&](const plan::Real& R, int) { for (int k = 0; k < R.nRun && nStrip < plan::RUNWAYS; k++) { const plan::Way& w = R.run[k]; Strip& s = strip[nStrip++]; s = {w.x, w.len, w.width, R.y, {}, {}, w.z, w.turn}; for (int i = 0; i < 3 && w.name[i]; i++) s.name[i] = w.name[i]; for (int i = 0; i < 3 && w.back[i]; i++) s.back[i] = w.back[i]; } }); return; }
  for (int k = 0; k < 2; k++) { nStrip = 2; Strip& s = strip[k]; s.z = s.turn = 0; s.x = STRIP_X[k]; s.len = STRIP_LEN; s.width = STRIP_W; s.h = data->spot.rwyH; name(s.name, n, k ? 'L' : 'R'); name(s.back, n + 18, k ? 'R' : 'L'); }
}
}
EX(plStrips) const game::Making::Strip* plStrips() { return game::theMaking().strip; } // (plStripN of them)
EX(plStripN) int plStripN() { return game::theMaking().nStrip; }
#define MK game::theMaking()
EX(plWeather) void plWeather(int kind, double detail) { MK.weather(kind, detail); }
EX(plClouds) void plClouds(double detail) { MK.clouds(detail); }
EX(plHour) void plHour(double t, double moon) { MK.hour(t, moon); }
// a flight's start in the World as it was: the trees and lamps standing, the buildings as high as they were, the weather's clocks, gusts, lightning and clouds' drift from the start
EX(plAgain) void plAgain(u32 dice) { canopy::hiReset(); MK.wx->reset(dice); }
#undef MK
