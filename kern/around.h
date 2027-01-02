// What a World goes on doing as it is flown through, where there is no page to see to it (the app: tools/native/app/game.cpp): the outer tiles made and handed to their layer, the far land's mesh, the
// trees' and the grass's cells. On the website src/tiles.js, farfield.js and flora.js run the same calls, for some of it is made by workers there. All of it in the World it is of, on the frame's thread,
// within a few ms a frame.
//   arOf      where its parts are, for their layers (setup.h)
//   arTile    one more of the outer tiles built or gone: its records are on the layer's pen, to be sent before the next; 0: no more this frame
//   arFar     the far land looked at; 1: a new mesh, on its layer's pen
//   arTowns   the towns' houses made as they are come near
//   arGrow    the trees told of the tiles, the cells wanted from here made
#pragma once
#include "outing.h"
namespace game {
struct Rounds { i32 at; bool on; double count; };
static Rounds& rounds() { static Rounds A; return A; }
}
EX(arOf) const double* arOf() {
  static double o[16]; memset(o, 0, sizeof o); if (!thePlace->making) return o; game::Making& M = game::theMaking(); const auto p = [](const void* a) { return (double)(uptr)a; }; const double* L = plLaid();
  const double v[14] = {p(M.grown), p(M.outer), M.outer ? M.outer->T : 0, M.outer ? (double)M.outer->R : 0, M.outer ? p(nature::ouWater(M.outer)) : 0, L[0], L[1], L[4], L[5], M.towns && !M.sky_ ? p(M.towns->H) : 0, M.towns ? game::Towns::VIEW[M.tier] : 0, (double)M.tier, p(M.bed), 0}; memcpy(o, v, sizeof v); return o;
}
// what of the land past the core is still to be made: its tiles, twice (kern/outer.h left), and the squares that nothing draws until then
EX(arLeft) const int* arLeft() { static int o[3]; o[0] = o[1] = o[2] = 0; if (thePlace->making) { game::Making& M = game::theMaking(); if (const nature::Outer* O = M.outer) { o[0] = O->left(); o[1] = O->holes(); } if (M.grown && M.grown->F) o[2] = M.grown->F->G->left(1e9); } return o; } // (o[2]: cells of trees still to be made)
// (L, f: 0, made and not drawn: tests)
EX(arTile) int arTile(game::Ground* L, double x, double z) {
  using namespace game; Rounds& A = rounds(); Making& M = theMaking(); nature::Outer* O = M.outer; if (!O) return 0; nature::InLand s;
  if (!A.on) { A.on = true; A.at = 0; nature::ouLook(O, x, z); O->budget.set(4, 0); }
  if (A.at < O->nGone) { const i32* g = O->gone[A.at++]; if (M.grown) { AtHome h; grTile(M.grown->G, g[0], g[1], 0, 0, 1, 1, 0, 0); } if (L) soilGone(L, g[0], g[1]); return 1; }
  for (int r; (r = O->run(x, z)) != 0;) if (r == 2) { // (3: the sea floor's depths, which the water takes itself)
    const nature::Outer::Tile& t = O->slot(O->job.t.i, O->job.t.j); const double T = O->T, x0 = t.i * T, z0 = t.j * T, h = T / (t.segs * 2) / 2; if (M.grown) { AtHome a; grTile(M.grown->G, t.i, t.j, x0, z0, T / t.segs, t.segs, t.n, t.H); }
    if (!L) return 1; if (!t.any) { soilGone(L, t.i, t.j); return 1; } const float own[3] = {(float)(x0 - h), (float)(z0 - h), (float)(T + h * 2)}; const double at[3] = {x0, z0, T}; soilTile(L, t.i, t.j, ++A.count, t.n, t.H, O->alb, O->nor, t.segs * 2 + 1, own, at); return 1; }
  A.on = false; return 0;
}
EX(arFar) int arFar(canopy::FarLand* f, double x, double z, double now) {
  nature::Outer* O = game::theMaking().outer; if (!O) return 0; int r; { nature::InLand s; r = O->farLook(x, z, now); if (r == 1) { O->budget.set(3, 0); r = O->farRun(); } O->remask(); } if (r != 2) return 0; const double T = O->T, h = (O->M - 1) / 2 + 0.5;
  if (!f) { nature::InLand s; nature::ouFarTaken(O); return 1; } penBegin((game::Kit*)f); faMerge(f, O->nv, O->pos, O->nrm, O->col, O->cel, O->idx, O->nix, (const canopy::FarLand::Sector*)O->sec, (O->mi + h) * T, (O->mj + h) * T, (O->R + 2) * T); nature::InLand s; nature::ouFarTaken(O); return 1;
}
// -> how far the grass is drawn (0: none)
EX(arGrow) double arGrow(double x, double y, double z, double canopy, double ms) {
  using namespace game; Making& M = theMaking(); if (!M.grown) return 0; flora::Flora* F = M.grown->F; if (M.outer && M.outer->trees(x, y, z)) gnAgain(F, -1); const double R = gnFrame(F, x, y, z, canopy, ms, 2, 0); return hi(0, R);
}
// the ground's own colour at n points (living.h L_COLOURS), for the grass: the photograph's. The stored ones have the airfield's own ground painted in (airportGround.js), so it isn't done here again: what was had another green at Bora Bora than the ground (#1032)
EX(arColours) void arColours(double* q, int n) {
  using namespace game; nature::PlaceData* D = theMaking().data; nature::InLand s;
  double* o = q + n * 2; for (int k = 0; k < n; k++, o += 3) {
    nature::pdColour(D, q[k * 2], q[k * 2 + 1]); memcpy(o, D->out, 24);
    for (int e = 0; e < 3; e++) { const double c = o[e]; o[e] = c < 0.04045 ? c / 12.92 : fpow((c + 0.055) / 1.055, 2.4); } /* (as light, as the ground's shader has the photograph) */
  }
}
// the towns' houses a chunk at a time, those the camera comes near first (each is seen within arOf's reach, and is begun a chunk's side before that)
EX(arTowns) void arTowns(double x, double z, double ms) { using namespace game; Making& M = theMaking(); if (M.towns && !M.sky_) M.towns->step(x, z, Towns::VIEW[M.tier] + Towns::CHUNK[M.tier], ms); }
EX(arOver) void arOver() { game::rounds().on = false; }
