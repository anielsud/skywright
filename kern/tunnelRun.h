// The wind tunnel as it runs (src/windTunnel.js, src/tunnelK.js): the page puts in its controls and what the screen is, one call a frame does the rest, and numbers, codes and a few events
// come back. The words, the sliders, the chart's canvas and three's objects are the page's.
//   the controls   speed, angles (held, swept or swinging on the free pivot), elevator, ailerons, rudder, flaps, the air, the smoke's look; the buttons (tunDo)
//   a frame        the analysis (stall angle, balance) when something changed; the sums (tunnel.h); the smoke told and traced (flow.h); the arrows, their labels' places on the screen,
//                  the gauges, verdicts and tips as codes; the lift curve; what the sound needs; the camera; the quality governor
//   on their own   the chart's points (tunChart), the smoke rake's pieces (tunRake), the camera's drags and zoom (tunDo, moved at once)
#pragma once
#include "tunnel.h"
namespace game {
// (the numbers, by name: src/tunnelK.js finds them by these lists)
#define TUN_IN(X) X(V) X(aoa) X(beta) X(elev) X(ail) X(rud) X(flaps) X(pivot) X(mode) X(air) X(held) X(sweeping) X(th) X(ps) X(thd) X(psd) \
  X(car) X(heli) X(wingArea) X(finArea) X(stall) X(radius) X(span) X(y0) X(aspect) X(wpx) X(hpx)
#define TUN_OUT(X) X(events) X(scaleN) X(sliderV) X(said) X(saidM) X(saidAoa) X(saidBeta) X(mach) X(stallFrac) X(stalled) X(stallAt) X(liftMax) X(margin) X(pitchStiff) X(yawStiff) X(stallSharp) \
  X(rpm) X(fan) X(gain) X(rate) X(L) X(D) X(W) X(Y) X(liftSays) X(liftLooks) X(liftBar) X(dragOver) X(ld) X(ldSays) X(ldLooks) X(pitchSays) X(yawSays) X(boom) X(labelSays) X(ntips) X(studied) \
  X(maxV) X(maxMach) X(aoaMin) X(aoaMax) X(logPivot) X(logStalled) X(sweeps) X(logControls) X(logFlaps) \
  X(ema) X(slowT) X(fastT) X(frac) X(frames) X(msSum) X(worst) X(timed)
#define TUN_ARRAY(X) X(F, 3) X(T, 3) X(Fw, 3) X(q, 4) X(tips, 3) X(dial, 3) X(arrow, 48) X(label, 12) X(camPos, 3) X(camQ, 4) X(needle, 3) X(fanAt, 1)

struct TunRun {
  Tunnel t; // (first: the smoke is told from it, tunSmoke)
#define TUN_N(n) double n;
#define TUN_A(n, k) double n[k];
  struct Nums { TUN_IN(TUN_N) TUN_OUT(TUN_N) TUN_ARRAY(TUN_A) } d;
#undef TUN_N
#undef TUN_A
  double seen[7], curveKey[8], curve[91], anaT, ui2T; i32 has, hasCurve, fewer; // (seen: what the analysis was last made for; curve: lift in kg each half degree, NaN: none yet)
  RoomMoves mv; double mass, chartW, chartH; // (what moves in the room, for shed.h; the vehicle's mass, and the chart's canvas as it was last told for: border/tunnel.h)
  V3 target, pan; double dTheta, dPhi, zoom; // (the orbit camera's: what it looks at, and what is still to be turned, shifted and zoomed)
  V3 eye; Qt facing; // (the camera that labels and pans go by: as the last frame drew with it; moved by a drag since, its new place and the way it looked before that)

  static constexpr double RAD = Tunnel::RAD, FROM = Tunnel::FROM, TO = Tunnel::TO, V_MIN = 3, V_MAX = 1020; // (m/s: a breeze to Mach 3)
  enum { E_SLIDE = 1, E_SWEPT = 2, E_SHOW = 4, E_VALUES = 8 };
  enum { O_SETUP, O_CAMERA, O_SLIDE, O_ZERO, O_FLAPS, O_AIR, O_MODE, O_SWEEP, O_CLEAR, O_PIVOT, O_NUDGE, O_ROTATE, O_PAN, O_DOLLY, O_RECORD, O_SAY, O_AGAIN };
  enum { P_MAGIC, P_VERY, P_STABLE, P_JUST, P_WEAK, P_FLIP }; enum { Y_MAGIC, Y_STABLE, Y_WEAK, Y_SPIN }; // (the verdicts' words: windTunnel.js PITCH, YAW)
  enum { T_STALL, T_SUPER, T_BARRIER, T_SNAP, T_FLIPTAIL, T_NOTAIL, T_JUST, T_HEAVY, T_NOFIN, T_SMALLFIN, T_DOWN, T_SHORT, T_ENOUGH, T_FLAPS, T_ELEVUP, T_ELEVDOWN, T_AIL, T_RUD, T_SLICK, T_SWINGS, T_TRYSPEED, T_PLAY }; // (the tips': TIPS)

