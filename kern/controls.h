// The controls: keys, fingers, a gamepad and tilt made into what the flight is flown with (pitch, roll, yaw, throttle, brake; the car's and the walker's own). The website's page draws the stick,
// throttle, rudder and pedals (src/controls.js) and says where they lie; their fingers are read here, as are the keys it hears. A native app calls the same functions (ctlFinger, ctlPad, ..)
// without going through the page. What happens at once (a finger, a key) is taken as it comes; what goes by time (held keys, a pad) in step(), once a frame of the game's.
#pragma once
#include "mem.h"
#include "fmath.h"
namespace game {
struct Controls {
  // (the order of these three is src/controls.js KEYS and ACTS, src/controlsK.js VEHICLES)
  enum Key { UP, DOWN, LEFT, RIGHT, W, S, A, D, Q, E_, SHIFT, R, EQUALS, PLUS, CONTROL, F, MINUS, B, SPACE, G, V, C, P, ESCAPE, H, M, L, TICK, X, ENTER, DIGIT0, KEYS = DIGIT0 + 10 };
  enum Act { GEAR, FLAPS, CAMERA, SMOKE, PAUSE, HUD_, MAP_, LIGHTS, DEBUG, JUMP, EXIT, REPAIR };
  enum Vehicle { PLANE, CAR, ROCKET, WALK };
  enum Role { STICK, THROTTLE, RUDDER, GAS, BRAKE, HANDBRAKE, ROLES, VIEW = ROLES }; // (the first three: dragged, and one finger's; the last: the view itself, anywhere else)
  enum What { DOWN_, MOVE, UP_, CANCEL };
  struct Area { double l, t, w, h, r; }; // where a control lies, in the page's pixels; r: the stick's radius
  // The view, turned by a finger or the mouse and brought nearer by two, or the wheel: read by the flight's cameras (cameras.h Eye::In), which ease it back once it's been left alone a while
  struct Look {
    double yaw, pitch, dist, since; /* (seconds since it was last dragged) */ i32 turning; /* (a controller's stick is turning it) */ struct F { i32 id; double x, y; } at[10]; i32 n; double lx, ly, apart; /* (the last of them moved; how far apart two were, 0: not yet) */
    void finger(int what, int id, double x, double y) {
      int k = 0; while (k < n && at[k].id != id) k++;
      if (what == DOWN_) { if (k == n) { if (n == 10) return; n++; } at[k] = {id, x, y}; lx = x; ly = y; since = 0; return; }
      if (k == n) { if (what != MOVE && n < 2) apart = 0; return; }
      if (what != MOVE) { for (n--; k < n; k++) at[k] = at[k + 1]; if (n < 2) apart = 0; return; }
      at[k].x = x; at[k].y = y;
      if (n == 2) { const double d = hyp2(at[0].x - at[1].x, at[0].y - at[1].y); if (apart > 0 && d > 0) dist = clampd(dist * (apart / d), 0.35, 6); apart = d; return; }
      yaw -= (x - lx) * 0.006; pitch = clampd(pitch + (y - ly) * 0.005, -1.3, 1.3); lx = x; ly = y; since = 0;
    }
    void wheel(double d) { dist = clampd(dist * (1 + d * 0.001), 0.35, 6); }
    int held() const { return n || turning ? 2 : since <= 2.5; }
  };
  // What a controller can do (src/padMap.js DOES, in this order): the first by degrees, 0 to 1, the ones from PRESSES on once each time they go down. Two may be on the same button: a jump and the brakes
  enum Does { P_LEFT, P_RIGHT, P_AHEAD, P_BACK, P_SEE_LEFT, P_SEE_RIGHT, P_SEE_UP, P_SEE_DOWN, P_YAW_LEFT, P_YAW_RIGHT, P_MORE, P_LESS, P_STOP, P_RUN, P_JUMP, P_GEAR, P_FLAPS, P_SMOKE, P_CAMERA, P_LIGHTS, P_EXIT, P_REPAIR, P_MAP, P_HUD, P_PAUSE, P_STRAIGHT, DOES, PRESSES = P_JUMP };
  static constexpr int AXES = 10, BUTTONS = 20, HALF = 101, WHOLE = 201; // (what does it: 1 + a button; HALF + 2 * an axis, + 1 for its other way: pushed that way from the middle; WHOLE + the same: from one end to the other, as some triggers are)
  struct Pad { i32 on; double ax[AXES], b[BUTTONS]; i32 by[DOES]; double dead, over; u32 pressed, tapped; }; // (by: what does each, 0: nothing; dead: how far a stick moves before it counts; over: 1, or -1 for looking up and down the other way; pressed, tapped: a bit a Does; tapped: newly down since the last step, however briefly)

