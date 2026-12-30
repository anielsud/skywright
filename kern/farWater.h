// What of the land past the core (outer.h) the water (waters.h) and the far land (farland.h) are drawn by: the sea floor round the camera and the squares that are dry or drawn already, each as it last was whole.
// Read where it lies, whichever module it is of: all are in the one memory
#pragma once
// which of the water shows, a bit each, as both who draws it (waters.h Sea) and who asks for it (src/gfx/layers/water.js, the app's game.cpp) have them: the plane, the core's shore, the lakes, the squares' own
enum SeaPart { SEA_PLANE = 1, SEA_SHORE = 2, SEA_LAKES = 4, SEA_SQUARES = 8 };
struct FarWater {
  const unsigned short* sea; double x, z, span; int side, seaVer; // (the ground over the water's level, half floats: its corner, how wide it is, m, and in texels; how often it was made: 0, not yet)
  const unsigned char* mask; double T; int i, j, M, maskVer; // (a byte a square of the tiles' grid, T m a side; its corner's square, how many a side)
};
