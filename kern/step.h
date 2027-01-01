// A step of the flight, whole, in one call (src/runK.js step): from the controls to the readouts, always in this order:
//   the controls and the presses they make, and what those are for: the gear, the flaps, the smoke, the next view, out of the vehicle and in again, a repair
//   the frame (round.h): the vehicle, all else that moves, its people, the camera; what it came to (run.h): what is said, heard and noted, the buildings', the storm's, the session's
//   the boom; what the parks say; what broke, for the statistics and for the others in the session, and where we are, theirs too; a fireboat's cannons; the signals
//   the page's part (p_step), all of it in one go: the World's streaming, the others' vehicles
//   the sound; the readouts
// One of these a flight (Going), in the session's own memory. The page puts in what only it knows before the call, by name (spNames), and reads what is there for it after: no call for any of it.
#pragma once
#include "run.h"
#include "readouts.h"
#include "cars.h"
#include "picture.h"
namespace game {
// the page's part. what: STREAM the others' vehicles, and what streams by the traffic; WORLD the World moved on, what it is now put in, and who else is about for the readouts (both at once, but for a flight something of the page's
// leads: Going::led); LEAD that something, now; OUTS a figure for whoever gets out; BACK it is put away; SCREENS a screen in the cockpit shows the map or the others
enum { SP_STREAM = 1, SP_WORLD = 2, SP_LEAD = 4, SP_OUTS = 5, SP_BACK = 6, SP_SCREENS = 7 };
#ifdef __wasm__
IMPORT(step) void p_step(int what);
#else
extern "C" void p_step(int);
__attribute__((weak)) void p_step(int) {}
#endif
PAGE_ASK(void, step, (int what), (what))

// a seat's view (src/stations.js): the part it is in (-1: none), whether someone sits there, whether they wear a g-suit; how near anything is; its eye, which way it looks, its up; and as the vehicle's people have it (aboard.h)
struct Berth { double part, suit, room; V3 eye; Qt q; V3 up; Aboard::Seat at; };
struct Berths { double n; Berth of[1]; bool in(int k, const Vehicle& A) const { const int p = (int)of[k].part; return p < 0 || A.P[p].alive != 0; } int first(const Vehicle& A) const { for (int k = 0; k < (int)n; k++) if (in(k, A)) return k; return -1; } };
// which view the camera has, and which seat (src/cameras.js). seat: of the vehicle's list; tried: how many it has gone on to since it came in; dwell: s in this one; wish: the one last sat in for a while (-1: none yet); room: how near
// the seat's eye anything is; forgets, shaken: for the eye, at its next picture
struct Perch {
  enum { TURN = 1, NEAR = 2, INSIDE = 4 }; double mode, seat, tried, dwell, wish, room, forgets, shaken; // (what next and enter say: the view looks ahead again; from as far as it did at first)
  void forget(int what) { forgets = (int)forgets | what; }
  // the seat in use, not one whose part has broken off; -1: there's none
  int now(const Berths* B, const Vehicle& A) { if (!B) return -1; const int k = (int)seat; if (k >= 0 && k < (int)B->n && B->in(k, A)) return k; const int f = B->first(A); seat = hi(0, f); return f; }
  // into the cockpit: the seat last chosen, else the first there is
  int enter(const Berths* B, const Vehicle& A) { tried = dwell = seat = 0; if (B) { const int w = (int)wish; seat = w >= 0 && w < (int)B->n && B->in(w, A) ? w : hi(0, B->first(A)); } return NEAR; }
  int set(int m, const Berths* B, const Vehicle& A) { mode = m; forget(Eye::FLY); return m == Eye::COCKPIT ? enter(B, A) : 0; }
  // the camera button: behind it, the cockpit (every seat in turn, from the one last chosen), round it, the tower, a fly-by
  int next(const Berths* B, const Vehicle& A) {
    if ((int)mode == Eye::COCKPIT && B && A.h.dead == 0) { int live = 0; for (int k = 0; k < (int)B->n; k++) live += B->in(k, A); if (tried < live - 1) { int k = now(B, A); do k = (k + 1) % (int)B->n; while (!B->in(k, A)); seat = k; tried++; dwell = 0; return TURN; } }
    const int o = (int)mode == Eye::COCKPIT ? TURN | NEAR : TURN; return o | set(((int)mode + 1) % 5, B, A);
  }
};
using border::game::Controls;
struct Cannon { double part; V3 tip, dir; };

struct Going {
  // from the page. high, arm, spawn: play.h In; crowdT: the crowd's clock; aspect, fov: the camera's; rwyH, north, place: the World's own (sound.h In::place); t: its clock; led: something of the page's flies it;
  // by its weather (air): night, rain (falling: how hard; 0 none), dry, storm, wind. smokes, smoke: it has some, it is on; boomed: it has been through Mach 1; looks: what its screens show (displays.h); shut: nobody can get out of it (there's no figure for them)
  // for the page: seat: whose view it is (-1: from outside); boom, shock: how hard the picture is shaken; due: which readouts were written (RoState); pieces: the map's sheet is to be sent, not lent; sees: the g shows on the eyes
#define SP_NUMS(X) X(high) X(arm) X(spawn) X(crowdT) X(aspect) X(fov) X(rwyH) X(north) X(place) X(t) X(led) X(night) X(rain) X(dry) X(storm) X(wind) X(smokes) X(smoke) X(boomed) X(looks) X(ctl) X(shut) \
  X(seat) X(boom) X(shock) X(due) X(pieces) X(sees)
#define N_(n) double n;
  SP_NUMS(N_)
#undef N_
  enum { RIG, SEATS, READ, HEARD, TOWN, LAMPS, SCREENS_, ROUND, CANNONS, SEAT_OF, HOW_MANY }; void* with[HOW_MANY]; // (what the page says once, and again when it is another)
  enum { IDS, SEAT_NAMES, TRACK, RUNWAY, TEXTS }; char* text[TEXTS]; // (the parts' ids, the seats' names: one after another, each ending in a 0; the flight's own facts, as JSON; the runway's name)
  Sortie* S; double *d, id; i32* n; double was; V3 spot; double way; i32 sits; const double* number; i32 nCannon; double jolt; V3 home; double homeWay; bool homed; // (home: where it was when the flight began, and its heading; jolt: how hard the picture was shaken since it was last drawn; d, n: the vehicle's block (flight.h); was: the view before getting out; number: each part's place in its design)

