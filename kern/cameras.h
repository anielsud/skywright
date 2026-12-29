// The flight's cameras: where the eye is, which way it looks and how wide, a call a frame (src/cameras.js: fingers and the mouse, which seat, and three's camera set from this).
//   chase    behind the vehicle, following where it goes; a rocket's keeps its heading while it climbs
//   cockpit  a seat's eyes (stations.js says where they are), turned by the head
//            (both this and the orbit keep under a deck they would go through, or come in short of a wall: clear)
//   orbit    round it, held where you drag it
//   tower    from the field's tower, or a spot ahead of it once that's 3.5 km off
//   flyby    from beside its way, a new spot once it's gone past
//   walk     over the shoulder of whoever is on foot, never with a wall or the vehicle in between
// dt: the frame's real time (the head's drift back, the shake); moved: the game time the vehicle was stepped, slowed in slow motion. All that follows the vehicle goes by `moved`: by the real
// time, a frame it moved less in reads as the plane slowing down, and the view jumped on every slow frame.
#pragma once
#include "people.h"
namespace game {
struct Eye {
  enum { CHASE, COCKPIT, ORBIT, TOWER, FLYBY, WALK }; enum { LIVE = 1, FLY = 2, NOSE = 4, FLAT = 8, SPOT = 16, WALKING = 32 }; // (what it has already: a place; a fly-by spot; a rocket's nose and heading, held; a spot ahead; a walker's view)
  // the page writes these, then reads what comes after
  struct In { double dt, moved, held, yaw, pitch, dist, focus, fov, aspect, side, seat[7], near_, rwyH; V3 at; } in; // (held: 2 a finger's on it, 1 one was in the last 2.5 s; focus: looking at `at`, not the vehicle; side: how far the stick is held to the side)
  struct Out { V3 at; Qt q; double fov, near_, yaw, pitch; V3 vel; double shake, heading; } out;
  i32 has; double n, chased, low, near_; // (low: how far the view has come down under a deck, 0 to 1; near_: how much of its distance it keeps)
  V3 pos, held_, prev, wantPrev, fly, nose, flat, spot, look, up;
  static double deg(double r) { return r * (180 / PI); }
  static V3 round(V3 v, double a) { const double s = fsin(a), c = fcos(a); return {v.x * c + v.z * s, v.y, v.z * c - v.x * s}; } // (about +y)
  static double ground(double x, double z) { return hi(gridAt(x, z), WLD.water); }
  // the lowest and the highest the eye may be at p, following what is at `to`: over the land or the water; in a tunnel, at that level, between its floor and its roof (the land there is what is overhead); its foot m over what it stands on
  struct Room { double low, high; };
  static Room room(V3 p, V3 to, double foot) {
    squares::Face f; const auto in = [&](V3 q) { return squares::tunnel(q.x, q.z, to.y) && squares::at(q.x, q.z, to.y, f); };
    if (MAP.on && in(p)) { const double r = squares::roof(p.x, p.z, hi(f.y, to.y) + .5) - .4; return {lo(f.y + foot, (f.y + r) / 2), r}; }
    if (MAP.on && in(to)) return {f.y + foot, INF}; // (beside its floor: the wall's thickness, a niche. The way there is kept clear)
    return {ground(p.x, p.z) + foot, INF};
  }
  static double within(V3 p, V3 to, double foot) { const Room r = room(p, to, foot); return lo(hi(p.y, r.low), r.high); }
  // from p, looking at t
  Qt facing(V3 p, V3 t) const { V3 z = p - t; if (!(dot(z, z) > 0)) z = {0, 0, 1}; z = unit(z); V3 x = cross(up, z); if (!(dot(x, x) > 0)) { if (ab(up.z) == 1) z.x += 1e-4; else z.z += 1e-4; z = unit(z); x = cross(up, z); } x = unit(x); return turnOf(x, cross(z, x), z); }
  // is the way from a to b, and MARGIN m on, free of the new roads' decks and walls and what stands on them? else how much of it is
  static double freeWay(const V3& a, const V3& b) {
    const V3 w = b - a; const double L = len(w), M = 0.7; if (L < 0.5 || L > 200) return 1; const double o[3] = {a.x, a.y, a.z}, d[3] = {w.x / L, w.y / L, w.z / L}; double t = L + M; squares::Hit h; if (squares::ray(o, d, t, true, h) && h.kind != squares::PIER) t = lo(t, h.t);
    double at[3] = {a.x, a.y, a.z}, went = 0; placed::Hit p; for (int n = 0; n < 4 && placed::ray(at, d, t - went, p); n++) { went += p.t; if (p.n[1] < -.5 || placed::partOf(*p.p).flags & placed::FLOOR) { t = went; break; } went += .05; for (int q = 0; q < 3; q++) at[q] = o[q] + d[q] * went; } /* (columns pass by: only what hangs over counts) */
    return hi(0, t - M) / L;
  }
  // the eye seen from the vehicle (from: its own middle, over what it stands on): lower where only a deck is between them, nearer where that doesn't do. In at once,
  // out slowly: a gap between two decks is no reason to go up and down
  void clear(const V3& to, double R) {
    if (!MAP.on && !placed::has()) return; const V3 from = {to.x, to.y + lo(1.2, R * .3), to.z}, r = pos - from; const double base = lo(r.y, 1.2); auto at = [&](double k) { return V3{from.x + r.x, from.y + r.y + (base - r.y) * k, from.z + r.z}; };
    double k = 0, t = freeWay(from, pos); if (t < 1) { double best = t; for (double q = .25; q <= 1; q += .25) { const double u = freeWay(from, at(q)); if (u > best + .02) { best = u; k = q; } if (u >= 1) break; } t = best; }
    const double in_ = 1 - fexp(-in.dt * 14), out_ = 1 - fexp(-in.dt * 1.8); low += (k - low) * (k > low ? in_ : out_); near_ += (t - near_) * (t < near_ ? 1 : out_); const V3 e = at(low), w = e - from; pos = from + w * hi(.15, lo(near_, freeWay(from, e)));
  }
  void drift() { if (in.held == 0) { const double k = 1 - lo(1, in.dt * 1.5); in.yaw *= k; in.pitch *= k; } }

