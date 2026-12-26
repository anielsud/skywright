// A building as something first touches it (kern/wreck.h): what it is made of, and which vertices are its own, to be marked as damaged. Read where it lies, never copied:
//   a city's     what its build's answer says of its box (kern/solids.h Reply): its look, its runs of vertices, by the names of what wrote them (cityStream.h Tape), and its copies, by its record
//   a village's  its record (kern/village.h Rec); its vertices in what draws them (kern/homes.h)
#pragma once
#include "cityStream.h"
#include "wreck.h"
namespace game {
namespace looks { enum { DK = 5, LOOK = 6, TYPE = 7, RNG = 11 }; } // (kern/cityBuild.h O_*: which bit)
static V3 linear3(u32 hex) { return {vil::toLin((hex >> 16 & 255) / 255.0), vil::toLin((hex >> 8 & 255) / 255.0), vil::toLin((hex & 255) / 255.0)}; }
// building k's skin -> its kind (K_*)
static int skinOf(const Wreck&, int k, Skin& s) {
  s = {0, 0, linear3(0xd8d0c4), linear3(0x6a6460)}; const Solids& S = *HITS.town;
  if (HITS.places) { // (one with no wall, or no roof, of its own is taken to be of these)
    const vil::Rec& R = HITS.places->recs.p[k]; s.cell = R.cell; s.glass = (R.flags & vil::RF_GLASS) != 0; s.wall = R.wall[0] < 0 ? V3{0.686, 0.631, 0.552} : V3{R.wall[0], R.wall[1], R.wall[2]}; s.roof = R.roof[0] < 0 ? V3{0.144, 0.127, 0.117} : V3{R.roof[0], R.roof[1], R.roof[2]}; return K_PLAIN;
  }
  const Stand& t = S.s.p[k]; const double *l = S.says(t, looks::LOOK), *w = S.says(t, looks::TYPE); if (l) { s.cell = (i32)l[3]; s.wall = linear3((u32)l[5]); s.roof = linear3((u32)l[7]); s.glass = l[8] == 2; } // (its cell, its walls' colour, its roof's, glass)
  return w && w[0] == Solids::STR && w[1] == 0 ? K_TANK : K_PLAIN; // (its first name: a water tower)
}
// its vertices: v 0 whole, a row of the damage table, 255 gone
static void paint(const Wreck& K, const House& B, int v) {
  const Solids* S = HITS.town; const Stand* t = S && B.k < S->s.n && S->s.p[B.k].on && S->s.p[B.k].dk == B.dk ? S->s.p + B.k : 0;
  if (HITS.places) { if (K.homes && t) { const vil::Rec& R = HITS.places->recs.p[B.k]; if (R.n) K.homes->flag(K.homes->whose.p[R.chunk], (int)R.first, (int)R.n, v); } return; }
  if (!K.city) return; if (const double* r = t ? S->says(*t, looks::RNG) : 0) {
    const Reply& T = S->told.p[t->tape]; int n = (int)r[1]; r += 2; // (a list of three: who wrote them, the first, how many)
    while (n--) { double w; int a, m; if (*r == Solids::NUMS) { w = r[2]; a = (int)r[3]; m = (int)r[4]; } else { const int q = (int)r[3]; w = q == 1 ? -1 : q == 2 || q == 4 ? -2 : -3; a = (int)r[5]; m = (int)r[7]; } if (m) K.city->flag(T.name, w, a, m, v); r = Solids::past(r, T.wide); } // (by name: M, a box, a tank)
  }
  K.city->flagMore(B.dk, v);
}
// what stood behind it is drawn from now on (-1: all as they were)
static void hurt(const Wreck& K, int dk) { if (!K.city || !K.city->c) return; AtHome home; City& c = *K.city->c; if (dk < 0) c.heal(); else c.hurt.push(dk); }
}
