// A vehicle's tree of pieces while it's built (src/treeK.js puts it in): its nodes, each after what it's on, and the meshes on them, their shapes
// read where they lie: merge, a mesh per material for all that moves as one. And what a knock does to a mesh: a dent.
// in: works.cpp
enum { RIGID = 1, STOP = 2, SEEN = 4 }; // (moves on its own, with all on it that doesn't; left as it is, with all on it that isn't rigid itself; shown)
enum { T_POINT, T_NORMAL, T_UV, T_UV1, T_LIT, T_SUN, T_LAMP, T_KINDS }; // (a mesh's attributes, src/treeK.js NAMES)
struct Twig { i32 up, how, leaf, pad; };
struct Leaf { i32 node, paint, kit; const void* ix; i32 w, ni, nv, took; Attr a[T_KINDS]; }; // (paint: which can be one mesh are the same number; kit: its spot in the kit's strip of colours, or -1; took: out, it went into another)
struct Merged { i32 node, leaf, nv, ni; void* ix; Attr a[T_KINDS]; }; // (leaf: its first)
struct MergeOut { i32 n; const Merged* m; };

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

// everything on a rigid node that moves with it, made one mesh per paint, in the node's own frame. W: each node's place, a Matrix4's numbers; spots: the kit's, u and v each
EX(merge) const MergeOut* merge(const Twig* T, int n, const double* W, Leaf* L, int nl, const float* spots) {
  i32 *own = anew<i32>(n + 1), *many = azero<i32>(n + 1); struct Lot { i32 node, paint, first, last, count; }; Vec<Lot> lots; i32 *next = anew<i32>(nl + 1), *lotOf = anew<i32>(n + 1); MergeOut* out = anew<MergeOut>(1);
  for (int i = 0; i < n; i++) { const Twig& t = T[i]; own[i] = t.how & STOP ? -1 : t.how & RIGID ? i : t.up < 0 ? -1 : own[t.up]; lotOf[i] = -1; if (own[i] >= 0 && t.leaf >= 0 && t.how & SEEN) many[own[i]]++; }
  Vec<i32> chain; // (a node's lots, the next after each)
  for (int i = 0; i < n; i++) { const int l = T[i].leaf, r = own[i]; if (r < 0 || l < 0 || !(T[i].how & SEEN) || (many[r] < 2 && L[l].kit < 0)) continue; L[l].took = 1; next[l] = -1;
    int k = lotOf[r]; while (k >= 0 && lots.p[k].paint != L[l].paint) k = chain.p[k];
    if (k < 0) { chain.push(lotOf[r]); lotOf[r] = lots.n; lots.push({r, L[l].paint, l, l, 1}); } else { Lot& q = lots.p[k]; next[q.last] = l; q.last = l; q.count++; } }
  Merged* M = azero<Merged>(lots.n + 1); out->n = 0; out->m = M;
  for (int j = 0; j < lots.n; j++) { const Lot& q = lots.p[j]; { int all = 0; for (int l = q.first; l >= 0; l = next[l]) all += L[l].ni; if (!all) continue; } /* (nothing in it: gone, and nothing made) */ Merged& m = M[out->n++]; m.node = q.node; m.leaf = q.first; Piece* P = azero<Piece>(q.count); const Leaf** F = anew<const Leaf*>(q.count); double back[16]; undone(W + q.node * 16, back); int i = 0;
    for (int l = q.first; l >= 0; l = next[l], i++) { const Leaf& f = L[l]; F[i] = &f; Piece& p = P[i]; double *at = anew<double>(16), *nm = anew<double>(9); onto(back, W + f.node * 16, at); const bool turn = normals(at, nm) < 0; p.ix = f.ix; p.w = f.w; p.ni = f.ni; p.nv = f.nv; p.how = turn ? TURN : 0; p.M = at; p.N = nm; }
    const Gathered* g = gather(P, q.count); m.nv = g->nv; m.ni = g->ni; m.ix = g->ix; const Strand* points = 0;
    for (int k = 0; k < T_KINDS; k++) { Strand* S = azero<Strand>(q.count); const Attr* like = 0; bool plain = false; // (stored as they all are; as floats where they aren't alike, or are placed)
      for (i = 0; i < q.count; i++) { const Attr& a = F[i]->a[k]; if (k == T_UV && F[i]->kit >= 0) { S[i].c[0] = spots[F[i]->kit * 2]; S[i].c[1] = spots[F[i]->kit * 2 + 1]; plain = true; } else if (a.p) { S[i].a = a; if (!like) like = &a; else if (a.type != like->type || a.w != like->w || a.norm != like->norm) plain = true; } else plain = true; }
      if (!like && k != T_UV && k != T_UV1) continue; Attr& o = m.a[k]; o.w = like ? like->w : 2; o.type = plain || k <= T_NORMAL || !like ? 0 : like->type; o.norm = o.type ? like->norm : 0; if (k == T_POINT) points = S;
      o.p = strand(P, q.count, S, points, m.nv, o.w, k == T_POINT ? 1 : k == T_NORMAL ? 2 : k == T_SUN ? 3 : 0, o.type, o.norm); } }
  return out;
}