  void vehicle(int mode, const Vehicle& A) {
    const Head& h = A.h; const V3 x = V(h, x), v = V(h, v); const Qt q = {h.qx, h.qy, h.qz, h.qw}; const V3 to = in.focus != 0 ? in.at : x, nose_ = rot({0, 0, -1}, q), top = rot({0, 1, 0}, q); const double R = hi(4, h.radius), k = 1 - fexp(-in.dt * 6); double fov = 60; n++;
    if (mode == CHASE || mode == COCKPIT) drift(); if (in.focus != 0 && mode == COCKPIT) mode = ORBIT;
    if (mode == CHASE) {
      const V3 go = dot(v, v) > 25 ? unit(v) : nose_; V3 dir = unit(nose_ + (go - nose_) * 0.35); const double rk = h.isRocket ? h.rocketK : 0; if (rk <= 0.01) has &= ~(NOSE | FLAT);
      // a rocket's follows its nose slowly (~1 s): steer, and you see it swing away from the middle of the screen and stay there a moment against the sky, not the view snapping round behind it
      if (rk > 0.01) { if (!(has & NOSE) || !(has & LIVE)) { nose = dir; has |= NOSE; } nose = unit(nose + (dir - nose) * (1 - fexp(-in.moved * 1.1))); dir = unit(dir + (nose - dir) * rk); }
      V3 f = {dir.x, 0, dir.z};
      // and pointing straight up it has no "behind": the heading's held, and swings round the side, never over the top, as the nose tips over
      if (rk > 0.01) {
        const double l = len(f); if (!(has & FLAT) || !(has & LIVE)) { flat = l > 0.3 ? unit(f) : unit(V3{-top.x, 0, -top.z}); has |= FLAT; }
        if (l > 1e-3) { const double tx = f.x / l, tz = f.z / l, a = jatan2(flat.z * tx - flat.x * tz, flat.x * tx + flat.z * tz); flat = unit(round(flat, a * (1 - fexp(-in.moved * 1.6 * l * l * l * l)))); } f = f + (flat - f) * rk;
      }
      if (dot(f, f) < 1e-4) f = {0, 0, -1}; f = unit(f);
      const double d = (h.isBike ? 6 : R * 2.2 + 8) * in.dist; V3 o = round(f * -d, in.yaw); o.y = d * 0.28 + in.pitch * d * 0.6 - dir.y * d * 0.5; const V3 want = to + o;
      if (!(has & LIVE)) { pos = want; has |= LIVE; } if (chased != n - 1) wantPrev = want;
      // behind the wanted spot by a lag worked out whole over the step, for a spot moving steadily: it doesn't hang on the frame's length (a plain blend's shrinks on a long frame and grows back on the next: the plane twitches against the camera)
      const double E = fexp(-in.moved * 5); const V3 mv = want - wantPrev, off = pos - wantPrev; pos = want + off * E + mv * (in.moved > 1e-4 ? -(1 - E) / (5 * in.moved) : -1); wantPrev = want; chased = n;
      const V3 r = pos - to; const double l = len(r); pos = to + r * (clampd(l, d * 0.8, d * 1.25) / (l == 0 ? 1 : l)); look = to + dir * (R * 0.6); up = V3{0, 1, 0} + (top - V3{0, 1, 0}) * (0.15 * (1 - rk)); up = unit(up); fov = 60 + clampd((len(v) - 60) / 6, 0, 18); held_ = pos; clear(to, R);
    } else if (mode == COCKPIT) {
      const V3 e = Flight(const_cast<Vehicle&>(A)).at(get(in.seat)); const Qt s = {in.seat[3], in.seat[4], in.seat[5], in.seat[6]}, head = mul(turnAbout({0, 1, 0}, in.yaw), turnAbout({1, 0, 0}, -in.pitch * 0.8)), t = mul(mul(q, s), head);
      // about 90 degrees across, whatever the screen's shape (a tall one keeps a sensible height)
      const double wide = deg(2 * jatan(1 / hi(0.5, in.aspect))); pos = e; look = e + rot({0, 0, -1}, t) * 10; out.at = e; out.q = t; out.fov = clampd(clampd(wide, 55, 78) * clampd(in.dist, 0.4, 1.25), 22, 80); out.near_ = in.near_; finish(true); return;
    } else if (mode == ORBIT) {
      if (in.held < 2 && in.focus != 0) in.yaw += in.dt * 0.15; const double c = fcos(in.pitch); pos = to + unit(V3{fsin(in.yaw) * c, fsin(in.pitch) * 0.9 + 0.25, fcos(in.yaw) * c}) * ((R * 2.6 + 10) * in.dist); look = to; up = {0, 1, 0}; held_ = pos; clear(to, R);
    } else if (mode == TOWER) {
      V3 t = {260, in.rwyH + 34, 210};
      if (len(t - to) > 3500) { if (!(has & SPOT) || len(spot - to) > 3500) { V3 f = {v.x, 0, v.z}; const double l = len(f); f = f * (lo(1200, l * 15 + 200) / (l == 0 ? 1 : l)); spot = to + f + V3{120, 0, 60}; spot.y = ground(spot.x, spot.z) + 6; has |= SPOT; } t = spot; }
      pos = t; look = to; up = {0, 1, 0}; fov = clampd(deg(2 * jatan(R * 3.5 / len(t - to))) / in.dist, 4, 60);
    } else {
      if (!(has & FLY) || len(fly - to) > 400 + R * 10) { const V3 go = dot(v, v) > 4 ? v : nose_ * 5; fly = to + go * 3.5 + unit(V3{-go.z, 0, go.x}) * (R * 3 + 12); fly.y = hi(fly.y + 4 + R * 0.6, ground(fly.x, fly.z) + 3); has |= FLY; }
      pos = fly; look = to; up = {0, 1, 0}; fov = clampd(deg(2 * jatan(R * 4 / len(pos - to))), 15, 65);
    }
    pos.y = within(pos, to, 1.2); out.at = pos; out.q = facing(pos, look); out.fov = in.fov + (fov - in.fov) * k; out.near_ = 0; finish(false); if (mode == CHASE || mode == ORBIT) { held_.y = hi(held_.y, room(held_, to, 1.2).low); pos = held_; } /* (the lag goes by where it wants to be) */
  }

