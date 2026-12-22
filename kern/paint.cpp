// What a World paints and pours when it's made (src/paintK.js): its noise pictures (the clouds' puffs, the sky's noise, the
// ground's fine noise), the tileable wave maps, the shore's water and the lakes. Pixel for pixel, triangle for triangle what the
// JavaScript in clouds.js, sky.js, world.js, waves.js and realBuildings.js makes (tools/test/paintkern.js).
#include "earfull.h"

EX(room) void* room(u32 n) { return J.get(n + 8); }
EX(reset) void reset() { J.reset(); T.reset(); K.reset(); }

// ---- noise.js: mulberry32, the simplex noise
struct Rnd { u32 a; double operator()() { a += 0x6d2b79f5u; u32 t = (a ^ (a >> 15)) * (1 | a); t = (t + (t ^ (t >> 7)) * (61 | t)) ^ t; return (double)(t ^ (t >> 14)) / 4294967296.0; } };
struct Noise {
  u8 perm[512]; double F2, G2;
  Noise(u32 seed) { Rnd r{seed}; u8 p[256]; for (int i = 0; i < 256; i++) p[i] = i; for (int i = 255; i > 0; i--) { int j = (int)(r() * (i + 1)); u8 t = p[i]; p[i] = p[j]; p[j] = t; } for (int i = 0; i < 512; i++) perm[i] = p[i & 255]; F2 = 0.5 * (sqr(3) - 1); G2 = (3 - sqr(3)) / 6; }
  double n2(double xin, double yin) const {
    static const i8 GR[8][2] = {{1,1},{-1,1},{1,-1},{-1,-1},{1,0},{-1,0},{0,1},{0,-1}};
    const double s = (xin + yin) * F2, i = flo(xin + s), j = flo(yin + s), t = (i + j) * G2, x0 = xin - (i - t), y0 = yin - (j - t); const int i1 = x0 > y0, j1 = !i1;
    const double x1 = x0 - i1 + G2, y1 = y0 - j1 + G2, x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2; const int ii = (int)i & 255, jj = (int)j & 255; double n = 0, q;
    q = 0.5 - x0 * x0 - y0 * y0; if (q > 0) { const i8* g = GR[perm[ii + perm[jj]] & 7]; q *= q; n += q * q * (g[0] * x0 + g[1] * y0); }
    q = 0.5 - x1 * x1 - y1 * y1; if (q > 0) { const i8* g = GR[perm[ii + i1 + perm[jj + j1]] & 7]; q *= q; n += q * q * (g[0] * x1 + g[1] * y1); }
    q = 0.5 - x2 * x2 - y2 * y2; if (q > 0) { const i8* g = GR[perm[ii + 1 + perm[jj + 1]] & 7]; q *= q; n += q * q * (g[0] * x2 + g[1] * y2); }
    return 70 * n;
  }
  double fbm(double x, double y, int oct) const { double a = 1, f = 1, s = 0, m = 0; for (int o = 0; o < oct; o++) { s += a * n2(x * f, y * f); m += a; a *= 0.5; f *= 2; } return s / m; }
};
// x ** y for x in (0, 1], good to a few units in the last place (its result is cut to a byte)
static double powr(double x, double y) {
  u64 b; cp_(&b, &x, 8); int e = (int)(b >> 52) - 1023; b = (b & 0xfffffffffffffull) | 0x3ff0000000000000ull; double f; cp_(&f, &b, 8); if (f > 1.4142135623730951) { f *= 0.5; e++; }
  const double s = (f - 1) / (f + 1), z = s * s; double t = 0; for (int k = 21; k >= 1; k -= 2) t = t * z + 1.0 / k;
  const double p = (2 * s * t * 1.4426950408889634 + e) * y; if (p < -1000) return 0; const double n = jround(p), r = (p - n) * 0.6931471805599453; double q = 1; for (int k = 16; k >= 1; k--) q = 1 + q * r / k;
  b = (u64)((long long)n + 1023) << 52; double w; cp_(&w, &b, 8); return q * w;
}
// the clouds' puffs (clouds.js puffAtlas): 2 x 2 of z x z texels; bl: each one's 7 blobs [x, y, radius]
EX(puffs) void puffs(int z, const double* bl, u8* out) {
  const Noise* N = new (T.get(sizeof(Noise))) Noise(17); float* H = mk<float>(T, z * z); const int S = z * 2;
  for (int v = 0; v < 4; v++, bl += 21) {
    for (int y = 0; y < z; y++) for (int x = 0; x < z; x++) {
      const double px = (x + 0.5) / z - 0.5, py = (y + 0.5) / z - 0.5, edge = hi(0, lo(1, (0.5 - h2(px, py)) * 12)); double h = 0; if (!edge) { H[y * z + x] = 0; continue; }
      for (int b = 0; b < 21; b += 3) { const double dx = px - bl[b], dy = py - bl[b + 1], r = bl[b + 2], d = dx * dx + dy * dy; if (d < r * r) h = hi(h, sqr(r * r - d) / 0.36); }
      const double ns = N->fbm(px * 5 + v * 13, py * 5, 3) * 0.6 + N->fbm(px * 13 + v * 7, py * 13, 3) * 0.3, rim = 1 - lo(1, h * 1.6);
      H[y * z + x] = hi(0, h * 0.85 + ns * (0.18 + 0.4 * rim)) * edge;
    }
    auto g = [&](int x, int y) -> double { return H[(y < 0 ? 0 : y > z - 1 ? z - 1 : y) * z + (x < 0 ? 0 : x > z - 1 ? z - 1 : x)]; };
    for (int y = 0; y < z; y++) for (int x = 0; x < z; x++) {
      const double h = H[y * z + x]; double nx = (g(x - 4, y) - g(x + 4, y)) * 5, ny = (g(x, y - 4) - g(x, y + 4)) * 5; const double l = h3(nx, ny, 1), a = lo(1, hi(0, (h - 0.03) * 1.9)), e = a * a * (3 - 2 * a); nx /= l; ny /= l;
      u8* o = out + (((v >> 1) * z + y) * S + (v & 1) * z + x) * 4; o[0] = ti((nx * 0.5 + 0.5) * 255); o[1] = ti((ny * 0.5 + 0.5) * 255); o[2] = ti(lo(1, h) * 255); o[3] = e > 0 ? ti(powr(e, 1.2) * 255) : 0;
    }
  }
}
SI u8 clampB(double v) { return v <= 0 ? 0 : v >= 255 ? 255 : (u8)__builtin_rint(v); } // (a Uint8ClampedArray's rounding)
// World.tileNoise: s x s of value noise, no octaves of [cells across, amount], each texel tinted (rgb) and a little random
EX(tile) void tile(u32 seed, int s, const double* oc, int no, const double* tint, double base, double amp, u8* out) {
  Rnd r{seed}; double* V = mk0<double>(T, s * s);
  struct Col { int a, b; double f; }; Col* C = mk<Col>(T, s);
  for (int k = 0; k < no; k++) { const int P = (int)oc[k * 2]; const double am = oc[k * 2 + 1]; float* L = mk<float>(T, P * P); for (int i = 0; i < P * P; i++) L[i] = r();
    for (int x = 0; x < s; x++) { const double f = (double)x / s * P, i = flo(f), u = f - i; C[x] = {(int)i % P, ((int)i + 1) % P, u * u * (3 - 2 * u)}; }
    for (int y = 0; y < s; y++) { const float *A = L + C[y].a * P, *B = L + C[y].b * P; const double sv = C[y].f; double* o = V + y * s; for (int x = 0; x < s; x++) { const Col& c = C[x]; const double su = c.f; o[x] += ((A[c.a] * (1 - su) + A[c.b] * su) * (1 - sv) + (B[c.a] * (1 - su) + B[c.b] * su) * sv) * am; } } }
  for (int i = 0; i < s * s; i++, out += 4) { const double k = base + V[i] * amp + (r() - 0.5) * 24; out[0] = clampB(k * tint[0]); out[1] = clampB(k * tint[1]); out[2] = clampB(k * tint[2]); out[3] = 255; }
}
// sky.js cloudNoiseTexture: s x s; gr: the gradients of its five octaves (4, 8 .. 64 cells across) one after another, pt: C x C points
EX(sky) void sky(int s, const float* gr, const double* pt, int C, u8* out) {
  double* N[5]; struct Col { int a, b; double f, e; }; Col* L = mk<Col>(T, s);
  for (int o = 0, P = 4; o < 5; gr += P * P * 2, o++, P *= 2) { double* n = N[o] = mk<double>(T, s * s);
    for (int x = 0; x < s; x++) { const double X = (double)x / s * P, i = flo(X), f = X - i; L[x] = {(int)i % P, ((int)i + 1) % P, f, f * f * f * (f * (f * 6 - 15) + 10)}; }
    for (int y = 0; y < s; y++) { const float *A = gr + L[y].a * P * 2, *B = gr + L[y].b * P * 2; const double yf = L[y].f, v = L[y].e;
      for (int x = 0; x < s; x++) { const Col& c = L[x]; const double xf = c.f, u = c.e; const float *g0 = A + c.a * 2, *g1 = A + c.b * 2, *g2 = B + c.a * 2, *g3 = B + c.b * 2;
        const double a = g0[0] * xf + g0[1] * yf, b = g1[0] * (xf - 1) + g1[1] * yf, d = g2[0] * xf + g2[1] * (yf - 1), e = g3[0] * (xf - 1) + g3[1] * (yf - 1); *n++ = a + (b - a) * u + (d - a) * v + (a - b - d + e) * u * v; } } }
  for (int y = 0, k = 0; y < s; y++) for (int x = 0; x < s; x++, k++, out += 4) {
    auto fbm = [&](int from, int n) { double t = 0, a = 1, m = 0; for (int o = from; o < from + n; o++) { t += a * N[o][k]; m += a; a *= 0.5; } return t / m; };
    const double X = (double)x / s * C, Y = (double)y / s * C; const int xi = (int)X, yi = (int)Y; double best = 81;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { const int cx = xi + i, cy = yi + j; const double *p = pt + (((cy + C) % C) * C + (cx + C) % C) * 2, dx = cx + p[0] - X, dy = cy + p[1] - Y; best = lo(best, dx * dx + dy * dy); }
    out[0] = ti(cl255(128 + fbm(0, 4) * 300)); out[1] = ti(cl255(128 + fbm(2, 3) * 300)); out[2] = ti(cl255((1 - sqr(best)) * 255)); out[3] = 255;
  }
}