  template <class T> T* its(int k) const { return (T*)with[k]; } Whole& W() const { return *its<Whole>(ROUND); } Perch& rig() const { return *its<Perch>(RIG); } Controls& C() const { return *border::controlsOf(*S->B); }
  void turned(int o) const { Controls::Look& L = C().look; if (o & Perch::TURN) L.yaw = L.pitch = 0; if (o & Perch::NEAR) L.dist = 1; }
  static const char* nth(const char* s, int k) { for (; k > 0; k--) s += border::Border::len(s) + 1; return s; }
  void clocked() const { if (Mixer* M = S->M) { M->now = p_clock() / 1000; M->tick(); } }
  void put(int how, const char* s, double ms = 0) const { S->B->tellText(border::Run::Tell::put, s, how, ms, 0); }

  // ---- what a press or the last step asked for that is ours to do (run.h Job); false: the page's
  bool does(const Sortie::Job& j) {
    const Vehicle A = vehicleAt(d, n); const Head& h = A.h; Whole& R = W(); Afoot& K = *R.its<Afoot>(Whole::AFOOT); Play& P = *R.its<Play>(Whole::PLAY); if (j.what == Sortie::SPOT || j.what == Sortie::OUT) { FL.EN = {}; FL.EN.shapes = R.in.built != 0; }
    switch (j.what) {
      case Sortie::ACT: act((int)j.a, A); return true;
      case Sortie::SPOT: { Play::Lies lies; const bool any = shut == 0 && (h.dead != 0 ? P.lies(h, lies) && outOfWreck(lies) : outOf(A, 0, K.seats)); if (any) { spot = get(FL.O); way = FL.O[3]; } S->spotted(p_clock(), any); return true; }
      case Sortie::OUT: { m_step(SP_OUTS); if (K.you) K.you->place(spot.x, spot.z, way, spot.y + 1); was = (int)rig().mode == Eye::COCKPIT ? (double)Eye::CHASE : rig().mode; rig().forget(Eye::WALKING); turned(Perch::TURN | Perch::NEAR); C().setVehicle(Controls::WALK); S->B->tellText(border::Run::Tell::station, "", 0, 0, 0); S->stepped(true); return true; }
      case Sortie::IN_: m_step(SP_BACK); C().setVehicle((int)ctl); turned(rig().set((int)was, its<Berths>(SEATS), A)); rig().forget(Eye::LIVE); S->stepped(false); return true;
      case Sortie::BOARD: if (K.you && R.its<Street>(Whole::STREET)) { K.you->boards(K.train); rig().forget(Eye::WALKING); turned(Perch::TURN | Perch::NEAR); S->say("boarded"); S->noted("foot", "onto a train"); } return true;
      case Sortie::ALIGHT: if (K.you && K.you->ride.on != 0) { if (K.you->leaves()) { if (const Street* C = R.its<Street>(Whole::STREET)) if (C->rails) C->rails->mine.held = false; rig().forget(Eye::WALKING); turned(Perch::TURN | Perch::NEAR); S->noted("foot", "off the train"); } else S->say("noRoom"); } return true;
      case Sortie::FIX: if (K.you) { K.you->fixing = FIXING; K.you->tick = 0; } return true;
      case Sortie::LEAP: {
        if (shut != 0 || S->foot != 0 || h.dead != 0) { S->leapt(false); return true; } m_step(SP_OUTS); if (!K.you) { S->leapt(false); return true; } was = (int)rig().mode == Eye::COCKPIT ? (double)Eye::CHASE : rig().mode;
        int from = 0, best = 9; for (int k = 0; k < A.np; k++) { const int s = K.seats && K.seats[k] ? K.seats[k] : 8; if (A.P[k].alive != 0 && s < best) { best = s; from = k; } } const Qt q = {h.qx, h.qy, h.qz, h.qw}; const V3 v = V(h, v), up = rot({0, 1, 0}, q), side = rot({-1, 0, 0}, q), f = rot({0, 0, -1}, q); const bool goes = hyp2(v.x, v.z) > 5;
        K.you->leap(Flight(const_cast<Vehicle&>(A)).at(V(A.P[from], c)) + up * 1.5 + side * 2.2 - V3{0, 0.9, 0}, v + up * 3 + side * 3, goes ? jatan2(-v.x, -v.z) : jatan2(-f.x, -f.z)); P.kept = P.out.thr; P.alone = 1e-6;
        rig().forget(Eye::WALKING); turned(Perch::TURN | Perch::NEAR); C().setVehicle(Controls::WALK); S->B->tellText(border::Run::Tell::station, "", 0, 0, 0); S->leapt(true); return true;
      }
      case Sortie::BRING: {
        if (!K.you) return true; const V3 at = K.you->F.x; const bool far = placed(P, A, at, K.you->F.head); P.bring.on = 1; m_step(SP_BACK); C().setVehicle((int)ctl); C().shut(); turned(rig().set((int)was, its<Berths>(SEATS), A)); rig().forget(Eye::LIVE); S->stepped(false); S->say("brought"); S->later(p_clock(), far ? 1500 : 150, Sortie::T_BLACK, Sortie::SET_); return true; } // (far off: the ground there comes in first)
      case Sortie::SET_: P.bring.on = 2; return true;
      case Sortie::PENS: { Logbook& L = S->log(); double o[4]; const char* f = where(P, V(h, x), o); if (!f) f = "other"; const int k = border::Border::len(f); memcpy(L.text, f, k); L.pens(k); return true; }
    }
    return false;
  }
  // the nearest spot to `at` that's all water, or all dry, for some metres round it, within 1.5 km -> whether there is one
  static bool nearest(V3& at, bool wet) {
    const auto is = [&](double x, double z) { return (envGround(x, z, INF).type == T_WATER) == wet; };
    for (double r = 6; r < 1500; r *= 1.12) for (int k = 0; k < 24; k++) { const double a = k * (PI / 12), x = at.x + fcos(a) * r, z = at.z + fsin(a) * r; bool all = is(x, z); for (int j = 0; j < 8 && all; j++) all = is(x + fcos(j * (PI / 4)) * 8, z + fsin(j * (PI / 4)) * 8); if (all) { at = {x, envGround(x, z, INF).h, z}; return true; } }
    return false;
  }
  // where it is brought to: to you, facing as you do (a boat to the nearest water, what doesn't float to the nearest shore); play.h finds the room there. With none, or neither near: a boat where it set
  // off from, the rest to the nearest lane or the runway, whichever is nearer (a plane to the runway, within 4 km) -> whether where it is brought to is far from `at`
  bool placed(Play& P, const Vehicle& A, V3 at, double facing) const {
    const Head& h = A.h; Play::Bring& b = P.bring; const double z = MAPD.rwyLen > 200 ? MAPD.rwyLen / 2 - 60 : 0; b = {0, 0, z, 0, (int)S->kind == 2 ? PI / 2 : 0}; double o[6], run = hyp2(at.x, at.z - z);
    if (MAPD.real) { const plan::Real& R = plan::nearest(MAPD.real, at.x, at.z); if (&R != &plan::own(MAPD.real)) { const plan::Way& W = R.run[0]; const double a = W.turn * PI / 180, l = W.len / 2 - 60; b.x = W.x + fsin(a) * l; b.z = W.z + fcos(a) * l; b.way = a + ((int)S->kind == 2 ? PI / 2 : 0); run = hyp2(at.x - b.x, at.z - b.z); } } /* (the airport it is nearer to) */
    if (h.isBoat != 0) { b.x = home.x; b.z = home.z; b.way = homeWay; } else if ((int)S->kind != 2 && !((int)S->kind == 0 && run < 4000) && ways::start(at.x, at.z, o) && o[5] < run) { b.x = o[0]; b.z = o[2]; b.way = jatan2(-o[3], -o[4]); } 
    const bool wet = envGround(at.x, at.z, at.y + 1).type == T_WATER; b.here = at; b.turn = facing; b.near_ = wet == (h.isBoat != 0) || (!wet && A.nw > 0) || nearest(b.here, h.isBoat != 0); const V3 to = b.near_ != 0 ? b.here : V3{b.x, 0, b.z}; return hyp2(to.x - at.x, to.z - at.z) > 250;
  }
  void act(int a, const Vehicle& A) {
    if (a == Controls::GEAR) S->acted(a, acts::gear(A.h)); else if (a == Controls::FLAPS) S->acted(a, acts::flaps(A.h));
    else if (a == Controls::SMOKE) { if (smokes != 0) smoke = smoke == 0; S->acted(a, smokes == 0 ? 0 : smoke != 0 ? 2 : 1); }
    else if (a == Controls::CAMERA && S->riding()) { trains::Ride& r = W().its<Afoot>(Whole::AFOOT)->you->ride; r.view = (double)(((int)r.view + 1) % trains::Ride::VIEWS); rig().forget(Eye::WALKING); turned(Perch::TURN | Perch::NEAR); static const char* VIEW[] = {"Up front", "Window seat", "From outside"}; put(1, VIEW[(int)r.view]); }
    else if (a == Controls::CAMERA) {
      static const char* VIEW[] = {"Chase cam", "Cockpit", "Orbit (drag to look)", "Tower cam", "Fly-by"}; const Berths* B = its<Berths>(SEATS); turned(rig().next(B, A)); const bool in = (int)rig().mode == Eye::COCKPIT; const int k = in && A.h.dead == 0 ? rig().now(B, A) : -1;
      S->B->tellText(border::Run::Tell::station, k < 0 ? "" : nth(text[SEAT_NAMES], k), 0, 0, 0); if (!in) put(1, VIEW[(int)rig().mode]); // (one view a seat, named)
    }
  }
  // which of the stunt park's features it is at, o: x, z in the park, how far round the loop; 0: none
  static const char* where(const Play& P, V3 x, double* o) { static const char* AT[] = {"loop", "loop_entry", "bus_jump", "wall_ride", "ramp", "track"}; if (!P.stunts || !P.stunts->stunt) return 0; P.stunts->stunt->where(x, o); return o[0] != 0 ? AT[(int)o[0] - 1] : 0; }

