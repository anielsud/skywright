// What the crowd (crowd.h) and what grows (flora.h) ask of the page (src/worldK.js ASK.living), of the place they are in:
//   L_STREETS  the old streets of the layout's chunk a, b, for the crowd's plot c, seed d: handed in by crFeed
//   L_COLOURS  the ground's own colour (its picture) at b points: x, z each at a; red, green, blue each after them
//   L_READY    worker a is about to be sent something: the place and its ground told to it, if it hasn't been
//   L_SEND     job a, of kind b (jobKinds.h), to the worker it was given: c, d: its bytes, which are only there till this is answered
#pragma once
#include "world.h"
namespace game {
enum { L_STREETS, L_COLOURS, L_READY, L_SEND };
#ifdef __wasm__
IMPORT(living) double p_living(int what, double a, double b, double c, double d);
#else
extern "C" double p_living(int, double, double, double, double);
__attribute__((weak)) double p_living(int, double, double, double, double) { return 0; }
#endif
PAGE_ASK(double, living, (int what, double a, double b, double c, double d), (what, a, b, c, d))
}
