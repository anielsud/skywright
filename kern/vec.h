// Points, turns and the sums done with them, in double precision: what flies, walks and sits is worked out in these.
#pragma once
#include "mem.h"
#include "fmath.h"
// (a struct listed once, by name: its numbers, and what they are called)
#define F3(X, a) X(a##x) X(a##y) X(a##z)
#define D_(n) double n;
#define S_(n) #n " "
namespace game {
static const double PI = 3.141592653589793;
struct V3 { double x, y, z; };
static inline V3 v3(double x, double y, double z) { return {x, y, z}; }
static inline V3 operator+(V3 a, V3 b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
static inline V3 operator-(V3 a, V3 b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
static inline V3 operator*(V3 a, double s) { return {a.x * s, a.y * s, a.z * s}; }
static inline double dot(V3 a, V3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline V3 cross(V3 a, V3 b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
static inline double len(V3 a) { return sq(dot(a, a)); }
static inline V3 unit(V3 a) { double l = len(a); return a * (1 / (l == 0 ? 1 : l)); }
struct Qt { double x, y, z, w; };
static inline V3 rot(V3 v, Qt q) { const double tx = 2 * (q.y * v.z - q.z * v.y), ty = 2 * (q.z * v.x - q.x * v.z), tz = 2 * (q.x * v.y - q.y * v.x); return {v.x + q.w * tx + q.y * tz - q.z * ty, v.y + q.w * ty + q.z * tx - q.x * tz, v.z + q.w * tz + q.x * ty - q.y * tx}; }
static inline Qt inv(Qt q) { return {-q.x, -q.y, -q.z, q.w}; }
static inline Qt mul(Qt a, Qt b) { return {a.x * b.w + a.w * b.x + a.y * b.z - a.z * b.y, a.y * b.w + a.w * b.y + a.z * b.x - a.x * b.z, a.z * b.w + a.w * b.z + a.x * b.y - a.y * b.x, a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z}; }
static inline Qt turnAbout(V3 a, double t) { const double s = fsin(t / 2); return {a.x * s, a.y * s, a.z * s, fcos(t / 2)}; }
static inline double sgn(double x) { return x > 0 ? 1 : x < 0 ? -1 : 0; }
static inline double mix(double a, double b, double t) { return a + (b - a) * t; }
static inline double cl1(double x) { return clampd(x, -1, 1); }
static inline V3 get(const double* p) { return {p[0], p[1], p[2]}; }
static Qt turnOf(V3 X, V3 Y, V3 Z) { // (a frame's rotation)
  const double t = X.x + Y.y + Z.z; if (t > 0) { const double s = 0.5 / sq(t + 1); return {(Y.z - Z.y) * s, (Z.x - X.z) * s, (X.y - Y.x) * s, 0.25 / s}; }
  if (X.x > Y.y && X.x > Z.z) { const double s = 2 * sq(1 + X.x - Y.y - Z.z); return {0.25 * s, (Y.x + X.y) / s, (Z.x + X.z) / s, (Y.z - Z.y) / s}; }
  if (Y.y > Z.z) { const double s = 2 * sq(1 + Y.y - X.x - Z.z); return {(Y.x + X.y) / s, 0.25 * s, (Z.y + Y.z) / s, (Z.x - X.z) / s}; } const double s = 2 * sq(1 + Z.z - X.x - Y.y); return {(Z.x + X.z) / s, (Z.y + Y.z) / s, 0.25 * s, (X.y - Y.x) / s};
}
static Qt basis(V3 y, V3 x) { const V3 Y = unit(y); V3 X = x + Y * -dot(x, Y); if (dot(X, X) < 1e-8) X = V3{1, 0, 0} + Y * -Y.x; X = unit(X); return turnOf(X, Y, cross(X, Y)); }
// a person's bones (kern/folk/rig.h): the order their places and turns are in
enum { B_HIPS, B_SPINE, B_HEAD, B_UARMR, B_FARMR, B_UARML, B_FARML, B_THIGHR, B_SHINR, B_THIGHL, B_SHINL, B_PEDR = 13, B_PEDL, B_HANDR = 16, B_HANDL, NBONE };
}
