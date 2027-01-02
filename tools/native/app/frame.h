// What the app's frame (frame.cpp) and the game in it (game.cpp) know of each other.
#pragma once
#include <android/asset_manager.h>
#include <functional>
#include <stdint.h>
#include <string>
#include <vector>
struct Touch { int id, what; float x, y; double t; }; // (what: 0 down, 1 moved, 2 up, 3 taken away; in the window's pixels; t: ms, the frames' clock)
struct Frame { double dt, t, now; int w, h, pw, ph; const Touch* touches; int nTouches; const double* in; double* out; bool draw; uint32_t windows; }; // (s; now: ms, the clock everything else goes by; w, h: the window's pixels, pw, ph: the picture's, stretched over it; in: the page's numbers, as it last left them, out: the ones it reads, NUMBERS each; windows: how many there have been)
static const int NUMBERS = 64;
void gameMake(AAssetManager* files);  // there is a core now, and nothing in it
bool gameFrame(const Frame& f);       // before sg_frame, on its thread. draw: the core will draw this one -> false: nothing moved in the hangar, no sg_frame: the picture stays
bool gameHolds();                     // nobody can see the picture (the splash, the loading screen) and some of its shaders are still being made: it isn't drawn yet, or it would stand still till they are
bool gameWhole();                     // the hangar has been drawn with all its shaders and pictures: the page's cover may go
uint32_t gameIdle();                  // frames since that weren't, on end
void gameEvent(uint32_t op, const uint8_t* p, uint32_t bytes); // what the core tells (skygfx.h SG_EV_*)
std::string gameSays();               // for the log
double gameShare();                   // how many of the picture's pixels one of the window's is to be (1: as many as it has)
void* gameBorder();                   // the border to the page (kern/border.h), from the start
// files of the site (store_app.cpp, store.h)
extern "C" void fileAsk(uint32_t id, const char* path, double urgency); // (the game calls it: kern/placeFiles.h) the answer comes later, to placeFile. A higher urgency comes first
void placeFile(uint32_t id, int state, const uint8_t* p, uint32_t n); // on the game's thread. state: 0 came (its bytes), 1 gone (the site has no such file), 2 failed (why, as text)
void fileGet(const char* path, double urgency, std::function<void(int state, std::vector<uint8_t>&& bytes)> done); // the same for the app's own C++: done is called on the game's thread
void filesAfresh(); void filesComing(double& in, double& all);      // (bytes) what the game has waited for since filesAfresh, and how much of it has come
uint32_t gameShaders();               // the drawing programs the driver has made or taken from its file, since the start
void filesDeliver();                                                // the frame's, once a frame
