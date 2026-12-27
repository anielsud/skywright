// The launch pad's stand for the vehicle about to fly, and a launcher's start on it, where there is no page to put it there (on the website src/launchpad.js and src/making.js padSpawn): fitted to a vehicle that flies standing on its tail,
// else to the stock Rocket, so that the pad is never bare.
//   ogPad    the flight F's, V: its vehicle as it was built (what the stand is measured by). In its World's place, once a flight -> where the stand is (16), then what it is made of (stands.h standRows); 0: there's no pad here, or nothing to stand on it
//   ogArm    how its swing arm is turned        btSlab    the slab as it is for the stand there now, 0: none (kern/sited.h)
#pragma once
#include "outing.h"
#include "stands.h"
namespace game { namespace padstand {
static const bench::stands::Fit STOCK = {{2.220446049250313e-16, 0, 8.881784197001252e-16}, 3.1879999399185177, -5.029999984524137, -5.029999984524137, 7.199999809265137, 4.079059915313288}; // (the stock Rocket's: src/launchpad.js STOCK_FIT, and tools/test/sitesk.js says if they differ)
static bool standOf(bench::stands::Stand& o, const outing::Flying& F, void* V, double floor) { memset((void*)&o, 0, sizeof o); bench::stands::Fit f = STOCK; if (F.tail && !bench::stands::fits(0, V, f)) return false; bench::stands::launch(o, f, floor); return true; }
static const double* begin(outing::Flying& F, void* V) {
  const Built* B = theMaking().built; Launch* L = B ? B->launch : 0; if (!L || !B->pad) return 0; F.round->with[Whole::PAD] = L; areset(); bench::stands::Stand o; if (!standOf(o, F, V, L->floor - L->top)) { btStand(0); return 0; }
  const bench::stands::Info I = o.info; const V3 c = o.mid, at = {L->x - (c.x * L->cs + c.z * L->sn), L->top, L->z - (c.z * L->cs - c.x * L->sn)}; const double d[10] = {I.rIn, I.rOut, I.legR, I.x, I.z, I.w, I.top, c.x, c.z, I.H}, y = o.y; btStand(d);
  if (F.at.spawn == starts::SPAWN_PAD) { // stood on it as the hangar shows it, then let down onto the deck by its hull (the stand was fitted to what's drawn)
    Vehicle A = vehicleAt(F.d, F.n); Head& h = A.h; FL.EN = {}; FL.EN.shapes = WLD.nsh != 0; const V3 from = {at.x, at.y + y, at.z}; made::spawn(A, from.x, from.z, L->yaw, PI / 2, false, 0, 0); const Qt q = mul(turnAbout({0, 1, 0}, L->yaw), turnAbout({1, 0, 0}, PI / 2)); h.qx = q.x; h.qy = q.y; h.qz = q.z; h.qw = q.w;
    V(h, v) = V(h, w) = V(h, wW) = {0, 0, 0}; V(h, x) = from + rot(V(h, com), q); made::rest(A); F.from = V(h, x); F.at.x = at.x; F.at.z = at.z; F.at.heading = L->yaw; F.at.ground = F.deck = L->top + I.H; plClamp(F.play, F.d); // (held down till its engines lift it)
  }
  areset(); standOf(o, F, V, L->floor - L->top); const double* r = bench::standRows(o); const int n = bench::STAND_HEAD + o.L.n * bench::STAND_PIECE; double* to = anew<double>(16 + n); const double m[16] = {L->cs, 0, -L->sn, 0, 0, 1, 0, 0, L->sn, 0, L->cs, 0, at.x, at.y, at.z, 1}; memcpy(to, m, sizeof m); memcpy(to + 16, r, (u32)n * 8); return to; // (again: btStand takes the arena)
}
} }
EX(ogPad) const double* ogPad(game::outing::Flying* F, void* V) { return game::padstand::begin(*F, V); }
EX(ogArm) double ogArm(const game::outing::Flying* F) { const game::Launch* L = (const game::Launch*)F->round->with[game::Whole::PAD]; return L ? L->turn : 0; }
EX(btSlab) const void* btSlab() { const game::Built* B = thePlace->making ? game::theMaking().built : 0; return B && B->launch && B->launch->stands ? B->slab : 0; }
EX(btStockFit) const double* btStockFit() { return &game::padstand::STOCK.c.x; } // (tests)
