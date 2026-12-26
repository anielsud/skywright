// A flight put together and taken apart again where there is no JavaScript to do it (tools/native/app/game.cpp). On the website src/making.js and src/roundK.js do this, for the World, the vehicle's figure and its crew
// are still objects there. All the rules are elsewhere, the same for both: what a design flies by (made.h), where it starts and how it is put there (starts.h), what a step is (step.h), what ends it (run.h).
//   the parts    what each part is, from a file made of the parts list (tools/native/app/parts.mjs), opened once
//   the words    a flight's own (run.h Sortie::cfg, JSON), as the page sends them. `stock`: which of the stock designs flies (the hangar's own, from the bench, once the hangar runs here)
//   the World    the place it is in now (here.h): its weather, runways and ground are its making's (place.h)
// Missing, for others make it: the vehicle's figure and its crew (vessel.h, aboard.h), its lamps, its seats' views and screens, the traffic, what stands about. None is made up: a flight does without.
#pragma once
#include "step.h"
#include "starts.h"
#include "placeSteps.h"
namespace game { namespace outing {
struct Facts { double voice, blades, smoke, glass, wing, skid, light; V3 tip, dir; }; // (play.h Play::Fact's, but for the smoke's place and colour, which go by the design; tip, dir: a fireboat's cannon)
struct Kit_ { const char *ids, *names; const Facts* of; int n; u32 upright; }; static Kit_ KIT; static char why[200];
static const char* nth(const char* s, int k) { return Going::nth(s, k); }
static bool called(const char* a, const char* b) { while (*a && *a == *b) a++, b++; return *a == *b; }
static const char* no(const char* a, const char* b = "") { int n = 0; const char* L[2] = {a, b}; for (const char* s : L) while (*s && n < 199) why[n++] = *s++; why[n] = 0; return why; }

// the parts' file: { "SKYP", its version, the parts, then how many numbers of each of: Fact, Face, Col, Gist, the hulls' points, Facts; the bytes of the ids, of the names; which stock designs stand on their tails, a bit each }, 48 bytes; the numbers; the ids and the names, a 0 after each
static const char* parts(const u8* b, u32 n) {
  i32 h[12]; if (n < 48) return no("the parts' file is cut short"); memcpy(h, b, 48); if (h[0] != 0x50594b53 || h[1] != 1) return no("the parts' file is not one this app reads"); u32 all = 0; for (int k = 3; k < 9; k++) all += (u32)h[k]; const u32 ids = (u32)h[9], names = (u32)h[10];
  if (n != 48 + all * 8 + ids + names || h[3] * 8 != h[2] * (i32)sizeof(bench::Fact) || h[6] * 8 != h[2] * (i32)sizeof(made::Gist) || h[8] * 8 != h[2] * (i32)sizeof(Facts)) return no("the parts' file is not laid out as this app's parts are");
  AtHome x; double* d = (double*)halloc(all * 8 + 8); memcpy(d, b + 48, all * 8); const double *S = d + h[3], *C = S + h[4], *G = C + h[5], *H = G + h[6], *P = H + h[7];
  bench::benchFacts(d, h[2], S, h[4] / (i32)(sizeof(bench::Face) / 8), C, h[5] / (i32)(sizeof(bench::Col) / 8)); madeGists(G, h[2], H, h[7] / 3); Facts* of = (Facts*)halloc(h[8] * 8 + 8); memcpy(of, P, h[8] * 8); char* t = (char*)halloc(ids + names + 1); memcpy(t, b + 48 + all * 8, ids + names); hfree(d); KIT = {t, t + ids, of, h[2], (u32)h[11]}; return no("");
}

// ---- the flight's words
struct Words { char place[24], start[12], land[12], boat[12], mode[12], real[12], sky[16], moon[12]; double hour, stock, rwy; };
static int among(const char* s, const char* const* L, int n, int none) { for (int k = 0; k < n; k++) if (called(s, L[k])) return k; return none; }
static bool words(const char* cfg, Words& w) {
  w = {}; w.hour = 10; ::Json J(cfg, border::Border::len(cfg)); J.obj([&](::Json::Str k) {
    char* to = 0; int room = 12; double* v = 0; if (k.is("location")) { to = w.place; room = 24; } else if (k.is("start")) to = w.start; else if (k.is("landStart")) to = w.land; else if (k.is("boatStart")) to = w.boat; else if (k.is("mode")) to = w.mode; else if (k.is("realism")) to = w.real; else if (k.is("weather")) { to = w.sky; room = 16; } else if (k.is("moon")) to = w.moon; else if (k.is("time")) v = &w.hour; else if (k.is("stock")) v = &w.stock; else if (k.is("rwy")) v = &w.rwy;
    if (to && J.at() == '"') { const ::Json::Str s = J.str(); if ((int)s.n < room) { memcpy(to, s.p, s.n); to[s.n] = 0; } } else if (v && J.at() != 'n') *v = J.num(); else J.skip(); });
  return J.done() && w.place[0];
}
// a number a place has (places.h), in a group of its own (0: none); none: what it is where the place says nothing of it
static double sited(const char* id, const char* group, const char* key, double none) {
  ::Json J(nature::PLACES); const auto take = [&](::Json::Str k) { if (k.is(key)) none = J.num(); else J.skip(); };
  J.obj([&](::Json::Str p) { if (!p.is(id)) { J.skip(); return; } J.obj([&](::Json::Str k) { if (!group) take(k); else if (k.is(group) && J.at() == '{') J.obj(take); else J.skip(); }); }); return none;
}
static const char* const STARTS[] = {"runway", "air", "water", "approach", "pad", "park", "road", "evel", "marina", "waterpark"}; // (starts.h's, in its order: src/startChoice.js IDS)

struct Flying {
  OnePlace* home; Sortie* S; i32* n; double* d; Fx* fx; Play* play; Eye* eye; Perch* rig; Whole* round; Afoot* afoot; Sight* sight; Caller* caller; Race* race; Approach* landing; Going* going; Picture* pic; i32* seats; int start, kind; double t; V3 from;

