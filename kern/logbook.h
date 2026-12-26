// What the game keeps about a flight, and the records it makes of it for the statistics (src/logK.js hands it the numbers, for as long as the flight is run in JavaScript; border/log.h sends what it makes to the page):
//   the black box    the last two minutes, for 🐞 reports: the path four times a second and what happened (dump)
//   the flight's     frames, frame rates, slow frames, parts lost, loops, what Auto quality goes by -> flight_end, part_lost, on_foot, mission_done, space, auto_quality
//   frame times      flight_perf's window (the first 10 s, then 10 s at a minute) with its lateness, and the frame pacing's counts (pacer.h)
// A record is JSON text: the flight's setup (the page's words, given at its start), the fields the page has for this one (head), what is worked out here, and the page's rest (tail: a later field of a name
// wins). Field names, units and rounding are the old ones: old statistics are compared with new. Nothing is made or freed after the start (a console.warn logs from anywhere, and memory mustn't move under it).
#pragma once
#include "mem.h"
#include "decimal.h"
namespace game {
// text written into a fixed buffer (full: it didn't fit)
struct Json {
  char* p; int cap, n; bool full, first;
  void start(char* at, int room) { p = at; cap = room; n = 0; full = false; first = true; p[0] = 0; }
  void put(char c) { if (n + 1 < cap) { p[n++] = c; p[n] = 0; } else full = true; }
  void raw(const char* s) { while (*s) put(*s++); }
  void num(double v) { char b[40]; const int k = decimal::write(v, b); for (int i = 0; i < k; i++) put(b[i]); }
  void word(double v) { if (v != v) raw("NaN"); else if (v - v != 0) raw(v > 0 ? "Infinity" : "-Infinity"); else num(v); } // (as JavaScript puts a number in words)
  void str(const char* s) { put('"'); for (; *s; s++) { const u8 c = (u8)*s; if (c == '"' || c == '\\') { put('\\'); put(c); } else if (c == '\n') raw("\\n"); else if (c == '\r') raw("\\r"); else if (c == '\t') raw("\\t"); else if (c == '\b') raw("\\b"); else if (c == '\f') raw("\\f"); else if (c < 32) { raw("\\u00"); put("0123456789abcdef"[c >> 4]); put("0123456789abcdef"[c & 15]); } else put(c); } put('"'); }
  void comma() { if (!first) put(','); first = false; }
  void open(char c = '{') { put(c); first = true; }
  void close(char c = '}') { put(c); first = false; }
  void key(const char* k) { comma(); str(k); put(':'); }
  void f(const char* k, double v) { key(k); num(v); }
  void b(const char* k, bool v) { key(k); raw(v ? "true" : "false"); }
  void s(const char* k, const char* v) { key(k); str(v); }
  void null(const char* k) { key(k); raw("null"); }
  // the fields of an object the page wrote ("{...}", len bytes)
  void fields(const char* o, int len) { if (len <= 2) return; comma(); for (int i = 1; i < len - 1; i++) put(o[i]); }
};
static void sortUp(double* a, int n) { // (heapsort)
  const auto sink = [&](int i, int m) { const double v = a[i]; for (int c; (c = 2 * i + 1) < m; i = c) { if (c + 1 < m && a[c + 1] > a[c]) c++; if (!(a[c] > v)) break; a[i] = a[c]; } a[i] = v; };
  for (int i = n / 2 - 1; i >= 0; i--) sink(i, n); for (int m = n - 1; m > 0; m--) { const double v = a[0]; a[0] = a[m]; a[m] = v; sink(0, m); }
}
static double r1of(double v) { return jround(v * 10) / 10; }
static double kmh(double v) { return v != v ? v : jround(v * 3.6); } // (not known: NaN, written null)

// ---------- the frame pacing's counts over one stretch of a flight (pacer.h has the decisions; src/pacer.js the fences) ----------
struct PaceTally {
  enum { MOST = 4000 }; bool on; int mode, nLat; double fif[4], skipQ, skipH, real, game, lat[MOST];
  void open(int m) { on = true; mode = m; nLat = 0; fif[0] = fif[1] = fif[2] = fif[3] = skipQ = skipH = real = game = 0; }
  void frame(int ahead, double raw, double most) { if (!on) return; fif[ahead < 3 ? ahead : 3]++; if (raw == raw && raw < 1000) { real += raw; game += lo(raw, most); } }
  void skip(bool queue) { if (on) (queue ? skipQ : skipH)++; }
  void late(double ms) { if (on && nLat < MOST) lat[nLat++] = ms; }
  // its fields, their names after `pre`
  void take(Json& j, int now, const char* pre) {
    static const char* MODES[] = {"off", "smooth", "steady"}; on = false; sortUp(lat, nLat);
    const auto key = [&](const char* k) { j.comma(); j.put('"'); j.raw(pre); j.raw(k); j.put('"'); j.put(':'); };
    const auto f = [&](const char* k, double v) { key(k); j.num(v); };
    const auto pct = [&](double p) { return nLat ? r1of(lat[(int)lo(nLat - 1, fl(p * nLat))]) : __builtin_nan(""); };
    key("pace"); j.str(mode == now && now >= 0 && now < 3 ? MODES[now] : "mixed");
    f("fif_0", fif[0]); f("fif_1", fif[1]); f("fif_2", fif[2]); f("fif_3p", fif[3]); f("ip_p50", pct(0.5)); f("ip_p95", pct(0.95)); f("ip_n", nLat); f("pace_skip_q", skipQ); f("pace_skip_h", skipH); f("gt_pct", real > 0 ? r1of(100 * game / real) : __builtin_nan(""));
  }
};

// ---------- the log ----------
struct Logbook {
  enum { EVENTS = 200, ROWS = 512, ROW = 9, SAMPLES = 4096, GPUS = 4000, KEYS = 12, NOTE = 484, TEXT = 1 << 17, OUT = 200000, TRACK = 8192 };
  double in[32]; char text[TEXT]; char out[OUT]; // (in, text: what the game's side hands over for the next call; out: the record it made)
  // ---- the black box. t: seconds of flight, as the last step had it
  struct Note { double t, num; bool isNum; char kind[24]; char detail[NOTE]; };
  Note note[EVENTS]; int nNote, atNote; // (a ring: atNote the oldest)
  double path[ROWS][ROW]; int nPath; double t, nextT, worstMs; bool been, wasGround, wasDead; double wasParts, wasLevel;
  // ---- the flight's
  char track[TRACK]; int nTrack; bool wreckSaid;
  double frames, activeT, fpsLow, maxLevel, playersMax, slowFrames, worstFrame, partEvents, loopsTried, loopsMade;
  struct Pen { char key[64]; double n; } pen[KEYS]; int nPen;
  // what Auto quality goes by
  struct { bool on, steady; int tier, n, nGpu; double active, bad, full; double gpu[GPUS]; } au;
  // ---- flight_perf's window
  enum { MS, JS, GAP, RD, ST, SHARE, CALLS, TRIS, ALT, AGL, SPD, LISTS };
  struct Perf { int n, nAc; double undrawn, gaps, ck, sum, x, z; bool placed, steady; double lateAt, late, city, cityN, cityMax, bare, coarse, flora, floraN, floraMax, thinN, floraQ; } pf;
  double v[LISTS][SAMPLES], sorted[SAMPLES];

