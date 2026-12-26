// What's done to a vehicle by a key or a button, and what there is to fix on it (src/aircraft.js says it and shows it).
#pragma once
#include "flight.h"
namespace game { namespace acts {
// the gear asked up or down -> 0: it has none that folds, 1: not on the ground, 2: it goes down, 3: it goes up
static int gear(Head& h) { if (h.hasRetract == 0) return 0; if (h.onGround != 0 && h.gearDown != 0) return 1; h.gearDown = h.gearDown == 0; return h.gearDown != 0 ? 2 : 3; }
// the next flap setting of four
static int flaps(Head& h) { h.flaps = ((int)h.flaps + 1) % 4; return (int)h.flaps; }
// anything to fix: a part off, hurt or scorched (a wreck is past fixing)
static bool damaged(const Vehicle& A) { if (A.h.dead != 0) return false; for (int i = 0; i < A.np; i++) { const Part& p = A.P[i]; if (p.alive == 0 || p.dmg > 0 || p.scorched != 0) return true; } return false; }
} }
EX(acGear) int acGear(double* d, const i32* n) { return game::acts::gear(game::vehicleAt(d, n).h); }
EX(acFlaps) int acFlaps(double* d, const i32* n) { return game::acts::flaps(game::vehicleAt(d, n).h); }
EX(acDamaged) int acDamaged(double* d, const i32* n) { return game::acts::damaged(game::vehicleAt(d, n)); }
