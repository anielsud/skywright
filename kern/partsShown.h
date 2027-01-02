// New York's placed parts and what is written on their signs, as a layer (setup.h, show.h; what is drawn, and how: partsDraw.h, boards.h; the page's side: src/gfx/layers/parts.js). Of the session: the
// squares they stand on are. The lamps' glow is the street lamps' (stood.h LAMPS).
#pragma once
#include "partsDraw.h"
#include "squareStream.h"
#include "stood.h"
namespace game { namespace partsShown {
// how much farther than Low a quality sees each part, how far off a part still throws a shadow (m), how far lamps are seen lit (m), how far off a big sign is lettered (m)
static constexpr double SEE[quality::TIERS][4] = {{1, 0, 1500, 350}, {1.3, 160, 2000, 450}, {1.7, 260, 2600, 600}, {2.3, 400, 3200, 800}};
// L: what the signs are lettered from (src/signText.js letters()), 0: no signs here
static PartsDraw* open(Stage* S, const Soil* of, const float* L) { PartsDraw* D = pdNew(); D->stage = S; D->soil = of; if (L) pdLetters(D, L); return D; }
static void frame(PartsDraw& D, bool on, const double* eye, double clock) {
  const Stage& S = *D.stage; const Soil& s = *D.soil; const WeatherNums* w = skyOf(&s); const stood::Lamp& P = stood::LAMPS[0]; const double* R = SEE[S.in.tier < 0 ? 0 : (int)S.in.tier]; const double lit = w ? w->lampsOn : 0; PartsDraw::Feed& f = D.now;
  f.x = eye[0]; f.y = eye[1]; f.z = eye[2]; f.clock = clock; f.lamps = lit; f.see = R[0]; f.shade = D.casts ? R[1] : 0; f.glow = SQS.R.parts > SQS.R.far ? SQS.R.parts : R[2]; /* (a place that is no city: placeRest.h LIT) */ f.read = R[3]; f.on = on;
  f.pts[0] = (float)(P.size * S.out.pts); f.pts[1] = !P.sharp; f.pts[2] = (float)(w && w->dark > 0.6 ? 1 : lit); f.pts[3] = P.haze; f.pts2[0] = (float)(s.high / 2); f.pts2[1] = (float)s.ratio; f.pts2[2] = P.dim; memcpy(f.col, P.rgb, 12); f.map[0] = S.pic(pic::glow); f.map[1] = S.read(pic::glow); f.grit[0] = S.pic(pic::partgrit); f.grit[1] = S.read(pic::partgrit); f.text = D.signs.L.cap > 0 ? S.pic(pic::signs_text) : 0; D.frame();
}
}
// (tests: the numbers of a quality)
EX(pdSee) const double* pdSee(int tier) { return partsShown::SEE[tier]; }
}
