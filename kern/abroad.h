// What goes about in a place on its own, put there for a flight: its birds, its boats, the plane in the circuit and the helicopter between the first town and the airport (gaNew: src/traffic.js for the page, Abroad
// for the app), the lamps those two carry; and, with no page to do it (Abroad), the street's traffic with its signals and those of the crowd who are knocked over. How they move: traffic.h, movers.h, crowd.h.
//   the files    the cars' models, the two aircraft, what stands parked and moored (standing.h), the figures of the people about town: the session's. The app's loader waits for them (placeWhole.h WITH_FOLK), each opened once and kept
#pragma once
#include "cars.h"
#include "motors.h"
#include "standing.h"
#include "nightlamps.h"
#include "afoot.h"
#include "crowd.h"
#include "placeTrees.h"
namespace game { namespace abroad {
// a smooth line round through points (three's centripetal CatmullRomCurve3, closed), and where even steps along it are
struct Round {
  static constexpr int DIV = 2000; const V3* p; int n; V3 (*K)[4]; double* L;
  Round(const V3* P, int N) : p(P), n(N) {
    K = (V3(*)[4])aalloc((u32)n * sizeof(V3) * 4); L = anew<double>(DIV + 1);
    for (int l = 0; l < n; l++) {
      const V3 a = p[(l + n - 1) % n], b = p[l], c = p[(l + 1) % n], d = p[(l + 2) % n]; const double e = sq(len(b - a)), m = sq(len(c - b)), i = sq(len(d - c));
      const V3 t1 = ((b - a) * (1 / e) - (c - a) * (1 / (e + m)) + (c - b) * (1 / m)) * m, t2 = ((c - b) * (1 / m) - (d - b) * (1 / (m + i)) + (d - c) * (1 / i)) * m; V3* k = K[l]; k[0] = b; k[1] = t1; k[2] = b * -3 + c * 3 - t1 * 2 - t2; k[3] = b * 2 - c * 2 + t1 + t2; }
    V3 q = at(0); double s = 0; L[0] = 0; for (int i = 1; i <= DIV; i++) { const V3 r = at((double)i / DIV); s += len(r - q); L[i] = s; q = r; }
  }
  V3 at(double t) const { const double s = n * t; const int l = (int)fl(s); const double c = s - l; const V3* k = K[l % n]; return k[0] + k[1] * c + k[2] * (c * c) + k[3] * (c * c * c); }
  // u of the way round
  V3 along(double u) const { u -= fl(u); const double s = u * L[DIV]; int a = 0, b = DIV; while (a < b) { const int i = (a + b + 1) / 2; if (L[i] <= s) a = i; else b = i - 1; } return at(a == DIV ? 1 : (a + (s - L[a]) / (L[a + 1] - L[a])) / DIV); }
};
// the circuit west of the runways, 320 m over them: its nose along it, banked into the turns
static void circuit(Movers* M, double rwyH) {
  static constexpr double P[10][2] = {{-700, -1400}, {-700, 1400}, {-450, 1900}, {0, 2050}, {450, 1900}, {700, 1400}, {700, -1400}, {450, -1900}, {0, -2050}, {-450, -1900}}; V3 p[10]; for (int k = 0; k < 10; k++) p[k] = {P[k][0] - 600, rwyH + 320, P[k][1]};
  const Round C(p, 10); double* d = anew<double>(LAPS * 7);
  for (int k = 0; k < LAPS; k++) {
    const double u = (double)k / LAPS; const V3 o = C.along(u), a = C.along(u + 0.004), b = C.along(u + 0.012), f = unit(a - o), g = unit(b - a); const double turn = f.z * g.x - f.x * g.z;
    const Qt q = mul(craft::fromTo({0, 0, -1}, f), turnAbout({0, 0, 1}, clampd(turn * 25, -0.6, 0.6))); const double v[7] = {o.x, o.y, o.z, q.x, q.y, q.z, q.w}; memcpy(d + k * 7, v, sizeof v); }
  mvLap(M, d, C.L[Round::DIV]);
}
static const int FLOCKS = 7, BIRDS_ = 20;
// what of it a place has: gulls (else small birds), boats on its water (places.h)
struct Has { bool gulls, boats; };
static Has has(const char* id) {
  const auto same = [&](const char* b) { const char* a = id; while (*a && *a == *b) a++, b++; return *a == *b; }; Has h = {same("islands"), false};
  ::Json J(nature::PLACES); J.obj([&](::Json::Str p) { if (!p.is(id)) { J.skip(); return; } J.obj([&](::Json::Str k) { if (k.is("boats")) h.boats = J.yes(); else J.skip(); }); }); return h;
}
// d: the place's seed, its runways' height; whether there is a town in reach, its x, z; whether there is a water park, where that lies (x, z, cos, sin) and its bounds in its own frame (x0, x1, z0, z1)
struct At { double seed, rwyH, town, tx, tz, wet, ox, oz, cs, sn, box[4]; };
static Movers* begun(Street* S, const char* id, const At& P) {
  Rnd r{(u32)(i64)(P.seed + 5)}; const Has h = has(id); Movers* M = mvNew(0, WLD.water); const auto off = [&](double w) { return (r() - 0.5) * w; }; /* (a number at a time: the order they are drawn in is the place's) */
  for (int k = 0; k < S->nF && k < FLOCKS; k++) {
    Flock& f = S->F[k]; f.c.x = off(7000); f.c.z = off(7000); f.c.y = hi(gridAt(f.c.x, f.c.z), WLD.water) + 60 + r() * 220; f.heading = r() * 6.28; f.t = r() * 100; f.gull = h.gulls; f.i0 = k * BIRDS_; f.i1 = f.i0 + BIRDS_;
    for (int b = (int)f.i0; b < (int)f.i1 && b < S->nB; b++) { Bird& q = S->B[b]; q.p.x = f.c.x + off(30); q.p.y = f.c.y + off(10); q.p.z = f.c.z + off(30); q.v = {0, 0, 0}; q.phase = r() * 6.28; q.alive = 1; } }
  if (P.town != 0) mvHeli(M, MAPD.real ? plan::own(MAPD.real).pad[0] : 250, P.rwyH, MAPD.real ? plan::own(MAPD.real).pad[1] : -60, P.tx, gridAt(P.tx, P.tz), P.tz);
  const auto parked = [&](double x, double z) { if (P.wet == 0) return false; const double dx = x - P.ox, dz = z - P.oz, u = dx * P.cs - dz * P.sn, v = dx * P.sn + dz * P.cs; return u > P.box[0] - 700 && u < P.box[1] + 700 && v > P.box[2] - 700 && v < P.box[3] + 700; }; // (their circles keep clear of the water park)
  if (h.boats) for (int i = 0; i < BOATS; i++) { // (where the water is deep)
    double x, z; int tries = 0; do { x = off(12000); z = off(12000); tries++; } while ((gridAt(x, z) > -8 || parked(x, z)) && tries < 200);
    const double R = 150 + r() * 300, a = r() * 6.28, sp = 0.02 + r() * 0.03; mvBoat(M, x, z, R, a, sp * (r() < 0.5 ? 1 : -1), i % 3 == 0); }
  circuit(M, P.rwyH); return M;
}
// a rig's lamps; false: its file isn't in
static bool lamps(Nav* N, int k) {
  if (!rigs::FILE) return false; const rigs::Rigged& R = rigs::rigOf(k); const rigs::Bulb* b = rigs::at<rigs::Bulb>(R.lamps); const double* hue = rigs::at<double>(R.hues); areset(); double* l = anew<double>(R.nLamp * 12 + 1);
  for (int i = 0; i < R.nLamp; i++) { double* o = l + i * 12; o[0] = b[i].mode; o[1] = -1; memcpy(o + 2, b[i].at, 24); memcpy(o + 5, b[i].dir, 24); o[8] = b[i].size; memcpy(o + 9, hue + i * 3, 24); } nvNew(N, l, R.nLamp, 0, R.front, ON_PLANE); return true;
}

// ---- the session's files, where there is no page to fetch them
enum { CARS_, CARS_FAR, RIGS_, STANDS_, PEOPLE, FIGURES, MANY };
static const char* const PATHS[MANY] = {"assets/traffic/vehicles.glb", "assets/traffic/far.bin.gz", "assets/traffic/rigs.bin.gz", "assets/traffic/stands.bin.gz", "assets/people/crowd.json", "assets/people/crowd.bin"};
struct File { u8* b; u32 n; i32 how; }; // (how: 0 not asked for, 1 on its way, 2 here, -1 it could not be had)
struct Files { File f[MANY]; motors::Motors* cars; i32 fig[11]; double walk[4]; bool on; char why[96]; };
static Files F_;
static bool failed(const char* path, const char* what) { int n = 0; const char* const L[2] = {path, what}; for (const char* s : L) while (*s && n < 95) F_.why[n++] = *s++; F_.why[n] = 0; return false; }
// the people's: two figures, each how many corners and triangles and where its lists lie, and which of the poses are what
static bool figures(const File& j) {
  double stride = 0, walk = 0, stand = 0, sit = 0, count = 0; int lv = 0; bool ok = true; ::Json J(j.b, j.n);
  J.obj([&](::Json::Str k) {
    if (k.is("stride")) stride = J.num(); else if (k.is("frames")) J.obj([&](::Json::Str q) { if (q.is("walk")) { int i = 0; J.arr([&] { const double v = J.num(); if (i++ == 1) walk = v; }); } else if (q.is("stand")) stand = J.num(); else if (q.is("sit")) sit = J.num(); else if (q.is("count")) count = J.num(); else J.skip(); });
    else if (k.is("levels")) J.arr([&] { i32 v[5] = {}; J.obj([&](::Json::Str q) { static const char* const N[5] = {"verts", "tris", "index", "mat", "vat"}; for (int i = 0; i < 5; i++) if (q.is(N[i])) { v[i] = (i32)J.num(); return; } J.skip(); }); if (lv < 2) memcpy(F_.fig + lv * 5, v, 20); lv++; }); else J.skip(); });
  F_.fig[10] = (i32)count; const double w[4] = {stride, walk, stand, sit}; memcpy(F_.walk, w, 32); ok = J.done() && lv == 2 && stride > 0 && count > 0; for (int k = 0; k < 2 && ok; k++) { const i32* v = F_.fig + k * 5; ok = v[0] > 0 && (u64)v[4] + (u64)v[0] * (u64)count * 16 <= F_.f[FIGURES].n && (u64)v[2] + (u64)v[1] * 6 <= F_.f[FIGURES].n && (u64)v[3] + (u64)v[0] <= F_.f[FIGURES].n; } return ok;
}
// a file of them, ours from here on (placeTrees.h lateFile)
static bool came(int k, int state, u8* b, u32 n) {
  AtHome h; if (k < 0 || k >= MANY || F_.f[k].how == 2) { hfree(b); return true; } File& f = F_.f[k]; if (state) { hfree(b); f.how = -1; return failed(PATHS[k], " could not be fetched"); }
  if (k == CARS_FAR || k == RIGS_ || k == STANDS_) { Packed p; if (!p.open(b, n, false) || !p.all()) { p.free(); f.how = -1; return failed(PATHS[k], ": cut short"); } f.n = p.size; f.b = p.taken(); } else { f.b = b; f.n = n; } f.how = 2; return true;
}
// asked for by the first World that wants them -> 0: in; 1: on their way; -1: what is wrong: F_.why
static int ready() {
  if (F_.on) return 0; int here = 0; for (int k = 0; k < MANY; k++) if (!F_.f[k].how) { F_.f[k].how = 1; lateAsk((u32)(k + 1) * LATE_KINDS + LATE_PLANTS, PATHS[k]); } /* (its own answer may come at once) */
  const auto no = [](const char* path, const char* what) { failed(path, what); AtHome h; for (File& f : F_.f) if (f.how != 1) { hfree(f.b); f = {}; } return -1; }; /* (another try asks for them again) */
  for (const File& f : F_.f) { if (f.how < 0) { AtHome h; for (File& g : F_.f) if (g.how != 1) { hfree(g.b); g = {}; } return -1; } here += f.how == 2; } if (here < MANY) return 1;
  File* f = F_.f; { AtHome h; F_.cars = motorsNew(f[CARS_].b, f[CARS_].n, f[CARS_FAR].b, f[CARS_FAR].n); } if (!F_.cars) return no(PATHS[CARS_], ": not a file of this game's vehicles"); if (!rigs::opened(f[RIGS_].b, f[RIGS_].n)) return no(PATHS[RIGS_], ": not a file of this game's"); if (!standing::opened(f[STANDS_].b, f[STANDS_].n)) return no(PATHS[STANDS_], ": not a file of this game's"); if (!figures(f[PEOPLE])) return no(PATHS[PEOPLE], ": not the figures' file beside it");
  AtHome h; for (int k = 0; k < FIGURES; k++) { hfree(f[k].b); f[k].b = 0; } crStride(F_.walk[0]); F_.on = true; return 0; // (the figures' own file stays: each World's crowd is drawn from a copy of it)
}

} static const ::Lots* lotsHere() { if (!thePlace->making) return 0; const nature::PlaceData* D = theMaking().data; return D && D->more && D->more->lots.on ? &D->more->lots : 0; }
static const trains::Trains* trains::here() { if (!thePlace->making) return 0; const nature::PlaceData* D = theMaking().data; return D && D->more && D->more->trains.on ? &D->more->trains : 0; }
static bool raceway::here() { return thePlace->making && of(theMaking().data); } static const ::Track* raceway::track() { return here() ? &theMaking().data->more->track : 0; } namespace abroad {
// ---- all of it, for one flight of the app's: in the session's memory, in the place it flies in
struct Abroad {
  Street* street; Movers* movers; Nav nav[RIGS]; Lights* lights; crowd::Folk* folk; Fallers* down; double t; squares::Going* streets;
  // a square's surface came in: the parked cars on it, onto it (told as what grows there is: placeWhole.h planted. The page tells its own: src/vehicles.js)
  static void onto(void* self, int a, int c, int far, bool first) { Abroad& A = *(Abroad*)self; if (far >= 2 || !(first || !far)) return; crew::There h(A.streets->home); const double S = squares::SIDE_M; trLaid(A.street, a * S, c * S, (a + 1) * S, (c + 1) * S); }
  // squares are going: the cars and the people let go of theirs now, before they are given back (as src/trafficK.js and src/crowd.js have it: the next step may be long in coming, and what is drawn till then is drawn from them)
  static void gone(void* self) { Abroad& A = *(Abroad*)self; crew::There h(A.streets->home); A.street->ways(false); if (A.folk) A.folk->look(false); }
  // how many squares they hold that are there no more (tests)
  int stale() const { if (!streets) return 0; crew::There h(streets->home); int n = 0; const auto old = [](const ways::Head* H, u32 uid, int a, int c) { const ways::Head* q = ways::at(a, c); return q != H || q->uid != uid; }; for (int k = 0; k < street->nRoad; k++) if (const Road& r = street->road[k]; r.H) n += old(r.H, r.uid, r.a, r.c); if (folk) for (int k = 0; k < folk->nB; k++) if (const auto& p = folk->B[k]; p.on && p.H) n += old(p.H, p.uid, (int)fl(p.x0 / squares::SIDE_M + .5), (int)fl(p.z0 / squares::SIDE_M + .5)); return n; }
  void begin(Making& W) {
    AtHome h; const char* id = W.data->id; const bool city = W.of & Making::OF_CITY; int nT; { nature::InLand s; nT = W.data->townsIn(W.half); } double* T = (double*)halloc((u32)nT * 40 + 8); const double* L = W.data->list.p;
    for (int k = 0; k < nT; k++) { const double v[5] = {L[k * 5], L[k * 5 + 1], 1, 0, L[k * 5 + 2]}; memcpy(T + k * 5, v, 40); }
    At P = {(double)W.data->spot.seed, W.data->spot.rwyH, (double)(nT > 0), nT ? T[0] : 0, nT ? T[1] : 0, 0, 0, 0, 1, 0, {}}; if (const sites::Park* q = btPark(2)) { P.wet = 1; P.ox = q->O.x; P.oz = q->O.z; P.cs = q->cs; P.sn = q->sn; memcpy(P.box, q->box, 32); }
    const double d[3] = {P.seed + 77, 190, 236}; /* (airportPlan.js FIRE) */ const i32 n[8] = {W.tier < 2 ? W.tier : 2, W.tier, city, FLOCKS * BIRDS_, FLOCKS, W.data->more->squares.bed, 0, nT};
    street = trPlace_(d, n, 0, T, squares::REACHES[W.tier][5] - 300); hfree(T); trMotors(street, F_.cars); areset(); movers = begun(street, id, P); { const uptr* port = btAir(); standing::about(street, port ? (airport::Airport*)port[48] : 0, btQuay(), movers); } for (int k = 0; k < RIGS; k++) if (movers->R[k].on) lamps(&nav[k], k);
    lights = sgNew(); if ((folk = W.folk)) down = flNew(); if ((streets = W.streets_)) streets->ears.push({this, onto, gone});
  }
  Nav* lit(int k) { return movers->R[k].on ? nav + k : 0; }
  void deaf() { if (streets) { const auto& L = squares::goings(); for (int i = 0; i < L.n; i++) if (L.p[i] == streets) for (int k = streets->ears.n; k--;) if (streets->ears.p[k].self == this) streets->ears.cut(k); } streets = 0; } // (its World may be gone already)
  void end() { deaf(); if (down) { flClear(down, folk); hfree(down); } if (lights) sgEnd(lights); if (movers) mvEnd(movers); if (street) trEnd(street); memset((void*)this, 0, sizeof *this); }
};
}
static bool folkFile(int k, int state, u8* b, u32 n) { return abroad::came(k, state, b, n); }
}
// a flight's birds (put in its street, which has room for them) and what else goes about (movers.h). P: At
EX(gaNew) game::Movers* gaNew(game::Street* S, const char* id, const game::abroad::At* P) { return game::abroad::begun(S, id, *P); }
// the people about town, as the layer that draws them takes them (setup.h world_crowd_group): 0, them, their figures' lists, 0 (gaFigures: a copy of the figures' file, the layer's from there on), the walk; 0: there are none here
EX(gaPeople) const double* gaPeople() {
  using namespace game::abroad; if (!thePlace->making || !game::theMaking().folk || !F_.on) return 0; static double o[5]; o[0] = 0; o[1] = (double)(uptr)game::theMaking().folk; o[2] = (double)(uptr)F_.fig; o[3] = 0; o[4] = (double)(uptr)F_.walk; return o; }
EX(gaFigures) u8* gaFigures() { using namespace game::abroad; AtHome h; u8* b = (u8*)halloc(F_.f[FIGURES].n); memcpy(b, F_.f[FIGURES].b, F_.f[FIGURES].n); return b; }
EX(gaLamps) int gaLamps(game::Nav* N, int k) { return game::abroad::lamps(N, k); }
