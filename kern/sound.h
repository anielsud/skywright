// The mixer: everything that's worked out for sound. Which loops play, how loud, at what pitch and from where, how far off (a delay line: which also gives Doppler), what an engine does
// as it starts, stops and misfires, which one-shots fire and when. The page's audio (src/audio.js) keeps the nodes and sets them to what comes over the border (border/sound.h):
//   frame   once a frame of the flight, from what there is to hear (play.h listen: heard, voice) and the camera: the numbers of every loop (NaN: leave that one be)
//   play, strain, hit, fall, boom, mission, start, stop   what happened: told as one-shots made of a few primitives (a recording, a burst of noise, a tone, a sweep), or as recipes by name
// It keeps its own clock (the game's side gives it, s), its own chance, what it has to do later, and the engines' states. One that lasts: the page's flights come and go in it.
// (tools/test/soundk.js flies it beside the JavaScript it was; chance is drawn in that one's order, so keep the order of a.roll()s)
#pragma once
#include "border.h"
#include "engines.h"
#include "heard.h"
#include "play.h"
namespace game {
struct Mixer {
  using T = border::Sound::Tell; using Shows = border::Sound::Shows;
  enum { FX, ENG, HERE, FIRE, ROLL, AIRS = 10 };                 // where a one-shot goes (AIRS + kind: into that engine's chain)
  enum { WHITE, BROWN, CRACKLE }; enum { LOW, HIGHPASS, BAND }; enum { SINE, TRIANGLE, SQUARE, SAWTOOTH };
  enum { OFF, STARTING, ON, STOPPING, UNSET = -1 };              // an engine voice's state
  enum { PL_IMPACT, PL_CRACK, PL_GLASS, PL_EXPLOSION, PL_STEP, PL_CHIRP, PL_SPLASH, PL_GEAR, PL_FLAPS, PL_THUNDER, PL_BIRD, PL_RING, PL_ROCKET, PL_WARN, PL_BOOM, PL_UI }; // (soundClips.js PLAYS)
  enum { M_CHECKPOINT, M_COUNT, M_GO, M_WIN, M_OK, M_FAIL, M_RECORD };
  enum { LATER_SAY, LATER_MISSION, LATER_PLAY };
  static constexpr int ENG_ROW = 52, E_HERE = 0, E_MODE = 1, E_OPEN = 2, E_GATE = 3, E_GATETC = 4, E_POS = 5, E_REF = 8, E_DELAY = 9, E_AIR = 10, E_GAIN = 11, E_RATE = 19, E_OUT = 27, E_OUTTC = 28, E_DULL = 29, E_SYN = 30;
  static_assert(EV_KINDS * ENG_ROW == 728);
  struct Voice { int made, seq, mis, motor; double t0, lastThr, dmgT, end, g, r, rate, gate, level, blade, bladeT; };
  struct Later { double at; int what; double a, b, c; };
  struct In { double cx, cy, cz, fx, fy, fz, ux, uy, uz, cockpit, airspeed, stall, rain, place, night, day, g, ax, ay, az, gone, mission, vx, vy, vz; }; // gone: dead or in bits; v: the vehicle's forward
  border::Border* B; Dice a; u32 seed; double now, of, step; V3 ear; int def, skid, flutter, nLater; double creakT, bumpT, hitT, fall[8]; int nFall; Voice v[EV_KINDS]; Later later[16]; Motor motor[EV_KINDS - EV_MOTOR]; double frameIn[25];

  void make(border::Border* b, u32 s) { memset((void*)this, 0, sizeof *this); B = b; seed = s ? s : 1; a.s = seed; of = -1; def = ON; bumpT = NONE_H; for (Voice& q : v) { q.seq = UNSET; q.lastThr = 0; q.dmgT = q.bladeT = NONE_H; q.rate = q.gate = q.level = 1; } }
  Shows& show() { return B->show<border::Sound>(); }
  bool on() const { return B->take<border::Sound>().on != 0; }
  bool has(int c) const { return c >= 0 && ((u32)B->take<border::Sound>().has[c / 24] >> (c % 24) & 1); }
  int mode(int k) const { return v[k].seq != UNSET ? v[k].seq : def; }

  // ---- the primitives a one-shot is made of
  // (ears: where what sounds is made in this program, the app: told at once, not by way of the page, which still hears of what it does itself: its music dips, its own sounds)
  void (*ears)(const float* m, int n);
  template <class... D> void tell(T what, D... d) { if (ears && what != T::ui && what != T::duck) { const float m[] = {(float)((i32)what & 255), (float)d..., 0}; ears(m, 1 + sizeof...(d)); if (what != T::say) return; } B->tell(what, of, d...); }
  void sent() { if (!ears) return; float m[1 + sizeof(SoundRow) / 4]; m[0] = 0; memcpy(m + 1, show().ear, sizeof(SoundRow)); ears(m, 1 + sizeof(SoundRow) / 4); }
  // -> false: that clip isn't loaded (the caller makes something of its own)
  bool shot(int clip, double gain, double rate = 1, double delay = 0, int to = FX) { if (!has(clip)) return false; tell(T::shot, clip, gain, rate, delay, to); return true; }
  void burst(int noise, int filter, double f, double Q, double peak, double dur, int to = FX, double delay = 0, double fEnd = 0) { tell(T::burst, noise, filter, f, Q, peak, dur, delay, fEnd, to); }
  void tone(int wave, double f0, double f1, double peak, double dur, double delay = 0, int to = FX) { tell(T::tone, wave, f0, f1, peak, dur, delay, to); }
  void sweep(int wave, double f0, double f1, double peak, double att, double hold, double rel, int to = FX, double delay = 0) { tell(T::sweep, wave, f0, f1, peak, att, hold, rel, delay, to); }
  int at(V3 p) { tell(T::place, p.x, p.y, p.z); return HERE; }
  void duck(double db, double hold) { tell(T::duck, db, hold); }
  void wait(double s, int what, double x = 0, double y = 0, double z = 0) { if (nLater < 16) later[nLater++] = {now + s, what, x, y, z}; }
  void say(int clip, double in = 0) { if (in > 0) wait(in, LATER_SAY, clip); else tell(T::say, clip); }
  // what was put off, when its time has come
  void tick() {
    for (int i = 0; i < nLater; i++) {
      if (later[i].at > now) continue; const Later L = later[i]; for (int k = i + 1; k < nLater; k++) later[k - 1] = later[k]; nLater--; i--;
      if (L.what == LATER_SAY) say((int)L.a); else if (L.what == LATER_MISSION) mission((int)L.a, (int)L.b, (int)L.c, 0); else play((int)L.a, L.b, nullptr, false, 0);
    }
  }
  // a new flight (or none: of -1): nothing put off outlives the one before. on: its engines run already
  void begin(double flight, bool running) { if (ears) { const float m[2] = {flight < 0 ? 23.f : 22.f, running ? 1.f : 0.f}; ears(m, 2); } /* (speaker.cpp OVER, FLIGHT) */ of = flight; nLater = 0; def = running ? ON : OFF; for (Voice& q : v) q.seq = UNSET; }

