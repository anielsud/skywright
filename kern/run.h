// The run of the game: what state it's in and all that moves it from one to another (start, restart, end, pause, on foot and back), which frame is a frame and how long, how much picture the
// device can keep up with, and what a flight's events come to: what's heard, said and noted of them. The page only sends commands and shows what the state says (border/run.h; src/page/flightPage.js).
//   HANGAR -start-> LOADING -made-> FLIGHT (its loading screen up while `warm`) -end-> HANGAR      FLIGHT -restart-> LOADING      LOADING -failed, end-> HANGAR      HANGAR -tunnel-> TUNNEL -> HANGAR
// What is still JavaScript (src/runK.js: making a place and taking it down, the vehicle's own switches, the walker's figure) is given as things to do, in order: rnDo hands them out one at a time, each done
// before the next is asked for, and says how it went (rnMade, rnFailed, rnActed ...). The C++ that will load a place takes MAKE's and UNMAKE's part, nothing else here changes.
// One that lasts; it keeps no pointer to a World: its flight's frame is given with each call (rnFrame, in the World's own module; the rest in the page's).
#pragma once
#include "border.h"
#include "sound.h"
#include "round.h"
#include "feats.h"
#include "pacer.h"
#include "logbook.h"
#include "missions.h"
#include "peers.h"
namespace game {
// how much picture the device can keep up with (Settings > Graphics): in a flight or the hangar the render resolution, then the effects, stepped down while frames are slow and back up once they're quick. A chosen
// quality keeps its content: only the resolution moves. What is slow goes by the frame pacing: Steady 30 holds frames to 33 ms on purpose
struct Govern {
  static constexpr double HOLD = 1500, SLOW_S = 1.5, FAST_S = 5, FAST_MAX = 120, REGRET = 10000; // (ms between steps; s slow before a step down; s quick before a step up, at first and at most; a step up followed by slow frames within this many ms was a mistake)
  // where the chip tells how long it took over each picture (the app: tools/native/app/frame.cpp), the size goes down by that and not by the pace: too much for it, it runs flat out, a picture's time goes with its
  // pixels, and the size that fits is gone to at once. Room it doesn't show: with less to do it runs slower and takes as long (the tablet, 2026-12-27). So up is tried a step at a time, the next try later after one that was too many
  static constexpr double FULL = 0.92, LATE = 1.05, AIM = 0.9, OVER_S = 0.4, HELD = 1500, ROOM_S = 3, SETTLE = 700, ODD = 1000, WAIT = 30; // (of a picture's due: pictures LATE times that apart, and the chip at more than FULL of it, for OVER_S s is too much (its readings alone jump about, and 30 a second was held at sizes they called too large), AIM is what a smaller size is chosen for; s within it before a step up is tried, at first; ms from a new size until its first pictures are through; no picture takes ODD ms: the app was held up; s between tries at most; ms after a hold-up, as a flight starts, that say nothing)
  double scale, level, ema, fps, slowT, fastT, lastChange, wait, raised; // (raised: when it last went up, NaN: not)
  double held; // (when a picture last came much later than those before it, NaN: not)
  double there[2]; // (the size and the effects of where the game is not, hangar or flight: the hangar is after 60 a second, and what it had to give up for that is no measure for a flight)
  bool tells; bool turn() { if (!tells) return false; const double s = scale, l = level; scale = there[0]; level = there[1]; there[0] = s; there[1] = l; took = raised = __builtin_nan(""); ema = 16.7; slowT = fastT = 0; wait = FAST_S; return scale != s || level != l; } // (from the one to the other; where the chip doesn't tell, one size for both, as it was) -> it is another
  double took; // (ms the chip takes over a picture, smoothed; NaN: it doesn't tell)
  void chip(double ms) { if (ms > 0 && ms < ODD) tells = true, took = took == took ? took + (lo(100, ms) - took) * 0.15 : lo(100, ms); }
  bool aim(double dt, double now, bool manual, bool steady) {
    const double due_ = due(steady), least = manual ? 0.6 : 0.55; if (ema > due_ * LATE) { fastT = 0; if (took > due_ * FULL) slowT += dt; else slowT = 0; } else { slowT = 0; fastT += dt; } if (held == held && now - held < HELD) { slowT = fastT = 0; return false; }
    if (now - lastChange < SETTLE) return false; double s = scale, l = level;
    if (slowT > OVER_S) {
      if (raised == raised && now - raised < REGRET) wait = lo(WAIT, wait * 2); raised = __builtin_nan("");
      if (s > least + 0.005) s = hi(least, lo(s - 0.04, s * __builtin_sqrt(due_ * AIM / took))); else if (!manual && l < 3 && slowT > SLOW_S) l++; else return false;
    } else if (fastT > wait && (s < 1 || l > 0)) { if (raised == raised && now - raised >= REGRET) wait = hi(ROOM_S, wait / 2); /* (the last one held) */ if (l > 0 && s >= 0.9) l--; else if (s < 1) s = lo(1, s + 0.08); else l--; /* (the size first: what was given up for it at the smallest size didn't fit there, and the shadows came on for 2 s in every 30, #1069) */ raised = now; } else return false;
    took *= s * s / (scale * scale); ema = lo(ema, due_); scale = s; level = l; slowT = fastT = 0; lastChange = now; return true;
  }
  void begin() { tells = false; took = held = __builtin_nan(""); scale = there[0] = 1; level = there[1] = 0; ema = 16.7; fps = 60; slowT = fastT = lastChange = 0; wait = FAST_S; raised = __builtin_nan(""); }
  static double slow(bool steady) { return steady ? 40 : 22; } static double fast(bool steady) { return steady ? 35 : 17.5; } static double due(bool steady) { return steady ? 33.4 : 16.7; }
  void frame(double ms) { ema += (lo(100, ms) - ema) * 0.05; fps = 1000 / ema; }
  // one step up or down if it's time. tier: 0 Low .. 3 Ultra
  bool step(double ms, double now, bool manual, int tier, bool steady) {
    if (took == took && ms > hi(90, ema * 2.5)) held = now; if (ms > hi(250, ema * 4)) return false; /* (a hitch, against the recent frames) */ const double dt = lo(0.1, ms / 1000); if (took == took) { if (wait == FAST_S) wait = ROOM_S; return aim(dt, now, manual, steady); }
    if (ema > slow(steady)) { slowT += dt; fastT = 0; } else if (ema < fast(steady)) { fastT += dt; slowT = 0; } else slowT = fastT = 0;
    if (now - lastChange < HOLD) return false;
    if (slowT > SLOW_S) {
      if (raised == raised && now - raised < REGRET) wait = lo(FAST_MAX, wait * 2); /* (the step up was one too many: longer before the next try) */ raised = __builtin_nan(""); slowT = 0; const double s = scale, l = level;
      if (manual) { if (s > 0.6) scale = hi(0.6, s - 0.1); } else if (tier == 3 && l == 0 && s < 0.95) level = 1; /* (Ultra: its effects after one step of the resolution) */ else if (s > 0.55) scale = hi(0.55, s - 0.12); else if (l < 3) level++;
      if (s == scale && l == level) return false; lastChange = now; return true;
    }
    if (fastT > wait && (scale < 1 || (!manual && level > 0))) {
      if (!manual && level > 0 && scale >= 0.9) level--; else if (scale < 1) scale = lo(1, scale + 0.08); else level--;
      fastT = 0; raised = lastChange = now; return true;
    }
    return false;
  }
  bool struggling(bool steady) const { return scale <= 0.56 && ema > slow(steady); } // (at the bottom and still slow)
  // the next flight's quality on Auto, by how this one ran: active s of it, bad of them struggling, full of them at full resolution and effects; gpu: the median ms the chip took a frame (NaN: not known). Up only on a
  // measured margin: its time, at what the next quality costs more (an M1 Pro over New York), still leaving a fifth of the frame
  static int next(int i, double active, double bad, double full, double gpu, bool steady) {
    static const double COST[] = {5, 7, 11, 17}; if (!(active >= 40)) return i; if (bad > active * 0.25) return i ? i - 1 : 0;
    return i < 3 && gpu > 0 && full > active * 0.9 && gpu * COST[i + 1] / COST[i] < due(steady) * 0.8 ? i + 1 : i;
  }
};

struct Sortie {
  using Tell = border::Run::Tell;
  using Controls = border::game::Controls; static constexpr double HANGAR = 0, LOADING = 1, FLIGHT = 2, TUNNEL = 3; enum { MENU = 1, REPORT = 2, HELD = 4 }; enum { A_REPORT = Controls::REPAIR + 1 };
  // what the JavaScript half is to do. MAKE: a place, from the words given (text); UNMAKE again; ACT which; SPOT: is there somewhere to get out; OUT, IN_: the figure; FIX; QUALITY: the tier, the resolution or the effects changed; SIZE: the window did; RATIO: only how many pixels; PAINTED n;
  // TAKE: the parked car numbered `pick` is to be the vehicle you are in, SWAP then: the other one there is of yours (then: BRING, it is brought here first), each of them answered with ride()
  enum { NOTHING, MAKE, UNMAKE, ACT, SPOT, OUT, IN_, FIX, QUALITY, SIZE, RATIO, PAINTED, TUNNEL_ON, TUNNEL_OFF, PENS, LEAP, BRING, SET_, TAKE, SWAP, BOARD, ALIGHT }; struct Job { int what; double a; };
  enum { T_HINT, T_CREDIT, T_BLACK, T_LIGHT, T_RACE, T_LANDED, T_PARK, T_DARK }; struct Timer { double at; int what; double a, b; };
  enum { GO = 1, SKIP = 2, CAME = 4, LEFT = 8, FLIES = 16, DRAWN = 32 }; // (tick: a frame; let go for the pacing; the hangar's come to, is left; a flight's to be stepped; the frame before was drawn)
  enum { MOVE_PX = 1280 * 770, STATS = 9, TEXT = 1 << 15 }; enum { PL_PLACE = Mixer::PL_UI + 3, PL_ROTATE = Mixer::PL_UI + 7, PL_MOVE }; // (soundClips.js PLAYS)
  // the numbers the JavaScript half reads and sets, by name (rnNames)
#define RN_NUMS(X) X(state) X(why) X(foot) X(black) X(over) X(warm) X(pending) X(warmN) X(warmT) X(settling) X(waits) X(debug) X(hud) X(reporting) X(shot) X(tier) X(autoTier) X(scale_) X(level_) X(steer) X(jump) X(dt) X(raw) X(drawnMs) X(ratio) X(low) X(t0) X(kind) X(real) X(stallWarn) X(cam) X(metric) \
  X(gpuMs) X(players) X(drew) X(near_) X(mends) X(spot) X(down) X(fixing) X(walked) X(begun) X(wantHangar) X(full) X(sky) X(leaps) X(far_) X(pick) X(lent) X(blind) X(drives)
#define N_(n) double n;
  RN_NUMS(N_)
#undef N_
  border::Border* B; Mixer* M; Pace* P; Govern Q; Job job[64]; int nJob, atJob; Timer timer[32]; int nTimer; double last, at, was, best, stat[STATS], how[8]; int rode; /* (the kinds got into on this flight, a bit each: told once how it goes) */ bool glides, stays, armed, seen, hinted, mendHinted, reasonsTold; char cfg[TEXT], names[TEXT / 2], title[96], outcome[24];
  Feats feats; double dead, still, ground, boat, damaged; void* going; // (of the vehicle, as the last frame left it; going: what steps the flight there is: step.h)

