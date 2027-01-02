// The run of the game in the app: from what the page asks for (kern/border.h: Run) to a flight stepped every frame. On the website src/runK.js does this; the order is the same:
//   what C++ says is to be done (kern/run.h Sortie::Job), the frame's tick, what that brings, the flight's step (kern/step.h), its picture's numbers, the loading screen let go
// Everything decided is decided in kern/. Here: the place's files asked for and its World made (a few ms of it a frame), a flight begun and ended (kern/outing.h), and the words between.
// Nothing Android's in here: game.cpp draws what comes of it, and run_test.cpp flies it on a Mac.
#pragma once
#include <string>
struct Show; struct Stage; struct Weather; struct Fx; struct OnePlace; struct PlaceData; struct Place; struct Kit;
struct Flying;
struct Ran { // (what there is to draw)
    int state = 0, tier = 2, level = 0; unsigned flight = 0; bool shadows = true, flying = false, stirs = true, skips = false; // (skips: the pacer holds this refresh back, kern/pacer.h: nothing has moved, and nothing is drawn; state: kern/run.h HANGAR ..; flight: how many have begun; flying: a flight was stepped, or stands paused; stirs: something moved in the hangar)
    OnePlace* home = nullptr; Place* place = nullptr; const double *eye = nullptr, *head = nullptr, *made_ = nullptr; Weather* weather = nullptr; double t = 0; double ratio = 1, share = 1; bool smooth = true, far = true, cliffs = false; // (cliffs: full, Settings > Cliff detail; smooth, far: Settings > Smooth edges, Whole city and forests) (eye: cameras.h Eye::Out; head: flight.h HEAD; made_: place.h plSay; ratio: how many of the picture's pixels are one of the page's, share: one of the screen's)
};
void runMake(void* border, const char* parts, unsigned bytes);  // the parts' file (parts.mjs). Once
const Ran& runFrame(double now, double aspect, int busy);       // now: ms. aspect: the window's. busy: how much of the paint isn't ready yet. Before the frame is drawn
const double* runPicture(const double* P, double reach);        // how the picture is taken through lens P (picture.h Out); 0: no flight
void runChip(double ms);                                          // how long the graphics chip took over a picture, for the size of the next ones
void runDrew(const double* d, double gpuMs);                     // the frame just drawn, for its pacing and the statistics: ms of ours in it, of them the core's, draws, triangles, 1: it drew (0: let go, the GPU behind)
bool runHangar(bool want, bool other);                           // whether the hangar is drawn this frame: something of it moved, something else is to be drawn in it (kern/run.h hangar: at Low fewer pixels while it moves)
bool runSmooth();                                                // Settings > Smooth edges
struct Figure; Figure* runFigure();                               // what is seen of the vehicle (figure.h; 0: no flight)
struct Yard; Yard* runYard();                                    // the hangar's session (kern/yard.h)
struct Wind { const double *eye, *root; void *flow, *movers; double* d; const int32_t *n, *who; }; const Wind* runWind(); // the wind tunnel, open (0: shut): its camera (where 3, which way it is turned 4; 48 degrees, 0.1 to 400 m), where the bench's vehicle hangs in it (16), what tunnel-set takes: the smoke, what moves in the room, the block it is blown at by (figure.h FigBlown) (kern/windAlone.h)
Fx* runFx();                                                    // the flight's smoke, dust and flashes (0: no flight)
void runDice(uint32_t seed);                                     // the weather's and the crowd's dice from here (else the clock's): a test's flight is the same each time
bool runWarm(); extern int TREES_LEFT;                            // a flight is there but its loading screen still up; cells of trees still to be made then (game.cpp land), which it waits for
std::string runSays(bool all = true); std::string runMore();      // how it stands; more: the vehicle, by itself (the app's state has no room for it: a line of the log)
void runEye(const double* eye);                                   // what is brought in is what is near this camera (x, y, z, how it is turned) and not the flight's, till 0: a test's
void runClear();                                                 // the last failure forgotten (a test's)
extern void (*runDraws)(const Ran&, bool making);               // a World made (its layers can be), or about to go (they must)
extern void (*runTurns)(); /* (you are in another vehicle: what is drawn of the flown one alone is made anew, the vehicles stay) */ extern void (*runUndraws)(Figure*);                            // the vehicle about to go: its materials given back
