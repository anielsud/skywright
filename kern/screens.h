// What a cockpit's glass screens show, drawn from what its instruments read (cockpit.h Dials): the fighter's two displays, caution lamps and gear lights, the SR-71's triple display, an
// airliner's flight, navigation and engine displays, the maps, radars and dashboards of the rest; and the numbers on the fighter's head-up display. Each panel's screens lie side by side
// down one picture (kern/build/live.h has the quads they're on); each is drawn again at its own rate, and only if what it shows has changed. The page sends the renderer the rows that were
// (src/liveGlass.js), and says who else is about and, where a screen shows the ground, the map under it.
#pragma once
#include "ink.h"
#include "cockpit.h"
namespace game {
struct Seen { double x, y, z, kind, ground, col, name, len; }; // (someone about: kind: 0 a plane, 1 a helicopter, 2 a player, with a colour and a name: where in `names`, how long)
struct Around { const u8* map; i32 n; i32 many; double x0, z0, span, deep; const Seen* who; const char* names; }; // (map: n by n, the world's square from x0, z0, span across; none: 0; deep: the water under a boat, NaN: not known)

struct Panes {
  typedef const Dials& D; static constexpr double RAD = 0.017453292519943295, NM = 1852; static const u32 G = 0x5dff7a, GD = 0x2c8a42, WH = 0xffffff, CY = 0x4fd8e8, GR = 0x3fe03f, AMBER = 0xffb020, RED = 0xff3a2a, GREY = 0x9a9a9a;
  static double turn360(double d) { return d - 360 * fl(d / 360); }
  static double course(D S) { return turn360(S.hdg / RAD); }
  static Say hdg(D S) { const double d = turn360(jround(course(S))); return Say().i(d == 0 ? 360 : d, 3); }
  static double worldHdg(D S) { return S.hdg - S.north * RAD; }
  static void rel(D S, double x, double z, double& rx, double& fz) { const double c = fcos(worldHdg(S)), s = fsin(worldHdg(S)), dx = x - S.x, dz = z - S.z; rx = dx * c + dz * s; fz = dx * s - dz * c; } // (heading up: how far right, how far ahead)
  static bool overG(D S) { return (S.g == 0 ? 1 : S.g) > 7.5 || S.g < -2.5; }
  static Say& name(Say& t, const Around& A, const Seen& p) { const char* s = A.names + (int)p.name; for (int k = 0; k < (int)p.len && t.n < 48; k++) t.ch(s[k]); return t; }
  static void arrow(Ink& c, double x, double y, double nose, double wide, double foot, double notch) { c.path().to(x, y - nose).line(x + wide, y + foot).line(x, y + notch).line(x - wide, y + foot).close(); }

  // another player on a scope round cx, cy, R pixels for `range` metres, that shows bearings up to `arc` either side of the nose: where they are if that's on it, or an arrow pointing their
  // way on its edge with how far off they are, so they can always be found; their name beside either
  static void player(Ink& c, D S, const Around& A, const Seen& p, double cx, double cy, double R, double range, double arc = PI) {
    double rx, fz; rel(S, p.x, p.z, rx, fz); const double d = hyp2(rx, fz), b = jatan2(rx, fz); const u32 col = (u32)p.col; Say t; name(t, A, p).ch(' ');
    if (d <= range && ab(b) <= arc) {
      const double x = cx + rx / range * R, y = cy - fz / range * R; if (p.ground != 0) c.path().to(x, y - 6).line(x + 6, y + 4.5).line(x - 6, y + 4.5).close().stroke(col, 2); else c.disc(x, y, 5.5, col);
      c.text(SANS, t.i(hi(0, p.y * 3.28084 / 100)), x + 9, y - 8, 11, col, LEFT); return;
    }
    const double q = clampd(b, -arc, arc), x = clampd(cx + fsin(q) * R * 0.94, 12, 2 * cx - 12), y = hi(14, cy - fcos(q) * R * 0.94); const Ink::Hold o = c.o; c.move(x, y); c.turn(b); arrow(c, 0, 0, 9, 6.5, 4, 1); c.fill(col); c.o = o;
    const double far = d / NM, k = hyp2(cx - x, cy - y); far < 10 ? t.f(far, 1) : t.i(far); t.s("NM"); c.text(SANS, t, x + (cx - x) / hi(1, k) * 16 + (cx > x ? 0.5 : cx < x ? -0.5 : 0) * Ink::wide(SANS, t.b, t.n, 11), y + (cy - y) / hi(1, k) * 16, 11, col);
  }
  static void players(Ink& c, D S, const Around& A, double cx, double cy, double R, double range, double arc = PI) { for (int k = 0; k < A.many; k++) if (A.who[k].kind == 2) player(c, S, A, A.who[k], cx, cy, R, range, arc); }
  // the map round the aircraft, heading up (or `up`)
  static void ground(Ink& c, D S, const Around& A, double cx, double cy, double R, double range, double a, double up) { if (!A.map) return; const double k = R / range; const Ink::Hold o = c.o; c.move(cx, cy); if (up != 0) c.turn(-up); c.photo(A.map, A.n, (A.x0 - S.x) * k, (A.z0 - S.z) * k, A.span * k, a); c.o = o; }
  static void scale(Ink& c, double hd, double reach, double cx, double cy, double R, double small, double big, double in, double size) { // (a compass arc's ticks and numbers)
    for (double d = -fl(-(hd - reach) / 5) * 5; d <= hd + reach; d += 5) { const double t = (d - hd - 90) * RAD, x = fcos(t), y = fsin(t), l = d - 10 * fl(d / 10) != 0 ? small : big; c.seg(cx + x * R, cy + y * R, cx + x * (R - l), cy + y * (R - l), WH, reach == 45 ? 1.5 : 2); if (d - 30 * fl(d / 30) == 0) c.text(MONO, Say().i(turn360(d) / 10), cx + x * (R - in), cy + y * (R - in), size, WH); }
  }

