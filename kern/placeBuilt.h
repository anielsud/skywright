// What is built into a place, the steps of a World's build that make it (place.h TABLE): the airport, the stunt park and the canyon jump, New York's rooftop helipads, the launch complex, the marina, the water
// park. Each is worked out from the place's own entry (places.h), its pinned spots (looks.h SITES), the parks' plans (sitePlans.h) and the stored models (placeModels.h), which come unpacked into the arena, and
// lasts as long as the World: its walls and lamps (sitesBuild.h Site) and where it stands, for what draws it (sited.h, airside.h); its triangles, for what drives on it (world.h Shape); what is solid of it (hits.h);
// what drives a vehicle through it (parks.h) or launches one from it (missions.h Launch). A model that is broken stops the load, by the file's name.
//   the page's part of these steps: an object each for what its own code asks (src/stuntPark.js, waterPark.js, helipad.js, launchpad.js, marina.js), read from what is here (bt...); its trees told what to keep
//   off and where a park's palms are; the vehicles that stand on the apron and on the pad and lie at the docks
#pragma once
#include "placeSteps.h"
namespace game {
struct Built {
  uptr *air, *air2; Parks *stunts, *water; sites::Site *pad, *slab, *marina; Launch* launch; sites::Park park[3]; sites::Decks decks; // (park: the stunt park, the canyon jump, the water park)
  Row<double> quay; double nest[8]; Row<double> nook; // (quay: what the page asks of the marina, btQuay; nest, nook: what is solid at it, in hits.h hiSpots' order)
};
static Built& builtHere(Making& m) { if (!m.built) { m.built = (Built*)halloc(sizeof(Built)); memset((void*)m.built, 0, sizeof(Built)); } return *m.built; }
static double three(double c) { return c < 0.04045 ? c * 0.0773993808 : fpow(c * 0.9478672986 + 0.0521327014, 2.4); } // (a picture's colour, as light: three.js's numbers)
static sites::Stored storedShape(models::Text t) { sites::Stored s; int n, x; s.pos = models::take<float>(models::in(t, "pos"), n); s.nor = models::take<i8>(models::in(t, "nor"), x); s.uv = models::take<float>(models::in(t, "uv"), x); s.col = models::take<u8>(models::in(t, "col"), x); s.atl = models::take<u8>(models::in(t, "atl"), x); s.idx = models::take<u32>(models::in(t, "idx"), s.ni); s.n = n / 3; return s; }
static bool named(const char* a, const char* b) { while (*a && *a == *b) a++, b++; return *a == *b; }

// whether the models are here and whole so far; not: the build stops, and says which file
bool Making::whole(const char* what) {
  if (!models::here()) { stop(models::NAME, " is not here"); return false; } if (const char* bad = models::STORE->bad) { models::STORE->bad = 0; stop(models::NAME, ": ", bad); return false; } if (what) { stop(models::NAME, ": no model of ", what, " in it (tools/models/bake.mjs)"); return false; } return true;
}

// ---- the airport (airport.h), at the runway's height: the stored buildings, near and far, its radar, and everything built round them
void Making::airfield() {
  if (!data->spot.real) { airfield(0, 0, 2); return; } int at = 0; for (int k = data->spot.real; k; k = plan::own(k).next) { const int n = plan::own(k).nRun; airfield(k, at, n); if (*why) return; at += n; }
}
// real: which (0: the plan every other place has); its runways: n of them from the from-th
void Making::airfield(int real, int from, int n_) {
  if (!whole()) return; using models::in; using models::Text; areset(); const Text A = real ? in(models::STORE->airfields, plan::own(real).id) : models::STORE->airport; Built& B = builtHere(*this); const bool gate = land->lev.gate; const char* i = data->id; const nature::Spot& at = data->spot;
  sites::Stored shapes[3] = {{}, storedShape(in(A, "far")), storedShape(in(A, "radar", "shape"))}; airport::Own own = {}; own.real = real;
  if (real) { /* (airport.h Own) */
    const auto floats = [](Text t) { airport::List l; l.p = models::take<float>(t, l.n); return l; }; models::list(in(A, "near"), [&](int k, Text t) { if (k < airport::Own::PARTS) { own.more[k] = storedShape(t); own.nMore = k + 1; } }); static const char* const KINDS[airport::Own::KINDS] = {"asphalt", "concrete", "shoulder", "blast"};
    for (int k = 0; k < airport::Own::KINDS; k++) { const Text t = in(A, "paved", KINDS[k]); own.paved[k][0] = floats(in(t, "xz")); own.paved[k][1] = floats(in(t, "uv")); } own.lines[0] = floats(in(A, "lines", "xz")); own.lines[1] = floats(in(A, "lines", "uv")); own.blue = floats(in(A, "blue")); own.green = floats(in(A, "green")); own.fence = floats(in(A, "fence", "xz")); Vec<double> runs = {}; own.nRuns = models::nums(in(A, "fence", "runs"), runs); own.runs = runs.p;
    int n; double* c = models::triangles(in(A, "coll"), n); if (c) { sites::stand(c, n, 0, at.rwyH, 0, 1, 0); WLD.sh[WLD.nsh++] = shapeOf(c, n, n_ > 2 ? 24 : 12); } if (!whole(c && own.nMore && own.paved[0][0].n ? 0 : "the airport")) return;
  } else shapes[0] = storedShape(in(A, "near")); if (!whole((real || shapes[0].n) && shapes[1].n && shapes[2].n ? 0 : "the airport")) return;
  /* how the landside road is marked, one lane each way (src/roadSurface.js roadStyle): its middle line, dashed or (America) double; its edge lines, none in Polynesia; its lanes */
  const bool us = named(i, "nyc") || named(i, "canyon"), fr = named(i, "islands"); const double style = (us ? 2 : 1) + 8 * (fr ? 0 : 1) + 32 * (plan::ROAD_W >= 13 ? 2 : 1);
  Vec<double> d = {}, more = {}; Vec<char> says = {}; const auto word = [&](const char* s) { do says.push(*s); while (*s++); };
  { const double v[6] = {at.rwyH, at.water, strip[from].len, gate ? 1. : 0., real ? models::num(in(A, "nameBoard"), "yaw") : style, (double)n_}; for (const double x : v) d.push(x); } for (int k = 0; k < n_; k++) { const Strip& r = strip[from + k]; d.push(r.x); d.push(r.len); d.push(r.width); word(r.name); word(r.back); }
  models::nums(in(A, "radar", "at"), d); models::nums(in(A, "beacon"), d); models::fields(in(A, "nameBoard"), "x y z w h", d);
  { const int k = d.n; d.push(0); const int n = models::nums(in(A, "lamps", "p"), d); d.p[k] = n / 3; models::nums(in(A, "lamps", "c"), d); }
  const int nMore = models::list(in(A, "signs"), [&](int, Text s) { static const char* KINDS[5] = {"hold", "loc", "dir", "dist", "info"}; const Text side[2] = {in(s, "front"), in(s, "back")}, wall = in(s, "frame"); models::fields(s, "x z yaw base h", more); more.push(wall.n && *wall.p == 'f'); for (const Text& t : side) more.push(models::list(t, [](int, Text) {}));
    for (const Text& t : side) models::list(t, [&](int, Text p) { models::list(p, [&](int q, Text v) { if (q) { models::words(v, says); return; } ::Json J(v.p, v.n); const ::Json::Str w = J.str(); int k = 0; while (k < 5 && !w.is(KINDS[k])) k++; more.push(k); }); }); });
  { char t[64]; int k = 0; for (; at.name[k] && k < 40; k++) t[k] = at.name[k] >= 'a' && at.name[k] <= 'z' ? (char)(at.name[k] - 32) : at.name[k]; for (const char* s = " AIRPORT"; ; s++) { t[k++] = *s; if (!*s) break; } if (real) { Vec<char> w = {}; models::words(in(A, "title"), w); for (k = 0; k < w.n && k < 63; k++) t[k] = w.p[k] >= 'a' && w.p[k] <= 'z' ? (char)(w.p[k] - 32) : w.p[k]; t[k] = 0; } word(t); }
  /* (the place's second: in the other airport's room, and hung on the first) */ if (!from) { B.air = apBuild(&thePlace->air, d.p, says.p, more.p, nMore, shapes, real ? &own : 0); thePlace->air.next = 0; } else { B.air2 = apBuild(&thePlace->air2, d.p, says.p, more.p, nMore, shapes, &own); thePlace->air.next = &thePlace->air2; }
}

// ---- a park's place: where it stands and which way, its triangles stood there; what of it the page asks
static models::Text parkOf(const char* kind, const char* look, char* name) { int n = 0; while (*kind) name[n++] = *kind++; while (*look) name[n++] = *look++; name[n] = 0; return models::in(models::STORE->parks, name); }
static double* stoodAt(models::Text coll, V3 O, double c, double s, int& n) { double* r = models::triangles(coll, n); if (r) sites::stand(r, n, O.x, O.y, O.z, c, s); return r; }
void Making::standing(sites::Park& P, models::Text model, V3 O, double yaw, double seen) {
  P.there = 1; P.model = model; P.O = O; P.yaw = yaw; P.cs = fcos(yaw); P.sn = fsin(yaw); P.hide = seen; int n; double* r = stoodAt(models::in(model, "coll"), O, P.cs, P.sn, n); if (r && whole()) WLD.sh[WLD.nsh++] = shapeOf(r, n, 4);
}
// its boost pads, stood where they are: 18 numbers each (parks.h placed), what each says after the last one's
static int pushes(const sites::Park& P, Vec<double>& b, Row<char>& says, int& nSaid) {
  return models::list(models::in(P.model, "boosts"), [&](int, models::Text t) {
    static const char* const WAYS[3] = {"a", "t", "r"}; for (const char* k : WAYS) { const V3 v = models::point(models::in(t, k)), w = *k == 'a' ? P.at(v) : P.way(v); b.push(w.x); b.push(w.y); b.push(w.z); }
    models::fields(t, "L w target push add cap exact rumble", b); Vec<char> s = {}; models::words(models::in(t, "msg"), s); for (int k = 0; k < s.n; k++) says.push(s.p[k]); b.push(nSaid++); });
}
// ---- the stunt park on its levelled pad, and the canyon jump where there is one: nothing grows on them
void Making::stunts() {
  if (!whole()) return; Built& B = builtHere(*this); nature::Sites S; S.plan(data); if (!S.there) return; using models::in; using models::num; using models::Text; namespace pp = nature::parkPlan; areset(); char name[32];
  const nature::Spot& spot = data->spot; const pp::Theme* T = pp::theme(spot.stunts.theme); const Text M = parkOf("stunt.", spot.stunts.theme, name); if (!T || !M.n) { whole(name); return; }
  sites::Park& P = B.park[0]; const V3 O = {S.x, land->lev.pads[0].h, S.z}; standing(P, M, O, S.yaw, pp::SEEN); if (why[0]) return;
  P.start = P.at({pp::START[0], pp::START[1], pp::START[2]}); P.signs = T->signs; { const double in_[4] = {-pp::PAD[0], pp::PAD[0], -pp::PAD[1], pp::PAD[1]}; memcpy(P.box, in_, 32); } P.bare(-pp::PAD[0] - 12, pp::PAD[0] + 12, -pp::PAD[1] - 12, pp::PAD[1] + 12);
  models::list(in(M, "trees"), [&](int, Text t) { const V3 v = models::point(t), q = P.at({v.x, 0, v.y}); P.palms.push(q.x); P.palms.push(q.z); P.palms.push(v.z); }); /* (the island's own trees, planted: they match the forest behind) */
  B.stunts = pkNew(); int nSaid = 0;
  { const Text L = in(M, "loop"), J = in(M, "bus"), F = in(M, "ring"); Vec<double> b = {}, d = {}; const int nb = pushes(P, b, B.stunts->says, nSaid); const double W = pp::BOWL_DEG * 3.141592653589793 / 180, o[5] = {O.x, O.y, O.z, P.cs, P.sn}, v[6] = {pp::PAD[0], pp::PAD[1], pp::XW, 0, pp::RW, 1 + pp::BOWL_R * fsin(W)}; for (const double x : v) d.push(x);
    models::fields(J, "lip end z", d); models::fields(F, "x y R", d); int n; const double* g = models::take<double>(in(M, "arrays", "guide"), n); if (!whole(g && L.n && J.n && F.n ? 0 : name)) return; for (int k = 0; k < n; k++) d.push(g[k]); pkStunt(B.stunts, o, b.p, nb, d.p, n / 12, (i32)num(L, "topI")); }
  if (const nature::Sites::Gap g = spot.stunts.evel ? nature::Sites::gapOf(data->id) : nature::Sites::Gap{}; g.there) {
    const Text E = parkOf("evel", "", name); if (!E.n) { whole(name); return; } sites::Park& Q = B.park[1]; const pp::Flight F(g.gap, g.hA, g.hB); standing(Q, E, {g.x, g.hA, g.z}, g.yaw, pp::SEEN); if (why[0]) return;
    Q.start = Q.at({F.ramp0 - pp::STRIP - pp::SPAWN, 0, 0}); Q.signs = T->signs; { const double in_[4] = {F.runStart - 10, F.runEnd + 10, -40, 40}; memcpy(Q.box, in_, 32); } Q.bare(F.runStart - 12, 2, -40, 40); Q.bare(g.gap - 2, F.runEnd + 12, -40, 40);
    Vec<double> b = {}; const int nb = pushes(Q, b, B.stunts->says, nSaid); const double o[5] = {g.x, g.hA, g.z, Q.cs, Q.sn}, d[12] = {F.runStart, F.runEnd, F.ramp0, g.gap, F.yB, F.xT, F.v, pp::HK, pp::THETA, pp::LIP, pp::RL, F.landEnd}; pkLeap(B.stunts, o, b.p, nb, d); }
  // the lot it lies on: a cleared pad with a ragged edge, its colours from the real ground's at each of its points, 6 m apart
  { const int nx = (int)jround((pp::PAD[0] * 2) / 6) + 1, nz = (int)jround((pp::PAD[1] * 2) / 6) + 1; double* real = (double*)halloc(nx * nz * 24); double* c = real; for (int j = 0; j < nz; j++) for (int i = 0; i < nx; i++, c += 3) { const V3 q = P.at({-pp::PAD[0] + i * 6, 0, -pp::PAD[1] + j * 6}); areset(); nature::coloursTo(land, q.x, q.z, 0, 1, 0, 1, [&](int, const double* v) { for (int k = 0; k < 3; k++) c[k] = three(v[k]); }); }
    double d[10] = {pp::PAD[0], pp::PAD[1]}; for (int k = 0; k < 3; k++) { d[4 + k] = three((T->dirt >> (16 - 8 * k) & 255) / 255.); d[7 + k] = three((T->worn >> (16 - 8 * k) & 255) / 255.); } P.lot = sbStuntPad((u32)(i32)spot.seed, d, real); hfree(real); }
}
// ---- the water park: floating ramps, a boost strip, a slalom, on open water
void Making::waterPark() {
  if (!whole()) return; Built& B = builtHere(*this); using models::in; using models::num; using models::Text; namespace pp = nature::parkPlan; areset(); double s[3] = {}; char name[32]; const char* look = data->spot.wetTheme;
  if (!nature::Sites::pinned("water", data->id, [&](::Json& J, ::Json::Str k) { double* o = k.is("x") ? s : k.is("z") ? s + 1 : k.is("yaw") ? s + 2 : 0; if (o) *o = J.num(); else J.skip(); })) return;
  const pp::Theme* T = pp::theme(look); const Text M = parkOf("water.", look, name), C = in(M, "course"); if (!T || !C.n) { whole(name); return; }
  sites::Park& P = B.park[2]; const V3 O = {s[0], groundAt(s[0], s[1], INF).h, s[1]}; standing(P, M, O, s[2], pp::WET_SEEN); if (why[0]) return; P.start = P.at({pp::WET_START, 0, pp::WET_Z}); P.signs = T->signs; memcpy(P.box, pp::WET, 32);
  B.water = pkNew(); Vec<double> d = {}; for (const double x : pp::WET) d.push(x); const double o[5] = {O.x, O.y, O.z, P.cs, P.sn}; const auto rows = [&](const char* what, auto keys) { return models::list(in(C, what), [&](int, Text t) { keys(t); }); };
  const i32 n[5] = {rows("ramps", [&](Text t) { models::fields(t, "x0 xb z w", d); const Text q = in(t, "name"); ::Json J(q.p, q.n); d.push(J.str().is("mega")); }), rows("zones", [&](Text t) { models::fields(t, "x0 x1 z w target push", d); }), rows("gates", [&](Text t) { models::fields(t, "x zc half", d); }), rows("hoops", [&](Text t) { models::fields(t, "x z yc R", d); }), rows("falls", [&](Text t) { models::fields(t, "x z w h", d); })}; pkWater(B.water, o, d.p, n);
}
// ---- New York's rooftop helipads, each on its pinned roof, towards what it looks at; what a helicopter starts on is the one its entry says
void Making::helipads() {
  const nature::Spot& at = data->spot; if (!at.pads) { return; } if (!whole()) return; using models::in; using models::num; using models::Text; areset(); sites::Decks& D = builtHere(*this).decks; const Text pads = in(models::STORE->helipads, "pads");
  for (int k = 0; k < at.pads; k++) { const auto& p = at.pad[k]; sites::Deck q = {}; q.model = in(pads, p.name); if (!q.model.n) continue;
    if (!nature::Sites::pinned("roofs", p.name, [&](::Json& J, ::Json::Str a) { double* o = a.is("y") ? &q.roof : a.is("cx") ? &q.x : a.is("cz") ? &q.z : a.is("ux") ? &q.ux : a.is("uz") ? &q.uz : a.is("hl") ? &q.hl : a.is("hw") ? &q.hw : 0; if (o) *o = J.num(); else J.skip(); })) continue;
    double look[2] = {}, o[5]; if (p.looks) nature::localOf(*data, p.look, look); q.D = num(q.model, "D"); q.y = q.roof + num(q.model, "y"); q.start = p.start; memcpy(q.name, p.name, sizeof q.name);
    { const double d[10] = {q.ux, q.uz, q.x, q.z, q.hl, q.roof, p.looks ? 1. : 0., look[0], look[1], q.D}; sbRoofs(d, 1, 1.6, o); } q.x = o[0]; q.z = o[1]; q.back = o[2]; q.heading = o[3]; q.off = o[4]; // (1.6: the safety net's width past the deck)
    int n; double* r = stoodAt(in(q.model, "coll"), {q.x, q.roof, q.z}, q.ux, -q.uz, n); if (!whole(r ? 0 : p.name)) return; WLD.sh[WLD.nsh++] = shapeOf(r, n, 4);
    { const V3 v = models::point(in(q.model, "sockAt")), w = q.at(v.x, q.roof + v.y, v.z); q.sock[0] = w.x; q.sock[1] = w.y; q.sock[2] = w.z; } D.d[D.n++] = q; }
  solids();
}
// what is solid at the helipads and the marina, for what flies and drives by (hits.h)
void Making::solids() {
  const Built& B = *built; Vec<double> s = {}, b = {}; for (int k = 0; k < B.decks.n; k++) { const sites::Deck& q = B.decks.d[k]; const double v[7] = {q.x, q.z, q.ux, q.uz, q.hl + q.hw + 20, q.roof - 2, q.roof + 12}; for (const double x : v) s.push(x);
    s.push(models::list(models::in(q.model, "solids"), [&](int, models::Text t) { models::fields(t, "u0 u1 w0 w1", b); b.push(models::num(t, "y0") + q.roof); b.push(models::num(t, "y1") + q.roof); })); }
  if (B.nook.n) { for (const double x : B.nest) s.push(x); for (int k = 0; k < B.nook.n; k++) b.push(B.nook.p[k]); } hiSpots(s.p, s.n / 8, b.p);
}
// ---- the launch complex, on the flattest clear spot of the airfield's own cleared ground
void Making::launchPad() {
  if (!whole()) return; using models::in; using models::Text; areset(); Built& B = builtHere(*this); Vec<double> d = {}; const bool gate = land->lev.gate; const auto more = [&](auto... v) { (d.push((double)v), ...); }; namespace pd = nature::padPlan; static_assert(pd::SITE == Launch::SITE, "the launch complex's room");
  more(pd::HALF, pd::RAISE, pd::SPILL, pd::SITE, plan::ALS_HALF, plan::ALS_START, plan::ALS_ROWS, plan::ALS_STEP, plan::LOC_Z); if (data->spot.real) { const plan::Real& R = plan::own(data->spot.real); more(2, R.spot[0], R.spot[1], 2); } else more(gate, gate ? plan::GATE_X : 0, gate ? plan::GATE_Z : 0, 2); for (int k = 0; k < 2; k++) more(strip[k].x, strip[k].len, strip[k].width);
  d.push(2); for (int k = 0; k < 2; k++) { const plan::Rect& r = plan::KEEP[k]; more(r.x0, r.x1, r.z0, r.z1); } more(CELL, cells.i0, cells.j0, cells.nI, cells.nJ);
  int n = 0; const Text L = models::STORE->launch; sites::Stored* shapes = anew<sites::Stored>(models::list(L, [](int, Text) {}) + 1); const int count = d.n; d.push(0);
  models::list(L, [&](int k, Text t) { shapes[k] = storedShape(in(t, "shape")); n++; models::nums(in(t, "at"), d); static const char* const EACH[2] = {"lamps", "solids"}; for (const char* a : EACH) { const Text q = in(t, a); d.push(models::list(q, [](int, Text) {})); models::nums(q, d); } }); d.p[count] = n; if (!whole(n ? 0 : "the launch complex")) return;
  B.launch = (Launch*)halloc(lpSize()); memset((void*)B.launch, 0, lpSize()); B.pad = sbPad(B.launch, d.p, shapes, cells.start, cells.d, (dice ^ 0x9e3779b9u) * 2654435761u); HITS.pad = B.launch;
}
// ---- the marina at its pinned spot: its docks, the boathouse, the ramps, the buoys, and where its boats lie. quay: x, z, the water's level, the angle, its cosine and sine; where a boat starts (x, z, heading);
// how many moorings (x, z, angle each), then boats (which, x, the water there, z, angle each)
void Making::marinaStep() {
  if (!whole()) return; Built& B = builtHere(*this); using models::in; using models::num; using models::Text; areset(); const nature::Spot& at = data->spot; double x = 0, z = 0, wl_ = 0, sx = 0, sz = 0;
  if (!nature::Sites::pinned("marinas", data->id, [&](::Json& J, ::Json::Str k) { if (k.is("s")) { J.obj([&](::Json::Str a) { if (a.is("x")) sx = J.num(); else if (a.is("z")) sz = J.num(); else J.skip(); }); return; } double* o = k.is("x") ? &x : k.is("z") ? &z : k.is("wl") ? &wl_ : 0; if (o) *o = J.num(); else J.skip(); })) return;
  const Text M = in(models::STORE->marinas, at.river ? "landing" : "harbour"), H = in(M, "house"), pier = in(M, "pier"), dock = in(M, "dock"), slips = in(M, "slips"), tie = in(M, "tie"), foot = in(M, "mooring"), S = in(M, "startAt"); const double yaw = jatan2(sx, sz), cs = fcos(yaw), sn = fsin(yaw);
  Vec<double> d = {}, l = {}, lp = {}, lc = {}; { const double v[14] = {x, z, wl_, yaw, cs, sn, at.river ? 1. : 0., at.mooring + jround(x) * 7 + jround(z) * 13, num(pier, "z"), num(pier, "y"), num(pier, "len"), num(dock, "z"), num(dock, "y"), num(M, "rampFoot")}; for (const double q : v) d.push(q); }
  models::nums(in(H, "at"), d); d.push(num(H, "w")); d.push(num(H, "d")); { const int k = d.n; d.push(0); d.p[k] = models::list(slips, [&](int, Text t) { models::fields(t, "lx lz yaw", d); }); } d.push(tie.n && *tie.p == '{'); models::fields(tie, "lx lz yaw", d);
  const int nl = models::nums(in(M, "lamps", "p"), lp) / 3; models::nums(in(M, "lamps", "c"), lc); for (int k = 0; k < nl; k++) { for (int c = 0; c < 3; c++) l.push(lp.p[k * 3 + c]); for (int c = 0; c < 3; c++) l.push(lc.p[k * 3 + c]); }
  const sites::Stored shapes[3] = {storedShape(in(M, "shape")), storedShape(in(H, "shape")), foot.n ? storedShape(foot) : sites::Stored{}}; if (!whole(shapes[0].n && shapes[1].n ? 0 : "the marina")) return; const sites::Site* q = B.marina = sbMarina(d.p, shapes, l.p, nl); const double* N = q->nums.p, base = *N++;
  { int n; double* r = stoodAt(in(M, "coll"), {x, wl_, z}, cs, sn, n); if (!whole(r ? 0 : "the marina")) return; const int m = q->coll.n / 20; double* all = anew<double>((n + m) * 20 + 1); memcpy(all, r, n * 160); memcpy(all + n * 20, q->coll.p, m * 160); WLD.sh[WLD.nsh++] = shapeOf(all, n + m, 4); } // (the docks' own triangles, then the ramps)
  { const double a = num(S, "lx"), b = num(S, "lz"), t = yaw + num(S, "yaw"), v[9] = {x, z, wl_, yaw, cs, sn, x + a * cs + b * sn, z - a * sn + b * cs, jatan2(-fsin(t), -fcos(t))}; for (const double k : v) B.quay.push(k); for (int k = 0; k < q->nums.n - 1; k++) B.quay.push(N[k]); B.quay.push(0); /* (which of the boats are gone, a bit each: standing.h) */ }
  { const auto box = [&](Text t, double up) { const double a = num(t, "lx"), b = num(t, "lz"), e = num(t, "hx"), f = num(t, "hz"), v[6] = {a - e, a + e, b - f, b + f, num(t, "y0") + up, num(t, "y1") + up}; for (const double k : v) B.nook.push(k); }; const int n = models::list(in(M, "solids"), [&](int, Text t) { box(t, wl_); }); box(in(H, "solid"), base); const double v[8] = {x, z, cs, -sn, 120, -1e9, 1e9, n + 1.}; memcpy(B.nest, v, 64); }
  solids();
}
// all of it is built: the pieces of the models' file that were opened let go of
void Making::finished() { models::rest(); }
}
// ---- for the page. 0: there is none here
#define BT (thePlace->making ? thePlace->making->built : 0) /* (none in a place nothing was built in) */
EX(btAir) uptr* btAir() { return BT ? BT->air : 0; }
EX(btPark) const game::sites::Park* btPark(int k) { return BT && BT->park[k].there ? BT->park + k : 0; } // (0 the stunt park, 1 the canyon jump, 2 the water park)
EX(btParks) game::Parks* btParks(int water) { return !BT ? 0 : water ? BT->water : BT->stunts; }
EX(btDecks) const game::sites::Decks* btDecks() { return BT && BT->decks.n ? &BT->decks : 0; }
EX(btPad) game::sites::Site* btPad() { return BT ? BT->pad : 0; }
EX(btLaunch) game::Launch* btLaunch() { return BT ? BT->launch : 0; }
// a stand on it for what flies now: its slab round the trench, what stands on that (world.h padAt), its tower told to the Launch. d: the stand's measures (launchStand.js uprightStage: its ring's inner and outer radius, its legs', its tower's
// x, z, width and top, its vehicle's axis x, z, how high its deck is); 0: none stands there
EX(btStand) game::sites::Site* btStand(const double* d) {
  using namespace game; namespace pd = nature::padPlan; Built& B = *BT; Launch* L = B.launch; if (!d) { lpStand(L, 0, 0, 0, 0, 0); padSet(0, 0); return 0; } const double low = B.pad->nums.p[5]; double k[11]; memcpy(k, d, 72); k[9] = pd::RAMP; k[10] = pd::RAMP_W;
  B.slab = sbSlab(L, k, low, B.slab); const double up = pd::RAMP, out = low - 0.3 - L->top, l = hyp2(up, out), p[17] = {L->x, L->z, L->cs, L->sn, d[0], d[1], L->top + d[9], L->top, L->floor, low, B.slab->nums.p[0], L->half, pd::RAMP, pd::RAMP_W, out / l * L->sn, up / l, out / l * L->cs}; padSet(p, 1); return B.slab;
}
EX(btMarina) const game::sites::Site* btMarina() { return BT ? BT->marina : 0; }
EX(btQuay) const double* btQuay() { return BT && BT->marina ? BT->quay.p : 0; }
#undef BT
// (the tools' own roads': their points by cell. n: the first cell, how many across and down, how many points)
EX(plCellsIn) void plCellsIn(const i32* n, const i32* start, const double* d) { auto& C = game::theMaking().cells; C.i0 = n[0]; C.j0 = n[1]; C.nI = n[2]; C.nJ = n[3]; C.n = n[4]; C.start = game::Making::kept<i32>(start, n[2] * n[3] + 1); C.d = game::Making::kept<double>(d, n[4] * 3); }
