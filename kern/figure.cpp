// optimise: -Os
// A crew figure's body and clothes: the body mesh posed onto its rig (src/body.js poseBody's blend) and every garment grown from
// it (cloth.h, which builds the whole figure): the relaxed surface clothes are made on, a region of it cut out along its fields' zero lines,
// its open edges rolled into hems, pushed out, relaxed, its normals. As its
// JavaScript was (tools/test/ref/figure.js; tools/test/figurek.js holds them together).
#include "simd.h"
#include "mem.h"
static inline double hyp4(const double* v) { return hyp(v, 4); }

// ---- the blend
struct Seg { double dq[8], M[16], src[16], len; i32 bone, as, hasLen, pad; }; // (src: the source frame's inverse; as: the segment it counts as)
struct Knee { double kn[3], a[3]; i32 th, sh; };
struct Pose { double scale, KR; const float* pos; const u8 *bi, *bw, *hasDq; const double* dq; const i32* segOf; const Seg* seg; const Knee* knee; float *out, *along, *skW; u16* skI; u8* segI; i32 n, rigid, spine; };
static inline void toM4(const double* e, double& x, double& y, double& z) { double w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]), a = (e[0] * x + e[4] * y + e[8] * z + e[12]) * w, b = (e[1] * x + e[5] * y + e[9] * z + e[13]) * w; z = (e[2] * x + e[6] * y + e[10] * z + e[14]) * w; x = a; y = b; }
struct Blend { double b[8]; const double* ref;
  void clear() { memset(b, 0, 64); ref = 0; }
  void add(const double* d, double w) { if (!ref) ref = d; const double s = d[0] * ref[0] + d[1] * ref[1] + d[2] * ref[2] + d[3] * ref[3] < 0 ? -w : w; for (int j = 0; j < 8; j++) b[j] += d[j] * s; }
  void apply(double& vx, double& vy, double& vz) { const double n = hyp4(b); for (int j = 0; j < 8; j++) b[j] /= n; const double x = b[0], y = b[1], z = b[2], w = b[3], dx = b[4], dy = b[5], dz = b[6], dw = b[7];
    const double X = 2 * (-dw * x + dx * w - dy * z + dz * y), Y = 2 * (-dw * y + dx * z + dy * w - dz * x), Z = 2 * (-dw * z - dx * y + dy * x + dz * w), tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx);
    const double qx = vx + w * tx + y * tz - z * ty, qy = vy + w * ty + z * tx - x * tz, qz = vz + w * tz + x * ty - y * tx; vx = qx + X; vy = qy + Y; vz = qz + Z; } };
