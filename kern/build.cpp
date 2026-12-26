// The stream workers' module (src/buildK.js hands it out; game/ARCHITECTURE.md): what they build a place with, in one memory with the ground it's
// built on. ground.cpp: heights, the roads' tiles and railways, what grows; layout.cpp: the baked ground's pieces; city.cpp: New York's buildings.
// One heap (mem.h): what one job gives back, the next one's, whoever's it is; one arena for the first two's jobs, emptied at each one's start.
// optimise: -O3
#define SHARED_HEAP
#ifdef __wasm__
inline void* operator new(__SIZE_TYPE__, void* p) noexcept { return p; }
#else
#include <new>
#endif
#include "ground.cpp"
#include "shapes.h"
namespace laid {
#include "layout.cpp"
#include "layoutPack.h"
}
namespace nyc {
#include "city.cpp"
}
#include "jobs.cpp"
