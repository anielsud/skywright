// What each part is (parts.js PARTS, as numbers: src/shop.js defsOf puts them here once), and what the build knows of a few by name.
#pragma once
#include "build/tags.h"
namespace build {
struct Def { // (all doubles, so that it's one list of numbers; NaN: not said. The same order in src/shop.js DEF)
  double id, cat, fin, dragged, rampZ0, rampZ1, rampDoor, eye[3], allMoving, mudFlaps, solidAxle, smoke, light, engine, boatHull;
  double wing, span, root, tip, sweep, dihedral, thick, camber, hinge, ar, ellipse, flaps, slats, strips;
  double gear, len, r, retract, wheels, floats, skid, steer, flen, clen, cr, drive;
  int kind() const { return (int)cat; } int word() const { return (int)id; }
};
static List<Def> DEFS;
static const Def* defOf(int word) { for (int i = 0; i < DEFS.n; i++) if ((int)DEFS.p[i].id == word) return DEFS.p + i; return 0; }
static bool bodyish(const Def& d) { return d.kind() == C_FUSELAGE || d.kind() == C_COCKPIT || d.word() == W_X_NOSECONE || d.word() == W_X_TAILCONE; }
// engines and stores: radius, front and back, what's left of it where its nacelle starts, where its exhaust comes out and how long its soot is; and its rear radius as a share of its front one, just inside the real cowl
struct Pod { int id; double r, z0, z1, aft, ex[3], soot, taper; };
static const Pod PODS[] = {
  {W_E_PISTON, 0.5, 0, 1.1, 0.92, {0.23, -0.51, 0.84}, 1.6, 0.92}, {W_E_RADIAL, 0.75, 0, 1.6, 0.7, {0.555, -0.45, 1.9}, 2.4, 0.7}, {W_E_TURBOPROP, 0.55, 0, 2.6, 0.92, {0.616, 0.033, 1.46}, 2.6, 0.92},
  {W_E_ELECTRIC, 0.47, -0.3, 0.5, 0, {}, 0, 0.82}, {W_E_JET_SMALL, 0.38, 0, 2.2, 0, {}, 0, 0.8}, {W_E_JET_AB, 0.55, 0, 4.2, 0, {}, 0, 0.8}, {W_E_TURBOFAN, 1.17, 0, 4.0, 0, {}, 0, 0.62},
  {W_E_ROCKET, 0.32, 0, 3.2, 0, {}, 0, 1}, {W_E_RAMJET, 1.2, 0, 15.5, 0, {}, 0, 1}, {W_X_TANK, 0.3, -1.3, 1.5, 0, {}, 0, 0.6}, {W_X_SMOKE, 0.1, -0.5, 0.5, 0, {}, 0, 0.6}};
static const Pod* podOf(int id) { for (const Pod& p : PODS) if (p.id == id) return &p; return 0; }
// a wing as the joins and the fittings have it: fin, ellipse, tip, root, sweep, span, dihedral, thickness, camber, hinge
static void wingNumbers(const Def& d, double* w) { const bool fin = d.fin; w[0] = fin; w[1] = d.ellipse; w[2] = d.tip; w[3] = d.root; w[4] = d.sweep; w[5] = d.span; w[6] = fin ? 0 : (d.dihedral == d.dihedral ? d.dihedral : 0) * (TAU / 360); w[7] = d.thick == d.thick ? d.thick : 0.12; w[8] = fin ? 0 : d.camber == d.camber ? d.camber : 0.02; w[9] = d.hinge == d.hinge ? d.hinge : 0.72; }
}
EX(defsGiven) int defsGiven(const double* d, int n) { build::DEFS.end(); for (int i = 0; i < n; i++) build::DEFS.add() = ((const build::Def*)d)[i]; return sizeof(build::Def); }