// ---- pictures made of plane waves with whole wave numbers (waves.js): the sum is one inverse Fourier transform of the few numbers
// that say which waves, two sums (the slopes along x and along y) as one's two parts
struct Cx { double r, i; };
static void fft(Cx* a, int n, int st, const Cx* w, int lg) { // (in place, n = 2 ^ lg values st apart; w: e^(2 pi i k / n))
  for (int i = 1, j = 0; i < n; i++) { int b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { Cx t = a[i * st]; a[i * st] = a[j * st]; a[j * st] = t; } }
  for (int L = 2; L <= n; L <<= 1) { const int h = L >> 1, q = n / L; for (int i = 0; i < n; i += L) for (int k = 0; k < h; k++) { Cx &A = a[(i + k) * st], &B = a[(i + k + h) * st]; const Cx& v = w[k * q]; const double x = B.r * v.r - B.i * v.i, y = B.r * v.i + B.i * v.r; B = {A.r - x, A.i - y}; A = {A.r + x, A.i + y}; } }
}
// wv: nw of [kx, ky, amount in the first sum, in the second, cos and sin of its phase]; w: s pairs (cos, sin) round the circle -> s x s pairs
EX(waves) Cx* waves(int s, const double* wv, int nw, const Cx* w) {
  Cx* F = mk0<Cx>(J, s * s); u8* on = mk0<u8>(T, s); const int q = s - 1; int lg = 0; while (1 << lg < s) lg++;
  for (int k = 0; k < nw; k++, wv += 6) { const double x = wv[2] / 2, y = wv[3] / 2, c = wv[4], d = wv[5]; const int kx = (int)wv[0], ky = (int)wv[1];
    Cx& A = F[(ky & q) * s + (kx & q)]; A.r += x * c - y * d; A.i += x * d + y * c; Cx& B = F[(-ky & q) * s + (-kx & q)]; B.r += x * c + y * d; B.i += y * c - x * d; on[kx & q] = on[-kx & q] = 1; }
  for (int x = 0; x < s; x++) if (on[x]) fft(F + x, s, s, w, lg);
  for (int y = 0; y < s; y++) fft(F + y * s, s, 1, w, lg);
  return F;
}
EX(normals) void normals(int s, const Cx* F, double k, u8* o) { for (int i = 0; i < s * s; i++, o += 4) { const double a = -F[i].r * k, b = -F[i].i * k, l = 1 / sqr(a * a + b * b + 1); o[0] = clampB((a * l * 0.5 + 0.5) * 255); o[1] = clampB((b * l * 0.5 + 0.5) * 255); o[2] = clampB((l * 0.5 + 0.5) * 255); o[3] = 255; } }