  // P: the design, n of them; upright: it stands on its tail. In the place it is to fly in. false: it can't (why)
  bool begin(Sortie* s, RoState* read, const bench::Part* P, int nP, bool upright, const Words& w) {
    using namespace starts; if (!KIT.n) { no("the parts' file is not in"); return false; } S = s; home = thePlace; Making& W = theMaking(); static const char* const REAL[] = {"arcade", "pilot", "sim"}; const int real = among(w.real, REAL, 3, 1);
    int np; { AtHome x; const made::Made* M = made::made(P, nP, real); np = M->n[0]; const int all = 32 + M->rows * 8; char* b = (char*)halloc((u32)all); memcpy(b, M->n, 24); memset(b + 24, 0, 8); memcpy(b + 32, M->d, (u32)M->rows * 8); n = (i32*)b; d = (double*)(b + 32);
      const i32* row = (const i32*)(M->d + M->rows); const bench::Look& L = *bench::look(P, nP, upright); Vehicle A = vehicleAt(d, n); Head& h = A.h; h.oWave = sited(W.data->id, "marina", "waves", 0.06); /* (the swell boats ride) */
      kind = starts::kind(L.boat != 0, L.car != 0, L.bike != 0, L.heli != 0, L.rocket != 0, L.vertical != 0, L.wingArea); seats = (i32*)halloc((u32)np * 4 + 4); memset(seats, 0, (u32)np * 4 + 4);
      // where: the start asked for, as this vehicle gets it here
      bool stands = false; for (int k = 0; k < np; k++) { const bench::Fact& f = *bench::factOf(P[row[k]].id); stands |= f.gear != 0 && (f.floats == 0 || f.skid != 0); }
      double wx = 0, wz = 0; const bool afloat = L.boat != 0 || L.floats != 0 || called(w.start, "water"); const int wet = afloat ? water(false, 0, 0, false, wx, wz) : 0; starts::Place here = {}; here.water = wet != 0;
      const Choice c = choose({L.car != 0, L.boat != 0, L.heli != 0, L.vertical != 0, L.floats != 0, L.wingArea, stands, h.hasEngine != 0}, {among(w.start, STARTS, 10, RUNWAY), among(w.land, STARTS, 10, PARK), among(w.boat, STARTS, 10, MARINA), called(w.mode, "landing")}, here);
      const Making::Strip& Y = W.strip[(int)w.rwy == 1 ? 1 : 0]; FL.EN = {}; FL.EN.shapes = WLD.nsh != 0; Seated put_ = {}; start = c.start; if (c.spawn == SPAWN_WATER) made::spawn(A, wx, wz, 0, 0, false, 0, 0); else put_ = seat(A, c.start == AIR || c.start == APPROACH ? c.start : RUNWAY, Y.x, Y.len, Y.h, L.heli != 0, L.vertical != 0, L.stall, 0);
      border::game::Controls& C = *border::controlsOf(*S->B); const int ctl = (L.car != 0 || L.boat != 0) && L.heli == 0 ? 1 : L.rocket != 0 ? 2 : 0; C.setVehicle(ctl); C.setThrottle(put_.throttle); C.look.yaw = C.look.pitch = 0; C.look.dist = 1; from = V(h, x);

      // what it runs into and leaves behind, in the World's own memory
      goTo(home); fx = fxNew(3000, 1500); { double o[4]; sonicSize(d, n, h.radius, o); Sonic* Z = sonicNew(fx, o[0], o[1], o[2], o[3], h.mach); round = rdNew(); round->with[Whole::SONIC] = Z; } if (h.isRocket != 0) rushNew(fx); if (h.isBoat != 0) wakeNew(fx, d, n);
      const bool running = start == AIR || start == APPROACH, smokes = facts(P, row, np, running); if (kind <= 2) { caller = (Caller*)halloc(sizeof(Caller)); memset((void*)caller, 0, sizeof *caller); coNew(caller, kind, d, n, L.stall - L.stall == 0 ? hi(18, L.stall * 1.15) : INF); }
      if (called(w.mode, "rings")) { race = (Race*)halloc(sizeof(Race)); race->begin(W.data->spot.seed, W.data->spot.cloudBase, real, h.radius); } else if (called(w.mode, "landing")) { landing = (Approach*)halloc(sizeof(Approach)); landing->begin(put_.plan.s != 0 ? put_.plan.s : 1, Y.x); }
      eye = rigNew(); sight = (Sight*)halloc(sizeof(Sight)); memset((void*)sight, 0, sizeof *sight); pic = pcNew(); void** R = round->with; R[Whole::PLAY] = play; R[Whole::FX] = fx; R[Whole::EYE] = eye; R[Whole::SIGHT] = sight; R[Whole::WEATHER] = W.wx; R[Whole::CALLER] = caller; R[Whole::RACE] = race; R[Whole::APPROACH] = landing;

      // the step's, the session's
      AtHome y; afoot = rdAfoot(); rdGoes(afoot, 0, 0, 0, seats); R[Whole::AFOOT] = afoot; rig = spPerch(); double* number = anew<double>(np + 1); for (int k = 0; k < np; k++) number[k] = row[k]; static double ids = 0; Going& G = *(going = spNew(S, round, d, n, ++ids, number, np)); G.with[Going::RIG] = rig; G.with[Going::READ] = read; texts(P, row, np);
      G.smokes = smokes; G.spawn = G.rwyH = W.data->spot.rwyH; G.north = W.data->spot.north; static const char* const SPACES[] = {"open", "alpine", "canyon", "islands"}; G.place = among(W.data->id, SPACES, 4, 0); G.ctl = ctl; G.shut = 1; G.fov = 60; /* (shut: whoever flies it has no figure here to get out with) */
      if (landing) { const char* name = landing->end > 0 ? Y.name : Y.back; spText(&G, Going::RUNWAY, name, border::Border::len(name)); } cannons(P, row, np);
      { AtHome z; char* t = S->names; int left = (int)sizeof S->names - 2; for (int k = 0; k < np; k++) { const char* q = nth(KIT.names, P[row[k]].id); const int m = border::Border::len(q) + 1; if (m > left) break; memcpy(t, q, (u32)m); t += m; left -= m; } *t = t[1] = 0; }
      h.engineRunning = play->out.on;
    }
    S->made(p_clock(), kind, real); return true;
  }
  // what the frame knows of each part (play.h) -> whether any of them smokes
  bool facts(const bench::Part* P, const i32* row, int np, bool running) {
    bool any = false; Play::Fact* L = anew<Play::Fact>(np + 1); for (int k = 0; k < np; k++) {
      const bench::Part& p = P[row[k]]; const Facts& f = KIT.of[p.id]; Play::Fact& o = L[k]; o = {f.voice, f.blades, f.smoke, f.glass, f.wing, f.skid, f.light, 0, 0, 0, 0, 0, 0}; if (f.smoke == 0) continue; any = true;
      const V3 at = craft::on(bench::placeOf(p), {0, 0, bench::factOf(p.id)->box[5]}), c = p.colour < 0 ? V3{1, 1, 1} : hexOf((u32)p.colour); o.sx = at.x; o.sy = at.y; o.sz = at.z; o.r = c.x; o.g = c.y; o.b = c.z; }
    play = plNew((const double*)L, np, fx, running); return any;
  }
  void texts(const bench::Part* P, const i32* row, int np) const { int m = 0; for (int k = 0; k < np; k++) m += border::Border::len(nth(KIT.ids, P[row[k]].id)) + 1; char *s = anew<char>(m + 1), *t = s; for (int k = 0; k < np; k++) { const char* q = nth(KIT.ids, P[row[k]].id); const int l = border::Border::len(q) + 1; memcpy(t, q, (u32)l); t += l; } spText(going, Going::IDS, s, m); }
  void cannons(const bench::Part* P, const i32* row, int np) const { Cannon* C = anew<Cannon>(np + 1); int m = 0; for (int k = 0; k < np; k++) { const bench::Part& p = P[row[k]]; const Facts& f = KIT.of[p.id]; if (f.smoke == 2) { const M34 T = bench::placeOf(p); C[m++] = {(double)k, craft::on(T, f.tip), bench::along(T, f.dir)}; } } if (m) spCannons(going, (const double*)C, m); }

