// What the game's C++ asks of whoever runs it, in the app (hooks.cpp has all of them, and who answers each).
#pragma once
namespace build { struct Vehicle; }
void hookFlown(build::Vehicle* V);         // the vehicle whose cockpit's needles and lamps are to follow (0: none)
void hookStep(void (*does)(int what));     // a flight's step wants its other parts moved on (kern/step.h SP_*)
extern void (*hookStops)(const char* why); // called with the reason, just before the app stops for a hook nobody answers yet (the test's log)
