// The roads into the ground: cut and filled into a height grid (roadgrade.js carveGrid, pinUnder), a city's open ground at its pavements'
// level (roads.js cityGround), the index physics stands on (roads.js roadSurface, roadgrade.js RoadSurface). In an instance of its own, over the roads net.h
// gathers (N: those the baked layout hasn't whole, and those with a deck or a tube), given up with its memory after. The same
// operations in the same order, on doubles kept in the same floats: the same bits (tools/test/netkern.js).
#pragma once
#include "net.h"
#include "ground.h"
static const double PIN = 0.05, C_REACH = 36;
struct Boxes { int n; const i32 *H, *I; const double* D; }; static Boxes BX; // (kern/netJunc.h Junc::shape's)
EX(boxesSet) void boxesSet(int n, const i32* H, const i32* I, const double* D) { BX = {n, H, I, D}; }
struct Core { double half, size, wl; i32 city, pad; }; static Core CO;
EX(coreSet) void coreSet(double half, double size, double wl, int city) { CO = {half, size, wl, city, 0}; }
static inline bool onLay(int k) { return N.lay && N.lay[k]; }

struct Pin {
  float* H; int R, W, np; double st, half, q[8], A[32], B[32], *poly, *tmp;
  void clip(double ax, double az, double nx, double nz) { int m = 0; for (int k = 0; k < np; k += 2) { const int k2 = (k + 2) % np; const double px = poly[k], pz = poly[k + 1], qx = poly[k2], qz = poly[k2 + 1], dp = (px - ax) * nx + (pz - az) * nz, dq = (qx - ax) * nx + (qz - az) * nz; if (dp >= 0) { tmp[m++] = px; tmp[m++] = pz; } if ((dp >= 0) != (dq >= 0)) { const double t = dp / (dp - dq); tmp[m++] = px + (qx - px) * t; tmp[m++] = pz + (qz - pz) * t; } } double* s = poly; poly = tmp; tmp = s; np = m; }
  HOT void pin(int nq, double r0, double rx, double rz, double low) {
    double x0 = INF, x1 = -INF, z0 = INF, z1 = -INF; for (int k = 0; k < nq; k += 2) { x0 = lo(x0, q[k]); x1 = hi(x1, q[k]); z0 = lo(z0, q[k + 1]); z1 = hi(z1, q[k + 1]); }
    const double fi0 = hi(0, fl((x0 + half) / st)), fi1 = lo(R - 1, fl((x1 + half) / st)), fj0 = hi(0, fl((z0 + half) / st)), fj1 = lo(R - 1, fl((z1 + half) / st)); if (!(fi0 <= fi1 && fj0 <= fj1)) return;
    for (int gj = (int)fj0; gj <= (int)fj1; gj++) for (int gi = (int)fi0; gi <= (int)fi1; gi++) for (int h = 0; h < 2; h++) {
      const int ka = gj * W + gi, kb = ka + W, t0 = h ? kb : ka, t1 = h ? kb + 1 : kb, t2 = ka + 1; if (H[t0] <= low && H[t1] <= low && H[t2] <= low) continue; const double xa = -half + gi * st, za = -half + gj * st;
      for (int it = 0; it < 4; it++) {
        const double a = H[ka], b = H[kb], c = H[kb + 1], d = H[ka + 1], px = h == 0 ? (d - a) / st : (c - b) / st, pz = h == 0 ? (b - a) / st : (c - d) / st, c0 = (h == 0 ? a : b + d - c) - px * xa - pz * za - r0, cx = px - rx, cz = pz - rz;
        if (it == 0) { double mx = -INF; for (int k = 0; k < nq; k += 2) mx = hi(mx, c0 + cx * q[k] + cz * q[k + 1]); if (mx <= 1e-4) break;
          poly = A; tmp = B; for (int k = 0; k < nq; k++) poly[k] = q[k]; np = nq; if (h == 0) { clip(xa, za, 1, 0); clip(xa, za, 0, 1); clip(xa + st, za, -1, -1); } else { clip(xa + st, za, -1, 0); clip(xa, za + st, 0, -1); clip(xa + st, za, 1, 1); } if (np < 6) break; }
        double worst = 1e-4, wx = 0, wz = 0; for (int k = 0; k < np; k += 2) { const double e = c0 + cx * poly[k] + cz * poly[k + 1]; if (e > worst) { worst = e; wx = poly[k]; wz = poly[k + 1]; } } if (worst <= 1e-4) break;
        if (it == 3) { H[t0] = (float)(H[t0] - worst); H[t1] = (float)(H[t1] - worst); H[t2] = (float)(H[t2] - worst); break; }
        const double u = (wx - xa) / st, v = (wz - za) / st, w0 = h == 0 ? 1 - u - v : 1 - u, w1 = h == 0 ? v : u + v - 1, w2 = h == 0 ? u : 1 - v, s2 = w0 * w0 + w1 * w1 + w2 * w2;
        H[t0] = (float)(H[t0] - worst * hi(0, w0) / s2); H[t1] = (float)(H[t1] - worst * hi(0, w1) / s2); H[t2] = (float)(H[t2] - worst * hi(0, w2) / s2);
      }
    }
  }
};
// H: (R + 1)^2 heights at spacing st: every gathered road off the layout cut and filled in, the ground pinned under them and the junctions' boxes;
// then every height off the water level (netWork.js shoreSnap)
EX(carve) void carve(float* H, int R, double st, double bench) {
  areset(); const int W = R + 1, NN = W * W; const double half = CO.half, wl = CO.wl, reach = st * bench + 46, b0 = st * bench; float *bd = anew<float>(NN), *by = anew<float>(NN); for (int k = 0; k < NN; k++) bd[k] = __builtin_inff();
  auto near = [&](int r) {
    const int o = N.start[r], n = N.start[r + 1] - o; const double hw = N.prop(r).width / 2 + R_VERGE, *X = N.x + o, *Y = N.y + o, *Z = N.z + o; const u8* f = N.pf + o;
    for (int i = 0; i < n; i++) {
      if (f[i] & 5) continue; const double px = X[i], py = Y[i], pz = Z[i], i0 = jround((px + half) / st), j0 = jround((pz + half) / st); const bool portal = (i + 1 < n && (f[i + 1] & 4)) || (i + 2 < n && (f[i + 2] & 4)) || (i > 0 && (f[i - 1] & 4)) || (i > 1 && (f[i - 2] & 4));
      const double g = H[(int)clampd(j0, 0, R) * W + (int)clampd(i0, 0, R)], rl = portal ? b0 : lo(reach, st * bench + ab(py - g) / R_FILL + st), rr = __builtin_ceil((hw + rl) / st), L = hw + rl, L2 = L * L * (1 + 1e-9) + 1e-9;
      for (int j = (int)hi(0, j0 - rr), j1 = (int)hi(-1, lo(R, j0 + rr)); j <= j1; j++) {
        const double dz = -half + j * st - pz, dz2 = dz * dz; if (dz2 > L2) continue; const double dxm = sq(L2 - dz2), a = hi(hi(0, i0 - rr), fl((px - dxm + half) / st) - 1), b = lo(lo(R, i0 + rr), __builtin_ceil((px + dxm + half) / st) + 1); if (!(a <= b)) continue; const int row = j * W;
        for (int ii = (int)a; ii <= (int)b; ii++) { const double dx = -half + ii * st - px, bk = bd[row + ii], lim = (bk < rl ? bk : rl) + hw; if (lim < -1e-6 || dx * dx + dz2 > lim * lim * (1 + 1e-9) + 1e-9) continue; const double e = hyp2(dx, dz) - hw; if (e < bk && e < rl) { bd[row + ii] = (float)e; by[row + ii] = (float)py; } }
      }
    }
  };
  for (int r = 0; r < N.R; r++) if (!onLay(r)) hot(near, r);
  runs(NN, [=](int a, int b) { for (int k = a; k < b; k++) { const float bk = bd[k]; if (bk == __builtin_inff()) continue; const double h0 = H[k], y = by[k], eb = bk - b0; double h = eb <= 0 ? y - 0.05 : clampd(h0, y - R_FILL * eb, y + R_CUT * eb); if (h0 < wl && eb > 0) h = h0; if (h < h0) h = hi(h, lo(h0, wl + 0.3)); H[k] = (float)h; } });
  Pin P; P.H = H; P.R = R; P.W = W; P.st = st; P.half = half; double* q = P.q;
  auto under = [&](int r) {
    const int o = N.start[r], n = N.start[r + 1] - o, pf = N.prop(r).f(); const bool cl = pf & P_CLOSED; const double hw = N.prop(r).width / 2 + (CO.city && (pf & (P_MAIN | P_STREET)) && !(pf & P_BAKED) ? N.prop(r).pave : R_VERGE), *X = N.x + o, *Y = N.y + o, *Z = N.z + o; const u8* f = N.pf + o;
    auto frame = [&](int i, double& fx, double& fz) { const int a = cl ? (i - 1 + n) % n : i ? i - 1 : 0, b = cl ? (i + 1) % n : i + 1 < n ? i + 1 : n - 1; const double dx = X[b] - X[a], dz = Z[b] - Z[a]; double l = hyp2(dx, dz); if (l == 0) l = 1; fx = -dz / l; fz = dx / l; };
    if (!n) return; double ax, az, bx, bz; frame(0, ax, az);
    for (int i = 0; i < (cl ? n : n - 1); i++, ax = bx, az = bz) {
      const int j = (i + 1) % n; frame(j, bx, bz); if (((f[i] & 1) && (f[j] & 1)) || ((f[i] | f[j]) & 4)) continue; const double Ax = X[i], Az = Z[i], Bx = X[j], Bz = Z[j], dx = Bx - Ax, dz = Bz - Az, L2 = dx * dx + dz * dz; if (L2 < 1e-6) continue;
      q[0] = Ax - ax * hw; q[1] = Az - az * hw; q[2] = Bx - bx * hw; q[3] = Bz - bz * hw; q[4] = Bx + bx * hw; q[5] = Bz + bz * hw; q[6] = Ax + ax * hw; q[7] = Az + az * hw;
      const double g = (Y[j] - Y[i]) / L2, rx = g * dx, rz = g * dz; P.pin(8, Y[i] - PIN - rx * Ax - rz * Az, rx, rz, lo(Y[i], Y[j]) - PIN);
    }
  };
  for (int r = 0; r < N.R; r++) if (!onLay(r)) hot(under, r);
  for (int b = 0; b < BX.n; b++) {
    const i32 *h = BX.H + b * 16, *I = BX.I + h[12]; const double* D = BX.D + h[13] + 7; const int nb = h[7], nv = h[8], nt = h[9], np = h[10]; const double *V = h[11] ? D + nb * 3 : D, *Y = D + nb * 3 + (h[11] ? nv * 2 : 0), *R0 = Y + nv * 2 + h[5] * 4 + h[6]; const i32 *T = I + h[3] + h[4] + h[5] * 3 + h[6] * 3 + nb, *M = T + nt;
    for (int t = 0; t < nt; t += 3) { const int a = T[t], u = T[t + 1], c = T[t + 2]; for (int k = 0; k < 3; k++) { q[k * 2] = V[T[t + k] * 2]; q[k * 2 + 1] = V[T[t + k] * 2 + 1]; }
      const double ax = V[a * 2], az = V[a * 2 + 1], ay = Y[a], by_ = Y[u], cy = Y[c], ux = V[u * 2] - ax, uz = V[u * 2 + 1] - az, uy = by_ - ay, vx = V[c * 2] - ax, vz = V[c * 2 + 1] - az, vy = cy - ay, den = ux * vz - uz * vx; double r0, rx, rz;
      if (ab(den) < 1e-9) { r0 = (ay + by_ + cy) / 3; rx = rz = 0; } else { rx = (uy * vz - uz * vy) / den; rz = (ux * vy - uy * vx) / den; r0 = ay - rx * ax - rz * az; } P.pin(6, r0 - PIN, rx, rz, lo(lo(ay, by_), cy) - PIN); }
    for (int p = 0; p < np; R0 += M[p], p++) for (int e = 8; e < M[p]; e += 8) { const double *a = R0 + e - 8, *c = R0 + e, r0 = lo(a[4], c[4]) - PIN; q[0] = a[0]; q[1] = a[1]; q[2] = c[0]; q[3] = c[1]; q[4] = c[2]; q[5] = c[3]; q[6] = a[2]; q[7] = a[3]; P.pin(8, r0, 0, 0, r0); }
  }
  runs(NN, [=](int a, int b) { for (int k = a; k < b; k++) { const double h = H[k]; H[k] = (float)(h < wl ? lo(h, wl - 0.5) : hi(h, wl + 0.3)); } });
}

