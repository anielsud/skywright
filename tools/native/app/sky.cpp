// A piece of the game in the frame, with no page in it: the weather, the air, the sky and the clouds (kern/weather.h, air.h, skies.h, clouds.h), as the website's module has them. Each
// frame they are moved on in C++, write their records (kern/pen.h), and those go to the core as they lie. What src/weatherK.js, airK.js, skyK.js and the layers sky.js and clouds.js do
// on the page is here, for this much. The first number from the page: the hour. A finger off the page looks round.
#include "frame.h"
#include "skygfx.h"
#include "names.h"
#include <algorithm>
#include <map>
#include <math.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <utility>
#include <vector>
struct Weather; struct Air; struct Table; struct Layer; struct Field;
extern "C" {
Weather* game_wxNew(uint32_t seed); const char* game_wxNames(); int game_wxClouds(Weather*, Field*, uint32_t seed, double detail); void game_wxHour(Weather*, double t, double age); void game_wxLight(Weather*);
int game_wxFrame(Weather*, double dt, double t, double x, double y, double z, double vx, double vy, double vz);
Air* game_airNew(); double* game_airIn(Air*); const char* game_anames(); double* game_answer();
Table* game_tableNew(); int game_tableFrame(Table*, Air*, const Weather*); uint32_t game_tableTarget(Table*, int k); int game_tableRows(Table*, Air*, const float* hz, double sa);
Field* game_cloudsNew(int cap); int game_cloudsCount(Field*); Layer* game_domeNew(Air*, Table*); Layer* game_cumulusNew(Air*, Field*, uint32_t atlas);
void game_penFresh(int shared); void game_penIs(void* kit, int order, int bits, int casts); void game_penMat(void* kit, int m, uint32_t id); double* game_penTape(void* kit);
double* game_showNew(); double* game_showPut(void* show, int kind, void* p, int home, double place, int id); void game_showFrame(void* show, int home, int all, const void* after);
void paint_reset(); void paint_puffs(int z, const double* blobs, uint8_t* out);
// what the page answers on the website and nothing here asks: the baked streets (roadTiles.h); one step of baking the roads (net.h)
int m_edge(double, double, double) { return 0; }
double pageClock() { timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1e3 + t.tv_nsec * 1e-6; } // (ms: the page's performance.now)
}
int m_near(double, double) { __builtin_trap(); }

typedef std::map<std::string, std::pair<int, int>> Cells; // (a number's name -> where, how many)
static Cells cells(const char* s) {
    Cells m; int k = 0;
    while (*s && *s != '|') { const char* c = strchr(s, ':'); const int n = atoi(c + 1); m[std::string(s, c)] = { k, n }; k += n; s = c + 1; while (*s && *s != ' ' && *s != '|') s++; if (*s == ' ') s++; }
    return m;
}
struct Records { // (what the page itself writes: gfx/core/skygfx.h)
    std::vector<uint32_t> w; uint32_t n = 0;
    void rec(uint32_t op, const void* a, size_t na, const void* b = nullptr, size_t nb = 0, uint32_t flags = 0) {
        const size_t z = (na + nb + 3) / 4, at = w.size(); w.resize(at + 2 + z); w[at] = op | flags << 16; w[at + 1] = uint32_t(z * 4); memcpy(&w[at + 2], a, na); if (nb) memcpy((uint8_t*)&w[at + 2] + na, b, nb); n++;
    }
    void send() { if (n) sg_tape((const uint8_t*)w.data(), uint32_t(w.size() * 4), n); w.clear(); n = 0; }
};
static const int WIDE = 192, ROWS = 192; // (src/sky.js SKY_LUT)
static uint32_t rowOf(double el) { return uint32_t(std::min<long>(ROWS - 1, ROWS / 2 + lround(sqrt(sin(el)) * ROWS / 2 - 0.5))); } // (sky.js rowFor)
static struct Sky {
    Weather* W; Air* A; Table* T; Field* F; Layer *dome, *clouds; Cells w, in; Records t;
    double hour = -1, yaw = 0.6, pitch = 0.12, at[3] = { 0, 700, 0 }, sa = 0; bool fresh = true; int finger = -1; float fx = 0, fy = 0;
    enum { AIR = 3, SLOTS = 4, DOME = 5, CUMULUS = 6, FRAME = 63 }; double *show, *line[4]; /* (kern/show.h: Drawn; Show, its frame's number after Common; Shown) */
    uint32_t records = 0, bytes = 0, frames = 0, read = 0, asked = 0; std::vector<float> rows;
    double* wx(const char* k) { return (double*)W + w.at(k).first; }
    void put(const char* k, const double* v) { auto c = in.at(k); memcpy(game_airIn(A) + c.first, v, size_t(c.second) * 8); }
    void put(const char* k, double v) { put(k, &v); }
    void give(const double* q) { if (q[2] > 0) { sg_tape((const uint8_t*)(uintptr_t)q[0], uint32_t(q[1]) * 4, uint32_t(q[2])); records += uint32_t(q[2]); bytes += uint32_t(q[1]) * 4; } } // (q: a tape: where, words, records)
    void take(void* kit) { give(game_penTape(kit)); }
} S;

