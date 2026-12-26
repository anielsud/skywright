#include "hall.h"
#include <algorithm>
#include <math.h>
#include <string.h>
typedef uint8_t u8;
struct Floor; struct Daylight; struct FloorAsk; struct FloorSun;
extern "C" {
const Daylight* game_hgHour(double h); const FloorSun* game_hgFloor(const FloorAsk*); const void* game_roomsList(int lamps, int* n); void game_xareset(); double p_clock();
void pixel_threadBegin(); void pixel_xareset(); void pixel_atrim(); void pixel_tables(const float* lin, const u8* enc); Floor* pixel_hall(int w, int h); int pixel_hallIn(); void pixel_hour(Floor*, const u8* lm); void pixel_shadow(Floor*, int k); void pixel_cast(Floor*, int k, const float* P, int np, const uint32_t* I, int ni, const double* m); int pixel_soften(Floor*, int k, int r, double share); void pixel_light(const Floor*, const u8* ao, u8* out);
}
static const double HW = 48, HD = 40, EAVE = 16, RIDGE = 21, DOOR[3] = { -20, 28, 15 }, SKY[8] = { -34, -30, -14, -10, 10, 14, 30, 34 }; // (kern/hangar.h; src/hangarFloor.js SKYLIGHTS)
static const int LW = 768, LH = 640; static const double SHARE[2] = { 0.85, 0.95 }; // (its light's grid; the vehicle's shadow from the sun, from the lamp: hangarFloor.js vehShadow, keyShadow)
static double linear(double c) { return c < 0.04045 ? c * 0.0773993808 : pow(c * 0.9478672986 + 0.0521327014, 2.4); }
static double coded(double c) { return c <= 0.0031308 ? 12.92 * c : 1.055 * pow(c, 1 / 2.4) - 0.055; }
static double lerp(double a, double b, double t) { return a + (b - a) * t; }
struct Dice { uint32_t s; double operator()() { s = s * 1664525u + 1013904223u; return s / 4294967296.0; } }; // (hangarEnv.js rng)
struct Ink { double r, g, b; };
// a canvas over the floor, in metres
struct Sheet {
    int w, h; std::vector<float> p; double kx, kz; Sheet(int w_, int h_, Ink c) : w(w_), h(h_), p(size_t(w_) * size_t(h_) * 3), kx(w_ / (2 * HW)), kz(h_ / (2 * HD)) { for (size_t i = 0; i < p.size(); i += 3) { p[i] = float(c.r); p[i + 1] = float(c.g); p[i + 2] = float(c.b); } }
    void lay(int x, int y, Ink c, double a) { float* q = &p[(size_t(y) * size_t(w) + size_t(x)) * 3]; q[0] = float(lerp(q[0], c.r, a)); q[1] = float(lerp(q[1], c.g, a)); q[2] = float(lerp(q[2], c.b, a)); }
    template <class F> void each(double x0, double z0, double x1, double z1, F f) { // (each texel it touches, how much of it)
        x0 = std::max(0.0, (x0 + HW) * kx); x1 = std::min(double(w), (x1 + HW) * kx); z0 = std::max(0.0, (z0 + HD) * kz); z1 = std::min(double(h), (z1 + HD) * kz);
        for (int y = int(z0); y < z1; y++) { const double b = std::min(z1, y + 1.0) - std::max(z0, double(y)); for (int x = int(x0); x < x1; x++) f(x, y, b * (std::min(x1, x + 1.0) - std::max(x0, double(x))), (x + 0.5) / kx - HW, (y + 0.5) / kz - HD); }
    }
    void box(double x0, double z0, double x1, double z1, Ink c, double a) { each(x0, z0, x1, z1, [&](int x, int y, double k, double, double) { lay(x, y, c, a * k); }); }
    void line(double x0, double z0, double x1, double z1, double t, Ink c, double a, double on = 0, double off = 0) { // (along x or z; dashed: on, off)
        t /= 2; if (!on) { box(std::min(x0, x1) - (x0 == x1 ? t : 0), std::min(z0, z1) - (z0 == z1 ? t : 0), std::max(x0, x1) + (x0 == x1 ? t : 0), std::max(z0, z1) + (z0 == z1 ? t : 0), c, a); return; }
        const double l = hypot(x1 - x0, z1 - z0), dx = (x1 - x0) / l, dz = (z1 - z0) / l; for (double s = 0; s < l; s += on + off) { const double e = std::min(l, s + on); line(x0 + dx * s, z0 + dz * s, x0 + dx * e, z0 + dz * e, t * 2, c, a); } }
    void blot(double x, double z, double r, Ink c, double a, double mid = 1, double at = 0) { each(x - r, z - r, x + r, z + r, [&](int i, int j, double k, double X, double Z) { const double d = hypot(X - x, Z - z) / r; if (d < 1) lay(i, j, c, k * (mid == 1 ? a * (1 - d) : d < at ? lerp(a, a * mid, d / at) : a * mid * (1 - (d - at) / (1 - at)))); }); }
    void hatch(double x0, double z0, double x1, double z1, Ink a, Ink b, double t = 0.3) { each(x0, z0, x1, z1, [&](int i, int j, double k, double X, double Z) { const double s = (X - x0 - (Z - z0)) / (t * 2); lay(i, j, s - floor(s) < 0.5 ? a : b, 0.92 * k); }); }
};
// its paint (hangarEnv.js paintDecal), once a size
static Sheet painted(int px) {
    Sheet S(px, int(lround(px * HD / HW)), { 0xc4, 0xc4, 0xc4 }); Dice r{ 21 }; const Ink YELLOW{ 242, 176, 30 }, JOINT{ 28, 27, 26 }, RED{ 0xc8, 0x10, 0x2e }, WHITE{ 0xe8, 0xe8, 0xe8 }, BLACK{ 0x1b, 0x1b, 0x1b };
    for (int i = 0; i < 260; i++) { const double x = (r() - 0.5) * 2 * HW, z = (r() - 0.5) * 2 * HD, d = 2 + r() * 7; const bool dark = r() < 0.6; S.blot(x, z, d, dark ? Ink{ 70, 68, 64 } : Ink{ 205, 205, 200 }, 0.05 + r() * 0.07); }
    for (double x = -HW + 6; x < HW; x += 6) S.line(x, -HD, x, HD, 0.035, JOINT, 0.75); for (double z = -HD + 6; z < HD; z += 6) S.line(-HW, z, HW, z, 0.035, JOINT, 0.75);
    const auto stain = [&](double x, double z, double s, double a) { for (int i = 0; i < 7; i++) { const double X = x + (r() - 0.5) * s, Z = z + (r() - 0.5) * s, R = s * (0.25 + r() * 0.5); S.blot(X, Z, R, { 25, 21, 16 }, a, 0.5, 0.7); } };
    static const double ST[8][4] = { { -34, 1.5, 1.6, 0.6 }, { 35, -31, 2.2, 0.5 }, { 44, -8, 1.4, 0.5 }, { -3, 2.5, 1.2, 0.18 }, { 6, -6, 0.9, 0.15 }, { -46, -11, 1.2, 0.4 }, { -14, -30, 1, 0.3 }, { 33, 12, 1.4, 0.3 } }; for (auto& q : ST) stain(q[0], q[1], q[2], q[3]);
    for (int i = 0; i < 30; i++) { const double x = (r() - 0.5) * 2 * HW * 0.9, z = (r() - 0.5) * 2 * HD * 0.9, s = 0.3 + r() * 0.6; stain(x, z, s, 0.12 + r() * 0.15); }
    S.hatch(-HW, -HD, HW, -HD + 1.2, YELLOW, BLACK); S.hatch(9.4, 24.8, 17.5, 26.3, YELLOW, BLACK); S.hatch(-HW + 0.2, -25, -HW + 1.4, -22, YELLOW, BLACK); for (double z : { -28.5, 2.0, 10.5, 22.0 }) S.hatch(-HW, z - 0.6, -HW + 1, z + 0.6, WHITE, RED, 0.15); for (double z : { -29.0, -11.0, 10.5, 20.0 }) S.hatch(HW - 1, z - 0.6, HW, z + 0.6, WHITE, RED, 0.15);
    S.line(-42.6, -38.5, -42.6, 24, 0.12, YELLOW, 0.95); S.line(39.5, -38.5, 39.5, 24.5, 0.12, YELLOW, 0.95); S.line(-42.6, 24, 8.5, 24, 0.12, YELLOW, 0.95); S.line(0, -38.6, 0, -22, 0.15, YELLOW, 0.95);
    for (int k = 0; k < 2; k++) { const double x = k ? 23.4 : 24, z = k ? 21.4 : 22, t = k ? 0.06 : 0.15, on = k ? 1.2 : 0, off = k ? 0.8 : 0; S.line(-x, -z, x, -z, t, YELLOW, 0.95, on, off); S.line(x, -z, x, z, t, YELLOW, 0.95, on, off); S.line(-x, z, x, z, t, YELLOW, 0.95, on, off); S.line(-x, -z, -x, z, t, YELLOW, 0.95, on, off); }
    for (double z = -26; z < -24; z += 0.05) S.box(-0.35 * (-24 - z), z, 0.35 * (-24 - z), z + 0.05, YELLOW, 0.95); for (double x : { -24.0, 24.0 }) for (double z : { -22.0, 22.0 }) S.box(x - 0.6, z - 0.6, x + 0.6, z + 0.6, YELLOW, 0.95);
    S.box(-HW + 1, -HD + 1.6, HW - 1, -HD + 1.9, { 20, 20, 22 }, 0.95); S.box(-HW + 1, -HD + 1.62, HW - 1, -HD + 1.88, { 150, 150, 150 }, 0.34); /* (its grating: 3 cm bars every 8) */
    static const double DRAIN[5][2] = { { -30, -10 }, { 30, -10 }, { -30, 14 }, { 12, 14 }, { -12, -14 } }; for (auto& q : DRAIN) S.each(q[0] - 0.28, q[1] - 0.28, q[0] + 0.28, q[1] + 0.28, [&](int i, int j, double k, double X, double Z) { if (hypot(X - q[0], Z - q[1]) < 0.28) S.lay(i, j, { 45, 45, 47 }, 0.95 * k); }); return S;
}
void Hall::ask(int tier, double hour, const double* foot, const float* soup, int triangles, const double* root) {
    Job j; j.tier = tier; j.hour = hour; j.stood = foot != nullptr; if (foot) memcpy(j.foot, foot, sizeof j.foot); if (soup && triangles) { j.soup.assign(soup, soup + size_t(triangles) * 9); memcpy(j.root, root, sizeof j.root); } int n = 0; const double* q = (const double*)game_roomsList(0, &n); if (n) j.feet.assign(q, q + n * 6); q = (const double*)game_roomsList(1, &n); if (n) j.lamps.assign(q, q + n * 2);
    game_xareset(); double* D = j.day; memcpy(D, game_hgHour(hour), sizeof j.day); const double a[46] = { 3, EAVE - 1.5, 5, 0, 0, 0, 1, linear(0xf4 / 255.0), linear(0xe6 / 255.0), D[34], 0.95, 1, D[0] * 160, D[1] * 160, D[2] * 160, 0, 0, 0, D[3], D[4], D[5], D[7] != 0 ? D[6] : 0, 0, 0, 0, 1, 0, D[27], D[28], D[29], D[30], D[31], D[32], D[33], double(D[7] != 0), 0.8, 0.30, 0.31, 0.32, 0.75, 1.15, 0.95, 0.85, 0.72, 0.55, 2.5 }; // (kern/hangar.h FloorAsk; hangarFloor.js HANGAR_LOOK)
    game_xareset(); memcpy(j.sun, game_hgFloor((const FloorAsk*)a), sizeof j.sun); memcpy(j.beam, a + 6, sizeof j.beam); game_xareset();
    { std::lock_guard<std::mutex> l(lock); next = std::move(j); due = true; if (!begun) { begun = true; std::thread([this] { for (;;) { Job k; { std::unique_lock<std::mutex> g(lock); told.wait(g, [this] { return due; }); k = std::move(next); due = false; } paint(k); } }).detach(); } } told.notify_all();
}
bool Hall::came() { std::lock_guard<std::mutex> l(lock); if (!made) return false; made = false; px.swap(out); w = ow; h = oh; return true; }
void Hall::paint(const Job& J) { // (on its own thread, the only one: pixel.cpp's globals are a thread's)
    const double t0 = p_clock(); static Floor* F = nullptr; static float lin[256]; static u8 enc[4096]; static double at = -1; static std::vector<u8> pools, sky; const size_t n = size_t(LW) * LH; const double *D = J.day, *s = J.sun; const bool up = D[7] != 0; const int tier = J.tier, triangles = int(J.soup.size() / 9);
    const auto metres = [](size_t i, double& x, double& z) { x = (double(i % LW) + 0.5) * 2 * HW / LW - HW; z = (double(i / LW) + 0.5) * 2 * HD / LH - HD; };
    if (!F) {
        pixel_threadBegin(); for (int i = 0; i < 256; i++) lin[i] = float(linear(i / 255.0)); for (int i = 0; i < 4096; i++) enc[i] = u8(lround(255 * coded(i / 4095.0))); pixel_tables(lin, enc); F = pixel_hall(LW, LH);
        // the lamps' pools, and how much of the door's light there is (hangarEnv.js paintBake)
        const int nl = int(J.lamps.size() / 2); const double* L = J.lamps.data(); pools.assign(n * 3, 0); sky.assign(n, 0);
        for (size_t i = 0; i < n; i++) {
            double x, z, s[3] = {}; metres(i, x, z); const auto pool = [&](double X, double Z, double R, const double (*c)[4], int m) { const double d = hypot(x - X, z - Z) / R; if (d >= 1) return; const double u = d * (m - 1); const int k = int(u); const double a = lerp(c[k][3], c[k + 1][3], u - k); for (int e = 0; e < 3; e++) s[e] += lerp(c[k][e], c[k + 1][e], u - k) * a; };
            static const double LAMP[3][4] = { { 255, 236, 205, 0.55 }, { 255, 230, 195, 0.22 }, { 255, 230, 190, 0 } }, DESK[2][4] = { { 255, 220, 170, 0.25 }, { 255, 220, 170, 0 } }; for (int k = 0; k < nl; k++) pool(L[k * 2], L[k * 2 + 1], 9, LAMP, 3); pool(4, 26, 12, DESK, 2); for (int e = 0; e < 3; e++) pools[i * 3 + size_t(e)] = u8(std::min(255.0, s[e]));
            const double in = (z + HD) / 22; if (in < 1 && x > DOOR[0] - 8 * in && x < DOOR[1] + 8 * in) sky[i] = u8(255 * 0.9 * (1 - in));
        }
    }
    if (J.hour != at) {
        at = J.hour; std::vector<double> v = { HW, HD, EAVE, RIDGE, DOOR[0], DOOR[1], DOOR[2] }; v.insert(v.end(), SKY, SKY + 8); v.push_back(0.8); v.insert(v.end(), s, s + 3); v.push_back(up); v.insert(v.end(), s + 3, s + 15); v.push_back(0.8); v.insert(v.end(), s + 15, s + 18); v.insert(v.end(), J.beam, J.beam + 3); v.push_back(s[18]); if (int(v.size()) == pixel_hallIn()) memcpy((void*)F, v.data(), v.size() * 8);
        std::vector<u8> lm(n * 4, 255); const double k = std::min(1.0, D[36]); for (size_t i = 0; i < n; i++) for (size_t e = 0; e < 3; e++) lm[i * 4 + e] = u8(std::min(255.0, pools[i * 3 + e] * k + std::min(1.0, D[37 + e]) * sky[i])); pixel_xareset(); pixel_hour(F, lm.data());
    }
    for (int k = 0; k < 2; k++) { pixel_shadow(F, k); if (triangles && (k ? tier > 0 : up && D[1] > 0.02)) { pixel_xareset(); pixel_cast(F, k, J.soup.data(), triangles * 3, nullptr, 0, J.root); pixel_xareset(); pixel_soften(F, k, k ? 2 : 1, SHARE[k]); } }
    // the dark along the walls and under what stands there (hangarEnv.js repaintAO)
    std::vector<u8> ao(n * 4, 255), light(n * 4); const int nf = int(J.feet.size() / 6); const double* feet = J.feet.data(); std::vector<double> A(n, 1.0); for (size_t i = 0; i < n; i++) { double x, z; metres(i, x, z); for (double d : { x + HW, HW - x, HD - z }) if (d < 2.5) A[i] *= 1 - 0.45 * (1 - d / 2.5); }
    for (int k = 0; k <= nf; k++) { double q[6]; if (k == nf) { if (!J.stood) break; memcpy(q, J.foot, sizeof q); } else for (int e = 0; e < 6; e++) q[e] = feet[k * 6 + e]; const double c = cos(q[4]), s = sin(q[4]), R = hypot(q[2], q[3]) / 2 + 2; const int x0 = std::max(0, int((q[0] - R + HW) * LW / (2 * HW))), x1 = std::min(LW - 1, int((q[0] + R + HW) * LW / (2 * HW))), y0 = std::max(0, int((q[1] - R + HD) * LH / (2 * HD))), y1 = std::min(LH - 1, int((q[1] + R + HD) * LH / (2 * HD)));
        for (int y = y0; y <= y1; y++) for (int x = x0; x <= x1; x++) { const size_t i = size_t(y) * LW + size_t(x); double X, Z; metres(i, X, Z); X -= q[0]; Z -= q[1]; const double a = fabs(X * c - Z * s), b = fabs(X * s + Z * c); for (int j = 0; j < 6; j++) { const double e = 0.08 + j * 0.16, u = a - std::max(0.025, q[2] / 2 + e - 0.1) + e, v = b - std::max(0.025, q[3] / 2 + e - 0.1) + e; if (hypot(std::max(0.0, u), std::max(0.0, v)) < e) A[i] *= 1 - 0.1 * q[5]; } } }
    for (size_t i = 0; i < n; i++) ao[i * 4] = u8(A[i] * 255); pixel_xareset(); pixel_light(F, ao.data(), light.data()); pixel_xareset(); pixel_atrim();
    const int side = tier > 1 ? 3072 : tier ? 2048 : 1536; static Sheet S = painted(side); if (S.w != side) S = painted(side); const int w = S.w, h = S.h; std::vector<u8> px(size_t(w) * size_t(h) * 4, 255);
    for (int y = 0; y < h; y++) { const double v = std::min(LH - 1.0, std::max(0.0, (y + 0.5) * LH / h - 0.5)); const int j = std::min(LH - 2, int(v)); const double fv = v - j; for (int x = 0; x < w; x++) { const double u = std::min(LW - 1.0, std::max(0.0, (x + 0.5) * LW / w - 0.5)); const int i = std::min(LW - 2, int(u)); const double fu = u - i; const u8* a = &light[(size_t(j) * LW + size_t(i)) * 4]; const float* c = &S.p[(size_t(y) * size_t(w) + size_t(x)) * 3]; u8* o = &px[(size_t(y) * size_t(w) + size_t(x)) * 4]; for (int e = 0; e < 3; e++) o[e] = u8(c[e] * lerp(lerp(a[e], a[4 + e], fu), lerp(a[LW * 4 + e], a[LW * 4 + 4 + e], fu), fv) / 255); } }
    std::lock_guard<std::mutex> l(lock); out.swap(px); ow = w; oh = h; made = true; ms = p_clock() - t0;
}
