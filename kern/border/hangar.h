// The hangar: building a vehicle (../yard.h; the page: src/yard.js, page/hangarPage.js). Its part of the border (../border.h; how to fill it in: src/link.js)
//   load n, upright, parts, the words      more parts: the rest of a design that's too long for one      name: typed      again: all of it told, to a page just opened      hour: the light's
//   put part (-1: nothing)      point what, id, x, y, width, height, button, other      wheel      key bit, down; loose: the control check's      hold: a button or a slider is held      dots      frame
//   choose i      undo      redo      sym n      nudge moved, axis, way, first, held s, ticks      straight      tune burn, value, first      size axes (a bit each), value, first
//   move x, y, z, first      align axis, whole      flip      paint colour      cut      clear      build whole
//   questions, of a design that needn't be the one here; more: the rest follows in another, only the last is answered      weigh more, upright, parts -> what it amounts to      code more, the design as share.h encode has it -> the code it's shared by
//   read more, the power's and the burn's range, a code -> the design in it (share.h decode), nothing: it isn't one
//   picture id, more, upright, width, height, parts, the paint scheme: a design's picture is wanted, for the menu (the app's: tools/native/app/pictures.cpp; a new one: the last is dropped)
//   poke, as JSON: the player did something, and what the page knows of the device: a look at how smoothly it draws may begin (../perfAlone.h: the app's)
//   design: the numbers (Yard::tells), then the parts and what it amounts to, after each thing that changed any of it      loaded: another design's words      named      did: what to say or sound (Yard::Did)
//   shown: on: the hangar's open; told: how many `design`s have been told
#define HANGAR_SHOWS(X, R) X(on) X(told)
#define HANGAR_TELLS(X, F) X(design) X(loaded) X(named) X(did)
#define HANGAR_TAKES(X, R)
#define HANGAR_HEARS(X, F) X(load) X(more) X(name) X(again) X(hour) X(put) X(point) X(wheel) X(key) X(loose) X(hold) X(dots) X(frame) X(choose) X(undo) X(redo) X(sym) X(nudge) X(straight) X(tune) X(size) X(move) X(align) X(flip) X(paint) X(cut) X(clear) X(build) X(weigh) X(code) X(read) X(poke) X(picture)
SECTION(Hangar, HANGAR, 6, 0)
static ::game::bench::Yard* yardOf(Border& B) { auto* Y = B.its<::game::bench::Yard>(Hangar::NO); if (!Y) { AtHome s; Y = (::game::bench::Yard*)halloc(sizeof(::game::bench::Yard)); Y->begin(); B.with[Hangar::NO] = Y; } return Y; } // (made at the first need of it)
// what came of it, told: what there's no room for now goes after the next thing done, or with the next frame
static void tellHangar(Border& B, ::game::bench::Yard& Y) {
  using T = Hangar::Tell; Y.done(); auto& S = B.show<Hangar>();
  if (Y.worded && B.tellText(T::loaded, (const char*)Y.words.p, Y.loads)) Y.worded = false; if (Y.named && !Y.worded && B.tellText(T::named, (const char*)Y.name.p, Y.loads)) Y.named = false;
  if (Y.changed && !Y.worded) { double v[::game::bench::Yard::SAYS]; u32 n; const u8* p = Y.tells(v, n); v[::game::bench::Yard::SAYS - 1] = S.told + 1; if (B.send((i32)T::design, 0, B.flight, v, ::game::bench::Yard::SAYS, p, n, true)) { S.told++; Y.changed = false; } }
  if (Y.did && B.tell(T::did, Y.did)) Y.did = ::game::bench::Yard::NOTHING;
}
static void hangarDo(Border& B, Hangar::Hear what, const double* v, int n, const char* text, int bytes, double at) {
  using H = Hangar::Hear; using namespace ::game::bench; Yard& Y = *yardOf(B); areset();
  const auto r = [&](int i) { return i < n ? v[i] : 0; }; const auto k = [&](int i) { return (int)clampd(r(i), -2e9, 2e9); }; const auto is = [&](int i) { return r(i) != 0; }; const auto axis = [&](int i) { return (int)clampd(r(i), 0, 2); };
  switch (what) {
    case H::load: if (n < 2) break; Yard::text(Y.words, text, bytes); Y.load(k(0), is(1)); Y.parts(v + 2, n - 2); break;
    case H::more: Y.parts(v, n); break;
    case H::name: Yard::text(Y.name, text, bytes); Y.names++; Y.named = true; break;
    case H::again: Y.changed = true; Y.worded = Y.loads > 0; Y.named = Y.names > 0; break;
    case H::hour: Y.hour = clampd(r(0), 0, 24); break;
    case H::put: Y.put(k(0)); break;
    case H::point: if (r(4) > 0 && r(5) > 0) Y.point(k(0), r(1), r(2), r(3), r(4), r(5), k(6), is(7), at); break;
    case H::wheel: Y.H.wheel(clampd(r(0), -1e5, 1e5)); break;
    case H::key: Y.H.key(k(0) & 127, is(1)); break;
    case H::loose: Y.H.held = 0; break;
    case H::hold: Y.H.in.holding = is(0); break;
    case H::dots: Y.dots(is(0)); break;
    case H::frame: Y.frame(); break;
    case H::choose: Y.choose(k(0)); break;
    case H::undo: Y.back(false); break;
    case H::redo: Y.back(true); break;
    case H::sym: Y.symmetry(k(0)); break;
    case H::nudge: Y.nudge(is(0), axis(1), clampd(r(2), -1, 1), is(3), clampd(r(4), 0, 3600), clampd(r(5), 0, 3600)); break;
    case H::straight: Y.straighten(); break;
    case H::tune: Y.tune(is(0), r(1), is(2)); break;
    case H::size: if (r(1) > 0) Y.edited(benchSize(k(0) & 7, r(1), is(2)), is(2)); break;
    case H::move: if (n >= 3) Y.edited(benchMove(v, is(3)), is(3)); break;
    case H::align: Y.align(axis(0), is(1)); break;
    case H::flip: Y.edited(benchFlip(), true); break;
    case H::paint: Y.edited(benchPaint(k(0)), true); break;
    case H::cut: Y.cut(); break;
    case H::clear: Y.clear(); break;
    case H::build: Y.rebuild(is(0), false, false); break;
    case H::picture: POSE.hears(v, n, text, bytes, is(1)); break;
    case H::poke: Yard::text(Y.poke, text, bytes); Y.poked = true; break;
    default: break;
  }
  tellHangar(B, Y);
}
static void hangarAsked(Border& B, Hangar::Hear what, const Rec& r) {
  using H = Hangar::Hear; using namespace ::game::bench; Yard& Y = *yardOf(B); Desk& K = Y.desk; areset(); const double* v = r.v(); const int n = r.nums; const bool more = r[0] != 0;
  if (what == H::weigh) { if (n > 2) Desk::parts(K.P, v + 2, n - 2, Yard::MOST); if (more) return; const Look* L = look(K.P.p, K.P.n, r[1] != 0); if (!B.answerBytes(r.no, r.flight, L, (u32)(__builtin_offsetof(Look, say) + (int)L->says * sizeof(Say)))) B.answer(r.no, r.flight); K.P.n = 0; return; }
  if (what == H::code) { for (int i = 1; i < n; i++) K.in.add() = v[i] == 1e300 ? __builtin_nan("") : v[i]; /* (every number that crosses is one) */ if (more) return; K.in.add() = 0; Vec<u8> code; if (share::whole(K.in.p, K.in.n - 1)) share::encode(K.in.p, code); code.push(0); K.in.n = 0; if (!B.answerText(r.no, r.flight, (const char*)code.p)) B.answerText(r.no, r.flight, ""); return; }
  for (int i = 0; i < r.bytes; i++) K.code.add() = (u8)r.text()[i]; if (more) return;
  double* c = anew<double>(K.code.n + 1); for (int i = 0; i < K.code.n; i++) c[i] = K.code.p[i]; const double range[4] = {r[1], r[2], r[3], r[4]}; Vec<double> o; const bool ok = share::decode(c, K.code.n, range, o); K.code.n = 0; if (!ok || !B.answerBytes(r.no, r.flight, o.p, o.n * 8)) B.answer(r.no, r.flight);
}
static void hear(Border& B, Hangar::Hear what, const Rec& r) { if (what == Hangar::Hear::weigh || what == Hangar::Hear::code || what == Hangar::Hear::read) { hangarAsked(B, what, r); return; } hangarDo(B, what, r.v(), r.nums, r.text(), r.bytes, r.at * 1000); }
// ---- the game's side of it (src/hangarK.js: what's still JavaScript, and the tools' door): the same things done, by the same way; a frame of it
EX(hgOf) ::game::bench::Yard* hgOf(Border* B) { return yardOf(*B); }
EX(hgNames) const char* hgNames() { return Hangar::names(); }
EX(hgDo) void hgDo(Border* B, int what, const double* v, int n, const char* text, int bytes) { if (what > 0 && what < ((i32)Hangar::Hear::last_ & 255)) hangarDo(*B, (Hangar::Hear)((i32)Hangar::Hear::first_ + what), v, n, text, bytes, p_clock()); }
EX(hgStep) int hgStep(Border* B, double dt) { auto& Y = *yardOf(*B); areset(); const int r = Y.H.step(dt, p_clock()); B->show<Hangar>().on = Y.H.in.on != 0; if (Y.changed || Y.did || Y.named || Y.worded) tellHangar(*B, Y); return r; }
