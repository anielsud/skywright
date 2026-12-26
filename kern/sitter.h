// One of a vehicle's people at the controls, a frame on: what the flight's module (aboard.h) tells the people's own (folk.cpp fkSit), and what comes back. A plain list of these, all of a
// vehicle's in one call.
#pragma once
#include "vec.h"
namespace game {
// in: rig.h step's numbers; dt: the time since they were last posed (negative: only asked); coarse: without the arms' search. did: 1 still moving, 2 posed, a bit each; eyes: where they are now;
// swing: how far the g has swung them from where they rest (all in the rig's space)
struct Sitter { double folk, dt, coarse, in[23], did; V3 eyes, swing; };
enum { I_PITCH, I_ROLL, I_YAW, I_THR, I_STEER, I_LEAN, I_TUCK, I_FOOT, I_TIP, I_SHIFT, I_FEELS, I_G, I_HOLDS = 14, I_HAND, I_AT = 17 };
}