  void begin() {
    d.V = 50; d.aoa = 4; d.stallAt = NONE_H; d.margin = NONE_H; d.aoaMin = 99; d.aoaMax = -99; d.ema = 16; d.frac = 1; d.y0 = 5; d.aspect = 1; d.span = 7; d.q[3] = 1; d.camQ[3] = 1; facing.w = 1; zoom = 1;
    for (double& c : curve) c = NONE_H;
  }
  double shownAoa() const { return d.pivot ? Tunnel::wrap(d.th) / RAD : d.aoa; }

  // ---- the sums
  void tell() { t.wind = d.V; t.aoa = d.aoa; t.beta = d.beta; t.free = d.pivot; t.held = d.held; t.wingArea = d.wingArea; t.span = d.span == 0 || d.span != d.span ? 1 : d.span; t.th = d.th; t.ps = d.ps; t.thd = d.thd; t.psd = d.psd; }
  // the stall angle and the balance at this speed, these controls and flaps: when one of them has changed (a slider being dragged: a few times a second is plenty)
  void analyse(Flight& f, double now) {
    const double key[7] = {jround(flog(d.V) * 40), d.flaps, d.elev, d.ail, d.rud, d.beta, d.air}; bool same = has; for (int i = 0; i < 7; i++) same = same && key[i] == seen[i];
    if (same || (has && now - anaT < 150)) return;
    memcpy(seen, key, sizeof key); has = 1; anaT = now; study(f);
  }
  void study(Flight& f) { tell(); t.study(f); d.stallAt = t.stallAt; d.liftMax = t.liftMax; d.margin = t.margin; d.pitchStiff = t.pitchStiff; d.yawStiff = t.yawStiff; d.stallSharp = f.h.stallSharp; d.studied = 1; }
  // dt s on: the sweep's angle, then what the air does to it (the pivot's swing with it)
  void physics(Flight& f, double dt) {
    if (d.sweeping && !d.pivot) { d.aoa = lo(TO, d.aoa + dt * 7); d.events = (i32)d.events | E_SLIDE; if (d.aoa >= TO) { d.sweeping = 0; d.events = (i32)d.events | E_SWEPT; } }
    tell(); t.step(f, dt); d.th = t.th; d.ps = t.ps; d.thd = t.thd; d.psd = t.psd; memcpy(d.F, t.F, 24); memcpy(d.T, t.T, 24); memcpy(d.Fw, t.Fw, 24); memcpy(d.q, t.q, 32); d.mach = t.mach; d.stallFrac = t.stallFrac; d.stalled = t.stalled; d.stallSharp = t.stallSharp;
  }