  // ---- the fighter
  static void keys(Ink& c, double w, double h, const char* const* top, const char* const* low) { for (int k = 0; k < 5; k++) { const double x = 30 + k * 35 * (w - 44) / 184; c.text(MONO, top[k], x, 10, 9, G); c.text(MONO, low[k], x, h - 10, 9, G); } }
  // left: what the radar sees, heading up: its 120 degrees, range arcs, who's in it with their height in thousands of feet
  static void fighterRadar(Ink& c, D S, const Around& A, double w, double h) {
    c.wash(0x020604); const double cx = w / 2, cy = h - 30, R = h - 58, range = 40000; for (int k = 1; k <= 4; k++) c.ring(cx, cy, R * k / 4, -PI * 5 / 6, -PI / 6, GD, 1.5); auto ray = [&](double a, u32 col, double lw) { const double t = (a - 90) * RAD; c.seg(cx, cy, cx + fcos(t) * R, cy + fsin(t) * R, col, lw); };
    for (int a = -60; a <= 60; a += 30) ray(a, GD, 1.5); ray(fsin(S.t * 1.3) * 60, G, 2);
    for (int k = 0; k < A.many; k++) { const Seen& p = A.who[k]; if (p.kind == 2) continue; double rx, fz; rel(S, p.x, p.z, rx, fz); const double d = hyp2(rx, fz), x = cx + rx / range * R, y = cy - fz / range * R; if (d > range || d < 30 || y > cy) continue; c.rect(x - 4, y - 4, 8, 8, G); c.text(MONO, Say().i(hi(0, p.y * 3.28084 / 1000)), x + 7, y - 7, 10, G, LEFT); }
    players(c, S, A, cx, cy, R, range, PI / 3); c.path().to(cx, cy - 8).line(cx - 6, cy + 6).line(cx + 6, cy + 6).fill(G); c.text(MONO, "40", 30, 34, 11, G, LEFT); c.text(MONO, hdg(S), cx, 30, 12, G);
    static const char *const T[5] = {"CRM", "RWS", "NORM", "OVRD", "CNTL"}, *const L[5] = {"DTE", "TEST", "FLIR", "TFR", "SWAP"}; keys(c, w, h, T, L);
  }
  // right: the map, heading up, with a range ring, and the engine along the bottom
  static void fighterMap(Ink& c, D S, const Around& A, double w, double h) {
    c.wash(0x020604); const double cx = w / 2, cy = h * 0.58, R = h * 0.42, range = 8000; const Ink::Hold o = c.o; c.within(4, 22, w - 8, h - 70); ground(c, S, A, cx, cy, R, range, 0.85, worldHdg(S)); c.o = o; c.ring(cx, cy, R * 0.5, G, 1.5);
    c.within(4, 22, w - 8, h - 70); players(c, S, A, cx, cy, R, range); c.o = o; arrow(c, cx, cy, 9, 7, 7, 3); c.fill(WH); c.rect(0, h - 48, w, 48, 0x020604); const double n = jround(S.n1 * 100);
    c.text(MONO, Say().s("RPM ").i(n).ch('%'), 12, h - 36, 12, G, LEFT); c.text(MONO, Say().s("FTIT ").i(300 + 600 * S.egtJ), w - 12, h - 36, 12, G, RIGHT); c.frame(12, h - 26, w - 24, 8, GD, 1.5); c.rect(12, h - 26, (w - 24) * lo(1, n / 100), 8, S.ab != 0 ? AMBER : G);
    c.text(MONO, hdg(S), cx, 12, 12, G); c.text(MONO, "4 NM", 12, 32, 10, G, LEFT); c.text(MONO, S.ab != 0 ? "AB" : "MIL", w - 12, 32, 10, S.ab != 0 ? AMBER : G, RIGHT);
  }
  static void legend(Ink& c, double x, double y, double w, double h, const char* a, const char* b, bool on, u32 col) { const int n = b ? 2 : 1; c.rect(x, y, w, h, on ? col : 0x1a1408); for (int k = 0; k < n; k++) { const char* s = k ? b : a; c.text(SANS, s, x + w / 2, y + h * (k + 1) / (n + 1), lo(h / (n + 0.6), w / ((double)span(s) * 0.62)), on ? 0x1a1200 : 0x4a3d22); } }
  // the master caution (a stall, too much g) over the reheat's light
  static void cautionLamps(Ink& c, D S, const Around&, double w, double h) { c.wash(0x101113); const double b = S.t * 3; legend(c, 3, 3, w - 6, h * 0.55 - 4, "MASTER", "CAUTION", (S.stall != 0 || overG(S)) && b - fl(b) < 0.6, AMBER); legend(c, 3, h * 0.55 + 2, w - 6, h * 0.45 - 5, "AB", 0, S.ab != 0, 0xff7a1a); }
  // three greens: down and locked; red while it moves
  static void gearLamps(Ink& c, D S, const Around&, double w, double h) { c.wash(0x101113); const double P[3][2] = {{0.5, 0.3}, {0.22, 0.72}, {0.78, 0.72}}; for (auto& p : P) c.disc(w * p[0], h * p[1], h * 0.2, S.gearDown != 0 ? 0x41ff5a : 0x0e2412); if (S.gearMove != 0) c.rect(w * 0.42, h * 0.62, w * 0.16, h * 0.2, RED); }
  // the caution panels: a grid of legends, each lit while what it warns of is so
  static void cautions(Ink& c, D S, double w, double h, bool right) {
    struct Lamp { const char *a, *b; bool on; u32 col; }; const bool off = S.running == 0, fly = S.onGround == 0;
    const Lamp L[2][18] = {{{"FLCS", "FAULT"}, {"ENGINE", 0, off || S.engDmg > 0.5}, {"ELEC", "SYS", off}, {"HYD/OIL", "PRESS", off}, {"FUEL", "LOW"}, {"OVER", "G", overG(S)}, {"STALL", 0, S.stall != 0}, {"GEAR", "TRANSIT", S.gearMove != 0}, {"BRAKES", 0, S.brake != 0 && !fly}, {"AB", 0, S.ab != 0}, {"ANTI", "SKID"}, {"CADC"}, {"SEAT NOT", "ARMED", !fly && off}, {"CANOPY"}, {"HOOK"}, {"ECM"}, {"IFF"}, {"NWS", 0, !fly, 0x41ff5a}},
      {{"RADAR", "ALT", S.agl < 300 && fly}, {"INLET", "ICING"}, {"EQUIP", "HOT"}, {"ENG", "FIRE", S.engDmg > 0.75}, {"OXY", "LOW"}, {"AVIONICS"}, {"FWD FUEL", "LOW"}, {"AFT FUEL", "LOW"}, {"BUC"}, {"NUCLEAR"}, {"PROBE", "HEAT"}, {"ATF NOT", "ENGAGED"}, {"SPEED", "BRAKE", S.brake != 0 && fly}, {"DUAL FC"}, {"EEC"}, {"TO/LDG", "CONFIG", S.gearDown != 0 && fly && S.kt < 220}, {"OBOGS"}, {"MASTER", "ARM"}}};
    c.wash(0x202225); const double cw = w / 6, ch = h / 3, ww = cw - 6, hh = ch - 6; for (int k = 0; k < 18; k++) { const Lamp& l = L[right][k]; const double x = (k % 6) * cw + 3, y = (k / 6) * ch + 3, n = hi((double)span(l.a), l.b ? (double)span(l.b) : 0), size = lo(hh * (l.b ? 0.36 : 0.44), ww / (n * 0.62)); const u32 col = l.on ? 0x1a1200 : 0x8a7550;
      c.rect(x, y, ww, hh, l.on ? l.col ? l.col : AMBER : 0x3a2a12); c.text(SANS, l.a, x + ww / 2, y + hh * (l.b ? 0.32 : 0.5), size, col); if (l.b) c.text(SANS, l.b, x + ww / 2, y + hh * 0.7, size, col); }
  }
  static void cautionLeft(Ink& c, D S, const Around&, double w, double h) { cautions(c, S, w, h, false); }
  static void cautionRight(Ink& c, D S, const Around&, double w, double h) { cautions(c, S, w, h, true); }
  // the SR-71's: knots, Mach, height
  static void sr71Triple(Ink& c, D S, const Around&, double w, double h) { c.wash(0x222428); const double q = (h - 8) / 3; Say L[3]; L[0].s("KEAS ").i(S.kt); L[1].s("MACH ").f(S.mach, 2); L[2].s("ALT ").i(jround(S.alt / 10) * 10); for (int k = 0; k < 3; k++) { const double y = 4 + k * q; c.rect(8, y + 2, w - 16, q - 4, 0x05070a); c.text(MONO, L[k], w / 2, y + q / 2, q - 10, 0xffb347); } }

