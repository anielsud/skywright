#include "figure.h"
#include "hooks.h"
#include <algorithm>
#include <map>
#include <math.h>
#include <stdio.h>
#include <string.h>
typedef uint8_t u8; typedef int8_t i8; typedef uint16_t u16; typedef uint32_t u32; typedef int32_t i32; typedef uintptr_t uptr;
#include "../../../kern/build/seen.h"
#include "../../../kern/cabinJob.h"
namespace build { struct Vehicle; struct Album; struct Show; struct Want { i32 array, at, bytes; }; struct Wants { i32 n; const Want* w; }; struct Asks { i32 n; const void* at; }; struct Sheet { i32 pic, kind, rep, srgb, fine, tint; char file[20]; double sx, sy, ox, oy; }; struct ViewGot { double eye[3], clear; i32 los, shut, buried, nLin; const i32 *lin, *in, *nIn; };
struct Worn { double M[16]; const float *pos, *nrm; const u32* ix; const u16* si; const float* sw; const i32* bones; i32 n, ni, nb, part; }; struct Met { double t; i32 node, part; double at[3], n[3]; }; struct Soup { i32 n; float* p; u8* how; i32* node; }; struct Solid { const float* P; const void* ix; i32 nv, ni, w; }; } // (kern/build: model.h, shop.h, views.h, cabinlit.h, tree.h)
struct Yard; struct Other; struct Folk; struct Folks; struct Walker; struct Kit; struct OnePlace; struct Hold; struct Panes; struct Figures; struct Vessel; struct Nav; struct Aboard; struct Displays; struct Dials;
struct FLent { const float *pos, *nrm; const u32* ix; const u16* si; const float* sw; const double* bones; i32 n, ni, nb; }; struct Kept { u32 id; i32 users; u8 state, warm, due, pinned; i32 pace; }; struct Body { double d, n, number, np, parts, len; }; // (kern/folk/folk.h Lent, stage.h, outing.h)
using build::Vehicle; using build::Album; using build::Show;
extern "C" {
void works_xareset(); void* works_xaalloc(u32); void* works_xhalloc(u32); void works_xhfree(void*); void works_penFresh(int); void works_penBegin(void*); double* works_penTape(void*); void works_penIs(void*, int order, int bits, int casts); void works_penMat(void*, int m, u32 id); void works_penDrop(void*); void works_penPark(void*, int on);
int works_modelOpen(const u8*); void works_liveRest(const double*, int n, int pitch, int roll); void works_shopWords(const char*, int n); int works_defsGiven(const double*, int n); void works_linesGiven(const double*, int n); void works_tandemGiven(const double*, const double*, int n); void works_conesGiven(const double*, int n); void works_linearGiven(const double*);
void works_schemeGiven(int word, int layers, int finishes, int roundels, const double*); Vehicle* works_vehicleNew(int livery); const build::Wants* works_modelWants(int word, int detail); int works_modelGiven(int word, int detail, const build::Want*, const u8* const*, int n); void works_partPaints(int word, int detail, int colour); int works_vehiclePart(Vehicle*, int word, int detail, int colour, const double* at, int parent, int mirror); void works_vehicleGap(Vehicle*);
void works_vehicleJoin(Vehicle*, int, int); void works_vehicleFit(Vehicle*, int, int); void works_vehicleClear(Vehicle*, int, int); void works_vehicleSeats(Vehicle*, int, int); void works_vehicleLooks(Vehicle*, int, int); const build::Asks* works_paintsAsked(int); void works_vehicleEnd(Vehicle*);
int works_vehicleCount(const Vehicle*, int what); int works_livePanels(const Vehicle*); const double* works_liveGlass(const Vehicle*, int k); void works_pictureTold(int k, u32 how, int flip, int srgb, int mips, const double* m); int works_pictureNew(int channel, int neutral); const build::Sheet* works_pictureSheet(int k);
int works_sitters(const Vehicle*); const double* works_sitterAt(const Vehicle*, int q); int works_sitterLen(const Vehicle*, int q); void works_sitterSlid(Vehicle*, int q, double dz, double dy); const double* works_sitterGrips(const Vehicle*, int q);
const double* works_vehiclePlaced(const Vehicle*, int node); lit::Job* works_vehicleCabin(Vehicle*, const build::Worn*, int nw, const double* bones, int nb, const float* dirs, int nd); const i32* works_vehicleGlow(Vehicle*, lit::Job*); void works_pictureLight(int pic, const float*, int w, int h, int ws, int wt, const double* m); int works_vehicleLit(Vehicle*, const lit::Job*); int works_cabinSizes(int);
void works_vehicleDrawn(Vehicle*, double err, int fittings, int lump); const double* works_vehicleBox(const Vehicle*, int part); const build::Solid* works_vehicleSolid(const Vehicle*, int node); const double* works_hudBoxes(const Vehicle*, int node); const build::About* works_vehicleAbout(const Vehicle*, const build::Flown*, const double* strips, int atOnce); const double* works_vehicleLamps(const Vehicle*, int kind);
const u8* works_vehicleOutline(const Vehicle*, const i32* gone, int n, double* box); void works_vehicleOpened(Vehicle*, const i32* lin, const i32* nIn, const i32* in, int n, int on); const build::ViewGot* works_vehicleView(const Vehicle*, const double* d, const i32* n, const float* extra, const u8* how, const i32* hidden);
Album* works_albumNew(); u32 works_albumRoom(Album*, int pic, int w, int h); int works_albumSweep(Album*); u32 works_albumHas(Album*, int pic); void works_albumFree(Album*);
Show* works_showNew(Vehicle*, Album*, int room, int hot, int fine); int works_showFrame(Show*, build::Seen*); const i32* works_showAsks(const Show*); void works_showLate(Show*, int k); const i32* works_showMats(Vehicle*, int hot, int fine, int layers); void works_showScheme(Show*, int art, int n, const float*); void works_showLamps(Show*, int n, const float* pos, const float* col, const float* lam); int works_showKnots(Show*, int k); const i32* works_showCounts(const Show*); void works_showFine(Show*, int fine); void works_showFree(Show*);
void folk_xareset(); void folk_penFresh(int); double* folk_penTape(void*); void folk_penIs(void*, int, int, int); void folk_penMat(void*, int, u32); void folk_penDrop(void*); void folk_penPark(void*, int on); int folk_fkOpen(const u8*); void folk_fkWords(const i32*, int n); const char* folk_fkNames(int k); Folk* folk_fkSeat(const double*); const double* folk_fkAsk(const Folk*); const FLent* folk_fkLent(const Folk*, const double* M); void folk_fkLit(Folk*, const u16*, const i8*);
Folks* folk_fkShow(); double* folk_fkHere(Folks*, int n); const double* folk_fkFrame(Folks*, int n, double, double, double, double px, double most, double, double, double, double baked); const float* folk_fkTris(const Folk*, int lv, const double* M, i32* n); void folk_fkBlind(Folk*, int); int folk_fkCoats(const Folk*); void folk_fkHide(Folks*); void folk_fkFree(Folk*);
void cabin_threadBegin(); void cabin_plan(lit::Job*); void cabin_bake(lit::Job*); void cabin_xareset(); void cabin_atrim();
void game_xareset(); void* game_xhalloc(u32); void game_xhfree(void*); void game_worldIn(OnePlace*); void game_penBegin(void*); double* game_penTape(void*); const char* game_wxNames();
const uptr* game_parkRows(int n); void game_parkStep(Yard*, Vessel*, Aboard*, double dt); void game_vsTurn(Vessel*, double* d, const i32* n, const double* g, double dt); const double* game_roomKey(double hour, const double* mid, double asSun, double rest); void works_showKey(Show*, const double*); const double* works_showStand(Show*, double colour, int finish, double metal, double rough, int nv, int ni, const float* P, const float* N, const float* U, const u32* ix, const double* at); // (kern/parked.h, knots.h)
const Body* game_ogBody(Flying*); const Body* game_otBody(Other*); void game_otWears(Other*, Vessel*, Aboard*, Nav*); void game_ogWears(Flying*, Vessel*, Nav*, Aboard*, Displays*, int looks, void* berths, const char* names, int len); int game_ogSeat(const Flying*); int game_ogLeft(const Flying*);
const uptr* game_vsFlown(double* d, const i32* n, const i32* who, int parts); Vessel* game_vsNew(void* V, int works, const build::About*, const i32* who, int np, int nTop, double* d, const i32* n, const i32* crew, int nc, int across, int floats, u32 dice); void game_vsWith(Vessel*, int glows, double len, const float* lampOn, int n); void game_vsSeen(Vessel*, double* d, const i32* n, double dt); int game_vsHang(Vessel*, int node, const double* m, const double* colour, int flame, int k); void* game_vsAt(Vessel*, int);  const build::Soup* works_vehicleSoup(const Vehicle*, const double* c, double R); void game_vsNear(Vessel*, int); void game_vsSore(Vessel*, int); void game_vsLists(Vessel*, int); int game_vsPart(const Vessel*, int); void game_vsEnd(Vessel*); void game_vsPlace(Vessel*); void game_craftPut(void* C, int node, const double* m, int away);
int game_nvKind(double* d, const i32* n); int game_nvSize(); void game_nvNew(Nav*, const double*, int n, int spot, double nose, int kind); const float* game_nvOn(const Nav*); int game_wxDusk(const Weather*);
Aboard* game_abNew(double far, double radius); void game_abCrew(Aboard*, void* craft, const double*, int n); void game_abHow(Aboard*, int lod, int own); double* game_abAt(Aboard*, int); int game_abNear(Aboard*, double, double, double); void game_abEnd(Aboard*);
void game_cpBegin(Dials*, const double* rest, int n); Panes* game_panesNew(int w, int h, int n, const char* names, const double*); const u8* game_panesPicture(const Panes*); void game_panesRest(Panes*, const Dials*); void game_panesEnd(Panes*); Figures* game_figuresNew(); int game_figuresStep(Figures*, const Dials*, i32* out);
Displays* game_dsNew(const i8* kinds, int n, double north); int game_dsGlass(Displays*, Panes*); int game_dsHud(Displays*, Figures*); void* game_dsAt(Displays*, int); void game_dsEnd(Displays*);
double* game_seatFrames(const double*, int n); double* game_seatNames(const double*, int n, double z0, double z1);
void game_hudClear(void*); void game_hudGlass(void*, const float* P, int nv, const u16* ix, int ni, const float* boxes, Figures*); double* game_hudSeen(void*); double* game_shadeSeen(void*); u8* game_shadePic(void*, int any); int game_shadeFrame(void*);
int game_stageAsk(Stage*, int layer, int m, int twins, int sure); const Kept* game_stageKept(const Stage*); void game_stageLet(Stage*, int f); int game_stageCasts(const Stage*, int layer); const char* game_stageName(int what, int i);
}
extern "C" { Folk* folk_fkNew(int kind, int ctl, int seed, const double* over, int stands, const double* seat); const double* folk_fkWornBy(const Folk*); double* folk_fkBones(Folk*); Walker* game_afNew(double folk, double* bones, double thigh, double shin, double floorY, double top, double tall); void game_afEnd(void*); void game_afRoot(const Walker*, double* m); void game_abHide(Aboard*, int k, int hidden); Folk* folk_fkStruck(); void game_flFigure(Fallers*, int k, double folk, double* bones, double thigh, double shin, double floorY, double top); double game_flDown(const Fallers*, int i, double* m); }
FigHost figHost;
enum { FLAME = 1, BULB = 3, DISC = 4, LIVE = 5, HUD = 6 }; enum { MORE = 1, ASKS = 2 }; enum { FILE_ = 1 }; enum { SEATED, NOSE, RIDER, GLASS_NOSE }; enum { ORDER = 8 }; // (kern/build/drawn.h SOLO_*; show.h frame; shop.h Sheet; seats.h Asked; where a vehicle comes in the picture)
enum { EYE = 0, EYES_NOW = 6, SEAT_Z = 11, SEAT_Y, CTL = 14, VERTS = 19, BARS = 5 }; // (kern/folk/folk.h fkAsk)
enum { DEF_CAT = 1, DEF_EYE = 7, FUSELAGE = 0, COCKPIT = 1, PART = 16, SIDE = 96 }; // (src/shop.js DEF; designs.cpp's rows; softShadow.h)
static const double KEY_AS_SUN = 1, KEY_REST = 4.5; // (src/hangarFloor.js HANGAR_LOOK)
static const u32 LINEAR_MIPS = 5 | 8, ANISO = 1u << 10; // (pen.h: samplers)
static const char* const WHOLE[] = { "vehicle_low", "vehicle_low_blend", "vehicle_low_a", "vehicle_low_clip", "vehicle_lamp_low", "vehicle_low_l0", "vehicle_low_l8", "vehicle_low_blend_l0", "vehicle_low_clip_l0", "vehicle_low_add_l0", "vehicle_lean_px", "vehicle_lean_cc", "vehicle_lean_skin", "vehicle_lean_grime", "vehicle_lean_e1", "vehicle_lean_e2", "vehicle_lean_e3", "vehicle_lean_glass", "vehicle_lean_rmap", "vehicle_lean_decal", "vehicle_lean_unlit", "vehicle_lean_skin_r", "vehicle_lean_skin_w", "vehicle_lean_grime_w", "vehicle_lean_e1_w", "vehicle_lean_e2_w", "vehicle_lean_e3_w", "vehicle_lean_heat", "vehicle_low_fin" };
static const char* const COATS[] = { "crew_low", "crew_low_glass", "crew_low_gold", "crew_low_clear" }; // (by fkCoats' bits)
template <class T> static T* on(std::vector<T>& v) { return v.data(); }