  // ---- the World's weather, as what flies and what is heard have it: read where it lies, before the frame and again once the World has moved on. lamps, fog: as the vehicle's lamps have them (nightlamps.h)
  void air() {
    Whole& R = W(); const Weather* X = R.its<Weather>(Whole::WEATHER); if (!X) return; const WeatherNums& s = X->s; night = s.night != 0; rain = s.rainOn != 0 ? s.rain : 0; dry = s.rain == 0; storm = s.storm != 0; wind = s.wind;
    R.in.dark = night != 0 || s.dark > 0.5; R.in.damp = s.rain * 0.3 + s.cover * 0.15; R.in.lamps = s.nightK; R.in.fog = s.murk * 0.6;
  }
  // ---- how a drawn frame's picture is taken, a paused one's too (picture.h): all that isn't the camera itself, which whoever draws has put in, with the core's half side and how far the far ground goes
  void picture(Picture& K, double dt, bool full) {
    Whole& R = W(); const Vehicle A = vehicleAt(d, n); const Head& h = A.h; const Perch& Q = rig(); const Sight* G = R.its<Sight>(Whole::SIGHT); const bool whole = h.dead == 0 && h.wrecked == 0;
    K.in.dt = dt; K.in.t = R.its<Play>(Whole::PLAY)->out.t; K.in.full = full; K.in.grey = sees != 0 && G ? G->grey : 0; K.in.ac = V(h, x); K.in.radius = h.radius; K.in.whole = whole; if (const Afoot* W = R.its<Afoot>(Whole::AFOOT)) if (W->you) { /* (out of it: how near the picture may start goes by you, if you are the nearer) */ const V3 me = W->you->F.x + V3{0, 1, 0}; const double r = W->you->sky.how == Sky::OPEN ? 6 : 1.5; if (len(K.in.at - me) - r * 1.3 < len(K.in.at - K.in.ac) - K.in.radius * 1.3) { K.in.ac = me; K.in.radius = r; } } K.in.seat = (int)Q.mode == Eye::COCKPIT && h.dead == 0 ? Q.room : 0; if (const Weather* X = R.its<Weather>(Whole::WEATHER)) K.take(*X); K.shaken(jolt); jolt = 0;
  }

