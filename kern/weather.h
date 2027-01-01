// The World's weather: the hour's light, the haze, the moon, what the clouds and the water are lit with, the gusts, the lightning, the rain and snow's fall, and what
// changes high up, on the way to space. One struct a World (src/weatherK.js: the page sets the place, the hour and the kind of weather, and reads the numbers where they
// lie); the frame's air (air.h) and the layers of the sky, the clouds, the water and the drops (skies.h, waters.h) are drawn from it.
//   light()   the hour or the weather has changed, or the sky's colours have been read back: all that follows from the sun, the moon and the clouds' cover
//   frame()   a step: the wind, the drift, a point in a cloud, a flash, the drops, and from 5 km up the planet's part
// Colours are linear, as the materials take them. tools/test/ref/sky/weather.js is the JavaScript this was ported from (suite weatherk).
#pragma once
#include "air.h"
#include "clouds.h"
namespace game {
// N: a number, T: three. The place (NAN: it hasn't one); the kind of weather (src/world.js WEATHER); the light; a frame's. The page finds each by its name
#define WX_PLACE(N, T) N(sunLat) N(north) N(cloudBase) N(fogFloor) N(water) N(coarse) N(desert) N(kSun) N(kSky) N(hazeH) N(hazeFloor) N(hazeBlue) N(sat) N(gain) T(tint)
#define WX_KIND(N, T) N(wind) N(turb) N(dark) N(haze) N(cover) N(murk) N(clouds) N(rain) N(snow) N(storm) N(clear) N(foggy)
#define WX_SKY(N, T) N(time) N(moonAge) T(sunDir) N(sunElev) T(moonDir) N(moonElev) N(moonE) N(moonFrac) N(moonBright) T(horizon) T(zenith) \
  N(day) N(golden) N(night) N(lightsK) N(deckNight) N(nightK) N(moonK) T(lightDir) T(sunTint) T(sunCol) N(sunI) T(hemiCol) T(hemiGnd) N(hemiI) N(leafSky) T(wb) N(wbSat) T(rockSun) N(rockDay) \
  T(fogC) N(fogBase) T(ext) N(mix) N(falloff) N(floor) T(glow) T(seaSun) T(seaZen) T(seaHor) N(seaAmb) N(seaRough) T(disc) N(stars) N(grey) T(moonLit) T(moonCol) T(moonGlow) T(moonSky) \
  N(deckOp) T(deckBelow) T(deckLit) T(deckAmb) T(cSun) T(cTop) T(cBottom) T(cLit) T(cShade) N(envK) T(envGnd) N(lampsOn) N(windows) N(lights) \
  N(gen) N(bakes) N(bakedAt) N(alt)
#define WX_NOW(N, T) N(t) T(eye) T(windBase) T(gust) T(gustT) T(fogNow) N(densNow) N(mixNow) N(domeOn) N(over) N(offX) N(offZ) N(deckX) N(deckZ) N(seaX) N(seaZ) N(seaScale) N(flash) N(nextBolt) N(boltIn) N(boltPower) N(rainOn) N(snowOn) N(aloft) \
  N(up) N(space) N(earth) N(fogEnd) N(starsNow) T(discNow) T(moonNow) N(cloudK) T(sheet) N(sheetSize) N(sheetK) N(cloudCov) T(planetCam) N(planetC)
#define W_N(k) double k;
#define W_T(k) V3 k;
#define W_NN(k) #k ":1 "
#define W_NT(k) #k ":3 "
struct WeatherNums { WX_PLACE(W_N, W_T) WX_KIND(W_N, W_T) WX_SKY(W_N, W_T) WX_NOW(W_N, W_T) };
static const char WNAMES[] = WX_PLACE(W_NN, W_NT) WX_KIND(W_NN, W_NT) WX_SKY(W_NN, W_NT) WX_NOW(W_NN, W_NT);

static double linearOf(double x) { return x <= 0.04045 ? x / 12.92 : fpow((x + 0.055) / 1.055, 2.4); }
static V3 hexOf(u32 h) { return {linearOf((h >> 16 & 255) / 255.0), linearOf((h >> 8 & 255) / 255.0), linearOf((h & 255) / 255.0)}; } // (an sRGB colour as the picture has it)
static V3 mixed(V3 a, V3 b, double t) { return {a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t}; }
static double most(V3 c) { return hi(c.x, hi(c.y, c.z)); }

// what the lean materials share (gfx/materials: leanK): the sky's light in place of reflections, the glass's and the windows' sky, the ground's. By eye, against the full ones
static const double LEAN_K[4] = {2, 0.12, 0.3, 3.5};
static const double PLANET_R = 6360, AIR_TOP = 6460; // (km)
// the colour of direct sunlight after passing through the air to `km` up (1, 1, 1 at noon): Bruneton & Hillaire's Earth (sky_lut.mat has the same)
static V3 sunThrough(V3 dir, double haze, double km = 0.6) {
  const double o = PLANET_R + km, dy = hi(dir.y, -0.5), b = o * dy, hG = b * b - (o * o - PLANET_R * PLANET_R); if (hG > 0 && -b - sq(hG) > 0) return {0, 0, 0};
  const double hT = b * b - (o * o - AIR_TOP * AIR_TOP); if (hT <= 0) return {1 / 0.94, 1 / 0.87, 1 / 0.77}; // (above the air, looking past it)
  const double t0 = hi(0, -b - sq(hT)), L = -b + sq(hT) - t0; const int n = 48; const double ds = L / n; double r = 0, m = 0, z = 0;
  for (int i = 0; i < n; i++) { const double t = t0 + (i + 0.5) * ds, h = hyp3(dir.x * t, o + dy * t, dir.z * t) - PLANET_R; r += fexp(-h / 8) * ds; m += fexp(-h / 1.2) * haze * ds; z += hi(0, 1 - ab(h - 25) / 15) * ds; }
  auto T = [&](double br, double oz) { return fexp(-(br * r + 4.4e-3 * m + oz * z)); }; return {T(5.802e-3, 0.65e-3) / 0.94, T(13.558e-3, 1.881e-3) / 0.87, T(33.1e-3, 0.085e-3) / 0.77};
}

struct Thermal { double x, z, r, top, strength; }; // (flight.h Env.th reads them so)
// the rain's or the snow's fall since it was last drawn: seen, how many drops, how many steps, the seconds, how far (m), a line's far end from its near one
struct Shower { i32 on, many, steps; double dt; V3 move, tail; };
struct Weather {
  WeatherNums s; double ecef[9]; CloudField* F; Row<Thermal> th; Row<i32> thOf; Shower rain, snow; game::Rnd rnd; V3 wrapped, lit, skySun; double skyHaze, under; i32 wraps, cloudLit, sky; // (under: how far below the water the eye is)
  enum { BOLT = 1, RELIT = 2 }; // (what a frame tells the page: thunder, light() was done again)
  static constexpr double HIGH_AT = 5000; // (m: below this nothing of the view from space runs)

