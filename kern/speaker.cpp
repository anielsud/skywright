// All that sounds, made into samples: the voices, the loops, the one-shots, the echo of the place and the limiter over it all. A module of its own with nothing of the game in it: on the website it runs in the
// page's audio thread (src/speakerWorklet.js), in the app in a thread the sound card calls (tools/native/app/speakerHost.cpp). It is told what to play in messages, each a row of floats, the first its kind (Post):
// the mixer's rules' numbers once a frame (sound.h, soundRow.h) and its one-shots, and the page's own (the menus, the hangar's tools, the volumes).
// Cheap by three rules:
//   what can't be heard isn't made. Every loop knows how loud it is where you are; next to what is loud (your own engine, the wind over it, a crash) what is far quieter is faded out, and then costs nothing (masks)
//   one echo for all: eight delay lines that feed each other, not a convolution
//   numbers change by the block (64 samples, 1.3 ms) and glide between, so a late frame of the game is never heard as a step
// optimise: -O3
#include "mem.h"
#include "fmath.h"
#include "engines.h"
#include "soundRow.h"
namespace {
using namespace game;
typedef float f; static constexpr int N = 64, DL = 1 << 17, ECHO = 1 << 17, WAVE = 2048, MAXCLIP = 280, NSHOT = 64; struct V3 { double x, y, z; };
const f PI2 = 6.28318530718f;
static inline f mn(f a, f b) { return a < b ? a : b; } static inline f mx(f a, f b) { return a > b ? a : b; } static inline f cl(f x, f a, f b) { return x < a ? a : x > b ? b : x; }
static inline bool is(f x) { return x == x; } static inline f root(f x) { return __builtin_sqrtf(x); } static inline f mag(f x) { return __builtin_fabsf(x); }

enum Post { FRAME, SHOT, BURST, TONE, SWEEP, PLACE, BUILDING, DUCK, SAY, UI, START, STOP, BOOM, FAR, /* (border/sound.h SOUND_TELLS, in its order, each without its flight) */
  MIX = 20, QUIET, FLIGHT, OVER, BED, SPACE, HOLD };
enum { D_FX, D_ENG, D_HERE, D_FIRE, D_ROLL, D_PLAIN, D_AMB, D_WORLD, D_AIRS = 10 };  // where a one-shot goes (sound.h FX ..; D_PLAIN: in your ears; AIRS + kind: into that engine's chain)
enum { B_ENG, B_AIR, B_WORLD, B_ROLL, B_FX, B_AMB, BUSES };
enum { LOW, HIGHPASS, BAND }; enum { SINE, TRIANGLE, SQUARE, SAW, TABLE };
enum { WHITE = SC_CLIPS, BROWN, CRACKLE, NWAVE, OWN };                              // (after the game's clips: the noises, a sonic boom's wave, then the page's own clips)

struct Clip { i16* p; i32 n; f scale, loud; };                                       // (p: a sample before the first and three after the last, for the curve between; loud: rms as a tablet's speaker gives it)
struct Glide { f v, to, a; void set(f x, f k) { if (is(x)) { to = x; a = k; } } void at(f x) { v = to = x; } f step() { return v += (to - v) * a; } };
struct Loop { i32 clip; double pos; };
struct Filt { f a, b, g, k, a1, a2, a3; };
struct Wave { f t[2][WAVE + 1]; };

struct Speaker {
  f SR, block; Clip clip[MAXCLIP]; SoundRow in; u32 dice; f sine[WAVE + 1]; Wave wave[4]; f whopLow;
  f bus[BUSES][2][N], mono[N], tmp[N], buf[2][N]; f ready[2][N]; i32 left;
  Glide gMaster, gEng, gWorld, gFx, cab; Filt cabF[2][1], sub[2]; f shelf[4][2]; f held[2][N], limit, peakPrev; bool holds, stopped, flying;
  V3 ear; f fwd[3], up[3], right[3];
  f loud, open;                                                                      // how loud what hides the rest is; how far the ears have opened (1..1.4)

  f cof(f tc) const { const f x = block / mx(tc, 1e-4f); return mn(1, x / (1 + x * 0.5f)); }
  f roll() { dice ^= dice << 13; dice ^= dice >> 17; dice ^= dice << 5; return dice * (1 / 4294967296.0f); }

  // ---- filters: one shape for low, high and band (Simper's), its band 1 at its peak, as Web Audio's
  void tune(Filt& q, f hz, f Q, bool dB = false) const {
    const f x = 3.14159265f * cl(hz, 10, 0.41f * SR) / SR, y = x * x, g = x * (105 - 10 * y) / (105 - 45 * y + y * y);
    if (dB) Q = (f)fpow(10, Q / 20); q.g = g; q.k = 1 / mx(Q, 0.05f); q.a1 = 1 / (1 + g * (g + q.k)); q.a2 = g * q.a1; q.a3 = g * q.a2;
  }
  static void run(Filt& q, int type, f* x) {
    f a = q.a, b = q.b; const f a1 = q.a1, a2 = q.a2, a3 = q.a3, k = q.k;
    for (int i = 0; i < N; i++) { const f v0 = x[i] + 1e-18f, v3 = v0 - b, v1 = a1 * a + a2 * v3, v2 = b + a2 * a + a3 * v3; a = 2 * v1 - a; b = 2 * v2 - b; x[i] = type == LOW ? v2 : type == BAND ? k * v1 : v0 - k * v1 - v2; }
    q.a = a; q.b = b;
  }
  // a low shelf: the bass a tablet can't play but that would push the limiter
  void shelve(f& s, f hz, f dB, f* x) const { const f k = mn(1, PI2 * hz / SR), g = (f)fpow(10, dB / 20) - 1; f v = s; for (int i = 0; i < N; i++) { v += (x[i] - v) * k; x[i] += v * g + 1e-18f; } s = v; }

  // ---- sources, each added to `o`, its level gliding from g0 to g1
  bool has(int c) const { return c >= 0 && c < MAXCLIP && clip[c].n > 0; }
  static f between(const i16* p, f u) { const f a = p[-1], b = p[0], c = p[1], d = p[2], c1 = 0.5f * (c - a), c2 = a - 2.5f * b + 2 * c - 0.5f * d, c3 = 0.5f * (d - a) + 1.5f * (b - c); return ((c3 * u + c2) * u + c1) * u + b; }
  void skip(Loop& l, f rate) const { if (!has(l.clip)) return; l.pos += N * rate; const int n = clip[l.clip].n; while (l.pos >= n) l.pos -= n; }
  void loop(Loop& l, f rate, f g0, f g1, f* o) const {
    if (!has(l.clip)) return; const Clip& c = clip[l.clip]; const f s = c.scale / 32768, dg = (g1 - g0) * s / N; f g = g0 * s; double pos = l.pos; const i16* p = c.p + 1; const int n = c.n;
    for (int i = 0; i < N; i++) { const int k = (int)pos; o[i] += between(p + k, (f)(pos - k)) * g; g += dg; pos += rate; if (pos >= n) pos -= n; } l.pos = pos;
  }
  void noise(int which, Loop& l, f* o, f g = 1) const { l.clip = which; loop(l, 1, g, g, o); }
  // an oscillator from a table (ph: turns)
  void table(const f* t, double& ph, f hz, f g0, f g1, f* o) const { const f d = hz / SR, dg = (g1 - g0) / N; f g = g0; double p = ph; for (int i = 0; i < N; i++) { const f x = (f)p * WAVE; const int k = (int)x; o[i] += (t[k] + (t[k + 1] - t[k]) * (x - k)) * g; g += dg; p += d; if (p >= 1) p -= (int)p; } ph = p; }
  static f blep(f t, f d) { if (t < d) { t /= d; return t + t - t * t - 1; } if (t > 1 - d) { t = (t - 1) / d; return t * t + t + t + 1; } return 0; }
  void osc(int type, double& ph, f hz0, f hz1, f g0, f g1, f* o) const {
    if (type == SINE) { table(sine, ph, (hz0 + hz1) / 2, g0, g1, o); return; } f d = hz0 / SR, dd = (hz1 - hz0) / SR / N, g = g0, dg = (g1 - g0) / N; f p = (f)ph;
    for (int i = 0; i < N; i++) { f v; if (type == SAW) v = 2 * p - 1 - blep(p, d); else if (type == SQUARE) { f q = p + 0.5f; if (q >= 1) q -= 1; v = (p < 0.5f ? 1 : -1) + blep(p, d) - blep(q, d); } else v = 1 - 4 * mag(p - 0.5f); o[i] += v * g; g += dg; p += d; d += dd; if (p >= 1) p -= (int)p; } ph = p;
  }