  // ---- the camera, before the frame that moves it and after. dt: the frame's real time; moved: the game's
  void before(double dt, double moved) {
    Whole& R = W(); Eye& E = *R.its<Eye>(Whole::EYE); const Vehicle A = vehicleAt(d, n); const Head& h = A.h; Perch& Q = rig(); const Berths* B = its<Berths>(SEATS); const bool foot = S->foot != 0, in = (int)Q.mode == Eye::COCKPIT && !foot, whole = h.dead == 0; const int k = in ? Q.now(B, A) : whole && !foot ? Q.now(B, A) : -1;
    const Berth *u = in && k >= 0 ? &B->of[k] : 0, *st = whole && !foot && k >= 0 ? &B->of[k] : 0; Aboard* crew = R.its<Aboard>(Whole::CREW); const bool sit = in && st && crew; if (sit && sits != k) { crew->seat = st->at; sits = k; }
    if (Q.forgets != 0) { E.has &= ~(int)Q.forgets; Q.forgets = 0; } if (Q.shaken != 0) { E.out.shake = lo(2, E.out.shake + Q.shaken); Q.shaken = 0; }
    const Controls::Look& L = C().look; const V3 e = u ? u->eye : in ? V(h, com) : V3{0, 0, 0}; const Qt q = u ? u->q : Qt{0, 0, 0, 1}; E.in = {dt, foot ? dt : moved, (double)L.held(), L.yaw, L.pitch, L.dist, 0, fov, aspect, 0, {e.x, e.y, e.z, q.x, q.y, q.z, q.w}, u ? u->room : 0.2, rwyH, {0, 0, 0}};
    const bool see = in && whole; Whole::In& I = R.in; I.now = p_clock(); I.mode = foot ? (double)Eye::WALK : Q.mode; I.moved = moved; I.dt = dt; I.t = t + dt; I.sits = sit; I.up = st ? st->up : V3{0, 1, 0}; I.suit = st && st->suit != 0; I.shows = in && st; I.rush = !foot && ((int)Q.mode == Eye::CHASE || (int)Q.mode == Eye::COCKPIT); I.inside = see;
    if (Displays* D = R.its<Displays>(Whole::LIVE); D && see) { const double l = S->level_; D->in = {(int)S->tier == 0 || l >= 2 ? 0.5 : l >= 1 ? 0.75 : 1, (double)((S->stallWarn != 0 ? Dials::STALLWARN : 0) | (S->set().metric != 0 ? Dials::METRIC : 0)), 0, 0, 0, 0, 0, 0}; if ((int)looks & (Displays::ROUND | Displays::DOWN)) m_step(SP_SCREENS); } // (drawn less often when frames are tight)
  }
  void after(double dt) {
    const Eye& E = *W().its<Eye>(Whole::EYE); const Vehicle A = vehicleAt(d, n); Perch& Q = rig(); const bool foot = S->foot != 0, in = (int)Q.mode == Eye::COCKPIT && !foot; const int k = in ? Q.now(its<Berths>(SEATS), A) : -1;
    if (in) Q.room = E.out.near_; if (k >= 0) { Q.dwell += dt; if (Q.dwell > 3) Q.wish = k; } /* (the seat remembered for this vehicle once it has been used for a few seconds) */ Controls::Look& L = C().look; L.yaw = E.out.yaw; L.pitch = E.out.pitch; seat = k; sees = k >= 0 && A.h.dead == 0;
  }