  // on foot at `at`, facing `way`, going at `speed`. It swings round behind them only as far as the stick is held to the side: walking on goes where the camera looks and nothing turns; following
  // the way they face whatever the stick did, a U-turn's lagging heading dragged the camera back the old way, and the walk with it. The walls within r, and the vehicle (B)
  void walk(V3 at, double way, double speed, double r, const Body* B) {
    const Row<Upright>& W = HITS.walls(at.x, at.z, r);
    if (!(has & WALKING)) { out.heading = way; in.yaw = in.pitch = 0; in.dist = 1; } drift();
    if (speed > 0.3 && in.side > 0) { const double a = way - out.heading; out.heading += jatan2(fsin(a), fcos(a)) * (1 - fexp(-in.dt * 2.2 * in.side)); }
    const double yaw = out.heading + in.yaw, p = clampd(0.3 + in.pitch * 0.7, -0.25, 1.25), d = 4.2 * clampd(in.dist, 0.5, 3), M = 0.35, c = fcos(p); const V3 head = {at.x, at.y + 1.55, at.z}, want = head + V3{fsin(yaw) * c, fsin(p), fcos(yaw) * c} * d;
    if (!(has & WALKING)) { pos = want; has |= WALKING; } pos = pos + (want - pos) * (1 - fexp(-in.dt * 10));
    double t = 1; for (double s = 0.08; s <= 1.0001; s += 0.08) {
      const V3 P = head + (pos - head) * s; bool hit = B && reach(*B, {P.x, P.y - 1, P.z}) < 0.15;
      for (int k = 0; k < W.n && !hit; k++) { const Upright& b = W.p[k]; if (P.y < b.y0 - 2.5 || P.y > b.y1 + M) continue; const double dx = P.x - b.x, dz = P.z - b.z; hit = ab(dx * b.ux + dz * b.uz) < b.hl + M && ab(dz * b.ux - dx * b.uz) < b.hw + M && !(b.open && HITS.open(b.id, P)); }
      if (hit) { t = hi(0.12, s - 0.08); break; }
    }
    V3 e = head + (pos - head) * t; e.y = within(e, head, 0.4); look = head + V3{0, -0.15, 0}; up = {0, 1, 0}; out.at = e; out.q = facing(e, look); out.fov = in.fov + (60 - in.fov) * (1 - fexp(-in.dt * 6)); out.near_ = 0; finish(false);
  }

