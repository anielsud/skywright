// A mesh simplified by edge collapse: meshoptimizer 1.1's meshopt_simplifyWithAttributes (vendor/addons/meshopt_simplifier.module.js,
// its twin: the same triangles in the same order, tools/test/simplifyk.js), for what we ask of it: an absolute error, no target
// count, no locked vertices. Its arithmetic, in single precision and in its order; made again each round there, kept here: which
// edges can go, what each would cost and which triangles are round a vertex, and only what a round's collapses touched worked out
// again (a round touches a few edges in a hundred). An edge whose cost can't come under the limit is dropped at its first part.
// Derived from meshoptimizer, MIT License, Copyright (C) 2016-2026, by Arseny Kapoulkine: kern/meshopt_LICENSE.md
#include "mem.h"
#include <wasm_simd128.h>
typedef v128_t f4;
#define ADD wasm_f32x4_add
#define SUB wasm_f32x4_sub
#define MUL wasm_f32x4_mul
#define SPL wasm_f32x4_splat
static inline float sqf(float x) { return __builtin_sqrtf(x); }
static inline float abf(float x) { return __builtin_fabsf(x); }
static const float FMAX = 3.40282346638528859812e+38f; static const u32 NONE = ~0u;

struct P3 { float x, y, z, pad; };
// (a: a00 a11 a22 c; m: a10 a21 a20 w; b: b0 b1 b2 and, in vq, 1 / w)
struct Quad { f4 a, m, b; };
static inline void qadd(Quad& Q, const Quad& R) { Q.a = ADD(Q.a, R.a); Q.m = ADD(Q.m, R.m); Q.b = ADD(Q.b, R.b); }
static inline float weight(const Quad& Q) { return wasm_f32x4_extract_lane(Q.m, 3); }
static inline float qeval(const Quad& Q, const P3& p) {
  f4 v = wasm_v128_load(&p), r = ADD(Q.b, MUL(Q.m, wasm_i32x4_shuffle(v, v, 1, 2, 0, 3))); r = ADD(r, r); r = MUL(ADD(r, MUL(Q.a, v)), v);
  return wasm_f32x4_extract_lane(Q.a, 3) + wasm_f32x4_extract_lane(r, 0) + wasm_f32x4_extract_lane(r, 1) + wasm_f32x4_extract_lane(r, 2);
}
static inline void inv(Quad& Q) { float w = weight(Q); Q.b = wasm_f32x4_replace_lane(Q.b, 3, w == 0.f ? 0.f : 1.f / w); }
static inline float qerr(const Quad& Q, const P3& p) { return abf(qeval(Q, p)) * wasm_f32x4_extract_lane(Q.b, 3); }
// the plane v (its normal, its distance) weighed by w
static inline Quad plane(f4 v, float w) { f4 k = MUL(v, SPL(w)); Quad Q; Q.a = MUL(v, k); Q.m = wasm_f32x4_replace_lane(MUL(wasm_i32x4_shuffle(v, v, 0, 1, 0, 3), wasm_i32x4_shuffle(k, k, 1, 2, 2, 3)), 3, w); Q.b = MUL(v, wasm_i32x4_shuffle(k, k, 3, 3, 3, 3)); return Q; }
static inline f4 cross(f4 u, f4 v) { return SUB(MUL(wasm_i32x4_shuffle(u, u, 1, 2, 0, 3), wasm_i32x4_shuffle(v, v, 2, 0, 1, 3)), MUL(wasm_i32x4_shuffle(u, u, 2, 0, 1, 3), wasm_i32x4_shuffle(v, v, 1, 2, 0, 3))); }
static inline float dot(f4 a, f4 b) { f4 t = MUL(a, b); return wasm_f32x4_extract_lane(t, 0) + wasm_f32x4_extract_lane(t, 1) + wasm_f32x4_extract_lane(t, 2); }
static inline f4 at4(const P3& p) { return wasm_v128_load(&p); }
static inline float unit(f4& v) { float l = sqf(dot(v, v)); if (l > 0) v = wasm_f32x4_div(v, SPL(l)); return l; }
// a triangle's plane (l: twice its area)
static inline Quad ofTri(f4 p0, f4 p1, f4 p2, float k, float& l) { f4 n = cross(SUB(p1, p0), SUB(p2, p0)); l = unit(n); return plane(wasm_f32x4_replace_lane(n, 3, -dot(n, p0)), sqf(l) * k); }
static inline Quad ofEdge(f4 p0, f4 p1, f4 p2, float k) { f4 u = SUB(p1, p0); float l2 = dot(u, u), l = sqf(l2); f4 v = SUB(p2, p0), n = SUB(MUL(v, SPL(l2)), MUL(u, SPL(dot(v, u)))); unit(n); return plane(wasm_f32x4_replace_lane(n, 3, -dot(n, p0)), l * k); }

