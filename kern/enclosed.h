// What is round the listener, for the echo (speaker.cpp): a roof close overhead (a tunnel, an underpass) and walls on both sides (a street between buildings), looked at a few times a second.
// The walls are the buildings' upright boxes (solids.h), as they are kept: an irregular one's own boxes aren't worked out for this.
#pragma once
#include "cameras.h"
namespace game {
struct Enclosed {
  static constexpr int WAYS = 12; static constexpr double FAR_ = 45, EACH = 0.15; // (how many ways it looks, level, the first to the right; how far, m; how often, s)
  double next; float in, street, left, right;                                     // (in: 1 in a tunnel, half that under a low deck; street: 0 open .. 1 shut in; the nearest wall on each side, m, 0: none)
  void look(V3 e, double rx, double rz, double now) {
    if (now < next && now > next - 1) return; next = now + EACH; in = street = left = right = 0; if (MAP.on) in = squares::tunnel(e.x, e.z, e.y) ? 1 : Eye::covered(e.x, e.z, e.y) ? 0.5f : 0;
    const double l = hyp2(rx, rz); Solids* const S = HITS.town; if (!S || !S->count || l < 1e-6) return; rx /= l; rz /= l;
    static constexpr double C[WAYS] = {1, .8660254037844387, .5, 0, -.5, -.8660254037844387, -1, -.8660254037844387, -.5, 0, .5, .8660254037844387}; double d[WAYS]; for (double& x : d) x = FAR_;
    S->around(e.x, e.z, FAR_, [&](int, const Stand& b) {
      if (!b.on || b.low || e.y > b.y + b.h - 2 || e.y < b.y - 3) return; const double px = e.x - b.x, pz = e.z - b.z; if (hyp2(px, pz) > b.r + FAR_) return; const double u = px * b.ux + pz * b.uz, v = pz * b.ux - px * b.uz;
      for (int k = 0; k < WAYS; k++) {
        const double c = C[k], s = C[(k + 9) % WAYS], x = rx * c - rz * s, z = rx * s + rz * c, a[2] = {x * b.ux + z * b.uz, z * b.ux - x * b.uz}, p[2] = {u, v}, h[2] = {b.hl, b.hw}; double t0 = 0, t1 = d[k];
        for (int i = 0; i < 2; i++) { if (ab(a[i]) < 1e-9) { if (ab(p[i]) > h[i]) t1 = -1; continue; } const double m = -p[i] / a[i], w = h[i] / ab(a[i]); t0 = hi(t0, m - w); t1 = lo(t1, m + w); } if (t0 < t1) d[k] = t0;
      } });
    int n = 0; double r = FAR_, q = FAR_; for (int k = 0; k < WAYS; k++) { n += d[k] < FAR_; if (C[k] > .4) r = lo(r, d[k]); else if (C[k] < -.4) q = lo(q, d[k]); }
    street = (float)smooth(4, 9, n); if (r < FAR_) right = (float)hi(r, 2); if (q < FAR_) left = (float)hi(q, 2);
  }
};
}