// ---- what every vehicle is made of: the two files
static struct Shop {
    std::map<std::string, std::pair<const u8*, u32>> P; const u8* models = nullptr; size_t nm = 0; std::map<std::string, int> word; std::vector<const char*> words; std::map<int, int> def; int each = 0; std::map<std::string, int> art; std::map<int, std::string> named; std::vector<char> told; bool open = false;
    template <class T> const T* piece(const char* k) const { const auto i = P.find(k); return i == P.end() ? nullptr : (const T*)i->second.first; }
    template <class T> int many(const char* k) const { const auto i = P.find(k); return i == P.end() ? 0 : int(i->second.second / sizeof(T)); }
    int at(const std::string& s) const { const auto i = word.find(s); return i == word.end() ? -1 : i->second; }
    bool is(double w, const char* s) const { return w >= 0 && size_t(w) < words.size() && !strcmp(words[size_t(w)], s); }
    double of(int w, int col) const { const auto i = def.find(w); return i == def.end() ? NAN : piece<double>("defs")[i->second * each + col]; }
    struct Scheme { i32 word, layers, finishes, roundels, rules, nRules, floats, art; char name[16]; };
    const Scheme* scheme(const char* id) const { const Scheme* S = piece<Scheme>("schemes"); for (int k = 0; k < many<Scheme>("schemes"); k++) if (*id && !strncmp(S[k].name, id, 16)) return S + k; return nullptr; }
} T;
std::string figOpen(const void* vehicles, size_t nv, const void* models, size_t nm) {
    const u8* b = (const u8*)vehicles; const auto whole = [&](size_t at) { i32 v; memcpy(&v, b + at, 4); return v; }; if (nv < 16 || memcmp(b, "SKYV", 4) || whole(4) != 1) return "vehicles.bin is not this app's";
    for (int k = 0; k < whole(8); k++) { const size_t o = 16 + size_t(k) * 16; char name[9] = {}; memcpy(name, b + o, 8); if (size_t(whole(o + 8)) + size_t(whole(o + 12)) > nv) return "vehicles.bin is cut short"; T.P[name] = { b + whole(o + 8), u32(whole(o + 12)) }; }
    for (const char* k : { "table", "words", "sizes", "defs", "rest", "line", "wide", "high", "cones", "linear", "dirs", "people", "schemes", "rules", "layers", "motors", "dials", "stock" }) if (!T.P.count(k)) return std::string("vehicles.bin has no ") + k;
    T.models = (const u8*)models; T.nm = nm; const i32* z = T.piece<i32>("sizes"); const char* w = T.piece<char>("words"); for (int k = 0; k < z[0]; k++) { T.word[w] = k; T.words.push_back(w); w += strlen(w) + 1; }
    if (!works_modelOpen(T.piece<u8>("table"))) return "not a table of parts"; works_xareset(); works_liveRest(T.piece<double>("rest"), T.many<double>("rest"), z[2], z[3]); works_shopWords(T.piece<char>("words"), z[0]); T.each = T.many<double>("defs") / z[1]; if (works_defsGiven(T.piece<double>("defs"), z[1]) != T.each * 8) return "the parts' definitions are not this app's";
    for (int k = 0; k < z[1]; k++) T.def[int(T.piece<double>("defs")[k * T.each])] = k; works_linesGiven(T.piece<double>("line"), T.many<double>("line") / 2); works_tandemGiven(T.piece<double>("wide"), T.piece<double>("high"), 301); works_conesGiven(T.piece<double>("cones"), T.many<double>("cones") / 3); works_xareset(); works_linearGiven(T.piece<double>("linear"));
    folk_xareset(); if (!folk_fkOpen(T.piece<u8>("people"))) return "the people's file is not this app's"; std::map<std::string, int> at; { std::string s; int i = 0; for (const char* p = folk_fkNames(0);; p++) { if (*p && *p != ' ') { s += *p; continue; } if (!s.empty()) at[s] = i++; s.clear(); if (!*p) break; } }
    std::vector<i32> to; for (const char* s : T.words) { const auto i = at.find(s); to.push_back(i == at.end() ? -1 : i->second); } folk_xareset(); folk_fkWords(on(to), int(to.size())); works_penFresh(0); folk_penFresh(0); T.told.assign(size_t(T.many<Shop::Scheme>("schemes")), 0); T.open = true; return "";
}

