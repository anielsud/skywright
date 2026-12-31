// A flight put together and taken apart again where there is no JavaScript to do it (tools/native/app/game.cpp). On the website src/making.js and src/roundK.js do this, for the World, the vehicle's figure and its crew
// are still objects there. All the rules are elsewhere, the same for both: what a design flies by (made.h), where it starts and how it is put there (starts.h), what a step is (step.h), what ends it (run.h).
//   the parts    what each part is, from a file made of the parts list (tools/native/app/parts.mjs), opened once
//   the words    a flight's own (run.h Sortie::cfg, JSON), as the page sends them. `stock`: which of the stock designs flies; without it the one on the hangar's bench (records.h)
//   the World    the place it is in now (here.h): its weather, runways and ground are its making's (place.h)
// Missing, for others make it: the vehicle's figure and its crew (vessel.h, aboard.h), its lamps, its seats' views and screens, what stands about. None is made up: a flight does without.
#pragma once
#include "step.h"
#include "starts.h"
#include "placeWhole.h"
#include "ladder.h"
#include "roadcar.h"
#include "screen.h"
namespace game { namespace outing {
struct Facts { double voice, blades, smoke, glass, wing, skid, light; V3 tip, dir; double seat; }; // (play.h Play::Fact's, but for the smoke's place and colour, which go by the design; tip, dir: a fireboat's cannon; seat: where someone gets out from beside: 1 a cockpit, 2 a car's body, 3 a fuselage: afoot.h outOf)
struct Kit_ { const char *ids, *names; const Facts* of; int n; u32 upright; }; static Kit_ KIT; static char why[200]; static int STOCKED = -1; /* (the stock design being taken: ogStocked) */
static const char* nth(const char* s, int k) { return Going::nth(s, k); }
static bool called(const char* a, const char* b) { while (*a && *a == *b) a++, b++; return *a == *b; }
static const char* no(const char* a, const char* b = "") { int n = 0; const char* L[2] = {a, b}; for (const char* s : L) while (*s && n < 199) why[n++] = *s++; why[n] = 0; return why; }

// the parts' file: { "SKYP", its version, the parts, then how many numbers of each of: Fact, Face, Col, Gist, the hulls' points, Facts; the bytes of the ids, of the names; which stock designs stand on their tails, a bit each }, 48 bytes; the numbers; the ids and the names, a 0 after each
static const char* parts(const u8* b, u32 n) {
  i32 h[12]; if (n < 48) return no("the parts' file is cut short"); memcpy(h, b, 48); if (h[0] != 0x50594b53 || h[1] != 2) return no("the parts' file is not one this app reads"); u32 all = 0; for (int k = 3; k < 9; k++) all += (u32)h[k]; const u32 ids = (u32)h[9], names = (u32)h[10];
  if (n != 48 + all * 8 + ids + names || h[3] * 8 != h[2] * (i32)sizeof(bench::Fact) || h[6] * 8 != h[2] * (i32)sizeof(made::Gist) || h[8] * 8 != h[2] * (i32)sizeof(Facts)) return no("the parts' file is not laid out as this app's parts are");
  AtHome x; double* d = (double*)halloc(all * 8 + 8); memcpy(d, b + 48, all * 8); const double *S = d + h[3], *C = S + h[4], *G = C + h[5], *H = G + h[6], *P = H + h[7];
  bench::benchFacts(d, h[2], S, h[4] / (i32)(sizeof(bench::Face) / 8), C, h[5] / (i32)(sizeof(bench::Col) / 8)); madeGists(G, h[2], H, h[7] / 3); Facts* of = (Facts*)halloc(h[8] * 8 + 8); memcpy(of, P, h[8] * 8); char* t = (char*)halloc(ids + names + 1); memcpy(t, b + 48 + all * 8, ids + names); hfree(d); KIT = {t, t + ids, of, h[2], (u32)h[11]}; return no("");
}

// ---- the flight's words
struct Words { char place[24], start[12], land[12], boat[12], mode[12], real[12], sky[16], moon[12]; double hour, stock, rwy, slot, sight; };
static int among(const char* s, const char* const* L, int n, int none) { for (int k = 0; k < n; k++) if (called(s, L[k])) return k; return none; }
static bool words(const char* cfg, Words& w) {
  w = {}; w.hour = 10; w.stock = w.sight = __builtin_nan(""); ::Json J(cfg, border::Border::len(cfg)); J.obj([&](::Json::Str k) {
    char* to = 0; int room = 12; double* v = 0; if (k.is("location")) { to = w.place; room = 24; } else if (k.is("start")) to = w.start; else if (k.is("landStart")) to = w.land; else if (k.is("boatStart")) to = w.boat; else if (k.is("mode")) to = w.mode; else if (k.is("realism")) to = w.real; else if (k.is("weather")) { to = w.sky; room = 16; } else if (k.is("moon")) to = w.moon; else if (k.is("time")) v = &w.hour; else if (k.is("stock")) v = &w.stock; else if (k.is("rwy")) v = &w.rwy; else if (k.is("mpSlot")) v = &w.slot; else if (k.is("sight")) v = &w.sight;
    if (to && J.at() == '"') { const ::Json::Str s = J.str(); if ((int)s.n < room) { memcpy(to, s.p, s.n); to[s.n] = 0; } } else if (v && J.at() != 'n') *v = J.num(); else J.skip(); });
  return J.done() && w.place[0];
}
// a number a place has (places.h), in a group of its own (0: none); none: what it is where the place says nothing of it
static double sited(const char* id, const char* group, const char* key, double none) {
  ::Json J(nature::PLACES); const auto take = [&](::Json::Str k) { if (k.is(key)) none = J.num(); else J.skip(); };
  J.obj([&](::Json::Str p) { if (!p.is(id)) { J.skip(); return; } J.obj([&](::Json::Str k) { if (!group) take(k); else if (k.is(group) && J.at() == '{') J.obj(take); else J.skip(); }); }); return none;
}
// a place's own spot for a seaplane, x and z (places.h waterStart); false: it names none
static bool lagoon(const char* id, double* o) { int n = 0; ::Json J(nature::PLACES); J.obj([&](::Json::Str p) { if (!p.is(id)) { J.skip(); return; } J.obj([&](::Json::Str k) { if (k.is("waterStart")) J.arr([&] { const double v = J.num(); if (n < 2) o[n] = v; n++; }); else J.skip(); }); }); return n >= 2; }
// where someone waits who starts at a park: so far behind its start, so far to its right (src/stuntPark.js, waterPark.js)
struct Behind { double back, side; };
static Behind behind(int start, int slot) { const bool odd = slot % 2 != 0; return start == starts::EVEL ? Behind{10. * slot, odd ? -4. : slot ? 4. : 0.} : start == starts::WATERPARK ? Behind{14. * ((slot + 1) / 2), slot ? odd ? -9. : 9. : 0.} : Behind{9. * slot, odd ? -7. : 0.}; }
static V3 waits(const sites::Park& P, int start, int slot) { const Behind b = behind(start, slot); return P.start + P.way({-b.back, 0, b.side}); }
static double facing(const sites::Park& P) { return P.yaw - PI / 2; } // (the way its lanes go: along its own x)
// where it starts, once chosen: what puts it there (starts.h SPAWN_*), the spot, the way it faces; road: on a street, found: by the new roads' own lanes; says: what it's told first; site: the place's own start, by name
struct Spot { int spawn, slot; double x, z, heading, over, ground; bool road, found, sees; V3 fwd; const char *says, *site; double to[2]; char name[32]; };
// the place's k-th street with something to see (places.h sights): where it is, about, what it faces, its name. No such one: false
static bool sight(const char* id, double k, Spot& s) {
  if (!(k >= 0)) return false; bool got = false; ::Json J(nature::PLACES); J.obj([&](::Json::Str p) { if (!p.is(id)) { J.skip(); return; } J.obj([&](::Json::Str a) { if (!a.is("sights")) { J.skip(); return; }
    int n = 0; J.arr([&] { if (n++ != (int)k) { J.skip(); return; } int i = 0; double v[4] = {}; J.arr([&] { if (i == 0) { const ::Json::Str t = J.str(); const u32 m = t.n < 31 ? t.n : 31; memcpy(s.name, t.p, m); s.name[m] = 0; } else { const double q = J.num(); if (i < 5) v[i - 1] = q; } i++; });
      s.x = v[0]; s.z = v[1]; s.to[0] = v[2]; s.to[1] = v[3]; s.fwd = unit(V3{v[2] - v[0], 0, v[3] - v[1]}); s.road = s.sees = got = true; s.found = false; }); }); }); return got;
}
static bool street(const Making& W, Spot& s, double k) {
  if (sight(W.data->id, k, s)) return true;
  const nature::Roadside& L = W.data->more->side; if (!L.starts) return false; const double* q = L.start; s.x = q[0]; s.z = q[1]; s.fwd = {q[2], 0, q[3]}; s.road = true; s.found = !L.city; return true; /* (as roadside.h has it. A city's: about where its own lanes are looked for, once they are in) */
}
// a street's start in the new roads: their own lane there, once it's in -> whether it is now, and wasn't
static bool lane(Spot& s) { if (!s.road || s.found) return false; double o[6]; if (!ways::start(s.x, s.z, o, s.sees ? s.to : 0)) return false; s.found = true; s.x = o[0]; s.over = o[1]; s.z = o[2]; s.fwd = {o[3], 0, o[4]}; return true; }
static const char* const STARTS[] = {"runway", "air", "water", "approach", "pad", "park", "road", "evel", "marina", "waterpark", "track"}; // (starts.h's, in its order: src/startChoice.js IDS)

enum { PART_IN = 16 };
// stock number k of designs.cpp stockAll's list -> its parts, 0: there's no such one, or it has a part the list hasn't
static int stock(const double* all, int k, Row<bench::Part>& P) {
  if (!all) return 0; const double *q = all + 1, *e = q + (int)all[0]; int n = (int)*q++; if (k < 0 || k >= n) return 0; for (int i = 0; i < k; i++) q += 1 + (int)*q * PART_IN; n = (int)*q++; P.n = 0; if (q + n * PART_IN > e) return 0;
  for (int i = 0; i < n; i++, q += PART_IN) { const char* id = (const char*)(uptr)q[0]; int at = -1; for (int j = 0; j < KIT.n && at < 0; j++) if (called(nth(KIT.ids, j), id)) at = j; if (at < 0) return 0; const auto one = [](double v) { return v == v ? v : 1; }; P.push({at, q[8] != 0, (i32)q[9], (i32)q[10], game::get(q + 1), {q[4], q[5], q[6], q[7]}, {one(q[11]), one(q[12]), one(q[13])}, q[14], q[15]}); } return n;
}
// what goes with a vehicle: the flight has it for the one you are in, and for the other one of yours, left standing (run.h TAKE, SWAP). lent: a street's car, of that kind and colour; parts: how many its design has; awake: how long its wheels and propellers still have to come to rest; wish: the seat chosen in it
struct Flown { i32* n; double* d; Play* play; Whole* round; Afoot* afoot; Caller* caller; Going* going; i32* seats; int kind, parts, type, colour; bool lent; double stall, awake, wish; };
struct Flying : Flown {
  OnePlace* home; Sortie* S; Fx* fx; Eye* eye; Perch* rig; Sight* sight; Heard* hears; Race* race; Approach* landing; Picture* pic; abroad::Abroad out; Flown left, spare; int start, strip, real; double t; V3 from; Spot at; double wings, deck; bool tail, spins, onward; /* (onward: it is the one you were in) */ /* (left: the other one, none: its d is 0; spare: while one is being taken, the one that stops being yours) */ /* (deck: the launch pad's, NaN: it doesn't start there) */ // (strip, stall: the runway it begins at and its stalling speed, for what the page is told: records.h)

