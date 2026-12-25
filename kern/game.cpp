// The page's game (src/worldK.js puts the world in): what everything stands on and runs into, in one memory with the ground it reads.
#define IN_GAME
#define SHARED_HEAP
#define LENT_MEMORY
#include "ground.cpp"
#include "world.h"
#include "closeup.h"
#include "woods.h"
#include "flight.h"
#include "traffic.h"
#include "movers.h"
#include "craft.h"
#include "people.h"
#include "stream.h"
#include "streets.h"
#include "farland.h"
#include "horizon.h"
#include "trees.h"
#include "canopy.h"
#include "throng.h"
#include "town.h"
#include "cityDraw.h"
#include "solids.h"
#include "village.h"
#include "homes.h"
#include "signs.h"
#include "wreck.h"
#include "air.h"
#include "airfield.h"
#include "bench.h"
#include "made.h"
#include "parks.h"
#include "play.h"
#include "cameras.h"
// what bakes a vehicle's paint and thins its corners, for those drawn here (things.h): the works' own code, nothing of it for the page to call
#pragma push_macro("EX")
#undef EX
#define EX(name) static
namespace painting {
#include "vehicle.cpp"
}
namespace thinning {
#include "simplify.cpp"
}
#pragma pop_macro("EX")
#include "build/coats.h"
#include "things.h"
#include "roadTiles.h"
#include "waters.h"
#include "tracks.h"
#include "flash.h"
#include "effects.h"
#include "hud.h"
#include "screen.h"
#include "softShadow.h"
#include "shed.h"
#include "tunnel.h"
#include "nightlamps.h"
#include "heard.h"
#include "missions.h"
#include "cockpit.h"
#include "screens.h"
namespace game {
EX(answer) double* answer() { return O; }
static void say(const At& a) { O[0] = a.h; O[1] = a.n.x; O[2] = a.n.y; O[3] = a.n.z; O[4] = a.type; O[5] = a.built; O[6] = a.d; }
static void say(const Hit& h) { O[0] = h.t; O[1] = h.n.x; O[2] = h.n.y; O[3] = h.n.z; O[4] = h.type; }
// d: water, runway height, snowline, runways' length and width, their x's; the cover's x0, z0, size. n: runways, desert, cover's points a side
EX(worldSet) void worldSet(const double* d, const i32* n, const u8* cover) {
  W.water = d[0]; W.rwyH = d[1]; W.snow = d[2]; W.rwyLen = d[3]; W.rwyW = d[4]; W.nRwy = n[0]; for (int k = 0; k < n[0]; k++) W.rwy[k] = d[5 + k]; const double* c = d + 5 + n[0]; W.cx = c[0]; W.cz = c[1]; W.csize = c[2]; W.desert = n[1]; W.cn = n[2]; W.cover = cover;
}
EX(riversSet) void riversSet(const double* seg, const i32* K, const i32* L, int n) { W.rseg = seg; W.river.make(100, K, L, n); }
EX(plazasSet) void plazasSet(const double* box, const double* ring, const i32* start, const i32* sand, const i32* K, const i32* L, int n) { W.pbox = box; W.pring = ring; W.pstart = start; W.psand = sand; W.plaza.make(64, K, L, n); }
EX(padSet) void padSet(const double* d, int on) { Pad& P = W.pad; P.on = on; if (on) memcpy(&P.x, d, 17 * 8); }
EX(shapeAdd) void shapeAdd(const double* R, int n, double cell) { if (W.nsh < 512) W.sh[W.nsh++] = shapeOf(R, n, cell); }
// the decks and tubes of the road cells, once the roads are in (roadsSet)
EX(decksSet) void decksSet() {
  Roads* R = G.rs; if (!R) return; int nc = R->nC * R->nC; W.dstart = (i32*)halloc((nc + 1) * 4); int n = 0;
  for (int pass = 0; pass < 2; pass++) { n = 0; for (int c = 0; c < nc; c++) { W.dstart[c] = n; for (int k = R->start[c]; k < R->start[c + 1]; k++) if ((int)R->seg[R->ids[k] * 9 + 7] & 1) { if (pass) W.dids[n] = R->ids[k]; n++; } } W.dstart[nc] = n; if (!pass) W.dids = (i32*)halloc(n * 4 + 4); }
}
EX(at) void at(double x, double z, double y) { say(groundAt(x, z, y)); }
EX(top) double top(double x, double z) { return maxGround(x, z); }
EX(ray) int ray(double ox, double oy, double oz, double dx, double dy, double dz, double L) { Hit h; if (!surfRay({ox, oy, oz}, {dx, dy, dz}, L, h)) return 0; say(h); return 1; }
EX(point) int point(double x, double y, double z) { Hit h; if (!surfPoint({x, y, z}, h)) return 0; say(h); return 1; }
EX(under) void under(double x, double y, double z, double dx, double dy, double dz, double reach) { say(groundUnder({x, y, z}, {dx, dy, dz}, reach)); }

// ---- vehicles (flight.h). names: their tables' fields; a vehicle: its block d and n[] (vehicleAt)
EX(names) const char* names() { return NAMES; }
// the world a vehicle is in: d: the wind's base and gust, then thermals; ground, wind: 1 the page answers; shapes: its structures count
EX(envSet) void envSet(double* d, int nTh, int ground, int wind, int shapes) { for (int k = 0; k < 3; k++) { EN.base[k] = d[k]; EN.gust[k] = d[3 + k]; } EN.th = d + 6; EN.nTh = nTh; EN.ground = ground; EN.wind = wind; EN.shapes = shapes; }
// what happened in the last call: nEv events (40 numbers each), and the parts of each piece that came off
EX(events) Ev* events() { return EV; }
EX(offs) i32* offs() { return OFF; }
EX(bits) V3* bits() { return BITS; }
// a design's block (made.h): its six counts, how long it is, then the block, then which part of the design each of its is. mode: 0 Arcade, 1 Pilot, 2 Simulator
// what each part is, given once (after benchFacts); points: all their hulls' points
EX(madeGists) int madeGists(const double* g, int n, const double* p, int np) { double* a = (double*)halloc(n * sizeof(made::Gist)), *b = (double*)halloc(np * 24 + 8); memcpy(a, g, n * sizeof(made::Gist)); memcpy(b, p, np * 24); made::GISTS = (const made::Gist*)a; made::POINTS = (const V3*)b; return sizeof(made::Gist) / 8; }
EX(made) made::Made* madeOf(const bench::Part* p, int n, int mode) { return made::made(p, n, mode); }
EX(real) void real(double* d, const i32* n, int mode) { made::real(vehicleAt(d, n).h, mode); }
EX(spawn) void spawn(double* d, const i32* n, double x, double z, double heading, double pitch, int air, double y, double speed) { Vehicle A = vehicleAt(d, n); made::spawn(A, x, z, heading, pitch, air, y, speed); }
EX(rest) void rest(double* d, const i32* n) { Vehicle A = vehicleAt(d, n); made::rest(A); }
EX(mend) int mend(double* d, const i32* n) { Vehicle A = vehicleAt(d, n); return made::mend(A); }
EX(mimic) void mimic(double* d, const i32* n, double dt, int rocket, double spawn) { Vehicle A = fresh(d, n); Flight F(A); F.mimic(dt, rocket); F.age(dt, spawn); }
// the box of each part (none: infinite), six numbers; tyres: its wheels too
EX(partBoxes) V3* partBoxes(double* d, const i32* n, int tyres) { /* (no areset: a body falling on it may be asking, its own numbers in there) */ Vehicle A = vehicleAt(d, n); V3* o = anew<V3>(A.np * 2 + 1); for (int k = 0; k < A.np; k++) made::boxOf(A, k, tyres, o[k * 2], o[k * 2 + 1]); return o; }
// a frame flown, and aged by it
EX(step) int step(double* d, const i32* n, double dt, Wall* B, int nWall, double spawn) { Vehicle A = fresh(d, n); A.B = B; A.nWall = nWall; Flight F(A); F.step(dt); A.h.sTime += dt; if (!A.h.dead) F.age(dt, spawn); return nEv; }
EX(substep) int substep(double* d, const i32* n, double dt) { Vehicle A = fresh(d, n); A.h.cePitch = A.h.pitch; A.h.ceRoll = A.h.roll; A.h.ceYaw = A.h.yaw; Flight(A).substep(dt); return nEv; }
EX(damage) int damage(double* d, const i32* n, int part, double amount) { Vehicle A = fresh(d, n); Flight(A).damage(part, amount); return nEv; }
EX(breakPart) int breakPart(double* d, const i32* n, int part, int why) { Vehicle A = fresh(d, n); Flight(A).breakPart(part, why); return nEv; }
EX(steerAngle) double steerAngle(double* d, const i32* n, int wheel) { Vehicle A = vehicleAt(d, n); return Flight(A).steerAngle(wheel); }
// the air at a height: its density, or the speed of sound
// World.windAt for the page: d and nTh as envSet's. Whether the ground hides the sun (d) from a point: out to 11 km, nowhere past the core (half: its half side)
EX(windOf) void windOf(double x, double y, double z, double* d, int nTh) { const Env was = EN; EN = {}; for (int k = 0; k < 3; k++) { EN.base[k] = d[k]; EN.gust[k] = d[3 + k]; } EN.th = d + 6; EN.nTh = nTh; const V3 w = windAt({x, y, z}); EN = was; O[0] = w.x; O[1] = w.y; O[2] = w.z; }
EX(sunOver) int sunOver(double x, double y, double z, double dx, double dy, double dz, double half) { for (int i = 1; i <= 36; i++) { const double t = i * i * 9, X = x + dx * t, Z = z + dz * t; if (ab(X) < half && ab(Z) < half && gridAt(X, Z) > y + dy * t) return 0; } return 1; }
EX(airAt) double airAt(double h, int sound) { return sound ? speedOfSound(h) : airDensity(h); }
EX(piece) int piece(Piece* P, const V3* H, int n, double dt, double* hits, int room) { return pieceStep(*P, H, n, dt, hits, room); }

// ---- the street traffic and the birds (traffic.h). tnames: a car's and a model's fields
EX(tnames) const char* tnames() { return TNAMES; }
EX(wb) Wb* wb() { return WB; }
// n: cars, those that drive (the rest are towed), models, shapes (the last the contact shadow), parked cars, most of them drawn, birds, flocks, a city, a road graph;
// d: how far the traffic comes back at, the draw distance, the two detail distances
EX(trNew) Street* trNew(const i32* n, const double* d) {
  Street* S = (Street*)halloc(sizeof(Street)); memset(S, 0, sizeof *S); S->nc = n[0]; S->nMove = n[1]; S->nm = n[2]; S->nOut = n[3]; S->nP = n[4]; S->capSel = n[5] < n[4] ? n[5] : n[4]; S->nB = n[6]; S->nF = n[7]; S->city = n[8]; S->graph = n[9]; S->cityR = d[0]; S->drawDist = d[1]; S->d1 = d[2]; S->d2 = d[3];
  S->first = S->tail = -1; S->pDirty = 1; S->boxId = -1; const int c = S->nc + 1; S->C = S->keep<Car>(c); S->M = S->keep<Model>(S->nm); S->P = S->keep<Parked>(S->nP + 1); S->sel = S->keep<i32>(S->capSel + 1); S->sLod = S->keep<i32>(S->capSel + 1); S->B = S->keep<Bird>(S->nB + 1); S->F = S->keep<Flock>(S->nF + 1);
  S->far = S->keep<i32>(c * 2); S->near_ = S->keep<i32>(c * 2); S->loose = S->keep<i32>(c); S->moves = S->keep<i32>(c * 2); S->close = S->keep<i32>(c * 2); S->lp = S->keep<float>(c * 12); S->lc = S->keep<float>(c * 12); S->out = S->keep<Out>(S->nOut);
  S->ccl = c * 3; S->cla = S->keep<Claim>(S->ccl); S->hm = 64; while (S->hm < (u32)c * 6) S->hm *= 2; S->hKey = S->keep<u32>(S->hm); S->hEp = S->keep<u32>(S->hm); S->hAt = S->keep<i32>(S->hm); return S;
}
EX(trEnd) void trEnd(Street* S) { for (int k = 0; k < S->nOut; k++) hfree(S->out[k].R); hfree(S->birds.R); for (Bump* b = S->mem; b;) { Bump* n = b->more; hfree(b); b = n; } hfree(S); }
// where its tables are: cars, models, parked, birds, flocks, records (Out: a shape each; 13: the birds'), lamps' places and colours
EX(trAt) uptr trAt(Street* S, int q) { switch (q) { case 0: return (uptr)S->C; case 1: return (uptr)S->M; case 2: return (uptr)S->P; case 3: return (uptr)S->B; case 4: return (uptr)S->F; case 5: return (uptr)S->out; case 13: return (uptr)&S->birds; case 6: return (uptr)S->lp; case 7: return (uptr)S->lc; case 8: return S->nLamp; case 9: return S->nLoose; case 10: return S->frame; case 11: return S->nFar + S->nNr; case 12: return S->nSel; } return 0; }
EX(trShape) void trShape(Street* S, int k, double r) { S->out[k].r = r; }
// a lane: p its points' x, y, z, the length to each and whether its height is final, 5 each; d: total, speed, circle x, z, r, the light's offset; n: points,
// flags (1 loop, 2 a turn, 4 the apron's, 8 a railway, 16, 32 a junction at its end, its start), the light's group (-1 none), nodes from, to, the lane after a turn
EX(trLane) int trLane(Street* S, const double* p, const double* d, const i32* n) {
  S->grow(S->lanes, S->cl, S->nl + 1); Lane& L = *(S->lanes[S->nl] = S->keep<Lane>(1)); const int m = L.n = n[0], f = n[1]; double* q = S->keep<double>(m * 4); L.x = q; L.y = q + m; L.z = q + m * 2; L.L = q + m * 3; L.fix = S->keep<u8>(m); for (int i = 0; i < m; i++) { L.x[i] = p[i * 5]; L.y[i] = p[i * 5 + 1]; L.z[i] = p[i * 5 + 2]; L.L[i] = p[i * 5 + 3]; L.fix[i] = p[i * 5 + 4] != 0; }
  L.total = d[0]; L.speed = d[1]; L.cx = d[2]; L.cz = d[3]; L.r = d[4]; L.off = d[5]; L.last = NONE_H; L.loop = f & 1; L.transient = f >> 1 & 1; L.apron = f >> 2 & 1; L.rail = f >> 3 & 1; L.jEnd = f >> 4 & 1; L.jStart = f >> 5 & 1; L.group = n[2]; L.from = n[3]; L.to = n[4]; L.then = n[5]; L.lastOut = -1; return S->nl++;
}
// its points again (n: more than it had, once the baked lanes are in)
EX(trLaneY) void trLaneY(Street* S, int i, const double* p, int n, double total) { Lane& L = *S->lanes[i]; if (n > L.n) { double* q = S->keep<double>(n * 4); L.x = q; L.y = q + n; L.z = q + n * 2; L.L = q + n * 3; L.fix = S->keep<u8>(n); } L.n = n; L.total = total; for (int k = 0; k < n; k++) { L.x[k] = p[k * 5]; L.y[k] = p[k * 5 + 1]; L.z[k] = p[k * 5 + 2]; L.L[k] = p[k * 5 + 3]; L.fix[k] = p[k * 5 + 4] != 0; } }
// the cars where their rows say (all of it put into another module: the World's was made again)
EX(trAdopt) void trAdopt(Street* S, double T) { S->T = T; for (int k = 0; k < S->nMove; k++) { Car& c = S->C[k]; c.segP = -1; if (c.loose) S->loose[S->nLoose++] = k; else if (c.path >= 0) S->join((int)c.path, k); } }
EX(trMove) void trMove(Street* S, int a, int b, int t, const double* p, int n) { Move* m = S->keep<Move>(1); m->A = a; m->B = b; m->T = t; m->n = n; memcpy(m->p, p, n * 8); m->more = S->lanes[a]->moves; S->lanes[a]->moves = m; if (t >= 0) S->lanes[t]->mv = m; }
EX(trJoin) void trJoin(Street* S, int lane, int car) { S->join(lane, car); }
EX(trPlace) int trPlace(Street* S, int car, int lane, double s) { return S->place(car, lane, s); }
EX(trPoint) void trPoint(Street* S, int lane, double s, int rough, int surf) { V3 p, d; const i32 was = S->surf; S->surf = surf; S->point(lane, s, p, d, 0, rough); S->surf = was; put(O, p); put(O + 3, d); }
EX(trCars) int trCars(Street* S, int lane, i32* to) { Lane& L = *S->lanes[lane]; for (int k = 0; k < L.nq; k++) to[k] = L.q[k]; return L.nq; }
EX(trNear) int trNear(Street* S, i32* to) { int n = 0; for (int k = 0; k < S->nNear; k++) { Lane& L = *S->lanes[S->nearL[k]]; for (int j = 0; j < L.nq; j++) to[n++] = L.q[j]; } return n; }
EX(trParked) void trParked(Street* S) { S->pDirty = 1; }
// f: 1 there is a camera (x, y, z), 2 the layout's surface is in, 4 night
EX(trStep) int trStep(Street* S, double dt, int f, double x, double y, double z) { S->cam = f & 1; S->surf = f >> 1 & 1; S->night = f >> 2 & 1; S->camx = x; S->camy = y; S->camz = z; return S->update(dt); }
EX(trBirds) void trBirds(Street* S, double dt, int cam, double x, double y, double z) { S->cam = cam; S->camx = x; S->camy = y; S->camz = z; S->fly(dt); }
EX(trDraw) void trDraw(Street* S, const double* planes) { S->draw(planes); }
EX(trLoosen) void trLoosen(Street* S, int car) { S->loosen(car); }
EX(trMeet) void trMeet(Street* S, double* d, const i32* n, double id, double* w) { if (d) { Vehicle A = vehicleAt(d, n); S->contacts(&A, id, w); } else S->contacts(0, 0, w); }
// birds within r of a point: struck (their places left in to)
EX(trStrike) int trStrike(Street* S, double x, double y, double z, double r, double* to) { return S->strike({x, y, z}, r, to); }

// ---- people (people.h). A crowd: L its looks (Looks), hot spots x, z, r, v each (n[0]) then the footways' (n[1]), clothes' colours (n[2..5]); n[6], n[7]: the
// kinds of ground walked on, a pavement's and a footway's (bits)
EX(crNew) Crowd* crNew(const double* L, const i32* n) {
  Crowd* C = (Crowd*)halloc(sizeof(Crowd)); memset(C, 0, sizeof *C); memcpy(&C->L, L, sizeof(Looks)); L += sizeof(Looks) / 8; int m = (n[0] + n[1]) * 4; for (int k = 0; k < 4; k++) m += (C->nCloth[k] = n[2 + k]); double* q = (double*)halloc(m * 8); memcpy(q, L, m * 8);
  C->hot = (Spot*)q; C->nHot = n[0]; C->ped = C->hot + n[0]; C->nPed = n[1]; q += (n[0] + n[1]) * 4; for (int k = 0; k < 4; k++) { C->cloth[k] = q; q += n[2 + k]; } C->walkable = n[6]; C->footway = n[7];
  C->g.plot = -1; C->dirty = 1; return C;
}
EX(crAdd) int crAdd(Crowd* C, double x0, double z0, double size) { return C->add(x0, z0, size); }
EX(crDrop) void crDrop(Crowd* C, int k) { C->drop(k); }
EX(crWanted) int crWanted(Crowd* C, double x, double y, double z) { return C->wanted({x, y, z}); }
// a chunk's streets to work its people out from: in d (its own block, freed when done), n[0] runs of 5 (half width, pavement, R_* bits, first point, points), n[1] points x, z, their heights,
// n[2] junctions x, z, r, n[3] plazas' n[4] points x, z, and where each starts (n[3] + 1)
EX(crFeed) void crFeed(Crowd* C, int plot, u32 seed, double* d, const i32* n) {
  auto& g = C->g; g.mem = d; g.nRun = n[0]; g.nJ = n[2]; g.nA = n[3]; g.run = (Run*)d; for (int k = 0; k < n[0]; k++) { double v[5]; memcpy(v, d + k * 5, 40); g.run[k] = {v[0], v[1], (i32)v[2], (i32)v[3], (i32)v[4]}; } g.pt = d + n[0] * 5; g.h = g.pt + n[1] * 2; g.J = g.h + n[1]; g.ring = g.J + n[2] * 3;
  double* at = g.ring + n[4] * 2; g.ringAt = (i32*)at; for (int k = 0; k <= n[3]; k++) { const i32 v = (i32)at[k]; g.ringAt[k] = v; } C->begin(plot, seed);
}
EX(crWork) int crWork(Crowd* C) { return C->g.plot < 0 || C->work(); } // (1: done)
EX(crGather) void crGather(Crowd* C, double x, double y, double z) { C->gather({x, y, z}); }
EX(crTiles) Tile* crTiles(Crowd* C) { return C->T; } // (two a chunk, near and far, 9 numbers each: where, how many, which version, box)
EX(crFurn) Tile* crFurn(Crowd* C) { return C->furn; }
EX(crState) int crState(Crowd* C, int q) { switch (q) { case 0: return C->nB; case 1: return C->near; case 2: return C->far; case 3: return C->people; case 4: return C->things; case 5: return C->g.plot; } return C->dirty; }
// the people near a point, or (crHits) those the vehicle touches, or someone running (body 0) into: Mets; O[0]: how many
EX(crAround) Met* crAround(Crowd* C, double t, double x, double z, double r) { Vec<Met> V; C->each(t, x, z, r, [&](const Met& m, float*, Plot&) { V.push(m); }); O[0] = V.n; return V.p; }
EX(crHits) Met* crHits(Crowd* C, double t, const Body* B, double r, double x, double y, double z) {
  Vec<Met> V; if (B) C->each(t, B->x.x, B->x.z, r + 1.5, [&](const Met& m, float*, Plot&) { if (ab(m.y - B->x.y) <= r + 2 && reach(*B, {m.x, m.y, m.z}) < 0.32) V.push(m); }); else C->each(t, x, z, 0.75, [&](const Met& m, float*, Plot&) { if (ab(m.y - y) < 1) V.push(m); }); O[0] = V.n; return V.p;
}
// someone out of the crowd while they're down (-> their chunk's stamp), and back in it: as they were (up 0), or where they stood up (x, y, z, heading, the time)
EX(crHide) int crHide(Crowd* C, int plot, int i) { Plot& B = C->B[plot]; B.P[i * 16 + 10] = 0; C->moved(B); return B.stamp; }
EX(crShow) void crShow(Crowd* C, int plot, int stamp, int i, double h, const double* up) {
  Plot& B = C->B[plot]; if (!B.done || B.stamp != stamp) return; float* P = B.P + i * 16; P[10] = (float)h; C->moved(B); if (!up) return; const double ux = -fsin(up[3]), uz = -fcos(up[3]), sp = P[7], len = hi(P[3], 0.001);
  P[0] = (float)up[0]; P[1] = (float)up[1]; P[2] = (float)up[2]; P[4] = (float)ux; P[5] = (float)uz; P[6] = 0; P[11] = (float)jatan2(ux, uz); if (sp > 0.001) P[8] = (float)-around1(up[4] * sp, 2 * len); // (walking on, from the start of its stretch)
}
// on foot: f: 1 running, 2 a jump; what is solid round them (S, T), the parked vehicle (0 none), the crowd (0 none) and its time
EX(wkStep) void wkStep(Foot* F, double dt, double mx, double mz, int f, const Solid* S, int nS, const Trunk* T, int nT, const Body* B, Crowd* C, double t) { const Round R = {S, nS, T, nT, B}; const int n = (int)hi(1, __builtin_ceil(dt / (1.0 / 60))); for (int k = 0; k < n; k++) walk(*F, dt / n, mx, mz, f & 1, f & 2, R, C, t); }
EX(wkExit) int wkExit(const Body* B, double x, double y, double z, const Solid* S, int nS, const Trunk* T, int nT) { return exitSpot(*B, {x, y, z}, {S, nS, T, nT, 0}); }
EX(wkReach) double wkReach(const Body* B, double x, double y, double z) { return reach(*B, {x, y, z}); }
EX(wkBelow) void wkBelow(double x, double z, double y) { say(below(x, z, y)); }
// knocked over: J the body's joints, v what hit it, y how high (NaN: the hips'), hop
EX(dlNew) Doll* dlNew(const V3* J, double vx, double vy, double vz, double y, double hop) { Doll* D = (Doll*)halloc(sizeof(Doll)); D->begin(J, {vx, vy, vz}, y, hop); return D; }
EX(dlStep) int dlStep(Doll* D, double dt, const Solid* S, int nS, const Body* B) { return D->step(dt, {S, nS, 0, 0, B}); }
// how far round its hips to look for walls for a frame. O: x, z, r
EX(dlSpan) void dlSpan(Doll* D, double dt) { double r = 0, v = 0; for (int i = 0; i < NJ; i++) { r = hi(r, D->gap(PELVIS, i)); v = hi(v, len(D->x[i] - D->prev[i])); } O[0] = D->x[PELVIS].x; O[1] = D->x[PELVIS].z; O[2] = r + 1.2 + (v * 120 + 1) * lo(dt, 0.1); }
EX(dlRise) void dlRise(Doll* D, double turn) { D->rise(turn); }
EX(dlPose) V3* dlPose(Doll* D, int which) { return which < 0 ? D->x : D->pose[which]; }
EX(dlState) int dlState(Doll* D) { return D->state; }
EX(dlJoints) void dlJoints(const V3* p, const Qt* q, const double* M, double thigh, double shin, V3* J) { jointsOf(p, q, M, thigh, shin, J); }
EX(dlBones) void dlBones(const Doll* D, const double* M, V3* p, Qt* q) { bonesOf(D->P, M, p, q); }
// how far its links are off their lengths. O: the largest share, the most in metres (tests)
EX(dlStretch) void dlStretch(const Doll* D) { O[0] = O[1] = 0; for (int k = 0; k < NL; k++) { const double d = ab(D->gap(LINK[k][0], LINK[k][1]) - D->link[k]); O[0] = hi(O[0], d / D->link[k]); O[1] = hi(O[1], d); } }
// ---- what of the place is wanted near the camera (src/streamK.js)
// d: a piece's size, the reaches (Reach), i0, j0; is: which pieces there are, n x n
EX(stNew) Stream* stNew(const double* d, int n, const u8* is) {
  Stream* s = (Stream*)halloc(sizeof(Stream)); memset(s, 0, sizeof *s); s->S = d[0]; s->r = {d[1], d[2], d[3], d[4]}; s->i0 = (i32)d[5]; s->j0 = (i32)d[6]; s->n = n; s->p = (Patch*)halloc(n * n * sizeof(Patch)); memset(s->p, 0, n * n * sizeof(Patch)); s->mask = (u8*)halloc(n * n); memset(s->mask, 0, n * n);
  for (int k = 0; k < n * n; k++) s->p[k].is = is[k]; s->sx = s->sz = s->dx = s->dz = 1e18; s->wx = s->wz = -(1 << 30); s->dirty = 1; return s;
}
EX(stFree) void stFree(Stream* s) { s->free(); hfree(s); }
EX(stLook) int stLook(Stream* s, double x, double z, double t) { s->look(x, z, t); return s->window(); } // (1: the window moved)
EX(stStart) void stStart(Stream* s, double x, double z) { s->x = x; s->z = z; s->vx = s->vz = s->vt = 0; s->sx = s->sz = 1e18; s->dirty = 1; s->window(); } // (a flight's start: no speed, everything looked at again)
EX(stScan) int stScan(Stream* s, int drops) { return s->scan(drops); }
EX(stOut) i32* stOut(Stream* s) { return s->out.p; }
EX(stHeld) void stHeld(Stream* s, int k, int in) { if (!s->p[k].held) s->left++; s->p[k].held = in ? 2 : 1; } // (1: its file on the way, 2: in)
EX(stWait) void stWait(Stream* s, int k, int on) { s->p[k].wait = (u8)on; }
EX(stNeed) void stNeed(Stream* s, int k, int on) { if (k >= 0) s->p[k].need = (u8)on; else for (int i = 0; i < s->n * s->n; i++) s->p[i].need = 0; }
EX(stAsk) int stAsk(Stream* s, int k, int lv, double t) { return s->ask(k, lv, t); }
EX(stNext) int stNext(Stream* s, int sparing) { return s->next(sparing, O); }
EX(stQueue) int stQueue(Stream* s) { return s->q.n; }
EX(stHave) void stHave(Stream* s, int k, int lv) { s->p[k].have |= lv; s->dirty = 1; }
EX(stDue) int stDue(Stream* s, int fades, double t) { return s->due(fades, t); }
EX(stLater) void stLater(Stream* s) { s->dirty = 1; }
EX(stShow) void stShow(Stream* s, int k, int lv, int fade) { s->show(k, lv, fade); }
EX(stFades) int stFades(Stream* s) { return s->fading.n; }
EX(stFade) void stFade(Stream* s, double t) { s->fadeOn(t); }
EX(stFading) i32* stFading(Stream* s) { return s->fading.p; }
EX(stStep) int stStep(Stream* s, int k) { return s->p[k].fstep; }
EX(stAsked) int stAsked(Stream* s, int k) { return s->p[k].asked; }
EX(stLate) void stLate(Stream* s, double t) { s->late(t, O); }
EX(stMark) void stMark(Stream* s, int k, int on) { s->mark(k, on); }
EX(stMask) u8* stMask(Stream* s) { return s->mask; }
EX(stBits) u32* stBits(Stream* s) { return s->bits; }
EX(stWin) int stWin(Stream* s, int q) { return q == 0 ? s->wx : q == 1 ? s->wz : s->ver; }
EX(stCovered) int stCovered(Stream* s, double x0, double z0, double x1, double z1) { return s->covered(x0, z0, x1, z1); }
EX(stPrio) double stPrio(Stream* s, int k, int lv) { return s->prio(k, lv); }
EX(stDrop) void stDrop(Stream* s, int k) { s->drop(k); }
// the ground's drawing (land.h, streets.h; src/landK.js). s: the streaming it draws, or none; n, np: how many numbers (fours) and textures its bank has; ani: log2 of the anisotropy
}
namespace land {
EX(laNew) Land* laNew(Stream* s, int n, int np, int ani) { Land* l = (Land*)halloc(sizeof(Land)); memset((void*)l, 0, sizeof *l); l->open(s, n, np, ani); return l; }
EX(laFree) void laFree(Land* l) { l->end(); hfree(l); }
EX(laBank) float* laBank(Land* l) { return l->now; }
EX(laSkin) int laSkin(Land* l, const Skin* k) { l->skins.push(*k); return l->skins.n - 1; }
EX(laStreet) void laStreet(Land* l, const i32* of) { memcpy(l->street, of, sizeof l->street); }
EX(laPave) void laPave(Land* l, u32 tex) { l->paveTex = tex; } // (the lots' paving, where there is any)
EX(laReach) void laReach(Land* l, double d, double walk, double kerb, double pad) { l->reach[0] = d; l->reach[1] = walk; l->reach[2] = kerb; l->reach[3] = pad; }
// (what is handed over: in a pen's records, begun by the page, its arrays in the arena)
EX(laGeo) int laGeo(Land* l, int skin, int n, const float* pos, const float* nrm, const void* ix, int nix, int wide, int cull) { return l->geo(skin, n, pos, nrm, ix, nix, wide, cull); }
EX(laGeos) Geo* laGeos(Land* l) { return l->geos.p; }
EX(laRewrite) void laRewrite(Land* l, int i, int buf, const void* d, u32 bytes) { l->rewrite(i, buf, d, bytes); }
EX(laCore) void laCore(Land* l, int skin, const float* H, int N, double half, double step, int K) { l->core(skin, H, N, half, step, K); }
EX(laTile) int laTile(Land* l, int skin, int s, const float* H, const void* alb, const void* nor, int w, const float* own, const double* at) { return l->tile(skin, s, H, alb, nor, w, own, at); }
EX(laRibbon) int laRibbon(Land* l, int skin, int n, const u32* a, const void* ix, int nix, int wide, const float* b, int split, int far, const float* at) { const float* A[5]; for (int k = 0; k < 5; k++) A[k] = (const float*)(uptr)a[k]; return l->ribbon(skin, n, A, ix, nix, wide, b, split, far, at); }
// a road tile's ribbons out of its block (roadTiles.h), in the order the tile was put together. skins: roads.h's slots' (tarmac, shoulder, pavement, -, deck, path, skirt; -1: not drawn)
EX(laRoad) int laRoad(Land* l, const u8* B, const i32* skins) {
  int at[7], n = 0; for (int q = 0; q < 7; q++) { if (skins[q] < 0 || !countIn(B, 8 + q * 8)) continue; int k = n++; const int o = inBlock<i32>(B, 15 + q * 8)[0]; for (; k && inBlock<i32>(B, 15 + at[k - 1] * 8)[0] > o; k--) at[k] = at[k - 1]; at[k] = q; }
  for (int k = 0; k < n; k++) { const int s = 8 + at[k] * 8, nv = countIn(B, s) / 3; const float* A[5]; for (int e = 0; e < 5; e++) A[e] = inBlock<float>(B, s + e); const double* d = inBlock<double>(B, s + 6); float b[6]; for (int e = 0; e < 6; e++) b[e] = (float)d[e];
    l->ribbon(skins[at[k]], nv, A, inBlock<u8>(B, s + 5), countIn(B, s + 5), nv > 65535, b, inBlock<i32>(B, s + 7)[1], true, 0, d); }
  return n;
}
EX(laFine) void laFine(Land* l, int k, int cliff, const i32* words) { fine(*l, k, cliff, words); }
EX(laBlock) void laBlock(Land* l, int name, const i32* of, int n, const i32* words) { block(*l, name, of, n, words); }
EX(laSkirts) void laSkirts(Land* l, int n, const float* pos, const float* nrm, u32* ix, const i32* count) { skirts(*l, n, pos, nrm, ix, count); }
EX(laGone) void laGone(Land* l, int st) { l->free(st); }
// (a chunk: drawn coarse now, its fine drawing kept till its block has it; fine again before that: whether it was still there; let go of)
EX(laLeave) void laLeave(Land* l, int k) { if (l->fine[k] >= 0) l->g.p[l->fine[k]].leave = 1; }
EX(laBack) int laBack(Land* l, int k) { if (l->fine[k] < 0) return 0; l->g.p[l->fine[k]].leave = 0; return 1; }
EX(laDrop) void laDrop(Land* l, int k) { if (l->fine[k] >= 0) l->free(l->fine[k]); l->unhold(k); }
EX(laHold) void laHold(Land* l, int k) { l->hold(k); }
EX(laHeld) const i32* laHeld(Land* l) { l->marks.n = 0; for (int i = 0; i < l->held.n; i++) l->marks.push(l->held.p[i]); l->held.n = 0; return l->marks.p; } // (all it held, let go: laMarks of them)
EX(laMarks) const i32* laMarks(Land* l) { return l->marks.p; }
EX(laMarksN) int laMarksN(Land* l) { return l->marks.n; }
EX(laRest) void laRest(Land* l) { l->rest(); }
EX(laWake) void laWake(Land* l) { l->wake(); }
EX(laFrame) int laFrame(Land* l, int on, int paving) { return l->frame(on, paving); }
EX(laCount) int laCount(Land* l, int kind) { int n = 0; for (int i = 0; i < l->g.n; i++) n += l->g.p[i].used && l->g.p[i].kind == kind && !l->g.p[i].old; return n; } // (tools: sets of a kind)
EX(laNeed) int laNeed(Land* l, int skin, const float* b) { return l->need(skin, b); } // (tests)
}
namespace game {
// the far terrain (farland.h; src/gfx/layers/farfield.js)
EX(faNew) FarLand* faNew() { FarLand* f = (FarLand*)halloc(sizeof(FarLand)); memset((void*)f, 0, sizeof *f); return f; }
EX(faFree) void faFree(FarLand* f) { f->free(); hfree(f); }
EX(faMerge) void faMerge(FarLand* f, int n, const float* pos, const void* nrm, const void* col, const void* cell, const u32* ix, int nix, const FarLand::Sector* s, double cx, double cz, double R) { const u32 b = (u32)n * 4; const Buf B[4] = {{pos, b * 3}, {nrm, b}, {col, b}, {cell, b}}; f->merge(n, B, ix, nix, s, cx, cz, R); }
EX(faFrame) void faFrame(FarLand* f, int on, const double* cam, u32 tex, u32 how, const float* o) { f->frame(on, cam, cam + 16, tex, how, o); }
}
namespace game {
// what's solid (kern/solids.h, src/solidsK.js)
EX(soNew) Solids* soNew() { Solids* S = (Solids*)halloc(sizeof(Solids)); memset(S, 0, sizeof *S); return S; }
EX(soFree) void soFree(Solids* S) { S->free(); hfree(S); }
EX(soAdd) int soAdd(Solids* S, double x, double z, double ux, double uz, double hl, double hw, double y0, double y1, int tile, int dk, int odd) { const double b[6] = {x, z, ux, uz, hl, hw}; return S->add(b, y0, y1, tile, dk, odd, -1, 0); }
EX(soTake) int soTake(Solids* S, double* a, int tape, const i32* tiles, const u16* wide, const i32* masks, int plain) { return S->take(a, tape, tiles, wide, masks, plain); }
EX(soDrop) int soDrop(Solids* S, int tile) { return S->drop(tile); }
EX(soHit) int soHit(Solids* S, double x, double y, double z, int first) { return S->hit(x, y, z, first); }
EX(soNear) int soNear(Solids* S, double x, double z, double r, int walls) { return S->near(x, z, r, walls); }
EX(soFind) int soFind(Solids* S, double x, double z, int dk) { return S->find(x, z, dk); }
EX(soHere) int soHere(Solids* S, int i, int j) { const auto* c = S->square(i, j, false); return c ? c->k.n : 0; }
EX(soOut) i32* soOut(Solids* S) { return S->out.p; }
EX(soTape) int soTape(Solids* S, int k) { return S->s.p[k].tape; }
EX(soPlace) int soPlace(Solids* S, int k) { return S->s.p[k].at; }
EX(soDk) int soDk(Solids* S, int k) { return S->s.p[k].dk; }
EX(soName) void soName(Solids* S, int k, int dk, int odd) { Stand& t = S->s.p[k]; t.dk = dk; t.odd = (u8)odd; }
EX(soHigh) void soHigh(Solids* S, int k, double h) { S->s.p[k].h = h; }
EX(soCount) int soCount(Solids* S, int all) { return all ? S->s.n : S->count; }
EX(soOn) int soOn(Solids* S, int k) { return S->s.p[k].on; }

// ---- the city: what shows of it (town.h), the far city (horizon.h) and how it is all drawn (cityDraw.h); src/cityDraw.js, src/farCity.js
template <class T> static T* some(int n) { T* p = (T*)halloc(n * sizeof(T) + 8); memset(p, 0, n * sizeof(T) + 8); return p; }
// d: the levels' three distances, furniture's, a group's radius, furniture's far shape's, the low tiles', a tile's radius, relief's three; the city's tiles: size, corner
EX(ctNew) City* ctNew(const double* d, int nRel, int casts, int tier, int blocks) {
  City* c = some<City>(1); Town* t = &c->near; memcpy(t->levelD, d, 24); t->furnD = d[3]; t->groupR = d[4]; t->furnFar = d[5]; t->lowR = d[6]; t->tileR = d[7]; memcpy(t->relD, d + 8, 24); t->nRel = nRel; t->casts = casts; t->look = 1; t->px = Town::NOWHERE;
  memcpy(c->grid, d + 11, 24); c->tier = tier; c->slant = MIPS | aniso(tier ? 3 : 1); c->blocks = blocks; c->mask = c->relief = -1; return c; // (aniso: src/aniso.js LOW_ANISO)
}
EX(ctFree) void ctFree(City* c) { c->end_(); hfree(c); }
EX(ctTown) Town* ctTown(City* c) { return &c->near; }
EX(ctCast) void ctCast(City* c, int on) { c->caster = on; }
EX(ctPic) void ctPic(City* c, int k, u32 id) { c->pic[k] = id; }
EX(ctFrame) void ctFrame(City* c, const double* a, int drawn) { c->frame(a, drawn); }
EX(ctLeave) void ctLeave(City* c, int gone) { c->leave(gone); }
EX(ctWaiting) u32 ctWaiting(City* c) { return c->waiting; }
// a mesh: b: its box, metres a unit, where; its data's room, its ranks'; what is written into it; damaged; gone
EX(ctMass) int ctMass(City* c, int lay, int n, int ni, int wide, int cut, const double* b) { float f[6]; for (int k = 0; k < 6; k++) f[k] = (float)b[k]; return c->mass(lay, n, ni, wide, cut, f, b[6], b[7], b[8]); }
EX(ctRoom) u8* ctRoom(City* c, int g) { return c->room(g); }
EX(ctRank) u8* ctRank(City* c, int g) { return c->M.p[g].rank = (u8*)halloc(c->M.p[g].n); }
EX(ctPut) void* ctPut(City* c, int g, int buf, int first, u32 bytes) { return c->put(g, buf, first, bytes); }
EX(ctFlag) int ctFlag(City* c, int g, int s, int n, int v, int write) { return c->flag(g, s, n, v, write); }
EX(ctMassOff) void ctMassOff(City* c, int g) { c->massOff(g); }
// a row: its box; its pieces, bounds, what it hides; a roof furniture's: b: where, all its instances' box
EX(ctRow) int ctRow(City* c, int kind, int g, int base, int cap, int np, int rel, const double* b) { return c->row(kind, g, base, cap, np, rel, b); }
EX(ctRowOff) void ctRowOff(City* c, int i) { c->rowOff(i); }
EX(ctFar) void ctFar(City* c, int i) { c->D.p[i].far = 1; }
EX(ctLike) void ctLike(City* c, int i, int as) { c->D.p[i].like = as; }
EX(ctParts) void ctParts(City* c, int i, int n, int w, const u32* off, const float* box) { c->parts(i, n, w, off, box); }
EX(ctBounds) void ctBounds(City* c, int i, const double* b, int n) { c->bounds(i, b, n); }
EX(ctHides) void ctHides(City* c, int i, const Hider* h, int n) { c->hides(i, h, n); }
EX(ctRoof) void ctRoof(City* c, int i, int n, int tank, int carved, const double* b) { Form& d = c->D.p[i]; d.nInst = n; d.tank = tank; d.carved = carved; d.given = 0; d.x = b[0]; d.z = b[1]; for (int k = 0; k < 6; k++) d.box[k] = (float)b[2 + k]; }
EX(ctRoofs) float* ctRoofs(City* c, int i) { Form& d = c->D.p[i]; d.given = 1; d.rec = (float*)halloc(d.nInst * (City::CELLS * 16 + 24)); d.ex = d.rec + d.nInst * City::CELLS * 4; return d.rec; } // (its records, then a box each)
EX(ctGroup) int ctGroup(City* c, double x, double z, int a, int b, int e, int row, int cb, int cn) { TwGroup g; memset(&g, 0, sizeof g); g.x = x; g.z = z; g.lv[0] = a; g.lv[1] = b; g.lv[2] = e; g.row = row; g.fa = g.hz = -1; g.from = 5; g.c0 = c->near.C.n; g.cb = cb; g.cn = cn; c->near.G.push(g); c->near.look = 1; return c->near.G.n - 1; }
EX(ctStep) int ctStep(City* c, double x, double y, double z, double farD, int set) { return c->step(x, y, z, farD, set); }
EX(ctHurt) void ctHurt(City* c, int o) { if (o < 0) c->heal(); else c->hurt.push(o); } // (a building damaged, by its record; -1: all as they were)
EX(ctTake) int ctTake(City* c, int most) { return c->near.take(most, c->hurt.p, c->hurt.n); }
// (for the page's count and the tests: 0: what was sent and there is, 1: the meshes sent by their layout, five each; 2: a mesh; 3: a row)
EX(ctInfo) double* ctInfo(City* c, int q, int i) {
  if (q == 0) { memcpy(O, c->stat, sizeof c->stat); O[City::STATS] = c->made.n; O[City::STATS + 1] = c->up.n; } else if (q == 1) memcpy(O, c->mem, sizeof c->mem); else if (q == 2) { const Mass& m = c->M.p[i]; O[0] = m.in; O[1] = m.cut; O[2] = m.carved; } else { const Form& d = c->D.p[i]; O[0] = d.mass; O[1] = d.P.n; O[2] = d.P.w; O[3] = (double)(uptr)d.P.off; O[4] = d.placed; } return O;
}
EX(twVis) void twVis(Town* t, int i, int v) { t->vis(i, v); }
EX(twGet) int twGet(Town* t, int i, int q) { const TwRow& r = t->R.p[i]; return q == 0 ? r.vis : q == 1 ? r.a : q == 2 ? r.n : q == 3 ? r.lv : q == 4 ? r.cast : r.sv == 1; }
EX(twFar) void twFar(Town* t, int i, int g, int b, int bn) { TwRow& r = t->R.p[i]; r.g = g; r.b = b; r.bn = bn; t->look = 1; } // (furniture's group, -1 none, and its far part)
EX(twTally) double* twTally(Town* t) { t->count(O); return O; }
EX(twCell) void twCell(Town* t, int g, int near, int far) { t->C.push({near, far, 0, 0}); t->G.p[g].nc++; } // (the newest group's)
EX(twGroup) int twGroup(Town* t, int g, int q) { const TwGroup& G = t->G.p[g]; return q == 0 ? G.from : q == 1 ? G.fa : q == 2 ? G.one : t->C.p[G.c0 + q - 3].inSet; }
EX(twLevels) void twLevels(Town* t, int g, int a, int b, int c) { i32* l = t->G.p[g].lv; l[0] = a; l[1] = b; l[2] = c; t->look = 1; }
EX(twTile) int twTile(Town* t, double x, double z) { t->T.push({x, z, 0}); return t->T.n - 1; }
EX(twHas) void twHas(Town* t, int i, int on) { t->T.p[i].in = on; }
EX(twRel) int twRel(Town* t, double x, double z, const double* box, const double* D, int n) { return t->relAdd(x, z, box, D, n); }
EX(twRelOut) void twRelOut(Town* t, int i) { t->relOut(i); }
EX(twRelRows) void twRelRows(Town* t, int i, int rm, int fe) { t->relRows(i, rm, fe); }
EX(twRelData) const void* twRelData(Town* t, int q) { return q ? (const void*)t->lvs : (const void*)t->W; }
EX(twRelBack) int twRelBack(Town* t, int i, int job, int ok) { return t->back(i, job, ok); }
EX(twRelLeft) int twRelLeft(Town* t) { return t->q.n - t->head; }
#define TW_LISTS(F) F(sets) F(froms) F(drops) F(wants) F(outs) F(job)
EX(twList) const void* twList(Town* t, int q) { int k = 0;
#define F(l) if (k++ == q) return t->l.p;
  TW_LISTS(F)
#undef F
  return 0; }
EX(twCount) int twCount(Town* t, int q) { int k = 0;
#define F(l) if (k++ == q) return t->l.n;
  TW_LISTS(F)
#undef F
  return 0; }
// the far city's file, as it says what there is
EX(hzNew) Horizon* hzNew(City* c, int nT, int nR, int nB, int nG, double tile, double gs, double reliefD, double midD) {
  Horizon* h = c->far = some<Horizon>(1); h->nT = nT; h->nR = nR; h->nB = nB; h->nG = nG; h->tile = tile; h->gs = gs; h->reliefD = reliefD; h->midD = midD; h->look = 1;
  h->T = some<HzTile>(nT); h->R = some<HzGroup>(nR); h->B = some<HzBlock>(nB); h->low = some<u8>(nT); h->from = some<u8>(nG); memset(h->from, 5, nG); h->colours(); for (int i = 0; i < nB; i++) h->B[i].m = HZ_NOT; for (int i = 0; i < nR; i++) for (int l = 0; l < HZ_LV; l++) h->R[i].m[l] = HZ_NOT; return h;
}
EX(hzTile) void hzTile(Horizon* h, int i, int o, int a, int b, int c, int d, int e, int g, int r, double cx, double cz) { h->T[i] = {o, {a, b, c, d, e}, g, r, HZ_NOT, cx, cz}; HzGroup& q = h->R[r]; if (q.nt < 4) q.t[q.nt++] = i; }
EX(hzGroup) void hzGroup(Horizon* h, int i, double x0, double z0, int b) { h->R[i].x0 = x0; h->R[i].z0 = z0; if (b >= 0 && h->B[b].nr < 16) h->B[b].r[h->B[b].nr++] = i; }
EX(hzLevel) void hzLevel(Horizon* h, int i, int l, int o, int tops, int walls) { HzGroup& g = h->R[i]; g.rg[l][0] = o; g.rg[l][1] = tops; g.rg[l][2] = walls; g.has[l] = g.any = 1; }
EX(hzBlock) void hzBlock(Horizon* h, int i, double x0, double z0) { h->B[i].x0 = x0; h->B[i].z0 = z0; }
EX(hzLow) void hzLow(Horizon* h, int i, int on) { h->low[i] = on; h->look = 1; } // (a tile's low buildings built)
EX(hzOf) void hzOf(City* c, int g, int i) { c->near.G.p[g].hz = i; c->tellFar(g); } // (a tall group's number in it: the class it draws from told from here on)
EX(hzStep) int hzStep(City* c, double x, double z) { return c->farStep(x, z); } // (how many words the next mesh takes: hzWords, from hzSpans; then hzMake)
EX(hzWords) i16* hzWords(City* c) { return c->far->W; }
EX(hzSpans) i32* hzSpans(City* c) { return c->far->span.p; }
EX(hzSpanN) int hzSpanN(City* c) { return c->far->span.n; }
EX(hzMake) void hzMake(City* c) { c->farMake(); }
// ---- the air of a frame, and what reads it (air.h). anames: its numbers in and out, "name:how many"; airOut 0: the numbers made, 1: the white balance, 2: the records
EX(anames) const char* anames() { return ANAMES; }
EX(airNew) Air* airNew() { Air* a = (Air*)halloc(sizeof(Air)); memset(a, 0, sizeof *a); memset(&a->was, 0xff, sizeof a->was); static const double SKYS[29] = {0.55, 0.67, 0.82, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.2, 0.35, 0.7, 0.75, 0.69, 0.7, -0.15, -0.14, -0.135, 0.09, 0.085, 0.082, 0, 0, 0, 0.125, 0}; memcpy(a->in.ringA, SKYS, sizeof SKYS); return a; } // (the sky's curves till its table has been read: skies.h SkyTable)
EX(airIn) double* airIn(Air* a) { return (double*)&a->in; }
EX(airWb) double* airWb(Air* a) { return a->wb; }
EX(airStep) int airStep(Air* a, Weather* w) { a->w = w; if (w) w->give(*a); a->step(); return a->up; } // (0: the sky from the ground, 1: from high up, 2: and the land melting into the planet)
EX(airBegin) void airBegin(Air* a) { a->t.clear(); }
EX(airSlots) void airSlots(Air* a, int fresh) { if (fresh) a->told = 0; a->globals(); }
EX(airTape) const u32* airTape(Air* a) { O[0] = a->t.n; O[1] = a->t.count; return a->t.w; }

// ---- the airport and what goes about round it, drawn (things.h). what: which; d: its thing's place, the area's middle and distance, the beacon's two colours; which: a rig's number, the rabbit's rows; across: how many a row
EX(thingsNew) Things* thingsNew(int what, int which, int across, const double* d) {
  Things* t = (Things*)halloc(sizeof(Things)); memset((void*)t, 0, sizeof(Things)); t->what = what; t->which = which; t->rows = which; t->across = across; t->runs = what == BOATS_ ? 0 : -1; if (!d) return t;
  memcpy(&t->F.at, d, 24); if (d[6]) { memcpy(&t->F.area.at, d + 3, 32); t->F.area.on = 1; } for (int k = 0; k < 6; k++) t->blink[k / 3][k % 3] = (float)d[7 + k]; t->F.papi(); return t;
}
EX(thingsFree) void thingsFree(Things* t) { t->end_(); }
EX(thingsPark) void thingsPark(Things* t, double x, double y, double z, double dist) { t->F.park = {{x, y, z}, dist, 1, t->F.park.far}; }
EX(thingsSkin) int thingsSkin(Things* t, int kind) { t->skins.push(kind); return t->skins.n - 1; }
EX(thingsBank) float* thingsBank(Things* t) { return t->bank(); }
EX(thingsForm) void thingsForm(Things* t, int item, int form) { t->items.p[item].form = form; }
// a mesh in one place (r < 0), or a shape drawn many times that reaches r from its place. n: vertices, corners, bytes a corner, whether its missing colours are black
EX(thingsMesh) int thingsMesh(Things* t, int skin, const i32* n, const float* pos, const float* nor, const float* uv, const float* col, const void* ix, const float* box, const float* at, double r) {
  Lists s = {n[0], pos, nor, uv, col, ix, n[1], n[2], *(const Box*)box}; return r < 0 ? t->single(skin, s, at, n[3]) : t->many(skin, t->plainMesh(s), 0, 0xffffffffu, r);
}
// a structure's mesh (Things::built). n: vertices, corners, bytes a corner, what more it has, triangles or lines
EX(thingsBuilt) int thingsBuilt(Things* t, int skin, const i32* n, const float* pos, const float* nor, const void* more, const void* ix, const float* at, const Ways* w) { return t->built(skin, {n[0], pos, nor, 0, 0, ix, n[1], n[2], {}}, more, n[3], n[4], at, *w); }
// a shape many things share: positions and normals; then the places it stands at
// a road tile's structures out of its block (roadTiles.h): bridges, tubes, their strips of light, a skin each. w: how far off they're seen, how far off a bridge's far form is, the tubes' order, the squares' side. Their items' numbers in o
EX(thingsRoad) int thingsRoad(Things* t, const u8* B, const i32* skins, const double* w, i32* o) {
  int n = 0; for (int q = 0; q < 3; q++) {
    const int s = 64 + q * 8, nv = countIn(B, s) / 3, wide = nv > 65535 ? 4 : 2, np = countIn(B, s + 2) / 11, nf = np ? countIn(B, s + 3) : 0; if (!nv) continue; const double* A = inBlock<double>(B, s + 2); const u32* F = inBlock<u32>(B, s + 3);
    Stretch* P = anew<Stretch>(np + 1); for (int k = 0; k < np; k++, A += 11) { P[k].from = (u32)A[0]; P[k].count = (u32)A[1]; for (int e = 0; e < 6; e++) P[k].box[e] = (float)A[4 + e]; } const void* f = F; if (nf && wide == 2) { u16* c = anew<u16>(nf + 1); for (int k = 0; k < nf; k++) c[k] = (u16)F[k]; f = c; }
    const Ways W = {q ? w[2] : -1, -1, 1, 0, w[0], np ? 0 : w[3], (double)np, (double)(uptr)P, (double)nf, (double)(uptr)f, (double)(uptr)inBlock<i32>(B, s + 4), w[1]}; o[n++] = t->built(skins[q], {nv, inBlock<float>(B, s), inBlock<float>(B, s + 1), 0, 0, inBlock<u8>(B, s + 5), countIn(B, s + 5), wide, {}}, 0, 0, 4, UNIT, W);
  }
  return n;
}
// its lamps: n posts of a shape (P: roadTiles.h) in blocks, and their heads. w: a block's side, how far off a block of posts is seen, a tile of them, the heads
EX(thingsRoadLamps) void thingsRoadLamps(Things* t, const i32* skins, u32 shape, int n, const float* P, const float* H, const double* w, i32* o) {
  o[0] = t->posts(skins[0], shape, n, P, w[0], w + 1); double b[6] = {INF, INF, INF, -INF, -INF, -INF}; for (int i = 0; i < n * 3; i++) { const int e = i % 3; if (H[i] < b[e]) b[e] = H[i]; if (H[i] > b[e + 3]) b[e + 3] = H[i]; }
  float r[7]; for (int e = 0; e < 6; e++) r[e] = (float)(b[e] + (e < 3 ? -3 : 3)); r[6] = (float)w[3]; o[1] = t->points(skins[1], n, H, 0, 0, 0, UNIT, r);
}
EX(thingsShape) u32 thingsShape(Things* t, const i32* n, const float* pos, const float* nor, const void* ix, const float* box) { static const Attr A[2] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, F32 | 2, 0, 0, 12}}; const Buf B[2] = {{pos, (u32)n[0] * 12}, {nor, (u32)n[0] * 12}}; return t->mesh(n[0], A, 2, B, 2, ix, n[1], *(const Box*)box, n[2]); }
EX(thingsPosts) int thingsPosts(Things* t, int skin, u32 shape, int n, const float* P, double block, const double* far) { return t->posts(skin, shape, n, P, block, far); }
EX(thingsSpan) int thingsSpan(Things* t, int skin, int n, const u32* B, const float* own, const float* at, const float* round, const Span* s) { const void* L[5]; for (int k = 0; k < 5; k++) L[k] = (const void*)(uptr)B[k]; return t->span(skin, n, L, own, at, round, *s); }
EX(thingsReach) void thingsReach(Things* t, int n, const double* d) { t->nReach = n; memcpy(t->reach, d, n * 16); }
// runs of one mesh, a shape each: k of them (from, count)
EX(thingsRuns) void thingsRuns(Things* t, const i32* skin, int k, const i32* run, const i32* n, const float* pos, const float* nor, const float* uv, const float* col, const void* ix, const float* box) { const u32 m = t->plainMesh({n[0], pos, nor, uv, col, ix, n[1], n[2], *(const Box*)box}); for (int i = 0; i < k; i++) t->many(skin[i], m, (u32)run[i * 2], (u32)run[i * 2 + 1], 0); }
// the burnt hollows' ball
EX(thingsHollow) int thingsHollow(Things* t, int skin, u32 shape) { const u32 i = t->wearing(skin); Kit::How h; h.cast = true; h.cull = false; const u32 d = t->draw(shape, i, h); const int k = t->add(MANY, shape, d, UNIT); Many& q = t->items.p[k].many; q.mi = i; q.d = d; return k; }
EX(thingsRank) void thingsRank(Things* t, int item, int k) { t->rank(t->items.p[item].d, build::THROUGH, k); }
EX(thingsBand) void thingsBand(Things* t, int item, const float* box, double near, double far) { t->band(item, box, near, far); }
EX(thingsDrop) void thingsDrop(Things* t, int item) { t->drop(item); }
EX(thingsPut) void thingsPut(Things* t, int n, const i32* item, const float* M) { for (int k = 0; k < n; k++) memcpy(t->items.p[item[k]].home, M + k * 16, 64); }
EX(thingsCount) int thingsCount(Things* t, int item) { const Item& q = t->items.p[item]; return Kit::up(q.d) ? q.many.n : 0; }
EX(thingsShapes) void thingsShapes(Things* t, int skin, int k, const i32* n, const float* pos, const float* nor, const float* uv, const u32* ix) { t->shapes(skin, k, n, pos, nor, uv, ix); }
EX(thingsBuilding) int thingsBuilding(Things* t, int skin, const i32* n, const float* pos, const i8* nor, const float* uv, const u8* col, const u8* atl, const u8* dmg, const void* ix, const float* box, const float* at) { return t->building(skin, {n[0], pos, 0, uv, 0, ix, n[1], n[2], *(const Box*)box}, nor, col, atl, dmg, at); }
EX(thingsPoints) int thingsPoints(Things* t, int skin, int n, const float* pos, const float* col, const void* ix, int ni, const float* at, const float* round) { return t->points(skin, n, pos, col, ix, ni, at, round); }
// a vehicle's paint (src/paints.js record), what is laid over it: did, its scheme's mask or its relief, its scheme's number; a scheme: its layers' numbers there and here, its art's picture
EX(thingsCoat) int thingsCoat(Things* t, const double* d, const i32* w, int did, int mask, int relief, int scheme) { build::Coat c; memset(&c, 0, sizeof c); memcpy(&c, d, 24 * 8); memcpy(&c.type, w, 20 * 4); c.did = did; c.mask = mask; if (relief >= 0) c.relief = relief; c.livery = scheme; t->coats.push(c); return t->coats.n - 1; }
EX(thingsScheme) int thingsScheme(Things* t, u32 data, int art, int flip, int n, const float* lay) { build::Livery S = {}; S.data = data; S.pic = art; S.flip = flip; S.n = n; S.lay = (float*)halloc(n * 96 + 16); memcpy(S.lay, lay, n * 96); t->schemes.push(S); return t->schemes.n - 1; }
EX(thingsPicture) void thingsPicture(Things* t, int k, u32 id, u32 how, int flip, int plain, const double* m) { t->picture(k, id, how, flip, plain, m); }
EX(thingsRows) void thingsRows(Things* t, int n, const float* M) { t->rowsOf(n, M); }
// n: its corners' bytes, its ranges, whether it's posed as a whole; A: its lists (vehicle.cpp Attr); boxes: a range's own each, or 0; round: a box round it all, or 0; err: thinned that much for further off
EX(thingsVehicle) int thingsVehicle(Things* t, int coat, const i32* n, const void* A, const void* ix, const void* R, const double* M, const float* boxes, const float* round, double err, const float* at) { return t->vehicle(coat, (const painting::Attr*)A, ix, n[0], (const painting::Range*)R, n[1], M, boxes, (const Box*)round, err, n[2], at); }
EX(thingsLamps) void thingsLamps(Things* t, int n, const float* pos, const float* col, const float* lam) { t->strung(n, pos, col, lam); }
// a shape's places, where they never change: n matrices; rank: its place among what's seen through
EX(thingsStand) void thingsStand(Things* t, int item, int n, const float* M, int rank) { t->stands(item, n, M, rank); }
// the layout's walls and railways (lining.h). rail: 4 bytes each of the sleepers and the steel; what: L_WALL.., the sleepers' L_NEAR, the steel's after it
EX(lnNew) Lining* lnNew(const u8* rail) { Lining* L = (Lining*)halloc(sizeof(Lining)); memset((void*)L, 0, sizeof(Lining)); memcpy(L->rail, rail, 8); return L; }
EX(lnFree) void lnFree(Lining* L) { L->end(); }
EX(lnPart) void lnPart(Lining* L, int x, int z, int what, int n, const float* pos, const float* nor, const u8* more, int k, const u32* ix) { L->part(x, z, what, n, pos, nor, more, k, ix); }
EX(lnPiers) void lnPiers(Lining* L, int x, int z, int n, const double* R, const double* ground) { L->piers(x, z, n, R, ground); }
EX(lnLevel) void lnLevel(Lining* L, int x, int z, int level) { L->level(x, z, level); }
EX(lnDrop) void lnDrop(Lining* L, int x, int z) { L->drop(x, z); }
EX(thingsFrame) void thingsFrame(Things* t, const Now* f) { t->frame(*f); }

}