  // ---- where a thing is: how loud in each ear, by its distance and its side; and how much later in the one than the other
  struct Heard { f l, r, late, near; };
  Heard from(f x, f y, f z, f ref, f rolloff) const {
    const f dx = x - (f)ear.x, dy = y - (f)ear.y, dz = z - (f)ear.z, d = root(dx * dx + dy * dy + dz * dz), g = ref / (ref + rolloff * (mx(d, ref) - ref));
    if (d < 0.01f) return {g * 0.7071f, g * 0.7071f, 0, g}; const f s = (dx * right[0] + dy * right[1] + dz * right[2]) / d, b = s * mn(1, d / 2), c = (b * 0.5f + 1) * 0.785398f;
    return {g * (f)fcos(c), g * (f)fsin(c), b * 0.0003f * SR, g};
  }
  // next to what is loud now: 1 heard, 0 hidden (from 14 dB under it on it fades, 26 under it's gone). e: its rms here
  f masks(f e) const { return loud < 1e-5f ? 1 : cl((e / loud - 0.05f) * (1 / 0.15f), 0, 1); }

  // ---- a sound that is somewhere and may be far: its samples, the air's low-pass, the time they take to arrive (a delay line, which also bends the pitch as it nears and leaves), its two ears
  struct Chain { Filt air; Glide hz, late, l, r, ear, seen; f* line; i32 at; bool on; };
  void place(Chain& c, const f* p, f delay, f hz, f ref, f rolloff, f most) {
    const Heard h = from(p[0], p[1], p[2], ref, rolloff); const f a = cof(0.02f), to = cl(delay, 0, most) * SR; if (!c.on) { c.on = true; c.hz.at(hz); c.late.at(to); c.l.at(h.l); c.r.at(h.r); c.ear.at(h.late); c.seen.at(h.near); } // (new: at once)
    c.hz.set(hz, cof(0.1f)); c.l.set(h.l, a); c.r.set(h.r, a); c.ear.set(h.late, a); c.seen.set(h.near, a);
    if (mag(to - c.late.v) > 0.12f * SR) c.late.at(to); else c.late.set(to, cof(0.06f)); // (a camera's cut: there at once, or the pitch would swoop)
  }
  // x: a block of it; into bus b
  void send(Chain& c, f* x, int b) {
    if (!c.line) { c.line = (f*)halloc(DL * 4); memset(c.line, 0, DL * 4); } c.hz.step(); if (c.hz.v < 18500) { tune(c.air, c.hz.v, 0.5f, true); run(c.air, LOW, x); } memcpy(c.line + c.at, x, sizeof(f) * N);
    const f t0 = c.late.v, t1 = c.late.step(), e0 = c.ear.v, e1 = c.ear.step(), L0 = c.l.v, L1 = c.l.step(), R0 = c.r.v, R1 = c.r.step(); f *L = bus[b][0], *R = bus[b][1]; const f k = 1.0f / N; // (the further ear hears it up to 0.3 ms later)
    const auto ear1 = [&](f* o, f d0, f d1, f g0, f g1) { f d = d0, g = g0; const f dd = (d1 - d0) * k, dg = (g1 - g0) * k; for (int i = 0; i < N; i++) { const int n = (int)d; const f u = d - n; const int a = (c.at + i - n) & (DL - 1), z = (a - 1) & (DL - 1); o[i] += (c.line[a] + (c.line[z] - c.line[a]) * u) * g; d += dd; g += dg; } };
    ear1(L, t0 + mx(0, e0), t1 + mx(0, e1), L0, L1); ear1(R, t0 + mx(0, -e0), t1 + mx(0, -e1), R0, R1); c.at = (c.at + N) & (DL - 1);
  }