  // ---- what the controls say
  void said() {
    const double M = d.V / speedOfSound(0); d.saidM = M; d.said = M > 1.05 ? 0 : M > 0.95 ? 1 : d.V < 10 ? 2 : d.V < 35 ? 3 : d.V < 90 ? 4 : d.V < 260 ? 5 : 6;
    d.saidAoa = shownAoa(); d.saidBeta = d.pivot ? Tunnel::wrap(d.ps) / RAD : d.beta; d.sliderV = jround(1000 * flog(d.V / V_MIN) / flog(V_MAX / V_MIN));
  }
  // the gauges, verdicts and tips (kg)
  void read(const Flight& f) {
    const double W = f.h.mass, gLimit = f.h.gLimit; const bool aero = f.h.aeroTorque > 0; const double L = d.Fw[1] / GR, D = d.Fw[2] / GR; d.W = W; d.L = L; d.D = D; d.Y = d.Fw[0] / GR;
    const bool enough = L >= W * 0.98; d.liftSays = L < -W * 0.02 ? 0 : enough ? 1 : 2; d.liftLooks = L < 0 ? 2 : enough ? 0 : 1; d.liftBar = clampd(L / W, 0, 1) * 100; d.dragOver = D > W; // (looks: 0 good, 1 warn, 2 bad)
    const double ld = D > 0.05 ? L / D : NONE_H; d.ld = ld; d.ldSays = ld != ld ? 0 : ld > 15 ? 1 : ld > 8 ? 2 : ld > 3 ? 3 : ld > 0 ? 4 : 5; d.ldLooks = ld != ld || (ld > 3 && ld <= 8) ? 0 : ld > 8 ? 1 : 2; // (0 plain, 1 good, 2 warn)
    const double pm = d.margin, ps = d.pitchStiff, ys = d.yawStiff;
    const int pitch = !aero ? P_MAGIC : pm == pm ? (pm > 0.04 ? (pm > 0.6 ? P_VERY : P_STABLE) : pm > -0.01 ? P_JUST : P_FLIP) : ps > 0.004 ? P_STABLE : ps > -0.002 ? P_WEAK : P_FLIP;
    const int yaw = !aero ? Y_MAGIC : ys > 0.004 ? Y_STABLE : ys > -0.0005 ? Y_WEAK : Y_SPIN;
    d.pitchSays = pitch; d.yawSays = yaw; d.boom = d.mach > 1 && !d.stalled; d.labelSays = L >= W * 0.98 ? 1 : L < 0 ? 2 : 0;
    const double sw = 4.4; d.dial[0] = -(-2.2 + clampd(L / (2 * W), 0, 1) * sw); d.dial[1] = -(-2.2 + clampd(D / W, 0, 1) * sw); d.dial[2] = -(-2.2 + clampd(d.V / V_MAX, 0, 1) * sw); // (the desk's dials: lift 0 to twice the weight, drag to the weight, speed to Mach 3)
    int n = 0; auto tip = [&](int k) { if (n < 3) d.tips[n] = k; n++; }; const bool plane = d.wingArea > 0.5 && !d.heli;
    if (d.stalled) tip(T_STALL);
    if (d.mach > 1.02) tip(T_SUPER); else if (d.mach > 0.85) tip(T_BARRIER);
    if (gLimit < INF && L > W * gLimit * 1.1) tip(T_SNAP);
    if (pitch == P_FLIP) tip(d.finArea > 0 || d.wingArea > 0.5 ? T_FLIPTAIL : T_NOTAIL);
    else if (pitch == P_JUST || pitch == P_WEAK) tip(T_JUST);
    else if (pitch == P_VERY) tip(T_HEAVY);
    if (yaw == Y_SPIN) tip(d.finArea < 0.4 ? T_NOFIN : T_SMALLFIN);
    if (plane && d.V > 8 && !d.stalled) tip(L < 0 ? T_DOWN : L < W * 0.98 ? T_SHORT : T_ENOUGH);
    if (d.flaps > 0) tip(T_FLAPS);
    if (ab(d.elev) > 0.1) tip(d.elev > 0 ? T_ELEVUP : T_ELEVDOWN);
    if (ab(d.ail) > 0.1) tip(T_AIL);
    if (ab(d.rud) > 0.1) tip(T_RUD);
    if (plane && D > 0.05 && L / D > 15) tip(T_SLICK);
    if (d.pivot && pitch == P_STABLE && yaw == Y_STABLE) tip(T_SWINGS);
    if (d.mode == 0) tip(T_TRYSPEED);
    if (!n) tip(T_PLAY);
    d.ntips = lo(3, n);
  }