  // ---- small things
  void begin(border::Border* b, Mixer* m, Pace* p) { memset((void*)this, 0, sizeof *this); B = b; M = m; P = p; Q.begin(); hud = drew = seen = 1; at = __builtin_nan(""); ratio = 1; tier = autoTier = 2; still = 1; }
  void todo(int what, double a = 0) { if (nJob < 64) job[(atJob + nJob++) & 63] = {what, a}; }
  void later(double now, double ms, int what, double a = 0, double b = 0) { if (nTimer < 32) timer[nTimer++] = {now + ms, what, a, b}; }
  Logbook& log() const { return *border::bookOf(*B); }
  void say(const char* what, double a = 0, double b = 0) { B->tellText(Tell::say, what, a, b, 0); }
  // "what<tab>the part's name"
  void sayOf(const char* what, int part, double a = 0) { char s[160]; int n = 0; while (*what) { s[n++] = *what++; asm volatile(""); } s[n++] = '\t'; const char* p = names; for (int k = 0; k < part && *p; k++) { p += border::Border::len(p) + 1; } while (*p && n < 158) { s[n++] = *p++; asm volatile(""); } s[n] = 0; B->tellText(Tell::say, s, a, 0, 0); }
  void play(int name, double p = 1, const V3* where = nullptr, bool soft = false, double in = 0) { if (M) M->play(name, p, where, soft, in); }
  void noted(const char* kind, const char* what) { log().say(kind, what); }
  bool flying() const { return state == FLIGHT && begun != 0; } bool steady() const { return pace() == Pace::STEADY; } int pace() const { return (int)B->take<border::Run>().pace; }
  const border::Run::Takes& set() const { return B->take<border::Run>(); }