  // ---- the engines (sound.h's rows; what each is made of: its recordings, or, for what drives and sails and an electric motor, made up)
  struct Engine { Glide out, gate, dull, g[ENG_LAYERS], rate[ENG_LAYERS], x[22]; Loop l[ENG_LAYERS], n[4]; Filt q[7]; double ph[5]; f wob, wobTo, slow, slowTo, amp, ampTo; Chain c; bool here, ran; i32 sched; double t, from, to; f was; f into[N]; bool fed; };
  Engine eng[SoundRow::KINDS]; double now;
  void drawn(int k, const f* R) {
    Engine& e = eng[k]; const EngRec& S = ENG_REC[k]; e.here = R[0] != 0; if (!e.here) { e.out.set(0, cof(0.15f)); return; }
    if (is(R[3])) { e.sched = 0; e.gate.set(R[3], cof(mx(0.005f, R[4]))); } place(e.c, R + 5, R[9], R[10], R[8], 1.1f, 2.7f); if (is(R[29])) e.dull.set(R[29], cof(0.08f)); // (in step: all its pieces start at their start, and stay with each other from there on)
    if (!e.ran) { e.ran = true; e.dull.at(is(R[29]) ? R[29] : 20000); for (int i = 0; i < ENG_LAYERS; i++) { const EngLayer& L = i < ENG_OUT ? S.out[i] : i < ENG_OUT + ENG_IN ? S.in[i - ENG_OUT] : S.ab; e.l[i] = {S.level ? L.clip : -1, 0}; if (!S.step && has(e.l[i].clip)) e.l[i].pos = roll() * clip[e.l[i].clip].n; if (is(R[19 + i])) e.rate[i].at(R[19 + i]); } }
    if (S.step) { bool all = true; for (const Loop& l : e.l) if (l.clip >= 0 && !has(l.clip)) all = false; if (!all) for (Loop& l : e.l) l.pos = 0; } // (still being opened: none runs ahead)
    const f ease = k >= EV_MOTOR && is(R[31]) ? R[31] : 0.05f; for (int i = 0; i < ENG_LAYERS; i++) { e.g[i].set(R[11 + i], cof(i == ENG_LAYERS - 1 ? 0.12f : k >= EV_MOTOR ? 0.03f : 0.08f)); e.rate[i].set(R[19 + i], cof(ease)); } e.out.set(R[27], cof(mx(0.01f, R[28]))); for (int i = 0; i < 22; i++) e.x[i].set(R[30 + i], cof(k >= EV_MOTOR ? (i == 0 ? ease : 0.06f) : 0.1f));
  }
  static f clip3(f x) { x = cl(x * 2.5f, -3, 3); return x * (27 + x * x) / (27 + 9 * x * x); } // (tanh, near enough)
  void wobble(Engine& e, f cents, f hz) { if (e.wob * (e.wobTo > 0 ? 1 : -1) >= mag(e.wobTo) || roll() < block * hz) e.wobTo = (roll() * 2 - 1); e.wob += (e.wobTo - e.wob) * mn(1, block * hz * 3); bend = 1 + e.wob * cents * 0.000578f; } f bend;
  // a recorded engine's own unevenness, the same for all its pieces (they stay in step): its revs hunt slowly and shiver quickly, some strokes stronger than others; more of it at idle
  void uneven(Engine& e, f rough, f& a0, f& a1) {
    const f idle = cl(2.4f - e.rate[0].v * 1.2f, 0.25f, 1.6f) * rough; auto walk = [&](f& v, f& to, f hz) { if (mag(to - v) < 0.05f || roll() < block * hz) to = roll() * 2 - 1; v += (to - v) * mn(1, block * hz * 3); };
    a0 = 1 + 0.09f * idle * e.amp; walk(e.wob, e.wobTo, 11); walk(e.slow, e.slowTo, 1.3f); walk(e.amp, e.ampTo, 14); a1 = 1 + 0.09f * idle * e.amp; bend = 1 + (e.wob * 7 + e.slow * 12) * idle * 0.000578f;
  }
  void motor(Engine& e, int k, f* o) { // (Motor::Mix in its order: fire, ease, log, pre, lp, form, rf, rg, ram, bf, bg, wh, whg, wg, wl, wlg, jg)
    static const struct { int wave; f Q, cents, hz; } KIND[6] = {{0, 3, 30, 9}, {1, 2, 14, 6}, {2, 1.6f, 14, 6}, {1, 2, 14, 6}, {2, 1.5f, 14, 6}, {1, 2.2f, 14, 6}}; const auto& M = KIND[k - EV_MOTOR]; f v0[17], v[17]; for (int i = 0; i < 17; i++) { v0[i] = e.x[i].v; v[i] = e.x[i].step(); }
    if (v0[3] + v[3] > 1e-3f) { wobble(e, M.cents, M.hz); f a[N] = {}, b[N], r[N] = {}, m[N] = {}; const f hz = mx(1, v[0]) * bend; table(wave[M.wave].t[hz > 320], e.ph[0], hz, v0[3], v[3], a); osc(TRIANGLE, e.ph[1], v[0] / 2, v[0] / 2, v0[2] * v0[3], v[2] * v[3], a); for (f& s : a) s = clip3(s);
    memcpy(b, a, sizeof b); tune(e.q[0], v[4], 0.9f, true); run(e.q[0], LOW, a); tune(e.q[1], v[5], M.Q); run(e.q[1], BAND, b); for (int i = 0; i < N; i++) o[i] += a[i] * 0.7f + b[i] * 0.9f;
    noise(WHITE, e.n[0], r); tune(e.q[2], v[6], 0.9f); run(e.q[2], BAND, r); table(sine, e.ph[2], v[0], v0[8], v[8], m); for (int i = 0; i < N; i++) o[i] += r[i] * (v[7] + m[i]);
    f h[N] = {}; noise(BROWN, e.n[1], h); tune(e.q[3], v[9], 0.8f); run(e.q[3], BAND, h); for (int i = 0; i < N; i++) o[i] += h[i] * v[10]; }
    if (v[12] > 1e-4f) table(sine, e.ph[3], v[11], v0[12], v[12], o);
    if (v[13] > 1e-4f) { f w[N] = {}, u[N] = {}; noise(BROWN, e.n[2], w); tune(e.q[4], 300, 1.5f, true); run(e.q[4], LOW, w); table(sine, e.ph[4], v[14], v0[15], v[15], u); for (int i = 0; i < N; i++) o[i] += w[i] * (v[13] + u[i]); }
    if (v[16] > 1e-4f) { f w[N] = {}; noise(WHITE, e.n[3], w); tune(e.q[5], 1500, 0.7f, true); run(e.q[5], HIGHPASS, w); for (int i = 0; i < N; i++) o[i] += w[i] * v[16]; }
  }
  void rotor(Engine& e, f* o) { // (on top of its recordings: the blades' slap, the turbine's whine, the tail rotor's buzz)
    f v[8], v0[8]; for (int i = 0; i < 8; i++) { v0[i] = e.x[i].v; v[i] = e.x[i].step(); } if (v[1] < 1e-4f && v[5] < 1e-5f) return; f am[N] = {}, a[N] = {}, b[N] = {}, w[N] = {}; table(wave[3].t[0], e.ph[0], v[0], 1, 1, am);
    noise(WHITE, e.n[0], a); tune(e.q[0], v[2], 0.9f); run(e.q[0], BAND, a); noise(BROWN, e.n[1], b, 1.6f); tune(e.q[1], 170, 0.8f, true); run(e.q[1], LOW, b); const f dg = (v[1] - v0[1]) / N; f g = v0[1]; for (int i = 0; i < N; i++) { o[i] += (a[i] + b[i]) * (am[i] + whopLow) * g; g += dg; }
    table(sine, e.ph[1], v[3], v0[5], v[5], o); table(sine, e.ph[2], v[4], v0[5] * 0.4f, v[5] * 0.4f, o); if (v[7] > 1e-5f) { osc(SAW, e.ph[3], v[6], v[6], v0[7], v[7], w); tune(e.q[2], 520, 1.4f); run(e.q[2], BAND, w); for (int i = 0; i < N; i++) o[i] += w[i]; }
  }
  void electric(Engine& e, f* o) {
    f v[5]; for (int i = 0; i < 5; i++) v[i] = e.x[i].step(); if (!(v[0] > 0)) return; f a[N] = {}, b[N] = {}, m[N] = {}; table(sine, e.ph[0], v[0], 0.18f, 0.18f, o); osc(TRIANGLE, e.ph[1], v[1], v[1], 0.1f, 0.1f, o); osc(SQUARE, e.ph[2], 7800, 7800, 0.012f, 0.012f, o);
    wobble(e, 8, 6); osc(SAW, e.ph[3], v[2] * bend, v[2] * bend, 0.05f, 0.05f, a); tune(e.q[0], 600, 4, true); run(e.q[0], LOW, a); noise(WHITE, e.n[0], b); tune(e.q[1], v[4], 0.6f); run(e.q[1], BAND, b); table(sine, e.ph[4], v[3], 0.3f, 0.3f, m); for (int i = 0; i < N; i++) o[i] += a[i] + b[i] * (0.1f + m[i]);
  }
  void engines() {
    for (int k = 0; k < SoundRow::KINDS; k++) {
      Engine& e = eng[k]; if (!e.ran && !e.fed) continue; const f o0 = e.out.v, o1 = e.out.step(); if (!e.here && o1 < 1e-4f && !e.fed) { e.ran = false; e.c.on = false; continue; }
      f g0 = e.gate.v, g1; if (e.sched) { const double t = now - e.t; const f u = (f)clampd((t - e.from) / hi(0.01, e.to - e.from), 0, 1); g1 = e.sched == 1 ? u : e.was * (1 - u); e.gate.at(g1); } else g1 = e.gate.step();
      f a[N] = {}; if ((o0 + o1) * (g0 + g1) > 1e-7f) {
        const bool step = ENG_REC[k].step; f amp0 = 1, amp1 = 1; if (step) uneven(e, ENG_REC[k].rough, amp0, amp1); const f live = step ? bend : 1; // (never quite steady, as no engine is)
        for (int i = 0; i < ENG_LAYERS; i++) { const f q0 = e.g[i].v, q1 = e.g[i].step(), r = e.rate[i].step() * live; if (e.l[i].clip < 0) continue; if (q0 + q1 < 1e-4f) skip(e.l[i], r); else loop(e.l[i], r, q0 * amp0, q1 * amp1, a); }
        const f hz = e.dull.step(); if (hz < 18500) { tune(e.q[6], hz, 0.6f, true); run(e.q[6], LOW, a); }
        if (k >= EV_MOTOR) motor(e, k, a); else if (k == EV_ROTOR) rotor(e, a); else if (k == EV_ELECTRIC) electric(e, a);
        const f p0 = o0 * g0, dp = (o1 * g1 - p0) / N; for (int i = 0; i < N; i++) a[i] *= p0 + dp * i; }
      if (e.fed) { for (int i = 0; i < N; i++) { a[i] += e.into[i]; e.into[i] = 0; } e.fed = false; } send(e.c, a, B_ENG);
    }
  }