  // ---- one-shots by name. at: where (none: in the page's ears); soft: a footstep on soft ground; in: s from now
  void crunch(double P, int d, double len = 0.35) { for (int i = 0; i < 10; i++) { const double f = 300 + a.roll() * 3200, Q = 6 + a.roll() * 20, dur = 0.08 + a.roll() * 0.3, t = a.roll() * len; burst(WHITE, BAND, f, Q, 0.35 * P, dur, d, t); } } // (metal: many short resonant grains)
  void clatter(double P, int d, int n = 12, double len = 1.4) { for (int i = 0; i < n; i++) { const double t = fpow(a.roll(), 0.7) * len, f = 1500 + a.roll() * 4000; burst(WHITE, BAND, f, 8, 0.18 * P * (1 - t / len), 0.05, d, t); const double g = 900 + a.roll() * 2500; tone(TRIANGLE, g, 700, 0.04 * P, 0.12, t, d); } } // (debris bouncing)
  double lever(int clip, double gain, double after) { const double rate = 0.95 + a.roll() * 0.1; return shot(clip, gain, rate) ? after : 0; } // (a cockpit switch before a motor: how long to give it)
  void play(int name, double p, const V3* where, bool soft, double in) {
    if (in > 0) { wait(in, LATER_PLAY, name, p); return; }
    if (name >= PL_UI) { tell(T::ui, name, p); return; }
    if (name == PL_EXPLOSION || (name == PL_IMPACT && p >= 1.5)) duck(6, name == PL_EXPLOSION ? 2.5 : 1.2); // (let the crash land, then the music comes back)
    const double P = lo(2, p); const int d = where ? at(*where) : FX;
    switch (name) {
      // recorded where we have it (varied in pitch so repeats don't sound identical); made up as the fallback
      case PL_IMPACT: {
        tone(SINE, 90, 35, 0.6 * P, 0.4, 0, d); const double r = 0.8 + a.roll() * 0.4;
        if (shot(SC_crash_metal, 0.4 * P, r, 0, d)) { if (P > 0.6) { const double q = 0.9 + a.roll() * 0.25; shot(SC_debris_small, 0.2 * P, q, 0.12, d); } break; }
        burst(BROWN, LOW, 400, 0.7, 0.9 * P, 0.4 + P * 0.3, d); crunch(P, d); if (P > 0.6) clatter(P, d, 8); break; }
      case PL_CRACK: { burst(WHITE, HIGHPASS, 2000, 0.7, (has(SC_debris_small) ? 0.25 : 0.8) * P, 0.12, d); const double r = 1 + a.roll() * 0.3;
        if (shot(SC_debris_small, 0.2 * P, r, 0, d)) break; crunch(P * 0.8, d, 0.15); tone(TRIANGLE, 900, 120, 0.2 * P, 0.4, 0, d); clatter(P, d, 10, 1.8); break; }
      case PL_GLASS: { const double r = 0.9 + a.roll() * 0.25; if (shot(SC_glass, 0.35, r, 0, d)) break;
        for (int i = 0; i < 18; i++) { const double f = 4000 + a.roll() * 6000, dur = 0.05 + a.roll() * 0.25, t = a.roll() * 0.4; burst(WHITE, BAND, f, 12, 0.25, dur, d, t); const double g = 3000 + a.roll() * 5000, u = a.roll() * 0.5; tone(SINE, g, 2500, 0.03, 0.3, u, d); } break; }
      case PL_EXPLOSION: {
        const double r = 0.85 + a.roll() * 0.2; if (shot(SC_explosion, 0.4, r, 0, d)) { const double q = 0.8 + a.roll() * 0.2; shot(SC_boom, 0.4, q, 0, d); shot(SC_debris_big, 0.2, 1, 0.35, d); break; }
        tone(SINE, 70, 22, 1.6, 2.2, 0, d); burst(BROWN, LOW, 260, 0.5, 2.0, 4.0, d, 0, 60); burst(WHITE, LOW, 2400, 0.5, 1.0, 1.4, d, 0, 300);
        for (int i = 0; i < 10; i++) burst(CRACKLE, HIGHPASS, 500, 0.7, 0.8, 0.5, d, 0.1 + a.roll() * 2); clatter(1.4, d, 20, 3.5); break; }
      case PL_STEP: { // a footstep: p is how hard (running ~1); soft ground (grass, sand, snow) duller and quieter
        const double s = soft ? 0.55 : 1, k = 0.9 + a.roll() * 0.2; burst(BROWN, LOW, (soft ? 260 : 420) * k, 0.8, 0.16 * P * s, 0.07, d); burst(WHITE, BAND, (soft ? 900 : 2200) * k, 1.4, 0.035 * P * s, 0.04, d, 0.005); break; }
      case PL_CHIRP: { burst(BROWN, LOW, 180, 1, 0.6 * P, 0.25); const double r = 0.95 + a.roll() * 0.2; if (shot(SC_tyre_chirp, 0.38 * P, r)) break;
        burst(WHITE, BAND, 2600, 4, 0.22 * P, 0.12, FX, 0, 1700); burst(WHITE, BAND, 2300, 4, 0.18 * P, 0.1, FX, 0.07, 1600); break; }
      case PL_SPLASH: { const double r = 0.85 + a.roll() * 0.3; if (shot(SC_splash, 0.32 * P, r, 0, d)) break;
        burst(WHITE, LOW, 3000, 0.5, 0.7 * P, 1.3, d, 0, 500); burst(BROWN, LOW, 300, 1, 0.7 * P, 0.9, d); for (int i = 0; i < 8; i++) { const double f = 1500 + a.roll() * 3000, t = 0.2 + a.roll() * 0.8; burst(WHITE, BAND, f, 4, 0.15 * P, 0.1, d, t); } break; }
      case PL_GEAR: { // lever click in the cockpit, motor whine, then a clunk into the locks
        const double lv = lever(SC_sw_gear, 0.24, 0.18); const bool rec = shot(SC_gear_motor, 0.32, 1, lv); const double lock = (rec ? 3.6 : 2.7) + lv;
        if (!rec) { tone(SAWTOOTH, 140, 210, 0.04, 2.6, lv); burst(WHITE, BAND, 900, 3, 0.05, 2.6, FX, lv); }
        tone(SINE, 70, 40, 0.5, 0.25, lock); burst(BROWN, LOW, 500, 1, 0.5, 0.3, FX, lock); burst(WHITE, BAND, 2500, 8, 0.15, 0.08, FX, lock + 0.02); break; }
      case PL_FLAPS: { const double lv = lever(SC_sw_flaps, 0.24 * 1.27, 0.12); tone(SAWTOOTH, 220, 260, 0.025, 1.2, lv); burst(WHITE, BAND, 1200, 4, 0.03, 1.2, FX, lv); tone(SINE, 120, 80, 0.12, 0.12, 1.2 + lv); break; }
      case PL_THUNDER: {
        const int c = SC_thunder_1 + (int)fl(a.roll() * 3); const double r = 0.85 + a.roll() * 0.25; if (shot(c, 0.3 * (0.5 + P * 0.5), r)) break;
        burst(WHITE, HIGHPASS, 1500, 0.5, 0.5 * P, 0.25); burst(WHITE, LOW, 3000, 0.5, 0.6 * P, 0.7, FX, 0.02, 400);
        for (int i = 0; i < 4; i++) { const double pk = (0.9 + a.roll() * 0.6) * (0.5 + P), dur = 3 + a.roll() * 4, t = i * (0.3 + a.roll() * 0.8); burst(BROWN, LOW, 500, 0.5, pk, dur, FX, t, 60); } break; }
      case PL_BIRD: { // bird strike: a thwack, then the rest of the flock scattering
        const double r = 0.9 + a.roll() * 0.2; if (shot(SC_bird_strike, 0.6, r, 0, d)) { shot(SC_bird_flock, 0.6 * 0.35, 1.05, 0.05, d); break; }
        tone(SINE, 2400, 3800, 0.08, 0.12, 0, d); tone(SINE, 2800, 4200, 0.06, 0.1, 0.15, d); burst(WHITE, BAND, 600, 2, 0.6, 0.3, d); break; }
      case PL_RING: { static const double F[3] = {880, 1320, 1760}; for (int i = 0; i < 3; i++) tone(SINE, F[i], F[i], 0.12, 0.6, i * 0.06); break; }
      case PL_ROCKET: burst(WHITE, LOW, 3000, 0.5, 1, 0.8, d); tone(SINE, 60, 40, 0.8, 0.8, 0, d); break;
      case PL_WARN: tone(SQUARE, 800, 800, 0.05, 0.12); tone(SQUARE, 600, 600, 0.05, 0.12, 0.15); break;
      case PL_BOOM: boom(P, where, 0, false); break;
    }
  }

