// A cockpit's live panel (liveDisplays.js: what one is, and who draws its screens' pictures): its needles, cards, lamps and attitude balls as one mesh, moved
// here; its screens as one more, quads over the picture they are drawn on (kern/screens.h), side by side down it.
#pragma once
#include "fmath.h"
namespace build {
static const double TAU = 6.283185307179586;
static const PieceN& numsOf(const Piece& p) { return *(const PieceN*)(F.Q + p.at); }
static const BallN& ballOf(const Piece& p) { return *(const BallN*)(F.Q + p.at + sizeof(PieceN) / 8); }
static const ScreenN& numsOf(const Screen& s) { return *(const ScreenN*)(F.Q + s.at); }
// where a point of a piece's face stands (z: how far above it)
struct Face { const double* M; float* P; const float* sp; void at(int i, double x, double y) { const double z = sp[i * 3 + 2]; for (int c = 0; c < 3; c++) P[i * 3 + c] = M[12 + c] + M[c] * x + M[4 + c] * y + M[8 + c] * z; } };
static double springTo(double& x, double& v, double to, double w, double dt) { const double h = lo(dt, 0.1); v += (w * w * (to - x) - 2 * w * v) * h; return x + v * h; } // (critically damped: a needle settling, no overshoot)
// one layer of a ball: the disc of radius rr split by the line through (sx, sy) along (dx, dy), its sky's points from i0, its ground's from i0 + N
static void halves(Face& f, int N, int i0, double rr, double s0, double sx, double sy, double dx, double dy) {
  const double h2 = rr * rr - s0 * s0;
  if (h2 <= 0) { const int a = s0 > 0 ? i0 : i0 + N, b = s0 > 0 ? i0 + N : i0; for (int k = 0; k < N; k++) { const double an = k ? double(k - 1) / (N - 2) * TAU : 0; f.at(a + k, k ? fcos(an) * rr : 0, k ? fsin(an) * rr : 0); f.at(b + k, 0, 0); } return; } // (the line misses it)
  const double h = sq(h2), e1x = sx - dx * h, e1y = sy - dy * h, e2x = sx + dx * h, e2y = sy + dy * h, a1 = jatan2(e1y, e1x), a2 = jatan2(e2y, e2x);
  double span = a1 - a2; while (span < 0) span += TAU; while (span > TAU) span -= TAU;
  for (int g = 0; g < 2; g++) { const int j = i0 + g * N; const double from = g ? a1 : a2, sp = g ? TAU - span : span; f.at(j, sx, sy); for (int k = 1; k < N; k++) { const double an = from + sp * (double(k - 1) / (N - 2)); f.at(j + k, fcos(an) * rr, fsin(an) * rr); } }
}
static void roll(Face& f, const BallN& b, const double* bars, double damp, Moves& m, double pitch, double bank, double dt) {
  if (dt > 1) { m.p = pitch; m.r = bank; m.vp = m.vr = 0; } else { m.p = springTo(m.p, m.vp, pitch, damp, dt); if (ab(bank - m.r) > TAU / 2) m.r += TAU * fl((bank - m.r) / TAU + 0.5); m.r = springTo(m.r, m.vr, bank, damp, dt); }
  const double r = b.r, dx = fcos(m.r), dy = fsin(m.r), nx = -dy, ny = dx, away = hi(-r * 1.6, lo(r * 1.6, m.p * b.k)), sx = -nx * away, sy = -ny * away; const int N = (int)b.N; // (the horizon's way, against the bank, and its up)
  halves(f, N, (int)b.L0, b.ring, 0, 0, 0, dx, dy); halves(f, N, (int)b.L1, r, away, sx, sy, dx, dy);
  for (int q = 0; q < (int)b.bars; q++) { const int i = (int)bars[q * 3]; const double deg = bars[q * 3 + 1], c = deg * (TAU / 2) / 180 * b.k, cx = sx + nx * c, cy = sy + ny * c, half = deg == 0 ? sq(hi(0.0, r * r - away * away)) : bars[q * 3 + 2] * r, th = deg == 0 ? r * 0.035 : r * 0.022;
    if (!(deg == 0 ? ab(away) < r : sq(cx * cx + cy * cy) + half < r * 0.96)) { for (int k = 0; k < 4; k++) f.at(i + k, 0, 0); continue; } // (a pitch line that would leave the ball)
    const double ax = dx * half, ay = dy * half, bx = nx * th / 2, by = ny * th / 2; f.at(i, cx - ax - bx, cy - ay - by); f.at(i + 1, cx + ax - bx, cy + ay - by); f.at(i + 2, cx + ax + bx, cy + ay + by); f.at(i + 3, cx - ax + bx, cy - ay + by); }
  const double pr = b.ring * 0.97, pw = r * 0.09; const int t = (int)b.ptr; f.at(t, nx * (r * 1.04), ny * (r * 1.04)); f.at(t + 1, nx * pr + dx * pw, ny * pr + dy * pw); f.at(t + 2, nx * pr - dx * pw, ny * pr - dy * pw);
}
// a frame of panel L's needles into P, its mesh's points (S: the signals, in liveDisplays.js REST's order; pitch, bank: which of them; snap: straight there)
static int SIG_PITCH = 0, SIG_ROLL = 0;
static void needles(const Panel& w, Moves* m, float* P, const double* S, double dt, bool snap) {
  for (int k = 0, v0 = 0; k < w.items; k++) { const Piece& it = F.I[w.item + k]; const PieceN& n = numsOf(it); Moves& o = m[k]; const int nv = F.A[it.pos].n / 3; Face f = {n.M, P + v0 * 3, (const float*)F.open[it.pos]}; v0 += nv;
    if (it.kind & 2) { roll(f, ballOf(it), (const double*)(&ballOf(it) + 1), n.damp, o, S[SIG_PITCH], S[SIG_ROLL], snap ? 1e3 : dt); continue; }
    const bool moves = it.follows == 2 || (it.follows == 1 && n.value != 0); if (o.done && !moves) continue; double a = 0, K = 1;
    if (moves) { const double to = it.follows == 1 ? n.value : S[it.signal]; if (snap || !o.set || !n.damp) { o.x = to; o.vx = 0; o.set = 1; } else { double t = to; if (it.kind & 1) { const double d = to - o.x; t = o.x + d - TAU * fl((d + TAU / 2) / TAU); } o.x = springTo(o.x, o.vx, t, n.damp, dt); }
      if (it.turns == 2) K = o.x ? 1 : 0; else a = n.turn[2] + (n.turn[3] - n.turn[2]) * hi(n.turn[4], lo(n.turn[5], (o.x - n.turn[0]) / (n.turn[1] - n.turn[0]))); }
    const double c = fcos(-a) * K, s = fsin(-a) * K; for (int i = 0; i < nv; i++) { const double x = f.sp[i * 3], y = f.sp[i * 3 + 1]; f.at(i, n.pivot[0] + c * x - s * y, n.pivot[1] + s * x + c * y); } o.done = 1; }
}
static const double* REST = 0; // (every signal at rest: an engine off, standing still, level, heading north)
static int needleShape(Vehicle& V, const Panel& w, Moves* m) {
  int nv = 0, ni = 0; for (int k = 0; k < w.items; k++) { nv += F.A[F.I[w.item + k].pos].n / 3; ni += F.A[F.I[w.item + k].ix].n; }
  const int s = shapeNew(V, nv, ni, 1 << S_POS | 1 << S_NOR | 1 << S_COL | 1 << S_UV | 1 << S_UV1); memset((void*)V.S.p[s].a[S_UV1], 0, nv * 8); Shp& o = V.S.p[s]; u16* X = (u16*)o.ix;
  for (int k = 0, v = 0; k < w.items; k++) { const Piece& it = F.I[w.item + k]; const PieceN& n = numsOf(it); const int c = F.A[it.pos].n / 3, nx = F.A[it.ix].n; double z[3] = {n.M[8], n.M[9], n.M[10]}, l = sq(z[0] * z[0] + z[1] * z[1] + z[2] * z[2]); if (!l) l = 1;
    for (int i = v; i < v + c; i++) for (int q = 0; q < 3; q++) ((float*)o.a[S_NOR])[i * 3 + q] = z[q] * (1 / l); memcpy((float*)o.a[S_COL] + v * 3, F.open[it.col], c * 12); memcpy((float*)o.a[S_UV] + v * 2, F.open[it.uv], c * 8);
    const u16* x = (const u16*)F.open[it.ix]; for (int i = 0; i < nx; i++) *X++ = x[i] + v; v += c; }
  needles(w, m, (float*)o.a[S_POS], REST, 0, true); return s;
}
// the picture a panel's screens share: how wide and tall, and how far down it screen k's picture is
struct Canvas { int w, h; }; static Canvas canvasOf(const Panel& w, i32* down = 0) { Canvas c = {0, 0}; for (int k = 0; k < w.screens; k++) { const Screen& s = F.V[w.screen + k]; if (s.same >= 0) continue; if (down) down[k] = c.h; c.w = c.w > s.px ? c.w : s.px; c.h += s.py; } if (down) for (int k = 0; k < w.screens; k++) if (F.V[w.screen + k].same >= 0) down[k] = down[F.V[w.screen + k].same]; return c; }
static int screenShape(Vehicle& V, const Panel& w) {
  int nv = 0, ni = 0; for (int k = 0; k < w.screens; k++) { const bool r = F.V[w.screen + k].round; nv += r ? 30 : 4; ni += r ? 84 : 6; }
  const int out = shapeNew(V, nv, ni, 1 << S_POS | 1 << S_NOR | 1 << S_UV | 1 << S_UV1); memset((void*)V.S.p[out].a[S_UV1], 0, nv * 8); Shp& o = V.S.p[out]; u16* X = (u16*)o.ix; i32* down = anew<i32>(w.screens); const Canvas cv = canvasOf(w, down);
  for (int k = 0, v = 0; k < w.screens; k++) { const Screen& s = F.V[w.screen + k]; const ScreenN& n = numsOf(s); const Screen& r = s.same >= 0 ? F.V[w.screen + s.same] : s; const int c = s.round ? 30 : 4; double N[9]; painting::normals(n.M, N);
    for (int i = 0; i < c; i++) { double x, y, a = 0, b = 0; if (s.round) { const double R = n.w / 2, t = double(i - 1) / 28 * TAU; x = i ? R * fcos(t) : 0; y = i ? R * fsin(t) : 0; a = i ? (float)((x / R + 1) / 2) : 0.5; b = i ? (float)((y / R + 1) / 2) : 0.5; } else { a = i & 1; b = i < 2; x = i & 1 ? n.w / 2 : -n.w / 2; y = i < 2 ? n.h / 2 : -n.h / 2; }
      const double p[3] = {(float)x, (float)y, (float)n.z}; double q[3], l = 0; float* P = (float*)o.a[S_POS] + (v + i) * 3; for (int g = 0; g < 3; g++) { P[g] = n.M[g] * p[0] + n.M[4 + g] * p[1] + n.M[8 + g] * p[2] + n.M[12 + g]; q[g] = N[6 + g]; l += q[g] * q[g]; } l = sq(l); if (!l) l = 1; for (int g = 0; g < 3; g++) ((float*)o.a[S_NOR])[(v + i) * 3 + g] = q[g] * (1 / l);
      float* U = (float*)o.a[S_UV] + (v + i) * 2; U[0] = a * r.px / cv.w; U[1] = (down[k] + (1 - b) * r.py) / cv.h; }
    if (s.round) for (int i = 1; i <= 28; i++) { *X++ = v + i; *X++ = v + i + 1; *X++ = v; } else { static const u8 T[6] = {0, 2, 1, 2, 3, 1}; for (int i = 0; i < 6; i++) *X++ = v + T[i]; } v += c; }
  return out;
}
// node i is what panel w draws: 0 its needles, 1 its screens, 2 a head-up display (its glass: the stored shape)
static void liveOn(Vehicle& V, int i, int w, int what, int first) {
  int k = 0; while (k < V.L.n && !(V.L.p[k].panel == w && V.L.p[k].from == first)) k++;
  if (k == V.L.n) { Live& n = V.L.add(); n.panel = w; n.from = first; n.node[0] = n.node[1] = n.node[2] = -1; n.at = 0; const int b = (F.W[w].items + 1) * sizeof(Moves); n.m = (Moves*)halloc(b); memset(n.m, 0, b); }
  Live& l = V.L.p[k]; l.node[what] = i; if (what == 2) return; const int s = what ? screenShape(V, F.W[w]) : needleShape(V, F.W[w], l.m); V.N.p[i].shape = s; if (!what) l.at = V.S.p[s].a[S_POS];
}
}
// the signals at rest, n of them (liveDisplays.js REST), and which are the nose's angle and the bank
EX(liveRest) void liveRest(const double* S, int n, int pitch, int bank) { double* p = (double*)halloc(n * 8); memcpy(p, S, n * 8); build::REST = p; build::SIG_PITCH = pitch; build::SIG_ROLL = bank; }
// a frame of a vehicle's needles: S the signals now. A mesh that lost points since (another part's cabin) is left as it is; one lit since (cabinlit.h vehicleLit) is another shape on the same points
EX(liveStep) void liveStep(build::Vehicle* V, const double* S, double dt) { using namespace build; for (int k = 0; k < V->L.n; k++) { const Live& l = V->L.p[k]; const Panel& w = F.W[l.panel]; if (l.node[0] < 0 || !w.items) continue; Shp& s = V->S.p[V->N.p[l.node[0]].shape]; int nv = 0; for (int i = 0; i < w.items; i++) nv += F.A[F.I[w.item + i].pos].n / 3; if (s.nv != nv || s.a[S_POS] != l.at) continue; needles(w, l.m, (float*)s.a[S_POS], S, dt, false); s.ver++; } }