// ---- one
typedef std::vector<double> Nums;
static void times(const double* a, const double* b, double* o) { double r[16]; for (int c = 0; c < 4; c++) for (int k = 0; k < 4; k++) r[c * 4 + k] = a[k] * b[c * 4] + a[4 + k] * b[c * 4 + 1] + a[8 + k] * b[c * 4 + 2] + a[12 + k] * b[c * 4 + 3]; memcpy(o, r, sizeof r); }
struct Figure {
    Vehicle* V = nullptr; Album* album = nullptr; Show* show = nullptr; Vessel* S = nullptr; Nav* nav = nullptr; Aboard* aboard = nullptr; Displays* screens = nullptr; Folks* folks = nullptr; double* berths = nullptr; int nLamps = 0, nLayers = 0, seat = -1, tier = 0; bool away = false, near = true, shown = false, retracts = false; double radius = 2; Flying* F = nullptr; bool other = false; std::vector<Figure*> with; Stage* stage = nullptr; /* (other: another player's; with: those seen beside one's own; stage: whose materials it has) */
    struct One { Folk* f; int part, seat, node, kind, role; bool bars; Nums ask, grips; }; std::vector<One> crew; Folk* outer = nullptr; Walker* walker = nullptr; bool about = false, empty = false; /* (who got out of it; empty: and is in another now) */ Fallers* struck = nullptr; std::vector<Folk*> hurt; /* (the crowd's, knocked over) */ std::vector<i32> who; // (who: which part of the design each that flies is)
    std::vector<i32> map; int floats = 0; std::vector<Nums> built; bool quick = false, posed = false, windy = false; /* (posed: for a picture; windy: made for the wind tunnel, whose numbers move it) */ std::string scheme; struct Glass { int pic, w, h; Panes* p; u32 id; }; std::vector<Glass> glass; struct Hud_ { int node; Figures* says; }; std::vector<Hud_> huds; std::vector<int> asked; std::vector<build::Alone> solo; std::vector<i32> tops;
    struct Seat { int part = -1, one = -1, role = 1, kind = 0; bool bike = false, noSeat = false, glassNose = false, jet = false; double eye[3] = {}, fwd[3] = {}, up[3] = {}, q[4] = {}, s = 1, clear0 = 0, clear = 0, rest[3] = {}, live[16] = {}, near = 0, sway = 0; std::vector<i32> lin, nIn, in; std::string name; }; std::vector<Seat> seats;
    uint32_t pictures = 0, dark = 0; double ms = 0; std::vector<char> arms; /* (a stand's pieces: which are its swing arm's; as they are made: built) */
    build::Seen& seen() const { return *(build::Seen*)game_vsAt(S, 0); } int flying(int part) const { for (size_t k = 0; k < who.size(); k++) if (who[k] == part) return int(k); return -1; }
    bool aboardNow(size_t k) const { return ((const i32*)sits(k))[1] != 0 && !((about || empty) && k == 0); } // (in their seat, and it is still there: the first is out while there is someone about on foot)
    const double* sits(size_t k) const { return (const double*)game_vsAt(S, 2) + k * 17; } // (vessel.h Who: its node, whether it is there; then its place)

    // its pictures: a file's, a panel's screens; or a dark one
    bool give(int k) {
        for (Glass& g : glass) if (g.pic == k) { works_penBegin(album); g.id = works_albumRoom(album, k, g.w, g.h); send(works_penTape(album)); if (g.id && figHost.texels) { figHost.texels(g.id, 0, g.w, g.h, game_panesPicture(g.p)); figHost.mips(g.id); } return true; }
        Pixels P; if (!read(k, P)) { dark++; return false; } works_penBegin(album); const u32 id = works_albumRoom(album, k, P.w, P.h); send(works_penTape(album)); if (id) { figHost.texels(id, 0, P.w, P.h, P.px.data()); if (P.w > 1 || P.h > 1) figHost.mips(id); pictures++; } return true;
    }
    static bool read(int k, Pixels& P) { if (!figHost.picture) return false; const auto n = T.named.find(k); if (n != T.named.end()) return figHost.picture(n->second.c_str(), P); const build::Sheet* s = works_pictureSheet(k); return s && s->kind == FILE_ && figHost.picture(std::string(s->file, strnlen(s->file, sizeof s->file)).c_str(), P); }
    static void send(const double* t) { if (t && t[2] > 0 && figHost.tape) figHost.tape(t); }

