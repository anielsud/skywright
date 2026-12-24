// The wind tunnel's smoke: streamlines round the vehicle, driven by what the flight model says each part of it is doing. The page's side: src/tunnelFlow.js;
// drawn by the tunnel's room (shed.h). Not CFD, a potential-flow sketch:
//   strips   every lifting strip is a horseshoe vortex: a bound vortex along its quarter chord and two legs trailing downstream. Its circulation is the strip's own
//            lift (Kutta-Joukowski: L / (rho V b)), so the air speeds up over a wing, is pushed down behind it, and neighbours' legs sum into the wingtip vortices; a stalled
//            strip's collapses as its lift does in flight
//   bodies   everything else is a Rankine body: a source at its nose and a sink at its tail, sized to its thickness, so the smoke parts round it
//   skin     near a strip the smoke slides along it; over a stalled one it lifts off the suction side and tumbles
//   Mach     past 1 nothing outside the nose's Mach cone is disturbed: the lines run straight till they cross it
// Worked out in the vehicle's own frame at a free stream of 1 (the pattern hangs on the lift coefficients, not the speed), a line at a time when the state changes, within
// the page's time budget; the vertex stage moves the puffs along (gfx/materials/tunnel_low.mat). A state that stands still costs nothing.
#pragma once
#include "row.h"
#include "vec.h"
namespace game {
struct Flow {
  struct Body { V3 c, ax[3], axis; double h[3], len, rad; };
  struct Strip { V3 c, n, f, sp; double b, chord, G, sep; i32 wing; };
  struct Seed { V3 w; i32 tip, k, of; }; // (tip: the strip whose wingtip it trails from, or -1: from the rake)
  Row<Body> B; Row<Strip> S; Row<V3> hull; Row<Seed> seeds; Row<i32> key, now; double box[6], s, span, R, chord; V3 C; // (box: the test section: x0, x1, y0, y1, the rake's z, where a line ends)
  i32 cols, rows, perTip, P, N, active, nRake, cursor, first, done, gen; bool dirty, whole, set; u8* stale; // (whole: this pass began since the last change; stale: lines not sent as they are; gen: another each time its lists are made)
  float *pos, *tan, *data, *side; u32* ix; double t, flow, width, turb, mach; i32 mode; Qt q, qi; V3 U, nose, tail; float cone[2][16]; double strength;
  static constexpr double SPACING = 1.1, OPACITY = 1;

  void drop() { hfree(pos); hfree(tan); hfree(data); hfree(side); hfree(ix); hfree(stale); pos = 0; }
  void end() { drop(); hfree(B.p); hfree(S.p); hfree(hull.p); hfree(seeds.p); hfree(key.p); hfree(now.p); }