  // ---- the airliner (a 737's)
  static void sky(Ink& c, D S, double cx, double cy, double ppd, double wide, double high) { c.move(cx, cy); c.turn(-S.roll); c.move(0, S.pitch / RAD * ppd); c.rect(-wide, -high, wide * 2, high, 0x2470d6); c.rect(-wide, 0, wide * 2, high, 0x8b5428); }
  static void tape(Ink& c, double x, double cy, double val, double step, double ppu, bool left, double say, double size) {
    c.rect(x, 36, 50, 136, 0x4a4f58); const Ink::Hold o = c.o; c.within(x, 36, 50, 136);
    for (double v = fl((val - 70 / ppu) / step) * step; v <= val + 70 / ppu; v += step) { if (v < 0) continue; const double y = cy - (v - val) * ppu, k = jround(v / step); c.seg(left ? x + 50 : x, y, left ? x + 42 : x + 8, y, WH, 1.5); if (k - 2 * fl(k / 2) == 0) c.text(MONO, Say().i(v), x + 25, y, 10, WH); }
    c.o = o; c.rect(x - 2, cy - 11, 54, 22, 0); c.frame(x - 2, cy - 11, 54, 22, WH, 2.5); c.text(MONO, Say().i(say), x + 25, cy, size, WH);
  }
  // the attitude, the bank's scale, tapes of speed and height, the climb, a heading arc, the modes
  static void airlinerPFD(Ink& c, D S, const Around&, double, double) {
    c.wash(0); const double cx = 160, cy = 106, ppd = 4.2; const Ink::Hold o = c.o; c.path().round(80, 36, 160, 136, 16).clip(); c.o.x0 = (int)hi(o.x0, o.e + 80); c.o.x1 = (int)lo(o.x1, o.e + 240); c.o.y0 = (int)hi(o.y0, o.f + 36); c.o.y1 = (int)lo(o.y1, o.f + 172);
    sky(c, S, cx, cy, ppd, 300, 600); c.seg(-300, 0, 300, 0, WH, 2); for (int k = -12; k <= 12; k++) { if (!k) continue; const double p = k * 2.5, y = -p * ppd, L = k % 4 == 0 ? 28 : k % 2 == 0 ? 16 : 7; c.seg(-L, y, L, y, WH, 1.5); if (k % 4 == 0) { const Say t = Say().i(ab(p)); c.text(MONO, t, -L - 11, y, 10, WH); c.text(MONO, t, L + 11, y, 10, WH); } } c.o = o;
    c.ring(cx, cy, 62, PI * 1.2, PI * 1.8, WH, 1.5); static const int BANK[] = {-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60}; for (const int d : BANK) { const double t = (d - 90) * RAD, l = d % 30 ? 5 : 9; c.seg(cx + fcos(t) * 62, cy + fsin(t) * 62, cx + fcos(t) * (62 + l), cy + fsin(t) * (62 + l), WH, 1.5); }
    { const double t = -S.roll - PI / 2; c.path().to(cx + fcos(t) * 60, cy + fsin(t) * 60).line(cx + fcos(t + 0.09) * 50, cy + fsin(t + 0.09) * 50).line(cx + fcos(t - 0.09) * 50, cy + fsin(t - 0.09) * 50).fill(WH); }
    const double B[3][2] = {{112, 30}, {178, 30}, {157, 6}}; for (auto& b : B) { c.rect(b[0], 103, b[1], 6, 0x111111); c.frame(b[0], 103, b[1], 6, 0xffd21a, 2.5); }
    tape(c, 14, cy, S.kt, 10, 2, true, S.kt, 13); tape(c, 256, cy, S.alt, 100, 0.2, false, jround(S.alt / 20) * 20, 12);
    { const double x = 309, f = clampd(S.vs / 6000, -1, 1), y = cy - (f < 0 ? -1 : 1) * sq(ab(f)) * 62; c.rect(x, 44, 10, 124, 0x4a4f58); c.seg(x + 10, cy, x, y, WH, 2); if (ab(S.vs) > 400) c.text(MONO, Say().i(jround(S.vs / 50) * 50), 296, S.vs > 0 ? 30 : 182, 9, WH); }
    static const char* const M[3] = {"MCP SPD", "LNAV", "VNAV PTH"}; for (int k = 0; k < 3; k++) { c.frame(78 + k * 56, 4, 54, 18, 0x777777, 1); c.text(MONO, M[k], 105 + k * 56, 13, 9, GR); }
    c.within(70, 182, 180, 74); c.disc(160, 296, 100, 0x4a4f58); scale(c, S.hdg / RAD, 45, 160, 296, 100, 5, 10, 18, 10); c.o = o; c.rect(146, 184, 28, 14, 0); c.frame(146, 184, 28, 14, WH, 1); c.text(MONO, hdg(S), 160, 191, 10, WH); if (S.stall != 0) c.text(MONO, "STALL", 160, 150, 14, RED);
  }
  // the map under a compass arc, a range ring, who's about
  static void airlinerND(Ink& c, D S, const Around& A, double, double) {
    c.wash(0); const double cx = 160, cy = 236, R = 196, range = 20000; const Ink::Hold o = c.o; c.path().arc(cx, cy, R, 0, 2 * PI).clip(); ground(c, S, A, cx, cy, R, range, 0.55, worldHdg(S)); c.o = o; c.ring(cx, cy, R, PI * 1.25, PI * 1.75, WH, 2); scale(c, S.hdg / RAD, 46, cx, cy, R, 7, 13, 24, 12);
    c.dash = 5; c.gap = 6; c.ring(cx, cy, R / 2, PI * 1.15, PI * 1.85, WH, 1.2); c.dash = 0;
    for (int k = 0; k < A.many; k++) { const Seen& p = A.who[k]; if (p.kind == 2) continue; double rx, fz; rel(S, p.x, p.z, rx, fz); const double x = cx + rx / range * R, y = cy - fz / range * R; if (hyp2(x - cx, y - cy) <= R && y <= cy) c.path().to(x, y - 5).line(x + 5, y).line(x, y + 5).line(x - 5, y).fill(CY); }
    players(c, S, A, cx, cy, R, range, PI / 4); c.path().to(cx, cy - 16).line(cx - 9, cy + 6).line(cx + 9, cy + 6).close().stroke(WH, 2); c.text(MONO, Say().s("GS ").i(S.spd * 1.944).s("  TAS ").i(S.kt), 6, 12, 12, WH, LEFT);
    c.frame(130, 4, 60, 18, WH, 1.5); c.text(MONO, Say().s("HDG ").s(ended(hdg(S))), 160, 13, 11, WH); c.text(MONO, "MAG", 210, 13, 11, GR); c.text(MONO, "10", cx + 6, cy - R / 2 - 6, 11, WH, LEFT);
  }
  static const char* ended(const Say& s) { static char b[64]; memcpy(b, s.b, (u32)s.n); b[s.n] = 0; return b; }
  // two engines' fan speeds and temperatures, fuel flow; the gear and the flaps beside them
  static void airlinerENG(Ink& c, D S, const Around&, double, double h) {
    c.wash(0); auto dial = [&](double x, double y, double r, double f, const Say& v) { const double t = PI + f * PI * 1.15; c.path().to(x, y).arc(x, y, r, PI, PI + hi(0.001, f) * PI * 1.15).fill(0x5a5a5a); c.ring(x, y, r, PI, PI * 2.15, WH, 2.5); c.ring(x, y, r, PI * 2.1, PI * 2.15, 0xf2453b, 2.5); c.seg(x, y, x + fcos(t) * r, y + fsin(t) * r, WH, 2); c.rect(x - 4, y - 18, 42, 16, 0); c.frame(x - 4, y - 18, 42, 16, WH, 1); c.text(MONO, v, x + 17, y - 10, 11, WH); };
    const double n = clampd(S.n1, 0, 1.05), egt = 350 + 550 * S.egtJ, ff = 0.4 + 2.6 * n * n; const u32 PALE = 0xcfcfcf; c.text(MONO, "TAT +12c", 8, 10, 10, WH, LEFT); c.text(MONO, S.thr > 0.9 ? "TO" : "CRZ", 150, 10, 10, GR, RIGHT);
    dial(40, 72, 30, n, Say().f(n * 100, 1)); dial(118, 72, 30, n * 0.998, Say().f(n * 99.8, 1)); c.text(MONO, "N1", 79, 92, 11, CY); dial(40, 150, 26, egt / 1000, Say().i(egt)); dial(118, 150, 26, egt / 1004, Say().i(egt * 1.006)); c.text(MONO, "EGT", 79, 168, 11, CY);
    c.text(MONO, Say().s("FF/FU  ").f(ff, 2).s("  ").f(ff, 2), 8, 190, 10, PALE, LEFT); c.text(MONO, "OIL P   44    45", 8, 205, 10, PALE, LEFT); c.text(MONO, "OIL T   88    86", 8, 220, 10, PALE, LEFT); c.text(MONO, "FUEL  4.1  4.6  4.1", 8, 235, 10, WH, LEFT); c.rect(158, 0, 2, h, 0); c.text(MONO, "GEAR", 240, 30, 11, CY);
    const bool dn = S.gearDown != 0, mv = S.gearMove != 0; const double L[3][2] = {{218, 46}, {180, 66}, {256, 66}}; for (auto& p : L) { const u32 col = dn ? GR : AMBER; c.frame(p[0] - 18, p[1] - 7, 36, 15, dn || mv ? col : 0x444444, 1.5); if (dn || mv) c.text(MONO, dn ? "DOWN" : "TRAN", p[0], p[1] + 1, 9, col); }
    static const double F[4] = {0, 5, 15, 30}; static const char* const N[4] = {"UP", "5", "15", "30"}; const int k = S.flaps > 0 && S.flaps < 4 ? (int)S.flaps : 0; const double x = 300, y0 = 110, H = 110; c.text(MONO, "FLAPS", 240, 104, 11, CY); c.frame(x - 6, y0, 12, H, WH, 1.5);
    for (int q = 0; q < 4; q++) { const double y = y0 + F[q] / 30 * H; c.seg(x - 10, y, x - 6, y, WH, 1.5); c.text(MONO, N[q], x - 14, y, 9, WH, RIGHT); } if (k) c.rect(x - 5, y0, 10, F[k] / 30 * H, WH); c.text(MONO, N[k], 240, 124, 14, GR);
  }
  static void airlinerGear(Ink& c, D S, const Around&, double w, double h) { c.wash(0x4b555f); const double P[3][2] = {{0.5, 0.28}, {0.135, 0.77}, {0.865, 0.77}}; for (auto& p : P) { const double x = w * p[0], y = h * p[1]; c.rect(x - 8, y - 6, 16, 12, 0x0c0d0e); c.rect(x - 6, y - 4, 12, 8, S.gearMove != 0 ? RED : S.gearDown != 0 ? 0x41ff5a : 0x13271a); } }
  // the small spare attitude, with the speed and the height
  static void airlinerISFD(Ink& c, D S, const Around&, double w, double h) {
    c.wash(0); const double cx = w / 2, cy = h / 2; const Ink::Hold o = c.o; c.within(12, 8, w - 24, h - 16); sky(c, S, cx, cy, 1.6, 80, 160); c.seg(-80, 0, 80, 0, WH, 1); c.o = o; c.rect(cx - 14, cy - 1, 10, 3, 0xffd21a); c.rect(cx + 4, cy - 1, 10, 3, 0xffd21a); c.rect(cx - 1.5, cy - 1.5, 3, 3, 0xffd21a);
    c.text(MONO, Say().i(S.kt), 2, h - 5, 8, WH, LEFT); c.text(MONO, Say().i(jround(S.alt / 10) * 10), w - 2, h - 5, 8, WH, RIGHT);
  }

