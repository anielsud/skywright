// Where a place's stunt sites are (its park, and the canyon jump where there is one), and the ground they level: pinned in the tables (looks.h SITES, places.h stunts). Told to the place's ground (Lev) with
// the airport and its road; src/stuntPark.js planStunts dresses the rest of the plan. A closed road's rectangle: where a real road crossing a site is: no mesh of it, no traffic there.
#pragma once
#include "looks.h"
struct Sites {
  static constexpr double RT = 30, LINK = 70, XS = 95, PAD[2] = {146, 76}, FLAT = 30, BLEND = 60, FILL = 8; // (src/stuntPark.js LAYOUTS: the turn's radius, the link lane to the jump, half a straight, the dirt pad's half size, the ground levelled past it, then blended; never raised more than about FILL)
  static constexpr double THETA = (25 * 3.141592653589793) / 180, HK = 16, LIP = -8, STRIP = 170, SPAWN = 30; // (src/evelJump.js: its launch ramp, and the run-up)
  struct Gap { bool there; double x, z, dx, dz, yaw, gap, hA, hB; }; struct Cut { double x, z, c, s, hx, hz; };
  double there, x, z, yaw, link, nPads, nCuts; Pad pad[3]; Cut cut[3];

  // what SITES has of this place in `what`: f(key) reads each value
  template <class F> static bool pinned(const char* what, const char* id, F f) {
    bool got = false; Json J(SITES); J.obj([&](Json::Str k) { if (!k.is(what)) { J.skip(); return; } J.obj([&](Json::Str at) { if (!at.is(id)) { J.skip(); return; } got = true; J.obj([&](Json::Str a) { f(J, a); }); }); }); if (J.bad) __builtin_trap(); return got;
  }
  static Gap gapOf(const char* id) {
    Gap g = {}; g.there = pinned("gaps", id, [&](Json& J, Json::Str k) { double* o = k.is("x") ? &g.x : k.is("z") ? &g.z : k.is("dx") ? &g.dx : k.is("dz") ? &g.dz : k.is("yaw") ? &g.yaw : k.is("gap") ? &g.gap : k.is("hA") ? &g.hA : k.is("hB") ? &g.hB : 0; if (o) *o = J.num(); else J.skip(); }); return g;
  }
  // where the jump's run-up starts, from its launch rim
  static double runStart() { const double a = (((THETA * 180) / 3.141592653589793) * 3.141592653589793) / 180, r = HK / (1 - fcos(a)), L = r * fsin(a); return LIP - L - STRIP - SPAWN - 15; }
  static Pad evelPad(const Gap& g, double x0, double x1, double h) { return {g.x + g.dx * (x0 + x1) / 2, g.z + g.dz * (x0 + x1) / 2, fcos(g.yaw), fsin(g.yaw), (x1 - x0) / 2, 60, h, 50, 12}; } // (wide and long: flat under the decks at every terrain resolution)
  void plan(const PlaceData* P) {
    const Spot::Stunts& S = P->spot.stunts; const Gap g = S.evel ? gapOf(P->id) : Gap{}; there = nPads = nCuts = link = 0; if (!S.there) return; double at[5] = {S.x, S.z, S.yaw, 2, 2};
    if (g.there && S.atJump) { const double xe = runStart() - LINK - XS; x = g.x + xe * g.dx + RT * g.dz; z = g.z + xe * g.dz - RT * g.dx; yaw = g.yaw; link = LINK; } // (one daredevil area: the park right behind the jump's run-up, its straight 1 in line with it, so the track runs on through a fork at the east turn, down a link lane, onto the run-up)
    else { if (S.x != S.x) { if (!pinned("stunts", P->id, [&](Json& J, Json::Str k) { if (k.is("x")) at[0] = J.num(); else if (k.is("z")) at[1] = J.num(); else if (k.is("yaw")) at[2] = J.num(); else if (k.is("c")) at[3] = J.num(); else if (k.is("s")) at[4] = J.num(); else J.skip(); })) return; } x = at[0]; z = at[1]; yaw = at[2]; }
    there = 1; const double c = at[3] < 2 ? at[3] : fcos(yaw), s = at[4] < 2 ? at[4] : fsin(yaw); double sum = 0; int n = 0; for (double a = -PAD[0]; a <= PAD[0]; a += 24) for (double b = -PAD[1]; b <= PAD[1]; b += 24) { sum += heightAt(&P->land, x + (a * c + b * s), z + (-a * s + b * c)); n++; }
    pad[0] = {x, z, c, s, PAD[0] + S.flat, PAD[1] + S.flat, jround((link ? g.hA : sum / n) * 10) / 10, S.blend, S.fill}; nPads = 1; // (at the jump: level with its launch rim, so the link lane onto the run-up is flat)
    cut[0] = {x, z, c, s, PAD[0] + 10 + (link ? LINK / 2 : 0), PAD[1] + 10}; nCuts = 1; if (link) { cut[0].x += (LINK / 2) * c; cut[0].z -= (LINK / 2) * s; }
    if (g.there) { pad[1] = evelPad(g, runStart() - 10, -2, g.hA); pad[2] = evelPad(g, g.gap + 6, g.gap + 290, g.hB); nPads = nCuts = 3; for (int k = 1; k < 3; k++) cut[k] = {pad[k].x, pad[k].z, pad[k].c, pad[k].s, pad[k].hx, 25}; } // (the jump's run-up and run-out)
  }
  // the place's ground levelled for a World: the airport, its landside road where it has one, these
  void level(PlaceData* P) const { Lev& L = P->land.lev; const char* i = P->id; const bool motu = i[0] == 'i' && i[1] == 's' && i[2] == 'l'; L.rwyH = P->spot.rwyH; L.blend = P->spot.padBlend; L.gate = !motu; L.nPads = (i32)nPads; for (int k = 0; k < L.nPads; k++) L.pads[k] = pad[k]; } // (airportKit.js airportGate: Motu Mute's airport is reached by boat)
};
// the place's plan, its ground levelled by it: there, x, z, yaw, link, how many pads and rectangles, three pads of 9 (Pad), three rectangles of 6
EX(pdSites) const Sites* pdSites(PlaceData* P) { static Sites S; S.plan(P); S.level(P); return &S; }