  static void copy(char* d, const char* s, int len, int room) { int n = len < room - 1 ? len : room - 1; while (n > 0 && n < len && ((u8)s[n] & 0xc0) == 0x80) n--; /* (not half a letter) */ memcpy(d, s, n); d[n] = 0; }

  // ---- the black box
  Note& add(const char* kind, int kindLen) {
    Note& e = note[(atNote + nNote) % EVENTS]; if (nNote < EVENTS) nNote++; else atNote = (atNote + 1) % EVENTS;
    e.t = r1of(t); e.isNum = false; e.num = 0; copy(e.kind, kind, kindLen, sizeof e.kind); e.detail[0] = 0; return e;
  }
  static int len(const char* s) { int n = 0; while (s[n]) { n++; asm volatile(""); } return n; }
  void say(const char* kind, const char* detail) { Note& e = add(kind, len(kind)); copy(e.detail, detail, len(detail), NOTE); }
  // in: t, x, y, z, speed, height above ground, on ground, parts left, dead, quality level, the frame's s
  void step() {
    const double st = in[0], speed = in[4], parts = in[7], level = in[9], ms = in[10] * 1000; const bool ground = in[6] != 0, dead = in[8] != 0;
    if (in[10] > 1.0 / 20) slowFrames++; worstFrame = hi(worstFrame, ms);
    t = st; worstMs = hi(worstMs, ms);
    if (been) { // what changed since the last frame
      char d[96]; Json j;
      if (ground != wasGround) { j.start(d, sizeof d); j.word(r1of(speed)); j.raw(" m/s"); say(ground ? "touchdown" : "liftoff", d); }
      if (parts < wasParts) { j.start(d, sizeof d); j.word(wasParts - parts); j.raw(" ("); j.word(parts); j.raw(" left) at "); j.word(r1of(speed)); j.raw(" m/s"); say("parts_lost", d); }
      if (dead && !wasDead) say("destroyed", "");
      if (level != wasLevel) { Note& e = add("lite_level", 10); e.isNum = true; e.num = level; }
      if (ms > 250) { j.start(d, sizeof d); j.word(jround(ms)); j.raw(" ms frame"); say("hitch", d); }
    }
    been = true; wasGround = ground; wasDead = dead; wasParts = parts; wasLevel = level;
    if (st < nextT) return;
    nextT = st + 0.25; if (nPath == ROWS) { memmove(path, path + 1, (ROWS - 1) * sizeof path[0]); nPath--; }
    double* r = path[nPath++]; for (int i = 0; i < 6; i++) r[i] = r1of(in[i]); r[6] = ground ? 1 : 0; r[7] = parts; r[8] = jround(worstMs); worstMs = 0;
    const double cut = st - 120; int i = 0; while (i < nPath && path[i][0] < cut) i++; if (i) { memmove(path, path + i, (nPath - i) * sizeof path[0]); nPath -= i; }
  }
  // {"path":[...],"events":[[t,kind,detail]...]}
  void dump() {
    Json j; j.start(out, OUT); j.open(); j.key("path"); j.open('[');
    for (int i = 0; i < nPath; i++) { j.comma(); j.open('['); for (int k = 0; k < ROW; k++) { j.comma(); j.num(path[i][k]); } j.close(']'); }
    j.close(']'); j.key("events"); j.open('['); const double cut = t - 120;
    for (int i = 0; i < nNote; i++) { const Note& e = note[(atNote + i) % EVENTS]; if (!(e.t >= cut)) continue; j.comma(); j.open('['); j.comma(); j.num(e.t); j.comma(); j.str(e.kind); j.comma(); if (e.isNum) j.num(e.num); else j.str(e.detail); j.close(']'); }
    j.close(']'); j.close();
  }

