// The log: what the game keeps about a flight (../logbook.h), and the records it makes of it for the page to send. Its part of the border (../border.h; how to fill it in: src/link.js)
// Each event is one record, as JSON text: the page sends it under the event's name (src/page/flightLog.js). None is about "the flight that's on": a flight's last record is read after it's over.
//   note "kind<tab>detail": a line of the black box from the page (a script's error, a warning)
//   flightDraft: flight_end as it would be now, every 20 s: the page keeps the last, and sends it at the next start if no flightEnd came (the app was closed in the middle)
//   report: a question, answered with the black box's last two minutes {"path":[..],"events":[..]}
#include "logbook.h"
#define LOG_SHOWS(X, R)
#define LOG_TELLS(X, F) X(flightEnd) X(partLost) X(onFoot) X(missionDone) X(space) X(autoQuality) X(flightPerf) X(flightDraft)
#define LOG_TAKES(X, R)
#define LOG_HEARS(X, F) X(report) X(note)
SECTION(Log, LOG, 5, 0)
// the logbook there is: made the first time it's asked for, and kept as long as the game is
static ::game::Logbook* bookOf(Border& B) { ::game::Logbook* L = B.its<::game::Logbook>(Log::NO); if (!L) { AtHome s; L = (::game::Logbook*)halloc(sizeof(::game::Logbook)); memset((void*)L, 0, sizeof *L); L->fpsLow = INF; B.with[Log::NO] = L; } return L; }
static void hear(Border& B, Log::Hear what, const Rec& r) {
  ::game::Logbook& L = *bookOf(B);
  if (what == Log::Hear::note) { const char* s = r.text(); int k = 0; while (k < r.bytes && s[k] != '\t') k++; ::game::Logbook::Note& e = L.add(s, k); if (k < r.bytes) ::game::Logbook::copy(e.detail, s + k + 1, r.bytes - k - 1, ::game::Logbook::NOTE); return; }
  if (what != Log::Hear::report) return; L.dump(); if (!B.answerText(r.no, r.flight, L.out)) B.answer(r.no, r.flight);
}
// ---- the game's side of it (src/logK.js, until the flight is run here)
EX(lgOf) ::game::Logbook* lgOf(Border* B) { return bookOf(*B); }
EX(lgIn) double* lgIn(::game::Logbook* L) { return L->in; }
EX(lgText) char* lgText(::game::Logbook* L) { return L->text; }
EX(lgOut) char* lgOut(::game::Logbook* L) { return L->out; }
EX(lgStep) void lgStep(::game::Logbook* L) { L->step(); }
EX(lgSay) void lgSay(::game::Logbook* L, int kindLen, int detailLen) { ::game::Logbook::Note& e = L->add(L->text, kindLen); if (detailLen < 0) { e.isNum = true; e.num = L->in[0]; } else ::game::Logbook::copy(e.detail, L->text + kindLen, detailLen, ::game::Logbook::NOTE); }
EX(lgFlight) void lgFlight(::game::Logbook* L, int trackLen, int whereLen) { L->flight(trackLen, whereLen); }
EX(lgFrame) void lgFrame(::game::Logbook* L) { L->frame(); }
EX(lgEnd) void lgEnd(::game::Logbook* L, Border* B, int head, int tail) { L->end(head, tail); B->tellText(Log::Tell::flightEnd, L->out); }
EX(lgPart) int lgPart(::game::Logbook* L, int wreck) { return L->partCounts(wreck != 0); }
EX(lgPartLost) void lgPartLost(::game::Logbook* L, Border* B, int head) { L->part(head); B->tellText(Log::Tell::partLost, L->out); }
EX(lgPens) void lgPens(::game::Logbook* L, int n) { L->pens(n); }
EX(lgLoop) int lgLoop(::game::Logbook* L, int made) { return L->loop(made != 0); }
EX(lgFoot) void lgFoot(::game::Logbook* L, Border* B, int head) { L->foot(head); B->tellText(Log::Tell::onFoot, L->out); }
EX(lgMission) void lgMission(::game::Logbook* L, Border* B) { L->mission(); B->tellText(Log::Tell::missionDone, L->out); }
EX(lgSpace) void lgSpace(::game::Logbook* L, Border* B) { L->space(); B->tellText(Log::Tell::space, L->out); }
EX(lgAuto) void lgAuto(::game::Logbook* L) { L->autoNote(); }
EX(lgAutoHow) int lgAutoHow(::game::Logbook* L) { return L->autoHow(); }
EX(lgAutoSay) void lgAutoSay(::game::Logbook* L, Border* B, int head) { L->autoSay(head); B->tellText(Log::Tell::autoQuality, L->out); }
EX(lgPerf) void lgPerf(::game::Logbook* L, int steady) { L->perfBegin(steady != 0); }
EX(lgPerfDue) int lgPerfDue(::game::Logbook* L) { return L->perfDue(); }
EX(lgLate) void lgLate(::game::Logbook* L) { L->late(); }
EX(lgPerfFrame) int lgPerfFrame(::game::Logbook* L) { return L->perfFrame(); }
EX(lgUndrawn) void lgUndrawn(::game::Logbook* L) { L->pf.undrawn++; }
EX(lgPerfEnd) void lgPerfEnd(::game::Logbook* L, Border* B, int head, int tail) { if (L->perfEnd(head, tail)) B->tellText(Log::Tell::flightPerf, L->out); }
