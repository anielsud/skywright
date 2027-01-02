// The game in the app: a run (run.cpp) and what is drawn of it, with no page in the frame. The layers are set up by the same C++ as on the website (kern/stage.h, setup.h) and written in one
// call a frame (kern/show.h); here is what a host does for that (src/gfx/layers.js, coreLoop.js, soilK.js there): the camera and the clear handed over, the ground's pictures sent, a World's
// layers put up as it comes and taken down before it goes.
//   on a flight     the World's sky, clouds, rain and snow, its ground out to the haze, its water, trees and grass, a small place's houses, a city's streets, buildings, signs, bridges and statue, the railways and cables, the airport, the parks, the marina and the launch pad; the vehicle with all that is its (figure.cpp), its shadow, beams and head-up display, its smoke and flashes
//   in the hangar   the building, what stands in it, its floor (hall.cpp) and the vehicle on the bench (yardHost.cpp)
//   else            (nothing on the bench: the test page) a sky of its own to look at: a finger off the page looks round, the page's first number is the hour
//                   and round it the traffic, the birds, the boats, the plane in the circuit, the helicopter and a city's people (living.h)
#include <sys/system_properties.h>
#include "sg_native.h"
#include "frame.h"
#include "run.h"
#ifdef SKY_REC
#include "rec.h"
#endif
#include "yardHost.h"
#include "pictures.h"
#include "hall.h"
#include "figure.h"
#include "carPicture.h"
#include "placeHost.h"
#include "skygfx.h"
#include "../../../kern/farWater.h"
#include "stageHost.h"
#include <algorithm>
#include <atomic>
#include <functional>
#include <android/log.h>
#include <map>
#include <math.h>
#include <stdlib.h>
#include <string.h>
#include <utility>
#include <vector>
struct Air; struct Field; struct Soil; struct CloseUp; struct Shading { double at[3]; int has, busy; }; // (kern/outing.h)
struct Shown { double run, on, v[32], out[6]; }; // (kern/show.h: as far as a host writes it)
struct Lens { double world[16], P[16]; }; struct Lent { double alb, nor, W, shade, SR, cover, nCover, H, N, half, step, city, bed, field, seed; }; // (show.h, outing.h)
extern "C" {
Weather* game_wxNew(uint32_t seed); const char* game_wxNames(); int game_wxClouds(Weather*, Field*, uint32_t seed, double detail); void game_wxHour(Weather*, double t, double age); void game_wxLight(Weather*); double game_wxSun(const Weather*);
void game_penBegin(void*); int game_wxFrame(Weather*, double dt, double t, double x, double y, double z, double vx, double vy, double vz);
Air* game_airNew(); double* game_airIn(Air*); const char* game_anames(); Field* game_cloudsNew(int cap); int game_cloudsCount(Field*);
void game_penFresh(int shared); unsigned p_ids(int kind, int n); void game_worldIn(OnePlace*);
void game_hmLeave(void* homes, int gone); signed char* game_stageFacts(Stage*); void game_stageView(Stage*, const int* layers, int n); void game_stageNow(Stage*); float* game_stageReadRoom(int bytes); Weather* game_stageRead(Stage*, uint32_t id, const float*);
Kit* game_layerNew(Stage*, const Hold*, const double* of); int game_layerKind(int layer); void game_layerEnd(Stage*, int layer, Kit*); void game_holdLet(Stage*, Hold*);
Show* game_showNew(); Shown* game_showPut(Show*, int kind, void* p, OnePlace* home, double place, int id); void game_showOut(Show*, Shown*); void game_showFrame(Show*, const Shown* after); const Lens* game_showLens(Show*, const double* at, const double* q, double fov, double aspect, double near, double far, double tall);
Soil* game_soilNew(); void game_soilEnd(Soil*); void game_soilTell(Soil*, const double* told, OnePlace* home, const void* wreck, const CloseUp*, const void* air, const uint32_t* pic);
CloseUp* game_cuNew(int P, int D, double DS); const double* game_cuSize(int tier); void game_cuStep(CloseUp*, double x, double y, double z);
const double* game_arOf(); const int* game_arLeft(); int game_arTile(Kit*, double x, double z); int game_arFar(Kit*, double x, double z, double now); double game_arGrow(double x, double y, double z, double canopy, double ms); void game_arTowns(double x, double z, double ms); void game_arOver();
const double* game_vgGreens(void* grown, int most); const double* game_vgParts(void* grown); void* game_vgFar(void* grown); void game_cnFree(void* canopy); const double* game_gnTier(int q); void game_foPic(Kit*, int k, uint32_t tex); void game_foShade(Kit*, double x, double z, double span, double on);
const uintptr_t* game_btAir(); const double* game_stBikes(); const double* game_btPark(int k); void* game_btParks(int water); const void* game_btPad(); const void* game_btSlab(); const void* game_btMarina(); const double* game_btQuay(); const void* game_btDecks();
const double* game_hgAt(Yard*, int o); int game_hgAsk(Yard*, int what, double* d); double game_hgWhen(Yard*); const double* game_hgHour(double h); int game_roomsNew(const uint8_t*, unsigned n); uint32_t game_roomPaint(Kit*, int w, int h); int game_propsNew(const uint8_t*, unsigned n); const uint32_t* game_propsPics(const Kit*); void game_xareset();
const double* game_cvOf(int layer); int game_cvSigns(); int game_cvLedged(); double game_cvAwnings(); const void* game_cvCut(); const void* game_cvWreck(); const double* game_cvSay(); int game_rwFrame(void* q, int here); Kit* game_cvLeave(int which); // (kern/cityShown.h)
int game_shDrawn(Kit*, int tris); int game_shJoints(Kit*, int what); // (kern/sheets.h)
const Lent* game_ogLand(); void game_ogLent(); void game_ogFacts(signed char*); int game_ogShade(Shading*, double ms); double* game_shadeSeen(void*);
}
typedef std::map<std::string, std::pair<int, int>> Cells; // (a number's name -> where, how many)
static Cells cells(const char* s) {
    Cells m; int k = 0;
    while (*s && *s != '|') { const char* c = strchr(s, ':'); const int n = atoi(c + 1); m[std::string(s, c)] = { k, n }; k += n; s = c + 1; while (*s && *s != ' ' && *s != '|') s++; if (*s == ' ') s++; }
    return m;
}
enum { IN = 15, SHADOWED = IN, POSTED = IN + 2, SCREEN_ = IN + 4, FILLED = IN + 6, ENV = IN + 8, GLASS, HEMI = IN + 11, ENVK, HDR, GAIN, THRESHOLD, BUSY = IN + 20, FILM }; // (kern/stage.h Stage::In, Out: where the numbers a host reads are)
enum { NOW = 63, TAPE = 66, WORDS, COUNT }; // (kern/show.h Show, after its Common)
enum { D_AIR = 3, D_SLOTS = 4 }; // (its Drawn)
enum { TEX = 1 }; enum { LINEAR = 1 | 8, MIPS = 5 | 8, REPEAT = 1 << 4 | 1 << 6 }; // (kern/pen.h: a texture's kind; samplers)
enum { ALB, NOR, SHADE, FAR_, COVER, NEAR_, PAVES, PICS = PAVES + 4 }; // (kern/scene.h Soil::pic)
enum { AR_GROWN, AR_OUTER, AR_TILE, AR_REACH, AR_WATER, AR_STREAMS, AR_FALLS, AR_LAKES, AR_RIVER, AR_HOMES, AR_VIEW }; // (kern/around.h arOf)
enum { LEAF, STONE, STONE_N, SUN_SHADE }; // (kern/grove.h, src/groveK.js PIC)
enum { U_BLOOM = 4, U_THRESHOLD, U_WARMTH, U_SATURATION, U_NEAR, U_FAR, U_CONTRAST }; // (kern/picture.h Out)
static double num(const void* p) { return double(uintptr_t(p)); }