  // ---- arrows at the middle of the mass: lift (square to the wind), drag (along it), side force, and the weight to compare with. Twelve numbers each: there, its turn, the shaft's length, the head's place and size, where it stands (x), its tip
  void arrows(double mass) {
    const double W = mass * GR; auto length = [&](double F) { return ab(F) < W * 0.01 ? 0 : clampd(0.35 + 2.6 * sq(ab(F) / W), 0.35, 5.5); };
    const double* Fw = d.Fw; const double side = length(Fw[0]);
    const V3 dir[4] = {{0, sgn(Fw[1]) == 0 ? 1 : sgn(Fw[1]), 0}, {0, 0, sgn(Fw[2]) == 0 ? 1 : sgn(Fw[2])}, {sgn(Fw[0]) == 0 ? 1 : sgn(Fw[0]), 0, 0}, {0, -1, 0}};
    const double len_[4] = {length(Fw[1]), length(Fw[2]), side > 0.5 ? side : 0, length(W)};
    for (int i = 0; i < 4; i++) {
      double* o = d.arrow + i * 12; const double L = len_[i]; o[0] = L > 0.05; o[8] = i == 3 ? 0.25 : 0; if (!o[0]) continue;
      const V3 u = dir[i]; double r = u.y + 1; Qt q = r < 2.220446049250313e-16 ? Qt{0, 0, 1, 0} : Qt{u.z, 0, -u.x, r}; const double n = sq(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w); o[1] = q.x / n; o[2] = q.y / n; o[3] = q.z / n; o[4] = q.w / n; // (from +y to its way)
      const double hl = lo(0.34, L * 0.4); o[5] = L - hl; o[6] = L - hl; o[7] = hl / 0.34; put(o + 9, V3{o[8], d.y0, 0} + u * (L + 0.25)); // (the weight's: its own, below)
    }
  }
  // where each arrow's label goes on the screen: its tip as the last drawn camera saw it, kept on the screen (three numbers each: there, x, y)
  void labels() {
    const double tn = ftan(RAD * 0.5 * 48), near_ = 0.1, far_ = 400; const Qt qi = inv(facing);
    for (int i = 0; i < 4; i++) {
      const double* a = d.arrow + i * 12; double* o = d.label + i * 3; o[0] = 0; if (!a[0]) continue;
      const V3 tip = i == 3 ? V3{0.25, d.y0 - (a[5] + 0.34 * a[7]) - 0.25, 0} : get(a + 9);
      const V3 p = rot(tip - eye, qi); const double z = (-(far_ + near_) / (far_ - near_) * p.z - 2 * far_ * near_ / (far_ - near_)) / -p.z; if (z > 1) continue;
      const double x = p.x / (tn * d.aspect) / -p.z, y = p.y / tn / -p.z; o[0] = 1; o[1] = clampd((x * 0.5 + 0.5) * d.wpx, 60, d.wpx - 60); o[2] = clampd((-y * 0.5 + 0.5) * d.hpx, 70, d.hpx - 20);
    }
  }

  // ---- the lift curve: lift against angle, recorded as it goes; cleared when anything else changes
  void record() {
    const double key[8] = {jround(flog(d.V) * 40), d.flaps, d.elev, d.ail, d.rud, jround(d.pivot ? Tunnel::wrap(d.ps) / RAD : d.beta), d.air, d.pivot}; bool same = hasCurve; for (int i = 0; i < 8; i++) same = same && key[i] == curveKey[i];
    if (!same) { memcpy(curveKey, key, sizeof key); hasCurve = 1; for (double& c : curve) c = NONE_H; }
    const double a = shownAoa(); if (a < FROM || a > TO) return; curve[(int)(jround(a * 2) - 2 * FROM)] = d.Fw[1] / GR;
  }
  // the chart in a canvas w by h: [the angle lines' x (5), the zero line's y, the weight line's y, the dot (there, x, y), the stall (there, x, y, its angle), points, x y each]
  double* chart(double mass, double w, double h) {
    areset(); double* o = (double*)aalloc((15 + 182) * 8); double top = mass * 1.3, bot = -mass * 0.3; for (const double L : curve) if (L == L) { top = hi(top, L * 1.1); bot = lo(bot, L * 1.1); }
    const double pl = 34, pr = 8, pt = 8, pb = 18; auto X = [&](double a) { return pl + (a - FROM) / (TO - FROM) * (w - pl - pr); }; auto Y = [&](double L) { return pt + (top - L) / (top - bot) * (h - pt - pb); };
    for (int i = 0; i < 5; i++) o[i] = X(-10 + i * 10); o[5] = Y(0); o[6] = Y(mass);
    const double a = shownAoa(); o[7] = a >= FROM && a <= TO; o[8] = X(a); o[9] = Y(d.Fw[1] / GR);
    int n = 0, bi = 0; double at[91], lift[91]; for (int i = 0; i < 91; i++) if (curve[i] == curve[i]) { at[n] = FROM + i * 0.5; lift[n] = curve[i]; if (lift[n] > lift[bi]) bi = n; n++; }
    o[10] = 0; if (n > 1 && bi < n - 3 && lift[n - 1] < lift[bi] * 0.97 && d.stallSharp > 0) { o[10] = 1; o[11] = X(at[bi]); o[12] = Y(lift[bi]); o[13] = at[bi]; } // (the stall: the peak, once the curve has gone past it)
    o[14] = n; for (int i = 0; i < n; i++) { o[15 + i * 2] = X(at[i]); o[16 + i * 2] = Y(lift[i]); } return o;
  }