EX(room) void* room(int n) { return aalloc(n); }
static_assert((sizeof(void*) == 8 || sizeof(Pose) == 80) && sizeof(Seg) == 344 && sizeof(Knee) == 56, "figureK.js writes these");
EX(pose) void pose(const Pose* Sp) {
  const Pose& S = *Sp; static const double ID[8] = { 0, 0, 0, 1, 0, 0, 0, 0 }; Blend B;
  for (int i = 0; i < S.n; i++) {
    const u8 *bi = S.bi + i * 4, *bw = S.bw + i * 4; double x = S.pos[i * 3] * S.scale, y = S.pos[i * 3 + 1] * S.scale, z = S.pos[i * 3 + 2] * S.scale; bool f = false; for (int k = 0; k < 4; k++) if (bw[k] && S.hasDq[bi[k]]) f = true;
    if (f) { B.clear(); for (int k = 0; k < 4; k++) if (bw[k]) B.add(S.hasDq[bi[k]] ? S.dq + bi[k] * 8 : ID, bw[k] / 255.0); B.apply(x, y, z); }
    struct { int s; double w; } L[8]; int nl = 0; for (int k = 0; k < 4; k++) if (bw[k]) { L[nl].s = S.segOf[bi[k]]; L[nl++].w = bw[k] / 255.0; }
    int bone[8], nb = 0, best = -1; double sum[8], most = -1, px = 0, py = 0, pz = 0;
    auto tally = [&](int s, double w) { int b = S.seg[s].bone, j = 0; while (j < nb && bone[j] != b) j++; if (j == nb) { bone[nb] = b; sum[nb++] = 0; } sum[j] += w; if (sum[j] > most) { most = sum[j]; best = s; } };
    if (S.rigid) {
      for (int q = 0; q < 2; q++) { const Knee& K = S.knee[q]; double wt = 0; for (int e = 0; e < nl; e++) if (L[e].s == K.th || L[e].s == K.sh) wt += L[e].w; if (wt <= 0) continue;
        const double dx = x - K.kn[0], dy = y - K.kn[1], dz = z - K.kn[2]; if (sq(dx * dx + dy * dy + dz * dz) > 0.12) continue;
        const double t = lo(1, hi(0, (dx * K.a[0] + dy * K.a[1] + dz * K.a[2] + S.KR) / (2 * S.KR))), fs = t * t * (3 - 2 * t); int m = 0; for (int e = 0; e < nl; e++) if (L[e].s != K.th && L[e].s != K.sh) L[m++] = L[e]; L[m].s = K.th; L[m++].w = wt * (1 - fs); L[m].s = K.sh; L[m++].w = wt * fs; nl = m; break; }
      B.clear(); for (int e = 0; e < nl; e++) if (L[e].w > 0) { B.add(S.seg[L[e].s].dq, L[e].w); tally(L[e].s, L[e].w); }
      px = x; py = y; pz = z; B.apply(px, py, pz);
    } else for (int e = 0; e < nl; e++) { double a = x, b = y, c = z; toM4(S.seg[L[e].s].M, a, b, c); px += a * L[e].w; py += b * L[e].w; pz += c * L[e].w; tally(L[e].s, L[e].w); }
    S.out[i * 3] = (float)px; S.out[i * 3 + 1] = (float)py; S.out[i * 3 + 2] = (float)pz;
    const int g = best < 0 ? -1 : S.seg[best].as >= 0 ? S.seg[best].as : best; S.segI[i] = g < 0 ? S.spine : g; if (g >= 0 && S.seg[g].hasLen) { double a = x, b = y, c = z; toM4(S.seg[g].src, a, b, c); S.along[i] = (float)(b / S.seg[g].len); }
    for (int a = 1; a < nb; a++) for (int b = a; b > 0 && (sum[b] > sum[b - 1] || (sum[b] == sum[b - 1] && bone[b] < bone[b - 1])); b--) { double t = sum[b]; sum[b] = sum[b - 1]; sum[b - 1] = t; int u = bone[b]; bone[b] = bone[b - 1]; bone[b - 1] = u; } // (the most first, ties by the bone's number)
    if (nb > 4) nb = 4; double tot = 0; for (int k = 0; k < nb; k++) tot += sum[k]; if (tot == 0) tot = 1; for (int k = 0; k < nb; k++) { S.skI[i * 4 + k] = bone[k]; S.skW[i * 4 + k] = (float)(sum[k] / tot); }
  }
}

