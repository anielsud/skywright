// The run of the game in the app: from what the page asks for (kern/border.h: Run) to a flight stepped every frame. On the website src/runK.js does this; the order is the same:
//   what C++ says is to be done (kern/run.h Sortie::Job), the frame's tick, what that brings, the flight's step (kern/step.h), its picture's numbers, the loading screen let go
// Everything decided is decided in kern/. Here: the place's files asked for and its World made (a few ms of it a frame), a flight begun and ended (kern/outing.h), and the words between.
// Nothing Android's in here: game.cpp draws what comes of it, and run_test.cpp flies it on a Mac.
#pragma once
#include <string>
struct Show; struct Stage; struct Weather; struct Fx; struct OnePlace; struct PlaceData; struct Place; struct Kit;
struct Flying;
struct Ran { // (what there is to draw)
    int state = 0, tier = 2, level = 0; bool shadows = true, flying = false, made = false, gone = false; // (state: kern/run.h HANGAR ..; flying: a flight was stepped, or stands paused; made, gone: a World has just come, is about to go: its layers with it)
    OnePlace* home = nullptr; Place* place = nullptr; const double *eye = nullptr, *head = nullptr, *made_ = nullptr; Weather* weather = nullptr; double t = 0; double ratio = 1; // (eye: cameras.h Eye::Out; head: flight.h HEAD; made_: place.h plSay)
};
void runMake(void* border, const char* parts, unsigned bytes);  // the parts' file (parts.mjs). Once
const Ran& runFrame(double now, double aspect, int busy);       // now: ms. aspect: the window's. busy: how much of the paint isn't ready yet. Before the frame is drawn
const double* runPicture(const double* P, double reach);        // how the picture is taken through lens P (picture.h Out); 0: no flight
void runLeft();                                                 // what Ran::gone spoke of has been let go of: the World may go
std::string runSays();
extern void (*runDraws)(const Ran&, bool making);               // a World made (its layers can be), or about to go (they must)
