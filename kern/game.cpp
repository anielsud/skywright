// The page's game (src/worldK.js puts the world in): what everything stands on and runs into, in one memory with the ground it reads.
#include "ground.cpp"
#include "world.h"
namespace game {
static double O[16];
EX(answer) double* answer() { return O; }
static void say(const At& a) { O[0] = a.h; O[1] = a.n.x; O[2] = a.n.y; O[3] = a.n.z; O[4] = a.type; O[5] = a.built; O[6] = a.d; }
static void say(const Hit& h) { O[0] = h.t; O[1] = h.n.x; O[2] = h.n.y; O[3] = h.n.z; O[4] = h.type; }
// d: water, runway height, snowline, runways' length and width, their x's; the cover's x0, z0, size. n: runways, desert, cover's points a side
EX(worldSet) void worldSet(const double* d, const i32* n, const u8* cover) {
  W.water = d[0]; W.rwyH = d[1]; W.snow = d[2]; W.rwyLen = d[3]; W.rwyW = d[4]; W.nRwy = n[0]; for (int k = 0; k < n[0]; k++) W.rwy[k] = d[5 + k]; const double* c = d + 5 + n[0]; W.cx = c[0]; W.cz = c[1]; W.csize = c[2]; W.desert = n[1]; W.cn = n[2]; W.cover = cover;
}
EX(riversSet) void riversSet(const double* seg, const i32* K, const i32* L, int n) { W.rseg = seg; W.river.make(100, K, L, n); }
EX(plazasSet) void plazasSet(const double* box, const double* ring, const i32* start, const i32* sand, const i32* K, const i32* L, int n) { W.pbox = box; W.pring = ring; W.pstart = start; W.psand = sand; W.plaza.make(64, K, L, n); }
EX(padSet) void padSet(const double* d, int on) { Pad& P = W.pad; P.on = on; if (on) memcpy(&P.x, d, 17 * 8); }
EX(shapeAdd) void shapeAdd(const double* R, int n, double cell) { if (W.nsh < 512) W.sh[W.nsh++] = shapeOf(R, n, cell); }
// the decks and tubes of the road cells, once the roads are in (roadsSet)
EX(decksSet) void decksSet() {
  Roads* R = G.rs; if (!R) return; int nc = R->nC * R->nC; W.dstart = (i32*)halloc((nc + 1) * 4); int n = 0;
  for (int pass = 0; pass < 2; pass++) { n = 0; for (int c = 0; c < nc; c++) { W.dstart[c] = n; for (int k = R->start[c]; k < R->start[c + 1]; k++) if ((int)R->seg[R->ids[k] * 9 + 7] & 1) { if (pass) W.dids[n] = R->ids[k]; n++; } } W.dstart[nc] = n; if (!pass) W.dids = (i32*)halloc(n * 4 + 4); }
}
EX(at) void at(double x, double z, double y) { say(groundAt(x, z, y)); }
EX(top) double top(double x, double z) { return maxGround(x, z); }
EX(ray) int ray(double ox, double oy, double oz, double dx, double dy, double dz, double L) { Hit h; if (!surfRay({ox, oy, oz}, {dx, dy, dz}, L, h)) return 0; say(h); return 1; }
EX(point) int point(double x, double y, double z) { Hit h; if (!surfPoint({x, y, z}, h)) return 0; say(h); return 1; }
EX(under) void under(double x, double y, double z, double dx, double dy, double dz, double reach) { say(groundUnder({x, y, z}, {dx, dy, dz}, reach)); }
EX(atPoint) void atPoint(double x, double y, double z) { say(groundAtPoint({x, y, z})); }
}
