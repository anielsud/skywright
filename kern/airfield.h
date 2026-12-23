// The airfield's moving things (src/airfieldK.js; the layers: src/gfx/layers/airport.js, airportArea.js): the radar turning, the
// windsock on the wind, the beacon's two colours, the PAPI by the glide path you are on, the rabbit running in along the approach
// lights, and which form of the terminal area and of its parked planes is drawn by distance. Each writes the core's finished
// record, and only when what is drawn changes: the lamps never change, a run of their points is drawn (the PAPI's five states
// and the rabbit's rows lie end to end in the index list). tools/test/ref/airfield.js is the JavaScript this was checked against.
#pragma once
#include "record.h"
#include "fmath.h"
#include "world.h"
namespace game {
enum { AS_NEAR = 1, AS_PARKED = 2, AS_MID = 4, AS_FAR = 8 }; // (the forms: the shell; the parked planes, one stand-in mesh of them; the far form of it all)
struct Swap { V3 at; double dist; i32 on, far; // (a near and a far form: 5% either way of the line, so that it doesn't flicker there; k: how much nearer the camera's field of view brings things)
  bool step(V3 cam, double k) { const double d = len(at - cam) * k; const bool f = far ? d > dist * 0.95 : d > dist * 1.05, c = f != (far != 0); far = f; return c; } };
struct Field {
  Swap area, park; V3 radar, sock, papi; double still, tans[4]; float blink[2][4]; Row<i32> id, form; Row<u32> show; Tape t;
  i32 forms, shown, state, row, lit, rows, across; double turned, wind[3];
  static double tanOf(double deg) { return ftan(deg * 3.141592653589793 / 180); }
  void clear() { t.clear(); show.n = 0; }
  void see(u32 d, bool v) { show.push(d | (v ? 0x80000000u : 0)); }
  // which forms are drawn (on 0: the layer is hidden; again: every one's word sent, whatever was sent before)
  void drawn(V3 cam, double k, bool on, bool again) {
    clear(); if (area.on) area.step(cam, k); if (park.on && !area.far) park.step(cam, k);
    const int f = !on ? 0 : area.far ? AS_FAR : AS_NEAR | (park.on && park.far ? AS_MID : AS_PARKED);
    if (f == forms && id.n == shown && !again) return; for (int i = 0; i < id.n; i++) if (again || i >= shown || !(form.p[i] & f) != !(form.p[i] & forms)) see((u32)id.p[i], form.p[i] & f);
    forms = f; shown = id.n;
  }
  bool near(V3 at, V3 cam, double k) const { return len(at - cam) * k < still; } // (further off its turning is under a pixel: it stands)
  static void matrix(float* m, V3 x, V3 y, V3 z, V3 p) { const double v[16] = {x.x, x.y, x.z, 0, y.x, y.y, y.z, 0, z.x, z.y, z.z, 0, p.x, p.y, p.z, 1}; for (int i = 0; i < 16; i++) m[i] = (float)v[i]; }
  // the radar: 15 turns a minute
  void turn(u32 d, double time, V3 cam, double k) { clear(); if (turned == time || (turned == turned && !near(radar, cam, k))) return; turned = time; const double a = time * 1.57, c = fcos(a), s = fsin(a); float m[16]; matrix(m, {c, 0, -s}, {0, 1, 0}, {s, 0, c}, radar); t.xform(d, m); }
  // the windsock: along the wind, drooping as it drops
  void blow(u32 d, V3 w, V3 cam, double k) {
    clear(); const double l = len(w); if (!(l * l > 0.01) || (w.x == wind[0] && w.y == wind[1] && w.z == wind[2]) || (wind[0] == wind[0] && !near(sock, cam, k))) return; wind[0] = w.x; wind[1] = w.y; wind[2] = w.z;
    V3 z = w * (1 / l), x = cross({0, 1, 0}, z); if (dot(x, x) == 0) { z.z += 0.0001; z = z * (1 / len(z)); x = cross({0, 1, 0}, z); } x = x * (1 / len(x)); const V3 y = cross(z, x);
    const double a = -0.35 * hi(0, 1 - l / 12), c = fcos(a), s = fsin(a); float m[16]; matrix(m, x, y * c + z * s, z * c - y * s, sock); t.xform(d, m);
  }
  // the beacon: green, white
  void flash(u32 mi, int pid, double time) { clear(); const int s = (int)fl(time * 1.2) & 1; if (s == state) return; state = s; t.param(mi, pid, 4, blink[s], 4); }
  // the PAPI: its lamps white above their angles, red below: 4 points for each count of white ones
  void glide(u32 d, V3 cam) { clear(); const V3 r = cam - papi; const double h = hyp2(r.x, r.z); int w = 0; while (w < 4 && r.y > tans[w] * h) w++; if (w == row) return; row = w; t.range(d, w * 4, 4); }
  // the rabbit: two runs a second towards the threshold, a row at a time, dark three rows' time between
  void run(u32 d, double time, bool on, bool again) {
    clear(); const double x = time * 2; const int k = (int)fl((x - fl(x)) * (rows + 3)), v = on && k < rows; if (v && k != lit) { lit = k; t.range(d, k * across, across); }
    if (v != runs || again) { runs = v; see(d, v); }
  }
  i32 runs;
  void end() { t.end(); hfree(id.p); hfree(form.p); hfree(show.p); }
};
}