  // ---- the hour. A body on the sun's daily path: up from 6 to 18 h, 62 degrees at the most, 30 below at night; a real place's bearings are the equinox's: due east at 6, south at noon
  V3 path(double hour, double& el) const {
    const double rad = PI / 180, time = around1(hour, 24), f = (time - 6) / 12, a = fsin(f * PI); el = (f >= 0 && f <= 1 ? a * 62 : -ab(a) * 30) * rad; const double ce = fcos(el), se = fsin(el), turn = s.north * rad;
    if (s.sunLat == s.sunLat) { const double h = (time - 12) * PI / 12, b = PI + jatan2(fsin(h), fsin(s.sunLat * rad) * fcos(h)) - turn; return {ce * fsin(b), se, -ce * fcos(b)}; }
    const double az = (90 + f * 180 - 25) * rad; const V3 d = game::unit(V3{ce * fcos(az), se, ce * fsin(az)}); if (!s.north) return d; const double c = fcos(turn), n = fsin(turn); return {d.x * c + d.z * n, d.y, d.z * c - d.x * n};
  }
  // the moon trails the sun on its path by its age (src/moon.js): a full one rises at sunset. How bright: a half moon gives much less than half the light
  void hour(double t, double age) {
    s.time = t; s.moonAge = age; s.sunDir = path(t, s.sunElev); s.moonDir = path(t - age / SYNODIC * 24, s.moonElev);
    s.moonE = age / SYNODIC * PI * 2; s.moonFrac = (1 - fcos(s.moonE)) / 2; s.moonBright = fpow(s.moonFrac, 2.2);
  }
  static constexpr double SYNODIC = 29.530588853;

