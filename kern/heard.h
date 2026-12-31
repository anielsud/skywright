// What is heard, a frame at a time (speaker.cpp makes the sound, src/callouts.js says the calls): the living world's sounds round the
// camera, the revs and the mix of a car's, bike's or boat's engine voice, and what the voice in the cockpit says when. All of it reads the
// ground, the traffic and the vehicle where they lie; what comes out is numbers for the speaker (soundRow.h) and lists of clips to play.
#pragma once
#include "movers.h"
#include "trains.h"
#include "solids.h"
#include "made.h"
#include "engines.h"
#include "soundRow.h"
namespace game {
struct Dice { u32 s; double roll() { s ^= s << 13; s ^= s >> 17; s ^= s << 5; return s / 4294967296.0; } }; // (a sound's own chance: nothing else's hangs on it)

// ---- the living world: a few pooled voices for the nearest cars and planes, beds for where you are, and single sounds
struct Heard {
  enum { AIRPORT, TOWN, CITY, HIGH, STORM, COWS, CANOPY, ROAD, FALLING, WATER, FLAPS, GULL, CROW, SIREN, SIREN2, HORN, TRAIN, ENGINES }; // (the clips: soundClips.js CLIPS; then an idle and a high one a kind of engine)
  enum { PISTON, RADIAL, TURBOPROP, JET, FAN, ROCKET, ROTOR, KINDS }; enum { VALLEY = 1, ALPS, NYC }; // (engines.h; soundK.js PLACES)
  enum { COCKPIT = 1, NIGHT = 2, STORMY = 4 };
  static constexpr int CARS = SoundRow::CARS, PLANES = SoundRow::PLANES, FALL = CARS + PLANES, RIVER = FALL + 1, RAILS = RIVER + 1, TRAINS = SoundRow::TRAINS, VOICES = RAILS + TRAINS, BEDS = ROAD, SHOTS = 24, OTHERS = 24;
  // Linear trims (clips are normalised to about -26 dB weighted, then the master's -12 dB headroom applies). Weighted dBFS at the reference distance,
  // sliders at 100%: car -32 @10 m, truck -30, flock flaps -36 @20 m, calls -37 @25 m; another plane at full power -33 @15 m (a few dB under your own
  // engine in the chase view). Beds (at full amount, over 7 s): airport -40 (under an idling engine), town -39 (bells to -31), high wind -38 (gusts to
  // -33), storm wind -34, rain on the canopy in a storm -35 (over the rain bed). A waterfall -30 at its foot, -40 at 300 m; cowbells -37 over open meadow
  // (bells to -28); a train's horn down the valley -38 at its peak at 500 m, with a quieter echo off the cliffs. A city's roar -34 low over Midtown, -38 at
  // 1 km up, and a siren every 30-75 s (-37, 400-1100 m off). A big river -31 at its bank, -42 at 150 m.
  // A train on a viaduct -25 @20 m
  static constexpr double L_CAR = 1.5, L_TRUCK = 2, L_FLOCK = 1.4, L_CALL = 1.1, L_PLANE = 1.4, L_AIRPORT = 0.7, L_TOWN = 0.7, L_HIGH = 1, L_STORM = 1, L_CANOPY = 0.55, L_COWS = 1.3, L_CITY = 1.4, L_FALL = 3, L_HORN = 7.2, L_SIREN = 3.5, L_RIVER = 3.8, L_TRAIN = 3.4;
  static constexpr double CAR_R = 240, PLANE_R = 3500, FLOCK_R = 160, FALL_R = 1800, RAIL_R = 2200, RIVER_R = 450, TRAIN_R = 700, BIG = 0.8, TURN = 6.283185307179586; // (BIG: a mapped river has no size of its own: a big one)
  // a voice: gen: another number each time it starts over; clip: its layers (-1 none); delay, air: the travel time and the air's low-pass; ease: how slowly the level goes there; mix, rate: a layer's own
  struct Voice { double gen, on, clip[2], x, y, z, delay, air, level, ease, mix[2], rate[2]; };
  struct Bed { double gen, on, v, rate; }; struct Shot { double clip, x, y, z, gain, ref, delay, rate, air; };
  struct Kind { double idle, i0, i1, high, h0, h1, level, rpm0, rpm1; }; // (which layers it has and the rates each runs at; rpm0: NaN: goes by its spool)
  struct Other { double key, seen, kind, n, count, running; V3 p; }; // (another's plane: its loudest kind of engine, how hard it works)
  struct Fall { double x, z, h, foot; }; struct Town { double x, z, size; };

  Voice v[VOICES]; Bed bed[BEDS]; double nShot; Shot shot[SHOTS]; // (what is played: sound.h world; speaker.cpp)
  Kind K[KINDS]; i32 place, real, have, nTown, nRail, nFall, nOther, car[CARS], rolls[TRAINS], heard; u8 heavy[64]; Dice dice; const Town* town; double* rail; Fall fall[3]; Other who[OTHERS], own[PLANES];
  double t, rankT, flockT[16], ambT, gustT, gustTo, gust, sirenT, hornT, riverT, riverOff; i32 located, hit; double airport, townly, high, cows, city, roofs, over; V3 riverHit, riverP;

  bool has(int clip) const { return have >> clip & 1; }
  static double up(double a, double b, double x) { return smooth(a, b, x); }
  void start(Voice& o, int a, int b) { o = {o.gen + 1, 1, {(double)a, (double)b}, 0, 0, 0, 0, 0, 0, 0.08, {1, 1}, {1, 1}}; }
  static double dullness(double d) { return hi(700, 22000 * fexp(-d / 500)); }
  static double put(Voice& o, V3 p, V3 ear) { const double d = hyp3(p.x - ear.x, p.y - ear.y, p.z - ear.z); o.x = p.x; o.y = p.y; o.z = p.z; o.delay = lo(5, d / 343); o.air = dullness(d); return d; }
  void once(int clip, V3 p, V3 ear, double gain, double ref, double delay, double rate) { if (nShot >= SHOTS) return; shot[(int)nShot++] = {(double)clip, p.x, p.y, p.z, gain, ref, delay, rate, dullness(hyp3(p.x - ear.x, p.y - ear.y, p.z - ear.z))}; }