    // ---- made
    bool build(const double* p, int n, const Shop::Scheme* L, std::string& why, bool quick = false, bool small = true) {
        if (L) { char& t = T.told[size_t(L - T.piece<Shop::Scheme>("schemes"))]; if (!t) { t = 1; works_xareset(); works_schemeGiven(L->word, L->layers, L->finishes, L->roundels, T.piece<double>("rules") + L->rules); } } V = works_vehicleNew(L ? L->word : -1);
        for (int i = 0; i < n; i++, p += PART) {
            const char* id = (const char*)uptr(p[0]); const int w = T.at(id); works_xareset(); const build::Wants W = *works_modelWants(w, 2); if (W.n) { std::vector<build::Want> want(W.w, W.w + W.n); std::vector<const u8*> at; for (auto& q : want) { if (size_t(q.at) + size_t(q.bytes) > T.nm) { why = "the parts' shapes are cut short"; return false; } at.push_back(T.models + q.at); } if (!works_modelGiven(w, 2, want.data(), at.data(), W.n)) { why = std::string("the model of part ") + id + " is broken"; return false; } }
            const int colour = i32(p[9]); works_xareset(); works_partPaints(w, 2, colour); works_xareset(); double a[10]; memcpy(a, p + 1, 56); for (int k = 0; k < 3; k++) a[7 + k] = p[11 + k] == p[11 + k] ? p[11 + k] : 1; if (works_vehiclePart(V, w, 2, colour, a, int(p[10]), p[8] != 0) < 0) works_vehicleGap(V);
        }
        for (auto step : { works_vehicleJoin, works_vehicleFit, works_vehicleClear, works_vehicleSeats, works_vehicleLooks }) { works_xareset(); step(V, quick, !quick && small); } works_xareset(); if (works_paintsAsked(1)->n) { why = "a paint nobody knows"; return false; } return true;
    }
    void screensMade() {
        for (int k = 0; k < works_livePanels(V); k++) {
            works_xareset(); const double* g = works_liveGlass(V, k); if (!g) continue; const int n = int(g[3]); std::string names; Nums d; for (int i = 0; i < n; i++) { const double* q = g + 4 + i * 6; names += T.words[size_t(q[0])]; names += '\0'; if (q[1] > 0) names += T.words[size_t(q[1])]; names += '\0'; d.insert(d.end(), { q[2], q[3], q[4], q[5] }); }
            Glass G{ int(g[0]), int(g[1]), int(g[2]), nullptr, 0 }; game_xareset(); G.p = game_panesNew(G.w, G.h, n, names.data(), d.data()); if (!G.p) continue; game_xareset(); game_panesRest(G.p, dials()); static const double AS_IS[9] = { 1, 0, 0, 0, 1, 0, 0, 0, 1 }; works_pictureTold(G.pic, LINEAR_MIPS | ANISO, 0, 1, 1, AS_IS); glass.push_back(G);
        }
    }
    static Dials* dials() { static std::vector<double> D(512); game_cpBegin((Dials*)D.data(), T.piece<double>("dials"), T.many<double>("dials")); return (Dials*)D.data(); } // (at rest)
    void crewed() {
        for (int q = 0; q < works_sitters(V); q++) {
            const double* r = works_sitterAt(V, q); folk_xareset(); One c{ folk_fkSeat(r), int(r[0]), int(r[1]), int(r[8]), int(r[2]), int(r[5]), false, {}, {} }; const double* a = folk_fkAsk(c.f); c.ask.assign(a, a + 22); c.bars = c.ask[CTL] == BARS; works_xareset(); works_sitterSlid(V, q, c.ask[SEAT_Z], c.ask[SEAT_Y]); works_xareset(); const double* g = works_sitterGrips(V, q); c.grips.assign(g, g + 9); crew.push_back(c);
        }
    }
    // its cabins lit, its people in them (src/shop.js light)
    void light() {
        works_xareset(); folk_xareset(); std::vector<build::Worn> W; Nums at; std::vector<std::vector<i32>> bones; for (One& c : crew) { const FLent L = *folk_fkLent(c.f, works_vehiclePlaced(V, c.node)); build::Worn w{}; memcpy(w.M, works_vehiclePlaced(V, c.node), 128); w.pos = L.pos; w.nrm = L.nrm; w.ix = L.ix; w.si = L.si; w.sw = L.sw; w.n = L.n; w.ni = L.ni; w.nb = L.nb; w.part = c.part; bones.emplace_back(); for (int i = 0; i < L.nb; i++) bones.back().push_back(i32(at.size() / 3) + i); at.insert(at.end(), L.bones, L.bones + L.nb * 3); W.push_back(w); }
        for (size_t k = 0; k < W.size(); k++) W[k].bones = bones[k].data(); lit::Job* J = works_vehicleCabin(V, W.data(), int(W.size()), at.data(), int(at.size() / 3), T.piece<float>("dirs"), 48); if (!J->no) return; { static bool begun = false; if (!begun) cabin_threadBegin(); begun = true; } cabin_xareset(); cabin_plan(J);
        for (;;) { const i32* q = works_vehicleGlow(V, J); if (!q[0]) break; const std::vector<i32> L(q + 1, q + 1 + q[0]); for (i32 k : L) shines(k); } cabin_bake(J); works_vehicleLit(V, J); const int first = works_cabinSizes(4); for (size_t i = 0; i < crew.size(); i++) if (const lit::Mesh& m = J->m[size_t(first) + i]; m.L) { folk_xareset(); folk_fkLit(crew[i].f, m.L, m.S); } cabin_xareset(); cabin_atrim(); /* (its memory given back, but not the thread's share in it: memEnd is for a thread that ends) */
    }
    // what a picture gives off: how bright it is, at 256 across at most (src/cabinLight.js texLight)
    void shines(int k) {
        Pixels P; const u8* px = nullptr; int w = 0, h = 0, wrap = 0, flip = 0; double m[6] = { 1, 0, 0, 1, 0, 0 }; for (Glass& g : glass) if (g.pic == k) { px = game_panesPicture(g.p); w = g.w; h = g.h; }
        if (!px && read(k, P)) { px = P.px.data(); w = P.w; h = P.h; flip = 4; if (const build::Sheet* s = works_pictureSheet(k)) { wrap = s->rep; m[0] = s->sx; m[3] = s->sy; m[4] = s->ox; m[5] = s->oy; } } if (!px) { works_pictureLight(k, nullptr, 0, 0, 0, 0, m); return; }
        const int W = std::min(256, w), H = std::min(256, h); std::vector<float> L(size_t(W) * size_t(H)); const double* lin = T.piece<double>("linear"); for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) { const int x0 = x * w / W, x1 = std::max(x0 + 1, (x + 1) * w / W), y0 = y * h / H, y1 = std::max(y0 + 1, (y + 1) * h / H); double s = 0; for (int b = y0; b < y1; b++) for (int a = x0; a < x1; a++) { const u8* c = px + (size_t(b) * size_t(w) + size_t(a)) * 4; s += 0.2126 * lin[c[0]] + 0.7152 * lin[c[1]] + 0.0722 * lin[c[2]]; } L[size_t(y) * size_t(W) + size_t(x)] = float(s / ((x1 - x0) * (y1 - y0))); }
        works_pictureLight(k, L.data(), W, H, wrap & 1, (wrap >> 1 & 1) + flip, m);
    }
    void lamps(const Body& B, const Weather* W) {
        const int kind = game_nvKind((double*)uptr(B.d), (const i32*)uptr(B.n)); works_xareset(); const double* L = works_vehicleLamps(V, kind); const int n = std::min(24, int(L[0])); const double nose = L[1] != 0 ? L[4] : NAN; Nums D; std::vector<float> pos, col, lam;
        for (int i = 0; i < n; i++) { const double* q = L + 8 + i * 14; D.insert(D.end(), { q[0], double(q[12] >= 0 ? flying(int(q[12])) : -1), q[1], q[2], q[3], q[4], q[5], q[6], q[10], q[7], q[8], q[9] }); for (int k = 0; k < 3; k++) { pos.push_back(float(q[1 + k])); col.push_back(float(q[7 + k])); } col.push_back(1); lam.insert(lam.end(), { float(q[0]), float(q[10]), float(q[11]), float(q[13] == q[13] ? q[13] : 0), float(q[4]), float(q[5]), float(q[6]), 0 }); }
        nLamps = n; const u32 z = u32(game_nvSize()); nav = (Nav*)game_xhalloc(z); memset((void*)nav, 0, z); game_xareset(); game_nvNew(nav, D.data(), n, game_wxDusk(W), nose, kind); const float* lit = game_nvOn(nav); for (int i = 0; i < n; i++) col[size_t(i) * 4 + 3] = lit[i]; if (n) { works_xareset(); works_showLamps(show, n, pos.data(), col.data(), lam.data()); }
    }
    void vessel(const Body& B) {
        double* d = (double*)uptr(B.d); const i32* n = (const i32*)uptr(B.n); game_xareset(); works_xareset(); const uptr* f = game_vsFlown(d, n, who.data(), int(B.parts)); const build::About* A = works_vehicleAbout(V, (const build::Flown*)f[0], (const double*)f[1], 0); solo.assign(A->solo, A->solo + A->nSolo); tops.assign(A->top, A->top + A->nTop);
        std::vector<i32> nodes; for (One& c : crew) nodes.push_back(c.node); const int across = std::max(1, std::min(256, A->nRow * 2)), rows = std::max(1, A->M ? A->M->nR : A->nRow * 2); if (A->M) map.assign(A->M->map, A->M->map + works_vehicleCount(V, 1));
        S = game_vsNew(V, 0, A, who.data(), int(who.size()), int(B.parts), d, n, nodes.data(), int(nodes.size()), across, across * 16 * ((rows + across - 1) / across), 0x9e3779b9u); const auto to = [&](int k) { return k >= 0 && size_t(k) < map.size() ? map[size_t(k)] : -1; };
        for (size_t k = 0; k < who.size(); k++) for (size_t i = 0; i < solo.size(); i++) { if (solo[i].what != FLAME || solo[i].part != who[k]) continue; works_xareset(); const int up = works_showKnots(show, int(i)); static const double GLOW[4] = { 3.2, 1.5, 2.2, 0 }; if (up >= 0) { knots++; game_xareset(); game_vsHang(S, to(up), nullptr, GLOW, int(i), int(k)); } } // (shock diamonds)
        seated();
    }
    // its people told to who poses them (kern/aboard.h)
    void seated() {
        const auto to = [&](int k) { return k >= 0 && size_t(k) < map.size() ? map[size_t(k)] : -1; }; if (void* C = game_vsAt(S, 3)) { Nums D; for (One& c : crew) { D.insert(D.end(), { double(uptr(c.f)), double(to(c.node)), double(c.bars), c.grips[0] }); for (int i = 0; i < 2; i++) { const double* g = &c.grips[size_t(1 + i * 4)]; if (i < c.grips[0]) { const int part = partOf(int(g[0])); D.insert(D.end(), { double(to(int(g[0]))), double(part < 0 ? -1 : to(tops[size_t(part)])), g[1], g[2], g[3] }); } else D.insert(D.end(), { -1, -1, 0, 0, 0 }); } } D.push_back(0); aboard = game_abNew(40 + radius * 1.2, radius); game_abCrew(aboard, C, D.data(), int(crew.size())); game_abHow(aboard, 1, 1); }
    }
    // the scheme over its paint (its picture: livery-<id>.webp)
    void painted(const Shop::Scheme* L, const std::string& id) {
        if (L) { int art = 0; nLayers = L->layers; if (L->art) { auto i = T.art.find(id); if (i == T.art.end()) { static const double FLIPPED[9] = { 1, 0, 0, 0, -1, 0, 0, 1, 1 }; const int k = works_pictureNew(0, 0); works_xareset(); works_pictureTold(k, LINEAR_MIPS | ANISO, 1, 1, 1, FLIPPED); T.named[k] = "livery-" + id; i = T.art.insert({ id, k }).first; } art = i->second; } works_xareset(); works_showScheme(show, art, L->layers, T.piece<float>("layers") + L->floats); }
    }
    int knots = 0;
    int partOf(int node) const { int best = -1; for (size_t k = 0; k < tops.size(); k++) if (tops[k] >= 0 && tops[k] <= node && (best < 0 || tops[k] > tops[size_t(best)])) best = int(k); return best; } // (a part's nodes lie together, its top first)
    void shows(const Body& B) {
        for (size_t i = 0; i < solo.size(); i++) if (solo[i].what == HUD) { game_xareset(); Figures* G = game_figuresNew(); i32 out[12]; game_figuresStep(G, dials(), out); huds.push_back({ solo[i].node, G }); } bool any = !glass.empty(); for (auto& s : solo) any |= s.what >= LIVE && s.what <= HUD; if (!any) return;
        std::vector<i8> kinds; const i32* motors = T.piece<i32>("motors"); for (i32 k : who) { const int m = motors[size_t(T.def.at(ids[size_t(k)]))]; if (m > -2) kinds.push_back(i8(m)); } game_xareset(); screens = game_dsNew(kinds.data(), int(kinds.size()), 0); game_cpBegin((Dials*)screens, T.piece<double>("dials"), T.many<double>("dials")); for (Glass& g : glass) looks = game_dsGlass(screens, g.p); for (Hud_& h : huds) looks = game_dsHud(screens, h.says);
    }
    int looks = 0; std::vector<int> ids; // (each part of the design: its word)

    // ---- its seats' views (src/stations.js)
    void viewed() {
        std::vector<Seat> L; Nums A; const auto ask = [&](const Seat& s, double how, const double* m, const double* eye) { L.push_back(s); A.push_back(how); A.insert(A.end(), m, m + 16); A.insert(A.end(), eye, eye + 3); };
        for (size_t k = 0; k < who.size(); k++) {
            const int part = who[k], w = ids[size_t(part)]; bool any = false; for (size_t c = 0; c < crew.size(); c++) { One& o = crew[c]; if (o.part != part) continue; any = true; Seat s; s.part = part; s.one = int(c); s.bike = o.bars; s.role = T.is(o.role, "crew") ? 2 : T.is(o.role, "pilot") || !T.is(o.role, "crew") && (o.role < 0 || T.is(o.role, "")) ? 1 : 0; static const char* const K[] = { "airline", "driver", "space", "heli", "boat" }; for (int i = 0; i < 5; i++) if (T.is(o.kind, K[i])) s.kind = i + 1; s.jet = T.is(o.kind, "jet") || T.is(o.kind, "space"); memcpy(s.live, sits(c) + 1, 128); ask(s, o.bars ? RIDER : SEATED, s.live, &o.ask[EYE]); }
            if (!any && T.of(w, DEF_CAT) == COCKPIT && T.of(w, DEF_EYE) == T.of(w, DEF_EYE)) { Seat s; s.part = part; s.noSeat = true; s.glassNose = T.is(w, "ck_glassnose"); const double e[3] = { T.of(w, DEF_EYE), T.of(w, DEF_EYE + 1), T.of(w, DEF_EYE + 2) }; ask(s, GLASS_NOSE, works_vehiclePlaced(V, tops[size_t(part)]), e); }
        }
        if (L.empty()) { int body = who.empty() ? -1 : who[0]; for (i32 k : who) { const double c = T.of(ids[size_t(k)], DEF_CAT); if (c == FUSELAGE || c == COCKPIT) { body = k; break; } } if (body < 0) return; works_xareset(); double m[16] = {}; memcpy(m, works_vehicleBox(V, body), 48); const double e[3] = {}; Seat s; s.noSeat = true; ask(s, NOSE, m, e); }
        game_xareset(); { const double* f = game_seatFrames(A.data(), int(L.size())); for (Seat& s : L) { memcpy(s.eye, f, 24); memcpy(s.fwd, f + 3, 24); memcpy(s.up, f + 6, 24); memcpy(s.q, f + 9, 32); s.s = f[13]; s.clear0 = f[14]; f += 15; } }
        std::vector<std::vector<float>> people; std::vector<Nums> round; works_xareset(); Nums all(works_vehicleBox(V, -1), works_vehicleBox(V, -1) + 6); const auto join = [](Nums& a, const Nums& b) { for (size_t k = 0; k < 3; k++) { a[k] = std::min(a[k], b[k]); a[3 + k] = std::max(a[3 + k], b[3 + k]); } };
        for (size_t c = 0; c < crew.size(); c++) { folk_xareset(); i32 n[2] = {}; const float* p = folk_fkTris(crew[c].f, 1, sits(c) + 1, n); people.emplace_back(p, p + n[0] * 9); Nums b{ 1e300, 1e300, 1e300, -1e300, -1e300, -1e300 }; for (size_t i = 0; i < people.back().size(); i++) { const double v = people.back()[i]; b[i % 3] = std::min(b[i % 3], v); b[3 + i % 3] = std::max(b[3 + i % 3], v); } round.push_back(b); join(all, b); }
        for (Seat& s : L) {
            Nums box(6, 0.0); if (s.part >= 0) { works_xareset(); const double* b = works_vehicleBox(V, s.part); box.assign(b, b + 6); for (size_t c = 0; c < crew.size(); c++) if (crew[c].part == s.part) join(box, round[c]); } std::vector<float> extra; for (size_t c = 0; c < crew.size(); c++) if (int(c) != s.one) extra.insert(extra.end(), people[c].begin(), people[c].end()); const std::vector<u8> how(extra.size() / 9 + 1, 64);
            double d[23]; memcpy(d, s.eye, 24); memcpy(d + 3, s.fwd, 24); memcpy(d + 6, s.up, 24); d[9] = s.s; d[10] = s.clear0; memcpy(d + 11, box.data(), 48); memcpy(d + 17, all.data(), 48); const i32 n[4] = { 0, s.part >= 0, i32(extra.size() / 9), 0 }, none[1] = {}; works_xareset(); const build::ViewGot* g = works_vehicleView(V, d, n, extra.data(), how.data(), none);
            memcpy(s.eye, g->eye, 24); s.clear = g->clear; s.lin.assign(g->lin, g->lin + g->nLin); s.nIn.assign(g->nIn, g->nIn + g->nLin); int m = 0; for (i32 k : s.nIn) m += k; s.in.assign(g->in, g->in + m); if (s.one >= 0) { folk_xareset(); const double *e = folk_fkAsk(crew[size_t(s.one)].f) + EYES_NOW, *M = s.live; for (int k = 0; k < 3; k++) s.rest[k] = M[k] * e[0] + M[4 + k] * e[1] + M[8 + k] * e[2] + M[12 + k]; }
        }
        Nums N; for (Seat& s : L) N.insert(N.end(), { double(s.part < 0 ? -1 : flying(s.part)), double(s.role), double(s.kind), double(s.bike), double(s.noSeat), double(s.glassNose), s.eye[0], s.eye[1], s.eye[2], s.fwd[2], s.up[1], s.clear, s.s }); works_xareset(); const double* b = works_vehicleBox(V, -1); game_xareset(); const double* o = game_seatNames(N.data(), int(L.size()), b[2], b[5]); const size_t pilot = size_t(o[0]);
        static const char* const NAMES[] = { "Captain", "Driver", "Astronaut", "Pilot", "Helm", "Rider", "Nose camera", "Medic", "Passenger", "First officer", "Co-pilot", "Bomb aimer", "Tail gunner", "Belly gunner", "Nose gunner", "Top gunner", "Gunner" }; // (kern/seats.h CAPTAIN ..)
        for (size_t i = 0; i < L.size(); i++) { const double* q = o + 1 + i * 4; L[i].name = NAMES[size_t(q[0])]; if (q[1] != 0) L[i].name += " " + std::to_string(int(q[1])); L[i].near = q[2]; L[i].sway = q[3]; } std::rotate(L.begin(), L.begin() + long(pilot), L.begin() + long(pilot) + 1); seats = L;
        berths = (double*)game_xhalloc(u32(8 + L.size() * 38 * 8)); double* q = berths; *q++ = double(L.size()); for (Seat& s : L) { *q++ = s.part < 0 ? -1 : flying(s.part); *q++ = s.jet; *q++ = s.near; const auto put = [&](const double* v, int n) { memcpy(q, v, size_t(n) * 8); q += n; }; put(s.eye, 3); put(s.q, 4); put(s.up, 3); *q++ = s.one; *q++ = s.bike; put(s.eye, 3); put(s.rest, 3); *q++ = s.sway; put(s.live, 16); }
    }
    // looked out of seat k (-1: from outside): its own figure's head and body are not there, and a lining over its windows is out of the way
    void sit(int k) {
        if (k == seat) return; const auto open = [&](const Seat& s, bool is) { if (s.lin.empty()) return; works_xareset(); works_vehicleOpened(V, s.lin.data(), s.nIn.data(), s.in.data(), int(s.lin.size()), is); game_vsSore(S, s.part); game_vsLists(S, 9); };
        if (seat >= 0) { const Seat& s = seats[size_t(seat)]; open(s, false); if (s.one >= 0) folk_fkBlind(crew[size_t(s.one)].f, 0); } seat = k < int(seats.size()) ? k : -1; if (seat >= 0) { const Seat& s = seats[size_t(seat)]; open(s, true); if (s.one >= 0) folk_fkBlind(crew[size_t(s.one)].f, 1); }
    }
};
extern "C" double p_clock();
std::string figScheme(int stock, const char* w) {
    char id[17] = {}; if (stock >= 0) { if (stock < T.many<char>("stock") / 16) memcpy(id, T.piece<char>("stock") + stock * 16, 16); return id; } // (its words are the page's own JSON.stringify: one level, no spaces)
    const char* a = strstr(w ? w : "", "\"livery\":\""); if (!a) return ""; a += 10; const char* e = strchr(a, '"'); return e ? std::string(a, e) : "";
}
static Figure* made(Flying* F, const Body B, const double* p, int n, const std::string& id, const Weather* W, std::string& why) {
    if (!T.open) { why = "the vehicles' files are not in"; return nullptr; } const double t0 = p_clock(); game_worldIn(nullptr); Figure* f = new Figure; f->F = F; f->other = !F; const double* number = (const double*)uptr(B.number); for (int k = 0; k < int(B.np); k++) f->who.push_back(i32(number[k])); for (int i = 0; i < n; i++) f->ids.push_back(T.at((const char*)uptr(p[i * PART])));
    const Shop::Scheme* L = T.scheme(id.c_str()); if (!f->build(p, n, L, why)) { figEnd(f, nullptr); return nullptr; }
    f->screensMade(); f->crewed(); f->light(); works_xareset(); works_vehicleDrawn(f->V, 0.003, 1, 0); works_xareset(); { const double* b = works_vehicleBox(f->V, -1); const double x = b[3] - b[0], y = b[4] - b[1], z = b[5] - b[2]; f->radius = x >= 0 ? sqrt(x * x + y * y + z * z) / 2 : 2; }
    f->album = works_albumNew(); f->show = works_showNew(f->V, f->album, 0, 1, 1);
    f->painted(L, id);
    f->vessel(B); f->lamps(B, W); game_vsWith(f->S, 1, B.len, game_nvOn(f->nav), f->nLamps); game_xareset(); game_vsSeen(f->S, (double*)uptr(B.d), (const i32*)uptr(B.n), 0); if (!F) { f->ms = p_clock() - t0; return f; } f->shows(B); f->viewed();
    std::string names; for (auto& s : f->seats) { names += s.name; names += '\0'; } names += '\0'; hookFlown(f->V); game_xareset(); game_ogWears(F, f->S, f->nav, f->aboard, f->screens, f->looks, f->berths, names.data(), int(names.size())); f->ms = p_clock() - t0; return f;
}
Figure* figMake(Flying* F, const double* p, int n, const std::string& id, const Weather* W, std::string& why) { game_worldIn(nullptr); return made(F, *game_ogBody(F), p, n, id, W, why); }
Figure* figOther(Other* O, const double* p, int n, const std::string& id, const Weather* W, std::string& why) {
    game_worldIn(nullptr); const Body B = *game_otBody(O); std::vector<double> P(p, p + size_t(n) * PART); /* (the arena's: what follows takes it) */ Figure* f = made(nullptr, B, P.data(), n, id, W, why); if (f) game_otWears(O, f->S, f->aboard, f->nav); return f;
}
const std::vector<Figure*>& figOthers(const Figure* f) { return f->with; }
// (away: what it is drawn with stays, unseen, as one taken down can't be put up again; its kits remember what of it was seen)
static void away(Figure* o, bool on) { if (o->away == on || !o->shown) return; o->away = on; works_penPark(o->show, on); Figure::send(works_penTape(o->show)); folk_penPark(o->folks, on); Figure::send(folk_penTape(o->folks)); }
void figWith(Figure* f, Figure* o) { f->with.push_back(o); away(o, false); if (f->shown && f->stage) figShow(o, f->stage, f->tier); }
void figAway(Figure* f, Figure* o) { f->with.erase(std::remove(f->with.begin(), f->with.end(), o), f->with.end()); away(o, true); }
void figWithout(Figure* f, Figure* o) { if (f) f->with.erase(std::remove(f->with.begin(), f->with.end(), o), f->with.end()); if (o->shown && o->stage) figHide(o, o->stage); }
void figEnd(Figure* f, Flying* F) {
    if (!f) return; game_worldIn(nullptr); if (F) game_ogWears(F, nullptr, nullptr, nullptr, nullptr, 0, nullptr, nullptr, 0); if (F) hookFlown(nullptr); if (f->folks) folk_fkHide(f->folks);
    if (f->show) works_showFree(f->show); if (f->album) works_albumFree(f->album);
    if (f->aboard) game_abEnd(f->aboard); if (f->screens) game_dsEnd(f->screens); if (f->S) game_vsEnd(f->S); for (auto& g : f->glass) game_panesEnd(g.p); for (auto& h : f->huds) game_xhfree(h.says); if (f->nav) game_xhfree(f->nav); if (f->berths) game_xhfree(f->berths); for (auto& c : f->crew) folk_fkFree(c.f); if (f->walker) game_afEnd(f->walker); if (f->outer) folk_fkFree(f->outer); for (Folk* h : f->hurt) folk_fkFree(h); if (f->V) works_vehicleEnd(f->V); delete f;
}