  // ---- a flight's start. text: its setup (track, an object), then where and what for the black box (place · name, `where` bytes). in: quality level, players
  void flight(int trackLen, int whereLen) {
    nNote = atNote = nPath = 0; t = nextT = worstMs = 0; been = false;
    nTrack = trackLen < TRACK ? trackLen : 0; memcpy(track, text, nTrack);
    Note& e = add("start", 5); copy(e.detail, text + trackLen, whereLen, NOTE);
    wreckSaid = false; frames = activeT = slowFrames = worstFrame = partEvents = loopsTried = loopsMade = 0; fpsLow = INF; maxLevel = in[0]; playersMax = in[1]; nPen = 0; au.on = false; pf.n = 0;
  }
  // a drawn frame of the flight's. in: its s (0.1 at most), the fps now, paused, quality level, players, s since the start
  void frame() {
    const double dt = in[0]; if (dt * 1000 < 1000) { frames++; activeT += dt; } if (in[2] == 0 && in[5] > 8 && dt * 1000 < 1000) fpsLow = lo(fpsLow, in[1]); maxLevel = hi(maxLevel, in[3]); if (in[4] > playersMax) playersMax = in[4];
  }

  // a record begun: the setup, then the page's head for it
  Json begin(int headLen) { Json j; j.start(out, OUT); j.open(); j.fields(track, nTrack); j.fields(text, headLen); return j; }

