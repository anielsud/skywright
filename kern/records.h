// What a flight put together here (outing.h) is told to the page as, and the records of it for the statistics: what src/making.js and src/logK.js write on the website, field by field. Its own events (a part
// lost, a loop tried, a mission done) are said by the step itself (step.h, run.h). Nothing is sent from here: the page does that, where it may (src/analytics.js).
//   the design    the one on the hangar's bench (bench.h): what the player built, whatever it is
//   track         the flight's facts, a part of every record of it. `about`: what the page says of the vehicle, in the flight's words
#pragma once
#include "outing.h"
#include "yard.h"
namespace game { namespace outing {
static const char* const KIND_IDS[] = {"plane", "heli", "rocket", "car", "bike", "boat"}, *const CTL_IDS[] = {"plane", "car", "rocket", "walk"}, *const TIER_IDS[] = {"low", "medium", "high", "ultra"};
static const char* startId(const Flying& F) { return F.start < starts::SITE ? STARTS[F.start] : F.at.spawn == starts::SPAWN_AFLOAT ? "marina" : "helipad"; } // (a place's own, for a boat or a helicopter: placeWhole.h siteOf)
enum { TRACK_ROOM = 4096 }; static char TRACK_[TRACK_ROOM], WHERE_[200], BEGAN_[TRACK_ROOM + 600]; static bool KEPT_;
// a text of the page's as it was written (its escapes stay as they are)
static void rawText(Json& j, const char* k, ::Json::Str s) { j.key(k); j.put('"'); for (u32 i = 0; i < s.n; i++) j.put((char)s.p[i]); j.put('"'); }
static void tracked(const Flying& F) {
  const Sortie& S = *F.S; const Head& h = *(const Head*)F.d; ::Json::Str place = {0, 0}, real = place, mode = place, sky = place, plane = place; const u8 *about = 0, *end = 0; double hour = 10;
  ::Json J(S.cfg, border::Border::len(S.cfg)); J.obj([&](::Json::Str k) {
    ::Json::Str* to = k.is("location") ? &place : k.is("realism") ? &real : k.is("mode") ? &mode : k.is("weather") ? &sky : 0; if (to && J.at() == '"') { *to = J.str(); return; } if (k.is("time") && J.at() != 'n') { hour = J.num(); return; }
    if (k.is("about") && J.at() == '{') { about = J.p; J.obj([&](::Json::Str q) { if (q.is("plane") && J.at() == '"') plane = J.str(); else J.skip(); }); end = J.p; return; } J.skip(); });
  Json j; j.start(TRACK_, TRACK_ROOM); j.open(); rawText(j, "location", place); rawText(j, "realism", real); rawText(j, "mode", mode); j.s("start", startId(F)); j.f("time_of_day", hour); rawText(j, "weather", sky); j.b("online", F.together() != 0); j.b("engine", h.hasEngine != 0); if (about) j.fields((const char*)about, (int)(end - about)); j.close();
  if (j.full) { j.start(TRACK_, TRACK_ROOM); j.open(); rawText(j, "location", place); j.close(); } /* (a name past all sense: what matters stays right) */
  Json w; w.start(WHERE_, sizeof WHERE_); for (u32 i = 0; i < place.n; i++) w.put((char)place.p[i]); w.raw(" · "); for (u32 i = 0; i < plane.n; i++) w.put((char)plane.p[i]);
}
// where exactly you are, for a report (Tell::shot; src/runK.js where): the flight's facts, the vehicle, the camera and the way it looks
static char SPOT_[TRACK_ROOM + 700];
static const char* where(const Flying& F) {
  const Sortie& S = *F.S; const Head& h = *(const Head*)F.d; const Eye::Out& e = F.eye->out; const V3 look = rot({0, 0, -1}, e.q); Json j; j.start(SPOT_, sizeof SPOT_); j.open(); j.fields(TRACK_, border::Border::len(TRACK_));
  const auto row = [&](const char* k, const double* v, int n, double to) { j.key(k); j.open('['); for (int i = 0; i < n; i++) { j.comma(); j.num(jround(v[i] * to) / to); } j.close(']'); }; const double at[3] = {h.xx, h.xy, h.xz}, q[4] = {h.qx, h.qy, h.qz, h.qw}, cam[3] = {e.at.x, e.at.y, e.at.z}, l[3] = {look.x, look.y, look.z};
  row("pos", at, 3, 100); row("quat", q, 4, 1e4); row("cam", cam, 3, 100); row("look", l, 3, 1e4); j.f("fov", e.fov > 0 ? e.fov : 60); j.f("cam_mode", S.cam); j.s("tier", TIER_IDS[(int)S.tier]); j.f("flight_s", jround(F.t)); j.close(); return SPOT_;
}
// a flight is there: its log begun, what it says of itself kept for its records -> what the page is told (run.h Tell::began). kept: its World was here already; credit: some places name their source, a few seconds in
static const char* begun(Flying& F, bool kept) {
  Sortie& S = *F.S; const Head& h = *(const Head*)F.d; Logbook& L = S.log(); tracked(F); KEPT_ = kept; const int n = border::Border::len(TRACK_), m = border::Border::len(WHERE_); memcpy(L.text, TRACK_, (u32)n); memcpy(L.text + n, WHERE_, (u32)m); L.in[0] = S.Q.level; L.in[1] = 1; L.flight(n, m); spText(F.going, Going::TRACK, TRACK_, n + 1); S.later(p_clock(), 4000, Sortie::T_CREDIT);
  const Making::Strip& Y = theMaking().strip[F.strip]; Json j; j.start(BEGAN_, sizeof BEGAN_); j.open(); j.s("kind", KIND_IDS[F.kind]); j.key("vehicle"); j.open('['); j.comma(); j.str(CTL_IDS[(int)F.going->ctl]); j.comma(); j.open(); j.b("bike", h.isBike != 0); j.close(); j.close(']'); j.b("running", F.play->out.on != 0); j.s("park", F.at.says ? F.at.says : ""); j.s("start", startId(F)); j.s("rwy", Y.name); if (F.at.site) j.s("site", F.at.site); j.f("stall", F.stall); j.f("no", S.B->flight); j.key("track"); j.raw(TRACK_); j.close(); return BEGAN_;
}
// its loading screen has gone: flight_ready. ms: from the start asked for to its files in, its World made, it put together, its first frame, and all of it in
static void ready(const Flying& F, const double* ms, double hidden, bool all) {
  const Sortie& S = *F.S; const auto& T = S.set(); static char s[1200]; Json j; j.start(s, sizeof s); j.raw("flight_ready\n"); j.open(); ::Json::Str place = {0, 0}; ::Json J(TRACK_, border::Border::len(TRACK_)); J.obj([&](::Json::Str k) { if (k.is("location")) place = J.str(); else J.skip(); }); rawText(j, "location", place);
  j.s("kind", KIND_IDS[F.kind]); j.s("start", startId(F)); j.s("world", KEPT_ ? "kept" : "new"); const double load = jround(ms[0]), world = jround(ms[1] - ms[0]), setup = jround(ms[2] - ms[1]), frame = jround(ms[3] - ms[2]); j.f("load_ms", load); j.f("world_ms", world); j.f("setup_ms", setup); j.f("compile_ms", 0); j.f("first_frame_ms", frame); j.f("effects_ms", 0); j.f("settle_ms", jround(ms[4] - ms[3])); j.f("total_ms", jround(ms[4]));
  j.s("ready_via", all ? "loaded" : "giveup"); j.f("frames_hidden", hidden); j.s("quality", T.quality > 0 ? TIER_IDS[(int)lo(3, T.quality - 1)] : "auto"); j.s("quality_tier", TIER_IDS[(int)S.tier]); j.f("perf_level", S.Q.level); j.f("res_scale", decimal::places(S.Q.scale, 2)); j.b("touch", T.touch != 0); j.f("dpr", decimal::places(T.dpr, 2)); j.f("canvas_w", jround(T.w * S.ratio)); j.f("canvas_h", jround(T.h * S.ratio)); j.s("renderer", "native"); j.close();
  S.B->tellText(border::Run::Tell::record, s, 0, 0, 0); S.P->fl.open(S.pace());
}
// it is over: flight_end, once. again: another from the same start. draft: it goes on; what it would be if the app were closed now
static void over(const Flying& F, bool again, bool draft = false) {
  Sortie& S = *F.S; Logbook& L = S.log(); const Head& h = *(const Head*)F.d; const char* exit = draft ? "closed" : again ? "restart" : "hangar"; Json j; j.start(L.text, Logbook::TEXT); j.open(); j.s("renderer", "native"); j.s("outcome", S.outcome[0] ? S.outcome : exit); j.s("exit", exit);
  if (!S.title[0]) j.null("end_title"); else { char t[44]; int n = 0; for (const char* c = S.title; *c && n < 40; c++) { const char q = *c; if ((q >= 'a' && q <= 'z') || (q >= 'A' && q <= 'Z') || (q >= '0' && q <= '9') || q == '_' || q == ' ' || q == '!' || q == ':' || q == '.' || q == '-') t[n++] = q; } while (n && t[n - 1] == ' ') n--; t[n] = 0; j.s("end_title", t); }
  j.close(); const int head = j.n; Json k; k.start(L.text + head, Logbook::TEXT - head); k.open(); if (S.P->fl.on) S.P->fl.take(k, S.pace(), "flight_", draft); k.close();
  const double v[17] = {h.sAir, h.sSpeed, h.sAlt, h.sMach, h.sG, h.sDist, h.sLandings, h.sBest, h.sLost, h.nanResets, h.spinClamps, h.deepPens, h.maxPen, h.recovers, h.gearCollapses, S.Q.scale, (p_clock() - S.t0) / 1000}; memcpy(L.in, v, sizeof v); L.end(head, k.n); S.B->tellText(draft ? border::Log::Tell::flightDraft : border::Log::Tell::flightEnd, L.out);
}
} }
// the design on the hangar's bench is the one to fly -> how many parts it has
EX(rcBench) int rcBench() { AtHome x; const auto& T = game::bench::B; game::outing::DESIGN.n = 0; for (int i = 0; i < T.P.n; i++) game::outing::DESIGN.push(T.P.p[i]); game::outing::UPRIGHT = T.upright; return T.P.n; }
EX(rcBegan) const char* rcBegan(Flying* F, int kept) { return game::outing::begun(*F, kept != 0); }
EX(rcReady) void rcReady(Flying* F, const double* ms, double hidden, int all) { game::outing::ready(*F, ms, hidden, all != 0); }
EX(rcOver) void rcOver(Flying* F, int again) { game::outing::over(*F, again != 0); }
EX(rcDraft) void rcDraft(Flying* F) { game::outing::over(*F, false, true); }
// what a report says of where you are, as JSON
EX(rcWhere) const char* rcWhere(const Flying* F) { return game::outing::where(*F); }