  // ---- what came of the frame, that isn't said by run.h
  // the sound barrier, ours: heard once it gets to the camera (outside), and felt
  void sonic() {
    const Sonic* Z = W().its<Sonic>(Whole::SONIC); if (!Z) return; const V3 x = V(((Head*)d)[0], x); Mixer* M = S->M;
    if (Z->out[Sonic::BOOM] != 0) { if (M) M->ours(1.5, x, (int)rig().mode == Eye::COCKPIT); S->say("mach1", boomed == 0); boomed = 1; rig().shaken = lo(2, rig().shaken + 1.4); boom = 0.45; }
    if (const double m = Z->out[Sonic::MILE]; m != 0) { S->say("mach", m); S->play(Mixer::PL_RING); }
  }
  // boost pads, big air, loops, the water park's ramps
  void parks(const Ev& e) {
    char s[120]; Json j; j.start(s, sizeof s); const double* a = e.a; const auto good = [&] { put(2, s); };
    switch ((int)e.kind) {
      case P_BOOST: { const Play* P = W().its<Play>(Whole::PLAY); put(0, a[0] < 0 || !P || !P->stunts ? "BOOST!" : pkSays(P->stunts, (int)a[0]), 1200); break; } /* (what a pad says: kern/parks.h; the water park's strips say none) */
      case P_AIR: j.raw("BIG AIR! "); Sortie::tenths(j, a[0]); j.raw(" s"); if (a[1] >= 0) { j.raw(" · "); Sortie::tenths(j, a[1]); j.raw(" m up"); } good(); break;
      case P_LOOP: put(0, "LOOP THE LOOP!", 1200); break;
      case P_TRY: tried(a); break;
      case P_OVER: put(0, "DAREDEVIL!", 1200); break;
      case P_JUMPED: put(0, "YOU MADE IT!", 1200); j.raw("DAREDEVIL! "); j.num(jround(a[0])); j.raw(" m over the canyon"); good(); break;
      case P_CHUTE: put(0, "PARACHUTE!", 1200); break;
      case P_STOPPED: put(2, "Stopped by the parachute. What a jump!"); break;
      case P_MEGA: put(0, "MEGA JUMP!", 1200); break;
      case P_DOWN: put(0, a[4] != 0 ? "SPLASHDOWN!" : "SPLAT!", 1200); break;
      case P_PUSHED: put(1, "Pushed back into the water!"); break;
      case P_HOOP: put(0, a[0] != 0 ? "HOOP JUMP!" : "THROUGH THE HOOP!", 1200); break;
      case P_FALLS: put(0, "SPLASH!", 1200); break;
      case P_TRICK: { const int n = (int)a[0]; if (n) { if (n == 2) j.raw("DOUBLE "); else if (n == 3) j.raw("TRIPLE "); else if (n > 3) { j.num(n); j.raw("x "); } j.raw(a[1] != 0 ? "BACKFLIP" : "FRONT FLIP"); } if (a[2] != 0) { if (n) j.raw(" + "); j.num(a[2]); if (!n) j.raw(" SPIN"); } j.raw("!"); put(0, s, 1600); break; }
      case P_FIRE: put(0, "RING OF FIRE!", 1200); break;
      case P_SLALOM: if (a[0] == a[1]) { put(0, "PERFECT SLALOM!", 1200); j.raw("Slalom: all "); j.num(a[0]); j.raw(" gates!"); good(); } else { j.raw("Slalom: "); j.num(a[0]); j.raw(" of "); j.num(a[1]); j.raw(" gates"); put(1, s); } break;
    }
  }
  // a go at the loop, for the statistics
  void tried(const double* a) {
    static const char* ENDS[] = {"destroyed", "made", "fell_off", "rolled_back", "left_deck", "timeout"}; if (!S->log().loop((int)a[0] == 1)) return; const char* own = text[TRACK] ? text[TRACK] : "{}"; const int room = border::Border::len(own) + 600; char* s = (char*)halloc(room); Json j; j.start(s, room); j.raw("loop_attempt\n"); j.open(); j.fields(own, border::Border::len(own));
    j.s("outcome", ENDS[(int)a[0]]); j.f("progress", decimal::places(a[1], 2)); j.f("entry_kmh", kmh(a[2])); j.f("top_kmh", kmh(a[3])); j.f("min_kmh", kmh(a[4])); j.f("exit_kmh", kmh(a[5])); j.f("max_g", decimal::places(a[6], 1)); j.f("air_s", decimal::places(a[7], 2)); j.f("seconds", decimal::places(a[8], 1)); j.f("parts_lost", a[9]); j.f("deep_pens", a[10]); j.f("up_y", decimal::places(a[11], 2)); j.f("fps", jround(S->Q.fps)); j.close();
    S->B->tellText(border::Run::Tell::record, s, 0, 0, 0); hfree(s);
  }
  // parts came off: why, where, and how the vehicle was at that moment, for the statistics; and which, for the others in the session (0: all of it)
  void off(const Ev& e, const Vehicle& A) {
    const int why = (int)e.a[0]; const i32* L = FL.OFF + (int)e.a[1]; const int m = (int)e.a[2]; if (why != Y_WRECK) broke(number[L[0]]); Logbook& B = S->log(); if (!B.partCounts(why == Y_WRECK)) return;
    static const char *WHY[] = {"impact", "gear", "overload", "wreck"}, *CAUSE[] = {"unknown", "hard_landing", "scrape", "hit", "overload", "wall", "building", "tree", "bird", "train"}, *SURF[] = {"runway", "sand", "rock", "grass", "slick", "water", "snow"}; const int c = (int)e.a[19]; const bool hit = c == C_HARD || c == C_HIT; const Head& h = A.h; const Play& P = *W().its<Play>(Whole::PLAY);
    Json j; j.start(B.text, Logbook::TEXT); j.open(); j.s("why", WHY[why]); j.s("cause", CAUSE[c]); const auto list = [&](const char* k, const char* names) { j.key(k); j.open('['); for (int i = 0; i < m && i < 8; i++) { j.comma(); j.str(nth(names, L[i])); } j.close(']'); }; list("part_ids", text[IDS]); list("part_names", S->names);
    if (hit) { j.s("surf", SURF[(int)e.a[22]]); j.b("on_structure", e.a[23] != 0); } else { j.null("surf"); j.null("on_structure"); } double o[4]; const char* f = where(P, V(h, x), o); if (f) { j.s("site", "park"); j.s("feature", f); if (o[0] == 1) j.f("loop_progress", decimal::places(o[3], 2)); else j.null("loop_progress"); j.f("site_x", o[1]); j.f("site_z", o[2]); } else { j.null("site"); j.null("feature"); j.null("loop_progress"); j.null("site_x"); j.null("site_z"); } j.close();
    int left = 0; for (int k = 0; k < A.np; k++) left += A.P[k].alive != 0; const double no = __builtin_nan(""), v[12] = {c == C_NONE || c == C_OVERLOAD || c == C_BIRD ? no : e.a[20], hit || c == C_WALL ? e.a[21] : no, P.out.t, len(V(h, v)), h.g, rot({0, 1, 0}, {h.qx, h.qy, h.qz, h.qw}).y, (double)(h.onGround != 0), (double)(h.hasStunt != 0), (double)left, S->Q.fps, S->dt, P.out.scale};
    memcpy(B.in, v, sizeof v); B.part(j.n); S->B->tellText(border::Log::Tell::partLost, B.out);
  }
  void broke(double part) const { if (S->B->take<border::Online>().on != 0) S->B->tell(border::Online::Tell::broke, part); }
  // where we are, for the others, when it's time
  void ours(double dt, const Vehicle& A) const {
    Peers* O = S->B->its<Peers>(border::Online::NO); if (!O || S->B->take<border::Online>().on == 0) return; const Head& h = A.h; if (!O->due(dt) || h.dead != 0) return; bool lit = false; for (int k = 0; k < A.np; k++) lit |= A.P[k].alive != 0 && A.P[k].eng >= 0 && A.En[(int)A.P[k].eng].burning != 0;
    const double v[16] = {h.xx, h.xy, h.xz, h.qx, h.qy, h.qz, h.qw, h.vx, h.vy, h.vz, h.throttle, h.pitch, h.roll, h.yaw, h.flaps, (double)((h.gearDown != 0 ? 1 : 0) | (smoke != 0 ? 2 : 0) | (lit ? 4 : 0))}; memcpy(O->mine, v, sizeof v); double o[PR_STATE]; O->pack(p_clock(), o); S->B->send((i32)border::Online::Tell::own, 0, S->B->flight, o, PR_STATE, 0, 0, false);
  }