  // ---- the picture's size
  double fixedRes() const { const double r = set().res; return r < 0 ? hi(set().dpr, 0.01) : r; } // (0: Auto)
  double wanted() { return full = wants(); } double wants() const { const double f = fixedRes(); if (f > 0) return f; return hi(0.5, lo(set().dpr > 0 ? set().dpr : 1, tier == 0 ? 1 : 1.25) * Q.scale); }
  void tiers() { tier = set().quality > 0 ? set().quality - 1 : autoTier; scale_ = Q.scale; level_ = Q.level; }
  void quality() { tiers(); ratio = wanted(); low = 0; todo(QUALITY); }
  // what of the settings and the window has changed since it was last looked at
  void looks() {
    const auto& S = set(); const double now[8] = {S.quality, S.res, S.dpr, S.w, S.h, S.touch, 0, 0}; if (!(S.dpr > 0)) return; /* (the page hasn't said yet) */ const bool first = !(how[2] > 0), q = now[0] != how[0], r = now[1] != how[1], z = now[2] != how[2] || now[3] != how[3] || now[4] != how[4];
    memcpy(how, now, sizeof how); if (first) { quality(); return; } if (q) { Q.scale = Q.there[0] = 1; Q.level = Q.there[1] = 0; } if (r) Q.scale = Q.there[0] = 1; if (q || r) quality(); else if (z) { ratio = wanted(); todo(SIZE); }
  }
  // the hangar at Low while its view moves (#530): on a canvas of at most MOVE_PX pixels from the second frame in a row that draws, one at full size once it stops
  int hangar(bool want, bool other) {
    const bool draw = want || other || low != 0; if (draw) { const double pr = wanted(), n = set().w * set().h * pr * pr; const bool l = want && wantHangar != 0 && tier == 0 && n > (double)MOVE_PX * 1.2; if (l != (low != 0)) { low = l; ratio = l ? pr * lo(1, __builtin_sqrt((double)MOVE_PX / n)) : pr; todo(RATIO); } }
    wantHangar = want; return draw;
  }

  // ---- from one state to another
  void start(double b, const char* text) { if (state == LOADING || state == TUNNEL) return; if (state == FLIGHT) leave(false); u32 n = 0; while (text[n] && n < TEXT - 1) { cfg[n] = text[n]; n++; } cfg[n] = 0; best = b; go(); }
  void go() { state = LOADING; tiers(); todo(MAKE); }
  // the place is there, and what flies in it: begun, the loading screen still up. kind: vehicleKind.js KINDS; real: 0 Arcade, 1 Pilot, 2 Simulator; stands: it stands on wheels, skids or water; hint: what its kind is told first (T_HINT's words)
  void made(double now, double k, double r) {
    B->flight++; state = FLIGHT; begun = 1; kind = k; real = r; why = foot = black = over = reporting = shot = debug = sky = leaps = far_ = jump = warmN = settling = waits = 0; hud = 1; warm = pending = 1; warmT = now; t0 = now; stallWarn = k == 0; stays = false; /* (stays: whoever flies it can't get out, step.h shut: not offered) */ near_ = mends = spot = lent = pick = 0; rode = 0; dead = damaged = 0; still = ground = 1; boat = k == 5; metric = set().metric; nTimer = 0; bolt = __builtin_nan("");
    for (double& s : stat) s = 0; stat[7] = __builtin_nan(""); title[0] = outcome[0] = 0; if (k == 4 || k == 5 || k == 3 || k == 2) later(now, 1500, T_HINT, k, r); else if (k == 1) later(now, 1500, T_HINT, k, r); feats.begin();
  }
  void failed(const char* s) { leave(false); /* (its loading screen up: a file of the ground that can't be used) */ state = HANGAR; begun = 0; B->tellText(Tell::failed, s); }
  void leave(bool again) {
    if (!flying()) return; nTimer = 0; begun = 0; state = HANGAR; todo(UNMAKE, again); B->flight++; B->tell(Tell::over, again); why = foot = black = over = warm = pending = reporting = shot = debug = near_ = mends = spot = sky = leaps = far_ = 0; tiers(); ratio = wanted(); low = 0; todo(SIZE);
  }
  void restart() { if (flying()) { leave(true); go(); } }
  void tunnel(bool on) { if (on && state == HANGAR) { state = TUNNEL; todo(TUNNEL_ON); } else if (!on && state == TUNNEL) { state = HANGAR; todo(TUNNEL_OFF); todo(SIZE); } B->tell(Tell::tunnel, state == TUNNEL); }
  // after a flight on Auto: the next one's quality
  void better() {
    Logbook& L = log(); if (set().quality > 0 || !L.autoHow() || L.in[0] != autoTier) return; const int to = Govern::next((int)autoTier, L.in[1], L.in[2], L.in[3], L.in[4], L.in[5] != 0); if (to == autoTier) return;
    static const char* T[] = {"low", "medium", "high", "ultra"}; Json j; j.start(L.text, 200); j.open(); j.s("from", T[(int)autoTier]); j.s("to", T[to]); j.close(); L.autoSay(j.n); B->tellText(border::Log::Tell::autoQuality, L.out); autoTier = to; Q.scale = 1; Q.level = 0; tiers(); ratio = wanted(); B->tell(Tell::tier, to);
  }

  // ---- paused: any reason will do
  void stats(Tell what, double a, double b, double c, const char* text) { const double v[7 + STATS] = {a, b, c, stat[0], stat[1], stat[2], stat[3], stat[4], stat[5], stat[6], stat[7], stat[8], land[3], land[4], land[2], land[5]}; B->send((i32)what, 0, B->flight, v, 7 + STATS, text, border::Border::len(text), false); }
  void pause(bool on) {
    if (!flying()) return; if (!on) { why = 0; reporting = 0; B->tell(Tell::unmenu); return; }
    why = (int)why | MENU; stats(Tell::menu, kind, boat, 0, "");
  }
  void act(int a) {
    static const char* NAME[] = {"gear", "flaps", "camera", "smoke", "pause", "hud", "map", "lights", "debug", "jump", "exit", "repair", "report"}; if (a < 0 || a > A_REPORT) return; noted("action", NAME[a]); if (!flying()) return;
    if (riding()) { if (a == Controls::EXIT) { if (black != 0) return; if (near_ != 5) { say("waitForStop"); return; } black = 1; later(p_clock(), 200, T_BLACK, ALIGHT); return; } if (a == Controls::CAMERA) { todo(ACT, a); return; } if (a == Controls::JUMP) { jump = 1; return; } if (a == Controls::REPAIR) return; }
    if (foot != 0 && (a == Controls::GEAR || a == Controls::FLAPS || a == Controls::SMOKE || a == Controls::CAMERA)) return; // (on foot: the vehicle's switches are out of reach)
    switch (a) {
      case Controls::EXIT: if (foot == 0) { if (leaps != 0) { if (black == 0) todo(LEAP); } else out(); } else if (far_ != 0 && near_ == 0) bring(); else if (sky != Sky::FALLING && sky != Sky::OPEN) in(); break;
      case Controls::JUMP: if (foot != 0) jump = 1; break;
      case Controls::REPAIR: if (foot != 0) mend(); break;
      case Controls::GEAR: case Controls::FLAPS: case Controls::CAMERA: case Controls::SMOKE: todo(ACT, a); break;
      case Controls::PAUSE: pause(why == 0); break;
      case A_REPORT: if (reporting == 0) { reporting = shot = 1; why = (int)why | REPORT; } break; // (the picture is taken right after the next frame is drawn)
      case Controls::HUD_: hud = hud == 0; break;
      case Controls::DEBUG: debug = debug == 0; break;
    }
  }
  // how a switch of the vehicle's went (acts.h; smoke: 0 none, 1 off, 2 on)
  void acted(int a, int r) {
    if (a == Controls::GEAR) { if (r == 1) say("gearStays"); else if (r) { play(Mixer::PL_GEAR); say(r == 2 ? "gearDown" : "gearUp"); } }
    else if (a == Controls::FLAPS) { play(Mixer::PL_FLAPS); say("flaps", r); }
    else if (a == Controls::SMOKE) say(r == 0 ? "smokeNone" : r == 2 ? "smokeOn" : "smokeOff");
  }

