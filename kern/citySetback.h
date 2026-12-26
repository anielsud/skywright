// Buildings set back off the streets: src/setback.js's rules (its comments say why each is so; its text is a bake key, so it
// stays as the bake's path and this one's reference: tools/test/citykern.js), over flat arrays. The same answers, bit for bit.
#pragma once
#include "cityNum.h"

static struct { double index, tests, cells, verts; } WORK; // (setback.js WORK: what the setbacks test judges)
static const double SCELL = 32, KEEP = 0.5, MIN_A = 12, MIN_W = 2.2, TOL = 0.3;
static const double PCLEAR = 5.5, POVER = 4, PRUN = 400, MAJ_A = 800, MAJ_H = 25; // (PASSAGE, MAJOR)
typedef const double* Seg; // ax az bx bz r ends x0 x1 z0 z1
struct Roads { double* s; int n; u32 *start, *list, *stamp; int ox, oz, nx, nz; u32 gen; double set; };
struct Box { double x, z, ux, uz, hl, hw; int fit; };

static void indexSegs(Arena& A, Roads& I, double* s, int n, double set) {
  I = Roads(); I.s = s; I.n = n; I.set = set; if (!n) return;
  double x0 = INF, x1 = -INF, z0 = INF, z1 = -INF; for (int k = 0; k < n; k++) { Seg q = s + k * 10; x0 = lo(x0, q[6]); x1 = hi(x1, q[7]); z0 = lo(z0, q[8]); z1 = hi(z1, q[9]); }
  I.ox = ti(flo(x0 / SCELL)); I.oz = ti(flo(z0 / SCELL)); I.nx = ti(flo(x1 / SCELL)) - I.ox + 1; I.nz = ti(flo(z1 / SCELL)) - I.oz + 1;
  u32 nc = I.nx * I.nz; I.start = mk0<u32>(A, nc + 2); I.stamp = mk0<u32>(A, n); u32* st = I.start + 1; // (filled through start[c + 1], which ends up where cell c ends)
  for (int pass = 0; pass < 2; pass++) {
    if (pass) { u32 t = 0; for (u32 c = 0; c < nc; c++) { u32 m = st[c]; st[c] = t; t += m; } st[nc] = t; I.list = mk<u32>(A, t + 1); }
    for (int k = 0; k < n; k++) { Seg q = s + k * 10; int i0 = ti(flo(q[6] / SCELL)) - I.ox, i1 = ti(flo(q[7] / SCELL)) - I.ox, j1 = ti(flo(q[9] / SCELL)) - I.oz;
      for (int j = ti(flo(q[8] / SCELL)) - I.oz; j <= j1; j++) for (int i = i0; i <= i1; i++) { u32 c = j * I.nx + i; if (pass) I.list[st[c]++] = k; else st[c]++; } }
  }
}
struct Segs { Seg* p; int n; };
NI static Segs near(Roads& I, Ring P, double pad = 0) {
  double x0 = INF, x1 = -INF, z0 = INF, z1 = -INF; for (int k = 0; k < P.n; k++) { const Pt& p = P.p[k]; x0 = lo(x0, p.x); x1 = hi(x1, p.x); z0 = lo(z0, p.z); z1 = hi(z1, p.z); }
  x0 -= pad; x1 += pad; z0 -= pad; z1 += pad; u32 g = ++I.gen;
  int i0 = ti(hi(0, flo(x0 / SCELL) - I.ox)), i1 = ti(lo(I.nx - 1, flo(x1 / SCELL) - I.ox)), j0 = ti(hi(0, flo(z0 / SCELL) - I.oz)), j1 = ti(lo(I.nz - 1, flo(z1 / SCELL) - I.oz));
  Vec<Seg> out(T);
  for (int j = j0; j <= j1; j++) for (int i = i0; i <= i1; i++) { u32 c = j * I.nx + i, m = I.start[c], e = I.start[c + 1]; WORK.index += e - m;
    for (; m < e; m++) { u32 k = I.list[m]; if (I.stamp[k] == g) continue; I.stamp[k] = g; Seg s = I.s + k * 10; if (s[6] <= x1 && s[7] >= x0 && s[8] <= z1 && s[9] >= z0) out.push(s); } }
  return {out.p, (int)out.n};
}
struct SD { double d, t; bool cross; };
NI static SD segDist(Seg s, Ring P) {
  const double ax = s[0], az = s[1], bx = s[2], bz = s[3], dx = bx - ax, dz = bz - az; double L2 = dx * dx + dz * dz; if (!L2) L2 = 1e-9; int n = P.n; WORK.tests += n;
  double d2 = INF, t = 0; bool odd = false;
  for (int k = 0; k < n; k++) {
    const Pt &p = P.p[k], &c = P.p[k + 1 == n ? 0 : k + 1]; double px = p.x, pz = p.z, ex = c.x - px, ez = c.z - pz, den = dx * ez - dz * ex;
    if (den > 1e-12 || den < -1e-12) { double u = ((px - ax) * ez - (pz - az) * ex) / den, v = ((px - ax) * dz - (pz - az) * dx) / den; if (u >= 0 && u <= 1 && v >= 0 && v <= 1) return {0, u, true}; }
    if ((pz > az) != (c.z > az) && ax < ex * (az - pz) / ez + px) odd = !odd;
    double u = clamp1(((px - ax) * dx + (pz - az) * dz) / L2), fx = ax + dx * u - px, fz = az + dz * u - pz, q = fx * fx + fz * fz; if (q < d2) { d2 = q; t = u; }
    double E2 = ex * ex + ez * ez; if (!E2) E2 = 1e-9;
    double v = clamp1(((ax - px) * ex + (az - pz) * ez) / E2); fx = px + ex * v - ax; fz = pz + ez * v - az; q = fx * fx + fz * fz; if (q < d2) { d2 = q; t = 0; }
    v = clamp1(((bx - px) * ex + (bz - pz) * ez) / E2); fx = px + ex * v - bx; fz = pz + ez * v - bz; q = fx * fx + fz * fz; if (q < d2) { d2 = q; t = 1; }
  }
  if (odd) return {0, 0, true};
  return {sqr(d2), t, false};
}
// (cone: cityBuild.js CONE, 0, unless given)
NI static u8* streetWalls(Arena& A, Roads& I, Ring P, double reach, double fallback, double cone = 0) {
  int n = P.n; u8* out = mk0<u8>(A, n); if (!I.n || n < 3) return out; Mark mk_(T); double sg = area(P) > 0 ? 1 : -1;
  for (int pass = 0; pass < (fallback > reach ? 2 : 1); pass++) {
    double lim = pass ? fallback : reach; Segs S = near(I, P, lim); if (!S.n) continue; bool any = false; double best = INF; int* bk = mk<int>(T, n * S.n + 1); int nb = 0;
    for (int k = 0; k < n; k++) {
      const Pt &p = P.p[k], &q = P.p[(k + 1) % n]; double ex = q.x - p.x, ez = q.z - p.z, L = hp(ex, ez); if (L < (pass ? 4 : 2)) continue;
      double mx = (p.x + q.x) / 2, mz = (p.z + q.z) / 2, ox = sg * ez / L, oz = -sg * ex / L;
      for (int i = 0; i < S.n; i++) { Seg s = S.p[i]; double ax = s[0], az = s[1], bx = s[2], bz = s[3];
        if (!pass && cone <= 0) { double fa = (ax - mx) * ox + (az - mz) * oz - 2, fb = (bx - mx) * ox + (bz - mz) * oz - 2; if (fa < 0 && fb < 0) continue;
          if (fa < 0) { double u = fa / (fa - fb); ax += (bx - ax) * u; az += (bz - az) * u; } else if (fb < 0) { double u = fa / (fa - fb); bx = ax + (bx - ax) * u; bz = az + (bz - az) * u; } }
        double dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz; if (!L2) L2 = 1e-9; double t = clamp1(((mx - ax) * dx + (mz - az) * dz) / L2), cx = ax + dx * t - mx, cz = az + dz * t - mz, d = hp(cx, cz), g = d - s[4];
        if (g >= lim || ((cone > 0 || pass) && cx * ox + cz * oz <= (pass ? 0.6 : cone) * d)) continue;
        if (!pass) { out[k] = any = true; break; }
        if (g < best - 2) { best = g; nb = 0; bk[nb++] = k; } else if (g < best + 2) bk[nb++] = k; }
    }
    if (any) return out; for (int i = 0; i < nb; i++) out[bk[i]] = 1;
  }
  return out;
}
NI static double roadRun(Roads& I, Ring P, Vec<Seg>& segs) {
  double len = 0; Segs S = near(I, P); double* ts = mk<double>(T, P.n + 2);
  for (int i = 0; i < S.n; i++) { Seg s = S.p[i]; if (!segDist(s, P).cross) continue;
    double ax = s[0], az = s[1], dx = s[2] - ax, dz = s[3] - az, L = hp(dx, dz); int n = 0; ts[n++] = 0; ts[n++] = 1;
    for (int k = 0; k < P.n; k++) { const Pt &p = P.p[k], &c = P.p[(k + 1) % P.n]; double ex = c.x - p.x, ez = c.z - p.z, den = dx * ez - dz * ex; if (ab(den) < 1e-12) continue; double u = ((p.x - ax) * ez - (p.z - az) * ex) / den, v = ((p.x - ax) * dz - (p.z - az) * dx) / den; if (u > 0 && u < 1 && v >= 0 && v <= 1) ts[n++] = u; }
    sortS(ts, n, [](double a, double b) { return a < b; }); double run = 0;
    for (int k = 0; k + 1 < n; k++) { double m = (ts[k] + ts[k + 1]) / 2; if (inside(P, ax + dx * m, az + dz * m)) run += (ts[k + 1] - ts[k]) * L; }
    if (run > 0.05) { segs.push(s); len += run; } }
  return len;
}
static double intrusion(Roads& I, Ring P) { if (!I.n) return 0; Mark m(T); double w = 0; Segs S = near(I, P); for (int i = 0; i < S.n; i++) { double d = segDist(S.p[i], P).d; if (S.p[i][4] - d > w) w = S.p[i][4] - d; } return w; }
NI static Ring clip(Ring P, double nx, double nz, double ox, double oz, double c) {
  Ring o = {mk<Pt>(T, P.n * 2 + 1), 0};
  for (int k = 0; k < P.n; k++) { const Pt &a = P.p[k], &b = P.p[(k + 1) % P.n]; double fa = (a.x - ox) * nx + (a.z - oz) * nz - c, fb = (b.x - ox) * nx + (b.z - oz) * nz - c; if (fa >= 0) o.p[o.n++] = a; if ((fa >= 0) != (fb >= 0)) { double t = fa / (fa - fb); o.p[o.n++] = {a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t}; } }
  return o;
}
static double width(Ring P) {
  double best = INF;
  for (int k = 0; k < P.n; k++) { const Pt &a = P.p[k], &b = P.p[(k + 1) % P.n]; double L = hp(b.x - a.x, b.z - a.z); if (L < 0.3) continue; double nx = -(b.z - a.z) / L, nz = (b.x - a.x) / L, v0 = INF, v1 = -INF; for (int i = 0; i < P.n; i++) { double v = P.p[i].x * nx + P.p[i].z * nz; v0 = lo(v0, v); v1 = hi(v1, v); } best = lo(best, v1 - v0); }
  return best;
}
NI static Ring cutAcross(Ring Q, Seg s, SD d, double c) {
  double ax = s[0], az = s[1], bx = s[2], bz = s[3], L = hp(bx - ax, bz - az); int e = (int)s[5]; if (!L) L = 1; double ux = (bx - ax) / L, uz = (bz - az) / L, cx = 0, cz = 0; for (int i = 0; i < Q.n; i++) { cx += Q.p[i].x; cz += Q.p[i].z; } cx /= Q.n; cz /= Q.n;
  if ((e & 1) && (d.t <= 0 || (d.cross && (cx - ax) * ux + (cz - az) * uz < 0))) return clip(Q, -ux, -uz, ax, az, c);
  if ((e & 2) && (d.t >= 1 || (d.cross && (cx - bx) * ux + (cz - bz) * uz > 0))) return clip(Q, ux, uz, bx, bz, c);
  if (d.cross) { Ring l = clip(Q, -uz, ux, ax, az, c), r = clip(Q, uz, -ux, ax, az, c); return ab(area(l)) >= ab(area(r)) ? l : r; }
  if (d.t > 0 && d.t < 1) { double sd = (cx - ax) * -uz + (cz - az) * ux >= 0 ? 1 : -1; return clip(Q, -uz * sd, ux * sd, ax, az, c); }
  double px = d.t <= 0 ? ax : bx, pz = d.t <= 0 ? az : bz, qx = 0, qz = 0, qd = INF; for (int i = 0; i < Q.n; i++) { double gx = Q.p[i].x - px, gz = Q.p[i].z - pz, dd = gx * gx + gz * gz; if (dd < qd) { qd = dd; qx = Q.p[i].x; qz = Q.p[i].z; } }
  double vx = qx - px, vz = qz - pz, vl = hp(vx, vz); if (vl < 1e-6) { vx = cx - px; vz = cz - pz; vl = hp(vx, vz); if (!vl) vl = 1; }
  return clip(Q, vx / vl, vz / vl, px, pz, c);
}
static Pt pushed(const Seg* S, int ns, double set, double x, double z) {
  for (int it = 0; it < 8; it++) { bool any = false; double bd = 0.01, b[6] = {0};
    for (int i = 0; i < ns; i++) { Seg s = S[i]; double dx = s[2] - s[0], dz = s[3] - s[1], L2 = dx * dx + dz * dz; if (!L2) L2 = 1e-9; double t = clamp1(((x - s[0]) * dx + (z - s[1]) * dz) / L2), qx = s[0] + dx * t, qz = s[1] + dz * t, d = hp(x - qx, z - qz), need = s[4] + set - d; if (need > bd) { bd = need; any = true; b[0] = qx; b[1] = qz; b[2] = d; b[3] = s[4] + set; b[4] = dx; b[5] = dz; } }
    if (!any) break;
    if (b[2] > 1e-6) { x = b[0] + (x - b[0]) / b[2] * b[3]; z = b[1] + (z - b[1]) / b[2] * b[3]; } else { double L = hp(b[4], b[5]); if (!L) L = 1; x = b[0] - b[5] / L * b[3]; z = b[1] + b[4] / L * b[3]; } }
  return {x, z};
}
NI static Ring pushOut(Ring Q, const Seg* all, int na, double S) {
  Vec<Pt> out(T, Q.n * 2); Seg* some = mk<Seg>(T, na + 1);
  for (int k = 0; k < Q.n; k++) { Pt a = Q.p[k], b = Q.p[(k + 1) % Q.n]; double m = cei(hp(b.x - a.x, b.z - a.z) / 0.75); out.push(pushed(all, na, S, a.x, a.z)); if (m < 2) continue;
    Pt ab_[2] = {a, b}; int n = 0; for (int i = 0; i < na; i++) if (segDist(all[i], {ab_, 2}).d < all[i][4] + S + 1) some[n++] = all[i];
    if (n) for (int i = 1; i < m; i++) out.push(pushed(some, n, S, a.x + (b.x - a.x) * i / m, a.z + (b.z - a.z) * i / m)); }
  return {out.p, (int)out.n};
}
NI static void dougP(const Pt* Q, int n, u8* keep, int i0, int i1) {
  for (;;) { const Pt a = Q[i0 % n], b = Q[i1 % n]; double ex = b.x - a.x, ez = b.z - a.z, L = hp(ex, ez), md = 0.05; if (!L) L = 1e-9; int m = -1;
    for (int i = i0 + 1; i < i1; i++) { const Pt& p = Q[i % n]; double d = ab((p.x - a.x) * ez - (p.z - a.z) * ex) / L; if (d > md) { md = d; m = i; } }
    if (m < 0) return; keep[m % n] = 1; dougP(Q, n, keep, i0, m); i0 = m; }
}
NI static Ring tidy(Ring P) {
  Ring Q = {mk<Pt>(T, P.n + 1), 0}; for (int i = 0; i < P.n; i++) { const Pt &p = P.p[i], &a = P.p[(i + P.n - 1) % P.n]; if (hp(p.x - a.x, p.z - a.z) > 0.05) Q.p[Q.n++] = p; }
  int n = Q.n; if (n <= 3) return Q; int far = 0; double fd = -1; for (int i = 1; i < n; i++) { double x = Q.p[i].x - Q.p[0].x, z = Q.p[i].z - Q.p[0].z, d = x * x + z * z; if (d > fd) { fd = d; far = i; } }
  u8* keep = mk0<u8>(T, n); keep[0] = keep[far] = 1; dougP(Q.p, n, keep, 0, far); dougP(Q.p, n, keep, far, n);
  int m = 0; for (int i = 0; i < n; i++) if (keep[i]) Q.p[m++] = Q.p[i]; Q.n = m; return Q;
}
static bool crossing(Ring P, int* ij, Pt* at) {
  int n = P.n;
  for (int i = 0; i < n; i++) { const Pt &a = P.p[i], &b = P.p[(i + 1) % n]; double dx = b.x - a.x, dz = b.z - a.z;
    for (int j = i + 2; j < n; j++) { if (i == 0 && j == n - 1) continue; const Pt &p = P.p[j], &q = P.p[(j + 1) % n]; double ex = q.x - p.x, ez = q.z - p.z, den = dx * ez - dz * ex; if (ab(den) < 1e-12) continue;
      double u = ((p.x - a.x) * ez - (p.z - a.z) * ex) / den, v = ((p.x - a.x) * dz - (p.z - a.z) * dx) / den; if (u > 1e-6 && u < 1 - 1e-6 && v > 1e-6 && v < 1 - 1e-6) { ij[0] = i; ij[1] = j; *at = {a.x + dx * u, a.z + dz * u}; return true; } } }
  return false;
}
// (n 0: it won't come untangled)
NI static Ring untangle(Ring P) {
  int c[2]; Pt X;
  for (int it = 0; it < 8; it++) { if (!crossing(P, c, &X)) return P; int i = c[0], j = c[1];
    Ring in = {mk<Pt>(T, P.n + 2), 0}, out = {mk<Pt>(T, P.n + 2), 0}; in.p[in.n++] = X; for (int k = i + 1; k <= j; k++) in.p[in.n++] = P.p[k]; out.p[out.n++] = X; for (int k = j + 1; k < P.n; k++) out.p[out.n++] = P.p[k]; for (int k = 0; k <= i; k++) out.p[out.n++] = P.p[k];
    P = ab(area(in)) > ab(area(out)) ? in : out; if (P.n < 3) return {0, 0}; }
  if (crossing(P, c, &X)) return {0, 0}; return P;
}
static bool clear(const Seg* S, int n, Ring Q, double set) { for (int i = 0; i < n; i++) if (!(segDist(S[i], Q).d >= S[i][4] + set - TOL)) return false; return true; }
struct Frame { double ux, uz, f[4], ar; }; // (f: u0 u1 v0 v1)
static bool frame(Ring P, Frame& B, bool safe = false) { // (safe: its lengths as Math.hypot has them, to the last bit: which of a rectangle's equal sides wins hangs on it)
  bool have = false;
  for (int k = 0; k < P.n; k++) { const Pt &a = P.p[k], &c = P.p[(k + 1) % P.n]; double ex = c.x - a.x, ez = c.z - a.z, L = safe ? h2(ex, ez) : hp(ex, ez); if (L < 0.5) continue; double ux = ex / L, uz = ez / L, u0 = INF, u1 = -INF, v0 = INF, v1 = -INF;
    for (int i = 0; i < P.n; i++) { double x = P.p[i].x, z = P.p[i].z, u = x * ux + z * uz, v = -x * uz + z * ux; u0 = lo(u0, u); u1 = hi(u1, u); v0 = lo(v0, v); v1 = hi(v1, v); }
    double ar = (u1 - u0) * (v1 - v0); if (!have || ar < B.ar) { have = true; B = {ux, uz, {u0, u1, v0, v1}, ar}; } }
  return have;
}
SI void corners(const Frame& b, Pt* o) { const double U[4] = {b.f[0], b.f[1], b.f[1], b.f[0]}, V[4] = {b.f[2], b.f[2], b.f[3], b.f[3]}; for (int k = 0; k < 4; k++) o[k] = {U[k] * b.ux - V[k] * b.uz, U[k] * b.uz + V[k] * b.ux}; }
SI double needOf(Seg s, const Frame& b, double S) { Pt c[4]; corners(b, c); return s[4] + S - segDist(s, {c, 4}).d; }
NI static bool shrinkRect(Frame& b, Segs segs, double S) {
  for (int it = 0; it < 12; it++) {
    Seg worst = 0; double wn = TOL; for (int i = 0; i < segs.n; i++) { double n = needOf(segs.p[i], b, S); if (n > wn) { wn = n; worst = segs.p[i]; } } if (!worst) return true;
    bool have = false, part = false; double ba = 0, pl = 0; Frame B, Q;
    for (int f = 0; f < 4; f++) { double sg = f & 1 ? -1 : 1, room = ab(b.f[f ^ 1] - b.f[f]) - 1.5; if (room <= 0) continue; Frame q = b; auto at = [&](double m) -> const Frame& { q.f[f] = b.f[f] + sg * m; return q; };
      double left = needOf(worst, at(room), S); if (left > TOL) { if (!part || left < pl) { part = true; pl = left; Q = at(room / 2); } continue; }
      double l = 0, h = room; for (int k = 0; k < 14; k++) { double m = (l + h) / 2; if (needOf(worst, at(m), S) > TOL - 0.05) l = m; else h = m; }
      at(h); double a = (q.f[1] - q.f[0]) * (q.f[3] - q.f[2]); if (!have || a > ba) { have = true; ba = a; B = q; } }
    if (!have && !part) return false; b = have ? B : Q;
  }
  return false;
}
NI static Box fitBox(Roads& I, Box ob) {
  ob.fit = 0; if (!I.n) return ob; Mark mk_(T); double cu = ob.x * ob.ux + ob.z * ob.uz, cv = -ob.x * ob.uz + ob.z * ob.ux; Frame b = {ob.ux, ob.uz, {cu - ob.hl, cu + ob.hl, cv - ob.hw, cv + ob.hw}, 0}, f = b;
  Pt c[4]; corners(b, c); Segs S = near(I, {c, 4}); if (!S.n) return ob;
  if (!shrinkRect(f, S, TOL - 0.05) || (f.f[0] == b.f[0] && f.f[1] == b.f[1] && f.f[2] == b.f[2] && f.f[3] == b.f[3])) return ob;
  double um = (f.f[0] + f.f[1]) / 2, vm = (f.f[2] + f.f[3]) / 2; return {um * ob.ux - vm * ob.uz, um * ob.uz + vm * ob.ux, ob.ux, ob.uz, (f.f[1] - f.f[0]) / 2, (f.f[3] - f.f[2]) / 2, 1};
}
// a footprint set back: P (in T, or P itself), what became of it, the clear zones under it (through: in T)
struct SB { Ring P; bool cut, drop, through; Seg* pass; int np; };
// (rect: trimmed as its bounding rectangle whatever its shape: a house under a pitched roof, which covers that anyway, kern/village.h)
NI static SB setBack(Roads& I, Ring P, bool major, double h, bool tagged, bool rect = false) {
  SB none = {P, false, false, false, 0, 0}; if (!I.n) return none; Frame fr; bool hf = rect && frame(P, fr); Pt c4[4]; if (hf) corners(fr, c4); const bool boxed = hf; Segs segs = near(I, boxed ? Ring{c4, 4} : P); if (!segs.n) return none;
  double S = I.set, A0 = ab(area(P)); bool hit = false, cross = false; SD* D = mk<SD>(T, segs.n);
  for (int i = 0; i < segs.n; i++) { SD d = D[i] = segDist(segs.p[i], P); if (d.cross) cross = true; if (segs.p[i][4] + S - (boxed ? segDist(segs.p[i], {c4, 4}).d : d.d) > TOL) hit = true; } if (!hit) return none;
  if (major && cross) { Vec<Seg> run(T); double len = roadRun(I, P, run);
    if (tagged && h >= PCLEAR + POVER && len <= PRUN) { Seg* o = mk<Seg>(T, segs.n); int n = 0; for (int i = 0; i < segs.n; i++) if (!D[i].cross && segs.p[i][4] + S - D[i].d > TOL) o[n++] = segs.p[i];
      SB r = {P, false, false, true, run.p, (int)run.n}; if (n) { Ring R = untangle(tidy(pushOut(P, o, n, S))); if (R.n >= 3 && clear(o, n, R, S)) { r.P = R; r.cut = true; } } return r; } }
  if (!boxed && (hf = frame(P, fr))) corners(fr, c4); segs = near(I, hf ? Ring{c4, 4} : P, 3);
  if (hf && (rect || A0 / fr.ar > 0.92)) { Frame b = fr; const bool ok = shrinkRect(b, segs, S); if (!ok && rect) return {P, true, true, false, 0, 0}; if (ok) { Ring R = {mk<Pt>(T, 5), 4}; corners(b, R.p); double A = ab(area(R)); if (area(P) < 0) flip(R); return {R, true, A < KEEP * A0 || A < MIN_A || lo(b.f[1] - b.f[0], b.f[3] - b.f[2]) < MIN_W, false, 0, 0}; } }
  Ring Q = P; for (int i = 0; i < segs.n; i++) { if (Q.n < 3) break; SD d = segDist(segs.p[i], Q); if (d.cross) Q = cutAcross(Q, segs.p[i], d, segs.p[i][4] + S); }
  if (Q.n >= 3) Q = untangle(tidy(pushOut(Q, segs.p, segs.n, S)));
  if (Q.n < 3 || !clear(segs.p, segs.n, Q, S)) { Q = P;
    for (int it = 0; it <= segs.n && Q.n >= 3; it++) { Seg w = 0; double wn = TOL; SD wd = {0, 0, false}; for (int i = 0; i < segs.n; i++) { SD d = segDist(segs.p[i], Q); double need = segs.p[i][4] + S - d.d; if (need > wn) { wn = need; w = segs.p[i]; wd = d; } } if (!w) break; Q = cutAcross(Q, w, wd, w[4] + S); } }
  if (Q.n < 3) return {Q, true, true, false, 0, 0}; double A = ab(area(Q)); return {Q, true, A < KEEP * A0 || A < MIN_A || width(Q) < MIN_W, false, 0, 0};
}
static bool holeInside(Ring P, Ring h) { for (int i = 0; i < h.n; i++) if (!inside(P, h.p[i].x, h.p[i].z)) return false; return true; }

