// Pictures the page works out texel by texel (src/pixelK.js): the light on the hangar's floor (the lamp over the bay, the sun
// through the door and the skylights, the vehicle's shadows) and its walls' relief (src/hangarFloor.js), the aircraft
// skin's detail (src/skinTexture.js), and noise at many points for the small ones. Against the JavaScript they were
// (tools/test/ref/pixel.js): tools/test/pixelk.js.
#include "mem.h"
#include "noise.h"
#ifdef __wasm__
inline void* operator new(__SIZE_TYPE__, void* p) noexcept { return p; }
#else
#include <new>
#endif

static inline u8 byteOf(double v) { return v <= 0 ? 0 : v >= 255 ? 255 : (u8)__builtin_rint(v); } // (a Uint8ClampedArray's rounding)
static inline int clampi(int v, int m) { return v < 0 ? 0 : v > m ? m : v; }

// ---------------- the hangar's floor ----------------
// Kept between calls, w x h texels over the floor: the lamps' light map (lm), the lamp's pool (key) and the sun's share (sun),
// each a number a texel (their colours are one each, put on in `light`), and the shadows' shares (sh: 0 the sun's, 1 the lamp's).
struct Floor {
  // from pixelK.js, field by field (doubles): the hall, the sun's direction, the lamp (place, direction, cone, strength), the light a texel's bytes hold
  double HW, HD, EAVE, RIDGE, door[3], sky[8], floorSun, s[3], sunUp, kp[3], kd[3], outer, inner, ki;
  double amb[3], lmk, sunC[3], keyC[3], g;
  i32 w, h; u8 *lm, *hit; float *key, *sun, *sh[2]; i32 has[2];
};
static const int FLOOR_IN = __builtin_offsetof(Floor, w) / 8; // (the doubles above)
static const float* LINEAR; static const u8* ENC; // (a byte's light, 256; light's byte, 4096)
static double roofY(const Floor& F, double x) { return F.EAVE + (F.RIDGE - F.EAVE) * (1 - ab(x) / F.HW); }

// The roof's steel over the floor, which breaks the skylights' patches into bands: the portal frames' trusses (every 10 m: a top
// and a bottom chord, a vertical every 4 m), the purlins, the sprinkler mains and the heating ducts. What runs along the hall is
// at one height, so a ray meets it by its x there alone: worked out once an hour (Bar)
struct Bar { double y, off, half, duct; }; // (duct: only over the hall's middle, z from -HD + 6 to HD - 2)
struct Roof { const Floor& F; double ky, chord, dx, off[4], den[4]; int nb = 0; Bar bar[48];
  Roof(const Floor& f) : F(f) {
    const double* s = F.s; ky = s[0] / s[1]; chord = F.EAVE - 0.4; dx = 2 * F.HW / 24; const double kk = (F.RIDGE - F.EAVE) / F.HW;
    for (int i = 0; i < 4; i++) { const double sg = F.sky[i * 2] + F.sky[i * 2 + 1] < 0 ? -1 : 1; off[i] = kk * sg; den[i] = s[1] + kk * sg * s[0]; }
    auto add = [&](double x, double drop, double r0, double r1, int duct) { const double y = roofY(F, x) - drop; bar[nb++] = { y, y * ky - x, r1 < 0 ? r0 * __builtin_sqrt(1 + ky * ky) : r0 + r1 * ab(ky), (double)duct }; };
    for (double x = -F.HW + 2; x < F.HW - 1 && nb < 40; x += 3.2) add(x, 0.12, 0.04, 0.1, 0);
    for (int i = -3; i <= 3; i += 2) add(i * i == 9 ? i * 26 / 3 : i * 6, 0.9, 0.07, -1, 0); // (-26, -6, 6, 26)
    for (int i = -1; i <= 1; i += 2) add(i * 18, 2.2, 0.45, -1, 1);
  }
  bool shades(double x, double z, double tEnd) const {
    const double *s = F.s, top1 = tEnd * s[1];
    for (int i = 0; i < nb; i++) { const Bar& b = bar[i]; if (b.y < top1 && ab(x + b.off) < b.half) { if (!b.duct) return true; const double zz = z + b.y / s[1] * s[2]; if (zz > -F.HD + 6 && zz < F.HD - 2) return true; } }
    // (only the frames between the floor's z and where the ray leaves)
    const bool flat = ab(s[2]) < 1e-4; const double z1 = z + tEnd * s[2], za = lo(z, z1) - 0.14, zb = hi(z, z1) + 0.14; const int n = (int)jr(2 * F.HD / 10);
    int k = (int)__builtin_ceil((za + F.HD) / 10), e = (int)__builtin_floor((zb + F.HD) / 10); if (k < 0) k = 0; if (e > n) e = n;
    for (; k <= e; k++) { const double zf = -F.HD + 10 * k; double t0 = 0, t1 = tEnd;
      if (flat) { if (ab(z - zf) > 0.14) continue; } else { const double ta = (zf - 0.14 - z) / s[2], tb = (zf + 0.14 - z) / s[2]; t0 = hi(0, lo(ta, tb)); t1 = lo(tEnd, hi(ta, tb)); if (t1 <= t0) continue; }
      const double y0 = t0 * s[1], y1 = t1 * s[1], top = roofY(F, x + (t0 + t1) / 2 * s[0]) - 0.3;
      if (y1 > chord - 0.12 && y0 < chord + 0.12) return true;
      if (y1 > top - 0.15 && y0 < top + 0.15) return true;
      if (y1 > chord && y0 < top) { const double xa = x + t0 * s[0], xb = x + t1 * s[0]; if (__builtin_floor((hi(xa, xb) + 0.05 + F.HW) / dx) > __builtin_floor((lo(xa, xb) - 0.05 + F.HW) / dx)) return true; } }
    return false;
  }
  static double jr(double v) { return __builtin_floor(v + 0.5); }
  // the sun's share at the floor's (x, z): 1 through the door, floorSun through a skylight
  double through(double x, double z) const {
    const double* s = F.s;
    if (s[2] < -1e-3) { const double t = (-F.HD - z) / s[2], xx = x + t * s[0]; if (t * s[1] < F.door[2] && xx > F.door[0] && xx < F.door[1]) return 1; }
    for (int i = 0; i < 4; i++) { const double t = (F.RIDGE - off[i] * x) / den[i], xx = x + t * s[0]; if (t > 0 && xx > F.sky[i * 2] && xx < F.sky[i * 2 + 1] && ab(z + t * s[2]) < F.HD) return shades(x, z, t) ? 0 : F.floorSun; }
    return 0;
  }
};

