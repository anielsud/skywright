// Where one part of a vehicle meets another: fillets at a wing's root, pylons and nacelles, a beam for a row of engines, a canopy's skirt and sill,
// an open cockpit's well. Then what an aircraft wears on its skin: aerials, ports, a ramp's seams, walkways, soot. (kern/fit.cpp runs them in order)
#pragma once
#include "fit.h"
namespace fit {
// ---- fillets: where a wing's root (or tip) section dives into a body, each station along the chord is followed down the wing's skin to where
// it pierces the body, and a concave quarter round swept along that line: wider towards the trailing edge, fading out at its ends
struct Seam { V3 p[37]; int n; V3 up; };
static int fillet(int wi, int bi, Seam* made) {
  const Wing F(PARTS[wi]); const Set body = solids(bi); int nm = 0; if (!body.n) return 0; const double hinge = F.w[9]; struct At { bool on = false, uvs; V3 I, N, out, t, nw; double x, room, uv[2]; };
  for (int end = 0; end < 2; end++) {
    const double sE = end, K = F.oval ? 10 : 4, sN = end ? 1 - 1 / K : 1 / K, R0 = clampd(len(F.at(sE, 0) - F.at(sE, 1)) * 0.075, 0.035, 0.5); const int N = 18; At H[37];
    for (int k = 0; k <= 2 * N; k++) { // (above from the hinge to the leading edge, then below back again)
      const double q = k <= N ? 1 - (double)k / N : (double)(k - N) / N, x = k == N ? 0 : hinge * 0.985 * (0.5 - 0.5 * fcos(PI * q)); const int side = k == N ? 0 : k < N ? 1 : -1;
      const V3 P0 = F.at(sE, x, side), P1 = F.at(sN, x, side), dir = unit(P0 - P1); const Hit h = cast(body, P1, dir, len(P0 - P1) * 1.05); if (!h || h.d < 0.02) continue;
      At a; a.out = dir * -1; V3 nw = unit(cross(a.out, F.at(sE, lo(1, x + 0.01), side ? side : 1) - F.at(sE, hi(0, x - 0.01), side ? side : -1))); if (side && dot(nw, P0 - F.at(sE, hi(0.001, x), 0)) < 0) nw = nw * -1; if (!side) nw = unit(F.at(sE, 0) - F.at(sE, 0.05));
      const V3 t = off(nw, h.n); if (dot(t, t) < 1e-4) continue; a.on = true; a.I = h.p; a.N = h.n; a.t = unit(t); a.nw = nw; a.x = x; a.room = h.d; a.uvs = h.uvs; a.uv[0] = h.uv[0]; a.uv[1] = h.uv[1]; H[k] = a;
    }
    for (int k0 = 0; k0 < 37;) {
      if (!H[k0].on) { k0++; continue; } int k1 = k0; while (k1 < 37 && H[k1].on) k1++; const int n = k1 - k0; if (n >= 4) {
        V3 P[37 * 8]; double uv[37][2]; bool all = true;
        for (int r = 0; r < n; r++) {
          const At& h = H[k0 + r]; const double fade = smooth1(clampd(lo(r, n - 1 - r) / 2.5, 0, 1)), R = lo(h.room * 0.8, R0 * (0.75 + 0.9 * h.x / hinge)) * (0.15 + 0.85 * fade); const V3 A = h.I + h.out * R, g = h.I + h.t * R; const Hit b = cast(body, g + h.N * (R * 1.5 + 0.05), h.N * -1, R * 3 + 0.1); const V3 B = b ? b.p : g;
          if (b && b.uvs) { uv[r][0] = b.uv[0]; uv[r][1] = b.uv[1]; } else if (h.uvs) { uv[r][0] = h.uv[0]; uv[r][1] = h.uv[1]; } else all = false;
          for (int j = 0; j < 8; j++) { const double u = j / 7.0; P[r * 8 + j] = A * ((1 - u) * (1 - u)) + h.I * (2 * u * (1 - u)) + B * (u * u); }
        }
        const At& mid = H[k0 + n / 2]; const V3 out = mid.nw + mid.N; Pen G = pen(); grid(G, P, n, 8, &out); if (all) for (int r = 0; r < n; r++) for (int j = 0; j < 8; j++) { float* q = NUV1.add(2); q[0] = (float)uv[r][0]; q[1] = (float)uv[r][1]; } joint(G, bi, SKIN, PARTS[bi].colour);
        Seam& s = made[nm++]; s.n = n; s.up = mid.N; for (int r = 0; r < n; r++) s.p[r] = P[r * 8 + 7];
      }
      k0 = k1;
    }
  }
  return nm;
}
// a row of rivets just off each fillet's edge on the body, and a maker's plate ahead of a main wing's root
static void filletRivets(const Seam* M, int n, int bi, bool mainWing) {
  for (int m = 0; m < n; m++) { const Seam& e = M[m]; double acc = 0;
    for (int i = 1; i < e.n; i++) { const V3 a = e.p[i - 1], b = e.p[i]; const double L = len(b - a), k = L == 0 ? 1 : L; for (double t = (0.07 - acc) / k; t < 1; t += 0.07 / k) rivet(bi, lerp(a, b, hi(0, t)) + e.up * 0.002, e.up, 0.009); acc += L; acc -= 0.07 * fl(acc / 0.07); }
    if (mainWing && e.n > 6) { const Hit h = snap(solids(bi), e.p[e.n / 2] + FW * 0.35, e.up, 0.15); if (h) plate(bi, h.p + h.n * 0.002, h.n, FW, 0.12); }
  }
}

// ---- pylons: a pod (an engine, a tank) hung near a wing or a body gets one along its top, swept ahead of what carries it and tapering off behind
struct Pylon { bool on = false; int pp, qp; double r, len_; V3 u, w, axis, a0, a1, top; };
static Pylon pylon(int pi, int qi) {
  Pylon Y; const Part &p = PARTS[pi], &q = PARTS[qi]; const double r = p.pod[0] * sizeOf(p.W); const Set S = solids(qi); if (!S.n) return Y;
  const V3 a0 = go(p.W, {0, 0, p.pod[1]}), a1 = go(p.W, {0, 0, p.pod[2]}), axis = unit(a1 - a0), e1 = unit(off(ab(axis.y) < 0.9 ? V3{0, 1, 0} : V3{1, 0, 0}, axis)), e2 = cross(axis, e1); double bd = INF; V3 u = {0, 0, 0};
  for (int k = 0; k < 12; k++) { const double a = k / 12.0 * PI * 2; const V3 d = e1 * fcos(a) + e2 * fsin(a); for (int i = 0; i < 3; i++) { const double f = 0.35 + 0.15 * i; const Hit h = cast(S, lerp(a0, a1, f), d, r + 4); if (h && h.d < bd) { bd = h.d; u = d; } } }
  if (bd == INF || bd < r * 0.97 || bd > r + 3.5) return Y; const V3 w = unit(cross(u, axis)); struct St { bool on; double f; V3 c, top; } T[15]; int b0 = 0, bn = 0;
  for (int i = 0, n = 0; i < 15; i++) { const double f = 0.08 + 0.84 * (i / 14.0); const V3 c = lerp(a0, a1, f); const Hit h = cast(S, c, u, r + 4); T[i] = {h && h.d > r * 0.9, f, c, h.p + u * lo(0.08, r * 0.15)}; n = T[i].on ? n + 1 : 0; if (n > bn) { bn = n; b0 = i - n + 1; } }
  if (bn < 3) return Y; const St* s = T + b0; const double thick = clampd(r * 0.32, 0.035, 0.32), fA = s[0].f, fB = s[bn - 1].f, fF = lo(fA, hi(0.12, fA - 0.4)), fK = hi(fB, lo(0.97, fB + 0.06)); auto mix = [](double a, double b, double t) { return a + (b - a) * t; }; auto H = [&](int k) { return dot(s[k].top - s[k].c, u); };
  auto hAt = [&](double f) { if (f <= fA) return mix(r, H(0), fA > fF ? smooth1((f - fF) / (fA - fF)) : 1); if (f >= fB) return mix(H(bn - 1), r, fK > fB ? smooth1((f - fB) / (fK - fB)) : 0); int k = 0; while (k < bn - 2 && s[k + 1].f < f) k++; return mix(H(k), H(k + 1), (f - s[k].f) / nz1(s[k + 1].f - s[k].f)); };
  V3 P[5 * 17]; for (int j = 0; j <= 16; j++) { const double x = j / 16.0, f = fF + (fK - fF) * x, ht = hi(r * 0.9, hAt(f)), half = thick * 0.5 * lo(1, 2.6 * sq(x) * (1 - x)); const V3 c = lerp(a0, a1, f); P[j] = P[4 * 17 + j] = c + u * (r * 0.88) + w * half; P[17 + j] = c + u * ht + w * half; P[2 * 17 + j] = c + u * ht - w * half; P[3 * 17 + j] = c + u * (r * 0.88) - w * half; }
  Pen G = pen(); const V3 back = w * -1; grid(G, P, 5, 17, &back); joint(G, qi, SKIN, q.colour);
  Y.on = true; Y.pp = pi; Y.qp = qi; Y.r = r; Y.len_ = len(a1 - a0); Y.u = u; Y.w = w; Y.axis = axis; Y.a0 = a0; Y.a1 = a1; V3 t = {0, 0, 0}; for (int i = 0; i < bn; i++) t = t + s[i].top; Y.top = t * (1.0 / bn); return Y;
}
// a propeller engine under a wing carries on behind its cowl, shrinking and rising into the wing's skin
static void nacelle(const Pylon& Y) {
  const Part& p = PARTS[Y.pp]; if (!p.pod[3]) return; const Set S = solids(Y.qp); const double r = Y.r, rs = r * p.pod[3]; double H[24][2], L = 0; int n = 0;
  for (int i = 1; i <= 24; i++) { const double t = i / 24.0 * r * 6; const Hit h = cast(S, Y.a1 + Y.axis * t, Y.u, r * 4); if (!h) break; L = t; H[n][0] = t; H[n++][1] = h.d; } if (L < r * 0.8) return; L += r * 0.4;
  auto hAt = [&](double t) { int b = 0; for (int i = 0; i < n; i++) if (H[i][0] <= t) b = i; return H[b][1]; }; V3 R[15 * 20];
  for (int i = 0; i <= 14; i++) { const double f = i / 14.0, t = f * L, rho = rs * (1 - 0.9 * pw(smooth1(f), 1.3)) + 0.01, rise = hi(0, hAt(lo(t, L - r * 0.4)) + 0.04 - rho) * smooth1(lo(1, f * 1.6)); const V3 c = Y.a1 + Y.axis * (t - 0.02) + Y.u * rise; for (int j = 0; j < 20; j++) { const double a = j / 20.0 * PI * 2; R[i * 20 + j] = c + Y.u * (fcos(a) * rho) + Y.w * (fsin(a) * rho * 1.04); } }
  Pen G = pen(); loft(G, R, 15, 20, false, true); joint(G, Y.pp, SKIN, p.colour);
}
// three pods or more in a row under one wing: one streamlined beam under the skin carries all their pylons
static void beams(Pylon* Y, int n) {
  if (n < 3) return; V3 span = Y[n - 1].top - Y[0].top; if (dot(span, span) < 1e-6) return; span = unit(span); msort(Y, n, [&](const Pylon& a, const Pylon& b) { return dot(a.top, span) < dot(b.top, span); });
  for (int k0 = 0, k1; k0 < n; k0 = k1) {
    k1 = k0 + 1; while (k1 < n && len(Y[k1].top - Y[k1 - 1].top) < 5.5 * hi(Y[k1].r, Y[k1 - 1].r)) k1++; const int m = k1 - k0; if (m < 3) continue; const Pylon* R = Y + k0;
    double rA = 0, lA = 0; V3 d = {0, 0, 0}, u = d; for (int i = 0; i < m; i++) { rA += R[i].r / m; lA += R[i].len_ / m; d = d + R[i].axis; u = u + R[i].u; } d = unit(d); u = unit(u); const double Lh = clampd(lA * 0.4, 0.3, 3), T = clampd(rA * 0.5, 0.06, 0.6); const V3 sp = unit(R[m - 1].top - R[0].top);
    V3* c = anew<V3>(m + 4); double* sc = anew<double>(m + 4); for (int i = 0; i < m; i++) { c[i + 2] = R[i].top - u * (T * 0.55) + d * (Lh * 0.1); sc[i + 2] = 1; } c[0] = c[2] - sp * (rA * 1.1); c[1] = c[2] - sp * (rA * 0.55); c[m + 2] = c[m + 1] + sp * (rA * 0.55); c[m + 3] = c[m + 1] + sp * (rA * 1.1); sc[0] = sc[m + 3] = 0.25; sc[1] = sc[m + 2] = 0.8;
    V3* P = anew<V3>((m + 4) * 18); for (int i = 0; i < m + 4; i++) for (int j = 0; j < 18; j++) { const double a = j / 18.0 * PI * 2, x = fcos(a), y = fsin(a); P[i * 18 + j] = c[i] - d * (x * Lh * sc[i] * (x > 0 ? 1 : 1.35)) + u * (y * T * sc[i] * (1 - 0.35 * hi(0, -x))); }
    Pen G = pen(); loft(G, P, m + 4, 18, true, true); joint(G, R[0].qp, SKIN, PARTS[R[0].pp].colour);
    for (int i = 1; i < m + 2; i++) for (int k = 0; k < 12; k++) rivet(R[0].qp, lerp(c[i], c[i + 1], k / 12.0) - u * T, u * -1, 0.012); plate(R[0].qp, c[1] - u * (T * 0.92), u * -1, sp, 0.16);
  }
}

// ---- canopies skinBlend.js left alone: a skirt from the base down to the skin, a sill along the seam
static const double *TANDEM_W, *TANDEM_H; static int nTANDEM; // (the tandem canopy's half width and height along it, [z v])
static double along1(const double* a, int n, double z) { if (z <= a[0]) return a[1]; if (z >= a[n * 2 - 2]) return a[n * 2 - 1]; int l = 0, h = n - 1; while (h - l > 1) { const int m = (l + h) >> 1; if (a[m * 2] <= z) l = m; else h = m; } const double *p = a + l * 2, *q = a + h * 2; return p[1] + (q[1] - p[1]) * ((z - p[0]) / nz1(q[0] - p[0])); }
// a point of the glass, in the part: th round the base from the front, ph up from it over the top
static V3 glassAt(int kind, double th, double ph) {
  const double s = fsin(th), c = fcos(th); if (kind == C_BUBBLE) return {0.45 * fcos(ph) * s, 0.425 * fsin(ph), -fcos(ph) * c}; if (kind == C_OPEN) return {0.42 * s, 0, -0.58 * c};
  if (kind == C_FIGHTER) { static const double Q[5][2] = {{-1.6, 0.02}, {-0.8, 0.42}, {0.3, 0.5}, {1.4, 0.3}, {2.0, 0.04}}; static double C[41][2]; static bool got = false; if (!got) { spline(Q, 5, 40, C); got = true; }
    const double f = th < PI ? th / PI : (2 * PI - th) / PI, z = -1.45 + 3.3 * f; double r = 0.04; for (int i = 1; i < 41; i++) if (C[i][0] >= z) { r = C[i - 1][1] + (C[i][1] - C[i - 1][1]) * ((z - C[i - 1][0]) / nz1(C[i][0] - C[i - 1][0])); break; } r = hi(0.05, r) * 0.98; return {(th < PI ? 1 : -1) * r * fcos(ph), 1.15 * r * fsin(ph), z}; }
  const double z = -(TANDEM_W[nTANDEM * 2 - 2] - 0.04) * c, a = (s >= 0 ? 1 : -1) * (PI / 2 - ph), ca = fcos(a), w = along1(TANDEM_W, nTANDEM, z), h = along1(TANDEM_H, nTANDEM, z); return {fsin(a) * w, -0.06 + (h + 0.06) * sgn(ca) * pw(ab(ca), 0.75), z};
}
// a mesh cut by a value a point: what rays meet and what goes back to the page
static void cutObj(Obj& o, const float* val) {
  Geo g = {o.P, o.N, o.more, 0, o.nv, o.ni, o.size, 0}; if (!o.N) return; if (o.ix) { u32* x = anew<u32>(o.ni); for (int i = 0; i < o.ni; i++) x[i] = o.iw == 2 ? ((const u16*)o.ix)[i] : ((const u32*)o.ix)[i]; g.ix = x; } else { g.ni = o.nv; u32* x = anew<u32>(o.nv); for (int i = 0; i < o.nv; i++) x[i] = i; g.ix = x; }
  if (!trimmed(g, val)) return; o.P = g.P; o.N = g.N; o.more = g.more; o.ix = g.ix; o.iw = 4; o.nv = g.nv; o.ni = g.ni; o.T = 0; o.f |= CUT;
}
static const double TANDEM_FLOOR = -0.72;
// a canopy sunk into its body: the skin inside the glass that faces up is cut away, and a tub goes from the seam down to the floor
static void opening(int ci, const Set& S, const V3* seam, int n, V3 up) {
  const Part& p = PARTS[ci]; const Fr& I = INV[ci]; V3 R[3 * 40]; const double K[3][3] = {{0, 1, 1}, {0.55, 0.95, 0.97}, {1, 0.86, 0.9}}; double* w = anew<double>(7 + 360); w[0] = w[2] = INF; w[1] = w[3] = -INF; w[4] = INF; w[5] = 3; w[6] = n; Told t(T_TUB); say(ci); say(n);
  for (int r = 0; r < 3; r++) for (int i = 0; i < n; i++) { V3 q = go(I, seam[i]); q = {q.x * K[r][1], q.y + (TANDEM_FLOOR - q.y) * K[r][0], q.z * K[r][2]}; R[r * n + i] = go(p.W, q); say(q); memcpy(w + 7 + (r * n + i) * 3, &q, 24); w[0] = lo(w[0], q.x); w[1] = hi(w[1], q.x); w[2] = lo(w[2], q.z); w[3] = hi(w[3], q.z); if (r == 2) w[4] = lo(w[4], q.y); }
  sectionRoom(n); const double slack = 0.007; /* (interior.js WELL_SLACK) */
  for (int k = 0; k < S.n; k++) { Obj& o = OBJ[S[k]]; if (!o.N) continue; float* val = anew<float>(o.nv); for (int i = 0; i < o.nv; i++) { if (dot(facingOut(o.I, at3(o.N + i * 3)), up) < 0.2) { val[i] = 1; continue; } const V3 v = go(I, go(o.W, at3(o.P + i * 3))); val[i] = (float)(slack - well(w, slack, v.x, v.y, v.z)); } cutObj(o, val); }
  Pen G = pen(); loft(G, R, 3, n, false, true); G.flip(); joint(G, ci, TUBSKIN, 0, false);
}
// An open cockpit on a body not reshaped round it (a car's tub): the deck is cut away inside the coaming, and a well goes down to the floor and
// forward under the deck, so the legs go under the cowl
static const double OW_A = 0.37, OW_B = 0.53, OW_FW = 0.24, OW_FOOT = 0.45, OW_FLOOR = -0.58;
static void openWell(int ci, const Set& S) {
  const Part& p = PARTS[ci]; const Fr& I = INV[ci]; const V3 down = way(p.W, {0, -1, 0}), up = down * -1; auto L = [&](double x, double y, double z) { return go(p.W, {x, y, z}); }; auto yOf = [&](const Hit& h) { return go(I, h.p).y; };
  const Hit deck = cast(S, L(0, 1.5, 0), down, 4); if (!deck) return; const double dy = yOf(deck); const Hit bot = cast(S, L(0, dy - 0.02, 0), down, 4, true); const double fl_ = bot ? hi(OW_FLOOR, yOf(bot) + 0.015) : OW_FLOOR; if (dy - fl_ < 0.2) return;
  auto ze = [](double x) { return -OW_B * sq(hi(0, 1 - x / OW_A * (x / OW_A))); }; const double zf = ze(OW_FW) - OW_FOOT, th0 = fasin(OW_FW / OW_A); V3 W2[2 * 41], T[3][2 * 9]; double cy[9];
  for (int k = 0; k <= 40; k++) { const double th = th0 + (2 * PI - 2 * th0) * (k / 40.0), x = OW_A * fsin(th), z = -OW_B * fcos(th); const Hit h = cast(S, L(x * 1.04, dy + 1, z * 1.04), down, 3); W2[k] = L(x, (h ? yOf(h) : dy) - 0.004, z); W2[41 + k] = L(x, fl_, z); }
  for (int k = 0; k <= 8; k++) { const double z = zf + (ze(OW_FW) - zf) * (k / 8.0); const Hit h = cast(S, L(0, fl_ + 0.05, z), up, 2, true); cy[k] = hi(fl_ + 0.15, (h ? yOf(h) : dy) - 0.015); for (int s = 0; s < 2; s++) { T[s][k] = L(s ? OW_FW : -OW_FW, cy[k], z); T[s][9 + k] = L(s ? OW_FW : -OW_FW, fl_, z); } }
  { Obj& o = OBJ[deck.o]; const double mid = (dy + fl_) / 2; float* val = anew<float>(o.nv); for (int i = 0; i < o.nv; i++) { const V3 v = go(I, go(o.W, at3(o.P + i * 3))); val[i] = (float)hi(hyp2(v.x / OW_A, v.z / OW_B) - 1, (mid - v.y) * 3); } cutObj(o, val); }
  auto put = [&](const V3* P, int R, int C) { Pen G = pen(); grid(G, P, R, C, 0); joint(G, ci, DUCT, 0x2a2c30); }; put(W2, 2, 41); put(T[0], 2, 9); put(T[1], 2, 9);
  { const V3 f[4] = {L(-OW_FW, cy[0], zf), L(OW_FW, cy[0], zf), L(-OW_FW, fl_, zf), L(OW_FW, fl_, zf)}; put(f, 2, 2); }
  { V3 c[9 * 17], f[11 * 33]; for (int i = 0; i <= 8; i++) for (int j = 0; j <= 16; j++) { const double x = -OW_FW + 2 * OW_FW * (j / 16.0), z = zf + (ze(x) - zf) * (i / 8.0); const int k = (int)lo(8, jround((z - zf) / (ze(OW_FW) - zf) * 8)); c[i * 17 + j] = L(x, k >= 0 ? cy[k] : dy, z); } put(c, 9, 17);
    for (int i = 0; i <= 10; i++) for (int j = 0; j <= 32; j++) { const double x = -OW_A + 2 * OW_A * (j / 32.0), z0 = ab(x) <= OW_FW ? zf : ze(x), z1 = -ze(x); f[i * 33 + j] = L(x * 0.999, fl_, z0 + (z1 - z0) * (i / 10.0)); } put(f, 11, 33); }
}
static void seat(int ci, int bi) {
  const Part &c = PARTS[ci], &b = PARTS[bi]; const Set S = solids(bi); const V3 down = way(c.W, {0, -1, 0}), up = down * -1, mid = c.W.t; const int kind = c.canopy, n = kind == C_BUBBLE ? 36 : kind == C_OPEN ? 28 : 40; V3 s[40], h[40];
  for (int k = 0; k < n; k++) {
    const double th = (double)k / n * PI * 2; const V3 base = go(c.W, glassAt(kind, th, 0)); s[k] = h[k] = base; const Hit t = cast(S, base + up * 2.5, down, 6); if (!t || (len(t.p - base) > 0.7 && dot(t.p - base, down) > 0)) continue; // (nothing close below)
    if (!(dot(t.p - base, up) > 0) || kind == C_OPEN) { h[k] = t.p; continue; }
    double l = 0, g = PI / 2; for (int i = 0; i < 7; i++) { const double ph = (l + g) / 2; const V3 q = go(c.W, glassAt(kind, th, ph)); const Hit a = cast(S, q + up * 2.5, down, 6); if (a && dot(a.p - q, up) > 0) l = ph; else g = ph; } s[k] = h[k] = go(c.W, glassAt(kind, th, l)); // (where the glass comes out of the body)
  }
  if (kind == C_TANDEM) opening(ci, S, s, n, up);
  V3 P[5 * 40]; for (int j = 0; j <= 4; j++) for (int k = 0; k < n; k++) { const double u = j / 4.0; P[j * n + k] = lerp(s[k], h[k], u) + unit(off(s[k] - mid, up)) * (len(h[k] - s[k]) * 0.35 * u * u); }
  const V3 out = s[n / 4] - mid; { Pen G = pen(); grid(G, P, 5, n, &out, true); joint(G, ci, SKIN, b.colour); } { Pen G = pen(); tube(G, s, n, true, n * 3, kind == C_OPEN ? 0.045 : 0.03, 6); joint(G, ci, SKIN, kind == C_OPEN ? c.colour : b.colour); } if (kind == C_OPEN) openWell(ci, S);
}

// ---- what stands on the skin
static Vec<Box> ROOM; // (each part's box, a little wider: a fitting isn't put inside another part)
static bool taken(V3 p, int self) { for (int i = 0; i < ROOM.n; i++) if (i != self && in(ROOM[i], p)) return true; return false; }
static void blade(Pen& G, double h) { // (a swept aerial: its foot at the origin, up +y, forward -z)
  double p[18][2] = {{-h * 0.55, 0}, {h * 0.45, 0}, {h * 0.35, h * 0.25}}; int n = 3; for (int i = 1; i <= 12; i++) { const double t = i / 12.0, k = 1 - t; p[n][0] = h * (k * k * 0.35 + 2 * k * t * 0.3 + t * t * 0.1); p[n++][1] = h * (k * k * 0.25 + 2 * k * t + t * t); } p[n][0] = -h * 0.05; p[n++][1] = h; p[n][0] = -h * 0.45; p[n++][1] = h * 0.15;
  const double d = hi(0.008, h * 0.06); extrude(G, p, n, d); for (int i = 0; i < G.nv(); i++) G.P(i)[2] -= (float)(d / 2); G.put(aboutY(PI / 2));
}
static void bodyFurniture(int pi) {
  const Part& p = PARTS[pi]; if (!p.nProf) return; const Set S = solids(pi); const double (*pr)[2] = (const double(*)[2])p.prof; const double z0 = pr[0][0], z1 = pr[p.nProf - 1][0]; double rm = 0; for (int i = 0; i < p.nProf; i++) rm = hi(rm, pr[i][1]); rm *= hi(p.body[0], p.body[1]); const double k = hi(p.scale[0], p.scale[1]), R = rm * k; if (R < 0.2 || p.is(BOOM)) return;
  auto rise = [&](double z) { const double t = clampd((z - z0) / (z1 - z0) * 256, 0, 256); const int i = (int)lo(255, fl(t)); return p.rise[i] + (p.rise[i + 1] - p.rise[i]) * (t - i); };
  auto skin = [&](double f, double a) { const double z = z0 + (z1 - z0) * f; const V3 to = go(p.W, {0, rise(z), z}), from = go(p.W, V3{0, rise(z), z} + V3{fsin(a), fcos(a), 0} * (rm * 3)); return cast(S, from, unit(to - from), len(to - from)); }; // (f of the way along; a round it: 0 the top, a quarter turn the right)
  { const double A[4][3] = {{0.56, 0, clampd(R * 0.22, 0.09, 0.42)}, {0.44, PI, clampd(R * 0.14, 0.07, 0.3)}, {0.3, 0, R * 0.12}, {0.62, PI, R * 0.1}}; for (int i = 0; i < (R > 1.2 ? 4 : 2); i++) { const Hit h = skin(A[i][0], A[i][1]); if (!h || taken(h.p + h.n * (A[i][2] * 0.5), pi)) continue; Pen G = pen(); blade(G, A[i][2]); G.put(frameAt(h.p, h.n, FW)); small(G, pi, BLACK); } }
  for (int s = 1; s >= -1; s -= 2) { const Hit h = skin(R > 1 ? 0.18 : 0.62, s * PI / 2 * 0.95); if (!h) continue; const double a = R > 1 ? 0.07 : 0.035, b = R > 1 ? 0.03 : 0.015; { Pen G = pen(); cyl(G, a, a, 0.006, 14); G.put(frameAt(h.p, h.n, FW)); small(G, pi, ALU); } Pen G = pen(); cyl(G, b, b, 0.008, 10); G.put(frameAt(h.p, h.n, FW)); small(G, pi, BLACK); } // (static ports)
  if (p.body[3] != p.body[2]) { // a loading ramp under the upswept tail: its seams, the hinge with its knuckles, a crew door with a window each side
    const double r0 = p.body[2], r1 = p.body[3], door = p.body[4], aS = 0.85; auto fz = [&](double z) { return (z - z0) / (z1 - z0); }; Hit H[11]; int n = 0;
    auto run = [&](double za, double zb, double a0, double a1, double r) { n = 0; for (int i = 0; i <= 10; i++) { const Hit h = skin(fz(za + (zb - za) * (i / 10.0)), a0 + (a1 - a0) * (i / 10.0)); if (h) H[n++] = h; } if (n < 2) return; V3 q[11]; for (int i = 0; i < n; i++) q[i] = H[i].p + H[i].n * (0.006 * k); Pen G = pen(); line(G, q, n, r * k, 4, n * 3); small(G, pi, MATTE, 0x0b0c0e); };
    for (int s = 1; s >= -1; s -= 2) run(r0, r1, PI - s * aS, PI - s * aS, 0.012); run(r1, r1, PI - aS, PI + aS, 0.012); run(r0, r0, PI - aS, PI + aS, 0.02);
    for (int i = 1; i < n - 1; i += 3) { Pen G = pen(); cyl(G, 0.045 * k, 0.045 * k, 0.16 * k, 10); G.put(aboutZ(PI / 2)); G.put(frameAt(H[i].p + H[i].n * (0.01 * k), H[i].n, FW)); small(G, pi, DARK); }
    if (door == door) for (int s = 1; s >= -1; s -= 2) { const double d0 = door - 0.45, d1 = door + 0.45, a0 = s * (PI / 2 - 0.32), a1 = s * (PI / 2 + 0.42); run(d0, d1, a0, a0, 0.012); run(d0, d1, a1, a1, 0.012); run(d0, d0, a0, a1, 0.012); run(d1, d1, a0, a1, 0.012); const Hit w = skin(fz(door), s * (PI / 2 - 0.18)); if (w) { Pen G = pen(); cyl(G, 0.13 * k, 0.13 * k, 0.012, 18); G.put(frameAt(w.p, w.n, FW)); small(G, pi, WINDSCREEN); } }
  }
  if (R > 1.2) for (int e = 0; e < 2; e++) { const Hit h = skin(e ? 0.5 : 0.42, e ? PI : 0); if (!h || taken(h.p + h.n * 0.1, pi)) continue; { Pen G = pen(); cyl(G, 0.12, 0.14, 0.04, 14); G.put(frameAt(h.p, h.n, FW)); joint(G, pi, BLACK); } // (beacons)
    Pen G = pen(); sphere(G, 12, 6, 0, PI * 2, 0, PI / 2); G.scale(0.1, 0.1, 0.1); G.put(frameAt(h.p + h.n * 0.03, h.n, FW)); for (int i = 0; i < G.nv(); i++) { float* q = NUV.add(2); q[0] = 1; q[1] = 0; } place(G, INV[pi]); done(G, {pi, G_PART, LAMP, 0, 0}); }
  if (p.is(FIGHTERBODY)) { // (formation lights, a pitot boom on the nose)
    for (int s = 1; s >= -1; s -= 2) { const Hit h = skin(0.25, s * PI / 2 * 0.8); if (!h) continue; Pen G = pen(); box(G, 0.05, 0.006, 0.36, {0, 0, 0}); G.put(frameAt(h.p, h.n, FW)); joint(G, pi, FORMATION); }
    const V3 nose = go(p.W, {0, rise(z0), z0}); if (!taken(nose, pi)) { Pen G = pen(); bar(G, nose - FW * 0.05, nose + FW * 1.1, 0.045, 0.02, 8); joint(G, pi, STEEL); } }
  if (p.is(AIRLINER)) { Pen G = pen(); disc(G, 0.2, 16); G.put(frameAt(go(p.W, {0, rise(z1), z1}), FW * -1, {0, 1, 0})); joint(G, pi, EXHAUST); }
}
// a worn leading edge; on a main wing a walkway by the root, a fuel cap and (light aircraft, the left one) a pitot tube
static void wingFurniture(int pi, int root) {
  const Part& p = PARTS[pi]; if (p.is(ALLMOVING)) return; const Wing F(p); const double span = len(F.at(0, 0.3, 1) - F.at(1, 0.3, 1)); const bool main = p.is(MAIN);
  if (span > 1.2 && F.w[3] >= (main ? 4 : 2.4)) { V3 P[25 * 7]; for (int i = 0; i <= 24; i++) for (int j = 0; j <= 6; j++) { const double v = j / 6.0; P[i * 7 + j] = F.at(0.015 + 0.97 * (i / 24.0), hi(0.0005, ab(v - 0.5) * 2 * 0.045), v < 0.5 ? -1 : 1, 0.0025); } const V3 out = F.at(0.5, 0) - F.at(0.5, 0.3); Pen G = pen(); grid(G, P, 25, 7, &out); uvs(G, 25, 7, span / 24 / 1.5, 1 / 6.0); joint(G, pi, WEAR, 0, false); }
  if (!main) return;
  if (root >= 0) { Box B; for (int i = 0; i < OBJ.n; i++) if (OBJ[i].part == root && !(OBJ[i].f & GONE)) { const Obj& o = OBJ[i]; if (o.wb.a.x <= o.wb.b.x) { grow(B, o.wb.a); grow(B, o.wb.b); } } const V3 c = (B.a + B.b) * 0.5; // (only where the root really meets that body)
    if (in(wider(B, 0.3), F.at(0, 0.3)) && dot(F.at(0.05, 0.3) - c, UP) < 0) { const double s0 = lo(0.2, 0.18 / span + 0.01), s1 = s0 + lo(0.2, 0.42 / span); V3 P[5 * 7]; for (int i = 0; i <= 4; i++) for (int j = 0; j <= 6; j++) P[i * 7 + j] = F.at(s0 + (s1 - s0) * (i / 4.0), 0.12 + 0.4 * (j / 6.0), 1, 0.003); const V3 out = F.at(0.1, 0.3, 1) - F.at(0.1, 0.3, -1); Pen G = pen(); grid(G, P, 5, 7, &out); uvs(G, 5, 7, 0.25, 1 / 6.0); joint(G, pi, WALKWAY, 0, false); } }
  { const V3 q = F.at(0.45, 0.3, 1, 0.002), n = unit(F.at(0.45, 0.3, 1) - F.at(0.45, 0.3, -1)), fw = unit(F.at(0.45, 0) - F.at(0.45, 0.5)); { Pen G = pen(); cyl(G, 0.055, 0.06, 0.012, 16); G.put(frameAt(q, n, fw)); small(G, pi, ALU); } Pen G = pen(); box(G, 0.07, 0.01, 0.015, {0, 0, 0}); G.put(frameAt(q + n * 0.01, n, fw)); small(G, pi, STEEL); }
  if (dot(F.at(1, 0.3) - F.at(0, 0.3), RIGHT) < 0 && F.w[3] < 3 && span > 2) { const V3 a = F.at(0.62, 0.2, -1), n = unit(a - F.at(0.62, 0.2, 1)), b = a + n * 0.14, le = F.at(0.62, 0) - F.at(0.62, 0.2), t = b + unit(le) * (len(le) + 0.22); { Pen G = pen(); bar(G, a, b, 0.035, 0.012); small(G, pi, ALU); } Pen G = pen(); bar(G, b, t, 0.018, 0.018, 6); small(G, pi, ALU); }
}
// soot streaks along whatever skin is behind an exhaust
static void soot(int pi) {
  const Part& p = PARTS[pi]; const int q = p.parent; const Set S = those([&](const Obj& o) { return (o.f & SOLID) && (o.part == pi || (q >= 0 && o.part == q)); });
  for (int s = 1; s >= -1; s -= 2) { const V3 c0 = go(p.W, {s * p.pod[5], p.pod[6], p.pod[7]}), out = unit(c0 - go(p.W, {0, 0, p.pod[7]})), aft = FW * -1, ac = unit(cross(out, aft)); const double L = p.pod[4] * p.lin; V3 P[11 * 5]; int n = 0;
    for (; n <= 10; n++) { const double u = n / 10.0, w = 0.06 + 0.32 * u; int j = 0; for (; j <= 4; j++) { const Hit h = cast(S, c0 + aft * (u * L) + ac * ((j / 4.0 - 0.5) * w) + out * 0.6, out * -1, 1.5); if (!h) break; P[n * 5 + j] = h.p + h.n * 0.004; } if (j < 5) break; } if (n < 3) continue;
    Pen G = pen(); grid(G, P, n, 5, &out); uvs(G, n, 5, 0.1, 0.25); joint(G, pi, SOOT, 0, false); }
}
}