NI static bool irregular(Ring P, double A, double x, double z, double ux, double uz, double hl, double hw) {
  if (A < 0.9 * 4 * hl * hw) return true;
  auto off = [&](double a, double c) -> bool { WORK.verts += P.n; double px = x + ux * hl * a - uz * hw * c, pz = z + uz * hl * a + ux * hw * c; if (inside(P, px, pz)) return false;
    double d2 = INF; for (int i = 0, j = P.n - 1; i < P.n; j = i++) { const Pt &p = P.p[j], &q = P.p[i]; double ex = q.x - p.x, ez = q.z - p.z, l = ex * ex + ez * ez; if (!l) l = 1e-9; double t = clamp1(((px - p.x) * ex + (pz - p.z) * ez) / l), dx = p.x + ex * t - px, dz = p.z + ez * t - pz; d2 = lo(d2, dx * dx + dz * dz); } return d2 > 0.25; };
  for (int k = 0; k < 16; k++) { double t = (k & 3) / 2.0 - 1; int s = k >> 2; if (off(s == 0 ? -1 : s == 1 ? 1 : s == 2 ? -t : t, s == 0 ? -t : s == 1 ? t : s == 2 ? 1 : -1)) return true; }
  for (int i = 0; i < P.n; i++) { double dx = P.p[i].x - x, dz = P.p[i].z - z, u = dx * ux + dz * uz, v = -dx * uz + dz * ux, du = hl - ab(u), dv = hw - ab(v); if (du <= 0.5 || dv <= 0.5) continue;
    for (int k = -3; k <= 3; k++) { double a = du < dv ? (u < 0 ? -1 : 1) : hi(-1, lo(1, (u + k) / hl)), c = du < dv ? hi(-1, lo(1, (v + k) / hw)) : (v < 0 ? -1 : 1); if (off(a, c)) return true; } }
  return false;
}
static Box boundBox(const Box* B, int n) {
  double ux = B[0].ux, uz = B[0].uz, u0 = INF, u1 = -INF, v0 = INF, v1 = -INF; for (int i = 0; i < n; i++) for (int k = 0; k < 4; k++) { const Box& b = B[i]; double p = k < 2 ? 1 : -1, q = k & 1 ? -1 : 1, x = b.x + b.ux * b.hl * p - b.uz * b.hw * q, z = b.z + b.uz * b.hl * p + b.ux * b.hw * q, u = x * ux + z * uz, v = -x * uz + z * ux; u0 = lo(u0, u); u1 = hi(u1, u); v0 = lo(v0, v); v1 = hi(v1, v); }
  double um = (u0 + u1) / 2, vm = (v0 + v1) / 2; return {um * ux - vm * uz, um * uz + vm * ux, ux, uz, (u1 - u0) / 2, (v1 - v0) / 2, 0};
}