  // ---- the camera, round the model: three's orbit controls, as they were set
  void orbit() {
    V3 v = get(d.camPos) - target; double r = len(v), theta = 0, phi = 0; if (r != 0) { theta = jatan2(v.x, v.z); phi = facos(clampd(v.y / r, -1, 1)); }
    theta += dTheta * 0.05; phi += dPhi * 0.05; phi = hi(0, lo(PI * 0.62, phi)); phi = hi(1e-6, lo(PI - 1e-6, phi)); target = target + pan * 0.05; r = clampd(r * zoom, 3, 34);
    const double s = fsin(phi) * r; const V3 p = target + V3{s * fsin(theta), fcos(phi) * r, s * fcos(theta)}; put(d.camPos, p); eye = p; facing = {d.camQ[0], d.camQ[1], d.camQ[2], d.camQ[3]};
    V3 z = p - target; if (!(dot(z, z) > 0)) z = {0, 0, 1}; z = unit(z); V3 x = cross({0, 1, 0}, z); if (!(dot(x, x) > 0)) { z.z += 1e-4; z = unit(z); x = cross({0, 1, 0}, z); } x = unit(x); const Qt q = turnOf(x, cross(z, x), z); d.camQ[0] = q.x; d.camQ[1] = q.y; d.camQ[2] = q.z; d.camQ[3] = q.w;
    dTheta *= 0.95; dPhi *= 0.95; pan = pan * 0.95; zoom = 1;
  }
  void shift(double dx, double dy, double h) {
    const Qt q = facing; const double far_ = len(get(d.camPos) - target) * ftan(48.0 / 2 * PI / 180);
    pan = pan + rot({1, 0, 0}, q) * -(2 * dx * far_ / h) + rot({0, 1, 0}, q) * (2 * dy * far_ / h);
  }

  // ---- the buttons and drags
  void angles() { d.aoa = clampd(jround(Tunnel::wrap(d.th) / RAD * 2) / 2, FROM, TO); d.beta = clampd(jround(Tunnel::wrap(d.ps) / RAD * 2) / 2, -25, 25); }
  void setPivot(bool on) { d.pivot = on; d.sweeping = 0; if (on) { d.th = d.aoa * RAD; d.ps = d.beta * RAD; d.thd = d.psd = 0; d.logPivot = 1; } else angles(); }
  void act(int op, double a, double b, double c) {
    switch (op) {
      case O_SETUP: { // a comfortable cruise for planes, a fast drive for cars; and the model's scale: it fits the test section with room to swing round on the pivot
        d.V = d.car && d.wingArea < 0.5 ? 30 : d.stall - d.stall == 0 && d.stall > 0 ? clampd(d.stall * 1.6, 15, 260) : 60; d.aoa = d.wingArea > 0.5 ? 4 : 0; d.th = d.aoa * RAD;
        static const double SCALES[] = {1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 80, 100}; const double fit = 4.2 / d.radius; double n = 1;
        if (!(fit >= 1)) { n = 0; for (const double k : SCALES) if (1 / k <= fit) { n = k; break; } if (n == 0) n = __builtin_ceil(1 / fit); } d.scaleN = n; break; }
      case O_CAMERA: d.y0 = a; put(d.camPos, V3{-6.4, 7.0, -6.2}); target = {0, a, 0.8}; orbit(); eye = get(d.camPos); facing = {d.camQ[0], d.camQ[1], d.camQ[2], d.camQ[3]}; break;
      case O_SLIDE: { // (a: which; b: the slider's number)
        const int k = (int)a; if (k == 0) d.V = V_MIN * fpow(V_MAX / V_MIN, b / 1000); else if (k == 1) d.aoa = b; else if (k == 2) d.beta = b; else if (k == 3) d.elev = b; else if (k == 4) d.ail = b; else d.rud = b;
        if (k == 1 || k == 2) { d.sweeping = 0; if (d.pivot) { (k == 1 ? d.th : d.ps) = b * RAD; d.thd = d.psd = 0; } } if (k >= 3) d.logControls = 1; break; }
      case O_ZERO: { const int k = (int)a; if (k == 2) d.beta = 0; else if (k == 3) d.elev = 0; else if (k == 4) d.ail = 0; else if (k == 5) d.rud = 0; if (k == 2 && d.pivot) d.ps = d.psd = 0; break; }
      case O_FLAPS: d.flaps = a; if (a > 0) d.logFlaps = 1; break;
      case O_AIR: d.air = a; break;
      case O_MODE: d.mode = a; break;
      case O_SWEEP: if (d.pivot) setPivot(false); for (double& v : curve) v = NONE_H; d.aoa = FROM; d.sweeping = 1; d.sweeps++; break;
      case O_CLEAR: for (double& v : curve) v = NONE_H; break;
      case O_PIVOT: setPivot(a != 0); break;
      case O_NUDGE: d.thd += (a < 0.5 ? -1 : 1) * 0.7; d.psd += (b < 0.5 ? -1 : 1) * 0.5; break;
      case O_ROTATE: dTheta -= 2 * PI * a / c; dPhi -= 2 * PI * b / c; orbit(); break;
      case O_PAN: shift(a, b, c); orbit(); break;
      case O_DOLLY: zoom *= a; if (b == 0) orbit(); break; // (b: held for a pan that follows)
      case O_RECORD: record(); break;
      case O_SAY: said(); break;
      case O_AGAIN: has = 0; break; // (the next analysis is made whatever it was last made for)
    }
  }