enum { MANIFOLD, BORDER, SEAM, COMPLEX, LOCKED };
static const u8 CAN[5][5] = { {1, 1, 1, 1, 1}, {0, 1, 0, 0, 1}, {0, 0, 1, 0, 1}, {0, 0, 0, 1, 1}, {0, 0, 0, 0, 0} };
static const u8 OPP[5][5] = { {1, 1, 1, 1, 1}, {1, 0, 1, 0, 0}, {1, 1, 1, 0, 1}, {1, 0, 0, 0, 0}, {1, 0, 1, 0, 0} };
struct Edge { u32 next, prev; };
struct Cand { u32 v0, v1; union { float e; u32 u; }; };

struct Mesh {
  int nv, nt, na, ng; const u32* ix; // (na: attributes, ng: their groups of four)
  P3* P; float* at; // (at: ng x 4 a vertex)
  u32 *remap, *wedge, *loop, *back, *off; Edge* adj; u8* kind;
  Quad *vq, *aq; f4* ag; // (ag: ng x 4 a vertex: a group's gx, gy, gz, gw)
  u32 *T, *W, *nextC, *head; u8 *state, *dead; Cand* cand; u64* bits; float cut; int picked; bool odd; // (odd: an open edge that doesn't close: not for this)
  // the triangles of a corner's edges: corner c = triangle x 4 + 0..2
  static inline u32 nx(u32 c) { return (c & 3) == 2 ? c - 2 : c + 1; } static inline u32 pv(u32 c) { return (c & 3) ? c - 1 : c + 2; }

