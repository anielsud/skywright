// The air of a frame: its light, haze and sky as the materials take them (the World's weather's numbers, weather.h give; the camera's and the tier's looks: src/airK.js; the frame-wide
// slots: gfx/materials/CONVENTIONS.md). The numbers come in as one run (AIR_IN); what is made of them is one run of floats
// (AIR_OUT) that every reader's parameters point into (record.h Look): the global slots, the dome, the water, the clouds, the
// rain, the falls. How the work is kept to what matters: all but the camera's own part is made again only when a number that came
// in has changed; a reader is sent only the parameters that differ from what it has. tools/test/ref/air.js is the JavaScript this
// was checked against.
#pragma once
#include "record.h"
#include "fmath.h"
namespace game {
// (in: build: metres over which the haze comes to its full strength, so what is near stays clear; ring*: the sky's colour near the horizon by direction, skies.h SkyTable.rows; sp*: the haze over the ground from high up, down;
// under: how far below the water the eye is (m; 0: it isn't); lean, look, shade, hdr, tone*, film: quality.js; after `eye`: what changes with the camera or the clock)
#define AIR_IN(X) X(fogCol, 3) X(fogNear, 1) X(fogFar, 1) X(fogOn, 1) X(lite, 1) X(liteOn, 1) X(skyMix, 1) X(ext, 3) X(fogEnd, 1) X(glow, 3) X(fogSunDir, 3) X(falloff, 1) X(base, 1) X(dens, 1) X(high, 1) X(build, 1) X(under, 1) \
  X(ringA, 3) X(ringB, 3) X(ringK, 3) X(ringP, 3) X(ringZ, 3) X(spA, 3) X(spB, 3) X(spK, 3) X(spP, 3) X(spTau, 1) X(spAlt, 1) \
  X(sunOn, 1) X(sunCol, 3) X(sunI, 1) X(light, 3) X(sunY, 1) X(sunElev, 1) X(hemiOn, 1) X(hemiCol, 3) X(hemiGnd, 3) X(hemiI, 1) X(leafSky, 1) X(hemiPos, 3) \
  X(envHz, 3) X(envZen, 3) X(envGnd, 3) X(envK, 1) X(leanSky, 3) X(leanK, 4) X(exposure, 1) X(hdrOn, 1) X(hdrGain, 1) X(hdrThr, 1) X(lookOn, 1) X(lookEnv, 1) X(lookK, 1) X(lookGlass, 1) X(lookSheen, 1) X(shadeOn, 1) X(shadeFill, 1) X(toneHemi, 1) X(toneEnv, 1) X(film, 1) \
  X(skySun, 3) X(disc, 3) X(stars, 1) X(grey, 1) X(greyCol, 3) X(space, 1) X(moonDir, 3) X(moonLit, 3) X(moonCol, 3) X(moonGlow, 3) X(moonSky, 3) X(moonR, 1) \
  X(ecef, 9) X(cloudCov, 1) X(sunLight, 3) X(planetAmb, 3) \
  X(eye, 3) X(P, 16) X(V, 16) X(crowd, 1) X(clock, 1) X(seaClock, 1) X(planetCam, 3) X(planetC, 1) X(cloudOff, 2)
#define AIR_OUT(X) X(slots, 120) X(fogLin, 4) X(fogMode, 4) X(fogSun, 4) X(fogLA, 3) X(fogLB, 3) X(fogLC, 3) X(fogLP, 3) X(fogLZ, 3) X(fogLExt, 3) X(fogLGlow, 3) X(fogLSF, 4) X(fogLH, 4) \
  X(sunDir, 3) X(sunDisc, 3) X(stars, 1) X(grey, 1) X(greyCol, 3) X(uTime, 1) X(space, 1) X(moonDir, 3) X(moonLit, 3) X(moonCol, 3) X(moonGlow, 3) X(moonSky, 3) X(moonR, 1) X(skyLSF, 4) X(clip, 16) \
  X(planetCam, 3) X(planetC, 1) X(toEcef, 9) X(cloudCov, 1) X(cloudOff, 2) X(sunLight, 3) X(planetAmb, 3) X(fogEnd, 1) X(melt, 2) X(meltClip, 16) X(meltScale, 3) X(sea, 1)
#define A_IN(k, n) double k[n];
#define A_OUT(k, n) float k[n];
#define A_NAME(k, n) #k ":" #n " "
struct AirIn { AIR_IN(A_IN) }; struct AirOut { AIR_OUT(A_OUT) };
static const char ANAMES[] = AIR_IN(A_NAME) "|" AIR_OUT(A_NAME);
enum { G_sunDir = 0, G_sunColor, G_film, G_hemiDir = 4, G_hemiSky, G_hemiGround, G_fogLin = 10, G_fogMode, G_fogSun, G_fogLA, G_fogLB, G_fogLC, G_fogLP, G_fogLZ, G_fogLExt, G_fogLGlow, G_fogLSF, G_fogLH, G_envLite, G_envZen, G_envGnd, G_leanSky, G_leanK, G_hdr, G_shFill, G_look };
static const double LOG2E = 1.4426950408889634;
static double ramp(double a, double b, double x) { const double t = lo(1, hi(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
static double lumOf(const double* v) { return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; }
static void toned(double* v, double k) { if (k == 1) return; const double y = lumOf(v); for (int i = 0; i < 3; i++) v[i] = y + (v[i] - y) * k; }
static V3 unit(const double* v) { const double l = sq(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]); return l > 0 ? V3{v[0] / l, v[1] / l, v[2] / l} : V3{0, 0, 0}; }
// the light the unlit water is in: the sun's and the sky's, 0.05 to 1
static double litBy(const AirIn& a) { return lo(1, hi(0.05, (lumOf(a.hemiCol) * a.hemiI[0] * 1.5 + lumOf(a.sunCol) * a.sunI[0] * hi(a.sunY[0], 0)) / 4.5)); }
struct Weather; struct SkyTable;
struct Air {
  Weather* w; // (the World's it is made from: weather.h)
  const Row<SkyTable*>* tables; // (the sky's, a World each: skies.h)
  AirIn in, was; AirOut o; double wb[3], fall, foot, grade[3]; float sent[120]; u32 has, told; i32 up; Tape t; // (wb: airK.js wbK; fall, foot: the haze's falloff and base; has, told: the slots there are, and sent)
  static void put(float* o, const double* v, int n = 3) { for (int i = 0; i < n; i++) o[i] = (float)v[i]; }
  void slot(int k, double x, double y, double z, double w) { float* s = o.slots + k * 4; s[0] = (float)x; s[1] = (float)y; s[2] = (float)z; s[3] = (float)w; has |= 1u << k; }
  void slot(int k, const float* v, int n = 3) { float* s = o.slots + k * 4; for (int i = 0; i < 4; i++) s[i] = i < n ? v[i] : 0; has |= 1u << k; }
  // the haze's sums that don't depend on the point (shaders.js fogLiteV): the horizon's ring and the zenith mixed with the fog's
  // colour by the sky mix, the extinction by colour, the sun's glow; from high up (6 to 16 km) the air column's between the ground
  // and the camera: it thins 8 km per e-fold, sea level its base, no least density, no glow, no fading out at the far terrain
  // (the planet in the dome carries on beyond it). Till the sky's table has been read from up there (spAlt) the near haze's stay
  void haze() {
    const AirIn& a = in; const double sm = a.skyMix[0] * (a.fogCol[0] + a.fogCol[1] + a.fogCol[2] > 1e-4 ? 1 : 0), u = 1 - sm, k = a.spAlt[0] >= 4 ? a.high[0] : 0, j = 1 - k, fend = hi(a.fogEnd[0], 1); static const double SP[3] = {0.4279 * LOG2E, 1 * LOG2E, 2.4414 * LOG2E};
    double A[3], B[3], C[3], P[3], Z[3], E[3], G[3];
    for (int i = 0; i < 3; i++) {
      A[i] = a.fogCol[i] * u + a.ringA[i] * sm; B[i] = a.ringB[i] * sm; C[i] = a.ringK[i] * sm; P[i] = a.ringP[i] * sm; Z[i] = a.fogCol[i] * u + a.ringZ[i] * sm; E[i] = (1 + (a.ext[i] - 1) * sm) * LOG2E;
      if (k > 0) { A[i] = A[i] * j + a.spA[i] * k; B[i] = B[i] * j + a.spB[i] * k; C[i] = C[i] * j + a.spK[i] * k; P[i] = P[i] * j + a.spP[i] * k; E[i] += (SP[i] - E[i]) * k; }
    }
    // (towards the sun the haze goes to a bright sky's colour, half the sun's own in it, so much of the way as the glow is strong: a glow only added on ran past white in red and green, not in blue, and came out lemon)
    { const double g = hi(hi(a.glow[0], a.glow[1]), hi(a.glow[2], 1e-6)), f = lo(1, g) * j; for (int i = 0; i < 3; i++) G[i] = f * hi(0, 0.5 + 0.5 * a.glow[i] / g - (A[i] + B[i] + C[i] + P[i])); }
    film(); graded(A, 1); graded(Z, 1); graded(B, 0); graded(C, 0); graded(P, 0); graded(G, 0); double flat[3] = {a.fogCol[0], a.fogCol[1], a.fogCol[2]}; graded(flat, 1);
    put(o.fogLA, A); put(o.fogLB, B); put(o.fogLC, C); put(o.fogLP, P); put(o.fogLZ, Z); put(o.fogLExt, E); put(o.fogLGlow, G);
    const double hl = hyp2(a.fogSunDir[0], a.fogSunDir[2]), sf[4] = {hl > 1e-4 ? a.fogSunDir[0] / hl : 1, hl > 1e-4 ? a.fogSunDir[2] / hl : 0, 1 / (fend * 0.55) * j, 0.45 / 0.55 * j + k}; put(o.fogLSF, sf, 4); put(o.skyLSF, sf, 2);
    fall = a.falloff[0] * j + k / 8000; foot = a.base[0] * j; const double lh[4] = {fall, foot, a.dens[0] * j + a.spTau[0] / 8000 * k, 0.3 * j}; put(o.fogLH, lh, 4); put(o.fogSun, a.fogSunDir);
    put(o.fogLin, flat); o.fogLin[3] = a.fogOn[0] && !a.lite[0] ? (float)a.fogNear[0] : -1; o.fogMode[0] = (float)a.fogFar[0]; o.fogMode[1] = (float)a.liteOn[0]; o.fogMode[3] = (float)(a.build[0] * j);
    if (a.under[0] > 0) murk();
  }
  // light as the screen shows it (output.glsl acesFilmic, srgbEncode): the haze's colours are the screen's, the sky's are light
  void shown(double* c) const {
    static const double M[2][9] = {{0.59719, 0.35458, 0.04823, 0.07600, 0.90834, 0.01566, 0.02840, 0.13383, 0.83777}, {1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602}}; double v[3];
    for (int i = 0; i < 3; i++) { v[i] = 0; for (int k = 0; k < 3; k++) v[i] += M[0][i * 3 + k] * c[k] * in.exposure[0] / 0.6; v[i] = (v[i] * (v[i] + 0.0245786) - 0.000090537) / (v[i] * (0.983729 * v[i] + 0.4329510) + 0.238081); }
    for (int i = 0; i < 3; i++) { double x = 0; for (int k = 0; k < 3; k++) x += M[1][i * 3 + k] * v[k]; x = clampd(x, 0, 1); c[i] = x <= 0.0031308 ? x * 12.92 : 1.055 * fpow(x, 1 / 2.4) - 0.055; }
  }
  float sea[3];
  // under water: nothing but the water's own colour a few tens of metres off, whichever way one looks, up too; darker the deeper, red gone first
  void murk() {
    static const double TEAL[3] = {0.07, 0.34, 0.38}, RED[3] = {2.2, 1, 0.9}; const AirIn& a = in; const double light = 0.65 * litBy(a) * fexp(-0.05 * a.under[0]); double c[3], E[3]; const double none[3] = {0, 0, 0};
    for (int i = 0; i < 3; i++) { c[i] = TEAL[i] * light; E[i] = RED[i] * LOG2E; sea[i] = (float)c[i]; } shown(c); graded(c, 1); put(o.fogLA, c); put(o.fogLZ, c); put(o.fogLB, none); put(o.fogLC, none); put(o.fogLP, none); put(o.fogLGlow, none); put(o.fogLExt, E);
    fall = 1e-3; foot = 0; const double sf[4] = {o.fogLSF[0], o.fogLSF[1], 0, 0}, lh[4] = {fall, foot, 0.09, 1}; put(o.fogLSF, sf, 4); put(o.fogLH, lh, 4); o.fogMode[3] = 0;
  }
  // the film grade (#874) of the hour: contrast, saturation, warmth (warm lights, cool shade), most of it by day and in the low sun, less under cloud. The materials do it to their own colours
  // (gfx/materials/include/output.glsl filmGrade: the same sums), the haze has it done here: k 1 for its colours, 0 for what is added to one
  void film() {
    const AirIn& a = in; for (double& v : grade) v = 0; if (!(a.film[0] > 0)) return; /* (what isn't a number is no) */
    const double day = ramp(-0.1, 0.2, a.sunElev[0]), sun = day * lo(1, a.sunI[0] / 2.5), low = hi(0, 1 - ab(a.sunElev[0] - 0.08) / 0.3) * sun; grade[0] = 0.05 + 0.09 * day; grade[1] = 0.04 + 0.06 * sun; grade[2] = 0.02 + 0.05 * sun + 0.03 * low;
  }
  void graded(double* c, double k) const {
    static const double T[3] = {1, 0.25, -1}, P = 0.4; const double y = lumOf(c); for (int i = 0; i < 3; i++) { const double v = c[i] + (c[i] - y) * grade[1]; c[i] = v + (v - P * k) * (grade[0] + grade[2] * T[i]) + 0.04 * k * grade[2] * T[i]; }
  }
  // the ground photo's white balance (World.groundWB: the game's own light divided back out of the photo) by the light as it is
  // drawn, the sky's toned, over the same by the World's (src/airK.js wbK)
  void balance() {
    const AirIn& a = in; const double k = a.toneHemi[0]; wb[0] = wb[1] = wb[2] = 1; if (k == 1) return;
    const double q = lo(1, hi(0, (a.sunElev[0] + 0.12) / 0.37)), day = q * q * (3 - 2 * q), s = a.sunI[0] * hi(a.sunY[0], 0), h = a.hemiI[0] * (2 + a.leanK[3]); double S[2][3], f[2][3];
    for (int i = 0; i < 3; i++) S[0][i] = S[1][i] = a.hemiCol[i] * h; toned(S[1], k);
    for (int c = 0; c < 2; c++) { double L[3]; for (int i = 0; i < 3; i++) L[i] = a.sunCol[i] * s + S[c][i]; const double y = lumOf(L); for (int i = 0; i < 3; i++) f[c][i] = lo(2, hi(0.5, 1 + (y / hi(L[i], 1e-4) - 1) * day)); }
    for (int i = 0; i < 3; i++) wb[i] = f[1][i] / f[0][i];
  }
  // the frame-wide slots but the camera's and the crowd's numbers in two of them
  void lights() {
    const AirIn& a = in; const V3 s = unit(a.light), h = unit(a.hemiPos); const double si = a.sunOn[0] ? a.sunI[0] : 0, hi_ = a.hemiOn[0] ? a.hemiI[0] : 0; double v[3]; has = 0;
    slot(G_sunDir, s.x, s.y, s.z, a.exposure[0]); slot(G_sunColor, a.sunCol[0] * si, a.sunCol[1] * si, a.sunCol[2] * si, 0); slot(G_film, grade[0], grade[1], grade[2], 0); slot(G_hemiDir, h.x, h.y, h.z, 0);
    for (int i = 0; i < 3; i++) v[i] = a.hemiCol[i] * hi_; toned(v, a.toneHemi[0]); slot(G_hemiSky, v[0], v[1], v[2], 0); slot(G_hemiGround, a.hemiGnd[0] * hi_, a.hemiGnd[1] * hi_, a.hemiGnd[2] * hi_, a.leafSky[0]);
    if (a.fogOn[0]) slot(G_fogLin, o.fogLin[0], o.fogLin[1], o.fogLin[2], a.fogNear[0]); else slot(G_fogLin, 0, 0, 0, -1); slot(G_fogMode, a.fogOn[0] ? a.fogFar[0] : 1, a.fogOn[0] ? a.liteOn[0] : 0, 0, o.fogMode[3]); // (its z: in ambient's w)
    slot(G_fogSun, o.fogSun); slot(G_fogLA, o.fogLA); slot(G_fogLB, o.fogLB); slot(G_fogLC, o.fogLC); slot(G_fogLP, o.fogLP); slot(G_fogLZ, o.fogLZ); slot(G_fogLExt, o.fogLExt); slot(G_fogLGlow, o.fogLGlow); slot(G_fogLSF, o.fogLSF, 4); slot(G_fogLH, o.fogLH, 4);
    memcpy(v, a.envHz, 24); toned(v, a.toneEnv[0]); slot(G_envLite, v[0], v[1], v[2], a.envK[0]); memcpy(v, a.envZen, 24); toned(v, a.toneEnv[0]); slot(G_envZen, v[0], v[1], v[2], 0); slot(G_envGnd, a.envGnd[0], a.envGnd[1], a.envGnd[2], 0);
    memcpy(v, a.leanSky, 24); toned(v, a.toneHemi[0]); slot(G_leanSky, v[0], v[1], v[2], 0); slot(G_leanK, a.leanK[0], a.leanK[1], a.leanK[2], a.leanK[3]);
    if (a.hdrOn[0]) slot(G_hdr, a.hdrGain[0], a.hdrThr[0], 0, 0); if (a.lookOn[0]) slot(G_look, a.lookEnv[0], a.lookK[0], a.lookGlass[0], a.lookSheen[0] * a.lookEnv[0]); if (a.shadeOn[0]) slot(G_shFill, a.shadeFill[0], 0, 0, 0);
  }
  void sky() {
    const AirIn& a = in; put(o.sunDir, a.skySun); put(o.sunDisc, a.disc); put(o.stars, a.stars, 1); put(o.grey, a.grey, 1); put(o.greyCol, a.greyCol); if (a.under[0] > 0) { o.grey[0] = 1; memcpy(o.greyCol, sea, 12); } put(o.space, a.space, 1);
    put(o.moonDir, a.moonDir); put(o.moonLit, a.moonLit); put(o.moonCol, a.moonCol); put(o.moonGlow, a.moonGlow); put(o.moonSky, a.moonSky); put(o.moonR, a.moonR, 1);
    put(o.toEcef, a.ecef, 9); put(o.cloudCov, a.cloudCov, 1); put(o.sunLight, a.sunLight); put(o.planetAmb, a.planetAmb); put(o.fogEnd, a.fogEnd, 1);
  }
  // a dome's vertex to the screen: the camera's projection times its turn, the z row (0, 0, 0, 1) so that Filament's device domain
  // puts it on the far plane; deep: the z row kept, for the melt sheet (surface_main.vs: z becomes z * -0.5 + 0.5 whatever w is, and must come out as (w - z) / 2)
  void clipOf(double* m, bool deep) const {
    const double *P = in.P, *V = in.V;
    for (int c = 0; c < 4; c++) for (int r = 0; r < 4; r++) { double s = 0; if (c < 3) for (int k = 0; k < 3; k++) s += P[k * 4 + r] * V[c * 4 + k]; m[c * 4 + r] = s + (c == 3 ? P[12 + r] : 0); }
    if (!deep) { m[2] = m[6] = m[10] = 0; m[14] = 1; } else for (int c = 0; c < 4; c++) m[c * 4 + 2] += (c == 3 ? 1 : 0) - m[c * 4 + 3];
  }
  void step() {
    if (differ(&in, &was, __builtin_offsetof(AirIn, eye) / 4)) { haze(); balance(); lights(); sky(); }
    const double y = in.eye[1], e0 = fexp(-fall * hi(y - foot, -200)); o.fogMode[2] = o.slots[G_film * 4 + 3] = (float)e0; o.slots[G_sunColor * 4 + 3] = (float)in.crowd[0]; put(o.sea, in.seaClock, 1);
    if (in.stars[0] > 0.002) put(o.uTime, in.clock, 1); // (the stars' twinkle: sky_low.mat reads the clock for nothing else)
    double m[16]; if (differ(in.P, was.P, 64)) { clipOf(m, false); put(o.clip, m, 16); }
    up = in.space[0] > 0.001 ? 1 : 0;
    if (up) { // (the planet; and from 14 km up the local world melted into it by ground distance, all of it by 80 km: a square of land, sharper and darker than the planet's own picture, showed on it all the way up)
      put(o.planetCam, in.planetCam); put(o.planetC, in.planetC, 1); put(o.cloudOff, in.cloudOff, 2);
      const double x = ramp(14000, 24000, y); if (x > 0) {
        up = 2; o.melt[0] = (float)x; o.melt[1] = (float)ramp(30000, 80000, y); clipOf(m, true); const double r = lo(in.fogEnd[0], 200000) * 1.6, d = y * 0.6; // (d: under the camera; far enough over the land for the depth buffer up there)
        for (int i = 0; i < 4; i++) { m[i] *= r; m[4 + i] *= d; m[8 + i] *= r; } put(o.meltClip, m, 16); o.meltScale[0] = o.meltScale[2] = (float)r; o.meltScale[1] = (float)d;
      }
    }
    was = in;
  }
  // the slots that differ from what the core has, in one record
  void globals() {
    int k = 0; u32 L[32]; for (int i = 0; i < 30; i++) if (has >> i & 1 && (!(told >> i & 1) || differ(sent + i * 4, o.slots + i * 4, 4))) L[k++] = i; if (!k) return;
    u32* p = t.rec(REC_GLOBALS, 1 + 5 * k); *p++ = k; for (int i = 0; i < k; i++, p += 5) { p[0] = L[i]; memcpy(p + 1, o.slots + L[i] * 4, 16); memcpy(sent + L[i] * 4, o.slots + L[i] * 4, 16); told |= 1u << L[i]; }
  }
};
}
