// A piece of the game in the frame, with no page in it: the weather, the air, the sky, the clouds and what falls from them (kern/weather.h, air.h, skies.h, clouds.h), as the website's module has them.
// The layers are set up by the same C++ as on the website (kern/stage.h, setup.h) and written in one call a frame (kern/show.h). Here is what a host does for that (stageHost.h), and the records
// handed to the core as they lie. The first number from the page: the hour. A finger off
// the page looks round.
#include "frame.h"
#include "skygfx.h"
#include "stageHost.h"
#include <algorithm>
#include <map>
#include <math.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <utility>
#include <vector>
struct Weather; struct Air; struct Field; struct Kit; struct Show;
struct Shown { double run, on, v[32], out[6]; }; // (kern/show.h: as far as a host writes it)
extern "C" {
Weather* game_wxNew(uint32_t seed); const char* game_wxNames(); int game_wxClouds(Weather*, Field*, uint32_t seed, double detail); void game_wxHour(Weather*, double t, double age); void game_wxLight(Weather*);
int game_wxFrame(Weather*, double dt, double t, double x, double y, double z, double vx, double vy, double vz);
Air* game_airNew(); double* game_airIn(Air*); const char* game_anames(); Field* game_cloudsNew(int cap); int game_cloudsCount(Field*);
void game_penFresh(int shared); double* game_penTape(void* kit);
signed char* game_stageFacts(Stage*); void game_stageView(Stage*, const int* layers, int n); float* game_stageReadRoom(int bytes); Weather* game_stageRead(Stage*, uint32_t id, const float*);
Kit* game_layerNew(Stage*, const Hold*, const double* of); int game_layerKind(int layer);
Show* game_showNew(); Shown* game_showPut(Show*, int kind, void* p, int home, double place, int id); void game_showFrame(Show*, int home, int all, const Shown* after);
// what the page answers on the website and nothing here asks: the baked streets (roadTiles.h); one step of baking the roads (net.h)
int m_edge(double, double, double) { return 0; }
double pageClock() { timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return double(t.tv_sec) * 1e3 + double(t.tv_nsec) * 1e-6; } // (geo.h: how long a piece of work has been at it)
}
int m_near(double, double) { __builtin_trap(); }

typedef std::map<std::string, std::pair<int, int>> Cells; // (a number's name -> where, how many)
static Cells cells(const char* s) {
    Cells m; int k = 0;
    while (*s && *s != '|') { const char* c = strchr(s, ':'); const int n = atoi(c + 1); m[std::string(s, c)] = { k, n }; k += n; s = c + 1; while (*s && *s != ' ' && *s != '|') s++; if (*s == ' ') s++; }
    return m;
}
enum { IN = 15, FILLED = IN + 6, ENV = IN + 8, GLASS, HEMI = IN + 11, ENVK, HDR, GAIN, THRESHOLD }; // (kern/stage.h Stage::In, Out: where the numbers a host reads are)
enum { NOW = 63, TAPE = 66, WORDS, COUNT }; // (kern/show.h Show, after its Common)
enum { D_AIR = 3, D_SLOTS, D_DROPS = 9 }; // (its Drawn)
static struct Sky {
    StageHost host; Weather* W; Air* A; Field* F; Stage* S; Show* show; Hold* walls = nullptr; Cells w, in; Records t; std::vector<Shown*> lines; Shown *air, *slots;
    double hour = -1, yaw = 0.6, pitch = 0.12, way = 0, at[3] = { 0, 700, 0 }; bool fresh = true; int finger = -1; float fx = 0, fy = 0;
    uint32_t records = 0, bytes = 0, frames = 0, read = 0, layers = 0;
    double* wx(const char* k) { return (double*)W + w.at(k).first; }
    void put(const char* k, const double* v) { auto c = in.at(k); memcpy(game_airIn(A) + c.first, v, size_t(c.second) * 8); }
    void put(const char* k, double v) { put(k, &v); }
    void give(double tape, double words, double count) { if (count > 0) { sg_tape((const uint8_t*)(uintptr_t)tape, uint32_t(words) * 4, uint32_t(count)); records += uint32_t(count); bytes += uint32_t(words) * 4; } }

    // a layer, of what it is of: made if this quality has it and its files are here
    Shown* layer(const char* name, std::initializer_list<double> of) {
        const int no = host.named(0, name); Hold* h = game_holdNew(S, no, -1); host.serve(); host.finish(); if (!h || game_stageReady(S, h) != 1) return nullptr;
        Shown* l = game_showPut(show, game_layerKind(no), game_layerNew(S, h, of.begin()), 0, double(lines.size() + 2), int(lines.size() + 2)); lines.push_back(l); layers++; return l;
    }
} S;

