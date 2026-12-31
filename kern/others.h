// The other players' vehicles in a flight where there is no JavaScript to fly and draw them (the app: tools/native/app/others.cpp). On the website src/peersK.js and src/remote.js do this, in the same order.
// What they say is kept and blended by peers.h; what they fly comes over the border as a design (border/online.h RIDES). Each here is a vehicle's numbers of its own, moved as its player says, never flown:
// its surfaces and engines as its controls have them, its lamps, airshow smoke, shock and boom, its engines heard, its name tag and its mark on the map.
#pragma once
#include "outing.h"
#include "mapAlone.h"
namespace game {
struct Other {
  double id; i32 gen, nSmoke; double* d; i32* n; double* number; i8* kinds; Play::Fact* smoke; i32* smokes; Vessel* S; Aboard* B; Nav* N; Sonic* Z; Fx* fx; double len; bool there, first, dead;
  const char* name() const { const border::Rides::One* o = border::RIDES.at(id, false); return o && o->name[0] ? o->name : "Player"; }
  static double hueOf(double id) { static const double HUES[6] = {0xff5fa2, 0x4fd1ff, 0x7dff6a, 0xff8a3d, 0xb48cff, 0xffffff}; return HUES[((int)id - 1) % 6]; } // (src/net.js PLAYER_COLORS)
  static int heardAs(double voice) { const int v = (int)voice; return v < 0 || v == EV_ELECTRIC ? -1 : v < EV_ELECTRIC ? v : v < EV_MOTOR ? v - 1 : 0; } // (heard.h Heard's kinds; a car or a boat: the piston recording stands in)
  bool begin(const border::Rides::One& w) {
    using namespace outing; if (!KIT.n || !w.P.n) return false; for (int i = 0; i < w.P.n; i++) if (!bench::factOf(w.P.p[i].id)) return false;
    AtHome x; const made::Made* M = made::made(w.P.p, w.P.n, 1); const int np = M->n[0]; if (!np) return false; const int all = 32 + M->rows * 8; char* m = (char*)halloc((u32)all); memcpy(m, M->n, 24); memset(m + 24, 0, 8); memcpy(m + 32, M->d, (u32)M->rows * 8); n = (i32*)m; d = (double*)(m + 32);
    const i32* row = (const i32*)(M->d + M->rows); Vehicle A = vehicleAt(d, n); id = w.id; gen = w.gen; first = true; A.h.throttle = 0; number = (double*)halloc((u32)np * 8 + 8); kinds = (i8*)halloc((u32)A.ne + 1); smoke = (Play::Fact*)halloc((u32)(np + 1) * sizeof(Play::Fact)); smokes = (i32*)halloc((u32)np * 4 + 4);
    for (int k = 0; k < A.ne; k++) kinds[k] = (i8)heardAs(KIT.of[w.P.p[row[(int)A.En[k].part]].id].voice); kinds[A.ne] = -1;
    for (int k = 0; k < np; k++) { const bench::Part& p = w.P.p[row[k]]; const Facts& f = KIT.of[p.id]; number[k] = row[k]; if (f.smoke != 1) continue; const V3 at = craft::on(bench::placeOf(p), {0, 0, bench::factOf(p.id)->box[5]}), c = p.colour < 0 ? V3{1, 1, 1} : hexOf((u32)p.colour); Play::Fact& o = smoke[nSmoke]; o = {}; o.sx = at.x; o.sy = at.y; o.sz = at.z; o.r = c.x; o.g = c.y; o.b = c.z; smokes[nSmoke++] = k; }
    return true;
  }
  void end() { if (Z && fx) sonicEnd(fx, Z); AtHome x; hfree(n); hfree(number); hfree(kinds); hfree(smoke); hfree(smokes); }
};
// part i of theirs off, with what holds on to it. seen: with a show of it (else it was off before we met: no sound, no pieces)
static void otherBreaks(Other* O, void* border, Flying* F, double i, int seen) {
  ::border::Border& B = *(::border::Border*)border; const int k0 = FL.nEv, f0 = FL.nOff, b0 = FL.nBits; Vehicle A = fresh(O->d, O->n); Head& h = A.h; if (h.dead != 0) return; int at = -1; for (int k = 0; k < O->n[0]; k++) if (O->number[k] == i) at = k; if (at < 0) return; const ::border::Rides::One* r = ::border::RIDES.at(O->id, false);
  Flight(A).breakPart(at, Y_IMPACT); const auto saw = [&](int what, const char* s) { B.tellText(::border::Online::Tell::saw, s, O->id, what); }; Mixer* M = F->S->M; const auto heard = [&](int name, double p, V3 at) { if (M) M->play(name, p, &at, false, 0); };
  for (int e_ = k0; e_ < FL.nEv; e_++) {
    const Ev e = FL.EV[e_]; const int kind = (int)e.kind; const u32 bit = O->S && seen && kind == V_DETACH ? ++O->S->all->ids : 0; if (O->S) O->S->did(e, bit); if (!seen) continue;
    if (kind == V_DETACH) {
      const V3 c = get(e.a + 24), u = get(e.a + 27); heard(Mixer::PL_CRACK, 1, c); F->fx->sparks(c, V(h, v), 25); F->fx->smoke.add(c.x, c.y, c.z, 0, 1, 0, 3, 2, 10, 0.3, 0.3, 0.3, 0.6, 0.6, -0.3);
      const double P[18] = {c.x, c.y, c.z, u.x, u.y, u.z, 0, 0, 0, 1, e.a[30], e.a[31], e.a[32], hi(5, e.a[33]), e.a[37], 0, e.a[38], e.a[39]}; F->play->piece(P, FL.BITS + (int)e.a[35], (int)e.a[36], e.a[34], bit);
      if ((int)e.a[0] != Y_WRECK && r) { const int p = (int)O->number[(int)FL.OFF[(int)e.a[1]]]; saw((int)e.a[0] == Y_GEAR ? ::border::SAW_SNAPPED : ::border::SAW_OFF, outing::nth(outing::KIT.names, r->P.p[p].id)); }
    } else if (kind == V_WRECK) { const V3 p = get(e.a); F->fx->explode(p, lo(2, 0.6 + e.a[3] / 50)); heard(Mixer::PL_EXPLOSION, 1, p); saw(::border::SAW_CRASH, ""); }
  }
  FL.nEv = k0; FL.nOff = f0; FL.nBits = b0; /* (they aren't ours to answer for) */ O->dead = h.dead != 0;
}
// a frame of them all (n), after ours. dt: s
static void othersFly(Other** L, int n, void* border, Flying* F, double dt) {
  ::border::Border& B = *(::border::Border*)border; Peers& S = *::border::peersOf(B); const double now = p_clock(); Whole& R = *F->round; const Weather& W = *R.its<Weather>(Whole::WEATHER); RoState* Z = (RoState*)F->going->with[Going::READ]; Mixer* M = F->S->M; Heard* H = (Heard*)F->going->with[Going::HEARD]; int tags = 0, marks = 0;
  for (int k = 0; k < n; k++) {
    Other& O = *L[k]; Vehicle A = vehicleAt(O.d, O.n); Head& h = A.h;
    if (S.sample(O.id, now)) {
      const double* o = S.out; O.there = true; put(&h.xx, get(o + 1)); h.qx = o[4]; h.qy = o[5]; h.qz = o[6]; h.qw = o[7]; put(&h.vx, get(o + 8)); h.airspeed = len(V(h, v)); h.throttle = o[11]; h.pitch = o[12]; h.roll = o[13]; h.yaw = o[14]; h.flaps = o[15]; const int flags = (int)o[16]; h.gearDown = flags & 1;
      if (O.first) { h.gearT = h.gearDown; O.first = false; } if (h.dead == 0) vsOther(O.S, O.B, O.d, O.n, dt, (flags & 4) != 0, F->going->spawn, 0); if (O.N) O.N->fly(A, dt, R.in.lamps, R.in.fog);
      if ((flags & 2) && h.dead == 0) for (int j = 0; j < O.nSmoke; j++) if (A.P[O.smokes[j]].alive != 0) { const Play::Fact& f = O.smoke[j]; F->fx->trail(Flight(A).at({f.sx, f.sy, f.sz}), {f.r, f.g, f.b}, 1); }
    }
    { const float lit[3] = {(float)W.s.cLit.x, (float)W.s.cLit.y, (float)W.s.cLit.z}; O.Z->step(*F->fx, A, dt, O.there, R.in.damp, lit); if (O.S) O.S->aired(A, *O.Z, O.there); }
    if (O.Z->out[Sonic::BOOM] != 0) { const V3 x = V(h, x); const double far = len(x - F->eye->out.at); if (far <= 12000) { if (M) M->play(Mixer::PL_BOOM, hi(0.3, 1.5 - far / 6000), &x, false, lo(20, far / 340)); B.tellText(::border::Online::Tell::saw, "", O.id, ::border::SAW_BOOM); } }
    const bool up = O.there && h.dead == 0; if (H) H->other(O.id, up, A, O.kinds); if (!Z) continue; RoIn& I = Z->in;
    if (tags < 5) { double* t = I.tags + tags++ * 6; t[0] = O.id; t[1] = up; t[2] = h.xx; t[3] = h.xy; t[4] = h.xz; t[5] = h.radius; }
    if (up && marks < 5) { const V3 f = rot({0, 0, -1}, {h.qx, h.qy, h.qz, h.qw}); double* m = I.others + marks++ * 4; m[0] = h.xx; m[1] = h.xz; m[2] = jatan2(f.x, -f.z); m[3] = Other::hueOf(O.id); }
  }
  if (Z) { Z->in.nTags = tags; Z->in.nOthers = marks; }
}
}
// ---- the host's
struct OtherOf { double id, gen, n, up, livery; }; // (a player whose design is here)
// the k-th of those who fly something whole; 0: no such
EX(otWho) const OtherOf* otWho(int k) { static OtherOf o; for (const auto& r : border::RIDES.of) if (r.id != 0 && r.whole && r.P.n && k-- == 0) { o = {r.id, (double)r.gen, (double)r.P.n, (double)r.up, (double)(uptr)r.livery}; return &o; } return 0; }
// their design as designs.cpp stockAll has one's parts: 16 numbers each, in the session's arena; and the vehicle of it
EX(otDesign) const double* otDesign(double id) {
  using namespace game::outing; const border::Rides::One* r = border::RIDES.at(id, false); if (!r) return 0; areset(); double *o = anew<double>(r->P.n * PART_IN + 1), *q = o;
  designRows(r->P.p, r->P.n, q); return o;
}
EX(otNew) game::Other* otNew(double id, Flying* F) {
  using namespace game; const border::Rides::One* r = border::RIDES.at(id, false); if (!r || !r->whole) return 0; Other* O; { AtHome x; O = (Other*)halloc(sizeof(Other)); memset((void*)O, 0, sizeof *O); areset(); if (!O->begin(*r)) { hfree(O); return 0; } }
  double s[4]; sonicSize(O->d, O->n, ((const Head*)O->d)->radius, s); O->len = s[1]; O->fx = F->fx; O->Z = sonicNew(F->fx, s[0], s[1], s[2], s[3], 0); return O;
}
EX(otBody) const Body* otBody(game::Other* O) { static Body o; const auto p = [](const void* a) { return (double)(uptr)a; }; o = {p(O->d), p(O->n), p(O->number), (double)O->n[0], (double)border::RIDES.at(O->id, true)->P.n, O->len}; return &o; }
EX(otWears) void otWears(game::Other* O, game::Vessel* S, game::Aboard* B, game::Nav* N) { O->S = S; O->B = B; O->N = N; }
EX(otBreak) void otBreak(game::Other* O, void* border, Flying* F, double i, int seen) { game::otherBreaks(O, border, F, i, seen); }
EX(otFrame) void otFrame(game::Other** L, int n, void* border, Flying* F, double dt) { game::othersFly(L, n, border, F, dt); }
EX(otEnd) void otEnd(game::Other* O) { O->end(); AtHome x; hfree(O); }
// what the cockpit's screens show that has to be said before they are drawn: the map round us, who else is flying. In the middle of a step (step.h SP_SCREENS; src/displays.js shows) -> 1: the map is there; how many others, times 2
EX(otScreens) int otScreens(Flying* F, game::Other* const* L, int n) {
  using namespace game; Displays* D = (Displays*)F->round->with[Whole::LIVE]; if (!D) return 0; AtHome h; const Head& A = *(const Head*)F->d;
  /* (the map: mapAlone.h) */ if (nature::Minimap* M = D->looks & Displays::DOWN ? CHART.M : 0) { nature::mmView(M, A.xx, A.xz); D->in.map = (double)(uptr)M->sheet; D->in.n = M->side; D->in.x0 = M->x0; D->in.z0 = M->z0; D->in.span = M->span; }
  if (!(D->looks & Displays::ROUND)) return D->in.map != 0; int m = 0, k = 0; const auto letters = [](const char* s) { int l = 0; while (l < 47 && s[l]) l++; return l; }; const auto seen = [&](const Other* O) { return O->there && ((const Head*)O->d)->dead == 0; }; for (int i = 0; i < n; i++) if (seen(L[i])) { m += letters(L[i]->name()); k++; }
  Seen* o = D->players(k, m); m = 0; for (int i = 0; i < n; i++) if (seen(L[i])) { const Head& q = *(const Head*)L[i]->d; const char* s = L[i]->name(); const int l = letters(s); memcpy(D->names + m, s, (u32)l); *o++ = {q.xx, q.xy, q.xz, 2, (double)(q.isCar != 0 || q.isBoat != 0 || q.onGround != 0), Other::hueOf(L[i]->id), (double)m, (double)l}; m += l; } D->in.many = k; return (D->in.map != 0) | k << 1;
}
// what has happened to them since: PR_BREAK, PR_AGAIN or 0 (none); o: who, the part
EX(otTake) int otTake(void* border, double* o) { game::Peers& S = *border::peersOf(*(border::Border*)border); const int what = S.take(); o[0] = S.taken.id; o[1] = S.taken.v[0]; return what; }
EX(otOn) int otOn(void* border) { return ((border::Border*)border)->take<border::Online>().on != 0; } // (in a session)
EX(otOff) int otOff(void* border, double id, int k) { return border::prBrokenAt(border::peersOf(*(border::Border*)border), id, k); }
EX(otAt) const double* otAt(const game::Other* O) { static double o[8]; const game::Head& h = *(const game::Head*)O->d; const double v[8] = {O->id, h.xx, h.xy, h.xz, (double)O->there, h.dead, h.sLost, h.airspeed}; memcpy(o, v, sizeof o); return o; }