  // ---- road traffic: the nearest few cars, their tyres and engine as one hum
  static V3 carAt(Street& S, const Car& c) { if (c.path < 0) return {c.px, c.py, c.pz}; V3 p, d; S.point((int)c.path, c.s, p, d, 0); return p; }
  void cars(Street* S, V3 ear, bool rank, double agl) {
    if (!S) return;
    if (rank) {
      double bd[CARS]; int best[CARS], n = 0;
      if (agl < CAR_R) for (int k = 0; k < S->nMove; k++) {
        const Car& c = S->C[k]; if (c.v < 1) continue; if (c.path >= 0) { const Lane& L = *S->lanes[(int)c.path]; const double x = L.cx - ear.x, z = L.cz - ear.z, r = L.r + CAR_R; if (x * x + z * z > r * r) continue; } // (nowhere on its lane is near)
        const V3 p = carAt(*S, c); const double d = (p.x - ear.x) * (p.x - ear.x) + (p.z - ear.z) * (p.z - ear.z); if (d > CAR_R * CAR_R || (n == CARS && !(d < bd[n - 1]))) continue;
        int i = n < CARS ? n++ : n - 1; for (; i && d < bd[i - 1]; i--) { bd[i] = bd[i - 1]; best[i] = best[i - 1]; } bd[i] = d; best[i] = k;
      }
      for (int s = 0; s < CARS; s++) { bool in = false; for (int i = 0; i < n; i++) in |= best[i] == car[s]; if (v[s].on != 0 && !in) v[s].on = 0; }
      for (int i = 0; i < n; i++) { int s = 0; for (; s < CARS; s++) if (v[s].on != 0 && car[s] == best[i]) break; if (s < CARS) continue; for (s = 0; s < CARS && v[s].on != 0; s++) {} if (s == CARS) break; if (has(ROAD)) { start(v[s], ROAD, -1); car[s] = best[i]; } }
    }
    for (int s = 0; s < CARS; s++) {
      if (v[s].on == 0) continue; const Car& c = S->C[car[s]]; V3 p = carAt(*S, c); p.y += 0.8; const double d = put(v[s], p, ear), sp = lo(1, c.v / 22); const bool big = heavy[(int)c.type & 63];
      v[s].rate[0] = (big ? 0.72 : 0.9) + sp * (big ? 0.25 : 0.35); v[s].level = (big ? L_TRUCK : L_CAR) * (0.35 + 0.65 * sp) * (1 - up(CAR_R * 0.65, CAR_R, d)); v[s].ease = 0.15;
    }
  }

  // ---- other planes: the players', the circuit's and the shuttle helicopter, with the recorded engine layers
  // the loudest of a vehicle's engines and how hard it works; kinds: each engine's (-1: none recorded)
  void other(double key, bool seen, const Vehicle& A, const i8* kinds) {
    if (nOther >= OTHERS) return; Other& o = who[nOther++]; o = {key, seen ? 1.0 : 0.0, -1, 0, 0, 0, V(A.h, x)};
    for (int k = 0; k < A.ne; k++) {
      const Eng& e = A.En[k]; if (A.P[(int)e.part].alive == 0 || kinds[k] < 0 || (o.kind >= 0 && kinds[k] != o.kind)) continue; o.kind = kinds[k]; o.count++; const Kind& q = K[kinds[k]]; const bool revs = q.rpm0 == q.rpm0;
      o.n = hi(o.n, revs ? clampd((e.rpm - q.rpm0) / (q.rpm1 - q.rpm0), 0, 1) : e.spoolT); if (kinds[k] == ROCKET ? e.burning != 0 : revs ? e.rpm > 50 : true) o.running = 1;
    }
  }
  void planes(Movers* M, V3 ear, bool rank) {
    if (M) { if (M->R[PLANE].on && nOther < OTHERS) who[nOther++] = {-1, 1, PISTON, 0.62, 1, 1, M->R[PLANE].p}; if (M->R[HELI].on && nOther < OTHERS) who[nOther++] = {-2, 1, ROTOR, 0.75, 1, 1, M->R[HELI].p}; }
    Voice* q = v + CARS;
    if (rank) {
      double bd[PLANES]; int best[PLANES], n = 0;
      for (int k = 0; k < nOther; k++) { const Other& o = who[k]; if (o.seen == 0 || o.kind < 0) continue; const double d = len(o.p - ear); if (!(d < PLANE_R) || (n == PLANES && !(d < bd[n - 1]))) continue; int i = n < PLANES ? n++ : n - 1; for (; i && d < bd[i - 1]; i--) { bd[i] = bd[i - 1]; best[i] = best[i - 1]; } bd[i] = d; best[i] = k; }
      for (int s = 0; s < PLANES; s++) { bool in = false; for (int i = 0; i < n; i++) in |= who[best[i]].key == own[s].key && who[best[i]].kind == own[s].kind; if (q[s].on != 0 && !in) q[s].on = 0; }
      for (int i = 0; i < n; i++) {
        const Other& o = who[best[i]]; int s = 0; for (; s < PLANES; s++) if (q[s].on != 0 && own[s].key == o.key) break; if (s < PLANES) continue; for (s = 0; s < PLANES && q[s].on != 0; s++) {} if (s == PLANES) break;
        const Kind& k = K[(int)o.kind]; const int a = ENGINES + (int)o.kind * 2; if ((k.idle != 0 && !has(a)) || (k.high != 0 && !has(a + 1))) continue; if (k.idle != 0) start(q[s], a, k.high != 0 ? a + 1 : -1); else start(q[s], a + 1, -1); own[s] = o;
      }
    }
    for (int s = 0; s < PLANES; s++) {
      if (q[s].on == 0) continue; Other& x = own[s]; for (int k = 0; k < nOther; k++) if (who[k].key == x.key) x = who[k]; // (as it is now)
      const double d = put(q[s], x.p, ear), k = up(0.2, 0.8, x.n); const bool two = q[s].clip[1] >= 0;
      for (int i = 0; i < 2; i++) { const int c = (int)q[s].clip[i]; if (c < 0) continue; const Kind& r = K[(c - ENGINES) >> 1]; const bool high = (c - ENGINES) & 1; const double a = high ? r.h0 : r.i0, b = high ? r.h1 : r.i1; q[s].rate[i] = a + (b - a) * x.n; q[s].mix[i] = !two ? 1 : i ? fsin(k * TURN / 4) : fcos(k * TURN / 4); }
      q[s].level = L_PLANE * (x.kind < 0 ? 1 : K[(int)x.kind].level) * (0.32 + 0.68 * x.n) * sq(x.count > 0 ? x.count : 1) * x.running * (1 - up(PLANE_R * 0.7, PLANE_R, d)); q[s].ease = 0.15;
    }
    nOther = 0;
  }