#include "living.h"
#include "closeHost.h"
static void gone(Figure* f);
static struct Game {
    StageHost host; AAssetManager* files = nullptr; Air* A = nullptr; Stage* S = nullptr; Show* show = nullptr; Cells w, in; Records t; Shown *air = nullptr, *slots = nullptr; bool fresh = true;
    struct Layer { std::string name; int no; Hold* hold; Kit* kit; Shown* line; OnePlace* home; bool windy = false, low = false; }; std::vector<Layer> L; Weather* W = nullptr; double mine[4] = {}; int ids = 1, tier = 0; // (L: what is up; W: the weather it is under)
    // the sky with no flight in it
    Weather* own = nullptr; Field* puffs = nullptr; double hour = -1, yaw = 0.6, pitch = 0.12, way = 0; int finger = -1; float fx = 0, fy = 0;
    // a World's
    OnePlace* home = nullptr; Soil* soil = nullptr; CloseUp* near = nullptr; Shading shading{}; uint32_t pic[PICS][2] = {}, paves[4] = {}, side = 0; double city = 0, seed = 0, lens[2] = { 0.5, 60000 }, eye[7] = {}, fov = 60; bool seen = false, held = false; uint32_t flight = 0; /* (whose smoke is drawn) */
    const void* grown = nullptr; double around[14] = {}, grass = 0; uint32_t leaf[3] = {}; void* canopy = nullptr; bool high = false; // (what grows; what lies round the core: arOf)
    CloseHost close_; uint32_t caps[2] = {}; // (the sharp photograph near by; what the device can: SgEvCaps)
    uint32_t records = 0, bytes = 0, frames = 0, read = 0, worlds = 0, lost = 0; std::string why;

    double* wx(const char* k) { return (double*)W + w.at(k).first; }
    void put(const char* k, const double* v) { auto c = in.at(k); memcpy(game_airIn(A) + c.first, v, size_t(c.second) * 8); }
    void put(const char* k, double v) { put(k, &v); }
    void give(const double* q) { if (q[2] > 0) { sg_tape((const uint8_t*)(uintptr_t)q[0], uint32_t(q[1]) * 4, uint32_t(q[2])); records += uint32_t(q[2]); bytes += uint32_t(q[1]) * 4; } }

    // ---- layers
    // what the picture is to be of, and at which quality: what its layers draw with is warmed (16 a frame: src/gfx/layers.js WARM_PACE)
    void view(std::vector<const char*> names, int quality, const std::string& place, const Figure* fig = nullptr, int what = 1) {
        int map = place.empty() ? -2 : host.named(2, place.c_str()); double* v = game_stageIn(S); const double q[IN] = { double(what), double(quality), double(map), W ? game_wxSun(W) : 1, 1, 1, mine[0], 0, 0, 0, 0, 0.5, 4, 16, 4 }; memcpy(v, q, sizeof q); tier = quality;
        signed char* f = game_stageFacts(S); for (int k = 0; game_stageName(1, k); k++) f[k] = 2; if (home) { game_worldIn(home); game_ogFacts(f); game_worldIn(nullptr); if (fig) { figFacts(fig, S, quality, f); const double* s = wx("lights"); f[host.named(1, "navnight")] = *s != 0; f[host.named(1, "beams")] = f[host.named(1, "spot")] = figNav(fig) != nullptr; } } else for (const char* k : { "rain", "snow" }) f[host.named(1, k)] = 0; if (home) { game_worldIn(home); f[host.named(1, "signs")] = game_cvSigns() != 0; game_worldIn(nullptr); }
        std::vector<int> no; for (const char* k : names) no.push_back(host.named(0, k)); game_stageView(S, no.data(), int(no.size())); host.serve(); looks();
    }
    void looks() { const double* o = game_stageIn(S); const std::pair<const char*, double> L_[] = { { "exposure", 1 }, { "hdrOn", o[HDR] }, { "hdrGain", o[GAIN] }, { "hdrThr", o[THRESHOLD] }, { "lookOn", o[ENV - 1] }, { "lookEnv", o[ENV] }, { "lookGlass", o[GLASS] }, { "lookK", 1.8 }, { "lookSheen", 0.05 }, { "shadeOn", o[FILLED - 1] }, { "shadeFill", o[FILLED] }, { "toneHemi", o[HEMI] }, { "toneEnv", o[ENVK] }, { "film", o[FILM] } }; for (auto& q : L_) put(q.first, q.second); }
    // a layer, of what it is of: made if this quality has it and its files are here. at: the place what it draws is kept in (null: the session's). after: where among the rest
    struct Due { std::string name; int no; Hold* hold; double of[24] = {}; /* (as many as the longest has, kern/setup.h Greens: tools/test/grovek.js counts) */ OnePlace* at; double after; bool windy, low, city = false; }; std::vector<Due> due; // (those whose files are still being made, the walls' pictures for the most part: they come when those have; city: made of what the World says as it comes, cityUp)
    bool layer(const char* name, std::initializer_list<double> of, OnePlace* at = nullptr, const char* more = nullptr, std::function<const double*()> late = nullptr, bool windy = false, bool low = false) { // (more: a picture it takes besides; late: what it is of, asked for when all it takes is here)
        const int no = host.named(0, name); Hold* h = game_holdNew(S, no, more ? host.named(3, more) : -1); host.serve(); if (!h) return false; host.finish(); Due d{ name, no, h, {}, at, double(L.size() + due.size() + 2), windy, low }; std::copy(of.begin(), of.end(), d.of);
        const int is = game_stageReady(S, h); if (!is && !late) { due.push_back(d); return false; } if (is != 1) { missed(d); return false; } game_worldIn(at); if (late) if (const double* q = late()) memcpy(d.of, q, 18 * 8); game_worldIn(nullptr); make(d); return true;
    }
    void make(Due d) { if (d.city) { game_worldIn(home); const double* q = game_cvOf(d.no); if (q) memcpy(d.of + 1, q + 1, 15 * 8); game_worldIn(nullptr); } game_worldIn(d.at); Kit* k = game_layerNew(S, d.hold, d.of); give(game_penTape(k)); Shown* l = game_showPut(show, game_layerKind(d.no), k, d.at, d.after, ++ids); game_worldIn(nullptr); L.push_back({ d.name, d.no, d.hold, k, l, d.at, d.windy, d.low }); }
    void missed(const Due& d) { why = d.name + ": its files are not all there"; lost++; game_holdLet(S, d.hold); host.serve(); }
    void come() { for (size_t k = 0; k < due.size();) { const int is = game_stageReady(S, due[k].hold); if (!is) { k++; continue; } const Due d = due[k]; due.erase(due.begin() + long(k)); if (is == 1) make(d); else missed(d); } }
#ifdef SKY_LOSE
    /* for a test: layers not to draw, by name, and parts of the trees (adb shell setprop debug.sky.off "a b"): what each costs */
    void hideNow() {
        static char off[PROP_VALUE_MAX] = ""; static bool told = false; if (frames % 8 == 0) { char now[PROP_VALUE_MAX] = ""; __system_property_get("debug.sky.off", now); if (strcmp(now, off)) { strcpy(off, now); told = false; } } if (!off[0]) { if (Shown* t = line("world.flora.group")) t->v[9] = 0; return; }
        const std::string all = std::string(" ") + off + " "; const auto has = [&](const std::string& q) { return all.find(" " + q + " ") != std::string::npos; }; std::vector<std::string> words; for (size_t a = 0, b; (b = all.find(" ", a)) != std::string::npos; a = b + 1) if (b > a) words.push_back(all.substr(a, b - a)); std::string names; const bool every = has("all");
        for (Layer& l : L) { names += std::string(l.name) + " "; bool any = every; for (const auto& w : words) any = any || std::string(l.name).find(w) != std::string::npos; if (any) l.line->on = 0; }
        if (Shown* t = line("world.flora.group")) t->v[9] = has("t1") * 1 + has("t2") * 2 + has("t4") * 4 + has("t8") * 8;
        if (!told) { told = true; for (size_t k = 0; k < names.size(); k += 900) __android_log_print(ANDROID_LOG_INFO, "SkyFrame", "layers %s", names.substr(k, 900).c_str()); }
    }
#else
    void hideNow() {}
#endif
    void drop(size_t k) { Layer l = L[k]; L.erase(L.begin() + long(k)); game_showOut(show, l.line); game_worldIn(l.home); game_layerEnd(S, l.no, l.kit); give(game_penTape(nullptr)); game_worldIn(nullptr); game_holdLet(S, l.hold); host.serve(); }
    void close() { hallOut(); for (const Due& d : due) game_holdLet(S, d.hold); if (!due.empty()) host.serve(); due.clear(); while (!L.empty()) drop(L.size() - 1); W = nullptr; }
    void aloft(Field* clouds, uint32_t dice) { const double a = num(A), q = num(W); layer("world.sky", { a, q }); layer("world.clouds.mesh", { a, num(clouds) }); layer("world.deck", { a, q }); layer("world.space.sheet", { a, q }); layer("world.rain", { a, double(dice) }); layer("world.snow", { a, double(dice ^ 0x5bd1e995) }); }
    Shown* line(const char* name) { for (Layer& l : L) if (l.name == name) return l.line; return nullptr; }

