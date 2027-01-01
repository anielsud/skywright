// What of the ground reads the mirror's picture too (#874): in rain, low over a street, where it is paved, the squares of the new ground (sheets.h) mirror what stands over them, in the one picture the water has
// (waters.h reflect). That is drawn after they are laid out for the frame, so it hands them where it lies itself. A program of its own for it (squares_low.mat SQ_MIRROR), taken only by a flight in the rain
// (setup.h takes): a picture that isn't read costs the tablet as much as one that is. One a World
#pragma once
#include "pen.h"
#include "outputs.h"
namespace game {
static float PRESSED[4]; // (where your vehicle is, and how far round it the grass is pressed flat: round.h see, trees.h grass)
struct Mirrored {
  static constexpr int MOST = 8; u32 mi[MOST], was, none; i32 n; float lamp; bool off; u32 photo[2]; float photoR[4], photoK, gain, day[3], sun[4]; /* (the photograph in tiles round the camera, sheets.h close: what grows takes its colour from it, trees.h grass) */ // (whose instances; the picture they were given last; a blank one, till there is any; lamp: how much of the lamps is lit, as they have it; off: told there is nothing in it)
  void clear() { n = 0; was = none = 0; off = true; }
  void add(u32 i, u32 blank) { if (n >= MOST) return; mi[n++] = i; none = blank; was = 0; off = true; Kit::tex(i, par::squares_low::mirror, blank, NEAREST); Kit::put(i, par::squares_low::mirrorK, 0, 0, 0, 0); }
  // k: how much of it, its height in texels, its smallest size, twice the height it is mirrored at; row: waters.h. picture 0: there is none (and the blank one is on, so what it is drawn into can have the ground in it)
  void tell(u32 picture, const float* k = 0, const float row[3][4] = 0, double twice = 0) {
    namespace P = par::squares_low; if (!n || (!picture && off)) return; off = !picture;
    for (int i = 0; i < n; i++) { if (picture != was) Kit::tex(mi[i], P::mirror, picture ? picture : none, picture ? MIPS : NEAREST); if (off) { Kit::put(mi[i], P::mirrorK, 0, 0, 0, 0); continue; } Kit::put(mi[i], P::mirrorK, k[0], k[1], k[2], (float)twice); Kit::put4(mi[i], P::mirrorX, row[0]); Kit::put4(mi[i], P::mirrorY, row[1]); Kit::put4(mi[i], P::mirrorW, row[2]); }
    was = picture;
  }
};
OF_PLACE(Mirrored, theMirrored)
}