  // the vehicle: b: 15 numbers a part that isn't a wing (its middle, its three axes, its half sizes), st: 15 a strip (where, its normal, forward, along its span, area, chord, whether a wing's), h: points of its hull, all about its own origin; com: its middle; the model's size and where it hangs
  void model(const double* b, int nb, const double* st, int ns, const double* h, int nh, V3 com, double size, V3 at) {
    s = size; C = at; B.n = S.n = hull.n = 0; span = 0; R = 1; chord = 0; set = false; key.n = 0;
    for (int i = 0; i < nb; i++, b += 15) {
      Body o; o.c = get(b) - com; for (int k = 0; k < 3; k++) { o.ax[k] = get(b + 3 + k * 3); o.h[k] = b[12 + k]; } if (o.h[0] * o.h[1] * o.h[2] < 0.002) continue;
      int k = 0; for (int j = 1; j < 3; j++) if (o.h[j] > o.h[k]) k = j; o.axis = o.ax[k]; o.len = o.h[k]; o.rad = hi(0.05, (o.h[0] + o.h[1] + o.h[2] - o.h[k]) / 2); B.push(o);
    }
    for (int i = 0; i < ns; i++, st += 15) { Strip o = {}; o.c = get(st) - com; o.n = get(st + 3); o.f = get(st + 6); o.sp = get(st + 9); o.b = hi(0.05, st[12] / hi(0.05, st[13])); o.chord = st[13]; o.wing = st[14] != 0 && ab(o.n.y) > 0.5; S.push(o); span = hi(span, ab(o.c.x) + o.b / 2); chord += o.chord; }
    span *= 2; chord = S.n ? chord / S.n : 1; for (int i = 0; i < nh; i++) { const V3 p = get(h + i * 3) - com; hull.push(p); R = hi(R, len(p)); } lines();
  }
  // where the lines start (in the room) and the ribbons' lists
  void lines() {
    const double halfW = lo((box[1] - box[0]) / 2 - 0.4, hi(1.2, span * s * 0.62)), halfH = lo((box[3] - box[2]) / 2 - 0.4, hi(1.0, R * s * 0.45)); seeds.n = 0;
    double y = 0; int nw = 0; for (int i = 0; i < S.n; i++) if (S.p[i].wing) { y += S.p[i].c.y; nw++; } y = nw ? y / nw * s : 0; y = clampd(y, -halfH * 0.5, halfH * 0.5); // (rows bunched round the wings' height, columns a little wider than the span)
    for (int j = 0; j < rows; j++) for (int i = 0; i < cols; i++) { const double u = (2 * (j + 0.5)) / rows - 1 + 0.18 / rows; seeds.push({{C.x - halfW + (2 * halfW) * (i + 0.5 + (j % 2 ? 0.22 : -0.22)) / cols, C.y + y + sgn(u) * fpow(ab(u), 1.9) * halfH * 1.2, box[4]}, -1, 0, 0}); }
    nRake = seeds.n; for (int e = -1; e <= 1; e += 2) { int best = -1; double far = 0; for (int i = 0; i < S.n; i++) { const Strip& o = S.p[i]; const double d = ab(o.c.x) + o.b / 2; if (o.wing && o.c.x * e > 0.3 && (best < 0 || d > far)) { best = i; far = d; } } if (best >= 0) for (int k = 0; k < perTip; k++) seeds.push({{0, 0, 0}, best, k, perTip}); } // (a ring of them behind each wing's outermost strip shows its vortex)
    drop(); N = seeds.n; const int V = N * P * 2; pos = (float*)halloc(V * 12); tan = (float*)halloc(V * 12); data = (float*)halloc(V * 16); side = (float*)halloc(V * 8); ix = (u32*)halloc(N * (P - 1) * 24); stale = (u8*)halloc(N); memset(pos, 0, V * 12); memset(tan, 0, V * 12); memset(data, 0, V * 16); memset(stale, 1, N);
    u32* o = ix; for (int l = 0; l < N; l++) { const float sd = (float)(rnd() + (seeds.p[l].tip >= 0 ? 2 : 0)); for (int i = 0; i < P * 2; i++) { float* q = side + (l * P * 2 + i) * 2; q[0] = i & 1 ? 1 : -1; q[1] = sd; } for (int i = 0; i < P - 1; i++) { const u32 a = (u32)(l * P + i) * 2; *o++ = a; *o++ = a + 1; *o++ = a + 2; *o++ = a + 1; *o++ = a + 3; *o++ = a + 2; } }
    active = N; cursor = 0; gen++; width = 0.02 + 0.004 * (halfW / 4); change();
  }
  void change() { dirty = true; whole = false; }
  void fewer(double part) { active = (int)hi(8, jround(N * part)); if (active > N) active = N; change(); } // (the rest just aren't drawn)

  // the state to draw: how it's turned, the Mach number, and a strip each: whether it's there, its lift, whether it has stalled, its angle, the angle it works at; qv: rho V^2; stalls: whether lift is lost in this air
  void state(Qt turn, double m, const double* st, double qv, bool stalls) {
    q = turn; qi = inv(turn); U = rot({0, 0, 1}, qi); mach = m; qv = hi(1e-6, qv); set = true; now.n = 0; const double t4[4] = {q.x, q.y, q.z, q.w}; for (const double v : t4) now.push((i32)jround(v * 1000)); now.push(m > 1 ? (i32)jround(m * 100) : m > 0.8 ? 1 : 0);
    for (int i = 0; i < S.n; i++, st += 5) {
      Strip& o = S.p[i]; o.G = o.sep = 0; if (!st[0]) { now.push(0); now.push(0); continue; } V3 l = o.n + U * -dot(o.n, U); const double ll = len(l), k = ll > 1e-3 ? dot(cross(U, o.sp), l * (1 / ll)) : 0; // (lift: square to the flow)
      if (ab(k) > 0.25) o.G = clampd(st[1] / (qv * o.b * k), -3 * o.chord, 3 * o.chord); if (st[2] && stalls && ab(st[3]) < 1.5) o.sep = st[4] < 0 ? -1 : 1; now.push((i32)jround(o.G * 100)); now.push((i32)o.sep);
    }
    double a = INF, b = -INF; nose = tail = {0, 0, 0}; for (int i = 0; i < hull.n; i++) { const double d = dot(hull.p[i], U); if (d < a) { a = d; nose = hull.p[i]; } if (d > b) { b = d; tail = hull.p[i]; } }
    if (key.n != now.n || differ(key.p, now.p, now.n)) { const Row<i32> w = key; key = now; now = w; change(); }
    if (mach <= 1) return; const double tn = ftan(fasin(1 / mach)); strength = 0.32 + 0.2 * lo(1, (mach - 1) * 2); // (the shocks: a cone from the nose and one from the tail)
    for (int i = 0; i < 2; i++) { const V3 w = rot(i ? tail : nose, q) * s + C; const double L = hi(2, box[5] + 4 - w.z); float* o = cone[i]; memset(o, 0, 64); o[0] = o[5] = (float)(tn * L); o[10] = (float)L; o[12] = (float)w.x; o[13] = (float)w.y; o[14] = (float)w.z; o[15] = 1; }
  }

