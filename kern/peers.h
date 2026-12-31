// The other players of an online flight, and what of ours goes to them (src/net.js does the talking; the border's part: kern/border/online.h).
// Each player's snapshots as they came, the offset of their clock from ours, the blend between two of them (or a short way on when they're late), who stands where, and our own state,
// rounded for the wire, 15 times a second. What comes from another player is not trusted: finite and within range, or it is refused and counted.
// Times are ms: `now` and a message's arrival by one clock (ours), a snapshot's own time by its sender's.
#pragma once
#include "mem.h"
#include "fmath.h"
#include "vec.h"
namespace game {
static const double PR_DELAY = 120, PR_COAST = 300, PR_SEND = 1.0 / 15; // (ms drawn behind; ms coasted along the last velocity, then held; s between our own)
enum { PR_PEERS = 8, PR_SNAPS = 40, PR_BROKEN = 200, PR_INBOX = 32, PR_STATE = 17, PR_OUT = 18, PR_RWYS = 16 }; // (a state: t x y z qx qy qz qw vx vy vz throttle pitch roll yaw flaps flags; a sample: seen, then those but t)
enum { PR_BREAK = 1, PR_AGAIN = 2, PR_BLOWS = 16 }; // Inbox.what: a part of theirs broke; they're back whole
struct Snap { double t; V3 x; Qt q; V3 v; double ctl[4]; i32 flaps, flags; };
struct Peer { i32 id, n, first, nBroken; bool timed; double off; Snap s[PR_SNAPS]; i32 broken[PR_BROKEN]; const Snap& at(int i) const { return s[(first + i) % PR_SNAPS]; } };
struct Inbox { double what, id, v[7]; }; // (PR_BREAK v[0]: the part)
struct Blow { V3 p; double E; V3 d; }; // (a building they flew into: where, the energy, which way)
struct Peers {
  Peer p[PR_PEERS]; Inbox inbox[PR_INBOX]; u32 in, out_; /* (put in, taken out) */ double sendT, out[PR_OUT], mine[PR_STATE - 1], rwy[PR_RWYS]; Inbox taken; i32 refused, nBlow; Blow blow[PR_BLOWS]; // (blow: till the flight's next step, run.h; with none on they come to nothing)
  Peer* of(double id) { for (Peer& q : p) if (q.id && q.id == id) return &q; return 0; }
  static bool whole(double x, double a, double b) { return x >= a && x <= b && x == __builtin_floor(x); }
  static bool within(const double* v, int n, double most) { for (int i = 0; i < n; i++) if (!(v[i] >= -most && v[i] <= most)) return false; return true; } // (NaN: no)
  void reset() { for (Peer& q : p) q.id = 0; out_ = in; }
  void join(double id, const double* broke, int k) {
    if (!whole(id, 1, 2147483647)) { refused++; return; } Peer* q = of(id); if (!q) for (Peer& f : p) if (!f.id) { q = &f; break; } if (!q) { refused++; return; }
    q->id = (i32)id; q->n = q->first = q->nBroken = 0; q->timed = false; for (int i = 0; i < k; i++) if (!brokeOff(q, broke[i])) refused++;
  }
  // part i of theirs is off; false: no such part can be
  static bool brokeOff(Peer* q, double i) { if (!whole(i, 0, 65535)) return false; for (int k = 0; k < q->nBroken; k++) if (q->broken[k] == i) return true; if (q->nBroken < PR_BROKEN) q->broken[q->nBroken++] = (i32)i; return true; }
  void left(double id) { if (Peer* q = of(id)) q->id = 0; }
  void say(int what, double id, const double* v, int n) { if (in - out_ >= PR_INBOX) out_++; Inbox& e = inbox[in++ % PR_INBOX]; e = {(double)what, id, {0}}; for (int i = 0; i < n; i++) e.v[i] = v[i]; }
  void hit(const double* v) { if (nBlow < PR_BLOWS) blow[nBlow++] = {get(v), v[3], get(v + 4)}; }
  int take() { if (in == out_) return 0; taken = inbox[out_++ % PR_INBOX]; return (int)taken.what; }
  // a state from player `id`, come at `came`; d: n numbers, as the wire has them after the id
  void state(double came, double id, const double* d, int n) {
    Peer* q = of(id);
    if (!q || n < PR_STATE || !(d[0] >= 0 && d[0] <= 1e13) || !within(d + 1, 3, 1e7) || !within(d + 4, 4, 10) || !within(d + 8, 3, 1e5) || !within(d + 11, 4, 100) || !within(d + 15, 1, 1000) || !within(d + 16, 1, 65535) || !(came >= 0 && came <= 1e13)) { refused++; return; }
    /* their clock against ours: the smallest (came - sent) seen is the best estimate (lateness only ever adds); it creeps up slowly so drift can't stick */
    const double t = d[0], o = came - t; if (!q->timed || o < q->off || o - q->off > 2000) q->off = o; else q->off += 0.02; q->timed = true;
    if (q->n && t <= q->at(q->n - 1).t) return; // (out of order, or again)
    if (q->n == PR_SNAPS) { q->first = (q->first + 1) % PR_SNAPS; q->n--; }
    Snap& s = q->s[(q->first + q->n++) % PR_SNAPS]; s.t = t; s.x = get(d + 1); s.v = get(d + 8); for (int i = 0; i < 4; i++) s.ctl[i] = d[11 + i]; s.flaps = (i32)d[15]; s.flags = (i32)d[16];
    s.q = unitQ({d[4], d[5], d[6], d[7]});
  }
  static Qt unitQ(Qt a) { double l = sq(a.x * a.x + a.y * a.y + a.z * a.z + a.w * a.w); if (l == 0) return {0, 0, 0, 1}; l = 1 / l; return {a.x * l, a.y * l, a.z * l, a.w * l}; }
  // three.js's slerp, bit for bit (it leaves the sum as it comes, made a unit only when the two are all but one)
  static Qt between(Qt a, Qt b, double t) {
    if (t == 0) return a; if (t == 1) return b; double c = a.w * b.w + a.x * b.x + a.y * b.y + a.z * b.z; if (c < 0) { b = {-b.x, -b.y, -b.z, -b.w}; c = -c; } if (c >= 1) return a;
    const double s2 = 1 - c * c; if (s2 <= 2.220446049250313e-16) { const double r = 1 - t; return unitQ({r * a.x + t * b.x, r * a.y + t * b.y, r * a.z + t * b.z, r * a.w + t * b.w}); }
    const double s = sq(s2), h = jatan2(s, c), u = fsin((1 - t) * h) / s, w = fsin(t * h) / s; return {a.x * u + b.x * w, a.y * u + b.y * w, a.z * u + b.z * w, a.w * u + b.w * w};
  }
  // player id as they are to be drawn now, into out; false: nothing of them yet
  bool sample(double id, double now) {
    Peer* q = of(id); if (!q || !q->n) return false; const double rt = now - q->off - PR_DELAY;
    int i = q->n - 1; while (i > 0 && q->at(i - 1).t > rt) i--; const Snap &b = q->at(i), *a = i ? &q->at(i - 1) : 0; V3 x = b.x, v = b.v; Qt r = b.q; double c[4] = {b.ctl[0], b.ctl[1], b.ctl[2], b.ctl[3]}; const Snap* src = &b;
    if (a && a->t <= rt && rt <= b.t) { const double k = (rt - a->t) / hi(1, b.t - a->t); x = {mix(a->x.x, b.x.x, k), mix(a->x.y, b.x.y, k), mix(a->x.z, b.x.z, k)}; v = {mix(a->v.x, b.v.x, k), mix(a->v.y, b.v.y, k), mix(a->v.z, b.v.z, k)}; r = between(a->q, b.q, k); if (k < 0.5) src = a; for (int j = 0; j < 4; j++) c[j] = mix(a->ctl[j], b.ctl[j], k); }
    else if (rt > b.t) x = b.x + b.v * (lo(rt - b.t, PR_COAST) / 1000); // (nothing newer: on along its way, briefly; before the oldest: at it)
    const double o[PR_OUT] = {1, x.x, x.y, x.z, r.x, r.y, r.z, r.w, v.x, v.y, v.z, c[0], c[1], c[2], c[3], (double)src->flaps, (double)src->flags, 0}; memcpy(out, o, sizeof o); return true;
  }
  // ---- who is where, by the newest heard of each
  // anyone within `within` of x, z over the ground, and at y: less than `band` from it, or (below) anywhere under y + band
  bool near(double x, double z, double within, double y, double band, bool below) {
    for (Peer& q : p) if (q.id && q.n) { const Snap& s = q.at(q.n - 1); if (hyp2(s.x.x - x, s.x.z - z) < within && (below ? s.x.y < y + band : ab(s.x.y - y) < band)) return true; } return false;
  }
  // the runway (n of them, in rwy: the middle, half as far along as counts, how it is turned in radians) with the fewest on it, below top
  int runway(int n, double top) {
    int best = 0, least = 1 << 30; for (int r = 0; r < n && r < PR_RWYS / 4; r++) { int busy = 0; const double *R = rwy + r * 4, c = R[3] == 0 ? 1 : fcos(R[3]), k = R[3] == 0 ? 0 : fsin(R[3]); for (Peer& q : p) if (q.id && q.n) { const Snap& s = q.at(q.n - 1); const double dx = s.x.x - R[0], dz = s.x.z - R[1]; if (ab(dx * c - dz * k) < 70 && ab(dx * k + dz * c) < R[2] && s.x.y < top) busy++; } if (busy < least) { least = busy; best = r; } } return best;
  }
  // ---- ours: is it time to say where we are (dt: s of real time)?
  bool due(double dt) { if (!(dt >= 0 && dt < 1e9)) return false; sendT += dt; if (sendT < PR_SEND) return false; double m = PR_SEND; while (m * 2 <= sendT) m *= 2; for (; m >= PR_SEND; m /= 2) if (sendT >= m) sendT -= m; return true; } /* (what's left over, exactly) */
  // mine, rounded as the wire has it, at our time now: into d[PR_STATE]
  void pack(double now, double* d) const {
    d[0] = jround(now); for (int i = 0; i < 16; i++) { const double k = i < 3 || (i >= 7 && i < 10) ? 10 : i < 7 ? 1000 : i < 14 ? 100 : 0; d[i + 1] = k ? jround(mine[i] * k) / k : mine[i]; }
  }
};
}