  // ---- what each vehicle of yours needs made
  // its own numbers, of the design P, L: what that looks like -> which part of the design each of its parts is (in the arena)
  const i32* body(const bench::Part* P, int nP, const bench::Look& L) {
    const made::Made* M = made::made(P, nP, real); const int np = M->n[0], all = 32 + M->rows * 8; char* b = (char*)halloc((u32)all); memcpy(b, M->n, 24); memset(b + 24, 0, 8); memcpy(b + 32, M->d, (u32)M->rows * 8); n = (i32*)b; d = (double*)(b + 32); vehicleAt(d, n).h.oWave = sited(theMaking().data->id, "marina", "waves", 0.06); /* (the swell boats ride) */
    const i32* row = (const i32*)(M->d + M->rows); kind = starts::kind(L.boat != 0, L.car != 0, L.bike != 0, L.heli != 0, L.rocket != 0, L.vertical != 0, L.wingArea); parts = nP; stall = L.stall; wish = -1; seats = (i32*)halloc((u32)np * 4 + 4); seats[np] = 0; for (int k = 0; k < np; k++) seats[k] = (i32)KIT.of[P[row[k]].id].seat; return row;
  }
  void air() { const Head& h = *(const Head*)d; double o[4]; sonicSize(d, n, h.radius, o); round = rdNew(); round->with[Whole::SONIC] = sonicNew(fx, o[0], o[1], o[2], o[3], h.mach); } // (what it does to the air round it, and the frame it all goes through)
  Going& steps(const bench::Part* P, const i32* row, int np) { double* number = anew<double>(np + 1); for (int k = 0; k < np; k++) number[k] = row[k]; static double ids = 0; going = spNew(S, round, d, n, ++ids, number, np); going->with[Going::RIG] = rig; texts(P, row, np); return *going; }
  void named(const bench::Part* P) const { char* t = S->names; int room = (int)sizeof S->names - 2; for (int k = 0; k < n[0]; k++) { const char* q = nth(KIT.names, P[(int)going->number[k]].id); const int m = border::Border::len(q) + 1; if (m > room) break; memcpy(t, q, (u32)m); t += m; room -= m; } *t = t[1] = 0; } // (its parts, for what is said of them)

