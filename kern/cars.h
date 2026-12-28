// What a place has of cars, put there as a flight starts (src/vehicles.js hands over the place; tools/test/ref/setting/vehicles.js is the JavaScript this was): those that drive the old roads
// (lanes.h), those of the new roads (driving.h: rows to be put on a lane as they are needed), what goes round the apron, and the parked ones, each of a type and a paint by the place's own
// chance. One run of it goes through all of this and on into the driving, so what is drawn, and when, is part of the place: the order below is not to be changed.
#pragma once
#include "lanes.h"
#include "driving.h"
#include "movers.h"
#include "hangar.h"
namespace game {
namespace cars {
enum { sedan, hatch, compact, suv, wagon, minivan, coupe, sport, pickup, offroad, taxi, police, postvan, utility, towtruck, garbage, ambulance, firetruck, citybus, schoolbus, tanker, tug, cart, TYPES };
static const char NAMES_[] = "sedan hatch compact suv wagon minivan coupe sport pickup offroad taxi police postvan utility towtruck garbage ambulance firetruck citybus schoolbus tanker tug cart";
// how many of each to one another on the roads, what a city adds to that, and parked (0: none); m to the roof; the smallest kind of new road one takes (ways.h l_class: 6 a side street)
struct Kind { double mix, city, park, tall, only; }; static const Kind KIND_[TYPES] = {
  {14, 0, 10, 1.6, 15}, {10, 0, 9, 1.6, 15}, {8, 0, 9, 1.6, 15}, {12, 0, 9, 1.9, 15}, {6, 0, 5, 1.6, 15}, {6, 0, 5, 1.9, 15}, {4, 0, 3, 1.6, 15}, {1.5, 0, 0.6, 1.6, 15}, {8, 0, 6, 1.9, 15}, {4, 0, 3, 1.9, 15}, {0.6, 26, 0, 1.6, 15}, {1, 2, 0, 1.6, 15}, {2, 3, 0.8, 2.6, 15},
  {2, 0, 0.6, 2.4, 15}, {0.7, 0, 0, 2.6, 15}, {0.8, 1.5, 0, 3.3, 7}, {0.5, 1, 0, 2.7, 15}, {0.3, 0, 0, 3.2, 6}, {2, 4, 0, 3.2, 4}, {0.8, 0, 0, 3.1, 6}, {1.2, 0, 0, 3.2, 2}, {0, 0, 0, 1.6, 15}, {0, 0, 0, 1.6, 15}};
static const i32 PAINT[16] = {0xc8102e, 0xf2f2ee, 0x1d4e89, 0x202326, 0x8a9099, 0xd0d3d6, 0x2e6b3f, 0x6fb7e9, 0x7a2030, 0xe8a43c, 0x3b3f6b, 0xf2f2ee, 0x202326, 0xb0b4b8, 0x5a3a28, 0xe6dccb}, WHITE = 0xffffff;
// by the picture's detail (Low, Medium, High, Ultra): the new roads' cars, how many a metre of lane, how far out they drive; how far off (m) a car is drawn with less detail (from the full model:
// further out at Ultra, #564), and one of the new roads', three to five times as many, by what can be told from the full model: each level from where its surface is about half a pixel off at 1080
// lines (measured, tools/traffic/far.mjs), then how far there is a contact shadow. Low goes from the second to the last at once: no shape, and so no draw, more than before
static const int POOL[4] = {620, 1700, 4400, 6400}; static const double PER_M[4] = {.010, .016, .0255, .0255}, LODS[4][2] = {{35, 150}, {38, 170}, {70, 320}, {110, 450}}, NEW[4][4] = {{35, 220, 220, 150}, {38, 170, 370, 170}, {55, 180, 420, 320}, {80, 240, 520, 450}};
static const double LAND[4] = {.13, .2, .6, .9}; // (by tier: the land round a city has this much of its traffic: as many near you as when so many drove on the old roads there, DRIVING)
static const int DRIVING[3] = {70, 140, 240}, PARKED[3] = {300, 500, 800}, ABOUT[3] = {62, 106, 166}; static const double DRAWN_[3] = {1200, 1800, 3000}, THICK[3] = {.025, .021, .018}; // (by Low, Medium, High: cars on the old roads, three times as many in a city; parked cars drawn at most, the nearest; m, how far off any is drawn. about: those of a place that is no city, on its squares' own lanes: as many as there used to be within that distance of you, of DRIVING all over the place, measured; thick: and at most so many a metre of lane, where there are few lanes, as thick as they were there)
static const double ROOM_L = 7, ROOM_W = 2.6; // (m a parked car takes along a street and across, the gap to the next one with it)
struct Mover { i32 type, color, lane; double s, v, want; }; struct Still { double x, z, yaw; i32 type, color; };
struct Odds { i32 t[TYPES + 1]; double w[TYPES + 1], sum; int n; void add(int k, double v) { t[n] = k; w[n++] = v; sum += v; } int operator()(Rnd& r) const { double x = r() * sum; for (int i = 0; i < n; i++) if ((x -= w[i]) < 0) return t[i]; return t[0]; } };
static i32 colour(Rnd& r, int t) { return t <= offroad ? PAINT[(int)fl(r() * 16)] : WHITE; } // (the rest wear their own livery)
static void painted(double* to, i32 c) { const V3 k = bench::paintOf(c); to[0] = k.x; to[1] = k.y; to[2] = k.z; }

// a street of these cars: the types there are in the order they are first met, each one's shapes after the last's (four levels of detail and up to eight wheels), a shadow under them all last
struct Make { const Mover* m; int nm, carts, first, pool; const Still* p; int np, cap, birds, flocks, city, tier, nTypes, even; i32 types[TYPES]; double back, far, d1, d2, reach, per, land; const double* lods; };
static Street* make(Make& K, Graph* G, Rnd run) {
  i32 of[TYPES]; for (int k = 0; k < K.nTypes; k++) of[K.types[k]] = k;
  double* high = anew<double>(K.np + 1); for (int k = 0; k < K.np; k++) high[k] = gridAt(K.p[k].x, K.p[k].z) + 0.03; // (before what follows: the page may be asked for the ground there, and only the memory in hand is kept safe while it is)
  AtHome h; Street* S = (Street*)halloc(sizeof(Street)); memset((void*)S, 0, sizeof *S); S->nMove = K.nm; S->nc = K.nm + K.carts; S->nm = K.nTypes; S->nOut = K.nTypes * 12 + 1; S->nP = K.np; S->capSel = K.cap < K.np ? K.cap : K.np; S->nB = K.birds; S->nF = K.flocks; S->city = K.city; S->G = G; S->run = run; S->oldAt = -1e18;
  S->cityR = K.back; S->drawDist = K.far; S->d1 = K.d1; S->d2 = K.d2; S->first = S->tail = -1; S->pDirty = 1; S->boxId = -1; const int c = S->nc + 1; S->C = S->keep<Car>(c); S->M = S->keep<Model>(S->nm); S->P = S->keep<Parked>(S->nP + 1); S->sel = S->keep<i32>(S->capSel + 1); S->sLod = S->keep<i32>(S->capSel + 1); S->B = S->keep<Bird>(S->nB + 1); S->F = S->keep<Flock>(S->nF + 1);
  S->far = S->keep<i32>(c * 2); S->near_ = S->keep<i32>(c * 2); S->loose = S->keep<i32>(c); S->moves = S->keep<i32>(c * 2); S->close = S->keep<i32>(c * 2); S->lp = S->keep<float>(c * 12); S->lc = S->keep<float>(c * 12); S->out = S->keep<Out>(S->nOut);
  S->ccl = c * 3; S->cla = S->keep<Claim>(S->ccl); S->hm = 64; while (S->hm < (u32)c * 6) S->hm *= 2; S->hKey = S->keep<u32>(S->hm); S->hEp = S->keep<u32>(S->hm); S->hAt = S->keep<i32>(S->hm);
  for (int k = 0; k < S->nc; k++) { Car& q = S->C[k]; const bool on = k < K.nm; q.type = of[on ? K.m[k].type : cart]; painted(&q.r, on ? K.m[k].color : WHITE); q.path = q.from = q.home = q.segP = q.hz = -1; q.next = -2; q.stopFor = INF; q.stopAt = -9; }
  for (int k = 0; k < K.np; k++) { const Still& s = K.p[k]; Parked& q = S->P[k]; q = {s.x, high[k], s.z, fsin(s.yaw), fcos(s.yaw), (double)of[s.type], 0, 0, 0}; painted(&q.r, s.color); }
  // (until the models arrive: a car's length and lamps, and nothing to draw)
  for (int k = 0; k < K.nTypes; k++) { S->kinds[k] = K.types[k]; Model& m = S->M[k]; const Kind& t = KIND_[K.types[k]]; m.L = 4.6; m.W = 1.9; m.tall = t.tall; m.only = t.only; const double H[6] = {-0.6, 0.7, -2.3, 0.6, 0.7, -2.3}, T[6] = {-0.6, 0.8, 2.3, 0.6, 0.8, 2.3}; memcpy(&m.h0, H, 48); memcpy(&m.t0, T, 48); }
  if (K.pool) { S->pool0 = K.first; S->nPool = K.pool; S->reach = K.reach; S->even = K.even; S->perM = K.per; S->land = K.land; S->road = S->keep<Road>(MOST_ROADS); S->idle = S->keep<i32>(K.pool + 1); S->gone = S->keep<i32>(S->nc * 2 + 1); for (int k = K.pool - 1; k >= 0; k--) { S->idle[S->nIdle++] = K.first + k; Car& q = S->C[K.first + k]; q.nx1 = q.nx2 = -2; }
    S->die = 2463534242u; S->roadsAt = -1; S->metres = -1; S->lods[0] = S->d1; S->lods[1] = S->lods[3] = S->d2; S->lods[2] = INF; if (K.lods) memcpy(S->lods, K.lods, 32); }
  return S;
}
// round the apron, between the stands' boxes (world.js STANDS)
static int apron(Street* S) {
  static const double AT[4][2] = {{120, -128}, {120, 128}, {250, 128}, {250, -128}}; int n = 0; for (int i = 0; i < 4; i++) for (double t = 0; t < 1; t += 0.02) n++; const int li = S->row(n); Lane& L = *S->lanes[li]; n = 0; double s = 0;
  for (int i = 0; i < 4; i++) for (double t = 0; t < 1; t += 0.02, n++) { const double *a = AT[i], *b = AT[(i + 1) % 4]; L.x[n] = a[0] + (b[0] - a[0]) * t; L.z[n] = a[1] + (b[1] - a[1]) * t; if (n) s += hyp2(L.x[n] - L.x[n - 1], L.z[n] - L.z[n - 1]); L.L[n] = s; }
  L.total = s + hyp2(L.x[n - 1] - L.x[0], L.z[n - 1] - L.z[0]); L.speed = 7; L.loop = L.apron = 1; S->circled(L); return li;
}
}
// d: the place's seed, the fire station's x, z; n: its detail (0 Low .. 2 High; 0 .. 3 Ultra), a city, birds, flocks, whether it has a baked layout, whether it has lanes of its squares' own (2: and is no city),
// how many places the towns lay out for a parked car (x, z, yaw each), how many towns (x, z, the way their street goes x, z, their size: a few cars along each where nothing is laid out); reach: how far out a city's cars drive on those (elsewhere: as far as any are drawn)
EX(trPlace_) Street* trPlace_(Graph* G, const double* d, const i32* n, const double* spots, const double* towns, double reach) {
  using namespace cars; areset(); Rnd r{(u32)(i64)d[0]}; const int base = n[0], tier = n[1]; const bool city = n[2], fresh = n[6], country = n[6] == 2; Odds all = {}, street = {}, still = {};
  for (int k = 0; k <= tanker; k++) { const double w = KIND_[k].mix + (city ? KIND_[k].city : 0); all.add(k, w); if (k != tanker) street.add(k, w); if (KIND_[k].park > 0) still.add(k, KIND_[k].park); } if (city) still.add(taxi, 6); // (no fuel tankers in town streets)
  // traffic on the lanes, not on top of each other (the lanes are the street's: it is made first, with nobody in it, to hold them)
  Vec<Mover> M; Vec<Still> P; Street hold; memset((void*)&hold, 0, sizeof hold); hold.G = G; hold.laid = n[5]; hold.first = hold.tail = -1; const int want = DRIVING[base] * (city ? 3 : 1);
  if (G->n && G->total > 0) for (int k = 0; k < want; k++) {
    hold.run = r; int li, t = 0; double s0; bool on; do { li = hold.pickLane(); s0 = hold.run() * hold.lanes[li]->total; on = false; for (int q = 0; q < M.n && !on; q++) on = M[q].lane == li && ab(M[q].s - s0) < 12; } while (t++ < 8 && on); r = hold.run;
    const Lane& L = *hold.lanes[li]; const int type = (G->roadOf(L.tip->g).kind == ON_STREET ? street : all)(r); const double like = L.speed * (0.8 + r() * 0.35); M.push({type, colour(r, type), li, s0, L.speed * 0.8, like}); }
  // parked: in the drives and squares the scenery lays out, or a few along each town's main street; the airport's car park (x 346 .. 376, z 52 .. 112)
  const auto park = [&](double x, double z, double yaw) { const int type = still(r); P.push({x, z, yaw, type, colour(r, type)}); };
  for (int k = 0; k < n[7]; k++) park(spots[k * 3], spots[k * 3 + 1], spots[k * 3 + 2]);
  // (along a street: none into another, bumper to bumper or at a corner of two towns' streets. A place is looked for a few times, then there is no room)
  const auto free = [&](double x, double z, double yaw) { const double c = fcos(yaw), s = fsin(yaw); for (int q = 0; q < P.n; q++) { const double dx = P[q].x - x, dz = P[q].z - z, l = ab(dx * s + dz * c), w = ab(dx * c - dz * s), t = ab(fsin(P[q].yaw - yaw)); if (l < ROOM_L + (ROOM_W - ROOM_L) / 2 * t && w < ROOM_W + (ROOM_L - ROOM_W) / 2 * t) return false; } return true; };
  if (!n[7]) for (int t = 0; t < n[8]; t++) { const double* T = towns + t * 5; for (int k = 0; k < 26 * T[4]; k++) { double x, z, yaw; int tries = 0; do { const double along = (r() - 0.5) * 480 * T[4], off = (r() < 0.5 ? -1 : 1) * 5.6; yaw = jatan2(-T[2], -T[3]) + (r() < 0.5 ? PI : 0); x = T[0] + T[2] * along - T[3] * off; z = T[1] + T[3] * along + T[2] * off; } while (!free(x, z, yaw) && ++tries < 12); if (tries < 12) park(x, z, yaw); } }
  for (int a = 0; a < 4; a++) for (int k = 0; k < 16; k++) if (r() < 0.8) park(350 + a * 7, 56 + k * 3.2, PI / 2);
  // the crash tenders on the fire station's forecourt, facing out (airportPlan.js FIRE: its bays face -z); two spare baggage carts by the terminal
  for (int k = -1; k < 2; k += 2) P.push({d[1] + k * 6.4, d[2] - 15, 0, firetruck, 0xc8282e}); for (int k = 0; k < 2; k++) P.push({268, 88 + k * 3.3, 0, cart, WHITE});
  // the airport's own, driving round the apron: the fuel tanker, a yellow follow-me car, and a tug pulling three baggage carts along the path behind it
  const int loop = apron(&hold); const double round = hold.lanes[loop]->total; M.push({tanker, WHITE, loop, 0, 6, 7}); M.push({offroad, 0xf2b705, loop, round * 0.5, 6, 6}); M.push({tug, WHITE, loop, round * 0.25, 4, 4.5}); const int on = M.n;
  Make K = {}; if (fresh) { K.first = M.n; K.pool = country ? ABOUT[base] : POOL[tier]; K.reach = country ? DRAWN_[base] : reach; K.per = country ? THICK[base] : PER_M[tier]; K.land = LAND[tier]; K.lods = country ? 0 : NEW[tier]; K.even = country; Odds mixed = {}; for (int k = 0; k <= tanker; k++) if (k != taxi && k != citybus) mixed.add(k, KIND_[k].mix); /* (a city's own stay there) */ for (int k = 0; k < K.pool; k++) { const int type = (country ? mixed : street)(r); M.push({type, colour(r, type), -1, 0, 0, 0}); } }
  u32 seen = 0; const auto type = [&](int t) { if (!(seen >> t & 1)) { seen |= 1u << t; K.types[K.nTypes++] = t; } }; for (int k = 0; k < M.n; k++) type(M[k].type); for (int k = 0; k < P.n; k++) type(P[k].type); type(cart);
  K.m = M.p; K.nm = M.n; K.carts = 3; K.p = P.p; K.np = P.n; K.cap = PARKED[base]; K.birds = n[3]; K.flocks = n[4]; K.city = city; K.far = DRAWN_[base]; K.back = city ? lo(600, K.far) : K.far; K.d1 = LODS[tier][0]; K.d2 = LODS[tier][1]; // (back: cars far off come back this far from you; a city's streets are dense)
  Street* S = make(K, G, r); { Bump** e = &S->mem; while (*e) e = &(*e)->more; *e = hold.mem; } S->lanes.a = hold.lanes.a; S->nl = hold.nl; S->cl = hold.cl; S->laid = n[5]; S->wants = !fresh && n[5] ? 1 : 0; if (!n[5]) S->wants = 2;
  for (int k = 0; k < on; k++) { Car& c = S->C[k]; c.s = M[k].s; c.v = M[k].v; c.want = M[k].want; S->join(M[k].lane, k); } Car& t = S->C[on - 1]; t.cart0 = M.n; t.tow = 3; FL.O[0] = on; return S;
}
// a street with only these on it, nobody parked and no old roads: m, a type and a colour each (tests). n: how many, the first of the new roads', birds, flocks, a city; d: how far the traffic comes back at, the draw distance, two detail distances, how far out they drive, how many a metre
EX(trOf) Street* trOf(const i32* n, const double* d, const i32* m, u32 seed, const double* lods) {
  using namespace cars; areset(); Make K = {}; Mover* M = anew<Mover>(n[0] + 1); u32 seen = 0; const auto type = [&](int t) { if (!(seen >> t & 1)) { seen |= 1u << t; K.types[K.nTypes++] = t; } }; for (int k = 0; k < n[0]; k++) { M[k] = {m[k * 2], m[k * 2 + 1], -1, 0, 0, 0}; type(m[k * 2]); } type(cart);
  K.m = M; K.nm = n[0]; K.first = n[1]; K.pool = n[0] - n[1]; K.birds = n[2]; K.flocks = n[3]; K.city = n[4]; K.back = d[0]; K.far = d[1]; K.d1 = d[2]; K.d2 = d[3]; K.reach = d[4]; K.per = d[5]; K.land = 1; K.lods = lods; return make(K, 0, Rnd{seed});
}
// a street with nobody on it, for its old roads (tests)
EX(trOn) Street* trOn(Graph* G, u32 seed) { cars::Make K = {}; K.types[K.nTypes++] = cars::cart; K.far = 1e9; return cars::make(K, G, Rnd{seed}); }
// how many cars, shapes, cars that drive, parked ones there are; the distances the new roads' cars change at, by detail
EX(trCount) int trCount(const Street* S, int q) { return q == 0 ? S->nc : q == 1 ? S->nOut : q == 2 ? S->nMove : S->nP; }
EX(trLevels) const double* trLevels(int tier) { return cars::NEW[tier]; }
// the types there are: the table's names, and which of them a street has, in its shapes' order
EX(trNames) const char* trNames() { return cars::NAMES_; }
EX(trTypes) int trTypes(const Street* S, i32* to) { i32 n = 0; for (int k = 0; k < S->nm; k++) to[n++] = S->kinds[k]; return n; }
EX(trEnd) void trEnd(Street* S) { S->ways(true); for (int k = 0; k < S->nOut; k++) hfree(S->out[k].R); hfree(S->birds.R); if (S->G) S->G->free(); for (Bump* b = S->mem; b;) { Bump* n = b->more; hfree(b); b = n; } hfree(S); }
EX(trMoved) void trMoved(Street* S, int in) { if (in) S->movedIn(); else S->movedOut(); }
// after a frame's driving (decided: whether it was more than rolled on), the camera at x, z (NaN: none): the signals, and whether the old lanes' baked heights are to be fetched now (once)
EX(trAfter) int trAfter(Street* S, Lights* L, double x, double z, double t, double clock, int decided) { const bool cam = x == x; if (cam) S->older(x, z); if (cam && L && decided) L->show(x, z, t, clock); if (S->wants != 1) return 0; S->wants = 2; return 1; }
EX(trBaked) int trBaked(Street* S, u8* b, u32 size, const char* net, const char* lay) { const int r = S->G->bake(b, size, net, lay); if (r == 1) S->rebaked(); return r; }
EX(trLaid) void trLaid(Street* S, Lights* L, double x0, double z0, double x1, double z1) { S->relevel(x0, z0, x1, z1); if (L) L->again(x0 - 40, z0 - 40, x1 + 40, z1 + 40); }
// the old roads' lanes, for tests: one at random; the graph's lane i; the one after; all that is known of one (LaneIs)
EX(trPick) int trPick(Street* S) { return S->pickLane(); }
EX(trLaneOf) int trLaneOf(Street* S, int i) { return S->laneOf(i); }
EX(trNext) int trNext(Street* S, int li) { return S->nextLane(li); }
EX(trNearest) int trNearest(Street* S, double x, double z, double r0, double r1) { const double a = S->camx, b = S->camz; S->camx = x; S->camz = z; const int i = S->nearLane(r0, r1); S->camx = a; S->camz = b; return i; }
EX(trWay) const double* trWay(Street* S, int a, int b) { const Move* m = S->move(a, b); FL.O[0] = m->T; FL.O[1] = m->n; return m->p; }
EX(trLaneIs) const double* trLaneIs(Street* S, int li) { const Lane& L = *S->lanes[li]; double* o = azero<double>(20); const double v[] = {(double)L.n, L.total, L.speed, L.cx, L.cz, L.r, (double)L.from, (double)L.to, (double)L.then, (double)(L.loop | L.transient << 1 | L.apron << 2 | L.jEnd << 4 | L.jStart << 5), (double)L.group, L.off, L.tip ? (double)L.tip->g : -1, (double)(uptr)L.x, (double)(uptr)L.fix, L.tip ? (double)(uptr)L.tip->vi : 0}; memcpy(o, v, sizeof v); return o; }
}