    // ---- the sky with no flight in it: a fair day (src/world.js WEATHER clear) with more clouds
    void idle(int quality) {
        if (!own) { W = own = game_wxNew(7); puffs = game_cloudsNew(1800); const std::pair<const char*, double> day[] = { { "cloudBase", 900 }, { "fogFloor", 0 }, { "wind", 3 }, { "turb", 0.15 }, { "murk", 0.000045 }, { "clouds", 0.6 }, { "clear", 1 }, { "windBase", 3 }, { "fogEnd", 60000 } }; for (auto& q : day) *wx(q.first) = q.second; game_wxHour(own, 15, 10); game_wxClouds(own, puffs, 11, 0.7); }
        W = own; view({ "world.sky", "world.clouds.mesh", "world.deck", "world.space.sheet", "world.rain", "world.snow" }, quality, ""); aloft(puffs, 3);
    }

    // ---- the hangar
    Hall floor; bool halls = false, again = false, seen_ = false; Figure* bench = nullptr; int moves = 0, props = 0, putting = -1; bool bare = true; int whole = 0; double floorOf[2] = { -1, -1 }; // (putting: the part being put on that the room has: yardGhost; bare: its floor has no picture yet; whole: frames drawn with everything there)
    // drawn only when something of it moved, or has come (src/runK.js hangarFrame), and a few frames more, for the GPU to be done with the last that matters
    static constexpr int LINGER = 3; int owed = LINGER; uint32_t rests = 0; double shown[9] = {}; // (rests: frames since that weren't drawn; shown: what the picture is as big as, and how it is to look)
    bool goes(const Frame& f, const Ran& r, int busy) {
        if (!halls) { owed = LINGER; rests = 0; return true; } const double q[9] = { double(f.w), double(f.h), double(f.pw), double(f.ph), double(f.windows), double(r.tier), double(r.smooth), double(r.shadows), r.ratio }; const bool other = memcmp(q, shown, sizeof q) != 0; memcpy(shown, q, sizeof q);
        const Layer* room = up("env.root"); const bool dust = r.tier == 3 && *(game_hgHour(game_hgWhen(runYard())) + 7) != 0, want = r.stirs || yardFigure() != bench || yardSays().moves != moves || floorOf[0] != game_hgWhen(runYard()) || dust, come = other || busy || floor.ready() || (room && room->line->out[0] > 0) || picturesBusy(); /* (the sun's up: dust in its shafts) */
        if (want || come) owed = LINGER; if (!runHangar(want, come || owed > 0)) { rests++; return false; } rests = 0; if (f.draw && owed) owed--; return true;
    }
    std::vector<uint8_t> file(const char* name) { std::vector<uint8_t> b; if (AAsset* a = AAssetManager_open(files, name, AASSET_MODE_BUFFER)) { b.resize(size_t(AAsset_getLength(a))); if (AAsset_read(a, b.data(), b.size()) != int(b.size())) b.clear(); AAsset_close(a); } if (b.empty()) { lost++; why = std::string(name) + " is not in the app"; } return b; }
    void hall(int quality) {
        close(); W = own; if (!props) { props = -1; const auto a = file("rooms.bin"), b = file("props.bin"); if (a.empty() || !game_roomsNew(a.data(), unsigned(a.size()))) why = "rooms.bin is not this app's"; if (b.size() > 20 && game_propsNew(b.data(), unsigned(b.size()))) memcpy(&props, b.data() + 16, 4); /* (kern/props.h Head: how many pictures) */ }
        view({ "env.root", "hangar.props", "hangar.designGroup", "hangar.crew" }, quality, "", nullptr, 2); halls = true; floorOf[0] = -1; yardGone = gone; putting = -1; bare = true; owed = LINGER; layer("env.root", { num(game_hgAt(runYard(), 1)), 0.30, 0.31, 0.32, 0.75, 2.5, 1 }); // (src/hangarFloor.js HANGAR_LOOK)
        if (props > 0 && layer("hangar.props", { double(quality >= 2), double(quality == 0) })) { const uint32_t* ids = game_propsPics(L.back().kit); for (int k = 0; k < props; k++) host.read(("hangar/props_" + std::string(quality >= 2 ? "512_" : "256_") + std::to_string(k) + ".webp").c_str(), [this, id = ids[k]](int wide, int high, const uint8_t* px) { if (!px) { lost++; why = "a picture of the hangar's is not there"; return; } fill(id, 0, uint32_t(wide), uint32_t(high), px, size_t(wide) * size_t(high) * 4); t.rec(SG_OP_TEXTURE_MIPMAPS, &id, 4); t.send(); }); host.finish(); }
        if (again) yardWhole(); again = false; /* (the one there was gave its materials back) */
    }
    void hallOut() { if (!halls && !blown) return; halls = blown = false; figHide(yardStand(), S); if (bench) { figHide(bench, S); bench = nullptr; again = true; } }
    // ---- the wind tunnel (run.h runWind): its room, arrows and smoke, and the bench's vehicle on its sting
    bool blown = false;
    void blow(int quality, const Wind& w) { close(); W = own; view({ "tunnel-set", "hangar.designGroup", "hangar.crew" }, quality, "", nullptr, 0); blown = true; yardGone = gone; layer("tunnel-set", { num(w.flow) }); if (again) yardWhole(); again = false; }
    void blowNow(const Frame& f, const double* C) {
        const Wind* w = runWind(); Figure* F = yardFigure(); const FigBlown b{ w ? w->d : nullptr, w ? w->n : nullptr, w ? w->who : nullptr }; if (F && w && F != bench) { figReady(F, &b); figShow(F, S, tier, true); bench = F; } if (F && w) { figBlown(F, b, f.dt); figStands(F, w->root); figDraw(F, { eye, C + 6, C + 22, fov, double(f.ph), mine[1] > 0 ? mine[1] : 1, f.t, tier, true }, W); }
        if (Layer* l = up("tunnel-set")) { double* v = l->line->v; v[0] = 1; v[1] = w ? num(w->flow) : 0; v[2] = w ? num(w->movers) : 0; } // (kern/rooms.h tunnelNow)
    }
    // the hangar's camera; and its vehicle, floor and light, a frame
    void hallLook() { const double* o = game_hgAt(runYard(), 1); memcpy(eye, o, sizeof eye); fov = 45; lens[0] = o[7]; lens[1] = 2000; }
    void hallNow(const Frame& f, const double* C, const double* cam) {
        Yard* Y = runYard(); const double *o = game_hgAt(Y, 1), h = game_hgWhen(Y); Figure* F = yardFigure(); const YardSays& says = yardSays(); Figure* U = yardStand(); if (F && F != bench) { figReady(F); figLamp(F, h, o + 14); figShow(F, S, tier, true); if (U) figShow(U, S, tier, true); bench = F; moves = says.moves; if (!figCoarse(F)) floorOf[0] = -1; }
        if (F) { if (moves != says.moves) { moves = says.moves; figMoved(F, says.moved); } double how[6] = {}; game_hgAsk(Y, 2, how); const double c = how[1] != 0 ? 0 : 1, s = 1 - c, m[16] = { 1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, how[0], 0, 1 }; figStands(F, m); const FigView v{ eye, C + 6, C + 22, fov, double(f.ph), mine[1] > 0 ? mine[1] : 1, f.t, tier, true }; if (U) figDraw(U, v, W); figDraw(F, v, W); }
        if (floorOf[0] != h || floorOf[1] != tier) { floorOf[0] = h; floorOf[1] = tier; std::vector<float> q; if (F) { figSoup(F, figRoot(F), q); q.insert(q.end(), yardSolid().begin(), yardSolid().end()); } floor.ask(tier, h, o[64] != 0 ? o + 58 : nullptr, std::move(q)); } Layer* room = up("env.root"); if (!room) return; if (const double* t_ = yardGhost(room->kit, putting)) give(t_);
        if (floor.came() || (bare && !floor.px.empty())) { bare = false; /* (back from a flight: as it was, till the new one is painted) */ game_penBegin(room->kit); const uint32_t id = game_roomPaint(room->kit, floor.w, floor.h); give(game_penTape(room->kit)); fill(id, 0, uint32_t(floor.w), uint32_t(floor.h), floor.px.data(), floor.px.size()); t.rec(SG_OP_TEXTURE_MIPMAPS, &id, 4); t.send(); }
        double* v = room->line->v; const double q[10] = { 1, h, f.t, o[14], o[15], o[16], double(f.pw), double(f.ph), lens[0], lens[1] }; memcpy(v, q, sizeof q); memcpy(v + 10, cam, 128); // (kern/rooms.h hangarNow)
    }

