// A camera that goes round something: dragged round it (one finger, the left button), nearer and further (two fingers, the wheel, the middle button), its middle moved across the screen (two fingers, the right
// button, or the left with Ctrl, Shift or the Apple key), and gliding to rest. What it did is there at once; frame() glides it on.
#pragma once
#include "vec.h"
namespace game {
struct Orbit {
  enum { NONE, TURN, DOLLY, PAN, PINCH }; static constexpr double GLIDE = 0.05, EPS = 1e-6; static const int MOST = 10; // (GLIDE: the share of what's left that a frame does)
  V3 at, mid; Qt q; double fov, aspect, minD, maxD, maxPhi, dth, dph, scale; V3 pan, wasAt, wasMid; Qt wasQ; // (fov: up and down, degrees)
  struct Finger { double id, x, y; } F[MOST]; i32 n, doing, finger; double x0, y0, px, py, apart; // (doing: with what's down, a finger or a mouse; from where: turning and pinching, moving across)
  void begin(V3 p, double deg) { memset((void*)this, 0, sizeof *this); at = p; q = wasQ = {0, 0, 0, 1}; fov = deg; aspect = 1; maxD = INF; maxPhi = PI; scale = 1; turn(); }
  V3 axis(int k) const { return rot(k ? V3{0, 1, 0} : V3{1, 0, 0}, q); }
  V3 ahead() const { return rot({0, 0, -1}, q); }
  double tall() const { return ftan(fov * PI / 360); } // (half the view's height, a metre off)
  // where a point of the screen (-1 to 1 across and up) looks
  V3 through(double x, double y) const { return unit(rot({x * tall() * aspect, y * tall(), -1}, q)); }
  void look() { V3 z = at - mid; if (dot(z, z) == 0) z.z = 1; z = unit(z); V3 x = cross({0, 1, 0}, z); if (dot(x, x) == 0) { z.z += 0.0001; z = unit(z); x = cross({0, 1, 0}, z); } x = unit(x); q = turnOf(x, cross(z, x), z); }
  // moved on by all that was asked of it -> whether it's to be seen
  bool turn() {
    const V3 v = at - mid; double r = len(v), th = 0, ph = 0; if (r > 0) { th = jatan2(v.x, v.z); ph = facos(cl1(v.y / r)); } th += dth * GLIDE; ph = clampd(clampd(ph + dph * GLIDE, 0, maxPhi), EPS, PI - EPS); mid = mid + pan * GLIDE;
    const double to = hi(minD, lo(maxD, r * scale)); const bool nearer = to != r; r = to; const double s = fsin(ph) * r; at = mid + V3{s * fsin(th), fcos(ph) * r, s * fcos(th)}; look(); dth *= 1 - GLIDE; dph *= 1 - GLIDE; pan = pan * (1 - GLIDE); scale = 1;
    const auto off = [](V3 a, V3 b) { const V3 d = a - b; return dot(d, d) > EPS; }; if (!nearer && !off(at, wasAt) && !off(mid, wasMid) && 8 * (1 - (q.x * wasQ.x + q.y * wasQ.y + q.z * wasQ.z + q.w * wasQ.w)) <= EPS) return false; wasAt = at; wasMid = mid; wasQ = q; return true;
  }
  void swing(double dx, double dy, double h) { dth -= 2 * PI * dx / h; dph -= 2 * PI * dy / h; }
  void across(double dx, double dy, double h) { const double k = 2 * len(at - mid) * tall() / h; pan = pan + axis(0) * (-dx * k) + axis(1) * (dy * k); }
  static double notch(double d) { return fpow(0.95, ab(d * 0.01)); }
  bool wheel(double d) { if (doing) return false; if (d < 0) scale *= notch(d); else if (d > 0) scale /= notch(d); return turn(); }

  int find(double id) const { for (int i = 0; i < n; i++) if (F[i].id == id) return i; return -1; }
  // the fingers down now: one turns it; two pinch and move it across; more: nothing
  void grip() { finger = 1; if (n == 1) { doing = TURN; x0 = F[0].x; y0 = F[0].y; } else if (n == 2) { doing = PINCH; apart = hyp2(F[0].x - F[1].x, F[0].y - F[1].y); px = (F[0].x + F[1].x) * 0.5; py = (F[0].y + F[1].y) * 0.5; } else doing = NONE; }
  // button: 0 left, 1 middle, 2 right, -1 a finger; other: a key held that makes left right and right left -> whether it's the first down
  bool down(double id, double x, double y, int button, bool other) {
    if (find(id) >= 0 || n == MOST) return false; F[n++] = {id, x, y}; if (button < 0) { grip(); return n == 1; }
    finger = 0; doing = button == 1 ? DOLLY : button != 0 && button != 2 ? NONE : (button == 2) != other ? PAN : TURN; if (doing == PAN) { px = x; py = y; } else { x0 = x; y0 = y; } return n == 1;
  }
  bool move(double id, double x, double y, bool touch, double h) {
    const int i = find(id); if (i < 0) return false; F[i].x = x; F[i].y = y; if (doing == NONE || touch != (finger != 0)) return false;
    if (doing == TURN) { swing(x - x0, y - y0, h); x0 = x; y0 = y; } else if (doing == DOLLY) { const double d = y - y0; if (d > 0) scale /= notch(d); else if (d < 0) scale *= notch(d); y0 = y; }
    else if (doing == PAN) { across(x - px, y - py, h); px = x; py = y; }
    else { const double a = hyp2(F[0].x - F[1].x, F[0].y - F[1].y), cx = (F[0].x + F[1].x) * 0.5, cy = (F[0].y + F[1].y) * 0.5; if (a > 0 && apart > 0) scale /= a / apart; apart = a; across(cx - px, cy - py, h); px = cx; py = cy; }
    return turn();
  }
  void up(double id) { const int i = find(id); if (i >= 0) { for (int k = i + 1; k < n; k++) F[k - 1] = F[k]; n--; } if (!n) doing = NONE; else if (n == 1) grip(); }
};
}