  // ---- the clouds: laid out, and rising air under most of the fair-weather ones
  void layClouds(u32 seed, double detail) {
    game::Rnd r{seed}; F->layout(seed, s.clouds, s.storm != 0, s.cover != 0, s.cloudBase * (s.cover ? 0.75 : 1), detail); th.n = thOf.n = 0;
    if (!s.cover) for (int i = 0; i < F->c.n; i++) if (r() < 0.7) { const CloudField::Cloud& c = F->c.p[i]; const double k = 2 + r() * 2.5; th.push({c.x, c.z, c.r * 0.66, c.base, k}); thOf.push(i); }
    cloudLit = 0; if (len(s.lightDir) > 0) shine();
  }
  void shine() { cloudLit = 1; lit = s.lightDir; F->light(lit.x, lit.y, lit.z); }
  void wrap(double x, double z) { F->wrap(x, z); for (int i = 0; i < th.n; i++) { const CloudField::Cloud& c = F->c.p[thOf.p[i]]; th.p[i].x = c.x; th.p[i].z = c.z; } }
  double deckY() const { return s.cloudBase + 200; } // (the lower deck's height; the upper is 250 m over it)
  // how deep in a cloud or the overcast a point is
  double inCloud(V3 p) const { double b = F ? F->in(p.x, p.y, p.z) : 0; if (s.cover) { const double d = ab(p.y - (deckY() + 120)); if (d < 180) b = hi(b, 1 - d / 180); } return b; }

  // ---- the sky's table is wanted for another light, or from another height (km): skies.h SkyTable bakes it
  void bake(double km) { s.bakedAt = km; s.bakes++; }
  void height(double km) { s.alt = km; if (km != s.bakedAt) bake(km); }