  bool edgeTo(u32 a, u32 b) const { for (u32 i = off[a]; i < off[a + 1]; i++) if (adj[i].next == b) return true; return false; }
  bool edgeToAny(u32 a, u32 b) const { u32 v = a, r = remap[b]; do { for (u32 i = off[v]; i < off[v + 1]; i++) if (remap[adj[i].next] == r) return true; v = wedge[v]; } while (v != a); return false; }
  void adjacency() {
    off = azero<u32>(nv + 2); u32* o = off + 1; for (int i = 0; i < nt * 3; i++) o[ix[i]]++; u32 s = 0; for (int i = 0; i < nv; i++) { u32 k = o[i]; o[i] = s; s += k; }
    adj = anew<Edge>(nt * 3); for (int i = 0; i < nt * 3; i += 3) { u32 a = ix[i], b = ix[i + 1], c = ix[i + 2]; adj[o[a]++] = { b, c }; adj[o[b]++] = { c, a }; adj[o[c]++] = { a, b }; }
  }
  void weld(const float* p) {
    u32 m = 16; while (m < (u32)nv * 2) m *= 2; u32* t = anew<u32>(m); memset(t, 0xff, m * 4); remap = anew<u32>(nv); wedge = anew<u32>(nv); const u32* b = (const u32*)p;
    for (int i = 0; i < nv; i++) { u32 x = b[i * 3], y = b[i * 3 + 1], z = b[i * 3 + 2]; x = x == 0x80000000 ? 0 : x; y = y == 0x80000000 ? 0 : y; z = z == 0x80000000 ? 0 : z; u32 h = x * 0x9E3779B1u ^ y * 0x85EBCA77u ^ z * 0xC2B2AE3Du; h ^= h >> 15; h &= m - 1; const float* q = p + i * 3;
      while (t[h] != NONE) { const float* r = p + t[h] * 3; if (r[0] == q[0] && r[1] == q[1] && r[2] == q[2]) break; h = (h + 1) & (m - 1); } if (t[h] == NONE) t[h] = i; remap[i] = t[h]; }
    for (int i = 0; i < nv; i++) wedge[i] = i; for (int i = 0; i < nv; i++) if (remap[i] != (u32)i) { u32 r = remap[i]; wedge[i] = wedge[r]; wedge[r] = i; }
  }
  void classify(bool permissive) {
    loop = anew<u32>(nv); back = anew<u32>(nv); kind = anew<u8>(nv); memset(loop, 0xff, nv * 4); memset(back, 0xff, nv * 4); u32 *in = back, *out = loop;
    for (u32 v = 0; v < (u32)nv; v++) for (u32 j = off[v]; j < off[v + 1]; j++) { u32 t = adj[j].next; if (t == v) in[v] = out[v] = v; else if (!edgeTo(t, v)) { in[t] = in[t] == NONE ? v : t; out[v] = out[v] == NONE ? t : v; } }
    for (u32 i = 0; i < (u32)nv; i++) {
      if (remap[i] != i) { kind[i] = kind[remap[i]]; continue; } u32 w = wedge[i], a = in[i], b = out[i];
      if (w == i) kind[i] = a == NONE && b == NONE ? MANIFOLD : a != NONE && b != NONE && remap[a] == remap[b] && a != i ? SEAM : a != i && b != i ? BORDER : LOCKED;
      else if (wedge[w] == i) { u32 c = in[w], d = out[w]; kind[i] = a != NONE && a != i && b != NONE && b != i && c != NONE && c != w && d != NONE && d != w && remap[a] == remap[d] && remap[b] == remap[c] && remap[a] != remap[b] ? SEAM : LOCKED; }
      else kind[i] = LOCKED;
    }
    if (permissive) for (u32 i = 0; i < (u32)nv; i++) if (kind[i] == SEAM || kind[i] == LOCKED) {
      if (remap[i] != i) { kind[i] = kind[remap[i]]; continue; }
      bool keep = false; u32 v = i; do { for (u32 j = off[v]; j < off[v + 1] && !keep; j++) keep = !edgeToAny(adj[j].next, v); v = wedge[v]; } while (v != i && !keep); if (!keep) kind[i] = COMPLEX; }
  }
  float place(const float* p) { // (into a unit box; its size)
    float a[3] = { FMAX, FMAX, FMAX }, b[3] = { -FMAX, -FMAX, -FMAX }; for (int i = 0; i < nv; i++, p += 3) for (int k = 0; k < 3; k++) { float v = p[k]; a[k] = a[k] > v ? v : a[k]; b[k] = b[k] < v ? v : b[k]; } p -= nv * 3;
    float e = 0; for (int k = 0; k < 3; k++) e = b[k] - a[k] < e ? e : b[k] - a[k]; float s = e == 0 ? 0.f : 1.f / e; P = anew<P3>(nv); for (int i = 0; i < nv; i++, p += 3) P[i] = { (p[0] - a[0]) * s, (p[1] - a[1]) * s, (p[2] - a[2]) * s, 0 }; return e;
  }
  bool attributes(const float* a1, int n1, const float* a2, int n2, const float* w) { // (weighed; false: something isn't a number)
    const int G = ng * 4; at = azero<float>(nv * G + 4); if (!a1) n1 = 0; f4 z = SPL(0), zero = z; const int s = na - n2;
    for (int i = 0; i < nv; i++) { float* o = at + i * G; for (int k = 0; k < n1; k++) o[k] = a1[k] * w[k]; if (a2) for (int k = 0; k < n2; k++) o[s + k] = a2[k] * w[s + k]; a1 += n1; if (a2) a2 += n2; for (int k = 0; k < G; k += 4) z = ADD(z, MUL(wasm_v128_load(o + k), zero)); z = ADD(z, MUL(at4(P[i]), zero)); }
    return wasm_i32x4_all_true(wasm_f32x4_eq(z, zero));
  }
  void quadrics() {
    vq = azero<Quad>(nv); aq = azero<Quad>(nv); ag = azero<f4>(nv * ng * 4); const int G = ng * 4; f4 g[16], t[16]; memset(g, 0, sizeof g);
    for (int i = 0; i < nt * 3; i += 3) { u32 v[3] = { ix[i], ix[i + 1], ix[i + 2] }; const P3& o = P[v[0]]; f4 p0 = at4(o), p1 = at4(P[v[1]]), p2 = at4(P[v[2]]); float l; { Quad Q = ofTri(p0, p1, p2, 1.f, l); for (int e = 0; e < 3; e++) qadd(vq[remap[v[e]]], Q); }
      if (!na) continue; f4 a = SUB(p1, p0), b = SUB(p2, p0); float w = l * 0.5f, d00 = dot(a, a), d01 = dot(a, b), d11 = dot(b, b), den = d00 * d11 - d01 * d01; f4 D = SPL(den == 0 ? 0.f : 1.f / den), c = SPL(d01), g1 = MUL(SUB(MUL(SPL(d11), a), MUL(c, b)), D), g2 = MUL(SUB(MUL(SPL(d00), b), MUL(c, a)), D), W = SPL(w);
      Quad Q; Q.a = Q.m = Q.b = SPL(0); const float *q0 = at + v[0] * G, *q1 = at + v[1] * G, *q2 = at + v[2] * G;
      for (int k = 0; k < na; k++) { float a0 = q0[k]; f4 u = ADD(MUL(g1, SPL(q1[k] - a0)), MUL(g2, SPL(q2[k] - a0))), h = MUL(p0, u); u = wasm_f32x4_replace_lane(u, 3, a0 - wasm_f32x4_extract_lane(h, 0) - wasm_f32x4_extract_lane(h, 1) - wasm_f32x4_extract_lane(h, 2));
        Q.a = ADD(Q.a, MUL(W, MUL(u, u))); Q.m = ADD(Q.m, MUL(W, MUL(u, wasm_i32x4_shuffle(u, u, 1, 2, 0, 3)))); Q.b = ADD(Q.b, MUL(W, MUL(u, wasm_i32x4_shuffle(u, u, 3, 3, 3, 3)))); g[k] = MUL(W, u); }
      Q.m = wasm_f32x4_replace_lane(Q.m, 3, w);
      for (int k = 0; k < G; k += 4) { f4 a = wasm_i32x4_shuffle(g[k], g[k + 1], 0, 4, 1, 5), b = wasm_i32x4_shuffle(g[k + 2], g[k + 3], 0, 4, 1, 5), c = wasm_i32x4_shuffle(g[k], g[k + 1], 2, 6, 3, 7), d = wasm_i32x4_shuffle(g[k + 2], g[k + 3], 2, 6, 3, 7);
        t[k] = wasm_i64x2_shuffle(a, b, 0, 2); t[k + 1] = wasm_i64x2_shuffle(a, b, 1, 3); t[k + 2] = wasm_i64x2_shuffle(c, d, 0, 2); t[k + 3] = wasm_i64x2_shuffle(c, d, 1, 3); }
      for (int e = 0; e < 3; e++) { qadd(aq[v[e]], Q); f4* o = ag + v[e] * G; for (int k = 0; k < G; k++) o[k] = ADD(o[k], t[k]); } }
    for (int i = 0; i < nv; i++) if (remap[i] == (u32)i) { f4 p = at4(P[i]); float w = weight(vq[i]) * 1e-7f; Quad Q; Q.a = wasm_f32x4_make(w, w, w, dot(p, p) * w); Q.m = wasm_f32x4_make(0, 0, 0, w); Q.b = MUL(wasm_f32x4_neg(p), SPL(w)); qadd(vq[i], Q); }
    for (int i = 0; i < nt * 3; i += 3) { if ((kind[ix[i]] == MANIFOLD) + (kind[ix[i + 1]] == MANIFOLD) + (kind[ix[i + 2]] == MANIFOLD) == 3) continue;
      for (int e = 0; e < 3; e++) { static const int N[4] = { 1, 2, 0, 1 }; u32 a = ix[i + e], b = ix[i + N[e]]; int ka = kind[a], kb = kind[b]; bool ba = ka == BORDER || ka == SEAM, bb = kb == BORDER || kb == SEAM;
        if ((!ba && !bb) || (ba && loop[a] != b) || (bb && back[b] != a)) continue; f4 p0 = at4(P[a]), p1 = at4(P[b]), p2 = at4(P[ix[i + N[e + 1]]]); float k = ka == BORDER || kb == BORDER ? 10.f : 0.5f, l;
        Quad Q = ofEdge(p0, p1, p2, k), R = ofTri(p0, p1, p2, k, l); R.m = wasm_f32x4_replace_lane(R.m, 3, 0); qadd(Q, R); qadd(vq[remap[a]], Q); qadd(vq[remap[b]], Q); } }
    for (int i = 0; i < nv; i++) inv(vq[i]);
  }
  // what vertex a's attributes cost at b
  inline float aerr(u32 a, u32 b) const {
    const Quad& Q = aq[a]; const P3& p = P[b]; float r = qeval(Q, p); const f4 *g = ag + a * ng * 4, x = SPL(p.x), y = SPL(p.y), z = SPL(p.z), w = SPL(weight(Q)); const float* q = at + b * ng * 4;
    for (int k = 0, left = na; left > 0; k += 4, left -= 4) { f4 s = ADD(ADD(ADD(MUL(x, g[k]), MUL(y, g[k + 1])), MUL(z, g[k + 2])), g[k + 3]), v = wasm_v128_load(q + k), t = MUL(v, SUB(MUL(v, w), ADD(s, s)));
      r += wasm_f32x4_extract_lane(t, 0); if (left > 1) r += wasm_f32x4_extract_lane(t, 1); if (left > 2) r += wasm_f32x4_extract_lane(t, 2); if (left > 3) r += wasm_f32x4_extract_lane(t, 3); }
    return abf(r);
  }
  u32 target(u32 v, u32 t) const { u32 r = remap[t]; return loop[v] != NONE && remap[loop[v]] == r ? loop[v] : back[v] != NONE && remap[back[v]] == r ? back[v] : t; }
  inline u32 pair(u32 a, u32 b, u32 s) const { u32 t = loop[a] == b ? back[s] : loop[s]; return t != NONE ? t : wedge[b]; }