  // ---- into another vehicle (run.h TAKE, SWAP; on the website src/making.js take, swap)
  // the parked car numbered i, or a moving one: gone from the street, a vehicle there, and the one you are in. false: it can't be. Then its figure, and took(): whether that could be made
  bool take(int i, Row<bench::Part>& P, const double* all) {
    const bool stands = i >= STANDING; /* (a plane or a boat: a stock design, of `all` of them) */ const double* c = stands ? stTake(out.street, i) : rcTake(out.street, i); if (!c) { no("nobody can get into that"); return false; } const V3 x = get(c + 1); const double yaw = c[4]; const int what = stands ? i : (int)c[0], paint = stands ? 0 : (int)c[5]; const char* name = stands ? "" : rcNames(what); P.n = 0;
    STOCKED = stands ? (int)c[0] : -1; if (stands && !stock(all, STOCKED, P)) { stBack(out.street, i); no("no such stock design"); return false; }
    for (int r = 0; !stands && r < (int)c[6]; r++) { // (src/roadCar.js carDesign)
      const roadcar::Row& q = ((const roadcar::Row*)(c + 7))[r]; char id[40]; int m = 0; const char* const L[3] = {q.what == 0 ? "car_" : "carwheel_", name, q.what == 2 ? "_steer" : ""}; for (const char* s : L) while (*s && m < 39) id[m++] = *s++; id[m] = 0; int at = -1; for (int j = 0; j < KIT.n && at < 0; j++) if (called(nth(KIT.ids, j), id)) at = j;
      if (at < 0) { rcBack(out.street); no("the parts' file has no ", id); return false; } bench::Part p = {}; p.id = at; p.mirror = q.mirror != 0; p.colour = paint; p.parent = r ? 0 : -1; p.at = {q.x, q.y, q.z}; p.q = {0, 0, 0, 1}; p.size = {1, 1, 1}; p.power = p.burn = __builtin_nan(""); P.push(p); }
    rnLeave(S); rested(); onward = lent; spare = lent ? (Flown&)*this : left; const Flown was = *this; if (!lent) left = was; (Flown&)*this = {}; lent = true; type = what; colour = paint;
    AtHome y; const bench::Look L = *bench::look(P.p, P.n, false); const i32* r = body(P.p, P.n, L); const int np = n[0]; i32* own = (i32*)halloc((u32)np * 4 + 4); memcpy(own, r, (u32)np * 4); /* (what follows takes the arena) */
    { Vehicle A = vehicleAt(d, n); FL.EN = {}; FL.EN.shapes = WLD.nsh != 0; made::spawn(A, x.x, x.z, yaw, 0, false, 0, 0, x.y); } air(); const bool smokes = facts(P.p, own, np, false); play->out.t = was.play->out.t; play->out.tOff = was.play->out.tOff; /* (the flight's own clock goes on) */
    static const int SAME[] = {Whole::FX, Whole::EYE, Whole::SIGHT, Whole::WEATHER, Whole::WRECK, Whole::STREET, Whole::MOVERS, Whole::NAV_HELI, Whole::NAV_PLANE, Whole::PAD, Whole::RACE, Whole::APPROACH}, ALIKE[] = {Going::READ, Going::LAMPS, Going::HEARD, Going::TOWN}, SAID[] = {Going::TRACK, Going::RUNWAY}; for (int k : SAME) round->with[k] = was.round->with[k]; round->with[Whole::PLAY] = play; round->in = was.round->in;
    round->with[Whole::CALLER] = 0; if (kind <= 2) round->with[Whole::CALLER] = called_(L); if (((const Head*)d)->isBoat != 0) wakeNew(fx, d, n);
    play->stunts = was.play->stunts; play->water = was.play->water; play->street = was.play->street; afoot = rdAfoot(); rdGoes(afoot, was.afoot->you, was.afoot->down, was.afoot->crowd, seats); round->with[Whole::AFOOT] = afoot;
    Going &G = steps(P.p, own, np), &O = *was.going; cannons(P.p, own, np); hfree(own); for (int k : ALIKE) G.with[k] = O.with[k]; for (int k : SAID) if (O.text[k]) spText(&G, k, O.text[k], border::Border::len(O.text[k])); G.smokes = smokes; G.spawn = O.spawn; G.rwyH = O.rwyH; G.north = O.north; G.place = O.place; G.ctl = steered(L); G.shut = 0; G.fov = O.fov; G.t = O.t; return true;
  }
  // the car taken has its figure (the ones that show are the host's to turn over), or could not have one: then all is as it was. The one before it is an ordinary parked car again
  void took(bool ok, const bench::Part* P) {
    if (!ok) { const int what = type; ended(*this); if (onward) (Flown&)*this = spare; else { (Flown&)*this = left; left = spare; } spare = {}; if (what >= STANDING) stBack(out.street, what); else rcBack(out.street); on(); return; }
    if (spare.d) { if (spare.type >= STANDING) stBack(out.street, spare.type); else rcPut(out.street, spare.type, spare.colour, spare.d, spare.n); ended(spare); } spare = {}; named(P); left.awake = 8; on();
  }
  // into the other one of yours
  bool swap(const bench::Part* own, const bench::Part* taken) { if (!left.d) return false; rnLeave(S); rested(); const Flown was = *this; (Flown&)*this = left; left = was; left.awake = 8; play->out.t = was.play->out.t; play->out.tOff = was.play->out.tOff; round->in = was.round->in; afoot->you = was.afoot->you; named(lent ? taken : own); on(); return true; }
  void rested() { wish = rig->wish; } // (the seat you had there)
  static int steered(const bench::Look& L) { return (L.car != 0 || L.boat != 0) && L.heli == 0 ? 1 : L.rocket != 0 ? 2 : 0; }
  Caller* called_(const bench::Look& L) { caller = (Caller*)halloc(sizeof(Caller)); memset((void*)caller, 0, sizeof *caller); coNew(caller, kind, d, n, L.stall - L.stall == 0 ? hi(18, L.stall * 1.15) : INF); return caller; }
  void on() { if (((const Head*)d)->isBoat != 0) wakeNew(fx, d, n); spOn(going); rig->wish = wish; rdLeft(afoot, left.d, left.n, left.going ? left.going->id : 0); }
  void ended(Flown& f) { if (f.round) { if (Sonic* Z = (Sonic*)f.round->with[Whole::SONIC]) sonicEnd(fx, Z); } if (f.going) spEnd(f.going); if (f.play) plEnd(f.play); if (f.round) rdEnd(f.round); hfree(f.caller); hfree(f.afoot); hfree(f.seats); hfree(f.n); f = {}; }