  // ---- compasses and charts
  // a magnetic compass's card sliding past its line, 60 degrees across: a dial's round face, or a strip
  static void card(Ink& c, D S, double w, double h, bool round) {
    c.wash(0x060708); const Ink::Hold o = c.o; if (round) c.path().arc(w / 2, h / 2, w * 0.46, 0, 2 * PI).clip(); const double ppd = w / 60, hd = course(S), y0 = h * 0.22, H = h * 0.56; c.rect(0, y0, w, H, 0xe8e4d6);
    for (double d = fl((hd - 35) / 5) * 5; d <= hd + 35; d += 5) { const double x = w / 2 + (d - hd) * ppd; const int q = (int)jround(turn360(d)) % 360; c.rect(x - 1, y0, 2, q % 10 ? H * 0.22 : H * 0.36, 0x111111); if (q % 30) continue; const Say t = q % 90 ? Say().i(q / 10) : Say().ch("NESW"[q / 90]); c.text(SANS, t, x, y0 + H * 0.68, H * 0.42, 0x111111); }
    c.o = o; c.rect(w / 2 - 1.5, h * 0.12, 3, h * 0.76, 0xe0412b);
  }
  static void compassRound(Ink& c, D S, const Around&, double w, double h) { card(c, S, w, h, true); }
  static void compassStrip(Ink& c, D S, const Around&, double w, double h) { card(c, S, w, h, false); }
  // a binnacle's, from above: it turns so that north stays north
  static void compassRose(Ink& c, D S, const Around&, double w, double h) {
    c.wash(0x0a0b0c); const double cx = w / 2, cy = h / 2, R = w * 0.48; const Ink::Hold o = c.o; c.move(cx, cy); c.turn(-course(S) * RAD); c.disc(0, 0, R, 0xe8e4d6); for (int d = 0; d < 360; d += 10) { const double a = d * RAD, L = d % 30 ? 0.12 : 0.2, x = fsin(a) * R, y = -fcos(a) * R; c.seg(x * 0.97, y * 0.97, x * (0.97 - L), y * (0.97 - L), 0x111111, 1.5); }
    for (int k = 0; k < 4; k++) { c.text(SANS, Say().ch("NESW"[k]), 0, -R * 0.55, R * 0.3, k ? 0x111111 : 0xc41e1e); c.turn(PI / 2); } c.o = o; c.rect(cx - 1.5, cy - R, 3, R * 0.35, 0xe0412b);
  }
  // a chart, north up: the vessel along its course, a range ring; the speed, the course and (afloat) the depth
  static void chart(Ink& c, D S, const Around& A, double w, double h, double range, bool water) {
    c.wash(0x1f5fa8); const double cx = w / 2, cy = h * 0.46, R = h * 0.42; ground(c, S, A, cx, cy, R, range, 1, 0); c.dash = c.gap = 4; c.path().arc(cx, cy, R * 0.5, 0, 2 * PI).stroke(WH, 1.2, 0.7); c.dash = 0;
    const Ink::Hold o = c.o; c.move(cx, cy); c.turn(worldHdg(S)); arrow(c, 0, 0, 11, 7, 8, 4); c.fill(0x111111); c.stroke(WH, 1.5); c.seg(0, -12, 0, -R * 0.9, 0xff3b3b, 2); c.o = o;
    Say t; t.s("SOG "); if (S.metric != 0) t.i(S.kmh).s(" KM/H"); else if (water) t.f(S.spd * 1.944, 1).s(" KN"); else t.i(S.mph).s(" MPH"); t.s("  COG ").i(course(S), 3); if (water && A.deep == A.deep) { t.s("  DPT "); if (A.deep > 0) t.i(A.deep); else t.s("--"); t.ch('m'); } c.rect(0, h * 0.9, w, h * 0.1, 0x0a0e14, 0.85); c.text(SANS, t, w / 2, h * 0.95, jround(h * 0.055), 0xe8e8e2);
  }
  static void chartBoat(Ink& c, D S, const Around& A, double w, double h) { chart(c, S, A, w, h, 1500, true); }
  static void chartRoad(Ink& c, D S, const Around& A, double w, double h) { chart(c, S, A, w, h, 2500, false); }
  // a boat's radar, heading up: the land as echoes, a sweep, other players
  static void boatRadar(Ink& c, D S, const Around& A, double w, double h) {
    c.wash(0x05080a); const double cx = w / 2, cy = h / 2, R = lo(w, h) * 0.45, range = 1400, t = S.t * 2.4; const Ink::Hold o = c.o; c.path().arc(cx, cy, R, 0, 2 * PI).clip(); ground(c, S, A, cx, cy, R, range, 0.55, worldHdg(S)); c.tint(0x3cff78); c.path().to(cx, cy).arc(cx, cy, R, t - 0.7, t).glow(0x3cff78, 0.35, cx, cy, R); c.o = o;
    static const double RINGS[] = {0.33, 0.66, 1}; for (const double k : RINGS) c.ring(cx, cy, R * k, 0x1f6f3a, 1.5); c.seg(cx, cy, cx, cy - R, 0x7dffa8, 1.5); c.text(MONO, "0.75 NM", 34, 14, 13, 0x7dffa8); players(c, S, A, cx, cy, R, range);
  }
  // the sport plane's moving map, heading up: the route ahead, a range ring; speed, track and height over it
  static void planeMap(Ink& c, D S, const Around& A, double w, double h) {
    c.wash(0x3d6b3a); const double cx = w / 2, cy = h * 0.74, R = h * 0.62; const u32 PALE = 0xf0f0e8; ground(c, S, A, cx, cy, R, 6000, 1, worldHdg(S)); c.ring(cx, cy, R * 0.5, PI * 1.1, PI * 1.9, PALE, 1.5); c.text(MONO, "2", cx + R * 0.5 * fcos(-PI * 0.3), cy + R * 0.5 * fsin(-PI * 0.3) - 8, 12, PALE);
    c.seg(cx, cy, cx, 30, 0xe040e0, 4); c.path().to(cx, cy - 10).line(cx - 9, cy + 8).line(cx + 9, cy + 8).fill(0xf8f8f8); c.rect(0, 0, w, 26, 0x0a0b0c); c.rect(0, h - 22, w, 22, 0x0a0b0c);
    c.text(SANS, Say().s("GS ").i(S.kt).s("KT"), 8, 13, 16, 0xf2f2ee, LEFT); c.text(SANS, Say().s("TRK ").i(course(S), 3).s("\xc2\xb0"), w / 2, 13, 16, 0xe040e0); c.text(SANS, Say().i(jround(S.alt / 10) * 10).s("FT"), w - 8, 13, 16, 0x7cf29a, RIGHT); static const char* const M[4] = {"MAP", "WPT", "AUX", "NRST"}; for (int k = 0; k < 4; k++) c.text(SANS, M[k], (k + 0.5) * (w / 4), h - 11, 13, 0xe8e8e2);
  }

