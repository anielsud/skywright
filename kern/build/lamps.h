// Where a vehicle's running lights go (src/navLights.js lightLayout, on a phone tools/native/app/figure.cpp; which of them are lit: kern/nightlamps.h), worked out from the assembled model: the outermost points of the wings,
// the rearmost point near the centreline, the top and belly of the body over the wing, the wing's leading edge inboard. A bike has a headlight and a tail light, a car two of each.
#pragma once
namespace build {
enum { LAMP_WING = 1, LAMP_BODY = 2, LAMP_ALL = 4, LAMP_ENG = 8, LAMP_ROTOR = 16, LAMP_DRIVE = 32 }; // (what a part's points count in, by the design; ROTOR, DRIVE: its engine)
namespace lamps {
enum { PLANE, HELI, CAR, BIKE }; enum { NAV, STROBE, BEACON, LAND }; enum { RED, GREEN, WHITE, LAMP, TAIL }; static const double HUES[5][3] = {{1, 0.035, 0.02}, {0.05, 1, 0.32}, {1, 0.97, 0.92}, {1, 0.93, 0.8}, {1, 0.06, 0.03}};
struct Pt { double p[3]; i32 part; };
// the points passing a test: how many, their box, their sum, and which point is each side of the box (-1 none)
struct Scan { int n; double lo_[3], hi_[3], sum[3]; const Pt *at0[3], *at1[3]; double mean(int k) const { return sum[k] / (n > 1 ? n : 1); } };
template <class F> static Scan scan(const Vec<Pt>& L, F f) {
  Scan r = {0, {1e9, 1e9, 1e9}, {-1e9, -1e9, -1e9}, {0, 0, 0}, {0, 0, 0}, {0, 0, 0}};
  for (int i = 0; i < L.n; i++) { const Pt& q = L.p[i]; if (!f(q.p[0], q.p[1], q.p[2])) continue; r.n++; for (int k = 0; k < 3; k++) { const double v = q.p[k]; r.sum[k] += v; if (v < r.lo_[k]) { r.lo_[k] = v; r.at0[k] = &q; } if (v > r.hi_[k]) { r.hi_[k] = v; r.at1[k] = &q; } } }
  return r;
}
// out: how many lamps, whether there is a box, the box; then each lamp's 14: mode, place, way, colour (three), size, power, whose part (-1 nobody's), phase (NaN none)
static const int HEAD = 8, EACH = 14, MOST = 8;
struct Out { double* o; void add(int mode, double x, double y, double z, double dx, double dy, double dz, int color, double size, double power, int part, double phase = __builtin_nan("")) {
  const double l = sq(dx * dx + dy * dy + dz * dz), k = 1 / (l != 0 ? l : 1); double* q = o + HEAD + (int)o[0]++ * EACH; const double v[EACH] = {(double)mode, x, y, z, dx * k, dy * k, dz * k, HUES[color][0], HUES[color][1], HUES[color][2], size, power, (double)part, phase}; memcpy(q, v, sizeof v); } };
// what each part's points count in, by what the part is (a bike's frame has a bike's lamps)
static u8 flagsOf(const Def& d) {
  const int c = d.kind(), e = (int)d.engine; const bool all = c == C_WING || c == C_TAIL || c == C_FUSELAGE || c == C_COCKPIT || (c == C_EXTRA && !d.light) || (c == C_BIKE && !d.gear && !d.engine);
  return (c == C_WING ? LAMP_WING : 0) | (c == C_FUSELAGE || c == C_COCKPIT ? LAMP_BODY : 0) | (all ? LAMP_ALL : c == C_ENGINE ? LAMP_ENG : 0) | (e == E_ROTOR ? LAMP_ROTOR : 0) | (e == E_DRIVE ? LAMP_DRIVE : 0);
}
static void layout(const Vehicle& V, int kind, double* o) {
  const int np = V.P.n; u8* flags = azero<u8>(np + 1); for (int k = 0; k < np; k++) if (V.P.p[k].word >= 0) flags[k] = flagsOf(*defOf(V.P.p[k].word));
  Vec<Pt> wing, body, all, eng; bool any = false; u8 has = 0; for (int i = 0; i < np; i++) { has |= flags[i]; any |= (flags[i] & (LAMP_ALL | LAMP_ENG)) != 0; }
  if (any) { const double none[3] = {0, 0, 0}; const Soup& Q = *soup(V, none, -1); const int step = Q.n / 40000 > 1 ? Q.n / 40000 : 1; // (its triangles' corners, but no glass)
    for (int t = 0; t < Q.n; t += step) { if (Q.how[t] & S_CLEAR) continue; const int part = V.N.p[Q.node[t]].part; if (part < 0 || part >= np || !flags[part]) continue; const u8 f = flags[part];
      for (int e = t * 9; e < t * 9 + 9; e += 3) { const Pt q = {{Q.p[e], Q.p[e + 1], Q.p[e + 2]}, part}; if (f & LAMP_WING) wing.push(q); if (f & LAMP_BODY) body.push(q); if (f & LAMP_ALL) all.push(q); if (f & LAMP_ENG) eng.push(q); } } }
  memset(o, 0, HEAD * 8); if (!all.n) return;
  if (kind < 0) kind = has & LAMP_ROTOR ? HELI : (has & LAMP_DRIVE) && !wing.n ? CAR : PLANE;
  const auto every = [](double, double, double) { return true; }; const Scan A = scan(all, every); Out out = {o};
  o[1] = 1; for (int k = 0; k < 3; k++) { o[2 + k] = A.lo_[k]; o[5 + k] = A.hi_[k]; }
  if (eng.n) { const Scan E = scan(eng, every); for (int k = 0; k < 3; k++) { o[2 + k] = lo(o[2 + k], E.lo_[k]); o[5 + k] = hi(o[5 + k], E.hi_[k]); } } // (props reach past the nose)
  const Scan B = body.n ? scan(body, every) : A;
  const double len = A.hi_[2] - A.lo_[2], S = hi(1, fit::cbrt_((A.hi_[0] - A.lo_[0]) * len * (A.hi_[1] - A.lo_[1]) / 30)); // ~1 for a light plane, ~3 for an airliner
  if (kind == BIKE) { // a motorbike: one headlight at the front of its nose and a tail light at the back, on the centreline
    const double H = A.hi_[1] - A.lo_[1], mx = (A.hi_[0] + A.lo_[0]) / 2; const Scan F = scan(all, [&](double x, double y, double) { return ab(x - mx) < 0.12 && y > A.lo_[1] + H * 0.35; }), R = scan(all, [&](double x, double, double) { return ab(x - mx) < 0.12; });
    if (F.n) { const Pt& p = *F.at0[2]; out.add(LAND, p.p[0], p.p[1], p.p[2] - 0.03, 0, -0.03, -1, LAMP, 0.7, 6, p.part); }
    if (R.n) { const Pt& p = *R.at1[2]; out.add(NAV, p.p[0], p.p[1], p.p[2] + 0.03, 0, 0, 1, TAIL, 0.5, 2, p.part); }
    return;
  }
  if (kind == CAR) { // head- and tail-lights at the corners of the body
    const double hw = (A.hi_[0] - A.lo_[0]) / 2, xc = (A.hi_[0] + A.lo_[0]) / 2, y = A.lo_[1] + (A.hi_[1] - A.lo_[1]) * 0.45;
    for (int s = -1; s <= 1; s += 2) { out.add(LAND, xc + s * hw * 0.7, y, A.lo_[2] - 0.05, 0, -0.01, -1, LAMP, 0.9, 7, -1); out.add(NAV, xc + s * hw * 0.7, y + 0.05, A.hi_[2] + 0.05, 0, 0, 1, TAIL, 0.7, 2.5, -1); }
    return;
  }
  // position lights: the outermost points of the main wings (or of the body when there are no wings)
  const Vec<Pt>& W = wing.n ? wing : body.n ? body : all; const Scan WS = scan(W, every); const double span = WS.hi_[0] - WS.lo_[0];
  for (int s = 1; s >= -1; s -= 2) {
    const double xe = s > 0 ? WS.hi_[0] : WS.lo_[0]; const Scan tip = scan(W, [&](double x, double, double) { return s > 0 ? x > xe - span * 0.03 : x < xe + span * 0.03; });
    const int part = (s > 0 ? WS.at1[0] : WS.at0[0])->part; const double chord = tip.hi_[2] - tip.lo_[2], y = tip.mean(1), z = wing.n ? tip.lo_[2] + chord * 0.3 : tip.mean(2);
    out.add(NAV, xe + s * 0.06 * S, y, z, s, 0, -1.2, s > 0 ? GREEN : RED, 0.9 * S, 4.5, part);
    if (kind == PLANE) out.add(STROBE, xe + s * 0.04 * S, y, lo(tip.hi_[2], z + chord * 0.35 + 0.1), 0, 0, -1, WHITE, 1.4 * S, 10, part);
  }
  // tail light: the rearmost point near the centreline
  const double cw = hi(0.35, (B.hi_[0] - B.lo_[0]) * 0.3); const Scan T = scan(all, [&](double x, double, double) { return ab(x) < cw; });
  if (T.n) { const Scan tail = scan(all, [&](double x, double, double z) { return ab(x) < cw && z > T.hi_[2] - 0.12 * S; }); out.add(NAV, 0, tail.mean(1), T.hi_[2] + 0.06 * S, 0, 0.1, 1, WHITE, 0.45 * S, 1.6, T.at1[2]->part); }
  // beacons on top of and under the body, over the wing (or the middle of the body)
  if (body.n) {
    const double zw = wing.n ? WS.mean(2) : B.mean(2), bl = B.hi_[2] - B.lo_[2], bw = hi(0.15, (B.hi_[0] - B.lo_[0]) * 0.18), zr = hi(B.lo_[2] + bl * 0.2, lo(B.hi_[2] - bl * 0.2, zw + bl * 0.08));
    const Scan win = scan(body, [&](double x, double, double z) { return ab(x) < bw && ab(z - zr) < hi(0.3, bl * 0.06); });
    if (win.n) { out.add(BEACON, 0, win.hi_[1] + 0.08 * S, win.at1[1]->p[2], 0, 1, 0, RED, 1.4 * S, 6, win.at1[1]->part, 0); out.add(BEACON, 0, win.lo_[1] - 0.08 * S, win.at0[1]->p[2], 0, -1, 0, RED, 1.4 * S, 6, win.at0[1]->part, 0.56); }
  }
  // landing lights: the wing's leading edge a quarter of the way out (or under the nose: helicopters' searchlight)
  if (wing.n && kind == PLANE) {
    for (int s = 1; s >= -1; s -= 2) {
      const double x0 = WS.mean(0) + s * span * 0.16; const Scan st = scan(wing, [&](double x, double, double) { return ab(x - x0) < span * 0.025; }); if (!st.n) continue;
      const Scan le = scan(wing, [&](double x, double, double z) { return ab(x - x0) < span * 0.025 && z < st.lo_[2] + 0.06 * S; });
      out.add(LAND, x0, le.mean(1) - 0.04 * S, st.lo_[2] - 0.05 * S, 0, -0.1, -1, LAMP, 1.3 * S, 7, st.at0[2]->part);
    }
  } else {
    const Vec<Pt>& L = body.n ? body : all; const Scan nose = scan(L, [&](double x, double, double) { return ab(x) < cw; }); const double y = nose.lo_[1] + (nose.hi_[1] - nose.lo_[1]) * 0.15;
    const Scan zf = scan(L, [&](double x, double yy, double) { return ab(x) < cw && yy < y + 0.2 * S; });
    out.add(LAND, 0, y - 0.05 * S, (zf.n ? zf.lo_[2] : nose.lo_[2]) + 0.3 * S, 0, kind == HELI ? -0.6 : -0.1, -1, LAMP, 1.3 * S, 7, nose.at0[2] ? nose.at0[2]->part : -1);
  }
}
}
}
// kind: 0 a plane, 1 a helicopter, 2 a car, 3 a bike, -1 by its parts -> lamps::layout's numbers
EX(vehicleLamps) const double* vehicleLamps(const build::Vehicle* V, int kind) { double* o = anew<double>(build::lamps::HEAD + build::lamps::EACH * build::lamps::MOST); build::lamps::layout(*V, kind, o); return o; }