  // flight_end. text: head, then tail (from headLen). in: air s, top speed, top height, top Mach, top g, distance, landings, best landing (NaN: none),
  // parts lost, the physics' counts (resets, clamps, deep pushes, deepest, set back, collapses), res scale, seconds
  void end(int headLen, int tailLen) {
    Json j = begin(headLen);
    j.f("seconds", jround(in[16])); j.f("air_seconds", jround(in[0])); j.f("max_speed_kmh", jround(in[1] * 3.6)); j.f("max_alt_m", jround(in[2])); j.f("max_mach", decimal::places(in[3] == in[3] ? in[3] : 0, 2)); j.f("max_g", decimal::places(in[4], 1));
    j.f("distance_km", decimal::places(in[5] / 1000, 1)); j.f("landings", in[6]); j.f("best_landing_ms", decimal::places(in[7], 2)); j.f("parts_lost", in[8]);
    j.f("fps_avg", activeT > 1 ? jround(frames / activeT) : __builtin_nan("")); j.f("fps_low", fpsLow - fpsLow == 0 ? jround(fpsLow) : __builtin_nan(""));
    j.f("quality_level", maxLevel); j.f("res_scale", decimal::places(in[15], 2)); j.f("players_max", playersMax);
    j.key("diag"); j.open(); j.f("nanResets", in[9]); j.f("spinClamps", in[10]); j.f("deepPens", in[11]); j.f("maxPen", decimal::places(in[12], 2)); j.f("recovers", in[13]); j.f("gearCollapses", in[14]); j.f("slow_frames", slowFrames); j.f("worst_frame_ms", jround(worstFrame == worstFrame ? worstFrame : 0)); j.close();
    if (!nPen) j.null("deep_pen_at"); else { j.key("deep_pen_at"); j.open(); for (int i = 0; i < nPen; i++) j.f(pen[i].key, pen[i].n); j.close(); }
    j.f("loops_tried", loopsTried); j.f("loops_made", loopsMade); j.f("parts_lost_events", partEvents);
    j.fields(text + headLen, tailLen); j.close();
  }
  // a part came off -> false: not to be said (a wreck says it once; at most 15 a flight). wreck first; then part() with text: head; in: what hit (impact, limit, m/s; NaN: none), t, speed, g, up.y, on ground, on ramp, parts left, fps, the frame's s, the game's speed
  bool partCounts(bool wreck) { if (wreck) { if (wreckSaid) return false; wreckSaid = true; } return ++partEvents <= 15; }
  void part(int headLen) {
    Json j = begin(headLen); j.f("impact_kmh", kmh(in[0])); j.f("limit_kmh", kmh(in[1])); j.f("t", decimal::places(in[2], 1)); j.f("speed_kmh", kmh(in[3])); j.f("g", decimal::places(in[4], 1)); j.f("up_y", decimal::places(in[5], 2));
    j.b("on_ground", in[6] != 0); j.b("on_ramp", in[7] != 0); j.f("parts_left", in[8]); j.f("fps", jround(in[9])); j.f("frame_ms", jround(in[10] * 1000)); j.b("slowmo", in[11] < 1); j.close();
  }
  // a frame with a deep push-out, by the stunt feature (text, `n` bytes)
  void pens(int n) {
    char key[64]; copy(key, text, n, sizeof key); for (int i = 0; i < nPen; i++) { const char *a = pen[i].key, *b = key; while (*a && *a == *b) a++, b++; if (*a == *b) { pen[i].n++; return; } }
    if (nPen < KEYS) { memcpy(pen[nPen].key, key, sizeof key); pen[nPen++].n = 1; }
  }
  // a loop attempt -> false: past the 30th, not sent
  bool loop(bool made) { loopsTried++; if (made) loopsMade++; return loopsTried <= 30; }
  // on_foot (in: how far walked, or -1; parts back, or -1)
  void foot(int headLen) { Json j = begin(headLen); if (in[0] >= 0) j.f("walked_m", jround(in[0])); if (in[1] >= 0) j.f("parts_back", in[1]); j.close(); }
  // mission_done. in: 0 rings (seconds), 1 the landing challenge (crashed, score, sink m/s, on the runway)
  void mission() {
    Json j = begin(0);
    if (in[0] == 0) { j.s("mission", "rings"); j.f("seconds", decimal::places(in[1], 1)); }
    else { j.s("mission", "landing"); j.b("crashed", in[1] != 0); j.f("score", in[2]); j.f("sink_ms", in[1] != 0 ? __builtin_nan("") : decimal::places(in[3], 2)); j.b("on_runway", in[4] != 0); }
    j.close();
  }
  void space() { Json j = begin(0); j.f("speed_kmh", jround(in[0] * 3.6)); j.close(); } // (in: speed, m/s)

