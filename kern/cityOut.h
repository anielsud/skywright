// What a job hands back: one flat list of numbers the page reads as plain data (src/numPack.js: tagged numbers, points, objects by
// the number of their key list), with one tag more (TA: a typed array in the module's memory, read by cityStream.h).
#pragma once
#include "cityMesh.h"
#include "citySetback.h"
enum { NUM, STR, TRUE_, FALSE_, NULL_, UNDEF, ARR, NUMS, PAIRS, OBJ, OBJN, CID, TA };
enum { t_i8, t_u8, t_i16, t_u16, t_i32, t_u32, t_f32, t_f64 };
static int* taAt; static int taN, taC; // (where in the answer its arrays are told of: jobs.cpp puts where they went there)
struct Out : Vec<double> {
  Out(Arena& a) : Vec<double>(a) {}
  void num(double v) { double* q = more(2); q[0] = NUM; q[1] = v; }
  void tag(int t) { push(t); }
  void yes(bool b) { push(b ? TRUE_ : FALSE_); }
  void head(int t, double n) { double* q = more(2); q[0] = t; q[1] = n; }
  void str(int i) { head(STR, i); }
  void nums(const double* v, u32 c) { head(NUMS, c); put(v, c); }
  void objn(int k, const double* v, u32 c) { head(OBJN, k); put(v, c); }
  void ring(Ring R) { if (!R.n) { head(NUMS, 0); return; } head(PAIRS, R.n); put((const double*)R.p, R.n * 2); }
  void ta(int t, const void* p, u32 c) { double* q = more(4); if (taN == taC) { const int c = taC ? taC * 2 : 256; int* t = (int*)sys(c * 4); if (taN) cp_(t, taAt, taN * 4); hfree(taAt); taAt = t; taC = c; } taAt[taN++] = (int)(q - this->p); q[0] = TA; q[1] = t; q[2] = (uptr)p; q[3] = c; }
  void ta(const i8* p, u32 c) { ta(t_i8, p, c); } void ta(const u8* p, u32 c) { ta(t_u8, p, c); } void ta(const i16* p, u32 c) { ta(t_i16, p, c); } void ta(const u16* p, u32 c) { ta(t_u16, p, c); }
  void ta(const int* p, u32 c) { ta(t_i32, p, c); } void ta(const u32* p, u32 c) { ta(t_u32, p, c); } void ta(const float* p, u32 c) { ta(t_f32, p, c); } void ta(const double* p, u32 c) { ta(t_f64, p, c); }
};
// the key lists (in the order tools/test/ref/cityKern.js KEYS has them)
enum { k_none, k_op, k_box, k_part, k_partFit, k_look, k_q, K_OPS, k_occ = K_OPS, k_occT, k_furn, k_kind, k_bufs, k_lcell, k_pad, k_pk, k_tall, k_mesh, k_tcell, k_tcellF, k_parts, k_fparts, k_far, k_farG, k_F, k_rel, k_fe, k_job, k_M, k_rd, k_stats }; // (in the boxes' own list the ids from K_OPS on are the sets of OP_KEYS its boxes had: a job's masks)

// ---- boxes over a mesh, a vertex a load (a vertex's eight bytes: its x, y, z and two of the next's, left out at the end)
struct B6 { int a[6]; };
static const B6 NOBOX = {{40000, 40000, 40000, -40000, -40000, -40000}};
struct BoxV { v128_t l = wasm_i16x8_splat(32767), h = wasm_i16x8_splat(-32768); bool any = false;
  inline void add(const i16* p) { v128_t v = wasm_v128_load64_zero(p); l = wasm_i16x8_min(l, v); h = wasm_i16x8_max(h, v); any = true; }
  B6 get() const { if (!any) return NOBOX; return {{wasm_i16x8_extract_lane(l, 0), wasm_i16x8_extract_lane(l, 1), wasm_i16x8_extract_lane(l, 2), wasm_i16x8_extract_lane(h, 0), wasm_i16x8_extract_lane(h, 1), wasm_i16x8_extract_lane(h, 2)}}; } };
