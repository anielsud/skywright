// What the works (which make a vehicle and draw it: tree.h, show.h) and the flight's module (which moves it: vessel.h) tell one another of it. They share a memory: each reads what the other has where it lies.
#pragma once
namespace build {
enum { SOLO_N = 21 }; // (a piece drawn by itself, by number: its place (16, a column at a time), shown (1 in the vehicle's space, 2 in the world's), its colour, how clear)
struct Seen { // (a frame of it to be drawn: show.h frame)
  // the view's, the page's to say: the eye, a pixel's size a metre off, towards the sun and whether a cabin's baked sun is read, how dark it is in there; its lamps' clock, how dark, the picture's height, its pixels, the fog; its nav lights' clock and dark; to be drawn at all
  double eye[3], pix, sun[4], night, lampU[5], flash[2], on;
  double root[16], len; // (where it is; how long)
  const double *air, *solo, *fold; float* table; const float* lampOn; // (air: sonic.h's out up to AMB: 0: it can't glow; solo: SOLO_N each; fold: a part of the design's, then its plane; table: craft.h's; lampOn: which of its lamps are lit)
  i32 changed, nFold, nSolo, lamps; // (changed: the table has, since it was last sent)
};
// what moves on it (motion.h)
// where a part's numbers are in the flight's block (-1: it has none): its engine and how far that has turned, its wheel and which of the vehicle's it is, its aileron's deflection, its strips' (from `strips` on in a list, so many). vessel.h flown
struct Flown { double on, engine, angle, wheel, nth, aileron, strips, nstrips, motor; };
struct DrvR { i32 kind, node, at, part, n[8]; };
struct Motion { i32 nN, nD, nP, nL, nR, nK, nDiscs, nMoves; double* d; i32* n; double* K; DrvR* D; double* PK; i32* P; double* LK; i32 *L, *R, *kids, *map, *discs, *moves; }; // (map: a node of the tree's place among these, -1 none; discs: [a prop's drive, its part]; moves: which of these something turns)
// a finished vehicle, for what flies it (motion.h about): its parts' nodes, whose each row of its table is, what's drawn by itself, its legs that fold away
struct Alone { i32 node, what, part, near; double at[16], col[3], clear; i32 nav, pad; }; // (nav: a wingtip's lamp: its colour is its side's)
struct About { Motion* M; i32 nTop, nRow, nSolo, nLeg; i32 *top, *row, *leg; Alone* solo; }; // (M: 0: it stands still)
enum { W_DENT, W_SCORCH, W_HURT, W_MEND, W_RAY, W_BOX, W_STAND, W_TOP, W_LOW }; // (what the game's module asks of the works for a part, or of all of it: motion.h vesselDo; from W_RAY on answered where `w` lies: solid.h solidDo)
}