// ---- the shore's water (World.buildShoreWater): the fine grid H ((R + 1) squared heights, st apart from o), the cells partly under
// wl and those next to them, their triangles cut along wl. The points made once: a grid point's or an edge's number is looked up
// in two rows' worth of them (a cell touches no others)
static uptr R_[8];
EX(res) uptr* res() { return R_; }
EX(shore) void shore(const float* H, int R, double st, double o, double wl, int C) {
  const int W = R + 1; u8 *wet = mk<u8>(T, R * R), *draw = mk0<u8>(T, R * R), *lowr = mk<u8>(T, W * W);
  for (int i = 0; i < W * W; i++) lowr[i] = H[i] < wl;
  for (int j = 0; j < R; j++) for (int i = 0; i < R; i++) { const u8* q = lowr + j * W + i; wet[j * R + i] = q[0] + q[1] + q[W] + q[W + 1]; }
  for (int j = 0; j < R; j++) for (int i = 0; i < R; i++) { const int n = wet[j * R + i]; if (!n || n == 4) continue; for (int b = j ? j - 1 : 0; b <= j + 1 && b < R; b++) for (int a = i ? i - 1 : 0; a <= i + 1 && a < R; a++) if (wet[b * R + a]) draw[b * R + a] = 1; }
  Vec<float> P(J, 4096); Vec<u32> TR(K, 4096); // (TR: chunk, a, b, c)
  int *row[2] = {mk<int>(T, W * 4), mk<int>(T, W * 4)}; fill_(row[0], 255, W * 16); fill_(row[1], 255, W * 16); // (each grid point's own number, then those of its edges right, down, down-left)
  const int nc = (R + C - 1) / C; int* ord = mk<int>(T, nc * nc); fill_(ord, 255, nc * nc * 4); int chunks = 0;
  for (int j = 0; j < R; j++) {
    if (j) { int* t = row[0]; row[0] = row[1]; row[1] = t; fill_(t, 255, W * 16); }
    auto cell = [&](int g) { return row[g / W - j] + (g % W) * 4; };
    auto add = [&](double x, double z) { float* p = P.more(3); p[0] = x; p[1] = wl; p[2] = z; return (int)(P.n / 3 - 1); };
    auto grid = [&](int g) { int& v = *cell(g); if (v < 0) v = add(o + (g % W) * st, o + (g / W) * st); return v; };
    auto cross = [&](int g0, int g1) { const int a = g0 < g1 ? g0 : g1, b = g0 < g1 ? g1 : g0; int& v = cell(a)[b - a == 1 ? 1 : b - a == W ? 2 : 3]; if (v < 0) { const double t = ((double)H[a] - wl) / ((double)H[a] - (double)H[b]); v = add(o + ((a % W) + (double)((b % W) - (a % W)) * t) * st, o + ((a / W) + (double)(b / W - a / W) * t) * st); } return v; };
    for (int i = 0; i < R; i++) { if (!draw[j * R + i]) continue; int& c = ord[j / C * nc + i / C]; if (c < 0) c = chunks++;
      const int a = j * W + i, b = a + W, d = a + 1, t2[2][3] = {{a, b, d}, {b, b + 1, d}};
      for (const auto& t : t2) { int py[6], n = 0; for (int e = 0; e < 3; e++) { const int g = t[e], h = t[(e + 1) % 3]; if (lowr[g]) py[n++] = grid(g); if (lowr[g] != lowr[h]) py[n++] = cross(g, h); } for (int k = 1; k + 1 < n; k++) { u32* q = TR.more(4); q[0] = c; q[1] = py[0]; q[2] = py[k]; q[3] = py[k + 1]; } } }
  }
  // the triangles by their square, in the order the squares came; each square's [first index, indices, its box: 6 floats]
  const u32 nt = TR.n / 4; u32 *I = mk<u32>(J, nt * 3 + 1), *at = mk0<u32>(T, chunks + 1); float* Q = mk<float>(J, chunks * 8 + 1); for (u32 k = 0; k < nt; k++) at[TR[k * 4] + 1]++; for (int c = 0; c < chunks; c++) { ((u32*)Q)[c * 8] = at[c] * 3; at[c + 1] += at[c]; ((u32*)Q)[c * 8 + 1] = at[c + 1] * 3; for (int e = 0; e < 6; e++) Q[c * 8 + 2 + e] = e < 3 ? __builtin_inff() : -__builtin_inff(); }
  for (u32 k = 0; k < nt; k++) { const u32 *t = &TR[k * 4], c = t[0]; u32* w = I + at[c]++ * 3; float* b = Q + c * 8 + 2; for (int e = 0; e < 3; e++) { w[e] = t[e + 1]; const float* p = &P[t[e + 1] * 3]; for (int x = 0; x < 3; x++) { if (p[x] < b[x]) b[x] = p[x]; if (p[x] > b[x + 3]) b[x + 3] = p[x]; } } }
  R_[0] = (uptr)P.p; R_[1] = P.n; R_[2] = (uptr)I; R_[3] = nt * 3; R_[4] = (uptr)Q; R_[5] = chunks;
}

