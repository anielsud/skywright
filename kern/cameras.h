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
  i32 has; double n, chased, low, near_, dip; // (dip: how far it is held down under a roof, m; low: how far the view has come down under a deck, 0 to 1; near_: how much of its distance it keeps)
  V3 pos, held_, prev, wantPrev, fly, nose, flat, spot, look, up, whom; double back, lift, tight; // (tight: how much of its distance behind a vehicle it keeps, an ordinary car's: less, it is a small one among others; whom: where who it follows on foot was; back, lift: how many times further back it is, and how much higher it looks, behind someone in the air: afoot.h)
  static double deg(double r) { return r * (180 / PI); }
  static V3 round(V3 v, double a) { const double s = fsin(a), c = fcos(a); return {v.x * c + v.z * s, v.y, v.z * c - v.x * s}; } // (about +y)
  static double ground(double x, double z) { return hi(gridAt(x, z), WLD.water); }
  // the lowest thing over a head at y but for lamps; INF: the sky
  static double roof(double x, double z, double y) { const squares::Head* h = squares::in(x, z); double r = INF; if (h) squares::faces(h, x, z, [&](const squares::Face& f) { if (f.y > y && f.y < r && f.kind != squares::LAMP) r = f.y; }); return r; }
  static bool covered(double x, double z, double y) { squares::Face f; return squares::tunnel(x, z, y) || (squares::at(x, z, y, f) && ab(y - f.y) < 3 && roof(x, z, hi(f.y, y) + .3) - f.y < 8); }
  // in a tunnel (or an underpass, or under a low deck) with what it follows, always: is `to`, or the eye, or anywhere between them in one? Then the way from `from` to the eye is gone along in steps, over that tunnel's own floor and under
  // its roof, or out in the open past its mouth, as far as it goes: t, how much of it; and how steeply it may climb there without a roof (cap) or the floor (low) in between
  struct Way { double t, low, cap; };
  static bool within(const V3& to, V3& from, const V3& eye, Way& o) {
    if (!MAP.on) return false; const double dx = eye.x - from.x, dz = eye.z - from.z, D = hyp2(dx, dz); bool in = covered(to.x, to.z, to.y); for (int k = 1; k <= 8 && !in; k++) in = covered(from.x + dx * k / 8, from.z + dz * k / 8, to.y);
    squares::Face f; if (!in || !squares::at(to.x, to.z, to.y, f) || ab(to.y - f.y) > 12) return false; double y = f.y; from.y = hi(y + .4, lo(from.y, roof(to.x, to.z, hi(f.y, to.y) + .3) - .5)); o = {1, -INF, INF}; if (D < .01) return true;
    for (double s = .5;; s += .5) {
      const double q = lo(s, D), x = from.x + dx * q / D, z = from.z + dz * q / D; const bool any = squares::at(x, z, y + .3, f) && ab(f.y - y) < 1; double l = o.low, c = o.cap; if (any) { l = hi(l, (f.y + .5 - from.y) / q); c = lo(c, (roof(x, z, f.y + 1) - .4 - from.y) / q); }
      if (!any || l > c) { o.t = hi(0, q - .5 - .7) / D; return true; } y = f.y; o.low = l; o.cap = c; if (q >= D) return true;
    }
  }
  // the eye kept so: nearer at once, out again slowly
  bool inside(const V3& to, V3 from) {
    Way w; if (!within(to, from, pos, w)) return false; const V3 r = pos - from; near_ += (w.t - near_) * (w.t < near_ ? 1 : 1 - fexp(-in.dt * 1.8)); const double t = lo(near_, w.t), s = hyp2(r.x, r.z) * t, y = from.y + r.y * hi(t, .3), d = y - lo(y, from.y + w.cap * s); dip += (d - dip) * (d > dip ? 1 : 1 - fexp(-in.dt * 1.8));
    pos = {from.x + r.x * t, s < .01 ? from.y : hi(y - dip, from.y + w.low * s), from.z + r.z * t}; return true;
  }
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
  // -> whether it is in a tunnel
  bool clear(const V3& to, double R) {
    if (!MAP.on && !placed::has()) return false; const V3 from = {to.x, to.y + lo(1.2, R * .3), to.z}; if (inside(to, from)) return true; if (dip > 0) { dip = dip < .01 ? 0 : dip * fexp(-in.dt * 1.8); pos.y -= dip; } const V3 r = pos - from; const double base = lo(r.y, 1.2); auto at = [&](double k) { return V3{from.x + r.x, from.y + r.y + (base - r.y) * k, from.z + r.z}; };
    double k = 0, t = freeWay(from, pos); if (t < 1) { double best = t; for (double q = .25; q <= 1; q += .25) { const double u = freeWay(from, at(q)); if (u > best + .02) { best = u; k = q; } if (u >= 1) break; } t = best; }
    const double in_ = 1 - fexp(-in.dt * 14), out_ = 1 - fexp(-in.dt * 1.8); low += (k - low) * (k > low ? in_ : out_); near_ += (t - near_) * (t < near_ ? 1 : out_); const V3 e = at(low), w = e - from; pos = from + w * hi(.15, lo(near_, freeWay(from, e))); return false;
  }
  void drift() { if (in.held == 0) { const double k = 1 - lo(1, in.dt * 1.5); in.yaw *= k; in.pitch *= k; } }

  void vehicle(int mode, const Vehicle& A) {
    const Head& h = A.h; const V3 x = V(h, x), v = V(h, v); const Qt q = {h.qx, h.qy, h.qz, h.qw}; const V3 to = in.focus != 0 ? in.at : x, nose_ = rot({0, 0, -1}, q), top = rot({0, 1, 0}, q); const double R = hi(4, h.radius), k = 1 - fexp(-in.dt * 6); double fov = 60; bool tube = false; n++;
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
      const double d = (h.isBike ? 6 : (R * 2.2 + 8) * tight) * in.dist; V3 o = round(f * -d, in.yaw); o.y = d * 0.28 + in.pitch * d * 0.6 - dir.y * d * 0.5; const V3 want = to + o;
      if (!(has & LIVE)) { pos = want; has |= LIVE; } if (chased != n - 1) wantPrev = want;
      // behind the wanted spot by a lag worked out whole over the step, for a spot moving steadily: it doesn't hang on the frame's length (a plain blend's shrinks on a long frame and grows back on the next: the plane twitches against the camera)
      const double E = fexp(-in.moved * 5); const V3 mv = want - wantPrev, off = pos - wantPrev; pos = want + off * E + mv * (in.moved > 1e-4 ? -(1 - E) / (5 * in.moved) : -1); wantPrev = want; chased = n;
      const V3 r = pos - to; const double l = len(r); pos = to + r * (clampd(l, d * 0.8, d * 1.25) / (l == 0 ? 1 : l)); look = to + dir * (R * 0.6); up = V3{0, 1, 0} + (top - V3{0, 1, 0}) * (0.15 * (1 - rk)); up = unit(up); fov = 60 + clampd((len(v) - 60) / 6, 0, 18); held_ = pos; tube = clear(to, R);
    } else if (mode == COCKPIT) {
      const V3 e = Flight(const_cast<Vehicle&>(A)).at(get(in.seat)); const Qt s = {in.seat[3], in.seat[4], in.seat[5], in.seat[6]}, head = mul(turnAbout({0, 1, 0}, in.yaw), turnAbout({1, 0, 0}, -in.pitch * 0.8)), t = mul(mul(q, s), head);
      // about 90 degrees across, whatever the screen's shape (a tall one keeps a sensible height)
      const double wide = deg(2 * jatan(1 / hi(0.5, in.aspect))); pos = e; look = e + rot({0, 0, -1}, t) * 10; out.at = e; out.q = t; out.fov = clampd(clampd(wide, 55, 78) * clampd(in.dist, 0.4, 1.25), 22, 80); out.near_ = in.near_; finish(true); return;
    } else if (mode == ORBIT) {
      if (in.held < 2 && in.focus != 0) in.yaw += in.dt * 0.15; const double c = fcos(in.pitch); pos = to + unit(V3{fsin(in.yaw) * c, fsin(in.pitch) * 0.9 + 0.25, fcos(in.yaw) * c}) * ((R * 2.6 + 10) * tight * in.dist); look = to; up = {0, 1, 0}; held_ = pos; tube = clear(to, R);
    } else if (mode == TOWER) {
      V3 t = {260, in.rwyH + 34, 210}; if (MAPD.real) { const double* w = plan::nearest(MAPD.real, to.x, to.z).tower; t = {w[0], in.rwyH + w[1] - 4, w[2]}; }
      if (len(t - to) > 3500) { if (!(has & SPOT) || len(spot - to) > 3500) { V3 f = {v.x, 0, v.z}; const double l = len(f); f = f * (lo(1200, l * 15 + 200) / (l == 0 ? 1 : l)); spot = to + f + V3{120, 0, 60}; spot.y = ground(spot.x, spot.z) + 6; has |= SPOT; } t = spot; }
      pos = t; look = to; up = {0, 1, 0}; fov = clampd(deg(2 * jatan(R * 3.5 / len(t - to))) / in.dist, 4, 60);
    } else {
      if (!(has & FLY) || len(fly - to) > 400 + R * 10) { const V3 go = dot(v, v) > 4 ? v : nose_ * 5; fly = to + go * 3.5 + unit(V3{-go.z, 0, go.x}) * (R * 3 + 12); fly.y = hi(fly.y + 4 + R * 0.6, ground(fly.x, fly.z) + 3); has |= FLY; }
      pos = fly; look = to; up = {0, 1, 0}; fov = clampd(deg(2 * jatan(R * 4 / len(pos - to))), 15, 65);
    }
    if (!tube) pos.y = hi(pos.y, ground(pos.x, pos.z) + 1.2); out.at = pos; out.q = facing(pos, look); out.fov = in.fov + (fov - in.fov) * k; out.near_ = 0; finish(false); if (mode == CHASE || mode == ORBIT) { if (!tube) held_.y = hi(held_.y, ground(held_.x, held_.z) + 1.2); pos = held_; } /* (the lag goes by where it wants to be) */
  }

  // on foot at `at`, facing `way`, going at `speed`. It swings round behind them only as far as the stick is held to the side: walking on goes where the camera looks and nothing turns; following
  // the way they face whatever the stick did, a U-turn's lagging heading dragged the camera back the old way, and the walk with it. The walls within r, and the vehicle (B)
  void walk(V3 at, double way, double speed, double r, const Body* B) {
    const Row<Upright>& W = HITS.walls(at.x, at.z, r);
    if (!(has & WALKING)) { out.heading = way; in.yaw = in.pitch = 0; in.dist = 1; } drift();
    if (speed > 0.3 && in.side > 0) { const double a = way - out.heading; out.heading += jatan2(fsin(a), fcos(a)) * (1 - fexp(-in.dt * 2.2 * in.side)); }
    const double yaw = out.heading + in.yaw, p = clampd(0.3 + in.pitch * 0.7, -0.25, 1.25), d = 4.2 * clampd(in.dist, 0.5, 3) * back, M = 0.35, c = fcos(p); const V3 head = {at.x, at.y + 1.55, at.z}, want = head + V3{fsin(yaw) * c, fsin(p), fcos(yaw) * c} * d;
    if (!(has & WALKING)) { pos = want; has |= WALKING; } pos = pos + (want - pos) * (1 - fexp(-in.dt * 10));
    double t = 1; for (double s = 0.08; s <= 1.0001; s += 0.08) {
      const V3 P = head + (pos - head) * s; bool hit = B && reach(*B, {P.x, P.y - 1, P.z}) < 0.15;
      for (int k = 0; k < W.n && !hit; k++) { const Upright& b = W.p[k]; if (P.y < b.y0 - 2.5 || P.y > b.y1 + M) continue; const double dx = P.x - b.x, dz = P.z - b.z; hit = ab(dx * b.ux + dz * b.uz) < b.hl + M && ab(dz * b.ux - dx * b.uz) < b.hw + M && !(b.open && HITS.open(b.id, P)); }
      if (hit) { t = hi(0.12, s - 0.08); break; }
    }
    V3 e = head + (pos - head) * t; { V3 from = head; Way w; if (within({at.x, at.y + .5, at.z}, from, e, w)) { const V3 r = e - from; const double s = hyp2(r.x, r.z) * w.t; e = {from.x + r.x * w.t, from.y + (s < .01 ? 0 : clampd(r.y * w.t, w.low * s, w.cap * s)), from.z + r.z * w.t}; } else e.y = hi(e.y, ground(e.x, e.z) + 0.4); } look = head + V3{0, -0.15, 0}; up = {0, 1, 0}; out.at = e; out.q = facing(e, look); out.fov = in.fov + (60 - in.fov) * (1 - fexp(-in.dt * 6)); out.near_ = 0; finish(false);
  }

  // in a train (riding.h): from e along d, or, r m away, round e from behind; the head turns as anywhere
  void rides(V3 e, V3 d, double r) {
    const double to = jatan2(-d.x, -d.z), up_ = jatan2(d.y, hyp2(d.x, d.z)); if (!(has & WALKING)) { out.heading = to; low = up_; in.yaw = in.pitch = 0; in.dist = 1; has |= WALKING; } drift(); const double a = to - out.heading, k = 1 - fexp(-in.dt * (r > 0 ? 1.6 : 7)); out.heading += jatan2(fsin(a), fcos(a)) * k; low += (up_ - low) * k;
    const double yaw = out.heading + in.yaw, p = clampd((r > 0 ? .28 : -low) + in.pitch * .7, -1.2, 1.35), c = fcos(p); const V3 b = V3{fsin(yaw) * c, fsin(p), fcos(yaw) * c}; V3 at = e; if (r > 0) { at = e + b * (r * clampd(in.dist, .4, 4)); at.y = hi(at.y, ground(at.x, at.z) + 1.5); look = e; } else look = e - b * 10;
    pos = at; up = {0, 1, 0}; out.at = at; out.q = facing(at, look); out.fov = in.fov + (62 - in.fov) * (1 - fexp(-in.dt * 6)); out.near_ = 0; finish(false);
  }

  // what it has is let go of; its place too (LIVE): straight to the next one, and how what was over or beside it held it in is nothing to do with that
  void forget(int what) { has &= ~what; if (what & LIVE) { near_ = 1; low = dip = 0; } }
  void finish(bool cockpit) {
    if (out.shake > 0.001) { const double s = out.shake * (cockpit ? 0.02 : 0.15); const V3 j = {(rnd() - 0.5) * s, (rnd() - 0.5) * s, (rnd() - 0.5) * s}; out.at = out.at + j; out.q = mul(out.q, turnAbout({0, 0, 1}, (rnd() - 0.5) * out.shake * 0.01)); out.shake *= hi(0, 1 - in.dt * 4); }
    out.vel = (out.at - prev) * (1 / hi(in.dt, 1e-3)); if (len(out.vel) > 2000) out.vel = {0, 0, 0}; prev = out.at; out.yaw = in.yaw; out.pitch = in.pitch;
  }
};
EX(rigNew) Eye* rigNew() { Eye* r = (Eye*)halloc(sizeof(Eye)); memset((void*)r, 0, sizeof *r); r->chased = -9; r->near_ = r->back = r->tight = 1; r->up = {0, 1, 0}; r->out.q = {0, 0, 0, 1}; return r; }
EX(rigEnd) void rigEnd(Eye* r) { hfree(r); }
// what it has is let go of (forget: Eye::LIVE...); shaken by so much more
EX(rigForget) void rigForget(Eye* r, int forget) { r->forget(forget); }
EX(rigShake) void rigShake(Eye* r, double a) { r->out.shake = lo(2, r->out.shake + a); }
EX(rigIn) double* rigIn(Eye* r) { return &r->in.dt; }
EX(rigOut) double* rigOut(Eye* r) { return &r->out.at.x; }
EX(rigLook) void rigLook(Eye* r, int mode, double* d, const i32* n) { const Vehicle A = vehicleAt(d, n); r->vehicle(mode, A); }
EX(rigWalk) void rigWalk(Eye* r, double x, double y, double z, double way, double speed, double reach, const Body* B) { r->walk({x, y, z}, way, speed, reach, B); }
}
