// What the page and the workers call of squares.h, ways.h and parts.h (src/squares.js, kern/jobs.cpp): once a module, after it.
#pragma once
#include "ways.h"
#include "bare.h"
#include "points.h"
#include "parts.h"
// a packed square opened: its block (the arena's, till the next job); 0: squareErr says why (squares.h SAID). held: a near one's far square, opened
EX(squareOpen) squares::Head* squareOpen(const u8* b, u32 n, int a, int c, int far, int lowSea, const squares::Head* held) { return squares::open(b, n, a, c, far, lowSea, held); }
EX(squareErr) int squareErr() { return squares::err | squares::errAt << 8; }
EX(squareIndex) void squareIndex(int a0, int c0, int na, int nc, const u8* is) { squares::index(a0, c0, na, nc, is); }
EX(squarePut) int squarePut(squares::Head* h) { return squares::put(h); }
EX(squareOut) void squareOut(int a, int c, int far) { if (far == 3) placed::out(a, c); else squares::out(a, c, far); }
EX(squareForget) void squareForget() { squares::forget(); }
EX(squareCovers) int squareCovers(double x0, double z0, double x1, double z1) { return squares::covered(x0, z0, x1, z1); }
EX(squareTouches) int squareTouches(double x0, double z0, double x1, double z1) { return squares::touches(x0, z0, x1, z1); }
// P: x, y, z a point -> o: height, kind, normal x y z, roof, highest thing near; kind -1: no square there. y NaN: the land's own surface
EX(squareAsk) void squareAsk(const double* P, int n, double* o) {
  for (int k = 0; k < n; k++, P += 3, o += 7) { squares::Face f; const bool any = P[1] == P[1] ? squares::at(P[0], P[2], P[1], f) : squares::sheet(P[0], P[2], f); o[1] = -1; if (!any) continue; o[0] = f.y; o[1] = f.kind; squares::flatN(*f.h, f.t, o + 2); o[5] = squares::roof(P[0], P[2], hi(f.y, P[1] == P[1] ? P[1] : f.y) + .5); o[6] = squares::top(P[0], P[2]); }
}
// R: from x y z, along x y z (unit), length -> o: how far, normal, kind (-1: nothing)
EX(squareRay) int squareRay(const double* R, int built, double* o) { squares::Hit h; if (!squares::ray(R, R + 3, R[6], built, h)) return 0; o[0] = h.t; o[1] = h.n[0]; o[2] = h.n[1]; o[3] = h.n[2]; o[4] = h.kind; return 1; }
EX(squareInside) int squareInside(const double* p, double deep, double* o) { squares::Hit h; if (!squares::inside(p, deep, h)) return 0; o[0] = h.t; o[1] = h.n[0]; o[2] = h.n[1]; o[3] = h.n[2]; o[4] = h.kind; return 1; }
EX(squareTunnel) int squareTunnel(double x, double z, double y) { return squares::tunnel(x, z, y); }
// the land's height (NaN: no square in here), and the old name of its kind (-1)
EX(squareLand) double squareLand(double x, double z) { double h; int k; return squares::land(x, z, h, k) ? h : NONE_H; }
EX(squareKind) int squareKind(double x, double z) { double h; int k; return squares::land(x, z, h, k) ? k : -1; }
EX(squareMap) squares::Map* squareMap() { return &MAP; }
// another module's squares read as this one's own (it is in the same memory); 0: its own again
EX(squareShare) void squareShare(squares::Map* m) { squares::forget(); SQM.AT = m; }
// a square's ways opened (ways.h): their block (the arena's); 0: wayErr says why, wayErrAt in which array
EX(wayOpen) ways::Head* wayOpen(const u8* b, u32 n, int a, int c) { return ways::open(b, n, a, c); }
EX(wayErr) int wayErr() { return ways::err; }
EX(wayErrAt) const char* wayErrAt() { return ways::errAt ? ways::errAt : ""; }
EX(wayPut) int wayPut(ways::Head* h) { return ways::put(h); }
// where a car may start on the new roads, nearest to (x, z): ways.h start
EX(wayStart) int wayStart(double x, double z, double* o, int sees, double tx, double tz) { const double to[2] = {tx, tz}; return ways::start(x, z, o, sees ? to : 0); }
EX(wayNear) int wayNear(double x, double z, double* o, int most) { return ways::near(x, z, o, most); }
EX(wayAt) ways::Head* wayAt(int a, int c) { return ways::at(a, c); }
// (another number each time some come in or go)
EX(waysSeen) int waysSeen() { return MAP.wayed; }
// (what has been taken out given back: once whoever was on it has left)
EX(squareBury) void squareBury() { squares::bury(); }
// ---- the placed parts (parts.h). The library: its bytes (halloc's, kept) and the index's lists of names, a line each and a 0 at the end (the arena's). 0: partErr says why
EX(partLibrary) int partLibrary(placed::Lib* L, u32 n, const char* names, const char* off) { return placed::library(L, n, names, off); }
EX(partOpen) placed::Head* partOpen(const u8* b, u32 n, int a, int c, int names) { return placed::open(b, n, a, c, names); }
EX(partErr) int partErr() { return placed::err; }
EX(partPut) int partPut(placed::Head* h) { return placed::put(h); }
// is (x, y, z) in a solid one, or within r of one that breaks? -> 0 none, 1 one that breaks, 2 a solid one. o: its square's a and c, its number there, where it stands (x, y, z), how high it is, how deep it is in
EX(partHit) int partHit(double x, double y, double z, double r, double* o) { const double p[3] = {x, y, z}; placed::Hit h; if (!placed::inside(p, r, h)) return 0; const placed::Part& q = placed::partOf(*h.p); const placed::Pose P = placed::poseOf(*h.h, *h.p); o[0] = h.h->a; o[1] = h.h->c; o[2] = (double)(h.p - h.h->pl()); o[3] = P.x; o[4] = P.y; o[5] = P.z; o[6] = q.hi[1] * .001 * P.sy; o[7] = h.t; return q.flags & placed::SOLID ? 2 : 1; }
EX(partDown) int partDown(int a, int c, int i) { placed::Head* h = placed::at(a, c); if (!h || i < 0 || i >= h->n || h->pl()[i].down) return 0; placed::down(*h, h->pl()[i]); return 1; }
EX(partStand) void partStand() { placed::stand(); }
EX(partWalls) int partWalls(double x, double z, double r, double* o, int most) { return placed::walls(x, z, r, o, most); }
EX(partPosts) int partPosts(double x, double z, double r, double* o, int most) { return placed::posts(x, z, r, o, most); }
EX(partTrees) int partTrees(double x0, double z0, double x1, double z1, double* o, int most) { return placed::trees(x0, z0, x1, z1, o, most); }
// the highest to stand on at (x, z) not over y (NaN: none); from x y z along x y z (unit), so long -> how far, which way it faces (4 numbers)
EX(partGround) double partGround(double x, double z, double y, double* n) { placed::Hit h; if (!placed::ground(x, z, y, h, 0)) return NONE_H; for (int k = 0; k < 3; k++) n[k] = h.n[k]; return h.t; }
EX(partRay) int partRay(const double* R, double* o) { placed::Hit h; if (!placed::ray(R, R + 3, R[6], h)) return 0; o[0] = h.t; for (int k = 0; k < 3; k++) o[k + 1] = h.n[k]; return 1; }
