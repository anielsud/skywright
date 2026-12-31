// The airport round its stored buildings, made here and kept as long as its World: what draws it is airside.h. What stands on the ground goes into one mesh with the buildings:
// the perimeter fence's posts and the gate; the light fixtures one sees by day (runway edge, threshold and end, taxiway edge), the approach lights on their stands out over the grass, the PAPI's
// housings, the instrument landing's arrays and masts, the signs' frames. With it its far stand-in: every face big enough to show from AIRPORT_FAR. Then what lies flat or is seen through, a mesh
// each: the runways' shoulders and blast pads, the fence's chain-link, the landside road, the signs' faces; and the lamps that glow at night, the footprints of what is solid.
// Airport coordinates (airportPlan.h): runways along z, the taxiway at x 62..98, the apron east of it; all at the runway's height, y.
#pragma once
#include "sitesBuild.h"
#include "airportPlan.h"
namespace game {
namespace airport {
using sites::Mesh; using sites::P3;
enum { PLAIN = 0, METAL = 16, SEAM = 20, CONCRETE = 25, RAIL_IRON = 47, TRIM = 49 }; // (facades.js C)
// a sign's face: panels side by side, each a kind (hold, location, direction, distance, information: airportKit.js STYLE) and its words, painted into one picture PIC_W across (airpaint.h)
struct Panel { double kind, wide, x, y, w; char s[56]; }; // (wide: its words', px; x, y, w: where it is in the picture)
struct Face { int a, n; double w, x, y; }; // (its panels; its width in metres at 1 m high; where in the picture)
struct Sign { double x, z, yaw, base, h; bool wall; int front, back; };
struct Flat { Row<float> pos, nor, uv, more; }; // (three corners a triangle)
// a runway as it lies: its middle, how it is turned; at(u, v): u m to the right of its middle line as one takes off from its near end, v m from its middle towards that end
struct Way { double x, z, len, wide, c, s; double X(double u, double v) const { return x + u * c + v * s; } double Z(double u, double v) const { return z - u * s + v * c; } double across(double X, double Z) const { return (X - x) * c - (Z - z) * s; } double along(double X, double Z) const { return (X - x) * s + (Z - z) * c; } };
// what a real airport brings besides (tools/models/airfield.mjs), n: numbers. more: its buildings, a shape a part of the field; paved: asphalt, concrete, shoulders, overruns (three corners a triangle: x, z; and in their picture); lines: four corners each; blue, green: the taxiways' lamps; fence: its pieces' points, runs: how many each has
struct List { const float* p; int n; };
struct Own { static constexpr int PARTS = 16, KINDS = 4; int real, nMore, nRuns; sites::Stored more[PARTS]; List paved[KINDS][2], lines[2], blue, green, fence; const double* runs; };
// near: the buildings and all that stands round them; far: what of it is seen from afar; planes: the parked ones' stand-ins, end to end (apParked); radar: its aerial; lamps: the kit's (places, colours), and the apron's light masts'
struct Airport {
  Row<Panel> panels; Row<Face> faces; Row<Sign> signs; Mesh near, far, planes, radar, more[Own::PARTS]; Flat edge, blast, chain, road, face, paved[Own::KINDS], lines; Row<float> blue, green, rabbit; Row<float> lampP, lampC, mastP, mastC; Row<double> segs, solids, way; double picH; uptr OUT[64];
  double y, len, wide, at[4], turns[3], beacon[3], board[6], park[3]; Way way_[4]; double away; /* (which of the parked planes are gone, a bit each: standing.h) */ i32 real, nMore, nRw; char ends[4][2][4], title[96]; Airport* next; // (the runways: how high, long and wide, where each is across, what is written at its near end and its far one; where the radar and the beacon are, the name board, how big and which way it looks, the parked planes' middle; the board's words; next: the place's other airport, 0: it has none)
}; static Airport* BUILT = 0; // (the one that is being built: apBuild)
#define APB (*::game::airport::BUILT)
static constexpr double PX = 96, PIC_W = 2048, FT = 0.3048, SIGN_H = 1;

// ---- what stands: written into the airport's mesh, and what is big enough to be seen from afar into its far stand-in too: at least 8 m² and on average 1.2 m across, or 15 m long (a mast, a
// kerb, a railing still draws a line, however thin; one just on a limit counts, whichever way it rounds)
static NI void poly(const P3* p, int k, const double* U, int cell, int col) {
  Mesh &A = SITEB.SM, &F = APB.far; A.poly(p, k, U, cell, col); double ar = 0, most = 0; for (int i = 0; i < k; i++) most = hi(most, Mesh::far3(p[i], p[(i + 1) % k]));
  for (int i = 1; i + 1 < k; i++) { const double ux = p[i].x - p[0].x, uy = p[i].y - p[0].y, uz = p[i].z - p[0].z, vx = p[i + 1].x - p[0].x, vy = p[i + 1].y - p[0].y, vz = p[i + 1].z - p[0].z; ar += hyp3(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2; }
  if ((ar < 8 - 1e-6 || ar / most < 1.2 - 1e-6) && most < 15 - 1e-6) return; F.frame(A.fx, A.fy, A.fz, A.cs, A.sn); F.seed = A.seed; F.lyOff = A.lyOff; F.poly(p, k, U, cell, col);
}
static void plain(P3 a, P3 b, P3 c, P3 d, int cell, int col) { const P3 p[4] = {a, b, c, d}; const double L = Mesh::far3(a, b) / 3, H = Mesh::far3(a, d) / 3, U[8] = {0, 0, L, 0, L, H, 0, H}; poly(p, 4, U, cell, col); }
// a box's four sides and top (the top its own, where told)
static NI void box(double cx, double y0, double cz, double w, double h, double d, int cell, int col, int topCell = -1, int topCol = 0) {
  const double x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2, y1 = y0 + h; if (topCell < 0) { topCell = cell; topCol = col; }
  plain({x0, y0, z1}, {x1, y0, z1}, {x1, y1, z1}, {x0, y1, z1}, cell, col); plain({x1, y0, z1}, {x1, y0, z0}, {x1, y1, z0}, {x1, y1, z1}, cell, col); plain({x1, y0, z0}, {x0, y0, z0}, {x0, y1, z0}, {x1, y1, z0}, cell, col);
  plain({x0, y0, z0}, {x0, y0, z1}, {x0, y1, z1}, {x0, y1, z0}, cell, col); plain({x0, y1, z1}, {x1, y1, z1}, {x1, y1, z0}, {x0, y1, z0}, topCell, topCol);
}
// an upright cylinder or cone's stump of n sides; cap: closed on top
static NI void cyl(double cx, double cz, double y0, double y1, double r0, double r1, int n, int cell, int col, bool cap = false) {
  constexpr double PI = 3.141592653589793; const double us = hi(1, jround(2 * PI * hi(r0, r1) / 3)), v = (y1 - y0) / 3;
  for (int k = 0; k < n; k++) {
    const double a = ((double)k / n) * PI * 2, b = ((double)(k + 1) / n) * PI * 2, sa = fsin(a), ca = fcos(a), sb = fsin(b), cb = fcos(b), u0 = ((double)k / n) * us, u1 = ((double)(k + 1) / n) * us;
    const P3 p[4] = {{cx + sa * r0, y0, cz + ca * r0}, {cx + sb * r0, y0, cz + cb * r0}, {cx + sb * r1, y1, cz + cb * r1}, {cx + sa * r1, y1, cz + ca * r1}}; const double U[8] = {u0, 0, u1, 0, u1, v, u0, v}; poly(p, 4, U, cell, col);
    if (cap && r1 > 0.01) { const P3 q[3] = {p[3], p[2], {cx, y1, cz}}; const double V[6] = {0, 0, 1, 0, 0.5, 0.5}; poly(q, 3, V, cell, col); }
  }
}

// ---- what lies flat: triangles by themselves
static void put(Flat& F, double x, double y, double z, double u, double v) { F.pos.push(x); F.pos.push(y); F.pos.push(z); F.uv.push(u); F.uv.push(v); }
// each triangle's own normal (three.js computeVertexNormals)
static void normals(Flat& F) {
  for (int i = 0; i < F.pos.n; i += 9) { const float* p = F.pos.p + i; const V3 a = {p[0], p[1], p[2]}, b = {p[3], p[4], p[5]}, c = {p[6], p[7], p[8]}, n = cross(c - b, a - b);
    const double x = (float)n.x, y = (float)n.y, z = (float)n.z, l = sq(x * x + y * y + z * z), k = 1 / (l == 0 ? 1 : l); for (int q = 0; q < 3; q++) { F.nor.push(x * k); F.nor.push(y * k); F.nor.push(z * k); } }
}
static void empty(Flat& F) { F.pos.n = F.nor.n = F.uv.n = F.more.n = 0; }

// ---- the signs
struct Words { // (a sign being put together: its panels as they are said)
  int a; Words() : a(APB.panels.n) {}
  Words& say(int kind, const char* s, const char* s2 = "", const char* s3 = "") { Panel p; memset((void*)&p, 0, sizeof p); p.kind = kind; int n = 0; const char* part[3] = {s, s2, s3}; for (const char* q : part) for (; *q && n < 55; q++) p.s[n++] = *q; APB.panels.push(p); return *this; }
  operator int() const { APB.faces.push({a, APB.panels.n - a, 0, 0, 0}); return APB.faces.n - 1; }
};
enum { HOLD, LOC, DIR, DIST, INFO };
struct Strip { // (d: apSigns)
  double y, water, rwyLen, half, wide; int nRw, real; Way way[4]; const double* rw; const char *name[4], *back[4];
  double ground(double x, double z) const { return hi(gridAt(x, z), water); }
  bool onRunway(double x, double z, double m, int but = -1) const { for (int r = 0; r < nRw; r++) if (r != but && ab(way[r].across(x, z)) < way[r].wide / 2 + m && ab(way[r].along(x, z)) < way[r].len / 2 + m) return true; return false; }
  /* where a real airport's own things may stand: its grass; the approach's lights: over the water too */
  bool free(double x, double z) const { return !real || (plan::off(plan::own(real), x, z, 0) < 0 && !plan::onPaved(plan::own(real), x, z)); }
  bool wet(double x, double z) const { return gridAt(x, z) < water + 1; } /* (the coarse ground there is by the shore: half a metre up where it is water) */
};
static void stand(double x, double z, double nx, double nz, int front, int back = -1) { APB.signs.push({x, z, jatan2(nx, nz), 0, 0, false, front, back}); }
static const char* CONNECTOR[3] = {"B", "C", "D"}; static const char* const TAXIWAY = "A";
static void number(char* o, int v) { char t[12]; int n = 0; do t[n++] = '0' + v % 10; while (v /= 10); while (n) *o++ = t[--n]; *o = 0; }
static void signs(const Strip& F) {
  if (F.real) { /* (the hold lines' signs are the model's) how much is left, in thousands of feet, left of each runway where there is grass */
    for (int r = 0; r < F.nRw; r++) { const Way& W = F.way[r]; const double total = W.len / FT / 1000; for (int k = 1; k < total; k++) { const int back = sites::ti(jround(total - k)); const double u = -W.wide / 2 - 18, v = -W.len / 2 + k * 1000.0 * FT, x = W.X(u, v), z = W.Z(u, v); if (back < 1 || !F.free(x, z)) continue; char s[12]; number(s, k); Words a; const int f = a.say(DIST, s); number(s, back); Words b; stand(x, z, W.s, W.c, f, b.say(DIST, s)); } } return; }
  const double *R0 = F.rw, *R1 = F.nRw > 1 ? F.rw + 3 : 0; const auto pair = [&](Words& w, int r) -> Words& { return w.say(HOLD, F.name[r], "-", F.back[r]); };
  for (int k = 0; k < 3; k++) { const double z = plan::CONNECT[k]; const char* C = CONNECTOR[k];
    /* taxiing west on the connector towards the near runway: the hold sign and where one is, on the left (+z); from between the runways towards the far one */
    { Words a; a.say(LOC, C); const int f = pair(a, 0); int b = -1; if (R1) { Words w; b = pair(w, 0); } stand(F.wide / 2 + 14, z + 17, 1, 0, f, b); }
    if (R1) { Words a; a.say(LOC, C); stand(R1[0] + F.wide / 2 + 14, z + 17, 1, 0, pair(a, 1)); }
    if (R1) { Words a; pair(a, 0); stand(R0[0] - F.wide / 2 - 14, z - 17, -1, 0, a.say(LOC, C)); }
    /* on the taxiway, before each connector from both directions (the connector is west) */
    { Words a; a.say(LOC, TAXIWAY); stand(plan::TAXI_X0 - 6, z + 24, 0, 1, a.say(DIR, "\xE2\x86\x90", C)); }
    { Words a; a.say(DIR, C, "\xE2\x86\x92"); stand(plan::TAXI_X0 - 6, z - 24, 0, -1, a.say(LOC, TAXIWAY)); }
  }
  /* distance remaining (thousands of feet), left of each runway taking off towards -z, the backs for the other way */
  for (int r = 0; r < F.nRw; r++) { const double* R = F.rw + r * 3, total = R[1] / FT / 1000;
    for (int k = 1; k < total; k++) { const int back = sites::ti(jround(total - k)); if (back < 1) continue; char s[12]; number(s, k); Words a; const int f = a.say(DIST, s); number(s, back); Words b; stand(R[0] - F.wide / 2 - 18, -F.half + k * 1000.0 * FT, 0, 1, f, b.say(DIST, s)); } }
}
// where each face is in the picture, and how wide: its words measured (airpaint.h: as they are painted)
static double wordsWide(const char* s);
static void picture() {
  double x = 0, y = 0; for (int i = 0; i < APB.faces.n; i++) { Face& f = APB.faces.p[i]; double w = 0; for (int k = f.a; k < f.a + f.n; k++) w += hi(0.9, (APB.panels.p[k].wide = wordsWide(APB.panels.p[k].s)) / PX + 0.5); const double wp = __builtin_ceil(w * PX) + 4;
    if (x + wp > PIC_W) { x = 0; y += PX + 4; } f.x = x + 2; f.y = y + 2; x += wp; double px = f.x; for (int k = f.a; k < f.a + f.n; k++) { Panel& p = APB.panels.p[k]; p.x = px; p.y = f.y; p.w = hi(0.9 * PX, p.wide + 0.5 * PX); px += p.w; } f.w = (px - f.x) / PX; }
  APB.picH = 64; while (APB.picH < y + PX + 4) APB.picH *= 2;
}
// a sign's front (s 1) or back (-1)
static void face(const Sign& S, int which, double s, double y) {
  const Face& f = APB.faces.p[which]; const double H = S.h ? S.h : SIGN_H, hw = f.w * H / 2, zf = s * (S.wall ? 0.04 : 0.16), cs = fcos(S.yaw), sn = fsin(S.yaw), u0 = f.x / PIC_W, v0 = 1 - (f.y + PX) / APB.picH, u1 = (f.x + f.w * PX) / PIC_W, v1 = 1 - f.y / APB.picH;
  const double c[4][4] = {{-hw * s, 0, u0, v0}, {hw * s, 0, u1, v0}, {hw * s, H, u1, v1}, {-hw * s, H, u0, v1}}; static const int T[6] = {0, 1, 2, 0, 2, 3};
  for (int i : T) { put(APB.face, S.x + c[i][0] * cs + zf * sn, y + S.base + c[i][1], S.z - c[i][0] * sn + zf * cs, c[i][2], c[i][3]); APB.face.nor.push(s * sn); APB.face.nor.push(0); APB.face.nor.push(s * cs); }
}

// a level rectangle, four corners (triangles 0 2 1, 2 3 1), v running to -z, or to +z when turned
static void slab(Flat& F, double x, double y, double z, double w, double h, bool turned) {
  const double k = turned ? -1 : 1; for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) { put(F, x + k * (i ? w : -w) / 2, y, z + k * (j ? h : -h) / 2, i, 1 - j); F.nor.push(0); F.nor.push(1); F.nor.push(0); }
}
// the runways' shoulders (7.5 m each side) and blast pads (the 30 m overruns)
static void shoulders(const Strip& F) { if (F.real) return;
  for (int r = 0; r < F.nRw; r++) { const double* R = F.rw + r * 3; for (int s = -1; s <= 1; s += 2) slab(APB.edge, R[0] + s * (R[2] / 2 + 3.75), F.y, 0, 7.5, F.rwyLen + 60, false); for (int s = -1; s <= 1; s += 2) slab(APB.blast, R[0], F.y, s * (F.rwyLen / 2 + 15), R[2], 30, s < 0); }
}

// ---- the ground: the perimeter fence, chain-link on posts every 4 m that follow the ground, none over water or cliffs; the gate; the road from the terminal's kerb out to it
static void fence(const Strip& F, bool gate) {
  using namespace plan; constexpr double cx = CORNER_X + FENCE_OUT, cz = CORNER_Z + FENCE_OUT, H = 2.2, C[7][2] = {{FX0, FZ}, {cx, FZ}, {cx, cz}, {FX1, cz}, {FX1, -FZ}, {FX0, -FZ}, {FX0, FZ}}; // (round what is inside it: the south-east corner left out)
  const double y = F.y, wl = F.water + 0.3; double u = 0; Flat& M = APB.chain;
  for (int e = 0; e < 6; e++) { const double ax = C[e][0], az = C[e][1], bx = C[e + 1][0], bz = C[e + 1][1], L = hyp2(bx - ax, bz - az), n = jround(L / 4);
    for (int k = 0; k < n; k++) {
      const double x0 = ax + (bx - ax) * k / n, z0 = az + (bz - az) * k / n, x1 = ax + (bx - ax) * (k + 1) / n, z1 = az + (bz - az) * (k + 1) / n, g0 = gridAt(x0, z0), g1 = gridAt(x1, z1), du = L / n / 2;
      const bool open = gate && ax == FX1 && bx == FX1 && ab((z0 + z1) / 2 - GATE_Z) < GATE_HALF; if (open || g0 < wl || g1 < wl || ab(g1 - g0) > 3) { u += du; continue; } // (open: the east side, at the road)
      box(x0, g0 - y - 0.3, z0, 0.09, H + 0.4, 0.09, PLAIN, 0x8a8e90); if (k == n - 1) box(x1, g1 - y - 0.3, z1, 0.09, H + 0.4, 0.09, PLAIN, 0x8a8e90);
      const double w = u + du; put(M, x0, g0, z0, u, 0); put(M, x1, g1, z1, w, 0); put(M, x1, g1 + H, z1, w, 1); put(M, x0, g0, z0, u, 0); put(M, x1, g1 + H, z1, w, 1); put(M, x0, g0 + H, z0, u, 1); u = w;
      const double s[4] = {x0, z0, x1, z1}; for (double v : s) APB.segs.push(v);
    } }
  normals(M); if (!gate) return; /* the gate's posts, and it pulled open beside the road */
  for (int s = -1; s <= 1; s += 2) box(FX1, gridAt(FX1, GATE_Z + s * GATE_HALF) - y - 0.3, GATE_Z + s * GATE_HALF, 0.3, H + 0.9, 0.3, PLAIN, 0xc8282e);
  box(FX1 + 0.4, gridAt(FX1, GATE_Z + GATE_HALF + 6) - y + 0.15, GATE_Z + GATE_HALF + 6, 0.08, 1.6, 12, RAIL_IRON, 0x9a9ea4);
}
// a stretch of chain-link from (x0, z0) to (x1, z1) on posts, u: how far along the fence it is
static void link(const Strip& F, double x0, double z0, double x1, double z1, double& u, bool last) {
  constexpr double H = 2.2; Flat& M = APB.chain; const double y = F.y, wl = F.water + 0.3, g0 = gridAt(x0, z0), g1 = gridAt(x1, z1), w = u + hyp2(x1 - x0, z1 - z0) / 2; if (g0 < wl || g1 < wl || ab(g1 - g0) > 3 || plan::onPaved(plan::own(F.real), x0, z0) || plan::onPaved(plan::own(F.real), x1, z1)) { u = w; return; } /* (open where paving goes through) */
  box(x0, g0 - y - 0.3, z0, 0.09, H + 0.4, 0.09, PLAIN, 0x8a8e90); if (last) box(x1, g1 - y - 0.3, z1, 0.09, H + 0.4, 0.09, PLAIN, 0x8a8e90);
  put(M, x0, g0, z0, u, 0); put(M, x1, g1, z1, w, 0); put(M, x1, g1 + H, z1, w, 1); put(M, x0, g0, z0, u, 0); put(M, x1, g1 + H, z1, w, 1); put(M, x0, g0 + H, z0, u, 1); u = w; const double s[4] = {x0, z0, x1, z1}; for (double v : s) APB.segs.push(v);
}
// a real airport's fence, as it runs (its posts 5 m apart)
static void around(const Strip& F, const Own& O) {
  const float* p = O.fence.p; for (int k = 0; k < O.nRuns; k++) { double u = 0; const int m = (int)O.runs[k]; for (int i = 0; i + 1 < m; i++) { const float* q = p + i * 2; const int n = (int)hi(1, jround(hyp2(q[2] - q[0], q[3] - q[1]) / 5)); for (int j = 0; j < n; j++) { const double a = (double)j / n, b = (double)(j + 1) / n; link(F, q[0] + (q[2] - q[0]) * a, q[1] + (q[3] - q[1]) * a, q[0] + (q[2] - q[0]) * b, q[1] + (q[3] - q[1]) * b, u, i + 2 == m && j + 1 == n); } } p += m * 2; }
  normals(APB.chain);
}
// what it brings of its own, kept: the paving and the lines, level at its height; its lamps
static void level(Flat& F, const List* L, double y) { for (int i = 0; i + 1 < L[0].n; i += 2) { put(F, L[0].p[i], y, L[0].p[i + 1], L[1].p[i], L[1].p[i + 1]); F.nor.push(0); F.nor.push(1); F.nor.push(0); } }
static void kept(const Own& O) {
  Airport& H = APB; const double y = plan::own(O.real).y; for (int k = 0; k < Own::KINDS; k++) level(H.paved[k], O.paved[k], y); level(H.lines, O.lines, y); for (int i = 0; i < O.blue.n; i++) H.blue.push(O.blue.p[i]); for (int i = 0; i < O.green.n; i++) H.green.push(O.green.p[i]);
}
// (the road network's surface: uv metres across, + hw on the north side, so that its markings run as the network's do, and along; more: half its width, its markings, a seed)
static void road(double style) {
  using namespace plan; constexpr double hw = ROAD_W / 2, x1 = GATE_X + 6, z = GATE_Z; Flat& M = APB.road;
  for (double x = ROAD_X0; x < x1; x += 8) { const double xb = lo(x1, x + 8), a = gridAt(x, z) + 0.06, b = gridAt(xb, z) + 0.06, da = x - ROAD_X0, db = xb - ROAD_X0;
    put(M, x, a, z - hw, hw, da); put(M, xb, b, z + hw, -hw, db); put(M, xb, b, z - hw, hw, db); put(M, x, a, z - hw, hw, da); put(M, x, a, z + hw, -hw, da); put(M, xb, b, z + hw, -hw, db);
    for (int k = 0; k < 6; k++) { M.more.push(hw); M.more.push(style); M.more.push(41); } APB.way.push(x); APB.way.push(z); }
  APB.way.push(x1); APB.way.push(z); normals(M);
}

// ---- the furniture
static void lampAt(double x, double y, double z, int hex) { const double c[3] = {vil::LINF[hex >> 16 & 255], vil::LINF[hex >> 8 & 255], vil::LINF[hex & 255]}; sites::lamp(x, y, z, c); }
static void solid(double x, double z, double hx, double hz) { const double s[4] = {x, z, hx, hz}; for (double v : s) APB.solids.push(v); }
// a light: a short yellow stem that breaks off, and a glass head of the light's colour
static void fixture(double x, double z, int head, double h = 0.36) { cyl(x, z, -0.05, h - 0.12, 0.05, 0.05, 5, PLAIN, 0xd8b020); cyl(x, z, h - 0.12, h, 0.11, 0.09, 6, PLAIN, head, true); }
static void furniture(const Strip& F) {
  const double y = F.y; using namespace plan; Mesh& M = SITEB.SM; const auto lie = [&](const Way& R) { M.frame(R.x, y, R.z, R.c, R.s); }; const auto home = [&] { M.frame(0, y, 0, 1, 0); };
  for (int r = 0; r < F.nRw; r++) { const Way& R = F.way[r]; const double W = R.wide, HALF = R.len / 2; lie(R);
    for (double z = -HALF; z <= HALF + 0.1; z += 60) for (int s = -1; s <= 1; s += 2) if (!F.real || !F.onRunway(R.X(s * (W / 2 + 1), z), R.Z(s * (W / 2 + 1), z), 0, r)) fixture(s * (W / 2 + 1), z, 0xf4ecd0);
    for (double x = -W / 2; x <= W / 2 + 0.1; x += 4) for (int s = -1; s <= 1; s += 2) fixture(x, s * (HALF + 2), 0xc8e0c0, 0.3); /* (the threshold's bar and the end's) */ }
  home(); const double W = F.wide, HALF = F.half;
  /* the taxiway's edge (blue), on the runway side only: the east edge is the apron's; and the connectors' */
  if (F.real) { const Row<float>& B = APB.blue; for (int i = 0; i + 1 < B.n; i += 2) { const double x = B.p[i], z = B.p[i + 1]; cyl(x, z, -0.05, 0.36, 0.1, 0.09, 4, PLAIN, 0x5a86e0, true); } }
  else for (double z = -HALF; z <= HALF; z += 40) if (!(ab(z - CONNECT[0]) < 16 || ab(z - CONNECT[1]) < 16 || ab(z - CONNECT[2]) < 16)) fixture(TAXI_X0, z, 0x5a86e0);
  if (!F.real) for (double c : CONNECT) for (int s = -1; s <= 1; s += 2) for (double x = W / 2 + 8; x < TAXI_X0; x += 14) fixture(x, c + s * 12, 0x5a86e0);
  /* the approach lights: ten rows of five lamps on crossbars, every 30 m out from each 36 threshold, the ninth (~285 m) a wide one. Level with the runway unless the ground rises above them */
  /* (a real one's: both ends of each, on piers where it is water, no row where it is the town's) */
  for (int e = 0; e < F.nRw * (F.real ? 2 : 1); e++) for (int j = 1; j <= ALS_ROWS; j++) { const int k = F.real ? ALS_ROWS + 1 - j : j;
    Way R = F.way[F.real ? e / 2 : e]; if (F.real && e % 2) { R.c = -R.c; R.s = -R.s; } const double rx = 0, z = R.len / 2 + ALS_START + k * ALS_STEP; const bool wide = k == ALS_WIDE; const double half = wide ? 15 : 8; const auto g = [&](double u) { return F.ground(R.X(u, z), R.Z(u, z)); }; const double a = g(-half), b = g(0), c = g(half); bool wet = false;
    if (F.real) { const double X = R.X(0, z), Z = R.Z(0, z); wet = F.wet(X, Z) && F.wet(R.X(-half, z), R.Z(-half, z)) && F.wet(R.X(half, z), R.Z(half, z)); const bool on = wet || F.free(X, Z); APB.rabbit.push((float)X); APB.rabbit.push((float)(on ? y + 1.6 : -500)); APB.rabbit.push((float)Z); if (!on) continue; }
    const double ly = hi(y + 0.9 + k * 0.15, hi(hi(a, b), c) + 0.7) - y, foot = lo(lo(a, b), c) - y - (wet ? 4 : 0.4); lie(R);
    for (int p = wide ? -12 : 0; p <= (wide ? 12 : 0); p += 12) box(rx + p, foot, z, 0.32, ly - foot - 0.1, 0.32, PLAIN, 0xe4e0d4);
    box(rx, ly - 0.24, z, half * 2 + 0.5, 0.24, 0.24, PLAIN, 0xd0d2d4);
    for (double x = -half; x <= half + 0.1; x += wide ? 2.5 : 4) { box(rx + x, ly - 0.04, z, 0.5, 0.36, 0.42, PLAIN, 0xf0f0ea); lampAt(R.X(x, z), y + ly + 0.1, R.Z(x, z), 0xffffff); }
    solid(R.X(0, z), R.Z(0, z), ab(R.c) * half + ab(R.s) * 0.3, ab(R.c) * 0.3 + ab(R.s) * half); home();
  }
  /* the PAPI's housings: four boxes on short legs, their lenses towards the approach (their glow is World.papi's) */
  lie(F.way[0]); for (int k = 0; k < 4; k++) { const double x = -F.way[0].wide / 2 - 12 - k * 9, z = F.way[0].len / 2 - 300; box(x - 0.5, -0.05, z, 0.12, 0.6, 0.12, PLAIN, 0xd8b020); box(x + 0.5, -0.05, z, 0.12, 0.6, 0.12, PLAIN, 0xd8b020); box(x, 0.5, z + 0.2, 1.5, 0.8, 1.1, PLAIN, 0x3a3c40); box(x, 0.62, z + 0.78, 1.2, 0.5, 0.06, PLAIN, 0x141416); } home();
  /* the instrument landing: a localizer's array past each runway's far end, a glideslope's mast with three antennas beside the touchdown zone, 80 m left of the centreline (clear of the PAPI) */
  if (!F.real) for (int r = 0; r < F.nRw; r++) { const double rx = F.rw[r * 3], z = -HALF - LOC_Z, g = F.ground(rx, z) - y;
    box(rx, g - 0.3, z, 26, 0.3 + 0.3, 2, CONCRETE, 0xb8b4ac); for (double x = -12; x <= 12.1; x += 4) box(rx + x, g, z, 0.14, 2.4, 0.14, METAL, 0xb8bcc0); box(rx, g + 2.4, z, 25, 0.16, 0.16, METAL, 0xb8bcc0);
    for (double x = -12; x <= 12.1; x += 1.85) { box(rx + x, g + 2.55, z, 0.07, 1.1, 0.07, PLAIN, 0xe8e8e8); box(rx + x, g + 3.1, z, 0.9, 0.06, 0.06, PLAIN, 0xe8e8e8); }
    box(rx + 18, g, z + 6, 3, 2.6, 2.4, METAL, 0xe4e0d6, SEAM, 0x9a9ea4); lampAt(rx - 12.5, y + g + 3.4, z, 0xff3020); lampAt(rx + 12.5, y + g + 3.4, z, 0xff3020); solid(rx + 3, z, 16, 7);
    const double gx = rx - 80, gz = HALF - 260, gg = F.ground(gx, gz) - y; box(gx, gg - 0.2, gz, 1.2, 14.2, 1.2, RAIL_IRON, 0xc8282e); box(gx, gg + 4.5, gz + 0.8, 1.4, 0.5, 0.5, PLAIN, 0xe8e8e8); box(gx, gg + 8, gz + 0.8, 1.4, 0.5, 0.5, PLAIN, 0xe8e8e8); box(gx, gg + 11.5, gz + 0.8, 1.4, 0.5, 0.5, PLAIN, 0xe8e8e8);
    box(gx + 4, gg, gz, 2.6, 2.4, 2.2, METAL, 0xe4e0d6, SEAM, 0x9a9ea4); lampAt(gx, y + gg + 14.4, gz, 0xff3020); solid(gx + 2, gz, 4, 1.5);
  }
}
// the signs' frames, legs and faces, on the ground there (on a wall: the building is their frame)
static void frames(const Strip& F) {
  Mesh& M = SITEB.SM; for (int i = 0; i < APB.signs.n; i++) { Sign& S = APB.signs.p[i];
    if (!S.wall) { const double w = hi(APB.faces.p[S.front].w, S.back >= 0 ? APB.faces.p[S.back].w : 0), cs = fcos(S.yaw), sn = fsin(S.yaw); S.base = F.ground(S.x, S.z) - F.y + 0.45; M.frame(S.x, F.y, S.z, cs, sn);
      box(0, S.base - 0.06, 0, w + 0.16, SIGN_H + 0.12, 0.3, PLAIN, 0x3a3c40); box(-w / 2 + 0.3, S.base - 0.5, 0, 0.1, 0.5, 0.1, PLAIN, 0xd8b020); box(w / 2 - 0.3, S.base - 0.5, 0, 0.1, 0.5, 0.1, PLAIN, 0xd8b020); solid(S.x, S.z, ab(cs) * w / 2 + 0.2, ab(sn) * w / 2 + 0.2); }
    face(S, S.front, 1, F.y); if (S.back >= 0) face(S, S.back, -1, F.y); }
  M.frame(0, F.y, 0, 1, 0);
}
// d: the runway's height, the water's, the runways' length, whether there is a gate, how its road is marked, the runways (n; x, length, width each)
static Strip field(const double* d, int real) { Strip F; F.y = d[0]; F.water = d[1]; F.rwyLen = d[2]; F.nRw = (int)d[5]; F.rw = d + 6; F.half = F.rw[1] / 2; F.wide = F.rw[2]; F.real = real; for (int r = 0; r < F.nRw && r < 4; r++) F.way[r] = {F.rw[r * 3], 0, F.rw[r * 3 + 1], F.rw[r * 3 + 2], 1, 0};
  if (real) for (int r = 0; r < F.nRw; r++) { const plan::Way& w = plan::own(real).run[r]; const double a = w.turn * 3.141592653589793 / 180; F.way[r] = {w.x, w.z, w.len, w.width, fcos(a), fsin(a)}; } return F; }
}
// The airport, in one call. d: airport::field's, then where the radar's aerial is, the beacon, the name board and its size, all from the runway's height, and the light masts' lamps (n; places, colours); text: each runway's two names, then
// the words of the other signs' panels (the terminal's), then the name board's, each ended with a 0. more: those signs (nMore; x, z, angle, how far up its foot is, its height, whether on a wall, panels in front, behind, then
// each panel's kind). shapes: the buildings', near and far, and the radar's. own: a real one's own things, its field as airportPlan.h has it (d[4]: which way its name board looks); 0: the plan every other place has. Out: the near mesh (8 numbers as sites::done's), its far stand-in (8), then where and how many numbers: the lamps' places, colours; the corners, normals, uv
// of the shoulders, the blast pads, the fence, the road, the signs' faces; the road's marks; the fence's pieces (x, z, x, z), the solids (x, z, half sizes), the road's middle (x, z); the picture's height; how many signs; the airport
EX(apBuild) uptr* apBuild(airport::Airport* where, const double* d, const char* text, const double* more, int nMore, const sites::Stored* shapes, const airport::Own* own) {
  using namespace airport; BUILT = where; Airport& H = APB; sites::begin(0); Strip F = field(d, own ? own->real : 0); H.real = F.real; H.nMore = 0; H.blue.n = H.green.n = H.rabbit.n = 0; for (Flat& f : H.paved) empty(f); empty(H.lines); for (int r = 0; r < 4 && r < F.nRw; r++) H.way_[r] = F.way[r]; if (own) kept(*own); H.panels.n = H.faces.n = H.signs.n = 0; const auto next = [&] { /* (volatile: or the compiler makes it a call to strlen, which there is none of) */ const char* s = text; const volatile char* e = text; while (*e++) {} text = (const char*)e; return s; };
  const auto copy = [](char* o, int n, const char* s) { int k = 0; for (; k < n - 1 && s[k]; k++) { o[k] = s[k]; __asm__ volatile(""); } o[k] = 0; };
  H.y = F.y; H.len = F.rwyLen; H.wide = F.wide; H.nRw = F.nRw < 4 ? F.nRw : 4; for (int r = 0; r < F.nRw; r++) { const char *a = next(), *b = next(); if (r < 4) { F.name[r] = a; F.back[r] = b; H.at[r] = F.rw[r * 3]; copy(H.ends[r][0], 4, a); copy(H.ends[r][1], 4, b); } } signs(F);
  for (; nMore--; ) { Sign S{more[0], more[1], more[2], more[3], more[4], more[5] != 0, -1, -1}; const int a = (int)more[6], b = (int)more[7]; more += 8; { Words w; for (int k = 0; k < a; k++) w.say((int)*more++, next()); S.front = w; } if (b) { Words w; for (int k = 0; k < b; k++) w.say((int)*more++, next()); S.back = w; } H.signs.push(S); }
  copy(H.title, 96, next()); { const double* q = d + 6 + F.nRw * 3; memcpy(H.turns, q, 24); memcpy(H.beacon, q + 3, 24); memcpy(H.board, q + 6, 40); H.board[5] = own ? d[4] : -3.141592653589793 / 2; H.turns[1] += F.y; H.beacon[1] += F.y; H.board[1] += F.y; const int n = (int)q[11]; q += 12; H.mastP.n = H.mastC.n = 0; for (int k = 0; k < n * 3; k++) { H.mastP.push((float)(q[k] + (k % 3 == 1 ? F.y : 0))); H.mastC.push((float)q[n * 3 + k]); } }
  Mesh &A = SITEB.SM, &B = H.far; B.clear(); B.lyOff = 0; B.seed = 0; Flat* all[5] = {&H.edge, &H.blast, &H.chain, &H.road, &H.face}; for (Flat* f : all) empty(*f); H.segs.n = H.solids.n = H.way.n = 0; H.radar.clear(); H.radar.frame(0, 0, 0, 1, 0); sites::append(H.radar, shapes[2]);
  A.frame(0, F.y, 0, 1, 0); B.frame(0, F.y, 0, 1, 0); if (shapes[0].n) sites::append(A, shapes[0]); sites::append(B, shapes[1]); if (own) for (int k = 0; k < own->nMore; k++) { Mesh& M = H.more[k]; M.clear(); M.lyOff = 0; M.seed = 0; M.frame(0, F.y, 0, 1, 0); sites::append(M, own->more[k]); H.nMore = k + 1; } shoulders(F); if (own) around(F, *own); else fence(F, d[3] != 0); if (d[3]) road(d[4]); A.seed = 11; picture(); furniture(F); frames(F);
  { u8 t[sizeof(Mesh)]; memcpy(t, (void*)&H.near, sizeof t); memcpy((void*)&H.near, (void*)&A, sizeof t); memcpy((void*)&A, t, sizeof t); Row<float>* L[2][2] = {{&H.lampP, &SITEB.lampP}, {&H.lampC, &SITEB.lampC}}; for (auto& q : L) { const Row<float> w = *q[0]; *q[0] = *q[1]; *q[1] = w; } } sites::rid(sites::theSite().s); // (it is the airport's now)
  uptr* o = H.OUT; const Mesh* M[2] = {&H.near, &B}; for (const Mesh* m : M) { const uptr v[8] = {(uptr)m->pos, (uptr)m->nor, (uptr)m->uv, (uptr)m->col, (uptr)m->atl, (uptr)m->idx, m->n, m->ni}; for (uptr x : v) *o++ = x; }
  *o++ = (uptr)H.lampP.p; *o++ = (uptr)H.lampC.p; *o++ = H.lampP.n; for (const Flat* f : all) { *o++ = (uptr)f->pos.p; *o++ = (uptr)f->nor.p; *o++ = (uptr)f->uv.p; *o++ = f->pos.n / 3; }
  *o++ = (uptr)H.road.more.p; const Row<double>* L[3] = {&H.segs, &H.solids, &H.way}; for (const Row<double>* l : L) { *o++ = (uptr)l->p; *o++ = l->n; } *o++ = (uptr)H.picH; *o++ = H.signs.n; *o++ = (uptr)&H;
  return H.OUT;
}
// the parked planes' stand-ins (src/farLod.js prism), in one mesh: n planes, each where it stands (x, y, z, angle), how many faces, then each its colour, its corners (3 or 4) and they
EX(apParked) void apParked(airport::Airport* H, int n, const double* d) {
  using namespace airport; Mesh& M = H->planes; M.clear(); M.lyOff = 0; M.seed = 0; double at[3] = {0, 0, 0};
  for (int k = 0; k < n; k++) { M.frame(d[0], d[1], d[2], fcos(d[3]), fsin(d[3])); for (int e = 0; e < 3; e++) at[e] += d[e]; int f = (int)d[4]; d += 5; for (; f--; ) { const int col = (int)d[0], c = (int)d[1]; airport::P3 p[4]; for (int i = 0; i < c; i++) p[i] = {d[2 + i * 3], d[3 + i * 3], d[4 + i * 3]}; d += 2 + c * 3; static const double U3[6] = {0, 0, 1, 0, 0, 1}, U4[8] = {0, 0, 1, 0, 1, 1, 0, 1}; M.poly(p, c, c == 3 ? U3 : U4, TRIM, col); } }
  for (int e = 0; e < 3; e++) H->park[e] = at[e] / (n ? n : 1);
}
}