  // ---- out of the vehicle and back: behind a quick fade to black
  void out() {
    if (foot != 0 || black != 0) return; if (still == 0 || (dead == 0 && ground == 0 && boat == 0)) { say(ground != 0 || dead != 0 ? "stopFirst" : "landFirst"); return; } todo(SPOT);
  }
  void spotted(double now, bool any) { if (!any) { say("noRoom"); return; } black = 1; later(now, 200, T_BLACK, (int)OUT); }
  // out of it in the air, at once: from 15 m up, as high as there's air to fall through. (A parachute is always worn: sky.h)
  void leapt(bool any) { if (!any) { say("noRoom"); return; } hinted = true; sky = Sky::FALLING; foot = 1; say("falling"); noted("foot", "jumped"); aboutFoot("jump", -1, -1); }
  // it's too far off, or in pieces: brought to the nearest road or runway, whole, with you in it
  bool riding() const { return foot != 0 && near_ >= 5; }
  void bring() { if (foot == 0 || black != 0 || down != 0 || fixing > 0 || sky == Sky::FALLING || sky == Sky::OPEN) return; black = 1; noted("foot", "brought"); if (lent != 0) later(p_clock(), 200, T_DARK, SWAP, BRING); else later(p_clock(), 200, T_DARK, BRING); } // (your own, not the car you took)
  void in() { if (foot == 0 || black != 0 || down != 0 || fixing > 0 || (dead != 0 && near_ < 2)) return; if (near_ == 0) { say("walkUp"); return; } black = 1; if (near_ == 4) { later(p_clock(), 200, T_BLACK, BOARD); return; } if (near_ == 1) later(p_clock(), 200, T_BLACK, IN_); else if (near_ == 2) later(p_clock(), 200, T_DARK, SWAP, IN_); else later(p_clock(), 200, T_DARK, TAKE); }
  // what TAKE or SWAP came to: another vehicle is the one you are in now. ok: it is (else: it couldn't be); k: its kind; code: the taken one's design, as the others in a session are told it, 0: it is the one you came with; then: IN_ or BRING
  void ride(double now, bool ok, double k, const char* code, int then) { const bool own = !code || !*code;
    if (!ok) { black = 0; put_(1, "It won't start!"); return; } const bool first = !own && then == IN_; kind = k; stallWarn = k == 0; boat = k == 5; lent = !own; over = near_ = mends = spot = leaps = far_ = dead = damaged = 0; still = ground = 1; B->tellText(Tell::ride, own ? "" : code, k, own, 0);
    todo(then); if (then == IN_) later(now, 300, T_LIGHT); if (first && !(rode >> (int)k & 1)) { rode |= 1 << (int)k; later(now, 1500, T_HINT, k, real); }
  }
  void put_(int how, const char* s) { B->tellText(Tell::put, s, how, 0, 0); }
  void stepped(bool isOut) { foot = isOut; if (isOut) { hinted = true; say("onFoot"); } noted("foot", isOut ? "out" : "in"); aboutFoot(isOut ? "out" : "in", isOut ? -1 : walked, -1); }
  void aboutFoot(const char* what, double m, double back) { static const char* KIND[] = {"plane", "heli", "rocket", "car", "bike", "boat"}; Logbook& L = log(); L.in[0] = m; L.in[1] = back; Json j; j.start(L.text, 200); j.open(); j.s("act", what); j.s("kind", KIND[(int)kind]); j.close(); L.foot(j.n); B->tellText(border::Log::Tell::onFoot, L.out); }
  bool canMend() const { return foot != 0 && black == 0 && down == 0 && !(fixing > 0) && mends != 0; }
  void mend() { if (!canMend()) { say(damaged != 0 ? "faceIt" : "nothingToFix"); return; } todo(FIX); play_("rotate"); noted("foot", "repair"); }
  void play_(const char* s) { if (M) M->play(*s == 'r' ? PL_ROTATE : PL_PLACE, 1, nullptr, false, 0); }

  // what counts for the achievements, to the page
  void counted() { for (int i = 0; i < feats.n; i++) B->tellText(Tell::feat, FEAT_NAMES[feats.say[i].what], feats.say[i].n, 0, 0); feats.n = 0; }

  // ---- the end of a flight: said once. kind: 1 in pieces, 2 crashed, 3 a crash landing, 4 none now, 5 the course flown, 6 the challenge's landing, 7 crashed in it
  void end(int k, double a, double b, double c) {
    static const char* T[] = {"", "Kaboom! It’s in pieces.", "Crashed!", "Crash landing!", "Splashdown! Glub glub.", "Course complete: ", "Landing score: ", "Crashed on landing"}; static const char* O_[] = {"", "destroyed", "crashed", "crashed", "splashdown", "race_done", "landing_done", "crashed"};
    char s[96]; Json j; j.start(s, sizeof s); j.raw(T[k]); if (k == 5) { tenths(j, a); j.raw(" s"); } if (k == 6) j.num(a); noted("end", s); if (!flying() || over != 0) return; over = 1; u32 n = 0; do title[n] = s[n]; while (s[n++]); n = 0; do outcome[n] = O_[k][n]; while (O_[k][n++]);
    stats(Tell::ended, k, b, c, title);
  }
  static void tenths(Json& j, double v) { const double t = roFixed(v, 10), w = fl(t / 10); j.num(w); j.put('.'); j.num(t - w * 10); }