  // P: the design, n of them; upright: it stands on its tail. In the place it is to fly in. false: it can't (why)
  bool begin(Sortie* s, RoState* read, const bench::Part* P, int nP, bool upright, const Words& w) {
    using namespace starts; if (!KIT.n) { no("the parts' file is not in"); return false; } S = s; home = thePlace; Making& W = theMaking(); static const char* const REAL[] = {"arcade", "pilot", "sim"}; real = among(w.real, REAL, 3, 1);
    { AtHome x; const bench::Look L = *bench::look(P, nP, upright); const i32* row = body(P, nP, L); const int np = n[0]; Vehicle A = vehicleAt(d, n); Head& h = A.h;
      // where: the start asked for, as this vehicle gets it here
      bool stands = false; for (int k = 0; k < np; k++) { const bench::Fact& f = *bench::factOf(P[row[k]].id); stands |= f.gear != 0 && (f.floats == 0 || f.skid != 0); }
      const bool car = L.car != 0 && L.heli == 0, afloat = L.boat != 0 || L.floats != 0 || called(w.start, "water"); at = {}; at.slot = (int)clampd(w.slot, 0, 15); starts::Place here = {}; double sea[3] = {}, river[3] = {}; int wet = 0; const Built* B = W.built;
      if (afloat) { double own[2] = {}; const bool named = lagoon(W.data->id, own), flows = W.data->start(river); wet = water(named, own[0], own[1], flows, sea[0], sea[1]); if (wet == 2) memcpy(sea, river, 24); } here.water = wet != 0;
      whole::Site site = {}; here.site = whole::siteOf(W, L.heli != 0, L.boat != 0, site); here.afloat = site.afloat; Peers* others = together(); here.busy = others && here.site && others->near(site.x, site.z, site.r + 10, site.y, 40, false); /* (src/making.js siteBusy) */ if (B && B->launch) { const Launch& L = *B->launch; here.padOK = !(others && others->near(L.x, L.z, 30, L.top + 3, 40, true)); } /* (someone on it, or just over it: src/making.js padBusy) */ deck = __builtin_nan(""); const sites::Park* wetPark = B && B->park[2].there ? &B->park[2] : 0; here.wpark = wetPark != 0;
      const int land = among(w.land, STARTS, 11, PARK); const sites::Park* lot = 0; Spot on = {}; if (car) { if (land == ROAD) here.park = street(W, on, w.sight); else if (land == TRACK && raceway::of(W.data)) here.park = true; else { lot = B && land == EVEL && B->park[1].there ? &B->park[1] : B && B->park[0].there ? &B->park[0] : 0; here.park = lot != 0; } }
      shut(car && land == TRACK && !called(w.mode, "landing") ? (w.sight > 0 ? (int)w.sight : 0) : -1); /* (the race circuit: landmarks.h) */
      const Choice c = choose({L.car != 0, L.boat != 0, L.heli != 0, L.vertical != 0, L.floats != 0, L.wingArea, stands, h.hasEngine != 0}, {among(w.start, STARTS, 11, RUNWAY), land, among(w.boat, STARTS, 11, MARINA), called(w.mode, "landing")}, here);
      strip = w.rwy >= 1 && w.rwy < W.nStrip ? (int)w.rwy : 0; if (others) { int a = 0, m = W.nStrip; if (W.data->spot.real) for (int q = W.data->spot.real; q; q = plan::own(q).next) { m = plan::own(q).nRun; if (strip < a + m) break; a += m; } /* (one of that airport's) */ for (int k = 0; k < m; k++) { const Making::Strip& R = W.strip[a + k]; const double v[4] = {R.x, R.z, R.len / 2 + 300, way(R.turn)}; memcpy(others->rwy + k * 4, v, 32); } strip = a + others->runway(m, W.data->spot.rwyH + 25); } /* (in a session: the one with the fewest pilots on it) */ const Making::Strip& Y = W.strip[strip]; FL.EN = {}; FL.EN.shapes = WLD.nsh != 0; Seated put_ = {}; start = c.start; const int slot = at.slot; at.spawn = c.spawn; at.site = c.site ? site.name : 0;
      if (c.spawn == SPAWN_WATERPARK) { const V3 q = waits(*wetPark, WATERPARK, slot); at.x = q.x; at.z = q.z; at.heading = facing(*wetPark); }
      else if (c.spawn == SPAWN_AFLOAT || c.spawn == SPAWN_STAND) { at.x = site.x; at.z = site.z; at.heading = site.heading; at.over = site.y; if (site.afloat) { const V3 q = site.beside(slot); at.x = q.x; at.z = q.z; } }
      else if (c.spawn == SPAWN_WATER) { at.x = sea[0]; at.z = sea[1]; at.heading = sea[2]; }
      else if (c.spawn == SPAWN_PARK) { if (lot) { const V3 q = waits(*lot, lot == &B->park[1] ? EVEL : PARK, slot); at.x = q.x; at.z = q.z; at.heading = facing(*lot); if (lot == &B->park[1]) at.says = "DAREDEVIL CANYON JUMP! Full gas, hit the rocket strip!"; } else if (land == TRACK && raceway::of(W.data)) { const V3 q = raceway::grid(slot); at.x = q.x; at.z = q.z; at.heading = raceway::HEADING; } else { on.spawn = at.spawn; on.slot = slot; at = on; lane(at); if (at.sees) at.says = at.name; } }
      if (c.spawn == SPAWN_NONE || c.spawn == SPAWN_RUNWAY || c.spawn == SPAWN_PAD) put_ = seat(A, c.start == AIR || c.start == APPROACH ? c.start : RUNWAY, {Y.x, Y.len, Y.h, Y.z, way(Y.turn)}, L.heli != 0, L.vertical != 0, L.stall, slot); else stand(A); at.ground = groundAt(h.xx, h.xz, INF).h; wings = L.stall; tail = L.vertical != 0; spins = L.heli != 0;
      border::game::Controls& C = *border::controlsOf(*S->B); const int ctl = steered(L); C.setVehicle(ctl); C.setThrottle(put_.throttle); C.look.yaw = C.look.pitch = 0; C.look.dist = 1; from = V(h, x);

      // what it runs into and leaves behind, in the World's own memory
      goTo(home); fx = fxNew(3000, 1500); air(); if (h.isRocket != 0) rushNew(fx); if (h.isBoat != 0) wakeNew(fx, d, n);
      const bool running = start == AIR || start == APPROACH, smokes = facts(P, row, np, running); if (kind <= 2) called_(L);
      if (called(w.mode, "rings")) { race = (Race*)halloc(sizeof(Race)); race->begin(W.data->spot.seed, W.data->spot.cloudBase, real, h.radius); } else if (called(w.mode, "landing")) { landing = (Approach*)halloc(sizeof(Approach)); landing->begin(put_.plan.s != 0 ? put_.plan.s : 1, Y.x, Y.z, Y.turn, Y.len, Y.width); }
      eye = rigNew(); sight = (Sight*)halloc(sizeof(Sight)); memset((void*)sight, 0, sizeof *sight); pic = pcNew(); void** R = round->with; R[Whole::PLAY] = play; R[Whole::FX] = fx; R[Whole::EYE] = eye; R[Whole::SIGHT] = sight; R[Whole::WEATHER] = W.wx; R[Whole::WRECK] = W.wreck; R[Whole::CALLER] = caller; R[Whole::RACE] = race; R[Whole::APPROACH] = landing;

      // the step's, the session's
      AtHome y; afoot = rdAfoot(); rdGoes(afoot, 0, 0, 0, seats); R[Whole::AFOOT] = afoot; rig = spPerch(); Going& G = steps(P, row, np); G.with[Going::READ] = read;
      G.smokes = smokes; G.spawn = G.rwyH = W.data->spot.rwyH; G.north = W.data->spot.north; static const char* const SPACES[] = {"open", "alpine", "canyon", "islands"}; G.place = among(W.data->id, SPACES, 4, 0); G.ctl = ctl; G.shut = 0; G.fov = 60;
      if (landing) { const char* name = landing->end > 0 ? Y.name : Y.back; spText(&G, Going::RUNWAY, name, border::Border::len(name)); } cannons(P, row, np); named(P);
      goesAbout(R, G);
      h.engineRunning = play->out.on;
    }
    S->made(p_clock(), kind, real); if (at.says) S->later(p_clock(), 3800, Sortie::T_PARK); S->stays = going->shut != 0; return true;
  }
  // what goes about there, and what it can do to you and you to it (last: it takes the arena)
  void goesAbout(void** R, Going& G) {
    Making& W = theMaking(); if (abroad::F_.on) out.begin(W); play->stunts = W.built ? W.built->stunts : 0; play->water = W.built ? W.built->water : 0; play->street = out.street; R[Whole::STREET] = out.street; R[Whole::MOVERS] = out.movers; if (out.movers) { R[Whole::NAV_HELI] = out.lit(game::HELI); R[Whole::NAV_PLANE] = out.lit(game::PLANE); }
    rdGoes(afoot, 0, out.down, out.folk, seats); G.with[Going::LAMPS] = out.lights; listens(W, G);
  }
  // what of the place there is to hear (heard.h): the traffic, planes and birds, its towns and railways, a city's streets (as src/soundK.js Hears has it)
  void listens(Making& W, Going& G) {
    static const char* const LOUD[] = {"", "lauterbrunnen", "alpine", "nyc"}; const nature::PlaceData& P = *W.data; AtHome h; u8 big[cars::TYPES] = {}; static const int HEAVY[] = {cars::tanker, cars::garbage, cars::citybus, cars::schoolbus, cars::firetruck, cars::towtruck}; for (int t : HEAVY) big[t] = 1;
    hears = (Heard*)halloc(sizeof(Heard)); memset((void*)hears, 0, sizeof *hears); hears->begin(among(P.id, LOUD, 4, 0), (u32)(W.dice ^ 0x5bd1e995), big, cars::TYPES);
    int nT; { nature::InLand s; nT = W.data->townsIn(W.half); } double* T = anew<double>(nT * 3 + 1); for (int k = 0; k < nT; k++) { const double* t = P.list.p + k * 5; T[k * 3] = t[0]; T[k * 3 + 1] = t[1]; T[k * 3 + 2] = t[2]; }
    const int n = P.track.n / 2; i32* of = anew<i32>(n + 1); for (int k = 0, v = 0; k < P.trackEnd.n; k++) for (const int end = P.trackEnd.p[k] >> 1; v < end; v++) of[v] = k; /* (trackEnd: placeData.h) */
    hears->real = 1; hears->about(T, nT, P.track.p, of, n); G.with[Going::HEARD] = hears; G.with[Going::TOWN] = W.of & Making::OF_CITY ? HITS.town : 0;
  }
  Peers* together() const { return S->B->take<border::Online>().on != 0 ? S->B->its<Peers>(border::Online::NO) : 0; } // (the others, in a session)
  // put where it starts, on the ground or the water
  void stand(Vehicle& A) const {
    double x = at.x, z = at.z, way = at.heading; if (at.road) { x -= at.fwd.x * 12 * at.slot; z -= at.fwd.z * 12 * at.slot; way = jatan2(-at.fwd.x, -at.fwd.z); } made::spawn(A, x, z, way, 0, false, 0, 0, at.sees && at.found ? at.over + .5 : INF);
    if (at.spawn == starts::SPAWN_STAND) A.h.xy += at.over - groundAt(x, z, INF).h - 0.031; /* (on a roof: just touching its deck, no first moment in the air to spin a rotor up) */
  }
  bool seated() const { return at.spawn == starts::SPAWN_PARK || (at.spawn == starts::SPAWN_RUNWAY && start != starts::AIR && start != starts::APPROACH); } // (it starts on the ground)
  // what is under a start on the ground in, as it will stay (src/world.js seatIn): the street under a wheel that comes in later throws it up
  bool under() const {
    if (!seated()) return true; const double x = from.x, z = from.z; if (MAP.on && !squares::inAll(x - 2, z - 2, x + 2, z + 2)) return false;
    const squares::Slot* s = MAP.on ? squares::slotAt(x, z) : 0; return !s || !s->is || s->n || s->lost & 2;
  }
  // the loading screen about to go: a start on the ground put there again, where that has come in since and isn't as it was (src/making.js reseat) -> whether it was
  bool settled() {
    if (!seated()) return false; Vehicle A = vehicleAt(d, n); const bool found = lane(at); if (!found && ab(groundAt(from.x, from.z, INF).h - at.ground) <= 0.001) return false;
    FL.EN = {}; FL.EN.shapes = WLD.nsh != 0; if (at.spawn == starts::SPAWN_PARK) stand(A); else { const Making::Strip& Y = theMaking().strip[strip]; starts::seat(A, starts::RUNWAY, {Y.x, Y.len, Y.h, Y.z, starts::way(Y.turn)}, spins, tail, wings, at.slot); }
    from = V(A.h, x); at.ground = groundAt(from.x, from.z, INF).h; for (int k = 0; k < A.nw; k++) A.Wh[k].comp = A.Wh[k].contact = 0; eye->forget(Eye::LIVE); return true;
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

  // the lens, for what the page writes over the picture: name tags, the arrow to a target (readouts.h; on the website the page's own camera has it). Seen as far as anything is
  void lens(double aspect) {
    RoState* Z = (RoState*)going->with[Going::READ]; if (!Z || !(aspect > 0)) return; const double a = (eye->out.fov > 0 ? eye->out.fov : 60) * PI / 360, f = fcos(a) / fsin(a), N = 0.5, D = 1e6; double* P = Z->in.proj; for (int i = 0; i < 16; i++) P[i] = 0; P[0] = f / aspect; P[5] = f; P[10] = -(D + N) / (D - N); P[11] = -1; P[14] = -2 * D * N / (D - N);
  }
  // ---- a frame's step. aspect: the picture's -> whether it was flown (else it's paused)
  bool step(double dt, double aspect) {
    Whole::In& I = round->in; const Head& h = *(const Head*)d; I.now = p_clock(); I.built = WLD.nsh != 0; I.seen = 1; I.deck = deck; I.boat = h.isBoat; I.clock = t - 4140 * fl(t / 4140); I.at = eye->out.at; { Making& W = theMaking(); I.fresh = W.streets_ && !sqReady(W.streets_); if (out.folk) crStep(out.folk, I.at.x, I.at.y, I.at.z, t, 0); }
    Going& G = *going; { const Launch* L = (const Launch*)round->with[Whole::PAD]; G.arm = L && (!L->stands || L->armT > 0.8); } G.aspect = aspect; G.t = t; G.crowdT = out.folk ? I.clock : 0; lens(aspect); const bool flown = G.step(dt); if (flown) t += dt; if (flown && left.d && left.awake > 0) { left.awake -= dt; if (((const Head*)left.d)->dead == 0) vsOther(left.play->own, (Aboard*)left.round->with[Whole::CREW], left.d, left.n, dt, 0, G.spawn, 0); } /* (src/making.js change) */ G.fov = eye->out.fov > 0 ? eye->out.fov : 60; return flown;
  }
  // how its picture is taken, from its camera: P: the lens (its first and sixth numbers are the lens's own), half: the core's half side, reach: how far the far ground goes
  const double* picture(const double* P, double dt, bool full, double reach) { Picture::In& I = pic->in; const Eye::Out& E = eye->out; I.at = E.at; I.q = E.q; I.wide = P[0]; I.tall = P[5]; I.half = theMaking().half; I.reach = reach; going->picture(*pic, dt, full); return &pic->out.u; }
  void end() {
    out.end(); if (left.d) ended(left); ended(*this); if (fx) fxEnd(fx); if (eye) rigEnd(eye); if (pic) pcEnd(pic); hfree(sight); if (hears) hsEnd(hears); hfree(hears); hfree(race); hfree(landing); hfree(rig); memset((void*)this, 0, sizeof *this);
  }
};
static Row<bench::Part> DESIGN, TAKEN, NEXT; static bool UPRIGHT; // (the one that flies next; the street's car that is yours, the one being taken)
} }
using game::outing::Flying;
#define OG game::outing
EX(ogParts) const char* ogParts(const u8* b, u32 n) { return OG::parts(b, n); } // ("": they are in; else what is wrong with the file)
EX(ogWhy) const char* ogWhy() { return OG::why; }
// the design to fly: stock number k (stock)
EX(ogStock) int ogStock(const double* all, int k) { AtHome x; const int n = OG::stock(all, k, OG::DESIGN); if (n) OG::UPRIGHT = OG::KIT.upright >> k & 1; return n; }
// the words of the flight asked for -> the place, the hour, the weather (looks.h WEATHERS), the moon's age (NaN: today's), the stock design (NaN: the bench's); 0: they aren't right
EX(ogWords) const char* ogWords(game::Sortie* S, double* o) {
  using namespace OG; static Words w; if (!words(S->cfg, w)) return 0; int k = 0, at = 0; ::Json J(nature::WEATHERS); J.obj([&](::Json::Str id) { if (w.sky[0] && id.is(w.sky)) k = at; at++; J.skip(); });
  o[0] = w.hour; o[1] = k; o[2] = called(w.moon, "full") ? 14.77 : called(w.moon, "half") ? 7.38 : called(w.moon, "crescent") ? 3.5 : called(w.moon, "new") ? 0 : __builtin_nan(""); o[3] = w.stock; return w.place;
}
EX(moonAge) double moonAge(double ms) { constexpr double SYNODIC = 29.530588853, NEW_MOON_2000 = 947182440.0 / 86400; const double d = ms / 86400000 - NEW_MOON_2000; return d - SYNODIC * fl(d / SYNODIC); } // (days since the last new moon at a time (ms since 1970): from a known one, 2000-01-06 18:14 UTC, and the synodic month)
// the one that flies next, or (bench) the one on the hangar's bench, as designs.cpp stockAll writes one: how many parts, then 16 numbers each. In the session's arena
static double* designRows(const game::bench::Part* P, int n, double* q) {
  using namespace OG; for (int i = 0; i < n; i++, q += PART_IN) { const game::bench::Part& p = P[i]; const double v[PART_IN] = {(double)(uptr)nth(KIT.ids, p.id), p.at.x, p.at.y, p.at.z, p.q.x, p.q.y, p.q.z, p.q.w, (double)(p.mirror != 0), (double)p.colour, (double)p.parent, p.size.x, p.size.y, p.size.z, p.power, p.burn}; memcpy(q, v, sizeof v); } return q;
}
EX(ogDesign) const double* ogDesign(int bench) { using namespace OG; const game::bench::Part* P = bench ? game::bench::B.P.p : DESIGN.p; const int n = bench ? game::bench::B.P.n : DESIGN.n; areset(); double* o = anew<double>(1 + n * PART_IN); o[0] = n; designRows(P, n, o + 1); return o; }
// the design whose picture is wanted (yard.h POSE): [its id, how wide, how high, nose up, where its paint scheme's name is, how many parts, those]; once. 0: none is
EX(hgPosing) int hgPosing() { const auto& Q = game::bench::POSE; return Q.on && Q.whole; } // (whether there is one)
EX(hgPose) const double* hgPose() { auto& Q = game::bench::POSE; if (!Q.on || !Q.whole) return 0; Q.on = false; areset(); double* o = anew<double>(6 + Q.P.n * OG::PART_IN); const double v[6] = {Q.id, (double)Q.w, (double)Q.h, (double)Q.up, (double)(uptr)Q.scheme.p, (double)Q.P.n}; memcpy(o, v, sizeof v); designRows(Q.P.p, Q.P.n, o + 6); return o; }
EX(ogNew) Flying* ogNew(game::Sortie* S, game::RoState* read) { using namespace OG; Words w; if (!words(S->cfg, w)) { no("the flight's words are not right"); return 0; } if (!DESIGN.n) { no("nothing to fly"); return 0; } AtHome x; Flying* F = (Flying*)halloc(sizeof(Flying)); memset((void*)F, 0, sizeof *F); goTo(thePlace); if (F->begin(S, read, DESIGN.p, DESIGN.n, UPRIGHT, w)) return F; hfree(F); return 0; }
// another vehicle to be in (run.h TAKE, SWAP), once its figure is there: ogTake -> the parked car's design, as ogDesign has one (0: it can't be taken: ogWhy), then ogTook; ogSwap: the other one of yours -> 0: there is none; 1: the one you came with, 2: the car. ogKind: which kind you are in
EX(ogTake) const double* ogTake(Flying* F, int i, const double* all) { using namespace OG; { AtHome x; if (!F->take(i, NEXT, all)) return 0; } areset(); double* o = anew<double>(1 + NEXT.n * PART_IN); o[0] = NEXT.n; designRows(NEXT.p, NEXT.n, o + 1); return o; }
EX(ogStocked) int ogStocked() { return OG::STOCKED; } // (which stock design that is; -1: a car)
EX(ogTook) void ogTook(Flying* F, int ok) { AtHome x; if (ok) { OG::TAKEN.n = 0; for (int k = 0; k < OG::NEXT.n; k++) OG::TAKEN.push(OG::NEXT.p[k]); } F->took(ok != 0, OG::TAKEN.p); }
EX(ogSwap) int ogSwap(Flying* F) { return F->swap(OG::DESIGN.p, OG::TAKEN.p) ? 1 + F->lent : 0; }
EX(ogKind) int ogKind(const Flying* F) { return F->kind; }
// (tests) whoever is on foot stood beside: 1 the nearest parked car someone can get into, 2 the other vehicle of yours, 3 nothing, 90 m off; 5 the nearest parked plane, 6 a moored boat; 4: that other one stood 14 m ahead of the one you are in; 7: whoever is on foot, 8: the one you are in, in the way of a train that is a second off -> how many cars are parked
EX(ogStand) int ogStand(Flying* F, int by) {
  if (by == 7 || by == 8) {
    using namespace game; const Street& S = *F->out.street; Head& h = *(Head*)F->d; if (!S.rails) return -1; bool found = false; V3 at = {0, 0, 0}, way = at; S.rails->near(S.clock + 1, V(h, x), 1e6, [&](int, int, int, int, u32, V3 p, V3 d, bool head, bool, double v) { if (found || !head || v < 12 || (by == 7 && ab(gridAt(p.x, p.z) - p.y) > 0.6)) return; found = true; at = p; way = d; });
    if (!found) return -2; if (by == 8) { h.xx = at.x; h.xy = at.y + 1; h.xz = at.z; h.vx = h.vy = h.vz = 0; } else if (F->afoot->you) F->afoot->you->place(at.x, at.z, 0, at.y + 1.5); return 1;
  }
  using namespace game; Street& S = *F->out.street; Walker* w = F->afoot->you; const Head& h = *(const Head*)F->d; if (by == 4 && F->left.d) { Head& o = *(Head*)F->left.d; const V3 to = V(h, x) + rot({0, 0, -14}, {h.qx, h.qy, h.qz, h.qw}); o.xx = to.x; o.xz = to.z; o.xy = V(h, x).y + 1; return S.nP; } if (!w || !by) return S.nP; V3 at = V(h, x), to = at; const auto put = [&] { w->place(to.x, to.z, jatan2(to.x - at.x, to.z - at.z), at.y + 1.5); };
  if (by == 1) { const Parked* q = 0; for (int k = 0; k < S.nP; k++) { const Parked& p = S.P[k]; if (roadcar::spec(S.kinds[(int)p.type]) && (!q || hyp2(p.x - at.x, p.z - at.z) < hyp2(q->x - at.x, q->z - at.z))) q = &p; } if (!q) return -1; at = {q->x, q->y, q->z}; to = {q->x - q->c * 1.9, q->y, q->z + q->s * 1.9}; put(); }
  if (by == 5 || by == 6) { FL.EN = {}; FL.EN.shapes = WLD.nsh != 0; // (a parked plane, not a glider, a moored boat: from the side there is to stand on)
    bool found = false; double d; for (int j = 0; j < S.nStand && !found; j++) { const Waits& q = S.stands[j]; if (q.what != by - 5 || q.gone || q.stock == 2 || q.stock == 7) continue; at = {q.x, q.y, q.z}; /* (not every boat lies at a dock) */
      for (int a = 0; a < 32 && !found; a++) for (double r = 1; r < 25 && !found; r += 0.5) { const V3 p = at + V3{fsin(a * PI / 16) * r, 0, fcos(a * PI / 16) * r}; const At g = made::under(p.x, p.z, at.y + 2.5); if (g.type == T_WATER || ab(g.h - at.y) > 2) continue; if (S.standingBy({p.x, g.h, p.z}, unit(at - p), AT_HAND, false, d) == j && d > 0.8) { to = {p.x, g.h, p.z}; found = true; } } }
    if (!found) return -2; at.y = to.y; put(); }
  if (by == 2 && F->left.d) { at = V(*(const Head*)F->left.d, x); to = at - V3{3.2, 0, 0}; put(); } if (by == 3 || by >= 100) { to = at + V3{by == 3 ? 90. : by, 0, 0}; put(); } return S.nP;
}
EX(ogStands) const double* ogStands(Flying* F, int k) { return stSay(F->out.street, k); } // (tests: what stands about, standing.h)
EX(ogOther) double* ogOther(Flying* F) { return F->left.d ? &((game::Head*)F->left.d)->xx : 0; } // (tests: where the other one of yours is)
EX(ogUnder) int ogUnder(const Flying* F) { return F->under(); } // (the loading screen waits for it: the app's; the website's asks World.seatIn)
EX(ogSettled) int ogSettled(Flying* F) { return F->settled(); } // (its place's files are in, its loading screen is about to go)
EX(ogStep) int ogStep(Flying* F, double dt, double aspect) { return F->step(dt, aspect); }
EX(ogEye) const double* ogEye(Flying* F) { return &F->eye->out.at.x; } // (cameras.h Eye::Out)
// what is laid over the picture, where there is no page to say it (on the website src/gfx/layers/screen.js, ladder.js and sites.js do), after ogPicture
//   ogScreen   the effects on the whole of it (screen.h) and the sun's flare; has: those its quality has (stage.h screen); cam: the camera, its view, its lens; flare: 8 numbers (show.h D_FLARE v + 1) -> the hot air (sonic.h)
//   ogLadder   a rocket's pitch ladder (ladder.h) -> is it to be seen      ogRings   the ring race (missions.h), 0: none      ogChute   your parachute (afoot.h Chute)
EX(ogScreen) const void* ogScreen(Flying* F, game::Screen* s, int has, int full, const double* cam, double aspect, double* flare) {
  using namespace game; const Picture::Out& o = F->pic->out; const Weather& X = *theMaking().wx; const game::V3 c = X.s.sunCol; const double f[8] = {o.u, o.v, o.flare, aspect, c.x, c.y, c.z, 0}; memcpy(flare, f, sizeof f); if (!s) return 0;
  ScreenNow n = {(double)(has & (full ? ~0 : ~(Screen::SHIMMER | Screen::AO))), o.shock, {o.u, o.v}, o.shafts, {c.x, c.y, c.z}, o.clock, {0.04, 0.25, 8, 1200, 1.5}, {}}; memcpy(n.cam, cam, sizeof n.cam); s->now = n; return F->round->with[Whole::SONIC];
}
EX(ogLadder) int ogLadder(Flying* F, game::LadderIn* o, double w, double h, double pw, double ph, const double* P) {
  using namespace game; const Head& H = *(const Head*)F->d; const Eye::Out& E = F->eye->out; const int mode = (int)F->rig->mode; LadderAsk a = {(double)(F->going->S->foot != 0), H.dead, H.isRocket, H.rocketK, (double)(((int)F->going->due & RoState::HIDDEN) != 0), (double)(mode == Eye::CHASE || mode == Eye::COCKPIT), (double)(mode == Eye::COCKPIT), w, h, pw, ph, {E.q.x, E.q.y, E.q.z, E.q.w}, {}, {H.qx, H.qy, H.qz, H.qw}, {H.vx, H.vy, H.vz}};
  memcpy(a.proj, P, sizeof a.proj); return ladderFrom(*o, a);
}
EX(ogRings) const void* ogRings(const Flying* F) { return F->race; }
EX(ogChute) const void* ogChute(const Flying* F) { return &F->afoot->chute; }
EX(ogPicture) const double* ogPicture(Flying* F, const double* P, double dt, int full, double reach) { return F->picture(P, dt, full != 0, reach); } // (picture.h Out)
// its body, made and drawn elsewhere (tools/native/app/figure.cpp): what that is made of (its block of numbers, its whole numbers, which part of the design each part is, how many, the design's; how long it is), and once made, given to the flight: how it's
// drawn, its lamps, its people, its screens and what they show, its seats' views and their names, one after another (step.h Berths; the last three lie where they are till ogEnd). Taken back (all 0) before it goes
struct Body { double d, n, number, np, parts, len; };
EX(ogBody) const Body* ogBody(Flying* F) { static Body o; double s[4]; game::sonicSize(F->d, F->n, ((const game::Head*)F->d)->radius, s); const auto p = [](const void* a) { return (double)(uptr)a; }; o = {p(F->d), p(F->n), p(F->going->number), (double)F->n[0], (double)F->parts, s[1]}; return &o; }
EX(ogWears) void ogWears(Flying* F, game::Vessel* S, game::Nav* N, game::Aboard* A, game::Displays* D, int looks, void* berths, const char* names, int len) {
  using namespace game; F->play->own = S; void** R = F->round->with; if (D) D->north = F->going->north; R[Whole::NAV] = N; R[Whole::CREW] = A; R[Whole::LIVE] = D; F->going->with[game::Going::SEATS] = berths; F->going->looks = looks; F->going->sits = -1; if (names) spText(F->going, game::Going::SEAT_NAMES, names, len);
}
EX(ogOut) void ogOut(Flying* F, game::Walker* W) { F->afoot->you = W; } // (whoever gets out of it: step.h SP_OUTS. 0: gone)
EX(ogOn) const double* ogOn(const Flying* F) { static double o[6]; const game::Walker* W = F->afoot->you; const bool on = W && F->S->foot != 0; if (!on) return 0; o[0] = W->F.x.x; o[1] = W->F.x.y; o[2] = W->F.x.z; o[3] = W->F.head; o[4] = W->walked; o[5] = W->down; return o; } // (someone on foot: where, which way they face, how far they've gone, whether they're down; 0: nobody)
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
EX(ogFacts) void ogFacts(i8* f) { const game::Making& m = game::theMaking(); const auto& w = m.wx->s; const bool storm = w.dark > 0 || w.storm != 0; f[fact::city] = m.data->spot.city != 0; f[fact::crowd] = m.folk != 0; f[fact::reef] = m.bed && m.bed->reef != 0; f[fact::shore] = m.bed && m.bed->ni != 0; f[fact::rain] = w.rain > 0; f[fact::snow] = w.snow > 0; f[fact::cover] = w.cover > 0.01; f[fact::lamps] = w.lightsK > 0.29 || storm; f[fact::unlit] = w.lightsK < 0.31 || storm; f[fact::lights] = w.night != 0 || w.dark > 0.5 || storm; }
// what its hills shade, by the light as it is now (src/world.js relit): ms more of it, if the light has moved -> 1: all of it is there anew (ogLand's shade), to be sent
namespace game { struct Shading { V3 at; i32 has, busy; };
EX(ogShade) int ogShade(Shading* s, double ms) { const V3 d = theMaking().wx->s.lightDir; if (!s->has || len(d - s->at) > 0.01) { s->has = s->busy = 1; s->at = d; plShade(d.x, d.y, d.z); } if (!s->busy || plShadeRows(ms) > 0) return 0; s->busy = 0; return 1; } }
// what goes about on this flight (abroad.h): the street, its signals, the movers, whether its birds are gulls, how many boats; which lamps the plane in the circuit has lit, the helicopter (0: there is none); the streets' clock
EX(ogGoes) const double* ogGoes(const Flying* F) { if (!F || !F->out.street) return 0; static double o[9]; const auto p = [](const void* a) { return (double)(uptr)a; }; const game::abroad::Abroad& A = F->out; const auto lit = [&](int k) { return A.movers->R[k].on ? p(A.nav[k].on) : 0; }; const double q[9] = {p(A.street), p(A.lights), p(A.movers), A.street->nF ? A.street->F[0].gull : 0, (double)A.movers->nB, lit(game::PLANE), lit(game::HELI), F->round->in.clock, A.street->rolling ? p(A.street) : 0}; memcpy(o, q, sizeof o); return o; }
EX(ogFallers) game::Fallers* ogFallers(Flying* F) { return F->out.down; } // (those of the crowd knocked over: a figure each is still to be made, afoot.h flFigure. 0: no crowd here)
// (tests) what of it there is: the new roads' cars that are on a road, how fast all the cars go, together, birds alive, boats, the first one's x and z, the helicopter's place, the plane's, squares with people in them, people drawn, those down, signals near, cars parked within 600 m, how far the worst of them is off the ground, squares the cars or the people still hold that are gone
EX(ogAbout) const double* ogAbout(const Flying* F) {
  static double o[19]; memset(o, 0, sizeof o); if (!F || !F->out.street) return o; o[18] = F->out.stale(); const game::abroad::Abroad& A = F->out; game::Street& S = *A.street; using game::put; areset(); double* w = anew<double>((S.nc + 1) * 12); o[0] = S.where(w); for (int k = 0; k < S.nc; k++) o[1] += S.C[k].v; for (int k = 0; k < S.nB; k++) o[2] += S.B[k].alive != 0;
  o[3] = A.movers->nB; if (A.movers->nB) { o[4] = A.movers->B[0].x; o[5] = A.movers->B[0].z; } put(o + 6, A.movers->R[game::HELI].p); put(o + 9, A.movers->R[game::PLANE].p); if (A.folk) { o[12] = A.folk->said.chunks; o[13] = A.folk->said.people; } if (A.down) o[14] = A.down->n; if (A.lights) o[15] = A.lights->nNear;
  if (const auto* g = A.streets) { game::crew::There here(g->home); for (int k = 0; k < S.nP; k++) { const auto& c = S.P[k]; if (hyp2(c.x - S.camx, c.z - S.camz) > 600) continue; o[16]++; o[17] = hi(o[17], ab(c.y - .03 - ::game::gridAt(c.x, c.z))); } } return o; }
EX(ogEnd) void ogEnd(Flying* F) { F->end(); hfree(F); }
#undef OG