    // ---- a World's
    uint32_t texture(uint32_t wide, uint32_t high, uint8_t format, uint32_t levels) { const uint32_t id = p_ids(TEX, 1); const SgTextureCreate c{ id, wide, high, 1, format, SG_TEX_2D, uint8_t(levels), 0 }; t.rec(SG_OP_TEXTURE_CREATE, &c, sizeof c); return id; }
    void fill(uint32_t id, uint32_t level, uint32_t wide, uint32_t high, const void* d, size_t n) { const SgTextureData q{ id, level, 0, 0, 0, wide, high, 1, uint32_t(n) }; t.rec(SG_OP_TEXTURE_DATA, &q, sizeof q, d, n); t.send(); }
    static uint32_t levels(uint32_t n) { uint32_t k = 1; while (n >>= 1) k++; return k; }
    uint32_t aniso() const { return (tier ? 3u : 1u) << 10; } // (8, at Low 2: src/aniso.js)
    void picture(int k, uint32_t n, uint8_t format, const void* d, int each, bool small, uint32_t how) { const uint32_t id = texture(n, n, format, small ? levels(n) : 1); fill(id, 0, n, n, d, size_t(n) * n * size_t(each)); if (small) { t.rec(SG_OP_TEXTURE_MIPMAPS, &id, 4); t.send(); } pic[k][0] = id; pic[k][1] = how; }
    void photo(int k, const PhotoBlocks& P) { const uint32_t id = texture(P.size, P.size, uint8_t(P.format), uint32_t(P.levels.size())); uint32_t n = P.size; for (size_t l = 0; l < P.levels.size(); l++, n = std::max(1u, n / 2)) fill(id, uint32_t(l), n, n, P.levels[l].data(), P.levels[l].size()); pic[k][0] = id; pic[k][1] = MIPS | aniso(); }
    void tell(int high, double ratio) { game_worldIn(home); const double told[4] = { 1, double(high), ratio, game_cvAwnings() }; game_soilTell(soil, told, home, game_cvWreck(), near, A, &pic[0][0]); game_worldIn(nullptr); }
    void paving() { // (the tarmac's, the gravel's, the slabs', the open land's grain: once, for every World)
        static const char* const N[] = { "tex/roads/asphalt_d.jpg", "tex/roads/gravel_d.jpg", "tex/roads/sidewalk_d.jpg", "tex/roads/land_d.jpg" }; for (int k = 0; k < 4; k++) host.read(N[k], [this, k](int wide, int high, const uint8_t* px) {
            if (!px) { lost++; why = "a picture of the paving is not there"; return; } std::vector<uint8_t> up(size_t(wide) * 4 * size_t(high)); const size_t row = size_t(wide) * 4; for (int y = 0; y < high; y++) memcpy(&up[size_t(y) * row], px + size_t(high - 1 - y) * row, row); /* (the bottom row first, as three has them) */
            const uint32_t id = texture(uint32_t(wide), uint32_t(high), SG_TEX_SRGB8_A8, levels(uint32_t(std::max(wide, high)))); fill(id, 0, uint32_t(wide), uint32_t(high), up.data(), up.size()); t.rec(SG_OP_TEXTURE_MIPMAPS, &id, 4); t.send(); paves[k] = id; });
        host.finish();
    }
    const std::vector<const char*> WORLDS = { "world.sky", "world.clouds.mesh", "world.deck", "world.space.sheet", "world.rain", "world.snow", "world.terrain", "world.patch", "world.detail", "world.water", "world.tiles.group", "farfield", "world.flora.group", "world.flora.cover", "canopy", "world.streams.group", "world.falls.group", "world.towns.chunks", "world.towns.river", "airport.ground", "airport.lights", "airport.nameBoard", "airport.fence", "world.papi", "world.rabbit", "world.airfield.signs", "world.airportLOD", "world.parked", "world.radar", "world.beacon", "world.sock", "stuntPark", "evelJump", "evelJump-chute", "waterPark", "world.pad.group", "world.marina.group", "world.marina.boats", "world.helipads.group", "world.squares", "world.parts", "world.towns.city", "world.towns.signs", "world.towns.bridges", "world.towns.bridgeLights", "world.towns.landmarks", "world.towns.rails", "world.destruct.group", "world.crowd.group", "world.crowd.furn", "fx", "fx.flash" }, FLIGHTS = { "traffic.cars", "traffic.signals", "traffic.trains", "traffic.birds", "traffic.boats", "traffic.pattern", "traffic.heli", "F.ac.root", "F.ac.crew", "F.ac.softShadow", "F.nav", "F.hud", "F.ladder", "F.mission.group", "F.chute", "post.flare", "post.screen" };
    void open(const Ran& r) {
        close(); home = r.home; W = r.weather; game_worldIn(home); game_penFresh(0); const Lent G = *game_ogLand(); const double* n = game_cuSize(r.tier); near = game_cuNew(int(n[0]), int(n[1]), n[2]); game_worldIn(nullptr); city = G.city; side = uint32_t(G.SR); shading = {}; tier = r.tier; worlds++; if (!paves[0]) paving();
        view(WORLDS, r.tier, r.place->id);
        const auto at = [](double p) { return (const void*)(uintptr_t)p; }; picture(ALB, uint32_t(G.W), SG_TEX_SRGB8_A8, at(G.alb), 4, true, MIPS | aniso()); picture(NOR, uint32_t(G.W), SG_TEX_RGBA8, at(G.nor), 4, true, MIPS | aniso()); picture(SHADE, side, SG_TEX_RGBA8, at(G.shade), 4, false, LINEAR | aniso());
        photo(NEAR_, r.place->photo[0]); photo(FAR_, r.place->photo[1]); const uint8_t bare[1] = { 0 }; if (G.cover) picture(COVER, uint32_t(G.nCover), SG_TEX_R8, at(G.cover), 1, true, MIPS); else picture(COVER, 1, SG_TEX_R8, bare, 1, false, LINEAR); for (int k = 0; k < 4; k++) { pic[PAVES + k][0] = paves[k]; pic[PAVES + k][1] = MIPS | REPEAT | aniso(); }
        soil = game_soilNew(); tell(1080, 1); const double s = num(soil), a = num(A); layer("world.terrain", { s, G.H, G.N, G.half, G.step }); layer("world.patch", { s, num(near) }); layer("world.detail", { s, num(near) }); game_worldIn(home); memcpy(around, game_arOf(), sizeof around); game_worldIn(nullptr); if (G.bed) { double k[6] = {}; if (around[AR_LAKES]) memcpy(k, at(around[AR_LAKES]), sizeof k); layer("world.water", { a, G.bed, k[0], k[1], k[2], k[3], k[4], k[5], num(W) }); } stood(s, a, r); cityUp(s); close_.open(r.place->id, r.tier, caps[0], caps[1]); townUp(*this, s); aloft((Field*)at(G.field), uint32_t(G.seed) + worlds * 7919); flight = 0;
        game_worldIn(home); game_ogLent(); game_worldIn(nullptr); /* (copied) */ for (PhotoBlocks& P : r.place->photo) for (auto& l : P.levels) std::vector<uint8_t>().swap(l);
    }
    // what stands and grows there, and the land past the core
    void stood(double s, double a, const Ran& r) {
        const auto at = [](double p) { return (const void*)(uintptr_t)p; }; game_worldIn(home); const uintptr_t* port = game_btAir(); const double air_ = port ? double(port[48]) : 0; const double* park[3] = { game_btPark(0), game_btPark(1), game_btPark(2) }; const double quay = num(game_btQuay()), leaps = num(game_btParks(0)), pad = num(game_btPad()), marina = num(game_btMarina()), decks = num(game_btDecks()); game_worldIn(nullptr);
        const auto windy = [&](const char* name, std::initializer_list<double> of, bool low = false, const char* more = nullptr) { layer(name, of, home, more, nullptr, true, low); };
        if (around[AR_OUTER]) { layer("world.tiles.group", { s }, home); layer("farfield", { s }, home); *wx("fogEnd") = (around[AR_REACH] - 1) * around[AR_TILE]; /* (all hazed by there, inside the far land's ragged rim: src/farfield.js) */ }
        if (around[AR_STREAMS]) layer("world.streams.group", { a, around[AR_STREAMS], 0x8fa39d, 0xa9a79e }); if (around[AR_FALLS]) layer("world.falls.group", { a, around[AR_FALLS] }); if (around[AR_HOMES]) layer("world.towns.chunks", { s, around[AR_HOMES] }, home); if (around[AR_RIVER]) layer("world.towns.river", { s, around[AR_RIVER], 0x3a5a50 }, home);
        if (air_) for (const char* n : { "airport.ground", "airport.lights", "airport.nameBoard", "airport.fence", "world.papi", "world.rabbit", "world.airfield.signs", "world.airportLOD", "world.parked", "world.radar", "world.beacon", "world.sock" }) windy(n, { s, air_ });
        static const char* const PARK[] = { "stuntPark", "evelJump", "waterPark" }; for (int k = 0; k < 3; k++) if (park[k]) { const std::string board = std::string(k == 2 ? "pictures/stunt-water-" : "pictures/stunt-") + *(const char* const*)(park[k == 1 && park[0] ? 0 : k] + 24) + ".webp"; windy(PARK[k], { s, num(park[k]) }, false, board.c_str()); }
        if (park[1] && leaps != 0) windy("evelJump-chute", { s, leaps, num(park[1]) }); if (pad != 0) windy("world.pad.group", { s, pad }, true); if (marina != 0) windy("world.marina.group", { s, marina }, true); if (quay != 0) windy("world.marina.boats", { s, quay }, true); if (const double b = num(game_stBikes()); b != 0) windy("world.track.bikes", { s, b }, true); if (decks != 0) windy("world.helipads.group", { s, decks }, true);
        grown = at(around[AR_GROWN]); canopy = nullptr; grass = 0; if (!grown) return; void* const g = const_cast<void*>(grown); if (!layer("world.flora.group", {}, nullptr, nullptr, [g] { return game_vgGreens(g, 8192); })) { grown = nullptr; return; } L.back().low = true;
        // its photographs: the leaves', the stones' and their relief (src/terrainTex.js SETS: which rock is the place's)
        const std::string leaves = "flora/foliage_" + std::to_string(int(game_vgParts(g)[7])) + ".webp", rock = std::string("tex/") + (r.place->id == "canyon" ? "cliff_side" : "aerial_rocks_02"); const std::string N[3] = { leaves, rock + "_d.jpg", rock + "_n.jpg" }; Kit* trees = L.back().kit; for (uint32_t& id : leaf) if (id) { t.rec(SG_OP_TEXTURE_DESTROY, &id, 4); id = 0; }
        for (int k = 0; k < 3; k++) host.read(N[k].c_str(), [this, k, trees](int wide, int high, const uint8_t* px) { if (!px) { lost++; why = "a picture of what grows is not there"; return; } const uint32_t id = texture(uint32_t(wide), uint32_t(high), k == STONE_N ? SG_TEX_RGBA8 : SG_TEX_SRGB8_A8, levels(uint32_t(std::max(wide, high)))); fill(id, 0, uint32_t(wide), uint32_t(high), px, size_t(wide) * size_t(high) * 4); t.rec(SG_OP_TEXTURE_MIPMAPS, &id, 4); t.send(); leaf[k] = id; game_foPic(trees, k, id); });
        host.finish(); game_foPic(trees, SUN_SHADE, pic[SHADE][0]);
    }
    // the outer tiles, the far land, the houses and the cells of what grows, a few ms a frame
    void land(const Frame& f) {
        Layer *tiles = up("world.tiles.group"), *far = up("farfield"), *trees = up("world.flora.group"); if (tiles) for (;;) { game_worldIn(home); const int more = game_arTile(tiles->kit, eye[0], eye[2]); if (more) give(game_penTape(tiles->kit)); game_worldIn(nullptr); if (!more) break; }
        if (far) { game_worldIn(home); const int more = game_arFar(far->kit, eye[0], eye[2], f.now); if (more) give(game_penTape(far->kit)); game_worldIn(nullptr); far->line->v[0] = around[AR_WATER]; } if (Layer* l = up("world.towns.chunks")) { game_worldIn(home); game_arTowns(eye[0], eye[2], 1); game_worldIn(nullptr); l->line->v[0] = 1; l->line->v[1] = 0; l->line->v[2] = around[AR_VIEW]; }
        if (Shown* l = line("world.streams.group")) { l->v[0] = ((const int*)(uintptr_t)around[AR_STREAMS])[10]; l->v[1] = f.ph; } /* (all of its corners: kern/waters.h Spilt ni) */ if (!trees) return; void* const g = const_cast<void*>(grown); if (mine[3] != 0 && !canopy && (canopy = game_vgFar(g))) if (!layer("canopy", { num(canopy) })) canopy = nullptr; trees = up("world.flora.group");
        const bool far_ = mine[3] != 0 && up("canopy"); /* (Settings > Whole city and forests to the horizon) */ game_worldIn(home); const double* parts = game_vgParts(g); const double from = parts[4]; grass = game_arGrow(eye[0], eye[1], eye[2], far_ ? from : INFINITY, runWarm() ? 60 : NAN); /* (behind the loading screen most of a frame: at 3 ms of each 7,750 of 7,800 cells were still to come as it went, the last 12 s later; so 420, and it goes no later, #1073) */ TREES_LEFT = runWarm() ? game_arLeft()[2] : 0; const double lo = game_gnTier(tier)[4]; const Lent S_ = *game_ogLand(); game_worldIn(nullptr);
        const double d = 2 * S_.half / (S_.SR - 1); game_foShade(trees->kit, -S_.half - d / 2, -S_.half - d / 2, 2 * S_.half + d, 1 - *wx("dark") * 0.8); SgStats q{}; sg_stats(&q);
        const double v[9] = { eye[0], eye[1], eye[2], lo, f.t, grass, grass > 0 ? 1.0 : 0.0, double(q.frame), 8 }; memcpy(trees->line->v, v, sizeof v);
        if (Shown* l = line("canopy")) { const double sink = farSink(); l->on = far_ && !(high && sink >= 1); const double* w = wx("wb"); const double c[9] = { eye[0], eye[2], ::floor(sink * 60 + 0.5), 4, w[0], w[1], w[2], *wx("wbSat"), 1 }; memcpy(l->v, c, sizeof c); }
    }
    void shut() { close(); close_.shut(t); cityOut(); if (around[AR_HOMES]) { game_worldIn(home); game_hmLeave((void*)(uintptr_t)around[AR_HOMES], 1); give(game_penTape(nullptr)); game_worldIn(nullptr); around[AR_HOMES] = 0; } /* (its houses' meshes, which outlive their layer: src/lastingK.js) */ game_arOver(); if (canopy) { game_worldIn(nullptr); game_cnFree(canopy); } grown = nullptr; canopy = nullptr; around[AR_GROWN] = 0; game_soilEnd(soil); give(game_penTape(nullptr)); soil = nullptr; near = nullptr; home = nullptr; seen = false; for (int k = 0; k < PAVES; k++) { t.rec(SG_OP_TEXTURE_DESTROY, &pic[k][0], 4); pic[k][0] = 0; } t.send(); if (yardFigure()) hall(tier); else idle(tier); }

