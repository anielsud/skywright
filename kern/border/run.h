// The run of the game (../run.h): what the page needs to show the right screen from nothing, and what it asks for. Its part of the border (../border.h; how to fill it in: src/link.js)
//   shown  state 0 the hangar, 1 a place being made, 2 a flight, 3 the wind tunnel      why: paused, a bit a reason (1 the menu, 2 a report, 4 a tool's)      foot: you're out of it      exit: 0 no, 1 GET OUT, 2 GET IN, 3 JUMP OUT, 4 BRING it here      sky: 1 falling, 2 under a parachute, 3 afloat      mend: REPAIR
//          warm: the loading screen's still up; wait: what it waits for (WAITS); left, all: the paint being got ready; load: 0..1, how far what can be counted has come (the app counts all of it: wait 11 files on their way, left of all MB; 12 the World being built; 13 drawing programs being made, all so far; 14 its files being unpacked)      black: the screen is to be      hud: shown      dbg: the numbers of the debug line
//   told   loading place, kept: a place is being made      phase which: the loading bar moves on to it (PHASES); how 0: counted, 1: glides from there to `to`, and the page says when it's painted      ready: the loading screen goes      failed why
//          began: a flight, as JSON      over again: it's over (again: for another from the same start)      menu, its numbers so far (STATS): the pause menu      unmenu      ended kind, stars or pb, best, stats, title: the end screen      shot: the picture, now, and where, as JSON
//          say what ("word" or "word<tab>name"), a, b: something to be read (src/page/flightPage.js has the words)      put how, ms, text: words the game has whole (0 in the middle, 1 a toast, 2 a good one, 3 a bad one, 4 a hint)      station name
//          best time: a course flown quicker than ever      tier n: what Auto comes to      record: "name\n{json}", for the statistics      tunnel on
//   given  the settings as they are (quality 0 Auto, 1 Low ..; res 0 Auto, -1 full, or a share; pace 0 off, 1 smooth, 2 steady; edges: smoothed; far: the whole city and the forests to the horizon; cliff: how full, 0 Auto, 1 off, 2 low, 3 full), the window
//   heard  start best, cfg as JSON      act n: a button's press (controls.h Act)      pause on      restart, end: from a menu      dark: it's black      reported: the report's window closed      away: the page is hidden      painted n: what phase n asked for      tunnel on
//          note kind, text: a line for the black box      first n: the quality Auto starts at
#define RUN_SHOWS(X, R) X(state) X(why) X(foot) X(exit) X(mend) X(warm) X(wait) X(left) X(all) X(load) X(black) X(over) X(hud) X(tier) X(autoTier) X(fps) X(res) X(lite) X(debug) X(sky) R(dbg, 10)
#define RUN_TELLS(X, F) X(loading) X(phase) X(ready) X(failed) X(began) X(over) F(menu) F(unmenu) F(ended) F(shot) X(say) X(put) X(station) X(best) X(tier) X(record) X(tunnel)
#define RUN_TAKES(X, R) X(quality) X(res) X(pace) X(metric) X(touch) X(dpr) X(w) X(h) X(edges) X(far) X(cliff)
#define RUN_HEARS(X, F) X(start) F(act) F(pause) F(restart) F(end) F(reported) X(away) X(painted) X(tunnel) X(note) X(first)
SECTION(Run, RUN, 0, 0)
static void hear(Border& B, Run::Hear what, const Rec& r); // (../run.h: it works on what the mixer and the flight are)
static void pressed(Border& B, int act);                   // a key's or the pad's press
