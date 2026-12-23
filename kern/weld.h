// A soup of triangles made indexed, and a mesh's triangles ordered into cull pieces: what the layout (draw.h) and the road tiles
// (roads.h) both end with.
#pragma once
#include "mem.h"
#include "simd.h"

// a soup made indexed (weld.js): corners the same bit for bit shared, in the order they first come. st: floats a corner (4 or more)
// (the first twelve make the hash: corners alike in those and not in the rest are told apart as they're compared)
struct Weld { u32* ix; i32* first; int nv; };
static Weld weld(const float* A, int n, int st) { u32 cap = 16; while (cap < (u32)n * 2) cap *= 2; i32* tb = anew<i32>(cap); memset(tb, 0xff, cap * 4); u32* hs = anew<u32>(n + 1); Weld w = {anew<u32>(n + 1), anew<i32>(n + 1), 0}; const u32* K = (const u32*)A; const int hn = st < 12 ? st : 12;
  for (int v = 0; v < n; v++) { const u32* k = K + v * st; u64 h = 0x9E3779B97F4A7C15ull; int c = 0; for (; c + 1 < hn; c += 2) { h = (h ^ ((u64)k[c] | (u64)k[c + 1] << 32)) * 0xff51afd7ed558ccdull; h ^= h >> 32; } if (c < hn) { h = (h ^ k[c]) * 0xff51afd7ed558ccdull; h ^= h >> 32; } const u32 H = (u32)h; u32 s = H & (cap - 1); int hit = -1;
    for (;; s = (s + 1) & (cap - 1)) { const i32 u = tb[s]; if (u < 0) break; if (hs[u] != H) continue; const u32* q = K + w.first[u] * st; v128_t d = wasm_v128_xor(wasm_v128_load(q + st - 4), wasm_v128_load(k + st - 4)); for (int e = 0; e + 4 < st; e += 4) d = wasm_v128_or(d, wasm_v128_xor(wasm_v128_load(q + e), wasm_v128_load(k + e))); if (!wasm_v128_any_true(d)) { hit = u; break; } }
    if (hit < 0) { hit = w.nv++; w.first[hit] = v; hs[hit] = H; tb[s] = hit; } w.ix[v] = hit; }
  return w; }
// some of its floats (at, how many) a vertex
static float* pick(const float* A, const Weld& w, int st, int at, int k) { float* o = anew<float>(w.nv * k + 1); for (int v = 0; v < w.nv; v++) { const float* a = A + w.first[v] * st + at; for (int e = 0; e < k; e++) o[v * k + e] = a[e]; } return o; }

// ---- pieces: a range's triangles ordered by the square of the ground each is over (Z order), a box a square
// (a piece, 9 numbers: offset, count, its square x, z, whether it has a box, ... then the box)
struct Piece { double off, n, cx, cz, b[6]; double box; };
static u32 morton(u32 x, u32 z) { u32 k = 0; for (int b = 0; b < 12; b++) k |= (((x >> b) & 1) << (2 * b)) | (((z >> b) & 1) << (2 * b + 1)); return k; }
// (P: room for one more number at its end)
static void boxIn(const u32* I, const float* P, int a, int e, double* b) { v128_t l = wasm_f32x4_const_splat(__builtin_inff()), h = wasm_f32x4_const_splat(-__builtin_inff()); for (int i = a; i < e; i++) { const v128_t p = wasm_v128_load(P + I[i] * 3); l = wasm_f32x4_pmin(l, p); h = wasm_f32x4_pmax(h, p); } float L[4], H[4]; wasm_v128_store(L, l); wasm_v128_store(H, h); for (int q = 0; q < 3; q++) { b[q] = L[q] - 0.5; b[q + 3] = H[q] + 0.5; } }
static void pieces(u32* I, const float* P, int s0, int e0, double size, Vec<Piece>& L) {
  const int n = (e0 - s0) / 3; if (n <= 0) return; i64* sq = anew<i64>(n + 1); const v128_t z3 = wasm_f64x2_splat(3 * size); v128_t mn = wasm_i32x4_const_splat(0x7fffffff), mx = wasm_i32x4_const_splat(-0x7fffffff); auto xz = [&](u32 v) { const v128_t a = wasm_v128_load(P + v * 3); return wasm_f64x2_promote_low_f32x4(wasm_i32x4_shuffle(a, a, 0, 2, 0, 2)); };
  for (int t = 0; t < n; t++) { const u32* i = I + s0 + 3 * t; const v128_t c = wasm_i32x4_trunc_sat_f64x2_zero(wasm_f64x2_floor(wasm_f64x2_div(wasm_f64x2_add(wasm_f64x2_add(xz(i[0]), xz(i[1])), xz(i[2])), z3))); wasm_v128_store64_lane(sq + t, c, 0); mn = wasm_i32x4_min(mn, c); mx = wasm_i32x4_max(mx, c); }
  const i32* cs = (i32*)sq; const int mx0 = wasm_i32x4_extract_lane(mn, 0), mz0 = wasm_i32x4_extract_lane(mn, 1), nx = wasm_i32x4_extract_lane(mx, 0) - mx0 + 1, nz = wasm_i32x4_extract_lane(mx, 1) - mz0 + 1; const bool small = nx <= 64 && nz <= 64; i32 at[64 * 64]; if (small) memset(at, 0xff, nx * nz * 4); // (at: a square's place in S)
  struct Sq { u32 k; int n, at, cx, cz; }; Vec<Sq> S; i32* of = anew<i32>(n); for (int t = 0; t < n; t++) { const int x = cs[t * 2] - mx0, z = cs[t * 2 + 1] - mz0; int q; if (small) { q = at[z * nx + x]; if (q < 0) q = at[z * nx + x] = S.n; } else { const u32 k = morton(x, z); q = 0; while (q < S.n && S[q].k != k) q++; } if (q == S.n) S.push({morton(x, z), 0, 0, cs[t * 2], cs[t * 2 + 1]}); S.p[q].n++; of[t] = q; }
  i32* ord = anew<i32>(S.n); for (int q = 0; q < S.n; q++) ord[q] = q; msort(ord, S.n, [&](i32 a, i32 b) { return S[a].k < S[b].k; }); int o = 0; for (int q = 0; q < S.n; q++) { S[ord[q]].at = o; o += S[ord[q]].n; }
  if (S.n > 1) { u32* src = anew<u32>(n * 3); memcpy(src, I + s0, n * 12); for (int t = 0; t < n; t++) { u32* d = I + s0 + 3 * S[of[t]].at++; d[0] = src[3 * t]; d[1] = src[3 * t + 1]; d[2] = src[3 * t + 2]; } } else S[0].at += S[0].n;
  for (int q = 0; q < S.n; q++) { const Sq& s = S[ord[q]]; Piece p; p.off = s0 + 3 * (s.at - s.n); p.n = s.n * 3; p.cx = s.cx; p.cz = s.cz; p.box = S.n > 1; boxIn(I, P, (int)p.off, (int)p.off + s.n * 3, p.b); L.push(p); } }

