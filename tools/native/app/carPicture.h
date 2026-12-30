// The picture a street's car wears once someone has got into it (#875), as src/roadCar.js paintCar makes it: its bits of the traffic's pictures (carCuts.inc, made of src/roadCarCuts.js), painted its own colour.
//   name   car-<which>-<rrggbb>, or car-<which>-data: how rough and how metal      open   a picture of the app's assets, whole. The bits are kept, the pictures (48 MB, the big one) are not
#pragma once
#include "figure.h"
#include <algorithm>
#include <math.h>
#include <stdio.h>
#include <string.h>
struct CarCuts { const char* name; int w, h, n; int cut[8][6]; }; // (from x, y, w, h, to x, y; in the big picture's texels: the other is half as big)
static const CarCuts CAR_CUTS[] = {
#include "carCuts.inc"
};
static bool carPicture(const char* name, Pixels& to, bool (*open)(const char*, Pixels&)) {
    const CarCuts* C = nullptr; const char* what = nullptr; if (strncmp(name, "car-", 4)) return false; for (const CarCuts& c : CAR_CUTS) if (const size_t n = strlen(c.name); !strncmp(name + 4, c.name, n) && name[4 + n] == '-') { C = &c; what = name + 5 + n; } if (!C) return false;
    static std::map<const CarCuts*, std::pair<Pixels, Pixels>> KEPT; auto& [paint, data] = KEPT[C]; // (as it comes; and data: how much of it is paint, how rough, how metal)
    if (paint.px.empty()) for (const int half : { 0, 1 }) {
        Pixels all, &o = half ? data : paint; if (!open(half ? "assets/traffic/data.webp" : "assets/traffic/atlas.webp", all)) { paint = data = {}; return false; } o.w = C->w; o.h = C->h; o.px.assign(size_t(C->w) * size_t(C->h) * 4, 0);
        for (int k = 0; k < C->n; k++) { // (drawn twice as big, between its own texels only, as a canvas does it)
            const int* q = C->cut[k]; const double of = half ? 0.5 : 1, x0 = q[0] * of, y0 = q[1] * of, x1 = x0 + q[2] * of, y1 = y0 + q[3] * of; const auto at = [](double v, double a, double b, int most, int& i, double& f) { v = std::min(std::max(v, floor(a) + 0.5), ceil(b) - 0.5) - 0.5; i = std::min(most - 1, std::max(0, int(floor(v)))); f = v - i; };
            for (int y = 0; y < q[3]; y++) { int j; double g; at(y0 + (y + 0.5) * of, y0, y1, all.h, j, g); const int j1 = std::min(j + 1, all.h - 1); for (int x = 0; x < q[2]; x++) {
                int i; double f; at(x0 + (x + 0.5) * of, x0, x1, all.w, i, f); const int i1 = std::min(i + 1, all.w - 1); uint8_t* d = &o.px[(size_t(q[5] + y) * size_t(C->w) + size_t(q[4] + x)) * 4]; const auto px = [&](int a, int b) { return &all.px[(size_t(b) * size_t(all.w) + size_t(a)) * 4]; }; const uint8_t *A = px(i, j), *B = px(i1, j), *D = px(i, j1), *E = px(i1, j1);
                for (int e = 0; e < 4; e++) d[e] = uint8_t((A[e] * (1 - f) + B[e] * f) * (1 - g) + (D[e] * (1 - f) + E[e] * f) * g + 0.5); } } }
    }
    const size_t n = paint.px.size(); if (!strcmp(what, "data")) { to = data; for (size_t i = 0; i < n; i += 4) to.px[i] = to.px[i + 3] = 255; return true; }
    unsigned rgb = 0; if (sscanf(what, "%6x", &rgb) != 1) return false; to = paint; static float LIN[256]; if (LIN[255] == 0) for (int i = 0; i < 256; i++) { const double s = i / 255.0; LIN[i] = float(s <= 0.04045 ? s / 12.92 : pow((s + 0.055) / 1.055, 2.4)); }
    std::vector<int16_t> T(65536); for (int e = 0; e < 3; e++) { const double c = LIN[rgb >> (16 - e * 8) & 255]; std::fill(T.begin(), T.end(), int16_t(-1)); /* (few different pairs: each worked out once) */
        for (size_t i = 0; i < n; i += 4) { to.px[i + 3] = 255; const int k = data.px[i]; if (!k) continue; int16_t& v = T[size_t(to.px[i + size_t(e)] << 8 | k)]; if (v < 0) { const double l = LIN[to.px[i + size_t(e)]] * (1 + (c - 1) * k / 255); v = int16_t(floor(255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * pow(l, 1 / 2.4) - 0.055) + 0.5)); } to.px[i + size_t(e)] = uint8_t(v); } }
    return true;
}