  // ---- birds: wings and calls when you're close
  void birds(Street* S, V3 ear) {
    if (S) for (int k = 0; k < S->nF && k < 16; k++) {
      const Flock& f = S->F[k]; if (len(f.c - ear) > FLOCK_R || t < flockT[k]) continue; int left = 0; V3 one = {0, 0, 0}; for (int i = (int)f.i0; i < (int)f.i1; i++) if (S->B[i].alive != 0 && !left++) one = S->B[i].p; if (!left) continue; const bool gull = f.gull != 0;
      if (dice.roll() < 0.5) once(FLAPS, one, ear, L_FLOCK * lo(1, left / 10.0), 20, 0, gull ? 0.85 : 0.95 + dice.roll() * 0.15); else once(gull ? GULL : CROW, one, ear, L_CALL, 25, 0, 0.9 + dice.roll() * 0.2);
      flockT[k] = t + 3 + dice.roll() * 5;
    }
  }

  // ---- where you are: airport bustle, a town's or a city's hum, wind high up, a storm's, rain on the canopy, cowbells
  // looked at twice a second with a handful of the ground's heights; the beds cross over slowly and run only while they're heard
  bool looks(double dt) const { return ambT + dt > 0.5; }
  static double cityR(double agl) { return 120 + agl * 0.6; }
  static constexpr double CITY_TOP = 1500;
  void locate(V3 e, double agl, int built) { // (built: how many of the nine squares round here have buildings)
    located = 1; const double own = MAPD.real ? plan::outside(e.x, e.z, MAPD.real, 650) : 0, ax = MAPD.real ? own : hi(hi(-120 - e.x, 0), e.x - 430), az = MAPD.real ? 0 : hi(0, ab(e.z) - (MAPD.rwyLen > 0 ? MAPD.rwyLen : 1800) / 2 - 60); // (the airfield: from the runway to past the terminal, only on or near the ground)
    airport = (1 - up(60, 650, hyp2(ax, az))) * (1 - up(15, 140, agl));
    townly = 0; for (int k = 0; k < nTown; k++) { const double d = hi(0, hyp2(e.x - town[k].x, e.z - town[k].z) - 260 * town[k].size); townly = hi(townly, (1 - up(0, 650, d)) * sq(town[k].size)); } townly *= 1 - up(50, 380, agl);
    double peak = 0; for (int k = 0; k < 6; k++) { const double a = k / 6.0 * TURN, h = gridAt(e.x + fcos(a) * 250, e.z + fsin(a) * 250); peak = hi(peak, up(-300, -40, h - e.y) * up(500, 1100, h - WLD.water)); } // (skimming close past a mountain)
    high = hi(up(600, 2000, agl), peak);
    cows = 0; if ((place == VALLEY || place == ALPS) && agl < 300) { // (open grass round you, no wood, no village, low enough to hear the herd)
      double open = 0; for (int k = 0; k < 5; k++) { const double a = k / 4.0 * TURN, r = k ? 120 : 0, x = e.x + fcos(a) * r, z = e.z + fsin(a) * r; if (groundAt(x, z, INF).type != T_GRASS) continue; const int c = coverAt(x, z); open += 1 - lo(1, (c > 1 ? (c - 1) / 254.0 : 0) * 1.5); }
      cows = open / 5 * (1 - up(30, 300, agl)) * (1 - townly) * (1 - airport); }
    city = place == NYC && built >= 0 && agl < CITY_TOP ? up(1, 6, built) * (1 - up(200, 1500, agl) * 0.75) : 0; roofs = up(40, 260, agl);
  }
  void lay(int k, double amount, double rate = 0) {
    Bed& b = bed[k]; const bool loud = amount > 0.002; if (loud && b.on == 0) { if (!has(k)) return; b.gen++; b.on = 1; quiet[k] = 0; } if (b.on == 0) return;
    b.v = hi(0, amount); b.rate = rate; quiet[k] = loud ? 0 : quiet[k] + 1; if (quiet[k] > 400) b.on = 0; // (some 6 s of silence)
  }
  i32 quiet[BEDS];
  void ambience(V3 ear, double dt, double agl, int f, double wind, double rain, int built) {
    ambT += dt; if (ambT > 0.5) { ambT = 0; locate(ear, agl, built); }
    gustT -= dt; if (gustT < 0) { gustT = 0.8 + dice.roll() * 2.2; gustTo = fpow(dice.roll(), 1.5); } gust += (gustTo - gust) * lo(1, dt * 1.2); // (a slow random walk the high wind follows)
    const double night = f & NIGHT ? 0.6 : 1, storm = f & STORMY ? lo(1, (wind != 0 ? wind : 15) / 15) : 0;
    lay(AIRPORT, airport * night * L_AIRPORT); lay(TOWN, place == NYC ? 0 : townly * night * L_TOWN); { const double c = city * (f & NIGHT ? 0.7 : 1) * L_CITY; lay(CITY, c * sq(1 - roofs)); over = c * sq(roofs); } /* (the street's cars and horns, then the hum of it all from over the roofs) */ lay(HIGH, high * (0.45 + 0.75 * gust) * L_HIGH * (1 - 0.5 * storm), 0.8 + 0.25 * gust); lay(STORM, storm * L_STORM * (0.7 + 0.5 * gust));
    lay(COWS, cows * (f & NIGHT ? 0.25 : 1) * (1 - 0.8 * storm) * L_COWS); lay(CANOPY, f & COCKPIT ? lo(1.6, rain) * L_CANOPY : 0); // (the rain drums on the glass right next to you: not muffled)
  }

