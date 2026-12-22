// Four numbers at a time, wherever the game runs (game/ARCHITECTURE.md): the kernels are written with WebAssembly's vector
// instructions (<wasm_simd128.h>); anywhere else (arm64 phones, the Mac in tests) this gives the same names, each with
// WebAssembly's meaning to the bit: pmin / pmax pick as (b < a ? b : a) / (a < b ? b : a), so which of 0 and -0 or a NaN
// comes out is the same; conversions out of range saturate.
#pragma once
#ifdef __wasm__
#include <wasm_simd128.h>
#else
typedef int v128_t __attribute__((vector_size(16), aligned(16)));
#define W_T(T, N) typedef T N __attribute__((vector_size(16), aligned(16)));
W_T(float, w_f4) W_T(double, w_d2) W_T(int, w_i4) W_T(unsigned, w_u4) W_T(short, w_i8) W_T(unsigned short, w_u8) W_T(signed char, w_i16) W_T(unsigned char, w_u16) W_T(long long, w_l2)
#undef W_T
#define W_F static inline __attribute__((always_inline, unused))
W_F v128_t wasm_v128_load(const void* p) { v128_t v; __builtin_memcpy(&v, p, 16); return v; }
W_F void wasm_v128_store(void* p, v128_t v) { __builtin_memcpy(p, &v, 16); }
W_F v128_t wasm_v128_load64_zero(const void* p) { w_l2 v = { 0, 0 }; __builtin_memcpy(&v, p, 8); return (v128_t)v; }
#define wasm_v128_store32_lane(p, v, i) do { const int w_ = ((w_i4)(v))[i]; __builtin_memcpy((p), &w_, 4); } while (0)
#define wasm_v128_store64_lane(p, v, i) do { const long long w_ = ((w_l2)(v))[i]; __builtin_memcpy((p), &w_, 8); } while (0)
W_F v128_t wasm_v128_and(v128_t a, v128_t b) { return a & b; }
W_F v128_t wasm_v128_or(v128_t a, v128_t b) { return a | b; }
W_F v128_t wasm_v128_xor(v128_t a, v128_t b) { return a ^ b; }
W_F v128_t wasm_v128_andnot(v128_t a, v128_t b) { return a & ~b; }
W_F v128_t wasm_v128_bitselect(v128_t a, v128_t b, v128_t m) { return (a & m) | (b & ~m); }
W_F bool wasm_v128_any_true(v128_t a) { const w_l2 v = (w_l2)a; return (v[0] | v[1]) != 0; }
// single and double precision
#define W_ARITH(P, T) \
  W_F v128_t wasm_##P##_add(v128_t a, v128_t b) { return (v128_t)((T)a + (T)b); } W_F v128_t wasm_##P##_sub(v128_t a, v128_t b) { return (v128_t)((T)a - (T)b); } \
  W_F v128_t wasm_##P##_mul(v128_t a, v128_t b) { return (v128_t)((T)a * (T)b); } W_F v128_t wasm_##P##_div(v128_t a, v128_t b) { return (v128_t)((T)a / (T)b); } \
  W_F v128_t wasm_##P##_neg(v128_t a) { return (v128_t)(-(T)a); } \
  W_F v128_t wasm_##P##_eq(v128_t a, v128_t b) { return (v128_t)((T)a == (T)b); } W_F v128_t wasm_##P##_lt(v128_t a, v128_t b) { return (v128_t)((T)a < (T)b); } \
  W_F v128_t wasm_##P##_gt(v128_t a, v128_t b) { return (v128_t)((T)a > (T)b); } W_F v128_t wasm_##P##_le(v128_t a, v128_t b) { return (v128_t)((T)a <= (T)b); } \
  W_F v128_t wasm_##P##_ge(v128_t a, v128_t b) { return (v128_t)((T)a >= (T)b); } \
  W_F v128_t wasm_##P##_pmin(v128_t a, v128_t b) { return wasm_v128_bitselect(b, a, (v128_t)((T)b < (T)a)); } W_F v128_t wasm_##P##_pmax(v128_t a, v128_t b) { return wasm_v128_bitselect(b, a, (v128_t)((T)a < (T)b)); }