  // ---- the sonic boom: an N-wave (two sharp cracks) and a rolling rumble after it, that long after. In the cockpit the pilot never hears their own, only a thump through the airframe
  void boom(double P, const V3* p, double delay, bool cockpit) {
    const double rate = has(SC_sonic_rumble) ? 0.9 + a.roll() * 0.15 : __builtin_nan(""); const V3 q = p ? *p : V3{__builtin_nan(""), 0, 0};
    tell(T::boom, P, q.x, q.y, q.z, delay, cockpit ? 1 : 0, rate); if (rate != rate) burst(BROWN, LOW, 300, 0.5, 0.9 * P, 2.2, HERE, hi(0, delay) + 0.05, 60); // (into the boom's own)
  }
  // ours, told where it formed: outside, it reaches the camera its distance over 343 m/s later
  void ours(double P, V3 p, bool cockpit) { boom(P, &p, cockpit ? 0 : lo(8, len(p - ear) / 343), cockpit); }

  // ---- damage: a wing overloaded for a moment (the "Ease off!" warning): a deep structural groan with a creak on top
  void strain(V3 p, bool cockpit) {
    const int d = cockpit ? FX : at(p); const double k = cockpit ? 1 : 0.7, r = 0.8 + a.roll() * 0.1; if (!shot(SC_groan, 0.45 * k, r, 0, d)) tone(SAWTOOTH, 110, 70, 0.03, 1.2, 0, d);
    const int c = SC_creak_1 + (int)fl(a.roll() * 3); const double q = 0.9 + a.roll() * 0.2, t = 0.25 + a.roll() * 0.2; shot(c, 0.6 * 0.8 * k, q, t, d); creakT = now + 2.5; // (the ordinary creaks hold off)
  }
  // ---- buildings coming down (heard late, dull and quieter from far off; a few falls at most at once)
  int far(V3 p, double life) { const double d = len(p - ear); tell(T::building, p.x, p.y, p.z, lo(7, d / 343), hi(600, 22000 * fexp(-d / 600)), life + d / 343); return HERE; }
  // material: 1 fuel, 2 wood, 3 metal, 4 glass, else stone
  void hit(V3 p, double power, bool glass, int material) {
    if (now < hitT) return; hitT = now + 0.12; if (material == 1) { play(PL_EXPLOSION, 1, &p, false, 0); return; }
    const double P = clampd(power, 0, 1); const int d = far(p, 12); const double k = 0.45 + 0.55 * P; bool ok;
    if (material == 2) { const double r = 0.9 + a.roll() * 0.2; ok = shot(SC_bld_wood, 0.8 * k, r * (1.15 - 0.2 * P), 0, d); }
    else if (material == 3) { const double r = 0.9 + a.roll() * 0.2; ok = shot(SC_crash_metal, 0.7 * k, r * 0.85, 0, d); }
    else { const double r = 0.9 + a.roll() * 0.2; ok = shot(SC_bld_crumble, 0.9 * k, r * (1.1 - 0.2 * P), 0, d); }
    if (ok && P > 0.6 && material != 2) { const double r = 0.9 + a.roll() * 0.2; shot(SC_debris_big, 0.2 * P, r, 0.15, d); }
    if (glass || material == 4) { const int c = SC_bld_glass_1 + (a.roll() < 0.5); const double r = 0.9 + a.roll() * 0.2; shot(c, 0.55 * (material == 4 ? 1.3 : 1) * (0.6 + 0.4 * P), r, 0.03, d); }
    if (!ok) play(P > 0.5 ? PL_EXPLOSION : PL_CRACK, 0.4 + P * 0.6, &p, false, 0); // (clips not loaded: the old stand-ins)
  }
  // a building (or a toppling top) comes down, then (end) settles
  void collapse(V3 p, double size, bool end) {
    int n = 0; for (int i = 0; i < nFall; i++) if (fall[i] > now) fall[n++] = fall[i]; nFall = n; if (!(size != 0)) size = 10; const bool big = size > 45; const int d = far(p, 14);
    if (end) { if (nFall < 3) { const double r = 0.9 + a.roll() * 0.2; shot(SC_bld_settle, 0.2 * lo(1.4, 0.5 + size / 50), r, 0, d); } return; }
    if (nFall >= 3) return; const double k = lo(1.5, 0.55 + size / 45), rate = big ? hi(0.7, 0.95 - size / 600) : 0.95 + a.roll() * 0.15;
    if (!shot(big ? SC_bld_collapse_big : SC_bld_collapse, (big ? 1.1 : 0.95) * k, rate, 0, d)) { play(PL_IMPACT, lo(2, 0.6 + size / 40), &p, false, 0); return; }
    const double r = 0.8 + a.roll() * 0.15, t = 0.6 + a.roll() * 0.6; shot(SC_bld_crumble, 0.9 * 0.6 * k, r, t, d); fall[nFall++] = now + (big ? 6 : 4.5);
  }

