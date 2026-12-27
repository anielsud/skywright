// When each picture of a flight is to be on the screen. Shown as soon as it is done, a picture that took the GPU 25 ms and the next that took 45 move the world by the same step at uneven times: at speed,
// close to houses, that looks like pictures out of order. So each is shown a fixed while after the refresh it was begun at (what its world's clock went by), a while nearly all are done within.
//   steps    refreshes from the one to the other, MIN..MAX. One more once too many came late; one fewer after a long run that would have been in time with it, and not soon again if that turns out wrong
//   MAX      the window has three buffers or so: a picture that waits longer keeps the next from being drawn
// All in ms of the frames' clock.
#pragma once
#include <algorithm>
#include <cmath>
#include <stdint.h>
struct Rhythm {
    static constexpr double START = 50, MOST = 68, LATCH = 1.25; static constexpr int MIN = 2, LOOK = 60, CALM = 400; /* (LATCH: refreshes before it is seen that a picture has to be done, for the screen to take it) */
    double every = 1000 / 60.0; int steps = 0, seen = 0, late = 0, calm = 0, rest = CALM; uint32_t frame = 0; bool lowered = false;
    int most() const { return std::max(MIN, int(MOST / every)); }
    /* what Android says of the screen (not the least gap between two of its calls: the odd one comes 1 or 5 ms after another) */
    void refresh(double ms) { if (!(ms > 2 && ms < 100) || (steps && std::abs(ms - every) < 0.1)) return; every = ms; seen = late = calm = 0; steps = std::min(most(), std::max(MIN, int(std::ceil(START / every)))); }
    /* when the picture begun at ms is to be shown: half a refresh early, so that the one meant takes it whatever the clocks' last digits */
    double show(double ms) const { return ms + (steps - 0.5) * every; }
    /* one that has been: done (-1: not known) and shown (-1: not told) ms after its own refresh */
    void was(double done, double shown) {
        const bool slow = shown >= 0 ? shown > (steps + 0.5) * every : done > (steps - LATCH) * every; const bool spare = done >= 0 && done <= (steps - 1 - LATCH) * every; seen++; late += slow;
        calm = spare ? calm + 1 : std::max(0, calm - 25);
        if (late * 10 > LOOK) { if (steps < most()) { steps++; if (lowered) rest = std::min(rest * 2, CALM * 16); lowered = false; } seen = late = calm = 0; }
        else if (seen >= LOOK) seen = late = 0;
        if (calm >= rest && steps > MIN) { steps--; calm = seen = late = 0; lowered = true; }
    }
};