template <class X> static B6 boxI6(const i16* P, const X* I, u32 n) { BoxV b; for (u32 i = 0; i < n; i++) b.add(P + (u32)I[i] * 3); return b.get(); }
static B6 boxV6(const i16* P, u32 a, u32 n) { BoxV b; for (u32 i = a; i < a + n; i++) b.add(P + i * 3); return b.get(); }
SI B6 join(const B6& a, const B6& b) { B6 o; for (int k = 0; k < 3; k++) { o.a[k] = a.a[k] < b.a[k] ? a.a[k] : b.a[k]; o.a[k + 3] = a.a[k + 3] > b.a[k + 3] ? a.a[k + 3] : b.a[k + 3]; } return o; }
static void boxOut(const B6& b, double* o) { bool e = b.a[0] > b.a[3]; for (int k = 0; k < 6; k++) o[k] = e ? (k < 3 ? INF : -INF) : b.a[k]; }
// (tallAssemble.js boxToWorld over cityMatrix(cx, cz, 1 / PQ))
static void toW(const double* b, double cx, double cz, double* o) { const double s = 1 / PQ; o[0] = b[0] * s + cx; o[1] = b[1] * s + 0; o[2] = b[2] * s + cz; o[3] = b[3] * s + cx; o[4] = b[4] * s + 0; o[5] = b[5] * s + cz; }
// occlusion.js binsOf, the list's box known; the boxes flat, 6 each: how many
template <class X> static u32 binsK(const i16* P, const X* I, u32 n, int k, const B6& B, double* o) {
  if (!n) return 0; const double x0 = B.a[0], z0 = B.a[2], sx = k / hi(1e-9, B.a[3] - x0), sz = k / hi(1e-9, B.a[5] - z0); static BoxV C[64]; for (int i = 0; i < k * k; i++) C[i] = BoxV();
  for (u32 q = 0; q + 2 < n; q += 3) { const i16* p = P + (u32)I[q] * 3; int i = ti((p[0] - x0) * sx), j = ti((p[2] - z0) * sz); if (i > k - 1) i = k - 1; if (j > k - 1) j = k - 1; BoxV& b = C[i * k + j]; b.add(p); b.add(P + (u32)I[q + 1] * 3); b.add(P + (u32)I[q + 2] * 3); }
  u32 m = 0; for (int i = 0; i < k * k; i++) if (C[i].any) { B6 b = C[i].get(); for (int a = 0; a < 6; a++) o[m * 6 + a] = b.a[a]; m++; } return m;
}
SI bool cutCell(int c) { return c == C_FRAME || c == C_RAIL_WOOD || c == C_RAIL_IRON; }
static bool cutCells(const u8* atl, u32 n) { for (u32 i = 0; i < n; i++) if (cutCell(atl[i * 4])) return true; return false; }

// ---- a mesh's vertices as the render core has them (src/gfx/layers/buildings.js LAYOUTS city), a buffer each: position i16 x 4,
// tangent quaternion i8 x 4, uv half x 2, colour with the wall cut's shade u8 x 4, atlas u8 x 4, damage u8 x 4 (0; the stack rank)
static void bufsOut(Arena& A, Out& O, const i16* pos, const i8* nor, const u16* uv, const u8* col, const u8* sh, const u8* atl, const u8* rank, u32 n) {
  i16* p = mk<i16>(A, n * 4 + 4); i8* q = mk<i8>(A, n * 4 + 4); u8 *c = mk<u8>(A, n * 4 + 4), *d = mk0<u8>(A, n * 4 + 4);
  for (u32 i = 0; i < n; i++) { i16* o = p + i * 4; const i16* s = pos + i * 3; o[0] = s[0]; o[1] = s[1]; o[2] = s[2]; o[3] = 1; u8* w = c + i * 4; const u8* k = col + i * 3; w[0] = k[0]; w[1] = k[1]; w[2] = k[2]; w[3] = sh ? sh[i] : 255; }
  if (rank) for (u32 i = 0; i < n; i++) d[i * 4 + 1] = rank[i];
  quats_8(nor, n, q); O.head(OBJ, k_bufs); O.ta(p, n * 4); O.ta(q, n * 4); O.ta(uv, n * 2); O.ta(c, n * 4); O.ta(atl, n * 4); O.ta(d, n * 4);
}
// ---- a list's triangles by the program that draws them: the plain ones (every corner's code under NCELL: the wall cut's pieces, roofs)
// first, then the composed (its ground-floor pieces), each kind in its own order
static const int PLAIN = NCELL;
SI bool plainT(const u8* atl, const u32* t) { return (atl[t[0] * 4] < PLAIN) & (atl[t[1] * 4] < PLAIN) & (atl[t[2] * 4] < PLAIN); }
static u32 plainN(const u8* atl, const u32* I, u32 n) { u32 k = 0; for (u32 q = 0; q + 2 < n; q += 3) k += plainT(atl, I + q); return k * 3; }
template <class X> static void splitTo(const u8* atl, const u32* I, u32 n, const int* map, X* P, X* C) { for (u32 q = 0; q + 2 < n; q += 3) { X*& o = plainT(atl, I + q) ? P : C; for (int k = 0; k < 3; k++) *o++ = map ? map[I[q + k]] : I[q + k]; } }
template <class X> static X* idxAs(Arena& A, const u32* I, u32 n) { X* q = mk<X>(A, n + 4); for (u32 i = 0; i < n; i++) q[i] = I[i]; return q; }

// ---- far packs (cityBuild.js farRec): what a tall building's far copies are made from
static const int FNP = 24;
struct Pack { float* prm; int* rings; i16* pts; u8* str; int* edges; u32 n; };