  // ---- mission stings (rings, countdown, results): recorded, each with a made one as the fallback, and a voice line after
  void mission(int kind, int n, int total, double in) {
    if (in > 0) { wait(in, LATER_MISSION, kind, n, total); return; }
    switch (kind) {
      case M_CHECKPOINT: { // the chime climbs a major scale ring by ring, G up to the D above the octave
        static const double STEPS[12] = {-5, -3, -1, 0, 2, 4, 5, 7, 9, 11, 12, 14}; const bool last = n >= total; const int i = (int)jround((double)((n < total ? n : total) - 1) / (total > 2 ? total - 1 : 1) * 11); const double rate = fpow(2, STEPS[i < 0 ? 0 : i] / 12);
        if (shot(SC_ms_chime, 0.36, rate)) { if (last) { static const double S[3] = {4, 7, 12}; for (int k = 0; k < 3; k++) shot(SC_ms_chime, 0.36 * 0.7, rate * fpow(2, S[k] / 12), 0.07 * (k + 1)); } } // (the last ring: a sparkling chord)
        else { const double f = 1046 * rate; tone(SINE, f, f, 0.12, 0.6); tone(SINE, f * 2, f * 2, 0.03, 0.4); if (last) { static const double M[3] = {1.26, 1.5, 2}; for (int k = 0; k < 3; k++) tone(SINE, f * M[k], f * M[k], 0.08, 0.6, 0.07 * (k + 1)); } }
        if (!last) say(SC_vo_checkpoint, 0.35); break; }
      case M_COUNT: if (!shot(SC_ms_beep, 0.53)) tone(SINE, 880, 880, 0.1, 0.35); if (n >= 1 && n <= 3) say(n == 3 ? SC_vo_three : n == 2 ? SC_vo_two : SC_vo_one); break;
      case M_GO: if (!shot(SC_ms_go, 0.53, 1.5)) tone(SINE, 1320, 1320, 0.12, 0.8); say(SC_vo_go); break;
      case M_WIN: if (!shot(SC_ms_fanfare, 0.49)) { static const double F[5] = {523, 659, 784, 1046, 1318}; for (int k = 0; k < 5; k++) { tone(TRIANGLE, F[k], F[k], 0.13, 0.9, k * 0.11); tone(SINE, F[k] * 2, F[k] * 2, 0.04, 0.6, k * 0.11); } } say(SC_vo_complete, 1.1); break; // (the voice once the brass has had its moment)
      case M_OK: if (!shot(SC_ms_chime, 0.36, 1) || !shot(SC_ms_chime, 0.36, fpow(2, 7.0 / 12), 0.16)) { tone(SINE, 1046, 1046, 0.1, 0.6); tone(SINE, 1568, 1568, 0.1, 0.6, 0.16); } break;
      case M_FAIL: if (!shot(SC_ms_fail, 0.47)) { static const double F[4] = {392, 370, 349, 330}; for (int k = 0; k < 4; k++) tone(SAWTOOTH, F[k], k == 3 ? F[k] * 0.94 : F[k], 0.04, k == 3 ? 1.1 : 0.4, k * 0.45); } say(SC_vo_aww, 2.6); break; // ("wah wah wahhh")
      case M_RECORD: if (!shot(SC_ms_record, 0.75)) { static const double F[4] = {784, 988, 1175, 1568}; for (int k = 0; k < 4; k++) tone(TRIANGLE, F[k], F[k], 0.1, 0.5, k * 0.09); } say(SC_vo_record, 0.5); break;
    }
  }

  // ---- engine start and shutdown. The game starts the engines (first throttle-up on a ground start) and stops them (parked at idle). Each voice has a gate in front of its chain: the start
  // recording plays into that same chain (placed, delayed and muffled like the engine), then the running voice fades in under it from a low catch pitch, so the recording hands over smoothly
  void starterMade(int k) { // a made start when the recording isn't loaded
    const EngSeq& d = ENG_SEQ[k]; const int to = AIRS + k;
    if (d.prop) { // starter grind: compression chugs and the starter motor's whine, then it fires
      for (double t = 0; t < d.catches; t += 0.14) burst(BROWN, LOW, 320, 1, 0.7, 0.1, to, t);
      sweep(SAWTOOTH, 150, 230, 0.03, 0.15, d.catches - 0.3, 0.2, to); for (int i = 0; i < 4; i++) burst(CRACKLE, BAND, 500, 0.8, 0.8, 0.2, to, d.catches + i * 0.12);
    } else { sweep(SINE, 250, 2400, 0.05, d.catches, 1, 1, to); burst(WHITE, BAND, 200, 0.6, 0.4, d.catches + 1, to, 0, 1200); burst(BROWN, LOW, 220, 0.7, 1.4, 1.8, to, d.catches); } // (a turbine: a rising spool, then the light-off)
  }
  // kinds: a bit each
  void start(int kinds) {
    for (int k = 0; k < EV_KINDS; k++) {
      if (!(kinds >> k & 1)) continue; const EngSeq& d = ENG_SEQ[k]; const int st = mode(k); Voice& q = v[k];
      if (!d.has || (st != OFF && st != STOPPING)) { q.seq = ON; continue; } // (rockets, electric: at once)
      q.made = 1; tell(T::start, k, d.from, d.to); if (!shot(d.clip, d.gain, d.rate, 0, AIRS + k)) starterMade(k);
      if (d.coughs) { static const double C[3] = {1.2, 1.55, 1.9}; for (int i = 0; i < 3; i++) { const double f = 380 + a.roll() * 200, t = C[i] + a.roll() * 0.08; burst(CRACKLE, BAND, f, 0.8, 0.9, 0.22, AIRS + k, t); } }
      q.seq = STARTING; q.t0 = now;
    }
  }
  void stop(int kinds) {
    for (int k = 0; k < EV_KINDS; k++) {
      if (!(kinds >> k & 1)) continue; const EngSeq& d = ENG_SEQ[k]; const int st = mode(k); Voice& q = v[k]; if (st == OFF || st == STOPPING) continue;
      if (!d.has || !q.made) { q.seq = OFF; continue; }
      tell(T::stop, k, d.fade); if (!shot(d.stop, d.stopGain, d.rate, 0, AIRS + k) && !d.prop) sweep(SINE, 2200, 180, 0.05, 0.05, 0.5, 3.5, AIRS + k);
      if (d.prop) { static const double C[3] = {0.35, 0.8, 1.4}; for (int i = 0; i < 3; i++) { const double t = C[i] * (1 / d.rate) + a.roll() * 0.06; burst(BROWN, LOW, 260, 1, 0.9 / (i + 1), 0.25, AIRS + k, t); } } // (a few last chuffs as it stops turning)
      q.seq = STOPPING; q.t0 = now;
    }
  }