// ---- footBoxes(P, [], ux, uz, true, null, quick): the boxes beside a passage, worked out as the building is built (the others'
// are asked for later, one at a time, by whatever comes near: realCity.js lazyBoxes)
static const double Q90 = PI / 2, D8 = (8 * PI) / 180, D3 = (3 * PI) / 180;
struct Fine { double step, edge, crumbs, cover, grow, turn; int max, frames; };
static const Fine FINE = {0.5, 1, 0.5, 0.99, 0.5, 3, 32, 6};
SI double angOf(double x, double z) { return fmodp(fmodp(atan2_(z, x), Q90) + Q90, Q90); }
SI double turnOf(double a, double b) { double d = fmodp(ab(a - b), Q90); return lo(d, Q90 - d); }
struct Grid { double ub; bool exact; double fx, fz; Pt* r; int* pr; int nr; double *U, *V; int nu, nv, N; u8 *IN, *cov, *dead; double *wa, aIn, *S; int *h, *st; };
static int lines(const double* x, int n, double g, double* o) { int m = 0; o[m++] = x[0]; for (int i = 0; i < n; i++) if (x[i] - o[m - 1] > g) o[m++] = x[i]; if (x[n - 1] - o[m - 1] > 1e-6) o[m - 1] = x[n - 1]; return m; }
static bool numLess(double a, double b) { return a < b; }
// (holes: how many rings after the first, whose points follow it; pr: the point before each, round its own ring)
struct Holed { Ring all; int* pr; Ring P; double A; };
static Holed holed(Ring P, const Ring* H, int nh) {
  Holed R = {P, 0, P, ab(area(P))}; int n = P.n; for (int h = 0; h < nh; h++) { n += H[h].n; R.A -= ab(area(H[h])); } R.pr = mk<int>(T, n + 1); for (int k = 0; k < P.n; k++) R.pr[k] = k ? k - 1 : P.n - 1; if (!nh) return R;
  R.all = {mk<Pt>(T, n), P.n}; cp_(R.all.p, P.p, P.n * sizeof(Pt)); for (int h = 0; h < nh; h++) { const int o = R.all.n; for (int k = 0; k < H[h].n; k++) { R.all.p[o + k] = H[h].p[k]; R.pr[o + k] = k ? o + k - 1 : o + H[h].n - 1; } R.all.n += H[h].n; } return R;
}
template <class F> static Grid* frameGrid(const Holed& R, double fx, double fz, F framed, double step, double fk) {
  const Ring P = R.all; const int* pr = R.pr; Grid* G = mk0<Grid>(T, 1); int n = P.n; Pt* a = mk<Pt>(T, n); for (int k = 0; k < n; k++) { double x = P.p[k].x, z = P.p[k].z; a[k] = {x * fx + z * fz, -x * fz + z * fx}; }
  Vec<double> us(T, n * 4), vs(T, n * 4); G->exact = true;
  for (int k = 0, m; k < n; k++) { m = pr[k]; double pu = a[m].x, pv = a[m].z, du = a[k].x - pu, dv = a[k].z - pv; us.push(pu); vs.push(pv);
    if (ab(du) > 0.3 && ab(dv) > 0.3) { G->exact = false; double n2 = lo(40, cei(hi(ab(du), ab(dv)) / (step * (framed(du * fx - dv * fz, du * fz + dv * fx) ? fk : 1)))); for (int i = 1; i < n2; i++) { us.push(pu + du * i / n2); vs.push(pv + dv * i / n2); } } }
  sortS(us.p, us.n, numLess); sortS(vs.p, vs.n, numLess); G->U = mk<double>(T, us.n + 1); G->V = mk<double>(T, vs.n + 1); int U, V;
  for (double g = 0.05;;) { U = lines(us.p, us.n, g, G->U); V = lines(vs.p, vs.n, g, G->V); if ((U - 1) * (V - 1) <= 2000 || g > 4) break; g *= 1.5; }
  int nu = G->nu = U - 1, nv = G->nv = V - 1; if (nu < 1 || nv < 1 || G->U[nu] - G->U[0] < 1 || G->V[nv] - G->V[0] < 1) return 0;
  int N = G->N = nu * nv; G->IN = mk0<u8>(T, N); G->cov = mk0<u8>(T, N); G->dead = mk0<u8>(T, N); G->wa = mk<double>(T, N); double *uc = mk<double>(T, nu), *xs = mk<double>(T, n + 1); WORK.cells += N;
  for (int i = 0; i < nu; i++) uc[i] = (G->U[i] + G->U[i + 1]) / 2;
  for (int j = 0; j < nv; j++) { double v = (G->V[j] + G->V[j + 1]) / 2, h = G->V[j + 1] - G->V[j]; int c = 0; for (int k = 0, m; k < n; k++) { m = pr[k]; double av = a[m].z, bv = a[k].z; if ((av > v) != (bv > v)) xs[c++] = a[m].x + (v - av) * (a[k].x - a[m].x) / (bv - av); }
    sortS(xs, c, numLess); for (int i = 0; i < nu; i++) G->wa[j * nu + i] = (G->U[i + 1] - G->U[i]) * h;
    for (int k = 0, i = 0; k + 1 < c; k += 2) { while (i < nu && uc[i] < xs[k]) i++; for (; i < nu && uc[i] < xs[k + 1]; i++) { G->IN[j * nu + i] = 1; G->aIn += G->wa[j * nu + i]; } } }
  G->ub = INF; G->fx = fx; G->fz = fz; G->r = a; G->pr = R.pr; G->nr = n; G->S = mk0<double>(T, (nu + 1) * (nv + 1)); G->h = mk0<int>(T, nu); G->st = mk0<int>(T, nu + 1); return G;
}
NI static double outD(Grid* G, double u, double v) {
  const Pt* a = G->r; const int* pr = G->pr; int n = G->nr; bool c = false; WORK.verts += n; for (int k = 0, m; k < n; k++) { m = pr[k]; double av = a[m].z, bv = a[k].z; if ((av > v) != (bv > v) && u < a[m].x + (v - av) * (a[k].x - a[m].x) / (bv - av)) c = !c; } if (c) return 0;
  WORK.verts += n; double d2 = INF; for (int k = 0, m; k < n; k++) { m = pr[k]; double pu = a[m].x, pv = a[m].z, eu = a[k].x - pu, ev = a[k].z - pv, L2 = eu * eu + ev * ev; if (!L2) L2 = 1e-9; double t = clamp1(((u - pu) * eu + (v - pv) * ev) / L2), du = pu + eu * t - u, dv = pv + ev * t - v, q = du * du + dv * dv; if (q < d2) d2 = q; } return sqr(d2);
}
NI static double rayTo(Grid* G, double u, double v, int ax, double sg) {
  double best = INF; bool odd = false; WORK.verts += G->nr; const double* a = (const double*)G->r; double c = ax ? u : v;
  for (int k = 0, m; k < G->nr; k++) { m = G->pr[k]; double p0 = a[m * 2 + ax], q0 = a[m * 2 + 1 - ax], p1 = a[k * 2 + ax], q1 = a[k * 2 + 1 - ax]; if ((q0 > c) != (q1 > c)) { double d = (p0 + (c - q0) * (p1 - p0) / (q1 - q0) - (ax ? v : u)) * sg; if (d > 0) { odd = !odd; if (d < best) best = d; } } }
  return odd ? best : -1;
}
static void markIn(Grid* G, const Box& b) {
  double cu = b.x * G->fx + b.z * G->fz, cv = -b.x * G->fz + b.z * G->fx, au = b.ux * G->fx + b.uz * G->fz, av = -b.ux * G->fz + b.uz * G->fx, r = b.hl + b.hw;
  for (int j = 0; j < G->nv; j++) { double y = (G->V[j] + G->V[j + 1]) / 2 - cv; if (y < -r || y > r) continue; for (int i = 0; i < G->nu; i++) { double x = (G->U[i] + G->U[i + 1]) / 2 - cu; if (x >= -r && x <= r && ab(x * au + y * av) < b.hl && ab(-x * av + y * au) < b.hw) G->cov[j * G->nu + i] = 1; } }
}
struct InG { Grid* G; double cu, cv, au, av, hl, hw; };
SI Box toWorld(const InG& g) { return {g.cu * g.G->fx - g.cv * g.G->fz, g.cu * g.G->fz + g.cv * g.G->fx, g.au * g.G->fx - g.av * g.G->fz, g.au * g.G->fz + g.av * g.G->fx, g.hl, g.hw, 0}; }
NI static void snapF(Grid* G, double* f, double s, double grow, const Fine* fine, bool quick, double A) {
  for (int pass = 0; pass < 2; pass++) for (int k = 0; k < 4; k++) {
    int ax = k >> 1; double sg = k & 1 ? 1 : -1, l = f[ax ? 0 : 2], h = f[ax ? 1 : 3], len = h - l, depth = (f[ax * 2 + 1] - f[ax * 2]) / 2; int n = ti(lo(8, hi(2, cei(len / 2)))); double e = lo(pass ? 0.25 : 0.75 * s + 0.1, len / 4), ex[8], ends[2], wl[8]; int ne = 0, nd = 0, nw = 0;
    for (int q = 0; q < n; q++) { double t = l + e + (len - 2 * e) * q / (n - 1), p = f[k] - sg * depth, d = rayTo(G, ax ? t : p, ax ? p : t, ax, sg); if (d >= 0) { ex[ne++] = p + sg * d; if (q == 0 || q == n - 1) ends[nd++] = p + sg * d; } }
    for (int i = 0; i < ne; i++) if ((ex[i] - f[k]) * sg <= 1.5 * s) wl[nw++] = ex[i]; if (!nw) continue; sortS(wl, nw, [&](double a, double b) { return (b - a) * sg < 0; });
    double to = wl[nw - 1];
    for (int i = 0; i < nw; i++) { double c = wl[i], mx = 0; int cnt = 0, on = 0, far = 0; for (int q = 0; q < nw; q++) { double o = (c - wl[q]) * sg; if (ab(o) < 0.05) on++; if (o > 1e-6) { cnt++; if (o > mx) mx = o; bool isEnd = false; for (int w = 0; w < nd; w++) isEnd |= ends[w] == wl[q]; if (o > grow && !isEnd) far++; } }
      if (mx <= grow || (on >= 0.5 * ne && ((mx <= 1 && cnt <= 0.25 * ne) || !far))) { to = c; break; } }
    to = sg > 0 ? hi(to, f[k] - 1.5 * s) : lo(to, f[k] + 1.5 * s); if ((sg > 0 ? to - f[k - 1] : f[k + 1] - to) > 0.3) f[k] = to;
  }
  for (int it = 0; it < 16; it++) { double w = 1; int wf = -1, wa = 0;
    for (int k = 0; k < 4; k++) { int ax = k >> 1; double l = ax ? f[0] : f[2], len = ax ? f[1] - f[0] : f[3] - f[2]; int na = ti(fine ? lo(16, hi(4, cei(len / fine->edge))) : quick || A > 10000 ? 4 : lo(8, hi(4, cei(len / 2)))); for (int a = 0; a <= na; a++) { double t = l + len * a / na, d = ax ? outD(G, t, f[k]) : outD(G, f[k], t); if (d > w) { w = d; wf = k; wa = a == 0 ? 0 : a == na ? 4 : 2; } } }
    if (wf < 0) break;
    if (wa == 0 || wa == 4) { int o = (wf >> 1 ? 0 : 2) + (wa ? 1 : 0); if ((o >> 1 ? f[1] - f[0] : f[3] - f[2]) < (wf >> 1 ? f[1] - f[0] : f[3] - f[2])) wf = o; }
    int ax = wf >> 1; if (f[ax * 2 + 1] - f[ax * 2] < 1) break; f[wf] += wf & 1 ? -0.25 : 0.25; }
}
struct Boxes { Box* p; int n; double cov; int dropped; double area; };
static double sampled(Grid* G, const Box* B, int nb, double A) {
  double s = hi(0.3, sqr(A / (A > 10000 ? 1500 : 4000))), *xs = mk<double>(T, G->nr + 1), n = 0, k = 0, *U = G->U, V1 = G->V[G->nv]; Box* L = mk<Box>(T, nb); for (int i = 0; i < nb; i++) { const Box& b = B[i]; L[i] = {b.x * G->fx + b.z * G->fz, -b.x * G->fz + b.z * G->fx, b.ux * G->fx + b.uz * G->fz, -b.ux * G->fz + b.uz * G->fx, b.hl, b.hw, 0}; }
  WORK.verts += G->nr * cei((V1 - G->V[0]) / s); const Pt* a = G->r;
  for (double v = G->V[0] + s / 2; v < V1; v += s) { int c = 0; for (int i = 0, j; i < G->nr; i++) { j = G->pr[i]; double av = a[j].z, bv = a[i].z; if ((av > v) != (bv > v)) xs[c++] = a[j].x + (v - av) * (a[i].x - a[j].x) / (bv - av); } sortS(xs, c, numLess);
    for (int i = 0; i + 1 < c; i += 2) for (double u = U[0] + s / 2 + cei((xs[i] - U[0] - s / 2) / s) * s; u < xs[i + 1]; u += s) { n++; for (int q = 0; q < nb; q++) { double du = u - L[q].x, dv = v - L[q].z; if (ab(du * L[q].ux + dv * L[q].uz) < L[q].hl && ab(-du * L[q].uz + dv * L[q].ux) < L[q].hw) { k++; break; } } } }
  return n ? k / n : 1;
}
// (H: its holes; pre: boxes it has already: more for what they leave bare)
NI static bool footPass(Ring P, double ux, double uz, const Fine* fine, bool quick, Boxes& R, const Ring* H = 0, int nh = 0, const Box* pre = 0, int npre = 0) {
  const double STEP = fine ? fine->step : 1; const int MAX = fine ? fine->max : 12; const Holed HP = holed(P, H, nh); const double A = HP.A; if (!(A > 2)) return false;
  struct Ed { double L; Pt p; double ex, ez; }; Ed* ed = mk<Ed>(T, P.n + 1); int ne = 0; double dirs[8][2] = {{ux, uz}}; int nd = 1;
  for (int k = 0, m = P.n - 1; k < P.n; m = k++) { double ex = P.p[k].x - P.p[m].x, ez = P.p[k].z - P.p[m].z, L = h2(ex, ez); if (L >= 2.5) ed[ne++] = {L, P.p[m], ex / L, ez / L}; }
  sortS(ed, ne, [](const Ed& a, const Ed& b) { return a.L > b.L; });
  for (int i = 0; i < ne; i++) { if (nd >= (fine ? fine->frames : 4) || ed[i].L < (fine ? hi(2, 0.06 * sqr(A)) : hi(4, 0.12 * sqr(A)))) break; bool all = true; for (int d = 0; d < nd; d++) if (!(turnOf(angOf(dirs[d][0], dirs[d][1]), angOf(ed[i].ex, ed[i].ez)) > (fine ? fine->turn * Q90 / 90 : D8))) { all = false; break; } if (all) { dirs[nd][0] = ed[i].ex; dirs[nd++][1] = ed[i].ez; } }
  auto framed = [&](double x, double z) { for (int d = 0; d < nd; d++) if (turnOf(angOf(dirs[d][0], dirs[d][1]), angOf(x, z)) < D3) return true; return false; };
  Grid *G0 = 0, *F[8]; int nf = 0; for (int d = 0; d < nd; d++) { Grid* G = frameGrid(HP, dirs[d][0], dirs[d][1], framed, STEP, fine ? 1 : 3); if (!d) G0 = G; if (G) F[nf++] = G; }
  if (!G0 || !(G0->aIn > 1)) return false; for (int k = 0; k < npre; k++) for (int i = 0; i < nf; i++) markIn(F[i], pre[k]); InG* out = mk<InG>(T, MAX + 8); int no = 0; auto put = [&](const InG& b) { out[no++] = b; Box w = toWorld(b); for (int i = 0; i < nf; i++) markIn(F[i], w); };
  for (int i = 0; i < ne; i++) { if (no >= 6) break; double L = ed[i].L, ex = ed[i].ex, ez = ed[i].ez; bool some = false; for (int g = 0; g < nf; g++) some |= turnOf(angOf(F[g]->fx, F[g]->fz), angOf(ex, ez)) < D3; if (some) continue;
    double du = ex * ux + ez * uz, dv = -ex * uz + ez * ux, pu = ed[i].p.x * ux + ed[i].p.z * uz, pv = -ed[i].p.x * uz + ed[i].p.z * ux, sg = area(P) > 0 ? 1 : -1, nu2 = -dv * sg, nv2 = du * sg;
    auto od = [&](double t, double d) { return outD(G0, pu + du * t + nu2 * d, pv + dv * t + nv2 * d) < 0.15; };
    static const double TT[4] = {2.5, 1.6, 1, 0.6};
    for (int q = 0; q < 4; q++) { double W = TT[q]; int M = ti(flo(L / 0.5)), b0 = -1, b1 = -1; for (int k = 0, r = -1; k <= M; k++) { if (!od(k * 0.5, W)) { r = -1; continue; } if (r < 0) r = k; if (k - r > b1 - b0) { b0 = r; b1 = k; } } if (b0 < 0) continue;
      double t0 = b0 * 0.5, t1 = b1 * 0.5; auto endOk = [&](double t) { return od(t, W * 0.25) && od(t, W * 0.5) && od(t, W * 0.75); };
      for (int it = 0; it < 24 && t1 - t0 >= 2 && !endOk(t0); it++) t0 += 0.5; for (int it = 0; it < 24 && t1 - t0 >= 2 && !endOk(t1); it++) t1 -= 0.5; if (t1 - t0 < 2) continue;
      double t = (t0 + t1) / 2, d = W / 2; put({G0, pu + du * t + nu2 * d, pv + dv * t + nv2 * d, du, dv, (t1 - t0) / 2, W / 2}); break; } }
  double grow = fine ? fine->grow : no ? 0.1 : 0.5, crumbs = fine ? hi(lo(fine->crumbs, 0.01 * A), 0.002 * A) : hi(lo(1.5, 0.02 * A), 0.004 * A);
  auto cov0 = [&]() { double t = 0; for (int c = 0; c < G0->N; c++) if (G0->IN[c] && G0->cov[c]) t += G0->wa[c]; return t; }; double got = cov0();
  for (int tries = 0; no < MAX && tries < 2 * MAX && got < (fine ? fine->cover : 0.97) * G0->aIn; tries++) {
    Grid* bg = 0; int bc[4] = {0}; double ba = crumbs, bar = 0; sortS(F, nf, [](Grid* p, Grid* q) { return p->ub > q->ub; });
    for (int g = 0; g < nf; g++) { Grid* G = F[g]; if (G->ub < ba) continue; int nu = G->nu, nv = G->nv, W1 = nu + 1, *h = G->h, *st = G->st; double gb = 0, *S = G->S; WORK.cells += nu * nv;
      for (int j = 0; j < nv; j++) for (int i = 0; i < nu; i++) { int c = j * nu + i; S[(j + 1) * W1 + i + 1] = (G->IN[c] && !G->cov[c] && !G->dead[c] ? G->wa[c] : 0) + S[j * W1 + i + 1] + S[(j + 1) * W1 + i] - S[j * W1 + i]; }
      for (int i = 0; i < nu; i++) h[i] = 0;
      for (int j = 0; j < nv; j++) { for (int i = 0; i < nu; i++) h[i] = G->IN[j * nu + i] ? h[i] + 1 : 0; int top = 0;
        for (int i = 0; i <= nu; i++) { int hh = i < nu ? h[i] : 0; while (top && h[st[top - 1]] >= hh) { int H = h[st[--top]], l = top ? st[top - 1] + 1 : 0; if (!H) continue; int r0 = j + 1 - H; double sc = S[(j + 1) * W1 + i] - S[r0 * W1 + i] - S[(j + 1) * W1 + l] + S[r0 * W1 + l]; if (sc > gb) gb = sc;
            if (sc > ba + 1e-9 || (ab(sc - ba) <= 1e-9 && bg)) { double ar = (G->U[i] - G->U[l]) * (G->V[j + 1] - G->V[r0]); if (sc > ba + 1e-9 || ar > bar) { ba = sc; bar = ar; bg = G; bc[0] = l; bc[1] = r0; bc[2] = i; bc[3] = j + 1; } } } st[top++] = i; } }
      G->ub = gb; }
    if (!bg) break; double f[4] = {bg->U[bc[0]], bg->U[bc[2]], bg->V[bc[1]], bg->V[bc[3]]}; if (!bg->exact) snapF(bg, f, STEP, grow, fine, quick, A);
    if (f[1] - f[0] > 0.3 && f[3] - f[2] > 0.3) put({bg, (f[0] + f[1]) / 2, (f[2] + f[3]) / 2, 1, 0, (f[1] - f[0]) / 2, (f[3] - f[2]) / 2});
    double now = cov0(); if (now - got < crumbs) for (int j = bc[1]; j < bc[3]; j++) for (int i = bc[0]; i < bc[2]; i++) bg->dead[j * bg->nu + i] = 1; got = now;
  }
  if (!no) return false; Box *all = mk<Box>(T, no), *fit = mk<Box>(T, no); for (int i = 0; i < no; i++) all[i] = toWorld(out[i]);
  sortS(all, no, [&](const Box& a, const Box& b) { return (ab(a.ux * ux + a.uz * uz) > 0.9999) > (ab(b.ux * ux + b.uz * uz) > 0.9999); });
  int nk = 0; for (int i = 0; i < no; i++) { const Box& b = all[i]; bool in = false; for (int j = 0; j < no && !in; j++) { const Box& c = all[j]; if (j == i || !(c.hl * c.hw > b.hl * b.hw || (c.hl * c.hw == b.hl * b.hw && j < i))) continue; bool every = true; for (int q = 0; q < 4 && every; q++) { double l = b.hl * (q < 2 ? 1 : -1), w = b.hw * (q & 1 ? -1 : 1), x = b.x + b.ux * l - b.uz * w - c.x, y = b.z + b.uz * l + b.ux * w - c.z; every = ab(x * c.ux + y * c.uz) < c.hl + 0.05 && ab(-x * c.uz + y * c.ux) < c.hw + 0.05; } in = every; } if (!in) fit[nk++] = b; }
  int n = nk; if (fine || (A <= 10000 && !quick)) { n = 0; static const double E[4][4] = {{1, 1, -1, 1}, {-1, 1, -1, -1}, {-1, -1, 1, -1}, {1, -1, 1, 1}};
    for (int k = 0; k < nk; k++) { Box b = fit[k]; bool ok = true; for (int e = 0; e < 4 && ok; e++) { const double* q = E[e]; int m = ti(lo(fine ? 24 : 12, hi(1, cei(h2((q[2] - q[0]) * b.hl, (q[3] - q[1]) * b.hw) / (fine ? 0.5 : 1))))); for (int i = 0; i < m && ok; i++) { double a = q[0] + (q[2] - q[0]) * i / m, c = q[1] + (q[3] - q[1]) * i / m, l = b.hl * a, w = b.hw * c, x = b.x + b.ux * l - b.uz * w, z = b.z + b.uz * l + b.ux * w; if (outD(G0, x * ux + z * uz, -x * uz + z * ux) > 1.15) ok = false; } } if (ok) fit[n++] = b; } }
  if (!n) return false; const Box* on = fit; int non = n; if (npre) { Box* b = mk<Box>(T, n + npre); cp_(b, fit, n * sizeof(Box)); cp_(b + n, pre, npre * sizeof(Box)); on = b; non += npre; } R = {fit, n, sampled(G0, on, non, A), nk - n, A}; return true;
}
static bool footBoxesQuick(Ring P, double ux, double uz, Boxes& B) {
  if (!footPass(P, ux, uz, 0, true, B)) return false; if (!(B.cov < 0.93 || B.dropped) || B.area > 10000) return true;
  Boxes F; if (footPass(P, ux, uz, &FINE, false, F) && F.cov > B.cov + 0.01) B = F; return true;
}