EX(tables) void tables(const float* lin, const u8* enc) { LINEAR = lin; ENC = enc; }
EX(hall) Floor* hall(int w, int h) { Floor* F = (Floor*)halloc(sizeof(Floor)); memset(F, 0, sizeof(Floor)); F->w = w; F->h = h; const int n = w * h; F->lm = (u8*)halloc(n * 3); F->hit = (u8*)halloc(n); F->key = (float*)halloc(n * 4); F->sun = (float*)halloc(n * 4); for (int i = 0; i < 2; i++) F->sh[i] = (float*)halloc(n * 4); return F; }
EX(hallIn) int hallIn() { return FLOOR_IN; }
// an hour's light: the light map's bytes (rgba) kept, the lamp's pool and the sun's patches worked out
EX(hour) void hour(Floor* Fp, const u8* lm) {
  Floor& F = *Fp; const int w = F.w, h = F.h; for (int i = 0; i < w * h; i++) for (int c = 0; c < 3; c++) F.lm[i * 3 + c] = lm[i * 4 + c];
  const bool up = F.sunUp && F.s[1] > 0.02; const Roof* R = up ? new (aalloc(sizeof(Roof))) Roof(F) : 0; const double span = hi(1e-6, F.inner - F.outer);
  for (int j = 0, q = 0; j < h; j++) { const double z = (j + 0.5) / h * 2 * F.HD - F.HD, Lz = F.kp[2] - z, Ly = F.kp[1];
    for (int i = 0; i < w; i++, q++) { const double x = (i + 0.5) / w * 2 * F.HW - F.HW, Lx = F.kp[0] - x, d2 = Lx * Lx + Ly * Ly + Lz * Lz, id = 1 / __builtin_sqrt(d2);
      const double t = lo(1, hi(0, (-(Lx * F.kd[0] + Ly * F.kd[1] + Lz * F.kd[2]) * id - F.outer) / span));
      F.key[q] = (float)(F.ki * t * t * (3 - 2 * t) * Ly * id / hi(d2, 0.01));
      F.sun[q] = up ? (float)((R->through(x, z) + R->through(x + 0.06, z + 0.05) + R->through(x - 0.06, z - 0.05)) / 3) : 0; } } // (three points: a softer edge)
}
// a shadow on the floor, k 0 the sun's, 1 the lamp's: begun, each mesh's triangles laid on it, then softened over (2 r + 1)^2 texels
EX(shadow) void shadow(Floor* F, int k) { F->has[k] = 0; memset(F->hit, 0, F->w * F->h); }
EX(cast) void cast(Floor* Fp, int k, const float* P, int np, const u32* I, int ni, const double* m) {
  Floor& F = *Fp; const int W = F.w, H = F.h; const double sx = W / (2 * F.HW), sz = H / (2 * F.HD), *s = F.s, *kp = F.kp; double* A = anew<double>(np * 2);
  for (int i = 0; i < np; i++, P += 3) { const double x = P[0], y = P[1], z = P[2], e = 1 / (m[3] * x + m[7] * y + m[11] * z + m[15]), X = (m[0] * x + m[4] * y + m[8] * z + m[12]) * e, Y = hi(0, (m[1] * x + m[5] * y + m[9] * z + m[13]) * e), Z = (m[2] * x + m[6] * y + m[10] * z + m[14]) * e;
    if (k) { const double t = kp[1] / hi(0.05, kp[1] - Y); A[i * 2] = (kp[0] + (X - kp[0]) * t + F.HW) * sx; A[i * 2 + 1] = (kp[2] + (Z - kp[2]) * t + F.HD) * sz; }
    else { const double t = Y / s[1]; A[i * 2] = (X - s[0] * t + F.HW) * sx; A[i * 2 + 1] = (Z - s[2] * t + F.HD) * sz; } }
  const int n = I ? ni : np; u8* hit = F.hit; int any = 0;
  for (int t = 0; t + 2 < n; t += 3) {
    const double *a = A + (I ? I[t] : t) * 2, *b = A + (I ? I[t + 1] : t + 1) * 2, *c = A + (I ? I[t + 2] : t + 2) * 2, A2 = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); if (!(ab(A2) > 1e-9)) continue;
    // (the texels whose middles it covers)
    const double lx = lo(a[0], lo(b[0], c[0])), hx = hi(a[0], hi(b[0], c[0])), ly = lo(a[1], lo(b[1], c[1])), hy = hi(a[1], hi(b[1], c[1])); if (!(hx > 0 && hy > 0 && lx < W && ly < H)) continue;
    const int x0 = (int)hi(0, __builtin_ceil(lx - 0.5)), x1 = (int)lo(W - 1, __builtin_floor(hx - 0.5)), y0 = (int)hi(0, __builtin_ceil(ly - 0.5)), y1 = (int)lo(H - 1, __builtin_floor(hy - 0.5));
    for (int y = y0; y <= y1; y++) { const double py = y + 0.5, u0 = (b[0] - a[0]) * (py - a[1]), u1 = (c[0] - b[0]) * (py - b[1]), u2 = (a[0] - c[0]) * (py - c[1]); u8* o = hit + y * W;
      for (int x = x0; x <= x1; x++) { const double px = x + 0.5; if ((u0 - (b[1] - a[1]) * (px - a[0])) * A2 >= 0 && (u1 - (c[1] - b[1]) * (px - b[0])) * A2 >= 0 && (u2 - (a[1] - c[1]) * (px - c[0])) * A2 >= 0) { o[x] = 1; any = 1; } } }
  }
  F.has[k] |= any;
}
EX(soften) int soften(Floor* Fp, int k, int r, double share) { // (across, then down)
  Floor& F = *Fp; if (!F.has[k]) return 0; const int W = F.w, H = F.h; u8* a = anew<u8>(W * H); float* o = F.sh[k]; const float g = (float)(share / ((2 * r + 1) * (2 * r + 1)));
  for (int y = 0; y < H; y++) { const u8* p = F.hit + y * W; u8* q = a + y * W; for (int x = 0; x < W; x++) { int s = 0; for (int d = -r; d <= r; d++) s += p[clampi(x + d, W - 1)]; q[x] = (u8)s; } }
  for (int y = 0; y < H; y++, o += W) { const u8* R[5]; for (int d = -r; d <= r; d++) R[d + r] = a + clampi(y + d, H - 1) * W; for (int x = 0; x < W; x++) { int s = 0; for (int d = 0; d <= 2 * r; d++) s += R[d][x]; o[x] = s * g; } }
  return 1;
}
// the floor's light as sRGB bytes (rgba) under the dark of what stands on it (ao: rgba, its red)
EX(light) void light(const Floor* Fp, const u8* ao, u8* out) {
  const Floor& F = *Fp; const int n = F.w * F.h; float A[3][256], K[3], S[3]; const bool a = F.has[0], b = F.has[1];
  for (int c = 0; c < 3; c++) { for (int i = 0; i < 256; i++) A[c][i] = (float)((F.amb[c] + LINEAR[i] * F.lmk) * F.g * 4095 / 255); K[c] = (float)(F.keyC[c] * F.g * 4095); S[c] = (float)(F.sunC[c] * F.g * 4095); }
  for (int q = 0; q < n; q++, out += 4) { const float d = ao[q * 4], k = b ? F.key[q] * (1 - F.sh[1][q]) : F.key[q], s = a ? F.sun[q] * (1 - F.sh[0][q]) : F.sun[q]; const u8* m = F.lm + q * 3;
    for (int c = 0; c < 3; c++) { const float v = d * A[c][m[c]] + k * K[c] + s * S[c]; out[c] = ENC[v < 4095 ? (int)v : 4095]; } out[3] = 255; }
}
// a colour picture (rgba, changed in place) darker and lighter by its normal picture's slope, lit from above
EX(emboss) void emboss(u8* d, const u8* nrm, int n, double k) {
  float G[256], B[256]; for (int i = 0; i < 256; i++) { G[i] = (float)(1 + k * (i / 255.0 * 2 - 1)); B[i] = (float)(0.25 * k * (i / 255.0 * 2 - 1.8)); }
  for (n *= 4; n; n -= 4, d += 4, nrm += 4) { float s = G[nrm[1]] + B[nrm[2]]; if (s < 0.2f) s = 0.2f; for (int c = 0; c < 3; c++) { const float v = d[c] * s; d[c] = v > 255 ? 255 : (u8)__builtin_rintf(v); } }
}

