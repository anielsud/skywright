// The picture on the hangar's floor (kern/rooms.h roomPaint): its paint and the light on it. The light is the same C++ as on the website (kern/pixel.cpp, kern/hangar.h hgFloor); what it is worked out of,
// the lamps' pools, the dark along the walls and under things, the painted lines, src/hangarEnv.js draws on canvases. Here they are filled in by hand: the same places and colours, but no words
// ("BUILD BAY 1") and no tyre marks.
#pragma once
#include <stdint.h>
#include <vector>
struct Hall {
    int w = 0, h = 0; std::vector<uint8_t> px; double ms = 0; // (red, green, blue, 255)
    // tier: its size; hour: the hangar's; foot: the dark under the vehicle (six numbers, kern/hangar.h footing), or none; soup: its triangles as it stands (nine numbers each, times root)
    void paint(int tier, double hour, const double* foot, const float* soup, int triangles, const double* root);
};