  // ---- real places: waterfalls down the cliffs, a siren across the city, trains hooting along the real railways (New York's: a train that is there)
  void spots(Street* S, V3 ear, double dt, double agl) {
    int b = -1; double bd = FALL_R; V3 at = {0, 0, 0}; for (int k = 0; k < nFall; k++) { const Fall& q = fall[k]; const V3 p = {q.x, lo(q.foot + q.h, hi(q.foot, ear.y)), q.z}; const double d = len(p - ear); if (d < bd) { bd = d; b = k; at = p; } } // (a line from its foot to its lip, heard from the point of it nearest you)
    Voice& o = v[FALL]; if (b >= 0) { if (o.on == 0 && has(FALLING)) start(o, FALLING, -1); put(o, at, ear); o.level = L_FALL * (1 - up(FALL_R * 0.6, FALL_R, bd)); o.ease = 0.4; } else o.on = 0;
    if (located && city > 0.3) { if (sirenT != sirenT) sirenT = 10 + dice.roll() * 15; sirenT -= dt; if (sirenT < 0) {
      sirenT = 30 + dice.roll() * 45; const double a = dice.roll() * TURN, d = 400 + dice.roll() * 700, x = ear.x + fcos(a) * d, z = ear.z + fsin(a) * d; const int which = dice.roll() < 0.5 ? SIREN2 : SIREN; once(which, {x, hi(gridAt(x, z), WLD.water) + 3, z}, ear, L_SIREN, 120, 0, 0.95 + dice.roll() * 0.1); } }
    const trains::Trains* T = S ? S->rails : 0; if (!nRail && !T) return; if (T && T->mine.horn) { T->mine.horn = false; const double h = blows(T->L[T->mine.leg].kind); once(HORN, T->mine.at[0] + V3{0, 4, 0}, ear, L_HORN * 1.6, 80, 0, h != 0 ? h : 1.25); } hornT -= dt; if (hornT > 0) return; hornT = 40 + dice.roll() * 50; if (agl > 900) return;
    int r = -1; double d2 = RAIL_R * RAIL_R, high = 1; V3 one = {0, 0, 0}; if (T) trains::whole(*T, S->clock, ear, RAIL_R, [&](int, int kind, V3 q, double v) { const V3 e = q - ear; const double d = dot(e, e); if (v > 3 && d < d2 && d > 150 * 150 && blows(kind) != 0) { d2 = d; r = 0; one = q; high = blows(kind); } }); else for (int k = 0; k < nRail; k++) { const double x = rail[k * 2] - ear.x, z = rail[k * 2 + 1] - ear.z, d = x * x + z * z; if (d < d2 && d > 250 * 250) { d2 = d; r = k; } } if (r < 0) return;
    const double x = T ? one.x : rail[r * 2], z = T ? one.z : rail[r * 2 + 1]; const V3 p = {x, T ? one.y + 4 : gridAt(x, z) + 4, z}; const double d = len(p - ear); const int n = dice.roll() < 0.5 ? 1 : 2; const double echo = 1.6 + dice.roll() * 1.6, rate = high * (1.02 + dice.roll() * 0.08);
    for (int k = 0; k < n; k++) { once(HORN, p, ear, L_HORN, 80, k * 1.4 + d / 343, rate); once(HORN, p, ear, L_HORN * 0.3, 80, k * 1.4 + d / 343 + echo, rate); } // (with its echo off the cliffs)
  }