// a painted panel's grain: every texel (rgba) a random step lighter or darker, up to a / 2 levels, and its roughness (the second picture's green) up to b / 2
EX(grain) void grain(u8* d, u8* r, int n, u32 seed, double a, double b) {
  u64 s = seed; auto next = [&]() { s = s * 16807 % 2147483647; return (double)(s - 1) / 2147483646 - 0.5; };
  for (; n--; d += 4, r += 4) { const double k = next() * a; for (int c = 0; c < 3; c++) d[c] = byteOf(d[c] + k); r[1] = byteOf(r[1] + next() * b); }
}

// ---------------- noise ----------------
// noise.js fbm at n points
EX(noises) void noises(u32 seed, int oct, const double* x, const double* y, int n, double* out) { const Noise* N = new (aalloc(sizeof(Noise))) Noise(seed); for (int i = 0; i < n; i++) out[i] = N->fbm(x[i], y[i], oct); }
// the skin's detail (s x s) out of its three paintings: height (its red), roughness (its red, under a soft grime), wear (its blue).
// cs: s / 4 + 1 of the cosine then as many of the sine round the tile. The grime's finest wave is some 16 texels long, so it is
// taken at every fourth texel and drawn between them (within two levels of it taken everywhere)
EX(skin) void skin(int s, const u8* h, const u8* r, const u8* w, const double* cs, u8* o) {
  const Noise* N = new (aalloc(sizeof(Noise))) Noise(5); const int m = s / 4 + 1; const double* sn = cs + m; float* G = anew<float>(m * m);
  for (int y = 0; y < m; y++) for (int x = 0; x < m; x++) G[y * m + x] = (float)(0.92 + 0.25 * (N->fbm(cs[x] * 1.3 + 7, sn[x] * 1.3 + cs[y] * 1.1, 4) * 0.5 + N->fbm(sn[y] * 2.2 + 3, cs[y] * 2.2 + sn[x] * 0.8, 3) * 0.5));
  for (int y = 0; y < s; y++) { const float *a = G + (y >> 2) * m, *b = a + m, v = (y & 3) * 0.25f;
    for (int x = 0; x < s; x += 4) { const int c = x >> 2; const float p = a[c] + (b[c] - a[c]) * v, q = (a[c + 1] + (b[c + 1] - a[c + 1]) * v - p) * 0.25f;
      for (int i = 0; i < 4; i++, o += 4, h += 4, r += 4, w += 4) { o[0] = h[0]; o[1] = byteOf(r[0] * (p + q * i)); o[2] = w[2]; o[3] = 255; } } }
}