  // corner c's edge: can it go, which way and at what cost (state 0: it can't, 1: it costs too much, 2: a candidate)
  void rank(u32 c) {
    u32 a = T[c], b = T[nx(c)]; int was = state[c], now = 0; Cand q;
    if (remap[a] != remap[b]) { int ka = kind[a], kb = kind[b]; bool f = CAN[ka][kb], r = CAN[kb][ka];
      if ((f || r) && !(OPP[ka][kb] && remap[b] > remap[a]) && !((ka == BORDER || ka == SEAM) && kb != MANIFOLD && loop[a] != b) && !((kb == BORDER || kb == SEAM) && ka != MANIFOLD && back[b] != a)) {
        now = 1; bool both = f && r; if (!f) { u32 t = a; a = b; b = t; } float x = qerr(vq[remap[a]], P[b]), y = both ? qerr(vq[remap[b]], P[a]) : FMAX;
        if (x < cut || y < cut) {
          if (na) { x += aerr(a, b); if (both) y += aerr(b, a);
            if (kind[a] == SEAM) { u32 s0 = wedge[a], s1 = pair(a, b, s0); if (remap[s1] != remap[b]) odd = true; x += aerr(s0, s1); if (both) y += aerr(s1, s0); }
            else { if (kind[a] == COMPLEX) for (u32 v = wedge[a]; v != a; v = wedge[v]) x += aerr(v, target(v, b)); if (both && kind[b] == COMPLEX) for (u32 v = wedge[b]; v != b; v = wedge[v]) y += aerr(v, target(v, a)); } }
          bool rev = both && y < x; q.v0 = rev ? b : a; q.v1 = rev ? a : b; q.e = y < x ? y : x; if (q.e < cut) { now = 2; cand[c] = q; } } } }
    if ((was > 0) != (now > 0)) picked += now ? 1 : -1; if ((was == 2) != (now == 2)) bits[c >> 6] ^= 1ull << (c & 63); state[c] = now;
  }
  void unpick(u32 c) { if (state[c]) picked--; if (state[c] == 2) bits[c >> 6] ^= 1ull << (c & 63); state[c] = 0; }
  void kill(u32 t) { dead[t] = 1; for (u32 e = 0; e < 3; e++) unpick(t * 4 + e); }