    // ---- a place's streets, a city and its landmarks, the railways (kern/cityShown.h says what each layer is made of; the World itself, wmNear, brings in what is near)
    double streets = 0, citySigns = 0, clock = 0, told_[9] = {}; /* (told_: how the city stands, cvSay: for tests) */ // (streets: where the squares' ground is in, for the water, 0: none here; citySigns: the city's signs)
    void cityUp(double s) {
        // (own: what a layer draws with is kept in its World's place; the rest's is the session's)
        static const struct { const char* name; bool own; } UP[] = { { "world.squares", false }, { "world.parts", false }, { "world.towns.city", false }, { "world.towns.signs", true }, { "world.towns.bridges", false }, { "world.towns.bridgeLights", false }, { "world.towns.landmarks", false }, { "world.towns.rails", true } };
        game_worldIn(home); streets = num(game_cvCut()); citySigns = 0; game_worldIn(nullptr);
        for (const auto& u : UP) {
            const int no = host.named(0, u.name); game_worldIn(home); const double* q = game_cvOf(no); if (q && !strcmp(u.name, "world.towns.signs")) citySigns = q[1]; game_worldIn(nullptr); if (!q) continue;
            if (Hold* h = game_holdNew(S, no, -1)) due.push_back({ u.name, no, h, { s }, u.own ? home : nullptr, double(L.size() + due.size() + 2), false, strcmp(u.name, "world.squares") && strcmp(u.name, "world.towns.city"), true }); host.serve(); // (none: this quality has none of it)
        }
    }
    double farSink() const { const double k = std::min(1.0, std::max(0.0, (eye[1] - 9000) / 5000)); return k * k * (3 - 2 * k); } // (how far the far city and the far woods have sunk into the ground, from high up: src/world.js highHide)
    void city_(const Frame& f) {
        game_worldIn(home); game_rwFrame(nullptr, 0); streets = num(game_cvCut()); memcpy(told_, game_cvSay(), sizeof told_); game_worldIn(nullptr); if (Shown* l = line("world.squares")) { game_worldIn(home); l->v[2] = game_cvLedged(); game_worldIn(nullptr); l->v[0] = num(soil); l->v[1] = num(S); close_.frame(t, eye[0], eye[2], f.now, MIPS | REPEAT | aniso(), l->v); } if (Shown* l = line("world.parts")) l->v[0] = clock; /* (the lights' cycle: living.h) */
        // (from high up the near city isn't drawn, the far one sinks into the ground between 9 and 14 km, and then isn't either: src/world.js highHide)
        if (Shown* l = line("world.towns.city")) { const double sink = farSink(); l->v[0] = (high ? 0 : 7) | (high && sink >= 1 ? 0 : 8); l->v[1] = 0; l->v[2] = ::floor(sink * 600 + 0.5); }
        if (Shown* l = line("world.towns.signs")) l->v[4] = citySigns; if (Shown* l = line("world.towns.rails")) l->v[0] = !high;
    }
    // the World's own meshes given back, before it goes itself
    void cityOut() { for (int k = 0; home; k++) { game_worldIn(home); Kit* q = game_cvLeave(k); if (q) give(game_penTape(q)); game_worldIn(nullptr); if (!q && k) break; } streets = citySigns = 0; memset(told_, 0, sizeof told_); }

