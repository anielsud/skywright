// Readouts: speed, height, lamps, the minimap, name tags (worked out: ../readouts.h; drawn: src/hud.js, src/gvision.js). Its part of the border (../border.h; how to fill it in: src/link.js)
// slowNo, midNo: counted up as the numbers of 10 and of 20 a second are written; units: 0 metric, 1 road, 2 imperial; lit, shown: the lamps, a bit each (gear flaps brake smoke afterburner supersonic; stall's in
// shown); rings: x, z, passed each; others: x, z, heading, colour; tags: id, x, y (0..1 of the screen), unit (m km nm), distance; camQ.. vel: the rocket's ladder; look: the haze (kern/cockpit.h Sight);
// sheetNo.. news: the minimap's sheet, for a page that can see the game's memory: news is x, y, w, h of what's new. pieces: the page can't (it's sent: sheet); hidden: the HUD's off
#define READOUTS_SHOWS(X, R) X(slowNo) X(midNo) X(units) X(spd) X(high) X(alt) X(altDec) X(aglOn) X(agl) X(vs) X(fast) X(hdg) X(machOn) X(mach) X(machHue) X(skinOn) X(skin) X(skinHue) \
  X(lit) X(shown) X(gear) X(flaps) X(rocketLit) X(burn) X(g) X(gUnder) X(gWarn) X(mission) X(mDone) X(mIdx) X(mTime) X(mScore) X(mDown) X(mVs) R(rwy, 8) \
  X(pitch) X(bank) X(thr) X(thrShows) X(thrPct) X(thrName) X(drives) X(stickX) X(stickY) X(rudder) X(arrow) X(angle) \
  X(x) X(z) X(heading) X(nRings) X(ringAt) R(rings, 36) X(nOthers) R(others, 20) X(nTags) R(tags, 25) \
  X(ladder) X(inside) R(camQ, 4) R(proj, 16) R(fwd, 3) R(vel, 3) R(look, 6) X(sheetNo) X(side) X(x0) X(z0) X(span) R(news, 4)
#define READOUTS_TELLS(X, F) X(sheet)
#define READOUTS_TAKES(X, R) X(pieces) X(hidden)
#define READOUTS_HEARS(X, F)
SECTION(Readouts, READOUTS, 3, 0)
static void hear(Border& B, Readouts::Hear what, const Rec& r) { switch (what) { default: break; } }