// ---- a city's open ground: first the grid's vertices a street reaches (dR: its cells a side, st: their size; OUT 0: them), each to be said paved or not by the page;
// then cityLevel, with its answers (open: one a vertex)
struct Near { i32 k; double d, y; }; static Vec<Near> CN; static Vec<i32> CV; static i32* cIx;
EX(cityNear) int cityNear(int dR, double st) {
  areset(); CN = {}; CV = {}; const int W = dR + 1; cIx = azero<i32>(W * W); const double half = CO.half;
  for (int r = 0; r < N.R; r++) {
    const int pf = N.prop(r).f(); if (onLay(r) || (pf & (P_HIGHWAY | P_BAKED | P_TUNNEL))) continue; const int o = N.start[r], n = N.start[r + 1] - o; const double hw = N.prop(r).width / 2, *X = N.x + o, *Y = N.y + o, *Z = N.z + o; const u8* f = N.pf + o;
    for (int i = 0, a = -1; i < n - 1; i++) {
      if (((f[i] & 1) && (f[i + 1] & 1)) || ((f[i] | f[i + 1]) & 4)) { a = -1; continue; } if (a < 0) a = i;
      if (i + 2 < n && !((f[i + 1] & 1) && (f[i + 2] & 1)) && !(f[i + 2] & 4)) { const double ex = X[i + 2] - X[a], ez = Z[i + 2] - Z[a], L2 = ex * ex + ez * ez, px = X[i + 1] - X[a], pz = Z[i + 1] - Z[a], c = px * ez - pz * ex; if (L2 < 14400 && c * c < 0.09 * L2 && ab(Y[a] + (Y[i + 2] - Y[a]) * ((px * ex + pz * ez) / L2) - Y[i + 1]) < 0.1) continue; }
      const int b = i + 1; const double Ax = X[a], Ay = Y[a], Az = Z[a], Bx = X[b], By = Y[b], Bz = Z[b], dx = Bx - Ax, dz = Bz - Az, rr = hw + C_REACH; double L2 = dx * dx + dz * dz; if (L2 == 0) L2 = 1e-9; a = -1;
      const double i0 = hi(0, __builtin_ceil((lo(Ax, Bx) - rr + half) / st)), i1 = lo(dR, fl((hi(Ax, Bx) + rr + half) / st)), j0 = hi(0, __builtin_ceil((lo(Az, Bz) - rr + half) / st)), j1 = lo(dR, fl((hi(Az, Bz) + rr + half) / st)); if (!(i0 <= i1 && j0 <= j1)) continue;
      for (int j = (int)j0; j <= (int)j1; j++) { const double z = -half + j * st; for (int q = (int)i0; q <= (int)i1; q++) { const double x = -half + q * st; double t = ((x - Ax) * dx + (z - Az) * dz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t; const double ex = Ax + dx * t - x, ez = Az + dz * t - z, d = sq(ex * ex + ez * ez) - hw; if (d > C_REACH) continue; const int k = j * W + q; if (!cIx[k]) { CV.push(k); cIx[k] = CV.n; } CN.push({k, d, Ay + (By - Ay) * t}); } }
    }
  }
  give(0, CV.p); return CV.n;
}
EX(cityLevel) void cityLevel(const float* Hh, int R, int f, int dR, const u8* open, float* L, float* t) {
  const int W = dR + 1, HW = R + 1, n = CV.n; float *sw = azero<float>(n + 1), *sy = azero<float>(n + 1), *dm = anew<float>(n + 1); for (int i = 0; i < n; i++) dm[i] = __builtin_inff();
  for (int e = 0; e < CN.n; e++) { const Near& c = CN[e]; const int i = cIx[c.k] - 1; if (!open[i]) continue; const double g = c.d > 1 ? c.d : 1, wt = 1 / (g * g); sw[i] = (float)(sw[i] + wt); sy[i] = (float)(sy[i] + wt * c.y); if (c.d < dm[i]) dm[i] = (float)c.d; }
  for (int j = 0; j <= dR; j++) for (int i = 0; i <= dR; i++) L[j * W + i] = Hh[j * f * HW + i * f]; memset(t, 0, W * W * 4);
  for (int i = 0; i < n; i++) { if (!sw[i]) continue; const int k = CV[i]; const double h = L[k], l = (double)sy[i] / sw[i] + R_CITY_TOP; L[k] = (float)l; t[k] = (float)((1 - smooth(C_REACH * 0.7, C_REACH, dm[i])) * (1 - smooth(2.5, 4, ab(l - h)))); }
}

// ---- the surface: its segments (9 floats each), and which cells each reaches. pieces: a road the layout has whole gives only its deck and tube
// stretches (roads.js offPieces). OUT 0 seg, 1 the cells' starts, 2 their segments, 3 cs, 4 sf, 5 how many of those; returns the segments
EX(surface) int surface(const float* Hh, int R, double hs, double skirt, double bench, int pieces) {
  areset(); struct Item { i32 r, n, closed; const i32* at; }; Vec<Item> its; int ns = 0;
  for (int r = 0; r < N.R; r++) {
    const int o = N.start[r], n = N.start[r + 1] - o; const bool cl = N.prop(r).f() & P_CLOSED; if (!onLay(r) || !pieces) { its.push({r, n, cl, 0}); ns += cl ? n : n - 1; continue; } const u8* f = N.pf + o; const double *X = N.x + o, *Z = N.z + o;
    auto off = [&](int i) { return ((f[i] & 1) && (f[i + 1] & 1)) || ((f[i] & 4) && (f[i + 1] & 4)); };
    for (int a = 0; a + 1 < n; a++) { if (!off(a)) continue; int b = a + 1, m = 0; while (b + 1 < n && off(b)) b++; i32* kp = anew<i32>(b - a + 1); for (int i = a; i <= b; i++) if (i == a || i == b || (hyp2(X[i] - X[a], Z[i] - Z[a]) >= 1 && hyp2(X[i] - X[b], Z[i] - Z[b]) >= 1)) kp[m++] = i; its.push({r, m, 0, kp}); ns += m - 1; a = b; }
  }
  const double C = 32, half = CO.half; const int nC = (int)__builtin_ceil(CO.size / C) + 1; float *S = azero<float>(ns * 9), *re = anew<float>(ns); u8 *cs = azero<u8>(ns), *sf = azero<u8>(ns); int s = 0;
  auto ground = [&](double x, double z) { return triAt(Hh, R + 1, clampd((x + half) / hs, 0, R - 1e-3), clampd((z + half) / hs, 0, R - 1e-3)); };
  auto item = [&](int ri) {
    const Item& I = its[ri]; const Prop& pr = N.prop(I.r); const int pf = pr.f(), o = N.start[I.r], n = I.n, end = I.closed ? n : n - 1; const bool street = CO.city && (pf & (P_MAIN | P_STREET | P_MINOR)) && !(pf & P_BAKED); auto P = [&](int i) { return o + (I.at ? I.at[i] : i); };
    auto isD = [&](int k) { if (!I.closed && (k < 0 || k >= n - 1)) return false; const u8 a = N.pf[P((k + n) % n)], b = N.pf[P((k + 1 + n) % n)]; return ((a & b) & 5) != 0; };
    for (int i = 0; i < end; i++, s++) {
      if (pf & P_MINOR) sf[s] = (u8)(((pf >> 9) & 3) | 4); const int a = P(i), b = P((i + 1) % n); const u8 both = N.pf[a] & N.pf[b]; const bool tu = both & 4, br = both & 5; float* q = S + s * 9;
      q[0] = (float)N.x[a]; q[1] = (float)N.z[a]; q[2] = (float)N.x[b]; q[3] = (float)N.z[b]; q[4] = (float)N.y[a]; q[5] = (float)N.y[b]; q[6] = (float)(br ? pr.width / 2 + 1 : pr.width / 2 + R_VERGE); q[7] = br ? 1 + (isD(i - 1) ? 2 : 0) + (isD(i + 1) ? 4 : 0) + (tu ? 8 : 0) : 0; q[8] = (float)(pr.rank == pr.rank ? pr.rank : ri);
      re[s] = (float)(br ? skirt : lo(skirt, hi(ab(N.y[a] - ground(N.x[a], N.z[a])), ab(N.y[b] - ground(N.x[b], N.z[b]))) / R_FILL + 4 + bench)); if (street && !br) { cs[s] = pf & P_MAIN ? 2 : 1; re[s] = (float)hi(re[s], R_CITY_BAND + 1); }
    }
  };
  for (int ri = 0; ri < its.n; ri++) hot(item, ri);
  i32 *cnt = azero<i32>(nC * nC + 1), *box = anew<i32>(ns * 4);
  runs(ns, [=](int a, int e) { for (int q = a; q < e; q++) { const float* g = S + q * 9; const double r = (double)g[6] + (g[7] ? 0.5 : (double)re[q]) + 1, xa = lo(g[0], g[2]) - r, xb = hi(g[0], g[2]) + r, za = lo(g[1], g[3]) - r, zb = hi(g[1], g[3]) + r; i32* b = box + q * 4; b[0] = (int)hi(0, fl((xa + half) / C)); b[1] = (int)lo(nC - 1, fl((xb + half) / C)); b[2] = (int)hi(0, fl((za + half) / C)); b[3] = (int)lo(nC - 1, fl((zb + half) / C)); for (int j = b[2]; j <= b[3]; j++) for (int i = b[0]; i <= b[1]; i++) cnt[j * nC + i + 1]++; } });
  summed(cnt, nC * nC); i32 *ids = anew<i32>(cnt[nC * nC]), *w = anew<i32>(nC * nC + 1); memcpy(w, cnt, nC * nC * 4);
  runs(ns, [=](int a, int e) { for (int q = a; q < e; q++) { const i32* b = box + q * 4; for (int j = b[2]; j <= b[3]; j++) for (int i = b[0]; i <= b[1]; i++) ids[w[j * nC + i]++] = q; } });
  give(0, S); give(1, cnt); give(2, ids); give(3, cs); give(4, sf); OUT[5] = cnt[nC * nC]; OUT[6] = nC; return ns;
}

// ---- the place's own heights (realworld.js decodeHeights: whole eighths of a metre over -200, the changes along each row) and the flat sea
// carved under the water in them (carveFlatSea)
HOT static void row(const u16* u, int n, float* H) {
  u16 a = 0; int i = 0; const v128_t e = wasm_f32x4_splat(0.125f), o = wasm_f32x4_splat(200);
    for (; i + 7 < n; i += 8) { v128_t v = wasm_v128_load(u + i); const v128_t z = wasm_i16x8_splat(0); v = wasm_i16x8_add(v, wasm_i16x8_shuffle(z, v, 0, 8, 9, 10, 11, 12, 13, 14)); v = wasm_i16x8_add(v, wasm_i16x8_shuffle(z, v, 0, 0, 8, 9, 10, 11, 12, 13)); v = wasm_i16x8_add(v, wasm_i16x8_shuffle(z, v, 0, 0, 0, 0, 8, 9, 10, 11)); v = wasm_i16x8_add(v, wasm_i16x8_splat(a)); a = wasm_u16x8_extract_lane(v, 7);
      wasm_v128_store(H + i, wasm_f32x4_sub(wasm_f32x4_mul(wasm_f32x4_convert_u32x4(wasm_u32x4_extend_low_u16x8(v)), e), o)); wasm_v128_store(H + i + 4, wasm_f32x4_sub(wasm_f32x4_mul(wasm_f32x4_convert_u32x4(wasm_u32x4_extend_high_u16x8(v)), e), o)); }
    for (; i < n; i++) { a = (u16)(a + u[i]); H[i] = (float)(a / 8.0 - 200); }
}
EX(rows) void rows(const u16* u, int n, float* H) { for (int j = 0; j < n; j++) row(u + j * n, n, H + j * n); }
// (a row's distances from the row before it on the way (P: the one above, then below), four at a time; then along the row. Floats all the way: a sum
// of two floats, and the least of several, come out the same rounded before as after, but not a diagonal's, a double's step)
static void rowDist(float* D, const float* P, int n, int dir) {
  if (P) { const v128_t one = wasm_f32x4_splat(1), r2 = wasm_f64x2_splat(1.4142135623730951); auto diag = [&](v128_t v) { return wasm_i64x2_shuffle(wasm_f32x4_demote_f64x2_zero(wasm_f64x2_add(wasm_f64x2_promote_low_f32x4(v), r2)), wasm_f32x4_demote_f64x2_zero(wasm_f64x2_add(wasm_f64x2_promote_low_f32x4(wasm_i32x4_shuffle(v, v, 2, 3, 2, 3)), r2)), 0, 2); }; int i = 1;
    auto one_ = [&](int q) { double d = lo(D[q], P[q] + 1.0); if (q > 0) d = lo(d, P[q - 1] + 1.4142135623730951); if (q < n - 1) d = lo(d, P[q + 1] + 1.4142135623730951); D[q] = (float)d; }; one_(0);
    for (; i + 5 <= n; i += 4) { const v128_t d = wasm_v128_load(D + i); if (!wasm_v128_any_true(d)) continue; wasm_v128_store(D + i, wasm_f32x4_pmin(wasm_f32x4_pmin(d, wasm_f32x4_add(wasm_v128_load(P + i), one)), wasm_f32x4_pmin(diag(wasm_v128_load(P + i - 1)), diag(wasm_v128_load(P + i + 1))))); } for (; i < n; i++) one_(i); }
  float v = 1e9f; if (dir > 0) for (int i = 0; i < n; i++) { const float d = D[i], e = v + 1; v = d < e ? d : e; D[i] = v; } else for (int i = n - 1; i >= 0; i--) { const float d = D[i], e = v + 1; v = d < e ? d : e; D[i] = v; }
}
EX(sea) int sea(float* H, int n, double sp, double wl, double k, double dmax, int minRun) {
  areset(); const int NN = n * n; u8* flat = azero<u8>(NN + 8); float* D = anew<float>(NN + 4); bool any = false; auto eight = [](const u8* p) { u64 v; memcpy(&v, p, 8); return v; };
  runs(NN, [&](int a, int b) { const v128_t w = wasm_f64x2_splat(wl), t = wasm_f64x2_splat(0.07), dry = wasm_f64x2_splat(wl + 0.07), far = wasm_f32x4_splat(1e9f); int q = a, f = 0;
    for (; q + 4 <= b; q += 4) { const v128_t v = wasm_v128_load(H + q), l = wasm_f64x2_promote_low_f32x4(v), h = wasm_f64x2_promote_low_f32x4(wasm_i32x4_shuffle(v, v, 2, 3, 2, 3)); wasm_v128_store(D + q, wasm_v128_andnot(far, wasm_i32x4_shuffle(wasm_f64x2_gt(l, dry), wasm_f64x2_gt(h, dry), 0, 2, 4, 6)));
      const v128_t m = wasm_i32x4_shuffle(wasm_f64x2_lt(wasm_f64x2_abs(wasm_f64x2_sub(l, w)), t), wasm_f64x2_lt(wasm_f64x2_abs(wasm_f64x2_sub(h, w)), t), 0, 2, 4, 6); const int g = wasm_i32x4_bitmask(m); if (g) { f = 1; for (int c = 0; c < 4; c++) flat[q + c] = g >> c & 1; } }
    for (; q < b; q++) { D[q] = H[q] > wl + 0.07 ? 0 : 1e9f; if (ab(H[q] - wl) < 0.07) flat[q] = f = 1; } any = any || f; }); if (!any) return 0;
  // (runs found a row's stretch at a time: the same runs, so the same sizes)
  struct Sp { i32 a, b; }; Vec<Sp> st, run;
  auto fill = [&](int s) { int m = 0; st.n = run.n = 0; auto grow = [&](int q) { const int r0 = q - q % n, r1 = r0 + n - 1; int a = q, b = q; while (a > r0 && flat[a - 1] == 1) a--; while (b < r1 && flat[b + 1] == 1) b++; memset(flat + a, 3, b - a + 1); m += b - a + 1; run.push({a, b}); st.push({a, b}); return b; }; grow(s);
    while (st.n) { const Sp e = st[--st.n]; if (e.a >= n) for (int q = e.a - n; q <= e.b - n; q++) if (flat[q] == 1) q = grow(q); if (e.a < NN - n) for (int q = e.a + n; q <= e.b + n; q++) if (flat[q] == 1) q = grow(q); }
    const u8 v = m >= minRun ? 2 : 4; for (int i = 0; i < run.n; i++) memset(flat + run[i].a, v, run[i].b - run[i].a + 1); };
  runs(NN, [&](int a, int b) { for (int s = a; s < b; s++) { if (!(s & 7)) while (s + 8 < b && !eight(flat + s)) s += 8; if (flat[s] == 1) hot(fill, s); } });
  // (the distance, in samples, to the nearest dry one: down the rows, then up)
  auto down = [=](int j) { rowDist(D + j * n, j ? D + (j - 1) * n : 0, n, 1); }; for (int j = 0; j < n; j++) hot(down, j); auto up = [=](int j) { rowDist(D + j * n, j < n - 1 ? D + (j + 1) * n : 0, n, -1); }; for (int j = n - 1; j >= 0; j--) hot(up, j);
  int c = 0; runs(NN, [&](int a, int b) { int m = 0; for (int q = a; q < b; q++) { if (!(q & 7)) while (q + 8 < b && !eight(flat + q)) q += 8; if (flat[q] == 2) { H[q] = (float)(wl - 1.2 - lo(dmax, D[q] * sp * k)); m++; } } c += m; }); return c;
}