    // the smoke's and the flashes' layers go with a flight (its particles are counted from its own start), the rest stay as long as the World
    void smoke(const Ran& r) { const uint32_t now = runFx() ? r.flight : 0; if (now == flight) return; parted(nullptr); if (!(flight = now)) return; Figure* f = runFigure(); if (f) { std::vector<const char*> all = WORLDS; all.insert(all.end(), FLIGHTS.begin(), FLIGHTS.end()); view(all, r.tier, r.place->id, f); figShow(f, S, r.tier); }
        layer("fx", {}, home); layer("fx.flash", {}, home); livingUp(*this, num(soil)); laidUp(*this, num(soil), num(A)); if (!f) return; layer("F.ac.softShadow", {}, home); if (figNav(f)) layer("F.nav", {}, home); if (figGlasses(f)) { layer("F.hud", {}); if (Layer* l = up("F.hud")) figHud(f, l->kit); } }
    // the flight's layers, and the vehicle, out of the picture
    void parted(Figure* f) { for (size_t k = due.size(); k--;) if (std::find(FLIGHTS.begin(), FLIGHTS.end(), due[k].name) != FLIGHTS.end()) { game_holdLet(S, due[k].hold); host.serve(); due.erase(due.begin() + long(k)); } for (size_t k = L.size(); k--;) if (std::find(FLIGHTS.begin(), FLIGHTS.end(), L[k].name) != FLIGHTS.end() || L[k].name.compare(0, 2, "fx") == 0 || L[k].name.compare(0, 6, "F.nav@") == 0) drop(k); /* (by name: what stands on the land has the place's memory too, and stays) */ if (f) { figHide(f, S); flight = 0; } }
    Layer* up(const char* name) { for (Layer& l : L) if (l.name == name) return &l; return nullptr; }
    // the vehicle, and what goes with it, a frame
    void body(const Frame& f, const Ran& r, const double* C) {
        Figure* F = runFigure(); if (!F || !flight) return; figDraw(F, { eye, C + 6, C + 22, fov, double(f.ph), mine[1] > 0 ? mine[1] : 1, f.t, tier, r.shadows && *(game_stageIn(S) + SHADOWED) != 0 }, W); const double* root = figRoot(F);
        if (Layer* l = up("F.nav")) { const double* N = (const double*)figNav(F); l->line->v[0] = num(N); memcpy(l->line->v + 1, root, 128); l->line->on = N[1] != 0; } if (Layer* l = up("F.hud")) figHudSeen(F, l->kit, eye); beams(*this, F);
        if (Layer* l = up("F.ac.softShadow")) { double* q = game_shadeSeen(l->kit); q[0] = 1; memcpy(q + 1, root + 12, 24); memcpy(q + 4, root, 128); memcpy(q + 20, wx("lightDir"), 24); memcpy(q + 23, wx("sunCol"), 24); q[26] = *wx("sunI"); q[27] = double(flight) * 1000 + figLeft(F); }
    }