  static inline bool flips(const P3& a, const P3& b, const P3& c, const P3& d) {
    float ex = b.x - a.x, ey = b.y - a.y, ez = b.z - a.z, cx = c.x - a.x, cy = c.y - a.y, cz = c.z - a.z, dx = d.x - a.x, dy = d.y - a.y, dz = d.z - a.z;
    float nx = ey * cz - ez * cy, ny = ez * cx - ex * cz, nz = ex * cy - ey * cx, mx = ey * dz - ez * dy, my = ez * dx - ex * dz, mz = ex * dy - ey * dx;
    float dp = nx * mx + ny * my + nz * mz, n2 = nx * nx + ny * ny + nz * nz, m2 = mx * mx + my * my + mz * mz; return dp <= 0.25f * sqf(n2 * m2);
  }
  bool blocked(const u32* cr, u32 r0, u32 r1) const {
    const P3 &p = P[r0], &q = P[r1]; for (u32 c = head[r0]; c != NONE; c = nextC[c]) { if (dead[c >> 2]) continue; u32 a = cr[W[nx(c)]], b = cr[W[pv(c)]]; if (a == r1 || b == r1 || a == b) continue; if (flips(P[a], P[b], p, q)) return true; } return false;
  }
};

// ix: ni corners; p: 3 a vertex; the attributes in two blocks (a1: n1 a vertex, a2: n2; either may be 0: all zeros) with their
// weights (each over 0); out: room for ni. How many corners are left, or -1: not for this (the caller asks meshoptimizer)
static int simplify(const u32* ix, int ni, const float* p, int nv, const float* a1, int n1, const float* a2, int n2, const float* w, float err, bool permissive, u32* out) {
  Mesh M; M.ix = ix; M.nv = nv; M.nt = ni / 3; M.na = n1 + n2; M.ng = (M.na + 3) >> 2; if (M.na > 16 || !ni) return -1; 
  M.adjacency(); M.weld(p); M.classify(permissive); float size = M.place(p); if (!(size > 0)) return -1;
  if (!M.attributes(a1, n1, a2, n2, w)) return -1;
  M.quadrics();
  const float limit = (err * err) / (size * size); const int nt = M.nt; // (the first cost past the limit's bin of the sort: 12 bits of a float)
  { u32 u; memcpy(&u, &limit, 4); u32 b = (u << 1) >> 20; u = b + 1 < 2560 ? (b + 1) << 19 : 0x7f7fffff; memcpy(&M.cut, &u, 4); }
  int duals = 0; for (int i = 0; i < nv; i++) if (M.kind[i] == MANIFOLD || M.kind[i] == SEAM) duals += M.off[i + 1] - M.off[i]; const int room = ni - duals / 2 + 3;
  u32 *T = M.T = anew<u32>(nt * 4), *W = M.W = anew<u32>(nt * 4), *nx = M.nextC = anew<u32>(nt * 4); M.head = anew<u32>(nv); memset(M.head, 0xff, nv * 4); M.dead = azero<u8>(nt); M.state = azero<u8>(nt * 4); M.cand = anew<Cand>(nt * 4); const int nb = (nt * 4 + 63) >> 6; M.bits = azero<u64>(nb); M.picked = 0; M.odd = false;
  for (int t = 0; t < nt; t++) for (int e = 0; e < 3; e++) { u32 c = t * 4 + e, v = ix[t * 3 + e], r = M.remap[v]; T[c] = v; W[c] = r; nx[c] = M.head[r]; M.head[r] = c; }
  for (int t = 0; t < nt; t++) for (int e = 0; e < 3; e++) M.rank(t * 4 + e);
  u32 *cr = anew<u32>(nv), *stamp = azero<u32>(nt * 4), *order = anew<u32>(ni + 1), *list = anew<u32>(ni + 1), *lv = anew<u32>(nv), *bv = anew<u32>(nv); u8* lock = azero<u8>(nv); int nl = 0, nbk = 0; Vec<u32> done; // (done: r0, r1 a collapse)
  u16* key = anew<u16>(ni + 1); static u32 hist[2560];
  for (int i = 0; i < nv; i++) { cr[i] = i; if (M.loop[i] != NONE) lv[nl++] = i; if (M.back[i] != NONE) bv[nbk++] = i; }
  int live = nt; bool first = true; float worst = 0;
  for (u32 round = 1; live > 0; round++) {
    if (M.picked + 3 > room || M.odd) return -1; // (more edges than meshoptimizer keeps room for: it drops the last)
    int n = 0; for (int b = 0; b < nb; b++) for (u64 x = M.bits[b]; x; x &= x - 1) list[n++] = b * 64 + __builtin_ctzll(x); if (!n) break;
    for (int i = 0; i < n; i++) { u32 k = (M.cand[list[i]].u << 1) >> 20; key[i] = k < 2560 ? k : 2559; }
    if (n < 64) for (int i = 0; i < n; i++) { int j = i; while (j > 0 && key[order[j - 1]] > key[i]) { order[j] = order[j - 1]; j--; } order[j] = i; }
    else { memset(hist, 0, sizeof hist); for (int i = 0; i < n; i++) hist[key[i]]++; u32 s = 0; for (int i = 0; i < 2560; i++) { u32 k = hist[i]; hist[i] = s; s += k; } for (int i = 0; i < n; i++) order[hist[key[i]]++] = i; }
    const int goal = live; int tris = 0, eg = goal / 2; done.n = 0;
    for (int i = 0; i < n; i++) {
      const Cand& c = M.cand[list[order[i]]]; if (c.e > limit || tris >= goal) break;
      if (tris > goal / 6 && c.e > worst && eg < n && c.e > 1.5f * M.cand[list[order[eg]]].e) break;
      u32 r0 = M.remap[c.v0], r1 = M.remap[c.v1]; if (lock[r0] | lock[r1]) continue; if (M.blocked(cr, r0, r1)) { eg++; continue; }
      int k = M.kind[c.v0]; if (k == COMPLEX) { u32 v = c.v0; do { cr[v] = M.target(v, c.v1); v = M.wedge[v]; } while (v != c.v0); } else if (k == SEAM) { u32 s0 = M.wedge[c.v0], s1 = M.pair(c.v0, c.v1, s0); if (M.remap[s1] != r1) return -1; cr[c.v0] = c.v1; cr[s0] = s1; } else cr[c.v0] = c.v1;
      lock[r0] = lock[r1] = 1; tris += k == BORDER ? 1 : 2; if (worst < c.e) worst = c.e; done.push(r0); done.push(r1);
    }
    if (!done.n) break;
    // the collapses made: costs handed on (a vertex's copies in their order), the open edges, the triangles
    for (int i = 0; i < done.n; i += 2) { u32 r0 = done[i]; Quad& V = M.vq[done[i + 1]]; qadd(V, M.vq[r0]); inv(V); if (!M.na) continue; u32 cp[64]; int m = 0; for (u32 v = M.wedge[r0]; v != r0 && m < 64; v = M.wedge[v]) cp[m++] = v; if (m == 64) return -1; cp[m++] = r0;
      while (m--) { u32 v = cp[m], t = cr[v]; qadd(M.aq[t], M.aq[v]); f4 *o = M.ag + t * M.ng * 4, *s = M.ag + v * M.ng * 4; for (int k = 0; k < M.ng * 4; k++) o[k] = ADD(o[k], s[k]); } }
    for (int q = 0; q < 2; q++) { u32 *L = q ? M.back : M.loop, *I = q ? bv : lv; int m = q ? nbk : nl; for (int j = 0; j < m; j++) { u32 i = I[j], l = L[i]; if (l == NONE) continue; u32 r = cr[l]; L[i] = i == r ? (L[l] != NONE ? cr[L[l]] : NONE) : r; } }
    if (first) { for (int t = 0; t < nt; t++) { u32* w = W + t * 4; if (w[0] == w[1] || w[0] == w[2] || w[1] == w[2]) { M.kill(t); live--; } } first = false; }
    for (int i = 0; i < done.n; i += 2) { u32 r0 = done[i], r1 = done[i + 1]; u32 last = NONE; // (r0's corners moved to r1, the dead ones left out)
      for (u32 c = M.head[r0]; c != NONE; c = nx[c]) { u32 t = c >> 2; if (M.dead[t]) continue; T[c] = cr[T[c]]; W[c] = r1; if (W[Mesh::nx(c)] == r1 || W[Mesh::pv(c)] == r1) { M.kill(t); live--; continue; } if (last == NONE) M.head[r0] = c; else nx[last] = c; last = c; }
      if (last != NONE) { nx[last] = M.head[r1]; M.head[r1] = M.head[r0]; } M.head[r0] = NONE; }
    for (int i = 0; i < done.n; i += 2) { u32 r1 = done[i + 1], last = NONE; for (u32 c = M.head[r1]; c != NONE; c = nx[c]) { if (M.dead[c >> 2]) continue; if (last == NONE) M.head[r1] = c; else nx[last] = c; last = c; u32 b = Mesh::pv(c); if (stamp[c] != round) { stamp[c] = round; M.rank(c); } if (stamp[b] != round) { stamp[b] = round; M.rank(b); } }
      if (last == NONE) M.head[r1] = NONE; else nx[last] = NONE; }
    for (int i = 0; i < done.n; i += 2) { u32 r0 = done[i], v = r0; do { cr[v] = v; v = M.wedge[v]; } while (v != r0); lock[r0] = lock[done[i + 1]] = 0; }
  }
  int o = 0; for (int t = 0; t < nt; t++) if (!M.dead[t]) { out[o++] = T[t * 4]; out[o++] = T[t * 4 + 1]; out[o++] = T[t * 4 + 2]; } return o;
}