// ---- the lakes (RealScenery.buildLakes): each outline's own points, then points inside it every so far apart (they carry the
// depth), and all of them cut into triangles. ring: every lake's x, z; at[k]: where lake k starts
EX(lakes) void lakes(const double* ring, const int* at, int nl, double step, double most) {
  Vec<double> P(J, 4096); Vec<u32> I(J, 4096); int* n = mk<int>(J, nl + 1);
  for (int l = 0; l < nl; l++) { T.reset(); const u32 o = P.n / 2; n[l] = o; const Pt* R = (const Pt*)ring + at[l]; int m = at[l + 1] - at[l]; if (m > 2 && R[0].x == R[m - 1].x && R[0].z == R[m - 1].z) m--; if (m < 3) continue;
    double x0 = INF, z0 = INF, x1 = -INF, z1 = -INF; for (int k = 0; k < m; k++) { x0 = lo(x0, R[k].x); x1 = hi(x1, R[k].x); z0 = lo(z0, R[k].z); z1 = hi(z1, R[k].z); }
    const double sp = hi(step, sqr((x1 - x0) * (z1 - z0) / most)), r = sp * 0.35; P.put((const double*)R, m * 2); double* X = mk<double>(T, m); int* E = mk<int>(T, m);
    for (double z = z0 + sp / 2; z < z1; z += sp) { int nx = 0, ne = 0; // (this row's crossings of the outline, and the edges within r of it)
      for (int i = 0, j = m - 1; i < m; j = i++) { const Pt &a = R[i], &b = R[j]; if ((a.z > z) != (b.z > z)) X[nx++] = ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x; if (!((a.z - z > r && b.z - z > r) || (a.z - z < -r && b.z - z < -r))) E[ne++] = i; }
      for (double x = x0 + sp / 2; x < x1; x += sp) { bool in = false; for (int k = 0; k < nx; k++) in ^= x < X[k]; if (!in) continue;
        for (int k = 0; k < ne; k++) { const int i = E[k]; const Pt &a = R[i ? i - 1 : m - 1], &b = R[i]; const double ax = a.x - x, az = a.z - z, bx = b.x - x, bz = b.z - z; if ((ax > r && bx > r) || (ax < -r && bx < -r)) continue;
          const double dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz, t = hi(0, lo(1, -(ax * dx + az * dz) / (L ? L : 1))), u = ax + dx * t, v = az + dz * t; if (u * u + v * v <= r * r) { in = false; break; } }
        if (in) { double* p = P.more(2); p[0] = x; p[1] = z; } } }
    const int all = P.n / 2 - o; int* h = mk<int>(T, all - m + 2); for (int k = 0; k <= all - m + 1; k++) h[k] = k ? m + k - 1 : 0; Pt* D = mk<Pt>(T, all); cp_(D, &P[o * 2], all * sizeof(Pt)); // (a point inside: a hole of one)
    Vec<u32> tr(T, 256); earcut(D, h, all - m + 1, tr);
    for (u32 k = 0; k + 2 < tr.n; k += 3) { const u32 a = tr[k], b = tr[k + 1], c = tr[k + 2]; const bool up = (D[b].z - D[a].z) * (D[c].x - D[a].x) - (D[b].x - D[a].x) * (D[c].z - D[a].z) > 0; u32* q = I.more(3); q[0] = o + a; q[1] = o + (up ? b : c); q[2] = o + (up ? c : b); }
  }
  n[nl] = P.n / 2; R_[0] = (uptr)P.p; R_[1] = P.n; R_[2] = (uptr)I.p; R_[3] = I.n; R_[4] = (uptr)n;
}
