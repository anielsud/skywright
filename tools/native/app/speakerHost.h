// What the app hears with (speakerHost.cpp): the game's mixer (kern/speaker.cpp) playing straight to Android, on a thread of the system's own. No browser in between.
#pragma once
#include <string>
void soundTell(const float* m, int n);     // a message for it (speaker.cpp Post), from any thread
void soundOpen(const std::string& names);  // the page wants sound: every recording by its number, a space between them ("": none). Once; again: nothing
void soundFront(bool on);                  // the app is in front, or not: then nothing plays
bool soundReady();                         // every recording has been opened, or can't be
std::string soundSays();                   // for the tests, JSON