W_ARITH(f32x4, w_f4) W_ARITH(f64x2, w_d2)
#undef W_ARITH
W_F v128_t wasm_f32x4_splat(float x) { return (v128_t)(w_f4){ x, x, x, x }; }
W_F v128_t wasm_f32x4_make(float a, float b, float c, float d) { return (v128_t)(w_f4){ a, b, c, d }; }
W_F v128_t wasm_f64x2_splat(double x) { return (v128_t)(w_d2){ x, x }; }
W_F v128_t wasm_f64x2_make(double a, double b) { return (v128_t)(w_d2){ a, b }; }
#define wasm_f32x4_const_splat(x) wasm_f32x4_splat(x)
#define wasm_f64x2_const_splat(x) wasm_f64x2_splat(x)
#define wasm_f32x4_extract_lane(v, i) (((w_f4)(v))[i])
#define wasm_f64x2_extract_lane(v, i) (((w_d2)(v))[i])
#define wasm_f32x4_replace_lane(v, i, x) ({ w_f4 w_ = (w_f4)(v); w_[i] = (x); (v128_t)w_; })
W_F v128_t wasm_f32x4_sqrt(v128_t a) { return (v128_t)__builtin_elementwise_sqrt((w_f4)a); }
W_F v128_t wasm_f64x2_sqrt(v128_t a) { return (v128_t)__builtin_elementwise_sqrt((w_d2)a); }
W_F v128_t wasm_f64x2_abs(v128_t a) { return (v128_t)__builtin_elementwise_abs((w_d2)a); }
W_F v128_t wasm_f64x2_floor(v128_t a) { return (v128_t)__builtin_elementwise_floor((w_d2)a); }
W_F v128_t wasm_f32x4_convert_u32x4(v128_t a) { return (v128_t)__builtin_convertvector((w_u4)a, w_f4); }
W_F v128_t wasm_f64x2_convert_low_i32x4(v128_t a) { const w_i4 v = (w_i4)a; return (v128_t)(w_d2){ (double)v[0], (double)v[1] }; }
W_F v128_t wasm_f64x2_promote_low_f32x4(v128_t a) { const w_f4 v = (w_f4)a; return (v128_t)(w_d2){ (double)v[0], (double)v[1] }; }
W_F v128_t wasm_f32x4_demote_f64x2_zero(v128_t a) { const w_d2 v = (w_d2)a; return (v128_t)(w_f4){ (float)v[0], (float)v[1], 0, 0 }; }
W_F int w_sat(double x) { return x != x ? 0 : x >= 2147483647.0 ? 2147483647 : x <= -2147483648.0 ? -2147483647 - 1 : (int)x; }
W_F v128_t wasm_i32x4_trunc_sat_f64x2_zero(v128_t a) { const w_d2 v = (w_d2)a; return (v128_t)(w_i4){ w_sat(v[0]), w_sat(v[1]), 0, 0 }; }
// whole numbers
W_F v128_t wasm_i32x4_splat(int x) { return (v128_t)(w_i4){ x, x, x, x }; }
W_F v128_t wasm_i32x4_make(int a, int b, int c, int d) { return (v128_t)(w_i4){ a, b, c, d }; }
#define wasm_i32x4_const_splat(x) wasm_i32x4_splat(x)
#define wasm_i32x4_extract_lane(v, i) (((w_i4)(v))[i])
W_F v128_t wasm_i32x4_add(v128_t a, v128_t b) { return (v128_t)((w_u4)a + (w_u4)b); }
W_F v128_t wasm_i32x4_sub(v128_t a, v128_t b) { return (v128_t)((w_u4)a - (w_u4)b); }
W_F v128_t wasm_i32x4_mul(v128_t a, v128_t b) { return (v128_t)((w_u4)a * (w_u4)b); }
W_F v128_t wasm_i32x4_neg(v128_t a) { return (v128_t)((w_u4){} - (w_u4)a); }
W_F v128_t wasm_i32x4_eq(v128_t a, v128_t b) { return (v128_t)((w_i4)a == (w_i4)b); }
W_F v128_t wasm_i32x4_gt(v128_t a, v128_t b) { return (v128_t)((w_i4)a > (w_i4)b); }
W_F v128_t wasm_i32x4_min(v128_t a, v128_t b) { return (v128_t)__builtin_elementwise_min((w_i4)a, (w_i4)b); }
W_F v128_t wasm_i32x4_max(v128_t a, v128_t b) { return (v128_t)__builtin_elementwise_max((w_i4)a, (w_i4)b); }
W_F v128_t wasm_u32x4_shr(v128_t a, unsigned n) { n &= 31; return (v128_t)((w_u4)a >> (w_u4){ n, n, n, n }); }
W_F unsigned wasm_i32x4_bitmask(v128_t a) { const w_u4 v = (w_u4)a; return v[0] >> 31 | (v[1] >> 31) << 1 | (v[2] >> 31) << 2 | (v[3] >> 31) << 3; }
W_F bool wasm_i32x4_all_true(v128_t a) { const w_i4 v = (w_i4)a; return v[0] && v[1] && v[2] && v[3]; }
W_F bool wasm_i64x2_all_true(v128_t a) { const w_l2 v = (w_l2)a; return v[0] && v[1]; }
W_F v128_t wasm_i16x8_splat(short x) { return (v128_t)(w_i8){ x, x, x, x, x, x, x, x }; }
W_F v128_t wasm_i16x8_add(v128_t a, v128_t b) { return (v128_t)((w_u8)a + (w_u8)b); }
W_F v128_t wasm_i16x8_min(v128_t a, v128_t b) { return (v128_t)__builtin_elementwise_min((w_i8)a, (w_i8)b); }
W_F v128_t wasm_i16x8_max(v128_t a, v128_t b) { return (v128_t)__builtin_elementwise_max((w_i8)a, (w_i8)b); }
#define wasm_i16x8_extract_lane(v, i) (((w_i8)(v))[i])
#define wasm_u16x8_extract_lane(v, i) (((w_u8)(v))[i])
W_F v128_t wasm_u32x4_extend_low_u16x8(v128_t a) { const w_u8 v = (w_u8)a; return (v128_t)(w_u4){ v[0], v[1], v[2], v[3] }; }
W_F v128_t wasm_u32x4_extend_high_u16x8(v128_t a) { const w_u8 v = (w_u8)a; return (v128_t)(w_u4){ v[4], v[5], v[6], v[7] }; }
W_F v128_t wasm_u16x8_narrow_i32x4(v128_t a, v128_t b) { w_u8 r; for (int i = 0; i < 8; i++) { const int x = i < 4 ? ((w_i4)a)[i] : ((w_i4)b)[i - 4]; r[i] = x < 0 ? 0 : x > 65535 ? 65535 : (unsigned short)x; } return (v128_t)r; }
W_F v128_t wasm_i8x16_swizzle(v128_t a, v128_t s) { const w_u16 v = (w_u16)a, k = (w_u16)s; w_u16 r; for (int i = 0; i < 16; i++) r[i] = k[i] < 16 ? v[k[i]] : 0; return (v128_t)r; }
#define wasm_i32x4_shuffle(a, b, ...) ((v128_t)__builtin_shufflevector((w_i4)(a), (w_i4)(b), __VA_ARGS__))
#define wasm_i64x2_shuffle(a, b, ...) ((v128_t)__builtin_shufflevector((w_l2)(a), (w_l2)(b), __VA_ARGS__))
#define wasm_i16x8_shuffle(a, b, ...) ((v128_t)__builtin_shufflevector((w_i8)(a), (w_i8)(b), __VA_ARGS__))
#define wasm_i8x16_shuffle(a, b, ...) ((v128_t)__builtin_shufflevector((w_i16)(a), (w_i16)(b), __VA_ARGS__))
// the compiler's own names for the double-precision ones, which some kernels use directly
W_F w_d2 w_pmin2(w_d2 a, w_d2 b) { return (w_d2)wasm_f64x2_pmin((v128_t)a, (v128_t)b); }
W_F w_d2 w_pmax2(w_d2 a, w_d2 b) { return (w_d2)wasm_f64x2_pmax((v128_t)a, (v128_t)b); }
#define __builtin_wasm_pmin_f64x2 w_pmin2
#define __builtin_wasm_pmax_f64x2 w_pmax2
#define __builtin_wasm_abs_f64x2(a) __builtin_elementwise_abs((w_d2)(a))
#define __builtin_wasm_floor_f64x2(a) __builtin_elementwise_floor((w_d2)(a))
#define __builtin_wasm_nearest_f64x2(a) __builtin_elementwise_roundeven((w_d2)(a))
#define __builtin_wasm_sqrt_f64x2(a) __builtin_elementwise_sqrt((w_d2)(a))
#endif
