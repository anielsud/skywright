// The vehicle on the hangar's bench, in the app (yardHost.cpp).
#pragma once
#include "figure.h"
#include <map>
struct Yard;
struct YardSays { int built = 0, quick = 0, moves = 0, crew = 0, stood = 0; std::string why; std::map<int, std::vector<double>> moved; }; // (times it was built, of those coarse, times its parts were only moved; how many are aboard; whether it stands on something; what went wrong last; how each part moved has moved since it was built: 12 numbers, three rows of four)
void yardOpen(Yard* Y);                 // the session, once
void yardWhole();                       // a coarse one built whole (kern/hangar.h WHOLE)
void yardFrame(int did, double dt);     // a frame of the session's: what came of it (hangar.h: WHOLE); the control check's moves
Figure* yardFigure();                   // what stands there (0: nothing yet): another after each build
Figure* yardStand();                    // what it stands on, where it is in the hangar (0: nothing); made and gone with it
const std::vector<float>& yardSolid();  // that as triangles, nine numbers each
Figure* yardUnder(int picture, void* V, double& y, std::vector<float>& solid, double* box); // the same for the bench's design built as V, or for the one whose picture is wanted: another figure, and how high it holds it
struct Kit; const double* yardGhost(Kit* room, int& was); // the part being put on, handed to the hangar's room when it is another (was: which that was, -1 none): what there is to send, or 0
const YardSays& yardSays();
extern void (*yardGone)(Figure*);       // that one is about to go: its materials are to be given back