void gameMake(AAssetManager* files) {
    game_penFresh(0);
    const SgViewLayers see{ 1, 0xff & ~(64u | 128u) }; S.t.rec(SG_OP_VIEW_LAYERS, &see, sizeof see); S.t.send(); // (all but the sky's table: src/gfx/coreLoop.js)
    // a fair day (src/world.js WEATHER clear) with more clouds
    S.W = game_wxNew(7); S.w = cells(game_wxNames()); S.A = game_airNew(); S.in = cells(game_anames()); S.F = game_cloudsNew(1800);
    const std::pair<const char*, double> day[] = { { "cloudBase", 900 }, { "fogFloor", 0 }, { "wind", 3 }, { "turb", 0.15 }, { "murk", 0.000045 }, { "clouds", 0.6 }, { "clear", 1 }, { "windBase", 3 }, { "fogEnd", 60000 } }; for (auto& q : day) *S.wx(q.first) = q.second;
    game_wxHour(S.W, 15, 10); game_wxClouds(S.W, S.F, 11, 0.7);
    // the view: a flight at Low, on no map, nothing said of it but that it is dry; what its layers draw with is warmed (16 a frame: src/gfx/layers.js WARM_PACE)
    S.S = game_stageNew(); S.host.open(S.S, files); S.show = game_showNew(); const double view[IN] = { 1, 0, -2, 1, 1, 1, 1, 0, 0, 0, 0, 0.5, 4, 16, 4 }; memcpy(game_stageIn(S.S), view, sizeof view); for (const char* f : { "rain", "snow" }) game_stageFacts(S.S)[S.host.named(1, f)] = 0;
    static const char* const L[] = { "world.sky", "world.clouds.mesh", "world.deck", "world.space.sheet", "world.rain", "world.snow" }; int no[6]; for (int k = 0; k < 6; k++) no[k] = S.host.named(0, L[k]); game_stageView(S.S, no, 6); S.host.serve();
    const double* o = game_stageIn(S.S); const std::pair<const char*, double> looks[] = { { "exposure", 1 }, { "hdrOn", o[HDR] }, { "hdrGain", o[GAIN] }, { "hdrThr", o[THRESHOLD] }, { "lookOn", o[ENV - 1] }, { "lookEnv", o[ENV] }, { "lookGlass", o[GLASS] }, { "lookK", 1.8 }, { "lookSheen", 0.05 }, { "shadeOn", o[FILLED - 1] }, { "shadeFill", o[FILLED] }, { "toneHemi", o[HEMI] }, { "toneEnv", o[ENVK] } }; for (auto& q : looks) S.put(q.first, q.second);
    S.air = game_showPut(S.show, D_AIR, S.A, 0, -1, 0); S.slots = game_showPut(S.show, D_SLOTS, S.A, 0, 0, 1);
    const double A = double(uintptr_t(S.A)), W = double(uintptr_t(S.W)); S.layer(L[0], { A, W }); S.layer(L[1], { A, double(uintptr_t(S.F)) }); S.layer(L[2], { A, W }); S.layer(L[3], { A, W }); S.layer(L[4], { A, 3 }); S.layer(L[5], { A, 4 });
    S.walls = game_holdNew(S.S, S.host.named(0, "world.towns.city"), -1); S.host.serve(); // (nothing of it is drawn here: that the walls come is seen)
}
// the sky's table read back: its horizon and its zenith, for the light and the haze
void gameEvent(uint32_t op, const uint8_t* p, uint32_t) {
    if (op != SG_EV_READBACK) return; SgEvReadback h; memcpy(&h, p, sizeof h); if (h.format != SG_TEX_RGBA32F) return; const int n = int(h.width * h.height * 16); float* to = game_stageReadRoom(n); memcpy(to, p + sizeof h, size_t(n)); S.read++; if (Weather* w = game_stageRead(S.S, h.requestId, to)) game_wxLight(w);
}
void gameFrame(const Frame& f) {
    S.host.frame();
    for (int i = 0; i < f.nTouches; i++) {
        const Touch& q = f.touches[i]; if (q.what == 0 && S.finger < 0) { S.finger = q.id; S.fx = q.x; S.fy = q.y; }
        else if (q.what == 1 && q.id == S.finger) { S.yaw += (q.x - S.fx) * 0.002; S.pitch = std::min(1.4, std::max(-0.6, S.pitch + (q.y - S.fy) * 0.002)); S.fx = q.x; S.fy = q.y; } else if (q.what == 3 || (q.what == 2 && q.id == S.finger)) S.finger = -1;
    }
    const double hour = f.in[0] > 0 && f.in[0] < 24 ? f.in[0] : 15; if (hour != S.hour) { S.hour = hour; game_wxHour(S.W, hour, 10); game_wxLight(S.W); }
    // the camera: along at 80 m/s, from the start again every 8 s (the test looks for the same clouds however long it took to get there), looking where the finger turned it. R: its right, up and back
    const double cy = cos(S.yaw), sy = sin(S.yaw), cp = cos(S.pitch), sp = sin(S.pitch), R[9] = { cy, 0, -sy, sy * sp, cp, cy * sp, sy * cp, -sp, cy * cp }, v[3] = { -sy * 80, 0, -cy * 80 }; S.way = fmod(S.way + f.dt, 8); S.at[0] = v[0] * S.way; S.at[2] = v[2] * S.way;
    SgCamera c{}; c.view = 1; double V[16] = {}; for (int a = 0; a < 3; a++) for (int k = 0; k < 3; k++) { c.worldFromCamera[a * 4 + k] = R[a * 3 + k]; V[k * 4 + a] = R[a * 3 + k]; V[12 + a] -= R[a * 3 + k] * S.at[k]; } memcpy(c.worldFromCamera + 12, S.at, 24); c.worldFromCamera[15] = V[15] = 1;
    const double near = 1, far = 120000, h = 1 / tan(30 * M_PI / 180); c.projection[0] = h * f.h / f.w; c.projection[5] = h; c.projection[10] = -(far + near) / (far - near); c.projection[11] = -1; c.projection[14] = -2 * far * near / (far - near); c.nearFar[0] = near; c.nearFar[1] = far;
    game_wxFrame(S.W, f.dt, f.t, S.at[0], S.at[1], S.at[2], v[0], v[1], v[2]);
    if (f.draw) { // (as src/gfx/coreLoop.js: what only feeds the drawing is left out of a frame the core won't draw)
        S.frames++; const double* fog = S.wx("fogNow"); SgClear cl{ 1, 1, { 0, 0, 0, 1 } }; for (int k = 0; k < 3; k++) cl.rgba[k] = float(fog[k] <= 0.0031308 ? 12.92 * fog[k] : 1.055 * pow(fog[k], 1 / 2.4) - 0.055);
        S.t.rec(SG_OP_CAMERA, &c, sizeof c); S.t.rec(SG_OP_CLEAR, &cl, sizeof cl); S.t.send();
        S.put("eye", S.at); S.put("P", c.projection); S.put("V", V); double* C = (double*)S.show; C[0] = 1; memcpy(C + 1, S.at, 24); C[62] = double(uintptr_t(S.A)); C[NOW]++; /* (kern/show.h Common: there is a camera, where; the frame's air) */
        S.air->v[0] = double(uintptr_t(S.W)); S.slots->v[0] = S.fresh; S.fresh = false; for (Shown* l : { S.air, S.slots }) { l->run = C[NOW]; l->on = 1; } for (Shown* l : S.lines) { l->run = C[NOW]; l->on = 1; }
        game_showFrame(S.show, 0, 1, nullptr); S.give(C[TAPE], C[WORDS], C[COUNT]);
    }
    f.out[0] = f.t; f.out[1] = S.hour; f.out[2] = S.at[2];
}
std::string gameSays() {
    char b[500]; const double* h = S.wx("horizon"); snprintf(b, sizeof b, "{\"hour\":%.2f,\"yaw\":%.3f,\"puffs\":%d,\"frames\":%u,\"records\":%u,\"bytes\":%u,\"read\":%u,\"layers\":%u,\"materials\":%u,\"pictures\":%u,\"walls\":[%u,%u,%d],\"lost\":%u,\"horizon\":[%.3f,%.3f,%.3f]}", S.hour, S.yaw, game_cloudsCount(S.F), S.frames, S.records, S.bytes, S.read, S.layers, S.host.materials, S.host.pictures, S.host.walls, S.host.plain, S.walls ? game_stageReady(S.S, S.walls) : -2, S.host.lost, h[0], h[1], h[2]); return b;
}