  // ---- cars, bikes and boats
  static Say pace(D S) { return Say().i(S.metric != 0 ? S.kmh : S.mph); }
  static const char* unit_(D S) { return S.metric != 0 ? "KM/H" : "MPH"; }
  // a race truck's: shift lights, the gear big, the speed, the revs, a brake light
  static void raceDash(Ink& c, D S, const Around&, double, double) {
    c.wash(0x050607); const double b = S.t * 8; const bool flash = S.rpmK > 0.97 && b - fl(b) < 0.5; const int lit = S.running != 0 ? (int)jround(clampd((S.rpmK - 0.45) / 0.5, 0, 1) * 10) : 0;
    for (int k = 0; k < 10; k++) { const bool on = k < lit && !flash; c.path().round(14 + k * 23, 7, 18, 11, 3).fill(k < 5 ? on ? 0x3ccf6a : 0x0f2a17 : k < 8 ? on ? 0xf2b705 : 0x2e2408 : on ? 0xe23b3b : 0x2e0f0f); }
    c.text(SANS, S.gearNo < 0 ? Say().ch('R') : S.gearNo == 0 ? Say().ch('N') : Say().i(S.gearNo), 52, 62, 58, S.gearNo == 0 ? 0x3ccf6a : WH); c.text(SANS, pace(S), 172, 52, 40, 0x64e0ff); c.text(SANS, unit_(S), 172, 80, 13, GREY); c.text(SANS, Say().i(jround(S.rpm / 50) * 50).s(" RPM"), 104, 92, 11, GREY, LEFT); if (S.brake != 0) c.text(SANS, "BRAKE", 246, 92, 11, 0xe23b3b, RIGHT);
  }
  // two engines at a helm: revs, coolant, oil pressure and volts, as bars and numbers
  static void engineMonitor(Ink& c, D S, const Around&, double w, double h) {
    c.wash(0x0b0d10); const Say V[4] = {Say().i(jround(S.rpm / 10) * 10), Say().i(40 + 45 * S.oilT / 0.6).s("\xc2\xb0"), Say().f(S.oilP * 6.5, 1), Say().f(S.running != 0 ? 14.1 : 12.4, 1)}; const double F[4] = {S.rpmK, S.oilT * 1.2, S.oilP, S.running != 0 ? 0.7 : 0.5}; static const char* const N[4] = {"RPM", "TEMP", "OIL", "VOLT"};
    for (int e = 0; e < 2; e++) { const double x = 10 + e * w / 2, bw = w / 2 - 20; c.text(SANS, e ? "STBD" : "PORT", x + bw / 2, 14, 15, 0x9fd0ff); for (int k = 0; k < 4; k++) { const double y = 32 + k * (h - 40) / 4, f = clampd(F[k] * (e ? 0.99 : 1.01), 0, 1); c.path().round(x, y, bw, 13, 3).fill(0x20242a); c.path().round(x, y, hi(4, bw * f), 13, 3).fill(k == 0 && f > 0.92 ? 0xe23b3b : k == 1 && f > 0.85 ? 0xf2b705 : 0x3ccf6a); c.text(SANS, N[k], x, y + 24, 11, GREY, LEFT); c.text(SANS, V[k], x + bw, y + 24, 14, 0xe8e8e2, RIGHT); } }
  }
  // a motor boat's: an arc of revs, the speed big, trim and fuel
  static void boatDash(Ink& c, D S, const Around&, double, double) {
    c.wash(0x080b10); const double cx = 70, cy = 82, R = 56, a0 = PI * 0.85, da = PI * 1.3, f = clampd(S.rpm / 6000, 0, 1); c.ring(cx, cy, R, a0, a0 + da, 0x1d2530, 9); if (f > 0) c.ring(cx, cy, R, a0, a0 + da * lo(f, 0.9), 0x2f9bff, 9); if (f > 0.9) c.ring(cx, cy, R, a0 + da * 0.9, a0 + da * f, 0xe23b3b, 9);
    for (int k = 0; k <= 6; k++) { const double a = a0 + da * k / 6, x = fcos(a), y = fsin(a); c.seg(cx + x * (R - 14), cy + y * (R - 14), cx + x * (R - 6), cy + y * (R - 6), 0xe8e8e2, 2); c.text(SANS, Say().i(k), cx + x * (R - 23), cy + y * (R - 23), 11, GREY); }
    c.text(SANS, Say().i(jround(S.rpm / 10) * 10), cx, cy + 6, 22, WH); c.text(SANS, "RPM", cx, cy + 26, 10, GREY); c.text(SANS, pace(S), 190, 48, 46, WH); c.text(SANS, unit_(S), 190, 80, 12, 0x9fd0ff); c.text(SANS, "TRIM", 148, 104, 10, GREY, LEFT); for (int k = 0; k < 5; k++) c.rect(176 + k * 13, 99, 10, 10, k < 2 ? 0x2f9bff : 0x1d2530);
    c.text(SANS, "FUEL", 148, 119, 10, GREY, LEFT); c.rect(176, 115, 62, 8, 0x1d2530); c.rect(176, 115, 62 * S.fuelL, 8, 0x3ccf6a);
  }
  // a sport bike's: a bar of revs into the red, the speed big, the gear in a box
  static void bikeTFT(Ink& c, D S, const Around&, double w, double) {
    c.wash(0x050608); const int n = 28, lit = (int)jround(clampd(S.rpm / 14000, 0, 1) * n); const double st = (w - 20) / n; for (int k = 0; k < n; k++) { const double tall = 8 + k * 0.7; const bool red = k >= n * 0.82; c.rect(10 + k * st, 34 - tall, st - 2, tall, k < lit ? red ? 0xff3b3b : k >= n * 0.7 ? 0xf2b705 : 0xe8e8e2 : red ? 0x3a1010 : 0x1c1f24); }
    for (int k = 0; k <= 14; k += 2) c.text(SANS, Say().i(k), 10 + k / 14.0 * (w - 20), 44, 10, k >= 12 ? 0xff5b5b : 0x8a8f96); c.text(SANS, pace(S), 118, 84, 46, WH, RIGHT); c.text(SANS, unit_(S), 124, 96, 12, GREY, LEFT); c.frame(186, 56, 52, 58, 0x8a8f96, 2);
    c.text(SANS, S.gearNo <= 0 ? Say().ch('N') : Say().i(S.gearNo), 212, 87, 44, S.gearNo <= 0 ? 0x3ccf6a : WH); c.text(SANS, Say().i(jround(S.rpm / 100) * 100), 14, 112, 12, 0x8a8f96, LEFT);
  }

