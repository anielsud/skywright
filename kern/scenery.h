// Scenery made of a place's mapped lines (src/realBuildings.js): the rivers above the water as ribbons, the ripples' waves on them, and the cable cars'
// cables. Pixel for pixel, number for number what the JavaScript was (tools/test/farportk.js): its sine, its hypot, three.js's normals.
#pragma once
#include "fmath.h"

// pts: x, z, height, half width of each river's points in turn; counts: how many each has. -> pos (2 points a point: 3 floats), uv (2), nrm (3), idx;
// ball: the whole's bounding sphere. A little wider than the bed: the edges tuck under the banks
EX(river) void river(const double* pts, const i32* counts, int n, float* pos, float* uv, float* nrm, u32* idx, double* ball) {
  u32 o = 0, q = 0;
  for (int r = 0; r < n; r++, pts += counts[r - 1] * 4) { const int m = counts[r]; double v = 0;
    for (int i = 0; i < m; i++) { const double *p = pts + i * 4, *a = pts + (i ? i - 1 : 0) * 4, *b = pts + (i < m - 1 ? i + 1 : m - 1) * 4, dx = b[0] - a[0], dz = b[1] - a[1], L = hyp2(dx, dz), w = p[3] + 14, nx = -dz / (L ? L : 1) * w, nz = dx / (L ? L : 1) * w;
      if (i) v += hyp2(p[0] - p[-4], p[1] - p[-3]);
      float* P = pos + o * 3; P[0] = (float)(p[0] - nx); P[1] = (float)p[2]; P[2] = (float)(p[1] - nz); P[3] = (float)(p[0] + nx); P[4] = (float)p[2]; P[5] = (float)(p[1] + nz);
      float* U = uv + o * 2; U[0] = 0; U[1] = (float)(v / 40); U[2] = (float)(w / 20); U[3] = (float)(v / 40);
      if (i) { const u32 k = o - 2; u32* I = idx + q; I[0] = k; I[1] = k + 1; I[2] = k + 2; I[3] = k + 1; I[4] = k + 3; I[5] = k + 2; q += 6; }
      o += 2; } }
  memset(nrm, 0, o * 12);
  for (u32 t = 0; t < q; t += 3) { const float *A = pos + idx[t] * 3, *B = pos + idx[t + 1] * 3, *C = pos + idx[t + 2] * 3; const double cx = (double)C[0] - B[0], cy = (double)C[1] - B[1], cz = (double)C[2] - B[2], ax = (double)A[0] - B[0], ay = (double)A[1] - B[1], az = (double)A[2] - B[2], f[3] = {cy * az - cz * ay, cz * ax - cx * az, cx * ay - cy * ax};
    for (int e = 0; e < 3; e++) { float* N = nrm + idx[t + e] * 3; for (int c = 0; c < 3; c++) N[c] = (float)(N[c] + f[c]); } }
  double lo3[3] = {INF, INF, INF}, hi3[3] = {-INF, -INF, -INF}, far = 0;
  for (u32 k = 0; k < o; k++) { float* N = nrm + k * 3; const double x = N[0], y = N[1], z = N[2], l = __builtin_sqrt(x * x + y * y + z * z), s = 1 / (l ? l : 1); N[0] = (float)(x * s); N[1] = (float)(y * s); N[2] = (float)(z * s); for (int c = 0; c < 3; c++) { lo3[c] = lo(lo3[c], pos[k * 3 + c]); hi3[c] = hi(hi3[c], pos[k * 3 + c]); } }
  for (int c = 0; c < 3; c++) ball[c] = o ? (lo3[c] + hi3[c]) * 0.5 : 0;
  for (u32 k = 0; k < o; k++) { double d = 0; for (int c = 0; c < 3; c++) { const double e = ball[c] - pos[k * 3 + c]; d += e * e; } far = hi(far, d); }
  ball[3] = __builtin_sqrt(far);
}
// the river's ripples: the plane waves its tileable normal map is made of (waves.js: kx, ky, amplitude, phase each)
EX(ripple) void ripple(int n, u32 seed, double* o) {
  u32 a = seed; auto rr = [&] { a += 0x6d2b79f5u; u32 t = (a ^ a >> 15) * (1u | a); t = (t + (t ^ t >> 7) * (61u | t)) ^ t; return (double)(t ^ t >> 14) / 4294967296.0; }; // (noise.js mulberry32)
  for (int k = 0; k < n; k++, o += 4) { const double f = 1 + fl(fpow(rr(), 1.5) * 12), an = (rr() - 0.5) * 2.2, x = jround(fsin(an) * f); o[0] = x ? x : 1; o[1] = jround(fcos(an) * f * 1.6); o[2] = 1 / f; o[3] = rr() * 6.28; }
}
// sagging cables between the stations: of each line (kind: 2 one cable, else two 3 m either side; len: its numbers; flat: x, z of its stations). The ground is the
// page's: called with at alone, the points whose heights are wanted (x, z each); with their heights h, the cables' segments into o (6 numbers each). How many of either
EX(cables) int cables(const i32* kind, const i32* len, const double* flat, int n, double* at, const double* h, float* o) {
  int na = 0, ns = 0; auto ground = [&](double x, double z) { if (!h) { at[na * 2] = x; at[na * 2 + 1] = z; } return h ? h[na++] : (na++, 0.0); };
  for (int c = 0; c < n; flat += len[c++]) for (int k = 0; k + 3 < len[c]; k += 2) {
    const double ax = flat[k], az = flat[k + 1], bx = flat[k + 2], bz = flat[k + 3], L = hyp2(bx - ax, bz - az); if (L < 5) continue;
    const double ha = ground(ax, az) + 12, hb = ground(bx, bz) + 12, segs = hi(4, __builtin_ceil(L / 40));
    for (int q = 0; q < (kind[c] == 2 ? 1 : 2); q++) { const double side = kind[c] == 2 ? 0 : q ? 3 : -3, nx = -(bz - az) / L * side, nz = (bx - ax) / L * side; double px = 0, py = 0, pz = 0;
      for (int s = 0; s <= (int)segs; s++) { const double t = s / segs, x = ax + (bx - ax) * t + nx, z = az + (bz - az) * t + nz; double y = ha + (hb - ha) * t - fsin(t * 3.141592653589793) * L * 0.035; /* the sag */ y = hi(y, ground(x, z) + 3);
        if (s) { if (h) { float* P = o + ns * 6; P[0] = (float)px; P[1] = (float)py; P[2] = (float)pz; P[3] = (float)x; P[4] = (float)y; P[5] = (float)z; } ns++; } px = x; py = y; pz = z; } } }
  return h ? ns : na;
}
