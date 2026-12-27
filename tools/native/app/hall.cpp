#include "hall.h"
#include <algorithm>
#include <math.h>
#include <string.h>
typedef uint8_t u8;
struct Floor; struct Daylight; struct FloorAsk; struct FloorSun;
extern "C" {
const Daylight* game_hgHour(double h); const FloorSun* game_hgFloor(const FloorAsk*); const void* game_roomsList(int lamps, int* n); void game_xareset(); double p_clock();
void pixel_threadBegin(); void pixel_xareset(); void pixel_atrim(); void pixel_tables(const float* lin, const u8* enc); Floor* pixel_hall(int w, int h); int pixel_hallIn(); void pixel_hour(Floor*, const u8* lm); void pixel_shadow(Floor*, int k); void pixel_cast(Floor*, int k, const float* P, int np, const uint32_t* I, int ni, const double* m); const u8* pixel_floorPaint(int w, int h, int y0, int rows); int pixel_soften(Floor*, int k, int r, double share); void pixel_light(const Floor*, const u8* ao, u8* out);
}
static const double HW = 48, HD = 40, EAVE = 16, RIDGE = 21, DOOR[3] = { -20, 28, 15 }, SKY[8] = { -34, -30, -14, -10, 10, 14, 30, 34 }; // (kern/hangar.h; src/hangarFloor.js SKYLIGHTS)
static const int LW = 768, LH = 640; static const double SHARE[2] = { 0.85, 0.95 }; // (its light's grid; the vehicle's shadow from the sun, from the lamp: hangarFloor.js vehShadow, keyShadow)
static const double HERE[16] = { 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 };
static double linear(double c) { return c < 0.04045 ? c * 0.0773993808 : pow(c * 0.9478672986 + 0.0521327014, 2.4); }
static double coded(double c) { return c <= 0.0031308 ? 12.92 * c : 1.055 * pow(c, 1 / 2.4) - 0.055; }
static double lerp(double a, double b, double t) { return a + (b - a) * t; }
void Hall::ask(int tier, double hour, const double* foot, std::vector<float> soup) {
    Job j; j.tier = tier; j.hour = hour; j.stood = foot != nullptr; if (foot) memcpy(j.foot, foot, sizeof j.foot); j.soup = std::move(soup); int n = 0; const double* q = (const double*)game_roomsList(0, &n); if (n) j.feet.assign(q, q + n * 6); q = (const double*)game_roomsList(1, &n); if (n) j.lamps.assign(q, q + n * 2);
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
    for (int k = 0; k < 2; k++) { pixel_shadow(F, k); if (triangles && (k ? tier > 0 : up && D[1] > 0.02)) { pixel_xareset(); pixel_cast(F, k, J.soup.data(), triangles * 3, nullptr, 0, HERE); pixel_xareset(); pixel_soften(F, k, k ? 2 : 1, SHARE[k]); } }
    // the dark along the walls and under what stands there (hangarEnv.js repaintAO)
    std::vector<u8> ao(n * 4, 255), light(n * 4); const int nf = int(J.feet.size() / 6); const double* feet = J.feet.data(); std::vector<double> A(n, 1.0); for (size_t i = 0; i < n; i++) { double x, z; metres(i, x, z); for (double d : { x + HW, HW - x, HD - z }) if (d < 2.5) A[i] *= 1 - 0.45 * (1 - d / 2.5); }
    for (int k = 0; k <= nf; k++) { double q[6]; if (k == nf) { if (!J.stood) break; memcpy(q, J.foot, sizeof q); } else for (int e = 0; e < 6; e++) q[e] = feet[k * 6 + e]; const double c = cos(q[4]), s = sin(q[4]), R = hypot(q[2], q[3]) / 2 + 2; const int x0 = std::max(0, int((q[0] - R + HW) * LW / (2 * HW))), x1 = std::min(LW - 1, int((q[0] + R + HW) * LW / (2 * HW))), y0 = std::max(0, int((q[1] - R + HD) * LH / (2 * HD))), y1 = std::min(LH - 1, int((q[1] + R + HD) * LH / (2 * HD)));
        for (int y = y0; y <= y1; y++) for (int x = x0; x <= x1; x++) { const size_t i = size_t(y) * LW + size_t(x); double X, Z; metres(i, X, Z); X -= q[0]; Z -= q[1]; const double a = fabs(X * c - Z * s), b = fabs(X * s + Z * c); for (int j = 0; j < 6; j++) { const double e = 0.08 + j * 0.16, u = a - std::max(0.025, q[2] / 2 + e - 0.1) + e, v = b - std::max(0.025, q[3] / 2 + e - 0.1) + e; if (hypot(std::max(0.0, u), std::max(0.0, v)) < e) A[i] *= 1 - 0.1 * q[5]; } } }
    for (size_t i = 0; i < n; i++) ao[i * 4] = u8(A[i] * 255); pixel_xareset(); pixel_light(F, ao.data(), light.data()); pixel_xareset(); pixel_atrim();
    const int side = tier > 1 ? 3072 : tier ? 2048 : 1536; static std::vector<u8> S; static int of = 0; const int w = side, h = int(lround(side * HD / HW)); if (of != side) { of = side; S.resize(size_t(w) * size_t(h) * 4); for (int y = 0; y < h; y += 256) { const int m = std::min(256, h - y); pixel_xareset(); memcpy(&S[size_t(y) * size_t(w) * 4], pixel_floorPaint(w, h, y, m), size_t(m) * size_t(w) * 4); } pixel_xareset(); pixel_atrim(); } /* (its paint: kern/floorPaint.h) */ std::vector<u8> px(size_t(w) * size_t(h) * 4, 255);
    for (int y = 0; y < h; y++) { const double v = std::min(LH - 1.0, std::max(0.0, (y + 0.5) * LH / h - 0.5)); const int j = std::min(LH - 2, int(v)); const double fv = v - j; for (int x = 0; x < w; x++) { const double u = std::min(LW - 1.0, std::max(0.0, (x + 0.5) * LW / w - 0.5)); const int i = std::min(LW - 2, int(u)); const double fu = u - i; const u8* a = &light[(size_t(j) * LW + size_t(i)) * 4]; const u8* c = &S[(size_t(y) * size_t(w) + size_t(x)) * 4]; u8* o = &px[(size_t(y) * size_t(w) + size_t(x)) * 4]; for (int e = 0; e < 3; e++) o[e] = u8(c[e] * lerp(lerp(a[e], a[4 + e], fu), lerp(a[LW * 4 + e], a[LW * 4 + 4 + e], fu), fv) / 255); } }
    std::lock_guard<std::mutex> l(lock); out.swap(px); ow = w; oh = h; made = true; ms = p_clock() - t0;
}