    // ---- a frame's
    void look(const Frame& f, int quality) {
        if (const Wind* w = runWind()) { if (!blown || quality != tier) blow(quality, *w); memcpy(eye, w->eye, sizeof eye); fov = 48; lens[0] = 0.1; lens[1] = 400; return; }
        const bool in = yardFigure() != nullptr; if (in != halls || (in && quality != tier) || blown) { if (in) { if (halls) again = true; hall(quality); } else idle(quality); } if (in) { hallLook(); return; }
        // (no flight: along at 80 m/s, from the start again every 8 s, so the test finds the same clouds however long it took to get there, looking where the finger turned it)
        for (int i = 0; i < f.nTouches; i++) {
            const Touch& q = f.touches[i]; if (q.what == 0 && finger < 0) { finger = q.id; fx = q.x; fy = q.y; }
            else if (q.what == 1 && q.id == finger) { yaw += (q.x - fx) * 0.002; pitch = std::min(1.4, std::max(-0.6, pitch + (q.y - fy) * 0.002)); fx = q.x; fy = q.y; } else if (q.what == 3 || (q.what == 2 && q.id == finger)) finger = -1;
        }
        const double to = f.in[0] > 0 && f.in[0] < 24 ? f.in[0] : 15; if (to != hour) { hour = to; game_wxHour(own, hour, 10); game_wxLight(own); }
        const double a = yaw / 2, b = pitch / 2, v[3] = { -sin(yaw) * 80, 0, -cos(yaw) * 80 }; way = fmod(way + f.dt, 8); const double q[7] = { v[0] * way, 700, v[2] * way, cos(a) * sin(b), sin(a) * cos(b), -sin(a) * sin(b), cos(a) * cos(b) }; memcpy(eye, q, sizeof q); fov = 60; lens[0] = 1; lens[1] = 120000;
        game_wxFrame(own, f.dt, f.t, eye[0], eye[1], eye[2], v[0], v[1], v[2]);
    }
    void draw(const Frame& f, const Ran& r) {
        const double aspect = double(f.pw) / f.ph, *u = nullptr; const Lens* c = game_showLens(show, eye, eye + 3, fov, aspect, lens[0], lens[1], f.ph); if (r.eye) { u = runPicture(c->P, home && around[AR_OUTER] ? (around[AR_REACH] + 1.5) * around[AR_TILE] : 60000); const double nearest = !u ? 0 : held ? std::min(u[U_NEAR], std::max(0.2, (eye[1] - 150) / 2)) : u[U_NEAR]; /* (a test's camera isn't where the flight's is, whose room round it this goes by) */ if (u && (nearest != lens[0] || u[U_FAR] != lens[1])) { lens[0] = nearest; lens[1] = u[U_FAR]; c = game_showLens(show, eye, eye + 3, fov, aspect, lens[0], lens[1], f.ph); } }
        SgCamera k{}; k.view = 1; memcpy(k.worldFromCamera, c->world, sizeof c->world); memcpy(k.projection, c->P, sizeof c->P); k.nearFar[0] = lens[0]; k.nearFar[1] = lens[1]; SgClear cl{ 1, 1, { 0, 0, 0, 1 } }; if (halls) game_xareset(); const double* fog = halls ? game_hgHour(game_hgWhen(runYard())) + 21 : wx("fogNow"); /* (hangar.h Daylight) */ for (int q = 0; q < 3; q++) cl.rgba[q] = float(fog[q] <= 0.0031308 ? 12.92 * fog[q] : 1.055 * pow(fog[q], 1 / 2.4) - 0.055); if (blown) { cl.rgba[0] = 0x0b / 255.f; cl.rgba[1] = 0x0d / 255.f; cl.rgba[2] = 0x10 / 255.f; }
        t.rec(SG_OP_CAMERA, &k, sizeof k); t.rec(SG_OP_CLEAR, &cl, sizeof cl); t.send(); double* o = game_stageIn(S);
        if (o[SHADOWED] || o[POSTED]) { const double q[8] = { game_wxSun(W), double(r.shadows), 1, mine[0], u ? 1.0 : 0.0, u ? u[U_SATURATION] : 0, u ? u[U_CONTRAST] : 0, u ? u[U_WARMTH] : 0 }, g[2] = { u ? u[U_BLOOM] : 0.5, u ? u[U_THRESHOLD] : 4 }; if (memcmp(o + 3, q, sizeof q) || memcmp(o + 11, g, sizeof g)) { memcpy(o + 3, q, sizeof q); memcpy(o + 11, g, sizeof g); game_stageNow(S); host.serve(); looks(); } } // (above Low: the sun's strength, the grade, the switches)
        double* C = (double*)show; if (home) { smoke(r); C[62] = num(A); world(f); } put("eye", eye); put("P", C + 6); put("V", C + 22); C[62] = num(A); C[NOW]++; C[61] = 1; if (halls) hallNow(f, C, k.worldFromCamera); else if (blown) blowNow(f, C); else { air->v[0] = num(W); slots->v[0] = fresh; fresh = false; for (Shown* l : { air, slots }) { l->run = C[NOW]; l->on = 1; } }
        for (Layer& l : L) { l.line->run = C[NOW]; l.line->on = !(l.low && high); } body(f, r, C); hideNow(); if (flight && u) laidNow(*this, C + 6, C + 22, c->world, f.pw, f.ph, mine[1] > 0 ? mine[1] : 1, r.level < 1, o[POSTED] != 0); for (const char* q : { "world.rain", "world.snow" }) if (Shown* l = line(q)) { l->v[0] = 0.25; l->v[1] = f.ph / 2.0; }
        frames++; game_showFrame(show, nullptr); give(C + TAPE); if (Layer* l = up("F.ac.softShadow"); l && l->line->out[0] != 0) { game_worldIn(l->home); figOutline(runFigure(), l->kit); game_worldIn(nullptr); }
    }
    void world(const Frame& f) {
        game_worldIn(home); game_cuStep(near, eye[0], eye[1], eye[2]); const bool shade = game_ogShade(&shading, 2) != 0; const void* now = shade ? (const void*)(uintptr_t)game_ogLand()->shade : nullptr; game_worldIn(nullptr); Fx* flying = runFx(); if (now) fill(pic[SHADE][0], 0, side, side, now, size_t(side) * side * 4);
        tell(f.ph, mine[1] > 0 ? mine[1] : 1); for (const char* q : { "world.patch", "world.detail" }) if (Shown* l = line(q)) l->v[0] = num(near); if (Shown* l = line("world.water")) { l->v[0] = SEA_PLANE | SEA_SHORE | (around[AR_LAKES] ? SEA_LAKES : 0) | (streets ? SEA_SQUARES : 0); l->v[1] = streets; l->v[2] = around[AR_WATER]; l->v[3] = f.ph; } // (the plane, the core's shore, the lakes: kern/farWater.h SeaPart)
        game_worldIn(home); const double slab = num(game_btSlab()); game_worldIn(nullptr); come(); /* (before they are told of this frame: one that has just come is drawn in it) */ clock = livingNow(*this, f); put("crowd", clock); land(f); city_(f); high = eye[1] > (high ? 8000 : 9000); { const double *b = wx("windBase"), *g = wx("gust"); for (Layer& l : L) { if (l.windy) { const bool port = l.name[0] == 'a' || l.name.compare(0, 6, "world.") == 0 && !l.low; const double v[5] = { f.t, b[0] + (port ? g[0] : 0), b[1] + (port ? g[1] : 0), b[2] + (port ? g[2] : 0), l.name == "world.pad.group" ? slab : 0 }; memcpy(l.line->v, v, sizeof v); } } }
        if (Shown* l = line("fx")) { l->v[0] = num(flying); memcpy(l->v + 1, wx("cLit"), 24); memcpy(l->v + 4, wx("cShade"), 24); } if (Shown* l = line("fx.flash")) { l->v[0] = num(flying); l->v[1] = *wx("night"); }
    }
} G;