void figTurn(Figure* to, Figure* from, Flying* F) {
    game_worldIn(nullptr); from->sit(-1); from->F = nullptr; from->other = from->empty = true; to->F = F; to->other = to->empty = false; for (Figure* o : from->with) if (o != to) to->with.push_back(o); from->with.clear(); to->with.push_back(from);
    std::swap(to->walker, from->walker); std::swap(to->outer, from->outer); std::swap(to->struck, from->struck); std::swap(to->hurt, from->hurt); to->about = from->about; from->about = false; hookFlown(to->V); /* (whoever is on foot, and those knocked over, go with the one that is flown) */
}

// ---- drawn
static int named(int what, const char* s) { for (int i = 0;; i++) { const char* n = game_stageName(what, i); if (!n) return -1; if (!strcmp(n, s)) return i; } }
void figFacts(const Figure* f, Stage*, int tier, signed char* facts) {
    std::vector<char> is(1024, 0); works_xareset(); const i32* m = works_showMats(f->V, 1, tier >= 2, f->nLayers); for (int k = 1; k <= m[0]; k++) is[size_t(m[k])] = 1; const auto on_ = [&](const char* n) { const int k = named(4, n); if (k >= 0) is[size_t(k)] = 1; }; if (f->knots) on_("vehicle_low_add_l0"); on_("vehicle_low_clip"); on_("vehicle_low_clip_l0"); /* (its gear may fold) */
    for (const char* n : WHOLE) { const int k = named(1, (std::string("veh:") + n).c_str()), o = named(4, n); if (k >= 0) facts[k] = o >= 0 && is[size_t(o)]; } int coats = 0; for (auto& c : f->crew) coats |= folk_fkCoats(c.f); for (int i = 0; i < 4; i++) { const int k = named(1, (std::string("crew:") + COATS[i]).c_str()); if (k >= 0 && !f->crew.empty()) facts[k] = coats >> i & 1; } if (const int k = named(1, "hud"); k >= 0) facts[k] = !f->huds.empty();
}
void (*figAfter)(Stage*, int, const Weather*) = nullptr;
void figShow(Figure* f, Stage* S, int tier, bool hangar, int only) {
    f->tier = tier; f->stage = S; for (Figure* o : f->with) figShow(o, S, tier); if (f->shown) return; /* (one that was taken out of the picture can't be shown again) */ const int root = named(0, hangar ? "hangar.designGroup" : "F.ac.root"), crew = named(0, hangar ? "hangar.crew" : "F.ac.crew"), bits = only ? only : hangar ? 1 | 16 : 1; /* (in the hangar: also in the floor's reflection) */ const auto ask = [&](int layer, const char* n) { const int m = named(4, n), k = game_stageAsk(S, layer, m, 1, 1); if (figHost.serve) figHost.serve(); if (k >= 0) f->asked.push_back(k); return std::pair<int, u32>(m, k >= 0 ? game_stageKept(S)[k].id : 0); };
    works_showFine(f->show, !hangar && tier >= 2); /* (its cabins' finish is a material only High has: below it, asked for, those pieces aren't drawn at all) */ works_penIs(f->show, ORDER, bits, only ? 0 : game_stageCasts(S, root)); for (const char* n : WHOLE) if (hangar ? strcmp(n, "vehicle_low_fin") && strcmp(n, "vehicle_lean_heat") : tier >= 2 || strcmp(n, "vehicle_low_fin")) { const auto q = ask(root, n); works_penMat(f->show, q.first, q.second); }
    folk_xareset(); f->folks = folk_fkShow(); folk_penIs(f->folks, ORDER, bits, only ? 0 : game_stageCasts(S, crew)); for (const char* n : COATS) { const auto q = ask(crew, n); folk_penMat(f->folks, q.first, q.second); } f->shown = true;
}
void figHide(Figure* f, Stage* S) {
    if (f) for (Figure* o : f->with) figHide(o, S);
    if (!f || !f->shown) return; f->shown = f->away = false; folk_penDrop(f->folks); Figure::send(folk_penTape(f->folks)); works_penDrop(f->show); Figure::send(works_penTape(f->show)); works_penDrop(f->album); Figure::send(works_penTape(f->album)); /* (what wears a material, before it) */
    for (int k : f->asked) { game_stageLet(S, k); if (figHost.serve) figHost.serve(); } f->asked.clear(); }