  // ---- the engines, a frame. An engine past 30 % damage stumbles: short dips in the voice's gain and pitch with backfire pops (or a turbine's compressor-stall bang), more often and deeper as it gets worse
  void misfire(Voice& q, int k, const Play::Voice& e) {
    q.gate = 1; q.rate = 1; const double f = clampd((e.dmg - 0.3) / 0.6, 0, 1);
    if (f <= 0 || k == EV_ROCKET || !(e.spool > 0.03 || e.rpm > 50)) { q.mis = 0; return; }
    const double dt = q.dmgT == q.dmgT ? lo(0.1, now - q.dmgT) : 0; q.dmgT = now;
    if (q.mis && now < q.end) { q.gate = q.g; q.rate = q.r; return; }
    if (a.roll() >= (0.5 + 3.5 * f) * dt) return;
    const bool prop = k != EV_JET && k != EV_FAN && k != EV_ROTOR;
    q.mis = 1; q.end = now + 0.06 + a.roll() * (0.1 + 0.25 * f); const double g1 = a.roll(); q.g = 1 - (0.3 + 0.5 * f) * (0.5 + 0.5 * g1); const double r1 = a.roll(); q.r = 1 - (prop ? 0.03 + 0.07 * f : 0.04 * f) * r1; q.gate = q.g; q.rate = q.r;
    if (a.roll() < 0.35 + 0.5 * f) {
      if (prop) { const int n = 1 + (int)fl(a.roll() * 3); for (int i = 0; i < n; i++) { const double hz = 500 + a.roll() * 600, t = 0.03 + i * (0.05 + a.roll() * 0.07); burst(WHITE, BAND, hz, 0.8, 0.35, 0.05, AIRS + k, t); } }
      else burst(BROWN, LOW, 400, 0.7, 0.35 * 2.5, 0.25, AIRS + k, 0.02);
    }
  }
  void pops(Voice& q, const Play::Voice& e) { // a throttle chop at speed: exhaust pops
    if (q.lastThr - e.spool > 0.25 && e.rpm > 1500) for (int i = 0; i < 4; i++) burst(CRACKLE, BAND, 600, 1, 0.5, 0.15, ENG, i * 0.12 + a.roll() * 0.1);
    q.lastThr = e.spool;
  }
  // the gate, and the pitch through a start or a stop -> what there is to voice (winding down, it's kept at idle)
  Play::Voice through(Voice& q, int k, Play::Voice e, float* R) {
    const EngSeq& d = ENG_SEQ[k]; const int m = mode(k); const EngRec& rec = ENG_REC[k];
    auto gate = [&](double to, double tc) { R[E_GATE] = (float)to; R[E_GATETC] = (float)tc; };
    if (!d.has) { gate(m == OFF ? 0 : q.gate, 0.03); return e; }
    if (m == ON || m == OFF) { gate(m == ON ? q.gate : 0, 0.03); return e; }
    const double t = now - q.t0;
    if (m == STARTING) {
      if (t > d.to + 0.2) { q.seq = ON; return e; }
      const double u = clampd((t - d.from) / (d.to - d.from), 0, 1); q.rate = d.prop ? (u < 0.5 ? 0.75 + 0.7 * u : 1.1 - 0.2 * (u - 0.5)) : 0.6 + 0.4 * u; return e; // (props catch low and flare a little; turbines come up from a slow spool)
    }
    if (t > d.stopDur) { q.seq = OFF; gate(0, 0.05); return e; }
    q.rate = 1 - (d.prop ? 0.55 : 0.6) * lo(1, t / d.fade); e.rpm = hi(e.rpm, rec.rpm1 != 0 ? rec.rpm0 : k >= EV_MOTOR ? (e.idle != 0 ? e.idle : 60) : 0); e.spool = 0; e.ab = 0; return e;
  }
  static double revs(const EngRec& r, const Play::Voice& e) { return r.rpm1 != 0 ? clampd((e.rpm - r.rpm0) / (r.rpm1 - r.rpm0), 0, 1) : e.spool; }
  bool sampled(int k) const { const EngRec& r = ENG_REC[k]; if (r.level == 0) return false; for (const auto& l : r.out) if (l.clip >= 0 && !has(l.clip)) return false; for (const auto& l : r.in) if (l.clip >= 0 && !has(l.clip)) return false; return r.ab.clip < 0 || has(r.ab.clip); }
  // the pieces of a recorded engine at n: the two next to it, faded by where between them it is; `all`: how loud together, `front` and `rear`: how much of the slow ones and of the fast ones comes this way
  static void pieces(const EngLayer* L, int most, int step, double n, double all, double front, double rear, double rate, float* gain, float* rates) {
    const int m = layersOf(L, most); int i = 0; while (i < m - 1 && n >= L[i + 1].at) i++;
    const double u = i < m - 1 ? smooth(0, 1, clampd((n - L[i].at) / (L[i + 1].at - L[i].at), 0, 1)) : 0;
    for (int k = 0; k < m; k++) { const double w = k == i ? fcos(u * PI / 2) : k == i + 1 ? fsin(u * PI / 2) : 0; gain[k] = (float)((step ? fpow(w, STEP_FADE) : w) * all * (front + (rear - front) * clampd(L[k].at, 0, 1))); rates[k] = (float)((L[k].a + (L[k].b - L[k].a) * n) * rate); }
  }
  static constexpr double STEP_FADE = 1.35; // (pieces in step partly add up as they are, not as noise does)
  // c: from the engine towards the listener against the vehicle's nose (+1 in front, -1 behind)
  void engine(int k, Play::Voice e, const In& in, double doppler, float* R) {
    Voice& q = v[k]; const bool cockpit = in.cockpit != 0; q.made = 1; misfire(q, k, e); e = through(q, k, e, R);
    const V3 pos = {e.x, e.y, e.z}, fwd = {in.vx, in.vy, in.vz}; R[E_POS] = (float)pos.x; R[E_POS + 1] = (float)pos.y; R[E_POS + 2] = (float)pos.z; R[E_REF] = (float)(cockpit ? 40 : 12 + e.n * 3);
    const double d = cockpit ? 0 : hyp3(pos.x - ear.x, pos.y - ear.y, pos.z - ear.z); R[E_DELAY] = (float)lo(3.5, d / 343); R[E_AIR] = (float)hi(900, 22000 * fexp(-d / 550)); // (out of the voice: the air dulls it, it arrives d / 343 s late)
    const bool near = !(d > 0.01); const V3 to = d > 0.01 ? (ear - pos) * (1 / d) : V3{0, 0, 0}; // (the cockpit has d 0: no direction)
    const double thr = e.spool, multi = sq(e.n), dop = doppler != 0 ? doppler : 1; const bool rec = sampled(k); const EngRec& S = ENG_REC[k]; float* x = R + E_SYN;
    auto out = [&](double g, double tc) { R[E_OUT] = (float)g; R[E_OUTTC] = (float)tc; };
    double lvl = 1;
    if (k == EV_ROTOR) { // the recordings follow rotor speed; on top, made: the blades' slap, the turbine's whine, the tail rotor's buzz
      // one recording, sped up as the blades are: they wind up and down slowly (nothing steps from idle to flying)
      const double want = hi(e.rpm > 50 && mode(k) != OFF ? 0.5 : 0, clampd(e.spool, 0, 1)), dt = q.bladeT == q.bladeT ? clampd(now - q.bladeT, 0, 0.1) : 0; if (q.bladeT != q.bladeT) q.blade = mode(k) == STARTING ? 0 : want; q.bladeT = now; q.blade += (want - q.blade) * (1 - fexp(-dt / 1.1));
      const double sp = q.blade, turning = smooth(0, 0.95, sp), load = clampd((e.load - 0.25) / 0.45, 0, 1), n = sp * (0.75 + 0.25 * clampd(e.load, 0, 1)); e.rpm = S.rpm0 + (S.rpm1 - S.rpm0) * n;
      const double bp = hi(0.5, (S.out[0].a + (S.out[0].b - S.out[0].a) * n) * HOVER_HZ * q.rate * sp); // (the blades passing: with the recordings')
      double side = 0; if (!cockpit && !near) { const double c = dot(fwd, to); side = sq(hi(0, 1 - c * c)) * (1 - ab(to.y) * 0.5); } // (blade slap carries most side-on)
      q.level = turning * (0.8 + 0.4 * load) * (cockpit ? 0.6 : 1); // (the cabin recording is close-miked: trimmed to match)
      const double m = rec ? 1 / hi(0.05, S.level * (0.32 + 0.68 * n) * q.level) : 1; if (!rec) out(1, 0.1); // (the made parts share the voice's level with the recordings: undone)
      x[0] = (float)bp; x[1] = (float)(turning * (0.15 + 0.85 * load * load) * (0.45 + 0.55 * side) * (cockpit ? 0.35 : 1) * 0.6 * m); x[2] = (float)(300 + 500 * load); x[3] = (float)(4200 + 1800 * sp); x[4] = (float)((4200 + 1800 * sp) * 1.51);
      x[5] = (float)(rec ? 0 : 0.012 * (0.35 + 0.65 * sp) * m); x[6] = (float)hi(15, e.rpm / 60 * sp * 2); x[7] = (float)(e.tail != 0 ? 0.05 * turning * (0.5 + 0.5 * load) * m : 0); lvl = q.level;
    }
    if (k >= EV_MOTOR) { motorVoice(q, k, e, R, x, rec, out); return; }
    if (rec) {
      const double n = revs(S, e); const bool running = k == EV_ROCKET ? e.burning != 0 : S.rpm1 != 0 ? e.rpm > 50 : true, inside = cockpit && S.in[0].clip >= 0;
      // turbines are directional: the compressor's whine radiates forwards, the exhaust's roar backwards
      const double c = !near && !cockpit ? dot(fwd, to) : 0; const bool turb = (k == EV_JET || k == EV_FAN || k == EV_ROCKET) && !cockpit;
      const double front = turb ? 0.7 + 0.6 * hi(0, c) : 1, rear = turb ? 0.65 + 0.35 * hi(0, -c) - 0.25 * hi(0, c) : 1;
      voiced(S, n, inside, front, rear, q.rate, e.ab != 0 ? 1.1 * rear : 0, R); shut(S, n, S.rpm1 != 0 ? thr : 1, R);
      out(running ? S.level * (0.32 + 0.68 * n) * (1 - 0.35 * S.shut * (S.rpm1 != 0 ? 1 - thr : 0)) * multi * lvl : 0, k == EV_ROCKET ? 0.05 : 0.1); // (grows with power; balanced by measurement: about -24 dB props, -26 jets at full)
      if (k == EV_PISTON || k == EV_RADIAL) pops(q, e); return;
    }
    if (k == EV_ELECTRIC) {
      x[0] = (float)((400 + thr * 2600) * dop); x[1] = (float)((200 + thr * 1300) * dop); x[2] = (float)(e.rpm / 60 * e.blades * dop); x[3] = (float)(e.rpm / 60 * e.blades * 0.25 * dop); x[4] = (float)(500 + thr * 900); out((0.14 + thr * 0.32) * multi * 1.6, 0.06);
    } else out(0, 0.1); // (its recordings aren't here yet)
  }
  void voiced(const EngRec& S, double n, bool inside, double front, double rear, double rate, double ab, float* R) {
    pieces(S.out, ENG_OUT, S.step, n, inside ? 0 : 1, front, rear, rate, R + E_GAIN, R + E_RATE); pieces(S.in, ENG_IN, S.step, n, inside ? S.cabin : 0, 1, 1, rate, R + E_GAIN + ENG_OUT, R + E_RATE + ENG_OUT);
    if (S.ab.clip >= 0) { R[E_GAIN + ENG_LAYERS - 1] = (float)ab; R[E_RATE + ENG_LAYERS - 1] = (float)((S.ab.a + (S.ab.b - S.ab.a) * n) * rate); }
  }
  // the throttle closed at these revs: less burns, so it's softer and duller than the recording, which was pulling
  static void shut(const EngRec& S, double n, double thr, float* R) { const double c = S.shut * sq(1 - clampd(thr, 0, 1)); R[E_DULL] = (float)(c > 0.01 ? 20000 * fpow((500 + 1500 * n) / 20000, c) : 20000); }
  // a car's, bike's or boat's (heard.h Motor: its revs, gearbox and mix); the revs are smoothed there already, so the oscillators follow closely
  double groundSpeed, wheelV; bool onGround, afloat;
  template <class Out> void motorVoice(Voice& q, int k, const Play::Voice& e, float* R, float* x, bool rec, Out out) {
    Motor& M = motor[k - EV_MOTOR]; if (!q.motor) { q.motor = 1; M.begin(k - EV_MOTOR, seed ^ (u32)(k + 1) * 2654435761u); }
    M.sound(now, e.rpm, e.spool, e.vmax, e.bite < 0 ? 1 : e.bite, groundSpeed, wheelV, onGround, afloat, q.rate, sq(e.n));
    const double* m = &M.m.fire; for (int i = 0; i < 17; i++) x[i] = (float)m[i]; // (fire .. jg, the second its ease)
    if (rec) { // recorded: what is made up of it falls silent, but for a boat's water
      const EngRec& S = ENG_REC[k]; const double n = clampd((M.rpm - S.rpm0) / (S.rpm1 - S.rpm0), 0, 1.1); voiced(S, n, false, 1, 1, q.rate, 0, R); shut(S, n, e.spool, R); static const u8 OFF_[7] = {2, 3, 7, 8, 10, 12, 16}; for (int i : OFF_) x[i] = 0; out(M.m.gain * S.level * (0.5 + 0.5 * lo(1, n)), M.m.fade);
    } else out(M.m.gain, M.m.fade);
    for (int i = 0; i < (int)M.nPop; i++) burst(CRACKLE, BAND, M.pop[i].hz, 1, M.pop[i].peak, M.pop[i].dur, ENG, M.pop[i].delay);
  }