// a dent: a mesh's points (P, its place W) within reach of `at` pushed along `way` (both in the world), the nearer the further, a little roughly (rough: 0.4; 0: smooth). dry: only whether it
// has any there. -> how many
EX(dent) int dent(float* P, int nv, const double* W, const double* w, double amount, double rough, u32 seed, int dry) {
  double B[16]; undone(W, B); const double *a = w, *u = w + 3, reach = 0.6 + amount * 3; int n = 0;
  const auto in = [&](const double* v, int r) { return B[r] * v[0] + B[4 + r] * v[1] + B[8 + r] * v[2]; }; const double x = in(a, 0) + B[12], y = in(a, 1) + B[13], z = in(a, 2) + B[14];
  double X = in(u, 0), Y = in(u, 1), Z = in(u, 2); { const double l = sq(X * X + Y * Y + Z * Z), k = 1 / (l ? l : 1); X *= k; Y *= k; Z *= k; }
  const auto some = [&](double f) { seed ^= seed << 13; seed ^= seed >> 17; seed ^= seed << 5; return (seed / 4294967296.0 - 0.5) * f * rough; }; if (!seed) seed = 1;
  for (int i = 0; i < nv; i++) { float* p = P + i * 3; const double dx = p[0] - x, dy = p[1] - y, dz = p[2] - z, d = sq(dx * dx + dy * dy + dz * dz); if (d > reach) continue; if (dry) return 1; const double t = 1 - d / reach, f = t * t * amount;
    p[0] = (float)(p[0] + X * f + some(f)); p[1] = (float)(p[1] + Y * f + some(f)); p[2] = (float)(p[2] + Z * f + some(f)); n++; }
  return n;
}
// which way its faces look now, at each point (three's computeVertexNormals)
EX(facing) void facing(const float* P, int nv, const void* ix, int w, int ni, float* N) {
  memset(N, 0, nv * 12); const auto v = [&](int k) { return 3 * (!ix ? k : w == 2 ? ((const u16*)ix)[k] : (int)((const u32*)ix)[k]); };
  for (int k = 0; k + 2 < ni; k += 3) { const int q[3] = {v(k), v(k + 1), v(k + 2)}; const float *a = P + q[0], *b = P + q[1], *c = P + q[2]; const double x = (double)c[0] - b[0], y = (double)c[1] - b[1], z = (double)c[2] - b[2], X = (double)a[0] - b[0], Y = (double)a[1] - b[1], Z = (double)a[2] - b[2], n[3] = {y * Z - z * Y, z * X - x * Z, x * Y - y * X};
    for (int c = 0; c < 3; c++) { float* o = N + q[c]; for (int r = 0; r < 3; r++) o[r] = (float)(o[r] + n[r]); } }
  for (int i = 0; i < nv; i++, N += 3) { const double l = sq((double)N[0] * N[0] + (double)N[1] * N[1] + (double)N[2] * N[2]), k = 1 / (l ? l : 1); for (int r = 0; r < 3; r++) N[r] = (float)(N[r] * k); }
}