  // ---- a frame. now: the clock (ms); budget: ms the smoke's lines may be traced in (0: no smoke to tell)
  void frame(Flight& f, Flow* flow, double dt, double now, double budget) {
    d.events = 0; if (fewer && flow) flow->fewer(d.frac); fewer = 0;
    analyse(f, now); physics(f, dt);
    if (flow) { flow->mode = (i32)d.mode; t.smoke(*flow); if (flow->tick(dt, d.V)) { const double B = budget * (d.frac < 1 ? 0.6 : 1), t0 = p_clock(); while (flow->more() && p_clock() - t0 <= B); } }
    d.rpm = lo(40, d.V / 4) * 60 / (2 * PI); d.fan = dt * (0.6 + lo(d.V, 400) / 18); // (props windmill; the fan turns)
    arrows(f.h.mass); labels(); record(); read(f);
    ui2T += dt; if (ui2T > 0.12) { ui2T = 0; d.events = (i32)d.events | E_SHOW; memcpy(d.needle, d.dial, 24); if (d.pivot || d.sweeping) { d.events = (i32)d.events | E_VALUES; } }
    const double sp = d.V; d.gain = lo(0.5, fpow(lo(sp, 340) / 120, 1.4) * 0.3 + 0.02) * 2.2; d.rate = 0.7 + lo(1.2, sp / 250);
    d.maxV = hi(d.maxV, d.V); d.maxMach = hi(d.maxMach, d.mach); d.logStalled = d.logStalled || d.stalled; const double a = shownAoa(); d.aoaMin = lo(d.aoaMin, a); d.aoaMax = hi(d.aoaMax, a);
    orbit(); d.camPos[0] = clampd(d.camPos[0], -40, 40); d.camPos[1] = clampd(d.camPos[1], 0.6, 23); d.camPos[2] = clampd(d.camPos[2], -48, 50); // (kept in the hall, above the floor)
    eye = get(d.camPos); facing = {d.camQ[0], d.camQ[1], d.camQ[2], d.camQ[3]};
    d.fanAt[0] -= d.fan; mass = f.h.mass; memcpy(mv.arrow, d.arrow, sizeof mv.arrow); mv.y0 = d.y0; mv.fan = d.fanAt[0]; memcpy(mv.needle, d.needle, 24);
    govern(dt);
  }
  // keep the frame rate: fewer smoke lines when it struggles, back up when there's room (told the smoke at the next frame's start)
  void govern(double dt) {
    const double ms = dt * 1000; d.frames++; if (d.frames > 5 && ms < 500) { d.msSum += ms; d.worst = hi(d.worst, ms); d.timed++; }
    if (ms > 100) return;
    d.ema += (ms - d.ema) * 0.05;
    if (d.ema > 24) { d.slowT += dt; d.fastT = 0; } else if (d.ema < 17.5) { d.fastT += dt; d.slowT = 0; } else d.slowT = d.fastT = 0;
    if (d.slowT > 1.5 && d.frac > 0.35) { d.frac = hi(0.35, d.frac - 0.15); d.slowT = 0; fewer = 1; }
    else if (d.fastT > 5 && d.frac < 1) { d.frac = lo(1, d.frac + 0.15); d.fastT = 0; fewer = 1; }
  }
};

// the smoke rake: one nozzle a streamline, on vertical feed pipes from a manifold on the floor. [how many, then five numbers a piece: what (0 nozzle, 1 feed pipe, 2 spur, 3 manifold), x, y, z, length]
static double* tunRakeOf(const Flow& F) {
  areset(); const int N = F.nRake; double* o = (double*)aalloc((1 + (3 * N + 1) * 5) * 8); int n = 0; auto piece = [&](double k, double x, double y, double z, double l) { double* p = o + 1 + n++ * 5; p[0] = k; p[1] = x; p[2] = y; p[3] = z; p[4] = l; };
  for (int i = 0; i < N; i++) { const V3 p = F.seeds.p[i].w; piece(0, p.x, p.y, p.z - 0.2, 0.4); }
  const double z0 = N ? F.seeds.p[0].w.z : 0; double a = INF, b = -INF;
  for (int i = 0; i < N; i++) {
    const double x = F.seeds.p[i].w.x, k = jround(x * 100); bool had = false; for (int j = 0; j < i; j++) had = had || jround(F.seeds.p[j].w.x * 100) == k; if (had) continue;
    double top = 0; for (int j = i; j < N; j++) if (jround(F.seeds.p[j].w.x * 100) == k) top = hi(top, F.seeds.p[j].w.y);
    const double col = k / 100; a = lo(a, col); b = hi(b, col); piece(1, col, (top + 0.05) / 2, z0 - 0.4, top + 0.05);
    for (int j = i; j < N; j++) if (jround(F.seeds.p[j].w.x * 100) == k) { const V3 p = F.seeds.p[j].w; piece(2, p.x, p.y, p.z - 0.5, 0.22); }
  }
  if (N) piece(3, (b + a) / 2, 0.09, z0 - 0.4, b - a + 0.6); o[0] = n; return o;
}

#define TUN_S(n) #n " "
#define TUN_T(n, k) #n ":" #k " "
static const char TUN_NAMES[] = TUN_IN(TUN_S) TUN_OUT(TUN_S) TUN_ARRAY(TUN_T);
#undef TUN_S
#undef TUN_T
EX(tunNames) const char* tunNames() { return TUN_NAMES; }
EX(tunNew) TunRun* tunNew() { TunRun* R = (TunRun*)halloc(sizeof(TunRun)); memset((void*)R, 0, sizeof *R); R->begin(); return R; }
EX(tunFree) void tunFree(TunRun* R) { hfree(R->t.strips); hfree(R); }
EX(tunMovers) RoomMoves* tunMovers(TunRun* R) { return &R->mv; }
EX(tunNums) double* tunNums(TunRun* R) { return (double*)&R->d; }
EX(tunDo) void tunDo(TunRun* R, int op, double a, double b, double c) { R->act(op, a, b, c); }
EX(tunFrame) void tunFrame(TunRun* R, double* d, const i32* n, Flow* flow, double dt, double now, double budget) { Vehicle A = fresh(d, n); Flight f(A); R->frame(f, flow, dt, now, budget); }
// (parts of a frame on their own, for what has no screen: what 0 the analysis, 1 the sums dt s on, 2 the gauges, verdicts and tips)
EX(tunPart) void tunPart(TunRun* R, double* d, const i32* n, int what, double dt, double now) { Vehicle A = fresh(d, n); Flight f(A); R->d.events = 0; if (what == 0) R->analyse(f, now); else if (what == 1) R->physics(f, dt); else R->read(f); }
EX(tunChart) double* tunChart(TunRun* R, double mass, double w, double h) { return R->chart(mass, w, h); }
EX(tunCurve) double* tunCurve(TunRun* R) { return R->curve; }
EX(tunRake) double* tunRake(const Flow* F) { return tunRakeOf(*F); }
EX(tunSmoke) void tunSmoke(TunRun* R, Flow* s) { R->t.smoke(*s); }
EX(tunStrips) double* tunStrips(TunRun* R) { return R->t.strips; }
}
