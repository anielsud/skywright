/* A square of bare ground as its points alone (kern/points.h has the form), made of what bare.h makes one of: its recipe, with the place's fine heights in it. Points are put in where the
   ground is farthest off the triangles over it, till none of the lattice's places is over the set's tolerance off; judged on the triangles the game will work out again, not on these. */
#pragma once
#include "../../kern/points.h"
#include <vector>
namespace ground {
using namespace points; typedef std::vector<u8> Bytes;
struct Made { Bytes far, near; int n[SETS]; double worst[SETS]; };
/* a side: bare.h's border, and what is seen of its slope */
static void side(const bare::Recipe& R, int e, Vec<Side>& O) {
  bare::At* o = anew<bare::At>(bare::borderMost(R)); const int n = bare::border(R, e, o); for (int k = 0; k < n; k++) { i8 v[3]; bare::normalAt(R, e < 2 ? (e & 1) * SIDE_CM : o[k].t, e < 2 ? o[k].t : (e & 1) * SIDE_CM, v); O.push({o[k].t, o[k].y, {v[0], v[2]}}); }
}
static Bytes bytesOf(File f, const Vec<u8>& b) { f.bytes = (u32)b.n; Bytes o(sizeof f + b.n); memcpy(o.data(), &f, sizeof f); memcpy(o.data() + sizeof f, b.p, b.n); return o; }
static Made made(const bare::Recipe& R) {
  areset(); const int S = R.nl ? R.sub : 8; File f = {}; f.mark = MARK_P; f.a = R.a; f.c = R.c; f.x0 = R.x0; f.z0 = R.z0; f.f = R.sp / S; f.o[0] = (i32)__builtin_ceil((R.a * SIDE_M - R.x0) / f.f - 1e-9); f.o[1] = (i32)__builtin_ceil((R.c * SIDE_M - R.z0) / f.f - 1e-9); f.sets = 2;
  Vec<Side> rim[4]; for (int e = 0; e < 4; e++) side(R, e, rim[e]); i32 y[4]; for (int k = 0; k < 4; k++) y[k] = bare::tipOf(R, k);
  Mesh* M = anew<Mesh>(1); const auto fresh = [&](Vec<u8>& out, Coder& B) { *M = Mesh{}; M->begin(f); for (int e = 0; e < 4; e++) M->rim[e] = rim[e]; B = Coder{}; B.out = &out; i32 v[4]; memcpy(v, y, 16); M->rims(B, v); M->corners(y); M->sides(); };
  Vec<u8> b[2]; Coder B; fresh(b[0], B); const int ni = M->ni, nj = M->nj; i32* H = anew<i32>(ni * nj); i8* N = anew<i8>(ni * nj * 2); double* true_ = anew<double>(ni * nj); u8* has = azero<u8>(ni * nj);
  for (int j = 0; j < nj; j++) for (int i = 0; i < ni; i++) { true_[j * ni + i] = bare::heightAt(R, R.a * (double)SIDE_CM + M->gx[i], R.c * (double)SIDE_CM + M->gz[j]) * 100; H[j * ni + i] = (i32)jround(true_[j * ni + i] / STEP); i8 v[3]; bare::normalAt(R, M->gx[i], M->gz[j], v); N[(j * ni + i) * 2] = (i8)jround((double)v[0] / LEAN); N[(j * ni + i) * 2 + 1] = (i8)jround((double)v[2] / LEAN); }
  Made O = {};
  for (int s = 0; s < SETS; s++) for (int round = 0;; round++) {
    /* all of it again from the start: a set's places change how all after them are told */ for (Vec<u8>& v : b) v.n = 0; fresh(b[0], B); for (int k = 0; k < ni * nj; k++) M->has.p[k] = has[k]; bool ok = true;
    for (int q = 0; q <= s && ok; q++) { if (q == 2) { B.flush(); B = Coder{}; B.out = &b[1]; } ok = M->set(B, q, H, N); } if (!ok) return O; if (s != 0) B.flush();
    const int nt = M->T.t.n; double* worst = anew<double>(nt); i32* at = anew<i32>(nt); for (int k = 0; k < nt; k++) { worst[k] = SET_CM[s]; at[k] = -1; } double all = 0; /* (off: square to the triangle, not straight up: a wall's face is where it is to a metre, whatever the height just over its edge) */
    double* lean = anew<double>(nt); for (int k = 0; k < nt; k++) { const Tr& t = M->T.t.p[k]; const Pt &a = M->T.p.p[t.v[0]], &b = M->T.p.p[t.v[1]], &c = M->T.p.p[t.v[2]]; const double d = (double)bare::side(a, b, c), x = (double)(b.z - a.z) * (c.y - a.y) - (double)(c.z - a.z) * (b.y - a.y), z = (double)(c.x - a.x) * (b.y - a.y) - (double)(b.x - a.x) * (c.y - a.y); lean[k] = d / hyp3(x, z, d); }
    for (int j = 0; j < nj; j++) for (int i = 0; i < ni; i++) { if (has[j * ni + i] || M->gx[i] < bare::CLOSE || M->gz[j] < bare::CLOSE) continue; const i32 k = M->find(M->gx[i], M->gz[j]); if (k < 0) continue; const double d = ab(M->over(k, M->gx[i], M->gz[j]) - true_[j * ni + i]) * lean[k]; all = hi(all, d); if (d > worst[k]) { worst[k] = d; at[k] = j * ni + i; } }
    int more = 0; for (int k = 0; k < nt; k++) if (at[k] >= 0) { has[at[k]] = (u8)(s + 1); more++; } O.n[s] = M->T.p.n; O.worst[s] = all; if (!more) break; if (round > 200) return O;
  }
  f.n = O.n[1]; f.first = 0; f.sets = 2; u32 h = 2166136261u; for (u32 k = 0; k < (u32)b[0].n; k++) h = (h ^ b[0].p[k]) * 16777619u; f.id = h; O.far = bytesOf(f, b[0]); f.first = 2; f.sets = 1; O.near = bytesOf(f, b[1]); return O;
}
}