// ---- the clothes: a body in the heap till the next one's
static struct { int n, ni; float *pos, *nrm, *skW, *Q, *QN; u16* skI; u32* ix; bool cloth; } D;
static void normals(const float* p, int nv, const u32* ix, int ni, float* o) { // (three's computeVertexNormals: each corner's sum rounded as it's stored)
  memset(o, 0, nv * 12);
  for (int t = 0; t < ni; t += 3) { const int a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3; const double bx = p[b], by = p[b + 1], bz = p[b + 2], cx = p[c] - bx, cy = p[c + 1] - by, cz = p[c + 2] - bz, ax = p[a] - bx, ay = p[a + 1] - by, az = p[a + 2] - bz, x = cy * az - cz * ay, y = cz * ax - cx * az, z = cx * ay - cy * ax;
    const float a0 = (float)(o[a] + x), a1 = (float)(o[a + 1] + y), a2 = (float)(o[a + 2] + z), b0 = (float)(o[b] + x), b1 = (float)(o[b + 1] + y), b2 = (float)(o[b + 2] + z), c0 = (float)(o[c] + x), c1 = (float)(o[c + 1] + y), c2 = (float)(o[c + 2] + z); o[a] = a0; o[a + 1] = a1; o[a + 2] = a2; o[b] = b0; o[b + 1] = b1; o[b + 2] = b2; o[c] = c0; o[c + 1] = c1; o[c + 2] = c2; }
  for (int i = 0; i < nv * 3; i += 3) { const double x = o[i], y = o[i + 1], z = o[i + 2]; double l = sq(x * x + y * y + z * z); const double k = 1 / (l == 0 ? 1 : l); o[i] = (float)(x * k); o[i + 1] = (float)(y * k); o[i + 2] = (float)(z * k); }
}
// who's joined to whom, in the order the triangles name them (the sums' order)
struct Near { i32 *at, *n; u32* v; };
static Near near(const u32* ix, int ni, int nv) {
  Near N; N.at = azero<i32>(nv + 1); N.n = azero<i32>(nv); N.v = anew<u32>(ni * 2 + 1); for (int i = 0; i < ni; i++) N.at[ix[i] + 1] += 2; for (int i = 0; i < nv; i++) N.at[i + 1] += N.at[i];
  auto add = [&](u32 a, u32 b) { u32* l = N.v + N.at[a]; int m = N.n[a]; for (int k = 0; k < m; k++) if (l[k] == b) return; l[m] = b; N.n[a] = m + 1; };
  for (int t = 0; t < ni; t += 3) for (int e = 0; e < 3; e++) { u32 a = ix[t + e], b = ix[t + (e + 1) % 3]; add(a, b); add(b, a); } return N;
}
static void ease(float* Q, float* T, const Near& N, int nv, const u8* held) { // (each point six tenths of the way to its neighbours' middle)
  memcpy(T, Q, nv * 12); for (int v = 0; v < nv; v++) { const int m = N.n[v]; if (!m || (held && held[v])) continue; double x = 0, y = 0, z = 0; const u32* l = N.v + N.at[v]; for (int k = 0; k < m; k++) { const float* t = T + l[k] * 3; x += t[0]; y += t[1]; z += t[2]; } Q[v * 3] = (float)(T[v * 3] * 0.4 + x / m * 0.6); Q[v * 3 + 1] = (float)(T[v * 3 + 1] * 0.4 + y / m * 0.6); Q[v * 3 + 2] = (float)(T[v * 3 + 2] * 0.4 + z / m * 0.6); }
}
EX(body) void* body(int n, int ni) { hfree(D.pos); D.n = n; D.ni = ni; D.cloth = false; u8* p = (u8*)halloc(n * 12 * 4 + n * 16 + ni * 4 + n * 8); D.pos = (float*)p; D.nrm = D.pos + n * 3; D.Q = D.nrm + n * 3; D.QN = D.Q + n * 3; D.skW = D.QN + n * 3; D.ix = (u32*)(D.skW + n * 4); D.skI = (u16*)(D.ix + ni); return p; }
static void cloth() {
  if (D.cloth) return; D.cloth = true; const int n = D.n; const Near N = near(D.ix, D.ni, n); float *Q = D.Q, *T = anew<float>(n * 3); const float *P = D.pos, *M = D.nrm; memcpy(Q, P, n * 12);
  for (int it = 0; it < 8; it++) { ease(Q, T, N, n, 0); for (int v = 0; v < n * 3; v += 3) { double d = (Q[v] - (double)P[v]) * M[v] + (Q[v + 1] - (double)P[v + 1]) * M[v + 1] + (Q[v + 2] - (double)P[v + 2]) * M[v + 2]; d = clampd(d, 0, 0.006); for (int c = 0; c < 3; c++) Q[v + c] = (float)(P[v + c] + M[v + c] * d); } }
  normals(Q, n, D.ix, D.ni, D.QN);
}
struct Rec { double p[3], n[3], p0[3], n0[3], f[8]; i32 src, k, id, rim; };
struct Shell { float *Q, *N, *skW; u16* skI; u32 *ix, *open; i32 nv, ni, no; };
static Shell R; static Vec<Rec> rec;
static void between(const double* a, const double* b, double t, bool first, double* o) { double m[3]; for (int c = 0; c < 3; c++) m[c] = a[c] + (b[c] - a[c]) * t; const double l = sq(m[0] * m[0] + m[1] * m[1] + m[2] * m[2]); if (l > 0.6) { const double k = 1 / l; for (int c = 0; c < 3; c++) o[c] = m[c] * k; } else for (int c = 0; c < 3; c++) o[c] = first ? a[c] : b[c]; }
// F: nf fields of n floats, in a row. 0: nothing of it
static Shell* shell(const float* F, int nf, int base, double off, double hem, int smooth, int skinHem) {
  if (base) cloth(); const int n = D.n; const float *BP = base ? D.Q : D.pos, *BN = base ? D.QN : D.nrm; rec = {}; rec.need(n); i32* vr = anew<i32>(n); memset(vr, 0xff, n * 4); IMap cr[8]; for (int j = 0; j < nf; j++) cr[j] = {}; int serial = n;
  Vec<u32> ix; Vec<i32> made; // (made: the records in the shell, in order)
  auto of = [&](int i) { if (vr[i] >= 0) return (int)vr[i]; Rec r; for (int c = 0; c < 3; c++) { r.p[c] = BP[i * 3 + c]; r.n[c] = BN[i * 3 + c]; r.p0[c] = D.pos[i * 3 + c]; r.n0[c] = D.nrm[i * 3 + c]; } for (int j = 0; j < nf; j++) r.f[j] = F[j * n + i]; r.src = i; r.k = i; r.id = -1; r.rim = 0; rec.push(r); return (int)(vr[i] = rec.n - 1); };
  auto cut = [&](int a, int b, int j) { int u = a, w = b; if (rec[a].k > rec[b].k) { u = b; w = a; } const i64 key = ((i64)rec[u].k << 32) | (u32)rec[w].k; int hit = cr[j].get(key); if (hit >= 0) return hit;
    const Rec U = rec[u], W = rec[w]; const double t = U.f[j] / (U.f[j] - W.f[j]); const bool in = U.f[j] >= 0; Rec r; for (int c = 0; c < 3; c++) { r.p[c] = U.p[c] + (W.p[c] - U.p[c]) * t; r.p0[c] = U.p0[c] + (W.p0[c] - U.p0[c]) * t; } between(U.n, W.n, t, in, r.n); between(U.n0, W.n0, t, in, r.n0); for (int q = 0; q < nf; q++) r.f[q] = U.f[q] + (W.f[q] - U.f[q]) * t; r.f[j] = 0; r.src = in ? U.src : W.src; r.k = serial++; r.id = -1; r.rim = 1; rec.push(r); cr[j].set(key, rec.n - 1); return rec.n - 1; };
  for (int t = 0; t < D.ni; t += 3) {
    int P[16], np = 3; { bool none = false; for (int j = 0; j < nf && !none; j++) { const float* f = F + j * n; if (f[D.ix[t]] < 0 && f[D.ix[t + 1]] < 0 && f[D.ix[t + 2]] < 0) none = true; } if (none) continue; } // (wholly outside one of them: most of the body)
    for (int e = 0; e < 3; e++) P[e] = of(D.ix[t + e]);
    for (int j = 0; j < nf && np; j++) { bool all = true; for (int e = 0; e < np; e++) if (!(rec[P[e]].f[j] >= 0)) all = false; if (all) continue; int O[16], no = 0; for (int e = 0; e < np; e++) { const int a = P[e], b = P[(e + 1) % np]; const bool ia = rec[a].f[j] >= 0, ib = rec[b].f[j] >= 0; if (ia) O[no++] = a; if (ia != ib) O[no++] = cut(a, b, j); } np = no >= 3 ? no : 0; for (int e = 0; e < np; e++) P[e] = O[e]; }
    if (np < 3) continue; for (int e = 0; e < np; e++) { Rec& r = rec[P[e]]; if (r.id < 0) { r.id = made.n; made.push(P[e]); } P[e] = r.id; } for (int e = 1; e < np - 1; e++) { ix.push(P[0]); ix.push(P[e]); ix.push(P[e + 1]); }
  }
  const int nv = made.n, ni = ix.n; if (!ni) return 0;
  double *P = anew<double>(nv * 3), *N = anew<double>(nv * 3); u8* rim = anew<u8>(nv); R.skI = anew<u16>(nv * 4); R.skW = anew<float>(nv * 4); for (int v = 0; v < nv; v++) { const Rec& r = rec[made[v]]; for (int c = 0; c < 3; c++) { P[v * 3 + c] = r.p[c]; N[v * 3 + c] = r.n[c]; } rim[v] = r.rim; for (int q = 0; q < 4; q++) { R.skI[v * 4 + q] = D.skI[r.src * 4 + q]; R.skW[v * 4 + q] = D.skW[r.src * 4 + q]; } }
  IMap E = {}; E.init(ni); Vec<i32> uses; Vec<u32> ea, eb; for (int t = 0; t < ni; t += 3) for (int e = 0; e < 3; e++) { u32 a = ix[t + e], b = ix[t + (e + 1) % 3]; if (a > b) { u32 q = a; a = b; b = q; } const i64 k = ((i64)a << 32) | b; int h = E.get(k); if (h < 0) { E.set(k, uses.n); uses.push(1); ea.push(a); eb.push(b); } else uses[h]++; }
  Vec<u32> op; for (int i = 0; i < uses.n; i++) if (uses[i] == 1) { op.push(ea[i]); op.push(eb[i]); rim[ea[i]] = rim[eb[i]] = 1; }
  { i32 *at = azero<i32>(nv + 1), *m = azero<i32>(nv); u32* l = anew<u32>(op.n + 1); Vec<i32> who; for (int i = 0; i < op.n; i++) at[op[i] + 1]++; for (int v = 0; v < nv; v++) at[v + 1] += at[v];
    for (int i = 0; i < op.n; i += 2) { u32 a = op[i], b = op[i + 1]; if (!m[a]) who.push(a); l[at[a] + m[a]++] = b; if (!m[b]) who.push(b); l[at[b] + m[b]++] = a; } double* T = anew<double>(nv * 3);
    for (int it = 0; it < 4; it++) { memcpy(T, N, nv * 24); for (int i = 0; i < who.n; i++) { const int v = who[i]; double s[3] = { T[v * 3] * 2, T[v * 3 + 1] * 2, T[v * 3 + 2] * 2 }; for (int k = 0; k < m[v]; k++) { const double* t = T + l[at[v] + k] * 3; s[0] += t[0]; s[1] += t[1]; s[2] += t[2]; } double h = hyp(s, 3); if (h == 0) h = 1; for (int c = 0; c < 3; c++) N[v * 3 + c] = s[c] / h; } } }
  float* Q = R.Q = anew<float>(nv * 3); for (int v = 0; v < nv; v++) { const double d = off * (rim[v] ? hem : 1); const double* p = skinHem && rim[v] ? rec[made[v]].p0 : P + v * 3; for (int c = 0; c < 3; c++) Q[v * 3 + c] = (float)(p[c] + N[v * 3 + c] * d); }
  if (smooth) { const Near M = near(ix.p, ni, nv); float* T = anew<float>(nv * 3); for (int it = 0; it < smooth; it++) ease(Q, T, M, nv, rim);
    for (int v = 0; v < nv; v++) { if (rim[v]) continue; const double d0 = off * 0.6, *p = P + v * 3, *m = N + v * 3; float* q = Q + v * 3; const double d = (q[0] - p[0]) * m[0] + (q[1] - p[1]) * m[1] + (q[2] - p[2]) * m[2]; if (d < d0) for (int c = 0; c < 3; c++) q[c] = (float)(q[c] + m[c] * (d0 - d)); } }
  R.N = anew<float>(nv * 3); normals(Q, nv, ix.p, ni, R.N); R.ix = ix.p; R.open = op.p; R.nv = nv; R.ni = ni; R.no = op.n; return &R;
}