  // the kinds of train (trains.h Kind): how high they sound rolling, how loud; and the horn, how high it is (0: none on the open line). The Swiss ones' is higher; the small rack railways are light on their wheels
  static constexpr double ROLLS[trains::KINDS][3] = {{.88, 1, 0}, {.88, 1, 0}, {.88, 1, 0}, {.88, 1, 0}, {.88, 1, 1}, {.88, 1, 1}, {.88, 1, 1}, {.88, 1, 1}, {.72, 1, 1}, {1.12, .5, 0}, {1.12, .5, 0},
    {.92, 1, 1.26}, {1, .8, 1.26}, {1, .8, 1.26}, {1.06, .6, 1.32}, {1.06, .6, 0}, {1.12, .5, 0}, {1.18, .4, 0}, {.94, .5, 1.5}, {1.25, .2, 0}, {.72, 1, 1.22}, {.76, .9, .9}};
  static double blows(int kind) { return ROLLS[kind][2]; }
  // ---- the trains: the nearest two that move, from the nearest place of each: a rumble that comes, stays as long as it is long, and goes
  void trains(Street* S, V3 ear) {
    struct One { int id, kind; V3 p; double v, d; } near[TRAINS]; int n = 0; if (S && S->rails && has(TRAIN)) trains::whole(*S->rails, S->clock, ear, TRAIN_R, [&](int id, int kind, V3 p, double v) { const double d = len(p - ear); if (v < 0.5 || (n == TRAINS && d >= near[n - 1].d)) return; int i = n < TRAINS ? n++ : n - 1; for (; i && d < near[i - 1].d; i--) near[i] = near[i - 1]; near[i] = {id, kind, p, v, d}; });
    Voice* q = v + RAILS; bool put_[TRAINS] = {}; for (int s = 0; s < TRAINS; s++) if (q[s].on != 0) { int i = 0; while (i < n && near[i].id != rolls[s]) i++; if (i == n) q[s].on = 0; else put_[i] = true; } for (int i = 0; i < n; i++) if (!put_[i]) for (int s = 0; s < TRAINS; s++) if (q[s].on == 0) { start(q[s], TRAIN, -1); rolls[s] = near[i].id; break; }
    for (int s = 0; s < TRAINS; s++) if (q[s].on != 0) for (int i = 0; i < n; i++) if (near[i].id == rolls[s]) { const One& o = near[i]; const double d = put(q[s], o.p + V3{0, 1, 0}, ear), sp = lo(1, o.v / 22); q[s].rate[0] = ROLLS[o.kind][0] + 0.22 * sp; q[s].level = L_TRAIN * ROLLS[o.kind][1] * sq(sp) * (1 - up(TRAIN_R * 0.5, TRAIN_R, d)); q[s].ease = 0.2; }
  }

  // ---- rivers: rushing water at the nearest bit of one, looked for in rings twice a second; the sound glides along the bank as that changes
  void river(V3 ear, double dt, double agl) {
    if (!real) return; riverT += dt;
    if (riverT > 0.5) { riverT = 0; hit = 0; static const double R[8] = {0, 25, 50, 90, 140, 210, 300, 420}; if (agl < RIVER_R) for (int q = 0; q < 8 && !hit; q++) { const int n = R[q] > 0 ? (int)hi(8, fl(R[q] / 12 + 0.5)) : 1; for (int k = 0; k < n; k++) { const double a = (double)k / n * TURN, x = ear.x + fcos(a) * R[q], z = ear.z + fsin(a) * R[q], h = riverAt(x, z); if (h == h) { hit = 1; riverHit = {x, h + 1, z}; break; } } } }
    Voice& o = v[RIVER];
    if (hit) { riverOff = 0; if (o.on == 0) { riverP = riverHit; if (has(WATER)) start(o, WATER, -1); } riverP = riverP + (riverHit - riverP) * lo(1, dt * 2); const double d = put(o, riverP, ear); o.rate[0] = 1.12 - 0.22 * BIG; o.level = L_RIVER * (0.25 + 0.75 * BIG) * (1 - up(RIVER_R * 0.6, RIVER_R, d)); o.ease = 0.5; }
    else if (o.on != 0) { o.level = 0; o.ease = 0.5; if (++riverOff > 120) { o.on = 0; riverOff = 0; } }
  }

  void frame(double dt, V3 ear, int f, double wind, double rain, int clips, int built, Street* S, Movers* M) {
    have = clips; nShot = 0; t += dt; const bool rank = t - rankT > 0.25; if (rank) rankT = t; const double agl = ear.y - hi(gridAt(ear.x, ear.z), WLD.water);
    cars(S, ear, rank, agl); planes(M, ear, rank); if (rank) birds(S, ear); ambience(ear, dt, agl, f, wind, rain, built); spots(S, ear, dt, agl); river(ear, dt, agl); trains(S, ear);
  }
  void begin(int where, u32 seed, const u8* big, int nBig) {
    place = where; dice.s = seed ? seed : 1; for (int k = 0; k < KINDS; k++) { const EngRec& r = ENG_REC[k + (k >= 3)]; const int m = layersOf(r.out, ENG_OUT); const auto &i = r.out[0], &h = r.out[m - 1]; K[k] = {m > 1 ? 1.0 : 0.0, i.a, i.b, 1.0, h.a, h.b, r.level, r.rpm1 != 0 ? r.rpm0 : __builtin_nan(""), r.rpm1 != 0 ? r.rpm1 : __builtin_nan("")}; } /* (engines.h has the electric motor, fourth, which none of these is) */ for (int k = 0; k < nBig && k < 64; k++) heavy[k] = big[k]; rankT = -1; ambT = 1; gust = gustTo = 0.5; riverT = 1; sirenT = NONE_H; hornT = 15 + dice.roll() * 25;
    static const Fall F[3] = {{8674, 4540, 297, 0}, {11170, 5977, 140, 0}, {10807, 7136, 417, 0}}; if (place == VALLEY) for (; nFall < 3; nFall++) { // (Staubbach, Trümmelbach, Mürrenbach: where they really are, and their drop)
      Fall& q = fall[nFall] = F[nFall]; q.foot = gridAt(q.x, q.z); for (int k = 0; k < 8; k++) { const double a = k / 8.0 * TURN; q.foot = lo(q.foot, gridAt(q.x + fcos(a) * 120, q.z + fsin(a) * 120)); } }
  }
  // what of the place it reads: towns (x, z, size), railways (their points one after the other, a point's line in of): one each 150 m or so is kept
  void about(const double* towns, int nt, const double* pts, const i32* of, int np) {
    nTown = nt; Town* T = (Town*)halloc(nt * sizeof(Town) + 8); memcpy(T, towns, nt * sizeof(Town)); town = T; rail = (double*)halloc(np * 16 + 8); nRail = 0; double x = 1e9, z = 1e9;
    for (int k = 0; k < np; k++) { if (k && of[k] != of[k - 1]) x = z = 1e9; const double a = pts[k * 2], b = pts[k * 2 + 1]; if ((a - x) * (a - x) + (b - z) * (b - z) > 150 * 150) { rail[nRail * 2] = a; rail[nRail * 2 + 1] = b; nRail++; x = a; z = b; } }
  }
};
EX(hsSize) int hsSize() { return sizeof(Heard); }
EX(hsNew) void hsNew(Heard* H, int place, u32 seed, const u8* big, int nBig) { H->begin(place, seed, big, nBig); }
EX(hsAbout) void hsAbout(Heard* H, int real, const double* towns, int nt, const double* pts, const i32* of, int np) { H->real = real; H->about(towns, nt, pts, of, np); }
EX(hsEnd) void hsEnd(Heard* H) { hfree((void*)H->town); hfree(H->rail); }
EX(hsOther) void hsOther(Heard* H, double key, int seen, double* d, const i32* n, const i8* kinds) { H->other(key, seen, vehicleAt(d, n), kinds); }
// how far out the city is looked for in this frame, 0: it isn't
EX(hsLooks) double hsLooks(Heard* H, double dt, double x, double y, double z) { if (!H->looks(dt)) return 0; const double agl = y - hi(gridAt(x, z), WLD.water); return agl < Heard::CITY_TOP ? Heard::cityR(agl) : 0; }
EX(hsFrame) void hsFrame(Heard* H, double dt, double x, double y, double z, int flags, double wind, double rain, int clips, int built, Street* S, Movers* M) { H->frame(dt, {x, y, z}, flags, wind, rain, clips, built, S, M); }
// how many of the nine 50 m squares round a point, r apart, have something solid in them (kern/solids.h)
EX(soAround) int soAround(Solids* S, double x, double z, double r) { int n = 0; for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) { const auto* c = S->square((int)fl((x + a * r) / 50), (int)fl((z + b * r) / 50), false); n += c && c->k.n; } return n; }

