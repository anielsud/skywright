// What a place's buildings are drawn by each frame, from what its World has told (scene.h Soil): the city (cityDraw.h), the towns' houses (homes.h), the railways and the river (tracks.h). What
// is drawn is the World's own and stays as long as it does, its meshes in the renderer; a layer (setup.h) only has it drawn, and a layer made again on the same World draws what is there.
#pragma once
#include "stood.h"
#include "cityDraw.h"
#include "homes.h"
#include "tracks.h"
namespace game { namespace towns {
enum { UPLOAD = 6 << 20 }; // (bytes of meshes a frame at most)
static constexpr double PIECES = 250, LEVELS = 1000; // (m: a city cell's pieces are drawn on their own within; a town's walls are cut into their cells within)
enum { NO_RELIEF = 1, UNRANKED = 2, NO_HIDING = 4 }; // (switches of the tools: v[1])
// the walls' pictures and what they are of, as a layer is made
static void of(Walled& H, Stage* S, Soil* s) { H.S = S; H.of = s; memcpy(H.pic, S->wall[(int)S->in.tier < 0 ? 0 : (int)S->in.tier].pic, sizeof H.pic); }
static void hour(const Walled& H, double glow, double* o) { facade::hour(skyOf(H.of), (int)H.of->folk, H.of->awnings, glow, o); }
static void tables(Walled& H) { H.S->wall[(int)H.S->in.tier < 0 ? 0 : (int)H.S->in.tier].sync(H, (const Wreck*)(uptr)H.of->wreck); }
// v: shown at all; the switches; how far it is seen
static void homes(Homes& H, const double* v, const double* eye, bool drawn) {
  double a[Homes::A_N] = {eye[0], eye[2], v[0], (double)!((int)v[1] & UNRANKED), v[2], LEVELS, UPLOAD}; const WeatherNums* w = skyOf(H.of); hour(H, w ? 3.5 * w->windows : 0, a + Homes::A_HOUR); H.frame(a, drawn); if (drawn) tables(H);
}
// v: which of it is shown (cityDraw.h S_CITY ..); the switches; how far the far city has sunk. What stands behind tall buildings isn't drawn while the camera is within 150 m of the ground: looked for within 1 km, by 64 of them, 40,000 corners
static void city(City& H, const double* v, const double* eye, bool drawn) {
  const int no = (int)v[1]; double y = 0; if (drawn && !(no & NO_HIDING) && H.of->home) { OnePlace* const was = placeNow(); turnTo((OnePlace*)(uptr)H.of->home); y = sampleGrid(GND, eye[0], eye[2]); turnTo(was); }
  double a[City::A_N] = {eye[0], eye[1], eye[2], y, v[0], (double)(!(no & NO_RELIEF) | !(no & UNRANKED) << 1), PIECES, v[2], UPLOAD, (double)!(no & NO_HIDING), 1000, 64, 40000, 150}; hour(H, 1.6 * facade::lit(skyOf(H.of)), a + City::A_HOUR); H.frame(a, drawn); if (drawn) tables(H);
}
// v: shown. Where the baked streets are drawn they have rails of their own: their window, as this frame's chunks left it (none till the first of them is)
static void rails(Tracks& T, const double* v, const double* eye, bool drawn) {
  double a[7] = {eye[0], eye[2], v[0], 0, 0, 0, 0}; Stream* s = (Stream*)(uptr)T.of->stream; const bool in = s && s->ver, f = in && s->squared(); if (f) s->fineWindow(); if (in) { const double m = f ? FINE_M : s->S; a[3] = (f ? s->fx : s->wx) * m; a[4] = (f ? s->fz : s->wz) * m; a[5] = m; a[6] = f ? FINE_N : WIN_N; } /* (finer cells where there is new ground, stream.h) */ T.begin(); T.frame(a, in ? f ? s->fine : s->bits : 0, in ? f ? (int)FINE_U : WIN_U : 0, drawn);
}
// the river, a ribbon of this colour; its ripples drift downstream (drawn upright: v is turned)
static void river(River& r, Stage* S, Soil* s, const Given& f, u32 rgb) {
  r.of = s; float c[5] = {0, 0, 0, 0, 0.3f}, b[6]; stood::rgb(c, rgb); auto at = [](double p) { return (const float*)(uptr)p; }; const float* B = at(f.box); for (int k = 0; k < 3; k++) { b[k] = B[k] - 1; b[3 + k] = B[3 + k] + 1; }
  const i32 n[3] = {(i32)f.corners, (i32)f.indices, f.wide != 0 ? 4 : 2}; r.make(n, at(f.pos), at(f.nor), at(f.uv), at(f.ix), b, UNIT, c, S->pic(pic::ripples), S->read(pic::ripples));
}
static void river(River& r, bool on) { const WeatherNums* w = skyOf(r.of); const float t[4] = {1, -1, 0, (float)((w ? w->t : 0) * 0.06)}; r.begin(); r.frame(on, t); }
} }