// numbers' bits into four 32-bit sums (h), by which the caller keeps an answer
EX(hash) void hash(const u8* p, u32 bytes, u32* h) {
  f4 x = wasm_v128_load(h); const f4 k = wasm_i32x4_make((int)0x9E3779B1u, (int)0x85EBCA77u, (int)0xC2B2AE3Du, 0x27D4EB2F); u32 i = 0;
  auto mix = [&](f4 v) { x = wasm_i32x4_mul(wasm_v128_xor(x, v), k); x = wasm_v128_xor(x, wasm_u32x4_shr(x, 15)); x = wasm_i32x4_shuffle(x, x, 1, 2, 3, 0); };
  for (; i + 16 <= bytes; i += 16) mix(wasm_v128_load(p + i)); if (i < bytes) { u8 t[16] = {}; memcpy(t, p + i, bytes - i); mix(wasm_v128_load(t)); } mix(wasm_i32x4_splat((int)bytes)); wasm_v128_store(h, x);
}
// a part's corners out of a shared list (w: 2 or 4 bytes each), numbered from its first vertex vs (from 0 where they already are)
EX(local) void local(const void* I, int w, u32 s, u32 n, u32 vs, u32* o) { u32 l = NONE; for (u32 i = 0; i < n; i++) { u32 v = w == 2 ? ((const u16*)I)[s + i] : ((const u32*)I)[s + i]; o[i] = v; l = v < l ? v : l; } if (l >= vs) for (u32 i = 0; i < n; i++) o[i] -= vs; }
EX(run) int run(const u32* ix, int ni, const float* p, int nv, const float* a1, int n1, const float* a2, int n2, const float* w, float err, int permissive, u32* out) { return simplify(ix, ni, p, nv, a1, n1, a2, n2, w, err, permissive, out); }
// the arena as it is, and back to it (what several parts share, then each part's own)
static Slab* keptS = 0; static u32 keptAt = 0, keptEnd = 0;
EX(keep) void keep() { keptS = aCur; keptAt = aAt; keptEnd = aEnd; } EX(back) void back() { aCur = keptS; aAt = keptAt; aEnd = keptEnd; }