  void light() {
    const double el = s.sunElev, dark = s.dark, day = s.day = smooth(-0.12, 0.25, el), golden = s.golden = smooth(0.45, 0.02, el) * smooth(-0.15, 0.02, el), clearSky = 1 - dark;
    s.night = day < 0.25; s.deckNight = 1 - day; s.nightK = clampd(1 - day + dark * 0.6, 0, 1); // (a flight deck's own lamps come up as the daylight goes; running lights: full after dark or in murk)
    s.lightsK = lo(1, hi(0, 1 - smooth(-0.12, 0.16, el)) + dark * 0.5); // (the windows come on one by one through the dusk, all of them by nightfall: src/buildings.js)
    { auto r4 = [](double v) { return jround(v * 1e4); }; const V3 k = {r4(s.sunDir.x), r4(s.sunDir.y), r4(s.sunDir.z)}; if (!sky || k.x != skySun.x || k.y != skySun.y || k.z != skySun.z || s.haze != skyHaze) { sky = 1; skySun = k; skyHaze = s.haze; bake(0.6); s.gen++; if (s.alt != 0.6) bake(s.alt); } }
    // the sun's colour through the air, warmer at the golden hour; at night the moon's (cool and dim, by its phase), or just the stars'
    const V3 trans = sunThrough(s.sunDir, s.haze); const double tm = hi(most(trans), 1e-4); const V3 sun = s.sunTint = mixed(trans * (1 / tm), mixed({1, 0.97, 0.92}, {1, 0.62, 0.32}, golden), 0.45);
    const double mUp = smooth(-0.02, 0.12, s.moonElev), moonK = s.moonK = s.moonBright * mUp * clearSky * (1 - 0.75 * s.cover);
    s.sunCol = sun; s.sunI = 3.2 * day * (1 - dark * 0.85) * s.kSun; if (el < 0) { s.sunCol = hexOf(0x9fb6e6); s.sunI = (0.1 + 1.3 * moonK) * clearSky; }
    s.lightDir = el >= 0 ? s.sunDir : mUp > 0 ? game::unit(V3{s.moonDir.x, hi(s.moonDir.y, 0.22), s.moonDir.z}) : game::unit(V3{0.25, 1, 0.15});
    // the sky's light on the land goes with the sky, not with the sun: a clear one still glows when the sun is down, and the land under it was black (#1063). leafSky: how much of it the
    // leaves pass on among themselves (gfx/materials/include/leaf_light.glsl leafSky), once the sun is low and hills stand before it; none by day, when the sun does
    const double dusk = smooth(-0.16, 0.1, el); s.leafSky = 5 * golden;
    auto grey = [](double k) { return hexOf(0x808890) * k; };
    const V3 skyC = s.hemiCol = mixed(mixed(mixed(hexOf(0x9ec4ff), hexOf(0xffb27a), golden * 0.5), hexOf(0x0a1020), 1 - dusk), grey(0.3 + dusk * 0.7), dark * 0.85); s.hemiGnd = hexOf(0x4a4436) * (0.3 + dusk * 0.7);
    s.hemiI = (0.25 + dusk * 0.9) * (1 + (s.kSky - 1) * dusk) + (el < 0 ? 0.08 + 0.4 * moonK : 0); balance(sun, day);
    // the haze: the sky's own horizon colour, greyed by the clouds' cover; the low sun's glow stays in the sky, not in the flat colour. A moonlit night's is the faint blue
    // of its sky (the dome adds the same), so far hills fade into it, not black
    V3 hz = s.horizon; const V3 zen = s.zenith; const double top = most(hz); if (top > 0.95) hz = hz * (0.95 / top);
    V3 fog = mixed(hz, hexOf(0x9aa1aa) * (0.25 + 0.75 * day), dark * 0.9); if (s.desert) fog = mixed(fog, hexOf(0xe8c9a6) * (0.2 + 0.8 * day), 0.2 * day);
    const V3 moonSky = s.moonSky = V3{0.006, 0.011, 0.024} * (moonK * (1 - day)); fog = fog + moonSky * 1.3; s.fogC = fog;
    // (a clear day's is thick enough that each ridge stands off from the one behind it, more in the low sun, and always clearer than under cumulus: #874)
    const bool own = !s.foggy; s.fogBase = s.murk * (s.clear ? 1 + 1.8 * day + 0.4 * golden : s.cover || s.foggy ? 1.5 : 1.5 + 1.2 * day) * (s.coarse ? 1.3 : 1); s.densNow = s.fogBase; s.fogNow = fog;
    s.falloff = own && s.hazeH ? 1 / s.hazeH : s.foggy ? 1.0 / 220 : s.cover ? 1.0 / 1400 : 1.0 / 1200; s.floor = own && s.hazeFloor == s.hazeFloor ? s.hazeFloor : s.fogFloor == s.fogFloor ? s.fogFloor : s.water;
    s.glow = sun * ((0.4 + golden * 1.1) * day * (1 - dark * 0.9));
    s.mix = s.mixNow = (1 - s.cover * 0.85) * (1 - smooth(0.2, 0.8, dark)) * (s.foggy ? 0.4 : 1); // (how much the haze takes the sky's colour; ext: how much bluer it scatters, less in the low sun: yellow light in it came out green)
    { const double b = clearSky * day * (own ? s.hazeBlue : 1) * (1 - 0.85 * golden); s.ext = {1 - 0.28 * b, 1 - 0.06 * b, 1 + 0.32 * b}; }
    s.seaSun = s.sunCol * (s.sunI / 3.2); s.seaZen = mixed(zen * 1.3, skyC * (0.55 + 0.45 * day), 0.35 + dark * 0.6); s.seaHor = mixed(fog, {1, 0.75, 0.5}, golden * 0.3); s.seaAmb = 0.25 + 0.75 * day; s.seaRough = s.turb * 0.5;
    // the dome: the sun's disc, the stars (a bright moon washes out the faint ones), the moon lit from the sun's side by its phase, reddened low down as the sun is, pale by day
    const V3 sunLit = sun * (1.1 * smooth(-0.1, 0.05, el) * (1 - dark * 0.7) + 0.03), high = zen * 0.7 + hz * 0.35;
    s.disc = trans * (60 * clearSky * smooth(-0.03, 0, el)); s.stars = (1 - smooth(-0.25, 0.02, el)) * clearSky * (1 - 0.45 * moonK); s.grey = s.foggy ? 0.6 : 0;
    {
      const V3 md = s.moonDir, sd = s.sunDir; const double i = PI - s.moonE; V3 side = sd + md * -dot(sd, md); if (dot(side, side) < 1e-6) side = V3{0, 1, 0} + md * -md.y; s.moonLit = game::unit(md * -fcos(i) + game::unit(side) * fsin(i));
      const V3 mt = sunThrough(md, s.haze); const double m = hi(most(mt), 1e-4), k = (1 - dark * 0.95) * smooth(-0.03, 0, s.moonElev) * (0.6 + 1.6 * (1 - day)); s.moonCol = mixed(mt * (1 / m), {1, 0.97, 0.92}, 0.5) * (k * lo(1, m * 1.5)); s.moonGlow = s.moonCol * (0.05 * (1 - day) * s.moonFrac * (0.6 + 0.4 * s.haze));
    }
    s.deckOp = s.cover; s.deckBelow = mixed(fog, hexOf(0xb5bbc2) * (0.15 + day * 0.85), 0.5) * (0.72 * (1 - dark * 0.5)); s.deckLit = sunLit; s.deckAmb = high * 0.8;
    // the clouds: under a bright moon they glow grey against the deep blue, not black. cLit, cShade: the smoke's, so it matches them
    s.cSun = el < 0 ? hexOf(0x8aa4d6) * ((0.015 + 0.3 * moonK) * clearSky) : sun * (1.15 * day * (1 - dark * 0.75)); const double dim = 0.2 + 0.8 * day;
    s.cTop = mixed(zen * 1.15 + hz * 0.3, grey(0.55 * dim), dark * 0.8) + moonSky * 8; s.cBottom = mixed(s.hemiGnd * 0.5 + hz * 0.3, grey(0.35 * dim), dark * 0.7) + moonSky * 6; s.cLit = s.cSun * 0.85 + s.cTop; s.cShade = s.cTop * 0.9;
    if (F && (!cloudLit || len(s.lightDir - lit) > 0.001)) shine();
    // what a shiny surface reflects; the lamps: the street's on their photocells in the last of the dusk, the airport's at night and in murk
    s.envK = 0.25 + 0.75 * day; s.envGnd = s.hemiGnd * 0.6; s.lampsOn = smooth(0.3, 0.55, s.lightsK); s.windows = smooth(0, 0.12, s.lightsK); s.lights = s.night || dark > 0.55; climb(0);
  }
  // The aerial photos are white-balanced for daylight: a sunlit field in them is its true colour. The game lights them with its sun and a blue sky fill, which on flat
  // sunlit ground was as strong as the sun: blue 1.8x red, the Grand Canyon's red rock grey and Lauterbrunnen's meadows teal (#565). wb divides that light's colour back out
  // of the photo, so flat sunlit ground shows the photo's colour and slopes facing away still go cool. By day only. rockSun: the walls in shade (shaders.js rockBands)
  void balance(V3 sun, double day) {
    const V3 L = sun * (s.sunI * hi(s.sunDir.y, 0)) + s.hemiCol * (s.hemiI * (1 + LEAN_K[3])); const double y = 0.2126 * L.x + 0.7152 * L.y + 0.0722 * L.z, g = 1 + (s.gain - 1) * day;
    auto f = [&](double v, double t) { return g * (1 + (t - 1) * day) * clampd(1 + (y / hi(v, 1e-4) - 1) * day, 0.5, 2); }; s.wb = {f(L.x, s.tint.x), f(L.y, s.tint.y), f(L.z, s.tint.z)}; s.wbSat = 1 + (s.sat - 1) * day; s.rockSun = s.sunDir; s.rockDay = day;
  }