const double* figRoot(const Figure* f) { return f->seen().root; }
const void* figNav(const Figure* f) { return f->nLamps ? f->nav : nullptr; }
int figGlasses(const Figure* f) { return int(f->huds.size()); }
int figLeft(const Figure* f) { return game_ogLeft(f->F); }
static const double* wx(const Weather* W, const char* k) { static std::map<std::string, int> at; if (at.empty()) { int i = 0; for (const char* s = game_wxNames(); *s && *s != '|';) { const char* c = strchr(s, ':'); at[std::string(s, c)] = i; i += atoi(c + 1); s = c; while (*s && *s != ' ' && *s != '|') s++; if (*s == ' ') s++; } } return (const double*)W + at.at(k); }
void figDraw(Figure* f, const FigView& v, const Weather* W) {
    game_worldIn(nullptr); if (f->F) f->sit(game_ogSeat(f->F)); build::Seen& Q = f->seen(); const double pix = 2 * tan(v.fov * M_PI / 360) / v.tall, *l = wx(W, "lightDir"), k = std::min(1.0, std::max(0.0, (*wx(W, "envK") - 0.32) / 0.28));
    if (f->aboard) { double L[41] = { 1, v.eye[0], v.eye[1], v.eye[2], 1, v.fov, v.tall, double(v.tier == 0), double(f->seat >= 0) }; memcpy(L + 9, v.P, 128); memcpy(L + 25, v.V, 128); memcpy(game_abAt(f->aboard, 0), L, sizeof L); const bool near = game_abNear(f->aboard, Q.root[12], Q.root[13], Q.root[14]) != 0; if (near != f->near) { f->near = near; game_vsNear(f->S, near); } }
    const double see[17] = { v.eye[0], v.eye[1], v.eye[2], pix, l[0], l[1], l[2], double(!v.shadows), *wx(W, "deckNight"), v.t, *wx(W, "nightK"), v.tall, v.ratio, *wx(W, "murk") * 0.6, v.t, 1 - k * k * (3 - 2 * k), 1 }; memcpy(&Q, see, sizeof see); if (!f->F && !f->other) { Q.sun[3] = 0; Q.night = 0; Q.flash[1] = 0; } /* (the hangar's lamps: src/making.js) */
    if (f->screens) if (const i32 n = *(const i32*)game_dsAt(f->screens, 3)) { const i32* r = (const i32*)game_dsAt(f->screens, 2); std::vector<char> new_(f->glass.size(), 0); for (int i = 0; i < n; i++, r += 5) { if (size_t(r[0]) >= f->glass.size()) continue; auto& g = f->glass[size_t(r[0])]; if (!g.id) continue; figHost.texels(g.id, r[2], g.w, r[4], game_panesPicture(g.p) + size_t(r[2]) * size_t(g.w) * 4); new_[size_t(r[0])] = 1; } for (size_t i = 0; i < new_.size(); i++) if (new_[i]) figHost.mips(f->glass[i].id); }
    for (int i = 0; i < 4096; i++) { works_penBegin(f->show); const int r = works_showFrame(f->show, &Q); std::vector<i32> A; if (r == ASKS) { const i32* a = works_showAsks(f->show); A.assign(a + 1, a + 1 + a[0]); } Figure::send(works_penTape(f->show)); if (r == ASKS) { std::vector<i32> no; for (i32 q : A) if (!f->give(q)) no.push_back(q); if (!no.empty()) { works_penBegin(f->show); for (i32 q : no) works_showLate(f->show, q); Figure::send(works_penTape(f->show)); } continue; } if (r != MORE) break; }
    folk_xareset(); const int n = int(f->crew.size()); double D[6][17]; int down = 0; while (down < 6 && (D[down][16] = game_flDown(f->struck, down, D[down])) != 0) down++; const int all = n + f->about + down; double* H = folk_fkHere(f->folks, all); for (int i = 0; i < down; i++) { double* o = H + (n + f->about + i) * 19; o[0] = D[i][16]; o[1] = 1; o[2] = 0; memcpy(o + 3, D[i], 128); } if (f->about) { double* o = H + n * 19; o[0] = double(uptr(f->outer)); o[1] = 1; o[2] = 0; game_afRoot(f->walker, o + 3); } for (int i = 0; i < n; i++) { const double* s = f->sits(size_t(i)); double* o = H + i * 19; o[0] = double(uptr(f->crew[size_t(i)].f)); o[1] = f->near && f->aboardNow(size_t(i)); o[2] = f->seat >= 0; times(Q.root, s + 1, o + 3); } folk_fkFrame(f->folks, all, v.eye[0], v.eye[1], v.eye[2], 1 / pix, v.tier == 0 ? 1.5 : 1, l[0], l[1], l[2], (f->F || f->other) && !v.shadows); Figure::send(folk_penTape(f->folks)); for (Figure* o : f->with) figDraw(o, v, W); if (figAfter && !f->F && !f->other && !f->posed) figAfter(f->stage, f->tier, W);
}
void figHud(Figure* f, void* hud) {
    game_xareset(); game_penBegin(hud); game_hudClear(hud); for (auto& h : f->huds) { works_xareset(); const build::Solid s = *works_vehicleSolid(f->V, h.node); std::vector<u16> ix; const int n = s.ix ? s.ni : s.nv; for (int k = 0; k < n; k++) ix.push_back(u16(!s.ix ? k : s.w == 2 ? ((const u16*)s.ix)[k] : ((const u32*)s.ix)[k])); const double* b = works_hudBoxes(f->V, h.node); float B[18]; for (int k = 0; k < 3; k++) for (int c = 0; c < 6; c++) B[(c < 3 ? 0 : 9) + k * 3 + c % 3] = float(k < b[0] ? b[1 + k * 6 + c] : c == 1 ? -100 : 0); game_hudGlass(hud, s.P, s.nv, ix.data(), n, B, h.says); }
    Figure::send(game_penTape(hud));
}
void figHudSeen(Figure* f, void* hud, const double* eye) {
    double* o = game_hudSeen(hud); memcpy(o, eye, 24); o += 3; const double *says = (const double*)game_dsAt(f->screens, 1), *A = (const double*)game_vsAt(f->S, 1); size_t k = 0; for (size_t i = 0; i < f->solo.size(); i++) { if (f->solo[i].what != HUD) continue; const double* s = A + i * build::SOLO_N; o[0] = s[16] != 0; o[1] = f->seat >= 0 && ++k == f->huds.size(); memcpy(o + 2, says, 32); if (s[16] == 2) memcpy(o + 6, s, 128); else times(f->seen().root, s, o + 6); o += 22; }
}
void figOutline(Figure* f, void* shade) {
    std::vector<i32> gone; for (size_t k = 0; k < f->ids.size() + 1; k++) gone.push_back(k < f->ids.size() && f->flying(int(k)) >= 0 && game_vsPart(f->S, int(k)) & 1); double box[4] = {}; works_xareset(); const u8* p = works_vehicleOutline(f->V, gone.data(), SIDE, box); u8* to = game_shadePic(shade, p != nullptr); if (p && to) memcpy(to, p, SIDE * SIDE * 4); if (!p) memset(box, 0, sizeof box); memcpy(game_shadeSeen(shade) + 28, box, sizeof box); game_shadeFrame(shade); Figure::send(game_penTape(shade));
}
std::string figSays(const Figure* f) {
    if (!f) return "null"; works_xareset(); const i32* c = works_showCounts(f->show); std::string s = "{\"ms\":" + std::to_string(int(f->ms)) + ",\"tris\":" + std::to_string(c[0]) + ",\"verts\":" + std::to_string(c[3]) + ",\"things\":" + std::to_string(c[4]) + ",\"crew\":" + std::to_string(f->crew.size()) + ",\"lamps\":" + std::to_string(f->nLamps) + ",\"screens\":" + std::to_string(f->glass.size()) + ",\"huds\":" + std::to_string(f->huds.size()) + ",\"pictures\":" + std::to_string(f->pictures) + ",\"dark\":" + std::to_string(f->dark) + ",\"knots\":" + std::to_string(f->knots) + ",\"seat\":" + std::to_string(f->seat) + ",\"seated\":" + std::to_string([&] { int n = 0; if (f->S) for (size_t k = 0; k < f->crew.size(); k++) n += f->aboardNow(k); return n; }()) + ",\"seats\":[";
    for (size_t k = 0; k < f->seats.size(); k++) s += std::string(k ? "," : "") + "\"" + f->seats[k].name + "\""; const double* t = f->shown ? works_penTape(f->show) : nullptr; return s + "],\"drawn\":" + std::to_string(t ? int(t[12]) : 0) + "}";
}