// ---- the engine voices of what drives and sails (src/motorSound.js has their nodes, and what makes each sound the way it does)
struct Motor {
  // rpm: the real engine's range, not the physics' (which only says how far along idle..max it is). gear: the audio gearbox, each gear's top speed as a share of the
  // vehicle's (none: boats; a dirt bike's and a car's first is short, a sport bike's tall); launch: the revs the clutch is slipped at pulling away (a share of the range,
  // at full gas); up, down: how fast it revs freely (ranges a second: a single's light flywheel is quick, a V8 or a big inboard slow); prop: the revs a boat's propeller
  // lets it reach at full gas standing still (it unloads as the boat speeds up). lp, form: the low-pass and the resonance, idle to redline; rasp, lump, breath: the mix;
  // whine: Hz a rev, and how loud; water: the wet exhaust's burble. gain: balanced by measurement against the Cessna recording 8 m behind: full throttle about -40, idle -53 dB weighted
  struct Kind { double idle, red, cyl; int gears; double gear[6], launch, up, down, prop, lp[2], form[2], rasp, lump, breath, gain, pops, brap, whine[2], water, rush; };
  static constexpr Kind KIND[6] = { // (dirt bike, sport bike, V8, outboard, inboard, jet ski: motorSound.js MOTOR)
    {1700, 11500, 1, 5, {0.32, 0.47, 0.62, 0.8, 1}, 0.45, 4, 3, 0, {500, 4200}, {420, 1500}, 0.55, 0.6, 0.6, 0.53, 1, 1, {0, 0}, 0, 0},
    {1500, 14000, 4, 6, {0.42, 0.55, 0.67, 0.78, 0.89, 1}, 0.38, 3, 2.2, 0, {700, 7500}, {600, 2800}, 0.3, 0.05, 0.35, 0.45, 0.8, 0, {0, 0}, 0, 0},
    {800, 6800, 8, 5, {0.27, 0.44, 0.62, 0.8, 1}, 0.3, 1.7, 1.1, 0, {320, 3200}, {180, 750}, 0.35, 0.7, 0.8, 0.42, 1, 0, {1.25, 0.05}, 0, 0},
    {750, 6000, 6, 0, {}, 0, 1.3, 1, 0.7, {450, 3000}, {500, 1500}, 0.25, 0.25, 0.4, 0.57, 0, 0, {0.4, 0.03}, 0.5, 0},
    {650, 4800, 8, 0, {}, 0, 0.8, 0.6, 0.82, {260, 1900}, {150, 550}, 0.2, 0.8, 0.6, 0.4, 0, 0, {0, 0}, 1, 0},
    {1300, 7800, 3, 0, {}, 0, 1.6, 1.2, 0.62, {600, 4200}, {700, 2200}, 0.3, 0.2, 0.3, 0.72, 0, 0, {0.55, 0.035}, 0.4, 0.5}};
  struct Pop { double hz, peak, dur, delay; };
  struct Mix { double fire, ease, log, pre, lp, form, rf, rg, ram, bf, bg, wh, whg, wg, wl, wlg, jg, gain, fade; } m; double rpm, shift, nPop; Pop pop[8]; // (what its parts are set to: speaker.cpp)
  i32 kind, gear; double rpmS, clock, airT, shiftT, lastThr, popped; Dice dice;
  void begin(int k, u32 seed) { *this = {}; kind = k; rpmS = KIND[k].idle; clock = NONE_H; shiftT = popped = -INF; dice.s = seed ? seed : 1; }

