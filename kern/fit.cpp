// The assembly of a vehicle once its skins are joined (kern/skin.cpp): makes a set of parts look like one built machine. Fillets where wings meet
// bodies, pylons, nacelles, canopy skirts and sills, landing gear routed to the skin it meets with its wells and doors, aerials, ports, walkways, soot,
// exhausts, fenders, seats' risers and rotors' masts, a car's axles and drivetrain, and the feet of everything that stands on something. All for
// looks: the physics never sees it. What goes in and comes out is laid out in src/fitK.js; checked against the JavaScript it was (tools/test/fitk.js).
// optimise: -Os
#include "joints.h"
#include "gear.h"
#include "fittings.h"
EX(room) void* room(int n) { return aalloc(n); }
EX(sizes) int sizes(int k) { return k ? sizeof(fit::In) : sizeof(fit::Part); }
struct Out { i32 nr, nl, nc, pad; const void *runs, *log, *cuts; };
struct RunOut { i32 part, group, mat, colour, f, nv, ni, pad; const void *P, *N, *ix, *uv, *uv1; };
struct CutOut { i32 mesh, nv, ni, size; const void *P, *N, *more, *ix; };
static void start() { using namespace fit; OBJ = Vec<Obj>(); RUNS = Vec<Run*>(); LOG = Vec<double>(); NOW = Mat(); NUV = NUV1 = Vec<float>(); FEET = Vec<Foot>(); AXLES = Vec<Axle>(); ROOM = Vec<Box>(); }
static const Out* finish(int nm) {
  using namespace fit; Out* O = anew<Out>(1); RunOut* R = anew<RunOut>(RUNS.n + 1); int n = 0;
  for (int i = 0; i < RUNS.n; i++) { Run& r = *RUNS[i]; const int nv = r.m.P.n / 3; for (int k = 0; k < 2; k++) { Vec<float>& A = k ? r.uv1 : r.uv; const int m = nv * 2 - A.n; if (A.n && m) memset(A.add(m), 0, m * 4); } R[n++] = {r.part, r.group, r.mat, r.colour, r.f, nv, r.m.ix.n, 0, r.m.P.p, r.m.N.p, r.m.ix.p, r.uv.n ? r.uv.p : 0, r.uv1.n ? r.uv1.p : 0}; }
  CutOut* C = anew<CutOut>(nm + 1); int c = 0; for (int i = 0; i < nm; i++) if (OBJ[i].f & CUT) { const Obj& o = OBJ[i]; C[c++] = {i, o.nv, o.ni, o.size, o.P, o.N, o.more, o.ix}; } *O = {n, LOG.n, c, 0, R, LOG.p, C}; return O;
}
// a gear leg by itself, or a float's or a skid's posts (parts.js): in the part's frame
EX(leg) const Out* leg(const double* g, int f, int colour) { using namespace fit; start(); FULL = true; fit::leg(0, g, f, colour, plain(g, f), 0); return finish(0); }
EX(posts) const Out* posts(const double* st, int skid, int colour) { using namespace fit; start(); FULL = true; Strut S[2]; for (int i = 0; i < 2; i++) { S[i].a = {0, st[0], st[1 + i]}; S[i].b = {0, 0, st[1 + i]}; S[i].foot = true; } struts(0, st, skid, colour, S, 2, 0, 0, {0, 0, -1}, 0); return finish(0); }
// P: the parts, M: their meshes, root: the vehicle's place; riv: rivets along the joined skins, [part, point, normal]; tw, th: the tandem canopy's
// width and height along it; full: the small pieces too; quick: a slider is being dragged
EX(assemble) const Out* assemble(const fit::Part* P, int n, const fit::In* M, int nm, const double* root, const double* riv, int nriv, const double* tw, const double* th, int nt, int full, int quick) {
  using namespace fit; using fit::Part; using fit::Seam; start(); PARTS = P; NP = n; FULL = full; QUICK = quick; TANDEM_W = tw; TANDEM_H = th; nTANDEM = nt; memcpy(&ROOT, root, sizeof(Fr)); ROOTI = undo(ROOT); FW = way(ROOT, {0, 0, -1}); RIGHT = way(ROOT, {1, 0, 0}); UP = way(ROOT, {0, 1, 0});
  INV = anew<Fr>(n + 1); for (int i = 0; i < n; i++) INV[i] = undo(P[i].W); for (int i = 0; i < nm; i++) addObj(M[i].W, M[i]); auto ok = [&](int i) { return i >= 0 && P[i].is(VALID); };
  for (int i = 0; i < n; i++) { Box b; if (ok(i)) for (int k = 0; k < nm; k++) if (OBJ[k].part == i && OBJ[k].nv) { grow(b, OBJ[k].wb.a); grow(b, OBJ[k].wb.b); } ROOM.push(b.a.x <= b.b.x ? wider(b, 0.05) : b); }
  if (nriv && full) { int at = -1; Set S; for (int i = 0; i < nriv; i++) { const double* r = riv + i * 7; const int c = (int)r[0]; if (c != at) { at = c; S = those([&](const Obj& o) { return (o.f & SOLID) && P[o.part].is(BODYISH) && o.part != c; }); if (P[c].in) sectionRoom(P[c].wide + 2); } const V3 q = {r[1], r[2], r[3]}, k = {r[4], r[5], r[6]}; const Hit h = snap(S, q, k, 0.04); if (!h) continue; if (P[c].in) { Interior I; memcpy(I.bx, P[c].in, 48); I.margin = P[c].in[6]; I.slack = P[c].in[7]; I.d = P[c].in + 8; I.n = I.pad = 0; const V3 l = go(INV[c], h.p); if (depthAt(I, l.x, l.y, l.z) > -0.01) continue; } rivet(c, h.p, h.n, 0.008); } } // (each on the built skin, or left out)
  int* joined = anew<int>(n + 1); for (int i = 0; i < n; i++) joined[i] = -1; Vec<Pylon> Y; Seam* made = anew<Seam>(24);
  for (int i = 0; i < n; i++) { const int j = P[i].parent; if (!ok(i) || !ok(j)) continue; const Part &a = P[i], &b = P[j]; int w = -1, bo = -1; if (a.is(WINGED) && b.is(BODYISH)) { w = i; bo = j; } else if (b.is(WINGED) && a.is(BODYISH)) { w = j; bo = i; }
    if (w >= 0) { const int m = fillet(w, bo, made); if (m) { joined[w] = bo; if (full) filletRivets(made, m, bo, P[w].is(MAIN)); } } Pylon y; if (a.pod[0] && (b.is(WINGED) || b.is(BODYISH))) y = pylon(i, j); else if (b.pod[0] && (a.is(WINGED) || a.is(BODYISH))) y = pylon(j, i); if (y.on && P[y.qp].is(WINGED)) { nacelle(y); Y.push(y); }
    if (a.canopy && b.is(BODYISH) && !a.is(SEATED)) seat(i, j); }
  for (int i = 0; i < Y.n; i++) { const int q = Y[i].qp; bool first = true; for (int k = 0; k < i; k++) if (Y[k].qp == q) first = false; if (!first) continue; Vec<Pylon> L; for (int k = i; k < Y.n; k++) if (Y[k].qp == q) L.push(Y[k]); beams(L.p, L.n); }
  // the gear once every skin, fillet, pylon and nacelle is there. Control surfaces move, and what rides on them: no strut may meet one
  GEARSEES = those([&](const Obj& o) { return o.part >= 0 && ok(o.part) && structural(P[o.part]) && (o.f & STANDS); }); const Set str = those([&](const Obj& o) { return o.part >= 0 && ok(o.part) && structural(P[o.part]) && (o.f & SOLID); });
  for (int i = 0; i < n; i++) { const Part& p = P[i]; if (!ok(i) || !ok(p.parent) || !p.is(GEARED) || p.is(CORNER) || p.is(BIKEWHEEL)) continue; bool mate = false; for (int k = 0; k < n; k++) { const Part& o = P[k]; if (k != i && ok(k) && o.gear == p.gear && o.id == p.id && ab(p.pos.x) > 0.05 && ab(o.pos.x + p.pos.x) < 0.02 && ab(o.pos.y - p.pos.y) < 0.02 && ab(o.pos.z - p.pos.z) < 0.02) mate = true; } gearJoint(i, str, mate); }
  for (int i = 0; i < n; i++) { const Part& p = P[i]; if (!ok(i)) continue; const bool on = ok(p.parent); if (p.is(FUSELAGE)) bodyFurniture(i); if (p.is(WINGED)) wingFurniture(i, joined[i]); if (p.pod[4]) soot(i); if (p.is(EXHAUSTED)) routeExhaust(i); if (p.is(CAR) && p.is(HUBBED) && on && P[p.parent].is(BODYISH) && !P[p.parent].is(FLAPS)) fender(i, P[p.parent].colour); if (p.is(CAR) && p.is(EXHAUSTED) && on) engineCollar(i, p.parent); }
  for (int i = 0; i < n; i++) { const Part& p = P[i]; if (!ok(i)) continue; if (p.nFits) fitCockpit(i); if (p.is(ROTOR)) fitRotor(i); if (p.is(MOUNTED) && !quick) fitMount(i); }
  car(); return finish(nm);
}