  // ---- a frame. at: the camera, vel: how fast it goes (m/s)
  int frame(double dt, double t, V3 at, V3 vel) {
    int told = 0; s.t = t; s.eye = at; const V3 wind = s.windBase;
    if (rnd() < dt * 1.5) { const double a = rnd(), b = rnd(), c = rnd(); s.gustT = V3{(a - 0.5) * 2, (b - 0.5) * 1.2, (c - 0.5) * 2} * (s.turb * 4); } s.gust = mixed(s.gust, s.gustT, lo(1, dt * 2));
    // the sea, the clouds and the decks are kept under the camera; the decks drift with the wind
    auto snap = [](double v, double g) { return jround(v / g) * g; }; auto cell = [](double v) { return __builtin_trunc(v / 4000) * 4000; }; s.seaX = snap(at.x, 2000); s.seaZ = snap(at.z, 2000); s.deckX = cell(at.x); s.deckZ = cell(at.z); s.offX -= wind.x * dt / 9000; s.offZ -= wind.z * dt / 9000;
    if (F && (!wraps || hyp2(at.x - wrapped.x, at.z - wrapped.z) > 3000)) { wraps = 1; wrapped = at; wrap(at.x, at.z); }
    // white in a cloud, clear air over an overcast
    const double ic = inCloud(at); const bool above = s.cover && at.y > deckY() + 300; s.densNow = above ? 0.00003 : s.fogBase + ic * 0.03; s.mixNow = above ? 1 : s.mix * (1 - ic);
    s.fogNow = ic > 0 ? mixed(s.fogC, hexOf(0xd8dde3) * (0.3 + 0.7 * smooth(-0.1, 0.25, s.sunElev)), ic) : s.fogC; s.over = above; s.domeOn = !s.cover || above;
    falls(dt, wind, at, vel);
    // lightning: the sky's light up at once and down in a quarter of a second (by the clock, however many frames that is), then the light as it was
    if (s.storm) { s.nextBolt -= dt; if (s.nextBolt < 0) { s.nextBolt = 4 + rnd() * 10; s.flash = 1; s.boltIn = 0.5 + rnd() * 4; s.boltPower = rnd(); told |= BOLT; } }
    if (s.flash > 0) { s.flash -= dt * 4; s.hemiI += hi(0, s.flash) * 180 * dt; } else if (s.flash > -1) { s.flash = -2; light(); told |= RELIT; }
    climb(dt); if (under > 0) s.cloudK = s.sheetK = 0; return told; // (no clouds to be seen from under water)
  }
  void falls(double dt, V3 wind, V3 at, V3 vel) {
    const bool below = at.y < s.cloudBase + 200; s.rainOn = rain.on = s.rain > 0 && below; s.snowOn = snow.on = s.snow > 0 && below; rain.many = (int)fl(5000 * lo(1, s.rain * 0.7)); snow.many = 5000;
    auto go = [&](Shower& f, double down) { if (!f.on) return; const V3 v = V3{wind.x, down, wind.z} - vel; f.move = f.move + v * dt; f.tail = v * 0.0375; f.steps++; f.dt += dt; }; go(rain, -14); go(snow, -1.5);
  }
  // Flying high: the sky darkens to black (its table baked again from the camera's height), stars come out by day, the horizon drops and curves (the dome draws the round Earth
  // beyond the local world), the cumulus and the overcast become a sea of cloud seen from above, and the haze below takes the real air's column. Below 5 km: as light() left it
  void climb(double dt) {
    const double h = s.eye.y; s.starsNow = s.stars; s.discNow = s.disc; s.moonNow = s.moonCol; s.cloudK = 1; s.seaScale = 1; s.sheetK = 0; s.space = s.up = 0; s.cloudCov = s.cover ? 0.92 : s.clouds * 0.45;
    s.aloft = h >= HIGH_AT; if (!s.aloft) { if (s.alt != 0.6) height(0.6); since = 1; return; }
    const double k = s.up = smooth(6000, 16000, h), km = h / 1000; s.space = s.earth ? k : 0; s.planetCam = {s.eye.x / 1000, PLANET_R + km, s.eye.z / 1000}; s.planetC = (s.eye.x * s.eye.x + h * h + s.eye.z * s.eye.z) / 1e6 + 2 * PLANET_R * h / 1000;
    const double want = 0.6 + hi(0, km - 0.6) * smooth(HIGH_AT, 11000, h); since += dt; if (since >= 0.12 && ab(want - s.alt) > 0.03 + 0.015 * s.alt) { s.alt = want; bake(want); since = 0; } // (at most 8 times a second as we climb)
    s.starsNow = hi(s.stars, 0.45 * smooth(22000, 45000, h)); const double dip = facos(PLANET_R / (PLANET_R + s.alt)); // (the horizon sinks as we climb: the sun sets later up here)
    s.discNow = mixed(s.disc, sunThrough(s.sunDir, s.haze, s.alt) * (60 * (1 - s.dark * (1 - k)) * smooth(-dip - 0.03, -dip, s.sunElev)), k); s.moonNow = mixed(s.moonCol, V3{2.2, 2.2, 2.15} * smooth(-0.3, -0.05, s.moonElev), k); // (the moon above the air: white and bright by day too)
    s.cloudK = 1 - smooth(8000, 14000, h); s.seaScale = lo(1, s.fogEnd * 2.04 / 300000); // (the sea is 300 km across: trimmed to just past the far terrain, so its hazed-out corners can't show)
    s.sheetK = s.cloudCov > 0.01 ? smooth(7000, 13000, h) : 0; s.sheet = {s.eye.x, s.cloudBase * (s.cover ? 0.75 : 1) + (s.cover ? 450 : 700), s.eye.z}; s.sheetSize = lo(s.fogEnd, 200000) * 2.6;
  }
  double since;
  // a flight's start: the clocks, the gusts, the lightning and the clouds' drift
  void reset(u32 seed) { rnd.a = seed; under = 0; s.eye = {}; s.gust = s.gustT = {}; wraps = 0; s.offX = s.offZ = 0; s.nextBolt = 5; s.flash = 0; since = 1; rain.steps = snow.steps = 0; rain.dt = snow.dt = 0; rain.move = snow.move = {}; climb(0); }