  // what the page is told of it (run.h Tell::began), as src/making.js says it. o: room for 300
  void began(char* o) const {
    static const char *const KINDS[] = {"plane", "heli", "rocket", "car", "bike", "boat"}, *const CTL[] = {"plane", "car", "rocket", "walk"}; const Head& h = *(const Head*)d; Json j; j.start(o, 300); j.open(); j.s("kind", KINDS[kind]); j.key("vehicle"); j.open('['); j.comma(); j.str(CTL[(int)going->ctl]); j.comma(); j.open(); j.b("bike", h.isBike != 0); j.close(); j.close(']'); j.b("running", play->out.on != 0); j.s("credit", ""); j.s("park", ""); j.f("no", S->B->flight); j.close();
  }
  // ---- a frame's step. aspect: the picture's -> whether it was flown (else it's paused)
  bool step(double dt, double aspect) {
    Whole::In& I = round->in; const Head& h = *(const Head*)d; I.now = p_clock(); I.built = WLD.nsh != 0; I.surf = 0; I.seen = 1; I.deck = __builtin_nan(""); I.boat = h.isBoat; I.clock = t - 4140 * fl(t / 4140); I.fresh = 0; I.at = eye->out.at; 
    Going& G = *going; G.aspect = aspect; G.t = t; const bool flown = G.step(dt); if (flown) t += dt; G.fov = eye->out.fov > 0 ? eye->out.fov : 60; return flown;
  }
  // how its picture is taken, from its camera: P: the lens (its first and sixth numbers are the lens's own), half: the core's half side, reach: how far the far ground goes
  const double* picture(const double* P, double dt, bool full, double reach) { Picture::In& I = pic->in; const Eye::Out& E = eye->out; I.at = E.at; I.q = E.q; I.wide = P[0]; I.tall = P[5]; I.half = theMaking().half; I.reach = reach; going->picture(*pic, dt, full); return &pic->out.u; }
  void end() {
    if (going) spEnd(going); if (play) plEnd(play); if (round) rdEnd(round); if (fx) fxEnd(fx); if (eye) rigEnd(eye); if (pic) pcEnd(pic); hfree(sight); hfree(caller); hfree(race); hfree(landing); hfree(afoot); hfree(rig); hfree(seats); hfree(n); memset((void*)this, 0, sizeof *this);
  }
};
// the World stood on as far as its making goes by itself, for a flight before the rest of its steps are C++ (placeStand.h then does it, roads, squares and all): its grids, its water, snow and land cover.
// Its roads are carved into the grids; their own surface and the junctions' are not laid over them yet
static void stand() {
  Making& m = theMaking(); { const double d[5] = {m.half, m.step, m.st, 0, m.dSt != 0 ? m.dSt : 1}; const i32 n[3] = {m.N, m.R, m.dR}; groundSet(d, n, m.H, m.Hh, m.cityL, m.cityT); }
  const auto& at = m.data->spot; const double d[6] = {m.wl, at.rwyH, sited(m.data->id, 0, "snowline", __builtin_nan("")), m.cx, m.cz, m.cSize}; const i32 n[2] = {at.desert, m.nCover}; worldSet(d, n, m.cover); decksSet();
}
enum { PART_IN = 16 }; static Row<bench::Part> DESIGN; static bool UPRIGHT; // (the one that flies next)
} }
using game::outing::Flying;
#define OG game::outing
EX(ogParts) const char* ogParts(const u8* b, u32 n) { return OG::parts(b, n); } // ("": they are in; else what is wrong with the file)
EX(ogWhy) const char* ogWhy() { return OG::why; }
// the design to fly: stock number k of designs.cpp stockAll's list -> its parts, 0: there's no such one, or it has a part the list hasn't
EX(ogStock) int ogStock(const double* all, int k) {
  using namespace OG; AtHome x; const double *q = all + 1, *e = q + (int)all[0]; int n = (int)*q++; if (k < 0 || k >= n) return 0; for (int i = 0; i < k; i++) q += 1 + (int)*q * PART_IN; n = (int)*q++; DESIGN.n = 0; if (q + n * PART_IN > e) return 0;
  for (int i = 0; i < n; i++, q += PART_IN) { const char* id = (const char*)(uptr)q[0]; int at = -1; for (int j = 0; j < KIT.n && at < 0; j++) if (called(nth(KIT.ids, j), id)) at = j; if (at < 0) return 0; const auto one = [](double v) { return v == v ? v : 1; }; DESIGN.push({at, q[8] != 0, (i32)q[9], (i32)q[10], game::get(q + 1), {q[4], q[5], q[6], q[7]}, {one(q[11]), one(q[12]), one(q[13])}, q[14], q[15]}); }
  UPRIGHT = KIT.upright >> k & 1; return n;
}
// the words of the flight asked for -> the place, the hour, the weather (looks.h WEATHERS), the moon's age (NaN: today's), the stock design; 0: they aren't right
EX(ogWords) const char* ogWords(game::Sortie* S, double* o) {
  using namespace OG; static Words w; if (!words(S->cfg, w)) return 0; int k = 0, at = 0; ::Json J(nature::WEATHERS); J.obj([&](::Json::Str id) { if (w.sky[0] && id.is(w.sky)) k = at; at++; J.skip(); });
  o[0] = w.hour; o[1] = k; o[2] = called(w.moon, "full") ? 14.77 : called(w.moon, "half") ? 7.38 : called(w.moon, "crescent") ? 3.5 : called(w.moon, "new") ? 0 : __builtin_nan(""); o[3] = w.stock; return w.place;
}
EX(moonAge) double moonAge(double ms) { constexpr double SYNODIC = 29.530588853, NEW_MOON_2000 = 947182440.0 / 86400; const double d = ms / 86400000 - NEW_MOON_2000; return d - SYNODIC * fl(d / SYNODIC); } // (days since the last new moon at a time (ms since 1970): from a known one, 2000-01-06 18:14 UTC, and the synodic month)
EX(ogBegan) const char* ogBegan(Flying* F) { static char o[300]; F->began(o); return o; }
EX(ogOpened) void ogOpened() { hereIn(hereNew(game::theMaking().land)); } // (a World's making has been begun (plOpen): its natural ground, past its grids and before there are any)
EX(ogStand) void ogStand() { OG::stand(); }
EX(ogNew) Flying* ogNew(game::Sortie* S, game::RoState* read) { using namespace OG; Words w; if (!words(S->cfg, w)) { no("the flight's words are not right"); return 0; } if (!DESIGN.n) { no("nothing to fly"); return 0; } AtHome x; Flying* F = (Flying*)halloc(sizeof(Flying)); memset((void*)F, 0, sizeof *F); goTo(thePlace); if (F->begin(S, read, DESIGN.p, DESIGN.n, UPRIGHT, w)) return F; hfree(F); return 0; }
EX(ogStep) int ogStep(Flying* F, double dt, double aspect) { return F->step(dt, aspect); }
EX(ogEye) const double* ogEye(Flying* F) { return &F->eye->out.at.x; } // (cameras.h Eye::Out)
EX(ogPicture) const double* ogPicture(Flying* F, const double* P, double dt, int full, double reach) { return F->picture(P, dt, full != 0, reach); } // (picture.h Out)
// its body, made and drawn elsewhere (tools/native/app/figure.cpp): what that is made of (its block of numbers, its whole numbers, which part of the design each part is, how many, the design's; how long it is), and once made, given to the flight: how it's
// drawn, its lamps, its people, its screens and what they show, its seats' views and their names, one after another (step.h Berths; the last three lie where they are till ogEnd). Taken back (all 0) before it goes
struct Body { double d, n, number, np, parts, len; };
EX(ogBody) const Body* ogBody(Flying* F) { static Body o; double s[4]; game::sonicSize(F->d, F->n, ((const game::Head*)F->d)->radius, s); const auto p = [](const void* a) { return (double)(uptr)a; }; o = {p(F->d), p(F->n), p(F->going->number), (double)F->n[0], (double)OG::DESIGN.n, s[1]}; return &o; }
EX(ogWears) void ogWears(Flying* F, game::Vessel* S, game::Nav* N, game::Aboard* A, game::Displays* D, int looks, void* berths, const char* names, int len) {
  using namespace game; F->play->own = S; void** R = F->round->with; R[Whole::NAV] = N; R[Whole::CREW] = A; R[Whole::LIVE] = D; F->going->with[game::Going::SEATS] = berths; F->going->looks = looks; F->going->sits = -1; if (names) spText(F->going, game::Going::SEAT_NAMES, names, len);
}
EX(ogLeft) int ogLeft(const Flying* F) { const game::Vehicle A = game::vehicleAt(F->d, F->n); int k = 0; for (int i = 0; i < A.np; i++) k += A.P[i].alive != 0; return k; } // (how many of its parts are still on)
EX(ogSeat) int ogSeat(const Flying* F) { return (int)F->going->seat; } // (whose view it is, -1: from outside)
EX(ogHead) const double* ogHead(Flying* F) { return F->d; } // (flight.h HEAD)
EX(ogFx) game::Fx* ogFx(Flying* F) { return F ? F->fx : 0; } // (none: 0)
// ---- for what draws the World: its ground's own pictures as they were made, the numbers its layers begin with. alb, nor: W a side; shade: SR, what its hills shade; cover: nCover, a city's land cover (0: none). ogLent: they have been copied
struct Lent { double alb, nor, W, shade, SR, cover, nCover, H, N, half, step, city, bed, field, seed; };
EX(ogLand) const Lent* ogLand() {
  static Lent o; game::Making& m = game::theMaking(); const auto p = [](const void* a) { return (double)(uptr)a; }; o = {p(m.alb), p(m.nor), (double)(m.R + 1), p(m.shade.map), (double)m.shade.SR, m.data->spot.city ? p(m.paving) : 0, (double)m.nCover, p(m.H), (double)m.N, m.half, m.step, m.data->spot.city ? 1.0 : 0.0, p(m.bed), p(m.sky), (double)m.data->spot.seed}; return &o;
}
EX(ogLent) void ogLent() { plLet(0); }
// what is known of it for the choice of what its layers may need warmed (stage.h fact; the rest stays unsaid, and holds either way)
EX(ogFacts) void ogFacts(i8* f) { const game::Making& m = game::theMaking(); const auto& w = m.wx->s; const bool storm = w.dark > 0 || w.storm != 0; f[fact::city] = m.data->spot.city != 0; f[fact::reef] = m.bed && m.bed->reef != 0; f[fact::shore] = m.bed && m.bed->ni != 0; f[fact::rain] = w.rain > 0; f[fact::snow] = w.snow > 0; f[fact::cover] = w.cover > 0.01; f[fact::lamps] = w.lightsK > 0.29 || storm; f[fact::unlit] = w.lightsK < 0.31 || storm; f[fact::lights] = w.night != 0 || w.dark > 0.5 || storm; }
// what its hills shade, by the light as it is now (src/world.js relit): ms more of it, if the light has moved -> 1: all of it is there anew (ogLand's shade), to be sent
namespace game { struct Shading { V3 at; i32 has, busy; };
EX(ogShade) int ogShade(Shading* s, double ms) { const V3 d = theMaking().wx->s.lightDir; if (!s->has || len(d - s->at) > 0.01) { s->has = s->busy = 1; s->at = d; plShade(d.x, d.y, d.z); } if (!s->busy || plShadeRows(ms) > 0) return 0; s->busy = 0; return 1; } }
EX(ogEnd) void ogEnd(Flying* F) { F->end(); hfree(F); }
#undef OG
