// Who sits in a vehicle, where, holding what: worked out from its seats and its parts, each sitter a row of numbers for whoever makes the people (src/shop.js sitters hands
// it on, kern/folk dresses them). Lengths are the sitter's own: a figure's scale and its seat's point taken out.
#pragma once
namespace build {
static int crewKind(const Vehicle& V, int cockpit) {
  if (cockpit == W_CK_AIRLINER) return W_AIRLINE; bool jet = false, rocket = false, rotor = false, drive = false, hull = false, rcs = false, radial = false;
  for (int k = 0; k < V.P.n; k++) { const int w = V.P.p[k].word; if (w < 0) continue; const Def& d = *defOf(w); const int e = (int)d.engine; jet |= e == E_JET; rocket |= e == E_ROCKET; rotor |= e == E_ROTOR; drive |= e == E_DRIVE; hull |= d.boatHull != 0; rcs |= w == W_X_RCS; radial |= w == W_E_RADIAL; }
  return hull ? W_BOAT : rotor ? W_HELI : drive ? W_DRIVER : rcs && rocket ? W_SPACE : jet || rocket ? W_JET : radial ? W_WARBIRD : V.livery == W_RACER ? W_RACER : W_LIGHT;
}
static double r4(double x) { return jround(x * 1e4) / 1e4; }
// what's round a seat as the posture solver has it (kern/folk/rig.h reads them; NaN: not said): how many
static int roundSeat(const Vehicle& V, int k, const Seat& s, Vec<double>& D) {
  const Prt& p = V.P.p[k]; const bool tub = p.tubs && s.bounded; const double NONE = __builtin_nan(""); int c = 0; const auto head = [&](int kind, const Shape6& q) { int m = 0; for (int i = 0; i < q.nparts; i++) { const int w = (int)q.parts[i]; m |= w == W_HEAD ? 1 : w == W_TORSO ? 2 : w == W_ARMS ? 4 : w == W_HANDS ? 8 : w == W_LEGS ? 16 : w == W_FEET ? 32 : 0; } D.push(kind); D.push(q.nparts > 0 ? m : 63); D.push(NONE); c++; }; const auto all = [&](const double* v, int n) { memcpy(D.add(n), v, n * 8); };
  for (int i = 0; i < s.nS; i++) { const Shape6& q = s.S[i]; if (tub && q.name == W_TUB) continue;
    if (q.plane) { head(0, q); const V3 n = unit(V3{q.plane[0], q.plane[1], q.plane[2]}); const double a[4] = {n.x, n.y, n.z, n.x * q.at[0] + n.y * q.at[1] + n.z * q.at[2]}; all(a, 4); }
    else if (q.box) { head(1, q); double t[4]; const double none[3] = {0, 0, 0}; turnXYZ(said(q.rot) ? q.rot : none, t); const Frame M = fig::frameOf(t, {0, 0, 0}); all(q.box, 3); for (int j = 0; j < 3; j++) D.push(q.size[j] * 0.5); all(&M.x.x, 9); }
    else if (q.capsule) { head(2, q); all(q.capsule, 6); D.push(q.r == q.r ? q.r : 0); }
    else if (q.row) { head(4, q); D.push(q.rows); D.push(2); D.push(q.ey == q.ey ? q.ey : 2); D.push(q.below == W_MIRROR ? 0 : 1); D.push(q.wBelow == q.wBelow ? q.wBelow : 1); D.push(q.top == q.top ? q.top : 1e9); all(q.row, q.rows * 6); } }
  if (tub) { D.push(3); D.push(63); D.push(NONE); c++; const int n = (p.tubs + 1) / 2; double y0 = 1e9, y1 = -1e9, cx = 0, cz = 0; const int at = D.n; D.add(6); for (int r = 0; r < 3; r++) for (int i = 0; i < p.tubs; i += 2) { const double* q = p.tub + (r * p.tubs + i) * 3; const double v[3] = {r4(q[0]), r4(q[1]), r4(q[2])}; all(v, 3); if (!r) { y1 = hi(y1, v[1]); cx += v[0]; cz += v[2]; } if (r == 2) y0 = lo(y0, v[1]); } const double a[6] = {3, (double)n, y0, y1, cx / n, cz / n}; memcpy(D.p + at, a, 48); }
  return c;
}
// whether somebody of another part sits there already (#186: a boat's helmsman and the rider of a saddle fitted over the wheel, one inside the other): that seat is left empty.
// o: the part's top node, at: the seat in it, z: its sitter's size
static bool taken(const Vehicle& V, int k, int o, V3 at, double z) {
  const V3 here = go(frameOf(V.N.p[o].W), at); for (int i = 0; i < V.Q.n; i++) { const SitR& r = V.Q.p[i]; if (r.part == k) continue; const double* W = V.N.p[r.node].W; if (len(V3{W[12], W[13], W[14]} - here) < 0.4 * z) return true; } return false;
}
static void seatedIn(Vehicle& V) {
  V.C.end(); V.Q.n = 0; const double NONE = __builtin_nan("");
  for (int k = 0; k < V.P.n; k++) { const int o = partTop(V, k); if (o < 0) continue; const Prt& p = V.P.p[k]; const Vec<Seat> L = seatsOf(V, k); if (!L.n) continue; const int kind = crewKind(V, p.word);
    for (int i = 0; i < L.n; i++) { const Seat& s = L.p[i]; const double z = s.s == s.s && s.s ? s.s : 1; const bool crew = s.role == W_CREW; int ctl = s.ctl ? s.ctl : kind == W_AIRLINE ? W_YOKE : kind == W_HELI ? W_CYCLIC : kind == W_DRIVER || kind == W_BOAT ? W_WHEEL : W_STICK; if (crew) ctl = W_NONE_; const bool bars = ctl == W_BARS;
      Vec<double> D; const auto n1 = [&](double x) { D.push(x); }; const auto v3 = [&](const double* v, double by) { for (int c = 0; c < 3; c++) D.push(v && said(v) ? v[c] / by : NONE); };
      V3 fit = {z, z, z}, ps = {p.scale[0], p.scale[1], p.scale[2]}; double sc = z; const V3 at = {s.p[0], s.p[1], s.p[2]}; if (taken(V, k, o, at, z)) continue; if (bars) { sc = z * fit::cbrt_(ps.x * ps.y * ps.z); fit = {sc / ps.x, sc / ps.y, sc / ps.z}; } // (a rider keeps its own proportions, however unevenly the frame was resized)
      const auto mine = [&](V3 v) { return V3{(v.x - at.x) * ps.x / sc, (v.y - at.y) * ps.y / sc, (v.z - at.z) * ps.z / sc}; };
      const int g = groupOn(V, o); Nod& a = V.N.p[g]; memcpy(a.p, s.p, 24); a.s[0] = fit.x; a.s[1] = fit.y; a.s[2] = fit.z; placeAll(V, g); SitR& R = V.Q.add(); R.node = g; R.part = k; R.seat = i; R.bars = -1; R.from = V.C.n;
      n1(k); n1(i); n1(kind); n1(ctl); n1(s.rider); n1(crew ? W_CREW : W_PILOT); n1(s.harness); n1(p.colour); n1(g);
      if (bars && s.nPegs == 2) { n1(2); for (int c = 0; c < 2; c++) { const double* q = s.pegs + c * 3; const V3 v = mine({q[0], q[1], q[2]}); n1(v.x); n1(v.y); n1(v.z); } } else n1(0); n1(bars && s.ground == s.ground ? (s.ground - at.y) * ps.y / sc : NONE);
      const bool sits = s.fits && !bars; n1(sits); if (sits) { const double w = s.dims[0], h = s.dims[1], tilt = s.dims[3], ay = s.fitAt[1], az = s.fitAt[2]; n1((ay + 0.02 + 0.126 * w - at.y) / z); n1((az + 0.02 - at.z) / z); n1(tilt); n1((ay + h * fcos(tilt) - at.y) / z); const bool fl = s.floor == s.floor; n1(fl ? (s.floor - at.y) / z : NONE); n1(s.feet ? s.feet : fl ? W_FLOOR : W_PEDALS); }
      v3(s.controls && said(s.col) ? s.col : s.helmed ? s.helm : 0, z); v3(s.stickBase, z); v3(s.collBase, z); v3(s.thrBase, z); v3(s.colBase, z); n1(s.controls && s.tilt == s.tilt ? s.tilt : s.helmed ? s.helmTilt : NONE); const double c8[8] = {s.stickLen, s.collLen, s.pedZ, s.pedY, s.thrLen, s.colLen, s.qr, s.toe}; for (int c = 0; c < 8; c++) n1(s.controls ? c8[c] / z : NONE); n1(s.controls ? s.grips : 0);
      const double* A[3] = {crew ? 0 : s.pedZs, s.seatZs, s.seatYs}; const int nA[3] = {s.nPedZ, s.nSeatZ, s.nSeatY}; for (int c = 0; c < 3; c++) { const bool on = s.adjusts && A[c] && nA[c] == 2; n1(on ? A[c][0] / z : NONE); n1(on ? A[c][1] / z : NONE); }
      if (sits && s.bounded) { const int c = D.n; n1(0); n1(0); v3(s.p, 1); n1(z); const int from = D.n; D[c] = 1 + roundSeat(V, k, s, D); D[c + 1] = D.n - from; } else n1(0); // (1 more than how many; how many numbers they are)
      const bool rides = bars && s.nSaddle > 0; n1(rides); if (rides) { const auto secs = [&](const double* r, int n) { n1(n); for (int c = 0; c < n; c++, r += 5) { n1(r4((r[0] - at.z) * ps.z / sc)); n1(r4(r[1] * ps.x / sc)); n1(r4((r[2] - at.y) * ps.y / sc)); n1(r4((r[3] - at.y) * ps.y / sc)); n1(r[4] == r[4] && r[4] ? r[4] : 3); n1(r4((0 - at.x) * ps.x / sc)); } }; secs(s.saddle, s.nSaddle); n1(s.nAround); for (int c = 0; c < s.nAround; c++) secs(s.around[c].p, s.around[c].n);
        n1(s.knees ? s.knees : W_NEAR); n1(s.lean == s.lean ? s.lean : 0.35); const V3 here = go(frameOf(V.N.p[o].W), at); const Frame in = undo(frameOf(V.N.p[o].W)); int best = -1; double far = __builtin_inf(); for (int j = 0; j < V.P.n; j++) { const int q = partTop(V, j); if (q < 0 || !told(V, q, T_GRIPS)) continue; const double* W = V.N.p[q].W; const double d = len(V3{W[12], W[13], W[14]} - here); if (d < far) { far = d; best = j; } } // (the grips of whichever part has some nearest)
        V.Q.p[V.Q.n - 1].bars = best; V3 G[2]; int ng = 0; if (best >= 0) { const int q = partTop(V, best); Told t = told(V, q, T_GRIPS); const int n = t.i(); for (int c = 0; c < n && c < 2; c++) { t.there(); const int h = nodeOf(V, q, t.n()); const V3 v = mine(go(in, go(frameOf(V.N.p[h].W), t.v()))); G[ng++] = {r4(v.x), r4(v.y), r4(v.z)}; } if (ng == 2 && G[1].x < G[0].x) { const V3 t2 = G[0]; G[0] = G[1]; G[1] = t2; } }
        n1(ng == 2); if (ng == 2) for (int c = 0; c < 2; c++) { n1(G[c].x); n1(G[c].y); n1(G[c].z); } n1(s.hz0 == s.hz0 ? r4(s.hz0 * ps.z / sc) : NONE); n1(s.legs ? s.hip : NONE); n1(s.legs ? s.knee : NONE); n1(s.stance); }
      memcpy(V.C.more(D.n), D.p, D.n * 8); } }
}
// a seat slid on its rails to where its sitter's posture has it (dz back, dy up, the sitter's own lengths)
static void slid(Vehicle& V, int q, double dz, double dy) {
  const SitR& R = V.Q.p[q]; const int o = partTop(V, R.part); const double s = seatsOf(V, R.part).p[R.seat].s, z = s == s && s ? s : 1; const Frame W = frameOf(V.N.p[o].W);
  each(V, o, [&](int i) { Told t = told(V, i, T_SEAT_RAIL); if (!t || (int)t.n() != R.seat || V.N.p[i].up < 0) return; const Frame in = undo(frameOf(V.N.p[V.N.p[i].up].W)); const V3 d = turn(in, turn(W, V3{0, dy * z, dz * z})); double* p = V.N.p[i].p; p[0] += d.x; p[1] += d.y; p[2] += d.z; }); placeAll(V, o);
}
}
// the fourth: its sitters. Then sitterAt's rows (sitters() of them), and where each one's seat has slid to
EX(vehicleSeats) void vehicleSeats(build::Vehicle* V, int quick, int full) { if (full) build::seatedIn(*V); }
EX(sitters) int sitters(const build::Vehicle* V) { return V->Q.n; }
EX(sitterAt) const double* sitterAt(const build::Vehicle* V, int q) { return V->C.p + V->Q.p[q].from; }
EX(sitterLen) int sitterLen(const build::Vehicle* V, int q) { return (q + 1 < V->Q.n ? V->Q.p[q + 1].from : V->C.n) - V->Q.p[q].from; }
EX(sitterSlid) void sitterSlid(build::Vehicle* V, int q, double dz, double dy) { if (dz || dy) build::slid(*V, q, dz, dy); }
// what sitter q holds on to, if it rides (the grips of the part that is its bars): how many, then each one's node, and where on that
EX(sitterGrips) const double* sitterGrips(const build::Vehicle* V, int q) { using namespace build; double* o = azero<double>(1 + 2 * 4); const int b = V->Q.p[q].bars; if (b < 0) return o; const int top = partTop(*V, b); Told t = told(*V, top, T_GRIPS); if (!t) return o; const int n = t.i(); for (int c = 0; c < n && c < 2; c++) { t.there(); o[1 + c * 4] = nodeOf(*V, top, t.n()); const V3 p = t.v(); o[2 + c * 4] = p.x; o[3 + c * 4] = p.y; o[4 + c * 4] = p.z; } o[0] = n < 2 ? n : 2; return o; }