  u64 held; i32 vehicle, invert, tilting, flip; double k[3], thr;        // k: pitch, roll, yaw as the keys have eased them
  double tPitch, tRoll, tYaw; i32 active, gas, brake, hand, owner[3];    // the fingers'
  double ox, oy, sx, sy, kx, ky, rudX; Area area[ROLES];                 // what the page draws of them
  double gpGas, gpRev, gpYaw; u32 gpPrev; Pad pad; double tx, ty, cx, cy; i32 tiltOk, calibrated;
  Look look;
  double out[19]; // pitch roll yaw throttle brake gas rev hand walkX walkY run | the throttle moved | how many presses the pad made, and which
  float* shows;   // (kern/border/input.h Input::Shows, in this order)

  void show() { if (!shows) return; const double v[] = {thr, thr > 0.95 ? -1 : jround(thr * 100) /* (rounded here: as a 32-bit float 31.5% would read 31) */, tYaw, rudX, (double)(owner[STICK] >= 0), sx, sy, kx, ky, (double)(gas + 2 * brake + 4 * hand)}; for (int i = 0; i < 10; i++) shows[i] = (float)v[i]; }
  void setThrottle(double t) { thr = clampd(t, 0, 1); show(); }
  void shut() { setThrottle(0); out[3] = 0; } // (the throttle, closed)
  void setVehicle(int kind) { vehicle = kind; gas = brake = 0; look.since = 1e9; /* (a new flight: what was dragged in the hangar is over) */ show(); }
  bool has(int key) const { return held >> key & 1; }
  void hold(int key, bool down) { if (key < 0 || key >= KEYS) return; if (down) held |= 1ull << key; else held &= ~(1ull << key); }
  // a key the page heard: -> the press it makes, or -1. A key already down (the system repeating it) makes none
  int key(int key, bool down) {
    if (key < 0 || key >= KEYS) return -1; const bool was = has(key); hold(key, down); if (!down || was) return -1;
    const bool car = vehicle == CAR, walk = vehicle == WALK;
    if (key >= DIGIT0) { if (!car && !walk) { const int n = key - DIGIT0; setThrottle(n ? n / 10.0 : 1); } return -1; }
    switch (key) {
      case G: return walk ? -1 : GEAR; case V: return walk ? -1 : FLAPS; case C: return CAMERA; case P: case ESCAPE: return PAUSE; case H: return HUD_; case M: return MAP_; case L: return walk ? -1 : LIGHTS; case TICK: return DEBUG;
      case SPACE: return car ? -1 : walk ? JUMP : SMOKE; /* (in a car: the handbrake) */ case X: case ENTER: return EXIT; case R: return walk ? REPAIR : -1;
      default: return -1;
    }
  }
  // a finger on a control, from where it came down on it until it lifts. A second one takes a dragged control over; a pedal is let go by either
  void finger(int role, int what, int id, double x, double y) {
    if (role == VIEW) { look.finger(what, id, x, y); return; } if (role < 0 || role >= ROLES) return; const bool down = what == DOWN_, up = what == UP_ || what == CANCEL;
    if (role >= GAS) { if (down || up) (role == GAS ? gas : role == BRAKE ? brake : hand) = down; show(); return; }
    const Area& a = area[role];
    if (down) { if (!(a.w > 0 && a.h > 0) || (role == STICK && !(a.r > 0))) return; /* (not drawn) */ owner[role] = id; if (role == STICK) { ox = x; oy = y; sx = x - a.l - a.r; sy = y - a.t - a.r; } }
    else if (owner[role] != id || owner[role] < 0) return;
    if (up) { release(role); show(); return; }
    if (role == THROTTLE) { setThrottle(1 - (y - a.t - 20) / (a.h - 40)); return; }
    if (role == RUDDER) { tYaw = clampd(((x - a.l) / a.w) * 2 - 1, -1, 1); rudX = tYaw * (a.w / 2 - 24); }
    else { double dx = (x - ox) / (a.r * 0.8), dy = (y - oy) / (a.r * 0.8); const double m = hyp2(dx, dy); if (m > 1) { dx /= m; dy /= m; } tRoll = dx; tPitch = dy; active = 1; kx = dx * a.r * 0.8; ky = dy * a.r * 0.8; }
    show();
  }
  void release(int role) { owner[role] = -1; if (role == STICK) { tRoll = tPitch = 0; active = 0; kx = ky = sx = sy = 0; } if (role == RUDDER) tYaw = rudX = 0; }
  void lift() { for (int i = 0; i < 3; i++) release(i); gas = brake = hand = 0; show(); } // all fingers off (the controls put away, the window left)
  void blur() { held = 0; lift(); }
  // the controller as it is now: its axes, its buttons (0 to 1: some are squeezed by degrees)
  void padIs(bool on, const double* v) {
    pad.on = on; for (int i = 0; i < AXES; i++) pad.ax[i] = on ? clampd(v[i], -1, 1) : 0; for (int i = 0; i < BUTTONS; i++) pad.b[i] = on ? clampd(v[AXES + i], 0, 1) : 0;
    const u32 was = pad.pressed; pad.pressed = 0; for (int i = 0; i < DOES; i++) if (does(i) > 0.5) pad.pressed |= 1u << i; pad.tapped = on ? pad.tapped | (pad.pressed & ~was) : 0; if (!on) gpGas = gpRev = 0;
  }
  void bind(int what, int by) { if (what >= 0 && what < DOES) pad.by[what] = by; }
  // how far a thing is asked for, 0 to 1
  double does(int what) const {
    const int by = pad.by[what]; if (by >= 1 && by <= BUTTONS) return pad.b[by - 1];
    const int k = by >= WHOLE ? by - WHOLE : by - HALF; if (by < HALF || k >= 2 * AXES) return 0; const double v = pad.ax[k >> 1] * (k & 1 ? -1 : 1), d = by >= WHOLE ? 0.05 : pad.dead, t = by >= WHOLE ? (v + 1) / 2 : v;
    return t <= d ? 0 : clampd((t - d) / (0.97 - d), 0, 1); /* (few sticks reach their very end) */
  }
  double does(int less, int more) const { return does(more) - does(less); }
  // gravity along the screen's own axes, as held at `angle` degrees
  void tilt(double x, double y, double angle) {
    const double a = angle * 3.141592653589793 / 180, c = fcos(a), s = fsin(a); tx = x * c + y * s; ty = -x * s + y * c; tiltOk = 1; if (!calibrated) calibrate();
  }
  void calibrate() { cx = tx; cy = ty; calibrated = 1; }
  // a frame the game doesn't step: what was tapped meanwhile is not saved up. -> whether pause was: the controller's button that stopped the game sets it going again
  bool idle(double dt) { const bool go = pad.tapped >> P_PAUSE & 1; if (go) gpPrev |= 1u << P_PAUSE; pad.tapped = 0; look.since += dt; look.turning = 0; return go; }