  // ---- loops with no place, or one so wide that it is all round: two readings of it, apart, one an ear
  struct Bed { Glide g, rate, l, r, hz; Loop a, b; Filt q[2]; f seen; bool on; i32 quiet; };
  static constexpr f APART = 0.37f; Bed bed[SoundRow::BEDS], wbed[SoundRow::WBEDS], own[2]; i32 wgen[SoundRow::WBEDS];
  void begin(Bed& b, int c) { b = {}; b.on = true; const double p = roll() * clip[c].n; b.a = {c, p}; double q = p + clip[c].n * APART; if (q >= clip[c].n) q -= clip[c].n; b.b = {c, q}; b.rate.at(1); b.seen = 1; b.l.at(1); b.r.at(1); b.hz.at(20000); }
  void setBed(Bed& b, int c, f g, f tc, f rate) { if (!is(g) || (!b.on && !(g > 1e-4f)) || !has(c)) return; if (!b.on || b.a.clip != c) begin(b, c); b.g.set(g, cof(tc)); if (rate > 0) b.rate.set(rate, cof(0.1f)); }
  void bedOut(Bed& b, int to, bool wide, bool hides, f slider) {
    if (!b.on) return; const f g0 = b.g.v, g1 = b.g.step(), r = b.rate.step(), l0 = b.l.v, l1 = b.l.step(), r0 = b.r.v, r1 = b.r.step(); b.hz.step(); if (g0 + g1 < 2e-4f) { if (b.g.to < 1e-4f && ++b.quiet > 3 * SR / N) b.on = false; else { skip(b.a, r); skip(b.b, r); } return; } b.quiet = 0;
    const f m = hides ? masks(clip[b.a.clip].loud * g1 * slider * mx(l1, r1)) : 1; f& s = b.seen; const f s0 = s; s += (m - s) * cof(0.25f); if (s < 1e-3f && s0 < 1e-3f) { skip(b.a, r); skip(b.b, r); return; }
    f x[2][N] = {}; const bool cut = b.hz.v < 18500; if (!wide) { loop(b.a, r, g0 * s0, g1 * s, x[0]); skip(b.b, r); if (cut) { tune(b.q[0], b.hz.v, 0.5f, true); run(b.q[0], LOW, x[0]); } } else { loop(b.a, r, g0 * s0, g1 * s, x[0]); loop(b.b, r, g0 * s0, g1 * s, x[1]); if (cut) for (int k = 0; k < 2; k++) { tune(b.q[k], b.hz.v, 0.5f, true); run(b.q[k], LOW, x[k]); } }
    f *L = bus[to][0], *R = bus[to][1]; const f *a = x[0], *c = x[wide]; for (int i = 0; i < N; i++) { const f u = i * (1.0f / N); L[i] += a[i] * (l0 + (l1 - l0) * u); R[i] += c[i] * (r0 + (r1 - r0) * u); }
  }

  // ---- the living world's voices (heard.h Voice): the nearest cars and planes, a waterfall, a river, the nearest trains
  struct Voice { f gen; Glide lvl, m[2], rate[2], seen; Loop l[2]; Chain c; bool on; }; Voice wv[SoundRow::VOICES];
  void worldRow(const f* W) {
    for (int k = 0; k < SoundRow::VOICES; k++) {
      Voice& v = wv[k]; const f* R = W + k * SoundRow::VOICE; if (R[1] == 0) { v.lvl.set(0, cof(0.12f)); if (v.on) v.gen = -1; continue; }
      if (!v.on || v.gen != R[0]) { v.gen = R[0]; v.on = true; v.c.on = false; v.lvl.at(0); v.seen.at(1); for (int i = 0; i < 2; i++) { const int c = (int)R[2 + i]; v.l[i] = {has(c) ? c : -1, has(c) && (k < SoundRow::CARS || k >= SoundRow::CARS + SoundRow::PLANES) ? roll() * clip[c].n : 0.0}; v.m[i].at(R[11 + i]); v.rate[i].at(R[13 + i]); } }
      static const f REF[5] = {10, 14, 100, 50, 20}; const int kind = k < SoundRow::CARS ? 0 : k < SoundRow::CARS + SoundRow::PLANES ? 1 : k < SoundRow::VOICES - SoundRow::TRAINS ? 2 + (k - SoundRow::CARS - SoundRow::PLANES) : 4; place(v.c, R + 4, R[7], R[8], REF[kind], kind == 3 ? 0.7f : 1, 2.7f);
      v.lvl.set(R[9], cof(mx(0.01f, R[10]))); for (int i = 0; i < 2; i++) { v.m[i].set(R[11 + i], cof(0.1f)); v.rate[i].set(R[13 + i], cof(0.1f)); }
    }
    for (int k = 0; k < SoundRow::WBEDS; k++) { const f* R = W + SoundRow::VOICES * SoundRow::VOICE + k * SoundRow::WBED; Bed& b = wbed[k]; if (R[1] == 0) { if (b.on) b.g.set(0, cof(0.3f)); continue; } if (!has(k)) continue; if (!b.on || wgen[k] != (i32)R[0]) { begin(b, k); wgen[k] = (i32)R[0]; } b.g.set(R[2], cof(1.2f)); if (R[3] > 0) b.rate.set(R[3], cof(0.8f)); }
  }
  void worldVoices() {
    for (int k = 0; k < SoundRow::VOICES; k++) {
      Voice& v = wv[k]; if (!v.on) continue; const f g0 = v.lvl.v, g1 = v.lvl.step(); if (v.gen < 0 && g1 < 1e-4f) { v.on = false; continue; } const bool plane = k >= SoundRow::CARS && k < SoundRow::CARS + SoundRow::PLANES;
      f e = 0; for (int i = 0; i < 2; i++) if (v.l[i].clip >= 0) { const f a = clip[v.l[i].clip].loud * v.m[i].v; e += a * a; } const f s0 = v.seen.v; v.seen.set(masks(root(e) * g1 * v.c.seen.v * (plane ? gEng.v : gWorld.v)), cof(0.15f)); const f s1 = v.seen.step(); f a[N] = {};
      const bool out = s0 + s1 > 2e-3f && g0 + g1 > 2e-4f; for (int i = 0; i < 2; i++) { const f m0 = v.m[i].v, m1 = v.m[i].step(), r = v.rate[i].step(); if (v.l[i].clip < 0) continue; if (out) loop(v.l[i], r, g0 * m0 * s0, g1 * m1 * s1, a); else skip(v.l[i], r); }
      if (!out) { v.c.hz.step(); v.c.late.step(); v.c.l.step(); v.c.r.step(); v.c.ear.step(); v.c.seen.step(); if (v.c.line) { memset(v.c.line + v.c.at, 0, sizeof(f) * N); v.c.at = (v.c.at + N) & (DL - 1); } continue; } send(v.c, a, plane ? B_ENG : B_WORLD); made++;
    }
  }
  i32 made; // (voices made this block, for the tests)

