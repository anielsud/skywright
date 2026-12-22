// The mesh and footprint kernels (src/kern.js calls them): shapes.h, each handed out under its name
#include "shapes.h"
EX(boxOf) void boxOf(const i16* P, const void* I, int w, u32 s, u32 n, double* o) { box_of(P, I, w, s, n, o); }
EX(posBox) void posBox(const i16* P, u32 n, double* o) { pos_box(P, n, o); }
EX(binBounds) int binBounds(const i16* P, const void* I, int w, u32 s, u32 n, int k, double* o) { return bin_bounds(P, I, w, s, n, k, o); }
EX(partBoxes) void partBoxes(const i16* P, const void* I, int w, u32 s, const u32* R, u32 nb, double* o) { part_boxes(P, I, w, s, R, nb, o); }
EX(spans) void spans(const void* I, int w, const u32* R, u32 nb, u32* o) { spans_of(I, w, R, nb, o); }
EX(quats8) void quats8(const i8* N, u32 n, i8* o) { quats_8(N, n, o); }
EX(obb) int obb(const double* P, int n, double* o) { return obb_of(P, n, o); }
EX(inscribed) int inscribed(double* R, const int* C, int nr, const double* f, double* X, double* o) { return inscribed_in(R, C, nr, f, X, o); }