  // ---- a frame of the page's. now: its time, t: the clock (ms) -> what is to be done of it
  int tick(double now, double t) {
    looks(); timers(t); const bool fly = flying() && warm == 0 && why == 0; const int r = P->tick(now, t, pace(), fly, 0); if (r) { P->win.skip(r == Pace::SKIP_QUEUE); P->fl.skip(r == Pace::SKIP_QUEUE); return SKIP; }
    raw = now - last; dt = lo(0.1, raw / 1000); drawnMs = __builtin_nan(""); if (drew != 0) { if (at == at) drawnMs = last - at; at = last; } last = now;
    if (fly) { P->drawn(now); P->win.frame(0, raw, 100); P->fl.frame(0, raw, 100); } else P->reset();
    govern(t); int o = GO; if (state != was) { o |= state == HANGAR ? CAME : LEFT; if ((state == HANGAR) != (was == HANGAR) && was == was && !(fixedRes() > 0) && Q.turn()) quality(); if (state != HANGAR && low != 0) { low = 0; ratio = wanted(); todo(RATIO); } if (state != HANGAR) wantHangar = 0; was = state; } if (drawnMs == drawnMs) o |= DRAWN; if (flying() && pending == 0) o |= FLIES; return o;
  }
  void govern(double t) {
    if (drawnMs != drawnMs) return; const double d = lo(0.1, drawnMs / 1000), ms = d * 1000; const bool on = flying(), st = steady() && state == FLIGHT; Q.frame(ms); Logbook& L = log();
    if (on && why == 0 && warm == 0 && time > 8 && !(fixedRes() > 0)) { L.in[0] = tier; L.in[1] = d; L.in[2] = Q.struggling(st); L.in[3] = Q.scale >= 1 && Q.level == 0; L.in[4] = gpuMs > 0 ? gpuMs : 0; L.in[5] = st; L.autoNote(); }
    if (on) { L.in[0] = d; L.in[1] = Q.fps; L.in[2] = why != 0; L.in[3] = Q.level; L.in[4] = players; L.in[5] = (t - t0) / 1000; L.frame(); }
    if ((state == FLIGHT || state == HANGAR) && !(fixedRes() > 0) && Q.step(ms, t, set().quality > 0, (int)tier, st)) quality();
  }
  double time; // (the flight's clock, as the last frame left it)
  void timers(double t) {
    for (int i = 0; i < nTimer; i++) {
      if (timer[i].at > t) continue; const Timer x = timer[i]; for (int k = i + 1; k < nTimer; k++) timer[k - 1] = timer[k]; nTimer--; i--;
      switch (x.what) {
        case T_HINT: { if (x.a == 0 && glides) { say("glider"); break; } static const char* H[] = {"hint.plane", "hint.heli", "hint.rocket", "hint.car", "hint.bike", "hint.boat"}; say(H[(int)x.a], x.b); break; }
        case T_CREDIT: say("credit"); break;
        case T_PARK: say("park"); break;
        case T_BLACK: todo((int)x.a); later(t, 0, T_LIGHT); break;
        case T_DARK: todo((int)x.a, x.b); break;
        case T_LIGHT: black = 0; break;
        case T_RACE: end(5, x.a, x.b, best); break;
        case T_LANDED: end(land[0] != 0 ? 7 : 6, land[1], land[1], 0); break;
      }
    }
  }
  double bolt, boltIn; // (a flash of the last step: how loud its thunder is, NaN: none; when it is heard, s)
  double land[6]; // (the challenge's landing: crashed, score, sink m/s, off the centreline, from the aim, on the runway)