  void finish(bool cockpit) {
    if (out.shake > 0.001) { const double s = out.shake * (cockpit ? 0.02 : 0.15); const V3 j = {(rnd() - 0.5) * s, (rnd() - 0.5) * s, (rnd() - 0.5) * s}; out.at = out.at + j; out.q = mul(out.q, turnAbout({0, 0, 1}, (rnd() - 0.5) * out.shake * 0.01)); out.shake *= hi(0, 1 - in.dt * 4); }
    out.vel = (out.at - prev) * (1 / hi(in.dt, 1e-3)); if (len(out.vel) > 2000) out.vel = {0, 0, 0}; prev = out.at; out.yaw = in.yaw; out.pitch = in.pitch;
  }
};
EX(rigNew) Eye* rigNew() { Eye* r = (Eye*)halloc(sizeof(Eye)); memset((void*)r, 0, sizeof *r); r->chased = -9; r->near_ = 1; r->up = {0, 1, 0}; r->out.q = {0, 0, 0, 1}; return r; }
EX(rigEnd) void rigEnd(Eye* r) { hfree(r); }
// what it has is let go of (forget: Eye::LIVE...); shaken by so much more
EX(rigForget) void rigForget(Eye* r, int forget) { r->has &= ~forget; }
EX(rigShake) void rigShake(Eye* r, double a) { r->out.shake = lo(2, r->out.shake + a); }
EX(rigIn) double* rigIn(Eye* r) { return &r->in.dt; }
EX(rigOut) double* rigOut(Eye* r) { return &r->out.at.x; }
EX(rigLook) void rigLook(Eye* r, int mode, double* d, const i32* n) { const Vehicle A = vehicleAt(d, n); r->vehicle(mode, A); }
EX(rigWalk) void rigWalk(Eye* r, double x, double y, double z, double way, double speed, double reach, const Body* B) { r->walk({x, y, z}, way, speed, reach, B); }
}