  // The revs as a driver would hear them. Wheels: through the gearbox from the driven wheels' speed (wheelV: faster than the road while they spin, 0 locked, NaN none),
  // the clutch slipping when pulling away; with no driven wheel on the ground (a jump) it revs freely to the throttle, up to the rev limiter. Boats: the propeller holds
  // the revs down until the boat gets going, and lets them run away when it comes out of the water (bite).
  void rev(double thr, double vmax, double bite, double ground, double wheelV, bool down, double dt) {
    const Kind& M = KIND[kind]; const double span = M.red - M.idle; double to; bool coupled = false; shift = 0;
    if (!M.gears) { const double u = lo(1, ground / (vmax != 0 ? vmax : 25)); to = M.idle + span * thr * (bite < 0.3 ? 1 : M.prop + (1 - M.prop) * u); }
    else if ((airT = wheelV != wheelV || !down ? airT + dt : 0) > 0.25) to = M.idle + span * thr; // (off the ground: free revs)
    else if (airT > 0) to = rpmS; // (a hop over a bump: the drivetrain carries it over)
    else { // the gear goes with the road speed (nobody changes up for wheelspin); the revs with the driven wheels
      const double vm = vmax != 0 ? vmax : 50, g = lo(1.05, ground / vm), f = lo(1.05, wheelV / vm);
      if (gear < M.gears - 1 && g > M.gear[gear] * 0.97) { gear++; shift = 1; } else if (gear > 0 && g < M.gear[gear - 1] * 0.7) { gear--; shift = -1; }
      const double geared = hi(M.idle, M.red * lo(1.02, f / M.gear[gear]) * 0.97), launch = M.idle + span * M.launch * thr;
      // pulling away the clutch slips at the launch revs and is let out by the time the wheels would turn the engine at some 70 % of them (a tall first gear, like a
      // sport bike's, is slipped for longer); after that the wheels set the revs
      const double out = hi(2, 0.7 * launch * M.gear[0] * vm / (M.red * 0.97)), clutch = smooth(0.15 * out, out, ground);
      if (clutch >= 1 || geared >= launch) { to = geared; coupled = true; } else to = launch + (geared - launch) * clutch;
    }
    // the rev limiter: bouncing off the redline at full gas (in the air, a spinning wheel, a propeller out of the water)
    if (thr > 0.9 && rpmS > M.red * 0.985) { const double c = clock == clock ? clock : 0; to = c - fl(c / 0.09) * 0.09 < 0.045 ? M.red * 0.94 : M.red; } to = lo(to, M.red);
    if (coupled && shift == 0) rpmS += (to - rpmS) * lo(1, dt * 18); // locked to the wheels: follows them closely
    else if (shift > 0) rpmS = to; // the clutch drops it straight onto the next gear's revs
    else { const double step = span * (to > rpmS ? M.up * (0.3 + 0.7 * thr) : M.down) * dt; rpmS += hi(-step, lo(step, to - rpmS)); }
    rpm = rpmS;
  }
  // a frame of the voice. now: the audio's clock; rpmIs: the physics' own (running or not); pitch: a misfire's or a start's (sound.h); many: how much louder for how many of them
  void sound(double now, double rpmIs, double thr, double vmax, double bite, double ground, double wheelV, bool down, bool water, double pitch, double many) {
    const Kind& M = KIND[kind]; const bool running = rpmIs > 50; const double dt = clock == clock ? lo(0.1, hi(0, now - clock)) : 0; clock = now; rev(thr, vmax, bite, ground, wheelV, down, dt);
    const double r = rpm * pitch, n = smooth(0, 1, (rpm - M.idle) / (M.red - M.idle)), load = 0.35 + 0.65 * thr; const bool up_ = shift > 0; if (up_) shiftT = now; const double dip = now - shiftT < 0.14 ? 0.45 : 1; // (load: off the throttle the note thins out)
    m.fire = r / 60 * (M.cyl / 2); m.ease = up_ ? 0.01 : 0.02; m.log = M.lump * (1 - n) * (1 - n) * 0.9; m.pre = 0.7 + load * 1.4 + (M.brap != 0 ? 0.6 * thr : 0); m.lp = M.lp[0] + (M.lp[1] - M.lp[0]) * (0.25 * n + 0.75 * n * load); m.form = M.form[0] + (M.form[1] - M.form[0]) * n;
    m.rf = 1200 + 2600 * n; m.rg = M.rasp * 0.15 * load; m.ram = M.rasp * 0.25 * load; m.bf = 120 + 500 * n; m.bg = M.breath * (0.25 + 0.6 * thr); m.wh = r * M.whine[0]; m.whg = M.whine[1] * (0.3 + thr) * (0.3 + n);
    const double wet = water ? 1 : 0.3; m.wg = M.water * 0.5 * wet * (1 - 0.6 * n); m.wl = 3 + 6 * n; m.wlg = M.water * 0.35 * wet; m.jg = M.rush * 0.12 * thr * (0.4 + n); m.gain = running ? (0.18 + 0.22 * load + 0.12 * n) * M.gain * many * dip : 0; m.fade = up_ ? 0.02 : 0.06;
    // lifting off at high revs: pops and crackles in the exhaust; a change up on a bike: a little pop
    nPop = 0; if (M.pops != 0 && running) {
      if (lastThr - thr > 0.3 && n > 0.35 && !(now - popped < 1)) { popped = now; for (int k = 0; k < 3 + (int)(dice.roll() * 3); k++) { const double hz = 500 + dice.roll() * 500; pop[(int)nPop++] = {hz, 0.55 * M.pops, 0.12, k * 0.09 + dice.roll() * 0.08}; } }
      if (up_ && thr > 0.5 && M.cyl <= 4) pop[(int)nPop++] = {700, 0.35 * M.pops, 0.08, 0.02}; }
    lastThr = thr > lastThr ? thr : lastThr + (thr - lastThr) * lo(1, dt * 2.5); // (where the gas was a moment ago: the engine itself falls over several frames)
  }
};
EX(moNew) Motor* moNew(int kind, u32 seed) { Motor* M = (Motor*)halloc(sizeof(Motor)); M->begin(kind, seed); return M; }
// f: 1 on the ground, 2 in the water
EX(moSound) void moSound(Motor* M, double now, double rpm, double thr, double vmax, double bite, double ground, double wheelV, int f, double pitch, double many) { M->sound(now, rpm, thr, vmax, bite, ground, wheelV, f & 1, f & 2, pitch, many); }