  // ---- the frame
  void bed(int i, double gain, double rate = __builtin_nan("")) { show().beds[i * 2] = (float)gain; show().beds[i * 2 + 1] = (float)rate; }
  void frame(const double* d, const Play& P) {
    const In in = *(const In*)d; const Play::Heard& h = P.heard; Shows& S = show(); const float none = __builtin_nanf("");
    for (float& x : S.air) x = none; for (float& x : S.beds) x = none; for (float& x : S.eng) x = none; ear = {in.cx, in.cy, in.cz};
    const double e9[9] = {in.cx, in.cy, in.cz, in.fx, in.fy, in.fz, in.ux, in.uy, in.uz}; for (int i = 0; i < 9; i++) S.ear[i] = (float)e9[i];
    const bool cockpit = in.cockpit != 0, dead = in.gone != 0; const double sp = in.airspeed, ck = cockpit ? 0.65 : 1;
    bool cabin = false; for (int k = 0; k < EV_KINDS; k++) if (P.voice[k].n > 0 && v[k].made && sampled(k) && ENG_REC[k].in[0].clip >= 0) cabin = true;
    S.lp = (float)(cockpit ? (cabin ? 5000 : 1600) : 20000);
    groundSpeed = h.speed; wheelV = h.wheelV; onGround = h.rolling != 0; afloat = (int)h.surf == T_WATER;
    for (int k = 0; k < EV_KINDS; k++) {
      float* R = S.eng + k * ENG_ROW; const bool here = P.voice[k].n > 0; R[E_HERE] = here ? 1 : 0;
      if (here) engine(k, P.voice[k], in, h.doppler, R);
      R[E_MODE] = (float)mode(k); R[E_OPEN] = (float)(mode(k) != OFF);
    }
    // ---- the air over it: wind (quieter than the engine, even at jet speeds), a whistle, buffeting
    const double wind = lo(0.4, (sp / 90) * (sp / 90) * 0.3), wrate = 0.8 + lo(sp, 200) / 400; const bool recWind = has(SC_wind_ext) && has(SC_wind_cockpit);
    bed(0, wind * (cockpit ? 0 : 1) * 2.66, wrate); bed(1, wind * (cockpit ? 1 : 0) * 4.6, wrate);
    S.air[0] = (float)(250 + lo(sp, 130) * 9); S.air[1] = (float)(recWind ? 0 : wind * ck); S.air[2] = (float)(900 + sp * 14); { const double w = hi(0, (sp - 60) / 200); S.air[3] = (float)(w * w * 0.1 * ck); }
    S.air[4] = (float)(lo(1.2, h.buffet * 3) * (cockpit ? 1.5 : 0.7)); S.air[5] = (float)(6 + a.roll() * 6);
    // ---- rolling: a recording a surface (the made rumble stands in where one is missing)
    const int surf = (int)h.surf; const bool water = surf == T_WATER; const double gs = h.speed, roll = onGround ? lo(1, gs / 30) : 0;
    const bool recRoll = ground(surf, water, gs, roll, (int)h.gear);
    S.air[6] = (float)(recRoll || water ? 0 : roll * (surf == T_RUNWAY ? 0.45 : 1.0)); S.air[7] = (float)(surf == T_RUNWAY ? 120 : 260); S.air[8] = (float)(surf == T_RUNWAY ? 0.4 : 2.2); S.air[9] = (float)(h.scrape != 0 ? lo(0.5, h.scrape / 40) : 0);
    // ---- tyres sliding sideways (cars and bikes on their wheels): a squeal on hard ground, gravel spray on loose
    if (h.slip == h.slip || skid) {
      skid = 1; const double slip = h.slip == h.slip ? h.slip : 0, slide = onGround ? smooth(1.2, 5, slip) * lo(1, gs / 4) : 0; const bool hard = surf == T_RUNWAY;
      S.air[10] = (float)(hard ? 0.5 : 0); S.air[11] = (float)(hard ? 0 : 0.6); S.air[12] = (float)(hard ? 0 : 0.5); S.air[13] = (float)(950 + 250 * lo(1, slip / 10)); S.air[14] = (float)(slide * (hard ? 0.22 : 0.3) * (cockpit ? 0.7 : 1));
    }
    S.air[15] = (float)(in.stall != 0 ? 0.18 : 0); S.air[16] = (float)(in.stall != 0 ? 0.03 : 0.1); // (continuous while stalled, like the real reed)
    bed(8, in.rain * 2 * (cockpit ? 1.4 : 1)); S.air[17] = (float)(has(SC_rain) ? 0 : in.rain * 0.13 * (cockpit ? 1.6 : 1));
    ambience(in, h);
    airframe(in, h);
    S.space = (float)in.place; S.music = (float)(dead ? 0 : in.mission != 0 ? 2 : h.high != 0 ? 1 : 0); // (the heroic one during a mission, a quiet one cruising high, nothing near the ground or after a crash)
    S.of = (float)of; S.step = (float)++step; S.hush = B->take<border::Sound>().hush;
  }
  // -> whether the recording for this surface is loaded. A bed starts only once it's first heard (the page's part)
  bool ground(int surf, bool water, double gs, double amt, int gear) {
    static const int BED[4] = {SC_roll_runway, SC_roll_grass, SC_roll_dirt, SC_roll_snow}; static const double LEVEL[4] = {2, 1.9, 2, 2.1}, ROUGH[7] = {0.03, 0.4, 1.2, 0.5, 0.4, 0.4, 0.25}; // (kern/world.h T_*)
    const int want = water ? -1 : surf == T_RUNWAY || surf == T_RAIL ? 0 : surf == T_SAND || surf == T_ROCK ? 2 : surf == T_SNOW ? 3 : 1; const double rate = (surf == T_SAND ? 0.85 : surf == T_ROCK ? 1.1 : surf == T_SNOW ? 0.9 : 1) * (0.6 + lo(gs, 60) / 100);
    bool ok = true; for (int i = 0; i < 4; i++) { bed(2 + i, i == want ? amt * LEVEL[i] : 0, i == want ? rate : __builtin_nan("")); if (i == want && !has(BED[i])) ok = false; }
    // on the water: the hull's or floats' swish grows with speed; small waves slap the floats even when stopped
    const double wet = onGround && water ? lo(1, gs / 18) : 0, slap = onGround && water ? 0.45 + 0.55 * lo(1, gs / 6) - 0.5 * clampd((gs - 12) / 20, 0, 1) : 0;
    bed(6, wet * 2.2, 0.75 + lo(gs, 40) / 80); bed(7, slap * 0.8, 0.9 + lo(gs, 20) / 100); if (water) ok = has(SC_water_taxi) && has(SC_float_slap);
    // bumps: knocks through the gear on rough ground, more often the faster you go
    const double dt = bumpT == bumpT ? lo(0.1, now - bumpT) : 0; bumpT = now; const double rough = onGround && !water ? ROUGH[surf] : 0;
    if (rough != 0 && gs > 2 && a.roll() < rough * lo(1, gs / 15) * 3.5 * dt) {
      const int k = (int)fl(a.roll() * 3); const double p = lo(1, 0.35 + gs / 25) * (0.6 + a.roll() * 0.4), r = (gear == 0 ? 0.9 : 0.75) + a.roll() * 0.3; shot(SC_bump_1 + k, 0.8 * p * (gear == 0 ? 1 : 0.6), r, 0, ROLL);
    }
    return ok;
  }
  // where you are: the sea or a lake near by, night, the meadow's day, birds round you
  void ambience(const In& in, const Play::Heard& h) {
    Shows& S = show(); const double agl = h.agl, near = h.water, low = agl < 200 ? fexp(-hi(0, agl - 2) / 28) : 0; const bool sea = (int)in.place == 3, night = in.night != 0, day = in.day != 0; // (3: the islands, soundClips.js SPACES)
    bed(9, sea ? near * 1.38 : 0); bed(10, sea ? 0 : near * 1.1); S.air[18] = S.air[19] = 0; { const float e[5] = {(float)h.shx, (float)h.shy, (float)h.shz, (float)hi(700, 21000 * fexp(-h.shd / 160)), (float)h.wide}; for (int i = 0; i < 5; i++) S.shore[i] = e[i]; }
    bed(11, night ? low * 0.52 : 0); bed(12, day ? low * 0.73 : 0); // (insects and grass: at your feet, gone from a few tens of metres up)
    if (day && low > 0.2 && a.roll() < 0.02 * low) bird(sea);
  }
  // birdsong, made: a few notes from somewhere round you (a gull's by the sea)
  void bird(bool gull) {
    double n[6 + 8 * 4]; const double ang = a.roll() * PI * 2, d = 30 + a.roll() * 80; const int notes = gull ? 2 + (int)fl(a.roll() * 3) : 3 + (int)fl(a.roll() * 6); const double base = gull ? 900 + a.roll() * 300 : 2600 + a.roll() * 2400;
    n[0] = of; n[1] = gull; n[2] = ear.x + fcos(ang) * d; n[3] = ear.y + 10; n[4] = ear.z + fsin(ang) * d; n[5] = notes;
    for (int i = 0; i < notes; i++) {
      double* q = n + 6 + i * 4; q[0] = i * (gull ? 0.38 : 0.09 + a.roll() * 0.05); q[1] = gull ? 0.32 : 0.05 + a.roll() * 0.05; q[2] = base * (gull ? 1.2 : 1 + a.roll() * 0.3); q[3] = base * (gull ? 0.7 : 1.2 + a.roll() * 0.5);
    }
    if (ears) { float m[40]; m[0] = (float)((i32)T::bird & 255); for (int i = 1; i < 6 + notes * 4; i++) m[i] = (float)n[i]; ears(m, 6 + notes * 4); return; } B->send((i32)T::bird, 0, B->flight, n, 6 + notes * 4, 0, 0, false);
  }
  // fire at a burning engine, the airframe creaking under g, a damaged part's rattle and flutter
  void airframe(const In& in, const Play::Heard& h) {
    Shows& S = show(); const bool ck = in.cockpit != 0; const double fire = h.fire != 0 ? h.fireAmt : 0, as = in.airspeed;
    if (h.fire != 0) { S.air[22] = (float)h.firex; S.air[23] = (float)h.firey; S.air[24] = (float)h.firez; }
    bed(13, fire * (ck ? 0.7 : 1)); if (!has(SC_fire_loop) && fire > 0 && a.roll() < 0.25) burst(CRACKLE, HIGHPASS, 700, 0.7, 0.4 * fire, 0.4, FIRE);
    const double g = ab(in.g);
    if (g > 4 && now > creakT && a.roll() < 0.05 + 0.05 * (g - 4)) { // (with a cooldown, so it never chatters)
      const bool big = g > 6.5 && a.roll() < 0.5; const double k = lo(1, (g - 4) / 4); const int d = ck ? FX : at({in.ax, in.ay, in.az}); // (inside you hear your own airframe)
      const int c = big ? SC_groan : SC_creak_1 + (int)fl(a.roll() * 3); const double r = 0.85 + a.roll() * 0.3;
      if (!shot(c, 0.6 * (0.5 + 0.5 * k) * (ck ? 1 : 0.6), r, 0, d)) { const double f = 160 + a.roll() * 80; tone(SAWTOOTH, f, 120, 0.02, 0.8, 0, d); }
      creakT = now + 1.5 + a.roll() * 2.5;
    }
    const double r = clampd((h.rattle - 0.25) / 0.5, 0, 1) * smooth(20, 90, as); bed(14, r * 0.28 * (ck ? 1 : 0.6), 0.8 + lo(as, 200) / 300);
    if (r > 0) flutter = 1; if (flutter) { S.air[20] = (float)(r * 0.34 * (ck ? 1 : 0.6)); S.air[21] = (float)(8 + lo(as, 200) / 8); }
  }
  // the living world's numbers (heard.h: its voices and beds; its single sounds are told)
  void world(const Heard& H) {
    Shows& S = show(); const double* p = &H.v[0].gen; for (int i = 0; i < SoundRow::WORLD; i++) S.world[i] = (float)p[i];
    for (int k = 0; k < (int)H.nShot; k++) { const Heard::Shot& s = H.shot[k]; tell(T::far, s.clip, s.x, s.y, s.z, s.gain, s.ref, s.delay, s.rate, s.air); }
  }
};
static_assert(sizeof(Heard::Voice) * Heard::VOICES + sizeof(Heard::Bed) * Heard::BEDS == SoundRow::WORLD * 8);
static_assert(sizeof(SoundRow) == sizeof(border::Sound::Shows) - __builtin_offsetof(border::Sound::Shows, ear)); // (what is in the border from `ear` on is a row of the speaker's)
EX(sndSize) int sndSize() { return sizeof(Mixer); }
EX(sndNew) Mixer* sndNew(border::Border* B, u32 seed) { Mixer* M = (Mixer*)halloc(sizeof(Mixer)); M->make(B, seed); return M; }
// room for the frame's numbers (Mixer::In)
EX(sndEars) void sndEars(Mixer* M, void (*f)(const float*, int)) { M->ears = f; }
EX(sndIn) double* sndIn(Mixer* M) { return M->frameIn; }
EX(sndNow) void sndNow(Mixer* M, double now) { M->now = now; M->tick(); }
EX(sndBegin) void sndBegin(Mixer* M, double flight, int running) { M->begin(flight, running != 0); }
EX(sndFrame) void sndFrame(Mixer* M, const Play* P) { M->frame(M->frameIn, *P); }
EX(sndPlay) void sndPlay(Mixer* M, int name, double p, int placed, double x, double y, double z, int soft, double in) { const V3 at = {x, y, z}; M->play(name, p, placed ? &at : nullptr, soft != 0, in); }
EX(sndBoom) void sndBoom(Mixer* M, double P, double x, double y, double z, int cockpit) { M->ours(P, {x, y, z}, cockpit != 0); }
EX(sndStrain) void sndStrain(Mixer* M, double x, double y, double z, int cockpit) { M->strain({x, y, z}, cockpit != 0); }
EX(sndHit) void sndHit(Mixer* M, double x, double y, double z, double power, int glass, int material) { M->hit({x, y, z}, power, glass != 0, material); }
EX(sndCollapse) void sndCollapse(Mixer* M, double x, double y, double z, double size, int end) { M->collapse({x, y, z}, size, end != 0); }
EX(sndMission) void sndMission(Mixer* M, int kind, int n, int total, double in) { M->mission(kind, n, total, in); }
EX(sndStart) void sndStart(Mixer* M, int kinds) { M->start(kinds); }
EX(sndStop) void sndStop(Mixer* M, int kinds) { M->stop(kinds); }
EX(sndWorld) void sndWorld(Mixer* M, const Heard* H) { M->world(*H); }
// which clips the living world may use, a bit each (its first thirty); and whether there's sound at all
EX(sndClips) int sndClips(const Mixer* M) { int m = 0; for (int c = 0; c < 30; c++) m |= M->has(c) << c; return m; }
EX(sndOn) int sndOn(const Mixer* M) { return M->on(); }
}