  // ---- a step of the flight. dt: s -> whether it's flown (else it's paused)
  bool step(double d) { Controls& C = *border::controlsOf(*B); if (!flying() || why != 0) { if (C.idle(d) && flying()) border::pressed(*B, Controls::PAUSE); return false; } dt = d; C.step(d); const int n = (int)C.out[12]; for (int i = 0; i < n; i++) border::pressed(*B, (int)C.out[13 + i]); return true; }
  // what a step came to, right after it (the events from a to b of the World's), in its module. first: the vehicle's and the traffic's, else the camera's and what's heard
  void saw(Whole& R, const Vehicle& A, int a, int b, bool first) {
    const Head& h = A.h; Play& Pl = *R.its<Play>(Whole::PLAY); const bool inside = R.in.inside != 0; const V3 x = V(h, x); time = Pl.out.t;
    for (int i = a; i < b; i++) { happened(R, A, FL.EV[i], inside); feats.event(FL.EV[i], (int)kind, foot != 0); } if (first) feats.step(R, A, Pl, time, (int)kind, foot != 0); counted();
    if (first) {
      Logbook& L = log(); int parts = 0; for (int k = 0; k < A.np; k++) parts += A.P[k].alive != 0; const double v[] = {time, x.x, x.y, x.z, len(V(h, v)), x.y - gridAt(x.x, x.z), (double)(h.onGround != 0), (double)parts, (double)(h.dead != 0), Q.level, dt}; memcpy(L.in, v, sizeof v); L.step();
      dead = h.dead != 0; still = Flight(const_cast<Vehicle&>(A)).slow(); ground = h.onGround != 0; { const double up = x.y - hi(gridAt(x.x, x.z), WLD.water); leaps = foot == 0 && !stays && dead == 0 && ground == 0 && up > 15 && up < 12000 && Pl.in.led == 0; } const double s[STATS] = {h.sTime, h.sSpeed, h.sAlt, h.sG, h.sLandings, h.sBest, h.sDist, h.sLost, h.sMach}; memcpy(stat, s, sizeof s);
      damaged = 0; for (int k = 0; k < A.np && damaged == 0; k++) damaged = A.P[k].alive == 0 || A.P[k].dmg > 0 || A.P[k].scorched != 0; if (dead == 0 && Pl.own && Pl.own->dented != 0) damaged = 1; return;
    }
    if (Race* C = R.its<Race>(Whole::RACE)) race(*C); if (Approach* C = R.its<Approach>(Whole::APPROACH)) approach(*C, h); if (TIMED.told) laps();
    if (Afoot* K = R.its<Afoot>(Whole::AFOOT)) { near_ = K->out.near_; pick = K->out.pick; if ((near_ == 3 || near_ == 4) && (R.with[Whole::RACE] || R.with[Whole::APPROACH])) near_ = 0; /* (not in the middle of a race or a landing) */ mends = K->out.mend != 0; spot = K->out.spot != 0 && !stays; down = K->you && K->you->down >= 0; fixing = K->you ? K->you->fixing : 0; walked = K->you ? K->you->walked : 0; if (foot != 0) feats.walks(walked); sky = foot != 0 ? K->out.how : 0; blind = riding() && K->you && K->you->ride.dark != 0; drives = riding() && K->you && K->you->ride.mine != 0; far_ = foot != 0 && K->out.far != 0; }
    if (foot == 0 && spot != 0 && black == 0 && !hinted && time > 12) { hinted = true; say("canGetOut"); } if (canMend() && !mendHinted) { mendHinted = true; say("canMend"); } // (once a session: the first stop with somewhere to step, the first damage faced)
    if (const Caller* C = R.its<Caller>(Whole::CALLER)) for (int i = 0; M && i < (int)C->nSaid; i++) M->say(call((int)C->said[i]));
    if (Pl.heard.over > 0) end((int)Pl.heard.over, 0, 0, 0);
  }
  void happened(Whole& R, const Vehicle& A, const Ev& e, bool inside) {
    static const int HEARD_[] = {Mixer::PL_SPLASH, Mixer::PL_IMPACT, Mixer::PL_CHIRP, Mixer::PL_CRACK, Mixer::PL_GLASS, Mixer::PL_BIRD, Mixer::PL_EXPLOSION, -1, -1, Mixer::PL_STEP}; const int part = (int)e.part; const V3 x = V(A.h, x); Json j; char s[80]; j.start(s, sizeof s);
    switch ((int)e.kind) {
      case Q_SOUND: { const V3 p = get(e.a + 2); const int n = (int)e.a[0], c = n < 0 || n > 9 ? -1 : n == S_ROTATE ? PL_ROTATE : n == S_MOVE ? PL_MOVE : HEARD_[n]; if (M && c >= 0) M->play(c, e.a[1], p.x == p.x ? &p : nullptr, n == S_STEP ? (int)e.a[5] : 0, 0); break; }
      case Q_ENGINEOFF: if (M) M->stop(engines(R, A)); break;
      case Q_ENGINEON: if (M) M->start(engines(R, A)); break;
      case Q_STRUCK: j.raw(e.a[0] != 0 ? "building at " : "tree at "); tenths(j, e.a[1]); j.raw(" m/s"); noted("hit", s); break;
      case Q_BUMP: j.raw(e.a[1] != 0 ? "train at " : "traffic car at "); tenths(j, e.a[0]); j.raw(" m/s"); noted("hit", s); break;
      case Q_BIRD: if (e.a[0] != 0) sayOf("birdHurt", part); else say("bird"); break;
      case Q_PENS: todo(PENS); break;
      case Q_HEIGHT: { const int k = (int)e.a[0]; say("height", k); if (k < 5) { if (k >= 3) play(Mixer::PL_RING); break; } if (M) M->mission(Mixer::M_CHECKPOINT, 12, 12, 0); shake(R, 0.3); Logbook& L = log(); L.in[0] = len(V(A.h, v)); L.space(); B->tellText(border::Log::Tell::space, L.out); break; }
      case Q_FIXED: play_("place"); say("fixed", e.a[0]); aboutFoot("repair", -1, e.a[0]); break;
      case Q_TRAIN: if (e.a[0] >= 2) { static const char* const DID[] = {"youDrive", "atStop", "redSignal", "stopSoon"}; say(DID[(int)e.a[0] - 2], jround(e.a[1])); if (e.a[0] == 2) noted("foot", "drives a train"); break; } say(e.a[0] != 0 ? "lastStop" : "lineEnds"); noted("foot", "off the train"); break;
      case Q_SKY: { static const char* H[] = {"falling", "landed", "roughLanding", "splashed", "", "chute"}; const int k = (int)e.a[0]; if (H[k][0]) say(H[k]); break; }
      case Q_KNOCKED: noted("foot", e.a[0] != 0 ? "knocked over by a train" : "knocked over by a car"); break;
      case Q_REENTRY: say("reentry"); break;
      case V_LANDING: if (foot == 0) say("landing", roFixed(e.a[0], 10), e.a[0] < 1 ? 0 : e.a[0] < 2 ? 1 : e.a[0] < 3.2 ? 2 : 3); break;
      case V_COLLAPSE: sayOf("collapse", part); play(Mixer::PL_WARN); break;
      case V_IGNITION: say("ignition"); play(Mixer::PL_ROCKET); break;
      case V_BURNOUT: say("burnout"); break;
      case V_FLAMEOUT: say("flameout"); play(Mixer::PL_WARN); break;
      case V_STRAIN: sayOf("strain", part); play(Mixer::PL_WARN); if (M) M->strain(x, inside); break;
      case V_OVERG: sayOf("overg", part); play(Mixer::PL_WARN); break;
      case V_SCORCH: if (part >= 0 && part < A.np && A.P[part].eng >= 0) { sayOf("scorch", part); play(Mixer::PL_WARN); } break;
      case V_DETACH: if (const int why = (int)e.a[0]; why != Y_WRECK) { sayOf("off", part, why == Y_GEAR); play(Mixer::PL_WARN); } break;
      case V_WRECK: say("wreck"); break;
      case V_UPRIGHT: say("upright"); break;
      case V_AFLOAT: say("afloat"); break;
      case V_DROWNED: if (foot == 0) { say("drowned"); play(Mixer::PL_WARN); } break;
      case V_ROCKETSTEER: say("rocketSteer"); break;
      case V_PLANESTEER: say("planeSteer"); break;
    }
  }
  // ---- the voice in the cockpit (heard.h Caller): which of its calls could be made now, a bit each, and those it makes
  static int call(int k) { static const int CLIP[] = {SC_vo_pullup, SC_vo_stall, SC_vo_sinkrate, SC_vo_gear, SC_vo_bank, SC_vo_rotate, SC_vo_posrate, SC_vo_smooth, SC_vo_firm, SC_vo_100, SC_vo_50, SC_vo_40, SC_vo_30, SC_vo_20, SC_vo_10}; return CLIP[k]; }
  int calls() const { int m = 0; if (M && M->on() && B->take<border::Sound>().calls != 0) for (int k = 0; k < 15; k++) m |= (int)M->has(call(k)) << k; return m; }
  // ---- what has come of the buildings (wreck.h) and the storm since the last step, heard and felt from where the camera is now: a blow crumbles, splinters or shatters, a building comes down and settles, thunder follows its flash.
  // One close by shakes the camera, from its next picture on; a big one coming down near slows the time. n: how many of the notes were there as this step began: those since then are the next one's
  void knocks(Whole& R, int n) {
    Play& Pl = *R.its<Play>(Whole::PLAY); const V3 eye = R.its<Eye>(Whole::EYE)->out.at; Wreck* K = R.its<Wreck>(Whole::WRECK);
    for (int i = 0; K && i < n; i++) {
      const Note& e = K->note.p[i]; const V3 p = {e.x, e.y, e.z}; const double near = hi(0, 1 - len(p - eye) / 900);
      if (e.kind == 0) { if (!(Pl.out.t - K->hitT > 0.2)) continue; K->hitT = Pl.out.t; const Skin& s = K->H.p[(int)e.id]->s; if (M) M->hit(p, e.power, s.glass != 0 && e.fuel == 0, e.fuel != 0 ? 1 : s.stuff()); R.shake((0.4 + e.power) * near); continue; }
      if (M) M->collapse(p, e.size, e.kind == 2); if (e.kind == 1) { R.shake(lo(2, 0.5 + e.size / 50) * near); if (e.size > 20 && near > 0.2) Pl.slowed(1.6, 6); }
    }
    if (K && n) { for (int i = n; i < K->note.n; i++) K->note.p[i - n] = K->note.p[i]; K->note.n -= n; } if (bolt == bolt) play(Mixer::PL_THUNDER, bolt, nullptr, false, boltIn); bolt = __builtin_nan("");
    if ((int)R.out.told & Weather::BOLT) { const Weather& W = *R.its<Weather>(Whole::WEATHER); bolt = W.s.boltPower; boltIn = W.s.boltIn; }
  }
  // the buildings' marks, our blows for the others in the session, and theirs
  void relays(Whole& R) {
    Wreck* K = R.its<Wreck>(Whole::WRECK); if (!K) return; Peers* O = B->its<Peers>(border::Online::NO); areset(); if (O) { for (int i = 0; i < O->nBlow; i++) { K->remote(O->blow[i].p, O->blow[i].E, O->blow[i].d); areset(); } O->nBlow = 0; } K->marks();
    if (B->take<border::Online>().on != 0) for (int i = 0; i < K->sent.n; i++) { const Sent& s = K->sent.p[i]; B->tell(border::Online::Tell::bldg, tidy(s.p.x, 10), tidy(s.p.y, 10), tidy(s.p.z, 10), jround(s.E), tidy(s.dir.x, 100), tidy(s.dir.y, 100), tidy(s.dir.z, 100), jround(s.speed)); } K->sent.n = 0;
  }
  static double tidy(double v, double q) { return jround(v * q) / q; }
  static void shake(Whole& R, double a) { if (Eye* E = R.its<Eye>(Whole::EYE)) E->out.shake = lo(2, E->out.shake + a); }
  // which engines it has left, a bit a voice
  static int engines(Whole& R, const Vehicle& A) { const Play& Pl = *R.its<Play>(Whole::PLAY); int m = 0; for (int i = 0; i < A.np; i++) if (A.P[i].alive != 0 && Pl.fact.p[i].sound >= 0) m |= 1 << (int)Pl.fact.p[i].sound; return m; }
  // ---- the ring race and the landing challenge (missions.h), as they went this frame
  void race(const Race& C) {
    if (C.count >= 0) { if (M) M->mission(C.count > 0 ? Mixer::M_COUNT : Mixer::M_GO, (int)C.count, 12, 0); say("count", C.count); }
    if (C.through != 0) { if (M) M->mission(Mixer::M_CHECKPOINT, (int)C.idx, Race::RINGS, 0); say("ring", C.idx, Race::RINGS); }
    if (C.over == 0) return; if (M) M->mission(Mixer::M_WIN, 1, 12, 0); Logbook& L = log(); L.in[0] = 0; L.in[1] = C.time; L.mission(); B->tellText(border::Log::Tell::missionDone, L.out);
    feats.done(Feats::rings); if (best > 0 && C.time < best) feats.done(Feats::best);
    const bool pb = !(best > 0) || C.time < best; if (pb) { best = C.time; B->tell(Tell::best, C.time); if (M) M->mission(Mixer::M_RECORD, 1, 12, 2.6); } later(p_clock(), 1500, T_RACE, C.time, pb);
  }
  // the race circuit's laps (laps.h): its lights, a lap done, one that doesn't count
  void laps() {
    Laps& L = TIMED; const int m = L.told; if (m & Laps::RED && M) M->mission(Mixer::M_COUNT, 0, 12, 0); if (m & Laps::GO) { if (M) M->mission(Mixer::M_GO, 0, 12, 0); say("count", 0); } if (m & Laps::EARLY) say("lapEarly"); if (m & Laps::BACKWARDS) say("lapBackwards"); if (m & Laps::DROPPED) say("lapDropped");
    if (!(m & Laps::DONE)) return; double& b = L.best[L.which]; const bool first = !(b > 0), pb = first || L.last < b; if (M) M->mission(pb ? Mixer::M_WIN : Mixer::M_CHECKPOINT, 12, 12, 0); say(pb ? first ? "lapFirst" : "lapBest" : "lapDone", L.last, first ? L.which : L.last - b); if (pb) b = L.last; B->tell(Tell::lap, L.which, L.last);
  }
  void approach(const Approach& C, const Head&) {
    if (C.over == 0) return; const bool bad = C.crashed != 0; if (!bad) feats.done(Feats::stars, jround(C.score / 200)); Logbook& L = log(); L.in[0] = 1; L.in[1] = bad; L.in[2] = C.score; L.in[3] = bad ? __builtin_nan("") : C.vs; L.in[4] = !bad && C.on != 0; L.mission(); B->tellText(border::Log::Tell::missionDone, L.out);
    if (M) M->mission(bad || C.score < 300 ? Mixer::M_FAIL : C.score > 500 ? Mixer::M_WIN : Mixer::M_OK, 1, 12, 0); const double v[6] = {(double)bad, C.score, C.vs, C.x, C.z - C.aim, (double)(C.on != 0)}; memcpy(land, v, sizeof v); later(p_clock(), 800, T_LANDED);
  }

