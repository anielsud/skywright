// What the cabin light's bake (kern/cabin.cpp) is asked, and what it answers: the vehicle works fill this in themselves (kern/build/cabinlit.h), src/cabinK.js from the page.
#pragma once
namespace lit {
// (numbers first, then addresses, then whole numbers)
enum { SOLID = 1, CLEAR = 2, LITM = 4, CREW = 8, NEARM = 16, BACK = 32, DOUBLE = 64 }; // a mesh: opaque, see-through, takes light, a crew's, only shown up close, the sides its material shows
enum { GLOWS = 1, LIT_IN = 2, WORN = 4 }; // plan's answer: its glow is wanted; its normals; its normals and skin
struct Mesh {
  double M[16], inv[16], box[6], nm[9], glow, tm[6]; // to the vehicle's space and back; its own box (out); its normals' matrix; its radiance, its picture's placing
  const float *pos, *nrm, *uv; const u32* ix; const u16* si; const float* sw; const i32* bones; const float* lum; u16* L; i8* S; u16* Lm; // (L, S, Lm: the answers, 0 none)
  i32 n, ni, pad, flags, nb, who, tw, th, ws, wt, need; // (who: the crewed part whose crew it is; tw, th, ws, wt: the picture's size and how it wraps)
};
struct Lamp { double p[3], d[3], c0, c1, k, r2, aimed, pad; };
struct Owner {
  double P[16], bx[8], seat[6], near, h, avg; // part to vehicle; its interior's box (Interior's margin and slack after it); the space round its seats; how far its air reaches
  const double *rec, *seeds; const Lamp* lamps;
  i32 nrec, nseeds, nlamps, deep, seated, samples, probes, state, leak, pad; // (state: 0 nothing baked, 1 an interior, 2 only seats)
};
struct Job { double lampMax; Mesh* m; Owner* o; const float* dirs; const double* bones; i32 nm, no, nd, nbones; };
}