  static double dz(double v, double d) { return ab(v) < d ? 0 : v - (v > 0 ? d : -d); }
  static double ramp(double cur, double to, double dt) { const double r = to == 0 ? 5 : 3; return cur + clampd(to - cur, -r * dt, r * dt); }
  void step(double dt) {
    const double was = thr; int acts = 0; look.since += dt;
    auto kb = [&](int a, int b) { return has(a) || has(b) ? 1.0 : 0.0; };
    // pitch: down/S = nose up (pull back) unless inverted
    k[0] = ramp(k[0], kb(DOWN, S) - kb(UP, W), dt); k[1] = ramp(k[1], kb(RIGHT, D) - kb(LEFT, A), dt); k[2] = ramp(k[2], (has(E_) ? 1.0 : 0.0) - (has(Q) ? 1.0 : 0.0), dt);
    if (has(SHIFT) || has(R) || has(EQUALS) || has(PLUS)) setThrottle(thr + dt * 0.6);
    if (has(CONTROL) || has(F) || has(MINUS)) setThrottle(thr - dt * 0.6);
    const bool car = vehicle == CAR, walk = vehicle == WALK; bool run = false;
    double pitch = k[0], roll = k[1], yaw = k[2], stop = has(B) || (car && has(SPACE)) ? 1 : 0;
    if (active) { pitch += tPitch; roll += tRoll; }
    yaw += tYaw;
    if (hand) stop = 1;
    if (tilting && tiltOk && calibrated) {
      roll += clampd(dz((tx - cx) / 4.5, 0.05), -1, 1) * (flip ? -1 : 1);
      if (!car) pitch += clampd(dz(-(ty - cy) / 4, 0.06), -1, 1); // (a car's pedals do go/stop)
    }
    bool pushed = false;
    if (pad.on) {
      const double x = does(P_LEFT, P_RIGHT), y = car ? 0 : does(P_AHEAD, P_BACK) /* (a car's stick only steers: its triggers go and stop) */, to = car || walk ? 0 : does(P_YAW_LEFT, P_YAW_RIGHT);
      roll += x; pitch += y; gpYaw += clampd(to - gpYaw, -5 * dt, 5 * dt); yaw += gpYaw; pushed = x != 0 || y != 0; /* (the rudder is on two buttons: eased, as a key's is) */
      if (car) { gpGas = does(P_MORE); gpRev = does(P_LESS); } else if (!walk) setThrottle(thr + does(P_LESS, P_MORE) * dt * 0.8);
      if (does(P_STOP) > 0.5) stop = 1; run = does(P_RUN) > 0.5;
      const double sx = does(P_SEE_LEFT, P_SEE_RIGHT), sy = does(P_SEE_UP, P_SEE_DOWN) * pad.over; look.turning = sx != 0 || sy != 0;
      if (look.turning) { look.yaw -= sx * ab(sx) * 2.6 * dt; look.pitch = clampd(look.pitch + sy * ab(sy) * 1.6 * dt, -1.3, 1.3); look.since = 0; }
      const u32 fresh = (pad.pressed | pad.tapped) & ~gpPrev; static const signed char ACT[] = {JUMP, GEAR, FLAPS, SMOKE, CAMERA, LIGHTS, EXIT, REPAIR, MAP_, HUD_, PAUSE};
      for (int i = PRESSES; i < P_STRAIGHT; i++) if (fresh >> i & 1 && acts < 6 && !(i == P_LIGHTS && walk) && !(i == P_REPAIR && !walk) && !(i == P_JUMP && !walk)) out[13 + acts++] = ACT[i - PRESSES];
      if (fresh >> P_STRAIGHT & 1) { look.yaw = look.pitch = 0; look.dist = 1; look.since = 1e9; }
      gpPrev = pad.pressed; pad.tapped = 0;
    } else look.turning = 0;
    out[11] = thr != was; out[12] = acts;
    if (vehicle == WALK) { // on foot: the stick (or WASD) is where to go, relative to the camera (main.js turns it into the world)
      double x = clampd(roll + yaw, -1, 1), y = clampd(-pitch, -1, 1); const double m = hyp2(x, y); if (m > 1) { x /= m; y /= m; }
      const bool analog = active || pushed; // (a stick pushed right out runs; on keys, Shift runs)
      out[8] = x; out[9] = y; out[10] = has(SHIFT) || run || (analog && hyp2(x, y) > 0.9);
      out[5] = out[6] = out[7] = out[0] = out[1] = out[2] = 0; out[3] = 0; out[4] = 1; return;
    }
    if (car) { // W / up / stick forward / GAS = go; S / down / stick back / BRAKE = brake, then reverse once stopped
      const double p = clampd(pitch, -1, 1);
      out[5] = clampd(hi(hi(hi(-p, (double)gas), gpGas), has(SHIFT) ? 1.0 : 0.0), 0, 1); out[6] = clampd(hi(hi(p, (double)brake), gpRev), 0, 1);
      out[7] = stop; out[4] = 0; out[3] = out[5]; out[0] = 0; out[1] = clampd(roll + yaw, -1, 1); out[2] = 0; return;
    }
    out[5] = out[6] = out[7] = 0;
    if (invert) pitch = -pitch;
    out[0] = clampd(pitch, -1, 1); out[1] = clampd(roll, -1, 1); out[2] = clampd(yaw, -1, 1); out[3] = thr; out[4] = stop;
  }
};
}