  // the air's velocity there; sep: how far it has left a surface (0 .. 1)
  V3 vel(V3 p, double& sep) const {
    V3 u = {0, 0, 0}; sep = 0; const double F = 4 * PI;
    for (int i = 0; i < S.n; i++) {
      const Strip& o = S.p[i]; if (o.G == 0) continue; const V3 h = o.sp * (o.b / 2), A = o.c - h, E = o.c + h; const double r = 0.12 * o.chord + 0.04, rc = r * r, k0 = o.G / F;
      { const V3 r1 = p - A, r2 = p - E, r0 = E - A, c = cross(r1, r2); const double n1 = len(r1) + 1e-9, n2 = len(r2) + 1e-9; u = u + c * (k0 * (dot(r0, r1) / n1 - dot(r0, r2) / n2) / (dot(c, c) + rc * dot(r0, r0))); }
      for (int leg = 0; leg < 2; leg++) { const V3 a = p - (leg ? E : A), c = cross(U, a); const double n = len(a) + 1e-9; u = u + c * ((leg ? k0 : -k0) * (1 + dot(U, a) / n) / (dot(c, c) + rc)); } // (in from far downstream to one end, out from the other)
    }
    for (int i = 0; i < B.n; i++) {
      const Body& b = B.p[i]; const double al = dot(b.axis, U), sg = al >= 0 ? 1 : -1, off = hi(0, b.len - b.rad * 0.7), Q = b.rad * b.rad * PI * (0.35 + 0.65 * ab(al)) / F, e2 = (b.rad * 0.5) * (b.rad * 0.5);
      for (int e = 0; e < 2; e++) { const V3 r = p - (b.c - b.axis * (off * (e ? -sg : sg))); const double d = dot(r, r) + e2; u = u + r * ((e ? -Q : Q) / (d * sq(d))); }
    }
    if (mach > 1) { const double t = 1 / sq(mach * mach - 1); const V3 d = p - nose; const double xa = dot(d, U), rr = sq(hi(0, dot(d, d) - xa * xa)); u = u * lo(1, hi(0, (xa * t - rr) / (0.08 * R + 0.15 * xa * t))); }
    u = u + U;
    for (int i = 0; i < S.n; i++) {
      const Strip& o = S.p[i]; const double c = o.chord; const V3 r = p - o.c; if (ab(dot(r, o.sp)) > o.b * 0.55) continue; const double z = dot(r, o.n), hz = 0.5 * c; if (ab(z) > (o.sep ? 1.4 * c : hz)) continue; const double x = dot(r, o.f); if (x > 0.45 * c || x < -1.1 * c) continue; // (x: forward; its leading edge at c / 4)
      const double wc = lo(1, lo((0.45 * c - x) / (0.2 * c), (x + 1.1 * c) / (0.35 * c)));
      if (o.sep && z * o.sep > 0) { const double w = wc * (1 - ab(z) / (1.4 * c)) * lo(1, (0.25 * c - x) / (0.4 * c) + 0.2); if (w > 0) { u = u + o.n * (o.sep * 0.45 * w); sep = hi(sep, w); } continue; }
      if (ab(z) > hz) continue; const double g = 1 - ab(z) / hz; u = u - o.n * (dot(u, o.n) * wc * g * g);
    }
    return u;
  }
  bool inside(V3 p) const { for (int i = 0; i < B.n; i++) { const Body& b = B.p[i]; const V3 r = p - b.c; if (ab(dot(r, b.ax[0])) < b.h[0] * 0.92 && ab(dot(r, b.ax[1])) < b.h[1] * 0.92 && ab(dot(r, b.ax[2])) < b.h[2] * 0.92) return true; } return false; }

