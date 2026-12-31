// The vehicle a flight flies, as something to look at: built of the stored parts, painted, crewed, its cabins lit, its lamps, screens and seats' views, by the same C++ as on the website
// (kern/build, kern/folk, kern/vessel.h). There src/built.js, crew.js, stations.js and gfx/layers/vehicleShow.js ask for the steps; here figure.cpp does, in the same order.
// Nothing Android's in here: what only a host can do is FigHost's, and with none of it (run_test.cpp) a vehicle is made and flown all the same, its pictures dark.
#pragma once
#include <stdint.h>
#include <map>
#include <string>
#include <vector>
struct Flying; struct Weather; struct Stage; struct Figure;
struct Pixels { int w = 0, h = 0; std::vector<uint8_t> px; };          // red, green, blue, how solid; the top row first
struct FigHost {
    bool (*picture)(const char* name, Pixels& to) = nullptr;           // assets/pictures/<name>.webp, now
    void (*tape)(const double* t) = nullptr;                           // records a module has written (kern/pen.h penTape), to the core
    void (*texels)(uint32_t id, int y, int w, int h, const void* d) = nullptr; void (*mips)(uint32_t id) = nullptr;
    void (*serve)() = nullptr;                                         // after a call of the Stage's (stageHost.h serve)
};
extern FigHost figHost;
struct FigView { const double *eye, *P, *V; double fov, tall, ratio, t; int tier; bool shadows; }; // (eye: where, 3; P, V: the lens, and the world as the camera has it; tall: the picture's height in pixels; ratio: how many of them are one of the page's; t: s)
std::string figOpen(const void* vehicles, size_t nv, const void* models, size_t nm); // the two files (vehicles.mjs), which stay where they are. Once -> what's wrong with them, or ""
std::string figScheme(int stock, const char* words);                    // which paint scheme a design wears: a stock one's by number, else what its own words (JSON) say
Figure* figMake(Flying* F, const double* parts, int n, const std::string& scheme, const Weather* W, std::string& why); // parts: as designs_stockAll has them. The flight has it from then on
struct Other; Figure* figOther(Other* O, const double* parts, int n, const std::string& scheme, const Weather* W, std::string& why); // another player's (kern/others.h). figEnd(f, nullptr) when done with
const std::vector<Figure*>& figOthers(const Figure* own); void figWith(Figure* own, Figure* other); void figWithout(Figure* own, Figure* other); void figAway(Figure* own, Figure* other); // seen along with one's own from now on; no more; not for now (figWith brings it back)
void figEnd(Figure* f, Flying* F);                                     // before the flight ends
// drawn. stage: whose materials it takes; facts: what of it can be seen, for the Stage's warming (stage.h view)
void figFacts(const Figure* f, Stage* S, int tier, signed char* facts);
void figShow(Figure* f, Stage* S, int tier, bool hangar = false, int only = 0); // (only: the layers' bits it is seen in, casting no shadow)
extern void (*figAfter)(Stage* S, int tier, const Weather* W);        // after the bench's is drawn, each frame: pictures.cpp
void figHide(Figure* f, Stage* S);                                    // all of it out of the picture, its materials given back; before figEnd
void figDraw(Figure* f, const FigView& v, const Weather* W);
const double* figRoot(const Figure* f);                                // where it is, 16
const void* figNav(const Figure* f);                                   // its lamps (kern/nightlamps.h Nav), 0: it has none
int figGlasses(const Figure* f);                                       // how many head-up displays
void figHud(Figure* f, void* hud);                                     // those, into the layer's struct (kern/hud.h)
void figHudSeen(Figure* f, void* hud, const double* eye);
void figOutline(Figure* f, void* shade);                               // its outline from above, for the painted shadow (kern/softShadow.h)
int figLeft(const Figure* f);                                          // how many of its parts are still on
std::string figSays(const Figure* f);
void figTurn(Figure* to, Figure* from, Flying* F);                      // you are in another of yours now, and it is the flight's; the one it was is drawn beside it, empty (kern/run.h TAKE, SWAP). Those that are shown stay so
// whoever gets out of it: a figure for the first aboard, made the first time, who isn't in their seat then (src/roundK.js outs) -> kern/afoot.h's Walker; and back in
struct Fallers; void figStruck(Figure* f, Fallers* L);                 // figures for those of the crowd it knocks over (kern/afoot.h), made ahead; drawn with it while they are down
struct Walker; Walker* figOuts(Figure* f); void figBack(Figure* f);
// the one on the hangar's bench: of a design (rows as designs_stockAll has them), no flight's. quick: its skins coarse, no small fittings, nobody aboard. figEnd(f, nullptr) when done with
Figure* figBench(const double* parts, int n, const std::string& livery, bool quick, std::string& why);
Figure* figPose(const double* parts, int n, const std::string& livery, std::string& why); // one for a picture
void* figBody(const Figure* f);                                        // the works' vehicle
std::vector<double> figCrew(const Figure* f);                          // its people, 18 numbers each (kern/yard.h Body::One)
struct FigBlown { double* d; const int32_t *n, *who; };                // (the block it is blown at by in the wind tunnel, how many of each, which part of the design each of its parts is: kern/windAlone.h)
void figReady(Figure* f, const FigBlown* w = nullptr);                 // that one, to be drawn from now on: its cabins lit, its paint, its own tree. w: it hangs in the wind tunnel
void figParked(Figure* f, struct Yard* Y, double dt);                  // the control check's: a frame on (kern/parked.h)
void figBlown(Figure* f, const FigBlown& w, double dt);                // the tunnel's
void figLamp(Figure* f, double hour, const double* mid);               // the hangar's key lamp laid into its paint, as it falls off from the vehicle's middle; before it is first drawn
Figure* figStand(const double* rows);                                  // what it stands on (kern/stands.h standRows), where it is in the hangar; null: nothing. Ready to be drawn
void figSoup(const Figure* f, const double* root, std::vector<float>& to); // its triangles and its people's, there: what throws the shadow on the floor
void figMoved(Figure* f, const std::map<int, std::vector<double>>& moved); // its parts where a held button has them (yardHost.h YardSays)
void figPadStand(Figure* f, const double* root, double turn);           // the same out in the World, on the launch pad: where it is, its swing arm turned (kern/padStand.h)
const void* figBuilt(const Figure* f);                                 // its vehicle as it was built, in the works' module
void figStands(Figure* f, const double* root);                         // where it is, 16
const float* figShape(const Figure* f, int& triangles, const uint8_t** how = nullptr);                // nine numbers each, in its own space: till the next call
double figPlaces(const Figure* f);                                     // a sum of where all that moves of the bench's is: another when something moved (tests)
bool figCoarse(const Figure* f);                                       // built quickly, a button being held
