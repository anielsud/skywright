// Who is aboard a vehicle and at its controls (src/aboard.js): the g they feel, whether they are posed at all this frame and how finely, a rider's lean, tuck and foot, where the hands hold on, and
// where the eyes of whoever you look out of are. How a body takes all that is kern/folk/rig.h's, in the people's module (m_folk), a call for all of a vehicle's.
//
// Posing, from the camera of the frame before: a vehicle off screen, or past where its people are hidden, isn't posed at all (the pose waits where it was; margins all round, so it's posed again
// before it can be seen); one whose people are small on screen (under FAR_PX pixels a metre, a person under about 40 px tall; on Low under LOW_PX, about 70 px tall) is posed FAR_HZ times a second,
// each time with all the time since the last, and without the arms' search for their most comfortable angles (the hands stay exactly on the controls); otherwise NEAR_HZ times a second. Only our
// own cockpit views pose every frame: the hands on the controls fill the view there.
#pragma once
#include "craft.h"
#include "sitter.h"
namespace game {
#ifdef __wasm__
IMPORT(folk) void m_folk(Sitter* s, int n);
#else
extern "C" void m_folk(Sitter*, int);
__attribute__((weak)) void m_folk(Sitter*, int) {}
#endif
struct Aboard {
  static constexpr double FAR_PX = 25, LOW_PX = 40, FAR_HZ = 5, NEAR_HZ = 20;
  struct Hold { i32 node, part; V3 p; }; struct One { i32 node, bars, holds, hidden; Hold h[2]; }; // (nodes of the craft, -1: not kept; part: the node of the part the grip is on)
  // the page's, a drawn frame: the camera, if it's a perspective one (cam: the last that was); tall: the picture's height in pixels; low: the quality; inside: in the cockpit; its matrices
  struct Look { double persp; V3 at; double zoom, fov, tall, low, inside; double proj[16], view[16]; } look, cam;
  // the seat looked out of: whose (-1: nobody's head to follow), a rider's (it goes wherever their head does), the eye as it was settled and where theirs was then, how far g may move it; `live`: their rig in the vehicle
  struct Seat { double who, rides; V3 eye, rest; double most, live[16]; } seat;
  craft::Craft* C; One* S; Sitter* T; i32 n, on, lod, own, drawn, felt; double far, radius, wait; V3 v, f; // (on: near enough to show; lod: posed no more often than it shows; own: the player's; drawn: there's been a camera; felt: f is worked out)

  static V3 along(const double* m, V3 a) { return {m[0] * a.x + m[4] * a.y + m[8] * a.z, m[1] * a.x + m[5] * a.y + m[9] * a.z, m[2] * a.x + m[6] * a.y + m[10] * a.z}; } // (a matrix as three.js has it, a direction)
  static V3 undo(const M34& a, V3 p) { const double* m = a.m; const V3 X = {m[0], m[4], m[8]}, Y = {m[1], m[5], m[9]}, Z = {m[2], m[6], m[10]}, d = {p.x - m[3], p.y - m[7], p.z - m[11]}, yz = cross(Y, Z); const double k = 1 / dot(X, yz); return {dot(d, yz) * k, dot(d, cross(Z, X)) * k, dot(d, cross(X, Y)) * k}; }
  // a direction in the world as a frame has it, however it's scaled (a mirrored one's x is the other way)
  static V3 within(const M34& a, V3 g) { const double* m = a.m; const V3 X = {m[0], m[4], m[8]}, Y = {m[1], m[5], m[9]}, Z = {m[2], m[6], m[10]}; const double s = dot(X, cross(Y, Z)) < 0 ? -1 : 1; return {s * dot(unit(X), g), dot(unit(Y), g), dot(unit(Z), g)}; }
  double pixels() const { return cam.tall * (cam.zoom == 0 ? 1 : cam.zoom) / (2 * ftan(cam.fov * PI / 360)); } // (a metre's, a metre off)