  // ---- into the frame's air
  void give(Air& A) const {
    AirIn& a = A.in; auto p3 = [](double* o, V3 v) { o[0] = v.x; o[1] = v.y; o[2] = v.z; }; static const V3 TOP_SUN = {1.06 * 2.2, 1.15 * 2.2, 1.3 * 2.2}, NIGHT_SIDE = {0.12, 0.17, 0.26};
    p3(a.fogCol, s.fogNow); a.fogNear[0] = -1; a.fogFar[0] = 1; a.fogOn[0] = a.lite[0] = a.liteOn[0] = 1; a.skyMix[0] = s.mixNow; p3(a.ext, s.ext); a.fogEnd[0] = s.fogEnd; p3(a.glow, s.glow); p3(a.fogSunDir, s.sunDir); a.falloff[0] = s.falloff; a.base[0] = s.floor; a.dens[0] = s.densNow; a.high[0] = s.up; a.under[0] = under; a.build[0] = s.cover || s.foggy ? 0 : 1500 * s.fogBase / s.densNow; /* (none inside a cloud: it starts at the eye) */
    a.sunOn[0] = a.hemiOn[0] = 1; p3(a.sunCol, s.sunCol); a.sunI[0] = s.sunI; p3(a.light, s.lightDir); a.sunY[0] = s.sunDir.y; a.sunElev[0] = s.sunElev; p3(a.hemiCol, s.hemiCol); p3(a.hemiGnd, s.hemiGnd); a.hemiI[0] = s.hemiI; a.leafSky[0] = s.leafSky; p3(a.hemiPos, {0, 1, 0});
    p3(a.envHz, s.horizon); p3(a.envZen, s.zenith); p3(a.envGnd, s.envGnd); a.envK[0] = s.envK; p3(a.leanSky, s.hemiCol * s.hemiI); memcpy(a.leanK, LEAN_K, sizeof LEAN_K);
    p3(a.skySun, s.sunDir); p3(a.disc, s.discNow); a.stars[0] = s.starsNow; a.grey[0] = s.grey; p3(a.greyCol, s.fogC); a.space[0] = s.space; p3(a.moonDir, s.moonDir); p3(a.moonLit, s.moonLit); p3(a.moonCol, s.moonNow); p3(a.moonGlow, s.moonGlow); p3(a.moonSky, s.moonSky); a.moonR[0] = 0.019;
    memcpy(a.ecef, ecef, sizeof ecef); a.cloudCov[0] = s.cloudCov; p3(a.sunLight, TOP_SUN); p3(a.planetAmb, NIGHT_SIDE); a.clock[0] = a.seaClock[0] = s.t; p3(a.planetCam, s.planetCam); a.planetC[0] = s.planetC; a.cloudOff[0] = s.offX; a.cloudOff[1] = s.offZ;
  }
};
static_assert(__builtin_offsetof(Weather, s) == 0);

EX(wxNew) Weather* wxNew(u32 seed) {
  Weather* w = (Weather*)halloc(sizeof(Weather)); memset((void*)w, 0, sizeof *w); WeatherNums& s = w->s; s.sunLat = s.fogFloor = s.hazeFloor = __builtin_nan(""); s.kSun = s.kSky = s.hazeBlue = s.sat = s.gain = s.haze = 1; s.tint = {1, 1, 1};
  s.horizon = {0.55, 0.67, 0.82}; s.zenith = {0.2, 0.35, 0.7}; s.alt = s.bakedAt = 0.6; s.fogEnd = 1e9; s.domeOn = 1; w->reset(seed); return w; // (the horizon and the zenith: until the table is read back)
}
EX(wxFree) void wxFree(Weather* w) { hfree(w->th.p); hfree(w->thOf.p); hfree(w); }
EX(wxNames) const char* wxNames() { return WNAMES; }
EX(wxClouds) int wxClouds(Weather* w, CloudField* F, u32 seed, double detail) { w->F = F; w->layClouds(seed, detail); return w->th.n; }
EX(wxHour) void wxHour(Weather* w, double t, double age) { w->hour(t, age); }
EX(wxLight) void wxLight(Weather* w) { w->light(); }
EX(wxSun) double wxSun(const Weather* w) { const V3 c = w->s.sunCol; return (0.2126 * c.x + 0.7152 * c.y + 0.0722 * c.z) * w->s.sunI * hi(0, w->s.lightDir.y); } // (what the sun, at night the moon, gives level ground: what a shadow would take away, stage.h In::sun)
EX(wxWet) double wxWet(const Weather* w) { return w ? lo(1, w->s.rain) : 0; } // (how wet what is paved is, 0 to 1: squares_low.mat wetted)
EX(wxUnder) double wxUnder(Weather* w, double m) { if (m == m) w->under = m; return w->under; } // (tests: how far below the water the eye is; m: put there)
EX(wxDusk) int wxDusk(const Weather* w) { return w->s.sunElev < 0.2 || w->s.dark > 0.6; } // (dim enough for a vehicle's landing light to light the ground)
EX(wxFrame) int wxFrame(Weather* w, double dt, double t, double x, double y, double z, double vx, double vy, double vz) { return w->frame(dt, t, {x, y, z}, {vx, vy, vz}); }
EX(wxWrap) void wxWrap(Weather* w) { if (w->wraps && w->F) w->wrap(w->wrapped.x, w->wrapped.z); }
EX(wxReset) void wxReset(Weather* w, u32 seed) { w->reset(seed); }
EX(wxEcef) double* wxEcef(Weather* w) { return w->ecef; }
EX(wxRising) int wxRising(const Weather* w) { return w->th.n; } // (how many)
EX(wxThermals) Thermal* wxThermals(Weather* w) { return w->th.p; }
}