void gameMake(AAssetManager* files) {
    // the materials it draws with, their parameters by the numbers the C++ has (names.h, made from src/gfx/matNames.js)
    uint32_t k = 0;
    for (auto& m : MATERIALS) {
        const uint32_t id = ++k; AAsset* a = AAssetManager_open(files, (std::string("materials/") + m.name + ".filamat").c_str(), AASSET_MODE_BUFFER); const uint32_t n = uint32_t(AAsset_getLength(a));
        S.t.rec(SG_OP_MATERIAL_CREATE, &id, 4, AAsset_getBuffer(a), n, (4 - (n & 3)) & 3); AAsset_close(a);
        for (auto& p : m.params) if (p.name) { const SgParamBind b{ id, uint32_t(p.number), uint32_t(strlen(p.name)) }; S.t.rec(SG_OP_MATERIAL_PARAM, &b, sizeof b, p.name, b.nameLength); }
    }
    const SgViewLayers see{ 1, 0xff & ~(64u | 128u) }; S.t.rec(SG_OP_VIEW_LAYERS, &see, sizeof see); // (all but the sky's table: src/gfx/coreLoop.js)
    // the clouds' picture (src/clouds.js puffPixels: the same numbers at random)
    uint32_t a = 5; auto rnd = [&] { a += 0x6d2b79f5u; uint32_t t = (a ^ a >> 15) * (1 | a); t = (t + (t ^ t >> 7) * (61 | t)) ^ t; return double(t ^ t >> 14) / 4294967296.0; };
    double blobs[84], *b = blobs; for (int v = 0; v < 4; v++) { *b++ = 0; *b++ = -0.05; *b++ = 0.36; for (int i = 0; i < 6; i++) { const double q = rnd() * M_PI * 2, d = 0.1 + rnd() * 0.17; *b++ = cos(q) * d; *b++ = sin(q) * d * 0.8 + 0.03; *b++ = 0.14 + rnd() * 0.12; } }
    std::vector<uint8_t> px(256 * 256 * 4); paint_reset(); paint_puffs(128, blobs, px.data());
    const uint32_t ATLAS = 1000000, tc[5] = { ATLAS, 256, 256, 1, SG_TEX_RGBA8 | 9u << 16 }, td[9] = { ATLAS, 0, 0, 0, 0, 256, 256, 1, uint32_t(px.size()) }; // (an id far from the game's, which count up from 1; the records as kern/pen.h writes them)
    S.t.rec(SG_OP_TEXTURE_CREATE, tc, sizeof tc); S.t.rec(SG_OP_TEXTURE_DATA, td, sizeof td, px.data(), px.size()); S.t.rec(SG_OP_TEXTURE_MIPMAPS, &ATLAS, 4); S.t.send();
    // a fair day (src/world.js WEATHER clear) with more clouds
    S.W = game_wxNew(7); S.w = cells(game_wxNames()); S.A = game_airNew(); S.in = cells(game_anames()); S.T = game_tableNew(); S.F = game_cloudsNew(1800);
    const std::pair<const char*, double> day[] = { { "cloudBase", 900 }, { "fogFloor", 0 }, { "wind", 3 }, { "turb", 0.15 }, { "murk", 0.000045 }, { "clouds", 0.6 }, { "clear", 1 }, { "windBase", 3 }, { "fogEnd", 60000 } }; for (auto& q : day) *S.wx(q.first) = q.second;
    const std::pair<const char*, double> looks[] = { { "exposure", 1 }, { "hdrThr", 4 }, { "lookK", 1.8 }, { "lookSheen", 0.05 }, { "toneHemi", 1 }, { "toneEnv", 1 } }; for (auto& q : looks) S.put(q.first, q.second); // (src/gfx/quality.js, Low)
    game_wxHour(S.W, 15, 10); game_wxClouds(S.W, S.F, 11, 0.7);
    game_penFresh(0); S.dome = game_domeNew(S.A, S.T); S.clouds = game_cumulusNew(S.A, S.F, ATLAS); game_penIs(S.T, 8, 1, 0); game_penIs(S.dome, 47, 1, 0); game_penIs(S.clouds, 40, 1, 0); // (order, bits: src/gfx/layers.js)
    k = 0; for (auto& m : MATERIALS) { k++; for (void* kit : { (void*)S.T, (void*)S.dome, (void*)S.clouds }) game_penMat(kit, m.number, k); }
    S.show = game_showNew(); void* const what[4] = { S.A, S.A, S.dome, S.clouds }; for (int i = 0; i < 4; i++) S.line[i] = game_showPut(S.show, Sky::AIR + i, what[i], 0, i, i + 1); // (what a frame draws, in this order)
}
// the sky's table read back (skyK.js SkyTable.frame): its horizon and its zenith, for the light and the haze
void gameEvent(uint32_t op, const uint8_t* p, uint32_t) {
    if (op != SG_EV_READBACK) return; SgEvReadback h; memcpy(&h, p, sizeof h); if (h.format != SG_TEX_RGBA32F || h.width != WIDE || h.requestId >> 1 != S.asked) return; // (an older light's)
    const float* d = (const float*)(p + sizeof h); S.read++; S.rows.resize(WIDE * 8); memcpy(&S.rows[(h.requestId & 1) * WIDE * 4], d, WIDE * 16); if (S.read % 2) return;
    if (game_tableRows(S.T, S.A, S.rows.data(), S.sa)) { const double* o = game_answer(); memcpy(S.wx("horizon"), o, 24); memcpy(S.wx("zenith"), o + 3, 24); game_wxLight(S.W); }
}
void gameFrame(const Frame& f) {
    for (int i = 0; i < f.nTouches; i++) {
        const Touch& q = f.touches[i]; if (q.what == 0 && S.finger < 0) { S.finger = q.id; S.fx = q.x; S.fy = q.y; }
        else if ((q.what == 1 || q.what == 2) && q.id == S.finger) { /* (it may lift further on than it was last seen) */ S.yaw += (q.x - S.fx) * 0.002; S.pitch = std::min(1.4, std::max(-0.6, S.pitch + (q.y - S.fy) * 0.002)); S.fx = q.x; S.fy = q.y; }
        if (q.what == 3 || (q.what == 2 && q.id == S.finger)) S.finger = -1;
    }
    const double hour = f.in[0] > 0 && f.in[0] < 24 ? f.in[0] : 15; if (hour != S.hour) { S.hour = hour; game_wxHour(S.W, hour, 10); game_wxLight(S.W); }
    // the camera: along at 80 m/s, looking where the finger turned it. R: its right, up and back
    const double cy = cos(S.yaw), sy = sin(S.yaw), cp = cos(S.pitch), sp = sin(S.pitch), R[9] = { cy, 0, -sy, sy * sp, cp, cy * sp, sy * cp, -sp, cy * cp }, v[3] = { -sy * 80, 0, -cy * 80 }; S.at[0] += v[0] * f.dt; S.at[2] += v[2] * f.dt;
    SgCamera c{}; c.view = 1; double V[16] = {}; for (int a = 0; a < 3; a++) for (int k = 0; k < 3; k++) { c.worldFromCamera[a * 4 + k] = R[a * 3 + k]; V[k * 4 + a] = R[a * 3 + k]; V[12 + a] -= R[a * 3 + k] * S.at[k]; } memcpy(c.worldFromCamera + 12, S.at, 24); c.worldFromCamera[15] = V[15] = 1;
    const double near = 1, far = 120000, h = 1 / tan(30 * M_PI / 180); c.projection[0] = h * f.h / f.w; c.projection[5] = h; c.projection[10] = -(far + near) / (far - near); c.projection[11] = -1; c.projection[14] = -2 * far * near / (far - near); c.nearFar[0] = near; c.nearFar[1] = far;
    game_wxFrame(S.W, f.dt, f.t, S.at[0], S.at[1], S.at[2], v[0], v[1], v[2]);
    if (f.draw) { // (as src/gfx/coreLoop.js: what only feeds the drawing is left out of a frame the core won't draw)
        S.frames++; const double* fog = S.wx("fogNow"); SgClear cl{ 1, 1, { 0, 0, 0, 1 } }; for (int k = 0; k < 3; k++) cl.rgba[k] = float(fog[k] <= 0.0031308 ? 12.92 * fog[k] : 1.055 * pow(fog[k], 1 / 2.4) - 0.055);
        S.t.rec(SG_OP_CAMERA, &c, sizeof c); S.t.rec(SG_OP_CLEAR, &cl, sizeof cl); S.t.send();
        const int did = game_tableFrame(S.T, S.A, S.W); S.take(S.T);
        if (did & 1) { const double* sun = S.wx("sunDir"); S.asked++; S.read = 0; S.sa = atan2(sun[2], sun[0]); for (uint32_t z = 0; z < 2; z++) { const SgReadback r{ S.asked << 1 | z, game_tableTarget(S.T, 0), 0, rowOf(z ? 1.3 : 0.035), uint32_t(WIDE), 1 }; S.t.rec(SG_OP_READBACK, &r, sizeof r); } S.t.send(); }
        S.put("eye", S.at); S.put("P", c.projection); S.put("V", V); // (then all of it in one call: src/showK.js frame)
        double* c0 = S.show; c0[0] = 2; memcpy(c0 + 1, S.at, 24); c0[4] = 1; c0[5] = 2 / h / f.h; memcpy(c0 + 6, c.projection, 128); memcpy(c0 + 22, V, 128); for (int a = 0; a < 4; a++) for (int b = 0; b < 4; b++) { double q = 0; for (int e = 0; e < 4; e++) q += c.projection[e * 4 + b] * V[a * 4 + e]; c0[38 + a * 4 + b] = q; }
        c0[61] = 1; c0[62] = double(uintptr_t(S.A)); c0[Sky::FRAME]++; for (double* l : S.line) { l[0] = c0[Sky::FRAME]; l[1] = 1; } S.line[0][2] = double(uintptr_t(S.W)); S.line[1][2] = S.fresh; S.fresh = false; game_showFrame(S.show, 0, 1, nullptr); S.give(c0 + Sky::FRAME + 3);
    }
    f.out[0] = f.t; f.out[1] = S.hour; f.out[2] = S.at[2];
}
std::string gameSays() {
    char b[300]; const double* h = S.wx("horizon"); snprintf(b, sizeof b, "{\"hour\":%.2f,\"yaw\":%.3f,\"puffs\":%d,\"frames\":%u,\"records\":%u,\"bytes\":%u,\"read\":%u,\"horizon\":[%.3f,%.3f,%.3f]}", S.hour, S.yaw, game_cloudsCount(S.F), S.frames, S.records, S.bytes, S.read, h[0], h[1], h[2]); return b;
}