// ---- whoever got out: the first aboard, in the same clothes; nobody aboard: a pilot in light ones
Walker* figOuts(Figure* f) {
    enum { FLOOR = 9, TOP, KIND = 13, SEED = 15, THIGH, SHIN }; constexpr double TALL = 1.78; /* (folk.h fkAsk; src/walker.js WALK.tall) */ if (!f->crew.empty() && f->aboard) game_abHide(f->aboard, 0, 1); f->about = true; if (f->walker) return f->walker;
    folk_xareset(); const Folk* p = f->crew.empty() ? nullptr : f->crew[0].f; double q[22] = {}; if (p) memcpy(q, folk_fkAsk(p), sizeof q); f->outer = folk_fkNew(p ? int(q[KIND]) : -1, 0, int(q[SEED]), p ? folk_fkWornBy(p) : nullptr, 1, nullptr);
    memcpy(q, folk_fkAsk(f->outer), sizeof q); return f->walker = game_afNew(double(uptr(f->outer)), folk_fkBones(f->outer), q[THIGH], q[SHIN], q[FLOOR], q[TOP], TALL);
}
void figStruck(Figure* f, Fallers* L) {
    f->struck = L; if (!L) return; enum { FLOOR = 9, TOP, THIGH = 16, SHIN }; for (int k = 0; k < 6; k++) { folk_xareset(); Folk* p = folk_fkStruck(); f->hurt.push_back(p); double q[22] = {}; memcpy(q, folk_fkAsk(p), sizeof q); game_flFigure(L, k, double(uptr(p)), folk_fkBones(p), q[THIGH], q[SHIN], q[FLOOR], q[TOP]); }
}
void figBack(Figure* f) { f->about = false; if (!f->crew.empty() && f->aboard) game_abHide(f->aboard, 0, 0); }