  // ---- single sounds: a recording, noise or a tone, through a filter or two, with a rise and a fall
  struct Spot { f x, y, z, ref, roll, air, delay; bool on; }; Spot here, fire;
  enum { FLAT, FALLS, HOLDS, RUMBLE }; // (how it goes: a recording as it is; a quick rise and an exponential fall; a rise, a hold, a fall; a recording that fades over its last 1.2 s)
  struct Shot1 { bool on, over; int src, clip, wave, env, to, nf, type[2]; Loop l; double ph; f rate, hz0, hz1, peak, rise, hold, len, t, wait, cut0, cut1, Q; Filt q[2], air; Spot at; f l0, r0; Glide seen; } shot[NSHOT];
  Shot1& next() { int k = 0; f best = -1; for (int i = 0; i < NSHOT; i++) { if (!shot[i].on) { k = i; break; } const f d = shot[i].wait > 0 ? 0 : shot[i].t / mx(0.01f, shot[i].len); if (d > best) { best = d; k = i; } } Shot1& s = shot[k]; s = {}; s.on = true; s.l0 = s.r0 = -1; s.seen.at(1); return s; } // (none free: the one nearest its end)
  void aim(Shot1& s, int to, f delay) { s.to = to; s.wait = mx(0, delay); if (to == D_HERE) { s.at = here; s.wait += here.delay; } else if (to == D_FIRE) s.at = fire; }
  void record(int c, f gain, f rate, f delay, int to, int env = FLAT) { if (!has(c) || !(rate > 0)) return; Shot1& s = next(); s.src = 0; s.l = {c, 0}; s.rate = rate; s.peak = gain; s.env = env; s.len = clip[c].n / (SR * rate); aim(s, to, delay); }
  void burst(int noise, int type, f hz, f Q, f peak, f dur, f delay, f end, int to) { Shot1& s = next(); s.src = 0; s.l = {WHITE + noise, roll() * clip[WHITE + noise].n}; s.rate = 1; s.peak = peak; s.env = FALLS; s.rise = 0.006f; s.len = dur; s.nf = 1; s.type[0] = type; s.cut0 = hz; s.cut1 = end > 0 ? end : hz; s.Q = Q; aim(s, to, delay); }
  Shot1& tone(int w, f f0, f f1, f peak, f dur, f delay, int to) { Shot1& s = next(); s.src = 1; s.wave = w; s.hz0 = f0; s.hz1 = mx(1, f1); s.peak = peak; s.env = FALLS; s.rise = 0.005f; s.len = dur; aim(s, to, delay); return s; }
  static f expo(f a, f b, f u) { return a == b || a <= 0 ? a : a * (f)fpow(b / a, (double)cl(u, 1e-6f, 1)); }
  f level(const Shot1& s, f t) const {
    if (t >= s.len) return s.env == FLAT ? s.peak : 0; switch (s.env) { case FLAT: return s.peak; case FALLS: return t < s.rise ? s.peak * t / s.rise : s.peak * (f)fexp(-9.2103403 * (t - s.rise) / mx(1e-3f, s.len - s.rise) * (s.peak > 1e-3f ? 1 : 0.5)); case HOLDS: return t < s.rise ? s.peak * t / s.rise : t < s.rise + s.hold ? s.peak : s.peak * (s.len - t) / mx(1e-3f, s.len - s.rise - s.hold); default: return s.peak * cl((s.len - t) / 1.2f, 0, 1); }
  }
  void shots() {
    const f dt = N / SR; for (Shot1& s : shot) {
      if (!s.on) continue; if (s.wait >= dt) { s.wait -= dt; continue; } const int first = (int)(s.wait * SR); s.wait = 0; const f t1 = s.t + (N - first) / SR; f x[N] = {}, y[N] = {}; const f g0 = level(s, s.t), g1 = level(s, t1);
      if (s.src == 0) { const int n = clip[s.l.clip].n; const bool once = s.env == FLAT || s.env == RUMBLE; const double end = s.l.pos + (N - first) * (double)s.rate; if (once && end >= n) { const Clip& c = clip[s.l.clip]; const f k = c.scale / 32768; for (int i = 0; s.l.pos < n - 1 && i < N; i++, s.l.pos += s.rate) y[i] = between(c.p + 1 + (int)s.l.pos, (f)(s.l.pos - (int)s.l.pos)) * k * g0; s.over = true; } else { double keep = s.l.pos + (N - first) * (double)s.rate; loop(s.l, s.rate, g0, g1, y); while (keep >= n) keep -= n; s.l.pos = keep; } }
      else osc(s.wave, s.ph, expo(s.hz0, s.hz1, s.t / s.len), expo(s.hz0, s.hz1, t1 / s.len), g0, g1, y);
      for (int i = first; i < N; i++) x[i] = y[i - first]; if (s.nf) { tune(s.q[0], expo(s.cut0, s.cut1, s.t / s.len), s.Q, s.type[0] != BAND); run(s.q[0], s.type[0], x); if (s.nf > 1) { tune(s.q[1], s.cut0, s.Q, true); run(s.q[1], s.type[1], x); } } s.t = t1; if (t1 >= s.len) s.over = true; if (s.over) s.on = false;
      if (s.to >= D_AIRS) { Engine& e = eng[s.to - D_AIRS]; for (int i = 0; i < N; i++) e.into[i] += x[i]; e.fed = true; continue; }
      const int b = s.to == D_ENG ? B_ENG : s.to == D_ROLL ? B_ROLL : s.to == D_AMB ? B_AMB : s.to == D_WORLD ? B_WORLD : B_FX; f l = 1, r = 1;
      if (s.at.on) { if (s.at.air < 18500) { tune(s.air, s.at.air, 0.5f, true); run(s.air, LOW, x); } const Heard h = from(s.at.x, s.at.y, s.at.z, s.at.ref, s.at.roll); l = h.l; r = h.r; }
      if (s.to == D_AMB || s.to == D_WORLD) { f e = s.src ? 0.5f : clip[s.l.clip].loud; s.seen.set(masks(e * g1 * mx(l, r) * gWorld.v), cof(0.15f)); if (s.t < 0.02f) s.seen.at(s.seen.to); const f m = s.seen.step(); l *= m; r *= m; }
      if (s.l0 < 0) { s.l0 = l; s.r0 = r; } const f dl = (l - s.l0) / N, dr = (r - s.r0) / N; f *L = bus[b][0], *R = bus[b][1]; for (int i = 0; i < N; i++) { L[i] += x[i] * (s.l0 + dl * i); R[i] += x[i] * (s.r0 + dr * i); } s.l0 = l; s.r0 = r;
    }
  }

  // ---- made up, always there while they're loud enough: the stall's reed (a reed is a plain buzz: nothing to record)
  struct Made { Glide x[32]; Loop n[10]; Filt q[12]; double ph[8]; } md;
  void add(int b, const f* x, f g = 1) { f *L = bus[b][0], *R = bus[b][1]; for (int i = 0; i < N; i++) { L[i] += x[i] * g; R[i] += x[i] * g; } }
  void airs() {
    Made& m = md; f v0[32], v[32]; for (int i = 0; i < 22; i++) { v0[i] = m.x[i].v; v[i] = m.x[i].step(); } const auto fade = [&](f* x, int k) { const f d = (v[k] - v0[k]) / N; for (int i = 0; i < N; i++) x[i] *= v0[k] + d * i; }; const f LEAST = 2e-4f;
    if (v[15] > LEAST) {
      f a[N] = {}, b[N] = {}; const f u = 1 + 0.004f * (f)fsin(now * 31); osc(SAW, m.ph[3], 660 * u, 660 * u, 0.5f, 0.5f, a); osc(SAW, m.ph[4], 664.5f / u, 664.5f / u, 0.5f, 0.5f, a); tune(m.q[7], 1900, 0.8f); run(m.q[7], BAND, a); tune(m.q[8], 4500, 0.7f, true); run(m.q[8], LOW, a); noise(WHITE, m.n[6], b); tune(m.q[9], 1320, 5); run(m.q[9], BAND, b);
      const f k = 1 + 0.2f * (f)fsin(now * 40.8); for (int i = 0; i < N; i++) a[i] = (a[i] + b[i] * 0.5f) * k; fade(a, 15); add(B_FX, a); }
  }