  // ---- which there are, by the names a part's model gives them; and what each shows, in steps too small to see: the same again isn't drawn again
#define PANES(X) X(fighterRadar) X(fighterMap) X(cautionLamps) X(gearLamps) X(cautionLeft) X(cautionRight) X(sr71Triple) X(airlinerPFD) X(airlinerND) X(airlinerENG) X(airlinerGear) X(airlinerISFD) X(compassRound) X(compassStrip) X(compassRose) X(chartBoat) X(chartRoad) X(boatRadar) X(planeMap) X(raceDash) X(engineMonitor) X(boatDash) X(bikeTFT)
#define PANE_KEYS(X) X(pfdKey, S.pitch / 0.003, S.roll / 0.004, S.kt, S.alt / 20, S.vs / 50, S.hdg / 0.009, S.stall) X(ndKey, S.hdg / 0.009, S.x / 40, S.z / 40, S.kt, S.t) X(engKey, S.n1 / 0.002, S.egtJ / 0.002, S.gearDown, S.gearMove, S.flaps, S.thr > 0.9) X(gearKey, S.gearDown, S.gearMove) \
  X(attKey, S.pitch / 0.006, S.roll / 0.008, S.kt, S.alt / 10) X(compassKey, S.hdg / 0.004) X(chartKey, S.x / 6, S.z / 6, S.hdg / 0.01, S.spd / 0.3, S.metric, S.t) X(planeMapKey, S.t, S.x / 15, S.z / 15, S.hdg / 0.008, S.kt, S.alt / 10) X(fighterMapKey, S.x / 25, S.z / 25, S.hdg / 0.008, S.n1 * 100, 600 * S.egtJ, S.ab, S.t) \
  X(cautionKey, S.running, S.engDmg > 0.5, S.engDmg > 0.75, overG(S), S.stall, S.gearMove, S.brake, S.onGround, S.ab, S.gearDown, S.kt < 220, S.agl < 300)
  enum { SHOWS = 12 }; static bool same(const char* a, const char* b) { while (*a && *a == *b) a++, b++; return *a == *b; }
#define ONE(n) if (same(s, #n)) return k; k++;
  static int drawOf(const char* s) { int k = 0; PANES(ONE) return -1; }
#undef ONE
#define ONE(n) if (k-- == 0) return n(c, S, A, w, h);
  static void drawn(int k, Ink& c, D S, const Around& A, double w, double h) { PANES(ONE) }
#undef ONE
#define ONE(n, ...) if (same(s, #n)) return k; k++;
  static int keyOf(const char* s) { int k = 0; PANE_KEYS(ONE) return -1; }
#undef ONE
#define ONE(n, ...) if (k-- == 0) { [&](auto... x) { ((*o++ = jround((double)x)), ...); }(__VA_ARGS__); return; }
  static bool alike(const double* a, const double* b) { for (int k = 0; k < SHOWS; k++) if (a[k] != b[k]) return false; return true; }
  static void shows(int k, D S, double* o) { PANE_KEYS(ONE) }
#undef ONE

