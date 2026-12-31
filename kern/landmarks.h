// What a place's landmarks are to what flies into them (hits.h marks): the big bridges' towers and trusses, whose boxes are in the bridges' file (tools/bake/bridges.mjs), and the Statue of Liberty: the wide base,
// the pedestal her scan stands on, the statue and her torch; and those that are models of their own. The undersides of the old roads' bridges go with those roads (src/realLandmarks.js deckSegs); the new streets' are in their squares.
#pragma once
#include "finer.h"
#include "raceway.h"
namespace game {
// where the statue stands and which way she faces (fx, fz), the ground there; her feet are 46.9 m over it
struct StatueAt { double x, z, g, fx, fz, y0; };
static StatueAt statueAt(const nature::PlaceData* P) { double o[2]; nature::localOf(*P, P->spot.stands, o); constexpr double R = 3.141592653589793 / 180; const double g = gridAt(o[0], o[1]), th = P->north * R, br = P->spot.facing * R, E = fsin(br), N = fcos(br); return {o[0], o[1], g, E * fcos(th) - N * fsin(th), -(E * fsin(th) + N * fcos(th)), g + 46.9}; }
// a landmark that is a model of its own (tools/models/landmarks/): it, and where its middle is on the ground
static models::Text markOf(const nature::PlaceData* P, int k, double* o) { const auto& m = P->spot.mark[k]; double q[2]; nature::localOf(*P, m.at, q); o[0] = q[0]; o[1] = m.y; o[2] = q[1]; return models::in(models::STORE->landmarks, m.name); }
// they stand in the World this is (whatever there was of them goes): how many boxes. CUT: half of what the scan has of her pedestal (liberty.glb's own `cut`)
static int landmarksStand(const nature::PlaceData* P) {
  static constexpr double CUT = 12.19; Solids& S = HITS.marks; emptied(S); HITS.strung.n = 0; const auto put = [&](const double* b) { const double d[6] = {b[0], b[2], b[5], b[6], b[7], b[8]}; const int e = S.add(d, b[1], b[1] + b[3], 0, S.s.n, false, -1, 0); S.s.p[e].h = b[3]; }; /* (b: x, foot, z, height, round it, ux, uz, hl, hw) */
  if (const auto& B = P->more->bridges; B.f.out) { ::Json J(B.f.out + 8, B.len); double pq = 1; J.obj([&](::Json::Str k) { if (k.is("pq")) { pq = J.num(); return; } if (k.is("meshes")) { J.arr([&] { double a[3], b[3], y[6], half = 0; J.obj([&](::Json::Str q) { if (q.is("p0")) glb::nums(J, a, 3); else if (q.is("p1")) glb::nums(J, b, 3); else if (q.is("box")) glb::nums(J, y, 6); else if (q.is("halfW")) half = J.num(); else J.skip(); }); const double l = hyp2(b[0] - a[0], b[2] - a[2]); if (half > 0 && l > 0) HITS.strung.push({(a[0] + b[0]) / 2, (a[2] + b[2]) / 2, (b[0] - a[0]) / l, (b[2] - a[2]) / l, l / 2, half, y[1] / pq, y[4] / pq, 0, 0, 0}); }); return; } if (!k.is("boxes")) { J.skip(); return; } J.arr([&] { double b[9]; int n = 0; J.arr([&] { const double v = J.num(); if (n < 9) b[n++] = v; }); if (n == 9) put(b); }); }); }
  if (P->spot.statue) {
    const StatueAt A = statueAt(P); const double g = A.g, y0 = A.y0;
    const auto box = [&](double h, double a, double b) { const double q[9] = {A.x, a, A.z, b - a, hyp2(h, h), A.fx, A.fz, h, h}; put(q); }; box(17, g, g + 19.8); box(CUT + 0.35, g + 19.8, y0 - 1); box(6.5, y0, y0 + 47);
  }
  if (models::here()) for (int k = 0; k < P->spot.marks; k++) { double o[3]; const models::Text m = markOf(P, k, o); models::list(models::in(m, "solids"), [&](int, models::Text t) { Vec<double> v = {}; models::fields(t, "x z ux uz hl hw y0 y1", v); const double q[9] = {o[0] + v.p[0], o[1] + v.p[6], o[2] + v.p[1], v.p[7] - v.p[6], hyp2(v.p[4], v.p[5]), v.p[2], v.p[3], v.p[4], v.p[5]}; put(q); }); }
  if (raceway::of(P)) raceway::solids(P->more->track, put);
  return S.s.n;
}
void Making::cityStands() { if (sky_ && !skylineOpen(*this, sky_, of & OF_START ? &startX : 0, of & OF_HELI)) stop("assets/real/", data->id, "/", data->more->why); landmarksStand(data); }
}
// the race circuit's other ways closed for one of its laps (0..2), or none (-1), for the flight that begins: their barriers are solid too
namespace game { static void shut(int lap) { const nature::PlaceData* P = raceway::here() ? theMaking().data : 0; if (!P || lap == raceway::SHUT) return; raceway::shutting(&P->more->track, lap); if (HITS.marks.s.n) landmarksStand(P); if (raceway::SHUT >= 0) TIMED.which = raceway::SHUT; TIMED.news++; } }
EX(rwShut) int rwShut(int lap) { game::shut(lap); return game::raceway::nGate; }
// (tests: what stands there, 7 numbers each: x, y, z, the way its length goes, which piece it is, 1: it is solid)
EX(rwGates) double* rwGates() { using namespace game::raceway; double* o = anew<double>((u32)nGate * 7 + 1); for (int k = 0; k < nGate; k++) { const Gate& g = GATE[k]; const double v[7] = {g.p.x, g.p.y, g.p.z, g.ax, g.az, (double)(g.piece - BLOCK), 0}; memcpy(o + k * 7, v, 56); bool solid = false; for (int i = 0; i < HITS.marks.s.n; i++) { const game::Stand& t = HITS.marks.s.p[i]; solid |= t.x == g.p.x && t.z == g.p.z; } o[k * 7 + 6] = solid; } return o; }
// theirs, 9 numbers each as put has them; P: they are put there first if they aren't (a World's place made again)
EX(lmBoxes) double* lmBoxes(const nature::PlaceData* P) { const game::Solids& S = HITS.marks; if (!S.s.n) game::landmarksStand(P); double* o = anew<double>((u32)S.s.n * 9 + 1); o[0] = 0; for (int k = 0; k < S.s.n; k++) { const game::Stand& t = S.s.p[k]; const double v[9] = {t.x, t.y, t.z, t.h, t.r, t.ux, t.uz, t.hl, t.hw}; memcpy(o + k * 9, v, 72); } FL.O[0] = S.s.n; return o; }