// ---- the voice in the cockpit: the radio altimeter's count on landing, warnings, take-off calls. Each call has a priority: a higher one may cut in, a lower one waits or is dropped
struct Caller {
  enum { PULLUP, STALLED, SINKRATE, GEAR, BANK, ROTATE, POSRATE, SMOOTH, FIRM, COUNT }; // (callouts.js CALLS; then 100, 50, 40, 30, 20 and 10 feet)
  static constexpr double FT = 0.3048;
  // which calls each kind gets: a helicopter has no stall, no take-off roll and no wings to over-bank; a rocket only gets told it is about to hit the ground; cars, bikes and boats get none of it
  static constexpr i32 PLANE_ = 0x3ff, HELI_ = 1 << PULLUP | 1 << SINKRATE | 1 << GEAR | 1 << SMOOTH | 1 << FIRM | 1 << COUNT, ROCKET_ = 1 << PULLUP | 1 << SINKRATE;
  double nSaid, said[8]; // (what the page says now)
  i32 allow, can, busyPrio, armed, next, rolled, wasGround; double t, busy, cool[COUNT], low, vr, liftT;
  bool say(int what, double wait = 0) {
    static const double PRIO[COUNT] = {5, 4, 3, 3, 2, 2, 2, 1, 1}, LEN[COUNT] = {1.2, 1.35, 0.5, 1.1, 1.65, 0.4, 0.75, 0.7, 0.7};
    if (!(allow >> what & 1) || t < cool[what] || (t < busy && PRIO[what] <= busyPrio) || !(can >> what & 1)) return false; said[(int)nSaid++] = what; busy = t + LEN[what] + 0.15; busyPrio = (i32)PRIO[what]; cool[what] = t + wait; return true;
  }
  void landing(double vs) { if (vs < 2) say(SMOOTH); else if (vs < 3.2) say(FIRM); }
  void frame(const Head& h, double dt) {
    t += dt; if (h.dead != 0 || h.wrecked != 0 || !allow) return; const double agl = h.xy + low - hi(gridAt(h.xx, h.xz), WLD.water), vy = h.vy, V = h.airspeed; const bool ground = h.onGround != 0;
    // take-off: "Rotate" at its speed on the ground, "Positive rate" once climbing away
    if (ground) { if (!rolled && V > vr && h.throttle > 0.5) { rolled = 1; say(ROTATE); } if (V < 5) rolled = 0; liftT = NONE_H; } else if (wasGround) liftT = t;
    if (t - liftT < 12 && vy > 1.5 && agl > 10 * FT && agl < 300 * FT && rolled) { say(POSRATE); liftT = NONE_H; } wasGround = ground; if (ground) { armed = 0; return; }
    // the count on the way down (armed once above 150 ft); those already dropped through are skipped
    static const double F[6] = {100, 50, 40, 30, 20, 10}; if (agl > 150 * FT) { armed = 1; next = 0; }
    if (armed && vy < -0.3 && V > 12) while (next < 6 && agl < F[next] * FT) { const int c = next++; if ((next == 6 || agl > F[next] * FT) && (allow >> COUNT & 1) && (can >> (COUNT + c) & 1)) said[(int)nSaid++] = COUNT + c; }
    const double hits = vy < -0.5 ? agl / -vy : INF; // (seconds to the ground at this rate)
    if (agl < 300 && vy < -8 && hits < 5 && V > 25) say(PULLUP, 2.5); else if (agl < 300 && vy < -6 && hits < 10 && V > 20) say(SINKRATE, 4);
    if (h.stalled != 0) say(STALLED, 4); if (h.hasRetract != 0 && h.gearDown == 0 && agl < 150 * FT && agl > 5 * FT && vy < -0.5 && V < 90) say(GEAR, 6);
    if (h.mass > 20000 && agl > 10 && ab(2 * (h.qx * h.qy + h.qw * h.qz)) > 0.766044443118978) say(BANK, 6); // (past 50 degrees; heavies only: in a fighter, steep banks are the point)
  }
};
EX(coSize) int coSize() { return sizeof(Caller); }
// kind: 0 a plane, 1 a helicopter, 2 a rocket; vr: the speed it lifts off at. What it stands on is its lowest point
EX(coNew) void coNew(Caller* C, int kind, double* d, const i32* n, double vr) { Vehicle A = vehicleAt(d, n); C->allow = kind == 0 ? Caller::PLANE_ : kind == 1 ? Caller::HELI_ : Caller::ROCKET_; C->vr = vr; C->liftT = NONE_H; C->wasGround = A.h.onGround != 0; double y = INF; for (int k = 0; k < A.np; k++) { V3 a, b; made::boxOf(A, k, true, a, b); y = lo(y, a.y); } C->low = lo(0, y - A.h.comy); }
EX(coLand) void coLand(Caller* C, double vs, int can) { C->nSaid = 0; C->can = can; C->landing(vs); }
EX(coFrame) void coFrame(Caller* C, double* d, double dt, int can) { C->nSaid = 0; C->can = can; C->frame(*(Head*)d, dt); }
EX(blank) void* blank(int n) { void* p = halloc(n); memset(p, 0, n); return p; } // (room for one of these: src/keptK.js)
}