  // ---- all there is to hear, from where the camera is now
  void sound(double dt) {
    Mixer* M = S->M; if (!M) return; clocked(); Whole& R = W(); const Eye& E = *R.its<Eye>(Whole::EYE); const Vehicle A = vehicleAt(d, n); const Head& h = A.h; const bool dead = h.dead != 0, in = (int)rig().mode == Eye::COCKPIT && !dead && S->foot == 0; const Race* C = R.its<Race>(Whole::RACE); const Approach* L = R.its<Approach>(Whole::APPROACH);
    const Afoot* K = R.its<Afoot>(Whole::AFOOT); const V3 p = E.out.at, f = rot({0, 0, -1}, {h.qx, h.qy, h.qz, h.qw}); const double qx = E.out.q.x, qy = E.out.q.y, qz = E.out.q.z, qw = E.out.q.w; Mixer::In& I = *(Mixer::In*)M->frameIn;
    I = {p.x, p.y, p.z, -2 * (qx * qz + qw * qy), -2 * (qy * qz - qw * qx), 2 * (qx * qx + qy * qy) - 1, 2 * (qx * qy - qw * qz), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz + qw * qx), /* (its way and up: the quaternion's -z and y) */
      (double)in, S->foot != 0 ? (S->sky == Sky::FALLING || S->sky == Sky::OPEN ? len(K->you->F.v) : 0) : dead ? 0 : h.airspeed, (double)(S->foot == 0 && h.stalled != 0 && !dead && S->stallWarn != 0), rain, place, night, (double)(night == 0 && dry != 0), dead ? 0 : S->foot != 0 ? 1 : h.g, h.xx, h.xy, h.xz, (double)(dead || h.wrecked != 0), (double)((C && C->done == 0) || (L && L->done == 0)), f.x, f.y, f.z, R.its<Weather>(Whole::WEATHER)->under};
    M->frame(M->frameIn, *R.its<Play>(Whole::PLAY)); Heard* H = its<Heard>(HEARD); if (!H) { M->sent(); return; } int built = -1; if (Solids* T = its<Solids>(TOWN); T && H->looks(dt)) { const double agl = p.y - hi(gridAt(p.x, p.z), WLD.water), r = agl < Heard::CITY_TOP ? Heard::cityR(agl) : 0; if (r != 0) built = soAround(T, p.x, p.z, r); }
    int clips = 0; for (int c = 0; c < 30; c++) clips |= M->has(c) << c; H->frame(dt, p, (in ? Heard::COCKPIT : 0) | (night != 0 ? Heard::NIGHT : 0) | (storm != 0 ? Heard::STORMY : 0), wind, rain, clips, built, R.its<Street>(Whole::STREET), R.its<Movers>(Whole::MOVERS)); M->world(*H); M->sent();
  }

  // ---- the readouts (readouts.h). The others, their name tags and the camera's lens are the page's, put in by it (WORLD)
  void readouts() {
    RoState* Z = its<RoState>(READ); if (!Z) return; border::Border& B = *S->B; const int what = roTick(B, *Z, p_clock()); due = what; pieces = roPieces(&B); RoIn& I = Z->in; Whole& R = W(); const Eye& E = *R.its<Eye>(Whole::EYE); const Vehicle A = vehicleAt(d, n); const Head& h = A.h; const Race* C = R.its<Race>(Whole::RACE); const Approach* L = R.its<Approach>(Whole::APPROACH);
    const Sight* G = R.its<Sight>(Whole::SIGHT); I.metric = S->metric; I.tagsMetric = S->set().metric; for (int k = 0; k < 2; k++) { const bool on = sees != 0 && G; I.look[k * 3] = on ? G->look[k].edge : 0; I.look[k * 3 + 1] = on ? G->look[k].scale : 1; I.look[k * 3 + 2] = on ? G->look[k].haze : 0; }
    game::put(I.camAt, E.out.at); I.camQ[0] = E.out.q.x; I.camQ[1] = E.out.q.y; I.camQ[2] = E.out.q.z; I.camQ[3] = E.out.q.w;
    if (!(what & RoState::HIDDEN)) {
      I.isCar = h.isCar != 0; I.isBoat = h.isBoat != 0; I.isHeli = h.isHeli != 0; game::put(I.v, V(h, v)); I.q[0] = h.qx; I.q[1] = h.qy; I.q[2] = h.qz; I.q[3] = h.qw; I.dead = h.dead != 0;
      if (what & (RoState::SLOW | RoState::MID)) { I.throttle = h.throttle; I.reversing = h.reversing != 0; I.rev = h.rev; I.roll = h.roll; I.pitch = h.pitch; I.yaw = h.yaw; I.hasTarget = 0; if (C && C->done == 0) { I.hasTarget = 1; game::put(I.target, C->ring[(int)C->idx].p); } if (L && L->done == 0) { I.hasTarget = 1; game::put(I.target, L->target(rwyH)); } }
      if (what & RoState::SLOW) slow(I, A, C, L);
    }
    roFrame(B, *Z, what);
  }
  void slow(RoIn& I, const Vehicle& A, const Race* C, const Approach* L) const {
    const Head& h = A.h; game::put(I.at, V(h, x)); I.speed = h.isCar != 0 || h.isBoat != 0 ? len(V(h, v)) : h.airspeed; /* (cars, bikes, boats: over the ground; airspeed would read the wind when stopped) */ I.ground = hi(gridAt(h.xx, h.xz), WLD.water); I.north = north; I.airFx = h.airFx; I.mach = h.mach; I.skin = h.skinC;
    if (const Afoot* K = W().its<Afoot>(Whole::AFOOT); S->foot != 0 && K && K->you) { const Foot& F = K->you->F; game::put(I.at, F.x); game::put(I.v, F.v); I.speed = len(F.v); I.ground = hi(gridAt(F.x.x, F.x.z), WLD.water); I.mach = I.airFx = 0; const Qt q = turnAbout({0, 1, 0}, F.head); I.q[0] = q.x; I.q[1] = q.y; I.q[2] = q.z; I.q[3] = q.w; } // (yours, out of it)
    I.hasRetract = h.hasRetract != 0; I.gearDown = h.gearDown != 0; I.gearT = h.gearT; I.land = (int)S->kind >= 3; I.flaps = h.flaps; I.brake = h.brake; I.svcBrake = h.svcBrake; I.hand = h.hand; I.hasSmoke = smokes; I.smokeOn = smoke; I.stalled = h.stalled != 0; I.stallLamp = S->stallWarn != 0; I.g = h.g; // (kind: a car, a bike, a boat: no gear or flaps lamps)
    I.gearParts = I.abOn = I.burning = 0; double burn = INF; for (int k = 0; k < A.np; k++) { const Part& p = A.P[k]; if (p.alive == 0) continue; if (p.gear != 0) I.gearParts = 1; if (p.eng < 0) continue; const Eng& e = A.En[(int)p.eng]; if (e.abOn != 0) I.abOn = 1; if (e.burning != 0) { I.burning = 1; burn = lo(burn, e.burn); } } I.burnMin = I.burning != 0 ? burn : 0;
    I.mission = C ? 1 : L ? 2 : TIMED.run ? 3 : 0; if (TIMED.run) { I.mTime = TIMED.t; I.mIdx = TIMED.no; const double b = TIMED.no ? TIMED.best[TIMED.which] : TIMED.best[Laps::FULL]; I.mBest = b > 0 ? b : 0; I.mDone = 0; } if (C) { I.mDone = C->done != 0; I.mTime = C->time; I.mIdx = C->idx; I.nRings = Race::RINGS; for (int k = 0; k < Race::RINGS; k++) { I.rings[k * 3] = C->ring[k].p.x; I.rings[k * 3 + 1] = C->ring[k].p.z; I.rings[k * 3 + 2] = C->ring[k].passed != 0; } }
    if (L) { I.mDone = L->done != 0; I.mScore = L->done != 0 ? L->score : 0; I.mVs = L->vs; const char* r = text[RUNWAY]; for (int k = 0; k < 8; k++) { I.rwy[k] = r && *r ? (double)(u8)*r : 0; if (r && *r) r++; } }
  }

