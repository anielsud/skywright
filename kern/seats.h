// The seats and where their eyes are (src/stations.js has the page's side: the crew figures, the meshes, the names' words): each seat's frame from where its figure sits, and
// once every eye has been settled against what's built round it (kern/build/views.h), which seat is the pilot's, what each is, and how near its camera may see.
#pragma once
#include "fmath.h"
#include "vec.h"
namespace game { namespace seats {
// the cube root as V8 has it (FreeBSD msun s_cbrt.c), of a number that isn't tiny
static double cubeRoot(double x) {
  if (x == 0 || !(x - x == 0)) return x; unsigned long long u; __builtin_memcpy(&u, &x, 8); const unsigned long long sign = u & 0x8000000000000000ull; u ^= sign; double ax; __builtin_memcpy(&ax, &u, 8);
  const unsigned long long first = (unsigned long long)((u32)(u >> 32) / 3 + 715094163) << 32; double t; __builtin_memcpy(&t, &first, 8);
  double r = (t * t) * (t / ax); t = t * ((1.87595182427177009643 + r * (-1.88497979543377169875 + r * 1.621429720105354466140)) + ((r * r) * r) * (-0.758397934778766047570 + r * 0.145996192886612446982));
  __builtin_memcpy(&u, &t, 8); u = (u + 0x80000000ull) & 0xffffffffc0000000ull; __builtin_memcpy(&t, &u, 8);
  const double s = t * t; r = ax / s; const double w = t + t; r = (r - t) / (w + r); t = t + t * r; return sign ? -t : t;
}
static V3 unitOf(V3 v) { const double l = sq(v.x * v.x + v.y * v.y + v.z * v.z); return v * (1 / (l == 0 || l != l ? 1 : l)); }
// a direction through a matrix (e: its sixteen, down the columns), made one long
static V3 way(const double* e, V3 v) { return unitOf({e[0] * v.x + e[4] * v.y + e[8] * v.z, e[1] * v.x + e[5] * v.y + e[9] * v.z, e[2] * v.x + e[6] * v.y + e[10] * v.z}); }
static V3 turned(V3 v, V3 axis, double angle) {
  const double h = angle / 2, s = fsin(h), qx = axis.x * s, qy = axis.y * s, qz = axis.z * s, qw = fcos(h), tx = 2 * (qy * v.z - qz * v.y), ty = 2 * (qz * v.x - qx * v.z), tz = 2 * (qx * v.y - qy * v.x);
  return {v.x + qw * tx + qy * tz - qz * ty, v.y + qw * ty + qz * tx - qx * tz, v.z + qw * tz + qx * ty - qy * tx};
}
// the turn that carries x, y, z onto right, up and back
static void turnOf(V3 X, V3 Y, V3 Z, double* q) {
  const double m11 = X.x, m21 = X.y, m31 = X.z, m12 = Y.x, m22 = Y.y, m32 = Y.z, m13 = Z.x, m23 = Z.y, m33 = Z.z, trace = m11 + m22 + m33;
  if (trace > 0) { const double s = 0.5 / sq(trace + 1.0); q[3] = 0.25 / s; q[0] = (m32 - m23) * s; q[1] = (m13 - m31) * s; q[2] = (m21 - m12) * s; }
  else if (m11 > m22 && m11 > m33) { const double s = 2.0 * sq(1.0 + m11 - m22 - m33); q[3] = (m32 - m23) / s; q[0] = 0.25 * s; q[1] = (m12 + m21) / s; q[2] = (m13 + m31) / s; }
  else if (m22 > m33) { const double s = 2.0 * sq(1.0 + m22 - m11 - m33); q[3] = (m13 - m31) / s; q[0] = (m12 + m21) / s; q[1] = 0.25 * s; q[2] = (m23 + m32) / s; }
  else { const double s = 2.0 * sq(1.0 + m33 - m11 - m22); q[3] = (m21 - m12) / s; q[0] = (m13 + m31) / s; q[1] = (m23 + m32) / s; q[2] = 0.25 * s; }
}
// a seat as it's asked: how (its figure's or part's matrix and an eye in it; AS_NOSE: no cockpit at all, a camera on top of the nose of a body whose box stands in place of the matrix)
enum { AS_SEATED, AS_NOSE, AS_RIDER, AS_GLASS }; struct Asked { double how, m[16], eye[3]; }; // (a rider looks down the road over the bars; from a glazed nose with no seat, ahead and down)
// its frame: eye, forward and up (the vehicle's space, mirrors and scale taken out), the turn, the seat's scale, the room to be cleared round the eye
struct Frame { double eye[3], fwd[3], up[3], q[4], s, clear0; };
static void seatPut(double* o, V3 v) { o[0] = v.x; o[1] = v.y; o[2] = v.z; }
static void frame(const Asked& a, Frame& f) {
  const double* m = a.m;
  if ((int)a.how == AS_NOSE) { const V3 lo_ = {m[0], m[1], m[2]}, hi_ = {m[3], m[4], m[5]}; seatPut(f.eye, {(lo_.x + hi_.x) / 2, hi_.y + 0.12, lo_.z + (hi_.z - lo_.z) * 0.22}); seatPut(f.fwd, {0, 0, -1}); seatPut(f.up, {0, 1, 0}); f.q[0] = f.q[1] = f.q[2] = 0; f.q[3] = 1; f.s = 1; }
  else {
    const double x = a.eye[0], y = a.eye[1], z = a.eye[2], w = 1 / (m[3] * x + m[7] * y + m[11] * z + m[15]);
    seatPut(f.eye, {(m[0] * x + m[4] * y + m[8] * z + m[12]) * w, (m[1] * x + m[5] * y + m[9] * z + m[13]) * w, (m[2] * x + m[6] * y + m[10] * z + m[14]) * w});
    V3 fwd = way(m, {0, 0, -1}); const V3 up0 = way(m, {0, 1, 0}), right = unitOf(cross(fwd, up0)); const double tilt = (int)a.how == AS_RIDER ? -0.36 : (int)a.how == AS_GLASS ? -0.26 : 0; if (tilt != 0) fwd = turned(fwd, right, tilt);
    const V3 up = unitOf(cross(right, fwd)); seatPut(f.fwd, fwd); seatPut(f.up, up); turnOf(right, up, {-fwd.x, -fwd.y, -fwd.z}, f.q);
    const double n11 = m[0], n12 = m[4], n13 = m[8], n21 = m[1], n22 = m[5], n23 = m[9], n31 = m[2], n32 = m[6], n33 = m[10];
    f.s = cubeRoot(ab(m[15] * (-n13 * n22 * n31 - n11 * n23 * n32 + n11 * n22 * n33 + n13 * n21 * n32 - n12 * n21 * n33 + n12 * n23 * n31)));
  }
  f.clear0 = lo(hi(0.07 * f.s, 0.035), 0.12);
}

// ---- what each seat is (the words: src/stations.js NAMES)
enum { CAPTAIN, DRIVER, ASTRONAUT, PILOT, HELM, RIDER, NOSE_CAMERA, MEDIC, PASSENGER, FIRST_OFFICER, CO_PILOT, BOMB_AIMER, TAIL_GUNNER, BELLY_GUNNER, NOSE_GUNNER, TOP_GUNNER, GUNNER, NAMES };
enum Kind { K_OTHER, K_AIRLINE, K_DRIVER, K_SPACE, K_HELI, K_BOAT }; // (a seat's kind: src/stations.js KINDS)
enum Role { R_OTHER, R_PILOT, R_CREW };
// a seat once settled. part: which of the vehicle's parts it's in (-1: none), glass: that's the greenhouse nose; clear: the room round its eye; s: the seat's scale
struct Seat { double part, role, kind, bike, noSeat, glass, eye[3], fwdZ, upY, clear, s; };
struct Named { double name, number, near, sway; }; // (number: 0 when it's the only one by that name; sway: how far the g may move its eye: no further than 40% of the room it was settled with (it is drawn from half as far), so the canopy and the panel never clip)
// -> which of them is the pilot's. z0, z1: how far the vehicle reaches along itself
static int name(const Seat* S, int n, Named* out, double z0, double z1) {
  if (!n) return -1;
  int lead = -1; for (int i = 0; i < n; i++) if ((int)S[i].role == R_PILOT && S[i].noSeat == 0 && S[i].fwdZ < -0.7 && S[i].upY > 0.5) { lead = i; break; }
  if (lead < 0) for (int i = 0; i < n; i++) if ((int)S[i].role == R_PILOT && S[i].noSeat == 0) { lead = i; break; }
  if (lead < 0) lead = 0;
  if ((int)S[lead].kind == K_AIRLINE) { int count = 0, left = -1; for (int i = 0; i < n; i++) if (S[i].part == S[lead].part && (int)S[i].role == R_PILOT) { count++; if (left < 0 || S[i].eye[0] < S[left].eye[0]) left = i; } if (count > 1) lead = left; } // (the captain sits on the left)
  const Seat L = S[lead]; const double length = z1 - z0;
  for (int i = 0; i < n; i++) {
    const Seat& s = S[i]; const int kind = (int)s.kind, role = (int)s.role; int k;
    if (i == lead) k = s.bike != 0 ? RIDER : kind == K_AIRLINE ? CAPTAIN : kind == K_DRIVER ? DRIVER : kind == K_SPACE ? ASTRONAUT : kind == K_HELI ? PILOT : kind == K_BOAT ? HELM : s.noSeat != 0 && s.part < 0 ? NOSE_CAMERA : PILOT;
    else {
      const double dx = s.eye[0] - L.eye[0], dy = s.eye[1] - L.eye[1], dz = s.eye[2] - L.eye[2];
      if (s.part == L.part) k = role == R_CREW ? (kind == K_HELI ? MEDIC : PASSENGER) : kind == K_AIRLINE ? FIRST_OFFICER : CO_PILOT;
      else if (s.glass != 0) k = BOMB_AIMER;
      else if (kind == K_DRIVER) k = s.bike != 0 ? RIDER : PASSENGER;
      else if (s.fwdZ > 0.5) k = TAIL_GUNNER;
      else if (s.upY < -0.3 || dy < -0.8) k = BELLY_GUNNER;
      else if (ab(dz) < 1.5 && ab(dx) > 0.8 && ab(dy) < 0.6) k = role == R_CREW ? PASSENGER : CO_PILOT;
      else if (dz < -1) k = NOSE_GUNNER;
      else if (s.eye[2] > z1 - length * 0.2) k = TAIL_GUNNER;
      else if (dz > 1) k = TOP_GUNNER;
      else k = GUNNER;
    }
    out[i].name = k;
  }
  int count[NAMES] = {0}, at[NAMES] = {0}; for (int i = 0; i < n; i++) count[(int)out[i].name]++;
  for (int i = 0; i < n; i++) { const int k = (int)out[i].name; out[i].number = count[k] > 1 ? ++at[k] : 0; out[i].near = lo(hi(S[i].clear * 0.5, 0.02), 0.2); out[i].sway = lo(0.05 * S[i].s, 0.4 * S[i].clear); }
  return lead;
}
} }

// in: seats::Asked[n] -> seats::Frame[n]
EX(seatFrames) double* seatFrames(const double* in, int n) { using namespace game::seats; Frame* F = anew<Frame>(n + 1); for (int i = 0; i < n; i++) frame(((const Asked*)in)[i], F[i]); return (double*)F; }
// in: seats::Seat[n] -> [the pilot's, then seats::Named[n]]
EX(seatNames) double* seatNames(const double* in, int n, double z0, double z1) { using namespace game::seats; double* o = anew<double>(1 + n * 4); o[0] = name((const Seat*)in, n, (Named*)(o + 1), z0, z1); return o; }