  // ---- Auto quality's counting. in: the tier's number, the frame's s, struggling, at full resolution and effects, the GPU's ms (0: not known), Steady
  void autoNote() {
    if (!au.on) { au.on = true; au.tier = (int)in[0]; au.steady = in[5] != 0; au.n = au.nGpu = 0; au.active = au.bad = au.full = 0; }
    au.active += in[1]; if (in[2] != 0) au.bad += in[1]; if (in[3] != 0) au.full += in[1];
    if (au.n++ % 15 == 0 && in[4] > 0 && au.nGpu < GPUS) au.gpu[au.nGpu++] = in[4];
  }
  double gpuMedian() { sortUp(au.gpu, au.nGpu); return au.nGpu ? au.gpu[au.nGpu >> 1] : __builtin_nan(""); }
  // -> false: nothing flown. in: the tier's number, s flown, of them struggling, at full, the GPU's median ms (NaN: under 21 looks), Steady
  bool autoHow() { if (!au.on) return false; const double g = gpuMedian(); in[0] = au.tier; in[1] = au.active; in[2] = au.bad; in[3] = au.full; in[4] = au.nGpu > 20 ? g : __builtin_nan(""); in[5] = au.steady; return true; }
  void autoSay(int headLen) { Json j; j.start(out, OUT); j.open(); j.fields(text, headLen); j.f("active_s", jround(au.active)); j.f("bad_s", jround(au.bad)); j.f("gpu_ms", decimal::places(gpuMedian(), 1)); j.close(); }