// ---- a mesh's far form: over its own corners, those within a cell of `cell` m that face the same of six ways as one (the first of them
// that comes), the triangles that leaves with an area, each once. I, L: its index and pieces; A: the new index; R: a piece's range of it
static void coarse(const u32* I, const Vec<Piece>& L, const float* P, const float* N, int nv, double cell, Vec<u32>& A, Vec<i32>& R) {
  u32 cap = 16; while (cap < (u32)nv * 2) cap *= 2; i32 *tb = anew<i32>(cap), *to = anew<i32>(nv + 1), (*C)[4] = (i32(*)[4])anew<i32>(nv * 4 + 4); memset(tb, 0xff, cap * 4); memset(to, 0xff, nv * 4);
  auto rep = [&](u32 v) { if (to[v] >= 0) return (u32)to[v]; const float *p = P + v * 3, *n = N + v * 3; const float x = n[0] < 0 ? -n[0] : n[0], y = n[1] < 0 ? -n[1] : n[1], z = n[2] < 0 ? -n[2] : n[2]; const int a = y >= x && y >= z ? 1 : x >= z ? 0 : 2; i32* c = C[v]; for (int q = 0; q < 3; q++) c[q] = (i32)fl(p[q] / cell); c[3] = a * 2 + (n[a] < 0);
    u32 h = 0x811c9dc5u; for (int q = 0; q < 4; q++) h = (h ^ (u32)c[q]) * 0x9E3779B1u, h ^= h >> 15; for (u32 s = h & (cap - 1);; s = (s + 1) & (cap - 1)) { const i32 u = tb[s]; if (u < 0) { tb[s] = v; return (u32)(to[v] = (i32)v); } const i32* d = C[u]; if (d[0] == c[0] && d[1] == c[1] && d[2] == c[2] && d[3] == c[3]) return (u32)(to[v] = u); } };
  for (int q = 0; q < L.n; q++) { const int s = (int)L[q].off, e = s + (int)L[q].n, a0 = A.n; u32 tc = 16; while (tc < (u32)(e - s)) tc *= 2; i32* ts = anew<i32>(tc); memset(ts, 0xff, tc * 4);
    for (int t = s; t < e; t += 3) { u32 a = rep(I[t]), b = rep(I[t + 1]), c = rep(I[t + 2]); if (a == b || b == c || a == c) continue; while (a > b || a > c) { const u32 k = a; a = b; b = c; c = k; }
      bool had = false; for (u32 k = ((a * 0x9E3779B1u) ^ (b * 0x85EBCA6Bu) ^ (c * 0xC2B2AE35u)) & (tc - 1);; k = (k + 1) & (tc - 1)) { const i32 u = ts[k]; if (u < 0) { ts[k] = A.n; break; } if (A[u] == a && A[u + 1] == b && A[u + 2] == c) { had = true; break; } } if (had) continue; A.push(a); A.push(b); A.push(c); }
    R.push(a0); R.push(A.n - a0); } }