  // ---- what a controller in the hands feels of it: blows, and nothing else (no engine, no road: what goes on and on is only a nuisance). knock: how hard, 0 to 1, dying away after each.
  // Damage: what shakes the picture as your vehicle is hit or something breaks off. A jolt: on the ground, its speed changed at once (a hard landing, a drop off something): went is what changed in the last tenth of a second or so
  // beyond the pull it was under anyway. (Not in the air: there only a tight turn is as sudden.) On foot: coming down by parachute, and being knocked over
  static constexpr double JOLT = 1.2, MOST = 4.5; // (m/s: what is felt at all, and as hard as it goes)
  double knock; V3 had, hadAt, pull, went; i32 felt;
  void feel(double dt, const Head& h, const Play& P, bool foot) {
    if (!(knock > 0)) knock = 0; knock *= fexp(-dt * 7); if (P.out.shake > 0.25) knock = hi(knock, P.out.shake);
    const V3 v = V(h, v), x = V(h, x); const bool on = !foot && h.dead == 0 && dt > 0; if (on && felt && len(x - hadAt) < (len(v) + len(had)) * dt + 3) { /* (further than it can have gone: it was put there) */
      const V3 d = v - had; went = (went + d - pull * dt) * fexp(-dt / 0.08); pull = pull + (d * (1 / dt) - pull) * (1 - fexp(-dt / 0.3)); const double j = len(went); if (j > JOLT && h.onGround != 0) knock = hi(knock, 0.3 + 0.7 * (j - JOLT) / (MOST - JOLT));
    } else if (dt > 0) pull = went = {0, 0, 0};
    if (dt > 0) { felt = on; had = v; hadAt = x; }
    if (foot) for (int i = 0; i < FL.nEv; i++) { const Ev& e = FL.EV[i]; if (e.kind == (double)Q_KNOCKED) knock = hi(knock, 0.8); else if (e.kind == (double)Q_SKY) knock = hi(knock, (int)e.a[0] == Sky::ROUGH ? 1 : (int)e.a[0] == Sky::LANDED ? 0.7 : 0); }
    knock = lo(1, knock); S->B->show<border::Input>().heavy = (float)knock;
  }