  // ---- flight_perf's window
  void perfBegin(bool steady) { pf = {}; pf.steady = steady; }
  // is a look at what streaming is late with due (4 times a second of window)?
  bool perfDue() { if (!(pf.sum >= pf.lateAt)) return false; pf.lateAt = pf.sum + 250; return true; }
  // in: city there, late near, how many within reach; layout there, bare, coarse; flora there, late cells, thin
  void late() {
    pf.late++; if (in[0] != 0) { if (in[1] != 0) pf.city++; pf.cityN += in[2]; pf.cityMax = hi(pf.cityMax, in[2]); }
    if (in[3] != 0) { if (in[4] != 0) pf.bare++; if (in[5] != 0) pf.coarse++; }
    if (in[6] != 0) { if (in[7] != 0) pf.flora++; pf.floraN += in[7]; pf.floraMax = hi(pf.floraMax, in[7]); pf.thinN += in[8]; pf.floraQ += in[9]; }
  }
  // a drawn frame -> true: the window's full. in: its ms, the page's JS ms, drawing, streaming, share, calls, triangles, a vehicle, its height, above ground, speed, x, z, from the cockpit
  bool perfFrame() {
    const double ms = in[0]; if (ms > 1000) { pf.gaps++; return false; } // (back from a tab switch)
    if (pf.n >= SAMPLES) return true;
    if (in[7] != 0) { v[ALT][pf.nAc] = in[8]; v[AGL][pf.nAc] = in[9]; v[SPD][pf.nAc] = in[10]; pf.nAc++; pf.x = in[11]; pf.z = in[12]; pf.placed = true; } if (in[13] != 0) pf.ck++;
    const int i = pf.n++; v[MS][i] = ms; v[JS][i] = in[1]; v[GAP][i] = hi(0, ms - in[1]); v[RD][i] = in[2]; v[ST][i] = in[3]; v[SHARE][i] = in[4]; v[CALLS][i] = in[5]; v[TRIS][i] = in[6];
    pf.sum += ms; return pf.sum >= 10000;
  }
  double med(int list, int n) { memcpy(sorted, v[list], n * 8); sortUp(sorted, n); return n ? sorted[n >> 1] : __builtin_nan(""); }
  // -> false: no frames in it. text: head, then the page's rest. in: complete, quality level, res scale
  bool perfEnd(int headLen, int tailLen) {
    const int n = pf.n; if (!n) return false; Json j; j.start(out, OUT); j.open(); j.fields(text, headLen); const double nan = __builtin_nan("");
    memcpy(sorted, v[MS], n * 8); sortUp(sorted, n);
    const auto q = [&](double p) { return r1of(sorted[(int)lo(n - 1, fl(p * n))]); };
    double sum = 0, over = 0; for (int i = 0; i < n; i++) { sum += sorted[i]; if (sorted[i] > 50) over++; }
    j.f("frames", n); j.f("seconds", jround(sum / 100) / 10); j.f("ms_p50", q(0.5)); j.f("ms_p95", q(0.95)); j.f("ms_max", r1of(sorted[n - 1])); j.f("over_50", over);
    j.f("gaps", pf.gaps); j.b("complete", in[0] != 0); j.f("perf_level", in[1]); j.f("res_scale", decimal::places(in[2], 2)); j.s("window", pf.steady ? "steady" : "start");
    j.f("js_p50", r1of(med(JS, n))); j.f("render_p50", r1of(med(RD, n))); j.f("stream_p50", r1of(med(ST, n))); double top = 0; for (int i = 0; i < n; i++) top = hi(top, v[ST][i]); j.f("stream_max", r1of(top)); j.f("share_p50", r1of(med(SHARE, n)));
    j.f("calls_p50", med(CALLS, n)); j.f("tris_k_p50", jround(med(TRIS, n) / 1000));
    j.f("alt_m", pf.nAc ? jround(med(ALT, pf.nAc)) : nan); j.f("agl_m", pf.nAc ? jround(med(AGL, pf.nAc)) : nan); j.f("speed_kmh", pf.nAc ? jround(med(SPD, pf.nAc) * 3.6) : nan);
    j.f("x", pf.placed ? jround(pf.x) : nan); j.f("z", pf.placed ? jround(pf.z) : nan); j.f("cockpit_share", r1of(pf.ck / n)); j.f("gap_p50", r1of(med(GAP, n)));
    const double L = pf.late; const auto pc = [&](double k) { return L ? jround(100 * k / L) : nan; }; const auto av = [&](double k) { return L ? r1of(k / L) : nan; };
    j.f("late_n", L); j.f("city_late_pct", pc(pf.city)); j.f("city_backlog_avg", av(pf.cityN)); j.f("city_backlog_max", pf.cityMax); j.f("layout_bare_pct", pc(pf.bare)); j.f("layout_coarse_pct", pc(pf.coarse));
    j.f("flora_late_pct", pc(pf.flora)); j.f("flora_backlog_avg", av(pf.floraN)); j.f("flora_backlog_max", pf.floraMax); j.f("flora_thin_avg", av(pf.thinN)); j.f("flora_q_avg", av(pf.floraQ));
    j.fields(text + headLen, tailLen); j.f("drawn_frames", n); j.f("undrawn_frames", pf.undrawn); j.close(); pf.n = 0; return true;
  }
};
}