  // ---- the place's echo: eight delay lines feeding one another, and a few clear repeats off cliffs. Its loudness is worked out, not tried: `power`: of all that comes back of one click
  struct Space { f t60, wet, power, tap[4], amp[4]; }; i32 space; f* ring; i32 ringAt; f* pre; i32 preAt; f damp[8], gain[8], wet; i32 len[8], off[8];
  static const Space& kind(int k) { static const Space S[5] = {{0.82f, 0.3f, 0.076f}, {1.8f, 0.6f, 0.151f, {0.42f, 0.95f, 1.6f}, {0.35f, 0.22f, 0.12f}}, {2.47f, 0.7f, 0.189f, {0.28f, 0.61f, 1.05f, 1.7f}, {0.45f, 0.32f, 0.2f, 0.12f}}, {0.63f, 0.25f, 0.063f}, {2.3f, 0.9f, 0.164f}}; return S[k]; } // (open, alpine, canyon, islands, the hangar)
  // and what is close round it (enclosed.h): under a roof it rings long and loud and the open air's own sounds are far off; between buildings it rings a little, and each side's wall gives everything back once, as late as it is far
  static constexpr int WALL = 1 << 14; Glide roof_, street_, wallT[2], wallA[2]; f t60, sR, sS; f* dry; i32 dryAt;
  void room(int k) { if (k == space || k < 0 || k > 4) return; space = k; rings(); }
  void rings() {
    const Space& S = kind(space); sR = roof_.v; sS = street_.v; t60 = S.t60 + (1.1f - S.t60) * sS * (S.t60 < 1.1f); t60 += (2.4f - t60) * sR; f a = S.wet * root(S.power); a += (0.2f - a) * sS * (a < 0.2f); a += (0.45f - a) * sR;
    f loss = 0; for (int i = 0; i < 8; i++) { gain[i] = (f)fexp(-6.9077553 * len[i] / (t60 * SR)); loss += 1 - gain[i] * gain[i]; } wet = 0.9f * a * root((loss / 8) / 8);
  }
  void close(const f* n) { // (n: a row's near)
    roof_.set(n[0], cof(0.25f)); street_.set(n[1] * (1 - n[0]), cof(0.5f)); for (int c = 0; c < 2; c++) { const f d = n[2 + c]; const bool on = d > 0 && n[0] < 1; if (on) { if (wallA[c].v < 1e-3f) wallT[c].at(2 * d / 343); wallT[c].set(2 * d / 343, cof(0.3f)); } wallA[c].set(on ? (0.2f + 0.5f * n[1]) / (1 + d / 20) : 0, cof(0.3f)); }
  }
  void walls(const f* x, f* L, f* R) { // (each side's wall: a fifth of it is heard on the other side, and its top is gone)
    f *const o[2] = {L, R}; const int at0 = dryAt; for (int i = 0; i < N; i++) { dry[dryAt] = x[i]; dryAt = (dryAt + 1) & (WALL - 1); }
    for (int c = 0; c < 2; c++) { const f t0 = wallT[c].v, a0 = wallA[c].v, t1 = wallT[c].step(), a1 = wallA[c].step(); if (a0 < 1e-4f && a1 < 1e-4f) { wallLp[c] = 0; continue; }
      for (int i = 0; i < N; i++) { const f u = i / (f)N, back = mn((t0 + (t1 - t0) * u) * SR, (f)(WALL - N - 4)); const int b = (int)back; const f w = back - b; const int p = at0 + i - b; const f y = dry[p & (WALL - 1)] * (1 - w) + dry[(p - 1) & (WALL - 1)] * w; wallLp[c] += (y - wallLp[c]) * wallK; const f z = wallLp[c] * (a0 + (a1 - a0) * u); o[c][i] += z; o[c ^ 1][i] += z * 0.2f; } }
  }
  f wallLp[2], wallK;
  void echo(const f* x, f* L, f* R) {
    const Space& S = kind(space); if (mag(roof_.v - sR) + mag(street_.v - sS) > 1e-3f) rings(); const f tail = S.wet * root(S.power) * 0.35f * (1 - roof_.v); const f was = quietT; f e = 0; for (int i = 0; i < N; i++) e = mx(e, mag(x[i])); quietT = e > 1e-5f ? 0 : was + N / SR; if (quietT > t60 + 2) return; // (nothing to come back any more)
    for (int i = 0; i < N; i++) {
      pre[preAt] = x[i]; f d = pre[(preAt - (int)(0.012f * SR)) & (ECHO - 1)], o[8], sum = 0; for (int j = 0; j < 8; j++) { f* q = ring + off[j]; const f y = q[fed_[j]]; damp[j] += (y - damp[j]) * 0.6f; o[j] = damp[j] * gain[j]; sum += o[j]; } sum *= 0.25f;
      for (int j = 0; j < 8; j++) { ring[off[j] + fed_[j]] = o[j] - sum + d + 1e-18f; if (++fed_[j] >= len[j]) fed_[j] = 0; } f l = (o[0] - o[1] + o[2] - o[3] + o[4] - o[5] + o[6] - o[7]) * wet * 1.6f, r = (o[0] + o[1] - o[2] - o[3] + o[4] + o[5] - o[6] - o[7]) * wet * 1.6f;
      for (int k = 0; k < 4 && S.amp[k] > 0; k++) { const f y = pre[(preAt - (int)(S.tap[k] * SR)) & (ECHO - 1)] * S.amp[k] * tail; l += y * (k & 1 ? 0.5f : 1); r += y * (k & 1 ? 1 : 0.5f); } L[i] += l; R[i] += r; preAt = (preAt + 1) & (ECHO - 1);
    }
  }
  i32 fed_[8]; f quietT;

  // ---- a block of it all
  f hpOwn[2];
  f weighed(const f* L, const f* R) { const f k = mn(1, PI2 * 250 / SR); f s = 0; f a = hpOwn[0], b = hpOwn[1]; for (int i = 0; i < N; i++) { a += (L[i] - a) * k; b += (R[i] - b) * k; const f x = L[i] - a, y = R[i] - b; s += x * x + y * y; } hpOwn[0] = a; hpOwn[1] = b; return s / (2 * N); } // (as a tablet's speaker gives it: no bass)
  void make() {
    memset(bus, 0, sizeof bus); made = 0; now += N / (double)SR; gMaster.step(); const f e0 = gEng.v, e1 = gEng.step(), w0 = gWorld.v, w1 = gWorld.step(), x0 = gFx.v, x1 = gFx.step();
    if (!holds) { engines(); airs(); static const struct { u8 bus, wide; } B[SoundRow::BEDS] = {{B_AIR, 1}, {B_AIR, 1}, {B_ROLL, 0}, {B_ROLL, 0}, {B_ROLL, 0}, {B_ROLL, 0}, {B_ROLL, 0}, {B_ROLL, 0}, {B_AMB, 1}, {B_AMB, 1}, {B_AMB, 1}, {B_AMB, 1}, {B_AMB, 1}, {B_FX, 0}, {B_FX, 0}, {B_ROLL, 0}, {B_ROLL, 0}, {B_FX, 0}, {B_AIR, 1}, {B_FX, 0}, {B_ROLL, 1}, {B_AMB, 1}};
      shots(); for (int k = 0; k < 9; k++) bedOut(bed[k], B[k].bus, B[k].wide, false, 1); for (int k = 13; k < 21; k++) bedOut(bed[k], B[k].bus, B[k].wide, false, 1);
      { f a[2][N]; for (int i = 0; i < N; i++) for (int c = 0; c < 2; c++) a[c][i] = bus[B_ENG][c][i] * e1 + (bus[B_AIR][c][i] + bus[B_ROLL][c][i]) * w1 + bus[B_FX][c][i] * x1; const f e = root(weighed(a[0], a[1])); loud += (e - loud) * cof(e > loud ? 0.05f : 0.7f); const f to = 1 + 0.4f * cl((0.02f - loud) / 0.015f, 0, 1); open += (to - open) * cof(to > open ? 2.5f : 0.4f); }
      worldVoices(); for (int k = 0; k < SoundRow::WBEDS; k++) bedOut(wbed[k], k == 6 ? B_AMB : B_WORLD, true, k != 6, w1); for (int k = 9; k < 13; k++) bedOut(bed[k], B_AMB, true, true, w1); bedOut(bed[21], B_AMB, true, true, w1); }
    bedOut(own[0], B_AMB, true, false, 1); bedOut(own[1], B_AIR, true, false, 1);
    static const f HZ[4] = {140, 160, 160, 150}, DB[4] = {-6, -8, -9, -10}; static const u8 WHICH[4] = {B_ENG, B_WORLD, B_ROLL, B_FX}; for (int q = 0; q < 4; q++) for (int c = 0; c < 2; c++) shelve(shelf[q][c], HZ[q], DB[q], bus[WHICH[q]][c]);
    f o[2][N], s[N], dr[N]; cab.step(); const bool deep = cab.v < 1.5f * SoundRow::DEEP; const f k = 1.0f / N, rf = roof_.step(), sends = rf * 2.2f + street_.step() * 0.7f, out = 1 - 0.85f * rf; for (int c = 0; c < 2; c++) { for (int i = 0; i < N; i++) { const f u = i * k, w = w0 + (w1 - w0) * u; o[c][i] = bus[B_ENG][c][i] * (e0 + (e1 - e0) * u) + (bus[B_AIR][c][i] + bus[B_ROLL][c][i] + bus[B_WORLD][c][i] * open) * w; } if (cab.v < 18000 && !deep) { tune(cabF[c][0], cab.v, 0.7f, true); run(cabF[c][0], LOW, o[c]); } }
    for (int i = 0; i < N; i++) { const f u = i * k, x = x0 + (x1 - x0) * u; const f a = bus[B_FX][0][i] * x, b = bus[B_FX][1][i] * x; dr[i] = (o[0][i] + o[1][i] + a + b) * 0.5f; s[i] = (o[0][i] + o[1][i]) * 0.06f + (a + b) * 0.2f + dr[i] * sends; const f w = (w0 + (w1 - w0) * u) * open * out; o[0][i] += a + bus[B_AMB][0][i] * w; o[1][i] += b + bus[B_AMB][1][i] * w; } walls(dr, o[0], o[1]); echo(s, o[0], o[1]);
    if (deep) for (int c = 0; c < 2; c++) { tune(cabF[c][0], cab.v, 0.7f, true); run(cabF[c][0], LOW, o[c]); } /* (the ears under water: all there is to hear is dull, not only what is outside the cabin) */
    f peak = 0; for (int c = 0; c < 2; c++) { tune(sub[c], 40, 0.7f, true); run(sub[c], HIGHPASS, o[c]); for (int i = 0; i < N; i++) peak = mx(peak, mag(o[c][i])); }
    // the limiter: a block late, so that it is down before a peak comes
    const f most = 0.708f, need = mn(1, most / mx(most, mx(peak, peakPrev))), g0 = limit, g1 = need < limit ? need : limit + (need - limit) * cof(0.15f), dg = (g1 - g0) * k; peakPrev = peak; limit = g1;
    for (int c = 0; c < 2; c++) for (int i = 0; i < N; i++) { const f y = held[c][i] * (g0 + dg * i); held[c][i] = o[c][i]; ready[c][i] = cl(y, -0.98f, 0.98f) * gMaster.v; }
  }
  void render(f* o, int n) { while (n > 0) { if (!left) { make(); left = N; } const int k = left < n ? left : n; for (int i = 0; i < k; i++) { o[2 * i] = ready[0][N - left + i]; o[2 * i + 1] = ready[1][N - left + i]; } o += 2 * k; left -= k; n -= k; } }

