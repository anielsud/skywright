// in: works.cpp
// Places undone and put one on another, and what a knock does to a mesh: a dent.
// a place undone, one after another, and a normal's: three's own sums in three's own order (Matrix4 and Matrix3), so that the numbers are its to the last bit
static void undone(const double* a, double* o) {
  const double A = a[0], D = a[1], G = a[2], B = a[4], F = a[5], H = a[6], C = a[8], J = a[9], K = a[10], x = a[12], y = a[13], z = a[14];
  const double t0 = F * K - J * H, t1 = C * H - B * K, t2 = B * J - C * F, t3 = x * J * H - C * y * H - x * F * K + B * y * K + C * F * z - B * J * z, d = A * t0 + D * t1 + G * t2, k = d == 0 ? 0 : 1 / d;
  o[0] = t0 * k; o[1] = (J * G - D * K) * k; o[2] = (D * H - F * G) * k; o[3] = 0; o[4] = t1 * k; o[5] = (A * K - C * G) * k; o[6] = (B * G - A * H) * k; o[7] = 0; o[8] = t2 * k; o[9] = (C * D - A * J) * k; o[10] = (A * F - B * D) * k; o[11] = 0;
  o[12] = t3 * k; o[13] = (C * y * G - x * J * G + x * D * K - A * y * K - C * D * z + A * J * z) * k; o[14] = (x * F * G - B * y * G - x * D * H + A * y * H + B * D * z - A * F * z) * k; o[15] = 1;
}
static void onto(const double* a, const double* b, double* o) { for (int c = 0; c < 4; c++) for (int r = 0; r < 4; r++) o[c * 4 + r] = r == 3 ? (c == 3 ? 1 : 0) : a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + (c == 3 ? a[12 + r] : 0); }
static double normals(const double* m, double* o) { // (its determinant: under 0, mirrored)
  const double a = m[0], b = m[1], c = m[2], d = m[4], e = m[5], f = m[6], g = m[8], h = m[9], i = m[10], t0 = i * e - f * h, t1 = f * g - i * d, t2 = h * d - e * g, D = a * t0 + b * t1 + c * t2, k = D == 0 ? 0 : 1 / D;
  o[0] = t0 * k; o[3] = (c * h - i * b) * k; o[6] = (f * b - c * e) * k; o[1] = t1 * k; o[4] = (i * a - c * g) * k; o[7] = (c * d - f * a) * k; o[2] = t2 * k; o[5] = (b * g - h * a) * k; o[8] = (e * a - b * d) * k; return D;
}


// a dent: a mesh's points (P, its place W) within reach of `at` pushed along `way` (both in the world), the nearer the further, a little roughly (rough: 0.4; 0: smooth). dry: only whether it
// has any there. -> how many
static int dent(float* P, int nv, const double* W, const double* w, double amount, double rough, u32 seed, int dry) {
  double B[16]; undone(W, B); const double *a = w, *u = w + 3, reach = 0.6 + amount * 3; int n = 0;
  const auto in = [&](const double* v, int r) { return B[r] * v[0] + B[4 + r] * v[1] + B[8 + r] * v[2]; }; const double x = in(a, 0) + B[12], y = in(a, 1) + B[13], z = in(a, 2) + B[14];
  double X = in(u, 0), Y = in(u, 1), Z = in(u, 2); { const double l = sq(X * X + Y * Y + Z * Z), k = 1 / (l ? l : 1); X *= k; Y *= k; Z *= k; }
  const auto some = [&](double f) { seed ^= seed << 13; seed ^= seed >> 17; seed ^= seed << 5; return (seed / 4294967296.0 - 0.5) * f * rough; }; if (!seed) seed = 1;
  for (int i = 0; i < nv; i++) { float* p = P + i * 3; const double dx = p[0] - x, dy = p[1] - y, dz = p[2] - z, d = sq(dx * dx + dy * dy + dz * dz); if (d > reach) continue; if (dry) return 1; const double t = 1 - d / reach, f = t * t * amount;
    p[0] = (float)(p[0] + X * f + some(f)); p[1] = (float)(p[1] + Y * f + some(f)); p[2] = (float)(p[2] + Z * f + some(f)); n++; }
  return n;
}
// which way its faces look now, at each point (three's computeVertexNormals)
static void facing(const float* P, int nv, const void* ix, int w, int ni, float* N) {
  memset(N, 0, nv * 12); const auto v = [&](int k) { return 3 * (!ix ? k : w == 2 ? ((const u16*)ix)[k] : (int)((const u32*)ix)[k]); };
  for (int k = 0; k + 2 < ni; k += 3) { const int q[3] = {v(k), v(k + 1), v(k + 2)}; const float *a = P + q[0], *b = P + q[1], *c = P + q[2]; const double x = (double)c[0] - b[0], y = (double)c[1] - b[1], z = (double)c[2] - b[2], X = (double)a[0] - b[0], Y = (double)a[1] - b[1], Z = (double)a[2] - b[2], n[3] = {y * Z - z * Y, z * X - x * Z, x * Y - y * X};
    for (int c = 0; c < 3; c++) { float* o = N + q[c]; for (int r = 0; r < 3; r++) o[r] = (float)(o[r] + n[r]); } }
  for (int i = 0; i < nv; i++, N += 3) { const double l = sq((double)N[0] * N[0] + (double)N[1] * N[1] + (double)N[2] * N[2]), k = 1 / (l ? l : 1); for (int r = 0; r < 3; r++) N[r] = (float)(N[r] * k); }
}
