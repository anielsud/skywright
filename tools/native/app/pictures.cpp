// A design's picture for the Vehicles menu, in the app: the page asks over the border (kern/border/hangar.h picture), and takes it by its id (Main.java Copied.drawn; src/linkApp.js puts it on its backdrop).
// On the website src/thumbs.js and src/gfx/layers/pictures.js do this; the same steps, the same light. One at a time, while the hangar is drawn: built, its materials waited for, seen once by a
// view of its own, read back. It is seen in the eighth layer alone, which the screen's view leaves out (game.cpp).
#include "pictures.h"
#include "figure.h"
#include "stageHost.h"
#include "yardHost.h"
#include <math.h>
#include <string.h>
#include <map>
#include <mutex>
extern "C" { int game_hgPosing(); const double* game_hgPose(); const double* game_thumbShot(const double* P, int n, const double* box, double fov, double aspect); const uint8_t* game_thumbShadow(const double* P, const uint8_t* how, int n, const double* W, const double* kd, int w, int h); void game_xareset(); unsigned p_ids(int kind, int n); }
namespace {
enum { TEX = 1, TARGET = 5, VIEW = 6 }; enum { ONLY = 128, FINER = 2, OVER = 2, SHADOW_Q = 4, MOST_FRAMES = 900 }; /* (drawn that often with no picture come of it: none will) */ // (kern/pen.h Kind; src/thumbs.js SS; OVER: drawn so many times that size and averaged here. Not by samples of the chip's own: the tablet's driver, an Adreno 619's, dies reading such a target back)
const double FOV = 28, AMBIENT = 0.35, SUN[3] = { 2.4, 2.171187, 1.899115 }; // (0xfff4e6, linear, times 2.4)
struct Job { double id = 0; int w = 0, h = 0, tier = 0, frames = 0; Figure *f = nullptr, *under = nullptr; Stage* S = nullptr; uint32_t tex[2] = {}, target = 0, view = 0; double cam[16], V[16], P[16], eye[3], lens[2], m[16]; bool read = false; std::string shadow; } J;
std::map<double, std::string> done; std::mutex lock; Records t;
void give(double id, std::string s) { std::lock_guard<std::mutex> l(lock); done.clear(); /* (one is asked for at a time) */ done[id] = std::move(s); }
void times(const double* a, const double* b, double* o) { for (int c = 0; c < 4; c++) for (int r = 0; r < 4; r++) { double s = 0; for (int k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } }
void end() {
    for (Figure* g : { J.under, J.f }) if (g) { figHide(g, J.S); figEnd(g, nullptr); } if (J.view) { t.rec(SG_OP_VIEW_DESTROY, &J.view, 4); t.rec(SG_OP_TARGET_DESTROY, &J.target, 4); for (uint32_t& k : J.tex) t.rec(SG_OP_TEXTURE_DESTROY, &k, 4); t.send(); } J = Job();
}
// how it stands, where it is seen from, and its shadow
void stand(bool up) {
    int n = 0; const uint8_t* how = nullptr; const float* p = figShape(J.f, n, &how); std::vector<double> C(size_t(n) * 9); std::vector<uint8_t> H(how, how + n); double b[6] = { 1e30, 1e30, 1e30, -1e30, -1e30, -1e30 };
    for (int i = 0; i < n * 3; i++) { double* c = &C[size_t(i) * 3]; const float* q = p + i * 3; c[0] = q[0]; c[1] = up ? -q[2] : q[1]; c[2] = up ? q[1] : q[2]; for (int k = 0; k < 3; k++) { b[k] = std::min(b[k], c[k]); b[3 + k] = std::max(b[3 + k], c[k]); } }
    if (!n) { const double one[6] = { -1, 0, -1, 1, 1, 1 }; memcpy(b, one, sizeof b); } std::vector<float> solid; double y = 0; J.under = yardUnder(1, figBody(J.f), y, solid, nullptr); if (!J.under) y = -b[1]; for (int i = 0; i < n * 3; i++) C[size_t(i) * 3 + 1] += y; b[1] += y; b[4] += y; const double c = up ? 0 : 1, s = 1 - c, m[16] = { 1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, y, 0, 1 }; memcpy(J.m, m, sizeof m);
    std::vector<double> few; const int step = 3 * std::max(1, n * 3 / 12000); for (int i = 0; i < n * 9; i += step) few.insert(few.end(), &C[size_t(i)], &C[size_t(i)] + 3); game_xareset(); const double* k = game_thumbShot(few.data(), int(few.size() / 3), b, FOV, double(J.w) / J.h); memcpy(J.eye, k, 24); J.lens[0] = k[7]; J.lens[1] = k[8];
    const double qx = k[3], qy = k[4], qz = k[5], qw = k[6], R[9] = { 1 - 2 * (qy * qy + qz * qz), 2 * (qx * qy + qz * qw), 2 * (qx * qz - qy * qw), 2 * (qx * qy - qz * qw), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz + qx * qw), 2 * (qx * qz + qy * qw), 2 * (qy * qz - qx * qw), 1 - 2 * (qx * qx + qy * qy) };
    for (double* q : { J.cam, J.V, J.P }) memset(q, 0, 128); for (int a = 0; a < 3; a++) { for (int r = 0; r < 3; r++) { J.cam[a * 4 + r] = R[a * 3 + r]; J.V[r * 4 + a] = R[a * 3 + r]; } J.cam[12 + a] = J.eye[a]; J.V[12 + a] = -(R[a * 3] * J.eye[0] + R[a * 3 + 1] * J.eye[1] + R[a * 3 + 2] * J.eye[2]); } J.cam[15] = J.V[15] = 1;
    const double f = 1 / tan(FOV * M_PI / 360), N = J.lens[0], F = J.lens[1]; J.P[0] = f * J.h / J.w; J.P[5] = f; J.P[10] = -(F + N) / (F - N); J.P[11] = -1; J.P[14] = -2 * F * N / (F - N);
    double W[16]; times(J.P, J.V, W); const double kd[3] = { -0.45, 1, -0.3 }; const int w = (J.w + SHADOW_Q - 1) / SHADOW_Q, h = (J.h + SHADOW_Q - 1) / SHADOW_Q; game_xareset(); J.shadow.assign((const char*)game_thumbShadow(C.data(), H.data(), n, W, kd, w, h), size_t(w) * size_t(h));
    if (!solid.empty()) { const std::vector<double> D(solid.begin(), solid.end()); const std::vector<uint8_t> no(solid.size() / 9); game_xareset(); const uint8_t* q = game_thumbShadow(D.data(), no.data(), int(no.size()), W, kd, w, h); for (size_t i = 0; i < J.shadow.size(); i++) if (q[i]) J.shadow[i] = char(255); }
}
void begin(Stage* S, int tier) {
    const double* q = game_hgPose(); if (!q) return; J.id = q[0]; J.w = int(q[1]) * FINER; J.h = int(q[2]) * FINER; J.tier = tier; J.S = S; const bool up = q[3] != 0; std::string why; const std::vector<double> own(q + 6, q + 6 + int(q[5]) * 16);
    J.f = figPose(own.data(), int(q[5]), (const char*)(uintptr_t)q[4], why); if (!J.f) { give(J.id, "none"); J = Job(); return; } figReady(J.f); stand(up); figStands(J.f, J.m); figShow(J.f, S, tier, true, ONLY); if (J.under) figShow(J.under, S, tier, true, ONLY);
    J.tex[0] = p_ids(TEX, 1); J.tex[1] = p_ids(TEX, 1); J.target = p_ids(TARGET, 1); J.view = p_ids(VIEW, 1); const uint32_t W = uint32_t(J.w * OVER), H = uint32_t(J.h * OVER);
    for (int k = 0; k < 2; k++) { const SgTextureCreate c{ J.tex[k], W, H, 1, uint8_t(k ? SG_TEX_DEPTH24 : SG_TEX_RGBA8), SG_TEX_2D, 1, SG_TU_TARGET }; t.rec(SG_OP_TEXTURE_CREATE, &c, sizeof c); }
    const SgTargetCreate a{ J.target, J.tex[0], J.tex[1], 1, 0, 0 }; t.rec(SG_OP_TARGET_CREATE, &a, sizeof a); const SgViewCreate v{ J.view, 0, J.target, 0 }; t.rec(SG_OP_VIEW_CREATE, &v, sizeof v); const SgViewLayers l{ J.view, ONLY }; t.rec(SG_OP_VIEW_LAYERS, &l, sizeof l);
    SgCamera c{}; c.view = J.view; memcpy(c.worldFromCamera, J.cam, 128); memcpy(c.projection, J.P, 128); memcpy(c.nearFar, J.lens, 16); t.rec(SG_OP_CAMERA, &c, sizeof c); const SgClear z{ J.view, 1, { 0, 0, 0, 0 } }; t.rec(SG_OP_CLEAR, &z, sizeof z); t.send();
}
void frame(Stage* S, int tier, const Weather* W) {
    if (J.f && (J.tier != tier || J.S != S)) { give(J.id, "none"); end(); } if (J.f && ++J.frames > MOST_FRAMES) { give(J.id, "none"); end(); } if (!J.f) { begin(S, tier); if (!J.f) return; }
    if (J.read) return; if (J.under) figDraw(J.under, { J.eye, J.P, J.V, FOV, double(J.h), 1, 0, tier, true }, W); figDraw(J.f, { J.eye, J.P, J.V, FOV, double(J.h), 1, 0, tier, true }, W); SgStats s{}; sg_stats(&s); if (J.frames < 3 || s.compilesPending) return;
    const double l = sqrt(0.45 * 0.45 + 1 + 0.3 * 0.3); struct { uint32_t n; SgGlobal g[4]; } g{ 4, { { 0, { float(-0.45 / l), float(1 / l), float(-0.3 / l), 1 } }, { 1, { float(SUN[0]), float(SUN[1]), float(SUN[2]), 0 } }, { 2, { 0, 0, 0, 0 } }, { 3, { 0, float(AMBIENT), 0, 0 } } } }; t.rec(SG_OP_GLOBALS, &g, sizeof g, nullptr, 0, J.view);
    const SgViewRender r{ J.view, SG_VIEW_ONCE }; t.rec(SG_OP_VIEW_RENDER, &r, sizeof r); const SgReadback b{ J.view, J.target, 0, 0, uint32_t(J.w * OVER), uint32_t(J.h * OVER) }; t.rec(SG_OP_READBACK, &b, sizeof b); t.send(); J.read = true;
}
}
void picturesOpen() { figAfter = frame; }
bool picturesBusy() { return J.f || game_hgPosing(); }
void picturesEvent(uint32_t op, const uint8_t* p) {
    if (op != SG_EV_READBACK || !J.read) return; SgEvReadback h; memcpy(&h, p, sizeof h); if (h.format != SG_TEX_RGBA8 || h.requestId != J.view || int(h.width) != J.w * OVER || int(h.height) != J.h * OVER) return;
    std::string small(size_t(J.w) * size_t(J.h) * 4, 0); const uint8_t* big = p + sizeof h; const size_t row = size_t(J.w) * OVER * 4;
    for (int y = 0; y < J.h; y++) for (int x = 0; x < J.w; x++) for (int c = 0; c < 4; c++) { int v = 0; for (int j = 0; j < OVER; j++) for (int i = 0; i < OVER; i++) v += big[size_t(y * OVER + j) * row + size_t(x * OVER + i) * 4 + size_t(c)]; small[(size_t(y) * size_t(J.w) + size_t(x)) * 4 + size_t(c)] = char((v + OVER * OVER / 2) / (OVER * OVER)); }
    char b[60]; snprintf(b, sizeof b, "%d,%d,%d,%d;", J.w, J.h, (J.w + SHADOW_Q - 1) / SHADOW_Q, (J.h + SHADOW_Q - 1) / SHADOW_Q); give(J.id, b + small + J.shadow); end();
}
std::string picturesTake(double id) { std::lock_guard<std::mutex> l(lock); const auto k = done.find(id); if (k == done.end()) return ""; std::string s = std::move(k->second); done.erase(k); return s; }