EX(ctlNew) game::Controls* ctlNew() { auto* c = (game::Controls*)halloc(sizeof(game::Controls)); memset(c, 0, sizeof *c); for (int& o : c->owner) o = -1; c->look.dist = 1; c->look.since = 1e9; c->pad.dead = 0.12; c->pad.over = 1; return c; }
EX(ctlKey) void ctlKey(game::Controls* c, int key, int down) { c->hold(key, down); } // (held only, no press: the tools)
EX(ctlThrottle) void ctlThrottle(game::Controls* c, double t) { c->setThrottle(t); }
EX(ctlVehicle) void ctlVehicle(game::Controls* c, int kind) { c->setVehicle(kind); }
EX(ctlPedal) void ctlPedal(game::Controls* c, int which, int on) { (which ? c->brake : c->gas) = on; c->show(); }
EX(ctlFinger) void ctlFinger(game::Controls* c, int role, int what, int id, double x, double y) { c->finger(role, what, id, x, y); }
EX(ctlArea) void ctlArea(game::Controls* c, int role, double l, double t, double w, double h, double r) { if (role >= 0 && role < game::Controls::ROLES) c->area[role] = {l, t, w, h, r}; }
EX(ctlPad) void ctlPad(game::Controls* c, int on, const double* v) { c->padIs(on, v); } // (v: its axes, then its buttons)
EX(ctlBind) void ctlBind(game::Controls* c, int what, int by) { c->bind(what, by); } // (Does; by: see HALF)
EX(ctlTilt) void ctlTilt(game::Controls* c, double x, double y, double angle) { c->tilt(x, y, angle); }
EX(ctlStep) double* ctlStep(game::Controls* c, double dt) { c->step(dt); return c->out; }
EX(ctlOut) double* ctlOut(game::Controls* c) { return c->out; } // (as the last step left them)
EX(ctlIdle) void ctlIdle(game::Controls* c, double dt) { c->idle(dt); }
EX(ctlLook) double* ctlLook(game::Controls* c) { return &c->look.yaw; } // yaw, pitch, how near: read and set by the cameras (src/cameras.js)
EX(ctlHeld) int ctlHeld(game::Controls* c) { return c->look.held(); } // 2: a finger on it, 1: let go a moment ago, 0: left alone
