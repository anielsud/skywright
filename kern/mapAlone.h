// The minimap where there is no page to see to it (the app): made for the flight's place, a little more of it built as it flies, and its sheet sent to the page in pieces (readouts.h). On the website src/maptiles.js and
// readoutsK.js do it. The cockpit's screens show it too (others.h otScreens)
//   maFrame   once a frame of a flight, after its step      maEnd   the flight is over
#pragma once
#include "outing.h"
namespace game { static struct { nature::Minimap* M; i32 no; } CHART; }
EX(maEnd) void maEnd() { AtHome h; if (game::CHART.M) nature::mmFree(game::CHART.M); game::CHART.M = 0; }
EX(maFrame) void maFrame(border::Border* B, Flying* F) {
  using namespace game; RoState* Z = (RoState*)F->going->with[game::Going::READ]; Making& W = theMaking(); nature::PlaceData* D = W.data; if (!Z || !D || (Z->pend[2] <= Z->pend[0] && ((int)F->going->due & RoState::HIDDEN) != 0)) return; AtHome h; nature::InLand s;
  if (!CHART.M) {
    float* core[2]; const double T = W.half / 2; for (int k = 0; k < 2; k++) { const int res = k ? 64 : 32, n = res * res * 16; areset(); double* P = anew<double>(n * 2); nature::mmPoints(T, res, P); core[k] = (float*)halloc(n * 4); for (int i = 0; i < n; i++) core[k][i] = (float)gridAt(P[i * 2], P[i * 2 + 1]); }
    double tint[3] = {0.36, 0.43, 0.24}; if (!D->spot.city) { nature::pdColour(D, 100, 0); memcpy(tint, D->out, 24); } // (the middle of the field, as the stored photograph has it painted: around.h arColours)
    double d[8 + 16] = {T, W.wl, MAPD.rwyLen > 0 ? MAPD.rwyLen : 1800, tint[0], tint[1], tint[2], 0, -200}; for (int k = 0; k < 4; k++) { const plan::Rect& r = plan::LEVEL[k]; const double q[4] = {r.x0, r.x1, r.z0, r.z1}; memcpy(d + 8 + k * 4, q, 32); } // (the two runways' x: src/world.js RUNWAYS)
    const i32 hex[3] = {(i32)W.wet[0], (i32)W.wet[1], (i32)W.wet[2]}; CHART.M = nature::mmNew(nature::pdLand(D), d, 2, 4, hex, core[0], core[1]); CHART.no++;
  }
  nature::Minimap* M = CHART.M; const Head& A = *(const Head*)F->d; if (nature::mmLook(M, A.xx, A.xz, A.vx, A.vz)) nature::mmRun(M, 1, 0); nature::mmView(M, A.xx, A.xz); if ((int)F->going->due & RoState::HIDDEN) return;
  i32 news[4]; memcpy(news, M->news, 16); nature::mmTaken(M); roSheet(*B, *Z, M->sheet, CHART.no, M->side, M->x0, M->z0, M->span, news);
}