  // ---- the step. real: s -> whether it was flown (else it's paused)
  bool step(double real) {
    if (!S->step(real)) return false; while (S->nJob && does(S->job[S->atJob & 63])) { S->atJob++; S->nJob--; } clocked(); /* (the mixer's clock: what this step sounds counts from now) */ air();
    Whole& R = W(); Play& P = *R.its<Play>(Whole::PLAY); Eye& E = *R.its<Eye>(Whole::EYE); const double* c = C().out; const bool foot = S->foot != 0, lead = led != 0; boom = shock = due = 0;
    if (!homed) { const Head& h = *(Head*)d; const V3 f = rot({0, 0, -1}, {h.qx, h.qy, h.qz, h.qw}); home = V(h, x); homeWay = jatan2(-f.x, -f.z); homed = true; }
    { const Afoot& K = *R.its<Afoot>(Whole::AFOOT); P.away = foot && K.you ? clampd((len(V(*(Head*)d, x) - K.you->F.x) - 60) / 250, 0, 1) : 0; }
    P.in = {real, (double)foot, c[0], c[1], c[2], c[3], c[5], c[6], c[7], c[4], smoke, high, arm, S->stallWarn, spawn, led, (double)(S->M && S->M->on())}; Afoot& K = *R.its<Afoot>(Whole::AFOOT); K.in = {c[8], c[9], E.out.heading + C().look.yaw, (double)(c[10] != 0), (double)(S->jump != 0), 0, crowdT}; S->jump = 0;
    if (lead) { rnFly(&R, d, n, id, S); sonic(); m_step(SP_LEAD); Vehicle A = vehicleAt(d, n); if (P.own) { P.own->seen(A, d, n, P.out.dt); P.lie(); } } // (nothing breaks then, and nobody is out of it)
    else { before(real, real); rnFrame(&R, d, n, id, S); sonic(); const Head& h = *(Head*)d; if ((int)rig().mode == Eye::COCKPIT && (h.dead != 0 || h.wrecked != 0)) rig().mode = Eye::ORBIT; /* (there's nobody left to see out of it) */ after(real); }
    const Vehicle A = vehicleAt(d, n); const int seen = lead ? FL.nEv : (int)R.out.looked; const double dt = P.out.dt; feel(dt, A.h, P, foot); if (P.stunts || P.water) for (int i = 0; i < seen; i++) parks(FL.EV[i]);
    if (lead && P.out.shake > 0) rig().shaken = lo(2, rig().shaken + P.out.shake); shock = P.out.shock; jolt += boom + shock;
    for (int i = 0; i < seen; i++) { if (FL.EV[i].kind == (double)V_DETACH) off(FL.EV[i], A); else if (FL.EV[i].kind == (double)V_WRECK) broke(0); } ours(real, A);
    if (smoke != 0 && A.h.dead == 0) { const Cannon* G = its<Cannon>(CANNONS); for (int k = 0; k < nCannon; k++) if (A.P[(int)G[k].part].alive != 0) Wake::jet(*R.its<Fx>(Whole::FX), A, G[k].tip, G[k].dir); } // (a fireboat's monitors squirt water)
    const V3 at = E.out.at; if (R.its<Street>(Whole::STREET)) trAfter(its<Lights>(LAMPS), at.x, at.z, R.in.clock, R.out.drove != 0);
    if (lead) { m_step(SP_STREAM); before(real, dt); R.in.rush = R.in.rush != 0 && ((Head*)d)->rocketK > 0.5; rnSee(&R, d, n, id, S); after(real); m_step(SP_WORLD); } else m_step(SP_STREAM | SP_WORLD);
    air(); sound(real); readouts();
    if (S->debug != 0) { const Head& h = *(Head*)d; const double v[10] = {h.alpha * 57.3, h.g, h.airspeed, h.mass, h.comx, h.comy, h.comz, h.wx, h.wy, h.wz}; float* o = S->B->show<border::Run>().dbg; for (int k = 0; k < 10; k++) o[k] = (float)v[k]; }
    return true;
  }
};
static bool stepDoes(Sortie& S, const Sortie::Job& j) { return S.going && ((Going*)S.going)->does(j); }

// ---- another vehicle to be in (run.h TAKE, SWAP). The one you were in is left as it stands, its engine off; then, with the other one's step in place (S->going), what came of it
EX(rnLeave) void rnLeave(Sortie* S) { if (!S->going) return; Going& G = *(Going*)S->going; Play& P = *G.W().its<Play>(Whole::PLAY); Head& h = *(Head*)G.d; if (P.out.on != 0 && S->M) S->M->stop(Sortie::engines(G.W(), vehicleAt(G.d, G.n))); P.out.on = 0; h.engineRunning = 0; h.throttle = 0; h.vx = h.vy = h.vz = h.wx = h.wy = h.wz = 0; }
EX(spOn) void spOn(Going* G) { G->S->going = G; } // (this one's step is the flight's from now on)
EX(rnRide) void rnRide(Sortie* S, double now, int ok, double kind, const char* code, int then) { if (ok && S->going) S->glides = (*(Head*)((Going*)S->going)->d).hasEngine == 0; S->ride(now, ok != 0, kind, code, then); if (ok && S->going) { Going& G = *(Going*)S->going; G.C().setThrottle(0); if (Eye* E = G.W().its<Eye>(Whole::EYE)) { E->has &= ~(int)Eye::LIVE; E->tight = S->lent != 0 ? 0.55 : 1; } } }

// ---- the page's side of it (src/roundK.js, src/cameras.js)
EX(spNames) const char* spNames() {
#define N_(n) #n " "
  return SP_NUMS(N_);
#undef N_
}
EX(spNew) Going* spNew(Sortie* S, Whole* R, double* d, i32* n, double id, const double* number, int np) {
  AtHome x; Going* G = (Going*)halloc(sizeof(Going)); memset((void*)G, 0, sizeof *G); G->S = S; G->with[Going::ROUND] = R; G->d = d; G->n = n; G->id = id; G->sits = -1; G->seat = -1; double* k = (double*)halloc(np * 8 + 8); memcpy(k, number, np * 8); G->number = k; S->going = G; return G;
}
EX(spEnd) void spEnd(Going* G) { if (G->S->going == G) G->S->going = 0; hfree((void*)G->number); hfree(G->with[Going::CANNONS]); for (char* t : G->text) hfree(t); hfree(G); }
EX(spWith) void spWith(Going* G, int what, void* p) { G->with[what] = p; }
EX(spText) void spText(Going* G, int which, const char* s, int len) { AtHome x; hfree(G->text[which]); char* t = G->text[which] = (char*)halloc(len + 2); memcpy(t, s, len); t[len] = t[len + 1] = 0; }
EX(spCannons) void spCannons(Going* G, const double* c, int k) { AtHome x; hfree(G->with[Going::CANNONS]); G->with[Going::CANNONS] = halloc(k * sizeof(Cannon) + 8); memcpy(G->with[Going::CANNONS], c, k * sizeof(Cannon)); G->nCannon = k; }
EX(spPicture) const double* spPicture(Going* G, Picture* K, double dt, int full) { G->picture(*K, dt, full != 0); return &K->out.u; }
EX(spStep) int spStep(Going* G, double dt) { return G->step(dt); }
// which view, which seat, by the page's hand: the tests', the tools', the start of a flight. -> Perch::TURN, NEAR
EX(spPerch) Perch* spPerch() { AtHome x; Perch* Q = (Perch*)halloc(sizeof(Perch)); memset((void*)Q, 0, sizeof *Q); Q->wish = -1; return Q; }
EX(spNext) int spNext(Perch* Q, const Berths* B, double* d, const i32* n) { return Q->next(B, vehicleAt(d, n)); }
EX(spEnter) int spEnter(Perch* Q, const Berths* B, double* d, const i32* n) { return Q->enter(B, vehicleAt(d, n)); }
EX(spSeat) int spSeat(Perch* Q, const Berths* B, double* d, const i32* n) { return Q->now(B, vehicleAt(d, n)); }
}