#include "cloth.h"
EX(specNames) const char* specNames() { return fig::SPECNAMES; }
EX(helmets) void helmets(fig::Helmets* h) { fig::HM = h; } // (kept in the heap)
// the figure on the body in D: what it is, each point's part of the body, eye, how far along, where it is standing, its lips' share -> its materials
struct Made { float *P, *N, *C, *W; u16* B; u32* ix; i32 nv, ni; };
EX(figure) Made* figure(const fig::Spec* s, const u8* seg, const u8* eye, const float* al, const float* rs, const float* lip) {
  static Made o[fig::NMAT]; fig::Z = s; fig::SG = seg; fig::EY = eye; fig::AL = al; fig::RS = rs; fig::LIP = lip; fig::figure(); for (int k = 0; k < fig::NMAT; k++) { fig::Mat& m = fig::MT[k]; o[k] = { m.P.p, m.N.p, m.C.p, m.W.p, m.B.p, m.ix.p, m.P.n / 3, m.ix.n }; } return o;
}

// ---- a posed figure's box (src/threeFast.js SkinnedMesh.computeBoundingBox): n points P, each on 4 bones (I: u16 or u8; W), M: the
// bones' matrices, b and v: the mesh's bind matrix and its inverse; o: min, max. 0: a point that isn't a number
typedef double d2 __attribute__((vector_size(16)));
struct Aff { d2 a, b, c, t; double az, bz, cz, tz, w[4]; bool flat; };
static Aff affOf(const double* m) { Aff A = { { m[0], m[1] }, { m[4], m[5] }, { m[8], m[9] }, { m[12], m[13] }, m[2], m[6], m[10], m[14], { m[3], m[7], m[11], m[15] }, false }; A.flat = m[3] == 0 && m[7] == 0 && m[11] == 0 && m[15] == 1; return A; }
static inline void through(const Aff& A, double x, double y, double z, d2& o, double& oz) { o = A.a * x + A.b * y + A.c * z + A.t; oz = A.az * x + A.bz * y + A.cz * z + A.tz; if (!A.flat) { const double w = 1 / (A.w[0] * x + A.w[1] * y + A.w[2] * z + A.w[3]); o = o * w; oz *= w; } }
template <class T> static int skinBox(const float* P, const T* I, const float* W, int n, const Aff* M, const Aff& b, const Aff& v, double* o) {
  d2 l = { INF, INF }, h = { -INF, -INF }; double lz = INF, hz = -INF, bad = 0;
  for (int i = 0; i < n; i++, P += 3, I += 4, W += 4) {
    d2 p, S = {}, q; double z, Sz = 0, qz; through(b, P[0], P[1], P[2], p, z);
    for (int k = 0; k < 4; k++) { const double s = W[k]; if (s == 0) continue; through(M[I[k]], p[0], p[1], z, q, qz); S += q * s; Sz += qz * s; }
    through(v, S[0], S[1], Sz, q, qz); bad += (q[0] - q[0]) + (q[1] - q[1]) + (qz - qz); l = __builtin_wasm_pmin_f64x2(l, q); h = __builtin_wasm_pmax_f64x2(h, q); if (qz < lz) lz = qz; if (qz > hz) hz = qz;
  }
  o[0] = l[0]; o[1] = l[1]; o[2] = lz; o[3] = h[0]; o[4] = h[1]; o[5] = hz; return bad == 0;
}
EX(skinbox) int skinbox(const float* P, const void* I, int iw, const float* W, int n, const double* M, int nb, const double* bv, double* o) {
  Aff* A = anew<Aff>(nb); for (int k = 0; k < nb; k++) A[k] = affOf(M + k * 16); const Aff b = affOf(bv), v = affOf(bv + 16);
  return iw == 2 ? skinBox(P, (const u16*)I, W, n, A, b, v, o) : skinBox(P, (const u8*)I, W, n, A, b, v, o);
}
