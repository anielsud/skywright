// Where a car or bike that starts "On the road" stands (src/landStart.js is the page's side): a straight, level stretch of a mapped road (no bridge, none in a tunnel, on the airfield or across a
// stunt site), as near as may be to the place's hint, in the right-hand lane, facing along it. In the new roads' squares (kern/ways.h) it is one of their own lanes, looked for from the hint, or
// from the old road's spot where that turns out to lie in one: as soon as the lanes there are in; till then the old spot, asked again (ways.h start, through src/squares.js startNear).
#pragma once
#include "woods.h"
#include "ways.h"
#include "row.h"
namespace game { namespace onroad {
enum { BRIDGE = 1, TUNNEL = 2 }; // (kern/placeData.h Ways)
struct Net { const float *x, *z, *y; const u32* start; const u16* count; const u8 *cls, *width, *flags; i32 n; }; // (the place's mapped roads: kern/placeData.h Ways; y: a way's first NaN: its heights aren't baked)
struct Cut { double x, z, c, s, hx, hz; }; // (a stunt site's closed road: src/stuntPark.js inStuntCut)
struct Spot { double x, z, fx, fz, lane, d; i32 squares, ok; };
struct P2 { double x, z; };
static const double STEP = 5, STRAIGHT = 0.12, LEVEL = 0.07; static const int SIDE = 7; // (m between the points of a road looked at; the most it turns and climbs over SIDE of them either way)
static bool inTunnel(const Net& R, double x, double z) {
  for (int k = 0; k < R.n; k++) if (R.flags[k] & TUNNEL) { const float *X = R.x + R.start[k], *Z = R.z + R.start[k]; const double w = R.width[k] / 4.0 + 10; for (int i = 0; i + 1 < R.count[k]; i++) { const double ax = X[i], az = Z[i], dx = X[i + 1] - ax, dz = Z[i + 1] - az, l = dx * dx + dz * dz, t = clampd(((x - ax) * dx + (z - az) * dz) / (l == 0 ? 1 : l), 0, 1); if (hyp2(ax + dx * t - x, az + dz * t - z) < w) return true; } }
  return false;
}
static Spot find(const Net& R, double hx, double hz, double lim, int most, const Cut* cut, int nCut, double water) {
  Spot S = {hx, hz, 0, -1, 0, 0, 1, 1}; if (squares::brings(2, hx, hz) && !squares::country(hx, hz)) return S; /* (a place that is no city: the spot it always was, straight and level, on the same road) */ S.ok = S.squares = 0; double width = 0; Row<P2> P = {}; /* (on the heap: a chunk of the layout may be put in as a height is asked) */ const double turn = fcos(STRAIGHT);
  for (int k = 0; k < R.n; k++) {
    if (R.flags[k] & (BRIDGE | TUNNEL) || R.cls[k] > most) continue; const float *X = R.x + R.start[k], *Z = R.z + R.start[k]; if (R.y[R.start[k]] == R.y[R.start[k]]) continue;
    P.n = 0; for (int i = 0; i + 1 < R.count[k]; i++) { const double ax = X[i], az = Z[i], bx = X[i + 1], bz = Z[i + 1]; const int n = (int)hi(1, __builtin_ceil(hyp2(bx - ax, bz - az) / STEP)); for (int q = 0; q < n; q++) P.push({ax + (bx - ax) * q / n, az + (bz - az) * q / n}); }
    for (int i = SIDE; i + SIDE < P.n; i++) {
      const double x = P.p[i].x, z = P.p[i].z, d = hyp2(x - hx, z - hz); if (S.ok && d >= S.d) continue; if (ab(x) > lim || ab(z) > lim || (x > -400 && x < 600 && ab(z) < 1300)) continue;
      bool shut = false; for (int q = 0; q < nCut && !shut; q++) { const Cut& c = cut[q]; const double ex = x - c.x, ez = z - c.z; shut = ab(ex * c.c - ez * c.s) < c.hx && ab(ex * c.s + ez * c.c) < c.hz; } if (shut) continue;
      const P2 a = P.p[i - SIDE], b = P.p[i + SIDE]; const double ux = x - a.x, uz = z - a.z, vx = b.x - x, vz = b.z - z, l1 = hyp2(ux, uz), l2 = hyp2(vx, vz); if (l1 < 25 || l2 < 25 || (ux * vx + uz * vz) / (l1 * l2) < turn) continue;
      const double h0 = woods::heightAt(a.x, a.z), h1 = woods::heightAt(b.x, b.z), h = woods::heightAt(x, z); if (ab(h1 - h0) / (l1 + l2) > LEVEL || h < water + 0.6 || inTunnel(R, x, z)) continue;
      S = {x, z, (ux + vx) / (l1 + l2), (uz + vz) / (l1 + l2), 0, d, 0, 1}; width = R.width[k] / 4.0;
    }
  }
  hfree(P.p); if (!S.ok) return S; const double l = hyp2(S.fx, S.fz); S.fx /= l; S.fz /= l; S.lane = lo(3, width / 4); S.x -= S.fz * S.lane; S.z += S.fx * S.lane; if (squares::brings(2, S.x, S.z) && !squares::country(S.x, S.z)) { S.squares = 1; S.lane = 0; } return S;
}
} }
// p: the roads' lists (Net's, in order); a: the hint (x, z), half the ground's side less its margin, the water; n: how many roads, the highest class, stunt cuts. -> 1: at o x, z, the way it faces
// (x, z), the lane's distance from the road's middle, how far from the hint, 1 in the new roads' squares (ask ways.h start)
EX(rsFind) int rsFind(const iptr* p, const double* a, const i32* n, const game::onroad::Cut* cut, double* o) {
  using namespace game::onroad; const Net R = {(const float*)p[0], (const float*)p[1], (const float*)p[2], (const u32*)p[3], (const u16*)p[4], (const u8*)p[5], (const u8*)p[6], (const u8*)p[7], n[0]}; const Spot S = find(R, a[0], a[1], a[2], n[1], cut, n[2], a[3]);
  o[0] = S.x; o[1] = S.z; o[2] = S.fx; o[3] = S.fz; o[4] = S.lane; o[5] = S.d; o[6] = S.squares; return S.ok;
}
