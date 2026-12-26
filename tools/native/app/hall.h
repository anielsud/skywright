// The picture on the hangar's floor (kern/rooms.h roomPaint): its paint and the light on it. The light is the same C++ as on the website (kern/pixel.cpp, kern/hangar.h hgFloor); what it is worked out of,
// the lamps' pools, the dark along the walls and under things, the painted lines, src/hangarEnv.js draws on canvases. Here they are filled in by hand: the same places and colours, but no words
// ("BUILD BAY 1") and no tyre marks.
// Painted on a thread of its own (a big one takes a good part of a second); what is asked of the game's C++ is asked before, on the frame's.
#pragma once
#include <stdint.h>
#include <condition_variable>
#include <mutex>
#include <thread>
#include <vector>
struct Hall {
    int w = 0, h = 0; std::vector<uint8_t> px; double ms = 0; // (red, green, blue, 255; as it lies when came() said so)
    // begun. tier: its size; hour: the hangar's; foot: the dark under the vehicle (six numbers, kern/hangar.h footing), or 0; soup: its triangles (nine numbers each, times root: 16). One asked for while another is painted: the last of them is, next
    void ask(int tier, double hour, const double* foot, const float* soup, int triangles, const double* root);
    bool came(); // there is a new one, once
private:
    struct Job { int tier = 0; bool stood = false; double hour = 0, foot[6] = {}, root[16] = {}, day[48] = {}, sun[19] = {}, beam[3] = {}; std::vector<double> feet, lamps; std::vector<float> soup; };
    Job next; bool due = false, made = false, begun = false; std::mutex lock; std::condition_variable told; std::vector<uint8_t> out; int ow = 0, oh = 0; void paint(const Job& j);
};