  // The specific force on the vehicle (acceleration minus gravity, world frame, in g): (0, 1, 0) at rest on the ground or in level flight. From the change in velocity since the last frame, lightly
  // smoothed (contact forces chatter at 60 Hz)
  void feel(V3 now, double dt, bool dead) {
    if (!felt) { felt = 1; v = now; f = {0, 1, 0}; }
    if (dt > 1e-4 && dt < 0.25 && !dead) { V3 g = (now - v) * (1 / (dt * 9.81)); g.y += 1; if (dot(g, g) > 400) g = unit(g) * 20; /* (a crash's one-frame spike; the crew's spring caps it again) */ f = f + (g - f) * lo(1, dt * 20); }
    v = now;
  }
  // whether they're posed this frame, the vehicle's middle at p; coarse: how
  bool due(V3 p, double dt, bool& coarse) {
    coarse = false; wait = lod ? wait + dt : dt; if (!lod || !drawn) return true; const double d = len(p - cam.at); if (d * (cam.zoom != 0 ? 1 / cam.zoom : 1) * (cam.fov / 50) > far * 1.25) return false; // (hidden: near() shows them from far * 0.9)
    const double *a = cam.proj, *b = cam.view, r = radius * 1.3 + 4; double m[16]; for (int c = 0; c < 4; c++) for (int i = 0; i < 4; i++) m[c * 4 + i] = a[i] * b[c * 4] + a[4 + i] * b[c * 4 + 1] + a[8 + i] * b[c * 4 + 2] + a[12 + i] * b[c * 4 + 3];
    for (int k = 0; k < 6; k++) { const int i = k >> 1; const double s = k & 1 ? 1 : -1; const V3 N = {m[3] + s * m[i], m[7] + s * m[4 + i], m[11] + s * m[8 + i]}; if (dot(N, p) + m[15] + s * m[12 + i] < -r * len(N)) return false; }
    if (own && cam.inside != 0) return true; const double px = pixels() / hi(d - radius, 0.1); const bool small = px < (cam.low != 0 ? LOW_PX : FAR_PX); if (wait < 1 / (small ? FAR_HZ : NEAR_HZ)) return false; coarse = small; return true;
  }
  // a frame on: the vehicle at M, what's done with its controls (as rig.h step has them), h: its numbers, if it has them -> any of them moving
  int pose(const M34& M, const double c[5], const Head* h, double dt) {
    if (h) feel(V((*h), v), dt, h->dead != 0); bool coarse; if (!C || !due({M.m[3], M.m[7], M.m[11]}, dt, coarse)) return 0; int k = 0; Sitter* L = T + n; // (L: those told, side by side)
    for (int i = 0; i < n; i++) {
      const One& s = S[i]; T[i].did = 0; if (s.node < 0 || !C->N[s.node].act || s.hidden) continue; const M34& W = C->N[s.node].W; double* o = T[i].in; memset(o, 0, sizeof T[i].in); memcpy(o, c, 40);
      if (h) { const V3 g = within(times(M, W), f); o[I_FEELS] = 1; o[I_G] = g.x; o[I_G + 1] = g.y; o[I_G + 2] = g.z; }
      if (s.bars) { // a rider's part in it: hands on the grips, the extra lean into a turn, the tuck at speed, a foot down when stopped
        if (h && h->isBike != 0) { o[I_TIP] = h->bLean; o[I_LEAN] = clampd(h->bLean * 0.5, -0.45, 0.45); o[I_TUCK] = h->bTuck; o[I_SHIFT] = h->bShift; o[I_FOOT] = h->onGround != 0 ? 1 - clampd((ab(h->groundSpeed) - 0.4) / 1.2, 0, 1) : 0; }
        o[I_HOLDS] = s.holds > 0; for (int j = 0; j < s.holds; j++) { const Hold& q = s.h[j]; if (q.node < 0 || !C->N[q.node].act || (q.part >= 0 && C->N[q.part].is & craft::AWAY)) continue; const V3 a = undo(W, craft::on(C->N[q.node].W, q.p)); o[I_HAND + j] = 1; double* p = o + I_AT + j * 3; p[0] = a.x; p[1] = a.y; p[2] = a.z; } // (a grip no longer on this vehicle, its fork broken off: that hand lets go)
      }
      T[i].dt = wait; T[i].coarse = coarse; T[i].did = -1; L[k++] = T[i];
    }
    wait = 0; if (!k) return 0; m_folk(L, k); int moving = 0; for (int i = 0, j = 0; i < n; i++) if (T[i].did < 0) { T[i] = L[j++]; moving |= (int)T[i].did & 1; } return moving;
  }
  static M34 placeOf(const Head& h) { const Qt q = {h.qx, h.qy, h.qz, h.qw}; return poseOf(V(h, x) - rot(V(h, com), q), q); }
  int pose(const Vehicle& A, double stick, double dt) { const Head& h = A.h; const double c[5] = {h.pitch, h.roll, h.yaw, h.throttle, h.isCar != 0 ? Flight(const_cast<Vehicle&>(A)).steerAngle() * 2.6 : stick}; return pose(placeOf(h), c, &h, dt); }
  // a frame drawn, its middle at p -> near enough for its people and small pieces to show
  int near_(V3 p) { const double d = len(p - look.at) * (look.zoom != 0 ? 1 / look.zoom : 1) * (look.fov != 0 ? look.fov / 50 : 1); return on = d < far * (on ? 1.1 : 0.9); }
  // Where the seat's eye is now, in the vehicle's space: a rider's is their head's; a seated pilot or driver only sways a little with the g (their torso, not the head turning to look round, which the
  // stick drives), no further than `most`, so the canopy and panel never clip
  V3 eye() const {
    const int k = (int)seat.who; if (k < 0 || k >= n) return seat.eye; const Sitter& t = T[k]; const double* m = seat.live; if (seat.rides != 0) return along(m, t.eyes) + V3{m[12], m[13], m[14]} + seat.eye - seat.rest;
    const double l = len(t.swing); if (l < 1e-6) return seat.eye; return seat.eye + unit(along(m, t.swing)) * lo(l * hyp3(m[0], m[1], m[2]), seat.most);
  }
};
EX(abNew) Aboard* abNew(double far, double radius) { Aboard* A = (Aboard*)halloc(sizeof(Aboard)); memset((void*)A, 0, sizeof *A); A->far = far; A->radius = radius; A->on = 1; A->seat.who = -1; return A; }
EX(abEnd) void abEnd(Aboard* A) { hfree(A->S); hfree(A->T); hfree(A); }
// its people, n rows of 14: who, the node their seat is, whether they hold a bike's bars, how many grips they have; each grip's node, its part's, and where on it. C: what it's drawn by
EX(abCrew) void abCrew(Aboard* A, craft::Craft* C, const double* d, int n) {
  if (A->n != n || !A->S) { hfree(A->S); hfree(A->T); A->S = (Aboard::One*)halloc(n * sizeof(Aboard::One) + 8); A->T = (Sitter*)halloc(n * 2 * sizeof(Sitter) + 8); memset((void*)A->S, 0, n * sizeof(Aboard::One)); memset((void*)A->T, 0, n * 2 * sizeof(Sitter)); A->n = n; } // (T: a row each, then room for those told)
  A->C = C; for (int i = 0; i < n; i++, d += 14) { Aboard::One& s = A->S[i]; s.node = (i32)d[1]; s.bars = d[2] != 0; s.holds = (i32)d[3]; for (int j = 0; j < 2; j++) { const double* q = d + 4 + j * 5; s.h[j] = {(i32)q[0], (i32)q[1], get(q + 2)}; } A->T[i].folk = d[0]; A->T[i].dt = -1; } if (n) m_folk(A->T, n);
}
EX(abHide) void abHide(Aboard* A, int k, int hidden) { A->S[k].hidden = hidden; }
EX(abHow) void abHow(Aboard* A, int lod, int own) { A->lod = lod; A->own = own; }
EX(abAt) double* abAt(Aboard* A, int what) { return what == 0 ? &A->look.persp : what == 1 ? &A->seat.who : what == 2 ? (A->felt ? &A->f.x : 0) : &A->T[what - 3].did; }
EX(abNear) int abNear(Aboard* A, double x, double y, double z) { if (A->look.persp != 0) { A->cam = A->look; A->drawn = 1; } return A->near_({x, y, z}); }
// a frame on, by a vehicle's own numbers; or, one with none (the hangar's control check), by five and where it is, as three.js has it
EX(abPose) int abPose(Aboard* A, double* d, const i32* n, double stick, double dt) { areset(); return A->pose(vehicleAt(d, n), stick, dt); }
EX(abStand) int abStand(Aboard* A, const double* c, const double* m, double dt) { return A->pose(M34{{m[0], m[4], m[8], m[12], m[1], m[5], m[9], m[13], m[2], m[6], m[10], m[14]}}, c, 0, dt); }
}
