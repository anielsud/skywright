// The vehicle on the hangar's bench, in the app (yardHost.cpp).
#pragma once
#include "figure.h"
#include <map>
struct Yard;
struct YardSays { int built = 0, quick = 0, moves = 0, crew = 0; std::string why; std::map<int, std::vector<double>> moved; }; // (times it was built, of those coarse, times its parts were only moved; how many are aboard; what went wrong last; how each part moved has moved since it was built: 12 numbers, three rows of four)
void yardOpen(Yard* Y);                 // the session, once
void yardWhole();                       // a coarse one built whole (kern/hangar.h WHOLE)
Figure* yardFigure();                   // what stands there (0: nothing yet): another after each build
const YardSays& yardSays();
extern void (*yardGone)(Figure*);       // that one is about to go: its materials are to be given back