// ---- the one on the hangar's bench: no flight's, nothing of it drawn till figReady
Figure* figBench(const double* p, int n, const std::string& livery, bool quick, std::string& why) {
    if (!T.open) { why = "the vehicles' files are not in"; return nullptr; } game_worldIn(nullptr); Figure* f = new Figure; for (int i = 0; i < n; i++) f->ids.push_back(T.at((const char*)uptr(p[i * PART]))); if (!f->build(p, n, T.scheme(livery.c_str()), why, quick)) { figEnd(f, nullptr); return nullptr; } f->quick = quick; f->scheme = livery; if (!quick) f->crewed(); return f;
}
// (without its smallest pieces, nobody aboard: src/thumbs.js)
Figure* figPose(const double* p, int n, const std::string& livery, std::string& why) {
    if (!T.open) { why = "the vehicles' files are not in"; return nullptr; } game_worldIn(nullptr); Figure* f = new Figure; f->posed = true; for (int i = 0; i < n; i++) f->ids.push_back(T.at((const char*)uptr(p[i * PART]))); if (!f->build(p, n, T.scheme(livery.c_str()), why, false, false)) { figEnd(f, nullptr); return nullptr; } f->scheme = livery; return f;
}
void* figBody(const Figure* f) { return f->V; }
std::vector<double> figCrew(const Figure* f) { Nums o; for (auto& c : f->crew) { o.push_back(double(uptr(c.f))); o.push_back(c.part); const double* m = works_vehiclePlaced(f->V, c.node); o.insert(o.end(), m, m + 16); } return o; }
// (its controls swing as the control check has them, its people's hands with them, or in the wind tunnel as the wind and the controls there have them, and its propellers turn: its own tree, like one that flies; its flames and its propellers' blur are not there)
void figReady(Figure* f, const FigBlown* w) {
    if (f->show) return; f->windy = w != nullptr; const double t0 = p_clock(); game_worldIn(nullptr); f->screensMade(); if (!f->quick) f->light(); works_xareset(); works_vehicleDrawn(f->V, 0, 1, 0); f->album = works_albumNew(); f->show = works_showNew(f->V, f->album, f->posed ? 2 : 1, 0, 0); f->painted(T.scheme(f->scheme.c_str()), f->scheme);
    const int n = int(f->ids.size()); if (w) f->who.assign(w->who, w->who + w->n[0]); else for (int k = 0; k < n; k++) f->who.push_back(k); game_xareset(); works_xareset(); std::vector<build::Flown> still(size_t(n) + 1, build::Flown{ 1, -1, 0, -1, -1, -1, 0, 0, -1 }); const double strip[1] = {}; const uptr* r = w ? game_vsFlown(w->d, w->n, f->who.data(), n) : f->posed ? nullptr : game_parkRows(n);
    const build::About* A = r ? works_vehicleAbout(f->V, (const build::Flown*)r[0], (const double*)r[1], !w) : works_vehicleAbout(f->V, still.data(), strip, 1); f->solo.assign(A->solo, A->solo + A->nSolo); f->tops.assign(A->top, A->top + A->nTop);
    std::vector<i32> nodes; for (auto& c : f->crew) nodes.push_back(c.node); const int across = std::max(1, std::min(256, A->nRow * 2)), rows = std::max(1, A->M ? A->M->nR : A->nRow * 2); if (A->M) f->map.assign(A->M->map, A->M->map + works_vehicleCount(f->V, 1));
    f->S = game_vsNew(f->V, 0, A, f->who.data(), int(f->who.size()), n, w ? w->d : nullptr, w ? w->n : nullptr, nodes.data(), int(nodes.size()), across, f->floats = across * 16 * ((rows + across - 1) / across), 0x9e3779b9u); i32* one = (i32*)game_vsAt(f->S, 7); for (size_t i = 0; i < f->solo.size(); i++) if (f->solo[i].what == DISC || (w && f->solo[i].what < DISC && f->solo[i].what != BULB)) one[i * 8 + 4] = 0; /* (vessel.h One: seen) */ game_vsWith(f->S, 0, 2, nullptr, 0); game_vsPlace(f->S);
    if (!w && !f->posed && !f->crew.empty()) f->seated(); for (i32 t : f->tops) { Nums m; if (t >= 0) { const double* w_ = works_vehiclePlaced(f->V, t); m.assign(w_, w_ + 16); } f->built.push_back(m); } f->ms = p_clock() - t0;
}
void figLamp(Figure* f, double hour, const double* mid) { game_xareset(); works_showKey(f->show, game_roomKey(hour, mid, KEY_AS_SUN, KEY_REST)); }
void figParked(Figure* f, Yard* Y, double dt) { if (!f || !f->S || f->posed || f->windy) return; game_xareset(); game_parkStep(Y, f->S, f->aboard, dt); }
void figBlown(Figure* f, const FigBlown& w, double dt) { if (!f->S || !f->windy) return; game_xareset(); game_vsTurn(f->S, w.d, w.n, nullptr, dt); }
// what a vehicle stands on, as something of its own: rows: kern/stands.h standRows
Figure* figStand(const double* r) {
    enum { HEAD = 23, PIECE = 11 }; static const double WHITE[4] = { 1, 1, 1, 1 }; if (!T.open || r[0] == 0) return nullptr; Figure* f = new Figure; f->posed = true; f->V = works_vehicleNew(-1); f->album = works_albumNew(); f->show = works_showNew(f->V, f->album, 2, 0, 0); f->S = game_vsNew(nullptr, 0, nullptr, nullptr, 0, 0, nullptr, nullptr, nullptr, 0, 1, 16, 1); std::vector<Nums> at;
    for (int k = 0; k < int(r[HEAD - 1]); k++) { const double* p = r + HEAD + k * PIECE; const auto to = [&](int i) { return uptr(p[i]); }; Nums m{ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 }; if (p[0] != 0) memcpy(&m[12], r + 2, 24); /* (the arm hangs on its pivot) */ works_xareset(); const double* c = works_showStand(f->show, p[1], int(p[2]), p[3], p[4], int(p[5]), int(p[6]), (const float*)to(7), (const float*)to(8), (const float*)to(9), (const u32*)to(10), m.data()); f->built.push_back(m); f->arms.push_back(p[0] != 0); m.insert(m.end(), { 2, c[0], c[1], c[2], 1 }); at.push_back(m); game_vsHang(f->S, -1, nullptr, WHITE, -1, 0); }
    double* say = (double*)game_vsAt(f->S, 1); for (size_t k = 0; k < at.size(); k++) memcpy(say + k * build::SOLO_N, at[k].data(), 21 * 8); static_assert(build::SOLO_N == 21); return f; // (2: it is where it is in the world, wherever the vehicle is)
}
void figPadStand(Figure* f, const double* M, double turn) {
    f->other = true; memcpy(f->seen().root, M, 128); double* say = (double*)game_vsAt(f->S, 1); const double c = cos(turn), s = sin(turn), R[16] = { c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1 };
    for (size_t k = 0; k < f->built.size(); k++) { double m[16]; if (f->arms[k]) times(f->built[k].data(), R, m); else memcpy(m, f->built[k].data(), 128); times(M, m, say + k * build::SOLO_N); }
}
const void* figBuilt(const Figure* f) { return f->V; }
void figSoup(const Figure* f, const double* root, std::vector<float>& to) {
    int n = 0; const float* p = figShape(f, n); to.reserve(to.size() + size_t(n) * 9); for (int i = 0; i < n * 3; i++, p += 3) for (int k = 0; k < 3; k++) to.push_back(float(root[k] * p[0] + root[4 + k] * p[1] + root[8 + k] * p[2] + root[12 + k]));
    if (f->S) for (size_t c = 0; c < f->crew.size(); c++) { if (f->about && c == 0) continue; double m[16]; times(root, f->sits(c) + 1, m); folk_xareset(); i32 m_[2] = {}; const float* q = folk_fkTris(f->crew[c].f, 4, m, m_); to.insert(to.end(), q, q + m_[0] * 9); }
}
void figMoved(Figure* f, const std::map<int, std::vector<double>>& L) {
    void* C = game_vsAt(f->S, 3); if (!C || L.empty()) return; for (auto& q : L) { if (size_t(q.first) >= f->built.size() || f->built[size_t(q.first)].empty()) continue; const int k = f->map[size_t(f->tops[size_t(q.first)])]; if (k < 0) continue; double m[16] = {}, o[16]; for (int r = 0; r < 3; r++) for (int c = 0; c < 4; c++) m[c * 4 + r] = q.second[size_t(r * 4 + c)]; m[15] = 1; times(m, f->built[size_t(q.first)].data(), o); game_craftPut(C, k, o, 0); } game_vsPlace(f->S);
}
void figStands(Figure* f, const double* root) { memcpy(f->seen().root, root, 128); }
const float* figShape(const Figure* f, int& n, const uint8_t** how) { const double none[3] = {}; works_xareset(); const build::Soup* s = works_vehicleSoup(f->V, none, -1); n = s->n; if (how) *how = s->how; return s->p; }
double figPlaces(const Figure* f) { const float* p = (const float*)game_vsAt(f->S, 5); double s = 0; for (int i = 0; p && i < f->floats; i++) s += p[i] * (1 + i % 97); return s; }
bool figCoarse(const Figure* f) { return f->quick; }
