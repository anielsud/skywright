// A soup of triangles made indexed, and a mesh's triangles ordered into cull pieces: what the layout (draw.h) and the road tiles
// (roads.h) both end with.
#pragma once
#include "mem.h"

// a soup made indexed (weld.js): corners the same bit for bit shared, in the order they first come. st: floats a corner
struct Weld { u32* ix; i32* first; int nv; };
static Weld weld(const float* A, int n, int st) { u32 cap = 16; while (cap < (u32)n * 2) cap *= 2; i32* tb = anew<i32>(cap); memset(tb, 0xff, cap * 4); u32* hs = anew<u32>(n + 1); Weld w = {anew<u32>(n + 1), anew<i32>(n + 1), 0}; const u32* K = (const u32*)A;
  for (int v = 0; v < n; v++) { const u32* k = K + v * st; u64 h = 0x9E3779B97F4A7C15ull; int c = 0; for (; c + 1 < st; c += 2) { h = (h ^ ((u64)k[c] | (u64)k[c + 1] << 32)) * 0xff51afd7ed558ccdull; h ^= h >> 32; } if (c < st) { h = (h ^ k[c]) * 0xff51afd7ed558ccdull; h ^= h >> 32; } const u32 H = (u32)h; u32 s = H & (cap - 1); int hit = -1;
    for (;; s = (s + 1) & (cap - 1)) { const i32 u = tb[s]; if (u < 0) break; if (hs[u] != H) continue; const u32* q = K + w.first[u] * st; int e = 0; while (e < st && q[e] == k[e]) e++; if (e == st) { hit = u; break; } }
    if (hit < 0) { hit = w.nv++; w.first[hit] = v; hs[hit] = H; tb[s] = hit; } w.ix[v] = hit; }
  return w; }
// some of its floats (at, how many) a vertex
static float* pick(const float* A, const Weld& w, int st, int at, int k) { float* o = anew<float>(w.nv * k + 1); for (int v = 0; v < w.nv; v++) { const float* a = A + w.first[v] * st + at; for (int e = 0; e < k; e++) o[v * k + e] = a[e]; } return o; }

// ---- pieces: a range's triangles ordered by the square of the ground each is over (Z order), a box a square
// (a piece, 9 numbers: offset, count, its square x, z, whether it has a box, ... then the box)
struct Piece { double off, n, cx, cz, b[6]; double box; };
static u32 morton(u32 x, u32 z) { u32 k = 0; for (int b = 0; b < 12; b++) k |= (((x >> b) & 1) << (2 * b)) | (((z >> b) & 1) << (2 * b + 1)); return k; }
static void boxIn(const u32* I, const float* P, int a, int e, double* b) { b[0] = b[1] = b[2] = INF; b[3] = b[4] = b[5] = -INF; for (int i = a; i < e; i++) { const float* p = P + I[i] * 3; for (int q = 0; q < 3; q++) { const double x = p[q]; if (x < b[q]) b[q] = x; if (x > b[q + 3]) b[q + 3] = x; } } for (int q = 0; q < 3; q++) { b[q] -= 0.5; b[q + 3] += 0.5; } }
static void pieces(u32* I, const float* P, int s0, int e0, double size, Vec<Piece>& L) {
  const int n = (e0 - s0) / 3; if (n <= 0) return; i32 *cx = anew<i32>(n), *cz = anew<i32>(n); int mx = 0x7fffffff, mz = mx; for (int t = 0; t < n; t++) { const float *a = P + I[s0 + 3 * t] * 3, *b = P + I[s0 + 3 * t + 1] * 3, *c = P + I[s0 + 3 * t + 2] * 3; cx[t] = (int)fl(((double)a[0] + b[0] + c[0]) / (3 * size)); cz[t] = (int)fl(((double)a[2] + b[2] + c[2]) / (3 * size)); if (cx[t] < mx) mx = cx[t]; if (cz[t] < mz) mz = cz[t]; }
  struct Sq { u32 k; int n, at, cx, cz; }; Vec<Sq> S; i32* of = anew<i32>(n); for (int t = 0; t < n; t++) { const u32 k = morton(cx[t] - mx, cz[t] - mz); int q = 0; while (q < S.n && S[q].k != k) q++; if (q == S.n) S.push({k, 0, 0, cx[t], cz[t]}); S[q].n++; of[t] = q; }
  i32* ord = anew<i32>(S.n); for (int q = 0; q < S.n; q++) ord[q] = q; msort(ord, S.n, [&](i32 a, i32 b) { return S[a].k < S[b].k; }); int o = 0; for (int q = 0; q < S.n; q++) { S[ord[q]].at = o; o += S[ord[q]].n; }
  if (S.n > 1) { u32* src = anew<u32>(n * 3); memcpy(src, I + s0, n * 12); for (int t = 0; t < n; t++) { u32* d = I + s0 + 3 * S[of[t]].at++; d[0] = src[3 * t]; d[1] = src[3 * t + 1]; d[2] = src[3 * t + 2]; } } else S[0].at += S[0].n;
  for (int q = 0; q < S.n; q++) { const Sq& s = S[ord[q]]; Piece p; p.off = s0 + 3 * (s.at - s.n); p.n = s.n * 3; p.cx = s.cx; p.cz = s.cz; p.box = S.n > 1; boxIn(I, P, (int)p.off, (int)p.off + s.n * 3, p.b); L.push(p); } }

