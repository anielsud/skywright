// What a place has of cars, put there as a flight starts (src/vehicles.js hands over the place; tools/test/ref/setting/vehicles.js is the JavaScript this was): those of the
// new roads (driving.h: rows to be put on a lane as they are needed), what goes round the apron, and the parked ones, each of a type and a paint by the place's own
// chance. One run of it goes through all of this and on into the driving, so what is drawn, and when, is part of the place: the order below is not to be changed.
#pragma once
#include "driving.h"
#include "movers.h"
#include "hangar.h"
namespace game {
static const ::Lots* lotsHere(); // (the place's car parks, 0: it has none: abroad.h)
namespace cars {
enum { sedan, hatch, compact, suv, wagon, minivan, coupe, sport, pickup, offroad, taxi, police, postvan, utility, towtruck, garbage, ambulance, firetruck, citybus, schoolbus, tanker, tug, cart, veyron, aventador, countach, koenig, porsche, goblin, formula, TYPES }; // (from veyron on: the supercars, tools/traffic/exotics.mjs, few and far between)
static const char NAMES_[] = "sedan hatch compact suv wagon minivan coupe sport pickup offroad taxi police postvan utility towtruck garbage ambulance firetruck citybus schoolbus tanker tug cart veyron aventador countach koenig porsche goblin formula";
// how many of each to one another on the roads, what a city adds to that, and parked (0: none); m to the roof; the smallest kind of new road one takes (ways.h l_class: 6 a side street)
struct Kind { double mix, city, park, tall, only; }; static const Kind KIND_[TYPES] = {
  {14, 0, 10, 1.6, 15}, {10, 0, 9, 1.6, 15}, {8, 0, 9, 1.6, 15}, {12, 0, 9, 1.9, 15}, {6, 0, 5, 1.6, 15}, {6, 0, 5, 1.9, 15}, {4, 0, 3, 1.6, 15}, {1.5, 0, 0.6, 1.6, 15}, {8, 0, 6, 1.9, 15}, {4, 0, 3, 1.9, 15}, {0.6, 26, 0, 1.6, 15}, {1, 2, 0, 1.6, 15}, {2, 3, 0.8, 2.6, 15},
  {2, 0, 0.6, 2.4, 15}, {0.7, 0, 0, 2.6, 15}, {0.8, 1.5, 0, 3.3, 7}, {0.5, 1, 0, 2.7, 15}, {0.3, 0, 0, 3.2, 6}, {2, 4, 0, 3.2, 4}, {0.8, 0, 0, 3.1, 6}, {1.2, 0, 0, 3.2, 2}, {0, 0, 0, 1.6, 15}, {0, 0, 0, 1.6, 15},
  {.45, 0, .4, 1.25, 15}, {.45, 0, .4, 1.25, 15}, {.45, 0, .4, 1.2, 15}, {.45, 0, .4, 1.3, 15}, {.45, 0, .4, 1.35, 15}, {.45, 0, .4, 1.25, 15}, {.35, 0, .3, 1.15, 15}};
static const i32 PAINT[16] = {0xc8102e, 0xf2f2ee, 0x1d4e89, 0x202326, 0x8a9099, 0xd0d3d6, 0x2e6b3f, 0x6fb7e9, 0x7a2030, 0xe8a43c, 0x3b3f6b, 0xf2f2ee, 0x202326, 0xb0b4b8, 0x5a3a28, 0xe6dccb}, WHITE = 0xffffff, BRIGHT[8] = {0xffb400, 0xd4121a, 0x58c322, 0xff5a00, 0x1f6fe0, 0xf4f4f0, 0x24272b, 0x6b2fb3}; // (bright: the supercars')
// by the picture's detail (Low, Medium, High, Ultra): the new roads' cars, how many a metre of lane, how far out they drive; how far off (m) a car is drawn with less detail (from the full model:
// further out at Ultra, #564), and one of the new roads', three to five times as many, by what can be told from the full model: each level from where its surface is about half a pixel off at 1080
// lines (measured, tools/traffic/far.mjs), then how far there is a contact shadow. Low goes from the second to the last at once: no shape, and so no draw, more than before
static const int POOL[4] = {620, 1700, 4400, 6400}; static const double PER_M[4] = {.010, .016, .0255, .0255}, LODS[4][2] = {{35, 150}, {38, 170}, {70, 320}, {110, 450}}, NEW[4][4] = {{35, 220, 220, 150}, {38, 170, 370, 170}, {55, 180, 420, 320}, {80, 240, 520, 450}};
static const double LAND[4] = {.13, .2, .6, .9}; // (by tier: the land round a city has this much of its traffic)
static const int PARKED[3] = {300, 500, 800}, ABOUT[3] = {62, 106, 166}; static const double DRAWN_[3] = {1200, 1800, 3000}, THICK[3] = {.025, .021, .018}; // (by Low, Medium, High: parked cars drawn at most, the nearest; m, how far off any is drawn. about: those of a place that is no city, on its squares' own lanes; thick: and at most so many a metre of lane, where there are few lanes)
// a city's car parks, by tier: how far off (m) their cars are drawn (further out the lot's own photograph shows some), how many parked ones at most, to where the full model and the next one go (then the thinnest, 120 triangles); the everyday cars that stand there
static const double LOT_R[4] = {340, 560, 800, 1000}, LOT_LODS[4][3] = {{10, 25, 60}, {15, 35, 90}, {40, 100, 220}, {80, 200, 400}}; static const int LOT_CAP[4] = {3000, 6000, 8000, 10000}; static const u8 LOT_CARS[] = {sedan, hatch, compact, suv, wagon, coupe, pickup, minivan, offroad, veyron, aventador, countach, koenig, porsche, goblin, formula};
static const double ROOM_L = 7, ROOM_W = 2.6; // (m a parked car takes along a street and across, the gap to the next one with it)
static_assert(TYPES <= MOST_TYPES, "traffic.h has room for them"); struct Mover { i32 type, color; double s, v, want; }; /* (s, v, want: round the apron, how far, how fast) */ struct Still { double x, z, yaw; i32 type, color; };
struct Odds { i32 t[TYPES + 1]; double w[TYPES + 1], sum; int n; void add(int k, double v) { t[n] = k; w[n++] = v; sum += v; } int operator()(Rnd& r) const { double x = r() * sum; for (int i = 0; i < n; i++) if ((x -= w[i]) < 0) return t[i]; return t[0]; } };
static i32 paintOf(int t, int k) { return t <= offroad ? PAINT[k & 15] : t >= veyron && t != formula ? BRIGHT[k & 7] : WHITE; } static i32 colour(Rnd& r, int t) { return t <= offroad || t >= veyron ? paintOf(t, (int)fl(r() * 16)) : WHITE; } // (the rest wear their own livery)
static void painted(double* to, i32 c) { const V3 k = bench::paintOf(c); to[0] = k.x; to[1] = k.y; to[2] = k.z; }

// a street of these cars: the types there are in the order they are first met, each one's shapes after the last's (four levels of detail and up to eight wheels), a shadow under them all last
struct Make { const Mover* m; int nm, carts, first, pool; const Still* p; int np, cap, birds, flocks, city, tier, nTypes, even; i32 types[TYPES]; double far, d1, d2, reach, per, land; const double* lods; const ::Lots* lots; int lotCap; double lotR, lotL[3]; };
static Street* make(Make& K, Rnd run) {
  i32 of[TYPES]; for (int k = 0; k < K.nTypes; k++) of[K.types[k]] = k;
  double* high = anew<double>(K.np + 1); for (int k = 0; k < K.np; k++) high[k] = gridAt(K.p[k].x, K.p[k].z) + 0.03; // (before what follows: the page may be asked for the ground there, and only the memory in hand is kept safe while it is)
  AtHome h; Street* S = (Street*)halloc(sizeof(Street)); memset((void*)S, 0, sizeof *S); S->nMove = K.nm; S->nc = K.nm + K.carts; S->nm = K.nTypes; S->nOut = K.nTypes * 12 + 1; S->nP = K.np; S->capSel = K.cap < K.np ? K.cap : K.np; S->nB = K.birds; S->nF = K.flocks; S->city = K.city; S->run = run;
  S->drawDist = K.far; S->d1 = K.d1; S->d2 = K.d2; S->first = S->tail = -1; S->pDirty = 1; S->boxId = -1; const int c = S->nc + 1; S->C = S->keep<Car>(c); S->M = S->keep<Model>(S->nm); S->P = S->keep<Parked>(S->cP = S->nP + 1); for (i32& g : S->gone_) g = -1; if (K.lots) S->capSel = K.lotCap; S->sel = S->keep<i32>(S->capSel + 1); S->sLod = S->keep<i32>(S->capSel + 1); S->lots = K.lots; S->lotR = K.lotR; S->lotL[0] = K.lotL[0]; S->lotL[1] = K.lotL[1]; S->lotL[2] = K.lotL[2]; for (i32& t : S->of) t = -1; for (int k = 0; k < K.nTypes; k++) S->of[K.types[k]] = k; S->B = S->keep<Bird>(S->nB + 1); S->F = S->keep<Flock>(S->nF + 1);
  S->far = S->keep<i32>(c * 2); S->near_ = S->keep<i32>(c * 2); S->loose = S->keep<i32>(c); S->moves = S->keep<i32>(c * 2); S->close = S->keep<i32>(c * 2); S->lp = S->keep<float>(c * 12); S->lc = S->keep<float>(c * 12); S->out = S->keep<Out>(S->nOut);
  for (int k = 0; k < S->nc; k++) { Car& q = S->C[k]; const bool on = k < K.nm; q.type = of[on ? K.m[k].type : cart]; painted(&q.r, on ? K.m[k].color : WHITE); q.path = q.from = q.home = q.segP = q.hz = -1; q.next = -2; q.stopFor = INF; q.stopAt = -9; }
  for (int k = 0; k < K.np; k++) { const Still& s = K.p[k]; Parked& q = S->P[k]; q = {s.x, high[k], s.z, fsin(s.yaw), fcos(s.yaw), (double)of[s.type], 0, 0, 0, 0, 0}; painted(&q.r, s.color); }
  // (until the models arrive: a car's length and lamps, and nothing to draw)
  for (int k = 0; k < K.nTypes; k++) { S->kinds[k] = K.types[k]; Model& m = S->M[k]; const Kind& t = KIND_[K.types[k]]; m.L = 4.6; m.W = 1.9; m.tall = t.tall; m.only = t.only; const double H[6] = {-0.6, 0.7, -2.3, 0.6, 0.7, -2.3}, T[6] = {-0.6, 0.8, 2.3, 0.6, 0.8, 2.3}; memcpy(&m.h0, H, 48); memcpy(&m.t0, T, 48); }
  if (K.pool) { S->pool0 = K.first; S->nPool = K.pool; S->reach = K.reach; S->even = K.even; S->perM = K.per; S->land = K.land; S->road = S->keep<Road>(MOST_ROADS); S->idle = S->keep<i32>(K.pool + 1); S->gone = S->keep<i32>(S->nc * 2 + 1); for (int k = K.pool - 1; k >= 0; k--) { S->idle[S->nIdle++] = K.first + k; Car& q = S->C[K.first + k]; q.nx1 = q.nx2 = -2; }
    S->die = 2463534242u; S->roadsAt = -1; S->metres = -1; S->lods[0] = S->d1; S->lods[1] = S->lods[3] = S->d2; S->lods[2] = INF; if (K.lods) memcpy(S->lods, K.lods, 32); }
  return S;
}
// round the apron, between the stands' boxes (world.js STANDS)
static void apron(Street* S) {
  static const double HERE[4][2] = {{120, -128}, {120, 128}, {250, 128}, {250, -128}}; const double (*AT)[2] = MAPD.real ? plan::own(MAPD.real).loop : HERE; int n = 0; for (int i = 0; i < 4; i++) for (double t = 0; t < 1; t += 0.02) n++; Lane& L = *(S->lanes.a = S->keep<Lane>(1)); L.n = n; double* q = S->keep<double>(n * 3); L.x = q; L.z = q + n; L.L = q + n * 2; L.last = NONE_H; L.then = -1; n = 0; double s = 0;
  for (int i = 0; i < 4; i++) for (double t = 0; t < 1; t += 0.02, n++) { const double *a = AT[i], *b = AT[(i + 1) % 4]; L.x[n] = a[0] + (b[0] - a[0]) * t; L.z[n] = a[1] + (b[1] - a[1]) * t; if (n) s += hyp2(L.x[n] - L.x[n - 1], L.z[n] - L.z[n - 1]); L.L[n] = s; }
  L.total = s + hyp2(L.x[n - 1] - L.x[0], L.z[n - 1] - L.z[0]); L.speed = 7; L.loop = 1; L.cx = (AT[0][0] + AT[2][0]) / 2; L.cz = (AT[0][1] + AT[2][1]) / 2; L.r = hyp2(AT[2][0] - AT[0][0], AT[1][1] - AT[0][1]) / 2 + 10;
}
}
// d: the place's seed, the fire station's x, z; n: its detail (0 Low .. 2 High; 0 .. 3 Ultra), a city, birds, flocks, whether its squares' lanes are a country's (no city),
// how many places the towns lay out for a parked car (x, z, yaw each), how many towns (x, z, the way their street goes x, z, their size: a few cars along each where nothing is laid out); reach: how far out a city's cars drive (elsewhere: as far as any are drawn)
EX(trPlace_) Street* trPlace_(const double* d, const i32* n, const double* spots, const double* towns, double reach) {
  using namespace cars; areset(); Rnd r{(u32)(i64)d[0]}; const int base = n[0], tier = n[1]; const bool city = n[2], country = n[5]; Odds street = {}, still = {};
  for (int k = 0; k <= tanker; k++) { const double w = KIND_[k].mix + (city ? KIND_[k].city : 0); if (k != tanker) street.add(k, w); if (KIND_[k].park > 0) still.add(k, KIND_[k].park); } for (int k = veyron; k < TYPES; k++) { street.add(k, KIND_[k].mix); still.add(k, KIND_[k].park); } if (city) still.add(taxi, 6); // (no fuel tankers in town streets)
  Vec<Mover> M; Vec<Still> P;
  // parked: in the drives and squares the scenery lays out, or a few along each town's main street (not where the squares have the real ones: that street is made up, and they stood in fields); the airport's car park (x 346 .. 376, z 52 .. 112)
  const auto park = [&](double x, double z, double yaw) { const int type = still(r); P.push({x, z, yaw, type, colour(r, type)}); };
  for (int k = 0; k < n[6]; k++) park(spots[k * 3], spots[k * 3 + 1], spots[k * 3 + 2]);
  // (along a street: none into another, bumper to bumper or at a corner of two towns' streets. A place is looked for a few times, then there is no room)
  const auto free = [&](double x, double z, double yaw) { const double c = fcos(yaw), s = fsin(yaw); for (int q = 0; q < P.n; q++) { const double dx = P[q].x - x, dz = P[q].z - z, l = ab(dx * s + dz * c), w = ab(dx * c - dz * s), t = ab(fsin(P[q].yaw - yaw)); if (l < ROOM_L + (ROOM_W - ROOM_L) / 2 * t && w < ROOM_W + (ROOM_L - ROOM_W) / 2 * t) return false; } return true; };
  if (!n[6] && !country) for (int t = 0; t < n[7]; t++) { const double* T = towns + t * 5; for (int k = 0; k < 26 * T[4]; k++) { double x, z, yaw; int tries = 0; do { const double along = (r() - 0.5) * 480 * T[4], off = (r() < 0.5 ? -1 : 1) * 5.6; yaw = jatan2(-T[2], -T[3]) + (r() < 0.5 ? PI : 0); x = T[0] + T[2] * along - T[3] * off; z = T[1] + T[3] * along + T[2] * off; } while (!free(x, z, yaw) && ++tries < 12); if (tries < 12) park(x, z, yaw); } }
  if (!MAPD.real) for (int a = 0; a < 4; a++) for (int k = 0; k < 16; k++) if (r() < 0.8) park(350 + a * 7, 56 + k * 3.2, PI / 2);
  // the crash tenders on the fire station's forecourt, facing out (airportPlan.js FIRE: its bays face -z); two spare baggage carts by the terminal
  for (int k = -1; k < 2; k += 2) P.push({(MAPD.real ? plan::own(MAPD.real).fire[0] : d[1]) + k * 6.4, MAPD.real ? plan::own(MAPD.real).fire[1] - 12 : d[2] - 15, 0, firetruck, 0xc8282e}); if (!MAPD.real) for (int k = 0; k < 2; k++) P.push({268, 88 + k * 3.3, 0, cart, WHITE});
  // before the race circuit's garages: the exotics, each twice, in two of their colours
  const int show = P.n; if (raceway::here()) for (int k = 0; k < raceway::SHOWN; k++) { const int t = veyron + k % (TYPES - veyron); const V3 p = raceway::at(raceway::showX(k), 0, raceway::SHOW_Z); P.push({p.x, p.z, raceway::SHOW_YAW, t, paintOf(t, k * 3 + (k >= TYPES - veyron))}); } const int shown = P.n;
  // the airport's own, driving round the apron: the fuel tanker, a yellow follow-me car, and a tug pulling three baggage carts along the path behind it
  M.push({tanker, WHITE, 0, 6, 7}); M.push({offroad, 0xf2b705, .5, 6, 6}); M.push({tug, WHITE, .25, 4, 4.5}); const int on = M.n; /* (where: of the way round) */
  Make K = {}; { K.first = M.n; K.pool = country ? ABOUT[base] : POOL[tier]; K.reach = country ? DRAWN_[base] : reach; K.per = country ? THICK[base] : PER_M[tier]; K.land = LAND[tier]; K.lods = country ? 0 : NEW[tier]; K.even = country; Odds mixed = {}; for (int k = 0; k <= tanker; k++) if (k != taxi && k != citybus) mixed.add(k, KIND_[k].mix); for (int k = veyron; k < TYPES; k++) mixed.add(k, KIND_[k].mix); /* (a city's own stay there) */ for (int k = 0; k < K.pool; k++) { const int type = (country ? mixed : street)(r); M.push({type, colour(r, type), 0, 0, 0}); } }
  u32 seen = 0; const auto type = [&](int t) { if (!(seen >> t & 1)) { seen |= 1u << t; K.types[K.nTypes++] = t; } }; for (int k = 0; k < M.n; k++) type(M[k].type); for (int k = 0; k < P.n; k++) type(P[k].type); type(cart);
  if (const ::Lots* L = city ? lotsHere() : 0) { for (int t : LOT_CARS) type(t); K.lots = L; K.lotCap = LOT_CAP[tier]; K.lotR = LOT_R[tier]; for (int k = 0; k < 3; k++) K.lotL[k] = LOT_LODS[tier][k]; }
  K.m = M.p; K.nm = M.n; K.carts = 3; K.p = P.p; K.np = P.n; K.cap = PARKED[base]; K.birds = n[3]; K.flocks = n[4]; K.city = city; K.far = DRAWN_[base]; K.d1 = LODS[tier][0]; K.d2 = LODS[tier][1];
  Street* S = make(K, r); for (int k = show; k < shown; k++) S->P[k].y = raceway::LEVEL + .02; apron(S); if (const trains::Trains* T = trains::here()) { S->rolling = (trains::Rolling*)halloc(sizeof(trains::Rolling)); memset((void*)S->rolling, 0, sizeof(trains::Rolling)); S->rails = S->rolling->T = T; T->mine.on = T->mine.held = false; S->rolling->tier = tier; } if (raceway::here()) { S->raceway = (raceway::Buildings*)halloc(sizeof(raceway::Buildings)); memset((void*)S->raceway, 0, sizeof(raceway::Buildings)); S->raceway->track = raceway::track(); }
  for (int k = 0; k < on; k++) { Car& c = S->C[k]; c.s = M[k].s * S->lanes.a->total; c.v = M[k].v; c.want = M[k].want; S->join(0, k); } Car& t = S->C[on - 1]; t.cart0 = M.n; t.tow = 3; FL.O[0] = on; return S;
}
// a street with only these on it, nobody parked: m, a type and a colour each (tests). n: how many, the first of the new roads', birds, flocks, a city; d: the draw distance, two detail distances, how far out they drive, how many a metre
EX(trTrains) int trTrains(const Street* S) { return S->rolling != 0; } // (are there trains here)
EX(trOf) Street* trOf(const i32* n, const double* d, const i32* m, u32 seed, const double* lods) {
  using namespace cars; areset(); Make K = {}; Mover* M = anew<Mover>(n[0] + 1); u32 seen = 0; const auto type = [&](int t) { if (!(seen >> t & 1)) { seen |= 1u << t; K.types[K.nTypes++] = t; } }; for (int k = 0; k < n[0]; k++) { M[k] = {m[k * 2], m[k * 2 + 1], 0, 0, 0}; type(m[k * 2]); } type(cart);
  K.m = M; K.nm = n[0]; K.first = n[1]; K.pool = n[0] - n[1]; K.birds = n[2]; K.flocks = n[3]; K.city = n[4]; K.far = d[0]; K.d1 = d[1]; K.d2 = d[2]; K.reach = d[3]; K.per = d[4]; K.land = 1; K.lods = lods; return make(K, Rnd{seed});
}
// how many cars, shapes, cars that drive, parked ones there are; the distances the new roads' cars change at, by detail
EX(trCount) int trCount(const Street* S, int q) { return q == 0 ? S->nc : q == 1 ? S->nOut : q == 2 ? S->nMove : S->nP; }
EX(trLevels) const double* trLevels(int tier) { return cars::NEW[tier]; }
// the types there are: the table's names, and which of them a street has, in its shapes' order
EX(trNames) const char* trNames() { return cars::NAMES_; }
EX(trTypes) int trTypes(const Street* S, i32* to) { i32 n = 0; for (int k = 0; k < S->nm; k++) to[n++] = S->kinds[k]; return n; }
EX(trEnd) void trEnd(Street* S) { S->ways(true); for (int k = 0; k < S->nOut; k++) hfree(S->out[k].R); hfree(S->birds.R); for (Bump* b = S->mem; b;) { Bump* n = b->more; hfree(b); b = n; } hfree(S->stands); if (S->rolling) { S->rolling->end(); hfree(S->rolling); } if (S->raceway) { S->raceway->end(); hfree(S->raceway); } hfree(S); }
EX(trMoved) void trMoved(Street* S, int in) { if (in) S->movedIn(); else S->movedOut(); }
// after a frame's driving (decided: whether it was more than rolled on), the camera at x, z (NaN: none): the signals
EX(trAfter) void trAfter(Lights* L, double x, double z, double clock, int decided) { if (x == x && L && decided) L->show(x, z, clock); }
// the car parks of the squares near the camera filled, those left behind emptied
void Street::lotsNear() {
  constexpr double S = 400, OUT_ = 150; const auto off = [&](int a, int c) { return hyp2(hi(0, hi(a * S - camx, camx - (a + 1) * S)), hi(0, hi(c * S - camz, camz - (c + 1) * S))); };
  for (int k = nLotSq; k--;) { const auto& q = lots->s[lotSq[k]]; if (off(q.a, q.c) < lotR + OUT_) continue; const double sq = lotSq[k] + 1; for (int i = nP; i--;) if (P[i].sq == sq) { bool pushed = false; for (int j = 0; j < nShoved; j++) pushed |= shoved[j].i == i; if (!pushed) unpark(i, false); else P[i].sq = 0; } lotSq[k] = lotSq[--nLotSq]; }
  for (int a = (int)fl((camx - lotR) / S); a <= (int)fl((camx + lotR) / S); a++) for (int c = (int)fl((camz - lotR) / S); c <= (int)fl((camz + lotR) / S); c++) { const int q = lots->at(a, c); if (q < 0 || off(a, c) > lotR || nLotSq == 64) continue; bool on = false; for (int k = 0; k < nLotSq; k++) on |= lotSq[k] == q; if (!on) { lotSq[nLotSq++] = q; lotFill(q); } }
}
void Street::lotFill(int q) {
  const auto mix = [](u32 h) { h ^= h >> 16; h *= 0x7feb352du; h ^= h >> 15; h *= 0x846ca68bu; return h ^ h >> 16; }; using namespace cars; double odds = 0; for (int t : LOT_CARS) odds += KIND_[t].park;
  for (u32 k = lots->from[q]; k < lots->from[q + 1]; k++) {
    const ::Lots::Row R = lots->row(q, k); const double full = .5 + .42 * (mix(k * 2 + 1) / 4294967296.0); // (some rows are fuller than others)
    for (int i = 0; i < R.n; i++) {
      const i32 key = (i32)(k * 128 + (u32)i); u32 h = mix((u32)key * 2u + 0x9e3779b9u); if (h / 4294967296.0 > full) continue; const double x = R.x + R.ux * 2.65 * i, z = R.z + R.uz * 2.65 * i; if (plan::within(x, z, 5, 4, MAPD.real)) continue; bool took = false; for (i32 g : gone_) took |= g == key; if (took) continue;
      h = mix(h + 1); double w = h / 4294967296.0 * odds; int t = LOT_CARS[0]; for (int u : LOT_CARS) if ((w -= KIND_[u].park) < 0) { t = u; break; } h = mix(h + 1); const double side = (R.turned ? -1 : 1) * (h >> 8 & 3 ? 1 : -1), in = ((h >> 12 & 255) / 255.0 - .5) * .5; // (one in four is backed in; none stands just so)
      Parked p = {x - R.uz * in, 0, z + R.ux * in, R.uz * side, -R.ux * side, (double)of[t], 0, 0, 0, (double)(q + 1), (double)key}; p.y = gridAt(p.x, p.z) + 0.03; painted(&p.r, paintOf(t, h & 15)); grow(P, cP, nP + 1); P[nP++] = p;
    }
  }
  pDirty = 1;
}
// a square's surface came in (a box): the parked cars on it, onto it
void Street::relevel(double x0, double z0, double x1, double z1) { for (int i = 0; i < nP; i++) { Parked& c = P[i]; if (c.x >= x0 && c.x < x1 && c.z >= z0 && c.z < z1) { c.y = gridAt(c.x, c.z) + 0.03; pDirty = 1; } } }
EX(trLaid) void trLaid(Street* S, double x0, double z0, double x1, double z1) { S->relevel(x0, z0, x1, z1); }
}