  // ---- the loading screen of a flight that's there but not all in. what: what is still waited for (0 nothing; 1 the planes parked early, 2 the streets, 3 the ground under it, .. WAITS); first: how much of the layout's first view is in;
  // under: the ground under the start is in; early: planes still being parked, whatever else is waited for; paint: the core still gets its paint ready -> 0 wait, 1 all in, 2 given up on the rest (which still waits for the paint, up to a minute)
  int settle(double now, int what, double first, bool under, bool early, bool paint) {
    waits = what; const double late = now - warmT; if (what && !(late > (!under ? 15000 : early ? 12000 : first < 1 ? 4000 : 3000) && (!paint || late > 60000))) return 0;
    warm = 0; B->tell(Tell::ready); return what ? 2 : 1;
  }

  // ---- what the page is shown
  void shows() {
    auto& S = B->show<border::Run>(); S.state = state; S.why = why; S.foot = foot; S.exit = !flying() || black != 0 ? 0 : riding() ? (near_ == 5 ? 1 : 0) : foot != 0 ? (near_ != 0 ? 2 : far_ != 0 ? 4 : 0) : spot != 0 ? 1 : leaps != 0 ? 3 : 0; S.sky = riding() ? 4 + (drives != 0) : foot != 0 ? sky : 0; S.mend = canMend(); S.warm = warm; S.wait = waits; S.black = black != 0 || blind != 0; S.over = over; S.hud = hud; S.tier = tier; S.autoTier = autoTier; S.fps = jround(Q.fps); S.res = jround(ratio * 100); S.lite = Q.level; S.debug = debug;
  }
};
}
namespace border {
static ::game::Sortie* runOf(Border& B) { return B.its<::game::Sortie>(Run::NO); }
static void pressed(Border& B, int act) { if (auto* S = runOf(B)) S->act(act); B.tell(Input::Tell::act, act); }
static void hear(Border& B, Run::Hear what, const Rec& r) {
  using H = Run::Hear; auto* S = runOf(B); if (!S) return; const int n = (int)clampd(r[0], -1e6, 1e6);
  switch (what) {
    case H::start: S->start(r[0], r.text()); break;
    case H::act: S->act(n); break;
    case H::pause: S->pause(n != 0); break;
    case H::restart: S->restart(); break;
    case H::end: S->leave(false); break;
    case H::reported: S->reporting = 0; S->why = (int)S->why & ~::game::Sortie::REPORT; break;
    case H::away: if (S->flying() && S->why == 0) S->pause(true); break;
    case H::painted: S->todo(::game::Sortie::PAINTED, n); break;
    case H::tunnel: S->tunnel(n != 0); break;
    case H::note: S->noted(n ? "center" : "toast", r.text()); break;
    case H::first: S->autoTier = clampd(n, 0, 3); S->tiers(); break;
    case H::laps: ::game::TIMED.tell(r.text()); break;
    default: break;
  }
}
}
namespace game {
// ---- for what of the game is still JavaScript (src/runK.js)
EX(rnNew) Sortie* rnNew(border::Border* B, Mixer* M, Pace* P) { Sortie* S = (Sortie*)halloc(sizeof(Sortie)); S->begin(B, M, P); B->with[border::Run::NO] = S; return S; }
EX(rnNames) const char* rnNames() {
#define N_(n) #n " "
  return RN_NUMS(N_);
#undef N_
}
EX(rnGovern) double* rnGovern(Sortie* S) { return &S->Q.scale; }
// (the governor alone, for runk.js and autoquality.js: a frame of ms at `now`; fresh: begun again)
EX(rnGovernNew) Govern* rnGovernNew() { Govern* Q = (Govern*)halloc(sizeof(Govern)); Q->begin(); return Q; }
EX(rnGovernStep) int rnGovernStep(Govern* Q, double ms, double now, int manual, int tier, int steady, int fresh) { if (fresh) { Q->begin(); return 0; } Q->frame(ms); return Q->step(ms, now, manual != 0, tier, steady != 0); }
EX(rnGovernChip) void rnGovernChip(double* scale, double ms) { ((Govern*)scale)->chip(ms); } // (as rnGovern or rnGovernNew has it: scale is its first)
EX(rnGovernTurn) int rnGovernTurn(Govern* Q) { return Q->turn(); }
EX(rnGovernDown) int rnGovernDown(Govern* Q, int steady) { return Q->struggling(steady != 0); }
EX(rnGovernNext) int rnGovernNext(int tier, double active, double bad, double full, double gpu, int steady) { return Govern::next(tier, active, bad, full, gpu, steady != 0); }
EX(rnText) char* rnText(Sortie* S, int which) { return which == 0 ? S->cfg : which == 1 ? S->names : which == 2 ? S->title : S->outcome; }
// the next thing to do: what << 8 | (a, 0..255), 0: nothing
static bool stepDoes(Sortie& S, const Sortie::Job& j); // (step.h: what of it needs no page)
EX(rnDo) int rnDo(Sortie* S) { while (S->nJob) { const Sortie::Job j = S->job[S->atJob++ & 63]; S->nJob--; if (!stepDoes(*S, j)) return j.what << 8 | ((int)j.a & 255); } S->shows(); return 0; }
EX(rnTick) int rnTick(Sortie* S, double now, double t) { return S->tick(now, t); }
EX(rnHangar) int rnHangar(Sortie* S, int want, int other) { return S->hangar(want != 0, other != 0); }
EX(rnStep) int rnStep(Sortie* S, double dt) { return S->step(dt); }
EX(rnMade) void rnMade(Sortie* S, double now, double kind, double real, int credit, int park) { S->made(now, kind, real); if (credit) S->later(now, 4000, Sortie::T_CREDIT); if (park) S->later(now, 3800, Sortie::T_PARK); }
EX(rnShare) double rnShare(const Sortie* S) { const double d = S->set().dpr; return d > 0 ? lo(1, S->ratio / d) : 1; } // (how many of the picture's pixels one of the screen's is)
EX(rnSees) int rnSees(const Sortie* S) { const auto& T = S->set(); return !(T.dpr > 0) ? 3 | (S->tier > 0) << 2 : (T.edges != 0) | (T.far != 0) << 1 | (T.cliff == 0 ? S->tier > 0 : T.cliff == 3) << 2; } // (Settings: 1 smooth edges, 2 the far city and forests, both till the page has said; 4 the cliffs full, src/cliffData.js)
EX(rnFlight) int rnFlight(Sortie* S) { return S->B->flight; }
EX(rnBetter) void rnBetter(Sortie* S) { S->better(); }
// how far the place has come (0..1), and the paint being got ready: left, of all; the debug line's numbers
// what: the wait it is (border/run.h), 0: as settle says
EX(rnPaint) void rnPaint(Sortie* S, double load, double left, double all, int what) { auto& O_ = S->B->show<border::Run>(); O_.load = load; O_.left = left; O_.all = all; if (what) O_.wait = what; }
EX(rnDebug) float* rnDebug(Sortie* S) { return S->B->show<border::Run>().dbg; }
EX(rnFailed) void rnFailed(Sortie* S, const char* why) { S->failed(why); }
EX(rnActed) void rnActed(Sortie* S, int a, int r) { S->acted(a, r); }
EX(rnSpot) void rnSpot(Sortie* S, double now, int any) { S->spotted(now, any != 0); }
EX(rnFoot) void rnFoot(Sortie* S, int out) { S->stepped(out != 0); }
EX(rnSettle) int rnSettle(Sortie* S, double now, int what, double first, int under, int early, int paint) { return S->settle(now, what, first, under != 0, early != 0, paint != 0); }
// what a tool's or a test's hand does (window.__sky), as the page's command would
EX(rnBid) void rnBid(Sortie* S, int what, double a, const char* text) { if (what == 0) S->start(a, text); else if (what == 1) S->restart(); else if (what == 2) S->leave(false); else if (what == 3) S->act((int)a); else if (what == 4) S->tunnel(a != 0); else if (what == 5) S->quality(); else if (what == 6) S->leave(true); }
// something told as border/run.h has it: which of them, up to three numbers, a text
EX(rnTell) void rnTell(Sortie* S, int what, double a, double b, double c, const char* text) { const double v[] = {a, b, c}; S->B->send((i32)border::Run::NO << 8 | what, 0, S->B->flight, v, 3, text, text ? border::Border::len(text) : 0, false); }
// the flight's frame (round.h), and what it came to; its two halves for when something else flies it
static int notes(const Whole* R) { const Wreck* K = R->its<Wreck>(Whole::WRECK); return K ? K->note.n : 0; }
EX(rnFrame) int rnFrame(Whole* R, double* d, const i32* n, double id, Sortie* S) {
  R->in.over = S->over; R->in.can = S->calls(); const int was = notes(R), k = R->frame(d, n, id), at = (int)R->out.looked; const Vehicle A = vehicleAt(d, n); S->saw(*R, A, 0, at, true); S->saw(*R, A, at, k, false); S->knocks(*R, was); S->relays(*R); return k;
}
EX(rnFly) int rnFly(Whole* R, double* d, const i32* n, double id, Sortie* S) { const int was = notes(R), k = R->fly(d, n, id); S->saw(*R, vehicleAt(d, n), 0, k, true); S->knocks(*R, was); S->relays(*R); return k; }
EX(rnSee) int rnSee(Whole* R, double* d, const i32* n, double id, Sortie* S) { R->in.over = S->over; R->in.can = S->calls(); const int k = R->see(d, n, id); S->saw(*R, vehicleAt(d, n), 0, k, false); return k; }
}