  // ---- what it is told
  static constexpr int CLIPS[SoundRow::BEDS] = {SC_wind_ext, SC_wind_cockpit, SC_roll_runway, SC_roll_grass, SC_roll_dirt, SC_roll_snow, SC_water_taxi, SC_float_slap, SC_rain, SC_amb_sea, SC_amb_lake, SC_amb_night, SC_amb_day, SC_fire_loop, SC_rattle_loop, SC_skid_tar, SC_skid_loose, SC_scrape, SC_buffet, SC_flap, SC_water_fast, SC_amb_city_high};
  void frame() {
    if (!flying) return; const f* e = in.ear; ear = {e[0], e[1], e[2]}; for (int i = 0; i < 3; i++) { fwd[i] = e[3 + i]; up[i] = e[6 + i]; } right[0] = fwd[1] * up[2] - fwd[2] * up[1]; right[1] = fwd[2] * up[0] - fwd[0] * up[2]; right[2] = fwd[0] * up[1] - fwd[1] * up[0];
    cab.set(in.lp, cof(0.1f)); for (int k = 0; k < SoundRow::KINDS; k++) drawn(k, in.eng + k * SoundRow::ENG);
    static const f TC[SoundRow::BEDS] = {0.15f, 0.15f, 0.06f, 0.06f, 0.06f, 0.06f, 0.1f, 0.3f, 0.4f, 0.8f, 0.8f, 1, 1, 0.4f, 0.2f, 0.06f, 0.06f, 0.06f, 0.03f, 0.2f, 0.25f, 1}; for (int k = 0; k < SoundRow::BEDS; k++) setBed(bed[k], CLIPS[k], in.beds[2 * k], TC[k], in.beds[2 * k + 1]);
    for (int i = 0; i < 32; i++) md.x[i].set(in.air[i], cof(i == 21 ? 0.2f : 0.06f)); if (is(in.air[22])) { fire = {in.air[22], in.air[23], in.air[24], 15, 1.1f, 20000, 0, true}; const Heard h = from(fire.x, fire.y, fire.z, 15, 1.1f); bed[13].l.set(h.l, cof(0.05f)); bed[13].r.set(h.r, cof(0.05f)); }
    if (is(in.shore[3])) { const Heard h = from(in.shore[0], in.shore[1], in.shore[2], 1e9f, 0); const f w = in.shore[4]; for (int k = 9; k < 11; k++) { bed[k].l.set(w + (1 - w) * h.l * 1.414f, cof(0.3f)); bed[k].r.set(w + (1 - w) * h.r * 1.414f, cof(0.3f)); bed[k].hz.set(in.shore[3], cof(0.3f)); } } // (its side only: how loud the game has said)
    room((int)in.space); close(in.near); worldRow(in.world);
  }
  void hush(f tc) { for (Engine& e : eng) e.out.set(0, cof(tc)); for (Bed& b : bed) b.g.set(0, cof(tc)); for (Bed& b : wbed) b.g.set(0, cof(tc)); for (Voice& v : wv) v.lvl.set(0, cof(tc)); static const u8 LEVELS[1] = {15}; for (int i : LEVELS) md.x[i].set(0, cof(tc)); }
  void gates(bool on) { for (Engine& e : eng) { e.sched = 0; e.gate.at(on); } }
  // m: a message, n floats of it. What is odd is left alone
  void told(const f* m, int n) {
    f a[40] = {}; for (int i = 1; i < n && i <= 40; i++) a[i - 1] = m[i]; const auto k = (Post)(int)m[0];
    switch (k) {
      case FRAME: if (n - 1 == (int)(sizeof(SoundRow) / 4)) { memcpy((void*)&in, m + 1, sizeof in); frame(); } break;
      case SHOT: record((int)a[0], a[1], a[2], a[3], (int)a[4]); break;
      case BURST: burst((int)a[0], (int)a[1], a[2], a[3], a[4], a[5], a[6], a[7], (int)a[8]); break;
      case TONE: tone((int)a[0], a[1], a[2], a[3], a[4], a[5], (int)a[6]); break;
      case SWEEP: { Shot1& s = tone((int)a[0], a[1], a[2], a[3], a[4] + a[5] + a[6], a[7], (int)a[8]); s.env = HOLDS; s.rise = mx(1e-3f, a[4]); s.hold = a[5]; break; }
      case PLACE: here = {a[0], a[1], a[2], 25, 1.1f, 20000, 0, true}; break;
      case BUILDING: here = {a[0], a[1], a[2], 40, 1, a[4], a[3], true}; break;
      case SAY: record((int)a[0], 1.8f, 1, 0, D_FX); break;
      case START: { Engine& e = eng[(int)a[0] % SoundRow::KINDS]; e.sched = 1; e.t = now; e.from = a[1]; e.to = a[2]; e.gate.at(0); break; }
      case STOP: { Engine& e = eng[(int)a[0] % SoundRow::KINDS]; e.sched = 2; e.t = now; e.from = 0; e.to = a[1]; e.was = e.gate.v; break; }
      case BOOM: { // (P, x, y, z, delay, in the cockpit, the rumble's rate or NaN): two sharp cracks, and a rumble after. In the cockpit a thump through the airframe
        const bool in_ = a[5] != 0; here = {a[1], a[2], a[3], 400, 0.8f, 20000, 0, is(a[1]) && !in_}; if (in_) here.on = false; record(NWAVE, 0.2f * a[0], 1, a[4], D_HERE); { Shot1* s = last(NWAVE); if (s) { s->nf = 2; s->type[0] = HIGHPASS; s->type[1] = in_ ? LOW : HIGHPASS; s->cut0 = s->cut1 = in_ ? 200 : 280; s->Q = 0.7f; } }
        if (is(a[6]) && a[6] > 0) { record(SC_sonic_rumble, 0.22f * a[0], a[6], a[4], D_HERE, RUMBLE); Shot1* s = last(SC_sonic_rumble); if (s) { s->nf = 1; s->type[0] = in_ ? LOW : HIGHPASS; s->cut0 = s->cut1 = in_ ? 220 : 110; s->Q = 0.7f; } } break; }
      case FAR: { record((int)a[0], a[4], a[7], a[6], D_WORLD); if (has((int)a[0])) if (Shot1* s = last((int)a[0])) s->at = {a[1], a[2], a[3], a[5], 1, a[8], 0, true}; break; }
      case MIX: { const f q = cof(0.05f); gMaster.set(a[0], q); gEng.set(a[1], q); gWorld.set(a[2], q); gFx.set(a[3], q); break; }
      case QUIET: hush(0.05f); break;
      case FLIGHT: flying = true; gates(a[0] != 0); break;
      case OVER: { static const f OPEN[4] = {}; close(OPEN); } flying = false; hush(0.05f); for (Shot1& s : shot) if (s.wait > 0.02f) s.on = false; cab.set(20000, cof(0.1f)); break;
      case BED: { const int c = (int)a[0], w = (int)a[4] & 1; Bed& b = own[w]; if (a[1] > 0 || b.on) setBed(b, c, a[1], a[2], a[3]); break; }
      case SPACE: room((int)a[0]); break;
      case HOLD: holds = a[0] != 0; break;
      default: break;
    }
  }
  Shot1* last(int c) { Shot1* b = 0; for (Shot1& s : shot) if (s.on && s.src == 0 && s.l.clip == c && s.t == 0 && s.l.pos == 0) b = &s; return b; }