  // ---- one panel's
  struct Pane { i32 draw, key, w, h, y, drawn; double hz, t, last[SHOWS]; }; // (drawn: ever)
  i32 w, h, n, pad; u8* px; Pane p[1];
  void draw(Pane& q, D S, const Around& A) { Ink c(px + (q.y * w * 4), w, q.h, 4); c.o.x1 = q.w; drawn(q.draw, c, S, A, q.w, q.h); q.drawn = 1; }
  // a frame on: out: which were drawn again; how many. rate: 1, or slower when frames are dear
  int step(D S, const Around& A, double dt, double rate, i32* out) {
    int m = 0; for (int k = 0; k < n; k++) { Pane& q = p[k]; q.t += dt; if (q.drawn && q.t < 1 / (q.hz * rate)) continue; q.t = 0; if (q.key >= 0) { double v[SHOWS]; memset(v, 0, sizeof v); shows(q.key, S, v); if (q.drawn && alike(v, q.last)) continue; memcpy(q.last, v, sizeof v); } draw(q, S, A); out[m++] = k; } return m;
  }
};

// The numbers on the head-up display (hud.h), fixed to the aircraft: white on black, a byte a pixel, 32 a degree. In fields, each drawn again only when what it says has changed
struct Figures {
  enum { N = 8, PX = 512, GROUPS = 3 }; static constexpr double AZ = 8, K = 512 / (2 * AZ); // (AZ: how many degrees either side)
  typedef const Dials& D; i32 drawn, news[GROUPS][4]; double last[N]; u8 px[PX * PX]; // (news: what of a group has been drawn since hud.h told the renderer)
  const u8* part(int x, int y, int w, int h) const { u8* b = anew<u8>(w * h); for (int r = 0; r < h; r++) memcpy(b + r * w, px + (y + r) * PX + x, (u32)w); return b; } // (its rows side by side)
  static double X(double az) { return (az + AZ) * K; } static double Y(double el) { return (AZ - el) * K; }
  struct Field { double az, el, w, h; int group; };
  static const Field* fields() { static const Field F[N] = {{-5.2, -0.6, 3.6, 2, 0}, {4.85, -0.6, 5, 2, 1}, {-5.6, 1.5, 3, 1.5, 0}, {-5.6, -2.6, 3, 1.4, 0}, {-5.6, -4, 3, 1.4, 0}, {5.4, -2.6, 3.6, 1.4, 1}, {0, 0.2, 1.4, 1.4, 2}, {0, 3.7, 7, 2.8, 2}}; return F; } // (speed, height, g, Mach, the most g, the climb, the gun's cross, warnings; sent together: the left, the right, the middle)
  static double says(int k, D S) { switch (k) { case 0: return jround(S.kt); case 1: return jround(S.alt / 10); case 2: return jround(S.g * 10); case 3: return jround(S.mach * 100); case 4: return jround((S.gMax == 0 ? 1 : S.gMax) * 10); case 5: return jround(S.vs / 10); case 6: return 1; default: return (S.stall != 0) + 2 * (S.ab != 0) + 4 * (S.g > 7.5); } }
  static void draw(Ink& c, int k, D S) {
    const u32 W = 0xffffff; auto T = [&](const Say& t, double az, double el, double deg = 1.2, Side side = MIDDLE) { c.text(SANS, t, X(az), Y(el), jround(K * deg), W, side); }; auto box = [&](double az, double el, double w, double h) { c.frame(jround(X(az - w / 2)) + 0.5, jround(Y(el + h / 2)) + 0.5, jround(w * K), jround(h * K), W, hi(1.5, K * 0.11)); };
    switch (k) {
      case 0: box(-5.2, -0.6, 3.2, 1.6); T(Say().i(S.kt), -5.2, -0.6); return;
      case 1: { const double ft = hi(0, jround(S.alt / 10) * 10), m = fl(ft / 1000); box(4.85, -0.6, 4.6, 1.6); T(ft >= 1000 ? Say().i(m).ch(',').i(ft - m * 1000, 3) : Say().i(ft), 4.85, -0.6, 1.15); return; }
      case 2: T(Say().f(S.g, 1), -6.8, 1.5, 1.05, LEFT); return; case 3: T(Say().f(S.mach, 2), -6.8, -2.6, 1, LEFT); return; case 4: T(Say().f(S.gMax == 0 ? 1 : S.gMax, 1), -6.8, -4, 1, LEFT); return; case 5: T(Say().i(jround(S.vs / 10) * 10), 7.1, -2.6, 1, RIGHT); return;
      case 6: { const double x = X(0), y = Y(0.2), L = K * 0.55, lw = hi(1.5, K * 0.11); c.path().to(x - L, y).line(x - L * 0.3, y).to(x + L * 0.3, y).line(x + L, y).to(x, y - L).line(x, y - L * 0.3).to(x, y + L * 0.3).line(x, y + L).stroke(W, lw); return; }
      default: if (S.stall != 0) T(Say().s("STALL"), 0, 3); else if (S.ab != 0) T(Say().s("AB"), 0, 3, 1.05); if (S.g > 7.5) T(Say().s("OVER G"), 0, 4.4);
    }
  }
  // out: a group each that changed: x, y, wide, high; how many
  int step(D S, i32* out) {
    i32 R[GROUPS][4]; for (auto& r : R) { r[0] = r[1] = PX; r[2] = r[3] = 0; } Ink c(px, PX, PX, 1); const Ink::Hold o = c.o;
    for (int k = 0; k < N; k++) { const double v = says(k, S); if (drawn && v == last[k]) continue; last[k] = v; const Field& f = fields()[k]; c.o.x0 = (int)hi(0, X(f.az - f.w / 2)); c.o.y0 = (int)hi(0, Y(f.el + f.h / 2)); c.o.x1 = (int)lo(PX, -fl(-X(f.az + f.w / 2))); c.o.y1 = (int)lo(PX, -fl(-Y(f.el - f.h / 2)));
      c.wash(0); draw(c, k, S); i32* r = R[f.group]; r[0] = (i32)lo(r[0], c.o.x0); r[1] = (i32)lo(r[1], c.o.y0); r[2] = (i32)hi(r[2], c.o.x1); r[3] = (i32)hi(r[3], c.o.y1); c.o = o; }
    drawn = 1; int m = 0, g = 0; for (auto& r : R) { i32* q = news[g++]; if (r[2] <= r[0]) continue; if (!q[2]) { q[0] = r[0]; q[1] = r[1]; q[2] = r[2] - r[0]; q[3] = r[3] - r[1]; } else { const i32 x = (i32)lo(q[0], r[0]), y = (i32)lo(q[1], r[1]); q[2] = (i32)hi(q[0] + q[2], r[2]) - x; q[3] = (i32)hi(q[1] + q[3], r[3]) - y; q[0] = x; q[1] = y; } const i32 v[4] = {r[0], r[1], r[2] - r[0], r[3] - r[1]}; memcpy(out + 4 * m++, v, 16); } return m;
  }
};

// a panel's screens: names: of each what draws it, then what says it has changed (or nothing), each ended by a 0; d: of each its width, height, how far down, how often a second
EX(panesNew) Panes* panesNew(int w, int h, int n, const char* names, const double* d) {
  Panes* P = (Panes*)halloc((u32)(sizeof(Panes) + n * sizeof(Panes::Pane))); memset(P, 0, (u32)(sizeof(Panes) + n * sizeof(Panes::Pane))); P->w = w; P->h = h; P->n = n; P->px = (u8*)halloc((u32)(w * h * 4)); memset(P->px, 0, (u32)(w * h * 4));
  for (int k = 0; k < n; k++, d += 4) { Panes::Pane& q = P->p[k]; q.draw = Panes::drawOf(names); names += span(names) + 1; q.key = *names ? Panes::keyOf(names) : -1; if (q.draw < 0 || (*names && q.key < 0)) { hfree(P->px); hfree(P); return 0; } names += span(names) + 1; q.w = (i32)d[0]; q.h = (i32)d[1]; q.y = (i32)d[2]; q.hz = d[3]; } return P;
}
EX(panesPicture) const u8* panesPicture(const Panes* P) { return P->px; }
// drawn as they are at rest, with nobody about and no map
EX(panesRest) void panesRest(Panes* P, const Dials* S) { Around A = {}; A.deep = __builtin_nan(""); P->step(*S, A, 0, 1, anew<i32>(P->n + 1)); }
// (tests: a frame of one panel's, or of a head-up display's numbers, alone: displays.h has the game's)
EX(panesStep) int panesStep(Panes* P, const Dials* S, const Around* A, double dt, double rate, i32* out) { return P->step(*S, *A, dt, rate, out); }
EX(panesEnd) void panesEnd(Panes* P) { hfree(P->px); hfree(P); }
EX(figuresNew) Figures* figuresNew() { Figures* F = (Figures*)halloc(sizeof(Figures)); memset(F, 0, sizeof(Figures)); return F; }
EX(figuresNews) i32* figuresNews(Figures* F) { return F->news[0]; } // (tests)
EX(figuresPicture) const u8* figuresPicture(const Figures* F) { return F->px; }
EX(figuresStep) int figuresStep(Figures* F, const Dials* S, i32* out) { return F->step(*S, out); }
}