  void trace(int l) {
    const Seed& sd = seeds.p[l]; V3 p; stale[l] = 1;
    if (sd.tip >= 0) { const Strip& o = S.p[sd.tip]; const double a = ((double)sd.k / sd.of) * PI * 2, r = 0.22 * o.chord + 0.05, e = o.c.x < 0 ? -1 : 1; p = o.c + o.sp * ((o.b / 2) * (o.sp.x * e < 0 ? -1 : 1)) + o.f * (-0.8 * o.chord) + o.n * (fcos(a) * r) + unit(cross(o.n, U)) * (fsin(a) * r); } else p = rot((sd.w - C) * (1 / s), qi);
    const double ds = (box[5] - box[4] + 6) / s / (P - 1); double tof = 0, tb = 0, off = 0; bool out = false; V3 t = {0, 0, 0}, was = {0, 0, 0};
    for (int i = 0; i < P; i++) {
      double spd = 1, sep = 0; if (!out) { const V3 u = vel(p, sep); spd = hyp3(u.x, u.y, u.z); if (spd == 0) spd = 1e-6; t = u * (1 / spd); if (sep > 0.05) { tb = hi(tb, lo(1, sep * 1.6)); off = 0; } else if (tb > 0) { off += ds; tb = hi(tb * (1 - ds / (14 * chord)), 0.25 * fexp(-off / (10 * chord))); if (tb < 0.02) tb = 0; } }
      V3 w = rot(p, q) * s + C; if (w.z > box[5] || w.y < box[2] + 0.05 || w.y > box[3] - 0.05 || w.x < box[0] + 0.05 || w.x > box[1] - 0.05) out = true; if (out && i > 0) w = was;
      const V3 d = rot(t, q); const bool hid = out || inside(p); const double fade = lo(1, lo(i / 4.0, (P - 1 - i) / 6.0));
      for (int k = 0; k < 2; k++) { const int v = (l * P + i) * 2 + k; float *a = pos + v * 3, *b = tan + v * 3, *c = data + v * 4; a[0] = (float)w.x; a[1] = (float)w.y; a[2] = (float)w.z; b[0] = (float)d.x; b[1] = (float)d.y; b[2] = (float)d.z; c[0] = (float)(tof * s); c[1] = (float)spd; c[2] = (float)tb; c[3] = hid ? 0 : (float)(fade * (sd.tip >= 0 ? 0.9 : 0.62)); }
      was = w; if (out) continue; double e; const V3 u = vel(p + t * (ds * 0.5), e); double sm = hyp3(u.x, u.y, u.z); if (sm == 0) sm = 1e-6; p = p + u * (1 / sm) * ds; tof += ds / sm; // (a midpoint step: a unit of arc, keeping how long the air has taken)
    }
  }
  // a frame: the clocks on (puffs go at a watchable pace, faster with the wind); whether there are lines to trace
  bool tick(double dt, double V) { t += dt; flow += dt * (2.2 + 7.5 * sq(lo(3.2, V / 340))) / SPACING; turb = lo(0.6, 0.35 * chord * s + 0.05); done = 0; if (cursor >= active) cursor = 0; return dirty && set; }
  // one more line; false: a whole pass is done since the last change, or as many as are drawn
  bool more() { if (!cursor) whole = true; trace(cursor); done++; cursor = (cursor + 1) % active; if (!cursor && whole) { dirty = false; return false; } return done < active; }
};
// ---- the page's calls. tier: the rake's columns and rows, lines a wingtip, points a line
EX(flowNew) Flow* flowNew(int cols, int rows, int perTip, int P, const double* box) { Flow* F = (Flow*)halloc(sizeof(Flow)); memset((void*)F, 0, sizeof *F); F->cols = cols; F->rows = rows; F->perTip = perTip; F->P = P; memcpy(F->box, box, 48); return F; }
EX(flowModel) void flowModel(Flow* F, const double* b, int nb, const double* st, int ns, const double* h, int nh, const double* d) { F->model(b, nb, st, ns, h, nh, get(d), d[3], get(d + 4)); }
EX(flowState) void flowState(Flow* F, const double* d, const double* st) { F->state({d[0], d[1], d[2], d[3]}, d[4], st, d[5], d[6] != 0); }
EX(flowTick) int flowTick(Flow* F, double dt, double V) { return F->tick(dt, V); }
EX(flowMore) int flowMore(Flow* F) { return F->more(); }
EX(flowMode) void flowMode(Flow* F, int m) { F->mode = m; }
EX(flowFewer) void flowFewer(Flow* F, double part) { F->fewer(part); }
EX(flowGet) double flowGet(Flow* F, int k, int i) { return k == 0 ? F->span : k == 1 ? F->active : k == 2 ? F->dirty : k == 3 ? F->nRake : (&F->seeds.p[i].w.x)[k - 4]; }
EX(flowEnd) void flowEnd(Flow* F) { F->end(); hfree(F); }
}