  // ---- the start
  i16* room(int k, int n) { Clip& c = clip[k]; c.n = 0; c.scale = 1; c.p = (i16*)halloc((n + 4) * 2); return c.p + 1; }
  void full(int k, int n) { Clip& c = clip[k]; i16* p = c.p + 1; p[-1] = p[n - 1]; for (int i = 0; i < 3; i++) p[n + i] = p[i % n]; f s = 0, lp = 0; const f q = mn(1, PI2 * 250 / SR); double e = 0; for (int i = 0; i < n; i++) { const f x = p[i] / 32768.0f * c.scale; lp += (x - lp) * q; s = x - lp; e += s * s; } c.loud = (f)sq(e / n); asm volatile("" ::: "memory"); __atomic_store_n(&c.n, n, __ATOMIC_RELEASE); }
  void waveOf(Wave& w, int which) { // (harmonic n of each: a single's bark, a smooth four, a V8's; the blades' slap: a pulse)
    for (int m = 0; m < 2; m++) { f* t = w.t[m]; memset(t, 0, sizeof w.t[m]); for (int n = 1; n < (m ? 32 : 64); n++) { const double A = which == 0 ? (n == 1 ? 1 : n == 2 ? 0.9 : n == 3 ? 0.8 : 0.75) / fpow(n, 0.55) : which == 1 ? (n % 2 ? 0.8 : 1) / fpow(n, 1.05) : which == 2 ? (n % 2 ? 0.65 : 1) / fpow(n, 0.8) : n < 32 ? fexp(-(double)(n * n) / 16) : 0, ph = which == 3 ? 0.25 : roll(); for (int i = 0; i < WAVE; i++) { const double x = (double)i * n / WAVE + ph; t[i] += (f)A * sine[(int)((x - (int)x) * WAVE)]; } }
      f a = 0, low = 1e9f, top = -1e9f; for (int i = 0; i < WAVE; i++) { a = mx(a, mag(t[i])); low = mn(low, t[i]); top = mx(top, t[i]); } for (int i = 0; i < WAVE; i++) t[i] /= a; t[WAVE] = t[0]; if (which == 3 && !m) whopLow = -low / top; }
  }
  void start(f rate, u32 seed) {
    SR = rate; block = N / rate; dice = seed ? seed : 1; for (int i = 0; i <= WAVE; i++) sine[i] = (f)fsin(i * 6.283185307179586 / WAVE); for (int k = 0; k < 4; k++) waveOf(wave[k], k);
    const int n = (int)(SR * 2); i16* w = room(WHITE, n); for (int i = 0; i < n; i++) w[i] = (i16)((roll() * 2 - 1) * 32000); full(WHITE, n); i16* b = room(BROWN, n); clip[BROWN].scale = 1.5f; f v = 0; for (int i = 0; i < n; i++) { v = (v + 0.02f * (roll() * 2 - 1)) / 1.02f; b[i] = (i16)(cl(v * 3.5f / 1.5f, -1, 1) * 32000); } full(BROWN, n);
    i16* c = room(CRACKLE, n); clip[CRACKLE].scale = 3; memset(c, 0, n * 2); for (int i = 0; i < n; i++) if (roll() < 0.0016f) { const f A = roll() * 2 - 1; const int m = 20 + (int)(roll() * 120); f d = 1; const f q = (f)fexp(-1 / (m * 0.3)); for (int j = 0; j < m && i + j < n; j++, d *= q) c[i + j] = (i16)cl(c[i + j] + A * d * (roll() * 2 - 1) * 10900, -32000, 32000); } full(CRACKLE, n);
    const int m = (int)(SR * 0.19f); i16* s = room(NWAVE, m); for (int i = 0; i < m; i++) { const f t = i / SR; f x = t < 0.14f ? 1 - 2 * t / 0.14f : -(f)fexp(-(t - 0.14) * 900); if (t < 0.0006f) x *= t / 0.0006f; s[i] = (i16)(x * 32000); } full(NWAVE, m);
    static const int LEN[8] = {1433, 1601, 1867, 2053, 2251, 2399, 2617, 2903}; int at = 0; for (int i = 0; i < 8; i++) { len[i] = (int)(LEN[i] * SR / 48000); off[i] = at; at += len[i]; } ring = (f*)halloc(at * 4); memset(ring, 0, at * 4); pre = (f*)halloc(ECHO * 4); memset(pre, 0, ECHO * 4); dry = (f*)halloc(WALL * 4); memset(dry, 0, WALL * 4); wallK = mn(1, PI2 * 3500 / SR); for (int c = 0; c < 2; c++) { wallT[c].at(0.05f); wallA[c].at(0); } roof_.at(0); street_.at(0); space = -1; room(4);
    limit = 1; open = 1; cab.at(20000); for (Bed& q : bed) q.on = false; fwd[2] = -1; up[1] = 1; right[0] = 1; quietT = 99; gates(true); for (Glide& q : md.x) q.at(0);
  }
};
}
EX(skNew) Speaker* skNew(float rate, u32 seed) { Speaker* S = (Speaker*)halloc(sizeof(Speaker)); memset((void*)S, 0, sizeof *S); S->start(rate, seed); return S; }
// room for clip k's samples (16 bits, one channel, at the rate it was made for), n of them; then, once they are in, it is there. From another thread than the one that plays, too: a clip is seen only once it's whole
EX(skRoom) i16* skRoom(Speaker* S, int k, int n) { return S->room(k, n); }
EX(skClip) void skClip(Speaker* S, int k, int n) { if (n > 8) S->full(k, n); }
// clip k is clip `of` under another name
EX(skSame) void skSame(Speaker* S, int k, int of) { S->clip[k] = S->clip[of]; }
EX(skTold) void skTold(Speaker* S, const float* m, int n) { if (n > 0) S->told(m, n); }
EX(skRender) void skRender(Speaker* S, float* o, int n) { S->render(o, n); }
// (the tests': 0 how loud what hides the rest is, 1 how far the ears have opened, 2 voices of the living world made now, 3 the limiter)
EX(skAsk) double skAsk(const Speaker* S, int k) { return k == 0 ? S->loud : k == 1 ? S->open : k == 2 ? S->made : S->limit; }
EX(skRow) int skRow() { return sizeof(SoundRow) / 4; }
EX(skOwn) int skOwn() { return OWN; }