static void undraws(Figure* f) { G.parted(f); }
static void turns() { G.parted(nullptr); G.flight = 0; } // (Game::smoke makes them again)
static void gone(Figure* f) { figHide(f, G.S); if (f == G.bench) G.bench = nullptr; }
static void draws(const Ran& r, bool made) { if (made) G.open(r); else G.shut(); game_worldIn(r.home); }
void gameMake(AAssetManager* files) {
    game_penFresh(0); const SgViewLayers see{ 1, 0xff & ~(8u | 64u | 128u) }; G.t.rec(SG_OP_VIEW_LAYERS, &see, sizeof see); G.t.send(); /* (all but the sky's table and what only the water shows: src/gfx/coreLoop.js) */ G.files = files; G.mine[0] = 1; G.w = cells(game_wxNames()); G.A = game_airNew(); G.in = cells(game_anames());
    G.S = game_stageNew(); G.host.open(G.S, files); G.show = game_showNew(); G.air = game_showPut(G.show, D_AIR, G.A, nullptr, -1, 0); G.slots = game_showPut(G.show, D_SLOTS, G.A, nullptr, 0, 1); G.idle(0);
    AAsset* a = AAssetManager_open(files, "parts.bin", AASSET_MODE_BUFFER); runDraws = draws; runUndraws = undraws; runTurns = turns;
    figHost.picture = [](const char* n, Pixels& p) { if (carPicture(n, p, [](const char* f, Pixels& q) { return StageHost::now(G.files, f, q.w, q.h, q.px); })) return true; return StageHost::now(G.files, (std::string("pictures/") + n + ".webp").c_str(), p.w, p.h, p.px); }; figHost.tape = [](const double* t) { G.give(t); }; figHost.serve = [] { G.host.serve(); };
    figHost.texels = [](uint32_t id, int y, int w, int h, const void* d) { const SgTextureData q{ id, 0, 0, uint32_t(y), 0, uint32_t(w), uint32_t(h), 1, uint32_t(w * h * 4) }; G.t.rec(SG_OP_TEXTURE_DATA, &q, sizeof q, d, size_t(w) * size_t(h) * 4); G.t.send(); }; figHost.mips = [](uint32_t id) { G.t.rec(SG_OP_TEXTURE_MIPMAPS, &id, 4); G.t.send(); };
    { size_t n[2]; const void* p[2]; const char* const N[2] = { "vehicles.bin", "models.bin" }; for (int k = 0; k < 2; k++) { AAsset* b = AAssetManager_open(files, N[k], AASSET_MODE_BUFFER); p[k] = b ? AAsset_getBuffer(b) : nullptr; n[k] = b ? size_t(AAsset_getLength(b)) : 0; } /* (never closed: read where they lie) */ G.why = p[0] && p[1] ? figOpen(p[0], n[0], p[1], n[1]) : "the vehicles' files are not in the app"; }
    runMake(gameBorder(), a ? (const char*)AAsset_getBuffer(a) : "", a ? unsigned(AAsset_getLength(a)) : 0); if (a) AAsset_close(a);
}
// the sky's table read back: its horizon and its zenith, for the light and the haze
void gameEvent(uint32_t op, const uint8_t* p, uint32_t) {
    if (op == SG_EV_CAPS) { memcpy(G.caps, p, sizeof G.caps); return; } if (op != SG_EV_READBACK) return; SgEvReadback h; memcpy(&h, p, sizeof h); if (h.format != SG_TEX_RGBA32F) return; const int n = int(h.width * h.height * 16); float* to = game_stageReadRoom(n); memcpy(to, p + sizeof h, size_t(n)); G.read++; if (Weather* w = game_stageRead(G.S, h.requestId, to)) game_wxLight(w);
}
static std::atomic<int> BUSY_NOW{ 0 }; // (of what is drawn with, how much is still to come: gameSays)
static bool HOLDS = false; // (gameHolds)
static std::atomic<bool> ALL_THERE{ false }; // (the page asks on a thread of its own)
bool gameFrame(const Frame& f) {
    static double held[7]; const bool holds = G.held = f.in[8] == 1; if (holds) memcpy(held, f.in + 9, sizeof held); runEye(holds ? held : nullptr); // (a test's camera: page/index.html eye)
    G.host.frame(); SgStats s{}; sg_stats(&s); const double* o = game_stageIn(G.S); const int busy = int(o[BUSY]) + int(s.compilesPending) + G.host.waiting() + int(G.due.size()); BUSY_NOW = busy;
#ifdef SKY_REC
    const double t0 = Rec::wall();
#endif
    const Ran& r = runFrame(f.now, double(f.w) / f.h, busy);
#ifdef SKY_REC
    const double t1 = Rec::wall();
#endif
    if (r.skips) return false; /* (the same picture again: the GPU would draw it for nothing) */
    G.mine[0] = r.smooth; G.mine[3] = r.far; G.mine[1] = r.ratio; G.mine[2] = r.share;
    if (!G.home) G.look(f, r.tier); else if (r.eye) { memcpy(G.eye, r.eye, 56); G.fov = r.eye[7] > 0 ? r.eye[7] : 60; G.seen = true; if (holds) { memcpy(G.eye, held, sizeof held); G.fov = f.in[16]; } } /* (none for a frame or two between a flight and the same again: as it last was) */
    const bool goes = G.home || G.goes(f, r, busy); if (goes && f.draw && (!G.home || G.seen)) G.draw(f, r); if (goes && f.draw && G.halls && !G.bare && G.bench && !busy) ALL_THERE = ++G.whole > 2; // (what only feeds the drawing is left out of a frame the core won't draw: src/gfx/coreLoop.js)
#ifdef SKY_REC
    { double* q = REC.at; q[Rec::run] = t1 - t0; q[Rec::draw] = Rec::wall() - t1; for (int k = 0; k < 7; k++) q[Rec::ex + k] = G.eye[k]; q[Rec::fov] = G.fov; q[Rec::near] = G.lens[0]; q[Rec::far] = G.lens[1]; const double* v = G.home && runFigure() ? figRoot(runFigure()) : nullptr; for (int k = 0; k < 3; k++) q[Rec::vx + k] = v ? v[12 + k] : 0; q[Rec::state] = r.state; q[Rec::tier] = r.tier; q[Rec::level] = r.level; q[Rec::ratio] = r.ratio; q[Rec::share] = r.share; q[Rec::flight] = r.flight; q[Rec::steps] = r.t;
      q[Rec::waiting] = G.host.waiting(); q[Rec::due] = double(G.due.size()); q[Rec::layers] = double(G.L.size()); static uint32_t was[2]; q[Rec::records] = G.records - was[0]; q[Rec::bytes] = G.bytes - was[1]; was[0] = G.records; was[1] = G.bytes; /* (this frame's) */ if (G.home) { int left[2]; game_worldIn(G.home); memcpy(left, game_arLeft(), sizeof left); game_worldIn(nullptr); q[Rec::land] = left[0]; q[Rec::undrawn] = left[1]; } }
#endif
    HOLDS = sg_native_making() && (r.state == 1 || runWarm() || (G.home == nullptr && G.halls && G.whole <= 2));
    f.out[0] = f.t; f.out[1] = G.hour; f.out[2] = G.eye[2]; return goes;
}
double gameShare() { return G.home || G.halls ? G.mine[2] : 1; }
bool gameHolds() { return HOLDS; }
bool gameWhole() { return ALL_THERE; }
uint32_t gameIdle() { return G.home ? 0 : G.rests; }
std::string gameSays() {
    int left[3] = {}; if (G.home) { game_worldIn(G.home); memcpy(left, game_arLeft(), sizeof left); game_worldIn(nullptr); } /* (land still to be made, squares nothing draws) */ char b[1100]; const double* h = G.wx("horizon"); Kit* const sq = G.up("world.squares") ? G.up("world.squares")->kit : nullptr; /* (the streets' squares: draws, triangles, how many have a mesh of their own, how many are drawn from a joint) */ snprintf(b, sizeof b, "{\"hour\":%.2f,\"yaw\":%.3f,\"puffs\":%d,\"frames\":%u,\"records\":%u,\"bytes\":%u,\"read\":%u,\"layers\":%zu,\"standing\":%d,\"due\":%zu,\"materials\":%u,\"pictures\":%u,\"walls\":[%u,%u],\"city\":[%g,%g,%g,%g],\"coming\":[%g,%g,%g,%g,%g],\"squares\":[%d,%d,%d,%d],\"land\":[%d,%d,%d],\"photo\":[%u,%u,%d],\"lost\":%u,\"horizon\":[%.3f,%.3f,%.3f],\"worlds\":%u,\"lens\":[%.2f,%.0f],\"why\":\"%.200s\",\"run\":", G.hour, G.yaw, game_cloudsCount(G.puffs), G.frames, G.records, G.bytes, G.read, G.L.size(), int(std::count_if(G.L.begin(), G.L.end(), [](const auto& l) { return l.windy; })), G.due.size(), G.host.materials, G.host.pictures, G.host.walls, G.host.plain, G.told_[0], G.told_[1], G.told_[2], G.told_[3], G.told_[4], G.told_[5], G.told_[6], G.told_[7], G.told_[8], sq ? game_shDrawn(sq, 0) : -1, sq ? game_shDrawn(sq, 1) : -1, sq ? game_shJoints(sq, 5) : -1, sq ? game_shJoints(sq, 2) : -1, left[0], left[1], left[2], G.close_.puts, G.close_.lost, G.close_.N, G.host.lost + G.lost, h[0], h[1], h[2], G.worlds, G.lens[0], G.lens[1], G.why.c_str()); __android_log_write(ANDROID_LOG_INFO, "SkyFrame", ("more {\"busy\":" + std::to_string(BUSY_NOW) + "," + runMore() + "}").c_str()); /* (.._print cuts a line at 1,024) */ return b + runSays(false) + "}";
}
