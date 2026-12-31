// Input: the keys, fingers, gamepad and tilt that fly the game, and what the page draws of the controls (../controls.h; the page: src/controls.js). Its part of the border (../border.h; how to fill it in: src/link.js)
//   key code, down      blur: the window's left, all let go      lift: the controls put away, all fingers off      area role, left, top, width, height, radius: where a control lies
//   finger role, down/move/up/cancel, id, x, y (role 6: the view itself)      wheel how far      pad on, 10 axes, 20 buttons      bind what, by: what of the controller's does a thing (controls.h Does, HALF)      padHow dead zone, looking up and down inverted      tilt x, y, the screen's angle      how inverted, tilting, flipped      calibrate
//   act n: a key made a press (gear, camera, ..): done already (../run.h), for the page to know      shown: thr, the rudder, the stick (live, where it sits, where its knob is), pedals: 1 gas, 2 brake, 4 handbrake; heavy, light: how hard a controller's two motors shake, 0 to 1
#include "controls.h"
#define INPUT_SHOWS(X, R) X(thr) X(pct) X(rud) X(rudX) X(live) X(sx) X(sy) X(kx) X(ky) X(held) X(heavy) X(light)
#define INPUT_TELLS(X, F) F(act)
#define INPUT_TAKES(X, R)
#define INPUT_HEARS(X, F) X(key) X(blur) X(lift) X(area) X(finger) X(wheel) X(pad) X(tilt) X(how) X(calibrate) X(bind) X(padHow)
SECTION(Input, INPUT, 1, 0)
static_assert(Input::SHOWS == 12); // (game::Controls::show writes the first ten in this order; ../step.h feel the last two)
// the controls there are: made the first time they're asked for, and kept as long as the game is
static game::Controls* controlsOf(Border& B) {
  if (!B.with[Input::NO]) { game::Controls* c = ctlNew(); c->shows = (float*)&B.show<Input>(); B.with[Input::NO] = c; }
  return B.its<game::Controls>(Input::NO);
}
static void hear(Border& B, Input::Hear what, const Rec& r) {
  using H = Input::Hear; game::Controls& c = *controlsOf(B); auto n = [&](int i) { return (int)clampd(r[i], -2e9, 2e9); };
  switch (what) {
    case H::key: { const int act = c.key(n(0), r[1] != 0); if (act >= 0) pressed(B, act); break; }
    case H::blur: c.blur(); break;
    case H::lift: c.lift(); break;
    case H::area: ctlArea(&c, n(0), r[1], r[2], r[3], r[4], r[5]); break;
    case H::finger: c.finger(n(0), n(1), n(2), r[3], r[4]); break;
    case H::wheel: c.look.wheel(r[0]); break;
    case H::pad: c.padIs(r[0] != 0 && r.nums > game::Controls::AXES + game::Controls::BUTTONS, r.v() + 1); break;
    case H::bind: c.bind(n(0), n(1)); break;
    case H::padHow: c.pad.dead = clampd(r[0], 0, 0.6); c.pad.over = r[1] != 0 ? -1 : 1; break;
    case H::tilt: c.tilt(r[0], r[1], r[2]); break;
    case H::how: c.invert = r[0] != 0; c.tilting = r[1] != 0; c.flip = r[2] != 0; break;
    case H::calibrate: c.calibrate(); break;
    default: break;
  }
}
EX(ctlOf) game::Controls* ctlOf(Border* B) { return controlsOf(*B); } // (src/controlsK.js: the game still in JavaScript steps the same ones the page's fingers move)
