// The other players' vehicles in the app: built and drawn like one's own (figure.cpp), moved by what they say (kern/others.h). On the website: src/peersK.js, src/remote.js.
#pragma once
#include <string>
struct Flying; struct Figure; struct Weather; struct OnePlace;
int othersScreens(Flying* F); // in the middle of the step: what the cockpit's screens show of them, and the map (kern/others.h otScreens)
void othersFrame(void* border, Flying* F, Figure* own, OnePlace* home, const Weather* W, double dt); // after the flight's step
void othersEnd(Figure* own, OnePlace* home);                                                         // before the flight ends
int othersMany(void* border); // how many fly in the session, oneself too; 0: in none
std::string othersSays();                                                                           // for the tests: [[who, x, y, z, its parts that are off, whether it's seen], ..]
